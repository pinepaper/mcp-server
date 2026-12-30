/**
 * What a drawing writes on its frames: which words, where, in what type, and for how long.
 *
 * The sealed worker notes every fillText of about ten frames a second as the film is made (nothing is drawn twice, and
 * nothing about the picture changes). From that come the checks a sheet of frames is easily misread on: words that run off
 * the frame, words on top of words, words wider than the box they stand on, words gone before they can be read. A drawing may paint a new scene over an old one, so
 * a finding also needs the words' own colour to be there in the finished picture; when that cannot be told, nothing is said.
 */
import type { Made } from './source.js';

/** Samples a second. */
export const NOTES_A_SECOND = 10;

/** Worker code, after the drawing helpers: `canvas`, `cx` and `frame` are the worker's own. */
export const WORDS_SOURCE: string = String.raw`
const words = { on: null, boxes: [], path: null, n: 0, inBox: new Set(), last: new Map(), lastT: -9, seenAt: new Set(), all: new Map(), found: new Map(), reads: 0, side: null, rgbCache: new Map(), swatch: null, thumb: null, prevThumb: null, holdStart: null, holds: [], diffs: [], visual: [] };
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
const noteBox = (c, x, y, w, h) => {
  const color = rgbOf(c.fillStyle), T = c.getTransform(), k = canvas.width / frame.width;
  if ((color ? color[3] : 1) * c.globalAlpha < .5 || RealMath.abs(T.b) > 1e-3 || RealMath.abs(T.c) > 1e-3) return;
  const X = [T.a * x + T.e, T.a * (x + w) + T.e].map((v) => v / k), Y = [T.d * y + T.f, T.d * (y + h) + T.f].map((v) => v / k);
  const box = [RealMath.min(...X), RealMath.min(...Y), RealMath.max(...X), RealMath.max(...Y)];
  if (box.every(Number.isFinite) && words.boxes.length < 2000) words.boxes.push({ box, n: words.n++ });
};
const hearBoxes = (c) => {
  const on = (name, then) => { const was = c[name]; c[name] = function (...a) { if (words.on) { try { then(a); } catch (e) { /* a note is never worth a frame */ } } return was.apply(c, a); }; };
  on('beginPath', () => { words.path = []; });
  for (const n of ['rect', 'roundRect']) on(n, (a) => { if (words.path) words.path.push(a.slice(0, 4).map(Number)); });
  for (const n of ['moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'bezierCurveTo', 'quadraticCurveTo']) on(n, () => { words.path = null; });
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
  words.on.push({ s, box, n: words.n++, alpha, color, paint: isPaint, font: String(f[2]).trim(), size: f[1] * RealMath.sqrt(RealMath.abs(T.a * T.d - T.b * T.c)) / k, rot: RealMath.atan2(T.b, T.a),
    ink: [{ s, x, y, font: c.font, space: c.letterSpacing, align: c.textAlign, base: c.textBaseline, stroke: isStroke, lw: isStroke ? c.lineWidth : 0, T: [T.a / k, T.b / k, T.c / k, T.d / k, T.e / k, T.f / k] }] });
};
const cross = (a, b) => [RealMath.max(a[0], b[0]), RealMath.max(a[1], b[1]), RealMath.min(a[2], b[2]), RealMath.min(a[3], b[3])];
const areaOf = (b) => RealMath.max(0, b[2] - b[0]) * RealMath.max(0, b[3] - b[1]);
// Letters written one at a time are one word, and a shadow under a word is not a second one.
const joined = (raw) => {
  const out = [];
  for (const w of raw) {
    const p = out[out.length - 1];
    if (p && p.s === w.s && areaOf(cross(p.box, w.box)) > .5 * areaOf(w.box)) { out[out.length - 1] = w; continue; }
    const gap = p ? w.box[0] - p.box[2] : 0;
    if (p && [...w.s].length <= 2 && p.font === w.font && RealMath.abs(p.size - w.size) < .3 * w.size && RealMath.abs(p.rot - w.rot) < .3
      && RealMath.abs((p.box[1] + p.box[3]) - (w.box[1] + w.box[3])) < 1.4 * w.size && gap > -.35 * w.size && gap < 1.1 * w.size && (p.letters || [...p.s].length <= 2)) {
      p.s += (gap > .28 * w.size ? ' ' : '') + w.s; p.box = [p.box[0], RealMath.min(p.box[1], w.box[1]), w.box[2], RealMath.max(p.box[3], w.box[3])];
      p.alpha = RealMath.min(p.alpha, w.alpha); p.n = w.n; p.letters = true; p.ink = p.ink.concat(w.ink); continue;
    }
    out.push({ ...w });
  }
  return out;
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
  const b = boxes.filter((q) => q.n < w.n && q.box[0] < x && q.box[2] > x && q.box[1] < y && q.box[3] > y).pop();
  // Words past the page itself are named as such.
  if (!b || (b.box[2] - b.box[0] >= frame.width - 1 && b.box[3] - b.box[1] >= frame.height - 1)) return null;
  const high = b.box[3] - b.box[1], wide = b.box[2] - b.box[0], tall = w.box[3] - w.box[1];
  return high >= tall && high <= 3.2 * w.size && wide >= .5 * (w.box[2] - w.box[0]) ? b.box : null;
};
const noteFrame = (t, bitmap) => {
  const boxes = words.boxes, wasBoxes = words.inBox; words.boxes = []; words.n = 0; words.path = null;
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
  const only = words.still, ready = now.filter((w) => (w.still || only) && w.alpha >= .5 && (w.color || w.paint) && w.box[2] > 0 && w.box[3] > 0 && w.box[0] < frame.width && w.box[1] < frame.height);
  const relLum = (r, g, b) => {
    const lin = (c) => { c /= 255; return c <= .04045 ? c / 12.92 : RealMath.pow((c + .055) / 1.055, 2.4); };
    return .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
  };
  const contrastPair = (l1, l2) => (RealMath.max(l1, l2) + .05) / (RealMath.min(l1, l2) + .05);
  const medianNum = (arr) => {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b), m = s.length >> 1;
    return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const textContrast = (bitmap, box) => {
    const k = bitmap.width / frame.width, pad = 6;
    const b = cross([box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], [0, 0, frame.width, frame.height]);
    const w = b[2] - b[0], h = b[3] - b[1];
    if (!(w >= 4 && h >= 4)) return null;
    const f = RealMath.min(1, 200 / RealMath.max(w * k, h * k));
    const W = RealMath.max(4, RealMath.round(w * k * f)), H = RealMath.max(4, RealMath.round(h * k * f));
    const pxPad = RealMath.max(1, RealMath.round(pad * k * f));
    if (!words.side) words.side = context.call(new OffscreenCanvas(260, 260), '2d', { willReadFrequently: true });
    words.side.clearRect(0, 0, W, H); words.side.drawImage(bitmap, b[0] * k, b[1] * k, w * k, h * k, 0, 0, W, H);
    const d = words.side.getImageData(0, 0, W, H).data;
    const border = [], inner = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, L = relLum(d[i], d[i + 1], d[i + 2]);
        if (x < pxPad || x >= W - pxPad || y < pxPad || y >= H - pxPad) border.push(L);
        else inner.push(L);
      }
    }
    if (!border.length || !inner.length) return null;
    const lBg = medianNum(border);
    const dists = inner.map((L) => [RealMath.abs(L - lBg), L]).sort((p, q) => p[0] - q[0]);
    const idx = RealMath.min(dists.length - 1, RealMath.floor(dists.length * .92));
    return contrastPair(dists[idx][1], lBg);
  };
  const analyzeThumb = (cur, TW, TH, textBoxesNorm) => {
    const topR = [], topG = [], topB = [], botR = [], botG = [], botB = [];
    for (let x = 0; x < TW; x++) {
      const ti = x * 4, bi = ((TH - 1) * TW + x) * 4;
      topR.push(cur[ti]); topG.push(cur[ti + 1]); topB.push(cur[ti + 2]);
      botR.push(cur[bi]); botG.push(cur[bi + 1]); botB.push(cur[bi + 2]);
    }
    const tR = medianNum(topR), tG = medianNum(topG), tB = medianNum(topB);
    const bR = medianNum(botR), bG = medianNum(botG), bB = medianNum(botB);
    const fg = new Uint8Array(TW * TH), masked = new Uint8Array(TW * TH);
    for (const nb of textBoxesNorm) {
      const x0 = RealMath.max(0, RealMath.floor(nb[0] * TW) - 1), x1 = RealMath.min(TW - 1, RealMath.ceil(nb[2] * TW) + 1);
      const y0 = RealMath.max(0, RealMath.floor(nb[1] * TH) - 1), y1 = RealMath.min(TH - 1, RealMath.ceil(nb[3] * TH) + 1);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) masked[y * TW + x] = 1;
    }
    let fgCount = 0, validCount = 0, minX = TW, maxX = -1, minY = TH, maxY = -1;
    for (let y = 0; y < TH; y++) {
      const u = TH > 1 ? y / (TH - 1) : 0;
      const bgR = tR + (bR - tR) * u, bgG = tG + (bG - tG) * u, bgB = tB + (bB - tB) * u;
      for (let x = 0; x < TW; x++) {
        const idx = y * TW + x;
        if (masked[idx]) continue;
        validCount++;
        const i = idx * 4;
        const dist = RealMath.abs(cur[i] - bgR) + RealMath.abs(cur[i + 1] - bgG) + RealMath.abs(cur[i + 2] - bgB);
        if (dist > 48) {
          fg[idx] = 1; fgCount++;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    const fgShare = validCount ? fgCount / validCount : 0;
    const bboxArea = fgCount > 0 ? ((maxX - minX + 1) * (maxY - minY + 1)) / (TW * TH) : 0;
    const clippedEdges = [];
    if (fgShare >= .03 && fgShare <= .62) {
      const checkEdge = (name, len, cellAt) => {
        let contact = 0, deep = 0;
        for (let k = 0; k < len; k++) {
          if (cellAt(k, 0)) {
            contact++;
            if (cellAt(k, 1) && cellAt(k, 2)) deep++;
          }
        }
        const frac = contact / len;
        if (contact >= 2 && frac >= .06 && frac <= .55 && deep >= 1) clippedEdges.push(name);
      };
      checkEdge('top', TW, (x, d) => d < TH && fg[d * TW + x]);
      checkEdge('bottom', TW, (x, d) => d < TH && fg[(TH - 1 - d) * TW + x]);
      checkEdge('left', TH, (y, d) => d < TW && fg[y * TW + d]);
      checkEdge('right', TH, (y, d) => d < TW && fg[y * TW + (TW - 1 - d)]);
    }
    const seen = new Uint8Array(TW * TH); let fgBlobs = 0;
    const qx = [], qy = [];
    for (let y = 0; y < TH; y++) {
      for (let x = 0; x < TW; x++) {
        const start = y * TW + x;
        if (!fg[start] || seen[start]) continue;
        let size = 0; seen[start] = 1; qx.length = 0; qy.length = 0; qx.push(x); qy.push(y);
        for (let h = 0; h < qx.length; h++) {
          const cx0 = qx[h], cy0 = qy[h]; size++;
          if (cx0 > 0) { const ni = cy0 * TW + cx0 - 1; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0 - 1); qy.push(cy0); } }
          if (cx0 + 1 < TW) { const ni = cy0 * TW + cx0 + 1; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0 + 1); qy.push(cy0); } }
          if (cy0 > 0) { const ni = (cy0 - 1) * TW + cx0; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0); qy.push(cy0 - 1); } }
          if (cy0 + 1 < TH) { const ni = (cy0 + 1) * TW + cx0; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0); qy.push(cy0 + 1); } }
        }
        if (size >= 4) fgBlobs++;
      }
    }
    return { fgShare, bboxArea, clippedEdges, fgBlobs };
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
    if (bitmap && a.s.trim().length >= 2 && a.box[2] - a.box[0] >= 8 && a.box[3] - a.box[1] >= 8) {
      const cr = textContrast(bitmap, a.box);
      if (cr !== null && cr < minCR) {
        find('faint', a, null, cr, () => true, { size: a.size, minCR });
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
        if (diff < 1.2) {
          if (words.holdStart === null) words.holdStart = words.lastT;
        } else {
          if (words.holdStart !== null && words.lastT - words.holdStart >= 2.5 && words.holds.length < 10) {
            words.holds.push({ from: words.holdStart, to: words.lastT, seconds: words.lastT - words.holdStart });
          }
          words.holdStart = null;
        }
      }
      if (words.visual.length < 400) {
        const textBoxesNorm = ready.map((w) => [
          clamp(w.box[0] / frame.width, 0, 1), clamp(w.box[1] / frame.height, 0, 1),
          clamp(w.box[2] / frame.width, 0, 1), clamp(w.box[3] / frame.height, 0, 1),
        ]);
        const textArea = textBoxesNorm.reduce((acc, nb) => acc + RealMath.max(0, nb[2] - nb[0]) * RealMath.max(0, nb[3] - nb[1]), 0);
        const vm = analyzeThumb(cur, TW, TH, textBoxesNorm);
        words.visual.push({ t, d: diff, fgShare: vm.fgShare, bboxArea: vm.bboxArea, clippedEdges: vm.clippedEdges, fgBlobs: vm.fgBlobs, textCount: ready.length, textArea: RealMath.min(1, textArea) });
      }
      if (!words.still) words.prevThumb = new Uint8ClampedArray(cur);
    } catch (e) { /* a pacing note is never worth a frame */ }
  }
  words.last = next; words.lastT = t;
};
const wordsSaid = () => {
  const holds = words.holds.slice();
  if (words.holdStart !== null && words.lastT - words.holdStart >= 2.5 && holds.length < 10) {
    holds.push({ from: words.holdStart, to: words.lastT, seconds: words.lastT - words.holdStart });
  }
  return JSON.stringify({ words: [...words.all.values()], found: [...words.found.values()], holds, diffs: words.diffs, visual: words.visual });
};
`;

