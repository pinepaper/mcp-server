/**
 * The automatic parallel path (chosen for a 4K export of 480 or more frames when the caller gave no `parallel`) must never fail an
 * export that a single page would have finished. A caller who asked for `parallel: N` keeps the stricter contract.
 */
import { describe, it, expect } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportParallelSegments, type ParallelExportDeps } from '../../tools/parallel-segment-export.js';

type Result = Awaited<ReturnType<typeof exportParallelSegments>>;
const textOf = (r: Result) => (r.content ?? []).map((c) => (c as { text?: string }).text ?? '').join('\n');

/** The boundary probe's one-frame export in a stub studio: the hash depends only on the frame's time. */
function stubProbeFrame(code: string): { success: true; result: unknown } | null {
  try {
    const a = JSON.parse(code) as { frames?: number; startTime?: number };
    if (a.frames === 1) return { success: true, result: { success: true, data: 'data:video/mp4;base64,AAA=', video: { frameHashes: { hashes: [`h${a.startTime}`] } } } };
  } catch { /* not segment code */ }
  return null;
}

const SINGLE_PAGE_REPLY = { content: [{ type: 'text' as const, text: 'single page export saved' }], structuredContent: { success: true, filePath: '/tmp/single.mp4' } };

interface Scenario {
  canvas?: { width: number; height: number };
  segmentFails?: boolean;
  joinFails?: boolean;
  probeThrows?: boolean;
  singlePageThrows?: boolean;
}

async function run(dir: string, scenario: Scenario, opts: { auto: boolean; duration?: number }): Promise<{ res: Result | null; error: unknown; singlePageCalls: unknown[] }> {
  const singlePageCalls: unknown[] = [];
  const deps: ParallelExportDeps = {
    exportDir: dir,
    availableCores: 4,
    governorTimeoutMs: 60_000,
    auto: opts.auto,
    exec: async (code) => {
      if (scenario.probeThrows) throw new Error('page crashed while reading the snapshot');
      return stubProbeFrame(code) ?? ({
        success: true,
        result: { ok: true, supportsTimeRange: true, programAudio: false, world3d: false, canvasSize: scenario.canvas ?? { width: 3840, height: 2160 }, project: { kind: 'pinepaper-project', version: '1.0.0' } },
      });
    },
    runWorker: async (fn) => fn({
      executeCode: async (code) => {
        if (code.includes('loadProject')) return { success: true, result: { ok: true } };
        const probed = stubProbeFrame(code);
        if (probed) return probed;
        if (scenario.segmentFails) return { success: false, error: 'the page ran out of memory' };
        return {
          success: true,
          result: { success: true, format: 'mp4', data: 'data:video/mp4;base64,AAA=', video: { encode: { container: 'mp4', codec: 'avc1.42E01E', width: 3840, height: 2160, fps: 30, durationS: 5, frames: 160, audio: null } } },
        };
      },
    }),
    generateSegmentCode: (segArgs) => JSON.stringify(segArgs),
    exportOnce: async (a) => {
      singlePageCalls.push(a);
      if (scenario.singlePageThrows) throw new Error('the single page failed too');
      return SINGLE_PAGE_REPLY;
    },
    saveRetained: async () => { throw new Error('not retained'); },
    saveInline: async (_data, _fmt, _plat, filePath) => { writeFileSync(filePath, 'segment-bytes'); return { filePath, fileSize: 13 }; },
    ffmpeg: {
      available: async () => true,
      streams: async () => ({ ok: true, signature: '[["video","h264"]]' }),
      concat: async (_files, _listFile, out) => {
        if (scenario.joinFails) return { ok: false, reason: 'the muxer stopped' };
        writeFileSync(out, 'joined-video-bytes');
        return { ok: true };
      },
    },
    receipt: async () => ({ sha256: 'deadbeef', bytes: 18, probe: { container: 'mp4', codec: 'avc1.42E01E', width: 3840, height: 2160, fps: 30, durationS: 16, frames: 480, audio: null }, probeCheck: { tool: null, reason: 'mocked' } }),
    enforceBitrateCap: async () => ({ action: 'held', code: 'held_no_reencode', note: 'within cap' }),
  };
  const args = { format: 'mp4', duration: opts.duration ?? 16, fps: 30, platform: 'auto', parallel: 3 };
  try {
    return { res: await exportParallelSegments(args, 'mp4', deps), error: null, singlePageCalls };
  } catch (e) {
    return { res: null, error: e, singlePageCalls };
  }
}

