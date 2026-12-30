/**
 * Where a drawing runs: a worker, inside a frame of its own, sealed from the studio.
 *
 * A drawing is JavaScript a model wrote, and a model may have read its instructions from a web page or a file. So it never
 * runs in the studio page. It runs in a Worker created by an iframe with sandbox="allow-scripts" (its own opaque origin: none
 * of the studio's storage, cookies or objects) under a policy of default-src 'none' (no request of any kind, and no text turned into code: the drawing is part of the worker's own script). A worker has
 * no document, no navigation and no WebRTC. What goes in is text, the fonts and the pictures the drawing names; what comes
 * out is one bitmap per frame and, after the film, a list of the words it wrote (words.ts), which is text of a limited length,
 * read field by field as data. A drawing that hangs is ended with its frame, so it can hold up nothing but itself.
 *
 * That boundary is the browser's own. Nothing here tries to recognise bad code.
 */
import { KIT_NAMES, KIT_SOURCE } from './kit.js';
import { partsSource, partsUsed } from './parts/index.js';
import { RECORD_SOURCE } from './editable.js';
import { MOVED_SOURCE } from './moved.js';
import { NOTES_A_SECOND, WORDS_SOURCE } from './words.js';
import type { ReviewPlan } from './review.js';
import { jsLiteral } from '../utils/js-literal.js';

/** The hook the drawing is shown through, and the key its film lives under in the page. */
export const DRAW_HOOK_ID = 'pinepaper_draw';
/** How long one frame may take before the drawing is ended. */
export const FRAME_LIMIT_MS = 5000;
/** The most moments one blurred frame is made of. */
export const MOST_BLUR_COPIES = 32;
/** A difference of colour, 0 to 255, that shows between two averages, and the share of a picture that may still have it. */
const BLUR_STEP_SEEN = 14, BLUR_SHARE_SEEN = .0003;
/** A frame that took this long gets no further copies: twice as long again must stay under FRAME_LIMIT_MS. */
const BLUR_PATIENCE_MS = 1500;
/** How long one SVG picture may take to decode before failing. */
export const SVG_LIMIT_MS = 5000;
/** How long reading the drawing in and trying its thirteen moments may take together. */
export const START_LIMIT_MS = 100_000;

