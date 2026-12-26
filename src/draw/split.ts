/**
 * A drawing cut into its natural parts, so that a person can pick one and move, resize, turn or hide it.
 *
 * A drawing is code that paints a frame, and has no objects in it. But it is written in statements, and one statement of draw() is
 * nearly always one thing: `flightView(ctx,t)`, `say("Open until 10",...)`, a loop that paints the stars. So a mark is set before each
 * statement, and the sealed worker knows by it which part is painting (sandbox.ts). The code itself stays as it was written.
 *
 * Only places that are sure to begin a statement are marked. What cannot be told apart safely stays one part with what comes before it.
 */
import { DRAW_FONTS } from './fonts.js';
import { quotedIn, said, type Quoted } from './source.js';

export interface Segment { /** What a change is kept under: the function it calls and which one of those it is. */ key: string; name: string; start: number; end: number }
/** What a person changed about a part. cx, cy: the point it is resized and turned about. */
export interface PartChange { dx?: number; dy?: number; scale?: number; rot?: number; hide?: boolean; name?: string; cx?: number; cy?: number;
  /** Colours this part alone is painted in: the drawing's own, and what stands for it. */ colours?: Record<string, string> }

const MAX_SEGMENTS = 120;
/** Fewer than this in draw() itself, and the functions it hands a whole scene to are cut as well. */
const FEW = 5;
const BLOCK_WORD = /^(if|for|while|switch|try|function|class|do)\b/;

