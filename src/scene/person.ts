/** A person seen from the side: named poses and a walk, with knees and elbows solved. Lengths are in heights of the person. */
import {
  at,
  clamp,
  smooth,
  dist,
  ellipse,
  limb,
  mix,
  blob,
  tone,
  turn,
  mul,
  move,
  blend,
  type M,
  type P,
} from './geometry.js';

export interface Pose {
  hip: number;
  dx: number;
  lean: number;
  tilt: number;
  hand: P;
  hand2: P;
  foot: P;
  foot2: P;
  heel: number;
  wrist: number;
}
const STAND: Pose = {
  hip: 0.47,
  dx: 0,
  lean: 0,
  tilt: 0,
  hand: [0.05, -0.36],
  hand2: [-0.04, -0.36],
  foot: [0.05, 0],
  foot2: [-0.05, 0],
  heel: 0,
  wrist: -35,
};
/** Hands from the shoulder, feet from the spot stood on: forward, up. */
export const POSES: Record<string, Partial<Pose>> = {
  stand: {},
  ready: { hip: 0.44, lean: 10, hand: [0.24, -0.16], hand2: [0.28, -0.12], foot: [0.12, 0], foot2: [-0.12, 0] },
  lift: {
    hip: 0.475,
    lean: -8,
    tilt: -8,
    hand: [-0.03, 0.33],
    hand2: [0.02, 0.33],
    foot: [0.08, 0],
    foot2: [-0.1, 0],
    heel: 16,
  },
  strike: {
    wrist: 8,
    hip: 0.4,
    lean: 34,
    hand: [0.27, -0.19],
    hand2: [0.3, -0.17],
    foot: [0.15, 0],
    foot2: [-0.15, 0],
  },
  reach: { hip: 0.46, lean: 12, hand: [0.36, 0.04], hand2: [0.1, -0.3], foot: [0.1, 0], foot2: [-0.1, 0] },
  reachup: { hip: 0.475, tilt: -14, hand: [0.12, 0.35], hand2: [-0.03, -0.35], heel: 14 },
  work: {
    wrist: 95,
    hip: 0.46,
    lean: 9,
    tilt: 12,
    hand: [0.28, -0.13],
    hand2: [0.24, -0.17],
    foot: [0.06, 0],
    foot2: [-0.08, 0],
  },
  work2: {
    wrist: 80,
    hip: 0.455,
    lean: 12,
    tilt: 14,
    hand: [0.33, -0.08],
    hand2: [0.2, -0.2],
    foot: [0.06, 0],
    foot2: [-0.08, 0],
  },
  wipe: { lean: -2, hand: [0.13, 0.13], hand2: [-0.1, -0.3] },
  wave: { hand: [0.2, 0.28], hand2: [-0.03, -0.36], lean: -3 },
  wave2: { hand: [0.3, 0.2], hand2: [-0.03, -0.36], lean: -3 },
  point: { wrist: 0, hand: [0.37, 0.02], hand2: [-0.05, -0.35], lean: 4 },
  cheer: { hip: 0.475, lean: -5, tilt: -10, hand: [0.18, 0.32], hand2: [-0.14, 0.33] },
  think: { lean: 4, tilt: 10, hand: [0.13, 0], hand2: [0.12, -0.22] },
  crouch: { hip: 0.24, lean: 28, hand: [0.24, -0.2], hand2: [0.28, -0.22], foot: [0.1, 0], foot2: [-0.08, 0], heel: 8 },
  kneel: { hip: 0.27, lean: 6, hand: [0.24, -0.16], hand2: [0.26, -0.2], foot: [0.16, 0], foot2: [-0.22, 0] },
  sit: { hip: 0.27, lean: 2, hand: [0.24, -0.2], hand2: [0.26, -0.18], foot: [0.27, 0], foot2: [0.22, 0] },
  bow: { hip: 0.46, lean: 58, tilt: 16, hand: [0.1, -0.34], hand2: [0.06, -0.34] },
  windup: { hip: 0.44, lean: -16, hand: [-0.27, 0.18], hand2: [0.26, 0.05], foot: [0.16, 0.03], foot2: [-0.1, 0] },
  throw: {
    wrist: 10,
    hip: 0.43,
    lean: 24,
    hand: [0.36, 0.05],
    hand2: [-0.14, -0.26],
    foot: [0.2, 0],
    foot2: [-0.18, 0],
    heel: 10,
  },
  pull: { hip: 0.42, lean: -20, hand: [0.24, -0.06], hand2: [0.3, -0.04], foot: [0.2, 0], foot2: [-0.06, 0] },
  push: {
    wrist: 40,
    hip: 0.42,
    lean: 26,
    hand: [0.35, -0.02],
    hand2: [0.34, -0.07],
    foot: [0.02, 0],
    foot2: [-0.27, 0],
  },
  carry: { lean: -4, hand: [0.22, -0.14], hand2: [0.24, -0.17] },
  jump: { hip: 0.62, lean: 4, hand: [0.2, 0.28], hand2: [-0.18, 0.24], foot: [0.12, 0.22], foot2: [-0.14, 0.2] },
  tuck: {
    hip: 0.6,
    lean: 45,
    tilt: 25,
    hand: [0.16, -0.26],
    hand2: [0.14, -0.28],
    foot: [0.12, 0.42],
    foot2: [0.08, 0.4],
  },
  hang: { hip: 0.5, hand: [0.03, 0.37], hand2: [-0.02, 0.37], foot: [0.0, 0.05], foot2: [-0.04, 0.06] },
  fly: {
    hip: 0.5,
    lean: 78,
    tilt: -40,
    hand: [0.1, 0.36],
    hand2: [0.06, 0.36],
    foot: [-0.44, 0.44],
    foot2: [-0.44, 0.5],
  },
  kick: { hip: 0.46, lean: -14, hand: [-0.22, -0.16], hand2: [0.24, -0.06], foot: [0.4, 0.2], foot2: [-0.03, 0] },
  read: { tilt: 16, hand: [0.2, -0.12], hand2: [0.22, -0.13] },
  sad: { hip: 0.455, lean: 9, tilt: 28, hand: [0.03, -0.36], hand2: [0, -0.36] },
  sleep: {
    hip: 0.27,
    lean: -14,
    tilt: 26,
    hand: [0.14, -0.28],
    hand2: [0.16, -0.26],
    foot: [0.3, 0],
    foot2: [0.26, 0],
  },
  drink: { tilt: -14, hand: [0.12, 0.06], hand2: [-0.03, -0.36] },
};
const ALIAS: Record<string, string> = {
  idle: 'stand',
  raise: 'lift',
  overhead: 'lift',
  chop: 'strike',
  hit: 'strike',
  swing: 'strike',
  hammer: 'strike',
  grab: 'reach',
  hold: 'carry',
  write: 'work',
  draw: 'work',
  type: 'work',
  stir: 'work',
  knead: 'work',
  paint: 'work',
  sew: 'work',
  look: 'think',
  celebrate: 'cheer',
  squat: 'crouch',
  lean: 'push',
  dive: 'fly',
  swim: 'fly',
  leap: 'jump',
  land: 'crouch',
  happy: 'cheer',
  proud: 'cheer',
  drag: 'pull',
  rest: 'sit',
  eat: 'drink',
  catch: 'reachup',
};
export const GAITS = ['walk', 'run'];
export function poseName(v: string): string | null {
  const k = v.toLowerCase().replace(/[^a-z0-9]/g, '');
  return POSES[k] ? k : (ALIAS[k] ?? null);
}

