/**
 * Unit tests for agent_export { parallel: N } host-side parallel segment export
 * and AgentExportInputSchema.parallel validation.
 */
import { describe, it, expect } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { AgentExportInputSchema } from '../../types/schemas.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { handleToolCall } from '../../tools/handlers.js';
import { setFfmpegRunner, currentFfmpegRunner } from '../../tools/export-file-receipt.js';
import {
  splitExportWindows,
  effectiveWorkerCount,
  formatConcatList,
  resolveEffectiveFps,
  exportParallelSegments,
  singlePassFrameCount,
  aggregateSegmentWarnings,
  describeSegmentFailure,
  digestFrameHashes,
  readParallelSnapshotCode,
} from '../../tools/parallel-segment-export.js';

function textOf(r: { content?: Array<{ text?: string }> }): string {
  return (r.content ?? []).map((c) => c.text ?? '').join('\n');
}

/**
 * The boundary probe's one-frame export in a stub studio: the hash depends only on the frame's time, so the original page and
 * every worker agree. Segment code in these tests is the JSON of its arguments (generateSegmentCode: JSON.stringify).
 */
function stubProbeFrame(code: string): { success: true; result: unknown } | null {
  try {
    const a = JSON.parse(code) as { frames?: number; startTime?: number };
    if (a.frames === 1) return { success: true, result: { success: true, data: 'data:video/mp4;base64,AAA=', video: { frameHashes: { hashes: [`h${a.startTime}`] } } } };
  } catch { /* not segment code */ }
  return null;
}

