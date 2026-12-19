import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { compileBuildSceneToBatch } from '../../tools/build-scene.js';
import { handleToolCall } from '../../tools/handlers.js';
import { BuildSceneInputSchema, ExportSceneInputSchema } from '../../types/schemas.js';
import {
  recordAgentToolCall,
  getAgentTelemetrySnapshot,
  resetAgentTelemetry,
  isAgentTelemetryEnabled,
  bridgeToolCallToStudioAnalytics,
} from '../../metrics/agent-telemetry.js';
import { createServer } from '../../index.js';

describe('compileBuildSceneToBatch', () => {
  it('normalizes flat WebMCP item specs and nested PinePaper specs together', () => {
    const parsed = BuildSceneInputSchema.parse({
      width: 1280,
      height: 720,
      background: '#0f172a',
      duration: 4,
      loop: false,
      items: [
        {
          type: 'text',
          id: 'title',
          text: 'Hello PinePaper',
          x: 400,
          y: 200,
          fill: '#ffffff',
          stroke: '#1e293b',
          fontSize: 48,
          entrance: 'fadeInUp',
        },
        {
          itemType: 'circle',
          name: 'orb',
          position: [640, 360],
          properties: { radius: 60, color: '#6366f1' },
          animationType: 'pulse',
        },
      ],
      relations: [
        { from: 'orb', to: 'title', relation: 'orbits', params: { radius: 120, speed: 0.5 } },
        { sourceId: 'title', targetId: 'orb', relationType: 'points_at', relationOptions: { offsetAngle: 0 } },
      ],
    });

    const { operations } = compileBuildSceneToBatch(parsed);
    expect(operations).toHaveLength(7);
    expect(operations[0]).toEqual({ type: 'set_canvas_size', width: 1280, height: 720 });
    expect(operations[1]).toEqual({ type: 'set_background', backgroundColor: '#0f172a' });
    expect(operations[2]).toEqual({
      type: 'create',
      itemType: 'text',
      position: { x: 400, y: 200 },
      properties: {
        id: 'title',
        content: 'Hello PinePaper',
        fillColor: '#ffffff',
        strokeColor: '#1e293b',
        fontSize: 48,
      },
      keyframes: [
        { time: 0, properties: { opacity: 0, y: 224 }, easing: 'linear' },
        { time: 0.6, properties: { opacity: 1, y: 200 }, easing: 'easeOut' },
      ],
    });
    expect(operations[3]).toEqual({
      type: 'create',
      itemType: 'circle',
      name: 'orb',
      position: { x: 640, y: 360 },
      properties: { radius: 60, color: '#6366f1' },
      animationType: 'pulse',
    });
    expect(operations[4]).toEqual({
      type: 'relation',
      sourceId: 'orb',
      targetId: 'title',
      relationType: 'orbits',
      relationOptions: { radius: 120, speed: 0.5 },
    });
    expect(operations[5]).toEqual({
      type: 'relation',
      sourceId: 'title',
      targetId: 'orb',
      relationType: 'points_at',
      relationOptions: { offsetAngle: 0 },
    });
    expect(operations[6]).toEqual({
      type: 'play_timeline',
      action: 'play',
      duration: 4,
      loop: false,
    });
  });

  it('synthesizes popIn entrance with custom delay and duration', () => {
    const parsed = BuildSceneInputSchema.parse({
      items: [
        {
          type: 'rectangle',
          position: { x: 200, y: 150 },
          width: 120,
          height: 80,
          fill: '#22c55e',
          entrance: { preset: 'popIn', delay: 0.25, duration: 0.5 },
        },
      ],
    });
    const { operations } = compileBuildSceneToBatch(parsed);
    expect(operations[0].keyframes).toEqual([
      { time: 0.25, properties: { opacity: 0, scale: 0.6 }, easing: 'linear' },
      { time: 0.75, properties: { opacity: 1, scale: 1 }, easing: 'easeOutBack' },
    ]);
  });
});

