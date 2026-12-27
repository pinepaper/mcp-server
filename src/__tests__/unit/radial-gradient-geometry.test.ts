import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { parseGradientString, MAX_GRADIENT_STRING_LENGTH } from '../../types/gradient-shorthand.js';
import { colorProblems } from '../../types/css-color.js';
import { AgentBatchExecuteInputSchema, ColorSchema } from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';

/**
 * A radial shorthand's geometry ("radial(circle at top left, ...)") is drawn where it says: the generated code is
 * RUN against an item with known bounds, and the gradient it assigns is read back, as the studio would receive it.
 */

class FakePoint {
  constructor(public x: number, public y: number) {}
}

interface AssignedGradient {
  gradient: { stops: Array<[string, number]>; radial: boolean };
  origin: [number, number];
  destination: [number, number];
  _radialOrtho?: FakePoint;
}

/** The radial gradient block the generator wrote for `varName`, run against an item with these bounds. */
function runRadialBlock(code: string, varName: string, bounds: { x: number; y: number; width: number; height: number }, prop = 'fillColor'): AssignedGradient {
  const head = `(function() {\n  const __b = ${varName} && ${varName}.bounds;`;
  const start = code.indexOf(head);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = code.indexOf('\n})();', start);
  expect(end).toBeGreaterThan(start);
  const block = code.slice(start, end + '\n})();'.length);
  const item: Record<string, unknown> = { bounds };
  new Function(varName, 'paper', block)(item, { Point: FakePoint });
  return item[prop] as AssignedGradient;
}

function createCode(color: unknown, prop: 'color' | 'strokeColor' = 'color'): string {
  return codeGenerator.generateAgentBatchExecute({
    operations: [{ type: 'create', itemType: 'rectangle', position: { x: 200, y: 100 }, properties: { width: 200, height: 100, [prop]: color } }],
  } as never);
}

const BOX = { x: 100, y: 50, width: 200, height: 100 };

