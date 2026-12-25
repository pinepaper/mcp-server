/**
 * What a call asked for is what is drawn: the parts of a scene, the words on a shape, a colour under its other name, a link that needs
 * the page, a move or a mirror of something that already moves. Each of these answered success and drew something else.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';

type Any = Record<string, any>;
class Point { constructor(public x: number, public y: number) {} }

/** A studio small enough to read: items by id and name, and a list of what was asked of it. */
function studio(over: Any = {}) {
  const log: Array<[string, ...any[]]> = [];
  const items: Any[] = [];
  let n = 0;
  const add = (type: string, params: Any = {}) => {
    const id = `item_${++n}`;
    const shape: Any = { className: 'Path', data: { ...(params.label ? {} : { name: params.name }) }, position: { x: params.x ?? 0, y: params.y ?? 0 }, bounds: { x: 0, y: 0, width: 10, height: 10, center: { x: 5, y: 5 } }, parent: {}, bringToFront() {} };
    let item = shape;
    if (params.label) {
      const words: Any = { className: 'PointText', data: {}, content: params.label, fillColor: 'white' };
      item = { className: 'Group', data: { hasLabel: true, shapeItem: shape, labelItem: words }, position: shape.position, bounds: shape.bounds, parent: {}, bringToFront() {} };
    }
    Object.assign(item.data, { id, registryId: id });
    items.push({ itemId: id, id, type, item });
    return item;
  };
  const byRef = (ref: any) => items.find((e) => e.itemId === ref || e.item === ref || e.item.data.name === ref)?.item ?? null;
  const app: Any = {
    canvasSize: { width: 1000, height: 800 }, getCanvasSize: () => app.canvasSize, setCanvasSize: (s: Any) => { log.push(['size', s]); app.canvasSize = s; },
    create: (type: string, params: Any) => { log.push(['create', type, params]); return add(type, params); },
    itemRegistry: { getAll: () => items, get: (id: string) => items.find((e) => e.itemId === id), clear: () => { items.length = 0; }, register: (item: Any) => { Object.assign(item.data ??= {}, { id: 'item_9', registryId: 'item_9' }); return 'item_9'; } },
    getItemById: byRef, historyManager: { saveState() {}, saveStateDebounced() {} },
    animate: (item: Any, o: Any) => log.push(['animate', item.data.registryId, o]),
    addRelation: (a: any, b: any, type: string, p: Any) => { log.push(['relation', type, p]); return true; },
    modifyItem: (ref: any, c: Any) => { log.push(['modify', c]); const it = byRef(ref); if (!it) return false; if (c.strokeColor && it.data.labelItem) { it.data.labelItem.strokeColor = c.strokeColor; it.data.shapeItem.strokeColor = c.strokeColor; } if (c.x !== undefined) it.position.x = c.x; if (c.y !== undefined) it.position.y = c.y; return true; },
    setBackgroundColor: (c: string) => log.push(['page', c]), executeGenerator: async (g: string) => { log.push(['generator', g]); }, clearCanvas: () => { items.length = 0; },
    ...over,
  };
  const paper = { view: { draw() {}, update() {}, size: { width: 9, height: 9 } }, Point, Matrix: class {}, Item: Object, project: { importJSON: () => ({ data: {}, position: { x: 1, y: 1 }, bounds: { x: 0, y: 0, width: 2, height: 2 }, parent: 'active', remove() {} }), activeLayer: { children: [] } } };
  const run = async (code: string) => await inPage(code, { app, paper, window: {} });
  return { app, log, items, add, run, of: (k: string) => log.filter((l) => l[0] === k).map((l) => l.slice(1)) };
}

