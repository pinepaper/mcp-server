/** A film is called a film, a still a still, and both are looked at and filmed for as long as they last. The page code runs against small stand-ins. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';

type Any = Record<string, any>;

/** Runs page code as the browser does and gives back its last value. */
async function run(code: string, app: Any): Promise<Any> {
  const AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
  const at = code.search(/^\(/m);
  return await new AsyncFunction('app', 'window', 'paper', `${code.slice(0, at)}return ${code.slice(at)}`)(app, { app }, undefined);
}

/** A page with these items. `picture(t)` is what is drawn at second t; without it every second looks the same. */
function page(items: Any[], over: Any = {}): Any {
  const app: Any = {
    canvasSize: { width: 1920, height: 1080 }, playbackTime: 0, getCanvasSize: () => app.canvasSize, asked: [] as number[],
    itemRegistry: { getAll: () => items.map((data, i) => ({ itemId: `item_${i + 1}`, type: 'text', item: { className: 'PointText', data } })) },
    exportEngine: { analyzeComplexity: () => ({}), exportFidelity: () => ({ warnings: [] }) },
    exportPageColor: () => '#ffffff', sceneAt(t: number) { app.playbackTime = t; }, setPlaybackTime(t: number) { app.playbackTime = t; },
    picture: () => 'the same', captureFrameDataURL: () => `data:image/png;base64,${app.picture(app.playbackTime)}`,
    async captureFramesAtAsync(times: number[], o: Any) { app.asked.push(...times); return times.map((t, i) => { app.sceneAt(t); return o.capture({}, t, i); }); },
    ...over,
  };
  return app;
}
const analyze = (app: Any) => run(codeGenerator.generateAgentAnalyze({} as never), app);
const endJob = (app: Any) => run(codeGenerator.generateAgentEndJob({} as never), app);
const doesItMove = (app: Any) => run(codeGenerator.generateDoesItMove(), app);

describe('what moves without keyframes is a film', () => {
  const count = { counter: { from: 0, to: 100, start: 1, duration: 3 } };
  const lines = { kind: 'captionTrack', captionTrackSpec: { segments: [{ start: 0, end: 2 }, { start: 2, end: 4 }, { start: 4, end: 6 }, { start: 6, end: 8 }] } };
  const cases: Array<[string, Any[], number]> = [
    ['a number that counts up', [count], 4],
    ['words that come and go', [{ bornAt: 0, ttl: 1.5 }, { bornAt: 2, ttl: 2 }], 4],
    ['words that come and stay, with a second to read them', [{ bornAt: 3 }], 4],
    ['captions', [lines], 8],
  ];
  for (const [name, items, seconds] of cases) {
    it(`${name}: advised as mp4 of ${seconds} s, and filmed for a platform`, async () => {
      const advice = await analyze(page(items));
      expect(advice.analysis.hasAnimations).toBe(true);
      expect(advice.recommendations[0]).toMatchObject({ format: 'mp4', duration: seconds });
      expect(await doesItMove(page(items))).toEqual({ moves: true, seconds });
    });
  }

  it('is looked at from its start to its end: a number on its last figure, words while they are still there', async () => {
    expect((await endJob(page([count]))).moments).toEqual([0.4, 1.6, 2.8, 4]);
    const spoken = (await endJob(page([lines]))).moments as number[];
    expect(spoken.map((t) => Math.floor(t / 2))).toEqual([0, 1, 2, 3]);
    expect(Math.max(...(await endJob(page([{ bornAt: 2, ttl: 2 }]))).moments)).toBeLessThan(4);
  });

  it('a number that stands and words that are always there are a still', async () => {
    for (const items of [[{ counter: { from: 7, to: 7, duration: 2 } }], [{ bornAt: 0 }], [{ counter: { decimals: 0 } }]]) {
      expect((await analyze(page(items))).recommendations[0].format).toBe('png');
    }
  });
});

describe('where nothing says whether it moves, the picture decides', () => {
  const drawnByCallback = { _onFrameCallbacks: new Map([['icon', () => undefined]]) };

  it('a page that is drawn every frame and looks the same is a still', async () => {
    const r = await analyze(page([{}], drawnByCallback));
    expect(r.analysis).toMatchObject({ hasAnimations: false, animationTypes: [] });
    expect(await doesItMove(page([{}], drawnByCallback))).toMatchObject({ moves: false });
  });

  it('one that changes is a film, also when nothing here knows why', async () => {
    const picture = (t: number) => String(t);
    expect((await analyze(page([{}], { picture }))).analysis).toMatchObject({ hasAnimations: true, animationTypes: ['drawn per frame'] });
    expect((await analyze(page([{}], { picture, ...drawnByCallback }))).recommendations[0].format).toBe('mp4');
  });

  it('a face that blinks is a film, though no look falls on a blink; one that holds a smile is a still', async () => {
    const face = (params: Any) => page([{ associations: { expresses: [{ target: null, params }] } }]);
    expect((await analyze(face({ expression: 'blink', interval: 3 }))).analysis.animationTypes).toEqual(['expresses']);
    expect((await analyze(face({ expression: 'smile' }))).analysis.hasAnimations).toBe(false);
  });

  it('a page with keyframes is not drawn to find out, and the page stands where it stood', async () => {
    const keyed = page([{ keyframes: [{ time: 0 }, { time: 2 }] }]);
    await analyze(keyed);
    expect(keyed.asked).toEqual([]);
    const held = page([{}], { playbackTime: 1.5 });
    await analyze(held);
    expect([held.asked.length > 2, held.playbackTime]).toEqual([true, 1.5]);
  });

  it('a studio that cannot draw a frame is believed as before', async () => {
    const r = await analyze(page([{}], { ...drawnByCallback, captureFramesAtAsync: undefined }));
    expect(r.analysis.animationTypes).toEqual(['drawn per frame']);
  });
});

describe('a page that was cleared', () => {
  it('does not keep the length of the film before', () => {
    for (const code of [codeGenerator.generateClearCanvas(), codeGenerator.generateAgentReset({} as never), codeGenerator.generateAgentStartJob({} as never)]) expect(code).toContain('app.keyframeDuration = 0; app.keyframeLoop = false;');
  });
});

describe('a platform gets the whole film, and the reply says what it got', () => {
  /** Answers how long the scene is, and keeps the settings of the export that follows. */
  const asked = async (tool: string, args: Any, seconds: number): Promise<{ duration?: number; format?: string; note: string; reply: string }> => {
    const seen: Any = {};
    const browserController = { connected: true, connect: async () => undefined, exportStatus: async () => null, executeCode: async (code: string) => {
      if (code.includes('Does the scene move')) return { success: true, result: { moves: true, seconds } };
      if (!code.includes('Smart export')) return { success: true, result: code.includes('Batch') ? { success: true, results: [], itemIds: [], failedCount: 0 } : { success: true } };
      seen.format = /const format = "(\w+)"/.exec(code)?.[1];
      seen.duration = Number(/duration: ([\d.]+)/.exec(code)?.[1]);
      return { success: true, result: { success: true, format: seen.format, data: `data:video/${seen.format};base64,AAAA`, size: 3 } };
    } };
    const out = await handleToolCall(tool, { allowStaleBuild: true, ...args }, { executeInBrowser: true, browserController, executionMode: 'puppeteer', staleBuildChecked: true, saveToFile: true, noRecord: true } as never);
    const reply = out.content.map((c) => ('text' in c ? c.text : '')).join('\n');
    return { ...seen, note: /(?:FORMAT|LENGTH): (.*)|"(?:format|length)Note":\s*"((?:[^"\\]|\\.)*)"/.exec(reply)?.slice(1).find(Boolean) ?? '', reply };
  };
  const batch = (exp: Any) => ({ operations: [{ type: 'set_background', color: '#ffffff' }], export: exp });

  it('through a batch as long as on its own', async () => {
    expect(await asked('pinepaper_agent_export', { platform: 'instagram' }, 10)).toMatchObject({ format: 'mp4', duration: 10, note: expect.stringContaining('10 s, its own length') });
    expect(await asked('pinepaper_agent_batch_execute', batch({ platform: 'instagram' }), 10)).toMatchObject({ format: 'mp4', duration: 10, note: expect.stringContaining('10 s, its own length') });
    // A length that was asked for stays.
    expect(await asked('pinepaper_agent_batch_execute', batch({ platform: 'instagram', duration: 3 }), 10)).toMatchObject({ duration: 3 });
  });

  it('a film longer than its format takes is cut, and that is said', async () => {
    const gif = await asked('pinepaper_agent_export', { platform: 'twitter' }, 25);
    expect(gif).toMatchObject({ format: 'gif', duration: 15 });
    expect(gif.note).toContain('the scene is 25 s and a gif stops there. For all of it pass format "mp4" and duration: 25.');
    expect(gif.note).not.toContain('its own length');
    expect(await asked('pinepaper_agent_export', { platform: 'instagram' }, 90)).toMatchObject({ duration: 90, note: expect.stringContaining('90 s, its own length') });
  });

  it('a film picked by the name of its file is as long as its scene too', async () => {
    expect(await asked('pinepaper_agent_export', { platform: 'instagram', outputPath: 'length-test.mp4' }, 10)).toMatchObject({ format: 'mp4', duration: 10, note: 'an mp4 of 10 s, its own length.' });
  });

  it('one asked for by its format keeps the usual length, and what that leaves out is said', async () => {
    expect(await asked('pinepaper_agent_export', { format: 'mp4' }, 10)).toMatchObject({ duration: 5, note: expect.stringContaining('the scene is 10 s and this film stops at 5 s') });
    expect((await asked('pinepaper_agent_export', { format: 'mp4' }, 4)).note).toBe('');
    expect((await asked('pinepaper_agent_export', { format: 'mp4', duration: 5 }, 10)).note).toBe('');
  });

  it('a movement shorter than the shortest film is filmed', async () => {
    expect(await asked('pinepaper_agent_export', { platform: 'instagram' }, 0.3)).toMatchObject({ format: 'mp4', duration: 0.5, note: expect.stringContaining('of 0.5 s, the shortest there is') });
    expect((await asked('pinepaper_agent_export', { platform: 'instagram' }, 0)).note).toContain('of 5 s: nothing in it ends');
  });
});