describe('AgentExportInputSchema.parallel validation & publishing', () => {
  it('publishes parallel in pinepaper_agent_export schema and validates bounds', () => {
    const tool = (PINEPAPER_TOOLS as Array<{ name: string; inputSchema: { properties: Record<string, unknown> } }>)
      .find((t) => t.name === 'pinepaper_agent_export');
    expect(tool?.inputSchema.properties.parallel).toBeDefined();

    expect(AgentExportInputSchema.safeParse({ format: 'mp4', parallel: 3 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'webm', parallel: 8 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', parallel: 1 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', parallel: 0 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', parallel: 9 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'png', parallel: 3 }).success).toBe(false);
    expect(AgentExportInputSchema.safeParse({ format: 'wav', parallel: 2 }).success).toBe(false);
  });
});

describe('splitExportWindows & effectiveWorkerCount', () => {
  it('tiles even and odd frame counts cleanly without gaps or overlap', () => {
    const even = splitExportWindows({ duration: 6, fps: 30, parallel: 3, availableCores: 4 });
    expect(even.length).toBe(3);
    expect(even.map((w) => [w.startFrame, w.endFrame, w.frameCount])).toEqual([
      [0, 60, 60],
      [60, 120, 60],
      [120, 180, 60],
    ]);
    expect(even.map((w) => w.startTime)).toEqual([0, 2, 4]);

    const odd = splitExportWindows({ duration: 5, fps: 29, frames: 100, parallel: 3, startTime: 2, availableCores: 4 });
    expect(odd.reduce((acc, w) => acc + w.frameCount, 0)).toBe(100);
    expect(odd[0].startTime).toBe(2);
    expect(odd[1].startFrame).toBe(odd[0].endFrame);
    expect(odd[2].startFrame).toBe(odd[1].endFrame);
    expect(odd[2].endFrame).toBe(100);
  });

  it('clamps worker count by cores, total frames, and max workers', () => {
    expect(effectiveWorkerCount(6, 180, 4)).toBe(3);
    expect(effectiveWorkerCount(4, 180, 2)).toBe(2);
    expect(effectiveWorkerCount(4, 180, 1)).toBe(1);
    expect(effectiveWorkerCount(4, 2, 8)).toBe(2);
    expect(effectiveWorkerCount(16, 500, 16)).toBe(8);
  });

  it('resolves effective fps from explicit fps or quality tier', () => {
    expect(resolveEffectiveFps({ quality: 'draft' })).toBe(15);
    expect(resolveEffectiveFps({ quality: 'standard' })).toBe(30);
    expect(resolveEffectiveFps({ quality: 'high' })).toBe(60);
    expect(resolveEffectiveFps({ quality: 'high', fps: 24 })).toBe(24);
  });

  it('escapes concat list paths cleanly', () => {
    const out = formatConcatList(["/tmp/a'b/seg_00.mp4", '/tmp/seg_01.mp4']);
    expect(out).toBe("file '/tmp/a'\\''b/seg_00.mp4'\nfile '/tmp/seg_01.mp4'\n");
  });
});

describe('exportParallelSegments orchestration', () => {
  it('runs N isolated workers concurrently, joins segments, enforces bitrate, and cleans temp dir', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-unit-'));
    try {
      let inFlight = 0;
      let maxInFlight = 0;
      let concatCalledWith: { files: string[]; out: string; opts: Record<string, unknown> } | null = null;
      let capCalled = false;

      const res = await exportParallelSegments(
        { format: 'mp4', duration: 6, fps: 30, parallel: 3, boundedEffects: 'decompose', enforceBitrate: true, bitrate: 6_000_000 },
        'mp4',
        {
          exportDir: dir,
          availableCores: 4,
          governorTimeoutMs: 60_000,
          exec: async (code) => stubProbeFrame(code) ?? ({
            success: true,
            result: {
              ok: true,
              supportsTimeRange: true,
              programAudio: false,
              world3d: false,
              canvasSize: { width: 1920, height: 1080 },
              project: { kind: 'pinepaper-project', version: '1.0.0' },
            },
          }),
          runWorker: async (fn) => {
            inFlight++;
            maxInFlight = Math.max(maxInFlight, inFlight);
            await new Promise((r) => setTimeout(r, 10));
            try {
              return await fn({
                executeCode: async (code) => {
                  if (code.includes('loadProject')) return { success: true, result: { ok: true } };
                  const probed = stubProbeFrame(code);
                  if (probed) return probed;
                  return {
                    success: true,
                    result: {
                      success: true,
                      format: 'mp4',
                      data: 'data:video/mp4;base64,AAA=',
                      video: { encode: { container: 'mp4', codec: 'avc1.42E01E', width: 1920, height: 1080, fps: 30, durationS: 2, frames: 60, audio: null } },
                    },
                  };
                },
              });
            } finally {
              inFlight--;
            }
          },
          generateSegmentCode: (segArgs) => JSON.stringify(segArgs),
          exportOnce: async () => { throw new Error('fallback exportOnce should not be called'); },
          saveRetained: async () => { throw new Error('not retained'); },
          saveInline: async (_data, _fmt, _plat, filePath) => {
            writeFileSync(filePath, 'segment-bytes');
            return { filePath, fileSize: 13 };
          },
          ffmpeg: {
            available: async () => true,
            streams: async () => ({ ok: true, signature: '[["video","h264"]]' }),
            concat: async (files, _listFile, out, opts) => {
              concatCalledWith = { files, out, opts: opts as Record<string, unknown> };
              writeFileSync(out, 'joined-video-bytes');
              return { ok: true };
            },
          },
          enforceBitrateCap: async () => {
            capCalled = true;
            return { action: 'held', code: 'held_no_reencode', note: 'within cap' };
          },
          receipt: async (filePath) => ({
            sha256: 'deadbeef',
            bytes: 18,
            probe: { container: 'mp4', codec: 'avc1.42E01E', width: 1920, height: 1080, fps: 30, durationS: 6, frames: 180, audio: null },
            probeCheck: { tool: null, reason: 'mocked' },
          }),
        }
      );

      expect(res.isError).not.toBe(true);
      expect(maxInFlight).toBe(3);
      expect(capCalled).toBe(true);
      expect(concatCalledWith).not.toBeNull();
      expect(concatCalledWith!.files.length).toBe(3);

      const structured = res.structuredContent as Record<string, unknown>;
      expect(structured.frames).toBe(180);
      expect((structured.parallel as { workers: number }).workers).toBe(3);
      expect(existsSync(String(structured.filePath))).toBe(true);
      // Temp .parallel-* directory must be removed cleanly
      expect(readdirSync(dir).some((f) => f.startsWith('.parallel-'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('layerCache reaches every worker page, and nothing is sent when it was not asked for', async () => {
    const run = async (extra: Record<string, unknown>) => {
      const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-layercache-'));
      const segmentCalls: Array<Record<string, unknown>> = [];
      try {
        await exportParallelSegments(
          { format: 'mp4', duration: 6, fps: 30, parallel: 3, ...extra },
          'mp4',
          {
            exportDir: dir,
            availableCores: 4,
            governorTimeoutMs: 60_000,
            exec: async (code) => stubProbeFrame(code) ?? ({
              success: true,
              result: { ok: true, supportsTimeRange: true, programAudio: false, world3d: false, canvasSize: { width: 1920, height: 1080 }, project: { kind: 'pinepaper-project', version: '1.0.0' } },
            }),
            runWorker: async (fn) => fn({
              executeCode: async (code) => {
                if (code.includes('loadProject')) return { success: true, result: { ok: true } };
                const probed = stubProbeFrame(code);
                if (probed) return probed;
                segmentCalls.push(JSON.parse(code));
                return { success: true, result: { success: true, format: 'mp4', data: 'data:video/mp4;base64,AAA=', video: { encode: { container: 'mp4', codec: 'avc1.42E01E', width: 1920, height: 1080, fps: 30, durationS: 2, frames: 60, audio: null } } } };
              },
            }),
            generateSegmentCode: (segArgs) => JSON.stringify(segArgs),
            exportOnce: async () => { throw new Error('fallback exportOnce should not be called'); },
            saveRetained: async () => { throw new Error('not retained'); },
            saveInline: async (_d, _f, _p, filePath) => { writeFileSync(filePath, 'segment-bytes'); return { filePath, fileSize: 13 }; },
            ffmpeg: {
              available: async () => true,
              streams: async () => ({ ok: true, signature: '[["video","h264"]]' }),
              concat: async (_files, _list, out) => { writeFileSync(out, 'joined'); return { ok: true }; },
            },
            receipt: async () => ({ sha256: 'x', bytes: 6, probe: { container: 'mp4', codec: 'avc1.42E01E', width: 1920, height: 1080, fps: 30, durationS: 6, frames: 180, audio: null }, probeCheck: { tool: null, reason: 'mocked' } }),
          }
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
      return segmentCalls;
    };
    for (const v of ['layers', 'exact', false]) {
      const calls = await run({ layerCache: v });
      // three windows plus the boundary probe's one-frame exports (those are not segment code and are not recorded here)
      expect(calls.length).toBe(3);
      for (const c of calls) expect(c.layerCache).toBe(v);
    }
    const none = await run({});
    expect(none.length).toBe(3);
    for (const c of none) expect('layerCache' in c).toBe(false);
  });

  it("the joined film is written inside the export folder whatever the caller's platform label says", async () => {
    const root = mkdtempSync(join(tmpdir(), 'pp-parallel-label-'));
    const dir = join(root, 'a', 'b', 'exports');
    // Without the rule, join(dir, 'pinepaper_x/../../escaped/y_parallel_…') is a file in this sibling folder.
    const outside = join(root, 'a', 'b', 'escaped');
    mkdirSync(dir, { recursive: true });
    mkdirSync(outside, { recursive: true });
    try {
      const res = await exportParallelSegments(
        { format: 'mp4', duration: 6, fps: 30, parallel: 3, boundedEffects: 'decompose', platform: 'x/../../escaped/y' },
        'mp4',
        {
          exportDir: dir,
          availableCores: 4,
          governorTimeoutMs: 60_000,
          exec: async (code) => stubProbeFrame(code) ?? ({
            success: true,
            result: { ok: true, supportsTimeRange: true, programAudio: false, world3d: false, canvasSize: { width: 1920, height: 1080 }, project: { kind: 'pinepaper-project', version: '1.0.0' } },
          }),
          runWorker: async (fn) => fn({
            executeCode: async (code) => {
              if (code.includes('loadProject')) return { success: true, result: { ok: true } };
              return stubProbeFrame(code) ?? {
                success: true,
                result: { success: true, format: 'mp4', data: 'data:video/mp4;base64,AAA=', video: { encode: { container: 'mp4', codec: 'avc1.42E01E', width: 1920, height: 1080, fps: 30, durationS: 2, frames: 60, audio: null } } },
              };
            },
          }),
          generateSegmentCode: (segArgs) => JSON.stringify(segArgs),
          exportOnce: async () => { throw new Error('fallback exportOnce should not be called'); },
          saveRetained: async () => { throw new Error('not retained'); },
          saveInline: async (_data, _fmt, _plat, filePath) => { writeFileSync(filePath, 'segment-bytes'); return { filePath, fileSize: 13 }; },
          ffmpeg: {
            available: async () => true,
            streams: async () => ({ ok: true, signature: '[["video","h264"]]' }),
            concat: async (_files, _listFile, o) => { writeFileSync(o, 'joined-video-bytes'); return { ok: true }; },
          },
          receipt: async () => ({ sha256: 'deadbeef', bytes: 18, probe: { container: 'mp4', codec: 'avc1.42E01E', width: 1920, height: 1080, fps: 30, durationS: 6, frames: 180, audio: null }, probeCheck: { tool: null, reason: 'mocked' } }),
        }
      );
      expect(res.isError).not.toBe(true);
      // The film reported is directly in the export folder, it exists, and nothing was written beside that folder.
      const filePath = String((res.structuredContent as Record<string, unknown>).filePath);
      expect(dirname(filePath)).toBe(dir);
      expect(existsSync(filePath)).toBe(true);
      expect(readdirSync(outside)).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('falls back cleanly to single-page export when ffmpeg is unavailable or snapshot lacks supportsTimeRange', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-fallback-'));
    try {
      let fallbackCalls = 0;
      const noFf = await exportParallelSegments(
        { format: 'mp4', duration: 6, parallel: 3 },
        'mp4',
        {
          exportDir: dir,
          governorTimeoutMs: 60_000,
          exec: async () => ({ success: true }),
          runWorker: async () => { throw new Error('must not spawn worker'); },
          generateSegmentCode: () => '',
          exportOnce: async () => {
            fallbackCalls++;
            return { content: [{ type: 'text', text: 'fallback single' }] };
          },
          saveRetained: async () => { throw new Error('unused'); },
          saveInline: async () => { throw new Error('unused'); },
          ffmpeg: { available: async () => false, addonInstalled: async () => false, streams: async () => ({ ok: false }), concat: async () => ({ ok: false }) },
        }
      );
      expect(fallbackCalls).toBe(1);
      expect(textOf(noFf)).toContain('parallel was not used');

      const noRanges = await exportParallelSegments(
        { format: 'mp4', duration: 6, parallel: 3 },
        'mp4',
        {
          exportDir: dir,
          governorTimeoutMs: 60_000,
          exec: async () => ({ success: true, result: { ok: true, supportsTimeRange: false } }),
          runWorker: async () => { throw new Error('must not spawn worker'); },
          generateSegmentCode: () => '',
          exportOnce: async () => {
            fallbackCalls++;
            return { content: [{ type: 'text', text: 'fallback single' }] };
          },
          saveRetained: async () => { throw new Error('unused'); },
          saveInline: async () => { throw new Error('unused'); },
          ffmpeg: { available: async () => true, streams: async () => ({ ok: true }), concat: async () => ({ ok: true }) },
        }
      );
      expect(fallbackCalls).toBe(2);
      expect(textOf(noRanges)).toContain('supportsTimeRange');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a worker that throws is reported by segment and cause, and the temp dir is removed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-err-'));
    try {
      const res = await exportParallelSegments(
        { format: 'mp4', duration: 6, parallel: 2 },
        'mp4',
        {
          exportDir: dir,
          availableCores: 4,
          governorTimeoutMs: 60_000,
          exec: async () => ({
            success: true,
            result: { ok: true, supportsTimeRange: true, project: { kind: 'pinepaper-project' } },
          }),
          runWorker: async () => { throw new Error('worker crashed'); },
          generateSegmentCode: () => '',
          exportOnce: async () => ({ content: [] }),
          saveRetained: async () => { throw new Error('unused'); },
          saveInline: async () => { throw new Error('unused'); },
          ffmpeg: { available: async () => true, streams: async () => ({ ok: true }), concat: async () => ({ ok: true }) },
        }
      );
      expect(res.isError).toBe(true);
      expect(textOf(res)).toMatch(/segment 1 of 2 failed: worker crashed/);
      expect(readdirSync(dir).some((f) => f.startsWith('.parallel-'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const okProbe = { success: true, result: { ok: true, supportsTimeRange: true, programAudio: false, world3d: false, canvasSize: { width: 64, height: 64 }, project: { kind: 'pinepaper-project' } } };
  const baseDeps = (dir: string) => ({
    exportDir: dir,
    availableCores: 4,
    governorTimeoutMs: 60_000,
    exec: async (code: string) => stubProbeFrame(code) ?? okProbe,
    generateSegmentCode: (a: Record<string, unknown>) => JSON.stringify(a),
    exportOnce: async () => { throw new Error('fallback exportOnce should not be called'); },
    saveRetained: async () => { throw new Error('not retained'); },
    saveInline: async (_d: string, _f: string, _p: string, filePath: string) => { writeFileSync(filePath, 'seg'); return { filePath, fileSize: 3 }; },
    ffmpeg: {
      available: async () => true,
      streams: async () => ({ ok: true, signature: '[["video","h264"]]' }),
      concat: async (_f: string[], _l: string, out: string) => { writeFileSync(out, 'joined'); return { ok: true }; },
    },
    enforceBitrateCap: async () => ({ action: 'held', code: 'held_no_reencode', note: 'ok' }) as never,
    receipt: async () => ({ sha256: 'x', bytes: 6, probe: {}, probeCheck: { tool: null, reason: 'mocked' } }) as never,
  });

  it('segment frames passed to workers sum to the single-pass count (ceil), not the rounded one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-frames-'));
    try {
      const seen: number[] = [];
      const res = await exportParallelSegments({ format: 'mp4', duration: 7.91667, fps: 24, parallel: 3 }, 'mp4', {
        ...baseDeps(dir),
        runWorker: async (fn) => fn({
          executeCode: async (code) => code.includes('loadProject')
            ? { success: true, result: { ok: true } }
            : stubProbeFrame(code) ?? { success: true, result: { success: true, data: 'data:video/mp4;base64,AAA=' } },
        }),
        // the one-frame boundary probes are not windows
        generateSegmentCode: (a) => { if (a.frames !== 1) seen.push(a.frames as number); return JSON.stringify(a); },
      });
      expect(res.isError).not.toBe(true);
      expect(seen.reduce((x, y) => x + y, 0)).toBe(191); // ceil(7.91667 * 24); round gave 190
      expect((res.structuredContent as { frames: number }).frames).toBe(191);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('returns warnings from every segment once, tagged with the segments that raised them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-warn-'));
    try {
      let n = 0;
      const res = await exportParallelSegments({ format: 'mp4', duration: 6, fps: 30, parallel: 3 }, 'mp4', {
        ...baseDeps(dir),
        runWorker: async (fn) => {
          const mine = n++;
          return fn({
            executeCode: async (code) => code.includes('loadProject')
              ? { success: true, result: { ok: true } }
              : stubProbeFrame(code) ?? { success: true, result: { success: true, data: 'data:video/mp4;base64,AAA=', warnings: ['font fallback', ...(mine === 1 ? ['only here'] : [])], video: { warnings: [{ code: 'bitrate_exceeded', message: 'over' }] } } },
          });
        },
      });
      const w = (res.structuredContent as { warnings: Array<{ message: string; segments: number[] }> }).warnings;
      expect(w.find((x) => x.message === 'font fallback')!.segments).toEqual([0, 1, 2]);
      expect(w.find((x) => x.message === 'only here')!.segments).toEqual([1]);
      expect(w.filter((x) => x.message.startsWith('bitrate_exceeded')).length).toBe(1);
      expect(textOf(res)).toContain('only here');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('when one segment fails the others are aborted, partial files removed, and the failing segment named', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-abort-'));
    try {
      let exportsStarted = 0;
      let slowFinishedExport = false;
      const res = await exportParallelSegments({ format: 'mp4', duration: 6, fps: 30, parallel: 3 }, 'mp4', {
        ...baseDeps(dir),
        runWorker: async (fn) => {
          return fn({
            executeCode: async (code) => {
              if (code.includes('loadProject')) return { success: true, result: { ok: true } };
              const probed = stubProbeFrame(code);
              if (probed) return probed;
              exportsStarted++;
              // window 2 (it starts at 2 s) fails every time it is tried
              if ((JSON.parse(code) as { startTime: number }).startTime === 2) return { success: false, error: 'GPU lost' };
              await new Promise((r) => setTimeout(r, 40));
              slowFinishedExport = true;
              return { success: true, result: { success: true, data: 'data:video/mp4;base64,AAA=' } };
            },
          });
        },
        saveInline: async (_d, _f, _p, filePath) => { writeFileSync(filePath, 'partial'); return { filePath, fileSize: 7 }; },
      });
      expect(res.isError).toBe(true);
      expect(textOf(res)).toMatch(/segment 2 of 3 failed: export script failed: GPU lost/);
      // three windows, and the failing one is tried a second time on a fresh page before the export is failed
      expect(exportsStarted).toBe(4);
      expect(slowFinishedExport).toBe(true);
      // nothing left behind: no temp dir, no partial segments, no joined file
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('segment plan = single-pass frame range (pure)', () => {
  const durations = [0.1, 0.5, 1, 1.01, 2.5, 3.3333, 5, 6, 7.91667, 10.04, 12.345, 29.97, 59.999, 60, 90.5, 600];
  const fpsList = [24, 25, 30, 60];
  const parallels = [1, 2, 3, 4, 5, 8];
  it('segments partition exactly ceil(duration*fps) frames, contiguously, for every combination', () => {
    let combos = 0;
    for (const duration of durations) for (const fps of fpsList) for (const parallel of parallels) {
      const total = Math.ceil(duration * fps);
      expect(singlePassFrameCount({ duration, fps })).toBe(Math.max(1, total));
      const ws = splitExportWindows({ duration, fps, parallel, availableCores: 16 });
      expect(ws.reduce((a, w) => a + w.frameCount, 0)).toBe(Math.max(1, total));
      expect(ws[0].startFrame).toBe(0);
      expect(ws[ws.length - 1].endFrame).toBe(Math.max(1, total));
      ws.forEach((w, i) => {
        expect(w.frameCount).toBeGreaterThan(0);
        expect(w.endFrame - w.startFrame).toBe(w.frameCount);
        if (i > 0) expect(w.startFrame).toBe(ws[i - 1].endFrame);
      });
      combos++;
    }
    expect(combos).toBe(durations.length * fpsList.length * parallels.length);
  });
  it('an explicit frame count is used as is', () => {
    const ws = splitExportWindows({ duration: 99, fps: 24, frames: 190, parallel: 3, availableCores: 8 });
    expect(ws.reduce((a, w) => a + w.frameCount, 0)).toBe(190);
  });
  it('7.91667 s at 24 fps is 191 frames, not 190', () => {
    expect(singlePassFrameCount({ duration: 7.91667, fps: 24 })).toBe(191);
  });
});

describe('aggregateSegmentWarnings & describeSegmentFailure (pure)', () => {
  it('dedupes by text, keeps strings and coded objects, tags segments', () => {
    const out = aggregateSegmentWarnings([
      { warnings: ['a', 'b'] },
      { warnings: ['a'], video: { warnings: [{ code: 'c', message: 'm' }] } },
      null,
      { warnings: [] },
    ]);
    expect(out).toEqual([
      { message: 'a', segments: [0, 1] },
      { message: 'b', segments: [0] },
      { message: 'c: m', segments: [1] },
    ]);
  });
  it('names the segment 1-based with its cause', () => {
    expect(describeSegmentFailure(1, 3, new Error('boom'))).toBe('segment 2 of 3 failed: boom');
    expect(describeSegmentFailure(0, 2, 'x')).toBe('segment 1 of 2 failed: x');
  });
});

describe('exportParallelSegments: the studio\'s planner, the older rule, the boundary probe, retry (stub studio)', () => {
  const project = { kind: 'pinepaper-project' };
  const snap = (extra: Record<string, unknown> = {}) => ({ success: true, result: { ok: true, supportsTimeRange: true, programAudio: false, world3d: false, canvasSize: { width: 64, height: 64 }, project, ...extra } });
  const planOf = (windows: Array<[number, number]>, extra: Record<string, unknown> = {}) => ({
    ok: true, workers: windows.length, reasons: [], eligibility: { splittable: true, gain: true, projectCarries: true, reasons: [], carryReasons: [] },
    windows: windows.map(([a, b], i) => ({ index: i, startFrame: a, endFrame: b, frameCount: b - a, startTime: a / 30, duration: (b - a) / 30 })), ...extra,
  });
  /** a window's hashes: its frames' own numbers, so the film's are 0..n-1 in order whatever order the windows finish */
  const windowResult = (code: string) => {
    const a = JSON.parse(code) as { startTime: number; frames: number };
    const f0 = Math.round(a.startTime * 30);
    return { success: true, result: { success: true, data: 'data:video/mp4;base64,AAA=', video: { frameHashes: { algorithm: 'fnv1a-32/rgba', hashes: Array.from({ length: a.frames }, (_v, i) => `f${f0 + i}`) } } } };
  };
  const mk = (dir: string, over: Record<string, unknown> = {}) => {
    const calls = { exec: [] as string[], workerCodes: [] as string[], once: 0, workers: 0 };
    const deps: any = {
      exportDir: dir, availableCores: 4, availableMemoryMb: 16000, governorTimeoutMs: 60_000,
      exec: async (code: string) => { calls.exec.push(code); return stubProbeFrame(code) ?? snap(); },
      runWorker: async (fn: any) => { calls.workers++; return fn({ executeCode: async (code: string) => {
        calls.workerCodes.push(code);
        if (code.includes('loadProject')) return { success: true, result: { ok: true } };
        return stubProbeFrame(code) ?? windowResult(code);
      } }); },
      generateSegmentCode: (a: Record<string, unknown>) => JSON.stringify(a),
      exportOnce: async () => { calls.once++; return { content: [{ type: 'text', text: 'single page film' }], structuredContent: { success: true, video: { frameHashes: { hashes: ['single'] } } } }; },
      saveRetained: async () => { throw new Error('not retained'); },
      saveInline: async (_d: string, _f: string, _p: string, filePath: string) => { writeFileSync(filePath, 'seg'); return { filePath, fileSize: 3 }; },
      ffmpeg: { available: async () => true, streams: async () => ({ ok: true, signature: '[["video","h264"]]' }), concat: async (_f: string[], _l: string, out: string) => { writeFileSync(out, 'joined'); return { ok: true }; } },
      enforceBitrateCap: async () => ({ action: 'held', code: 'held_no_reencode', note: 'ok' }) as never,
      receipt: async (_f: string, meta: any) => ({ sha256: 'x', bytes: 6, probe: {}, probeCheck: { tool: null, reason: 'mocked' }, frameDigest: meta?.video?.frameHashes?.digest }) as never,
      ...over,
    };
    return { deps, calls };
  };
  const withDir = async (fn: (dir: string) => Promise<void>) => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-parallel-plan-'));
    try { await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const A = { format: 'mp4', duration: 10, fps: 30, parallel: 4 };

  it('asks the studio for its plan, with the host\'s cores and memory, and uses the windows it returns', async () => {
    await withDir(async (dir) => {
      const { deps, calls } = mk(dir, { exec: async (code: string) => { calls0.push(code); return stubProbeFrame(code) ?? snap({ plan: planOf([[0, 120], [120, 300]]) }); } });
      const calls0: string[] = [];
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      const probeCode = calls0.find((c) => c.includes('planParallelExport'))!;
      expect(probeCode).toContain('"workers":4');
      expect(probeCode).toContain('"cores":4');
      expect(probeCode).toContain('"memoryMb":16000');
      const par = (res.structuredContent as any).parallel;
      // the engine's two windows, not the four the older rule would have made
      expect(par.workers).toBe(2);
      expect(par.windows.map((w: any) => [w.startFrame, w.endFrame])).toEqual([[0, 120], [120, 300]]);
      expect(par).toMatchObject({ used: true, planner: 'engine', join: 'ffmpeg-concat-copy', boundaryProbe: { ran: true, passed: true } });
      expect(par.windows.every((w: any) => w.retried === false)).toBe(true);
    });
  });

  // What the reply CLAIMS about the frames follows what the studio reports, never more (merged #73). The real-studio test is opt-in,
  // so these two hold the wording on every run, with the stub studio.
  const framesIdenticalWith = async (extra: Record<string, unknown>) => {
    let said = '';
    await withDir(async (dir) => {
      const { deps } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf([[0, 120], [120, 300]]), ...extra }) });
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      expect((res.structuredContent as any).parallel.used).toBe(true);
      said = (res.structuredContent as any).parallel.framesIdentical;
    });
    return said;
  };
  it('a studio that reports projectExportIsExact: the reply says the frames are "expected" equal and names the probed frames', async () => {
    const said = await framesIdenticalWith({ projectExact: true });
    expect(said).toMatch(/^expected: exact project round-trip; verified at probed frames /);
    expect(said).not.toContain('not guaranteed');
  });
  it('a studio that does not report it (older, or false): the reply says "not guaranteed" and never "expected"', async () => {
    for (const extra of [{}, { projectExact: false }, { projectExact: 'yes' }]) {
      const said = await framesIdenticalWith(extra);
      expect(said).toMatch(/^not guaranteed: .*five decimals/);
      expect(said).not.toContain('expected: exact');
    }
  });

  it('a studio that says no is believed: its reasons are the reply, and the export runs on one page', async () => {
    await withDir(async (dir) => {
      const plan = { ok: false, workers: 1, windows: [], reasons: ['not splittable: motion blur (a frame reads the paint of the frame before it)'], eligibility: { splittable: false } };
      const { deps, calls } = mk(dir, { exec: async () => snap({ plan }) });
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(calls.once).toBe(1);
      expect(calls.workers).toBe(0);
      expect(textOf(res).split('\n')[0]).toContain('parallel was not used: scene not splittable: motion blur');
      expect((res.structuredContent as any).parallel).toMatchObject({ used: false, planner: 'engine', requested: 4 });
    });
  });

  it('a scene a project document cannot carry is refused with what it cannot carry, before any page is opened', async () => {
    await withDir(async (dir) => {
      const plan = planOf([[0, 150], [150, 300]], { eligibility: { splittable: true, gain: true, projectCarries: false, reasons: [], carryReasons: ['custom relation rule drift (code does not travel in a project document)'] } });
      const { deps, calls } = mk(dir, { exec: async () => snap({ plan }) });
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(calls.workers).toBe(0);
      expect(textOf(res)).toContain('does not carry custom relation rule drift');
    });
  });

  it('a studio without a planner: the older rule decides; the engine\'s own callback count no longer refuses', async () => {
    await withDir(async (dir) => {
      // unserializedCount 1 is what every scene with an item reports; it is not read
      const { deps, calls } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ unserializedCount: 1, frameCallbacks: [], customRules: [] }) });
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      expect(calls.once).toBe(0);
      const par = (res.structuredContent as any).parallel;
      expect(par).toMatchObject({ used: true, planner: 'fallback' });
      expect(par.plannerNote).toContain('studio too old to plan');
      expect(par.workers).toBe(3); // cores - 1 on 4 cores, the older cap
      for (const [extra, word] of [[{ frameCallbacks: ['physics_world'] }, 'physics_world'], [{ customRules: ['drift'] }, 'drift']] as const) {
        const d2 = mk(dir, { exec: async () => snap(extra) });
        const r2 = await exportParallelSegments(A, 'mp4', d2.deps);
        expect(d2.calls.workers).toBe(0);
        expect(textOf(r2)).toContain(word);
        expect(textOf(r2)).toContain('studio too old to plan');
      }
    });
  });

  it('a studio without a planner reads the project document\'s own list of what it cannot carry', async () => {
    await withDir(async (dir) => {
      const { deps, calls } = mk(dir, { exec: async () => snap({ project: { kind: 'pinepaper-project', unserialized: [{ kind: 'render-hook', id: 'integrator' }] } }) });
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(calls.workers).toBe(0);
      expect(textOf(res)).toContain('1 per-frame function(s) it cannot carry (render-hook integrator)');
    });
  });

  it('the probe asks the studio and the host\'s own cores: workers cannot exceed the plan\'s cap', () => {
    const code = readParallelSnapshotCode({ workers: 4, duration: 30, fps: 30, startTime: 0, format: 'mp4', cores: 2, memoryMb: 3000 });
    expect(code).toContain('supportsParallelPlan === true');
    expect(code).toContain('"cores":2');
    expect(code).toContain("k !== 'interactionSystem_behaviors'");
  });

  it('a worker that does not draw the original page\'s frame refuses the split, names the time, and the export runs on one page', async () => {
    await withDir(async (dir) => {
      const { deps, calls } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf([[0, 150], [150, 300]]) }) });
      // the original page draws frame 150 (5.000 s) as it draws it; a worker draws something else there
      const orig = deps.runWorker;
      deps.runWorker = (fn: any) => orig((w: any) => fn({ executeCode: async (code: string) => {
        const r = await w.executeCode(code);
        try { if ((JSON.parse(code) as any).startTime === 5) return { success: true, result: { success: true, video: { frameHashes: { hashes: ['different'] } } } }; } catch { /* load code */ }
        return r;
      } }));
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(calls.once).toBe(1);
      expect(textOf(res).split('\n')[0]).toBe('parallel was not used: boundary probe mismatch at 5.000 s: a worker page did not draw the frame the original page draws.');
      expect((res.structuredContent as any).parallel).toMatchObject({ used: false, boundaryProbe: { ran: true, passed: false } });
      // no window was rendered
      expect(calls.workerCodes.filter((c) => c.startsWith('{') && (JSON.parse(c) as any).frames > 1).length).toBe(0);
      expect(readdirSync(dir)).toEqual([]);
    });
  });

  it('a scene a worker cannot load is not an error: one page, with the studio\'s words', async () => {
    await withDir(async (dir) => {
      const { deps, calls } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf([[0, 150], [150, 300]]) }) });
      const orig = deps.runWorker;
      deps.runWorker = (fn: any) => orig((w: any) => fn({ executeCode: async (code: string) =>
        code.includes('loadProject') ? { success: true, result: { ok: false, error: "Cannot read properties of undefined (reading '#ffffff')" } } : w.executeCode(code) }));
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      expect(calls.once).toBe(1);
      expect(textOf(res)).toContain("a worker page could not load the scene: Cannot read properties of undefined (reading '#ffffff')");
    });
  });

  it('a window that fails once is retried on a fresh page and the result says so', async () => {
    await withDir(async (dir) => {
      const { deps, calls } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf([[0, 100], [100, 200], [200, 300]]) }) });
      let failedOnce = false;
      const orig = deps.runWorker;
      deps.runWorker = (fn: any) => orig((w: any) => fn({ executeCode: async (code: string) => {
        try { const a = JSON.parse(code) as any; if (a.frames === 100 && Math.round(a.startTime * 30) === 100 && !failedOnce) { failedOnce = true; return { success: false, error: 'renderer process died' }; } } catch { /* load */ }
        return w.executeCode(code);
      } }));
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      expect(failedOnce).toBe(true);
      expect(calls.workers).toBe(4); // three windows and one retry
      expect((res.structuredContent as any).parallel.windows.map((w: any) => w.retried)).toEqual([false, true, false]);
    });
  });

  it('a window that fails twice fails the whole export, naming the window and its frames, with nothing left behind', async () => {
    await withDir(async (dir) => {
      const { deps } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf([[0, 100], [100, 200], [200, 300]]) }) });
      const orig = deps.runWorker;
      deps.runWorker = (fn: any) => orig((w: any) => fn({ executeCode: async (code: string) => {
        try { const a = JSON.parse(code) as any; if (a.frames === 100 && Math.round(a.startTime * 30) === 100) return { success: false, error: 'renderer process died' }; } catch { /* load */ }
        return w.executeCode(code);
      } }));
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).toBe(true);
      expect(textOf(res)).toContain('segment 2 of 3 failed: export script failed: renderer process died (frames 100-199, tried twice)');
      expect((res.structuredContent as any).failedFrames).toEqual([100, 199]);
      expect(readdirSync(dir)).toEqual([]);
    });
  });

  it('the film\'s frame hashes and digest are every window\'s, in order, not the first segment\'s', async () => {
    await withDir(async (dir) => {
      const { deps } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf([[0, 100], [100, 200], [200, 300]]) }) });
      const res = await exportParallelSegments(A, 'mp4', deps);
      const want = digestFrameHashes(Array.from({ length: 300 }, (_v, i) => `f${i}`));
      expect((res.structuredContent as any).file.frameDigest).toBe(want);
      expect((res.structuredContent as any).parallel.frameDigest).toBe(want);
      expect(want.endsWith(':300')).toBe(true);
    });
  });

  // A joined file is not segment 1's file. The stub segment replies below carry every claim a real one does (bitExact, determinism,
  // a file hash, a size, a top-level probe, a bitrate); none of them may reach the joined result or the receipt's input.
  const claimingWindow = (code: string) => {
    const base = windowResult(code) as any;
    Object.assign(base.result, {
      sha256: 'seg1-sha', size: 111, probe: { container: 'mp4', codec: 'avc1', width: 64, height: 64, fps: 30, durationS: 3.333, frames: 100 },
      video: {
        ...base.result.video, bitExact: true, achievedBitrate: 123456,
        determinism: { bitExact: true, encoder: 'pinned', inputDigest: 'seg1-digest' },
        frameHashes: { ...base.result.video.frameHashes, digest: 'seg1-digest:100', count: 100 },
        encode: { container: 'mp4', codec: 'avc1.64001f', width: 64, height: 64, fps: 30, durationS: 3.333, frames: 100 },
      },
    });
    return base;
  };
  const claimingStudio = (calls: { workerCodes: string[] }) => async (fn: any) => fn({ executeCode: async (code: string) => {
    calls.workerCodes.push(code);
    if (code.includes('loadProject')) return { success: true, result: { ok: true } };
    return stubProbeFrame(code) ?? claimingWindow(code);
  } });
  const plan3 = (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf([[0, 100], [100, 200], [200, 300]]) });

  it('a joined result does not carry segment 1\'s bitExact, determinism, hash, size, probe or frame digest', async () => {
    await withDir(async (dir) => {
      const seen: any[] = [];
      const { deps, calls } = mk(dir, {
        exec: async (code: string) => plan3(code),
        receipt: async (_f: string, meta: any) => { seen.push(meta); return { sha256: 'x', bytes: 6 } as never; },
      });
      deps.runWorker = claimingStudio(calls);
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      // what the receipt is built from: the film's own length and frames, and no claim of segment 1's file
      const meta = seen[0];
      expect(JSON.stringify(meta)).not.toMatch(/seg1-sha|seg1-digest|bitExact|achievedBitrate|inputDigest|"determinism"/);
      expect(meta.size).toBeUndefined();
      expect(meta.probe).toBeUndefined();
      expect(meta.video.encode).toMatchObject({ durationS: 10, frames: 300, fps: 30 });
      // and the result itself says nothing of the kind, in the data or in the words
      const wire = JSON.stringify(res.structuredContent) + textOf(res);
      expect(wire).not.toMatch(/seg1-sha|seg1-digest|achievedBitrate|inputDigest/);
      expect(wire).not.toMatch(/"bitExact"/);
      expect(wire).not.toContain('"determinism"');
      const par = (res.structuredContent as any).parallel;
      expect(par).toMatchObject({ used: true, joined: true, segments: 3, workers: 3 });
      expect(par.bytes).toMatch(/^not guaranteed: .*container join of 3 segments.*worker count \(3\).*bitExact is not reported/);
      expect(par.automatic).toBeUndefined();
      expect(textOf(res)).toContain('Bytes: a container join of 3 segments; byte-identity is not claimed');
    });
  });

  it('the joined file\'s sha256 and size come from the joined file itself (the real receipt, no ffprobe)', async () => {
    const before = currentFfmpegRunner();
    setFfmpegRunner(null);
    try {
      await withDir(async (dir) => {
        const { deps, calls } = mk(dir, { exec: async (code: string) => plan3(code) });
        delete deps.receipt; // the real exportFileReceiptOrReason
        deps.runWorker = claimingStudio(calls);
        const res = await exportParallelSegments(A, 'mp4', deps);
        expect(res.isError).not.toBe(true);
        const sc = res.structuredContent as any;
        const { createHash } = await import('node:crypto');
        const { readFileSync } = await import('node:fs');
        const bytes = readFileSync(sc.filePath);
        expect(sc.file.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
        expect(sc.file.sha256).not.toBe('seg1-sha');
        expect(sc.file.bytes).toBe(bytes.length);
        expect(sc.fileSize).toBe(bytes.length);
        // the receipt's picture of the file is the film's, not segment 1's window
        expect(sc.file.probe).toMatchObject({ durationS: 10, frames: 300, fps: 30 });
        expect(sc.file.frames).toBe(300);
      });
    } finally { setFfmpegRunner(before); }
  });

  it('the joined digest equals a single page\'s digest of the same per-frame hashes, whatever the window split', async () => {
    const single = digestFrameHashes(Array.from({ length: 300 }, (_v, i) => `f${i}`));
    for (const windows of [[[0, 100], [100, 200], [200, 300]], [[0, 120], [120, 300]], [[0, 2], [2, 298], [298, 300]]] as Array<Array<[number, number]>>) {
      await withDir(async (dir) => {
        const { deps } = mk(dir, { exec: async (code: string) => stubProbeFrame(code) ?? snap({ plan: planOf(windows) }) });
        const res = await exportParallelSegments(A, 'mp4', deps);
        expect((res.structuredContent as any).file.frameDigest).toBe(single);
        expect((res.structuredContent as any).parallel.frameDigest).toBe(single);
        expect((res.structuredContent as any).parallel.frameDigestNote).toContain('same fold a single page applies');
      });
    }
  });

  it('a segment that returns more frame hashes than its window (a pre-roll frame leaked in) gets no digest claimed', async () => {
    await withDir(async (dir) => {
      const { deps, calls } = mk(dir, { exec: async (code: string) => plan3(code) });
      deps.runWorker = async (fn: any) => fn({ executeCode: async (code: string) => {
        calls.workerCodes.push(code);
        if (code.includes('loadProject')) return { success: true, result: { ok: true } };
        if (stubProbeFrame(code)) return stubProbeFrame(code);
        const r = windowResult(code) as any;
        r.result.video.frameHashes.hashes.unshift('preroll');
        return r;
      } });
      const res = await exportParallelSegments(A, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      const sc = res.structuredContent as any;
      expect(sc.parallel.frameDigest).toBeUndefined();
      expect(sc.file.frameDigest).toBeUndefined();
      expect(sc.parallel.frameDigestNote).toMatch(/^no frameDigest: a segment did not return exactly its own frame hashes/);
    });
  });

  it('an automatic parallel export says it was automatic and how to turn it off', async () => {
    await withDir(async (dir) => {
      const { deps } = mk(dir, {
        exec: async (code: string) => stubProbeFrame(code) ?? snap({ canvasSize: { width: 3840, height: 2160 }, plan: planOf([[0, 150], [150, 300], [300, 480]]) }),
        auto: true, minWindowFrames: 60,
      });
      const res = await exportParallelSegments({ format: 'mp4', duration: 16, fps: 30, parallel: 3 }, 'mp4', deps);
      expect(res.isError).not.toBe(true);
      const par = (res.structuredContent as any).parallel;
      expect(par.used).toBe(true);
      expect(par.automatic).toContain('chosen automatically');
      expect(par.automatic).toContain('parallel: 1');
      expect(par.automatic).toContain('deterministic: true');
      expect(textOf(res)).toContain('Parallel was chosen automatically');
    });
  });
});

