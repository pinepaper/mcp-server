/**
 * Pure-JS ISO-BMFF MP4 video segment concatenator unit tests.
 */

import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  concatMp4VideoBuffers,
  concatMp4VideoFiles,
  inspectMp4Tracks,
} from '../../tools/mp4-concat.js';

const TD = new TextDecoder('ascii');
const TE = new TextEncoder();

function u32(v: number): Uint8Array {
  const b = new Uint8Array(4);
  const u = v >>> 0;
  b[0] = (u >>> 24) & 0xff;
  b[1] = (u >>> 16) & 0xff;
  b[2] = (u >>> 8) & 0xff;
  b[3] = u & 0xff;
  return b;
}

function i32(v: number): Uint8Array {
  return u32(v | 0);
}

function readU32(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  const payload = concatBytes(...parts);
  return concatBytes(u32(8 + payload.length), TE.encode(type), payload);
}

function fullBox(type: string, version: number, flags: number, ...parts: Uint8Array[]): Uint8Array {
  const vf = new Uint8Array(4);
  vf[0] = version & 0xff;
  vf[1] = (flags >>> 16) & 0xff;
  vf[2] = (flags >>> 8) & 0xff;
  vf[3] = flags & 0xff;
  return box(type, vf, ...parts);
}

interface SynthSegmentOpts {
  samples: Uint8Array[];
  mvhdTimescale?: number;
  mdhdTimescale?: number;
  sampleDelta?: number;
  stsdTag?: string;
  stss?: number[] | null;
  ctts?: Array<{ count: number; offset: number }> | null;
  cttsVersion?: 0 | 1;
  includeElst?: boolean;
  extraTrackHandler?: string | null;
  fragmented?: boolean;
  moovAfterMdat?: boolean;
}

function buildSyntheticMp4(opts: SynthSegmentOpts): Uint8Array {
  return buildSyntheticMultiTrackMp4({ ...opts, audioSamples: undefined });
}

