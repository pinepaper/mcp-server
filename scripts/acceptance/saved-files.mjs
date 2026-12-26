#!/usr/bin/env node
/**
 * REAL FILES, OPENED AGAIN. Each scene is made, saved, and opened in a new browser that has never seen it; then its picture is compared with
 * the one before, at more than one moment where it moves. So a file that opens without its typefaces, its motion or a part of its
 * picture fails here, whatever the reply says. The files in saved/ were written by a released version: what people have must still open.
 *
 *   bun run verify:saved-files --studio <url> [--only typefaces,moves] [--keep]
 *
 * `--save-with <cli.js> --into <folder>` writes such files with another version: run it with a release to add its files.
 * Without a studio it FAILS: a run that checked nothing must not read as a pass.
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arg, colours, givenStudio, looks, start as startServer } from './real-studio.mjs';

const only = arg('--only')?.split(','), here = dirname(fileURLToPath(import.meta.url)), SAVED = join(here, 'saved'), EXAMPLES = join(here, '../../docs/examples');
const studio = await givenStudio();
const out = mkdtempSync(join(tmpdir(), 'pp-saved-files-'));
const start = (server) => startServer({ studio, out, name: 'saved-files', ...(server ? { server } : {}) });
const check = (ok, what) => { if (!ok) throw new Error(what); };

const page = (width, height, color = '#ffffff') => [{ type: 'set_canvas_size', width, height }, { type: 'set_background', backgroundColor: color }];
const text = (name, x, y, content, more) => ({ type: 'create', itemType: 'text', name, position: [x, y], properties: { content, ...more } });
const make = (itemType, name, x, y, properties) => ({ type: 'create', itemType, name, position: [x, y], properties });
const keys = (itemId, duration, ...ks) => ({ type: 'keyframe_animate', itemId, duration, keyframes: ks.map(([time, properties]) => ({ time, properties })) });

/** What is made, by what calls, and at which moments it is looked at. `moves`: its moments must differ, or the check would see nothing. */
const SCENES = {
  typefaces: { what: 'words in their own typefaces', at: [0], old: true, make: (s) => s.batch([...page(640, 360, '#fff8e7'),
    text('a', 320, 60, 'Lilita One', { fontFamily: 'Lilita One', fontSize: 54, color: '#7c2d12' }), text('b', 320, 135, 'Playfair Display', { fontFamily: 'Playfair Display', fontWeight: 'bold', fontSize: 46, color: '#1e3a8a' }),
    text('c', 320, 205, 'Bangers', { fontFamily: 'Bangers', fontSize: 54, color: '#be123c' }), text('d', 320, 275, 'Caveat by hand', { fontFamily: 'Caveat', fontSize: 46, color: '#166534' }),
    text('e', 320, 330, 'SPACED', { fontFamily: 'Oswald', fontSize: 26, letterSpacing: 8, color: '#111827' })]) },
  paint: { what: 'gradients, shadows, see-through and turned shapes', at: [0], old: true, make: (s) => s.batch([...page(640, 360),
    make('rectangle', 'sky', 320, 180, { width: 640, height: 360, color: 'linear(180deg, #0ea5e9, #fef3c7)' }), make('circle', 'sun', 500, 90, { radius: 60, color: 'radial(#fff7ed, #f59e0b)' }),
    make('rectangle', 'card', 200, 200, { width: 220, height: 130, cornerRadius: 24, rotation: -8, color: '#ffffff', shadowColor: 'rgba(0,0,0,0.5)', shadowBlur: 24, shadowOffset: [8, 12] }),
    make('star', 'star', 440, 250, { radius1: 60, radius2: 28, color: '#e11d48', opacity: 0.6, strokeColor: '#4c0519', strokeWidth: 6 })]) },
  groups: { what: 'groups, and a change by name afterwards', at: [0], old: true, make: (s) => s.batch([...page(640, 360, '#ecfeff'),
    make('rectangle', 'body', 320, 210, { width: 240, height: 90, cornerRadius: 30, color: '#0f766e' }), make('circle', 'left', 250, 265, { radius: 28, color: '#134e4a' }), make('circle', 'right', 390, 265, { radius: 28, color: '#134e4a' }),
    text('sign', 320, 205, 'TAXI', { fontFamily: 'Anton', fontSize: 48, color: '#fde047' }), { type: 'group', itemIds: ['body', 'left', 'right', 'sign'], groupName: 'car' }]),
    then: async (s, before, still) => { await s.batch([{ type: 'modify', itemId: 'body', properties: { color: '#b91c1c' } }]); const d = looks(before, await still('changed')); check(d.all > 0.02 && d.all < 0.2, `changing "body" by name changed ${(d.all * 100).toFixed(1)}% of the picture`); } },
  moves: { what: 'keyframes, at three moments', at: [0, 0.7, 1.6], moves: true, old: true, make: (s) => s.batch([...page(640, 360, '#111827'),
    make('circle', 'ball', 100, 180, { radius: 40, color: '#f97316' }), text('word', 320, 300, 'GO', { fontFamily: 'Bebas Neue', fontSize: 60, color: '#ffffff' }),
    keys('ball', 2, [0, { x: 100, scale: 1, fillColor: '#f97316' }], [1, { x: 320, scale: 1.8 }], [2, { x: 540, scale: 1, fillColor: '#22d3ee' }]), keys('word', 2, [0, { opacity: 0, rotation: -20 }], [1, { opacity: 1, rotation: 0 }])]) },
  // Saved after it was shown near its end, a colour keyed only there was the colour the opened file began with.
  latecolour: { what: 'a colour that changes late, saved after its end was shown', at: [0, 1.6], moves: true, make: (s) => s.batch([...page(320, 180), make('circle', 'dot', 160, 90, { radius: 50, color: '#f97316' }), keys('dot', 2, [0, { scale: 1 }], [1, { scale: 1.2 }], [2, { scale: 1, fillColor: '#1d4ed8' }])]) },
  title: { what: 'a styled title', at: [0], old: true, make: async (s) => { await s.batch([...page(640, 360, '#dbeafe'), text('title', 320, 180, 'BIG SALE', { fontFamily: 'Luckiest Guy', fontSize: 90, color: '#dc2626' })]); await s.call('text_style', { action: 'apply_style', itemId: 'title', styleKey: 'sticker' }); } },
  camera: { what: 'a camera move', at: [0, 1.5], moves: true, make: async (s) => { await s.batch([...page(600, 400, '#fef3c7'), make('star', 'star', 150, 120, { radius1: 50, radius2: 25, color: '#ef4444' })]); await s.call('camera_animate', { keyframes: [{ time: 0, zoom: 1, focus: [300, 200] }, { time: 2, zoom: 3, focus: 'star' }] }); } },
  bend: { what: 'a waving flag', at: [0.4, 1.1], moves: true, make: async (s) => { await s.batch([...page(600, 400), make('rectangle', 'flag', 300, 200, { width: 300, height: 180, color: '#ef4444' })]); await s.call('deform', { action: 'apply', itemId: 'flag', preset: 'wave' }); } },
  morph: { what: 'a shape that becomes another', at: [0, 1.5], moves: true, make: async (s) => { await s.batch([...page(600, 400), make('rectangle', 'pill', 300, 200, { width: 80, height: 80, cornerRadius: 40, color: '#22c55e' })]); await s.call('morph_sequence', { itemId: 'pill', states: [{ at: 0.6, duration: 0.4, shape: { itemType: 'rectangle', position: { x: 300, y: 200 }, properties: { width: 400, height: 60, cornerRadius: 30, color: '#2563eb' } } }] }); } },
  map: { what: 'a map with a coloured country', at: [0, 1], moves: true, make: async (s) => { await s.batch(page(800, 500)); await s.call('map', { action: 'load', mapId: 'world' }); await s.call('map_animation', { action: 'animate_regions', duration: 1, loop: false, regions: { BRA: [{ time: 0, fillColor: '#22c55e' }, { time: 1, fillColor: '#ef4444' }] } }); } },
  chart: { what: 'a chart from figures', at: [0], make: async (s) => { await s.batch(page(800, 500)); await s.call('create_chart', { action: 'create', chartType: 'bar', data: [{ label: 'Jan', value: 12 }, { label: 'Feb', value: 30 }, { label: 'Mar', value: 21 }] }); } },
  photo: { what: 'a photo in the scene', at: [0], make: async (s) => { copyFileSync(join(EXAMPLES, 'save-the-date.png'), join(out, 'photo.png')); await s.batch(page(640, 640, '#e5e7eb')); await s.call('import_image', { url: join(out, 'photo.png'), position: { x: 320, y: 320 }, width: 420 }); } },
};

