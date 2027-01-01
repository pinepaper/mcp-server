/**
 * Lightweight, zero-dependency binary integrity checks for raster image imports.
 *
 * Browser image decoders silently render truncated JPEG/PNG/GIF files, bad PNG
 * IDAT/tRNS CRCs, short PNG PLTE tables, and invalid PNG row filter bytes as
 * partial or transparent images behind a clean success receipt. Validating the
 * bytes here refuses damaged files precisely before they reach the canvas, while
 * keeping spec-valid ancillary chunk CRC mismatches and short tRNS tables legal.
 */

import { inflateSync } from 'node:zlib';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_INFLATE_BYTES = 64 * 1024 * 1024;
const CRITICAL_PNG_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(typeAndData: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < typeAndData.length; i++) {
    c = CRC32_TABLE[(c ^ typeAndData[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function channelsForColorType(colorType: number): number | null {
  switch (colorType) {
    case 0: return 1; // grayscale
    case 2: return 3; // RGB
    case 3: return 1; // indexed
    case 4: return 2; // grayscale + alpha
    case 6: return 4; // RGBA
    default: return null;
  }
}

const ADAM7_PASSES: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

function checkPaletteIndices(
  raw: Buffer,
  offset: number,
  rows: number,
  rowBytes: number,
  bitDepth: number,
  widthPx: number,
  plteEntries: number,
): string | null {
  let prev = Buffer.alloc(rowBytes);
  const curr = Buffer.alloc(rowBytes);
  const bpp = Math.max(1, Math.ceil(bitDepth / 8));
  let pos = offset;
  for (let y = 0; y < rows; y++) {
    const filter = raw[pos++]!;
    if (filter > 4) return `PNG image has invalid row filter byte ${filter} at row ${y}.`;
    for (let i = 0; i < rowBytes; i++) {
      const x = raw[pos + i]!;
      const a = i >= bpp ? curr[i - bpp]! : 0;
      const b = prev[i]!;
      const c = i >= bpp ? prev[i - bpp]! : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >>> 1)) & 0xff;
      else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      curr[i] = val;
    }
    pos += rowBytes;
    if (bitDepth === 8) {
      for (let x = 0; x < widthPx; x++) {
        const idx = curr[x]!;
        if (idx >= plteEntries) {
          return `PNG image has short PLTE palette: pixel index ${idx} exceeds PLTE entry count ${plteEntries}.`;
        }
      }
    } else if (bitDepth === 4 || bitDepth === 2 || bitDepth === 1) {
      const mask = (1 << bitDepth) - 1;
      const perByte = 8 / bitDepth;
      for (let x = 0; x < widthPx; x++) {
        const byte = curr[Math.floor(x / perByte)]!;
        const shift = 8 - bitDepth * ((x % perByte) + 1);
        const idx = (byte >>> shift) & mask;
        if (idx >= plteEntries) {
          return `PNG image has short PLTE palette: pixel index ${idx} exceeds PLTE entry count ${plteEntries}.`;
        }
      }
    }
    const swap = prev;
    prev = Buffer.from(curr);
    curr.fill(0);
    void swap;
  }
  return null;
}

function validatePng(buf: Buffer): string | null {
  let pos = 8;
  let sawIhdr = false;
  let sawIend = false;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let plteEntries = -1;
  const idatChunks: Buffer[] = [];

  while (pos < buf.length) {
    if (pos + 8 > buf.length) {
      return 'PNG image is truncated (incomplete chunk header).';
    }
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    const crcEnd = dataEnd + 4;
    if (crcEnd > buf.length) {
      return `PNG image is truncated inside ${type} chunk.`;
    }
    const storedCrc = buf.readUInt32BE(dataEnd);
    const computedCrc = crc32(buf.subarray(pos + 4, dataEnd));
    if (storedCrc !== computedCrc) {
      if (CRITICAL_PNG_CHUNKS.has(type)) {
        return `PNG ${type} chunk CRC mismatch (corrupted image data).`;
      }
      if (type === 'tRNS') {
        return 'PNG tRNS chunk CRC mismatch — transparency alpha would be dropped.';
      }
      // Ancillary chunk bad CRCs (tEXt, gAMA, pHYs, etc.) are ignored per the PNG specification.
    }

    const data = buf.subarray(dataStart, dataEnd);
    if (type === 'IHDR') {
      if (len < 13) return 'PNG IHDR chunk is truncated.';
      sawIhdr = true;
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8]!;
      colorType = data[9]!;
      interlace = data[12]!;
      if (width <= 0 || height <= 0) return `PNG IHDR has invalid dimensions (${width}x${height}).`;
    } else if (type === 'PLTE') {
      if (len === 0 || len % 3 !== 0) return `PNG PLTE chunk has invalid length (${len}).`;
      plteEntries = len / 3;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      sawIend = true;
      pos = crcEnd;
      break;
    }
    pos = crcEnd;
  }

  if (!sawIhdr) return 'PNG image is missing IHDR header.';
  if (!sawIend) return 'PNG image is truncated (missing IEND chunk).';
  if (!idatChunks.length) return 'PNG image is missing IDAT image data.';

  const channels = channelsForColorType(colorType);
  if (channels === null) return `PNG image has unsupported colour type ${colorType}.`;
  if (colorType === 3 && plteEntries <= 0) return 'PNG indexed image is missing PLTE palette.';

  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idatChunks), { maxOutputLength: MAX_INFLATE_BYTES });
  } catch (e) {
    const why = e instanceof Error ? e.message : 'zlib inflate failed';
    return `PNG IDAT compressed data is corrupted: ${why}.`;
  }

  if (interlace === 0) {
    const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
    const expected = height * (1 + rowBytes);
    if (raw.length < expected) {
      return `PNG image data is truncated: expected ${expected} decoded bytes, got ${raw.length}.`;
    }
    for (let y = 0; y < height; y++) {
      const f = raw[y * (1 + rowBytes)]!;
      if (f > 4) {
        return `PNG image has invalid row filter byte ${f} at row ${y}.`;
      }
    }
    if (colorType === 3 && width * height <= 20_000_000) {
      const err = checkPaletteIndices(raw, 0, height, rowBytes, bitDepth, width, plteEntries);
      if (err) return err;
    }
  } else if (interlace === 1) {
    let offset = 0;
    for (const [xStart, yStart, xStep, yStep] of ADAM7_PASSES) {
      const pw = Math.ceil(Math.max(0, width - xStart) / xStep);
      const ph = Math.ceil(Math.max(0, height - yStart) / yStep);
      if (pw === 0 || ph === 0) continue;
      const rowBytes = Math.ceil((pw * channels * bitDepth) / 8);
      const passBytes = ph * (1 + rowBytes);
      if (offset + passBytes > raw.length) {
        return `PNG interlaced image data is truncated: expected at least ${offset + passBytes} decoded bytes, got ${raw.length}.`;
      }
      for (let y = 0; y < ph; y++) {
        const f = raw[offset + y * (1 + rowBytes)]!;
        if (f > 4) {
          return `PNG image has invalid row filter byte ${f} in interlaced pass.`;
        }
      }
      if (colorType === 3 && width * height <= 20_000_000) {
        const err = checkPaletteIndices(raw, offset, ph, rowBytes, bitDepth, pw, plteEntries);
        if (err) return err;
      }
      offset += passBytes;
    }
  }
  return null;
}

