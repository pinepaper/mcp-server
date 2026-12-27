/**
 * Regression suite for v1.7.15:
 * - Fake-IP proxy isolation
 * - Batch results[] preservation for warning/conflict/ignoredProperties/changedValues disclosures
 * - Conflict disclosures (background, fill, stroke, position, opacity, radius)
 * - Strict keyframe numeric/sign/content validation
 * - Blank-white MP4 detection guard (detectBlankExport)
 * - whatsapp/facebook presets + AAC remux via opt-in FFmpeg runner
 * - Zero modify width/height, non-string content, format casing, bezier object form, emitter validation
 */
import { describe, expect, it, afterEach } from 'bun:test';
import { deflateSync } from 'node:zlib';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AgentBatchExecuteInputSchema,
  AgentExportFormatSchema,
  AgentExportInputSchema,
  AgentPlatformSchema,
  CreateItemInputSchema,
  EmitterInputSchema,
  KeyframeAnimateInputSchema,
  KeyframeEasingSchema,
  ModifyItemInputSchema,
} from '../../types/schemas.js';
import { geometryProblems } from '../../types/geometry-check.js';
import { PLATFORM_PRESETS } from '../../agent/types.js';
import { collectBatchConflictDisclosures, normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { detectBlankExport } from '../../tools/frozen-output.js';
import { currentFfmpegRunner, deliverAacIfOpus, setFfmpegRunner } from '../../tools/export-file-receipt.js';
import { handleToolCall, ignoredArgumentsNote } from '../../tools/handlers.js';
import { validateImageBytes } from '../../tools/image-integrity.js';
import { compileChoreography } from '../../tools/choreograph.js';
import { codeGenerator, normalizeEmitterSpec } from '../../types/code-generator.js';

describe('Batch results[] preservation and conflict disclosures', () => {
  it('preserves 1-op modify with warning + ignoredArguments in results[]', async () => {
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        operations: [
          { type: 'modify', itemId: 'rect_1', properties: { cornerRadius: 12 } },
        ],
      },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: {
              success: true,
              itemIds: ['rect_1'],
              results: [{
                index: 0,
                success: true,
                result: {
                  success: true,
                  itemId: 'rect_1',
                  warning: 'radius was ignored on this item; use cornerRadius',
                  ignoredArguments: ['radius'],
                },
              }],
            },
          }),
        },
      } as never,
    );
    const body = JSON.parse((res.content?.[0] as { text: string }).text) as {
      result: { results: Array<{ result: Record<string, unknown> }>; resultsOmitted?: number; warnings?: unknown[] };
    };
    expect(body.result.results).toHaveLength(1);
    expect(body.result.resultsOmitted).toBe(0);
    expect(body.result.results[0]?.result.ignoredArguments).toEqual(['radius']);
    expect(body.result.results[0]?.result.warning).toContain('cornerRadius');
  });

  it('preserves changedValues disclosures inside results[]', async () => {
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: [{ type: 'modify', itemId: 'c_1', properties: { shadowBlur: -5 } }] },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: {
              success: true,
              itemIds: ['c_1'],
              results: [{
                index: 0,
                success: true,
                result: { success: true, itemId: 'c_1', changedValues: { shadowBlur: 0 } },
              }],
            },
          }),
        },
      } as never,
    );
    const body = JSON.parse((res.content?.[0] as { text: string }).text) as {
      result: { results: Array<{ result: Record<string, unknown> }> };
    };
    expect(body.result.results).toHaveLength(1);
    expect(body.result.results[0]?.result.changedValues).toEqual({ shadowBlur: 0 });
  });

  it('discloses background, fill, stroke, position, opacity, and radius conflicts', () => {
    const conflicts = collectBatchConflictDisclosures([
      { type: 'set_background', backgroundColor: '#111111', color: '#ffffff' },
      { type: 'create', itemType: 'circle', fillColor: '#ff0000', fill: '#00ff00', strokeColor: '#000', stroke: '#fff', opacity: 0.5, alpha: 0.8, position: { x: 10, y: 20 }, x: 99 },
      { type: 'create', itemType: 'rectangle', cornerRadius: 12, radius: 4, width: 100, height: 50 },
    ]);
    const codes = conflicts.map((c) => c.code);
    expect(codes).toContain('bg_conflict');
    expect(codes).toContain('fill_conflict');
    expect(codes).toContain('stroke_conflict');
    expect(codes).toContain('position_conflict');
    expect(codes).toContain('opacity_conflict');
    expect(codes).toContain('radius_conflict');
    expect(conflicts.find((c) => c.code === 'bg_conflict')?.winnerValue).toBe('#111111');
  });

  it('attaches background conflict winner echo onto the batch receipt result', async () => {
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: [{ type: 'set_background', backgroundColor: '#0f172a', color: '#ffffff' }] },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: {
              success: true,
              itemIds: [],
              results: [{ index: 0, success: true, result: { success: true, backgroundColor: '#0f172a' } }],
            },
          }),
        },
      } as never,
    );
    const body = JSON.parse((res.content?.[0] as { text: string }).text) as {
      result: { results: Array<{ result: { conflict?: { winnerValue: string; code: string } } }>; warnings?: Array<{ code: string }> };
    };
    expect(body.result.results).toHaveLength(1);
    expect(body.result.results[0]?.result.conflict?.code).toBe('bg_conflict');
    expect(body.result.results[0]?.result.conflict?.winnerValue).toBe('#0f172a');
    expect(body.result.warnings?.[0]?.code).toBe('bg_conflict');
  });
});

