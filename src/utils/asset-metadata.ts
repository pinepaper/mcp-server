/**
 * Lightweight, zero-vision-token asset metadata inspection (pure Node/Bun, NO Chrome launch).
 *
 * Reads dimensions, aspect ratio, alpha channel presence, animation/frame count, duration,
 * and dominant color palette from local PNG, JPEG, WebP, GIF, SVG, and MP4/MOV/WebM files.
 */

import { basename, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { confineAssetPath } from './asset-paths.js';
import { capabilityAllowed } from './capabilities.js';
import { getExportDir } from './export-dir.js';
import { existsSync, open, readFile, realpath, stat } from './fs.js';

export type AssetKind = 'image' | 'gif' | 'svg' | 'video';

export interface AssetMetadata {
  path: string;
  kind: AssetKind;
  bytes: number;
  width: number | null;
  height: number | null;
  aspect: string | null;
  hasAlpha: boolean | null;
  animated: boolean;
  frameCount?: number | null;
  durationSec?: number | null;
  palette: string[];
}

export interface InspectAssetOptions {
  /**
   * Local CLI commands (`pinepaper-mcp inspect`) inspect paths the user directly typed on their
   * terminal, matching `check` and `render`. MCP tool calls leave this false so CWE-22 path
   * confinement (`confineAssetPath`) + `exportDir` fallback apply strictly.
   */
  allowUnconfinedCli?: boolean;
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const GIF_EXTS = new Set(['.gif']);
const SVG_EXTS = new Set(['.svg']);
const VIDEO_EXTS = new Set(['.mp4', '.m4v', '.mov', '.webm', '.mkv']);

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatAspect(width: number | null, height: number | null): string | null {
  if (!width || !height || width <= 0 || height <= 0) return null;
  const g = gcd(width, height);
  const rw = Math.round(width / g);
  const rh = Math.round(height / g);
  if (rw <= 25 && rh <= 25) return `${rw}:${rh}`;
  return (width / height).toFixed(2);
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function normalizeCssColorToHex(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'none' || s === 'transparent' || s === 'currentcolor' || s === 'inherit') return null;
  const h6 = /^#([0-9a-f]{6})$/.exec(s);
  if (h6) return `#${h6[1]}`;
  const h8 = /^#([0-9a-f]{6})([0-9a-f]{2})$/.exec(s);
  if (h8) {
    if (parseInt(h8[2]!, 16) === 0) return null;
    return `#${h8[1]}`;
  }
  const h3 = /^#([0-9a-f]{3})$/.exec(s);
  if (h3) {
    const [r, g, b] = h3[1]!;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const rgbM = /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/.exec(s);
  if (rgbM) {
    if (rgbM[4] !== undefined) {
      const alpha = rgbM[4].endsWith('%') ? parseFloat(rgbM[4]) / 100 : parseFloat(rgbM[4]);
      if (Number.isFinite(alpha) && alpha <= 0) return null;
    }
    return rgbToHex(Number(rgbM[1]), Number(rgbM[2]), Number(rgbM[3]));
  }
  return null;
}

const NAMED_COLORS: Readonly<Record<string, string>> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  orange: '#ffa500',
  purple: '#800080',
  pink: '#ffc0cb',
  gray: '#808080',
  grey: '#808080',
  navy: '#000080',
  teal: '#008080',
  gold: '#ffd700',
  silver: '#c0c0c0',
  indigo: '#4b0082',
  violet: '#ee82ee',
};

function parseSvgDimensions(tag: string): { width: number | null; height: number | null } {
  const attr = (name: string): string | undefined =>
    new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1];
  const parseLen = (v?: string): number | null => {
    if (!v) return null;
    const trimmed = v.trim();
    if (!trimmed || /(em|ex|rem|%)\s*$/i.test(trimmed)) return null;
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(?:px)?$/i.exec(trimmed);
    if (!m) return null;
    const num = Number(m[1]);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : null;
  };

  let width = parseLen(attr('width'));
  let height = parseLen(attr('height'));
  const vb = attr('viewBox');
  if ((width === null || height === null) && vb) {
    const nums = vb.trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite) && nums[2]! > 0 && nums[3]! > 0) {
      if (width === null) width = Math.round(nums[2]! * 100) / 100;
      if (height === null) height = Math.round(nums[3]! * 100) / 100;
    }
  }
  return { width, height };
}

