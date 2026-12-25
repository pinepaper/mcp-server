/**
 * What a diagram, a chart or a map had right stays right: the page keeps its colour, a chart stays where and as large as it was put,
 * names under a figure can be read, and a saved map opens as it was: in its place, with its ids, its colours and its movement.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { ENGINE_MAPS } from '../../tools/engine-lists.js';
import { isKept, makeKeptAgain, rememberCallJs } from '../../tools/kept.js';
import { keptAgain } from '../../tools/handlers.js';
import { mapHandlers } from '../../tools/handlers/maps.js';
import { inPage } from '../helpers/in-page.js';

describe('a diagram that takes the place of what was there', () => {
  /** A page as the studio keeps it: "transparent" is written for a page nobody gave a colour, and for one that was made see-through. */
  const page = (css: string, seeThrough = false) => {
    const set: string[] = [], window: Record<string, unknown> = { __ppPageAsked: css };
    const app = {
      canvasEl: { style: { backgroundColor: css } }, isPageTransparent: () => seeThrough,
      setBackgroundColor(c: string) { set.push(c); this.canvasEl.style.backgroundColor = c; },
      clearCanvas() { this.canvasEl.style.backgroundColor = 'transparent'; },
      importMermaid: () => ({ success: true, nodes: [{ id: 'A', item: { data: { registryId: 'item_1' } } }], edges: [] }),
    };
    return { set, window, run: () => inPage(codeGenerator.generateImportMermaid('flowchart LR\n A-->B', { clearExisting: true }), { app, window }) };
  };
  it('leaves a page without a colour as it is, so that its picture is not see-through', async () => {
    for (const none of ['', 'transparent', 'rgba(0, 0, 0, 0)', 'rgba(0,0,0,0.0)', 'none']) {
      const p = page(none);
      expect(await p.run()).toMatchObject({ success: true });
      expect(p.set, JSON.stringify(none)).toEqual([]);
    }
  });
  it('keeps a colour that was given, also white, and a page that was made see-through', async () => {
    for (const own of ['#fef3c7', 'rgb(255, 255, 255)', 'rgba(15, 23, 42, 0.5)']) {
      const p = page(own);
      await p.run();
      expect(p.set).toEqual([own]);
      // Asked for before, asked for still: a background drawn later does not cover it with its own.
      expect(p.window.__ppPageAsked).toBe(own);
    }
    const p = page('transparent', true);
    await p.run();
    expect(p.set).toEqual(['transparent']);
  });
});

describe('the place and the size of a chart', () => {
  /** The studio's charts as far as a place and a size go: 400 x 300 round the given middle, where nothing else is said. */
  const page = () => {
    const made: any[] = [], _charts = new Map<string, any>();
    const ctx = { font: '10px x', measureText: () => ({ width: 5 }) };
    const chartSystem = {
      _charts, getChart: (id: string) => _charts.get(id), getLastChartId: () => `chart_${made.length}`, reconfigure() {}, _renderChart() {},
    };
    const createChart = (type: string, rows: any[], o: any) => {
      const width = o.width || 400, height = o.height || 300, x = o.x ?? 960, y = o.y ?? 540;
      const box = (l: number, t: number, w: number, h: number): any => ({ left: l, top: t, right: l + w, bottom: t + h, intersects: (b: any) => l < b.right && b.left < l + w && t < b.bottom && b.top < t + h });
      const group = { parent: {}, bounds: box(x - width / 2, y - height / 2, width, height), data: { registryId: `item_${made.length + 1}` } };
      made.push([width, height]);
      _charts.set(`chart_${made.length}`, { type, options: o, offCtx: ctx, group, renderConfig: { width, height, points: rows.map(() => ({})), bars: rows.map(() => ({})) } });
      return group;
    };
    const app = { chartSystem, createChart, canvasSize: { width: 1920, height: 1080 }, exportPageColor: () => '#ffffff' };
    const paper = { Color: class { red = 1; green = 1; blue = 1; alpha = 1; gray = 1; } };
    return (options?: Record<string, unknown>) => inPage(codeGenerator.generateChart({ action: 'create', chartType: 'line', data: [{ q: 'a', v: 1 }, { q: 'b', v: 2 }], options }), { app, paper, document: {} });
  };
  it('is the studio\'s own as soon as a place or a size was given, and the page only when nothing was', () => {
    for (const [options, size] of [
      [{ x: 480, y: 540 }, [400, 300]], [{ x: 480 }, [400, 300]], [{ y: 0 }, [400, 300]], [{ width: 1200 }, [1200, 300]], [{ height: 600 }, [400, 600]], [{ width: 300, height: 200 }, [300, 200]],
      [undefined, [1536, 702]], [{ title: 'Sales' }, [1536, 702]],
    ] as const) expect(page()(options as never).size, JSON.stringify(options)).toEqual({ width: size[0], height: size[1] });
  });
  it('is said to reach over the page or to lie over another chart, and only then', () => {
    const chart = page();
    expect(chart({ x: 480, y: 540 }).warning).toBeUndefined();
    expect(chart({ x: 1440, y: 540 }).warning).toBeUndefined();
    expect(chart({ x: 60, y: 900 }).warning).toContain('over the edge of the page');
    expect(chart({ x: 600, y: 600 }).warning).toContain('over another chart');
  });
});

/** An item in a stack: what is needed to see what lies over what, and which picture stands where. */
class Thing {
  children: Thing[] = []; parent: Thing | null = null; matrix: number[] = [1]; turned = 0;
  constructor(public name: string, public data: Record<string, any> = {}, children: Thing[] = []) { for (const c of children) this.insertChild(this.children.length, c); }
  remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
  insertChild(at: number, c: Thing) { c.remove(); this.children.splice(at, 0, c); c.parent = this; }
  insertAbove(o: Thing) { if (!o.parent) return null; this.remove(); o.parent.insertChild(o.parent.children.indexOf(o) + 1, this); return this; }
  rotate(by: number) { this.turned += by; }
  get order(): string[] { return this.children.map((c) => c.name); }
}
class Picture extends Thing {
  constructor(name: string, public width = 2560, public height = 1440, at = 7) { super(name, { type: 'map-raster' }); this.matrix = Object.assign([at], { clone: () => Object.assign([at], { scale(x: number) { (this as unknown as number[])[1] = x; } }) }); }
}

