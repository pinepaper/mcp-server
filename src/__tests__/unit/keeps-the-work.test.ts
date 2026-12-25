/**
 * Calls that lost a person's work and answered success: a new order of two scenes deleted the others, a batch of pictures was one
 * file written over and over, an item taken out of the selection was deleted with it, closing the browser or connecting another way
 * emptied the page without a word, and a Lottie export moved every item of the open scene onto one spot.
 */
import { afterEach, beforeEach, describe, it, expect } from 'bun:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { codeGenerator } from '../../types/code-generator.js';
import { rowFileNames } from '../../tools/handlers.js';
import { holdOpenScene, keepHeldScene, putHeldSceneBack } from '../../tools/handlers/export.js';
import { inPage } from '../helpers/in-page.js';

type Page = Record<string, unknown>;
type Reply = Record<string, unknown>;
const run = (code: string, app: Page): Promise<Reply> => Promise.resolve(inPage(code, { app, window: {} }) as Reply);

describe('saved scenes', () => {
  /** The studio's scene manager as it answers today: false for a scene it lacks, and only the named scenes kept by a new order. */
  const manager = () => {
    const scenes = new Map([['scene_1', { name: 'Intro' }], ['scene_2', { name: 'Middle' }], ['scene_3', { name: 'End' }], ['scene_4', { name: 'End' }]]);
    const m = {
      scenes, sceneChain: [] as unknown[], loaded: [] as string[],
      listScenes: () => [...m.scenes].map(([id, s]) => ({ id, name: s.name })),
      reorderScenes(ids: string[]) { m.scenes = new Map(ids.map((id) => [id, m.scenes.get(id)!])); return true; },
      loadScene: async (id: string) => { if (!m.scenes.has(id)) return false; m.loaded.push(id); return true; },
      deleteScene: (id: string) => m.scenes.delete(id),
      renameScene: (id: string, name: string) => { if (!m.scenes.has(id)) return false; m.scenes.get(id)!.name = name; return true; },
      createChain: (ids: string[]) => { m.sceneChain = ids; },
    };
    return m;
  };
  const scenes = (sceneManager: ReturnType<typeof manager>, input: Page) => run(codeGenerator.generateManageScenes(input as never), { sceneManager });

  it('that a new order does not name are kept, at the end', async () => {
    const m = manager();
    expect(await scenes(m, { action: 'reorder', sceneIds: ['scene_3', 'Intro', 'scene_3'] })).toMatchObject({ success: true, order: ['scene_3', 'scene_1', 'scene_2', 'scene_4'], note: expect.stringContaining('scene_2, scene_4') });
    expect([...m.scenes.keys()]).toEqual(['scene_3', 'scene_1', 'scene_2', 'scene_4']);
  });
  it('that nobody saved are refused by name, with the ones there are', async () => {
    const m = manager();
    for (const input of [{ action: 'load', sceneId: 'scene_9' }, { action: 'delete', sceneId: 'scene_9' }, { action: 'rename', sceneId: 'scene_9', name: 'x' }, { action: 'duplicate', sceneId: 'scene_9' }, { action: 'reorder', sceneIds: ['scene_1', 'scene_9'] }, { action: 'info', sceneId: 'scene_9' }]) {
      const r = await scenes(m, input);
      expect(r, input.action).toMatchObject({ success: false, error: expect.stringMatching(/no saved scene scene_9\. Saved: scene_1 \(Intro\)/) });
    }
    expect(await scenes(m, { action: 'load' })).toMatchObject({ success: false, error: expect.stringContaining('load needs sceneId') });
    expect(m.scenes.size).toBe(4);
  });
  it('are found by the name one of them has, and not by a name two have', async () => {
    const m = manager();
    expect(await scenes(m, { action: 'load', sceneId: 'Middle' })).toMatchObject({ success: true, sceneId: 'scene_2' });
    expect(await scenes(m, { action: 'delete', sceneId: 'End' })).toMatchObject({ success: false });
    expect(m.loaded).toEqual(['scene_2']); expect(m.scenes.size).toBe(4);
  });
  it('say when a film would still be of the whole chain', async () => {
    const m = manager();
    expect(await scenes(m, { action: 'load', sceneId: 'scene_2' })).not.toHaveProperty('note');
    m.sceneChain = ['scene_1', 'scene_2'];
    expect(String((await scenes(m, { action: 'load', sceneId: 'scene_2' })).note)).toMatch(/chain of 2 scenes is set.*create_chain.*scene_2/);
  });
});

describe('a batch of pictures', () => {
  it('gives every row a file of its own', () => {
    const names = (rows: Array<{ id?: string }>, path: unknown) => { const f = rowFileNames(rows, path); return f && rows.map((_, i) => f(i)); };
    expect(names([{ id: 'en' }, { id: 'de' }, {}], 'out/card.png')).toEqual(['out/card-en.png', 'out/card-de.png', 'out/card-3.png']);
    // Two rows with one id, ids that differ only in case, and an id that is no file name.
    expect(names([{ id: 'a' }, { id: 'a' }, { id: 'A' }, { id: '../été 24' }], 'card')).toEqual(['card-1', 'card-2', 'card-3', 'card-été-24']);
    expect(names([{ id: '--.a.-' }, { id: '...' }], 'card.png')).toEqual(['card-a.png', 'card-2.png']);
    // An id of nothing but dashes, however long, costs no more than its length.
    const t0 = performance.now(); names([{ id: `${'-'.repeat(200_000)}x${'-'.repeat(200_000)}y` }, {}], 'card.png'); expect(performance.now() - t0).toBeLessThan(400);
    expect(names([{ id: 'en' }], 'card.png')).toBeNull();
    expect(names([{ id: 'en' }, { id: 'de' }], undefined)).toBeNull();
  });
});

