/**
 * Contract and disclosure checks across export sizing, scale refusals, image
 * MIME sniffing, choreography beat ordering, and easing validation errors.
 */
import { describe, it, expect, afterAll } from 'bun:test';
import { deflateSync } from 'node:zlib';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AgentExportInputSchema,
  EasingSchema,
  MaskEasingSchema,
  KeyframeEasingSchema,
  StaggeredWithParamsSchema,
  StaggerInputSchema,
  GroupMorphsToParamsSchema,
  CameraDirectorInputSchema,
  DISTRIBUTE_EASINGS,
} from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';
import { compileChoreography } from '../../tools/choreograph.js';
import {
  sniffImageMime,
  normalizeImageDataUrl,
} from '../../tools/image-integrity.js';
import { vocabularyHintForPath } from '../../ontology/hints.js';
import {
  resolveImageSource,
  reconcilePlatformFitWithReceipt,
  compactExportTextSummary,
  handleToolCall,
} from '../../tools/handlers.js';
import { allowAssetDir } from '../helpers/public-fetch.js';

const restoreAssetDirs = allowAssetDir(tmpdir());
afterAll(restoreAssetDirs);

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makeMinimalPng(animated: boolean): Buffer {
  const magic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); // width
  ihdr.writeUInt32BE(1, 4); // height
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(2, 0); // num_frames
  actl.writeUInt32BE(0, 4); // num_plays
  const idat = deflateSync(Buffer.from([0, 255, 0, 0, 255]));
  const chunks = [
    magic,
    pngChunk('IHDR', ihdr),
    ...(animated ? [pngChunk('acTL', actl)] : []),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ];
  return Buffer.concat(chunks);
}

function makeMinimalWebp(animated: boolean): Buffer {
  const vp8xData = Buffer.alloc(10);
  if (animated) vp8xData[0] = 0x02; // animation flag
  const vp8x = Buffer.concat([Buffer.from('VP8X', 'ascii'), Buffer.from([10, 0, 0, 0]), vp8xData]);
  const animData = Buffer.alloc(6);
  const anim = animated
    ? Buffer.concat([Buffer.from('ANIM', 'ascii'), Buffer.from([6, 0, 0, 0]), animData])
    : Buffer.alloc(0);
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), vp8x, anim]);
  const header = Buffer.alloc(8);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

function makeMinimalJpeg(): Buffer {
  // Minimal JPEG magic + APP0 + SOS + EOI
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xd2,
    0xff, 0xd9,
  ]);
}

