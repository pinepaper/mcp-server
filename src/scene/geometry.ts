/** Geometry for the scene op: path strings to points, matrices, colour in OKLCH, and fewer keys for the same motion. */
export type P = [number, number];
/** x' = a x + c y + e, y' = b x + d y + f */
export type M = [number, number, number, number, number, number];

export const ID: M = [1, 0, 0, 1, 0, 0];
export const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export const at = (m: M, p: P): P => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export const move = (x: number, y: number): M => [1, 0, 0, 1, x, y];
export const size = (x: number, y = x): M => [x, 0, 0, y, 0, 0];
export const turn = (deg: number): M => {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
};
export const about = (p: P, m: M): M => mul(mul(move(p[0], p[1]), m), move(-p[0], -p[1]));

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
export const smooth = (a: number, b: number, t: number): number => {
  const u = clamp((t - a) / (b - a || 1));
  return u * u * (3 - 2 * u);
};
export const dist = (a: P, b: P): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A seeded generator, so a scene is the same scene each time it is built. */
export function random(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Line {
  pts: P[];
  closed: boolean;
}

/** An SVG path string as point lists. Throws on what it cannot read, naming it. */
export function flatten(d: string, step = 2.2): Line[] {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+(?:\.\d*)?|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out: Line[] = [];
  let cur: P[] = [],
    i = 0,
    cmd = '',
    p: P = [0, 0],
    start: P = [0, 0],
    ctl: P | null = null;
  const n = (): number => {
    const v = Number(tok[i++]);
    if (!Number.isFinite(v)) throw new Error(`path "${d.slice(0, 40)}" stops short after ${cmd}`);
    return v;
  };
  const end = (closed: boolean): void => {
    if (cur.length > 1) out.push({ pts: cur, closed });
    cur = [];
  };
  const add = (q: P): void => {
    if (!cur.length) cur.push(p);
    if (dist(cur[cur.length - 1]!, q) > 0.02) cur.push(q);
    p = q;
  };
  const curve = (f: (u: number) => P, len: number): void => {
    const k = Math.min(60, Math.max(3, Math.ceil(len / step)));
    for (let j = 1; j <= k; j++) add(f(j / k));
  };
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i]!)) cmd = tok[i++]!;
    else if (!cmd) throw new Error(`path "${d.slice(0, 40)}" must start with M`);
    const C = cmd.toUpperCase(),
      rel = cmd !== C,
      o: P = rel ? p : [0, 0];
    const pt = (): P => {
      const x = n(),
        y = n();
      return [x + o[0], y + o[1]];
    };
    if (C === 'Z') {
      end(true);
      p = start;
      ctl = null;
      cmd = '';
      if (i < tok.length && !/[a-zA-Z]/.test(tok[i]!)) throw new Error(`path "${d.slice(0, 40)}" has numbers after Z`);
      continue;
    }
    if (C === 'M') {
      end(false);
      p = pt();
      start = p;
      cmd = rel ? 'l' : 'L';
      ctl = null;
    } else if (C === 'L') {
      add(pt());
      ctl = null;
    } else if (C === 'H') {
      add([n() + o[0], p[1]]);
      ctl = null;
    } else if (C === 'V') {
      add([p[0], n() + o[1]]);
      ctl = null;
    } else if (C === 'C' || C === 'S') {
      const a = p,
        b: P = C === 'C' ? pt() : ctl ? [2 * a[0] - ctl[0], 2 * a[1] - ctl[1]] : a,
        c = pt(),
        e = pt();
      curve(
        (u) => {
          const v = 1 - u;
          return [0, 1].map(
            (k) => v * v * v * a[k]! + 3 * v * v * u * b[k]! + 3 * v * u * u * c[k]! + u * u * u * e[k]!,
          ) as P;
        },
        dist(a, b) + dist(b, c) + dist(c, e),
      );
      ctl = c;
    } else if (C === 'Q' || C === 'T') {
      const a = p,
        b: P = C === 'Q' ? pt() : ctl ? [2 * a[0] - ctl[0], 2 * a[1] - ctl[1]] : a,
        e = pt();
      curve(
        (u) => {
          const v = 1 - u;
          return [0, 1].map((k) => v * v * a[k]! + 2 * v * u * b[k]! + u * u * e[k]!) as P;
        },
        dist(a, b) + dist(b, e),
      );
      ctl = b;
    } else if (C === 'A') {
      let rx = Math.abs(n()),
        ry = Math.abs(n());
      const phi = (n() * Math.PI) / 180,
        large = n(),
        sweep = n(),
        a = p,
        e = pt();
      ctl = null;
      if (!rx || !ry || dist(a, e) < 0.01) {
        add(e);
        continue;
      }
      const c = Math.cos(phi),
        s = Math.sin(phi),
        dx = (a[0] - e[0]) / 2,
        dy = (a[1] - e[1]) / 2,
        x = c * dx + s * dy,
        y = -s * dx + c * dy,
        big = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (big > 1) {
        rx *= Math.sqrt(big);
        ry *= Math.sqrt(big);
      }
      const q =
          (large === sweep ? -1 : 1) *
          Math.sqrt(
            Math.max(0, (rx * rx * ry * ry - rx * rx * y * y - ry * ry * x * x) / (rx * rx * y * y + ry * ry * x * x)),
          ),
        cx = (q * rx * y) / ry,
        cy = (-q * ry * x) / rx;
      const mx = c * cx - s * cy + (a[0] + e[0]) / 2,
        my = s * cx + c * cy + (a[1] + e[1]) / 2,
        t0 = Math.atan2((y - cy) / ry, (x - cx) / rx);
      let dt = Math.atan2((-y - cy) / ry, (-x - cx) / rx) - t0;
      if (sweep && dt < 0) dt += 2 * Math.PI;
      if (!sweep && dt > 0) dt -= 2 * Math.PI;
      curve(
        (u) => {
          const t = t0 + dt * u;
          return [mx + rx * Math.cos(t) * c - ry * Math.sin(t) * s, my + rx * Math.cos(t) * s + ry * Math.sin(t) * c];
        },
        Math.abs(dt) * Math.max(rx, ry),
      );
    } else throw new Error(`path command ${cmd} is not known`);
  }
  end(false);
  return out;
}

