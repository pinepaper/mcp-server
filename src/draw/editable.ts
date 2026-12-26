/**
 * A drawn picture as an editable scene: each part a named group, each shape a path, each word real text.
 *
 * The sealed worker paints the picture once and notes what is painted (RECORD_SOURCE): the shape in the picture's own measure, its
 * paint, and the part it belongs to. What comes out is a list, read as data. The studio page then makes items from the list
 * (buildEditableCode). The drawing's code never runs there.
 *
 * What no item can hold, such as a 3D view or a blur, comes along as a picture of that one thing, and is counted.
 */
import { LOAD_FACES_JS } from '../types/code-generator.js';
import { jsLiteral } from '../utils/js-literal.js';
import { DRAW_FONTS } from './fonts.js';

/** Worker code. `recordOn` goes under every other listener, so it hears what truly reaches the canvas. */
export const RECORD_SOURCE: string = String.raw`
const noted = { ops: [], clip: [], kept: [], jobs: [], grads: new WeakMap(), run: 0, part: -2 };
const pathNote = () => ({ d: [], at: null, from: null });
const into = (p, T) => {
  const n = (v) => RealMath.round(v * 1000) / 1000, P = (x, y) => [n(T.a * x + T.c * y + T.e), n(T.b * x + T.d * y + T.f)];
  const good = (...v) => v.every(Number.isFinite), start = (x, y) => { if (!p.at) o.moveTo(x, y); };
  const o = {
    moveTo(x, y) { if (!good(x, y)) return; p.at = p.from = P(x, y); p.d.push('M' + p.at); },
    lineTo(x, y) { if (!good(x, y)) return; if (!p.at) return o.moveTo(x, y); p.at = P(x, y); p.d.push('L' + p.at); },
    bezierCurveTo(a, b, c, d, x, y) { if (!good(a, b, c, d, x, y)) return; start(a, b); p.at = P(x, y); p.d.push('C' + P(a, b) + ' ' + P(c, d) + ' ' + p.at); },
    quadraticCurveTo(a, b, x, y) { if (!good(a, b, x, y)) return; start(a, b); p.at = P(x, y); p.d.push('Q' + P(a, b) + ' ' + p.at); },
    closePath() { if (p.from) { p.d.push('Z'); p.at = p.from; } },
    rect(x, y, w, h) { if (!good(x, y, w, h)) return; o.moveTo(x, y); o.lineTo(x + w, y); o.lineTo(x + w, y + h); o.lineTo(x, y + h); o.closePath(); },
    arc(x, y, r, a, b, back) { o.ellipse(x, y, r, r, 0, a, b, back); },
    ellipse(x, y, rx, ry, rot, a, b, back) {
      if (!good(x, y, rx, ry, rot, a, b)) return;
      let s = back ? a - b : b - a; const full = RealMath.PI * 2;
      s = s >= full ? full : ((s % full) + full) % full; if (back) s = -s;
      const c = RealMath.cos(rot), q = RealMath.sin(rot), E = (u, v) => [x + rx * u * c - ry * v * q, y + rx * u * q + ry * v * c], k = RealMath.max(1, RealMath.ceil(RealMath.abs(s) / (RealMath.PI / 2) - 1e-9)), g = s / k, t = 4 / 3 * RealMath.tan(g / 4);
      const f = E(RealMath.cos(a), RealMath.sin(a)); if (p.at) o.lineTo(...f); else o.moveTo(...f);
      for (let i = 0; i < k && s; i++) { const m = a + i * g, e = m + g, cm = RealMath.cos(m), sm = RealMath.sin(m), ce = RealMath.cos(e), se = RealMath.sin(e); o.bezierCurveTo(...E(cm - t * sm, sm + t * cm), ...E(ce + t * se, se - t * ce), ...E(ce, se)); }
    },
    arcTo(x1, y1, x2, y2, r) {
      if (!good(x1, y1, x2, y2, r)) return; if (!p.at) return o.moveTo(x1, y1);
      const I = T.inverse(), x0 = I.a * p.at[0] + I.c * p.at[1] + I.e, y0 = I.b * p.at[0] + I.d * p.at[1] + I.f, l1 = RealMath.hypot(x0 - x1, y0 - y1), l2 = RealMath.hypot(x2 - x1, y2 - y1);
      const ux = (x0 - x1) / l1, uy = (y0 - y1) / l1, vx = (x2 - x1) / l2, vy = (y2 - y1) / l2, turn = ux * vy - uy * vx;
      if (!l1 || !l2 || !r || RealMath.abs(turn) < 1e-9) return o.lineTo(x1, y1);
      const half = RealMath.acos(RealMath.max(-1, RealMath.min(1, ux * vx + uy * vy))) / 2, far = r / RealMath.tan(half), mid = r / RealMath.sin(half), bx = ux + vx, by = uy + vy, bl = RealMath.hypot(bx, by), cx0 = x1 + bx / bl * mid, cy0 = y1 + by / bl * mid;
      o.arc(cx0, cy0, r, RealMath.atan2(y1 + uy * far - cy0, x1 + ux * far - cx0), RealMath.atan2(y1 + vy * far - cy0, x1 + vx * far - cx0), turn > 0);
    },
    roundRect(x, y, w, h, r = 0) {
      if (!good(x, y, w, h)) return;
      let q = (typeof r === 'object' && r !== null && typeof r[Symbol.iterator] === 'function' ? [...r] : [r]).map((v) => (typeof v === 'object' && v ? [v.x || 0, v.y || 0] : [+v || 0, +v || 0]));
      q = q.length === 1 ? [q[0], q[0], q[0], q[0]] : q.length === 2 ? [q[0], q[1], q[0], q[1]] : q.length === 3 ? [q[0], q[1], q[2], q[1]] : q;
      if (w < 0) { x += w; w = -w; q = [q[1], q[0], q[3], q[2]]; } if (h < 0) { y += h; h = -h; q = [q[3], q[2], q[1], q[0]]; }
      const f = RealMath.min(1, w / (q[0][0] + q[1][0] || 1e-9), h / (q[1][1] + q[2][1] || 1e-9), w / (q[2][0] + q[3][0] || 1e-9), h / (q[3][1] + q[0][1] || 1e-9)), [A, B, C, D] = q.map((v) => [v[0] * f, v[1] * f]), k = .5522847498;
      o.moveTo(x + A[0], y); o.lineTo(x + w - B[0], y); if (B[0]) o.bezierCurveTo(x + w - B[0] * (1 - k), y, x + w, y + B[1] * (1 - k), x + w, y + B[1]);
      o.lineTo(x + w, y + h - C[1]); if (C[0]) o.bezierCurveTo(x + w, y + h - C[1] * (1 - k), x + w - C[0] * (1 - k), y + h, x + w - C[0], y + h);
      o.lineTo(x + D[0], y + h); if (D[0]) o.bezierCurveTo(x + D[0] * (1 - k), y + h, x, y + h - D[1] * (1 - k), x, y + h - D[1]);
      o.lineTo(x, y + A[1]); if (A[0]) o.bezierCurveTo(x, y + A[1] * (1 - k), x + A[0] * (1 - k), y, x + A[0], y); o.closePath();
    },
  };
  return o;
};
// The weight the letters truly have: asked for 700, a family that came in 400 and 800 is drawn in 800.
const wornWeight = (family, asked) => {
  const name = family.split(',')[0].trim().replace(/^["']|["']$/g, ''), want = { bold: 700, bolder: 700, lighter: 300 }[asked] || +asked, has = [];
  self.fonts.forEach((f) => { if (f.family.replace(/^["']|["']$/g, '') === name && /^\d+$/.test(f.weight)) has.push(+f.weight); });
  if (!has.length || has.includes(want)) return String(want);
  const up = has.filter((w) => w > want).sort((a, b) => a - b), down = has.filter((w) => w < want).sort((a, b) => b - a), near = want > 500 ? [...up, ...down] : want >= 400 ? [...up.filter((w) => w <= 500), ...down, ...up] : [...down, ...up];
  // A thin face asked to be bold is made bold by the browser, there as here.
  return String(want >= 600 && near[0] < 600 ? want : near[0]);
};
const STEPS = ['moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'closePath', 'rect', 'arc', 'ellipse', 'arcTo', 'roundRect'];
const recordOn = (c) => {
  const raw = {}, six = (T) => [T.a, T.b, T.c, T.d, T.e, T.f], now = () => raw.getTransform.call(c);
  for (const k of [...STEPS, 'beginPath', 'fill', 'stroke', 'clip', 'save', 'restore', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'drawImage', 'putImageData', 'getTransform', 'createLinearGradient', 'createRadialGradient', 'createConicGradient', 'reset']) raw[k] = c[k];
  // A Path2D cannot be read back, so what it is told is kept beside it.
  const Plain = self.Path2D;
  self.Path2D = class extends Plain {
    constructor(from) { super(from); this.told = typeof from === 'string' ? [['svg', from]] : from && from.told ? [...from.told] : []; }
    addPath(p, m) { super.addPath(p, m); this.told.push(['path', p, m ? DOMMatrix.fromMatrix(m) : new DOMMatrix()]); }
  };
  for (const k of STEPS) self.Path2D.prototype[k] = function (...a) { Plain.prototype[k].apply(this, a); this.told.push([k, a]); };
  const pieces = (p2, T) => { const out = [], own = pathNote(), o = into(own, T); for (const s of p2.told || []) { if (s[0] === 'svg') out.push({ d: s[1], m: six(T) }); else if (s[0] === 'path') out.push(...pieces(s[1], T.multiply(s[2]))); else o[s[0]](...s[1]); } if (own.d.length) out.push({ d: own.d.join('') }); return out; };
  let path = pathNote();
  c.beginPath = () => { path = pathNote(); raw.beginPath.call(c); };
  for (const k of STEPS) c[k] = (...a) => { raw[k].apply(c, a); into(path, now())[k](...a); };
  const shape = (p2) => (p2 instanceof Plain ? pieces(p2, now()) : [{ d: path.d.join('') }]);
  for (const k of ['createLinearGradient', 'createRadialGradient', 'createConicGradient']) c[k] = (...a) => { const g = raw[k].apply(c, a), add = g.addColorStop, n = { kind: k === 'createLinearGradient' ? 'linear' : k === 'createRadialGradient' ? 'radial' : 'conic', at: a, stops: [] }; noted.grads.set(g, n); g.addColorStop = (o, s) => { add.call(g, o, s); n.stops.push([o, String(s)]); }; return g; };
  // The paint as data; null for what no item can be painted with.
  const paintOf = (s) => { if (typeof s === 'string') return s; const g = noted.grads.get(s); if (!g || g.kind === 'conic') return null; if (g.kind === 'radial' && (g.at[2] > 0 || g.at[0] !== g.at[3] || g.at[1] !== g.at[4]) && !(g.at[0] === g.at[3] && g.at[1] === g.at[4] && g.at[2] < g.at[5])) return null; return { kind: g.kind, at: g.at, stops: g.stops.map((x) => [...x]) }; };
  const note = (op) => {
    if (moved.now !== noted.part) { noted.part = moved.now; noted.run++; }
    const sh = c.shadowColor, lit = (c.shadowBlur || c.shadowOffsetX || c.shadowOffsetY) && !/^rgba\(.*, 0\)$/.test(sh);
    noted.ops.push({ part: moved.now, run: noted.run, ...(c.globalAlpha < 1 ? { alpha: c.globalAlpha } : {}), ...(c.globalCompositeOperation !== 'source-over' ? { mix: c.globalCompositeOperation } : {}), ...(lit ? { shadow: [sh, c.shadowBlur, c.shadowOffsetX, c.shadowOffsetY] } : {}), ...(noted.clip.length ? { clip: noted.clip } : {}), ...op });
  };
  const pen = () => ({ w: c.lineWidth, cap: c.lineCap, join: c.lineJoin, miter: c.miterLimit, dash: c.getLineDash(), off: c.lineDashOffset });
  // One thing painted by itself, as a picture: for what cannot be an item.
  const alone = (work) => {
    const W = canvas.width, H = canvas.height, o = new OffscreenCanvas(W, H), x = o.getContext('2d', { willReadFrequently: true });
    x.setTransform(now()); for (const k of ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'font', 'textAlign', 'textBaseline', 'letterSpacing', 'filter', 'imageSmoothingEnabled', 'imageSmoothingQuality']) x[k] = c[k];
    x.setLineDash(c.getLineDash()); work(x);
    const px = new Uint32Array(x.getImageData(0, 0, W, H).data.buffer); let a = W, b = H, e = -1, f = -1;
    for (let i = 0; i < px.length; i++) if (px[i] >>> 24) { const u = i % W, v = (i / W) | 0; if (u < a) a = u; if (u > e) e = u; if (v < b) b = v; if (v > f) f = v; }
    if (e < 0) return; const cut = new OffscreenCanvas(e - a + 1, f - b + 1); cut.getContext('2d').drawImage(o, -a, -b);
    const op = { kind: 'picture', m: [1, 0, 0, 1, a, b], w: cut.width, h: cut.height }; note(op); keepPicture(cut, noted.ops[noted.ops.length - 1]);
  };
  const keepPicture = (cut, op) => { noted.jobs.push(cut.convertToBlob({ type: 'image/png' }).then((b) => b.arrayBuffer()).then((b) => { op.png = b; })); };
  const asPath = (ps, x) => { const p = new Plain(); for (const q of ps) p.addPath(new Plain(q.d), q.m ? new DOMMatrix(q.m) : new DOMMatrix()); return p.told, p; };
  const filled = (ps, rule) => { const f = paintOf(c.fillStyle), T = now(); if (f === null || c.filter !== 'none') { alone((x) => { const g = x.getTransform(), p = new Plain(); p.addPath(asPath(ps), g.inverse()); x.fill(p, rule || 'nonzero'); }); return; } note({ kind: 'fill', path: ps, paint: f, T: six(T), ...(rule === 'evenodd' ? { rule } : {}) }); };
  const stroked = (ps) => { const s = paintOf(c.strokeStyle), T = now(); if (s === null || c.filter !== 'none') { alone((x) => { const p = new Plain(); p.addPath(asPath(ps), x.getTransform().inverse()); x.stroke(p); }); return; } note({ kind: 'stroke', path: ps, paint: s, T: six(T), pen: pen() }); };
  c.fill = (...a) => { const p2 = a[0] instanceof Plain ? a[0] : null; raw.fill.apply(c, a); filled(shape(p2), p2 ? a[1] : a[0]); };
  c.stroke = (...a) => { raw.stroke.apply(c, a); stroked(shape(a[0])); };
  const rectOf = (a) => { const p = pathNote(); into(p, now()).rect(...a); return [{ d: p.d.join('') }]; };
  c.fillRect = (...a) => { raw.fillRect.apply(c, a); filled(rectOf(a)); };
  c.strokeRect = (...a) => { raw.strokeRect.apply(c, a); stroked(rectOf(a)); };
  c.clearRect = (...a) => { raw.clearRect.apply(c, a); if (noted.ops.length) note({ kind: 'fill', path: rectOf(a), paint: '#000000', T: six(now()), mix: 'destination-out', alpha: 1 }); };
  c.clip = (...a) => { const p2 = a[0] instanceof Plain ? a[0] : null; raw.clip.apply(c, a); const rule = p2 ? a[1] : a[0]; noted.clip = [...noted.clip, { path: shape(p2), ...(rule === 'evenodd' ? { rule } : {}) }]; };
  c.save = () => { raw.save.call(c); noted.kept.push(noted.clip); };
  c.restore = () => { raw.restore.call(c); if (noted.kept.length) noted.clip = noted.kept.pop(); };
  const writes = (k) => (...a) => {
    raw[k].apply(c, a); const s = String(a[0]).replace(/[\t\n\v\f\r]/g, ' '), paint = paintOf(k === 'fillText' ? c.fillStyle : c.strokeStyle); if (!s.trim()) return;
    if (paint === null || c.filter !== 'none') return alone((x) => x[k](...a));
    // The baseline an item stands on is the letters' own: how far that is from the one that was asked for is measured.
    const base = c.textBaseline, m = c.measureText(s); let y = a[2], T = now(); if (base !== 'alphabetic') { c.textBaseline = 'alphabetic'; y += c.measureText(s).actualBoundingBoxAscent - m.actualBoundingBoxAscent; c.textBaseline = base; }
    const squeeze = a[3] !== undefined && m.width > a[3] ? a[3] / m.width : 1, f = /^(?:(italic|oblique)\s+)?(?:small-caps\s+)?(?:(bold|bolder|lighter|\d{3})\s+)?(?:[a-z-]+\s+)?([\d.]+)px\s+(.+)$/.exec(c.font) || [0, '', '', '10', 'sans-serif'];
    note({ kind: 'text', s, x: a[1], y, T: six(T), squeeze, wide: m.width, align: { start: 'left', end: 'right' }[c.textAlign] || c.textAlign, size: +f[3], family: f[4], weight: wornWeight(f[4], f[2] || '400'), slant: f[1] || '', space: c.letterSpacing || '0px', paint, ...(k === 'strokeText' ? { pen: pen() } : {}) });
  };
  c.fillText = writes('fillText'); c.strokeText = writes('strokeText');
  c.drawImage = (img, ...a) => {
    raw.drawImage.call(c, img, ...a); if (c.filter !== 'none') return alone((x) => x.drawImage(img, ...a));
    const W = img.width, H = img.height, [sx, sy, sw, sh, dx, dy, dw, dh] = a.length >= 8 ? a : [0, 0, W, H, a[0], a[1], a[2] === undefined ? W : a[2], a[3] === undefined ? H : a[3]];
    if (!(sw > 0 && sh > 0 && dw && dh)) return; const cut = new OffscreenCanvas(RealMath.max(1, RealMath.round(sw)), RealMath.max(1, RealMath.round(sh))); cut.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, cut.width, cut.height);
    note({ kind: 'picture', m: six(now().translate(dx, dy).scale(dw / cut.width, dh / cut.height)), w: cut.width, h: cut.height }); keepPicture(cut, noted.ops[noted.ops.length - 1]);
  };
  c.putImageData = (...a) => { raw.putImageData.apply(c, a); const d = a[0], cut = new OffscreenCanvas(d.width, d.height); cut.getContext('2d').putImageData(d, 0, 0); note({ kind: 'picture', m: [1, 0, 0, 1, a[1], a[2]], w: d.width, h: d.height, alpha: 1 }); keepPicture(cut, noted.ops[noted.ops.length - 1]); };
  c.reset = () => { raw.reset.call(c); noted.ops = []; noted.clip = []; noted.kept = []; noted.jobs = []; noted.run = 0; noted.part = -2; path = pathNote(); };
};
const recorded = async (m) => { paintAt(m); await Promise.all(noted.jobs); return noted.ops; };
`;