/** The same text with strings, comments and regular expressions blanked, so that a bracket in it is a bracket of the code. */
function bare(source: string, quotes: readonly Quoted[]): string {
  const c = source.split('');
  const blank = (a: number, b: number) => { for (let i = a; i < b; i++) if (c[i] !== '\n') c[i] = ' '; };
  for (const q of quotes) blank(q.start, q.end);
  const text = c.join('');
  for (let i = text.indexOf('/'), open = true; i >= 0; ) {
    let end = i + 1;
    if (text[i + 1] === '/') { const line = text.indexOf('\n', i); end = line < 0 ? text.length : line; blank(i, end); }
    else if (text[i + 1] === '*' && open) { const shut = text.indexOf('*/', i + 2); if (shut < 0) open = false; else { end = shut + 2; blank(i, end); } }
    i = text.indexOf('/', end);
  }
  return c.join('');
}
/** A name as a pattern that finds just that name. */
export const asPattern = (name: string): string => name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/** Where the body of `function name(` or `name = (...) =>` { ... } stands: just after its brace, and at its closing one. */
function bodyOf(code: string, name: string): [number, number] | null {
  const safe = asPattern(name);
  const m = new RegExp(`(?:\\bfunction\\s+${safe}\\s*\\(|\\b(?:const|let|var)\\s+${safe}\\s*=\\s*(?:function\\s*[\\w$]*\\s*)?\\()`).exec(code);
  if (!m) return null;
  let i = m.index + m[0].length, depth = 1;
  for (; i < code.length && depth; i++) { if (code[i] === '(') depth++; else if (code[i] === ')') depth--; }
  const rest = /^\s*(?:=>\s*)?\{/.exec(code.slice(i, i + 200));
  if (!rest) return null;
  const from = i + rest[0].length;
  const end = closing(code, from);
  return end < 0 ? null : [from, end];
}
function closing(code: string, from: number): number {
  let depth = 1;
  for (let i = from; i < code.length; i++) { const c = code[i]; if (c === '{' || c === '(' || c === '[') depth++; else if (c === '}' || c === ')' || c === ']') { if (--depth === 0) return i; } }
  return -1;
}

/** One statement. `inside`: those of the branches of an if, which are looked at one by one. */
interface Statement { start: number; end: number; inside?: Statement[][] }

function statements(code: string, from: number, to: number, level = 0): Statement[] {
  const out: Statement[] = [];
  let i = from;
  while (i < to) {
    while (i < to && /[\s;]/.test(code[i]!)) i++;
    if (i >= to) break;
    const start = i, block = BLOCK_WORD.test(code.slice(i, i + 9));
    if (level < 4 && /^if\b/.test(code.slice(i, i + 3))) {
      const whole = branches(code, i, to, level);
      if (whole) { out.push(whole); i = whole.end; continue; }
    }
    let depth = 0;
    for (; i < to; i++) {
      const c = code[i]!;
      if (c === '(' || c === '[' || c === '{') { depth++; continue; }
      if (c === ')' || c === ']' || c === '}') {
        depth--;
        if (c === '}' && depth === 0 && block && !/^\s*(else|catch|finally|while)\b/.test(code.slice(i + 1, i + 60))) { i++; break; }
        continue;
      }
      if (c === ';' && depth === 0 && !/^\s*else\b/.test(code.slice(i + 1, i + 40))) { i++; break; }
    }
    out.push({ start, end: i });
  }
  return out;
}
/** An if whose branches all stand in braces: what is in them. Null for any other. */
function branches(code: string, start: number, to: number, level: number): Statement | null {
  const inside: Statement[][] = [];
  let i = start;
  for (;;) {
    const head = /^(?:else\s+)?if\s*\(/.exec(code.slice(i, i + 40));
    if (head) { const shut = closing(code, i + head[0].length); if (shut < 0) return null; i = shut + 1; }
    else if (/^else\b/.test(code.slice(i, i + 5))) i += 4;
    else return null;
    const brace = /^\s*\{/.exec(code.slice(i, i + 60));
    if (!brace) return null;
    const a = i + brace[0].length, b = closing(code, a);
    if (b < 0 || b >= to) return null;
    inside.push(statements(code, a, b, level + 1));
    i = b + 1;
    const next = /^\s*(?=else\b)/.exec(code.slice(i, i + 60));
    if (!next) return { start, end: i, inside };
    i += next[0].length;
  }
}

const DEFINES = /^(?:function\b|(?:const|let|var)\s+[\w$]+\s*=\s*(?:function\b|\([^()]*\)\s*=>|[\w$]+\s*=>))/;
const HELPERS: Readonly<Record<string, string>> = { disc: 'Circle', oval: 'Oval', box: 'Box', poly: 'Shape', line: 'Line', glow: 'Glow', say: 'Words' };
const CANVAS: Readonly<Record<string, string>> = { fill: 'Shape', stroke: 'Line', fillRect: 'Colour area', strokeRect: 'Frame', fillText: 'Words', strokeText: 'Words', drawImage: 'Picture', putImageData: 'Picture' };
const CALL = /(?<![\w$])((?:[A-Za-z_$][\w$]*\.)?)([A-Za-z_$][\w$]*)\s*\(/g;

/** The functions of the drawing that paint, by themselves or through another: a statement that calls one is a part. */
function painters(code: string): Map<string, string> {
  const out = new Map<string, string>(Object.entries(HELPERS)), own = new Map<string, string>();
  for (const m of code.matchAll(/(?<![\w$.])(?:function\s+([A-Za-z_$][\w$]*)\s*\(|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:function\b|\([^()]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>|(shader)\s*\())/g)) {
    const name = m[1] ?? m[2]!;
    if (m[3]) { out.set(name, '3D'); continue; }
    if (name === 'draw') continue;
    const body = bodyOf(code, name), at = m.index + m[0].length;
    own.set(name, body ? code.slice(body[0], body[1]) : code.slice(at, code.indexOf('\n', at) < 0 ? undefined : code.indexOf('\n', at)));
  }
  for (let again = true, n = 0; again && n < 12; n++) {
    again = false;
    for (const [name, body] of own) if (!out.has(name) && painted(body, out).length) { out.set(name, words(name)); again = true; }
  }
  return out;
}
const words = (name: string): string => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_$]+/g, ' ').trim();
/** What a piece of code paints with, in order: `[name called, what to call it]`. */
function painted(text: string, known: ReadonlyMap<string, string>): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const m of text.matchAll(CALL)) {
    const on = m[1] !== '', name = m[2]!;
    if (on && Object.hasOwn(CANVAS, name)) out.push([name, CANVAS[name]!]);
    else if (!on && known.has(name)) out.push([name, known.get(name)!]);
  }
  return out;
}

const SETTING = /^#|^rgba?\(|^hsla?\(|px\b|^(center|left|right|start|end|middle|round|butt|square|top|bottom|alphabetic|hanging|bold|normal|italic|source-over|lighter|multiply|screen|overlay|destination-\w+|none)$|\$\{|\.(png|jpe?g|svg|webp)$/i;

/** Cuts a drawing. `marked` is the drawing with a mark before each part; it has the same lines. */
export function splitDrawing(source: string): { segments: Segment[]; marked: string } {
  const quotes = quotedIn(source), code = bare(source, quotes), main = bodyOf(code, 'draw');
  if (!main) return { segments: [], marked: source };
  const known = painters(code), spans: Array<[number, number]> = [];
  const walk = (list: readonly Statement[]): void => {
    // What only sets something, or begins a path, goes with the next thing that is painted.
    let pending = -1, path = false, last: [number, number] | null = null;
    for (const st of list) {
      const text = code.slice(st.start, st.end), paints = painted(text, known), opens = /\.beginPath\s*\(/.test(text);
      if (st.inside && paints.length && !path) { for (const branch of st.inside) walk(branch); pending = -1; last = null; continue; }
      // A function written inside draw() paints when it is called, not here.
      if (DEFINES.test(text)) continue;
      // fill() and then stroke() are one shape: the second has no path of its own.
      const goesOn = /^[\w$]+\.(fill|stroke)\s*\(\s*\)/.test(text) && !path && last;
      if (goesOn) { last![1] = st.end; pending = -1; continue; }
      if (!paints.length) { if (pending < 0) pending = st.start; if (opens) path = true; continue; }
      last = [pending < 0 ? st.start : pending, st.end]; spans.push(last);
      pending = -1; path = false;
    }
  };
  walk(statements(code, main[0], main[1]));
  // draw() that only says scene1(), scene2(): what they paint are the parts.
  if (spans.length < FEW) {
    for (const [a, b] of [...spans]) {
      const called = painted(code.slice(a, b), known).map(([n]) => n).filter((n) => !Object.hasOwn(HELPERS, n) && !Object.hasOwn(CANVAS, n));
      const name = called.length === 1 ? called[0]! : '', inner = name ? bodyOf(code, name) : null;
      if (!inner || code.split(new RegExp(`(?<![\\w$.])${asPattern(name)}\\s*\\(`)).length > 3) continue;
      const before = spans.length;
      walk(statements(code, inner[0], inner[1]));
      if (spans.length - before < 2) spans.length = before;
    }
  }
  spans.sort((p, q) => p[0] - q[0]);
  const keys = new Map<string, number>(), names = new Map<string, number>(), segments: Segment[] = [];
  for (const [start, end] of spans.slice(0, MAX_SEGMENTS)) {
    const by = painted(code.slice(start, end), known), own = by.find(([n]) => !Object.hasOwn(HELPERS, n) && !Object.hasOwn(CANVAS, n)), [fn, what] = own ?? by[0]!;
    const n = (keys.get(fn) ?? 0) + 1; keys.set(fn, n);
    const texts = quotes.filter((q) => q.start >= start && q.end <= end).map((q) => said(source.slice(q.start, q.end)).replace(/\s+/g, ' ').trim()).filter((t) => /\p{L}{2,}|\d/u.test(t) && !SETTING.test(t) && !DRAW_FONTS[t]);
    // A comment just before it is the name its writer gave it.
    const note = /(?:^|\n)[ \t]*\/\/[ \t]*([^\n]{2,60})\n[ \t]*$/.exec(source.slice(Math.max(0, start - 110), start))?.[1]?.replace(/[-=*_─]{2,}/g, '').split(/[:(;,.]/)[0]!.trim();
    const shortest = what.length < 3 || what === 'Words', called = what.length < 3 ? 'Shape' : what;
    let name = note && /\p{L}{2}/u.test(note) ? note : texts.length && (shortest || (own && texts.length < 5 && /^(head|title|label|caption|text|txt|word|headline|line)/i.test(fn))) ? texts.join(' ') : called;
    name = (name.charAt(0).toUpperCase() + name.slice(1)).replace(/\s+/g, ' ').slice(0, 48).trim() || 'Part';
    if (segments.length === 0 && /^(fillRect|box)$/.test(fn) && !note) name = 'Page colour';
    const twice = (names.get(name) ?? 0) + 1; names.set(name, twice);
    segments.push({ key: `${fn}#${n}`, name: twice > 1 ? `${name} ${twice}` : name, start, end });
  }
  let marked = '', from = 0;
  segments.forEach((s, i) => { marked += `${source.slice(from, s.start)}__part(${i});`; from = s.start; });
  return { segments, marked: marked + source.slice(from) };
}

/** The changes a kept drawing carries, by the place of the part in it. One whose part is no longer there is left out. */
export function changesByPlace(segments: readonly Segment[], parts: Readonly<Record<string, PartChange>> | undefined): Record<number, PartChange> {
  const out: Record<number, PartChange> = {};
  for (const [key, c] of Object.entries(parts ?? {})) { const i = segments.findIndex((s) => s.key === key); if (i >= 0 && alters(c)) out[i] = c; }
  return out;
}
/** Whether a change does anything to the picture; a new name alone does not. */
export const alters = (c: PartChange): boolean => !!(c.dx || c.dy || c.rot || c.hide || c.colours || (c.scale !== undefined && c.scale !== 1));

/** A colour as code writes one: #1C1C1C, rgb(28,28,28), hsla(0 0% 10% / .5). */
export const PLAIN_COLOUR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/a-z-]{1,60}\))$/i;
const within = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v * 1000) / 1000)) : undefined);
/** Part changes as they may be: from a file or a page, so read field by field. */
export function readParts(value: unknown): Record<string, PartChange> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, PartChange> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>).slice(0, MAX_SEGMENTS)) {
    if (!/^[\w$.]{1,80}#\d{1,3}$/.test(key) || !v || typeof v !== 'object') continue;
    const o = v as Record<string, unknown>, c: PartChange = {};
    for (const k of ['dx', 'dy', 'cx', 'cy'] as const) { const n = within(o[k], -20000, 20000); if (n !== undefined) c[k] = n; }
    const scale = within(o.scale, 0.05, 20), rot = within(o.rot, -3600, 3600);
    if (scale !== undefined) c.scale = scale;
    if (rot !== undefined) c.rot = rot;
    if (o.hide === true) c.hide = true;
    if (typeof o.name === 'string' && o.name.trim()) c.name = o.name.replace(/[\r\n\u2028\u2029]/g, ' ').trim().slice(0, 48);
    if (o.colours && typeof o.colours === 'object') {
      const pairs = Object.entries(o.colours as Record<string, unknown>).filter((e): e is [string, string] => PLAIN_COLOUR.test(e[0]) && typeof e[1] === 'string' && PLAIN_COLOUR.test(e[1]) && e[0] !== e[1]).slice(0, 24);
      if (pairs.length) c.colours = Object.fromEntries(pairs);
    }
    if (Object.keys(c).length) out[key] = c;
  }
  return Object.keys(out).length ? out : undefined;
}