describe('the selection', () => {
  const page = () => {
    const items = ['a', 'b', 'c'].map((name, i) => ({ name, selected: false, data: { id: `item_${i + 1}` } }));
    const app = {
      selectedItems: [] as typeof items, itemRegistry: { get: (id: string) => { const item = items.find((x) => x.data.id === id); return item ? { item } : undefined; }, getAll: () => items.map((item) => ({ itemId: item.data.id, item })) },
      getItemById: (ref: string) => items.find((x) => x.data.id === ref || x.name === ref) ?? null,
      deselectAll() { app.selectedItems = []; }, select(item: (typeof items)[number]) { if (typeof item === 'string') return; if (!app.selectedItems.includes(item)) app.selectedItems.push(item); item.selected = true; },
      getSelectedItems: () => app.selectedItems, isItemLocked: (item: { name: string }) => item.name === 'c', updateSelectionVisuals() {},
    };
    return app;
  };
  const select = (app: Page, input: Page) => run(codeGenerator.generateSelection({ action: 'select', ...input } as never), app);
  it('takes names, leaves a locked item alone, and names what it did not find', async () => {
    const app = page();
    expect(await select(app, { itemIds: ['a', 'b', 'c', 'nobody'] })).toMatchObject({ success: true, selected: ['item_1', 'item_2'], notFound: ['nobody'], locked: ['c'] });
    expect(await select(app, { itemIds: ['nobody'] })).toMatchObject({ success: false, error: expect.stringContaining('nobody') });
  });
  it('lets go of an item, so that deleting the rest leaves it', async () => {
    const app = page();
    await select(app, { itemIds: ['a', 'b'] });
    expect(await select(app, { mode: 'remove', itemIds: ['b'] })).toMatchObject({ success: true, selected: ['item_1'], removed: ['b'] });
    expect(app.selectedItems.map((i) => i.name)).toEqual(['a']);
  });
  it('is made of the item itself when it is put in front', async () => {
    const app = { ...page(), bringToFront() {} };
    expect((await run(codeGenerator.generateArrange({ action: 'front', itemId: 'b' } as never), app)).success).toBe(true);
    expect(app.selectedItems.map((i) => i.name)).toEqual(['b']);
  });
});

describe('a Lottie export', () => {
  it('lets the studio tell the items apart, and leaves the registry as it was', async () => {
    let seen: unknown[] = [];
    class Registry { getAll() { return [{ itemId: 'item_1' }, { itemId: 'item_2' }]; } }
    const itemRegistry = new Registry();
    const app = { itemRegistry, exportLottie: async () => { seen = itemRegistry.getAll().map((e) => (e as { id?: string }).id); return { layers: [] }; } };
    expect((await run(codeGenerator.generateInterchange({ action: 'export_lottie' } as never), app)).success).toBe(true);
    expect(seen).toEqual(['item_1', 'item_2']);
    expect(itemRegistry.getAll()).toEqual([{ itemId: 'item_1' }, { itemId: 'item_2' }]);
    expect(Object.prototype.hasOwnProperty.call(itemRegistry, 'getAll')).toBe(false);
  });
});

describe('a page whose browser closes', () => {
  let dir: string; let was: string | undefined;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pp-held-')); was = process.env.PINEPAPER_EXPORT_DIR; process.env.PINEPAPER_EXPORT_DIR = dir; });
  afterEach(() => { if (was === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = was; rmSync(dir, { recursive: true, force: true }); });
  const studio = (open: boolean, json: string | null = '{"kind":"pinepaper.project"}') => {
    const loaded: string[] = [];
    return { loaded, executeCode: async (code: string, _shot?: boolean, o?: { stage?: Record<string, string> }) => {
      if (code.includes('listRenderHooks().length')) return { success: true, result: { success: true, open, items: 2 } };
      if (code.includes('captureProjectDocument')) return { success: true, result: json === null ? { success: false, error: 'x' } : { success: true, json, unserialized: [] } };
      loaded.push(o?.stage?.projectDoc ?? ''); return { success: true, result: { success: true } };
    } };
  };
  it('is kept in a file that is named, or carried over', async () => {
    const s = studio(true), held = await holdOpenScene(s as never);
    expect(held).toEqual({ items: 2, json: '{"kind":"pinepaper.project"}', lost: [] });
    const said = await keepHeldScene(held!);
    expect(said).toMatch(/2 items on it, kept in .*scene-before-closing-\d+\.json: pinepaper_import_scene/);
    expect(readFileSync(join(dir, readdirSync(dir)[0]!), 'utf8')).toBe('{"kind":"pinepaper.project"}');
    expect(await putHeldSceneBack(s as never, held!)).toBe(true);
    expect(s.loaded).toEqual(['{"kind":"pinepaper.project"}']);
  });
  it('is not spoken of when nothing was on it, and said to be gone when it could not be saved', async () => {
    expect(await holdOpenScene(studio(false) as never)).toBeNull();
    expect(await keepHeldScene((await holdOpenScene(studio(true, null) as never))!)).toContain('could not be saved');
    expect(readdirSync(dir)).toEqual([]);
  });
});