describe('create_scene', () => {
  const scene = { items: [{ name: 'a', itemType: 'circle', position: { x: 10, y: 20 }, properties: { radius: 5 } }, { name: 'b', itemType: 'star' }] };
  it('hands each part to the tool that makes it alone: name, speed, delay, page and drawing', async () => {
    const s = studio();
    const r = await s.run(codeGenerator.generateCreateScene({ ...scene, backgroundColor: '#112233', backgroundGenerator: 'drawSunburst', animations: [{ target: 'a', type: 'pulse', speed: 0.25, startTime: 2 }] } as never));
    expect(s.of('create').map(([t, p]) => [t, p.name])).toEqual([['circle', 'a'], ['star', 'b']]);
    expect(s.of('animate')[0]![1]).toMatchObject({ animationType: 'pulse', animationSpeed: 0.25, animationDelay: 2 });
    expect(s.of('page')).toEqual([['#112233']]); expect(s.of('generator')).toEqual([['drawSunburst']]);
    expect(r.items).toEqual([{ name: 'a', itemId: 'item_1', type: 'circle' }, { name: 'b', itemId: 'item_2', type: 'star' }]);
    expect(r.success).not.toBe(false);
  });
  it('names what it could not link, move or read', async () => {
    const s = studio();
    const r = await s.run(codeGenerator.generateCreateScene({ items: [{ name: 'a', itemType: 'circle', properties: { radius: 5, colour: 'red' } }], relations: [{ source: 'a', target: 'ghost', type: 'orbits' }], animations: [{ target: 'nobody', type: 'pulse' }] } as never));
    expect(r.success).toBe(false);
    expect(r.error).toContain('no item of this scene is named "ghost"'); expect(r.error).toContain('"nobody"');
    expect(r.error).toEndWith('The rest of the scene was made.');
    expect(r.ignoredOptions).toEqual(['items[0].properties.colour']);
    expect(s.of('relation')).toEqual([]);
  });
  it('gives a scene without a size the smallest usual page that holds it, and leaves a page that was set', async () => {
    const open = studio(); open.app.canvasSize = { unbounded: true, width: 1488, height: 900 };
    const r = await open.run(codeGenerator.generateCreateScene({ items: [{ name: 'a', itemType: 'circle', position: { x: 900, y: 100 } }] } as never));
    expect(open.of('size')).toEqual([[{ width: 1280, height: 720 }]]); expect(r.page).toMatchObject({ width: 1280, height: 720 });
    const set = studio(); await set.run(codeGenerator.generateCreateScene(scene as never)); expect(set.of('size')).toEqual([]);
  });
});

describe('a shape with words on it', () => {
  it('takes the colour run, dashes and name itself; its words keep theirs', async () => {
    const s = studio();
    await s.run(codeGenerator.generateCreateItem({ itemType: 'circle', position: { x: 0, y: 0 }, properties: { name: 'bun', label: 'Bread', color: 'linear(180deg,#ffffff,#000000)', dashArray: [4, 2], strokeColor: '#000000' } } as never));
    const g = s.items[0]!.item;
    expect(g.data.shapeItem.fillColor.gradient.stops).toHaveLength(2); expect(g.data.shapeItem.dashArray).toEqual([4, 2]);
    expect(g.fillColor).toBeUndefined(); expect(g.data.labelItem.fillColor).toBe('white'); expect(g.data.name).toBe('bun');
  });
  it('keeps the words as they are when the shape is changed later', async () => {
    const s = studio(); const g = s.add('circle', { label: 'Tea', name: 'x' });
    await s.run(codeGenerator.generateModifyItem({ itemId: 'item_1', properties: { strokeColor: '#111111' } }));
    expect(g.data.shapeItem.strokeColor).toBe('#111111'); expect(g.data.labelItem.strokeColor).toBeUndefined();
    await s.run(codeGenerator.generateModifyItem({ itemId: 'item_1', properties: { color: 'linear(180deg,#ffffff,#000000)' } }));
    expect(g.data.shapeItem.fillColor.gradient).toBeDefined(); expect(g.data.labelItem.fillColor).toBe('white');
  });
});