function extractSvgPalette(svg: string): string[] {
  const counts = new Map<string, number>();
  const bump = (hex: string | null) => {
    if (!hex) return;
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  };
  for (const m of svg.matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]+\)/gi)) {
    bump(normalizeCssColorToHex(m[0]));
  }
  for (const m of svg.matchAll(/(?:fill|stroke|stop-color|color)\s*[:=]\s*["']?\s*([a-z]+)\b/gi)) {
    const named = NAMED_COLORS[m[1]!.toLowerCase()];
    if (named) bump(named);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const chromatic = ranked.filter((c) => c !== '#000000' && c !== '#ffffff');
  if (chromatic.length >= 3) return chromatic.slice(0, 6);
  return ranked.slice(0, 6);
}

function inspectSvgBuffer(buf: Buffer, filePath: string, bytes: number): AssetMetadata {
  const text = buf.toString('utf8');
  const rootMatch = /<svg\b[^>]*>/i.exec(text);
  const { width, height } = rootMatch ? parseSvgDimensions(rootMatch[0]) : { width: null, height: null };
  const animated = /<(?:animate|animateTransform|animateMotion|set)\b|@keyframes/i.test(text);
  const palette = extractSvgPalette(text);
  return {
    path: filePath,
    kind: 'svg',
    bytes,
    width,
    height,
    aspect: formatAspect(width, height),
    hasAlpha: true,
    animated,
    palette,
  };
}

function quantizeRgbSamples(samples: Array<[number, number, number]>, limit = 6): string[] {
  if (samples.length === 0) return [];
  const buckets = new Map<number, { count: number; rSum: number; gSum: number; bSum: number }>();
  for (const [r, g, b] of samples) {
    // 5-bit per channel quantization preserves perceptual distinctiveness while merging noise
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const cur = buckets.get(key);
    if (cur) {
      cur.count++;
      cur.rSum += r;
      cur.gSum += g;
      cur.bSum += b;
    } else {
      buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
    }
  }
  const sorted = [...buckets.values()].sort((a, b) => b.count - a.count);
  const picked: Array<{ r: number; g: number; b: number; hex: string }> = [];
  for (const b of sorted) {
    const r = Math.round(b.rSum / b.count);
    const g = Math.round(b.gSum / b.count);
    const bl = Math.round(b.bSum / b.count);
    // Deduplicate very close bucket centers so palette reflects distinct colors
    const tooClose = picked.some((p) => (p.r - r) ** 2 + (p.g - g) ** 2 + (p.b - bl) ** 2 < 900);
    if (tooClose) continue;
    picked.push({ r, g, b: bl, hex: rgbToHex(r, g, bl) });
    if (picked.length >= limit) break;
  }
  if (picked.length < Math.min(3, sorted.length)) {
    for (const b of sorted) {
      const hex = rgbToHex(Math.round(b.rSum / b.count), Math.round(b.gSum / b.count), Math.round(b.bSum / b.count));
      if (!picked.some((p) => p.hex === hex)) {
        picked.push({ r: 0, g: 0, b: 0, hex });
      }
      if (picked.length >= Math.min(limit, sorted.length)) break;
    }
  }
  return picked.map((p) => p.hex);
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

function extractPngPalette(
  width: number,
  height: number,
  bitDepth: number,
  colorType: number,
  interlace: number,
  plte: Buffer | null,
  idatChunks: Buffer[],
): string[] {
  if (interlace === 0 && (bitDepth === 8 || bitDepth === 16) && idatChunks.length > 0) {
    const bppByType: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
    const channels = bppByType[colorType];
    if (channels) {
      const bytesPerSample = bitDepth === 16 ? 2 : 1;
      const bpp = channels * bytesPerSample;
      const rowBytes = width * bpp;
      const maxInflate = Math.min(32 * 1024 * 1024, (rowBytes + 1) * height + 1024);
      if (rowBytes > 0 && (rowBytes + 1) * height <= maxInflate) {
        try {
          const raw = inflateSync(Buffer.concat(idatChunks), { maxOutputLength: maxInflate });
          const stride = rowBytes + 1;
          if (raw.length >= stride * height) {
            let prev = Buffer.alloc(rowBytes);
            let curr = Buffer.alloc(rowBytes);
            const rowStep = Math.max(1, Math.floor(height / 48));
            const colStep = Math.max(1, Math.floor(width / 48));
            const samples: Array<[number, number, number]> = [];

            for (let y = 0; y < height; y++) {
              const rowStart = y * stride;
              const filter = raw[rowStart]!;
              for (let x = 0; x < rowBytes; x++) {
                const val = raw[rowStart + 1 + x]!;
                const left = x >= bpp ? curr[x - bpp]! : 0;
                const up = prev[x]!;
                const upLeft = x >= bpp ? prev[x - bpp]! : 0;
                let recon = val;
                if (filter === 1) recon = (val + left) & 0xff;
                else if (filter === 2) recon = (val + up) & 0xff;
                else if (filter === 3) recon = (val + ((left + up) >> 1)) & 0xff;
                else if (filter === 4) recon = (val + paeth(left, up, upLeft)) & 0xff;
                curr[x] = recon;
              }
              if (y % rowStep === 0) {
                for (let x = 0; x < width; x += colStep) {
                  const off = x * bpp;
                  if (colorType === 2 || colorType === 6) {
                    const alpha = colorType === 6 ? curr[off + 3 * bytesPerSample]! : 255;
                    if (alpha >= 24) {
                      samples.push([curr[off]!, curr[off + bytesPerSample]!, curr[off + 2 * bytesPerSample]!]);
                    }
                  } else if (colorType === 0 || colorType === 4) {
                    const alpha = colorType === 4 ? curr[off + bytesPerSample]! : 255;
                    if (alpha >= 24) {
                      const g = curr[off]!;
                      samples.push([g, g, g]);
                    }
                  } else if (colorType === 3 && plte) {
                    const idx = curr[off]! * 3;
                    if (idx + 2 < plte.length) {
                      samples.push([plte[idx]!, plte[idx + 1]!, plte[idx + 2]!]);
                    }
                  }
                }
              }
              const tmp = prev;
              prev = curr;
              curr = tmp;
            }
            const pal = quantizeRgbSamples(samples, 6);
            if (pal.length > 0) return pal;
          }
        } catch {
          // Fall back to PLTE below if IDAT decode hits limits or malformed stream
        }
      }
    }
  }
  if (plte && plte.length >= 3) {
    const samples: Array<[number, number, number]> = [];
    for (let i = 0; i + 2 < plte.length; i += 3) {
      samples.push([plte[i]!, plte[i + 1]!, plte[i + 2]!]);
    }
    return quantizeRgbSamples(samples, 6);
  }
  return [];
}

function inspectPngBuffer(buf: Buffer, filePath: string, bytes: number): AssetMetadata {
  if (buf.length < 29 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) {
    return {
      path: filePath, kind: 'image', bytes, width: null, height: null, aspect: null,
      hasAlpha: null, animated: false, palette: [],
    };
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24]!;
  const colorType = buf[25]!;
  const interlace = buf[28]!;

  let hasTRNS = false;
  let plte: Buffer | null = null;
  const idatChunks: Buffer[] = [];
  let totalIdatBytes = 0;
  let apngFrames = 1;
  let apngDurationMs = 0;

  let off = 8;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const chunkType = buf.toString('ascii', off + 4, off + 8);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;
    if (chunkType === 'tRNS') hasTRNS = true;
    else if (chunkType === 'PLTE') plte = buf.subarray(dataStart, dataEnd);
    else if (chunkType === 'IDAT' && totalIdatBytes < 8 * 1024 * 1024) {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
      totalIdatBytes += len;
    } else if (chunkType === 'acTL' && len >= 4) {
      apngFrames = buf.readUInt32BE(dataStart);
    } else if (chunkType === 'fcTL' && len >= 24) {
      const delayNum = buf.readUInt16BE(dataStart + 20);
      const delayDen = buf.readUInt16BE(dataStart + 22) || 100;
      apngDurationMs += (delayNum / delayDen) * 1000;
    } else if (chunkType === 'IEND') {
      break;
    }
    off = dataEnd + 4;
  }

  const hasAlpha = colorType === 4 || colorType === 6 || hasTRNS;
  const animated = apngFrames > 1;
  const palette = extractPngPalette(width, height, bitDepth, colorType, interlace, plte, idatChunks);

  return {
    path: filePath,
    kind: 'image',
    bytes,
    width,
    height,
    aspect: formatAspect(width, height),
    hasAlpha,
    animated,
    ...(animated ? { frameCount: apngFrames, durationSec: apngDurationMs > 0 ? round3(apngDurationMs / 1000) : null } : { frameCount: 1 }),
    palette,
  };
}

function inspectGifBuffer(buf: Buffer, filePath: string, bytes: number): AssetMetadata {
  if (buf.length < 13 || buf.toString('ascii', 0, 4) !== 'GIF8') {
    return {
      path: filePath, kind: 'gif', bytes, width: null, height: null, aspect: null,
      hasAlpha: null, animated: false, palette: [],
    };
  }
  const width = buf.readUInt16LE(6);
  const height = buf.readUInt16LE(8);
  const packedGct = buf[10]!;
  let i = 13;
  const paletteSamples: Array<[number, number, number]> = [];

  if (packedGct & 0x80) {
    const gctCount = 1 << ((packedGct & 7) + 1);
    const gctBytes = gctCount * 3;
    for (let k = 0; k + 2 < gctBytes && i + k + 2 < buf.length; k += 3) {
      paletteSamples.push([buf[i + k]!, buf[i + k + 1]!, buf[i + k + 2]!]);
    }
    i += gctBytes;
  }

  let frames = 0;
  let cs = 0;
  let pendingDelay = 0;
  let hasAlpha = false;

  const skipSubBlocks = (): boolean => {
    while (i < buf.length) {
      const n = buf[i++]!;
      if (n === 0) return true;
      i += n;
    }
    return false;
  };

  while (i < buf.length) {
    const b = buf[i++]!;
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = buf[i++];
      if (label === 0xf9 && i + 5 <= buf.length && buf[i] === 4) {
        const gcePacked = buf[i + 1]!;
        if (gcePacked & 0x01) hasAlpha = true;
        pendingDelay = buf[i + 2]! | (buf[i + 3]! << 8);
      }
      if (!skipSubBlocks()) break;
    } else if (b === 0x2c) {
      if (i + 9 > buf.length) break;
      const packedLct = buf[i + 8]!;
      i += 9;
      if (packedLct & 0x80) {
        const lctBytes = 3 * (1 << ((packedLct & 7) + 1));
        if (paletteSamples.length === 0) {
          for (let k = 0; k + 2 < lctBytes && i + k + 2 < buf.length; k += 3) {
            paletteSamples.push([buf[i + k]!, buf[i + k + 1]!, buf[i + k + 2]!]);
          }
        }
        i += lctBytes;
      }
      i += 1; // LZW minimum code size
      if (!skipSubBlocks()) break;
      frames++;
      cs += pendingDelay > 0 ? pendingDelay : 10;
      pendingDelay = 0;
    } else {
      break;
    }
  }

  const animated = frames > 1;
  const durationSec = animated ? round3(cs / 100) : null;
  return {
    path: filePath,
    kind: 'gif',
    bytes,
    width,
    height,
    aspect: formatAspect(width, height),
    hasAlpha,
    animated,
    frameCount: frames || null,
    durationSec,
    palette: quantizeRgbSamples(paletteSamples, 6),
  };
}

function inspectJpegBuffer(buf: Buffer, filePath: string, bytes: number): AssetMetadata {
  let width: number | null = null;
  let height: number | null = null;
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let pos = 2;
    while (pos + 4 <= buf.length) {
      if (buf[pos] !== 0xff) break;
      while (pos < buf.length && buf[pos] === 0xff) pos++;
      if (pos >= buf.length) break;
      const marker = buf[pos++]!;
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (pos + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(pos);
      if (segLen < 2 || pos + segLen > buf.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7) {
        height = buf.readUInt16BE(pos + 3);
        width = buf.readUInt16BE(pos + 5);
        break;
      }
      pos += segLen;
    }
  }
  return {
    path: filePath,
    kind: 'image',
    bytes,
    width,
    height,
    aspect: formatAspect(width, height),
    hasAlpha: false,
    animated: false,
    frameCount: 1,
    palette: [],
  };
}

function inspectWebpBuffer(buf: Buffer, filePath: string, bytes: number): AssetMetadata {
  let width: number | null = null;
  let height: number | null = null;
  let hasAlpha = false;
  let animated = false;
  let frameCount = 1;
  let durationMs = 0;

  if (buf.length >= 20 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    let off = 12;
    let animFrames = 0;
    while (off + 8 <= buf.length) {
      const tag = buf.toString('ascii', off, off + 4);
      const len = buf.readUInt32LE(off + 4);
      const dataStart = off + 8;
      if (dataStart + len > buf.length) break;
      if (tag === 'VP8 ' && len >= 10 && width === null) {
        width = buf.readUInt16LE(dataStart + 6) & 0x3fff;
        height = buf.readUInt16LE(dataStart + 8) & 0x3fff;
      } else if (tag === 'VP8L' && len >= 5 && buf[dataStart] === 0x2f && width === null) {
        const b = buf.readUInt32LE(dataStart + 1);
        width = (b & 0x3fff) + 1;
        height = ((b >> 14) & 0x3fff) + 1;
        hasAlpha = Boolean((b >> 28) & 1);
      } else if (tag === 'VP8X' && len >= 10) {
        const flags = buf[dataStart]!;
        hasAlpha = Boolean(flags & 0x10);
        animated = Boolean(flags & 0x02);
        width = buf.readUIntLE(dataStart + 4, 3) + 1;
        height = buf.readUIntLE(dataStart + 7, 3) + 1;
      } else if (tag === 'ANMF' && len >= 16) {
        animFrames++;
        durationMs += buf.readUIntLE(dataStart + 12, 3);
      }
      off = dataStart + len + (len & 1);
    }
    if (animFrames > 0) {
      frameCount = animFrames;
      animated = animFrames > 1 || animated;
    }
  }

  return {
    path: filePath,
    kind: 'image',
    bytes,
    width,
    height,
    aspect: formatAspect(width, height),
    hasAlpha,
    animated,
    frameCount,
    ...(animated && durationMs > 0 ? { durationSec: round3(durationMs / 1000) } : {}),
    palette: [],
  };
}

interface ParsedVideoHeader {
  width: number | null;
  height: number | null;
  durationSec: number | null;
  frameCount: number | null;
  hasAlpha: boolean | null;
}

function parseMp4Moov(moov: Buffer): ParsedVideoHeader {
  let width: number | null = null;
  let height: number | null = null;
  let durationSec: number | null = null;
  let frameCount: number | null = null;

  const walk = (start: number, end: number, inVideoTrack: { isVideo: boolean; frames: number | null; w: number | null; h: number | null }) => {
    let off = start;
    while (off + 8 <= end) {
      let size = moov.readUInt32BE(off);
      const boxType = moov.toString('ascii', off + 4, off + 8);
      let hdr = 8;
      if (size === 1) {
        if (off + 16 > end) break;
        const hi = moov.readUInt32BE(off + 8);
        const lo = moov.readUInt32BE(off + 12);
        size = hi * 2 ** 32 + lo;
        hdr = 16;
      } else if (size === 0) {
        size = end - off;
      }
      if (size < hdr || off + size > end) break;
      const dStart = off + hdr;
      const dEnd = off + size;

      if (boxType === 'mvhd' && dEnd - dStart >= 20) {
        const version = moov[dStart]!;
        if (version === 0 && dEnd - dStart >= 20) {
          const timescale = moov.readUInt32BE(dStart + 12);
          const dur = moov.readUInt32BE(dStart + 16);
          if (timescale > 0 && dur > 0) durationSec = round3(dur / timescale);
        } else if (version === 1 && dEnd - dStart >= 32) {
          const timescale = moov.readUInt32BE(dStart + 20);
          const durHi = moov.readUInt32BE(dStart + 24);
          const durLo = moov.readUInt32BE(dStart + 28);
          const dur = durHi * 2 ** 32 + durLo;
          if (timescale > 0 && dur > 0) durationSec = round3(dur / timescale);
        }
      } else if (boxType === 'trak') {
        const trackState = { isVideo: false, frames: null as number | null, w: null as number | null, h: null as number | null };
        walk(dStart, dEnd, trackState);
        if (trackState.isVideo || (trackState.w && trackState.h && width === null)) {
          if (trackState.w && trackState.h) {
            width = trackState.w;
            height = trackState.h;
          }
          if (trackState.frames !== null) frameCount = trackState.frames;
        }
      } else if (boxType === 'tkhd' && dEnd - dStart >= 84) {
        const version = moov[dStart]!;
        const wOff = version === 1 ? dStart + 88 : dStart + 76;
        if (wOff + 8 <= dEnd) {
          const w = moov.readUInt32BE(wOff) >>> 16;
          const h = moov.readUInt32BE(wOff + 4) >>> 16;
          if (w > 0 && h > 0) {
            inVideoTrack.w = w;
            inVideoTrack.h = h;
          }
        }
      } else if (boxType === 'hdlr' && dEnd - dStart >= 12) {
        const sub = moov.toString('ascii', dStart + 8, dStart + 12);
        if (sub === 'vide') inVideoTrack.isVideo = true;
      } else if (boxType === 'stsz' && dEnd - dStart >= 12) {
        inVideoTrack.frames = moov.readUInt32BE(dStart + 8);
      } else if (boxType === 'stsd' && dEnd - dStart >= 40) {
        // Sample entry starts at dStart + 8
        const entryStart = dStart + 8;
        if (entryStart + 36 <= dEnd) {
          const codec = moov.toString('ascii', entryStart + 4, entryStart + 8);
          if (/^(avc1|hvc1|hev1|mp4v|vp09|av01|vp08|encv)$/i.test(codec)) {
            inVideoTrack.isVideo = true;
            const w = moov.readUInt16BE(entryStart + 32);
            const h = moov.readUInt16BE(entryStart + 34);
            if (w > 0 && h > 0) {
              inVideoTrack.w = w;
              inVideoTrack.h = h;
            }
          }
        }
      } else if (boxType === 'mdia' || boxType === 'minf' || boxType === 'stbl') {
        walk(dStart, dEnd, inVideoTrack);
      }
      off = dEnd;
    }
  };

  walk(0, moov.length, { isVideo: false, frames: null, w: null, h: null });
  return { width, height, durationSec, frameCount, hasAlpha: null };
}

function readEbmlVint(buf: Buffer, pos: number, maskFirstBit: boolean): { value: number; len: number } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos]!;
  if (first === 0) return null;
  let len = 1;
  let mask = 0x80;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || pos + len > buf.length) return null;
  let val = maskFirstBit ? (first & (mask - 1)) : first;
  for (let i = 1; i < len; i++) {
    val = val * 256 + buf[pos + i]!;
  }
  return { value: val, len };
}

