import { describe, it, expect, afterEach } from 'bun:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  EquationInputSchema,
  AgentExportInputSchema,
  ExportSvgInputSchema,
  StarPropertiesSchema,
  CreateItemInputSchema,
  SetCanvasSizeInputSchema,
  AgentBatchExecuteInputSchema,
} from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';
import { ACCEPTED_CREATE_PARAMS } from '../../tools/shape-params.js';
import { PinePaperBrowserController } from '../../browser/puppeteer-controller.js';

const origVerbose = process.env.PINEPAPER_VERBOSE;
const origFontDir = process.env.PINEPAPER_FONT_DIR;
const tmpDirs: string[] = [];

afterEach(() => {
  if (origVerbose === undefined) delete process.env.PINEPAPER_VERBOSE;
  else process.env.PINEPAPER_VERBOSE = origVerbose;
  if (origFontDir === undefined) delete process.env.PINEPAPER_FONT_DIR;
  else process.env.PINEPAPER_FONT_DIR = origFontDir;
  while (tmpDirs.length) rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});

describe('equation, export, font, telemetry, screenshot and shape options', () => {
  it('validates and generates code for pinepaper_equation actions and create_item equation', () => {
    expect(EquationInputSchema.safeParse({ action: 'create' }).success).toBe(false);
    expect(EquationInputSchema.safeParse({ action: 'morph', sourceId: 'a' }).success).toBe(false);
    expect(EquationInputSchema.safeParse({ action: 'always_redraw', id: 'g1', preset: 'tangentLine' }).success).toBe(true);

    const createCode = codeGenerator.generateEquation({
      action: 'create',
      latex: '\\int_a^b f(x)\\,dx',
      position: { x: 400, y: 200 },
      fontSize: 48,
      displayMode: true,
    });
    expect(createCode).toContain('await app.createEquation');

    const morphCode = codeGenerator.generateEquation({
      action: 'morph',
      sourceId: 'eq1',
      targetId: 'eq2',
      duration: 1.5,
      keyMap: { x: 'x' },
    });
    expect(morphCode).toContain('await app.morphEquation');

    const trackerCode = codeGenerator.generateEquation({
      action: 'create_tracker',
      name: 'x0',
      initialValue: 1,
    });
    expect(trackerCode).toContain('await app.createValueTracker');

    const animCode = codeGenerator.generateEquation({
      action: 'animate_tracker',
      name: 'x0',
      keyframes: [{ time: 0, value: 0 }, { time: 2, value: 3 }],
    });
    expect(animCode).toContain('await app.animateValueTracker');

    const getCode = codeGenerator.generateEquation({ action: 'get_tracker', name: 'x0', time: 1 });
    expect(getCode).toContain('app.getValueTrackerValue');

    const redrawCode = codeGenerator.generateEquation({
      action: 'always_redraw',
      id: 'tan1',
      preset: 'tangentLine',
      fn: 'x*x',
      trackers: ['x0'],
    });
    expect(redrawCode).toContain('await app.alwaysRedraw');
    expect(redrawCode).toContain('"preset":"tangent_line"');

    const itemEq = codeGenerator.generateCreateItem(CreateItemInputSchema.parse({
      itemType: 'equation',
      position: { x: 300, y: 200 },
      properties: { latex: 'E = mc^2', fontSize: 42 },
    }));
    expect(itemEq).toContain('await app.createEquation("E = mc^2"');
  });

  it('forwards document-grade PDF options on AgentExportInputSchema and codeGenerator', () => {
    const parsed = AgentExportInputSchema.parse({
      format: 'pdf',
      pdf: {
        perScene: true,
        vectorText: true,
        embedFonts: true,
        hyperlinks: true,
        tagged: true,
        pdfA: true,
        metadata: { title: 'Deck', author: 'PinePaper', lang: 'en-US' },
        links: [{ url: 'https://pinepaper.studio', x: 10, y: 20, width: 120, height: 30 }],
      },
    });
    expect(parsed.pdf?.pdfA).toBe(true);
    const code = codeGenerator.generateAgentExport(parsed);
    expect(code).toContain('perScene: true');
    expect(code).toContain('vectorText: true');
    expect(code).toContain('embedFonts: true');
    expect(code).toContain('hyperlinks: true');
    expect(code).toContain('tagged: true');
    expect(code).toContain('pdfA: true');
    expect(code).toContain('"title":"Deck"');
  });

  it('supports SMIL/CSS/static, textToPath, and SVG parity auditing', () => {
    const defaultCode = codeGenerator.generateExportSVG(ExportSvgInputSchema.parse({}));
    expect(defaultCode).toContain('app.exportAnimatedSVG()');

    const docCode = codeGenerator.generateExportSVG(ExportSvgInputSchema.parse({
      mode: 'css',
      textToPath: true,
      includeParityReport: true,
      auditOnly: true,
    }));
    expect(docCode).toContain('exportSVGDocument');
    expect(docCode).toContain('"textToPath":true');
    expect(docCode).toContain('"auditOnly":true');

    const agentSvg = codeGenerator.generateAgentExport({
      format: 'svg',
      svg: { mode: 'smil', textToPath: true, includeParityReport: true },
    });
    expect(agentSvg).toContain('exportSVGDocument');
  });

  it('supports PINEPAPER_FONT_DIR listing, register_font, load_google_font, and measure_text', async () => {
    delete process.env.PINEPAPER_FONT_DIR;
    const unconfigured = await handleToolCall('pinepaper_font', { action: 'list_local_fonts' }, { executionMode: 'code' });
    const unconfJson = JSON.parse((unconfigured.content[0] as { text: string }).text) as { configured: boolean };
    expect(unconfJson.configured).toBe(false);

    const fontDir = mkdtempSync(join(tmpdir(), 'pp-fonts-'));
    tmpDirs.push(fontDir);
    const fontPath = join(fontDir, 'Custom-Regular.ttf');
    writeFileSync(fontPath, Buffer.from([0x00, 0x01, 0x00, 0x00, 0x41, 0x42]));
    process.env.PINEPAPER_FONT_DIR = fontDir;

    const listed = await handleToolCall('pinepaper_font', { action: 'list_local_fonts' }, { executionMode: 'code' });
    const listedJson = JSON.parse((listed.content[0] as { text: string }).text) as { configured: boolean; count: number; fonts: Array<{ family: string; filename: string }> };
    expect(listedJson.configured).toBe(true);
    expect(listedJson.count).toBe(1);
    expect(listedJson.fonts[0]!.filename).toBe('Custom-Regular.ttf');

    const reg = await handleToolCall(
      'pinepaper_font',
      { action: 'register_font', family: 'Custom Regular', filePath: 'Custom-Regular.ttf' },
      { executionMode: 'code' },
    );
    expect((reg.content[0] as { text: string }).text).toContain('app.registerFont');
    expect((reg.content[0] as { text: string }).text).toContain('data:font/ttf;base64,');

    const gfont = await handleToolCall(
      'pinepaper_font',
      { action: 'load_google_font', family: 'Space Grotesk', weights: [400, 700] },
      { executionMode: 'code' },
    );
    expect((gfont.content[0] as { text: string }).text).toContain('app.loadGoogleFont("Space Grotesk", [400,700])');

    const measured = await handleToolCall(
      'pinepaper_font',
      { action: 'measure_text', content: 'Hello World', fontFamily: 'Inter', fontSize: 32, maxWidth: 400 },
      { executionMode: 'code' },
    );
    expect((measured.content[0] as { text: string }).text).toContain('app.measureText');
  });

  it('gates routine governor telemetry behind PINEPAPER_VERBOSE=1 while keeping warnings', async () => {
    const mockController = (warnings: string[] = []) => ({
      connected: true,
      executeCode: async () => ({
        success: true,
        result: { itemId: 'c1' },
        report: { warnings, engineWarnings: [], items: { created: 3 } },
      }),
    });

    delete process.env.PINEPAPER_VERBOSE;
    const quiet = await handleToolCall(
      'pinepaper_get_items',
      {},
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController() as never },
    );
    const quietBody = JSON.parse((quiet.content[0] as { text: string }).text) as { governor?: { itemsCreated?: number } };
    expect(quietBody.governor).toBeUndefined();

    process.env.PINEPAPER_VERBOSE = '1';
    const verbose = await handleToolCall(
      'pinepaper_get_items',
      {},
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController() as never },
    );
    const verboseBody = JSON.parse((verbose.content[0] as { text: string }).text) as { governor?: { itemsCreated?: number } };
    expect(verboseBody.governor?.itemsCreated).toBe(3);

    delete process.env.PINEPAPER_VERBOSE;
    const withWarn = await handleToolCall(
      'pinepaper_get_items',
      {},
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController(['high count']) as never },
    );
    const warnBody = JSON.parse((withWarn.content[0] as { text: string }).text) as { governor?: { warnings?: string[] } };
    expect(warnBody.governor?.warnings).toEqual(['high count']);
  });

  it('forwards canvasOnly (default true) and fullPage options on pinepaper_browser_screenshot', async () => {
    const calls: Array<{ canvasOnly?: boolean; fullPage?: boolean }> = [];
    const ctl = {
      connected: true,
      takeScreenshot: async (opts: { canvasOnly?: boolean; fullPage?: boolean } = {}) => {
        calls.push(opts);
        return 'AAAA';
      },
    };
    await handleToolCall('pinepaper_browser_screenshot', {}, { executeInBrowser: true, executionMode: 'puppeteer', browserController: ctl as never });
    await handleToolCall('pinepaper_browser_screenshot', { canvasOnly: false }, { executeInBrowser: true, executionMode: 'puppeteer', browserController: ctl as never });
    await handleToolCall('pinepaper_browser_screenshot', { fullPage: true }, { executeInBrowser: true, executionMode: 'puppeteer', browserController: ctl as never });

    expect(calls[0]).toEqual({ canvasOnly: true, fullPage: false });
    expect(calls[1]).toEqual({ canvasOnly: false, fullPage: false });
    expect(calls[2]).toEqual({ canvasOnly: false, fullPage: true });
  });

  it('syncs starPoints and innerRadius in StarPropertiesSchema, shape-params, and create_item', () => {
    expect(ACCEPTED_CREATE_PARAMS).toContain('starPoints');
    expect(ACCEPTED_CREATE_PARAMS).toContain('innerRadius');
    const starParsed = StarPropertiesSchema.parse({ radius1: 60, radius2: 24, starPoints: 7, innerRadius: 24 });
    expect(starParsed.starPoints).toBe(7);
    const code = codeGenerator.generateCreateItem(CreateItemInputSchema.parse({
      itemType: 'star',
      properties: { radius1: 60, innerRadius: 20, starPoints: 8 },
    }));
    expect(code).toContain('"points": 8');
    expect(code).toContain('"innerRadius": 20');
  });

  it('set_canvas_size treats preset "custom" with width/height as { width, height } and rejects missing dims', () => {
    expect(SetCanvasSizeInputSchema.safeParse({ preset: 'custom' }).success).toBe(false);
    const parsed = SetCanvasSizeInputSchema.parse({ width: 960, height: 540, preset: 'custom' });
    const code = codeGenerator.generateSetCanvasSize(parsed);
    expect(code).toContain('app.setCanvasSize({ width: 960, height: 540 })');
    expect(code).not.toContain('app.setCanvasSize("custom")');

    const batchParsed = AgentBatchExecuteInputSchema.parse({
      operations: [{ type: 'set_canvas_size', width: 960, height: 540, preset: 'custom' }],
    });
    const batchCode = codeGenerator.generateAgentBatchExecute(batchParsed);
    expect(batchCode).toContain('app.setCanvasSize({ width: 960, height: 540 })');
  });

  it('takeScreenshot({ canvasOnly: true }) tight-crops via captureFrameDataURL (capped at 1280px) and falls back cleanly', async () => {
    const ctl = new PinePaperBrowserController();
    const calls: Array<Record<string, unknown>> = [];
    (ctl as unknown as { page: unknown }).page = {
      evaluate: async (fn: string | (() => string | null)) => {
        const origWin = (globalThis as { window?: unknown }).window;
        const origDoc = (globalThis as { document?: unknown }).document;
        try {
          (globalThis as { window: unknown }).window = {
            app: {
              canvasSize: { width: 3840, unbounded: false },
              captureFrameDataURL: (opts: Record<string, unknown>) => {
                calls.push(opts);
                return 'data:image/png;base64,TIGHTCROP';
              },
            },
          };
          (globalThis as { document: unknown }).document = { querySelector: () => null };
          return typeof fn === 'string' ? await new Function(`return ${fn}`)() : fn();
        } finally {
          if (origWin === undefined) delete (globalThis as { window?: unknown }).window;
          else (globalThis as { window: unknown }).window = origWin;
          if (origDoc === undefined) delete (globalThis as { document?: unknown }).document;
          else (globalThis as { document: unknown }).document = origDoc;
        }
      },
    };
    const shot = await ctl.takeScreenshot({ canvasOnly: true });
    expect(shot).toBe('TIGHTCROP');
    expect(calls[0]).toEqual({ format: 'png', width: 1280 });

    // Fallback to raw canvas.toDataURL when captureFrameDataURL is unavailable
    (ctl as unknown as { page: unknown }).page = {
      evaluate: async (fn: string | (() => string | null)) => {
        const origWin = (globalThis as { window?: unknown }).window;
        const origDoc = (globalThis as { document?: unknown }).document;
        try {
          (globalThis as { window: unknown }).window = {};
          (globalThis as { document: unknown }).document = {
            querySelector: () => ({ toDataURL: () => 'data:image/png;base64,FALLBACKCANVAS' }),
          };
          return typeof fn === 'string' ? await new Function(`return ${fn}`)() : fn();
        } finally {
          if (origWin === undefined) delete (globalThis as { window?: unknown }).window;
          else (globalThis as { window: unknown }).window = origWin;
          if (origDoc === undefined) delete (globalThis as { document?: unknown }).document;
          else (globalThis as { document: unknown }).document = origDoc;
        }
      },
    };
    const fallbackShot = await ctl.takeScreenshot({ canvasOnly: true });
    expect(fallbackShot).toBe('FALLBACKCANVAS');
  });
});
