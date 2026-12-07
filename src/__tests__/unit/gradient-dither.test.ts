/**
 * A gradient's dither in video exports is item data the studio reads (data.gradientDither). The item data schema
 * strips keys it does not name, so the key has to be named here for it to reach the item.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { CreateItemInputSchema, ModifyItemInputSchema } from '../../types/schemas.js';

describe('gradientDither', () => {
  it('reaches item.data on create and on modify', () => {
    const c = codeGenerator.generateCreateItem({ itemType: 'rectangle', position: { x: 10, y: 10 }, data: { gradientDither: 'blue-noise' } } as never);
    expect(c).toContain('"gradientDither":"blue-noise"');
    const m = codeGenerator.generateModifyItem({ itemId: 'item_1', properties: {}, data: { gradientDither: { mode: 'tpdf', amplitude: 1.5 } } } as never);
    expect(m).toContain('"gradientDither":{"mode":"tpdf","amplitude":1.5}');
  });

  it('takes the modes the studio has, and refuses others', () => {
    const ok = (v: unknown) => CreateItemInputSchema.safeParse({ itemType: 'circle', data: { gradientDither: v } }).success;
    for (const v of [true, false, 'bayer', 'blue-noise', 'tpdf', { mode: 'bayer' }, { amplitude: 0 }]) expect(ok(v)).toBe(true);
    for (const v of ['floyd', { mode: 'x' }, { amplitude: -1 }, { mode: 'tpdf', strength: 1 }]) expect(ok(v)).toBe(false);
    expect(ModifyItemInputSchema.safeParse({ itemId: 'a', properties: {}, data: { gradientDither: 'tpdf' } }).success).toBe(true);
  });
});