describe('platformFit honesty and platform+scale precedence', () => {
  function runSizingPostCheck(
    opts: Record<string, unknown>,
    canvas: { width: number; height: number },
    initialResult: Record<string, unknown>,
  ) {
    const code = codeGenerator.generateAgentExport(opts as never);
    const presetBlock = /const __presetBox[\s\S]*?(?=\n\s*\/\/ WHAT THIS SCENE LOSES)/.exec(code)?.[0];
    const postBlock = /const __dimsMatch[\s\S]*?(?=\n\s*\/\/ AUDIO TIMING)/.exec(code)?.[0];
    expect(presetBlock).toBeDefined();
    expect(postBlock).toBeDefined();
    const fn = new Function(
      'app',
      'platform',
      'format',
      'framing',
      'result',
      `${presetBlock}\n${postBlock}\nreturn result;`,
    );
    return fn(
      { canvasSize: canvas },
      opts.platform,
      opts.format,
      opts.framing ?? 'canvas',
      structuredClone(initialResult),
    ) as Record<string, any>;
  }

  it('discloses scaleBase and platform_scale_precedence when both platform and scale are set', () => {
    const res = runSizingPostCheck(
      { platform: 'tiktok', format: 'mp4', scale: 0.5 },
      { width: 800, height: 450 },
      { success: true, dimensions: { width: 960, height: 540 } },
    );
    expect(res.platformFit?.used).toBe('960x540');
    expect(res.scaleBase).toEqual({
      base: 'platform',
      platform: 'tiktok',
      preset: '1080x1920',
      scale: 0.5,
      scaledPreset: '540x960',
      output: '960x540',
    });
    const warnings = (res.fidelity?.warnings ?? []) as Array<{ code: string; message: string }>;
    expect(warnings.some((w) => w.code === 'platform_scale_precedence')).toBe(true);

    const summary = JSON.parse(compactExportTextSummary(res)) as Record<string, unknown>;
    expect(summary.platformFit).toEqual(res.platformFit);
    expect(summary.scaleBase).toEqual(res.scaleBase);
  });

  it('does not attach platformFit on gif/apng without scale or on html5-ad/playable/svg/pdf', () => {
    for (const fmt of ['gif', 'apng', 'html5-ad', 'playable', 'svg']) {
      const extra = fmt === 'playable'
        ? { ad: { ctaItemId: 'btn', clickUrl: 'https://example.com' } }
        : {};
      const res = runSizingPostCheck(
        { platform: 'instagram', format: fmt, ...extra },
        { width: 600, height: 400 },
        { success: true },
      );
      expect(res.platformFit).toBeUndefined();
      const warnings = (res.fidelity?.warnings ?? []) as Array<{ code: string }>;
      expect(warnings.some((w) => w.code === 'platform_dimensions_not_applied')).toBe(true);
      expect(warnings.some((w) => w.code === 'platform_orientation_mismatch')).toBe(false);
    }
    const pdfRes = runSizingPostCheck(
      { platform: 'instagram', format: 'pdf' },
      { width: 600, height: 400 },
      { success: true },
    );
    expect(pdfRes.platformFit).toBeUndefined();
  });

  it('keeps platformFit on mp4 when aspect adaptation applies', () => {
    const res = runSizingPostCheck(
      { platform: 'instagram', format: 'mp4' },
      { width: 1080, height: 1350 },
      { success: true, dimensions: { width: 1080, height: 1350 } },
    );
    expect(res.platformFit?.used).toBe('1080x1350');
    expect(res.platformFit?.preset).toBe('1080x1080');
  });

  it('reconcilePlatformFitWithReceipt strips stale platformFit when actual file dimensions differ', () => {
    const exportResult: Record<string, any> = {
      success: true,
      platformFit: { preset: '1080x1080', used: '1620x1080', canvas: '600x400' },
      fidelity: { warnings: [] },
    };
    reconcilePlatformFitWithReceipt(
      exportResult,
      { gif: { width: 600, height: 400, frames: 10, durationMs: 1000 } },
      'gif',
    );
    expect(exportResult.platformFit).toBeUndefined();
    expect(exportResult.fidelity.warnings.some((w: { code: string }) => w.code === 'platform_fit_actual_mismatch')).toBe(true);

    const mp4Result: Record<string, any> = {
      success: true,
      platformFit: { preset: '1080x1080', used: '1080x1350', canvas: '1080x1350' },
    };
    reconcilePlatformFitWithReceipt(
      mp4Result,
      { probe: { width: 1080, height: 1350 } },
      'mp4',
    );
    expect(mp4Result.platformFit).toBeDefined();
  });

  it('labels scaleBase as resolution when resolution + scale are used with platform auto', () => {
    const res = runSizingPostCheck(
      { platform: 'auto', resolution: '1080p', format: 'mp4', scale: 0.5 },
      { width: 800, height: 600 },
      { success: true, dimensions: { width: 720, height: 540 } },
    );
    expect(res.scaleBase).toEqual({
      base: 'resolution',
      resolution: '1080p',
      preset: '1920x1080',
      scale: 0.5,
      scaledPreset: '960x540',
      output: '720x540',
    });
    const warnings = (res.fidelity?.warnings ?? []) as Array<{ code: string; message: string }>;
    const prec = warnings.find((w) => w.code === 'platform_scale_precedence');
    expect(prec?.message).toContain('1080p resolution preset');
    expect(prec?.message).not.toContain('auto preset');
  });

  it('discloses when resolution takes precedence over a named platform preset', () => {
    const res = runSizingPostCheck(
      { platform: 'tiktok', resolution: '1080p', format: 'mp4' },
      { width: 1920, height: 1080 },
      { success: true, dimensions: { width: 1920, height: 1080 } },
    );
    const warnings = (res.fidelity?.warnings ?? []) as Array<{ code: string; message: string }>;
    const prec = warnings.find((w) => w.code === 'resolution_platform_precedence');
    expect(prec).toBeDefined();
    expect(prec?.message).toContain('resolution (1080p, 1920x1080) took precedence over the tiktok platform preset (1080x1920)');
  });

  it('reports the requested format on off-canvas region refusals for jpg/webp', () => {
    const code = codeGenerator.generateAgentExport({
      format: 'jpg',
      region: { x: 2000, y: 2000, width: 100, height: 100 },
    });
    expect(code).toContain("code: 'region_off_canvas'");
    expect(code).toContain('result = { success: false, platform, format, code:');
    expect(code).not.toContain("format: 'png', code: 'region_off_canvas'");
  });
});

