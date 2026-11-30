/**
 * agent_export { parallel: N } through the REAL tool path: handleToolCall -> exportParallelSegments -> real isolated
 * browser pages -> the real studio's exporter -> real ffmpeg. Opt-in (the package carries no studio):
 *
 *   PINEPAPER_TEST_STUDIO_DIR=<studio checkout with a built dist/> bun test src/__tests__/integration/parallel-export-real-studio.test.ts
 *
 * Without it, the describe block is registered as `todo`, so the run says so instead of passing silently.
 * What is asserted is what a person sees: the frames of the film. Per-frame hashes of a parallel export must equal the
 * single pass's (or the export must say, with a named reason, that it ran on one page, and then they equal it too).
 */
import { describe, it, expect, afterAll, beforeAll } from 'bun:test';
import type { Server } from 'node:http';
import { hasFfmpeg } from '../../tools/export-file-receipt.js';
import { getBrowserController, resetBrowserController, type PinePaperBrowserController } from '../../browser/puppeteer-controller.js';
import { handleToolCall } from '../../tools/handlers.js';
import { chromePath, realStudioDir, SCENES, serveStudio } from '../helpers/real-studio.js';

const dir = realStudioDir();
const ready = !!dir && !!chromePath();
const suite = ready ? describe : describe.todo;

type Res = { isError?: boolean; content?: Array<{ text?: string }>; structuredContent?: Record<string, any> };
type Captured = { startTime: number; hashes: unknown[] };

let server: Server | undefined;
let studioUrl = '';

/** Every export result a worker page returns, with the window it covered, in the order the windows tile. */
function spyOnWorkers(ctl: PinePaperBrowserController): Captured[] {
  const captured: Captured[] = [];
  const orig = ctl.withIsolatedStudioPage.bind(ctl);
  (ctl as any).withIsolatedStudioPage = (fn: (w: any) => Promise<unknown>) =>
    orig((worker: any) => fn({
      executeCode: async (code: string, shot?: boolean, opts?: unknown) => {
        const r = await worker.executeCode(code, shot, opts);
        const v = (r.result as any)?.video;
        const hashes = v?.frameHashes?.hashes;
        // one-frame boundary probes are not windows of the film
        if (Array.isArray(hashes) && hashes.length > 1) captured.push({ startTime: Number(v?.range?.startTime ?? 0), hashes });
        return r;
      },
    }));
  return captured;
}

/**
 * What the gate would see if the engine's own interaction callback were not counted (the first defect's fix on its own):
 * the old probe's callback count is read as 0. A probe that no longer reads it is untouched.
 */
function ignoreEngineCallbackCount(ctl: PinePaperBrowserController): void {
  const orig = ctl.executeCode.bind(ctl);
  (ctl as any).executeCode = (code: string, ...rest: unknown[]) =>
    orig(code.replace('(a._onFrameCallbacks && a._onFrameCallbacks.size) ? a._onFrameCallbacks.size : 0', '0'), ...(rest as []));
}

async function open(scene: keyof typeof SCENES, opts: { whatIfGateFixed?: boolean } = {}) {
  await resetBrowserController();
  const ctl = getBrowserController({ studioUrl, headless: true });
  await ctl.connect();
  const built = await ctl.executeCode(SCENES[scene], false, { bypassGovernor: true });
  expect(built.success).toBe(true);
  const captured = spyOnWorkers(ctl);
  if (opts.whatIfGateFixed) ignoreEngineCallbackCount(ctl);
  return { ctl, captured };
}

const EXPORT = { format: 'mp4', duration: 6, fps: 30 } as const;
const run = (ctl: PinePaperBrowserController, extra: Record<string, unknown>): Promise<Res> =>
  handleToolCall('pinepaper_agent_export', { ...EXPORT, ...extra }, { executeInBrowser: true, browserController: ctl }) as Promise<Res>;

