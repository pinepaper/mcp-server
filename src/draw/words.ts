/**
 * What a drawing writes on its frames: which words, where, in what type, and for how long.
 *
 * The sealed worker notes every fillText of about ten frames a second as the film is made (nothing is drawn twice, and
 * nothing about the picture changes). From that come the checks a sheet of frames is easily misread on: words that run off
 * the frame, words on top of words, words gone before they can be read. A drawing may paint a new scene over an old one, so
 * a finding also needs the words' own colour to be there in the finished picture; when that cannot be told, nothing is said.
 */
import type { Made } from './source.js';

/** Samples a second. */
export const NOTES_A_SECOND = 10;

/** Worker code, after the drawing helpers: `canvas`, `cx` and `frame` are the worker's own. */
export const WORDS_SOURCE: string = String.raw`
const words = { on: null, last: new Map(), lastT: -9, seenAt: new Set(), all: new Map(), found: new Map(), reads: 0, side: null };
const hearWords = (c) => {
  const paint = c.fillText;
  c.fillText = function (s, x, y, w) {
    if (words.on && words.on.length < 300) { try { noteWord(c, String(s), x, y); } catch (e) { /* a note is never worth a frame */ } }
    return w === undefined ? paint.call(c, s, x, y) : paint.call(c, s, x, y, w);
  };
};
const rgbOf = (f) => {
  if (typeof f !== 'string') return null;
  const h = /^#([0-9a-f]{6})$/i.exec(f);
  if (h) { const n = parseInt(h[1], 16); return [n >> 16, (n >> 8) & 255, n & 255, 1]; }
  const p = /^rgba?\(([^)]+)\)$/.exec(f), v = p && p[1].split(',').map(Number);
  return v && v.length >= 3 ? [v[0], v[1], v[2], v.length > 3 ? v[3] : 1] : null;
};
const noteWord = (c, s, x, y) => {
  if (!s.trim()) return;
  const color = rgbOf(c.fillStyle), alpha = c.globalAlpha * (color ? color[3] : 1);
  if (alpha < .05 || c.globalCompositeOperation !== 'source-over') return;
  const m = c.measureText(s), T = c.getTransform(), k = canvas.width / frame.width;
  const x0 = x - m.actualBoundingBoxLeft, x1 = x + m.actualBoundingBoxRight, y0 = y - m.actualBoundingBoxAscent, y1 = y + m.actualBoundingBoxDescent;
  const at = (px, py) => [(T.a * px + T.c * py + T.e) / k, (T.b * px + T.d * py + T.f) / k];
  const q = [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  const box = [RealMath.min(...xs), RealMath.min(...ys), RealMath.max(...xs), RealMath.max(...ys)];
  if (!box.every(Number.isFinite)) return;
  const f = /([\d.]+)px(?:\/\S+)?\s+["']?([^"',]+)/.exec(c.font) || [0, 10, ''];
  words.on.push({ s, box, alpha, color, font: String(f[2]).trim(), size: f[1] * RealMath.sqrt(RealMath.abs(T.a * T.d - T.b * T.c)) / k, rot: RealMath.atan2(T.b, T.a),
    ink: [{ s, x, y, font: c.font, space: c.letterSpacing, align: c.textAlign, base: c.textBaseline, T: [T.a / k, T.b / k, T.c / k, T.d / k, T.e / k, T.f / k] }] });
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
      p.alpha = RealMath.min(p.alpha, w.alpha); p.letters = true; p.ink = p.ink.concat(w.ink); continue;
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
  for (const i of w.ink) { c.setTransform(1, 0, 0, 1, 0, 0); c.scale(f, f); c.translate(-b[0], -b[1]); c.transform(...i.T); c.font = i.font; c.letterSpacing = i.space; c.textAlign = i.align; c.textBaseline = i.base; c.fillText(i.s, i.x, i.y); }
  return c.getImageData(0, 0, W, H).data;
};
const inkShared = (p, q) => {
  const s = areaOf(p.box) < areaOf(q.box) ? p : q, o = s === p ? q : p, b = s.box, f = RealMath.min(4, 400 / RealMath.max(b[2] - b[0], b[3] - b[1], 1));
  const W = RealMath.max(1, RealMath.floor((b[2] - b[0]) * f)), H = RealMath.max(1, RealMath.floor((b[3] - b[1]) * f)), m = inkOf(s, b, f, W, H), n = inkOf(o, b, f, W, H);
  let ink = 0, both = 0;
  for (let i = 3; i < m.length; i += 4) if (m[i] > 128) { ink++; if (n[i] > 128) both++; }
  return ink ? both / ink : 0;
};
const noteFrame = (t, bitmap) => {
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
  const only = words.still, ready = now.filter((w) => (w.still || only) && w.alpha >= .5 && w.color && w.box[2] > 0 && w.box[3] > 0 && w.box[0] < frame.width && w.box[1] < frame.height);
  const find = (kind, a, b, much, look) => {
    const key = kind + '|' + a.s + '|' + (b ? b.s : '');
    let f = words.found.get(key);
    if (!f) { if (words.found.size >= 40) return; words.found.set(key, f = { kind, a: a.s.slice(0, 120), b: b ? b.s.slice(0, 120) : undefined, from: t, to: t, times: 0, much: 0, sure: null }); }
    if (f.sure === null || (!f.sure && f.times < 4)) { if (words.reads >= 80) return; words.reads++; f.sure = look(); }
    if (f.sure) { f.to = t; f.times++; f.much = RealMath.max(f.much, much); }
  };
  for (const [i, a] of ready.entries()) {
    const out = RealMath.max(-a.box[0], -a.box[1], a.box[2] - frame.width, a.box[3] - frame.height);
    if (out > RealMath.max(3, .08 * a.size)) find('off', a, null, out, () => share(bitmap, a.box, a.color) > .06);
    for (const b of ready.slice(i + 1)) {
      const both = cross(a.box, b.box), much = areaOf(both) / RealMath.max(1, RealMath.min(areaOf(a.box), areaOf(b.box)));
      if (much > .1) find('over', a, b, much, () => inkShared(a, b) > .04 && share(bitmap, both, a.color) > .05 && share(bitmap, both, b.color) > .05);
    }
  }
  words.last = next; words.lastT = t;
};
const wordsSaid = () => JSON.stringify({ words: [...words.all.values()], found: [...words.found.values()] });
`;