describe('modify width/height vs scale precedence disclosure', () => {
  it('warns when both width/height and scale/scaleX/scaleY are passed together', () => {
    const bothWidthScale = codeGenerator.generateModifyItem({
      itemId: 'item_1',
      properties: { width: 200, scale: 1.5 },
    });
    expect(bothWidthScale).toContain('width/height takes precedence over scale');

    const bothHeightScaleX = codeGenerator.generateModifyItem({
      itemId: 'item_1',
      properties: { height: 120, scaleX: 2 },
    });
    expect(bothHeightScaleX).toContain('width/height takes precedence over scale');

    const widthOnly = codeGenerator.generateModifyItem({
      itemId: 'item_1',
      properties: { width: 200 },
    });
    expect(widthOnly).not.toContain('width/height takes precedence over scale');

    const scaleOnly = codeGenerator.generateModifyItem({
      itemId: 'item_1',
      properties: { scale: 1.5 },
    });
    expect(scaleOnly).not.toContain('width/height takes precedence over scale');
  });
});

describe('format-accurate scale refusal wording', () => {
  it('accepts scale on apng and lists apng in refusals', () => {
    expect(() => AgentExportInputSchema.parse({ format: 'apng', scale: 0.5 })).not.toThrow();

    const errFor = (format: string) => {
      try {
        AgentExportInputSchema.parse({ format, scale: 0.5 });
      } catch (e) {
        return String(e);
      }
      throw new Error(`expected refusal for ${format}`);
    };

    const svgErr = errFor('svg');
    expect(svgErr).toMatch(/scale applies to video formats \(mp4\/webm\/gif\/apng\)/);
    expect(svgErr).toMatch(/platform does not resize SVG/i);

    const pdfErr = errFor('pdf');
    expect(pdfErr).toMatch(/scale applies to video formats \(mp4\/webm\/gif\/apng\)/);
    expect(pdfErr).toMatch(/pdf\.dpi/i);
    expect(pdfErr).toMatch(/platform does not resize PDF/i);

    const wavErr = errFor('wav');
    expect(wavErr).toMatch(/audio-only/i);
  });
});