function validateJpeg(buf: Buffer): string | null {
  if (buf.length < 4) return 'JPEG image is truncated (too short).';
  let pos = 2;
  let sawSos = false;
  while (pos < buf.length) {
    if (buf[pos] !== 0xff) {
      return sawSos ? null : 'JPEG image is corrupted (missing marker prefix).';
    }
    while (pos < buf.length && buf[pos] === 0xff) pos++;
    if (pos >= buf.length) return 'JPEG image is truncated (incomplete marker).';
    const marker = buf[pos++]!;
    if (marker === 0xd9) return null; // EOI
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (pos + 2 > buf.length) return 'JPEG image is truncated (incomplete segment length).';
    const segLen = buf.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buf.length) return 'JPEG image is truncated (incomplete segment).';
    pos += segLen;
    if (marker === 0xda) {
      sawSos = true;
      break;
    }
  }
  if (!sawSos) return 'JPEG image is truncated (missing Start of Scan marker).';
  // Require EOI marker (FF D9) after scan data (ignoring trailing zero padding).
  let end = buf.length;
  while (end > pos && buf[end - 1] === 0x00) end--;
  if (end < pos + 2 || buf[end - 2] !== 0xff || buf[end - 1] !== 0xd9) {
    return 'JPEG image is truncated (missing EOI marker).';
  }
  return null;
}

function skipGifSubBlocks(buf: Buffer, pos: number): number | null {
  while (pos < buf.length) {
    const size = buf[pos++]!;
    if (size === 0) return pos;
    if (pos + size > buf.length) return null;
    pos += size;
  }
  return null;
}

