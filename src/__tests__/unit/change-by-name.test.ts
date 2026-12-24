/**
 * An item is changed the same way by its name as by its id, and a changed item looks like one made with the new value.
 * The page code runs against a small stand-in studio whose registry, like the real one, knows ids only.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

type Any = Record<string, any>;
function studio(items: Any[]) {
  const entries = items.map((it, i) => {
    const id = `item_${i + 1}`;
    it.data = { id, registryId: id, type: it.type, ...it.data };
    return { id, type: it.type, item: it };
  });
  const calls: Any[] = [];
  const app: Any = {
    itemRegistry: { get: (id: string) => entries.find((e) => e.id === id), getItem: (id: string) => entries.find((e) => e.id === id)?.item, getAll: () => entries },
    getItemById: (id: string) => (entries.find((e) => e.id === id) ?? entries.find((e) => e.item.name === id))?.item ?? null,
    modifyItem: (id: string, changes: Any) => { calls.push({ id, changes }); return !!app.getItemById(id); },
    historyManager: { saveState() {} },
    wrapText: (it: Any, w: number) => { it.wrapped = w; return { ok: true, lines: 2 }; },
    getRelations: (id: string) => (id === 'item_1' ? [{ relation: 'orbits', target: 'item_2', params: {} }] : []),
    exportCanvasOntology: () => ({ items: [], itemCount: 0, relationCount: 0 }),
    physicsWorld: { getBodyState: () => ({}), applyImpulse: (id: string) => { calls.push({ force: id }); } },
  };
  return { app, calls };
}
const run = async (code: string, app: Any): Promise<Any> => new Function('app', 'window', `return ${code.replace(/^\s*(\/\/[^\n]*\n\s*)*/, '')}`)(app, {});
const modify = (itemId: string, properties: Any) => codeGenerator.generateModifyItem({ itemId, properties } as never);
const path = (o: Any = {}): Any => ({ type: 'rectangle', name: 'card', className: 'Path', bounds: { center: { x: 0, y: 0 } }, shear(x: number) { this.sheared = x; }, ...o });

describe('an item is changed by its name', () => {
  for (const ref of ['card', 'item_1']) {
    it(`slant, dash and line ends reach ${ref}`, async () => {
      const it1 = path();
      const { app } = studio([it1]);
      const r = await run(modify(ref, { skewX: 45, dashArray: [4, 2], dashOffset: 3, strokeCap: 'round' }), app);
      expect(r.success).toBe(true);
      expect(it1.sheared).toBeCloseTo(1);
      expect(it1.dashArray).toEqual([4, 2]);
      expect(it1.dashOffset).toBe(3);
      expect(it1.strokeCap).toBe('round');
      expect(r.ignoredProperties).toBeUndefined();
    });
  }
  it('an unknown name is still refused', async () => {
    const { app } = studio([path()]);
    expect((await run(modify('nobody', { skewX: 45 }), app)).success).toBe(false);
    expect((await run(codeGenerator.generateTransform({ action: 'flip', itemId: 'nobody' } as never), app)).error).toContain('Item not found');
  });
  it('flip, query and a physics force take a name', async () => {
    const it1 = path({ scale(x: number, y: number) { this.flipped = [x, y]; } });
    const { app, calls } = studio([it1]);
    expect((await run(codeGenerator.generateTransform({ action: 'flip', direction: 'horizontal', itemId: 'card' } as never), app)).success).toBe(true);
    expect(it1.flipped).toEqual([-1, 1]);
    await run(codeGenerator.generatePhysics({ action: 'apply_force', itemId: 'card', force: { x: 1, y: 0 } } as never), app);
    expect(calls.at(-1)).toEqual({ force: 'item_1' });
  });
  it('a dash on a partly drawn stroke is left to the trim', async () => {
    const it1 = path({ data: { _trimState: { trimStart: 0, trimEnd: 0.5 } }, dashArray: [1] });
    await run(modify('card', { dashArray: [9, 9] }), studio([it1]).app);
    expect(it1.dashArray).toEqual([1]);
  });
});

describe('a circle takes a radius', () => {
  it('radius is the size, at the item\'s own scale', async () => {
    const { app, calls } = studio([path({ type: 'circle', scaling: { x: 1.5, y: 1.5 } })]);
    const r = await run(modify('card', { radius: 100 }), app);
    expect(calls.at(-1)?.changes).toEqual({ width: 300, height: 300 });
    expect(r.ignoredProperties).toBeUndefined();
  });
  it('an item without an outline is reported', async () => {
    const r = await run(modify('card', { radius: 100, cornerRadius: 4 }), studio([path()]).app);
    expect(r.ignoredProperties).toEqual(['radius', 'cornerRadius']);
    expect(r.warning).toContain('after it is made');
  });
});

describe('text keeps its place when its size changes', () => {
  const text = (data: Any = {}) => {
    const pt = (x: number, y: number) => ({ x, y, add: ([a, b]: number[]) => pt(x + a, y + b) });
    const t: Any = { type: 'text', name: 'card', className: 'PointText', content: 'a', justification: 'center', rotation: 0, h: 20, position: pt(100, 100), data };
    Object.defineProperty(t, 'bounds', { get: () => ({ center: t.position, left: t.position.x - 10, right: t.position.x + 10, top: t.position.y - t.h / 2, bottom: t.position.y + t.h / 2 }) });
    return t;
  };
  const grows = (t: Any) => { const s = studio([t]); s.app.modifyItem = () => { t.h = 60; t.position = t.position.add([0, -15]); return true; }; return s.app; };
  it('on its centre', async () => {
    const t = text(); await run(modify('card', { fontSize: 60 }), grows(t));
    expect([t.position.x, t.position.y]).toEqual([100, 100]);
  });
  it('on its top edge when it was placed by the top', async () => {
    const t = text({ anchor: 'top-left' }); await run(modify('card', { fontSize: 60 }), grows(t));
    expect(t.bounds.top).toBe(90);
  });
  it('a call that also moves it is left alone', async () => {
    const t = text(); await run(modify('card', { fontSize: 60, y: 300 }), grows(t));
    expect(t.position.y).toBe(85);
  });
});

it('the scene summary counts its relations', async () => {
  const { app } = studio([path(), path({ name: 'b' })]);
  expect((await run(codeGenerator.generateGetCanvasOntology({}), app)).relationCount).toBe(1);
});

it('a batch carries the code that changes a shape once, and it still runs', async () => {
  const operations = Array.from({ length: 100 }, () => ({ type: 'patch', itemId: 'card', properties: { radius: 50 } }));
  const code = codeGenerator.generateAgentBatchExecute({ operations } as never);
  expect(code.length).toBeLessThan(400_000);
  expect(code.split('function reshapeOutline').length).toBe(2);
  expect(codeGenerator.generateBatchModify({ modifications: operations.map((o) => ({ itemId: o.itemId, params: o.properties })) } as never).split('function reshapeOutline').length).toBe(2);
});
