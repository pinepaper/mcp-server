/**
 * Unit tests for v51 Track B2 upgrades:
 * - Lightweight zero-vision-token asset metadata inspection (`asset-metadata.ts`,
 *   `pinepaper_lint_scene` asset-only mode without Chrome, `pinepaper_media` `inspect_asset`)
 * - Origin-anchored `iris` / `irisOut` mask options & normalization
 * - Feathered `light_cone` shader support, batch normalization, short-alias scoping,
 *   and `character_rig` spotlight upgrade
 * - `lower_third` single-line title & vertical `9:16` macro safe-height fill
 */

import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { expandBatchMacros, hasBatchMacros } from '../../tools/batch-macros.js';
import { computeSpatialAudit, inspectBatchDesignDepth } from '../../tools/craft-audit.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { CREATE_KNOWN_KEYS } from '../../tools/create-known-keys.js';
import { computeStaticBatchDiagnostics, handleToolCall } from '../../tools/handlers.js';
import { detectBatchPropertyTypos, validateBatchVocabulary } from '../../ontology/hints.js';
import { resolveDesignGraphLayout } from '../../ontology/ontology-compiler.js';
import { codeGenerator, pathOriginAnchor } from '../../types/code-generator.js';
import { AgentBatchOperationSchema, MaskOptionsSchema, MaskShapeOptionsSchema } from '../../types/schemas.js';
import { inspectAssetMetadata } from '../../utils/asset-metadata.js';
import { capabilityAllowed, setCapability } from '../../utils/capabilities.js';

const tempDirs: string[] = [];
const initialLocalFiles = capabilityAllowed('localFiles');

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pinepaper-v51-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  setCapability('localFiles', initialLocalFiles);
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeTestPng(width: number, height: number, colorType: 2 | 6, rgba: [number, number, number, number]): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  const ch = colorType === 6 ? 4 : 3;
  const raw = Buffer.alloc((width * ch + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (width * ch + 1);
    raw[rowOff] = 0;
    for (let x = 0; x < width; x++) {
      const pxOff = rowOff + 1 + x * ch;
      raw[pxOff] = x < width / 2 ? rgba[0] : 245;
      raw[pxOff + 1] = x < width / 2 ? rgba[1] : 158;
      raw[pxOff + 2] = x < width / 2 ? rgba[2] : 11;
      if (ch === 4) raw[pxOff + 3] = rgba[3];
    }
  }
  const idat = deflateSync(raw);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function makeTestJpeg(width: number, height: number): Buffer {
  // Minimal valid JFIF header + SOF0 segment + EOI
  const sof0 = Buffer.alloc(19);
  sof0[0] = 0xff; sof0[1] = 0xc0;
  sof0.writeUInt16BE(17, 2); // length
  sof0[4] = 8; // precision
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  sof0[9] = 3; // components
  sof0[10] = 1; sof0[11] = 0x22; sof0[12] = 0;
  sof0[13] = 2; sof0[14] = 0x11; sof0[15] = 1;
  sof0[16] = 3; sof0[17] = 0x11; sof0[18] = 1;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
    sof0,
    Buffer.from([0xff, 0xd9]),
  ]);
}

function mp4Box(type: string, payload: Buffer): Buffer {
  const hdr = Buffer.alloc(8);
  hdr.writeUInt32BE(8 + payload.length, 0);
  hdr.write(type, 4, 'ascii');
  return Buffer.concat([hdr, payload]);
}

function makeTestMp4(width: number, height: number, durationSec: number, frameCount: number): Buffer {
  const ftyp = mp4Box('ftyp', Buffer.from('isom\x00\x00\x02\x00isom', 'binary'));
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12); // timescale
  mvhd.writeUInt32BE(Math.round(durationSec * 1000), 16); // duration
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(width << 16, 76);
  tkhd.writeUInt32BE(height << 16, 80);
  const hdlr = Buffer.alloc(24);
  hdlr.write('vide', 8, 'ascii');
  const stsz = Buffer.alloc(12);
  stsz.writeUInt32BE(frameCount, 8);
  const stbl = mp4Box('stbl', mp4Box('stsz', stsz));
  const minf = mp4Box('minf', stbl);
  const mdia = mp4Box('mdia', Buffer.concat([mp4Box('hdlr', hdlr), minf]));
  const trak = mp4Box('trak', Buffer.concat([mp4Box('tkhd', tkhd), mdia]));
  const moov = mp4Box('moov', Buffer.concat([mp4Box('mvhd', mvhd), trak]));
  return Buffer.concat([ftyp, moov]);
}