describe('image magic-byte MIME sniffing', () => {
  it('detects animated WebP and APNG mislabelled as .jpg and corrects data URLs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pp-sniff-'));
    try {
      const animWebp = makeMinimalWebp(true);
      const apng = makeMinimalPng(true);
      const staticPng = makeMinimalPng(false);
      const jpg = makeMinimalJpeg();

      expect(sniffImageMime(animWebp)).toEqual({ mime: 'image/webp', animated: true });
      expect(sniffImageMime(apng)).toEqual({ mime: 'image/png', animated: true });
      expect(sniffImageMime(staticPng)).toEqual({ mime: 'image/png', animated: false });
      expect(sniffImageMime(jpg)).toEqual({ mime: 'image/jpeg', animated: false });

      const fakeWebpPath = join(dir, 'anim.jpg');
      const fakeApngPath = join(dir, 'seq.jpg');
      const realPngPath = join(dir, 'seq.png');
      const realJpgPath = join(dir, 'photo.jpg');
      await writeFile(fakeWebpPath, animWebp);
      await writeFile(fakeApngPath, apng);
      await writeFile(realPngPath, apng);
      await writeFile(realJpgPath, jpg);

      const gotWebp = await resolveImageSource(fakeWebpPath);
      expect('src' in gotWebp && gotWebp.src.startsWith('data:image/webp;base64,')).toBe(true);
      expect('warning' in gotWebp && gotWebp.warning).toContain('animated image/webp');

      const gotApng = await resolveImageSource(fakeApngPath);
      expect('src' in gotApng && gotApng.src.startsWith('data:image/png;base64,')).toBe(true);
      expect('warning' in gotApng && gotApng.warning).toContain('animated image/png');

      const gotRealPng = await resolveImageSource(realPngPath);
      expect('src' in gotRealPng && gotRealPng.src.startsWith('data:image/png;base64,')).toBe(true);
      expect('warning' in gotRealPng ? gotRealPng.warning : undefined).toBeUndefined();

      const gotRealJpg = await resolveImageSource(realJpgPath);
      expect('src' in gotRealJpg && gotRealJpg.src.startsWith('data:image/jpeg;base64,')).toBe(true);
      expect('warning' in gotRealJpg ? gotRealJpg.warning : undefined).toBeUndefined();

      const corrected = normalizeImageDataUrl(`data:image/jpeg;base64,${animWebp.toString('base64')}`);
      expect(corrected.src.startsWith('data:image/webp;base64,')).toBe(true);
      expect(corrected.warning).toContain('image/webp');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('choreography out-of-order beat warning', () => {
  const actor = { x: 400, y: 300, w: 80, h: 80, sx: 1, sy: 1, rot: 0, hasTrack: false };
  const frame = { x: 0, y: 0, width: 1280, height: 720 };

  it('warns when beats are out of chronological order and stays quiet when sorted', () => {
    const outOfOrder = compileChoreography(
      actor,
      frame,
      [
        { at: 2, verb: 'pop' },
        { at: 0.5, verb: 'hop' },
      ],
    );
    expect((outOfOrder.warnings ?? []).some((w) => w.includes('out of chronological order'))).toBe(true);
    expect((outOfOrder.warnings ?? []).some((w) => w.includes('hop@0.5s → pop@2s'))).toBe(true);

    const inOrder = compileChoreography(
      actor,
      frame,
      [
        { at: 0.5, verb: 'hop' },
        { at: 2, verb: 'pop' },
      ],
    );
    expect((inOrder.warnings ?? []).some((w) => w.includes('out of chronological order'))).toBe(false);
  });
});

describe('easing validation errors and vocabulary hints', () => {
  it('lists valid easing names on schema errors and vocabulary hints', () => {
    expect(() => EasingSchema.parse('bogusEase')).toThrow(/linear.*easeInOutQuad/);
    expect(() => MaskEasingSchema.parse('bogusEase')).toThrow(/linear.*easeInOutQuad/);
    expect(() => KeyframeEasingSchema.parse('bogusEase')).toThrow(/linear.*easeInOutQuad/);

    const kfHint = vocabularyHintForPath('keyframes.0.easing', 'easeOutQuadd');
    expect(kfHint).not.toBeNull();
    expect(kfHint!.suggestion).toBe('easeOutQuad');
    expect(kfHint!.validValues).toContain('easeOutQuad');

    const topHint = vocabularyHintForPath('easing', 'linar');
    expect(topHint).not.toBeNull();
    expect(topHint!.suggestion).toBe('linear');
    expect(topHint!.reference).toContain('pinepaper_keyframe_animate');
  });

  it('surfaces valid easing values and typo suggestions through handleToolCall', async () => {
    const res = await handleToolCall(
      'pinepaper_keyframe_animate',
      {
        itemId: 'item_1',
        keyframes: [
          { time: 0, properties: { x: 0 }, easing: 'easeOutQuadd' },
          { time: 1, properties: { x: 100 } },
        ],
      },
      { executionMode: 'code' },
    );
    expect(res.isError).toBe(true);
    const text = res.content?.[0]?.type === 'text' ? res.content[0].text : '';
    const parsed = JSON.parse(text) as { error: { message: string; details: Array<{ vocabulary?: { validValues: string[]; suggestion: string | null } }> } };
    expect(parsed.error.message).toContain('easeOutQuad');
    expect(parsed.error.message).toContain('Did you mean "easeOutQuad"');
    expect(parsed.error.details[0]?.vocabulary?.suggestion).toBe('easeOutQuad');
    expect(parsed.error.details[0]?.vocabulary?.validValues).toContain('easeOutQuad');
  });

  it('lists valid values on secondary easing schemas and keeps distributeEase hint parity', () => {
    expect(() => StaggeredWithParamsSchema.parse({ index: 0, distributeEase: 'bogus' }))
      .toThrow(/linear.*easeIn.*easeOut.*easeInOut.*easeInCubic.*easeOutCubic/);
    expect(() => StaggerInputSchema.parse({ action: 'preview', count: 3, opts: { ease: 'bogus' } }))
      .toThrow(/linear.*easeIn.*easeOut.*easeInOut.*easeInCubic.*easeOutCubic/);
    expect(() => GroupMorphsToParamsSchema.parse({ easing: 'bogus' }))
      .toThrow(/linear.*easeIn.*easeOut.*easeInOut/);
    expect(() => CameraDirectorInputSchema.parse({
      action: 'shots',
      shots: [{ subjects: 'everything', ease: 'bogus' }],
    })).toThrow(/smooth.*linear.*settle.*snap/);

    const hint = vocabularyHintForPath('distributeEase', 'easeOutQuadd');
    expect(hint).not.toBeNull();
    expect(hint!.validValues).toEqual(DISTRIBUTE_EASINGS);
    expect(hint!.suggestion).toBeNull();
    const goodHint = vocabularyHintForPath('distributeEase', 'easeOutCubc');
    expect(goodHint?.suggestion).toBe('easeOutCubic');
  });
});
