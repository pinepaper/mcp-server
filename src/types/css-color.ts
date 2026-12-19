/**
 * IS THIS A COLOUR? A string that is not one ("#notacolor") would otherwise be accepted on create and keyframe routes
 * and drawn black. Bogus easing names are refused at validation, and so are colours.
 *
 * A colour is: a hex (#rgb, #rgba, #rrggbb, #rrggbbaa); a CSS colour function (rgb, rgba, hsl, hsla, hwb, lab, lch,
 * oklab, oklch, color) with balanced parentheses; a CSS named colour; or transparent / none / currentcolor. Gradient
 * objects are not strings and are not judged here.
 */

const NAMED = new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown '
  + 'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod '
  + 'darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon '
  + 'darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray '
  + 'dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green '
  + 'greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon '
  + 'lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon '
  + 'lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta '
  + 'maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen '
  + 'mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab '
  + 'orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum '
  + 'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna '
  + 'silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet '
  + 'wheat white whitesmoke yellow yellowgreen transparent none currentcolor').split(' '));

const MAX_CSS_COLOR_LENGTH = 128;
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FN = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(([^()]+)\)$/i;

export function isCssColor(value: string): boolean {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v || v.length > MAX_CSS_COLOR_LENGTH) return false;
  if (HEX.test(v) || NAMED.has(v.toLowerCase())) return true;
  const m = FN.exec(v);
  return m !== null && m[1].trim().length > 0;
}

export const COLOR_ERROR_HINT = 'Use a hex colour (#rrggbb), rgb() / hsl(), or a CSS colour name.';

import { gradientStringProblem, isGradientString } from './gradient-shorthand.js';

/** Property keys whose string value must be a colour (or gradient shorthand for fill/stroke), on create, modify and keyframes. */
export const COLOR_PROPERTY_KEYS: ReadonlySet<string> = new Set([
  'color', 'fillColor', 'strokeColor', 'shadowColor', 'backgroundColor', 'textColor', 'outlineColor', 'glowColor',
]);

const GRADIENT_COLOR_KEYS: ReadonlySet<string> = new Set(['color', 'fillColor', 'strokeColor']);

/** "<key> "<value>" is not a colour" for each colour-keyed string in a properties record that is not one. */
export function colorProblems(props: Record<string, unknown> | undefined | null): string[] {
  if (!props || typeof props !== 'object') return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(props)) {
    if (COLOR_PROPERTY_KEYS.has(k) && typeof v === 'string') {
      if (isCssColor(v)) continue;
      if (GRADIENT_COLOR_KEYS.has(k) && isGradientString(v)) continue;
      const geometry = GRADIENT_COLOR_KEYS.has(k) ? gradientStringProblem(v) : null;
      out.push(geometry ? `${k} ${JSON.stringify(v)} was not drawn: ${geometry}` : `${k} ${JSON.stringify(v)} is not a colour, and the studio would draw it black. ${COLOR_ERROR_HINT}`);
    }
  }
  return out;
}