function parseEbmlHeader(buf: Buffer): ParsedVideoHeader {
  let width: number | null = null;
  let height: number | null = null;
  let timecodeScale = 1_000_000;
  let rawDuration: number | null = null;
  let hasAlpha = false;

  const parseRange = (start: number, end: number, depth: number) => {
    if (depth > 5) return;
    let pos = start;
    while (pos < end) {
      const id = readEbmlVint(buf, pos, false);
      if (!id) break;
      pos += id.len;
      const sz = readEbmlVint(buf, pos, true);
      if (!sz) break;
      pos += sz.len;
      const dataEnd = Math.min(end, pos + sz.value);
      const eid = id.value;
      if (eid === 0x18538067 || eid === 0x1549a966 || eid === 0x1654ae6b || eid === 0xae || eid === 0xe0) {
        parseRange(pos, dataEnd, depth + 1);
      } else if (eid === 0x2ad7b1 && dataEnd - pos <= 8) {
        let v = 0;
        for (let k = pos; k < dataEnd; k++) v = v * 256 + buf[k]!;
        if (v > 0) timecodeScale = v;
      } else if (eid === 0x4489) {
        if (dataEnd - pos === 4) rawDuration = buf.readFloatBE(pos);
        else if (dataEnd - pos === 8) rawDuration = buf.readDoubleBE(pos);
      } else if (eid === 0xb0 && dataEnd - pos <= 4) {
        let v = 0;
        for (let k = pos; k < dataEnd; k++) v = v * 256 + buf[k]!;
        if (v > 0) width = v;
      } else if (eid === 0xba && dataEnd - pos <= 4) {
        let v = 0;
        for (let k = pos; k < dataEnd; k++) v = v * 256 + buf[k]!;
        if (v > 0) height = v;
      } else if (eid === 0x53c0 && dataEnd - pos >= 1) {
        if (buf[pos]! > 0) hasAlpha = true;
      }
      pos = dataEnd;
    }
  };

  parseRange(0, buf.length, 0);
  const durationSec = rawDuration && rawDuration > 0 ? round3((rawDuration * timecodeScale) / 1e9) : null;
  return { width, height, durationSec, frameCount: null, hasAlpha };
}

