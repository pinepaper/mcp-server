import { describe, it, expect } from 'bun:test';
import { createServer } from '../../index.js';
import { ErrorCode, McpError, TaskManager } from '../../mcp/index.js';
import type { Transport } from '../../mcp/server.js';
import type { JSONRPCMessage, Task } from '../../mcp/types.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';

function createMemoryTransport() {
  const sent: JSONRPCMessage[] = [];
  const transport: Transport = {
    start: async () => {},
    close: async () => {},
    send: async (msg) => { sent.push(msg); },
  };
  const rpc = async (id: number, method: string, params?: Record<string, unknown>) => {
    const before = sent.length;
    transport.onmessage?.({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) } as JSONRPCMessage);
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 10));
      const hit = sent.slice(before).find((m) => 'id' in m && m.id === id) as
        | { id: number; result?: Record<string, unknown>; error?: { code: number; message: string } }
        | undefined;
      if (hit) return hit;
    }
    throw new Error(`No reply for id=${id} (${method})`);
  };
  return { sent, transport, rpc };
}

describe('MCP Tasks (TaskManager & server integration)', () => {
  it('runs a task asynchronously, emits status updates, and resolves tasks/result', async () => {
    const statuses: string[] = [];
    const manager = new TaskManager({
      onStatus: (task) => { statuses.push(`${task.status}:${task.statusMessage ?? ''}`); },
    });

    const created = manager.createTask(async ({ setStatus }) => {
      await new Promise((r) => setTimeout(r, 15));
      setStatus('input_required', 'need input');
      await new Promise((r) => setTimeout(r, 15));
      setStatus('working', 'resumed');
      return { content: [{ type: 'text', text: 'done' }] };
    }, { ttl: 60_000 });

    expect(created.status).toBe('working');
    expect(created.ttl).toBe(60_000);
    expect(manager.get(created.taskId).status).toBe('working');

    const result = await manager.getResult(created.taskId);
    expect(result.content).toEqual([{ type: 'text', text: 'done' }]);
    expect(manager.get(created.taskId).status).toBe('completed');
    expect(statuses).toContain('input_required:need input');
    expect(statuses).toContain('working:resumed');
    expect(statuses).toContain('completed:');
    manager.dispose();
  });

  it('cancels an active task, aborts its signal, and rejects cancelling terminal tasks', async () => {
    const manager = new TaskManager();
    let signalAborted = false;
    const task = manager.createTask(async ({ signal }) => {
      await new Promise<void>((resolve) => {
        if (signal.aborted) {
          signalAborted = true;
          resolve();
          return;
        }
        signal.addEventListener('abort', () => {
          signalAborted = true;
          resolve();
        }, { once: true });
      });
      return { content: [] };
    });

    await new Promise((r) => setTimeout(r, 5));
    const pendingResult = manager.getResult(task.taskId);
    const cancelled = manager.cancel(task.taskId);
    expect(cancelled.status).toBe('cancelled');
    expect(signalAborted).toBe(true);
    await expect(pendingResult).rejects.toThrow(/cancelled/i);

    expect(() => manager.cancel(task.taskId)).toThrow(McpError);
    try {
      manager.cancel(task.taskId);
    } catch (err) {
      expect((err as McpError).code).toBe(ErrorCode.InvalidParams);
    }
    manager.dispose();
  });

  it('rejects getResult when worker fails and cleans up expired tasks after ttl', async () => {
    const manager = new TaskManager();
    const task = manager.createTask(async () => {
      throw new Error('render boom');
    }, { ttl: 20 });

    await expect(manager.getResult(task.taskId)).rejects.toThrow('render boom');
    expect(manager.get(task.taskId).status).toBe('failed');

    await new Promise((r) => setTimeout(r, 40));
    expect(() => manager.get(task.taskId)).toThrow(/Unknown task/);
    manager.dispose();
  });

  it('paginates tasks/list and validates cursors', async () => {
    const manager = new TaskManager();
    for (let i = 0; i < 3; i++) {
      manager.createTask(async () => ({ content: [{ type: 'text', text: String(i) }] }));
    }
    const page1 = manager.list(undefined, 2);
    expect(page1.tasks).toHaveLength(2);
    expect(page1.nextCursor).toBe('2');
    const page2 = manager.list(page1.nextCursor, 2);
    expect(page2.tasks).toHaveLength(1);
    expect(page2.nextCursor).toBeUndefined();
    expect(() => manager.list('bad')).toThrow(/Invalid cursor/);
    manager.dispose();
  });

  it('declares execution.taskSupport on export/render_batch/generate and supports task-augmented tools/call end-to-end', async () => {
    for (const toolName of ['pinepaper_agent_export', 'pinepaper_render_batch', 'pinepaper_generate']) {
      const def = PINEPAPER_TOOLS.find((t) => t.name === toolName);
      expect(def?.execution).toEqual({ taskSupport: 'optional' });
    }

    const server = await createServer({ browserMode: false, executionMode: 'code' });
    const { transport, rpc } = createMemoryTransport();
    await server.connect(transport);

    const init = await rpc(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'tasks-test', version: '1.0.0' },
    });
    expect((init.result?.capabilities as Record<string, unknown>)?.tasks).toEqual({
      list: {},
      cancel: {},
      requests: { tools: { call: {} } },
    });

    const callRes = await rpc(2, 'tools/call', {
      name: 'pinepaper_agent_export',
      arguments: { format: 'svg' },
      task: { ttl: 60_000 },
    });
    const createdTask = callRes.result?.task as Task;
    expect(createdTask).toBeDefined();
    expect(createdTask.taskId).toBeTruthy();

    const resultRes = await rpc(3, 'tasks/result', { taskId: createdTask.taskId });
    expect(Array.isArray(resultRes.result?.content)).toBe(true);

    const getRes = await rpc(4, 'tasks/get', { taskId: createdTask.taskId });
    expect(getRes.result?.status).toBe('completed');

    const listRes = await rpc(5, 'tasks/list');
    expect(((listRes.result?.tasks ?? []) as Task[]).some((t) => t.taskId === createdTask.taskId)).toBe(true);

    // Cancel an already-completed task returns -32602
    const cancelDone = await rpc(6, 'tasks/cancel', { taskId: createdTask.taskId });
    expect(cancelDone.error?.code).toBe(ErrorCode.InvalidParams);

    await server.close();
  });
});
