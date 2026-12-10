/**
 * agent_export { parallel: N }: split a heavy or long mp4/webm export into N contiguous
 * whole-frame timeline segments rendered concurrently across isolated browser pages, then
 * join the segments with ffmpeg (`-c copy` video, seam-free audio).
 *
 * Pairs with FxTool PR #455 (`supportsTimeRange`, unpainted preroll, `boundedEffects: 'decompose'`).
 * When a prerequisite is missing (no ffmpeg addon/binary, studio lacks `supportsTimeRange`,
 * scene uses 3D world or unserialized JS callbacks, or `N` clamps to 1), falls back cleanly to a
 * single-page export and explains why.
 */
import { mkdtemp, mkdir, rename, rm, stat, copyFile, unlink } from '../utils/fs.js';
import { cpus, freemem, totalmem } from 'node:os';
import { join } from 'node:path';
import type { CallToolResult } from '../mcp/index.js';
import { concatMp4VideoFiles } from './mp4-concat.js';
import {
  hasFfmpeg,
  hasFfmpegAddon,
  ffmpegUnavailableWhy,
  segmentStreams,
  concatSegments,
  muxAudio,
  muxSilence,
  exportFileReceiptOrReason,
  probeLines,
  receiptErrorLine,
  type ExportFileReceipt,
} from './export-file-receipt.js';
import {
  enforceBitrateCap,
  relabelForReencode,
  bitrateCapFields,
  bitrateCapLine,
  type BitrateCapOutcome,
} from './export-bitrate-cap.js';
import { boundedStructured } from './reply-fields.js';
import { exportFileLink } from '../utils/export-dir.js';

/** A caller's label as a file-name part (the same rule as handlers.ts `fileLabel`; kept here so this module does not import the handlers). */
export const safeFileLabel = (label: unknown): string => String(label ?? '').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60) || 'export';

export const MAX_PARALLEL_WORKERS = 8;

const QUALITY_FPS: Record<string, number> = {
  draft: 15,
  standard: 30,
  high: 60,
};

export interface ParallelWindow {
  index: number;
  startFrame: number;
  endFrame: number;
  frameCount: number;
  startTime: number;
  duration: number;
}

export interface ParallelSegmentExecResult {
  success: boolean;
  result?: unknown;
  error?: string;
}

export interface ParallelWorkerExecutor {
  executeCode: (
    code: string,
    takeScreenshot?: boolean,
    options?: { bypassGovernor?: boolean; governorTimeoutMs?: number; stage?: Record<string, string> }
  ) => Promise<ParallelSegmentExecResult>;
}

/** What `ExportEngine.planParallelExport` answers (the studio's parallel export planner); only what is read here. */
export interface EngineParallelPlan {
  ok?: boolean;
  error?: string;
  workers?: number;
  windows?: Array<{ index?: number; startFrame: number; endFrame: number; frameCount: number; startTime: number; duration: number }>;
  reasons?: string[];
  eligibility?: { splittable?: boolean; gain?: boolean; projectCarries?: boolean; carryReasons?: string[] };
  plan?: { clampedBy?: string; cores?: number; memoryMb?: number };
}

export interface ParallelSnapshotProbe {
  ok: boolean;
  reason?: string;
  supportsTimeRange?: boolean;
  programAudio?: boolean;
  world3d?: boolean;
  /** The studio's own plan, present only on a studio that has `supportsParallelPlan`. */
  plan?: EngineParallelPlan;
  /** Studios without a planner: frame callbacks other than the engine's own interaction callback, and custom relation rules. */
  frameCallbacks?: string[];
  customRules?: string[];
  /** Legacy count of every frame callback, the engine's own included (1 for any scene with an item): no longer read. */
  unserializedCount?: number;
  canvasSize?: { width: number; height: number } | null;
  project?: unknown;
  /** `app.exportEngine.projectExportIsExact === true`: the studio writes every number of a project document at full precision. Absent on an older studio. */
  projectExact?: boolean;
}

export interface ParallelExportDeps {
  exec: ParallelWorkerExecutor['executeCode'];
  runWorker: <T>(fn: (worker: ParallelWorkerExecutor) => Promise<T>) => Promise<T>;
  generateSegmentCode: (segmentArgs: Record<string, unknown>) => string;
  exportOnce: (args: Record<string, unknown>) => Promise<CallToolResult>;
  saveRetained: (
    worker: ParallelWorkerExecutor,
    retained: { exportId: string; size: number; format: string; chunkBytes?: number },
    platform: string,
    filePath: string
  ) => Promise<{ filePath: string; fileSize: number; chunks: number }>;
  saveInline: (data: string, format: string, platform: string, filePath: string) => Promise<{ filePath: string; fileSize: number }>;
  exportDir: string;
  governorTimeoutMs: number;
  availableCores?: number;
  /** Memory the host can give the worker pages, MB (default: the host's free memory). */
  availableMemoryMb?: number;
  /** Code that releases a retained export from a page's store (the boundary probe's one-frame exports). */
  releaseCode?: (exportId: string) => string;
  programAudio?: (seconds: number) => Promise<{ file: string } | { none: true } | { reason: string }>;
  enforceBitrateCap?: (filePath: string, format: string, opts: { enforceBitrate?: boolean; bitrate?: number }) => Promise<BitrateCapOutcome>;
  receipt?: (filePath: string, exportResult: unknown) => Promise<ExportFileReceipt | { receiptError: string }>;
  /** When true, fall back silently to single-page export unless 4K+ (>= 3840x2160) and >= 480 frames, without warning text. */
  auto?: boolean;
  /** Shortest worker window when consulting engine planner (frames; default engine 90). */
  minWindowFrames?: number;
  /** Allow pure-JS ISO-BMFF concat for video-only MP4s when ffmpeg is unavailable (default true). */
  pureJsMp4?: boolean;
  /** Ask the person to allow FFmpeg, once the export knows it will split and join (called just before ffmpeg is looked for). */
  ffmpegConsent?: () => Promise<boolean>;
  ffmpeg?: {
    available: () => Promise<boolean>;
    addonInstalled?: () => Promise<boolean>;
    streams: typeof segmentStreams;
    concat: typeof concatSegments;
    mux?: typeof muxAudio;
    silence?: typeof muxSilence;
  };
}

