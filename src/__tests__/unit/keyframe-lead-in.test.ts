/**
 * leadIn: the seconds the move INTO a key takes, from the item's own look, so one key is a whole move. The start is
 * written as a real key, so every export format has it, and neither route warns that the key shows from the start.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { KeyframeSchema } from '../../types/schemas.js';
import { withKeyframeDefaults } from '../../tools/batch-macros.js';

type Key = { time: number; properties: Record<string, unknown>; leadIn?: number; enterDuration?: number };
const color = (css: string) => ({ toCSS: () => css });

const run = (keyframes: Array<Record<string, unknown>>, item: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
  const it: any = { data: {}, opacity: 0.2, position: { x: 300, y: 100 }, scaling: { x: 1, y: 1 }, rotation: 0, fillColor: color('#ff0000'), ...item };
  const entry = { item: it, id: 'item_1' };
  const app: any = {
    getItemById: () => it, itemRegistry: { get: () => entry, getAll: () => [entry] }, historyManager: { saveState() {} },
    addAnimation: (_id: unknown, keys: Key[]) => { it.data.keyframes = keys; },
  };
  const code = codeGenerator.generateKeyframeAnimate({ itemId: 'item_1', keyframes, ...extra } as never);
  const reply = new Function('app', 'return ' + code.replace(/^\/\/.*\n/, '').replace(/;\s*$/, ''))(app) as Record<string, unknown>;
  return { reply, keys: it.data.keyframes as Key[] };
};

describe('leadIn on a keyframe', () => {
  it('is accepted by the schema, and not when negative', () => {
    expect(KeyframeSchema.parse({ time: 2, leadIn: 1, properties: { opacity: 1 } }).leadIn).toBe(1);
    expect(KeyframeSchema.safeParse({ time: 2, leadIn: -1, properties: { opacity: 1 } }).success).toBe(false);
  });
  it('becomes a starting key with the item\'s own values, and nothing is warned about', () => {
    const { reply, keys } = run([{ time: 2, leadIn: 1, properties: { opacity: 1, x: 500, fillColor: '#0000ff' } }]);
    // Held at 0 as well, for animated SVG, which starts a track at its first key.
    expect(keys.map((k) => k.time)).toEqual([0, 1, 2]);
    for (const k of keys.slice(0, 2)) expect(k.properties).toEqual({ opacity: 0.2, x: 300, fillColor: '#ff0000' });
    expect(keys[2]!.leadIn).toBeUndefined();
    expect(reply.firstKeyWarning).toBeUndefined();
    expect(reply.lateKeyWarning).toBeUndefined();
  });
  it('without one, the key is still warned about', () => {
    expect(run([{ time: 2, properties: { opacity: 1 } }]).reply.firstKeyWarning).toContain('leadIn');
  });
  it('takes enterDuration as the same thing, and starts no earlier than 0', () => {
    const { keys } = run([{ time: 2, enterDuration: 5, properties: { opacity: 1 } }]);
    expect(keys.map((k) => [k.time, k.properties.opacity])).toEqual([[0, 0.2], [2, 1]]);
  });
  it('is in the units of the times', () => {
    const { keys } = run([{ time: 2000, leadIn: 1000, properties: { opacity: 1 } }], {}, { timeUnits: 'ms' });
    expect(keys.map((k) => k.time)).toEqual([0, 1000, 2000]);
  });
  it('adds no start for a property an earlier key sets, in the call or on the track', () => {
    const own = run([{ time: 0, properties: { x: 10 } }, { time: 2, leadIn: 1, properties: { x: 50, opacity: 1 } }]).keys;
    expect(own.map((k) => k.properties)).toEqual([{ opacity: 0.2, x: 10 }, { opacity: 0.2 }, { x: 50, opacity: 1 }]);
    const data = { keyframes: [{ time: 0, properties: { opacity: 0.5 } }], originalKeyframeState: { opacity: 0.2, position: { x: 300, y: 100 } } };
    expect(run([{ time: 2, leadIn: 1, properties: { opacity: 1 } }], { data }, { append: true }).keys.map((k) => k.time)).toEqual([2]);
  });
  it('on a keyed item, starts from what the item is without its keys', () => {
    const data = { keyframes: [{ time: 0, properties: { x: 900 } }], originalKeyframeState: { opacity: 0.7, position: { x: 300, y: 100 } } };
    const { keys } = run([{ time: 2, leadIn: 1, properties: { opacity: 1 } }], { data, opacity: 0.9 }, { append: true });
    expect(keys[0]).toEqual({ time: 0, properties: { opacity: 0.7 } });
    expect(keys[1]).toEqual({ time: 1, properties: { opacity: 0.7 } });
  });
  it('adds nothing at 0 when another key comes before the move', () => {
    const { keys } = run([{ time: 1, properties: { x: 10 } }, { time: 4, leadIn: 1, properties: { opacity: 1 } }]);
    expect(keys.map((k) => k.time)).toEqual([1, 3, 4]);
  });
  it('on create_item, the start is what the finished item looks like', () => {
    const item: any = { data: { registryId: 'item_1' }, position: { x: 5, y: 5 }, opacity: 1 };
    const app: any = { create: () => item, historyManager: { saveState() {} } };
    const code = codeGenerator.generateCreateItem({ itemType: 'rectangle', position: { x: 5, y: 5 }, properties: { width: 9, height: 9, opacity: 0.2 }, animationType: 'keyframe', keyframes: [{ time: 2, leadIn: 2, properties: { opacity: 1 } }] } as never);
    new Function('app', code)(app);
    expect(item.data.keyframes.map((k: Key) => [k.time, k.properties.opacity])).toEqual([[0, 0.2], [2, 1]]);
  });
  it('keeps the leadIn for a property whose own value cannot be read', () => {
    const { keys } = run([{ time: 2, leadIn: 1, properties: { mystery: 4 } }]);
    expect(keys).toEqual([{ time: 2, leadIn: 1, properties: { mystery: 4 } }]);
  });
  it('is kept when a batch joins two ops on one item', () => {
    const code = codeGenerator.generateAgentBatchExecute({ operations: [
      { type: 'keyframe_animate', itemId: 'item_1', keyframes: [{ time: 0, properties: { x: 300 } }, { time: 4, properties: { x: 300 } }] },
      { type: 'keyframe_animate', itemId: 'item_1', append: true, keyframes: [{ time: 2, leadIn: 1, properties: { opacity: 1 } }] },
    ] } as never);
    const keys = JSON.parse(/\}\)\((\[\{"time":0.*?\])\);/.exec(code)![1]!) as Key[];
    expect(keys.find((k) => k.time === 0)!.properties.opacity).toBeUndefined();
    expect(keys.find((k) => k.time === 2)).toMatchObject({ leadIn: 1, properties: { opacity: 1 } });
    expect(code).not.toContain('late_first_key');
  });
  it('its easing shapes the move, so a default easing reaches it', () => {
    const op = withKeyframeDefaults({ easing: 'easeOut', keyframes: [{ time: 2, leadIn: 1, properties: { opacity: 1 } }, { time: 4, properties: { opacity: 0 } }] }, 'op') as unknown as { keyframes: Array<{ easing?: string }> };
    expect(op.keyframes[0]!.easing).toBe('easeOut');
  });
});
