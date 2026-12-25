/** A chart that draws itself begins empty. A still for which nobody chose a second shows it whole. */
import { describe, expect, it } from 'bun:test';
import { CHARTS_DRAWN_AT_JS, codeGenerator } from '../../types/code-generator.js';
import { inPage } from '../helpers/in-page.js';

const at = (...charts: Array<Record<string, unknown>>): number =>
  inPage(`${CHARTS_DRAWN_AT_JS}()`, { app: { chartSystem: { _charts: new Map(charts.map((c, i) => [i, { group: { parent: {} }, ...c }])) } } });

describe('when the charts of a page are whole', () => {
  it('after the last one that draws itself once', () => {
    expect(at()).toBe(0);
    expect(at({ type: 'bar', animation: null })).toBe(0);
    expect(at({ type: 'line', animation: { type: 'progressive' } })).toBe(1);
    expect(at({ type: 'bar', animation: { duration: 2 }, sceneStart: 3 }, { type: 'line', animation: { speed: 2 } })).toBe(5);
    expect(at({ type: 'scatter', animation: { type: 'entrance', speed: 0.5 } })).toBe(3);
  });
  it('one that never ends, or is gone from the page, is not waited for', () => {
    expect(at({ type: 'line', animation: { type: 'wave' } }, { type: 'bar', animation: { loop: true } }, { type: 'bar', animation: {}, group: {} })).toBe(0);
  });
  it('a chosen second is kept', () => {
    const still = (more: object): string => codeGenerator.generateAgentExport({ platform: 'web', format: 'png', ...more } as never);
    expect(still({})).toContain('if (true && __at === 0 && __charts');
    expect(still({ time: 0.1 })).toContain('if (false && __at === 0 && __charts');
  });
  it('a page without charts does not start the chart maker', () => {
    const app = { hasSubsystem: () => false, get chartSystem(): never { throw new Error('started'); } };
    expect(inPage(`${CHARTS_DRAWN_AT_JS}()`, { app })).toBe(0);
  });
});

describe('a chart made after the page got new layers', () => {
  it('is put on the layer the page has now', () => {
    const now = { name: 'new' }, ctx = { textItemGroup: { name: 'old' } };
    const app = { canvasSize: { width: 800, height: 600 }, textItemGroup: now, chartSystem: { _ctx: ctx }, createChart: () => { throw new Error('on ' + ctx.textItemGroup.name); } };
    const code = codeGenerator.generateChart({ action: 'create', chartType: 'bar', data: [{ x: 'a', y: 1 }] } as never);
    expect(() => inPage(code, { app, paper: {}, document: {} })).toThrow('on new');
  });
});
