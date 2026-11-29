/**
 * Authenticated cloud bug reporting (pinepaper_report_bug).
 *
 * Strictly authenticated: requires PINEPAPER_API_KEY (org service-account key
 * `pp_sa_...` or account API/OAuth token) and forwards to `${base}/v1/report`
 * with `Authorization: Bearer ...`. Unauthenticated sessions are refused cleanly
 * without making network requests.
 */
import type { CallToolResult } from '../../mcp/index.js';
import { errorResult, type HandlerOptions } from '../handlers.js';
import { ErrorCodes, ReportBugInputSchema } from '../../types/schemas.js';
import { SERVER_VERSION } from '../../version.js';
import { env } from '../../utils/env.js';
import { trustedFetch } from '../../utils/safe-fetch.js';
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

    const diagnostics = input.includeDiagnostics ? await gatherLiveDiagnostics(options) : undefined;
    const payload = {
      summary: input.summary,
      ...(input.category ? { category: input.category } : {}),
      ...(input.severity ? { severity: input.severity } : {}),
      ...(input.expected ? { expected: input.expected } : {}),
      ...(input.actual ? { actual: input.actual } : {}),
      ...(input.reproCode ? { reproCode: input.reproCode } : {}),
      ...(input.toolName ? { toolName: input.toolName } : {}),
      ...(diagnostics ? { diagnostics } : {}),
      surface: 'mcp-server',
      clientVersion: SERVER_VERSION,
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
      });
    } catch (err) {
      const msg = sanitizeSecrets(err instanceof Error ? err.message : String(err), key);
      return errorResult(ErrorCodes.EXECUTION_ERROR, `failed to submit bug report: ${msg}`);
    }
  },
};
