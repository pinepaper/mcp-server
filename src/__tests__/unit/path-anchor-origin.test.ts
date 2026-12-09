/**
 * anchor: 'origin' on a pathData path puts the data's own (0,0) at the position. The studio's default places the bounds'
 * centre there, which shifts an asymmetric shape (a star: 19.1 px) off its authored origin. Checked after create from
 * the first point the data names, so a studio that ignores the option lands the same as one that has it.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator, pathOriginAnchor } from '../../types/code-generator.js';
import { CreateItemInputSchema } from '../../types/schemas.js';
import { handleToolCall } from '../../tools/handlers.js';

const STAR = 'M0.00,-200.00 L47.02,-64.72 L190.21,-61.80 L76.08,24.72 L117.56,161.80 L0.00,80.00 L-117.56,161.80 L-76.08,24.72 L-190.21,-61.80 L-47.02,-64.72 Z';

describe("anchor 'origin' on pathData", () => {
  it('reads the leading move of the data, only when asked and positioned', () => {
    expect(pathOriginAnchor('path', { pathData: STAR, anchor: 'origin' }, false)).toEqual({ x: 0, y: -200 });
    expect(pathOriginAnchor('path', { pathData: 'm 12.5 -3e1 l 5 5', origin: 'origin' }, false)).toEqual({ x: 12.5, y: -30 });
    expect(pathOriginAnchor('path', { pathData: STAR }, false)).toBeNull();
    expect(pathOriginAnchor('path', { pathData: STAR, anchor: 'origin' }, true)).toBeNull();
    expect(pathOriginAnchor('circle', { anchor: 'origin' }, false)).toBeNull();
  });

  it('moves the first point to position + the authored point, on a studio that left it bbox-centred', () => {
    const code = codeGenerator.generateCreateItem(CreateItemInputSchema.parse({ itemType: 'path', position: { x: 960, y: 540 }, properties: { pathData: STAR, anchor: 'origin', fillColor: '#fff' } }) as never);
    expect(code).toContain('new paper.Point(960, 340)');
    const moved: unknown[] = [];
    class P { constructor(public x: number, public y: number) {} subtract(o: P) { return new P(this.x - o.x, this.y - o.y); } }
    const item = { firstSegment: { point: new P(960, 359.1) }, translate: (d: P) => moved.push([d.x, +d.y.toFixed(1)]), data: { registryId: 'item_1' } };
    const body = code.slice(code.indexOf('if (item) {\n  const __seg'), code.indexOf('}\n}', code.indexOf('const __seg')) + 3);
    new Function('item', 'paper', body)(item, { Point: P });
    expect(moved).toEqual([[0, -19.1]]);
  });

  it("refuses 'origin' where there is no pathData origin to place", async () => {
    const r = await handleToolCall('pinepaper_create_item', { itemType: 'circle', position: { x: 1, y: 1 }, properties: { radius: 5, anchor: 'origin' } }, { executionMode: 'code' });
    const text = r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    expect(text).toContain("anchor 'origin'");
    const top = await handleToolCall('pinepaper_create_item', { itemType: 'path', position: { x: 10, y: 10 }, anchor: 'origin', properties: { pathData: STAR } }, { executionMode: 'code' });
    const t2 = top.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    expect(t2).toContain('new paper.Point(10, -190)');
  });
});
