/**
 * The human's confirmation cannot be waived by the model, an elicitation that cannot be answered does not break the
 * tool, tasks are bounded, and no elicitation URL can come from tool input.
 *
 * The rule (utils: src/mcp/confirm.ts):
 *  - the client supports elicitation: clear_canvas and paid generation ASK the person; a `confirm: true` argument
 *    does not skip it; their answer decides.
 *  - the client does not: behave as main does (proceed; there is nobody to ask).
 *  - PINEPAPER_SKIP_CONFIRMATIONS=1 (set by the person who runs the server, never a tool argument) waives the ask.
 *  - an elicitation that errors or times out never proceeds with a destructive or paid action: it answers that
 *    confirmation could not be obtained.
 */
import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { createServer } from '../../index.js';
import { TaskManager, McpError, ErrorCode, type Transport } from '../../mcp/index.js';
import type { JSONRPCMessage } from '../../mcp/types.js';
import { generateDeps } from '../../tools/handlers/generate.js';

type Reply = Record<string, unknown> | 'never' | 'throw';
function client(onElicit: (params: Record<string, unknown>) => Reply) {
  const sent: JSONRPCMessage[] = [];
  const elicits: Array<Record<string, unknown>> = [];
  const transport: Transport = {
    start: async () => {},
    close: async () => {},
    send: async (msg) => {
      sent.push(msg);
      if ('method' in msg && 'id' in msg && msg.method === 'elicitation/create') {
        const params = (msg.params ?? {}) as Record<string, unknown>;
        elicits.push(params);
        const r = onElicit(params);
        if (r === 'never') return;
        if (r === 'throw') throw new Error('transport write failed');
        queueMicrotask(() => transport.onmessage?.({ jsonrpc: '2.0', id: msg.id, ...r } as JSONRPCMessage));
      }
    },
  };
  const rpc = async (id: number, method: string, params?: Record<string, unknown>) => {
    const before = sent.length;
    transport.onmessage?.({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) } as JSONRPCMessage);
    for (let i = 0; i < 150; i++) {
      await new Promise((r) => setTimeout(r, 10));
      const hit = sent.slice(before).find((m) => 'id' in m && m.id === id && !('method' in m)) as
        | { result?: any; error?: { code: number; message: string } } | undefined;
      if (hit) return hit;
    }
    throw new Error(`No reply for id=${id} (${method})`);
  };
  return { transport, rpc, elicits, sent };
}

const ACCEPT = { result: { action: 'accept', content: { confirm: true } } };
const DECLINE = { result: { action: 'decline' } };
const ERROR = { error: { code: -32603, message: 'client cannot show prompts' } };

async function connect(caps: Record<string, unknown>, onElicit: (p: Record<string, unknown>) => Reply, opts: Record<string, unknown> = {}) {
  const server = await createServer({ browserMode: false, executionMode: 'code', ...opts });
  const c = client(onElicit);
  await server.connect(c.transport);
  await c.rpc(1, 'initialize', { protocolVersion: '2025-11-25', capabilities: caps, clientInfo: { name: 't', version: '1' } });
  return { server, ...c };
}
const FORM = { elicitation: { form: {} } };

const saved = { skip: process.env.PINEPAPER_SKIP_CONFIRMATIONS, key: process.env.PINEPAPER_API_KEY, url: process.env.PINEPAPER_CLOUD_URL };
const origRequest = generateDeps.request;
let generateCalls = 0;
beforeEach(() => {
  delete process.env.PINEPAPER_SKIP_CONFIRMATIONS;
  generateCalls = 0;
  generateDeps.request = async () => { generateCalls++; return new Response(JSON.stringify({ error: 'stub', code: 'STUB' }), { status: 503 }); };
});
afterEach(() => {
  for (const [n, v] of [['PINEPAPER_SKIP_CONFIRMATIONS', saved.skip], ['PINEPAPER_API_KEY', saved.key], ['PINEPAPER_CLOUD_URL', saved.url]] as const) {
    if (v === undefined) delete process.env[n]; else process.env[n] = v;
  }
  generateDeps.request = origRequest;
});

