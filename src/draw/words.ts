/**
 * What a drawing writes on its frames: which words, where, in what type, and for how long.
 *
 * The sealed worker notes every fillText of about ten frames a second as the film is made (nothing is drawn twice, and
 * nothing about the picture changes). From that come the checks a sheet of frames is easily misread on: words that run off
 * the frame, words on top of words, words wider than the box they stand on, words gone before they can be read. A drawing may paint a new scene over an old one, so
 * a finding also needs the words' own colour to be there in the finished picture; when that cannot be told, nothing is said.
 */
import type { Made } from './source.js';
import { LOOK_CELLS, LOOKS_SOURCE } from './looks.js';

/** Samples a second. */
export const NOTES_A_SECOND = 10;

/** Worker code, after the drawing helpers: `canvas`, `cx` and `frame` are the worker's own. */
export const WORDS_SOURCE: string = String.raw`
const words = { on: null, boxes: [], path: null, clip: null, clips: [], n: 0, inBox: new Set(), last: new Map(), lastT: -9, seenAt: new Set(), all: new Map(), found: new Map(), reads: 0, side: null, rgbCache: new Map(), swatch: null, thumb: null, prevThumb: null, diffs: [], small: null, looks: [], lookedT: -9, visual: [], clear: new Map() };
const LOOK_CELLS = ${LOOK_CELLS};
${LOOKS_SOURCE}
const hearWords = (c) => {
  const paint = c.fillText;
  c.fillText = function (s, x, y, w) {
    if (words.on && words.on.length < 300) { try { noteWord(c, String(s), x, y, false); } catch (e) { /* a note is never worth a frame */ } }
    return w === undefined ? paint.call(c, s, x, y) : paint.call(c, s, x, y, w);
  };
  const strokePaint = c.strokeText;
  c.strokeText = function (s, x, y, w) {
    if (words.on && words.on.length < 300) { try { noteWord(c, String(s), x, y, true); } catch (e) { /* a note is never worth a frame */ } }
    return w === undefined ? strokePaint.call(c, s, x, y) : strokePaint.call(c, s, x, y, w);
  };
  hearBoxes(c);
};
// The boxes a frame paints, in their order: a path that is one rectangle and is filled, or fillRect.
const rectBox = (c, x, y, w, h) => {
  const T = c.getTransform(), k = canvas.width / frame.width;
  if (RealMath.abs(T.b) > 1e-3 || RealMath.abs(T.c) > 1e-3) return null;
  const X = [T.a * x + T.e, T.a * (x + w) + T.e].map((v) => v / k), Y = [T.d * y + T.f, T.d * (y + h) + T.f].map((v) => v / k);
  const box = [RealMath.min(...X), RealMath.min(...Y), RealMath.max(...X), RealMath.max(...Y)];
  return box.every(Number.isFinite) ? box : null;
};
const quadBox = (c, x, y, w, h) => {
  const T = c.getTransform(), k = canvas.width / frame.width;
  const O = [(T.a * x + T.c * y + T.e) / k, (T.b * x + T.d * y + T.f) / k];
  const U = [T.a * w / k, T.b * w / k], V = [T.c * h / k, T.d * h / k];
  const det = U[0] * V[1] - U[1] * V[0];
  if (!Number.isFinite(det) || RealMath.abs(det) < 1) return null;
  const pts = [O, [O[0] + U[0], O[1] + U[1]], [O[0] + U[0] + V[0], O[1] + U[1] + V[1]], [O[0] + V[0], O[1] + V[1]]];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const box = [RealMath.min(...xs), RealMath.min(...ys), RealMath.max(...xs), RealMath.max(...ys)];
  return box.every(Number.isFinite) ? { box, quad: [O[0], O[1], U[0], U[1], V[0], V[1], det] } : null;
};
const inQuad = (q, x, y) => {
  const dx = x - q[0], dy = y - q[1];
  const u = (dx * q[5] - dy * q[4]) / q[6], v = (q[2] * dy - q[3] * dx) / q[6];
  return u > 0 && u < 1 && v > 0 && v < 1;
};
const noteBox = (c, x, y, w, h) => {
  const color = rgbOf(c.fillStyle), alpha = (color ? color[3] : 1) * c.globalAlpha;
  if (alpha < .5) return;
  let box = rectBox(c, x, y, w, h), quad = null;
  const aligned = !!box;
  if (!box) {
    const r = quadBox(c, x, y, w, h);
    if (!r) return;
    box = r.box; quad = r.quad;
  }
  if (Array.isArray(words.clip)) {
    box = cross(box, words.clip);
    if (areaOf(box) < 1) return;
  }
  if (words.boxes.length < 2000) words.boxes.push({ box, quad, aligned, n: words.n++, opaque: aligned && words.clip !== 'complex' && color !== null && alpha >= .98 });
};
const hearBoxes = (c) => {
  const on = (name, then) => { const was = c[name]; if (typeof was !== 'function') return; c[name] = function (...a) { if (words.on) { try { then(a); } catch (e) { /* a note is never worth a frame */ } } return was.apply(c, a); }; };
  on('save', () => { words.clips.push(words.clip); });
  on('restore', () => { words.clip = words.clips.length ? words.clips.pop() : null; });
  on('reset', () => { words.clip = null; words.clips = []; });
  on('beginPath', () => { words.path = []; });
  for (const n of ['rect', 'roundRect']) on(n, (a) => { if (words.path) words.path.push(a.slice(0, 4).map(Number)); });
  for (const n of ['moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'bezierCurveTo', 'quadraticCurveTo']) on(n, () => { words.path = null; });
  on('clip', (a) => {
    if (words.clip === 'complex') return;
    if (words.path && words.path.length === 1 && typeof a[0] !== 'object') {
      const b = rectBox(c, ...words.path[0]);
      words.clip = b ? (Array.isArray(words.clip) ? cross(words.clip, b) : b) : 'complex';
    } else words.clip = 'complex';
  });
  on('fill', (a) => { if (words.path && words.path.length === 1 && typeof a[0] !== 'object') noteBox(c, ...words.path[0]); });
  on('fillRect', (a) => noteBox(c, ...a.map(Number)));
};
const rgbOf = (f) => {
  if (typeof f !== 'string' || !f) return null;
  const h = /^#([0-9a-f]{6})$/i.exec(f);
  if (h) { const n = parseInt(h[1], 16); return [n >> 16, (n >> 8) & 255, n & 255, 1]; }
  const p = /^rgba?\(([^)]+)\)$/.exec(f), v = p && p[1].split(',').map(Number);
  if (v && v.length >= 3 && v.every(Number.isFinite)) return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1];
  if (words.rgbCache.has(f)) return words.rgbCache.get(f);
  if (!words.swatch) words.swatch = context.call(new OffscreenCanvas(1, 1), '2d', { willReadFrequently: true });
  const sc = words.swatch;
  sc.clearRect(0, 0, 1, 1);
  sc.fillStyle = '#000000';
  sc.fillStyle = f;
  sc.fillRect(0, 0, 1, 1);
  const d = sc.getImageData(0, 0, 1, 1).data;
  const out = d[3] > 0 ? [d[0], d[1], d[2], d[3] / 255] : null;
  if (words.rgbCache.size < 500) words.rgbCache.set(f, out);
  return out;
};
const noteWord = (c, s, x, y, isStroke = false) => {
  if (!s.trim()) return;
  const style = isStroke ? c.strokeStyle : c.fillStyle;
  const isPaint = typeof style !== 'string';
  const color = rgbOf(style), alpha = c.globalAlpha * (color ? color[3] : 1);
  if (alpha < .05 || c.globalCompositeOperation !== 'source-over') return;
  const m = c.measureText(s), T = c.getTransform(), k = canvas.width / frame.width;
  const x0 = x - m.actualBoundingBoxLeft, x1 = x + m.actualBoundingBoxRight, y0 = y - m.actualBoundingBoxAscent, y1 = y + m.actualBoundingBoxDescent;
  const at = (px, py) => [(T.a * px + T.c * py + T.e) / k, (T.b * px + T.d * py + T.f) / k];
  const q = [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  const box = [RealMath.min(...xs), RealMath.min(...ys), RealMath.max(...xs), RealMath.max(...ys)];
  if (!box.every(Number.isFinite)) return;
  const f = /([\d.]+)px(?:\/\S+)?\s+["']?([^"',]+)/.exec(c.font) || [0, 10, ''];
  const sc = RealMath.sqrt(RealMath.abs(T.a * T.d - T.b * T.c)) / k;
  words.on.push({ s, box, n: words.n++, alpha, color, paint: isPaint, font: String(f[2]).trim(), size: f[1] * sc, rot: RealMath.atan2(T.b, T.a), sw: isStroke ? c.lineWidth * sc : 0,
    ink: [{ s, x, y, font: c.font, space: c.letterSpacing, align: c.textAlign, base: c.textBaseline, stroke: isStroke, lw: isStroke ? c.lineWidth : 0, T: [T.a / k, T.b / k, T.c / k, T.d / k, T.e / k, T.f / k] }] });
};
const cross = (a, b) => [RealMath.max(a[0], b[0]), RealMath.max(a[1], b[1]), RealMath.min(a[2], b[2]), RealMath.min(a[3], b[3])];
const areaOf = (b) => RealMath.max(0, b[2] - b[0]) * RealMath.max(0, b[3] - b[1]);
// Letters written one at a time are one word, and shadows/extrusion/stroke+fill passes under a word are not duplicates.
const joined = (raw) => {
  const dedup = [];
  for (const w of raw) {
    const isEdge = !!(w.color && w.alpha >= .5 && w.sw >= RealMath.max(2, .03 * w.size));
    const idx = dedup.findIndex((d) => d.s === w.s && areaOf(cross(d.box, w.box)) > .5 * RealMath.min(areaOf(d.box), areaOf(w.box)));
    if (idx >= 0) {
      const d = dedup[idx];
      const edge = isEdge ? w.color : d.edge;
      const wIsStroke = !!(w.ink && w.ink[0] && w.ink[0].stroke);
      const dIsStroke = !!(d.ink && d.ink[0] && d.ink[0].stroke);
      if (wIsStroke && !dIsStroke) dedup[idx] = { ...d, edge, n: RealMath.max(d.n, w.n) };
      else dedup[idx] = { ...w, edge };
      continue;
    }
    dedup.push({ ...w, ...(isEdge ? { edge: w.color } : {}) });
  }
  const out = [];
  for (const w of dedup) {
    const p = out[out.length - 1];
    const gap = p ? w.box[0] - p.box[2] : 0;
    const between = p && gap > 0 && dedup.some((o) => {
      if (o === w || o.n === p.n) return false;
      const mx = (o.box[0] + o.box[2]) / 2;
      if (!(mx > p.box[2] && mx < w.box[0])) return false;
      const y0 = RealMath.max(p.box[1], w.box[1]), y1 = RealMath.min(p.box[3], w.box[3]);
      return RealMath.min(y1, o.box[3]) - RealMath.max(y0, o.box[1]) > .2 * RealMath.min(y1 - y0, o.box[3] - o.box[1]);
    });
    if (p && !between && [...w.s].length <= 2 && p.font === w.font && RealMath.abs(p.size - w.size) < .3 * w.size && RealMath.abs(p.rot - w.rot) < .3
      && RealMath.abs((p.box[1] + p.box[3]) - (w.box[1] + w.box[3])) < 1.4 * w.size && gap > -.35 * w.size && gap < .7 * w.size && (p.letters || [...p.s].length <= 2)) {
      p.s += (gap > .28 * w.size ? ' ' : '') + w.s; p.box = [p.box[0], RealMath.min(p.box[1], w.box[1]), w.box[2], RealMath.max(p.box[3], w.box[3])];
      p.alpha = RealMath.min(p.alpha, w.alpha); p.n = RealMath.max(p.n, w.n); p.letters = true; p.ink = p.ink.concat(w.ink);
      if (!p.edge && w.edge) p.edge = w.edge;
      continue;
    }
    out.push({ ...w });
  }
  return out;
};
const occluded = (w, boxes) => {
  const a = areaOf(w.box);
  return a > 0 && boxes.some((q) => q.opaque && q.n > w.n && areaOf(cross(w.box, q.box)) >= .85 * a);
};
// How much of a part of the finished picture is in this colour. The film's own canvas is never read: that could change how it draws.
const share = (bitmap, box, color) => {
  const k = bitmap.width / frame.width, b = cross(box, [0, 0, frame.width, frame.height]), w = b[2] - b[0], h = b[3] - b[1];
  if (!(w >= 1 && h >= 1)) return 0;
  const f = RealMath.min(1, 260 / RealMath.max(w * k, h * k)), W = RealMath.max(1, RealMath.round(w * k * f)), H = RealMath.max(1, RealMath.round(h * k * f));
  if (!words.side) words.side = context.call(new OffscreenCanvas(260, 260), '2d', { willReadFrequently: true });
  words.side.clearRect(0, 0, W, H); words.side.drawImage(bitmap, b[0] * k, b[1] * k, w * k, h * k, 0, 0, W, H);
  const d = words.side.getImageData(0, 0, W, H).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (RealMath.abs(d[i] - color[0]) + RealMath.abs(d[i + 1] - color[1]) + RealMath.abs(d[i + 2] - color[2]) < 90) n++;
  return n / (W * H);
};
// How much of the smaller word's letters lie under the other's: the letters themselves, not the boxes round them.
const inkOf = (w, b, f, W, H) => {
  const c = words.pen || (words.pen = context.call(new OffscreenCanvas(400, 400), '2d', { willReadFrequently: true }));
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 400, 400); c.fillStyle = '#000';
  for (const i of w.ink) { c.setTransform(1, 0, 0, 1, 0, 0); c.scale(f, f); c.translate(-b[0], -b[1]); c.transform(...i.T); c.font = i.font; c.letterSpacing = i.space; c.textAlign = i.align; c.textBaseline = i.base; if (i.stroke) { c.strokeStyle = '#000'; c.lineWidth = i.lw || 2; c.lineJoin = 'round'; c.strokeText(i.s, i.x, i.y); } else c.fillText(i.s, i.x, i.y); }
  return c.getImageData(0, 0, W, H).data;
};
const inkShared = (p, q) => {
  const s = areaOf(p.box) < areaOf(q.box) ? p : q, o = s === p ? q : p, b = s.box, f = RealMath.min(4, 400 / RealMath.max(b[2] - b[0], b[3] - b[1], 1));
  const W = RealMath.max(1, RealMath.floor((b[2] - b[0]) * f)), H = RealMath.max(1, RealMath.floor((b[3] - b[1]) * f)), m = inkOf(s, b, f, W, H), n = inkOf(o, b, f, W, H);
  let ink = 0, both = 0;
  for (let i = 3; i < m.length; i += 4) if (m[i] > 128) { ink++; if (n[i] > 128) both++; }
  return ink ? both / ink : 0;
};
// The box a line of words stands on: the last one painted under its middle, if it is made for a line of this size and holds most of it.
const boxUnder = (w, boxes) => {
  const x = (w.box[0] + w.box[2]) / 2, y = (w.box[1] + w.box[3]) / 2;
  const b = boxes.filter((q) => q.n < w.n && q.box[0] < x && q.box[2] > x && q.box[1] < y && q.box[3] > y && (q.aligned || inQuad(q.quad, x, y))).pop();
  // Words past the page itself are named as such; a rotated panel stops fallthrough to background tiles without checking width against its axis-aligned bounds.
  if (!b || !b.aligned || (b.box[2] - b.box[0] >= frame.width - 1 && b.box[3] - b.box[1] >= frame.height - 1)) return null;
  const high = b.box[3] - b.box[1], wide = b.box[2] - b.box[0], tall = w.box[3] - w.box[1];
  return high >= tall && high <= 3.2 * w.size && wide >= .5 * (w.box[2] - w.box[0]) ? b.box : null;
};
const noteFrame = (t, bitmap) => {
  const boxes = words.boxes, wasBoxes = words.inBox; words.boxes = []; words.n = 0; words.path = null; words.clip = null; words.clips = [];
  const sameBox = (b) => b.map(RealMath.round).join(); words.inBox = new Set(boxes.map((b) => sameBox(b.box)));
  const now = joined(words.on), next = new Map(), dt = t - words.lastT, near = dt > 0 && dt < .25;
  words.on = null;
  for (const w of now) {
    const key = w.s + '|' + w.font, was = near ? words.last.get(key) : null;
    w.still = !!was && w.box.every((v, i) => RealMath.abs(v - was.box[i]) < 1.5) && RealMath.abs(w.alpha - was.alpha) < .06;
    if (!next.has(key)) next.set(key, w);
    let a = words.all.get(key);
    if (!a) { if (words.all.size >= 400) continue; words.all.set(key, a = { s: w.s.slice(0, 200), font: w.font, size: 0, color: w.color, from: t, to: t, seen: 0, box: w.box, alpha: 0, still: 0 }); }
    a.to = t; a.seen += near ? dt : 0; if (w.still) a.still += dt;
    if (w.alpha >= a.alpha) { a.alpha = w.alpha; a.box = w.box; a.size = w.size; a.color = w.color; }
  }
  const only = words.still, ready = now.filter((w) => (w.still || only) && w.alpha >= .5 && (w.color || w.paint) && w.box[2] > 0 && w.box[3] > 0 && w.box[0] < frame.width && w.box[1] < frame.height && !occluded(w, boxes));
  const textContrast = (box) => {
    const k = bitmap.width / frame.width, pad = 6, b = cross([box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], [0, 0, frame.width, frame.height]), w = b[2] - b[0], h = b[3] - b[1];
    if (!(w >= 4 && h >= 4)) return null;
    const f = RealMath.min(1, 200 / RealMath.max(w * k, h * k)), W = RealMath.max(4, RealMath.round(w * k * f)), H = RealMath.max(4, RealMath.round(h * k * f));
    if (!words.side) words.side = context.call(new OffscreenCanvas(260, 260), '2d', { willReadFrequently: true });
    words.side.clearRect(0, 0, W, H); words.side.drawImage(bitmap, b[0] * k, b[1] * k, w * k, h * k, 0, 0, W, H);
    return contrastIn(words.side.getImageData(0, 0, W, H).data, W, H, RealMath.max(1, RealMath.round(pad * k * f)));
  };
  const find = (kind, a, b, much, look, more) => {
    const key = kind + '|' + a.s + '|' + (b ? b.s : '');
    let f = words.found.get(key);
    if (!f) { if (words.found.size >= 60) return; words.found.set(key, f = { kind, a: a.s.slice(0, 120), b: b ? b.s.slice(0, 120) : undefined, from: t, to: t, times: 0, much: 0, sure: null, ...more }); }
    if (f.sure === null || (!f.sure && f.times < 4)) { if (words.reads >= 140) return; words.reads++; f.sure = look(); }
    if (f.sure) { f.to = t; f.times++; f.much = kind === 'faint' ? (f.times === 1 ? much : RealMath.min(f.much, much)) : RealMath.max(f.much, much); }
  };
  for (const [i, a] of ready.entries()) {
    const out = RealMath.max(-a.box[0], -a.box[1], a.box[2] - frame.width, a.box[3] - frame.height);
    if (out > RealMath.max(3, .08 * a.size)) find('off', a, null, out, () => (a.color ? share(bitmap, a.box, a.color) > .06 : true));
    const minCR = a.size >= 28 ? 3.0 : 4.2;
    if (bitmap && a.s.trim().length >= 3 && a.box[2] - a.box[0] >= 8 && a.box[3] - a.box[1] >= 8) {
      let effCR = textContrast(a.box);
      // Outlined text may fill the sampling rim with its own stroke; compare fill vs visible outline when both appear on screen.
      if (effCR !== null && effCR < minCR && a.edge && a.color && share(bitmap, a.box, a.edge) > .04 && share(bitmap, a.box, a.color) > .04) {
        const lf = lumOf(a.color[0], a.color[1], a.color[2]), le = lumOf(a.edge[0], a.edge[1], a.edge[2]);
        effCR = RealMath.max(effCR, (RealMath.max(lf, le) + .05) / (RealMath.min(lf, le) + .05));
      }
      // Marks on a scale are meant to stay in the background. Words are judged by how they look most of their time, not while they fade.
      if (effCR !== null && !(isNumber(a.s) && a.size < .035 * RealMath.min(frame.width, frame.height))) {
        const low = effCR < minCR;
        if (low) find('faint', a, null, effCR, () => (a.color ? share(bitmap, a.box, a.color) > .06 : true), { size: a.size, minCR, clear: 0 });
        const f = words.found.get('faint|' + a.s + '|');
        if (!low) { const n = (words.clear.get(a.s) || 0) + 1; if (n > 1 || words.clear.size < 400) words.clear.set(a.s, n); }
        if (f) f.clear = words.clear.get(a.s) || 0;
      }
    }
    // A box that is still growing or sliding in is not judged.
    const under = boxUnder(a, boxes);
    if (under && (only || wasBoxes.has(sameBox(under)))) {
      const past = RealMath.max(under[0] - a.box[0], a.box[2] - under[2]);
      if (past > RealMath.max(3, .08 * a.size)) find('past', a, null, past, () => (a.color ? share(bitmap, a.box, a.color) > .06 : true), { words: a.box[2] - a.box[0], box: under[2] - under[0] });
    }
    for (const b of ready.slice(i + 1)) {
      const both = cross(a.box, b.box), much = areaOf(both) / RealMath.max(1, RealMath.min(areaOf(a.box), areaOf(b.box)));
      if (much > .1) find('over', a, b, much, () => inkShared(a, b) > .04 && (!a.color || share(bitmap, both, a.color) > .05) && (!b.color || share(bitmap, both, b.color) > .05));
    }
  }
  if (bitmap) {
    try {
      const TW = 48, TH = 28;
      if (!words.thumb) words.thumb = context.call(new OffscreenCanvas(TW, TH), '2d', { willReadFrequently: true });
      words.thumb.clearRect(0, 0, TW, TH);
      words.thumb.drawImage(bitmap, 0, 0, TW, TH);
      const cur = words.thumb.getImageData(0, 0, TW, TH).data;
      let diff = 0;
      if (!words.still && words.prevThumb && near) {
        let sum = 0;
        const n = TW * TH * 3;
        for (let i = 0; i < cur.length; i += 4) sum += RealMath.abs(cur[i] - words.prevThumb[i]) + RealMath.abs(cur[i + 1] - words.prevThumb[i + 1]) + RealMath.abs(cur[i + 2] - words.prevThumb[i + 2]);
        diff = sum / n;
        if (words.diffs.length < 1500) words.diffs.push({ t, d: diff });
      }
      if (!words.still) words.prevThumb = new Uint8ClampedArray(cur);
    } catch (e) { /* a note is never worth a frame */ }
    if (words.still || t - words.lookedT > .19) { try { noteLook(t, bitmap, ready); } catch (e) { /* a note is never worth a frame */ } }
  }
  words.last = next; words.lastT = t;
};
// Five times a second: what the frame looks like small, and how much of it is not what it was half a second before.
const noteLook = (t, bitmap, ready) => {
  const f = LOOK_CELLS / RealMath.max(frame.width, frame.height), W = RealMath.max(8, RealMath.round(frame.width * f)), H = RealMath.max(8, RealMath.round(frame.height * f));
  if (!words.small) { words.small = context.call(new OffscreenCanvas(W, H), '2d', { willReadFrequently: true }); words.small.imageSmoothingQuality = 'high'; }
  words.small.clearRect(0, 0, W, H); words.small.drawImage(bitmap, 0, 0, W, H);
  const d = words.small.getImageData(0, 0, W, H).data, before = words.looks.filter((l) => t - l.t > .45 && t - l.t < 1).pop();
  words.looks.push({ t, d }); if (words.looks.length > 6) words.looks.shift();
  words.lookedT = t;
  if (words.visual.length >= 600) return;
  // With the plate or the box they stand on.
  const boxes = ready.map((w) => w.box.map((v, i) => (v + (i < 2 ? -.6 : .6) * w.size) / (i % 2 ? frame.height : frame.width)));
  words.visual.push({ t, changed: before ? changedIn(d, before.d) : null, ...shapesIn(d, W, H, boxes), texts: ready.length, readings: readingsIn(ready), textArea: RealMath.min(1, ready.reduce((n, w) => n + areaOf(cross(w.box, [0, 0, frame.width, frame.height])), 0) / (frame.width * frame.height)) });
};
const wordsSaid = () => JSON.stringify({ words: [...words.all.values()], found: [...words.found.values()], diffs: words.diffs, visual: words.visual });
`;

