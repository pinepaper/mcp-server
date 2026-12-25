/**
 * What a chart, a diagram or a map shows is what was given: a loss goes down, months stand in a row, a layout leaves the
 * title where it is, a map shows the place asked for, and whatever cannot be kept is named.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';

/** A canvas context that notes what is drawn; its methods sit on a prototype, as a real one's do. */
class Ctx {
  static log: Array<[string, ...unknown[]]> = [];
  font = '10px x'; dash: number[] = [];
  measureText(t: string) { return { width: t.length * parseFloat(/(\d+(\.\d+)?)px/.exec(this.font)![1]!) * 0.5 }; }
  getLineDash() { return this.dash; } setLineDash(d: number[]) { this.dash = d; }
  roundRect(x: number, y: number, w: number, h: number, r: unknown) { Ctx.log.push(['rect', x, y, w, h, r]); }
  fillRect(x: number, y: number, w: number, h: number) { Ctx.log.push(['rect', x, y, w, h]); }
  arc(x: number, y: number, r: number) { Ctx.log.push(['dot', x, y, r]); }
  fillText(t: string, x: number, y: number) { Ctx.log.push(['text', t, x, y]); }
  moveTo(x: number, y: number) { Ctx.log.push(['move', x, y]); } lineTo(x: number, y: number) { Ctx.log.push(['line', x, y]); }
  clearRect() {} beginPath() {} fill() {} stroke() {} save() {} restore() {} translate() {} rotate() {} drawImage() {}
  getImageData() { return {}; }
}
const sheet = () => { const c = new Ctx(); return { getContext: () => c, width: 0, height: 0 }; };

/** The studio's chart system as far as this server touches it: bars as lengths from the foot, points on 30/10 px margins. */
class Charts {
  charts = new Map<string, any>(); last = '';
  getChart(id: string) { return this.charts.get(id); } getLastChartId() { return this.last; }
  _config(type: string, rows: any[], o: any) {
    const c: any = { width: o.width || 400, height: o.height || 300, labelColor: '#475569', animation: o.animation || null };
    if (type === 'bar') Object.assign(c, { barWidth: 40, barGap: 10, orient: o.orient, bars: rows.map((d) => ({ value: Math.abs(d[o.yField]), color: o.colors?.[0] })) });
    else c.points = rows.map(() => ({ x: 0, y: 0 }));
    return c;
  }
  create(type: string, rows: any[], o: any) {
    this.last = 'chart_1';
    this.charts.set('chart_1', { type, options: o, offCtx: new Ctx(), renderConfig: this._config(type, rows, o), titleText: null });
    return { data: { registryId: 'item_1' } };
  }
  update(id: string, rows: any[], o: any) { const c = this.charts.get(id); c.options = { ...c.options, ...o }; c.renderConfig = this._config(c.type, rows, c.options); return true; }
  reconfigure(id: string, p: any) { const c = this.charts.get(id); Object.assign(c.renderConfig, p); Ctx.log = []; this._renderChart(c.offCtx, c.type, 0, c.renderConfig); }
  _renderChart(ctx: any, type: string, _t: number, c: any) {
    if (type === 'bar') {
      const foot = c.height - 20;
      c.bars.forEach((b: any, i: number) => { const h = Math.max(0.5, b.value * (foot - 10)); ctx.beginPath(); ctx.roundRect(20 + i * 50, foot - h, 40, h, [4, 4, 0, 0]); ctx.fill(); });
      return;
    }
    if (!c.points.length) return;
    ctx.moveTo(30, 10); ctx.lineTo(30, c.height - 30); ctx.lineTo(c.width - 10, c.height - 30); ctx.stroke();
    c.points.forEach((p: any) => ctx.arc(30 + p.x * (c.width - 40), 10 + (1 - p.y) * (c.height - 40), 3, 0, 7));
  }
}
const page = () => {
  const chartSystem = new Charts();
  return { chartSystem, createChart: (t: string, r: any[], o: any) => chartSystem.create(t, r, o), canvasSize: { width: 1920, height: 1080 }, exportPageColor: () => '#ffffff' } as any;
};
const paper = { Color: class { red = 1; green = 1; blue = 1; alpha = 1; gray = 1; }, Point: class { constructor(public x: number, public y: number) {} } };
const run = (code: string, app: any) => inPage(code, { app, paper, document: { createElement: sheet }, window: {} });
const drawn = (kind: string) => Ctx.log.filter((e) => e[0] === kind) as any[];

