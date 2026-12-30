/**
 * The check that a release keeps its promises (scripts/stable/) has to notice a broken one. Each case here is a change that would
 * stop, alter or add something, and what the check must call it. The check itself runs before a release: `bun run check:stable`.
 */
import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bare, changesBetween, inputChanges, later, onlyNames, provenBetter, type Contract } from '../../../scripts/stable/contract.ts';
import { drawingsIn, paintsOf } from '../../../scripts/stable/drawings.ts';
import { workerScript } from '../../draw/sandbox.js';
import { KIT_NAMES } from '../../draw/kit.js';
import { PARTS, partsUsed } from '../../draw/parts/index.js';

const ROOT = join(import.meta.dir, '..', '..', '..'), STABLE = join(ROOT, 'scripts', 'stable');
type Schema = Parameters<typeof inputChanges>[0];
const steps = (a: Schema, b: Schema): string[] => inputChanges(a, b, 'tool').map((c) => c.step);
const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: 'object', properties, required }) as Schema;

describe('an argument that is narrower than it was breaks a caller', () => {
  const cases: Array<[string, Schema, Schema]> = [
    ['it is gone', object({ a: { type: 'string' } }), object({})],
    ['it must be given', object({ a: { type: 'string' } }), object({ a: { type: 'string' } }, ['a'])],
    ['a new one must be given', object({}), object({ a: { type: 'string' } }, ['a'])],
    ['it takes one type less', { type: ['string', 'null'] }, { type: 'string' }],
    ['it takes a list only', { type: 'string' }, { type: 'string', enum: ['x'] }],
    ['the list is shorter', { type: 'string', enum: ['x', 'y'] }, { type: 'string', enum: ['x'] }],
    ['the most is less', { type: 'number', maximum: 2 }, { type: 'number', maximum: 1 }],
    ['the least is more', { type: 'number', minimum: 0 }, { type: 'number', minimum: 1 }],
    ['what it is when left out', { type: 'number', default: 30 }, { type: 'number', default: 60 }],
    ['other keys are refused', { type: 'object' }, { type: 'object', additionalProperties: false }],
    ['inside a list of objects', { type: 'array', items: object({ a: { type: 'string' } }) }, { type: 'array', items: object({}) }],
    ['one of its shapes is gone', { anyOf: [{ type: 'string' }, { type: 'number' }] }, { anyOf: [{ type: 'string' }] }],
  ];
  for (const [what, a, b] of cases) it(what, () => expect(steps(a, b)).toContain('breaking'));
});

describe('an argument that is wider than it was breaks nobody', () => {
  const cases: Array<[string, Schema, Schema]> = [
    ['a new one that may be left out', object({}), object({ a: { type: 'string' } })],
    ['one that may be left out now', object({ a: { type: 'string' } }, ['a']), object({ a: { type: 'string' } })],
    ['a longer list', { type: 'string', enum: ['x'] }, { type: 'string', enum: ['x', 'y'] }],
    ['a whole number that may be any number', { type: 'integer' }, { type: ['number', 'string'] }],
    ['a higher limit', { type: 'number', maximum: 1 }, { type: 'number', maximum: 2 }],
    ['one more shape', { anyOf: [{ type: 'string' }] }, { anyOf: [{ type: 'string' }, { type: 'number' }] }],
  ];
  for (const [what, a, b] of cases) it(what, () => expect(steps(a, b)).toEqual(['added']));
});

it('an argument called description is an argument, and the description of one is not', () => {
  expect(bare(object({ description: { type: 'string', description: 'words' } }))).toEqual({ type: 'object', required: [], properties: { description: { type: 'string' } } } as Schema & object);
});