export interface Written { text: string; font: string; size: number; color: string | null; from: number; to: number; seen: number; still: number; box: [number, number, number, number]; alpha: number }
export interface Found { kind: 'off' | 'over' | 'past' | 'faint'; a: string; b?: string; from: number; to: number; times: number; much: number; /** past: how wide the words and their box are. */ words?: number; box?: number; /** faint: font size, the contrast it needs, and how often the same words were seen with enough of it. */ size?: number; minCR?: number; clear?: number }
export interface StaticHold { from: number; to: number; seconds: number }
export interface FrameDiff { t: number; d: number }
export type ClipEdge = 'top' | 'bottom' | 'left' | 'right';
/** One look at the film, small (looks.ts). Shares are of the frame. */
export interface Look { t: number; /** How much is not what it was half a second before; null when there is nothing to compare. */ changed: number | null; subject: number; spread: number; shapes: number; cut: ClipEdge[]; texts: number; readings: number; textArea: number }
export type VisualFaultKind = 'faint_text' | 'subject_clipped' | 'subject_small' | 'cluttered' | 'quiet_final_third';
export interface VisualFault { kind: VisualFaultKind; message: string; at?: number }
export interface ReadWordsResult { words: Written[]; found: Found[]; holds: StaticHold[]; diffs: FrameDiff[]; visual: Look[] }

