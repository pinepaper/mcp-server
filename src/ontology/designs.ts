/**
 * What was made here before, so it can be found again: one small record for each film, picture and saved project.
 *
 * A record is a design-graph document (pp:Template) of what the piece shows: its words with their type and times, its
 * colours, fonts, pictures, parts and brand. It is a file in the export folder, under designs/, beside the work itself.
 * It is never sent anywhere. PINEPAPER_DESIGN_RECORDS=off writes none.
 */
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { definitionOfGraph } from './live-graph.js';
import { env } from '../utils/env.js';
import { getExportDir } from '../utils/export-dir.js';
import { existsSync, mkdir, readFile, readdirSync, writeFile } from '../utils/fs.js';

export interface DesignText { text: string; font?: string; size?: number; color?: string | null; from?: number; to?: number }
export interface Design {
  file: string; madeWith: string; width?: number; height?: number; duration?: number;
  texts: DesignText[]; colours: string[]; fonts: string[]; pictures?: string[]; parts?: string[]; relations?: string[]; brand?: string; /** The drawing functions it calls (draw/parts). */ functions?: string[];
}

const folder = () => join(getExportDir(), 'designs');
export const recordsOn = (): boolean => !/^(off|0|false|no)$/i.test((env('PINEPAPER_DESIGN_RECORDS') ?? '').trim());
const once = (list: readonly (string | null | undefined)[], most: number): string[] => [...new Set(list.filter((x): x is string => !!x && !!x.trim()))].slice(0, most);

