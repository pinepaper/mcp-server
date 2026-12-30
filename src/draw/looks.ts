/**
 * What a film looks like to someone who sees it small: which shape is the subject, whether the frame's edge cuts it, how much
 * is on screen at once, and whether anything still moves. Worker code, part of WORDS_SOURCE (words.ts); it reads the finished
 * picture shrunk to 96 cells on its long side, never the film's own canvas.
 *
 * The background is found, not assumed. Neighbouring cells of nearly one colour are one area; an area that holds a corner of
 * the frame, crosses it from side to side, or lines most of an edge is background: sky, ground, a wall, a curtain. What is
 * left, joined up, are the shapes, and the largest is the subject.
 */

/** Cells on the long side of the small picture. */
export const LOOK_CELLS = 96;

export const LOOKS_SOURCE: string = String.raw`
const medianOf = (a) => { if (!a.length) return 0; const s = a.slice().sort((p, q) => p - q), m = s.length >> 1; return s.length & 1 ? s[m] : (s[m - 1] + s[m]) / 2; };
const lumOf = (r, g, b) => { const f = (c) => { c /= 255; return c <= .04045 ? c / 12.92 : RealMath.pow((c + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
// WCAG contrast between a word's strokes and the ring round them, from the pixels of its box and a rim of rim pixels.
const contrastIn = (d, W, H, rim) => {
  const ring = [], ink = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; (x < rim || y < rim || x >= W - rim || y >= H - rim ? ring : ink).push(lumOf(d[i], d[i + 1], d[i + 2])); }
  if (!ring.length || !ink.length) return null;
  const back = medianOf(ring), far = ink.sort((p, q) => RealMath.abs(p - back) - RealMath.abs(q - back)), front = far[RealMath.min(far.length - 1, RealMath.floor(far.length * .92))];
  return (RealMath.max(front, back) + .05) / (RealMath.min(front, back) + .05);
};
// Areas of cells joined to a neighbour of nearly their own colour, or (alike left out) of cells that are on.
const areasOf = (W, H, on, alike) => {
  const of = new Int32Array(W * H).fill(-1), list = [], todo = [];
  for (let s = 0; s < W * H; s++) {
    if (of[s] >= 0 || !on(s)) continue;
    const a = { n: 0, x0: W, y0: H, x1: -1, y1: -1, top: 0, bottom: 0, left: 0, right: 0, corner: false };
    of[s] = list.length; todo.push(s);
    while (todo.length) {
      const c = todo.pop(), x = c % W, y = (c - x) / W;
      a.n++; a.x0 = RealMath.min(a.x0, x); a.x1 = RealMath.max(a.x1, x); a.y0 = RealMath.min(a.y0, y); a.y1 = RealMath.max(a.y1, y);
      if (!y) a.top++; if (y === H - 1) a.bottom++; if (!x) a.left++; if (x === W - 1) a.right++;
      if ((!x || x === W - 1) && (!y || y === H - 1)) a.corner = true;
      for (const n of [x ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y ? c - W : -1, y < H - 1 ? c + W : -1]) if (n >= 0 && of[n] < 0 && on(n) && (!alike || alike(c, n))) { of[n] = list.length; todo.push(n); }
    }
    list.push(a);
  }
  return { of, list };
};
const isBackdrop = (a, W, H) => a.corner || (a.left && a.right) || (a.top && a.bottom) || a.top > .5 * W || a.bottom > .5 * W || a.left > .7 * H || a.right > .7 * H;
// d: the small picture's pixels. boxes: where words stand, as shares of the frame; words are not shapes.
const shapesIn = (d, W, H, boxes) => {
  const areas = areasOf(W, H, () => true, (a, b) => { a *= 4; b *= 4; return RealMath.abs(d[a] - d[b]) + RealMath.abs(d[a + 1] - d[b + 1]) + RealMath.abs(d[a + 2] - d[b + 2]) <= 14; });
  const back = areas.list.map((a) => isBackdrop(a, W, H));
  // Ground or sky behind a subject falls into pieces; a piece on the edge that has the colour of a backdrop is part of it.
  const tone = areas.list.map(() => [0, 0, 0]);
  areas.of.forEach((a, i) => { for (const k of [0, 1, 2]) tone[a][k] += d[i * 4 + k] / areas.list[a].n; });
  const whole = back.slice();
  areas.list.forEach((a, i) => { if (!back[i] && a.top + a.bottom + a.left + a.right) back[i] = tone.some((q, j) => whole[j] && areas.list[j].n > 20 && RealMath.abs(q[0] - tone[i][0]) + RealMath.abs(q[1] - tone[i][1]) + RealMath.abs(q[2] - tone[i][2]) < 40); });
  const word = new Uint8Array(W * H);
  for (const b of boxes) for (let y = RealMath.max(0, RealMath.floor(b[1] * H)); y < RealMath.min(H, RealMath.ceil(b[3] * H)); y++) for (let x = RealMath.max(0, RealMath.floor(b[0] * W)); x < RealMath.min(W, RealMath.ceil(b[2] * W)); x++) word[y * W + x] = 1;
  const joined = areasOf(W, H, (i) => !word[i] && !back[areas.of[i]]), shapes = joined.list.filter((a) => a.n >= 4 && a.x1 > a.x0 && a.y1 > a.y0);
  const main = shapes.slice().sort((a, b) => b.n - a.n)[0], cut = [];
  if (main) {
    const id = joined.list.indexOf(main), is = (x, y) => joined.of[y * W + x] === id, wide = main.x1 - main.x0 + 1, high = main.y1 - main.y0 + 1;
    // A shape that only touches the edge is whole. One that is cut meets it over a good part of its own width, and goes on inside.
    const meets = (n, own, edge, inside) => n >= 4 && n >= .33 * own && n <= .75 * edge && inside() >= .6 * n;
    const count = (len, f) => { let n = 0; for (let k = 0; k < len; k++) if (f(k)) n++; return n; };
    if (meets(main.top, wide, W, () => count(W, (x) => is(x, 0) && is(x, 3)))) cut.push('top');
    if (meets(main.bottom, wide, W, () => count(W, (x) => is(x, H - 1) && is(x, H - 4)))) cut.push('bottom');
    if (meets(main.left, high, H, () => count(H, (y) => is(0, y) && is(3, y)))) cut.push('left');
    if (meets(main.right, high, H, () => count(H, (y) => is(W - 1, y) && is(W - 4, y)))) cut.push('right');
    // A hill or a table that joins the subject to the edge does not cut it. Counted line by line from the edge inwards, a floor
    // is much broader than what stands on it, and a hill is slight beside a subject that stands well clear of the edge.
    for (const e of cut.slice()) {
      const side = e === 'left' || e === 'right', deep = side ? W : H, line = [];
      for (let k = 0; k < deep; k++) line.push(count(side ? H : W, (q) => (side ? is(e === 'left' ? k : W - 1 - k, q) : is(q, e === 'top' ? k : H - 1 - k))));
      const near = (line[0] + line[1] + line[2]) / 3, most = RealMath.max(...line), full = line.map((n, k) => (n >= .5 * most ? k : -1)).filter((k) => k >= 0);
      if (near > 1.6 * medianOf(line.filter((n) => n > 0)) || full[0] > .25 * full.length) cut.splice(cut.indexOf(e), 1);
    }
  }
  const x0 = RealMath.min(...shapes.map((a) => a.x0)), y0 = RealMath.min(...shapes.map((a) => a.y0)), x1 = RealMath.max(...shapes.map((a) => a.x1)), y1 = RealMath.max(...shapes.map((a) => a.y1));
  return {
    subject: main ? main.n / (W * H) : 0, spread: shapes.length ? (x1 - x0 + 1) * (y1 - y0 + 1) / (W * H) : 0, shapes: shapes.length,
    // A shape on opposite sides, or all over the frame, is a setting and not a subject.
    cut: main && main.n >= .03 * W * H && main.n <= .5 * W * H && cut.length <= 2 && !(cut.includes('left') && cut.includes('right')) && !(cut.includes('top') && cut.includes('bottom')) ? cut : [],
  };
};
// How many things there are to read at once. Letters and words on one line are one, lines under each other are one, and
// labels of one size in a row or a column (an axis, a table), or numbers of one size (the values of a chart), are one.
// 12, 4.5k, 30%, $18, 12 mm, 9:30: a figure, with a unit or not.
const isNumber = (s) => /^[^a-z\d]{0,3}\d[\d.,:/ -]*[^a-z\d]{0,2}[a-z]{0,4}$/i.test(s.trim());
const readingsIn = (list) => {
  const lines = [];
  for (const w of list.slice().sort((a, b) => a.box[0] - b.box[0])) {
    const l = lines.find((q) => RealMath.max(w.size, q.size) < 1.4 * RealMath.min(w.size, q.size) && RealMath.min(q.box[3], w.box[3]) - RealMath.max(q.box[1], w.box[1]) > .3 * RealMath.min(q.box[3] - q.box[1], w.box[3] - w.box[1]) && w.box[0] - q.box[2] < .8 * w.size);
    if (l) { l.s += w.s; l.box = [RealMath.min(l.box[0], w.box[0]), RealMath.min(l.box[1], w.box[1]), RealMath.max(l.box[2], w.box[2]), RealMath.max(l.box[3], w.box[3])]; } else lines.push({ s: w.s, size: w.size, box: w.box.slice() });
  }
  const at = lines.map((_, i) => i), top = (i) => { while (at[i] !== i) i = at[i]; return i; }, join = (i, j) => { at[top(i)] = top(j); };
  const mid = (l, k) => (l.box[k] + l.box[k + 2]) / 2, number = (l) => isNumber(l.s);
  lines.forEach((a, i) => lines.forEach((b, j) => {
    if (j <= i) return;
    const size = RealMath.max(a.size, b.size), same = size < 1.12 * RealMath.min(a.size, b.size);
    const under = RealMath.max(a.box[1], b.box[1]) - RealMath.min(a.box[3], b.box[3]) < .9 * size && [mid(a, 0) - mid(b, 0), a.box[0] - b.box[0], a.box[2] - b.box[2]].some((v) => RealMath.abs(v) < .5 * size);
    if (under || (same && number(a) && number(b))) join(i, j);
  }));
  for (const k of [0, 1]) lines.forEach((a) => { const row = lines.map((b, j) => j).filter((j) => RealMath.abs(mid(lines[j], k) - mid(a, k)) < .3 * a.size && RealMath.abs(lines[j].size - a.size) < .1 * a.size); if (row.length >= 3) row.forEach((j) => join(j, row[0])); });
  return new Set(lines.map((_, i) => top(i))).size;
};
// How much of the small picture is not what it was: grain and film noise are averaged away by the shrinking.
const changedIn = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (RealMath.max(RealMath.abs(a[i] - b[i]), RealMath.abs(a[i + 1] - b[i + 1]), RealMath.abs(a[i + 2] - b[i + 2])) >= 4) n++; return n / (a.length / 4); };
`;
