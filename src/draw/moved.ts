/**
 * Moving, resizing, turning and hiding a part of a drawing while it paints (worker code).
 *
 * split.ts sets a mark, `__part(3)`, before each part. Everything painted from one mark to the next is laid through that part's own
 * change, on top of whatever the drawing does with the canvas itself: a save in one part and the restore in another still fit. Nothing
 * is wrapped, and the marks do nothing, in a film without changes.
 */
export const MOVED_SOURCE: string = String.raw`
const moved = { on: false, look: false, changes: {}, now: -1, kept: [], raw: null, cx: null, hide: -1, heard: new Set(), inks: {}, used: [] };
const moveOf = (i) => {
  const c = moved.changes[i];
  if (!c || !(c.dx || c.dy || c.rot || (c.scale !== undefined && c.scale !== 1))) return null;
  const kx = canvas.width / frame.width, ky = canvas.height / frame.height, x = c.cx === undefined ? frame.width / 2 : c.cx, y = c.cy === undefined ? frame.height / 2 : c.cy, s = c.scale === undefined ? 1 : c.scale;
  return new DOMMatrix().scale(kx, ky).translate(x + (c.dx || 0), y + (c.dy || 0)).rotate(c.rot || 0).scale(s, s).translate(-x, -y).scale(1 / kx, 1 / ky);
};
const relay = (from, to) => {
  if (from === to) return;
  let m = moved.raw.getTransform.call(moved.cx);
  if (from) m = from.inverse().multiply(m);
  if (to) m = to.multiply(m);
  moved.raw.setTransform.call(moved.cx, m);
};
const __part = (i) => {
  if (!moved.on) return;
  const to = moveOf(i); relay(moved.by, to); moved.by = to; moved.now = i;
};
const partsFrom = (changes) => {
  moved.changes = changes || {}; moved.inks = {};
  // The canvas says every colour in one way of its own, so the drawing's are put in that way to be found.
  const plain = new OffscreenCanvas(1, 1).getContext('2d'), own = (s) => { plain.fillStyle = '#000'; plain.fillStyle = s; return plain.fillStyle; };
  for (const [i, c] of Object.entries(moved.changes)) if (c.colours) moved.inks[i] = new Map(Object.entries(c.colours).map(([a, b]) => [own(a), own(b)]));
};
const partsStart = () => { moved.now = -1; moved.by = null; moved.kept = []; };
const partsOn = (c) => {
  if (moved.on) return;
  moved.on = true; moved.cx = c; moved.by = null;
  const raw = moved.raw = { getTransform: c.getTransform, setTransform: c.setTransform, resetTransform: c.resetTransform, save: c.save, restore: c.restore };
  c.save = () => { moved.kept.push(moved.by); raw.save.call(c); };
  c.restore = () => { raw.restore.call(c); if (moved.kept.length) relay(moved.kept.pop(), moved.by); };
  c.setTransform = (...a) => { raw.setTransform.call(c, ...a); relay(null, moved.by); };
  c.resetTransform = () => { raw.resetTransform.call(c); relay(null, moved.by); };
  const hidden = () => moved.now >= 0 && (moved.hide === moved.now || (moved.changes[moved.now] || {}).hide === true);
  for (const k of ['fillText', 'strokeText']) { const f = c[k]; c[k] = function (...a) { const s = String(a[0]).trim(); if (s && moved.heard.size < 3000) moved.heard.add(s.slice(0, 200)); return f.apply(c, a); }; }
  for (const k of ['fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'drawImage', 'putImageData']) { const f = c[k], style = /^stroke/.test(k) ? 'strokeStyle' : /^(fill|fillRect|fillText)$/.test(k) ? 'fillStyle' : null; c[k] = function (...a) {
    if (hidden()) return;
    const was = style && c[style], ink = moved.inks[moved.now], to = ink && typeof was === 'string' && ink.get(was);
    if (moved.now >= 0 && typeof was === 'string') (moved.used[moved.now] = moved.used[moved.now] || new Set()).add(was);
    if (!to) return f.apply(c, a);
    c[style] = to; try { return f.apply(c, a); } finally { c[style] = was; }
  }; }
};
// Where each part is seen at a moment: the frame is painted again without it, and what is different is its place. The later part wins a point.
const whereParts = (m, paint) => {
  const w = canvas.width, h = canvas.height, shot = (hide) => { moved.hide = hide; paint(m); moved.hide = -1; return new Uint32Array(cx.getImageData(0, 0, w, h).data.buffer); };
  const all = shot(-1), map = m.map ? new Uint8Array(w * h) : null, boxes = [];
  for (let i = 0; i < m.count; i++) {
    const b = shot(i); let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
    for (let p = 0; p < b.length; p++) if (b[p] !== all[p]) { const x = p % w, y = (p / w) | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (map) map[p] = i + 1; }
    boxes.push(n ? [x0 / w * frame.width, y0 / h * frame.height, (x1 + 1) / w * frame.width, (y1 + 1) / h * frame.height] : null);
  }
  return { boxes, map, w, h, heard: [...moved.heard], used: Array.from({ length: m.count }, (_, i) => [...(moved.used[i] || [])].slice(0, 60)) };
};
`;