describe('strict keyframe validation', () => {
  it('refuses string, null, array, and NaN numeric keyframe values', () => {
    for (const bad of ['1620', '1620px', null, [1620], {}, Number.NaN]) {
      const parsed = KeyframeAnimateInputSchema.safeParse({
        itemId: 'disc_1',
        keyframes: [{ time: 0, properties: { x: 300 } }, { time: 1, properties: { x: bad } }],
      });
      expect(parsed.success, `x=${JSON.stringify(bad)}`).toBe(false);
    }
  });

  it('refuses negative strokeWidth/shadowBlur and non-positive fontSize in keyframes', () => {
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 'a', keyframes: [{ time: 0, properties: { strokeWidth: -2 } }] }).success).toBe(false);
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 'a', keyframes: [{ time: 0, properties: { shadowBlur: -5 } }] }).success).toBe(false);
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 'a', keyframes: [{ time: 0, properties: { fontSize: 0 } }] }).success).toBe(false);
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 'a', keyframes: [{ time: 0, properties: { content: { bad: true } } }] }).success).toBe(false);
  });

  it('accepts valid numeric keyframes and batch column keys with null skip', () => {
    expect(KeyframeAnimateInputSchema.safeParse({
      itemId: 'disc_1',
      keyframes: [{ time: 0, properties: { x: 300, strokeWidth: 0, shadowBlur: 0, content: 'ok' } }, { time: 1, properties: { x: 1620 } }],
    }).success).toBe(true);
    expect(AgentBatchExecuteInputSchema.safeParse({
      operations: [{ type: 'keyframe_animate', itemId: 'disc_1', keys: { time: [0, 1], x: [100, 400], y: [300, null] } }],
    }).success).toBe(true);
  });
});

describe('Blank-white MP4 detection (detectBlankExport)', () => {
  const mp4Res = { format: 'mp4', dimensions: { width: 1920, height: 1080 }, video: { encode: { fps: 30 }, range: { duration: 2 }, frameHashes: { hashes: Array(60).fill('ffffff') } } };

  it('flags ~25 KB blank-white 1080p MP4 on a non-empty animated scene', () => {
    const suspect = detectBlankExport(mp4Res, { visibleItems: 3, tracks: [{ id: 'd1', until: 2 }], hasEmitters: false }, 25_000, 2, 30);
    expect(suspect).not.toBeNull();
    expect(suspect!.bpp).toBeLessThan(0.0025);
  });

  it('does not flag intentionally empty scenes or normal MP4 exports', () => {
    expect(detectBlankExport(mp4Res, { visibleItems: 0, tracks: [], hasEmitters: false }, 25_000, 2, 30)).toBeNull();
    const normal = { ...mp4Res, video: { encode: { fps: 30 }, range: { duration: 2 }, frameHashes: { hashes: Array.from({ length: 60 }, (_, i) => `h${i}`) } } };
    expect(detectBlankExport(normal, { visibleItems: 3, tracks: [{ id: 'd1', until: 2 }] }, 250_000, 2, 30)).toBeNull();
  });
});

