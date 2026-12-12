/**
 * Four doors that used to report success for what they did not do:
 * - a negative size (or a zero the studio replaces with its default) is refused by name on every item door;
 * - an easing that is not one is refused naming the valid ones, GSAP aliases are normalized on every keyframe door,
 *   and moves_along_path is held to its own vocabulary;
 * - a batch reply lists what a generator drew (createdIds) without moving any $N slot;
 * - a generator's own opaque backdrop is left out over a page colour the caller chose, or inside a region;
 * - a batch create applies animationType and inline keyframes, as create_item does.
 */
import { describe, it, expect } from 'bun:test';
import {
  CreateItemInputSchema, ModifyItemInputSchema, BatchCreateInputSchema, BatchModifyInputSchema,
  AgentBatchExecuteInputSchema, AddRelationInputSchema, KeyframeEasingSchema, KeyframeSchema, KEYFRAME_EASINGS,
} from '../../types/schemas.js';
import { geometryProblems } from '../../types/geometry-check.js';
import { codeGenerator, missingEasingsJs } from '../../types/code-generator.js';
import { handleToolCall, normalizeBatchEasingAliases } from '../../tools/handlers.js';

const messages = (r: { success: boolean; error?: { issues: Array<{ message: string }> } }) =>
  r.success ? [] : (r.error?.issues ?? []).map((i) => i.message);

describe('sizes', () => {
  it('refuses a negative size on create_item, naming the key', () => {
    for (const [itemType, properties] of [
      ['circle', { radius: -40 }], ['star', { radius1: -40, radius2: 20 }], ['polygon', { radius: -4, sides: 6 }],
      ['rectangle', { width: -60, height: 40 }], ['ellipse', { width: 60, height: -40 }],
      ['circle', { radius: 30, strokeWidth: -6 }], ['text', { content: 'x', fontSize: -12 }],
    ] as const) {
      const r = CreateItemInputSchema.safeParse({ itemType, properties });
      expect(r.success).toBe(false);
      const key = Object.entries(properties).find(([, v]) => typeof v === 'number' && v < 0)![0];
      expect(messages(r as never).join(' ')).toContain(`${key} `);
    }
  });

  it('refuses a zero the studio would draw at its default size, and keeps the zeros that mean something', () => {
    expect(CreateItemInputSchema.safeParse({ itemType: 'circle', properties: { radius: 0 } }).success).toBe(false);
    expect(CreateItemInputSchema.safeParse({ itemType: 'rectangle', properties: { width: 0, height: 10 } }).success).toBe(false);
    expect(CreateItemInputSchema.safeParse({ itemType: 'text', properties: { content: 'x', fontSize: 0 } }).success).toBe(false);
    // A rectangle's radius is its corner radius; strokeWidth 0 is no stroke.
    expect(CreateItemInputSchema.safeParse({ itemType: 'rectangle', properties: { width: 10, height: 10, radius: 0 } }).success).toBe(true);
    expect(CreateItemInputSchema.safeParse({ itemType: 'circle', properties: { radius: 10, strokeWidth: 0 } }).success).toBe(true);
  });

  it('refuses negatives on modify_item, batch_create, batch_modify and the batch create / modify ops', () => {
    expect(ModifyItemInputSchema.safeParse({ itemId: 'item_1', properties: { strokeWidth: -4 } }).success).toBe(false);
    expect(BatchCreateInputSchema.safeParse({ items: [{ type: 'circle', params: { radius: -5 } }] }).success).toBe(false);
    expect(BatchCreateInputSchema.safeParse({ items: [{ type: 'circle', params: { properties: { radius: -5 } } }] }).success).toBe(false);
    expect(BatchModifyInputSchema.safeParse({ modifications: [{ itemId: 'item_1', params: { width: -1 } }] }).success).toBe(false);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'create', itemType: 'star', properties: { radius1: -30 } }] }).success).toBe(false);
    // A create op folds its top-level keys into its properties, so a top-level radius is checked too.
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'create', itemType: 'circle', radius: -3 }] }).success).toBe(false);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'modify', itemId: 'item_1', properties: { height: -2 } }] }).success).toBe(false);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'create', itemType: 'circle', properties: { radius: 20 } }] }).success).toBe(true);
  });

  it('leaves keyframe values alone: a key may collapse to 0 or flip negative', () => {
    expect(KeyframeSchema.safeParse({ time: 1, properties: { width: 0, scaleX: -1 } }).success).toBe(true);
    expect(geometryProblems({ width: 0 })).toEqual([]);
  });

  it('is refused before any code runs, through the tool', async () => {
    const reply = await handleToolCall('pinepaper_create_item', { itemType: 'circle', properties: { radius: -40 } }, { executionMode: 'code' } as never);
    expect(reply.isError).toBe(true);
    expect(JSON.stringify(reply.content)).toContain('radius -40 is negative');
  });
});