describe('lightweight asset-metadata inspection', () => {
  it('inspects PNG, SVG, and MP4 metadata with palette and alpha in pure TS without Chrome', async () => {
    const dir = makeTempDir();
    const pngAlpha = join(dir, 'hero.png');
    const pngOpaque = join(dir, 'flat.png');
    const svgFile = join(dir, 'badge.svg');
    const mp4File = join(dir, 'clip.mp4');

    writeFileSync(pngAlpha, makeTestPng(16, 9, 6, [16, 185, 129, 255]));
    writeFileSync(pngOpaque, makeTestPng(9, 16, 2, [56, 189, 248, 255]));
    writeFileSync(
      svgFile,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" fill="#1e293b"/><circle cx="120" cy="120" r="60" fill="#f43f5e"><animate attributeName="r" from="40" to="70" dur="2s"/></circle></svg>',
      'utf8',
    );
    writeFileSync(mp4File, makeTestMp4(1080, 1920, 4.5, 135));

    const rPngAlpha = await inspectAssetMetadata(pngAlpha, { allowUnconfinedCli: true });
    expect('error' in rPngAlpha).toBe(false);
    if (!('error' in rPngAlpha)) {
      expect(rPngAlpha.kind).toBe('image');
      expect(rPngAlpha.width).toBe(16);
      expect(rPngAlpha.height).toBe(9);
      expect(rPngAlpha.aspect).toBe('16:9');
      expect(rPngAlpha.hasAlpha).toBe(true);
      expect(rPngAlpha.animated).toBe(false);
      expect(rPngAlpha.palette.length).toBeGreaterThanOrEqual(2);
    }

    const rPngOpaque = await inspectAssetMetadata(pngOpaque, { allowUnconfinedCli: true });
    if (!('error' in rPngOpaque)) {
      expect(rPngOpaque.aspect).toBe('9:16');
      expect(rPngOpaque.hasAlpha).toBe(false);
    }

    const rSvg = await inspectAssetMetadata(svgFile, { allowUnconfinedCli: true });
    if (!('error' in rSvg)) {
      expect(rSvg.kind).toBe('svg');
      expect(rSvg.width).toBe(240);
      expect(rSvg.height).toBe(240);
      expect(rSvg.aspect).toBe('1:1');
      expect(rSvg.hasAlpha).toBe(true);
      expect(rSvg.animated).toBe(true);
      expect(rSvg.palette).toContain('#1e293b');
      expect(rSvg.palette).toContain('#f43f5e');
    }

    const rMp4 = await inspectAssetMetadata(mp4File, { allowUnconfinedCli: true });
    if (!('error' in rMp4)) {
      expect(rMp4.kind).toBe('video');
      expect(rMp4.width).toBe(1080);
      expect(rMp4.height).toBe(1920);
      expect(rMp4.aspect).toBe('9:16');
      expect(rMp4.animated).toBe(true);
      expect(rMp4.durationSec).toBe(4.5);
      expect(rMp4.frameCount).toBe(135);
    }
  });

  it('sniffs magic bytes when file extension disagrees (JPEG-in-.png and PNG-in-.jpg)', async () => {
    const dir = makeTempDir();
    const jpegInPng = join(dir, 'nano_banana_still.png');
    const pngInJpg = join(dir, 'alpha_cutout.jpg');

    writeFileSync(jpegInPng, makeTestJpeg(1280, 720));
    writeFileSync(pngInJpg, makeTestPng(9, 16, 6, [16, 185, 129, 255]));

    const rJpegInPng = await inspectAssetMetadata(jpegInPng, { allowUnconfinedCli: true });
    expect('error' in rJpegInPng).toBe(false);
    if (!('error' in rJpegInPng)) {
      expect(rJpegInPng.kind).toBe('image');
      expect(rJpegInPng.width).toBe(1280);
      expect(rJpegInPng.height).toBe(720);
      expect(rJpegInPng.aspect).toBe('16:9');
      expect(rJpegInPng.hasAlpha).toBe(false);
      expect(rJpegInPng.animated).toBe(false);
    }

    const rPngInJpg = await inspectAssetMetadata(pngInJpg, { allowUnconfinedCli: true });
    expect('error' in rPngInJpg).toBe(false);
    if (!('error' in rPngInJpg)) {
      expect(rPngInJpg.kind).toBe('image');
      expect(rPngInJpg.width).toBe(9);
      expect(rPngInJpg.height).toBe(16);
      expect(rPngInJpg.aspect).toBe('9:16');
      expect(rPngInJpg.hasAlpha).toBe(true);
      expect(rPngInJpg.palette.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('pinepaper_lint_scene asset mode & pinepaper_media inspect_asset enforce confinement and never launch Chrome', async () => {
    const dir = makeTempDir();
    const assetPath = join(dir, 'shot.png');
    writeFileSync(assetPath, makeTestPng(16, 9, 6, [56, 189, 248, 255]));

    // Without PINEPAPER_ALLOW_LOCAL_FILES, tmpdir path outside exportDir is refused
    setCapability('localFiles', false);
    const refused = await handleToolCall('pinepaper_lint_scene', { assetPaths: [assetPath] }, { executionMode: 'puppeteer', executeInBrowser: true });
    expect(refused.isError).toBe(true);

    // With localFiles enabled + PINEPAPER_ASSET_DIRS (or cwd), succeeds WITHOUT launching Chrome (executeInBrowser: false)
    const prevAssetDirs = process.env.PINEPAPER_ASSET_DIRS;
    process.env.PINEPAPER_ASSET_DIRS = dir;
    setCapability('localFiles', true);
    try {
      const lintRes = await handleToolCall(
        'pinepaper_lint_scene',
        { assetPaths: [assetPath], only: 'assets' },
        { executionMode: 'puppeteer', executeInBrowser: false },
      );
      expect(lintRes.isError).toBeFalsy();
      const parsed = JSON.parse((lintRes.content[0] as { text: string }).text);
      expect(parsed.success).toBe(true);
      expect(parsed.assets).toHaveLength(1);
      expect(parsed.assets[0].width).toBe(16);
      expect(parsed.assets[0].height).toBe(9);
      expect(parsed.assets[0].aspect).toBe('16:9');

      const lintImplicit = await handleToolCall(
        'pinepaper_lint_scene',
        { assetPath },
        { executionMode: 'puppeteer', executeInBrowser: false },
      );
      expect(lintImplicit.isError).toBeFalsy();
      expect(JSON.parse((lintImplicit.content[0] as { text: string }).text).assets[0].kind).toBe('image');

      const mediaRes = await handleToolCall(
        'pinepaper_media',
        { action: 'inspect_asset', url: assetPath },
        { executionMode: 'puppeteer', executeInBrowser: false },
      );
      expect(mediaRes.isError).toBeFalsy();
      const mediaParsed = JSON.parse((mediaRes.content[0] as { text: string }).text);
      expect(mediaParsed.action).toBe('inspect_asset');
      expect(mediaParsed.asset.hasAlpha).toBe(true);
    } finally {
      if (prevAssetDirs === undefined) delete process.env.PINEPAPER_ASSET_DIRS;
      else process.env.PINEPAPER_ASSET_DIRS = prevAssetDirs;
    }
  });
});

describe('origin-anchored iris mask & light_cone support', () => {
  it('accepts and normalizes originX, originY, and origin across standalone and batch apply_mask', () => {
    expect(MaskOptionsSchema.parse({ origin: [320, 180] }).origin).toEqual([320, 180]);
    expect(MaskShapeOptionsSchema.parse({ originX: 640, originY: 220 }).originX).toBe(640);

    const standaloneCode = codeGenerator.generateApplyAnimatedMask({
      itemId: 'item_1',
      preset: 'iris',
      options: { startTime: 0, duration: 1.2, easing: 'easeOut', reversed: false, loop: false, origin: [320, 180] },
      maskOptions: { origin: { x: 500, y: 260 } },
    });
    expect(standaloneCode).toContain('"originX":320');
    expect(standaloneCode).toContain('"originY":180');
    expect(standaloneCode).toContain('"originX":500');
    expect(standaloneCode).toContain('"originY":260');
    expect(standaloneCode).not.toContain('"origin":');

    const batchCode = codeGenerator.generateBatchOperationCode({
      type: 'apply_mask',
      itemId: '$0',
      maskPreset: 'iris',
      maskOptions: { duration: 0.9, origin: { x: 880, y: 190 } },
    } as never, 0);
    expect(batchCode).toContain('"originX":880');
    expect(batchCode).toContain('"originY":190');
    expect(batchCode).not.toContain('"origin":');
  });

  it('normalizes itemType: light_cone in batch ops, scopes short aliases to shader/field only, and upgrades character_rig spots', () => {
    const norm = normalizeBatchOperationNames({
      operations: [
        { type: 'create', itemType: 'light_cone', position: [640, 360], properties: { width: 1280, height: 720, angle: 42 } },
      ],
    });
    const op0 = (norm.args.operations as Array<Record<string, unknown>>)[0]!;
    expect(op0.itemType).toBe('shader');
    expect((op0.properties as Record<string, unknown>).shader).toBe('light_cone');
    expect((op0.properties as Record<string, unknown>).blendMode).toBe('screen');

    // Short optical aliases map for shader/field ONLY, never touching path / pathOriginAnchor
    for (const key of ['shaderOriginX', 'shaderOriginY', 'shaderAngle', 'shaderSpread', 'shaderFeather', 'shaderFalloff', 'shaderLength', 'shaderCoreColor', 'shaderRayColor', 'originX', 'originY', 'angle', 'spread', 'feather', 'falloff', 'length', 'coreColor', 'rayColor']) {
      expect(CREATE_KNOWN_KEYS.has(key), `CREATE_KNOWN_KEYS missing ${key}`).toBe(true);
    }

    const fieldCode = codeGenerator.generateCreateItem({
      itemType: 'field',
      position: { x: 640, y: 360 },
      properties: { width: 1280, height: 720, originX: 0.25, originY: 0.3, angle: 30, spread: 20, feather: 24, falloff: 1.8, length: 0.9, coreColor: '#ffffff', rayColor: '#fde68a', intensity: 0.9, blendMode: 'screen' },
    } as never);
    expect(fieldCode).toContain('"shaderOriginX":0.25');
    expect(fieldCode).toContain('"shaderOriginY":0.3');
    expect(fieldCode).toContain('"shaderAngle":30');
    expect(fieldCode).toContain('"shaderSpread":20');
    expect(fieldCode).toContain('"shaderFeather":24');
    expect(fieldCode).toContain('"shaderFalloff":1.8');
    expect(fieldCode).toContain('"shaderLength":0.9');
    expect(fieldCode).toContain('"shaderCoreColor":"#ffffff"');
    expect(fieldCode).toContain('"shaderRayColor":"#fde68a"');
    expect(fieldCode).toContain('"shaderIntensity":0.9');
    expect(fieldCode).toContain('item.blendMode = "screen"');

    // pathOriginAnchor remains strictly scoped to itemType === 'path'
    expect(pathOriginAnchor('path', { origin: 'origin', pathData: 'M 10 20 L 40 50' }, false)).toEqual({ x: 10, y: 20 });
    expect(pathOriginAnchor('shader', { origin: 'origin', pathData: 'M 10 20 L 40 50' }, false)).toBeNull();
    const pathCode = codeGenerator.generateCreateItem({
      itemType: 'path',
      position: { x: 100, y: 200 },
      properties: { pathData: 'M 0 0 C 20 10 40 30 60 20', anchor: 'origin', angle: 15 },
    } as never);
    expect(pathCode).not.toContain('shaderAngle');

    // character_rig robot preset uses light_cone shader plates instead of triangle path beams
    const rigOps = expandBatchMacros([{ type: 'character_rig', name: 'bot', params: { preset: 'robot' } }] as never);
    const spotL = rigOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'bot-spot-l');
    const spotR = rigOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'bot-spot-r');
    expect(spotL?.itemType).toBe('shader');
    expect((spotL?.properties as Record<string, unknown>)?.shader).toBe('light_cone');
    expect((spotL?.properties as Record<string, unknown>)?.blendMode).toBe('screen');
    expect(spotR?.itemType).toBe('shader');
    expect((spotR?.properties as Record<string, unknown>)?.shader).toBe('light_cone');
  });
});

describe('typography & vertical 9:16 macro proportions', () => {
  it('keeps lower_third single-line display titles unwrapped with generous autoW', () => {
    const title = 'MOTION ARCHIVE · SERIES IV';
    const ltOps = expandBatchMacros([{
      type: 'lower_third',
      name: 'lt',
      params: { title, subtitle: 'DIRECTOR CUT' },
    }] as never);
    const plate = ltOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'lt-plate');
    const ttl = ltOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'lt-ttl');
    expect((ttl?.properties as Record<string, unknown>)?.wordWrap).toBe(false);
    expect(Number((plate?.properties as Record<string, unknown>)?.width)).toBeGreaterThanOrEqual(Math.round(title.length * 19.5) + 84);
  });

  it('fills >= 70% of safe height and >= 82% of canvas width on 9:16 portrait macros', () => {
    const safeH = 1920 - 120 - 280; // 1520
    const minHeroH = safeH * 0.70;  // 1064
    const minWidth = 1080 * 0.82;   // 885.6

    const spotOps = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      { type: 'spotlight_card', name: 'sp', params: { badge: 'NEW', title: 'HERO FEATURE', callout: 'START NOW', steps: [{ title: 'FAST' }, { title: 'CRISP' }] } },
    ] as never);
    const heroCard = spotOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'sp-hero');
    expect(Number((heroCard?.properties as Record<string, unknown>)?.width)).toBeGreaterThanOrEqual(minWidth);
    expect(Number((heroCard?.properties as Record<string, unknown>)?.height)).toBeGreaterThanOrEqual(minHeroH);
    const spotCallout = spotOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'sp-cal');
    expect((spotCallout?.position as { y: number }).y).toBeGreaterThan(1200);

    const cmpOps = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      { type: 'compare_slide', name: 'cmp', params: { title: 'BEFORE vs AFTER', callout: '+3X FASTER', steps: [{ title: 'BEFORE', bullets: ['Slow', 'Manual', 'Static'] }, { title: 'AFTER', bullets: ['Instant', 'Graph', 'Live'] }] } },
    ] as never);
    const tbl = cmpOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'cmp-tbl');
    expect(Number((tbl?.properties as Record<string, unknown>)?.width)).toBeGreaterThanOrEqual(minWidth);
    expect(Number((tbl?.properties as Record<string, unknown>)?.height)).toBeGreaterThanOrEqual(minHeroH * 0.72);
    const cmpCallout = cmpOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'cmp-cal');
    expect((cmpCallout?.position as { y: number }).y).toBeGreaterThan(1200);

    const stepOps = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      { type: 'step_cards', name: 'st', params: { title: 'THREE STEPS', steps: [{ title: 'ONE' }, { title: 'TWO' }, { title: 'THREE' }] } },
    ] as never);
    const cards = stepOps.filter((o) => /^st-card-\d+$/.test(String((o.properties as Record<string, unknown> | undefined)?.name ?? '')));
    expect(cards).toHaveLength(3);
    for (const c of cards) {
      expect(Number((c.properties as Record<string, unknown>).width)).toBeGreaterThanOrEqual(minWidth);
    }
    const topY = (cards[0]!.position as { y: number }).y - Number((cards[0]!.properties as Record<string, unknown>).height) * 0.5;
    const botY = (cards[2]!.position as { y: number }).y + Number((cards[2]!.properties as Record<string, unknown>).height) * 0.5;
    expect(botY - topY).toBeGreaterThanOrEqual(minHeroH);

    const reelsOps = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      { type: 'reels_captions', name: 'rc', params: { pillText: 'STUDIO REEL', waveformBars: 12, beats: [{ text: 'SHIP FAST' }] } },
    ] as never);
    const wfCard = reelsOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'rc-wfcard');
    const beatBg = reelsOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'rc-bbg-0');
    const progBg = reelsOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'rc-pbg-0');
    expect(Number((wfCard?.properties as Record<string, unknown>)?.width)).toBeGreaterThanOrEqual(minWidth);
    expect(Number((beatBg?.properties as Record<string, unknown>)?.width)).toBeGreaterThanOrEqual(minWidth);
    const reelTop = (progBg?.position as { y: number }).y;
    const reelBot = (beatBg?.position as { y: number }).y + Number((beatBg?.properties as Record<string, unknown>)?.height) * 0.5;
    expect(reelTop).toBeGreaterThanOrEqual(120);
    expect(reelBot).toBeLessThanOrEqual(1920 - 280);
    expect(reelBot - reelTop).toBeGreaterThanOrEqual(minHeroH);
  });
});

