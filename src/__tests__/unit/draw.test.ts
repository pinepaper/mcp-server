import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { draftOf, filmsKept, formatOf, gather, paintScale, readDrawing, newerVersion, refreshWorkingCopy } from '../../draw/draw.js';
import { jpegSize, pdfOfPicture } from '../../draw/page.js';
import { changeDrawing, changeText, keptPath, keptText, madeAs, picturesNamed, quotedIn, wordsAndColours } from '../../draw/source.js';
import { DRAW_FONT_ITALICS, DRAW_FONTS, fontsFor } from '../../draw/fonts.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../index.js';
import { drawInstructions } from '../../draw/instructions.js';
import { KIT_NAMES, KIT_SOURCE } from '../../draw/kit.js';
import { DRAWING_DONE_CODE, DRAWING_REPORT_CODE, FRAME_PAGE, SVG_LIMIT_MS, drawingFirstLine, installDrawingCode, workerScript } from '../../draw/sandbox.js';
import { PINEPAPER_TOOLS, asLoaded, getToolsForVerbosity } from '../../tools/definitions.js';
import { handleToolCall } from '../../tools/handlers.js';
import { deviceNotes, DRAWN_MP4_QUALITY, HOSTED_CHOICE, renderDisciplineNote, tooSlow } from '../../draw/limits.js';
import { pacingFaults, readWords, STILL_SHARE, visibleWords } from '../../draw/words.js';
import { serverInstructions } from '../../tools/server-instructions.js';
import { getToolsForToolkit } from '../../tools/toolkits.js';
import { DrawInputSchema } from '../../types/schemas.js';
import { safeFetchDeps } from '../../utils/safe-fetch.js';

const LISTED = ['pinepaper_agent_batch_execute', 'pinepaper_agent_export', 'pinepaper_draw', 'pinepaper_export_scene', 'pinepaper_set_toolkit'];
const size = { width: 640, height: 360, duration: 2 };
const text = (r: { content?: Array<{ type: string; text?: string }> }) => r.content?.[0]?.text ?? '';

