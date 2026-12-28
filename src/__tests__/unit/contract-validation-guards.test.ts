import { describe, expect, it } from 'bun:test';
import { MAX_FONT_SIZE, geometryProblems } from '../../types/geometry-check.js';
import { AgentExportInputSchema, EmitterInputSchema, KeyframeAnimateInputSchema, ModifyItemInputSchema } from '../../types/schemas.js';
import { validateImageBytes } from '../../tools/image-integrity.js';
import { codeGenerator } from '../../types/code-generator.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { handleToolCall } from '../../tools/handlers.js';

describe('Contract validation guards', () => {
  it('refuses string, boolean, and null numeric properties on modify', () => {
    for (const bad of [{ x: '900' }, { y: '400' }, { x: '1500px' }, { opacity: '0.2' }, { opacity: 'banana' }, { width: null }, { rotation: true }]) {
      const r = ModifyItemInputSchema.safeParse({ itemId: 'item_1', properties: bad });
      expect(r.success, JSON.stringify(bad)).toBe(false);
    }
    expect(ModifyItemInputSchema.safeParse({ itemId: 'item_1', properties: { x: 900, opacity: 0.2 } }).success).toBe(true);
  });

  it('refuses empty or missing modify src before touching the studio', async () => {
    const empty = await handleToolCall('pinepaper_modify_item', { itemId: 'item_1', properties: { src: '' } }, { executionMode: 'code' });
    expect(empty.isError).toBe(true);
    const badPath = await handleToolCall('pinepaper_modify_item', { itemId: 'item_1', properties: { src: '/nonexistent/missing.png' } }, { executionMode: 'code' });
    expect(badPath.isError).toBe(true);
    const badBatch = await handleToolCall('pinepaper_agent_batch_execute', {
      operations: [{ type: 'modify', itemId: 'item_1', properties: { src: '/nonexistent/missing.png' } }],
    }, { executionMode: 'code' });
    expect(badBatch.isError).toBe(true);
  });

  it('enforces unified MAX_FONT_SIZE across create, modify, and keyframe', () => {
    expect(MAX_FONT_SIZE).toBe(10000);
    expect(geometryProblems({ fontSize: 14000 }, 'text').some((m) => m.includes('10000'))).toBe(true);
    expect(ModifyItemInputSchema.safeParse({ itemId: 't1', properties: { fontSize: 20000 } }).success).toBe(false);
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 't1', keyframes: [{ time: 0, properties: { fontSize: 20000 } }] }).success).toBe(false);
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 't1', keyframes: [{ time: 0, properties: { fontSize: 10000 } }] }).success).toBe(true);
  });

  it('normalizes [sx, sy] scale arrays and expands negative uniform scale keyframes', () => {
    const ops: Array<Record<string, unknown>> = [
      { type: 'create', itemType: 'rectangle', properties: { scale: [2, 0.5] } },
      { type: 'keyframe_animate', itemId: 'item_1', keyframes: [{ time: 0, properties: { scale: 1 } }, { time: 2, properties: { scale: -2 } }] },
      { type: 'keyframe_animate', itemId: 'item_2', keyframes: [{ time: 0, properties: { scale: [1, 1] } }, { time: 2, properties: { scale: [2, 0.5] } }] },
    ];
    const normalized = normalizeBatchOperationNames({ operations: ops });
    const out = normalized.args.operations as Array<Record<string, unknown>>;
    expect((out[0]!.properties as Record<string, unknown>).scaleX).toBe(2);
    expect((out[0]!.properties as Record<string, unknown>).scaleY).toBe(0.5);
    expect((out[1]!.keyframes as Array<{ properties: Record<string, unknown> }>)[1]!.properties).toEqual({ scaleX: -2, scaleY: -2 });
    expect((out[2]!.keyframes as Array<{ properties: Record<string, unknown> }>)[1]!.properties).toEqual({ scaleX: 2, scaleY: 0.5 });
    expect(ModifyItemInputSchema.safeParse({ itemId: 'r1', properties: { scale: [2] } }).success).toBe(false);
  });

  it('refuses negative emitter burst size', () => {
    const r = EmitterInputSchema.safeParse({ action: 'create', spec: { mode: 'burst', bursts: [{ t: 0, x: 100, y: 100, count: 5, size: -20 }] } });
    expect(r.success).toBe(false);
  });

  it('emits explicit warnings for empty, negative, and duplicate keyframe timestamps', () => {
    const emptyCode = codeGenerator.generateKeyframeAnimate({ itemId: 'd1', keyframes: [], loop: false });
    expect(emptyCode).toContain('empty_keyframes');
    const negDupCode = codeGenerator.generateKeyframeAnimate({
      itemId: 'd1',
      keyframes: [
        { time: -1, properties: { x: 10 } },
        { time: 1, properties: { x: 400 } },
        { time: 1, properties: { x: 900 } },
      ],
      loop: false,
    });
    expect(negDupCode).toContain('negative_keyframe_time');
    expect(negDupCode).toContain('duplicate_keyframe_time');
  });

  it('returns an explicit refusal when choreograph receives unknown beat keys', async () => {
    const r = await handleToolCall('pinepaper_choreograph', {
      itemId: 'item_1',
      beats: [{ verb: 'hop', at: 0.5, duration: 1, height: 100, bogus: 123 }],
    }, { executionMode: 'code' });
    expect(r.isError).toBe(true);
    const txt = (r.content?.[0] as { text?: string })?.text ?? '';
    expect(txt).toContain('did NOT run');
    expect(txt).toContain('bogus');
    expect(txt).not.toContain('had no effect');
  });

  it('emits region_off_canvas refusal guard in PNG region export', () => {
    const code = codeGenerator.generateAgentExport({
      platform: 'auto',
      format: 'png',
      region: { x: 5000, y: 5000, width: 960, height: 540 },
    } as never);
    expect(code).toContain('region_off_canvas');
  });

  it('enforces wav sampleRate minimum, RIFF 4 GiB cap, and descriptive bitDepth errors', () => {
    expect(AgentExportInputSchema.safeParse({ platform: 'auto', format: 'wav', duration: 2, sampleRate: 4 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ platform: 'auto', format: 'wav', duration: 2, sampleRate: 5 }).success).toBe(true);
    const riff = AgentExportInputSchema.safeParse({ platform: 'auto', format: 'wav', duration: 2, sampleRate: 2147483647 });
    expect(riff.success).toBe(false);
    const bd = AgentExportInputSchema.safeParse({ platform: 'auto', format: 'wav', duration: 2, bitDepth: 24 });
    expect(bd.success).toBe(false);
    expect(bd.error?.issues[0]?.message).toContain('16 or 32');
    expect(() => codeGenerator.generateAgentExport({ platform: 'auto', format: 'wav', duration: 2, sampleRate: 2147483647, estimateOnly: true } as never)).toThrow(/4 GiB RIFF\/WAV/);
  });

  it('warns on radius keyframes targeting PointText and escapes invisible characters', () => {
    const code = codeGenerator.generateKeyframeAnimate({
      itemId: 't1',
      keyframes: [{ time: 0, properties: { radius: 10 } }, { time: 1, properties: { radius: 100 } }],
      loop: false,
    });
    expect(code).toContain('radius_on_text');
    expect(code).toContain('__escInv');
  });

  it('refuses invalid textAlign enum values such as middle', () => {
    expect(geometryProblems({ textAlign: 'middle' }, 'text').some((m) => m.includes('left, center, right'))).toBe(true);
    expect(ModifyItemInputSchema.safeParse({ itemId: 't1', properties: { textAlign: 'middle' } }).success).toBe(false);
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 't1', keyframes: [{ time: 0, properties: { textAlign: 'middle' } }] }).success).toBe(false);
    expect(ModifyItemInputSchema.safeParse({ itemId: 't1', properties: { textAlign: 'center' } }).success).toBe(true);
  });

  it('refuses ICO magic bytes even when renamed to .png', () => {
    const ico = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x10, 0x10]);
    expect(validateImageBytes(ico)).toContain('ICO images are not supported');
  });
});