describe('a chart shows the figures it was given', () => {
  const rows = [{ category: 'Q1', value: 40 }, { category: 'Q2', value: -20 }, { category: 'Q3', value: 60 }];
  it('draws a loss below the line the gains stand on, to the same scale, with its figure', () => {
    expect(run(codeGenerator.generateChart({ action: 'create', chartType: 'bar', data: rows }), page())).toMatchObject({ success: true, itemId: 'item_1' });
    const [a, b, c] = drawn('rect').slice(-3);
    const zero = a[2] + a[4];
    expect(b[2]).toBeCloseTo(zero); expect(c[2] + c[4]).toBeCloseTo(zero);
    expect(a[4] / b[4]).toBeCloseTo(2); expect(c[4] / b[4]).toBeCloseTo(3);
    expect(drawn('text').map((t) => t[1])).toEqual(['40', '-20', '60']);
  });
  it('keeps a loss a loss when the rows change, and when the figures come as text', () => {
    const app = page();
    run(codeGenerator.generateChart({ action: 'create', chartType: 'bar', data: [{ q: 'a', p: '5' }, { q: 'b', p: '10' }] }), app);
    const said = run(codeGenerator.generateChart({ action: 'update', chartId: 'chart_1', data: [{ q: 'a', p: '5' }, { q: 'b', p: '-10' }] }), app);
    expect(said).toMatchObject({ success: true, dataPoints: 2 });
    const [a, b] = drawn('rect').slice(-2);
    expect(b[2]).toBeCloseTo(a[2] + a[4]);
    expect(drawn('text').map((t) => t[1])).toEqual(['5', '-10']);
  });
  it('takes a chart away rather than show a loss as a gain, on a studio that draws bars another way', () => {
    for (const change of [false, true]) {
      const app = page(), gone: string[] = [];
      app.chartSystem.remove = (id: string) => gone.push(id);
      app.chartSystem._renderChart = (ctx: any, _t: string, _s: number, c: any) => c.bars.forEach((b: any) => ctx.rect(0, 0, 40, b.value));
      Object.assign(Ctx.prototype, { rect() {} });
      if (change) run(codeGenerator.generateChart({ action: 'create', chartType: 'bar', data: [{ category: 'Q1', value: 4 }] }), app);
      const said = run(codeGenerator.generateChart(change ? { action: 'update', chartId: 'chart_1', data: rows } : { action: 'create', chartType: 'bar', data: rows }), app);
      expect(said.success).toBe(false); expect(gone).toEqual(['chart_1']);
    }
  });
  it('refuses a row without a figure by name, at the start and at a change', () => {
    const app = page();
    expect(run(codeGenerator.generateChart({ action: 'create', chartType: 'line', data: [{ m: 'Jan', v: 1 }, { m: 'Feb' }] }), app).error).toContain('row 2 (Feb) has no number in "v"');
    run(codeGenerator.generateChart({ action: 'create', chartType: 'bar', data: [{ m: 'Jan', v: 1 }] }), app);
    expect(run(codeGenerator.generateChart({ action: 'update', chartId: 'chart_1', data: [{ m: 'Jan', v: 'n/a' as never }] }), app)).toMatchObject({ success: false });
  });
  it('sets months in a row with their names, higher figures higher', () => {
    run(codeGenerator.generateChart({ action: 'create', chartType: 'line', data: [{ category: 'Jan', value: 120 }, { category: 'Feb', value: 150 }, { category: 'Mar', value: 90 }] }), page());
    const dots = drawn('dot').slice(-3);
    expect(dots[0][1]).toBeLessThan(dots[1][1]); expect(dots[1][1]).toBeLessThan(dots[2][1]);
    expect(dots[1][2]).toBeLessThan(dots[0][2]); expect(dots[0][2]).toBeLessThan(dots[2][2]);
    expect(drawn('text').map((t) => t[1])).toEqual(['Jan', 'Feb', 'Mar', '120', '150', '90']);
  });
  it('keeps years at their true distance', () => {
    run(codeGenerator.generateChart({ action: 'create', chartType: 'line', data: [{ year: 2021, value: 1 }, { year: 2022, value: 2 }, { year: 2025, value: 3 }] }), page());
    const x = drawn('dot').slice(-3).map((d) => d[1]);
    expect((x[2] - x[1]) / (x[1] - x[0])).toBeCloseTo(3);
  });
  it('fills the page when no size is given, and keeps a size that is', () => {
    const app = page(), data = [{ category: 'a', value: 1 }];
    const size = (options?: Record<string, unknown>) => { run(codeGenerator.generateChart({ action: 'create', chartType: 'bar', data, options }), app); const c = app.chartSystem.getChart('chart_1').renderConfig; return [c.width, c.height]; };
    expect(size()).toEqual([1536, 702]); expect(size({ width: 300, height: 200 })).toEqual([300, 200]);
    app.canvasSize = { width: 1080, height: 1920 };
    expect(size()).toEqual([864, 1037]);
  });
  it('changes a colour by its rows, and says what only a new chart can take', () => {
    const app = page();
    run(codeGenerator.generateChart({ action: 'create', chartType: 'bar', data: rows }), app);
    const said = run(codeGenerator.generateChart({ action: 'reconfigure', chartId: 'chart_1', options: { colors: ['#f00'], width: 900 } }), app);
    expect(app.chartSystem.getChart('chart_1').renderConfig.bars[0].color).toBe('#f00');
    expect(said.warning).toContain('width');
  });
});

