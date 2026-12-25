/**
 * After an undo or an opened file the page holds new items, and what was kept beside them points at the old ones. A change has to reach
 * what is on the page: the words of a button, the picture of a chart, the lines of a diagram. And the names under a chart are whole.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { chartFiguresJs } from '../../types/chart-figures.js';
import { CHART_JS, CONNECTORS_FOLLOW_JS, LABEL_JS } from '../../tools/page-rebuilt.js';
import { ConnectInputSchema, UpdateConnectorInputSchema } from '../../types/schemas.js';
import { inPage } from '../helpers/in-page.js';

type Any = Record<string, any>;

/** A labelled button as an opened file gives it: the marks on its parts, and no way to them. */
function button(): Any {
  const g: Any = { className: 'Group', data: { id: 'item_1', hasLabel: true, labelConfig: { content: 'Buy now' } }, children: [], fillColor: 'blue' };
  const shape: Any = { className: 'Path', data: {}, parent: g, fillColor: 'blue' }, words: Any = { className: 'PointText', content: 'Buy now', data: { isLabel: true }, parent: g, fillColor: 'white' };
  g.children = [shape, words];
  return g;
}
function studio(item: Any): { app: Any; asked: Any[] } {
  const asked: Any[] = [];
  const app: Any = {
    getItemById: () => item, itemRegistry: { get: () => ({ item }), getAll: () => [{ item }], getItem: () => item }, historyManager: { saveState() {} },
    modifyItem: (_: string, c: Any) => {
      asked.push(c);
      if (c.color) item.children.forEach((k: Any) => { k.fillColor = c.color; });
      if (c.label && item.data.labelItem) item.data.labelItem.content = c.label;
      return true;
    },
  };
  return { app, asked };
}
const paper = { Color: class { constructor() { throw new Error('no colours here'); } }, view: { update() {} } };
const modify = (item: Any, properties: Any) => { const s = studio(item); return { r: inPage(codeGenerator.generateModifyItem({ itemId: 'item_1', properties } as never), { app: s.app, paper, window: {} }), asked: s.asked }; };

describe('the words of a shape after the page was built anew', () => {
  it('are found by a new label, and the page is not told of the way to them', () => {
    const b = button();
    expect(modify(b, { label: 'Order' }).r.success).toBe(true);
    expect(b.children[1].content).toBe('Order');
    expect(Object.keys(b.data)).not.toContain('labelItem');
  });
  it('keep their colour under a new colour', () => {
    const b = button();
    modify(b, { color: 'red' });
    expect(b.children.map((k: Any) => k.fillColor)).toEqual(['red', 'white']);
  });
  it('are missed out loud when they are gone', () => {
    const b = button(); b.children.pop();
    const { r, asked } = modify(b, { label: 'Order' });
    expect(r.success).toBe(false); expect(r.error).toContain('make it again'); expect(asked).toEqual([]);
  });
  it('of a diagram shape are its own, never a second label', () => {
    const b = button(); b.data = { id: 'item_1', diagramShape: true, shapeType: 'process' }; b.children[1].data = {};
    const found = inPage(`${LABEL_JS}(it)`, { it: b });
    expect(found.diagram).toBe(true); expect(found.words).toBe(b.children[1]); expect(found.shape).toBe(b.children[0]);
    b.children.splice(0, 1);
    const { r, asked } = modify(b, { label: 'Pay by card', opacity: 1 });
    expect(asked[0].label).toBeUndefined(); expect(b.children[0].content).toBe('Pay by card'); expect(r.label).toBe('Pay by card');
  });
});

