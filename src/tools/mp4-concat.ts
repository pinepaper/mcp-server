/**
 * Pure-JS ISO-BMFF (MP4) video segment concatenator for host-side parallel exports.
 *
 * Joins non-fragmented video-only MP4 segments sharing identical codec/sample descriptions
 * (`stsd`) into a single fast-start MP4 (`ftyp` + `moov` + `mdat`) without spawning external
 * binaries (`ffmpeg` / `child_process`).
 */

import { readFile, stat, writeFile } from '../utils/fs.js';

interface BoxSlice {
  type: string;
  start: number;
  headerSize: number;
  dataStart: number;
  end: number;
}

interface TimeToSampleEntry {
  count: number;
  delta: number;
}

interface CompositionOffsetEntry {
  count: number;
  offset: number;
}

interface SampleToChunkEntry {
  firstChunk: number;
  samplesPerChunk: number;
  sampleDescriptionIndex: number;
}

export interface ParsedVideoTrack {
  handler: string;
  mdhdTimescale: number;
  mdhdDuration: number;
  stsd: Uint8Array;
  stts: TimeToSampleEntry[];
  ctts: CompositionOffsetEntry[] | null;
  cttsSigned: boolean;
  stss: number[] | null;
  stsc: SampleToChunkEntry[];
  uniformSampleSize: number;
  sampleSizes: number[];
  sampleCount: number;
  chunkOffsets: number[];
  /** The track's edit list as written (`elst`), or null when it has none. Durations are in the movie timescale, media times in the track's. */
  edits: EditEntry[] | null;
  rawTrakBytes: Uint8Array;
}

export interface EditEntry {
  segmentDuration: number;
  /** -1 is an empty edit (a delay before the track starts). */
  mediaTime: number;
}

export interface Mp4Inspection {
  ok: boolean;
  reason?: string;
  fragmented?: boolean;
  trackHandlers: string[];
  mvhdTimescale?: number;
  video?: ParsedVideoTrack;
  audio?: ParsedVideoTrack;
  ftyp?: Uint8Array;
  moov?: Uint8Array;
}

export interface ConcatMp4Options {
  /** Allow joining matching `soun` audio tracks alongside `vide` (default false). */
  allowAudio?: boolean;
}

export type ConcatMp4Result =
  | { ok: true; data: Uint8Array; totalSamples: number; totalDurationSec: number }
  | { ok: false; reason: string };

const TD = new TextDecoder('ascii');
const TE = new TextEncoder();

