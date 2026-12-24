/**
 * pinepaper_draw: a film from one drawing. The drawing is a file or text holding `function draw(ctx, t, {width, height, duration})`;
 * this reads it, gathers the fonts and pictures it names, runs it in the sealed worker (sandbox.ts) and exports the film.
 */
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { lstat, readFile, realpath, stat, writeFile } from '../utils/fs.js';
import { confineAssetPath } from '../utils/asset-paths.js';
import { capabilityAllowed } from '../utils/capabilities.js';
import { getExportDir } from '../utils/export-dir.js';
import { fontsFor } from './fonts.js';
import { drawingFirstLine, workerScript } from './sandbox.js';
import { type Brand, drawingAlone, keptPath, picturesNamed, usesBrand } from './source.js';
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
export async function gather(source: string, resolvePicture: (path: string) => Promise<{ src: string } | { error: string }>, brand: Brand | null = null): Promise<{ stage: string } | { error: string }> {
  const names = picturesNamed(source);
  if (names.length > MAX_PICTURES) return { error: `the drawing names ${names.length} pictures; up to ${MAX_PICTURES} are read.` };
  const [fonts, ...pictures] = await Promise.all([
    // The brand's typefaces are named by the brand, not by the drawing.
    fontsFor(brand && usesBrand(source) ? `${source}\n${Object.values(brand.fonts).join('\n')}` : source),
    ...names.map(async (name) => {
      const got = await resolvePicture(/^(https?:|data:)/i.test(name) ? name : await locate(name));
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
  const script = workerScript(source);
  return { stage: JSON.stringify({ script, firstLine: drawingFirstLine(script), source, fonts, pictures, brand }) };
}