describe('expressive character_rig (human, robot, owl) & spatial LLM feedback', () => {
  it('expands preset: "human" with curved Bezier anatomy, socketed 2-segment limbs, brows, eyelids, eyelashes, and animated mouth', () => {
    const ops = expandBatchMacros([{
      type: 'character_rig',
      name: 'hero',
      params: { preset: 'human', expression: 'happy', action: 'wave', duration: 4 },
    }] as never);

    const names = ops
      .map((o) => (o.properties as Record<string, unknown> | undefined)?.name)
      .filter((n): n is string => typeof n === 'string');

    expect(names).toContain('hero-brow-l');
    expect(names).toContain('hero-brow-r');
    expect(names).toContain('hero-mouth');
    expect(names).toContain('hero-lid-0');
    expect(names).toContain('hero-lid-1');
    expect(names).toContain('hero-lash-0');
    expect(names).toContain('hero-lash-1');
    expect(names).toContain('hero-elb-l');
    expect(names).toContain('hero-farm-l');
    expect(names).toContain('hero-knee-l');
    expect(names).toContain('hero-shin-l');
    expect(ops.some((o) => o.type === 'create' && o.itemType === 'text')).toBe(false);

    // Zero angular 3-vertex polygon triangles; smooth Bezier paths used instead
    const unsmoothedTriangles = ops.filter((o) => {
      if (o.type !== 'create' || o.itemType !== 'path') return false;
      const p = o.properties as Record<string, unknown> | undefined;
      return Array.isArray(p?.segments) && p.segments.length === 3 && p.smooth !== true;
    });
    expect(unsmoothedTriangles).toHaveLength(0);

    // All create properties pass CREATE_KNOWN_KEYS and batch vocabulary/typo guards
    for (const op of ops) {
      if (op.type === 'create') {
        const props = (op.properties as Record<string, unknown> | undefined) ?? {};
        for (const k of Object.keys(props)) {
          expect(CREATE_KNOWN_KEYS.has(k), `unexpected key ${k} on ${op.itemType}`).toBe(true);
        }
      }
    }
    expect(validateBatchVocabulary(ops)).toEqual([]);
    expect(detectBatchPropertyTypos(ops)).toEqual([]);
  });

  it('upgrades owl beak/leaves to smooth Bezier curves and robot with 2-segment forearm + brow/mouth while preserving legacy names', () => {
    const owlOps = expandBatchMacros([{ type: 'character_rig', name: 'hoot', params: { preset: 'owl' } }] as never);
    const beak = owlOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hoot-beak');
    const leaf0 = owlOps.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hoot-leaf-0');
    expect((beak?.properties as Record<string, unknown>)?.smooth).toBe(true);
    expect((leaf0?.properties as Record<string, unknown>)?.smooth).toBe(true);

    const botOps = expandBatchMacros([{ type: 'character_rig', name: 'b2', params: { preset: 'robot', expression: 'determined', action: 'talk' } }] as never);
    const botNames = botOps
      .map((o) => (o.properties as Record<string, unknown> | undefined)?.name)
      .filter((n): n is string => typeof n === 'string');
    expect(botNames).toContain('b2-brow-l');
    expect(botNames).toContain('b2-brow-r');
    expect(botNames).toContain('b2-mouth');
    expect(botNames).toContain('b2-elb-l');
    expect(botNames).toContain('b2-farm-l');
    expect(botNames).toContain('b2-spot-l');
    expect(botNames).toContain('b2-antr');
    expect(botNames).toContain('b2-chest');
  });

  it('computes compact spatial audit & diagnostics (safeZoneViolations, overlapPairs, jointGapRisks, <= 1800B)', () => {
    const badScene: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      { type: 'set_background', backgroundColor: '#0b1120' },
      { type: 'create', itemType: 'rectangle', position: [540, 640], properties: { width: 220, height: 260, fillColor: '#334155', name: 'hero-torso' } },
      // Unattached arm separated by >6px gap from torso (neither group nor attached_to)
      { type: 'create', itemType: 'rectangle', position: [710, 640], properties: { width: 40, height: 140, fillColor: '#64748b', name: 'hero-arm-r' } },
      // Text colliding with torso + Reels bottom caption zone
      { type: 'create', itemType: 'text', position: [540, 1740], properties: { content: 'CAPTION TOO LOW', fontSize: 48, fillColor: '#ffffff', maxWidth: 600, name: 'cap-bottom' } },
      { type: 'create', itemType: 'text', position: [540, 1750], properties: { content: 'SECOND OVERLAP', fontSize: 44, fillColor: '#38bdf8', maxWidth: 600, name: 'cap-overlap' } },
    ];

    const audit = inspectBatchDesignDepth(badScene, 4);
    expect(audit.spatial).toBeDefined();
    expect(audit.spatial!.canvas.aspect).toBe('9:16');
    expect(audit.spatial!.canvas.safeRect).toEqual({ x: 64, y: 120, width: 876, height: 1520 });
    expect(audit.spatial!.heroOccupancyPct).toBeGreaterThan(0);
    expect(audit.spatial!.safeZoneViolations?.some((v) => v.id === 'cap-bottom' && v.side === 'reels_caption')).toBe(true);
    expect(audit.spatial!.overlapPairs?.some((p) => p.severity === 'text_overlap' && p.a === 'cap-bottom' && p.b === 'cap-overlap')).toBe(true);
    expect(audit.spatial!.jointGapRisks?.some((g) => g.id === 'hero-arm-r' && g.nearest === 'hero-torso' && g.gapPx > 6)).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(audit.spatial), 'utf8')).toBeLessThanOrEqual(1800);

    // Grouping or attaching eliminates jointGapRisks; computeStaticBatchDiagnostics carries spatial fields
    const diag = computeStaticBatchDiagnostics(badScene, 4);
    expect(diag.canvas?.aspect).toBe('9:16');
    expect(diag.jointGapRisks?.length).toBeGreaterThanOrEqual(1);

    const grouped = computeSpatialAudit(1080, 1920, [
      { id: 'hero-torso', name: 'hero-torso', itemType: 'rectangle', x: 430, y: 510, w: 220, h: 260 },
      { id: 'hero-arm-r', name: 'hero-arm-r', itemType: 'rectangle', x: 690, y: 570, w: 40, h: 140 },
    ], { groupLinks: [['hero-torso', 'hero-arm-r']] });
    expect(grouped.jointGapRisks).toBeUndefined();
    expect(grouped.overlapPairs).toBeUndefined();
    expect(grouped.safeZoneViolations).toBeUndefined();
  });

  it('emits live spatial feedback in generateLintScene() and omits it when only: "edit"', () => {
    const code = codeGenerator.generateLintScene({} as never);
    const body = code.split('\n').filter((l: string) => !l.trim().startsWith('//')).join('\n');
    const mockGroup = { className: 'Group' };
    const entries = [
      { itemId: 'i1', type: 'rectangle', item: { visible: true, opacity: 1, bounds: { x: 100, y: 150, width: 200, height: 220 }, data: { name: 'bot-torso' } } },
      { itemId: 'i2', type: 'rectangle', item: { visible: true, opacity: 1, bounds: { x: 340, y: 180, width: 44, height: 110 }, data: { name: 'bot-arm-r' } } },
      { itemId: 'i3', type: 'text', item: { visible: true, opacity: 1, bounds: { x: 80, y: 500, width: 300, height: 50 }, data: { name: 'title-a' } } },
      { itemId: 'i4', type: 'text', item: { visible: true, opacity: 1, bounds: { x: 120, y: 510, width: 300, height: 50 }, data: { name: 'title-b' } } },
      { itemId: 'i5', type: 'circle', item: { visible: true, opacity: 1, bounds: { x: 600, y: 200, width: 60, height: 60 }, parent: mockGroup, data: { name: 'grp-head' } } },
      { itemId: 'i6', type: 'rectangle', item: { visible: true, opacity: 1, bounds: { x: 600, y: 300, width: 80, height: 120 }, parent: mockGroup, data: { name: 'grp-torso' } } },
    ];
    const app = {
      getCanvasSize: () => ({ width: 1280, height: 720 }),
      lintScene: () => ({ density: {}, suggestions: [] }),
      relationRegistry: { queryActive: () => [] },
      itemRegistry: { getAll: () => entries, get: () => undefined },
    };
    const res = new Function('app', 'window', `return ${body}`)(app, { __ppCustomRelations: {} });
    expect(res.success).toBe(true);
    expect(res.canvas).toEqual({ width: 1280, height: 720, aspect: '16:9', safeRect: { x: 48, y: 48, width: 1184, height: 624 } });
    expect(res.heroOccupancyPct).toBeGreaterThan(0);
    expect(res.overlapPairs).toEqual([{ a: 'title-a', b: 'title-b', overlapPx: { w: 260, h: 40 }, severity: 'text_overlap' }]);
    // bot-arm-r has a 40px gap & no group, whereas grp-head shares mockGroup with grp-torso
    expect(res.jointGapRisks).toEqual([{ id: 'bot-arm-r', nearest: 'bot-torso', gapPx: 40 }]);
    expect(res.layoutSummary.length).toBeLessThanOrEqual(14);
    const spatialSlice = {
      canvas: res.canvas,
      heroOccupancyPct: res.heroOccupancyPct,
      overlapPairs: res.overlapPairs,
      jointGapRisks: res.jointGapRisks,
      layoutSummary: res.layoutSummary,
    };
    expect(Buffer.byteLength(JSON.stringify(spatialSlice), 'utf8')).toBeLessThanOrEqual(1800);

    const editOnlyCode = codeGenerator.generateLintScene({ only: 'edit' });
    const editBody = editOnlyCode.split('\n').filter((l: string) => !l.trim().startsWith('//')).join('\n');
    const editRes = new Function('app', 'window', `return ${editBody}`)(app, { __ppCustomRelations: {} });
    expect(editRes.canvas).toBeUndefined();
    expect(editRes.layoutSummary).toBeUndefined();
  });
});

