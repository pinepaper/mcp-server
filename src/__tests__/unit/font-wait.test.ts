/** A font host that never answers: a scene still opens, in seconds, and the typefaces that did not come are named. */
import { describe, expect, it } from 'bun:test';
import { LOAD_FACES_JS } from '../../types/code-generator.js';

describe('waiting for typefaces', () => {
  const run = async (loads: () => Promise<unknown>, has: (family: string) => boolean) => {
    const asked: string[] = [], texts = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((fontFamily) => ({ fontFamily, fontWeight: '800', content: 'x' }));
    const document = { fonts: { load: (f: string) => { asked.push(f); return loads(); }, forEach() {} }, createElement: () => ({}), head: { appendChild() {} } };
    const app = { checkFont: (f: string) => ({ available: has(f) }), ensureFontsLoaded: () => new Promise(() => {}) };
    const began = performance.now(), code = LOAD_FACES_JS.replace('setTimeout(res, 5000)', 'setTimeout(res, 60)');
    expect(code).not.toBe(LOAD_FACES_JS);
    const missing = await new Function('app', 'document', `return ${code}`)(app, document)(texts) as string[];
    return { missing, ms: performance.now() - began, asked: new Set(asked).size };
  };
  it('has one limit for all of them together', async () => {
    const r = await run(() => new Promise(() => {}), () => false);
    expect(r.missing.sort()).toEqual(['Five', 'Four', 'One', 'Six', 'Three', 'Two']);
    expect(r.ms).toBeLessThan(1000);
    expect(r.asked).toBe(6);
  });
  it('does not wait when they are there', async () => {
    const r = await run(async () => [], () => true);
    expect(r.missing).toEqual([]);
    expect(r.ms).toBeLessThan(55);
  });
});
