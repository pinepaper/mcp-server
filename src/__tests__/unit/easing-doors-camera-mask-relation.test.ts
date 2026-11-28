/**
 * The easing doors beside keyframe_animate, measured on production 2026-11-28 before 1.7.1:
 * - a camera keyframe's easing shapes the move LEAVING it (on the last key it drew linear, with no word);
 * - a custom mask whose keys the studio does not read (width and height, no x) came back success and never moved;
 * - grows_from with an easing name the studio lacks drew linear, with no word.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';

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
      maskedItems.set(7, { group, keyframes, maskPath: { bounds: { x: 0, y: 0, width: 200, height: 200 }, rotation: 0 } });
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
    },
  };
  const app = {
    maskingSystem,
    applyAnimatedMask: () => ({ id: 7, data: {} }),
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
