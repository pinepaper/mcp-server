import { describe, it, expect, afterEach } from 'bun:test';
import { mkdtempSync, writeFileSync, symlinkSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall } from '../../tools/handlers.js';
import { codeGenerator } from '../../types/code-generator.js';
import { AgentExportInputSchema } from '../../types/schemas.js';
import { jsLiteral } from '../../utils/js-literal.js';
import { inPage } from '../helpers/in-page.js';

const origFontDir = process.env.PINEPAPER_FONT_DIR;
const dirs: string[] = [];
afterEach(() => {
  if (origFontDir === undefined) delete process.env.PINEPAPER_FONT_DIR;
  else process.env.PINEPAPER_FONT_DIR = origFontDir;
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const text = (r: { content: unknown[] }) => (r.content[0] as { text: string }).text;
const register = (filePath: string) =>
  handleToolCall('pinepaper_font', { action: 'register_font', family: 'X', filePath }, { executionMode: 'code' });

function fontDirWithTraps() {
  const root = mkdtempSync(join(tmpdir(), 'pp-fd-'));
  dirs.push(root);
  const fonts = join(root, 'fonts');
  mkdirSync(fonts);
  writeFileSync(join(root, 'secret.txt'), 'TOPSECRET-OUTSIDE');
  writeFileSync(join(fonts, 'Good-Regular.ttf'), Buffer.from([0, 1, 0, 0, 0x41]));
  writeFileSync(join(fonts, 'notes.txt'), 'NOT-A-FONT');
  symlinkSync(join(root, 'secret.txt'), join(fonts, 'Link.ttf'));
  process.env.PINEPAPER_FONT_DIR = fonts;
  return { root, fonts };
}

describe('PINEPAPER_FONT_DIR reads only real font files inside the folder', () => {
  it('reads a plain font file', async () => {
    fontDirWithTraps();
    expect(text(await register('Good-Regular.ttf'))).toContain('data:font/ttf;base64,');
  });
  it('refuses a symlink that leads out of the folder, a non-font file, and ../', async () => {
    const { root } = fontDirWithTraps();
    for (const p of ['Link.ttf', 'notes.txt', '../secret.txt', join(root, 'secret.txt')]) {
      const t = text(await register(p));
      expect(t).not.toContain('base64,');
      expect(t).not.toContain(Buffer.from('TOPSECRET-OUTSIDE').toString('base64'));
    }
  });
  it('refuses a font over the size limit', async () => {
    const { fonts } = fontDirWithTraps();
    writeFileSync(join(fonts, 'Huge.otf'), Buffer.alloc(16 * 1024 * 1024 + 1, 1));
    const t = text(await register('Huge.otf'));
    expect(t).not.toContain('base64,');
    expect(t).toContain('limit');
  });
  it('lists only regular font files that live in the folder', async () => {
    fontDirWithTraps();
    const r = await handleToolCall('pinepaper_font', { action: 'list_local_fonts' }, { executionMode: 'code' });
    const body = JSON.parse(text(r)) as { fonts: Array<{ filename: string }> };
    expect(body.fonts.map((f) => f.filename)).toEqual(['Good-Regular.ttf']);
  });
});

describe('PDF link addresses', () => {
  const pdf = (url: string) => AgentExportInputSchema.safeParse({ format: 'pdf', pdf: { links: [{ url, x: 0, y: 0, width: 1, height: 1 }] } }).success;
  it('passes http, https, mailto and tel; refuses javascript:, file: and text that is no address', () => {
    expect(pdf('https://example.com/a')).toBe(true);
    expect(pdf('mailto:a@example.com')).toBe(true);
    expect(pdf('tel:+15550100')).toBe(true);
    expect(pdf('javascript:alert(1)')).toBe(false);
    expect(pdf('file:///etc/passwd')).toBe(false);
    expect(pdf('not a url')).toBe(false);
  });
});

describe('SVG options on a studio that predates them (the generated code is run)', () => {
  const oldStudio = () => ({ exportAnimatedSVG: () => '<svg><animate/><text>hi</text></svg>' });
  // The generated code is an async function since the studio's SVG document export became async: its value is awaited,
  // as the page-side runner awaits it.
  const run = async (code: string, app: unknown) => (await inPage(code, { app })) as Record<string, unknown>;

  it('pinepaper_export_svg names the options it could not apply', async () => {
    const r = await run(codeGenerator.generateExportSVG({ mode: 'static', textToPath: true }), oldStudio());
    expect(r.success).toBe(true);
    expect(r.ignoredOptions).toEqual(['mode', 'textToPath']);
    expect(String(r.warning)).toContain('not applied');
  });
  it('a plain export carries no warning', async () => {
    const r = await run(codeGenerator.generateExportSVG(), oldStudio());
    expect(r.ignoredOptions).toBeUndefined();
  });
  it('a studio that has exportSVGDocument is used and warns about nothing', async () => {
    const app = { ...oldStudio(), exportEngine: { exportSVGDocument: () => ({ svg: '<svg/>' }) } };
    const r = await run(codeGenerator.generateExportSVG({ mode: 'css' }), app);
    expect(r.success).toBe(true);
    expect(r.ignoredOptions).toBeUndefined();
  });
});