/** The names a drawing sees as its own: the helpers, seeded or frozen stand-ins, and nothing for what a worker lacks. */
const SCOPE = [...KIT_NAMES, 'image', 'Math', 'Date', 'performance', 'document', 'window', 'width', 'height', 'duration', 'brand', '__part'];
export const WORKER_SOURCE = String.raw`
let port, frame, draw, cx, canvas, state = 1, pictures = {}, asked = new Set();
const RealMath = Math, RealDate = Date;
const random = () => { state = (state + 0x6d2b79f5) | 0; let z = RealMath.imul(state ^ (state >>> 15), 1 | state); z = (z + RealMath.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
${KIT_SOURCE}
const seeded = Object.create(RealMath, { random: { value: random } });
class Still extends RealDate { constructor(...a) { a.length ? super(...a) : super(0); } static now() { return 0; } }
const image = (p) => { const i = pictures[p]; if (!i) throw new Error('no picture "' + p + '": write image("path") with the path as plain text'); return i; };
const page = { createElement: (n) => { if (n !== 'canvas') throw new Error('there is no page here, only a canvas'); return new OffscreenCanvas(1, 1); } };
// The drawing is the last thing in this file, so a line of the file at or past its first is one of its own.
const lineOf = (e) => { for (const m of String(e && e.stack).matchAll(/blob:[^\s)]*?:(\d+):\d+/g)) { const n = +m[1] - FIRST_LINE + 1; if (n >= 1) return n; } return null; };
const say1 = (e, src) => { const n = lineOf(e), l = n && src ? src.split('\n')[n - 1] : null; return (e && e.message ? e.message : String(e)) + (l ? ' (line ' + n + ': ' + l.trim().slice(0, 120) + ')' : ''); };
const shown = (family) => { const c = new OffscreenCanvas(8, 8).getContext('2d'); return ['serif', 'sans-serif', 'monospace'].some((g) => { c.font = '80px ' + g; const a = c.measureText('RagWimQ0').width; c.font = '80px "' + family + '", ' + g; return RealMath.abs(c.measureText('RagWimQ0').width - a) > .01; }); };
// Whether the drawing asked for 3D, by the helper or by itself, and what this computer had for it.
const graphics = { asked: false, ok: false, soft: false, scaled: false };
const context = OffscreenCanvas.prototype.getContext;
// A graphics chip draws the edge of a letter a little differently each time, so the same film was a different file twice. The
// processor repeats. A 3D part is still made by the chip and takes some seconds more, to be read back from it.
OffscreenCanvas.prototype.getContext = function (kind, ...rest) {
  if (kind === '2d') rest = [{ ...rest[0], willReadFrequently: true }];
  const c = context.call(this, kind, ...rest);
  if (/^webgl2?$/.test(kind) && !graphics.ok) {
    graphics.asked = true; graphics.ok = !!c;
    if (c) { const x = c.getExtension('WEBGL_debug_renderer_info'); graphics.soft = /swiftshader|llvmpipe|software|basic render/i.test(String(c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER))); }
  }
  return c;
};
let source = '';
${WORDS_SOURCE}${MOVED_SOURCE}${RECORD_SOURCE}// Every font a drawing sets is noted, so one that is not here can be named.
const fontOf = Object.getOwnPropertyDescriptor(OffscreenCanvasRenderingContext2D.prototype, 'font');
const hearFonts = (c) => Object.defineProperty(c, 'font', { get() { return fontOf.get.call(c); }, set(v) { fontOf.set.call(c, v); const f = /px(?:\/\S+)?\s+["']?([^"',]+)/.exec(String(v)); if (f) asked.add(f[1].trim()); } });
async function load(m) {
  frame = { width: m.width, height: m.height, duration: m.duration, fps: m.fps, motionBlur: m.motionBlur || null };
  words.still = m.still === true;
  source = m.source;
  for (const f of m.fonts) { try { const face = new FontFace(f.family, f.bytes, { weight: String(f.weight), style: f.style || 'normal' }); await face.load(); self.fonts.add(face); } catch (e) { /* named below, when it is asked for and absent */ } }
  for (const p of m.pictures) pictures[p.name] = await createImageBitmap(new Blob([p.bytes])).catch(() => { throw new Error('"' + p.name + '" could not be read as a picture'); });
  canvas = new OffscreenCanvas(m.width * m.scale, m.height * m.scale);
  cx = canvas.getContext('2d');
  if (m.record) recordOn(cx);
  hearFonts(cx); hearWords(cx);
  if (m.parts) { partsFrom(m.parts); partsOn(cx); }
  state = 20250101;
  const scope = { ${KIT_NAMES.join(', ')}, image, Math: seeded, Date: Still, performance: { now: () => 0 }, document: page, window: undefined, width: m.width, height: m.height, duration: m.duration, brand: m.brand || null, __part };
  draw = drawing(...${jsLiteral(SCOPE)}.map((n) => scope[n]));
  if (!draw) throw new Error('the drawing has no function draw(ctx, t, {width, height, duration})');
}
function paintAt(m) {
  state = (RealMath.imul(RealMath.round(m.t * frame.fps) + 1, 0x85ebca6b) ^ 0x9e3779b9) | 0;
  cx.reset(); partsStart(); cx.scale(canvas.width / frame.width, canvas.height / frame.height);
  const slot = RealMath.floor(m.t * ${NOTES_A_SECOND} + 1e-6), note = m.film === true && !words.seenAt.has(slot);
  if (note) { words.seenAt.add(slot); words.on = []; }
  draw(cx, m.t, { ...frame });
  return note;
}
// Motion blur: a frame is the average of the drawing at several moments while the shutter is open. How many it takes depends
// on how far things move: the same few copies that melt a slow move together leave a fast one as separate ghosts. So copies
// are added, each set halfway between the ones before, until adding them changes nothing that shows.
const MOST_COPIES = ${MOST_BLUR_COPIES};
const piles = [];
const pileOf = (i) => {
  const p = piles[i] || (piles[i] = {});
  if (!p.c || p.c.width !== canvas.width || p.c.height !== canvas.height) { p.c = new OffscreenCanvas(canvas.width, canvas.height); p.x = p.c.getContext('2d'); }
  p.x.setTransform(1, 0, 0, 1, 0, 0); p.x.globalCompositeOperation = 'source-over'; p.x.globalAlpha = 1; p.x.clearRect(0, 0, canvas.width, canvas.height);
  return p;
};
// 0, 1/2, 1/4, 3/4, 1/8 ..: any first 2, 4, 8 .. of them are evenly apart.
const copyAt = (k) => { let r = 0; for (let n = 1; n < MOST_COPIES; n *= 2) { r = r * 2 + (k & 1); k >>= 1; } return (r + .5) / MOST_COPIES; };
// How much of two pictures differs enough to be seen; null when they are the same to the last pixel.
const apart = (a, b) => {
  const A = a.x.getImageData(0, 0, canvas.width, canvas.height).data, B = b.x.getImageData(0, 0, canvas.width, canvas.height).data;
  const wa = new Uint32Array(A.buffer, A.byteOffset, A.length >> 2), wb = new Uint32Array(B.buffer, B.byteOffset, B.length >> 2);
  let i = 0; while (i < wa.length && wa[i] === wb[i]) i++;
  if (i === wa.length) return null;
  let seen = 0, far = 0;
  const w = canvas.width, h = canvas.height;
  for (let y = 1; y < h; y += 3) for (let x = y % 3; x < w; x += 3) {
    const p = (y * w + x) * 4; seen++;
    if (RealMath.max(RealMath.abs(A[p] - B[p]), RealMath.abs(A[p + 1] - B[p + 1]), RealMath.abs(A[p + 2] - B[p + 2]), RealMath.abs(A[p + 3] - B[p + 3])) > ${BLUR_STEP_SEEN}) far++;
  }
  return seen ? far / seen : 0;
};
function blurred(m, mb) {
  const most = RealMath.max(2, RealMath.min(MOST_COPIES, RealMath.round(mb.subframes))), fixed = most <= 8;
  const win = mb.shutter / frame.fps, began = performance.now();
  const seedState = (RealMath.imul(RealMath.round(m.t * frame.fps) + 1, 0x85ebca6b) ^ 0x9e3779b9) | 0;
  // The words are noted on the copy nearest the frame's own moment, before a later copy is drawn.
  const noted = fixed ? RealMath.floor(most / 2) : 1, slot = RealMath.floor(m.t * ${NOTES_A_SECOND} + 1e-6);
  const add = (pile, from, n) => {
    for (let i = 0; i < n; i++) {
      const k = from + i, u = fixed ? (k + .5) / most : copyAt(k);
      state = seedState;
      cx.reset(); partsStart(); cx.scale(canvas.width / frame.width, canvas.height / frame.height);
      const note = m.film === true && k === noted && !words.seenAt.has(slot);
      if (note) { words.seenAt.add(slot); words.on = []; words.boxes = []; words.n = 0; words.path = null; words.clip = null; words.clips = []; }
      try { draw(cx, clamp(m.t + (u - .5) * win, 0, frame.duration), { ...frame }); } catch (e) { words.on = null; throw e; }
      pile.x.globalAlpha = 1 / (i + 1);
      pile.x.drawImage(canvas, 0, 0);
      if (note) {
        const noteBitmap = canvas.transferToImageBitmap();
        try { noteFrame(m.t, noteBitmap); } catch (e) { words.on = null; }
        noteBitmap.close();
      }
    }
    pile.x.globalAlpha = 1;
  };
  const sum = pileOf(0);
  if (fixed) { add(sum, 0, most); return sum.c.transferToImageBitmap(); }
  add(sum, 0, 1);
  for (let n = 1; n * 2 <= most; n *= 2) {
    const more = pileOf(1);
    add(more, n, n);
    const change = apart(sum, more);
    if (change === null) break;
    sum.x.globalAlpha = .5; sum.x.drawImage(more.c, 0, 0); sum.x.globalAlpha = 1;
    // Enough when it no longer shows, or when the next set, as long as all of these, would keep the film waiting.
    if ((n >= 2 && change < ${BLUR_SHARE_SEEN}) || performance.now() - began > ${BLUR_PATIENCE_MS}) break;
  }
  return sum.c.transferToImageBitmap();
}
function one(m) {
  const mb = frame.motionBlur;
  if (mb && mb.shutter > 0 && mb.subframes > 1 && !words.still && !m.review) return blurred(m, mb);
  const note = paintAt(m);
  const bitmap = canvas.transferToImageBitmap();
  if (note) { try { noteFrame(m.t, bitmap); } catch (e) { words.on = null; } }
  return bitmap;
}
self.onmessage = (first) => {
  port = first.data;
  const reply = port.postMessage.bind(port);
  port.onmessage = async (e) => {
    const m = e.data;
    try {
      if (m.do === 'load') { await load(m); reply({ id: m.id, ok: true }); }
      else if (m.do === 'parts') { partsFrom(m.parts); reply({ id: m.id, ok: true }); }
      else if (m.do === 'record') { reply({ id: m.id, ok: true, ops: await recorded(m) }); }
      else if (m.do === 'where') { const r = whereParts(m, paintAt); reply({ id: m.id, ok: true, ...r }, r.map ? [r.map.buffer] : []); }
      else if (m.do === 'words') reply({ id: m.id, ok: true, words: wordsSaid() });
      else if (m.do === 'fonts') reply({ id: m.id, ok: true, graphics, missing: [...asked].filter((f) => !/^(serif|sans-serif|monospace|cursive|system-ui|ui-[a-z-]+)$/.test(f) && !shown(f)) });
      else { const bitmap = one(m); reply({ id: m.id, ok: true, bitmap }, [bitmap]); }
    } catch (err) { reply({ id: m.id, ok: false, error: say1(err, source) }); }
  };
  self.onmessage = null;
};
`;

