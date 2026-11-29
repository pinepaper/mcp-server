/**
 * pinepaper_rigging play_pose_sequence: inline angles are DEGREES, as documented and as add_pose_keyframe takes them.
 * Measured on production 2026-11-29: a bone of length 150 swung to "10" ended at 213 degrees and "170" at 20,
 * because the keys reached the engine's radian-reading playPoseSequence unconverted.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

const sequenceSent = (sequence: unknown[]) => {
  const code = codeGenerator.generateRigging({ action: 'play_pose_sequence', skeletonId: 'skeleton_1', sequence } as never);
  const m = /R\.playPoseSequence\("skeleton_1", (\[[\s\S]*?\]), \{/.exec(code);
  return JSON.parse(m![1]) as Array<{ t: number; angles?: Record<string, number>; pose?: string; ease?: string }>;
};

describe('play_pose_sequence units', () => {
  it('converts inline angles from degrees to the radians the engine reads', () => {
    const sent = sequenceSent([{ t: 0, angles: { bone_1: 0 } }, { t: 1, angles: { bone_1: 90, bone_2: -45 }, ease: 'easeOut' }]);
    expect(sent[1].angles!.bone_1).toBeCloseTo(Math.PI / 2, 10);
    expect(sent[1].angles!.bone_2).toBeCloseTo(-Math.PI / 4, 10);
    expect(sent[1].ease).toBe('easeOut');
  });
  it('leaves a key that names a saved pose alone', () => {
    expect(sequenceSent([{ t: 0, pose: 'pose_1' }])).toEqual([{ t: 0, pose: 'pose_1' }]);
  });
});

describe('pose angles read back in the unit a pose takes', () => {
  const run = (code: string, R: unknown) => new Function('app', `return ${code.replace(/^(\s*\/\/[^\n]*\n)+/, '').trim().replace(/;\s*$/, '')}`)({ riggingSystem: R, historyManager: { saveState() {} } });
  it('list_bones adds angleDeg beside the stored radians', async () => {
    const R = { listBones: () => [{ id: 'bone_1', name: 'upper', angle: Math.PI / 2 }] };
    const r = await run(codeGenerator.generateRigging({ action: 'list_bones', skeletonId: 'skeleton_1' } as never), R);
    expect(r.bones[0]).toMatchObject({ id: 'bone_1', angleDeg: 90 });
    expect(r.bones[0].angle).toBeCloseTo(Math.PI / 2, 10);
    expect(r.units).toContain('degrees');
  });
});
