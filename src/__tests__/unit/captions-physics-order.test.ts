/** Captions, pushes and beats that used to be lost between a call and the film. The page code runs on small stand-ins. */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

type Any = Record<string, any>;
const run = async (code: string, app: Any, window: Any = {}): Promise<Any> => new Function('app', 'window', `return ${code.replace(/^\s*(\/\/[^\n]*\n\s*)*/, '')}`)(app, window);

describe('caption tracks', () => {
  const spec = () => ({ stylePreset: 'editorial-sticker', placement: { mode: 'auto-avoid' }, segments: [{ start: 0.5, end: 1.25, text: 'Hello' }, { start: 1.3, end: 1.9, text: 'Again' }] });
  const studio = () => {
    const g: Any = { name: 'Captions', data: { id: 'caption_9', registryId: 'item_1', kind: 'captionTrack', captionTrackSpec: spec() } };
    let rows: Any[] = [{ id: 'item_1', item: g }];
    const updates: Any[] = [];
    const app: Any = {
      itemRegistry: { getAll: () => rows, get: (id: string) => rows.find((r) => r.id === id), unregister: (id: string) => { rows = rows.filter((r) => r.id !== id); } },
      deleteItem: (x: unknown) => x === g,
      // As the live one: nothing found, and only a group or a registry id is taken.
      captions: { list: () => [], update: async (x: Any, patch: Any) => { if (x !== g) return null; updates.push(patch); if (patch.placement) g.data.captionTrackSpec.placement = patch.placement; return g.data.captionTrackSpec; } },
      loadProjectDocument: () => ({ ok: true, warnings: ["1 per-frame drawing function(s) were not saved: 'pp-caption-caption_9'"], meta: { unserialized: [{ kind: 'frameCallback', id: 'pp-caption-caption_9' }] } }),
    };
    return { app, updates, rows: () => rows };
  };
  const cap = (a: Any) => codeGenerator.generateCaptions(a as never);
  it('are listed and exported although the studio lists none', async () => {
    const { app } = studio();
    expect((await run(cap({ action: 'list' }), app)).ids).toEqual(['caption_9']);
    expect((await run(cap({ action: 'export_srt' }), app)).srt).toBe('1\n00:00:00,500 --> 00:00:01,250\nHello\n\n2\n00:00:01,300 --> 00:00:01,900\nAgain\n');
    const out = await run(codeGenerator.generateAgentExport({ format: 'vtt', duration: 3 } as never), app);
    expect(out.cues).toBe(2);
    expect(out.data).toContain('00:00:01.300 --> 00:00:01.900\nAgain');
  });
  for (const ref of ['caption_9', 'item_1', 'Captions']) it(`one is changed and removed as ${ref}`, async () => {
    const { app, updates, rows } = studio();
    expect((await run(cap({ action: 'update_placement', itemId: ref, placement: { mode: 'top' } }), app)).success).toBe(true);
    expect(updates[0]).toEqual({ placement: { mode: 'top-safe' } });
    expect((await run(cap({ action: 'remove', itemId: ref }), app)).success).toBe(true);
    expect(rows()).toEqual([]);
  });
  it('removing one that is not there, or naming none, removes nothing', async () => {
    const { app, rows } = studio();
    expect((await run(cap({ action: 'remove', itemId: 'x' }), app)).error).toContain('caption_9');
    expect((await run(cap({ action: 'remove' }), app)).success).toBe(false);
    expect(rows().length).toBe(1);
  });
  it('come back drawn when a scene is opened, and are not called missing', async () => {
    const { app, updates } = studio();
    const r = await run(codeGenerator.generateLoadProject(true), app, { __ppStage: { projectDoc: '{"kind":"pinepaper.project"}' } });
    expect(updates).toEqual([{}]);
    expect(r).toMatchObject({ success: true, captionTracks: 1, warnings: [], meta: { unserialized: [] } });
  });
  it('a studio that lists them still has them drawn again', async () => {
    const { app, updates } = studio(); app.captions.list = () => [1];
    await run(codeGenerator.generateLoadProject(true), app, { __ppStage: { projectDoc: '{"kind":"pinepaper.project"}' } });
    expect(updates).toEqual([{}]);
  });
});