describe('a saved map that is opened', () => {
  /** A page after its file was opened: the still map between a sea and a title, with a marker and a legend, and the name a tour had written. */
  const opened = (over: { adopted?: boolean; loads?: boolean } = {}) => {
    const marker = new Thing('marker', { registryId: 'item_3' }), still = new Picture('still', 1280, 720);
    const map = new Thing('map', { registryId: 'item_2', type: 'map' }, [still, marker, new Thing('legend'), new Thing('name of a tour', { ppAgain: true })]);
    const page = new Thing('page', {}, [new Thing('sea'), map, new Thing('title')]);
    const items = new Map<string, any>([['item_2', { item: map }], ['item_3', { item: marker }]]);
    // The studio may have taken the still map for its own on opening; it takes that one off the page when it loads another.
    const ms: any = {
      mapGroup: over.adopted === false ? null : map, currentMap: null, _regionAnimations: new Map([['China', {}]]), _globeMode: true, _mapRaster: new Picture('gone'), colours: new Map([['France', { fill: '#000' }]]),
      unhighlightRegions: () => ms.colours.clear(), _setRegionOverride: (id: string, o: object) => ms.colours.set(id, o),
    };
    let baseline = 0;
    const app: any = {
      _initialized: new Set(['mapSystem']), mapSystem: ms, historyManager: { clearHistory: () => { baseline++; } },
      itemRegistry: { get: (id: string) => items.get(id) ?? null, unregister: (id: string) => items.delete(id) },
    };
    const window: any = {}, calls: string[] = [];
    const run = (code: string) => inPage(code, { app, window });
    const load = () => {
      if (ms.mapGroup) ms.mapGroup.remove();
      const live = new Picture('live'), fresh = new Thing('fresh map', { registryId: 'item_9' }, [live]);
      page.insertChild(page.children.length, fresh); items.set('item_9', { item: fresh });
      Object.assign(ms, { mapGroup: fresh, _mapRaster: live, currentMap: { projection: {} } });
    };
    const kept = [
      { tool: 'pinepaper_map', args: { action: 'load', mapId: 'world' }, made: 'item_2' },
      { tool: 'pinepaper_map_regions', args: { action: 'add_marker', lat: 1, lon: 2 } },
      { tool: 'pinepaper_globe', args: { action: 'rotate_to', lon: 80, lat: 20, duration: 5 } },
    ];
    const regions = [['Brazil', { fill: '#2563eb', kind: 'selected' }], ['India', { fill: '#22c55e', kind: 'highlight' }]];
    const open = () => makeKeptAgain(JSON.stringify({ kind: 'pinepaper.project', mcpKept: { calls: kept, regions, turn: [-80, 12, 0] } }), async (tool, args) => {
      calls.push(`${String(args.action)}${args.duration !== undefined ? ` in ${args.duration} s` : ''}`);
      if (args.action === 'load' && over.loads === false) return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: { message: 'no such file' } }) }] } as never;
      if (args.action === 'load') load();
      run(rememberCallJs(tool, args, args.action === 'load' ? 'item_9' : undefined));
      return { content: [{ type: 'text', text: JSON.stringify({ result: args.action === 'load' ? { mapId: 'item_9' } : {} }) }] } as never;
    }, async (code) => run(code));
    return { page, map, marker, ms, items, window, calls, open, baseline: () => baseline };
  };

  it('keeps its place, its markers and their ids; only its picture is the live one', async () => {
    for (const adopted of [true, false]) {
      const p = opened({ adopted });
      expect(await p.open()).toEqual({ madeAgain: ['the live map'], warnings: [] });
      expect(p.page.order).toEqual(['sea', 'map', 'title']);
      expect(p.map.order).toEqual(['live', 'marker', 'legend']);
      expect(p.ms.mapGroup).toBe(p.map as never); expect(p.items.get('item_2').item).toBe(p.map); expect(p.items.get('item_3').item).toBe(p.marker);
      expect(p.items.has('item_9')).toBe(false);
      // Where the saved picture stood, also when the two are not equally fine.
      expect([...p.map.children[0]!.matrix]).toEqual([7, 0.5]);
    }
  });
  it('has every country in the colour it was saved in, whatever gave it, and none besides', async () => {
    const p = opened();
    await p.open();
    expect([...p.ms.colours]).toEqual([['Brazil', { fill: '#2563eb', kind: 'selected' }], ['India', { fill: '#22c55e', kind: 'highlight' }]]);
    expect([...p.ms._selectedRegions]).toEqual(['Brazil']);
    // A globe that was left shows the side it was left at.
    expect(p.ms._globeRotation).toEqual([-80, 12, 0]);
  });
  it('makes again only what the file does not hold, turns the globe at once, and starts the undo there', async () => {
    const p = opened();
    await p.open();
    expect(p.calls).toEqual(['load', 'rotate_to in 0 s']);
    expect(p.baseline()).toBe(1);
    for (const action of ['add_marker', 'add_labels', 'select', 'highlight']) expect(isKept('pinepaper_map_regions', { action }), action).toBe(false);
  });
  it('is remembered under the id it kept, so that it can be saved and opened again', async () => {
    const p = opened();
    await p.open();
    expect(p.window.__ppKept[0]).toMatchObject({ made: 'item_2', args: { action: 'load' } });
  });
  it('stays as the still it was when it cannot be loaded, with one word about it', async () => {
    const p = opened({ loads: false });
    expect(await p.open()).toEqual({ warnings: ['the live map: not made again (no such file)'] });
    expect(p.calls).toEqual(['load']);
    expect(p.page.order).toEqual(['sea', 'map', 'title']); expect(p.map.order).toEqual(['still', 'marker', 'legend', 'name of a tour']);
    expect(p.ms.mapGroup).toBe(p.map as never);
  });
  it('is remembered in the style it was drawn in, which without a word is that of the map before it', () => {
    const window: any = {}, app = { _initialized: new Set(['mapSystem']), mapSystem: { _currentStyle: 'dark' } };
    const remembered = (args: Record<string, unknown>) => { inPage(rememberCallJs('pinepaper_map', args, 'item_1'), { app, window }); return window.__ppKept.at(-1).args; };
    expect(remembered({ action: 'load', mapId: 'world' })).toEqual({ action: 'load', mapId: 'world', options: { style: 'dark' } });
    expect(remembered({ action: 'load', mapId: 'usa', options: { style: 'light', showOcean: true } }).options).toEqual({ style: 'light', showOcean: true });
  });
  /** A full save of a page with a map, on which some countries have a colour. */
  const saved = async (over: { gone?: boolean; tour?: boolean; left?: boolean; undone?: boolean } = {}) => {
    const window = { __ppKept: [{ tool: 'pinepaper_map', kind: 'map', made: 'item_1', args: { action: 'load' } }, { tool: 'pinepaper_globe', kind: 'map', args: { action: 'spin' } }] };
    const f = (id: string) => ({ _mapId: id }), colours: Record<string, object> = { Brazil: { fill: '#2563eb', kind: 'selected' }, India: { fill: '#22c55e' } };
    const mapSystem = { _worldTours: new Map(over.tour ? [['t', 1]] : []), currentMap: over.undone ? null : { projection: {} }, _globeMode: false, _globeRotation: [-80, 12, 0], _mapRenderParams: { projection: over.left ? 'orthographic' : 'naturalEarth' }, regionNameMappings: new Map([['brazil', f('Brazil')], ['BRA', f('Brazil')], ['india', f('India')], ['peru', f('Peru')]]), getRegionOverride: (id: string) => colours[id] ?? null };
    const app = { _initialized: new Set(['mapSystem']), mapSystem, itemRegistry: { getAll: () => [], get: () => null }, getItemById: () => (over.gone ? null : {}), captureProjectDocument: () => ({ kind: 'pinepaper.project' }) };
    const r = await inPage(codeGenerator.generateCaptureProject('n'), { app, window });
    return { ...r, kept: JSON.parse(r.json).mcpKept };
  };
  it('is saved with the colours of its countries as they stand, except those of a tour that runs', async () => {
    expect((await saved()).kept.regions).toEqual([['Brazil', { fill: '#2563eb', kind: 'selected' }], ['India', { fill: '#22c55e' }]]);
    expect((await saved({ tour: true })).kept).not.toHaveProperty('regions');
    expect((await saved({ left: true })).kept.turn).toEqual([-80, 12, 0]); expect((await saved()).kept).not.toHaveProperty('turn');
  });
  it('is not among what is saved once it was deleted', async () => {
    expect(await saved({ gone: true })).toMatchObject({ saved: [], lost: [], kept: undefined });
  });
  it('is saved as the picture it is after an undo, which leaves no more of it: made again, it had none of its colours', async () => {
    expect(await saved({ undone: true })).toMatchObject({ saved: [], kept: undefined });
  });
});

