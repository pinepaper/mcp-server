/**
 * Three arguments that were accepted and not applied, and one relation that could not be found.
 *
 * - keyframe_animate's own `easing` (beside keyframes / keys) was read by neither door and the track drew linear.
 * - morph_sequence took no easing per state, and its camera followed easeInOut whatever the call's easing was.
 * - A relation an item has to itself is stored as target = the item by pinepaper_add_relation and as null by the batch
 *   op; an update through one door refused a relation bound through the other.
 */
import { describe, it, expect } from 'bun:test';
import { withKeyframeDefaults, expandBatchMacros, BatchMacroError } from '../../tools/batch-macros.js';
import { codeGenerator, selfTargetMatchJs, selfTargetModifyJs } from '../../types/code-generator.js';
import { KeyframeAnimateInputSchema, MorphSequenceInputSchema } from '../../types/schemas.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';

type Kf = { time: number; properties: Record<string, unknown>; easing?: unknown };
const kf = (time: number, x: number, easing?: unknown): Kf => ({ time, properties: { x }, ...(easing !== undefined ? { easing } : {}) });

describe('keyframe_animate: an easing beside the keys is the default for every key', () => {
  it('reaches every key that names none, and a key\'s own easing wins', () => {
    const out = withKeyframeDefaults({ itemId: 'item_1', easing: 'easeInCubic', keyframes: [kf(0, 100), kf(1, 500, 'linear'), kf(2, 900)] }, 't');
    expect((out.keyframes as Kf[]).map((k) => k.easing)).toEqual([undefined, 'linear', 'easeInCubic']);
    expect('easing' in out).toBe(false);
  });

  it('reaches the column form, where keys.easing wins', () => {
    const a = withKeyframeDefaults({ itemId: 'item_1', easing: 'easeOut', keys: { time: [0, 1], x: [100, 400] } }, 't');
    expect((a.keyframes as Kf[]).map((k) => k.easing)).toEqual([undefined, 'easeOut']);
    const b = withKeyframeDefaults({ itemId: 'item_1', easing: 'easeOut', keys: { time: [0, 1], x: [100, 400], easing: 'easeIn' } }, 't');
    expect((b.keyframes as Kf[]).map((k) => k.easing)).toEqual(['easeIn', 'easeIn']);
  });

  it('takes the Bézier form, and refuses what is neither', () => {
    const out = withKeyframeDefaults({ itemId: 'item_1', easing: [0.2, 0, 0, 1], keyframes: [kf(0, 0), kf(1, 1)] }, 't');
    expect((out.keyframes as Kf[])[1]!.easing).toEqual([0.2, 0, 0, 1]);
    expect(() => withKeyframeDefaults({ itemId: 'item_1', easing: 5, keyframes: [kf(0, 0)] }, 't')).toThrow(BatchMacroError);
  });

  it('the key whose easing shapes nothing is left without one: the first, or the last under departure; none when appending', () => {
    const dep = withKeyframeDefaults({ itemId: 'i', easing: 'easeOut', easingAt: 'departure', keyframes: [kf(0, 0), kf(1, 1), kf(2, 2)] }, 't');
    expect((dep.keyframes as Kf[]).map((k) => k.easing)).toEqual(['easeOut', 'easeOut', undefined]);
    const app = withKeyframeDefaults({ itemId: 'i', easing: 'easeOut', append: true, keyframes: [kf(3, 0), kf(4, 1)] }, 't');
    expect((app.keyframes as Kf[]).map((k) => k.easing)).toEqual(['easeOut', 'easeOut']);
  });

  it('leaves a call with no easing as it was', () => {
    const op = { itemId: 'item_1', keyframes: [kf(0, 0), kf(1, 1, 'easeOut')] };
    expect(withKeyframeDefaults(op, 't')).toBe(op);
  });

  it('the batch op applies it too, and the keys reach the page code', () => {
    const ops = expandBatchMacros([{ type: 'keyframe_animate', itemId: 'item_1', easing: 'easeInCubic', keyframes: [kf(0, 100), kf(2, 900)] }] as never) as Array<{ keyframes: Kf[]; easing?: unknown }>;
    expect(ops[0]!.keyframes.map((k) => k.easing)).toEqual([undefined, 'easeInCubic']);
    expect(ops[0]!.easing).toBeUndefined();
    const code = codeGenerator.generateAgentBatchExecute({ operations: ops } as never);
    expect(code.match(/"easing":"easeInCubic"/g)!.length).toBe(1);
  });

  it('both schemas declare it', () => {
    expect(KeyframeAnimateInputSchema.safeParse({ itemId: 'a', keyframes: [], easing: 'easeOut' }).success).toBe(true);
    const tool = PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_keyframe_animate')!;
    expect((tool.inputSchema as { properties: Record<string, unknown> }).properties.easing).toBeDefined();
  });
});

