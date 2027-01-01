/**
 * Reading a drawing's own text: which of it is a comment, which is a quoted string, and changing words and colours inside
 * the strings only. One pass over the text, so a long drawing costs no more than its length; nothing is run.
 */
import { DRAW_FONTS } from './fonts.js';
import { jsLiteral } from '../utils/js-literal.js';
import { readParts, type PartChange } from './split.js';

/** One quoted piece of the drawing. start..end is what stands between the quotes (or between the ${} of a template). */
export interface Quoted { start: number; end: number; quote: '"' | "'" | '`'; whole: boolean }

const BEFORE_REGEX = /[([{,;=:!&|?+\-*%<>~^]/;
const WORD_BEFORE_REGEX = /^(return|typeof|case|in|of|delete|void|throw|else|do|new)$/;

/** Every quoted piece, comments and regular expressions passed over. */
export function quotedIn(source: string): Quoted[] {
  const out: Quoted[] = [], n = source.length;
  // One entry per template being read: how many { are open inside its current ${ }.
  const templates: number[] = [];
  let i = 0, last = '', word = '';
  const template = (from: number, first: boolean) => {
    let j = from;
    for (; j < n; j++) {
      const c = source[j];
      if (c === '\\') { j++; continue; }
      if (c === '`') { out.push({ start: from, end: j, quote: '`', whole: first }); last = '`'; word = ''; return j + 1; }
      if (c === '$' && source[j + 1] === '{') { out.push({ start: from, end: j, quote: '`', whole: false }); templates.push(0); last = '{'; word = ''; return j + 2; }
    }
    return n;
  };
  while (i < n) {
    const c = source[i], d = source[i + 1];
    if (c === '/' && d === '/') { const e = source.indexOf('\n', i); i = e < 0 ? n : e; continue; }
    if (c === '/' && d === '*') { const e = source.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && source[j] !== c && source[j] !== '\n') j += source[j] === '\\' ? 2 : 1;
      if (source[j] === c) out.push({ start: i + 1, end: j, quote: c, whole: true });
      i = j + 1; last = c; word = ''; continue;
    }
    if (c === '`') { i = template(i + 1, true); continue; }
    if (c === '/' && (last === '' || BEFORE_REGEX.test(last) || WORD_BEFORE_REGEX.test(word))) {
      let j = i + 1, set = false;
      for (; j < n && source[j] !== '\n'; j++) {
        if (source[j] === '\\') j++;
        else if (source[j] === '[') set = true;
        else if (source[j] === ']') set = false;
        else if (source[j] === '/' && !set) break;
      }
      if (source[j] === '/') { i = j + 1; last = '/'; word = ''; continue; }
    }
    if (templates.length) {
      if (c === '{') templates[templates.length - 1]++;
      else if (c === '}') {
        if (templates[templates.length - 1] === 0) { templates.pop(); i = template(i + 1, false); continue; }
        templates[templates.length - 1]--;
      }
    }
    if (/[\w$]/.test(c)) {
      let j = i + 1;
      while (j < n && /[\w$]/.test(source[j])) j++;
      word = source.slice(i, j); last = 'a'; i = j; continue;
    }
    if (!/\s/.test(c)) { last = c; word = ''; }
    i++;
  }
  return out;
}

const PLAIN: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
/** What a quoted piece says once its escapes are read. */
export const said = (raw: string): string => raw.replace(/\\(?:u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4})|x([0-9a-f]{2})|\r?\n|([^]))/gi, (all, a, b, c, d) => {
  const hex = a ?? b ?? c;
  if (hex !== undefined) { const code = parseInt(hex, 16); return code > 0x10ffff ? all : String.fromCodePoint(code); }
  return d === undefined ? '' : PLAIN[d] ?? d;
});
/** The same words written so that they stay inside their quotes. */
const quoted = (text: string, quote: Quoted['quote']): string => {
  const safe = text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029').split(quote).join('\\' + quote);
  return quote === '`' ? safe.replace(/\$\{/g, '\\${') : safe;
};

const isHex = (s: string) => /^#[0-9a-f]{3,8}$/i.test(s);

/**
 * Puts new words and colours in place of old ones, in the drawing's strings only: its code is never touched. All at once, so
 * swapping two colours swaps them. A name is changed where it stands as whole words ("Fair" is not in "Fairness").
 */
export function changeText(source: string, change: Readonly<Record<string, string>>): { source: string; counts: Record<string, number> } {
  const { edits, counts } = wordEdits(source, change);
  return { source: withEdits(source, edits), counts };
}

interface Edit { start: number; end: number; to: string }
/** The text with each piece replaced where it stood; the pieces do not overlap. */
function withEdits(source: string, edits: ReadonlyArray<Edit>): string {
  let out = '', from = 0;
  for (const e of [...edits].sort((a, b) => a.start - b.start)) { out += source.slice(from, e.start) + e.to; from = e.end; }
  return out + source.slice(from);
}

function wordEdits(source: string, change: Readonly<Record<string, string>>, keep: ReadonlyArray<Edit> = []): { edits: Edit[]; counts: Record<string, number> } {
  const edits: Edit[] = [], names = Object.keys(change).filter(Boolean).sort((a, b) => b.length - a.length);
  const counts: Record<string, number> = Object.fromEntries(names.map((k) => [k, 0]));
  if (!names.length) return { edits, counts };
  const letter = '[\\p{L}\\p{N}_]';
  const one = (k: string) => {
    const text = k.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&').replace(/[a-f]/gi, (c) => (isHex(k) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c));
    return (new RegExp(`^${letter}`, 'u').test(k) ? `(?<!${letter})` : '') + text + (new RegExp(`${letter}$`, 'u').test(k) ? `(?!${letter})` : '');
  };
  const find = new RegExp(names.map((k) => `(${one(k).replace(/\\-/g, '\\x2d')})`).join('|'), 'gu');
  for (const q of quotedIn(source)) {
    if (keep.some((k) => k.start < q.end && q.start < k.end)) continue;
    let hit = false;
    const now = said(source.slice(q.start, q.end)).replace(find, (...m) => {
      const k = names[m.slice(1, names.length + 1).findIndex((g) => g !== undefined)];
      counts[k]++; hit = true;
      return change[k];
    });
    if (hit) edits.push({ start: q.start, end: q.end, to: quoted(now, q.quote) });
  }
  return { edits, counts };
}

/** Whether a piece of text can be a piece of code. A plain word or phrase never is, so a word that is not in the film cannot change its code. */
const isCode = (s: string): boolean => /[(){}[\]=;:,.'"`+*/<>|&?\n]/.test(s);

/**
 * All the changes of one call. Words and colours change in the drawing's strings. Anything else is a piece of its code, as it
 * stands in the file, and must be there exactly once, so nobody has to guess which one was meant. The code is found first, in
 * the drawing as it was, and what is put in its place is not changed again by the words of the same call.
 */
export function changeDrawing(source: string, change: Readonly<Record<string, string>>): { source: string; counts: Record<string, number> } | { error: string } {
  const inWords = wordEdits(source, change).counts, words: Record<string, string> = {}, counts: Record<string, number> = {};
  const absent: string[] = [], spans: Array<Edit & { key: string }> = [];
  for (const [key, to] of Object.entries(change)) {
    if (inWords[key]) { words[key] = to; continue; }
    const start = key && isCode(key) ? source.indexOf(key) : -1;
    if (start < 0) { absent.push(key); continue; }
    const times = source.split(key).length - 1;
    if (times > 1) return { error: `${JSON.stringify(key.slice(0, 120))} is in the drawing ${times} times: send more of the text round the one to change.` };
    spans.push({ start, end: start + key.length, key, to }); counts[key.length > 60 ? `${key.slice(0, 57)}...` : key] = 1;
  }
  if (absent.length) return { error: `Not in this drawing: ${absent.map((k) => JSON.stringify(k.slice(0, 200))).join(', ')}. Words and colours are found in its strings; code must be sent exactly as it stands, with a little of what is round it.` };
  spans.sort((a, b) => a.start - b.start);
  const clash = spans.find((s, i) => i > 0 && s.start < spans[i - 1]!.end);
  if (clash) return { error: `two changes meet at ${JSON.stringify(clash.key.slice(0, 120))}: send them as one.` };
  const made = wordEdits(source, words, spans);
  return { source: withEdits(source, [...spans, ...made.edits]), counts: { ...counts, ...made.counts } };
}

const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\([^)]{1,60}\)/gi;
const FAMILIES = new Set(Object.keys(DRAW_FONTS));
/** Whether a string is words a viewer reads, rather than a colour, a font, a setting or a file. */
const forViewers = (s: string): boolean => /[\p{L}$€£¥%]/u.test(s) && s.trim().length > 1 && !FAMILIES.has(s.trim()) && !/^\s*[a-z][\w-]*\s*$/.test(s)
  && !/^#|\b(rgb|hsl)a?\(|\d(px|deg)\b|\b(serif|sans-serif|monospace|system-ui)\b|^\s*px\b|\.(png|jpe?g|webp|gif|svg|avif)$|^(https?|data):/i.test(s);

/** The words and colours a drawing holds, each once, in the order it uses them. */
export function wordsAndColours(source: string): { words: string[]; colours: string[] } {
  const words = new Set<string>(), colours = new Set<string>();
  for (const q of quotedIn(source)) {
    const s = said(source.slice(q.start, q.end));
    for (const m of s.matchAll(COLOUR)) colours.add(m[0]);
    if (forViewers(s)) words.add(s.trim());
  }
  return { words: [...words].slice(0, 80), colours: [...colours].slice(0, 80) };
}

/** One word or colour where it stands in a drawing: `at` is where its quoted text starts. */
export interface Piece { at: number; end: number; text: string; kind: 'word' | 'colour';
  /** One small word, which may as well be a setting (`round`): it is a word if the drawing is seen to write it. */ maybe?: true }
/** Every word a viewer reads and every colour, at each place it stands. */
export function piecesOf(source: string): Piece[] {
  const out: Piece[] = [];
  for (const q of quotedIn(source)) {
    const text = said(source.slice(q.start, q.end));
    if (forViewers(text)) out.push({ at: q.start, end: q.end, text, kind: 'word' });
    else if (/^\s*[a-z][\w-]*\s*$/.test(text) && text.trim().length > 1) out.push({ at: q.start, end: q.end, text, kind: 'word', maybe: true });
    else for (const m of text.matchAll(COLOUR)) out.push({ at: q.start, end: q.end, text: m[0], kind: 'colour' });
  }
  return out;
}
/** Puts other words at one place only. Null when that place does not say `was` any more. */
export function changePiece(source: string, at: number, was: string, to: string): string | null {
  const q = quotedIn(source).find((x) => x.start === at);
  return q && said(source.slice(q.start, q.end)) === was ? source.slice(0, q.start) + quoted(to, q.quote) + source.slice(q.end) : null;
}

/** The pictures a drawing names as image("path"), where it is code: not in a comment, and not inside another string. */
export function picturesNamed(source: string): string[] {
  const names = quotedIn(source)
    .filter((q) => q.whole && /\bimage\(\s*$/.test(source.slice(Math.max(0, q.start - 40), q.start - 1)) && /^\s*\)/.test(source.slice(q.end + 1, q.end + 40)))
    .map((q) => said(source.slice(q.start, q.end)));
  return [...new Set(names.filter(Boolean))];
}

/** How a kept drawing was filmed. Its first line says so, as a comment, so the file is still a plain drawing. */
export interface Made { width: number; height: number; duration: number; fps: number; brand?: Brand; /** The film this one was changed from. */ from?: string; /** What a person moved, resized, turned, hid or named (split.ts), by part. */ parts?: Record<string, PartChange>; /** Optional shutter motion blur config for drawn videos. */ motionBlur?: { shutter: number; subframes: number }; /** The sound file the film was given, so the film made from it has it too. */ audio?: FilmSound }
export interface FilmSound { file: string; volume: number; start: number; loop: boolean }

/** The brand a drawing sees as `brand`: every role is there, filled from the ones the kit names. */
export interface Brand { name: string; colors: { primary: string; secondary: string; accent: string; background: string; text: string }; fonts: { heading: string; body: string }; logo?: string; motion?: string; radius?: number }
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function brandOf(kit: unknown): Brand | null {
  if (!isObj(kit) || !isObj(kit.colors) || typeof kit.colors.primary !== 'string') return null;
  const c = kit.colors, f = isObj(kit.fonts) ? kit.fonts : {};
  const one = (...v: unknown[]) => String(v.find((x) => typeof x === 'string' && x.trim())).slice(0, 80);
  const logo = typeof kit.logo === 'string' && kit.logo.trim() ? kit.logo.trim().slice(0, 200) : undefined;
  const motion = typeof kit.motion === 'string' && kit.motion.trim() ? kit.motion.trim().slice(0, 80) : undefined;
  const radius = typeof kit.radius === 'number' && Number.isFinite(kit.radius) && kit.radius >= 0 ? kit.radius : undefined;
  return {
    name: typeof kit.name === 'string' ? kit.name.slice(0, 80) : '',
    colors: { primary: one(c.primary), secondary: one(c.secondary, c.accent, c.primary), accent: one(c.accent, c.secondary, c.primary), background: one(c.background, '#ffffff'), text: one(c.text, '#111111') },
    fonts: { heading: one(f.heading, f.body, 'Poppins'), body: one(f.body, f.heading, 'Poppins') },
    ...(logo ? { logo } : {}),
    ...(motion ? { motion } : {}),
    ...(radius !== undefined ? { radius } : {}),
  };
}
/** Code with its comments taken out, in one pass: a comment that never ends takes the rest with it. */
function withoutComments(code: string): string {
  let out = '', from = 0;
  for (;;) {
    const line = code.indexOf('//', from), block = code.indexOf('/*', from);
    if (line < 0 && block < 0) return out + code.slice(from);
    const isLine = line >= 0 && (block < 0 || line < block), at = isLine ? line : block;
    const end = isLine ? code.indexOf('\n', at) : code.indexOf('*/', at + 2);
    out += code.slice(from, at) + ' ';
    if (end < 0) return out;
    from = isLine ? end : end + 2;
  }
}
/** The drawing's code, without what stands in its strings and comments. */
export function codeAlone(source: string): string {
  let code = '', from = 0;
  for (const q of quotedIn(source)) { code += source.slice(from, q.start); from = q.end; }
  return withoutComments(code + source.slice(from));
}
/** Whether the drawing's code asks for the brand: `brand.` or `brand` in code, not in its words. */
export function usesBrand(source: string): boolean {
  const code = codeAlone(source);
  return /(?<![\w$.])brand(?![\w$])/.test(code) && !/\b(?:const|let|var|function)\s+brand(?![\w$])/.test(code);
}
const FIRST = /^\/\/ pinepaper_draw (\{[^\n]*\})\r?\n/;
/** Said under it, for a person who opens the file: what it is, and how to make it again. Comments only, so it is never in the film. */
const NOTE_BEFORE = `// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
`;
/** The command that opens a drawn film in the local editor. */
export const EDIT_COMMAND = 'npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview';
const NOTE = `${NOTE_BEFORE}// To change it by hand, name the film beside this file: ${EDIT_COMMAND} film.mp4
`;
/** The drawing alone, without the lines a kept one starts with. */
export const drawingAlone = (source: string): string => {
  const drawing = source.replace(FIRST, '').replace(/\r\n/g, '\n');
  for (const note of [NOTE, NOTE_BEFORE]) if (drawing.startsWith(note)) return drawing.slice(note.length);
  return drawing;
};
export const keptText = (source: string, made: Made): string => `// pinepaper_draw ${jsLiteral(made)}\n${NOTE}${drawingAlone(source)}`;
export function madeAs(source: string): Partial<Made> {
  try {
    const o = JSON.parse(FIRST.exec(source)?.[1] ?? '{}') as Record<string, unknown>;
    const brand = brandOf(o.brand), parts = readParts(o.parts);
    const rawMb = isObj(o.motionBlur) && typeof o.motionBlur.shutter === 'number' && typeof o.motionBlur.subframes === 'number' && Number.isFinite(o.motionBlur.shutter) && Number.isFinite(o.motionBlur.subframes)
      ? { shutter: o.motionBlur.shutter, subframes: Math.round(o.motionBlur.subframes) }
      : undefined;
    const a = isObj(o.audio) && typeof o.audio.file === 'string' && o.audio.file ? o.audio : null, num = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : or);
    const audio: FilmSound | undefined = a ? { file: a.file as string, volume: Math.min(1, num(a.volume, 1)), start: num(a.start, 0), loop: a.loop === true } : undefined;
    return { ...Object.fromEntries((['width', 'height', 'duration', 'fps'] as const).filter((k) => Number.isFinite(o[k])).map((k) => [k, o[k]])), ...(brand ? { brand } : {}), ...(typeof o.from === 'string' ? { from: o.from } : {}), ...(parts ? { parts } : {}), ...(rawMb ? { motionBlur: rawMb } : {}), ...(audio ? { audio } : {}) };
  } catch { return {}; }
}
/** The file a film's drawing is kept in, beside the film. */
export const keptPath = (film: string): string => (film.endsWith('.draw.js') ? film : `${film}.draw.js`);
/** Where the drawing before goes when a film is made again under its own name. */
export const previousPath = (film: string): string => `${film}.previous.draw.js`;
