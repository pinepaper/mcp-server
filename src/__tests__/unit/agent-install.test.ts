/**
 * Installing on a clean machine: the check must not say "healthy" when no film can be made, a browser another tool
 * downloaded must be found, and the advice must be a command that works there.
 */
import { afterEach, describe, expect, it } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  browserHowTo,
  downloadedBrowsers,
  isSnapStub,
  launchFailureReason,
  PinePaperBrowserController,
  UNUSED_HOSTS,
} from '../../browser/puppeteer-controller.js';
import { browserChecks } from '../../cli/commands/doctor.js';
import { CLI_COMMANDS } from '../../cli/index.js';

const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'pp-install-'));
  dirs.push(d);
  return d;
}
function touch(path: string, text = 'x'): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  chmodSync(path, 0o755);
  return path;
}
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const probe = {
  driver: 'puppeteer-core' as const, version: '26.3.0', meetsMinVersion: true, minMajor: 24, source: 'package' as const,
  puppeteerFromEnv: null, chromePathEnv: null, chromePathExists: null, detectedBrowsers: [], managedBrowserPath: null,
};

describe('finding a browser', () => {
  it('finds the newest browser Playwright downloaded, on Linux and macOS', () => {
    const cache = tempDir();
    touch(join(cache, 'chromium-999', 'chrome-linux', 'chrome'));
    const newest = touch(join(cache, 'chromium-1260', 'chrome-linux-arm64', 'chrome'));
    expect(downloadedBrowsers('linux', cache)[0]?.path).toBe(newest);
    const mac = touch(join(cache, 'chromium-1300', 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'));
    expect(downloadedBrowsers('darwin', cache)[0]?.path).toBe(mac);
  });

  it('gives nothing for a folder that is missing or holds an unfinished download', () => {
    const cache = tempDir();
    mkdirSync(join(cache, 'chromium-1260'));
    expect(downloadedBrowsers('linux', cache)).toEqual([]);
    expect(downloadedBrowsers('linux', join(cache, 'none'))).toEqual([]);
  });

  it('does not take the Ubuntu script that only says to install a snap for a browser', () => {
    const dir = tempDir();
    const stub = touch(join(dir, 'chromium-browser'), '#!/bin/sh\nif ! [ -x /snap/bin/chromium ]; then\n  echo "snap install chromium" >&2\n  exit 1\nfi\nexec /snap/bin/chromium "$@"\n');
    const real = touch(join(dir, 'chromium'), '#!/bin/sh\nexec /usr/lib/chromium/chromium "$@"\n');
    expect(isSnapStub(stub, false)).toBe(true);
    expect(isSnapStub(stub, true)).toBe(false);
    expect(isSnapStub(real, false)).toBe(false);
  });
});

describe('doctor on a machine with no browser', () => {
  it('does not pass, and names a command', () => {
    const [, browser] = browserChecks(probe, 'linux');
    expect(browser.status).toBe('FAIL');
    expect(browser.fix).toContain('apt-get install -y chromium');
  });

  it("does not pass puppeteer's own browser when its download never finished", () => {
    const [, browser] = browserChecks({ ...probe, driver: 'puppeteer' }, 'linux');
    expect(browser.status).toBe('FAIL');
    expect(browser.detail).toContain('not on this machine');
  });

  it('passes a browser that is there', () => {
    const [, browser] = browserChecks({ ...probe, driver: 'puppeteer', managedBrowserPath: '/x/chrome' }, 'linux');
    expect(browser.status).toBe('PASS');
  });
});

describe('advice', () => {
  it('on Linux covers Debian and Ubuntu; elsewhere points at a browser to install', () => {
    expect(browserHowTo('linux')).toContain('apt-get install -y chromium');
    expect(browserHowTo('linux')).toContain('playwright install --with-deps chromium');
    expect(browserHowTo('darwin')).not.toContain('apt-get');
  });

  it('keeps the missing library, which is not on the first line', () => {
    const e = new Error('Failed to launch the browser process: Code: 127\n\nstderr:\n/x/chrome: error while loading shared libraries: libnss3.so: cannot open shared object file\n');
    expect(launchFailureReason(e)).toContain('libnss3.so');
  });
});

describe('what the browser asks the network for', () => {
  it('stops statistics and error reports, and none of the hosts a film needs', () => {
    expect(UNUSED_HOSTS).toContain('www.googletagmanager.com');
    expect(UNUSED_HOSTS).toContain('static.cloudflareinsights.com');
    for (const needed of ['pinepaper.studio', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cloud.pinepaper.studio']) {
      expect(UNUSED_HOSTS.some((h) => needed === h || (h.startsWith('*.') && needed.endsWith(h.slice(1))))).toBe(false);
    }
    const args = new PinePaperBrowserController({ headless: true }).chromeArgs();
    expect(args.find((a) => a.startsWith('--host-resolver-rules='))).toContain('MAP static.cloudflareinsights.com 127.0.0.1:9');
  });
});

describe('connection settings', () => {
  it('PINEPAPER_PROXY and PINEPAPER_TIMEOUT reach every controller, the command line included', () => {
    const before = { p: process.env.PINEPAPER_PROXY, t: process.env.PINEPAPER_TIMEOUT };
    process.env.PINEPAPER_PROXY = 'http://127.0.0.1:8080';
    process.env.PINEPAPER_TIMEOUT = '90000';
    try {
      const c = new PinePaperBrowserController({ headless: true });
      expect(c.chromeArgs()).toContain('--proxy-server=http://127.0.0.1:8080');
      expect(c.connectionSettings.timeout).toBe(90000);
    } finally {
      if (before.p === undefined) delete process.env.PINEPAPER_PROXY; else process.env.PINEPAPER_PROXY = before.p;
      if (before.t === undefined) delete process.env.PINEPAPER_TIMEOUT; else process.env.PINEPAPER_TIMEOUT = before.t;
    }
  });
});

describe('the steps an agent follows', () => {
  const steps = readFileSync(join(import.meta.dir, '../../../docs/AGENT_INSTALL.md'), 'utf8');
  const readme = readFileSync(join(import.meta.dir, '../../../README.md'), 'utf8');

  it('are linked before the first example, and the command line is in the README', () => {
    expect(readme.indexOf('docs/AGENT_INSTALL.md')).toBeLessThan(readme.indexOf('## Made with one sentence'));
    expect(readme).toContain('## Command line');
    expect(readme).toContain('pinepaper-mcp doctor --launch');
  });

  it('use only commands that exist', () => {
    const names = new Set(CLI_COMMANDS.map((c) => c.name));
    for (const text of [steps, readme]) {
      for (const [, name] of text.matchAll(/pinepaper-mcp(?: \\\n)? +([a-z]+)\b/g)) expect(names.has(name)).toBe(true);
    }
  });
});
