/** What an assistant is shown of a page is what an export of it gives. The page code runs here against small stand-ins for the studio. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { CaptureFramesInputSchema } from '../../types/schemas.js';
import { PinePaperBrowserController } from '../../browser/puppeteer-controller.js';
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

/** The browser's own drawing, which keeps what was painted: `[colour, x, y, width, height]` for a fill, `['picture', …]` for a picture. */
function browser(): Any {
  const painted: any[] = [];
  const context: Any = {
    fillStyle: '', font: '', fillRect: (...at: number[]) => { painted.push([context.fillStyle, ...at]); }, fillText() { /* the time on a tile */ },
    measureText: () => ({ width: 30 }), drawImage: (picture: Any, ...at: number[]) => { painted.push(['picture', ...at, picture.src]); },
  };
  return {
    painted,
    document: { createElement: () => ({ getContext: () => context, toDataURL: () => 'data:image/png;base64,c2hlZXQ=' }), querySelector: () => null },
    Image: class { naturalWidth = 640; naturalHeight = 360; onload?: () => void; private from = ''; get src() { return this.from; } set src(v: string) { this.from = v; queueMicrotask(() => this.onload?.()); } async decode() { /* at once */ } },
  };
}

/** A page as the studio holds it. `drew` tells of every picture what stood behind it and which second it shows. */
function studio(over: Any = {}): Any {
  const app: Any = {
    canvasSize: { width: 1280, height: 720 }, playbackTime: 0, page: '#ffffff', clear: false, drew: [] as Any[],
    getCanvasSize: () => app.canvasSize, itemRegistry: { getAll: () => [] },
    exportPageColor: () => app.page, isPageTransparent: () => app.clear,
    _blendBgRect: { fillColor: { alpha: 0 }, visible: true },
    setPlaybackTime(t: number) { app.playbackTime = t; }, sceneAt(t: number) { app.playbackTime = t; },
    _frameCapture: () => () => app.captureFrameDataURL(),
    captureFrameDataURL(o?: Any) { app.drew.push({ behind: app._blendBgRect?.fillColor, at: app.playbackTime, ...o }); return `data:image/png;base64,${app.drew.length}`; },
    async captureFramesAtAsync(times: number[], o: Any) { return times.map((t, i) => { app.sceneAt(t); return (o.capture ?? app._frameCapture(o))({}, t, i); }); },
    captureFramesAt() { throw new Error('the async one is there'); },
    ...over,
  };
  return app;
}
const sheet = (args: Any = {}) => codeGenerator.generateCaptureSheet(CaptureFramesInputSchema.parse({ times: [0, 2], sheet: { columns: 2, tileWidth: 640, format: 'png' }, ...args }));
const behind = (app: Any): unknown[] => app.drew.map((d: Any) => d.behind);