it('the marks of a field are in the colour given, under any of its names', async () => {
  for (const [given, want] of [[{ color: '#e11d48' }, { fill: '#e11d48', opacity: 1 }], [{ fillColor: '#2563eb', opacity: 0.3 }, { fill: '#2563eb', opacity: 0.3 }], [{ fill: '#16a34a', aExpr: 't' }, { fill: '#16a34a', aExpr: 't' }], [{}, {}]] as Any[]) {
    const s = studio();
    await s.run(codeGenerator.generateCreateItem({ itemType: 'field', position: { x: 0, y: 0 }, properties: { xExpr: 'i', yExpr: '0', ...given } } as never));
    const p = s.items[0]!.item.data.renderParams;
    expect({ fill: p.fill, opacity: p.opacity, aExpr: p.aExpr }).toEqual({ fill: undefined, opacity: undefined, aExpr: undefined, ...want });
  }
});

it('a registered item is put on the layer pictures are made from', async () => {
  const drawn: Any[] = []; const s = studio({ textItemGroup: { addChild: (i: Any) => drawn.push(i) } });
  const r = await s.run(codeGenerator.generateRegisterItem({ itemJson: ['Path', {}], itemType: 'logo' }));
  expect(r.success).toBe(true); expect(drawn).toHaveLength(1);
});

describe('a link that needs the page or where things stand', () => {
  const link = async (type: string, params: Any, prep?: (s: ReturnType<typeof studio>) => void) => {
    const s = studio(); s.add('circle', { name: 'a', x: 450, y: 460 }); s.add('circle', { name: 'b', x: 100, y: 300 }); prep?.(s);
    await s.run(codeGenerator.generateAddRelation({ sourceId: 'item_1', targetId: 'item_2', relationType: type, params } as never));
    return s.of('relation')[0]![1];
  };
  it('mirrors about the middle of the page unless told otherwise', async () => {
    expect((await link('mirrors', { axis: 'horizontal' })).center).toEqual([500, 400]);
    expect((await link('mirrors', { axis: 'horizontal', center: [1, 2] })).center).toEqual([1, 2]);
  });
  it('parallax leaves the item where it stands at 0 s, whatever the depth', async () => {
    for (const depth of [0.2, 0.5, 1, 2]) {
      const p = await link('parallax', { depth }), at = (n: number, t: number) => p.origin[n] + (t - p.origin[n]) * p.depth;
      expect(at(0, 100)).toBeCloseTo(450, 6); expect(at(1, 300)).toBeCloseTo(460, 6);
    }
    // A target with keys starts at its first key, not where the playhead has it.
    const p = await link('parallax', { depth: 0.2 }, (s) => { s.items[1]!.item.position.x = 700; s.items[1]!.item.data.keyframes = [{ time: 1, properties: { x: 900 } }, { time: 0, properties: { x: 100 } }]; });
    expect(p.origin[0] + (100 - p.origin[0]) * 0.2).toBeCloseTo(450, 6);
  });
  it('after and then wait for their delay', async () => {
    expect(await link('after', { delay: 0.5 })).toMatchObject({ offset: 0.5 }); expect(await link('then', { offset: 1, delay: 0.5 })).toMatchObject({ offset: 1.5 });
  });
});

