/**
 * The scene op: a picture described once (look, colours, place, things and what they do) becomes the batch's own create
 * and keyframe_animate ops. Everything that moves is solved here, frame by frame, joints, camera and depth included, so the
 * studio gets one plain track per shape with only the keys it needs.
 */
import {
  alpha,
  at,
  blend,
  blob,
  bounds,
  box,
  clamp,
  contrast,
  ellipse,
  flatten,
  ID,
  keep,
  lch,
  mix,
  move,
  mul,
  random,
  resample,
  size,
  tone,
  turn,
  about,
  type M,
  type P,
} from './geometry.js';
import { coat, lookOf, LOOKS, paletteOf, readable, type Look, type Palette } from './looks.js';
import { ENTERS, easing, stateAt, verbName, VERBS, type Frame, type State, type Step } from './motion.js';
import { body, GAITS, HAT_NAMES, joints, poseName, POSES, track, type Joints, type Key, type Pose } from './person.js';
import { placeOf, type Place } from './place.js';
import { pictureSizes } from './picture.js';
import { flattenShots, secondsOf } from './shots.js';
import { applyChange, moveLines, remember, shapeLines } from './shorthand.js';

type Rec = Record<string, unknown>;
export class SceneError extends Error {}
export interface SceneResult {
  ops: Rec[];
  notes: string[];
}
interface Shape {
  name: string;
  at(t: number): P[];
  closed: boolean;
  props: Rec;
  a?(t: number): number;
  trim?(t: number): number;
  text?: { content: string; size: number; props: Rec; keys?: Rec; plate?: Rec };
  picture?: string;
}

const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, f: number): number => {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v);
  return v === undefined || v === null || !Number.isFinite(n) ? f : n;
};
/** Up to 2 is a share of the frame, more is pixels. */
const share = (v: number, whole: number): number => (Math.abs(v) <= 2 ? v * whole : v);
const THING = new Set([
  'name',
  'at',
  'h',
  'w',
  'draw',
  'picture',
  'person',
  'act',
  'holds',
  'text',
  'role',
  'size',
  'colour',
  'color',
  'font',
  'plate',
  'align',
  'count',
  'prefix',
  'suffix',
  'decimals',
  'chart',
  'data',
  'labels',
  'unit',
  'best',
  't',
  'do',
  'show',
  'depth',
  'on',
  'held',
  'from',
  'until',
  'grip',
  'tool',
  'angle',
  'copies',
  'row',
  'scatter',
  'ring',
  'every',
  'gap',
  'face',
  'shadow',
  'a',
  'opacity',
  'turn',
  'behind',
  'max',
]);
/** The keys a scene itself reads; anything else in it is refused by name. */
export const SCENE_KEYS: ReadonlySet<string> = new Set([
  'type',
  'size',
  'seconds',
  'duration',
  'fps',
  'look',
  'style',
  'colours',
  'colors',
  'place',
  'things',
  'shots',
  'camera',
  'scroll',
  'dark',
  'grain',
  'seed',
  'font',
  'vignette',
  '_step',
  'name',
]);