const quantile = (list: readonly number[], p: number): number => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))]! : 0;
};

/** Less than this share of the small picture changing in half a second is a film that stands still: a blinking cursor, not a walk. */
export const STILL_SHARE = 0.004;

/** The stretches of 2.5 s or more in which nothing on screen changes. */
export function stillStretches(looks: readonly Look[]): StaticHold[] {
  const out: StaticHold[] = [];
  let from: number | null = null, to = 0;
  const end = () => { if (from !== null && to - from >= 2.45 && out.length < 10) out.push({ from: num(from), to: num(to), seconds: num(to - from) }); from = null; };
  for (const l of looks) {
    if (l.changed === null) continue;
    if (l.changed >= STILL_SHARE) { end(); continue; }
    if (from === null) from = Math.max(0, l.t - 0.5);
    to = l.t;
  }
  end();
  return out;
}

/**
 * Detect sharp scene-transition timestamps from thumbnail frame-to-frame diffs.
 */
export function detectSceneCuts(diffs: readonly FrameDiff[], duration: number, maxCuts = 2): number[] {
  if (diffs.length < 2 || duration < 1.2 || maxCuts <= 0) return [];
  const peaks: FrameDiff[] = [];
  for (let i = 0; i < diffs.length; i++) {
    const cur = diffs[i]!;
    if (cur.t <= 0.4 || cur.t >= duration - 0.4 || cur.d < 20) continue;
    const prev = i > 0 ? diffs[i - 1]!.d : -1;
    const next = i + 1 < diffs.length ? diffs[i + 1]!.d : -1;
    if (cur.d >= prev && cur.d >= next) peaks.push(cur);
  }
  peaks.sort((a, b) => b.d - a.d);
  const chosen: number[] = [];
  for (const p of peaks) {
    if (chosen.some((t) => Math.abs(t - p.t) < 1.2)) continue;
    chosen.push(Math.round(p.t * 100) / 100);
    if (chosen.length >= maxCuts) break;
  }
  return chosen.sort((a, b) => a - b);
}

