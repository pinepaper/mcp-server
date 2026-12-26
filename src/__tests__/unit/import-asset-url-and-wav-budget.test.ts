/**
 * import_asset with a url completes after a successful fetch, and a soundtrack
 * render runs under the export budget rather than the governor's 10 s default.
 */
import { describe, it, expect, afterEach } from 'bun:test';
import { handleToolCall } from '../../tools/handlers.js';
import { routeSafeFetchThroughGlobalFetch } from '../helpers/public-fetch.js';

// Fetches go through safeFetch; route them to the stubbed globalThis.fetch.
routeSafeFetchThroughGlobalFetch();

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

describe('import_asset from a url', () => {
  it('imports the fetched SVG instead of throwing on missing catalogue metadata', async () => {
    globalThis.fetch = (async () => new Response('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>', { headers: { 'content-type': 'image/svg+xml' } })) as typeof fetch;
    const r = await handleToolCall('pinepaper_import_asset', { url: 'https://example.com/logo.svg' }, { executionMode: 'code' });
    const text = (r.content ?? []).map((c) => ('text' in c ? c.text : '')).join('\n');
    expect(r.isError).toBeFalsy();
    expect(text).not.toContain('Cannot read properties');
    expect(text).toContain('Imported SVG from https://example.com/logo.svg');
  });
});

describe('render_soundtrack gets the export budget', () => {
  it('passes the export governor timeout, not the default', async () => {
    const seen: Array<{ governorTimeoutMs?: number } | undefined> = [];
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async (_code: string, _s?: boolean, o?: { governorTimeoutMs?: number }) => {
        seen.push(o);
        return { success: true, result: { success: true, wavBase64: 'UklGRiQAAABXQVZF', byteLength: 12, duration: 1 } };
      },
    };
    await handleToolCall('pinepaper_sound', { action: 'render_soundtrack', duration: 1 }, { executeInBrowser: true, browserController: controller as never, executionMode: 'puppeteer' });
    expect(seen[0]?.governorTimeoutMs).toBeGreaterThanOrEqual(300_000);
  });
});

describe('deterministic exports', () => {
  it('reaches the encoder on both routes, video formats only', async () => {
    const { codeGenerator } = await import('../../types/code-generator.js');
    const { AgentExportInputSchema } = await import('../../types/schemas.js');
    const code = codeGenerator.generateAgentExport({ format: 'mp4', duration: 1, deterministic: true } as never);
    // In the base video settings (direct route) and the export-store call.
    expect(code.match(/"deterministic":true/g)!.length).toBeGreaterThanOrEqual(2);
    expect(AgentExportInputSchema.safeParse({ format: 'webm', deterministic: true }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'png', deterministic: true }).success).toBe(false);
  });
});

describe('deterministic: pixels pinned only on the software encoder', () => {
  const body = (code: string) => code.replace('(async function()', 'return (async function()');
  class FR { result = 'data:video/mp4;base64,AA'; onloadend: (() => void) | null = null; readAsDataURL() { this.onloadend?.(); } }
  const run = async (report: Record<string, unknown> | null) => {
    const { codeGenerator } = await import('../../types/code-generator.js');
    const vx: Record<string, unknown> = { lastVideoReport: null, export: async () => { vx.lastVideoReport = report; return { size: 10, slice() { return this; } }; } };
    const app = { canvasSize: { width: 100, height: 100 }, canvasEl: { style: { backgroundColor: '#fff' } }, exportEngine: { exportFidelity: () => ({ warnings: [] }), videoExporter: vx } };
    const r = await new Function('app', 'FileReader', 'document', body(codeGenerator.generateAgentExport({ format: 'mp4', duration: 1, deterministic: true } as never)))(app, FR, {});
    return { r, codes: ((r.fidelity?.warnings ?? []) as Array<{ code: string }>).map((w) => w.code) };
  };
  it('software encoder: no warning, and the backend is in result.video', async () => {
    const { r, codes } = await run({ bitrate: 2e6, hardwareAcceleration: 'prefer-software' });
    expect(r.video.hardwareAcceleration).toBe('prefer-software');
    expect(codes).not.toContain('determinism_not_pinned');
  });
  it('bitExact decides where the studio reports it', async () => {
    // The hardware encoder that repeats: pinned, no warning.
    expect((await run({ bitrate: 2e6, hardwareAcceleration: 'prefer-hardware', bitExact: true })).codes).not.toContain('determinism_not_pinned');
    // Software that does NOT repeat at this size: warned.
    expect((await run({ bitrate: 2e6, hardwareAcceleration: 'prefer-software', bitExact: false })).codes).toContain('determinism_not_pinned');
  });

  it('says that the encoder repeats, and does not say it of the scene, which was not tried', async () => {
    const { r } = await run({ bitrate: 2e6, hardwareAcceleration: 'prefer-software', bitExact: true });
    expect(r.video.encoderRepeats).toBe(true); expect(r.video.bitExact).toBeUndefined();
  });

  it('names the cause from where the studio reports it: determinism.cause, not the top of the report', async () => {
    const { r } = await run({ bitrate: 2e6, hardwareAcceleration: 'prefer-software', bitExact: false, determinism: { bitExact: false, cause: 'h264-threaded' } });
    const w = (r.fidelity.warnings as Array<{ code: string; cause?: string; message: string }>).find((x) => x.code === 'determinism_not_pinned')!;
    expect(w.cause).toBe('h264-threaded');
    expect(w.message).toContain('the software H.264 encoder varies run to run');
    expect(w.message).toContain('your own FFmpeg');
    const none = (await run({ bitrate: 2e6, hardwareAcceleration: 'prefer-software', bitExact: false, determinism: { bitExact: false } })).r;
    expect((none.fidelity.warnings as Array<{ code: string; cause?: string }>).find((x) => x.code === 'determinism_not_pinned')).not.toHaveProperty('cause');
  });

  it('hardware, or an engine that does not say: the pixels are not promised', async () => {
    expect((await run({ bitrate: 2e6, hardwareAcceleration: 'prefer-hardware' })).codes).toContain('determinism_not_pinned');
    expect((await run({ bitrate: 2e6 })).codes).toContain('determinism_not_pinned');
  });
});

describe('camera_animate without keyframes is INVALID_INPUT, not a raw SyntaxError', () => {
  it('missing, empty, or a key without a time', async () => {
    for (const args of [{}, { duration: 2 }, { keyframes: [] }, { keyframes: [{ zoom: 2 }] }]) {
      const r = await handleToolCall('pinepaper_camera_animate', args, { executionMode: 'code' });
      const text = (r.content ?? []).map((c) => ('text' in c ? c.text : '')).join('');
      expect(r.isError).toBe(true);
      expect(text).toContain('INVALID_INPUT');
      expect(text).not.toContain('SyntaxError');
    }
  });
});
