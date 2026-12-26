/**
 * Whether what is on the page fits it, and whether words fit the box they stand on.
 *
 * The studio knows where every item is, and an export said only that a file was written: a caption that came in at the
 * end and stuck out of its pill on both sides was a clean success. This looks at the scene at several moments of the film,
 * when things have come to rest, and says what does not fit, in pixels.
 *
 * What is certain and nearly always a mistake is a `warning` (words cut by the edge of the page, words wider than the pill
 * or button under them). What may be meant is `info`: words close to the edge, words across a large colour block, small type.
 * Shapes that run past the edge are only counted, for hills, snow and blobs do that on purpose.
 */

export interface LayoutViolation {
  code: 'TEXT_PAST_PAGE' | 'TEXT_PAST_BOX' | 'CLOSE_TO_EDGE' | 'SMALL_TEXT';
  severity: 'warning' | 'info';
  itemId: string;
  name?: string;
  boxId?: string;
  /** Pixels on the canvas, per side. For CLOSE_TO_EDGE the room that is left. */
  px?: Partial<Record<'left' | 'right' | 'top' | 'bottom', number>>;
  time?: number;
  message: string;
}
export interface LayoutReport {
  checked: boolean;
  reason?: string;
  frame?: string;
  moments?: number[];
  texts?: number;
  violations: LayoutViolation[];
  pastEdge?: { count: number; items: Array<{ itemId: string; px: Record<string, number> }> };
  smallestText?: { itemId: string; px: number };
}

/** Room round the words, as a share of the page's short side: 48 px on a page of 1080. */
export const EDGE_ROOM = 0.044;
/** The smallest type that is still read when the page is as wide as a phone (8 px at 360), as a share of the short side. */
export const SMALLEST_TYPE = 0.022;

/** How many moments of a film are looked at, and how far apart the two looks are that tell whether a thing stands still. */
const MOMENTS = 10;
const STILL_S = 0.1;

/**
 * The check, as page code: `({ from, to, still, holdBack }) => LayoutReport`. With `still` it is the one picture at `from`, where
 * a thing counts whether it moves or not. `holdBack` is a function that remembers the
 * page's own moment and gives back the one that restores it. Reads only; never throws.
 */
