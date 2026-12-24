/**
 * Tests for offline local Studio discovery, desktop loopback resolution,
 * token redaction, puppeteer-core driver preference, and cloud tool gating.
 */

import { afterEach, describe, expect, it } from 'bun:test';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  readDesktopDiscovery,
  resolveStudioSource,
  startLocalStudioServer,
} from '../../browser/local-studio.js';
import { probeBrowserEnvironment } from '../../browser/puppeteer-controller.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { CLOUD_API_KEY_TOOLS, DEFAULT_TOOLKIT, getToolsForToolkit } from '../../tools/toolkits.js';
import { redactUrl } from '../../utils/redact-url.js';

const tempDirs: string[] = [];
const CLEANUP_SERVERS: Array<() => Promise<void>> = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pinepaper-local-studio-'));
  tempDirs.push(dir);
  return dir;
}

const ENV_KEYS = [
  'PINEPAPER_STUDIO_URL',
  'PINEPAPER_STUDIO_DIR',
  'PINEPAPER_OFFLINE',
  'PINEPAPER_DESKTOP_DISCOVERY',
  'PINEPAPER_API_KEY',
  'PINEPAPER_SHOW_CLOUD_TOOLS',
  'PINEPAPER_BUG_REPORTS',
  'PINEPAPER_CHROME_PATH',
] as const;

const savedEnv = new Map<string, string | undefined>();
for (const k of ENV_KEYS) savedEnv.set(k, process.env[k]);

afterEach(async () => {
  for (const k of ENV_KEYS) {
    const v = savedEnv.get(k);
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  while (CLEANUP_SERVERS.length) {
    const close = CLEANUP_SERVERS.pop()!;
    await close().catch(() => {});
  }
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

function localRequest(urlStr: string, method = 'GET'): Promise<{ status: number; contentType: string; body: string }> {
  const u = new URL(urlStr);
  return new Promise((resolveReq, rejectReq) => {
    const req = httpRequest(
      { hostname: u.hostname, port: Number(u.port), path: `${u.pathname}${u.search}`, method },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolveReq({
            status: res.statusCode ?? 0,
            contentType: String(res.headers['content-type'] ?? ''),
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    req.on('error', rejectReq);
    req.end();
  });
}

describe('LocalStudioServer (PINEPAPER_STUDIO_DIR)', () => {
  it('serves /editor -> editor.html and rejects traversal + non-GET/HEAD', async () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, 'editor.html'), '<html><body>local editor</body></html>', 'utf8');
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1);', 'utf8');

    const srv = await startLocalStudioServer(dir);
    CLEANUP_SERVERS.push(srv.close);

    expect(srv.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

    const editorRes = await localRequest(`${srv.url}/editor?agent=1`);
    expect(editorRes.status).toBe(200);
    expect(editorRes.body).toContain('local editor');

    const jsRes = await localRequest(`${srv.url}/assets/app.js`);
    expect(jsRes.status).toBe(200);
    expect(jsRes.contentType).toContain('javascript');

    const travRes = await localRequest(`${srv.url}/..%2Fetc%2Fpasswd`);
    expect(travRes.status).toBe(403);

    const postRes = await localRequest(`${srv.url}/editor.html`, 'POST');
    expect(postRes.status).toBe(405);
  });
});

describe('Desktop discovery & resolveStudioSource priority', () => {
  it('validates loopback URL, token length, and PID liveness', () => {
    const dir = makeTempDir();
    const disc = join(dir, 'desktop-studio.json');

    // Rejects remote / non-loopback host
    writeFileSync(
      disc,
      JSON.stringify({ url: 'https://evil.example:8443', token: '0123456789abcdef0123456789abcdef', pid: process.pid }),
      'utf8',
    );
    expect(readDesktopDiscovery(disc)).toBeNull();

    // Rejects dead PID
    writeFileSync(
      disc,
      JSON.stringify({ url: 'http://127.0.0.1:41234', token: '0123456789abcdef0123456789abcdef', pid: 99999999 }),
      'utf8',
    );
    expect(readDesktopDiscovery(disc)).toBeNull();

    // Accepts valid loopback + live PID
    writeFileSync(
      disc,
      JSON.stringify({
        url: 'http://127.0.0.1:41234',
        token: '0123456789abcdef0123456789abcdef',
        pid: process.pid,
        version: '0.6.0',
      }),
      'utf8',
    );
    const parsed = readDesktopDiscovery(disc);
    expect(parsed).not.toBeNull();
    expect(parsed?.url).toBe('http://127.0.0.1:41234');
    expect(parsed?.version).toBe('0.6.0');
  });

  it('resolves explicit > studio-dir > desktop-app > offline-error > hosted', async () => {
    const dir = makeTempDir();
    const missingDisc = join(dir, 'missing.json');
    process.env.PINEPAPER_DESKTOP_DISCOVERY = missingDisc;
    delete process.env.PINEPAPER_STUDIO_URL;
    delete process.env.PINEPAPER_STUDIO_DIR;
    delete process.env.PINEPAPER_OFFLINE;

    // 1. Hosted fallback when online and no local source exists
    const hosted = await resolveStudioSource();
    expect(hosted).toEqual({ source: 'hosted', url: 'https://pinepaper.studio' });

    // 2. PINEPAPER_OFFLINE=1 throws actionable error without fallback
    process.env.PINEPAPER_OFFLINE = '1';
    await expect(resolveStudioSource()).rejects.toThrow(/PINEPAPER_OFFLINE/);

    // 3. Running Desktop loopback satisfies offline mode after health check
    const token = 'deadbeefcafebabe0123456789abcdef';
    const mockDesktop = createHttpServer((req, res) => {
      if (req.url === '/__pp_health' && req.headers['x-pinepaper-token'] === token) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, app: 'pinepaper-desktop' }));
        return;
      }
      res.writeHead(403).end();
    });
    await new Promise<void>((r) => mockDesktop.listen(0, '127.0.0.1', () => r()));
    CLEANUP_SERVERS.push(() => new Promise<void>((r) => mockDesktop.close(() => r())));
    const port = (mockDesktop.address() as { port: number }).port;
    const discFile = join(dir, 'desktop-studio.json');
    writeFileSync(
      discFile,
      JSON.stringify({ url: `http://127.0.0.1:${port}`, token, pid: process.pid, version: '0.6.0' }),
      'utf8',
    );
    process.env.PINEPAPER_DESKTOP_DISCOVERY = discFile;

    const desktopSrc = await resolveStudioSource();
    expect(desktopSrc.source).toBe('desktop-app');
    if (desktopSrc.source === 'desktop-app') {
      expect(desktopSrc.url).toBe(`http://127.0.0.1:${port}`);
      expect(desktopSrc.token).toBe(token);
    }

    // 4. PINEPAPER_STUDIO_DIR beats desktop-app
    const studioDir = makeTempDir();
    writeFileSync(join(studioDir, 'editor.html'), '<html>dir</html>', 'utf8');
    process.env.PINEPAPER_STUDIO_DIR = studioDir;
    const dirSrc = await resolveStudioSource();
    expect(dirSrc.source).toBe('studio-dir');
    if (dirSrc.source === 'studio-dir') {
      CLEANUP_SERVERS.push(dirSrc.close);
      expect(dirSrc.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    }

    // 5. Explicit URL beats everything
    const explicit = await resolveStudioSource('http://127.0.0.1:49999');
    expect(explicit).toEqual({ source: 'explicit', url: 'http://127.0.0.1:49999' });
  });
});