/** The worker's whole script: the part above, the functions the drawing calls (parts), then the drawing as the body of one function whose arguments are its scope. */
export function workerScript(source: string): string {
  const head = `const FIRST_LINE = 0;${WORKER_SOURCE}${partsSource(partsUsed(source))}function drawing(${SCOPE.join(', ')}) { return (function () {\n`;
  const first = head.split('\n').length;
  return `${head.replace('FIRST_LINE = 0', `FIRST_LINE = ${first}`)}${source}\n;return typeof draw === "function" ? draw : null; })(); }`;
}
/** The script line the drawing starts on, to name a line of the drawing when the script does not parse. */
export const drawingFirstLine = (script: string): number => Number(/^const FIRST_LINE = (\d+);/.exec(script)?.[1] ?? 1);

/** The frame's page: a policy that allows no request, and one line that starts the worker and hands it its port. */
export const FRAME_PAGE = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:"><script>onmessage=function(e){if(e.source!==parent)return;onmessage=null;var w=new Worker(URL.createObjectURL(new Blob([e.data],{type:'text/javascript'})));w.onerror=function(x){parent.postMessage({ppDraw:x.message||'worker error',line:x.lineno||0},'*')};w.postMessage(e.ports[0],[e.ports[0]])}</script>`;

export interface DrawSpec { width: number; height: number; duration: number; fps: number; scale: number; still?: boolean; /** Listen to what is painted, for editable.ts. */ record?: boolean; motionBlur?: { shutter: number; subframes: number } }

