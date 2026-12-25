/**
 * A change does what it says and leaves the rest where it was: a styled title keeps its middle, a flipped item its flip, a row of cards and a
 * caption stay on the page, and what left the page does not answer or come back.
 */
import { describe, expect, it } from 'bun:test';
import { codeGenerator, emitEnsureFont, titleColours } from '../../types/code-generator.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import * as rest from '../../tools/at-rest.js';
import * as place from '../../tools/takes-place.js';
import { inPage, inPageBody } from '../helpers/in-page.js';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const gen = codeGenerator as Any;

describe('a styled title', () => {
  const styled = (loopAt?: Any) => {
    const words = (x: number, y: number) => ({ className: 'PointText', content: 'Open', fontSize: 100, bounds: { center: { x, y } } });
    const now: Any = { className: 'Group', children: [words(640, 330)], data: { textStyle: { rendered: { cx: 640, cy: 330 }, point: { x: 640, y: 360 } }, originalPosition: loopAt }, translate(by: number[]) { this.children[0].bounds.center.x += by[0]; this.children[0].bounds.center.y += by[1]; } };
    const app = { applyTextStyle: () => ({ ok: true, id: 'item_1' }), itemRegistry: { get: () => ({ item: now }) } };
    const r = inPage(`${place.STYLE_IN_PLACE_JS}('item_1', was, 'neon', {})`, { app, was: { className: 'Group', children: [words(640, 360)] } });
    return { r, now };
  };
  it('has its new words where the old ones were, on record too', () => {
    const { r, now } = styled({ x: 640, y: 330 });
    expect(r.ok).toBe(true);
    expect(now.children[0].bounds.center).toEqual({ x: 640, y: 360 });
    expect(now.data.textStyle.rendered).toEqual({ cx: 640, cy: 360 });
    expect(now.data.originalPosition).toEqual({ x: 640, y: 360 });
  });
  it('is set the same way by a style and by new words', () => {
    expect(place.TAKE_PLACE_JS).toContain(place.STYLE_IN_PLACE_JS);
    expect(gen.generateTextStyle({ action: 'apply_style', itemId: 't', styleKey: 'neon' })).toContain(place.STYLE_IN_PLACE_JS);
  });
  const palette = async (value: unknown) => {
    const title: Any = { className: 'PointText', content: 'Open', name: 't', data: { id: 'item_1', registryId: 'item_1' }, visible: true, opacity: 1, parent: {}, bounds: { x: 0, width: 10, height: 10, center: { x: 5, y: 5 } }, translate() {} };
    const app = { getItemById: () => title, itemRegistry: { get: () => ({ item: title }) }, applyTextStyle: () => ({ ok: true, id: 'item_1' }), listTextPalettes: () => [{ key: 'candy' }] };
    return (await inPage(gen.generateTextStyle({ action: 'apply_style', itemId: 't', styleKey: 'sticker', palette: value }), { app, window: {}, paper: {} })).warning;
  };
  it('is drawn in one or two colours too: the plate, and what lies on it', () => {
    const yellow = '#FACC15', black = '#111111';
    expect(titleColours('sticker', [yellow, black]).slice(1, 3)).toEqual([yellow, black]);
    expect(titleColours('badge', [black]).slice(0, 4)).toEqual([black, black, '#111827', '#ffffff']);
    expect(titleColours('caption', [black, yellow])).toEqual([yellow, yellow, black, yellow]);
    expect([titleColours('neon', [yellow, 'white'])].flat()[3]).toBe('white');
    expect(titleColours('arcade', [yellow, black])).toEqual([yellow, black, '#111827', '#ffffff']);
    expect(titleColours('sticker', ['#1', '#2', '#3'])).toEqual(['#1', '#2', '#3']);
    expect(titleColours('sticker', 'candy')).toBe('candy');
  });
  it('says when there is no palette of its name', async () => {
    expect(await palette('nosuch')).toContain('candy');
    expect(await palette('candy')).toBeUndefined();
    expect(await palette(['#1', '#2', '#3'])).toBeUndefined();
  });
});

describe('a flipped item', () => {
  const sized = (studio: (it: Any, s: number) => void) => {
    const it: Any = { scaling: { x: 1, y: -1 }, data: { originalScaleY: -1 } };
    const done = inPage(`${rest.KEEP_MIRROR_JS}(it)`, { it });
    studio(it, 1.5); done();
    return it;
  };
  it('keeps its flip through a new scale', () => {
    const it = sized((i, s) => { i.scaling = { x: s, y: s }; i.data.originalScaleY = s; });
    expect(it.scaling).toEqual([1.5, -1.5]);
    expect(it.data.originalScaleY).toBe(-1.5);
  });
  it('is left alone where the studio keeps it itself', () => {
    expect(sized((i, s) => { i.scaling = { x: s, y: -s }; }).scaling).toEqual({ x: 1.5, y: -1.5 });
  });
  it('is looked after by every change of scale', () => {
    expect(gen.generateModifyItem({ itemId: 'a', properties: { scale: 2 } })).toContain(rest.KEEP_MIRROR_JS);
    expect(place.TAKE_PLACE_JS).toContain(rest.KEEP_MIRROR_JS);
  });
});

