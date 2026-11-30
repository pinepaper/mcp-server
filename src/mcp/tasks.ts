/**
 * MCP Tasks manager (MCP 2025-11-25).
 *
 * Wraps long-running tool calls in pollable task state with AbortController
 * cancellation, optional status notifications, and bounded TTL cleanup.
 */
import { randomUUID } from 'node:crypto';
import { ErrorCode, McpError, type CallToolResult, type Task, type TaskStatus } from './types.js';

export interface TaskContext {
  taskId: string;
  signal: AbortSignal;
  setStatus: (status: TaskStatus, statusMessage?: string) => void;
}

export interface CreateTaskOptions {
  ttl?: number | null;
  pollInterval?: number;
  statusMessage?: string;
  /**
   * Whether cancelling stops the work. Default true. A worker that cannot be stopped once started says so: tasks/cancel
   * is refused and the task keeps running to its result, instead of reporting "cancelled" while the work continues.
   */
  cancellable?: boolean;
}

export interface TaskManagerOptions {
  /** Tasks still running at once (default 16). */
  maxLive?: number;
  /** Tasks held at once, finished ones until they expire included (default 64). */
  maxRetained?: number;
  defaultTtlMs?: number;
  maxTtlMs?: number;
  defaultPollIntervalMs?: number;
  onStatus?: (task: Task) => void | Promise<void>;
}

interface TaskRecord {
  task: Task;
  controller: AbortController;
  result?: CallToolResult;
  error?: unknown;
  waiters: Array<{ resolve: (r: CallToolResult) => void; reject: (err: unknown) => void }>;
  ttlTimer?: ReturnType<typeof setTimeout>;
  cancellable: boolean;
}

const TERMINAL_STATUSES = new Set<TaskStatus>(['completed', 'failed', 'cancelled']);
const DEFAULT_TTL_MS = 5 * 60_000;
const MAX_TTL_MS = 60 * 60_000;
const DEFAULT_POLL_INTERVAL_MS = 1_000;
const DEFAULT_LIST_LIMIT = 50;
const DEFAULT_MAX_LIVE = 16;
const DEFAULT_MAX_RETAINED = 64;

export class TaskManager {
  private readonly records = new Map<string, TaskRecord>();
  private readonly defaultTtlMs: number;
  private readonly maxTtlMs: number;
  private readonly defaultPollIntervalMs: number;
  private readonly maxLive: number;
  private readonly maxRetained: number;
  private readonly onStatus?: (task: Task) => void | Promise<void>;

  constructor(options: TaskManagerOptions = {}) {
    this.defaultTtlMs = options.defaultTtlMs ?? DEFAULT_TTL_MS;
    this.maxTtlMs = options.maxTtlMs ?? MAX_TTL_MS;
    this.defaultPollIntervalMs = options.defaultPollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.maxLive = options.maxLive ?? DEFAULT_MAX_LIVE;
    this.maxRetained = options.maxRetained ?? DEFAULT_MAX_RETAINED;
    this.onStatus = options.onStatus;
  }

  /** A task never lives forever: null (no expiry asked for) is the maximum, and so is anything above it. */
  private resolveTtl(requested?: number | null): number {
    if (requested === null) return this.maxTtlMs;
    if (typeof requested === 'number' && Number.isFinite(requested) && requested >= 0) {
      return Math.min(requested, this.maxTtlMs);
    }
    return this.defaultTtlMs;
  }

  private snapshot(task: Task): Task {
    return {
      taskId: task.taskId,
      status: task.status,
      ttl: task.ttl,
      createdAt: task.createdAt,
      lastUpdatedAt: task.lastUpdatedAt,
      ...(task.pollInterval !== undefined ? { pollInterval: task.pollInterval } : {}),
      ...(task.statusMessage !== undefined ? { statusMessage: task.statusMessage } : {}),
    };
  }

  private emitStatus(task: Task): void {
    if (!this.onStatus) return;
    try {
      Promise.resolve(this.onStatus(this.snapshot(task))).catch(() => {});
    } catch {
      // Ignore notification errors (e.g. disconnected transport)
    }
  }

