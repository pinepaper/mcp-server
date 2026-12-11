/**
 * Loopback discovery & lifecycle helpers for a persistent warm Chrome daemon
 * (`pinepaper-mcp browser daemon start|stop|status`).
 *
 * Security model matches `local-studio.ts`:
 * - Only loopback WebSocket endpoints (`ws://127.0.0.1:<port>/devtools/browser/...`
 *   or `ws://[::1]:<port>/devtools/browser/...`) without embedded credentials are
 *   ever accepted.
 * - Discovery files on POSIX must belong to the current UID and not be
 *   world-writable (`mode & 0o002 === 0`).
 * - Discovery files pointing to a dead PID, or to a browser that has closed, are treated as absent, and removed.
 *
 * However a warm browser was started, it stops itself once no client has been attached to it for its idle timeout
 * (`idleTimeoutSec`): the browser carries an idle watchdog page (puppeteer-controller.ts, daemonIdleWatchdog).
 */

import { existsSync, mkdirSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from '../utils/fs.js';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { env } from '../utils/env.js';

export interface BrowserDaemonDiscovery {
  wsEndpoint: string;
  studioUrl: string;
  studioDir?: string;
  pid: number;
  startedAt: string;
  lastUsedAt?: string;
  idleTimeoutSec?: number;
  headless: boolean;
  /**
   * Set when the browser is its own daemon (`render --warm`: `pid` is the browser's): its throwaway profile. The browser
   * holds `SingletonLock` there while it runs, and the profile is removed with the record once the browser has closed.
   */
  profileDir?: string;
}

/** A throwaway profile folder puppeteer made (`<tmp>/puppeteer_dev_chrome_profile-*`). No other folder is ever removed. */
export function isPuppeteerTempProfile(dir: string): boolean {
  const abs = resolve(dir);
  return basename(abs).startsWith('puppeteer_dev_chrome_profile-') && dirname(abs) === resolve(tmpdir());
}

/**
 * Whether the browser that is its own daemon still runs as `pid`. Chromium holds `SingletonLock` -> `<host>-<pid>` in its
 * profile while it runs and removes it when it closes, so a browser that closed itself when idle is seen as gone even
 * after its process id has been given to another program. Windows has no such link: the process id alone decides.
 */
function browserStillRuns(profileDir: string, pid: number): boolean {
  if (process.platform === 'win32') return true;
  try {
    return readlinkSync(join(profileDir, 'SingletonLock')).endsWith(`-${pid}`);
  } catch {
    return false;
  }
}

const warnedDaemonFiles = new Set<string>();

/** How long a warm browser stays up with no client attached when PINEPAPER_WARM_IDLE_SECONDS is not set. */
export const DEFAULT_WARM_IDLE_SECONDS = 300;

/**
 * PINEPAPER_WARM_IDLE_SECONDS: seconds a warm browser stays up with no client attached (0 = until it is stopped).
 * Unset, empty or not a number: DEFAULT_WARM_IDLE_SECONDS.
 */
export function warmIdleTimeoutSec(): number {
  const raw = env('PINEPAPER_WARM_IDLE_SECONDS')?.trim();
  if (!raw) return DEFAULT_WARM_IDLE_SECONDS;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_WARM_IDLE_SECONDS;
}

/** Path where `browser daemon` writes its active loopback discovery metadata. */
export function defaultBrowserDaemonPath(): string {
  const override = env('PINEPAPER_BROWSER_DAEMON_FILE')?.trim();
  if (override) return resolve(override);
  return join(homedir(), '.pinepaper', 'browser-daemon.json');
}

/** Validate a DevTools WebSocket URL, accepting only local loopback endpoints. */
export function parseLoopbackWsUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'ws:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== '[::1]') return null;
    const port = Number(parsed.port);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
    if (!parsed.pathname.startsWith('/devtools/browser/')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function daemonFileProblem(discoveryPath: string): string | null {
  if (process.platform === 'win32') return null;
  let st: ReturnType<typeof statSync>;
  try {
    st = statSync(discoveryPath);
  } catch {
    return null;
  }
  const uid = typeof process.getuid === 'function' ? process.getuid() : undefined;
  if (uid !== undefined && st.uid !== uid) return 'it belongs to another user';
  if ((st.mode & 0o002) !== 0) return 'every user can write to it';
  return null;
}

/** Remove a discovery file only while it still holds `text`: a daemon that wrote its record since keeps it. */
function removeIfUnchanged(discoveryPath: string, text: string): void {
  try {
    if (readFileSync(discoveryPath, 'utf8') === text) rmSync(discoveryPath, { force: true });
  } catch {
    // Already gone, or unreadable: nothing to remove.
  }
}

/**
 * Read and validate the warm browser daemon's discovery file.
 * Returns null if missing, untrusted, malformed, non-loopback, or if its PID is dead or its browser has closed. Such a
 * file is removed, with the browser's throwaway profile: a warm browser that stopped itself when idle has no process
 * left to remove them.
 */
export function readBrowserDaemon(discoveryPath = defaultBrowserDaemonPath()): BrowserDaemonDiscovery | null {
  if (!existsSync(discoveryPath)) return null;
  const untrusted = daemonFileProblem(discoveryPath);
  if (untrusted) {
    if (!warnedDaemonFiles.has(discoveryPath)) {
      warnedDaemonFiles.add(discoveryPath);
      console.error(`[PinePaper] Ignoring ${discoveryPath} as a browser daemon file: ${untrusted}.`);
    }
    return null;
  }
  let text: string;
  let parsed: Record<string, unknown>;
  try {
    text = readFileSync(discoveryPath, 'utf8');
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const wsEndpoint = typeof parsed.wsEndpoint === 'string' ? parseLoopbackWsUrl(parsed.wsEndpoint) : null;
  const studioUrl = typeof parsed.studioUrl === 'string' ? parsed.studioUrl.trim() : '';
  const pid = typeof parsed.pid === 'number' && Number.isInteger(parsed.pid) && parsed.pid > 0 ? parsed.pid : 0;
  if (!wsEndpoint || !studioUrl || !pid) return null;
  try {
    const u = new URL(studioUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  const profileDir = typeof parsed.profileDir === 'string' && parsed.profileDir.trim() ? parsed.profileDir.trim() : undefined;
  if (!isPidAlive(pid) || (profileDir && !browserStillRuns(profileDir, pid))) {
    removeIfUnchanged(discoveryPath, text);
    if (profileDir && isPuppeteerTempProfile(profileDir)) {
      try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* left for the OS to clear */ }
    }
    return null;
  }

  const lastUsedAt = typeof parsed.lastUsedAt === 'string' && parsed.lastUsedAt.trim() ? parsed.lastUsedAt.trim() : undefined;
  const rawIdle = typeof parsed.idleTimeoutSec === 'number' && Number.isFinite(parsed.idleTimeoutSec) && parsed.idleTimeoutSec >= 0 ? parsed.idleTimeoutSec : undefined;

  return {
    wsEndpoint,
    studioUrl,
    ...(typeof parsed.studioDir === 'string' && parsed.studioDir.trim() ? { studioDir: parsed.studioDir.trim() } : {}),
    pid,
    startedAt: typeof parsed.startedAt === 'string' && parsed.startedAt.trim() ? parsed.startedAt.trim() : new Date(0).toISOString(),
    ...(lastUsedAt ? { lastUsedAt } : {}),
    ...(rawIdle !== undefined ? { idleTimeoutSec: rawIdle } : {}),
    headless: typeof parsed.headless === 'boolean' ? parsed.headless : true,
    ...(profileDir ? { profileDir } : {}),
  };
}

/** Atomically write the browser daemon discovery file with owner-only permissions (0600). */
export function writeBrowserDaemon(record: BrowserDaemonDiscovery, discoveryPath = defaultBrowserDaemonPath()): void {
  const ws = parseLoopbackWsUrl(record.wsEndpoint);
  if (!ws) throw new Error('Refusing to write non-loopback browser daemon wsEndpoint.');
  mkdirSync(dirname(discoveryPath), { recursive: true });
  writeFileSync(
    discoveryPath,
    JSON.stringify({ ...record, wsEndpoint: ws }, null, 2) + '\n',
    { encoding: 'utf8', mode: 0o600 },
  );
}

/** Update `lastUsedAt` on an active daemon discovery file cleanly. */
export function touchBrowserDaemon(discoveryPath = defaultBrowserDaemonPath()): BrowserDaemonDiscovery | null {
  const current = readBrowserDaemon(discoveryPath);
  if (!current) return null;
  const updated: BrowserDaemonDiscovery = { ...current, lastUsedAt: new Date().toISOString() };
  try {
    writeBrowserDaemon(updated, discoveryPath);
  } catch {
    return current;
  }
  return updated;
}

/** Remove the browser daemon discovery file if present. */
export function removeBrowserDaemon(discoveryPath = defaultBrowserDaemonPath()): void {
  try {
    rmSync(discoveryPath, { force: true });
  } catch {
    // Ignore cleanup errors
  }
}

/** Remove the discovery file only while it names `pid`: a daemon started since keeps its own record. */
export function removeBrowserDaemonOf(pid: number, discoveryPath = defaultBrowserDaemonPath()): void {
  try {
    const text = readFileSync(discoveryPath, 'utf8');
    if ((JSON.parse(text) as { pid?: unknown } | null)?.pid === pid) removeIfUnchanged(discoveryPath, text);
  } catch {
    // Gone, or not a record: nothing of ours to remove.
  }
}
