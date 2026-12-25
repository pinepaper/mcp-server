/**
 * The easing doors beside keyframe_animate:
 * - a camera keyframe's easing shapes the move LEAVING it (an easing on the last key is said, not silently linear);
 * - a custom mask whose keys the studio does not read (width and height, no x) is not reported as a success;
 * - grows_from with an easing name the studio lacks is said, not silently drawn linear.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { MorphSequenceInputSchema } from '../../types/schemas.js';

const runIIFE = (code: string, globals: Record<string, unknown>) =>
  new Function(...Object.keys(globals), code.replace(/^(\s*\/\/.*\n)+/, '').replace(/\((async )?function\(\)/, (m) => `return ${m}`))(...Object.values(globals));

/** A mask system that moves a rectangle only when a key gives x and width, as the studio does. */
function maskStudio(easings = ['linear', 'easeOut', 'easeInOutElastic']) {
  const calls: unknown[][] = [];
  const maskedItems = new Map<number, any>();
  const maskingSystem: Record<string, any> = {
    maskedItems,
    _lastTime: 0,
    applyCustomMask(item: any, maskType: string, keyframes: any[], opts: unknown) {
      calls.push([item, maskType, keyframes, opts]);
      const group = { id: 7, data: {} };
      maskedItems.set(7, { group, keyframes, maskPath: { bounds: { x: 0, y: 0, width: 200, height: 200 }, segments: [{ point: { x: 0, y: 0 } }] } });
      return group;
    },
    updateAnimatedMasks(t: number) {
      const d = maskedItems.get(7);
      const ks = d.keyframes as Array<{ time: number; properties: Record<string, number> }>;
      const a = ks[0], b = ks[ks.length - 1];
      const u = Math.max(0, Math.min(1, (t - a.time) / (b.time - a.time)));
      if (a.properties.x !== undefined && a.properties.width !== undefined) {
        d.maskPath.bounds.width = a.properties.width + (b.properties.width - a.properties.width) * u;
      }
      // A keyed rotation is added on every draw, as the studio does.
      if (a.properties.rotation !== undefined) d.maskPath.segments[0].point.x += 1 + u;
    },
  };
  const app = {
    maskingSystem,
    applyAnimatedMask: (item: any, how: { maskType: string; keyframes: any[] }, opts: unknown) => maskingSystem.applyCustomMask(item, how.maskType, how.keyframes, opts),
    getItemById: (id: string) => ({ id }),
    listAnimatableProperties: () => ({ properties: [], easings }),
  };
  return { app, calls };
}

const HALF = [{ time: 0, properties: { width: 50, height: 200 } }, { time: 2, properties: { width: 200, height: 200 } }];
const FULL = HALF.map((k) => ({ ...k, properties: { x: 0, y: 0, ...k.properties } }));

