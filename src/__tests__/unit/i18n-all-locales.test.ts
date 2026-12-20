import { describe, expect, it } from 'bun:test';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { I18nManager } from '../../i18n/i18n-manager.js';
import { en } from '../../i18n/locales/en.js';
import { LOCALE_NAMES, RTL_LOCALES, SUPPORTED_LOCALES, type SupportedLocale } from '../../i18n/types.js';

const LOCALES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'i18n', 'locales');

function flatten(obj: Record<string, unknown>, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [ck, cv] of flatten(v as Record<string, unknown>, key)) out.set(ck, cv);
    } else {
      out.set(key, v);
    }
  }
  return out;
}

describe('i18n complete 51-locale support', () => {
  const files = readdirSync(LOCALES_DIR)
    .filter((f) => f.endsWith('.ts') && f !== 'index.ts' && f !== 'base.ts')
    .map((f) => f.replace(/\.ts$/, ''))
    .sort();
  const enFlat = flatten(en as unknown as Record<string, unknown>);

  it('registers every locale file in SUPPORTED_LOCALES and LOCALE_NAMES', () => {
    expect(files.length).toBe(51);
    expect([...SUPPORTED_LOCALES].sort()).toEqual(files);
    for (const code of files) {
      expect(typeof LOCALE_NAMES[code as SupportedLocale]).toBe('string');
      expect(LOCALE_NAMES[code as SupportedLocale].trim().length).toBeGreaterThan(0);
    }
  });

  it('loads all 51 locales with zero missing keys and zero empty strings', async () => {
    const manager = new I18nManager();
    for (const code of files as SupportedLocale[]) {
      await manager.setLocale(code);
      expect(manager.getLocale()).toBe(code);
      expect(manager.isRTL()).toBe(RTL_LOCALES.includes(code));
      const data = manager.getTranslations();
      expect(data).toBeDefined();
      const flat = flatten(data as unknown as Record<string, unknown>);
      const missing: string[] = [];
      const empty: string[] = [];
      for (const key of enFlat.keys()) {
        if (!flat.has(key)) missing.push(key);
        const val = flat.get(key);
        if (typeof val === 'string' && !val.trim()) empty.push(key);
      }
      expect({ code, missing, empty }).toEqual({ code, missing: [], empty: [] });
    }
  });

  it('detects regional, lowercase, RTL, and Indigenous locales cleanly', () => {
    expect(I18nManager.detectLocale('zh-cn')).toBe('zh-CN');
    expect(I18nManager.detectLocale('pt-br')).toBe('pt-BR');
    expect(I18nManager.detectLocale('ur-PK')).toBe('ur');
    expect(I18nManager.detectLocale('fil-PH')).toBe('fil');
    expect(I18nManager.detectLocale('is-IS')).toBe('is');
    expect(I18nManager.detectLocale('iu-CA')).toBe('iu');
    expect(I18nManager.detectLocale('cr')).toBe('cr');
    expect(RTL_LOCALES).toContain('ur');
  });
});
