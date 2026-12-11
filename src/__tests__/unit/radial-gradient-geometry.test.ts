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
      geometry: { shape: 'circle', extent: 'farthest-corner', at: { x: { unit: '%', value: 0 }, y: { unit: '%', value: 0 } } },
    });
    expect(parseGradientString('radial(farthest-side ellipse at 30px 75%, red, blue)')?.geometry).toEqual({
      shape: 'ellipse', extent: 'farthest-side', at: { x: { unit: 'px', value: 30 }, y: { unit: '%', value: 75 } },
    });
    expect(parseGradientString('radial(at bottom, red, blue)')?.geometry?.at).toEqual({ x: { unit: '%', value: 50 }, y: { unit: '%', value: 100 } });
    // No prefix: no geometry field at all.
    expect(parseGradientString('radial(red, blue)')).toEqual({ type: 'radial', stops: [{ color: 'red', offset: 0 }, { color: 'blue', offset: 1 }] });
  });

  it('radial(circle at top left, red, blue) on create puts the centre on the item\'s top-left corner, as a circle reaching the far corner', () => {
    const g = runRadialBlock(createCode('radial(circle at top left, red, blue)'), 'item', BOX);
    expect(g.gradient).toEqual({ stops: [['red', 0], ['blue', 1]], radial: true });
    expect(g.origin).toEqual([100, 50]);
    expect(g.destination[0]).toBeCloseTo(100 + Math.hypot(200, 100), 6);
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

    const stroke = runRadialBlock(createCode('radial(at right bottom, red, blue)', 'strokeColor'), 'item', BOX, 'strokeColor');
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
    expect(g.destination[0]).toBeCloseTo(Math.hypot(1920, 1080), 6);
  });

  it('refuses geometry it cannot draw and names the part, in the schema, colorProblems and the tool reply', async () => {
    for (const [value, part] of [
      ['radial(circle 50px at center, red, blue)', 'explicit size ("50px")'],
      ['radial(at 30 40, red, blue)', 'has no unit'],
      ['radial(at 30% top left, red, blue)', 'has 3 values'],
      ['radial(at left right, red, blue)', 'names the same side twice'],
      ['radial(circle circle, red, blue)', 'names its shape twice'],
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
    // sha256 of the code origin/main generates for the same operations.
    const golden: Array<[unknown, string]> = [
      ['#ff8800', '5154a6e922b6a885645a03a6fa99d917fb33cf726566a0c2f2775157b5d45399'],
      ['linear(180deg, #090d1f, #1e1b4b 52%, #311035)', '34dda4a8c41aa2737d84d22d8f3277c32179f637e1b552f81f35c42dc5a6caf0'],
      ['linear-gradient(to right, red, blue)', '4eb4834bf179b6c5a1c0e89928b94b87dd099c0fb686585a4f095616ef1cb56b'],
      ['radial(#fde68a, #f59e0b 60%, transparent)', '337bc7d61d3fdaafbd1b3ca30ef0e6811e74740c12643be6f0f3a5570e51c038'],
      ['radial-gradient(coral 0.25, #111827 0.75)', 'c33d27e5049384e849fc5315de560d8fbd795d18e572ac349c7059cb1381cfa1'],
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
      [{ type: 'radial', stops: [{ color: '#fff', offset: 0 }, { color: '#000', offset: 1 }] }, 'e38c48762a5a31a37cb23f43429cbdd223fa41b5e5f4bd5e0e870985c3d045e4'],
      [{ type: 'radial', stops: ['#fff', '#000'], origin: [10, 20], destination: [60, 20] }, 'f39cddb6a74f2938396019f98bdc23ba96a9cc11d5607c380a989da77858d9b7'],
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
