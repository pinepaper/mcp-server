/**
 * PinePaper Puppeteer Controller
 *
 * Controls a real browser instance running PinePaper Studio.
 * Executes code directly via page.evaluate() and provides screenshots.
 */

import type { Browser, Page, CDPSession } from 'puppeteer';
import { mcpLog } from '../utils/mcp-log.js';
import { LAZY_HEAVY_SUBSYSTEMS, LAZY_HEAVY_CLASSES, ENGINE_SURFACE } from '../tools/engine-surface.js';
import { env } from '../utils/env.js';
import { jsLiteral } from '../utils/js-literal.js';
import { PAGE_PICTURE_JS } from '../types/page-look.js';
import { redactUrl } from '../utils/redact-url.js';
import { countedUrl, uncountedUrl } from './run-count.js';
import { resolveStudioSource, type ResolvedStudioSource } from './local-studio.js';
import { isPuppeteerTempProfile, parseLoopbackWsUrl, readBrowserDaemon, touchBrowserDaemon, warmIdleTimeoutSec, writeBrowserDaemon } from './browser-daemon.js';
import { createPinnedBrowserProxy, type UnsafeUrlError } from '../utils/safe-fetch.js';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, rm, statSync } from '../utils/fs.js';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve as resolvePath } from 'node:path';
import { pathToFileURL } from 'node:url';

// =============================================================================
// TYPES
// =============================================================================

/**
 * What a navigation waits for. Puppeteer's own union, spelled out here so the
 * env var can be validated against it without importing puppeteer — which is
 * not a dependency, absent on most installs (see loadPuppeteer()).
 */
export type PageWaitUntil = 'load' | 'domcontentloaded' | 'networkidle0' | 'networkidle2';

export const PAGE_WAIT_UNTIL: readonly PageWaitUntil[] = ['load', 'domcontentloaded', 'networkidle0', 'networkidle2'];

/**
 * FxTool's governor (GeneratedCodeRunner) does not scan code longer than this:
 * injectLoopGuards and wrapTrailingReturn both give up and run it as written.
 */
export const GOVERNOR_MAX_CODE_CHARS = 400_000;

/**
 * Whether app.runGenerated would LOSE this code's value, so it must run
 * ungoverned instead.
 *
 * Every emitter ends in a trailing `(async function () { … })();`, and the
 * governor only hands its value back by rewriting that into `return (…)`. Past
 * GOVERNOR_MAX_CODE_CHARS it does not rewrite, so the promise is dropped: the
 * call answers success with no result AT ONCE while the code keeps running in
 * the page. A 403-op batch (754 KB, ~1.9 KB per create) replied in 83 ms; the
 * export sent next started before the batch's set_background ran, and the APNG
 * came out on the empty page colour, intermittently, depending on who won.
 * A batch passes the limit at about 215 creates. Running it ungoverned costs
 * only what the governor had already given up at that size: its loop guards.
 */
export function governorDropsValue(code: string): boolean {
  return code.length > GOVERNOR_MAX_CODE_CHARS;
}

/**
 * How a screenshot was taken: the studio's own frame of the design, the canvas's own pixels, the canvas element as the
 * page shows it, the viewport, or the full page.
 */
export interface ScreenshotInfo {
  method: 'frame' | 'canvas' | 'element' | 'viewport' | 'fullPage';
  /** Set when the canvas read was asked for (the default) and not used: what made it differ from what the page shows. */
  fallbackReason?: string;
  /**
   * The page's own controls (buttons, toolbars, sliders and what holds them) seen over the canvas and left out of a
   * canvas read, as the read always left them out. At most five names.
   */
  controlsLeftOut?: string[];
  /** On a fallback to the element screenshot: the page's own controls seen over the canvas, which that picture includes. */
  controlsInPicture?: string[];
  /**
   * The canvas's own pixels were returned although the page shows, or may show, something else there, and why: with
   * `fallback: false`, or when the page's own screenshot could not be taken.
   */
  differsFromPage?: string;
}

type CanvasReadOutcome = { data?: string; reason?: string; controls?: string[] };

/**
 * Page code (an expression). The studio's own frame of the design, as a base64 PNG: `app.captureFrameDataURL` draws the artboard
 * (or the camera's framing, or the artwork's own bounds on an unbounded canvas) and nothing of the editor around it, so the picture
 * is cropped to the design at any zoom or pan. At most 1280 px wide on a bounded canvas, so a 4K artboard is not sent whole. Null
 * where the page has no studio, the studio is older than the call, or the call fails: the caller then reads the canvas itself.
 */
const STUDIO_FRAME_JS = `(async () => {
  const app = window.app, prefix = 'data:image/png;base64,';
  if (!app || typeof app.captureFrameDataURL !== 'function') return null;
  try {
    const look = ${PAGE_PICTURE_JS}('still'), size = app.canvasSize || {}, width = Number(size.width);
    const url = look.draw(!size.unbounded && Number.isFinite(width) && width > 0 ? { format: 'png', width: Math.min(Math.round(width), 1280) } : { format: 'png' });
    if (typeof url !== 'string' || !url.startsWith(prefix) || url.length === prefix.length) return null;
    // The second this frame shows: the page moves on before the reply can ask.
    window.__ppShotAt = app.playbackTime;
    return (await look.edges(url, look.ground())).slice(prefix.length);
  } catch (_) { return null; }
})()`;

/** Runs IN THE PAGE. The second the picture just taken shows; empty for a page that stands at its start. */
export async function shownSecond(): Promise<{ second?: number; moving?: string }> {
  const win = window as unknown as { app?: { playbackTime?: number }; __ppShotAt?: number };
  const now = win.app?.playbackTime, at = typeof win.__ppShotAt === 'number' ? win.__ppShotAt : now;
  delete win.__ppShotAt;
  if (typeof now !== 'number' || typeof at !== 'number') return {};
  await new Promise((r) => setTimeout(r, 60));
  const moving = win.app?.playbackTime !== now;
  if (!moving && !at) return {};
  return { second: Math.round(at * 1000) / 1000, ...(moving ? { moving: 'the page is playing, so the next picture shows another second: pass time for the one you want' } : {}) };
}

/** Runs IN THE PAGE. The canvas's own pixels as a base64 PNG, with no judgement of what the page shows; null when there is no canvas to read. */
export function readCanvasPixels(): string | null {
  const prefix = 'data:image/png;base64,';
  const c = document.querySelector('#pinepaper-canvas, canvas') as HTMLCanvasElement | null;
  if (!c || typeof c.toDataURL !== 'function') return null;
  const url = c.toDataURL('image/png');
  return typeof url === 'string' && url.startsWith(prefix) && url.length > prefix.length ? url.slice(prefix.length) : null;
}

/**
 * Runs IN THE PAGE (passed to page.evaluate, so it closes over nothing). Returns the canvas's own PNG when that is what
 * a person looking at the page sees in the canvas's box, else the reason it is not. With `raw`, returns the PNG anyway
 * and the reason beside it. Cheap on any canvas size: the styles of the canvas and its ancestors, the box of every
 * element on the page (styles only for those that meet the canvas's box), and a nearest-pixel sample of its alpha
 * (64 x 64, or 256 x 256 when something sits beneath it, plus the four corners and the centre), before the one toDataURL.
 *
 * The page's own controls (a button, an input, a toolbar, a slider, and an element that holds them) are not counted as
 * part of the picture: the hosted editor keeps its zoom buttons, artboard label and panel toggle over the canvas, and
 * counting them would send every screenshot there to the element method, controls included, with no way to ask for
 * the design alone. They are named in `controls`.
 */
export function readCanvasWhenItIsThePicture(opts?: { raw?: boolean }): CanvasReadOutcome {
  const raw = !!(opts && opts.raw);
  const c = document.querySelector('#pinepaper-canvas, canvas') as HTMLCanvasElement | null;
  if (!c || typeof c.toDataURL !== 'function') return { reason: 'there is no canvas element to read' };
  // Page-controlled text reaches the model in the reason: kept short and printable.
  const clip = (s: string, n: number): string => {
    const t = s.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ');
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
  };
  const name = (el: Element): string => {
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return clip(el.tagName.toLowerCase() + id + cls, 60);
  };
  /** The alpha of any CSS colour as the browser computes it: rgb()/rgba(), and the slash form of every colour function (oklab, oklch, color(), lab, lch, hsl, hwb). */
  const alphaOf = (color: string): number => {
    if (!color || color === 'transparent') return 0;
    const slash = /\/\s*([-\d.]+)(%?)\s*\)\s*$/.exec(color);
    if (slash) return parseFloat(slash[1]) / (slash[2] ? 100 : 1);
    const m = /^rgba?\(([^)]*)\)$/.exec(color.trim());
    if (!m) return 1;
    const parts = m[1].split(/[\s,]+/).filter(Boolean);
    return parts.length >= 4 ? parseFloat(parts[3]) : 1;
  };
  const CONTROLS = 'button, input, select, textarea, label, [role="button"], [role="toolbar"], [role="slider"], [role="menu"], '
    + '[role="menubar"], [role="tablist"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="spinbutton"], [role="scrollbar"]';
  const MEDIA = ['canvas', 'video', 'img', 'svg', 'iframe', 'object', 'embed'];
  /** What a style paints by itself: a background, a border, an outline or a shadow. */
  const paintsBox = (cs: CSSStyleDeclaration): boolean => alphaOf(cs.backgroundColor) > 0
    || (!!cs.backgroundImage && cs.backgroundImage !== 'none')
    || (!!cs.boxShadow && cs.boxShadow !== 'none')
    || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && alphaOf(cs.outlineColor) > 0)
    || (['Top', 'Right', 'Bottom', 'Left'] as const).some((k) => parseFloat(cs[`border${k}Width`]) > 0 && cs[`border${k}Style`] !== 'none' && alphaOf(cs[`border${k}Color`]) > 0);
  /** A ::before or ::after that draws something (its own box is not measurable, so its owner's box stands for it). */
  const paintedPseudo = (el: Element): string | null => {
    for (const p of ['::before', '::after']) {
      const ps = getComputedStyle(el, p);
      if (!ps.content || ps.content === 'none' || ps.content === 'normal' || ps.display === 'none' || ps.visibility === 'hidden' || parseFloat(ps.opacity) === 0) continue;
      const text = ps.content !== '""' && ps.content !== "''" && alphaOf(ps.color) > 0;
      if (text || paintsBox(ps)) return p;
    }
    return null;
  };

  const controls: string[] = [];
  const whyNot = (): string | undefined => {
    // 1. A transform, filter, blend, clip, mask or opacity on the canvas or any ancestor changes how its pixels are shown,
    //    and a painted ::before / ::after on one of them is drawn in the same box.
    for (let el: Element | null = c; el; el = el.parentElement) {
      const cs = getComputedStyle(el);
      const st = cs as CSSStyleDeclaration & { rotate?: string; scale?: string; translate?: string; webkitMaskImage?: string };
      if ((cs.transform && cs.transform !== 'none') || (st.rotate && st.rotate !== 'none') || (st.scale && st.scale !== 'none') || (st.translate && st.translate !== 'none')) {
        return `a CSS transform on ${name(el)} changes how the canvas is shown`;
      }
      if (cs.filter && cs.filter !== 'none') return `a CSS filter on ${name(el)} changes how the canvas is shown`;
      if (parseFloat(cs.opacity) < 1) return `${name(el)} has CSS opacity ${cs.opacity}, so the page shows through the canvas`;
      if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') return `a CSS blend mode (${cs.mixBlendMode}) on ${name(el)} changes how the canvas is shown`;
      if (cs.clipPath && cs.clipPath !== 'none') return `a CSS clip-path on ${name(el)} hides part of the canvas`;
      if ((cs.maskImage && cs.maskImage !== 'none') || (st.webkitMaskImage && st.webkitMaskImage !== 'none')) return `a CSS mask on ${name(el)} hides part of the canvas`;
      if (el !== c) {
        const pseudo = paintedPseudo(el);
        if (pseudo) return `${name(el)}${pseudo} is drawn in the canvas's box, and the canvas's own pixels do not hold it`;
      }
    }

    // 2. Anything else visible inside the canvas's box, above it or beneath it. Open shadow roots are looked into.
    const box = c.getBoundingClientRect();
    let beneath: string | null = null;
    if (box.width >= 1 && box.height >= 1) {
      // Every element is looked at, not a sample of points: a small badge falls between any grid of hit tests, and an
      // element that takes no pointer events (a stage canvas drawn beneath) is never hit. Reading a box is cheap; the
      // computed style is read only for an element whose box meets the canvas's.
      const all: Element[] = [];
      const collect = (root: Document | ShadowRoot | Element): void => {
        for (const el of Array.from(root.querySelectorAll('*'))) {
          all.push(el);
          if (el.shadowRoot) collect(el.shadowRoot);
        }
      };
      if (document.body) collect(document.body);
      for (const el of all) {
        if (el === c) continue;
        const r = el.getBoundingClientRect();
        const w = Math.min(r.right, box.right) - Math.max(r.left, box.left);
        const h = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
        if (w < 1 || h < 1) continue;
        if (el.contains(c) || c.contains(el)) continue;
        // The parts of an <svg> are judged as the svg itself.
        if (el.tagName.toLowerCase() !== 'svg' && el.parentElement && el.parentElement.closest('svg')) continue;
        let shown = true;
        for (let a: Element | null = el; a; a = a.parentElement) {
          const acs = getComputedStyle(a);
          if (acs.display === 'none' || (a === el && (acs.visibility === 'hidden' || acs.visibility === 'collapse')) || parseFloat(acs.opacity) === 0) { shown = false; break; }
        }
        if (!shown) continue;
        const cs = getComputedStyle(el);
        const tag = el.tagName.toLowerCase();
        const paints = MEDIA.includes(tag)
          || paintsBox(cs)
          || Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim() !== '')
          || paintedPseudo(el) !== null;
        if (!paints) continue;
        // The page's own controls, and what holds them, are not the picture.
        const control = el.closest(CONTROLS) || (!MEDIA.includes(tag) && el.querySelector(CONTROLS));
        if (control) {
          const n = name(el.closest(CONTROLS) || el);
          if (controls.length < 5 && !controls.includes(n)) controls.push(n);
          continue;
        }
        // Beneath the canvas, it shows only where the canvas is transparent: step 3 decides, with a finer sample. Paint
        // order is read from a hit test at the middle of the shared box; when either takes no pointer events it cannot be
        // read, and the element counts as above.
        const mx = (Math.max(r.left, box.left) + Math.min(r.right, box.right)) / 2;
        const my = (Math.max(r.top, box.top) + Math.min(r.bottom, box.bottom)) / 2;
        const stack = typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(mx, my) : [];
        const ci = stack.indexOf(c);
        const ei = stack.indexOf(el);
        if (ci >= 0 && ei > ci) { if (!beneath) beneath = name(el); continue; }
        return `${name(el)} is shown in the canvas's box, above it or where its stacking cannot be read, and the canvas's own pixels do not hold it`;
      }
    }

    // 3. A transparent pixel shows whatever is beneath the canvas: the page colour, a stage, a blank WebGL buffer.
    const w = c.width, h = c.height;
    if (!w || !h) return 'the canvas has no pixels';
    try {
      const grid = beneath ? 256 : 64;
      const sw = Math.min(grid, w), sh = Math.min(grid, h);
      const probe = document.createElement('canvas');
      probe.width = sw;
      probe.height = sh + 1;
      const ctx = probe.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(c, 0, 0, w, h, 0, 0, sw, sh);
        const spots: Array<[number, number]> = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [Math.floor(w / 2), Math.floor(h / 2)]];
        spots.forEach(([sx, sy], i) => { if (i < sw) ctx.drawImage(c, sx, sy, 1, 1, i, sh, 1, 1); });
        const px = ctx.getImageData(0, 0, sw, sh + 1).data;
        const used = sw * sh + Math.min(spots.length, sw);
        let clear = 0;
        for (let i = 0; i < used; i++) {
          const idx = i < sw * sh ? i : sw * sh + (i - sw * sh);
          if (px[idx * 4 + 3] < 255) clear++;
        }
        if (clear > 0) {
          return `the canvas has transparent pixels (${clear} of ${used} sampled), so what shows through them is not in its own pixels`
            + (beneath ? ` (${beneath} is beneath it)` : '');
        }
      }
    } catch (e) {
      return `the canvas cannot be sampled (${e instanceof Error ? e.message : String(e)})`;
    }
    return undefined;
  };
  const reason = whyNot();
  if (reason && !raw) return { reason, controls };

  let url: string;
  try { url = c.toDataURL('image/png'); } catch (e) { return { reason: `the canvas cannot be read (${e instanceof Error ? e.message : String(e)})`, controls }; }
  const prefix = 'data:image/png;base64,';
  return url.startsWith(prefix) && url.length > prefix.length ? { data: url.slice(prefix.length), controls, ...(reason ? { reason } : {}) } : { reason: 'the canvas read returned no image', controls };
}