/** The least length of an SVG picture's long side once it is pixels. */
const SVG_LONG_SIDE = 2048;
/** The stage key the drawing, its fonts and its pictures travel under, beside the code (window.__ppStage). */
export const DRAW_STAGE_KEY = 'ppDraw';

/**
 * Page code: starts the sealed worker, draws thirteen moments to find what fails, and shows the film through a render hook. The
 * engine waits on `awaitKeyedFilters` before it takes any frame, of a video or a still; the frame is fetched there.
 */
export function installDrawingCode(spec: DrawSpec): string {
  return `
(async function() {
  const spec = ${jsLiteral(spec)};
  if (typeof app.registerRenderHook !== 'function' || typeof app.awaitKeyedFilters !== 'function') return { success: false, error: 'this studio is older than this tool: reload it with pinepaper_refresh_page, or update a local studio' };
  const sent = JSON.parse(window.__ppStage[${jsLiteral(DRAW_STAGE_KEY)}]);
  const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer;
  if (window.__ppDrawing) window.__ppDrawing.close();
  const el = document.createElement('iframe');
  el.setAttribute('sandbox', 'allow-scripts'); el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;width:1px;height:1px;left:-9px;top:-9px;border:0;visibility:hidden';
  el.srcdoc = ${jsLiteral(FRAME_PAGE)};
  const up = new Promise((r) => { el.onload = r; });
  document.body.appendChild(el); await up;
  const ch = new MessageChannel(), waiting = new Map();
  let seq = 0, dead = null;
  const film = window.__ppDrawing = {
    frames: new Map(), taken: new Set(), shown: null, error: null,
    end(why) { dead = dead || why; el.remove(); ch.port1.close(); for (const w of waiting.values()) w({ ok: false, error: dead }); waiting.clear(); },
    close() { film.end('closed'); for (const f of film.frames.values()) f.then((r) => r.bitmap && r.bitmap.close()); film.frames.clear(); if (window.__ppDrawing === film) window.__ppDrawing = null; },
    ask(m, limit, transfer) {
      if (dead) return Promise.resolve({ ok: false, error: dead });
      return new Promise((done) => {
        const id = ++seq, timer = setTimeout(() => film.end('it took over ' + limit / 1000 + ' s' + (m.t === undefined ? ' to start' : ' to draw one frame') + ', so it was stopped'), limit);
        waiting.set(id, (r) => { clearTimeout(timer); waiting.delete(id); done(r); });
        ch.port1.postMessage({ ...m, id }, transfer || []);
      });
    },
    at(t) {
      const k = Math.round(t * 1e4);
      let f = film.frames.get(k);
      if (!f) { f = film.ask({ do: 'frame', t, film: true }, ${FRAME_LIMIT_MS}); film.frames.set(k, f); }
      return f;
    },
    async go(t) {
      if (!(t >= 0)) return;
      const r = await film.at(t);
      if (!r.ok) { if (!film.error) film.error = 'draw() failed at t=' + t.toFixed(2) + ' s: ' + r.error; return; }
      film.shown = { t, bitmap: r.bitmap };
      // No item moved, so the view would keep its last draw, and every frame would show the one before it.
      window.paper.view._needsUpdate = true;
      const next = t + 1 / spec.fps;
      if (app._isExporting && next < spec.duration) film.at(next);
      for (const [k, f] of film.frames) if (Math.abs(k / 1e4 - t) > 1.6 / spec.fps) { film.frames.delete(k); f.then((x) => x.bitmap && x.bitmap.close()); }
    },
    paint(ctx, t) {
      const s = film.shown;
      if (!s) return;
      // Counted when a frame of the film is painted with its own moment; a repaint of any other time is not a frame.
      const n = Math.round(t * spec.fps);
      if (app._isExporting && Math.abs(s.t - t) < 1e-3 && Math.abs(t * spec.fps - n) < .02) film.taken.add(n);
      ctx.drawImage(s.bitmap, 0, 0, spec.width * spec.scale, spec.height * spec.scale);
    },
  };
  ch.port1.onmessage = (e) => {
    const m = e.data || {};
    const w = waiting.get(m.id);
    if (!w) return;
    if (m.ok !== true) return w({ ok: false, error: String(m.error).slice(0, 400) });
    if ('bitmap' in m && !(m.bitmap instanceof ImageBitmap)) return w({ ok: false, error: 'no picture came back' });
    const g = m.graphics;
    w({ ok: true, bitmap: m.bitmap, graphics: g ? { asked: g.asked === true, ok: g.ok === true, soft: g.soft === true, ...(g.scaled === true ? { scaled: true } : {}) } : undefined, ops: Array.isArray(m.ops) ? m.ops.slice(0, 20000) : undefined, missing: Array.isArray(m.missing) ? m.missing.map((x) => String(x).slice(0, 60)).slice(0, 12) : undefined, words: typeof m.words === 'string' ? m.words.slice(0, 400000) : undefined });
  };
  // A script that does not parse never takes its port, so the frame says so itself. Read as text, from that frame only.
  const broken = (e) => {
    if (e.source !== el.contentWindow || !e.data || typeof e.data.ppDraw !== 'string') return;
    const n = Number(e.data.line) - sent.firstLine + 1;
    film.end(e.data.ppDraw.replace(/^Uncaught /, '').slice(0, 300) + (n >= 1 && n <= sent.source.split('\\n').length ? ' (line ' + n + ')' : ''));
  };
  window.addEventListener('message', broken);
  el.contentWindow.postMessage(sent.script, '*', [ch.port2]);
  // An SVG shown as an <img> runs no script and asks for no file. Its long side is ${SVG_LONG_SIDE} px or more, so it stays sharp when drawn large.
  const pixels = async (p) => {
    const img = new Image();
    await new Promise((r, no) => {
      const timer = setTimeout(() => { img.onload = img.onerror = null; img.src = ''; no(new Error('"' + p.name + '" took over ' + ${SVG_LIMIT_MS} / 1000 + ' s to read as a picture')); }, ${SVG_LIMIT_MS});
      img.onload = () => { clearTimeout(timer); r(); };
      img.onerror = () => { clearTimeout(timer); no(new Error('"' + p.name + '" could not be read as a picture')); };
      img.src = 'data:image/svg+xml;base64,' + p.bytes;
    });
    const w = img.naturalWidth || 300, h = img.naturalHeight || 150, k = Math.min(4096 / Math.max(w, h), Math.max(1, ${SVG_LONG_SIDE} / Math.max(w, h)));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return bytes(c.toDataURL('image/png').split(',')[1]);
  };
  const fonts = sent.fonts.map((f) => ({ ...f, bytes: bytes(f.bytes) }));
  let pictures;
  try { pictures = await Promise.all(sent.pictures.map(async (p) => ({ name: p.name, bytes: p.svg ? await pixels(p) : bytes(p.bytes) }))); }
  catch (e) { window.removeEventListener('message', broken); film.close(); return { success: false, error: e.message }; }
  const loaded = await film.ask({ do: 'load', ...spec, source: sent.source, parts: sent.parts, fonts, pictures, brand: sent.brand }, 20000, [...fonts, ...pictures].map((x) => x.bytes));
  window.removeEventListener('message', broken);
  if (!loaded.ok) { film.close(); return { success: false, error: loaded.error }; }
  let drawn = 0;
  for (let i = 0; i <= 12; i++) {
    // The first is left out of the time: it also compiles shaders and warms the fonts up.
    if (i === 1) drawn = performance.now();
    const t = Math.min(spec.duration - 1 / spec.fps, spec.duration * i / 12), r = await film.ask({ do: 'frame', t }, ${FRAME_LIMIT_MS});
    if (!r.ok) { film.close(); return { success: false, error: 'draw() failed at t=' + t.toFixed(2) + ' s: ' + r.error }; }
    r.bitmap.close();
  }
  drawn = (performance.now() - drawn) / 12;
  const faces = await film.ask({ do: 'fonts' }, 5000);
  if (!window.__ppDrawWaits) {
    const was = app.awaitKeyedFilters;
    const waits = async function () { const r = await was.apply(this, arguments); if (window.__ppDrawing) await window.__ppDrawing.go(Number(this.playbackTime) || 0); return r; };
    app.awaitKeyedFilters = waits;
    // Taken off again when the film is done: what is drawn next has nothing of this in it.
    window.__ppDrawWaits = () => { if (app.awaitKeyedFilters === waits) app.awaitKeyedFilters = was; window.__ppDrawWaits = null; };
  }
  app.unregisterRenderHook(${jsLiteral(DRAW_HOOK_ID)});
  await film.go(0);
  const hook = app.registerRenderHook({ id: ${jsLiteral(DRAW_HOOK_ID)}, layer: 'above', source: '(ctx, t) => { const d = window.__ppDrawing; if (!d) throw new Error("this drawing is not loaded: call pinepaper_draw again"); d.paint(ctx, t); }' });
  if (!hook || hook.ok === false) { film.close(); return { success: false, error: (hook && hook.error) || 'the drawing could not be shown' }; }
  return { success: true, fontsMissing: faces.missing || [], msPerFrame: Math.round(drawn * 10) / 10, graphics: faces.graphics };
})();`.trim();
}

