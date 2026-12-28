/**
 * pinepaper_draw: a film from one drawing. The drawing is a file or text holding `function draw(ctx, t, {width, height, duration})`;
 * this reads it, gathers the fonts and pictures it names, runs it in the sealed worker (sandbox.ts) and exports the film.
 */
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { lstat, readFile, readdir, realpath, stat, writeFile } from '../utils/fs.js';
import { confineAssetPath } from '../utils/asset-paths.js';
import { capabilityAllowed } from '../utils/capabilities.js';
import { getExportDir } from '../utils/export-dir.js';
import { fontsFor } from './fonts.js';
import { drawingFirstLine, workerScript } from './sandbox.js';
import { changesByPlace, splitDrawing, type PartChange } from './split.js';
import { type Brand, drawingAlone, keptPath, madeAs, picturesNamed, usesBrand } from './source.js';
import { normalizeSvgSize } from '../utils/svg-size.js';
import { DRAW_SOURCE_LIMIT, type DrawInput } from '../types/schemas.js';

const MAX_PICTURES = 12;

/** The export format an output name asks for. */
export type DrawFormat = 'mp4' | 'webm' | 'gif' | 'png' | 'jpg' | 'pdf';
export function formatOf(output: string): DrawFormat | null {
  const m = /\.(mp4|webm|gif|png|jpe?g|pdf)$/i.exec(output);
  return m ? (m[1]!.toLowerCase().replace('jpeg', 'jpg') as DrawFormat) : null;
}
/** One picture or page, painted at t = 0, and not a film. */
export const isStill = (format: DrawFormat): boolean => format === 'png' || format === 'jpg' || format === 'pdf';
/** The long side of a page's picture in a PDF: 300 dots an inch on letter paper. */
const PRINT_LONG_SIDE = 3300;
/** How many times its own size a drawing is painted at: a page for print is made sharper, a picture has the size asked for. */
export const paintScale = (format: DrawFormat, width: number, height: number): number => (format === 'pdf' ? Math.max(1, Math.min(4, Math.round((PRINT_LONG_SIDE / Math.max(width, height)) * 2) / 2)) : 1);

/** The most frames a second of a draft. */
export const DRAFT_FPS = 15;
/** A draft of a film: half its size and at most 15 frames a second. The drawing still paints on its own full measure, so what is checked and named is in the film's own pixels. */
export function draftOf(width: number, height: number, fps: number): { scale: number; width: number; height: number; fps: number } {
  const even = (n: number) => Math.max(2, Math.round(n / 4) * 2);
  return { scale: 0.5, width: even(width), height: even(height), fps: Math.min(fps, DRAFT_FPS) };
}

/** A path as the drawing wrote it: from the working folder where the host allows local files, else from the export folder. */
async function locate(path: string): Promise<string> {
  if (isAbsolute(path)) return path;
  if (capabilityAllowed('localFiles')) {
    const here = resolve(process.cwd(), path);
    if (await stat(here).then((s) => s.isFile()).catch(() => false)) return here;
  }
  return join(getExportDir(), path);
}

/** A film's real place, for telling whether two names are one file. Its folder's links are followed even when the film itself is not there. */
export async function resolveDrawingTarget(path: string): Promise<string> {
  const located = resolve(await locate(path));
  return realpath(located).catch(async () => join(await realpath(dirname(located)).catch(() => dirname(located)), basename(located)));
}

export async function readDrawing(input: DrawInput): Promise<{ source: string } | { error: string }> {
  if (input.code) return { source: input.code };
  const name = input.from ? keptPath(input.from) : input.file ?? 'scene.js';
  const confined = await confineAssetPath(await locate(name));
  if ('error' in confined) {
    if (input.from && confined.error.startsWith('could not read')) return { error: `there is no drawing kept beside "${input.from}" (${name}). A film made before drawings were kept has none: draw it again.` };
    return { error: `${confined.error} Or send the drawing itself as code.` };
  }
  const info = await stat(confined.path);
  if (!info.isFile()) return { error: `"${name}" is not a file.` };
  if (info.size > DRAW_SOURCE_LIMIT) return { error: `"${name}" is ${Math.round(info.size / 1000)} KB; a drawing may be up to ${DRAW_SOURCE_LIMIT / 1000} KB.` };
  return { source: await readFile(confined.path, 'utf8') };
}

/** A drawing up to this long is shown whole in a reply; a longer one is read from its file. */
export const DRAWING_SHOWN_LIMIT = 30_000;

/** What `from` says to mean the film made last. */
export const LATEST = 'latest';
/** The films in the export folder (and one folder down) that have their drawing beside them, newest first, by their names from there. */
export async function filmsKept(): Promise<string[]> {
  const root = getExportDir(), found: Array<{ film: string; at: number }> = [];
  const look = async (dir: string, deeper: boolean): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    await Promise.all(entries.map(async (e) => {
      const path = join(dir, e.name);
      if (e.isDirectory()) { if (deeper && !e.name.startsWith('.') && e.name !== 'node_modules') await look(path, false); return; }
      if (!e.isFile() || !e.name.endsWith('.draw.js')) return;
      const film = path.slice(0, -'.draw.js'.length);
      const [drawing, made] = await Promise.all([stat(path), stat(film)]).catch(() => [null, null]);
      if (drawing && made) found.push({ film: relative(root, film), at: drawing.mtimeMs });
    }));
  };
  await look(root, true);
  return found.sort((a, b) => b.at - a.at).map((f) => f.film);
}