describe('morph_sequence: easing per state, and a camera that takes its morph\'s easing', () => {
  const base = { itemId: 'item_1', states: [{ at: 0.5, to: 'a', easing: 'easeInCubic' }, { at: 2, to: 'b' }] };
  const statesIn = (code: string) => JSON.parse(/const states = (\[.*?\]);\n/.exec(code)![1]!) as Array<{ easing: string }>;

  it('a state\'s easing wins, then the call\'s, then easeInOut', () => {
    expect(statesIn(codeGenerator.generateMorphSequence(MorphSequenceInputSchema.parse(base))).map((s) => s.easing)).toEqual(['easeInCubic', 'easeInOut']);
    expect(statesIn(codeGenerator.generateMorphSequence(MorphSequenceInputSchema.parse({ ...base, easing: 'linear' }))).map((s) => s.easing)).toEqual(['easeInCubic', 'linear']);
  });

  it('each morph is bound with its own state\'s easing', () => {
    const code = codeGenerator.generateMorphSequence(MorphSequenceInputSchema.parse(base));
    expect(code).toContain("'morphs_to', { duration: st.duration, delay: st.at, easing: st.easing,");
  });

  it('the camera move takes its morph\'s easing unless the camera names one', () => {
    const follows = codeGenerator.generateMorphSequence(MorphSequenceInputSchema.parse({ ...base, easing: 'easeInCubic', camera: true }));
    expect(follows).toContain('focus: prev.focus, easing: d.easing }');
    const own = codeGenerator.generateMorphSequence(MorphSequenceInputSchema.parse({ ...base, camera: { easing: 'linear' } }));
    expect(own).toContain('focus: prev.focus, easing: "linear" }');
  });

  it('an easing the studio does not name is refused, per state and on the camera', () => {
    expect(MorphSequenceInputSchema.safeParse({ itemId: 'i', states: [{ at: 0, to: 'a', easing: 'notAnEasing' }] }).success).toBe(false);
    expect(MorphSequenceInputSchema.safeParse({ itemId: 'i', states: [{ at: 0, to: 'a' }], camera: { easing: 'notAnEasing' } }).success).toBe(false);
  });
});

describe('a relation an item has to itself is one relation, however its target was stored', () => {
  // The studio's rule: modifyRelationParams and the association match compare the target exactly.
  const run = (stored: unknown, asked: unknown) => {
    const calls: unknown[] = [];
    const app = { modifyRelationParams: (_s: string, t: unknown) => { calls.push(t); return t === stored; } };
    const m = { id: 'item_1' };
    const modify = new Function('app', 'm', 'targetId', '__p', `return ${selfTargetModifyJs('m.id', '"time_expression"')};`)(app, m, asked, {}) as boolean;
    const match = [{ target: stored }].some(new Function('m', 'targetId', `return ${selfTargetMatchJs('m.id')};`)(m, asked) as (a: { target: unknown }) => boolean);
    return { modify, match };
  };

  it('null finds one stored as the item\'s own id, and the other way round', () => {
    expect(run('item_1', null)).toEqual({ modify: true, match: true });
    expect(run(null, 'item_1')).toEqual({ modify: true, match: true });
    expect(run(undefined, 'item_1')).toEqual({ modify: true, match: true });
    expect(run(null, null)).toEqual({ modify: true, match: true });
    expect(run('item_1', 'item_1')).toEqual({ modify: true, match: true });
  });

  it('another item is still another relation', () => {
    expect(run('item_2', null)).toEqual({ modify: false, match: false });
    expect(run('item_1', 'item_2')).toEqual({ modify: false, match: false });
    expect(run(null, 'item_2')).toEqual({ modify: false, match: false });
  });
});