describe('whatsapp & facebook presets + AAC remux delivery', () => {
  const origRunner = currentFfmpegRunner();
  afterEach(() => setFfmpegRunner(origRunner));

  it('accepts whatsapp and facebook in AgentPlatformSchema, AgentExportInputSchema, and PLATFORM_PRESETS', () => {
    expect(AgentPlatformSchema.options).toContain('whatsapp');
    expect(AgentPlatformSchema.options).toContain('facebook');
    expect(AgentExportInputSchema.parse({ platform: 'whatsapp', format: 'mp4' }).platform).toBe('whatsapp');
    expect(AgentExportInputSchema.parse({ platform: 'facebook', format: 'mp4' }).platform).toBe('facebook');
    expect(PLATFORM_PRESETS.whatsapp.formats.animated).toBe('mp4');
    expect(PLATFORM_PRESETS.facebook.formats.animated).toBe('mp4');
  });

  it('transcodes Opus MP4 to AAC for whatsapp when FFmpeg runner is available', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-b45-'));
    const f = join(dir, 'clip.mp4');
    writeFileSync(f, 'fake-opus-mp4');
    setFfmpegRunner(async (cmd, args) => {
      if (args[0] === '-version') return { ok: true, stdout: 'ffmpeg 7.0', stderr: '' };
      if (cmd === 'ffmpeg') {
        const out = args[args.length - 1]!;
        writeFileSync(out, 'fake-aac-mp4');
        return { ok: true, stdout: '', stderr: '' };
      }
      return { ok: true, stdout: 'opus', stderr: '' };
    });
    try {
      const r = await deliverAacIfOpus(f, 'mp4', { video: { audioCodec: 'opus' } }, 'whatsapp', false);
      expect(r.action).toBe('transcoded');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Silent-contract sweep: geometry, format case, bezier, emitters', () => {
  it('refuses zero width/height on modify and image create, and non-string content', () => {
    expect(geometryProblems({ width: 0 }, undefined, { isModify: true }).join(' ')).toContain('width 0');
    expect(geometryProblems({ height: 0 }, undefined, { isModify: true }).join(' ')).toContain('height 0');
    expect(geometryProblems({ width: 0 }, 'image').join(' ')).toContain('width 0');
    expect(geometryProblems({ content: { bad: 1 } }).join(' ')).toContain('content must be a string');
  });

  it('gives descriptive errors for wrong-case formats and object-form easings', () => {
    const fmt = AgentExportFormatSchema.safeParse('MP4');
    expect(fmt.success).toBe(false);
    expect(fmt.error?.issues[0]?.message).toContain('mp4');
    const bez = KeyframeEasingSchema.safeParse({ x1: 0.4, y1: 0, x2: 0.2, y2: 1 });
    expect(bez.success).toBe(false);
    expect(bez.error?.issues[0]?.message).toContain('cubic-bezier');
  });

  it('enforces emitter types, signs, opacity range, empty/inverted ranges, and integer count', () => {
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { rate: '10' } }).success).toBe(false);
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { drag: -1 } }).success).toBe(false);
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { opacity: 1.5 } }).success).toBe(false);
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { size: [] } }).success).toBe(false);
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { angle: [90, 10] } }).success).toBe(false);
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { count: 2.5 } }).success).toBe(false);
    // Gravity remains signed; valid ranges and integer count pass
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { gravity: -9.8, size: [4, 12], opacity: [0.2, 1], count: 20, drag: 0 } }).success).toBe(true);
  });

  it('refuses zero width on circle create, invalid fontStyle, numeric text content, and invalid batch colours', () => {
    expect(geometryProblems({ width: 0, height: 240 }, 'circle').join(' ')).toContain('width 0');
    expect(geometryProblems({ fontStyle: 'oblique 20deg' }, 'text').join(' ')).toContain('fontStyle');
    expect(geometryProblems({ fontStyle: 'oblique' }, 'text')).toEqual([]);
    expect(CreateItemInputSchema.safeParse({ itemType: 'text', properties: { content: 42 } }).success).toBe(false);
    expect(ModifyItemInputSchema.safeParse({ itemId: 't_1', properties: { content: 42 } }).success).toBe(false);
    expect(AgentBatchExecuteInputSchema.safeParse({
      operations: [{ type: 'modify', itemId: 'c_1', properties: { fillColor: 'notacolor', color: '#2563eb' } }],
    }).success).toBe(false);
    expect(AgentBatchExecuteInputSchema.safeParse({
      operations: [{ type: 'create', itemType: 'circle', properties: { radius: 40, color: 'notacolor' } }],
    }).success).toBe(false);
  });

  it('reports all precedence conflicts including properties.color bg, rotation, properties.x/y > x/y > position, and circle size mixes', () => {
    const conflicts = collectBatchConflictDisclosures([
      { type: 'set_background', color: '#123456', properties: { color: '#654321' } },
      { type: 'create', itemType: 'circle', properties: { radius: 40, width: 300, height: 120, x: 100, y: 200, rotation: 0 }, position: { x: 10, y: 20 }, x: 50, rotation: 90 },
      { type: 'create', itemType: 'circle', properties: { width: 300, height: 120 } },
      { type: 'create', itemType: 'circle', properties: { width: 300 } },
      { type: 'modify', itemId: 'c_1', properties: { radius: 40, width: 200 } },
    ]);
    expect(conflicts.find((c) => c.code === 'bg_conflict')?.winner).toBe('color');
    expect(conflicts.find((c) => c.code === 'position_conflict')?.winner).toBe('properties.x/y');
    expect(conflicts.find((c) => c.code === 'rotation_conflict')?.winner).toBe('properties.rotation');
    expect(conflicts.filter((c) => c.code === 'circle_size_conflict').length).toBeGreaterThanOrEqual(4);
  });

  it('normalizes object-form scale: {x, y} and preserves canvas/background echoes in batch results[]', async () => {
    const norm = normalizeBatchOperationNames({
      operations: [{ type: 'create', itemType: 'path', properties: { scale: { x: 2, y: 0.5 } } }],
    });
    const op0 = (norm.args.operations as Array<{ properties: Record<string, unknown> }>)[0]!;
    expect(op0.properties.scaleX).toBe(2);
    expect(op0.properties.scaleY).toBe(0.5);
    expect(op0.properties.scale).toBeUndefined();

    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: [{ type: 'set_canvas_size', width: 960, height: 540 }, { type: 'set_background', backgroundColor: '#112233' }] },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: {
              success: true,
              itemIds: [],
              results: [
                { index: 0, success: true, result: { success: true, width: 960, height: 540 } },
                { index: 1, success: true, result: { success: true, backgroundColor: '#112233' } },
              ],
            },
          }),
        },
      } as never,
    );
    const body = JSON.parse((res.content?.[0] as { text: string }).text) as {
      result: { results: unknown[]; resultsOmitted?: number };
    };
    expect(body.result.results).toHaveLength(2);
  });

  it('reports valid formats on AgentExportInputSchema format errors and skips duration floor when frames governs', () => {
    const bad = AgentExportInputSchema.safeParse({ platform: 'youtube', format: 'MP4', duration: 1 });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toContain('mp4');
    expect(bad.error?.issues[0]?.message).toContain('webm');

    // Duration below 0.5s still refused when frames is omitted
    const durOnly = AgentExportInputSchema.safeParse({ platform: 'youtube', format: 'mp4', duration: 0.2 });
    expect(durOnly.success).toBe(false);
    expect(durOnly.error?.issues[0]?.message).toContain('0.5');

    // Allowed when frames governs across animated formats
    for (const fmt of ['mp4', 'webm', 'gif', 'apng'] as const) {
      expect(AgentExportInputSchema.safeParse({ platform: 'youtube', format: fmt, startTime: 1, duration: 0.2, frames: 30 }).success).toBe(true);
    }

    // Typo hints state fallback consequences
    expect(ignoredArgumentsNote('pinepaper_agent_export', { duraton: 2 }, new Set(['duration', 'scale', 'format', 'fps']))).toContain('5 s default');
    expect(ignoredArgumentsNote('pinepaper_agent_export', { scal: 0.5 }, new Set(['duration', 'scale', 'format', 'fps']))).toContain('scale 1.0');
    expect(ignoredArgumentsNote('pinepaper_agent_export', { formate: 'webm' }, new Set(['duration', 'scale', 'format', 'fps']))).toContain('auto');
  });

  it('allows single-element emitter ranges, physics ranges with disclosure, and caps fadeIn to lifetime', () => {
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { size: [20], angle: [90], sizeEnd: [10, 30], gravity: [0, 200] } }).success).toBe(true);
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { sizeEnd: [30, 10] } }).success).toBe(false);
    expect(EmitterInputSchema.safeParse({ action: 'create', spec: { fade: { in: -1 } } }).success).toBe(false);

    const norm = normalizeEmitterSpec({ mode: 'burst', lifetime: 2, fadeIn: 4, gravity: [0, 200] });
    expect(norm.spec.fadeIn).toBe(2);
    expect(norm.warnings.join(' ')).toContain('capped fadeIn to 2 s');
    expect(norm.warnings.join(' ')).toContain('sampled per particle');
  });
});

