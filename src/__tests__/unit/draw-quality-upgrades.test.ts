/**
 * Unit tests for drawn-film quality upgrades: multi-scale review workflow,
 * five automated visual checks, scene-cut detection, GPU supersampling on
 * longer films, studio `surface` helper, category craft guides, shutter
 * `motionBlur`, non-repeating grain, and raised MP4 quantizer quality.
 */
import { describe, it, expect } from 'bun:test';
import { buildReviewPlan, REVIEW_QUESTIONS } from '../../draw/review.js';
import { drawInstructions } from '../../draw/instructions.js';
import { DRAWN_MP4_QUALITY } from '../../draw/limits.js';
import { KIT_SOURCE } from '../../draw/kit.js';
import { PARTS, findParts, partsSource, partsText } from '../../draw/parts/index.js';
import { DRAW_GUIDES, findGuides } from '../../draw/guides.js';
import { WORKER_SOURCE } from '../../draw/sandbox.js';
import { keptText, madeAs } from '../../draw/source.js';
import {
  analyzeThumbMetrics,
  detectSceneCuts,
  measureTextBoxContrast,
  visualFaults,
  type ReadWordsResult,
  type VisualSample,
} from '../../draw/words.js';
import { finishedNote } from '../../tools/handlers.js';
import { DrawInputSchema } from '../../types/schemas.js';

function makeThumbRgba(
  tw: number,
  th: number,
  bg: (x: number, y: number) => [number, number, number],
  fgDraw: (x: number, y: number) => [number, number, number] | null,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(tw * th * 4);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const c = fgDraw(x, y) ?? bg(x, y);
      const i = (y * tw + x) * 4;
      out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
    }
  }
  return out;
}

function emptyNotes(overrides: Partial<ReadWordsResult> = {}): ReadWordsResult {
  return { words: [], found: [], holds: [], diffs: [], visual: [], ...overrides };
}

function mockVisualSamples(count: number, duration: number, patch: (i: number, t: number) => Partial<VisualSample>): VisualSample[] {
  return Array.from({ length: count }, (_, i) => {
    const t = (i / Math.max(1, count - 1)) * duration;
    return {
      t,
      d: 2.5,
      fgShare: 0.22,
      bboxArea: 0.35,
      clippedEdges: [],
      fgBlobs: 2,
      textCount: 2,
      textArea: 0.08,
      ...patch(i, t),
    };
  });
}

describe('multi-scale review plan and instructions', () => {
  it('builds 3 key frames, 5-frame cut strips clamped to bounds, and a phone preview time', () => {
    const plan = buildReviewPlan(12, 30, [0.2, 4.5, 9.8, 11.9]);
    expect(plan.keyFrames).toHaveLength(3);
    expect(plan.keyFrames.map((k) => k.label)).toEqual(['early', 'mid', 'late']);
    expect(plan.strips).toHaveLength(2);
    for (const s of plan.strips) {
      expect(s.times).toHaveLength(5);
      for (const t of s.times) {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(12 - 1 / 30);
      }
    }
    expect(plan.phoneTime).toBeCloseTo(6, 1);
    expect(REVIEW_QUESTIONS).toHaveLength(6);

    const noCutPlan = buildReviewPlan(8, 30, []);
    expect(noCutPlan.strips).toHaveLength(1);
    expect(noCutPlan.strips[0]!.cut).toBeCloseTo(4, 1);
  });

  it('requires real multi-scale review and stays under 4096 chars even with a long export dir', () => {
    const doc = drawInstructions();
    expect(doc.length).toBeLessThan(4096);
    expect(doc).toContain('Lead / Follow / Holds');
    expect(doc).toContain('Required review');
    expect(doc).toContain('6 review questions');
    expect(doc).not.toMatch(/do not Read it/i);
    expect(doc).not.toMatch(/Else stop/i);

    const prev = process.env.PINEPAPER_EXPORT_DIR;
    process.env.PINEPAPER_EXPORT_DIR = '/' + 'd'.repeat(120);
    try {
      expect(drawInstructions().length).toBeLessThan(4096);
    } finally {
      if (prev === undefined) delete process.env.PINEPAPER_EXPORT_DIR;
      else process.env.PINEPAPER_EXPORT_DIR = prev;
    }
  });

  it('finishedNote encourages honest review instead of prohibiting re-exports', () => {
    const msg = finishedNote({
      contactSheetShown: true,
      video: { frames: { fed: 120, outputMoves: true } },
    });
    expect(msg).toContain('All 120 frames');
    expect(msg).toContain('final file');
    expect(msg).not.toContain('Do not export again for size, spacing or colour.');
  });
});