function buildSyntheticMultiTrackMp4(opts: SynthSegmentOpts & {
  audioSamples?: Uint8Array[];
  audioTimescale?: number;
  audioSampleDelta?: number;
  audioStsdTag?: string;
}): Uint8Array {
  const mvhdTimescale = opts.mvhdTimescale ?? 1000;
  const mdhdTimescale = opts.mdhdTimescale ?? 30000;
  const delta = opts.sampleDelta ?? 1000;
  const stsdTag = opts.stsdTag ?? 'avc1';
  const totalMdhd = opts.samples.length * delta;
  const totalMvhd = Math.round((totalMdhd * mvhdTimescale) / mdhdTimescale);

  const ftyp = box('ftyp', TE.encode('isom'), u32(0x200), TE.encode('isomavc1'));

  const audioSamples = opts.audioSamples;
  const mdatPayload = audioSamples
    ? concatBytes(...opts.samples, ...audioSamples)
    : concatBytes(...opts.samples);
  const mdat = box('mdat', mdatPayload);

  const stsdEntry = concatBytes(u32(16), TE.encode(stsdTag), new Uint8Array(8));
  const stsd = fullBox('stsd', 0, 0, u32(1), stsdEntry);
  const stts = fullBox('stts', 0, 0, u32(1), u32(opts.samples.length), u32(delta));

  const stszUniform = opts.samples.length > 0 && opts.samples.every((s) => s.length === opts.samples[0].length)
    ? opts.samples[0].length
    : 0;
  const stszParts: Uint8Array[] = [u32(stszUniform), u32(opts.samples.length)];
  if (stszUniform === 0) {
    for (const s of opts.samples) stszParts.push(u32(s.length));
  }
  const stsz = fullBox('stsz', 0, 0, ...stszParts);
  const stsc = fullBox('stsc', 0, 0, u32(1), u32(1), u32(opts.samples.length), u32(1));

  const extraStbl: Uint8Array[] = [];
  if (opts.ctts && opts.ctts.length > 0) {
    const ver = opts.cttsVersion ?? 0;
    const cttsParts: Uint8Array[] = [u32(opts.ctts.length)];
    for (const e of opts.ctts) {
      cttsParts.push(u32(e.count), ver === 1 ? i32(e.offset) : u32(e.offset));
    }
    extraStbl.push(fullBox('ctts', ver, 0, ...cttsParts));
  }
  if (opts.stss && opts.stss.length > 0) {
    const stssParts: Uint8Array[] = [u32(opts.stss.length)];
    for (const k of opts.stss) stssParts.push(u32(k));
    extraStbl.push(fullBox('stss', 0, 0, ...stssParts));
  }

  let videoPayloadBytes = 0;
  for (const s of opts.samples) videoPayloadBytes += s.length;

  const makeMoov = (mdatDataOffset: number): Uint8Array => {
    const stco = fullBox('stco', 0, 0, u32(1), u32(mdatDataOffset));
    const stbl = box('stbl', stsd, stts, ...extraStbl, stsc, stsz, stco);
    const minf = box('minf', stbl);
    const hdlr = fullBox('hdlr', 0, 0, new Uint8Array(4), TE.encode('vide'), new Uint8Array(12));
    const mdhdData = concatBytes(u32(0), u32(0), u32(mdhdTimescale), u32(totalMdhd), new Uint8Array(4));
    const mdhd = fullBox('mdhd', 0, 0, mdhdData);
    const mdia = box('mdia', mdhd, hdlr, minf);

    const tkhdPayload = new Uint8Array(80);
    // duration sits at offset 16 within tkhd v0 post-version/flags payload
    tkhdPayload.set(u32(totalMvhd), 16);
    const tkhd = fullBox('tkhd', 0, 3, tkhdPayload);

    const trakParts: Uint8Array[] = [tkhd];
    if (opts.includeElst) {
      const elst = fullBox('elst', 0, 0, u32(1), u32(totalMvhd), u32(0), u32(0x00010000));
      trakParts.push(box('edts', elst));
    }
    trakParts.push(mdia);
    const trak = box('trak', ...trakParts);

    const mvhdPayload = new Uint8Array(96);
    mvhdPayload.set(u32(mvhdTimescale), 8);
    mvhdPayload.set(u32(totalMvhd), 12);
    const mvhd = fullBox('mvhd', 0, 0, mvhdPayload);

    const moovParts: Uint8Array[] = [mvhd, trak];
    if (audioSamples) {
      const aScale = opts.audioTimescale ?? 48000;
      const aDelta = opts.audioSampleDelta ?? 1024;
      const aTotal = audioSamples.length * aDelta;
      const aTag = opts.audioStsdTag ?? 'mp4a';
      const aStsd = fullBox('stsd', 0, 0, u32(1), concatBytes(u32(16), TE.encode(aTag), new Uint8Array(8)));
      const aStts = fullBox('stts', 0, 0, u32(1), u32(audioSamples.length), u32(aDelta));
      const aUniform = audioSamples.length > 0 && audioSamples.every((s) => s.length === audioSamples[0].length)
        ? audioSamples[0].length
        : 0;
      const aStszParts: Uint8Array[] = [u32(aUniform), u32(audioSamples.length)];
      if (aUniform === 0) for (const s of audioSamples) aStszParts.push(u32(s.length));
      const aStsz = fullBox('stsz', 0, 0, ...aStszParts);
      const aStsc = fullBox('stsc', 0, 0, u32(1), u32(1), u32(audioSamples.length), u32(1));
      const aStco = fullBox('stco', 0, 0, u32(1), u32(mdatDataOffset + videoPayloadBytes));
      const aStbl = box('stbl', aStsd, aStts, aStsc, aStsz, aStco);
      const aHdlr = fullBox('hdlr', 0, 0, new Uint8Array(4), TE.encode('soun'), new Uint8Array(12));
      const aMdhd = fullBox('mdhd', 0, 0, concatBytes(u32(0), u32(0), u32(aScale), u32(aTotal), new Uint8Array(4)));
      const aTkhd = fullBox('tkhd', 0, 3, new Uint8Array(80));
      const aTrakParts: Uint8Array[] = [aTkhd];
      if (opts.includeElst) {
        aTrakParts.push(box('edts', fullBox('elst', 0, 0, u32(1), u32(totalMvhd), u32(0), u32(0x00010000))));
      }
      aTrakParts.push(box('mdia', aMdhd, aHdlr, box('minf', aStbl)));
      moovParts.push(box('trak', ...aTrakParts));
    } else if (opts.extraTrackHandler) {
      const ahdlr = fullBox('hdlr', 0, 0, new Uint8Array(4), TE.encode(opts.extraTrackHandler), new Uint8Array(12));
      const amdia = box('mdia', fullBox('mdhd', 0, 0, new Uint8Array(20)), ahdlr, box('minf', box('stbl')));
      moovParts.push(box('trak', fullBox('tkhd', 0, 3, new Uint8Array(80)), amdia));
    }
    if (opts.fragmented) {
      moovParts.push(box('mvex', fullBox('mehd', 0, 0, u32(0))));
    }
    return box('moov', ...moovParts);
  };

  if (opts.moovAfterMdat) {
    const mdatDataOffset = ftyp.length + 8;
    const moov = makeMoov(mdatDataOffset);
    return concatBytes(ftyp, mdat, moov);
  }
  const pass1 = makeMoov(0);
  const moov = makeMoov(ftyp.length + pass1.length + 8);
  return concatBytes(ftyp, moov, mdat);
}

