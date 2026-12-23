import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatOf, gather, picturesNamed, readDrawing } from '../../draw/draw.js';
import { DRAW_FONTS, fontsFor } from '../../draw/fonts.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../index.js';
import { drawInstructions } from '../../draw/instructions.js';
import { KIT_NAMES, KIT_SOURCE } from '../../draw/kit.js';
import { DRAWING_REPORT_CODE, FRAME_PAGE, drawingFirstLine, installDrawingCode, workerScript } from '../../draw/sandbox.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { handleToolCall } from '../../tools/handlers.js';
import { serverInstructions } from '../../tools/server-instructions.js';
import { getToolsForToolkit } from '../../tools/toolkits.js';
import { DrawInputSchema } from '../../types/schemas.js';
import { safeFetchDeps } from '../../utils/safe-fetch.js';

const size = { width: 640, height: 360, duration: 2 };
const text = (r: { content?: Array<{ type: string; text?: string }> }) => r.content?.[0]?.text ?? '';

describe('the draw tool set', () => {
  it('lists the drawing tool and the way to every other tool, in short text', () => {
    const tools = getToolsForToolkit(PINEPAPER_TOOLS, 'draw');
    expect(tools.map((t) => t.name).sort()).toEqual(['pinepaper_draw', 'pinepaper_set_toolkit']);
    expect(JSON.stringify(tools).length).toBeLessThan(1600);
    expect(serverInstructions('draw')).toBe(drawInstructions());
    expect(drawInstructions().length).toBeLessThan(4096);
  });
  it('is not the default', () => {
    expect(getToolsForToolkit(PINEPAPER_TOOLS, 'minimal').some((t) => t.name === 'pinepaper_draw')).toBe(false);
  });
  it('documents every helper it ships, and ships every helper it documents', () => {
    const doc = drawInstructions();
    for (const n of KIT_NAMES) { expect(doc).toContain(n); expect(KIT_SOURCE).toContain(`const ${n} =`); }
  });
});

describe('starting on the draw tool set', () => {
  const connect = async (options: Record<string, unknown>) => {
    const server = await createServer(options as never);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'draw-default', version: '1.0.0' });
    await client.connect(b);
    const names = async () => (await client.listTools()).tools.map((t) => t.name);
    const set = async (args: Record<string, unknown>) => ((await client.callTool({ name: 'pinepaper_set_toolkit', arguments: args })).content as { text: string }[])[0]!.text;
    return { client, names, set };
  };
  const was = process.env.PINEPAPER_TOOLKIT;
  beforeEach(() => { delete process.env.PINEPAPER_TOOLKIT; });
  afterEach(() => { if (was === undefined) delete process.env.PINEPAPER_TOOLKIT; else process.env.PINEPAPER_TOOLKIT = was; });

  it('is where a session starts, except where there is no browser to draw in', async () => {
    const live = await connect({ browserMode: true, executionMode: 'puppeteer' });
    expect((await live.names()).sort()).toEqual(['pinepaper_draw', 'pinepaper_set_toolkit']);
    expect(live.client.getInstructions()).toBe(drawInstructions());
    const code = await connect({ browserMode: false, executionMode: 'code' });
    expect(await code.names()).not.toContain('pinepaper_draw');
    expect(await code.names()).toContain('pinepaper_agent_batch_execute');
  });

  it('hands over the instructions of the tools a session moves to, once', async () => {
    const s = await connect({ browserMode: true, executionMode: 'puppeteer' });
    expect(await s.set({ toolkit: 'minimal' })).toContain(serverInstructions('minimal'));
    expect((await s.names()).sort()).toEqual(getToolsForToolkit(PINEPAPER_TOOLS, 'minimal').map((t) => t.name).sort());
    expect(await s.set({ toolkit: 'lane' })).not.toContain(serverInstructions('lane'));
    expect(await s.set({ toolkit: 'draw' })).toContain('Toolkit: draw');
  });

  it('brings the scene tools along when a group is loaded, each listed once', async () => {
    const s = await connect({ browserMode: true, executionMode: 'puppeteer' });
    expect(await s.set({ load: ['map'] })).toContain(serverInstructions('minimal'));
    const names = await s.names();
    for (const n of ['pinepaper_draw', 'pinepaper_map', 'pinepaper_agent_batch_execute', 'pinepaper_agent_export']) expect(names).toContain(n);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('what a drawing may read', () => {
  let dir: string; let was: string | undefined;
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'pp-draw-'))); was = process.env.PINEPAPER_EXPORT_DIR; process.env.PINEPAPER_EXPORT_DIR = dir; });
  afterEach(() => { if (was === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = was; rmSync(dir, { recursive: true, force: true }); });
  it('reads scene.js from the export folder, or the code it is given', async () => {
    writeFileSync(join(dir, 'scene.js'), 'function draw() {}');
    expect(await readDrawing(DrawInputSchema.parse(size))).toEqual({ source: 'function draw() {}' });
    expect(await readDrawing(DrawInputSchema.parse({ ...size, code: 'x' }))).toEqual({ source: 'x' });
  });
  it('refuses a file outside the allowed folders', async () => {
    for (const file of ['/etc/hosts', '../../etc/hosts']) expect(await readDrawing(DrawInputSchema.parse({ ...size, file }))).toHaveProperty('error');
  });
  it('sends only pictures it could read', async () => {
    const got = await gather('image("a.png")', async () => ({ src: 'data:image/png;base64,QUJD' }));
    expect(JSON.parse((got as { stage: string }).stage).pictures).toEqual([{ name: 'a.png', bytes: 'QUJD' }]);
    expect(await gather('image("a.png")', async () => ({ src: 'data:text/plain;base64,QUJD' }))).toHaveProperty('error');
    expect(await gather('image("a.png")', async () => ({ error: 'outside' }))).toEqual({ error: 'outside' });
  });
  it('finds the pictures a drawing names', () => {
    expect(picturesNamed('image("a.png");image( \'b/c.jpg\' );image(name);image("a.png")')).toEqual(['a.png', 'b/c.jpg']);
  });
});

