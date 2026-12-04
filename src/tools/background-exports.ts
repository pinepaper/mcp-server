/**
 * In-memory registry of background agent_export jobs so long exports can
 * return an exportId immediately and be polled/retrieved/cancelled via
 * pinepaper_export_store (actions: status, result, cancel).
 *
 * ONE AT A TIME. The studio page encodes one export at a time, and every job drives the same page, so a second job
 * started while one is busy would share (and corrupt) the first one's encode, and a cancel of either stopped whichever
 * was on the page. A job is BUSY from the moment it is registered until its runner has finished, including the time a
 * cancelled job takes to unwind: `tryRegister` refuses while one is busy, and names it.
 *
 * A FOREGROUND export (and a render_batch) uses the same page for as long as its call runs, so it holds the page too
 * (`holdPage`, released when the call ends): a background job is not registered while one does, or it would encode on
 * the same page, and cancelling it would stop the foreground encode.
 */
import type { CallToolResult } from '../mcp/index.js';

export type BackgroundExportStatus = 'running' | 'completed' | 'failed' | 'cancelled';

export interface BackgroundExportSummary {
  filePath?: string;
  fileSize?: number;
  format?: string;
}

export interface BackgroundExportRecord {
  exportId: string;
  status: BackgroundExportStatus;
  platform: string;
  format: string;
  duration?: number;
  percent: number;
  phase: string;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  filePath?: string;
  fileSize?: number;
  error?: string;
  result?: CallToolResult;
  cancelFn?: () => Promise<boolean> | boolean;
  /** The runner still has the studio page (set by attachRunner, cleared when its promise settles). */
  runnerPending?: boolean;
}

export interface BackgroundExportPublicStatus {
  exportId: string;
  status: BackgroundExportStatus;
  platform: string;
  format: string;
  percent: number;
  phase: string;
  startedAt: number;
  updatedAt: number;
  elapsedMs: number;
  completedAt?: number;
  filePath?: string;
  fileSize?: number;
  error?: string;
  resultAvailable: boolean;
}

const MAX_RECORDS = 50;

export class BackgroundExportRegistry {
  private readonly records = new Map<string, BackgroundExportRecord>();
  private seq = 0;
  /** Foreground calls using the page now (a call inside another, such as a batch row's export, adds its own). */
  private readonly pageUses = new Map<number, string>();
  private useSeq = 0;

  /** A foreground call is using the studio page until the returned release is called (calling it twice is harmless). */
  holdPage(what: string): () => void {
    this.useSeq += 1;
    const id = this.useSeq;
    this.pageUses.set(id, what);
    return () => { this.pageUses.delete(id); };
  }

  /** The tool of a foreground call using the page now, if any. */
  pageHeldBy(): string | undefined {
    for (const what of this.pageUses.values()) return what;
    return undefined;
  }

  /** The job that has the studio page now: still running, or cancelled while its runner unwinds. */
  busy(): BackgroundExportRecord | undefined {
    for (const rec of this.records.values()) {
      if (rec.status === 'running' || rec.runnerPending) return rec;
    }
    return undefined;
  }

  /** Register a job unless another one has the page; then nothing is registered and the busy job is named. */
  tryRegister(
    meta: { platform?: string; format?: string; duration?: number },
    cancelFn?: () => Promise<boolean> | boolean,
  ):
    | { ok: true; record: BackgroundExportRecord }
    | { ok: false; busy: BackgroundExportRecord; heldBy?: undefined }
    | { ok: false; busy?: undefined; heldBy: string } {
    const busy = this.busy();
    if (busy) return { ok: false, busy };
    const heldBy = this.pageHeldBy();
    if (heldBy) return { ok: false, heldBy };
    return { ok: true, record: this.add(meta, cancelFn) };
  }

  /** Register a job. Throws while another job has the studio page (use tryRegister to be told which). */
  register(
    meta: { platform?: string; format?: string; duration?: number },
    cancelFn?: () => Promise<boolean> | boolean,
  ): BackgroundExportRecord {
    const r = this.tryRegister(meta, cancelFn);
    if (!r.ok) {
      throw new Error(r.busy
        ? `background export ${r.busy.exportId} is still using the studio page`
        : `a foreground ${r.heldBy} call is using the studio page`);
    }
    return r.record;
  }

  /** The job's runner: the job keeps the page until it settles, whatever its status says. */
  attachRunner(exportId: string, runner: Promise<unknown>): void {
    const rec = this.records.get(exportId);
    if (!rec) return;
    rec.runnerPending = true;
    const done = () => { rec.runnerPending = false; };
    runner.then(done, done);
  }

  /**
   * Stop the job that has the page, if one does (the server is ending). Best effort: the driver's answer is awaited
   * no longer than `timeoutMs`, so an exit never hangs on a studio that does not answer.
   */
  async cancelBusy(reason: string, timeoutMs = 3_000): Promise<{ exportId?: string; stopped?: boolean }> {
    const rec = this.busy();
    if (!rec || rec.status !== 'running') return rec ? { exportId: rec.exportId } : {};
    const limit = new Promise<{ found: boolean; cancelled: boolean; stopped?: boolean }>((resolve) => {
      const t = setTimeout(() => resolve({ found: true, cancelled: true }), timeoutMs);
      (t as { unref?: () => void }).unref?.();
    });
    const out = await Promise.race([this.cancel(rec.exportId), limit]);
    rec.phase = reason;
    return { exportId: rec.exportId, ...(out.stopped === undefined ? {} : { stopped: out.stopped }) };
  }