describe('pinepaper_agent_export at 4K: which requests reach the parallel path (mocked studio)', () => {
  /** A studio whose every reply is a refusal: what matters is whether the parallel path asked it for a snapshot. */
  const run = async (args: Record<string, unknown>) => {
    const asked: string[] = [];
    let isolated = 0;
    const controller: any = {
      connected: true,
      connect: async () => undefined,
      withIsolatedStudioPage: async () => { isolated++; throw new Error('no isolated pages in this test'); },
      executeCode: async (code: string) => { asked.push(code); return { success: false, error: 'stub studio' }; },
    };
    try { await handleToolCall('pinepaper_agent_export', { format: 'mp4', duration: 20, fps: 30, ...args }, { executeInBrowser: true, browserController: controller, executionMode: 'puppeteer' } as never); } catch { /* the single page reports its own failure */ }
    return { snapshotAsked: asked.some((c) => c.includes('planParallelExport')), isolated };
  };
  it('no parallel and no deterministic: the automatic path is tried (it asks the studio for its snapshot)', async () => {
    expect((await run({})).snapshotAsked).toBe(true);
  });
  it('an explicit deterministic: true stays single-page: the parallel path is never entered', async () => {
    const r = await run({ deterministic: true });
    expect(r.snapshotAsked).toBe(false);
    expect(r.isolated).toBe(0);
  });
  it('an explicit parallel: 1 stays single-page', async () => {
    const r = await run({ parallel: 1 });
    expect(r.snapshotAsked).toBe(false);
    expect(r.isolated).toBe(0);
  });
  it('digestFrameHashes is the studio\'s own fold (js/core/ExportRandom.js)', () => {
    // from a real export: 60 frames whose digest the studio reported as 14f9c760:60 (see the real-studio test, which compares the whole film)
    expect(digestFrameHashes(['a', null, 'b'])).toMatch(/^[0-9a-f]{8}:3$/);
    expect(digestFrameHashes(['a', 'b'])).not.toBe(digestFrameHashes(['b', 'a']));
  });

  it('boundary probe skips heavy deterministic encoder probing by forcing deterministic: false', async () => {
    const segArgsSeen: Array<Record<string, unknown>> = [];
    const probeDir = mkdtempSync(join(tmpdir(), 'pp-par-probe-'));
    try {
      const base = {
        format: 'mp4', fps: 30, duration: 6, frames: 180, platform: 'auto', parallel: 3, deterministic: true,
      };
      const fakeExec = async (code: string) => {
        if (code.includes('planParallelExport')) {
          return {
            success: true,
            result: {
              ok: true, supportsTimeRange: true, world3d: false, project: { items: [] },
              plan: { ok: true, workers: 3, windows: [{ index: 0, startFrame: 0, endFrame: 60, frameCount: 60, startTime: 0, duration: 2 }, { index: 1, startFrame: 60, endFrame: 120, frameCount: 60, startTime: 2, duration: 2 }, { index: 2, startFrame: 120, endFrame: 180, frameCount: 60, startTime: 4, duration: 2 }] },
            },
          };
        }
        return { success: true, result: { success: true, video: { frameHashes: { hashes: ['h1'] } } } };
      };
      await exportParallelSegments(base, 'mp4', {
        exec: fakeExec,
        runWorker: async (fn) => fn({ executeCode: async (code) => {
          if (code.includes('loadProject')) return { success: true, result: { ok: true } };
          if (code.includes('probe_det_false')) return { success: true, result: { success: true, video: { frameHashes: { hashes: ['h1'] } } } };
          return { success: true, result: { success: true, data: Buffer.from('x').toString('base64') } };
        } }),
        generateSegmentCode: (a) => {
          segArgsSeen.push(a);
          return a.frames === 1 ? `probe_det_${a.deterministic}` : 'seg_run';
        },
        exportOnce: async () => ({ content: [{ type: 'text', text: 'fallback' }] }),
        saveRetained: async () => undefined,
        saveInline: async (_d, _f, _p, filePath) => { writeFileSync(filePath, 'x'); },
        exportDir: probeDir,
        governorTimeoutMs: 5000,
        ffmpeg: {
          available: async () => true,
          addonInstalled: async () => false,
          streams: async () => ({ ok: true, signature: '[["video","h264"]]' }),
          concat: async (_files, _list, out) => { writeFileSync(out, 'joined'); return { ok: true }; },
        },
        enforceBitrateCap: async () => ({ action: 'held', code: 'held_no_reencode', note: 'within cap' }),
        receipt: async () => ({ sha256: 'x', bytes: 6, probe: {}, probeCheck: { tool: null, reason: 'mocked' } }) as never,
      });
      const probeCalls = segArgsSeen.filter((s) => s.frames === 1);
      expect(probeCalls.length).toBeGreaterThanOrEqual(2);
      for (const p of probeCalls) expect(p.deterministic).toBe(false);
    } finally {
      rmSync(probeDir, { recursive: true, force: true });
    }
  });
});