export const EDITABLE_STAGE_KEY = 'ppEditable';
/** What the page code needs beside the drawing: the parts' names, and the families it may ask a font host for. */
export const editableStage = (names: readonly string[]): string => JSON.stringify({ names, families: Object.keys(DRAW_FONTS) });

/**
 * Page code: asks the running drawing (installDrawingCode with record) for its list, ends it, and makes the items, one named group for
 * each part. Words are items of their own inside it, and a word painted in several layers, for its shadow and its edge, is one item.
 * The list comes from the drawing, so it is read as data: kinds and numbers are checked, and no text of it becomes code.
 */
export function buildEditableCode(): string {
  return `
(async function() {
  const { names, families } = JSON.parse(window.__ppStage[${jsLiteral(EDITABLE_STAGE_KEY)}]), P = window.paper, film = window.__ppDrawing;
  if (!P || typeof app.registerItem !== 'function' || typeof app.createGroupItem !== 'function') return { success: false, error: 'this studio is older than this tool: reload it with pinepaper_refresh_page, or update a local studio' };
  if (!film) return { success: false, error: 'the drawing is not running' };
  const heard = await film.ask({ do: 'record', t: 0 }, 60000), seen = heard.ok ? await film.ask({ do: 'frame', t: 0 }, 10000) : heard;
  if (seen.ok) { const c = document.createElement('canvas'); c.width = seen.bitmap.width; c.height = seen.bitmap.height; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(seen.bitmap, 0, 0); window.__ppEditableLook = x.getImageData(0, 0, c.width, c.height); }
  film.close();
  if (!heard.ok || !seen.ok) return { success: false, error: 'the drawing could not be taken apart: ' + (heard.error || seen.error) };
  const nums = (a, n) => Array.isArray(a) && a.length >= n && a.every(Number.isFinite), plain = (p) => typeof p === 'string' || (p && nums(p.at, 4) && Array.isArray(p.stops)), paths = (ps) => Array.isArray(ps) && ps.length && ps.every((q) => q && typeof q.d === 'string');
  const ops = (heard.ops || []).filter((o) => o && Number.isInteger(o.run) && (o.kind === 'picture' ? nums(o.m, 6) && o.png instanceof ArrayBuffer : nums(o.T, 6) && plain(o.paint) && (o.kind === 'text' ? typeof o.s === 'string' && nums([o.x, o.y, o.size, o.squeeze, o.wide], 5) : (o.kind === 'fill' || o.kind === 'stroke') && paths(o.path))));
  if (!ops.length) return { success: false, error: 'the drawing painted nothing at its first moment' };
  if (ops.length >= 20000) return { success: false, error: 'the drawing is made of more than 20,000 shapes, too many to edit' };
  for (const o of ops) if (o.png) { o.src = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob([o.png], { type: 'image/png' })); }); delete o.png; }
  const texts = [], wide = new Map(), rule = document.createElement('canvas').getContext('2d'), bare = { insert: false };
  const M = (m) => new P.Matrix(m[0], m[1], m[2], m[3], m[4], m[5]);
  const shape = (pieces, rule) => {
    const all = pieces.map((q) => { const p = new P.CompoundPath({ pathData: q.d, insert: false }); if (q.m) p.transform(M(q.m)); return p; });
    let p = all[0]; for (const q of all.slice(1)) p.addChildren(q.removeChildren());
    if (p.children.length === 1) { const one = p.children[0]; one.remove(); p = one; }
    p.fillRule = rule || 'nonzero'; return p;
  };
  const paint = (s, T) => {
    if (typeof s === 'string') return new P.Color(s);
    const m = M(T), at = s.at, stops = (r0) => s.stops.map(([o, c]) => new P.GradientStop(new P.Color(c), r0 + o * (1 - r0)));
    if (s.kind === 'linear') {
      // Under a slanted transform the bands stay square to the line only in the drawing's own measure.
      const a = new P.Point(at[0], at[1]), b = new P.Point(at[2], at[3]), A = m.transform(a), B = m.transform(b), d = b.subtract(a), n = new P.Point(-d.y, d.x), N = m.transform(a.add(n)).subtract(A), u = N.length ? N.normalize() : new P.Point(0, 1), across = new P.Point(-u.y, u.x), len = B.subtract(A).dot(across);
      return new P.Color(new P.Gradient(stops(0), false), A, A.add(across.multiply(len)));
    }
    const c = m.transform(new P.Point(at[3], at[4])), k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)), r = at[5] * k;
    return new P.Color(new P.Gradient(stops(at[5] ? at[2] / at[5] : 0), true), c, c.add(new P.Point(r, 0)));
  };
  const penned = (i, o, k) => { i.strokeColor = paint(o.paint, o.pt || o.T); i.strokeWidth = o.pen.w * k; i.strokeCap = o.pen.cap; i.strokeJoin = o.pen.join; i.miterLimit = o.pen.miter; if (o.pen.dash.length) { i.dashArray = o.pen.dash.map((v) => v * k); i.dashOffset = o.pen.off * k; } };
  let pictures = 0;
  const make = async (o) => {
    let i;
    if (o.kind === 'text') {
      i = new P.PointText({ insert: false, content: o.s, fontSize: o.size, fontFamily: o.family, fontWeight: (o.slant ? o.slant + ' ' : '') + o.weight, justification: o.align, point: [0, 0] });
      if (parseFloat(o.space)) i.letterSpacing = o.space;
      // The canvas counts the gap after the last letter when it centres a line; the studio does not.
      const gap = parseFloat(o.space) || 0; o.x -= o.align === 'center' ? gap / 2 : o.align === 'right' ? gap : 0;
      i.matrix = M(o.T).append(new P.Matrix(o.squeeze, 0, 0, 1, o.x, o.y));
      const own = { ...o, pt: [1 / o.squeeze, 0, 0, 1, -o.x / o.squeeze, -o.y] };
      texts.push(i); wide.set(i, o);
      if (o.pen) { i.fillColor = null; penned(i, own, 1); } else i.fillColor = paint(o.paint, own.pt);
    } else if (o.kind === 'picture') {
      i = new P.Raster({ insert: false }); await new Promise((r) => { i.onLoad = r; i.onError = r; i.source = o.src; }); i.matrix = M(o.m).append(new P.Matrix(1, 0, 0, 1, o.w / 2, o.h / 2)); pictures++;
    } else {
      i = shape(o.path, o.rule);
      if (o.kind === 'fill') i.fillColor = paint(o.paint, o.T);
      else {
        const [a, b, c, d] = o.T, k = Math.sqrt(Math.abs(a * d - b * c)), even = Math.abs(a * c + b * d) < 1e-3 * k * k && Math.abs(Math.hypot(a, b) - Math.hypot(c, d)) < 2e-3 * k;
        if (even) penned(i, o, k);
        // A pen pressed flat by its transform: the outline keeps that transform, so that the line is thick one way and thin the other.
        else { i.transform(M(o.T).inverted()); i.applyMatrix = false; i.matrix = M(o.T); penned(i, { ...o, pt: [1, 0, 0, 1, 0, 0] }, 1); }
      }
    }
    if (o.alpha !== undefined && o.alpha < 1) i.opacity = o.alpha;
    if (o.mix) i.blendMode = o.mix;
    if (o.shadow) { i.shadowColor = new P.Color(o.shadow[0]); i.shadowBlur = o.shadow[1]; i.shadowOffset = new P.Point(o.shadow[2], o.shadow[3]); }
    return i;
  };
  // The studio takes no name that is a number alone: a page's "12" is called Words 12.
  const called = (n) => { n = String(n).replace(/\\s+/g, ' ').trim().slice(0, 48) || 'Drawing'; return /^[$+-]?[\\d.]+$/.test(n) ? 'Words ' + n : n; };
  // The layers of one word: the same letters in the same type, painted one over another.
  const near = (a, b) => { const p = M(a.T).transform(new P.Point(a.x, a.y)), q = M(b.T).transform(new P.Point(b.x, b.y)), k = Math.sqrt(Math.abs(a.T[0] * a.T[3] - a.T[1] * a.T[2])); return a.s === b.s && a.size === b.size && a.family === b.family && a.align === b.align && a.run === b.run && p.getDistance(q) < a.size * k * .35 && JSON.stringify(a.clip || null) === JSON.stringify(b.clip || null); };
  const made = [], lettered = ops.filter((o) => o.kind === 'text').length <= 600;
  for (let k = 0; k < ops.length; ) {
    const run = ops[k].run, name = called(names[ops[k].part] || 'Drawing'), kids = [];
    let clip = 'null', inside = null;
    const put = (item) => { if (inside) inside.addChild(item); else kids.push({ item, words: null }); };
    while (k < ops.length && ops[k].run === run) {
      const o = ops[k], key = JSON.stringify(o.clip || null);
      if (key !== clip) { clip = key; inside = null; for (const c of o.clip || []) { if (!paths(c.path)) continue; const g = new P.Group(bare), cut = shape(c.path, c.rule); g.addChild(cut); g.clipped = true; put(g); inside = g; } }
      if (o.kind !== 'text') { put(await make(o)); k++; continue; }
      const layers = [await make(o)]; k++;
      while (k < ops.length && ops[k].kind === 'text' && near(o, ops[k])) layers.push(await make(ops[k++]));
      let item = layers[0];
      if (layers.length > 1) { item = new P.Group(bare); item.addChildren(layers); }
      if (inside) { if (layers.length > 1) item.data.sameWords = true; inside.addChild(item); } else kids.push({ item, words: o.s, layers });
    }
    // Words get an id of their own, also inside a part, so that they can be changed by name.
    const word = (w) => {
      if (w.layers.length === 1) { w.item.name = called(w.words); return { item: w.item, id: app.registerItem(w.item, 'text', { name: called(w.words), source: 'mcp' }) }; }
      const g = app.createGroupItem({ name: called(w.words) }); g.addChildren(w.item.removeChildren()); g.data.sameWords = true; w.item.remove(); return { item: g, id: g.data.id || g.data.registryId };
    };
    if (kids.length === 1) {
      const w = kids[0], one = w.words !== null ? word(w) : null, item = one ? one.item : w.item, own = one && /^Words( \\d+)?$/.test(name) ? called(w.words) : name; item.name = own;
      made.push({ id: one ? one.id : app.registerItem(item, item.className === 'Raster' ? 'image' : item.className === 'Group' ? 'group' : 'path', { name: own, source: 'mcp' }), name: own });
    } else {
      const g = app.createGroupItem({ name }), said = [];
      for (const w of kids) { if (w.words !== null && lettered) { const one = word(w); g.addChild(one.item); said.push({ id: one.id, words: w.words.slice(0, 80) }); } else { if (w.layers && w.layers.length > 1) w.item.data.sameWords = true; g.addChild(w.item); } }
      g.name = name; made.push({ id: g.data.id || g.data.registryId, name, ...(said.length ? { words: said } : {}) });
    }
  }
  const missing = await (${LOAD_FACES_JS})(texts.filter((i) => families.includes(String(i.fontFamily).split(',')[0].trim().replace(/^['"]|['"]$/g, ''))));
  // A face that is cut a little differently here than where it was drawn: the words keep the width they had.
  for (const [i, o] of wide) {
    rule.font = [o.slant, o.weight, o.size + 'px', o.family].filter(Boolean).join(' '); rule.letterSpacing = o.space;
    const k = o.wide / (rule.measureText(o.s).width || o.wide);
    if (Math.abs(k - 1) > .004 && k > .7 && k < 1.4) i.matrix = M(o.T).append(new P.Matrix(o.squeeze * k, 0, 0, 1, o.x, o.y));
  }
  app.historyManager.saveState();
  return { success: true, made, ...(missing.length ? { fontsNotFound: missing } : {}), pictures, things: ops.length };
})();`;
}

