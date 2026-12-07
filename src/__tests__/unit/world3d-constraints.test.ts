/**
 * The five world-node constraint rules are added through pinepaper_world3d, not add_relation: their nodes are
 * world actors, objects, meshes, lights, groups and cameras, which are not canvas items. These run the emitted
 * code against a stand-in studio that refuses the way the studio does.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { World3DInputSchema } from '../../types/schemas.js';
import { PINEPAPER_TOOLS } from '../../tools/index.js';
import { RELATION_PARAM_KEYS } from '../../tools/engine-lists.js';

const TYPES = ['tracks_to_world', 'copies_transform_world', 'child_of_world', 'follows_path_world', 'limits_transform_world'];

const run = (input: Record<string, unknown>, app: Record<string, unknown>) => {
  const code = codeGenerator.generateWorld3D(World3DInputSchema.parse(input) as never);
  // The emitted code opens with a comment line, so the return goes on the IIFE itself.
  return new Function('app', code.replace('(function()', 'return (function()'))(app);
};

const studio = () => {
  const calls: unknown[][] = [];
  const list: Array<Record<string, unknown>> = [];
  const app = {
    _world3d: {},
    addWorldConstraint(node: string, type: string, target: string | null, params: Record<string, unknown>) {
      calls.push([node, type, target, params]);
      if (node === 'ghost') return { ok: false, error: 'no world node "ghost"' };
      const id = `wc_${list.length + 1}_${type}`;
      list.push({ id, type, node, target, params });
      return { ok: true, id };
    },
    removeWorldConstraint: (id: string) => { const i = list.findIndex((c) => c.id === id); if (i < 0) return false; list.splice(i, 1); return true; },
    listWorldConstraints: () => list.slice(),
    worldConstraintTypes: () => TYPES.slice(),
  };
  return { app, calls };
};

describe('world node constraints', () => {
  it('adds a targeted rule with its params and returns the id', () => {
    const { app, calls } = studio();
    const r = run({ action: 'add_constraint', constraint: { node: 'lamp', type: 'tracks_to_world', target: 'hero', params: { influence: 0.8 } } }, app);
    expect(calls).toEqual([['lamp', 'tracks_to_world', 'hero', { influence: 0.8 }]]);
    expect(r).toMatchObject({ success: true, constraintId: 'wc_1_tracks_to_world', target: 'hero' });
  });

  it('sends a null target for a rule that acts on the node alone', () => {
    const { app, calls } = studio();
    run({ action: 'add_constraint', constraint: { node: 'drone', type: 'follows_path_world', params: { points: [[0, 2, 0], [4, 3, -2]] } } }, app);
    expect(calls[0][2]).toBeNull();
  });

  it("passes the studio's refusal through as the error", () => {
    const { app } = studio();
    expect(run({ action: 'add_constraint', constraint: { node: 'ghost', type: 'child_of_world', target: 'hero' } }, app)).toEqual({ success: false, error: 'no world node "ghost"' });
  });

  it('refuses before the call when there is no world, or the studio predates the call', () => {
    const input = { action: 'add_constraint', constraint: { node: 'a', type: 'tracks_to_world', target: 'b' } };
    expect(run(input, { ...studio().app, _world3d: null }).error).toContain('no 3D world');
    expect(run(input, { _world3d: {} }).error).toContain('older than this tool');
  });

  it('lists, removes, and says when an id is unknown', () => {
    const { app } = studio();
    run({ action: 'add_constraint', constraint: { node: 'a', type: 'limits_transform_world', params: { minRotY: -1 } } }, app);
    expect(run({ action: 'list_constraints' }, app)).toMatchObject({ success: true, count: 1 });
    expect(run({ action: 'remove_constraint', constraintId: 'wc_1_limits_transform_world' }, app)).toEqual({ success: true, removed: 'wc_1_limits_transform_world' });
    const miss = run({ action: 'remove_constraint', constraintId: 'wc_9' }, app);
    expect(miss.success).toBe(false);
    expect(miss.error).toContain('"wc_9"');
    expect(run({ action: 'constraint_types' }, app)).toEqual({ success: true, types: TYPES });
  });

  it('the schema needs a target exactly where the rule takes one', () => {
    const ok = (constraint: Record<string, unknown>) => World3DInputSchema.safeParse({ action: 'add_constraint', constraint }).success;
    expect(ok({ node: 'a', type: 'copies_transform_world' })).toBe(false);
    expect(ok({ node: 'a', type: 'copies_transform_world', target: 'b' })).toBe(true);
    expect(ok({ node: 'a', type: 'follows_path_world', target: 'b' })).toBe(false);
    expect(ok({ node: 'a', type: 'anchored_in_world', target: 'b' })).toBe(false);
    expect(World3DInputSchema.safeParse({ action: 'add_constraint' }).success).toBe(false);
    expect(World3DInputSchema.safeParse({ action: 'remove_constraint' }).success).toBe(false);
  });

  it("documents every rule with the studio's own param names", () => {
    const tool = PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_world3d')!;
    for (const t of TYPES) {
      expect(RELATION_PARAM_KEYS[t]).toBeDefined();
      expect(tool.description).toContain(`${t}`);
      for (const k of RELATION_PARAM_KEYS[t]) expect(tool.description).toContain(k);
    }
  });
});