describe('a chart after the page was built anew', () => {
  const page = (kept: Any | null, rows: Any[]) => inPage(`${CHART_JS}('chart_1', () => figures)`, { app: { chartSystem: { getChart: () => kept, _charts: new Map(), _buildRenderConfig: (type: string, d: Any[]) => ({ type, drawn: d }) }, itemRegistry: { getAll: () => rows } }, figures: { dress: (id: string, d: Any[]) => dressed.push([id, d]) }, document: { createElement: () => ({ getContext: () => 'pen' }) } });
  const dressed: Any[] = [];
  const live: Any = { data: { id: 'item_2' }, isInserted: () => true, children: [{ className: 'Raster' }, { className: 'PointText', content: 'T' }] };
  const row = { type: 'barChart', item: live };
  const saved = { ...row, item: { ...live, data: { id: 'item_2', ppChart: { id: 'chart_1', type: 'bar', rows: [{ x: 'A', y: 1 }], options: { title: 'T' }, width: 40, height: 30 } } } };
  it('is drawn into the picture that is on the page', () => {
    const kept: Any = { group: { data: { id: 'item_2' }, parent: null, isInserted: () => false } };
    expect(page(kept, [row]).chart).toBe(kept);
    expect([kept.group, kept.raster, kept.titleText]).toEqual([live, live.children[0], live.children[1]]);
  });
  it('is made again from what its item keeps, in an opened file and after a step back', () => {
    const opened = page(null, [saved]).chart;
    expect([opened.type, opened.group, opened.offCtx, opened.renderConfig.drawn]).toEqual(['bar', saved.item, 'pen', [{ x: 'A', y: 1 }]]);
    const newer: Any = { group: saved.item, ppKept: '{"other":"rows"}' };
    expect(page(newer, [saved]).chart.renderConfig.drawn).toEqual([{ x: 'A', y: 1 }]);
    expect(dressed.length).toBe(2);
  });
  it('is refused with the way on when it is gone or was saved without its rows', () => {
    expect(page({ group: { data: { id: 'item_2' }, isInserted: () => false } }, []).error).toContain('Make it again with action "create"');
    expect(page(null, [row]).error).toContain('delete its item');
  });
  it('is not taken off with a success when it is not there', () => {
    const r = inPage(codeGenerator.generateChart({ action: 'remove', chartId: 'chart_1' } as never), { app: { chartSystem: { getChart: () => undefined, remove() {} } } });
    expect(r.success).toBe(false);
  });
});