const share = (d) => `${(d.all * 100).toFixed(2)}% differs, worst square ${(d.square * 100).toFixed(0)}%${d.size ? `, sizes ${d.size}` : ''}`;
const same = (a, b, what) => { const d = looks(a, b); check(d.all <= 0.005 && d.square <= 0.3, `${what}: ${share(d)}`); return d; };
const stills = (s, name) => async (t, tag) => { const f = join(out, `${name}-${tag}-${t}.png`); await s.call('agent_export', { platform: 'auto', format: 'png', quality: 'high', time: t, outputPath: f }); return f; };
const save = async (s, name) => /"filePath": ?"([^"]+)"/.exec((await s.call('export_scene', { full: true, name })).text)[1];
const session = async (work, server) => { const s = start(server); try { await s.ready; return await work(s); } finally { await s.stop(); } };
const opened = (path, work) => session(async (s) => { await s.call('import_scene', { path }); return work(s); });

async function savedAndOpened([name, c], server) {
  const made = await session(async (s) => { await c.make(s); const still = stills(s, name), shots = []; for (const t of c.at) shots.push(await still(t, 'before')); return { shots, path: await save(s, name) }; }, server);
  check(made.shots.every((f) => colours(f) > 1), 'the picture is empty before it is saved');
  if (c.moves) check(looks(made.shots[0], made.shots.at(-1)).all > 0.005, 'nothing moves between the moments looked at');
  return made;
}
const CHECKS = {};
for (const [name, c] of Object.entries(SCENES)) CHECKS[name] = [c.what, async () => {
  const { shots, path } = await savedAndOpened([name, c]);
  return opened(path, async (s) => {
    const still = stills(s, name); let most = 0;
    for (const [i, t] of c.at.entries()) most = Math.max(most, same(shots[i], await still(t, 'after'), `opened again, at ${t} s`).all);
    if (c.then) await c.then(s, shots[0], (tag) => still(0, tag));
    return `${(most * 100).toFixed(2)}% differs at most`;
  });
}];
CHECKS.control = ['a file that lost its typefaces is noticed', async () => {
  const { shots, path } = await savedAndOpened(['typefaces', SCENES.typefaces]);
  const bare = join(out, 'bare.json'); writeFileSync(bare, readFileSync(path, 'utf8').replace(/Lilita One|Playfair Display|Bangers|Caveat|Oswald/g, 'serif'));
  return opened(bare, async (s) => { const d = looks(shots[0], await stills(s, 'bare')(0, 'after')); check(d.all > 0.005 || d.square > 0.3, `it passes as the same picture (${share(d)})`); return share(d); });
}];
const DRAWING = `const INK = '#1f2937';
function draw(ctx, t, { width, height }) {
  ctx.fillStyle = grad(0, 0, 0, height, '#fef9c3', '#fecaca'); ctx.fillRect(0, 0, width, height);
  // sun
  glow(380, 90, 90, '255,170,60', .8); disc(380, 90, 34, '#f59e0b');
  // boat
  poly([[90, 250], [330, 250], [290, 300], [130, 300]], '#b91c1c', false, INK, 4); line([[210, 250], [210, 110]], 8, INK); poly([[222, 120], [222, 236], [320, 236]], '#ffffff', false, INK, 4);
  say('Sail away', 240, 60, 44, '#ffffff', { font: 'Lilita One', edge: INK, drop: true });
}`;
const drawn = (name) => (s) => s.call('draw', { code: DRAWING, width: 480, height: 340, output: name });
CHECKS.drawing = ['a drawing kept beside its picture: drawn again the same, and the same as separate items', async () => {
  await session(drawn('first.png'));
  await session(async (s) => { await s.call('draw', { file: 'first.png.draw.js', output: 'again.png' }); await s.call('draw', { from: 'again.png', editable: true }); });
  same(join(out, 'first.png'), join(out, 'again.png'), 'drawn again');
  return opened(join(out, 'again.png.pinepaper.json'), async (s) => {
    const d = same(join(out, 'again.png'), await stills(s, 'items')(0, 'after'), 'as items, opened in a new browser');
    await s.batch([{ type: 'modify', itemId: 'Sail away', properties: { content: 'Come home' } }]);
    check(looks(join(out, 'again.png'), await stills(s, 'items')(0, 'words')).all > 0.005, 'its title did not change by name');
    return `${(d.all * 100).toFixed(2)}% differs at most`;
  });
}];
for (const version of existsSync(SAVED) ? readdirSync(SAVED) : []) if (existsSync(join(SAVED, version, 'drawing.png.draw.js'))) CHECKS[`${version}-drawing`] = [`a drawing kept by ${version}`, async () => {
  copyFileSync(join(SAVED, version, 'drawing.png.draw.js'), join(out, 'old.png.draw.js'));
  await session((s) => s.call('draw', { file: 'old.png.draw.js', output: 'old-again.png' }));
  return share(same(join(SAVED, version, 'drawing.png'), join(out, 'old-again.png'), 'drawn again'));
}];
for (const version of existsSync(SAVED) ? readdirSync(SAVED) : []) for (const f of readdirSync(join(SAVED, version)).filter((x) => x.endsWith('.json'))) {
  const name = f.replace('.json', '');
  CHECKS[`${version}-${name}`] = [`${SCENES[name].what}, in a file saved by ${version}`, async () => { copyFileSync(join(SAVED, version, f), join(out, `old-${f}`)); return opened(join(out, `old-${f}`), async (s) => { let most = 0; for (const t of SCENES[name].at) most = Math.max(most, same(join(SAVED, version, `${name}-${t}.png`), await stills(s, `old-${name}`)(t, 'after'), `at ${t} s`).all); return `${(most * 100).toFixed(2)}% differs at most`; }); }];
}