/** The smallest type that can be read in a film on a phone, as a share of the picture's shorter side: 24 px of 1080. */
export const SMALLEST_READ = 0.022;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const hex = (c: unknown): string | null => (Array.isArray(c) && c.length >= 3 ? `#${c.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(num(v)))).toString(16).padStart(2, '0')).join('')}` : null);
const VALID_EDGES = new Set<ClipEdge>(['top', 'bottom', 'left', 'right']);

/** The worker's notes, read as data: a drawing wrote them, so every field is checked. */
export function readWords(said: unknown): ReadWordsResult {
  let o: { words?: unknown; found?: unknown; diffs?: unknown; visual?: unknown } = {};
  try { o = JSON.parse(String(said)) as typeof o; } catch { /* nothing was noted */ }
  const rows = (v: unknown, cap = 400) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').slice(0, cap) : []);
  const share = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  const visual: Look[] = rows(o?.visual, 600).filter((x) => typeof x.t === 'number' && Number.isFinite(x.t)).map((x) => ({
    t: num(x.t), changed: typeof x.changed === 'number' && Number.isFinite(x.changed) ? share(x.changed) : null, subject: share(x.subject), spread: share(x.spread), shapes: num(x.shapes),
    cut: Array.isArray(x.cut) ? x.cut.filter((e): e is ClipEdge => VALID_EDGES.has(e as ClipEdge)) : [], texts: num(x.texts), readings: num(x.readings), textArea: share(x.textArea),
  }));
  return {
    words: rows(o?.words).filter((w) => typeof w.s === 'string').map((w) => {
      const b = Array.isArray(w.box) ? w.box : [];
      return { text: String(w.s).slice(0, 200), font: String(w.font ?? '').slice(0, 60), size: num(w.size), color: hex(w.color), from: num(w.from), to: num(w.to), seen: num(w.seen), still: num(w.still), box: [num(b[0]), num(b[1]), num(b[2]), num(b[3])], alpha: num(w.alpha) };
    }),
    found: rows(o?.found).filter((f) => (f.kind === 'off' || f.kind === 'over' || f.kind === 'past' || f.kind === 'faint') && f.sure === true && typeof f.a === 'string')
      .map((f) => ({
        kind: f.kind as Found['kind'],
        a: String(f.a).slice(0, 120),
        ...(typeof f.b === 'string' ? { b: f.b.slice(0, 120) } : {}),
        from: num(f.from), to: num(f.to), times: num(f.times), much: num(f.much),
        ...(f.kind === 'past' ? { words: num(f.words), box: num(f.box) } : {}),
        ...(f.kind === 'faint' ? { size: num(f.size), minCR: num(f.minCR), clear: num(f.clear) } : {}),
      })),
    holds: stillStretches(visual),
    diffs: rows(o?.diffs, 1500)
      .filter((x) => typeof x.t === 'number' && Number.isFinite(x.t) && typeof x.d === 'number' && Number.isFinite(x.d))
      .map((x) => ({ t: num(x.t), d: num(x.d) })),
    visual,
  };
}