describe('Code generator guards: negative scale flip, angle hint, transparent lerp, append width anchor, text controls, motionBlur shutter 0', () => {
  it('emits signed scale fallback on modify, angle hint on circle create, and text wrap/control warnings', () => {
    const modCode = codeGenerator.generateModifyItem({ itemId: 'img_1', properties: { scaleX: -1 } });
    expect(modCode).toContain('__nsi.scaling = new paper.Point(__nx, __ny)');

    const circleCode = codeGenerator.generateCreateItem({ itemType: 'circle', position: { x: 100, y: 100 }, properties: { radius: 40, angle: 90 } });
    expect(circleCode).toContain('ignoredProperties: ["angle"]');
    expect(circleCode).toContain('rotation');

    const unwrappedText = codeGenerator.generateCreateItem({ itemType: 'text', position: { x: 100, y: 100 }, properties: { content: 'a\tb\fc' } });
    expect(unwrappedText).toContain('tab character');
    expect(unwrappedText).toContain('form-feed');

    const wrappedText = codeGenerator.generateCreateItem({
      itemType: 'text',
      position: { x: 100, y: 100 },
      properties: { content: 'a\tb\fc\u00a0d\u00ade\u2060 \u2060f\u2066g\u2069', maxWidth: 240, lineBreak: 'anywhere', textWrap: 'balance', tabSize: 4 },
    });
    expect(wrappedText).toContain('app.wrapText(__wi, 240, {"lineBreak":"anywhere","textWrap":"balance","tabSize":4})');
    expect(wrappedText).not.toContain('tab character');
    expect(wrappedText).not.toContain('form-feed');
    expect(wrappedText).not.toContain('NBSP');
    expect(wrappedText).not.toContain('soft hyphen');
    expect(wrappedText).not.toContain('word-joiner');
    expect(wrappedText).not.toContain('directional isolate');

    const modWrap = codeGenerator.generateModifyItem({
      itemId: 't_1',
      properties: { maxWidth: 240, lineBreak: 'anywhere', textWrap: 'balance', tabSize: 4 },
    });
    expect(modWrap).toContain('app.wrapText(__wi, 240, {"lineBreak":"anywhere","textWrap":"balance","tabSize":4})');

    const badWrap = codeGenerator.generateCreateItem({
      itemType: 'text',
      position: { x: 100, y: 100 },
      properties: { content: 'hello', maxWidth: 240, lineBreak: 'invalid', textWrap: 'bogus', tabSize: -1 },
    });
    expect(badWrap).toContain('lineBreak must be one of: auto, normal, loose, strict, anywhere');
    expect(badWrap).toContain('textWrap must be one of: wrap, nowrap, balance, pretty');
    expect(badWrap).toContain('tabSize must be a non-negative finite number');
  });

  it('resolves transparent color endpoints to adjacent RGB alpha 0, anchors appended width/height, and handles motionBlur shutter 0', () => {
    const kfTrans = codeGenerator.generateKeyframeAnimate({
      itemId: 'd_1',
      keyframes: [{ time: 0, properties: { fillColor: '#ff0000' } }, { time: 2, properties: { fillColor: 'transparent' } }],
    });
    expect(kfTrans).toContain('toRgba0');

    const kfAppend = codeGenerator.generateKeyframeAnimate({
      itemId: 'r_1',
      append: true,
      keyframes: [{ time: 2, properties: { width: 280 } }],
    });
    expect(kfAppend).toContain('anchor');
    expect(kfAppend).toContain('width');

    const exportShutter0 = codeGenerator.generateAgentExport({
      platform: 'youtube',
      format: 'mp4',
      duration: 2,
      motionBlur: { subframes: 8, shutter: 0 },
    });
    expect(exportShutter0).toContain('shutter 0: no blur by design');
    expect(exportShutter0).toContain('bitrate_below_target');
    expect(exportShutter0).toContain('runs past the timeline end');
  });

  it('detects alpha_dropped low-bpp exports as blank', () => {
    const mp4AlphaDrop = {
      format: 'mp4',
      dimensions: { width: 1920, height: 1080 },
      fidelity: { warnings: [{ code: 'alpha_dropped', message: 'filled with page colour' }] },
      video: { encode: { fps: 30 }, range: { duration: 2 }, frameHashes: { hashes: Array(60).fill('a') } },
    };
    expect(detectBlankExport(mp4AlphaDrop, { visibleItems: 2, tracks: [] }, 21_000, 2, 30)).not.toBeNull();
  });
});

