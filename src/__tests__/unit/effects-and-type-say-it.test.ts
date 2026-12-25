/**
 * Effects, filters, media, styles, templates and photos: what takes an item's place is that item from then on, and a setting that
 * does nothing is named. Each of these answered success and drew something else.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator, normalizeEmitterSpec } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';
import { PINEPAPER_TOOLS as tools } from '../../tools/definitions.js';
import { EFFECT_PARAM_KEYS } from '../../tools/engine-lists.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Reply = Record<string, any>;
const g = codeGenerator as unknown as Record<string, (...input: unknown[]) => string>;
const run = async (code: string, app: any, more: Reply = {}): Promise<Reply> => await (inPage(code, { app, window: {}, ...more }) as Promise<Reply>);

/** A page as the studio keeps it: a registry of ids, items with a name, and the doors that write movement onto an item. */
const studio = (over: Reply = {}) => {
  const items = new Map<string, any>();
  let next = 1;
  const item = (type: string, more: Reply = {}): any => {
    const { data, ...rest } = more;
    const it: any = { className: 'Path', parent: {}, visible: true, opacity: 1, rotation: 0, applyMatrix: true, position: { x: 100, y: 100 }, bounds: { width: 80, height: 80, center: { x: 100, y: 100 } }, data: { ...data }, remove() { it.parent = null; }, scale(k: number) { it.scaled = k; }, ...rest };
    app.itemRegistry.register(it, type);
    return it;
  };
  const app: any = {
    items, item,
    itemRegistry: {
      get: (id: string) => items.get(id) ?? null, getAll: () => [...items.values()],
      register: (it: any, type: string) => { const id = `item_${next++}`; it.data = { ...it.data, id, registryId: id, type }; items.set(id, { itemId: id, item: it, type, properties: {} }); return id; },
      // As the studio's own: the entry moves, and the second name of the id is left as it was.
      repointEntry: (id: string, it: any) => { const e = items.get(id); if (!e) return false; if (it.data.id !== id) items.delete(it.data.id); e.item = it; it.data.id = id; return true; },
      unregister: (id: string) => items.delete(id),
    },
    getItemById: (ref: string) => items.get(ref)?.item ?? [...items.values()].map((e) => e.item).find((i) => i.name === ref) ?? null,
    keyframeItems: new Set(), animatedItems: new Set(),
    animate: (it: any, p: any) => { it.loop = p; app.animatedItems.add(it); },
    addAnimation: (it: any, keys: any) => { it.data.keyframes = keys; app.keyframeItems.add(it); },
    setAbsoluteRotation: (it: any, deg: number) => { it.rotation = deg; },
    _applyChangesToItem: (it: any, c: any) => { if (c.rotation !== undefined) it.rotation = c.rotation; },
    rebindItemReferences: () => {}, relationRegistry: { rebuilt: 0, rebuildActiveRelations() { this.rebuilt++; } }, historyManager: { saveState() {} },
    ...over,
  };
  return app;
};
const keys = [{ time: 0, properties: { x: 100 } }, { time: 2, properties: { x: 900 } }];

