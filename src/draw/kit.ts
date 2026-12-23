/**
 * The small helpers a drawing may use, as source text that runs beside it in the sealed worker (sandbox.ts).
 *
 * They are the lines every drawing was writing for itself (easing, boxes, glows, an outlined title, the bend of a knee),
 * so a drawing is shorter without being less free: each one is optional, a drawing may define its own of the same name,
 * and everything else is plain Canvas 2D. `cx` is the context of the frame being drawn.
 */
export const KIT_NAMES = [
  'TAU', 'clamp', 'lerp', 'prog', 'smooth', 'out', 'back', 'wrap', 'rnd', 'ik',
  'line', 'poly', 'disc', 'oval', 'box', 'glow', 'grad', 'at', 'say',
] as const;

export const KIT_SOURCE = String.raw`
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const prog = (t, a, b) => clamp((t - a) / (b - a || 1e-9));
const smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
const out = (u) => 1 - Math.pow(1 - clamp(u), 3);
const back = (u, k = 1.9) => { u = clamp(u) - 1; return 1 + (k + 1) * u * u * u + k * u * u; };
const wrap = (v, m) => ((v % m) + m) % m;
const rnd = (a = 1, b) => (b === undefined ? random() * a : a + random() * (b - a));
const ik = (a, b, l1, l2, dir = 1) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + .01, l1 + l2 - .01);
  const g = Math.atan2(dy, dx) + dir * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [a[0] + Math.cos(g) * l1, a[1] + Math.sin(g) * l1];
};
const trace = (pts, closed, soft) => {
  cx.beginPath();
  const n = pts.length;
  if (!soft || n < 3) pts.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])));
  else {
    const P = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
    cx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
      cx.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
    }
  }
  if (closed) cx.closePath();
};
const stroke = (w, c) => { cx.lineWidth = w; cx.strokeStyle = c; cx.lineCap = cx.lineJoin = 'round'; cx.stroke(); };
const paint = (fill, edge, w) => { if (edge) stroke(w * 2, edge); if (fill) { cx.fillStyle = fill; cx.fill(); } };
const line = (pts, w, color, soft) => { trace(pts, false, soft); stroke(w, color); };
const poly = (pts, fill, soft, edge, w = 4) => { trace(pts, true, soft); paint(fill, edge, w); };
const disc = (x, y, r, fill, edge, w = 4) => { cx.beginPath(); cx.arc(x, y, Math.max(0, r), 0, TAU); paint(fill, edge, w); };
const oval = (x, y, rx, ry, fill, rot = 0, edge, w = 4) => { cx.beginPath(); cx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU); paint(fill, edge, w); };
const box = (x, y, w, h, r, fill, edge, ew = 4) => { cx.beginPath(); cx.roundRect(x, y, w, h, Array.isArray(r) ? r : Math.max(0, r || 0)); paint(fill, edge, ew); };
const glow = (x, y, r, rgb, a = .6) => {
  const g = cx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
  cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2);
};
const grad = (x0, y0, x1, y1, ...stops) => {
  const g = cx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => (Array.isArray(s) ? g.addColorStop(s[0], s[1]) : g.addColorStop(stops.length > 1 ? i / (stops.length - 1) : 0, s)));
  return g;
};
const at = (x, y, rot, scale, fn) => {
  const s = Array.isArray(scale) ? scale : [scale, scale];
  if (!s[0] || !s[1]) return;
  cx.save(); cx.translate(x, y); cx.rotate(rot); cx.scale(s[0], s[1]);
  try { fn(); } finally { cx.restore(); }
};
const say = (text, x, y, size, color, o = {}) => {
  const k = o.scale === undefined ? 1 : o.scale, a = o.alpha === undefined ? 1 : o.alpha;
  if (k <= 0 || a <= 0) return 0;
  cx.save();
  cx.translate(x, y); cx.rotate(o.rot || 0);
  const size0 = size, lines = String(text).split('\n'), face = o.font || 'Poppins', weight = o.weight || '';
  const set = (s) => { cx.font = (weight + ' ' + s + 'px "' + face + '"').trim(); cx.letterSpacing = (o.space || 0) * s / size0 + 'px'; };
  set(size);
  let wide = Math.max(...lines.map((l) => cx.measureText(l).width));
  const align = o.align || 'center', room = (align === 'center' ? Math.min(x, frame.width - x) * 2 : align === 'left' ? frame.width - x : x) - frame.width * .08;
  if (o.fit !== false && x > 0 && x < frame.width && wide > room && room > 0) { size *= room / wide; set(size); wide = room; }
  cx.scale(k, k);
  cx.globalAlpha *= a; cx.textAlign = align; cx.textBaseline = 'middle'; cx.lineJoin = 'round';
  const lead = size * (o.lead || 1), w = o.edgeWidth === undefined ? size * .14 : o.edgeWidth, drop = o.drop === undefined ? 0 : o.drop === true ? size * .07 : o.drop;
  lines.forEach((l, i) => {
    const ly = (i - (lines.length - 1) / 2) * lead;
    if (drop) { cx.fillStyle = cx.strokeStyle = o.dropColor || o.edge || 'rgba(0,0,0,.45)'; if (o.edge) { cx.lineWidth = w; cx.strokeText(l, drop, ly + drop); } cx.fillText(l, drop, ly + drop); }
    if (o.edge) { cx.strokeStyle = o.edge; cx.lineWidth = w; cx.strokeText(l, 0, ly); }
    if (o.glow) { cx.shadowColor = o.glow; cx.shadowBlur = size * .35; }
    cx.fillStyle = color; cx.fillText(l, 0, ly); cx.shadowBlur = 0;
  });
  cx.restore();
  return wide * k;
};
`;