async function inspectVideoFile(filePath: string, ext: string, bytes: number): Promise<AssetMetadata> {
  let header: ParsedVideoHeader = { width: null, height: null, durationSec: null, frameCount: null, hasAlpha: null };
  const handle = await open(filePath, 'r');
  try {
    if (ext === '.webm' || ext === '.mkv') {
      const sample = Buffer.alloc(Math.min(bytes, 256 * 1024));
      const { bytesRead } = await handle.read(sample, 0, sample.length, 0);
      header = parseEbmlHeader(sample.subarray(0, bytesRead));
    } else {
      // Walk top-level ISO BMFF boxes by seeking past `mdat` so large MP4s inspect in < 2 ms
      const boxHdr = Buffer.alloc(16);
      let pos = 0;
      while (pos + 8 <= bytes) {
        const { bytesRead } = await handle.read(boxHdr, 0, Math.min(16, bytes - pos), pos);
        if (bytesRead < 8) break;
        let size = boxHdr.readUInt32BE(0);
        const boxType = boxHdr.toString('ascii', 4, 8);
        let hdrSize = 8;
        if (size === 1) {
          if (bytesRead < 16) break;
          size = boxHdr.readUInt32BE(8) * 2 ** 32 + boxHdr.readUInt32BE(12);
          hdrSize = 16;
        } else if (size === 0) {
          size = bytes - pos;
        }
        if (size < hdrSize || pos + size > bytes) break;
        if (boxType === 'moov' && size - hdrSize <= 16 * 1024 * 1024) {
          const moovBuf = Buffer.alloc(size - hdrSize);
          const moovRead = await handle.read(moovBuf, 0, moovBuf.length, pos + hdrSize);
          header = parseMp4Moov(moovBuf.subarray(0, moovRead.bytesRead));
          break;
        }
        pos += size;
      }
    }
  } finally {
    await handle.close();
  }

  return {
    path: filePath,
    kind: 'video',
    bytes,
    width: header.width,
    height: header.height,
    aspect: formatAspect(header.width, header.height),
    hasAlpha: header.hasAlpha,
    animated: true,
    frameCount: header.frameCount,
    durationSec: header.durationSec,
    palette: [],
  };
}

