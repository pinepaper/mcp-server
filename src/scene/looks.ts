/** What a look does to every shape of a scene: its fill, line, shadow, surface and lettering. The colours are the brief's own, worked out in OKLCH. */
import { alpha, blend, clamp, contrast, hex, hexOf, lch, mix, setL, tone } from './geometry.js';

export interface Look {
  fill: 'flat' | 'soft' | 'round' | 'gloss' | 'wash' | 'line' | 'glow' | 'jewel';
  line: number;
  shadow: number;
  grain: number;
  dark?: boolean;
  title: string;
  text: string;
  wide: number;
  body: number;
  weight?: string;
  caps?: boolean;
  filter?: { filterType: string; params: Record<string, number> };
}
export const LOOKS: Record<string, Look> = {
  flat: {
    fill: 'soft',
    line: 0,
    shadow: 0,
    grain: 7,
    title: 'Poppins',
    text: 'Poppins',
    wide: 0.62,
    body: 0.57,
    weight: 'bold',
  },
  paper: {
    fill: 'flat',
    line: 0,
    shadow: 1,
    grain: 14,
    title: 'Fraunces',
    text: 'Fraunces',
    wide: 0.56,
    body: 0.52,
    weight: 'bold',
  },
  print: {
    fill: 'flat',
    line: 0,
    shadow: 0,
    grain: 18,
    title: 'Archivo Black',
    text: 'Archivo',
    wide: 0.68,
    body: 0.54,
    caps: true,
  },
  ink: {
    fill: 'flat',
    line: 1,
    shadow: 0,
    grain: 14,
    title: 'Bangers',
    text: 'Patrick Hand',
    wide: 0.45,
    body: 0.46,
    caps: true,
  },
  paint: {
    fill: 'wash',
    line: 0.25,
    shadow: 0,
    grain: 18,
    title: 'Cormorant Garamond',
    text: 'Cormorant Garamond',
    wide: 0.5,
    body: 0.46,
    weight: 'bold',
  },
  clay: {
    fill: 'round',
    line: 0,
    shadow: 0.8,
    grain: 6,
    title: 'Fredoka',
    text: 'Fredoka',
    wide: 0.57,
    body: 0.53,
    weight: 'bold',
  },
  gloss: {
    fill: 'gloss',
    line: 0,
    shadow: 0.6,
    grain: 5,
    dark: true,
    title: 'Manrope',
    text: 'Manrope',
    wide: 0.58,
    body: 0.55,
    weight: 'bold',
  },
  glow: {
    fill: 'glow',
    line: 0.7,
    shadow: 0,
    grain: 6,
    dark: true,
    title: 'Exo 2',
    text: 'Exo 2',
    wide: 0.58,
    body: 0.54,
    weight: 'bold',
  },
  pixel: {
    fill: 'flat',
    line: 0,
    shadow: 0,
    grain: 0,
    title: 'Press Start 2P',
    text: 'Press Start 2P',
    wide: 1,
    body: 1,
    filter: { filterType: 'dither', params: { levels: 12, pixelSize: 5 } },
  },
  blueprint: {
    fill: 'line',
    line: 0.45,
    shadow: 0,
    grain: 9,
    dark: true,
    title: 'Roboto Mono',
    text: 'Roboto Mono',
    wide: 0.61,
    body: 0.61,
    weight: 'bold',
  },
  chalk: {
    fill: 'line',
    line: 0.75,
    shadow: 0,
    grain: 20,
    dark: true,
    title: 'Cabin Sketch',
    text: 'Patrick Hand',
    wide: 0.56,
    body: 0.46,
    weight: 'bold',
  },
  glass: {
    fill: 'jewel',
    line: 1.35,
    shadow: 0,
    grain: 8,
    title: 'Cinzel',
    text: 'Cinzel',
    wide: 0.68,
    body: 0.62,
    weight: 'bold',
  },
  modern: {
    fill: 'flat',
    line: 0,
    shadow: 0.35,
    grain: 3,
    title: 'Inter',
    text: 'Inter',
    wide: 0.6,
    body: 0.56,
    weight: 'bold',
  },
};
const WORDS: Array<[RegExp, string]> = [
  [/paper|collage|origami|felt|embroid|stitch|quilt/, 'paper'],
  [/stained|glass|mosaic/, 'glass'],
  [/riso|screen|print|poster|bauhaus|swiss|brutal|halftone|stamp|retro|vintage/, 'print'],
  [/comic|ink|cartoon|manga|woodcut|linocut|line|sketch|doodle|pencil/, 'ink'],
  [/water|paint|gouache|oil|storybook|wash|pastel/, 'paint'],
  [/clay|plastic|toy|soft 3d|puffy|low.?poly/, 'clay'],
  [/gloss|3d|metal|product|premium|chrome|render/, 'gloss'],
  [/neon|glow|cyber|synth|laser|hologra/, 'glow'],
  [/pixel|8.?bit|arcade|voxel/, 'pixel'],
  [/blueprint|technical|schematic|wireframe/, 'blueprint'],
  [/chalk|blackboard/, 'chalk'],
  [/interface|dashboard|editorial|minimal|modern|journal|clean|ui/, 'modern'],
  [/flat|vector|isometric|geometric|infographic/, 'flat'],
];
/** "wood++" as [all of it, "wood", "++"]: a colour's name, and the steps lighter or darker after it. */
export function splitTone(v: string): [string, string, string] {
  let end = v.length;
  while (end > 0 && (v[end - 1] === '+' || v[end - 1] === '-')) end--;
  return [v, v.slice(0, end), v.slice(end)];
}
export function lookOf(v: unknown): { name: string; look: Look; known: boolean } {
  const s = String(v ?? 'flat').toLowerCase();
  if (LOOKS[s]) return { name: s, look: LOOKS[s]!, known: true };
  const w = WORDS.find(([r]) => r.test(s));
  return { name: w?.[1] ?? 'flat', look: LOOKS[w?.[1] ?? 'flat']!, known: !!w };
}

