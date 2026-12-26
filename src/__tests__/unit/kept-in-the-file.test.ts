/**
 * What a project file cannot hold is kept in it as the calls that made it (tools/kept.ts): falling bodies, a turning globe, an
 * uploaded clip, bent shapes and group motion were saved standing still or not at all, without a word.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { isKept, keptNote, madeBy, makeKeptAgain, rememberCallJs } from '../../tools/kept.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { inPage } from '../helpers/in-page.js';

type Page = Record<string, any>;
const js = (code: string, app: Page, window: Page): any => inPage(code, { app, window });
const ok = (result: Page) => ({ content: [{ type: 'text' as const, text: JSON.stringify({ success: true, result }) }] });
const no = (message: string) => ({ isError: true, content: [{ type: 'text' as const, text: JSON.stringify({ success: false, error: { message } }) }] });

describe('which calls are kept', () => {
  it('are those that make something the document lacks, and none that only reads', () => {
    for (const [tool, action] of [['pinepaper_physics', 'add_body'], ['pinepaper_globe', 'spin'], ['pinepaper_map_animation', 'animate_regions'], ['pinepaper_world3d', 'add_text3d'], ['pinepaper_media', 'upload_video'], ['pinepaper_rigging', 'auto_walk']]) expect(isKept(tool!, { action }), `${tool} ${action}`).toBe(true);
    for (const [tool, action] of [['pinepaper_physics', 'get_state'], ['pinepaper_world3d', 'list_meshes'], ['pinepaper_world3d', 'chunked_terrain_status'], ['pinepaper_world3d', 'raycast'], ['pinepaper_media', 'list'], ['pinepaper_map', 'export_config'], ['pinepaper_rigging', 'create_skeleton'], ['pinepaper_create_item', undefined]]) expect(isKept(tool!, action ? { action } : {}), `${tool} ${action}`).toBe(false);
    expect(isKept('pinepaper_create_grid', { animated: true })).toBe(true); expect(isKept('pinepaper_create_grid', {})).toBe(false);
  });
  it('knows every action of the 3D tool as one or the other', () => {
    const actions = ((PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_world3d')!.inputSchema as Page).properties.action.enum) as string[];
    // A new action that only reads must not be made again on opening; this is the list to look at when one is added.
    expect(actions.filter((a) => !isKept('pinepaper_world3d', { action: a }))).toEqual(['describe', 'list_actors', 'list_meshes', 'list_lights', 'list_materials', 'list_mesh_clips', 'get_nav_target', 'ground_height', 'raycast', 'world_to_canvas', 'canvas_to_ground', 'list_bodies', 'line_of_sight', 'list_constraints', 'constraint_types', 'get_node_matrix', 'get_node_position', 'list_lods', 'update_lods', 'chunked_terrain_status', 'list_instanced_meshes', 'xr_status', 'list_render_targets', 'list_render_passes', 'list_textures', 'list_shader_materials', 'get_portal_mask', 'list_world_capabilities']);
  });
  it('start over when their kind does, and keep no text of a length no file should have', () => {
    const w: Page = {};
    const add = (tool: string, args: Page, made?: string) => js(rememberCallJs(tool, args, made), {}, w);
    add('pinepaper_physics', { action: 'init' }); add('pinepaper_physics', { action: 'add_body', itemId: 'a' }); add('pinepaper_globe', { action: 'enable' });
    add('pinepaper_physics', { action: 'init', gravity: { x: 0, y: 1 } });
    expect(w.__ppKept.map((c: Page) => [c.kind, c.args.action])).toEqual([['map', 'enable'], ['physics', 'init']]);
    add('pinepaper_media', { action: 'upload_video', url: `data:video/mp4;base64,${'A'.repeat(1_600_000)}`, allowStaleBuild: true }, 'item_1');
    expect(w.__ppKept.at(-1)).toEqual({ tool: 'pinepaper_media', kind: 'media', tooLong: true });
  });
  it('remember what they made, where the thing has an id', () => {
    expect(madeBy('pinepaper_media', { media: { registryId: 'item_4' } })).toBe('item_4');
    expect(madeBy('pinepaper_map', { mapId: 'item_1' })).toBe('item_1');
    expect(madeBy('pinepaper_physics', { itemId: 'item_1' })).toBeUndefined();
  });
});

describe('a full save', () => {
  const item = (id: string, over: Page = {}) => ({ id, name: id, visible: true, bounds: { width: 10 }, data: { id }, ...over });
  const page = (over: Page = {}) => {
    const items = [item('item_1'), item('item_2')];
    return {
      _initialized: new Set<string>(over.has ?? []), itemRegistry: { getAll: () => items.map((it) => ({ itemId: it.data.id, item: it })), get: (id: string) => { const it = items.find((x) => x.data.id === id); return it && { item: it }; } },
      getItemById: (id: string) => items.find((x) => x.data.id === id) ?? null, captureProjectDocument: () => ({ kind: 'pinepaper.project', unserialized: over.unserialized ?? [] }), ...over.app,
    } as Page;
  };
  const save = async (app: Page, window: Page) => { const r = await js(codeGenerator.generateCaptureProject('n'), app, window); return { ...r, doc: JSON.parse(r.json) }; };

  it('holds bent shapes, the camera, components and the calls, and names what it cannot', async () => {
    const app = page({ has: ['deformPresets', 'physicsWorld'], unserialized: [{ kind: 'frameCallback', id: 'pp-physics-pushes' }, { kind: 'renderHook', id: 'mine' }], app: {
      deformPresets: { _active: new Map([['item_1', { presetName: 'wave', params: { amplitude: 0.4, _x: 1, f() {} }, stack: [{ presetName: 'inflate', params: { amplitude: 1 } }] }], ['item_9', { presetName: 'wave', params: {} }]]) },
      relationRegistry: { _cameraAnimation: { params: { duration: 2, keyframes: [{ time: 0, zoom: 1 }], _director: [{ subjects: 'everything' }], _startTime: 5 } } },
      _components: new Map([['cmp_1', { id: 'cmp_1', name: 'Card', json: '[]' }]]),
      textItemGroup: { children: [item('item_1'), { data: {}, visible: true, bounds: { width: 5 } }] },
    } });
    const window = { __ppKept: [{ tool: 'pinepaper_physics', kind: 'physics', args: { action: 'init' } }, { tool: 'pinepaper_physics', kind: 'physics', args: { action: 'add_body', itemId: 'item_2' } }, { tool: 'pinepaper_physics', kind: 'physics', args: { action: 'add_body', itemId: 'gone' } }],
      PinePaperAgent: { listMedia: () => [{ kind: 'video', registryId: 'item_7', name: 'beach.mp4' }] } };
    const r = await save(app, window);
    expect(r.doc.mcpKept.deforms).toEqual([{ id: 'item_1', layers: [['wave', { amplitude: 0.4 }], ['inflate', { amplitude: 1 }]] }]);
    expect(r.doc.mcpKept.camera).toEqual({ duration: 2, keyframes: [{ time: 0, zoom: 1 }], _director: [{ subjects: 'everything' }] });
    expect(r.doc.mcpKept.calls.map((c: Page) => c.args.itemId ?? c.args.action)).toEqual(['init', 'item_2']);
    expect(r.doc.mcpKept.components[0].id).toBe('cmp_1');
    expect(r.saved).toEqual(['physics', 'deforms', 'camera', 'components']);
    expect(r.unserialized).toEqual([{ kind: 'renderHook', id: 'mine' }]);
    expect(r.lost).toEqual(['the clip "beach.mp4" (its first picture stays)', '1 drawing that is no item (pinepaper_register_item makes one of each)']);
    expect(keptNote(r.saved, r.lost)).toMatchObject({ alsoSaved: expect.arrayContaining(['the camera move']), warning: expect.stringMatching(/^NOT in the file: the clip "beach\.mp4"/) });
  });
  it('is made with what falls and who walks where they set out, and leaves a walker where it had got to', async () => {
    const log: string[] = [], sk = { rootPosition: { x: 418, y: 300 }, bones: new Map(), renderedLimbs: true };
    const app = page({ has: ['physicsWorld', 'riggingSystem'], app: { physicsWorld: { _bodies: new Map([['item_1', {}]]), resetWorld: () => { log.push('start'); return true; } }, riggingSystem: { skeletons: new Map([['s1', sk]]) },
      captureProjectDocument: () => { log.push(`saved ${sk.rootPosition.x}`); return { kind: 'pinepaper.project' }; } } });
    const r = await save(app, { __ppKept: [{ tool: 'pinepaper_rigging', kind: 'rig', args: { action: 'auto_walk', skeletonId: 's1' }, home: { x: 300, y: 300 } }] });
    expect(log).toEqual(['start', 'saved 300']); expect(sk.rootPosition.x).toBe(418); expect(r.doc.mcpKept.limbs[0].home).toEqual({ x: 300, y: 300 });
  });
  it('has the files of small uploads in it where the studio can, waited for before anything is put at rest, and then names no loss', async () => {
    const log: string[] = [], clip = { kind: 'video', registryId: 'item_1', name: 'beach.mp4' };
    const app = (media: Page | undefined) => page({ has: ['physicsWorld'], app: { physicsWorld: { _bodies: new Map([['item_2', {}]]), resetWorld: () => { log.push('start'); return true; } },
      projectMediaReady: async () => { log.push('files'); }, exportProject: () => { log.push('saved'); return { kind: 'pinepaper.project', ...(media ? { media } : {}) }; } } });
    const window = () => ({ __ppKept: [{ tool: 'pinepaper_media', kind: 'media', tooLong: true }], PinePaperAgent: { listMedia: () => [clip] } });
    const inside = await save(app({ v1: { kind: 'video', text: 'AAAA' } }), window());
    expect(log).toEqual(['files', 'start', 'saved']); expect(inside.doc.media.v1.text).toBe('AAAA'); expect(inside.lost.join()).not.toContain('clip');
    expect((await save(app(undefined), window())).lost.join()).toContain('beach.mp4');
  });
  it('holds a bend that plays once also when it is over, and no other that is off', async () => {
    const one = item('item_1'), two = item('item_2');
    const r = await save(page({ has: ['deformPresets'], app: { deformPresets: { _active: new Map(), _attachedSpecs: new Map([['item_1', { item: one, presetName: 'wave', params: { phase: 'once', loop: false } }], ['item_2', { item: two, presetName: 'wave', params: { phase: 'sin' } }]]) } } }), {});
    expect(r.doc.mcpKept.deforms).toEqual([{ id: 'item_1', layers: [['wave', { phase: 'once', loop: false }]] }]);
  });
  it('writes nothing beside a document that holds everything', async () => {
    const r = await save(page(), {});
    expect(r.doc).not.toHaveProperty('mcpKept'); expect(r.saved).toEqual([]); expect(keptNote(r.saved, r.lost)).toEqual({});
  });
  it('puts a group in motion back in its place while it is saved, and sets it going again', async () => {
    const log: string[] = [];
    const kids = [item('item_1'), item('item_2')];
    const parent = { children: [] as unknown[], insertChildren: (_at: number, k: unknown[]) => { log.push(`back ${k.length}`); } };
    const group = { parent, index: 3, children: kids, remove: () => { log.push('group gone'); } };
    const app = page({ app: { animateItems: async (ids: string[], opts: Page) => { log.push(`again ${ids} ${opts.animation}`); return { stop() {}, target: group }; }, captureProjectDocument: () => { log.push('saved'); return { kind: 'pinepaper.project' }; } } });
    const window = { __ppMotions: [{ ids: ['item_1', 'item_2'], wrapped: true, opts: { animation: 'bounce' }, stop: () => log.push('stopped'), group }] };
    const r = await save(app, window);
    expect(log).toEqual(['stopped', 'back 2', 'group gone', 'saved', 'again item_1,item_2 bounce']);
    expect(r.doc.mcpKept.motions).toEqual([{ ids: ['item_1', 'item_2'], wrapped: true, opts: { animation: 'bounce' } }]);
  });
});

describe('opening the file', () => {
  const file = (mcpKept: unknown) => JSON.stringify({ kind: 'pinepaper.project', mcpKept });
  const open = async (kept: unknown, answer: (tool: string, args: Page) => ReturnType<typeof ok> | ReturnType<typeof no> = () => ok({}), already: string[] = []) => {
    const calls: Array<[string, Page]> = [], codes: string[] = [];
    const r = await makeKeptAgain(file(kept), async (tool, args) => { calls.push([tool, args]); return answer(tool, args) as never; }, async (code) => { codes.push(code); return code.includes('kinds: out') ? { success: true, kinds: already } : { success: true, made: [], failed: [] }; });
    return { r, calls, codes };
  };
  const call = (tool: string, args: Page, made?: string) => ({ tool, args, ...(made ? { made } : {}) });

  it('makes the calls again, each kind in its turn, and lets what was made take the place of the still one', async () => {
    const { r, calls, codes } = await open({ calls: [call('pinepaper_media', { action: 'upload_video', url: 'a.mp4' }, 'item_3'), call('pinepaper_physics', { action: 'init' }), call('pinepaper_media', { action: 'set_playback_rate', id: 'item_3', rate: 2 })] },
      (tool, args) => ok(tool === 'pinepaper_media' && args.action === 'upload_video' ? { media: { registryId: 'item_8' } } : {}));
    expect(calls.map(([t, a]) => `${t.slice(10)} ${a.action}`)).toEqual(['physics init', 'media upload_video', 'media set_playback_rate']);
    expect(codes.some((c) => c.includes('repointEntry("item_3"'))).toBe(true);
    expect(r).toEqual({ madeAgain: ['falling and colliding bodies', 'uploaded clips and sounds'], warnings: [] });
  });
  it('makes no call that is not one of these, whatever the file says', async () => {
    const { calls } = await open({ calls: [call('pinepaper_execute_custom_code', { code: 'alert(1)' }), call('pinepaper_agent_export', { outputPath: '../x' }), call('pinepaper_media', { action: 'list' }), { tool: 'pinepaper_physics' }, 'x', null] });
    expect(calls).toEqual([]);
  });
  it('leaves alone what the studio brought back by itself', async () => {
    const { r, calls } = await open({ calls: [call('pinepaper_physics', { action: 'init' })] }, undefined, ['physics']);
    expect(calls).toEqual([]); expect(r.madeAgain).toEqual(['falling and colliding bodies']);
  });
  it('uploads again only the clips whose file the studio did not have, with their trim', async () => {
    const calls: Array<[string, Page]> = [], up = (n: string, id: string) => call('pinepaper_media', { action: 'upload_video', url: n }, id), trim = (id: string) => call('pinepaper_media', { action: 'set_clip', id, inPoint: 1 });
    const run = async (files: string[]) => { calls.length = 0; return makeKeptAgain(file({ calls: [up('small.mp4', 'item_1'), up('large.mp4', 'item_2'), trim('item_1'), trim('item_2')] }), async (tool, args) => { calls.push([tool, args]); return ok({ media: { registryId: 'item_9' } }) as never; }, async (code) => (code.includes('kinds: out') ? { success: true, kinds: [], files } : { success: true, made: [], failed: [] })); };
    expect((await run(['item_1'])).madeAgain).toEqual(['uploaded clips and sounds']); expect(calls.map(([, a]) => a.url ?? a.id)).toEqual(['large.mp4', 'item_2']);
    await run(['item_1', 'item_2']); expect(calls).toEqual([]);
    await run([]); expect(calls).toHaveLength(4);
  });
  it('says what could not be made again, and does not trim a clip that is not there', async () => {
    const { r, calls } = await open({ calls: [call('pinepaper_media', { action: 'upload_video', url: 'gone.mp4' }, 'item_3'), call('pinepaper_media', { action: 'set_clip', id: 'item_3', inPoint: 1, outPoint: 2 })] }, () => no('no file gone.mp4'));
    expect(calls).toHaveLength(1); expect(r).toEqual({ warnings: ['uploaded clips and sounds: not made again (no file gone.mp4)'] });
  });
  it('puts a walker back to its start where the studio drew its limbs by itself, and gives "once" our way there and back', async () => {
    const kept = { limbs: [{ skeletonId: 's1', style: {}, bones: {}, home: { x: 300, y: 310 } }], deforms: [{ id: 'item_1', layers: [['wave', { phase: 'once' }]] }] };
    const code = (await open(kept)).codes.at(-1)!, sk = { rootPosition: { x: 418, y: 300 }, renderedLimbs: true, _distanceTraveled: 118 }, phases: Array<[string, (t: number, f: number) => number]> = [], bent: unknown[] = [];
    const flag = { id: 7, data: { id: 'item_1' }, className: 'Raster', matrix: {} };
    await js(code, { itemRegistry: { get: () => ({ item: flag }) }, _initialized: new Set(['deformPresets', 'riggingSystem']), riggingSystem: { skeletons: new Map([['s1', sk]]) },
      deformPresets: { _active: new Map(), registerPhase: (n: string, f: (t: number, f: number) => number) => { phases.push([n, f]); }, apply: (_i: unknown, name: string) => { bent.push(name); return true; } } } as Page, {});
    expect(sk).toMatchObject({ rootPosition: { x: 300, y: 310 }, _distanceTraveled: 0 });
    expect(bent).toEqual(['wave']); expect(phases[0]![0]).toBe('once'); expect(phases[0]![1](0.5, 1)).toBeCloseTo(0.9999, 3); expect(phases[0]![1](0.98, 1)).toBeLessThan(0.1); expect(phases[0]![1](1, 1)).toBe(1);
  });
  it('keeps which mesh wears a shared material, for a studio that builds the world by itself', async () => {
    const world = { meshes: [{ id: 'text_1', material: 'gold', ownSurface: { roughness: 0.2 } }, { id: 'cube_1' }] };
    const app = { _initialized: new Set(), itemRegistry: { getAll: () => [], get: () => null }, getItemById: () => null, captureProjectDocument: () => ({ kind: 'pinepaper.project' }), _world3d: world } as Page;
    const doc = JSON.parse((await js(codeGenerator.generateCaptureProject('n'), app, { __ppKept: [call('pinepaper_world3d', { action: 'create' })].map((c) => ({ ...c, kind: 'world3d' })) })).json);
    expect(doc.mcpKept.wears).toEqual([{ mesh: 'text_1', material: 'gold', own: { roughness: 0.2 } }]);
    const code = (await open(doc.mcpKept, undefined, ['world3d'])).codes.find((c) => c.includes('kept.wears'))!, fresh = { meshes: [{ id: 'text_1' }, { id: 'cube_1' }] as Page[] };
    await js(code, { _initialized: new Set(), _world3d: fresh }, {});
    expect(fresh.meshes).toEqual([{ id: 'text_1', material: 'gold', ownSurface: { roughness: 0.2 } }, { id: 'cube_1' }]);
  });
  it('answers nothing for a file without any of it', async () => {
    expect(await makeKeptAgain(JSON.stringify({ kind: 'pinepaper.project' }), async () => ok({}) as never, async () => { throw new Error('asked for nothing'); })).toEqual({ warnings: [] });
  });
});

describe('a page that is emptied', () => {
  it('forgets the calls of the scene before', () => {
    for (const code of [codeGenerator.generateClearCanvas(), codeGenerator.generateLoadProject(true), codeGenerator.generateAgentReset({} as never)]) expect(code).toContain('window.__ppKept = []');
  });
});
