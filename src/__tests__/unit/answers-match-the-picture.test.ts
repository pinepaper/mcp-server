/** What a question, a picture or an export answers is what the page shows. The page code runs here against small stand-ins for the studio. */
import { describe, expect, it } from 'bun:test';
import { rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { codeGenerator, generateQueryMutationsCode } from '../../types/code-generator.js';
import { shownSecond } from '../../browser/puppeteer-controller.js';
import { CAPTURE_GRAPH_CODE } from '../../ontology/live-graph.js';
import { checkContrast } from '../../utils/a11y.js';
import { handleToolCall } from '../../tools/handlers.js';

type Any = Record<string, any>;

/** Runs page code as the browser does and gives back its last value. */
async function run(code: string, app: Any, more: Any = {}): Promise<Any> {
  const win: Any = { app, ...(more.window ?? {}) };
  const names = { app, window: win, globalThis: win, ...more };
  const AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
  const at = code.lastIndexOf('\n(') >= 0 && !/^\s*(\/\/[^\n]*\n)*\(/.test(code) ? code.lastIndexOf('\n(') + 1 : code.search(/^\(/m);
  return await new AsyncFunction(...Object.keys(names), `${code.slice(0, at)}return ${code.slice(at)}`)(...Object.values(names));
}

/** A studio with one ball that moves 100 px a second, a clock that goes on by itself, and a transport. */
function moving(over: Any = {}): Any {
  let now = 0;
  const ball = { x: 0 };
  const app: Any = {
    ball, playbackTime: 0, isPlayingKeyframes: true, isAnimationPaused: false, keyframeDuration: 10, keyframeLoop: true, start: 0,
    keyframeItems: new Set([ball]),
    transport: { isPaused: false, requestPlay() { this.isPaused = false; this.on = true; }, requestEnd() { this.on = false; } },
    wrap: (t: number) => (app.keyframeLoop && app.keyframeDuration ? t % app.keyframeDuration : t),
    setPlaybackTime(t: number) { app.playbackTime = t; ball.x = 100 * t; },
    sceneAt(t: number) { app.setPlaybackTime(app.wrap(t)); },
    setProgress(p: number) { const t = p * app.keyframeDuration; app.setPlaybackTime(t); return t; },
    pauseKeyframeTimeline() { app.isPlayingKeyframes = false; app.isAnimationPaused = true; app.transport.isPaused = true; },
    resumeKeyframeTimeline() { app.isPlayingKeyframes = true; app.isAnimationPaused = false; app.transport.isPaused = false; app.start = now - app.playbackTime; },
    playKeyframeTimeline(d: number, loop: boolean) { app.keyframeDuration = d; app.keyframeLoop = loop; app.resumeKeyframeTimeline(); },
    stopKeyframeTimeline() { app.pauseKeyframeTimeline(); app.playbackTime = 0; },
    /** Lets `s` seconds go by, as the frame loop does. */
    pass(s: number) { now += s; if (app.isPlayingKeyframes) app.setPlaybackTime(app.wrap(now - app.start)); },
    ...over,
  };
  return app;
}

describe('a seek holds', () => {
  for (const deterministic of [false, true]) {
    it(`stands at the second asked for a moment later (deterministic: ${deterministic})`, async () => {
      const app = moving();
      app.pass(0.5);
      const r = await run(codeGenerator.generatePlayTimeline('seek', undefined, undefined, 2, deterministic), app);
      expect(r).toMatchObject({ success: true, time: 2, held: true });
      app.pass(3);
      expect(app.ball.x).toBe(200);
    });
  }

  it('goes on from there with its own length and loop', async () => {
    const app = moving();
    await run(codeGenerator.generatePlayTimeline('seek', undefined, undefined, 6), app);
    const r = await run(codeGenerator.generatePlayTimeline('play'), app);
    expect(r).toMatchObject({ success: true, resumed: true, from: 6, duration: 10, loop: true });
    app.pass(1);
    expect(app.ball.x).toBe(700);
  });

  it('gives loops and relations back on a page without a timeline', async () => {
    const app = moving({ isPlayingKeyframes: false, keyframeDuration: 0, keyframeItems: new Set() });
    await run(codeGenerator.generatePlayTimeline('seek', undefined, undefined, 3), app);
    expect(app.transport.isPaused).toBe(true);
    await run(codeGenerator.generatePlayTimeline('play'), app);
    expect([app.transport.isPaused, app.isAnimationPaused, app.transport.on]).toEqual([false, false, false]);
  });

  it('holds at a share of the timeline too', async () => {
    const app = moving();
    const r = await run(codeGenerator.generatePlayTimeline('set_progress', undefined, undefined, undefined, undefined, { progress: 0.5 }), app);
    app.pass(2);
    expect([r.time, app.ball.x]).toEqual([5, 500]);
  });

  it('a page that is cleared goes on', () => {
    for (const code of [codeGenerator.generateClearCanvas(), codeGenerator.generateAgentReset({} as never), codeGenerator.generateLoadProject(false)]) expect(code).toContain('app.transport.isPaused) (() => {');
  });

  it('is the same in a batch, where pause is a pause', async () => {
    const batch = (operations: unknown[]) => codeGenerator.generateAgentBatchExecute({ operations } as never);
    expect(batch([{ type: 'play_timeline', action: 'pause' }])).toContain('app.pauseKeyframeTimeline()');
    expect(batch([{ type: 'play_timeline', action: 'pause' }])).not.toContain('setPlaybackTime(0)');
    expect(batch([{ type: 'play_timeline', action: 'seek', time: 3 }])).toContain('const t = 3;');
    expect(batch([{ type: 'play_timeline', action: 'rewind' }])).toContain('takes play, pause, stop, seek');
  });
});

describe('a picture shows the second it says', () => {
  const controller = (app: Any, shots: number[]) => {
    const window: Any = {};
    return {
      connected: true,
      lastScreenshotInfo: { method: 'frame' },
      executeCode: async (code: string) => ({ success: true, result: await run(code, app, { window }) }),
      takeScreenshot: async () => { app.pass(1); shots.push(app.ball.x); return 'iVBORw0KGgo='; },
    };
  };
  const reply = (r: Any) => JSON.parse(r.content.find((c: Any) => c.type === 'text').text).screenshot;

  it('with time: that second, and the page goes on as before', async () => {
    const app = moving(), shots: number[] = [];
    app.pass(1);
    const r = await handleToolCall('pinepaper_browser_screenshot', { time: 4 }, { browserController: controller(app, shots) as never });
    expect(shots).toEqual([400]);
    expect(reply(r)).toMatchObject({ second: 4 });
    expect([app.isPlayingKeyframes, app.keyframeDuration, app.keyframeLoop]).toEqual([true, 10, true]);
    app.pass(1);
    expect(app.ball.x).toBe(200);
  });

  it('with time: a held page stays held', async () => {
    const app = moving(), shots: number[] = [];
    await run(codeGenerator.generatePlayTimeline('seek', undefined, undefined, 6), app);
    await handleToolCall('pinepaper_browser_screenshot', { time: 4 }, { browserController: controller(app, shots) as never });
    app.pass(2);
    expect([shots[0], app.ball.x]).toEqual([400, 600]);
  });

  it('without time: says the second it is, and that the page moves on', async () => {
    const app = { playbackTime: 2.04 }, was = (globalThis as Any).window;
    (globalThis as Any).window = { app, __ppShotAt: 2 };
    try {
      setTimeout(() => { app.playbackTime = 2.1; }, 5);
      expect(await shownSecond()).toMatchObject({ second: 2, moving: expect.any(String) });
      expect(await shownSecond()).toEqual({ second: 2.1 });
      app.playbackTime = 0;
      expect(await shownSecond()).toEqual({});
    } finally { (globalThis as Any).window = was; }
  });

  it('of a chain: the scene the film shows, and the open scene is back after it', async () => {
    const app = moving({ isPlayingKeyframes: false, keyframeLoop: false }), shots: number[] = [];
    let page = 'Blue';
    app.historyManager = { captureSnapshot: () => page, applySnapshot: (s: string) => { page = s; } };
    app.sceneManager = {
      sceneChain: [{}, {}], currentSceneId: 'b', scenes: new Map([['a', { name: 'Red' }], ['b', { name: 'Blue' }]]),
      hasRenderableChain: () => true,
      chainFrameAt: (t: number) => (t < 2 ? { sceneId: 'a', localTime: t, transition: null } : { sceneId: 'b', localTime: t - 2, transition: null }),
      loadSceneForRender: async (id: string) => { page = app.sceneManager.scenes.get(id).name; app.sceneManager.currentSceneId = id; },
    };
    const c = controller(app, shots), seen: string[] = [];
    const shot = c.takeScreenshot;
    c.takeScreenshot = async () => { seen.push(page); return shot(); };
    const r = await handleToolCall('pinepaper_browser_screenshot', { time: 0.5 }, { browserController: c as never });
    expect(seen).toEqual(['Red']);
    expect(reply(r)).toMatchObject({ second: 0.5, scene: 'Red' });
    expect([page, app.sceneManager.currentSceneId]).toEqual(['Blue', 'b']);
  });
});

/** A colour as the studio holds one. */
const colour = (hex: string, alpha = 1): Any => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return { red: r! / 255, green: g! / 255, blue: b! / 255, alpha, toCSS: () => (alpha === 1 ? hex : `rgba(${r},${g},${b},${alpha})`) };
};
const gradient = (...hexes: string[]): Any => ({ gradient: { radial: false, stops: hexes.map((h) => ({ color: colour(h) })) } });
const box = (x: number, y: number, width: number, height: number): Any => ({ x: x - width / 2, y: y - height / 2, width, height, center: { x, y }, contains: (p: Any) => Math.abs(p.x - x) <= width / 2 && Math.abs(p.y - y) <= height / 2 });
const item = (id: string, over: Any): Any => ({ className: 'Path', visible: true, opacity: 1, position: { x: 0, y: 0 }, bounds: box(0, 0, 100, 100), ...over, data: { registryId: id, ...(over.data ?? {}) } });
/** A page with these items, back to front. */
function page(items: Array<[string, string, Any]>, over: Any = {}): Any {
  const all = items.map(([id, type, it]) => ({ itemId: id, type, item: it }));
  return {
    playbackTime: 0, itemRegistry: { getAll: () => all, get: (id: string) => all.find((e) => e.itemId === id) },
    getItemById: (ref: string) => all.find((e) => e.itemId === ref || e.item.data.name === ref)?.item ?? null,
    getRelations: () => [], canvasEl: { style: { backgroundColor: 'rgb(255, 255, 255)' } }, getCanvasSize: () => ({ width: 800, height: 600 }), ...over,
  };
}

describe('a question is answered with what is on the page', () => {
  it('a page covered by a drawn background is not empty', async () => {
    const covered = await run(codeGenerator.generateQuery({ action: 'is_empty' } as never), page([], { patternGroup: { children: [{}, {}] }, config: { currentBackgroundGenerator: 'drawPattern' } }));
    expect(covered).toMatchObject({ empty: false, count: 0, backgroundDrawing: 'drawPattern' });
    expect(await run(codeGenerator.generateQuery({ action: 'is_empty' } as never), page([]))).toMatchObject({ empty: true });
  });

  it('an item answers with its id, words, colour and name', async () => {
    const app = page([['item_1', 'text', item('item_1', { className: 'PointText', content: 'Hello', fontSize: 60, fillColor: colour('#ef4444'), data: { name: 'title' } })]]);
    expect(await run(codeGenerator.generateQuery({ action: 'get_by_id', itemId: 'title' } as never), app)).toMatchObject({ itemId: 'item_1', type: 'text', name: 'title', content: 'Hello', fillColor: '#ef4444' });
  });

  it('what is invisible is not hit, and is named', async () => {
    const ghost = item('item_2', { opacity: 0 }), title = item('item_1', { data: { name: 'title' } });
    const app = page([['item_1', 'text', title], ['item_2', 'circle', ghost]], { hitTest: () => ({ item: ghost }), hitTestAll: () => [{ item: ghost }, { item: title }] });
    const paper = { Point: class {} };
    expect(await run(codeGenerator.generateQuery({ action: 'hit_test', x: 0, y: 0 } as never), app, { paper })).toMatchObject({ hit: { itemId: 'item_1', name: 'title' }, unseen: ['item_2'] });
    expect(await run(codeGenerator.generateQuery({ action: 'hit_test', x: 0, y: 0, all: true } as never), app, { paper })).toMatchObject({ count: 1, unseen: ['item_2'] });
  });

  it('a list says its second, the members of a group and the colours of a gradient', async () => {
    const a = item('item_1', { fillColor: gradient('#ef4444', '#facc15') });
    const app = page([['item_1', 'circle', a], ['item_2', 'group', item('item_2', { className: 'Group', children: [a, item('', { data: { registryId: undefined } })] })]], { playbackTime: 1.25, animatedItems: new Set([a]) });
    const r = await run(codeGenerator.generateGetItems(undefined, true), app);
    expect(r.atSeconds).toBe(1.25);
    expect(r.items[0].fillColor).toBe('linear gradient: #ef4444, #facc15');
    expect(r.items[1]).toMatchObject({ members: ['item_1'], parts: 2 });
    for (const type of ['image', 'group']) expect((await handleToolCall('pinepaper_get_items', { filter: { type } }, { executionMode: 'code' } as never)).isError).toBeFalsy();
  });

  it('a summary holds words, names and the camera, and no inner values of a relation', async () => {
    const app = page([['item_1', 'text', item('item_1', { className: 'PointText', content: 'Summer sale', fillColor: colour('#ef4444'), data: { name: 'title' } })]], {
      relationRegistry: { exportForSave: () => [{ fromId: 'item_1', toId: null, relation: 'camera_animates', params: { zoom: 2, _director: { shots: [1] } } }], _cameraAnimation: { params: { keyframes: [{ time: 0 }, { time: 3 }] } } },
    });
    const r = await run(codeGenerator.generateExportScene(), app);
    expect(r.items[0]).toMatchObject({ name: 'title', content: 'Summer sale' });
    expect(r.relations[0].params).toEqual({ zoom: 2 });
    expect(r.cameraMove).toEqual({ keys: 2, seconds: 3 });
  });

  it('a change counts, and is the assistant\'s', async () => {
    const touched: Any[] = [], it1 = item('item_1', {});
    const app = page([['item_1', 'circle', it1]], { historyManager: { saveState() {} }, modifyItem: () => true, touchItem: (i: Any, o: Any) => touched.push([i === it1, o]) });
    await run(`(async function() {\n${codeGenerator.generateModifyItem({ itemId: 'item_1', properties: { opacity: 0.5 } } as never).replace(/^\(\{/m, 'return ({')}\n})();`, app);
    expect(touched).toEqual([[true, { actor: 'agent', via: 'modify_item' }]]);
  });

  it('a photo is not offered a fill, nor a mask shape what it does not draw', async () => {
    const table = ['x', 'fillColor', 'strokeWidth', 'gain', 'zIndex'].map((name) => ({ name, interpolates: true, appliesTo: name === 'gain' ? 'audio' : 'any' }));
    const app = page([['item_1', 'image', item('item_1', { className: 'Raster' })], ['item_2', 'circle', item('item_2', {})]], { listAnimatableProperties: () => ({ properties: table }) });
    const names = async (id: string) => (await run(codeGenerator.generateListItemAnimatableProperties(id), app)).properties.map((p: Any) => p.name);
    expect(await names('item_1')).toEqual(['x', 'zIndex']);
    expect(await names('item_2')).toEqual(['x', 'fillColor', 'strokeWidth', 'zIndex']);
    const masks = await run(codeGenerator.generateGetAnimatableProperties(), {});
    for (const m of Object.values(masks) as Any[]) for (const dead of ['opacity', 'radiusX', 'radiusY', 'cornerRadius']) expect(m.properties).not.toContain(dead);
  });

  it('a series finds "color" and "position", writes colours as colours, and names what else moves the item', async () => {
    const raw = { toCSS: () => '#95639d' };
    const app = page([
      ['item_1', 'circle', item('item_1', { data: { keyframes: [{ time: 0, properties: { x: 1, y: 2, fillColor: raw } }] } })],
      ['item_2', 'circle', item('item_2', { data: { animationType: 'pulse' } })],
    ]);
    const ask = (id: string, p?: string) => run(generateQueryMutationsCode(id, p), app);
    expect((await ask('item_1', 'color')).series).toMatchObject({ fillColor: [{ value: '#95639d' }] });
    expect(Object.keys((await ask('item_1', 'position')).series)).toEqual(['x', 'y']);
    expect(await ask('item_1', 'rotation')).toMatchObject({ keyedProperties: ['x', 'y', 'fillColor'], why: expect.stringContaining('not keyed') });
    expect((await ask('item_2')).alsoMovedBy[0]).toContain('pulse');
  });
});

describe('a check judges what is seen', () => {
  const words = (over: Any = {}) => item('words', { className: 'PointText', content: 'Summer sale', fontSize: 110, fillColor: colour('#ffffff'), bounds: box(0, 0, 60, 20), ...over });
  const measure = async (items: Array<[string, string, Any]>, over: Any = {}) => {
    const app = page(items, { setPlaybackTime(t: number) { app.playbackTime = t; over.at?.(t); }, ...over });
    return await run(codeGenerator.generateAccessibilityCheck({ checks: ['contrast'] }), app, { document: {}, paper: undefined });
  };
  const white = { r: 255, g: 255, b: 255, a: 1 };

  it('white words on a pale gradient fail; on a gradient from white to black they are left to a picture', async () => {
    const pale = await measure([['sky', 'rectangle', item('sky', { fillColor: gradient('#ffffff', '#fde68a') })], ['words', 'text', words()]]);
    expect(checkContrast(pale.texts, white).failing[0]).toMatchObject({ id: 'words', against: 'item sky' });
    const mixed = await measure([['sky', 'rectangle', item('sky', { fillColor: gradient('#ffffff', '#000000') })], ['words', 'text', words()]]);
    expect(checkContrast(mixed.texts, white)).toMatchObject({ failing: [], checked: 0, skipped: expect.arrayContaining([expect.objectContaining({ id: 'words' })]) });
  });

  it('words at a tenth of their strength fail, words that fade in are judged at full strength', async () => {
    const faint = await measure([['words', 'text', words({ fillColor: colour('#000000'), opacity: 0.1 })]]);
    expect(checkContrast(faint.texts, white).failing[0]).toMatchObject({ opacity: 0.1 });
    const it1 = words({ fillColor: colour('#000000'), data: { keyframes: [{ time: 0 }, { time: 2 }] } });
    const fading = await measure([['words', 'text', it1]], { at: (t: number) => { it1.opacity = Math.min(1, t / 2); } });
    expect(checkContrast(fading.texts, white)).toMatchObject({ failing: [], checked: 1 });
  });

  it('a curtain that has faded away is not what the words stand on', async () => {
    const r = await measure([['curtain', 'rectangle', item('curtain', { fillColor: colour('#000000'), opacity: 0 })], ['words', 'text', words({ fillColor: colour('#111827') })]]);
    expect(checkContrast(r.texts, white).failing).toEqual([]);
  });

  it('looks at the whole length of the scene, to its end', async () => {
    const it1 = words({ data: { keyframes: Array.from({ length: 100 }, (_, i) => ({ time: i / 10 })) } });
    const seen: number[] = [];
    const r = await measure([['words', 'text', it1]], { at: (t: number) => { seen.push(t); } });
    expect(r.duration).toBe(9.9);
    expect(Math.max(...seen)).toBe(9.9);
    expect(r.sampledTimes).toBeLessThanOrEqual(60);
  });

  it('the studio is handed the page colour in the form it reads', async () => {
    const app: Any = { exportPageColor: () => 'rgb(15, 23, 42)', lintScene: () => ({ warnings: [{ saw: app.exportPageColor() }] }) };
    const paper = { Color: class { alpha = 1; toCSS() { return '#0f172a'; } } };
    const own = app.exportPageColor;
    const r = await run(codeGenerator.generateLintScene({} as never), app, { paper });
    expect(r.warnings).toEqual([{ saw: '#0f172a' }]);
    expect(app.exportPageColor).toBe(own);
  });
});

describe('an export is what was asked for', () => {
  /** A studio that can draw stills, and tells what stood behind the picture while it was drawn. */
  const studio = (over: Any = {}): Any => {
    const app: Any = {
      canvasSize: { width: 816, height: 1056 }, canvasEl: { style: { backgroundColor: 'rgb(253, 230, 138)' } }, playbackTime: 0,
      getCanvasSize: () => app.canvasSize, setPlaybackTime(t: number) { app.playbackTime = t; }, sceneAt(t: number) { app.playbackTime = t; },
      _blendBgRect: { fillColor: 'the page colour' }, drew: [] as Any[],
      exportEngine: { exportPNG: async (o: Any) => { app.drew.push({ behind: app._blendBgRect.fillColor, at: app.playbackTime, page: app.page, ...o }); return { dataUrl: 'data:image/png;base64,iVBORw0KGgo=', width: 816, height: 1056 }; } },
      exportAnimatedSVG: () => '<svg><animate/></svg>', ...over,
    };
    return app;
  };
  const still = (app: Any, args: Any) => run(codeGenerator.generateAgentExport({ platform: 'auto', ...args } as never), app, { document: { querySelector: () => null }, requestAnimationFrame: (f: () => void) => setTimeout(f, 0) });

  it('transparent: true leaves the page colour out, and puts it back', async () => {
    const app = studio();
    expect(await still(app, { format: 'png', transparent: true, time: 0 })).toMatchObject({ success: true });
    expect([app.drew[0].behind, app._blendBgRect.fillColor]).toEqual([null, 'the page colour']);
    await still(app, { format: 'png', time: 0 });
    expect(app.drew[1].behind).toBe('the page colour');
  });

  it('a still of a chain is the scene the film shows at that second', async () => {
    const app = studio({ page: 'Blue', historyManager: { captureSnapshot: () => app.page, applySnapshot: (s: string) => { app.page = s; } } });
    app.sceneManager = {
      sceneChain: [{}, {}], currentSceneId: 'Blue', scenes: new Map(), hasRenderableChain: () => true,
      chainFrameAt: (t: number) => ({ sceneId: t < 2 ? 'Red' : 'Blue', localTime: t % 2, transition: null }), loadSceneForRender: async (id: string) => { app.page = id; },
    };
    const r = await still(app, { format: 'png', time: 0.5 });
    expect(app.drew[0]).toMatchObject({ page: 'Red', at: 0.5 });
    expect(r).toMatchObject({ time: 0.5, stillTimeNote: expect.stringContaining('"Red"') });
    expect(app.page).toBe('Blue');
    // The same when the platform picks the format.
    await still(app, { platform: 'instagram', time: 0.5 });
    expect(app.drew[1]).toMatchObject({ page: 'Red' });
  });

  it('an animated png keeps the colour of a page that has one', () => {
    const code = (args: Any) => codeGenerator.generateAgentExport({ platform: 'auto', format: 'apng', ...args } as never);
    expect(code({})).toContain('transparent: !__coloured');
    expect(code({ transparent: true })).toContain('transparent: true');
    expect(code({ transparent: true })).not.toContain('__coloured');
  });

  it('a moving svg says that time has no part in it', async () => {
    const r = await still(studio(), { format: 'svg', time: 2 });
    expect(r.stillTimeNote).toContain('plays from its start');
    expect(r.time).toBeUndefined();
  });

  it('an ad is saved under the name asked for', async () => {
    const controller = { connected: true, connect: async () => undefined, executeCode: async () => ({ success: true, result: { success: true, format: 'html5-ad', platform: 'auto', adPage: '<!doctype html><html><head></head><body></body></html>', adSize: { width: 300, height: 250 }, cta: null, backupImage: 'data:image/png;base64,iVBORw0KGgo=', fidelity: { warnings: [] } } }) };
    const out = await handleToolCall('pinepaper_agent_export', { format: 'html5-ad', outputPath: 'ads-test/banner.zip' }, { executeInBrowser: true, browserController: controller, executionMode: 'puppeteer' } as never);
    const text = (out.content[0] as Any).text as string;
    expect(text).toMatch(/zip: \S+ads-test\/banner\.zip/);
    expect(text).toMatch(/backupImage: \S+ads-test\/banner_backup\.png/);
    rmSync(dirname(/zip: (\S+)/.exec(text)![1]!), { recursive: true, force: true });
  });
});

describe('a moving scene goes to a platform as a film', () => {
  const asked = async (args: Any, moves: boolean, seconds = 6) => {
    const codes: string[] = [];
    const browserController = { connected: true, connect: async () => undefined, exportStatus: async () => null, executeCode: async (code: string) => {
      if (code.includes('Does the scene move')) return { success: true, result: { moves, seconds } };
      codes.push(code);
      return { success: true, result: { success: false, error: 'stopped here' } };
    } };
    await handleToolCall('pinepaper_agent_export', { allowStaleBuild: true, ...args }, { executeInBrowser: true, browserController, executionMode: 'puppeteer', staleBuildChecked: true } as never);
    return /let format = "(\w+)"|const format = "(\w+)"/.exec(codes.find((c) => c.includes('Smart export')) ?? '')?.slice(1).find(Boolean) ?? codes.length;
  };
  it('mp4 or gif by the platform; a still scene, a second or a file name asks for a picture', async () => {
    expect(await asked({ platform: 'instagram' }, true)).toBe('mp4');
    expect(await asked({ platform: 'twitter' }, true)).toBe('gif');
    expect(await asked({ platform: 'instagram' }, false)).toBe('png');
    expect(await asked({ platform: 'instagram', time: 1 }, true)).toBe('png');
    expect(await asked({ platform: 'instagram', outputPath: 'a.png' }, true)).toBe('png');
    expect(await asked({ platform: 'instagram', format: 'png' }, true)).toBe('png');
  });
});

describe('the design document of a page', () => {
  it('holds how see-through a colour is, that there is no fill, and the spacing of letters', async () => {
    const live = page([
      ['item_1', 'rectangle', item('item_1', { fillColor: colour('#3b82f6', 0.3) })],
      ['item_2', 'text', item('item_2', { className: 'PointText', fillColor: null, strokeColor: colour('#ef4444'), letterSpacing: '30px' })],
      ['item_3', 'rectangle', item('item_3', { fillColor: { gradient: { stops: [{ color: colour('#ef4444') }, { color: colour('#ef4444', 0) }] } } })],
    ]);
    const node = (id: string, paint: Any, more: Any = {}) => ({ '@id': `pp:node/${id}`, 'pp:runtimeType': 'rectangle', 'pp:paint': paint, ...more });
    live.designGraph = { extractFromCanvas: () => ({}), toJsonLd: () => ({ 'pp:nodes': [
      node('item_1', { fillColor: '#3b82f6' }), node('item_2', { strokeColor: '#ef4444' }, { 'pp:runtimeType': 'text', 'pp:text': { content: 'A' } }),
      node('item_3', { fillColor: { gradient: true, stops: [{ color: '#ef4444' }, { color: '#ef4444' }] } }),
    ] }) };
    const nodes = (await run(CAPTURE_GRAPH_CODE, live)).doc['pp:nodes'];
    expect(nodes[0]['pp:paint'].fillColor).toBe('rgba(59,130,246,0.3)');
    expect([nodes[1]['pp:paint'].fillColor, nodes[1]['pp:text'].letterSpacing]).toEqual(['transparent', '30px']);
    expect(nodes[2]['pp:paint'].fillColor.stops.map((s: Any) => s.color)).toEqual(['#ef4444', 'transparent']);
  });

  it('gives an empty page its size, and leaves a page with items as it is and says so', async () => {
    const doc = { '@type': 'pp:Template', 'pp:dimensions': { 'schema:width': 900, 'schema:height': 600 }, 'pp:nodes': [] };
    const build = async (items: Any[]) => {
      let size = { width: 1920, height: 1080 };
      const app = { itemRegistry: { getAll: () => items }, getCanvasSize: () => size, setCanvasSize: (s: typeof size) => { size = s; }, instantiateOntology: async () => ({ itemIds: [], diagnostics: [] }) };
      const r = await run(codeGenerator.generateInstantiateOntology({ doc } as never), app);
      return [size.width, r.canvas.width, r.warning];
    };
    expect(await build([])).toEqual([900, 900, undefined]);
    expect(await build([{ itemId: 'item_1', item: {} }])).toEqual([1920, 1920, expect.stringContaining('900x600')]);
  });

  it('an open scene gets no score, and a still definition is not marked down for standing still', async () => {
    const ask = async (args: Any, result?: Any) => JSON.parse(((await handleToolCall('pinepaper_validate_design', args, { executeInBrowser: true, executionMode: 'puppeteer', staleBuildChecked: true, browserController: { connected: true, connect: async () => undefined, executeCode: async () => ({ success: true, result }) } } as never)).content[0] as Any).text);
    const open = await ask({}, { success: true, doc: { 'pp:nodes': [{ '@id': 'pp:node/item_1', 'pp:runtimeType': 'text', 'pp:text': { content: 'A' } }] } });
    expect(open).toMatchObject({ quality: null, qualityNote: expect.stringContaining('no score') });
    const still = await ask({ definition: { id: 'a', name: 'A', category: 'social', data: { items: [{ id: 't', type: 'text', content: 'A', x: 1, y: 1 }] } } });
    expect(still.quality.note).toContain('nothing in it moves');
    expect(still.quality.dimensions.animationDesign).toBeUndefined();
  });
});