describe('the colour of the page is under every picture of it', () => {
  it('a page without a colour of its own is white in the sheet of a film, as in the film', async () => {
    const app = studio(), b = browser(), own = app._blendBgRect.fillColor;
    expect(await run(sheet(), app, b)).toMatchObject({ success: true, tiles: 2 });
    expect(behind(app)).toEqual(['#ffffff', '#ffffff']);
    // The page itself is as it was, and each tile stands on its page colour, not on the ground of the sheet.
    expect(app._blendBgRect).toEqual({ fillColor: own, visible: true });
    expect(b.painted.filter((p: any[]) => p[0] === '#ffffff' && p[3] === 640)).toHaveLength(2);
  });

  it('and in the picture at the end of a job, in captured frames and in a screenshot', async () => {
    const job = studio();
    await run(codeGenerator.generateAgentEndJob({} as never), job, browser());
    // The page is looked at in small before, to tell whether it moves; the last one is the picture that is shown.
    expect(job.drew.at(-1)).toMatchObject({ behind: '#ffffff', width: 1280 });

    const frames = studio();
    await run(codeGenerator.generateCaptureFrames({ times: [0, 1] }), frames, browser());
    expect(behind(frames)).toEqual(['#ffffff', '#ffffff']);

    const shown = studio(), g = globalThis as Any, was = g.window;
    const controller = new PinePaperBrowserController();
    (controller as unknown as Any).page = { evaluate: async (f: unknown, ...args: unknown[]) => { g.window = { app: shown }; try { return typeof f === 'string' ? await new Function(`return ${f}`)() : await (f as (...a: unknown[]) => unknown)(...args); } finally { g.window = was; } } };
    expect(await controller.takeScreenshot({ canvasOnly: true })).toBe('1');
    expect(shown.drew).toEqual([{ behind: '#ffffff', at: 0, format: 'png', width: 1280 }]);
  });

  it('a page with a colour is drawn as it stands', async () => {
    const own = { alpha: 1, red: 0 }, app = studio({ page: 'rgb(15, 23, 42)', _blendBgRect: { fillColor: own, visible: true } }), b = browser();
    await run(sheet(), app, b);
    expect(behind(app)).toEqual([own, own]);
    // A camera that looks past the edge of the page sees the page's colour there, as in the film.
    expect(b.painted.filter((p: any[]) => p[0] === 'rgb(15, 23, 42)')).toHaveLength(2);
  });

  it('a 3D world is the ground itself and is not painted over', async () => {
    const app = studio({ _world3d: {} }), own = app._blendBgRect.fillColor;
    await run(sheet(), app, browser());
    expect(behind(app)).toEqual([own, own]);
  });

  it('a page made transparent stays so in a still, and is white in a film, which has no see-through', async () => {
    const still = studio({ clear: true }), own = still._blendBgRect.fillColor;
    expect(await run(codeGenerator.generateAgentEndJob({} as never), still, browser())).toMatchObject({ pageNote: expect.stringContaining('transparent') });
    expect(still.drew.at(-1)).toMatchObject({ behind: own, width: 1280 });
    const film = studio({ clear: true });
    await run(sheet(), film, browser());
    expect(behind(film)).toEqual(['#ffffff', '#ffffff']);
  });

  it('the sheet of a film exported with its transparency shows it, and no page colour', async () => {
    const app = studio({ page: '#0f172a', _blendBgRect: { fillColor: { alpha: 1 }, visible: true } }), b = browser();
    await run(codeGenerator.generateCaptureSheet(CaptureFramesInputSchema.parse({ times: [0], sheet: { columns: 1, tileWidth: 640, format: 'png' } }), { transparent: true }), app, b);
    expect(behind(app)).toEqual([null]);
    expect(b.painted.some((p: any[]) => p[0] === '#0f172a')).toBe(false);
  });

  it('captured frames are handed to the studio as pictures, so a cut between two scenes is blended into them', async () => {
    const app = studio({ async captureFramesAtAsync(times: number[], o: Any) { return times.map((t, i) => { const p = o.capture({}, t, i); return typeof p === 'string' ? `${p}+blended` : p; }); } });
    const r = await run(codeGenerator.generateCaptureFrames({ times: [1, 2], includeDataUrls: true }), app, browser());
    expect(r.frames.map((f: Any) => [f.index, f.time, f.dataUrl])).toEqual([[0, 1, 'data:image/png;base64,1+blended'], [1, 2, 'data:image/png;base64,2+blended']]);
  });

  it('a studio that cannot draw a frame in a size of its own is asked for none', async () => {
    const app = studio({ _frameCapture: undefined });
    await run(sheet(), app, browser());
    expect(app.drew[0]).toEqual({ behind: '#ffffff', at: 0 });
  });
});

describe('the flash check looks at the film', () => {
  it('a page without a colour is white between two flashes, not what was drawn before', async () => {
    const app = studio({ canvasEl: { style: { backgroundColor: 'transparent' } } }), grounds: string[] = [];
    const ctx = { fillStyle: '', fillRect() { grounds.push(ctx.fillStyle); }, drawImage() { /* the frame */ }, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) };
    await run(codeGenerator.generateAccessibilityCheck({ checks: ['flash'], duration: 0.2, fps: 10 }), app, { document: { createElement: () => ({ getContext: () => ctx }) } });
    expect(new Set(grounds)).toEqual(new Set(['#ffffff']));
  });
});

/** The studio's colours, as far as a page needs them. */
class Color {
  red: number; green: number; blue: number; alpha = 1;
  constructor(a: string | number, g = 0, b = 0) {
    const n = typeof a === 'number' ? [a, g, b] : a.startsWith('#') ? [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) / 255) : (a.match(/[\d.]+/g) ?? []).map((v, i) => (i < 3 ? Number(v) / 255 : Number(v)));
    [this.red, this.green, this.blue] = n; this.alpha = n[3] ?? 1;
  }
  toCSS(): string { return '#' + [this.red, this.green, this.blue].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join(''); }
}