function validateGif(buf: Buffer): string | null {
  if (buf.length < 14) return 'GIF image is truncated (incomplete header).';
  const packed = buf[10]!;
  let pos = 13;
  if ((packed & 0x80) !== 0) {
    const gctBytes = 3 * (1 << ((packed & 0x07) + 1));
    if (pos + gctBytes > buf.length) return 'GIF image is truncated (incomplete global colour table).';
    pos += gctBytes;
  }
  while (pos < buf.length) {
    const intro = buf[pos++]!;
    if (intro === 0x3b) return null; // trailer
    if (intro === 0x21) {
      if (pos >= buf.length) return 'GIF image is truncated (incomplete extension block).';
      pos++; // extension label
      const next = skipGifSubBlocks(buf, pos);
      if (next === null) return 'GIF image is truncated (incomplete extension sub-block).';
      pos = next;
    } else if (intro === 0x2c) {
      if (pos + 9 > buf.length) return 'GIF image is truncated (incomplete image descriptor).';
      const imgPacked = buf[pos + 8]!;
      pos += 9;
      if ((imgPacked & 0x80) !== 0) {
        const lctBytes = 3 * (1 << ((imgPacked & 0x07) + 1));
        if (pos + lctBytes > buf.length) return 'GIF image is truncated (incomplete local colour table).';
        pos += lctBytes;
      }
      if (pos >= buf.length) return 'GIF image is truncated (missing LZW minimum code size).';
      pos++; // LZW min code size
      const next = skipGifSubBlocks(buf, pos);
      if (next === null) return 'GIF image is truncated (incomplete LZW image data).';
      pos = next;
    } else {
      return `GIF image is corrupted (unexpected block byte 0x${intro.toString(16)}).`;
    }
  }
  return 'GIF image is truncated (missing trailer 0x3B).';
}

function validateWebp(buf: Buffer): string | null {
  if (buf.length < 12) return 'WebP image is truncated (incomplete RIFF header).';
  const riffSize = buf.readUInt32LE(4);
  if (buf.length < 8 + riffSize) {
    return `WebP image is truncated: expected ${8 + riffSize} bytes, got ${buf.length}.`;
  }
  return null;
}

/**
 * Validate raster image bytes when magic bytes match PNG, JPEG, GIF, or WebP.
 * Returns a human-readable error message when damaged/truncated, or null when valid
 * (or when the payload is another format such as SVG).
 */
export function validateImageBytes(buf: Buffer): string | null {
  if (!buf || buf.length < 4) return null;
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC)) {
    return validatePng(buf);
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    return validateJpeg(buf);
  }
  if (buf.length >= 6) {
    const sig = buf.subarray(0, 6).toString('ascii');
    if (sig === 'GIF87a' || sig === 'GIF89a') {
      return validateGif(buf);
    }
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return validateWebp(buf);
  }
  if (buf.length >= 6 && buf[0] === 0x00 && buf[1] === 0x00 && (buf[2] === 0x01 || buf[2] === 0x02) && buf[3] === 0x00) {
    return 'ICO images are not supported (even when renamed to another extension). Convert to PNG, JPEG, GIF, WebP, or AVIF first.';
  }
  return null;
}

/** Decode a base64 image data: URL and validate its binary integrity. */
export function validateImageDataUrl(dataUrl: string): string | null {
  const m = /^data:image\/[^;,]+;base64,(.+)$/is.exec(dataUrl.trim());
  if (!m) return null;
  const buf = Buffer.from(m[1]!, 'base64');
  return validateImageBytes(buf);
}

export interface SniffedImageMime {
  mime: string;
  animated: boolean;
}

function normalizeMimeFamily(mime: string): string {
  const clean = mime.split(';')[0]!.trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  if (clean === 'image/apng' || clean === 'image/x-png') return 'image/png';
  if (clean === 'image/svg') return 'image/svg+xml';
  return clean;
}

function pngHasAnimationControl(buf: Buffer): boolean {
  let pos = 8;
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    const next = pos + 12 + len;
    if (next <= pos || next > buf.length) return false;
    pos = next;
  }
  return false;
}