describe('the counts of an opened scene', () => {
  it('are taken when everything is made again, so that they can be compared with those of the save', async () => {
    const page = { connected: true, executeCode: async (code: string) => ({ success: true, result: code.includes('return __ppSceneCounts()') ? { items: 2, relations: 1 } : code.includes('kinds: out') ? { kinds: [] } : { success: true, made: ['components'], failed: [] } }) };
    expect(await keptAgain(JSON.stringify({ mcpKept: { components: [{ id: 'c' }] } }), { executeInBrowser: true, browserController: page } as never)).toEqual({ madeAgain: ['components'], warnings: [], counts: { items: 2, relations: 1 } });
  });
});

describe('a map call that is made again', () => {
  /** The studio's map system: what turns the globe runs on every frame until it is taken off, whichever map is on the page. */
  const land = () => {
    const callbacks = new Map<string, unknown>([['globe_rotation_17', 1], ['mine', 1]]), group = new Thing('map', {}, [new Picture('raster'), new Thing('marker')]);
    const f = { _mapId: 'Japan', _mapName: 'Japan' }, g = { _mapId: 'Brazil', _mapName: 'Brazil' };
    const ms: any = {
      mapGroup: group, _worldTours: new Map(), _globeMode: false, _motionLOD: false, defaultStyles: {},
      regionNameMappings: new Map([['Japan', f], ['Brazil', g]]), getRegionOverride: () => ({ fill: '#123456' }),
      loadMap: async (id: unknown) => { if (id === 'usa') throw new Error('404'); return { mapId: 'item_1', geoData: { features: [f, g] } }; },
      importCustomMap: () => ms.loadMap('own'),
      applyDataColors: (_: unknown, o: any) => { if (!o.legend) return undefined; const l = new Thing(`legend ${o.legendTitle}`); group.insertChild(group.children.length, l); return l; },
      worldTour: () => { const id = `world_tour_${ms._worldTours.size + 1}`, label = new Thing('name'), arcPath = new Thing('arc'); (label as any).point = 0; for (const t of [label, arcPath]) group.insertChild(group.children.length, t); ms._worldTours.set(id, { label, arcPath }); callbacks.set(id, 1); return id; },
      stopWorldTour: () => { if (ms._motionLOD) ms.paintedTurned = true; for (const [id, t] of ms._worldTours) { t.label.remove(); t.arcPath.remove(); callbacks.delete(id); } ms._worldTours.clear(); },
    };
    const app = { mapSystem: ms, canvasSize: { width: 1280, height: 720 }, exportPageColor: () => '#ffffff', getCallbackStats: () => ({ callbacks: [...callbacks.keys()].map((id) => ({ id })) }), removeOnFrameCallback: (id: string) => callbacks.delete(id) };
    const paper = { Color: class { red = 1; green = 1; blue = 1; alpha = 1; } };
    return { group, callbacks, ms, run: (code: string) => inPage(code, { app, paper }) };
  };
  it('shows one legend, the last one', () => {
    const p = land(), colours = (title: string) => p.run(codeGenerator.generateApplyDataColors({ data: { Japan: 1, Brazil: 2 }, options: { showLegend: true, legendTitle: title } } as never));
    colours('people'); expect(colours('income')).toMatchObject({ success: true });
    expect(p.group.order).toEqual(['raster', 'marker', 'legend income']);
  });
  it('follows one tour, the last one, and nothing that turned the globe before it', () => {
    const p = land(), tour = () => p.run(codeGenerator.generateWorldTour({ regions: ['Japan', 'Brazil'] } as never));
    tour(); expect(tour()).toMatchObject({ success: true });
    expect(p.group.order).toEqual(['raster', 'marker', 'name', 'arc']);
    expect([...p.callbacks.keys()]).toEqual(['mine', 'world_tour_1']);
    expect(p.group.children.slice(2).every((c) => c.data.ppAgain)).toBe(true);
  });
  it('stops the spin and the tour when the globe is left, as the reply says', async () => {
    const p = land();
    p.ms.disableGlobeMode = () => { p.ms._globeMode = false; };
    p.run(codeGenerator.generateWorldTour({ regions: ['Japan', 'Brazil'] } as never)); p.callbacks.set('globe_rotation_19', 1);
    const page = { connected: true, executeCode: async (code: string) => ({ success: true, result: p.run(code) }) };
    await mapHandlers.pinepaper_globe!({ action: 'disable' }, { executeInBrowser: true, browserController: page } as never);
    expect([...p.callbacks.keys()]).toEqual(['mine']);
  });
  it('does not turn a new map with the tour or the spin of the one before', async () => {
    for (const load of [codeGenerator.generateLoadMap({ mapId: 'world' }), codeGenerator.generateImportCustomMap({ url: 'https://example.com/m.json' })]) {
      const p = land();
      p.run(codeGenerator.generateWorldTour({ regions: ['Japan', 'Brazil'] } as never)); p.callbacks.set('globe_rotation_18', 1); p.ms._motionLOD = true;
      expect(await p.run(load)).toMatchObject({ success: true });
      expect([...p.callbacks.keys()]).toEqual(['mine']); expect(p.ms.paintedTurned).toBeUndefined();
    }
    // A map that cannot be loaded leaves the page as it was, its tour too.
    const p = land();
    p.run(codeGenerator.generateWorldTour({ regions: ['Japan', 'Brazil'] } as never));
    expect(await p.run(codeGenerator.generateLoadMap({ mapId: 'usa' }))).toEqual({ success: false, error: '404' });
    expect([...p.callbacks.keys()]).toEqual(['mine', 'world_tour_1']);
  });
});