describe('what is drawn from an item takes its place', () => {
  /** A medium as the studio makes it: a new group, the source hidden. */
  const paints = (app: any) => { app.applyMedium = async (ref: string, medium: string, o: any = {}) => { const src = app.getItemById(ref); app.painted = src; const made = app.item(`${medium}-medium`, { className: 'Group', data: { mediumSourceId: src.data.id } }); if (!o.keepSource) src.visible = false; return { ok: true, medium, id: made.data.id }; }; return app; };
  const apply = (itemId: string, medium = 'watercolor', options?: Reply) => g.generateDesignMedium!.call(codeGenerator, { action: 'apply', itemId, medium, ...(options ? { options } : {}) });

  it('its id, name, keys, loop, turn and links go to the painting, and the reply names an id that exists', async () => {
    const app = paints(studio());
    const heart = app.item('heart', { name: 'heart', opacity: .5, rotation: 30, data: { keyframes: keys, animationType: 'pulse', animationSpeed: 2, associations: { orbits: [{ target: 'item_9' }] } } });
    const r = await run(apply('heart'), app);
    const now = app.items.get('item_1').item;
    expect(r).toMatchObject({ success: true, itemId: 'item_1' });
    expect(now).not.toBe(heart);
    expect(now).toMatchObject({ name: 'heart', opacity: .5, rotation: 30, loop: { animationType: 'pulse', animationSpeed: 2 } });
    expect(now.data).toMatchObject({ id: 'item_1', registryId: 'item_1', keyframes: keys, associations: { orbits: [{ target: 'item_9' }] } });
    expect(app.items.get(r.sourceId).item).toBe(heart);
    expect([heart.name, heart.data.keyframes, heart.visible]).toEqual(['heart before watercolor', undefined, false]);
    expect(app.relationRegistry.rebuilt).toBe(1);
  });
  it('a second medium is painted from the shape and not over the paint', async () => {
    const app = paints(studio());
    const heart = app.item('heart', { name: 'heart' });
    await run(apply('heart'), app);
    const wash = app.items.get('item_1').item;
    const r = await run(apply('heart', 'oil'), app);
    expect(app.painted).toBe(heart);
    expect([r.itemId, wash.parent, app.items.get('item_1').item.name]).toEqual(['item_1', null, 'heart']);
    expect([...app.items.values()].map((e: any) => e.item.name).sort()).toEqual(['heart', 'heart before watercolor']);
  });
  it('a key the painting cannot play is named, and the others stay', async () => {
    const app = paints(studio());
    app.item('circle', { name: 'ball', data: { keyframes: [{ time: 0, properties: { x: 1, color: '#fff' } }, { time: 1, properties: { color: '#000' } }] } });
    const r = await run(apply('ball'), app);
    expect(r.warning).toContain('but not its keys for color');
    expect(app.items.get('item_1').item.data.keyframes).toEqual([{ time: 0, properties: { x: 1 } }]);
  });
  it('an effect goes over with its relation, and is not made twice', async () => {
    const app = paints(studio()), off: string[] = [];
    app.effectSystem = { removeEffectByType: (_: any, t: string) => off.push(t) };
    app.item('heart', { name: 'heart', data: { effects: [{ type: 'glow' }, { type: 'dust' }], associations: { effect_glow: [{}] } } });
    await run(apply('heart'), app);
    expect([off, app.getItemById('heart').data.effects, Object.keys(app.getItemById('heart').data.associations)]).toEqual([['glow'], [{ type: 'dust' }], ['effect_glow']]);
  });
  it('with keepSource the item keeps everything, and a moving one is said to leave the drawing behind', async () => {
    const app = paints(studio());
    const ball = app.item('circle', { name: 'ball', data: { keyframes: keys } });
    const r = await run(apply('ball', 'oil', { keepSource: true }), app);
    expect([app.items.get('item_1').item, r.itemId]).toEqual([ball, 'item_2']);
    expect(r.warning).toContain('stands still');
  });
  it('a studio that hands over the item itself is left alone', async () => {
    const app = studio();
    const ball = app.item('circle', { name: 'ball', data: { keyframes: keys } });
    app.applyMedium = async () => ({ ok: true, medium: 'oil', id: 'item_1' });
    expect(await run(apply('ball', 'oil'), app)).toMatchObject({ success: true, itemId: 'item_1' });
    expect([ball.name, ball.data.keyframes, app.keyframeItems.has(ball)]).toEqual(['ball', keys, false]);
  });
  it('a shader graph and the pieces of a photo go on under the name of the photo', async () => {
    const app = studio();
    app.shaderGraph = { create() {} };
    app.item('image', { name: 'photo', className: 'Raster', data: { keyframes: keys } });
    app.applyShaderGraph = async (ref: string) => { const src = app.getItemById(ref); expect(app.keyframeItems.has(src)).toBe(false); const made = app.item('image', { className: 'Raster', loaded: true, data: { shaderGraph: {} } }); src.visible = false; return { ok: true, target: 'item', id: made.data.id, sourceId: src.data.id, sourceHidden: true }; };
    const r = await run(g.generateShaderGraph!.call(codeGenerator, { action: 'apply', target: 'photo', graph: { nodes: [], edges: [] } }), app);
    expect([r.itemId, app.getItemById('photo').data.keyframes, app.items.get('item_1').item.name]).toEqual(['item_1', keys, 'photo']);
    app.shatterImage = (ref: string) => { const src = app.getItemById(ref), made = app.item('shatter', { className: 'Group' }); app.itemRegistry.repointEntry(src.data.id, made); src.remove(); return { ok: true, groupId: 'item_1', tiles: [], rows: 1, cols: 1 }; };
    const s = await run(g.generateShatterImage!.call(codeGenerator, { itemId: 'photo' }), app);
    expect([s.groupId, app.getItemById('photo').className, app.getItemById('photo').data.keyframes]).toEqual(['item_1', 'Group', keys]);
  });
});