export interface Palette {
  main: string;
  second: string;
  accent: string;
  light: string;
  ink: string;
  sky: string;
  low: string;
  far: string;
  ground: string;
  night: string;
  dark: boolean;
  get(v: unknown, fallback?: string): string;
  bad: Set<string>;
}
/** How well a colour makes a night: dark and blue rather than light and yellow. */
const cool = (v: string): number => {
  const [l, , h] = lch(v);
  return Math.cos(((h + 90) * Math.PI) / 180) - 1.2 * l;
};
/** Roles from the colours named: subjects keep them as given; what is behind is the same hues, quieter and clearly lighter or darker. */
export function paletteOf(colours: unknown, dark: boolean): Palette {
  const bad = new Set<string>(),
    given = (Array.isArray(colours) ? colours : [])
      .map((c) => hexOf(c) ?? (bad.add(String(c)), null))
      .filter((c): c is string => !!c);
  const c = given.length ? given : ['#2f6fd0', '#f08a24', '#f8edd3'],
    by = [...c].sort((a, b) => lch(a)[0] - lch(b)[0]),
    vivid = [...c].sort((a, b) => lch(b)[1] - lch(a)[1]);
  /** At night an accent as dark as the sky is not one. */
  const shows = (v: string): boolean => !dark || contrast(v, '#0b0f1a') > 2;
  const main = c[0]!,
    second = c[1] ?? hex([clamp(lch(main)[0] + 0.12), lch(main)[1] * 0.8, lch(main)[2] + 40]),
    accent =
      (c[2] && shows(c[2]) && (lch(c[2])[1] > 0.05 || c.every((v) => lch(v)[1] < 0.05)) ? c[2] : undefined) ??
      vivid.find((v) => v !== main && lch(v)[1] > 0.05 && shows(v)) ??
      vivid.find((v) => v !== main && v !== second && shows(v)) ??
      hex([0.74, 0.16, lch(main)[2] + 180]);
  const calm = [...c].sort((a, b) => lch(a)[1] - lch(b)[1] || lch(b)[0] - lch(a)[0])[0]!,
    base = dark ? by[0]! : lch(calm)[0] > 0.78 ? calm : by[by.length - 1]!,
    apart = (v: string): number => 1 - Math.cos(((lch(v)[2] - lch(main)[2]) * Math.PI) / 180),
    // At night the far hills take a cold colour when the scene has one: a warm accent mixed into blue turns them maroon.
    cold = (v: string): boolean => lch(v)[1] > 0.04 && Math.cos(((lch(v)[2] - 230) * Math.PI) / 180) > 0,
    tints = c.filter((v) => v !== base && lch(v)[1] > 0.04),
    tint = (dark && c.some(cold) ? tints.filter(cold) : tints).sort((a, b) => apart(b) - apart(a))[0] ?? base;
  const S = (l: number, k: number, u = 0): string => {
    const [, q, h] = lch(blend(base, tint, u));
    return hex([l, Math.min(q * k, dark ? 0.09 : 0.075), h]);
  };
  const p: Omit<Palette, 'get'> = {
    main,
    second,
    accent,
    bad,
    dark,
    night: [...c].filter((v) => lch(v)[1] > 0.03).sort((a, b) => cool(b) - cool(a))[0] ?? by[0]!,
    light: setL(lch(calm)[0] > 0.8 ? calm : by[by.length - 1]!, 0.96, 0.35),
    ink: setL(by[0]!, 0.2, 0.6),
    ...(dark
      ? { sky: S(0.15, 0.7), low: S(0.25, 1, 0.5), far: S(0.32, 1, 0.6), ground: S(0.19, 0.9, 0.3) }
      : { sky: S(0.9, 1, 0.12), low: S(0.955, 0.8), far: S(0.79, 1.1, 0.6), ground: S(0.7, 1.25, 0.75) }),
  };
  const ROLE = p as unknown as Record<string, string>;
  const get = (v: unknown, fallback = main): string => {
    if (v == null || v === '') return fallback;
    const m = splitTone(String(v).trim()),
      k = m[1].toLowerCase();
    const r =
      (['main', 'second', 'accent', 'light', 'ink', 'sky', 'ground', 'far', 'low'].includes(k)
        ? ROLE[k]!
        : k === 'skin'
          ? '#e2ab84'
          : k === 'wood'
            ? '#a8713f'
            : k === 'metal'
              ? '#aab2bd'
              : k === 'dark'
                ? p.ink
                : hexOf(k)) ?? (bad.add(String(v)), fallback);
    const n = [...m[2]].reduce((a, q) => a + (q === '+' ? 1 : -1), 0);
    return n ? tone(r, n * 0.11, n > 0 ? 0.9 : 1) : r;
  };
  return { ...p, get };
}
/** Lettering that can be read on this ground: the colour asked for, moved lighter or darker only as far as needed. */
export function readable(c: string, on: string, need = 4.6): string {
  if (contrast(c, on) >= need) return c;
  const [l, q, h] = lch(c),
    up = lch(on)[0] < 0.6;
  for (let i = 1; i <= 20; i++) {
    const v = hex([mix(l, up ? 0.98 : 0.14, i / 20), q * (1 - i / 40), h]);
    if (contrast(v, on) >= need) return v;
  }
  return up ? '#ffffff' : '#111214';
}

