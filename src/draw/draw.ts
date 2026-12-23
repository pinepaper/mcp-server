/**
 * pinepaper_draw: a film from one drawing. The drawing is a file or text holding `function draw(ctx, t, {width, height, duration})`;
 * this reads it, gathers the fonts and pictures it names, runs it in the sealed worker (sandbox.ts) and exports the film.
 */
import { isAbsolute, join, resolve } from 'node:path';
import { readFile, stat } from '../utils/fs.js';
import { confineAssetPath } from '../utils/asset-paths.js';
import { capabilityAllowed } from '../utils/capabilities.js';
import { getExportDir } from '../utils/export-dir.js';
import { fontsFor } from './fonts.js';
import { drawingFirstLine, workerScript } from './sandbox.js';
import { DRAW_SOURCE_LIMIT, type DrawInput } from '../types/schemas.js';

const MAX_PICTURES = 12;

/** The export format an output name asks for. */
export function formatOf(output: string): 'mp4' | 'webm' | 'gif' | null {
  const m = /\.(mp4|webm|gif)$/i.exec(output);
  return m ? (m[1].toLowerCase() as 'mp4' | 'webm' | 'gif') : null;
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

export async function readDrawing(input: DrawInput): Promise<{ source: string } | { error: string }> {
  if (input.code) return { source: input.code };
  const name = input.file ?? 'scene.js';
  const confined = await confineAssetPath(await locate(name));
  if ('error' in confined) return { error: `${confined.error} Or send the drawing itself as code.` };
  const info = await stat(confined.path);
  if (!info.isFile()) return { error: `"${name}" is not a file.` };
  if (info.size > DRAW_SOURCE_LIMIT) return { error: `"${name}" is ${Math.round(info.size / 1000)} KB; a drawing may be up to ${DRAW_SOURCE_LIMIT / 1000} KB.` };
  return { source: await readFile(confined.path, 'utf8') };
}

/** The pictures a drawing names as image("path"). */
export function picturesNamed(source: string): string[] {
  return [...new Set([...source.matchAll(/\bimage\(\s*(['"`])([^'"`\n]+)\1\s*\)/g)].map((m) => m[2]))];
}

/** Everything the sealed worker is given, as the one text staged beside the page code. */
export async function gather(source: string, resolvePicture: (path: string) => Promise<{ src: string } | { error: string }>): Promise<{ stage: string } | { error: string }> {
  const names = picturesNamed(source);
  if (names.length > MAX_PICTURES) return { error: `the drawing names ${names.length} pictures; up to ${MAX_PICTURES} are read.` };
  const [fonts, ...pictures] = await Promise.all([
    fontsFor(source),
    ...names.map(async (name) => {
      const got = await resolvePicture(/^(https?:|data:)/i.test(name) ? name : await locate(name));
      if ('error' in got) return got;
      const comma = got.src.indexOf(',');
      return /^data:image\/[^,]*;base64$/i.test(got.src.slice(0, comma)) ? { name, bytes: got.src.slice(comma + 1) } : { error: `"${name}" is not a picture this can read.` };
    }),
  ]);
  const bad = pictures.find((p): p is { error: string } => 'error' in p);
  if (bad) return bad;
  const script = workerScript(source);
  return { stage: JSON.stringify({ script, firstLine: drawingFirstLine(script), source, fonts, pictures }) };
}