describe('a styled title', () => {
  const styled = (content: string) => {
    const app = studio();
    app.item('text', { name: 'title', className: 'PointText', content: 'New iPhone', data: { keyframes: keys } });
    app.applyTextStyle = (ref: string) => {
      const src = app.getItemById(ref);
      const words = { className: 'PointText', content, bounds: { center: { x: 100, y: 66 } } };
      const made = app.item('styled', { className: 'Group', children: [words], translate(d: number[]) { words.bounds.center.x += d[0]!; words.bounds.center.y += d[1]!; }, data: { textStyle: { rendered: { cx: 100, cy: 66, height: 9 }, point: { x: 100, y: 100 } } } });
      app.itemRegistry.repointEntry(src.data.id, made); src.remove();
      return { ok: true, id: 'item_1', style: 'arcade' };
    };
    return app;
  };
  const apply = () => g.generateTextStyle!.call(codeGenerator, { action: 'apply_style', itemId: 'title', styleKey: 'arcade' });
  it('stands where the plain one stood, under its name and with its movement', async () => {
    const app = styled('New iPhone');
    const r = await run(apply(), app), now = app.getItemById('title');
    expect(r.warning).toBeUndefined();
    expect([now.className, now.data.keyframes, now.children[0].bounds.center.y, now.data.textStyle.rendered.cy]).toEqual(['Group', keys, 100, 100]);
  });
  it('says when it writes in capitals', async () => { expect((await run(apply(), styled('NEW IPHONE'))).warning).toContain('capitals'); });
  it('as a letter collage keeps its name', async () => {
    const app = styled('');
    app.convertTextToCollage = () => { const group = app.item('letterCollage', { name: 'Tile: NEW', className: 'Group' }); return { group }; };
    const r = await run(g.generateTextStyle!.call(codeGenerator, { action: 'to_collage', itemId: 'title' }), app);
    expect(app.items.get(r.itemId).item.name).toBe('title');
  });
});

