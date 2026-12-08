/**
 * The studio's pro-studio pieces: world look and simulations on pinepaper_world3d, and the craft engine and
 * technical drawings on pinepaper_pro_studio. Run against a stand-in studio that answers the way the studio does.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { World3DInputSchema, ProStudioInputSchema } from '../../types/schemas.js';

const exec = (code: string, app: Record<string, unknown>, paper: unknown = {}) =>
  new Function('app', 'paper', code.replace('(function()', 'return (function()').replace('(async function()', 'return (async function()'))(app, paper);
const world = (input: Record<string, unknown>, app: Record<string, unknown>) =>
  exec(codeGenerator.generateWorld3D(World3DInputSchema.parse(input) as never), app);
const pro = (input: Record<string, unknown>, app: Record<string, unknown>, paper?: unknown) =>
  exec(codeGenerator.generateProStudio(ProStudioInputSchema.parse(input) as never), app, paper);

describe('world look and simulations', () => {
  it('passes the spec through and makes the reply JSON-sized', () => {
    const calls: unknown[] = [];
    const app = { _world3d: {}, addWorldCloth: (s: unknown) => { calls.push(s); return { ok: true, id: 'cloth_1', positions: new Float32Array(300), canvas: { className: 'Raster' }, body: { pos: new Float32Array(9) }, f() {} }; } };
    const r = world({ action: 'add_cloth', simulation: { width: 2, proceduralMaterial: 'silk_weave' } }, app);
    expect(calls).toEqual([{ width: 2, proceduralMaterial: 'silk_weave' }]);
    expect(r).toEqual({ success: true, action: 'add_cloth', ok: true, id: 'cloth_1', positions: { length: 300 } });
  });

  it("returns the studio's refusal, or what it threw, as the error", () => {
    expect(world({ action: 'add_thermal_mesh', simulation: {} }, { _world3d: {}, addWorldThermalMesh: () => ({ ok: false, errors: ['graph: no output'] }) }))
      .toEqual({ success: false, error: 'graph: no output' });
    expect(world({ action: 'set_post_fx', postFx: { bloom: 0.4 } }, { _world3d: {}, setWorldPostFX: () => { throw new Error('bad'); } }))
      .toEqual({ success: false, error: 'bad' });
  });

  it("sends false for 'none', and needs a world first", () => {
    const seen: unknown[] = [];
    world({ action: 'set_env_map', envMap: 'none' }, { _world3d: {}, setWorldEnvMap: (s: unknown) => { seen.push(s); return { ok: true, preset: 'none' }; } });
    expect(seen).toEqual([false]);
    expect(world({ action: 'add_gas', simulation: {} }, { _world3d: null, addWorldGasSimulation: () => ({ ok: true }) }).error).toContain('no 3D world');
    expect(world({ action: 'add_gas', simulation: {} }, { _world3d: {} }).error).toContain('older than this tool');
  });

  it('registers a blueprint overlay as an item', () => {
    const reg: unknown[][] = [];
    const root = { name: 'blueprintOverlay' };
    const app = { _world3d: {}, createBlueprintOverlay: () => ({ root, calloutNodes: new Map([['a', 1], ['b', 2]]) }), registerItem: (...a: unknown[]) => { reg.push(a); return 'item_9'; } };
    expect(world({ action: 'blueprint_overlay', overlay: { theme: 'blueprint_cyan', callouts: [{ point: [0, 1, 0], label: 'A' }] } }, app)).toEqual({ success: true, itemId: 'item_9' });
    expect(reg[0][0]).toBe(root);
  });

  it('a baked material reports its size and uniforms, not its pixels', () => {
    const app = { createProceduralPBRMaterial: () => ({ preset: 'walnut_wood', map: { width: 512, height: 512, data: new Uint8Array(8) }, uniforms: { roughness: 0.6 } }) };
    const r = world({ action: 'procedural_material', materialPreset: 'walnut_wood' }, app);
    expect(r.map).toEqual({ width: 512, height: 512 });
    expect(r.uniforms).toEqual({ roughness: 0.6 });
    expect(JSON.stringify(r)).not.toContain('data');
  });

  it('the schema asks for what each action needs', () => {
    const ok = (v: Record<string, unknown>) => World3DInputSchema.safeParse(v).success;
    expect(ok({ action: 'set_env_map' })).toBe(false);
    expect(ok({ action: 'set_env_map', envMap: false })).toBe(true);
    expect(ok({ action: 'set_env_map', envMap: 'disco' })).toBe(false);
    expect(ok({ action: 'add_collider', collider: { min: [0, 0, 0], max: [1, 1, 1] } })).toBe(true);
    expect(ok({ action: 'add_collider', collider: { min: [0, 0], max: [1, 1, 1] } })).toBe(false);
    expect(ok({ action: 'procedural_material', materialPreset: 'marble' })).toBe(false);
  });
});

describe('pinepaper_pro_studio', () => {
  it('audit_craft passes intent and mode and returns the score', () => {
    let got: unknown;
    const r = pro({ action: 'audit_craft', intent: 'product hero', mode: '3d' }, { auditDesignGraph: (o: unknown) => { got = o; return { score: 64, grade: 'C', passed: false, issueCount: 1, issues: [{ rule: 'KEY_LIGHT' }] }; } });
    expect(got).toEqual({ intent: 'product hero', mode: '3d' });
    expect(r).toMatchObject({ success: true, score: 64, passed: false });
  });

  it('enrich_craft leaves the JSON-LD out unless asked, and apply: false is passed', async () => {
    let got: Record<string, unknown> = {};
    const app = { enrichDesignGraph: async (o: Record<string, unknown>) => { got = o; return { jsonLd: { big: true }, before: { score: 50 }, after: { score: 85 }, decisions: [{ rule: 'R1' }], appliedCount: 1 }; } };
    const r = await pro({ action: 'enrich_craft', apply: false }, app);
    expect(got.apply).toBe(false);
    expect(r).toMatchObject({ success: true, appliedCount: 1, applied: false, after: { score: 85 } });
    expect(r.jsonLd).toBeUndefined();
    expect((await pro({ action: 'enrich_craft', includeJsonLd: true }, app)).jsonLd).toEqual({ big: true });
  });

  it('a chart, a PDE panel and handwriting each come back as a registered item', () => {
    const reg: string[] = [];
    const registerItem = (_i: unknown, type: string) => { reg.push(type); return `item_${reg.length}`; };
    expect(pro({ action: 'kinematics_chart', chart: { type: 'planetary_gear' } }, { createKinematicsChart: () => ({ root: {}, rect: { x: 1 } }), registerItem }))
      .toEqual({ success: true, itemId: 'item_1', rect: { x: 1 }, bound: false });
    expect(pro({ action: 'pde_panel' }, { createPdePanel: () => ({ id: 'cb', raster: {}, canvas: { width: 1280, height: 720 } }), registerItem }).itemId).toBe('item_2');
    class Group { name = ''; constructor(public children: unknown[]) {} }
    const hw = pro({ action: 'handwriting', text: 'Hi' }, { synthesizeHandwriting: () => ({ items: [{}, {}], strokes: [1, 2, 3], pointCount: 40, totalTime: 1.2 }), registerItem }, { Group });
    expect(hw).toMatchObject({ success: true, itemId: 'item_3', strokes: 3, totalTime: 1.2 });
    expect(reg).toEqual(['kinematicsChart', 'pdePanel', 'handwriting']);
  });

  it('bindings need a world; handwriting needs text', () => {
    expect(pro({ action: 'kinematics_chart', chart: {}, bindings: { crankId: 'c' } }, { createKinematicsChart: () => ({ root: {} }) }).error).toContain('pinepaper_world3d create');
    expect(ProStudioInputSchema.safeParse({ action: 'handwriting' }).success).toBe(false);
  });
});

describe('pieces the studio registers itself', () => {
  const noReg = () => { throw new Error('registered twice'); };

  it('takes the itemId the studio returns, and registers only for an older studio', () => {
    const root = {};
    expect(world({ action: 'blueprint_overlay', overlay: {} }, { _world3d: {}, createBlueprintOverlay: () => ({ root, itemId: 'item_3' }), registerItem: noReg }))
      .toEqual({ success: true, itemId: 'item_3' });
    expect(pro({ action: 'kinematics_chart', chart: { type: 'crank_slider' } }, { createKinematicsChart: () => ({ root, rect: {}, itemId: 'item_4' }), registerItem: noReg }).itemId).toBe('item_4');
    expect(pro({ action: 'pde_panel' }, { createPdePanel: () => ({ raster: {}, id: 'cb', itemId: 'item_5' }), registerItem: noReg }).itemId).toBe('item_5');
    expect(pro({ action: 'pde_panel' }, { createPdePanel: () => ({ raster: {}, id: 'cb' }), registerItem: () => 'item_6' }).itemId).toBe('item_6');
  });

  it("keeps the studio's handwriting group instead of regrouping its strokes", () => {
    let grouped = 0;
    class Group { name = ''; constructor() { grouped++; } }
    const app = { synthesizeHandwriting: () => ({ items: [{}, {}], strokes: [1, 2], itemId: 'item_7' }), registerItem: noReg };
    expect(pro({ action: 'handwriting', text: 'hi' }, app, { Group }).itemId).toBe('item_7');
    expect(grouped).toBe(0);
    const older = { synthesizeHandwriting: () => ({ items: [{}, {}] }), registerItem: () => 'item_8' };
    expect(pro({ action: 'handwriting', text: 'hi' }, older, { Group }).itemId).toBe('item_8');
    expect(grouped).toBe(1);
  });

  it("draws the Eckart-Young panel with its size and centre, and reports it without the matrices", () => {
    const seen: unknown[] = [];
    const app = { createPdePanel: (o: unknown) => { seen.push(o); return { raster: {}, itemId: 'item_9', width: 640, height: 360, rows: 72, cols: 72, svd: { U: new Float64Array(9) }, approximations: [{}, {}, {}], equation: 'A_k' }; } };
    const r = pro({ action: 'pde_panel', mode: 'eckart', width: 640, height: 360, x: 400, y: 300 }, app);
    expect(seen).toEqual([{ mode: 'eckart', width: 640, height: 360, x: 400, y: 300 }]);
    expect(r).toEqual({ success: true, itemId: 'item_9', mode: 'eckart', size: { width: 640, height: 360 }, matrix: { rows: 72, cols: 72 }, approximations: 3, equation: 'A_k' });
    expect(pro({ action: 'pde_panel', mode: 'eckart' }, { createPdePanel: () => ({ rows: 72 }) }).error).toContain('older than this mode');
  });

  it("the schema keeps mode 'eckart' and x, y to the PDE panel", () => {
    const ok = (v: Record<string, unknown>) => ProStudioInputSchema.safeParse(v).success;
    expect(ok({ action: 'pde_panel', mode: 'eckart', x: 10 })).toBe(true);
    expect(ok({ action: 'pde_panel', mode: 'video' })).toBe(false);
    expect(ok({ action: 'pde_panel', x: 10 })).toBe(false);
    expect(ok({ action: 'audit_craft', mode: 'video' })).toBe(true);
  });
});
