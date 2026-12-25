/**
 * After an item was keyed, painted, styled, bent, masked, cut in pieces or used for letters, a call by its name or its id reaches what
 * is on the page. Each of these answered success and changed something else, or nothing.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { KEPT_CAPTURE_JS } from '../../tools/kept.js';
import { HANDWRITING_LETTERS_JS } from '../../tools/handwriting.js';
import { ORIGINAL_JS } from '../../tools/masked-keys.js';
import { MARK_ITEMS_BEFORE_RUN, REMOVE_ITEMS_CREATED_SINCE_MARK } from '../../tools/handlers.js';
import { inPage } from '../helpers/in-page.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
class Point { x: number; y: number; constructor(x: number, y: number) { this.x = x; this.y = y; } clone() { return new Point(this.x, this.y); } }
class Matrix { v: number[]; constructor(...v: number[]) { this.v = v.length ? v : [1, 0, 0, 1, 0, 0]; } clone() { return new Matrix(...this.v); } }
const at = (p: Any) => (Array.isArray(p) ? new Point(p[0], p[1]) : new Point(p.x, p.y));

/** An item as the drawing library keeps one: its size on its points, the rest in a matrix of its own once `applyMatrix` is off. */
class Item {
  data: Any = {}; name?: string; parent: Any = null; visible = true; opacity = 1; rotation = 0; size: Point; children?: Any[]; clipped = false; matrix = new Matrix();
  fillColor: Any = null; strokeColor: Any = null; shadowColor: Any = null; shadowBlur = 0; content?: string; fontSize?: number;
  #at: Point; #scale = new Point(1, 1); #folds = true;
  constructor(public className: string, x: number, y: number, w: number, h: number) { this.#at = new Point(x, y); this.size = new Point(w, h); if (className === 'PointText' || className === 'Raster') this.#folds = false; }
  get position() { return this.#at.clone(); } set position(p: Any) { this.#at = at(p); }
  get scaling() { return this.#scale.clone(); }
  set scaling(s: Any) { s = typeof s === 'number' ? new Point(s, s) : at(s); if (this.#folds) { this.size.x *= s.x; this.size.y *= s.y; } else this.#scale = s; }
  get applyMatrix() { return this.#folds; } set applyMatrix(on: boolean) { if (on && !this.#folds) { this.size.x *= this.#scale.x; this.size.y *= this.#scale.y; this.#scale = new Point(1, 1); } this.#folds = on; }
  get bounds() { const w = this.size.x * this.#scale.x, h = this.size.y * this.#scale.y, c = this.#at; return { width: w, height: h, x: c.x - w / 2, y: c.y - h / 2, center: c.clone(), clone() { return { ...this }; } }; }
  scale(x: number, y = x) { const s = this.#scale; this.scaling = this.#folds ? [x, y] : [s.x * x, s.y * y]; }
  rotate(by: number) { this.rotation += by; }
  remove() { if (this.parent?.children) this.parent.children = this.parent.children.filter((c: Any) => c !== this); this.parent = null; }
  get index() { return this.parent?.children ? this.parent.children.indexOf(this) : 0; }
}

/** The studio, as far as these calls go: names, the doors that change an item, and the player that draws a keyed one. */
const studio = (over: Any = {}) => {
  const entries = new Map<string, Any>(), page: Any = { children: [] };
  let next = 1;
  const app: Any = {
    entries, page, keyframeItems: new Set(), animatedItems: new Set(), playbackTime: 0, saved: 0,
    historyManager: { saveState() { app.saved++; } }, textItemGroup: page,
    itemRegistry: {
      get: (id: string) => entries.get(id) ?? null, getAll: () => [...entries.values()],
      register: (it: Any, type: string, properties: Any = {}) => { const id = `item_${next++}`; it.data = { ...it.data, id, registryId: id, type }; entries.set(id, { itemId: id, item: it, type, properties }); return id; },
      repointEntry: (id: string, it: Any) => { const e = entries.get(id); if (!e) return false; if (it.data.id !== id) entries.delete(it.data.id); e.item = it; it.data.id = id; return true; },
      unregister: (id: string) => entries.delete(id),
    },
    add(it: Any, more: Any = {}) { const { data, ...rest } = more; Object.assign(it, rest); it.data = { ...it.data, ...data }; if (more.name) it.data.name = more.name; it.parent = page; page.children.push(it); app.itemRegistry.register(it, it.className.toLowerCase()); return it; },
    getItemById: (ref: string) => entries.get(ref)?.item ?? [...entries.values()].map((e) => e.item).find((i) => i.name === ref) ?? null,
    modifyItem(ref: Any, c: Any) {
      const it = typeof ref === 'string' ? app.getItemById(ref) : ref; if (!it) return false;
      if (c.x !== undefined || c.y !== undefined) it.position = [c.x ?? it.position.x, c.y ?? it.position.y];
      if (c.opacity !== undefined) it.opacity = c.opacity;
      if (c.rotation !== undefined) { it.applyMatrix = false; it.rotation = c.rotation; }
      if (c.scale !== undefined) it.scaling = c.scale;
      if (c.width !== undefined || c.height !== undefined) it.scale(c.width === undefined ? 1 : c.width / it.bounds.width, c.height === undefined ? 1 : c.height / it.bounds.height);
      if (c.color !== undefined) it.fillColor = c.color;
      if (c.content !== undefined && it.className === 'PointText') it.content = c.content;
      return true;
    },
    _prepareKeyframeTransformState(it: Any, keys: Any[]) {
      const has = (...p: string[]) => keys.some((k) => p.some((q) => k.properties[q] !== undefined));
      if (!it.data.originalKeyframeState) it.data.originalKeyframeState = { position: it.position, scaling: it.scaling, rotation: it.rotation, opacity: it.opacity, visible: it.visible, bounds: it.bounds, paint: { fillColor: it.fillColor }, applyMatrix: it.applyMatrix, ...(it.clipped ? { contentCenter: { x: 0, y: 0 }, restMatrix: it.matrix.v } : {}) };
      if (has('scale', 'scaleX', 'scaleY', 'width', 'height', 'rotation')) it.applyMatrix = false;
    },
    addAnimation(ref: Any, keys: Any[]) { const it = typeof ref === 'string' ? app.getItemById(ref) : ref; it.data.keyframes = keys; it.data.animationType = 'keyframe'; app._prepareKeyframeTransformState(it, keys); app.keyframeItems.add(it); return {}; },
    /** One frame: what the keys say (linear, two keys), and for the rest what the record says. */
    _applyItemKeyframesAt(it: Any, t: number) {
      const k = it.data.keyframes, r = it.data.originalKeyframeState, u = Math.max(0, Math.min(1, t / k[1].time)), v = (p: string) => (k[0].properties[p] === undefined ? undefined : k[0].properties[p] + (k[1].properties[p] - k[0].properties[p]) * u);
      it.opacity = v('opacity') ?? r.opacity ?? 1;
      if (v('x') !== undefined || v('y') !== undefined) it.position = it.className === 'Group' ? [v('x') ?? r.position.x, v('y') ?? r.position.y] : [v('x') ?? it.position.x, v('y') ?? it.position.y];
      if (v('rotation') !== undefined) it.rotation = v('rotation');
      const s = v('scale'); if (s !== undefined) it.scaling = it.className === 'Group' || it.className === 'Raster' ? [r.scaling.x * s, r.scaling.y * s] : [s, s];
    },
    frame(t: number) { app.playbackTime = t; app.keyframeItems.forEach((it: Any) => app._applyItemKeyframesAt(it, t)); },
    _applyChangesToItem: (it: Any, c: Any) => app.modifyItem(it, c),
    setAbsoluteRotation: (it: Any, deg: number) => { it.rotation = deg; },
    rebindItemReferences() {}, relationRegistry: { rebuildActiveRelations() {} },
    ...over,
  };
  const g = codeGenerator as Any;
  const run = (code: string, more: Any = {}) => inPage(code, { app, window: {}, paper: { Point, Matrix }, ...more });
  return Object.assign(app, { run, modify: (itemId: string, properties: Any) => run(g.generateModifyItem({ itemId, properties })), key: (itemId: string, a: Any, b: Any, time = 2) => app.addAnimation(itemId, [{ time: 0, properties: a }, { time, properties: b }]) });
};

describe('a change made after the keys', () => {
  const shows = (app: Any, it: Any, t: number) => { app.frame(t); return { x: it.position.x, y: it.position.y, opacity: it.opacity, w: Math.round(it.bounds.width), h: Math.round(it.bounds.height) }; };
  it('moves a group on the axis its keys leave out, and keeps the movement', () => {
    const app = studio(), title = app.add(new Item('Group', 300, 200, 100, 40), { name: 'title' });
    app.key('title', { x: 300 }, { x: 900 }); app.frame(1);
    const r = app.modify('title', { y: 600 });
    expect(r).toMatchObject({ success: true }); expect(r.keyedWarning).toBeUndefined();
    expect(title.position).toMatchObject({ x: 600, y: 600 });
    expect([0, 1, 2].map((t) => shows(app, title, t))).toMatchObject([{ x: 300, y: 600 }, { x: 600, y: 600 }, { x: 900, y: 600 }]);
  });
  it('a new opacity stays, on every kind of item and beside every kind of key', () => {
    for (const kind of ['Path', 'PointText', 'Group', 'Raster']) for (const [a, b] of [[{ x: 1 }, { x: 5 }], [{ scale: .2 }, { scale: 1 }], [{ rotation: 0 }, { rotation: 90 }]] as const) {
      const app = studio(), it = app.add(new Item(kind, 10, 10, 100, 100), { name: 'a' });
      app.key('a', a, b); app.frame(1); app.modify('a', { opacity: .3 });
      expect([0, 1, 2].map((t) => shows(app, it, t).opacity)).toEqual([.3, .3, .3]);
    }
  });
  it('a size is measured on the whole item, not on the moment that is shown', () => {
    for (const kind of ['Path', 'Group', 'Raster']) {
      const app = studio(), it = app.add(new Item(kind, 10, 10, 200, 100), { name: 'card' });
      app.key('card', { scale: .1 }, { scale: 1 }); app.frame(0);
      expect(app.modify('card', { height: 150, width: 300 }).keyedWarning).toBeUndefined();
      expect([shows(app, it, 0), shows(app, it, 2)]).toMatchObject([{ w: 30, h: 15 }, { w: 300, h: 150 }]);
      const big = app.add(new Item(kind, 10, 10, 200, 100), { name: 'big' });
      app.key('big', { scale: .1 }, { scale: 1 }); app.frame(0);
      expect(app.modify('big', { scale: 2 }).keyedWarning).toBeUndefined();
      expect(shows(app, big, 2)).toMatchObject({ w: 400, h: 200 });
    }
  });
  it('what its keys do set on every frame is still said, and a text says so of its size', () => {
    const app = studio(); app.add(new Item('PointText', 1, 1, 100, 20), { name: 't' }); app.add(new Item('Path', 1, 1, 100, 20), { name: 'p' });
    app.key('t', { scale: 0 }, { scale: 1 }); app.key('p', { width: 10 }, { width: 90 });
    expect(app.modify('t', { width: 300 }).keyedWarning).toMatch(/^width is keyframed/);
    expect(app.modify('p', { width: 300, scale: 2, opacity: .5 }).keyedWarning).toMatch(/^width, scale are keyframed/);
  });
  it('the keys, the way the item is kept and its place among the moving ones stay as they were, also when the change fails', () => {
    const app = studio(), it = app.add(new Item('Path', 1, 1, 100, 20), { name: 'p' });
    app.key('p', { scale: 0 }, { scale: 1 }); const keys = it.data.keyframes;
    app.modify('p', { color: 'red' });
    expect([it.data.keyframes === keys, it.data.originalKeyframeState.applyMatrix, it.data.originalKeyframeState.paint.fillColor, app.keyframeItems.has(it)]).toEqual([true, true, 'red', true]);
    app.modifyItem = () => { throw new Error('no'); };
    expect(() => app.modify('p', { x: 5 })).toThrow('no');
    expect(app.keyframeItems.has(it)).toBe(true);
  });
  it('a masked item is changed with its mask open, and shows it as before afterwards', () => {
    const app = studio(), clip = Object.assign(new Item('Path', 0, 0, 0, 40), { clipMask: true });
    const it = app.add(new Item('Group', 300, 200, 100, 40), { name: 'm', clipped: true, children: [clip], data: { maskAnimation: {}, _maskKeyframesMirrored: true, keyframes: [{ time: 0, properties: { scale: 0 } }], contentKeyframes: [{ time: 0, properties: { x: 1 } }, { time: 2, properties: { x: 5 } }] } });
    app._prepareKeyframeTransformState(it, it.data.contentKeyframes); it.matrix = new Matrix(1, 0, 0, 1, 77, 0);
    const seen: Any[] = [], modify = app.modifyItem;
    app.modifyItem = (ref: Any, c: Any) => { seen.push([it.clipped, clip.visible, it.matrix.v[4]]); it.matrix = new Matrix(1, 0, 0, 1, 0, 9); return modify(ref, c); };
    const r = app.modify('m', { y: 9, scale: 2 });
    expect(seen).toEqual([[false, false, 0]]);
    expect([it.clipped, clip.visible, it.applyMatrix, it.data.originalKeyframeState.restMatrix]).toEqual([true, true, false, [1, 0, 0, 1, 0, 9]]);
    // The scale in the curve of the mask is not a scale of the item.
    expect(r.keyedWarning).toBeUndefined();
  });
  it('a nudge, a flip and a fit are made at rest too', () => {
    const app = studio({ fitToFrame: (ref: string) => { const it = app.getItemById(ref); it.scale(400 / it.bounds.width); it.position = [200, 200]; return true; } }), g = codeGenerator as Any;
    const it = app.add(new Item('Group', 300, 200, 100, 40), { name: 't' });
    app.key('t', { x: 300, scale: .5 }, { x: 900, scale: 1 }); app.frame(0);
    app.run(g.generateTransform({ action: 'nudge', itemId: 't', dx: 10, dy: 50 }));
    expect([shows(app, it, 0), shows(app, it, 2)]).toMatchObject([{ x: 310, y: 250 }, { x: 910, y: 250 }]);
    app.frame(0); app.run(g.generateTransform({ action: 'fit', itemId: 't' }));
    expect(shows(app, it, 2)).toMatchObject({ w: 400, y: 200 });
  });
  it('is written once in a batch of many', () => {
    const g = codeGenerator as Any, code = g.generateAgentBatchExecute({ operations: Array.from({ length: 30 }, (_, i) => ({ type: 'modify', itemId: `a${i}`, properties: { x: i } })) });
    expect(code.split('_prepareKeyframeTransformState(it, keys)').length).toBe(2);
  });
});

describe('a mask', () => {
  const g = codeGenerator as Any;
  /** The studio's own door: a copy of the item in a clipped group that takes its id, the outline of the mask first. */
  const masks = (more: Any = {}) => {
    const app = studio({
      asked: [] as Any[],
      applyAnimatedMask(item: Any, how: Any, options: Any) {
        app.asked.push([how, item.visible, item.opacity, item.position.y, options]);
        const copy = Object.assign(Object.create(Object.getPrototypeOf(item)), item, { data: { ...item.data } }), clip = Object.assign(new Item('Path', item.position.x - 50, item.position.y, 0, 40), { clipMask: true });
        const inside = new Item(item.className, item.position.x, item.position.y, item.size.x, item.size.y); Object.assign(inside, { visible: item.visible, opacity: item.opacity, content: item.content, data: copy.data });
        const group = new Item('Group', item.position.x - 50, item.position.y, 0, 40); Object.assign(group, { clipped: true, children: [clip, inside], data: { ...item.data, masked: true, maskType: 'rectangle', maskAnimation: {}, _maskKeyframesMirrored: true, ...(item.data.keyframes ? { contentKeyframes: item.data.keyframes } : {}), keyframes: [{ time: 0, properties: { width: 0 } }] }, parent: item.parent });
        entriesOf(app).get(item.data.id).item = group; delete inside.data.id; delete inside.data.registryId; item.remove();
        return group;
      },
      removeMask(group: Any) { app.asked.push(['off', group.pivot]); const back = new Item('PointText', group.pivot.x, group.pivot.y, 100, 40); back.data = { id: group.data.id, registryId: group.data.id }; back.parent = group.parent; entriesOf(app).get(group.data.id).item = back; return back; },
      animate(it: Any, o: Any) { app.asked.push(['animate', o, it.clipped]); it.data.animationType = o.animationType; app.animatedItems.add(it); },
      maskingSystem: { applyCustomMask() {} }, authoredRotation: (it: Any) => it.rotation, ...more,
    });
    return app;
  };
  const entriesOf = (app: Any): Map<string, Any> => app.entries;
  const reveal = (itemId: string) => g.generateApplyAnimatedMask({ itemId, preset: 'wipeLeft' });
  const circle = (itemId: string) => g.generateApplyCustomMask({ itemId, maskType: 'circle', keyframes: [{ time: 0, properties: { scale: .1 } }, { time: 1, properties: { scale: 3 } }] });

  it('of a shape and keys of its own goes through the door that keeps the movement of the item, taken at rest', () => {
    const app = masks(), t = app.add(new Item('PointText', 640, 250, 200, 80), { name: 't' });
    app.key('t', { y: 600, opacity: 0 }, { y: 250, opacity: 1 }, 1.5); app.frame(.5);
    expect(app.run(circle('t'))).toMatchObject({ success: true });
    expect(app.asked[0].slice(0, 4)).toMatchObject([{ maskType: 'circle', keyframes: [{ time: 0 }, { time: 1 }] }, true, 1, 250]);
    expect(app.getItemById('item_1').data.contentKeyframes).toBe(t.data.keyframes);
  });
  it('is put on an item that comes in later while it can be seen', () => {
    const app = masks(); app.add(new Item('PointText', 1, 1, 9, 9), { name: 't', visible: false, data: { bornAt: 1 } });
    app.run(reveal('t'));
    const group = app.getItemById('item_1');
    expect([app.asked[0][1], group.children[1].visible, group.children[1].data.bornAt, group.data.bornAt]).toEqual([true, true, undefined, 1]);
  });
  it('holds the item by its middle, and only the group runs its loop, set with the mask open', () => {
    const app = masks({ _restoreLoopRest: () => true }); app.add(new Item('PointText', 300, 200, 100, 40), { name: 't', data: { animationType: 'pulse', animationSpeed: 2 } });
    app.run(reveal('t'));
    const group = app.getItemById('item_1');
    expect(group.pivot).toMatchObject({ x: 300, y: 200 });
    expect(app.asked[1]).toEqual(['animate', { animationSpeed: 2, animationType: 'pulse' }, false]);
    expect([group.clipped, group.children[1].data.animationType]).toEqual([true, 'none']);
  });
  it('put on a masked item takes the place of the first', () => {
    const app = masks(); app.add(new Item('PointText', 300, 200, 100, 40), { name: 't' });
    app.run(reveal('t')); app.run(circle('item_1'));
    expect(app.asked.map((a: Any) => (typeof a[0] === 'string' ? a[0] : a[0].maskType))).toEqual(['wipeLeft', 'off', 'circle']);
  });
  it('taken off leaves the item where it was, as turned and as large as it was made', () => {
    const app = masks(); app.add(new Item('PointText', 300, 200, 100, 40), { name: 't' });
    app.run(reveal('t'));
    const group = app.getItemById('item_1'); group.applyMatrix = false; group.matrix.clone = () => ({ decompose: () => ({ rotation: 30, scaling: { x: 2, y: 2 } }) });
    app.run(g.generateRemoveMask({ itemId: 'item_1' }));
    const back = app.getItemById('item_1');
    expect([back.position.x, back.rotation, back.bounds.width]).toEqual([300, 30, 200]);
  });
  it('of a star and keys is a star', () => {
    expect(g.generateApplyAnimatedMask({ itemId: 't', maskType: 'star', keyframes: [{ time: 0, properties: { scale: 0 } }] })).toContain('maskType: "star"');
  });
  it('keeps its own curve when the item is nudged', () => {
    const app = masks(); app.add(new Item('PointText', 300, 200, 100, 40), { name: 't' });
    app.run(reveal('t')); app.run(g.generateTransform({ action: 'nudge', itemId: 'item_1', dx: 5, dy: 5 }));
    expect(app.getItemById('item_1').data.keyframes).toEqual([{ time: 0, properties: { width: 0 } }]);
  });
  it('is saved with what is bent behind it', () => {
    const app = masks({ _initialized: new Set(['deformPresets']) }); app.add(new Item('Path', 300, 200, 100, 40), { name: 't' });
    app.run(reveal('t'));
    const inside = app.getItemById('item_1').children[1]; inside.parent = app.getItemById('item_1');
    app.deformPresets = { _active: new Map([[77, { item: inside, presetName: 'wave', params: { amplitude: .5 } }]]) };
    expect(inPage(`${KEPT_CAPTURE_JS} __ppKeep({})`, { app, window: {} }).kept.deforms).toEqual([{ id: 'item_1', layers: [['wave', { amplitude: .5 }]], behindMask: true }]);
  });
});

describe('what is drawn from an item', () => {
  const g = codeGenerator as Any;
  /** A painting as the studio makes one: a group of its own beside the item, which it hides; the letters of a text the same way. */
  const paints = (more: Any = {}) => {
    const dress = (ref: Any, type: string) => {
      const src = typeof ref === 'string' ? app.getItemById(ref) : ref, stroke = new Item('Path', src.position.x, src.position.y, 10, 10), made = new Item('Group', src.position.x, src.position.y, src.bounds.width, src.bounds.height);
      app.drew.push([type, src.visible, src.opacity, src.fillColor, src.content]);
      stroke.fillColor = src.fillColor; stroke.parent = made; made.children = [stroke]; made.fillColor = src.fillColor; made.parent = src.parent; src.parent.children.splice(src.index, 0, made); src.visible = false; app.itemRegistry.register(made, type);
      return made;
    };
    const app = studio({
      drew: [] as Any[], applyMedium: async (ref: Any) => ({ ok: true, medium: 'oil', id: dress(ref, 'oil-medium').data.id }),
      textToOutlines: async (ref: Any) => { const made = dress(ref, 'text-outlines'); made.data.textOutlines = {}; return { ok: true, id: made.data.id }; },
      deformPresets: { _active: new Map(), apply(it: Any, presetName: string, params: Any) { app.deformPresets._active.set(it.data.id ?? it.id, { item: it, presetName, params }); }, remove(it: Any) { app.deformPresets._active.delete(it.data.id ?? it.id); } }, _initialized: new Set(['deformPresets']),
      deleteItem(ref: string) { const it = app.getItemById(ref); if (!it) return false; it.remove(); return app.itemRegistry.unregister(it.data.id); }, ...more,
    });
    Item.prototype.insertBelow = function(this: Any, it: Any) { this.remove(); it.parent.children.splice(it.index, 0, this); this.parent = it.parent; return this; } as Any;
    return app;
  };
  const oil = (itemId: string) => g.generateDesignMedium({ action: 'apply', itemId, medium: 'oil' });
  const wave = (itemId: string) => g.generateDeform({ action: 'apply', itemId, preset: 'wave' });
  const shown = (app: Any) => app.page.children.filter((c: Any) => c.visible);

  it('comes when the item would have come', async () => {
    const app = paints(); app.add(new Item('Path', 1, 1, 9, 9), { name: 'ball', visible: false, data: { bornAt: 1, ttl: 2 } });
    expect(await app.run(oil('ball'))).toMatchObject({ success: true, itemId: 'item_1' });
    const now = app.getItemById('ball');
    expect([app.drew[0][1], now.className, now.visible, now.data.bornAt, now.data.ttl]).toEqual([true, 'Group', false, 1, 2]);
    expect(app.getItemById(now.data.drawnFrom).data.bornAt).toBeUndefined();
  });
  it('of a group is drawn for each part, which keeps its name and its keys, and the words stay', async () => {
    const app = paints(), group = app.add(new Item('Group', 0, 0, 90, 90), { name: 'g' }), part = (it: Any, name: string) => { app.add(it, { name }); it.remove(); it.parent = group; group.children = [...(group.children ?? []), it]; return it; };
    part(Object.assign(new Item('Path', 5, 5, 9, 9), { closed: true }), 'disc'); part(new Item('PointText', 5, 5, 9, 9), 'words').content = 'Sale';
    app.key('disc', { y: 5 }, { y: 50 });
    const r = await app.run(oil('g'));
    expect(r).toMatchObject({ success: true, itemId: 'item_1', parts: 1 }); expect(r.warning).toContain('the text "Sale"');
    expect(app.getItemById('disc')).toMatchObject({ className: 'Group', data: { id: 'item_2', keyframes: [{ time: 0 }, { time: 2 }] } });
    expect([app.getItemById('g'), app.getItemById('words').visible]).toEqual([group, true]);
  });
  it('a bent word is reached by its name: colour, movement, and delete, which leaves nothing behind', async () => {
    const app = paints(); app.add(new Item('PointText', 300, 200, 100, 40), { name: 'w', content: 'HEAT', fillColor: '#000', data: {} });
    expect((await app.run(wave('w'))).note).toContain('same name');
    app.key('w', { x: 300 }, { x: 900 });
    expect(await app.modify('w', { color: '#0f0' })).toMatchObject({ success: true });
    const now = app.getItemById('w');
    expect([now.className, now.data.id, now.children[0].fillColor, now.data.keyframes.length, app.deformPresets._active.get('item_1').presetName]).toEqual(['Group', 'item_1', '#0f0', 2, 'wave']);
    expect(shown(app)).toEqual([now]);
    app.run(g.generateDeleteItem('w'));
    expect([app.page.children, app.entries.size]).toEqual([[], 0]);
  });
  it('is drawn again when the words change, in one step to undo', async () => {
    const app = paints(); app.add(new Item('PointText', 300, 200, 100, 40), { name: 'w', content: 'Sun', data: {} });
    await app.run(wave('w')); const before = app.saved;
    expect(await app.modify('w', { content: 'Moon', y: 400 })).toMatchObject({ success: true });
    expect([app.drew.at(-1)[4], app.getItemById('w').position.y, app.getItemById('w').data.id, app.saved - before]).toEqual(['Moon', 400, 'item_1', 1]);
  });
  it('says that it has no words, and changes nothing', async () => {
    const app = paints(); app.add(new Item('Path', 300, 200, 100, 40), { name: 'ball' });
    await app.run(oil('ball'));
    expect(await app.modify('ball', { content: 'Moon' })).toMatchObject({ success: false, error: 'this item has no words to change' });
  });
  it('a photo cut a second time is cut whole, from the original', () => {
    const app = paints(); app.shatterImage = (ref: Any, o: Any) => { const it = app.getItemById(ref) ?? ref; app.cut = [it, o.keepSource]; const made = new Item('Group', it.position.x, it.position.y, 90, 60); made.parent = app.page; app.page.children.push(made); app.itemRegistry.register(made, 'shatter'); const piece = new Item('Raster', 1, 1, 9, 9); piece.parent = made; made.children = [piece]; app.itemRegistry.register(piece, 'piece'); (app.pieces ??= []).push(piece.data.id); if (o.keepSource) it.visible = false; else it.remove(); return { ok: true, id: made.data.id, groupId: made.data.id, tiles: [], rows: 1, cols: 1 }; };
    const photo = app.add(new Item('Raster', 300, 200, 90, 60), { name: 'photo' });
    for (const pieces of [12, 4]) expect(app.run(g.generateShatterImage({ itemId: 'photo', pieces }))).toMatchObject({ success: true });
    expect(app.cut).toEqual([photo, true]);
    // The pieces of the first cut are gone, by their ids too.
    expect(app.pieces.map((id: string) => !!app.getItemById(id))).toEqual([false, true]);
    expect(shown(app)).toEqual([app.getItemById('photo')]); expect(app.getItemById('photo').data.id).toBe('item_1');
  });
  it('behind a mask is drawn there, and the mask stays the item', async () => {
    const app = paints(), group = app.add(new Item('Group', 0, 0, 90, 90), { name: 's', clipped: true, data: { masked: true } }), inside = new Item('Path', 5, 5, 9, 9);
    group.children = [Object.assign(new Item('Path', 0, 0, 1, 1), { clipMask: true, parent: group }), inside]; inside.parent = group;
    const r = await app.run(oil('s'));
    expect(r).toMatchObject({ success: true, itemId: 'item_1' }); expect(r.warning).toBeUndefined();
    expect([app.getItemById('s'), group.children[1].className, inside.visible, app.entries.size]).toEqual([group, 'Group', false, 1]);
  });
  it('behind a mask is found again from its original, which may stand beside the mask', () => {
    const waits: Any = { data: { waitKey: 'k' }, visible: false }, inside: Any = { data: { drawnFrom: 'k' } }, mask: Any = { clipped: true, children: [inside], data: {} }, page = { children: [waits, mask] };
    waits.parent = page; mask.parent = page; inside.parent = mask;
    expect(inPage(ORIGINAL_JS, { app: {} })(inside)).toBe(waits);
  });
  it('the shadow of a word goes on with its outlines, and one that lines cannot cast is named', async () => {
    const app = paints(); app.add(new Item('PointText', 1, 1, 9, 9), { name: 'w', content: 'NEON', fillColor: '#0ff', shadowColor: '#0ff', shadowBlur: 20 });
    await app.run(wave('w'));
    expect(app.getItemById('w').children[0]).toMatchObject({ shadowColor: '#0ff', shadowBlur: 20 });
    app.add(new Item('Path', 1, 1, 9, 9), { name: 'line', shadowColor: '#000' });
    expect((await app.run(oil('line'))).warning).toContain('its shadow');
  });
  it('a picture inside letters is copied for the next word, and a shape is no picture', async () => {
    const cut: Any[] = [], app = paints({ applyGlyphMask: (picture: Any, words: Any) => { cut.push(picture); const at = new Item('Group', 1, 1, 9, 9); at.data = { composite: true }; app.page.children.push(at); at.parent = app.page; picture.remove(); picture.parent = at; at.children = [picture, words]; app.itemRegistry.register(at, 'glyphs'); return at; }, maskingSystem: { isCompositeMask: (i: Any) => !!i.data.composite }, create: () => app.add(new Item('PointText', 1, 1, 9, 9)) });
    app.page.addChild = (it: Any) => { it.parent = app.page; app.page.children.push(it); };
    const photo = app.add(new Item('Raster', 1, 1, 9, 9), { name: 'photo' }) as Any; photo.clone = () => Object.assign(new Item('Raster', 1, 1, 9, 9), { data: { ...photo.data } }); photo.scale = () => {};
    const word = (imageItemId: string) => app.run(g.generateCreateLetterCollage({ text: 'SEA', style: 'image', imageItemId }));
    await word('photo'); await word('photo');
    expect([cut.length, cut[0] === photo, cut[1] === photo, photo.parent.children[0] === photo, app.getItemById('photo') === photo]).toEqual([2, true, false, true, true]);
    app.add(new Item('Path', 1, 1, 9, 9), { name: 'disc' });
    expect(await word('disc')).toMatchObject({ success: false, error: expect.stringContaining('not a picture') });
  });
  it('a plain item is changed at once, as before', () => {
    const app = paints(); app.add(new Item('Path', 300, 200, 100, 40), { name: 'ball' });
    expect(app.modify('ball', { color: '#f00' })).toMatchObject({ success: true });
  });
  it('many colours in one batch stay far below what the studio still guards', () => {
    const code = g.generateBatchModify({ modifications: Array.from({ length: 40 }, (_, i) => ({ itemId: `item_${i}`, params: { color: '#f00' } })) });
    expect(code.length).toBeLessThan(400_000);
  });
});

it('the pen writes the barred, joined and dotless letters, and an accent above with a dot below', () => {
  const made: Any = {}, letter = { advance: 20, strokes: [{ waypoints: [[0, -16], [16, 0]] }] }, dotted = { advance: 12, strokes: [{ waypoints: [[5, -25], [7, -23]] }, { waypoints: [[0, -16], [12, 0]] }] };
  const pen: Any = { _glyphs: Object.fromEntries([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => [c, c === 'i' ? dotted : letter])), hasGlyph: (c: string) => c in pen._glyphs, registerGlyph: (c: string, d: Any) => { made[c] = d; pen._glyphs[c] = d; } };
  const r = inPage(`${HANDWRITING_LETTERS_JS}('Søren Łódź Æon ığ Việt Nam œuvre straße phở Đ П')`, { app: { cursiveFont: pen } });
  expect(r.missing).toEqual(['П']);
  expect([made['ø'].strokes.length, made['ı'].strokes.length, made['ệ'].strokes.length, made['Æ'].strokes.length]).toEqual([2, 1, 3, 2]);
});

it('a step of the history names the bends it took off', () => {
  const item: Any = { name: 'w', parent: {}, data: {}, on: true, isInserted: () => item.on };
  const app: Any = { _initialized: new Set(['deformPresets']), deformPresets: { _active: new Map([[1, { item }]]) }, historyManager: { currentIndex: 2, undo() { this.currentIndex--; item.on = false; } } };
  expect(inPage((codeGenerator as Any).generateHistory({ action: 'undo' }), { app }).warning).toContain('w stood bent');
});

it('a batch that fails takes away what it made, and not an item it only drew anew', () => {
  const page: Any[] = [{ id: 1, data: { id: 'item_1' } }], window: Any = {}, gone: Any[] = [];
  const scope = { window, paper: { project: { getItems: () => [...page] } }, app: { deleteItem: (i: Any) => { gone.push(i.id); page.splice(page.indexOf(i), 1); return true; } } };
  inPage(MARK_ITEMS_BEFORE_RUN, scope);
  page[0].data = { id: 'item_7' }; page.push({ id: 2, data: { id: 'item_1', drawnFrom: 'item_7' } }, { id: 3, data: { id: 'item_8' } });
  expect(inPage(REMOVE_ITEMS_CREATED_SINCE_MARK, scope)).toEqual({ ok: true, removed: 1, left: 0 });
  expect(gone).toEqual([3]);
});