/**
 * The throwaway profile folder puppeteer made for a browser it launched (`--user-data-dir=<tmp>/puppeteer_dev_chrome_profile-*`),
 * or null. A folder the person chose (any other name or place) is never returned, so it is never removed.
 */
export function puppeteerTempProfile(spawnargs: readonly string[] | undefined): string | null {
  const arg = (spawnargs ?? []).find((a) => a.startsWith('--user-data-dir='));
  if (!arg) return null;
  const dir = resolvePath(arg.slice('--user-data-dir='.length));
  return isPuppeteerTempProfile(dir) ? dir : null;
}

/** Remove a stopped browser's throwaway profile once its process has exited (at most a second's wait). */
async function removeStoppedProfile(proc: { exitCode?: number | null; signalCode?: string | null; once?: (e: string, f: () => void) => unknown } | null, dir: string): Promise<void> {
  if (proc && proc.exitCode === null && proc.signalCode === null && typeof proc.once === 'function') {
    await new Promise<void>((r) => { const t = setTimeout(r, 1000); proc.once!('exit', () => { clearTimeout(t); r(); }); });
  }
  await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => { /* left for the OS to clear */ });
}

export interface BrowserControllerConfig {
  /** PinePaper Studio URL (default: https://pinepaper.studio) */
  studioUrl?: string;
  /** Whether to run browser in headless mode (default: true) */
  headless?: boolean;
  /** Browser viewport width (default: 1280) */
  viewportWidth?: number;
  /** Browser viewport height (default: 800) */
  viewportHeight?: number;
  /** Timeout for page operations in ms (default: 30000) */
  timeout?: number;
  /** Enable agent mode with ?agent=1 URL parameter */
  agentMode?: boolean;
  /**
   * What navigations wait for (default: 'domcontentloaded').
   *
   * Not networkidle2, which asks for two-or-fewer connections held for half a
   * second — a bar Studio never clears behind a proxy, or with analytics and
   * polling sockets open, so connect would spend the entire timeout and fail
   * against a page that had been usable for seconds.
   * Readiness is waitForPinePaper()'s job; a navigation only has to hand us a
   * document.
   */
  waitUntil?: PageWaitUntil;
  /**
   * Chrome --proxy-server value (e.g. 'http://127.0.0.1:8080'). Setting it also
   * passes --ignore-certificate-errors, because a proxy that intercepts TLS
   * presents its own certificate and Chrome would otherwise refuse every
   * origin. Unset → neither flag, and certificate checking stays on.
   */
  proxy?: string;
  /**
   * Run code through FxTool's governor (app.runGenerated) when the build has
   * one. Default true. False raw-evals instead — see ExecuteCodeOptions.
   */
  governor?: boolean;
  /** Disable attaching to an existing warm browser daemon (`browser daemon start`). */
  disableDaemonAttach?: boolean;
  /** Leave a newly launched browser alive as a warm daemon on disconnect (when using external/remote Studio URL). */
  keepWarm?: boolean;
  /** Prefer `/render/index.html` over `/editor` when `PINEPAPER_STUDIO_DIR` provides a lightweight headless harness. */
  preferRenderHarness?: boolean;
}

export interface ExecuteCodeOptions {
  /**
   * Governor budget for this run, in ms. FxTool's runGenerated defaults to
   * 10_000 (RUN_DEFAULTS.timeoutMs, an async-tail Promise.race): a sane guard
   * against a runaway script, and the wrong number for an export — the one
   * operation that legitimately runs for minutes.
   */
  governorTimeoutMs?: number;
  /**
   * LARGE VALUES TRAVEL BESIDE THE CODE, NOT INSIDE IT.
   *
   * Inlining an image as a data: URL turned a 3000x800 photo into ~630KB of
   * generated JavaScript. The code still reached the page fine — it is an
   * evaluate ARGUMENT, not a script string — but app.runGenerated parses and
   * rewrites it, and its loop-guard transform bails on input that size:
   * "Loop-guard transform bailed (unusual syntax)". The run then produced
   * itemsCreated: 0 and lost the return value entirely, so the import reported
   * success with no itemId. Smaller photos worked, which is what made it look
   * like a registration bug rather than a size one.
   *
   * Anything staged here is written to window.__ppStage before the code runs
   * and read back by key, so the bytes never pass through the transform.
   */
  stage?: Record<string, string>;
  /**
   * Skip app.runGenerated entirely and raw-eval the code. That gives up the
   * governor report, the structured error codes and the seeded PRNG, so it is
   * the escape hatch for a deployed build whose governor ignores the budget
   * above — never a fast path. Defaults to the controller's `governor: false`.
   */
  bypassGovernor?: boolean;
}

export interface AgentConnectOptions {
  /** Run browser in headless mode (default: true for agent workflows) */
  headless?: boolean;
  /** Canvas preset to apply (optional) */
  canvasPreset?: string;
  /** Custom viewport width */
  viewportWidth?: number;
  /** Custom viewport height */
  viewportHeight?: number;
}

export interface BatchExecuteResult {
  success: boolean;
  results: Array<{
    index: number;
    success: boolean;
    result?: unknown;
    itemId?: string;
    error?: string;
  }>;
  itemIds: string[];
  executionTime: number;
  error?: string;
  screenshot?: string;
}

export interface ExecuteResult {
  success: boolean;
  result?: unknown;
  error?: string;
  screenshot?: string; // base64 encoded
  /** Governor report from app.runGenerated (items/complexity/guard/warnings), when available. */
  report?: Record<string, unknown>;
  /** Structured error code from the governor (PP_ITEM_BUDGET, PP_LOOP_BUDGET, …), when available. */
  errorCode?: string;
  /** How the code ran: 'governed' via app.runGenerated, or 'eval' fallback on older builds. */
  executedVia?: 'governed' | 'eval';
  /** Set when the call succeeded only after recovering from a stale page/frame. */
  recovered?: boolean;
  /**
   * Set alongside `recovered`: true if the canvas came back EMPTY (the page
   * reloaded and no scene was restored), so the caller must rebuild rather than
   * keep referencing item ids from before the reload. undefined = unknown.
   */
  canvasReset?: boolean;
  /**
   * Set alongside `recovered` when no live tab could be re-bound and the
   * browser was RELAUNCHED: the scene is gone for certain (canvasReset true).
   */
  relaunched?: boolean;
  /** The canvas size put back after a relaunch, when one was known. */
  canvasSizeRestored?: { width: number; height: number };
}

/**
 * Is PinePaper Studio actually usable? Evaluated IN THE PAGE, so it closes over
 * nothing.
 *
 * The old test was `app !== undefined || pinepaper !== undefined || paper !==
 * undefined`, hand-copied into four places. `window.paper` is Paper.js, which
 * attaches the moment the canvas script loads — long before Studio has built
 * its API — so all four sites could report ready against a page that would
 * throw on the first call.
 *
 * The test is FxTool's own, mirrored rather than invented: js/app.js polls
 * `app && app.itemRegistry && typeof app.create === 'function'` under the
 * comment "No global ready event exists — poll for the app surface the executor
 * needs". Two ordering details make both halves earn their place:
 * `window.PinePaper` is first assigned the CLASS at module load (no `create` —
 * create() is an instance method) and only later the instance, and the instance
 * assigns itself to the global from INSIDE its own constructor.
 *
 * Every candidate global is tested, not just the first truthy one: picking
 * `window.app` because it exists and then failing it would trade a false ready
 * for a false not-ready, which costs the whole timeout.
 */
export function pinePaperIsReady(): boolean {
  const w = window as unknown as Record<string, { create?: unknown; itemRegistry?: unknown } | undefined> & {
    __ppHeadlessRender?: boolean;
    __ppRenderInfo?: unknown;
  };
  if (w.__ppHeadlessRender && !w.__ppRenderInfo) return false;
  return [w.app, w.PinePaper, w.pinepaper].some(
    (api) => !!api && typeof api.create === 'function' && !!api.itemRegistry,
  );
}

/**
 * The page a browser left running for reuse carries so that it stops itself (daemonIdleWatchdog). It is never the
 * studio: attaching and session recovery pass over it.
 */
export const DAEMON_WATCHDOG_URL = 'about:blank#pinepaper-idle-watchdog';
const DAEMON_WATCHDOG_BINDING = '__pinepaperIdleWatchdog';

export function isDaemonWatchdogUrl(url: string): boolean {
  return url === DAEMON_WATCHDOG_URL;
}

/**
 * Page code: the idle watchdog of a browser left running for reuse (`browser daemon start`, `render --warm`, the
 * terminal's automatic warm browser). Its page is handed the browser's own DevTools channel and nothing else
 * (Target.exposeDevToolsProtocol, as `window[bindingName]`), and it closes the browser (Browser.close) once no client
 * has been attached to any page but its own for idleMs. A client is attached from the moment it connects until it
 * disconnects or its process ends, so a session that is working, or one that is connected and waiting, is never
 * closed under it, and the count starts again when the last one leaves. The browser stops itself: no process of
 * ours has to be running when the time comes. Returns false when the page has no channel (nothing was started).
 */
export function daemonIdleWatchdog(selfTargetId: string, idleMs: number, bindingName: string): boolean {
  type Info = { targetId: string; type: string; attached: boolean };
  type Message = { id?: number; method?: string; params?: { targetInfo?: Info; targetId?: string }; result?: { targetInfos?: Info[] }; error?: unknown };
  const w = window as unknown as Record<string, unknown>;
  const channel = w[bindingName] as { send?: (json: string) => void; onmessage?: (json: string) => void } | undefined;
  if (!channel || typeof channel.send !== 'function' || w.__pinepaperIdleWatchdogStarted) return false;
  const post = channel.send.bind(channel);
  w.__pinepaperIdleWatchdogStarted = true;
  const pending = new Map<number, (message: Message) => void>();
  const known = new Map<string, Info>();
  let nextId = 0;
  let lastUsed = Date.now();
  let busy = false;
  let closing = false;
  const inUse = (infos: Iterable<Info>): boolean => {
    for (const t of infos) if (t.type === 'page' && t.targetId !== selfTargetId && t.attached) return true;
    return false;
  };
  // The count runs from the last moment a client was seen attached, or seen leaving.
  const observe = (now: boolean): void => {
    if (now || busy) lastUsed = Date.now();
    busy = now;
  };
  const send = (method: string, params: Record<string, unknown> = {}): Promise<Message> => new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, resolve);
    post(JSON.stringify({ id, method, params }));
  });
  channel.onmessage = (json: string) => {
    let m: Message;
    try { m = JSON.parse(json) as Message; } catch { return; }
    if (typeof m.id === 'number') {
      const done = pending.get(m.id);
      pending.delete(m.id);
      if (done) done(m);
      return;
    }
    // Attach and detach events, so a client that comes and goes between two polls still restarts the count.
    const info = m.params?.targetInfo;
    if (info && (m.method === 'Target.targetCreated' || m.method === 'Target.targetInfoChanged')) known.set(info.targetId, info);
    else if (m.method === 'Target.targetDestroyed' && m.params?.targetId) known.delete(m.params.targetId);
    observe(inUse(known.values()));
  };
  void send('Target.setDiscoverTargets', { discover: true });
  setInterval(() => {
    if (closing) return;
    void send('Target.getTargets').then((reply) => {
      if (closing) return;
      observe(inUse(reply.result?.targetInfos ?? []));
      if (busy || Date.now() - lastUsed < idleMs) return;
      closing = true;
      void send('Browser.close').then((r) => { if (r.error) closing = false; });
    });
  }, Math.max(200, Math.min(1000, idleMs)));
  return true;
}

/**
 * Floor for how long CDP waits on a single call. Puppeteer's default is 180s,
 * which is shorter than a long video export's governor budget (handlers.ts,
 * EXPORT_GOVERNOR_DEFAULT_MS — this number, deliberately) — the protocol must
 * not be the thing that kills an export first, or the error blames the wrong
 * layer. PINEPAPER_TIMEOUT raises it past this floor.
 */
const MIN_PROTOCOL_TIMEOUT_MS = 900_000;

/**
 * Names the editor bootstrap attaches AFTER the instance exists.
 *
 * Readiness waits for `app.create` and `app.itemRegistry`, which exist the
 * moment the constructor has run — but js/app.js goes on to bolt roughly
 * sixty-five more names on, and sets `_appReady` when it is done. A tool
 * reaching one of those in that window finds undefined on a studio that has
 * it, which is the same shape as the code-split race and a different cause.
 *
 * Derived from the generated surface: anything marked 'bootstrap' and reached
 * by an emitter. Not hand-listed, so a name the bootstrap gains is covered.
 */
const BOOTSTRAP_SUBSYSTEMS: readonly string[] = Object.freeze(
  Object.entries(ENGINE_SURFACE)
    .filter(([, kind]) => kind === 'bootstrap')
    .map(([name]) => name),
);

// =============================================================================
// BROWSER CONTROLLER CLASS
// =============================================================================

/**
 * Controls PinePaper Studio via Puppeteer.
 *
 * This controller:
 * 1. Launches a browser and navigates to PinePaper Studio
 * 2. Executes JavaScript code directly in the page context
 * 3. Captures screenshots to show results
 */
/**
 * Time spent in the studio page, accumulated across every call: executing code
 * and taking screenshots. index.ts reads the change around each tool call, so
 * every tool's _meta timing has a browser breakdown, including tools that do
 * not go through executeOrGenerate (gate A2, 1.6.19).
 */
export const BROWSER_TIME = { executeMs: 0, screenshotMs: 0 };

/**
 * The browser driver. Puppeteer is NOT a dependency of this package, not even an
 * optional peer (it was one up to 1.6.25): browser automation is a handful of tools, and a
 * headless-browser download with an install script is a large thing to put
 * in every user's install. A declared peer, optional or not, still puts its whole
 * tree in an audit of this package. The user installs it beside the
 * server when they want the executing mode (README, "Install").
 *
 * Tried in order: `puppeteer` (its own Chrome), then `puppeteer-core` driving a
 * browser already on the machine (1.6.25: the Claude Desktop bundle ships
 * puppeteer-core, not a Chrome download): PINEPAPER_CHROME_PATH when set, else
 * the installed Chrome. Neither present → the install instruction, not a crash.
 */
const PUPPETEER_MIN_MAJOR = 22;

type PuppeteerModule = {
  default: {
    launch: (opts: Record<string, unknown>) => Promise<Browser>;
    connect: (opts: Record<string, unknown>) => Promise<Browser>;
  };
};

