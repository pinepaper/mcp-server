/** Two keyframe ops on one item: moves at separate times both play; at overlapping times the later op still wins. */
import { describe, it, expect } from 'bun:test';
import { planKeyframeMerges } from '../../types/code-generator.js';

const op = (keys: Array<[number, Record<string, unknown>]>) => ({ type: 'keyframe_animate', itemId: 'eye', keyframes: keys.map(([time, properties]) => ({ time, properties })) });
const track = (ops: ReturnType<typeof op>[], p: string) => planKeyframeMerges(ops).merged.get(0)!.keyframes.map((k) => [k.time, k.properties![p]]);

describe('keyframe ops joined on one item', () => {
  const blink = (t: number) => op([[t, { scaleY: 1 }], [t + 0.1, { scaleY: 0 }], [t + 0.2, { scaleY: 1 }]]);
  it('keeps each of two moves of one property at separate times, in either order', () => {
    const both = [[1, 1], [1.1, 0], [1.2, 1], [2, 1], [2.1, 0], [2.2, 1]];
    expect(track([blink(1), blink(2)], 'scaleY')).toEqual(both);
    expect(track([blink(2), blink(1)], 'scaleY')).toEqual(both);
  });
  it('holds the end of the first move until the second starts', () => {
    const ops = [op([[0, { x: 0 }], [1, { x: 50 }]]), op([[2, { x: 50 }], [3, { x: 90 }]]), op([[1.5, { opacity: 1 }]])];
    expect(track(ops, 'x')).toEqual([[0, 0], [1, 50], [1.5, 50], [2, 50], [3, 90]]);
  });
  it('lets the later op win where they overlap, and leaves the ops it was given alone', () => {
    const ops = [op([[0, { x: 0 }], [2, { x: 10 }]]), op([[1, { x: 100 }], [3, { x: 300 }]])];
    const before = JSON.stringify(ops);
    expect(track(ops, 'x')).toEqual([[0, 100], [1, 100], [2, 200], [3, 300]]);
    planKeyframeMerges([blink(1), blink(2)]);
    expect(JSON.stringify(ops)).toBe(before);
  });
});