describe('Choreography accuracy and disclosures', () => {
  const frame = { x: 0, y: 0, width: 1920, height: 1080 };

  it('keeps pop bottom pinned for pre-scaled 2x and 0.5x plain items', () => {
    for (const sc of [1, 2, 0.5]) {
      const r = compileChoreography({ x: 500, y: 540, w: 100, h: 100, sx: sc, sy: sc, rot: 0 }, frame, [{ verb: 'pop', at: 0, duration: 1 }]);
      const peak = r.keyframes!.reduce((best, k) => (k.properties.scaleY > best.properties.scaleY ? k : best));
      const restBottom = 540 + (100 * sc) / 2;
      const peakBottom = peak.properties.y + (100 * peak.properties.scaleY) / 2;
      expect(peakBottom).toBeCloseTo(restBottom, 2);
    }
  });

  it('rolls using true Euclidean travel distance on vertical and diagonal paths', () => {
    const bar = { x: 300, y: 400, w: 240, h: 60, sx: 1, sy: 1, rot: 0 };
    const vert = compileChoreography(bar, frame, [{ verb: 'roll', at: 0, duration: 1, to: [300, 700] }]);
    expect(vert.keyframes!.at(-1)!.properties.rotation).toBeCloseTo((300 / 30) * (180 / Math.PI), 1);

    const d = 300 / Math.SQRT2;
    const diag = compileChoreography(bar, frame, [{ verb: 'roll', at: 0, duration: 1, to: [300 + d, 400 + d] }]);
    expect(diag.keyframes!.at(-1)!.properties.rotation).toBeCloseTo((300 / 30) * (180 / Math.PI), 1);
  });

  it('discloses rotated bbox rules, shake floor, and short enter overshoot attenuation', () => {
    const rotActor = { x: 400, y: 400, w: 240, h: 60, sx: 1, sy: 1, rot: 90 };
    const r = compileChoreography(rotActor, frame, [
      { verb: 'hop', at: 0 },
      { verb: 'fly', at: 1, to: [900, 400] },
      { verb: 'shake', at: 2.5, intensity: 0.1 },
    ]);
    expect(r.defaultsUsed!.every((d) => d.rule.includes('posed (rotated) bounding-box'))).toBe(true);
    expect(r.warnings!.join(' ')).toContain('0.15 px');

    const enterRes = compileChoreography({ x: 400, y: 400, w: 60, h: 60, sx: 1, sy: 1, rot: 0 }, frame, [{ verb: 'enter', at: 0, duration: 0.1 }]);
    expect(enterRes.warnings!.join(' ')).toContain('0.3 s');
  });
});

