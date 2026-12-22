/** A batch reply names every item with a layout problem without spelling out the same warning for each. */
import { describe, expect, it } from 'bun:test';
import { compactLint, compactReplyLint, newLintOnly } from '../../tools/lint-reply.js';

const low = (n: number) => ({ code: 'TEXT_LOW_CONTRAST', severity: 'warning', itemId: `t${n}`, lc: 40 + n, suggestedColor: `#aabbc${n}`, message: `Text "${n}" has low contrast` });

describe('layout warnings in a batch reply', () => {
  it('keeps three in full and names every other item with its fix', () => {
    const out = compactLint([0, 1, 2, 3, 4, 5].map(low));
    expect(out.slice(0, 3)).toEqual([low(0), low(1), low(2)]);
    expect(out[3]).toEqual({ code: 'TEXT_LOW_CONTRAST', severity: 'warning', more: 3, items: [3, 4, 5].map((n) => ({ itemId: `t${n}`, suggestedColor: `#aabbc${n}` })) });
    expect(out).toHaveLength(4);
  });
  it('says which text each item covers', () => {
    const over = (n: number) => ({ code: 'FOREGROUND_OVER_TEXT', itemId: `d${n}`, textId: `q${n}`, message: 'm' });
    expect(compactLint([1, 2, 3, 4, 5].map(over))[3]).toEqual({ code: 'FOREGROUND_OVER_TEXT', more: 2, items: [{ itemId: 'd4', textId: 'q4' }, { itemId: 'd5', textId: 'q5' }] });
    expect(newLintOnly([over(1)], [{ ...over(1), textId: 'other' }])).toHaveLength(1);
  });
  it('leaves a short list, and each code, alone', () => {
    const list = [low(0), low(1), low(2), low(3), { code: 'TEXT_OCCLUDED', itemId: 'a', message: 'm' }];
    expect(compactLint(list)).toHaveLength(5);
    expect(compactLint(list)).toEqual(expect.arrayContaining(list));
  });
  it('the export repeats only what is new, whatever its numbers say about the same item', () => {
    expect(newLintOnly([low(1)], [{ ...low(1), lc: 12 }, low(2), { ...low(1), code: 'TEXT_CLIPS_FRAME' }])).toEqual([low(2), { ...low(1), code: 'TEXT_CLIPS_FRAME' }]);
    expect(newLintOnly(undefined, [low(1)])).toEqual([low(1)]);
  });
  it('shortens both lists of a reply', () => {
    const reply = { lintWarnings: [0, 1, 2, 3, 4].map(low), result: { export: { lintWarnings: [5, 6, 7, 8, 9].map(low) } } };
    expect(compactReplyLint(reply)).toBe(true);
    expect(reply.lintWarnings).toHaveLength(4);
    expect(reply.result.export.lintWarnings).toHaveLength(4);
    expect(compactReplyLint({ result: {} })).toBe(false);
  });
});