export function buildScene(given: Rec, index = 0): SceneResult {
  const wrong: string[] = [],
    notes: string[] = [],
    fps = clamp(num(given.fps, 30), 8, 60),
    { scene: op, clocks, backs, ...said } = flattenShots(given, fps),
    ops: Rec[] = [],
    tag = `scene (op ${index})`;
  const [W, H] = (Array.isArray(op.size) ? op.size : [1280, 720]).map(Number) as [number, number];
  if (!(W >= 64 && H >= 64)) throw new SceneError(`${tag}: size is [width, height] in pixels.`);
  const end = secondsOf(op),
    S = Math.min(W, H),
    u = S / 720;
  if (!(end > 0 && end <= 120)) throw new SceneError(`${tag}: seconds is how long the clip runs, up to 120.`);
  wrong.push(...said.wrong);
  notes.push(...said.notes);
  for (const k of Object.keys(op))
    if (!SCENE_KEYS.has(k))
      wrong.push(
        `${k} is not read; a scene takes ${[...SCENE_KEYS].filter((v) => !/^_|type|duration|style|colors|name/.test(v)).join(', ')}`,
      );
  const things = (Array.isArray(op.things) ? op.things : []).filter(isRec);
  const lk = lookOf(op.look ?? op.style),
    look: Look = op.font ? { ...lk.look, title: String(op.font), wide: 0.62 } : lk.look;
  if (!lk.known && (op.look ?? op.style))
    notes.push(`look "${op.look ?? op.style}" is not one of ${Object.keys(LOOKS).join(', ')}: flat was used`);
  const places = (Array.isArray(op.place) ? op.place : [[0, op.place ?? '']])
    .map((p) => (Array.isArray(p) ? [num(p[0], 0), String(p[1] ?? '')] : [0, String(p)]) as [number, string])
    .sort((a, b) => a[0] - b[0]);
  /** A shot on one plain colour. */
  const card = (c: string | undefined): Place | null => {
    if (c === undefined) return null;
    const colour = pal.get(c, pal.main),
      m = 0.02 * W;
    return {
      layers: [{ name: 'card', pts: box(-m, -m, W + 2 * m, H + 2 * m), colour, depth: -1, raw: colour, plain: true }],
      front: [],
      base: H * 0.85,
      scenic: false,
      colourAt: () => colour,
      known: true,
      light: [W * 0.3, 0],
    };
  };
  const pal: Palette = paletteOf(op.colours ?? op.colors, op.dark === undefined ? !!look.dark : op.dark === true),
    seed = String(op.seed ?? 's'),
    sites: Array<[number, Place]> = places.map(([t, s], i) => [
      t,
      card(backs.get(i)) ??
        placeOf(
          things.some((v) => v.on === 'table') && !/table|bench|desk|counter/.test(s) ? `${s} table` : s,
          pal,
          W,
          H,
          seed,
        ),
    ]);
  const placeAt = (t: number): Place => (sites.filter(([a]) => a <= t + 1e-6).pop() ?? sites[0]!)[1],
    first = sites[0]![1],
    scenic = sites.some(([, p]) => p.scenic);
  sites.forEach(([, p], i) => {
    if (!p.known) notes.push(`place "${places[i]![1]}" was not recognised: a plain ground was used`);
  });
  const N = Math.max(1, Math.round(end * fps)),
    T = Array.from({ length: N + 1 }, (_, i) => Number((i / fps).toFixed(5))),
    scroll = share(num(op.scroll, 0), W);
  ops.push(
    { type: 'set_canvas_size', width: W, height: H },
    { type: 'set_background', backgroundColor: first.scenic ? pal.sky : pal.low },
  );

  // ---- camera: where it looks and how close, as one matrix per depth
  const centreOf = new Map<string, (t: number) => P>(),
    /** The top of a person's head: a close-up may lose the feet, never the face. */
    crownOf = new Map<string, (t: number) => P>();
  const shots = (Array.isArray(op.camera) ? op.camera : [])
    .map((c) => (Array.isArray(c) ? c : [0, c]))
    .map((c) => ({
      t: num(c[0], 0),
      z: clamp(num(c[1], 1), 0.8, 6),
      on: c[2] === undefined ? [0.5, 0.5] : typeof c[2] === 'number' ? [c[2], c[3] ?? 0.5] : c[2],
      cut: c.includes('cut'),
    }))
    .sort((a, b) => a.t - b.t);
  /** A picture that fills the frame has nothing beyond its edges to show. */
  const fills = things.filter(
      (v) => v.picture !== undefined && v.at === undefined && v.h === undefined && v.w === undefined,
    ),
    filled = fills.length > 0;
  const camera = (t: number, depth: number): M => {
    if (depth < 0) return ID;
    let z = 1,
      x = W / 2,
      y = H / 2;
    if (shots.length) {
      let i = shots.findIndex((s) => s.t > t);
      if (i < 0) i = shots.length;
      const A = shots[Math.max(0, i - 1)]!,
        B = shots[Math.min(shots.length - 1, i)]!,
        q = B.cut || A === B ? 0 : clamp((t - A.t) / (B.t - A.t || 1)),
        v = q * q * (3 - 2 * q),
        p = (s: typeof A): P => {
          if (typeof s.on === 'string') {
            const c = centreOf.get(s.on)?.(t) ?? [W / 2, H / 2],
              crown = crownOf.get(s.on)?.(t);
            return crown ? [c[0], Math.min(c[1], crown[1] + (0.74 * H) / 2 / s.z)] : [c[0], c[1]];
          }
          return [share(num((s.on as unknown[])[0], 0.5), W), share(num((s.on as unknown[])[1], 0.5), H)];
        };
      const a = p(A),
        b = p(B);
      z = mix(A.z, B.z, v);
      x = mix(a[0], b[0], v);
      y = mix(a[1], b[1], v);
    } else if (op.camera !== 'still' && op.camera !== false && (first.scenic || filled))
      z = 1 + 0.05 * easing('smooth', 'smooth')(t / end);
    const m = filled ? 0 : 0.13 * W,
      hw = W / 2 / z,
      hh = H / 2 / z;
    x = clamp(x, Math.min(W / 2, hw - m), Math.max(W / 2, W + m - hw));
    y = clamp(y, Math.min(H / 2, hh - m), Math.max(H / 2, H * (filled ? 1 : 1.12) - hh));
    const k = 1 + (z - 1) * depth;
    return mul(mul(move(W / 2, H / 2), size(k)), move(-(W / 2 + (x - W / 2) * depth), -(H / 2 + (y - H / 2) * depth)));
  };

  // ---- one shape to one create and at most one track
  const used = new Set<string>();
  let count = 0;
  const emit = (s: Shape): void => {
    const F = T.map((t) => s.at(t)),
      A = T.map((t) => clamp(s.a ? s.a(t) : 1)),
      area = F.map((p) => {
        const b = bounds(p);
        return Math.hypot(b.w, b.h);
      }),
      big = Math.max(...area.filter((_, i) => A[i]! > 0.01), 0);
    if (big < 0.3 || Math.max(...A) < 0.01) return;
    const seen = F.some((p, i) => {
      const b = bounds(p);
      return A[i]! > 0.01 && b.x < W + 30 && b.x + b.w > -30 && b.y < H + 30 && b.y + b.h > -30;
    });
    if (!seen) return;
    const seenB = F.map((p) => bounds(p)),
      wide = Math.max(...seenB.filter((_, i) => A[i]! > 0.01).map((b) => b.w)),
      high = Math.max(...seenB.filter((_, i) => A[i]! > 0.01).map((b) => b.h));
    let ri = seenB.findIndex((b, i) => A[i]! > 0.01 && b.w >= 0.6 * wide && b.h >= 0.6 * high);
    if (ri < 0)
      ri = Math.max(
        0,
        area.findIndex((v, i) => v >= 0.6 * big && A[i]! > 0.01),
      );
    const R0 = F[ri]!,
      b = bounds(R0),
      c = b.c,
      g: P = [R0.reduce((q, p) => q + p[0], 0) / R0.length, R0.reduce((q, p) => q + p[1], 0) / R0.length],
      rad = Math.max(4, Math.hypot(b.w, b.h) / 2);
    const mean = (p: P[]): P => [
        p.reduce((q, v) => q + v[0], 0) / p.length,
        p.reduce((q, v) => q + v[1], 0) / p.length,
      ],
      sq = R0.reduce((q, p) => q + (p[0] - g[0]) ** 2 + (p[1] - g[1]) ** 2, 0) || 1,
      sx2 = R0.reduce((q, p) => q + (p[0] - g[0]) ** 2, 0) || 1,
      sy2 = R0.reduce((q, p) => q + (p[1] - g[1]) ** 2, 0) || 1;
    let rigid = true,
      turned = 0;
    const rows: number[][] = [];
    for (let i = 0; i < F.length && rigid; i++) {
      const p = F[i]!;
      if (p === R0) {
        rows.push([c[0], c[1], 1, 1, turned]);
        continue;
      }
      const m = mean(p);
      let re = 0,
        im = 0,
        ex = 0,
        ey = 0;
      for (let j = 0; j < R0.length; j++) {
        const x = R0[j]![0] - g[0],
          y = R0[j]![1] - g[1],
          X = p[j]![0] - m[0],
          Y = p[j]![1] - m[1];
        re += x * X + y * Y;
        im += x * Y - y * X;
        ex += x * X;
        ey += y * Y;
      }
      re /= sq;
      im /= sq;
      ex /= sx2;
      ey /= sy2;
      let e1 = 0,
        e2 = 0;
      for (let j = 0; j < R0.length; j++) {
        const x = R0[j]![0] - g[0],
          y = R0[j]![1] - g[1],
          X = p[j]![0] - m[0],
          Y = p[j]![1] - m[1];
        e1 = Math.max(e1, Math.hypot(re * x - im * y - X, im * x + re * y - Y));
        e2 = Math.max(e2, Math.hypot(ex * x - X, ey * y - Y));
      }
      const dx = c[0] - g[0],
        dy = c[1] - g[1];
      if (e1 < 0.7) {
        let deg = (Math.atan2(im, re) * 180) / Math.PI;
        const k = Math.hypot(re, im);
        if (k < 0.004) deg = turned;
        while (deg - turned > 180) deg -= 360;
        while (deg - turned < -180) deg += 360;
        turned = deg;
        rows.push([m[0] + re * dx - im * dy, m[1] + im * dx + re * dy, k, k, deg]);
      } else if (e2 < 0.7 && ex > 0 && ey > 0) {
        rows.push([m[0] + ex * dx, m[1] + ey * dy, ex, ey, 0]);
        turned = 0;
      } else {
        // Turned and squashed at once: the nearest turn and stretch, when the outline is still that same shape leaning a little.
        let xx = 0,
          xy = 0,
          yy = 0,
          a1 = 0,
          a2 = 0,
          b1 = 0,
          b2 = 0;
        for (let j = 0; j < R0.length; j++) {
          const x = R0[j]![0] - g[0],
            y = R0[j]![1] - g[1],
            X = p[j]![0] - m[0],
            Y = p[j]![1] - m[1];
          xx += x * x;
          xy += x * y;
          yy += y * y;
          a1 += x * X;
          a2 += y * X;
          b1 += x * Y;
          b2 += y * Y;
        }
        const D = xx * yy - xy * xy || 1,
          A1 = (a1 * yy - a2 * xy) / D,
          C1 = (a2 * xx - a1 * xy) / D,
          B1 = (b1 * yy - b2 * xy) / D,
          D1 = (b2 * xx - b1 * xy) / D;
        let far = 0;
        for (let j = 0; j < R0.length; j++) {
          const x = R0[j]![0] - g[0],
            y = R0[j]![1] - g[1];
          far = Math.max(far, Math.hypot(A1 * x + C1 * y - (p[j]![0] - m[0]), B1 * x + D1 * y - (p[j]![1] - m[1])));
        }
        const sx = Math.hypot(A1, B1),
          sy = Math.hypot(C1, D1),
          lean = Math.abs(A1 * C1 + B1 * D1) / (sx * sy || 1);
        if (far < 0.7 && A1 * D1 - B1 * C1 > 0 && lean < 0.4) {
          let deg = (Math.atan2(B1 - C1, A1 + D1) * 180) / Math.PI;
          while (deg - turned > 180) deg -= 360;
          while (deg - turned < -180) deg += 360;
          turned = deg;
          rows.push([m[0] + A1 * dx + C1 * dy, m[1] + B1 * dx + D1 * dy, sx, sy, deg]);
        } else rigid = false;
      }
    }
    let name = s.name.replace(/[^\p{L}\p{N}_. +~-]/gu, '').trim() || 'shape';
    if (/^item_\d+$/.test(name)) name = `${name}-`;
    // The studio refuses an item whose name is only a number, and a heading of "172" is named after its words.
    if (/^[\d.]+$/.test(name)) name = `n${name}`;
    if (used.has(name)) name = `${name}-${++count}`;
    used.add(name);
    const r1 = (v: number): number => Math.round(v * 100) / 100,
      seg = (p: P[]): number[][] => p.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
    if (!rigid && typeof s.props.fillColor === 'string' && /^(linear|radial)\(/.test(s.props.fillColor)) {
      const q = s.props.fillColor.match(/#[0-9a-f]{6}|rgba\([^()]{1,60}\)/gi) ?? [];
      s.props = { ...s.props, fillColor: q[q.length > 2 ? 1 : 0] ?? s.props.fillColor };
    } // a gradient stays where the outline was drawn, so an outline that is redrawn takes its middle colour
    const cols: Rec = {},
      base: number[][] = [],
      tol: number[] = [],
      names: string[] = [],
      varies = (i: number, rest: number, t: number): boolean => rows.some((q) => Math.abs(q[i]! - rest) > t);
    const track_ = (n: string, v: number[], t: number): void => {
      names.push(n);
      tol.push(t);
      v.forEach((x, i) => {
        (base[i] ??= []).push(x);
      });
    };
    if (rigid) {
      if (varies(0, c[0], 0.1))
        track_(
          'x',
          rows.map((q) => q[0]!),
          0.4,
        );
      if (varies(1, c[1], 0.1))
        track_(
          'y',
          rows.map((q) => q[1]!),
          0.4,
        );
      const k = clamp(0.5 / rad, 0.001, 0.05);
      if (varies(2, 1, 0.0006) || varies(3, 1, 0.0006)) {
        if (rows.every((q) => Math.abs(q[2]! - q[3]!) < 1e-6))
          track_(
            'scale',
            rows.map((q) => Math.max(0.001, q[2]!)),
            k,
          );
        else {
          track_(
            'scaleX',
            rows.map((q) => Math.max(0.001, q[2]!)),
            k,
          );
          track_(
            'scaleY',
            rows.map((q) => Math.max(0.001, q[3]!)),
            k,
          );
        }
      }
      if (varies(4, 0, 0.02))
        track_(
          'rotation',
          rows.map((q) => q[4]!),
          clamp((0.5 / rad) * 57.3, 0.05, 2),
        );
    }
    if (A.some((v) => Math.abs(v - A[0]!) > 0.004)) track_('opacity', A, 0.025);
    const tr = s.trim ? T.map((t) => clamp(s.trim!(t))) : null;
    if (tr && tr.some((v) => v < 0.999)) track_('trimEnd', tr, 0.01);
    if (s.text) {
      const k = bounds(R0).h || 1;
      ops.push({
        type: 'create',
        itemType: 'text',
        position: { x: r1(c[0]), y: r1(c[1]) },
        properties: {
          name,
          content: s.text.content,
          fontSize: r1((s.text.size * k) / (s.text.props._h as number)),
          ...s.text.props,
          _h: undefined,
          ...(A[0]! < 1 && !names.includes('opacity') ? { opacity: A[0] } : {}),
        },
      });
      if (s.text.keys) ops.push({ type: 'keyframe_animate', itemId: name, keys: s.text.keys });
    } else if (s.picture !== undefined) {
      // The studio never enlarges a picture on import, so it comes in at its own size and every key is a share of that.
      const known = pictureSizes.get(s.picture) ?? [1600, 900],
        cap = Math.min(1, 2560 / Math.max(...known)),
        k = b.w / (known[0] * cap),
        moves = names.includes('scale') || names.includes('scaleX');
      if (moves)
        names.forEach((n, i) => {
          if (n.startsWith('scale')) base.forEach((v) => (v[i]! *= k));
        });
      ops.push({
        type: 'import_image',
        name,
        url: s.picture,
        position: { x: r1(c[0]), y: r1(c[1]) },
        maxWidth: r1(known[0] * cap),
        maxHeight: r1(known[1] * cap),
        ...(moves ? {} : { scale: Math.round(k * 10000) / 10000 }),
        ...s.props,
        ...(A[0]! < 1 && !names.includes('opacity') ? { opacity: r1(A[0]!) } : {}),
      });
    } else
      ops.push({
        type: 'create',
        itemType: 'path',
        properties: {
          name,
          segments: seg(R0),
          closed: s.closed,
          smooth: false,
          pivot: [0, 0],
          ...s.props,
          ...(A[0]! < 1 && !names.includes('opacity') ? { opacity: r1(A[0]! * num(s.props.opacity, 1)) } : {}),
        },
      });
    if (!rigid)
      for (let j = 0, M_ = Math.min(8, R0.length); j < M_; j++) {
        const q = Math.floor((j * R0.length) / M_);
        track_(
          `#${j}x`,
          F.map((p) => p[q]![0]),
          0.8,
        );
        track_(
          `#${j}y`,
          F.map((p) => p[q]![1]),
          0.8,
        );
      }
    if (!names.length) return;
    const K = keep(T, base, tol);
    cols.time = K.map((i) => T[i]);
    names.forEach((n, j) => {
      if (n[0] !== '#')
        cols[n] = K.map(
          (i) =>
            (Math.round(base[i]![j]! * (n === 'x' || n === 'y' || n === 'rotation' ? 100 : 10000)) /
              (n === 'x' || n === 'y' || n === 'rotation' ? 100 : 10000)) *
            (n === 'opacity' ? num(s.props.opacity, 1) : 1),
        );
    });
    if (!rigid) cols.segments = K.map((i) => seg(F[i]!));
    ops.push({ type: 'keyframe_animate', itemId: name, keys: cols });
  };

  // ---- the place
  const layers = (site: Place, list: Place['layers'], a?: (t: number) => number): void =>
    list.forEach((l) => {
      const own = l.raw ? { fillColor: l.raw } : l.line ? {} : coat(look, pal, l.colour, u, 'back'),
        props: Rec = l.line
          ? { fillColor: 'transparent', strokeColor: l.colour, strokeWidth: l.line }
          : l.plain && !l.raw
            ? { fillColor: look.fill === 'line' ? alpha(l.colour, 0.18) : l.colour }
            : own;
      if (l.opacity) props.opacity = l.opacity;
      if (look.fill === 'line' && l.plain && !l.raw) props.strokeColor = undefined;
      const b = bounds(l.pts),
        span = W * 1.28,
        still = l.name === 'sky' || l.name === 'orb' || l.name === 'glow' || l.name === 'wall' || /^star/.test(l.name),
        go = still || l.wrap ? 0 : scroll * l.depth,
        more = go ? Math.ceil((Math.abs(go) * end) / span) : 0;
      for (let k = 0; k <= more; k++)
        emit({
          name: k ? `${l.name}+${k}` : l.name,
          closed: !l.line,
          props,
          ...(a || l.twinkle
            ? { a: (t: number) => (a?.(t) ?? 1) * (l.twinkle ? 0.65 + 0.35 * Math.sin(t * l.twinkle * 4 + b.x) : 1) }
            : {}),
          at: (t) => {
            let x = Math.sign(go) * k * span - go * t,
              y = 0;
            if (l.drift) {
              x += l.drift[0] * t;
              y += l.drift[1] * t;
            }
            if (l.wrap) {
              if (l.wrap[0]) x = ((x % l.wrap[0]) + l.wrap[0]) % l.wrap[0];
              if (l.wrap[1]) {
                const q = b.y + y;
                y = ((((q + 30) % l.wrap[1]) + l.wrap[1]) % l.wrap[1]) - 30 - b.y;
              }
              if (!l.wrap[0] && l.drift) {
                const q = b.x + x;
                x = ((((q + 40) % (W + 80)) + W + 80) % (W + 80)) - 40 - b.x;
              }
            }
            let m = mul(camera(t, l.depth), move(x, y));
            if (l.sway) m = mul(m, about([b.c[0], b.y + b.h], turn(l.sway[0] * Math.sin(t * 1.7 + l.sway[1]))));
            return l.pts.map((p) => at(m, p));
          },
        });
    });
  sites.forEach(([t0, p], i) => {
    const hard = places[i]![1].includes('cut'),
      gone = places[i + 1]?.[1].includes('cut') ? places[i + 1]![0] : Infinity;
    layers(
      p,
      p.layers,
      i || gone < Infinity
        ? (t) => (t >= gone - 1e-6 || (hard && t < t0 - 1e-6) ? 0 : i && !hard ? clamp((t - t0) / 0.8 + 0.5) : 1)
        : undefined,
    );
  });

  // ---- the things
  interface Built {
    shapes: Shape[];
    slot?: number;
    m(t: number): M;
    a(t: number): number;
    box: { x: number; y: number; w: number; h: number };
    joints?(t: number): { j: Joints; m: M };
    depth: number;
  }
  const built = new Map<string, Built>(),
    spec = new Map<string, Rec>(),
    making = new Set<string>(),
    order: string[] = [];
  const expand: Rec[] = things.flatMap((th): Rec[] => {
    const R = random(`${seed}${th.name}`),
      spots: Array<[number, number, number]> = [],
      a = Array.isArray(th.at) ? th.at.map((v) => num(v, 0.5)) : [num(th.at, 0.5)],
      ax = share(a[0] ?? 0.5, W) / W,
      ay = a[1] === undefined ? undefined : share(a[1], H) / H;
    if (Array.isArray(th.copies))
      for (const c of th.copies) {
        const v = (Array.isArray(c) ? c : [c]).map((x) => num(x, 0.5));
        spots.push([share(v[0]!, W) / W, v[1] === undefined ? (ay ?? NaN) : share(v[1], H) / H, v[2] ?? 1]);
      }
    else if (th.row) {
      const n = clamp(Math.round(num(th.row, 3)), 1, 40),
        g = share(num(th.gap, 0.8 / n), W) / W;
      for (let i = 0; i < n; i++) spots.push([ax + (i - (n - 1) / 2) * g, ay ?? NaN, 1]);
    } else if (th.scatter) {
      const n = clamp(Math.round(num(Array.isArray(th.scatter) ? th.scatter[0] : th.scatter, 8)), 1, 60),
        z =
          Array.isArray(th.scatter) && th.scatter.length > 4 ? th.scatter.slice(1).map(Number) : [0.05, 0.1, 0.95, 0.9];
      const cols_ = Math.ceil(Math.sqrt((n * W) / H)),
        rows_ = Math.ceil(n / cols_);
      for (let i = 0; i < n; i++)
        spots.push([
          mix(z[0]!, z[2]!, ((i % cols_) + 0.2 + 0.6 * R()) / cols_),
          mix(z[1]!, z[3]!, (Math.floor(i / cols_) + 0.2 + 0.6 * R()) / rows_),
          0.75 + 0.5 * R(),
        ]);
    } else if (th.ring) {
      const [n, r] = Array.isArray(th.ring) ? th.ring.map(Number) : [num(th.ring, 8), 0.3];
      for (let i = 0; i < clamp(n!, 1, 60); i++) {
        const q = (i / n!) * 2 * Math.PI - Math.PI / 2;
        spots.push([
          ax + (share(r ?? 0.3, H) * Math.cos(q)) / W,
          (ay ?? 0.5) + (share(r ?? 0.3, H) * Math.sin(q)) / H,
          1,
        ]);
      }
    }
    if (!spots.length) return [th];
    const each = num(th.every, 0.08);
    return spots.map(([x, y, k], i) => {
      const v: Rec = {
        ...th,
        name: `${th.name ?? 'copy'}-${i}`,
        at: Number.isNaN(y) ? [x] : [x, y],
        ...(th.h !== undefined
          ? { h: num(th.h, 0.2) * k }
          : th.w !== undefined
            ? { w: num(th.w, 0.2) * k }
            : { h: 0.12 * k }),
        do: moveLines(th.do).map((d) =>
          Array.isArray(d)
            ? [num(d[0], 0) + i * each, d[1], { phase: i / spots.length, ...(isRec(d[2]) ? d[2] : {}) }]
            : d,
        ),
      };
      if (clocks.has(th)) clocks.set(v, clocks.get(th)!);
      return v;
    });
  });
  expand.forEach((th, i) => {
    let n = (
      String(th.name ?? (typeof th.person === 'string' ? th.person : (th.text ?? th.chart ?? ''))) || `thing-${i}`
    ).slice(0, 40);
    while (spec.has(n)) n += '~';
    spec.set(n, th);
    order.push(n);
  });

  const steps = (th: Rec, who: string): Array<Step & { part?: string }> =>
    moveLines(th.do).flatMap((d) => {
      const a = Array.isArray(d) ? d : isRec(d) ? [d.t ?? d.at, d.verb ?? d.do, d] : [0, d],
        [t, v] = typeof a[0] === 'string' && typeof a[1] !== 'string' ? [a[1], a[0]] : [a[0], a[1]],
        o = (
          isRec(a[2]) ? a[2] : typeof a[2] === 'number' ? { by: a[2] } : Array.isArray(a[2]) ? { to: a[2] } : {}
        ) as Rec,
        verb = verbName(v);
      if (!verb) {
        wrong.push(`${who}: "${String(v)}" is not a move; the moves are ${Object.keys(VERBS).join(' ')}`);
        return [];
      }
      return [
        {
          t: num(t, 0),
          verb,
          d: num(o.d ?? o.for ?? o.duration, VERBS[verb]!),
          o,
          ...(o.part ? { part: String(o.part) } : {}),
        },
      ];
    });

  /** One written shape: what it is, in the units it was drawn in. */
  interface Mark {
    pts: P[];
    closed: boolean;
    colour: string;
    w: number;
    part: string;
    o: Rec;
    label?: { x: number; y: number; size: number; content: string };
    into?: P[];
  }
  const marks = (list: unknown[], who: string, k: number): Mark[] =>
    list.flatMap((raw, i): Mark[] => {
      const a = Array.isArray(raw)
          ? raw
          : isRec(raw)
            ? [raw.d ?? raw.shape, raw.c ?? raw.colour ?? raw.color ?? raw.fill, raw]
            : [raw],
        s = String(a[0] ?? '').trim(),
        o = (a.find((v, j) => j > 0 && isRec(v)) ?? {}) as Rec,
        cn = typeof a[1] === 'string' ? a[1] : ((o.c ?? o.colour) as string | undefined),
        w0 = num(o.w ?? o.line, 0),
        part = String(o.part ?? o.name ?? `p${i}`),
        stroke = w0 > 0,
        colour = pal.get(cn === 'none' ? undefined : cn, pal.main),
        out: Mark[] = [];
      const word = s.split(/[\s,]+/)[0]!.toLowerCase(),
        q = (s.slice(word.length).match(/-?(?:\d+(?:\.\d*)?|\.\d+)(?:e-?\d+)?/g) ?? []).map(Number),
        two = (): P[] => Array.from({ length: Math.floor(q.length / 2) }, (_, j) => [q[2 * j]!, q[2 * j + 1]!] as P),
        n = (r: number): number => clamp(Math.round(2 * Math.sqrt(r * k) + 10), 14, 80),
        put = (pts: P[], closed: boolean, w = w0): void => {
          out.push({ pts, closed, colour, w, part, o });
        },
        need = (c: number, how: string): boolean =>
          q.length >= c ? true : (wrong.push(`${who}: "${s.slice(0, 50)}" needs ${how}`), false);
      try {
        if (/^[Mm]/.test(s) && !/^m[a-z]/i.test(s))
          for (const l of flatten(s, 5 / k)) put(l.pts, l.closed || !stroke, w0);
        else if (word === 'circle') {
          if (need(3, 'x y r')) put(ellipse(q[0]!, q[1]!, q[2]!, q[2]!, n(q[2]!)), true);
        } else if (word === 'arc') {
          if (need(3, 'x y r [from to] in degrees, 0 at the top')) {
            const a0 = q[3] ?? 0,
              a1 = q[4] ?? a0 + 360,
              c = clamp(Math.ceil(Math.abs(a1 - a0) / 5), 6, 90);
            put(
              Array.from({ length: c + 1 }, (_, j) => {
                const g = ((mix(a0, a1, j / c) - 90) * Math.PI) / 180;
                return [q[0]! + q[2]! * Math.cos(g), q[1]! + q[2]! * Math.sin(g)] as P;
              }),
              false,
              w0 || 6 / k,
            );
          }
        } else if (word === 'oval' || word === 'ellipse') {
          if (need(4, 'x y rx ry')) put(ellipse(q[0]!, q[1]!, q[2]!, q[3]!, n(Math.max(q[2]!, q[3]!))), true);
        } else if (word === 'box' || word === 'rect') {
          if (need(4, 'x y width height [corner]')) put(box(q[0]!, q[1]!, q[2]!, q[3]!, q[4] ?? 0), true);
        } else if (word === 'line') {
          if (need(4, 'x y x y')) put(two(), false, w0 || 3 / k);
        } else if (word === 'curve') {
          if (need(4, 'x y x y')) {
            const p = two(),
              e = [p[0]!, ...p, p[p.length - 1]!];
            put(
              [
                ...e.slice(0, -3).flatMap((_, j) =>
                  Array.from({ length: 8 }, (_x, z) => {
                    const v = z / 8,
                      [A, B, C, D] = e.slice(j, j + 4) as [P, P, P, P];
                    return [0, 1].map(
                      (c) =>
                        0.5 *
                        (2 * B[c]! +
                          (C[c]! - A[c]!) * v +
                          (2 * A[c]! - 5 * B[c]! + 4 * C[c]! - D[c]!) * v * v +
                          (3 * B[c]! - A[c]! - 3 * C[c]! + D[c]!) * v ** 3),
                    ) as P;
                  }),
                ),
                p[p.length - 1]!,
              ],
              false,
              w0 || 3 / k,
            );
          }
        } else if (word === 'blob') {
          if (need(6, 'three or more x y')) put(blob(two()), true);
        } else if (word === 'poly') {
          if (need(6, 'three or more x y')) put(two(), true);
        } else if (word === 'star') {
          if (need(3, 'x y r [points]')) {
            const m = q[3] ?? 5;
            put(
              Array.from({ length: m * 2 }, (_, j) => {
                const r = j % 2 ? q[2]! * (q[4] ?? 0.45) : q[2]!,
                  g = (Math.PI * j) / m - Math.PI / 2;
                return [q[0]! + r * Math.cos(g), q[1]! + r * Math.sin(g)] as P;
              }),
              true,
            );
          }
        } else if (word === 'cube') {
          if (need(5, 'x y (front bottom corner) width depth height')) {
            const [x, y, a_, d_, h_] = q as [number, number, number, number, number],
              C = Math.cos(Math.PI / 6),
              A: P = [a_ * C, -a_ / 2],
              D: P = [-d_ * C, -d_ / 2],
              pt = (i_: number, j_: number, z_: number): P => [
                x + i_ * A[0] + j_ * D[0],
                y + i_ * A[1] + j_ * D[1] - z_ * h_,
              ],
              face_ = (p_: P[], dl: number): void => {
                out.push({ pts: p_, closed: true, colour: tone(colour, dl), w: 0, part, o });
              };
            face_([pt(0, 0, 0), pt(1, 0, 0), pt(1, 0, 1), pt(0, 0, 1)], -0.09);
            face_([pt(0, 0, 0), pt(0, 1, 0), pt(0, 1, 1), pt(0, 0, 1)], 0);
            face_([pt(0, 0, 1), pt(1, 0, 1), pt(1, 1, 1), pt(0, 1, 1)], 0.09);
          }
        } else if (word === 'can') {
          if (need(4, 'x y (centre of the base) radius height')) {
            const [x, y, r, h_] = q as [number, number, number, number],
              v_ = r * (q[4] ?? 0.42),
              m_ = n(r),
              top_ = ellipse(x, y - h_, r, v_, m_),
              low_ = Array.from({ length: m_ }, (_, j) => {
                const g_ = (Math.PI * j) / (m_ - 1);
                return [x + r * Math.cos(g_), y + v_ * Math.sin(g_)] as P;
              });
            out.push(
              { pts: [...low_, [x - r, y - h_], [x + r, y - h_]], closed: true, colour, w: 0, part, o },
              { pts: top_, closed: true, colour: tone(colour, 0.09), w: 0, part, o },
            );
          }
        } else if (word === 'text') {
          if (need(3, 'x y size')) {
            const c = String(o.text ?? o.content ?? a[2] ?? s.split(/\s+/).slice(4).join(' '));
            const hw = (c.length * q[2]! * look.body) / 2;
            out.push({
              pts: box(q[0]! - hw, q[1]! - q[2]! * 0.6, hw * 2, q[2]! * 1.2),
              closed: true,
              colour,
              w: 0,
              part,
              o,
              label: { x: q[0]!, y: q[1]!, size: q[2]!, content: c },
            });
          }
        } else
          wrong.push(
            `${who}: "${s.slice(0, 40)}" is not a shape; write an SVG path (M…) or circle x y r, oval, arc x y r from to, box, line, curve, blob, poly, star, cube, can, text x y size`,
          );
      } catch (e) {
        wrong.push(`${who}: ${(e as Error).message}`);
      }
      const spin = num(o.turn, 0),
        all = out.map((m) => (spin ? { ...m, pts: m.pts.map((p) => at(about(bounds(m.pts).c, turn(spin)), p)) } : m)),
        more = (m: Mark, f: M, tag_: string): Mark => ({
          ...m,
          pts: m.pts.map((p) => at(f, p)),
          part: m.part + tag_,
          ...(m.label
            ? { label: { ...m.label, x: at(f, [m.label.x, m.label.y])[0], y: at(f, [m.label.x, m.label.y])[1] } }
            : {}),
        });
      let res = all;
      if (Array.isArray(o.repeat)) {
        const [c, dx, dy] = o.repeat.map(Number);
        res = res.flatMap((m) =>
          Array.from({ length: clamp(c || 1, 1, 80) }, (_, j) =>
            j ? more(m, move(j * (dx || 0), j * (dy || 0)), `.${j}`) : m,
          ),
        );
      }
      if (Array.isArray(o.ring)) {
        const [c, x, y] = o.ring.map(Number);
        res = res.flatMap((m) =>
          Array.from({ length: clamp(c || 1, 1, 80) }, (_, j) =>
            j ? more(m, about([x || 0, y || 0], turn((360 * j) / c!)), `.${j}`) : m,
          ),
        );
      }
      if (o.mirror !== undefined) {
        const x = num(o.mirror, 50);
        res = res.flatMap((m) => [m, more(m, [-1, 0, 0, 1, 2 * x, 0], '.m')]);
      }
      return res;
    });

  const textShape = (
    name: string,
    content: string,
    size_: number,
    font: string,
    wide: number,
    colour: string,
    extra: Rec,
  ): Pick<Shape, 'text' | 'name' | 'closed' | 'props'> & { w: number; h: number } => {
    const w = content.length * size_ * wide,
      h = size_ * 1.2;
    return {
      name,
      closed: true,
      props: {},
      w,
      h,
      text: {
        content,
        size: size_,
        props: {
          fontFamily: font,
          fillColor: colour,
          justification: 'center',
          pivot: [0, 0],
          ...(look.weight ? { fontWeight: look.weight } : {}),
          ...extra,
          _h: h,
        },
      },
    };
  };

  /** Lines of text placed one by one: a later one that would touch an earlier one moves just past it. */
  const lettered: Array<{ x: number; y: number; w: number; h: number; from: number; to: number }> = [];
  const clearOf = (x: number, y0: number, w: number, h: number, show: number[]): number => {
    let y = y0;
    for (let k = 0; k < 6; k++) {
      const hit = lettered.find(
        (b) =>
          Math.abs(b.x - x) < (b.w + w) / 2 &&
          Math.abs(b.y - y) < (b.h + h) / 2 &&
          Math.min(b.to, show[1]!) > Math.max(b.from, show[0]!),
      );
      if (!hit) break;
      const d = (hit.h + h) / 2 + 2 * u;
      y = y >= hit.y ? hit.y + d : hit.y - d;
    }
    if (y < h / 2 || y > H - h / 2) y = y0;
    lettered.push({ x, y, w, h, from: show[0]!, to: show[1]! });
    return y;
  };
  const make = (name: string): Built | null => {
    if (built.has(name)) return built.get(name)!;
    const th = spec.get(name);
    if (!th) return null;
    if (making.has(name)) {
      wrong.push(`${name}: on and held go round in a circle`);
      return null;
    }
    making.add(name);
    for (const k of Object.keys(th))
      if (!THING.has(k))
        wrong.push(
          `${name}: ${k} is not read; a thing takes ${[...THING].filter((v) => !/^(color|opacity)$/.test(v)).join(', ')}`,
        );
    const st = steps(th, name),
      whole = st.filter((s) => !s.part),
      show = Array.isArray(th.show) ? [num(th.show[0], 0), num(th.show[1], end + 1)] : [0, end + 1],
      clock = clocks.get(th) ?? { from: 0, to: end },
      close = clock.to,
      place = placeAt(clock.from),
      table = th.on === 'table' && !spec.has('table'),
      parent = typeof th.on === 'string' && !table ? make(th.on) : null,
      holder = typeof th.held === 'string' ? make(th.held) : null,
      depth = th.depth === undefined ? 1 : num(th.depth, 1),
      fixed = th.text !== undefined || th.count !== undefined || th.chart !== undefined;
    if (th.on !== undefined && !parent && !table)
      wrong.push(`${name}: on "${String(th.on)}" is not a thing in this scene`);
    if (th.held !== undefined && !holder?.joints)
      wrong.push(`${name}: held "${String(th.held)}" is not a person in this scene`);
    const shapes: Shape[] = [],
      mark_ =
        typeof th.at === 'string' && !spec.has(th.at)
          ? (order
              .filter((n) => spec.get(n)!.chart !== undefined && n !== name)
              .forEach((n) => {
                make(n);
              }),
            centreOf.get(th.at)?.(0))
          : undefined,
      pos = mark_
        ? [mark_[0] / W, mark_[1] / H]
        : Array.isArray(th.at)
          ? th.at
          : typeof th.at === 'string'
            ? (((
                {
                  top: [0.5, 0.13],
                  bottom: [0.5, 0.88],
                  centre: [0.5, 0.5],
                  center: [0.5, 0.5],
                  left: [0.25, 0.5],
                  right: [0.75, 0.5],
                } as Rec
              )[th.at] as number[]) ?? [0.5, 0.5])
            : th.at === undefined
              ? [0.5]
              : [th.at],
      box_ = parent?.box,
      X = box_
        ? box_.x + (Math.abs(num(pos[0], 0.5)) <= 2 ? num(pos[0], 0.5) * box_.w : num(pos[0], 0))
        : share(num(pos[0], 0.5), W),
      Y =
        pos[1] === undefined
          ? box_
            ? box_.y
            : fixed
              ? H / 2
              : table
                ? (place.table ?? place.base) + 3 * u
                : place.base
          : box_
            ? box_.y + num(pos[1], 0.5) * box_.h
            : share(num(pos[1], 0.5), H),
      grounded = pos[1] === undefined && !box_ && !holder && !fixed;
    let f: Frame,
      res: Built,
      flatThing = false;
    const visible = (t: number): number =>
        t >= show[0]! - 1e-6 &&
        (t < show[1]! - 1e-6 || show[1]! >= end) &&
        !clock.hidden?.some(([a, b]) => t >= a - 1e-6 && t < b - 1e-6)
          ? num(th.a ?? th.opacity, 1)
          : 0,
      spot = (v: unknown): P | null => {
        if (typeof v === 'string') {
          const c = centreOf.get(v) ?? (spec.has(v) && make(v) ? centreOf.get(v) : undefined);
          return c ? c(0) : null;
        }
        const a = Array.isArray(v) ? v : typeof v === 'number' ? [v] : null;
        return a ? [share(num(a[0], 0.5), W), a[1] === undefined ? f.base[1] : share(num(a[1], 0.5), H)] : null;
      };
    const cache = new Map<number, State>(),
      state = (t: number): State => {
        let s = cache.get(t);
        if (!s) {
          s = stateAt(whole, f, t);
          s.a *= visible(t);
          cache.set(t, s);
        }
        return s;
      };
    const outer = (t: number): M => (parent ? mul(parent.m(t), state(t).m) : state(t).m),
      dim = (t: number): number => state(t).a * (parent ? parent.a(t) : 1),
      view = (t: number, m: M): M => mul(camera(t, fixed && !parent ? -1 : parent ? parent.depth : depth), m);

    if (th.person !== undefined) {
      const w = (isRec(th.person) ? th.person : {}) as Rec,
        tall = share(num(th.h, 0.55), H),
        hatWord = String(w.hat ?? '').toLowerCase(),
        hatKind = HAT_NAMES.find((k) => hatWord.includes(k)) ?? (hatWord && hatWord !== 'none' ? 'cap' : undefined),
        hatColour = hatWord.replace(hatKind ?? '', '').trim();
      let x = X;
      const keys: Key[] = [],
        acts = (th.act === undefined ? [[0, 'stand']] : moveLines(th.act)).map((a) => (Array.isArray(a) ? a : [0, a]));
      let next = x;
      for (const a of acts) {
        const o = (isRec(a[2]) ? a[2] : typeof a[2] === 'number' ? { to: a[2] } : {}) as Rec,
          v = String(a[1] ?? 'stand').toLowerCase(),
          stride = GAITS.find((g) => v.startsWith(g)) as Key['stride'],
          [low, high] = v.split('+'),
          pose = stride ? 'stand' : poseName(low!),
          arms = high ? poseName(high) : null;
        if (arms) {
          const q = POSES[arms]!;
          for (const k of ['hand', 'hand2', 'tilt', 'wrist'] as const)
            if (q[k] !== undefined && o[k] === undefined) o[k] = q[k];
        }
        if (!pose) {
          wrong.push(`${name}: "${v}" is not a pose; the poses are walk run ${Object.keys(POSES).join(' ')}`);
          continue;
        }
        const { to, ...over } = o;
        for (const k of Object.keys(over))
          if (!['hip', 'dx', 'lean', 'tilt', 'hand', 'hand2', 'foot', 'foot2', 'heel', 'wrist'].includes(k)) {
            notes.push(`${name}: ${k} is not read in a pose`);
            delete over[k];
          }
        x = next;
        keys.push({ t: num(a[0], 0), pose, x, over: over as Partial<Pose>, ...(stride ? { stride } : {}) });
        if (to !== undefined) next = share(num(Array.isArray(to) ? to[0] : to, x), W);
      }
      if (!keys.length) keys.push({ t: 0, pose: 'stand', x: X, over: {} });
      const L = keys[keys.length - 1]!;
      if (L.stride || next !== L.x) keys.push({ ...L, t: Math.max(close, L.t + 0.01), x: next, pose: L.pose });
      const P_ = track(keys, tall, Math.abs(scroll)),
        face = num(th.face, scroll < 0 ? -1 : 1) < 0 ? -1 : 1;
      let last = face;
      f = {
        base: [X, Y],
        centre: [X, Y - tall / 2],
        top: [X, Y - tall],
        h: tall,
        w: tall * 0.4,
        W,
        H,
        end,
        point: () => null,
        spot,
      };
      const memo = new Map<number, { j: Joints; m: M }>(),
        J = (t: number): { j: Joints; m: M } => {
          let v = memo.get(t);
          if (!v) {
            const q = P_(t);
            if (q.flip) last = -1;
            else if (keys.some((k, i) => keys[i + 1] && k.t <= t && t < keys[i + 1]!.t && keys[i + 1]!.x > k.x))
              last = 1;
            v = { j: joints(q.q), m: mul(outer(t), mul(move(q.x, Y), size(tall * last, tall))) };
            memo.set(t, v);
          }
          return v;
        };
      T.forEach((t) => J(t));
      const g = (v: unknown, d: string): string => pal.get(v, d),
        own = body({
          skin: g(w.skin, '#dda27c'),
          top: g(w.top, pal.main),
          legs: g(w.legs, tone(blend(pal.ink, pal.second, 0.25), 0.1)),
          hair: g(w.hair === 'bald' ? undefined : w.hair, '#3d2a22'),
          shoe: g(w.shoes ?? w.shoe, tone(pal.ink, 0.05)),
          ...(hatKind
            ? { hat: hatKind, hatColour: g(w.hatColour ?? (hatColour || undefined), tone(g(w.top, pal.main), -0.1)) }
            : {}),
          style: String(w.style ?? (w.hair === 'bald' ? 'bald' : 'short')),
          beard: !!w.beard,
          dress: !!w.dress,
          ...(w.apron ? { apron: g(w.apron === true ? 'light' : w.apron, pal.light) } : {}),
          glasses: !!w.glasses,
          build: num(w.build, 1.12),
        });
      let slot = 0;
      const chain = (n: string): string => n.replace(/-(upper|lower)$/, '').replace(/^(thigh|shin)/, 'leg');
      for (let i = 0; i < own.length;) {
        const c = chain(own[i]!.name);
        if (own[i]!.slot) {
          slot = shapes.length;
          i++;
          continue;
        }
        let j = i;
        while (j < own.length && chain(own[j]!.name) === c && !own[j]!.slot) j++;
        const run = own.slice(i, j),
          add = (p: (typeof run)[number], over: boolean): void => {
            const props = coat(look, pal, p.colour, u, 'thing');
            if (over)
              for (const k of [
                'strokeColor',
                'strokeWidth',
                'strokeJoin',
                'shadowColor',
                'shadowBlur',
                'shadowOffsetX',
                'shadowOffsetY',
              ])
                delete props[k];
            shapes.push({
              name: `${name}-${p.name}${over ? '-in' : ''}`,
              closed: true,
              props,
              a: dim,
              at: (t) => {
                const { j: q, m } = J(t),
                  v = view(t, m);
                return p.pts(q).map((z) => at(v, z));
              },
            });
          };
        run.forEach((p) => add(p, /^(eye|mouth|glasses)$/.test(p.name)));
        if (run.length > 1 && (look.line || look.shadow)) run.forEach((p) => add(p, true));
        i = j;
      }
      res = {
        shapes,
        slot,
        m: (t) => J(t).m,
        a: dim,
        box: { x: X - tall * 0.2, y: Y - tall, w: tall * 0.4, h: tall },
        joints: J,
        depth,
      };
      centreOf.set(name, (t) => at(J(t).m, [0, -0.55]));
      crownOf.set(name, (t) => at(J(t).m, [0, -1]));
      if (isRec(th.holds)) {
        const n = `${name}-prop`;
        spec.set(n, { ...th.holds, held: name });
        order.push(n);
      }
    } else if ((th.text !== undefined && th.text !== '') || th.count !== undefined) {
      const role = String(th.role ?? (th.count !== undefined ? 'number' : 'title')).toLowerCase(),
        /** Words on a plain card are the picture: a heavy face, large, in whichever of the light and the dark reads best. */
        onCard = !parent && backs.has(sites.findIndex(([, p]) => p === place)),
        px0 =
          th.size !== undefined
            ? share(num(th.size, 0.1), S)
            : S *
              (/title|head/.test(role)
                ? onCard
                  ? 0.32
                  : 0.115
                : /big|number|hero|stat/.test(role)
                  ? 0.24
                  : /note|small|caption|source/.test(role)
                    ? 0.042
                    : 0.056),
        head = /title|head|big|number|hero|stat/.test(role),
        heavy =
          head &&
          !th.font &&
          !op.font &&
          ((onCard && ['Poppins', 'Manrope', 'Inter'].includes(look.title)) ||
            (clocks.size > 0 && look.title === 'Poppins')),
        font = String(th.font ?? (heavy ? 'Archivo Black' : head ? look.title : look.text)),
        wide = th.font ? 0.6 : heavy ? 0.7 : head ? look.wide : look.body,
        maxW = box_ ? box_.w * 0.92 : share(num(th.max ?? th.w, 0.88), W),
        cnt = Array.isArray(th.count) ? th.count.map((v) => num(v, 0)) : null,
        dec = num(th.decimals, cnt && cnt.some((v) => v % 1) ? 1 : 0),
        full = cnt
          ? `${th.prefix ?? ''}${cnt[cnt.length - 1]!.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}${th.suffix ?? ''}`
          : String(th.text),
        words = (look.caps && head ? full.toUpperCase() : full).split('\n'),
        caps = words.join('').length ? (words.join('').match(/[A-Z0-9]/g)?.length ?? 0) / words.join('').length : 0,
        ww = wide * (1 + 0.14 * (look.caps ? 0 : caps));
      let px = px0,
        lines: string[] = [];
      for (let k = 0; k < 12; k++) {
        lines = words.flatMap((w) => {
          const o: string[] = [];
          let c = '';
          for (const v of w.split(' ')) {
            if (c && (c.length + 1 + v.length) * px * ww > maxW) {
              o.push(c);
              c = v;
            } else c = c ? `${c} ${v}` : v;
          }
          return [...o, c];
        });
        const widest = Math.max(...lines.map((l) => l.length * px * ww));
        if (widest <= maxW && lines.length * px * 1.15 < H * 0.75) break;
        px *= 0.88;
      }
      if (px < px0 * 0.6) notes.push(`${name}: the text was made smaller to fit (${Math.round(px)} px)`);
      const lh = px * (head ? 1.08 : 1.3),
        wAll = Math.max(...lines.map((l) => l.length * px * ww)),
        hAll = lh * lines.length,
        al = String(th.align ?? 'center'),
        left = al === 'left' ? X : al === 'right' ? X - wAll : X - wAll / 2,
        cx = clamp(left, Math.min(W * 0.05, W / 2 - wAll / 2), Math.max(W * 0.95 - wAll, W / 2 - wAll / 2)) + wAll / 2,
        cy = parent ? Y : clearOf(cx, clamp(Y, H * 0.045 + hAll / 2, H * 0.955 - hAll / 2), wAll, hAll, show),
        behind = parent && spec.get(String(th.on))?.draw ? null : place.colourAt(cy),
        plate = th.plate !== undefined ? th.plate !== false : !head && place.scenic && !parent,
        pc =
          typeof th.plate === 'string'
            ? pal.get(th.plate)
            : plate
              ? pal.dark
                ? tone(pal.low, 0.03)
                : pal.light
              : null,
        asked = th.colour ?? th.color,
        photo =
          !parent &&
          !pc &&
          fills.some((v) => {
            const c = clocks.get(v) ?? { from: 0, to: end };
            return c.from <= clock.from + 1e-6 && c.to >= clock.to - 1e-6 && !c.hidden?.some(([a]) => a === clock.from);
          }),
        colour =
          parent && asked
            ? pal.get(asked)
            : photo
              ? pal.get(asked, '#ffffff')
              : readable(
                  pal.get(
                    asked,
                    onCard && !pc
                      ? contrast(pal.light, behind ?? pal.low) > Math.min(3, contrast(pal.ink, behind ?? pal.low))
                        ? pal.light
                        : pal.ink
                      : head && !pc
                        ? contrast(pal.main, behind ?? pal.low) > contrast(pal.second, behind ?? pal.low)
                          ? pal.main
                          : pal.second
                        : (pc ? contrast(pal.light, pc) > contrast(pal.ink, pc) : pal.dark)
                          ? pal.light
                          : pal.ink,
                  ),
                  pc ?? behind ?? pal.low,
                  head ? 3.6 : 5,
                );
      f = {
        base: [cx, cy + hAll / 2],
        centre: [cx, cy],
        top: [cx, cy - hAll / 2],
        h: hAll,
        w: wAll,
        W,
        H,
        end,
        point: () => null,
        spot,
      };
      if (!whole.some((s) => ENTERS.has(s.verb)) && !th.show && !parent && th.do === undefined)
        whole.unshift({ t: num(th.t, 0.2), verb: 'rise', d: 0.6, o: {} });
      if (pc) {
        const p = box(cx - wAll / 2 - px * 0.6, cy - hAll / 2 - px * 0.28, wAll + px * 1.2, hAll + px * 0.56, px * 0.4);
        shapes.push({
          name: `${name}-plate`,
          closed: true,
          props: { ...coat(look, pal, pc, u, 'thing'), fillColor: pc },
          a: dim,
          at: (t) => {
            const m = view(t, outer(t));
            return p.map((q) => at(m, q));
          },
        });
      }
      lines.forEach((l, i) => {
        const y = cy - hAll / 2 + lh * (i + 0.5),
          w = l.length * px * ww,
          x = al === 'left' ? cx - wAll / 2 + w / 2 : al === 'right' ? cx + wAll / 2 - w / 2 : cx,
          halo = photo
            ? { shadowColor: 'rgba(6,8,14,0.7)', shadowBlur: px * 0.4 }
            : !pc && !parent && place.scenic
              ? { shadowColor: behind ?? pal.sky, shadowBlur: px * 0.3 }
              : look.fill === 'glow' && head
                ? { shadowColor: colour, shadowBlur: px * 0.35 }
                : {},
          s = textShape(lines.length > 1 ? `${name}-${i}` : name, l, px, font, ww, colour, {
            justification: 'center',
            ...halo,
            ...(cnt
              ? {
                  counter: {
                    decimals: dec,
                    ...(th.prefix ? { prefix: th.prefix } : {}),
                    ...(th.suffix ? { suffix: th.suffix } : {}),
                  },
                }
              : {}),
          }),
          late = i * 0.12,
          b = box(x - w / 2, y - px * 0.6, w, px * 1.2);
        if (cnt && s.text) {
          const t0 = num(th.t, 0.4),
            d = Math.min(1.4, Math.max(0.3, close - t0 - 0.4)),
            ks = Array.from({ length: 13 }, (_, j) => j / 12);
          s.text.keys = {
            time: [...(t0 > 0 ? [0] : []), ...ks.map((k) => Number((t0 + d * k).toFixed(3)))],
            counterValue: [
              ...(t0 > 0 ? [cnt.length > 1 ? cnt[0] : 0] : []),
              ...ks.map((k) => mix(cnt.length > 1 ? cnt[0]! : 0, cnt[cnt.length - 1]!, 1 - (1 - k) ** 3)),
            ],
          };
        }
        shapes.push({
          ...s,
          a: (t) => (late && t < 2.5 ? Math.min(dim(t), stateAt(whole, f, t - late).a) : dim(t)),
          at: (t) => {
            const m = view(
              t,
              late && whole.some((q) => ENTERS.has(q.verb) && t < q.t + q.d + late)
                ? parent
                  ? mul(parent.m(t), stateAt(whole, f, t - late).m)
                  : stateAt(whole, f, t - late).m
                : outer(t),
            );
            return b.map((q) => at(m, q));
          },
        });
      });
      res = { shapes, m: outer, a: dim, box: { x: cx - wAll / 2, y: cy - hAll / 2, w: wAll, h: hAll }, depth: -1 };
      centreOf.set(name, () => [cx, cy]);
    } else if (th.chart !== undefined) {
      const kind = String(th.chart).toLowerCase(),
        data = (Array.isArray(th.data) ? th.data : []).map((v) => num(v, 0)),
        labels = Array.isArray(th.labels) ? th.labels.map(String) : [],
        w = share(num(th.w, 0.72), W),
        h = share(num(th.h, 0.5), H),
        cy = pos[1] === undefined ? H * 0.54 : Y,
        x0 = X - w / 2,
        y0 = cy - h / 2,
        y1 = cy + h / 2,
        peak = Math.max(...data.map(Math.abs), 1e-9),
        best =
          th.best === undefined
            ? data.indexOf(Math.max(...data))
            : typeof th.best === 'string' && labels.includes(th.best)
              ? labels.indexOf(th.best)
              : num(th.best, -1),
        t0 = num(th.t, 0.4),
        n = data.length,
        unit = String(th.unit ?? ''),
        bg = place.colourAt(cy),
        ink = readable(pal.dark ? pal.light : pal.ink, bg, 7),
        calm = contrast(pal.main, bg) > 1.8 ? pal.main : readable(pal.main, bg, 2.2),
        hot = readable(
          contrast(pal.accent, calm) > 1.25 || Math.abs(lch(pal.accent)[2] - lch(calm)[2]) > 40
            ? pal.accent
            : pal.second,
          bg,
          2.2,
        ),
        fs = clamp(Math.min(S * 0.05, (w / Math.max(n, 1)) * 0.3), 20 * u, 44 * u),
        rate =
          th.every !== undefined
            ? Math.max(0, num(th.every, 0.3))
            : clamp(((close - clock.from) * 0.4) / Math.max(n, 1), 0.06, 0.6),
        flat = (c: string, thing: 'thing' | 'line' = 'thing', lw = 0): Rec => coat(look, pal, c, u, thing, lw);
      if (!n) wrong.push(`${name}: a chart needs data, a list of numbers`);
      f = { base: [X, y1], centre: [X, cy], top: [X, y0], h, w, W, H, end, point: () => null, spot };
      const V = (t: number, p: P[]): P[] => {
          const m = view(t, outer(t));
          return p.map((q) => at(m, q));
        },
        gr = (t: number, a: number, d = 0.7): number => easing('out', 'out')((t - a) / d),
        label = (nm: string, c: string, x: number, y: number, px: number, a: number, col = ink): void => {
          const s = textShape(nm, c, px, look.text, look.body * 1.05, col, {}),
            b = box(x - s.w / 2, y - s.h / 2, s.w, s.h);
          shapes.push({ ...s, a: (t) => dim(t) * clamp((t - a) / 0.3), at: (t) => V(t, b) });
        },
        fmt = (v: number): string => `${v.toLocaleString('en-US')}${unit}`;
      if (/ring|donut|pie|gauge/.test(kind)) {
        const tot = Math.max(
            data.reduce((a, b) => a + b, 0),
            unit === '%' && n === 1 ? 100 : 0,
          ),
          wide_ =
            n > 1 ? Math.max(0, ...labels.map((l, i) => l.length + 2 + fmt(data[i] ?? 0).length)) * fs * look.body : 0,
          r = Math.max(S * 0.1, Math.min((w - 2 * wide_) / 2, (h - 3.4 * fs) / 2) - S * 0.045),
          lw = S * 0.085;
        const track0 = ellipse(X, cy, r, r, 90);
        shapes.push({
          name: `${name}-track`,
          closed: true,
          props: { fillColor: 'transparent', strokeColor: blend(ink, bg, 0.82), strokeWidth: lw },
          a: dim,
          at: (t) => V(t, track0),
        });
        let a0 = -90;
        data.forEach((v, i) => {
          const s = (v / tot) * 360,
            p: P[] = Array.from({ length: 60 }, (_, j) => {
              const g = ((a0 + ((s - (n > 1 ? 4 : 0)) * j) / 59) * Math.PI) / 180;
              return [X + r * Math.cos(g), cy + r * Math.sin(g)];
            }),
            mid = ((a0 + s / 2) * Math.PI) / 180,
            a = t0 + i * rate;
          shapes.push({
            name: `${name}-arc-${i}`,
            closed: false,
            props: {
              ...flat(
                i === best
                  ? hot
                  : [calm, blend(calm, bg, 0.45), blend(ink, bg, 0.45), blend(hot, bg, 0.5)][
                      (i > best ? i - 1 : i) % 4
                    ]!,
                'line',
                lw,
              ),
              strokeCap: 'butt',
            },
            a: (t) => dim(t) * (t >= a ? 1 : 0),
            trim: (t) => gr(t, a),
            at: (t) => V(t, p),
          });
          if (labels[i])
            label(
              `${name}-l${i}`,
              n > 1 ? `${labels[i]} ${fmt(v)}` : labels[i]!,
              X +
                (n > 1
                  ? (r + lw / 2 + fs * 0.7) * Math.cos(mid) +
                    (Math.cos(mid) * (labels[i]!.length + 1 + fmt(v).length) * fs * look.body) / 2
                  : 0),
              cy + (n > 1 ? (r + lw / 2 + fs * 1.1) * Math.sin(mid) : fs * 2.2),
              fs,
              a + 0.3,
            );
          a0 += s;
        });
        label(`${name}-mid`, n === 1 ? fmt(data[0]!) : fmt(data[Math.max(0, best)]!), X, cy, S * 0.11, t0 + 0.3);
      } else {
        const pad = fs * 2.1,
          bot = y1 - (labels.length ? pad : 0),
          top = y0 + pad,
          step = w / Math.max(n, 1),
          px = (i: number): number => x0 + step * (i + 0.5),
          py = (v: number): number => mix(bot, top, Math.max(0, v) / peak);
        if (!/row|horizontal/.test(kind))
          labels.forEach((l, i) => {
            if (data[i] !== undefined) centreOf.set(l, () => [px(i), py(data[i]!) - fs * 2.6]);
          });
        if (!/row|horizontal/.test(kind))
          for (let i = 0; i <= 3; i++) {
            const y = mix(bot, top, i / 3);
            shapes.push({
              name: `${name}-grid-${i}`,
              closed: false,
              props: {
                fillColor: 'transparent',
                strokeColor: blend(ink, bg, i ? 0.82 : 0.45),
                strokeWidth: (i ? 1.5 : 3) * u,
              },
              a: dim,
              trim: (t) => gr(t, 0, 0.5),
              at: (t) =>
                V(t, [
                  [x0, y],
                  [x0 + w, y],
                ]),
            });
          }
        if (/line|area|trend|curve/.test(kind)) {
          const p: P[] = data.map((v, i) => [px(i), py(v)]),
            d = Math.min(end * 0.55, 0.35 * n + 0.6),
            fine = resample(p, false, 80);
          const cum = p.map((q) => clamp((q[0] - p[0]![0]) / (p[n - 1]![0] - p[0]![0] || 1)));
          if (/area/.test(kind)) {
            const ar: P[] = [[p[0]![0], bot], ...p, [p[n - 1]![0], bot]];
            shapes.push({
              name: `${name}-area`,
              closed: true,
              props: { fillColor: `linear(180deg,${alpha(calm, 0.4)},${alpha(calm, 0.02)})` },
              a: (t) => dim(t) * gr(t, t0 + d * 0.7, 0.6),
              at: (t) => V(t, ar),
            });
          }
          shapes.push({
            name: `${name}-line`,
            closed: false,
            props: flat(calm, 'line', 7 * u),
            a: (t) => dim(t) * (t >= t0 ? 1 : 0),
            trim: (t) => clamp((t - t0) / d),
            at: (t) => V(t, fine),
          });
          p.forEach((q, i) => {
            const a = t0 + d * cum[i]!,
              hi = i === best,
              dot = ellipse(q[0], q[1], (hi ? 13 : 8) * u, undefined, 24);
            shapes.push({
              name: `${name}-dot-${i}`,
              closed: true,
              props: { ...flat(hi ? hot : calm), fillColor: hi ? hot : calm },
              a: (t) => dim(t) * (t >= a ? 1 : 0),
              at: (t) => {
                const k = Math.max(0.01, easing('back', 'back')(clamp((t - a) / 0.35)));
                return V(
                  t,
                  dot.map((z) => [q[0] + (z[0] - q[0]) * k, q[1] + (z[1] - q[1]) * k]),
                );
              },
            });
            if (hi || n <= 5)
              label(
                `${name}-v${i}`,
                fmt(data[i]!),
                q[0],
                q[1] - fs * 1.15,
                hi ? fs * 1.25 : fs,
                a + 0.1,
                hi ? readable(hot, bg, 4.6) : ink,
              );
            if (labels[i]) label(`${name}-l${i}`, labels[i]!, q[0], bot + fs * 1.1, fs * 0.9, 0.1);
          });
        } else if (/row|horizontal/.test(kind)) {
          const sh = h / Math.max(n, 1),
            lw = Math.max(0, ...labels.map((l) => l.length)) * fs * look.body * 1.1 + fs;
          data.forEach((v, i) => {
            const y = y0 + sh * (i + 0.5),
              a = t0 + i * rate,
              L = ((w - lw - fs * 4) * Math.max(0, v)) / peak,
              hi = i === best;
            shapes.push({
              name: `${name}-bar-${i}`,
              closed: true,
              props: flat(hi ? hot : calm),
              a: (t) => dim(t) * (t >= a ? 1 : 0),
              at: (t) => {
                const k = Math.max(0.004, gr(t, a));
                return V(
                  t,
                  box(x0 + lw, y - sh * 0.31, L, sh * 0.62, 6 * u).map((p) => [x0 + lw + (p[0] - x0 - lw) * k, p[1]]),
                );
              },
            });
            if (labels[i]) label(`${name}-l${i}`, labels[i]!, x0 + (lw - fs) / 2, y, fs, 0.1);
            label(
              `${name}-v${i}`,
              fmt(v),
              x0 + lw + L + fs * 1.6,
              y,
              fs * 1.1,
              a + 0.4,
              hi ? readable(hot, bg, 4.6) : ink,
            );
          });
        } else
          data.forEach((v, i) => {
            const a = t0 + i * rate,
              hi = i === best,
              y = py(v),
              b = box(px(i) - step * 0.33, y, step * 0.66, Math.max(1, bot - y), 7 * u);
            shapes.push({
              name: `${name}-bar-${i}`,
              closed: true,
              props: flat(hi ? hot : calm),
              a: (t) => dim(t) * (t >= a ? 1 : 0),
              at: (t) => {
                const k = Math.max(0.004, easing('back', 'back')(clamp((t - a) / 0.7)));
                return V(
                  t,
                  b.map((p) => [p[0], bot + (p[1] - bot) * k]),
                );
              },
            });
            label(
              `${name}-v${i}`,
              fmt(v),
              px(i),
              y - fs * 0.95,
              hi ? fs * 1.2 : fs,
              a + 0.4,
              hi ? readable(hot, bg, 4.6) : ink,
            );
            if (labels[i]) label(`${name}-l${i}`, labels[i]!, px(i), bot + fs * 1.1, fs * 0.9, 0.1);
          });
      }
      res = { shapes, m: outer, a: dim, box: { x: x0, y: y0, w, h }, depth: -1 };
      centreOf.set(name, () => [X, cy]);
    } else if (th.picture !== undefined) {
      const file = String(th.picture),
        known = pictureSizes.get(file),
        ratio = known ? known[0] / known[1] : 16 / 9,
        whole_ = th.at === undefined && th.h === undefined && th.w === undefined && !parent;
      if (!known) notes.push(`${name}: the size of ${file.slice(0, 80)} is not known, so it was placed as 16:9`);
      const tall = whole_
          ? Math.max(H, W / ratio)
          : th.h !== undefined
            ? share(num(th.h, 0.6), box_ ? box_.h : H)
            : share(num(th.w, 0.6), box_ ? box_.w : W) / ratio,
        wide = tall * ratio,
        cx = whole_ ? W / 2 : X,
        cy = whole_ ? H / 2 : pos[1] === undefined ? (box_ ? Y - tall / 2 : H / 2) : Y,
        lean = th.turn ? about([cx, cy], turn(num(th.turn, 0))) : ID,
        b = box(cx - wide / 2, cy - tall / 2, wide, tall).map((p) => at(lean, p));
      f = {
        base: [cx, cy + tall / 2],
        centre: [cx, cy],
        top: [cx, cy - tall / 2],
        h: tall,
        w: wide,
        W,
        H,
        end,
        point: () => null,
        spot,
      };
      res = {
        shapes: [
          {
            name,
            closed: true,
            props: whole_ || !look.shadow ? {} : { shadowColor: 'rgba(8,10,18,0.35)', shadowBlur: 24 * u },
            picture: file,
            a: dim,
            at: (t) => {
              const m = view(t, outer(t));
              return b.map((q) => at(m, q));
            },
          },
        ],
        m: outer,
        a: dim,
        box: { x: cx - wide / 2, y: cy - tall / 2, w: wide, h: tall },
        depth,
      };
      flatThing = true;
      centreOf.set(name, (t) => at(outer(t), [cx, cy]));
    } else {
      const list = shapeLines(th.draw);
      if (!list.length) {
        wrong.push(`${name}: give draw, picture, person, text, count or chart`);
      }
      const before = wrong.length,
        rough = marks(list, name, 1),
        b0 = bounds(rough.flatMap((m) => m.pts)),
        px = th.at === undefined && th.h === undefined && th.w === undefined && !holder && !parent,
        tall =
          th.h !== undefined
            ? share(num(th.h, 0.3), H)
            : th.w !== undefined
              ? (share(num(th.w, 0.3), box_ ? box_.w : W) * b0.h) / (b0.w || 1)
              : holder
                ? 0.22 * holder.box.h
                : 0.35 * H,
        k = px ? 1 : clamp(tall / (b0.h || 1), 0.0001, 1e4);
      wrong.length = before;
      const ms = marks(list, name, k),
        bb = bounds(
          ms.length
            ? ms.flatMap((m) => m.pts)
            : [
                [0, 0],
                [1, 1],
              ],
        );
      const grip = Array.isArray(th.grip)
          ? ([num(th.grip[0], bb.c[0]), num(th.grip[1], bb.c[1])] as P)
          : ([bb.c[0], th.tool ? bb.y + bb.h * 0.85 : bb.c[1]] as P),
        mid = !grounded && !holder && !parent && pos[1] !== undefined,
        place0: M = px
          ? ID
          : holder
            ? mul(size(k), move(-grip[0], -grip[1]))
            : mul(
                mul(move(X, Y), size(num(th.face, 1) < 0 ? -k : k, k)),
                move(-bb.c[0], mid || (parent && pos[1] !== undefined) ? -bb.c[1] : -(bb.y + bb.h)),
              ),
        lean = th.turn ? about(at(place0, bb.c), turn(num(th.turn, 0))) : ID,
        rest = mul(lean, place0),
        rp = (p: P): P => at(rest, p),
        RB = bounds(
          [
            [bb.x, bb.y],
            [bb.x + bb.w, bb.y],
            [bb.x + bb.w, bb.y + bb.h],
            [bb.x, bb.y + bb.h],
          ].map((p) => rp(p as P)),
        );
      const word = (v: unknown, b: ReturnType<typeof bounds>): P | null => {
        if (Array.isArray(v)) return rp([num(v[0], 0), num(v[1], 0)]);
        if (typeof v !== 'string') return null;
        return [
          /left/.test(v) ? b.x : /right/.test(v) ? b.x + b.w : b.c[0],
          /top/.test(v) ? b.y : /bottom|base/.test(v) ? b.y + b.h : b.c[1],
        ];
      };
      const from_ = holder && th.from !== undefined ? num(th.from, 0) : -1,
        layAt =
          holder && from_ > 0 && th.at !== undefined
            ? mul(move(X, Y), move(-(RB.x + RB.w / 2), pos[1] === undefined ? -(RB.y + RB.h) : -(RB.y + RB.h / 2)))
            : ID,
        until = holder ? num(th.until, end + 1) : 0,
        handAt = (t: number): M => {
          if (t < from_ && th.at !== undefined) return layAt;
          const { j, m } = holder!.joints!(Math.min(t, until)),
            h = at(m, j.hand),
            s = m[0] < 0 ? -1 : 1,
            ang = th.tool ? j.aim + 90 + j.wrist + num(th.angle, 0) : num(th.angle, 0);
          const v = from_ > 0 && th.at !== undefined ? clamp((t - from_) / 0.2) : 1;
          return mul(move(mix(layAt[4], h[0], v), mix(layAt[5], h[1], v)), mul(size(s, 1), turn(ang * v)));
        },
        freed = holder ? handAt(until) : ID,
        fb = holder
          ? bounds(
              [
                [RB.x, RB.y],
                [RB.x + RB.w, RB.y + RB.h],
              ].map((p) => at(freed, p as P)),
            )
          : RB;
      f = {
        base: [fb.c[0], fb.y + fb.h],
        centre: fb.c,
        top: [fb.c[0], fb.y],
        h: fb.h,
        w: fb.w,
        W,
        H,
        end,
        point: (v) => {
          const p = word(v, RB);
          return p && holder ? at(freed, p) : p;
        },
        spot,
      };
      if (mid && whole.some((s) => s.verb === 'go'))
        f.spot = (v) => {
          const p = spot(v);
          return p && (typeof v === 'string' || (Array.isArray(v) && v.length > 1)) ? [p[0], p[1] + fb.h / 2] : p;
        };
      const body_ = (t: number): M => (holder ? (t < until ? handAt(t) : mul(state(t).m, freed)) : outer(t)),
        names = [...new Set(ms.map((m) => m.part))],
        byPart = new Map<string, Step[]>();
      for (const s of st)
        if (s.part) {
          if (!names.some((n) => n === s.part || n.startsWith(`${s.part}.`))) {
            wrong.push(`${name}: no part is called "${s.part}"; name a shape with {part:"${s.part}"}`);
            continue;
          }
          (byPart.get(s.part) ?? byPart.set(s.part, []).get(s.part)!).push(s);
        }
      const frames = new Map<string, Frame>();
      for (const p of byPart.keys()) {
        const b = bounds(
          ms
            .filter((m) => m.part === p || m.part.startsWith(`${p}.`))
            .flatMap((m) => m.pts)
            .map(rp),
        );
        frames.set(p, {
          ...f,
          base: [b.c[0], b.y + b.h],
          centre: b.c,
          top: [b.c[0], b.y],
          h: b.h,
          w: b.w,
          point: (v) => (typeof v === 'string' ? word(v, b) : word(v, RB)),
          spot: (v) => {
            const a = Array.isArray(v) ? rp([num(v[0], 0), num(v[1], 0)]) : null;
            return a ? [a[0], a[1] + b.h / 2] : null;
          },
        });
      }
      const pst = new Map<string, State>(),
        partAt = (p: string, t: number): State => {
          const key = `${p}|${t}`;
          let s = pst.get(key);
          if (!s) {
            s = stateAt(byPart.get(p)!, frames.get(p)!, t);
            pst.set(key, s);
          }
          return s;
        },
        broke = whole.find((s) => s.verb === 'break'),
        R = random(seed + name),
        morphs = st.filter((s) => s.verb === 'morph'),
        tints = st.filter((s) => s.verb === 'colour');
      const areaOf = (m: Mark): number => {
          const b = bounds(m.pts);
          return b.w * b.h;
        },
        largest = [...ms].sort((a, b) => areaOf(b) - areaOf(a))[0],
        mainColour = largest?.colour,
        gone_ = morphs.filter((s) => !s.part);
      ms.forEach((m, i) => {
        let pts = m.pts.map(rp);
        const over = [...byPart.keys()]
            .filter((p) => m.part === p || m.part.startsWith(`${p}.`))
            .sort((a, b) => a.length - b.length),
          turns = morphs
            .filter((s) => (!s.part && m === largest) || over.includes(s.part ?? ''))
            .map((s) => {
              let q: P[] = pts;
              try {
                const v = marks(shapeLines(String(s.o.into ?? s.o.to)), name, k)[0];
                if (v) q = v.pts.map(rp);
              } catch {
                /* the reason is in wrong */
              }
              return { s, q: resample(q, m.closed, 72) };
            }),
          first = turns.length ? resample(pts, m.closed, 72) : pts;
        if (turns.length) pts = first;
        const c = bounds(pts).c,
          fly: P = [(c[0] - fb.c[0]) / (fb.w || 1) + (R() - 0.5) * 0.5, (c[1] - fb.c[1]) / (fb.h || 1) - 0.5 * R()],
          tw = (R() - 0.5) * 500,
          shape = (t: number): P[] => {
            let p = first;
            for (const { s, q } of turns) {
              const v = easing(s.o.ease, 'smooth')(clamp((t - s.t) / (s.d || 1)));
              if (v > 0) p = p.map((z, j) => [mix(z[0], q[j]![0], v), mix(z[1], q[j]![1], v)]);
            }
            return p;
          };
        const full = (t: number): M => {
            let g = body_(t);
            if (broke && t > broke.t) {
              const q = t - broke.t,
                sp = f.h * 1.5 + 60 * u;
              g = mul(mul(move(fly[0] * sp * q, fly[1] * sp * q + 1.1 * H * q * q), g), about(c, turn(tw * q)));
            }
            for (const p of over) g = mul(g, partAt(p, t).m);
            return view(t, g);
          },
          a = (t: number): number =>
            (holder ? state(t).a * holder.a(t) : dim(t)) *
            over.reduce((v, p) => v * partAt(p, t).a, 1) *
            (m === largest ? 1 : gone_.reduce((v, s) => v * (1 - clamp((t - s.t) / 0.25)), 1)),
          wholeDraw = whole.some((s) => s.verb === 'draw'),
          drawn = m.w > 0 && (wholeDraw || over.some((p) => byPart.get(p)!.some((s) => s.verb === 'draw'))),
          trim = (t: number): number => Math.min(state(t).trim, ...over.map((p) => partAt(p, t).trim)),
          nm = `${name}-${m.part}${i}`,
          op_ = m.o.a ?? m.o.opacity;
        if (m.label) {
          const l = m.label,
            px_ = l.size * k,
            s = textShape(nm, l.content, px_, String(m.o.font ?? look.text), look.body, m.colour, m.o.font ? {} : {}),
            o = rp([l.x, l.y]),
            b = box(o[0] - s.w / 2, o[1] - s.h / 2, s.w, s.h);
          shapes.push({
            ...s,
            a,
            at: (t) => {
              const v = full(t);
              return b.map((q) => at(v, q));
            },
          });
          return;
        }
        const props = coat(look, pal, m.colour, u, m.w > 0 && !m.closed ? 'line' : 'thing', m.w * k);
        if (m.w > 0 && m.closed) Object.assign(props, coat(look, pal, m.colour, u, 'line', m.w * k));
        if (m.o.plain)
          for (const q of ['strokeColor', 'strokeWidth', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY'])
            if (!(m.w > 0)) delete props[q];
        // In a scene of glowing outlines, a shape asked to glow is lit all through.
        if (m.o.glow && look.fill === 'glow' && m.closed && !(m.w > 0)) props.fillColor = m.colour;
        if (m.o.glow)
          Object.assign(props, { shadowColor: m.colour, shadowBlur: 26 * u, shadowOffsetX: 0, shadowOffsetY: 0 });
        if (Math.hypot(bounds(pts).w, bounds(pts).h) < 26 * u && !(m.w > 0)) {
          for (const q of ['shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY'])
            if (look.fill !== 'glow') delete props[q];
          if (typeof props.strokeWidth === 'number') props.strokeWidth *= 0.5;
        }
        if (op_ !== undefined) props.opacity = num(op_, 1);
        const s0: Shape = {
          name: nm,
          closed: m.closed,
          props,
          a: drawn || !(wholeDraw && m.w <= 0) ? a : (t) => a(t) * clamp((trim(t) - 0.35) / 0.5),
          ...(drawn ? { trim } : {}),
          at: (t) => {
            const v = full(t);
            return shape(t).map((q) => at(v, q));
          },
        };
        shapes.push(s0);
        for (const [z, s] of tints.entries())
          if (s.part ? over.includes(s.part) : m.colour === mainColour)
            shapes.push({
              ...s0,
              name: `${nm}-tint${z}`,
              props: { ...coat(look, pal, pal.get(s.o.to, pal.accent), u, m.w > 0 ? 'line' : 'thing', m.w * k) },
              a: (t) => s0.a!(t) * clamp((t - s.t) / (s.d || 0.01)),
            });
      });
      if (px) flatThing = true;
      res = {
        shapes,
        m: body_,
        a: holder ? (t) => state(t).a * holder.a(t) : dim,
        box: RB,
        depth: holder ? holder.depth : depth,
      };
      centreOf.set(name, (t) => at(body_(t), holder ? RB.c : RB.c));
      if (
        before === wrong.length &&
        !holder &&
        !parent &&
        !px &&
        !whole.some((s) => ['go', 'slide', 'leave', 'drop', 'rise', 'fall'].includes(s.verb)) &&
        depth >= 1 &&
        RB.w < 0.95 * W &&
        RB.h < 0.95 * H &&
        (RB.x < -0.04 * W || RB.x + RB.w > 1.04 * W || RB.y < -0.04 * H || RB.y + RB.h > 1.05 * H)
      )
        notes.push(
          `${name} runs past the edge of the frame (x ${Math.round(RB.x)} to ${Math.round(RB.x + RB.w)}, y ${Math.round(RB.y)} to ${Math.round(RB.y + RB.h)} of ${W}x${H})`,
        );
    }
    // What a thing gives off: pieces that leave from a point of it.
    for (const [z, s] of st.entries())
      if (['burst', 'steam', 'sparks', 'drip'].includes(s.verb)) {
        const n = clamp(Math.round(num(s.o.n, s.verb === 'burst' ? 16 : 10)), 1, 60),
          R = random(`${seed}${name}${z}`),
          col = pal.get(
            s.o.colour ?? s.o.color ?? s.o.c,
            s.verb === 'steam' ? pal.light : s.verb === 'drip' ? pal.second : pal.accent,
          ),
          stop = s.d > 0 ? s.t + s.d : end,
          from =
            f.point(s.o.from ?? s.o.about ?? s.o.at) ??
            (s.verb === 'steam' ? f.top : s.verb === 'drip' ? f.base : f.centre),
          sz = num(s.o.size, 1) * u;
        for (let i = 0; i < n; i++) {
          const g = s.verb === 'burst' ? (2 * Math.PI * (i + 0.7 * R())) / n : 0,
            life =
              s.verb === 'burst' ? s.d * (0.7 + 0.5 * R()) : s.verb === 'steam' ? 1.9 : s.verb === 'drip' ? 0.8 : 0.55,
            t0 = s.verb === 'burst' ? s.t : s.t + (life * i) / n,
            r = (s.verb === 'steam' ? 22 : s.verb === 'burst' ? 5 + 9 * R() : 4 + 3 * R()) * sz,
            sp = (170 + 260 * R()) * sz,
            k1 = R() - 0.5,
            k2 = R(),
            p0 =
              s.verb === 'steam'
                ? ellipse(0, 0, r, r * 0.86, 18)
                : s.verb === 'burst' && i % 2
                  ? box(-r, -r * 0.5, r * 2, r)
                  : ellipse(0, 0, r, r, 12);
          shapes.push({
            name: `${name}-${s.verb}${z}-${i}`,
            closed: true,
            props: { fillColor: i % 3 === 1 && s.verb === 'burst' ? tone(col, 0.1) : col },
            a: (t) => {
              if (t < t0 || t0 >= stop || t < clock.from - 1e-6 || (close < end && t >= close - 1e-6)) return 0;
              if (clock.hidden?.some(([a, b]) => t >= a - 1e-6 && t < b - 1e-6)) return 0;
              const q = s.verb === 'burst' ? (t - t0) / life : ((t - t0) % life) / life;
              if (q > 1 || (s.d > 0 && s.verb !== 'burst' && t - ((t - t0) % life) > stop)) return 0;
              return s.verb === 'steam' ? 0.42 * Math.sin(Math.PI * q) : clamp((1 - q) * 2.5);
            },
            at: (t) => {
              const q = t < t0 ? 0 : s.verb === 'burst' ? Math.min(life, t - t0) : (t - t0) % life,
                o = at(
                  res.m(s.verb === 'burst' ? s.t : t < t0 ? t0 : t - q),
                  holder && s.verb !== 'burst' ? [0, 0] : from,
                ),
                v = q / life;
              let x = 0,
                y = 0,
                k = 1;
              if (s.verb === 'burst') {
                const e = 1 - (1 - v) ** 2;
                x = Math.cos(g) * sp * e * 0.75;
                y = Math.sin(g) * sp * e * 0.75 + 190 * u * v * v;
                k = 1 - 0.6 * v;
              } else if (s.verb === 'steam') {
                x = k1 * 50 * sz + Math.sin(q * 3 + k2 * 6) * 13 * sz;
                y = -150 * sz * v;
                k = 0.5 + 1.1 * v;
              } else if (s.verb === 'drip') {
                x = k1 * f.w * 0.3;
                y = 420 * u * v * v;
              } else {
                x = k1 * 260 * sz * v;
                y = (-160 * k2 - 40) * sz * v + 260 * sz * v * v;
                k = 1 - 0.7 * v;
              }
              const m = mul(
                view(t, move(o[0] + x, o[1] + y)),
                mul(turn(s.verb === 'burst' ? v * 260 * k1 : 0), size(Math.max(0.02, k))),
              );
              return p0.map((q_) => at(m, q_));
            },
          });
        }
      }
    // What stands on the ground touches it.
    if (
      !flatThing &&
      (grounded || (th.person !== undefined && pos[1] === undefined)) &&
      th.shadow !== false &&
      !['line', 'glow'].includes(look.fill) &&
      th.text === undefined
    ) {
      const w = th.person !== undefined ? f.h * 0.17 : Math.min(f.w * 0.56, W * 0.4),
        p = ellipse(0, 0, w, Math.max(5 * u, w * 0.13), 32),
        dark = `radial(ellipse closest-side at 50% 50%,rgba(20,14,30,0.36),rgba(20,14,30,0.2) 55%,rgba(20,14,30,0))`,
        foot = (t: number): P =>
          res.joints
            ? at(res.m(t), [(res.joints(t).j.foot[0] + res.joints(t).j.foot2[0]) / 2, 0])
            : at(res.m(t), f.base);
      shapes.unshift({
        name: `${name}-contact`,
        closed: true,
        props: { fillColor: dark },
        a: (t) =>
          dim(t) *
          clamp(
            1 -
              (Y -
                foot(t)[1] -
                (res.joints ? Math.min(-res.joints(t).j.foot[1], -res.joints(t).j.foot2[1]) * -f.h - 0.04 * f.h : 0)) /
                (0.45 * H),
          ),
        at: (t) => {
          const m = view(t, move(foot(t)[0], Y + 2 * u));
          return p.map((q) => at(m, q));
        },
      });
      if (res.slot !== undefined) res.slot++;
    }
    built.set(name, res);
    making.delete(name);
    return res;
  };
  for (let i = 0; i < order.length; i++) make(order[i]!);
  if (pal.bad.size)
    notes.push(
      `colour ${[...pal.bad].map((c) => `"${c}"`).join(', ')} not known, so the nearest of the scene's own was used; it takes a hex, a common colour name, or main second accent light ink ground sky skin wood metal, with + lighter or - darker`,
    );
  if (wrong.length) throw new SceneError(`${tag}: ${[...new Set(wrong)].slice(0, 12).join('. ')}.`);
  const flush = (n: string): void => {
    const b = built.get(n)!,
      mine = order.filter((k) => spec.get(k)!.held === n);
    b.shapes.forEach((s, i) => {
      if (mine.length && i === b.slot) mine.forEach(flush);
      emit(s);
    });
    if (mine.length && (b.slot ?? 0) >= b.shapes.length) mine.forEach(flush);
  };
  const isText = (n: string): boolean =>
      spec.get(n)!.text !== undefined || spec.get(n)!.chart !== undefined || spec.get(n)!.count !== undefined,
    plain = order.filter((n) => typeof spec.get(n)!.held !== 'string');
  plain.filter((n) => !isText(n) || spec.get(n)!.on || spec.get(n)!.behind).forEach(flush);
  sites.forEach(([t0, p], i) => {
    const t1 = sites[i + 1]?.[0] ?? Infinity;
    if (p.front.length)
      layers(p, p.front, sites.length > 1 ? (t) => (t >= t0 - 1e-6 && t < t1 - 1e-6 ? 1 : 0) : undefined);
  });
  plain.filter((n) => isText(n) && !spec.get(n)!.on && !spec.get(n)!.behind).forEach(flush);
  const g = num(op.grain, look.grain);
  if (look.filter) ops.push({ type: 'add_filter', ...look.filter });
  if (g > 0) ops.push({ type: 'add_filter', filterType: 'noise', params: { intensity: clamp(g, 0, 100), refresh: 0 } });
  if (op.vignette !== false && scenic && !backs.size)
    ops.push({
      type: 'add_filter',
      filterType: 'vignette',
      params: { intensity: pal.dark ? 0.35 : 0.18, radius: 0.8 },
    });
  return {
    ops: ops.map((o) => {
      const p = o.properties as Rec | undefined;
      if (p) for (const k of Object.keys(p)) if (p[k] === undefined) delete p[k];
      return o;
    }),
    notes,
  };
}

/** Every scene op of a list as the ops it stands for; the rest pass through. */
export function expandScenes(list: readonly Rec[], fps?: number): SceneResult & { first?: Rec } {
  const ops: Rec[] = [],
    notes: string[] = [];
  let first: Rec | undefined;
  list.forEach((given, i) => {
    if (given?.type !== 'scene') {
      ops.push(given);
      return;
    }
    let op = given;
    if (given.change !== undefined) {
      const c = applyChange(given);
      if (!c.scene) throw new SceneError(`scene (op ${i}): ${c.why}.`);
      op = c.scene;
    }
    remember(op);
    first ??= op;
    const r = buildScene(fps !== undefined && op.fps === undefined ? { ...op, fps } : op, i);
    ops.push(...r.ops);
    notes.push(...r.notes);
  });
  return { ops, notes, ...(first ? { first } : {}) };
}
/** The length and frame rate the first scene in a batch asks for, for an export that names neither. */
export function sceneTiming(ops: unknown): { fps?: number; duration?: number } {
  const op = Array.isArray(ops) ? ops.find((o): o is Rec => isRec(o) && o.type === 'scene') : undefined;
  if (!op) return {};
  return { duration: secondsOf(op), ...(typeof op.fps === 'number' ? { fps: op.fps } : {}) };
}

/** The batch call with its scenes written out. Its length and frame rate are the scene's when the export names none. */
export function expandSceneArgs(args: Rec): { args: Rec; notes?: string[] } {
  const list = args?.operations;
  if (!Array.isArray(list) || !list.some((o) => isRec(o) && o.type === 'scene')) return { args };
  const ex = isRec(args.export) ? args.export : null,
    r = expandScenes(list as Rec[], ex && typeof ex.fps === 'number' ? ex.fps : undefined);
  const first = r.first ?? {};
  return {
    args: {
      ...args,
      ...(args.clearCanvas === undefined || list.some((o) => isRec(o) && o.change !== undefined)
        ? { clearCanvas: true }
        : {}),
      operations: r.ops,
      ...(ex
        ? {
            export: {
              ...ex,
              ...(ex.fps === undefined && first.fps !== undefined ? { fps: first.fps } : {}),
              ...(ex.duration === undefined ? { duration: secondsOf(first) } : {}),
            },
          }
        : {}),
    },
    notes: r.notes,
  };
}