function listTopBoxes(buf: Uint8Array): Array<{ type: string; start: number; end: number }> {
  const out: Array<{ type: string; start: number; end: number }> = [];
  let pos = 0;
  while (pos + 8 <= buf.length) {
    const size = readU32(buf, pos);
    const type = TD.decode(buf.subarray(pos + 4, pos + 8));
    const end = size === 0 ? buf.length : pos + size;
    out.push({ type, start: pos, end });
    pos = end;
  }
  return out;
}

function extractSamplesFromConcat(buf: Uint8Array, kind: 'vide' | 'soun' = 'vide'): Uint8Array[] {
  const ins = inspectMp4Tracks(buf);
  expect(ins.ok).toBe(true);
  const t = kind === 'vide' ? ins.video! : ins.audio!;
  expect(t).toBeDefined();
  const out: Uint8Array[] = [];
  let sampleIdx = 0;
  for (let c = 0; c < t.chunkOffsets.length; c++) {
    let spc = 0;
    for (const entry of t.stsc) {
      if (c + 1 >= entry.firstChunk) spc = entry.samplesPerChunk;
    }
    let pos = t.chunkOffsets[c];
    for (let k = 0; k < spc; k++) {
      const sz = t.uniformSampleSize > 0 ? t.uniformSampleSize : t.sampleSizes[sampleIdx];
      out.push(buf.slice(pos, pos + sz));
      pos += sz;
      sampleIdx++;
    }
  }
  return out;
}