const ik = (a: P, b: P, l: number, k: number, side: number): [P, P] => {
  const d = dist(a, b) || 1e-6,
    q = clamp(d, Math.abs(l - k) + 0.002, l + k - 0.002),
    x = (b[0] - a[0]) / d,
    y = (b[1] - a[1]) / d,
    m = (l * l - k * k + q * q) / (2 * q),
    h = side * Math.sqrt(Math.max(0, l * l - m * m));
  return [
    [a[0] + x * m - y * h, a[1] + y * m + x * h],
    [a[0] + x * q, a[1] + y * q],
  ];
};
export interface Joints {
  hip: P;
  neck: P;
  head: P;
  r: number;
  shoulder: P;
  shoulder2: P;
  elbow: P;
  elbow2: P;
  hand: P;
  hand2: P;
  hj: P;
  hj2: P;
  knee: P;
  knee2: P;
  foot: P;
  foot2: P;
  heel: number;
  aim: number;
  wrist: number;
  behind: boolean;
  hm: M;
  bm: M;
}
const ARM = 0.19,
  LEG = 0.235,
  BODY = 0.3,
  R = 0.075;

/** Pose at t, in person space: feet at 0,0, x forward, y up is negative (as on the canvas). */
export function joints(q: Pose): Joints {
  const a = (q.lean * Math.PI) / 180,
    up: P = [Math.sin(a), -Math.cos(a)],
    fw: P = [Math.cos(a), Math.sin(a)],
    hip: P = [q.dx, -q.hip],
    on = (o: P, u: number, v: number): P => [o[0] + up[0] * u + fw[0] * v, o[1] + up[1] * u + fw[1] * v];
  const neck = on(hip, BODY, 0),
    g = a + (q.tilt * Math.PI) / 180,
    hu: P = [Math.sin(g), -Math.cos(g)],
    hf: P = [Math.cos(g), Math.sin(g)],
    head: P = [neck[0] + hu[0] * 1.35 * R, neck[1] + hu[1] * 1.35 * R];
  const s = on(hip, BODY * 0.9, 0.015),
    s2 = on(hip, BODY * 0.9, -0.015),
    hj = on(hip, 0, 0.025),
    hj2 = on(hip, 0, -0.025);
  const [elbow, hand] = ik(s, [s[0] + q.hand[0], s[1] - q.hand[1]], ARM, ARM, 1),
    [elbow2, hand2] = ik(s2, [s2[0] + q.hand2[0], s2[1] - q.hand2[1]], ARM, ARM, 1),
    lift = 0.035 + (q.heel / 100) * 0.12;
  const [knee, foot] = ik(hj, [q.foot[0], -q.foot[1] - lift], LEG, LEG, -1),
    [knee2, foot2] = ik(hj2, [q.foot2[0], -q.foot2[1] - lift], LEG, LEG, -1);
  const z: P = [hand[0] - head[0], hand[1] - head[1]],
    fx = z[0] * hf[0] + z[1] * hf[1],
    fy = Math.abs(z[0] * hu[0] + z[1] * hu[1]),
    e = on(head, 0.3 * R, 0);
  const near = (m: P, n: P): number => {
    const u = clamp(((e[0] - m[0]) * (n[0] - m[0]) + (e[1] - m[1]) * (n[1] - m[1])) / (dist(m, n) ** 2 || 1));
    return dist(e, [mix(m[0], n[0], u), mix(m[1], n[1], u)]);
  };
  return {
    hip,
    neck,
    head,
    r: R,
    shoulder: s,
    shoulder2: s2,
    elbow,
    elbow2,
    hand,
    hand2,
    hj,
    hj2,
    knee,
    knee2,
    foot,
    foot2,
    heel: q.heel,
    wrist: q.wrist,
    aim: (Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]) * 180) / Math.PI,
    behind:
      Math.min(near(s, elbow), near(elbow, hand)) < 0.95 * R + 0.03 && !(fy < 1.15 * R && fx > 0.8 * R && fx < 2.6 * R),
    hm: [hf[0], hf[1], hu[0], hu[1], head[0], head[1]],
    bm: [fw[0], fw[1], up[0], up[1], hip[0], hip[1]],
  };
}
/** keys: [time, pose, overrides, x]. Fast poses speed up into place. */
export interface Key {
  t: number;
  pose: string;
  x: number;
  over: Partial<Pose>;
  stride?: 'walk' | 'run';
}
const between = (p: Pose, q: Pose, u: number): Pose => {
  const v = (a: P, b: P): P => [mix(a[0], b[0], u), mix(a[1], b[1], u)];
  return {
    hip: mix(p.hip, q.hip, u),
    dx: mix(p.dx, q.dx, u),
    lean: mix(p.lean, q.lean, u),
    tilt: mix(p.tilt, q.tilt, u),
    hand: v(p.hand, q.hand),
    hand2: v(p.hand2, q.hand2),
    foot: v(p.foot, q.foot),
    foot2: v(p.foot2, q.foot2),
    heel: mix(p.heel, q.heel, u),
    wrist: mix(p.wrist, q.wrist, u),
  };
};
const FAST = new Set(['strike', 'throw', 'kick']);
/** pace: how fast the ground runs under someone going on the spot, in the units of x. */
export function track(keys: Key[], h: number, pace = 0): (t: number) => { q: Pose; x: number; flip: boolean } {
  const full = keys.map((k) => ({ ...STAND, ...(POSES[k.pose] ?? {}), ...k.over }));
  return (t) => {
    let i = keys.findIndex((k) => k.t > t);
    if (i < 0) i = keys.length;
    const a = Math.max(0, i - 1),
      b = Math.min(keys.length - 1, i),
      A = keys[a]!,
      B = keys[b]!;
    if (A.stride && a !== b) {
      const u = clamp((t - A.t) / (B.t - A.t || 1)),
        x = mix(A.x, B.x, u),
        run = A.stride === 'run',
        stride = run ? 0.3 : 0.2,
        gone = Math.abs(x - A.x) + pace * (t - A.t),
        f = gone > 0 || A.x !== B.x || pace ? (gone / h / (stride * 4)) * Math.PI * 2 : t * (run ? 11 : 6.5),
        s = Math.sin(f),
        c = Math.cos(f),
        k = run ? 0.13 : 0.07;
      const g: Pose = {
        ...STAND,
        hip: (run ? 0.445 : 0.462) + 0.012 * Math.cos(2 * f),
        lean: run ? 16 : 5,
        hand: run ? [0.16 * -s + 0.12, -0.16 + 0.08 * -s] : [-0.15 * s, -0.34],
        hand2: run ? [0.16 * s + 0.12, -0.16 + 0.08 * s] : [0.15 * s, -0.34],
        foot: [stride * s, k * Math.max(0, c)],
        foot2: [-stride * s, k * Math.max(0, -c)],
        ...A.over,
      };
      const q = a > 0 && !keys[a - 1]!.stride ? between(full[a - 1]!, g, smooth(A.t, A.t + 0.3, t)) : g;
      return { x, flip: B.x < A.x, q: B.stride ? q : between(q, full[b]!, smooth(B.t - 0.3, B.t, t)) };
    }
    const d = B.t - A.t,
      move_ = Math.min(d, FAST.has(B.pose) ? 0.28 : 0.6),
      v = a === b ? 1 : clamp((t - (B.t - move_)) / (move_ || 1)),
      u = FAST.has(B.pose) ? v ** 2.2 : v * v * (3 - 2 * v),
      P0 = full[a]!,
      P1 = full[b]!,
      br = Math.sin(t * 2.6) * 0.0035;
    const q = between(P0, P1, u);
    q.hip += br;
    q.tilt += br * 200;
    return { x: mix(A.x, B.x, a === b ? 1 : clamp((t - A.t) / (d || 1))), flip: B.x < A.x, q };
  };
}

