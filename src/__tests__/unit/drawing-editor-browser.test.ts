/**
 * The local editor in a real browser: a part is picked by clicking it, moved, recoloured and undone, and only that part changes.
 * Skipped (and said) only where no Chrome-family browser is installed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Page } from 'puppeteer-core';
import { detectInstalledBrowsers } from '../../browser/puppeteer-controller.js';
import { startEditor } from '../../draw/editor/server.js';
import { EditorSession } from '../../draw/editor/session.js';
import { keptText, madeAs } from '../../draw/source.js';

const exe = process.env.PINEPAPER_CHROME_PATH || detectInstalledBrowsers()[0]?.path;
if (!exe) console.warn('[drawing-editor-browser] no Chrome-family browser installed: these browser tests are skipped');
const SOURCE = `const RED = '#ff0000';
function draw(ctx, t, { width, height }) {
  box(0, 0, width, height, 0, '#ffffff');
  ctx.save(); ctx.translate(40, 40);
  box(0, 0, 40, 40, 0, RED);
  ctx.restore();
  box(200, 100, 40, 40, 0, RED);
}`;
let browser: Browser, page: Page, dir = '', film = '', editor: Awaited<ReturnType<typeof startEditor>>;

describe.skipIf(!exe)('the local editor', () => {
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'pp-editor-page-')); film = join(dir, 'f.mp4');
    writeFileSync(film, 'film'); writeFileSync(`${film}.draw.js`, keptText(SOURCE, { width: 320, height: 180, duration: 1, fps: 10 }));
    editor = await startEditor({ session: await EditorSession.open(film, false), resolvePicture: async () => ({ error: 'none' }), film: async () => null });
    browser = await (await import('puppeteer-core')).default.launch({ executablePath: exe!, headless: true, args: process.env.CI ? ['--no-sandbox'] : [] });
    page = await browser.newPage(); await page.setViewport({ width: 1300, height: 800 });
    await page.goto(editor.url); await page.waitForSelector('body[data-ready]', { timeout: 20000 });
  }, 60000);
  afterAll(async () => { await browser?.close(); await editor?.close(); if (dir) rmSync(dir, { recursive: true, force: true }); });

  const colour = (x: number, y: number) => page.evaluate((a: number, b: number) => [...(document.querySelector('#show') as HTMLCanvasElement).getContext('2d')!.getImageData(a, b, 1, 1).data].slice(0, 3).join(), x, y);
  const until = async (x: number, y: number, want: string) => { for (let i = 0; i < 80 && (await colour(x, y)) !== want; i++) await Bun.sleep(50); expect(await colour(x, y)).toBe(want); };
  const at = (x: number, y: number) => page.$eval('#pic', (e, a, b) => { const r = e.getBoundingClientRect(); return [r.x + (a as number) / 320 * r.width, r.y + (b as number) / 180 * r.height] as [number, number]; }, x, y);

  it('moves, recolours and undoes one part and leaves the other as it was', async () => {
    const first = readFileSync(`${film}.draw.js`, 'utf8');
    await until(60, 60, '255,0,0');
    const [a, b] = [await at(60, 60), await at(120, 60)];
    await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 5 }); await page.mouse.up();
    await until(60, 60, '255,255,255'); await until(120, 60, '255,0,0'); await until(220, 120, '255,0,0');
    expect(Object.values(madeAs(readFileSync(`${film}.draw.js`, 'utf8')).parts!)[0]!.dx).toBeCloseTo(60, -1);
    await page.waitForSelector('.sel'); await page.waitForSelector('.sw input[type=color]');
    await page.$eval('.sw input[type=color]', (i) => { (i as HTMLInputElement).value = '#0000ff'; i.dispatchEvent(new Event('change')); });
    await until(120, 60, '0,0,255'); await until(220, 120, '255,0,0');
    await page.click('#undo'); await until(120, 60, '255,0,0');
    await page.click('#undo'); await until(60, 60, '255,0,0');
    expect(readFileSync(`${film}.draw.js`, 'utf8')).toBe(first);
  }, 30000);

  it('says what is wrong with code that does not run, and keeps the last picture', async () => {
    await page.click('#write');
    await page.$eval('#edit', (t) => { (t as HTMLTextAreaElement).value = 'function draw(ctx) {\n const a = ;\n}'; });
    await page.click('#keep'); await page.waitForSelector('#wrong:not([hidden])');
    expect(await page.$eval('#wrong', (e) => e.textContent)).toContain('(line 2)');
    expect(await colour(60, 60)).toBe('255,0,0');
    await page.click('#undo'); await page.waitForSelector('#wrong', { hidden: true });
  }, 30000);
});
