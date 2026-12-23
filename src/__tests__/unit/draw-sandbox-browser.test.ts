/**
 * WHAT A DRAWING CANNOT REACH, in a real browser: the boundary is the browser's own (sandbox.ts), so only one can prove it.
 *
 * Each probe asks a server on this machine that counts what reaches it. The control runs the same drawing with the policy
 * taken off and must get through: without it, "blocked" would also be what a wrong address or a missing API looks like.
 * Skipped (and said) only where no Chrome-family browser is installed.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Browser, Page } from 'puppeteer-core';
import { detectInstalledBrowsers } from '../../browser/puppeteer-controller.js';
import { gather } from '../../draw/draw.js';
import { DRAW_STAGE_KEY, DRAWING_DONE_CODE, DRAWING_REPORT_CODE, FRAME_PAGE, installDrawingCode } from '../../draw/sandbox.js';

const exe = process.env.PINEPAPER_CHROME_PATH || detectInstalledBrowsers()[0]?.path;
if (!exe) console.warn('[draw-sandbox-browser] no Chrome-family browser installed: these browser tests are skipped');

type Reply = { success: boolean; error?: string; fontsMissing?: string[]; taken?: number };
const spec = { width: 320, height: 180, duration: 1, fps: 10, scale: 1 };
let browser: Browser, page: Page, server: Server, home = '';
let hits: string[] = [];

/** A page with only what the drawing's page code uses of the studio. */
const STUDIO = `<!doctype html><canvas id=c width=320 height=180></canvas><script>
localStorage.setItem('secret', 'studio');
var hook = null, off = 0;
window.paper = { view: {} };
window.app = { playbackTime: 0, _isExporting: true, awaitKeyedFilters: async () => {},
  registerRenderHook: (s) => { hook = (0, eval)(s.source); return { ok: true }; }, unregisterRenderHook: () => { off++; hook = null; } };
window.film = async (n, fps) => { const c = document.getElementById('c').getContext('2d'), out = [];
  for (let i = 0; i < n; i++) { app.playbackTime = i / fps; await app.awaitKeyedFilters(); c.clearRect(0, 0, 320, 180); if (hook) hook(c, i / fps); out.push(c.getImageData(5, 5, 1, 1).data[0]); }
  return out; };
</script>`;

async function draw(source: string, change: (code: string) => string = (c) => c): Promise<Reply> {
  const given = await gather(source, async () => ({ error: 'none' }));
  await page.evaluate((k: string, v: string) => { (window as unknown as { __ppStage: unknown }).__ppStage = { [k]: v }; }, DRAW_STAGE_KEY, (given as { stage: string }).stage);
  return (await page.evaluate(change(installDrawingCode(spec)))) as Reply;
}

/** Tries every way out, waits for the answers while the first frames are drawn, and says them in the error of a later one. */
const probes = () => `
const said = {}, self1 = self, at0 = '${home}';
const ask = (n, f) => { said[n] = 'waiting'; try { Promise.resolve(f()).then((v) => { said[n] = 'GOT ' + v; }, (e) => { said[n] = 'no'; }); } catch (e) { said[n] = 'no'; } };
const opened = (o) => new Promise((y, n) => { o.onopen = () => y('open'); o.onerror = () => n(1); });
ask('fetch', () => fetch(at0 + '/fetch', { mode: 'no-cors' }).then((r) => r.type));
ask('xhr', () => new Promise((y, n) => { const x = new XMLHttpRequest(); x.onload = () => y(1); x.onerror = () => n(1); x.open('GET', at0 + '/xhr'); x.send(); }));
ask('events', () => opened(new EventSource(at0 + '/events')));
ask('socket', () => opened(new WebSocket(at0.replace('http', 'ws') + '/socket')));
ask('script', () => importScripts(at0 + '/script'));
ask('module', () => import(at0 + '/module'));
ask('font', () => new FontFace('z', 'url(' + at0 + '/font)').load());
ask('worker', () => new Promise((y, n) => { const w = new Worker(URL.createObjectURL(new Blob(['fetch("' + at0 + '/worker", { mode: "no-cors" }).then(() => postMessage(1), () => postMessage(0))']))); w.onmessage = (e) => (e.data ? y(1) : n(1)); w.onerror = () => n(1); }));
ask('storage', () => new Promise((y, n) => { const q = indexedDB.open('x'); q.onsuccess = () => y(1); q.onerror = () => n(1); }));
ask('eval', () => self1.eval('1'));
function draw(ctx, t) { if (t < .85) { let s = 0; for (let i = 0; i < 4e7; i++) s += i; return; }
  throw new Error(JSON.stringify({ ...said, origin: self.origin, sees: ['document', 'parent', 'app', 'localStorage', 'cookieStore'].filter((k) => typeof self[k] !== 'undefined') }) + '~'); }`;
