/**
 * A SCREENSHOT IS THE PICTURE THE PERSON SEES (review of #97, finding 3; the owner took the recommendation on 2026-12-04).
 *
 * pinepaper_browser_screenshot reads the canvas's own pixels by default (canvas.toDataURL). That holds only what the
 * canvas drew: over a coloured page, a stage drawn beneath it, or under a CSS transform it returned transparent or
 * wrong pixels where the element screenshot returned the picture (measured: element 0,0,255,255, canvas read 0,0,0,0).
 * The default still tries the canvas read first and, when the page shows something the canvas's pixels do not hold,
 * takes the element screenshot instead and says why.
 *
 * Where the studio offers its own frame of the design (app.captureFrameDataURL), that frame comes before both: it is
 * the artboard cropped to its edges whatever the editor's zoom or pan. The canvas read is what an older studio gets.
 *
 * Run in a real headless browser: the decision is made from computed styles, hit tests and pixels, which only a real
 * page has. Skipped (and said) only where no Chrome-family browser is installed, as the ffmpeg tests do without ffmpeg.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'bun:test';
import type { Browser, Page } from 'puppeteer-core';
import { PinePaperBrowserController, detectInstalledBrowsers } from '../../browser/puppeteer-controller.js';
import { handleToolCall } from '../../tools/handlers.js';

const exe = process.env.PINEPAPER_CHROME_PATH || detectInstalledBrowsers()[0]?.path;
if (!exe) console.warn('[screenshot-canvas-fallback] no Chrome-family browser installed: these browser tests are skipped');

let browser: Browser;
let page: Page;
let controller: PinePaperBrowserController;

/** The pixel at (x, y) of a base64 PNG, decoded by the page itself. */
async function pixel(b64: string, x: number, y: number): Promise<number[]> {
  return page.evaluate(async (data: string, px: number, py: number) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const ctx = cv.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(px, py, 1, 1).data);
  }, b64, x, y);
}

/** The page: one canvas `#pinepaper-canvas` (400 x 300), drawn by `draw` in the page, inside `wrapperStyle`. */
async function scene(opts: { pageStyle?: string; canvasStyle?: string; draw: string; extra?: string }): Promise<void> {
  await page.setContent(`<!doctype html><html><body style="margin:0;${opts.pageStyle ?? ''}">
<div id="wrap" style="position:relative;width:400px;height:300px;${opts.pageStyle ? '' : ''}">
<canvas id="pinepaper-canvas" width="400" height="300" style="position:absolute;left:0;top:0;z-index:2;${opts.canvasStyle ?? ''}"></canvas>
${opts.extra ?? ''}
</div>
<script>(function(){ var c = document.getElementById('pinepaper-canvas'); var g = c.getContext('2d'); ${opts.draw} })();</script>
</body></html>`);
}

const shoot = async (args: Record<string, unknown> = {}) => {
  const r = await handleToolCall('pinepaper_browser_screenshot', args, { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller as never });
  const image = r.content.find((c) => c.type === 'image') as { data: string } | undefined;
  const note = r.content.find((c) => c.type === 'text') as { text: string } | undefined;
  return { image: image?.data ?? '', info: note ? (JSON.parse(note.text) as { screenshot: { method: string; fallbackReason?: string; differsFromPage?: string } }).screenshot : null };
};

