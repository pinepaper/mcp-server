/**
 * A request that carries the account key (Authorization) goes only to the origin it was configured for:
 * https (or loopback http for a local worker), never with the key in the URL, and a redirect to another origin
 * never carries the header. Requests with no credentials (icon libraries, asset hosts) follow redirects as before.
 * Stub servers on 127.0.0.1 only.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'bun:test';
import { createServer, type Server, type IncomingMessage } from 'node:http';
import { trustedFetch, safeFetchDeps } from '../../utils/safe-fetch.js';
import { handleToolCall } from '../../tools/handlers.js';

const KEY = 'pp_sa_fake_test_key_do_not_use_0001';
type Seen = { url: string; auth: string | null; cookie: string | null };

function stub(handler: (req: IncomingMessage, port: number) => { status: number; location?: string; body?: string }) {
  const seen: Seen[] = [];
  let port = 0;
  const server: Server = createServer((req, res) => {
    seen.push({ url: req.url || '', auth: (req.headers.authorization as string) ?? null, cookie: (req.headers.cookie as string) ?? null });
    const r = handler(req, port);
    res.writeHead(r.status, { ...(r.location ? { location: r.location } : {}), 'content-type': 'application/json' });
    res.end(r.body ?? '{}');
  });
  const ready = new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => { port = (server.address() as { port: number }).port; ok(); }));
  return { server, seen, ready, get port() { return port; } };
}

let other: ReturnType<typeof stub>;
let base: ReturnType<typeof stub>;
let hops = 0;
beforeAll(async () => {
  other = stub(() => ({ status: 200, body: '{"id":"other"}' }));
  base = stub((req) => {
    const u = req.url || '';
    if (u === '/to-other') return { status: 302, location: `http://127.0.0.1:${other.port}/landed` };
    if (u === '/same') return { status: 302, location: '/echo' };
    if (u === '/loop') { hops++; return { status: 302, location: '/loop' }; }
    return { status: 200, body: '{"id":"rep_1"}' };
  });
  await Promise.all([other.ready, base.ready]);
});
afterAll(() => { other.server.close(); base.server.close(); });
beforeEach(() => { other.seen.length = 0; base.seen.length = 0; hops = 0; });

const auth = { headers: { authorization: `Bearer ${KEY}` } };

describe('trustedFetch with credentials', () => {
  it('a redirect to another origin never receives the Authorization header (POST stops, nothing sent there)', async () => {
    let err: unknown;
    try { await trustedFetch(`http://127.0.0.1:${base.port}/to-other`, { method: 'POST', ...auth, body: '{}' }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(Error);
    expect(String((err as Error).message)).not.toContain(KEY);
    expect(other.seen).toHaveLength(0);
    expect(base.seen[0].auth).toBe(`Bearer ${KEY}`);
  });

  it('a GET redirected to another origin is followed WITHOUT credentials', async () => {
    const res = await trustedFetch(`http://127.0.0.1:${base.port}/to-other`, { ...auth });
    expect(res.status).toBe(200);
    expect(other.seen).toHaveLength(1);
    expect(other.seen[0].auth).toBeNull();
  });

  it('a same-origin redirect keeps the header', async () => {
    const res = await trustedFetch(`http://127.0.0.1:${base.port}/same`, { method: 'POST', ...auth, body: '{}' });
    expect(res.status).toBe(200);
    expect(base.seen.map((s) => s.auth)).toEqual([`Bearer ${KEY}`, `Bearer ${KEY}`]);
  });

  it('stops after 3 redirects', async () => {
    let err: unknown;
    try { await trustedFetch(`http://127.0.0.1:${base.port}/loop`, { ...auth }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(Error);
    expect(hops).toBeLessThanOrEqual(4);
    expect(String((err as Error).message)).not.toContain(KEY);
  });

  it('a request with no credentials still follows a cross-origin redirect (asset downloads)', async () => {
    const res = await trustedFetch(`http://127.0.0.1:${base.port}/to-other`);
    expect(res.status).toBe(200);
    expect(other.seen).toHaveLength(1);
  });

  describe('where the key may go', () => {
    const saved = { ...safeFetchDeps };
    let calls = 0;
    beforeEach(() => { calls = 0; safeFetchDeps.trusted = async () => { calls++; return new Response('{}', { status: 200 }); }; });
    afterEach(() => { Object.assign(safeFetchDeps, saved); });

    it('refuses a non-https, non-loopback base before any request, naming the variable', async () => {
      let err: unknown;
      try { await trustedFetch('http://cloud.example.test/v1/report', { method: 'POST', ...auth }); } catch (e) { err = e; }
      expect(calls).toBe(0);
      const msg = String((err as Error).message);
      expect(msg).toContain('PINEPAPER_CLOUD_URL');
      expect(msg).toMatch(/not sent/i);
      expect(msg).not.toContain(KEY);
    });

    it('allows loopback http (localhost, 127.0.0.1, [::1]) and https', async () => {
      for (const u of ['http://localhost:8787/x', 'http://127.0.0.1:8787/x', 'http://[::1]:8787/x', 'https://cloud.example.test/x']) {
        await trustedFetch(u, { ...auth });
      }
      expect(calls).toBe(4);
    });

    it('refuses credentials in the URL, and does not call', async () => {
      await expect(trustedFetch('https://user:pw@cloud.example.test/x', { ...auth })).rejects.toThrow();
      expect(calls).toBe(0);
    });

    it('never follows https -> http', async () => {
      safeFetchDeps.trusted = async () => { calls++; return new Response(null, { status: 302, headers: { location: 'http://cloud.example.test/x' } }); };
      await expect(trustedFetch('https://cloud.example.test/x', { ...auth })).rejects.toThrow();
      expect(calls).toBe(1);
    });
  });
});

describe('pinepaper_report_bug through the real transport', () => {
  const savedEnv = { k: process.env.PINEPAPER_API_KEY, u: process.env.PINEPAPER_CLOUD_URL };
  afterEach(() => {
    if (savedEnv.k === undefined) delete process.env.PINEPAPER_API_KEY; else process.env.PINEPAPER_API_KEY = savedEnv.k;
    if (savedEnv.u === undefined) delete process.env.PINEPAPER_CLOUD_URL; else process.env.PINEPAPER_CLOUD_URL = savedEnv.u;
  });

  it('an http non-loopback PINEPAPER_CLOUD_URL is refused, the key is not sent and not in the reply', async () => {
    process.env.PINEPAPER_API_KEY = KEY;
    process.env.PINEPAPER_CLOUD_URL = 'http://cloud.example.test';
    const res = await handleToolCall('pinepaper_report_bug', { summary: 'check the transport refuses clear text' }, {});
    expect(res.isError).toBe(true);
    const t = res.content[0].text;
    expect(t).toContain('PINEPAPER_CLOUD_URL');
    expect(t).not.toContain(KEY);
  });

  it('a redirect to another host gets no key and the reply has none', async () => {
    process.env.PINEPAPER_API_KEY = KEY;
    process.env.PINEPAPER_CLOUD_URL = `http://127.0.0.1:${base.port}`;
    base.seen.length = 0;
    // /v1/report on the stub answers 200; send the redirect by pointing at a path that redirects
    const orig = (await import('../../tools/handlers/report.js')).reportDeps;
    const realRequest = orig.request;
    orig.request = (url, init) => realRequest(url.replace('/v1/report', '/to-other'), init);
    try {
      const res = await handleToolCall('pinepaper_report_bug', { summary: 'redirect must not carry the key' }, {});
      expect(res.isError).toBe(true);
      expect(res.content[0].text).not.toContain(KEY);
      expect(other.seen).toHaveLength(0);
    } finally { orig.request = realRequest; }
  });
});
