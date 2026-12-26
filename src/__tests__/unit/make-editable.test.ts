/**
 * A picture made editable: what the sealed drawing says it painted, in a real browser, and words of several layers that change as one.
 * The comparison with real pictures needs a studio: scripts outside this repository run it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Page } from 'puppeteer-core';
import { detectInstalledBrowsers } from '../../browser/puppeteer-controller.js';
import { gather } from '../../draw/draw.js';
import { buildEditableCode, compareEditableCode } from '../../draw/editable.js';
import { FRAME_PAGE } from '../../draw/sandbox.js';
import { keptText } from '../../draw/source.js';
import { handleToolCall } from '../../tools/handlers.js';
import { DrawInputSchema } from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';
import { useExportDir } from '../../utils/export-dir.js';

const exe = process.env.PINEPAPER_CHROME_PATH || detectInstalledBrowsers()[0]?.path;
if (!exe) console.warn('[make-editable] no Chrome-family browser installed: these browser tests are skipped');
type Op = { part: number; run: number; kind: string; s?: string; path?: Array<{ d: string }>; paint?: unknown; T: number[]; pen?: { w: number }; clip?: unknown[]; alpha?: number; x?: number; y?: number; png?: number; shadow?: unknown[] };

describe.skipIf(!exe)('what a drawing says it painted', () => {
  let browser: Browser, page: Page;
  beforeAll(async () => { browser = await (await import('puppeteer-core')).default.launch({ executablePath: exe!, headless: true, args: process.env.CI ? ['--no-sandbox'] : [] }); page = await browser.newPage(); }, 60000);
  afterAll(async () => { await browser?.close(); });
  const record = async (source: string): Promise<Op[]> => {
    const given = await gather(source, async () => ({ error: 'none' }), null, undefined, true) as { stage: string };
    return await page.evaluate(async (stage: string, frame: string) => {
      const sent = JSON.parse(stage), el = document.createElement('iframe'); el.setAttribute('sandbox', 'allow-scripts'); el.srcdoc = frame;
      const up = new Promise((r) => { el.onload = r; }); document.body.append(el); await up;
      const ch = new MessageChannel(), ask = (m: object) => new Promise<{ ok: boolean; error?: string; ops?: Array<Record<string, unknown>> }>((r) => { ch.port1.onmessage = (e) => r(e.data); ch.port1.postMessage(m); });
      el.contentWindow!.postMessage(sent.script, '*', [ch.port2]);
      const l = await ask({ do: 'load', id: 1, width: 200, height: 100, duration: 1, fps: 30, scale: 1, still: true, record: true, source: sent.source, parts: sent.parts, fonts: [], pictures: [], brand: null });
      if (!l.ok) throw new Error(l.error);
      const r = await ask({ do: 'record', id: 2, t: 0 }); el.remove();
      if (!r.ok) throw new Error(r.error);
      return r.ops!.map((o) => (o.png ? { ...o, png: (o.png as ArrayBuffer).byteLength } : o)) as never;
    }, given.stage, FRAME_PAGE);
  };

  it('gives shapes where they stand on the page, by part, with their own pen and clip', async () => {
    const ops = await record(`function draw(ctx, t, { width, height }) {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
      at(50, 40, 0, 2, () => { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(10, 5); ctx.lineWidth = 3; ctx.strokeStyle = '#f00'; ctx.stroke(); });
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 50, 50); ctx.clip(); ctx.globalAlpha = .5; disc(20, 20, 10, '#00f'); ctx.restore();
      ctx.fillStyle = '#0a0'; ctx.fill(new Path2D('M1 1h5v5z'));
    }`);
    expect(ops.map((o) => o.kind)).toEqual(['fill', 'stroke', 'fill', 'fill']);
    expect(ops[1]!.path![0]!.d).toBe('M50,40L70,50');
    expect([ops[1]!.pen!.w, ops[1]!.T[0]]).toEqual([3, 2]);
    expect(ops[2]!.clip).toHaveLength(1); expect(ops[2]!.alpha).toBe(.5);
    expect(ops[3]!.clip).toBeUndefined(); expect(ops[3]!.path![0]!.d).toBe('M1 1h5v5z');
    expect(new Set(ops.map((o) => o.run)).size).toBe(4);
  }, 30000);
  it('gives words as words, on their own baseline, and a gradient as its colours', async () => {
    const [a, b, box] = await record(`function draw(ctx) {
      ctx.font = '20px sans-serif'; ctx.fillStyle = '#123456'; ctx.fillText('Low', 10, 50); ctx.textBaseline = 'top'; ctx.fillText('Low', 10, 50);
      ctx.fillStyle = grad(0, 0, 0, 100, '#fff', '#000'); ctx.fillRect(0, 60, 200, 40);
    }`);
    expect([a!.kind, a!.s, a!.y]).toEqual(['text', 'Low', 50]);
    expect(b!.y!).toBeGreaterThan(60); expect(b!.y!).toBeLessThan(72);
    expect(box!.paint).toEqual({ kind: 'linear', at: [0, 0, 0, 100], stops: [[0, '#fff'], [1, '#000']] });
  }, 30000);
  it('brings what no item can hold as a picture of it alone', async () => {
    const ops = await record(`function draw(ctx) { ctx.filter = 'blur(3px)'; disc(50, 50, 10, '#f00'); ctx.filter = 'none'; disc(100, 50, 10, '#f00'); }`);
    expect(ops.map((o) => o.kind)).toEqual(['picture', 'fill']);
    expect(ops[0]!.png!).toBeGreaterThan(50);
  }, 30000);
});

describe('words made of several layers', () => {
  const layered = () => {
    const layer = (more: object) => ({ className: 'PointText', content: 'SALE', fontSize: 40, ...more });
    const children = [layer({ fillColor: 'shade', strokeColor: 'shade', strokeWidth: 4 }), layer({ strokeColor: 'edge', strokeWidth: 4 }), layer({ fillColor: 'red' })] as Array<Record<string, unknown>>;
    return { data: { id: 'item_1', sameWords: true }, children };
  };
  const change = async (item: object, properties: Record<string, unknown>) => {
    const app = { getItemById: () => item, historyManager: { saveState() {} } };
    return await (new Function('app', 'paper', 'window', `return ${codeGenerator.generateModifyItem({ itemId: 'item_1', properties }).replace(/^(\s*\/\/[^\n]*\n)+/, '')}`))(app, {}, {}) as { success: boolean; layers: number; warning?: string };
  };
  it('change in every layer, with the colour on top and the edge where it is', async () => {
    const it = layered();
    expect(await change(it, { content: 'PARTY', fillColor: 'green', strokeColor: 'gold', fontSize: 80 })).toMatchObject({ success: true, layers: 3 });
    expect(it.children.map((c) => c.content)).toEqual(['PARTY', 'PARTY', 'PARTY']);
    expect(it.children.map((c) => c.fillColor)).toEqual(['shade', undefined, 'green']);
    expect(it.children.map((c) => c.strokeColor)).toEqual(['shade', 'gold', undefined]);
    expect(it.children.map((c) => [c.fontSize, c.strokeWidth])).toEqual([[80, 8], [80, 8], [80, undefined]]);
  });
});

describe('asking for it', () => {
  it('takes a picture that was drawn, and refuses a film and a change at once', async () => {
    expect(DrawInputSchema.safeParse({ editable: true }).success).toBe(false);
    expect(DrawInputSchema.safeParse({ from: 'a.png', editable: true, change: { a: 'b' } }).success).toBe(false);
    const dir = mkdtempSync(join(tmpdir(), 'pp-editable-'));
    try {
      useExportDir(dir);
      writeFileSync(join(dir, 'film.mp4'), 'x'); writeFileSync(join(dir, 'film.mp4.draw.js'), keptText('function draw() {}', { width: 100, height: 100, duration: 1, fps: 30 }));
      const r = await handleToolCall('pinepaper_draw', { from: 'film.mp4', editable: true }, { executeInBrowser: true, executionMode: 'puppeteer', browserController: { connected: true } as never });
      expect(r.isError).toBe(true); expect(JSON.stringify(r.content)).toContain('only a picture or a page');
    } finally { useExportDir(null); rmSync(dir, { recursive: true, force: true }); }
  });
  it('makes page code that parses', () => { for (const code of [buildEditableCode(), compareEditableCode()]) expect(() => new Function(`return ${code.trim()}`)).not.toThrow(); });
});