export const LAYOUT_CHECK_JS: string = String.raw`((o) => {
  const none = (reason) => ({ checked: false, reason: reason, violations: [] });
  const SIDES = ['left', 'right', 'top', 'bottom'], r1 = (v) => Math.round(v * 10) / 10;
  let frame = null;
  try { frame = typeof app.exportFrameRect === 'function' ? app.exportFrameRect() : null; } catch (_) { frame = null; }
  if (!frame || !(frame.width > 0)) { const c = app.canvasSize; frame = c && c.width > 0 && c.height > 0 ? { x: 0, y: 0, width: c.width, height: c.height } : null; }
  if (!frame) return none('the studio did not say how large the page is');
  const F = { left: frame.x || 0, top: frame.y || 0 }; F.right = F.left + frame.width; F.bottom = F.top + frame.height;
  const short = Math.min(frame.width, frame.height), room = Math.floor(short * ${EDGE_ROOM}), least = short * ${SMALLEST_TYPE};
  // An item's box on the page: its own is told in the space of the group around it.
  const onPage = (it) => {
    const b = it.bounds, x = b.x !== undefined ? b.x : b.left, y = b.y !== undefined ? b.y : b.top;
    let m = null;
    try { m = it.parent && typeof it.parent.getGlobalMatrix === 'function' ? it.parent.getGlobalMatrix() : null; } catch (_) { m = null; }
    if (!m) return { left: x, top: y, right: x + b.width, bottom: y + b.height, k: 1 };
    const p = [[x, y], [x + b.width, y], [x, y + b.height], [x + b.width, y + b.height]].map((q) => [m.a * q[0] + m.c * q[1] + m.tx, m.b * q[0] + m.d * q[1] + m.ty]);
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    return { left: Math.min.apply(null, xs), right: Math.max.apply(null, xs), top: Math.min.apply(null, ys), bottom: Math.max.apply(null, ys), k: Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1 };
  };
  const shows = (c, s) => !!c && (typeof c.alpha === 'number' ? c.alpha : 1) * s >= 0.15;
  // A box is a rectangle, with round corners or without: a disc or a blob behind words is not there to hold them.
  const isBox = (it) => {
    const b = it.bounds, full = b.width * b.height;
    if (it.className === 'Shape') return it.type === 'rectangle';
    return (it.className === 'Path' || it.className === 'CompoundPath') && typeof it.area === 'number' && full > 0 && Math.abs(it.area) / full > 0.82;
  };
  const look = () => {
    const list = [];
    const walk = (it, s) => {
      const d = (it && it.data) || {};
      if (!it || it.visible === false || it.clipMask || it.guide || d.isSystemItem || d.isSelectionUI || d.isRigGhost || it === app.patternGroup) return;
      const strength = s * (typeof it.opacity === 'number' ? it.opacity : 1);
      // What a mask lets through is not what its box says.
      if (strength < 0.5 || (it.clipped && it.children)) return;
      if (it.children && it.className !== 'CompoundPath') { Array.from(it.children).forEach((c) => walk(c, strength)); return; }
      if (!it.bounds || !(it.bounds.width > 0) || !(it.bounds.height > 0)) return;
      list.push({ it: it, s: strength, b: onPage(it) });
    };
    if (typeof paper !== 'undefined' && paper.project && paper.project.layers) Array.from(paper.project.layers).forEach((l) => { if (l !== app.backgroundLayer) walk(l, 1); });
    else if (app.itemRegistry && app.itemRegistry.getAll) app.itemRegistry.getAll().forEach((e) => walk(e && e.item, 1));
    return list;
  };
  const idOf = (it) => { for (let n = it; n; n = n.parent) { const d = n.data || {}; if (d.registryId || d.id) return String(d.registryId || d.id); } return it.name || 'item'; };
  const nameOf = (it) => { for (let n = it; n; n = n.parent) { const v = (n.data && n.data.name) || n.name; if (v) return String(v); } return null; };
  const said = (it) => { const w = String(it.content).replace(/\s+/g, ' ').trim(); return '"' + (w.length > 48 ? w.slice(0, 45) + '...' : w) + '"'; };
  const outOf = (b, B) => ({ left: B.left - b.left, right: b.right - B.right, top: B.top - b.top, bottom: b.bottom - B.bottom });
  const over = (gap, more) => { const px = {}; SIDES.forEach((s) => { if (gap[s] > more) px[s] = r1(gap[s]); }); return Object.keys(px).length ? px : null; };
  const words = (px, tail) => Object.keys(px).map((s) => px[s] + ' px ' + (tail ? tail + ' ' : '') + s).join(' and ');
  const worst = (px) => Math.max.apply(null, Object.keys(px).map((s) => px[s]));

  const found = new Map(), past = new Map(), texts = new Set();
  let small = null;
  const keep = (key, v, much) => { const was = found.get(key); if (!was || much > was.much + 0.5) found.set(key, { v: Object.assign({}, v, was && was.v.time !== undefined ? { time: was.v.time } : {}), much: much }); };
  const judge = (list, still, t) => {
    const at = t === null ? {} : { time: r1(t) }, when = t === null ? '' : ' at ' + r1(t) + ' s';
    list.forEach((e, i) => {
      const it = e.it, b = e.b;
      if (!still(e)) return;
      // Beside the page altogether is waiting to come in, not cut.
      if (b.right <= F.left || b.left >= F.right || b.bottom <= F.top || b.top >= F.bottom) return;
      if (it.className !== 'PointText') {
        const px = over(outOf(b, F), 1);
        if (px && !(b.right - b.left >= frame.width && b.bottom - b.top >= frame.height)) past.set(it, px);
        return;
      }
      if (!String(it.content || '').trim()) return;
      texts.add(it);
      const lines = String(it.content).split('\n').length, tall = b.bottom - b.top, wide = b.right - b.left;
      // A line's box is taller than its letters.
      const ink = { left: b.left, right: b.right, top: b.top + tall / lines * 0.14, bottom: b.bottom - tall / lines * 0.14 };
      const who = said(it), id = idOf(it), name = nameOf(it), base = Object.assign({ itemId: id }, name && name !== id ? { name: name } : {});
      const type = (Number(it.fontSize) || 0) * b.k * (it.scaling && it.scaling.y ? Math.abs(it.scaling.y) : 1);
      if (type > 0 && (!small || type < small.px)) small = { itemId: id, px: r1(type) };
      if (type > 0 && type < least) keep('small|' + it.id, Object.assign({ code: 'SMALL_TEXT', severity: 'info' }, base, at, { message: who + ' is ' + r1(type) + ' px high on a page of ' + frame.width + 'x' + frame.height + ': too small to read on a phone. From ' + Math.ceil(least) + ' px it can be read.' }), least - type);
      const cut = over(outOf(ink, F), 1);
      if (cut) keep('page|' + it.id, Object.assign({ code: 'TEXT_PAST_PAGE', severity: 'warning' }, base, { px: cut }, at, { message: who + ' runs ' + words(cut, 'past the page on the') + when + ', so part of it is cut off. Move it in, make it smaller or break the line.' }), worst(cut));
      // The box it stands on: the nearest one under its middle.
      const mid = { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
      const under = list.slice(0, i).reverse().find((q) => q.it.className !== 'PointText' && q.it.bounds && mid.x > q.b.left && mid.x < q.b.right && mid.y > q.b.top && mid.y < q.b.bottom
        && (shows(q.it.fillColor, q.s) || (shows(q.it.strokeColor, q.s) && q.it.strokeWidth > 0)));
      const high = under ? under.b.bottom - under.b.top : 0;
      // A line through or under the words, a sheet as large as the page, and a block the words only touch do not hold them.
      const holds = under && isBox(under.it) && high >= tall / lines * 0.75 && !(under.b.right - under.b.left >= frame.width * 0.98 && high >= frame.height * 0.98)
        && Math.min(b.right, under.b.right) - Math.max(b.left, under.b.left) >= wide * 0.4;
      if (holds) {
        const out = over(outOf(ink, under.b), 2), tight = high <= tall * 3, boxId = idOf(under.it), boxName = nameOf(under.it);
        if (out) keep('box|' + it.id, Object.assign({ code: 'TEXT_PAST_BOX', severity: tight ? 'warning' : 'info' }, base, { boxId: boxId, px: out }, at, { message: who + ' sticks out of its box' + (boxName ? ' "' + boxName + '"' : '') + ' by ' + words(out, 'on the') + when
          + ': the words are ' + Math.round(wide) + ' px wide, the box ' + Math.round(under.b.right - under.b.left) + ' px. Make the box at least ' + Math.ceil(wide + Math.min(high, tall * 1.6)) + ' px wide, or the type smaller.' }), worst(out));
      }
      if (!cut) {
        // Words in a pill are as near the edge as the pill is. A bar that touches the edge is meant to.
        const own = holds && high <= tall * 3 ? { left: Math.min(ink.left, under.b.left), right: Math.max(ink.right, under.b.right), top: Math.min(ink.top, under.b.top), bottom: Math.max(ink.bottom, under.b.bottom) } : ink;
        const left = outOf(own, F), px = {};
        SIDES.forEach((s) => { if (-left[s] > 0.5 && -left[s] < room) px[s] = r1(-left[s]); });
        if (Object.keys(px).length) keep('edge|' + it.id, Object.assign({ code: 'CLOSE_TO_EDGE', severity: 'info' }, base, { px: px }, at, { message: who + ' stands ' + words(px, 'from the edge on the') + when + '. ' + room + ' px of room is safe on every side.' }), room - Math.min.apply(null, Object.keys(px).map((s) => px[s])));
      }
    });
  };

  const seek = typeof app.sceneAt === 'function' && (o.still ? typeof o.from === 'number' : o.to > o.from), moments = [];
  let back = null;
  try {
    if (!seek) judge(look(), () => true, null);
    else if (o.still) { back = o.holdBack(); app.sceneAt(o.from); judge(look(), () => true, null); }
    else {
      back = o.holdBack();
      const span = o.to - o.from, first = Math.min(0.25, span / 4), last = Math.max(first, span - ${STILL_S} - 0.05);
      for (let n = 0; n < ${MOMENTS}; n++) {
        const t = o.from + first + (last - first) * n / ${MOMENTS - 1};
        if (moments.length && t - moments[moments.length - 1] < 0.02) continue;
        app.sceneAt(t);
        const was = new Map(look().map((e) => [e.it, e.b]));
        app.sceneAt(t + ${STILL_S});
        const slack = short * 0.005;
        judge(look(), (e) => { const b = was.get(e.it); return !!b && SIDES.every((s) => Math.abs(b[s] - e.b[s]) <= slack); }, t);
        moments.push(r1(t));
      }
    }
  } catch (e) {
    return none('the layout could not be read: ' + ((e && e.message) || 'no reason given'));
  } finally { if (back) { try { back(); } catch (_) { /* the page keeps the last moment */ } } }

  const rank = { TEXT_PAST_BOX: 0, TEXT_PAST_PAGE: 1, CLOSE_TO_EDGE: 2, SMALL_TEXT: 3 };
  const all = Array.from(found.values()).sort((p, q) => (p.v.severity === q.v.severity ? rank[p.v.code] - rank[q.v.code] || q.much - p.much : p.v.severity === 'warning' ? -1 : 1)).map((f) => f.v);
  return Object.assign({ checked: true, frame: frame.width + 'x' + frame.height, texts: texts.size, violations: all.slice(0, 12) }, moments.length ? { moments: moments } : {},
    all.length > 12 ? { more: all.length - 12 } : {},
    { pastEdge: { count: past.size, items: Array.from(past).slice(0, 5).map((p) => ({ itemId: idOf(p[0]), px: p[1] })) } }, small ? { smallestText: small } : {});
})`;

const isReport = (v: unknown): v is LayoutReport => !!v && typeof v === 'object' && Array.isArray((v as LayoutReport).violations);

/** What strict refuses for: words that are cut or stick out, and nothing that may be meant. */
export const layoutFaults = (report: unknown): LayoutViolation[] => (isReport(report) ? report.violations.filter((v) => v.severity === 'warning') : []);

/** The layout as lines of a reply. A clean page is said to be clean, and one that was not looked at is not. */
export function layoutLines(report: unknown): string {
  if (!isReport(report)) return '';
  if (!report.checked) return `LAYOUT: not checked (${report.reason ?? 'no reason given'}).\n`;
  if (!report.texts) return 'LAYOUT: no text items on the page to check.\n';
  if (!report.violations.length) return `LAYOUT: 0 violations (${report.texts} text${report.texts === 1 ? '' : 's'}${report.moments ? ` at ${report.moments.length} moments` : ''}).\n`;
  return report.violations.slice(0, 5).map((v) => `LAYOUT ${v.severity === 'warning' ? 'WARNING' : 'note'}: ${v.message}\n`).join('');
}