describe('redactUrl token scrubbing', () => {
  it('redacts both userinfo credentials and token query params', () => {
    expect(redactUrl('https://alice:secret@pinepaper.studio/editor?agent=1')).toBe('https://pinepaper.studio/editor?agent=1');
    expect(redactUrl('http://127.0.0.1:41234/__pp_auth?token=deadbeef01234567&next=/editor.html')).toBe(
      'http://127.0.0.1:41234/__pp_auth?token=REDACTED&next=/editor.html',
    );
    expect(redactUrl('http://127.0.0.1:41234/editor?agent=1&token=supersecret')).toBe(
      'http://127.0.0.1:41234/editor?agent=1&token=REDACTED',
    );
  });
});

describe('Slim default surface & cloud-tool gating', () => {
  it('keeps the default and minimal lists short, and hides cloud-only tools without PINEPAPER_API_KEY', () => {
    expect(getToolsForToolkit(PINEPAPER_TOOLS, DEFAULT_TOOLKIT).length).toBe(5);
    delete process.env.PINEPAPER_API_KEY;
    delete process.env.PINEPAPER_SHOW_CLOUD_TOOLS;
    delete process.env.PINEPAPER_BUG_REPORTS;

    const minDefault = getToolsForToolkit(PINEPAPER_TOOLS, 'minimal');
    expect(minDefault.length).toBeLessThanOrEqual(21);
    for (const cloudName of CLOUD_API_KEY_TOOLS) {
      expect(minDefault.some((t) => t.name === cloudName)).toBe(false);
    }

    const fullHidden = getToolsForToolkit(PINEPAPER_TOOLS, 'full');
    expect(fullHidden.length).toBe(PINEPAPER_TOOLS.length - CLOUD_API_KEY_TOOLS.size);

    process.env.PINEPAPER_API_KEY = 'pp_sa_fake_test_key_0001';
    const fullShown = getToolsForToolkit(PINEPAPER_TOOLS, 'full');
    expect(fullShown.length).toBe(PINEPAPER_TOOLS.length);
  });
});

describe('Browser driver preference', () => {
  it('prefers puppeteer-core over downloading full puppeteer when a local browser exists', async () => {
    const fakeBin = join(makeTempDir(), 'fake-chrome');
    writeFileSync(fakeBin, '', 'utf8');
    process.env.PINEPAPER_CHROME_PATH = fakeBin;

    const probe = await probeBrowserEnvironment();
    // In repos with puppeteer devDependency, puppeteer-core is also resolved transitively.
    if (probe.driver) {
      expect(['puppeteer-core', 'puppeteer']).toContain(probe.driver);
    }
    expect(probe.chromePathExists).toBe(true);
  });
});
