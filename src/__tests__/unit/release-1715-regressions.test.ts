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
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AgentBatchExecuteInputSchema,
  AgentExportFormatSchema,
  AgentExportInputSchema,
  AgentPlatformSchema,
  EmitterInputSchema,
  KeyframeAnimateInputSchema,
  KeyframeEasingSchema,
} from '../../types/schemas.js';
import { geometryProblems } from '../../types/geometry-check.js';
import { PLATFORM_PRESETS } from '../../agent/types.js';
import { collectBatchConflictDisclosures } from '../../tools/batch-op-names.js';
import { detectBlankExport } from '../../tools/frozen-output.js';
import { currentFfmpegRunner, deliverAacIfOpus, setFfmpegRunner } from '../../tools/export-file-receipt.js';
import { handleToolCall } from '../../tools/handlers.js';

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
});