describe('easings', () => {
  it('names every valid easing when a key has one that is not', () => {
    const r = KeyframeEasingSchema.safeParse('yolo-wiggle');
    expect(r.success).toBe(false);
    const m = messages(r as never).join(' ');
    expect(m).toContain('"yolo-wiggle" is not an easing');
    for (const e of KEYFRAME_EASINGS) expect(m).toContain(e);
    expect(KeyframeEasingSchema.safeParse([0.2, 0, 0.2, 1]).success).toBe(true);
  });

  it('modify_item atTime takes a keyframe easing, GSAP aliases included', async () => {
    expect(ModifyItemInputSchema.safeParse({ itemId: 'a', atTime: 1, easing: 'yolo', properties: { opacity: 0.5 } }).success).toBe(false);
    const ok = await handleToolCall('pinepaper_modify_item', { itemId: 'a', atTime: 1, easing: 'power2.out', properties: { opacity: 0.5 } }, { executionMode: 'code' } as never);
    expect(ok.isError).toBeFalsy();
    expect(JSON.stringify(ok.content)).toContain('easeOutCubic');
  });

  it('holds moves_along_path to its own vocabulary, on add_relation and on a batch relation op', () => {
    const path = [[0, 0], [100, 100]];
    const bad = AddRelationInputSchema.safeParse({ sourceId: 'a', relationType: 'moves_along_path', params: { path, easing: 'easeOutCubic' } });
    expect(bad.success).toBe(false);
    expect(messages(bad as never).join(' ')).toContain('pingpong');
    expect(AddRelationInputSchema.safeParse({ sourceId: 'a', relationType: 'moves_along_path', params: { path, easing: 'pingpong' } }).success).toBe(true);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'relation', sourceId: 'a', relationType: 'moves_along_path', relationOptions: { path, easing: 'yolo' } }] }).success).toBe(false);
  });

  it('refuses a batch create op whose inline keyframes name no easing', () => {
    const r = AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'create', itemType: 'circle', properties: { radius: 5 }, animationType: 'keyframe', keyframes: [{ time: 0, properties: { x: 0 } }, { time: 1, properties: { x: 9 }, easing: 'yolo' }] }] });
    expect(r.success).toBe(false);
    expect(messages(r as never).join(' ')).toContain('is not an easing');
  });

  it('normalizes GSAP aliases on every keyframe door of a batch', () => {
    const ops: Array<Record<string, unknown>> = [
      { type: 'keyframe_animate', itemId: 'a', easing: 'power2.out', keyframes: [{ time: 1, properties: { x: 1 }, easing: 'back.out' }] },
      { type: 'create_many', itemType: 'circle', easing: 'none', items: [{ x: 0, y: 0, keyframes: [{ time: 1, properties: { x: 1 }, easing: 'power1.in' }], easing: 'sine.inOut' }] },
      { type: 'ring', itemType: 'circle', keyframes: [{ time: 1, properties: { scale: 2 }, easing: 'expo.out' }] },
      { type: 'patch', name: 'a', keys: { time: [0, 1], x: [0, 1], easing: ['power2.in', 'circ.out'] } },
      { type: 'create', itemType: 'circle', keyframes: [{ time: 1, properties: { x: 1 }, easing: 'power3.out' }] },
    ];
    normalizeBatchEasingAliases(ops);
    const all = JSON.stringify(ops);
    for (const alias of ['power2.out', 'back.out', '"none"', 'power1.in', 'sine.inOut', 'expo.out', 'power2.in', 'circ.out', 'power3.out']) {
      expect(all).not.toContain(alias);
    }
    expect((ops[0] as { easing: string }).easing).toBe('easeOutCubic');
    expect((ops[1] as { easing: string }).easing).toBe('linear');
  });

  it("lists the studio's own easings when it lacks a name", () => {
    const body = missingEasingsJs([{ easing: 'springPlayful' }]);
    const run = new Function('app', `return (function() {\n${body}\n return { success: true }; })();`);
    const r = run({ listAnimatableProperties: () => ({ easings: ['linear', 'easeOut'] }) }) as { success: boolean; error: string; availableEasings: string[] };
    expect(r.success).toBe(false);
    expect(r.error).toContain('It has: linear, easeOut.');
    expect(r.availableEasings).toEqual(['linear', 'easeOut']);
  });
});

/** A studio with a registry, a generator that draws `draws` items, and a page colour. */
function generatorStudio(opts: { draws?: number; page?: string; bgParam?: boolean } = {}) {
  const items = new Map<string, unknown>();
  let next = 1;
  const runs: Array<Record<string, unknown>> = [];
  const make = () => { const id = `item_${next++}`; items.set(id, { item: { data: { registryId: id } } }); return id; };
  const app: Record<string, unknown> = {
    canvasEl: { style: { backgroundColor: opts.page ?? '' } },
    itemRegistry: { getAll: () => [...items.keys()].map((id) => ({ id, item: { data: { registryId: id } } })), get: (id: string) => items.get(id) },
    generatorRegistry: { get: () => ({ category: 'geometric', params: opts.bgParam === false ? {} : { bgColor: { type: 'color', default: '#0b090a' } } }) },
    executeGenerator: async (_name: string, params: Record<string, unknown>) => { runs.push({ ...params }); for (let i = 0; i < (opts.draws ?? 2); i++) make(); },
    create: () => { const id = make(); return { data: { registryId: id }, id }; },
    getItemById: (id: string) => items.get(id),
  };
  return { app, runs, make };
}