/** Words, or things to read, on screen together: more than this and nobody knows where to look. */
const MOST_READINGS = 7;
const MOST_TEXTS = 24;
/** Separate shapes on screen together. */
const MOST_SHAPES = 40;

/** What a viewer would notice first: faint words, a subject the frame cuts or that is tiny, too much at once, an ending in which nothing moves. */
export function visualFaults(notes: ReadWordsResult, made: Made & { still: boolean }): VisualFault[] {
  const out: VisualFault[] = [];
  const dur = made.duration ?? 0, still = made.still, when = (t: number) => (still ? {} : { at: t });
  const lasting = still ? 1 : 3;

  const faint = notes.found.filter((f) => f.kind === 'faint' && f.times >= lasting && f.times > (f.clear ?? 0)).sort((a, b) => a.much - b.much)[0];
  if (faint) {
    const need = faint.minCR ?? ((faint.size ?? 0) >= 28 ? 3 : 4.2);
    out.push({
      kind: 'faint_text',
      message: `${said(faint.a)} has low contrast (${faint.much.toFixed(1)}:1, target >= ${need.toFixed(1)}:1)${still ? '' : ` around ${secs(faint.from)}`}. Increase lightness separation or add a backing scrim/outline.`,
      ...when(faint.from),
    });
  }

  // The way in and the way out are not judged: a subject may come from outside the frame and leave it.
  const middle = still ? notes.visual : notes.visual.filter((v) => v.t >= dur * 0.2 && v.t <= dur * 0.9);
  const most = (test: (v: Look) => boolean, part = 0.5): Look[] | null => {
    const hits = middle.filter(test);
    return hits.length >= (still ? 1 : 4) && hits.length >= part * middle.length ? hits : null;
  };

  const edge = (['top', 'bottom', 'left', 'right'] as const).map((e) => ({ e, hits: most((v) => v.cut.includes(e), 0.7) })).filter((x) => x.hits).sort((a, b) => b.hits!.length - a.hits!.length)[0];
  if (edge) {
    out.push({
      kind: 'subject_clipped',
      message: `Main subject appears cut off at the ${edge.e} edge${still ? '' : ` for most of the film (from ${secs(edge.hits![0]!.t)})`}. If that is not meant as a close-up, pull framing back or shrink the subject so its full outline stays inside the safe area.`,
      ...when(edge.hits![0]!.t),
    });
  }

  // A title card has no subject; its words are the picture.
  if (middle.length >= (still ? 1 : 4) && quantile(middle.map((v) => v.textArea), 0.5) < 0.05) {
    const spread = quantile(middle.map((v) => v.spread), 0.85), subject = quantile(middle.map((v) => v.subject), 0.85);
    if (quantile(middle.map((v) => v.subject), 0.5) >= 0.0008 && spread < 0.08 && subject < 0.035) {
      out.push({
        kind: 'subject_small',
        message: `Main subject looks very small (it and everything beside it span ${(spread * 100).toFixed(1)}% of the frame). Scale up the hero subject to fill more of the safe area.`,
      });
    }
  }

  // A page is read at leisure; a film is not.
  const crowded = still ? null : most((v) => v.readings > MOST_READINGS || v.texts > MOST_TEXTS || v.shapes > MOST_SHAPES);
  if (crowded) {
    const v = crowded[0]!;
    out.push({
      kind: 'cluttered',
      message: `Frame appears crowded (${v.readings} separate things to read, ${v.shapes} separate shapes around ${secs(v.t)}). Focus on one clear focal point and sequence secondary labels across separate beats.`,
      at: v.t,
    });
  }

  // A finished chart may stand for a moment to be read. A third of the film is too long.
  const end = still || dur < 5 ? undefined : notes.holds.find((h) => h.to >= dur - 0.45 && h.seconds >= Math.max(2.5, dur / 3));
  if (end && notes.visual.some((v) => (v.changed ?? 0) >= STILL_SHARE)) {
    out.push({
      kind: 'quiet_final_third',
      message: `Nothing moves for the last ${secs(end.seconds)}, a third of the film or more. Keep a subtle camera push, living light, or resolving beat through the end.`,
      at: end.from,
    });
  }
  return out;
}