  private add(
    meta: { platform?: string; format?: string; duration?: number },
    cancelFn?: () => Promise<boolean> | boolean,
  ): BackgroundExportRecord {
    this.seq += 1;
    const exportId = `bgexp_${Date.now()}_${this.seq}`;
    const now = Date.now();
    const record: BackgroundExportRecord = {
      exportId,
      status: 'running',
      platform: meta.platform || 'auto',
      format: meta.format || 'auto',
      duration: meta.duration,
      percent: 0,
      phase: 'queued',
      startedAt: now,
      updatedAt: now,
      cancelFn,
    };
    this.records.set(exportId, record);
    this.prune();
    return record;
  }

  private prune(): void {
    if (this.records.size <= MAX_RECORDS) return;
    for (const [id, rec] of this.records) {
      if (this.records.size <= MAX_RECORDS) break;
      if (rec.status !== 'running' && !rec.runnerPending) this.records.delete(id);
    }
  }

  get(exportId: string): BackgroundExportRecord | undefined {
    return this.records.get(exportId);
  }

  updateProgress(exportId: string, update: { percent?: number; phase?: string }): void {
    const rec = this.records.get(exportId);
    if (!rec || rec.status !== 'running') return;
    if (typeof update.percent === 'number' && Number.isFinite(update.percent)) {
      rec.percent = Math.max(rec.percent, Math.min(100, Math.round(update.percent)));
    }
    if (typeof update.phase === 'string' && update.phase.trim()) {
      rec.phase = update.phase.trim();
    }
    rec.updatedAt = Date.now();
  }

  complete(exportId: string, result: CallToolResult, summary?: BackgroundExportSummary): void {
    const rec = this.records.get(exportId);
    if (!rec || rec.status === 'cancelled') return;
    const now = Date.now();
    rec.status = 'completed';
    rec.percent = 100;
    rec.phase = 'completed';
    rec.updatedAt = now;
    rec.completedAt = now;
    rec.result = result;
    if (summary?.filePath) rec.filePath = summary.filePath;
    if (typeof summary?.fileSize === 'number') rec.fileSize = summary.fileSize;
    if (summary?.format) rec.format = summary.format;
    rec.cancelFn = undefined;
  }

  fail(exportId: string, error: string, result?: CallToolResult): void {
    const rec = this.records.get(exportId);
    if (!rec || rec.status === 'cancelled') return;
    const now = Date.now();
    rec.status = 'failed';
    rec.phase = 'failed';
    rec.updatedAt = now;
    rec.completedAt = now;
    rec.error = error;
    if (result) rec.result = result;
    rec.cancelFn = undefined;
  }

  async cancel(exportId: string): Promise<{ found: boolean; cancelled: boolean; stopped?: boolean; record?: BackgroundExportRecord }> {
    const rec = this.records.get(exportId);
    if (!rec) return { found: false, cancelled: false };
    if (rec.status !== 'running') {
      return { found: true, cancelled: false, record: rec };
    }
    const fn = rec.cancelFn;
    rec.status = 'cancelled';
    rec.phase = 'cancelled';
    rec.updatedAt = Date.now();
    rec.completedAt = rec.updatedAt;
    rec.cancelFn = undefined;
    let driverCancelled = false;
    if (fn) {
      try { driverCancelled = Boolean(await fn()); } catch { driverCancelled = false; }
    }
    // `cancelled` is the job's state (its result will be discarded); `stopped` is whether the studio really stopped encoding.
    return { found: true, cancelled: true, stopped: driverCancelled, record: rec };
  }

  toPublicStatus(rec: BackgroundExportRecord): BackgroundExportPublicStatus {
    return {
      exportId: rec.exportId,
      status: rec.status,
      platform: rec.platform,
      format: rec.format,
      percent: rec.percent,
      phase: rec.phase,
      startedAt: rec.startedAt,
      updatedAt: rec.updatedAt,
      elapsedMs: (rec.completedAt ?? Date.now()) - rec.startedAt,
      ...(rec.completedAt !== undefined ? { completedAt: rec.completedAt } : {}),
      ...(rec.filePath ? { filePath: rec.filePath } : {}),
      ...(rec.fileSize !== undefined ? { fileSize: rec.fileSize } : {}),
      ...(rec.error ? { error: rec.error } : {}),
      resultAvailable: Boolean(rec.result),
    };
  }

  list(): BackgroundExportPublicStatus[] {
    return Array.from(this.records.values())
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((r) => this.toPublicStatus(r));
  }
}

let singleton: BackgroundExportRegistry | null = null;

export function getBackgroundExportRegistry(): BackgroundExportRegistry {
  if (!singleton) singleton = new BackgroundExportRegistry();
  return singleton;
}

export function resetBackgroundExportRegistry(): void {
  singleton = null;
}
