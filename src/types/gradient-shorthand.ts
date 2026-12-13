/**
 * Compact CSS-style gradient shorthand parser:
 *   "linear(180deg, #090d1f, #1e1b4b 52%, #311035)"
 *   "linear-gradient(to right, #f59e0b 0%, #78350f 100%)"
 *   "radial(#fde68a, #f59e0b 60%, transparent)"
 *
 * Designed to avoid nested quantifiers / ReDoS: strictly bounded length and
 * single-pass linear scanning with paren depth tracking (so rgb()/rgba()/hsl()
 * commas inside stops never split arguments prematurely).
 */

import { isCssColor } from './css-color.js';

export const MAX_GRADIENT_STRING_LENGTH = 512;

export interface ParsedGradientStop {
  color: string;
  offset: number;
}

export type RadialExtent = 'closest-side' | 'closest-corner' | 'farthest-side' | 'farthest-corner';

/** One coordinate of a radial centre: a fraction of the item's box ('%', 0..100 and beyond) or pixels from its left/top edge ('px'). */
export interface RadialCoordinate {
  unit: '%' | 'px';
  value: number;
}

/**
 * The geometry of a radial shorthand ("radial(circle at top left, ...)"): with a prefix and no shape, the shape is an
 * ellipse (as CSS); with no "at", the centre of the item's box (as CSS). With no extent it is farthest-side, NOT CSS's
 * farthest-corner: the ring then reaches the item's own edges, so "radial(ellipse, ...)" on any item fades exactly at the
 * edge, as these shorthands drew before their geometry was read. "circle" with no extent and no "at" is read as that same
 * item-fitted ring (as it was drawn before); "circle" is a true circle only together with an extent or a position.
 */
export interface ParsedRadialGeometry {
  shape: 'circle' | 'ellipse';
  extent: RadialExtent;
  at: { x: RadialCoordinate; y: RadialCoordinate };
}

export interface ParsedGradientShorthand {
  type: 'linear' | 'radial';
  angle?: number;
  stops: ParsedGradientStop[];
  /** Present only when a radial shorthand carried a shape, extent or "at <position>" prefix. */
  geometry?: ParsedRadialGeometry;
}

const DIRECTION_ANGLES: Readonly<Record<string, number>> = {
  'to top': 0,
  'to top right': 45,
  'to right top': 45,
  'to right': 90,
  'to bottom right': 135,
  'to right bottom': 135,
  'to bottom': 180,
  'to bottom left': 225,
  'to left bottom': 225,
  'to left': 270,
  'to top left': 315,
  'to left top': 315,
};

function splitTopLevelCommas(inner: string): string[] | null {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '(') {
      depth++;
      if (depth > 4) return null;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return null;
    } else if (ch === ',' && depth === 0) {
      parts.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (depth !== 0) return null;
  parts.push(inner.slice(start).trim());
  return parts;
}

function parseAngleToken(token: string): number | null {
  const lower = token.toLowerCase().replace(/\s+/g, ' ').trim();
  if (lower in DIRECTION_ANGLES) return DIRECTION_ANGLES[lower]!;
  if (lower.endsWith('deg')) {
    const numStr = lower.slice(0, -3).trim();
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(numStr)) {
      const val = Number(numStr);
      if (Number.isFinite(val)) return val;
    }
  }
  return null;
}

const RADIAL_EXTENTS: ReadonlySet<string> = new Set(['closest-side', 'closest-corner', 'farthest-side', 'farthest-corner']);
const RADIAL_POS_KEYWORDS: ReadonlySet<string> = new Set(['left', 'right', 'top', 'bottom', 'center']);
const RADIAL_LENGTH = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:%|px)?$/;
const RADIAL_GEOMETRY_HINT =
  'A radial prefix is [circle | ellipse] [closest-side | closest-corner | farthest-side | farthest-corner] [at <x> [<y>]], with x and y as left / center / right, top / center / bottom, a percentage or pixels (e.g. "radial(circle at top left, #fde68a, #111827)").';

function isRadialGeometryWord(w: string): boolean {
  return w === 'circle' || w === 'ellipse' || w === 'at' || RADIAL_EXTENTS.has(w) || RADIAL_POS_KEYWORDS.has(w) || RADIAL_LENGTH.test(w);
}

function radialCoordinate(w: string): RadialCoordinate | string {
  if (w === 'left' || w === 'top') return { unit: '%', value: 0 };
  if (w === 'center') return { unit: '%', value: 50 };
  if (w === 'right' || w === 'bottom') return { unit: '%', value: 100 };
  const n = Number(w.endsWith('%') ? w.slice(0, -1) : w.endsWith('px') ? w.slice(0, -2) : w);
  if (!Number.isFinite(n)) return `the position "${w}" is too large to draw.`;
  if (w.endsWith('%')) return { unit: '%', value: n };
  if (w.endsWith('px')) return { unit: 'px', value: n };
  if (n === 0) return { unit: 'px', value: 0 };
  return `the position "${w}" has no unit, so it could mean pixels or a percentage: give "${w}px" or "${w}%".`;
}