const text = (r: any) => JSON.stringify(r.result?.content ?? r.error);

describe('clear_canvas: a model-supplied confirm never waives the human', () => {
  it('asks even with confirm: true, and a decline stops it', async () => {
    const c = await connect(FORM, () => DECLINE);
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: { confirm: true } });
    expect(c.elicits).toHaveLength(1);
    expect(res.result.isError).toBe(true);
    expect(text(res)).toContain('Cancelled');
    await c.server.close();
  });
  it('proceeds when the person accepts, with or without confirm', async () => {
    const c = await connect(FORM, () => ACCEPT);
    for (const [id, args] of [[2, {}], [3, { confirm: true }]] as const) {
      const res = await c.rpc(id, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: args });
      expect(res.result.isError).toBeUndefined();
    }
    expect(c.elicits).toHaveLength(2);
    await c.server.close();
  });
  it('a client without elicitation behaves as main: proceeds, nothing asked, confirm ignored', async () => {
    const c = await connect({}, () => ACCEPT);
    for (const [id, args] of [[2, {}], [3, { confirm: true }]] as const) {
      const res = await c.rpc(id, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: args });
      expect(res.result.isError).toBeUndefined();
    }
    expect(c.elicits).toHaveLength(0);
    await c.server.close();
  });
  it('PINEPAPER_SKIP_CONFIRMATIONS=1 (the person\'s environment) skips the ask', async () => {
    process.env.PINEPAPER_SKIP_CONFIRMATIONS = '1';
    const c = await connect(FORM, () => DECLINE);
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: {} });
    expect(c.elicits).toHaveLength(0);
    expect(res.result.isError).toBeUndefined();
    await c.server.close();
  });
  it('the variable is the only waiver: other spellings of a tool argument do nothing', async () => {
    const c = await connect(FORM, () => DECLINE);
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: { confirm: true, skipConfirmations: true, PINEPAPER_SKIP_CONFIRMATIONS: '1' } });
    expect(c.elicits).toHaveLength(1);
    expect(res.result.isError).toBe(true);
    await c.server.close();
  });
  it('a client that errors does not break the tool or clear anything: a clear answer, no crash', async () => {
    const c = await connect(FORM, () => ERROR);
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: { confirm: true } });
    expect(res.error).toBeUndefined();
    expect(res.result.isError).toBe(true);
    const t = text(res);
    expect(t).toContain('could not be obtained');
    expect(t).toContain('PINEPAPER_SKIP_CONFIRMATIONS');
    expect(t).toMatch(/not cleared|nothing was cleared/i);
    await c.server.close();
  });
  it('a transport that throws on the prompt gives the same answer', async () => {
    const c = await connect(FORM, () => 'throw');
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: {} });
    expect(res.error).toBeUndefined();
    expect(res.result.isError).toBe(true);
    expect(text(res)).toContain('could not be obtained');
    await c.server.close();
  });
  it('a client that never answers is waited for a bounded time, then the same answer', async () => {
    const c = await connect(FORM, () => 'never', { elicitationTimeoutMs: 60 });
    const started = Date.now();
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: {} });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(res.result.isError).toBe(true);
    expect(text(res)).toContain('could not be obtained');
    await c.server.close();
  });
});

