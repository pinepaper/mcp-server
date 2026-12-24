#!/usr/bin/env node
/**
 * THE SECOND REQUEST. Making a picture is the easy half; these check what happens when someone comes back with
 * "change only the price". Each check drives the built server over stdio against a real studio and looks at the pixels
 * and the files, not at what the reply says about itself.
 *
 *   bun run build && node scripts/acceptance/second-edit.mjs --studio <url> [--only price,reopen]
 *
 * Without a studio it FAILS: a run that checked nothing must not read as a pass. It covers the machine it runs on and
 * no other (whether two different machines write the same file is not checked here).
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const studio = arg('--studio') ?? process.env.PINEPAPER_STUDIO_URL;
const only = arg('--only')?.split(',');
if (!studio) { console.error('FAIL: no studio given. Pass --studio <url> (or PINEPAPER_STUDIO_URL).'); process.exit(1); }
try { const r = await fetch(studio); if (!r.ok) throw new Error(`HTTP ${r.status}`); } catch (e) { console.error(`FAIL: the studio at ${studio} did not answer: ${e.message}`); process.exit(1); }

const cli = join(dirname(fileURLToPath(import.meta.url)), '../../dist/cli.js');
const out = mkdtempSync(join(tmpdir(), 'pp-second-edit-'));

/** One server process: its own browser, as a new session would have. */
function start() {
  const child = spawn(process.execPath, [cli], {
    stdio: ['pipe', 'pipe', 'ignore'],
    // Custom code is allowed for one thing: moving an item the way a person's drag does.
    env: { ...process.env, PINEPAPER_STUDIO_URL: studio, PINEPAPER_EXPORT_DIR: out, PINEPAPER_TOOLKIT: 'full', PINEPAPER_ALLOW_CODE: '1', PINEPAPER_RUN_COUNT: 'off' },
  });
  let id = 0;
  const waiting = new Map();
  createInterface({ input: child.stdout }).on('line', (l) => { try { const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id); } catch { /* not a reply */ } });
  const rpc = (method, params) => new Promise((ok, no) => {
    const n = ++id;
    const t = setTimeout(() => no(new Error(`${method} ${params.name ?? ''}: no answer in 180 s`)), 180_000);
    waiting.set(n, (m) => { clearTimeout(t); ok(m); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`);
  });
  const call = async (tool, args, { mayFail = false } = {}) => {
    const r = (await rpc('tools/call', { name: `pinepaper_${tool}`, arguments: args })).result ?? {};
    const text = (r.content ?? []).map((c) => c.text ?? '').join('\n');
    if (r.isError && !mayFail) throw new Error(`${tool} failed: ${text.slice(0, 300)}`);
    return { text, isError: !!r.isError };
  };
  return {
    call,
    ready: rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'second-edit', version: '1' } }).then(() => { child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); }),
    batch: (operations, more = {}) => call('agent_batch_execute', { operations, ...more }),
    items: async () => JSON.parse((await call('get_items', {})).text).result.items,
    stop: () => new Promise((ok) => { child.once('exit', ok); child.stdin.end(); setTimeout(() => child.kill(), 5000).unref(); }),
  };
}

/** Pixels of an 8-bit PNG. */
function png(file) {
  const b = readFileSync(file);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), n = { 2: 3, 6: 4 }[b[25]];
  if (b[24] !== 8 || !n || b[28]) throw new Error('unexpected kind of PNG');
  const parts = [];
  for (let i = 8; i < b.length;) { const len = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'IDAT') parts.push(b.subarray(i + 8, i + 8 + len)); i += len + 12; }
  const raw = inflateSync(Buffer.concat(parts)), row = w * n, px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? px[y * row + x - n] : 0, u = y ? px[(y - 1) * row + x] : 0, c = x >= n && y ? px[(y - 1) * row + x - n] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
      px[y * row + x] = raw[y * (row + 1) + 1 + x] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0);
    }
  }
  return { w, h, n, px };
}
/** The box around every pixel that differs, as fractions of the picture, or null. */
function changedBox(fa, fb) {
  const a = png(fa), b = png(fb);
  if (a.w !== b.w || a.h !== b.h) throw new Error(`sizes differ: ${a.w}x${a.h} and ${b.w}x${b.h}`);
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) for (let c = 0; c < 3; c++) if (a.px[(y * a.w + x) * a.n + c] !== b.px[(y * b.w + x) * b.n + c]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); break; }
  return x1 < 0 ? null : { x0: x0 / a.w, y0: y0 / a.h, x1: x1 / a.w, y1: y1 / a.h };
}
/** The share of pixels a person could tell apart: an edge a rounding away is not one. */
function differs(fa, fb) {
  const a = png(fa), b = png(fb); let n = 0;
  if (a.w !== b.w || a.h !== b.h) throw new Error(`sizes differ: ${a.w}x${a.h} and ${b.w}x${b.h}`);
  for (let i = 0; i < a.w * a.h; i++) { let d = 0; for (let c = 0; c < 3; c++) d += Math.abs(a.px[i * a.n + c] - b.px[i * b.n + c]); if (d > 60) n++; }
  return n / (a.w * a.h);
}
const inside = (b, r) => b.x0 >= r.x0 && b.y0 >= r.y0 && b.x1 <= r.x1 && b.y1 <= r.y1;
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const check = (ok, what) => { if (!ok) throw new Error(what); };
const tokens = (x) => Math.ceil(JSON.stringify(x).length / 4);

const W = 1280, H = 720;
const ad = [
  { type: 'set_canvas_size', width: W, height: H },
  { type: 'set_background', backgroundColor: '#fff4e0' },
  { type: 'create', itemType: 'circle', name: 'logo', position: [120, 100], properties: { radius: 50, color: '#d9480f' } },
  { type: 'create', itemType: 'text', name: 'headline', position: [640, 250], properties: { content: 'Monsoon Sale', fontSize: 90, color: '#1b1b1b' } },
  { type: 'create', itemType: 'text', name: 'line', position: [640, 350], properties: { content: 'Umbrellas and boots', fontSize: 40, color: '#444444' } },
  { type: 'create', itemType: 'text', name: 'price', position: [640, 520], properties: { content: '₹799', fontSize: 110, color: '#d9480f' } },
  { type: 'keyframe_animate', itemId: 'logo', keyframes: [{ time: 0, properties: { scale: 1 } }, { time: 1, properties: { scale: 1.2 } }, { time: 2, properties: { scale: 1 } }], duration: 2 },
];
const priceBand = { x0: 0.25, y0: 0.58, x1: 0.75, y1: 0.88 };
const still = async (s, name) => { const f = join(out, name); await s.call('agent_export', { format: 'png', outputPath: f }); return f; };
const film = async (s, name) => { const f = join(out, name); const r = await s.call('agent_export', { format: 'mp4', duration: 2, fps: 30, outputPath: f }); return { hash: hash(f), exact: /"bitExact": ?true/.test(r.text), text: r.text }; };
const patch = (itemId, content) => [{ type: 'patch', itemId, properties: { content } }];

const CHECKS = {
  price: ['only the price changes', async (s) => {
    await s.batch(ad, { clearCanvas: true });
    const before = await still(s, 'p0.png'), was = await s.items();
    const ops = patch('price', '₹499');
    check(tokens({ operations: ops }) < 300, 'the request is over 300 tokens');
    const r = await s.batch(ops);
    check(r.text.length / 4 < 300, `the reply is ${Math.ceil(r.text.length / 4)} tokens`);
    const box = changedBox(before, await still(s, 'p1.png'));
    check(box, 'nothing changed'); check(inside(box, priceBand), `pixels changed outside the price: ${JSON.stringify(box)}`);
    const now = await s.items();
    check(now.length === was.length && now.every((n, i) => n.id === was[i].id && n.name === was[i].name && Math.hypot(n.position.x - was[i].position.x, n.position.y - was[i].position.y) < 0.5), 'items were renamed, renumbered or moved');
    return `${tokens({ operations: ops })} tokens sent, ${Math.ceil(r.text.length / 4)} back`;
  }],
  language: ['the words change to Hindi, the logo and layout stay', async (s) => {
    await s.batch(ad, { clearCanvas: true });
    const before = await still(s, 'l0.png');
    await s.batch([...patch('headline', 'मानसून सेल'), ...patch('line', 'छाते और जूते'), ...patch('price', '₹७९९')]);
    const box = changedBox(before, await still(s, 'l1.png'));
    check(box, 'nothing changed');
    check(box.y0 > 0.22, 'the logo area changed'); check(box.x0 > 0.02 && box.x1 < 0.98, 'text runs to the edge of the picture');
    const at = Object.fromEntries((await s.items()).map((i) => [i.name, i.position]));
    for (const [n, x] of [['headline', 640], ['line', 640], ['price', 640]]) check(Math.abs(at[n].x - x) < 2, `${n} is no longer centred`);
  }],
  cities: ['ten city versions: each its own, each repeatable', async (s) => {
    await s.batch(ad, { clearCanvas: true });
    const base = await still(s, 'c.png'), seen = new Set();
    const cities = ['Pune', 'Delhi', 'Mumbai', 'Chennai', 'Kolkata', 'Jaipur', 'Surat', 'Indore', 'Kochi', 'Nagpur'];
    for (const [i, c] of cities.entries()) {
      const ops = [...patch('line', c), ...patch('price', `₹${500 + i * 10}`)];
      check(tokens(ops) < 150, 'a version costs over 150 tokens');
      await s.batch(ops);
      const f = await still(s, `c${i}.png`);
      check(changedBox(base, f).y0 > 0.4, `${c}: the logo or headline changed`);
      seen.add(hash(f));
      if (i % 5 === 0) check(hash(await still(s, `c${i}b.png`)) === hash(f), `${c}: the same version came out different`);
    }
    check(seen.size === cities.length, 'two cities share a picture');
  }],
  drag: ['an item someone moved stays where they put it', async (s) => {
    await s.batch(ad, { clearCanvas: true });
    await s.call('execute_custom_code', { code: "(function(){ for (const e of app.itemRegistry.getAll ? app.itemRegistry.getAll() : app.itemRegistry.items.values()) { const it = e.item || e; if ((it.data && it.data.name) === 'line') it.position = new paper.Point(400, 620); } })()" });
    const line = async () => (await s.items()).find((i) => i.name === 'line').position;
    const moved = await line();
    check(Math.abs(moved.x - 400) < 2 && Math.abs(moved.y - 620) < 2, `the move is not seen: ${JSON.stringify(moved)}`);
    await s.batch([...patch('headline', 'Rainy Day Sale'), ...patch('line', 'Boots')]);
    const now = await line();
    check(Math.abs(now.x - 400) < 3 && Math.abs(now.y - 620) < 3, `the edit put it back: ${JSON.stringify(now)}`);
  }],
  reopen: ['saved, then opened in a new session: same picture, names still work', async (s) => {
    await s.batch(ad, { clearCanvas: true });
    const before = await still(s, 'r0.png');
    const path = /"filePath": ?"([^"]+)"/.exec((await s.call('export_scene', { full: true, name: 'ad' })).text)[1];
    const names = (await s.items()).map((i) => i.name).sort().join();
    const t = start();
    try {
      await t.ready;
      await t.call('import_scene', { path });
      check((await t.items()).map((i) => i.name).sort().join() === names, 'names were lost');
      const box = changedBox(before, await still(t, 'r1.png'));
      check(!box, `the reopened picture differs: ${JSON.stringify(box)}`);
      await t.batch(patch('price', '₹499'));
      const edit = changedBox(before, await still(t, 'r2.png'));
      check(edit && inside(edit, priceBand), 'the edit after reopening missed');
    } finally { await t.stop(); }
  }],
  same: ['the same film five times is the same file, and the receipt is true', async (s) => {
    for (const [w, h] of [[640, 360], [1920, 1080]]) {
      const k = w / W;
      await s.batch(ad.map((o) => (o.type === 'set_canvas_size' ? { ...o, width: w, height: h } : o.position ? { ...o, position: o.position.map((v) => v * k) } : o)), { clearCanvas: true });
      const runs = [];
      for (let i = 0; i < 5; i++) runs.push(await film(s, `s${w}-${i}.mp4`));
      const files = new Set(runs.map((r) => r.hash)).size;
      check(!(files > 1 && runs.some((r) => r.exact)), `${w}x${h}: the reply says bitExact but ${files} different files came out`);
      check(files === 1, `${w}x${h}: ${files} different files`);
    }
  }],
  many: ['1,000 items in one call: all there, all in place', async (s) => {
    const at = (i) => [20 + (i % 40) * 30, 20 + Math.floor(i / 40) * 25];
    await s.batch([ad[0], ...Array.from({ length: 1000 }, (_, i) => ({ type: 'create', itemType: 'circle', name: `k${i}`, position: at(i), properties: { radius: 8, color: '#336699' } }))], { clearCanvas: true });
    const got = new Map((await s.items()).map((i) => [i.name, i.position]));
    let missing = 0, moved = 0;
    for (let i = 0; i < 1000; i++) { const p = got.get(`k${i}`); if (!p) missing++; else if (Math.abs(p.x - at(i)[0]) > 1 || Math.abs(p.y - at(i)[1]) > 1) moved++; }
    check(!missing && !moved, `${missing} missing, ${moved} out of place`);
  }],
  graph: ['a scene read into the design graph builds the same scene back', async (s) => {
    const c = (itemType, name, position, properties) => ({ type: 'create', itemType, name, position, properties });
    const page = { type: 'set_canvas_size', width: W, height: H };
    const at = async (t, name) => { const f = join(out, name); await s.call('agent_export', { format: 'png', time: t, outputPath: f }); return f; };
    await s.batch([...ad, c('rectangle', 'sign', [1000, 600], { width: 260, height: 90, cornerRadius: 20, rotation: -8, fillColor: '#2f855a', strokeColor: '#1c4532', strokeWidth: 5 }), c('star', 'spark', [1080, 120], { points: 7, radius1: 25, radius2: 60, color: '#f6b73c', rotation: 20 }), c('circle', 'ring', [200, 600], { radius: 60, fillColor: 'none', strokeColor: '#111111', strokeWidth: 6, dashArray: [20, 10] })], { clearCanvas: true });
    const was = [await at(0, 'g0.png'), await at(1, 'g1.png')];
    const doc = JSON.parse((await s.call('analyze_design', {})).text).jsonLd;
    await s.batch([page], { clearCanvas: true });
    await s.call('instantiate_ontology', { doc });
    for (const [i, name] of ['h0.png', 'h1.png'].entries()) { const d = differs(was[i], await at(i, name)); check(d < 0.0005, `${(d * 100).toFixed(2)}% of the picture at ${i} s is different`); }
    return `${doc['pp:nodes'].length} items`;
  }],
  svg: ['an imported SVG draws its copies, and says what it leaves out', async (s) => {
    const doc = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">${body}</svg>`;
    const flat = doc('<rect width="200" height="200" fill="#ffffff"/><circle cx="60" cy="60" r="30" fill="#cc0000"/><circle cx="140" cy="140" r="30" fill="#cc0000"/>');
    const copied = doc('<defs><circle id="d" r="30" fill="#cc0000"/></defs><rect width="200" height="200" fill="#ffffff"/><use href="#d" x="60" y="60"/><a href="https://example.com/"><use href="#d" x="140" y="140"/></a>');
    const draw = async (svgString, name) => { await s.batch([{ type: 'set_canvas_size', width: 200, height: 200 }], { clearCanvas: true }); const r = await s.call('import_svg', { svgString, position: { x: 100, y: 100 } }); return [await still(s, name), r.text]; };
    const [a, quiet] = await draw(flat, 'v0.png'), [b, repaired] = await draw(copied, 'v1.png');
    check(!changedBox(a, b), 'copies are not drawn as a browser draws them');
    check(!/notDrawn/.test(quiet + repaired), 'something is listed as not drawn that was');
    const [, lossy] = await draw(doc('<path d="M20 20h160" stroke="#000" marker-end="url(#m)"/><marker id="m"><path d="M0 0L9 5L0 9z"/></marker>'), 'v2.png');
    check(/notDrawn/.test(lossy) && /arrowheads/.test(lossy), 'a lost arrowhead is not named');
  }],
};

const s = start();
let failed = 0, ran = 0;
try {
  await s.ready;
  for (const [key, [what, run]] of Object.entries(CHECKS)) {
    if (only && !only.includes(key)) continue;
    ran++;
    const t = Date.now();
    try { const note = await run(s); console.log(`ok    ${what}${note ? ` (${note})` : ''}  ${((Date.now() - t) / 1000).toFixed(0)} s`); } catch (e) { failed++; console.log(`FAIL  ${what}: ${e.message}`); }
  }
} finally { await s.stop(); if (!process.argv.includes('--keep')) rmSync(out, { recursive: true, force: true }); else console.log(out); }
if (!ran) { console.log('FAIL: no such check'); failed++; }
console.log(failed ? `${failed} of ${ran} failed` : `${ran} checks passed on ${process.platform} ${process.arch}`);
process.exit(failed ? 1 : 0);
