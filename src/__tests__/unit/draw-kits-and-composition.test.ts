import { describe, expect, it } from 'bun:test';
import {
  EDITORIAL_KIT_HELPERS,
  INKLOOP_KIT_HELPERS,
  measureComposition,
  type CompositionRaster,
} from '../../design/draw-kits.js';
import { getSkillBundle, listSkillsMetadata } from '../../skills/catalog.js';

function makeRaster(
  w: number,
  h: number,
  fn: (x: number, y: number) => [number, number, number]
): CompositionRaster {
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      data.set(fn(x, y), (y * w + x) * 3);
    }
  }
  return { width: w, height: h, data };
}

describe('draw-kits catalog & measureComposition (Track 1 sync)', () => {
  it('exports all Inkloop and Editorial Explainer helper descriptors', () => {
    expect(INKLOOP_KIT_HELPERS.map((h) => h.name)).toEqual(['inkPaper', 'inkPigment', 'inkPen']);
    expect(EDITORIAL_KIT_HELPERS.map((h) => h.name)).toEqual([
      'editorialBackdrop',
      'editorialLayout',
      'propReceipt',
      'propGlobe',
      'propIdCard',
      'propFlipCalendar',
      'propChecklistSheet',
      'propWalletTransfer',
    ]);
  });

  it('registers both new skills in catalog.ts', () => {
    const names = listSkillsMetadata().map((s) => s.name);
    expect(names).toContain('pinepaper-editorial-explainer');
    expect(names).toContain('pinepaper-storybook-rune');
    expect(getSkillBundle('pinepaper-editorial-explainer')?.content).toContain('propGlobe');
    expect(getSkillBundle('pinepaper-storybook-rune')?.content).toContain('kevintngo/inkloop');
  });

  it('flags pure digital white as flat-ground and sparse-ink', () => {
    const m = measureComposition(makeRaster(100, 80, () => [255, 255, 255]));
    expect(m.paperPct).toBe(100);
    expect(m.inkPct).toBe(0);
    expect(m.chromaPct).toBe(0);
    expect(m.grain).toBe(0);
    expect(m.diagnostics.some((d) => d.startsWith('flat-ground:'))).toBe(true);
    expect(m.diagnostics.some((d) => d.startsWith('sparse-ink:'))).toBe(true);
  });

  it('passes tactile ink+paper artwork and high-key editorial paper spreads without false positives', () => {
    const runeLike = makeRaster(120, 80, (x, y) => {
      if (x < 24) return [24, 20, 22];
      if (x < 36) return [240, 80, 25];
      const tooth = ((x * 73856093) ^ (y * 19349663)) & 7;
      return [240 - tooth, 234 - tooth, 222 - tooth];
    });
    const mRune = measureComposition(runeLike);
    expect(mRune.grain).toBeGreaterThanOrEqual(1.2);
    expect(mRune.diagnostics).toEqual([]);

    const editorialPaper = makeRaster(100, 100, (x, y) => {
      if (x < 2) return [20, 22, 26];
      if (x < 9) return [255, 90, 31];
      const tooth = ((x * 73856093) ^ (y * 19349663)) & 7;
      return [243 - tooth, 240 - tooth, 231 - tooth];
    });
    const mEd = measureComposition(editorialPaper);
    expect(mEd.paperPct).toBeGreaterThan(88);
    expect(mEd.grain).toBeGreaterThan(1.0);
    expect(mEd.diagnostics).toEqual([]);
  });
});