const into = arg('--into');
if (into) {
  mkdirSync(into, { recursive: true });
  for (const [name, c] of Object.entries(SCENES).filter(([n, x]) => x.old && (!only || only.includes(n)))) { const { shots, path } = await savedAndOpened([name, c], arg('--save-with')); copyFileSync(path, join(into, `${name}.json`)); shots.forEach((f, i) => copyFileSync(f, join(into, `${name}-${c.at[i]}.png`))); console.log(`saved ${name}`); }
  if (!only || only.includes('drawing')) { await session(drawn('drawing.png'), arg('--save-with')); for (const f of ['drawing.png', 'drawing.png.draw.js']) copyFileSync(join(out, f), join(into, f)); console.log('saved drawing'); }
  rmSync(out, { recursive: true, force: true }); process.exit(0);
}
let failed = 0, ran = 0;
for (const [key, [what, run]] of Object.entries(CHECKS)) {
  if (only && !only.some((o) => key === o || key.startsWith(`${o}-`))) continue;
  ran++;
  const t = Date.now();
  try { const note = await run(); console.log(`ok    ${what} (${note})  ${((Date.now() - t) / 1000).toFixed(0)} s`); } catch (e) { failed++; console.log(`FAIL  ${key}: ${what}: ${e.message}`); }
}
if (process.argv.includes('--keep')) console.log(out); else rmSync(out, { recursive: true, force: true });
if (!ran) { console.log('FAIL: no such check'); failed++; }
console.log(failed ? `${failed} of ${ran} failed` : `${ran} checks passed on ${process.platform} ${process.arch}`);
process.exit(failed ? 1 : 0);