/** Page code: what the drawing wrote on its frames (words.ts), as text the server reads as data. */
export const DRAWING_WORDS_CODE = `(async function() { const d = window.__ppDrawing; const r = d ? await d.ask({ do: 'words' }, 5000) : { ok: false }; return { success: r.ok, words: r.words }; })();`;

/** Page code, after the export: whether every frame in the file was the drawing's own for its moment. */
export const DRAWING_REPORT_CODE = `(function() { const d = window.__ppDrawing; return d ? { success: true, taken: d.taken.size, failed: d.error } : { success: false, error: 'the drawing is no longer loaded' }; })();`;

/** Page code: a small copy of the picture on show, for a still's reply. */
export const drawingLookCode = (long: number): string => `(function() {
  const d = window.__ppDrawing, b = d && d.shown && d.shown.bitmap;
  if (!b || d.error) return { success: false, error: (d && d.error) || 'the drawing is no longer loaded' };
  const k = Math.min(1, ${long} / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
  return { success: true, jpeg: c.toDataURL('image/jpeg', .8).split(',')[1] };
})();`;
export const DRAWING_LOOK_CODE = drawingLookCode(900);
/** A sheet of sketches holds several small pictures, so it is shown larger. */
export const DRAWING_SKETCH_CODE = drawingLookCode(1400);

