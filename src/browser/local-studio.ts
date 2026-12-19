/**
 * Local PinePaper Studio discovery & dev static server.
 *
 * Supports true offline execution without publishing the proprietary Studio
 * runtime on npm:
 *  1. PinePaper Desktop (signed native app) writes an authenticated loopback
 *     discovery file (~/.pinepaper/desktop-studio.json) pointing to its embedded
 *     read-only 127.0.0.1 asset server + bearer/cookie token.
 *  2. Developer builds via PINEPAPER_STUDIO_DIR start an ephemeral read-only
 *     127.0.0.1 HTTP server over a local built directory.
 *  3. Strict offline mode (PINEPAPER_OFFLINE=1) refuses hosted fallback when no
 *     local Studio source is reachable.
 */

import { existsSync, readFileSync, realpathSync, statSync } from '../utils/fs.js';
import { homedir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { env } from '../utils/env.js';
import { createLoopbackHttpServer, loopbackHealthFetch } from '../utils/safe-fetch.js';

export interface DesktopDiscovery {
  url: string;
  token: string;
  pid?: number;
  version?: string;
  startedAt?: string | number;
}

export interface LocalStudioServer {
  url: string;
  dir: string;
  close: () => Promise<void>;
}

export type ResolvedStudioSource =
  | { source: 'explicit'; url: string }
  | { source: 'studio-dir'; url: string; dir: string; close: () => Promise<void> }
  | { source: 'desktop-app'; url: string; token: string; version?: string; pid?: number }
  | { source: 'hosted'; url: string };

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jsonld': 'application/ld+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ico': 'image/x-icon',
};

function isTruthyFlag(val: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on'].includes((val || '').trim().toLowerCase());
}

/** Whether PINEPAPER_OFFLINE=1 (or true/yes/on) forbids falling back to hosted pinepaper.studio. */
export function isOfflineMode(): boolean {
  return isTruthyFlag(env('PINEPAPER_OFFLINE'));
}

/** Path where PinePaper Desktop writes its active loopback discovery metadata. */
export function defaultDesktopDiscoveryPath(): string {
  const override = env('PINEPAPER_DESKTOP_DISCOVERY')?.trim();
  if (override) return resolve(override);
  return join(homedir(), '.pinepaper', 'desktop-studio.json');
}

/**
 * Whether a process with this id is running as the user who runs the server. PinePaper Desktop runs as that user, so a process
 * that exists but may not be signalled (EPERM) belongs to someone else and is not it.
 */
function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const warnedDiscoveryFiles = new Set<string>();

/**
 * Why a discovery file is not trusted, or null. The file names an address the server will send a token to and open a page from,
 * so it must be the user's own and not writable by every user. Only the "other" write bit is refused: a group-writable file is
 * what a private-group umask (002) makes of any file the user writes, and is not a finding.
 */
function discoveryFileProblem(discoveryPath: string): string | null {
  if (process.platform === 'win32') return null;
  let st: ReturnType<typeof statSync>;
  try { st = statSync(discoveryPath); } catch { return null; }
  const uid = typeof process.getuid === 'function' ? process.getuid() : undefined;
  if (uid !== undefined && st.uid !== uid) return 'it belongs to another user';
  if ((st.mode & 0o002) !== 0) return 'every user can write to it';
  return null;
}

function parseLoopbackUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== '[::1]') return null;
    const port = Number(parsed.port);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Read and validate the desktop app's loopback discovery file if present and live.
 * Returns null if missing, malformed, non-loopback, or owned by a dead PID.
 */
