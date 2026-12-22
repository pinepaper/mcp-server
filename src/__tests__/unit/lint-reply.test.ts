/** A batch reply names every item with a layout problem without spelling out the same warning for each. */
import { describe, expect, it } from 'bun:test';
import { firstKeyEasingNoEffect } from '../../types/code-generator.js';
import { compactExportLint, compactLint, compactRepeats, compactReplyLint, groupProblems, newLintOnly } from '../../tools/lint-reply.js';

const low = (n: number) => ({ code: 'TEXT_LOW_CONTRAST', severity: 'warning', itemId: `t${n}`, lc: 40 + n, suggestedColor: `#aabbc${n}`, message: `Text "${n}" has low contrast` });

describe('layout warnings in a batch reply', () => {
  it('keeps one in full and names every other item with its fix', () => {
    const out = compactLint([0, 1, 2, 3].map(low));
    expect(out).toEqual([low(0), { code: 'TEXT_LOW_CONTRAST', severity: 'warning', more: 3, items: [1, 2, 3].map((n) => ({ itemId: `t${n}`, suggestedColor: `#aabbc${n}` })) }]);
  });
  it('says which text each item covers', () => {
    const over = (n: number) => ({ code: 'FOREGROUND_OVER_TEXT', itemId: `d${n}`, textId: `q${n}`, message: 'm' });
    expect(compactLint([1, 2, 3].map(over))[1]).toEqual({ code: 'FOREGROUND_OVER_TEXT', more: 2, items: [{ itemId: 'd2', textId: 'q2' }, { itemId: 'd3', textId: 'q3' }] });
    expect(newLintOnly([over(1)], [{ ...over(1), textId: 'other' }])).toHaveLength(1);
  });
  it('leaves a short list, and each code, alone', () => {
    const list = [low(0), low(1), { code: 'TEXT_OCCLUDED', itemId: 'a', message: 'm' }];
    expect(compactLint(list)).toHaveLength(3);
    expect(compactLint(list)).toEqual(expect.arrayContaining(list));
  });
  it('the export repeats only what is new, whatever its numbers say about the same item', () => {
    expect(newLintOnly([low(1)], [{ ...low(1), lc: 12 }, low(2), { ...low(1), code: 'TEXT_CLIPS_FRAME' }])).toEqual([low(2), { ...low(1), code: 'TEXT_CLIPS_FRAME' }]);
    expect(newLintOnly(undefined, [low(1)])).toEqual([low(1)]);
  });
  it('shortens both lists of a reply', () => {
    const reply = { lintWarnings: [0, 1, 2, 3, 4].map(low), result: { export: { lintWarnings: [5, 6, 7, 8, 9].map(low) } } };
    expect(compactReplyLint(reply)).toBe(true);
    expect(reply.lintWarnings).toHaveLength(2);
    expect(reply.result.export.lintWarnings).toHaveLength(2);
    expect(compactReplyLint({ result: {} })).toBe(false);
  });
});