/** Page code: render multi-scale review frames (full-size key frames, 5-frame transition strips, phone-size preview). */
export function buildDrawingReviewCode(plan: ReviewPlan): string {
  return `(async function() {
  const d = window.__ppDrawing;
  const plan = ${jsLiteral(plan)};
  if (!d || d.error) return { success: false, error: (d && d.error) || 'the drawing is no longer loaded' };
  const images = [];
  // Without the film's motion blur, so that edges can be judged; the one frame that is there to judge the blur has it.
  const grab = async (t, blur) => {
    const r = await d.ask({ do: 'frame', t, film: false, review: !blur }, ${FRAME_LIMIT_MS});
    return r && r.ok && r.bitmap ? r.bitmap : null;
  };
  const renderScaled = (b, maxLong, quality) => {
    const k = Math.min(1, maxLong / Math.max(b.width, b.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
    return { jpeg: c.toDataURL('image/jpeg', quality).split(',')[1], width: c.width, height: c.height };
  };
  for (const kf of plan.keyFrames) {
    const b = await grab(kf.time, kf.blur === true);
    if (!b) continue;
    try {
      const img = renderScaled(b, 960, 0.82);
      images.push({ label: 'frame_' + kf.label + '_' + kf.time + 's', kind: 'keyframe', time: kf.time, ...img });
    } finally { b.close(); }
  }
  for (const strip of plan.strips) {
    const tileW = 240, tiles = [];
    for (const t of strip.times) {
      const b = await grab(t);
      if (b) tiles.push({ b, t });
    }
    if (!tiles.length) continue;
    const aspect = tiles[0].b.height / Math.max(1, tiles[0].b.width);
    const tileH = Math.max(1, Math.round(tileW * aspect));
    const c = document.createElement('canvas');
    c.width = tileW * tiles.length; c.height = tileH;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    tiles.forEach((entry, i) => {
      try {
        x.drawImage(entry.b, i * tileW, 0, tileW, tileH);
        x.fillStyle = 'rgba(0,0,0,0.65)'; x.fillRect(i * tileW + 4, 4, 62, 18);
        x.fillStyle = '#fff'; x.font = '11px monospace'; x.fillText(entry.t.toFixed(2) + 's', i * tileW + 8, 17);
      } finally { entry.b.close(); }
    });
    images.push({ label: 'strip_cut_' + strip.cut + 's', kind: 'strip', time: strip.cut, jpeg: c.toDataURL('image/jpeg', 0.80).split(',')[1], width: c.width, height: c.height });
  }
  const pb = await grab(plan.phoneTime);
  if (pb) {
    try {
      const k = Math.min(1, 320 / Math.max(1, pb.width));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(pb.width * k)); c.height = Math.max(1, Math.round(pb.height * k));
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.drawImage(pb, 0, 0, c.width, c.height);
      images.push({ label: 'phone_' + plan.phoneTime + 's', kind: 'phone', time: plan.phoneTime, jpeg: c.toDataURL('image/jpeg', 0.82).split(',')[1], width: c.width, height: c.height });
    } finally { pb.close(); }
  }
  return { success: true, images };
})();`.trim();
}

/** Page code that takes the drawing and everything it put in the page away again. */
export const DRAWING_DONE_CODE = `(function() {
  if (window.__ppDrawWaits) window.__ppDrawWaits();
  if (typeof app.unregisterRenderHook === 'function') app.unregisterRenderHook(${jsLiteral(DRAW_HOOK_ID)});
  if (window.__ppDrawing) window.__ppDrawing.close();
  if (window.__ppStage) delete window.__ppStage[${jsLiteral(DRAW_STAGE_KEY)}];
  // The film leaves the clock on its last frames, and a still without a time shows the moment the clock is on.
  if (typeof app.setPlaybackTime === 'function') app.setPlaybackTime(0);
  return { success: true };
})();`;