describe('something that already moves', () => {
  it('a nudge moves the whole path', async () => {
    const s = studio(); const it = s.add('circle', { x: 100, y: 50 });
    it.data.keyframes = [{ time: 0, properties: { x: 100 } }, { time: 1, properties: { position: [300, 50] } }, { time: 2, properties: { opacity: 1 } }];
    const r = await s.run(codeGenerator.generateTransform({ action: 'nudge', itemId: 'item_1', dx: 10, dy: 5 } as never));
    expect(it.data.keyframes.map((k: Any) => k.properties)).toEqual([{ x: 110 }, { position: [310, 55] }, { opacity: 1 }]); expect(r.movedKeys).toBe(2);
  });
  it('a change its keys paint over is said, and one they do not is not', async () => {
    const s = studio(); s.add('circle').data.keyframes = [{ time: 0, properties: { x: 1, fillColor: 'red' } }];
    const change = (properties: Any) => s.run(codeGenerator.generateModifyItem({ itemId: 'item_1', properties }));
    expect((await change({ x: 5 })).keyedWarning).toMatch(/^x is keyframed.*nudge/); expect((await change({ color: 'blue' })).keyedWarning).toMatch(/^color is keyframed/); expect((await change({ y: 5 })).keyedWarning).toBeUndefined();
  });
  it('a colour at a second goes under the name the keys use', async () => {
    const s = studio({ addAnimation: (_: string, keys: Any[]) => { s.log.push(['keys', keys]); s.items[0]!.item.data.keyframes = keys; }, getInterpolatedState: () => ({}) });
    const it = s.add('circle'); it.data.keyframes = [{ time: 0, properties: { fillColor: 'red' } }, { time: 2, properties: { fillColor: 'blue' } }];
    await s.run(codeGenerator.generateModifyItem({ itemId: 'item_1', properties: { color: 'green' }, atTime: 1 } as never));
    expect(s.of('keys')[0]![0].find((k: Any) => k.time === 1).properties).toEqual({ fillColor: 'green' });
  });
  it('a mirror of a pulsing shape is made in its lines, and a pulsing picture is refused', async () => {
    const s = studio({ flipHorizontal: () => s.log.push(['flip']) }); const it = s.add('path');
    const seg = (x: number) => ({ point: new Point(x, 0), handleIn: new Point(-1, 2), handleOut: new Point(1, 0) });
    Object.assign(it, { segments: [seg(0), seg(30)], clone: () => ({ bounds: { center: { x: 15, y: 0 } } }) }); it.data.animationType = 'pulse';
    const mirror = () => s.run(codeGenerator.generateTransform({ action: 'flip', itemId: 'item_1', direction: 'horizontal' } as never));
    expect(await mirror()).toMatchObject({ success: true }); expect(it.segments.map((g: Any) => g.point.x)).toEqual([30, 0]); expect(it.segments[0].handleIn).toMatchObject({ x: 1, y: 2 }); expect(s.of('flip')).toHaveLength(0);
    it.className = 'Raster'; expect(await mirror()).toMatchObject({ success: false, error: expect.stringContaining('put it in a group') });
    it.data.animationType = 'none'; expect(await mirror()).toMatchObject({ success: true }); expect(s.of('flip')).toHaveLength(1);
  });
  it('a stacking number on one item alone is said to move nothing', async () => {
    const s = studio(); const it = s.add('circle'); it.data.zIndex = 5; it.parent = { children: [it, { data: {} }] };
    const code = codeGenerator.generateModifyItem({ itemId: 'item_1', properties: { zIndex: 5 } });
    expect((await s.run(code)).zIndexWarning).toContain('reorder'); it.parent.children[1].data.zIndex = 1; expect((await s.run(code)).zIndexWarning).toBeUndefined();
  });
});

it('a relation is changed by the names that made it', async () => {
  const changed: any[] = []; const s = studio({ modifyRelationParams: (a: string, b: string, type: string, p: Any) => { changed.push([a, b, type, p.speed]); return true; } });
  s.add('circle', { name: 'moon' }); s.add('circle', { name: 'earth' });
  await s.run(codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'relation', sourceId: 'moon', targetId: 'earth', relationType: 'orbits', update: true, relationOptions: { speed: 2 } }] } as never));
  expect(changed).toEqual([['item_1', 'item_2', 'orbits', 2]]);
});

