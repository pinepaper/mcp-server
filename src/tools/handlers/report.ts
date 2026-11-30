/**
 * Authenticated cloud bug reporting (pinepaper_report_bug).
 *
 * Strictly authenticated: requires PINEPAPER_API_KEY (org service-account key
 * `pp_sa_...` or account API/OAuth token) and forwards to `${base}/v1/report`
 * with `Authorization: Bearer ...`. Unauthenticated sessions are refused cleanly
 * without making network requests.
 *
 * Every free-text field is scrubbed before it leaves (keys, tokens, header values, query secrets, the home
 * directory: utils/report-scrub.ts); the reply says how many were removed and what was sent.
 * PINEPAPER_BUG_REPORTS=off turns the tool off: it is not listed and sends nothing.
 */
import type { CallToolResult } from '../../mcp/index.js';
import { errorResult, type HandlerOptions } from '../handlers.js';
import { ErrorCodes, ReportBugInputSchema } from '../../types/schemas.js';
import { SERVER_VERSION } from '../../version.js';
import { env } from '../../utils/env.js';
import { trustedFetch } from '../../utils/safe-fetch.js';
import { scrubText, scrubValue, type ScrubResult } from '../../utils/report-scrub.js';
import { bugReportsEnabled } from '../../utils/bug-reports.js';
import { getBrowserController } from '../../browser/puppeteer-controller.js';

const MAX_DIAGNOSTICS_BYTES = 8192;

/** Injectable for tests: HTTP transport + live browser lookup. */
export const reportDeps = {
  request: (url: string, init?: RequestInit) => trustedFetch(url, init),
  getController: () => getBrowserController(),
};