/** "at" with one or two values, CSS's two-value <position>: keywords may come in either order ("top left"). */
function radialPosition(pos: string[]): { x: RadialCoordinate; y: RadialCoordinate } | string {
  const center: RadialCoordinate = { unit: '%', value: 50 };
  if (pos.length === 0) return '"at" needs a position after it.';
  if (pos.length > 2) return `"at ${pos.join(' ')}" has ${pos.length} values; this shorthand reads one or two (x then y, or two keywords in either order).`;
  if (pos.length === 1) {
    const w = pos[0]!;
    const c = radialCoordinate(w);
    if (typeof c === 'string') return c;
    return w === 'top' || w === 'bottom' ? { x: center, y: c } : { x: c, y: center };
  }
  let [a, b] = pos as [string, string];
  const vertical = (w: string) => w === 'top' || w === 'bottom';
  const horizontal = (w: string) => w === 'left' || w === 'right';
  if (vertical(a) || horizontal(b)) {
    if (!RADIAL_POS_KEYWORDS.has(a) || !RADIAL_POS_KEYWORDS.has(b)) {
      return `"at ${a} ${b}" is not a position: put the horizontal value first ("at 30% top" is not read; "at left 30%" or "at top left" is).`;
    }
    [a, b] = [b, a];
  }
  if (vertical(a) || horizontal(b)) return `"at ${pos.join(' ')}" is not a position: it names the same side twice.`;
  const x = radialCoordinate(a);
  if (typeof x === 'string') return x;
  const y = radialCoordinate(b);
  if (typeof y === 'string') return y;
  return { x, y };
}

/**
 * The geometry prefix of a radial shorthand, read in one pass over at most a few words (no nested quantifiers).
 * Returns null when the token is not geometry at all (so the caller reads it as a colour stop), the geometry when
 * every part can be drawn, or the reason when the token is geometry this shorthand cannot draw: it is refused by
 * name, never dropped.
 */
const RADIAL_PCT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%$/;

function parseRadialPrefix(token: string): { geometry: ParsedRadialGeometry } | { error: string } | null {
  const words = token.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 8 || !words.every(isRadialGeometryWord)) return null;
  const hasAtKeyword = words.includes('at');
  let shape: 'circle' | 'ellipse' | undefined;
  let extent: RadialExtent | undefined;
  let implicitPosWords: string[] | null = null;
  let i = 0;
  for (; i < words.length && words[i] !== 'at'; i++) {
    const w = words[i]!;
    if (w === 'circle' || w === 'ellipse') {
      if (shape) return { error: `the radial prefix "${token.trim()}" names its shape twice. ${RADIAL_GEOMETRY_HINT}` };
      shape = w;
    } else if (RADIAL_EXTENTS.has(w)) {
      if (extent) return { error: `the radial prefix "${token.trim()}" names its size twice. ${RADIAL_GEOMETRY_HINT}` };
      extent = w as RadialExtent;
    } else {
      const rem = !hasAtKeyword ? words.slice(i) : null;
      if (rem && rem.length >= 1 && rem.length <= 2 && rem.every((rw) => RADIAL_PCT.test(rw) || RADIAL_POS_KEYWORDS.has(rw))) {
        implicitPosWords = rem;
        break;
      }
      if (RADIAL_LENGTH.test(w)) {
        return { error: `the radial prefix "${token.trim()}" gives an explicit size ("${w}"), which this shorthand cannot draw; use closest-side, closest-corner, farthest-side or farthest-corner, or a gradient object with origin and destination. ${RADIAL_GEOMETRY_HINT}` };
      }
      return { error: `the radial prefix "${token.trim()}" has the position "${w}" without "at" before it. ${RADIAL_GEOMETRY_HINT}` };
    }
  }
  let at: { x: RadialCoordinate; y: RadialCoordinate } = { x: { unit: '%', value: 50 }, y: { unit: '%', value: 50 } };
  const posWords = implicitPosWords ?? (i < words.length ? words.slice(i + 1) : null);
  if (posWords) {
    const p = radialPosition(posWords);
    if (typeof p === 'string') return { error: `in the radial prefix "${token.trim()}", ${p} ${RADIAL_GEOMETRY_HINT}` };
    at = p;
  }
  // "circle" with neither an extent nor "at" (the server's own "radial(circle, #a, #b)" idiom) keeps the item-fitted ring
  // it has always drawn: honouring the word alone would make the ring a circle of the box's long side, which on any
  // non-square item or background stops short of the short edges and leaves a hard rim. "circle" is honoured together
  // with an extent or a position.
  const fitted = shape === 'circle' && !extent && !posWords;
  return { geometry: { shape: fitted ? 'ellipse' : shape ?? 'ellipse', extent: extent ?? 'farthest-side', at } };
}