/** How many kept drawings in a folder are looked through for later versions. */
const VERSIONS_READ = 200;
/**
 * The newest film that came from this one later and holds a drawing of its own, by its name in the same folder; null when
 * there is none. A change that starts from the older film would lose what the newer one changed. `except` is the film about
 * to be made: making it again replaces it, so it loses nothing. Read from the kept drawings, so a new session knows it too.
 */
export async function newerVersion(film: string, except: string): Promise<string | null> {
  const dir = dirname(film), name = basename(film);
  const own = await Promise.all([readFile(keptPath(film), 'utf8'), stat(keptPath(film))]).catch(() => null);
  if (!own) return null;
  const drawing = drawingAlone(own[0]).trim();
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.draw.js') && n !== `${name}.draw.js`).slice(0, VERSIONS_READ);
  const others = (await Promise.all(names.map(async (n) => {
    const path = join(dir, n), of = n.slice(0, -'.draw.js'.length);
    try {
      const [made] = [await stat(path), await stat(join(dir, of))];
      if (made.size > DRAW_SOURCE_LIMIT * 2) return null;
      const text = await readFile(path, 'utf8');
      return { name: of, from: madeAs(text).from, at: made.mtimeMs, same: drawingAlone(text).trim() === drawing };
    } catch { return null; }
  }))).filter((o) => o !== null);
  // Everything that came from it, step by step. One older than this film was made before this film was improved.
  const line = new Set([name]);
  for (let grew = true; grew;) { grew = false; for (const o of others) if (o.from && line.has(o.from) && !line.has(o.name)) { line.add(o.name); grew = true; } }
  const later = others.filter((o) => line.has(o.name) && !o.same && o.at > own[1].mtimeMs && join(dir, o.name) !== except).sort((a, b) => b.at - a.at);
  return later[0]?.name ?? null;
}

/**
 * After a film is changed with from, scene.js in the export folder may still hold the film before the change. Whoever edits
 * scene.js next would undo it. So scene.js is brought up to date, but only where it holds that same drawing: any other
 * drawing in it is someone's work and stays. The older film keeps its own copy beside it.
 */
export async function refreshWorkingCopy(before: string, kept: string): Promise<boolean> {
  const path = join(getExportDir(), 'scene.js');
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.size > DRAW_SOURCE_LIMIT * 2) return false;
    if (drawingAlone(await readFile(path, 'utf8')).trim() !== drawingAlone(before).trim()) return false;
    await writeFile(path, kept);
    return true;
  } catch { return false; }
}

/** Everything the sealed worker is given, as the one text staged beside the page code. */
export async function gather(source: string, resolvePicture: (path: string) => Promise<{ src: string } | { error: string }>, brand: Brand | null = null, parts?: Record<string, PartChange>, editing = false): Promise<{ stage: string } | { error: string }> {
  const names = picturesNamed(source);
  if (names.length > MAX_PICTURES) return { error: `the drawing names ${names.length} pictures; up to ${MAX_PICTURES} are read.` };
  const [fonts, ...pictures] = await Promise.all([
    // The brand's typefaces are named by the brand, not by the drawing.
    fontsFor(brand && usesBrand(source) ? `${source}\n${Object.values(brand.fonts).join('\n')}` : source),
    ...names.map(async (name) => {
      const elsewhere = /^(https?:|data:)/i.test(name);
      let got = await resolvePicture(elsewhere ? name : await locate(name));
      // "assets/photo.png" for a photo that lies straight in the export folder.
      if ('error' in got && !elsewhere && !isAbsolute(name) && basename(name) !== name) {
        const beside = await resolvePicture(join(getExportDir(), basename(name)));
        if (!('error' in beside)) got = beside;
      }
      if ('error' in got) return got;
      const comma = got.src.indexOf(',');
      const kind = /^data:image\/([^,;]*)[^,]*;base64$/i.exec(got.src.slice(0, comma))?.[1].toLowerCase(), bytes = got.src.slice(comma + 1);
      if (!kind) return { error: `"${name}" is not a picture this can read.` };
      // A worker cannot read an SVG, so the studio page turns it into pixels first (sandbox.ts). It needs a size for that.
      return kind === 'svg+xml' ? { name, svg: true, bytes: Buffer.from(normalizeSvgSize(Buffer.from(bytes, 'base64').toString('utf8')).svg).toString('base64') } : { name, bytes };
    }),
  ]);
  const bad = pictures.find((p): p is { error: string } => 'error' in p);
  if (bad) return bad;
  // Marked only where a part was changed, or in the editor: a film without changes runs exactly as it was written.
  const cut = editing || parts ? splitDrawing(source) : null, changes = cut ? changesByPlace(cut.segments, parts) : {};
  const moved = !!cut && (editing || Object.keys(changes).length > 0), script = workerScript(moved ? cut.marked : source);
  return { stage: JSON.stringify({ script, firstLine: drawingFirstLine(script), source, fonts, pictures, brand, ...(moved ? { parts: changes } : {}) }) };
}