describe('the draw tool set', () => {
  it('lists the drawing tool and the way to every other tool, in short text', () => {
    const tools = getToolsForToolkit(PINEPAPER_TOOLS, 'draw');
    expect(tools.map((t) => t.name).sort()).toEqual(LISTED);
    expect(JSON.stringify(tools.filter((t) => /_draw$|_set_toolkit$/.test(t.name))).length).toBeLessThan(4500);
    // What every session pays before its first message.
    expect(JSON.stringify(tools).length).toBeLessThan(15_500);
    // Every property of the upgraded draw/toolkit/export/save schemas has a non-empty description.
    for (const name of ['pinepaper_draw', 'pinepaper_set_toolkit', 'pinepaper_agent_export', 'pinepaper_export_scene']) {
      const props = (tools.find((t) => t.name === name)?.inputSchema?.properties ?? {}) as Record<string, { description?: unknown }>;
      const missing = Object.entries(props).filter(([, spec]) => typeof spec?.description !== 'string' || spec.description.trim().length === 0).map(([k]) => k);
      expect(missing, `${name} missing property descriptions`).toEqual([]);
    }
    // Each says when it is the one to use, and names only tools that are listed too.
    const text = (n: string) => tools.find((t) => t.name === n)!.description!;
    expect(text('pinepaper_agent_batch_execute')).toMatch(/^For something the person will keep changing/);
    expect(text('pinepaper_export_scene')).toContain('{full:true, name}');
    for (const t of tools) for (const n of JSON.stringify(t).match(/pinepaper_[a-z_]+/g) ?? []) expect(LISTED, `${t.name} -> ${n}`).toContain(n);
    expect(serverInstructions('draw')).toBe(drawInstructions());
    expect(drawInstructions().length).toBeLessThan(4096);
    // A wish without details is made and not asked back about; what is not known is left open and not made up.
    expect(drawInstructions()).toMatch(/vague wish.*Do not ask.*say what you assumed.*blank to fill/s);
    const prevExport = process.env.PINEPAPER_EXPORT_DIR;
    process.env.PINEPAPER_EXPORT_DIR = '/' + 'd'.repeat(120);
    try {
      const longDoc = drawInstructions();
      expect(longDoc.length).toBeLessThan(4096);
      expect(longDoc).toContain('PINEPAPER_ALLOW_LOCAL_FILES=1');
      expect(longDoc).not.toContain('cat >');
      expect(longDoc).not.toContain('with sed');
    } finally {
      if (prevExport === undefined) delete process.env.PINEPAPER_EXPORT_DIR;
      else process.env.PINEPAPER_EXPORT_DIR = prevExport;
    }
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
    expect((await live.names()).sort()).toEqual(LISTED);
    expect(live.client.getInstructions()).toBe(drawInstructions());
    const code = await connect({ browserMode: false, executionMode: 'code' });
    expect(await code.names()).not.toContain('pinepaper_draw');
    expect(await code.names()).toContain('pinepaper_agent_batch_execute');
  });

  it('keeps the way back on the list wherever a session moves', async () => {
    const live = await connect({ browserMode: true, executionMode: 'puppeteer' });
    for (const toolkit of ['starter', 'edit', 'map']) {
      await live.set({ toolkit });
      expect((await live.names()).filter((n) => n === 'pinepaper_set_toolkit'), toolkit).toHaveLength(1);
    }
    await live.set({ toolkit: 'draw' });
    expect((await live.names()).sort()).toEqual(LISTED);
  });
  it('hands over the instructions of the tools a session moves to, once', async () => {
    const s = await connect({ browserMode: true, executionMode: 'puppeteer' });
    expect(await s.set({ toolkit: 'minimal' })).toContain(serverInstructions('minimal'));
    expect((await s.names()).sort()).toEqual(getToolsForToolkit(PINEPAPER_TOOLS, 'minimal').map((t) => t.name).sort());
    expect(await s.set({ toolkit: 'lane' })).not.toContain(serverInstructions('lane'));
    expect(await s.set({ toolkit: 'draw' })).toContain('Toolkit: draw');
  });

  it('tells how to draw when the drawing tool is loaded into another set, once', async () => {
    const s = await connect({ browserMode: true, executionMode: 'puppeteer', toolkit: 'core' });
    expect(s.client.getInstructions()).toContain('{load: ["pinepaper_draw"]}');
    expect(await s.set({ load: ['pinepaper_draw'] })).toContain(drawInstructions());
    expect(await s.names()).toContain('pinepaper_draw');
    expect(await s.set({ load: ['pinepaper_draw'] })).not.toContain(drawInstructions());
  });

  it('brings a few scene tools along when a group is loaded, each listed once, and keeps one way of working', async () => {
    const s = await connect({ browserMode: true, executionMode: 'puppeteer' });
    const said = await s.set({ load: ['map'] });
    expect(said).toContain('Everything you were told about drawing still holds');
    // The client was told how to draw at the start. A second way of working would contradict it.
    expect(said).not.toMatch(/NEVER load|python3|HTML\/CSS/);
    const names = await s.names();
    for (const n of ['pinepaper_draw', 'pinepaper_map', 'pinepaper_agent_batch_execute', 'pinepaper_agent_export', 'pinepaper_browser_screenshot']) expect(names).toContain(n);
    for (const n of ['pinepaper_export_store', 'pinepaper_agent_start_job', 'pinepaper_browser_connect', 'pinepaper_set_canvas_size']) expect(names).not.toContain(n);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeLessThan(18);
    // A tool of the spare ones still comes when it is asked for, and sound says where its file goes.
    await s.set({ load: ['browser'] });
    expect(await s.names()).toContain('pinepaper_browser_connect');
    expect(await s.set({ load: ['sound'] })).toContain('takes that file as audio');
  });
  it('tells the arguments of a loaded tool in whole phrases', () => {
    const maps = getToolsForToolkit(getToolsForVerbosity('compact'), 'draw', ['map']).filter((t) => t.name.startsWith('pinepaper_map'));
    const cut = (tools: unknown) => JSON.stringify(tools).split('…"').length - 1;
    expect(cut(maps)).toBeGreaterThan(5);
    expect(cut(maps.map(asLoaded))).toBeLessThan(2);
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
  it('passes over pictures named in comments and in other strings', async () => {
    const source = '// image("https://example.com/a.png")\n/* image("b.png") */\nconst s = "image(\'c.png\')", r = /image("d.png")/;\nfunction draw(ctx) { ctx.drawImage(image(`e.png`), 0, 0); }';
    expect(picturesNamed(source)).toEqual(['e.png']);
    const asked: string[] = [];
    await gather(source.replace('e.png', 'https://example.com/e.png'), async (p) => { asked.push(p); return { src: 'data:image/png;base64,QUJD' }; });
    expect(asked).toEqual(['https://example.com/e.png']);
  });
  it('finds a photo named in a folder that lies beside the film', async () => {
    const ask = (path: string) => Promise.resolve(path === join(dir, 'photo.png') ? { src: 'data:image/png;base64,AAAA' } : { error: `could not read ${path}` });
    expect('stage' in await gather('const p = image("assets/photo.png"); function draw() {}', ask)).toBe(true);
    expect(await gather('const p = image("assets/none.png"); function draw() {}', ask)).toEqual({ error: `could not read ${join(dir, 'assets/none.png')}` });
  });
  it('hands an SVG over as one, with a size', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"/>').toString('base64');
    const got = await gather('image("a.svg")', async () => ({ src: `data:image/svg+xml;base64,${svg}` }));
    const [p] = JSON.parse((got as { stage: string }).stage).pictures;
    expect(p.svg).toBe(true);
    expect(Buffer.from(p.bytes, 'base64').toString()).toContain('width="400" height="100"');
  });
  it('finds the pictures a drawing names', () => {
    expect(picturesNamed('image("a.png");image( \'b/c.jpg\' );image(name);image("a.png")')).toEqual(['a.png', 'b/c.jpg']);
  });
});

describe('changing a kept drawing', () => {
  const source = `// Fair, in red "#ff0000"
const Fair = 'Fair', bg = "#FF0000", re = /["'\`]/, n = 4 / 2 / 1;
function draw(ctx, t) { say("Harvest\\nFair", 1, 2); say('It\\'s Fairness', 1, 2); say(\`Day \${t > 1 ? "Fair" : '#ff0000'} of Fair\`, 1, 2); }`;
  it('changes the strings and nothing else', () => {
    const got = changeText(source, { Fair: "Winter's `${x}` \"Markt\"\nzwei", '#ff0000': '#00aa77' });
    expect(got.counts).toEqual({ Fair: 4, '#ff0000': 2 });
    expect(got.source.split('\n')[0]).toBe(source.split('\n')[0]);
    expect(got.source).toContain('const Fair = ');
    expect(got.source).toContain('Fairness');
    expect(got.source).toContain('bg = "#00aa77"');
    const heard: string[] = [];
    new Function('say', `${got.source}; draw(null, 0); draw(null, 2);`)((s: string) => heard.push(s));
    const fair = "Winter's `${x}` \"Markt\"\nzwei";
    expect(heard).toEqual([`Harvest\n${fair}`, "It's Fairness", `Day #00aa77 of ${fair}`, `Harvest\n${fair}`, "It's Fairness", `Day ${fair} of ${fair}`]);
  });
  it('swaps two colours, and takes the longer of two names', () => {
    expect(changeText('["#111111","#222222"]', { '#111111': '#222222', '#222222': '#111111' }).source).toBe('["#222222","#111111"]');
    expect(changeText('["Night Tour","Night"]', { Night: 'Day', 'Night Tour': 'Walk' }).source).toBe('["Walk","Day"]');
    expect(changeText('["Été","1.50 (new)"]', { 'Été': 'Hiver', '1.50 (new)': '2-3' }).source).toBe('["Hiver","2-3"]');
  });
  it('changes a piece of code that is there once, with words in the same call', () => {
    const film = `const NAME = 'Ashvale';\nfunction draw(ctx, t) {\n say('Ashvale', -5, -30, 58, '#fff');\n say(NAME, lerp(80, 120, t), 9, 40, '#ffffff');\n}`;
    const got = changeDrawing(film, { "say('Ashvale', -5, -30, 58": "say('Ashvale', 0, -30, 43", Ashvale: 'Norworth "say(NAME, lerp"', 'lerp(80, 120, t), 9': 'lerp(80, 300, t), 9', '#ffffff': '#00aa77', "'#fff');\n": "'#fff');\n disc(1, 2, 3, '#ffffff');\n" });
    expect(got).toEqual({
      source: `const NAME = 'Norworth "say(NAME, lerp"';\nfunction draw(ctx, t) {\n say('Ashvale', 0, -30, 43, '#fff');\n disc(1, 2, 3, '#ffffff');\n say(NAME, lerp(80, 300, t), 9, 40, '#00aa77');\n}`,
      counts: { "say('Ashvale', -5, -30, 58": 1, 'lerp(80, 120, t), 9': 1, "'#fff');\n": 1, Ashvale: 1, '#ffffff': 1 },
    });
  });
  it('refuses code that is not there, is there twice, or meets another change, and never takes a plain word for code', () => {
    const film = 'const sun = 1; disc(1,2,3); disc(1,2,3); say("Hello", sun, 2);';
    const said = (change: Record<string, string>) => (changeDrawing(film, change) as { error: string }).error;
    expect(said({ 'disc(1,2,4)': 'x' })).toContain('Not in this drawing');
    expect(said({ 'disc(1,2,3)': 'x' })).toContain('2 times');
    expect(said({ 'const sun = 1;': 'x', '= 1; disc': 'y' })).toContain('send them as one');
    for (const word of ['sun', 'const sun', '1']) expect(said({ [word]: 'moon' })).toContain('Not in this drawing');
  });
  it('says how often each was found, so an absent one is known', () => {
    expect(changeText('"a"', { Absent: 'x' })).toEqual({ source: '"a"', counts: { Absent: 0 } });
  });
  it('lists what a viewer reads and the colours, not fonts, settings or files', () => {
    expect(wordsAndColours('font = "700 54px Poppins"; f("Poppins", "round", "Harvest", "19 March", "#Ff0", "rgba(1,2,3,.5)", "a.png", "Georgia, serif", "$49")'))
      .toEqual({ words: ['Harvest', '19 March', '$49'], colours: ['#Ff0', 'rgba(1,2,3,.5)'] });
  });
  it('reads a drawing in linear time', () => {
    for (const s of ['`${'.repeat(60000), '/'.repeat(190000), '"\\'.repeat(60000), 'image('.repeat(30000)]) { const t0 = Date.now(); quotedIn(s); picturesNamed(s); expect(Date.now() - t0).toBeLessThan(1500); }
  });
  it('keeps how it was filmed in the first line, once', () => {
    const made = { width: 10, height: 20, duration: 3, fps: 30 };
    const once = keptText('function draw() {}', made);
    expect(madeAs(once)).toEqual(made);
    expect(keptText(once, { ...made, fps: 60 }).match(/pinepaper_draw/g)).toHaveLength(1);
    // The note for a person is there once however often the drawing is made again, and is no part of its words.
    const again = keptText(keptText(once, made).replace(/\n/g, '\r\n'), made);
    expect(again).toBe(once); expect(again.match(/github\.com\/pinepaper\/mcp-server/g)).toHaveLength(1);
    expect(wordsAndColours(once)).toEqual({ words: [], colours: [] }); expect(changeText(once, { PinePaper: 'x' }).counts).toEqual({ PinePaper: 0 });
    expect(madeAs('function draw() {}')).toEqual({});
    expect(keptPath('a/b.mp4')).toBe('a/b.mp4.draw.js'); expect(keptPath('b.mp4.draw.js')).toBe('b.mp4.draw.js');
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
    for (const [fam, w] of Object.entries(DRAW_FONT_ITALICS)) {
      expect(DRAW_FONTS[fam]).toBeDefined();
      expect(w.every((n) => n % 100 === 0)).toBe(true);
    }
  });
  it('fetches true italic faces only when a drawing mentions italic', async () => {
    const plain = await fontsFor('ctx.font = "72px Fraunces"');
    expect(plain.every((f) => f.style !== 'italic')).toBe(true);
    expect(asked.some((u) => u.includes('-italic.woff') || u.includes('ital,wght@1,'))).toBe(false);
    const withItalic = await fontsFor('say("hello", 10, 10, 60, "#111", { font: "Instrument Serif", italic: true })');
    expect(withItalic.some((f) => f.family === 'Instrument Serif' && f.style === 'italic')).toBe(true);
    expect(asked.some((u) => u.includes('instrument-serif-latin-400-italic.woff'))).toBe(true);
  });
  it('supports italic styling in the drawing say helper', () => {
    expect(KIT_SOURCE).toContain("o.italic ? 'italic' : (o.style || '')");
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
    const page = installDrawingCode({ ...size, fps: 30, scale: 1 });
    expect(page).toContain('_needsUpdate = true');
    expect(page).toContain(`took over ' + ${SVG_LIMIT_MS} / 1000 + ' s`);
    expect(page).toContain('clearTimeout(timer)');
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
  it('takes a gradient and a placed part in the other common orders', () => {
    const stops: unknown[] = [], was = (ctx as Record<string, unknown>).createLinearGradient;
    (ctx as Record<string, unknown>).createLinearGradient = () => ({ addColorStop: (...a: unknown[]) => stops.push(a) });
    const said = (...a: unknown[]) => { stops.length = 0; f.grad(0, 0, 0, 9, ...a); return stops.slice(); };
    expect(said('#a', '#b', '#c')).toEqual([[0, '#a'], [.5, '#b'], [1, '#c']]);
    expect(said(0, '#a', .3, '#b')).toEqual([[0, '#a'], [.3, '#b']]);
    expect(said([0, '#a'], [.3, '#b'])).toEqual([[0, '#a'], [.3, '#b']]);
    (ctx as Record<string, unknown>).createLinearGradient = was;
    const placed = (...a: unknown[]) => { calls.length = 0; let ran = 0; f.at(1, 2, ...a, () => { ran++; }); return [ran, ...calls.filter((c) => /^(rotate|scale)/.test(c))]; };
    expect(placed(.5, 2)).toEqual([1, 'rotate(0.5)', 'scale(2,2)']); expect(placed(.5)).toEqual([1, 'rotate(0.5)', 'scale(1,1)']);
    expect(placed()).toEqual([1, 'rotate(0)', 'scale(1,1)']); expect(placed(1)).toEqual([1, 'rotate(0)', 'scale(1,1)']); expect(placed([-1, 1])).toEqual([1, 'rotate(0)', 'scale(-1,1)']);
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

describe('a page to print', () => {
  it('has its true paper size, and its cross-reference table points at its objects', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 17, 8, 0x0c, 0xe4, 0x09, 0xf6, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
    expect(jpegSize(jpeg)).toEqual({ width: 2550, height: 3300, channels: 3 });
    const pdf = pdfOfPicture(jpeg, 816, 1056).toString('latin1');
    expect(pdf).toContain('/MediaBox [0 0 612 792]'); expect(pdf).toContain('/Width 2550 /Height 3300');
    const at = [...pdf.matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    expect(at.map((n) => pdf.slice(n, n + 7))).toEqual([1, 2, 3, 4, 5].map((n) => `${n} 0 obj`));
    expect(pdf.slice(Number(/startxref\n(\d+)/.exec(pdf)![1])).startsWith('xref')).toBe(true);
    expect(() => pdfOfPicture(Buffer.from('no picture'), 816, 1056)).toThrow();
  });
  it('is painted sharper than its size, and a picture is not', () => {
    expect(paintScale('pdf', 816, 1056) * 1056).toBeGreaterThanOrEqual(3000);
    expect(paintScale('png', 1080, 1350)).toBe(1); expect(paintScale('mp4', 1280, 720)).toBe(1);
  });
});

describe('a draft of a film', () => {
  it('is half the size in even numbers, with fewer frames, and never more frames than the film', () => {
    expect(draftOf(1080, 1920, 30)).toEqual({ scale: 0.5, width: 540, height: 960, fps: 15 });
    expect(draftOf(1082, 722, 12)).toEqual({ scale: 0.5, width: 542, height: 362, fps: 12 });
  });
  it('is not for a picture', async () => {
    expect(DrawInputSchema.safeParse({ from: 'a.png', editable: true, draft: true }).success).toBe(false);
    expect(DrawInputSchema.safeParse({ from: 'a.mp4', draft: true, change: { a: 'b' } }).success).toBe(true);
  });
});

describe('pinepaper_draw', () => {
  it('names what is wrong before it opens a browser', async () => {
    expect(formatOf('a.MP4')).toBe('mp4'); expect(formatOf('a.png')).toBe('png'); expect(formatOf('a.svg')).toBe(null);
    const bad = await handleToolCall('pinepaper_draw', { ...size, code: 'x', output: 'a.svg' }, { executionMode: 'puppeteer' });
    expect(bad.isError).toBe(true); expect(text(bad as never)).toContain('.mp4, .webm or .gif');
    const mode = await handleToolCall('pinepaper_draw', { ...size, code: 'x' }, { executionMode: 'code' });
    expect(mode.isError).toBe(true);
    expect((await handleToolCall('pinepaper_draw', { ...size, code: 'x', file: 'y' }, { executionMode: 'puppeteer' })).isError).toBe(true);
  });

  describe('with a studio', () => {
    let dir: string; let was: string | undefined;
    beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'pp-draw-'))); was = process.env.PINEPAPER_EXPORT_DIR; process.env.PINEPAPER_EXPORT_DIR = dir; });
    afterEach(() => { if (was === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = was; rmSync(dir, { recursive: true, force: true }); });
    /** A studio that answers by what it is asked, and lists what it was asked. */
    const studio = (scene: Record<string, unknown>, doc: Record<string, unknown> = { success: true, json: '{"kind":"pinepaper.project"}', unserialized: [] }, back: Record<string, unknown> = { success: true }) => {
      const asked: string[] = [];
      const controller = { connected: true, executeCode: async (code: string) => {
        const is = (s: string) => code.includes(s);
        const [name, result] = is('listRenderHooks().length') ? ['look', scene] : is('captureProjectDocument') ? ['keep', doc] : is('loadProjectDocument') ? ['back', back]
          : is('Clear all items') ? ['clear', { success: true }] : is('__ppDrawWaits = null') ? ['draw', { success: false, error: 'stop here' }] : is('__ppDrawWaits()') ? ['done', { success: true }] : ['other', { success: true }];
        asked.push(name as string); return { success: true, result };
      } };
      return { asked, options: { executionMode: 'puppeteer', executeInBrowser: true, browserController: controller } as never };
    };
    const call = { ...size, code: 'function draw() {}' };

    it('puts an open scene back, also when the drawing fails', async () => {
      const s = studio({ success: true, open: true, media: 0 });
      const r = await handleToolCall('pinepaper_draw', call, s.options);
      expect(text(r as never)).toContain('stop here');
      expect(s.asked.filter((a) => a !== 'other')).toEqual(['look', 'keep', 'clear', 'draw', 'done', 'back']);
    });
    it('keeps nothing when nothing is open', async () => {
      const s = studio({ success: true, open: false, media: 0 });
      await handleToolCall('pinepaper_draw', call, s.options);
      expect(s.asked).not.toContain('keep'); expect(s.asked).not.toContain('back'); expect(s.asked).toContain('clear');
    });
    it('films an MP4 at one fixed quality, and leaves the other kinds as they are', async () => {
      for (const [output, fixed] of [['a.mp4', true], ['a.webm', false], ['a.png', false]] as const) {
        const sent: string[] = [], s = studio({ success: true, open: false, media: 0 });
        const c = (s.options as unknown as { browserController: { executeCode: (code: string) => Promise<unknown> } }).browserController, was = c.executeCode;
        c.executeCode = async (code: string) => { sent.push(code); return code.includes('__ppDrawWaits = null') ? { success: true, result: { success: true, msPerFrame: 1 } } : was(code); };
        await handleToolCall('pinepaper_draw', { width: 640, height: 360, ...(output.endsWith('png') ? {} : { duration: 1 }), code: 'function draw() {}', output }, s.options);
        expect(sent.some((code) => code.includes(`"quantizer":${DRAWN_MP4_QUALITY}`)), output).toBe(fixed);
      }
    });
    it('gives an empty page its size and colour back, also when the drawing fails', async () => {
      const sent: string[] = [];
      const s = studio({ success: true, open: false, media: 0, page: { width: 1920, height: 1080, color: 'rgb(250, 250, 240)' } });
      const c = (s.options as unknown as { browserController: { executeCode: (code: string) => Promise<unknown> } }).browserController, was = c.executeCode;
      c.executeCode = async (code: string) => { sent.push(code); return was(code); };
      await handleToolCall('pinepaper_draw', call, s.options);
      const last = sent.filter((x) => x.includes('setCanvasSize')).at(-1)!;
      expect(last).toContain('1920'); expect(last).toContain('rgb(250, 250, 240)');
      expect(sent.indexOf(last)).toBeGreaterThan(sent.findIndex((x) => x.includes('__ppDrawWaits()')));
    });
    it('puts the clock back to the start, where the next still is taken', async () => {
      let at = 1.9;
      const page = { app: { setPlaybackTime: (t: number) => { at = t; } }, window: {} };
      expect(new Function('app', 'window', `return ${DRAWING_DONE_CODE}`)(page.app, page.window)).toEqual({ success: true });
      expect(at).toBe(0);
    });
    it('clears nothing it could not put back', async () => {
      for (const s of [studio({ success: true, open: true, media: 1 }), studio({ success: true, open: true, media: 0 }, { success: false, error: 'x' }), studio({ success: true, open: true, media: 0 }, { success: true, json: '{}', unserialized: ['hook'] })]) {
        const r = await handleToolCall('pinepaper_draw', call, s.options);
        expect(r.isError).toBe(true); expect(text(r as never)).toContain('nothing was drawn'); expect(s.asked).not.toContain('clear');
      }
    });
    it('saves the scene to a file when the studio refuses it back', async () => {
      const s = studio({ success: true, open: true, media: 0 }, undefined, { success: false, error: 'refused' });
      const r = await handleToolCall('pinepaper_draw', call, s.options);
      const last = (r.content!.at(-1) as { text: string }).text;
      expect(readFileSync(/saved in (.*?\.json)/.exec(last)![1], 'utf8')).toBe('{"kind":"pinepaper.project"}');
    });
    it('finds the film made last, by its drawing, and names the older ones', async () => {
      const s = studio({ success: true, open: false, media: 0 }), made = { width: 640, height: 360, duration: 2, fps: 30 };
      expect(text(await handleToolCall('pinepaper_draw', { from: 'latest' }, s.options) as never)).toContain('No film with its drawing');
      mkdirSync(join(dir, 'ads'));
      for (const [film, at] of [['old.mp4', 100], ['ads/new.mp4', 300], ['mid.mp4', 200], ['gone.mp4', 900]] as const) {
        const kept = join(dir, `${film}.draw.js`);
        writeFileSync(kept, keptText(`const a = "${film}"; function draw() {}`, made)); utimesSync(kept, at, at);
        if (film !== 'gone.mp4') writeFileSync(join(dir, film), 'film');
      }
      expect(await filmsKept()).toEqual(['ads/new.mp4', 'mid.mp4', 'old.mp4']);
      const r = await handleToolCall('pinepaper_draw', { from: 'latest' }, s.options);
      expect(JSON.parse(text(r as never).split('\n')[0]!)).toMatchObject({ from: 'ads/new.mp4', olderFilms: ['mid.mp4', 'old.mp4'] });
      expect(text(r as never).split('\n\n')[1]).toBe('const a = "ads/new.mp4"; function draw() {}');
      expect(s.asked).toEqual([]);
    });
    it('brings scene.js up to date after a change, and only where it holds that same drawing', async () => {
      const made = { width: 640, height: 360, duration: 2, fps: 30 }, scene = join(dir, 'scene.js');
      const first = keptText('const a = "Ashvale"; function draw() {}', made), second = keptText('const a = "Norworth"; function draw() {}', { ...made, from: 'a.mp4' });
      // The copy may have lost its first lines, or gained Windows line ends: it is still that drawing.
      for (const copy of [first, 'const a = "Ashvale"; function draw() {}\n', first.replace(/\n/g, '\r\n')]) {
        writeFileSync(scene, copy);
        expect(await refreshWorkingCopy(first, second)).toBe(true);
        expect(readFileSync(scene, 'utf8')).toBe(second);
      }
      writeFileSync(scene, 'const other = "mine"; function draw() {}');
      expect(await refreshWorkingCopy(first, second)).toBe(false);
      expect(readFileSync(scene, 'utf8')).toContain('mine');
      // A link leads to a file this may not write.
      writeFileSync(join(dir, 'elsewhere.js'), first); rmSync(scene); symlinkSync(join(dir, 'elsewhere.js'), scene);
      expect(await refreshWorkingCopy(first, second)).toBe(false);
      expect(readFileSync(join(dir, 'elsewhere.js'), 'utf8')).toBe(first);
      rmSync(scene);
      expect(await refreshWorkingCopy(first, second)).toBe(false);
      expect(existsSync(scene)).toBe(false);
    });
    it('finds the version made later from a film, and passes over what loses nothing', async () => {
      const made = { width: 640, height: 360, duration: 2, fps: 30 };
      const put = (film: string, from: string | null, says: string, at: number) => {
        writeFileSync(join(dir, film), 'film'); writeFileSync(join(dir, `${film}.draw.js`), keptText(`const a = "${says}"; function draw() {}`, { ...made, ...(from ? { from } : {}) })); utimesSync(join(dir, `${film}.draw.js`), at, at);
      };
      const newer = (film: string, except = '') => newerVersion(join(dir, film), except && join(dir, except));
      // Named "final", and older than the film whose name was changed.
      put('w.mp4', null, 'Wilden', 100); put('w-final.mp4', 'w.mp4', 'Wilden!', 200); put('z.mp4', 'w-final.mp4', 'Zelstead', 300); put('other.mp4', null, 'Else', 900);
      expect(await newer('w-final.mp4')).toBe('z.mp4');
      expect(await newer('w.mp4')).toBe('z.mp4');
      expect(await newer('z.mp4')).toBeNull(); expect(await newer('other.mp4')).toBeNull(); expect(await newer('gone.mp4')).toBeNull();
      // The film about to be made again loses nothing; nor does another size of the same drawing, or an older one.
      expect(await newer('w-final.mp4', 'z.mp4')).toBeNull();
      put('z-tall.mp4', 'z.mp4', 'Zelstead', 400); expect(await newer('z.mp4')).toBeNull();
      put('z-pink.mp4', 'z-tall.mp4', 'Zelstead pink', 500); expect(await newer('z.mp4')).toBe('z-pink.mp4');
      put('z.mp4', 'w-final.mp4', 'Zelstead 2', 600); expect(await newer('z.mp4')).toBeNull();
      // A header that names itself, or a circle, ends all the same.
      put('loop.mp4', 'loop2.mp4', 'l', 100); put('loop2.mp4', 'loop.mp4', 'l2', 200); expect(await newer('loop.mp4')).toBe('loop2.mp4');
    });
    it('stops a change from the older film once, before the studio is touched, and films it when asked again', async () => {
      const made = { width: 640, height: 360, duration: 2, fps: 30 }, s = studio({ success: true, open: false, media: 0 });
      for (const [film, from, says, at] of [['a.mp4', '', 'Wilden', 100], ['b.mp4', 'a.mp4', 'Zelstead', 200]] as const) {
        writeFileSync(join(dir, film), 'film'); writeFileSync(join(dir, `${film}.draw.js`), keptText(`const a = "${says}", c = "#ffffff"; function draw() {}`, { ...made, ...(from ? { from } : {}) })); utimesSync(join(dir, `${film}.draw.js`), at, at);
      }
      const change = { from: 'a.mp4', change: { '#ffffff': '#fcecc8' }, output: 'c.mp4' };
      const first = await handleToolCall('pinepaper_draw', change, s.options);
      expect(first.isError).toBe(true); expect(text(first as never)).toContain('from:\\"b.mp4\\"'); expect(text(first as never)).toContain('Nothing was filmed'); expect(s.asked).toEqual([]);
      expect(text(await handleToolCall('pinepaper_draw', { from: 'a.mp4' }, s.options) as never)).toContain('"newerVersion":"b.mp4"');
      expect(text(await handleToolCall('pinepaper_draw', change, s.options) as never)).toContain('stop here');
      expect(text(await handleToolCall('pinepaper_draw', { ...change, from: 'b.mp4' }, s.options) as never)).toContain('stop here');
    });
    it('lists a kept drawing without a studio, and refuses a change it cannot make', async () => {
      writeFileSync(join(dir, 'a.mp4.draw.js'), keptText('const a = "Harvest", b = "#ff0000"; function draw() {}', { width: 640, height: 360, duration: 2, fps: 30 }));
      const list = await handleToolCall('pinepaper_draw', { from: 'a.mp4' }, { executionMode: 'code' });
      expect(JSON.parse(text(list as never).split('\n')[0]!)).toMatchObject({ width: 640, duration: 2, words: ['Harvest'], colours: ['#ff0000'] });
      expect(text(list as never).split('\n\n')[1]).toBe('const a = "Harvest", b = "#ff0000"; function draw() {}');
      const s = studio({ success: true, open: false, media: 0 });
      const absent = await handleToolCall('pinepaper_draw', { from: 'a.mp4', change: { Spring: 'x' }, output: 'b.mp4' }, s.options);
      expect(text(absent as never)).toContain('Not in this drawing'); expect(text(absent as never)).toContain('Harvest');
      expect(text(await handleToolCall('pinepaper_draw', { from: 'a.mp4', change: { Harvest: 'x' } }, s.options) as never)).toContain('name the new film');
      for (const same of ['a.mp4', './a.mp4']) {
        const refused = await handleToolCall('pinepaper_draw', { from: 'a.mp4', change: { Harvest: 'Winter' }, output: same }, s.options);
        expect(refused.isError).toBe(true);
        expect(text(refused as never)).toContain('different file than from');
      }
      // The export folder reached through a link, with the film there: its two names are still one file.
      writeFileSync(join(dir, 'a.mp4'), 'film');
      const linked = join(dir, 'linked'), before = process.env.PINEPAPER_EXPORT_DIR;
      symlinkSync(dir, linked);
      process.env.PINEPAPER_EXPORT_DIR = linked;
      try {
        const refused = await handleToolCall('pinepaper_draw', { from: 'a.mp4', change: { Harvest: 'Winter' }, output: 'a.mp4' }, s.options);
        expect(text(refused as never)).toContain('different file than from');
      } finally {
        if (before === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = before;
      }
      expect(readFileSync(join(dir, 'a.mp4.draw.js'), 'utf8')).toContain('"Harvest"');
      expect(text(await handleToolCall('pinepaper_draw', { from: 'gone.mp4' }, s.options) as never)).toContain('draw it again');
      expect(text(await handleToolCall('pinepaper_draw', { code: 'x' }, s.options) as never)).toContain('width, height and duration');
      expect(s.asked).toEqual([]);
    });
  });
});

describe('what this computer cannot do', () => {
  it('stops a film that would take far too long, and says how to make it lighter', () => {
    expect(tooSlow(200, 150)).toBeNull();
    const said = tooSlow(4500, 150)!;
    expect(said).toContain('about 11 minutes');
    expect(said).toContain('not started');
    expect(said).toContain(HOSTED_CHOICE);
  });
  it('says there is no 3D, and never offers the hosted service for it', () => {
    const none = { asked: true, ok: false, soft: false }, soft = { asked: true, ok: true, soft: true };
    const [said] = deviceNotes({ graphics: none, asked: 'mp4', got: 'mp4', tookMs: 5000 });
    expect(said).toContain('no 3D');
    expect(said).not.toContain('Cloud');
    expect(tooSlow(9000, 150, soft)).toContain('processor');
    expect(tooSlow(9000, 150, soft)).not.toContain('Cloud');
  });
  it('names another format when the browser made one, and a slow film, and is quiet otherwise', () => {
    expect(deviceNotes({ asked: 'mp4', got: 'webm', tookMs: 1 })[0]).toContain('the film is a WEBM');
    expect(deviceNotes({ asked: 'mp4', got: 'mp4', tookMs: 200_000 })[0]).toContain('3 minutes');
    expect(deviceNotes({ graphics: { asked: true, ok: true, soft: false }, asked: 'mp4', got: 'mp4', tookMs: 9000 })).toEqual([]);
  });
  it('discloses software WebGL downscaling for long films and defines SOFT_LONG_PIXELS', () => {
    const notes = deviceNotes({ graphics: { asked: true, ok: true, soft: true, scaled: true }, asked: 'mp4', got: 'mp4', tookMs: 5000 });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('720p internal resolution');
    expect(notes[0]).not.toContain('Cloud');
    expect(KIT_SOURCE).toContain('SOFT_LONG_PIXELS');
  });
  it('gives wall-clock discipline notes for full long exports only', () => {
    expect(renderDisciplineNote({ still: true, draft: false, duration: 40, tookMs: 60_000, faults: 0, fullLongCount: 3, totalLongMs: 180_000 })).toBeNull();
    expect(renderDisciplineNote({ still: false, draft: true, duration: 40, tookMs: 60_000, faults: 0, fullLongCount: 3, totalLongMs: 180_000 })).toBeNull();
    expect(renderDisciplineNote({ still: false, draft: false, duration: 10, tookMs: 60_000, faults: 0, fullLongCount: 3, totalLongMs: 180_000 })).toBeNull();
    expect(renderDisciplineNote({ still: false, draft: false, duration: 40, tookMs: 10_000, faults: 0, fullLongCount: 1, totalLongMs: 10_000 })).toBeNull();
    expect(renderDisciplineNote({ still: false, draft: false, duration: 40, tookMs: 45_200, faults: 0, fullLongCount: 1, totalLongMs: 45_200 })).toContain('Clean full render');
    expect(renderDisciplineNote({ still: false, draft: false, duration: 40, tookMs: 10_000, faults: 1, fullLongCount: 2, totalLongMs: 55_000 })).toContain('Already rendered 2 full long exports');
  });
  it('deduplicates visible words, filters transient video text, keeps stills, and caps at 30', () => {
    const mk = (text: string, from: number, to: number, alpha = 1) => ({ text, font: 'Poppins', size: 40, color: '#ffffff', from, to, seen: to - from, still: to - from, box: [0, 0, 100, 40] as [number, number, number, number], alpha });
    expect(visibleWords([mk('Title', 0, 1), mk('Title', 0.2, 1.2), mk('Flash', 0, 0.1), mk('Ghost', 0, 1, 0.1), mk('   ', 0, 1)], false)).toEqual(['Title']);
    expect(visibleWords([mk('Still', 0, 0)], true)).toEqual(['Still']);
    const many = [...Array.from({ length: 10 }, (_, i) => mk(`${i + 1}`, 0, 1)), ...Array.from({ length: 30 }, (_, i) => mk(`Word${i}`, 0, 1))];
    const shown = visibleWords(many, false);
    expect(shown).toHaveLength(30);
    expect(shown[0]).toBe('Word0');
  });
  it('parses static holds cleanly and flags dead mid-film or long ending holds only', () => {
    expect(readWords(JSON.stringify({ words: [], found: [] })).holds).toEqual([]);
    const parsed = readWords(JSON.stringify({
      words: [],
      found: [],
      visual: [
        { t: 0.5, changed: 0.05 },
        { t: 2.5, changed: 0.001 },
        { t: 3.5, changed: 0.001 },
        { t: 5.2, changed: 0.001 },
        { t: 5.6, changed: 0.05 },
        { t: 'bad', changed: 0 },
      ],
    }));
    expect(parsed.holds).toEqual([{ from: 2, to: 5.2, seconds: 3.2 }]);
    // Legacy o.holds without visual samples is ignored (permanently dropped).
    expect(readWords(JSON.stringify({ words: [], found: [], holds: [{ from: 1, to: 5, seconds: 4 }] })).holds).toEqual([]);
    // Slight motion at or above STILL_SHARE is not a static hold.
    const slight = readWords(JSON.stringify({
      words: [],
      found: [],
      visual: [
        { t: 0.5, changed: STILL_SHARE },
        { t: 2.0, changed: 0.005 },
        { t: 4.0, changed: STILL_SHARE },
        { t: 6.0, changed: 0.005 },
      ],
    }));
    expect(slight.holds).toEqual([]);
    expect(pacingFaults(slight.holds, { duration: 10, still: false })).toEqual([]);
    expect(pacingFaults(parsed.holds, { duration: 10, still: true })).toEqual([]);
    expect(pacingFaults(parsed.holds, { duration: 4, still: false })).toEqual([]);
    // Intentional brief end-card hold (<3.0 s) is allowed.
    expect(pacingFaults([{ from: 7.4, to: 10, seconds: 2.6 }], { duration: 10, still: false })).toEqual([]);
    // Mid-film >= 2.5 s hold and ending >= 3.0 s hold are flagged, longest first.
    const notes = pacingFaults([
      { from: 1.0, to: 3.7, seconds: 2.7 },
      { from: 6.5, to: 10.0, seconds: 3.5 },
    ], { duration: 10, still: false });
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain('3.5 s');
    expect(notes[1]).toContain('2.7 s');
  });
});