describe('automatic parallel export falls back to one page', () => {
  it('a window that fails ends in the single-page export, and says so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-fb-'));
    try {
      const { res, error, singlePageCalls } = await run(dir, { segmentFails: true }, { auto: true });
      expect(error).toBeNull();
      expect(res!.isError).not.toBe(true);
      expect(singlePageCalls.length).toBe(1);
      expect('parallel' in (singlePageCalls[0] as Record<string, unknown>)).toBe(false);
      const parallel = (res!.structuredContent as { parallel: Record<string, unknown> }).parallel;
      expect(parallel.used).toBe(false);
      expect(parallel.automatic).toBe(true);
      expect(parallel.fellBack).toBe(true);
      expect(String(parallel.reason)).toContain('segment 1 of 3 failed');
      expect(textOf(res!)).toContain('chosen automatically');
      expect(textOf(res!)).toContain('single page export saved');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('a failed join ends in the single-page export, and says so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-fb-'));
    try {
      const { res, error, singlePageCalls } = await run(dir, { joinFails: true }, { auto: true });
      expect(error).toBeNull();
      expect(res!.isError).not.toBe(true);
      expect(singlePageCalls.length).toBe(1);
      expect((res!.structuredContent as { parallel: Record<string, unknown> }).parallel.fellBack).toBe(true);
      expect(textOf(res!)).toContain('the muxer stopped');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('an error thrown before the workers start ends in the single-page export, and says so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-fb-'));
    try {
      const { res, error, singlePageCalls } = await run(dir, { probeThrows: true }, { auto: true });
      expect(error).toBeNull();
      expect(singlePageCalls.length).toBe(1);
      expect((res!.structuredContent as { parallel: Record<string, unknown> }).parallel.fellBack).toBe(true);
      expect(textOf(res!)).toContain('page crashed while reading the snapshot');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('when the single page fails as well, its error is the answer and it ran once', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-fb-'));
    try {
      const { res, error, singlePageCalls } = await run(dir, { segmentFails: true, singlePageThrows: true }, { auto: true });
      expect(res).toBeNull();
      expect(String((error as Error).message)).toBe('the single page failed too');
      expect(singlePageCalls.length).toBe(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('an export the automatic path never tried to split stays silent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-fb-'));
    try {
      const small = await run(dir, {}, { auto: true, duration: 4 });
      expect(small.error).toBeNull();
      expect(small.singlePageCalls.length).toBe(1);
      expect(small.res).toBe(SINGLE_PAGE_REPLY);
      const hd = await run(dir, { canvas: { width: 1920, height: 1080 } }, { auto: true });
      expect(hd.singlePageCalls.length).toBe(1);
      expect(hd.res).toBe(SINGLE_PAGE_REPLY);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('a caller who asked for parallel keeps the contract: a window that fails twice fails the export', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-fb-'));
    try {
      const { res, error, singlePageCalls } = await run(dir, { segmentFails: true }, { auto: false });
      expect(error).toBeNull();
      expect(res!.isError).toBe(true);
      expect(singlePageCalls.length).toBe(0);
      expect(textOf(res!)).toContain('Parallel export failed and was stopped');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('a successful automatic split is unchanged', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-fb-'));
    try {
      const { res, singlePageCalls } = await run(dir, {}, { auto: true });
      expect(singlePageCalls.length).toBe(0);
      expect(res!.isError).not.toBe(true);
      const parallel = (res!.structuredContent as { parallel: Record<string, unknown> }).parallel;
      expect(parallel.used).toBe(true);
      expect(parallel.fellBack).toBeUndefined();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('reports the earliest failed segment deterministically even when a later segment fails faster', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-auto-order-'));
    try {
      let seg0Calls = 0;
      const deps: ParallelExportDeps = {
        exportDir: dir,
        availableCores: 4,
        governorTimeoutMs: 60_000,
        auto: true,
        exec: async (code) => stubProbeFrame(code) ?? ({
          success: true,
          result: { ok: true, supportsTimeRange: true, programAudio: false, world3d: false, canvasSize: { width: 3840, height: 2160 }, project: { kind: 'pinepaper-project', version: '1.0.0' } },
        }),
        runWorker: async (fn) => fn({
          executeCode: async (code) => {
            if (code.includes('loadProject')) return { success: true, result: { ok: true } };
            const probed = stubProbeFrame(code);
            if (probed) return probed;
            const parsed = JSON.parse(code) as { startTime?: number };
            if ((parsed.startTime ?? 0) === 0) {
              seg0Calls += 1;
              if (seg0Calls >= 2) await new Promise((r) => setTimeout(r, 15));
              return { success: false, error: 'seg0 fail' };
            }
            return { success: false, error: 'seg1 fast fail' };
          },
        }),
        generateSegmentCode: (segArgs) => JSON.stringify(segArgs),
        exportOnce: async () => SINGLE_PAGE_REPLY,
        saveRetained: async () => { throw new Error('not retained'); },
        saveInline: async (_d, _f, _p, filePath) => { writeFileSync(filePath, 'ok'); return { filePath, fileSize: 2 }; },
        ffmpeg: {
          available: async () => true,
          streams: async () => ({ ok: true, signature: '[["video","h264"]]' }),
          concat: async () => ({ ok: true }),
        },
        receipt: async () => ({ sha256: 'deadbeef', bytes: 2, probeCheck: { tool: null, reason: 'mocked' } }),
        enforceBitrateCap: async () => ({ action: 'held', code: 'held_no_reencode', note: 'within cap' }),
      };
      const res = await exportParallelSegments({ format: 'mp4', duration: 16, fps: 30, platform: 'auto', parallel: 3 }, 'mp4', deps);
      const parallel = (res.structuredContent as { parallel: Record<string, unknown> }).parallel;
      expect(parallel.fellBack).toBe(true);
      expect(String(parallel.reason)).toContain('segment 1 of 3 failed: export script failed: seg0 fail');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