/** A map system that keeps what it is given; a projection is a plain scale and shift, so places can be read off. */
class Maps {
  _globeMode = false; _globeRotation = [0, 0, 0]; loaded: any[] = []; painted = 0; labels: any[] = [];
  regionNameMappings = new Map<string, any>(); overrides = new Map<string, any>(); _regionAnimations = new Map<string, any>();
  _mapRenderParams = { mergedStyles: { fill: '#e5e7eb' } }; defaultStyles = {}; currentMap: any = null; mapGroup = { children: [] };
  constructor() { for (const [code, name] of [['FRA', 'France'], ['DEU', 'Germany'], ['ITA', 'Italy']]) { const f = { _mapId: name, _mapName: name, _iso3: code, geometry: { type: 'Polygon', coordinates: [[[0, 0], [9, 0], [9, 9], [0, 0]]] } }; this.regionNameMappings.set(name!.toLowerCase(), f); this.regionNameMappings.set(name!, f); this.regionNameMappings.set(code!, f); } }
  async loadMap(source: unknown, options: any) {
    this.loaded.push([source, options]);
    let shift = [300, 200], turn = options.rotate ?? [0, 0, 0];
    const projection: any = (p: number[]) => [p[0]! * 10 + shift[0]!, -p[1]! * 10 + shift[1]!];
    projection.translate = (t?: number[]) => (t ? (shift = t, projection) : shift);
    projection.rotate = (r?: number[]) => (r ? (turn = r, projection) : turn);
    this.currentMap = { projection, geoData: source };
    return { mapId: 'item_1', geoData: source };
  }
  importCustomMap(source: unknown, options: any) { return this.loadMap(source, options); }
  _reRenderMapRaster() { this.painted++; }
  getRegionOverride(id: string) { return this.overrides.get(id) ?? null; } _setRegionOverride(id: string, o: any) { this.overrides.set(id, o); }
  getRegionInfo(id: string) { const f = this.regionNameMappings.get(id), o = f && this.overrides.get(f._mapId); return f ? { selected: o?.kind === 'selected', dataValue: o?.value } : null; }
  selectRegions() {} deselectRegions(ids: any) { for (const [k, o] of this.overrides) if (o.kind === 'selected' && (ids === 'all' || ids.some((i: string) => this.regionNameMappings.get(i)?._mapId === k))) this.overrides.delete(k); }
  unhighlightRegions(ids: any) { if (ids === 'all') this.overrides.clear(); else for (const i of ids) this.overrides.delete(this.regionNameMappings.get(i)._mapId); }
  animateRegions(c: any) { for (const [id, keyframes] of Object.entries(c.regions)) this._regionAnimations.set(this.regionNameMappings.get(id)._mapId, { keyframes, duration: c.duration, loop: c.loop }); return { animatedRegions: Object.keys(c.regions).map((regionId) => ({ regionId })) }; }
  getAnimatedRegions() { return [...this._regionAnimations].map(([regionId, a]) => ({ regionId, name: regionId, keyframes: a.keyframes })); }
  stopRegionAnimations() { this._regionAnimations.clear(); }
  exportRegionDataCSV(o: any) { return `regionId,name${o.includeStatus ? ',highlighted,selected' : ''}\nFrance,"France"\nItaly,"Italy"`; }
  importRegionDataCSV(t: string) { return t.includes('ITA') ? { success: true, applied: 1, notFound: 1, errors: ['Region not found: ZZZ'] } : { success: true, applied: 0, errors: ['Region not found: ZZZ'] }; }
  geoToCanvas(p: number[]) { return p; }
  addRegionLabel(id: string, o: any) { const l = { ...o, id, bounds: { width: 5, left: 0, right: 5, center: { x: 2, y: 5 }, expand() { return this; }, intersects: () => false }, remove() {} }; this.labels.push(l); return l; }
}
const land = () => ({ ...page(), mapSystem: new Maps(), itemRegistry: { register: () => 'item_9' } });
const two = { FRA: [{ time: 0, fillColor: '#f00' }, { time: 4, fillColor: '#00f' }], DEU: [{ time: 0, fillColor: '#0f0' }, { time: 4, fillColor: '#ff0' }] };