  private scheduleExpiry(record: TaskRecord): void {
    if (record.ttlTimer) {
      clearTimeout(record.ttlTimer);
      record.ttlTimer = undefined;
    }
    const ttl = record.task.ttl;
    if (ttl === null || !Number.isFinite(ttl)) return;
    record.ttlTimer = setTimeout(() => {
      this.records.delete(record.task.taskId);
    }, ttl);
    record.ttlTimer.unref?.();
  }

  private settle(record: TaskRecord, status: 'completed' | 'failed' | 'cancelled', payload?: CallToolResult, err?: unknown, message?: string): void {
    if (TERMINAL_STATUSES.has(record.task.status)) return;
    record.task.status = status;
    record.task.lastUpdatedAt = new Date().toISOString();
    if (message !== undefined) record.task.statusMessage = message;
    else if (status === 'completed') delete record.task.statusMessage;
    if (status === 'completed' && payload !== undefined) {
      record.result = payload;
    } else if (err !== undefined) {
      record.error = err;
    }
    const waiters = record.waiters.splice(0, record.waiters.length);
    for (const w of waiters) {
      if (status === 'completed' && record.result !== undefined) w.resolve(record.result);
      else w.reject(record.error ?? new McpError(ErrorCode.InternalError, record.task.statusMessage ?? `Task ${status}`));
    }
    this.scheduleExpiry(record);
    this.emitStatus(record.task);
  }

  createTask(
    worker: (ctx: TaskContext) => Promise<CallToolResult>,
    opts: CreateTaskOptions = {},
  ): Task {
    const live = [...this.records.values()].filter((r) => !TERMINAL_STATUSES.has(r.task.status)).length;
    if (live >= this.maxLive) {
      throw new McpError(ErrorCode.InvalidRequest, `Too many tasks running (${live} of ${this.maxLive}). Wait for one to finish, or cancel one, then try again.`);
    }
    if (this.records.size >= this.maxRetained) {
      throw new McpError(ErrorCode.InvalidRequest, `Too many tasks kept (${this.records.size} of ${this.maxRetained}), finished ones included. Read the results you need with tasks/result; they are dropped when their time to live ends (at most ${Math.round(this.maxTtlMs / 60_000)} min), then try again.`);
    }
    const taskId = randomUUID();
    const now = new Date().toISOString();
    const task: Task = {
      taskId,
      status: 'working',
      ttl: this.resolveTtl(opts.ttl),
      createdAt: now,
      lastUpdatedAt: now,
      pollInterval: opts.pollInterval ?? this.defaultPollIntervalMs,
      ...(opts.statusMessage !== undefined ? { statusMessage: opts.statusMessage } : {}),
    };
    const controller = new AbortController();
    const record: TaskRecord = { task, controller, waiters: [], cancellable: opts.cancellable !== false };
    this.records.set(taskId, record);

    const ctx: TaskContext = {
      taskId,
      signal: controller.signal,
      setStatus: (status, statusMessage) => this.setStatus(taskId, status, statusMessage),
    };

    Promise.resolve()
      .then(() => worker(ctx))
      .then(
        (result) => {
          if (controller.signal.aborted || TERMINAL_STATUSES.has(record.task.status)) return;
          this.settle(record, 'completed', result);
        },
        (error: unknown) => {
          if (TERMINAL_STATUSES.has(record.task.status)) return;
          if (controller.signal.aborted) {
            this.settle(record, 'cancelled', undefined, new McpError(ErrorCode.RequestTimeout, 'Task cancelled'), 'Task cancelled');
            return;
          }
          const msg = error instanceof Error ? error.message : String(error);
          this.settle(record, 'failed', undefined, error, msg);
        },
      );

    return this.snapshot(task);
  }

