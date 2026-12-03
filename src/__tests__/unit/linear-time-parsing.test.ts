/**
 * Patterns that read a caller's string must not go quadratic on it. Each of these did: a number written \d*\.?\d+ (a run
 * of digits splits every way), a snippet rewrite that rescanned from every `({ itemId`, and a comment strip that
 * rescanned from every unclosed block-comment opener. The same inputs also pin that the rewrites read what the old ones read.
 */
import { describe, it, expect } from 'bun:test';
import { customRelationReads, PinePaperCodeGenerator } from '../../types/code-generator.js';
import { compileTimeline } from '../../tools/timeline.js';

const ms = (fn: () => unknown) => { const t = performance.now(); fn(); return performance.now() - t; };
const at = (pos: unknown) => compileTimeline({ tweens: [{ to: 'a', vars: { x: 1 }, duration: 1 }, { to: 'b', vars: { x: 1 }, duration: 1, at: pos }], labels: { intro: 2 } } as never);

describe('timeline positions', () => {
  it('reads the same forms as before', () => {
    for (const ok of ['<', '>', '<0.2', '< +=0.5', '>-=.5', '+=0.2', '-= 1', 'intro', 'intro+=0.5', 'intro -= .25', '<  3']) {
      expect(JSON.stringify(at(ok))).not.toContain('is not a position');
    }
    for (const bad of ['<1.', '+=', '+=1.2.3', '< + 1 2']) expect(JSON.stringify(at(bad))).toContain('is not a position');
  });

  it('a long malformed position is refused quickly', () => {
    const digits = '9'.repeat(60000);
    for (const s of [`<${digits}x`, `+=${digits}x`, `intro+=${digits}x`, `<${' '.repeat(60000)}x`]) {
      let out: unknown;
      expect(ms(() => { out = at(s); })).toBeLessThan(1500);
      expect(JSON.stringify(out)).toContain('is not a position');
    }
  });
});

describe('customRelationReads', () => {
  it('ignores params named only in comments, and reads the rest', () => {
    expect(customRelationReads({ a: 1 }, '/* params.gone */ return params.speed; // params.also\n', 'return params?.gain;'))
      .toEqual(['a', 'count', 'gain', 'index', 'speed']);
    expect(customRelationReads({}, 'return params[k];', '')).toBeNull();
    // An opener that never closes is not a comment; what follows it still counts.
    expect(customRelationReads({}, '/* return params.x;', '')).toEqual(['count', 'index', 'x']);
  });

  it('many unclosed comment openers cost one pass', () => {
    const src = '/*'.repeat(100000);
    expect(ms(() => customRelationReads({}, src, ''))).toBeLessThan(1500);
  });
});

describe('a text item with a font to load', () => {
  const gen = new PinePaperCodeGenerator();
  const make = (content: string) => gen.generateCreateItem({ itemType: 'text', position: { x: 0, y: 0 }, properties: { content, fontFamily: 'Lobster', fontSize: 20 } } as never);

  it('returns its result from the async wrapper', () => {
    const code = make('hello');
    expect(code.startsWith('(async function() {')).toBe(true);
    expect(code).toContain('return { itemId');
    expect(code).not.toMatch(/\n\(\{ itemId/);
    expect(code.endsWith(' };\n})();')).toBe(true);
  });

  it('content that repeats the result opener costs one pass', () => {
    const content = '({ itemId'.repeat(40000);
    let code = '';
    expect(ms(() => { code = make(content); })).toBeLessThan(3000);
    expect(code).toContain('return { itemId');
  });
});
