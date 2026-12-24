/** A new outline for an item already made: the same shape as one made with the value, wherever the item has been moved to. */
import { describe, it, expect } from 'bun:test';
import { reshapeOutline } from '../../tools/outline.js';

type M = [number, number, number, number, number, number];
const raw = (x: number, y: number, hi = [0, 0], ho = [0, 0]) => ({ p: [x, y], hi, ho });
const item = (segs: ReturnType<typeof raw>[], m: M = [1, 0, 0, 1, 0, 0], data = {}): any => {
  const lin = ([x, y]: number[]) => ({ x: m[0] * x + m[1] * y, y: m[2] * x + m[3] * y });
  return { data, segments: segs.map((s) => ({ point: { x: lin(s.p).x + m[4], y: lin(s.p).y + m[5] }, handleIn: lin(s.hi), handleOut: lin(s.ho) })) };
};
const star = (n: number, r1: number, r2: number) => Array.from({ length: 2 * n }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / n, r = i % 2 ? r2 : r1; return raw(r * Math.cos(a), r * Math.sin(a));
});
const box = (w: number, h: number) => [raw(-w / 2, h / 2), raw(-w / 2, -h / 2), raw(w / 2, -h / 2), raw(w / 2, h / 2)];
const points = (it: any): number[][] => it.segments.map((s: any) => (Array.isArray(s) ? s[0] : [s.point.x, s.point.y]));
const near = (a: number[][], b: number[][]) => { expect(a.length).toBe(b.length); a.forEach((p, i) => { expect(p[0]).toBeCloseTo(b[i][0], 6); expect(p[1]).toBeCloseTo(b[i][1], 6); }); };
const PLACED: Record<string, M> = {
  'as made': [1, 0, 0, 1, 0, 0], moved: [1, 0, 0, 1, 300, -40], stretched: [2, 0, 0, 0.5, 10, 10],
  turned: [0.8, -0.6, 0.6, 0.8, 50, 60], slanted: [1, 0.5, 0, 1, 0, 0], mirrored: [-1, 0, 0, 1, 5, 5],
};
/** The page's own objects take [point, in, out]; read back the way the page would. */
const settle = (it: any) => { it.segments = it.segments.map(([p, hi, ho]: number[][]) => ({ point: { x: p[0], y: p[1] }, handleIn: { x: hi[0], y: hi[1] }, handleOut: { x: ho[0], y: ho[1] } })); return it; };

describe('reshapeOutline', () => {
  for (const [name, m] of Object.entries(PLACED)) {
    it(`a star takes new points and radii when ${name}`, () => {
      const it1 = item(star(5, 100, 45), m);
      expect(reshapeOutline(it1, 'star', { points: 8 }).applied).toEqual(['points']);
      near(points(it1), points(item(star(8, 100, 45), m)));
      const it2 = item(star(6, 100, 45), m);
      reshapeOutline(it2, 'star', { radius1: 150, radius2: 60 });
      // With no size on record, a radius is measured on the outline as it is.
      const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      near(points(it2), points(item(star(6, 150 / k, 60 / k), m)));
    });
    it(`corners round and go square again when ${name}`, () => {
      const it1 = item(box(300, 160), m);
      expect(reshapeOutline(it1, 'rectangle', { cornerRadius: 40 }).applied).toEqual(['cornerRadius']);
      expect(it1.segments.length).toBe(8);
      reshapeOutline(settle(it1), 'rectangle', { cornerRadius: 0 });
      near(points(it1), points(item(box(300, 160), m)));
    });
  }
  it('a scale baked in since it was made stays on top of a new radius', () => {
    const it1 = item(star(5, 160, 72), undefined, { radius1: 100 });
    reshapeOutline(it1, 'star', { radius1: 50 });
    near(points(it1), points(item(star(5, 80, 36))));
    expect(it1.data.radius1).toBeCloseTo(50, 6);
  });
  it('a corner is at most half the side, and comes back from a pill', () => {
    const it1 = item(box(300, 160));
    reshapeOutline(it1, 'rectangle', { cornerRadius: 900 });
    expect(Math.min(...points(it1).map((p) => p[0]))).toBeCloseTo(-150, 6);
    reshapeOutline(settle(it1), 'rectangle', { cornerRadius: 0 });
    near(points(it1), points(item(box(300, 160))));
  });
  it('a corner stays round on a rectangle its matrix has widened', () => {
    const it1 = item(box(300, 160), undefined, { width: 300, targetWidth: 600, height: 160 });
    reshapeOutline(it1, 'rectangle', { cornerRadius: 50 });
    // 25 across in the outline is 50 on screen once drawn twice as wide.
    near(points(it1).slice(0, 2), [[-125, 80], [-150, 30]]);
  });
  it('an outline that was edited is refused and left alone', () => {
    const it1 = item(star(5, 100, 45)); it1.segments[3].point.x += 20;
    const before = JSON.stringify(it1.segments);
    const r = reshapeOutline(it1, 'star', { points: 8 });
    expect(r.applied).toEqual([]); expect(r.refused).toEqual(['points']); expect(r.why).toContain('no longer a plain star');
    expect(JSON.stringify(it1.segments)).toBe(before);
  });
  it('a setting the shape does not have is named', () => {
    expect(reshapeOutline(item(box(10, 10)), 'rectangle', { points: 5, cornerRadius: 2 })).toMatchObject({ applied: ['cornerRadius'], refused: ['points'] });
    expect(reshapeOutline(item(box(10, 10)), 'triangle', { cornerRadius: 2 }).why).toContain('triangle');
    expect(reshapeOutline(item(star(5, 10, 5)), 'star', { points: 2.5 }).applied).toEqual([]);
  });
  it('stays closed: the emitted copy gives the same outline', () => {
    const copy = new Function(`return ${reshapeOutline.toString()}`)() as typeof reshapeOutline;
    const a = item(star(5, 100, 45)), b = item(star(5, 100, 45));
    reshapeOutline(a, 'star', { points: 9 }); copy(b, 'star', { points: 9 });
    expect(b.segments).toEqual(a.segments);
  });
});