describe('a reveal and keyframes on one item', () => {
  const batch = (ops: Reply[]) => g.generateAgentBatchExecute!.call(codeGenerator, { operations: ops });
  it('a title that fades in is masked as it is without its fade, not hidden inside the mask', async () => {
    const app = studio();
    const title = app.item('text', { name: 'title', opacity: 0, applyMatrix: false, scaling: .8, data: { keyframes: [{ time: 0, properties: { opacity: 0, scale: .8 } }, { time: 2, properties: { opacity: 1, scale: 1 } }], originalKeyframeState: { scaling: 1, opacity: 1 } } });
    let seen: unknown[] = [];
    app.applyAnimatedMask = (it: any) => { seen = [it.opacity, it.scaling]; return { data: {} }; };
    await run(g.generateApplyAnimatedMask!.call(codeGenerator, { itemId: 'title', preset: 'wipeLeft' }), app);
    expect(seen).toEqual([1, 1]);
    Object.assign(title, { opacity: 0, scaling: .8 }); seen = [];
    await run(batch([{ type: 'apply_mask', itemId: 'item_1', maskPreset: 'wipeLeft' }]), app);
    expect(seen).toEqual([1, 1]);
  });
  it('keys given after a reveal are its movement, and a colour goes to what is inside the mask', async () => {
    const app = studio(), inside = { data: {} as Reply };
    const card = app.item('group', { name: 'card', className: 'Group', clipped: true, children: [{ clipMask: true }, inside], data: { _maskKeyframesMirrored: true, maskAnimation: {}, keyframes: [{ time: 0, properties: { width: 0 } }], originalKeyframeState: {} } });
    app.addAnimation = (ref: any, k: any) => { const it = typeof ref === 'string' ? app.getItemById(ref) : ref; it.data.keyframes = k; };
    const r = await run(g.generateKeyframeAnimate!.call(codeGenerator, { itemId: 'card', keyframes: [{ time: 0, properties: { x: 1, color: '#000000' } }, { time: 1, properties: { x: 9, color: '#ffffff' } }] }), app);
    expect(r.success).toBe(true);
    expect(card.data._maskKeyframesMirrored).toBeUndefined();
    expect(card.data.keyframes.map((k: any) => k.properties)).toEqual([{ x: 1 }, { x: 9 }]);
    expect(inside.data.keyframes.map((k: any) => k.properties)).toEqual([{ color: '#000000' }, { color: '#ffffff' }]);
  });
  it('a loop nobody has is refused in a batch as it is by the animate tool', async () => {
    const app = studio();
    app.item('circle', { name: 'cloud' });
    const r = await run(batch([{ type: 'animate', itemId: 'item_1', animationType: 'slide' }]), app);
    expect(JSON.stringify(r)).toContain('is no loop, so nothing would move');
    expect(app.items.get('item_1').item.loop).toBeUndefined();
  });
});

describe('an effect', () => {
  const apply = (effectType: string, params: Reply) => g.generateApplyEffect!.call(codeGenerator, { itemId: 'card', effectType, params });
  const page = () => {
    const app = studio(), asked: unknown[] = [];
    const card = app.item('rectangle', { name: 'card', data: { associations: { effect_glow: [{}] } } });
    Object.assign(app, { asked, effectSystem: { removeEffectByType: (_: any, t: string) => asked.push(['off', t]) }, removeRelation: (...a: any[]) => asked.push(['unlink', ...a]), applyEffect: (_: any, t: string, p: any) => { asked.push(['on', t, p]); return true; } });
    return { app, asked, card };
  };
  it('asked again takes the first one off, with its record', async () => {
    const { app, asked } = page();
    expect((await run(apply('glow', { color: '#ef4444' }), app)).success).toBe(true);
    expect(asked).toEqual([['unlink', 'item_1', null, 'effect_glow'], ['off', 'glow'], ['on', 'glow', { color: '#ef4444' }]]);
  });
  it('names the settings it does not have, and takes the near ones', async () => {
    const { app, asked } = page();
    const r = await run(apply('glow', { colour: '#22c55e', blur: 20, size: 30 }), app);
    expect(asked.at(-1)).toEqual(['on', 'glow', { color: '#22c55e', size: 30 }]);
    expect(r.warning).toContain('blur is no setting of glow'); expect(r.warning).toContain('fills the page');
    await run(apply('confetti', { color: '#22c55e' }), app);
    expect(asked.at(-1)).toEqual(['on', 'confetti', { colors: ['#22c55e'] }]);
  });
  it('has every setting its manual gives it', () => {
    const text = tools.find((t) => t.name === 'pinepaper_apply_effect')!.description!;
    const lines = [...text.matchAll(/^- (\w+): [^\n]*?\(([^)\n]*)\)/gm)].filter((m) => EFFECT_PARAM_KEYS[m[1]!] && !/palette/.test(m[2]!));
    expect(lines.length).toBeGreaterThan(15);
    for (const m of lines) if (m[1] !== 'glow' && m[1] !== 'bubbles') for (const k of m[2]!.split(', ')) expect(`${m[1]}: ${k}: ${EFFECT_PARAM_KEYS[m[1]!]!.includes(k)}`).toBe(`${m[1]}: ${k}: true`);
  });
});

