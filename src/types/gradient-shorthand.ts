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

export interface ParsedGradientShorthand {
  type: 'linear' | 'radial';
  angle?: number;
  stops: ParsedGradientStop[];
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

const RADIAL_EXTENTS = new Set(['closest-side', 'closest-corner', 'farthest-side', 'farthest-corner']);
const RADIAL_POS_KEYWORDS = new Set(['left', 'right', 'top', 'bottom', 'center']);

function isRadialPosToken(w: string): boolean {
  return RADIAL_POS_KEYWORDS.has(w) || /^[+-]?(?:\d+\.?\d*|\.\d+)(?:%|px)?$/.test(w);
}

/**
 * Validate CSS radial gradient geometry prefixes without nested quantifiers:
 * supports shape (circle|ellipse), extent keyword, and optional "at <x> [<y>]".
 */
function isRadialPrefixToken(token: string): boolean {
  const words = token.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 6) return false;
  let i = 0;
  let matched = false;
  if (words[i] === 'circle' || words[i] === 'ellipse') {
    matched = true;
    i++;
  }
  if (i < words.length && RADIAL_EXTENTS.has(words[i]!)) {
    matched = true;
    i++;
  }
  if (i < words.length && words[i] === 'at') {
    i++;
    if (i >= words.length || !isRadialPosToken(words[i]!)) return false;
    i++;
    if (i < words.length) {
      if (!isRadialPosToken(words[i]!)) return false;
      i++;
    }
    matched = true;
  }
  return matched && i === words.length;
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

/**
 * Parse a compact CSS-like gradient shorthand string into structured gradient data,
 * or return `null` if the string is not a valid gradient shorthand.
 */
export function parseGradientString(value: string): ParsedGradientShorthand | null {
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
  let stopStart = 0;
  if (type === 'linear') {
    const parsedAngle = parseAngleToken(parts[0]!);
    if (parsedAngle !== null) {
      angle = parsedAngle;
      stopStart = 1;
    }
  } else if (type === 'radial' && parts.length >= 3 && parseStopToken(parts[0]!) === null && isRadialPrefixToken(parts[0]!)) {
    stopStart = 1;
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

  return { type, ...(angle !== undefined ? { angle } : {}), stops };
}

/** Fast check used in Zod schemas and colour validators. */
export function isGradientString(value: string): boolean {
  return parseGradientString(value) !== null;
}
