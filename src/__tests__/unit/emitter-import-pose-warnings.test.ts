/**
 * Three calls that answered success for a result nobody would have asked for.
 *
 * - A continuous emitter with nothing to move its particles drew one dot (and a burst with an explicit speed: 0).
 * - A large opaque image is stored by the studio as JPEG, at the same size, and the import said nothing.
 * - A pose key on a bone that carries no art, or on an id that is no bone, moved nothing.
 */
import { describe, it, expect } from 'bun:test';
import { normalizeEmitterSpec, unseenPoseBonesJs, codeGenerator } from '../../types/code-generator.js';

describe('a studio that says the emitter moves nothing is not said to twice', () => {
  const spec = { mode: 'continuous', x: 10, y: 10, rate: 5 };
  const run = (engineSays: boolean) => {
    const app: Record<string, unknown> = { _engineWarnings: [{ message: 'earlier', kind: 'emitter-speed-zero' }],
      setEmitter() {},
      create() { if (engineSays) (app._engineWarnings as unknown[]).push({ kind: 'emitter-speed-zero', message: 'engine says' }); return { data: { registryId: 'e1', emitter: {} } }; } };
    return new Function('app', codeGenerator.generateEmitter({ action: 'create', spec } as never).replace('(function()', 'return (function()'))(app) as { warnings?: string[] };
  };
  it('keeps the server warning where the studio raised none in this call (an older studio)', () => {
    expect((run(false).warnings ?? []).join(' ')).toContain('one dot');
  });
  it('drops it where this call raised emitter-speed-zero', () => {
    expect((run(true).warnings ?? []).join(' ')).not.toContain('one dot');
  });
});

describe('an emitter whose particles have nothing to move them', () => {
  const warn = (spec: Record<string, unknown>, create = true) => normalizeEmitterSpec(spec, create).warnings.filter((w) => /one dot/.test(w));

  it('continuous with speed omitted or 0 is said', () => {
    expect(warn({ mode: 'continuous', x: 960, y: 540, rate: 40, lifetime: 1.5 }).length).toBe(1);
    expect(warn({ mode: 'continuous', rate: 40, speed: 0 }).length).toBe(1);
    expect(warn({ mode: 'continuous', rate: 40, speed: [0, 0] }).length).toBe(1);
  });

  it('not when something spreads them, a target carries the emitter, or the spec is a partial set', () => {
    expect(warn({ mode: 'continuous', rate: 40, speed: 400 })).toEqual([]);
    expect(warn({ mode: 'continuous', rate: 40, gravity: 300 })).toEqual([]);
    expect(warn({ mode: 'continuous', rate: 40, spawn: { width: 200, height: 10 } })).toEqual([]);
    expect(warn({ mode: 'continuous', rate: 40, jitter: 12 })).toEqual([]);
    expect(warn({ mode: 'continuous', rate: 40, target: 'item_1' })).toEqual([]);
    expect(warn({ mode: 'trail', rate: 40, target: 'item_1' })).toEqual([]);
    expect(warn({ mode: 'continuous', rate: 40 }, false)).toEqual([]);
  });

  it('a burst with an explicit speed 0 is said; speed omitted is left to the studio, which says it', () => {
    expect(warn({ bursts: [{ t: 0, x: 100, y: 100, count: 12, speed: 0 }] }).length).toBe(1);
    expect(warn({ speed: 0, bursts: [{ t: 0, x: 100, y: 100 }] }).length).toBe(1);
    expect(warn({ bursts: [{ t: 0, x: 100, y: 100, count: 12 }] })).toEqual([]);
    expect(warn({ bursts: [{ t: 0, x: 100, y: 100, speed: 0, gravity: 200 }] })).toEqual([]);
    expect(warn({ speed: 0, velocities: [[10, 0]], bursts: [{ t: 0, x: 100, y: 100 }] })).toEqual([]);
  });
});

describe('an import the studio stored as JPEG says so', () => {
  it('the reply reads the stored entry type against what was sent', () => {
    const code = codeGenerator.generateImportImage({ source: 'data:image/png;base64,AAAA' } as never);
    expect(code).toContain("entry.type === 'image/jpeg'");
    expect(code).toContain('recompressNote');
  });

  it("prefers the studio's own record of a re-encode, and says how to keep every pixel", () => {
    const code = codeGenerator.generateImportImage({ source: 'data:image/png;base64,AAAA' } as never);
    expect(code.indexOf('entry.recompressed')).toBeGreaterThan(-1);
    expect(code.indexOf('entry.recompressed')).toBeLessThan(code.indexOf("entry.type === 'image/jpeg'"));
    expect(code).toContain('maxEdge: \\"native\\" to keep every pixel');
  });
});

describe('pose keys on bones that draw nothing', () => {
  // A one-piece arm: art hangs from the upper arm; the lower arm and hand carry nothing. The hip carries nothing itself
  // and has the chest below it.
  const bones = [
    { id: 'b_hip', name: 'hip', parentBoneId: null, attachedItemIds: [] },
    { id: 'b_chest', name: 'chest', parentBoneId: 'b_hip', attachedItemIds: ['item_1'] },
    { id: 'b_upper', name: 'upperArm_R', parentBoneId: 'b_chest', attachedItemIds: ['item_2'] },
    { id: 'b_lower', name: 'lowerArm_R', parentBoneId: 'b_upper', attachedItemIds: [] },
    { id: 'b_hand', name: 'hand_R', parentBoneId: 'b_lower', attachedItemIds: [] },
  ];
  const run = (ids: string[], relations: unknown[] = []) => new Function('R', 'app', `${unseenPoseBonesJs('sk', ids)}\nreturn __poseWarnings;`)(
    { listBones: () => bones }, { relationRegistry: { queryActive: () => relations } }) as Array<{ code: string; bones: string[] }>;

  it('a bone with nothing on it or below it is named', () => {
    const w = run(['b_lower', 'b_hand', 'b_upper']);
    expect(w.map((x) => x.code)).toEqual(['pose_bone_carries_nothing']);
    expect(w[0]!.bones).toEqual(['b_lower (lowerArm_R)', 'b_hand (hand_R)']);
  });

  it('a bone that carries art through the bones below it is not', () => {
    expect(run(['b_hip', 'b_chest', 'b_upper'])).toEqual([]);
  });

  it('an id that is no bone of the skeleton is named', () => {
    expect(run(['b_upper', 'nope']).map((x) => x.code)).toEqual(['pose_bone_unknown']);
  });

  it('a rig with a skinned path is not judged by attachments', () => {
    expect(run(['b_lower'], [{ associations: [{ relation: 'bone_skinned' }] }])).toEqual([]);
  });

  it('both pose doors carry it', () => {
    const add = codeGenerator.generateRigging({ action: 'add_pose_keyframe', skeletonId: 'sk', time: 0, pose: { b_lower: 60 } } as never);
    const play = codeGenerator.generateRigging({ action: 'play_pose_sequence', skeletonId: 'sk', sequence: [{ time: 0, angles: { b_lower: 60 } }] } as never);
    for (const code of [add, play]) expect(code).toContain('pose_bone_carries_nothing');
  });
});
