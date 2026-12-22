/**
 * The process ends when its session does. The browser is what would keep it alive, and what would be left running.
 *
 * Bounded, because a page frozen for idleness or a browser that has stopped answering must not hold the process. If the
 * limit is hit, Puppeteer's own exit handler still kills the Chrome it launched.
 *
 * The same leaving runs when the process is told to stop by a signal (SIGINT, SIGTERM): a running background export is
 * told to stop, the browser is closed, and the process exits with the signal's usual code (130, 143). A second signal
 * while leaving exits at once.
 */
import process from 'node:process';
import { resetBrowserController } from '../browser/puppeteer-controller.js';
import { getBackgroundExportRegistry } from '../tools/background-exports.js';

type StopSignal = 'SIGINT' | 'SIGTERM';
const SIGNAL_CODES: Record<StopSignal, number> = { SIGINT: 130, SIGTERM: 143 };

interface Options {
  closeBrowser?: () => Promise<unknown>;
  /** Tell a running background export to stop before the browser goes (best effort, bounded by `stopLimitMs`). */
  stopExports?: () => Promise<unknown>;
  exit?: (code: number) => void;
  /** The whole leaving: the stop and the browser close together never hold the process longer. */
  timeoutMs?: number;
  /**
   * How long the stop may take before the browser close starts anyway, so a studio that does not answer the stop
   * leaves the close most of `timeoutMs`, as it had before exports were stopped on exit.
   */
  stopLimitMs?: number;
  /**
   * Listens for a stop signal. By default the process's own signals, but only when `exit` is the process's (a caller
   * that supplies its own exit, such as a test, gets signals only by passing this).
   */
  onSignal?: (signal: StopSignal, handler: () => void) => void;
  /** The stream replies go out on; by default stdout, under the same condition as `onSignal`. */
  output?: Pick<NodeJS.WritableStream, 'on'>;
}

export function exitWhenClientGone(server: { onclose?: () => void }, options: Options = {}): void {
  const {
    closeBrowser = resetBrowserController,
    exit = process.exit,
    timeoutMs = 5_000,
    stopLimitMs = Math.min(1_000, timeoutMs),
  } = options;
  const stopExports = options.stopExports ?? (() => getBackgroundExportRegistry().cancelBusy('stopped: the server ended', stopLimitMs));
  const onSignal = options.onSignal ?? (options.exit ? undefined : (signal: StopSignal, handler: () => void) => { process.on(signal, handler); });
  const prev = server.onclose;
  let leaving = false;

  const leave = (code: number) => {
    const limit = new Promise((resolve) => setTimeout(resolve, timeoutMs));
    // A background export is told to stop first, so the studio is not left encoding for nobody. The close starts when
    // the stop has answered or after stopLimitMs, whichever is first; a failure or a hang never keeps the browser open
    // or the process alive past the limit.
    const stopLimit = new Promise((resolve) => setTimeout(resolve, stopLimitMs));
    const stopped = Promise.race([Promise.resolve().then(stopExports).catch(() => undefined), stopLimit]);
    const closed = stopped.then(closeBrowser).catch(() => undefined);
    void Promise.race([closed, limit]).then(() => exit(code));
  };

  server.onclose = () => {
    if (leaving) return;
    leaving = true;
    prev?.();
    console.error('[PinePaper] The client has gone: closing the browser and exiting.');
    leave(0);
  };

  if (onSignal) {
    for (const signal of Object.keys(SIGNAL_CODES) as StopSignal[]) {
      onSignal(signal, () => {
        if (leaving) { exit(SIGNAL_CODES[signal]); return; }
        leaving = true;
        console.error(`[PinePaper] ${signal}: stopping any running export, closing the browser and exiting.`);
        leave(SIGNAL_CODES[signal]);
      });
    }
  }

  // Nobody can read a reply once the output is closed, even while the input is still open.
  const output = options.output ?? (options.exit ? undefined : process.stdout);
  const outputGone = () => {
    if (leaving) return;
    leaving = true;
    prev?.();
    leave(0);
  };
  output?.on('close', outputGone);
  output?.on('error', (err: NodeJS.ErrnoException) => { if (err?.code === 'EPIPE') outputGone(); });
}
