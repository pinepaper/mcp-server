import { describe, expect, it } from 'bun:test';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { compileBatchTimelines } from '../../tools/timeline.js';
import { codeGenerator } from '../../types/code-generator.js';
import { AgentBatchExecuteInputSchema, AgentBatchOperationSchema } from '../../types/schemas.js';
import { handleToolCall } from '../../tools/handlers.js';
import { LANE_INSTRUCTIONS, LANE_TOOLS, LANE_TOOL_NAMES } from '../../tools/lane.js';

describe('1.7.8 batch media ops, filter normalization, and compact aliases', () => {
  it('supports import_image, import_svg, import_video schemas and claims $N slots in batch codegen', () => {
    const ops = [
      { type: 'import_image', url: 'data:image/png;base64,AA==', position: [640, 360], maxWidth: 1280, name: 'photo' },
      { type: 'import_svg', svgString: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', position: [100, 100], maxWidth: 120 },
      { type: 'import_video', url: 'data:video/mp4;base64,AA==', position: [640, 360], fit: 'cover', name: 'bgvid' },
      { type: 'keyframe_animate', itemId: '$0', keys: { time: [0, 1], opacity: [0, 1] } },
      { type: 'keyframe_animate', itemId: '$2', keys: { time: [0, 1], opacity: [1, 0.5] } },
    ];
    const parsed = AgentBatchExecuteInputSchema.parse({ operations: ops });
    expect(parsed.operations?.length).toBe(5);
    const js = codeGenerator.generateAgentBatchExecute(parsed);
    expect(js).toContain('__ref(0)');
    expect(js).toContain('__ref(2)');
    expect((js.match(/, true,/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('guards item.bringToFront when create returns null/undefined', () => {
    const js = codeGenerator.generateCreateItem({ itemType: 'rectangle', position: { x: 100, y: 100 }, properties: { width: 50, height: 50, color: '#fff' } });
    expect(js).toContain('if (!item)');
    expect(js).toContain('create returned empty item');
  });

  it('refuses media src on non-media create shapes with an actionable hint', async () => {
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        operations: [
          { type: 'create', itemType: 'rectangle', position: { x: 640, y: 360 }, properties: { width: 400, height: 300, src: './assets/photo.png' } },
        ],
      },
      { executionMode: 'code' },
    );
    expect(res.isError).toBe(true);
    const txt = (res.content[0] as { text: string }).text;
    expect(txt).toContain('import_image');
    expect(txt).toContain('import_svg');
    expect(txt).toContain('import_video');
  });

  it('normalizes compact aliases, create(image/svg/video), target->itemId, and flat create props', () => {
    const { args, renamed } = normalizeBatchOperationNames({
      operations: [
        { type: 'size', width: 1280, height: 720 },
        { type: 'bg', backgroundColor: '#000' },
        { type: 'add', itemType: 'circle', position: [100, 200], radius: 30, color: '#f00', name: 'c1' },
        { type: 'add', itemType: 'image', position: [640, 360], src: './assets/a.png', width: 800 },
        { type: 'add', itemType: 'svg', position: [120, 120], svgString: '<svg/>' },
        { type: 'add', itemType: 'video', position: [640, 360], src: './assets/b.mp4', fit: 'cover' },
        { type: 'kf', target: '$0', keys: { time: [0, 1], x: [100, 200] } },
        { type: 'filt', filterType: 'noise', params: { amount: 0.04 }, namePattern: 'c*' },
      ],
    });
    const ops = args.operations as Array<Record<string, unknown>>;
    expect(ops[0].type).toBe('set_canvas_size');
    expect(ops[1].type).toBe('set_background');
    expect(ops[2].type).toBe('create');
    expect((ops[2].properties as Record<string, unknown>).radius).toBe(30);
    expect(ops[3]).toMatchObject({ type: 'import_image', url: './assets/a.png', maxWidth: 800 });
    expect(ops[4]).toMatchObject({ type: 'import_svg', svgString: '<svg/>' });
    expect(ops[5]).toMatchObject({ type: 'import_video', url: './assets/b.mp4', fit: 'cover' });
    expect(ops[6]).toMatchObject({ type: 'keyframe_animate', itemId: '$0' });
    expect(ops[7].type).toBe('add_filter');
    expect(renamed.length).toBeGreaterThanOrEqual(8);
    for (const op of ops) {
      expect(AgentBatchOperationSchema.safeParse(op).success).toBe(true);
    }
  });

  it('normalizes add_filter param aliases and warns on unknown filter keys', () => {
    const js = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'add_filter', filterType: 'noise', params: { amount: 0.04 }, namePattern: 'bluff' },
        { type: 'add_filter', filterType: 'blur', params: { stdDeviation: 12 }, namePattern: 'mist' },
        { type: 'add_filter', filterType: 'vignette', params: { strength: 0.6, bogusKey: 1 } },
      ],
    });
    expect(js).toContain('{"intensity":4}');
    expect(js).toContain('{"radius":12}');
    expect(js).toContain('normalized \\"amount\\"');
    expect(js).toContain('unknown param(s) bogusKey');
  });

  it('reads a noise intensity below 1 as a share of 100 and says so, and leaves 1 and up alone', () => {
    const noise = (intensity: number) => codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'add_filter', filterType: 'noise', params: { intensity, refresh: 0 } }] });
    expect(noise(0.3)).toContain('{"intensity":30,"refresh":0}');
    expect(noise(0.3)).toContain('intensity is 0-100');
    expect(noise(24)).toContain('{"intensity":24,"refresh":0}');
    expect(noise(24)).not.toContain('intensity is 0-100');
  });

  it('inserts gradient set_background into backgroundLayer above _blendBgRect so imported media stays visible', () => {
    const js = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'set_background', backgroundColor: 'linear(180deg,#0b0d12,#1a1d24)' }],
    });
    expect(js).toContain('app.backgroundLayer.insertChild(0, __bgGradRect)');
    expect(js).toContain('__bgGradRect.insertAbove(app._blendBgRect)');
  });

  it('normalizes add_filter {filter, intensity, radius} flat aliases and refuses missing filterType instead of defaulting to blur', () => {
    const { args } = normalizeBatchOperationNames({
      operations: [{ type: 'add_filter', filter: 'vignette', intensity: 0.35, radius: 0.9 }],
    });
    const op0 = (args.operations as Array<Record<string, unknown>>)[0];
    expect(op0).toMatchObject({ type: 'add_filter', filterType: 'vignette', params: { intensity: 0.35, radius: 0.9 } });
    expect(AgentBatchOperationSchema.safeParse(op0).success).toBe(true);

    const js = codeGenerator.generateAgentBatchExecute({ operations: [op0 as never] });
    expect(js).toContain('app.filterSystem.addFilter("vignette", {"intensity":0.35,"radius":0.9})');
    expect(js).not.toContain('addFilter("blur"');

    const jsMissing = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'add_filter', params: { intensity: 0.3 } } as never],
    });
    expect(jsMissing).toContain('add_filter requires filterType');
    expect(jsMissing).not.toContain('addFilter("blur"');
  });

  it('resolves named timeline targets cleanly after import_image/svg/video without shifting $N slots or false collisions', () => {
    const ops = [
      { type: 'import_image', url: 'data:image/png;base64,AA==', name: 'hero' },
      { type: 'import_image', url: 'data:image/gif;base64,AA==', name: 'seal' },
      { type: 'create', itemType: 'text', properties: { content: 'NOCTURNE', name: 'title' } },
      { type: 'keyframe_animate', itemId: '$0', keys: { time: [0, 1], opacity: [0, 1] } },
      { type: 'timeline', tweens: [{ to: 'title', from: { opacity: 0 }, vars: { opacity: 1 }, duration: 0.6 }] },
    ];
    const compiled = compileBatchTimelines(ops);
    expect(compiled.errors).toEqual([]);
    const plan = compiled.plans.get(4);
    expect(plan?.tracks.map((t) => t.target)).toEqual(['$2']);
  });

  it('keeps MCP lane wire footprint dramatically smaller than before and covers media + new relations', () => {
    const serialized = JSON.stringify(LANE_TOOL_NAMES.map((n) => ({ name: n, ...LANE_TOOLS[n] })));
    expect(LANE_INSTRUCTIONS.length).toBeLessThanOrEqual(900);
    expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThanOrEqual(12_000);
    const desc = LANE_TOOLS.pinepaper_agent_batch_execute.description;
    for (const tok of ['import_image', 'import_svg', 'import_video', 'radial(ellipse closest-side at 50% 40%, #a, transparent)', 'water_ripple', 'ribbon_trail', 'path_wave']) {
      expect(desc).toContain(tok);
    }
  });

  it('normalizes bg.value/color, direct shape op types, dual keys/keyframes, and media properties', () => {
    const res = normalizeBatchOperationNames({
      operations: [
        { type: 'bg', value: 'linear(180deg,#000,#111)' },
        { type: 'rectangle', position: [100, 100], width: 50, height: 50 },
        { type: 'keyframe_animate', itemId: '$0', keys: { time: [0, 1], opacity: [0, 1] }, keyframes: [{ time: 0, properties: { opacity: 0 } }] },
        { type: 'import_image', url: './assets/a.png', width: 640, height: 360, properties: { name: 'photo', opacity: 0.9 } },
      ],
    });
    const ops = res.args.operations as Array<Record<string, unknown>>;
    expect(ops[0]).toEqual({ type: 'set_background', backgroundColor: 'linear(180deg,#000,#111)' });
    expect(ops[1]).toMatchObject({ type: 'create', itemType: 'rectangle', properties: { width: 50, height: 50 } });
    expect(ops[2]).toMatchObject({ type: 'keyframe_animate', itemId: '$0' });
    expect(ops[2]!.keys).toBeUndefined();
    expect(ops[2]!.keyframes).toBeDefined();
    expect(ops[3]).toMatchObject({ type: 'import_image', url: './assets/a.png', maxWidth: 640, maxHeight: 360, name: 'photo', opacity: 0.9 });
    expect(ops[3]!.properties).toBeUndefined();
  });

  it('resolves named itemId via __byName/__id while keeping item_1 and $0 unchanged', () => {
    const js = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'rectangle', position: { x: 100, y: 100 }, properties: { width: 40, height: 40, name: 'photo' } },
        { type: 'add_filter', filterType: 'vignette', itemId: 'photo', params: { intensity: 0.4, radius: 0.8 } },
        { type: 'modify', itemId: 'photo', properties: { opacity: 0.8 } },
        { type: 'modify', itemId: '$0', properties: { opacity: 0.9 } },
        { type: 'modify', itemId: 'item_1', properties: { opacity: 1 } },
      ],
    });
    expect(js).toContain('const __byName = Object.create(null);');
    expect(js).toContain('__id("photo")');
    expect(js).toContain('__ref(0)');
    expect(js).toContain('"item_1"');
    expect(js).not.toContain('__id("item_1")');
  });

  it('expands scale to scaleX/scaleY when a timeline tween mixes both forms', () => {
    const res = normalizeBatchOperationNames({
      operations: [
        { type: 'create', itemType: 'circle', position: [100, 100], properties: { radius: 20, name: 'orb' } },
        { type: 'timeline', tweens: [{ to: 'orb', from: { scale: 0.5 }, vars: { scaleX: 1.2, scaleY: 0.8 }, duration: 0.5 }] },
      ],
    });
    const ops = res.args.operations as Array<Record<string, unknown>>;
    const tw = (ops[1]!.tweens as Array<Record<string, unknown>>)[0]!;
    expect(tw.from).toEqual({ scaleX: 0.5, scaleY: 0.5 });
    expect(tw.vars).toEqual({ scaleX: 1.2, scaleY: 0.8 });
    const compiled = compileBatchTimelines(ops);
    expect(compiled.errors).toEqual([]);
  });
});
