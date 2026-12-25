/**
 * No silent success, the runtime half: a mutating call is fingerprinted before
 * and after; a success that changed nothing is flagged in the text the model
 * reads, and a result naming an item that is not on the canvas fails.
 */
import { describe, it, expect } from 'bun:test';
import { handleToolCall } from '../../tools/handlers.js';
import { EFFECT_BEFORE_JS, effectAfterJs, namedItemIds, idMayBeGone } from '../../tools/effect-check.js';

function controller(main: unknown, after: Record<string, unknown>) {
  const calls: string[] = [];
  return {
    calls,
    connected: true,
    connect: async () => undefined,
    executeCode: async (code: string) => {
      if (code === EFFECT_BEFORE_JS) { calls.push('before'); return { success: true, result: { ok: true } }; }
      if (code.includes('window.__ppKept')) return { success: true, result: null }; // the page remembers the call for a saved file (kept.ts)
      if (code.includes('__ppEffectBefore = null')) { calls.push('after'); return { success: true, result: { ok: true, checked: ['scene', 'items'], ...after } }; }
      calls.push('main');
      return { success: true, result: main };
    },
  };
}
const opts = (c: unknown) => ({ executeInBrowser: true, browserController: c as never, executionMode: 'puppeteer' as const });
const text = (r: any) => (r.content ?? []).map((c: any) => c.text ?? '').join('\n');

describe('effect check', () => {
  it('a mutating success that changed nothing is flagged in the text', async () => {
    const c = controller({ success: true, highlighted: [] }, { changed: [], missing: [] });
    const r = await handleToolCall('pinepaper_map_regions', { action: 'highlight', regionIds: ['USA'] }, opts(c));
    expect(c.calls).toEqual(['before', 'main', 'after']);
    expect(r.isError).toBeFalsy();
    expect(text(r)).toContain('NO CHANGE');
    expect((r._meta as any)['pinepaper.studio/effect']).toMatchObject({ class: 'mutates', changed: false });
  });

  it('a call that changed something is not flagged', async () => {
    const c = controller({ success: true }, { changed: ['mapColours'], missing: [] });
    const r = await handleToolCall('pinepaper_map_regions', { action: 'highlight', regionIds: ['USA'] }, opts(c));
    expect(text(r)).not.toContain('NO CHANGE');
    expect((r._meta as any)['pinepaper.studio/effect']).toMatchObject({ changed: true, signals: ['mapColours'] });
  });

  it('a result naming an item that is not on the canvas fails', async () => {
    const c = controller({ success: true, itemId: 'item_42' }, { changed: ['scene'], missing: ['item_42'] });
    const r = await handleToolCall('pinepaper_create_item', { itemType: 'circle', position: { x: 1, y: 1 } }, opts(c));
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('item_42');
  });

  it('read-only and side-effect calls are not probed', async () => {
    const c = controller({ success: true, played: true }, { changed: [], missing: [] });
    await handleToolCall('pinepaper_sound', { action: 'play_sfx', name: 'pop' }, opts(c));
    expect(c.calls).toEqual(['main']);
  });

  it('a pattern change that moves no item yet is a change (a phase_wave at t=0, or before its window)', () => {
    let patterns: unknown[] = [];
    const app = { itemRegistry: { getAll: () => [] }, listPatterns: () => patterns };
    const run = (code: string) => new Function('app', 'window', `return ${code}`)(app, win);
    const win: Record<string, unknown> = {};
    run(EFFECT_BEFORE_JS);
    patterns = [{ id: 'wave', kind: 'phase_wave', params: { amplitude: 12, period: 1.2 }, window: { from: 3 } }];
    expect(run(effectAfterJs([])).changed).toContain('patterns');
    run(EFFECT_BEFORE_JS);
    expect(run(effectAfterJs([])).changed).toEqual([]);
  });

  it('helpers', () => {
    expect(namedItemIds({ itemId: 'item_1', itemIds: ['item_2', 'x'], ids: ['item_1'] })).toEqual(['item_1', 'item_2']);
    expect(idMayBeGone('pinepaper_delete_item', undefined)).toBe(true);
    expect(idMayBeGone('pinepaper_map_regions', 'highlight')).toBe(false);
  });
});