export interface Written { text: string; font: string; size: number; color: string | null; from: number; to: number; seen: number; still: number; box: [number, number, number, number]; alpha: number }
export interface Found { kind: 'off' | 'over' | 'past' | 'faint'; a: string; b?: string; from: number; to: number; times: number; much: number; /** past: how wide the words and their box are. */ words?: number; box?: number; /** faint: font size and contrast threshold. */ size?: number; minCR?: number }
export interface StaticHold { from: number; to: number; seconds: number }
export interface FrameDiff { t: number; d: number }
export type ClipEdge = 'top' | 'bottom' | 'left' | 'right';
export interface ThumbMetrics { fgShare: number; bboxArea: number; clippedEdges: ClipEdge[]; fgBlobs: number }
export interface VisualSample extends ThumbMetrics { t: number; d: number; textCount: number; textArea: number }
export type VisualFaultKind = 'faint_text' | 'subject_clipped' | 'subject_small' | 'cluttered' | 'quiet_final_third';
export interface VisualFault { kind: VisualFaultKind; message: string; at?: number }
export interface ReadWordsResult { words: Written[]; found: Found[]; holds: StaticHold[]; diffs: FrameDiff[]; visual: VisualSample[] }

/** WCAG 2.1 relative luminance for 0..255 sRGB channel values. */
export function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const v = Math.max(0, Math.min(255, c)) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2.1 contrast ratio between two relative luminances. */
export function contrastRatio(l1: number, l2: number): number {
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function medianOf(arr: readonly number[]): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length & 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function percentileOf(arr: readonly number[], p: number): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.floor((s.length - 1) * p)));
  return s[idx]!;
}