describe('the lines of a diagram', () => {
  const box = (id: string, x: number, y: number): Any => {
    const it: Any = { data: { id, ports: ['left', 'right', 'top', 'bottom'].map((p) => ({ id: `${id}_${p}`, position: p })) }, on: true, isInserted: () => it.on, x, y };
    Object.defineProperty(it, 'bounds', { get: () => ({ left: it.x - 10, right: it.x + 10, top: it.y - 10, bottom: it.y + 10, center: { x: it.x, y: it.y } }) });
    return it;
  };
  function page(corners: Any[] = []) {
    const a = box('a', 0, 0), b = box('b', 100, 0), reg = new Map<string, Any>([['a', { item: a }], ['b', { item: b }]]), log: string[] = [];
    const at = (it: Any, p: Any) => ({ x: p.position === 'left' ? it.x - 10 : p.position === 'right' ? it.x + 10 : it.x, y: it.y });
    const c: Any = { sourceItem: a, targetItem: b, sourcePortData: a.data.ports[1], targetPortData: b.data.ports[0], waypoints: corners, refresh() { log.push('drawn'); }, get sourcePosition() { return at(c.sourceItem, c.sourcePortData); }, get targetPosition() { return at(c.targetItem, c.targetPortData); } };
    const cm: Any = { connectors: [c], removeConnector: (x: Any) => { cm.connectors = cm.connectors.filter((y: Any) => y !== x); }, rebindItem() {} };
    const app: Any = { _initialized: new Set(['diagramSystem']), diagramSystem: { connectorManager: cm, portManager: { getPort: (it: Any, p: string) => it.data.ports.find((q: Any) => q.position === p) } }, itemRegistry: { get: (id: string) => reg.get(id) }, historyManager: { captureSnapshot: () => 'step' } };
    const start = () => inPage(CONNECTORS_FOLLOW_JS, { app }); start();
    return { a, b, c, cm, reg, log, start, step: () => app.historyManager.captureSnapshot() };
  }
  it('are drawn anew once a step, for whatever moved, and not for what stood still', () => {
    const p = page(); p.start();
    expect(p.step()).toBe('step'); expect(p.log).toEqual([]);
    p.a.y = 5; p.b.x = 300; p.step(); p.step();
    expect(p.log).toEqual(['drawn']);
  });
  it('leave by the other side when a shape was moved behind its partner', () => {
    const p = page(); p.b.x = -200; p.step();
    expect([p.c.sourcePortData.position, p.c.targetPortData.position]).toEqual(['left', 'right']);
  });
  it('take their corners along when both ends move alike', () => {
    const p = page([{ x: 50, y: 0 }, { x: 50, y: 20 }]); p.a.x += 7; p.b.x += 7; p.step();
    expect(p.c.waypoints).toEqual([{ x: 57, y: 0 }, { x: 57, y: 20 }]);
  });
  it('go with a deleted shape, and not with one that is only lifted out of the page', () => {
    const p = page(); p.b.on = false; p.step(); expect(p.cm.connectors.length).toBe(1);
    p.reg.delete('b'); p.step(); expect(p.cm.connectors.length).toBe(0);
  });
  it('run or stand still by update_connector', () => {
    for (const given of [{ flow: true }, { style: { flow: true } }]) {
      expect(UpdateConnectorInputSchema.safeParse({ connectorId: 'c', ...given }).success).toBe(true);
      const c: Any = { style: {} }, ds = { getConnector: () => c, updateConnector: (_: string, s: Any) => { Object.assign(c.style, s); return { ok: true }; } };
      const r = inPage(codeGenerator.generateUpdateConnector({ connectorId: 'c', ...given } as never), { app: { diagramSystem: ds, historyManager: { saveState() {} } } });
      expect(r.applied).toEqual(['flow']); expect(c.style).toEqual({ flowEnabled: true });
    }
  });
  function joined(sourceItemId: string, targetItemId: string, more: Any = {}, down = 0) {
    const items: Any = { a: { id: 'a', bounds: { left: 0, right: 100, top: 0, bottom: 50 } }, b: { id: 'b', bounds: { left: 200, right: 300, top: down, bottom: down + 50 } } }, side = (position: string) => ({ position }), made: Any[] = [];
    const c: Any = { id: 'c1', style: {}, sourceItem: items.a, targetItem: items.b, sourcePortData: side('right'), targetPortData: side('left') };
    const ds = { connectorManager: { connectors: [c] }, connect: () => c, portManager: { getPort: (it: Any, p: string) => (it.ports ?? []).find((q: string) => q === `${it.id} ${p}`), addPorts: (it: Any, l: Any[]) => { it.ports = l.map((q) => `${it.id} ${q.position}`); } }, connectPorts: (from: string, to: string) => { made.push([from, to]); return { id: 'c2' }; }, updateConnector: (_: string, s: Any) => Object.assign(c.style, s) };
    const call = { sourceItemId, targetItemId, ...more };
    return { r: inPage(codeGenerator.generateConnect(ConnectInputSchema.parse(call), call), { app: { getItemById: (id: string) => items[id], itemRegistry: { getAll: () => [], getItem: () => null }, historyManager: { saveState() {} }, diagramSystem: ds } }), c, made };
  }
  it('take what a second call writes, and only that, and say that there is one', () => {
    const { r, c } = joined('a', 'b', { flow: true });
    expect(c.style).toEqual({ flowEnabled: true }); expect(r.changed).toEqual(['flow']); expect(r.warning).toContain('no second line');
    expect(joined('a', 'b').r.warning).toContain('nothing was changed');
  });
  it('go back beside the line there', () => {
    const { r, made } = joined('b', 'a');
    expect(r.connectorId).toBe('c2'); expect(r.alreadyConnected).toBeUndefined(); expect(made).toEqual([['b bottom', 'a bottom']]);
    expect(joined('b', 'a', {}, 200).made).toEqual([['b top', 'a bottom']]);
    expect(joined('b', 'a', { routing: 'direct' }).made).toEqual([['b bottom-left', 'a bottom-right']]);
  });
});