describe('the fingerprint is authored state, not the live frame (first live sweep)', async () => {
  const { effectAfterJs } = await import('../../tools/effect-check.js');
  const color = (hex: string) => ({ toCSS: () => hex });
  function studio() {
    const ball = { position: { x: 100, y: 100 }, scaling: { x: 1, y: 1 }, rotation: 0, fillColor: color('#ff0000'), opacity: 1,
      data: { id: 'item_1', keyframes: [{ time: 0, properties: { x: 100 } }, { time: 1, properties: { x: 500 } }], _renderTick: 1 } };
    const box = { position: { x: 10, y: 10 }, scaling: { x: 1, y: 1 }, rotation: 0, fillColor: color('#00ff00'), opacity: 1, data: { id: 'item_2' } };
    const app: Record<string, any> = {
      isPlayingKeyframes: true,
      view: { zoom: 1, center: { x: 960, y: 540 } },
      config: { currentBackgroundMode: 'color' },
      getCanvasSize: () => ({ width: 1920, height: 1080 }),
      itemRegistry: { getAll: () => [{ id: 'item_1', type: 'circle', item: ball }, { id: 'item_2', type: 'rectangle', item: box }] },
    };
    return { app, ball, box };
  }
  const probe = (code: string, app: unknown, win: Record<string, unknown>) => new Function('app', 'window', `return ${code}`)(app, win);
  const tick = (s: ReturnType<typeof studio>) => { s.ball.position.x += 37; s.ball.data._renderTick++; s.app.view.center.x += 5; };

  it('a no-op while the timeline plays reads unchanged', () => {
    const s = studio(); const win: Record<string, unknown> = {};
    probe(EFFECT_BEFORE_JS, s.app, win);
    tick(s);                                   // playback moves the animated ball and the camera
    s.box.fillColor = color('#00ff00');        // modify to the colour it already had
    const v = probe(effectAfterJs([]), s.app, win);
    expect(v.changed).toEqual([]);
  });

  it('a real change still reads changed during playback', () => {
    const s = studio(); const win: Record<string, unknown> = {};
    probe(EFFECT_BEFORE_JS, s.app, win);
    tick(s);
    s.box.fillColor = color('#0000ff');
    expect(probe(effectAfterJs([]), s.app, win).changed).toEqual(['items']);
  });

  it('the same camera keyframes again read unchanged', () => {
    const s = studio(); const win: Record<string, unknown> = {};
    const kfs = [{ time: 0, zoom: 1 }, { time: 2, zoom: 1.3 }];
    s.app.relationRegistry = { getCameraAnimationParams: () => ({ keyframes: kfs.map((k) => ({ ...k })) }) };
    probe(EFFECT_BEFORE_JS, s.app, win);
    expect(probe(effectAfterJs([]), s.app, win).changed).toEqual([]);
  });

  it('connectors, charts, countries that move, a clip\'s speed, a mirrored or opened outline and a loose drawing are changes, also while the scene plays', () => {
    const s = studio(); const win: Record<string, unknown> = {};
    const lines: unknown[] = []; const charts = new Map<string, unknown>(); const moving = new Map<string, unknown>();
    const p = (x: number, y: number) => ({ point: { x, y } });
    const box = s.box as Record<string, any>; box.segments = [p(0, 0), p(10, 0), p(10, 10)]; box.closed = true;
    const entry = { id: 'item_2', type: 'rectangle', item: box, properties: {} as Record<string, unknown> };
    Object.assign(s.app, {
      _initialized: new Set(['diagramSystem', 'chartSystem', 'mapSystem']), diagramSystem: { connectorManager: { serialize: () => lines } }, chartSystem: { _charts: charts },
      mapSystem: { _regionAnimations: moving }, patternGroup: { children: [] as unknown[] }, itemRegistry: { getAll: () => [entry] },
    });
    const change = (does: () => void) => { probe(EFFECT_BEFORE_JS, s.app, win); does(); return probe(effectAfterJs([]), s.app, win).changed; };
    expect(change(() => { lines.push({ id: 'c1', width: 2 }); })).toEqual(['connectors']);
    expect(change(() => { charts.set('chart_1', { type: 'bar', renderConfig: { bars: [{ value: 1 }] } }); })).toEqual(['charts']);
    expect(change(() => { charts.set('chart_1', { type: 'bar', renderConfig: { bars: [{ value: .5 }] } }); })).toEqual(['charts']);
    expect(change(() => { moving.set('FRA', [{ time: 0 }]); })).toEqual(['mapMotion']);
    expect(change(() => { entry.properties.timeRemap = [{ time: 0, value: 0 }]; })).toEqual(['items']);
    expect(change(() => { box.segments = [p(10, 0), p(0, 0), p(0, 10)]; })).toEqual(['items']);
    expect(change(() => { box.closed = false; })).toEqual(['items']);
    expect(change(() => { box.data._cutoutStyle = 'sticker'; })).toEqual(['items']);
    expect(change(() => undefined)).toEqual([]);
    // What a relation is drawing moves by itself while the scene plays, and is no change of the call's.
    box.data.associations = [{ relation: 'morphs_to' }];
    expect(change(() => { box.segments = [p(1, 0), p(2, 0), p(3, 10)]; })).toEqual([]);
    s.app.isPlayingKeyframes = false;
    expect(change(() => { s.app.patternGroup.children.push({}); })).toEqual(['drawings']);
  });
  it('does not build a subsystem to look at it', () => {
    const s = studio(); const app = Object.assign(s.app, { _initialized: new Set<string>() });
    for (const k of ['diagramSystem', 'chartSystem', 'mapSystem', 'deformPresets']) Object.defineProperty(app, k, { get() { throw new Error(`built ${k}`); } });
    const win: Record<string, unknown> = {}; probe(EFFECT_BEFORE_JS, app, win);
    expect(probe(effectAfterJs([]), app, win).changed).toEqual([]);
  });

  /** The studio's history: a direct save is a step at once, a grouped one waits when the last step was a moment ago. */
  const history = (over: Record<string, unknown> = {}) => {
    const h = { history: ['start'], currentIndex: 0, batchMode: false, _saveDebounceTimer: null as unknown,
      saveState() { h.history = [...h.history.slice(0, h.currentIndex + 1), `step ${h.history.length}`]; h.currentIndex = h.history.length - 1; },
      saveStateDebounced() { h.saveState(); }, ...over };
    return h;
  };
  it('a change that recorded no undo step gets one, and one that did gets no second', () => {
    const s = studio(); const win: Record<string, unknown> = {}; const h = s.app.historyManager = history();
    const call = (change: () => void) => { probe(EFFECT_BEFORE_JS, s.app, win); change(); return probe(effectAfterJs([]), s.app, win).stepSaved; };
    expect(call(() => { s.box.fillColor = color('#0000ff'); })).toBe(true);
    expect(h.history).toEqual(['start', 'step 1']);
    expect(call(() => { s.box.fillColor = color('#00ffff'); h.saveState(); })).toBe(false);
    expect(h.history).toHaveLength(3);
    // Nothing changed, a step already waiting, a batch still open, an undo: no step either.
    expect(call(() => undefined)).toBe(false);
    expect(call(() => { s.box.fillColor = color('#123456'); h._saveDebounceTimer = 1; })).toBe(false); h._saveDebounceTimer = null;
    expect(call(() => { s.box.fillColor = color('#223456'); h.batchMode = true; })).toBe(false); h.batchMode = false;
    expect(call(() => { s.box.fillColor = color('#323456'); h.currentIndex = 1; })).toBe(false);
    expect(h.history).toHaveLength(3);
  });

  it('scene filters and the camera track count as changes (sweep v2)', () => {
    const s = studio(); const win: Record<string, unknown> = {};
    const filters: unknown[] = []; const cam: unknown[] = [];
    s.app.filterSystem = { exportForSave: () => filters.slice() };
    s.app.relationRegistry = { getCameraAnimationParams: () => (cam.length ? { keyframes: cam.slice() } : null) };
    probe(EFFECT_BEFORE_JS, s.app, win);
    filters.push({ type: 'grayscale', params: { intensity: 1 } });
    cam.push({ type: 'camera_animates', params: { keyframes: [{ time: 0, zoom: 1 }, { time: 2, zoom: 2 }] } });
    expect(probe(effectAfterJs([]), s.app, win).changed.sort()).toEqual(['camera', 'filters']);
  });
});

describe("a refusal carries the engine's own reason", () => {
  it('appends governor warnings to a generic refusal', async () => {
    const c = {
      connected: true, connect: async () => undefined,
      executeCode: async (code: string) => (code.includes('__ppEffect')
        ? { success: true, result: { ok: true, checked: [], changed: [], missing: [] } }
        : { success: true, result: { success: false, error: 'the studio refused the time_expression relation between item_1 and item_1.' },
            report: { warnings: ["unknown property 'opacty' — did you mean 'opacity'?"] } }),
    };
    const r = await handleToolCall('pinepaper_add_relation', { sourceId: 'item_1', targetId: 'item_1', relationType: 'time_expression', params: { property: 'opacty', expression: 't' } }, opts(c));
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("did you mean 'opacity'");
  });
});

describe('agent_export carries the studio build', () => {
  it('the emitted export reads app.buildId into the reply', async () => {
    const { codeGenerator } = await import('../../types/code-generator.js');
    const code = codeGenerator.generateAgentExport({ format: 'png', platform: 'auto' } as never);
    expect(code).toContain('result.studioBuild = app.buildId');
  });
});