/** The core of a glowing line: lighter than its colour, unless that is already bright, when lighter would be white. */
const lit = (c: string): string => tone(c, clamp(0.84 - lch(c)[0], 0, 0.12));

/** The item properties one shape gets. u is the frame's short side / 720, kind says what it is part of. */
export function coat(
  look: Look,
  pal: Palette,
  c: string,
  u: number,
  kind: 'thing' | 'back' | 'line',
  lw = 0,
): Record<string, unknown> {
  const s: Record<string, unknown> = {},
    line = look.line * 5 * u,
    back = kind === 'back';
  if (kind === 'line') {
    Object.assign(s, {
      fillColor: 'transparent',
      strokeColor: c,
      strokeWidth: lw,
      strokeCap: 'round',
      strokeJoin: 'round',
    });
    if (look.fill === 'glow') Object.assign(s, { strokeColor: lit(c), shadowColor: c, shadowBlur: 16 * u });
    return s;
  }
  switch (look.fill) {
    case 'flat':
      s.fillColor = c;
      break;
    case 'soft':
      s.fillColor = `linear(160deg,${tone(c, 0.045)},${tone(c, -0.05)})`;
      break;
    case 'round':
      s.fillColor = back
        ? `linear(180deg,${tone(c, 0.04)},${tone(c, -0.05)})`
        : `radial(ellipse farthest-side at 36% 28%,${tone(c, 0.13)},${c} 48%,${tone(c, -0.13)})`;
      break;
    case 'gloss':
      s.fillColor = back
        ? `linear(180deg,${tone(c, 0.03)},${tone(c, -0.05)})`
        : `linear(105deg,${tone(c, -0.14)},${tone(c, 0.03)} 24%,${tone(c, 0.24, 0.7)} 38%,${c} 52%,${tone(c, -0.17)} 82%,${tone(c, 0.02)})`;
      break;
    case 'wash':
      s.fillColor = `radial(ellipse farthest-side at 40% 35%,${alpha(tone(c, 0.07), 0.92)},${alpha(c, 0.96)} 70%,${alpha(tone(c, -0.05), 1)})`;
      break;
    case 'line':
      s.fillColor = back ? alpha(c, 0.05) : blend(c, pal.low, 0.82);
      break;
    case 'glow':
      s.fillColor = back ? alpha(blend(c, pal.sky, 0.72), 0.35) : blend(c, pal.sky, 0.76);
      break;
    case 'jewel':
      s.fillColor = `radial(ellipse farthest-side at 50% 40%,${tone(c, 0.14)},${c} 60%,${tone(c, -0.12)})`;
      break;
  }
  if (line)
    Object.assign(s, {
      strokeWidth: line * (back ? 0.6 : 1),
      strokeJoin: 'round',
      strokeColor:
        look.fill === 'line'
          ? alpha(blend(c, '#ffffff', 0.45), back ? 0.3 : 0.95)
          : look.fill === 'glow'
            ? alpha(lit(c), back ? 0.35 : 1)
            : look.fill === 'wash'
              ? alpha(tone(c, -0.12), 0.5)
              : back
                ? blend(pal.ink, c, 0.45)
                : pal.ink,
    });
  if (look.fill === 'glow' && !back) Object.assign(s, { shadowColor: c, shadowBlur: 18 * u });
  else if (look.shadow)
    Object.assign(s, {
      shadowColor: `rgba(20,16,30,${(pal.dark ? 0.5 : 0.28) * look.shadow})`,
      shadowBlur: (back ? 16 : 9) * u,
      shadowOffsetX: 3 * u,
      shadowOffsetY: 5 * u,
    });
  return s;
}
