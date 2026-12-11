import { afterEach, describe, expect, it } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_WARM_IDLE_SECONDS,
  defaultBrowserDaemonPath,
  parseLoopbackWsUrl,
  readBrowserDaemon,
  removeBrowserDaemon,
  removeBrowserDaemonOf,
  touchBrowserDaemon,
  warmIdleTimeoutSec,
  writeBrowserDaemon,
} from '../../browser/browser-daemon.js';
import { DAEMON_WATCHDOG_URL, PinePaperBrowserController } from '../../browser/puppeteer-controller.js';
import { resolveCliKeepWarm } from '../../cli/scene-runner.js';

/** The part of a puppeteer Browser the idle watchdog is installed through, recording what it was asked. */
function fakeWatchdogSurface() {
  const opened: string[] = [];
  const exposed: Array<{ targetId: string; bindingName?: string }> = [];
  const started: unknown[][] = [];
  const page = {
    goto: async (url: string) => { opened.push(url); },
    createCDPSession: async () => ({
      send: async (method: string) => (method === 'Target.getTargetInfo' ? { targetInfo: { targetId: 'watchdog-target' } } : {}),
      detach: async () => {},
    }),
    evaluate: async (_fn: unknown, ...args: unknown[]) => { started.push(args); return true; },
    close: async () => {},
    url: () => opened[opened.length - 1] ?? 'about:blank',
  };
  const browser = {
    newPage: async () => page,
    target: () => ({
      createCDPSession: async () => ({
        send: async (method: string, params: { targetId: string; bindingName?: string }) => {
          if (method === 'Target.exposeDevToolsProtocol') exposed.push(params);
          return {};
        },
        detach: async () => {},
      }),
    }),
  };
  return { browser, opened, exposed, started };
}

const tempDirs: string[] = [];
const prevEnv = new Map<string, string | undefined>();

