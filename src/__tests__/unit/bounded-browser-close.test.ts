/**
 * After a PNG export, browser.close() never settled and `pinepaper-mcp render -f png` hung with the file already
 * written (2026-11-20). disconnect() now gives close a bounded time and then stops the browser process.
 */
import { describe, it, expect } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PinePaperBrowserController, puppeteerTempProfile } from '../../browser/puppeteer-controller.js';

describe('disconnect() with a browser that will not close', () => {
  it('returns after the timeout and kills the process', async () => {
    const saved = PinePaperBrowserController.CLOSE_TIMEOUT_MS;
    PinePaperBrowserController.CLOSE_TIMEOUT_MS = 50;
    try {
      const c = new PinePaperBrowserController({ headless: true });
      let killed: string | null = null;
      (c as unknown as { browser: unknown }).browser = {
        close: () => new Promise(() => { /* never settles */ }),
        process: () => ({ kill: (sig: string) => { killed = sig; } }),
      };
      const t0 = Date.now();
      await c.disconnect();
      expect(Date.now() - t0).toBeLessThan(1000);
      expect(killed).toBe('SIGKILL');
    } finally {
      PinePaperBrowserController.CLOSE_TIMEOUT_MS = saved;
    }
  });
  it('a browser that closes is not killed', async () => {
    const c = new PinePaperBrowserController({ headless: true });
    let killed = false;
    (c as unknown as { browser: unknown }).browser = { close: async () => {}, process: () => ({ kill: () => { killed = true; } }) };
    await c.disconnect();
    expect(killed).toBe(false);
  });
});

describe('a stopped browser does not leave its profile in the temp folder', () => {
  const stopWith = async (spawnargs: string[]) => {
    const saved = PinePaperBrowserController.CLOSE_TIMEOUT_MS;
    PinePaperBrowserController.CLOSE_TIMEOUT_MS = 50;
    try {
      const c = new PinePaperBrowserController({ headless: true });
      (c as unknown as { browser: unknown }).browser = {
        close: () => new Promise(() => { /* never settles */ }),
        process: () => ({ spawnargs, exitCode: 0, signalCode: null, kill: () => true }),
      };
      await c.disconnect();
    } finally {
      PinePaperBrowserController.CLOSE_TIMEOUT_MS = saved;
    }
  };

  it('the profile puppeteer made is removed when the process is stopped', async () => {
    const profile = mkdtempSync(join(tmpdir(), 'puppeteer_dev_chrome_profile-'));
    expect(puppeteerTempProfile(['--headless', `--user-data-dir=${profile}`])).toBe(profile);
    await stopWith(['--headless', `--user-data-dir=${profile}`]);
    expect(existsSync(profile)).toBe(false);
  });

  it('a profile folder the person chose is never removed', async () => {
    const mine = mkdtempSync(join(tmpdir(), 'my-chrome-profile-'));
    try {
      expect(puppeteerTempProfile([`--user-data-dir=${mine}`])).toBeNull();
      await stopWith([`--user-data-dir=${mine}`]);
      expect(existsSync(mine)).toBe(true);
    } finally { rmSync(mine, { recursive: true, force: true }); }
  });
});
