import { describe, it, expect } from 'bun:test';
import { createServer } from '../../index.js';
import {
  ErrorCode,
  McpError,
  Server,
  maybeElicitForm,
  maybeElicitUrl,
  type Transport,
} from '../../mcp/index.js';
import type { JSONRPCMessage } from '../../mcp/types.js';

function createInteractiveTransport(
  onServerRequest?: (req: { id: string | number; method: string; params?: Record<string, unknown> }) => Record<string, unknown>,
) {
  const sent: JSONRPCMessage[] = [];
  const transport: Transport = {
    start: async () => {},
    close: async () => {},
    send: async (msg) => {
      sent.push(msg);
      if ('method' in msg && 'id' in msg && onServerRequest) {
        queueMicrotask(() => {
          const response = onServerRequest({
            id: msg.id,
            method: msg.method,
            params: msg.params as Record<string, unknown> | undefined,
          });
          transport.onmessage?.({
            jsonrpc: '2.0',
            id: msg.id,
            ...response,
          } as JSONRPCMessage);
        });
      }
    },
  };
  const rpc = async (id: number, method: string, params?: Record<string, unknown>) => {
    const before = sent.length;
    transport.onmessage?.({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) } as JSONRPCMessage);
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 10));
      const hit = sent.slice(before).find((m) => 'id' in m && m.id === id && !('method' in m)) as
        | { id: number; result?: Record<string, unknown>; error?: { code: number; message: string } }
        | undefined;
      if (hit) return hit;
    }
    throw new Error(`No reply for id=${id} (${method})`);
  };
  return { sent, transport, rpc };
}