/** Advisory notes for dead static holds (>=2.5 s mid-film, >=3.0 s ending) to keep pacing lively. */
export function pacingFaults(holds: readonly StaticHold[], made: { duration?: number; still: boolean }): string[] {
  const dur = made.duration ?? 0;
  if (made.still || dur < 5 || !holds.length) return [];
  const kept = holds.filter((h) => {
    const isEnd = h.to >= dur - 0.3;
    return isEnd ? h.seconds >= 3.0 : h.seconds >= 2.5;
  }).sort((a, b) => b.seconds - a.seconds).slice(0, 3);
  return kept.map((h) => `Static hold for ${secs(h.seconds)} (${secs(h.from)}-${secs(h.to)}): add subtle camera push, ambient motion, or tighter beat pacing.`);
}

const said = (s: string) => JSON.stringify(s.length > 48 ? `${s.slice(0, 45)}...` : s);
const secs = (t: number) => `${Math.round(t * 10) / 10} s`;

/** What is wrong with the words, each in one sentence with its time. At most five, the longest-lasting first, then type too small to read. */
export function wordFaults(notes: { words: Written[]; found: Found[] }, made: Made & { still: boolean }): string[] {
  // Faint words are named by visualFaults.
  const lasts = (f: Found) => f.kind !== 'faint' && (made.still || f.times >= 3);
  const when = (f: Found) => (made.still ? '' : ` at ${secs(f.from)}`);
  const px = Math.round, line = (f: Found) => (f.kind === 'off' ? `${said(f.a)} runs ${px(f.much)} px off the frame${when(f)}.`
    : f.kind === 'past' ? `${said(f.a)} sticks ${px(f.much)} px out of its box${when(f)}: the words are ${px(f.words ?? 0)} px wide, the box ${px(f.box ?? 0)}.`
      : `${said(f.a)} and ${said(f.b ?? '')} are on top of each other${when(f)}.`);
  return [...notes.found.filter(lasts).sort((p, q) => q.times - p.times).slice(0, 5).map(line), ...tooSmall(notes.words, made)];
}

