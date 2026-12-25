/**
 * An item's name stands for the item in every tool. The studio's own lookups take ids only, so a name that was passed on as written
 * found nothing: three cards arrived at once, a trail followed nobody, a pattern left its shape and covered the page, a note hung on
 * nothing, and each call answered success.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

type Page = Record<string, unknown>;
type Reply = Record<string, unknown>;
const run = async (code: string, app: Page, window: Page = {}): Promise<Reply> => await (new Function('app', 'window', 'paper', `return eval(${JSON.stringify(code)})`)(app, window, { Color: class { alpha = 1; red = 1; green = 1; blue = 1; } }) as Promise<Reply>);

/** A page whose registry knows ids only, as the studio's does; `asked` is what reached the studio. */
const page = (names: string[], over: Page = {}) => {
  const items = names.map((name, i) => ({ name, className: 'Path', bounds: { x: i * 100, y: 0, width: 300, height: 200 + i * 200, center: {} }, data: { id: `item_${i + 1}` } as Page }));
  const entries = items.map((item) => ({ itemId: String(item.data.id), item }));
  const asked: Record<string, unknown[]> = {};
  const note = (fn: string, answer: unknown = { ok: true }) => (...a: unknown[]) => { (asked[fn] ??= []).push(a); return answer; };
  const app: Page = {
    itemRegistry: { get: (id: string) => entries.find((e) => e.itemId === id), getAll: () => entries, getItem: (id: string) => entries.find((e) => e.itemId === id)?.item },
    getItemById: (ref: string) => items.find((i) => i.data.id === ref || i.name === ref) ?? null,
    getCanvasSize: () => ({ width: 600, height: 400 }), historyManager: { saveState() {} },
    staggerItems: note('staggerItems', { ok: true, applied: 2, delays: [0, 1], span: 1 }), recordFlipState: note('recordFlipState', { snapshots: [] }),
    addComment: note('addComment'), animateItems: note('animateItems', {}), animateToBeat: note('animateToBeat'), planBook: note('planBook', { ok: true, pages: 1 }),
    executeGenerator: note('executeGenerator'), setEmitter: note('setEmitter', { ok: true, spec: {} }), create: (...a: unknown[]) => { (asked.create ??= []).push(a); return { data: { registryId: 'item_9' } }; },
    addPattern: note('addPattern'), interactionSystem: { executeAction: note('executeAction'), addContinuousBehavior: note('addContinuousBehavior', 'b1') },
    getItemProvenance: note('getItemProvenance'), getDependents: note('getDependents', { ok: true, dependents: [] }),
    relationRegistry: { exportForSave: () => [{ fromId: 'item_2', toId: 'item_1', relation: 'follows' }, { fromId: 'item_1', toId: 'item_2', relation: 'orbits' }] },
    ...over,
  };
  return { app, asked, items };
};
const g = codeGenerator as unknown as Record<string, (input: unknown) => string>;

describe('a name reaches the studio as the id of its item', () => {
  const cases: Array<[string, Page, string, (args: unknown[]) => unknown, unknown]> = [
    ['generateStagger', { action: 'apply', itemIds: ['one', 'two'] }, 'staggerItems', (a) => a[0], ['item_1', 'item_2']],
    ['generateFlip', { action: 'record', itemIds: ['two'] }, 'recordFlipState', (a) => a[0], ['item_2']],
    ['generateComment', { action: 'add', text: 'x', itemId: 'two' }, 'addComment', (a) => (a[0] as Page).itemId, 'item_2'],
    ['generateMotion', { action: 'apply', motion: 'bounce', itemIds: ['two'] }, 'animateItems', (a) => a[0], ['item_2']],
    ['generateMotion', { action: 'apply', motion: 'bounce', itemId: 'two' }, 'animateItems', (a) => a[0], 'item_2'],
    ['generateAudioBeats', { action: 'animate_to_beat', itemId: 'two', beats: [1] }, 'animateToBeat', (a) => [a[0], (a[1] as Page).mode], ['item_2', 'merge']],
    ['generateExecuteGenerator', { generatorName: 'drawGrid', region: { shape: { itemId: 'two' } } }, 'executeGenerator', (a) => a[2], { region: { shape: { itemId: 'item_2' } } }],
    ['generateEmitter', { action: 'create', spec: { target: 'two', rate: 9 } }, 'create', (a) => (a[1] as Page).target, 'item_2'],
    ['generateEmitter', { action: 'set', itemId: 'one', spec: { target: 'two' } }, 'setEmitter', (a) => [a[0], (a[1] as Page).target], ['item_1', 'item_2']],
    ['generateInteraction', { action: 'trigger_action', actionType: 'hide', params: { items: ['two'] } }, 'executeAction', (a) => (a[1] as Page).items, ['item_2']],
    ['generateInteraction', { action: 'add_behavior', itemId: 'one', behaviorType: 'orbit', params: { target: 'two' } }, 'addContinuousBehavior', (a) => (a[2] as Page).target, 'item_2'],
    ['generateProvenance', { action: 'get', itemId: 'two' }, 'getItemProvenance', (a) => a[0], 'item_2'],
    ['generateProvenance', { action: 'dependents', itemId: 'one' }, 'getDependents', (a) => a[0], 'item_1'],
  ];
  for (const [fn, input, method, of, want] of cases) it(`${fn.slice(8)}: ${method}(${JSON.stringify(input)})`, async () => {
    const { app, asked } = page(['one', 'two']);
    expect((await run(g[fn]!.call(codeGenerator, input), app)).success).toBe(true);
    expect(of(asked[method]![0] as unknown[])).toEqual(want as never);
  });
  for (const [fn, input, method] of cases.filter((c) => c[0] !== 'generateFlip')) it(`${fn.slice(8)} refuses a name nobody has (${JSON.stringify(input)})`, async () => {
    const { app, asked } = page(['somebody else', 'and another']);
    const r = await run(g[fn]!.call(codeGenerator, input), app);
    expect(r.success).not.toBe(true); expect(String(r.error)).toMatch(/no item|names no item|Item not found/);
    expect(asked[method]).toBeUndefined();
  });
});