export interface Wear {
  skin: string;
  top: string;
  legs: string;
  hair: string;
  shoe: string;
  hat?: string;
  hatColour?: string;
  style?: string;
  beard?: boolean;
  dress?: boolean;
  apron?: string;
  glasses?: boolean;
  build: number;
}
export interface Part {
  name: string;
  colour: string;
  pts: (j: Joints) => P[];
  slot?: 'held';
}
/** The body as outlines, back to front. 'held' marks where a prop goes: over the body and head, under the near arm. */
export function body(w: Wear): Part[] {
  const out: Part[] = [],
    k = w.build,
    dark = (c: string, u = 0.26): string => blend(c, '#1a1426', u),
    add = (name: string, colour: string, pts: Part['pts']): void => {
      out.push({ name, colour, pts });
    },
    H =
      (pts: P[], n = 5) =>
      (j: Joints): P[] =>
        blob(pts, n).map(([v, u]) => at(j.hm, [v * R, u * R])),
    B =
      (pts: P[], n = 6) =>
      (j: Joints): P[] =>
        blob(pts, n).map(([u, v]) => at(j.bm, [v * k, u * BODY]));
  const arm = (tag: string, two: '' | '2', c: string, show: (j: Joints) => boolean): void => {
    const g =
      (f: (j: Joints) => P[]) =>
      (j: Joints): P[] => {
        const p = f(j);
        return show(j) ? p : p.map(() => j[`shoulder${two}`]);
      };
    add(
      `${tag}-upper`,
      c,
      g((j) => limb(j[`shoulder${two}`], j[`elbow${two}`], 0.078 * k, 0.062 * k)),
    );
    add(
      `${tag}-lower`,
      c,
      g((j) => limb(j[`elbow${two}`], j[`hand${two}`], 0.06 * k, 0.045 * k)),
    );
  };
  const hand = (n: string, two: '' | '2', c: string): void =>
    add(n, c, (j) => ellipse(j[`hand${two}`][0], j[`hand${two}`][1], 0.033 * k, 0.033 * k, 14));
  const shoe = blob(
    [
      [-0.035, -0.032],
      [0.028, -0.032],
      [0.056, 0],
      [0.1, 0.01],
      [0.106, 0.035],
      [-0.035, 0.035],
    ],
    5,
  );
  const leg = (two: '' | '2', c: string, s: string): void => {
    add(`thigh${two}`, c, (j) => limb(j[`hj${two}`], j[`knee${two}`], 0.108 * k, 0.08 * k));
    add(`shin${two}`, c, (j) => limb(j[`knee${two}`], j[`foot${two}`], 0.077 * k, 0.056 * k));
    add(`shoe${two}`, s, (j) => {
      const f = j[`foot${two}`],
        n = j[`knee${two}`],
        a = f[1] > -0.12 ? j.heel : (Math.atan2(f[1] - n[1], f[0] - n[0]) * 180) / Math.PI - 90;
      const m = mul(move(f[0], f[1]), turn(a));
      return shoe.map((p) => at(m, p));
    });
  };
  arm('arm2', '2', dark(w.top), () => true);
  hand('hand2', '2', dark(w.skin, 0.14));
  leg('2', dark(w.legs), dark(w.shoe, 0.15));
  leg('', w.legs, w.shoe);
  add(
    'torso',
    w.top,
    B([
      [-0.12, -0.05],
      [-0.1, 0.056],
      [0.35, 0.068],
      [0.8, 0.071],
      [1.02, 0.03],
      [1.03, -0.03],
      [0.85, -0.076],
      [0.4, -0.064],
    ]),
  );
  if (w.dress)
    add('skirt', w.top, (j) => {
      const l = at(j.bm, [0.062 * k, 0.12]),
        r = at(j.bm, [-0.062 * k, 0.12]),
        a = Math.max(j.knee[0], j.knee2[0]) + 0.075,
        b = Math.min(j.knee[0], j.knee2[0]) - 0.075,
        y = Math.max(j.knee[1], j.knee2[1]) + 0.06;
      return blob(
        [
          l,
          [mix(l[0], a, 0.6), mix(l[1], y, 0.5)],
          [a, y],
          [(a + b) / 2, y + 0.015],
          [b, y],
          [mix(r[0], b, 0.6), mix(r[1], y, 0.5)],
          r,
        ],
        5,
      );
    });
  if (w.apron)
    add('apron', w.apron, (j) => {
      const u = (a: number, b: number): P => at(j.bm, [b * k, a * BODY]),
        kn = j.knee;
      return [
        u(0.78, 0.02),
        u(0.78, 0.074),
        u(0.3, 0.075),
        [kn[0] + 0.05, kn[1]],
        [kn[0] - 0.02, kn[1] + 0.01],
        u(0.0, -0.01),
        u(0.3, 0),
      ];
    });
  add('neck', dark(w.skin, 0.12), (j) => limb(j.neck, j.head, 0.05, 0.05));
  arm('armb', '', w.top, (j) => j.behind);
  const s = w.style ?? 'short';
  if (s === 'long')
    add(
      'hair-back',
      dark(w.hair, 0.15),
      H([
        [-0.2, 1.05],
        [-1.15, 0.6],
        [-1.35, -0.6],
        [-1.25, -1.9],
        [-0.5, -1.8],
        [-0.2, -0.4],
      ]),
    );
  if (s === 'bun' || s === 'ponytail')
    add(
      'hair-back',
      w.hair,
      H(
        s === 'bun'
          ? [
              [-1.05, 1.15],
              [-1.55, 0.85],
              [-1.35, 0.3],
              [-0.85, 0.5],
            ]
          : [
              [-0.8, 0.8],
              [-1.7, 0.3],
              [-1.75, -1.1],
              [-1.35, -0.7],
              [-0.9, 0.2],
            ],
      ),
    );
  add('head', w.skin, (j) => ellipse(j.head[0], j.head[1], R, 1.06 * R, 30));
  add(
    'nose',
    blend(w.skin, '#c0603a', 0.25),
    H([
      [0.85, 0.1],
      [1.2, -0.12],
      [1.12, -0.28],
      [0.85, -0.25],
    ]),
  );
  if (w.beard)
    add(
      'beard',
      w.hair,
      H([
        [-0.5, -0.05],
        [0.1, -0.3],
        [0.75, -0.3],
        [1.02, -0.45],
        [0.8, -1.15],
        [0.2, -1.4],
        [-0.35, -0.9],
      ]),
    );
  if (s !== 'bald')
    add(
      'hair',
      w.hair,
      H([
        [0.75, 0.62],
        [0.3, 1.12],
        [-0.5, 1.08],
        [-1.08, 0.45],
        [-1.02, -0.35],
        [-0.6, -0.5],
        [-0.45, 0.2],
        [0.1, 0.5],
      ]),
    );
  add(
    'ear',
    blend(w.skin, '#c0603a', 0.18),
    H([
      [-0.2, 0.18],
      [-0.38, 0.08],
      [-0.34, -0.2],
      [-0.16, -0.22],
      [-0.06, 0],
    ]),
  );
  add('eye', '#241a1e', (j) => {
    const e = at(j.hm, [0.5 * R, 0.13 * R]);
    return ellipse(e[0], e[1], 0.1 * R, 0.15 * R, 12);
  });
  if (!w.beard)
    add(
      'mouth',
      dark(w.skin, 0.5),
      H(
        [
          [0.35, -0.45],
          [0.62, -0.5],
          [0.85, -0.4],
          [0.62, -0.6],
        ],
        4,
      ),
    );
  if (w.glasses)
    add('glasses', '#2a2430', (j) => {
      const e = at(j.hm, [0.52 * R, 0.13 * R]),
        o = ellipse(e[0], e[1], 0.3 * R, 0.3 * R, 16),
        i = ellipse(e[0], e[1], 0.21 * R, 0.21 * R, 16);
      return [...o, o[0]!, i[0]!, ...i.slice(1).reverse(), i[0]!];
    });
  const hc = w.hatColour ?? tone(w.top, -0.12),
    HATS: Record<string, P[]> = {
      cap: [
        [1.45, 0.5],
        [0.8, 0.62],
        [0.5, 1.15],
        [-0.3, 1.25],
        [-1.05, 0.85],
        [-1.08, 0.42],
        [0.3, 0.55],
      ],
      brim: [
        [1.6, 0.55],
        [0.75, 0.78],
        [0.55, 1.5],
        [-0.55, 1.5],
        [-0.8, 0.75],
        [-1.65, 0.45],
        [0, 0.45],
      ],
      helmet: [
        [1.02, 0.4],
        [0.75, 1.05],
        [0, 1.35],
        [-0.85, 1.1],
        [-1.22, 0.3],
        [-1.05, -0.35],
        [-0.6, -0.3],
        [-0.45, 0.35],
      ],
      hood: [
        [0.7, 0.75],
        [0.2, 1.3],
        [-0.7, 1.25],
        [-1.35, 0.4],
        [-1.25, -0.9],
        [-0.4, -1.1],
        [-0.5, -0.2],
        [0.05, 0.6],
      ],
      beanie: [
        [0.95, 0.45],
        [0.7, 1.1],
        [0, 1.4],
        [-0.8, 1.15],
        [-1.12, 0.4],
        [0, 0.55],
      ],
      chef: [
        [0.75, 0.6],
        [1.1, 1.6],
        [0.5, 2.2],
        [-0.6, 2.2],
        [-1.15, 1.55],
        [-0.8, 0.55],
      ],
      top: [
        [1.3, 0.62],
        [0.7, 0.75],
        [0.72, 2.1],
        [-0.72, 2.1],
        [-0.72, 0.7],
        [-1.35, 0.5],
        [0, 0.5],
      ],
      crown: [
        [0.85, 0.65],
        [0.95, 1.5],
        [0.4, 1.05],
        [0, 1.6],
        [-0.45, 1.05],
        [-0.95, 1.4],
        [-0.85, 0.55],
      ],
    };
  if (w.hat && HATS[w.hat]) {
    const pts = HATS[w.hat]!,
      sharp = ['crown', 'top', 'brim'].includes(w.hat);
    add('hat', hc, sharp ? (j) => pts.map(([v, u]) => at(j.hm, [v * R, u * R])) : H(pts));
  }
  out.push({ name: 'held', colour: '', pts: () => [], slot: 'held' });
  arm('arm', '', w.top, (j) => !j.behind);
  hand('hand', '', w.skin);
  return out;
}
export const HAT_NAMES = ['cap', 'brim', 'helmet', 'hood', 'beanie', 'chef', 'top', 'crown'];
