/**
 * A new outline for an item already on the canvas: a star's points and radii, a polygon's sides, a rectangle's corners.
 *
 * SERIALISED INTO THE EMITTED CODE (Function#toString) and run in the studio, so it must stay CLOSED: no imports, no
 * module constants, no helpers outside its body. change-outline.test.ts runs it both ways.
 *
 * The item may have been stretched, turned or slanted since it was made, in its matrix or baked into its segments. So the
 * placement is read back from the outline itself: where the corners of a known shape ended up gives the map that put them
 * there, and the new shape goes through the same map. An outline that no longer is that shape is refused, not guessed at.
 */
export interface OutlineWant {
  points?: number; sides?: number; radius?: number; radius1?: number; radius2?: number; cornerRadius?: number;
}
interface Pt { x: number; y: number }
interface Seg { point: Pt; handleIn: Pt; handleOut: Pt }
export interface OutlineItem {
  segments?: Seg[]; closed?: boolean; data?: Record<string, any>;
}
export interface OutlineResult { applied: string[]; refused: string[]; why?: string }

export function reshapeOutline(item: OutlineItem | null, type: string, want: OutlineWant): OutlineResult {
  const asked = Object.keys(want);
  const no = (why: string, keys?: string[]): OutlineResult => ({ applied: [], refused: keys || asked, why });
  const d: Record<string, any> = (item && item.data) || {};
  const segs = item && item.segments;
  const reads: Record<string, string[]> = {
    star: ['points', 'radius', 'radius1', 'radius2'], polygon: ['sides', 'radius'],
    rectangle: ['cornerRadius'], square: ['cornerRadius'],
  };
  const keys = reads[type];
  if (!item || !segs || !segs.length || !keys) return no(asked.join(', ') + ' cannot be changed on a ' + type + ' after it is made: create a new one with the value you want and delete this one.');
  const use = asked.filter((k) => keys.indexOf(k) >= 0);
  const refused = asked.filter((k) => keys.indexOf(k) < 0);
  const other = refused.length ? refused.join(', ') + ' does nothing on a ' + type + '.' : undefined;
  if (!use.length) return no(other as string);
  const changed = 'the outline of this ' + type + ' is no longer a plain ' + type + ', so ' + use.join(', ') + ' was not applied: create a new one with the value you want and delete this one.';
  const at = (i: number) => segs[i].point;
  const flat = (s: Seg) => Math.hypot(s.handleIn.x, s.handleIn.y) + Math.hypot(s.handleOut.x, s.handleOut.y) < 1e-6;
  let out: number[][][];

  if (type === 'star' || type === 'polygon') {
    const star = type === 'star';
    const rings = star ? 2 : 1;
    const n = segs.length / rings;
    if (n < 3 || n !== Math.floor(n) || !segs.every(flat)) return no(changed);
    // The unit direction of corner i, as the studio's own star and polygon place them.
    const dir = (i: number, m: number): Pt => {
      const three = m % 3 === 0;
      const a = star ? -Math.PI / 2 + (i * Math.PI) / m
        : (three ? -Math.PI / 2 : Math.PI / 2) + ((i + (three ? -1 : 0.5)) * 2 * Math.PI) / m;
      return { x: Math.cos(a), y: Math.sin(a) };
    };
    let cx = 0, cy = 0;
    for (let i = 0; i < segs.length; i++) { cx += at(i).x / segs.length; cy += at(i).y / segs.length; }
    // The map of one ring: the least-squares fit of its corners on their unit directions.
    const ring = (off: number) => {
      const m = [0, 0, 0, 0];
      for (let i = off; i < segs.length; i += rings) {
        const q = dir(i, n), px = at(i).x - cx, py = at(i).y - cy;
        m[0] += (px * q.x * 2) / n; m[1] += (px * q.y * 2) / n; m[2] += (py * q.x * 2) / n; m[3] += (py * q.y * 2) / n;
      }
      return m;
    };
    const size = (m: number[]) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    const M = ring(0), r1 = size(M);
    if (!(r1 > 1e-6)) return no(changed);
    const ratio = star ? size(ring(1)) / r1 : 1;
    const put = (i: number, m: number, k: number) => { const q = dir(i, m); return [cx + (M[0] * q.x + M[1] * q.y) * k, cy + (M[2] * q.x + M[3] * q.y) * k]; };
    for (let i = 0; i < segs.length; i++) {
      const p = put(i, n, star && i % 2 ? ratio : 1);
      if (Math.hypot(p[0] - at(i).x, p[1] - at(i).y) > r1 * 0.01) return no(changed);
    }
    const count = star ? (want.points || n) : (want.sides || n);
    if (count < 3 || count !== Math.floor(count) || count > 200) return no((star ? 'points' : 'sides') + ' must be a whole number from 3 to 200.');
    // A radius is given in the size the item was made in; a scale baked into the outline since then stays on top of it.
    const made = (star ? d.radius1 : d.radius) > 0 ? (star ? d.radius1 : d.radius) : r1;
    const outer = (want.radius1 || want.radius || made) / made;
    const inner = want.radius2 ? want.radius2 / made : outer * ratio;
    out = [];
    for (let i = 0; i < count * rings; i++) out.push([put(i, count, star && i % 2 ? inner : outer), [0, 0], [0, 0]]);
    if (star) { d.points = count; d.starPoints = count; d.radius1 = outer * made; d.radius2 = inner * made; d.innerRadiusRatio = inner / outer; } else { d.sides = count; d.radius = outer * made; }
  } else {
    const K = 0.5522847498;
    // The four square corners: the segment itself, or where the curve of a rounded one would have met.
    const corners: number[][] = [];
    if (segs.length === 4 && segs.every(flat)) for (let i = 0; i < 4; i++) corners.push([at(i).x, at(i).y]);
    else if (segs.length === 8) {
      for (let i = 0; i < 8; i++) {
        const s = segs[i], hi = Math.hypot(s.handleIn.x, s.handleIn.y), h = hi > 1e-6 ? s.handleIn : s.handleOut;
        const c = [s.point.x + h.x / K, s.point.y + h.y / K];
        if (i % 2 === 0) corners.push(c);
        else if (Math.hypot(c[0] - corners[(i - 1) / 2][0], c[1] - corners[(i - 1) / 2][1]) > 0.5) return no(changed);
      }
    } else return no(changed);
    const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const skewed = Math.hypot(corners[0][0] + corners[2][0] - corners[1][0] - corners[3][0], corners[0][1] + corners[2][1] - corners[1][1] - corners[3][1]);
    if (skewed > 0.5) return no(changed);
    // The outline may be stretched against the size the item is said to have (a scale baked in, or a width drawn by its
    // matrix), so the radius is taken in that size and carried over. Edge 0-1 is a side (height), edge 1-2 the top (width).
    const w = len(corners[1], corners[2]), h = len(corners[0], corners[1]);
    const W = d.targetWidth > 0 ? d.targetWidth : d.width > 0 ? d.width : w, H = d.targetHeight > 0 ? d.targetHeight : d.height > 0 ? d.height : h;
    const R = want.cornerRadius as number;
    const rx = Math.min((R * w) / W, w / 2), ry = Math.min((R * h) / H, h / 2);
    out = [];
    for (let i = 0; i < 4; i++) {
      const c = corners[i];
      if (!(R > 0)) { out.push([c, [0, 0], [0, 0]]); continue; }
      const step = (to: number[], r: number) => { const l = len(c, to) || 1; return [((to[0] - c[0]) * r) / l, ((to[1] - c[1]) * r) / l]; };
      const a = step(corners[(i + 3) % 4], i % 2 ? ry : rx), b = step(corners[(i + 1) % 4], i % 2 ? rx : ry);
      out.push([[c[0] + a[0], c[1] + a[1]], [0, 0], [-a[0] * K, -a[1] * K]]);
      out.push([[c[0] + b[0], c[1] + b[1]], [-b[0] * K, -b[1] * K], [0, 0]]);
    }
    d.cornerRadius = R;
  }
  (item as any).segments = out;
  item.closed = true;
  return { applied: use, refused, ...(other ? { why: other } : {}) };
}