describe('a map shows what was asked for', () => {
  it('draws the USA in the projection made for it, unless another is named', async () => {
    const app = land();
    await run(codeGenerator.generateLoadMap({ mapId: 'usa' }), app); await run(codeGenerator.generateLoadMap({ mapId: 'usa', projection: 'albers' }), app); await run(codeGenerator.generateLoadMap({ mapId: 'world' }), app); await run(codeGenerator.generateLoadMap({ mapId: 'usa', options: { fitBounds: [[-107, 25], [-93, 37]] } }), app);
    expect(app.mapSystem.loaded.map((l: any) => l[1].projection)).toEqual(['albersUsa', 'albers', undefined, 'albers']);
  });
  it('puts a centre with a scale in the middle of the page, and turns the world for a centre alone', async () => {
    const app = land();
    await run(codeGenerator.generateLoadMap({ mapId: 'world', center: [80, 22], options: { scale: 600 } }), app);
    expect(app.mapSystem.currentMap.projection([80, 22])).toEqual([960, 540]);
    expect(app.mapSystem.painted).toBe(1);
    const said = await run(codeGenerator.generateLoadMap({ mapId: 'world', center: [80, 22] }), app);
    expect(app.mapSystem.loaded[1][1].rotate).toEqual([-80, 0, 0]);
    expect(app.mapSystem._globeRotation).toEqual([-80, 0, 0]);
    expect(said.note).toContain('fitBounds');
  });
  it('turns the outlines of an ordinary GeoJSON, leaves turned ones, and keeps the colour', async () => {
    const app = land(), standard = [[0, 0], [4, 0], [4, 4], [0, 0]], hole = [[1, 1], [2, 2], [2, 1], [1, 1]], overDateLine = [[179, 0], [-179, 0], [-179, 2], [179, 0]];
    const shape = (...rings: number[][][]) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: rings } });
    await run(codeGenerator.generateImportCustomMap({ geoJson: { type: 'FeatureCollection', features: [shape(standard, hole), shape([...standard].reverse()), shape(overDateLine)] }, options: { fillColor: '#22c55e' } } as never), app);
    const [geo, options] = app.mapSystem.loaded[0];
    expect(options.styles.fill).toBe('#22c55e');
    expect(geo.features.map((f: any) => f.geometry.coordinates[0])).toEqual([[...standard].reverse(), [...standard].reverse(), [...overDateLine].reverse()]);
    expect(geo.features[0].geometry.coordinates[1]).toEqual([...hole].reverse());
  });
  it('turns the outlines of a map from an address by loading it once more from memory', async () => {
    const app = land(), geo = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0], [4, 0], [4, 4], [0, 0]]] } }] };
    const load = app.mapSystem.loadMap.bind(app.mapSystem);
    app.mapSystem.loadMap = (source: unknown, o: unknown) => load(typeof source === 'string' ? geo : source, o);
    await run(codeGenerator.generateImportCustomMap({ url: 'https://example.com/m.json' }), app);
    expect(app.mapSystem.loaded.length).toBe(2);
    expect(app.mapSystem.loaded[1][0].features[0].geometry.coordinates[0][1]).toEqual([4, 4]);
  });
  it('stops one country and lets the others go on, and lists what moves', () => {
    const app = land();
    run(codeGenerator.generateAnimateMapRegions({ duration: 4, loop: true, regions: two } as never), app);
    expect(run(codeGenerator.generateGetAnimatedMapRegions(), app)).toMatchObject({ count: 2 });
    expect(run(codeGenerator.generateStopMapAnimations({ regions: ['FRA'] } as never), app)).toMatchObject({ success: true, stopped: ['France'], stillMoving: ['Germany'] });
    expect(app.mapSystem._regionAnimations.get('Germany')).toMatchObject({ duration: 4, loop: true, keyframes: two.DEU });
    expect(run(codeGenerator.generateStopMapAnimations({ regions: ['FRA'] } as never), app).error).toContain('Moving now: Germany');
  });
  it('selects what is on the map and says what is not; without a list everything is let go', () => {
    const app = land();
    expect(run(codeGenerator.generateSelectMapRegions({ regionIds: ['FRA', 'ZZZ'] }), app)).toMatchObject({ success: true, selected: ['FRA'], notFound: ['ZZZ'] });
    expect(run(codeGenerator.generateSelectMapRegions({ regionIds: ['ZZZ'] }), app).success).toBe(false);
    expect(run(codeGenerator.generateDeselectMapRegions({}), app)).toEqual({ success: true, deselected: ['France'] });
    app.mapSystem.overrides.set('Italy', { fill: '#f00', kind: 'highlight' });
    expect(run(codeGenerator.generateUnhighlightRegions({}), app)).toEqual({ success: true, cleared: ['Italy'] });
  });
  it('writes labels as asked, and one for every region without a list', () => {
    const app = land();
    run(codeGenerator.generateAddMapLabels({ regions: ['FRA'], options: { fontSize: 36, fontColor: '#1d4ed8', formatter: '{code}: {name}' } }), app);
    expect(app.mapSystem.labels[0]).toMatchObject({ content: 'FRA: France', fontSize: 36, fontColor: '#1d4ed8' });
    expect(run(codeGenerator.generateAddMapLabels({}), app).count).toBe(3);
  });
  it('gives the table as text, and counts what a table coloured', () => {
    const app = land();
    expect(run(codeGenerator.generateExportMapRegionCSV({} as never), app)).toMatchObject({ success: true, regionCount: 2 });
    expect(run(codeGenerator.generateImportMapRegionCSV({ csvText: 'regionId,fillColor\nITA,#f00\nZZZ,#f00' } as never), app)).toEqual({ success: true, updatedRegions: 1, notFound: ['ZZZ'] });
    expect(run(codeGenerator.generateImportMapRegionCSV({ csvText: 'regionId\nZZZ' } as never), app).success).toBe(false);
  });
});

