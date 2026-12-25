/**
 * A camera asked to look at an item by its name filmed the middle of the page and answered success; so did a shot list, which counted
 * the shots it had skipped, showed the empty space around the page in a wide shot, and was nearer than asked on every page narrower
 * than the studio's own window.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';
import { inPage } from '../helpers/in-page.js';

type Page = Record<string, unknown>;
type Shot = { subjects: unknown; framing: number };
const run = (code: string, app: Page): Page => inPage(code, { app, window: {} }) as Page;

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height, unite(o: { x: number; y: number; width: number; height: number }) {
  const l = Math.min(x, o.x), t = Math.min(y, o.y); return box(l, t, Math.max(x + width, o.x + o.width) - l, Math.max(y + height, o.y + o.height) - t);
} });
/** A page of 1280x720 in a studio window 1488 wide, whose director compiles for that window as the studio's does. */
const studio = (names: Record<string, ReturnType<typeof box>>, viewWidth = 1488) => {
  const all = Object.entries(names).map(([name, bounds], i) => ({ itemId: `item_${i + 1}`, item: { name: name.replace(/\*$/, ''), bounds, visible: true, data: { id: `item_${i + 1}` } } }));
  const relationRegistry = { _cameraAnimation: null as null | { params: { keyframes: Array<{ zoom: number }> } } };
  const app = {
    applied: [] as Shot[][], getCanvasSize: () => ({ width: 1280, height: 720 }), relationRegistry, itemRegistry: { getAll: () => all },
    getItemById: (id: string) => all.find((e) => e.itemId === id)?.item ?? null,
    applyDirectorShots(shots: Shot[]) {
      app.applied.push(shots);
      relationRegistry._cameraAnimation = { params: { keyframes: shots.map((s) => {
        const b = s.subjects === 'everything' ? box(0, 0, 1280, 720) : app.getItemById((s.subjects as string[])[0]!)!.bounds;
        return { zoom: viewWidth / Math.max(b.width / s.framing, b.height / s.framing * 1280 / 720) };
      }) } };
      return true;
    },
    autoDirectStory: (): Shot[] | null => null,
  };
  return app;
};
const zooms = (app: ReturnType<typeof studio>) => app.relationRegistry._cameraAnimation!.params.keyframes.map((k) => k.zoom);
const shots = (app: Page, list: Page[]) => run(codeGenerator.generateCameraDirector({ action: 'shots', shots: list } as never), app);

describe('a shot list', () => {
  it('finds its subjects by name, and says which shot it could not film', () => {
    const app = studio({ star: box(200, 100, 160, 90), cup: box(900, 400, 160, 160) });
    const r = shots(app, [{ subjects: ['star'] }, { subjects: ['moon'] }, { subjects: ['cup', 'nobody'] }]);
    expect(app.applied[0]!.map((s) => s.subjects)).toEqual([['item_1'], ['item_2']]);
    expect(r).toMatchObject({ success: true, shotCount: 2, skipped: [{ shot: 2, reason: 'no item is called "moon"' }], notFound: ['no item is called "nobody"'] });
    expect(shots(app, [{ subjects: ['moon'] }])).toMatchObject({ success: false, error: expect.stringContaining('moon') });
    expect(shots(app, [])).toMatchObject({ success: false });
    expect(shots(studio({ dot: box(0, 0, 9, 9), 'dot*': box(9, 9, 9, 9) }), [{ subjects: ['dot'] }])).toMatchObject({ success: false, error: expect.stringContaining('is the name of 2 items') });
  });
  it('never shows more than the page, and is as near as asked on it', () => {
    const app = studio({ star: box(200, 100, 160, 90), wall: box(0, 0, 1152, 300) });
    shots(app, [{ subjects: 'everything', framing: 'wide' }, { subjects: ['wall'], framing: 'wide' }, { subjects: ['star'], framing: 'tight' }]);
    expect(app.applied[0]!.map((s) => s.framing)).toEqual([1, 0.9, 0.8]);
    const [page, wall, star] = zooms(app);
    expect(page).toBe(1); expect(wall).toBeCloseTo(1, 3); expect(star).toBeCloseTo(1280 / (160 / 0.8), 2);
  });
  it('leaves a studio alone that already sizes its shots for the page', () => {
    const app = studio({ star: box(200, 100, 160, 90) }, 1280);
    shots(app, [{ subjects: ['star'], framing: 'tight' }, { subjects: 'everything' }]);
    expect(zooms(app)).toEqual([6.4, 1]);
  });
  it('takes a number up to 1 as a share of the frame, and one above it as a zoom', () => {
    const app = studio({ star: box(200, 100, 160, 90) });
    shots(app, [{ subjects: ['star'], framing: 0.5 }, { subjects: ['star'], framing: 2 }]);
    expect(zooms(app)[0]).toBeCloseTo(4, 2); expect(zooms(app)[1]).toBeCloseTo(2, 2);
  });
});