describe('a filter', () => {
  const page = () => { const app = studio(), added: any[] = []; app.item('circle', { name: 'ball' }); app.filterSystem = { addFilter: (...a: any[]) => { added.push(a); return 'f1'; } }; app.project = { layers: [{ name: 'main', id: 1 }] }; return { app, added }; };
  const both = (filterType: string, params: Reply, target: Reply): string[] => [
    g.generateAddFilter!.call(codeGenerator, filterType, params, target),
    g.generateAgentBatchExecute!.call(codeGenerator, { operations: [{ type: 'add_filter', filterType, params, ...target }] }),
  ];
  it('on an item or a layer nobody has is refused, alone and in a batch', async () => {
    for (const target of [{ itemId: 'nothing' }, { layer: 'nolayer' }]) for (const code of both('grayscale', {}, target)) {
      const { app, added } = page(), r = JSON.stringify(await run(code, app));
      expect(added).toEqual([]); expect(r).toMatch(/no item is called|no layer is called/); expect(r).toContain('Nothing was added');
    }
  });
  it('takes a name for the item, says who is missing and which setting does nothing', async () => {
    for (const code of both('blur', { radius: 2, strength: 20 }, { itemIds: ['ball', 'missing'] })) {
      const { app, added } = page(), r = JSON.stringify(await run(code, app));
      expect(added).toEqual([['blur', { radius: 2, strength: 20 }, { itemId: 'item_1' }]]);
      expect(r).toContain('strength'); expect(r).toContain('missing');
    }
  });
  it('for names to come is kept and said', async () => {
    const { app, added } = page(), [alone] = both('blur', { radius: 2 }, { namePattern: 'p-*' });
    expect(JSON.stringify(await run(alone!, app))).toContain('no item is called like'); expect(added).toHaveLength(1);
    app.item('circle', { name: 'p-1' });
    expect(JSON.stringify(await run(alone!, app))).not.toContain('no item is called like');
  });
});

describe('handwriting', () => {
  const page = (light = true) => {
    const glyphs: Reply = {}; const line = { advance: 10, strokes: [{ waypoints: [[0, 0], [5, -16], [10, 0]] }] };
    for (const c of 'abcdefghijklmnopqrstuvwxyzSM?,') glyphs[c] = line;
    glyphs.i = { advance: 6, strokes: [{ waypoints: [[3, -25], [4, -24]] }, ...line.strokes] };
    const app = studio(), wrote: any[] = [];
    app.cursiveFont = { _glyphs: glyphs, hasGlyph: (c: string) => c in glyphs, registerGlyph: (c: string, d: any) => { glyphs[c] = d; } };
    app.exportPageColor = () => '#';
    app.createCursiveText = (...a: any[]) => { wrote.push(a); return { items: [1], group: app.item('cursive'), totalWidth: 9 }; };
    return { app, wrote, glyphs, more: { paper: { Color: class { alpha = 1; red = light ? 1 : 0; green = this.red; blue = this.red; } } } };
  };
  const write = (text: string, cursiveOptions?: Reply) => g.generateTextStyle!.call(codeGenerator, { action: 'cursive', text, ...(cursiveOptions ? { cursiveOptions } : {}) });
  it('writes the accents over the letters it has, one in place of the dot of an i', async () => {
    const { app, wrote, glyphs, more } = page();
    expect((await run(write('Señor Müller, café í ç ¿'), app, more)).success).toBe(true);
    expect(wrote[0][0]).toBe('Señor Müller, café í ç ¿');
    expect(['ñ', 'ü', 'é', 'í', 'ç'].map((c) => glyphs[c].strokes.length)).toEqual([2, 3, 2, 2, 2]);
    expect(Math.min(...glyphs['é'].strokes[1].waypoints.map((p: number[]) => p[1]))).toBeLessThan(-16);
  });
  it('refuses a text it has no letters for, and names a sign it left out', async () => {
    const { app, wrote, more } = page();
    expect((await run(write('При'), app, more)).error).toContain('П р и'); expect(wrote).toEqual([]);
    expect((await run(write('ab €'), app, more)).warning).toContain('€');
  });
  it('chooses an ink that can be read on the page, unless one is given', async () => {
    for (const [light, given, ink] of [[true, undefined, '#111827'], [false, undefined, '#ffffff'], [true, '#ffffff', '#ffffff']] as const) {
      const { app, wrote, more } = page(light);
      await run(write('ab', given ? { strokeColor: given } : {}), app, more);
      expect(wrote[0][1].strokeColor).toBe(ink);
    }
  });
});

