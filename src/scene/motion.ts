/** What the verbs of a scene do: each one turns the time into a move, a turn, a scale, a fade or a drawn length. */
import { about, clamp, ID, mix, move, mul, size, turn, type M, type P } from './geometry.js';

export interface Step {
  t: number;
  verb: string;
  d: number;
  o: Record<string, unknown>;
}
export interface State {
  m: M;
  a: number;
  trim: number;
}
export interface Frame {
  base: P;
  centre: P;
  top: P;
  h: number;
  w: number;
  W: number;
  H: number;
  end: number;
  point(v: unknown): P | null;
  spot(v: unknown): P | null;
}

const EASE: Record<string, (u: number) => number> = {
  linear: (u) => u,
  in: (u) => u * u * u,
  out: (u) => 1 - (1 - u) ** 3,
  smooth: (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
  back: (u) => {
    const v = u - 1;
    return 1 + 2.7 * v * v * v + 1.7 * v * v;
  },
  bounce: (u) => {
    const n = 7.5625,
      d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
    if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
    return n * (u -= 2.625 / d) * u + 0.984375;
  },
};
export const easing = (v: unknown, fallback: string): ((u: number) => number) => {
  const k = String(v ?? fallback).toLowerCase();
  return (
    EASE[k] ??
    (/bounce/.test(k)
      ? EASE.bounce!
      : /back|spring|elastic|overshoot/.test(k)
        ? EASE.back!
        : /inout|smooth|sine/.test(k)
          ? EASE.smooth!
          : /out/.test(k)
            ? EASE.out!
            : /in/.test(k)
              ? EASE.in!
              : EASE[fallback]!)
  );
};

/** Verb → [how long it takes, or 0 when it goes on until the end]. */
export const VERBS: Record<string, number> = {
  pop: 0.5,
  slam: 0.24,
  rise: 0.7,
  drop: 0.7,
  slide: 0.7,
  fade: 0.5,
  grow: 0.8,
  draw: 1.1,
  out: 0.4,
  shrink: 0.4,
  fall: 0.7,
  leave: 0.7,
  go: 1,
  turn: 0.8,
  size: 0.8,
  jump: 0.7,
  squash: 0.35,
  shake: 0.4,
  colour: 0.6,
  morph: 0.9,
  burst: 0.9,
  break: 1.2,
  float: 0,
  sway: 0,
  swing: 0,
  spin: 0,
  pulse: 0,
  flicker: 0,
  steam: 0,
  sparks: 0,
  drip: 0,
};
const ALIAS: Record<string, string> = {
  appear: 'fade',
  fadein: 'fade',
  enter: 'pop',
  popin: 'pop',
  stamp: 'slam',
  punch: 'slam',
  fadeout: 'out',
  disappear: 'out',
  hide: 'out',
  exit: 'leave',
  move: 'go',
  moveto: 'go',
  fly: 'go',
  rotate: 'turn',
  tilt: 'turn',
  scale: 'size',
  zoom: 'size',
  hop: 'jump',
  bounce: 'jump',
  hit: 'squash',
  land: 'squash',
  squish: 'squash',
  tremble: 'shake',
  vibrate: 'shake',
  wobble: 'sway',
  rock: 'sway',
  wave: 'sway',
  bob: 'float',
  hover: 'float',
  drift: 'float',
  breathe: 'pulse',
  beat: 'pulse',
  throb: 'pulse',
  blink: 'flicker',
  twinkle: 'flicker',
  color: 'colour',
  recolor: 'colour',
  recolour: 'colour',
  smoke: 'steam',
  explode: 'burst',
  splash: 'burst',
  shatter: 'break',
  crack: 'break',
  drawon: 'draw',
  write: 'draw',
  wipe: 'draw',
  slidein: 'slide',
  risein: 'rise',
  dropin: 'drop',
  sprout: 'grow',
  build: 'grow',
  orbit: 'spin',
  roll: 'turn',
  pendulum: 'swing',
  type: 'fade',
  slideout: 'leave',
  growin: 'grow',
};
export function verbName(v: unknown): string | null {
  const k = String(v)
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  return k in VERBS ? k : (ALIAS[k] ?? null);
}
export const ENTERS = new Set(['pop', 'slam', 'rise', 'drop', 'slide', 'fade', 'grow', 'draw']);

const n = (v: unknown, f: number): number => {
  const x = Number(v);
  return v === undefined || v === null || !Number.isFinite(x) ? f : x;
};
function side(v: unknown, f: string): P {
  const s = String(v ?? f).toLowerCase();
  return s.includes('left') ? [-1, 0] : s.includes('right') ? [1, 0] : /top|above|up/.test(s) ? [0, -1] : [0, 1];
}

/** Where a thing is at t, given how it rests. Moves compose in the order written; a turn or a scale works about its own point. */
export function stateAt(steps: Step[], f: Frame, t: number, moved: P = [0, 0]): State {
  let m: M = ID,
    a = 1,
    trim = 1,
    dx = moved[0],
    dy = moved[1];
  let entered = false;
  const began = Math.min(...steps.filter((s) => VERBS[s.verb]! > 0).map((s) => s.t), Infinity);
  for (const s of steps) {
    const o = s.o,
      u0 = s.d > 0 ? (t - s.t) / s.d : t >= s.t ? 1 : -1,
      u = clamp(u0),
      on = t >= s.t,
      last = s.d > 0 ? s.t + s.d : f.end,
      live = on && t <= last + 1e-6,
      q = t - s.t,
      pin = (d: P): P => f.point(o.about) ?? d,
      by = n(o.by, NaN),
      every = Math.max(0.12, n(o.every, NaN));
    const soft =
        s.d > 0 && VERBS[s.verb] === 0 ? Math.min(1, clamp(q / 0.25), clamp((last - t) / 0.25)) : clamp(q / 0.4),
      hz = (d: number): number => (Number.isFinite(every) ? every : d),
      ph = n(o.phase, 0) * 2 * Math.PI,
      small = 0.02 * f.H;
    const scale = (x: number, y: number, d: P): void => {
        m = mul(about(pin(d), size(Math.max(0.001, x), Math.max(0.001, y))), m);
      },
      spin = (deg: number, d: P): void => {
        m = mul(about(pin(d), turn(deg)), m);
      };
    const first = !entered && s.t <= began + 1e-6;
    if (ENTERS.has(s.verb)) {
      entered = true;
      if (!first && s.verb === 'fade') {
        if (!steps.some((q_) => q_.verb === 'out' && q_.t >= s.t)) a *= 1 - u;
        continue;
      }
    }
    switch (s.verb) {
      case 'pop': {
        if (!on && first) a = 0;
        const v = on ? easing(o.ease, 'back')(u) : first ? 0 : 1;
        if (on) a *= clamp(u * 5);
        scale(v, v, f.centre);
        break;
      }
      case 'slam': {
        // Comes in from nearer the eye, never so near that the frame cuts it.
        if (!on && first) a = 0;
        const near = clamp((0.97 * f.W) / (f.w || 1), 1, n(o.by, 1.35)),
          v = on ? mix(near, 1, easing(o.ease, 'out')(u)) : 1;
        if (on) a *= clamp(u * 4 + 0.25);
        scale(v, v, f.centre);
        break;
      }
      case 'fade':
        if (first || on) a *= u;
        break;
      case 'grow': {
        if (!on && first) a = 0;
        const v = easing(o.ease, s.d > 1.6 ? 'linear' : 'back')(u);
        if (o.along === 'x' || (o.along === undefined && f.w > 5 * f.h))
          scale(on ? v : 0, 1, [f.centre[0] - f.w / 2, f.centre[1]]);
        else scale(on ? mix(0.55, 1, v) : 0, on ? v : 0, f.base);
        break;
      }
      case 'rise':
      case 'drop':
      case 'slide': {
        if (!first && !on) break;
        if (Array.isArray(o.from)) {
          const p = f.spot(o.from),
            v = easing(o.ease, 'out')(u);
          if (p) {
            dx += (p[0] - f.base[0]) * (1 - v);
            dy += (p[1] - f.base[1]) * (1 - v) - n(o.arc, 0) * f.H * 4 * v * (1 - v);
          }
          if (!on) a = 0;
          break;
        }
        const v = easing(o.ease, s.verb === 'drop' ? 'bounce' : 'out')(u),
          d = side(o.from, s.verb === 'rise' ? 'bottom' : s.verb === 'drop' ? 'top' : 'left'),
          far =
            s.verb === 'rise' && o.from === undefined
              ? Math.min(0.12 * f.H, f.h)
              : d[0]
                ? (d[0] < 0 ? f.centre[0] + f.w / 2 : f.W - f.centre[0] + f.w / 2) + 40
                : (d[1] < 0 ? f.centre[1] + f.h / 2 : f.H - f.centre[1] + f.h / 2) + 40;
        dx += d[0] * far * (1 - v);
        dy += d[1] * far * (1 - v);
        if (s.verb === 'rise') a *= clamp(u * 2.5);
        else if (!on && first) a = 0;
        break;
      }
      case 'draw':
        trim = Math.min(trim, easing(o.ease, 'smooth')(u));
        if (!on) a = 0;
        break;
      case 'out':
        a *= 1 - u;
        break;
      case 'shrink': {
        const v = 1 - easing(o.ease, 'in')(u);
        scale(v, v, f.centre);
        if (u >= 1) a = 0;
        break;
      }
      case 'fall':
        dy += (f.H * 1.2 - f.centre[1] + f.h) * u * u;
        spin((Number.isFinite(by) ? by : 40) * u, f.centre);
        break;
      case 'leave': {
        const d = side(o.to, 'right'),
          v = easing(o.ease, 'in')(u);
        dx += d[0] * v * (f.W + f.w);
        dy += d[1] * v * (f.H + f.h);
        if (u >= 1) a = 0;
        break;
      }
      case 'go': {
        if (!on) break;
        const way = Array.isArray(o.path)
          ? (typeof o.path[0] === 'number'
              ? Array.from({ length: Math.floor(o.path.length / 2) }, (_, i) => [
                  (o.path as number[])[2 * i],
                  (o.path as number[])[2 * i + 1],
                ])
              : o.path
            )
              .map((p) => f.spot(p))
              .filter((p): p is P => !!p)
          : [];
        if (way.length) {
          const p: P[] = [[f.base[0] + dx, f.base[1] + dy], ...way],
            L = [0];
          for (let i = 1; i < p.length; i++)
            L.push(L[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]));
          const z = easing(o.ease, 'smooth')(u) * L[L.length - 1]!;
          let i = 1;
          while (i < p.length - 1 && L[i]! < z) i++;
          const v = clamp((z - L[i - 1]!) / (L[i]! - L[i - 1]! || 1)),
            [A, B, C, D] = [-2, -1, 0, 1].map((k) => p[clamp(i + k, 0, p.length - 1)]!) as [P, P, P, P],
            c = (k: 0 | 1): number =>
              0.5 *
              (2 * B[k] +
                (C[k] - A[k]) * v +
                (2 * A[k] - 5 * B[k] + 4 * C[k] - D[k]) * v * v +
                (3 * B[k] - A[k] - 3 * C[k] + D[k]) * v ** 3);
          dx = c(0) - f.base[0];
          dy = c(1) - f.base[1];
          break;
        }
        const v = easing(o.ease, 'smooth')(u),
          to = f.spot(o.to),
          g: P = Array.isArray(o.by)
            ? [n(o.by[0], 0) * f.W, n(o.by[1], 0) * f.H]
            : to
              ? [to[0] - f.base[0] - dx, to[1] - f.base[1] - dy]
              : [0, 0],
          arc = n(o.arc, 0) * f.H;
        dx += g[0] * v;
        dy += g[1] * v - arc * 4 * v * (1 - v);
        break;
      }
      case 'turn':
        spin((Number.isFinite(by) ? by : n(o.to, 90)) * easing(o.ease, 'smooth')(u), f.centre);
        break;
      case 'size': {
        const v = mix(1, n(o.to ?? o.by, 1.3), easing(o.ease, 'smooth')(u));
        scale(v, v, f.base);
        break;
      }
      case 'jump': {
        if (!live) break;
        const hop = n(o.high ?? o.by, Math.min(0.6, (0.35 * f.h) / f.H)) * f.H,
          v = clamp((u - 0.18) / 0.64),
          up = 4 * v * (1 - v),
          sq =
            u < 0.18
              ? Math.sin((u / 0.18) * Math.PI) * 0.16
              : u > 0.82
                ? Math.sin(((u - 0.82) / 0.18) * Math.PI) * 0.16
                : -0.07 * up;
        dy -= hop * up;
        scale(1 + sq * 0.7, 1 - sq, f.base);
        break;
      }
      case 'squash':
        if (live) {
          const v = Math.sin(u * Math.PI) * (1 - 0.4 * u) * n(o.by, 0.22);
          scale(1 + v * 0.8, 1 - v, f.base);
        }
        break;
      case 'shake':
        if (live) {
          const v = 1 - u,
            k = n(o.by, 0.012) * f.H;
          dx += k * v * Math.sin(q * 71);
          dy += k * 0.6 * v * Math.sin(q * 53 + 1);
        }
        break;
      case 'float':
        if (live) {
          const w = (2 * Math.PI) / hz(2.6);
          dy += Math.sin(q * w + ph) * n(o.by, small / f.H) * f.H * soft;
          spin(Math.sin(q * w * 0.7 + ph) * 1.4 * soft, f.centre);
        }
        break;
      case 'sway':
        if (live) spin(Math.sin((q * 2 * Math.PI) / hz(1.8) + ph) * (Number.isFinite(by) ? by : 6) * soft, f.base);
        break;
      case 'swing':
        if (live) spin(Math.sin((q * 2 * Math.PI) / hz(1.6) + ph) * (Number.isFinite(by) ? by : 24) * soft, f.top);
        break;
      case 'spin':
        if (on) spin(((n(o.dir, 1) < 0 ? -1 : 1) * (360 * Math.min(q, last - s.t))) / hz(3), f.centre);
        break;
      case 'pulse':
        if (live) {
          const w = (q / hz(0.9)) % 1,
            v = 1 + n(o.by, 0.07) * Math.exp(-5 * w) * Math.sin(Math.min(1, w * 6) * Math.PI * 0.5) * soft;
          scale(v, v, f.centre);
        }
        break;
      case 'flicker':
        if (live)
          a *=
            1 -
            n(o.by, 0.35) * (0.5 + 0.5 * Math.sin((q * 2 * Math.PI) / hz(0.7) + ph) * Math.cos(q * 5.3 + ph)) * soft;
        break;
      default:
        break;
    }
  }
  return { m: mul(move(dx, dy), m), a, trim };
}