/** Any CSS colour a scene or a drawing writes, as #rrggbb; null for what is not a plain colour. */
export function hexOf(colour: unknown): string | null {
  const c = String(colour ?? '').trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(c);
  if (short) return `#${short.slice(1, 4).map((x) => x + x).join('')}`;
  const long = /^(#[0-9a-f]{6})([0-9a-f]{2})?$/.exec(c);
  if (long) return long[1];
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(c);
  return rgb ? `#${rgb.slice(1, 4).map((v) => Math.min(255, Number(v)).toString(16).padStart(2, '0')).join('')}` : null;
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** The everyday name of a colour, for "the green one". */
export function colourName(h: string): string {
  const [r, g, b] = rgb(h).map((v) => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (l < .1) return 'black';
  if (l > .94) return 'white';
  if (s < .12) return 'grey';
  const hue = ((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360;
  if (hue >= 12 && hue < 45 && l < .4) return 'brown';
  for (const [to, name] of [[12, 'red'], [42, 'orange'], [68, 'yellow'], [165, 'green'], [195, 'teal'], [255, 'blue'], [290, 'purple'], [340, 'pink'], [361, 'red']] as const) if (hue < to) return name;
  return 'red';
}

type Doc = Record<string, unknown>;

/** What a captured scene shows (live-graph.ts), as a record. */
export function designOfScene(file: string, madeWith: string, doc: Doc): Design {
  const def = definitionOfGraph(doc), items = (def.data?.items ?? []) as unknown as Doc[], size = def.dimensions;
  // A text effect draws every letter as an item of its own. The words are on the first one's link; the letters are not words.
  const rels = (def.data?.relations ?? []) as unknown as Doc[], letters = new Set<unknown>(), whole = new Map<unknown, string>();
  for (const r of rels) {
    const words = (r.params as Doc | undefined)?.content;
    if (/^(hasTextEffect|has_text_effect)$/.test(String(r.type)) && typeof words === 'string') whole.set(r.source, words);
    if (/^(glyphOf|glyph_of)$/.test(String(r.type))) letters.add(r.source);
  }
  const colours = items.flatMap((i) => [i.fillColor, i.color, i.strokeColor, i.fontColor]).filter((c): c is string => typeof c === 'string');
  return {
    file, madeWith, ...(size ? { width: size.width, height: size.height } : {}), ...(def.duration ? { duration: def.duration } : {}),
    texts: items.filter((i) => typeof i.content === 'string' && (i.content as string).trim() && !letters.has(i.id)).map((i) => ({
      text: whole.get(i.id) ?? String(i.content), ...(typeof i.fontFamily === 'string' ? { font: i.fontFamily } : {}), ...(typeof i.fontSize === 'number' ? { size: i.fontSize } : {}), color: hexOf(i.fillColor ?? i.color),
    })),
    colours: [...(typeof doc['pp:backgroundColor'] === 'string' ? [doc['pp:backgroundColor'] as string] : []), ...colours],
    fonts: items.map((i) => i.fontFamily).filter((f): f is string => typeof f === 'string'),
    parts: items.map((i) => i.name).filter((n): n is string => typeof n === 'string'),
    relations: rels.map((r) => String(r.type)),
  };
}

/** Writes the record of one finished file. The same file made again has its record replaced. Never fails the work it describes. */
export async function recordDesign(d: Design): Promise<string | null> {
  // Only beside work: it never makes the export folder itself.
  if (!recordsOn() || !existsSync(getExportDir()) || (d.madeWith !== 'pinepaper_draw' && !d.texts.length && !d.parts?.length && !d.colours.length)) return null;
  const name = basename(d.file), id = `${name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80)}-${createHash('sha256').update(d.file).digest('hex').slice(0, 8)}`;
  const colours = once(d.colours.map(hexOf), 24);
  const doc = {
    '@context': { pp: 'https://pinepaper.studio/ontology/', schema: 'https://schema.org/' },
    '@type': 'pp:Template', '@id': `design:${id}`, 'schema:name': name, 'pp:file': d.file, 'pp:madeWith': d.madeWith, 'schema:dateCreated': new Date().toISOString(),
    ...(d.width && d.height ? { 'pp:dimensions': { 'schema:width': d.width, 'schema:height': d.height } } : {}),
    ...(d.duration ? { 'pp:duration': d.duration } : {}),
    ...(d.brand ? { 'pp:brand': d.brand } : {}),
    'pp:colours': colours, 'pp:fonts': once(d.fonts, 12),
    ...(d.pictures?.length ? { 'pp:pictures': once(d.pictures, 24) } : {}),
    ...(d.parts?.length ? { 'pp:parts': once(d.parts, 80) } : {}),
    ...(d.relations?.length ? { 'pp:relations': once(d.relations, 24) } : {}),
    ...(d.functions?.length ? { 'pp:functions': once(d.functions, 24) } : {}),
    'pp:nodes': d.texts.slice(0, 80).map((t) => ({
      '@type': 'pp:Text', 'pp:text': { content: t.text, ...(t.font ? { fontFamily: t.font } : {}), ...(t.size ? { fontSize: t.size } : {}) },
      ...(t.color ? { 'pp:paint': { fillColor: t.color } } : {}), ...(t.from !== undefined && t.to !== undefined ? { 'pp:shown': [t.from, t.to] } : {}),
    })),
  };
  try {
    await mkdir(folder(), { recursive: true });
    const path = join(folder(), `${id}.jsonld`);
    await writeFile(path, `${JSON.stringify(doc, null, 1)}\n`, 'utf8');
    return path;
  } catch { return null; }
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const wordsIn = (d: Doc): string[] => (Array.isArray(d['pp:nodes']) ? (d['pp:nodes'] as Doc[]).map((n) => (n?.['pp:text'] as Doc | undefined)?.content).filter((x): x is string => typeof x === 'string') : []);
const near = (a: string, b: string) => { const p = rgb(a), q = rgb(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 40; };

/** The records that fit what is asked: every word of it is in the name, the words shown, the parts, the fonts, the brand or the colours. */
export async function findDesigns(ask = '', most = 20): Promise<{ folder: string; total: number; count: number; designs: Doc[] }> {
  const dir = folder(), docs: Doc[] = [];
  for (const n of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.jsonld')) : []) {
    try { const d = JSON.parse(await readFile(join(dir, n), 'utf8')) as Doc; if (d && typeof d['pp:file'] === 'string') docs.push(d); } catch { /* not one of these records */ }
  }
  const terms = ask.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const fits = docs.filter((d) => {
    const colours = strings(d['pp:colours']);
    const text = [d['schema:name'], d['pp:brand'], ...wordsIn(d), ...strings(d['pp:parts']), ...strings(d['pp:fonts']), ...strings(d['pp:pictures']), ...strings(d['pp:relations']), ...strings(d['pp:functions']), ...colours.map(colourName)].join(' \n ').toLowerCase();
    // A title drawn letter by letter is noted with gaps in it.
    const joined = wordsIn(d).map((w) => w.replace(/\s+/g, '')).join('\n').toLowerCase();
    return terms.every((t) => { const h = t.startsWith('#') ? hexOf(t) : null; return h ? colours.some((c) => near(c, h)) : text.includes(t === 'gray' ? 'grey' : t) || (t.length > 3 && joined.includes(t)); });
  }).sort((a, b) => String(b['schema:dateCreated']).localeCompare(String(a['schema:dateCreated'])));
  return {
    folder: dir, total: docs.length, count: fits.length,
    designs: fits.slice(0, most).map((d) => ({
      file: d['pp:file'], ...(existsSync(String(d['pp:file'])) ? {} : { gone: true }), madeWith: d['pp:madeWith'], made: d['schema:dateCreated'],
      ...(d['pp:dimensions'] ? { size: `${(d['pp:dimensions'] as Doc)['schema:width']}x${(d['pp:dimensions'] as Doc)['schema:height']}` } : {}), ...(d['pp:duration'] ? { duration: d['pp:duration'] } : {}),
      ...(d['pp:brand'] ? { brand: d['pp:brand'] } : {}), words: wordsIn(d).slice(0, 12), colours: strings(d['pp:colours']).slice(0, 8), fonts: strings(d['pp:fonts']),
      ...(strings(d['pp:functions']).length ? { functions: strings(d['pp:functions']) } : {}), ...(strings(d['pp:parts']).length ? { parts: strings(d['pp:parts']).slice(0, 20) } : {}),
    })),
  };
}
