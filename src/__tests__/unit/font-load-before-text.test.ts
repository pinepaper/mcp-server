/**
 * A catalogue font is loaded before text is created with it.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';

function studio(opts: { loadable: boolean; availableAtStart?: boolean }) {
  const order: string[] = [];
  let available = !!opts.availableAtStart;
  const item = { className: 'PointText', data: { registryId: 'item_1' }, bounds: { left: 0, right: 10, center: { x: 5 } }, position: { x: 5, y: 5, add() { return this; } }, bringToFront() {} };
  const app = {
    checkFont: () => { order.push('check'); return { available, reason: available ? '' : 'not installed' }; },
    ensureFontsLoaded: async () => { order.push('ensure'); if (opts.loadable) available = true; return { ok: true }; },
    create: () => { order.push('create'); return item; },
    modifyItem: () => { order.push('modify'); return true; },
    itemRegistry: { get: () => ({ item }) },
    historyManager: { saveState() {} },
  };
  const document = { fonts: { load: async () => { order.push('fonts.load'); } } };
  return { app, document, order };
}

const run = (code: string, s: ReturnType<typeof studio>) =>
  new Function('app', 'document', 'window', `return ${code}`)(s.app, s.document, {});

const create = (fontFamily: string) =>
  codeGenerator.generateCreateItem({ itemType: 'text', position: { x: 0, y: 0 }, properties: { content: 'Hi', fontFamily } });

describe('fonts load before the text is measured', () => {
  it('loads a missing catalogue font, then creates, and says it did', async () => {
    const s = studio({ loadable: true });
    const r = await run(create("'Anton', sans-serif"), s);
    expect(s.order).toEqual(['check', 'ensure', 'fonts.load', 'check', 'create']);
    expect(r).toMatchObject({ itemId: 'item_1', font: { family: 'Anton', available: true, loadedNow: true } });
  });

  it('a font that cannot load is named in the result, not only in a console', async () => {
    const s = studio({ loadable: false });
    const r = await run(create('NoSuchFace'), s);
    expect(r.itemId).toBe('item_1');
    expect(r.font.available).toBe(false);
    expect(r.font.warning).toContain('NoSuchFace could not be loaded');
  });

  it('an available font adds nothing and loads nothing', async () => {
    const s = studio({ loadable: true, availableAtStart: true });
    const r = await run(create('Georgia'), s);
    expect(s.order).toEqual(['check', 'create']);
    expect(r.font).toBeUndefined();
  });

  it('modify_item loads before modifyItem re-measures', async () => {
    const s = studio({ loadable: true });
    const r = await run(codeGenerator.generateModifyItem({ itemId: 'item_1', properties: { fontFamily: 'Playfair Display' } }), s);
    expect(s.order.indexOf('ensure')).toBeLessThan(s.order.indexOf('modify'));
    expect(r).toMatchObject({ success: true, font: { family: 'Playfair Display', available: true } });
  });
});

describe('brand_kit apply loads the kit fonts first', () => {
  it('loads before applyBrandKit and reports it', async () => {
    const s = studio({ loadable: true });
    const order = s.order;
    (s.app as Record<string, unknown>).applyBrandKit = async () => { order.push('apply'); return { ok: true, changed: 3 }; };
    const code = codeGenerator.generateBrandKit({ action: 'apply', kit: { name: 'k', colors: { primary: '#000' }, fonts: { heading: 'Anton', body: 'Anton' } } } as never);
    const r = await new Function('app', 'document', `return ${code.replace(/^\/\/[^\n]*\n/, '')}`)(s.app, s.document);
    expect(order).toEqual(['check', 'ensure', 'fonts.load', 'check', 'apply']);
    expect(r).toMatchObject({ success: true, changed: 3, fonts: [{ family: 'Anton', available: true }] });
  });

  it('plan never loads anything', () => {
    const code = codeGenerator.generateBrandKit({ action: 'plan', kit: { name: 'k', colors: { primary: '#000' }, fonts: { heading: 'Anton' } } } as never);
    expect(code).not.toContain('ensureFontsLoaded');
  });
});

describe('fonts outside the studio sheets come from Google Fonts', () => {
  it('injects the family stylesheet when the studio load does not make it available', async () => {
    const order: string[] = [];
    let available = false;
    const head = { appendChild: (l: { href: string; onload: () => void }) => { order.push('link:' + l.href); available = true; l.onload(); } };
    const document = { head, getElementById: () => null, createElement: () => ({}), fonts: { load: async () => { order.push('fonts.load'); } } };
    const app = {
      checkFont: () => ({ available, reason: 'not installed' }),
      ensureFontsLoaded: async () => { order.push('ensure'); return { ok: true }; },
      create: () => ({ className: 'PointText', data: { registryId: 'item_1' }, bringToFront() {} }),
      historyManager: { saveState() {} },
    };
    const code = codeGenerator.generateCreateItem({ itemType: 'text', position: { x: 0, y: 0 }, properties: { content: 'NEON', fontFamily: 'Monoton' } });
    const r = await new Function('app', 'document', 'window', `return ${code}`)(app, document, {});
    expect(order.some((o) => o.startsWith('link:https://fonts.googleapis.com/css2?family=Monoton'))).toBe(true);
    expect(r.font).toMatchObject({ family: 'Monoton', available: true, via: 'google-fonts' });
  });
});

describe('font check / load', () => {
  it('check explains "not loaded yet"; load exists and uses the shared loader', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const check = JSON.stringify(await handleToolCall('pinepaper_font', { action: 'check', name: 'Caveat' }, { executionMode: 'code' } as never));
    expect(check).toContain('not loaded yet');
    const load = JSON.stringify(await handleToolCall('pinepaper_font', { action: 'load', name: 'Monoton' }, { executionMode: 'code' } as never));
    expect(load).toContain('ensureFontsLoaded');
    expect(load).toContain('fonts.googleapis.com');
  });
});

describe('font load accepts family', () => {
  it('family and fontFamily stand in for name', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    for (const key of ['family', 'fontFamily']) {
      const out = JSON.stringify(await handleToolCall('pinepaper_font', { action: 'load', [key]: 'Monoton' }, { executionMode: 'code' } as never));
      expect(out).not.toContain('requires { name }');
      expect(out).toContain('Monoton');
    }
  });
});

describe('the face, and not only the family', () => {
  const faces = (opts: { has: string[] }) => {
    const asked: string[] = [], sheets: string[] = [], measured: string[] = [];
    const text = (content: string, fontFamily: string, fontWeight = 'normal') => {
      let c = content;
      return { fontFamily, fontWeight, get content() { return c; }, set content(v: string) { c = v; measured.push(v); } };
    };
    const document = {
      fonts: { load: async (f: string) => { asked.push(f); return []; } },
      createElement: () => ({ remove() {} }) as Record<string, unknown>,
      head: { appendChild: (l: Record<string, any>) => { sheets.push(String(l.href)); setTimeout(() => (/wght@/.test(l.href) && !opts.has.includes('weights') ? l.onerror() : l.onload())); } },
    };
    const app = { checkFont: (f: string) => ({ available: opts.has.includes(f.split(',')[0]!.replace(/'/g, '')) }), ensureFontsLoaded: async () => ({ ok: true }) };
    return { asked, sheets, measured, text, document, app };
  };

  it('a bold title loads the bold face before it is measured', async () => {
    const s = studio({ loadable: true, availableAtStart: true });
    const asked: string[] = [];
    (s.document.fonts as unknown as Record<string, unknown>).load = async (f: string) => { asked.push(f); s.order.push('fonts.load'); };
    await run(codeGenerator.generateModifyItem({ itemId: 'item_1', properties: { fontFamily: 'Fraunces', fontWeight: 'bold italic' } }), s);
    // The regular one too: the studio asks after a family by it.
    expect(asked).toEqual(['italic 700 16px "Fraunces"', '16px "Fraunces"']);
    expect(s.order).toEqual(['fonts.load', 'fonts.load', 'check', 'modify']);
  });

  const open = (s: ReturnType<typeof faces>, texts: unknown[]) => {
    const PointText = class {};
    const paper = { PointText, view: { update() {} }, project: { getItems: () => texts } };
    const app = { ...s.app, loadProjectDocument: () => ({ ok: true, counts: { items: texts.length }, warnings: [] }) };
    const code = codeGenerator.generateLoadProject(false).trim();
    return inPage(code, { app, document: s.document, paper, window: { __ppStage: { projectDoc: '{"kind":"pinepaper.project"}' } } });
  };
  it('a file that is opened gets the faces its words are drawn in, and is measured again', async () => {
    const s = faces({ has: ['Lilita One', 'Fraunces'] });
    const r = await open(s, [s.text('Bakery Day', "'Lilita One', sans-serif"), s.text('Fresh', 'Fraunces', '700'), s.text('plain', 'sans-serif')]);
    expect(s.asked).toEqual(['400 16px "Lilita One"', '700 16px "Fraunces"']);
    expect(s.measured.filter((m) => !m.endsWith(' '))).toEqual(['Bakery Day', 'Fresh']);
    expect(r.warnings).toEqual([]);
  });
  it('names a typeface that is nowhere to be had, once', async () => {
    const s = faces({ has: [] });
    const r = await open(s, [s.text('a', 'My Own'), s.text('b', 'My Own', 'bold')]);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain('"My Own" is not on this page');
    expect(s.sheets.some((h) => h.endsWith('family=My+Own&display=swap'))).toBe(true);
  });
});
