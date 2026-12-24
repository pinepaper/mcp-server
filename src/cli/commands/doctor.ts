/**
 * `pinepaper-mcp doctor` — Diagnose Node runtime, browser driver, Chrome binary,
 * Studio connectivity, export folder, and optional FFmpeg add-on.
 */

import { accessSync, constants, existsSync } from '../../utils/fs.js';
import { dirname, join, resolve } from 'node:path';
import { isOfflineMode, probeDesktopHealth, readDesktopDiscovery } from '../../browser/local-studio.js';
import { browserHowTo, PinePaperBrowserController, probeBrowserEnvironment, type BrowserDriverProbe } from '../../browser/puppeteer-controller.js';
import { hasFfmpeg, hasFfmpegAddon } from '../../tools/export-file-receipt.js';
import { FFMPEG_HOW_TO } from '../../utils/capabilities.js';
import { env } from '../../utils/env.js';
import { getExportDir } from '../../utils/export-dir.js';
import { trustedFetch } from '../../utils/safe-fetch.js';
import { boolFlag, strFlag } from '../args.js';
import { emitJson, formatCheckLine, redactUrl, type CheckStatus } from '../output.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

export interface DoctorCheck {
  id: string;
  status: CheckStatus;
  label: string;
  detail: string;
  fix?: string;
}

const HELP = `PinePaper Doctor

Diagnose your local environment for PinePaper CLI & MCP usage without modifying files.

USAGE:
  pinepaper-mcp doctor [options]

OPTIONS:
  --offline             Skip network probe against Studio /build.json
  --launch              Also test-launch Chrome and verify live Studio readiness
  --studio-url <url>    Override Studio URL (default: PINEPAPER_STUDIO_URL or https://pinepaper.studio)
  --json                Emit machine-readable JSON output
  -h, --help            Show help`;

function checkNodeRuntime(): DoctorCheck {
  const [maj, min] = process.versions.node.split('.').map(Number);
  const ok = maj > 22 || (maj === 22 && min >= 13);
  return {
    id: 'node',
    status: ok ? 'PASS' : 'FAIL',
    label: 'Node.js runtime',
    detail: ok ? `${process.version} (>= 22.13.0)` : `${process.version} is below the required >= 22.13.0`,
    ...(ok ? {} : { fix: 'Install Node.js 22.13 or newer (e.g. `nvm install 22`).' }),
  };
}

function checkExportFolder(): DoctorCheck {
  const dir = resolve(getExportDir());
  try {
    const target = existsSync(dir) ? dir : dirname(dir);
    accessSync(target, constants.W_OK);
    return {
      id: 'exportDir',
      status: 'PASS',
      label: 'Export folder',
      detail: `${dir} (writable)`,
    };
  } catch (e) {
    return {
      id: 'exportDir',
      status: 'FAIL',
      label: 'Export folder',
      detail: `${dir} is not writable (${e instanceof Error ? e.message : String(e)})`,
      fix: 'Set PINEPAPER_EXPORT_DIR to a writable folder.',
    };
  }
}

/** The driver, then the browser it will start. Nothing here is a pass unless a film could be made with it. */
export function browserChecks(probe: BrowserDriverProbe, platform: NodeJS.Platform = process.platform): [DoctorCheck, DoctorCheck] {
  const driver = { id: 'driver', label: 'Browser driver' };
  const browser = { id: 'browser', label: 'Browser binary' };

  const driverCheck: DoctorCheck = !probe.driver
    ? {
      ...driver,
      status: 'WARN',
      detail: 'Neither `puppeteer-core` nor `puppeteer` is visible to this run, so it cannot make films (code mode still works).',
      fix: 'Run it as `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor` (reuses the browser you have), or `npm i -g @pinepaper.studio/mcp-server puppeteer-core`.',
    }
    : !probe.meetsMinVersion
      ? {
        ...driver,
        status: 'FAIL',
        detail: `${probe.driver} v${probe.version} is older than required >= v${probe.minMajor}.`,
        fix: `Upgrade with \`npm i ${probe.driver}@latest\`.`,
      }
      : { ...driver, status: 'PASS', detail: `${probe.driver}${probe.version ? ` v${probe.version}` : ''} (${probe.source})` };

  const found = probe.detectedBrowsers[0];
  let browserCheck: DoctorCheck;
  if (probe.chromePathEnv) {
    browserCheck = probe.chromePathExists
      ? { ...browser, status: 'PASS', detail: `PINEPAPER_CHROME_PATH=${probe.chromePathEnv}` }
      : {
        ...browser,
        status: 'FAIL',
        detail: `PINEPAPER_CHROME_PATH does not exist: ${probe.chromePathEnv}`,
        fix: 'Point PINEPAPER_CHROME_PATH to a valid Chromium/Chrome executable or unset it.',
      };
  } else if (probe.driver === 'puppeteer' && probe.managedBrowserPath) {
    browserCheck = { ...browser, status: 'PASS', detail: `puppeteer's own browser at ${probe.managedBrowserPath}` };
  } else if (found && probe.driver !== 'puppeteer') {
    browserCheck = { ...browser, status: 'PASS', detail: `${found.name} at ${found.path}` };
  } else {
    browserCheck = {
      ...browser,
      status: 'FAIL',
      detail: probe.driver === 'puppeteer'
        ? "puppeteer is installed, but the browser it downloads is not on this machine."
        : 'No Chrome, Chromium, Edge or Brave was found.',
      fix: browserHowTo(platform),
    };
  }
  return [driverCheck, browserCheck];
}