describe('the recorded stable version', () => {
  const recorded = JSON.parse(readFileSync(join(STABLE, 'stable.json'), 'utf8')) as { contract: Contract; drawings: Record<string, { paints: string }> };
  const changed = (f: (c: Contract) => void): string[] => { const c = structuredClone(recorded.contract); f(c); return [...new Set(changesBetween(recorded.contract, c).map((x) => x.step))]; };

  it('is the same as itself', () => expect(changed(() => {})).toEqual([]));
  it('names a tool that is gone, in its toolkit too', () => expect(changed((c) => { delete c.tools.pinepaper_draw; c.toolkits.full = c.toolkits.full!.filter((n) => n !== 'pinepaper_draw'); })).toEqual(['breaking']));
  it('names an answer without a field it had', () => expect(changed((c) => { c.refusals['draw with nothing'] = { isError: true, body: {} }; })).toEqual(['breaking']));
  it('names another film quality', () => expect(changed((c) => { c.drawing.mp4Quality = 5; })).toEqual(['picture']));
  it('names other instructions', () => expect(changed((c) => { c.guidance['instructions, full'] = 'other'; })).toEqual(['guidance']));
  it('names other words in an argument, a helper, a prompt and a guide', () => {
    for (const kind of ['description', 'argument', 'helper', 'prompt', 'guide']) {
      const key = Object.keys(recorded.contract.guidance).filter((k) => k.startsWith(`${kind}, `)).at(-1)!;
      expect(changed((c) => { c.guidance[key] += ' Always end on a still.'; }), key).toEqual(['guidance']);
    }
  });
  it('names a new prompt and a new guide, which are new words about how to work', () => {
    expect(changed((c) => { c.prompts.push('new'); c.guidance['prompt, new'] = 'Do this.'; })).toEqual(['guidance']);
    expect(changed((c) => { c.resources.push('skill://new/SKILL.md'); c.guidance['guide, skill://new/SKILL.md'] = 'Do this.'; })).toEqual(['guidance']);
  });
  it('lets a new helper be named where the others are', () => {
    const told = 'description, pinepaper_draw (as a session starts)', add = (words: string) => (c: Contract): void => {
      (c.drawing.parts as Record<string, string>).glow = 'pts, opts'; c.guidance['helper, glow'] = 'How to call it.';
      expect(c.guidance[told]).toContain('filmFinish'); c.guidance[told] = c.guidance[told]!.replace('filmFinish', words);
    };
    expect(changed(add('filmFinish, glow'))).toEqual(['added']);
    expect(changed(add('filmFinish, glow, best for metal')).sort()).toEqual(['added', 'guidance']);
  });
  it('names a new setting', () => expect(changed((c) => { c.settings.push('PINEPAPER_NEW'); })).toEqual(['added']));
  it('holds drawings that all ran', () => {
    expect(Object.keys(recorded.drawings).length).toBeGreaterThan(50);
    expect(Object.entries(recorded.drawings).filter(([, d]) => !/^[0-9a-f]{24}$/.test(d.paints))).toEqual([]);
  });
});

it('tells an earlier, a later and a new major version apart', () => {
  expect(['1.7.16', '1.7.17', '1.7.18', '1.8.0-next.1', '2.0.0'].map((v) => later('1.7.17', v))).toEqual(['no', 'same', 'yes', 'yes', 'major']);
});

it('takes no word away and lets only names in', () => {
  const names = new Set(['glow']);
  expect(onlyNames('one of (maze, walker)', 'one of (maze, walker, glow)', names)).toBe(true);
  expect(onlyNames('one of (maze, walker)', 'one of (maze, glow)', names)).toBe(false);
  expect(onlyNames('one of (maze, walker)', 'only one of (maze, walker)', names)).toBe(false);
});

it('believes a comparison only when it is about these words, large enough and won', () => {
  const won = { stable: '1.0.0', guidance: 'abc', wins: 15, ties: 2, losses: 7 };
  expect(provenBetter(won, '1.0.0', 'abc')).toBeNull();
  expect(provenBetter({ ...won, wins: 12, ties: 0, losses: 12 }, '1.0.0', 'abc')).toContain('not better');
  expect(provenBetter({ ...won, wins: 9, ties: 0, losses: 0 }, '1.0.0', 'abc')).toContain('24 are needed');
  expect(provenBetter({ ...won, wins: 30, losses: -6 }, '1.0.0', 'abc')).toContain('whole numbers');
  expect(provenBetter(won, '1.0.1', 'abc')).toContain('not 1.0.1');
  expect(provenBetter(won, '1.0.0', 'abd')).toContain('other words');
});

describe('the fixed drawings', () => {
  const own = drawingsIn(join(STABLE, 'drawings'));
  it('use every helper, so a new one needs a drawing here', () => {
    const all = own.map(([, s]) => s).join('\n'), used = new Set(partsUsed(all));
    expect(PARTS.map((p) => p.name).filter((n) => !used.has(n))).toEqual([]);
    expect(KIT_NAMES.filter((n) => !new RegExp(`\\b${n}\\b`).test(all))).toEqual([]);
  });
  it('paint the same twice, and otherwise when a helper changes', async () => {
    for (const [name, source] of own) {
      const once = await paintsOf(source, workerScript);
      expect(await paintsOf(source, workerScript), name).toBe(once);
      if (name === 'helper-everyday.draw.js') expect(await paintsOf(source, (s) => workerScript(s).replace('u * u * (3 - 2 * u)', 'u'))).not.toBe(once);
    }
  });
});