const runGenerator = async (code: string, app: Record<string, unknown>) =>
  await (new Function('app', `return ${code.replace(/^(\s*\/\/.*\n)+/, '').trim().replace(/;\s*$/, '')}`)(app) as Promise<Record<string, unknown>>);

describe('what a generator made', () => {
  it('execute_generator returns the ids it drew', async () => {
    const { app } = generatorStudio({ draws: 3 });
    const r = await runGenerator(codeGenerator.generateExecuteGenerator({ generatorName: 'drawSunburst', params: {} } as never), app);
    expect(r.createdIds).toEqual(['item_1', 'item_2', 'item_3']);
  });

  it('a batch lists generator items in createdIds, in op order, and leaves the $N table alone', async () => {
    const { app } = generatorStudio({ draws: 2 });
    const code = codeGenerator.generateAgentBatchExecute({ operations: [
      { type: 'execute_generator', generatorName: 'drawSunburst', generatorParams: {} },
    ] } as never);
    const r = await runGenerator(code, app);
    expect(r.success).toBe(true);
    expect(r.itemIds).toEqual([]);
    expect(r.createdIds).toEqual(['item_1', 'item_2']);
  });

  it('the batch wrapper adds slot ids and generator ids to createdIds, and only slot ids to itemIds', () => {
    const code = codeGenerator.generateAgentBatchExecute({ operations: [
      { type: 'create', itemType: 'circle', position: { x: 1, y: 1 }, properties: { radius: 5 } },
      { type: 'execute_generator', generatorName: 'drawSunburst' },
    ] } as never);
    expect(code).toContain('itemIds.push(result.itemId); createdIds.push(result.itemId);');
    expect(code).toContain('Array.isArray(result.createdIds)');
    expect(code).toContain('return { success, itemIds, createdIds,');
  });
});

describe("a generator's backdrop over the caller's page", () => {
  const gen = (params: Record<string, unknown> = {}, region?: Record<string, number>) =>
    codeGenerator.generateExecuteGenerator({ generatorName: 'drawSpirograph', params, ...(region ? { region } : {}) } as never);

  it('is left out over a page colour the caller chose, and said', async () => {
    const { app, runs } = generatorStudio({ page: '#1e1b4b' });
    const r = await runGenerator(gen(), app);
    expect(runs[0].bgColor).toBe('none');
    expect(r.bgColorDefaulted).toBe('none');
  });

  it('is left out inside a region, whatever the page', async () => {
    const { app, runs } = generatorStudio({ page: '' });
    const r = await runGenerator(gen({}, { x: 10, y: 10, width: 100, height: 80 }), app);
    expect(runs[0].bgColor).toBe('none');
    expect(r.bgColorDefaulted).toBe('none');
  });

  it('is kept on an unset or white page, when the caller names one, and for a generator without one', async () => {
    for (const page of ['', 'transparent', 'rgb(255, 255, 255)']) {
      const { app, runs } = generatorStudio({ page });
      const r = await runGenerator(gen(), app);
      expect(runs[0].bgColor).toBeUndefined();
      expect(r.bgColorDefaulted).toBeUndefined();
    }
    const named = generatorStudio({ page: '#1e1b4b' });
    await runGenerator(gen({ bgColor: '#123456' }), named.app);
    expect(named.runs[0].bgColor).toBe('#123456');
    const none = generatorStudio({ page: '#1e1b4b', bgParam: false });
    await runGenerator(gen(), none.app);
    expect(none.runs[0].bgColor).toBeUndefined();
  });
});

describe('batch create applies inline animation', () => {
  it('hands animationType and keyframes to the create emitter, as create_item does', () => {
    const loop = codeGenerator.generateAgentBatchExecute({ operations: [
      { type: 'create', itemType: 'circle', position: { x: 1, y: 2 }, properties: { radius: 5 }, animationType: 'pulse' },
    ] } as never);
    expect(loop).toContain('"animationType": "pulse"');
    const keyed = codeGenerator.generateAgentBatchExecute({ operations: [
      { type: 'create', itemType: 'circle', position: { x: 1, y: 2 }, properties: { radius: 5 }, animationType: 'keyframe',
        keyframes: [{ time: 0, properties: { x: 1 } }, { time: 1, properties: { x: 9 }, easing: 'easeOut' }] },
    ] } as never);
    expect(keyed).toContain('"animationType": "keyframe"');
    expect(keyed).toContain('"easing": "easeOut"');
    const single = codeGenerator.generateCreateItem({ itemType: 'circle', position: { x: 1, y: 2 }, properties: { radius: 5 }, animationType: 'pulse' } as never);
    expect(single).toContain('"animationType": "pulse"');
  });
});