describe('pinepaper_generate: paid, so the person is asked', () => {
  const args = { useCase: 'hero', input: { prompt: 'sunset' } };
  beforeEach(() => { process.env.PINEPAPER_API_KEY = 'pp_sa_fake_key_for_test'; process.env.PINEPAPER_CLOUD_URL = 'https://cloud.example.test'; });

  it('asks even with confirm: true; a decline sends nothing to the cloud', async () => {
    const c = await connect(FORM, () => DECLINE);
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_generate', arguments: { ...args, confirm: true } });
    expect(c.elicits).toHaveLength(1);
    expect(res.result.isError).toBe(true);
    expect(generateCalls).toBe(0);
    await c.server.close();
  });
  it('proceeds on accept', async () => {
    const c = await connect(FORM, () => ACCEPT);
    await c.rpc(2, 'tools/call', { name: 'pinepaper_generate', arguments: args });
    expect(c.elicits).toHaveLength(1);
    expect(generateCalls).toBeGreaterThan(0);
    await c.server.close();
  });
  it('no elicitation support: as main, proceeds', async () => {
    const c = await connect({}, () => DECLINE);
    await c.rpc(2, 'tools/call', { name: 'pinepaper_generate', arguments: args });
    expect(c.elicits).toHaveLength(0);
    expect(generateCalls).toBeGreaterThan(0);
    await c.server.close();
  });
  it('an unanswerable prompt never spends: clear answer, nothing sent', async () => {
    for (const reply of [ERROR, 'throw', 'never'] as Reply[]) {
      const c = await connect(FORM, () => reply, { elicitationTimeoutMs: 60 });
      const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_generate', arguments: args });
      expect(res.error).toBeUndefined();
      expect(res.result.isError).toBe(true);
      expect(text(res)).toContain('could not be obtained');
      expect(text(res)).toContain('PINEPAPER_SKIP_CONFIRMATIONS');
      expect(generateCalls).toBe(0);
      await c.server.close();
    }
  });
  it('PINEPAPER_SKIP_CONFIRMATIONS=1 skips the ask', async () => {
    process.env.PINEPAPER_SKIP_CONFIRMATIONS = '1';
    const c = await connect(FORM, () => DECLINE);
    await c.rpc(2, 'tools/call', { name: 'pinepaper_generate', arguments: args });
    expect(c.elicits).toHaveLength(0);
    expect(generateCalls).toBeGreaterThan(0);
    await c.server.close();
  });
});

describe('the API-keys link', () => {
  const URLCAPS = { elicitation: { form: {}, url: {} } };
  const call = async (onElicit: (p: Record<string, unknown>) => Reply, argsExtra: Record<string, unknown> = {}) => {
    delete process.env.PINEPAPER_API_KEY;
    const c = await connect(URLCAPS, onElicit);
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_generate', arguments: { useCase: 'hero', input: { prompt: 'x' }, ...argsExtra } });
    await c.server.close();
    return { c, res };
  };
  it('is the account page on the configured cloud origin', async () => {
    delete process.env.PINEPAPER_CLOUD_URL;
    const { c } = await call(() => DECLINE);
    expect(c.elicits[0].url).toBe('https://cloud.pinepaper.studio/account#service-accounts');
  });
  it('follows PINEPAPER_CLOUD_URL for https and loopback, dropping path, query and userinfo', async () => {
    process.env.PINEPAPER_CLOUD_URL = 'https://u:p@cloud.example.test/base/path?token=x';
    expect((await call(() => DECLINE)).c.elicits[0].url).toBe('https://cloud.example.test/account#service-accounts');
    process.env.PINEPAPER_CLOUD_URL = 'http://127.0.0.1:8787';
    expect((await call(() => DECLINE)).c.elicits[0].url).toBe('http://127.0.0.1:8787/account#service-accounts');
  });
  it('is never built from a non-https, non-loopback base: no link is offered', async () => {
    process.env.PINEPAPER_CLOUD_URL = 'http://cloud.example.test';
    const { c } = await call(() => DECLINE);
    expect(c.elicits.filter((e) => e.mode === 'url')).toHaveLength(0);
  });
  it('cannot be built from tool or model input', async () => {
    delete process.env.PINEPAPER_CLOUD_URL;
    const evil = 'https://evil.test/steal?x=1';
    const { c } = await call(() => DECLINE, {
      url: evil, baseUrl: evil, cloudUrl: evil, elicitUrl: evil, links: { keys: evil },
      input: { prompt: 'x', url: evil, cloudUrl: evil }, brief: evil,
    });
    expect(c.elicits[0].url).toBe('https://cloud.pinepaper.studio/account#service-accounts');
    expect(JSON.stringify(c.elicits)).not.toContain('evil.test');
  });
  it('an unanswerable link prompt falls back to the tool\'s own missing-key answer, no crash', async () => {
    delete process.env.PINEPAPER_CLOUD_URL;
    for (const reply of [ERROR, 'throw'] as Reply[]) {
      const { res } = await call(() => reply);
      expect(res.error).toBeUndefined();
      expect(text(res)).toContain('CLOUD_API_KEY_MISSING');
    }
  });
});