/** One line for the words of a film that are too small on a phone. A page or a picture can be held closer, so it is not judged. */
function tooSmall(written: readonly Written[], made: Made & { still: boolean }): string[] {
  const least = Math.ceil(SMALLEST_READ * Math.min(made.width ?? 0, made.height ?? 0));
  const small = made.still ? [] : written.filter((w) => w.size > 0 && w.size < least - 0.5 && w.alpha >= 0.5 && w.still >= 0.5 && w.text.trim().length > 2).sort((a, b) => a.size - b.size);
  const rest = small.length > 1 ? `, and ${small.length - 1} more` : '';
  return small.length ? [`${said(small[0]!.text)} is ${Math.round(small[0]!.size)} px high${rest}: too small to read on a phone. From ${least} px it can be read.`] : [];
}

/** Deduplicated on-screen strings held long enough to read, returned in plain text so spelling typos are easy to catch. */
export function visibleWords(written: readonly Written[], still: boolean): string[] {
  const seen = new Set<string>();
  const all: string[] = [];
  for (const w of written) {
    if (!(still || w.to - w.from >= 0.25) || w.alpha < 0.3) continue;
    const text = w.text.trim();
    if (!text) continue;
    const clipped = text.length > 80 ? text.slice(0, 80) : text;
    if (seen.has(clipped)) continue;
    seen.add(clipped);
    all.push(clipped);
  }
  if (all.length <= 30) return all;
  const wordsFirst = all.filter((s) => /[A-Za-z]/.test(s));
  const rest = all.filter((s) => !/[A-Za-z]/.test(s));
  return [...wordsFirst, ...rest].slice(0, 30);
}