/** How much of a scene may look different from its drawing before it is not called the same, and how much of any 32 px square. */
export const LOOKS_SAME = { all: .02, square: .3 } as const;
/**
 * Page code: compares the scene's own picture (staged as base64) with the drawing painted before. A pixel differs when none within one
 * pixel of it has its colour. The edges of a chip-painted scene are a little coarser, so a few differ in any.
 */
export function compareEditableCode(): string {
  return `
(async function() {
  const a = window.__ppEditableLook; delete window.__ppEditableLook;
  const img = new Image(); img.src = 'data:image/png;base64,' + window.__ppStage[${jsLiteral(EDITABLE_STAGE_KEY)}]; await img.decode();
  const W = a.width, H = a.height, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(img, 0, 0, W, H);
  const p = new Uint32Array(a.data.buffer), q = new Uint32Array(x.getImageData(0, 0, W, H).data.buffer), like = (s, t) => Math.abs((s & 255) - (t & 255)) <= 32 && Math.abs((s >>> 8 & 255) - (t >>> 8 & 255)) <= 32 && Math.abs((s >>> 16 & 255) - (t >>> 16 & 255)) <= 32;
  const has = (s, all, u, v) => { for (let j = Math.max(0, v - 1); j <= Math.min(H - 1, v + 1); j++) for (let i = Math.max(0, u - 1); i <= Math.min(W - 1, u + 1); i++) if (like(s, all[j * W + i])) return true; return false; };
  const off = new Uint8Array(W * H); let n = 0, worst = 0, at = null;
  p.forEach((s, i) => { if (like(s, q[i])) return; const u = i % W, v = (i / W) | 0; if (!has(s, q, u, v) || !has(q[i], p, u, v)) { off[i] = 1; n++; } });
  for (let v = 0; v < H; v += 16) for (let u = 0; u < W; u += 16) { let m = 0; for (let j = v; j < Math.min(H, v + 32); j++) for (let i = u; i < Math.min(W, u + 32); i++) m += off[j * W + i]; if (m / 1024 > worst) { worst = m / 1024; at = [u + 16, v + 16]; } }
  return { success: true, all: n / (W * H), square: worst, at };
})();`;
}