export const ellipse = (x: number, y: number, rx: number, ry = rx, n = 36): P[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [x + rx * Math.cos(a), y + ry * Math.sin(a)] as P;
  });
export function box(x: number, y: number, w: number, h: number, r = 0): P[] {
  r = Math.min(r, w / 2, h / 2);
  if (r <= 0.01)
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
  return (
    [
      [x + w - r, y + r, -90],
      [x + w - r, y + h - r, 0],
      [x + r, y + h - r, 90],
      [x + r, y + r, 180],
    ] as const
  ).flatMap(([cx, cy, a]) =>
    Array.from({ length: 7 }, (_, i) => {
      const t = ((a + i * 15) * Math.PI) / 180;
      return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as P;
    }),
  );
}
/** A closed smooth outline through a few points. */
export function blob(p: P[], n = 7): P[] {
  const m = p.length;
  return p.flatMap((_, i) => {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => p[(i + k + m) % m]!) as [P, P, P, P];
    return Array.from({ length: n }, (_x, j) => {
      const u = j / n;
      return [0, 1].map(
        (z) =>
          0.5 *
          (2 * b[z]! +
            (c[z]! - a[z]!) * u +
            (2 * a[z]! - 5 * b[z]! + 4 * c[z]! - d[z]!) * u * u +
            (3 * b[z]! - a[z]! - 3 * c[z]! + d[z]!) * u ** 3),
      ) as P;
    });
  });
}
export function limb(a: P, b: P, w0: number, w1: number, n = 7): P[] {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]),
    cap = (p: P, w: number, s: number): P[] =>
      Array.from(
        { length: n + 1 },
        (_, i) =>
          [p[0] + (w / 2) * Math.cos(s + (Math.PI * i) / n), p[1] + (w / 2) * Math.sin(s + (Math.PI * i) / n)] as P,
      );
  return [...cap(b, w1, t - Math.PI / 2), ...cap(a, w0, t + Math.PI / 2)];
}
export function bounds(p: P[]): { x: number; y: number; w: number; h: number; c: P } {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const [x, y] of p) {
    a = Math.min(a, x);
    b = Math.min(b, y);
    c = Math.max(c, x);
    d = Math.max(d, y);
  }
  return { x: a, y: b, w: c - a, h: d - b, c: [(a + c) / 2, (b + d) / 2] };
}
/** The same outline with n points, for one shape turning into another. */
export function resample(p: P[], closed: boolean, n: number): P[] {
  const q = closed ? [...p, p[0]!] : p,
    L = [0];
  for (let i = 1; i < q.length; i++) L.push(L[i - 1]! + dist(q[i - 1]!, q[i]!));
  const total = L[L.length - 1]! || 1;
  let j = 0;
  return Array.from({ length: n }, (_, i) => {
    const s = (total * i) / (closed ? n : n - 1);
    while (j < L.length - 2 && L[j + 1]! < s) j++;
    const u = clamp((s - L[j]!) / (L[j + 1]! - L[j]! || 1));
    return [mix(q[j]![0], q[j + 1]![0], u), mix(q[j]![1], q[j + 1]![1], u)] as P;
  });
}