function readU32(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function readI32(b: Uint8Array, off: number): number {
  return (b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3];
}

function readU64(b: Uint8Array, off: number): number {
  const hi = readU32(b, off);
  const lo = readU32(b, off + 4);
  return hi * 4294967296 + lo;
}

function readI64(b: Uint8Array, off: number): number {
  const hi = readI32(b, off);
  const lo = readU32(b, off + 4);
  return hi * 4294967296 + lo;
}

function writeU32(b: Uint8Array, off: number, v: number): void {
  const u = v >>> 0;
  b[off] = (u >>> 24) & 0xff;
  b[off + 1] = (u >>> 16) & 0xff;
  b[off + 2] = (u >>> 8) & 0xff;
  b[off + 3] = u & 0xff;
}

function writeI32(b: Uint8Array, off: number, v: number): void {
  writeU32(b, off, v | 0);
}

function writeU64(b: Uint8Array, off: number, v: number): void {
  const hi = Math.floor(v / 4294967296);
  const lo = v - hi * 4294967296;
  writeU32(b, off, hi);
  writeU32(b, off + 4, lo);
}

function makeBox(type: string, ...parts: Uint8Array[]): Uint8Array {
  let payloadLen = 0;
  for (const p of parts) payloadLen += p.length;
  const total = 8 + payloadLen;
  if (total <= 0xffffffff) {
    const out = new Uint8Array(total);
    writeU32(out, 0, total);
    out.set(TE.encode(type), 4);
    let pos = 8;
    for (const p of parts) {
      out.set(p, pos);
      pos += p.length;
    }
    return out;
  }
  const out = new Uint8Array(16 + payloadLen);
  writeU32(out, 0, 1);
  out.set(TE.encode(type), 4);
  writeU64(out, 8, 16 + payloadLen);
  let pos = 16;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function makeFullBox(type: string, version: number, flags: number, payload: Uint8Array): Uint8Array {
  const head = new Uint8Array(4);
  head[0] = version & 0xff;
  head[1] = (flags >>> 16) & 0xff;
  head[2] = (flags >>> 8) & 0xff;
  head[3] = flags & 0xff;
  return makeBox(type, head, payload);
}

function parseBoxes(b: Uint8Array, start = 0, end = b.length): BoxSlice[] | null {
  const out: BoxSlice[] = [];
  let pos = start;
  while (pos < end) {
    if (pos + 8 > end) return null;
    const size32 = readU32(b, pos);
    const type = TD.decode(b.subarray(pos + 4, pos + 8));
    let headerSize = 8;
    let size = size32;
    if (size32 === 1) {
      if (pos + 16 > end) return null;
      size = readU64(b, pos + 8);
      headerSize = 16;
    } else if (size32 === 0) {
      size = end - pos;
    }
    if (!Number.isFinite(size) || size < headerSize || pos + size > end) return null;
    out.push({ type, start: pos, headerSize, dataStart: pos + headerSize, end: pos + size });
    pos += size;
  }
  return out;
}

function findBox(boxes: BoxSlice[], type: string): BoxSlice | undefined {
  return boxes.find((x) => x.type === type);
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function parseMvhdTimescale(b: Uint8Array, box: BoxSlice): number | null {
  const d = box.dataStart;
  if (d + 4 > box.end) return null;
  const ver = b[d];
  if (ver === 0) {
    return d + 16 <= box.end ? readU32(b, d + 12) : null;
  }
  if (ver === 1) {
    return d + 24 <= box.end ? readU32(b, d + 20) : null;
  }
  return null;
}

function parseMdhd(b: Uint8Array, box: BoxSlice): { timescale: number; duration: number } | null {
  const d = box.dataStart;
  if (d + 4 > box.end) return null;
  const ver = b[d];
  if (ver === 0) {
    if (d + 20 > box.end) return null;
    return { timescale: readU32(b, d + 12), duration: readU32(b, d + 16) };
  }
  if (ver === 1) {
    if (d + 32 > box.end) return null;
    return { timescale: readU32(b, d + 20), duration: readU64(b, d + 24) };
  }
  return null;
}

function parseTrak(b: Uint8Array, trakBox: BoxSlice): { handler: string; track?: ParsedVideoTrack } | null {
  const trakChildren = parseBoxes(b, trakBox.dataStart, trakBox.end);
  if (!trakChildren) return null;
  const mdia = findBox(trakChildren, 'mdia');
  if (!mdia) return null;
  const mdiaChildren = parseBoxes(b, mdia.dataStart, mdia.end);
  if (!mdiaChildren) return null;
  const hdlr = findBox(mdiaChildren, 'hdlr');
  const mdhdBox = findBox(mdiaChildren, 'mdhd');
  const minf = findBox(mdiaChildren, 'minf');
  if (!hdlr || hdlr.dataStart + 12 > hdlr.end) return null;
  const handler = TD.decode(b.subarray(hdlr.dataStart + 8, hdlr.dataStart + 12));
  if (handler !== 'vide' && handler !== 'soun') return { handler };
  if (!mdhdBox || !minf) return null;
  const mdhd = parseMdhd(b, mdhdBox);
  if (!mdhd || mdhd.timescale <= 0) return null;

  const minfChildren = parseBoxes(b, minf.dataStart, minf.end);
  if (!minfChildren) return null;
  const stbl = findBox(minfChildren, 'stbl');
  if (!stbl) return null;
  const stblChildren = parseBoxes(b, stbl.dataStart, stbl.end);
  if (!stblChildren) return null;

  const stsdBox = findBox(stblChildren, 'stsd');
  const sttsBox = findBox(stblChildren, 'stts');
  const stscBox = findBox(stblChildren, 'stsc');
  const stszBox = findBox(stblChildren, 'stsz');
  const stcoBox = findBox(stblChildren, 'stco');
  const co64Box = findBox(stblChildren, 'co64');
  if (!stsdBox || !sttsBox || !stscBox || !stszBox || (!stcoBox && !co64Box)) return null;

  const stts: TimeToSampleEntry[] = [];
  if (sttsBox.dataStart + 8 > sttsBox.end) return null;
  const sttsCount = readU32(b, sttsBox.dataStart + 4);
  if (sttsBox.dataStart + 8 + sttsCount * 8 > sttsBox.end) return null;
  for (let i = 0; i < sttsCount; i++) {
    const off = sttsBox.dataStart + 8 + i * 8;
    stts.push({ count: readU32(b, off), delta: readU32(b, off + 4) });
  }

  let ctts: CompositionOffsetEntry[] | null = null;
  let cttsSigned = false;
  const cttsBox = findBox(stblChildren, 'ctts');
  if (cttsBox) {
    if (cttsBox.dataStart + 8 > cttsBox.end) return null;
    const ver = b[cttsBox.dataStart];
    cttsSigned = ver === 1;
    const cttsCount = readU32(b, cttsBox.dataStart + 4);
    if (cttsBox.dataStart + 8 + cttsCount * 8 > cttsBox.end) return null;
    ctts = [];
    for (let i = 0; i < cttsCount; i++) {
      const off = cttsBox.dataStart + 8 + i * 8;
      ctts.push({
        count: readU32(b, off),
        offset: ver === 1 ? readI32(b, off + 4) : readU32(b, off + 4),
      });
    }
  }

  let stss: number[] | null = null;
  const stssBox = findBox(stblChildren, 'stss');
  if (stssBox) {
    if (stssBox.dataStart + 8 > stssBox.end) return null;
    const stssCount = readU32(b, stssBox.dataStart + 4);
    if (stssBox.dataStart + 8 + stssCount * 4 > stssBox.end) return null;
    stss = [];
    for (let i = 0; i < stssCount; i++) stss.push(readU32(b, stssBox.dataStart + 8 + i * 4));
  }

  const stsc: SampleToChunkEntry[] = [];
  if (stscBox.dataStart + 8 > stscBox.end) return null;
  const stscCount = readU32(b, stscBox.dataStart + 4);
  if (stscBox.dataStart + 8 + stscCount * 12 > stscBox.end) return null;
  for (let i = 0; i < stscCount; i++) {
    const off = stscBox.dataStart + 8 + i * 12;
    stsc.push({
      firstChunk: readU32(b, off),
      samplesPerChunk: readU32(b, off + 4),
      sampleDescriptionIndex: readU32(b, off + 8),
    });
  }

  if (stszBox.dataStart + 12 > stszBox.end) return null;
  const uniformSampleSize = readU32(b, stszBox.dataStart + 4);
  const sampleCount = readU32(b, stszBox.dataStart + 8);
  const sampleSizes: number[] = [];
  if (uniformSampleSize === 0) {
    if (stszBox.dataStart + 12 + sampleCount * 4 > stszBox.end) return null;
    for (let i = 0; i < sampleCount; i++) {
      sampleSizes.push(readU32(b, stszBox.dataStart + 12 + i * 4));
    }
  }

  let edits: EditEntry[] | null = null;
  const edtsBox = findBox(trakChildren, 'edts');
  if (edtsBox) {
    const edtsChildren = parseBoxes(b, edtsBox.dataStart, edtsBox.end);
    if (!edtsChildren) return null;
    const elst = findBox(edtsChildren, 'elst');
    if (elst) {
      const d = elst.dataStart;
      if (d + 8 > elst.end) return null;
      const ver = b[d];
      const n = readU32(b, d + 4);
      const stride = ver === 1 ? 20 : 12;
      if (d + 8 + n * stride > elst.end) return null;
      edits = [];
      for (let i = 0; i < n; i++) {
        const off = d + 8 + i * stride;
        edits.push(ver === 1
          ? { segmentDuration: readU64(b, off), mediaTime: readI64(b, off + 8) }
          : { segmentDuration: readU32(b, off), mediaTime: readI32(b, off + 4) });
      }
    }
  }

  const chunkOffsets: number[] = [];
  if (stcoBox) {
    if (stcoBox.dataStart + 8 > stcoBox.end) return null;
    const n = readU32(b, stcoBox.dataStart + 4);
    if (stcoBox.dataStart + 8 + n * 4 > stcoBox.end) return null;
    for (let i = 0; i < n; i++) chunkOffsets.push(readU32(b, stcoBox.dataStart + 8 + i * 4));
  } else if (co64Box) {
    if (co64Box.dataStart + 8 > co64Box.end) return null;
    const n = readU32(b, co64Box.dataStart + 4);
    if (co64Box.dataStart + 8 + n * 8 > co64Box.end) return null;
    for (let i = 0; i < n; i++) chunkOffsets.push(readU64(b, co64Box.dataStart + 8 + i * 8));
  }

  return {
    handler,
    track: {
      handler,
      mdhdTimescale: mdhd.timescale,
      mdhdDuration: mdhd.duration,
      stsd: b.subarray(stsdBox.start, stsdBox.end),
      stts,
      ctts,
      cttsSigned,
      stss,
      stsc,
      uniformSampleSize,
      sampleSizes,
      sampleCount,
      chunkOffsets,
      edits,
      rawTrakBytes: b.subarray(trakBox.start, trakBox.end),
    },
  };
}

/** Inspect an MP4 buffer's tracks, container structure, and sample metadata. */
export function inspectMp4Tracks(bytes: Uint8Array): Mp4Inspection {
  const top = parseBoxes(bytes);
  if (!top) return { ok: false, reason: 'invalid MP4 box framing', trackHandlers: [] };
  if (findBox(top, 'moof')) return { ok: false, reason: 'fragmented MP4 (moof) not supported', fragmented: true, trackHandlers: [] };
  const moovBox = findBox(top, 'moov');
  if (!moovBox) return { ok: false, reason: 'missing moov box', trackHandlers: [] };
  const moovChildren = parseBoxes(bytes, moovBox.dataStart, moovBox.end);
  if (!moovChildren) return { ok: false, reason: 'invalid moov box framing', trackHandlers: [] };
  if (findBox(moovChildren, 'mvex')) return { ok: false, reason: 'fragmented MP4 (mvex) not supported', fragmented: true, trackHandlers: [] };

  const mvhdBox = findBox(moovChildren, 'mvhd');
  const mvhdTimescale = mvhdBox ? parseMvhdTimescale(bytes, mvhdBox) : null;
  if (!mvhdTimescale) return { ok: false, reason: 'missing or invalid mvhd box', trackHandlers: [] };

  const trackHandlers: string[] = [];
  let video: ParsedVideoTrack | undefined;
  let audio: ParsedVideoTrack | undefined;
  let videoCount = 0;
  let audioCount = 0;
  for (const child of moovChildren) {
    if (child.type !== 'trak') continue;
    const parsed = parseTrak(bytes, child);
    if (!parsed) return { ok: false, reason: 'unreadable trak box', trackHandlers };
    trackHandlers.push(parsed.handler);
    if (parsed.handler === 'vide') {
      videoCount++;
      video = parsed.track;
    } else if (parsed.handler === 'soun') {
      audioCount++;
      audio = parsed.track;
    }
  }
  if (videoCount !== 1 || !video) {
    return { ok: false, reason: `expected 1 video track, found ${videoCount}`, trackHandlers };
  }
  if (audioCount > 1) {
    return { ok: false, reason: `expected at most 1 audio track, found ${audioCount}`, trackHandlers };
  }
  const ftypBox = findBox(top, 'ftyp');
  return {
    ok: true,
    trackHandlers,
    mvhdTimescale,
    video,
    ...(audio ? { audio } : {}),
    ftyp: ftypBox ? bytes.subarray(ftypBox.start, ftypBox.end) : undefined,
    moov: bytes.subarray(moovBox.start, moovBox.end),
  };
}

function samplesInChunk(stsc: SampleToChunkEntry[], chunkIndex1: number): number {
  let spc = stsc[0]?.samplesPerChunk ?? 0;
  for (let i = 0; i < stsc.length; i++) {
    if (stsc[i].firstChunk <= chunkIndex1) spc = stsc[i].samplesPerChunk;
    else break;
  }
  return spc;
}

function extractSegmentChunks(segBytes: Uint8Array, v: ParsedVideoTrack): Uint8Array[] | string {
  const chunks: Uint8Array[] = [];
  let sampleIdx = 0;
  for (let c = 0; c < v.chunkOffsets.length; c++) {
    const spc = samplesInChunk(v.stsc, c + 1);
    if (spc <= 0) continue;
    if (sampleIdx + spc > v.sampleCount) return 'chunk sample count exceeds stsz sampleCount';
    let chunkBytes = 0;
    if (v.uniformSampleSize > 0) {
      chunkBytes = v.uniformSampleSize * spc;
    } else {
      for (let s = 0; s < spc; s++) chunkBytes += v.sampleSizes[sampleIdx + s];
    }
    const off = v.chunkOffsets[c];
    if (off < 0 || off + chunkBytes > segBytes.length) return 'chunk offset out of bounds';
    chunks.push(segBytes.subarray(off, off + chunkBytes));
    sampleIdx += spc;
  }
  if (sampleIdx !== v.sampleCount) return `sample count mismatch: indexed ${sampleIdx} of ${v.sampleCount}`;
  return chunks;
}

function patchDurationBox(boxBytes: Uint8Array, type: 'mvhd' | 'tkhd' | 'mdhd', duration: number): Uint8Array {
  const boxes = parseBoxes(boxBytes);
  if (!boxes || boxes.length !== 1) return boxBytes;
  const box = boxes[0];
  const out = new Uint8Array(boxBytes);
  const d = box.dataStart;
  const ver = out[d];
  if (type === 'mvhd' || type === 'mdhd') {
    if (ver === 0) writeU32(out, d + 16, duration);
    else writeU64(out, d + 24, duration);
  } else {
    if (ver === 0) writeU32(out, d + 20, duration);
    else writeU64(out, d + 28, duration);
  }
  return out;
}

function patchEdtsBox(edtsBytes: Uint8Array, segmentDuration: number): Uint8Array {
  const top = parseBoxes(edtsBytes);
  if (!top || top.length !== 1) return edtsBytes;
  const children = parseBoxes(edtsBytes, top[0].dataStart, top[0].end);
  if (!children) return edtsBytes;
  const elst = findBox(children, 'elst');
  if (!elst) return edtsBytes;
  const d = elst.dataStart;
  const ver = edtsBytes[d];
  const count = readU32(edtsBytes, d + 4);
  if (count !== 1) {
    // Keep only single-entry timeline; drop multi-entry edit list rather than clipping playback.
    const empty = new Uint8Array(0);
    void empty;
    return new Uint8Array(0);
  }
  const out = new Uint8Array(edtsBytes);
  if (ver === 0) writeU32(out, d + 8, segmentDuration);
  else writeU64(out, d + 8, segmentDuration);
  return out;
}

function buildStts(entries: TimeToSampleEntry[]): Uint8Array {
  const coalesced: TimeToSampleEntry[] = [];
  for (const e of entries) {
    if (e.count <= 0) continue;
    const prev = coalesced[coalesced.length - 1];
    if (prev && prev.delta === e.delta) prev.count += e.count;
    else coalesced.push({ count: e.count, delta: e.delta });
  }
  const payload = new Uint8Array(4 + coalesced.length * 8);
  writeU32(payload, 0, coalesced.length);
  for (let i = 0; i < coalesced.length; i++) {
    writeU32(payload, 4 + i * 8, coalesced[i].count);
    writeU32(payload, 8 + i * 8, coalesced[i].delta);
  }
  return makeFullBox('stts', 0, 0, payload);
}

function buildCtts(entries: CompositionOffsetEntry[], signed: boolean): Uint8Array {
  const coalesced: CompositionOffsetEntry[] = [];
  for (const e of entries) {
    if (e.count <= 0) continue;
    const prev = coalesced[coalesced.length - 1];
    if (prev && prev.offset === e.offset) prev.count += e.count;
    else coalesced.push({ count: e.count, offset: e.offset });
  }
  const payload = new Uint8Array(4 + coalesced.length * 8);
  writeU32(payload, 0, coalesced.length);
  for (let i = 0; i < coalesced.length; i++) {
    writeU32(payload, 4 + i * 8, coalesced[i].count);
    if (signed) writeI32(payload, 8 + i * 8, coalesced[i].offset);
    else writeU32(payload, 8 + i * 8, coalesced[i].offset);
  }
  return makeFullBox('ctts', signed ? 1 : 0, 0, payload);
}

function buildStss(syncIndices: number[]): Uint8Array {
  const payload = new Uint8Array(4 + syncIndices.length * 4);
  writeU32(payload, 0, syncIndices.length);
  for (let i = 0; i < syncIndices.length; i++) writeU32(payload, 4 + i * 4, syncIndices[i]);
  return makeFullBox('stss', 0, 0, payload);
}

function buildStsc(samplesPerChunkList: number[]): Uint8Array {
  const entries: SampleToChunkEntry[] = [];
  for (let i = 0; i < samplesPerChunkList.length; i++) {
    const spc = samplesPerChunkList[i];
    const prev = entries[entries.length - 1];
    if (!prev || prev.samplesPerChunk !== spc) {
      entries.push({ firstChunk: i + 1, samplesPerChunk: spc, sampleDescriptionIndex: 1 });
    }
  }
  const payload = new Uint8Array(4 + entries.length * 12);
  writeU32(payload, 0, entries.length);
  for (let i = 0; i < entries.length; i++) {
    writeU32(payload, 4 + i * 12, entries[i].firstChunk);
    writeU32(payload, 8 + i * 12, entries[i].samplesPerChunk);
    writeU32(payload, 12 + i * 12, entries[i].sampleDescriptionIndex);
  }
  return makeFullBox('stsc', 0, 0, payload);
}

function buildStsz(uniformSize: number, sizes: number[], totalSamples: number): Uint8Array {
  const count = totalSamples;
  const payload = new Uint8Array(8 + (uniformSize === 0 ? count * 4 : 0));
  writeU32(payload, 0, uniformSize);
  writeU32(payload, 4, count);
  if (uniformSize === 0) {
    for (let i = 0; i < count; i++) writeU32(payload, 8 + i * 4, sizes[i]);
  }
  return makeFullBox('stsz', 0, 0, payload);
}

function buildOffsetsBox(offsets: number[], use64: boolean): Uint8Array {
  if (!use64) {
    const payload = new Uint8Array(4 + offsets.length * 4);
    writeU32(payload, 0, offsets.length);
    for (let i = 0; i < offsets.length; i++) writeU32(payload, 4 + i * 4, offsets[i]);
    return makeFullBox('stco', 0, 0, payload);
  }
  const payload = new Uint8Array(4 + offsets.length * 8);
  writeU32(payload, 0, offsets.length);
  for (let i = 0; i < offsets.length; i++) writeU64(payload, 4 + i * 8, offsets[i]);
  return makeFullBox('co64', 0, 0, payload);
}

interface StblBoxesWithoutOffsets {
  stts: Uint8Array;
  ctts: Uint8Array | null;
  stss: Uint8Array | null;
  stsc: Uint8Array;
  stsz: Uint8Array;
}

interface TrackBuildSpec {
  mdhdDuration: number;
  stbl: StblBoxesWithoutOffsets & { offsets: Uint8Array };
}

interface MergedTrack {
  perSegmentChunks: Uint8Array[][];
  segmentByteSizes: number[];
  totalPayloadBytes: number;
  totalMdhdDuration: number;
  totalSamples: number;
  stblBase: StblBoxesWithoutOffsets;
}

/**
 * Joining holds every segment and the joined file in memory at once, and a Node buffer read is limited to 2 GiB. A film whose
 * segments add up to more than this is not joined here: the caller is told, and runs the export on one page.
 */
export const MAX_JOIN_INPUT_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * What a join can and cannot keep of a track's edit list. The joined track carries segment 1's edit list with its duration
 * stretched over the whole film, so every segment must have said the same thing: one entry that starts the media at the same
 * time (0 when there is none). An empty edit (a delayed start) or several entries would be dropped or applied once, and the
 * track would start in the wrong place; a segment that starts its media later than the first would put that offset in the
 * middle of the film. Those joins are refused, with the reason, rather than written wrong.
 */
function checkEditLists(tracks: ParsedVideoTrack[], label: string): string | null {
  const first = tracks[0].edits;
  const firstMediaTime = first && first.length === 1 ? first[0].mediaTime : 0;
  for (let i = 0; i < tracks.length; i++) {
    const e = tracks[i].edits;
    if (e && e.length > 1) return `segment ${i + 1} ${label} track has an edit list of ${e.length} entries (a delayed start), which a join cannot keep`;
    const mt = e && e.length === 1 ? e[0].mediaTime : 0;
    if (mt < 0) return `segment ${i + 1} ${label} track starts after an empty edit, which a join cannot keep`;
    if (mt !== firstMediaTime) return `segment ${i + 1} ${label} track edit list (media time ${mt}) differs from segment 1 (${firstMediaTime})`;
  }
  return null;
}

/**
 * An audio segment written on its own begins with encoder priming that its edit list skips (media time = the priming). Joined
 * into one stream, the first segment's edit list skips its priming, and every later segment's priming would stay in the middle
 * of the film and push all the sound after it later by that much. They are dropped here, so the sound after each seam is where
 * the picture says it is. Returns the leading samples to drop from segment `i` (0 for the first segment and for video).
 */
function primingSamplesToDrop(track: ParsedVideoTrack, index: number, handler: 'vide' | 'soun'): number | string {
  if (handler !== 'soun' || index === 0) return 0;
  const mt = track.edits && track.edits.length === 1 ? track.edits[0].mediaTime : 0;
  if (mt <= 0) return 0;
  const delta = track.stts[0]?.delta ?? 0;
  if (delta <= 0 || mt % delta !== 0) return `segment ${index + 1} audio priming (${mt}) is not a whole number of frames (${delta}), which a join cannot remove`;
  return mt / delta;
}

/** A parsed track and its chunks without their first `skip` samples (stts, ctts, stss, stsz and the bytes all agree). */
function dropLeadingSamples(t: ParsedVideoTrack, chunks: Uint8Array[], skip: number): { track: ParsedVideoTrack; chunks: Uint8Array[] } | string {
  if (skip <= 0) return { track: t, chunks };
  if (skip >= t.sampleCount) return 'priming covers the whole track';
  let skipBytes = 0;
  for (let s = 0; s < skip; s++) skipBytes += t.uniformSampleSize > 0 ? t.uniformSampleSize : t.sampleSizes[s];
  const outChunks: Uint8Array[] = [];
  let left = skipBytes;
  for (const c of chunks) {
    if (left >= c.length) { left -= c.length; continue; }
    outChunks.push(left > 0 ? c.subarray(left) : c);
    left = 0;
  }
  const dropEntries = <E extends { count: number }>(entries: E[]): E[] => {
    let n = skip;
    const out: E[] = [];
    for (const e of entries) {
      if (n >= e.count) { n -= e.count; continue; }
      out.push({ ...e, count: e.count - n });
      n = 0;
    }
    return out;
  };
  return {
    track: {
      ...t,
      stts: dropEntries(t.stts),
      ctts: t.ctts ? dropEntries(t.ctts) : null,
      stss: t.stss ? t.stss.filter((x) => x > skip).map((x) => x - skip) : null,
      sampleSizes: t.uniformSampleSize > 0 ? t.sampleSizes : t.sampleSizes.slice(skip),
      sampleCount: t.sampleCount - skip,
      edits: null,
    },
    chunks: outChunks,
  };
}

/**
 * An audio segment's last frame is usually only part sound: the encoder fills the frame, and the segment's edit list says where
 * the sound ends. Some writers shorten that frame's duration to match; others leave it whole and let the edit list alone carry
 * the end. Joined as written, the second kind leaves that filler before the next segment, and the sound after every seam comes
 * late by it. Returns how much of the segment's last frame lies past the end its edit list gives (0 when there is none, or when
 * the edit list does not say), in the track's timescale.
 */
function trailingPaddingToTrim(track: ParsedVideoTrack, movieTimescale: number | undefined): number {
  const e = track.edits && track.edits.length === 1 ? track.edits[0] : null;
  if (!e || e.mediaTime < 0 || !movieTimescale || track.stts.length === 0) return 0;
  let media = 0;
  for (const x of track.stts) media += x.count * x.delta;
  const sound = Math.round(e.segmentDuration * (track.mdhdTimescale / movieTimescale));
  const pad = media - e.mediaTime - sound;
  const lastDelta = track.stts[track.stts.length - 1].delta;
  return pad > 0 && pad < lastDelta ? pad : 0;
}

/** A track's time-to-sample entries with its last sample shortened by `pad`. */
function shortenLastSample(stts: TimeToSampleEntry[], pad: number): TimeToSampleEntry[] {
  const out = stts.map((x) => ({ ...x }));
  const last = out[out.length - 1];
  if (last.count === 1) last.delta -= pad;
  else { last.count -= 1; out.push({ count: 1, delta: last.delta - pad }); }
  return out;
}

function mergeTrackSegments(buffers: Uint8Array[], parsedTracks: ParsedVideoTrack[], handler: 'vide' | 'soun', movieTimescales: Array<number | undefined> = []): MergedTrack | string {
  const tracks = parsedTracks.slice();
  const perSegmentChunks: Uint8Array[][] = [];
  const segmentByteSizes: number[] = [];
  let totalPayloadBytes = 0;
  const allStts: TimeToSampleEntry[] = [];
  const allSizes: number[] = [];
  const samplesPerChunkList: number[] = [];
  let totalSamples = 0;
  let totalMdhdDuration = 0;

  const anyCtts = tracks.some((t) => t.ctts !== null);
  const anyCttsSigned = tracks.some((t) => t.cttsSigned);
  const allCtts: CompositionOffsetEntry[] = [];
  const anyStss = tracks.some((t) => t.stss !== null);
  const allStss: number[] = [];

  for (let i = 0; i < buffers.length; i++) {
    let t = tracks[i];
    let extracted = extractSegmentChunks(buffers[i], t);
    if (typeof extracted === 'string') return `segment ${i + 1}: ${extracted}`;
    // Read from the segment as written, before its priming is dropped (that drops its edit list with it).
    const pad = handler === 'soun' && i < buffers.length - 1 ? trailingPaddingToTrim(t, movieTimescales[i]) : 0;
    const skip = primingSamplesToDrop(t, i, handler);
    if (typeof skip === 'string') return skip;
    if (skip > 0) {
      const trimmed = dropLeadingSamples(t, extracted, skip);
      if (typeof trimmed === 'string') return `segment ${i + 1}: ${trimmed}`;
      t = trimmed.track;
      extracted = trimmed.chunks;
    }
    perSegmentChunks.push(extracted);

    let segBytes = 0;
    for (const c of extracted) segBytes += c.length;
    segmentByteSizes.push(segBytes);
    totalPayloadBytes += segBytes;

    for (const e of pad > 0 ? shortenLastSample(t.stts, pad) : t.stts) {
      allStts.push(e);
      totalMdhdDuration += e.count * e.delta;
    }

    if (anyCtts) {
      if (t.ctts) {
        for (const e of t.ctts) allCtts.push(e);
      } else if (t.sampleCount > 0) {
        allCtts.push({ count: t.sampleCount, offset: 0 });
      }
    }

    if (anyStss) {
      if (t.stss) {
        for (const s of t.stss) allStss.push(totalSamples + s);
      } else {
        for (let s = 1; s <= t.sampleCount; s++) allStss.push(totalSamples + s);
      }
    }

    if (t.uniformSampleSize > 0) {
      for (let s = 0; s < t.sampleCount; s++) allSizes.push(t.uniformSampleSize);
    } else {
      for (const s of t.sampleSizes) allSizes.push(s);
    }
    samplesPerChunkList.push(t.sampleCount);
    totalSamples += t.sampleCount;
  }

  const uniformSize = allSizes.length > 0 && allSizes.every((s) => s === allSizes[0]) ? allSizes[0] : 0;
  return {
    perSegmentChunks,
    segmentByteSizes,
    totalPayloadBytes,
    totalMdhdDuration,
    totalSamples,
    stblBase: {
      stts: buildStts(allStts),
      ctts: anyCtts ? buildCtts(allCtts, anyCttsSigned) : null,
      stss: anyStss ? buildStss(allStss) : null,
      stsc: buildStsc(samplesPerChunkList),
      stsz: buildStsz(uniformSize, allSizes, totalSamples),
    },
  };
}

function rebuildMoov(
  insp0: Mp4Inspection,
  mvhdDuration: number,
  trackSpecs: Partial<Record<'vide' | 'soun', TrackBuildSpec>>
): Uint8Array {
  const moov = insp0.moov!;
  const moovBoxes = parseBoxes(moov);
  const moovChildren = parseBoxes(moov, moovBoxes![0].dataStart, moovBoxes![0].end)!;
  const outMoovParts: Uint8Array[] = [];
  for (const child of moovChildren) {
    const slice = moov.subarray(child.start, child.end);
    if (child.type === 'mvhd') {
      outMoovParts.push(patchDurationBox(slice, 'mvhd', mvhdDuration));
    } else if (child.type === 'trak') {
      const trakChildren = parseBoxes(moov, child.dataStart, child.end)!;
      const hdlrChild = (() => {
        const m = findBox(trakChildren, 'mdia');
        const mc = m ? parseBoxes(moov, m.dataStart, m.end) : null;
        const h = mc ? findBox(mc, 'hdlr') : null;
        return h ? TD.decode(moov.subarray(h.dataStart + 8, h.dataStart + 12)) : '';
      })();
      const spec = hdlrChild === 'vide' || hdlrChild === 'soun' ? trackSpecs[hdlrChild] : undefined;
      if (!spec) {
        outMoovParts.push(slice);
        continue;
      }
      const stblParts = spec.stbl;
      const outTrakParts: Uint8Array[] = [];
      for (const tc of trakChildren) {
        const ts = moov.subarray(tc.start, tc.end);
        if (tc.type === 'tkhd') outTrakParts.push(patchDurationBox(ts, 'tkhd', mvhdDuration));
        else if (tc.type === 'edts') {
          const patched = patchEdtsBox(ts, mvhdDuration);
          if (patched.length) outTrakParts.push(patched);
        } else if (tc.type === 'mdia') {
          const mdiaChildren = parseBoxes(moov, tc.dataStart, tc.end)!;
          const outMdiaParts: Uint8Array[] = [];
          for (const mc of mdiaChildren) {
            const ms = moov.subarray(mc.start, mc.end);
            if (mc.type === 'mdhd') outMdiaParts.push(patchDurationBox(ms, 'mdhd', spec.mdhdDuration));
            else if (mc.type === 'minf') {
              const minfChildren = parseBoxes(moov, mc.dataStart, mc.end)!;
              const outMinfParts: Uint8Array[] = [];
              for (const mfc of minfChildren) {
                const mfs = moov.subarray(mfc.start, mfc.end);
                if (mfc.type === 'stbl') {
                  const stblChildren = parseBoxes(moov, mfc.dataStart, mfc.end)!;
                  const outStblParts: Uint8Array[] = [];
                  for (const sc of stblChildren) {
                    if (sc.type === 'stsd') outStblParts.push(moov.subarray(sc.start, sc.end));
                  }
                  outStblParts.push(stblParts.stts);
                  if (stblParts.ctts) outStblParts.push(stblParts.ctts);
                  if (stblParts.stss) outStblParts.push(stblParts.stss);
                  outStblParts.push(stblParts.stsc, stblParts.stsz, stblParts.offsets);
                  outMinfParts.push(makeBox('stbl', ...outStblParts));
                } else {
                  outMinfParts.push(mfs);
                }
              }
              outMdiaParts.push(makeBox('minf', ...outMinfParts));
            } else {
              outMdiaParts.push(ms);
            }
          }
          outTrakParts.push(makeBox('mdia', ...outMdiaParts));
        } else {
          outTrakParts.push(ts);
        }
      }
      outMoovParts.push(makeBox('trak', ...outTrakParts));
    } else {
      outMoovParts.push(slice);
    }
  }
  return makeBox('moov', ...outMoovParts);
}

/**
 * A check of the joined file, by reading it back: the layout is fast-start (moov before mdat), every track has the samples and
 * duration it was meant to have, every sample lies inside the file, and the samples fill the mdat exactly.
 */
export function verifyJoinedMp4(
  data: Uint8Array,
  expect: { videoSamples: number; videoMdhdDuration: number; audioSamples?: number; audioMdhdDuration?: number }
): string | null {
  const top = parseBoxes(data);
  if (!top) return 'the boxes do not frame the file';
  const moov = findBox(top, 'moov');
  const mdat = findBox(top, 'mdat');
  if (!moov || !mdat) return 'moov or mdat is missing';
  if (moov.start > mdat.start) return 'moov is after mdat (not fast-start)';
  const insp = inspectMp4Tracks(data);
  if (!insp.ok || !insp.video) return `it does not read back: ${insp.reason ?? 'no video track'}`;
  const sum = (entries: Array<{ count: number; delta: number }>) => entries.reduce((n, e) => n + e.count * e.delta, 0);
  const tracks: Array<[string, ParsedVideoTrack, number, number]> = [['video', insp.video, expect.videoSamples, expect.videoMdhdDuration]];
  if (expect.audioSamples !== undefined) {
    if (!insp.audio) return 'the audio track is missing';
    tracks.push(['audio', insp.audio, expect.audioSamples, expect.audioMdhdDuration ?? 0]);
  } else if (insp.audio) {
    return 'an audio track appeared that was not joined';
  }
  let payload = 0;
  for (const [label, t, samples, duration] of tracks) {
    if (t.sampleCount !== samples) return `${label} has ${t.sampleCount} samples, expected ${samples}`;
    if (sum(t.stts) !== duration || t.mdhdDuration !== duration) return `${label} duration ${t.mdhdDuration} (stts ${sum(t.stts)}), expected ${duration}`;
    if (t.stts.reduce((n, e) => n + e.count, 0) !== samples) return `${label} stts covers a different number of samples than stsz`;
    if (t.stss) {
      let prev = 0;
      for (const x of t.stss) {
        if (x <= prev || x > samples) return `${label} stss lists sample ${x} out of order or beyond ${samples}`;
        prev = x;
      }
    }
    const chunks = extractSegmentChunks(data, t);
    if (typeof chunks === 'string') return `${label}: ${chunks}`;
    for (const c of chunks) payload += c.length;
    for (let i = 0; i < t.chunkOffsets.length; i++) {
      if (t.chunkOffsets[i] < mdat.dataStart || t.chunkOffsets[i] >= mdat.end) return `${label} chunk ${i + 1} starts outside mdat`;
    }
  }
  if (payload !== mdat.end - mdat.dataStart) return `the samples hold ${payload} bytes and mdat ${mdat.end - mdat.dataStart}`;
  return null;
}

/** Concatenate multiple MP4 buffers with identical codec configurations into one fast-start MP4. */
export function concatMp4VideoBuffers(buffers: Uint8Array[], options: ConcatMp4Options = {}): ConcatMp4Result {
  if (buffers.length === 0) return { ok: false, reason: 'no segment buffers to concatenate' };
  const inputBytes = buffers.reduce((n, b) => n + b.length, 0);
  if (inputBytes > MAX_JOIN_INPUT_BYTES) {
    return { ok: false, reason: `the segments add up to ${Math.round(inputBytes / 1048576)} MB, more than the ${MAX_JOIN_INPUT_BYTES / 1048576} MB a join holds in memory` };
  }
  const inspections = buffers.map(inspectMp4Tracks);
  for (let i = 0; i < inspections.length; i++) {
    const ins = inspections[i];
    if (!ins.ok || !ins.video) return { ok: false, reason: `segment ${i + 1}: ${ins.reason}` };
    if (ins.trackHandlers.some((h) => h === 'soun') && options.allowAudio !== true) {
      return { ok: false, reason: 'pure-JS concat handles video-only MP4s; audio requires ffmpeg' };
    }
    const maxTracks = options.allowAudio ? 2 : 1;
    if (ins.trackHandlers.some((h) => h !== 'vide' && h !== 'soun') || ins.trackHandlers.length > maxTracks) {
      return { ok: false, reason: `segment ${i + 1} has ${ins.trackHandlers.length} tracks; expected ${options.allowAudio ? 'video/audio only' : '1 video track'}` };
    }
  }

  const audioPresentCount = inspections.filter((ins) => ins.audio !== undefined).length;
  if (audioPresentCount > 0 && audioPresentCount !== inspections.length) {
    return { ok: false, reason: 'segments mix audio and video-only tracks' };
  }
  const hasAudio = audioPresentCount > 0;

  const base = inspections[0];
  const baseVideo = base.video!;
  const baseAudio = base.audio;
  for (let i = 1; i < inspections.length; i++) {
    const v = inspections[i].video!;
    if (v.mdhdTimescale !== baseVideo.mdhdTimescale) {
      return { ok: false, reason: `segment ${i + 1} timescale ${v.mdhdTimescale} != ${baseVideo.mdhdTimescale}` };
    }
    if (!bytesEqual(v.stsd, baseVideo.stsd)) {
      return { ok: false, reason: `segment ${i + 1} codec configuration (stsd) differs from segment 1` };
    }
    if (hasAudio && baseAudio) {
      const a = inspections[i].audio!;
      if (a.mdhdTimescale !== baseAudio.mdhdTimescale) {
        return { ok: false, reason: `segment ${i + 1} audio timescale ${a.mdhdTimescale} != ${baseAudio.mdhdTimescale}` };
      }
      if (!bytesEqual(a.stsd, baseAudio.stsd)) {
        return { ok: false, reason: `segment ${i + 1} audio codec configuration (stsd) differs from segment 1` };
      }
    }
  }

  const editProblem = checkEditLists(inspections.map((ins) => ins.video!), 'video')
    ?? (hasAudio ? checkEditLists(inspections.map((ins) => ins.audio!), 'audio') : null);
  if (editProblem) return { ok: false, reason: editProblem };

  const mergedVideo = mergeTrackSegments(buffers, inspections.map((ins) => ins.video!), 'vide');
  if (typeof mergedVideo === 'string') return { ok: false, reason: mergedVideo };
  const mergedAudio = hasAudio ? mergeTrackSegments(buffers, inspections.map((ins) => ins.audio!), 'soun', inspections.map((ins) => ins.mvhdTimescale)) : null;
  if (typeof mergedAudio === 'string') return { ok: false, reason: `audio ${mergedAudio}` };

  const ftyp = base.ftyp ?? makeBox('ftyp', TE.encode('isom'), new Uint8Array([0, 0, 2, 0]), TE.encode('isomiso2avc1mp41'));
  const mvhdDuration = Math.round(mergedVideo.totalMdhdDuration * (base.mvhdTimescale! / baseVideo.mdhdTimescale));

  const videoRelOffsets: number[] = [];
  const audioRelOffsets: number[] = [];
  let rel = 0;
  for (let i = 0; i < buffers.length; i++) {
    videoRelOffsets.push(rel);
    rel += mergedVideo.segmentByteSizes[i];
    if (mergedAudio) {
      audioRelOffsets.push(rel);
      rel += mergedAudio.segmentByteSizes[i];
    }
  }
  const mdatPayloadBytes = rel;

  const buildSpecs = (baseOffset: number, use64: boolean): Partial<Record<'vide' | 'soun', TrackBuildSpec>> => ({
    vide: {
      mdhdDuration: mergedVideo.totalMdhdDuration,
      stbl: {
        ...mergedVideo.stblBase,
        offsets: buildOffsetsBox(videoRelOffsets.map((r) => baseOffset + r), use64),
      },
    },
    ...(mergedAudio ? {
      soun: {
        mdhdDuration: mergedAudio.totalMdhdDuration,
        stbl: {
          ...mergedAudio.stblBase,
          offsets: buildOffsetsBox(audioRelOffsets.map((r) => baseOffset + r), use64),
        },
      },
    } : {}),
  });

  const mdatHeaderSize = 8 + mdatPayloadBytes <= 0xffffffff ? 8 : 16;
  const moovPass1 = rebuildMoov(base, mvhdDuration, buildSpecs(0, false));
  const mdatDataStart32 = ftyp.length + moovPass1.length + mdatHeaderSize;
  const maxRel = Math.max(
    videoRelOffsets[videoRelOffsets.length - 1] ?? 0,
    audioRelOffsets[audioRelOffsets.length - 1] ?? 0
  );
  const needCo64 = mdatDataStart32 + maxRel > 0xffffffff;

  let moovFinal: Uint8Array;
  let mdatDataStart: number;
  if (!needCo64) {
    moovFinal = rebuildMoov(base, mvhdDuration, buildSpecs(mdatDataStart32, false));
    mdatDataStart = ftyp.length + moovFinal.length + mdatHeaderSize;
  } else {
    const moov64Measure = rebuildMoov(base, mvhdDuration, buildSpecs(0, true));
    mdatDataStart = ftyp.length + moov64Measure.length + mdatHeaderSize;
    moovFinal = rebuildMoov(base, mvhdDuration, buildSpecs(mdatDataStart, true));
  }

  const out = new Uint8Array(mdatDataStart + mdatPayloadBytes);
  out.set(ftyp, 0);
  out.set(moovFinal, ftyp.length);
  const mdatHeaderPos = ftyp.length + moovFinal.length;
  if (mdatHeaderSize === 8) {
    writeU32(out, mdatHeaderPos, 8 + mdatPayloadBytes);
    out.set(TE.encode('mdat'), mdatHeaderPos + 4);
  } else {
    writeU32(out, mdatHeaderPos, 1);
    out.set(TE.encode('mdat'), mdatHeaderPos + 4);
    writeU64(out, mdatHeaderPos + 8, 16 + mdatPayloadBytes);
  }
  let writePos = mdatDataStart;
  for (let i = 0; i < buffers.length; i++) {
    for (const c of mergedVideo.perSegmentChunks[i]) {
      out.set(c, writePos);
      writePos += c.length;
    }
    if (mergedAudio) {
      for (const c of mergedAudio.perSegmentChunks[i]) {
        out.set(c, writePos);
        writePos += c.length;
      }
    }
  }

  // Read the joined bytes back with the same parser that read the segments, and check them against what was meant to be written.
  const problem = verifyJoinedMp4(out, {
    videoSamples: mergedVideo.totalSamples,
    videoMdhdDuration: mergedVideo.totalMdhdDuration,
    ...(mergedAudio ? { audioSamples: mergedAudio.totalSamples, audioMdhdDuration: mergedAudio.totalMdhdDuration } : {}),
  });
  if (problem) return { ok: false, reason: `the joined file did not pass its own check: ${problem}` };

  return {
    ok: true,
    data: out,
    totalSamples: mergedVideo.totalSamples,
    totalDurationSec: Math.round((mergedVideo.totalMdhdDuration / baseVideo.mdhdTimescale) * 1000) / 1000,
  };
}

/** Read segment MP4 files from disk, concatenate them in pure JS, and write `outputFile`. */
export async function concatMp4VideoFiles(
  inputFiles: string[],
  outputFile: string,
  options: ConcatMp4Options = {}
): Promise<ConcatMp4Result> {
  let onDisk = 0;
  for (const p of inputFiles) onDisk += (await stat(p)).size;
  if (onDisk > MAX_JOIN_INPUT_BYTES) {
    return { ok: false, reason: `the segments add up to ${Math.round(onDisk / 1048576)} MB, more than the ${MAX_JOIN_INPUT_BYTES / 1048576} MB a join holds in memory` };
  }
  const buffers = await Promise.all(inputFiles.map((p) => readFile(p)));
  const res = concatMp4VideoBuffers(buffers, options);
  if (!res.ok) return res;
  await writeFile(outputFile, res.data);
  return res;
}
