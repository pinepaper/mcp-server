/**
 * `preview film.mp4`: opens a drawn film in the local editor (draw/editor/).
 *
 * The picture needs no studio. One is started, out of sight, only when the film is made again.
 */
import { basename, dirname, relative, resolve } from 'node:path';
import { openWindow, PinePaperBrowserController } from '../browser/puppeteer-controller.js';
import { formatOf, isStill } from '../draw/draw.js';
import { startEditor } from '../draw/editor/server.js';
import { EditorSession } from '../draw/editor/session.js';
import { keptPath } from '../draw/source.js';
import { handleToolCall, resolveImageSource } from '../tools/handlers.js';
import { env } from '../utils/env.js';
import { getExportDir, useExportDir } from '../utils/export-dir.js';
import { existsSync } from '../utils/fs.js';
import { emitJson } from './output.js';
import { withScopedCapabilities } from './scene-runner.js';

export type FilmTarget = { film: string } | { error: string } | null;
/** The film a path means, null when it is no film or picture at all. */
export function filmTarget(path: string): FilmTarget {
  const film = resolve(path.replace(/(\.previous)?\.draw\.js$/, ''));
  if (!formatOf(film)) return path.endsWith('.draw.js') ? { error: `${basename(path)} does not name its film. Call it ${basename(film)}.mp4.draw.js (or .gif, .png, .pdf) to edit it.` } : null;
  if (existsSync(keptPath(film))) return { film };
  return { error: existsSync(film) ? `${basename(film)} has no drawing beside it (${basename(keptPath(film))}), so there is nothing to edit. Films made by pinepaper_draw have one: keep the two files together.` : `There is no ${film}.` };
}

const inside = (dir: string, file: string): boolean => { const r = relative(dir, file); return r !== '' && !r.startsWith('..') && resolve(dir, r) === file; };

export interface FilmEditorOptions { json: boolean; noOpen: boolean; allowLocalFiles: boolean; studioUrl?: string }

export async function editFilm(film: string, opts: FilmEditorOptions): Promise<number> {
  const session = await EditorSession.open(film, isStill(formatOf(film)!));
  // Pictures are named from the export folder, so a film in it keeps that folder; any other is edited where it lies.
  const folder = inside(resolve(getExportDir()), film) ? resolve(getExportDir()) : dirname(film);
  useExportDir(folder);
  let studio: PinePaperBrowserController | null = null, window: { close: () => Promise<void> } | null = null, editor: { url: string; close: () => Promise<void> } | null = null;
  try {
    return await withScopedCapabilities({ localFiles: opts.allowLocalFiles }, async () => {
      const make = async (): Promise<string | null> => {
        studio ??= new PinePaperBrowserController({ ...(opts.studioUrl ? { studioUrl: opts.studioUrl } : {}), headless: true, waitUntil: 'domcontentloaded', governor: env('PINEPAPER_GOVERNOR')?.trim().toLowerCase() !== 'off' });
        if (!studio.connected) await studio.connect();
        const { width, height, duration, fps } = session.made;
        const r = await handleToolCall('pinepaper_draw', { file: keptPath(film), output: relative(folder, film), width, height, ...(session.still ? {} : { duration, fps }) }, { executeInBrowser: true, browserController: studio, executionMode: 'puppeteer', screenshotMode: 'never' });
        const said = r.content?.find((c) => c.type === 'text');
        if (!r.isError) return null;
        const text = said && 'text' in said ? String(said.text) : 'it could not be made';
        try { const o = JSON.parse(text) as { error?: { message?: string } | string; message?: string }; return (typeof o.error === 'string' ? o.error : o.error?.message) ?? o.message ?? text; } catch { return text; }
      };
      editor = await startEditor({ session, resolvePicture: resolveImageSource, film: make });
      const done = new Promise<void>((leave) => { process.once('SIGINT', leave); process.once('SIGTERM', leave); void (async () => {
        if (opts.noOpen) return;
        try { window = await openWindow(editor!.url, leave); } catch (e) { console.error(`No window could be opened (${e instanceof Error ? e.message : String(e)}). Open the address above in a browser instead.`); }
      })(); });
      if (opts.json) emitJson('preview', { ok: true, file: film, editor: editor.url });
      else console.log(`Editing ${film}\n${editor.url}\n${opts.noOpen ? 'Open that address in a browser on this computer. Press Ctrl+C to stop.' : 'Close the window or press Ctrl+C to stop.'}`);
      await done;
      return 0;
    });
  } finally {
    const [w, e, s] = [window, editor, studio] as [{ close(): Promise<void> } | null, { close(): Promise<void> } | null, PinePaperBrowserController | null];
    await w?.close(); await e?.close(); await s?.disconnect().catch(() => undefined);
    useExportDir(null);
  }
}
