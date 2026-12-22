/**
 * A batch op takes the names its standalone tool takes, and the reply says what was translated.
 *
 * Covers animate's animationOptions { intensity, speed, delay }, relation params, effect params, generator params /
 * region and mask options / preset: none of them may be dropped in silence.
 */
import { describe, it, expect } from 'bun:test';
import { normalizeBatchOperationNames, renamedArgumentsNote } from '../../tools/batch-op-names.js';
import { batchOpIgnoredPaths } from '../../tools/handlers.js';

const norm = (operations: unknown[]) => normalizeBatchOperationNames({ operations });
const ops = (r: { args: Record<string, unknown> }) => r.args.operations as Array<Record<string, unknown>>;

describe('standalone names are read on batch ops', () => {
  it('borderRadius is cornerRadius, in properties or on the op, and never replaces one that was given', () => {
    const r = norm([
      { type: 'create', itemType: 'rectangle', properties: { width: 9, height: 9, borderRadius: 4 } },
      { type: 'create', itemType: 'rectangle', width: 9, height: 9, borderRadius: 5 },
      { type: 'create', itemType: 'rectangle', properties: { width: 9, height: 9, borderRadius: 4, cornerRadius: 2 } },
    ]);
    expect(ops(r).map((o) => (o.properties as Record<string, unknown>).cornerRadius)).toEqual([4, 5, 2]);
    expect(r.renamed.filter((n) => n.includes('borderRadius → cornerRadius')).length).toBe(3);
    // Left in, the second name is refused as a typo and the whole batch with it.
    expect(ops(r).some((o) => 'borderRadius' in (o.properties as object))).toBe(false);
  });
  it('relation params → relationOptions; effect params → effectParams; generator params / region; mask preset / options', () => {
    const r = norm([
      { type: 'relation', sourceId: 'a', targetId: 'b', relationType: 'orbits', params: { radius: 3 } },
      { type: 'apply_effect', itemId: 'a', effectType: 'sparkle', params: { count: 7 } },
      { type: 'execute_generator', generatorName: 'drawSunburst', params: { rays: 9 }, region: { x: 0, y: 0, width: 9, height: 9 } },
      { type: 'apply_mask', itemId: 'a', preset: 'iris', options: { duration: 1.5 } },
    ]);
    const [rel, fx, gen, mask] = ops(r);
    expect(rel.relationOptions).toEqual({ radius: 3 });
    expect(fx.effectParams).toEqual({ count: 7 });
    expect(gen.generatorParams).toEqual({ rays: 9 });
    expect(gen.generatorRegion).toEqual({ x: 0, y: 0, width: 9, height: 9 });
    expect(mask.maskPreset).toBe('iris');
    expect(mask.maskOptions).toEqual({ duration: 1.5 });
    expect(r.renamed).toContain('operations[0].params → relationOptions');
    expect(r.renamed).toContain('operations[3].preset → maskPreset');
    // Nothing is left for the ignored check to report.
    expect(batchOpIgnoredPaths(r.args)).toEqual([]);
  });

  it("animate: pinepaper_animate's names, at the top or inside animationOptions, become the engine's", () => {
    const r = norm([
      { type: 'animate', itemId: 'a', animationType: 'pulse', intensity: 0.5, speed: 2 },
      { type: 'animate', itemId: 'b', animationType: 'pulse', animationOptions: { intensity: 0.5, delay: 0.4, waveform: 'square' } },
    ]);
    const [top, inner] = ops(r);
    expect(top.animationOptions).toEqual({ animationIntensity: 0.5, animationSpeed: 2 });
    expect(top.intensity).toBeUndefined();
    expect(inner.animationOptions).toEqual({ animationIntensity: 0.5, animationDelay: 0.4, animationWaveform: 'square' });
    expect(batchOpIgnoredPaths(r.args)).toEqual([]);
  });

  it('modify: flat changes go into properties; modify_item arguments the batch op lacks stay and are reported', () => {
    const r = norm([{ type: 'modify', itemId: 'a', opacity: 0.3, color: '#0f0', atTime: 2 }]);
    const [m] = ops(r);
    expect(m.properties).toEqual({ opacity: 0.3, color: '#0f0' });
    expect(m.atTime).toBe(2);
    expect(batchOpIgnoredPaths(r.args)).toEqual(['operations[0].atTime']);
  });

  it("the batch's own name wins; the other stays where the ignored check names it", () => {
    const r = norm([
      { type: 'relation', sourceId: 'a', relationType: 'orbits', relationOptions: { radius: 5 }, params: { radius: 3 } },
      { type: 'animate', itemId: 'a', animationType: 'pulse', animationOptions: { animationSpeed: 3 }, speed: 2 },
      { type: 'modify', itemId: 'a', properties: { opacity: 1 }, opacity: 0.3 },
    ]);
    const [rel, anim, mod] = ops(r);
    expect(rel.relationOptions).toEqual({ radius: 5 });
    expect(anim.animationOptions).toEqual({ animationSpeed: 3 });
    expect(mod.properties).toEqual({ opacity: 1 });
    expect(r.renamed).toEqual([]);
    expect(batchOpIgnoredPaths(r.args)).toEqual([
      'operations[0].params (a relation op takes its parameters as relationOptions)', 'operations[1].speed', 'operations[2].opacity',
    ]);
  });

  it('leaves the caller\'s args alone and changes nothing when there is nothing to translate', () => {
    const input = { operations: [{ type: 'relation', sourceId: 'a', relationType: 'orbits', params: { radius: 3 } }] };
    normalizeBatchOperationNames(input);
    expect(input.operations[0]).toHaveProperty('params');
    const clean = { operations: [{ type: 'create', itemType: 'circle' }] };
    expect(normalizeBatchOperationNames(clean)).toEqual({ args: clean, renamed: [], dropped: [] });
  });

  it('normalizes rect / rounded_rect / roundedRect itemType aliases to rectangle on create and create_many', () => {
    const r = norm([
      { type: 'create', itemType: 'rect', properties: { width: 10, height: 10 } },
      { type: 'create_many', itemType: 'roundedRect', items: [[10, 10]] },
      { type: 'ring', itemType: 'rounded_rect', count: 3 },
      { type: 'create', itemType: 'hexagon' },
    ]);
    const [a, b, c, d] = ops(r);
    expect(a.itemType).toBe('rectangle');
    expect(b.itemType).toBe('rectangle');
    expect(c.itemType).toBe('rectangle');
    expect(d.itemType).toBe('hexagon');
    expect(r.renamed).toEqual([
      'operations[0].itemType "rect" → "rectangle"',
      'operations[1].itemType "roundedRect" → "rectangle"',
      'operations[2].itemType "rounded_rect" → "rectangle"',
    ]);
  });

  // An op copied from an older lint reply carried a snapshot of the studio's registry, and an update op writes what it is
  // given into the live relation: the snapshot then replaced the live registry for good, because the engine only fills an
  // empty slot. A rule that resolves items through it (the collection family) was left reading a dead object.
  it('studio-private keys in relationOptions do not reach the studio, and the reply says so', () => {
    const r = norm([{ type: 'relation', sourceId: 'a', relationType: 'orbits', update: true, relationOptions: { radius: 5, _itemRegistry: { app: '[deep]' } } },
      { type: 'relation', sourceId: 'b', relationType: 'orbits', params: { speed: 1, _startTime: 2 } }]);
    const [first, second] = ops(r);
    expect(first.relationOptions).toEqual({ radius: 5 });
    expect(second.relationOptions).toEqual({ speed: 1 });
    expect(r.dropped).toEqual(['operations[0].relationOptions._itemRegistry', 'operations[1].relationOptions._startTime']);
  });

  it('the reply line names each translation', () => {
    expect(renamedArgumentsNote(['operations[0].params → relationOptions'])).toBe("Read under the batch op's own names: operations[0].params → relationOptions.");
  });
});