describe('a loop that starts late', () => {
  // The studio reads the delay of a single loop only beside a keyframe; an empty one sets nothing and makes it wait.
  const late = [{ time: 0, properties: {} }];
  const moving = () => { const s = studio(); s.app.animate = (it: Any, o: Any) => { it.data.animationType = o.animationType; it.data.animationDelay = o.animationDelay; }; s.add('circle'); return s; };
  it('waits, from the tool that sets it and from a batch', async () => {
    const one = moving(); await one.run(codeGenerator.generateAnimate({ itemId: 'item_1', animationType: 'pulse', delay: 0.7 } as never)); expect(one.items[0]!.item.data.keyframes).toEqual(late);
    const batch = moving(); await batch.run(codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'animate', itemId: 'item_1', animationType: 'pulse', animationOptions: { animationDelay: 0.7 } }] } as never)); expect(batch.items[0]!.item.data.keyframes).toEqual(late);
  });
  it('keeps the keys an item has, and an item without a delay as it is', async () => {
    const s = moving(); const keys = [{ time: 1, properties: { x: 5 } }]; s.items[0]!.item.data.keyframes = keys;
    await s.run(codeGenerator.generateAnimate({ itemId: 'item_1', animationType: 'pulse', delay: 0.7 } as never)); expect(s.items[0]!.item.data.keyframes).toBe(keys);
    const now = moving(); await now.run(codeGenerator.generateAnimate({ itemId: 'item_1', animationType: 'pulse' } as never)); expect(now.items[0]!.item.data.keyframes).toBeUndefined();
    // Set again without a delay, or taken off: the empty key goes.
    now.items[0]!.item.data.keyframes = [...late]; await now.run(codeGenerator.generateAnimate({ itemId: 'item_1', animationType: 'pulse' } as never)); expect(now.items[0]!.item.data.keyframes).toBeUndefined();
  });
  it('types a text once, from its delay on, and refuses what cannot run the loop', async () => {
    const s = moving(); const it = s.items[0]!.item, type = (o: Any) => s.run(codeGenerator.generateAnimate({ itemId: 'item_1', animationType: 'typewriter', ...o } as never));
    await expect(type({})).rejects.toThrow('not a text'); await expect(s.run(codeGenerator.generateAnimate({ itemId: 'item_1', animationType: 'path' } as never))).rejects.toThrow('moves_along_path');
    it.className = 'PointText'; s.app.setLifetime = (i: Any, from: number) => { i.data.bornAt = from; };
    await type({ speed: 2, delay: 1 }); expect(it.data).toMatchObject({ typewriterOnce: true, typewriterSpeed: 32, bornAt: 1, animationDelay: 1, keyframes: late });
  });
  it('waits when a stagger or a stagger pattern gives the delay', async () => {
    const s = moving(); s.items[0]!.item.data.animationType = 'pulse'; s.add('circle').data.animationType = 'pulse';
    s.app.staggerItems = (ids: string[]) => { ids.forEach((id, i) => { s.app.itemRegistry.get(id).item.data.animationDelay = i * 0.5; }); return { ok: true, delays: [0, 0.5], applied: 2 }; };
    await s.run(codeGenerator.generateStagger({ action: 'apply', itemIds: ['item_1', 'item_2'], opts: { each: 0.5 } } as never));
    expect(s.items.map((e) => e.item.data.keyframes)).toEqual([undefined, late]);
    const p = moving(); p.items[0]!.item.data.animationType = 'pulse'; const other = p.add('circle'); Object.assign(other.data, { animationType: 'pulse', animationDelay: 2 });
    p.app.addPattern = () => { p.items[0]!.item.data.animationDelay = 0.4; return { ok: true }; };
    await p.run(codeGenerator.generatePattern({ action: 'create', id: 'row', kind: 'stagger', members: ['item_1'] } as never));
    expect(p.items.map((e) => e.item.data.keyframes)).toEqual([late, undefined]);
  });
});

it('a web page keeps a late loop, without the key that makes a film wait, and says that it starts at once', async () => {
  const s = studio(); const it = s.add('circle', { name: 'late' }); Object.assign(it.data, { animationType: 'pulse', animationDelay: 1, keyframes: [{ time: 0, properties: {} }] });
  const seen: any[] = []; s.app.exportEngine = { exportWidget: async () => { seen.push(it.data.keyframes); return { json: '{}', filename: 'a.json' }; } };
  const r = await s.run(codeGenerator.generateExportWidget({} as never));
  expect(seen).toEqual([undefined]); expect(it.data.keyframes).toHaveLength(1); expect(r.warning).toContain('the delay of late is not in it');
});