describe('a new width', () => {
  const change = (item: Any, properties: Any) => {
    const seen: Any = {}, app = { getItemById: () => item, itemRegistry: { get: () => ({ item }) }, modifyItem: (_i: Any, c: Any) => { Object.assign(seen, c); item.resize?.(c); return true; }, historyManager: { saveState() {} } };
    inPage(gen.generateModifyItem({ itemId: 'a', properties }), { app, window: {}, paper: {} });
    return seen;
  };
  const photo = () => ({ className: 'Raster', data: {}, applyMatrix: false, scaling: { x: 0.5, y: 0.5 }, internalBounds: { width: 800, height: 600 }, bounds: { width: 400, height: 300 } });
  it('of a photo takes its height along, and the other way round', () => {
    expect(change(photo(), { width: 200 })).toMatchObject({ width: 200, height: 150 });
    expect(change(photo(), { height: 600 })).toMatchObject({ width: 800, height: 600 });
    expect(change({ className: 'Group', data: { masked: true }, bounds: { width: 400, height: 300 }, children: [{ clipMask: true }, photo()] }, { width: 200 })).toMatchObject({ width: 200, height: 150 });
  });
  it('and height together stretch a photo, and a shape has the width it is given', () => {
    expect(change(photo(), { width: 200, height: 200 })).toEqual({ width: 200, height: 200 });
    expect(change({ ...photo(), className: 'Path' }, { width: 200 })).toEqual({ width: 200 });
  });
  it('of a labelled shape leaves the letters their form', () => {
    const scaled: Any[] = [], c = { x: 0, y: 0, clone() { return this; } }, words: Any = { className: 'PointText', data: { isLabel: true }, bounds: { center: c }, scale: (x: number, y: number) => scaled.push([x, y]) }, shape: Any = { className: 'Path', data: {}, segments: [], bounds: { width: 200, height: 80 } };
    const button: Any = { className: 'Group', applyMatrix: true, data: { hasLabel: true }, children: [shape, words], bounds: { width: 200, height: 80, center: c }, resize: (p: Any) => { shape.bounds = { width: p.width, height: 80 }; } };
    change(button, { width: 400 });
    expect(scaled).toEqual([[0.5, 1]]);
  });
});

describe('a row of cards made of a text', () => {
  const collage = async (options: Any, rotation = 0) => {
    const made: Any[] = [], group = (px: number) => { const g: Any = { data: {}, children: [], turned: 0, bounds: { x: 540 - px * 5, y: 0, width: px * 10, height: px }, rotate(d: number) { this.turned = d; }, remove() { this.gone = true; } }; return g; };
    const text: Any = { className: 'PointText', content: 'Summer sale', fontSize: 120, rotation, data: { id: 'item_1' } };
    const app: Any = {
      canvasSize: { width: 1080, height: 1920 }, getItemById: () => text, itemRegistry: { get: () => null, unregister() {} },
      letterCollage: { create: (_t: string, o: Any) => { const g = group(o.fontSize); made.push(g); return { group: g, letters: [] }; } },
      convertTextToCollage: (_i: Any, _t: string, o: Any) => { app.size = o.fontSize; app.now = group(o.fontSize); return { group: app.now }; },
      _applyChangesToItem: (i: Any, c: Any) => { i.turned = c.rotation; },
    };
    const r = await inPage(gen.generateTextStyle({ action: 'to_collage', itemId: 't', ...(options ? { collageOptions: options } : {}) }), { app, window: {}, paper: {} });
    return { r, app, made };
  };
  it('is as large as fits the page, and says the size', async () => {
    const { r, app, made } = await collage(null);
    expect(app.size).toBe(99);
    expect(r.warning).toContain('fontSize is 99');
    expect(made.every((g) => g.gone)).toBe(true);
  });
  it('has the size that was asked, and says what is cut', async () => {
    const { r, app } = await collage({ fontSize: 130 });
    expect(app.size).toBe(130);
    expect(r.warning).toContain('left and the right edge');
  });
  it('is turned as the text was', async () => expect((await collage(null, 20)).app.now.turned).toBe(20));
});