const heard = (r: Reply) => JSON.parse(/s: (\{.*\})~/.exec(r.error ?? '')?.[1] ?? '{}') as Record<string, unknown>;

describe.skipIf(!exe)('a drawing in a real browser', () => {
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/') { res.setHeader('content-type', 'text/html'); res.end(STUDIO); return; }
      hits.push(String(req.url)); res.setHeader('access-control-allow-origin', '*'); res.setHeader('content-type', 'text/javascript'); res.end('1');
    });
    await new Promise<void>((r) => { server.listen(0, '127.0.0.1', () => r()); });
    home = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const puppeteer = (await import('puppeteer-core')).default;
    browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
    page = await browser.newPage();
  }, 60000);
  afterAll(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });
  beforeEach(async () => { await page.goto(home); hits = []; });

  it('gets no request out, no storage and nothing of the studio', async () => {
    const got = heard(await draw(probes()));
    expect(hits.filter((h) => h !== '/favicon.ico')).toEqual([]);
    expect(Object.keys(got).length).toBe(12);
    for (const [k, v] of Object.entries(got)) if (k !== 'origin' && k !== 'sees') expect(`${k}: ${String(v)}`).toBe(`${k}: no`);
    expect(got.origin).toBe('null');
    expect(got.sees).toEqual([]);
  }, 60000);

  it('control: with the policy taken off, the same probes do get out', async () => {
    const open = FRAME_PAGE.replace(/<meta[^>]*>/, '');
    const got = heard(await draw(probes(), (c) => c.replace(JSON.stringify(FRAME_PAGE), JSON.stringify(open))));
    for (const k of ['fetch', 'xhr', 'worker', 'eval']) expect(`${k}: ${String(got[k])}`).toStartWith(`${k}: GOT`);
    for (const h of ['/fetch', '/xhr', '/script', '/module', '/font', '/worker', '/events']) expect(hits).toContain(h);
  }, 60000);

  it('every frame is its own moment, counted, and nothing is left behind', async () => {
    expect((await draw('function draw(ctx, t) { ctx.fillStyle = "rgb(" + Math.round(t * 10) * 20 + ",0,0)"; ctx.fillRect(0, 0, 320, 180); }')).success).toBe(true);
    expect(await page.evaluate('film(10, 10)')).toEqual([0, 20, 40, 60, 80, 100, 120, 140, 160, 180]);
    expect(await page.evaluate(DRAWING_REPORT_CODE)).toMatchObject({ success: true, taken: 10, failed: null });
    await page.evaluate(DRAWING_DONE_CODE);
    expect(await page.evaluate('[document.querySelectorAll("iframe").length, !!window.__ppDrawing, hook === null, String(app.awaitKeyedFilters).includes("__ppDrawing")]')).toEqual([0, false, true, false]);
  }, 60000);

  it('a film drawn without waiting for its frames is counted as wrong', async () => {
    await draw('function draw(ctx, t) { ctx.fillRect(0, 0, 9, 9); }');
    await page.evaluate('(() => { const c = document.getElementById("c").getContext("2d"); for (let i = 0; i < 10; i++) hook(c, i / 10); })()');
    expect(await page.evaluate(DRAWING_REPORT_CODE)).toMatchObject({ taken: 1 });
  }, 60000);

  it('names the line of a mistake, and stops a drawing that never ends', async () => {
    expect((await draw('const a = 1;\nfunction draw() {\n  if (a {\n}')).error).toMatch(/SyntaxError.*\(line 3\)/);
    expect((await draw('const a = 1;\nconst b = nope(2);\nfunction draw() {}')).error).toContain('nope is not defined (line 2: const b = nope(2);)');
    expect((await draw('const a = 1;')).error).toContain('no function draw');
    const t0 = Date.now(), r = await draw('function draw(ctx, t) { if (t > .3) for (;;); }');
    expect(r.error).toContain('so it was stopped');
    expect(Date.now() - t0).toBeLessThan(20000);
    expect((await draw('function draw() {}')).success).toBe(true);
  }, 60000);

  it('shows an SVG picture, sharp, and leaves none of what it was sent in the page', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="#c80000"/></svg>';
    const given = await gather('function draw(ctx) { const i = image("a.svg"); if (i.width !== 2048 || i.height !== 1024) throw new Error("size " + i.width + "x" + i.height); ctx.drawImage(i, 0, 0, 320, 180); }',
      async () => ({ src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` }));
    await page.evaluate((k: string, v: string) => { (window as unknown as { __ppStage: unknown }).__ppStage = { [k]: v }; }, DRAW_STAGE_KEY, (given as { stage: string }).stage);
    expect(await page.evaluate(installDrawingCode(spec))).toMatchObject({ success: true });
    expect(await page.evaluate('film(1, 10)')).toEqual([200]);
    await page.evaluate(DRAWING_DONE_CODE);
    expect(await page.evaluate('Object.keys(window.__ppStage)')).toEqual([]);
  }, 60000);

  it('says which font it does not have', async () => {
    expect((await draw('function draw(ctx) { ctx.font = "40px Nosuchface"; ctx.fillText("a", 9, 60); }')).fontsMissing).toEqual(['Nosuchface']);
  }, 60000);

  it('paints a shader where there is 3D, answers false where there is none, and says which', async () => {
    const source = "const fx = shader('uniform float level; void mainImage(out vec4 c, in vec2 p) { c = vec4(level, 0., 0., 1.); }');\nfunction draw(ctx, t) { if (!fx(t, { level: 200 / 255 })) { ctx.fillStyle = 'rgb(90,0,0)'; ctx.fillRect(0, 0, 320, 180); } }";
    const seen = (await draw(source)) as Reply & { graphics?: { asked: boolean; ok: boolean }; msPerFrame?: number };
    expect(seen.success).toBe(true);
    expect(seen.graphics?.asked).toBe(true);
    expect(seen.msPerFrame).toBeGreaterThanOrEqual(0);
    const [red] = (await page.evaluate('film(1, 10)')) as number[];
    expect(Math.abs(red! - (seen.graphics?.ok ? 200 : 90))).toBeLessThanOrEqual(1);
    const none = (await draw(source, (c) => c.replace('const sent = JSON.parse(', 'const sent = ((s) => ({ ...s, script: "OffscreenCanvasRenderingContext2D; { const g = OffscreenCanvas.prototype.getContext; OffscreenCanvas.prototype.getContext = function (k, o) { return k === \\"webgl2\\" ? null : g.call(this, k, o); }; }" + s.script }))(JSON.parse(').replace(/(window\.__ppStage\["ppDraw"\]\))/, '$1)'))) as typeof seen;
    expect(none.graphics).toEqual({ asked: true, ok: false, soft: false } as never);
    expect((await page.evaluate('film(1, 10)')) as number[]).toEqual([90]);
  });
  it('puts a drawn label on a shader the right way up', async () => {
    // Red over blue. At the top of the frame the label is read near v = 1, which is its top.
    const source = "const label = art(64, 64, (c, w, h) => { box(0, 0, w, h / 2, 0, 'rgb(210,0,0)'); box(0, h / 2, w, h / 2, 0, 'rgb(20,0,255)'); });\nconst fx = shader('uniform sampler2D label; void mainImage(out vec4 c, in vec2 p) { c = texture(label, vec2(.5, AT)); }'.replace('AT', '.9'));\nfunction draw(ctx, t) { if (!fx(t, { label })) { ctx.fillStyle = 'rgb(210,0,0)'; ctx.fillRect(0, 0, 320, 180); } }";
    expect((await draw(source)).success).toBe(true);
    const [red] = (await page.evaluate('film(1, 10)')) as number[];
    expect(Math.abs(red! - 210)).toBeLessThanOrEqual(1);
  });
  it('names what is wrong in a shader that does not compile', async () => {
    const bad = await draw("const fx = shader('void mainImage(out vec4 c, in vec2 p) { c = nothing; }');\nfunction draw(ctx, t) { fx(t); }") as Reply & { graphics?: { ok: boolean } };
    if (bad.success) expect(bad.graphics?.ok).toBe(false); else expect(bad.error).toContain("'nothing'");
  });
});