async function checkStudioConnectivity(studioUrlRaw: string): Promise<DoctorCheck> {
  // Fetched as given, printed without credentials (a thrown message may quote the URL too).
  const studioUrl = redactUrl(studioUrlRaw);
  const buildUrl = studioUrlRaw.replace(/\/$/, '') + '/build.json';
  const start = Date.now();
  try {
    const res = await trustedFetch(buildUrl, { signal: AbortSignal.timeout(5000) });
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return {
        id: 'studio',
        status: 'WARN',
        label: 'PinePaper Studio',
        detail: `${studioUrl} answered HTTP ${res.status} (${latencyMs} ms)`,
        fix: 'Check network/proxy (PINEPAPER_PROXY) or try --offline / PINEPAPER_EXECUTION_MODE=code.',
      };
    }
    const info = (await res.json().catch(() => ({}))) as { buildId?: string };
    return {
      id: 'studio',
      status: 'PASS',
      label: 'PinePaper Studio',
      detail: `${studioUrl} reachable in ${latencyMs} ms${info.buildId ? ` (build ${info.buildId})` : ''}`,
    };
  } catch (e) {
    return {
      id: 'studio',
      status: 'WARN',
      label: 'PinePaper Studio',
      detail: `Could not reach ${redactUrl(buildUrl)}: ${redactUrl(e instanceof Error ? e.message : String(e))}`,
      fix: 'Check internet access or proxy, or run in code mode (PINEPAPER_EXECUTION_MODE=code).',
    };
  }
}

