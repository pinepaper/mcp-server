/**
 * Unified server-side agent tool telemetry.
 *
 * Counts headless/stdio MCP tool calls in-process, optionally appends JSONL
 * records when `PINEPAPER_TELEMETRY_LOG` is set, and optionally bridges
 * `agent_tool_called` / `agent_export_completed` events into the already-open
 * hosted `pinepaper.studio` page's GA4 stream (zero new outbound endpoints).
 *
 * Strictly fail-open and opt-out friendly:
 *   - `PINEPAPER_TELEMETRY=0|false|off|no` or `DO_NOT_TRACK=1` disables file
 *     logging and studio analytics bridging.
 *   - Studio bridging never runs on localhost / offline / local-studio pages
 *     and respects `window.__ppAnalyticsAllowed`.
 */

import { appendFileSync, mkdirSync } from '../utils/fs.js';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { env } from '../utils/env.js';

export interface AgentToolCallEvent {
  toolName: string;
  ok: boolean;
  durationMs: number;
  toolkit?: string;
  surface?: string;
  format?: string;
}

export interface AgentToolCounter {
  calls: number;
  ok: number;
  errors: number;
  totalDurationMs: number;
}

export interface AgentTelemetrySnapshot {
  sessionId: string;
  startedAt: string;
  enabled: boolean;
  totalCalls: number;
  okCalls: number;
  errorCalls: number;
  exports: number;
  byTool: Record<string, AgentToolCounter>;
  byToolkit: Record<string, number>;
  bySurface: Record<string, number>;
}

export interface StudioAnalyticsBridgeController {
  connected: boolean;
  emitStudioAnalyticsEvent?: (
    eventName: string,
    params: Record<string, string | number | boolean>,
  ) => Promise<boolean>;
}

interface TelemetryState {
  sessionId: string;
  startedAt: string;
  totalCalls: number;
  okCalls: number;
  errorCalls: number;
  exports: number;
  byTool: Record<string, AgentToolCounter>;
  byToolkit: Record<string, number>;
  bySurface: Record<string, number>;
}

function freshState(): TelemetryState {
  return {
    sessionId: randomUUID(),
    startedAt: new Date().toISOString(),
    totalCalls: 0,
    okCalls: 0,
    errorCalls: 0,
    exports: 0,
    byTool: {},
    byToolkit: {},
    bySurface: {},
  };
}

let state: TelemetryState = freshState();

export function isAgentTelemetryEnabled(): boolean {
  const flag = (env('PINEPAPER_TELEMETRY') ?? '').trim().toLowerCase();
  if (flag === '0' || flag === 'false' || flag === 'off' || flag === 'no') {
    return false;
  }
  const dnt = (env('DO_NOT_TRACK') ?? '').trim();
  if (dnt === '1') {
    return false;
  }
  return true;
}

function isMediaExportCall(event: AgentToolCallEvent): boolean {
  if (event.toolName === 'pinepaper_agent_export' || event.toolName === 'pinepaper_export_svg') {
    return true;
  }
  if (event.toolName === 'pinepaper_export_scene' && typeof event.format === 'string' && event.format.trim()) {
    return true;
  }
  return false;
}

export function recordAgentToolCall(event: AgentToolCallEvent): void {
  const surface = event.surface?.trim() || 'mcp_stdio';
  const toolkit = event.toolkit?.trim() || 'direct';
  const durationMs = Number.isFinite(event.durationMs) ? Math.max(0, Math.round(event.durationMs)) : 0;

  state.totalCalls += 1;
  if (event.ok) {
    state.okCalls += 1;
  } else {
    state.errorCalls += 1;
  }
  if (isMediaExportCall(event)) {
    state.exports += 1;
  }

  const toolCounter = state.byTool[event.toolName] ?? {
    calls: 0,
    ok: 0,
    errors: 0,
    totalDurationMs: 0,
  };
  toolCounter.calls += 1;
  if (event.ok) toolCounter.ok += 1;
  else toolCounter.errors += 1;
  toolCounter.totalDurationMs += durationMs;
  state.byTool[event.toolName] = toolCounter;

  state.byToolkit[toolkit] = (state.byToolkit[toolkit] ?? 0) + 1;
  state.bySurface[surface] = (state.bySurface[surface] ?? 0) + 1;

  if (!isAgentTelemetryEnabled()) return;

  const logPath = (env('PINEPAPER_TELEMETRY_LOG') ?? '').trim();
  if (!logPath) return;

  try {
    mkdirSync(dirname(logPath), { recursive: true });
    const record = {
      ts: new Date().toISOString(),
      sessionId: state.sessionId,
      surface,
      toolkit,
      toolName: event.toolName,
      ok: event.ok,
      durationMs,
      ...(event.format ? { format: event.format } : {}),
    };
    appendFileSync(logPath, `${JSON.stringify(record)}\n`, 'utf-8');
  } catch {
    // Strictly fail-open: telemetry logging must never break tool execution.
  }
}

export function getAgentTelemetrySnapshot(): AgentTelemetrySnapshot {
  const byToolCopy: Record<string, AgentToolCounter> = {};
  for (const [k, v] of Object.entries(state.byTool)) {
    byToolCopy[k] = { ...v };
  }
  return {
    sessionId: state.sessionId,
    startedAt: state.startedAt,
    enabled: isAgentTelemetryEnabled(),
    totalCalls: state.totalCalls,
    okCalls: state.okCalls,
    errorCalls: state.errorCalls,
    exports: state.exports,
    byTool: byToolCopy,
    byToolkit: { ...state.byToolkit },
    bySurface: { ...state.bySurface },
  };
}

export function resetAgentTelemetry(): void {
  state = freshState();
}

export function bridgeToolCallToStudioAnalytics(
  controller: StudioAnalyticsBridgeController | null | undefined,
  event: AgentToolCallEvent,
): void {
  if (!isAgentTelemetryEnabled()) return;
  if (!controller || !controller.connected) return;
  if (typeof controller.emitStudioAnalyticsEvent !== 'function') return;

  const surface = event.surface?.trim() || 'mcp_stdio';
  const toolkit = event.toolkit?.trim() || 'direct';
  const durationMs = Number.isFinite(event.durationMs) ? Math.max(0, Math.round(event.durationMs)) : 0;

  try {
    void controller
      .emitStudioAnalyticsEvent('agent_tool_called', {
        surface,
        tool_name: event.toolName,
        ok: event.ok,
        duration_ms: durationMs,
        toolkit,
      })
      .catch(() => {});

    if (isMediaExportCall(event)) {
      const format =
        event.format?.trim() || (event.toolName === 'pinepaper_export_svg' ? 'svg' : 'auto');
      void controller
        .emitStudioAnalyticsEvent('agent_export_completed', {
          surface,
          format,
          ok: event.ok,
        })
        .catch(() => {});
    }
  } catch {
    // Never throw from analytics bridge.
  }
}
