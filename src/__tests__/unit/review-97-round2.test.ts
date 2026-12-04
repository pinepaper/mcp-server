/**
 * Owner's decisions on the review of #97, round 2: a call that created nothing says so; list_local_fonts gives file
 * names, not the person's folder path, and register_font takes what it gives; no other product is named in what the
 * model reads.
 */
import { describe, it, expect, afterEach } from 'bun:test';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall } from '../../tools/handlers.js';

const origVerbose = process.env.PINEPAPER_VERBOSE;
const origFontDir = process.env.PINEPAPER_FONT_DIR;
const dirs: string[] = [];
afterEach(() => {
  if (origVerbose === undefined) delete process.env.PINEPAPER_VERBOSE; else process.env.PINEPAPER_VERBOSE = origVerbose;
  if (origFontDir === undefined) delete process.env.PINEPAPER_FONT_DIR; else process.env.PINEPAPER_FONT_DIR = origFontDir;
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const text = (r: { content: unknown[] }) => (r.content[0] as { text: string }).text;

describe('governor.itemsCreated', () => {
  const run = (created: number) => handleToolCall('pinepaper_create_item', { itemType: 'circle', properties: { radius: 10 } }, {
    executeInBrowser: true,
    executionMode: 'puppeteer',
    browserController: { connected: true, executeCode: async () => ({ success: true, result: { itemId: 'c1' }, report: { warnings: [], engineWarnings: [], items: { created } } }) } as never,
  });
  const governor = async (created: number) => (JSON.parse(text(await run(created))) as { governor?: { itemsCreated?: number } }).governor;

  it('a call that created nothing says itemsCreated: 0, without PINEPAPER_VERBOSE', async () => {
    delete process.env.PINEPAPER_VERBOSE;
    expect(await governor(0)).toEqual({ itemsCreated: 0 });
  });
  it('a routine positive count stays behind PINEPAPER_VERBOSE=1', async () => {
    delete process.env.PINEPAPER_VERBOSE;
    expect(await governor(3)).toBeUndefined();
    process.env.PINEPAPER_VERBOSE = '1';
    expect(await governor(3)).toEqual({ itemsCreated: 3 });
    expect(await governor(0)).toEqual({ itemsCreated: 0 });
  });
});

describe('list_local_fonts gives file names; register_font takes them', () => {
  function fontDir() {
    const root = mkdtempSync(join(tmpdir(), 'pp-fontnames-'));
    dirs.push(root);
    const fonts = join(root, 'My Fonts');
    mkdirSync(fonts);
    // The first bytes of a real TrueType file (sfnt version 0x00010000), enough for the page to be handed it.
    writeFileSync(join(fonts, 'Brand-Bold.ttf'), Buffer.from([0x00, 0x01, 0x00, 0x00, 0x00, 0x0c, 0x00, 0x80]));
    process.env.PINEPAPER_FONT_DIR = fonts;
    return { root, fonts };
  }

  it('the listing names each file and the folder by its own name, and no absolute path', async () => {
    const { root, fonts } = fontDir();
    const raw = text(await handleToolCall('pinepaper_font', { action: 'list_local_fonts' }, { executionMode: 'code' }));
    const body = JSON.parse(raw) as { configured: boolean; fontDir: string; count: number; fonts: Array<Record<string, unknown>> };
    expect(body.configured).toBe(true);
    expect(body.fontDir).toBe('My Fonts');
    expect(body.count).toBe(1);
    expect(body.fonts[0]).toEqual({ family: 'Brand Bold', filename: 'Brand-Bold.ttf', filePath: 'Brand-Bold.ttf', format: 'ttf', bytes: 8 });
    expect(raw).not.toContain(root);
    expect(raw).not.toContain(fonts);
  });

  it('register_font { filePath } accepts what the listing gave, and sends that file\'s bytes', async () => {
    const { fonts } = fontDir();
    const listed = JSON.parse(text(await handleToolCall('pinepaper_font', { action: 'list_local_fonts' }, { executionMode: 'code' }))) as { fonts: Array<{ filePath: string; family: string }> };
    const f = listed.fonts[0];
    const code = text(await handleToolCall('pinepaper_font', { action: 'register_font', family: f.family, filePath: f.filePath }, { executionMode: 'code' }));
    const want = readFileSync(join(fonts, 'Brand-Bold.ttf')).toString('base64');
    expect(code).toContain(`data:font/ttf;base64,${want}`);
    expect(code).toContain('app.registerFont("Brand Bold"');
  });
});

describe('no other product is named in what the model reads', () => {
  it('the relations guide (the pinepaper://docs/relations resource) says what camera_follows does', async () => {
    const { RESOURCE_CONTENTS } = await import('../../index.js');
    const guide = RESOURCE_CONTENTS['pinepaper://docs/relations'];
    const at = guide.indexOf('### camera_follows');
    expect(at).toBeGreaterThan(-1);
    const section = guide.slice(at, guide.indexOf('\n- ', at));
    expect(section).toContain('Camera pans to follow a target item, keeping it in frame as it moves.');
    expect(guide).not.toMatch(/Manim|MovingCameraScene/);
  });
});