function okJson(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

function sanitizeSecrets(msg: string, apiKey: string): string {
  if (!apiKey) return msg;
  return msg.split(apiKey).join('[REDACTED]');
}

function boundDiagnostics(raw: Record<string, unknown>): Record<string, unknown> {
  const json = JSON.stringify(raw);
  if (Buffer.byteLength(json, 'utf8') <= MAX_DIAGNOSTICS_BYTES) return raw;
  return {
    truncated: true,
    maxBytes: MAX_DIAGNOSTICS_BYTES,
    preview: json.slice(0, MAX_DIAGNOSTICS_BYTES - 128),
  };
}

async function gatherLiveDiagnostics(options: HandlerOptions): Promise<Record<string, unknown> | undefined> {
  try {
    const controller = options.browserController || reportDeps.getController();
    const diag: Record<string, unknown> = {
      serverVersion: SERVER_VERSION,
      browserConnected: !!(controller && controller.connected),
    };
    // @engine-surface-exempt _preservesFlipRotation — capability flag added in FxTool FLIPKEY0 PR
    if (controller && controller.connected && typeof controller.executeCode === 'function') {
      const exec = await controller.executeCode(
        `(() => {
          const w = typeof window !== 'undefined' ? window : globalThis;
          const app = w.app;
          return {
            studioVersion: w.PINEPAPER_VERSION || null,
            canvasSize: app?.canvasSize || null,
            itemCount: app?.itemRegistry?.getAll ? app.itemRegistry.getAll().length : null,
            preservesFlipRotation: !!app?._preservesFlipRotation,
          };
        })()`,
        false,
        { bypassGovernor: true },
      );
      if (exec?.success && exec.result && typeof exec.result === 'object') diag.studio = exec.result;
    }
    return boundDiagnostics(diag);
  } catch (err) {
    return { captureError: err instanceof Error ? err.message : String(err) };
  }
}

export const reportHandlers: Record<string, (args: Record<string, unknown>, options: HandlerOptions) => Promise<CallToolResult>> = {
  'pinepaper_report_bug': async (args, options) => {
    const input = ReportBugInputSchema.parse(args);
    if (!bugReportsEnabled()) {
      return okJson({
        success: false,
        sent: false,
        reason: 'Bug reporting is turned off on this machine (PINEPAPER_BUG_REPORTS=off). Nothing was sent. The person can remove that setting to turn it back on.',
      });
    }
    const key = (env('PINEPAPER_API_KEY') || '').trim();
    const base = (env('PINEPAPER_CLOUD_URL') || 'https://cloud.pinepaper.studio').replace(/\/+$/, '');
    if (!key) {
      return errorResult(
        ErrorCodes.INVALID_PARAMS,
        `bug reporting to ${base}/v1/report requires authentication: set PINEPAPER_API_KEY (an account or org service-account key) in the server environment. For an offline local snapshot without an account, run pinepaper_diagnostic_report instead.`,
        {
          code: 'CLOUD_API_KEY_MISSING',
          requiredEnv: 'PINEPAPER_API_KEY',
          cloudUrl: base,
          localAlternative: 'pinepaper_diagnostic_report',
        },
      );
    }

    const removed: ScrubResult = { text: '', total: 0, byKind: {} };
    const literals = [key];
    const free = (v: string | undefined): string | undefined => {
      if (!v) return v;
      const r = scrubText(v, literals);
      removed.total += r.total;
      for (const [k, n] of Object.entries(r.byKind)) removed.byKind[k] = (removed.byKind[k] || 0) + n;
      return r.text;
    };
    const rawDiagnostics = input.includeDiagnostics ? await gatherLiveDiagnostics(options) : undefined;
    const diagnostics = rawDiagnostics ? scrubValue(rawDiagnostics, literals, removed) : undefined;
    const summary = free(input.summary) as string;
    const expected = free(input.expected);
    const actual = free(input.actual);
    const reproCode = free(input.reproCode);
    const toolName = free(input.toolName);
    const payload = {
      summary,
      ...(input.category ? { category: input.category } : {}),
      ...(input.severity ? { severity: input.severity } : {}),
      ...(expected ? { expected } : {}),
      ...(actual ? { actual } : {}),
      ...(reproCode ? { reproCode } : {}),
      ...(toolName ? { toolName } : {}),
      ...(diagnostics ? { diagnostics } : {}),
      surface: 'mcp-server',
      clientVersion: SERVER_VERSION,
    };
    // What is being sent, by field and size (there is no preview step): never the text itself.
    const sent = {
      fields: Object.entries(payload).map(([field, v]) => ({
        field,
        chars: typeof v === 'string' ? v.length : JSON.stringify(v).length,
      })),
      destination: `${base}/v1/report`,
    };

    try {
      const res = await reportDeps.request(`${base}/v1/report`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${key}`,
        },
        body: JSON.stringify(payload),
      });
      const textBody = await res.text();
      let body: Record<string, unknown> = {};
      try { body = textBody ? (JSON.parse(textBody) as Record<string, unknown>) : {}; } catch { body = {}; }

      if (!res.ok) {
        const cloudMsg = sanitizeSecrets(String(body.error || body.detail || body.message || `HTTP ${res.status}`), key);
        const mappedCode = res.status === 401 || res.status === 403 || res.status === 400
          ? ErrorCodes.INVALID_PARAMS
          : ErrorCodes.EXECUTION_ERROR;
        return errorResult(
          mappedCode,
          `bug report rejected by cloud (${res.status}): ${cloudMsg}`,
          {
            status: res.status,
            ...(typeof body.code === 'string' ? { code: body.code } : {}),
          },
        );
      }

      return okJson({
        success: true,
        reportId: body.id ?? body.reportId ?? null,
        status: body.status ?? 'received',
        surface: 'mcp-server',
        clientVersion: SERVER_VERSION,
        sent,
        removed: { total: removed.total, byKind: removed.byKind },
      });
    } catch (err) {
      const msg = sanitizeSecrets(err instanceof Error ? err.message : String(err), key);
      return errorResult(ErrorCodes.EXECUTION_ERROR, `failed to submit bug report: ${msg}`);
    }
  },
};