it('an emitter names a key it does not read, and takes the near ones', () => {
  const r = normalizeEmitterSpec({ bursts: [{ t: 0 }], colour: '#fff', velocity: 300, speed: 200, name: 'pop' });
  expect(r.spec).toEqual({ bursts: [{ t: 0 }], color: '#fff', velocity: 300, speed: 200, name: 'pop' });
  expect(r.warnings[0]).toContain('velocity is no key of an emitter');
});

describe('words that can be read', () => {
  class Color { alpha = 1; red: number; green: number; blue: number; gradient = null; constructor(c: any) { const h = String(c?.css ?? c); this.red = parseInt(h.slice(1, 3), 16) / 255; this.green = parseInt(h.slice(3, 5), 16) / 255; this.blue = parseInt(h.slice(5, 7), 16) / 255; this.css = h; } css: string; toCSS() { return this.css; } }
  const more = { paper: { Color } };
  const page = (ground: string) => { const app = studio(), parent = {}; app.exportPageColor = () => ground; app.modifyItem = (id: string, c: any) => { if (c.color) app.items.get(id).item.fillColor = new Color(c.color); }; return { app, parent }; };
  const shape = (app: any, parent: any, index: number, x: Reply = {}) => app.item('rectangle', { parent, index, position: { x: 100, y: 100 }, bounds: { x: 0, y: 0, width: 200, height: 200 }, ...x });

  it('the words of a collage are light on a dark page, and stay as they are on a white one', async () => {
    for (const [ground, want] of [['#0f172a', '#f8fafc'], ['#ffffff', '#16202b']] as const) {
      const { app, parent } = page(ground);
      shape(app, parent, 0, { name: 'photo', className: 'Raster', bounds: { x: 500, y: 0, width: 10, height: 10 } });
      app.composeCollage = async (_: string, ids: string[]) => { const t = shape(app, parent, 1, { className: 'PointText', content: 'Before', fillColor: new Color('#16202b') }); return { ok: true, items: [...ids, t.data.id], reveal: 'sequential', duration: 2, contrast: [] }; };
      const r = await run(g.generateCompose!.call(codeGenerator, { action: 'apply', pattern: 'quote-card', itemIds: ['photo'], text: ['Before'] }), app, more);
      expect([r.success, r.items, app.items.get('item_2').item.fillColor.css]).toEqual([true, ['item_1', 'item_2'], want]);
      expect(r.note).toContain('reveal: null');
    }
  });
  it('a label on a shape of the brand takes a colour that can be read on it', async () => {
    const at = codeGenerator.generateCreateItem({ itemType: 'text', position: { x: 100, y: 100 }, properties: { content: 'Buy' } } as never);
    const piece = /const __c = __bk\.colors[\s\S]*?__own;/.exec(at)![0];
    const ink = async (under: string | null) => {
      const { app, parent } = page('#ffffff');
      if (under) shape(app, parent, 0, { fillColor: new Color(under) });
      const item = shape(app, parent, 1, { className: 'PointText', content: 'Buy' });
      return run(`(function() { const __bm = {}, item = ${'app.items.get("' + item.data.id + '").item'}, __bk = { colors: { primary: '#dc2626', text: '#450a0a', background: '#ffffff' } }; ${piece} return __bm; })()`, app, more);
    };
    expect(await ink('#dc2626')).toEqual({ color: '#ffffff' });
    expect(await ink(null)).toEqual({ color: '#450a0a' });
  });
});