describe('five automated visual checks (>=9/10 planted catch, <1/10 false alarm)', () => {
  it('faint_text catches >=9/10 low-contrast boxes and raises 0/10 false alarms', () => {
    let caught = 0;
    let falseAlarms = 0;

    for (let i = 0; i < 10; i++) {
      const bg = 30 + i * 18;
      const fg = bg + (bg > 150 ? -24 : 24);
      const rgba = makeThumbRgba(40, 24, () => [bg, bg, bg], (x, y) => (x >= 10 && x <= 30 && y >= 8 && y <= 16 ? [fg, fg, fg] : null));
      const cr = measureTextBoxContrast(rgba, 40, 24, 4)!;
      expect(cr).toBeLessThan(3.0);
      const issues = visualFaults(
        emptyNotes({ found: [{ kind: 'faint', a: `Label ${i}`, from: 1, to: 3, times: 6, much: cr, size: 22, minCR: 4.2 }] }),
        { width: 1280, height: 720, duration: 10, fps: 30, still: false },
      );
      if (issues.some((v) => v.kind === 'faint_text')) caught++;
    }

    for (let i = 0; i < 10; i++) {
      const bg = i % 2 === 0 ? 15 + i * 3 : 240 - i * 3;
      const fg = i % 2 === 0 ? 245 : 15;
      const rgba = makeThumbRgba(40, 24, () => [bg, bg, bg], (x, y) => (x >= 10 && x <= 30 && y >= 8 && y <= 16 ? [fg, fg, fg] : null));
      const cr = measureTextBoxContrast(rgba, 40, 24, 4)!;
      expect(cr).toBeGreaterThan(8.0);
      const issues = visualFaults(emptyNotes(), { width: 1280, height: 720, duration: 10, fps: 30, still: false });
      if (issues.some((v) => v.kind === 'faint_text')) falseAlarms++;
    }

    expect(caught).toBeGreaterThanOrEqual(9);
    expect(falseAlarms).toBe(0);
  });

  it('subject_clipped catches >=9/10 localized edge clips and ignores full-width floors / centered subjects', () => {
    let caught = 0;
    let falseAlarms = 0;
    const tw = 48, th = 28;
    const edges = ['top', 'bottom', 'left', 'right'] as const;

    for (let i = 0; i < 10; i++) {
      const edge = edges[i % 4]!;
      const rgba = makeThumbRgba(tw, th, () => [16, 20, 32], (x, y) => {
        if (edge === 'bottom' && x >= 18 && x <= 29 && y >= 14) return [230, 120, 60];
        if (edge === 'top' && x >= 18 && x <= 29 && y <= 13) return [230, 120, 60];
        if (edge === 'left' && y >= 8 && y <= 17 && x <= 14) return [230, 120, 60];
        if (edge === 'right' && y >= 8 && y <= 17 && x >= 33) return [230, 120, 60];
        return null;
      });
      const vm = analyzeThumbMetrics(rgba, tw, th, []);
      expect(vm.clippedEdges).toContain(edge);
      const issues = visualFaults(
        emptyNotes({ visual: mockVisualSamples(20, 10, () => ({ ...vm, d: 2 })) }),
        { width: 1280, height: 720, duration: 10, fps: 30, still: false },
      );
      if (issues.some((v) => v.kind === 'subject_clipped')) caught++;
    }

    for (let i = 0; i < 10; i++) {
      const rgba = i < 5
        ? makeThumbRgba(tw, th, () => [18, 22, 34], (x, y) => (x >= 14 + i && x <= 32 - (i % 3) && y >= 6 && y <= 21 ? [220, 140, 80] : null))
        : makeThumbRgba(tw, th, () => [18, 22, 34], (_x, y) => (y >= 24 ? [120, 130, 150] : null)); // full-width floor
      const vm = analyzeThumbMetrics(rgba, tw, th, []);
      const issues = visualFaults(
        emptyNotes({ visual: mockVisualSamples(20, 10, () => ({ ...vm, d: 2 })) }),
        { width: 1280, height: 720, duration: 10, fps: 30, still: false },
      );
      if (issues.some((v) => v.kind === 'subject_clipped')) falseAlarms++;
    }

    expect(caught).toBeGreaterThanOrEqual(9);
    expect(falseAlarms).toBe(0);
  });

  it('subject_small catches >=9/10 tiny subjects and raises 0/10 false alarms on hero subjects or pure text cards', () => {
    let caught = 0;
    let falseAlarms = 0;

    for (let i = 0; i < 10; i++) {
      const fgShare = 0.008 + i * 0.002;
      const bboxArea = 0.025 + i * 0.004;
      const issues = visualFaults(
        emptyNotes({ visual: mockVisualSamples(24, 10, () => ({ fgShare, bboxArea })) }),
        { width: 1280, height: 720, duration: 10, fps: 30, still: false },
      );
      if (issues.some((v) => v.kind === 'subject_small')) caught++;
    }

    for (let i = 0; i < 10; i++) {
      const pureTextCard = i < 3;
      const fgShare = pureTextCard ? 0.001 : 0.12 + i * 0.03;
      const bboxArea = pureTextCard ? 0.01 : 0.22 + i * 0.04;
      const issues = visualFaults(
        emptyNotes({ visual: mockVisualSamples(24, 10, () => ({ fgShare, bboxArea })) }),
        { width: 1280, height: 720, duration: 10, fps: 30, still: false },
      );
      if (issues.some((v) => v.kind === 'subject_small')) falseAlarms++;
    }

    expect(caught).toBeGreaterThanOrEqual(9);
    expect(falseAlarms).toBe(0);
  });

  it('cluttered catches >=9/10 crowded frames and raises 0/10 false alarms on clean compositions', () => {
    let caught = 0;
    let falseAlarms = 0;

    for (let i = 0; i < 10; i++) {
      const sample = i < 4
        ? { textCount: 7 + i, textArea: 0.22, fgBlobs: 3 }
        : i < 7
          ? { textCount: 5, textArea: 0.34 + i * 0.02, fgBlobs: 3 }
          : { textCount: 4, textArea: 0.15, fgBlobs: 7 + (i - 7) };
      const issues = visualFaults(
        emptyNotes({ visual: mockVisualSamples(18, 10, () => sample) }),
        { width: 1280, height: 720, duration: 10, fps: 30, still: false },
      );
      if (issues.some((v) => v.kind === 'cluttered')) caught++;
    }

    for (let i = 0; i < 10; i++) {
      const sample = { textCount: i % 4, textArea: 0.08 + (i % 3) * 0.03, fgBlobs: 1 + (i % 4) };
      const issues = visualFaults(
        emptyNotes({ visual: mockVisualSamples(18, 10, () => sample) }),
        { width: 1280, height: 720, duration: 10, fps: 30, still: false },
      );
      if (issues.some((v) => v.kind === 'cluttered')) falseAlarms++;
    }

    expect(caught).toBeGreaterThanOrEqual(9);
    expect(falseAlarms).toBe(0);
  });

  it('quiet_final_third catches >=9/10 stalled endings and raises 0/10 false alarms on lively endings', () => {
    let caught = 0;
    let falseAlarms = 0;

    for (let i = 0; i < 10; i++) {
      const dur = 8 + i;
      const diffs = Array.from({ length: 40 }, (_, k) => {
        const t = (k / 39) * dur;
        const d = t < dur * 0.65 ? 3.5 + (i % 4) : (k % 12 === 0 ? 0.9 : 0.2);
        return { t, d };
      });
      const issues = visualFaults(emptyNotes({ diffs }), { width: 1280, height: 720, duration: dur, fps: 30, still: false });
      if (issues.some((v) => v.kind === 'quiet_final_third')) caught++;
    }

    for (let i = 0; i < 10; i++) {
      const dur = 8 + i;
      const diffs = Array.from({ length: 40 }, (_, k) => {
        const t = (k / 39) * dur;
        const d = t < dur * 0.667 ? 3.2 : 2.1 + (k % 3) * 0.5;
        return { t, d };
      });
      const issues = visualFaults(emptyNotes({ diffs }), { width: 1280, height: 720, duration: dur, fps: 30, still: false });
      if (issues.some((v) => v.kind === 'quiet_final_third')) falseAlarms++;
    }

    expect(caught).toBeGreaterThanOrEqual(9);
    expect(falseAlarms).toBe(0);
  });

  it('detectSceneCuts finds strong scene peaks and ignores smooth motion', () => {
    const diffs = Array.from({ length: 100 }, (_, i) => {
      const t = i * 0.1;
      let d = 3.0;
      if (i === 32) d = 38;
      if (i === 33) d = 24;
      if (i === 68) d = 44;
      if (i === 2) d = 50; // ignored near start
      if (i === 98) d = 50; // ignored near end
      return { t, d };
    });
    expect(detectSceneCuts(diffs, 10)).toEqual([3.2, 6.8]);
    expect(detectSceneCuts(Array.from({ length: 60 }, (_, i) => ({ t: i * 0.1, d: 5 })), 6)).toEqual([]);
  });
});

