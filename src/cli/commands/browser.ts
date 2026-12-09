/**
 * `pinepaper-mcp browser [status|verify]` — Inspect browser drivers,
 * local Chrome/Chromium installations, and verify live headless Studio launch.
 */

import { resolve as resolvePath } from 'node:path';
import {
  defaultBrowserDaemonPath,
  readBrowserDaemon,
  removeBrowserDaemon,
  writeBrowserDaemon,
} from '../../browser/browser-daemon.js';
import { readDesktopDiscovery } from '../../browser/local-studio.js';
import { PinePaperBrowserController, probeBrowserEnvironment } from '../../browser/puppeteer-controller.js';
import { env } from '../../utils/env.js';
import { numFlag, strFlag } from '../args.js';
import { emitJson, redactUrl } from '../output.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

const HELP = `PinePaper Browser Diagnostics

Inspect installed Puppeteer drivers and Chrome/Chromium binaries, verify live headless Studio launch,
or manage a persistent warm headless Chrome daemon across CLI runs.

USAGE:
  pinepaper-mcp browser [status|verify] [options]
  pinepaper-mcp browser daemon [start|stop|status] [options]

SUBACTIONS:
  status    Show Puppeteer driver, detected browsers, daemon status, and install commands (default)
  verify    Launch headless Chrome against Studio and probe VideoEncoder / WebGL2
  daemon    Manage a persistent warm headless browser daemon (start | stop | status)

OPTIONS:
  --studio-url <url>     Override Studio URL (default: PINEPAPER_STUDIO_URL or https://pinepaper.studio)
  --idle-timeout <sec>   Auto-stop daemon start after <sec> seconds (0 = stay until SIGINT/SIGTERM)
  --json                 Emit machine-readable JSON output
  -h, --help             Show help`;

const INSTALL_HINTS = {
  npx: 'npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp',
  npxDownloadBrowser: 'npx -y -p puppeteer -p @pinepaper.studio/mcp-server pinepaper-mcp',
  global: 'npm install -g @pinepaper.studio/mcp-server puppeteer-core',
  project: 'npm install puppeteer-core @pinepaper.studio/mcp-server',
  strictLayout: 'PINEPAPER_PUPPETEER_FROM=/path/to/your/project',
  customBrowser: 'PINEPAPER_CHROME_PATH=/path/to/chrome-or-chromium',
  codeOnly: 'PINEPAPER_EXECUTION_MODE=code',
};