describe('what was not found is said beside what was done', () => {
  it('in a stagger, a motion, a group and a pattern, with the nearest name there is', async () => {
    const { app, asked } = page(['title', 'two', 'dot', 'dot']);
    expect(await run(g.generateStagger!.call(codeGenerator, { action: 'apply', itemIds: ['titel', 'two', 'dot'] }), app)).toMatchObject({ success: true, requested: 3, notFound: ['no item is called "titel" (did you mean "title"?)', '"dot" is the name of 2 items; use an id'] });
    expect(await run(g.generateMotion!.call(codeGenerator, { action: 'apply', motion: 'bounce', itemIds: ['two', 'xy'] }), app)).toMatchObject({ success: true, notFound: ['no item is called "xy"'] });
    expect(await run(g.generatePattern!.call(codeGenerator, { action: 'create', id: 'r', kind: 'ring', members: ['two', 'nobody', 'd*'], params: {} }), app)).toMatchObject({ success: true, notFound: ['nobody'] });
    // Around the middle of this page, not of a 1920x1080 one.
    expect((asked.addPattern![0] as Array<{ params: Page }>)[0]!.params.center).toEqual([300, 200]);
    const grouped = await run(g.generateGroup!.call(codeGenerator, { action: 'group', itemIds: ['two', 'nobody'] }), { ...app, groupManager: { createGroup: () => ({ data: { groupId: 'g', groupName: 'g' } }), addItemsToGroup() {} } });
    expect(grouped).toMatchObject({ success: true, itemCount: 1, notFound: ['nobody'] });
  });
});

describe('what hangs on an item', () => {
  it('counts what is tied to it by a relation', async () => {
    const { app } = page(['one', 'two']);
    expect(await run(g.generateProvenance!.call(codeGenerator, { action: 'dependents', itemId: 'one' }), app)).toMatchObject({ success: true, itemId: 'item_1', linkedBy: [{ id: 'item_2', relation: 'follows' }], safeToDelete: false });
  });
});

describe('a book planned from pictures on the page', () => {
  it('reads their sizes, and fails when there is nothing to lay out', async () => {
    const { app, asked } = page(['p1', 'p2']);
    expect(await run(g.generateStory!.call(codeGenerator, { action: 'plan_book', images: ['p1', { width: 5, height: 4 }, 'p9'] }), app)).toMatchObject({ success: true, images: ['item_1', null], notFound: [expect.stringContaining('p9')] });
    expect((asked.planBook![0] as unknown[][])[0]).toEqual([{ id: 'item_1', width: 300, height: 200 }, { width: 5, height: 4 }]);
    expect(await run(g.generateStory!.call(codeGenerator, { action: 'plan_book', images: ['p9'] }), app)).toMatchObject({ success: false, error: expect.stringContaining('no images to lay out') });
  });
});

describe('a scene check', () => {
  const checker = (diagnostics: unknown[]) => { const seen: unknown[] = []; return { seen, app: { ...page(['moon', 'sun']).app, sceneValidator: { validateOps: (ops: unknown) => { seen.push(ops); return { ok: false, diagnostics }; }, validateScene: () => ({ ok: false, diagnostics }) } } }; };
  it('finds items by name, and leaves alone what its own list creates', async () => {
    const { app, seen } = checker([]);
    const r = await run(g.generateValidateScene!.call(codeGenerator, { ops: [{ kind: 'addRelation', from: 'moon', to: 'sun', relation: 'orbits' }, { kind: 'create', itemType: 'heart', name: 'moon2' }, { kind: 'addRelation', from: 'moon2', to: 'sun', relation: 'follows' }] }), app);
    expect(r).toMatchObject({ success: true, ok: true, diagnosticCount: 0 });
    expect(seen[0]).toMatchObject([{ from: 'item_1', to: 'item_2' }, { kind: 'create', type: 'heart', id: 'moon2' }, { from: 'moon2', to: 'item_2' }]);
  });
  it('does not repeat a complaint the tools disprove, and makes the one they would', async () => {
    const { app } = checker([{ code: 'UNKNOWN_ITEM_TYPE', severity: 'error', context: { value: 'heart' } }, { code: 'UNKNOWN_PROPERTY', severity: 'warning', context: { property: 'cornerRadius' } }, { code: 'UNKNOWN_ITEM_TYPE', severity: 'error', context: { value: 'hart' } }]);
    const r = await run(g.generateValidateScene!.call(codeGenerator, { ops: [{ kind: 'addRelation', from: 'moon', to: 'sun', relation: 'effect_glow' }] }), app);
    expect((r.diagnostics as Array<{ code: string; message?: string; context: { value: string } }>).map((d) => d.context.value)).toEqual(['hart', 'effect_glow']);
    expect(JSON.stringify(r.diagnostics)).toContain('pinepaper_apply_effect');
  });
});