  setStatus(taskId: string, status: TaskStatus, statusMessage?: string): Task {
    const record = this.records.get(taskId);
    if (!record) throw new McpError(ErrorCode.InvalidParams, `Unknown task: ${taskId}`);
    if (TERMINAL_STATUSES.has(record.task.status)) return this.snapshot(record.task);
    record.task.status = status;
    record.task.lastUpdatedAt = new Date().toISOString();
    if (statusMessage !== undefined) record.task.statusMessage = statusMessage;
    this.emitStatus(record.task);
    return this.snapshot(record.task);
  }

  get(taskId: string): Task {
    const record = this.records.get(taskId);
    if (!record) throw new McpError(ErrorCode.InvalidParams, `Unknown task: ${taskId}`);
    return this.snapshot(record.task);
  }

  getResult(taskId: string, signal?: AbortSignal): Promise<CallToolResult> {
    const record = this.records.get(taskId);
    if (!record) return Promise.reject(new McpError(ErrorCode.InvalidParams, `Unknown task: ${taskId}`));
    if (record.task.status === 'completed' && record.result !== undefined) {
      return Promise.resolve(record.result);
    }
    if (record.task.status === 'failed') {
      return Promise.reject(record.error ?? new McpError(ErrorCode.InternalError, record.task.statusMessage ?? 'Task failed'));
    }
    if (record.task.status === 'cancelled') {
      return Promise.reject(record.error ?? new McpError(ErrorCode.RequestTimeout, record.task.statusMessage ?? 'Task cancelled'));
    }
    if (signal?.aborted) {
      return Promise.reject(new McpError(ErrorCode.RequestTimeout, 'Request cancelled'));
    }

    return new Promise<CallToolResult>((resolve, reject) => {
      const waiter = {
        resolve: (r: CallToolResult) => { cleanup(); resolve(r); },
        reject: (err: unknown) => { cleanup(); reject(err); },
      };
      const onAbort = () => {
        const idx = record.waiters.indexOf(waiter);
        if (idx >= 0) record.waiters.splice(idx, 1);
        reject(new McpError(ErrorCode.RequestTimeout, 'Request cancelled'));
      };
      const cleanup = () => {
        signal?.removeEventListener('abort', onAbort);
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      record.waiters.push(waiter);
    });
  }

  cancel(taskId: string): Task {
    const record = this.records.get(taskId);
    if (!record) throw new McpError(ErrorCode.InvalidParams, `Unknown task: ${taskId}`);
    if (TERMINAL_STATUSES.has(record.task.status)) {
      throw new McpError(ErrorCode.InvalidParams, `Cannot cancel task in terminal status: ${record.task.status}`);
    }
    if (!record.cancellable) {
      throw new McpError(ErrorCode.InvalidParams, 'This tool cannot be cancelled once it has started: its work continues to the end and the result will be available at tasks/result.');
    }
    const cancelErr = new McpError(ErrorCode.RequestTimeout, 'Task cancelled');
    record.controller.abort(cancelErr);
    this.settle(record, 'cancelled', undefined, cancelErr, 'Task cancelled');
    return this.snapshot(record.task);
  }

  list(cursor?: string, limit = DEFAULT_LIST_LIMIT): { tasks: Task[]; nextCursor?: string } {
    const all = [...this.records.values()].map((r) => this.snapshot(r.task));
    let start = 0;
    if (cursor !== undefined) {
      const parsed = Number(cursor);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > all.length) {
        throw new McpError(ErrorCode.InvalidParams, `Invalid cursor: ${cursor}`);
      }
      start = parsed;
    }
    const slice = all.slice(start, start + limit);
    const nextIdx = start + slice.length;
    return {
      tasks: slice,
      ...(nextIdx < all.length ? { nextCursor: String(nextIdx) } : {}),
    };
  }

  dispose(): void {
    for (const record of this.records.values()) {
      if (record.ttlTimer) clearTimeout(record.ttlTimer);
      if (!TERMINAL_STATUSES.has(record.task.status)) {
        const err = new McpError(ErrorCode.ConnectionClosed, 'Task manager disposed');
        record.controller.abort(err);
        this.settle(record, 'cancelled', undefined, err, 'Task manager disposed');
      }
      if (record.ttlTimer) clearTimeout(record.ttlTimer);
    }
    this.records.clear();
  }
}