describe('auto_layout', () => {
  it('lays out again beside a title it would cover, and says what it cannot keep clear of', async () => {
    const at = (x: number, y: number, w: number, h: number): Any => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, intersect: (o: Any) => ({ width: Math.min(x + w, o.right) - Math.max(x, o.left), height: Math.min(y + h, o.bottom) - Math.max(y, o.top) }), contains: () => false });
    const page = (title: Any) => {
      const box: Any = { data: { diagramShape: true }, parent: {}, bounds: at(0, 0, 10, 10), scale() {}, position: {} }, frames: Any[] = [];
      const lines: Any = { name: 'connectors', parent: {}, bounds: at(0, 0, 99, 99), children: [{ data: { isConnector: true } }] }, le = { _frame: () => ({ x: 0, y: 0, width: 100, height: 100 }) }, all = [{ item: box }, { itemId: 'item_2', item: { name: 'title', parent: {}, bounds: title } }, { itemId: 'item_3', item: lines }];
      const app = { canvasSize: { width: 100, height: 100 }, historyManager: { saveState() {} }, itemRegistry: { getAll: () => all }, diagramSystem: { connectorManager: { connectors: [] }, layoutEngine: le, applyLayout: async () => { const f = le._frame(); frames.push(f); box.bounds = at(f.x + 40, f.y + 5, 20, 10); } } };
      return inPage(codeGenerator.generateAutoLayout({ layoutType: 'radial' } as never), { app, paper }).then((r: Any) => ({ r, frames }));
    };
    const clear = await page(at(20, 0, 60, 12));
    expect(clear.frames[1]).toEqual({ x: 0, y: 22, width: 100, height: 78 }); expect(clear.r.warning).toBeUndefined();
    const full = await page(at(5, 5, 90, 90));
    expect(full.frames.length).toBe(1); expect(full.r.warning).toContain('"title"');
  });
});