describe('an animationOptions key app.animate never reads is named', () => {
  it('a misspelt key gets a "did you mean"; a read key passes; the reply carries it on the op', async () => {
    const { animationOptionWarning, codeGenerator } = await import('../../types/code-generator.js');
    expect(animationOptionWarning({ animationIntensity: 0.4 })).toBeNull();
    const w = animationOptionWarning({ animationIntensty: 0.4, glow: true });
    expect(w).toContain('does not read animationIntensty, glow');
    expect(w).toContain('animationIntensty → animationIntensity?');
    const code = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'animate', itemId: 'a', animationType: 'pulse', animationOptions: { glow: true } }] } as never);
    expect(code).toContain('warning:');
  });
});

// A client that has structuredContent reads that and not the trailing text blocks, so a list that only rides in a later
// block never reached it. The reply's own JSON is the one place every client reads.
describe('the reply carries what was changed or ignored in its own JSON', () => {
  const body = async (operations: unknown[]) => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const r = await handleToolCall('pinepaper_agent_batch_execute', { operations }, opts);
    return { r, json: JSON.parse((r.content[0] as { text: string }).text) };
  };
  const controller = { connected: true, connect: async () => undefined, executeCode: async () => ({ success: true, result: { success: true, itemIds: [], results: [] } }) };
  const opts = { executeInBrowser: true, browserController: controller as never, executionMode: 'puppeteer' as const };
  const translated = [{ type: 'relation', sourceId: 'a', targetId: 'b', relationType: 'orbits', params: { radius: 5 } }];

  it('a relation op given params', async () => {
    const { json, r } = await body(translated);
    expect(json.translatedArguments).toEqual(['operations[0].params → relationOptions']);
    // Once: the same list as a second text block would only cost the reader tokens.
    expect(r.content.filter((c) => (c as { text?: string }).text?.includes('Read under'))).toHaveLength(0);
  });

  it('an animate op given a top-level intensity and speed', async () => {
    const { json } = await body([{ type: 'animate', itemId: 'a', animationType: 'pulse', intensity: 0.4, speed: 2 }]);
    expect(json.translatedArguments).toEqual(['operations[0].speed → animationOptions.animationSpeed', 'operations[0].intensity → animationOptions.animationIntensity']);
  });

  it('a dropped private key and an ignored argument', async () => {
    const { json } = await body([{ type: 'relation', sourceId: 'a', relationType: 'orbits', relationOptions: { _itemRegistry: {} }, wibble: 1 }]);
    expect(json.droppedArguments).toEqual(['operations[0].relationOptions._itemRegistry']);
    expect(json.ignoredArguments).toEqual(expect.arrayContaining(['operations[0].wibble']));
  });

  it('a refused request does not list arguments as translated or dropped, as if they had been applied', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const refusing = { ...controller, executeCode: async () => ({ success: true, result: { success: false, error: 'item a does not exist', results: [] } }) };
    const refused = { ...opts, browserController: refusing as never };
    const r = await handleToolCall('pinepaper_agent_batch_execute', { operations: translated }, refused);
    const text = r.content.map((c) => (c as { text?: string }).text ?? '').join('\n');
    expect(r.structuredContent?.translatedArguments).toBeUndefined();
    expect(r.structuredContent?.droppedArguments).toBeUndefined();
    expect(text).not.toContain('translatedArguments');
    expect(text).not.toContain('droppedArguments');
    expect(text).not.toContain('operations[0].params → relationOptions');
    // the same call, accepted, still says what it translated
    const ok = await body(translated);
    expect(ok.json.translatedArguments).toEqual(['operations[0].params → relationOptions']);
  });

  it('a reply that is not JSON keeps the list as a line of text', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const r = await handleToolCall('pinepaper_agent_batch_execute', { operations: translated });
    expect(r.content.map((c) => (c as { text?: string }).text ?? '').join('\n')).toContain('operations[0].params → relationOptions');
  });

  it('adds nothing when there is nothing to say', async () => {
    const { json } = await body([{ type: 'create', itemType: 'circle' }]);
    expect(Object.keys(json)).not.toEqual(expect.arrayContaining(['translatedArguments']));
    expect(json.droppedArguments).toBeUndefined();
    expect(json.ignoredArguments).toBeUndefined();
  });

  it('hoists synced top-level relation params while keeping unknown keys ignored', async () => {
    const out = normalizeBatchOperationNames({
      operations: [
        { type: 'rel', relation: 'ribbon_trail', sourceId: 'wrist', targetId: null, color: '#ff8899', maxPoints: 40, taper: true, smooth: true, localOffset: [12, 0] },
        { type: 'relation', relationType: 'path_wave', sourceId: 'cape', cycles: 3, axis: 'normal', pinStart: true, relationOptions: { cycles: 5 }, bogusKey: 9 },
      ],
    });
    const ops = out.args.operations as Array<Record<string, unknown>>;
    expect(ops[0]!.type).toBe('relation');
    expect(ops[0]!.relationOptions).toEqual({ color: '#ff8899', maxPoints: 40, taper: true, smooth: true, localOffset: [12, 0] });
    expect(out.renamed).toEqual(expect.arrayContaining([
      'operations[0].color → relationOptions.color',
      'operations[0].maxPoints → relationOptions.maxPoints',
      'operations[0].taper → relationOptions.taper',
      'operations[0].smooth → relationOptions.smooth',
      'operations[0].localOffset → relationOptions.localOffset',
      'operations[1].axis → relationOptions.axis',
      'operations[1].pinStart → relationOptions.pinStart',
    ]));
    // Explicit relationOptions wins on conflict and unknown key is NOT hoisted.
    expect((ops[1]!.relationOptions as Record<string, unknown>).cycles).toBe(5);
    expect((ops[1]!.relationOptions as Record<string, unknown>).bogusKey).toBeUndefined();
    expect(ops[1]!.bogusKey).toBe(9);
  });

  it('hoists strictly from RELATION_PARAM_KEYS[relationType] (orbits rejects name/duration/color) and maps keyframe_animate id -> itemId', () => {
    const out = normalizeBatchOperationNames({
      operations: [
        { type: 'relation', relationType: 'orbits', sourceId: 'moon', targetId: 'earth', radius: 90, name: 'x', duration: 3, color: '#ffffff' },
        { type: 'keyframe_animate', id: 'hero', keyframes: [{ time: 0, properties: { opacity: 0 } }] },
        { type: 'add_filter', effect: 'vignette' },
        { type: 'add_filter', name: 'vignette' },
      ],
    });
    const ops = out.args.operations as Array<Record<string, unknown>>;
    expect(ops[0]!.relationOptions).toEqual({ radius: 90 });
    expect(ops[0]!.name).toBe('x');
    expect(ops[0]!.duration).toBe(3);
    expect(ops[0]!.color).toBe('#ffffff');
    expect(ops[1]!.itemId).toBe('hero');
    expect(ops[1]!.id).toBeUndefined();
    expect(ops[2]!.filterType).toBeUndefined();
    expect(ops[3]!.filterType).toBeUndefined();
  });
});