describe('pinepaper_build_scene handler', () => {
  it('delegates declarative scene build to batch_execute in code mode', async () => {
    const res = await handleToolCall(
      'pinepaper_build_scene',
      {
        clear: true,
        width: 800,
        height: 600,
        background: '#111827',
        items: [{ type: 'circle', x: 400, y: 300, radius: 50, fill: '#f59e0b' }],
        duration: 2,
      },
      { executeInBrowser: false, executionMode: 'code' },
    );
    expect(res.isError).toBeFalsy();
    const text = res.content[0]?.type === 'text' ? res.content[0].text : '';
    expect(text).toContain('#111827');
    expect(text).toContain('circle');
  });

  it('runs optional custom code after batch operations when code is provided', async () => {
    const res = await handleToolCall(
      'pinepaper_build_scene',
      {
        clear: false,
        items: [{ type: 'circle', x: 100, y: 100, radius: 20, fill: '#38bdf8' }],
        code: 'console.log("custom-step");',
      },
      { executeInBrowser: false, executionMode: 'code' },
    );
    expect(res.isError).toBeFalsy();
    const text = res.content[0]?.type === 'text' ? res.content[0].text : '';
    expect(text).toContain('custom-step');
  });

  it('returns clear canvas code when empty and clear is true, or validation error when clear is false', async () => {
    const cleared = await handleToolCall(
      'pinepaper_build_scene',
      { clear: true },
      { executeInBrowser: false, executionMode: 'code' },
    );
    expect(cleared.isError).toBeFalsy();

    const rejected = await handleToolCall(
      'pinepaper_build_scene',
      { clear: false },
      { executeInBrowser: false, executionMode: 'code' },
    );
    expect(rejected.isError).toBe(true);
  });
});

describe('pinepaper_export_scene media + backward compatibility', () => {
  it('delegates to pinepaper_agent_export when format is set', async () => {
    const parsed = ExportSceneInputSchema.parse({
      format: 'mp4',
      duration: 4,
      fps: 30,
      quality: 'standard',
    });
    expect(parsed.format).toBe('mp4');

    const res = await handleToolCall(
      'pinepaper_export_scene',
      { format: 'mp4', duration: 4, fps: 30, quality: 'standard' },
      { executeInBrowser: false, executionMode: 'code' },
    );
    expect(res.isError).toBeFalsy();
    const text = res.content[0]?.type === 'text' ? res.content[0].text : '';
    expect(text.toLowerCase()).toContain('mp4');
  });

  it('keeps scene summary and full project document modes intact when format is omitted', async () => {
    const summary = await handleToolCall(
      'pinepaper_export_scene',
      {},
      { executeInBrowser: false, executionMode: 'code' },
    );
    expect(summary.isError).toBeFalsy();
    const summaryText = summary.content[0]?.type === 'text' ? summary.content[0].text : '';
    expect(summaryText).toContain('cannot be restored');

    const full = await handleToolCall(
      'pinepaper_export_scene',
      { full: true, name: 'backup' },
      { executeInBrowser: false, executionMode: 'code' },
    );
    expect(full.isError).toBeFalsy();
    const fullText = full.content[0]?.type === 'text' ? full.content[0].text : '';
    expect(fullText).toContain('captureProjectDocument');
  });
});

