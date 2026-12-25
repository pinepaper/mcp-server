/**
 * Making a letter on a headless studio: the font library is fetched before it is used, and the tidying actions are given
 * the path itself. Before this, create_glyph failed with "opentype.js is not loaded yet" and cleanup_path answered success
 * having been handed an id.
 */
import { afterEach, describe, it, expect } from 'bun:test';
import { handleToolCall } from '../../tools/handlers.js';

function studio() {
  const seen: Array<[string, unknown]> = [];
  let loaded = false;
  class FontStudio {
    static async ensureOpentype() { loaded = true; }
    need() { if (!loaded) throw new Error('opentype.js is not loaded yet'); }
    setSpacing(s: { wordSpacing: number }) { seen.push(['spacing', s.wordSpacing]); }
    createGlyph(c: string, p: unknown) { this.need(); seen.push([c, p]); return { advanceWidth: 500 }; }
    createSpaceGlyph() { this.need(); return { advanceWidth: 300 }; }
    async loadIntoDocument() { this.need(); return true; }
    importData() { this.need(); return true; }
    correctDirection(p: { pathData?: string }) { seen.push(['turn', p]); return p; }
    removeOverlap() { return { pathData: 'M0 0L1 1', remove() { seen.push(['removed', true]); } }; }
    cleanupPath(p: { pathData: string }, o: unknown) { seen.push(['tidy', o]); p.pathData = 'M9 9'; return p; }
  }
  const item = { clone() { return this; }, curves: [1], pathData: 'M0 0L5 5' };
  const app = { fontStudio: new FontStudio(), getItemById: (id: string) => (id === 'letter' ? item : id === 'group' ? { className: 'Group', clone() {} } : null) };
  const controller = {
    connected: true,
    async executeCode(code: string) {
      try { return { success: true, result: await new Function('app', `return ${code}`)(app) }; } catch (e) { return { success: false, error: String(e) }; }
    },
  };
  const call = async (args: Record<string, unknown>) => {
    const r = await handleToolCall('pinepaper_font', args, { executeInBrowser: true, browserController: controller as never, executionMode: 'puppeteer' });
    return { error: !!r.isError, text: r.content.map((c) => ('text' in c ? c.text : '')).join('\n') };
  };
  return { seen, item, call, fonts: app.fontStudio };
}

describe('pinepaper_font, making letters', () => {
  for (const args of [
    { action: 'create_glyph', character: 'A', pathId: 'letter' },
    { action: 'create_space', width: 300 },
    { action: 'load_into_document' },
    { action: 'import_data', data: { glyphs: {} } },
  ]) {
    it(`${args.action} loads the font library first`, async () => {
      const r = await studio().call(args);
      expect(r.text).not.toContain('opentype.js is not loaded');
      expect(r.error).toBe(false);
    });
  }

  it('create_space sets the width it was given', async () => {
    const s = studio();
    await s.call({ action: 'create_space', width: 300 });
    expect(s.seen).toContainEqual(['spacing', 300]);
  });

  it('the tidying actions are given the path, and the item keeps the new outline', async () => {
    const s = studio();
    await s.call({ action: 'correct_direction', pathId: 'letter' });
    expect(s.seen).toContainEqual(['turn', s.item]);
    await s.call({ action: 'remove_overlap', pathId: 'letter' });
    expect(s.item.pathData).toBe('M0 0L1 1');
    expect((await s.call({ action: 'cleanup_path', pathId: 'letter', smooth: false })).text).toMatch(/"changed":\s*true/);
    expect(s.seen).toContainEqual(['tidy', { smooth: false }]);
  });

  // The studio is asked with a plus sign of two bars: joined it covers 500, with one bar cut out of the other 200.
  const askedWithAPlus = (s: ReturnType<typeof studio>, covers: number) => {
    const own = s.fonts.removeOverlap.bind(s.fonts);
    s.fonts.removeOverlap = ((p: { plus?: boolean }) => (p.plus ? { area: covers, remove() {} } : own())) as never;
    (globalThis as Record<string, unknown>).paper = {
      Path: Object.assign(function Path() {}, { Rectangle: class { constructor(public at: number[]) {} } }),
      CompoundPath: class { plus = true; remove() {} },
    };
  };
  afterEach(() => { delete (globalThis as Record<string, unknown>).paper; });

  it('strokes that cross are joined by a studio that can', async () => {
    const s = studio();
    askedWithAPlus(s, 500);
    const part = (area: number) => ({ area, bounds: { center: 0 }, contains: () => true, getIntersections: () => [1] });
    Object.assign(s.item, { children: [part(9), part(5)] });
    expect((await s.call({ action: 'remove_overlap', pathId: 'letter' })).error).toBe(false);
    expect(s.item.pathData).toBe('M0 0L1 1');
  });

  it('strokes that cross are left alone by a studio that would take one for a hole and cut a gap', async () => {
    const s = studio();
    askedWithAPlus(s, 200);
    const part = (area: number, crosses: boolean) => ({ area, bounds: { center: 0 }, contains: () => true, getIntersections: () => (crosses ? [1] : []) });
    Object.assign(s.item, { children: [part(9, true), part(5, true)] });
    const r = await s.call({ action: 'remove_overlap', pathId: 'letter' });
    expect(r.error).toBe(true);
    expect(s.item.pathData).toBe('M0 0L5 5');
    Object.assign(s.item, { children: [part(9, false), part(5, false)] });
    expect((await s.call({ action: 'remove_overlap', pathId: 'letter' })).error).toBe(false);
  });

  it('an id that is not a path is refused', async () => {
    const s = studio();
    expect((await s.call({ action: 'cleanup_path', pathId: 'gone' })).error).toBe(true);
    expect((await s.call({ action: 'cleanup_path', pathId: 'group' })).text).toContain('needs a path');
  });
});