export async function resolveInspectableAssetPath(
  rawInput: string,
  opts: InspectAssetOptions = {},
): Promise<{ path: string } | { error: string }> {
  const raw = rawInput.trim();
  if (!raw) return { error: 'Asset path must be non-empty.' };
  const asked = raw.startsWith('file://') ? fileURLToPath(raw) : raw;

  if (opts.allowUnconfinedCli) {
    const abs = resolve(asked);
    try {
      const target = await realpath(abs);
      return { path: target };
    } catch {
      if (!isAbsolute(asked)) {
        const exportCandidate = join(getExportDir(), asked);
        if (existsSync(exportCandidate)) {
          try {
            return { path: await realpath(exportCandidate) };
          } catch { /* fall through */ }
        }
      }
      return { error: `Could not read "${rawInput}": no such file.` };
    }
  }

  const confined = await confineAssetPath(asked);
  if (!('error' in confined)) return confined;

  // Fallback to exportDir for bare/relative filenames or when localFiles is enabled
  if (!isAbsolute(asked)) {
    const inExport = join(getExportDir(), asked);
    if (existsSync(inExport)) {
      const retry = await confineAssetPath(inExport);
      if (!('error' in retry)) return retry;
    }
  } else if (capabilityAllowed('localFiles')) {
    const inExport = join(getExportDir(), basename(asked));
    if (existsSync(inExport)) {
      const retry = await confineAssetPath(inExport);
      if (!('error' in retry)) return retry;
    }
  }
  return confined;
}