// ---- colour
const NAMES: Record<string, string> = {
  red: '#d93a34',
  crimson: '#b3202e',
  scarlet: '#e0341f',
  orange: '#f08a24',
  coral: '#ff7a62',
  peach: '#ffc4a0',
  apricot: '#f9b98a',
  amber: '#f5a81c',
  mustard: '#d9a21b',
  gold: '#d4a537',
  yellow: '#f7cf3c',
  ochre: '#c98a2b',
  lime: '#a8d92f',
  green: '#3e9b4f',
  olive: '#7a7d35',
  moss: '#6b7f3a',
  mint: '#a6e3c4',
  sage: '#a3b899',
  emerald: '#128a5e',
  teal: '#17827f',
  turquoise: '#2fc4bd',
  aqua: '#4fdcd8',
  cyan: '#2cc3e0',
  sky: '#8ecbf0',
  blue: '#2f6fd0',
  cobalt: '#1f47c9',
  navy: '#1b2a52',
  indigo: '#4338a8',
  violet: '#7b4bc4',
  purple: '#7a3fa0',
  plum: '#5e2750',
  lavender: '#b9a7e6',
  lilac: '#c9b1e0',
  magenta: '#d3358f',
  pink: '#f49ab8',
  rose: '#d9637f',
  maroon: '#6e1f2e',
  brown: '#7a4a2c',
  rust: '#b0472c',
  terracotta: '#c8643f',
  copper: '#b8703f',
  bronze: '#99703c',
  caramel: '#c4843f',
  tan: '#cda878',
  beige: '#e8d8bc',
  sand: '#e3cda0',
  cream: '#f8edd3',
  ivory: '#fbf5e6',
  white: '#fbfbf8',
  ice: '#d9f1fb',
  snow: '#f7fbfe',
  silver: '#c3c8cf',
  grey: '#8d939c',
  gray: '#8d939c',
  slate: '#55606e',
  charcoal: '#33383f',
  graphite: '#2c2f34',
  black: '#17181b',
};
const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4),
  gam = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export type Lch = [number, number, number];
export function hexOf(v: unknown): string | null {
  const s = String(v).trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + [...s.slice(1)].map((c) => c + c).join('');
  if (NAMES[s]) return NAMES[s];
  const w = s.split(/[\s-]+/),
    b = NAMES[w[w.length - 1]!];
  if (!b || w.length < 2) return null;
  const [l, c, h] = lch(b),
    k = w[0]!;
  return /deep|dark|midnight/.test(k)
    ? hex([l * 0.68, c, h])
    : /pale|light|soft|powder|dusty/.test(k)
      ? hex([mix(l, 0.9, 0.55), c * 0.6, h])
      : /bright|acid|hot|neon|sunny|vivid/.test(k)
        ? hex([Math.max(l, 0.7), Math.min(0.24, c * 1.25), h])
        : b;
}
export function lch(h: string): Lch {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}
export function hex([L, C, H]: Lch): string {
  L = clamp(L);
  for (let c = Math.max(0, C); ; c -= 0.006) {
    const a = c * Math.cos((H * Math.PI) / 180),
      b = c * Math.sin((H * Math.PI) / 180),
      l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
      m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
      s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const q = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (c <= 0 || q.every((v) => v > -0.002 && v < 1.002))
      return (
        '#' +
        q
          .map((v) =>
            Math.round(clamp(gam(clamp(v))) * 255)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      );
  }
}
export const tone = (h: string, dl: number, dc = 1): string => {
  const [l, c, q] = lch(h);
  return hex([l + dl, c * dc, q]);
};
export const setL = (h: string, L: number, dc = 1): string => {
  const [, c, q] = lch(h);
  return hex([L, c * dc, q]);
};
export const blend = (a: string, b: string, u: number): string => {
  const [l, c, h] = lch(a),
    [L, C, H] = lch(b),
    r = Math.PI / 180,
    x = mix(c * Math.cos(h * r), C * Math.cos(H * r), u),
    y = mix(c * Math.sin(h * r), C * Math.sin(H * r), u);
  return hex([mix(l, L, u), Math.hypot(x, y), Math.atan2(y, x) / r]);
};
export const alpha = (h: string, a: number): string =>
  `rgba(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')},${Number(a.toFixed(3))})`;
export const luma = (h: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [x, y] = [luma(a), luma(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** Which of these samples a straight-line track needs to pass within tol of all of them (each column divided by its own tolerance). */
export function keep(t: number[], rows: number[][], tol: number[]): number[] {
  const yes = new Set([0, t.length - 1]),
    stack: Array<[number, number]> = [[0, t.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = 1,
      k = -1;
    for (let i = a + 1; i < b; i++) {
      const u = (t[i]! - t[a]!) / (t[b]! - t[a]! || 1);
      for (let c = 0; c < tol.length; c++) {
        const e = Math.abs(rows[i]![c]! - mix(rows[a]![c]!, rows[b]![c]!, u)) / tol[c]!;
        if (e > worst) {
          worst = e;
          k = i;
        }
      }
    }
    if (k > 0) {
      yes.add(k);
      stack.push([a, k], [k, b]);
    }
  }
  return [...yes].sort((x, y) => x - y);
}
