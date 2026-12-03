/**
 * pinepaper_report_bug sends the model's free text to the cloud. It is scrubbed first: keys, tokens, header values,
 * query secrets and the person's home directory are replaced by a marker naming the kind (never a prefix or hash),
 * the reply says how many were removed and what is sent, and PINEPAPER_BUG_REPORTS=off turns the tool off.
 * All secrets below are obviously fake.
 */
import { describe, it, expect, afterEach } from 'bun:test';
import { homedir } from 'node:os';
import { scrubText } from '../../utils/report-scrub.js';
import { handleToolCall } from '../../tools/handlers.js';
import { reportDeps } from '../../tools/handlers/report.js';
import { getToolsForToolkit } from '../../tools/toolkits.js';
import { PINEPAPER_TOOLS } from '../../tools/index.js';

const clean = (s: string) => scrubText(s);

describe('scrubText removes', () => {
  const cases: Array<[string, string, string]> = [
    ['service-account key', 'key is pp_sa_fake0123456789abcd here', 'pp_sa_fake'],
    ['live key', 'PINEPAPER_API_KEY=pp_live_FAKEFAKEFAKE1234', 'pp_live_FAKE'],
    ['bearer token', 'curl -H "Authorization: Bearer abcdef1234567890FAKE"', 'abcdef1234567890FAKE'],
    ['bearer in prose', 'sent Bearer FAKEFAKETOKEN123 to it', 'FAKEFAKETOKEN123'],
    ['cookie header', 'Cookie: session=FAKESESSION; other=1', 'FAKESESSION'],
    ['json authorization', '{"Authorization": "Basic ZmFrZTpmYWtl"}', 'ZmFrZTpmYWtl'],
    ['jwt', 'tok eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.FAKESIGNATUREVALUE', 'eyJhbGciOiJIUzI1NiJ9'],
    ['sk key', 'OPENAI sk-FAKEFAKEFAKEFAKEFAKE1234', 'sk-FAKEFAKE'],
    ['google key', 'AIzaSyFAKEFAKEFAKEFAKEFAKEFAKEFAKE12345', 'AIzaSyFAKE'],
    ['github token', 'ghp_FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE12', 'ghp_FAKE'],
    ['slack token', 'xoxb-1234567890-FAKEFAKEFAKE', 'xoxb-1234567890'],
    ['aws key', 'AKIAFAKEFAKEFAKEFAKE', 'AKIAFAKE'],
    ['query token', 'GET https://x.test/a?token=FAKEQUERYVALUE&x=1', 'FAKEQUERYVALUE'],
    ['query key', 'https://x.test/a?x=1&key=FAKEKEYVALUE99', 'FAKEKEYVALUE99'],
    ['query signature', 'https://x.test/a?X-Amz-Signature=FAKESIG123456', 'FAKESIG123456'],
    ['macOS home', 'at /Users/alice/Projects/app/a.ts:3', 'alice'],
    ['linux home', 'at /home/bob/work/a.ts:3', 'bob'],
    ['windows home', 'at C:\\Users\\Carol\\Documents\\a.ts:3', 'Carol'],
    ['windows home, forward slashes', 'C:/Users/Dave/a.ts', 'Dave'],
  ];
  for (const [name, input, secret] of cases) {
    it(name, () => {
      const r = clean(input);
      expect(r.text).not.toContain(secret);
      // a home directory becomes `~`, the rest a marker naming the kind
      expect(/\[removed:|~/.test(r.text)).toBe(true);
      expect(r.total).toBeGreaterThan(0);
    });
  }

  it('the real home directory', () => {
    const home = homedir();
    if (home.length < 3) return;
    const r = clean(`error at ${home}/proj/x.js`);
    expect(r.text).not.toContain(home);
    expect(r.text).toContain('~/proj/x.js');
  });

  it('keeps the path below the home directory and leaves no prefix or hash of a secret', () => {
    const r = clean('/Users/alice/Projects/app/a.ts and pp_sa_fake0123456789abcd');
    expect(r.text).toBe('~/Projects/app/a.ts and [removed:api-key]');
    expect(r.byKind['api-key']).toBe(1);
    expect(r.byKind['home-path']).toBe(1);
  });
});

describe('scrubText leaves ordinary text alone', () => {
  const same = [
    'app.create("text", { x: 25, fit: { maxWidth: 340 }, fillColor: "#ff4d6d" })',
    'colour #ff4d6d and #FFF and rgb(255, 77, 109)',
    'commit 3f4a9c1e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39 hash sha256 9b74c9897bac770ffc029102a200c5de',
    'the sk-learn library and a task-runner, ask-me-later',
    'https://x.test/home/page and https://x.test/users/list',
    'Bearer tokens are described in the docs',
    'app.modify(id, { key: "value", token: 3 }) // not a query string',
    'path /srv/home/data and /opt/Users/x',
  ];
  for (const s of same) it(s.slice(0, 40), () => { const r = clean(s); expect(r.text).toBe(s); expect(r.total).toBe(0); });
});

describe('pinepaper_report_bug sends scrubbed text and says what it sent', () => {
  const saved = { k: process.env.PINEPAPER_API_KEY, u: process.env.PINEPAPER_CLOUD_URL, o: process.env.PINEPAPER_BUG_REPORTS };
  const origReq = reportDeps.request;
  afterEach(() => {
    for (const [n, v] of [['PINEPAPER_API_KEY', saved.k], ['PINEPAPER_CLOUD_URL', saved.u], ['PINEPAPER_BUG_REPORTS', saved.o]] as const) {
      if (v === undefined) delete process.env[n]; else process.env[n] = v;
    }
    reportDeps.request = origReq;
  });

  it('scrubs every free-text field, reports the count and the field sizes', async () => {
    process.env.PINEPAPER_API_KEY = 'pp_sa_fake_account_key_0001';
    process.env.PINEPAPER_CLOUD_URL = 'https://cloud.example.test';
    delete process.env.PINEPAPER_BUG_REPORTS;
    let sent: Record<string, any> = {};
    reportDeps.request = async (_u, init) => { sent = JSON.parse(String(init?.body)); return new Response('{"id":"rep_1"}', { status: 201 }); };
    const res = await handleToolCall('pinepaper_report_bug', {
      summary: 'export fails with Bearer FAKETOKENVALUE123 in header',
      expected: 'works for /Users/alice/x.ts',
      actual: 'saw pp_live_FAKEFAKEFAKE1234',
      reproCode: 'fetch("https://x.test/?token=FAKEQUERY1234", {headers:{Cookie:"s=FAKECOOKIE1"}})',
      toolName: 'pinepaper_export',
    }, {});
    expect(res.isError).toBeUndefined();
    const wire = JSON.stringify(sent);
    for (const bad of ['FAKETOKENVALUE123', 'alice', 'pp_live_FAKE', 'FAKEQUERY1234', 'FAKECOOKIE1']) expect(wire).not.toContain(bad);
    const reply = JSON.parse(res.content[0].text);
    expect(reply.success).toBe(true);
    expect(reply.removed.total).toBeGreaterThanOrEqual(5);
    expect(reply.removed.byKind).toBeTruthy();
    const fields = reply.sent.fields.map((f: { field: string }) => f.field);
    expect(fields).toEqual(expect.arrayContaining(['summary', 'expected', 'actual', 'reproCode', 'toolName']));
    expect(reply.sent.fields.find((f: any) => f.field === 'summary').chars).toBe(sent.summary.length);
    expect(res.content[0].text).not.toContain('FAKETOKENVALUE123');
  });

  it('PINEPAPER_BUG_REPORTS=off sends nothing and says so', async () => {
    process.env.PINEPAPER_API_KEY = 'pp_sa_fake_account_key_0001';
    process.env.PINEPAPER_BUG_REPORTS = 'off';
    let called = false;
    reportDeps.request = async () => { called = true; return new Response('{}'); };
    const res = await handleToolCall('pinepaper_report_bug', { summary: 'anything at all here' }, {});
    expect(called).toBe(false);
    expect(res.content[0].text).toMatch(/turned off on this machine/);
    expect(JSON.parse(res.content[0].text).sent).toBe(false);
  });

  it('is hidden when no PINEPAPER_API_KEY is set, and respects PINEPAPER_BUG_REPORTS=off when cloud tools are visible', () => {
    const prevKey = process.env.PINEPAPER_API_KEY;
    const prevShow = process.env.PINEPAPER_SHOW_CLOUD_TOOLS;
    try {
      delete process.env.PINEPAPER_API_KEY;
      delete process.env.PINEPAPER_SHOW_CLOUD_TOOLS;
      delete process.env.PINEPAPER_BUG_REPORTS;
      expect(getToolsForToolkit(PINEPAPER_TOOLS, 'full').some((t) => t.name === 'pinepaper_report_bug')).toBe(false);
      expect(getToolsForToolkit(PINEPAPER_TOOLS, 'core').some((t) => t.name === 'pinepaper_report_bug')).toBe(false);

      process.env.PINEPAPER_API_KEY = 'pp_sa_fake_account_key_0001';
      expect(getToolsForToolkit(PINEPAPER_TOOLS, 'full').some((t) => t.name === 'pinepaper_report_bug')).toBe(true);
      expect(getToolsForToolkit(PINEPAPER_TOOLS, 'core').some((t) => t.name === 'pinepaper_report_bug')).toBe(true);

      process.env.PINEPAPER_BUG_REPORTS = 'off';
      expect(getToolsForToolkit(PINEPAPER_TOOLS, 'full').some((t) => t.name === 'pinepaper_report_bug')).toBe(false);
      expect(getToolsForToolkit(PINEPAPER_TOOLS, 'core').some((t) => t.name === 'pinepaper_report_bug')).toBe(false);
    } finally {
      if (prevKey === undefined) delete process.env.PINEPAPER_API_KEY;
      else process.env.PINEPAPER_API_KEY = prevKey;
      if (prevShow === undefined) delete process.env.PINEPAPER_SHOW_CLOUD_TOOLS;
      else process.env.PINEPAPER_SHOW_CLOUD_TOOLS = prevShow;
    }
  });
});