// ── Pure-TS CSS Color 4 OKLCH/OKLab gamut-mapped resolver (mirrors FxTool core/Oklch.js) ──
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linToSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const rgbTupleToHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, '0')).join('')}`;

function linToOklab(r: number, g: number, b: number): [number, number, number] {
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  ];
}

function oklabToLin(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

function gamutMapOklchToLin(l: number, c: number, h: number): [number, number, number] {
  const L = clamp01(l), C = Math.max(0, c);
  if (L <= 0) return [0, 0, 0];
  if (L >= 1) return [1, 1, 1];
  const hr = (h * Math.PI) / 180;
  const cosH = Math.cos(hr), sinH = Math.sin(hr);
  const inGamut = (t: [number, number, number]) => t.every((v) => v >= -1e-6 && v <= 1 + 1e-6);
  const direct = oklabToLin(L, C * cosH, C * sinH);
  if (inGamut(direct)) return direct.map(clamp01) as [number, number, number];
  let lo = 0, hi = C, best = direct.map(clamp01) as [number, number, number];
  for (let i = 0; i < 16 && hi - lo > 0.0001; i++) {
    const mid = (lo + hi) * 0.5;
    const trial = oklabToLin(L, mid * cosH, mid * sinH);
    if (inGamut(trial)) {
      best = trial.map(clamp01) as [number, number, number];
      lo = mid;
      continue;
    }
    const clipped = trial.map(clamp01) as [number, number, number];
    const [cl, ca, cb] = linToOklab(clipped[0], clipped[1], clipped[2]);
    const e = Math.hypot(L - cl, mid * cosH - ca, mid * sinH - cb);
    best = clipped;
    if (e < 0.02) break;
    hi = mid;
  }
  return best;
}

function parsePctOrNum(raw: string, pctScale: number): number {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'none') return 0;
  return s.endsWith('%') ? (parseFloat(s.slice(0, -1)) / 100) * pctScale : parseFloat(s);
}

function parseHue(raw: string): number {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'none') return 0;
  let n: number;
  if (s.endsWith('deg')) n = parseFloat(s.slice(0, -3));
  else if (s.endsWith('rad')) n = (parseFloat(s.slice(0, -3)) * 180) / Math.PI;
  else if (s.endsWith('grad')) n = parseFloat(s.slice(0, -4)) * 0.9;
  else if (s.endsWith('turn')) n = parseFloat(s.slice(0, -4)) * 360;
  else n = parseFloat(s);
  return Number.isFinite(n) ? ((n % 360) + 360) % 360 : NaN;
}

function oklchTupleToCss(l: number, c: number, h: number, a = 1): string {
  const [lr, lg, lb] = gamutMapOklchToLin(l, c, h);
  const r = linToSrgb(lr), g = linToSrgb(lg), b = linToSrgb(lb);
  if (a >= 0.999) return rgbTupleToHex(r, g, b);
  return `rgba(${Math.round(clamp01(r) * 255)},${Math.round(clamp01(g) * 255)},${Math.round(clamp01(b) * 255)},${Math.round(clamp01(a) * 1000) / 1000})`;
}

function parseToOklchTuple(color: string): { l: number; c: number; h: number; a: number } | null {
  const s = color.trim();
  const mLch = s.match(/^oklch\(\s*([^\s/,]+)\s+([^\s/,]+)\s+([^\s/,]+)(?:\s*\/\s*([^\s)]+))?\s*\)$/i);
  if (mLch) {
    const l = parsePctOrNum(mLch[1]!, 1), c = parsePctOrNum(mLch[2]!, 0.4), h = parseHue(mLch[3]!);
    const a = mLch[4] ? clamp01(parsePctOrNum(mLch[4], 1)) : 1;
    if ([l, c, h, a].every(Number.isFinite)) return { l: clamp01(l), c: Math.max(0, c), h, a };
  }
  const mLab = s.match(/^oklab\(\s*([^\s/,]+)\s+([^\s/,]+)\s+([^\s/,]+)(?:\s*\/\s*([^\s)]+))?\s*\)$/i);
  if (mLab) {
    const l = parsePctOrNum(mLab[1]!, 1), av = parsePctOrNum(mLab[2]!, 0.4), bv = parsePctOrNum(mLab[3]!, 0.4);
    const a = mLab[4] ? clamp01(parsePctOrNum(mLab[4], 1)) : 1;
    if ([l, av, bv, a].every(Number.isFinite)) {
      const c = Math.hypot(av, bv);
      const h = ((Math.atan2(bv, av) * 180) / Math.PI + 360) % 360;
      return { l: clamp01(l), c, h, a };
    }
  }
  const hMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hMatch) {
    let hx = hMatch[1]!;
    if (hx.length === 3) hx = hx[0]! + hx[0]! + hx[1]! + hx[1]! + hx[2]! + hx[2]!;
    const r = parseInt(hx.slice(0, 2), 16) / 255;
    const g = parseInt(hx.slice(2, 4), 16) / 255;
    const b = parseInt(hx.slice(4, 6), 16) / 255;
    const a = hx.length === 8 ? parseInt(hx.slice(6, 8), 16) / 255 : 1;
    const [L, av, bv] = linToOklab(srgbToLin(r), srgbToLin(g), srgbToLin(b));
    return { l: L, c: Math.hypot(av, bv), h: ((Math.atan2(bv, av) * 180) / Math.PI + 360) % 360, a };
  }
  return null;
}

/** Resolve oklch(...)/oklab(...) to gamut-mapped sRGB hex/rgba; leave all other strings untouched. */
export function resolveOklchColor(value: string): string {
  if (typeof value !== 'string' || !/^\s*okl(?:ch|ab)\(/i.test(value)) return value;
  const t = parseToOklchTuple(value);
  return t ? oklchTupleToCss(t.l, t.c, t.h, t.a) : value;
}

/** Subdivide gradient stops in OKLCH space ONLY when at least one stop uses oklch()/oklab(). */
export function expandOklchStops<T extends { color: string; offset: number }>(stops: T[], stepsPerSeg = 4): Array<{ color: string; offset: number }> {
  if (!stops.some((st) => /^\s*okl(?:ch|ab)\(/i.test(st.color))) return stops;
  const out: Array<{ color: string; offset: number }> = [];
  const GRAY = 1e-4;
  for (let i = 0; i < stops.length; i++) {
    const cur = stops[i]!;
    const curT = parseToOklchTuple(cur.color);
    out.push({ color: resolveOklchColor(cur.color), offset: cur.offset });
    if (i < stops.length - 1) {
      const nxt = stops[i + 1]!;
      const nxtT = parseToOklchTuple(nxt.color);
      if (curT && nxtT && stepsPerSeg > 0 && nxt.offset > cur.offset) {
        const dh = ((nxtT.h - curT.h + 540) % 360) - 180;
        for (let k = 1; k <= stepsPerSeg; k++) {
          const u = k / (stepsPerSeg + 1);
          const h = curT.c < GRAY && nxtT.c < GRAY ? 0 : curT.c < GRAY ? nxtT.h : nxtT.c < GRAY ? curT.h : (curT.h + dh * u + 360) % 360;
          out.push({
            color: oklchTupleToCss(curT.l + (nxtT.l - curT.l) * u, curT.c + (nxtT.c - curT.c) * u, h, curT.a + (nxtT.a - curT.a) * u),
            offset: Number((cur.offset + (nxt.offset - cur.offset) * u).toFixed(4)),
          });
        }
      }
    }
  }
  return out;
}