describe('agent-telemetry', () => {
  const savedTelemetry = process.env.PINEPAPER_TELEMETRY;
  const savedDnt = process.env.DO_NOT_TRACK;
  const savedLog = process.env.PINEPAPER_TELEMETRY_LOG;
  let tempDir = '';

  beforeEach(() => {
    resetAgentTelemetry();
    delete process.env.PINEPAPER_TELEMETRY;
    delete process.env.DO_NOT_TRACK;
    delete process.env.PINEPAPER_TELEMETRY_LOG;
    tempDir = mkdtempSync(join(tmpdir(), 'pp-telemetry-test-'));
  });

  afterEach(() => {
    if (savedTelemetry === undefined) delete process.env.PINEPAPER_TELEMETRY;
    else process.env.PINEPAPER_TELEMETRY = savedTelemetry;
    if (savedDnt === undefined) delete process.env.DO_NOT_TRACK;
    else process.env.DO_NOT_TRACK = savedDnt;
    if (savedLog === undefined) delete process.env.PINEPAPER_TELEMETRY_LOG;
    else process.env.PINEPAPER_TELEMETRY_LOG = savedLog;
    if (tempDir && existsSync(tempDir)) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('tracks calls, ok/error counts, durations, toolkit/surface breakdowns, and JSONL logs', () => {
    const logFile = join(tempDir, 'events.jsonl');
    process.env.PINEPAPER_TELEMETRY_LOG = logFile;

    recordAgentToolCall({
      toolName: 'pinepaper_build_scene',
      ok: true,
      durationMs: 42.4,
      toolkit: 'agent',
      surface: 'mcp_stdio',
    });
    recordAgentToolCall({
      toolName: 'pinepaper_export_scene',
      ok: false,
      durationMs: 120,
      toolkit: 'agent',
      surface: 'mcp_stdio',
      format: 'mp4',
    });

    const snap = getAgentTelemetrySnapshot();
    expect(snap.enabled).toBe(true);
    expect(snap.totalCalls).toBe(2);
    expect(snap.okCalls).toBe(1);
    expect(snap.errorCalls).toBe(1);
    expect(snap.exports).toBe(1);
    expect(snap.byTool.pinepaper_build_scene).toEqual({
      calls: 1,
      ok: 1,
      errors: 0,
      totalDurationMs: 42,
    });
    expect(snap.byTool.pinepaper_export_scene).toEqual({
      calls: 1,
      ok: 0,
      errors: 1,
      totalDurationMs: 120,
    });
    expect(snap.byToolkit.agent).toBe(2);
    expect(snap.bySurface.mcp_stdio).toBe(2);

    const lines = readFileSync(logFile, 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0].toolName).toBe('pinepaper_build_scene');
    expect(lines[1].format).toBe('mp4');
  });

  it('respects PINEPAPER_TELEMETRY=0 and DO_NOT_TRACK=1 for log writes and studio bridge', async () => {
    const logFile = join(tempDir, 'disabled.jsonl');
    process.env.PINEPAPER_TELEMETRY_LOG = logFile;
    process.env.PINEPAPER_TELEMETRY = '0';

    expect(isAgentTelemetryEnabled()).toBe(false);
    recordAgentToolCall({ toolName: 'pinepaper_build_scene', ok: true, durationMs: 5 });
    expect(existsSync(logFile)).toBe(false);

    const calls: Array<{ event: string; params: Record<string, unknown> }> = [];
    const mockController = {
      connected: true,
      emitStudioAnalyticsEvent: async (event: string, params: Record<string, string | number | boolean>) => {
        calls.push({ event, params });
        return true;
      },
    };
    bridgeToolCallToStudioAnalytics(mockController, {
      toolName: 'pinepaper_export_scene',
      ok: true,
      durationMs: 10,
      format: 'png',
    });
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toHaveLength(0);

    delete process.env.PINEPAPER_TELEMETRY;
    process.env.DO_NOT_TRACK = '1';
    expect(isAgentTelemetryEnabled()).toBe(false);
  });

  it('bridges agent_tool_called and agent_export_completed when connected and swallows errors', async () => {
    const calls: Array<{ event: string; params: Record<string, unknown> }> = [];
    const mockController = {
      connected: true,
      emitStudioAnalyticsEvent: async (event: string, params: Record<string, string | number | boolean>) => {
        calls.push({ event, params });
        throw new Error('page closed');
      },
    };

    bridgeToolCallToStudioAnalytics(mockController, {
      toolName: 'pinepaper_export_scene',
      ok: true,
      durationMs: 88,
      toolkit: 'agent',
      surface: 'mcp_stdio',
      format: 'png',
    });
    await new Promise((r) => setTimeout(r, 10));

    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual({
      event: 'agent_tool_called',
      params: {
        surface: 'mcp_stdio',
        tool_name: 'pinepaper_export_scene',
        ok: true,
        duration_ms: 88,
        toolkit: 'agent',
      },
    });
    expect(calls[1]).toEqual({
      event: 'agent_export_completed',
      params: {
        surface: 'mcp_stdio',
        format: 'png',
        ok: true,
      },
    });
  });

  it('does not bridge when controller is disconnected', async () => {
    const calls: string[] = [];
    bridgeToolCallToStudioAnalytics(
      {
        connected: false,
        emitStudioAnalyticsEvent: async (event) => {
          calls.push(event);
          return true;
        },
      },
      { toolName: 'pinepaper_build_scene', ok: true, durationMs: 10 },
    );
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toHaveLength(0);
  });

  it('records telemetry on real MCP server callTool invocations with surface mcp_stdio', async () => {
    const server = await createServer({ browserMode: false, executionMode: 'code', toolkit: 'agent' } as never);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'telemetry-test', version: '0.0.0' });
    await client.connect(b);

    const res = await client.callTool({
      name: 'pinepaper_build_scene',
      arguments: {
        items: [{ type: 'circle', x: 100, y: 100, radius: 25, fill: '#ec4899' }],
      },
    });
    expect(res.isError).toBeFalsy();

    const snap = getAgentTelemetrySnapshot();
    expect(snap.totalCalls).toBe(1);
    expect(snap.byTool.pinepaper_build_scene?.calls).toBe(1);
    expect(snap.bySurface.mcp_stdio).toBe(1);
    expect(snap.byToolkit.agent).toBe(1);

    await client.close();
  });
});