/**
 * Measure contrast between foreground text strokes inside a padded sample box
 * and the surrounding border ring background.
 */
export function measureTextBoxContrast(rgba: Uint8ClampedArray, w: number, h: number, pad: number): number | null {
  if (w < 4 || h < 4 || rgba.length < w * h * 4) return null;
  const p = Math.max(1, Math.min(Math.floor(Math.min(w, h) / 3), Math.round(pad)));
  const border: number[] = [];
  const inner: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = relativeLuminance(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
      if (x < p || x >= w - p || y < p || y >= h - p) border.push(lum);
      else inner.push(lum);
    }
  }
  if (!border.length || !inner.length) return null;
  const lBg = medianOf(border);
  const separated = inner.map((lum) => [Math.abs(lum - lBg), lum] as const).sort((a, b) => a[0] - b[0]);
  const pick = separated[Math.min(separated.length - 1, Math.floor(separated.length * 0.92))]!;
  return contrastRatio(pick[1], lBg);
}

/**
 * Estimate non-text subject coverage, bounding-box area, localized edge clipping,
 * and visual component count from a small RGBA thumbnail.
 */
export function analyzeThumbMetrics(
  rgba: Uint8ClampedArray,
  tw: number,
  th: number,
  textBoxesNorm: ReadonlyArray<[number, number, number, number]> = [],
): ThumbMetrics {
  const topR: number[] = [], topG: number[] = [], topB: number[] = [];
  const botR: number[] = [], botG: number[] = [], botB: number[] = [];
  for (let x = 0; x < tw; x++) {
    const ti = x * 4;
    const bi = ((th - 1) * tw + x) * 4;
    topR.push(rgba[ti]!); topG.push(rgba[ti + 1]!); topB.push(rgba[ti + 2]!);
    botR.push(rgba[bi]!); botG.push(rgba[bi + 1]!); botB.push(rgba[bi + 2]!);
  }
  const tR = medianOf(topR), tG = medianOf(topG), tB = medianOf(topB);
  const bR = medianOf(botR), bG = medianOf(botG), bB = medianOf(botB);
  const fg = new Uint8Array(tw * th);
  const masked = new Uint8Array(tw * th);
  for (const nb of textBoxesNorm) {
    const x0 = Math.max(0, Math.floor(nb[0] * tw) - 1);
    const x1 = Math.min(tw - 1, Math.ceil(nb[2] * tw) + 1);
    const y0 = Math.max(0, Math.floor(nb[1] * th) - 1);
    const y1 = Math.min(th - 1, Math.ceil(nb[3] * th) + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) masked[y * tw + x] = 1;
  }
  let fgCount = 0, validCount = 0, minX = tw, maxX = -1, minY = th, maxY = -1;
  for (let y = 0; y < th; y++) {
    const u = th > 1 ? y / (th - 1) : 0;
    const bgR = tR + (bR - tR) * u;
    const bgG = tG + (bG - tG) * u;
    const bgB = tB + (bB - tB) * u;
    for (let x = 0; x < tw; x++) {
      const idx = y * tw + x;
      if (masked[idx]) continue;
      validCount++;
      const i = idx * 4;
      const dist = Math.abs(rgba[i]! - bgR) + Math.abs(rgba[i + 1]! - bgG) + Math.abs(rgba[i + 2]! - bgB);
      if (dist > 48) {
        fg[idx] = 1;
        fgCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const fgShare = validCount ? fgCount / validCount : 0;
  const bboxArea = fgCount > 0 ? ((maxX - minX + 1) * (maxY - minY + 1)) / (tw * th) : 0;
  const clippedEdges: ClipEdge[] = [];
  if (fgShare >= 0.03 && fgShare <= 0.62) {
    const checkEdge = (name: ClipEdge, len: number, cellAt: (k: number, d: number) => boolean) => {
      let contact = 0, deep = 0;
      for (let k = 0; k < len; k++) {
        if (cellAt(k, 0)) {
          contact++;
          if (cellAt(k, 1) && cellAt(k, 2)) deep++;
        }
      }
      const frac = contact / len;
      if (contact >= 2 && frac >= 0.06 && frac <= 0.55 && deep >= 1) clippedEdges.push(name);
    };
    checkEdge('top', tw, (x, d) => d < th && fg[d * tw + x] === 1);
    checkEdge('bottom', tw, (x, d) => d < th && fg[(th - 1 - d) * tw + x] === 1);
    checkEdge('left', th, (y, d) => d < tw && fg[y * tw + d] === 1);
    checkEdge('right', th, (y, d) => d < tw && fg[y * tw + (tw - 1 - d)] === 1);
  }
  const seen = new Uint8Array(tw * th);
  let fgBlobs = 0;
  const qx: number[] = [], qy: number[] = [];
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const start = y * tw + x;
      if (!fg[start] || seen[start]) continue;
      let size = 0;
      seen[start] = 1; qx.length = 0; qy.length = 0; qx.push(x); qy.push(y);
      for (let h = 0; h < qx.length; h++) {
        const cx0 = qx[h]!, cy0 = qy[h]!;
        size++;
        if (cx0 > 0) { const ni = cy0 * tw + cx0 - 1; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0 - 1); qy.push(cy0); } }
        if (cx0 + 1 < tw) { const ni = cy0 * tw + cx0 + 1; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0 + 1); qy.push(cy0); } }
        if (cy0 > 0) { const ni = (cy0 - 1) * tw + cx0; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0); qy.push(cy0 - 1); } }
        if (cy0 + 1 < th) { const ni = (cy0 + 1) * tw + cx0; if (fg[ni] && !seen[ni]) { seen[ni] = 1; qx.push(cx0); qy.push(cy0 + 1); } }
      }
      if (size >= 4) fgBlobs++;
    }
  }
  return { fgShare, bboxArea, clippedEdges, fgBlobs };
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
  let o: { words?: unknown; found?: unknown; holds?: unknown; diffs?: unknown; visual?: unknown } = {};
  try { o = JSON.parse(String(said)) as typeof o; } catch { /* nothing was noted */ }
  const rows = (v: unknown, cap = 400) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').slice(0, cap) : []);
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
        ...(f.kind === 'faint' ? { size: num(f.size), minCR: num(f.minCR) } : {}),
      })),
    holds: rows(o?.holds, 10)
      .filter((h) => typeof h.from === 'number' && Number.isFinite(h.from) && typeof h.to === 'number' && Number.isFinite(h.to) && typeof h.seconds === 'number' && Number.isFinite(h.seconds) && h.seconds > 0)
      .map((h) => ({ from: num(h.from), to: num(h.to), seconds: num(h.seconds) })),
    diffs: rows(o?.diffs, 1500)
      .filter((x) => typeof x.t === 'number' && Number.isFinite(x.t) && typeof x.d === 'number' && Number.isFinite(x.d))
      .map((x) => ({ t: num(x.t), d: num(x.d) })),
    visual: rows(o?.visual, 400)
      .filter((x) => typeof x.t === 'number' && Number.isFinite(x.t))
      .map((x) => ({
        t: num(x.t),
        d: num(x.d),
        fgShare: typeof x.fgShare === 'number' && Number.isFinite(x.fgShare) ? x.fgShare : 0,
        bboxArea: typeof x.bboxArea === 'number' && Number.isFinite(x.bboxArea) ? x.bboxArea : 0,
        clippedEdges: Array.isArray(x.clippedEdges) ? x.clippedEdges.filter((e): e is ClipEdge => VALID_EDGES.has(e as ClipEdge)) : [],
        fgBlobs: typeof x.fgBlobs === 'number' && Number.isFinite(x.fgBlobs) ? x.fgBlobs : 0,
        textCount: typeof x.textCount === 'number' && Number.isFinite(x.textCount) ? x.textCount : 0,
        textArea: typeof x.textArea === 'number' && Number.isFinite(x.textArea) ? x.textArea : 0,
      })),
  };
}