/**
 * How each browser driver is found. Every module specifier is a string LITERAL, so a reader sees exactly which two
 * packages this file can load; nothing here builds a module name at run time.
 *
 * `importHere` is an ordinary `import('puppeteer')`. Node resolves a bare specifier from the importing file's own
 * location, walking up through the node_modules folders above dist/browser/, as it would for a declared dependency:
 * `npx -p puppeteer -p @pinepaper.studio/mcp-server`, a global install of both, and a project install all put
 * puppeteer where that finds it. It is NOT resolved from process.cwd() (ESM ignores the working directory and
 * NODE_PATH): an MCP client starts the server in whatever folder is open, which can be a cloned repository, and a
 * node_modules/puppeteer planted there must not run as this process.
 *
 * `requireFrom` serves the one other place looked in: a folder the user names in PINEPAPER_PUPPETEER_FROM (an
 * absolute path), for a strict layout — pnpm with hoist=false, Yarn PnP strict — where a package cannot see its
 * project's undeclared packages. It requires the same literal specifier from that folder (createRequire), so every
 * module the package loads is named in its source; it is reached only when the user has set the variable.
 */
const DRIVERS = {
  puppeteer: {
    importHere: (): Promise<unknown> => import('puppeteer'),
    requireFrom: (req: NodeRequire): unknown => req('puppeteer'),
    packageJson: (req: NodeRequire): string => req.resolve('puppeteer/package.json'),
  },
  'puppeteer-core': {
    importHere: (): Promise<unknown> => import('puppeteer-core'),
    requireFrom: (req: NodeRequire): unknown => req('puppeteer-core'),
    packageJson: (req: NodeRequire): string => req.resolve('puppeteer-core/package.json'),
  },
} as const;
type DriverName = keyof typeof DRIVERS;

/** Load a driver the user installed beside this package (or in PINEPAPER_PUPPETEER_FROM); null when absent. */
async function importOptional(name: DriverName): Promise<{ mod: PuppeteerModule; version: string | null; source: 'package' | 'env' } | null> {
  const driver = DRIVERS[name];
  const versionFrom = (base: string): string | null => {
    try {
      const pkgPath = driver.packageJson(createRequire(base));
      return String(JSON.parse(readFileSync(pkgPath, 'utf8')).version ?? '') || null;
    } catch { return null; /* no exported package.json: version unknown, not refused */ }
  };
  try {
    return { mod: await driver.importHere() as PuppeteerModule, version: versionFrom(import.meta.url), source: 'package' };
  } catch { /* not beside this package (or present and failing to load: treated as absent, as before) */ }
  const from = env('PINEPAPER_PUPPETEER_FROM')?.trim();
  if (!from || !isAbsolute(from)) return null;
  const base = pathToFileURL(join(from, 'package.json')).href;
  try {
    // require() of an ES module (Node ≥ 22.12 unflagged; engines says ≥ 22.13): the literal name, resolved from
    // the folder the user named, and no import() of a computed path anywhere in the package.
    return { mod: driver.requireFrom(createRequire(base)) as PuppeteerModule, version: versionFrom(base), source: 'env' };
  } catch { return null; }
}

export interface DetectedBrowser {
  name: string;
  path: string;
}

export interface BrowserDriverProbe {
  driver: DriverName | null;
  version: string | null;
  meetsMinVersion: boolean;
  minMajor: number;
  source: 'package' | 'env' | null;
  puppeteerFromEnv: string | null;
  chromePathEnv: string | null;
  chromePathExists: boolean | null;
  detectedBrowsers: DetectedBrowser[];
  /** puppeteer's own downloaded browser, when it is really on disk (its install step can fail without saying so). */
  managedBrowserPath: string | null;
}

/**
 * Addresses a film does not need: the browser's own housekeeping, and the Studio page's visit statistics and error
 * reports. The browser this package starts does not look them up. On a machine that asks its owner about each new
 * address, every one of them was a question to answer before the first film.
 */
export const UNUSED_HOSTS: readonly string[] = [
  // the browser's own
  'accounts.google.com',
  'clients2.google.com',
  'content-autofill.googleapis.com',
  'optimizationguide-pa.googleapis.com',
  'update.googleapis.com',
  'safebrowsing.googleapis.com',
  'edgedl.me.gvt1.com',
  // the page's statistics and error reports
  'www.googletagmanager.com',
  '*.google-analytics.com',
  '*.analytics.google.com',
  'cloudflareinsights.com',
  'static.cloudflareinsights.com',
  '*.ingest.us.sentry.io',
];