/** The probe the primary page answers: the studio's own plan when it has one, the facts the older rule reads when not, and the project document. */
export function readParallelSnapshotCode(o: {
  workers: number; duration: number; fps: number; startTime: number; format: string; cores: number; memoryMb: number; minWindowFrames?: number;
}): string {
  return `(function () {
  var a = (typeof app !== 'undefined' && app) || window.PinePaper;
  if (!a || !a.exportEngine) return { ok: false, reason: 'studio has no exportEngine' };
  var E = a.exportEngine;
  var world3d = typeof E.sceneHasWorld3D === 'function' ? !!E.sceneHasWorld3D() : !!a._world3d;
  var plan = null;
  if (E.supportsParallelPlan === true && typeof E.planParallelExport === 'function') {
    try { plan = E.planParallelExport(${JSON.stringify(o)}); } catch (e) { plan = { ok: false, error: String((e && e.message) || e) }; }
  }
  var callbacks = [];
  try { var cb = a._onFrameCallbacks; if (cb && cb.keys) Array.from(cb.keys()).forEach(function (k) { if (k !== '${ENGINE_OWN_CALLBACK}') callbacks.push(String(k)); }); } catch (e) {}
  var rules = [];
  try { var m = a.relationRegistry && a.relationRegistry.rules; if (m && m.forEach) m.forEach(function (def, name) { if (def && def.custom) rules.push(String(name)); }); } catch (e) {}
  var project = typeof a.exportProject === 'function' ? a.exportProject({ name: 'parallel-segment' }) : null;
  var cs = typeof a.getCanvasSize === 'function' ? a.getCanvasSize() : (a.canvasSize || null);
  return {
    ok: true,
    supportsTimeRange: E.supportsTimeRange === true,
    programAudio: E.supportsProgramAudio === true,
    world3d: world3d,
    plan: plan || undefined,
    frameCallbacks: callbacks,
    customRules: rules,
    projectExact: E.projectExportIsExact === true,
    canvasSize: cs && cs.width > 0 && cs.height > 0 ? { width: cs.width, height: cs.height } : null,
    project: project,
  };
})();`;
}

const LOAD_PARALLEL_SNAPSHOT = `(function () {
  var a = (typeof app !== 'undefined' && app) || window.PinePaper;
  if (!a || typeof a.loadProject !== 'function') return { ok: false, error: 'worker studio lacks app.loadProject' };
  var raw = window.__ppStage && window.__ppStage.ppParallelDoc;
  if (!raw) return { ok: false, error: 'missing staged project snapshot' };
  var parsed = JSON.parse(raw);
  if (parsed.canvasSize && parsed.canvasSize.width > 0 && typeof a.setCanvasSize === 'function') {
    a.setCanvasSize(parsed.canvasSize.width, parsed.canvasSize.height);
  }
  var res = a.loadProject(parsed.project, { strict: false });
  if (!res || res.ok === false) {
    return { ok: false, error: (res && res.errors && res.errors.join('; ')) || 'loadProject failed' };
  }
  return { ok: true, warnings: res.warnings || [] };
})();`;

/** Effective frames per second derived from explicit `fps` or `quality` tier. */
export function resolveEffectiveFps(args: { fps?: unknown; quality?: unknown }): number {
  const fps = Number(args.fps);
  if (Number.isFinite(fps) && fps >= 1) return fps;
  return QUALITY_FPS[String(args.quality || 'standard')] ?? 30;
}

/**
 * Clamp requested parallel worker count to the useful capacity of this host and frame budget.
 * On 4 vCPU, 3 workers are faster than 4;
 * on 1–2 cores we allow up to the core count so dual-core machines can still split into 2.
 */
export function effectiveWorkerCount(requested: number, totalFrames: number, availableCores = cpus().length): number {
  const req = Number.isFinite(requested) ? Math.floor(requested) : 1;
  const cores = Math.max(1, Number.isFinite(availableCores) ? Math.floor(availableCores) : 1);
  const coreLimit = cores <= 2 ? cores : cores - 1;
  return Math.max(1, Math.min(req, coreLimit, Math.max(1, totalFrames), MAX_PARALLEL_WORKERS));
}

/**
 * The frame count a single-pass export of this scene makes: `frames` exactly when given, else
 * `ceil(duration x fps)` (the engine's own rule for mp4/webm; see `frames` in code-generator.ts).
 * The segment plan must partition exactly this range, or the joined film differs in length
 * from the single-pass one.
 */
export function singlePassFrameCount(opts: { duration: number; fps: number; frames?: number }): number {
  if (typeof opts.frames === 'number' && opts.frames >= 1) return Math.max(1, Math.round(opts.frames));
  const fps = Math.max(1, opts.fps);
  const d = Number.isFinite(opts.duration) ? opts.duration : 5;
  return Math.max(1, Math.ceil(d * fps));
}

/** One deduplicated warning from the segment exports, with the 0-based indexes of the segments that raised it. */
export interface SegmentWarning {
  message: string;
  segments: number[];
}

function warningText(w: unknown): string | null {
  if (typeof w === 'string') return w.trim() ? w : null;
  if (w && typeof w === 'object') {
    const o = w as { message?: unknown; code?: unknown };
    if (typeof o.message === 'string' && o.message) return typeof o.code === 'string' && o.code ? `${o.code}: ${o.message}` : o.message;
    if (typeof o.code === 'string' && o.code) return o.code;
  }
  return null;
}