function parseStopToken(token: string): { color: string; offset: number | null } | null {
  if (!token) return null;
  // Find the last top-level space (outside rgb(...)/hsl(...)) to separate optional stop offset.
  let depth = 0;
  let lastSpace = -1;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if ((ch === ' ' || ch === '\t') && depth === 0) lastSpace = i;
  }
  if (lastSpace > 0) {
    const maybeOffset = token.slice(lastSpace + 1).trim();
    const maybeColor = token.slice(0, lastSpace).trim();
    if (maybeOffset.endsWith('%')) {
      const nStr = maybeOffset.slice(0, -1);
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(nStr)) {
        const pct = Number(nStr) / 100;
        if (pct >= 0 && pct <= 1 && isCssColor(maybeColor)) {
          return { color: maybeColor, offset: Math.round(pct * 10000) / 10000 };
        }
      }
    } else if (/^(?:0(?:\.\d+)?|1(?:\.0+)?|\.\d+)$/.test(maybeOffset)) {
      const f = Number(maybeOffset);
      if (f >= 0 && f <= 1 && isCssColor(maybeColor)) {
        return { color: maybeColor, offset: f };
      }
    }
  }
  return isCssColor(token) ? { color: token, offset: null } : null;
}

function parseGradientDetailed(value: string): { gradient: ParsedGradientShorthand } | { error: string } | null {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s || s.length > MAX_GRADIENT_STRING_LENGTH || !s.endsWith(')')) return null;

  const lower = s.toLowerCase();
  let type: 'linear' | 'radial' | null = null;
  let openIdx = -1;
  for (const [prefix, kind] of [
    ['linear-gradient(', 'linear'],
    ['linear(', 'linear'],
    ['radial-gradient(', 'radial'],
    ['radial(', 'radial'],
  ] as const) {
    if (lower.startsWith(prefix)) {
      type = kind;
      openIdx = prefix.length;
      break;
    }
  }
  if (!type || openIdx < 0) return null;

  const inner = s.slice(openIdx, -1).trim();
  if (!inner) return null;
  const parts = splitTopLevelCommas(inner);
  if (!parts || parts.length < 2) return null;

  let angle: number | undefined;
  let geometry: ParsedRadialGeometry | undefined;
  let stopStart = 0;
  if (type === 'linear') {
    const parsedAngle = parseAngleToken(parts[0]!);
    if (parsedAngle !== null) {
      angle = parsedAngle;
      stopStart = 1;
    }
  } else if (type === 'radial' && parseStopToken(parts[0]!) === null) {
    const prefix = parseRadialPrefix(parts[0]!);
    if (prefix && 'error' in prefix) return prefix;
    if (prefix) {
      if (parts.length < 3) return { error: `the radial shorthand ${JSON.stringify(s)} has a geometry prefix but fewer than 2 colour stops after it.` };
      geometry = prefix.geometry;
      stopStart = 1;
    }
  }

  const rawStops = parts.slice(stopStart);
  if (rawStops.length < 2) return null;

  const stops: ParsedGradientStop[] = [];
  const n = rawStops.length;
  for (let i = 0; i < n; i++) {
    const st = parseStopToken(rawStops[i]!);
    if (!st) return null;
    stops.push({
      color: st.color,
      offset: st.offset ?? Number((i / (n - 1)).toFixed(4)),
    });
  }

  return { gradient: { type, ...(angle !== undefined ? { angle } : {}), stops, ...(geometry ? { geometry } : {}) } };
}

/**
 * Parse a compact CSS-like gradient shorthand string into structured gradient data,
 * or return `null` if the string is not a valid gradient shorthand.
 */
export function parseGradientString(value: string): ParsedGradientShorthand | null {
  const r = parseGradientDetailed(value);
  return r && 'gradient' in r ? r.gradient : null;
}

/**
 * Why a radial shorthand's geometry cannot be drawn ("an explicit size", "a position with no unit", ...), so the
 * refusal names the part; null when the string is a drawable gradient or not a gradient shorthand at all.
 */
export function gradientStringProblem(value: string): string | null {
  const r = parseGradientDetailed(value);
  return r && 'error' in r ? r.error : null;
}

/** Fast check used in Zod schemas and colour validators. */
export function isGradientString(value: string): boolean {
  return parseGradientString(value) !== null;
}