function setEnv(name: string, val: string | undefined): void {
  if (!prevEnv.has(name)) prevEnv.set(name, process.env[name]);
  if (val === undefined) delete process.env[name];
  else process.env[name] = val;
}

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pp-daemon-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const [k, v] of prevEnv) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  prevEnv.clear();
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('browser-daemon', () => {
  it('accepts only loopback DevTools WebSocket URLs without credentials', () => {
    expect(parseLoopbackWsUrl('ws://127.0.0.1:9222/devtools/browser/abc-123')).toBe(
      'ws://127.0.0.1:9222/devtools/browser/abc-123',
    );
    expect(parseLoopbackWsUrl('ws://[::1]:9222/devtools/browser/abc-123')).toBe(
      'ws://[::1]:9222/devtools/browser/abc-123',
    );
    expect(parseLoopbackWsUrl('wss://127.0.0.1:9222/devtools/browser/abc-123')).toBeNull();
    expect(parseLoopbackWsUrl('ws://user:pass@127.0.0.1:9222/devtools/browser/abc-123')).toBeNull();
    expect(parseLoopbackWsUrl('ws://192.168.1.50:9222/devtools/browser/abc-123')).toBeNull();
    expect(parseLoopbackWsUrl('ws://example.com:9222/devtools/browser/abc-123')).toBeNull();
    expect(parseLoopbackWsUrl('ws://127.0.0.1:9222/not-devtools')).toBeNull();
    expect(parseLoopbackWsUrl('ws://127.0.0.1/devtools/browser/abc')).toBeNull();
  });

  it('writes, reads, and removes discovery files for live PIDs', () => {
    const dir = makeTempDir();
    const file = join(dir, 'daemon.json');
    setEnv('PINEPAPER_BROWSER_DAEMON_FILE', file);
    expect(defaultBrowserDaemonPath()).toBe(file);

    writeBrowserDaemon({
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-1',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      studioDir: dir,
      pid: process.pid,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
    });

    const read = readBrowserDaemon();
    expect(read).toEqual({
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-1',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      studioDir: dir,
      pid: process.pid,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
    });

    removeBrowserDaemon();
    expect(readBrowserDaemon()).toBeNull();
  });

  it('rejects dead PIDs and world-writable discovery files', () => {
    const dir = makeTempDir();
    const file = join(dir, 'daemon.json');
    writeBrowserDaemon({
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-2',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      pid: 999999999,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
    }, file);
    expect(readBrowserDaemon(file)).toBeNull();

    writeBrowserDaemon({
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-3',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      pid: process.pid,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
    }, file);
    if (process.platform !== 'win32') {
      chmodSync(file, 0o666);
      expect(readBrowserDaemon(file)).toBeNull();
    }
  });

  it('refuses non-loopback PINEPAPER_BROWSER_WS values', async () => {
    setEnv('PINEPAPER_BROWSER_WS', 'ws://10.0.0.5:9222/devtools/browser/bad');
    const controller = new PinePaperBrowserController({ studioUrl: 'http://127.0.0.1:9999/editor', headless: true });
    await expect(controller.connect()).rejects.toThrow(/loopback/i);
  });

  it('detaches instead of closing the browser when attached to a daemon', async () => {
    const controller = new PinePaperBrowserController({ studioUrl: 'http://127.0.0.1:9999/editor', headless: true });
    let closed = false;
    let disconnected = false;
    const fakeBrowser = {
      close: async () => { closed = true; },
      disconnect: async () => { disconnected = true; },
      wsEndpoint: () => 'ws://127.0.0.1:9444/devtools/browser/uuid-4',
    };
    const internal = controller as unknown as {
      browser: unknown;
      attachedToDaemon: boolean;
      isConnected: boolean;
    };
    internal.browser = fakeBrowser;
    internal.attachedToDaemon = true;
    internal.isConnected = true;

    expect(controller.isAttachedToDaemon).toBe(true);
    expect(controller.wsEndpoint).toBe('ws://127.0.0.1:9444/devtools/browser/uuid-4');

    await controller.disconnect();
    expect(disconnected).toBe(true);
    expect(closed).toBe(false);
    expect(controller.isAttachedToDaemon).toBe(false);
  });

  it('touchBrowserDaemon updates lastUsedAt and keepWarm detaches + persists daemon on disconnect', async () => {
    const dir = makeTempDir();
    const file = join(dir, 'warm-daemon.json');
    setEnv('PINEPAPER_BROWSER_DAEMON_FILE', file);

    writeBrowserDaemon({
      wsEndpoint: 'ws://127.0.0.1:9555/devtools/browser/uuid-5',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      pid: process.pid,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
    }, file);
    const touched = touchBrowserDaemon(file);
    expect(touched?.lastUsedAt).toBeDefined();
    expect(readBrowserDaemon(file)?.lastUsedAt).toBe(touched?.lastUsedAt);
    removeBrowserDaemon(file);

    const controller = new PinePaperBrowserController({
      studioUrl: 'http://127.0.0.1:8999/editor',
      headless: true,
      keepWarm: true,
    });
    let closed = false;
    let disconnected = false;
    let unrefCalled = 0;
    const watchdog = fakeWatchdogSurface();
    const fakeBrowser = {
      ...watchdog.browser,
      close: async () => { closed = true; },
      disconnect: async () => { disconnected = true; },
      wsEndpoint: () => 'ws://127.0.0.1:9556/devtools/browser/uuid-6',
      process: () => ({
        pid: process.pid,
        exitCode: null,
        signalCode: null,
        spawnargs: [],
        once() { /* never exits here */ },
        unref() { unrefCalled++; },
        stdin: { unref() { unrefCalled++; } },
        stdout: { unref() { unrefCalled++; } },
        stderr: { unref() { unrefCalled++; } },
      }),
    };
    const internal = controller as unknown as {
      browser: unknown;
      attachedToDaemon: boolean;
      localStudioClose: unknown;
      isConnected: boolean;
      preLaunchExitListeners: Set<(...args: unknown[]) => void> | null;
    };
    const existingExitHook = () => {};
    const puppeteerExitHook = () => {};
    process.on('exit', existingExitHook);
    try {
      internal.preLaunchExitListeners = new Set(process.listeners('exit') as Array<(...args: unknown[]) => void>);
      process.on('exit', puppeteerExitHook);
      internal.browser = fakeBrowser;
      internal.attachedToDaemon = false;
      internal.localStudioClose = null;
      internal.isConnected = true;

      await controller.disconnect();
      expect(disconnected).toBe(true);
      expect(closed).toBe(false);
      expect(unrefCalled).toBe(4);
      expect(process.listeners('exit')).toContain(existingExitHook);
      expect(process.listeners('exit')).not.toContain(puppeteerExitHook);
      const saved = readBrowserDaemon(file);
      expect(saved?.wsEndpoint).toBe('ws://127.0.0.1:9556/devtools/browser/uuid-6');
      expect(saved?.pid).toBe(process.pid);
      expect(saved?.lastUsedAt).toBeDefined();
      expect(saved?.idleTimeoutSec).toBe(DEFAULT_WARM_IDLE_SECONDS);
      // Left running with its idle watchdog: a page of its own, handed the browser channel, closing it after 300 s unused.
      expect(watchdog.opened).toEqual([DAEMON_WATCHDOG_URL]);
      expect(watchdog.exposed).toEqual([{ targetId: 'watchdog-target', bindingName: expect.any(String) }]);
      expect(watchdog.started).toEqual([['watchdog-target', DEFAULT_WARM_IDLE_SECONDS * 1000, watchdog.exposed[0].bindingName]]);
      removeBrowserDaemon(file);
    } finally {
      process.off('exit', existingExitHook);
      process.off('exit', puppeteerExitHook);
    }
  });

  it('keepWarm closes a browser that cannot stop itself when idle instead of leaving it running', async () => {
    const dir = makeTempDir();
    const file = join(dir, 'warm-daemon.json');
    setEnv('PINEPAPER_BROWSER_DAEMON_FILE', file);
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', undefined);
    const controller = new PinePaperBrowserController({ studioUrl: 'http://127.0.0.1:8999/editor', headless: true, keepWarm: true });
    let closed = false;
    let disconnected = false;
    const internal = controller as unknown as { browser: unknown; isConnected: boolean };
    internal.browser = {
      // No newPage: the watchdog cannot be installed.
      close: async () => { closed = true; },
      disconnect: async () => { disconnected = true; },
      wsEndpoint: () => 'ws://127.0.0.1:9557/devtools/browser/uuid-7',
      process: () => ({ pid: process.pid, exitCode: null, signalCode: null, spawnargs: [], once() {}, kill: () => true }),
    };
    internal.isConnected = true;
    await controller.disconnect();
    expect(closed).toBe(true);
    expect(disconnected).toBe(false);
    expect(existsSync(file)).toBe(false);
  });

  it('keepWarm with PINEPAPER_WARM_IDLE_SECONDS=0 leaves the browser running with no watchdog, as asked', async () => {
    const dir = makeTempDir();
    const file = join(dir, 'warm-daemon.json');
    setEnv('PINEPAPER_BROWSER_DAEMON_FILE', file);
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', '0');
    const controller = new PinePaperBrowserController({ studioUrl: 'http://127.0.0.1:8999/editor', headless: true, keepWarm: true });
    const watchdog = fakeWatchdogSurface();
    let closed = false;
    let disconnected = false;
    const internal = controller as unknown as { browser: unknown; isConnected: boolean };
    internal.browser = {
      ...watchdog.browser,
      close: async () => { closed = true; },
      disconnect: async () => { disconnected = true; },
      wsEndpoint: () => 'ws://127.0.0.1:9558/devtools/browser/uuid-8',
      process: () => ({ pid: process.pid, exitCode: null, signalCode: null, spawnargs: [], once() {}, unref() {} }),
    };
    internal.isConnected = true;
    await controller.disconnect();
    expect(closed).toBe(false);
    expect(disconnected).toBe(true);
    expect(watchdog.opened).toEqual([]);
    const saved = readBrowserDaemon(file);
    expect(saved?.pid).toBe(process.pid);
    expect(saved?.idleTimeoutSec).toBeUndefined();
    removeBrowserDaemon(file);
  });

  it('PINEPAPER_WARM_IDLE_SECONDS: unset, empty or not a number is the default; 0 is never', () => {
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', undefined);
    expect(warmIdleTimeoutSec()).toBe(DEFAULT_WARM_IDLE_SECONDS);
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', '');
    expect(warmIdleTimeoutSec()).toBe(DEFAULT_WARM_IDLE_SECONDS);
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', 'soon');
    expect(warmIdleTimeoutSec()).toBe(DEFAULT_WARM_IDLE_SECONDS);
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', '-5');
    expect(warmIdleTimeoutSec()).toBe(DEFAULT_WARM_IDLE_SECONDS);
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', ' 45 ');
    expect(warmIdleTimeoutSec()).toBe(45);
    setEnv('PINEPAPER_WARM_IDLE_SECONDS', '0');
    expect(warmIdleTimeoutSec()).toBe(0);
  });

  it('a record whose process is gone is removed when read, with the browser profile it names', () => {
    const dir = makeTempDir();
    const file = join(dir, 'daemon.json');
    setEnv('TMPDIR', dir);
    const profile = mkdtempSync(join(dir, 'puppeteer_dev_chrome_profile-'));
    writeBrowserDaemon({
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-9',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      pid: 999999999,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
      profileDir: profile,
    }, file);
    expect(readBrowserDaemon(file)).toBeNull();
    expect(existsSync(file)).toBe(false);
    expect(existsSync(profile)).toBe(false);
  });

  it('a folder that is not a throwaway browser profile is never removed with a stale record', () => {
    const dir = makeTempDir();
    const file = join(dir, 'daemon.json');
    setEnv('TMPDIR', dir);
    const kept = mkdtempSync(join(dir, 'my-profile-'));
    writeBrowserDaemon({
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-10',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      pid: 999999999,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
      profileDir: kept,
    }, file);
    expect(readBrowserDaemon(file)).toBeNull();
    expect(existsSync(file)).toBe(false);
    expect(existsSync(kept)).toBe(true);
  });

  it.skipIf(process.platform === 'win32')('a browser that is its own daemon is gone once its lock is gone, whoever has its process id now', () => {
    const dir = makeTempDir();
    const file = join(dir, 'daemon.json');
    setEnv('TMPDIR', dir);
    const profile = mkdtempSync(join(dir, 'puppeteer_dev_chrome_profile-'));
    const record = {
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-11',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      // A live process id: this test's own, standing in for one the system gave to another program.
      pid: process.pid,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
      profileDir: profile,
    };
    // Running: the browser holds SingletonLock -> <host>-<pid>.
    symlinkSync(`${hostname()}-${process.pid}`, join(profile, 'SingletonLock'));
    writeBrowserDaemon(record, file);
    expect(readBrowserDaemon(file)?.pid).toBe(process.pid);
    // Closed: the browser removed its lock.
    rmSync(join(profile, 'SingletonLock'));
    expect(readBrowserDaemon(file)).toBeNull();
    expect(existsSync(file)).toBe(false);
    expect(existsSync(profile)).toBe(false);
  });

  it('removeBrowserDaemonOf removes only the record of the process it names', () => {
    const dir = makeTempDir();
    const file = join(dir, 'daemon.json');
    const record = {
      wsEndpoint: 'ws://127.0.0.1:9333/devtools/browser/uuid-12',
      studioUrl: 'http://127.0.0.1:8123/editor?agent=1&mode=agent',
      pid: process.pid,
      startedAt: '2026-12-06T00:00:00.000Z',
      headless: true,
    };
    writeBrowserDaemon(record, file);
    removeBrowserDaemonOf(process.pid + 1, file);
    expect(existsSync(file)).toBe(true);
    removeBrowserDaemonOf(process.pid, file);
    expect(existsSync(file)).toBe(false);
  });

  it('preserves explicit /render URLs and auto-selects /render/index.html when preferRenderHarness is enabled', async () => {
    const urlOf = (ctl: PinePaperBrowserController) =>
      (ctl as unknown as { config: { studioUrl: string } }).config.studioUrl;
    const explicit = new PinePaperBrowserController({
      studioUrl: 'http://127.0.0.1:4173/render/index.html',
      headless: true,
    });
    expect(urlOf(explicit)).toBe('http://127.0.0.1:4173/render/index.html?agent=1&mode=agent');

    const withRender = makeTempDir();
    writeFileSync(join(withRender, 'index.html'), '<html><body>editor</body></html>');
    mkdirSync(join(withRender, 'render'), { recursive: true });
    writeFileSync(join(withRender, 'render', 'index.html'), '<html><body>render</body></html>');

    setEnv('PINEPAPER_STUDIO_DIR', withRender);
    const fast = new PinePaperBrowserController({ headless: true, preferRenderHarness: true });
    try {
      await (fast as unknown as { ensureStudioSource: () => Promise<void> }).ensureStudioSource();
      expect(urlOf(fast)).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/render\/index\.html\?agent=1&mode=agent$/);
    } finally {
      await fast.disconnect().catch(() => {});
    }

    const editorOnly = makeTempDir();
    writeFileSync(join(editorOnly, 'index.html'), '<html><body>editor</body></html>');
    setEnv('PINEPAPER_STUDIO_DIR', editorOnly);
    const fallback = new PinePaperBrowserController({ headless: true, preferRenderHarness: true });
    try {
      await (fallback as unknown as { ensureStudioSource: () => Promise<void> }).ensureStudioSource();
      expect(urlOf(fallback)).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/editor\?agent=1&mode=agent$/);
    } finally {
      await fallback.disconnect().catch(() => {});
    }
  });

  it('resolves CLI keepWarm from explicit flags, PINEPAPER_AUTO_DAEMON, and TTY/CI defaults', () => {
    setEnv('PINEPAPER_AUTO_DAEMON', undefined);
    setEnv('CI', undefined);
    expect(resolveCliKeepWarm(true, false)).toBe(true);
    expect(resolveCliKeepWarm(false, true)).toBe(false);
    expect(resolveCliKeepWarm(undefined, true)).toBe(true);
    expect(resolveCliKeepWarm(undefined, false)).toBe(false);

    setEnv('CI', 'true');
    expect(resolveCliKeepWarm(undefined, true)).toBe(false);

    setEnv('PINEPAPER_AUTO_DAEMON', '1');
    expect(resolveCliKeepWarm(undefined, false)).toBe(true);
    expect(resolveCliKeepWarm(false, true)).toBe(false);

    setEnv('PINEPAPER_AUTO_DAEMON', '0');
    setEnv('CI', undefined);
    expect(resolveCliKeepWarm(undefined, true)).toBe(false);
    expect(resolveCliKeepWarm(true, true)).toBe(true);
  });
});
