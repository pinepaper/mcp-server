/**
 * Files people have. What needs a studio is checked by `bun run verify:saved-files --studio <url>`; here is what does not: every drawing in the
 * examples and every one kept by a released version is still read and cut into parts, and a colour keyed late begins with the item's own.
 */
import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { drawingAlone, keptText, madeAs } from '../../draw/source.js';
import { splitDrawing } from '../../draw/split.js';
import { codeGenerator } from '../../types/code-generator.js';

const ROOT = join(import.meta.dir, '../../..'), SAVED = join(ROOT, 'scripts/acceptance/saved'), EXAMPLES = join(ROOT, 'docs/examples');
const versions = readdirSync(SAVED);

describe('drawings on disk', () => {
  const files = [...readdirSync(EXAMPLES).map((f) => join(EXAMPLES, f)), ...versions.flatMap((v) => readdirSync(join(SAVED, v)).map((f) => join(SAVED, v, f)))].filter((f) => f.endsWith('.draw.js'));
  it('are read, cut into parts that still parse, and written back whole', () => {
    expect(files.length).toBeGreaterThan(40);
    for (const f of files) {
      const text = readFileSync(f, 'utf8'), made = madeAs(text), source = drawingAlone(text), { segments, marked } = splitDrawing(source);
      expect(made.width! > 0 && made.height! > 0, f).toBe(true);
      expect(segments.length, f).toBeGreaterThan(0);
      expect(marked.replace(/__part\(\d+\);/g, ''), f).toBe(source);
      expect(() => new Function(marked), f).not.toThrow();
      expect(drawingAlone(keptText(source, made as Parameters<typeof keptText>[1])), f).toBe(source);
    }
  });
});

describe('scenes saved by released versions', () => {
  it('each has the pictures it is compared with', () => {
    expect(versions.length).toBeGreaterThan(0);
    for (const v of versions) for (const f of readdirSync(join(SAVED, v)).filter((x) => x.endsWith('.json'))) {
      expect(existsSync(join(SAVED, v, f.replace('.json', '-0.png'))), `${v}/${f}`).toBe(true);
      expect(typeof JSON.parse(readFileSync(join(SAVED, v, f), 'utf8')), f).toBe('object');
    }
  });
});

describe('a colour keyed later than its track begins', () => {
  type Key = { time: number; properties: Record<string, unknown>; easing?: string };
  const colour = (css: string) => ({ toCSS: () => css });
  const given = (keyframes: Key[], data: { keyframes?: unknown; originalKeyframeState?: unknown } = {}, shown = 'orange', append = false): Key[] => {
    let got: Key[] = [];
    const item = { data, fillColor: colour(shown), strokeColor: null, scaling: { x: 1, y: 1 }, position: { x: 0, y: 0 } }, entry = { item, id: 'item_1' };
    const app = { getItemById: () => item, itemRegistry: { get: () => entry, getAll: () => [entry] }, historyManager: { saveState() {} }, addAnimation: (_: unknown, keys: Key[]) => { got = keys; data.keyframes = keys; } };
    const code = codeGenerator.generateKeyframeAnimate({ itemId: 'item_1', keyframes, append } as never);
    new Function('app', `return ${code.replace(/^\/\/.*\n/, '').replace(/;\s*$/, '')}`)(app);
    return got;
  };
  const late: Key[] = [{ time: 0, properties: { x: 0 } }, { time: 2, properties: { x: 9, fillColor: 'blue' } }];
  it("begins with the item's own, and not with whatever was shown last", () => {
    expect(given(late)[0]!.properties).toEqual({ x: 0, fillColor: 'orange' });
    const shownAtItsEnd = { keyframes: [{ time: 0 }], originalKeyframeState: { paint: { fillColor: 'green' } } };
    expect(given(late, shownAtItsEnd, 'blue')[0]!.properties.fillColor).toBe('green');
  });
  it('leaves a track alone that says its first colour, has none, or is added to', () => {
    const said: Key[] = [{ time: 0, properties: { fillColor: 'red' } }, { time: 1, properties: { fillColor: 'blue' } }];
    expect(given(said)[0]!.properties).toEqual({ fillColor: 'red' });
    expect(given([{ time: 0, properties: { x: 0 } }, { time: 1, properties: { x: 5 } }])[0]!.properties).toEqual({ x: 0 });
    expect(given(late, {}, 'orange', true)[0]!.properties).toEqual({ x: 0 });
  });
});
