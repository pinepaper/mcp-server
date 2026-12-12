import { describe, it, expect, afterEach } from 'bun:test';
import { BackgroundExportRegistry, getBackgroundExportRegistry, resetBackgroundExportRegistry } from '../../tools/background-exports.js';
import { startProgress } from '../../utils/progress.js';
import { handleToolCall } from '../../tools/handlers.js';
import { ExportStoreInputSchema, AgentExportInputSchema } from '../../types/schemas.js';

afterEach(() => {
  resetBackgroundExportRegistry();
});

describe('background exports & progress polling (Item #5)', () => {
  it('validates background flag on AgentExportInputSchema and polling actions on ExportStoreInputSchema', () => {
    expect(AgentExportInputSchema.parse({ format: 'mp4', background: true }).background).toBe(true);
    expect(ExportStoreInputSchema.safeParse({ action: 'status' }).success).toBe(false);
    expect(ExportStoreInputSchema.safeParse({ action: 'status', exportId: 'bgexp_1' }).success).toBe(true);
    expect(ExportStoreInputSchema.safeParse({ action: 'result', exportId: 'bgexp_1' }).success).toBe(true);
    expect(ExportStoreInputSchema.safeParse({ action: 'cancel', exportId: 'bgexp_1' }).success).toBe(true);
  });

  it('tracks progress, completion, failure, and cancellation in BackgroundExportRegistry', async () => {
    const reg = getBackgroundExportRegistry();
    let cancelCalled = false;
    const job1 = reg.register({ platform: 'youtube', format: 'mp4', duration: 10 }, () => {
      cancelCalled = true;
      return true;
    });
    reg.updateProgress(job1.exportId, { percent: 35, phase: 'rendering' });
    reg.updateProgress(job1.exportId, { percent: 15 }); // monotonic percent never regresses
    expect(reg.get(job1.exportId)?.percent).toBe(35);
    expect(reg.get(job1.exportId)?.phase).toBe('rendering');

    const cancelled = await reg.cancel(job1.exportId);
    expect(cancelled.cancelled).toBe(true);
    expect(cancelCalled).toBe(true);
    expect(reg.get(job1.exportId)?.status).toBe('cancelled');

    const job2 = reg.register({ platform: 'web', format: 'svg' });
    reg.complete(job2.exportId, { content: [{ type: 'text', text: 'ok' }] }, { filePath: '/tmp/out.svg', fileSize: 1234, format: 'svg' });
    expect(reg.toPublicStatus(reg.get(job2.exportId)!)).toMatchObject({
      exportId: job2.exportId,
      status: 'completed',
      percent: 100,
      filePath: '/tmp/out.svg',
      fileSize: 1234,
      resultAvailable: true,
    });
  });

  it('startProgress formats phase + percentage when available while keeping monotonic progress', async () => {
    const sent: Array<{ progress: number; message: string }> = [];
    let t = 0;
    const stop = startProgress({
      progressToken: 'p1',
      send: async (n) => { sent.push(n.params); },
      intervalMs: 5,
      label: 'pinepaper_agent_export',
      status: async () => ({ percent: 67.6, phase: 'muxing' }),
      now: () => { t += 1000; return t; },
    });
    await new Promise((r) => setTimeout(r, 20));
    stop();
    expect(sent.length).toBeGreaterThanOrEqual(1);
    expect(sent[sent.length - 1]!.message).toBe('muxing: 68%');
  });

  it('runs pinepaper_agent_export { background: true } asynchronously and resolves via pinepaper_export_store status & result', async () => {
    let resolveExec!: (v: unknown) => void;
    const execPromise = new Promise((r) => { resolveExec = r; });

    const mockController = {
      connected: true,
      exportStatus: async () => ({ percent: 55 }),
      cancelExport: async () => true,
      executeCode: async (code: string) => {
        if (code.includes('exportEngine') || code.includes('Smart export')) {
          return execPromise;
        }
        if (code.includes('itemRegistry')) {
          return { success: true, result: { tracks: [] } };
        }
        return { success: true, result: null };
      },
      takeScreenshot: async () => undefined,
    };

    const startRes = await handleToolCall(
      'pinepaper_agent_export',
      { platform: 'web', format: 'svg', background: true, allowStaleBuild: true },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController as never, staleBuildChecked: true },
    );
    const startPayload = JSON.parse((startRes.content[0] as { text: string }).text) as { exportId: string; status: string };
    expect(startPayload.status).toBe('running');
    expect(startPayload.exportId).toMatch(/^bgexp_/);

    const statusDuring = await handleToolCall(
      'pinepaper_export_store',
      { action: 'status', exportId: startPayload.exportId },
      { executeInBrowser: true, browserController: mockController as never },
    );
    expect(JSON.parse((statusDuring.content[0] as { text: string }).text).status).toBe('running');

    resolveExec({
      success: true,
      result: { success: true, format: 'svg', data: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' },
    });
    await new Promise((r) => setTimeout(r, 40));

    const statusDone = await handleToolCall(
      'pinepaper_export_store',
      { action: 'status', exportId: startPayload.exportId },
      { executeInBrowser: true, browserController: mockController as never },
    );
    expect(JSON.parse((statusDone.content[0] as { text: string }).text).status).toBe('completed');

    const finalRes = await handleToolCall(
      'pinepaper_export_store',
      { action: 'result', exportId: startPayload.exportId },
      { executeInBrowser: true, browserController: mockController as never },
    );
    // An SVG is saved to a file like every other format; the result names it.
    expect((finalRes.content[0] as { text: string }).text).toContain('Format: svg');
    expect((finalRes.content[0] as { text: string }).text).toMatch(/File: .*\.svg/);
  });
});

describe('cancel reports whether the studio really stopped', () => {
  it('says stopped: false when the driver had nothing to stop, and stopped: true when it did', async () => {
    const r = new BackgroundExportRegistry();
    const none = r.register({}, () => false);
    const a = await r.cancel(none.exportId);
    expect(a.cancelled).toBe(true);
    expect(a.stopped).toBe(false);
    const some = r.register({}, () => true);
    const b = await r.cancel(some.exportId);
    expect(b.stopped).toBe(true);
  });
});
