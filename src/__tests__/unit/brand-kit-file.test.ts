import { describe, expect, it, beforeEach, afterEach } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  findProjectKit,
  parseDesignMd,
  parseKitJson,
  parseKitMarkdown,
  readKitFile,
  serializeKitJson,
  serializeKitMarkdown,
  writeKitFile,
} from '../../brand/kit-file.js';
import { brandOf } from '../../draw/source.js';
import { handleToolCall } from '../../tools/handlers.js';
import { useExportDir } from '../../utils/export-dir.js';

describe('brand kit files (pinepaper.kit.md / .kit.json / DESIGN.md)', () => {
  let dir: string;
  let other: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pp-kit-'));
    other = mkdtempSync(join(tmpdir(), 'pp-kit-other-'));
    useExportDir(dir);
  });

  afterEach(() => {
    useExportDir(null);
    rmSync(dir, { recursive: true, force: true });
    rmSync(other, { recursive: true, force: true });
  });

  it('parses YAML-frontmatter pinepaper.kit.md with inline comments and notes', () => {
    const md = `---
name: "Acme Corp"
colors:
  primary: "#1B4332" # brand green
  background: "#FFF8E7"
fonts:
  heading: "Fraunces"
  body: "Inter"
logo: "./assets/logo.svg"
motion: editorial # calm pacing
radius: 12
---

## Motion & Pacing
- Hold titles 1.5s.
`;
    const res = parseKitMarkdown(md);
    expect(res.ok).toBe(true);
    expect(res.format).toBe('kit-md');
    expect(res.kit?.name).toBe('Acme Corp');
    expect(res.kit?.colors.primary).toBe('#1B4332');
    expect(res.kit?.colors.secondary).toBe('#1B4332');
    expect(res.kit?.colors.accent).toBe('#1B4332');
    expect(res.kit?.colors.background).toBe('#FFF8E7');
    expect(res.kit?.colors.text).toBe('#111111');
    expect(res.kit?.fonts).toEqual({ heading: 'Fraunces', body: 'Inter' });
    expect(res.kit?.motion).toBe('editorial');
    expect(res.kit?.radius).toBe(12);
    expect(res.kit?.logo).toBe('./assets/logo.svg');
    expect(res.notes).toContain('Hold titles 1.5s.');
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('round-trips serializeKitMarkdown and serializeKitJson cleanly', () => {
    const kit = {
      name: 'Northwind',
      colors: { primary: '#0F172A', secondary: '#1E293B', accent: '#38BDF8', background: '#F8FAFC', text: '#0F172A' },
      fonts: { heading: 'Poppins', body: 'Inter' },
      motion: 'snappy',
      radius: 8,
    };
    const md = serializeKitMarkdown(kit, '## Rules\n- Crisp ease-out.');
    const fromMd = parseKitMarkdown(md);
    expect(fromMd.ok).toBe(true);
    expect(fromMd.kit).toEqual(kit);
    expect(fromMd.notes).toBe('## Rules\n- Crisp ease-out.');

    const js = serializeKitJson(kit, 'Clean layout');
    const fromJson = parseKitJson(js);
    expect(fromJson.ok).toBe(true);
    expect(fromJson.kit).toEqual(kit);
    expect(fromJson.notes).toBe('Clean layout');
  });

  it('converts a web DESIGN.md fallback and emits a review warning', () => {
    const design = `# Harbor Studio

## Palette
- Primary brand color: #1E3A8A
- Accent highlight: #F59E0B
- Background surface: #FFFFFF
- Text ink: #111827

## Typography
- Heading font: "Fraunces"
- Body font: "Inter"

Keep charts uncluttered with 48px padding.
`;
    const res = parseDesignMd(design);
    expect(res.ok).toBe(true);
    expect(res.format).toBe('design-md');
    expect(res.kit?.name).toBe('Harbor Studio');
    expect(res.kit?.colors.primary).toBe('#1E3A8A');
    expect(res.kit?.colors.accent).toBe('#F59E0B');
    expect(res.kit?.colors.background).toBe('#FFFFFF');
    expect(res.kit?.colors.text).toBe('#111827');
    expect(res.kit?.fonts?.heading).toBe('Fraunces');
    expect(res.kit?.fonts?.body).toBe('Inter');
    expect(res.notes).toContain('Keep charts uncluttered');
    expect(res.warnings.some((w) => w.includes('DESIGN.md'))).toBe(true);
  });

  it('discovers kit files in strict precedence order', () => {
    writeFileSync(join(dir, 'design.md'), '# Lower\nPrimary: #111111\n');
    expect(findProjectKit([dir])?.kit.name).toBe('Lower');

    writeFileSync(join(dir, 'DESIGN.md'), '# Upper\nPrimary: #222222\n');
    expect(findProjectKit([dir])?.kit.name).toBe('Upper');

    writeFileSync(join(dir, 'pinepaper.kit.json'), serializeKitJson({ name: 'JsonKit', colors: { primary: '#333333' } }));
    expect(findProjectKit([dir])?.kit.name).toBe('JsonKit');

    writeFileSync(join(dir, 'pinepaper.kit.md'), serializeKitMarkdown({ name: 'MdKit', colors: { primary: '#444444' } }));
    const best = findProjectKit([dir]);
    expect(best?.kit.name).toBe('MdKit');
    expect(best?.format).toBe('kit-md');
  });

  it('refuses path traversal on write and read', async () => {
    await expect(
      writeKitFile({ name: 'Bad', colors: { primary: '#ff0000' } }, { path: '../escape.kit.md' }),
    ).rejects.toThrow();
    expect(() => readKitFile('../escape.kit.md')).toThrow();
  });

  it('supports pinepaper_brand_kit save and load actions and carries optional fields through brandOf', async () => {
    const saveRes = await handleToolCall(
      'pinepaper_brand_kit',
      {
        action: 'save',
        format: 'md',
        kit: { name: 'Studio Kit', colors: { primary: '#2563EB' }, motion: 'calm', radius: 10 },
        notes: 'Hold end card 1.5s.',
      },
      { executionMode: 'code', executeInBrowser: false },
    );
    expect(saveRes.isError).toBeFalsy();
    const saved = saveRes.structuredContent as { path: string; format: string };
    expect(saved.format).toBe('md');
    expect(existsSync(saved.path)).toBe(true);
    expect(readFileSync(saved.path, 'utf-8')).toContain('motion: "calm"');

    const loadRes = await handleToolCall(
      'pinepaper_brand_kit',
      { action: 'load' },
      { executionMode: 'code', executeInBrowser: false },
    );
    expect(loadRes.isError).toBeFalsy();
    const loaded = loadRes.structuredContent as { kit: { name: string; motion?: string; radius?: number }; notes?: string };
    expect(loaded.kit.name).toBe('Studio Kit');
    expect(loaded.kit.motion).toBe('calm');
    expect(loaded.kit.radius).toBe(10);
    expect(loaded.notes).toBe('Hold end card 1.5s.');

    const drawBrand = brandOf(loaded.kit);
    expect(drawBrand?.motion).toBe('calm');
    expect(drawBrand?.radius).toBe(10);
  });

  it('returns clear error when load finds no kit file', async () => {
    useExportDir(other);
    const res = await handleToolCall(
      'pinepaper_brand_kit',
      { action: 'load', path: 'missing.kit.md' },
      { executionMode: 'code', executeInBrowser: false },
    );
    expect(res.isError).toBe(true);
  });
});
