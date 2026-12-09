/**
 * Zero-dependency 8-bit PNG decoder and perceptual pixel-diff utility for `pinepaper test`.
 * Uses `node:zlib` and `node:crypto` only so no runtime packages are added.
 */

import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export interface DecodedPng {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export interface PngCompareOptions {
  maxDiffPercent?: number;
  channelThreshold?: number;
}

export interface PngCompareResult {
  ok: boolean;
  exact: boolean;
  diffPercent: number;
  diffPixels: number;
  totalPixels: number;
  actualSha256: string;
  expectedSha256: string;
  reason?: 'dimension_mismatch' | 'pixel_delta' | 'decode_fallback_sha_mismatch';
  note?: string;
}

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Decode a standard 8-bit RGB (colorType=2) or RGBA (colorType=6) non-interlaced PNG into RGBA bytes. */
export function decodePngRgba(buf: Buffer): DecodedPng | null {
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) return null;

    const chunk = buf.subarray(dataStart, dataEnd);
    if (type === 'IHDR') {
      if (chunk.length < 13) return null;
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      interlace = chunk[12];
      if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
        return null;
      }
    } else if (type === 'IDAT') {
      idatChunks.push(chunk);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height || !idatChunks.length) return null;

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idatChunks));
  } catch {
    return null;
  }
  if (raw.length < height * (stride + 1)) return null;

  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const rowIn = y * (stride + 1);
    const filter = raw[rowIn];
    const rowOut = y * stride;
    const prevOut = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const val = raw[rowIn + 1 + x];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[prevOut + x] : 0;
      const c = y > 0 && x >= bpp ? recon[prevOut + x - bpp] : 0;

      let outByte: number;
      if (filter === 0) outByte = val;
      else if (filter === 1) outByte = (val + a) & 0xff;
      else if (filter === 2) outByte = (val + b) & 0xff;
      else if (filter === 3) outByte = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) outByte = (val + paeth(a, b, c)) & 0xff;
      else return null;

      recon[rowOut + x] = outByte;
    }
  }

  if (bpp === 4) {
    return { width, height, rgba: recon };
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += 3) {
    rgba[i * 4] = recon[j];
    rgba[i * 4 + 1] = recon[j + 1];
    rgba[i * 4 + 2] = recon[j + 2];
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

/** Compare two PNG buffers by SHA-256 fast path then decoded per-pixel RGBA delta tolerance. */
export function comparePngBuffers(
  actualBuf: Buffer,
  expectedBuf: Buffer,
  opts: PngCompareOptions = {},
): PngCompareResult {
  const maxDiffPercent = opts.maxDiffPercent ?? 0.5;
  const channelThreshold = opts.channelThreshold ?? 2;
  const actualSha256 = sha256Hex(actualBuf);
  const expectedSha256 = sha256Hex(expectedBuf);

  if (actualSha256 === expectedSha256) {
    const decoded = decodePngRgba(actualBuf);
    const totalPixels = decoded ? decoded.width * decoded.height : 0;
    return {
      ok: true,
      exact: true,
      diffPercent: 0,
      diffPixels: 0,
      totalPixels,
      actualSha256,
      expectedSha256,
    };
  }

  const actualPng = decodePngRgba(actualBuf);
  const expectedPng = decodePngRgba(expectedBuf);
  if (!actualPng || !expectedPng) {
    return {
      ok: false,
      exact: false,
      diffPercent: 100,
      diffPixels: 0,
      totalPixels: 0,
      actualSha256,
      expectedSha256,
      reason: 'decode_fallback_sha_mismatch',
      note: 'Non-8-bit/interlaced PNG fallback: SHA-256 mismatch',
    };
  }

  if (actualPng.width !== expectedPng.width || actualPng.height !== expectedPng.height) {
    return {
      ok: false,
      exact: false,
      diffPercent: 100,
      diffPixels: Math.max(actualPng.width * actualPng.height, expectedPng.width * expectedPng.height),
      totalPixels: expectedPng.width * expectedPng.height,
      actualSha256,
      expectedSha256,
      reason: 'dimension_mismatch',
      note: `Expected ${expectedPng.width}x${expectedPng.height}, got ${actualPng.width}x${actualPng.height}`,
    };
  }

  const totalPixels = actualPng.width * actualPng.height;
  let diffPixels = 0;
  const a = actualPng.rgba;
  const b = expectedPng.rgba;
  for (let i = 0; i < totalPixels * 4; i += 4) {
    if (
      Math.abs(a[i] - b[i]) > channelThreshold
      || Math.abs(a[i + 1] - b[i + 1]) > channelThreshold
      || Math.abs(a[i + 2] - b[i + 2]) > channelThreshold
      || Math.abs(a[i + 3] - b[i + 3]) > channelThreshold
    ) {
      diffPixels++;
    }
  }

  const diffPercent = totalPixels > 0 ? Number(((diffPixels / totalPixels) * 100).toFixed(4)) : 0;
  const ok = diffPercent <= maxDiffPercent;
  return {
    ok,
    exact: false,
    diffPercent,
    diffPixels,
    totalPixels,
    actualSha256,
    expectedSha256,
    ...(ok ? {} : { reason: 'pixel_delta' as const }),
  };
}