export function readDesktopDiscovery(discoveryPath = defaultDesktopDiscoveryPath()): DesktopDiscovery | null {
  if (!existsSync(discoveryPath)) return null;
  const untrusted = discoveryFileProblem(discoveryPath);
  if (untrusted) {
    if (!warnedDiscoveryFiles.has(discoveryPath)) {
      warnedDiscoveryFiles.add(discoveryPath);
      console.error(`[PinePaper] Ignoring ${discoveryPath} as a PinePaper Desktop discovery file: ${untrusted}.`);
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

  const url = typeof parsed.url === 'string' ? parseLoopbackUrl(parsed.url.trim()) : null;
  const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
  if (!url || token.length < 16) return null;

  const pid = typeof parsed.pid === 'number' && Number.isInteger(parsed.pid) && parsed.pid > 0 ? parsed.pid : undefined;
  if (pid !== undefined && !isPidAlive(pid)) {
    return null;
  }

  return {
    url,
    token,
    ...(pid !== undefined ? { pid } : {}),
    ...(typeof parsed.version === 'string' && parsed.version.trim() ? { version: parsed.version.trim() } : {}),
    ...(typeof parsed.startedAt === 'string' || typeof parsed.startedAt === 'number' ? { startedAt: parsed.startedAt } : {}),
  };
}

/** Verify the discovered PinePaper Desktop loopback server is healthy and accepts our token. */
export async function probeDesktopHealth(discovery: DesktopDiscovery, timeoutMs = 1000): Promise<boolean> {
  const res = await loopbackHealthFetch(
    `${discovery.url}/__pp_health`,
    { 'X-PinePaper-Token': discovery.token },
    timeoutMs,
  );
  if (!res || res.status !== 200) return false;
  try {
    const body = JSON.parse(res.body) as { ok?: unknown };
    return Boolean(body && body.ok === true);
  } catch {
    return false;
  }
}

type SendFn = (status: number, headers: Record<string, string | number>, body?: Buffer | string, headOnly?: boolean) => void;

function writeResponse(send: SendFn, status: number, contentType: string, body: Buffer | string, headOnly = false): void {
  const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  send(
    status,
    {
      'Content-Type': contentType,
      'Content-Length': buf.byteLength,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
    buf,
    headOnly,
  );
}

function safeResolveAsset(rootReal: string, relUrlPath: string): { status: 403 | 404 } | { status: 200; filePath: string } {
  let decoded: string;
  try {
    decoded = decodeURIComponent(relUrlPath);
  } catch {
    return { status: 403 };
  }
  if (decoded.includes('\0') || decoded.includes('\\')) {
    return { status: 403 };
  }
  const segments = decoded.split('/').filter(Boolean);
  if (segments.some((s) => s === '.' || s === '..')) {
    return { status: 403 };
  }

  const candidatePaths: string[] = [];
  if (segments.length === 0) {
    candidatePaths.push(join(rootReal, 'index.html'));
  } else {
    const joined = join(rootReal, ...segments);
    candidatePaths.push(joined);
    if (!extname(joined)) {
      candidatePaths.push(`${joined}.html`);
      candidatePaths.push(join(joined, 'index.html'));
    }
  }

  for (const candidate of candidatePaths) {
    if (!existsSync(candidate)) continue;
    let realCandidate: string;
    try {
      realCandidate = realpathSync(candidate);
    } catch {
      continue;
    }
    const prefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
    if (realCandidate !== rootReal && !realCandidate.startsWith(prefix)) {
      return { status: 403 };
    }
    try {
      const st = statSync(realCandidate);
      if (st.isFile()) {
        return { status: 200, filePath: realCandidate };
      }
    } catch {
      continue;
    }
  }

  // Fallback for /editor when built dist only ships index.html
  if (segments.length === 1 && segments[0] === 'editor') {
    const fallbackIndex = join(rootReal, 'index.html');
    if (existsSync(fallbackIndex)) {
      try {
        const realIdx = realpathSync(fallbackIndex);
        const prefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
        if ((realIdx === rootReal || realIdx.startsWith(prefix)) && statSync(realIdx).isFile()) {
          return { status: 200, filePath: realIdx };
        }
      } catch { /* ignore */ }
    }
  }

  return { status: 404 };
}

/**
 * Start a read-only static HTTP server on 127.0.0.1:0 over a local Studio build directory.
 * Intended for local development (`PINEPAPER_STUDIO_DIR`).
 */
export async function startLocalStudioServer(dir: string): Promise<LocalStudioServer> {
  const absDir = resolve(dir);
  if (!existsSync(absDir)) {
    throw new Error(`PINEPAPER_STUDIO_DIR does not exist: ${absDir}`);
  }
  const rootReal = realpathSync(absDir);
  if (!statSync(rootReal).isDirectory()) {
    throw new Error(`PINEPAPER_STUDIO_DIR is not a directory: ${absDir}`);
  }
  if (!existsSync(join(rootReal, 'editor.html')) && !existsSync(join(rootReal, 'index.html'))) {
    throw new Error(`PINEPAPER_STUDIO_DIR (${absDir}) must contain editor.html or index.html`);
  }

  const srv = await createLoopbackHttpServer((req, send) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      writeResponse(send, 405, 'text/plain; charset=utf-8', 'Method Not Allowed', false);
      return;
    }
    const headOnly = req.method === 'HEAD';
    const rawTarget = req.url || '/';
    const qIdx = rawTarget.indexOf('?');
    const pathOnly = qIdx === -1 ? rawTarget : rawTarget.slice(0, qIdx);

    const resolved = safeResolveAsset(rootReal, pathOnly);
    if (resolved.status !== 200) {
      if (resolved.status === 403) {
        writeResponse(send, 403, 'text/plain; charset=utf-8', 'Forbidden', headOnly);
      } else {
        writeResponse(send, 404, 'text/plain; charset=utf-8', 'Not Found', headOnly);
      }
      return;
    }

    try {
      const data = readFileSync(resolved.filePath);
      const mime = MIME_TYPES[extname(resolved.filePath).toLowerCase()] || 'application/octet-stream';
      writeResponse(send, 200, mime, data, headOnly);
    } catch {
      writeResponse(send, 500, 'text/plain; charset=utf-8', 'Internal Server Error', headOnly);
    }
  });

  return {
    url: srv.url,
    dir: rootReal,
    close: srv.close,
  };
}

/**
 * Resolve which PinePaper Studio origin to open for this session:
 *   1. Explicit URL / `PINEPAPER_STUDIO_URL`
 *   2. Local directory `PINEPAPER_STUDIO_DIR`
 *   3. Running PinePaper Desktop loopback (`~/.pinepaper/desktop-studio.json`)
 *   4. Fail if `PINEPAPER_OFFLINE=1`
 *   5. Hosted fallback (`https://pinepaper.studio`)
 */
export async function resolveStudioSource(explicitStudioUrl?: string): Promise<ResolvedStudioSource> {
  const configuredUrl = explicitStudioUrl?.trim() || env('PINEPAPER_STUDIO_URL')?.trim();
  if (configuredUrl) {
    return { source: 'explicit', url: configuredUrl };
  }

  const studioDir = env('PINEPAPER_STUDIO_DIR')?.trim();
  if (studioDir) {
    const srv = await startLocalStudioServer(studioDir);
    return { source: 'studio-dir', url: srv.url, dir: srv.dir, close: srv.close };
  }

  const desktop = readDesktopDiscovery();
  if (desktop && (await probeDesktopHealth(desktop))) {
    return {
      source: 'desktop-app',
      url: desktop.url,
      token: desktop.token,
      ...(desktop.version ? { version: desktop.version } : {}),
      ...(desktop.pid ? { pid: desktop.pid } : {}),
    };
  }

  if (isOfflineMode()) {
    throw new Error(
      'PINEPAPER_OFFLINE is enabled and no local PinePaper Studio was found. Start PinePaper Desktop (which writes ~/.pinepaper/desktop-studio.json), set PINEPAPER_STUDIO_DIR to a built Studio directory, or unset PINEPAPER_OFFLINE.',
    );
  }

  return { source: 'hosted', url: 'https://pinepaper.studio' };
}