/** A page with diagram shapes: boxes with a place and a size, connectors between them, and the studio's own port sets. */
const board = (boxes: Record<string, [x: number, y: number, w: number, h: number]>, links: Array<[string, string]> = [], loose: string[] = []) => {
  const items: Record<string, any> = {};
  for (const [id, [x, y, w, h]] of Object.entries(boxes)) {
    const it: any = { position: { x, y }, data: { registryId: id, ports: [], ...(loose.includes(id) ? {} : { diagramShape: true }) } };
    Object.defineProperty(it, 'bounds', { get: () => ({ width: w, height: h, left: it.position.x - w / 2, right: it.position.x + w / 2, top: it.position.y - h / 2, bottom: it.position.y + h / 2, intersect: () => ({ width: 0, height: 0 }) }) });
    items[id] = it;
  }
  const asked: any[] = [], add = (it: any, positions: string[]) => { for (const position of positions) it.data.ports.push({ position }); };
  const pm = { getPorts: (it: any) => it.data.ports, addStandardPorts: (it: any) => add(it, ['top', 'bottom', 'left', 'right']), addLinePorts: (it: any) => add(it, ['start', 'end']), addPathPorts: (it: any, n: number) => add(it, Array.from({ length: n }, (_, i) => `path_${i}`)), addPorts: (it: any, ps: any[]) => add(it, ps.map((p) => p.position)) };
  const app: any = {
    canvasSize: { width: 1920, height: 1080 }, historyManager: { saveState() {} }, getItemById: (id: string) => items[id] ?? null,
    itemRegistry: { getAll: () => Object.entries(items).map(([itemId, item]) => ({ itemId, item })), get: (id: string) => (items[id] ? { itemId: id, item: items[id] } : null) },
    diagramSystem: { portManager: pm, connectorManager: { connectors: links.map(([a, b]) => ({ sourceItem: items[a], targetItem: items[b] })) }, applyLayout: async (...a: any[]) => { asked.push(a); }, connect: (...a: any[]) => { asked.push(a); return { id: 'c1' }; } },
  };
  return { app, items, asked };
};