describe('a walkthrough of a page with one thing on it', () => {
  it('goes from the page to that thing, and an empty page has none', () => {
    const auto = (app: Page) => run(codeGenerator.generateCameraDirector({ action: 'auto' } as never), app);
    const app = studio({ star: box(200, 100, 160, 90) });
    expect(auto(app)).toMatchObject({ success: true, shotCount: 2 });
    expect(app.applied.at(-1)!.map((s) => s.subjects)).toEqual(['everything', ['item_1']]);
    expect(auto(studio({}))).toMatchObject({ success: false, error: expect.stringContaining('add content first') });
  });
});

describe('camera keys', () => {
  const call = async (app: Page, tool: string, args: Page) => {
    let out: Page | null = null;
    const controller = { connected: true, connect: async () => undefined, executeCode: async (code: string) => (code.includes('__ppEffectBefore') || out ? { success: true, result: { ok: false } } : { success: true, result: (out = run(code, app)) }) };
    await handleToolCall(tool, args, { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller } as never);
    return out!;
  };
  const page = () => { const app = studio({ star: box(200, 100, 160, 90), cup: box(900, 400, 160, 160) }) as ReturnType<typeof studio> & Page; const keys: Page[][] = []; app.camera = { animate: (k: Page[]) => { keys.push(k); return true; } }; return { app, keys }; };
  it('look at the item they name, a point, or an item with an offset', async () => {
    const { app, keys } = page();
    expect((await call(app, 'pinepaper_camera_animate', { keyframes: [{ time: 0, focus: [10, 20] }, { time: 1, focus: 'cup' }, { time: 2, focus: { item: 'star', offset: [0, 5] } }, { time: 3, focus: { x: 1, y: 2 } }] })).success).toBe(true);
    expect(keys[0]!.map((k) => k.focus)).toEqual([[10, 20], 'item_2', { item: 'item_1', offset: [0, 5] }, [1, 2]]);
  });
  it('are refused when nothing has that name', async () => {
    const { app, keys } = page();
    expect(await call(app, 'pinepaper_camera_animate', { keyframes: [{ time: 0, zoom: 1 }, { time: 1, focus: 'nobody' }] })).toMatchObject({ success: false, error: expect.stringContaining('no item is called "nobody"') });
    expect(keys).toEqual([]);
  });
  it('belong to the page: asked for on an item, they are still the camera', async () => {
    const { app } = page(); const added: unknown[][] = [];
    Object.assign(app, { _isKnownRelationEndpoint: () => true, historyManager: { saveState() {} }, addRelation: (...a: unknown[]) => { added.push(a); return true; } });
    expect(await call(app, 'pinepaper_add_relation', { sourceId: 'star', targetId: 'star', relationType: 'camera_animates', params: { duration: 2, keyframes: [{ time: 0, zoom: 1, focus: [640, 360] }, { time: 2, zoom: 3, focus: 'star' }] } })).toMatchObject({ success: true, sourceId: 'camera' });
    expect(added[0]!.slice(0, 3)).toEqual(['camera', 'camera', 'camera_animates']);
    expect((added[0]![3] as { keyframes: Page[] }).keyframes[1]!.focus).toBe('item_1');
  });
});