describe('Pillars 1, 3 & 4: 9:16 compose_graph layout/scrims, attachTo, and closed-loop critic', () => {
  it('stacks 9:16 compose_graph within Reels safeRect for 70%+ fill, clamps single-line header, and emits contrast scrim over media', () => {
    const boxes = resolveDesignGraphLayout({
      canvas: { width: 1080, height: 1920 },
      margin: 48,
      gap: 24,
      components: [
        { id: 'hdr', componentType: 'header', slot: 'header' },
        { id: 'left_kpi', componentType: 'kpi_tile', slot: 'left' },
        { id: 'right_plt', componentType: 'series_plot', slot: 'right' },
      ],
    });
    const hdr = boxes.get('hdr')!;
    const left = boxes.get('left_kpi')!;
    const right = boxes.get('right_plt')!;
    expect(hdr.x).toBeGreaterThanOrEqual(64);
    expect(hdr.y).toBeGreaterThanOrEqual(120);
    expect(hdr.x + hdr.width).toBeLessThanOrEqual(1080 - 140);
    expect(hdr.height).toBeGreaterThanOrEqual(120);
    // Left and right stack vertically across full safe width in portrait 9:16
    expect(left.x).toBe(right.x);
    expect(left.width).toBe(hdr.width);
    expect(right.y).toBeGreaterThanOrEqual(left.y + left.height);
    expect(right.y + right.height).toBeLessThanOrEqual(1920 - 280);

    const ops = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      {
        type: 'compose_graph',
        name: 'reel',
        register: 'editorial_dark',
        backdropImage: 'https://example.com/bg.jpg',
        components: [
          { name: 'hdr', componentType: 'header', slot: 'header', eyebrow: 'SERIES IV', title: 'MOTION ARCHIVE · SERIES IV' },
          { name: 'kpi', componentType: 'kpi_tile', slot: 'left', label: 'LATENCY', value: 12.4, unit: 'ms' },
          { name: 'plt', componentType: 'series_plot', slot: 'right', title: 'THROUGHPUT', xLabels: ['0s', '2s', '4s'], series: [{ name: 'OPS', values: [10, 45, 80] }] },
        ],
      },
    ]);
    const hdrTitle = ops.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hdr-title');
    expect((hdrTitle?.properties as Record<string, unknown>)?.wordWrap).toBe(false);
    const scrim = ops.find((o) => (o.properties as Record<string, unknown> | undefined)?.name === 'hdr-scrim');
    expect(String((scrim?.properties as Record<string, unknown>)?.fillColor ?? '')).toContain('rgba(10,14,24,0.72)');

    const audit = inspectBatchDesignDepth(ops, 4);
    expect(audit.spatial?.heroOccupancyPct).toBeGreaterThanOrEqual(70);
    expect(audit.spatial?.emptyCanvasFlag).toBeUndefined();
  });

  it('compiles attachTo / attach_to on create ops into attached_to relations with auto-computed offset and clears jointGapRisks', () => {
    const raw = {
      operations: [
        { type: 'create', itemType: 'rectangle', position: [640, 360], properties: { name: 'rocket', width: 80, height: 220 } },
        { type: 'create', itemType: 'rectangle', position: [560, 320], properties: { name: 'umbilical', width: 40, height: 18 }, attach_to: 'rocket' },
        { type: 'create', itemType: 'circle', position: [700, 340], properties: { name: 'hand', radius: 14 }, attachTo: { target: 'rocket', offset: [60, -20], inheritRotation: false, pivot: 'center' } },
      ],
    };
    const norm = normalizeBatchOperationNames(raw);
    const ops = norm.args.operations as Array<Record<string, unknown>>;
    for (const op of ops) {
      expect(() => AgentBatchOperationSchema.parse(op)).not.toThrow();
    }
    expect(hasBatchMacros(ops)).toBe(true);
    const expanded = expandBatchMacros(ops);
    const rels = expanded.filter((o) => o.type === 'relation' && o.relationType === 'attached_to');
    expect(rels).toHaveLength(2);
    expect(rels[0]).toMatchObject({
      sourceId: 'umbilical',
      targetId: 'rocket',
      relationType: 'attached_to',
      relationOptions: { offset: [-80, -40], inherit_rotation: true },
    });
    expect(rels[1]).toMatchObject({
      sourceId: 'hand',
      targetId: 'rocket',
      relationType: 'attached_to',
      relationOptions: { offset: [60, -20], inherit_rotation: false },
    });

    const audit = inspectBatchDesignDepth(expanded, 4);
    expect(audit.spatial?.jointGapRisks).toBeUndefined();
  });

  it('flags staticRigItems, vertical emptyCanvasFlag, and surfaces compact ~120-token critic on verify: true batch replies', async () => {
    const dir = makeTempDir();
    const stillPath = join(dir, 'hero_still.png');
    writeFileSync(stillPath, makeTestPng(9, 16, 6, [56, 189, 248, 255]));
    const prevAssetDirs = process.env.PINEPAPER_ASSET_DIRS;
    process.env.PINEPAPER_ASSET_DIRS = dir;
    setCapability('localFiles', true);

    try {
      const staticOps: Array<Record<string, unknown>> = [
        { type: 'set_canvas_size', width: 1080, height: 1920 },
        { type: 'set_background', backgroundColor: '#0b1120' },
        { type: 'import_image', url: stillPath, position: [540, 400], maxWidth: 160, name: 'ref-still' },
        { type: 'create', itemType: 'rectangle', position: [540, 960], properties: { width: 120, height: 160, fillColor: '#334155', name: 'hero-torso' } },
        { type: 'create', itemType: 'rectangle', position: [640, 960], properties: { width: 32, height: 110, fillColor: '#64748b', name: 'hero-arm-l' } },
      ];
      const audit = inspectBatchDesignDepth(staticOps, 4);
      expect(audit.spatial?.emptyCanvasFlag).toBe(true);
      expect(audit.spatial?.staticRigItems).toContain('hero-torso');
      expect(audit.spatial?.staticRigItems).toContain('hero-arm-l');

      const res = await handleToolCall(
        'pinepaper_agent_batch_execute',
        { operations: staticOps, verify: true },
        {
          executeInBrowser: true,
          executionMode: 'puppeteer',
          browserController: {
            connected: true,
            executeCode: async () => ({ success: true, result: { success: true, itemIds: ['$0', '$1', '$2'], failedCount: 0, results: [] } }),
          },
        } as never,
      );
      const parsed = JSON.parse((res.content[0] as { text: string }).text) as { result: { critic: Record<string, unknown> } };
      const critic = parsed.result.critic;
      expect(critic).toBeDefined();
      expect(critic.emptyCanvasFlag).toBe(true);
      expect(critic.staticRigItems).toEqual(['hero-torso', 'hero-arm-l']);
      expect(critic.assetsSummary).toHaveLength(1);
      expect(Buffer.byteLength(JSON.stringify(critic), 'utf8')).toBeLessThanOrEqual(720);
    } finally {
      if (prevAssetDirs === undefined) delete process.env.PINEPAPER_ASSET_DIRS;
      else process.env.PINEPAPER_ASSET_DIRS = prevAssetDirs;
    }
  });

  it('produces zero false-positive staticRigItems on character_rig presets and zero false-positive safeZoneViolations/overlapPairs on 9:16 compose_graph with backdropImage + series_plot', () => {
    const baristaOps = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      { type: 'character_rig', name: 'barista', params: { preset: 'human', expression: 'happy', action: 'pour', x: 540, y: 1100, duration: 4 } },
    ]);
    const baristaAudit = inspectBatchDesignDepth(baristaOps, 4);
    expect(baristaAudit.spatial?.staticRigItems).toBeUndefined();
    expect(baristaAudit.spatial?.jointGapRisks).toBeUndefined();

    const owlAudit = inspectBatchDesignDepth(expandBatchMacros([{ type: 'character_rig', name: 'hoot', params: { preset: 'owl' } }]), 4);
    expect(owlAudit.spatial?.staticRigItems).toBeUndefined();

    const botAudit = inspectBatchDesignDepth(expandBatchMacros([{ type: 'character_rig', name: 'bot', params: { preset: 'robot' } }]), 4);
    expect(botAudit.spatial?.staticRigItems).toBeUndefined();

    const graphOps = expandBatchMacros([
      { type: 'set_canvas_size', width: 1080, height: 1920 },
      {
        type: 'compose_graph',
        name: 'reel',
        register: 'editorial_dark',
        backdropImage: 'https://example.com/bg.jpg',
        components: [
          { name: 'hdr', componentType: 'header', slot: 'header', eyebrow: 'TELEMETRY', title: 'EXTRACTION CURVE' },
          { name: 'kpi', componentType: 'kpi_tile', slot: 'left', label: 'FLOW', value: 2.1, unit: 'ml/s' },
          { name: 'plt', componentType: 'series_plot', slot: 'right', title: 'PRESSURE PROFILE', xLabels: ['0s', '1s', '2s', '3s', '4s'], yUnit: ' bar', series: [{ name: 'BAR', values: [1.0, 6.5, 9.0, 8.8, 7.2] }] },
        ],
      },
    ]);
    const graphAudit = inspectBatchDesignDepth(graphOps, 4);
    expect(graphAudit.spatial?.safeZoneViolations).toBeUndefined();
    expect(graphAudit.spatial?.overlapPairs).toBeUndefined();
    expect(graphAudit.spatial?.heroOccupancyPct).toBeGreaterThanOrEqual(70);
  });
});