describe('custom mask keys', () => {
  for (const [name, gen] of [
    ['pinepaper_apply_custom_mask', (keyframes: unknown) => codeGenerator.generateApplyCustomMask({ itemId: 'a', maskType: 'rectangle', keyframes } as never)],
    ['pinepaper_apply_animated_mask', (keyframes: unknown) => codeGenerator.generateApplyAnimatedMask({ itemId: 'a', maskType: 'rectangle', keyframes } as never)],
  ] as const) {
    it(`${name}: a mask that is the same at every key is a warning, one that moves is quiet`, () => {
      const still = runIIFE(gen(HALF), { app: maskStudio().app }) as Record<string, any>;
      expect(still.success).toBe(true);
      expect(still.warnings.join(' ')).toContain('nothing will animate');
      expect(still.warnings.join(' ')).toContain('Keys given: width, height');
      const moving = runIIFE(gen(FULL), { app: maskStudio().app }) as Record<string, any>;
      expect(moving.success).toBe(true);
      expect(moving.warnings).toBeUndefined();
    });

    it(`${name}: the check puts the masks back at the time they were at`, () => {
      const s = maskStudio();
      const seen: number[] = [];
      const real = s.app.maskingSystem.updateAnimatedMasks;
      s.app.maskingSystem._lastTime = 1.25;
      s.app.maskingSystem.updateAnimatedMasks = (t: number) => { seen.push(t); real(t); };
      runIIFE(gen(FULL), { app: s.app });
      expect(seen).toEqual([0, 1, 2, 1.25]);
    });

    it(`${name}: an easing on the first key is said; one the studio lacks is refused before the item is masked`, () => {
      const first = [{ ...FULL[0], easing: 'easeInOutElastic' }, FULL[1]];
      const r = runIIFE(gen(first), { app: maskStudio().app }) as Record<string, any>;
      expect(r.warnings.join(' ')).toContain('first mask keyframe');
      const old = maskStudio(['linear', 'easeOut']);
      const refused = runIIFE(gen([FULL[0], { ...FULL[1], easing: 'easeInOutElastic' }]), { app: old.app }) as Record<string, any>;
      expect(refused).toMatchObject({ success: false, missingEasings: ['easeInOutElastic'] });
      expect(old.calls.length).toBe(0);
    });
  }

  it('a keyed rotation that turns again when one time is drawn twice is said', () => {
    const keys = [{ time: 0, properties: { rotation: 0 } }, { time: 2, properties: { rotation: 90 } }];
    const r = runIIFE(codeGenerator.generateApplyCustomMask({ itemId: 'a', maskType: 'star', keyframes: keys } as never), { app: maskStudio().app }) as Record<string, any>;
    expect(r.warnings.join(' ')).toContain('keeps turning');
    const quiet = runIIFE(codeGenerator.generateApplyCustomMask({ itemId: 'a', maskType: 'rectangle', keyframes: FULL } as never), { app: maskStudio().app }) as Record<string, any>;
    expect(quiet.warnings).toBeUndefined();
  });

  it('the descriptions say seconds and name the keys each shape takes', () => {
    for (const name of ['pinepaper_apply_animated_mask', 'pinepaper_apply_custom_mask']) {
      const tool = PINEPAPER_TOOLS.find((t) => t.name === name)!;
      const text = JSON.stringify(tool);
      expect(text).not.toContain('Normalized time');
      expect(tool.description).toContain('x, y, width and height TOGETHER');
      expect(tool.description).toContain('SECONDS');
    }
  });
});

describe('relation easing names', () => {
  const studio = (easings: string[]) => {
    const added: unknown[][] = [];
    const app: Record<string, any> = {
      listAnimatableProperties: () => ({ properties: [], easings }),
      addRelation: (...a: unknown[]) => { added.push(a); return true; },
      getItemById: (id: string) => ({ id, data: {}, bounds: { x: 0, y: 0, width: 10, height: 10 }, position: { x: 0, y: 0 } }),
    };
    return { app, added };
  };

  it('grows_from and morphs_to refuse a name the studio lacks, before the relation is added', () => {
    for (const relationType of ['grows_from', 'morphs_to']) {
      const s = studio(['linear', 'easeOutCubic']);
      const code = codeGenerator.generateAddRelation({ sourceId: 'a', targetId: 'b', relationType, params: { duration: 2, easing: 'notAnEasing' } } as never);
      const r = runIIFE(code, { app: s.app }) as Record<string, any>;
      expect(r).toMatchObject({ success: false, relationType, missingEasings: ['notAnEasing'] });
      expect(s.added.length).toBe(0);
    }
  });

  it('a relation with its own easing list, or no easing, is emitted as before', () => {
    const plain = codeGenerator.generateAddRelation({ sourceId: 'a', targetId: 'b', relationType: 'orbits', params: { radius: 50 } } as never);
    expect(plain).not.toContain('__missing');
    const own = codeGenerator.generateAddRelation({ sourceId: 'a', targetId: 'b', relationType: 'group_morphs_to', params: { easing: 'easeIn' } } as never);
    expect(own).not.toContain('__missing');
    const named = codeGenerator.generateAddRelation({ sourceId: 'a', targetId: 'b', relationType: 'grows_from', params: { easing: 'easeOutCubic' } } as never);
    expect(named).toContain('__missing');
  });
});

