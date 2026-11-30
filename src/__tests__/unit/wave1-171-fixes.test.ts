import { describe, it, expect } from 'bun:test';
import { PinePaperCodeGenerator, normalizeEmitterSpec } from '../../types/code-generator.js';
import { compileChoreography } from '../../tools/choreograph.js';

const gen = new PinePaperCodeGenerator();

describe('1.7.1 Wave-1 companion fixes', () => {
  it('EASELAST170: emits warningCode keyframe_last_easing_unused when !loop under easingAt:departure and suppresses on loop:true', () => {
    const codeNoLoop = gen.generateKeyframeAnimate({
      itemId: 'item_1',
      easingAt: 'departure',
      loop: false,
      keyframes: [
        { time: 0, properties: { x: 0 }, easing: 'easeOut' },
        { time: 2, properties: { x: 200 }, easing: 'easeInOut' },
      ],
    });
    expect(codeNoLoop).toContain('keyframe_last_easing_unused');

    const codeLoop = gen.generateKeyframeAnimate({
      itemId: 'item_1',
      easingAt: 'departure',
      loop: true,
      keyframes: [
        { time: 0, properties: { x: 0 }, easing: 'easeOut' },
        { time: 2, properties: { x: 200 }, easing: 'easeInOut' },
      ],
    });
    expect(codeLoop).not.toContain('keyframe_last_easing_unused');
  });

  it('EMITCONT170: continuous mode with rate/start/end AND bursts does not emit the burst-only warning', () => {
    // The warning is only reachable when the spec has `bursts` (Array.isArray(spec.bursts)); without them this
    // passes on main too and proves nothing.
    const base = { color: '#ff0000', size: 20, speed: 400, rate: 10, x: 480, y: 720, end: 2, lifetime: 5, bursts: [{ at: 0, count: 20 }] };
    const res = normalizeEmitterSpec({ ...base, mode: 'continuous' });
    expect(res.warnings).toEqual([]);
    // The same spec as a plain burst emitter DOES warn: the check can fail.
    const burst = normalizeEmitterSpec({ ...base });
    expect(burst.warnings.some((w: string) => /not read by a burst emitter/.test(w))).toBe(true);
  });

  it('CHOREOHEIGHT37: compileChoreography uses authoredHeight when supplied (480 -> arc 960, hop 576)', () => {
    const out = compileChoreography(
      {
        x: 540,
        y: 660,
        w: 90,
        h: 160,
        sx: 1,
        sy: 1,
        rot: 0,
        headAbove: 297,
        feetBelow: 240,
        authoredHeight: 480,
      },
      { x: 0, y: 0, width: 1080, height: 1080 },
      [
        { verb: 'fly', to: { x: 540, y: 660 }, at: 0, duration: 1 },
        { verb: 'hop', at: 1.5, duration: 0.7 },
      ],
    );
    const flyArc = out.defaultsUsed?.find((d) => d.verb === 'fly' && d.setting === 'arc');
    const hopHeight = out.defaultsUsed?.find((d) => d.verb === 'hop' && d.setting === 'height');
    expect(flyArc?.value).toBe(960);
    expect(hopHeight?.value).toBe(576);
  });

  it('FLIPKEY0: suppresses legacy __flipRot warning on studios with _preservesFlipRotation === true, keeps it on older studios', () => {
    const code = gen.generateKeyframeAnimate({
      itemId: 'item_flip',
      keyframes: [
        { time: 0, properties: { rotation: 0 } },
        { time: 2, properties: { rotation: 45 } },
      ],
    });
    const runWith = (preserves: boolean) => new Function('app', code.replace(/^[\s\S]*?(?=\(function\s*\()/, 'return '))({
      _preservesFlipRotation: preserves,
      getItemById: () => ({ scaling: { x: 0.25, y: -0.25 }, rotation: -180, data: { registryId: 'item_flip', keyframes: [] } }),
      itemRegistry: { get: () => ({ scaling: { x: 0.25, y: -0.25 }, rotation: -180, data: { registryId: 'item_flip', keyframes: [] } }) },
      authoredRotation: (it: { rotation: number }) => it.rotation,
      addAnimation() {},
      historyManager: { saveState() {} },
    });
    const newStudioRes = runWith(true);
    expect(newStudioRes.warning).toBeUndefined();
    const oldStudioRes = runWith(false);
    expect(oldStudioRes.warning).toContain('flipped horizontally');
  });

  it('TXTALIGN40: create_item with fit and textAlign center/right forwards boxLeft: position.x to app.fitText', () => {
    const calls: unknown[] = [];
    const code = gen.generateCreateItem({
      itemType: 'text',
      position: { x: 25, y: 100 },
      properties: { content: 'Headline', textAlign: 'center', fit: { maxWidth: 340 } },
    } as never);
    const item = { className: 'PointText', data: { registryId: 't1' }, bringToFront() {} };
    const app = {
      create: () => item,
      historyManager: { saveState() {} },
      fitText: (_i: unknown, box: unknown) => { calls.push(box); return { ok: true, fontSize: 32, lines: 1, fits: true }; },
    };
    new Function('app', code.replace(/\(\{ itemId[\s\S]*\}\);\s*$/, ''))(app);
    expect(calls).toEqual([{ maxWidth: 340, boxLeft: 25 }]);
  });
});