describe('the names of a chart', () => {
  /** A studio that lays bars out as the real one does, and a pen that notes what is written. Every letter is half as wide as it is high. */
  function chart(names: string[], o: Any, type = 'bar') {
    const wrote: Array<[string, number]> = [];
    class Pen { font = '10px x'; measureText(t: string) { return { width: t.length * parseInt(/(\d+)px/.exec(this.font)![1]!, 10) * 0.5 }; } fillText(t: string) { wrote.push([t, parseInt(/(\d+)px/.exec(this.font)![1]!, 10)]); } getLineDash() { return []; } }
    for (const m of ['clearRect', 'save', 'restore', 'translate', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'roundRect', 'fillRect', 'drawImage', 'arc']) (Pen.prototype as Any)[m] = () => undefined;
    const pen = new Pen() as Any, flat = o.orient === 'horizontal', slot = ((flat ? o.height : o.width) - 60) / names.length;
    const c: Any = { ...o, labelFontSize: o.labelFontSize ?? 20, barWidth: slot * 0.7, barGap: slot * 0.3, bars: names.map((label) => ({ label })), points: names.map(() => ({})) };
    const cs: Any = { getChart: () => ({ type, offCtx: pen, options: o, renderConfig: c }), reconfigure: (_: string, s: Any) => { Object.assign(c, s); cs._renderChart(pen, type, 0, c); },
      _renderChart: (ctx: Any, _t: string, _s: number, k: Any) => { if (type === 'bar') k.bars.forEach((_b: Any, i: number) => { const y = 10 + i * slot; if (flat) ctx.roundRect(20, y, 50, slot * 0.7, [0]); else ctx.roundRect(y, 20, slot * 0.7, 50, [0]); if (k.showLabels !== false) { ctx.font = k.labelFontSize + 'px x'; ctx.fillText(k.bars[i].label); } }); else [0, 1, 2].forEach((i) => ctx.lineTo(i * 100, 100)); } };
    const figures = inPage(chartFiguresJs('true'), { app: { chartSystem: cs }, paper: {}, document: { createElement: () => ({ getContext: () => { const p = new Pen(); return p; } }) } });
    const said = figures.dress('c', names.map((n, i) => ({ x: type === 'bar' ? n : Number(n), y: i + 1 })));
    return { said, wrote: wrote.filter((w) => !/^\d+$/.test(w[0])), c };
  }
  it('beside flat bars are whole: broken at a space, or given room', () => {
    const wide = chart(['Warehouse and delivery', 'Marketing'], { orient: 'horizontal', width: 800, height: 300 });
    expect(wide.wrote.map((w) => w[0])).toEqual(['Warehouse and delivery', 'Marketing']); expect(wide.said.nameWarning).toBeUndefined();
    const slim = chart(['Warehouse and delivery', 'Marketing'], { orient: 'horizontal', width: 400, height: 300 });
    expect(slim.wrote.map((w) => w[0])).toEqual(['Warehouse and', 'delivery', 'Marketing']);
  });
  it('wrapped as asked are broken at a space, never through a word', () => {
    expect(chart(['Warehouse and delivery', 'Marketing'], { orient: 'horizontal', labelArrangement: 'wrap', width: 800, height: 300 }).wrote.map((w) => w[0])).toEqual(['Warehouse', 'and delivery', 'Marketing']);
  });
  it('under upright bars stand on lines, and many of them on end in smaller letters', () => {
    expect(chart(['Warehouse and delivery', 'Marketing'], { width: 400, height: 300 }).wrote.map((w) => w[0])).toEqual(['Warehouse and', 'delivery', 'Marketing']);
    const many = chart(Array.from({ length: 12 }, () => 'Nordrhein-Westfalen total'), { width: 700, height: 300 });
    expect(many.c.figures.written.turn).toBe(1); expect(many.wrote.slice(0, 2).map((w) => w[0])).toEqual(['Nordrhein-Westfalen', 'total']); expect(many.wrote[0]![1]).toBeGreaterThanOrEqual(11); expect(many.said.nameWarning).toBeUndefined();
  });
  it('that are short are left to the studio', () => {
    const s = chart(['North', 'South'], { orient: 'horizontal', width: 400, height: 300 });
    expect(s.c.figures.written).toBeUndefined(); expect(s.wrote).toEqual([['North', 20], ['South', 20]]);
  });
  it('of one long word are broken with a hyphen, in the letter size that was given', () => {
    const s = chart(['Donaudampfschifffahrtsgesellschaft', 'B'], { orient: 'horizontal', width: 300, height: 300, labelFontSize: 24 }), lines = s.wrote.map((w) => w[0]).slice(0, -1);
    expect(lines.slice(0, -1).every((l) => l.endsWith('-'))).toBe(true); expect(lines.join('').replace(/-/g, '')).toBe('Donaudampfschifffahrtsgesellschaft');
    expect(s.wrote.every((w) => w[1] === 24)).toBe(true); expect(s.said.nameWarning).toBeUndefined();
  });
  it('that still are cut are named', () => {
    const s = chart(Array.from({ length: 8 }, (_, i) => 'Donaudampfschifffahrtsgesellschaft in ' + i), { orient: 'horizontal', width: 200, height: 200, labelFontSize: 24 });
    expect(s.said.nameWarning).toContain('Donaudampfschifffahrtsgesellschaft in 0'); expect(s.wrote[0]![0]).toEndWith('…');
  });
  it('along a scatter are years, not numbers with a comma, and none stands between two', () => {
    const at = (names: string[]) => chart(names, { width: 400, height: 300 }, 'scatter').c.figures.x.map((t: Any[]) => t[1]);
    expect(at(['2000', '2001', '2002'])).toEqual(['2000', '2001', '2002']);
    expect(at(['1200', '4200'])).toEqual(['2,000', '3,000', '4,000']);
  });
});

describe('a diagram shape', () => {
  it('has the name it was given', () => {
    const made: Any = { data: { registryId: 'item_1' }, children: [] };
    const app = { canvasSize: { width: 100, height: 100 }, historyManager: { saveState() {} }, diagramSystem: { shapeLibrary: { get: () => null }, createShape: () => made } };
    const r = inPage(codeGenerator.generateCreateDiagramShape({ shapeType: 'process', name: 'order', position: { x: 1, y: 2 } } as never), { app, paper });
    expect([made.name, made.data.name, r.name]).toEqual(['order', 'order', 'order']);
  });
});