describe('an item that turns on its tour', () => {
  /** The studio's tour as far as the turn goes: one second from each stop to the next, on a plain page; the studio only moves the item. */
  const sky = (item: Thing & { at?: unknown }) => {
    const rules = new Map<string, any>();
    const app = {
      getItemById: () => item, relationRegistry: { rules },
      mapSystem: { currentMap: {}, tourItemAlongCoords: (_: unknown, coords: number[][]) => {
        if (!rules.has('geo_tours')) rules.set('geo_tours', {
          compute: ({ time, params: { waypoints: w } }: any) => { const t = Math.min(time, w.length - 1), i = Math.min(Math.floor(t), w.length - 2), k = t - i; return { x: w[i][0] + (w[i + 1][0] - w[i][0]) * k, y: w[i][1] + (w[i + 1][1] - w[i][1]) * k }; },
          apply: (it: any, _t: unknown, out: any) => { it.at = out; },
        });
        app.route = coords;
        return true;
      } },
      route: [] as number[][],
    };
    return {
      tour: (args: object) => inPage(codeGenerator.generateTourItem({ itemId: 'plane', ...args } as never), { app, window: {} }),
      frame: (time: number) => { const rule = rules.get('geo_tours'), params = { waypoints: app.route, dwell: 0 }; rule.apply(item, null, rule.compute({ time, params }), params); return Math.round(item.turned); },
    };
  };
  // Down the page, then to the left.
  const coords = [[0, 0], [0, 100], [-100, 100]];
  it('points along its way before saving, and after opening, from whatever moment it was saved at', () => {
    const plane = new Thing('plane'), before = sky(plane);
    before.tour({ coords, orient: true });
    expect([before.frame(0.5), before.frame(1.5), before.frame(0.5)]).toEqual([90, 180, 90]);
    // The file holds the shape as it was turned at that moment, and its data.
    const again = new Thing('plane', JSON.parse(JSON.stringify(plane.data))); again.turned = plane.turned;
    const after = sky(again);
    after.tour({ coords, orient: true });
    expect([after.frame(0.5), after.frame(1.5)]).toEqual([90, 180]);
    // Sent on another tour, it points along that one.
    after.tour({ coords: [[0, 0], [100, 0]], orient: true });
    expect(after.frame(0.5)).toBe(0);
  });
  it('stands upright again on a tour without orient, also one that was turned by a tour before the file was opened', () => {
    const plane = new Thing('plane'), day = sky(plane);
    day.tour({ coords, orient: true }); day.frame(0.5);
    day.tour({ coords });
    expect([plane.turned, day.frame(1.5)]).toEqual([0, 0]);
    const saved = new Thing('plane', { ppTourTurn: 90 }); saved.turned = 90;
    const next = sky(saved);
    next.tour({ coords });
    expect(next.frame(1.5)).toBe(0);
  });
});

