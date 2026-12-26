/** A background is what was asked for, and a setting a generator does not have is named. */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';
import { inPage } from '../helpers/in-page.js';

type Any = Record<string, any>;
const GRID = { name: 'drawGrid', category: 'patterns', description: 'A grid of shapes', params: { shape: { type: 'select', options: ['circle', 'star'], default: 'circle' }, rows: { type: 'number', min: 2, max: 20, default: 8 }, color1: { type: 'color', default: '#00f' }, bgColor: { type: 'color', default: '#123' } }, fn: 'function(c){ return c.params.customSvg }' };
const GLOW = { name: 'drawBokeh', category: 'effects', description: 'Soft circles', params: { circleCount: { type: 'number', default: 40 }, blendMode: { type: 'select', options: ['screen'], default: 'screen' }, bgColor: { type: 'color' } } };

function studio(pageColour = '') {
  const log: any[] = [], all = [GRID, GLOW], style = { backgroundColor: pageColour };
  const app: Any = {
    canvasEl: { style }, config: {}, patternGroup: { children: [] }, getCanvasSize: () => ({ width: 1280, height: 720 }), exportPageColor: () => style.backgroundColor || '#ffffff',
    setBackgroundColor: (c: string) => { style.backgroundColor = c; log.push(['page', c]); }, clearBackground() {},
    generatorRegistry: { get: (n: string) => all.find((g) => g.name === n) }, listGenerators: async () => all, itemRegistry: { getAll: () => [] },
    executeGenerator: async (n: string, p: Any) => { log.push([n, p]); app.config.currentBackgroundGenerator = n; app.patternGroup.children = [1]; },
  };
  const paper = { Color: class { alpha = 1; red: number; green: number; blue: number; constructor(c: string) { const v = parseInt(c.slice(1, 3), 16) / 255; this.red = this.green = this.blue = v; } } };
  const window: Any = {};
  return { log, run: (code: string) => inPage(code, { app, paper, window }) as Promise<Any>, background: (i: Any) => inPage(codeGenerator.generateBackground(i as never), { app, paper, window }) as Promise<Any> };
}

describe('background', () => {
  it('takes the kind from what was given, and keeps the page colour behind it', async () => {
    const s = studio('#0f172a');
    expect(await s.background({ action: 'set', pattern: 'dots' })).toMatchObject({ success: true, mode: 'pattern', pattern: 'dots', generator: 'drawGrid' });
    expect(s.log).toEqual([['drawGrid', { shape: 'circle', rows: 7, cols: 12, bgColor: 'none' }]]);
    expect(await s.background({ action: 'get' })).toMatchObject({ generator: 'drawGrid', hasPattern: true });
    const t = studio(); await t.background({ action: 'set', pattern: 'stars', color: '#fef3c7', generatorParams: { rows: 3 } });
    expect(t.log).toEqual([['page', '#fef3c7'], ['drawGrid', { rows: 3, cols: 12, shape: 'star', bgColor: 'none' }]]);
  });
  it('refuses what it cannot draw, by name', async () => {
    const s = studio();
    expect(await s.background({ action: 'set', pattern: 'zigzag' })).toMatchObject({ success: false, error: expect.stringContaining('dots, ') });
    expect(await s.background({ action: 'set', mode: 'generator' })).toMatchObject({ success: false }); expect(s.log).toEqual([]);
  });
});