export const browserCommand: CliCommand = {
  name: 'browser',
  category: 'Setup & Diagnostics',
  summary: 'Inspect Puppeteer / Chrome setup or verify live headless Studio launch',
  usage: 'pinepaper-mcp browser [status|verify|daemon] [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, browserCommand, {
      'studio-url': { type: 'string' },
      'idle-timeout': { type: 'number' },
    });
    if (parsed.kind !== 'ok') return parsed.code;

    const action = (parsed.parsed.positionals[0] || 'status').toLowerCase();
    if (action !== 'status' && action !== 'verify' && action !== 'daemon') {
      console.error(`pinepaper-mcp browser: unknown subaction "${action}". Use "status", "verify", or "daemon".`);
      return 2;
    }

    const explicitStudioUrl = strFlag(parsed.parsed.flags, 'studio-url') || env('PINEPAPER_STUDIO_URL')?.trim() || undefined;
    const studioDir = !explicitStudioUrl ? env('PINEPAPER_STUDIO_DIR')?.trim() || null : null;

    if (action === 'daemon') {
      const sub = (parsed.parsed.positionals[1] || 'status').toLowerCase();
      if (sub !== 'start' && sub !== 'stop' && sub !== 'status') {
        console.error(`pinepaper-mcp browser daemon: unknown action "${sub}". Use "start", "stop", or "status".`);
        return 2;
      }
      const daemonPath = defaultBrowserDaemonPath();
      if (sub === 'status') {
        const daemon = readBrowserDaemon(daemonPath);
        const payload = daemon
          ? {
            action: 'daemon',
            subaction: 'status',
            running: true,
            daemonPath,
            pid: daemon.pid,
            studioUrl: redactUrl(daemon.studioUrl),
            ...(daemon.studioDir ? { studioDir: daemon.studioDir } : {}),
            startedAt: daemon.startedAt,
            headless: daemon.headless,
          }
          : { action: 'daemon', subaction: 'status', running: false, daemonPath };
        if (parsed.json) {
          emitJson('browser', payload);
          return 0;
        }
        if (daemon) {
          console.log(`Warm browser daemon: RUNNING (pid ${daemon.pid}, started ${daemon.startedAt})`);
          console.log(`  Studio URL:   ${redactUrl(daemon.studioUrl)}`);
          if (daemon.studioDir) console.log(`  Studio dir:   ${daemon.studioDir}`);
          console.log(`  Discovery:    ${daemonPath}`);
        } else {
          console.log(`Warm browser daemon: STOPPED (${daemonPath})`);
        }
        return 0;
      }
      if (sub === 'stop') {
        const daemon = readBrowserDaemon(daemonPath);
        if (!daemon) {
          removeBrowserDaemon(daemonPath);
          if (parsed.json) emitJson('browser', { action: 'daemon', subaction: 'stop', stopped: false, alreadyStopped: true });
          else console.log('Warm browser daemon is not running.');
          return 0;
        }
        try {
          process.kill(daemon.pid, 'SIGTERM');
        } catch {
          // Process may have exited between read and signal
        }
        removeBrowserDaemon(daemonPath);
        if (parsed.json) emitJson('browser', { action: 'daemon', subaction: 'stop', stopped: true, pid: daemon.pid });
        else console.log(`Stopped warm browser daemon (pid ${daemon.pid}).`);
        return 0;
      }

      // sub === 'start': launch warm headless Chrome, pre-warm ExportEngine, write discovery file, wait until signal or idle-timeout (default 300s; 0 = never)
      const rawIdleRaw = env('PINEPAPER_WARM_IDLE_SECONDS');
      const rawIdleEnv = rawIdleRaw !== undefined && rawIdleRaw.trim() !== '' ? Number(rawIdleRaw) : NaN;
      const flagIdle = numFlag(parsed.parsed.flags, 'idle-timeout');
      const idleTimeoutSec = flagIdle !== undefined
        ? flagIdle
        : (Number.isFinite(rawIdleEnv) && rawIdleEnv >= 0 ? rawIdleEnv : 300);
      const controller = new PinePaperBrowserController({
        ...(explicitStudioUrl ? { studioUrl: explicitStudioUrl } : {}),
        headless: true,
        disableDaemonAttach: true,
      });
      const start = Date.now();
      await controller.connect();
      await controller.warmExportEngine();
      const wsEndpoint = controller.wsEndpoint;
      if (!wsEndpoint) {
        await controller.disconnect().catch(() => {});
        const msg = 'Browser connected, but exposed no DevTools WebSocket endpoint.';
        if (parsed.json) emitJson('browser', { action: 'daemon', subaction: 'start', ok: false, error: msg });
        else console.error(`pinepaper-mcp browser daemon start: ${msg}`);
        return 1;
      }
      const nowIso = new Date().toISOString();
      const record = {
        wsEndpoint,
        studioUrl: controller.studioUrl,
        ...(studioDir ? { studioDir: resolvePath(studioDir) } : {}),
        pid: process.pid,
        startedAt: nowIso,
        lastUsedAt: nowIso,
        ...(idleTimeoutSec > 0 && Number.isFinite(idleTimeoutSec) ? { idleTimeoutSec } : {}),
        headless: true,
      };
      writeBrowserDaemon(record, daemonPath);
      const readyMs = Date.now() - start;
      if (parsed.json) {
        emitJson('browser', {
          action: 'daemon',
          subaction: 'start',
          ok: true,
          pid: record.pid,
          readyMs,
          daemonPath,
          wsEndpoint,
          studioUrl: redactUrl(record.studioUrl),
          ...(record.studioDir ? { studioDir: record.studioDir } : {}),
        });
      } else {
        console.log(`Warm browser daemon ready (${readyMs} ms, pid ${record.pid})`);
        console.log(`  Studio URL:   ${redactUrl(record.studioUrl)}`);
        console.log(`  WebSocket:    ${wsEndpoint}`);
        console.log(`  Discovery:    ${daemonPath}`);
      }

      await new Promise<void>((resolveWait) => {
        let shuttingDown = false;
        let idleTimer: ReturnType<typeof setTimeout> | null = null;
        const cleanup = async () => {
          if (shuttingDown) return;
          shuttingDown = true;
          if (idleTimer) clearTimeout(idleTimer);
          process.off('SIGINT', onSignal);
          process.off('SIGTERM', onSignal);
          removeBrowserDaemon(daemonPath);
          await controller.disconnect().catch(() => {});
          resolveWait();
        };
        const onSignal = () => { void cleanup(); };
        process.on('SIGINT', onSignal);
        process.on('SIGTERM', onSignal);
        if (idleTimeoutSec > 0 && Number.isFinite(idleTimeoutSec)) {
          const idleMs = idleTimeoutSec * 1000;
          const scheduleIdleCheck = (delayMs: number) => {
            idleTimer = setTimeout(() => {
              const latest = readBrowserDaemon(daemonPath);
              const lastTs = Date.parse(latest?.lastUsedAt || latest?.startedAt || nowIso);
              const elapsed = Number.isFinite(lastTs) ? (Date.now() - lastTs) : idleMs;
              const remaining = idleMs - elapsed;
              if (remaining > 500) {
                scheduleIdleCheck(remaining);
                return;
              }
              void cleanup();
            }, delayMs);
            (idleTimer as { unref?: () => void }).unref?.();
          };
          scheduleIdleCheck(idleMs);
        }
      });
      return 0;
    }

    const desktop = !explicitStudioUrl ? readDesktopDiscovery() : null;
    const displayStudioUrl = explicitStudioUrl || (studioDir ? `dir://${studioDir}` : desktop?.url || 'https://pinepaper.studio');
    const probe = await probeBrowserEnvironment();

    if (action === 'status') {
      const daemon = readBrowserDaemon();
      const daemonStatus = daemon
        ? { running: true, pid: daemon.pid, studioUrl: redactUrl(daemon.studioUrl), startedAt: daemon.startedAt }
        : { running: false };
      if (parsed.json) {
        emitJson('browser', { action: 'status', studioUrl: redactUrl(displayStudioUrl), daemon: daemonStatus, probe, install: INSTALL_HINTS });
        return 0;
      }
      console.log('PinePaper Browser Environment\n');
      console.log(`Driver:            ${probe.driver ? `${probe.driver}${probe.version ? ` v${probe.version}` : ''} (${probe.source})` : 'none installed'}`);
      console.log(`Minimum version:   >= ${probe.minMajor} (${probe.driver ? (probe.meetsMinVersion ? 'OK' : 'TOO OLD') : 'N/A'})`);
      console.log(`Studio source:     ${redactUrl(displayStudioUrl)}`);
      console.log(`Warm daemon:       ${daemon ? `running (pid ${daemon.pid})` : 'stopped'}`);
      console.log(`PINEPAPER_CHROME_PATH:      ${probe.chromePathEnv ? `${probe.chromePathEnv} (${probe.chromePathExists ? 'exists' : 'MISSING'})` : 'unset'}`);
      console.log(`PINEPAPER_PUPPETEER_FROM:   ${probe.puppeteerFromEnv || 'unset'}`);
      console.log(`Detected browsers: ${probe.detectedBrowsers.length ? probe.detectedBrowsers.map((b) => `${b.name} (${b.path})`).join('\n                   ') : 'none in standard paths'}`);
      console.log('\nInstall / Setup Options:');
      console.log(`  npx (reuse Chrome):   ${INSTALL_HINTS.npx}`);
      console.log(`  npx (download Chrome):${INSTALL_HINTS.npxDownloadBrowser}`);
      console.log(`  Global install:       ${INSTALL_HINTS.global}`);
      console.log(`  pnpm/Yarn strict:     ${INSTALL_HINTS.strictLayout}`);
      console.log(`  Custom browser:       ${INSTALL_HINTS.customBrowser}`);
      console.log(`  Code-only (no Chrome): ${INSTALL_HINTS.codeOnly}`);
      return 0;
    }

    const controller = new PinePaperBrowserController({ ...(explicitStudioUrl ? { studioUrl: explicitStudioUrl } : {}), headless: true });
    const start = Date.now();
    try {
      await controller.connect();
      const activeStudioUrl = controller.studioUrl;
      const evalRes = await controller.executeCode(
        `(function() {
          var gl = false;
          try { var c = document.createElement('canvas'); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) {}
          return {
            ready: typeof app !== 'undefined' && typeof app.create === 'function',
            buildId: (typeof app !== 'undefined' && app.buildId) ? app.buildId : null,
            webCodecs: typeof VideoEncoder === 'function',
            webGL: gl
          };
        })();`,
        false,
        { bypassGovernor: true },
      );
      const elapsedMs = Date.now() - start;
      const details = (evalRes.result ?? {}) as { ready?: boolean; buildId?: string | null; webCodecs?: boolean; webGL?: boolean };
      const ok = evalRes.success && details.ready === true;

      if (parsed.json) {
        emitJson('browser', { action: 'verify', ok, studioUrl: redactUrl(activeStudioUrl), elapsedMs, probe, capabilities: details, error: evalRes.error });
        return ok ? 0 : 1;
      }
      if (!ok) {
        console.error(`Browser verification failed: ${evalRes.error || 'Studio app.create unavailable'}`);
        return 1;
      }
      console.log([
        `Browser verification succeeded (${elapsedMs} ms)`,
        `  Studio URL:   ${redactUrl(activeStudioUrl)}`,
        `  Studio Build: ${details.buildId || 'unknown'}`,
        `  WebCodecs:    ${details.webCodecs ? 'available (MP4/WebM export ready)' : 'unavailable (SVG/GIF/PNG work; MP4 needs WebCodecs)'}`,
        `  WebGL:        ${details.webGL ? 'available' : 'unavailable'}`,
      ].join('\n'));
      return 0;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (parsed.json) {
        emitJson('browser', { action: 'verify', ok: false, studioUrl: redactUrl(displayStudioUrl), probe, error: msg });
      } else {
        console.error(`Browser launch failed: ${msg}`);
      }
      return 1;
    } finally {
      await controller.disconnect().catch(() => {});
    }
  },
};