describe('the last stop of a tour that does not go round', () => {
  const box = (at: number) => ({ type: 'Polygon', coordinates: [[[at - 5, -5], [at + 5, -5], [at + 5, 5], [at - 5, 5], [at - 5, -5]]] });
  /** The studio's tour: each stop is shown while the globe rests there and goes on from there, so the last one never is. */
  const globe = () => {
    const names = ['Japan', 'Brazil', 'Egypt'], features = names.map((n, i) => ({ _mapId: n, _mapName: n, geometry: box(i * 40) }));
    const callbacks = new Map<string, (e: object) => void>(), label: any = { content: '', data: {} }, colours: Record<string, string> = {};
    const app: any = {
      playbackTime: 0, canvasSize: { width: 1280, height: 720 }, exportPageColor: () => '#ffffff', timeline: null,
      addOnFrameCallback: (id: string, f: (e: object) => void) => { callbacks.set(id, f); return true; }, removeOnFrameCallback: (id: string) => callbacks.delete(id), getCallbackStats: () => ({ callbacks: [] }),
      playKeyframeTimeline: (seconds: number, loop: boolean) => { app.timeline = [seconds, loop]; },
    };
    const ms: any = app.mapSystem = {
      _worldTours: new Map(), painted: 0, _motionLOD: false, regionNameMappings: new Map(features.map((f) => [f._mapId, f])), getRegionOverride: () => null, _reRenderMapRaster: () => { ms.painted++; },
      unhighlightRegions: () => { for (const k of Object.keys(colours)) delete colours[k]; }, highlightRegions: (ids: string[], style: { fill: string }) => { for (const id of ids) colours[id] = style.fill; },
      stopWorldTour: () => ms._worldTours.clear(),
      worldTour: (o: any) => {
        const stops = o.regions ?? o.coords, step = o.dwell + o.travel, segments = o.loop === false ? stops.length - 1 : stops.length;
        const onStop = (i: number) => { const c = o.highlightColors[i]; if (o.onStop) o.onStop(i, { regionId: o.regions?.[i] }, c); if (o.regions) { ms.unhighlightRegions(); ms.highlightRegions([o.regions[i]], { fill: c }); } label.content = o.names?.[i] ?? o.regions[i]; };
        let shown = 0, drawn = -1;
        callbacks.set('world_tour_1', () => {
          const t = Math.min(app.playbackTime, segments * step), i = Math.min(segments - 1, Math.floor(t / step));
          if (i !== shown) { shown = i; onStop(i); }
          if (t !== drawn) { drawn = t; ms._motionLOD = true; }
        });
        ms._worldTours.set('world_tour_1', { label, arcPath: null }); onStop(0); app.playKeyframeTimeline(segments * step, o.loop !== false);
        return 'world_tour_1';
      },
    };
    const paper = { Color: class { red = 1; green = 1; blue = 1; alpha = 1; } };
    return {
      app, ms, callbacks, start: (args: object) => inPage(codeGenerator.generateWorldTour(args as never), { app, paper }),
      at: (t: number) => { app.playbackTime = t; for (const f of [...callbacks.values()]) f({}); return [label.content, ...Object.entries(colours).flat()]; },
    };
  };
  for (const [how, places] of [['countries', { regions: ['Japan', 'Brazil', 'Egypt'] }], ['places', { coords: [[0, 0], [40, 0], [80, 0]] }]] as const) {
    it(`has its colour and its name when the globe has come to it (${how})`, () => {
      const g = globe(), colours = ['#a00', '#0a0', '#00a'];
      // A rest at the last place belongs to the tour: a film as long as the reply says shows it.
      expect(g.start({ ...places, dwell: 1, travel: 1, loop: false, highlightColors: colours })).toMatchObject({ success: true, seconds: 5 });
      expect(g.app.timeline).toEqual([5, false]);
      expect([0.5, 2.5, 3.9].map(g.at)).toEqual([['Japan', 'Japan', '#a00'], ['Brazil', 'Brazil', '#0a0'], ['Brazil', 'Brazil', '#0a0']]);
      expect([4, 5, 60].map(g.at)).toEqual([4, 5, 60].map(() => ['Egypt', 'Egypt', '#00a']));
      expect(g.ms.painted).toBe(1); expect(g.ms._motionLOD).toBe(false);
      // Back to an earlier moment, as an export does before it films.
      expect([3, 0, 4.5].map(g.at)).toEqual([['Brazil', 'Brazil', '#0a0'], ['Japan', 'Japan', '#a00'], ['Egypt', 'Egypt', '#00a']]);
    });
  }
  it('is left to a tour that goes round, and to a tour that was stopped', () => {
    const g = globe();
    expect(g.start({ regions: ['Japan', 'Brazil', 'Egypt'], dwell: 1, travel: 1 })).toMatchObject({ seconds: 6 });
    expect([...g.callbacks.keys()]).toEqual(['world_tour_1']); expect(g.app.timeline).toEqual([6, true]);
    const h = globe();
    h.start({ regions: ['Japan', 'Brazil'], dwell: 1, travel: 1, loop: false }); h.ms.stopWorldTour(); h.callbacks.delete('world_tour_1'); h.at(9);
    expect([...h.callbacks.keys()]).toEqual([]);
  });
});

describe('a country that is stopped and keeps its colour', () => {
  it('has the one it shows, or the first of its keys when no frame was drawn yet', () => {
    const colours = new Map<string, any>([['India', { fill: '#a855f7' }]]), f = (id: string) => ({ _mapId: id, _mapName: id });
    const ms: any = {
      regionNameMappings: new Map([['Brazil', f('Brazil')], ['India', f('India')]]), getRegionOverride: (id: string) => colours.get(id) ?? null, _setRegionOverride: (id: string, o: object) => colours.set(id, o),
      _regionAnimations: new Map(['Brazil', 'India'].map((id) => [id, { duration: 4, loop: true, keyframes: [{ time: 0, fillColor: '#ef4444' }, { time: 4, fillColor: '#3b82f6' }] }])),
      getAnimatedRegions: () => [...ms._regionAnimations.keys()].map((regionId) => ({ regionId })), stopRegionAnimations: () => { ms._regionAnimations.clear(); colours.clear(); },
    };
    expect(inPage(codeGenerator.generateStopMapAnimations({ resetColors: false } as never), { app: { mapSystem: ms } })).toMatchObject({ success: true, stopped: ['Brazil', 'India'] });
    expect([colours.get('Brazil').fill, colours.get('India').fill]).toEqual(['#ef4444', '#a855f7']);
  });
});

describe('the colours of a map', () => {
  const asked = (args: object) => { let got: any; const ms = { loadMap: async (_: string, o: object) => { got = o; return { mapId: 'item_1', geoData: { features: [] } }; } }; void inPage(codeGenerator.generateLoadMap(args as never), { app: { mapSystem: ms } }); return got; };
  const look = { fillColor: '#22c55e', strokeColor: '#052e16', strokeWidth: 4, hoverFill: '#fff', enableHover: false, enableClick: false };
  it('are the ones that were given, beside the map or under its options', () => {
    const want = { styles: { fill: '#22c55e', stroke: '#052e16', strokeWidth: 4, hoverFill: '#fff' }, interactive: false, selectable: false };
    expect(asked({ mapId: 'world', ...look })).toEqual(want);
    expect(asked({ mapId: 'world', options: look })).toEqual(want);
  });
  it('are those beside the map where both are given, and leave the other options alone', () => {
    expect(asked({ mapId: 'world', fillColor: '#f00', options: { ...look, style: 'dark', styles: { oceanColor: '#00f', fill: '#000' } } })).toMatchObject({ style: 'dark', styles: { fill: '#f00', stroke: '#052e16', oceanColor: '#00f' } });
  });
});

