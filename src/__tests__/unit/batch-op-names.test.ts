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

  it('hoists add_filter filterType from params.type / op.name / op.filter, folds top-level params, and refuses missing filterType instead of blurring silently', async () => {
    const r = norm([
      { type: 'add_filter', params: { type: 'bloom', intensity: 0.22, radius: 12 } },
      { type: 'add_filter', name: 'vignette', strength: 0.35 },
      { type: 'add_filter', filter: 'glow', radius: 10 },
    ]);
    const [a, b, c] = ops(r);
    expect(a.filterType).toBe('bloom');
    expect(a.params).toEqual({ amount: 0.22, radius: 12 });
    expect(b.filterType).toBe('vignette');
    expect(b.params).toEqual({ amount: 0.35 });
    expect(c.filterType).toBe('glow');
    expect(c.params).toEqual({ radius: 10 });
    expect(batchOpIgnoredPaths(r.args)).toEqual([]);

    const { PinePaperCodeGenerator } = await import('../../types/code-generator.js');
    const gen = new PinePaperCodeGenerator();
    const missingCode = gen.generateAgentBatchExecute({
      operations: [{ type: 'add_filter', params: { amount: 0.2 } } as never],
    });
    expect(missingCode).not.toContain(`addFilter("blur"`);
    expect(missingCode).toContain('add_filter requires filterType');
  });

  it('normalizes import_image / import_video filePath/file/source aliases to url and object mask to shape string', () => {
    const r = norm([
      { type: 'import_video', filePath: 'assets/clip.mp4', fit: 'cover' },
      { type: 'import_image', file: 'assets/card.png', mask: { shape: 'rounded', radius: 32 } },
      { type: 'import_svg', source: 'assets/mark.svg' },
    ]);
    const [vid, img, svg] = ops(r);
    expect(vid.url).toBe('assets/clip.mp4');
    expect(vid.filePath).toBeUndefined();
    expect(img.url).toBe('assets/card.png');
    expect(img.mask).toBe('rounded');
    expect(svg.url).toBe('assets/mark.svg');
    expect(r.renamed).toContain('operations[0].filePath → url');
    expect(r.renamed).toContain('operations[1].file → url');
    expect(r.renamed).toContain('operations[1].mask{shape} → "rounded"');
    expect(r.renamed).toContain('operations[2].source → url');
    expect(batchOpIgnoredPaths(r.args)).toEqual([]);
  });

  it('flattens media properties, normalizes roundedRect mask aliases, and normalizes speed_ramp segment aliases', () => {
    const r = norm([
      { type: 'import_image', url: 'https://example.com/a.png', width: 640, height: 640, mask: 'roundedRect', properties: { name: 'heroImg', opacity: 0.9 } },
      { type: 'import_svg', url: 'https://example.com/b.svg', properties: { name: 'mark', scale: 0.3 } },
      { type: 'media', action: 'speed_ramp', itemId: '$0', segments: [{ start: 0, end: 1.5, rate: 2 }, { seconds: 2, playbackRate: 0.5 }] },
    ]);
    const [img, svg, ramp] = ops(r);
    expect(img.maxWidth).toBe(640);
    expect(img.maxHeight).toBe(640);
    expect(img.mask).toBe('rounded');
    expect(img.name).toBe('heroImg');
    expect(img.opacity).toBe(0.9);
    expect(img.properties).toBeUndefined();
    expect(svg.name).toBe('mark');
    expect(svg.scale).toBe(0.3);
    expect(ramp.id).toBe('$0');
    expect(ramp.segments).toEqual([{ duration: 1.5, speed: 2 }, { duration: 2, speed: 0.5 }]);
    expect(batchOpIgnoredPaths(r.args)).toEqual([]);
  });

  it('normalizes speed_ramp keyframes/points, flat keyframe_animate properties, import_svg markup aliases, and valid empty import_svg codegen', async () => {
    const r = norm([
      { type: 'import_svg', svg: '<svg viewBox="0 0 10 10"></svg>', position: [100, 100], maxWidth: 80 },
      { type: 'import_svg', content: '<svg></svg>', position: [200, 200] },
      { type: 'media', action: 'speed_ramp', itemId: '$0', keyframes: [{ time: 0, speed: 1.6 }, { time: 2, speed: 0.5 }] },
      { type: 'media', action: 'speed_ramp', itemId: '$0', points: [{ time: 0, value: 0 }, { time: 2, value: 3 }] },
      { type: 'keyframe_animate', itemId: '$0', keyframes: [{ time: 0, opacity: 0, scale: 0.9 }, { time: 1, opacity: 1, scale: 1.15 }] },
    ]);
    const [s1, s2, rampKfs, rampPts, kfAnim] = ops(r);
    expect(s1.svgString).toBe('<svg viewBox="0 0 10 10"></svg>');
    expect(s2.svgString).toBe('<svg></svg>');
    expect(rampKfs.action).toBe('speed_ramp');
    expect(rampKfs.segments).toEqual([{ duration: 2, speed: 1.6 }, { duration: 1, speed: 0.5 }]);
    expect(rampKfs.keyframes).toBeUndefined();
    expect(rampPts.action).toBe('set_time_remap');
    expect(rampPts.remapTrack).toEqual([{ time: 0, value: 0 }, { time: 2, value: 3 }]);
    expect(kfAnim.keyframes).toEqual([
      { time: 0, properties: { opacity: 0, scale: 0.9 } },
      { time: 1, properties: { opacity: 1, scale: 1.15 } },
    ]);
    expect(batchOpIgnoredPaths(r.args)).toEqual([]);

    const { PinePaperCodeGenerator } = await import('../../types/code-generator.js');
    const gen = new PinePaperCodeGenerator();
    const emptySvgBatch = gen.generateAgentBatchExecute({
      operations: [{ type: 'import_svg', position: [100, 100] } as never],
    });
    expect(() => new Function(emptySvgBatch)).not.toThrow();
  });
});
