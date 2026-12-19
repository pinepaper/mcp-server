import { describe, expect, it } from 'bun:test';
import { isGradientString, MAX_GRADIENT_STRING_LENGTH, parseGradientString } from '../../types/gradient-shorthand.js';
import { colorProblems } from '../../types/css-color.js';
import { ColorSchema } from '../../types/schemas.js';
import { PinePaperCodeGenerator } from '../../types/code-generator.js';

describe('gradient-shorthand', () => {
  it('parses compact linear() and linear-gradient() shorthands with degrees and directions', () => {
    const g1 = parseGradientString('linear(180deg, #090d1f, #1e1b4b 52%, #311035)');
    expect(g1).toEqual({
      type: 'linear',
      angle: 180,
      stops: [
        { color: '#090d1f', offset: 0 },
        { color: '#1e1b4b', offset: 0.52 },
        { color: '#311035', offset: 1 },
      ],
    });

    const g2 = parseGradientString('linear-gradient(to right, rgba(255, 0, 0, 0.5) 0%, #0000ff 100%)');
    expect(g2).toEqual({
      type: 'linear',
      angle: 90,
      stops: [
        { color: 'rgba(255, 0, 0, 0.5)', offset: 0 },
        { color: '#0000ff', offset: 1 },
      ],
    });
  });

  it('parses radial() and radial-gradient() shorthands with fractional or omitted offsets', () => {
    const r = parseGradientString('radial(#fde68a, #f59e0b 60%, transparent)');
    expect(r).toEqual({
      type: 'radial',
      stops: [
        { color: '#fde68a', offset: 0 },
        { color: '#f59e0b', offset: 0.6 },
        { color: 'transparent', offset: 1 },
      ],
    });

    const r2 = parseGradientString('radial-gradient(coral 0.25, #111827 0.75)');
    expect(r2).toEqual({
      type: 'radial',
      stops: [
        { color: 'coral', offset: 0.25 },
        { color: '#111827', offset: 0.75 },
      ],
    });
  });

  it('rejects invalid stop colours, single-stop inputs, and overlong ReDoS payloads in sub-ms', () => {
    expect(parseGradientString('linear(180deg, #fff)')).toBeNull();
    expect(parseGradientString('linear(180deg, #notacolor, #fff)')).toBeNull();
    expect(parseGradientString('linear(180deg, #fff 150%, #000)')).toBeNull();
    expect(isGradientString('solid(#fff, #000)')).toBe(false);

    const t0 = performance.now();
    const evil = 'linear(180deg, ' + ' '.repeat(MAX_GRADIENT_STRING_LENGTH + 50) + '#fff, #000)';
    expect(parseGradientString(evil)).toBeNull();
    expect(performance.now() - t0).toBeLessThan(10);
  });

  it('integrates with ColorSchema, colorProblems, and PinePaperCodeGenerator create & modify', () => {
    expect(ColorSchema.safeParse('linear(135deg, #f59e0b, #78350f)').success).toBe(true);
    expect(colorProblems({ color: 'linear(180deg, #090d1f, #311035)', fillColor: 'radial(#fff, #000)' })).toEqual([]);
    expect(colorProblems({ glowColor: 'linear(180deg, #fff, #000)' }).length).toBe(1);

    const gen = new PinePaperCodeGenerator();
    const batchJs = gen.generateAgentBatchExecute({
      operations: [
        {
          type: 'create',
          itemType: 'rectangle',
          position: { x: 960, y: 540 },
          properties: { width: 1920, height: 1080, color: 'linear(180deg, #090d1f, #1e1b4b 52%, #311035)' },
        },
        {
          type: 'modify',
          itemId: '$0',
          properties: { fillColor: 'radial(#fde68a, #f59e0b 60%, transparent)' },
        },
      ],
    });
    expect(batchJs).toContain('stops: [["#090d1f", 0], ["#1e1b4b", 0.52], ["#311035", 1]]');
    expect(batchJs).toContain('radial: false');
    expect(batchJs).toContain('radial: true');
    expect(batchJs).toContain('_radialOrtho');
  });

  it('resolves transparent gradient stops to nearest opaque stop RGB with alpha 0', () => {
    const gen = new PinePaperCodeGenerator();
    const sunHalo = gen.generateCreateItem({
      itemType: 'circle',
      position: { x: 930, y: 130 },
      properties: { radius: 260, fillColor: 'radial(circle, #fffbe6, transparent)' },
    });
    expect(sunHalo).toContain('rgba(255, 251, 230, 0)');
    expect(sunHalo).not.toContain('"transparent"');

    const leading = gen.generateCreateItem({
      itemType: 'rectangle',
      position: { x: 640, y: 640 },
      properties: { width: 1280, height: 160, fillColor: 'linear(180deg, transparent, #f5e4b8)' },
    });
    expect(leading).toContain('rgba(245, 228, 184, 0)');
    expect(leading).not.toContain('"transparent"');

    const whiteGlow = gen.generateCreateItem({
      itemType: 'circle',
      position: { x: 640, y: 360 },
      properties: { radius: 120, fillColor: 'radial(circle, white, transparent)' },
    });
    expect(whiteGlow).toContain('rgba(255, 255, 255, 0)');
    expect(whiteGlow).not.toContain('"transparent"');

    const threeStop = gen.generateCreateItem({
      itemType: 'circle',
      position: { x: 640, y: 360 },
      properties: { radius: 120, fillColor: 'radial(#fde68a, #f59e0b 60%, transparent)' },
    });
    expect(threeStop).toContain('rgba(245, 158, 11, 0)');
    expect(threeStop).not.toContain('"transparent"');
  });
});