describe('the fonts a drawing is given', () => {
  const real = safeFetchDeps.trusted; let asked: string[];
  beforeEach(() => { asked = []; safeFetchDeps.trusted = (async (u: URL) => { asked.push(String(u)); return new Response(new Uint8Array(2000)); }) as typeof real; });
  afterEach(() => { safeFetchDeps.trusted = real; });
  it('asks only for listed families, never for anything else the drawing says', async () => {
    const got = await fontsFor('ctx.font = "80px Bungee"; ctx.font = "80px https://example.com/x"; ctx.font = "9px Secret Face"');
    expect(got.map((f) => f.family)).toEqual(['Bungee']);
    expect(asked).toEqual(['https://pinepaper.studio/fonts/fontsource/bungee/files/bungee-latin-400-normal.woff']);
  });
  it('asks for nothing offline', async () => {
    process.env.PINEPAPER_OFFLINE = '1';
    try { expect(await fontsFor('Bangers')).toEqual([]); expect(asked).toEqual([]); } finally { delete process.env.PINEPAPER_OFFLINE; }
  });
  it('lists each family with real weights', () => {
    for (const w of Object.values(DRAW_FONTS)) expect(w.every((n) => n % 100 === 0)).toBe(true);
  });
});

describe('where a drawing runs', () => {
  it('is a frame with an origin of its own and a policy that allows no request', () => {
    const page = installDrawingCode({ ...size, fps: 30, scale: 1 });
    expect(page).toContain("setAttribute('sandbox', 'allow-scripts')");
    expect(page).not.toContain('allow-same-origin');
    expect(FRAME_PAGE).toContain("default-src 'none'");
    expect(FRAME_PAGE).not.toMatch(/connect-src|img-src|font-src|https?:/);
  });
  it('never puts the drawing in the studio page, and turns no text into code anywhere', () => {
    const page = installDrawingCode({ ...size, fps: 30, scale: 1 }), script = workerScript('const SECRET = 1;\nfunction draw() {}');
    expect(page).toContain('window.__ppStage');
    for (const text of [page, script]) expect(text).not.toMatch(/\beval\s*\(|new Function|importScripts/);
    expect(FRAME_PAGE).not.toContain('unsafe-eval');
    new Function(`return ${page.replace(/;$/, '').replace(/\(\)$/, '')}`);
    new Function(script); new Function(`return ${DRAWING_REPORT_CODE}`);
  });
  it('knows which line of the script is the first of the drawing', () => {
    const script = workerScript('const SECRET = 1;\nfunction draw() {}');
    expect(script.split('\n')[drawingFirstLine(script) - 1]).toBe('const SECRET = 1;');
  });
  it('redraws the view when a frame arrives, so no frame shows the one before it', () => {
    expect(installDrawingCode({ ...size, fps: 30, scale: 1 })).toContain('_needsUpdate = true');
  });
});

describe('the helpers', () => {
  type Kit = Record<(typeof KIT_NAMES)[number], (...a: never[]) => unknown>;
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, { get: (t, k) => t[k as string] ?? ((...a: unknown[]) => { calls.push(`${String(k)}(${a.join(',')})`); return { width: 5000, addColorStop: () => {} }; }), set: (t, k, v) => { t[k as string] = v; return true; } });
  const kit = new Function('cx', 'frame', 'random', `${KIT_SOURCE}; return { ${KIT_NAMES.join(', ')} };`)(ctx, { width: 1000, height: 500 }, () => 0.5) as Kit;
  const f = kit as unknown as Record<string, (...a: unknown[]) => unknown>;
  it('bends a limb so both parts keep their length, and never fails out of reach', () => {
    const [x, y] = f.ik([0, 0], [0, 100], 60, 70, 1) as number[];
    expect(Math.hypot(x, y)).toBeCloseTo(60, 3); expect(Math.hypot(x, y - 100)).toBeCloseTo(70, 3);
    for (const v of f.ik([0, 0], [0, 900], 60, 70) as number[]) expect(Number.isFinite(v)).toBe(true);
    for (const v of f.ik([0, 0], [0, 0], 60, 70) as number[]) expect(Number.isFinite(v)).toBe(true);
  });
  it('eases from 0 to 1 and holds outside', () => {
    for (const n of ['smooth', 'out', 'back']) { expect(f[n](-1)).toBeCloseTo(0, 6); expect(f[n](0)).toBeCloseTo(0, 6); expect(f[n](1)).toBeCloseTo(1, 6); expect(f[n](9)).toBeCloseTo(1, 6); }
    expect(f.prog(2, 1, 3)).toBe(0.5); expect(f.wrap(-1, 10)).toBe(9); expect(f.rnd(2, 4)).toBe(3);
  });
  it('takes the space between letters in pixels, and shrinks it with the words', () => {
    f.say('A', 500, 100, 200, '#fff', { space: 4, fit: false });
    expect((ctx as { letterSpacing: string }).letterSpacing).toBe('4px');
    f.say('A', 500, 100, 200, '#fff', { space: 4 });
    expect(parseFloat((ctx as { letterSpacing: string }).letterSpacing)).toBeCloseTo(4 * 920 / 5000, 6);
  });
  it('shrinks words that would leave the frame', () => {
    calls.length = 0;
    expect(f.say('LONG', 500, 100, 200, '#fff')).toBeCloseTo(920, 6);
    expect(String((ctx as { font: string }).font)).toContain('36.8px');
  });
});

describe('pinepaper_draw', () => {
  it('names what is wrong before it opens a browser', async () => {
    expect(formatOf('a.MP4')).toBe('mp4'); expect(formatOf('a.png')).toBe(null);
    const bad = await handleToolCall('pinepaper_draw', { ...size, code: 'x', output: 'a.png' }, { executionMode: 'puppeteer' });
    expect(bad.isError).toBe(true); expect(text(bad as never)).toContain('.mp4, .webm or .gif');
    const mode = await handleToolCall('pinepaper_draw', { ...size, code: 'x' }, { executionMode: 'code' });
    expect(mode.isError).toBe(true);
    expect((await handleToolCall('pinepaper_draw', { ...size, code: 'x', file: 'y' }, { executionMode: 'puppeteer' })).isError).toBe(true);
  });
});