describe('a template and a photo', () => {
  it('a value the template cannot use is named with what was used instead, and the words of the page are listed', async () => {
    const app = studio(); let got: any;
    app.getTemplateParams = async () => ({ params: [{ key: 'tiles', type: 'number', min: 1, max: 8, default: 4 }, { key: 'accent', type: 'color', default: '#4f46e5' }, { key: 'theme', type: 'select', options: ['dark', 'light'], default: 'dark' }] });
    app.applyTemplateWithParams = async (_: string, p: any) => { got = p; app.item('text', { content: 'Team', justification: 'center', position: { x: 48, y: 64 }, bounds: { left: -32, width: 160 }, translate(d: number[]) { this.moved = d; } }); return true; };
    const r = await run(g.generateTemplateParams!.call(codeGenerator, { action: 'apply', templateId: 'stat-band', params: { tiles: 99, accent: 'blurple', theme: 'pink' } }), app, { CSS: { supports: (_: string, v: string) => v === 'tomato' }, document: { createElement: () => ({ getContext: () => ({ set fillStyle(_v: string) { /* */ }, get fillStyle() { return '#ff6347'; } }) }) } });
    expect(r.warning).toMatch(/tiles 99 .* 8 was used\. accent "blurple" is no colour.*theme "pink" is not one of dark, light/);
    expect(r.texts).toEqual([{ id: 'item_1', content: 'Team' }]);
    expect(app.items.get('item_1').item.moved).toEqual([80, 0]);
    await run(g.generateTemplateParams!.call(codeGenerator, { action: 'apply', templateId: 'stat-band', params: { accent: 'tomato' } }), app, { CSS: { supports: () => true }, document: { createElement: () => ({ getContext: () => ({ fillStyle: '' }) }) } });
    expect(got.accent).toBeDefined();
  });
  it('an app is not painted onto a photo without a screen: the photo is put back', async () => {
    const app = studio(); const put: unknown[] = [];
    app.item('image', { name: 'photo', className: 'Raster', width: 100, height: 80, getImageData: () => 'before', setImageData: (d: unknown) => put.push(d) });
    const ui = app.item('image', { name: 'ui', className: 'Raster' });
    app.placeOnSurface = async () => { ui.visible = false; app.items.get('item_1').item.data.surfaces = [{}]; return { ok: true, id: 'item_1', quad: [], detected: { spread: 34 }, matteCoverage: .9 }; };
    const more = { paper: { Rectangle: class {}, Point: class {} } };
    const r = await run(g.generatePlaceOnSurface!.call(codeGenerator, { photoId: 'photo', sourceId: 'ui' }), app, more);
    expect([r.success, put, ui.visible, app.items.get('item_1').item.data.surfaces]).toEqual([false, ['before'], true, undefined]);
    expect(r.error).toContain('quad');
    expect((await run(g.generatePlaceOnSurface!.call(codeGenerator, { photoId: 'photo', sourceId: 'ui', quad: [[0, 0], [1, 0], [1, 1], [0, 1]] }), app, more)).success).toBe(true);
  });
});