describe('physics', () => {
  const world = () => {
    const log: string[] = []; const added: Any[] = []; let frame: (e: Any) => void = () => {};
    const app: Any = {
      addOnFrameCallback: (id: string, fn: typeof frame) => { log.push('callback ' + id); frame = fn; },
      getItemById: () => ({}),
      physicsWorld: { init: () => log.push('init'), addBody: (id: string, c: Any) => { added.push(c); return true; }, removeBody() {}, getBodyState: (id: string) => (id === 'gone' ? null : {}), _worldTime: undefined, resetWorld() { app.physicsWorld._worldTime = 0; return log.push('reset'); },
        setVelocity: (id: string, v: Any) => log.push(`v ${v.x}`), applyImpulse: (id: string, v: Any) => log.push(`i ${v.x}`), applyForce() {} },
    };
    const win: Any = {};
    return { log, added, tell: (a: Any) => run(codeGenerator.generatePhysics(a as never), app, win), world: app.physicsWorld, at: (t?: number) => { frame(t === undefined ? {} : { sceneTime: t }); if (t !== undefined) app.physicsWorld._worldTime = t; } };
  };
  it('a push is given again at the start of every film', async () => {
    const w = world();
    await w.tell({ action: 'init' }); await w.tell({ action: 'add_body', itemId: 'b' });
    await w.tell({ action: 'set_velocity', itemId: 'b', velocity: { x: 1, y: 0 } });
    await w.tell({ action: 'set_velocity', itemId: 'b', velocity: { x: 2, y: 0 } });
    await w.tell({ action: 'apply_impulse', itemId: 'b', impulse: { x: 3, y: 0 } });
    expect(w.log.slice(0, 2)).toEqual(['callback pp-physics-pushes', 'init']);
    w.log.length = 0;
    w.at(); w.at(0); w.at(1 / 30);
    expect(w.log.slice(-3)).toEqual(['reset', 'v 2', 'i 3']);
    w.log.length = 0; w.at(2 / 30); w.at(3 / 30);
    expect(w.log).toEqual([]);
    w.at(0);
    expect(w.log).toEqual(['reset', 'v 2', 'i 3']);
    await w.tell({ action: 'remove_body', itemId: 'b' }); w.log.length = 0; w.at(0);
    expect(w.log).toEqual([]);
  });
  it('a reset between two frames at the start does not lose the push', async () => {
    const w = world();
    await w.tell({ action: 'init' }); await w.tell({ action: 'set_velocity', itemId: 'b', velocity: { x: 2, y: 0 } });
    w.at(0); w.world._worldTime = 0.5; w.log.length = 0;
    w.world.resetWorld(); w.at(0);
    expect(w.log).toEqual(['reset', 'reset', 'v 2']);
    w.world._worldTime = 1 / 30; w.log.length = 0; w.at(1 / 30);
    expect(w.log).toEqual([]);
  });
  it('a force is given as the impulse it comes to, so it cannot add up', async () => {
    const w = world(); await w.tell({ action: 'init' }); w.log.length = 0;
    await w.tell({ action: 'apply_force', itemId: 'b', force: { x: 600, y: 0 } });
    expect(w.log).toEqual(['i 10']);
  });
  it('a body is always given its type, and a push without a body is refused', async () => {
    const w = world(); await w.tell({ action: 'add_body', itemId: 'b' });
    expect(w.added).toEqual([{ type: 'dynamic' }]);
    expect((await w.tell({ action: 'set_velocity', itemId: 'gone', velocity: { x: 1, y: 1 } })).success).toBe(false);
  });
});

describe('beats sent in any order', () => {
  const stage = () => {
    const it1: Any = { position: { x: 200, y: 500 }, bounds: { width: 80, height: 80 }, scaling: { x: 1, y: 1 }, rotation: 0, data: {} };
    const app: Any = {
      getItemById: () => it1, getCanvasSize: () => ({ width: 1280, height: 720 }),
      poseAt: () => ({ x: 200, y: 500, width: 80, height: 80, scaleX: 1, scaleY: 1, rotation: 0 }),
      addAnimation: (_: string, keys: Any[]) => {
        const by = new Map<number, Any>((it1.data.keyframes ?? []).map((k: Any) => [k.time, k]));
        keys.forEach((k) => by.set(k.time, { ...k, properties: { ...by.get(k.time)?.properties, ...k.properties } }));
        it1.data.keyframes = [...by.values()].sort((a, b) => a.time - b.time);
      },
    };
    return { it1, act: (beats: Any[], more: Any = {}) => run(codeGenerator.generateChoreograph({ itemId: 'a', beats, ...more } as never), app) };
  };
  const A = { at: 0, verb: 'hop', to: [500, 500] }, B = { at: 1.2, verb: 'roll', to: [800, 500] };
  it('an earlier beat added later gives the track one call gives', async () => {
    const one = stage(); await one.act([A, B]);
    const two = stage(); await two.act([B]); const r = await two.act([A], { onOverlap: 'refuse' });
    expect(two.it1.data.keyframes).toEqual(one.it1.data.keyframes);
    expect(r.replanned).toContain('1 earlier beat');
    expect(r.warnings).toBeUndefined();
  });
  it('a track keyed by hand since is not planned again, and other keys stay', async () => {
    const s = stage(); await s.act([B]); s.it1.data.keyframes.push({ time: 3, properties: { x: 10, y: 10 } });
    const r = await s.act([A]);
    expect(r.replanned).toBeUndefined();
    expect(JSON.stringify(r.warnings)).toContain('slides back');
    const c = stage(); c.it1.data.keyframes = [{ time: 0.5, properties: { fillColor: 'red' } }]; await c.act([B]); await c.act([A]);
    expect(c.it1.data.keyframes.some((k: Any) => k.properties.fillColor === 'red')).toBe(true);
  });
});