/**
 * Evaluate the five automated visual checks: faint text, localized subject clipping,
 * small subject, cluttered frames, and quiet final third.
 */
export function visualFaults(notes: ReadWordsResult, made: Made & { still: boolean }): VisualFault[] {
  const out: VisualFault[] = [];
  const dur = made.duration ?? 0;
  const minPersist = made.still ? 1 : 3;

  const faint = notes.found
    .filter((f) => f.kind === 'faint' && f.times >= minPersist)
    .sort((a, b) => a.much - b.much)[0];
  if (faint) {
    const threshold = faint.minCR ?? ((faint.size ?? 0) >= 28 ? 3.0 : 4.2);
    out.push({
      kind: 'faint_text',
      message: `${said(faint.a)} has low contrast (${faint.much.toFixed(1)}:1, target >= ${threshold.toFixed(1)}:1)${made.still ? '' : ` around ${secs(faint.from)}`}. Increase lightness separation or add a backing scrim/outline.`,
      ...(made.still ? {} : { at: faint.from }),
    });
  }

  const bodyVis = made.still ? notes.visual : notes.visual.filter((v) => v.t >= dur * 0.15 && v.t <= dur * 0.90 && v.d < 8);
  const clipCounts = new Map<ClipEdge, { count: number; firstT: number }>();
  for (const v of bodyVis) {
    for (const edge of v.clippedEdges) {
      const prev = clipCounts.get(edge);
      if (prev) prev.count++;
      else clipCounts.set(edge, { count: 1, firstT: v.t });
    }
  }
  const clipNeed = made.still ? 1 : 5;
  const worstClip = [...clipCounts.entries()].filter(([, c]) => c.count >= clipNeed).sort((a, b) => b[1].count - a[1].count)[0];
  if (worstClip) {
    out.push({
      kind: 'subject_clipped',
      message: `Main subject appears cut off at the ${worstClip[0]} edge${made.still ? '' : ` (${worstClip[1].count} settled frames from ${secs(worstClip[1].firstT)})`}. Pull framing back or shrink subject so its full outline stays inside the safe area.`,
      ...(made.still ? {} : { at: worstClip[1].firstT }),
    });
  }

  const midVis = made.still ? notes.visual : notes.visual.filter((v) => v.t >= dur * 0.20 && v.t <= dur * 0.85);
  if (midVis.length >= (made.still ? 1 : 5)) {
    const medFg = medianOf(midVis.map((v) => v.fgShare));
    const p85Bbox = percentileOf(midVis.map((v) => v.bboxArea), 0.85);
    const p85Fg = percentileOf(midVis.map((v) => v.fgShare), 0.85);
    if (medFg >= 0.004 && p85Bbox < 0.08 && p85Fg < 0.035) {
      out.push({
        kind: 'subject_small',
        message: `Main subject looks very small (85th-percentile footprint ${(p85Bbox * 100).toFixed(1)}% of frame, foreground ${(p85Fg * 100).toFixed(1)}%). Scale up the hero subject to fill more of the safe area.`,
      });
    }
  }

  const clutteredSamples = notes.visual.filter((v) => v.textCount >= 7 || (v.textCount >= 5 && v.textArea > 0.30) || (v.fgBlobs >= 7 && v.textCount >= 4));
  if (clutteredSamples.length >= (made.still ? 1 : 5)) {
    const first = clutteredSamples[0]!;
    out.push({
      kind: 'cluttered',
      message: `Frame appears crowded (${first.textCount} text items, ${first.fgBlobs} separate shapes${made.still ? '' : ` around ${secs(first.t)}`}). Focus on one clear focal point and sequence secondary labels across separate beats.`,
      ...(made.still ? {} : { at: first.t }),
    });
  }

  if (!made.still && dur >= 5 && notes.diffs.length >= 6) {
    const split = dur * 0.667;
    const first = notes.diffs.filter((x) => x.t < split);
    const last = notes.diffs.filter((x) => x.t >= split);
    if (first.length >= 3 && last.length >= 3) {
      const meanFirst = first.reduce((a, x) => a + x.d, 0) / first.length;
      const meanLast = last.reduce((a, x) => a + x.d, 0) / last.length;
      const staticLast = last.filter((x) => x.d < 1.2).length / last.length;
      let longest = 0, runStart: number | null = null;
      for (const x of last) {
        if (x.d < 1.2) {
          if (runStart === null) runStart = x.t;
          longest = Math.max(longest, x.t - runStart);
        } else {
          runStart = null;
        }
      }
      if (meanFirst >= 1.5 && (staticLast >= 0.80 || (meanLast < 0.65 && longest >= Math.max(2.0, dur * 0.25)))) {
        out.push({
          kind: 'quiet_final_third',
          message: `The final third is nearly static (${Math.round(staticLast * 100)}% still frames, avg motion ${meanLast.toFixed(2)} vs ${meanFirst.toFixed(2)} earlier). Keep a subtle camera push, living light, or resolving beat through the end.`,
          at: Math.round(split * 10) / 10,
        });
      }
    }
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
  const lasts = (f: Found) => made.still || f.times >= 3;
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