describe('the same rules through the other doors', () => {
  it('a batch relation op refuses an easing the studio lacks with a throw; a known one, or another relation, emits no guard', () => {
    const batch = (relationType: string, relationOptions: Record<string, unknown>) =>
      codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'relation', sourceId: 'a', targetId: 'b', relationType, relationOptions }] } as never);
    const guarded = batch('grows_from', { easing: 'notAnEasing' });
    expect(guarded).toContain('grows_from: this studio has no easing named ');
    const guard = /\(function\(\) \{ let l = null;[^\n]*\}\)\(\);/.exec(guarded)![0];
    const run = (easings: string[]) => new Function('app', guard)({ listAnimatableProperties: () => ({ easings }) });
    expect(() => run(['linear'])).toThrow('no easing named notAnEasing');
    expect(() => run(['linear', 'notAnEasing'])).not.toThrow();
    expect(batch('orbits', { radius: 3 })).not.toContain('no easing named');
    expect(batch('grows_from', { duration: 2 })).not.toContain('no easing named');
  });

  it('camera_animates added as a relation has its keys checked', () => {
    const code = codeGenerator.generateAddRelation({ sourceId: 'camera', targetId: 'camera', relationType: 'camera_animates',
      params: { duration: 2, keyframes: [{ time: 0, zoom: 1, easing: 'notAnEasing' }, { time: 2, zoom: 2 }] } } as never);
    const r = runIIFE(code, { app: { listAnimatableProperties: () => ({ easings: ['linear'] }), addRelation: () => { throw new Error('reached the studio'); } } }) as Record<string, any>;
    expect(r).toMatchObject({ success: false, missingEasings: ['notAnEasing'] });
  });

  it('morph_sequence puts its camera easing on the key each move leaves', () => {
    const cams: Array<Array<Record<string, unknown>>> = [];
    const box = { bounds: { width: 10, height: 10, center: { x: 0, y: 0 } } };
    const app = {
      getItemById: (id: string) => (id === 'item_1' || id === 'ref' ? box : null),
      addRelation: (_s: string, _t: string, r: string, p: { keyframes: Array<Record<string, unknown>> }) => { if (r === 'camera_animates') cams.push(p.keyframes); return true; },
      getCanvasSize: () => ({ width: 100, height: 100 }),
    };
    const code = codeGenerator.generateMorphSequence(MorphSequenceInputSchema.parse({ itemId: 'item_1', camera: { easing: 'easeOutCubic' }, states: [{ at: 1, to: 'ref', duration: 2 }] }) as never);
    runIIFE(code, { app });
    const keys = cams[0];
    expect(keys.map((k) => k.time)).toEqual([0, 1, 3]);
    expect(keys[1].easing).toBe('easeOutCubic');     // the hold key at 1 s, which the move to 3 s leaves
    expect(keys[2].easing).toBeUndefined();
  });
});

describe('camera keyframe easing', () => {
  const codeOf = async (args: Record<string, unknown>) =>
    JSON.stringify(await handleToolCall('pinepaper_camera_animate', args, { executionMode: 'code' } as never));

  it('an easing on the last key is a warning; on the key a move leaves it is quiet; a loop is left alone', async () => {
    const last = await codeOf({ keyframes: [{ time: 0, zoom: 1 }, { time: 2, zoom: 2, easing: 'easeOut' }] });
    expect(last).toContain('last camera keyframe');
    const first = await codeOf({ keyframes: [{ time: 0, zoom: 1, easing: 'easeOut' }, { time: 2, zoom: 2 }] });
    expect(first).not.toContain('last camera keyframe');
    const loop = await codeOf({ loop: true, keyframes: [{ time: 0, zoom: 1 }, { time: 2, zoom: 2, easing: 'easeOut' }] });
    expect(loop).not.toContain('last camera keyframe');
  });

  it('a named easing is checked against the studio list', async () => {
    expect(await codeOf({ keyframes: [{ time: 0, zoom: 1, easing: 'easeOut' }, { time: 2, zoom: 2 }] })).toContain('missingEasings');
    expect(await codeOf({ keyframes: [{ time: 0, zoom: 1 }, { time: 2, zoom: 2 }] })).not.toContain('missingEasings');
  });

  it('the description says which move an easing shapes, and its example has none on the last key', () => {
    const tool = PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_camera_animate')!;
    expect(tool.description).toContain('LEAVING this keyframe');
    expect(tool.description).not.toMatch(/"time": 6[^}]*"easing"/);
  });
});
