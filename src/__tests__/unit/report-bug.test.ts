import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { handleToolCall } from '../../tools/handlers.js';
import { reportDeps } from '../../tools/handlers/report.js';

describe('pinepaper_report_bug (authenticated-only cloud bug reporting)', () => {
  const origKey = process.env.PINEPAPER_API_KEY;
  const origUrl = process.env.PINEPAPER_CLOUD_URL;
  const origReq = reportDeps.request;
  const origGetCtrl = reportDeps.getController;

  beforeEach(() => {
    delete process.env.PINEPAPER_API_KEY;
    delete process.env.PINEPAPER_CLOUD_URL;
  });

  afterEach(() => {
    if (origKey === undefined) delete process.env.PINEPAPER_API_KEY;
    else process.env.PINEPAPER_API_KEY = origKey;
    if (origUrl === undefined) delete process.env.PINEPAPER_CLOUD_URL;
    else process.env.PINEPAPER_CLOUD_URL = origUrl;
    reportDeps.request = origReq;
    reportDeps.getController = origGetCtrl;
  });

  it('refuses cleanly without network call when PINEPAPER_API_KEY is unset', async () => {
    let called = false;
    reportDeps.request = async () => { called = true; return new Response('{}', { status: 200 }); };

    const res = await handleToolCall('pinepaper_report_bug', { summary: 'Rotation keyframe flips sprite vertically' }, {});
    expect(res.isError).toBe(true);
    expect(called).toBe(false);
    const body = JSON.parse(res.content[0].text);
    expect(body.error.details.code).toBe('CLOUD_API_KEY_MISSING');
    expect(body.error.details.localAlternative).toBe('pinepaper_diagnostic_report');
  });

  it('forwards authenticated Bearer request with payload to ${PINEPAPER_CLOUD_URL}/v1/report', async () => {
    process.env.PINEPAPER_API_KEY = 'pp_sa_secret_test_key_12345';
    process.env.PINEPAPER_CLOUD_URL = 'https://cloud.example.test';
    const seen: Array<{ url: string; init?: RequestInit }> = [];
    reportDeps.request = async (url, init) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ id: 'rep_abc123', status: 'received' }), { status: 201 });
    };

    const res = await handleToolCall('pinepaper_report_bug', {
      summary: 'fit box ignores textAlign center',
      category: 'text',
      severity: 'high',
      expected: 'center inside box',
      actual: 'centered on x',
      reproCode: 'app.create("text", { x: 25, fit: { maxWidth: 340 } })',
      toolName: 'pinepaper_create_item',
    }, {});

    expect(res.isError).toBeUndefined();
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('https://cloud.example.test/v1/report');
    expect((seen[0].init?.headers as Record<string, string>).authorization).toBe('Bearer pp_sa_secret_test_key_12345');
    const sent = JSON.parse(String(seen[0].init?.body));
    expect(sent.surface).toBe('mcp-server');
    expect(sent.category).toBe('text');
    expect(sent.toolName).toBe('pinepaper_create_item');

    const reply = JSON.parse(res.content[0].text);
    expect(reply.success).toBe(true);
    expect(reply.reportId).toBe('rep_abc123');
  });

  it('bounds attached diagnostics when includeDiagnostics is true', async () => {
    process.env.PINEPAPER_API_KEY = 'pp_sa_diag_key';
    let sentBody: Record<string, any> = {};
    reportDeps.request = async (_url, init) => {
      sentBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: 'rep_diag' }), { status: 200 });
    };
    reportDeps.getController = () => ({
      connected: true,
      executeCode: async () => ({ success: true, result: { bigBlob: 'x'.repeat(20_000) } }),
    }) as never;

    const res = await handleToolCall('pinepaper_report_bug', {
      summary: 'Oversized diagnostic snapshot test',
      includeDiagnostics: true,
    }, {});
    expect(res.isError).toBeUndefined();
    expect(Buffer.byteLength(JSON.stringify(sentBody.diagnostics), 'utf8')).toBeLessThanOrEqual(8192);
    expect(sentBody.diagnostics.truncated).toBe(true);
  });

  it('never leaks API key in 401/403/429/5xx error messages', async () => {
    process.env.PINEPAPER_API_KEY = 'pp_sa_topsecret_do_not_leak';
    for (const status of [401, 403, 429, 502]) {
      reportDeps.request = async () => new Response(
        JSON.stringify({ error: `bad request with token pp_sa_topsecret_do_not_leak` }),
        { status },
      );
      const res = await handleToolCall('pinepaper_report_bug', { summary: 'Auth refusal sanitization check' }, {});
      expect(res.isError).toBe(true);
      const txt = res.content[0].text;
      expect(txt).not.toContain('pp_sa_topsecret_do_not_leak');
      expect(txt).toContain('[REDACTED]');
    }
  });
});