describe.skipIf(!exe)('pinepaper_browser_screenshot shows what the page shows', () => {
  beforeAll(async () => {
    const puppeteer = (await import('puppeteer-core')).default;
    browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
    page = await browser.newPage();
    await page.setViewport({ width: 800, height: 600, deviceScaleFactor: 1 });
    controller = new PinePaperBrowserController({ headless: true });
    const c = controller as unknown as { page: Page; isConnected: boolean };
    c.page = page;
    c.isConnected = true;
  });
  afterAll(async () => {
    await browser?.close();
  });
  // page.setContent keeps the window, so a studio one test installs would still answer in the next.
  beforeEach(async () => {
    await page.evaluate(() => {
      const w = window as unknown as { app?: unknown; __frameCalls?: unknown[] };
      delete w.app;
      delete w.__frameCalls;
    });
  });

  /**
   * A studio on the page: `app.captureFrameDataURL` records what it is asked and answers what `body` returns (in-page
   * JavaScript; it may throw). `canvasSize` is the artboard the studio reports.
   */
  const studio = (body: string, canvasSize: Record<string, unknown> = { width: 3840, height: 2160 }) => page.evaluate((src: string, size: Record<string, unknown>) => {
    const w = window as unknown as { app?: unknown; __frameCalls?: unknown[] };
    const calls: unknown[] = [];
    w.__frameCalls = calls;
    const answer = new Function(src) as () => string;
    w.app = { canvasSize: size, captureFrameDataURL: (o: unknown) => { calls.push(o); return answer(); } };
  }, body, canvasSize);
  const frameCalls = () => page.evaluate(() => (window as unknown as { __frameCalls?: unknown[] }).__frameCalls ?? []);
  /** In-page JavaScript that returns a PNG data URL of a `w` x `h` frame filled with `color`. */
  const frameOf = (w: number, h: number, color: string) =>
    `var c = document.createElement('canvas'); c.width = ${w}; c.height = ${h}; var g = c.getContext('2d'); g.fillStyle = '${color}'; g.fillRect(0, 0, ${w}, ${h}); return c.toDataURL('image/png');`;

  it('an opaque canvas on a plain page: its own pixels are used, and the reply says so', async () => {
    await scene({ draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);" });
    const { image, info } = await shoot();
    expect(info).toEqual({ method: 'canvas' });
    expect(await pixel(image, 10, 10)).toEqual([255, 0, 0, 255]);
  });

  it('a transparent canvas over a blue page: the element screenshot is used, and the pixel is the blue the person sees', async () => {
    await scene({ pageStyle: 'background:#0000ff', draw: "g.fillStyle = '#ff0000'; g.fillRect(200, 150, 50, 50);" });
    const { image, info } = await shoot();
    expect(info?.method).toBe('element');
    expect(info?.fallbackReason).toContain('transparent pixels');
    expect(await pixel(image, 10, 10)).toEqual([0, 0, 255, 255]);
    expect(await pixel(image, 210, 160)).toEqual([255, 0, 0, 255]);
  });

  it('a second canvas drawn beneath (a stage that takes no pointer events): the element screenshot is used', async () => {
    await scene({
      draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);",
      extra: `<canvas id="stage" width="400" height="300" style="position:absolute;left:0;top:0;z-index:1;pointer-events:none"></canvas>
<script>(function(){ var s = document.getElementById('stage').getContext('2d'); s.fillStyle = '#00ff00'; s.fillRect(0, 0, 400, 300); })();</script>`,
    });
    const { info } = await shoot();
    expect(info?.method).toBe('element');
    expect(info?.fallbackReason).toContain('canvas#stage');
  });

  it('the stage beneath shows through a transparent canvas: the reply holds the stage, which the canvas read did not', async () => {
    await scene({
      draw: "g.fillStyle = '#ff0000'; g.fillRect(200, 150, 50, 50);",
      extra: `<canvas id="stage" width="400" height="300" style="position:absolute;left:0;top:0;z-index:1;pointer-events:none"></canvas>
<script>(function(){ var s = document.getElementById('stage').getContext('2d'); s.fillStyle = '#00ff00'; s.fillRect(0, 0, 400, 300); })();</script>`,
    });
    const { image, info } = await shoot();
    expect(info?.method).toBe('element');
    expect(await pixel(image, 10, 10)).toEqual([0, 255, 0, 255]);
  });

  it('a rotated canvas: the element screenshot is used, and the reason names the transform', async () => {
    await scene({ canvasStyle: 'transform:rotate(10deg)', draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);" });
    const { info } = await shoot();
    expect(info?.method).toBe('element');
    expect(info?.fallbackReason).toContain('transform');
  });

  it('a filter or opacity on an ancestor: the element screenshot is used', async () => {
    await scene({ draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);" });
    await page.evaluate(() => { (document.getElementById('wrap') as HTMLElement).style.filter = 'grayscale(1)'; });
    expect((await shoot()).info?.fallbackReason).toContain('filter on div#wrap');
    await page.evaluate(() => { const w = document.getElementById('wrap') as HTMLElement; w.style.filter = ''; w.style.opacity = '0.5'; });
    expect((await shoot()).info?.fallbackReason).toContain('opacity');
  });

  it('an overlay above the canvas: the element screenshot is used', async () => {
    await scene({
      draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);",
      extra: '<div id="badge" style="position:absolute;left:20px;top:20px;width:60px;height:30px;background:#000;z-index:3"></div>',
    });
    const { info } = await shoot();
    expect(info?.method).toBe('element');
    expect(info?.fallbackReason).toContain('div#badge');
  });

  it('an explicit canvasOnly: true gets the same fallback; canvasOnly: false and fullPage are as before', async () => {
    await scene({ pageStyle: 'background:#0000ff', draw: "g.fillStyle = '#ff0000'; g.fillRect(200, 150, 50, 50);" });
    expect((await shoot({ canvasOnly: true })).info?.method).toBe('element');
    expect((await shoot({ canvasOnly: false })).info).toEqual({ method: 'element' });
    const full = await shoot({ fullPage: true });
    expect(full.info).toEqual({ method: 'fullPage' });
    expect(await pixel(full.image, 600, 500)).toEqual([0, 0, 255, 255]);
  });

  it('a studio that offers its own frame: the frame is the picture, asked for at most 1280 px wide, and the reply says frame', async () => {
    // A transparent canvas over a blue page: without the studio's frame this is the element screenshot (above).
    await scene({ pageStyle: 'background:#0000ff', draw: "g.fillStyle = '#ff0000'; g.fillRect(200, 150, 50, 50);" });
    await studio(frameOf(1280, 720, '#00ff00'));
    const { image, info } = await shoot();
    expect(info).toEqual({ method: 'frame' });
    expect(await pixel(image, 10, 10)).toEqual([0, 255, 0, 255]);
    expect(await pixel(image, 1270, 710)).toEqual([0, 255, 0, 255]);
    expect(await frameCalls()).toEqual([{ format: 'png', width: 1280 }]);
  });

  it("the frame is asked for at the artboard's own width when that is under 1280, and with no width on an unbounded canvas", async () => {
    await scene({ draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);" });
    await studio(frameOf(800, 600, '#00ff00'), { width: 800, height: 600 });
    expect((await shoot()).info).toEqual({ method: 'frame' });
    expect(await frameCalls()).toEqual([{ format: 'png', width: 800 }]);
    await studio(frameOf(640, 360, '#00ff00'), { width: 1920, height: 1080, unbounded: true });
    expect((await shoot()).info).toEqual({ method: 'frame' });
    expect(await frameCalls()).toEqual([{ format: 'png' }]);
  });

  it('a studio whose frame call throws, or answers something that is not a PNG: the canvas is read as on an older studio', async () => {
    await scene({ draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);" });
    for (const body of ["throw new Error('busy');", "return 'data:image/jpeg;base64,AAAA';", "return 'data:image/png;base64,';", 'return null;']) {
      await studio(body);
      const { image, info } = await shoot();
      expect(info).toEqual({ method: 'canvas' });
      expect(await pixel(image, 10, 10)).toEqual([255, 0, 0, 255]);
      expect((await frameCalls()).length).toBe(1);
    }
    // And the canvas read keeps its own fallback there.
    await scene({ pageStyle: 'background:#0000ff', draw: "g.fillStyle = '#ff0000'; g.fillRect(200, 150, 50, 50);" });
    await studio("throw new Error('busy');");
    const fell = await shoot();
    expect(fell.info?.method).toBe('element');
    expect(fell.info?.fallbackReason).toContain('transparent pixels');
    expect(await pixel(fell.image, 10, 10)).toEqual([0, 0, 255, 255]);
  });

  it('canvasOnly: false and fullPage never ask the studio for its frame', async () => {
    await scene({ draw: "g.fillStyle = '#ff0000'; g.fillRect(0, 0, 400, 300);" });
    await studio(frameOf(1280, 720, '#00ff00'));
    expect((await shoot({ canvasOnly: false })).info).toEqual({ method: 'element' });
    expect((await shoot({ fullPage: true })).info).toEqual({ method: 'fullPage' });
    expect(await frameCalls()).toEqual([]);
  });

  it("when the page's own screenshot cannot be taken, the canvas's own pixels come back and the reply says they may differ", async () => {
    // A canvas the page does not show (display: none) cannot be captured as an element; its pixels can still be read.
    await scene({ pageStyle: 'background:#0000ff', canvasStyle: 'display:none', draw: "g.fillStyle = '#ff0000'; g.fillRect(200, 150, 50, 50);" });
    const { image, info } = await shoot();
    expect(info?.method).toBe('canvas');
    expect(info?.differsFromPage).toContain("the page's own screenshot could not be taken");
    expect(await pixel(image, 210, 160)).toEqual([255, 0, 0, 255]);
    expect(await pixel(image, 10, 10)).toEqual([0, 0, 0, 0]);
    // With canvasOnly: false nothing is read from the canvas: the call fails as it did.
    expect((await shoot({ canvasOnly: false })).image).toBe('');
  });
});