describe('a name under a figure', () => {
  /** Words half as wide as they are high, centred on their point; the studio writes the name of a figure under it, on one line. */
  class PointText {
    content = ''; fontSize = 14; leading = 0; point = [0, 0]; fillColor: unknown;
    constructor(o: object = {}) { Object.assign(this, o); }
    get bounds() { const l = this.content.split('\n'), width = Math.max(...l.map((x) => x.length)) * this.fontSize * 0.5, x = this.point[0]!, y = this.point[1]!; return { width, left: x - width / 2, right: x + width / 2, top: y - this.fontSize, bottom: y + (l.length - 1) * this.leading + 4 }; }
  }
  const page = () => {
    const names: PointText[] = [];
    const sizes: Record<string, object> = { 'uml-actor': { width: 40, height: 80 }, server: { width: 60, height: 80 } };
    const app = { canvasSize: { width: 1280, height: 720 }, exportPageColor: () => '#ffffff', historyManager: { saveState() {} }, diagramSystem: { shapeLibrary: { get: (kind: string) => ({ defaultSize: sizes[kind] }) }, createShape: (_: string, c: any) => { const t = new PointText({ content: c.label }); names.push(t); return { data: { registryId: 'item_1' }, children: [{ data: {} }, t] }; } } };
    const paper = { PointText, Color: class { red = 1; green = 1; blue = 1; alpha = 1; } };
    return { names, make: (args: object) => inPage(codeGenerator.generateCreateDiagramShape(args as never), { app, paper, window: {} }) };
  };
  it('stays with its figure: broken and smaller rather than over the name beside it', () => {
    const p = page();
    for (const [shapeType, label, x] of [['uml-actor', 'Purchasing department', 120], ['uml-actor', 'Warehouse manager', 320], ['server', 'Authentication service (EU)', 520], ['server', 'Mail', 720]] as const) expect(p.make({ shapeType, label, position: { x, y: 300 }, width: 120, height: 240 }).warning).toBeUndefined();
    p.names.forEach((n, i) => { expect(n.fontSize).toBeGreaterThanOrEqual(12); expect(n.content.split('\n').length).toBeLessThanOrEqual(3); expect(n.bounds.left).toBeGreaterThan(i ? p.names[i - 1]!.bounds.right : 0); expect(n.bounds.top).toBeGreaterThan(420); });
    expect(p.names[0]!.content).toBe('Purchasing\ndepartment'); expect(p.names[3]!.fontSize).toBe(29);
  });
  it('is 12 px under a small figure, on one line where a word or two have room', () => {
    const p = page();
    p.make({ shapeType: 'uml-actor', label: 'Administrator', position: { x: 300, y: 300 } }); p.make({ shapeType: 'uml-actor', label: 'Purchasing department', position: { x: 300, y: 300 } });
    expect(p.names.map((n) => [n.fontSize, n.content])).toEqual([[12, 'Administrator'], [12, 'Purchasing\ndepartment']]);
  });
  it('is said to leave the page, or to be too long', () => {
    const p = page();
    expect(p.make({ shapeType: 'server', label: 'Authentication', position: { x: 40, y: 300 }, width: 120, height: 240 }).warning).toContain('edge of the page');
    expect(p.make({ shapeType: 'server', label: 'Mail', position: { x: 600, y: 670 } }).warning).toContain('edge of the page');
    expect(p.make({ shapeType: 'uml-actor', label: 'Donaudampfschifffahrtsgesellschaftskapitaen', position: { x: 600, y: 300 } }).warning).toContain('too long');
  });
});

describe('ports on a shape that has its four from the start', () => {
  const shape = (connectors: object[] = []) => {
    const item: any = { data: { ports: ['top', 'bottom', 'left', 'right'].map((position) => ({ position, type: 'both' })) } };
    const pm = { getPorts: (it: any) => it.data.ports, addPorts: (it: any, ps: any[]) => it.data.ports.push(...ps.map((p) => ({ ...p }))), addStandardPorts: (it: any) => pm.addPorts(it, ['top', 'bottom', 'left', 'right'].map((position) => ({ position, type: 'both' }))) };
    const lines = connectors.map((c: any) => ({ sourceItem: c.from ? item : {}, targetItem: c.to ? item : {}, sourcePortData: { position: c.from }, targetPortData: { position: c.to } }));
    const app = { getItemById: () => item, historyManager: { saveState() {} }, diagramSystem: { portManager: pm, connectorManager: { connectors: lines } } };
    return { item, add: (args: object) => inPage(codeGenerator.generateAddPorts({ itemId: 'box', ...args } as never), { app }), types: () => Object.fromEntries(item.data.ports.map((p: any) => [p.position, p.type])) };
  };
  it('take the types asked for, as the manual shows it, and the reply names what was there', () => {
    const s = shape();
    expect(s.add({ portType: 'custom', ports: [{ position: 'top', type: 'input' }, { position: 'bottom', type: 'output' }] })).toMatchObject({ portsAdded: 0, alreadyThere: ['top', 'bottom'], types: { top: 'input', bottom: 'output' } });
    expect(s.types()).toEqual({ top: 'input', bottom: 'output', left: 'both', right: 'both' });
  });
  it('are open both ways where a place is asked for twice, once for each', () => {
    const s = shape();
    expect(s.add({ portType: 'custom', ports: [{ position: 'left', type: 'input' }, { position: 'left', type: 'output' }, { position: 'top-right' }] })).toMatchObject({ portsAdded: 1, ports: ['top', 'bottom', 'left', 'right', 'top-right'], alreadyThere: ['left'], types: { left: 'both', 'top-right': 'both' } });
    expect(s.add({ portType: 'standard' })).toMatchObject({ portsAdded: 0, alreadyThere: ['top', 'bottom', 'left', 'right'] });
  });
  it('stay as they are where a connector goes the other way, and that is said', () => {
    const s = shape([{ from: 'right' }, { to: 'left' }]);
    const said = s.add({ portType: 'custom', ports: [{ position: 'right', type: 'input' }, { position: 'left', type: 'input' }] });
    expect(said.types).toEqual({ right: 'both', left: 'input' }); expect(said.warning).toMatch(/^right .*connector/);
  });
  it('leave a line without an end where all of them are closed, which is said by name', () => {
    const app = { getItemById: (id: string) => ({ id }), historyManager: { saveState() {} }, diagramSystem: { connect: () => null } };
    expect(() => inPage(codeGenerator.generateConnect({ sourceItemId: 'a', targetItemId: 'b' } as never), { app })).toThrow(/no port of "a" lets a line out/);
  });
  it('are named when a connector asks for the way that is closed', () => {
    const app = { getItemById: (id: string) => ({ id }), historyManager: { saveState() {} }, diagramSystem: { portManager: { getPort: (_: unknown, position: string) => ({ position, type: position === 'top' ? 'input' : 'both' }), getPorts: () => [1] }, connectPorts: () => null } };
    const said = inPage(`(function() { ${codeGenerator.generateConnectPorts({ sourceItemId: 'a', sourcePort: 'top', targetItemId: 'b', targetPort: 'left' } as never).replace('({ connectorId', 'return ({ connectorId')} })()`, { app });
    expect(said).toMatchObject({ success: false, error: expect.stringContaining('top on "a" is an input') });
  });
});

