/**
 * One drawing open in the local editor: what it holds, each change a person makes, and the way back.
 *
 * The file is the truth. Every change is written to it at once, and a change made elsewhere (by the assistant, in a text editor) is
 * read back and can be undone like any other. Nothing of the drawing is run here.
 */
import { readFile, stat, writeFile } from '../../utils/fs.js';
import { basename } from 'node:path';
import { DRAW_SOURCE_LIMIT } from '../../types/schemas.js';
import { changePiece, changeText, drawingAlone, keptPath, keptText, madeAs, piecesOf, previousPath, type Made } from '../source.js';
import { PLAIN_COLOUR, readParts, splitDrawing, type PartChange } from '../split.js';

export interface EditorState {
  film: string; still: boolean; made: Made; source: string; version: number; canUndo: boolean; canRedo: boolean;
  /** The film on the disk was made from another state of the drawing than the one shown. */
  filmIsOld: boolean;
  files: Array<{ name: string; bytes: number; kind: 'film' | 'drawing' | 'before' }>;
  parts: Array<{ place: number; key: string; name: string; start: number; end: number; change: PartChange }>;
  words: Array<{ at: number; text: string; part: number; maybe?: true }>;
  colours: Array<{ text: string; times: number; parts: number[] }>;
}
export type EditorChange =
  | { do: 'word'; at: number; was: string; to: string } | { do: 'colour'; was: string; to: string }
  | { do: 'parts'; changes: Record<string, unknown> } | { do: 'code'; to: string } | { do: 'undo' } | { do: 'redo' } | { do: 'before' };

const STEPS = 200;
/** A drawing is written just after its film. One written later than this was changed since. */
const SAME_MAKING_MS = 30_000;

export class EditorSession {
  private text = ''; private version = 1;
  /** The drawing the film on the disk was made from. Null when that is not known: it was changed since, by something else. */
  private filmed: string | null = null;
  private back: string[] = []; private ahead: string[] = [];
  private constructor(readonly film: string, readonly still: boolean) {}

  static async open(film: string, still: boolean): Promise<EditorSession> {
    const s = new EditorSession(film, still);
    s.text = await readFile(keptPath(film), 'utf8');
    const made0 = await Promise.all([stat(film), stat(keptPath(film))]).then(([f, d]) => d.mtimeMs - f.mtimeMs < SAME_MAKING_MS, () => false);
    if (made0) s.filmed = s.text;
    const made = madeAs(s.text);
    if (!made.width || !made.height) throw new Error(`${basename(keptPath(film))} does not say how large its film is: its first line should be "// pinepaper_draw {...}", as pinepaper_draw writes it.`);
    return s;
  }

  get made(): Made { const m = madeAs(this.text); return { ...m, width: m.width!, height: m.height!, duration: m.duration ?? 1, fps: m.fps ?? 30 }; }
  get source(): string { return drawingAlone(this.text); }

  /** Takes in what was changed in the file by someone else. */
  async look(): Promise<number> {
    const now = await readFile(keptPath(this.film), 'utf8').catch(() => this.text);
    if (now !== this.text && now.length <= DRAW_SOURCE_LIMIT && madeAs(now).width) { this.back.push(this.text); this.ahead = []; this.text = now; this.version++; }
    return this.version;
  }