let lastSingleDigest: string | undefined;
async function singlePassHashes(ctl: PinePaperBrowserController): Promise<unknown[]> {
  const r = await run(ctl, {});
  expect(r.isError).toBeFalsy();
  const h = r.structuredContent?.video?.frameHashes?.hashes;
  expect(Array.isArray(h) && h.length).toBe(180);
  lastSingleDigest = r.structuredContent?.file?.frameDigest;
  return h;
}

/** The film's per-frame hashes from whichever route made it. */
/** 'equal', or what differs, in a line (the hashes themselves are 60 strings a side). */
function diff(a: unknown[], b: unknown[]): string {
  if (a.length !== b.length) return `${a.length} frames against ${b.length}`;
  const k = a.findIndex((h, i) => h !== b[i]);
  return k < 0 ? 'equal' : `first differing frame ${k} of ${a.length} (${a.filter((h, i) => h !== b[i]).length} differ)`;
}

function filmHashes(r: Res, captured: Captured[]): unknown[] {
  if (r.structuredContent?.parallel?.workers > 1) {
    return [...captured].sort((a, b) => a.startTime - b.startTime).flatMap((c) => c.hashes);
  }
  return r.structuredContent?.video?.frameHashes?.hashes ?? [];
}
const text = (r: Res) => (r.content ?? []).map((c) => c.text ?? '').join('\n');