describe('a map label with a colour behind it', () => {
  /** The studio writes the words into the map's group and slips a box of their size under them, as two drawings that know nothing of each other. */
  const land = () => {
    const box = (o: Record<string, unknown>) => ({ expand() { return this; }, intersects: (b: any) => Math.abs(b.x - (o.x as number)) < 10, ...o });
    const group = new Thing('map', {}, [new Picture('raster')]), items: Record<string, Thing> = {};
    const f = (id: string, size: number) => ({ _mapId: id, _mapName: id, geometry: { type: 'Polygon', coordinates: [[[0, 0], [size, 0], [size, size], [0, 0]]] } });
    const ms: any = {
      mapGroup: group, defaultStyles: {}, regionNameMappings: new Map([['Brazil', f('Brazil', 9)], ['India', f('India', 5)], ['Chile', f('Chile', 3)]]), getRegionOverride: () => null, getRegionInfo: () => ({}), geoToCanvas: () => null,
      addRegionLabel: (id: string, o: any) => {
        const x = id === 'Chile' ? 0 : id === 'Brazil' ? 5 : 500, words: any = Object.assign(new Thing(`words ${id}`), { className: 'PointText', content: o.content, bounds: box({ x, left: x, right: x, center: { x, y: 0 } }) });
        group.insertChild(group.children.length, words);
        if (o.backgroundColor) { const back = Object.assign(new Thing(`box ${id}`), { className: 'Path' }); group.insertChild(group.children.indexOf(words), back); words.previousSibling = back; }
        return words;
      },
    };
    // With its box a label reaches further than its words, here over everything.
    class Group extends Thing { className = 'Group'; bounds = { expand() { return this; }, intersects: () => true }; constructor(c: Thing[]) { super('label', {}, c); } addChild(c: Thing) { this.insertChild(this.children.length, c); } }
    (group as any).addChild = (c: Thing) => group.insertChild(group.children.length, c);
    const app = { mapSystem: ms, canvasSize: { width: 1280, height: 720 }, exportPageColor: () => '#ffffff', itemRegistry: { register: (it: Thing) => { const id = `item_${Object.keys(items).length + 1}`; items[id] = it; return id; } } };
    const paper = { Group, Color: class { red = 1; green = 1; blue = 1; alpha = 1; } };
    return { group, items, add: (args: object) => inPage(codeGenerator.generateAddMapLabels(args as never), { app, paper }) };
  };
  it('is one item: what its id names has the box and the words in it', () => {
    const p = land(), said = p.add({ regions: ['India'], options: { backgroundColor: '#111827' } });
    const label: any = p.items[said.labelled[0].itemId];
    expect(label.order).toEqual(['box India', 'words India']); expect(p.group.order).toEqual(['raster', 'label']);
    // The studio changes the words, and the box with them, of a shape that has a label (pinepaper_modify_item, label).
    expect([label.data.hasLabel, label.data.labelItem.name, label.data.labelBackground.name, label.data.labelConfig]).toEqual([true, 'words India', 'box India', { content: 'India', backgroundColor: '#111827' }]);
    expect(JSON.parse(JSON.stringify(label.data))).toEqual({ hasLabel: true, isGroup: true, labelConfig: { content: 'India', backgroundColor: '#111827' } });
  });
  it('needs the room of its words, not of its box, and goes as a whole where it has none', () => {
    const p = land();
    expect(p.add({ options: { backgroundColor: '#111827' } })).toMatchObject({ count: 2, note: expect.stringContaining('1 smaller') });
    expect(p.group.order).toEqual(['raster', 'label', 'label']);
    // The labels of an earlier call are in the way of a later one, with a box or without.
    expect(p.add({ options: { backgroundColor: '#111827' } }).success).toBe(false);
    expect(p.group.order).toEqual(['raster', 'label', 'label']);
  });
  it('is the words alone where no colour was asked for', () => {
    const p = land(), said = p.add({ regions: ['India'], options: { fontColor: '#000' } });
    expect((p.items[said.labelled[0].itemId] as any).className).toBe('PointText');
  });
});

describe('the maps the studio has', () => {
  const asked = async (args: object, regionFilters: Record<string, string[]> = {}) => { let got: any; const ms = { regionFilters, loadMap: async (id: string, o: object) => { got = [id, o]; return { mapId: 'item_1', geoData: { features: [] } }; } }; await inPage(codeGenerator.generateLoadMap(args as never), { app: { mapSystem: ms } }); return got; };
  it('can be asked for by name, and no other', async () => {
    for (const mapId of ['world', 'worldHighRes', 'usa', 'usaCounties', 'canadaProvinces', 'indiaStates', 'europe', 'africa', 'germany', 'japan']) expect((await asked({ mapId }))[0], mapId).toBe(mapId);
    expect(() => codeGenerator.generateLoadMap({ mapId: 'atlantis' } as never)).toThrow(/atlantis|expected one of/);
    const tool = PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_map')!;
    expect((tool.inputSchema as any).properties.mapId.enum).toEqual([...ENGINE_MAPS]);
  });
  it('are whole: a country its map would leave out by another name is added to the studio\'s own list, once', async () => {
    const cuts = { africa: ['Niger', 'Democratic Republic of the Congo'], europe: ['France'] };
    await asked({ mapId: 'africa' }, cuts); await asked({ mapId: 'africa' }, cuts);
    expect(cuts.africa.filter((n) => n === 'Dem. Rep. Congo')).toHaveLength(1); expect(cuts.africa).toContain('Central African Rep.');
    expect(cuts.europe).toEqual(['France']);
  });
  it('fill the page with the place meant, unless another view was asked for', async () => {
    expect((await asked({ mapId: 'france' }))[1].fitBounds).toEqual([[-5.3, 41.3], [9.7, 51.2]]);
    expect((await asked({ mapId: 'russia' }))[1].rotate).toEqual([-100, 0, 0]);
    expect((await asked({ mapId: 'usaCounties' }))[1].projection).toBe('albersUsa');
    expect((await asked({ mapId: 'france', projection: 'mercator' }))[1]).toEqual({ projection: 'mercator', fitBounds: [[-5.3, 41.3], [9.7, 51.2]] });
    for (const view of [{ options: { fitBounds: [[-60, 0], [10, 50]] } }, { options: { scale: 900 } }, { rotate: [0, 0, 0] }, { projection: 'orthographic' }]) expect((await asked({ mapId: 'france', ...view }))[1].fitBounds, JSON.stringify(view)).toEqual((view as any).options?.fitBounds);
    expect((await asked({ mapId: 'germany' }))[1]).toEqual({});
  });
});