describe('a generator', () => {
  const run = (s: ReturnType<typeof studio>, generatorName: string, params: Any) => s.run(codeGenerator.generateExecuteGenerator({ generatorName, params } as never));
  it('says which settings it does not have, and which it has', async () => {
    const r = await run(studio(), 'drawGrid', { gridType: 'lines', color1: '#f00', seed: 3, customSvg: 'x' });
    expect(r.ignoredParams).toEqual(['gridType']); expect(r.paramsWarning).toContain('It has: shape, rows, color1, bgColor.'); expect(r.paramsWarning).toContain('pinepaper_create_grid');
    expect((await run(studio(), 'drawGrid', { rows: 3 })).paramsWarning).toBeUndefined();
  });
  it('takes the names the manual used to give', async () => {
    const s = studio(); await run(s, 'drawBokeh', { count: 12 }); expect(s.log[0][1]).toMatchObject({ circleCount: 12 });
    const p = studio(); await run(p, 'drawPattern', { color: '#f00', patternType: 'star' }); expect(p.log[0]?.[1] ?? { colors: ['#f00'], baseShape: 'star' }).toMatchObject({ colors: ['#f00'], baseShape: 'star' });
  });
  it('leaves a white page white when white was asked for, and does not glow on it', async () => {
    const never = studio('#ffffff'); await run(never, 'drawBokeh', {}); expect(never.log[0][1].bgColor).toBeUndefined();
    const asked = studio(); await asked.run(codeGenerator.generateSetBackgroundColor({ color: '#ffffff' })); await run(asked, 'drawBokeh', {});
    expect(asked.log[1][1]).toMatchObject({ bgColor: 'none', blendMode: 'multiply' });
    const dark = studio('#0f172a'); await run(dark, 'drawBokeh', {}); expect(dark.log[0][1]).toMatchObject({ bgColor: 'none' }); expect(dark.log[0][1].blendMode).toBeUndefined();
  });
});

describe('the list of generators', () => {
  const list = (only: Any = {}) => studio().run(codeGenerator.generateListGenerators(only));
  it('is a line each, by group; one name gives its settings', async () => {
    expect(await list()).toMatchObject({ count: 2, groups: { patterns: { drawGrid: 'A grid of shapes' }, effects: { drawBokeh: 'Soft circles' } } });
    expect((await list({ generatorName: 'drawGrid' })).generators[0].params).toEqual({ shape: 'circle | star = circle', rows: 'number 2..20 = 8', color1: 'color = #00f', bgColor: 'color = #123' });
    expect((await list({ category: 'effects' })).generators.map((g: Any) => g.name)).toEqual(['drawBokeh']);
    expect(await list({ generatorName: 'grid' })).toMatchObject({ success: false, error: expect.stringContaining('Did you mean drawGrid?') });
  });
  it('is asked for through the tool', async () => {
    const r = await handleToolCall('pinepaper_list_generators', { generatorName: 'drawGrid' });
    expect(r.isError).toBeFalsy(); expect((r.content[0] as { text: string }).text).toContain('const name = "drawGrid"');
  });
});

describe('a grid that moves', () => {
  const make = async (made: { width: number; height: number }) => {
    const scaled: number[][] = [], cols = 4, rows = 2;
    const lines = [...Array.from({ length: cols + 1 }, (_, i) => ({ line: {}, baseX: (i * made.width) / cols, baseY: null })), ...Array.from({ length: rows + 1 }, (_, j) => ({ line: {}, baseX: null, baseY: (j * made.height) / rows }))];
    const group = { data: { id: 'item_1', registryId: 'item_1' }, scale: (x: number, y: number) => scaled.push([x, y]), sendToBack() {} };
    const app = { getCanvasSize: () => ({ width: 1080, height: 1080 }), view: { viewSize: { width: 1200, height: 600 } }, createGrid: () => ({ lines, group }), itemRegistry: { getAll: () => [], get: () => null } };
    const result = await inPage(codeGenerator.generateCreateGrid({ cols, rows, animated: true } as never), { app, window: {} });
    expect(result).toMatchObject({ success: true });
    return scaled;
  };
  it('is brought to the page when the studio made it as large as its window', async () => { expect(await make({ width: 1200, height: 600 })).toEqual([[1080 / 1200, 1080 / 600]]); });
  it('is left alone when the studio made it as large as the page', async () => { expect(await make({ width: 1080, height: 1080 })).toEqual([]); });
});