describe('repeats in a batch reply', () => {
  const filter = (index: number, extra = {}) => ({ index, success: true, result: { success: true, filterId: `f${index}`, filterType: 'blur', target: { namePattern: 'a' }, ...extra } });
  it('counts filters that landed, and keeps one with something to say or that failed', () => {
    const failed = { index: 9, success: false, error: 'no' };
    const reply = { result: { results: [filter(1), filter(2), filter(3), filter(4, { note: 'x' }), failed], resultsOmitted: 5 } as Record<string, unknown> };
    expect(compactRepeats(reply)).toBe(true);
    expect(reply.result.results).toEqual([filter(4, { note: 'x' }), failed]);
    expect(reply.result).toMatchObject({ resultsOmitted: 8, filtersApplied: { blur: 3 } });
  });
  it('gives the keyframe-gap advice once and says how many more items it applies to', () => {
    const gap = (message: string, count: number, id: string) => ({ code: 'property_gaps', message, count, sampleItemIds: [id] });
    const reply = { result: { warnings: ['other', gap('a', 4, 'i1'), gap('b', 2, 'i2'), gap('c', 1, 'i3')] as unknown[] } };
    compactRepeats(reply);
    expect(reply.result.warnings).toEqual(['other', { ...gap('a', 4, 'i1'), alsoOn: { count: 3, sampleItemIds: ['i2', 'i3'] } }]);
  });
  it('says an engine warning once, and keeps what only one list has', () => {
    const w = { code: 'first_key', message: 'item_1: easing on the first key' };
    const reply: Record<string, unknown> = {
      result: {}, governor: { warnings: ['item_7: easing on the first key', 'only here'], engineWarnings: [w] },
      receipts: { calls: 2, notes: [{ door: 'addAnimation', target: { id: 'item_1' }, warnings: [w] }, { door: 'create', warnings: [{ message: 'font has no 700' }] }] },
    };
    compactRepeats(reply);
    expect(reply.governor).toEqual({ warnings: ['only here'], engineWarnings: [w] });
    expect((reply.receipts as { notes: unknown[] }).notes).toEqual([{ door: 'create', warnings: [{ message: 'font has no 700' }] }]);
  });
  it('lists one reason with every place it applies to', () => {
    expect(groupProblems([{ path: 'a', message: 'x' }, { path: 'b', message: 'y' }, { path: 'c', message: 'x' }])).toEqual([{ path: 'a', reason: 'x', alsoAt: ['c'] }, { path: 'b', reason: 'y' }]);
  });
  it('says nothing about a first key whose easing every other key has too', () => {
    const keys = (...e: Array<string | undefined>) => e.map((easing, time) => ({ time, properties: { x: time }, ...(easing ? { easing } : {}) })) as never;
    expect(firstKeyEasingNoEffect(keys('easeOut', 'easeOut', 'easeOut'))).toBeNull();
    expect(firstKeyEasingNoEffect(keys('easeOut', undefined))).toContain("'easeOut'");
    expect(firstKeyEasingNoEffect(keys('easeOut', 'easeIn'))).toContain("'easeOut'");
  });
});

describe('layout warnings on an export', () => {
  it('are folded once, and not said again as fidelity', () => {
    const lintWarnings = Array.from({ length: 60 }, (_, i) => ({ ...low(1), itemId: `t${i}`, message: `Text "${i}" has low contrast` }));
    const other = { code: 'audio_dropped', message: 'one sound was left out' };
    const result = { lintWarnings: [...lintWarnings] as unknown[], fidelity: { warnings: [...lintWarnings.map((w) => ({ code: w.code, message: w.message, items: [w.itemId] })), other] as unknown[] } };
    compactExportLint(result);
    expect(result.lintWarnings).toHaveLength(2);
    expect((result.lintWarnings[1] as { more: number }).more).toBe(59);
    expect(result.fidelity.warnings).toEqual([other]);
  });
  it('a folded entry repeats only the items the batch did not name', () => {
    const folded = compactLint([0, 1, 2, 3].map(low));
    expect(newLintOnly([0, 1, 2].map(low), folded)).toEqual([{ code: 'TEXT_LOW_CONTRAST', severity: 'warning', more: 1, items: [{ itemId: 't3', suggestedColor: '#aabbc3' }] }]);
    expect(newLintOnly([0, 1, 2, 3].map(low), folded)).toEqual([]);
  });
  it('keyframe advice given once is not given again in the engine\'s words', () => {
    const w = { code: 'keyframe_first_easing_unused', message: 'easing is on the FIRST key of item_1' };
    const reply = { result: { warnings: [{ code: w.code, message: 'said' }] }, governor: { warnings: [`${w.message} (+27 similar)`], engineWarnings: [w, { code: 'other', message: 'kept' }] } } as Record<string, never>;
    compactRepeats(reply);
    expect(reply.governor).toEqual({ engineWarnings: [{ code: 'other', message: 'kept' }] } as never);
  });
});