it('a styled scene stays what it is unless a change is asked for, and is laid out for the page', async () => {
  const app = studio(); const asked: any[] = [];
  app.styledScene = async (spec: any) => { asked.push(spec); return { ok: true, id: 'item_1', duration: 8 }; };
  app.getCanvasSize = () => ({ width: 720, height: 1280 });
  for (const spec of [undefined, { transition: { start: 2, length: 1 } }, { size: [800, 600] }]) await run(g.generateStyledScene!.call(codeGenerator, { style: 'cut', spec }), app);
  expect(asked[0]).toEqual({ transition: { name: 'none', start: 999, length: 1 }, structure: false, pylons: [], size: [1080, 1920] });
  expect(asked[1]).toEqual({ transition: { start: 2, length: 1 }, size: [1080, 1920] });
  expect(asked[2].size).toEqual([800, 600]);
});

describe('what is laid on the page is seen', () => {
  it('a photo larger than the page is made to fit it, unless a size is given', async () => {
    const placed: any[] = [];
    const app = studio({ getCanvasSize: () => ({ width: 1280, height: 720 }) });
    app.imageTools = { uploadFromURL: async () => ({ id: 'e', width: 2560, height: 1920 }), placeImage: async (_: string, o: any) => { placed.push(o); return app.item('image', { className: 'Raster', data: { id: 'x' }, bounds: { x: 0, y: 0, width: 9, height: 9 } }); } };
    for (const more of [{}, { scale: .5 }, { maxWidth: 3000 }]) await run(g.generateImportImage!.call(codeGenerator, { url: 'data:image/png;base64,AA', ...more }), app);
    expect(placed).toEqual([{ maxWidth: 1280, maxHeight: 720 }, undefined, { maxWidth: 3000 }]);
  });
  it('letters of a picture need one, and are cut out of it', async () => {
    const make = (o: Reply) => g.generateCreateLetterCollage!.call(codeGenerator, { text: 'SEA', style: 'image', ...o });
    const app = studio({ applyGlyphMask: () => app.item('group', {}) });
    app.create = () => app.item('text', { bounds: { width: 900, height: 300, center: 'middle' } });
    const photo = app.item('image', { name: 'photo', className: 'Raster', bounds: { width: 300, height: 200 } });
    expect((await run(make({}), app)).error).toContain('imageItemId');
    expect((await run(make({ imageItemId: 'poto' }), app)).error).toContain('no item is called');
    expect(await run(make({ imageItemId: 'photo' }), app)).toMatchObject({ success: true, textId: 'item_2', collageId: 'item_3' });
    expect([photo.scaled, photo.position]).toEqual([3, 'middle']);
  });
  it('a gradient without a name has colours, and a collage is as large as the words it stands for', async () => {
    let made: any; const app = studio({ createLetterCollage: (_: string, o: any) => { made = o; return { collageId: 'c', letters: [] }; } });
    await run(g.generateCreateLetterCollage!.call(codeGenerator, { text: 'SEA', style: 'gradient' }), app);
    expect(made.gradientPalette).toBe('rainbow');
    app.item('text', { name: 'title', content: 'SEA', fontSize: 120, scaling: { x: 1, y: 1 } });
    app.convertTextToCollage = (_: any, __: string, o: any) => { made = o; return { group: app.item('letterCollage') }; };
    await run(g.generateTextStyle!.call(codeGenerator, { action: 'to_collage', itemId: 'title' }), app);
    expect(made).toEqual({ fontSize: 120 });
  });
  it('confetti without a size goes by the page', async () => {
    const specs: any[] = [], app = studio({ setEmitter() {}, getCanvasSize: () => ({ width: 1280, height: 720 }), create: (_: string, s: any) => { specs.push(s); return { data: { id: 'item_1' } }; } });
    for (const more of [{ shape: 'confetti' }, { shape: 'confetti', size: 4 }, { shape: 'star' }]) await run(g.generateEmitter!.call(codeGenerator, { action: 'create', spec: { bursts: [{ t: 0 }], ...more } }), app);
    expect(specs.map((s) => s.size)).toEqual([[9, 19], 4, undefined]);
  });
});