/**
 * Gather the warnings each segment reported (`warnings` and `video.warnings` on its payload),
 * deduplicated by text and tagged with the segments that raised them.
 * `payloads[i]` is segment i's payload.
 */
export function aggregateSegmentWarnings(payloads: Array<unknown>): SegmentWarning[] {
  const byText = new Map<string, Set<number>>();
  payloads.forEach((p, i) => {
    if (!p || typeof p !== 'object') return;
    const o = p as { warnings?: unknown; video?: { warnings?: unknown } };
    for (const list of [o.warnings, o.video?.warnings]) {
      if (!Array.isArray(list)) continue;
      for (const w of list) {
        const t = warningText(w);
        if (!t) continue;
        if (!byText.has(t)) byText.set(t, new Set());
        byText.get(t)!.add(i);
      }
    }
  });
  return [...byText.entries()].map(([message, set]) => ({ message, segments: [...set].sort((a, b) => a - b) }));
}

/** "segment 2 of 3 failed: <cause>" (1-based for people). */
export function describeSegmentFailure(index: number, total: number, cause: unknown): string {
  const c = cause instanceof Error ? cause.message : String(cause);
  return `segment ${index + 1} of ${total} failed: ${c}`;
}

/**
 * Split `[startTime, startTime + totalDuration)` into contiguous whole-frame windows
 * with zero gaps and zero overlapping frames (`sum(frameCount) === totalFrames`).
 */
export function splitExportWindows(opts: {
  duration: number;
  fps: number;
  parallel: number;
  frames?: number;
  startTime?: number;
  availableCores?: number;
}): ParallelWindow[] {
  const fps = Math.max(1, opts.fps);
  const baseStart = typeof opts.startTime === 'number' && opts.startTime > 0 ? opts.startTime : 0;
  const totalFrames = singlePassFrameCount({ duration: opts.duration, fps, frames: opts.frames });
  const workers = effectiveWorkerCount(opts.parallel, totalFrames, opts.availableCores);
  const windows: ParallelWindow[] = [];
  for (let i = 0; i < workers; i++) {
    const startFrame = Math.floor((i * totalFrames) / workers);
    const endFrame = Math.floor(((i + 1) * totalFrames) / workers);
    const frameCount = endFrame - startFrame;
    if (frameCount <= 0) continue;
    windows.push({
      index: windows.length,
      startFrame,
      endFrame,
      frameCount,
      startTime: baseStart + startFrame / fps,
      duration: frameCount / fps,
    });
  }
  return windows;
}

/** Format an `ffmpeg` concat demuxer file list with absolute-safe single-quote escaping. */
export function formatConcatList(files: string[]): string {
  return files.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n';
}

/** The engine's own per-frame callback, present in every scene with an item: it is rebuilt from the project, so it is not a reason to refuse. */
const ENGINE_OWN_CALLBACK = 'interactionSystem_behaviors';

/** Seconds of a frame count, printed the way a reason reads: 10.000 s. */
const secs = (t: number) => `${t.toFixed(3)} s`;

/**
 * The FNV-1a fold the studio uses for `frameHashes.digest` (js/core/ExportRandom.js `digestFrameHashes`): the digest of
 * the whole film's hashes in order, so a parallel export's `file.frameDigest` is the single pass's own.
 */