const KNOWN_BROWSER_PATHS: Readonly<Partial<Record<NodeJS.Platform, ReadonlyArray<readonly [string, string]>>>> = {
  darwin: [
    ['Google Chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
    ['Chromium', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
    ['Brave', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'],
    ['Microsoft Edge', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  ],
  linux: [
    ['Google Chrome', '/usr/bin/google-chrome'],
    ['Google Chrome', '/usr/bin/google-chrome-stable'],
    ['Chromium', '/usr/bin/chromium'],
    ['Chromium', '/usr/bin/chromium-browser'],
    ['Chromium (Snap)', '/snap/bin/chromium'],
    ['Brave', '/usr/bin/brave-browser'],
    ['Microsoft Edge', '/usr/bin/microsoft-edge'],
  ],
  win32: [
    ['Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'],
    ['Google Chrome (x86)', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'],
    ['Microsoft Edge', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'],
    ['Microsoft Edge (x64)', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'],
    ['Brave', 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
  ],
};

/** Inspect standard OS locations for Chromium-family binaries without spawning a shell. */
export function detectInstalledBrowsers(platform: NodeJS.Platform = process.platform): DetectedBrowser[] {
  const candidates = KNOWN_BROWSER_PATHS[platform] ?? [];
  const installed = candidates
    .filter(([, p]) => existsSync(p) && !(platform === 'linux' && isSnapStub(p)))
    .map(([name, path]) => ({ name, path }));
  return [...installed, ...downloadedBrowsers(platform)];
}

/** Ubuntu's /usr/bin/chromium-browser is a script that only says to install a snap: not a browser until that is done. */
export function isSnapStub(path: string, snapInstalled = existsSync('/snap/bin/chromium')): boolean {
  if (snapInstalled) return false;
  try {
    if (statSync(path).size > 16_384) return false;
    return readFileSync(path, 'utf8').includes('snap install chromium');
  } catch {
    return false;
  }
}

/** Where Chromium is inside a Playwright download, by platform; the folder name has changed between its versions. */
const PLAYWRIGHT_BINARIES: Readonly<Partial<Record<NodeJS.Platform, readonly string[]>>> = {
  linux: ['chrome-linux64/chrome', 'chrome-linux-arm64/chrome', 'chrome-linux/chrome'],
  darwin: ['chrome-mac-arm64', 'chrome-mac-x64', 'chrome-mac'].flatMap((d) => [
    `${d}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
    `${d}/Chromium.app/Contents/MacOS/Chromium`,
  ]),
  win32: ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe'],
};

function playwrightCache(platform: NodeJS.Platform): string {
  const home = homedir();
  if (platform === 'darwin') return join(home, 'Library', 'Caches', 'ms-playwright');
  if (platform === 'win32') return join(home, 'AppData', 'Local', 'ms-playwright');
  return join(home, '.cache', 'ms-playwright');
}

/** Chromium that Playwright downloaded, newest first. Machines set up for coding agents often have only this one. */
export function downloadedBrowsers(platform: NodeJS.Platform = process.platform, cache: string = playwrightCache(platform)): DetectedBrowser[] {
  let folders: string[];
  try {
    folders = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d));
  } catch {
    return [];
  }
  const build = (d: string) => Number(d.slice('chromium-'.length));
  return folders
    .sort((a, b) => build(b) - build(a))
    .flatMap((d) => (PLAYWRIGHT_BINARIES[platform] ?? []).map((rel) => join(cache, d, ...rel.split('/'))))
    .filter((path) => existsSync(path))
    .map((path) => ({ name: 'Chromium (Playwright)', path }));
}

/** How to get a browser this package can start, in commands that work on that system. */
export function browserHowTo(platform: NodeJS.Platform = process.platform): string {
  if (platform === 'linux') {
    return 'On Debian run `apt-get update && apt-get install -y chromium`; on Ubuntu run `npx -y playwright install --with-deps chromium` (each needs root or sudo). A browser that is somewhere else: set PINEPAPER_CHROME_PATH to it.';
  }
  return 'Install Chrome from https://www.google.com/chrome/, or set PINEPAPER_CHROME_PATH to Chromium, Edge or Brave.';
}

/** Why the browser did not start: the first line, and the missing library when there is one further down. */
export function launchFailureReason(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const first = msg.split('\n')[0].trim();
  const library = /error while loading shared libraries: ([^\s:]+)/.exec(msg)?.[1];
  return library && !first.includes(library) ? `${first} Missing library: ${library}` : first;
}

/**
 * Refuse UNUSED_HOSTS inside the page too, before it loads: behind a proxy the browser hands names over without
 * looking them up, so the launch flag alone does nothing there. Best effort: a film does not depend on it.
 */
async function quietPage(page: Page): Promise<void> {
  try {
    const session = await page.createCDPSession();
    await session.send('Network.enable');
    await session.send('Network.setBlockedURLs', { urls: UNUSED_HOSTS.map((h) => `*://${h}/*`) });
  } catch { /* the page still works, it only asks for more than it needs */ }
}

/** The browser puppeteer downloaded for itself, or null when the file is not there. */
async function managedBrowser(full: { mod: PuppeteerModule } | null): Promise<string | null> {
  if (!full) return null;
  try {
    const own = full.mod.default as unknown as { executablePath?: () => string | Promise<string> };
    const path = await own.executablePath?.();
    return path && existsSync(path) ? path : null;
  } catch {
    return null;
  }
}

function majorVersionOf(version: string | null): number {
  return version ? Number(version.split('.')[0]) : NaN;
}

/** Probe installed Puppeteer driver, env configuration, and local Chromium-family binaries. */
export async function probeBrowserEnvironment(): Promise<BrowserDriverProbe> {
  const coreLoaded = await importOptional('puppeteer-core');
  const full = await importOptional('puppeteer');
  const puppeteerFromEnv = env('PINEPAPER_PUPPETEER_FROM')?.trim() || null;
  const chromePathEnv = env('PINEPAPER_CHROME_PATH')?.trim() || null;
  const chromePathExists = chromePathEnv ? existsSync(chromePathEnv) : null;
  const detectedBrowsers = detectInstalledBrowsers();

  // Prefer puppeteer-core whenever a local browser is available, falling back to puppeteer.
  const hasLocalBrowser = Boolean(chromePathExists || detectedBrowsers.length > 0);
  const chosen = (coreLoaded && (hasLocalBrowser || !full))
    ? { name: 'puppeteer-core' as const, ...coreLoaded }
    : full
      ? { name: 'puppeteer' as const, ...full }
      : coreLoaded
        ? { name: 'puppeteer-core' as const, ...coreLoaded }
        : null;

  const version = chosen?.version ?? null;
  const major = majorVersionOf(version);
  return {
    driver: chosen?.name ?? null,
    version,
    meetsMinVersion: chosen ? (!Number.isFinite(major) || major >= PUPPETEER_MIN_MAJOR) : false,
    minMajor: PUPPETEER_MIN_MAJOR,
    source: chosen?.source ?? null,
    puppeteerFromEnv,
    chromePathEnv,
    chromePathExists,
    detectedBrowsers,
    managedBrowserPath: await managedBrowser(full),
  };
}

function refuseOldPuppeteer(name: string, version: string | null): void {
  const major = majorVersionOf(version);
  if (Number.isFinite(major) && major < PUPPETEER_MIN_MAJOR) {
    throw new Error(`The browser tools need ${name} ${PUPPETEER_MIN_MAJOR} or newer; ${version} is installed. Run \`npm i ${name}@latest\` (or add -p ${name}@latest to the npx call), then retry.`);
  }
}

async function loadPuppeteer(): Promise<{
  launch: (opts: Record<string, unknown>) => Promise<Browser>;
  connect: (opts: Record<string, unknown>) => Promise<Browser>;
}> {
  const coreLoaded = await importOptional('puppeteer-core');
  if (coreLoaded) refuseOldPuppeteer('puppeteer-core', coreLoaded.version);
  const full = await importOptional('puppeteer');
  if (full) refuseOldPuppeteer('puppeteer', full.version);

  const explicitExe = env('PINEPAPER_CHROME_PATH')?.trim();
  const detectedExe = explicitExe || detectInstalledBrowsers()[0]?.path;

  // Prefer puppeteer-core reusing the user's installed Chrome/Edge/Brave/Chromium
  // so no redundant ~300 MB Chromium binary download is required.
  if (coreLoaded && detectedExe) {
    const core = coreLoaded.mod;
    return {
      launch: async (opts) => {
        try {
          return await core.default.launch({ ...opts, executablePath: detectedExe });
        } catch (e) {
          const why = launchFailureReason(e);
          throw new Error(explicitExe
            ? `Could not start the browser at PINEPAPER_CHROME_PATH (${explicitExe}): ${why}`
            : `The canvas tools tried to start ${detectedExe} via puppeteer-core, and it failed (${why}). ${browserHowTo()} Then retry.`);
        }
      },
      connect: (opts) => core.default.connect(opts),
    };
  }
  if (full) {
    return {
      launch: async (opts) => {
        try {
          return await full.mod.default.launch({ ...opts, ...(explicitExe ? { executablePath: explicitExe } : {}) });
        } catch (e) {
          const why = launchFailureReason(e);
          // Its download can fail without a word (no unzip on the machine) or be for another puppeteer version.
          throw new Error(explicitExe
            ? `Could not start the browser at PINEPAPER_CHROME_PATH (${explicitExe}): ${why}`
            : `The canvas tools could not start puppeteer's browser (${why}). ${browserHowTo()} Then retry.`);
        }
      },
      connect: (opts) => full.mod.default.connect(opts),
    };
  }
  if (coreLoaded) {
    const core = coreLoaded.mod;
    return {
      launch: async (opts) => {
        try {
          return await core.default.launch({ ...opts, ...(explicitExe ? { executablePath: explicitExe } : { channel: 'chrome' }) });
        } catch (e) {
          const why = launchFailureReason(e);
          throw new Error(explicitExe
            ? `Could not start the browser at PINEPAPER_CHROME_PATH (${explicitExe}): ${why}`
            : `The canvas tools drive your installed Google Chrome via puppeteer-core, and it could not be started (${why}). ${browserHowTo()} Then retry.`);
        }
      },
      connect: (opts) => core.default.connect(opts),
    };
  }
  throw new Error(
    'The browser tools need puppeteer-core (reuses your existing Chrome/Edge/Brave with 0 MB browser download) or puppeteer, neither of which is bundled: under npx, run `-y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp` (or `-p puppeteer` if no browser is installed). Installed globally: `npm i -g @pinepaper.studio/mcp-server puppeteer-core`; in a project: `npm i puppeteer-core` (with pnpm hoist=false or Yarn PnP strict, also set PINEPAPER_PUPPETEER_FROM). For browser-free code generation, set PINEPAPER_EXECUTION_MODE=code.',
  );
}

/** Opens one page of this computer in a window of its own, with a profile of its own. `closed` is told when the person shuts it. */
export async function openWindow(url: string, closed: () => void): Promise<{ close: () => Promise<void> }> {
  const browser = await (await loadPuppeteer()).launch({ headless: false, defaultViewport: null, args: [`--app=${url}`, '--window-size=1440,920', '--no-first-run', '--no-default-browser-check'] });
  browser.once('disconnected', closed);
  return { close: () => browser.close().catch(() => undefined) };
}

/** A browser a controller launched, let go of and left running for reuse (leaveBrowserRunning). */
export interface LeftBrowser {
  /** The browser's process id. */
  pid: number;
  /** Its loopback DevTools endpoint. */
  wsEndpoint: string;
  /** The throwaway profile puppeteer made for it, if it made one. */
  profileDir: string | null;
  /**
   * Settles once the browser process has exited (its idle watchdog closed it, it crashed, or it was stopped) and, while
   * this process is there to see it, its throwaway profile has been removed.
   */
  exited: Promise<void>;
  /** Stop it now: SIGTERM, then its whole process group after CLOSE_TIMEOUT_MS. Settles once it has exited. */
  stop: () => Promise<void>;
  /** Let this process exit while the browser keeps running (the CLI's warm reuse). */
  unref: () => void;
}

function leftBrowserHandle(proc: NonNullable<ReturnType<Browser['process']>>, pid: number, wsEndpoint: string): LeftBrowser {
  const profileDir = puppeteerTempProfile(proc.spawnargs);
  const gone = () => (proc.exitCode ?? null) !== null || (proc.signalCode ?? null) !== null;
  const processExit = gone() || typeof proc.once !== 'function'
    ? Promise.resolve()
    : new Promise<void>((resolve) => { proc.once('exit', () => resolve()); });
  // Puppeteer removes the profile on exit too, but does not hold this process open for it.
  const exited = processExit.then(async () => {
    if (profileDir) await rm(profileDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  });
  const within = (ms: number) => new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    void exited.then(() => { clearTimeout(timer); resolve(true); });
  });
  return {
    pid,
    wsEndpoint,
    profileDir,
    exited,
    stop: async () => {
      if (gone()) return;
      try { proc.kill('SIGTERM'); } catch { /* already gone */ }
      if (await within(PinePaperBrowserController.CLOSE_TIMEOUT_MS)) return;
      // Puppeteer starts the browser as the leader of its own process group on Linux and macOS: stop all of it.
      try {
        if (process.platform === 'win32') proc.kill('SIGKILL');
        else process.kill(-pid, 'SIGKILL');
      } catch {
        try { proc.kill('SIGKILL'); } catch { /* already gone */ }
      }
      await within(1000);
    },
    unref: () => {
      const handle = proc as unknown as {
        unref?: () => void;
        stdin?: { unref?: () => void } | null;
        stdout?: { unref?: () => void } | null;
        stderr?: { unref?: () => void } | null;
      };
      handle.unref?.();
      handle.stdin?.unref?.();
      handle.stdout?.unref?.();
      handle.stderr?.unref?.();
    },
  };
}

/** PINEPAPER_TIMEOUT in ms, or undefined when it is unset or not a positive number (said on stderr). */
function envTimeoutMs(): number | undefined {
  const raw = env('PINEPAPER_TIMEOUT');
  if (!raw) return undefined;
  const ms = Number(raw);
  if (!Number.isFinite(ms)) console.error(`[PinePaper] PINEPAPER_TIMEOUT="${raw}" is not a number — ignoring it.`);
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

export class PinePaperBrowserController {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private config: Required<BrowserControllerConfig>;
  private isConnected = false;
  private isAgentMode = false;
  private connectingPromise: Promise<void> | null = null;
  private readonly hasExplicitStudioUrl: boolean;
  private readonly disableDaemonAttach: boolean;
  private readonly keepWarm: boolean;
  private readonly preferRenderHarness: boolean;
  private preLaunchExitListeners: Set<(...args: unknown[]) => void> | null = null;
  private attachedToDaemon = false;
  /** The idle timeout in the record of the warm browser this controller attached to (0: none, or not found by its record). */
  private attachedDaemonIdleSec = 0;
  private localStudioClose: (() => Promise<void>) | null = null;
  private desktopAuth: { origin: string; token: string } | null = null;
  private resolvedSource: ResolvedStudioSource['source'] | null = null;

  constructor(config: BrowserControllerConfig = {}) {
    this.hasExplicitStudioUrl = Boolean(config.studioUrl?.trim());
    this.disableDaemonAttach = config.disableDaemonAttach === true;
    this.keepWarm = config.keepWarm === true;
    this.preferRenderHarness = config.preferRenderHarness === true;
    // Ensure URL points to /editor where the code console and API are available (keep explicit /render harness paths intact)
    let studioUrl = config.studioUrl?.trim() || 'https://pinepaper.studio';
    const originalUrl = studioUrl;

    if (!studioUrl.includes('/editor') && !studioUrl.includes('/render')) {
      studioUrl = studioUrl.replace(/\/$/, '') + '/editor';
    }

    // MCP server ALWAYS uses agent mode - add agent parameter to URL
    // This is critical for proper PinePaper agent integration
    const url = new URL(studioUrl);
    url.searchParams.set('agent', '1');
    url.searchParams.set('mode', 'agent');
    studioUrl = url.toString();

    this.config = {
      studioUrl,
      headless: config.headless ?? true, // Default to headless for MCP server performance
      viewportWidth: config.viewportWidth || 1280,
      viewportHeight: config.viewportHeight || 800,
      timeout: config.timeout || envTimeoutMs() || 30000,
      agentMode: true, // MCP server always uses agent mode
      waitUntil: config.waitUntil || 'domcontentloaded',
      // Read here, not only for the MCP server's controller: the CLI commands make their own.
      proxy: config.proxy ?? env('PINEPAPER_PROXY')?.trim() ?? '',
      governor: config.governor ?? true,
      disableDaemonAttach: this.disableDaemonAttach,
      keepWarm: this.keepWarm,
      preferRenderHarness: this.preferRenderHarness,
    };

    console.error(`[PinePaper] Controller initialized:`);
    console.error(`[PinePaper]   Original URL: ${redactUrl(originalUrl)}`);
    console.error(`[PinePaper]   Agent URL: ${redactUrl(studioUrl)}`);
    console.error(`[PinePaper]   Headless: ${this.config.headless}`);
    console.error(`[PinePaper]   waitUntil: ${this.config.waitUntil}, timeout: ${this.config.timeout}ms`);
    if (this.config.proxy) {
      console.error(`[PinePaper]   Proxy: ${this.config.proxy} — certificate errors ignored for this session`);
    }
    if (!this.config.governor) {
      console.error('[PinePaper]   Governor: OFF — raw eval, no report, no seeded determinism');
    }
  }

  /**
   * Chrome flags shared by both launch paths, so a proxy configured once does
   * not go missing from whichever path the caller happens to take.
   */
  private launchArgs(viewportWidth: number, viewportHeight: number, extra: string[] = []): string[] {
    const args = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      `--window-size=${viewportWidth},${viewportHeight}`,
      `--host-resolver-rules=${UNUSED_HOSTS.map((h) => `MAP ${h} 127.0.0.1:9`).join(', ')}`,
      ...(this.config.headless
        ? [
          '--disable-extensions',
          '--disable-default-apps',
          '--disable-sync',
          '--disable-background-networking',
          '--disable-component-update',
          '--disable-features=AutofillServerCommunication,NetworkTimeServiceQuerying,OptimizationHints',
          '--no-first-run',
        ]
        : []),
      ...extra,
    ];
    // Strictly gated on an explicitly configured proxy. Relaxing certificate
    // checking for every run would be a silent downgrade; here it is the
    // consequence of a flag the operator set for their own interception proxy.
    if (this.config.proxy) {
      // The unused addresses skip the proxy, so the rule above still stops them on this machine.
      args.push(`--proxy-server=${this.config.proxy}`, `--proxy-bypass-list=${UNUSED_HOSTS.join(';')}`, '--ignore-certificate-errors');
    }
    return args;
  }

  /** Launch options shared by both paths — see MIN_PROTOCOL_TIMEOUT_MS. */
  private launchOptions(headless: boolean, args: string[]): Record<string, unknown> {
    return {
      headless,
      args,
      protocolTimeout: Math.max(this.config.timeout, MIN_PROTOCOL_TIMEOUT_MS),
      ...(this.keepWarm ? { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false } : {}),
    };
  }

  /**
   * Get URL with agent mode parameter
   */
  private getAgentUrl(baseUrl: string): string {
    const url = new URL(uncountedUrl(baseUrl));
    url.searchParams.set('agent', '1');
    url.searchParams.set('mode', 'agent');
    return url.toString();
  }

  /**
   * Check if in agent mode
   */
  get agentMode(): boolean {
    return this.isAgentMode;
  }

  /**
   * Check if connected to browser
   */
  get connected(): boolean {
    return this.isConnected && this.page !== null;
  }

  /**
   * The studio's video export, if one is running: its 0..100 progress. Read
   * concurrently with the call that started it (the export awaits between
   * frames, so a second evaluate gets a turn). null when nothing is exporting
   * or the page cannot be read.
   */
  async exportStatus(): Promise<{ percent: number } | null> {
    if (!this.page || !this.isConnected) return null;
    try {
      return await this.page.evaluate(() => {
        const app = (window as any).app || (window as any).PinePaper;
        const ve = app && app.exportEngine && app.exportEngine.videoExporter;
        if (!ve || !ve.isRecording) return null;
        const p = Number(ve.progress);
        return { percent: Number.isFinite(p) ? Math.max(0, Math.min(100, p)) : 0 };
      });
    } catch {
      return null;
    }
  }

  /**
   * Stop a running video export (VideoExporter.cancel: closes the encoders and
   * the muxer). For a cancelled MCP request, so the studio does not keep
   * rendering minutes of video nobody will receive. True if one was stopped.
   */
  async cancelExport(): Promise<boolean> {
    if (!this.page || !this.isConnected) return false;
    try {
      return await this.page.evaluate(async () => {
        const app = (window as any).app || (window as any).PinePaper;
        const ve = app && app.exportEngine && app.exportEngine.videoExporter;
        if (!ve || !ve.isRecording || typeof ve.cancel !== 'function') return false;
        await ve.cancel();
        return true;
      });
    } catch {
      return false;
    }
  }

  /**
   * Run `fn` on a page in a fresh, ISOLATED browser context (its own cookies,
   * storage, and a dedicated loopback pinned proxy that validates every HTTP
   * and CONNECT target once and connects directly to the checked IP).
   */
  async withIsolatedPage<T>(
    fn: (page: Page, guard?: { lastRefusal: () => UnsafeUrlError | null }) => Promise<T>,
  ): Promise<T> {
    if (!this.browser) throw new Error('Not connected to browser');
    const proxy = await createPinnedBrowserProxy();
    const context = await this.browser.createBrowserContext({
      proxyServer: proxy.url,
      proxyBypassList: ['<-loopback>'],
    });
    const started = Date.now();
    try {
      const page = await context.newPage();
      return await fn(page, { lastRefusal: () => proxy.lastRefusal() });
    } finally {
      BROWSER_TIME.executeMs += Date.now() - started;
      await context.close().catch(() => {});
      await proxy.close().catch(() => {});
    }
  }

  /**
   * Expose a temporary host callback on `this.page` (`window[name]`) and guarantee cleanup after `run()` completes.
   */
  async withExposedFunction<T>(
    name: string,
    fn: (...args: any[]) => unknown,
    run: () => Promise<T>,
  ): Promise<T> {
    if (!this.page) throw new Error('Not connected to browser');
    await this.page.exposeFunction(name, fn);
    try {
      return await run();
    } finally {
      try {
        await (this.page as unknown as { removeExposedFunction?: (n: string) => Promise<void> }).removeExposedFunction?.(name);
      } catch { /* ignore */ }
      await this.page.evaluate((hookName: string) => {
        try {
          delete (window as unknown as Record<string, unknown>)[hookName];
        } catch { /* ignore */ }
      }, name).catch(() => {});
    }
  }

  private async ensureStudioSource(): Promise<void> {
    if (this.hasExplicitStudioUrl || this.resolvedSource !== null) return;
    const resolved = await resolveStudioSource();
    this.resolvedSource = resolved.source;
    const hasRenderHarness =
      this.preferRenderHarness &&
      resolved.source === 'studio-dir' &&
      existsSync(join(resolved.dir, 'render', 'index.html'));
    const raw = hasRenderHarness
      ? resolved.url.replace(/\/$/, '') + '/render/index.html'
      : resolved.url.includes('/editor') || resolved.url.includes('/render')
        ? resolved.url
        : resolved.url.replace(/\/$/, '') + '/editor';
    const nextUrl = this.getAgentUrl(raw);
    this.config.studioUrl = nextUrl;

    if (resolved.source === 'studio-dir') {
      this.localStudioClose = resolved.close;
      this.desktopAuth = null;
      console.error(`[PinePaper] Using local Studio directory: ${resolved.dir} (${resolved.url})`);
      if (hasRenderHarness) {
        console.error('[PinePaper] Using lightweight headless render harness (/render/index.html)');
      }
    } else if (resolved.source === 'desktop-app') {
      this.desktopAuth = { origin: new URL(resolved.url).origin, token: resolved.token };
      this.localStudioClose = null;
      console.error(`[PinePaper] Using local PinePaper Desktop loopback (${resolved.url}${resolved.version ? ` v${resolved.version}` : ''})`);
    } else {
      this.desktopAuth = null;
      this.localStudioClose = null;
    }
  }

  /**
   * Run `fn` on an isolated headless browser instance navigated to PinePaper Studio in agent mode.
   * Each parallel segment worker runs in its own Chromium process so WebCodecs VideoEncoder and
   * GPU Skia compositing never contend or deadlock on a shared Chromium GPU/utility process.
   */
  async withIsolatedStudioPage<T>(
    fn: (worker: { executeCode: (code: string, takeScreenshot?: boolean, options?: ExecuteCodeOptions) => Promise<ExecuteResult> }) => Promise<T>
  ): Promise<T> {
    if (!this.browser) throw new Error('Not connected to browser');
    await this.ensureStudioSource();
    const puppeteer = await loadPuppeteer();
    const workerBrowser = await puppeteer.launch(
      this.launchOptions(true, this.launchArgs(this.config.viewportWidth, this.config.viewportHeight))
    );
    const started = Date.now();
    try {
      const pages = await workerBrowser.pages();
      const page = pages[0] ?? await workerBrowser.newPage();
      await page.setViewport({ width: this.config.viewportWidth, height: this.config.viewportHeight });
      await quietPage(page);
      await page.goto(this.navigationTargetUrl(true), { waitUntil: this.config.waitUntil, timeout: this.config.timeout });
      await page.waitForFunction(pinePaperIsReady, { polling: 50, timeout: this.config.timeout });
      return await fn({
        executeCode: (code, _takeScreenshot = false, opts = {}) => this.evaluateInStudioPage(page, code, opts),
      });
    } finally {
      BROWSER_TIME.executeMs += Date.now() - started;
      await this.closeBrowserSafely(workerBrowser);
    }
  }

  /**
   * Get current studio URL (always includes agent parameters for MCP server)
   */
  get studioUrl(): string {
    return this.config.studioUrl;
  }

  /**
   * Get the actual URL being used (same as studioUrl since MCP always uses agent mode)
   */
  get actualUrl(): string {
    return this.config.studioUrl;
  }

  /**
   * Whether the browser is running in headless mode
   */
  get isHeadless(): boolean {
    return this.config.headless;
  }

  /** WebSocket DevTools endpoint of the connected browser, if available. */
  get wsEndpoint(): string | null {
    return this.browser && typeof this.browser.wsEndpoint === 'function' ? this.browser.wsEndpoint() : null;
  }

  /** True when this controller attached to an existing warm browser daemon instead of launching its own browser. */
  get isAttachedToDaemon(): boolean {
    return this.attachedToDaemon;
  }

  /** Pre-load the Studio's export engine bundle while a warm daemon sits idle. */
  async warmExportEngine(): Promise<void> {
    if (!this.page || !this.isConnected) return;
    const exportCls = Object.values(LAZY_HEAVY_CLASSES).find((c) => /Export/.test(c));
    await this.page.evaluate(async (clsName: string | undefined) => {
      const app = (window as any).app || (window as any).PinePaper;
      if (!app) return;
      if (clsName && typeof app.ensureHeavy === 'function') await app.ensureHeavy(clsName);
      else if (typeof app.ensureHeavyModules === 'function') await app.ensureHeavyModules();
    }, exportCls);
  }

  private async releaseCurrentBrowser(): Promise<void> {
    if (!this.browser) return;
    if (this.attachedToDaemon) {
      await this.browser.disconnect().catch(() => {});
    } else {
      await this.closeBrowserSafely(this.browser);
    }
    this.attachedToDaemon = false;
    this.attachedDaemonIdleSec = 0;
    this.browser = null;
    this.page = null;
  }

  /**
   * Give the browser its idle watchdog: a page of its own (DAEMON_WATCHDOG_URL) running daemonIdleWatchdog, which
   * closes the browser once no client has been attached to it for idleTimeoutSec. Throws, with that page closed
   * again, when the browser cannot carry one.
   */
  private async installIdleWatchdog(idleTimeoutSec: number): Promise<void> {
    if (!this.browser) throw new Error('no browser');
    const page = await this.browser.newPage();
    try {
      await page.goto(DAEMON_WATCHDOG_URL);
      const own = await page.createCDPSession();
      const { targetInfo } = await own.send('Target.getTargetInfo');
      await own.detach().catch(() => {});
      const root = await this.browser.target().createCDPSession();
      try {
        await root.send('Target.exposeDevToolsProtocol', { targetId: targetInfo.targetId, bindingName: DAEMON_WATCHDOG_BINDING });
      } finally {
        await root.detach().catch(() => {});
      }
      const started = await page.evaluate(daemonIdleWatchdog, targetInfo.targetId, idleTimeoutSec * 1000, DAEMON_WATCHDOG_BINDING);
      if (!started) throw new Error('the watchdog page was not given the browser channel');
    } catch (e) {
      await page.close().catch(() => {});
      throw e;
    }
  }

  /**
   * Let go of the browser this controller launched and leave it running, for `browser daemon start` and the CLI's
   * warm reuse. With idleTimeoutSec > 0 it first gets its idle watchdog, so it stops itself once no client has been
   * attached for that long, whoever started it and whether or not this process still runs; 0 leaves it running until
   * it is stopped. null, with nothing let go, when it cannot be left safely: no launched browser, no loopback
   * endpoint, or a browser that cannot carry the watchdog. The local studio server, if any, stays with this
   * controller (disconnect() closes it).
   */
  async leaveBrowserRunning(idleTimeoutSec: number): Promise<LeftBrowser | null> {
    const browser = this.browser;
    if (!browser || this.attachedToDaemon) return null;
    const wsEndpoint = this.wsEndpoint;
    let proc: ReturnType<Browser['process']> = null;
    try { proc = browser.process(); } catch { proc = null; }
    if (!wsEndpoint || !parseLoopbackWsUrl(wsEndpoint) || !proc?.pid) return null;
    if (idleTimeoutSec > 0) {
      try {
        await this.installIdleWatchdog(idleTimeoutSec);
      } catch (e) {
        console.error(`[PinePaper] The browser cannot stop itself when idle (${e instanceof Error ? e.message : String(e)}); it is not left running.`);
        return null;
      }
    }
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.frozen = false;
    this.idleSession = null;
    await browser.disconnect().catch(() => {});
    this.browser = null;
    this.page = null;
    this.isConnected = false;
    return leftBrowserHandle(proc, proc.pid, wsEndpoint);
  }

  /**
   * Before letting go of a warm browser this controller attached to: one with no idle watchdog (left running by an
   * earlier version, or its watchdog page was closed) is given one, from its record's idle timeout, so that it does
   * not run on forever.
   */
  private async guardDaemonBeforeLeaving(): Promise<void> {
    const idleSec = this.attachedDaemonIdleSec;
    if (!this.browser || !(idleSec > 0)) return;
    try {
      if ((await this.browser.pages()).some((p) => isDaemonWatchdogUrl(p.url()))) return;
      await this.installIdleWatchdog(idleSec);
      console.error(`[PinePaper] The warm browser had no idle watchdog; it now stops itself after ${idleSec} s with no client attached.`);
    } catch (e) {
      console.error(`[PinePaper] Could not give the warm browser an idle watchdog: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private async tryAttachDaemon(
    puppeteer: { connect: (opts: Record<string, unknown>) => Promise<Browser> },
    useHeadless: boolean,
    agentMode: boolean,
    viewportWidth: number,
    viewportHeight: number,
  ): Promise<boolean> {
    if (this.disableDaemonAttach) return false;
    const explicitWs = env('PINEPAPER_BROWSER_WS')?.trim();
    let wsEndpoint: string | null = null;
    let compatibleUrl: string | null = null;
    let recordIdleSec = 0;

    if (explicitWs) {
      const valid = parseLoopbackWsUrl(explicitWs);
      if (!valid) {
        throw new Error('PINEPAPER_BROWSER_WS must be a loopback DevTools WebSocket URL (ws://127.0.0.1:<port>/devtools/browser/...).');
      }
      wsEndpoint = valid;
    } else {
      const daemon = readBrowserDaemon();
      if (!daemon || daemon.headless !== useHeadless) return false;
      const envStudioDir = env('PINEPAPER_STUDIO_DIR')?.trim();
      if (!this.hasExplicitStudioUrl) {
        const dirMatches = !envStudioDir || (daemon.studioDir !== undefined && resolvePath(envStudioDir) === daemon.studioDir);
        if (!dirMatches) return false;
        compatibleUrl = daemon.studioUrl;
      } else {
        try {
          if (new URL(daemon.studioUrl).origin !== new URL(this.config.studioUrl).origin) return false;
          compatibleUrl = daemon.studioUrl;
        } catch {
          return false;
        }
      }
      wsEndpoint = daemon.wsEndpoint;
      recordIdleSec = daemon.idleTimeoutSec ?? 0;
    }

    let browser: Browser | null = null;
    try {
      browser = await puppeteer.connect({
        browserWSEndpoint: wsEndpoint,
        defaultViewport: null,
        protocolTimeout: Math.max(this.config.timeout, MIN_PROTOCOL_TIMEOUT_MS),
      });
      if (compatibleUrl && !this.hasExplicitStudioUrl) {
        this.config.studioUrl = agentMode ? this.getAgentUrl(compatibleUrl) : compatibleUrl;
      } else if (explicitWs && !this.hasExplicitStudioUrl) {
        const openPages = await browser.pages();
        for (const candidate of openPages) {
          try {
            if (isDaemonWatchdogUrl(candidate.url())) continue;
            const ready = await candidate.evaluate(pinePaperIsReady);
            if (ready) {
              const pageUrl = candidate.url();
              if (/^https?:\/\//i.test(pageUrl)) {
                this.config.studioUrl = agentMode ? this.getAgentUrl(pageUrl) : pageUrl;
                compatibleUrl = pageUrl;
              }
              break;
            }
          } catch { /* inspect next page */ }
        }
      }

      const targetOrigin = (() => {
        try { return new URL(compatibleUrl || this.config.studioUrl).origin; } catch { return null; }
      })();
      const pages = await browser.pages();
      let readyPage: Page | null = null;
      for (const candidate of pages) {
        try {
          const u = candidate.url();
          if (isDaemonWatchdogUrl(u)) continue;
          if (targetOrigin && /^https?:\/\//i.test(u) && new URL(u).origin !== targetOrigin) continue;
          if (await candidate.evaluate(pinePaperIsReady)) {
            readyPage = candidate;
            break;
          }
        } catch { /* ignore stale/unready tab */ }
      }

      let page = readyPage;
      if (!page) {
        if (!compatibleUrl) await this.ensureStudioSource();
        page = pages.find((p) => !isDaemonWatchdogUrl(p.url())) ?? await browser.newPage();
        await page.setViewport({ width: viewportWidth, height: viewportHeight });
        await quietPage(page);
        await page.goto(countedUrl(this.navigationTargetUrl(agentMode)), {
          waitUntil: this.config.waitUntil,
          timeout: this.config.timeout,
        });
        this.page = page;
        await this.waitForPinePaper();
        await this.dropCount();
      } else {
        const vp = page.viewport();
        if (!vp || vp.width !== viewportWidth || vp.height !== viewportHeight) {
          await page.setViewport({ width: viewportWidth, height: viewportHeight });
        }
      }

      this.browser = browser;
      this.page = page;
      this.attachedToDaemon = true;
      this.attachedDaemonIdleSec = recordIdleSec;
      this.isConnected = true;
      this.isAgentMode = agentMode;
      await this.rememberCanvasSize();
      await this.plantSessionToken();
      if (!explicitWs) touchBrowserDaemon();
      console.error(`[PinePaper] Attached to warm browser daemon (${redactUrl(this.config.studioUrl)})`);
      return true;
    } catch (err) {
      if (browser) {
        await browser.disconnect().catch(() => {});
      }
      if (explicitWs) {
        throw err instanceof Error ? err : new Error(String(err));
      }
      console.error('[PinePaper] Warm browser daemon unavailable; launching fresh browser:', err instanceof Error ? err.message : err);
      return false;
    }
  }

  /**
   * The resolved connection settings. Read-only, and a copy: these are what the
   * env vars and the caller's config actually worked out to, which is otherwise
   * only observable by launching a browser.
   */
  get connectionSettings(): Readonly<Required<BrowserControllerConfig>> {
    return { ...this.config };
  }

  /** The Chrome flags this controller would launch with. Exposed for tests. */
  chromeArgs(): string[] {
    return this.launchArgs(this.config.viewportWidth, this.config.viewportHeight);
  }

  /**
   * Launch browser and navigate to PinePaper Studio.
   * When agentMode is enabled (default), this automatically uses connectAgent().
   */
  async connect(): Promise<void> {
    // Prevent concurrent connection attempts (race condition when multiple tools fire at once)
    if (this.connectingPromise) {
      console.error('[PinePaper] Connection already in progress, waiting...');
      return this.connectingPromise;
    }

    console.error(`[PinePaper] connect() called - agentMode=${this.config.agentMode}, headless=${this.config.headless}`);

    // If agent mode is configured, delegate to connectAgent()
    if (this.config.agentMode) {
      console.error('[PinePaper] Delegating to connectAgent()');
      this.connectingPromise = this.connectAgent({ headless: this.config.headless })
        .finally(() => { this.connectingPromise = null; });
      return this.connectingPromise;
    }

    console.error('[PinePaper] Using standard connect (non-agent mode)');

    // Check if already connected and page is still valid
    if (this.isConnected && this.page) {
      try {
        // Verify the page is still responsive
        await this.page.evaluate(() => true);
        console.error('[PinePaper] Already connected');
        return;
      } catch {
        // Page is stale, need to reconnect
        console.error('[PinePaper] Existing connection stale, reconnecting...');
        this.isConnected = false;
      }
    }

    try {
      // Clean up any existing browser instance first to prevent multiple windows
      await this.releaseCurrentBrowser();

      const puppeteer = await loadPuppeteer();
      if (await this.tryAttachDaemon(puppeteer, this.config.headless, false, this.config.viewportWidth, this.config.viewportHeight)) {
        return;
      }

      await this.ensureStudioSource();

      console.error('[PinePaper] Launching browser...');
      this.preLaunchExitListeners = this.keepWarm
        ? new Set(process.listeners('exit') as Array<(...args: unknown[]) => void>)
        : null;
      this.browser = await puppeteer.launch(
        this.launchOptions(
          this.config.headless,
          this.launchArgs(this.config.viewportWidth, this.config.viewportHeight),
        ),
      );

      // Get existing pages first, reuse if available (avoid creating multiple tabs)
      const pages = await this.browser.pages();
      if (pages.length > 0) {
        this.page = pages[0];
        // Close any extra pages that might have been created
        for (let i = 1; i < pages.length; i++) {
          await pages[i].close();
        }
      } else {
        this.page = await this.browser.newPage();
      }

      await this.page.setViewport({
        width: this.config.viewportWidth,
        height: this.config.viewportHeight,
      });

      const navUrl = countedUrl(this.navigationTargetUrl(false));
      console.error(`[PinePaper] Navigating to ${redactUrl(this.config.studioUrl)}...`);
      await quietPage(this.page);
      await this.page.goto(navUrl, {
        waitUntil: this.config.waitUntil,
        timeout: this.config.timeout,
      });

      await this.waitForPinePaper();
      await this.dropCount();

      this.isConnected = true;
      // A page that loads on an old build (a service worker serving the build before a deploy) is reloaded now,
      // while it is empty: otherwise every export from it carries the stale-build warning, and the lane has no
      // start_job to clear it (#40).
      try {
        const fresh = await this.reloadIfStale();
        if (fresh) console.error(`[PinePaper] Studio was on build ${fresh.fromBuild}; reloaded to ${fresh.toBuild}`);
      } catch (e) {
        console.error('[PinePaper] build freshness check skipped:', e instanceof Error ? e.message : e);
      }
      console.error('[PinePaper] Connected to PinePaper Studio');
    } catch (error) {
      await this.disconnect();
      throw new Error(
        `Failed to connect to PinePaper Studio: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // IDLE PAUSE. With a scene loaded and nothing asked of it, the studio's live
  // preview keeps animating and holds CPU. Nobody watches a headless preview. After
  // PINEPAPER_IDLE_PAUSE_SECONDS (default 2 headless, 30 headed; 0 = never) with no tool call in
  // progress, the page is frozen (CDP Page.setWebLifecycleState), which stops
  // its timers and animation frames. The next tool call thaws it first. A
  // thawed page comes back "hidden", with no animation frames, so focus
  // emulation is switched on as it thaws, and the preview runs again. Exports
  // render each frame at its exact time, so a pause changes nothing in a file
  // (frame digests are identical across a freeze).
  // ---------------------------------------------------------------------------
  private activity = 0;
  private frozen = false;
  private freezing: Promise<void> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private idleSession: { page: Page; session: CDPSession } | null = null;

  /** Milliseconds of no activity before the page is frozen; 0 = never. */
  static idlePauseMs(headless = true): number {
    const v = env('PINEPAPER_IDLE_PAUSE_SECONDS');
    if (v === undefined || v.trim() === '') return headless === false ? 30_000 : 2_000;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n * 1000 : 0;
  }

  /** Whether the page is frozen for idleness right now. */
  get isIdlePaused(): boolean {
    return this.frozen;
  }

  /** A tool call starts: stop the idle countdown and thaw the page if it was frozen. */
  async beginActivity(): Promise<void> {
    this.activity++;
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    if (this.freezing) await this.freezing.catch(() => undefined);
    if (this.frozen) await this.thaw();
  }

  /** A tool call ends: when none is left, start the idle countdown. */
  endActivity(): void {
    this.activity = Math.max(0, this.activity - 1);
    if (this.activity === 0) this.scheduleIdlePause();
  }

  /** Start (or restart) the idle countdown, if a page is up and the pause is on. */
  scheduleIdlePause(): void {
    const ms = PinePaperBrowserController.idlePauseMs(this.config.headless);
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    if (!ms || !this.page || !this.isConnected || this.activity > 0) return;
    this.idleTimer = setTimeout(() => { this.idleTimer = null; void this.freezeForIdle(); }, ms);
    (this.idleTimer as { unref?: () => void }).unref?.();
  }

  private async lifecycleSession(): Promise<CDPSession | null> {
    if (!this.page) return null;
    if (!this.idleSession || this.idleSession.page !== this.page) {
      this.idleSession = { page: this.page, session: await this.page.createCDPSession() };
    }
    return this.idleSession.session;
  }

  private async freezeForIdle(): Promise<void> {
    if (this.activity > 0 || this.frozen || !this.page) return;
    this.freezing = (async () => {
      try {
        const s = await this.lifecycleSession();
        if (!s || this.activity > 0) return;
        // Clear focus emulation enabled by a prior thaw(): in headless Chrome,
        // Page.setWebLifecycleState({ state: 'frozen' }) is a silent no-op while
        // document.hasFocus() is pinned true, which broke the 2nd+ idle pause.
        await s.send('Emulation.setFocusEmulationEnabled', { enabled: false });
        await s.send('Page.setWebLifecycleState', { state: 'frozen' });
        this.frozen = true;
      } catch {
        // A browser that cannot freeze keeps running, as before.
      }
    })();
    try { await this.freezing; } finally { this.freezing = null; }
    // A call that began during the freeze waited for it; if it is still running, thaw now.
    if (this.frozen && this.activity > 0) await this.thaw();
  }

  private async thaw(): Promise<void> {
    try {
      const s = await this.lifecycleSession();
      if (s) {
        await s.send('Page.setWebLifecycleState', { state: 'active' });
        await s.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      }
    } catch {
      // The page went away while frozen: the call's own recovery takes over.
    }
    this.frozen = false;
  }

  /**
   * Disconnect and close browser
   */
  /** How long disconnect() waits for browser.close() before stopping the process. */
  static CLOSE_TIMEOUT_MS = 5000;

  private async closeBrowserSafely(browser: Browser): Promise<void> {
    // A BOUNDED CLOSE. After an export, browser.close() may never settle; bound wait and stop the process.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const closed = await Promise.race([
      browser.close().then(() => true, () => true),
      new Promise<boolean>((r) => { timer = setTimeout(() => r(false), PinePaperBrowserController.CLOSE_TIMEOUT_MS); }),
    ]);
    if (timer) clearTimeout(timer);
    if (!closed) {
      let proc: ReturnType<Browser['process']> = null;
      try { proc = browser.process(); } catch { proc = null; }
      const profile = puppeteerTempProfile(proc?.spawnargs);
      try { proc?.kill('SIGKILL'); } catch { /* already gone */ }
      console.error(`[PinePaper] The browser did not close within ${PinePaperBrowserController.CLOSE_TIMEOUT_MS} ms; its process was stopped.`);
      if (profile) await removeStoppedProfile(proc, profile);
    }
  }

  async disconnect(): Promise<void> {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.frozen = false;
    this.idleSession = null;
    if (this.browser) {
      if (this.attachedToDaemon) {
        this.preLaunchExitListeners = null;
        await this.guardDaemonBeforeLeaving();
        await this.browser.disconnect().catch(() => {});
      } else if (this.keepWarm && !this.localStudioClose) {
        // Left running for the next CLI run under its idle watchdog: it stops itself once no run has been attached
        // for PINEPAPER_WARM_IDLE_SECONDS (default 300), when no process of ours is left to stop it.
        const exitListenersBefore = this.preLaunchExitListeners;
        this.preLaunchExitListeners = null;
        const idleTimeoutSec = warmIdleTimeoutSec();
        const left = await this.leaveBrowserRunning(idleTimeoutSec);
        if (!left) {
          if (this.browser) await this.closeBrowserSafely(this.browser);
        } else {
          const envStudioDir = env('PINEPAPER_STUDIO_DIR')?.trim();
          const nowIso = new Date().toISOString();
          try {
            writeBrowserDaemon({
              wsEndpoint: left.wsEndpoint,
              studioUrl: this.config.studioUrl,
              ...(envStudioDir ? { studioDir: resolvePath(envStudioDir) } : {}),
              pid: left.pid,
              startedAt: nowIso,
              lastUsedAt: nowIso,
              ...(idleTimeoutSec > 0 ? { idleTimeoutSec } : {}),
              headless: this.config.headless,
              // The browser is its own daemon: with its profile, a reader can tell when it has closed.
              ...(left.profileDir ? { profileDir: left.profileDir } : {}),
            });
            // Puppeteer (@puppeteer/browsers) registers a process 'exit' listener that
            // SIGKILLs the spawned browser when the launching CLI exits. Detach any exit
            // hook added during launch so `--warm` keeps Chrome alive across CLI calls.
            if (exitListenersBefore) {
              for (const listener of process.listeners('exit') as Array<(...args: unknown[]) => void>) {
                if (!exitListenersBefore.has(listener)) {
                  process.off('exit', listener as NodeJS.ExitListener);
                }
              }
            }
            left.unref();
          } catch {
            // Without its record nothing could reuse it: stop it rather than leave it running.
            await left.stop();
          }
        }
      } else {
        this.preLaunchExitListeners = null;
        await this.closeBrowserSafely(this.browser);
      }
    }
    this.attachedToDaemon = false;
    this.attachedDaemonIdleSec = 0;
    if (this.localStudioClose) {
      await this.localStudioClose().catch(() => {});
      this.localStudioClose = null;
    }
    this.desktopAuth = null;
    this.resolvedSource = null;
    this.browser = null;
    this.page = null;
    this.isConnected = false;
    this.connectingPromise = null;
    // The next page is a new one because this one was closed, not because it reloaded.
    this.tokenPlanted = false;
    console.error('[PinePaper] Disconnected from browser');
  }

  /**
   * True for the "the page handle outlived its frame" family of Puppeteer
   * errors — raised after the tab reloads or its main frame is swapped. The
   * BROWSER is still alive; only our Page/Frame reference is stale.
   */
  private static isStaleFrameError(error: unknown): boolean {
    const msg = error instanceof Error ? error.message : String(error);
    return /detached Frame|Target closed|Session closed|Execution context was destroyed|Requesting main frame too early/i.test(msg);
  }

  /**
   * Re-acquire a live Page handle WITHOUT relaunching the browser.
   *
   * connect() recovers from staleness by closing the browser and starting over,
   * which throws away the canvas. A detached frame usually just means the tab
   * reloaded, so the same browser still has a usable page (and PinePaper may
   * have restored its own scene from IndexedDB). Re-binding to it keeps the
   * session — and any surviving scene — intact.
   *
   * @returns true when a responsive page was re-bound.
   */
  private async reacquirePage(): Promise<boolean> {
    if (!this.browser) return false;
    try {
      const pages = await this.browser.pages();
      // Prefer a page already on the studio origin; fall back to the first one. A warm browser's idle watchdog page is
      // never the studio.
      const usable = pages.filter((p) => {
        try {
          return !isDaemonWatchdogUrl(p.url());
        } catch {
          return false;
        }
      });
      const candidate = usable.find((p) => {
        try {
          return p.url().includes('/editor');
        } catch {
          return false;
        }
      }) || usable[0];
      if (!candidate) return false;

      // Confirm it is actually responsive before adopting it.
      await candidate.evaluate(() => true);
      this.page = candidate;
      this.isConnected = true;
      console.error('[PinePaper] Re-acquired page after stale frame (browser kept alive)');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * The last canvas size seen on a healthy page. A relaunched browser comes
   * up at the studio's default (800x600), so without this a session that
   * died idle would come back at the wrong size, silently.
   */
  private lastCanvasSize: { width: number; height: number } | null = null;

  private async rememberCanvasSize(): Promise<void> {
    if (!this.page) return;
    try {
      const size = await this.page.evaluate(() => {
        const app = (window as any).app || (window as any).PinePaper;
        const s = app && typeof app.getCanvasSize === 'function' ? app.getCanvasSize() : null;
        return s && s.width > 0 && s.height > 0 ? { width: s.width, height: s.height } : null;
      });
      if (size) this.lastCanvasSize = size;
    } catch { /* keep the last known size */ }
  }

  /**
   * Get a working page back after a stale-frame error. First re-bind a live
   * tab (the scene may survive); if none answers, as after days idle when
   * every frame is detached, relaunch ONCE and put the canvas size back.
   * 'relaunched' means the scene is gone. false means even that failed.
   */
  private async recoverSession(): Promise<false | { kind: 'reacquired' } | { kind: 'relaunched'; canvasSizeRestored?: { width: number; height: number } }> {
    if (await this.reacquirePage()) return { kind: 'reacquired' };
    const size = this.lastCanvasSize;
    try {
      await this.disconnect();
      await this.connect();
    } catch (e) {
      console.error('[PinePaper] Relaunch after a lost session failed:', e instanceof Error ? e.message : e);
      mcpLog('error', { event: 'session_lost', message: 'The browser session was lost and could not be relaunched: call pinepaper_browser_disconnect, then pinepaper_browser_connect.' });
      return false;
    }
    if (!this.page || !this.isConnected) return false;
    let restored: { width: number; height: number } | undefined;
    if (size) {
      try {
        const ok = await this.page.evaluate((w: number, h: number) => {
          const app = (window as any).app || (window as any).PinePaper;
          if (!app || typeof app.setCanvasSize !== 'function') return false;
          app.setCanvasSize(w, h);
          return true;
        }, size.width, size.height);
        if (ok) { restored = size; this.lastCanvasSize = size; }
      } catch { /* reported as not restored */ }
    }
    console.error('[PinePaper] Session lost; browser relaunched' + (restored ? ` at ${restored.width}x${restored.height}` : ''));
    mcpLog('warning', { event: 'session_relaunched', message: 'The browser session was lost; the browser was relaunched and the canvas is empty.', ...(restored ? { canvasSizeRestored: restored } : {}) });
    return { kind: 'relaunched', ...(restored ? { canvasSizeRestored: restored } : {}) };
  }

  /** A token planted in the page; if it is gone, the page reloaded. */
  private readonly sessionToken = `pp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  private tokenPlanted = false;

  private async plantSessionToken(): Promise<void> {
    if (!this.page) return;
    try { await this.page.evaluate((t: string) => { (window as any).__ppSessionToken = t; }, this.sessionToken); this.tokenPlanted = true; } catch { /* next call retries */ }
  }

  /** Take the run count off the loaded page's address (run-count.ts), so a reload is not counted again. */
  private async dropCount(): Promise<void> {
    try {
      const now = this.page!.url();
      const clean = uncountedUrl(now);
      if (clean !== now) await this.page!.evaluate((u: string) => { history.replaceState(history.state, '', u); }, clean);
    } catch { /* the address keeps it; nothing else depends on it */ }
  }

  /** The studio URL in agent mode (clean, without embedded tokens). */
  private studioTargetUrl(): string {
    return this.config.studioUrl.includes('agent=') ? this.config.studioUrl : this.getAgentUrl(this.config.studioUrl);
  }

  /** Navigation URL including desktop loopback `/__pp_auth` bootstrap when authenticating to local Desktop. */
  private navigationTargetUrl(agent = true): string {
    const clean = agent ? this.studioTargetUrl() : this.config.studioUrl;
    if (!this.desktopAuth) return clean;
    try {
      const parsed = new URL(clean);
      const nextPath = `${parsed.pathname}${parsed.search}`;
      return `${this.desktopAuth.origin}/__pp_auth?token=${encodeURIComponent(this.desktopAuth.token)}&next=${encodeURIComponent(nextPath)}`;
    } catch {
      return clean;
    }
  }

  /**
   * 'ok': the studio is there and has not reloaded since the last call.
   * 'reloaded': it reloaded (the token is gone), so the canvas is empty.
   * 'restored': there was no studio (about:blank or a foreign page); it was
   * navigated back, so the canvas is empty. Errors fall through as 'ok' so the
   * call itself reports them.
   */
  private async ensureStudioPage(): Promise<'ok' | 'reloaded' | 'restored'> {
    if (!this.page) return 'ok';
    let state: { hasApp: boolean; token: string | null } | null;
    try {
      state = await this.page.evaluate(() => {
        const app = (window as any).app || (window as any).PinePaper;
        return { hasApp: !!(app && typeof app.create === 'function'), token: (window as any).__ppSessionToken || null };
      });
    } catch {
      return 'ok';
    }
    const plant = () => this.plantSessionToken();
    if (!state.hasApp) {
      try {
        await quietPage(this.page);
        await this.page.goto(this.navigationTargetUrl(true), { waitUntil: this.config.waitUntil, timeout: this.config.timeout });
        await this.waitForPinePaper();
        await plant();
        console.error('[PinePaper] No studio in the page (about:blank?); navigated back to it');
        return 'restored';
      } catch {
        return 'ok';
      }
    }
    if (state.token === this.sessionToken) return 'ok';
    const reloaded = this.tokenPlanted;
    await plant();
    return reloaded ? 'reloaded' : 'ok';
  }

  /** Number of registry items currently on the canvas, or null if unknown. */
  private async canvasItemCount(): Promise<number | null> {
    if (!this.page) return null;
    try {
      return await this.page.evaluate(() => {
        const app = (window as any).app || (window as any).PinePaper;
        const all = app?.itemRegistry?.getAll?.();
        return Array.isArray(all) ? all.length : null;
      });
    } catch {
      return null;
    }
  }

  /**
   * Execute JavaScript code in PinePaper Studio
   */
  /**
   * The ungoverned path: the code as a CDP Runtime.evaluate (Puppeteer's string form awaits a promise and keeps the
   * script's trailing value), then the in-page bridgeSafe the governed path uses, so a value holding live Paper items
   * still crosses. A throw comes back as { success: false, error }, as it did from eval.
   */
  private async evaluateRawOnPage(page: Page, code: string): Promise<{ success: boolean; result?: unknown; error?: string; executedVia: 'eval' }> {
    let handle: Awaited<ReturnType<Page['evaluateHandle']>> | null = null;
    try {
      handle = await page.evaluateHandle(code);
      const value = await page.evaluate((v: unknown) => {
        const safe = (window as unknown as { __ppBridgeSafe?: (x: unknown) => unknown }).__ppBridgeSafe;
        return safe ? safe(v) : v;
      }, handle);
      return { success: true, result: value, executedVia: 'eval' };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : 'Execution error', executedVia: 'eval' };
    } finally {
      if (handle) await handle.dispose().catch(() => {});
    }
  }

  /**
   * Run code on a specific live PinePaper Studio page (either the primary page
   * or an isolated parallel export worker page) using the governor when enabled.
   */
  private async evaluateInStudioPage(page: Page, code: string, options: ExecuteCodeOptions = {}): Promise<ExecuteResult> {
    const heavyClass = LAZY_HEAVY_SUBSYSTEMS
      .filter((name) => code.includes(`app.${name}`))
      .map((name) => LAZY_HEAVY_CLASSES[name])
      .find(Boolean);

    const awaitBoot = BOOTSTRAP_SUBSYSTEMS.some((name) => code.includes(`app.${name}`));

    const runOptions = {
      bypass: options.bypassGovernor ?? (!this.config.governor || governorDropsValue(code)),
      timeoutMs: options.governorTimeoutMs,
      heavyClass: heavyClass ?? null,
      awaitBoot,
      stage: options.stage ?? null,
    };
    const __evalStart = Date.now();
    // On a bypass this call does not read the code (evaluateRawOnPage sends it). Passing it anyway sent a 2 MB batch to
    // the page twice.
    const evaluated = await page.evaluate(async (codeToRun: string, opts: { bypass: boolean; timeoutMs?: number; heavyClass: string | null; awaitBoot: boolean; stage: Record<string, string> | null }) => {
      // THE BRIDGE USES STRUCTURED CLONE, AND JSON.stringify DOES NOT PROVE IT.
      //
      // A result crosses CDP by structured clone, which refuses to carry a
      // FUNCTION and throws DataCloneError. JSON.stringify drops functions
      // silently and honours toJSON, so a value can serialise perfectly and
      // still fail to cross — which is why `pinepaper_story from_text` came
      // back with an EMPTY error string while the same call worked in-page.
      // Its result holds live Paper Groups, and a Paper item's graph reaches
      // the editor's event handlers.
      //
      // Fourteen emitters spread raw engine results, so this is fixed once
      // here rather than fourteen times. The probe is the real predicate —
      // attempt the clone, and only walk the value when it refuses.
      //
      // THE DEPTH LIMIT IS FOR LIVE OBJECTS, NOT FOR DATA. A Paper item's graph
      // is effectively unbounded, so a class instance stops at depth 6. A plain
      // object or array is data the caller may send straight back, and cutting
      // it replaced a value with a string in a reply that looked complete: one
      // unclonable value anywhere turned a custom relation's
      // edit.customRelations[].change.args.params.amp, depth 7, into "[deep]",
      // which the tool then refused. Plain data is walked whole; the path set
      // stops a cycle, and PLAIN_LIMIT stops a pathological chain.
      const PLAIN_LIMIT = 64;
      const onPath = new Set<object>();
      const isPlain = (v: object) => {
        if (Array.isArray(v)) return true;
        const proto = Object.getPrototypeOf(v);
        return proto === null || proto === Object.prototype;
      };
      const toBridgeSafe = (value: unknown, depth = 0): unknown => {
        if (value === null || typeof value !== 'object') {
          return typeof value === 'function' ? undefined : value;
        }
        if (onPath.has(value)) return '[circular]';
        // A DRAWN ITEM IS NAMED, NOT UNPACKED: its insides are the whole canvas, a hundred thousand letters and more of
        // them, and nothing in there can be used from outside the page.
        const drawn = value as { isInserted?: unknown; className?: unknown; name?: unknown; content?: unknown; data?: { registryId?: unknown; id?: unknown }; bounds?: { x: number; y: number; width: number; height: number } };
        if (typeof drawn.isInserted === 'function' && typeof drawn.className === 'string') {
          const b = drawn.bounds, id = drawn.data && (drawn.data.registryId || drawn.data.id);
          return {
            className: drawn.className, ...(id ? { itemId: String(id) } : {}), ...(drawn.name ? { name: String(drawn.name) } : {}),
            ...(typeof drawn.content === 'string' ? { content: drawn.content } : {}),
            ...(b && Number.isFinite(b.width) ? { bounds: { x: b.x, y: b.y, width: b.width, height: b.height } } : {}),
          };
        }
        if (depth > (isPlain(value) ? PLAIN_LIMIT : 6)) return '[deep]';
        onPath.add(value);
        try {
          if (Array.isArray(value)) return value.map((v) => toBridgeSafe(v, depth + 1));
          const out: Record<string, unknown> = {};
          for (const key of Object.keys(value as Record<string, unknown>)) {
            let v: unknown;
            try { v = (value as Record<string, unknown>)[key]; } catch { continue; }
            if (typeof v === 'function') continue;
            const safe = toBridgeSafe(v, depth + 1);
            if (safe !== undefined) out[key] = safe;
          }
          return out;
        } finally {
          onPath.delete(value);
        }
      };
      const bridgeSafe = (value: unknown): unknown => {
        try {
          (globalThis as { structuredClone?: (v: unknown) => unknown }).structuredClone?.(value);
          return value;
        } catch {
          return toBridgeSafe(value);
        }
      };

      const app = (window as any).app || (window as any).PinePaper;
      if (opts.stage) {
        const w = window as unknown as { __ppStage?: Record<string, string> };
        w.__ppStage = { ...(w.__ppStage ?? {}), ...opts.stage };
      }

      if (opts.awaitBoot && app && !app._appReady) {
        await new Promise<void>((resolve) => {
          const started = Date.now();
          const tick = () => (app._appReady || Date.now() - started > 5000 ? resolve() : setTimeout(tick, 50));
          tick();
        });
      }

      if (opts.heavyClass && app) {
        try {
          if (typeof app.ensureHeavy === 'function') await app.ensureHeavy(opts.heavyClass);
          else if (typeof app.ensureHeavyModules === 'function') await app.ensureHeavyModules();
        } catch { /* fall through to the guard */ }
      }
      if (!opts.bypass && app && typeof app.runGenerated === 'function') {
        try {
          const run = await app.runGenerated(codeToRun, { source: 'agent', timeoutMs: opts.timeoutMs });
          if (run && run.ok === false) {
            return {
              success: false,
              error: run.error?.message || 'Execution error',
              errorCode: run.error?.code || undefined,
              report: run.report,
              executedVia: 'governed' as const,
            };
          }
          return { success: true, result: bridgeSafe(run?.value), report: run?.report, executedVia: 'governed' as const };
        } catch (e) {
          return { success: false, error: e instanceof Error ? e.message : 'Execution error', executedVia: 'governed' as const };
        }
      }
      (window as unknown as { __ppBridgeSafe?: (v: unknown) => unknown }).__ppBridgeSafe = bridgeSafe;
      return { success: true, __ppRaw: true, executedVia: 'eval' as const };
    }, runOptions.bypass ? '' : code, runOptions);
    let result: ExecuteResult = evaluated as ExecuteResult;
    if ((evaluated as { __ppRaw?: boolean }).__ppRaw) result = await this.evaluateRawOnPage(page, code);
    BROWSER_TIME.executeMs += Date.now() - __evalStart;
    return result;
  }

  async executeCode(code: string, takeScreenshot = true, options: ExecuteCodeOptions = {}): Promise<ExecuteResult> {
    if (!this.page || !this.isConnected) {
      return {
        success: false,
        error: 'Not connected to PinePaper Studio. Call connect() first.',
      };
    }

    // THE PAGE MAY HAVE CHANGED UNDER US WITHOUT A STALE HANDLE (gate A3 / M6b,
    // 1.6.19): an in-page reload keeps the same live page, so nothing threw
    // while the canvas came back empty and ids restarted at item_1; and a page
    // on about:blank has no studio at all, so every tool failed reading
    // 'create'. Checked before each call, and said in the result.
    const pageState = await this.ensureStudioPage();
    if (pageState === 'reloaded' || pageState === 'restored') {
      const inner = await this.executeCode(code, takeScreenshot, options);
      return { ...inner, recovered: true, canvasReset: true };
    }

    try {
      const result = await this.evaluateInStudioPage(this.page, code, options);

      // Take screenshot if requested
      let screenshot: string | undefined;
      if (takeScreenshot && result.success) {
        screenshot = await this.takeScreenshot();
      }
      if (result.success) await this.rememberCanvasSize();

      return {
        ...result,
        screenshot,
      };
    } catch (error) {
      // A stale frame would otherwise hard-fail here forever: isConnected stays
      // true, so every later call hits the same error until the caller manually
      // disconnects — and disconnect+connect relaunches the browser, losing
      // the canvas. Re-bind to the live page and retry ONCE instead.
      const recovery = PinePaperBrowserController.isStaleFrameError(error) ? await this.recoverSession() : false;
      if (recovery) {
        try {
          // Forward `options`: a recovered export that silently reverted to the
          // 10s governor budget would die at the same place the retry exists to
          // get past.
          const retry = await this.executeCode(code, takeScreenshot, options);
          // The page reloaded under us, so the scene may be gone even though
          // execution now succeeds. Say so explicitly — silently continuing
          // against vanished item ids is how this bug wasted a whole rebuild.
          if (recovery.kind === 'relaunched') {
            return {
              ...retry,
              recovered: true,
              relaunched: true,
              canvasReset: true,
              ...(recovery.canvasSizeRestored ? { canvasSizeRestored: recovery.canvasSizeRestored } : {}),
            };
          }
          const items = await this.canvasItemCount();
          return {
            ...retry,
            recovered: true,
            canvasReset: items === 0 ? true : items === null ? undefined : false,
          };
        } catch (retryError) {
          return {
            success: false,
            error: retryError instanceof Error ? retryError.message : 'Unknown execution error',
            recovered: false,
          };
        }
      }
      const message = error instanceof Error ? error.message : 'Unknown execution error';
      return {
        success: false,
        error: PinePaperBrowserController.isStaleFrameError(error)
          ? `${message}. The browser session was lost and could not be recovered automatically: call pinepaper_browser_disconnect, then pinepaper_browser_connect.`
          : message,
      };
    }
  }

  /**
   * How the last screenshot was taken, and why it fell back when it did. The tool reply names it, so a caller can tell
   * a picture of the canvas's own pixels from a picture of the page.
   */
  lastScreenshotInfo: ScreenshotInfo | null = null;

  /**
   * Take a screenshot of the current canvas
   */
  async takeScreenshot(opts: { canvasOnly?: boolean; fullPage?: boolean; fallback?: boolean } = {}): Promise<string | undefined> {
    this.lastScreenshotInfo = null;
    if (!this.page) {
      return undefined;
    }
    const __shotStart = Date.now();
    try {
      const shot = await this._takeScreenshot(opts);
      if (shot && this.lastScreenshotInfo) Object.assign(this.lastScreenshotInfo, await this.page.evaluate(shownSecond).catch(() => ({})));
      return shot;
    } finally { BROWSER_TIME.screenshotMs += Date.now() - __shotStart; }
  }

  private async _takeScreenshot(opts: { canvasOnly?: boolean; fullPage?: boolean; fallback?: boolean } = {}): Promise<string | undefined> {
    if (!this.page) {
      return undefined;
    }

    // Why the canvas read was not used, when it was asked for: kept for the reply, and for the last resort below.
    let fallbackReason: string | undefined;
    try {
      if (opts.fullPage === true) {
        const screenshot = await this.page.screenshot({
          encoding: 'base64',
          type: 'png',
          fullPage: true,
        });
        this.lastScreenshotInfo = { method: 'fullPage' };
        return screenshot as string;
      }

      // WHICH PICTURE canvasOnly GIVES, IN ORDER:
      //   1. the studio's own frame of the design, where the studio offers it;
      //   2. the canvas's own pixels, when they are what the page shows in the canvas's box;
      //   3. the canvas element as the page shows it, with the reason 2 was not used.
      //
      // THE CANVAS'S OWN PIXELS ARE NOT ALWAYS THE PICTURE: the canvas read is the default, with the element screenshot
      // as the fallback. canvas.toDataURL() holds only what that canvas drew. Over a coloured page, a stage drawn beneath
      // it, an overlay, or under a CSS transform it is transparent or wrong where the element screenshot shows the
      // picture. The read is used only when the page shows nothing else in the canvas's box; otherwise the element
      // screenshot is taken, and the reason is kept.
      // `fallback: false` asks for the canvas's own pixels whatever the page shows: the studio's frame is not asked for, and the reply says how the pixels differ from the
      // page, in differsFromPage.
      let controlsShown: string[] | undefined;
      if (opts.canvasOnly === true) {
        const raw = opts.fallback === false;
        // THE STUDIO'S OWN FRAME COMES FIRST. app.captureFrameDataURL draws the design itself, cropped to the
        // artboard, whatever the editor's zoom, pan or panels. Where the studio has no such call (an older build, a
        // page that is not the studio) or it fails, the canvas is read as in 2.
        const frame = raw ? null : await (this.page.evaluate(STUDIO_FRAME_JS) as Promise<string | null>).catch(() => null);
        if (frame) {
          this.lastScreenshotInfo = { method: 'frame' };
          return frame;
        }
        const read = await this.page.evaluate(readCanvasWhenItIsThePicture, { raw }).catch((e: unknown) => ({
          reason: `the canvas read failed (${e instanceof Error ? e.message.split('\n')[0] : String(e)})`,
        } as CanvasReadOutcome));
        const controlsLeftOut = read.controls && read.controls.length ? { controlsLeftOut: read.controls } : {};
        if (read.data) {
          this.lastScreenshotInfo = { method: 'canvas', ...controlsLeftOut, ...(raw && read.reason ? { differsFromPage: read.reason } : {}) };
          return read.data;
        }
        fallbackReason = read.reason || 'the canvas read returned no image';
        controlsShown = read.controls && read.controls.length ? read.controls : undefined;
      }

      // Try to capture just the canvas element, fallback to full page
      const canvasElement = await this.page.$('#pinepaper-canvas, canvas');

      if (canvasElement) {
        const screenshot = await canvasElement.screenshot({
          encoding: 'base64',
          type: 'png',
        });
        this.lastScreenshotInfo = { method: 'element', ...(fallbackReason ? { fallbackReason } : {}), ...(controlsShown ? { controlsInPicture: controlsShown } : {}) };
        return screenshot as string;
      }

      // Fallback to full page
      const screenshot = await this.page.screenshot({
        encoding: 'base64',
        type: 'png',
        fullPage: false,
      });
      this.lastScreenshotInfo = { method: 'viewport', fallbackReason: fallbackReason ? `${fallbackReason}; no canvas element to crop to` : 'no canvas element to crop to' };
      return screenshot as string;
    } catch (e) {
      // THE LAST RESORT IS THE CANVAS'S OWN PIXELS, NOT NOTHING. When the page's screenshot itself cannot be taken, a
      // canvasOnly call still gets what the canvas holds, and the reply says the page may show something else.
      if (opts.canvasOnly === true && this.page) {
        const pixels = await this.page.evaluate(readCanvasPixels).catch(() => null);
        if (pixels) {
          const why = launchFailureReason(e);
          this.lastScreenshotInfo = {
            method: 'canvas',
            differsFromPage: `${fallbackReason ? `${fallbackReason}; ` : ''}the page's own screenshot could not be taken (${why}), so the canvas's own pixels are returned as they are`,
          };
          return pixels;
        }
      }
      return undefined;
    }
  }

  /**
   * Get the current page URL
   */
  async getCurrentUrl(): Promise<string | undefined> {
    return this.page?.url();
  }

  /**
   * Navigate to a different URL
   */
  async navigateTo(url: string): Promise<void> {
    if (!this.page) {
      throw new Error('Not connected to browser');
    }
    await this.page.goto(url, {
      waitUntil: this.config.waitUntil,
      timeout: this.config.timeout,
    });
  }

  /**
   * Reload the page
   */
  async reload(): Promise<void> {
    if (!this.page) {
      throw new Error('Not connected to browser');
    }
    await this.page.reload({
      waitUntil: this.config.waitUntil,
      timeout: this.config.timeout,
    });
  }

  /**
   * Refresh the page and wait for PinePaper to be ready again.
   * This is the most reliable way to get a clean canvas.
   */
  /**
   * Reload the studio. The tool whose job is recovery could not recover: on a
   * detached frame, page.reload() threw the same "detached Frame" error as
   * every other call (M6, after ~2 days idle). A stale page is now recovered
   * first: re-bound and reloaded, or the browser relaunched at the remembered
   * canvas size. The return says which, so the caller knows the scene is gone.
   */
  async refreshPage(): Promise<{ relaunched?: boolean; canvasSizeRestored?: { width: number; height: number } }> {
    if (!this.page) {
      throw new Error('Not connected to browser');
    }

    console.error('[PinePaper] Refreshing page...');
    try {
      // On about:blank (or any page that is not the studio) a reload reloads
      // THAT page, and waiting for the studio then timed out after 30 s
      // (gate A3 / M6b). Navigate to the studio instead.
      const href = (() => { try { return this.page!.url(); } catch { return ''; } })();
      // Unknown (no url) counts as the studio: only a page that is clearly
      // something else is navigated away from.
      const onStudio = !href || (/^https?:/.test(href) && !href.startsWith('about:'));
      if (onStudio) await this.page.reload({ waitUntil: this.config.waitUntil, timeout: this.config.timeout });
      else await this.page.goto(this.studioTargetUrl(), { waitUntil: this.config.waitUntil, timeout: this.config.timeout });
    } catch (error) {
      if (!PinePaperBrowserController.isStaleFrameError(error)) throw error;
      const recovery = await this.recoverSession();
      if (!recovery) {
        throw new Error('The browser session was lost and could not be recovered: call pinepaper_browser_disconnect, then pinepaper_browser_connect.');
      }
      if (recovery.kind === 'relaunched') {
        console.error('[PinePaper] Page refreshed by relaunching the browser');
        return { relaunched: true, ...(recovery.canvasSizeRestored ? { canvasSizeRestored: recovery.canvasSizeRestored } : {}) };
      }
      await this.page!.reload({ waitUntil: this.config.waitUntil, timeout: this.config.timeout });
    }

    // Wait for PinePaper to be ready again
    await this.waitForPinePaper();
    await this.rememberCanvasSize();
    // An intended reload is not a surprise one: re-plant the token so the
    // next call does not report a reload.
    await this.plantSessionToken();

    console.error('[PinePaper] Page refreshed and ready');
    return {};
  }

  /** Set when the last reloadIfStale found the page stale and the studio declined to reload it (see there). */
  reloadDeclined: { buildId: string; liveBuildId: string; reason?: string } | null = null;

  /**
   * Put the studio on the live build when it is on an old one (PinePaperAgent.reloadIfStale checks
   * /build.json, and when stale lets the new service worker activate and reloads the page). Everything on the canvas
   * goes with the old page, so callers use it only where the canvas is empty or about to be emptied: a fresh
   * connect and clear_canvas. Resolves with the two builds when it reloaded, null when there was nothing to do (or
   * the studio cannot say).
   */
  async reloadIfStale(): Promise<{ fromBuild?: string; toBuild?: string } | null> {
    if (!this.page) return null;
    const first = await this.page.evaluate(`(async function () {
  const A = typeof window !== 'undefined' ? window.PinePaperAgent : null;
  if (!A || typeof A.reloadIfStale !== 'function') return null;
  try { return await A.reloadIfStale(); } catch (e) { return null; }
})()`) as { reloading?: boolean; stale?: boolean; fromBuild?: string; toBuild?: string; buildId?: string; liveBuildId?: string; reason?: string } | null;
    // A stale page the studio would not reload: it reloads a tab once per live build, and a cache that still serves
    // the old build brings it back on the old one. Kept so clear_canvas and the export refusal can say a clear will not
    // help, rather than send an agent to clear_canvas in a loop.
    this.reloadDeclined = first && !first.reloading && first.stale === true && first.buildId && first.liveBuildId && first.buildId !== first.liveBuildId
      ? { buildId: first.buildId, liveBuildId: first.liveBuildId, reason: first.reason }
      : null;
    if (!first || !first.reloading) return null;
    // The page reloads ~100 ms after answering; wait for the new one to be the studio again.
    await new Promise((r) => setTimeout(r, 500));
    await this.waitForPinePaper();
    await this.rememberCanvasSize();
    await this.plantSessionToken();
    return { fromBuild: first.fromBuild, toBuild: first.toBuild };
  }

  /**
   * Check if PinePaper API is available
   */
  async checkPinePaperReady(): Promise<boolean> {
    if (!this.page) {
      return false;
    }

    try {
      return await this.page.evaluate(pinePaperIsReady);
    } catch {
      return false;
    }
  }

  // =============================================================================
  // AGENT MODE METHODS
  // =============================================================================

  /**
   * Connect in agent mode with optimized settings for automation.
   * Uses headless mode by default and adds ?agent=1 URL parameter.
   */
  async connectAgent(options: AgentConnectOptions = {}): Promise<void> {
    // Check if already connected and page is still valid
    if (this.isConnected && this.page) {
      try {
        // Verify the page is still responsive
        await this.page.evaluate(() => true);

        // If already connected but not in agent mode, navigate to agent URL
        if (!this.isAgentMode) {
          const agentUrl = this.getAgentUrl(this.config.studioUrl);
          console.error(`[PinePaper] Switching to agent mode: ${agentUrl}`);
          await quietPage(this.page);
          await this.page.goto(agentUrl, {
            waitUntil: this.config.waitUntil,
            timeout: this.config.timeout,
          });
          await this.waitForPinePaper();
          this.isAgentMode = true;
        }
        console.error('[PinePaper] Already connected in agent mode');
        return;
      } catch {
        // Page is stale, need to reconnect
        console.error('[PinePaper] Existing connection stale, reconnecting...');
        this.isConnected = false;
      }
    }

    try {
      // Clean up any existing browser instance first to prevent multiple windows
      await this.releaseCurrentBrowser();

      const puppeteer = await loadPuppeteer();

      // Agent mode defaults to visible browser so user can see PinePaper Studio
      const useHeadless = options.headless ?? this.config.headless;
      const viewportWidth = options.viewportWidth ?? this.config.viewportWidth;
      const viewportHeight = options.viewportHeight ?? this.config.viewportHeight;

      if (await this.tryAttachDaemon(puppeteer, useHeadless, true, viewportWidth, viewportHeight)) {
        return;
      }

      await this.ensureStudioSource();

      console.error(`[PinePaper] Launching browser in agent mode (headless: ${useHeadless})...`);
      this.preLaunchExitListeners = this.keepWarm
        ? new Set(process.listeners('exit') as Array<(...args: unknown[]) => void>)
        : null;
      this.browser = await puppeteer.launch(
        this.launchOptions(
          useHeadless,
          this.launchArgs(viewportWidth, viewportHeight, [
            // NO '--disable-gpu': IT TURNS OFF WEBGL.
            //
            // With it, webgl1 and webgl2 both report false in the page, so
            // world3d, drawShaderArt, drawFormulaArt and every shader aura
            // (liquid_metal, caustics, heatmap, gem_smoke, electric_arc, vortex)
            // would be dead through this controller, some of them still
            // answering success:true while rendering nothing.
            //
            // Without it Chrome uses the real GPU where there is one (on macOS,
            // WebGL2 through Metal ANGLE). --enable-unsafe-swiftshader
            // then covers the case there is NOT: Chrome stopped falling back to
            // software GL silently, so without the flag a headless server or a
            // container gets no WebGL at all rather than a slow one. "Unsafe"
            // here means software rasterisation, not a security relaxation —
            // unlike --ignore-certificate-errors, which stays gated on an
            // explicitly configured proxy.
            //
            // Same shape as mcp-cloud's encoder/gl-probe.mjs, which already
            // ships --use-gl=angle --use-angle=swiftshader
            // --enable-unsafe-swiftshader --enable-webgl for the same reason.
            '--enable-unsafe-swiftshader',
            '--disable-dev-shm-usage',
            '--disable-extensions',
          ]),
        ),
      );

      // Get existing pages first, reuse if available (avoid creating multiple tabs)
      const pages = await this.browser.pages();

      // Use the first page (about:blank) and close ALL others
      if (pages.length > 0) {
        this.page = pages[0];
        // Close ALL extra pages
        for (let i = 1; i < pages.length; i++) {
          try {
            await pages[i].close();
          } catch {
            // Ignore close errors
          }
        }
      } else {
        this.page = await this.browser.newPage();
      }

      await this.page.setViewport({
        width: viewportWidth,
        height: viewportHeight,
      });

      // Ensure URL has agent parameters (double-check)
      const targetUrl = this.studioTargetUrl();
      const navUrl = countedUrl(this.navigationTargetUrl(true));

      console.error(`[PinePaper] Navigating to agent URL: ${redactUrl(targetUrl)}`);

      // Navigate the existing page to PinePaper (converts about:blank to PinePaper)
      await quietPage(this.page);
      await this.page.goto(navUrl, {
        waitUntil: this.config.waitUntil,
        timeout: this.config.timeout,
      });

      // Wait for PinePaper to be ready
      await this.waitForPinePaper();
      await this.dropCount();

      this.isConnected = true;
      this.isAgentMode = true;
      console.error('[PinePaper] Connected to PinePaper Studio in agent mode');
    } catch (error) {
      await this.disconnect();
      throw new Error(
        `Failed to connect in agent mode: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Wait for PinePaper API to be available
   */
  private async waitForPinePaper(): Promise<void> {
    if (!this.page) return;

    console.error('[PinePaper] Waiting for PinePaper Studio to initialize...');
    await this.page.waitForFunction(pinePaperIsReady, { polling: 50, timeout: this.config.timeout });
    // What this server makes is an assistant's work: unsaid, the studio writes "user" on every item.
    await this.page.evaluate(() => {
      const app = (window as unknown as { app?: { setActor?: (actor: string) => unknown } }).app;
      if (app && typeof app.setActor === 'function') app.setActor('agent');
    }).catch(() => undefined);
  }

  /**
   * Execute multiple code blocks as a batch for optimal performance.
   * Combines all code into a single execution context.
   */
  async executeBatch(
    codes: string[],
    options: { takeScreenshot?: boolean; atomic?: boolean } = {}
  ): Promise<BatchExecuteResult> {
    const startTime = Date.now();

    if (!this.page || !this.isConnected) {
      return {
        success: false,
        results: [],
        itemIds: [],
        executionTime: 0,
        error: 'Not connected to PinePaper Studio',
      };
    }

    const atomic = options.atomic ?? true;

    // Wrap all codes in a single IIFE for batch execution
    const batchCode = `
(async function() {
  const _results = [];
  const _itemIds = [];

  try {
${codes.map((code, i) => `
    // === Operation ${i + 1} ===
    try {
      const _result${i} = await (async () => {
        ${code}
      })();
      _results.push({ index: ${i}, success: true, result: _result${i} });
      if (_result${i} && typeof _result${i} === 'object') {
        if (_result${i}.itemId) _itemIds.push(_result${i}.itemId);
        if (_result${i}.registryId) _itemIds.push(_result${i}.registryId);
      }
    } catch (e) {
      _results.push({ index: ${i}, success: false, step: 'operation ${i}', itemId: null, reason: (e && typeof e.message === 'string' && e.message) || 'operation ${i} threw with no message', error: (e && typeof e.message === 'string' && e.message) || 'operation ${i} threw with no message' });
      ${atomic ? 'throw e; // Atomic mode: stop on first error' : '// Continue despite error'}
    }
`).join('\n')}

    // Save history once for all operations
    if (app.historyManager) {
      app.historyManager.saveState();
    }

    return { success: true, itemIds: _itemIds, results: _results };
  } catch (e) {
    return {
      success: false,
      error: (e && typeof e.message === 'string' && e.message) || 'the batch threw with no message',
      itemIds: _itemIds,
      results: _results
    };
  }
})();
    `.trim();

    try {
      // A string is run as a CDP Runtime.evaluate: the script's value, awaited, by value (no eval in this package).
      const result = await this.page.evaluate(batchCode).catch((e: unknown) => ({
        success: false,
        error: e instanceof Error ? e.message : 'Batch execution error',
        results: [],
        itemIds: [],
      })) as { success: boolean; error?: string; results: Array<{ index: number; success: boolean; result?: unknown; itemId?: string; error?: string }>; itemIds: string[] };

      const executionTime = Date.now() - startTime;

      // Take screenshot if requested
      let screenshot: string | undefined;
      if (options.takeScreenshot && result.success) {
        screenshot = await this.takeScreenshot();
      }

      return {
        success: result.success ?? false,
        results: result.results ?? [],
        itemIds: result.itemIds ?? [],
        executionTime,
        error: result.error,
        screenshot,
      };
    } catch (error) {
      return {
        success: false,
        results: [],
        itemIds: [],
        executionTime: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Unknown batch error',
      };
    }
  }

  /**
   * Execute code with a timeout
   */
  async executeWithTimeout(
    code: string,
    timeoutMs: number,
    takeScreenshot = false,
    options: ExecuteCodeOptions = {}
  ): Promise<ExecuteResult> {
    const timeoutPromise = new Promise<ExecuteResult>((_, reject) => {
      setTimeout(() => reject(new Error('Execution timeout')), timeoutMs);
    });

    // The caller's outer deadline is the governor's too unless they said
    // otherwise — a governor that fires first would report the wrong cause.
    const executePromise = this.executeCode(code, takeScreenshot, {
      governorTimeoutMs: timeoutMs,
      ...options,
    });

    try {
      return await Promise.race([executePromise, timeoutPromise]);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Timeout error',
      };
    }
  }

  /**
   * Quick reset: Clear canvas without full page refresh
   */
  async quickReset(options: { preserveBackground?: boolean } = {}): Promise<ExecuteResult> {
    const resetCode = `
(function() {
  // Clear all items
  if (app.clearCanvas) {
    app.clearCanvas();
  } else {
    if (app.textItemGroup) app.textItemGroup.removeChildren();
    if (app.patternGroup) app.patternGroup.removeChildren();
    if (app.itemRegistry) app.itemRegistry.clear();
    if (app.relationRegistry) app.relationRegistry.clear();
  }

  ${!options.preserveBackground ? `
  // Reset background
  if (app.setBackgroundColor) {
    app.setBackgroundColor('#1a1a2e');
  }
  ` : ''}

  // Save state
  if (app.historyManager) {
    app.historyManager.saveState();
  }

  return { success: true, reset: true };
})();
    `.trim();

    return this.executeCode(resetCode, false);
  }

  /**
   * Set canvas size from platform preset
   */
  async setCanvasPreset(preset: string): Promise<ExecuteResult> {
    const code = `
(function() {
  if (app.setCanvasSize) {
    app.setCanvasSize(${jsLiteral(preset)});
    return { success: true, preset: ${jsLiteral(preset)} };
  }
  return { success: false, error: 'setCanvasSize not available' };
})();
    `.trim();

    return this.executeCode(code, false);
  }
}

// =============================================================================
// SINGLETON INSTANCE
// =============================================================================

let globalController: PinePaperBrowserController | null = null;

/**
 * Get or create the global browser controller instance.
 *
 * IMPORTANT: This is a singleton - only ONE browser controller exists.
 * If a controller already exists, the config parameter is ignored.
 * Call resetBrowserController() first if you need to change config.
 *
 * NOTE: MCP server ALWAYS uses agent mode with ?agent=1&mode=agent URL parameters.
 * This uses headless browser by default for optimal performance.
 */
/** The controller if one exists, without creating it (code mode never launches a browser). */
export function peekBrowserController(): PinePaperBrowserController | null {
  return globalController;
}

export function getBrowserController(
  config?: BrowserControllerConfig
): PinePaperBrowserController {
  if (!globalController) {
    // Env resolution lives here, not in the controller: explicit config wins,
    // then the env var, then the default — the shape PINEPAPER_HEADLESS and
    // PINEPAPER_STUDIO_URL already use.
    const envHeadless = env('PINEPAPER_HEADLESS');
    const headless = config?.headless ?? (envHeadless !== undefined ? envHeadless !== 'false' : true);

    const envWaitUntil = env('PINEPAPER_WAIT_UNTIL')?.trim() as PageWaitUntil | undefined;
    if (envWaitUntil && !PAGE_WAIT_UNTIL.includes(envWaitUntil)) {
      // Loudly, because a typo here silently reinstates the hang it was set to
      // avoid — and a 30s connect failure looks nothing like a bad env var.
      console.error(
        `[PinePaper] PINEPAPER_WAIT_UNTIL="${envWaitUntil}" is not one of ${PAGE_WAIT_UNTIL.join(', ')} — ignoring it.`,
      );
    }

    const envStudioUrl = env('PINEPAPER_STUDIO_URL')?.trim();
    const mcpConfig: BrowserControllerConfig = {
      ...config,
      studioUrl: config?.studioUrl ?? (envStudioUrl || undefined),
      headless,
      waitUntil: config?.waitUntil ?? (envWaitUntil && PAGE_WAIT_UNTIL.includes(envWaitUntil) ? envWaitUntil : undefined),
      governor: config?.governor ?? (env('PINEPAPER_GOVERNOR')?.trim().toLowerCase() !== 'off'),
    };
    globalController = new PinePaperBrowserController(mcpConfig);
  } else if (config) {
    // Log that config is being ignored since controller already exists
    console.error('[PinePaper] Browser controller already exists, config parameter ignored. Call resetBrowserController() to create a new controller with different config.');
  }
  return globalController;
}

/**
 * Reset the global controller (for testing or when config needs to change).
 * This will close any existing browser and clear the singleton.
 */
export async function resetBrowserController(): Promise<void> {
  if (globalController) {
    try {
      await globalController.disconnect();
    } catch {
      // Ignore disconnect errors during reset
    }
    globalController = null;
    console.error('[PinePaper] Browser controller reset');
  }
}

/**
 * Synchronous reset for testing (fire and forget)
 */
export function resetBrowserControllerSync(): void {
  if (globalController) {
    globalController.disconnect().catch(() => {});
    globalController = null;
  }
}