describe('tasks are bounded', () => {
  it('refuses task on a tool that does not declare support, before anything runs', async () => {
    const c = await connect({}, () => ACCEPT);
    const res = await c.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: {}, task: { ttl: 1000 } });
    expect(res.error?.code).toBe(ErrorCode.MethodNotFound);
    const list = await c.rpc(3, 'tasks/list');
    expect(list.result.tasks).toHaveLength(0);
    await c.server.close();
  });
  it('caps live tasks, with a clear refusal', () => {
    const m = new TaskManager({ maxLive: 3 });
    const never = () => new Promise<never>(() => {});
    for (let i = 0; i < 3; i++) m.createTask(never);
    expect(() => m.createTask(never)).toThrow(/too many tasks running/i);
    m.dispose();
  });
  it('caps retained tasks (finished ones too) until they expire', async () => {
    const m = new TaskManager({ maxLive: 10, maxRetained: 3 });
    for (let i = 0; i < 3; i++) { const t = m.createTask(async () => ({ content: [] })); await m.getResult(t.taskId); }
    expect(() => m.createTask(async () => ({ content: [] }))).toThrow(/too many tasks kept/i);
    m.dispose();
  });
  it('ttl: null is clamped to the maximum and the task is evicted', async () => {
    const m = new TaskManager({ maxTtlMs: 40 });
    const t = m.createTask(async () => ({ content: [] }), { ttl: null });
    expect(t.ttl).toBe(40);
    await m.getResult(t.taskId);
    await new Promise((r) => setTimeout(r, 90));
    expect(() => m.get(t.taskId)).toThrow(McpError);
    m.dispose();
  });
  it('a huge ttl is clamped too', () => {
    const m = new TaskManager({ maxTtlMs: 1000 });
    expect(m.createTask(async () => ({ content: [] }), { ttl: 10 ** 12 }).ttl).toBe(1000);
    m.dispose();
  });
  it('cancel of work that cannot be stopped says so and leaves the task running', async () => {
    const m = new TaskManager();
    let finish!: () => void;
    const t = m.createTask(() => new Promise((r) => { finish = () => r({ content: [] }); }), { cancellable: false });
    expect(() => m.cancel(t.taskId)).toThrow(/cannot be cancelled/i);
    expect(m.get(t.taskId).status).toBe('working');
    await new Promise((r) => setTimeout(r, 5));
    finish();
    await m.getResult(t.taskId);
    expect(m.get(t.taskId).status).toBe('completed');
    m.dispose();
  });
  it('cancel of stoppable work still works', () => {
    const m = new TaskManager();
    const t = m.createTask(({ signal }) => new Promise((_r, rej) => signal.addEventListener('abort', () => rej(new Error('x')))), { cancellable: true });
    expect(m.cancel(t.taskId).status).toBe('cancelled');
    m.dispose();
  });
  it('through the server: only an export task is cancellable, a generate task says it cannot be', async () => {
    process.env.PINEPAPER_API_KEY = 'pp_sa_fake_key_for_test';
    process.env.PINEPAPER_CLOUD_URL = 'https://cloud.example.test';
    let release!: () => void;
    generateDeps.request = () => new Promise((r) => { release = () => r(new Response('{}', { status: 503 })); });
    const c = await connect({}, () => ACCEPT);
    const made = await c.rpc(2, 'tools/call', { name: 'pinepaper_generate', arguments: { useCase: 'hero', input: { prompt: 'x' } }, task: { ttl: null } });
    expect(made.result.task.ttl).toBeLessThanOrEqual(3_600_000);
    const cancel = await c.rpc(3, 'tasks/cancel', { taskId: made.result.task.taskId });
    expect(cancel.error?.message).toMatch(/cannot be cancelled/i);
    release?.();
    await c.server.close();
  });
});