describe('mp4-concat pure-JS ISO-BMFF joiner', () => {
  test('concatenates 3 variable-size segments into a fast-start MP4 with exact sample bytes and coalesced tables', () => {
    const s0 = [TE.encode('seg0-a'), TE.encode('seg0-bb'), TE.encode('seg0-ccc')];
    const s1 = [TE.encode('seg1-dddd'), TE.encode('seg1-e')];
    const s2 = [TE.encode('seg2-ff'), TE.encode('seg2-ggg'), TE.encode('seg2-hhhhh')];

    const seg0 = buildSyntheticMp4({
      samples: s0,
      stss: [1, 3],
      ctts: [{ count: 2, offset: 1000 }, { count: 1, offset: 0 }],
      cttsVersion: 0,
      includeElst: true,
    });
    const seg1 = buildSyntheticMp4({
      samples: s1,
      stss: [1],
      ctts: null, // omitted on segment 1 -> filled with 0 offset when another segment has ctts
      moovAfterMdat: true, // verify trailing-moov inputs yield fast-start output
    });
    const seg2 = buildSyntheticMp4({
      samples: s2,
      stss: [1, 2],
      ctts: [{ count: 3, offset: -500 }],
      cttsVersion: 1,
    });

    const joined = concatMp4VideoBuffers([seg0, seg1, seg2]);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    expect(joined.totalSamples).toBe(8);
    expect(joined.totalDurationSec).toBeCloseTo((8 * 1000) / 30000, 3);

    const topBoxes = listTopBoxes(joined.data);
    expect(topBoxes.map((b) => b.type)).toEqual(['ftyp', 'moov', 'mdat']);

    const ins = inspectMp4Tracks(joined.data);
    expect(ins.ok).toBe(true);
    expect(ins.video!.mdhdDuration).toBe(8000);
    // stts coalesced because all samples share delta = 1000
    expect(ins.video!.stts).toEqual([{ count: 8, delta: 1000 }]);
    // stss shifted cleanly across segments: [1,3] + [4] + [6,7]
    expect(ins.video!.stss).toEqual([1, 3, 4, 6, 7]);
    // signed v1 ctts preserved + zero-offset segment padded
    expect(ins.video!.cttsSigned).toBe(true);
    expect(ins.video!.ctts).toEqual([
      { count: 2, offset: 1000 },
      { count: 3, offset: 0 },
      { count: 3, offset: -500 },
    ]);

    const extracted = extractSamplesFromConcat(joined.data).map((b) => TD.decode(b));
    expect(extracted).toEqual([
      'seg0-a', 'seg0-bb', 'seg0-ccc',
      'seg1-dddd', 'seg1-e',
      'seg2-ff', 'seg2-ggg', 'seg2-hhhhh',
    ]);
  });

  test('preserves uniform sample size stsz across uniform segments', () => {
    const mkUniform = (prefix: string) =>
      buildSyntheticMp4({
        samples: [TE.encode(`${prefix}01`), TE.encode(`${prefix}02`)],
        stss: [1],
      });
    const joined = concatMp4VideoBuffers([mkUniform('AA'), mkUniform('BB')]);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    const ins = inspectMp4Tracks(joined.data);
    expect(ins.video!.uniformSampleSize).toBe(4);
    expect(extractSamplesFromConcat(joined.data).map((b) => TD.decode(b))).toEqual([
      'AA01', 'AA02', 'BB01', 'BB02',
    ]);
  });

  test('refuses audio tracks, mismatched stsd/timescales, fragmented MP4s, and empty inputs', () => {
    const base = buildSyntheticMp4({ samples: [TE.encode('aaaa')] });
    const withAudio = buildSyntheticMultiTrackMp4({ samples: [TE.encode('bbbb')], audioSamples: [TE.encode('aud1')] });
    const diffStsd = buildSyntheticMp4({ samples: [TE.encode('cccc')], stsdTag: 'hvc1' });
    const diffScale = buildSyntheticMp4({ samples: [TE.encode('dddd')], mdhdTimescale: 24000 });
    const frag = buildSyntheticMp4({ samples: [TE.encode('eeee')], fragmented: true });

    expect(concatMp4VideoBuffers([]).ok).toBe(false);

    const resAudio = concatMp4VideoBuffers([base, withAudio]);
    expect(resAudio.ok).toBe(false);
    if (!resAudio.ok) expect(resAudio.reason).toContain('audio requires ffmpeg');

    const resStsd = concatMp4VideoBuffers([base, diffStsd]);
    expect(resStsd.ok).toBe(false);
    if (!resStsd.ok) expect(resStsd.reason).toContain('stsd');

    const resScale = concatMp4VideoBuffers([base, diffScale]);
    expect(resScale.ok).toBe(false);
    if (!resScale.ok) expect(resScale.reason).toContain('timescale');

    const resFrag = concatMp4VideoBuffers([base, frag]);
    expect(resFrag.ok).toBe(false);
    if (!resFrag.ok) expect(resFrag.reason).toContain('fragmented');
  });

  test('concatenates multi-track (vide + silent soun) MP4s when allowAudio is true', () => {
    const seg0 = buildSyntheticMultiTrackMp4({
      samples: [TE.encode('v0a'), TE.encode('v0bb')],
      audioSamples: [TE.encode('a0x'), TE.encode('a0yy')],
      includeElst: true,
    });
    const seg1 = buildSyntheticMultiTrackMp4({
      samples: [TE.encode('v1ccc')],
      audioSamples: [TE.encode('a1zzz')],
      moovAfterMdat: true,
      includeElst: true,
    });

    // Safe default rejects audio
    expect(concatMp4VideoBuffers([seg0, seg1]).ok).toBe(false);

    const joined = concatMp4VideoBuffers([seg0, seg1], { allowAudio: true });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    expect(listTopBoxes(joined.data).map((b) => b.type)).toEqual(['ftyp', 'moov', 'mdat']);
    const ins = inspectMp4Tracks(joined.data);
    expect(ins.ok).toBe(true);
    expect(ins.trackHandlers).toEqual(['vide', 'soun']);
    expect(ins.audio!.mdhdDuration).toBe(3072);
    expect(extractSamplesFromConcat(joined.data, 'vide').map((b) => TD.decode(b))).toEqual([
      'v0a', 'v0bb', 'v1ccc',
    ]);
    expect(extractSamplesFromConcat(joined.data, 'soun').map((b) => TD.decode(b))).toEqual([
      'a0x', 'a0yy', 'a1zzz',
    ]);

    const mixed = concatMp4VideoBuffers([seg0, buildSyntheticMp4({ samples: [TE.encode('v2')] })], { allowAudio: true });
    expect(mixed.ok).toBe(false);
    if (!mixed.ok) expect(mixed.reason).toContain('mix audio');

    const diffAudioCodec = buildSyntheticMultiTrackMp4({
      samples: [TE.encode('v2')],
      audioSamples: [TE.encode('a2')],
      audioStsdTag: 'Opus',
    });
    const badCodec = concatMp4VideoBuffers([seg0, diffAudioCodec], { allowAudio: true });
    expect(badCodec.ok).toBe(false);
    if (!badCodec.ok) expect(badCodec.reason).toContain('audio codec');
  });

  test('concatMp4VideoFiles reads segment files and writes concatenated fast-start output', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mp4-concat-test-'));
    try {
      const f0 = join(dir, 'seg0.mp4');
      const f1 = join(dir, 'seg1.mp4');
      const out = join(dir, 'joined.mp4');
      await Bun.write(f0, buildSyntheticMp4({ samples: [TE.encode('one'), TE.encode('two')] }));
      await Bun.write(f1, buildSyntheticMp4({ samples: [TE.encode('three')] }));

      const res = await concatMp4VideoFiles([f0, f1], out);
      expect(res.ok).toBe(true);
      const written = new Uint8Array(await Bun.file(out).arrayBuffer());
      expect(extractSamplesFromConcat(written).map((b) => TD.decode(b))).toEqual([
        'one', 'two', 'three',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
