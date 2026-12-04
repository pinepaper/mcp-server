/**
 * In-memory registry of background agent_export jobs so long exports can
 * return an exportId immediately and be polled/retrieved/cancelled via
 * pinepaper_export_store (actions: status, result, cancel).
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

  register(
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
      if (rec.status !== 'running') this.records.delete(id);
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
