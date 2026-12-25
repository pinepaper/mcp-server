/** A still is not the empty page before anything has come onto it, unless that second was asked for, and then the reply says so. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';

type Any = Record<string, any>;

/** Runs page code as the browser does and gives back its last value. */
async function run(code: string, app: Any, win: Any = { app }, paper: Any = { Rectangle: class {} }): Promise<Any> {
  const names: Any = { app, window: win, globalThis: win, paper, document: { querySelector: () => null }, requestAnimationFrame: (f: () => void) => setTimeout(f, 0) };
  const AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
  const at = /^\s*(\/\/[^\n]*\n)*\(/.test(code) ? code.search(/^\(/m) : code.lastIndexOf('\n(') + 1;
  return await new AsyncFunction(...Object.keys(names), `${code.slice(0, at)}return ${code.slice(at)}`)(...Object.values(names));
}

type Part = { from?: number; to?: number; x?: number; size?: [number, number]; keys?: number[] };
/** A page of 1000 x 1000 whose parts are there from one second to another, and a studio that keeps the second of every still. */
function page(parts: Part[], over: Any = {}): Any {
  const items = parts.map((p, i) => {
    const [width, height] = p.size ?? [200, 50], x = p.x ?? 500;
    const bounds = { x: x - width / 2, y: 500 - height / 2, width, height, center: { x, y: 500 } };
    return { className: 'Path', visible: true, opacity: 1, bounds, contains: () => true, fillColor: { alpha: 1 }, data: { registryId: `item_${i + 1}`, keyframes: (p.keys ?? []).map((time) => ({ time })) }, part: p } as Any;
  });
  const at = (t: number) => { app.playbackTime = t; items.forEach((it) => { it.visible = t >= (it.part.from ?? 0) && t < (it.part.to ?? Infinity); }); };
  const app: Any = {
    canvasSize: { width: 1000, height: 1000 }, playbackTime: 0, stills: [] as number[], getCanvasSize: () => app.canvasSize, sceneAt: at, setPlaybackTime: at,
    itemRegistry: { getAll: () => items.map((item) => ({ itemId: item.data.registryId, item })) }, exportPageColor: () => '#ffffff',
    exportEngine: { analyzeComplexity: () => ({}), exportPNG: async (o: Any) => { app.stills.push(o.time ?? app.playbackTime); return { dataUrl: 'data:image/png;base64,AA', width: 1000, height: 1000 }; } },
    ...over,
  };
  at(app.playbackTime);
  return app;
}
const still = async (app: Any, args: Any = {}) => { const r = await run(codeGenerator.generateAgentExport({ platform: 'auto', format: 'png', ...args } as never), app); return { at: app.stills[0], note: String(r.stillTimeNote ?? ''), time: r.time, stands: app.playbackTime }; };

describe('a still of a page that things come onto', () => {
  const coming: Part[] = [{ from: 0.5, keys: [0, 1] }, { from: 1.5, keys: [0.5, 2] }];

  it('shows the first second at which everything is there, and says which', async () => {
    const r = await still(page(coming));
    expect(r.at).toBeGreaterThanOrEqual(1.5);
    expect(r.at).toBeLessThan(2);
    expect(r).toMatchObject({ time: r.at, stands: 0, note: expect.stringContaining(`shows second ${r.at}`) });
  });

  it('what lies under the whole page is no thing that comes', async () => {
    expect((await still(page([{ size: [1000, 1000] }, ...coming]))).at).toBeGreaterThanOrEqual(1.5);
  });

  it('things that wait beside the page have not come, and things that have left again are not what is shown', async () => {
    const r = await still(page([{ from: 1, to: 3, keys: [0, 4] }]));
    expect([r.at >= 1, r.at < 3]).toEqual([true, true]);
    expect((await still(page([{ x: -400, keys: [0, 2] }]))).at).toBe(0);
  });

  /** A page whose one thing lies in a mask; `open(t)` is how much of its width the mask lets through, from its left or its right side. */
  const masked = (size: [number, number], open: (t: number) => number, right = false): Any => {
    const app = page([{ size, keys: [0, 2] }]), it = app.itemRegistry.getAll()[0].item, all = it.bounds, clip: Any = { className: 'Path', clipMask: true, visible: true, opacity: 1, data: {}, contains: () => false };
    Object.defineProperty(clip, 'bounds', { get: () => { const width = all.width * open(app.playbackTime); return { x: right ? all.x + all.width - width : all.x, y: all.y, width, height: all.height }; } });
    app.itemRegistry.getAll = () => [{ itemId: 'item_1', item: { className: 'Group', visible: true, opacity: 1, bounds: all, data: it.data, children: [clip, it] } }];
    return app;
  };

  it('what a mask lets through is on the page, though the middle of it is not', async () => {
    expect(await still(masked([600, 400], () => 0.2))).toMatchObject({ at: 0, note: '' });
    expect((await still(masked([600, 400], () => 0.2, true), { time: 2 })).note).toBe('');
    // A mask that is still shut lets nothing through.
    expect((await still(masked([600, 400], (t) => Math.min(1, t)))).at).toBe(1);
  });

  it('a photo as large as the page has come when it has opened, or faded in, and one that lies there from the start is the page', async () => {
    expect((await still(masked([1000, 1000], (t) => Math.min(1, t / 1.5)))).at).toBe(1.5);
    expect((await still(page([{ size: [1000, 1000], from: 1, keys: [0, 2] }]))).at).toBe(1);
    expect(await still(page([{ size: [1000, 1000], keys: [0, 2] }]))).toMatchObject({ at: 0, note: '' });
    // A sheet that covers everything later on is not what the page was about.
    expect((await still(page([{ from: 0.5, keys: [0, 4] }, { size: [1000, 1000], from: 3 }]))).at).toBeLessThan(1);
  });

  it('words under a mask have come when they have faded in, and not when the mask is open', async () => {
    const app = page([{ from: 1.9, keys: [0, 0.8] }]);
    app.itemRegistry.getAll()[0].item.data.contentKeyframes = [{ time: 0 }, { time: 2 }];
    expect((await still(app)).at).toBeGreaterThanOrEqual(1.9);
  });

  it('the picture has come to rest: a fade is over, and what jumped too far is back', async () => {
    const grown = async (size: (t: number) => number): Promise<number> => {
      const app = page([{ from: 0.1, keys: [0, 2] }]), it = app.itemRegistry.getAll()[0].item, box = it.bounds;
      Object.defineProperty(it, 'bounds', { get: () => ({ ...box, width: 200 * size(app.playbackTime) }) });
      return (await still(app)).at;
    };
    expect(await grown((t) => Math.min(1, 0.9 + t / 20))).toBe(2);
    expect(await grown((t) => (t < 1 ? 0.1 + t * 1.2 : t < 1.5 ? 1.3 - (t - 1) * 0.6 : 1))).toBe(1.5);
    // What never rests is shown as full as it gets.
    expect(await grown((t) => 1 - Math.abs(t - 1) * 0.5)).toBe(1);
  });

  it('a page whose movement has no end that is written down is looked through too', async () => {
    const app = page([{ from: 2 }]);
    app.itemRegistry.getAll()[0].item.data.animationType = 'typewriter';
    expect((await still(app)).at).toBe(2);
  });

  it('its first moment stays where something is there, and where nothing ever comes', async () => {
    expect((await still(page([{ keys: [0, 2] }, { from: 1 }]))).at).toBe(0);
    expect(await still(page([]))).toMatchObject({ at: 0, note: '' });
  });

  it('a second that was asked for, or where somebody held the page, is kept, and that it is empty is said', async () => {
    for (const r of [await still(page(coming), { time: 0 }), await still(page(coming, { playbackTime: 0.2 }))]) {
      expect(r.at).toBeLessThan(0.5);
      expect(r.note).toMatch(/only the background is there at second 0(\.2)?.*everything is there at second 1\.[5-9]/i);
    }
    expect((await still(page(coming), { time: 1.8 })).note).toBe('');
  });
});

/**
 * Two scenes of 2 s, the second one fading in for 1 s, and the parts of the studio's chain that a look touches. Whatever takes a picture
 * while a chain plays stops it, and the page before a look comes back from a snapshot, which starts a playing chain again.
 */
function chained(over: Any = {}): Any {
  const app = page([{}], { drew: [] as string[], on: 'Blue' });
  const sm: Any = {
    sceneChain: [{ sceneId: 'Red', duration: 2000 }, { sceneId: 'Blue', duration: 2000 }], scenes: new Map([['Red', { name: 'Red' }], ['Blue', { name: 'Blue' }]]),
    currentSceneId: 'Blue', chainIndex: 2, chainLoop: undefined, isPlayingChain: false, _chainHeld: null, _chainToken: 7, log: [] as string[],
    hasRenderableChain: () => true,
    chainFrameAt: (t: number) => (t < 2 ? { sceneId: 'Red', localTime: t, transition: null } : { sceneId: 'Blue', localTime: t - 2, transition: t < 3 ? { progress: t - 2 } : null }),
    loadSceneForRender: async (id: string) => { app.on = id; sm.currentSceneId = id; },
    stopChain() { sm.isPlayingChain = false; sm._chainHeld = null; sm.log.push('stopped'); },
    holdChain() { if (!sm.isPlayingChain || sm._chainHeld) return false; sm._chainHeld = { token: 7, chainRemaining: 800 }; return true; },
    releaseChain() { if (!sm._chainHeld || !sm.isPlayingChain) return false; sm.log.push(`goes on with ${sm._chainHeld.chainRemaining}`); sm._chainHeld = null; return true; },
    ...over,
  };
  Object.assign(app, {
    _initialized: new Set(['sceneManager']), sceneManager: sm, isPageTransparent: () => false, _frameCapture: () => undefined, captureFrameDataURL: (o: Any) => { app.drew.push(`${app.on} at ${app.playbackTime} ${o?.scale ?? ''}`); return 'data:image/png;base64,QQ=='; },
    historyManager: {
      captureSnapshot: () => ({ on: app.on, scene: sm.currentSceneId, playing: sm.isPlayingChain, loop: sm.chainLoop !== false }),
      applySnapshot(s: Any) { app.on = s.on; sm.currentSceneId = s.scene; sm.chainLoop = s.loop; if (s.playing) sm.log.push('starts again'); },
    },
    captureFramesAt: () => [],
    async captureFramesAtAsync(times: number[], o: Any) {
      if (sm.isPlayingChain) sm.stopChain();
      const was = app.historyManager.captureSnapshot(), out = [];
      for (const t of times) { const f = sm.chainFrameAt(t); if (f.transition) { app.on = 'Red'; app.sceneAt(1.97); o.capture({}); } app.on = f.sceneId; app.sceneAt(f.localTime); out.push(f.transition ? 'data:image/png;base64,Qk9USA==' : o.capture({})); }
      app.historyManager.applySnapshot(was);
      return out;
    },
  });
  return app;
}
const chainStill = async (app: Any, args: Any): Promise<Any> => run(codeGenerator.generateAgentExport({ platform: 'auto', format: 'png', ...args } as never), app);

describe('a still inside a cut that blends is the picture of the film', () => {
  it('both scenes are in it, and outside the cut the one that shows', async () => {
    const inside = await chainStill(chained(), { time: 2.5 }), after = await chainStill(chained(), { time: 3.5 });
    expect(inside.data).toBe('data:image/png;base64,Qk9USA==');
    expect(inside.stillTimeNote).toContain('"Blue" at its own second 0.5, still blending with the scene before it, as in the film');
    expect(after.data).toBe('data:image/png;base64,AA');
  });

  it('where it cannot be both, the reply says that it is the new scene alone', async () => {
    const r = await chainStill(Object.assign(chained(), { renderRegionToDataURL: () => 'data:image/png;base64,AA' }), { time: 2.5, region: { x: 0, y: 0, width: 100, height: 100 } });
    expect(String(r.stillTimeNote)).toContain('shows the new scene alone');
  });
});

describe('a look at a chain leaves it as it was', () => {
  const looks: Array<[string, () => string, boolean]> = [
    ['a still', () => codeGenerator.generateAgentExport({ platform: 'auto', format: 'png', time: 2.5 } as never), false],
    ['captured frames', () => codeGenerator.generateCaptureFrames({ times: [0, 2.5] }), false],
    ['a held page for a screenshot', () => codeGenerator.generateHoldForShot(2.5), true],
  ];
  for (const [name, code, held] of looks) {
    it(`${name}: one that plays goes on with what was left of its scene, and one that ends still ends`, async () => {
      for (const playing of [true, false]) {
        const app = chained({ isPlayingChain: playing }), win: Any = { app };
        await run(code(), app, win);
        if (held) await win.__ppShotBack();
        expect(app.sceneManager.log).toEqual(playing ? ['goes on with 800'] : []);
        expect([app.on, app.sceneManager.currentSceneId, app.sceneManager.isPlayingChain, app.sceneManager.chainLoop]).toEqual(['Blue', 'Blue', playing, undefined]);
      }
    });
  }

  it('also when the picture cannot be made, by a studio without the call or by one that throws', async () => {
    const half = 'rgba(0, 0, 255, 0.5)';
    for (const broken of [{ setPlaybackTime: undefined }, { sceneAt: () => { throw new Error('no such second'); }, sceneManagerless: true }] as Any[]) {
      const app = Object.assign(chained({ isPlayingChain: true, hasRenderableChain: () => !broken.sceneManagerless }), broken, { canvasEl: { style: { backgroundColor: half } } });
      const paper = { Color: class { red = 0; green = 0; blue = 1; alpha = 0.5; toCSS() { return '#8080ff'; } }, Rectangle: class {} };
      const code = codeGenerator.generateAgentExport({ platform: 'auto', format: 'jpg', time: 1 } as never);
      const reply = await run(code, app, { app }, paper).catch((e: Error) => ({ success: false, error: e.message }));
      expect(reply.success).toBe(false);
      expect([app.sceneManager.isPlayingChain, app.sceneManager.log, app.canvasEl.style.backgroundColor]).toEqual([true, ['goes on with 800'], half]);
    }
  });

  it('and a screenshot of a second whose scene cannot be opened, or that cannot be taken', async () => {
    const app = chained({ isPlayingChain: true, loadSceneForRender: async () => { throw new Error('no such scene'); } }), win: Any = { app };
    await expect(run(codeGenerator.generateHoldForShot(2.5), app, win)).rejects.toThrow('no such scene');
    expect([app.sceneManager.isPlayingChain, app.sceneManager.log, win.__ppShotBack]).toEqual([true, ['goes on with 800'], undefined]);

    const sent: string[] = [];
    const controller = { connected: true, executeCode: async (code: string) => { sent.push(code); return { success: true, result: { ok: true } }; }, takeScreenshot: async () => { throw new Error('the browser is gone'); } };
    await handleToolCall('pinepaper_browser_screenshot', { time: 1 }, { browserController: controller as never }).catch(() => undefined);
    expect(sent.some((c) => c.includes('window.__ppShotBack()'))).toBe(true);
  });
});