export interface Written { text: string; font: string; size: number; color: string | null; from: number; to: number; seen: number; still: number; box: [number, number, number, number]; alpha: number }
export interface Found { kind: 'off' | 'over'; a: string; b?: string; from: number; to: number; times: number; much: number }

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const hex = (c: unknown): string | null => (Array.isArray(c) && c.length >= 3 ? `#${c.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(num(v)))).toString(16).padStart(2, '0')).join('')}` : null);

/** The worker's notes, read as data: a drawing wrote them, so every field is checked. */
export function readWords(said: unknown): { words: Written[]; found: Found[] } {
  let o: { words?: unknown; found?: unknown } = {};
  try { o = JSON.parse(String(said)) as typeof o; } catch { /* nothing was noted */ }
  const rows = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').slice(0, 400) : []);
  return {
    words: rows(o?.words).filter((w) => typeof w.s === 'string').map((w) => {
      const b = Array.isArray(w.box) ? w.box : [];
      return { text: String(w.s).slice(0, 200), font: String(w.font ?? '').slice(0, 60), size: num(w.size), color: hex(w.color), from: num(w.from), to: num(w.to), seen: num(w.seen), still: num(w.still), box: [num(b[0]), num(b[1]), num(b[2]), num(b[3])], alpha: num(w.alpha) };
    }),
    found: rows(o?.found).filter((f) => (f.kind === 'off' || f.kind === 'over') && f.sure === true && typeof f.a === 'string')
      .map((f) => ({ kind: f.kind as Found['kind'], a: String(f.a).slice(0, 120), ...(typeof f.b === 'string' ? { b: f.b.slice(0, 120) } : {}), from: num(f.from), to: num(f.to), times: num(f.times), much: num(f.much) })),
  };
}

const said = (s: string) => JSON.stringify(s.length > 48 ? `${s.slice(0, 45)}...` : s);
const secs = (t: number) => `${Math.round(t * 10) / 10} s`;

/** What is wrong with the words, each in one sentence with its time. At most five, the longest-lasting first. */
export function wordFaults(notes: { words: Written[]; found: Found[] }, made: Made & { still: boolean }): string[] {
  const lasts = (f: Found) => made.still || f.times >= 3;
  const when = (f: Found) => (made.still ? '' : ` at ${secs(f.from)}`);
  return notes.found.filter(lasts).sort((p, q) => q.times - p.times).slice(0, 5)
    .map((f) => (f.kind === 'off' ? `${said(f.a)} runs ${Math.round(f.much)} px off the frame${when(f)}.` : `${said(f.a)} and ${said(f.b ?? '')} are on top of each other${when(f)}.`));
}