describe('captions', () => {
  // Every word is 300 px wide at the studio's size, two pads of 40 beside them.
  const track = async (page: number, words: number, wide = 300, extra: Any = {}) => {
    const g: Any = { data: { id: 'c1', kind: 'captionTrack', captionTrackSpec: null }, visible: true, bounds: null }, patches: Any[] = [];
    const draw = () => { const s = g.data.captionTrackSpec, n = Math.min(words, s.typography.maxWordsPerLine), w = n * wide * (s.typography.fontSizeRatio / 0.046) + 80; g.bounds = { x: (page - w) / 2, width: w }; };
    const app: Any = {
      canvasSize: { width: page, height: 1920 }, _onFrameCallbacks: new Map([['pp-caption-c1', { originalFn: draw }]]),
      captions: {
        create: (a: Any) => { g.data.captionTrackSpec = { stylePreset: 'slot-roll', backgroundMode: 'none', typography: { fontSizeRatio: 0.046, maxWordsPerLine: 5 }, segments: a.segments }; return { group: g, id: 'c1', spec: g.data.captionTrackSpec }; },
        update: (_g: Any, p: Any) => { patches.push(p); const s = g.data.captionTrackSpec; g.data.captionTrackSpec = { ...s, ...p, typography: { ...s.typography, ...p.typography } }; return g.data.captionTrackSpec; },
      }, ...extra,
    };
    const r = await inPage(gen.generateCaptions({ action: 'create', segments: [{ start: 0, end: 2, text: 'words' }] }), { app, window: {}, paper: { project: { getItems: () => [g] } } });
    return { r, type: g.data.captionTrackSpec.typography };
  };
  it('take fewer words a line on a narrow page', async () => {
    const { r, type } = await track(1080, 5);
    expect(type).toEqual({ fontSizeRatio: 0.046, maxWordsPerLine: 3 });
    expect(r.warning).toBeUndefined();
  });
  it('take smaller letters for long words, and say what still does not fit', async () => {
    expect((await track(1080, 5, 600)).type.fontSizeRatio).toBeCloseTo(0.046 * 0.7, 5);
    expect((await track(1080, 5, 1200)).r.warning).toContain('ends are cut off');
  });
  it('stay as they are where they fit, on a wide page too', async () => {
    expect((await track(1080, 3)).type.maxWordsPerLine).toBe(5);
    expect((await track(1920, 5, 300)).type).toEqual({ fontSizeRatio: 0.046, maxWordsPerLine: 5 });
    expect((await track(1920, 5, 500)).type).toEqual({ fontSizeRatio: 0.046, maxWordsPerLine: 3 });
  });
});

describe('what a step of the history stopped', () => {
  const page = (on: boolean) => {
    const dead: Any = { name: 'flag', data: { id: 'item_1' }, isInserted: () => on, parent: null };
    const app: Any = {
      _initialized: new Set(['deformPresets', 'physicsWorld']), getItemById: () => ({ name: 'flag', data: { id: 'item_1' } }), itemRegistry: { get: () => null, getAll: () => [] },
      deformPresets: { _active: new Map([['item_1', { item: dead, presetName: 'wave', params: {} }]]) }, physicsWorld: { _bodies: new Map([['item_1', { item: dead }]]) },
      captureProjectDocument: () => ({ kind: 'pinepaper.project' }), animateItems: () => ({}),
    };
    const window: Any = { __ppMotions: [{ ids: ['item_1'], wrapped: false, opts: {}, group: dead }], __ppKept: [{ tool: 'pinepaper_physics', kind: 'physics', args: { action: 'init' } }, { tool: 'pinepaper_physics', kind: 'physics', args: { action: 'add_body', itemId: 'flag' } }] };
    return { app, window };
  };
  it('is not written into the file, and what goes on is', async () => {
    const saved = async (on: boolean) => { const p = page(on); return (await inPage(gen.generateCaptureProject('n'), p)).saved; };
    expect(await saved(false)).toEqual([]);
    expect(await saved(true)).toEqual(['physics', 'deforms', 'motions']);
  });
});

describe('a bold title', () => {
  it('loads the regular face too, which is the one the studio asks after', async () => {
    const asked: string[] = [];
    await inPageBody(emitEnsureFont('Poppins', 'bold'), { app: { checkFont: () => ({ available: true }) }, document: { fonts: { load: async (f: string) => { asked.push(f); } } } });
    expect(asked).toEqual(['700 16px "Poppins"', '16px "Poppins"']);
  });
});

describe('the manual', () => {
  const text = PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_text_style')!.description;
  it('says how wide handwriting is', () => expect(text).toContain('200 to 240 × scale px'));
});
