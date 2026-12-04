/**
 * The process ends when its session does. The browser is what would keep it alive, and what would be left running.
 *
 * Bounded, because a page frozen for idleness or a browser that has stopped answering must not hold the process. If the
 * limit is hit, Puppeteer's own exit handler still kills the Chrome it launched.
 */
import process from 'node:process';
import { resetBrowserController } from '../browser/puppeteer-controller.js';
import { getBackgroundExportRegistry } from '../tools/background-exports.js';

interface Options {
  closeBrowser?: () => Promise<unknown>;
  /** Tell a running background export to stop before the browser goes (best effort, inside the same time limit). */
  stopExports?: () => Promise<unknown>;
  exit?: (code: number) => void;
  timeoutMs?: number;
}

export function exitWhenClientGone(server: { onclose?: () => void }, options: Options = {}): void {
  const {
    closeBrowser = resetBrowserController,
    stopExports = () => getBackgroundExportRegistry().cancelBusy('stopped: the server ended'),
    exit = process.exit,
    timeoutMs = 5_000,
  } = options;
  const prev = server.onclose;
  let leaving = false;
  server.onclose = () => {
    if (leaving) return;
    leaving = true;
    prev?.();
    console.error('[PinePaper] The client has gone: closing the browser and exiting.');
    const limit = new Promise((resolve) => setTimeout(resolve, timeoutMs));
    // A background export is told to stop first, so the studio is not left encoding for nobody; a failure or a hang
    // there never keeps the browser open or the process alive past the limit.
    const leave = Promise.resolve().then(stopExports).catch(() => undefined).then(closeBrowser).catch(() => undefined);
    void Promise.race([leave, limit]).then(() => exit(0));
  };
}