describe('Raster image integrity validation', () => {
  function crc32(typeAndData: Buffer): number {
    let c = 0xffffffff;
    for (const byte of typeAndData) {
      c ^= byte;
      for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function makeChunk(type: string, data: Buffer, xorCrc = 0): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE((crc32(body) ^ xorCrc) >>> 0, 0);
    return Buffer.concat([len, body, crc]);
  }
  function buildPng(opts: { colorType?: number; plte?: number[]; trns?: number[]; filterByte?: number; idatXor?: number; trnsXor?: number; textXor?: number; flipIdatData?: boolean; truncate?: boolean } = {}): Buffer {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const colorType = opts.colorType ?? 2;
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(2, 0); // 2x2
    ihdr.writeUInt32BE(2, 4);
    ihdr[8] = 8;
    ihdr[9] = colorType;
    const rowBytes = colorType === 3 ? 2 : 6;
    const f = opts.filterByte ?? 0;
    const raw = Buffer.from([
      f, ...(colorType === 3 ? [0, 1] : [255, 0, 0, 0, 255, 0]),
      f, ...(colorType === 3 ? [1, 0] : [0, 0, 255, 255, 255, 0]),
    ]);
    const z = deflateSync(raw);
    if (opts.flipIdatData) z[Math.floor(z.length / 2)] ^= 0xff;
    const chunks = [sig, makeChunk('IHDR', ihdr)];
    if (opts.textXor !== undefined) chunks.push(makeChunk('tEXt', Buffer.from('Comment\0ok'), opts.textXor));
    if (opts.plte) chunks.push(makeChunk('PLTE', Buffer.from(opts.plte)));
    if (opts.trns) chunks.push(makeChunk('tRNS', Buffer.from(opts.trns), opts.trnsXor ?? 0));
    chunks.push(makeChunk('IDAT', z, opts.idatXor ?? 0));
    if (!opts.truncate) chunks.push(makeChunk('IEND', Buffer.alloc(0)));
    return Buffer.concat(chunks);
  }

  it('accepts valid PNGs, ancillary bad CRCs, and short tRNS palettes', () => {
    expect(validateImageBytes(buildPng())).toBeNull();
    expect(validateImageBytes(buildPng({ textXor: 0xff000000 }))).toBeNull();
    expect(validateImageBytes(buildPng({ colorType: 3, plte: [255, 0, 0, 0, 255, 0], trns: [128] }))).toBeNull();
  });

  it('refuses truncated PNG, bad IDAT/tRNS CRCs, corrupted IDAT, short PLTE, and invalid row filter', () => {
    expect(validateImageBytes(buildPng({ truncate: true }))).toContain('truncated');
    expect(validateImageBytes(buildPng({ idatXor: 0xff000000 }))).toContain('IDAT chunk CRC');
    expect(validateImageBytes(buildPng({ trns: [128, 255], colorType: 3, plte: [255, 0, 0, 0, 255, 0], trnsXor: 0xff000000 }))).toContain('tRNS');
    expect(validateImageBytes(buildPng({ flipIdatData: true }))).toContain('IDAT');
    expect(validateImageBytes(buildPng({ colorType: 3, plte: [255, 0, 0] }))).toContain('short PLTE');
    expect(validateImageBytes(buildPng({ filterByte: 5 }))).toContain('filter byte 5');
  });

  it('refuses truncated JPEG, GIF, and WebP buffers', () => {
    const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x11, 0x22, 0xff, 0xd9]);
    expect(validateImageBytes(validJpg)).toBeNull();
    expect(validateImageBytes(validJpg.subarray(0, validJpg.length - 2))).toContain('EOI');

    const validGif = Buffer.from([
      0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
      0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00,
      0x3b,
    ]);
    expect(validateImageBytes(validGif)).toBeNull();
    expect(validateImageBytes(validGif.subarray(0, validGif.length - 1))).toContain('trailer');

    const validWebp = Buffer.alloc(20);
    validWebp.write('RIFF', 0);
    validWebp.writeUInt32LE(12, 4);
    validWebp.write('WEBP', 8);
    expect(validateImageBytes(validWebp)).toBeNull();
    expect(validateImageBytes(validWebp.subarray(0, 14))).toContain('truncated');
  });
});
