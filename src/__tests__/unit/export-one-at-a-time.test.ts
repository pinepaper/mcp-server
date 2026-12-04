/**
 * One export on the studio page at a time (review of #96, finding 6).
 *
 * The page encodes one export at a time and every background job drives that same page. Before: a second background
 * export started while the first ran (both on one page), 200 could be registered, a cancel stopped whatever was on the
 * page whichever job was named, and nothing was stopped when the server ended. These run the real registry, the real
 * handlers with the mock controller background-exports.test.ts uses, and the real exit hook.
 */
import { describe, it, expect, afterEach } from 'bun:test';
import { BackgroundExportRegistry, getBackgroundExportRegistry, resetBackgroundExportRegistry } from '../../tools/background-exports.js';
import { handleToolCall } from '../../tools/handlers.js';
import { exitWhenClientGone } from '../../utils/exit-when-client-gone.js';

afterEach(() => { resetBackgroundExportRegistry(); });

const text = (r: { content: unknown[] }) => (r.content[0] as { text: string }).text;
/** The message of an error reply (errorResult answers JSON with error.message). */
const said = (r: { content: unknown[] }) => (JSON.parse(text(r)) as { error: { message: string } }).error.message;
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/** A driver whose export never ends until the test says so, and that counts what it was asked to do. */
function fakeStudio() {
  const s = {
    exportCalls: 0,
    cancelCalls: 0,
    finish: [] as Array<(v: unknown) => void>,
    controller: {
      connected: true,
      exportStatus: async () => ({ percent: 10 }),
      cancelExport: async () => { s.cancelCalls += 1; return true; },
      executeCode: async (code: string) => {
        if (code.includes('exportEngine') || code.includes('Smart export')) {
          s.exportCalls += 1;
          return new Promise((r) => { s.finish.push(r); });
        }
        if (code.includes('itemRegistry')) return { success: true, result: { tracks: [] } };
        return { success: true, result: null };
      },
      takeScreenshot: async () => undefined,
    },
  };
  return s;
}
const svgDone = { success: true, result: { success: true, format: 'svg', data: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' } };

function opts(ctl: unknown) {
  return { executeInBrowser: true, executionMode: 'puppeteer' as const, browserController: ctl as never, staleBuildChecked: true };
}
async function startBackground(ctl: unknown) {
  return handleToolCall('pinepaper_agent_export', { platform: 'web', format: 'svg', background: true, allowStaleBuild: true }, opts(ctl));
}

describe('the registry holds one job on the page at a time', () => {
  it('refuses a second job while the first runs, registers nothing for it, and names the running one', () => {
    const r = new BackgroundExportRegistry();
    const a = r.tryRegister({ format: 'mp4' }, () => true);
    expect(a.ok).toBe(true);
    const b = r.tryRegister({ format: 'mp4' }, () => true);
    expect(b.ok).toBe(false);
    if (!b.ok && a.ok) expect(b.busy.exportId).toBe(a.record.exportId);
    expect(r.list().length).toBe(1);
    expect(() => r.register({})).toThrow(/still using the studio page/);
  });

  it('a cancelled job keeps the page until its runner has finished; then the next one may start', async () => {
    const r = new BackgroundExportRegistry();
    const a = r.register({}, () => true);
    let release!: () => void;
    r.attachRunner(a.exportId, new Promise<void>((res) => { release = res; }));
    await r.cancel(a.exportId);
    expect(r.get(a.exportId)?.status).toBe('cancelled');
    expect(r.tryRegister({}).ok).toBe(false);
    release();
    await tick(5);
    expect(r.tryRegister({}).ok).toBe(true);
  });

  it('cancel of a job that is not running stops nothing: its driver is not called', async () => {
    const r = new BackgroundExportRegistry();
    let driver = 0;
    const a = r.register({}, () => { driver += 1; return true; });
    r.complete(a.exportId, { content: [{ type: 'text', text: 'ok' }] });
    const out = await r.cancel(a.exportId);
    expect(out).toMatchObject({ found: true, cancelled: false });
    expect(driver).toBe(0);
    expect(r.get(a.exportId)?.status).toBe('completed');
  });

  it('finished jobs stay readable and the list stays bounded', () => {
    const r = new BackgroundExportRegistry();
    const ids: string[] = [];
    for (let i = 0; i < 80; i++) {
      const j = r.register({});
      ids.push(j.exportId);
      r.complete(j.exportId, { content: [{ type: 'text', text: `done ${i}` }] }, { filePath: `/x/${i}.mp4` });
    }
    expect(r.list().length).toBe(50);
    expect(r.get(ids[79])?.result).toBeDefined();
    expect(r.get(ids[0])).toBeUndefined();
  });
});

describe('the handlers: a second export is refused while a background export runs', () => {
  it('a second background export, a foreground export and a batch are refused at once, naming the running exportId', async () => {
    const studio = fakeStudio();
    const first = JSON.parse(text(await startBackground(studio.controller))) as { exportId: string };
    await tick();
    expect(studio.exportCalls).toBe(1);

    const second = await startBackground(studio.controller);
    expect(second.isError).toBe(true);
    expect(said(second)).toContain(first.exportId);
    expect(said(second)).toContain('pinepaper_export_store { action: "status"');
    expect(said(second)).toContain('pinepaper_export_store { action: "cancel"');
    expect(said(second)).toContain('Nothing was started or registered');

    const foreground = await handleToolCall('pinepaper_agent_export', { platform: 'web', format: 'svg', allowStaleBuild: true }, opts(studio.controller));
    expect(foreground.isError).toBe(true);
    expect(said(foreground)).toContain(first.exportId);

    const batch = await handleToolCall('pinepaper_render_batch', { rows: [{ changes: { a: { x: 1 } } }], export: { format: 'png' }, allowStaleBuild: true }, opts(studio.controller));
    expect(batch.isError).toBe(true);
    expect(said(batch)).toContain(first.exportId);

    // Nothing else reached the page's encoder, and nothing else was registered.
    await tick();
    expect(studio.exportCalls).toBe(1);
    expect(getBackgroundExportRegistry().list().map((j) => j.exportId)).toEqual([first.exportId]);

    studio.finish[0]!(svgDone);
    await tick(60);
    const status = JSON.parse(text(await handleToolCall('pinepaper_export_store', { action: 'status', exportId: first.exportId }, opts(studio.controller))));
    expect(status.status).toBe('completed');
    // The page is free again: the next background export starts.
    const third = await startBackground(studio.controller);
    expect(third.isError).toBeFalsy();
    await tick();
    expect(studio.exportCalls).toBe(2);
    studio.finish[1]!(svgDone);
    await tick(60);
  });

  it('cancel stops the running job only; for a finished job it says so and stops nothing', async () => {
    const studio = fakeStudio();
    const a = JSON.parse(text(await startBackground(studio.controller))) as { exportId: string };
    await tick();
    studio.finish[0]!(svgDone);
    await tick(60);
    const b = JSON.parse(text(await startBackground(studio.controller))) as { exportId: string };
    await tick();

    const wrong = JSON.parse(text(await handleToolCall('pinepaper_export_store', { action: 'cancel', exportId: a.exportId }, opts(studio.controller))));
    expect(wrong.cancelled).toBe(false);
    expect(wrong.encoderStopped).toBe(false);
    expect(wrong.status).toBe('completed');
    expect(wrong.note).toContain('nothing was stopped');
    expect(wrong.note).toContain(b.exportId);
    expect(studio.cancelCalls).toBe(0);

    const right = JSON.parse(text(await handleToolCall('pinepaper_export_store', { action: 'cancel', exportId: b.exportId }, opts(studio.controller))));
    expect(right.status).toBe('cancelled');
    expect(right.encoderStopped).toBe(true);
    expect(studio.cancelCalls).toBe(1);

    // Until the cancelled job's runner has unwound, the page is still its: a new export is told it is stopping.
    const during = await startBackground(studio.controller);
    expect(during.isError).toBe(true);
    expect(said(during)).toContain('still stopping');
    studio.finish[1]!({ success: false, error: 'cancelled' });
    await tick(60);
    const after = await startBackground(studio.controller);
    expect(after.isError).toBeFalsy();
    await tick();
    studio.finish[2]!(svgDone);
    await tick(60);
  });
});

describe('a foreground export holds the page too (review of #101)', () => {
  it('a background export is refused while a foreground export encodes, and nothing is registered or started', async () => {
    const studio = fakeStudio();
    // A foreground export, left running (MCP clients may send tool calls in parallel).
    const fg = handleToolCall('pinepaper_agent_export', { platform: 'web', format: 'svg', allowStaleBuild: true }, opts(studio.controller));
    await tick();
    expect(studio.exportCalls).toBe(1);

    const bg = await startBackground(studio.controller);
    expect(bg.isError).toBe(true);
    expect(said(bg)).toContain('foreground export');
    expect(said(bg)).toContain('Nothing was started or registered');
    await tick();
    expect(studio.exportCalls).toBe(1);
    expect(getBackgroundExportRegistry().list()).toEqual([]);
    // Nothing a person could cancel was made, so the foreground encode cannot be stopped through it.
    expect(studio.cancelCalls).toBe(0);

    studio.finish[0]!(svgDone);
    const done = await fg;
    expect(done.isError).toBeFalsy();
    // The foreground export has finished: the page is free, and a background export starts.
    const next = await startBackground(studio.controller);
    expect(next.isError).toBeFalsy();
    await tick();
    expect(studio.exportCalls).toBe(2);
    studio.finish[1]!(svgDone);
    await tick(60);
  });

  it('a background export is refused while a render_batch is rendering its rows', async () => {
    const studio = fakeStudio();
    const batch = handleToolCall('pinepaper_render_batch', { rows: [{ id: 'r1', changes: { a: { x: 1 } } }], export: { platform: 'web', format: 'svg' }, allowStaleBuild: true }, opts(studio.controller));
    await tick();
    expect(studio.exportCalls).toBe(1);
    const bg = await startBackground(studio.controller);
    expect(bg.isError).toBe(true);
    expect(said(bg)).toContain('foreground export');
    expect(getBackgroundExportRegistry().list()).toEqual([]);
    studio.finish[0]!(svgDone);
    await batch;
    const next = await startBackground(studio.controller);
    expect(next.isError).toBeFalsy();
    await tick();
    studio.finish[1]!(svgDone);
    await tick(60);
  });

  it('an estimate is not an export: it holds nothing', async () => {
    const r = new BackgroundExportRegistry();
    const release = r.holdPage('pinepaper_agent_export');
    expect(r.tryRegister({}).ok).toBe(false);
    release();
    release(); // twice is harmless
    expect(r.tryRegister({}).ok).toBe(true);
  });
});

describe('when the server ends, a running background export is told to stop', () => {
  it('stops the running job before the browser closes, then exits', async () => {
    const reg = getBackgroundExportRegistry();
    const order: string[] = [];
    const job = reg.register({}, () => { order.push('cancel'); return true; });
    const server: { onclose?: () => void } = {};
    let exited: number | undefined;
    exitWhenClientGone(server, { closeBrowser: async () => { order.push('close'); }, exit: (c) => { exited = c; }, timeoutMs: 2_000 });
    server.onclose!();
    await tick(50);
    expect(order).toEqual(['cancel', 'close']);
    expect(exited).toBe(0);
    expect(reg.get(job.exportId)?.status).toBe('cancelled');
  });

  it('a studio that never answers the stop does not hold the exit', async () => {
    getBackgroundExportRegistry().register({}, () => new Promise<boolean>(() => { /* never answers */ }));
    const server: { onclose?: () => void } = {};
    let exited: number | undefined;
    exitWhenClientGone(server, { closeBrowser: async () => undefined, exit: (c) => { exited = c; }, timeoutMs: 150 });
    server.onclose!();
    await tick(300);
    expect(exited).toBe(0);
  });
});

describe('the stop on exit is bounded and leaves the browser close its time (review of #101)', () => {
  it('cancelBusy answers within its limit when the studio never answers the cancel', async () => {
    const r = new BackgroundExportRegistry();
    const job = r.register({}, () => new Promise<boolean>(() => { /* never answers */ }));
    const t0 = Date.now();
    const out = await r.cancelBusy('stopped: the server ended', 50);
    expect(Date.now() - t0).toBeLessThan(500);
    expect(out.exportId).toBe(job.exportId);
    expect(r.get(job.exportId)?.status).toBe('cancelled');
  });

  it('with the default limits, a studio that never answers the stop delays the browser close by about a second, not three', async () => {
    const reg = getBackgroundExportRegistry();
    reg.register({}, () => new Promise<boolean>(() => { /* never answers */ }));
    const server: { onclose?: () => void } = {};
    const t0 = Date.now();
    let closeStartedAt = -1;
    let exitedAt = -1;
    exitWhenClientGone(server, {
      closeBrowser: async () => { closeStartedAt = Date.now() - t0; await tick(100); },
      exit: () => { exitedAt = Date.now() - t0; },
    });
    server.onclose!();
    await tick(1_600);
    expect(closeStartedAt).toBeGreaterThanOrEqual(900);
    expect(closeStartedAt).toBeLessThan(1_500);
    // The close finished inside the limit and the process left right after it.
    expect(exitedAt).toBeGreaterThanOrEqual(closeStartedAt + 90);
    expect(exitedAt).toBeLessThan(1_600);
  });
});

describe('a stop signal also stops a running background export (review of #101)', () => {
  function withSignals() {
    const handlers: Partial<Record<'SIGINT' | 'SIGTERM', () => void>> = {};
    const exits: number[] = [];
    const order: string[] = [];
    const server: { onclose?: () => void } = {};
    exitWhenClientGone(server, {
      closeBrowser: async () => { order.push('close'); },
      exit: (c) => { exits.push(c); },
      timeoutMs: 2_000,
      onSignal: (sig, h) => { handlers[sig] = h; },
    });
    return { handlers, exits, order };
  }

  it('SIGTERM tells the running job to stop, closes the browser, then exits 143', async () => {
    const reg = getBackgroundExportRegistry();
    const s = withSignals();
    const job = reg.register({}, () => { s.order.push('cancel'); return true; });
    expect(typeof s.handlers.SIGTERM).toBe('function');
    s.handlers.SIGTERM!();
    await tick(50);
    expect(s.order).toEqual(['cancel', 'close']);
    expect(s.exits).toEqual([143]);
    expect(reg.get(job.exportId)?.status).toBe('cancelled');
  });

  it('SIGINT exits 130; a second signal while leaving exits at once', async () => {
    getBackgroundExportRegistry().register({}, () => new Promise<boolean>(() => { /* never answers */ }));
    const s = withSignals();
    s.handlers.SIGINT!();
    expect(s.exits).toEqual([]);
    s.handlers.SIGINT!();
    expect(s.exits).toEqual([130]);
  });

  it('a caller that supplies its own exit and no onSignal listens for no signal', () => {
    const before = process.listenerCount('SIGTERM');
    exitWhenClientGone({}, { closeBrowser: async () => undefined, exit: () => undefined });
    expect(process.listenerCount('SIGTERM')).toBe(before);
  });
});