describe('a half transparent page colour', () => {
  const half = 'rgba(0, 0, 255, 0.5)', paper = { Color };
  const app = (): Any => studio({ page: half, _blendBgRect: { fillColor: { alpha: .5, half: true }, visible: true } });

  it('lies on white in a film, and is let through in a picture that has transparency', async () => {
    const film = app(), still = app();
    await run(sheet(), film, { ...browser(), paper });
    expect(behind(film)).toEqual(['#8080ff', '#8080ff']);
    expect(film._blendBgRect.fillColor).toEqual({ alpha: .5, half: true });
    await run(codeGenerator.generateCaptureFrames({ times: [0] }), still, { ...browser(), paper });
    expect(behind(still)).toEqual([{ alpha: .5, half: true }]);
  });

  it('is on the page as a full colour while a file without transparency is made, and comes back after it', async () => {
    const made = async (args: Any): Promise<unknown> => {
      const a = app(), at: unknown[] = [];
      const picture = (): string => { at.push([a.canvasEl.style.backgroundColor, a._blendBgRect.fillColor]); throw new Error('far enough'); };
      a.canvasEl = { style: { backgroundColor: half } }; a.syncBlendBackground = () => { a._blendBgRect.fillColor = a.canvasEl.style.backgroundColor; };
      a.exportEngine = new Proxy({}, { get: () => picture, has: () => true }); a.captureFrameDataURL = picture; a.videoExporter = a.exportEngine;
      await run(codeGenerator.generateAgentExport({ platform: 'auto', duration: 1, ...args } as never), a, { ...browser(), paper }).catch(() => undefined);
      return [at[0], a.canvasEl.style.backgroundColor];
    };
    for (const format of ['mp4', 'gif', 'webm', 'jpg', 'pdf']) expect([format, await made({ format })]).toEqual([format, [['#8080ff', '#8080ff'], half]]);
    for (const args of [{ format: 'png' }, { format: 'webm', transparent: true }]) expect([args, await made(args)]).toEqual([args, [[half, { alpha: .5, half: true }], half]]);
  });
});

describe('a screenshot of a second shows that second', () => {
  it('though the page goes on by itself before the next call reaches it', async () => {
    const app = studio(), win: Any = { app };
    const held = await run(codeGenerator.generateHoldForShot(3), app, { ...browser(), window: win });
    expect(app.drew).toEqual([{ behind: '#ffffff', at: 3, format: 'png', width: 1280 }]);
    // What the handler shows is the picture drawn there, not what the page has come to since.
    app.sceneAt(7);
    const controller = { connected: true, executeCode: async (code: string) => ({ success: true, result: code.includes('Hold the page') ? held : { ok: true } }), takeScreenshot: async () => 'bGF0ZXI=' };
    const reply = await handleToolCall('pinepaper_browser_screenshot', { time: 3 }, { browserController: controller as never });
    expect(reply.content.find((c) => c.type === 'image')).toMatchObject({ data: held.picture });
    const raw = await handleToolCall('pinepaper_browser_screenshot', { time: 3, fallback: false }, { browserController: controller as never });
    expect(raw.content.find((c) => c.type === 'image')).toMatchObject({ data: 'bGF0ZXI=' });
  });
});

describe('a look leaves the page where it stood', () => {
  const at = (t: number, over: Any = {}): Any => studio({ playbackTime: t, ...over });
  const looks: Array<[string, () => string]> = [
    ['captured frames', () => codeGenerator.generateCaptureFrames({ times: [3, 4] })],
    ['a sheet', () => sheet({ times: [3, 4] })],
    ['the end of a job', () => codeGenerator.generateAgentEndJob({} as never)],
  ];
  for (const [name, code] of looks) {
    it(`${name}: at the second it had reached, and playing when it played`, async () => {
      const resumed: number[] = [];
      const app = at(1.5, { isPlayingKeyframes: true, pauseKeyframeTimeline() { app.isPlayingKeyframes = false; }, resumeKeyframeTimeline() { app.isPlayingKeyframes = true; resumed.push(app.playbackTime); } });
      await run(code(), app, browser());
      expect([app.playbackTime, app.isPlayingKeyframes, [...new Set(resumed)]]).toEqual([1.5, true, [1.5]]);
    });
  }
});