describe('MCP Elicitation & outbound server requests', () => {
  it('returns { action: "unsupported" } immediately when client lacks elicitation capability', async () => {
    const server = new Server({ name: 'test', version: '1.0.0' }, { capabilities: { tools: {} } });
    const { sent, transport, rpc } = createInteractiveTransport();
    await server.connect(transport);

    await rpc(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'no-elicit', version: '1.0.0' },
    });

    const formRes = await maybeElicitForm(server, {
      message: 'Confirm?',
      requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean' } }, required: ['confirm'] },
    });
    expect(formRes).toEqual({ action: 'unsupported' });

    const urlRes = await maybeElicitUrl(server, {
      message: 'Sign in',
      url: 'https://pinepaper.studio/account/api-keys',
    });
    expect(urlRes).toEqual({ action: 'unsupported' });
    expect(sent.filter((m) => 'method' in m && m.method === 'elicitation/create')).toHaveLength(0);
    await server.close();
  });

  it('sendRequest handles result, error, and timeout responses', async () => {
    const server = new Server({ name: 'test', version: '1.0.0' });
    const { transport } = createInteractiveTransport((req) => {
      if (req.method === 'test/ok') return { result: { ok: true } };
      if (req.method === 'test/err') return { error: { code: -32005, message: 'denied' } };
      return { result: {} };
    });
    await server.connect(transport);

    const ok = await server.sendRequest<{ ok: boolean }>('test/ok');
    expect(ok).toEqual({ ok: true });

    await expect(server.sendRequest('test/err')).rejects.toMatchObject({
      code: -32005,
      message: expect.stringContaining('denied'),
    });

    // Timeout when client never answers
    const silentTransport: Transport = {
      start: async () => {},
      close: async () => {},
      send: async () => {},
    };
    const silentServer = new Server({ name: 't2', version: '1.0.0' });
    await silentServer.connect(silentTransport);
    try {
      await silentServer.sendRequest('test/hang', {}, { timeoutMs: 25 });
      expect(true).toBe(false);
    } catch (err) {
      expect(err).toBeInstanceOf(McpError);
      expect((err as McpError).code).toBe(ErrorCode.RequestTimeout);
    }
    await server.close();
    await silentServer.close();
  });

  it('elicitInput gates URL elicitation on elicitation.url capability', async () => {
    const server = new Server({ name: 'test', version: '1.0.0' });
    const { transport, rpc } = createInteractiveTransport((req) => {
      if (req.method === 'elicitation/create') {
        return { result: { action: 'accept', content: { confirm: true } } };
      }
      return { result: {} };
    });
    await server.connect(transport);

    await rpc(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: { elicitation: { form: {} } },
      clientInfo: { name: 'form-only', version: '1.0.0' },
    });

    const formRes = await maybeElicitForm(server, {
      message: 'Confirm?',
      requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean' } }, required: ['confirm'] },
    });
    expect(formRes).toEqual({ action: 'accept', content: { confirm: true } });

    const urlRes = await maybeElicitUrl(server, {
      message: 'Open URL',
      url: 'https://pinepaper.studio/account/api-keys',
    });
    expect(urlRes).toEqual({ action: 'unsupported' });
    await server.close();
  });

  it('pinepaper_clear_canvas elicits confirmation when client supports it, even when the model passes confirm: true (see mcp-safety.test.ts for unsupported and the environment waiver)', async () => {
    // 1. Elicitation declined -> cancelled without clearing
    const s1 = await createServer({ browserMode: false, executionMode: 'code' });
    const t1 = createInteractiveTransport(() => ({ result: { action: 'decline' } }));
    await s1.connect(t1.transport);
    await t1.rpc(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: { elicitation: { form: {} } },
      clientInfo: { name: 'elicit-client', version: '1.0.0' },
    });
    const declined = await t1.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: {} });
    expect(declined.result?.isError).toBe(true);
    expect(JSON.stringify(declined.result?.content)).toContain('Cancelled');

    // 2. Elicitation accepted -> executes clear
    const s2 = await createServer({ browserMode: false, executionMode: 'code' });
    const t2 = createInteractiveTransport(() => ({ result: { action: 'accept', content: { confirm: true } } }));
    await s2.connect(t2.transport);
    await t2.rpc(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: { elicitation: { form: {} } },
      clientInfo: { name: 'elicit-client', version: '1.0.0' },
    });
    const accepted = await t2.rpc(2, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: {} });
    expect(accepted.result?.isError).toBeUndefined();
    expect(t2.sent.filter((m) => 'method' in m && m.method === 'elicitation/create')).toHaveLength(1);

    // 3. A model-supplied confirm: true does NOT skip the person's prompt (it was the waiver this replaces); it is
    //    dropped, not reported as an ignored argument
    const preConfirmed = await t2.rpc(3, 'tools/call', { name: 'pinepaper_clear_canvas', arguments: { confirm: true } });
    expect(preConfirmed.result?.isError).toBeUndefined();
    expect(JSON.stringify(preConfirmed.result?.content)).not.toContain('IGNORED ARGUMENTS');
    expect(t2.sent.filter((m) => 'method' in m && m.method === 'elicitation/create')).toHaveLength(2);

    await s1.close();
    await s2.close();
  });

  it('pinepaper_generate triggers URL elicitation when PINEPAPER_API_KEY is missing and client supports url elicitation', async () => {
    const prevKey = process.env.PINEPAPER_API_KEY;
    delete process.env.PINEPAPER_API_KEY;
    const prevUrl = process.env.PINEPAPER_CLOUD_URL;
    delete process.env.PINEPAPER_CLOUD_URL;
    try {
      const server = await createServer({ browserMode: false, executionMode: 'code' });
      const calls: Array<{ method: string; params?: Record<string, unknown> }> = [];
      const t = createInteractiveTransport((req) => {
        calls.push({ method: req.method, params: req.params });
        return { result: { action: 'decline' } };
      });
      await server.connect(t.transport);
      await t.rpc(1, 'initialize', {
        protocolVersion: '2025-11-25',
        capabilities: { elicitation: { form: {}, url: {} } },
        clientInfo: { name: 'url-elicit-client', version: '1.0.0' },
      });

      const res = await t.rpc(2, 'tools/call', {
        name: 'pinepaper_generate',
        arguments: { useCase: 'hero', input: { prompt: 'sunset' } },
      });
      expect(res.result?.isError).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.method).toBe('elicitation/create');
      expect(calls[0]!.params?.mode).toBe('url');
      expect(calls[0]!.params?.url).toBe('https://cloud.pinepaper.studio/account#service-accounts');
      await server.close();
    } finally {
      if (prevUrl !== undefined) process.env.PINEPAPER_CLOUD_URL = prevUrl;
      if (prevKey !== undefined) process.env.PINEPAPER_API_KEY = prevKey;
    }
  });

  it('pinepaper_generate triggers form confirmation when PINEPAPER_API_KEY is set', async () => {
    const prevKey = process.env.PINEPAPER_API_KEY;
    process.env.PINEPAPER_API_KEY = 'pp_sa_test_key';
    try {
      const server = await createServer({ browserMode: false, executionMode: 'code' });
      const calls: Array<{ method: string; params?: Record<string, unknown> }> = [];
      const t = createInteractiveTransport((req) => {
        calls.push({ method: req.method, params: req.params });
        return { result: { action: 'decline' } };
      });
      await server.connect(t.transport);
      await t.rpc(1, 'initialize', {
        protocolVersion: '2025-11-25',
        capabilities: { elicitation: { form: {} } },
        clientInfo: { name: 'form-elicit-client', version: '1.0.0' },
      });

      const res = await t.rpc(2, 'tools/call', {
        name: 'pinepaper_generate',
        arguments: { useCase: 'hero', input: { prompt: 'sunset' } },
      });
      expect(res.result?.isError).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.method).toBe('elicitation/create');
      expect(calls[0]!.params?.mode).toBe('form');
      await server.close();
    } finally {
      if (prevKey === undefined) delete process.env.PINEPAPER_API_KEY;
      else process.env.PINEPAPER_API_KEY = prevKey;
    }
  });
});