function webpIsAnimated(buf: Buffer): boolean {
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const fourcc = buf.subarray(pos, pos + 4).toString('ascii');
    const size = buf.readUInt32LE(pos + 4);
    if (fourcc === 'ANIM') return true;
    if (fourcc === 'VP8X' && pos + 9 <= buf.length && (buf[pos + 8]! & 0x02) !== 0) return true;
    const padded = size + (size & 1);
    const next = pos + 8 + padded;
    if (next <= pos || next > buf.length) return false;
    pos = next;
  }
  return false;
}

function gifIsAnimated(buf: Buffer): boolean {
  if (buf.length < 13) return false;
  const packed = buf[10]!;
  let pos = 13;
  if ((packed & 0x80) !== 0) {
    pos += 3 * (1 << ((packed & 0x07) + 1));
  }
  let frames = 0;
  while (pos < buf.length) {
    const intro = buf[pos++]!;
    if (intro === 0x3b) return frames > 1;
    if (intro === 0x21) {
      if (pos >= buf.length) return frames > 1;
      pos++;
      const next = skipGifSubBlocks(buf, pos);
      if (next === null) return frames > 1;
      pos = next;
    } else if (intro === 0x2c) {
      frames++;
      if (frames > 1) return true;
      if (pos + 9 > buf.length) return false;
      const imgPacked = buf[pos + 8]!;
      pos += 9;
      if ((imgPacked & 0x80) !== 0) {
        pos += 3 * (1 << ((imgPacked & 0x07) + 1));
      }
      if (pos >= buf.length) return false;
      pos++;
      const next = skipGifSubBlocks(buf, pos);
      if (next === null) return false;
      pos = next;
    } else {
      return frames > 1;
    }
  }
  return frames > 1;
}

/**
 * Detect the actual image container MIME type and whether it carries animation
 * by inspecting magic bytes and container headers rather than trusting file
 * extensions or caller-declared headers.
 */
export function sniffImageMime(buf: Buffer): SniffedImageMime | null {
  if (!buf || buf.length < 3) return null;
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC)) {
    return { mime: 'image/png', animated: pngHasAnimationControl(buf) };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', animated: webpIsAnimated(buf) };
  }
  if (buf.length >= 6) {
    const sig = buf.subarray(0, 6).toString('ascii');
    if (sig === 'GIF87a' || sig === 'GIF89a') {
      return { mime: 'image/gif', animated: gifIsAnimated(buf) };
    }
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', animated: false };
  }
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return { mime: 'image/bmp', animated: false };
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const boxSize = Math.min(buf.length, buf.readUInt32BE(0) || buf.length);
    let sawAvif = false;
    let sawAvis = false;
    for (let i = 8; i + 4 <= boxSize; i += 4) {
      if (i === 12) continue; // skip minor_version
      const brand = buf.subarray(i, i + 4).toString('ascii');
      if (brand === 'avis') sawAvis = true;
      else if (brand === 'avif') sawAvif = true;
    }
    if (sawAvis) return { mime: 'image/avif', animated: true };
    if (sawAvif) return { mime: 'image/avif', animated: false };
  }
  const prefix = buf.subarray(0, Math.min(buf.length, 512)).toString('utf8').trimStart().toLowerCase();
  if (prefix.startsWith('<svg') || (prefix.startsWith('<?xml') && prefix.includes('<svg'))) {
    return { mime: 'image/svg+xml', animated: false };
  }
  return null;
}

/** True when two image MIME strings refer to the same container family. */
export function sameImageMimeFamily(a: string, b: string): boolean {
  return normalizeMimeFamily(a) === normalizeMimeFamily(b);
}

/**
 * Check a base64 image data URL against its decoded bytes. When the declared
 * MIME container disagrees with the actual bytes, rewrite the prefix to the
 * sniffed MIME type so browsers decode and animate it accurately, and return a
 * warning describing the mismatch.
 */
export function normalizeImageDataUrl(dataUrl: string): { src: string; warning?: string } {
  const trimmed = dataUrl.trim();
  const m = /^data:(image\/[^;,]+);base64,(.+)$/is.exec(trimmed);
  if (!m) return { src: trimmed };
  const declared = m[1]!.toLowerCase();
  const b64 = m[2]!;
  const sniffed = sniffImageMime(Buffer.from(b64, 'base64'));
  if (!sniffed || sameImageMimeFamily(declared, sniffed.mime)) {
    return { src: trimmed };
  }
  return {
    src: `data:${sniffed.mime};base64,${b64}`,
    warning: `declared MIME "${declared}" did not match actual ${sniffed.animated ? 'animated ' : ''}${sniffed.mime} bytes; corrected to "${sniffed.mime}" so decoding and animation are preserved.`,
  };
}