describe('a diagram is laid out and joined as asked', () => {
  const boxes: Record<string, [number, number, number, number]> = { title: [900, 60, 500, 80], a: [100, 100, 220, 90], b: [120, 120, 220, 90], c: [140, 140, 150, 70] };
  it('leaves a title where it is, and takes along what a connector joins', async () => {
    const { app, items, asked } = board(boxes, [['a', 'c']], ['title', 'c']);
    expect(await run(codeGenerator.generateAutoLayout({ layoutType: 'hierarchical' }), app)).toMatchObject({ success: true, itemsAffected: 3 });
    expect(asked[0][0]).toEqual([items.a, items.b, items.c]);
  });
  it('arranges a page of loose items whole', async () => {
    const { app } = board(boxes, [], Object.keys(boxes));
    expect(await run(codeGenerator.generateAutoLayout({ layoutType: 'grid' }), app)).toMatchObject({ itemsAffected: 4 });
  });
  it('sets the boxes of a tree their own size apart, the given spacing between them', async () => {
    const { app, asked } = board(boxes, [['a', 'b']]);
    await run(codeGenerator.generateAutoLayout({ layoutType: 'tree', itemIds: ['a', 'b'] }), app);
    await run(codeGenerator.generateAutoLayout({ layoutType: 'tree', itemIds: ['a', 'b'], options: { direction: 'LR', nodeSpacing: 10, levelSpacing: 20 } } as never), app);
    expect(asked.map((x) => [x[1], x[2].nodeSpacing, x[2].levelSpacing])).toEqual([['tree', 260, 160], ['tree', 100, 240]]);
  });
  it('takes the rings of a radial layout as given, and names an item that is not there', async () => {
    const { app, items } = board({ hub: [960, 540, 80, 40], x: [1500, 540, 80, 40], y: [960, 900, 80, 40] }, [['hub', 'x'], ['x', 'y']]);
    const said = await run(codeGenerator.generateAutoLayout({ layoutType: 'radial', itemIds: ['hub', 'x', 'y', 'nobody'], options: { centerX: 600, centerY: 500, startRadius: 200, radiusStep: 150 } } as never), app);
    expect([items.hub, items.x, items.y].map((i) => [i.position.x, i.position.y])).toEqual([[600, 500], [800, 500], [600, 850]]);
    expect(said.notFound[0]).toContain('nobody');
  });
  it('adds every kind of port, each place once, and says what a kind cannot use', () => {
    const { app, items } = board({ box: [0, 0, 9, 9] });
    items.box.firstSegment = {}; items.box.length = 40; items.box.getPointAt = () => null;
    const add = (args: object) => run(codeGenerator.generateAddPorts({ itemId: 'box', ...args } as never), app);
    expect(add({ portType: 'line' })).toMatchObject({ portsAdded: 2, ports: ['start', 'end'] });
    expect(add({ portType: 'path', count: 3 })).toMatchObject({ portsAdded: 3 });
    expect(add({ portType: 'custom', ports: [{ position: 'top', type: 'input' }] })).toMatchObject({ portsAdded: 1 });
    expect(add({ portType: 'standard', count: 3 })).toMatchObject({ portsAdded: 3, warning: expect.stringContaining('count') });
    expect(codeGenerator.generateAddPorts({ itemId: 'box', portType: 'custom' } as never)).toContain('needs ports');
  });
  it('draws no bolt and says so; a flow is asked for by name', () => {
    const code = (args: object) => codeGenerator.generateConnect({ sourceItemId: 'a', targetItemId: 'b', ...args } as never);
    expect(code({})).toContain('"boltEnabled": false'); expect(code({})).not.toContain('flowEnabled');
    expect(code({ flow: true })).toContain('"flowEnabled": true'); expect(code({ flow: true })).not.toContain('no bolt');
    expect(code({ boltEnabled: true })).toContain('the studio draws no bolt');
  });
  it('keeps the proportions of a kind, and sets its words as large as the box allows', () => {
    const made: any[] = [], text: any = { content: '' };
    const app = { exportPageColor: () => '#ffffff', historyManager: { saveState() {} }, diagramSystem: { shapeLibrary: { get: () => ({ defaultSize: { width: 120, height: 60 } }) }, createShape: (_: string, c: any) => { made.push(c); return { data: { registryId: 'item_1', labelText: text }, children: [] }; } } };
    class PointText { content = ''; fontSize = 14; get bounds() { return { width: Math.max(...this.content.split('\n').map((l) => l.length)) * this.fontSize * 0.5 }; } }
    const make = (args: object) => inPage(codeGenerator.generateCreateDiagramShape({ shapeType: 'process', ...args } as never), { app, paper: { ...paper, PointText }, window: {} });
    make({ label: 'Order comes in', width: 620, height: 260 });
    expect(text.content).toBe('Order comes in'); expect(text.fontSize).toBeGreaterThan(50);
    make({ width: 240 });
    expect([made[1].width, made[1].height]).toEqual([240, 120]);
    expect(make({ label: 'Ask the customer whether the second half of the order may be sent a week later' }).size.width).toBeGreaterThan(120);
    expect(text.fontSize).toBe(14); expect(text.content).toContain('\n');
    expect(make({ label: 'Much too much to say in here', width: 60, height: 30 }).warning).toContain('do not fit');
  });
  it('takes every shape the studio lists', () => {
    for (const shapeType of ['heart', 'hexagon', 'arrow', 'speech-bubble']) expect(codeGenerator.generateCreateDiagramShape({ shapeType } as never)).toContain(`createShape("${shapeType}"`);
    expect(() => codeGenerator.generateCreateDiagramShape({ shapeType: 'blob' } as never)).toThrow();
  });
  it('empties the page before a diagram only for a text that can be drawn', () => {
    const code = codeGenerator.generateImportMermaid('flowchart TD\n A-->B', { clearExisting: true });
    expect(code.indexOf('Nothing was cleared')).toBeLessThan(code.indexOf('app.clearCanvas()'));
    expect(codeGenerator.generateImportMermaid('flowchart TD\n A-->B')).not.toContain('clearCanvas');
  });
});