describe('radial gradient shorthand geometry', () => {
  it('parses shape, extent and "at <position>" into geometry, keywords in either order', () => {
    expect(parseGradientString('radial(circle at top left, red, blue)')).toEqual({
      type: 'radial',
      stops: [{ color: 'red', offset: 0 }, { color: 'blue', offset: 1 }],
      geometry: { shape: 'circle', extent: 'farthest-side', at: { x: { unit: '%', value: 0 }, y: { unit: '%', value: 0 } } },
    });
    expect(parseGradientString('radial(farthest-side ellipse at 30px 75%, red, blue)')?.geometry).toEqual({
      shape: 'ellipse', extent: 'farthest-side', at: { x: { unit: 'px', value: 30 }, y: { unit: '%', value: 75 } },
    });
    expect(parseGradientString('radial(at bottom, red, blue)')?.geometry?.at).toEqual({ x: { unit: '%', value: 50 }, y: { unit: '%', value: 100 } });
    // No prefix: no geometry field at all.
    expect(parseGradientString('radial(red, blue)')).toEqual({ type: 'radial', stops: [{ color: 'red', offset: 0 }, { color: 'blue', offset: 1 }] });
  });

  it('radial(circle at top left, red, blue) on create puts the centre on the item\'s top-left corner, as a circle reaching the far side', () => {
    const g = runRadialBlock(createCode('radial(circle at top left, red, blue)'), 'item', BOX);
    expect(g.gradient).toEqual({ stops: [['red', 0], ['blue', 1]], radial: true });
    expect(g.origin).toEqual([100, 50]);
    expect(g.destination[0]).toBeCloseTo(100 + 200, 6);
    expect(g.destination[1]).toBe(50);
    expect(g._radialOrtho).toBeUndefined();
  });

  it('draws each extent and an ellipse with its second radius', () => {
    // Centre 25% across, 50% down: 50 px from the left, 150 from the right, 50 from top and bottom.
    const side = runRadialBlock(createCode('radial(ellipse farthest-side at 25% 50%, red, blue)'), 'item', BOX);
    expect(side.origin).toEqual([150, 100]);
    expect(side.destination).toEqual([300, 100]);
    expect(side._radialOrtho).toEqual(new FakePoint(150, 150));

    const closest = runRadialBlock(createCode('radial(circle closest-side at 25% 50%, red, blue)'), 'item', BOX);
    expect(closest.destination).toEqual([200, 100]);
    expect(closest._radialOrtho).toBeUndefined();

    const corner = runRadialBlock(createCode('radial(ellipse closest-corner at 25% 50%, red, blue)'), 'item', BOX);
    expect(corner.destination[0]).toBeCloseTo(150 + 50 * Math.SQRT2, 6);
    expect(corner._radialOrtho).toBeUndefined(); // equal radii: a circle

    const stroke = runRadialBlock(createCode('radial(farthest-corner at right bottom, red, blue)', 'strokeColor'), 'item', BOX, 'strokeColor');
    expect(stroke.origin).toEqual([300, 150]);
    expect(stroke.destination[0]).toBeCloseTo(300 + 200 * Math.SQRT2, 6);
    expect(stroke._radialOrtho!.y).toBeCloseTo(150 + 100 * Math.SQRT2, 6);
  });

  it('honours the geometry on modify and set_background too', () => {
    const modify = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'modify', itemId: 'item_1', properties: { fillColor: 'radial(circle at top left, red, blue)' } }],
    } as never);
    expect(runRadialBlock(modify, '_gm', BOX).origin).toEqual([100, 50]);

    const bg = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'set_background', backgroundColor: 'radial(circle at top left, red, blue)' }],
    } as never);
    const g = runRadialBlock(bg, '__bgGradRect', { x: 0, y: 0, width: 1920, height: 1080 });
    expect(g.origin).toEqual([0, 0]);
    expect(g.destination[0]).toBeCloseTo(1920, 6);
  });

  it('a halo with no extent still fades exactly at the item\'s edge, as before the geometry was read', () => {
    // t = how far along the ring a point is (1 = the last stop). The examples the server gives models, and the plain
    // prefixes 1.7.7 accepted, must reach t >= 1 at each edge midpoint of the item, as origin/main's code did.
    const tAt = (g: AssignedGradient, px: number, py: number) => {
      const rx = g.destination[0] - g.origin[0];
      const ry = g._radialOrtho ? g._radialOrtho.y - g.origin[1] : rx;
      return Math.hypot((px - g.origin[0]) / rx, (py - g.origin[1]) / ry);
    };
    const edges = (b: typeof BOX) => [[b.x, b.y + b.height / 2], [b.x + b.width, b.y + b.height / 2], [b.x + b.width / 2, b.y], [b.x + b.width / 2, b.y + b.height]] as const;
    const circleItem = { x: 0, y: 0, width: 200, height: 200 };
    for (const [value, box] of [
      ['radial(circle, #fde68a, transparent)', circleItem],
      ['radial(ellipse, #fde68a, transparent)', BOX],
      ['radial(ellipse closest-side at 50% 40%, #fde68a, transparent)', circleItem],
      ['radial(ellipse closest-side at 50% 40%, #fde68a, transparent)', BOX],
    ] as const) {
      const g = runRadialBlock(createCode(value), 'item', box);
      for (const [x, y] of edges(box)) expect([value, x, y, tAt(g, x, y) >= 1 - 1e-9]).toEqual([value, x, y, true]);
    }
    // A plain ellipse prefix, and a bare "circle" (the idiom lane.ts gives models), draw what the shorthand with no
    // prefix draws (main's item-fitted ring), on a non-square item too.
    const plain = runRadialBlock(createCode('radial(#fde68a, transparent)'), 'item', BOX);
    for (const value of ['radial(ellipse, #fde68a, transparent)', 'radial(circle, #fde68a, transparent)']) {
      const g = runRadialBlock(createCode(value), 'item', BOX);
      expect([value, g.origin, g.destination, g._radialOrtho]).toEqual([value, plain.origin, plain.destination, plain._radialOrtho]);
    }
  });

  it('the documented "radial(circle, #a, #b)" fades at every edge of a non-square item and a 16:9 background', () => {
    const tAt = (g: AssignedGradient, px: number, py: number) => {
      const rx = g.destination[0] - g.origin[0];
      const ry = g._radialOrtho ? g._radialOrtho.y - g.origin[1] : rx;
      return Math.hypot((px - g.origin[0]) / rx, (py - g.origin[1]) / ry);
    };
    const edges = (b: typeof BOX) => [[b.x, b.y + b.height / 2], [b.x + b.width, b.y + b.height / 2], [b.x + b.width / 2, b.y], [b.x + b.width / 2, b.y + b.height]] as const;
    const rect = { x: 0, y: 0, width: 400, height: 200 };
    const g = runRadialBlock(createCode('radial(circle, #fde68a, transparent)'), 'item', rect);
    for (const [x, y] of edges(rect)) expect([x, y, tAt(g, x, y)]).toEqual([x, y, expect.closeTo(1, 9) as unknown as number]);

    const bgBox = { x: 0, y: 0, width: 1920, height: 1080 };
    const bg = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'set_background', backgroundColor: 'radial(circle, #fde68a, #111827)' }],
    } as never);
    const bgG = runRadialBlock(bg, '__bgGradRect', bgBox);
    for (const [x, y] of edges(bgBox)) expect([x, y, tAt(bgG, x, y)]).toEqual([x, y, expect.closeTo(1, 9) as unknown as number]);
  });

  it('reads numbers in exponent notation as positions, and refuses one too large by name', () => {
    expect(parseGradientString('radial(at 1e2px 2e1%, red, blue)')!.geometry!.at).toEqual({ x: { unit: 'px', value: 100 }, y: { unit: '%', value: 20 } });
    const res = ColorSchema.safeParse('radial(at 1e999%, red, blue)');
    expect(res.success).toBe(false);
    expect(res.error!.issues.map((i) => i.message).join('\n')).toContain('too large to draw');
  });

  it('the server\'s own halo example names an extent that fades by the edge', async () => {
    const { readFileSync } = await import('node:fs');
    const lane = readFileSync(new URL('../../tools/lane.ts', import.meta.url), 'utf8');
    expect(lane).toContain('radial(ellipse closest-side at 50% 40%, #a, transparent)');
    expect(lane).not.toContain('"radial(ellipse at 50% 40%');
  });

  it('refuses geometry it cannot draw and names the part, in the schema, colorProblems and the tool reply', async () => {
    for (const [value, part] of [
      ['radial(circle 50px at center, red, blue)', 'explicit size ("50px")'],
      ['radial(at 30 40, red, blue)', 'has no unit'],
      ['radial(at 30% top left, red, blue)', 'has 3 values'],
      ['radial(at left right, red, blue)', 'names the same side twice'],
      ['radial(circle circle, red, blue)', 'names its shape twice'],
      ['radial(at ' + '9'.repeat(400) + '%, red, blue)', 'too large to draw'],
    ] as const) {
      expect(parseGradientString(value)).toBeNull();
      const res = ColorSchema.safeParse(value);
      expect(res.success).toBe(false);
      expect(res.error!.issues.map((i) => i.message).join('\n')).toContain(part);
      expect(colorProblems({ fillColor: value })[0]).toContain(part);
    }
    const bad = AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'set_background', color: 'radial(circle 50px at center, red, blue)' }] });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.message).join('\n')).toContain('explicit size');
    // Batch create and modify ops: refused by name, not handed to the studio as a raw (undrawable) colour string.
    for (const op of [
      { type: 'create', itemType: 'rectangle', position: { x: 10, y: 10 }, properties: { fillColor: 'radial(at 0.5 0.5, red, blue)' } },
      { type: 'modify', itemId: 'item_1', properties: { strokeColor: 'radial(at left right, red, blue)' } },
    ]) {
      const r = AgentBatchExecuteInputSchema.safeParse({ operations: [op] });
      expect(r.success).toBe(false);
      expect(r.error!.issues.map((i) => i.message).join('\n')).toContain('was not drawn');
    }
    // Invalid colour strings on batch create/modify ops are refused before execution so existing paint is never erased.
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'create', itemType: 'circle', properties: { fillColor: 'notacolour' } }] }).success).toBe(false);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [{ type: 'create', itemType: 'circle', properties: { fillColor: 'radial(circle at top left, red, blue)' } }] }).success).toBe(true);

    const reply = await handleToolCall('pinepaper_create_item', {
      itemType: 'rectangle', position: { x: 200, y: 100 }, properties: { width: 200, height: 100, color: 'radial(circle 50px at center, red, blue)' },
    }, {});
    const text = reply.content.map((c) => ('text' in c ? c.text : '')).join('');
    expect(text).toContain('was not drawn');
    expect(text).toContain('explicit size');
  });

  it('stays within the length cap and linear time on long geometry', () => {
    const t0 = performance.now();
    expect(parseGradientString('radial(' + 'at '.repeat(200) + 'center, red, blue)')).toBeNull();
    expect(parseGradientString('radial(circle at ' + '1'.repeat(MAX_GRADIENT_STRING_LENGTH) + '%, red, blue)')).toBeNull();
    expect(performance.now() - t0).toBeLessThan(20);
  });

  it('gives byte-identical code for colours, linear shorthands, radial shorthands without geometry and gradient objects', () => {
    // sha256 goldens updated deliberately for two 1.7.8 codegen changes since 3dceff11:
    //   1) 1eabb5ca: batch wrapper collects createdIds[] for all created items
    //   2) ed4b0d9b: transparent gradient stops resolve to nearest opaque stop RGB
    //   4) 1.7.12: a bend put back on after a change sets the curve of a bend that plays once
    //   5) 1.7.12: words made of layers change as one
    //   3) 1.7.12: a changed shape keeps the words on it, and a change its keyframes paint over is said
    const golden: Array<[unknown, string]> = [
      ['#ff8800', '34647ae9546e7262428296d04d16a472fe268b5d9c09c4e5b3c2f0341685577d'],
      ['linear(180deg, #090d1f, #1e1b4b 52%, #311035)', '2c684720228decfc6817695795fc3dc85c852eee44400d5b80cab24ff300f7f2'],
      ['linear-gradient(to right, red, blue)', '16281e805d570aa5177c36fab1b6791385658fd81c4ce8cdeaa9d5cb71f580bc'],
      ['radial(#fde68a, #f59e0b 60%, transparent)', '4f072d4930f3b9570d780c90147d553d1872b617d1c3e1af9def98094706780f'],
      ['radial-gradient(coral 0.25, #111827 0.75)', '52887c4fd46716c77e339e44052d3f82c48042db3024a20a1cec0581d054466c'],
    ];
    for (const [c, hash] of golden) {
      const code = codeGenerator.generateAgentBatchExecute({ operations: [
        { type: 'create', itemType: 'rectangle', position: { x: 960, y: 540 }, properties: { width: 400, height: 200, color: c } },
        { type: 'create', itemType: 'circle', position: { x: 100, y: 100 }, properties: { radius: 40, strokeColor: c, strokeWidth: 4 } },
        { type: 'modify', itemId: '$0', properties: { fillColor: c } },
        { type: 'set_background', backgroundColor: c },
      ] } as never);
      expect([c, createHash('sha256').update(code).digest('hex')]).toEqual([c, hash]);
    }
    const objects: Array<[unknown, string]> = [
      [{ type: 'radial', stops: [{ color: '#fff', offset: 0 }, { color: '#000', offset: 1 }] }, 'cee17f419d047cf7992ac891516e71737d499a5f143456f1e4aea1ca237f4720'],
      [{ type: 'radial', stops: ['#fff', '#000'], origin: [10, 20], destination: [60, 20] }, '21d00fe4ed1c67ebe0cb28362740b3a6c46f6162ff1ed3686674ac46a504e5e6'],
    ];
    for (const [c, hash] of objects) {
      const code = codeGenerator.generateAgentBatchExecute({ operations: [
        { type: 'create', itemType: 'rectangle', position: { x: 960, y: 540 }, properties: { width: 400, height: 200, color: c } },
        { type: 'modify', itemId: '$0', properties: { strokeColor: c } },
      ] } as never);
      expect([c, createHash('sha256').update(code).digest('hex')]).toEqual([c, hash]);
    }
  });

  it('a gradient object cannot smuggle a geometry field into the generated code', () => {
    const code = createCode({ type: 'radial', stops: ['#fff', '#000'], geometry: { shape: 'circle', extent: 'closest-side', at: { x: { unit: 'px', value: '0);alert(1' }, y: { unit: '%', value: 0 } } } });
    expect(code).not.toContain('alert');
    expect(code).not.toContain('__bx');
  });
});