type SniffedFormat = 'png' | 'jpeg' | 'gif' | 'webp' | 'svg' | 'mp4' | 'webm' | null;

function sniffAssetFormat(head: Buffer): SniffedFormat {
  if (
    head.length >= 8 &&
    head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
    head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a
  ) {
    return 'png';
  }
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return 'jpeg';
  }
  if (head.length >= 6) {
    const g = head.toString('ascii', 0, 6);
    if (g === 'GIF87a' || g === 'GIF89a') return 'gif';
  }
  if (head.length >= 12 && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  if (head.length >= 12 && head.toString('ascii', 4, 8) === 'ftyp') {
    return 'mp4';
  }
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return 'webm';
  }
  const textHead = head.subarray(0, 2048).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (/^<(?:svg\b|\?xml\b|!DOCTYPE\s+svg\b|!--)/i.test(textHead) && /<svg\b/i.test(textHead)) {
    return 'svg';
  }
  return null;
}

export async function inspectAssetMetadata(
  rawPath: string,
  opts: InspectAssetOptions = {},
): Promise<AssetMetadata | { path: string; error: string }> {
  const resolved = await resolveInspectableAssetPath(rawPath, opts);
  if ('error' in resolved) return { path: rawPath, error: resolved.error };

  const target = resolved.path;
  const ext = extname(target).toLowerCase();
  if (!IMAGE_EXTS.has(ext) && !GIF_EXTS.has(ext) && !SVG_EXTS.has(ext) && !VIDEO_EXTS.has(ext)) {
    return {
      path: target,
      error: `Unsupported asset extension "${ext || '(none)'}" for "${target}". Supported: png, jpg, jpeg, webp, gif, svg, mp4, m4v, mov, webm, mkv.`,
    };
  }

  let info;
  try {
    info = await stat(target);
  } catch (e) {
    return { path: target, error: `Could not stat "${target}": ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!info.isFile()) return { path: target, error: `"${target}" is not a file.` };

  // Peek header magic bytes first so mismatched extensions (e.g. JPEG bytes saved as .png) parse accurately
  const peekBuf = Buffer.alloc(Math.min(info.size, 2048));
  if (peekBuf.length > 0) {
    const handle = await open(target, 'r');
    try {
      await handle.read(peekBuf, 0, peekBuf.length, 0);
    } finally {
      await handle.close();
    }
  }
  const sniffed = sniffAssetFormat(peekBuf);

  if (sniffed === 'mp4' || sniffed === 'webm' || (!sniffed && VIDEO_EXTS.has(ext))) {
    const videoExt = sniffed === 'webm' ? '.webm' : sniffed === 'mp4' ? '.mp4' : ext;
    return inspectVideoFile(target, videoExt, info.size);
  }

  const buf = await readFile(target);
  const fullSniff = sniffed ?? sniffAssetFormat(buf);
  if (fullSniff === 'svg' || (!fullSniff && SVG_EXTS.has(ext))) return inspectSvgBuffer(buf, target, info.size);
  if (fullSniff === 'gif' || (!fullSniff && GIF_EXTS.has(ext))) return inspectGifBuffer(buf, target, info.size);
  if (fullSniff === 'png' || (!fullSniff && ext === '.png')) return inspectPngBuffer(buf, target, info.size);
  if (fullSniff === 'webp' || (!fullSniff && ext === '.webp')) return inspectWebpBuffer(buf, target, info.size);
  return inspectJpegBuffer(buf, target, info.size);
}

export async function inspectAssetMetadataList(
  paths: readonly string[],
  opts: InspectAssetOptions = {},
): Promise<Array<AssetMetadata | { path: string; error: string }>> {
  return Promise.all(paths.map((p) => inspectAssetMetadata(p, opts)));
}