describe('3D edge smoothing, studio surface helper, and category guides', () => {
  it('enables antialias and keeps GPU supersampling on films longer than 12 seconds', () => {
    expect(KIT_SOURCE).toContain('antialias: true');
    expect(KIT_SOURCE).toContain('if (!graphics.soft) {');
    expect(KIT_SOURCE).toContain('if (px * 4 <= SMOOTH_PIXELS) k = k0 * 2;');
    expect(KIT_SOURCE).toContain('else if (longFilm && px > SOFT_LONG_PIXELS)');
  });

  it('surface helper draws all 5 materials deterministically and includes GLSL studio lighting hints', () => {
    const drawn: string[] = [];
    const noop = () => undefined;
    const cx = new Proxy(
      {
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
      } as Record<string, unknown>,
      {
        get(target, prop) {
          if (prop in target) return target[prop as string];
          return (...args: unknown[]) => { drawn.push(`${String(prop)}(${args.length})`); };
        },
        set(target, prop, value) {
          target[prop as string] = value;
          return true;
        },
      },
    );
    const factory = new Function(
      'cx',
      'frame',
      'TAU',
      'clamp',
      'lerp',
      'trace',
      'stroke',
      'grad',
      `${partsSource(['surface'])}\nreturn { surface };`,
    );
    const { surface } = factory(
      cx,
      { width: 1280, height: 720 },
      Math.PI * 2,
      (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
      (a: number, b: number, u: number) => a + (b - a) * u,
      () => { drawn.push('trace()'); },
      () => { drawn.push('stroke()'); },
      () => ({ addColorStop: noop }),
    );
    const pts = [[0, 0], [80, 0], [90, 120], [-10, 120]];
    for (const mat of ['gloss', 'glass', 'metal', 'ceramic', 'matte'] as const) {
      drawn.length = 0;
      surface(pts, '#6366f1', { material: mat, ground: 140, edge: '#111827' });
      const first = [...drawn];
      expect(first.length).toBeGreaterThan(3);
      drawn.length = 0;
      surface(pts, '#6366f1', { material: mat, ground: 140, edge: '#111827' });
      expect(drawn).toEqual(first);
    }

    expect(findParts('glossy 3d surface')[0]?.name).toBe('surface');
    expect(partsText('surface')).toContain('GLSL studio lighting hint');
  });

  it('serves dedicated craft guides without registering them as callable PARTS', () => {
    for (const g of DRAW_GUIDES) {
      expect(PARTS.some((p) => p.name === g.name)).toBe(false);
      expect(findGuides(g.name)[0]?.name).toBe(g.name);
      expect(partsText(g.name)).toContain(`[guide: ${g.name}]`);
    }
  });
});

describe('motionBlur and non-repeating filmFinish grain', () => {
  it('accepts valid motionBlur inputs, rejects invalid ones, and round-trips through keptText', () => {
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: true }).motionBlur).toBe(true);
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: 0.5 }).motionBlur).toBe(0.5);
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: { shutter: 0.5, subframes: 6 } }).motionBlur).toEqual({ shutter: 0.5, subframes: 6 });
    expect(() => DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: 1.5 })).toThrow();
    expect(() => DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: { subframes: 32 } })).toThrow();

    const kept = keptText('function draw() {}', { width: 1280, height: 720, duration: 6, fps: 30, motionBlur: { shutter: 0.5, subframes: 5 } });
    expect(madeAs(kept).motionBlur).toEqual({ shutter: 0.5, subframes: 5 });
    expect(WORKER_SOURCE).toContain('blurCx.globalAlpha = 1 / (k + 1)');
  });

  it('raises DRAWN_MP4_QUALITY to 19 and removes repeating 64x64 grain tile autocorrelation', () => {
    expect(DRAWN_MP4_QUALITY).toBe(19);

    const W = 256, H = 256;
    let capturedU32: Uint32Array | null = null;
    class StubOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) { this.width = w; this.height = h; }
      getContext() {
        return {
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: (img: { data: Uint8ClampedArray }) => { capturedU32 = new Uint32Array(img.data.buffer); },
        };
      }
    }
    const cx = {
      save: () => undefined,
      restore: () => undefined,
      drawImage: () => undefined,
      createRadialGradient: () => ({ addColorStop: () => undefined }),
      fillRect: () => undefined,
      globalAlpha: 1,
    };
    const factory = new Function(
      'cx',
      'frame',
      'clamp',
      'OffscreenCanvas',
      `${partsSource(['filmFinish'])}\nreturn { filmFinish };`,
    );
    const { filmFinish } = factory(cx, { width: W, height: H }, (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), StubOffscreenCanvas);
    filmFinish(1.0, { vignette: 0, grain: 0.08, seed: 7 });
    expect(capturedU32).not.toBeNull();

    const buf = new Uint8Array((capturedU32 as unknown as Uint32Array).buffer);
    const vals = new Float64Array(W * H);
    let mean = 0;
    for (let i = 0; i < W * H; i++) {
      vals[i] = buf[i * 4]!;
      mean += vals[i]!;
    }
    mean /= W * H;
    let variance = 0;
    for (let i = 0; i < W * H; i++) {
      const d = vals[i]! - mean;
      variance += d * d;
    }

    const autocorr = (dx: number, dy: number) => {
      let num = 0;
      let count = 0;
      for (let y = 0; y + dy < H; y++) {
        for (let x = 0; x + dx < W; x++) {
          num += (vals[y * W + x]! - mean) * (vals[(y + dy) * W + (x + dx)]! - mean);
          count++;
        }
      }
      return num / ((variance / (W * H)) * count);
    };

    for (const [dx, dy] of [[64, 0], [0, 64], [64, 64], [32, 32]] as const) {
      expect(Math.abs(autocorr(dx, dy)), `lag ${dx},${dy}`).toBeLessThan(0.08);
    }
  });
});