describe('the picture of a map after a call that colours it', () => {
  /** The studio notes a colour and paints on the next frame. A step to undo is taken as soon as the call is over. */
  it('is painted before the call ends, so that one undo takes one colour away', () => {
    const colours = new Map<string, any>(), f = (id: string) => ({ _mapId: id, _mapName: id }), now = () => JSON.stringify([...colours]);
    const ms: any = {
      painted: '', regionNameMappings: new Map(['Brazil', 'India'].map((id) => [id, f(id)])), _regionAnimations: new Map(), currentMap: {}, defaultStyles: {},
      _reRenderMapRaster: () => { ms.painted = now(); }, getRegionOverride: (id: string) => colours.get(id) ?? null, _setRegionOverride: (id: string, o: object) => colours.set(id, o),
      getRegionInfo: (id: string) => ({ selected: colours.get(id)?.kind === 'selected' }), selectRegions() {}, highlightRegions: (ids: string[], s: object) => ids.forEach((id) => colours.set(id, s)), unhighlightRegions: (ids: string[]) => ids.forEach((id) => colours.delete(id)),
      applyDataColors: (d: object) => Object.keys(d).forEach((id) => colours.set(id, { fill: '#123' })), importRegionDataCSV: () => { colours.set('India', { fill: '#456' }); return { applied: 1 }; },
      getAnimatedRegions: () => [...ms._regionAnimations.keys()].map((regionId) => ({ regionId })), stopRegionAnimations: () => { ms._regionAnimations.clear(); },
    };
    const run = (code: string) => { expect(inPage(code, { app: { mapSystem: ms } })).toMatchObject({ success: true }); expect(ms.painted).toBe(now()); };
    run(codeGenerator.generateHighlightRegions({ regionIds: ['Brazil'], options: { color: '#f00' } } as never)); run(codeGenerator.generateSelectMapRegions({ regionIds: ['India'] })); run(codeGenerator.generateUnhighlightRegions({ regionIds: ['Brazil'] } as never));
    run(codeGenerator.generateApplyDataColors({ data: { Brazil: 1 } } as never)); run(codeGenerator.generateImportMapRegionCSV({ csvText: 'x' } as never));
    ms._regionAnimations.set('Brazil', { duration: 4, loop: true, keyframes: [{ time: 0, fillColor: '#ef4444' }] });
    run(codeGenerator.generateStopMapAnimations({ resetColors: false } as never));
  });
});

describe('a call on a map that is not there', () => {
  const f = { _mapId: 'India', _mapName: 'India' };
  /** The studio goes on holding a map that was cleared or deleted with everything else, and takes every call on it. */
  const calls = {
    highlight: codeGenerator.generateHighlightRegions({ regionIds: ['India'] } as never), colours: codeGenerator.generateApplyDataColors({ data: { India: 1 } } as never), marker: codeGenerator.generateAddMarker({ lat: 1, lon: 2 } as never),
    labels: codeGenerator.generateAddMapLabels({} as never), moves: codeGenerator.generateAnimateMapRegions({ regions: { India: [{ time: 0, fillColor: '#f00' }, { time: 1, fillColor: '#0f0' }] } } as never), wave: codeGenerator.generateAnimateMapWave({ colors: ['#f00', '#0f0'] } as never),
    globe: codeGenerator.generateGlobeEnable({} as never), spin: codeGenerator.generateGlobeSpin({} as never), turn: codeGenerator.generateGlobeRotateTo({ lon: 1, lat: 2 }), tour: codeGenerator.generateWorldTour({ regions: ['India', 'India'] } as never),
    point: codeGenerator.generateGetRegionAtPoint({ x: 1, y: 2 }), pin: codeGenerator.generatePinToGlobe({ itemId: 'a', lon: 1, lat: 2 } as never), plane: codeGenerator.generateTourItem({ itemId: 'a', coords: [[0, 0], [1, 1]] } as never),
  };
  const land = (map: object) => { const took = () => ({ success: true, animatedRegions: [] }); return { getItemById: () => ({ data: {} }), itemRegistry: { register: () => 'item_9' }, mapSystem: new Proxy({ regionNameMappings: new Map([['India', f]]), currentMap: {}, ...map } as any, { get: (t, k) => (k in t ? t[k] : took), has: () => true }) }; };
  const said = (code: string, map: object) => inPage(code, { app: land(map), paper: { Color: class { red = 1; } }, window: {} });
  it('is refused after the page was cleared, whichever call it is', () => {
    for (const [name, code] of Object.entries(calls)) expect(said(code, { mapGroup: { isInserted: () => false, children: [] } }), name).toMatchObject({ success: false, error: expect.stringMatching(/^no map is loaded/) });
  });
  it('says so when the map is a still picture, as an undo leaves it', () => {
    for (const [name, code] of Object.entries(calls)) expect(said(code, { mapGroup: { isInserted: () => true, children: [] }, currentMap: null, regionNameMappings: new Map() }), name).toMatchObject({ success: false, error: expect.stringContaining('still picture') });
  });
  it('to turn the globe is refused on a flat map, which would stand still', () => {
    expect(said(calls.turn, { mapGroup: { isInserted: () => true }, _globeMode: false })).toMatchObject({ success: false, error: expect.stringContaining('"enable"') });
    expect(said(calls.turn, { mapGroup: { isInserted: () => true }, _globeMode: true })).toMatchObject({ success: true });
  });
});