suite('agent_export parallel, real studio, real frames', () => {
  beforeAll(async () => {
    process.env.PUPPETEER_EXECUTABLE_PATH = chromePath()!;
    expect(await hasFfmpeg()).toBe(true);
    const s = await serveStudio(dir!);
    server = s.server; studioUrl = s.url;
  });
  afterAll(async () => { await resetBrowserController(); server?.close(); });

  it('the gate: a plain keyframed scene may be split (it was refused for the engine\'s own interaction callback)', async () => {
    const { ctl, captured } = await open('keyframed');
    const single = await singlePassHashes(ctl);
    const r = await run(ctl, { parallel: 2 });
    expect(r.isError, text(r).slice(0, 300)).toBeFalsy();
    expect(text(r).split('\n')[0]).not.toContain('parallel was not used');
    const par = r.structuredContent?.parallel;
    expect(par?.workers).toBe(2);
    expect(diff(filmHashes(r, captured), single)).toBe('equal');
    // the result says what happened: the engine planned it, the probe ran and passed, the windows tile the film
    expect(par).toMatchObject({ used: true, planner: 'engine', join: 'ffmpeg-concat-copy', boundaryProbe: { ran: true, passed: true } });
    expect(par.windows.map((w: any) => [w.startFrame, w.endFrame, w.retried])).toEqual([[0, 90, false], [90, 180, false]]);
    // and the film's digest is the whole film's, the single pass's own (it used to be window 1's)
    expect(r.structuredContent?.file?.frameDigest).toBe(lastSingleDigest);
  }, 240_000);

  it('an exact studio: 8 keyframed cards with shadows, a multiply blend and non-round numbers split, and all 180 frames equal the single pass', async () => {
    const { ctl, captured } = await open('cards');
    expect(await ctl.executeCode('app.exportEngine.projectExportIsExact === true', false, { bypassGovernor: true }).then((r) => r.result), 'the studio under test writes exact project numbers').toBe(true);
    const single = await singlePassHashes(ctl);
    const r = await run(ctl, { parallel: 2 });
    expect(r.isError, text(r).slice(0, 300)).toBeFalsy();
    const par = r.structuredContent?.parallel;
    expect(par).toMatchObject({ used: true, workers: 2, planner: 'engine', boundaryProbe: { ran: true, passed: true } });
    expect(par.framesIdentical).toMatch(/^expected: exact project round-trip; verified at probed frames 0\.000 s and 3\.000 s$/);
    // every frame, not the probed two
    expect(diff(filmHashes(r, captured), single)).toBe('equal');
    expect(r.structuredContent?.file?.frameDigest).toBe(lastSingleDigest);
  }, 300_000);

  it('an older studio (no projectExportIsExact) says the frames may differ by rounding', async () => {
    const { ctl } = await open('keyframed');
    await ctl.executeCode('Object.defineProperty(app.exportEngine, "projectExportIsExact", { value: undefined, configurable: true }); app.exportEngine.projectExportIsExact === undefined', false, { bypassGovernor: true });
    const r = await run(ctl, { parallel: 2 });
    expect(r.isError, text(r).slice(0, 300)).toBeFalsy();
    const par = r.structuredContent?.parallel;
    expect(par?.used).toBe(true);
    expect(par.framesIdentical).toMatch(/^not guaranteed: .*five decimals.*one level/);
  }, 240_000);

  it('a studio without a planner: the older rule decides, minus the broken callback count, and the probe still guards', async () => {
    const { ctl, captured } = await open('keyframed');
    await ctl.executeCode('delete app.exportEngine.supportsParallelPlan; app.exportEngine.planParallelExport = undefined; true', false, { bypassGovernor: true });
    const single = await singlePassHashes(ctl);
    const r = await run(ctl, { parallel: 2 });
    expect(r.isError, text(r).slice(0, 300)).toBeFalsy();
    expect(r.structuredContent?.parallel).toMatchObject({ used: true, planner: 'fallback', boundaryProbe: { passed: true } });
    expect(r.structuredContent?.parallel?.plannerNote).toContain('studio too old to plan');
    expect(diff(filmHashes(r, captured), single)).toBe('equal');
  }, 240_000);

  it('a scene nothing names as uncarriable is still caught by the boundary probe, with the time, and runs on one page', async () => {
    const { ctl, captured } = await open('customRule');
    const single = await singlePassHashes(ctl);
    // the studio's plan and the rule list both say nothing: only the probe stands between the split and a different film
    const orig = ctl.executeCode.bind(ctl);
    (ctl as any).executeCode = (code: string, ...rest: unknown[]) =>
      orig(code.replace('plan: plan || undefined,', 'plan: undefined,').replace('customRules: rules,', 'customRules: [],'), ...(rest as []));
    const r = await run(ctl, { parallel: 2 });
    expect(r.isError, text(r).slice(0, 300)).toBeFalsy();
    expect(text(r).split('\n')[0]).toMatch(/^parallel was not used: boundary probe mismatch at 0\.000 s/);
    expect(r.structuredContent?.parallel).toMatchObject({ used: false, boundaryProbe: { ran: true, passed: false } });
    expect(diff(filmHashes(r, captured), single)).toBe('equal');
  }, 240_000);

  // The scenes a project document cannot carry are refused with the reason named; one it can carry now (a seeded emitter) splits.
  it('emitter: split, and every frame equals the single pass', async () => {
    const { ctl, captured } = await open('emitter');
    const single = await singlePassHashes(ctl);
    const r = await run(ctl, { parallel: 2 });
    expect(r.isError, text(r).slice(0, 300)).toBeFalsy();
    expect(r.structuredContent?.parallel).toMatchObject({ used: true, workers: 2, planner: 'engine' });
    expect(diff(filmHashes(r, captured), single)).toBe('equal');
  }, 240_000);

  for (const [scene, named] of [['customRule', /drift/], ['physics', /physics world/]] as const) {
    it(`${scene}: refused on one page with the reason named, never a different film and never a thrown export`, async () => {
      const { ctl, captured } = await open(scene, { whatIfGateFixed: true });
      const single = await singlePassHashes(ctl);
      const r = await run(ctl, { parallel: 2 });
      expect(r.isError, text(r).slice(0, 300)).toBeFalsy();
      expect(diff(filmHashes(r, captured), single)).toBe('equal');
      expect(r.structuredContent?.parallel).toMatchObject({ used: false, planner: 'engine' });
      expect(text(r)).toContain('parallel was not used');
      expect(text(r)).toMatch(named);
      expect(r.structuredContent?.parallel?.boundaryProbe?.ran ?? false, 'refused by the engine\'s plan, before any worker page').toBe(false);
    }, 240_000);
  }
});