export function digestFrameHashes(hashes: Array<string | null>): string {
  let h = 2166136261;
  for (const x of hashes) {
    const s = x == null ? '-' : String(x);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= 44; h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0') + ':' + hashes.length;
}

/** What a boundary probe frame gave: the hash the exporter reports for it, or why none. */
async function probeFrameHash(
  run: ParallelWorkerExecutor['executeCode'],
  code: string,
  governorTimeoutMs: number,
  release: ((exportId: string) => string) | undefined
): Promise<{ hash?: string; why?: string }> {
  const r = await run(code, false, { governorTimeoutMs });
  const p = r.result as { success?: boolean; error?: string; retained?: boolean; exportId?: string; video?: { frameHashes?: { hashes?: unknown } } } | undefined;
  if (p?.retained === true && typeof p.exportId === 'string' && release) {
    await run(release(p.exportId), false, { bypassGovernor: true }).catch(() => undefined);
  }
  if (!r.success || !p || p.success === false) return { why: `its one-frame export failed: ${p?.error || r.error || 'no reason given'}` };
  const h = Array.isArray(p.video?.frameHashes?.hashes) ? (p.video!.frameHashes!.hashes as unknown[])[0] : undefined;
  return typeof h === 'string' && h ? { hash: h } : { why: 'the studio gave no frame hash for it' };
}

interface ProbeVerdict { ok: boolean; reason?: string; ms: number }

/** What the automatic path's wrapper needs to know about the run it wraps. */
interface AutoRunState { fellBack: boolean }

/**
 * Parallel is chosen on the caller's behalf only when the caller gave no `parallel`, so it must never make an export fail that a
 * single page would have finished. A refusal, a failed window, a failed join and any other error in the automatic path end in the
 * single-page export, and the reply says that this happened and why. An explicit `parallel: N` keeps its stricter contract: a
 * window that fails twice fails the export.
 */
export async function exportParallelSegments(
  args: Record<string, unknown>,
  format: string,
  deps: ParallelExportDeps
): Promise<CallToolResult> {
  const state: AutoRunState = { fellBack: false };
  if (!deps.auto) return runParallelSegments(args, format, deps, state);
  try {
    return await runParallelSegments(args, format, deps, state);
  } catch (e) {
    // The single-page export itself failed: that error is the answer, and a second single-page run would repeat it.
    if (state.fellBack) throw e;
    const { parallel: rawParallel, ...baseArgs } = args;
    const why = `an error in the parallel export (${e instanceof Error ? e.message : String(e)})`;
    state.fellBack = true;
    const r = await deps.exportOnce(baseArgs);
    return fellBackReply(r, why, Number(rawParallel ?? 1), undefined, {});
  }
}

/** The single-page reply of an automatic export that fell back after trying to split: the reason in its words and in its result. */
function fellBackReply(
  r: CallToolResult,
  why: string,
  requested: number,
  planner: 'engine' | 'fallback' | undefined,
  extra: Record<string, unknown>
): CallToolResult {
  const note = `parallel was chosen automatically and did not finish, so this export ran on one page: ${why}.`;
  const info = { used: false, requested, automatic: true, fellBack: true, reason: why, ...(planner ? { planner } : {}), ...extra };
  const structured = r.structuredContent && typeof r.structuredContent === 'object' ? { ...(r.structuredContent as Record<string, unknown>), parallel: info } : undefined;
  return { ...r, ...(structured ? { structuredContent: structured } : {}), content: [{ type: 'text' as const, text: note }, ...(r.content ?? [])] };
}

async function runParallelSegments(
  args: Record<string, unknown>,
  format: string,
  deps: ParallelExportDeps,
  state: AutoRunState
): Promise<CallToolResult> {
  const ff = deps.ffmpeg ?? {
    available: hasFfmpeg,
    addonInstalled: hasFfmpegAddon,
    streams: segmentStreams,
    concat: concatSegments,
    mux: muxAudio,
    silence: muxSilence,
  };
  const { parallel: rawParallel, ...baseArgs } = args;
  const requestedWorkers = Number(rawParallel ?? 1);
  let planner: 'engine' | 'fallback' | undefined;
  let plannerNote: string | undefined;

  /** Set when the workers start: an automatic export that never got that far stays silent about why it ran whole. */
  let attempted = false;
  /** One page, with the reason in the reply's own words AND in its structured result (silent when auto-selected and no split was tried). */
  const whole = async (why: string, extra: Record<string, unknown> = {}): Promise<CallToolResult> => {
    state.fellBack = true;
    const r = await deps.exportOnce(baseArgs);
    if (deps.auto && !attempted) return r;
    if (deps.auto) return fellBackReply(r, why, requestedWorkers, planner, extra);
    const note = `parallel was not used: ${why}.`;
    const info = { used: false, requested: requestedWorkers, reason: why, ...(planner ? { planner } : {}), ...extra };
    const structured = r.structuredContent && typeof r.structuredContent === 'object' ? { ...(r.structuredContent as Record<string, unknown>), parallel: info } : undefined;
    return { ...r, ...(structured ? { structuredContent: structured } : {}), content: [{ type: 'text' as const, text: note }, ...(r.content ?? [])] };
  };

  if (format !== 'mp4' && format !== 'webm') {
    return whole(`parallel exports split mp4 or webm video timelines, and "${format}" is not mp4 or webm`);
  }
  if (args.estimateOnly === true) {
    return whole('estimateOnly renders no frames');
  }
  if (args.motionBlur !== undefined) {
    return whole('scene not splittable: motion blur spans across pre-roll subframes and renders best on a single page');
  }
  let usePureJsJoin = false;
  if (deps.ffmpegConsent) await deps.ffmpegConsent();
  if (!(await ff.available())) {
    if (format === 'mp4' && deps.pureJsMp4 !== false) {
      usePureJsJoin = true;
    } else {
      const hasAddon = ff.addonInstalled ? await ff.addonInstalled() : await hasFfmpegAddon();
      return whole(
        hasAddon
          ? 'ffmpeg not found: it is not on PATH, and parallel segments are joined with it'
          : `ffmpeg not available: joining parallel segments requires it, so this export ran on a single page: ${(await ffmpegUnavailableWhy()) ?? 'ffmpeg did not start'}`
      );
    }
  }

  const fps = resolveEffectiveFps(args);
  const duration = Number(args.duration ?? 5);
  const startTime = typeof args.startTime === 'number' ? args.startTime : 0;
  const explicitFrames = typeof args.frames === 'number' ? args.frames : undefined;
  const hostCores = deps.availableCores ?? cpus().length;
  // macOS keeps large reclaimable file/inactive page caches so freemem() drastically underreports usable RAM.
  const freeMb = Math.floor(freemem() / 1048576);
  const macFloorMb = process.platform === 'darwin' ? Math.floor((totalmem() * 0.45) / 1048576) : 0;
  const hostMemoryMb = deps.availableMemoryMb ?? Math.max(freeMb, macFloorMb);
  const totalFramesAsked = singlePassFrameCount({ duration, fps, frames: explicitFrames });
  if (deps.auto && totalFramesAsked < 480) {
    return whole('auto-parallel applies to 4K+ (>= 3840x2160) exports with >= 480 frames');
  }

  const probeRes = await deps.exec(
    readParallelSnapshotCode({
      workers: requestedWorkers,
      duration: totalFramesAsked / fps,
      fps,
      startTime,
      format,
      cores: hostCores,
      memoryMb: hostMemoryMb,
      ...(deps.minWindowFrames ? { minWindowFrames: deps.minWindowFrames } : {}),
    }),
    false,
    { bypassGovernor: true }
  );
  const probe = probeRes.result as ParallelSnapshotProbe | undefined;
  if (!probeRes.success || !probe || !probe.ok) {
    return whole(probe?.reason ?? probeRes.error ?? 'studio did not report its parallel export snapshot');
  }
  if (probe.supportsTimeRange !== true) {
    return whole('this studio build does not support time-range rendering (supportsTimeRange)');
  }
  if (probe.world3d) {
    return whole('scene not splittable: the scene uses a 3D world layer, which requires drawing pre-roll frames continuously');
  }
  if (deps.auto) {
    const scale = Math.max(1, Number(args.scale) || 1);
    const px = ((Number(probe.canvasSize?.width) || 0) * scale) * ((Number(probe.canvasSize?.height) || 0) * scale);
    if (px < 3840 * 2160 || totalFramesAsked < 480) {
      return whole('auto-parallel applies to 4K+ (>= 3840x2160) exports with >= 480 frames');
    }
  }
  if (!probe.project) {
    return whole('studio could not serialize the project snapshot (app.exportProject)');
  }

  // WHICH WINDOWS. The studio's own plan when it has one (feature-detected on the page, never assumed); else the older rule
  // minus the callback count that refused every scene with an item.
  let windows: ParallelWindow[];
  if (probe.plan) {
    planner = 'engine';
    const p = probe.plan;
    if (p.error) return whole(`the studio's parallel planner failed: ${p.error}`);
    if (!p.ok) {
      return whole((p.reasons && p.reasons.length ? p.reasons.join('; ') : 'the studio planned a single page').replace(/^not splittable:/, 'scene not splittable:'));
    }
    if (p.eligibility && p.eligibility.projectCarries === false) {
      return whole(`scene not splittable here: a worker page loads the scene from a project document, which does not carry ${(p.eligibility.carryReasons ?? ['part of this scene']).join('; ')}`);
    }
    windows = (p.windows ?? []).map((w, i) => ({
      index: i, startFrame: w.startFrame, endFrame: w.endFrame, frameCount: w.frameCount, startTime: w.startTime, duration: w.duration,
    }));
  } else {
    planner = 'fallback';
    plannerNote = 'studio too old to plan: this studio has no planParallelExport, so the older rule decided';
    if ((probe.frameCallbacks ?? []).length > 0) {
      return whole(`scene not splittable: the scene uses per-frame callbacks (${probe.frameCallbacks!.join(', ')}) that do not serialize across worker pages (${plannerNote})`);
    }
    const unserialized = (probe.project as { unserialized?: Array<{ kind?: string; id?: string }> } | undefined)?.unserialized;
    if (Array.isArray(unserialized) && unserialized.length > 0) {
      return whole(`scene not splittable: the project document lists ${unserialized.length} per-frame function(s) it cannot carry (${unserialized.slice(0, 4).map((u) => `${u.kind ?? 'function'} ${u.id ?? ''}`.trim()).join(', ')}) (${plannerNote})`);
    }
    if ((probe.customRules ?? []).length > 0) {
      return whole(`scene not splittable: custom relation rules (${probe.customRules!.join(', ')}) are code, which a project document does not carry (${plannerNote})`);
    }
    windows = splitExportWindows({ duration, fps, frames: explicitFrames, parallel: requestedWorkers, startTime, availableCores: deps.availableCores });
  }
  if (windows.length <= 1) {
    return whole('only 1 worker window is available for this host core count or frame count');
  }

  const startedAt = Date.now();
  await mkdir(deps.exportDir, { recursive: true });
  const tempDir = await mkdtemp(join(deps.exportDir, '.parallel-'));
  const snapshotJson = JSON.stringify({ project: probe.project, canvasSize: probe.canvasSize });
  const platform = String(args.platform || 'auto');

  const abort = new AbortController();
  let firstFailure: { index: number; cause: unknown } | null = null;
  const aborted = () => {
    if (abort.signal.aborted) throw new Error('aborted: another segment failed');
  };
  const loadWarnings: unknown[][] = [];
  const retried: boolean[] = [];
  const finalFileHolder: { path?: string } = {};
  const segPathOf = (i: number) => join(tempDir, `seg_${String(i).padStart(2, '0')}.${format}`);

  // THE BOUNDARY PROBE. A worker loads the scene from a project document, and a document does not carry everything
  // (a custom rule, a physics body, a burst emitter; the studio names the ones it knows, this catches the ones nobody
  // listed). Before any window renders, the first frame of the timeline and the first frame of the second window are drawn
  // on the ORIGINAL page and on worker 0; the hashes must be equal. Anything else: the split is refused, with the time, and
  // the export runs on one page.
  const probeTimes = [windows[0].startTime, windows[1].startTime];
  // Boundary probe only inspects raw canvas frameHashes (pre-encode), so skip the heavy deterministic encoder probe.
  const probeCodeAt = (t: number) => deps.generateSegmentCode({ ...(({ duration: _d, ...rest }) => rest)(baseArgs as Record<string, unknown>), format, fps, startTime: t, frames: 1, deterministic: false });
  const probeStartedAt = Date.now();
  let settleVerdict!: (v: ProbeVerdict) => void;
  const verdict = new Promise<ProbeVerdict>((ok) => { settleVerdict = ok; });
  let verdictSettled = false;
  const settle = (v: Omit<ProbeVerdict, 'ms'>) => { if (verdictSettled) return; verdictSettled = true; settleVerdict({ ...v, ms: Date.now() - probeStartedAt }); };
  const originalHashes = (async () => {
    const out: Array<{ hash?: string; why?: string }> = [];
    for (const t of probeTimes) out.push(await probeFrameHash(deps.exec, probeCodeAt(t), deps.governorTimeoutMs, deps.releaseCode).catch((e) => ({ why: e instanceof Error ? e.message : String(e) })));
    return out;
  })();
  const compareProbe = async (worker: ParallelWorkerExecutor): Promise<void> => {
    const mine: Array<{ hash?: string; why?: string }> = [];
    for (const t of probeTimes) mine.push(await probeFrameHash(worker.executeCode, probeCodeAt(t), deps.governorTimeoutMs, deps.releaseCode));
    const theirs = await originalHashes;
    for (let i = 0; i < probeTimes.length; i++) {
      if (!theirs[i].hash) return settle({ ok: false, reason: `boundary probe could not read the original page's frame at ${secs(probeTimes[i])}: ${theirs[i].why}` });
      if (!mine[i].hash) return settle({ ok: false, reason: `boundary probe could not read a worker page's frame at ${secs(probeTimes[i])}: ${mine[i].why}` });
      if (mine[i].hash !== theirs[i].hash) return settle({ ok: false, reason: `boundary probe mismatch at ${secs(probeTimes[i])}: a worker page did not draw the frame the original page draws` });
    }
    settle({ ok: true });
  };

  type WindowRun = { file: string; payload: Record<string, unknown> | undefined } | { refused: string };
  const runOnce = (w: ParallelWindow, attempt: number): Promise<WindowRun> => {
    const segPath = segPathOf(w.index);
    return deps.runWorker(async (worker): Promise<WindowRun> => {
      aborted();
      const loadRes = await worker.executeCode(LOAD_PARALLEL_SNAPSHOT, false, {
        bypassGovernor: true,
        stage: { ppParallelDoc: snapshotJson },
      });
      aborted();
      const loadPayload = loadRes.result as { ok?: boolean; error?: string; warnings?: unknown[] } | undefined;
      const probing = w.index === 0 && !verdictSettled;
      if (!loadRes.success || !loadPayload?.ok) {
        const why = `could not load the scene: ${loadPayload?.error || loadRes.error || 'unknown error'}`;
        // the probing worker's load decides the split: a scene a worker cannot load is not split, and is not an error
        if (probing) { settle({ ok: false, reason: `a worker page ${why}` }); return { refused: `a worker page ${why}` }; }
        // another worker's load failing while the probing worker has not judged yet is the same finding, not a window failure
        const judged = await verdict;
        if (!judged.ok) return { refused: judged.reason ?? 'boundary probe refused the split' };
        throw new Error(why);
      }
      if (Array.isArray(loadPayload.warnings) && loadPayload.warnings.length) loadWarnings[w.index] = loadPayload.warnings;
      if (probing) await compareProbe(worker).catch((e) => settle({ ok: false, reason: `boundary probe failed: ${e instanceof Error ? e.message : String(e)}` }));
      const v = await verdict;
      aborted();
      if (!v.ok) return { refused: v.reason ?? 'boundary probe refused the split' };

      const segArgs: Record<string, unknown> = { ...baseArgs, format, fps, startTime: w.startTime, frames: w.frameCount };
      delete segArgs.duration;
      // The join writes the soundtrack as AAC, so a worker must not refuse its segment for having only Opus.
      if (format === 'mp4') delete segArgs.audioCodec;
      const expRes = await worker.executeCode(deps.generateSegmentCode(segArgs), false, { governorTimeoutMs: deps.governorTimeoutMs });
      aborted();
      if (!expRes.success) {
        throw new Error(`export script failed: ${expRes.error || 'unknown error'}`);
      }
      const payload = expRes.result as { success?: boolean; error?: string; retained?: boolean; exportId?: string; size?: number; chunkBytes?: number; data?: string; warnings?: unknown[]; video?: { warnings?: unknown[] } } | undefined;
      if (!payload || payload.success === false) {
        throw new Error(`studio refused the export: ${payload?.error || 'no reason given'}`);
      }
      if (payload.retained === true && typeof payload.exportId === 'string') {
        await deps.saveRetained(
          worker,
          { exportId: payload.exportId, size: Number(payload.size) || 0, format, chunkBytes: Number(payload.chunkBytes) || undefined },
          platform,
          segPath
        );
      } else if (typeof payload.data === 'string' && payload.data.length > 0) {
        await deps.saveInline(payload.data, format, platform, segPath);
      } else {
        throw new Error('no export data returned');
      }
      aborted();
      if (attempt > 0) retried[w.index] = true;
      return { file: segPath, payload };
    });
  };

  /** A window that fails is tried once more on a fresh page; a second failure fails the whole export and names the window. */
  const runWindow = async (w: ParallelWindow): Promise<WindowRun> => {
    let cause: unknown;
    let realCause: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await runOnce(w, attempt);
      } catch (e) {
        cause = e;
        if (!(e instanceof Error && e.message.startsWith('aborted:'))) realCause = e;
        if (abort.signal.aborted) break;
        await unlink(segPathOf(w.index)).catch(() => undefined);
      }
    }
    const reported = realCause ?? cause;
    // the probing worker that could not even judge: the others are waiting on it, and the export is failing anyway
    if (w.index === 0) settle({ ok: false, reason: 'the probing worker page failed before the boundary probe could judge' });
    // the first real failure aborts the rest; later "aborted" errors are consequences, not causes
    const consequence = reported instanceof Error && reported.message.startsWith('aborted:');
    if (!consequence) {
      // when several windows fail at once the one reported is the earliest in the film, not the one that lost a race
      if (!firstFailure || w.index < firstFailure.index) firstFailure = { index: w.index, cause: reported };
      abort.abort();
    }
    throw cause;
  };

  try {
    attempted = true;
    const settled = await Promise.allSettled(windows.map((w) => runWindow(w)));

    if (firstFailure) {
      // every worker has settled, so no partial file can appear after this point
      await Promise.all(windows.map((w) => unlink(segPathOf(w.index)).catch(() => undefined)));
      const { index, cause } = firstFailure as { index: number; cause: unknown };
      const w = windows[index];
      // Chosen for the caller, not asked for by them: one page may well finish what a window could not.
      if (deps.auto) return await whole(describeSegmentFailure(index, windows.length, cause), { failedSegment: index, segments: windows.length });
      const text = `Parallel export failed and was stopped; no file was written. ${describeSegmentFailure(index, windows.length, cause)} (frames ${w.startFrame}-${w.endFrame - 1}, tried twice).`;
      return {
        isError: true,
        structuredContent: { success: false, error: text, failedSegment: index, segments: windows.length, failedFrames: [w.startFrame, w.endFrame - 1] },
        content: [{ type: 'text' as const, text }],
      };
    }
    const runs = settled.map((r) => (r as PromiseFulfilledResult<WindowRun>).value);
    const refusal = runs.find((r): r is { refused: string } => 'refused' in r);
    if (refusal) {
      await Promise.all(windows.map((w) => unlink(segPathOf(w.index)).catch(() => undefined)));
      return await whole(refusal.refused, { boundaryProbe: { ran: true, passed: false, ms: Date.now() - probeStartedAt } });
    }
    const segmentFiles = runs as Array<{ file: string; payload: Record<string, unknown> | undefined }>;
    const probeVerdict = await verdict;

    const files = segmentFiles.map((s) => s.file);
    const totalFrames = windows.reduce((acc, w) => acc + w.frameCount, 0);
    const totalSeconds = Math.round((totalFrames / fps) * 1000) / 1000;
    // The label is the caller's: only [A-Za-z0-9_-] of it reaches a file name, so the film cannot be written outside exportDir.
    const finalFile = join(deps.exportDir, `pinepaper_${safeFileLabel(platform)}_parallel_${Date.now()}.${format}`);
    finalFileHolder.path = finalFile;
    const listFile = join(tempDir, 'concat.txt');

    let audioNote: string | undefined;
    let joinMethod: string = 'ffmpeg-concat-copy';
    if (usePureJsJoin) {
      const allAudioSilentOrAbsent = segmentFiles.every((s) => {
        const p = s.payload as { video?: { audioTrack?: unknown }; audio?: { silent?: unknown } } | undefined;
        if (p?.audio?.silent === false) return false;
        const track = p?.video?.audioTrack;
        if (typeof track === 'string' && track !== 'silent' && track !== 'none') return false;
        return true;
      });
      const joined = await concatMp4VideoFiles(files, finalFile, { allowAudio: allAudioSilentOrAbsent });
      if (!joined.ok) {
        finalFileHolder.path = undefined;
        await Promise.all(files.map((f) => unlink(f).catch(() => undefined)));
        return await whole(joined.reason);
      }
      joinMethod = 'pure-js-mp4-concat';
    } else {
      const sigs = await Promise.all(files.map((f) => ff.streams(f)));
      const badIdx = sigs.findIndex((s) => !s.ok || s.signature !== sigs[0].signature);
      if (badIdx >= 0) {
        return await whole(`segment ${badIdx + 1} stream layout differed from segment 1 (${sigs[badIdx].reason || 'mismatch'})`);
      }
      const hasAudio = /"audio"/.test(sigs[0].signature ?? '');
      const useProgramAudio = probe.programAudio === true && !!deps.programAudio && !!ff.mux && hasAudio;
      if (useProgramAudio) {
        const videoOnly = join(tempDir, `video_only.${format}`);
        const joined = await ff.concat(files, listFile, videoOnly, { format, videoOnly: true });
        if (!joined.ok) throw new Error(`ffmpeg concat failed: ${joined.reason || 'unknown error'}`);
        const wav = await deps.programAudio!(totalSeconds);
        if ('none' in wav) {
          const quiet = ff.silence ? await ff.silence(videoOnly, finalFile, { format, seconds: totalSeconds }) : { ok: false };
          if (!quiet.ok) await copyFile(videoOnly, finalFile);
          audioNote = 'the program has no sound';
        } else if ('reason' in wav) {
          return await whole(`program audio could not be rendered: ${wav.reason}`);
        } else {
          try {
            const muxed = await ff.mux!(videoOnly, wav.file, finalFile, { format, seconds: totalSeconds });
            if (!muxed.ok) throw new Error(`ffmpeg audio mux failed: ${muxed.reason || 'unknown error'}`);
            audioNote = 'program audio rendered whole and muxed without seam gaps';
          } finally {
            await unlink(wav.file).catch(() => undefined);
          }
        }
      } else {
        const tempOut = join(tempDir, `joined.${format}`);
        const joined = await ff.concat(files, listFile, tempOut, { audio: hasAudio, format });
        if (!joined.ok) throw new Error(`ffmpeg concat failed: ${joined.reason || 'unknown error'}`);
        await rename(tempOut, finalFile).catch(async () => {
          await copyFile(tempOut, finalFile);
        });
        if (hasAudio) audioNote = 'audio re-encoded cleanly across segment boundaries';
      }
    }

    const cap = await (deps.enforceBitrateCap ?? enforceBitrateCap)(finalFile, format, {
      enforceBitrate: args.enforceBitrate === true,
      bitrate: typeof args.bitrate === 'number' ? args.bitrate : undefined,
    });

    const firstMeta = (segmentFiles[0]?.payload as Record<string, unknown>) ?? {};
    const firstVideo = (firstMeta.video as Record<string, unknown> | undefined) ?? {};
    const firstEncode = (firstVideo.encode as Record<string, unknown> | undefined) ?? {};
    // THE FILM'S frame hashes: every window's, in order. Segment 1's alone describe one window of the film.
    // The digest is claimed only when each window returned exactly its own frames (no pre-roll frame among them, none missing): then
    // the concatenation is the list a single pass hashes, and the digest is the single pass's fold of it.
    const windowHashes = segmentFiles.map((sf) => (sf.payload as { video?: { frameHashes?: { hashes?: unknown } } } | undefined)?.video?.frameHashes?.hashes);
    const windowsCountedRight = windowHashes.every((h, i) => Array.isArray(h) && h.length === windows[i].frameCount);
    const filmHashes = windowsCountedRight ? (windowHashes as Array<Array<string | null>>).flat() : null;
    const filmDigest = filmHashes ? digestFrameHashes(filmHashes) : null;
    const hashAlgorithm = (firstVideo.frameHashes as { algorithm?: string } | undefined)?.algorithm ?? 'fnv1a-32/rgba';
    // What the receipt is built from: the stream layout of the joined file (checked against it by ffprobe) and the film's own length
    // and frames. Nothing else of segment 1's reply goes in: not its file hash, size, bitExact, determinism, bitrate, top-level probe
    // or frame hashes, which describe segment 1's file or window alone.
    const syntheticMeta: Record<string, unknown> = {
      duration: totalSeconds,
      ...(firstMeta.audio !== undefined ? { audio: firstMeta.audio } : {}),
      video: {
        ...(firstVideo.audioCodec !== undefined ? { audioCodec: firstVideo.audioCodec } : {}),
        ...(filmHashes
          ? { frameHashes: { algorithm: hashAlgorithm, count: filmHashes.length, digest: filmDigest, hashes: filmHashes, unread: filmHashes.filter((h) => h == null).length } }
          : {}),
        encode: {
          container: firstEncode.container,
          codec: firstEncode.codec,
          width: firstEncode.width,
          height: firstEncode.height,
          durationS: totalSeconds,
          frames: totalFrames,
          fps,
        },
        frames: { fed: totalFrames },
      },
    };
    const receipt = await (deps.receipt ?? exportFileReceiptOrReason)(finalFile, syntheticMeta);
    relabelForReencode(syntheticMeta, receipt as Record<string, unknown>, cap);

    const fileSize = 'bytes' in receipt ? receipt.bytes : (await stat(finalFile)).size;
    const wallMs = Date.now() - startedAt;
    const warnings = aggregateSegmentWarnings(segmentFiles.map((sf, i) => {
      const p = sf.payload as { warnings?: unknown[]; video?: { warnings?: unknown[] } } | undefined;
      return { warnings: [...(loadWarnings[i] ?? []), ...(Array.isArray(p?.warnings) ? p!.warnings! : [])], video: { warnings: p?.video?.warnings } };
    }));
    const cleanResult = {
      success: true,
      format,
      platform,
      filePath: finalFile,
      fileSize,
      duration: totalSeconds,
      fps,
      frames: totalFrames,
      file: receipt,
      ...(audioNote ? { audio: audioNote } : {}),
      ...bitrateCapFields(cap),
      ...(warnings.length ? { warnings } : {}),
      parallel: {
        used: true,
        requested: requestedWorkers,
        workers: windows.length,
        planner,
        ...(plannerNote ? { plannerNote } : {}),
        join: joinMethod,
        joined: true,
        segments: windows.length,
        ...(deps.auto ? { automatic: `parallel was chosen automatically (a 4K or larger export of 480 or more frames, with no parallel or deterministic given). Pass parallel: 1, or deterministic: true, for a single-page export.` } : {}),
        // What is NOT claimed about the bytes. A joined file has no bitExact and no determinism block of its own: the segments' were about
        // each segment's file. The frames are what can be compared (frameDigest, below); the bytes of a join depend on how it was split.
        bytes: `not guaranteed: this file is a container join of ${windows.length} segment${windows.length === 1 ? '' : 's'}, each encoded on its own page. Its bytes depend on the worker count (${windows.length}) and on which host chose it, so its sha256 is not comparable with a single-page export's or with a run at another worker count. bitExact is not reported for a joined file. To get the single-page, byte-identical behaviour where it holds, pass parallel: 1 (or deterministic: true).`,
        frameDigestNote: filmDigest
          ? 'frameDigest folds every segment\'s frame hashes in order, the same fold a single page applies to its own frames; it compares pictures handed to the encoders, not bytes.'
          : 'no frameDigest: a segment did not return exactly its own frame hashes, so none is claimed for the film.',
        boundaryProbe: { ran: true, passed: true, atSeconds: probeTimes, ms: probeVerdict.ms },
        // What is and is not claimed. A studio that writes exact project numbers (`projectExportIsExact`) round-trips the scene, so the
        // frames are expected to equal a single pass's; the probe checked two of them. An older studio stores five decimals, so a frame
        // can differ by one level on a few pixels and `frameDigest` can differ from a single pass's.
        framesIdentical: probe.projectExact === true
          ? `expected: exact project round-trip; verified at probed frames ${probeTimes.map(secs).join(' and ')}`
          : `not guaranteed: this studio's project document stores numbers to five decimals, so a frame can differ from a single pass's by one level on a few pixels, and frameDigest can differ from a single pass's; the original page and a worker page drew equal frames at ${probeTimes.map(secs).join(' and ')}`,
        ...(filmDigest ? { frameDigest: filmDigest } : {}),
        wallMs,
        windows: windows.map((w) => ({
          index: w.index,
          startFrame: w.startFrame,
          endFrame: w.endFrame,
          frameCount: w.frameCount,
          startTime: w.startTime,
          duration: w.duration,
          retried: retried[w.index] === true,
        })),
      },
    };
    return {
      structuredContent: boundedStructured(cleanResult),
      content: [
        {
          type: 'text' as const,
          text:
            `Export saved to file:\n\nFile: ${finalFile}\nFormat: ${format}\nSize: ${(fileSize / 1024).toFixed(1)} KB\nPlatform: ${platform}\n`
            + `Parallel workers: ${windows.length} (${totalFrames} frames joined in ${(wallMs / 1000).toFixed(2)}s)\n`
            + (deps.auto ? 'Parallel was chosen automatically; pass parallel: 1 or deterministic: true for a single-page export.\n' : '')
            + `Bytes: a container join of ${windows.length} segment${windows.length === 1 ? '' : 's'}; byte-identity is not claimed (bitExact is not reported for a joined file).\n`
            + (audioNote ? `Audio: ${audioNote}\n` : '')
            + bitrateCapLine(cap)
            + warnings.map((w) => `Warning (segment ${w.segments.map((n) => n + 1).join(', ')}): ${w.message}\n`).join('')
            + receiptErrorLine(receipt)
            + ('receiptError' in receipt ? '' : probeLines(receipt))
            + `\nResult: ${JSON.stringify(cleanResult, null, 2)}`,
        },
        exportFileLink(finalFile, fileSize),
      ],
    };
  } catch (e) {
    if (finalFileHolder.path) await unlink(finalFileHolder.path).catch(() => undefined);
    throw e;
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