export const doctorCommand: CliCommand = {
  name: 'doctor',
  category: 'Setup & Diagnostics',
  summary: 'Check Node.js, Puppeteer, Chrome/Chromium, Studio reachability, and export dir',
  usage: 'pinepaper-mcp doctor [--offline] [--launch] [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, doctorCommand, {
      offline: { type: 'boolean' },
      launch: { type: 'boolean' },
      'studio-url': { type: 'string' },
    });
    if (parsed.kind !== 'ok') return parsed.code;

    const offline = boolFlag(parsed.parsed.flags, 'offline') === true;
    const launch = boolFlag(parsed.parsed.flags, 'launch') === true;
    const explicitStudioUrl = strFlag(parsed.parsed.flags, 'studio-url') || env('PINEPAPER_STUDIO_URL')?.trim() || undefined;
    const studioDir = !explicitStudioUrl ? env('PINEPAPER_STUDIO_DIR')?.trim() || undefined : undefined;
    const desktop = !explicitStudioUrl && !studioDir ? readDesktopDiscovery() : null;
    const studioUrlRaw = explicitStudioUrl || desktop?.url || 'https://pinepaper.studio';
    // The URL is only ever printed without credentials (user:token@host); studioUrlRaw is what is fetched.
    const studioUrl = redactUrl(studioDir ? `dir://${studioDir}` : studioUrlRaw);

    const probe = await probeBrowserEnvironment();
    const checks: DoctorCheck[] = [checkNodeRuntime()];

    checks.push(...browserChecks(probe));

    if (offline) {
      checks.push({
        id: 'studio',
        status: desktop ? 'PASS' : studioDir ? (existsSync(join(studioDir, 'editor.html')) || existsSync(join(studioDir, 'index.html')) ? 'PASS' : 'WARN') : 'INFO',
        label: 'PinePaper Studio',
        detail: desktop
          ? `Local PinePaper Desktop detected (${studioUrl}${desktop.version ? ` v${desktop.version}` : ''})`
          : studioDir
            ? `Local Studio dir (${studioDir})`
            : `Skipped offline check (${studioUrl})`,
      });
    } else if (studioDir) {
      const hasEntry = existsSync(join(studioDir, 'editor.html')) || existsSync(join(studioDir, 'index.html'));
      checks.push({
        id: 'studio',
        status: hasEntry ? 'PASS' : 'FAIL',
        label: 'PinePaper Studio',
        detail: hasEntry ? `Local PINEPAPER_STUDIO_DIR ready (${studioDir})` : `PINEPAPER_STUDIO_DIR missing editor.html/index.html: ${studioDir}`,
        ...(hasEntry ? {} : { fix: 'Point PINEPAPER_STUDIO_DIR to a built Studio folder.' }),
      });
    } else if (desktop && !explicitStudioUrl) {
      const healthy = await probeDesktopHealth(desktop);
      checks.push({
        id: 'studio',
        status: healthy ? 'PASS' : 'WARN',
        label: 'PinePaper Studio',
        detail: healthy
          ? `Local PinePaper Desktop loopback ready (${desktop.url}${desktop.version ? ` v${desktop.version}` : ''})`
          : `Desktop discovery file present (${desktop.url}) but /__pp_health did not respond`,
        ...(healthy ? {} : { fix: 'Restart PinePaper Desktop or unset PINEPAPER_OFFLINE.' }),
      });
    } else if (isOfflineMode()) {
      checks.push({
        id: 'studio',
        status: 'WARN',
        label: 'PinePaper Studio',
        detail: 'PINEPAPER_OFFLINE=1 is set and no running PinePaper Desktop or PINEPAPER_STUDIO_DIR was found.',
        fix: 'Start PinePaper Desktop (for offline local Studio) or set PINEPAPER_STUDIO_DIR.',
      });
    } else {
      checks.push(await checkStudioConnectivity(studioUrlRaw));
    }

    checks.push(checkExportFolder());

    const ffmpeg = await hasFfmpegAddon();
    checks.push({
      id: 'ffmpeg',
      status: ffmpeg && (await hasFfmpeg()) ? 'PASS' : 'INFO',
      label: 'FFmpeg',
      detail: ffmpeg
        ? ((await hasFfmpeg())
          ? 'Allowed, and ffmpeg was found on PATH (your own copy; PinePaper provides none)'
          : 'Allowed, but no ffmpeg on PATH: install FFmpeg yourself (ffmpeg.org or your package manager)')
        : `Off. ${FFMPEG_HOW_TO}.`,
    });

    if (launch) {
      const controller = new PinePaperBrowserController({ ...(explicitStudioUrl ? { studioUrl: explicitStudioUrl } : {}), headless: true });
      const start = Date.now();
      try {
        await controller.connect();
        const probeRes = await controller.executeCode(
          `(function() { return { buildId: app && app.buildId ? app.buildId : null, webCodecs: typeof VideoEncoder === 'function' }; })();`,
          false,
          { bypassGovernor: true },
        );
        const ms = Date.now() - start;
        const val = (probeRes.result ?? {}) as { buildId?: string | null; webCodecs?: boolean };
        checks.push({
          id: 'launch',
          status: probeRes.success ? 'PASS' : 'FAIL',
          label: 'Live launch',
          detail: probeRes.success
            ? `Chrome connected to Studio in ${ms} ms (webCodecs=${val.webCodecs === true}${val.buildId ? `, build=${val.buildId}` : ''})`
            : `Studio probe failed: ${probeRes.error || 'unknown error'}`,
        });
      } catch (e) {
        checks.push({
          id: 'launch',
          status: 'FAIL',
          label: 'Live launch',
          detail: e instanceof Error ? e.message : String(e),
          fix: 'Fix the browser and driver checks above first. If both pass, the reason is in this line.',
        });
      } finally {
        await controller.disconnect().catch(() => {});
      }
    }

    const ok = !checks.some((c) => c.status === 'FAIL');
    if (parsed.json) {
      emitJson('doctor', { ok, studioUrl, checks });
      return ok ? 0 : 1;
    }

    console.log(`PinePaper Doctor (${studioUrl})\n`);
    for (const c of checks) {
      console.log(formatCheckLine(c.status, c.label, c.detail, c.fix));
    }
    console.log('');
    const noDriver = checks.some((c) => c.id === 'driver' && c.status === 'WARN');
    console.log(!ok
      ? 'Not ready: fix the [FAIL] lines above, then run this again.'
      : noDriver
        ? 'Not ready to make films in this run: see the browser driver line.'
        : 'Environment is healthy.');
    return ok ? 0 : 1;
  },
};