  async state(): Promise<EditorState> {
    await this.look();
    const { source, made } = this, { segments } = splitDrawing(source), pieces = piecesOf(source);
    const partOf = (at: number) => segments.findIndex((s) => at >= s.start && at < s.end);
    const colours = new Map<string, { times: number; parts: Set<number> }>();
    for (const p of pieces.filter((q) => q.kind === 'colour')) { const c = colours.get(p.text) ?? { times: 0, parts: new Set<number>() }; c.times++; c.parts.add(partOf(p.at)); colours.set(p.text, c); }
    // A colour kept under a name (const INK = '#1C1C1C') belongs to every part that says that name.
    for (const m of source.matchAll(/([A-Za-z_$][\w$]*)\s*[=:]\s*['"`](#[0-9a-fA-F]{3,8}|(?:rgb|hsl)a?\([^)]{1,60}\))['"`]/g)) {
      const c = colours.get(m[2]!), name = new RegExp(`(?<![\\w$.])${m[1]!.replace(/\$/g, '\\$')}(?![\\w$])`);
      if (c) segments.forEach((s, i) => { if (name.test(source.slice(s.start, s.end))) c.parts.add(i); });
    }
    const size = (path: string) => stat(path).then((f) => f.size, () => -1);
    const files = (await Promise.all(([['film', this.film], ['drawing', keptPath(this.film)], ['before', previousPath(this.film)]] as const).map(async ([kind, path]) => ({ kind, name: basename(path), bytes: await size(path) })))).filter((f) => f.bytes >= 0);
    return {
      film: basename(this.film), still: this.still, made, source, version: this.version, canUndo: this.back.length > 0, canRedo: this.ahead.length > 0, filmIsOld: this.text !== this.filmed, files,
      parts: segments.map((s, place) => { const change = made.parts?.[s.key] ?? {}; return { place, key: s.key, name: change.name ?? s.name, start: s.start, end: s.end, change }; }),
      words: pieces.filter((p) => p.kind === 'word').map((p) => ({ at: p.at, text: p.text, part: partOf(p.at), ...(p.maybe ? { maybe: true as const } : {}) })),
      colours: [...colours].map(([text, c]) => ({ text, times: c.times, parts: [...c.parts].filter((i) => i >= 0).sort((a, b) => a - b) })),
    };
  }

  /** Makes one change and writes it. Answers why not, or null. */
  async change(c: EditorChange): Promise<string | null> {
    await this.look();
    const { source, made } = this;
    if (c.do === 'undo' || c.do === 'redo') {
      const [from, to] = c.do === 'undo' ? [this.back, this.ahead] : [this.ahead, this.back], next = from.pop();
      if (next === undefined) return null;
      to.push(this.text);
      return this.put(next);
    }
    let next: string;
    if (c.do === 'word') {
      const changed = changePiece(source, c.at, c.was, String(c.to).slice(0, 2000));
      if (changed === null) return 'That word is not where it was: the drawing was changed meanwhile.';
      next = keptText(changed, made);
    } else if (c.do === 'colour') {
      if (!PLAIN_COLOUR.test(String(c.to))) return `${JSON.stringify(String(c.to).slice(0, 40))} is not a colour like #1C1C1C.`;
      // A part with a colour of its own in its place keeps that, under the new name of the drawing's.
      const parts = readParts(Object.fromEntries(Object.entries(made.parts ?? {}).map(([k, p]) => { const { colours, ...rest } = p; return [k, colours ? { ...rest, colours: Object.fromEntries(Object.entries(colours).map(([a, b]) => [a === c.was ? c.to : a, b])) } : p]; })));
      const { parts: _all, ...rest } = made; void _all;
      next = keptText(changeText(source, { [c.was]: c.to }).source, { ...rest, ...(parts ? { parts } : {}) });
    } else if (c.do === 'parts') {
      if (!c.changes || typeof c.changes !== 'object') return 'That change is not known.';
      const parts = readParts({ ...made.parts, ...c.changes }) ?? {}, { parts: _all, ...rest } = made; void _all;
      next = keptText(source, { ...rest, ...(Object.keys(parts).length ? { parts } : {}) });
    } else if (c.do === 'code') {
      if (typeof c.to !== 'string' || !/\bdraw\b/.test(c.to)) return 'The drawing needs its function draw(ctx, t, {width, height, duration}).';
      next = keptText(c.to, made);
    } else if (c.do === 'before') {
      const before = await readFile(previousPath(this.film), 'utf8').catch(() => null);
      if (before === null) return 'There is no version before.';
      next = keptText(drawingAlone(before), { ...made, parts: madeAs(before).parts });
    } else return 'That change is not known.';
    if (next === this.text) return null;
    if (next.length > DRAW_SOURCE_LIMIT) return `A drawing may be up to ${DRAW_SOURCE_LIMIT / 1000} KB.`;
    this.back.push(this.text); if (this.back.length > STEPS) this.back.shift();
    this.ahead = [];
    return this.put(next);
  }

  private async put(text: string): Promise<null> { this.text = text; this.version++; await writeFile(keptPath(this.film), text); return null; }

  /** The film is made from what is shown now. The drawing of the film it replaced is kept beside it. */
  async filmedNow(): Promise<void> {
    const from = madeAs(this.text).from, before = this.filmed;
    if (before !== null && before !== this.text) await writeFile(previousPath(this.film), before);
    // The tool wrote the drawing again, and knows nothing of where this film came from.
    let now = await readFile(keptPath(this.film), 'utf8');
    if (from && !madeAs(now).from) { now = keptText(drawingAlone(now), { ...this.made, ...madeAs(now), from } as Made); await writeFile(keptPath(this.film), now); }
    this.text = this.filmed = now; this.version++;
  }
}
