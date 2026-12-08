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
 * - Discovery files pointing to a dead PID are treated as absent.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from '../utils/fs.js';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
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
}

const warnedDaemonFiles = new Set<string>();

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

/**
 * Read and validate the warm browser daemon's discovery file.
 * Returns null if missing, untrusted, malformed, non-loopback, or if its PID is dead.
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
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(readFileSync(discoveryPath, 'utf8')) as Record<string, unknown>;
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
  if (!isPidAlive(pid)) return null;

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
