/**
 * Unit tests for drawn-film quality upgrades: multi-scale review workflow,
 * scene-cut detection, GPU supersampling on
 * longer films, studio `surface` helper, category craft guides, shutter
 * `motionBlur`, non-repeating grain, and raised MP4 quantizer quality.
 */
import { describe, it, expect } from 'bun:test';
import { buildReviewPlan, REVIEW_QUESTIONS } from '../../draw/review.js';
import { drawInstructions } from '../../draw/instructions.js';
import { DRAWN_MP4_QUALITY, GRAINY_MP4_QUALITY, mp4QualityOf } from '../../draw/limits.js';
import { KIT_SOURCE } from '../../draw/kit.js';
import { PARTS, findParts, partsSource, partsText } from '../../draw/parts/index.js';
import { DRAW_GUIDES, findGuides } from '../../draw/guides.js';
import { WORKER_SOURCE } from '../../draw/sandbox.js';
import { keptText, madeAs } from '../../draw/source.js';
import { detectSceneCuts } from '../../draw/words.js';
import { finishedNote } from '../../tools/handlers.js';
import { DrawInputSchema } from '../../types/schemas.js';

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

describe('scene cuts', () => {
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

  it('surface lays its light past a soft outline and puts its shadow on the ground', () => {
    // A soft outline through four corners swings out about an eighth of its size; light that ends at the corners shows as a box.
    const [x0, y0, x1, y1] = [100, 100, 240, 260], pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (const material of ['gloss', 'glass', 'metal', 'ceramic', 'matte']) {
      const washes: number[][] = [], shadows: number[][] = [], at: number[][] = [[0, 0]];
      const cx: Record<string, unknown> = new Proxy({
        save: () => { at.push([...at[at.length - 1]!]); }, restore: () => { at.pop(); },
        translate: (x: number, y: number) => { const p = at[at.length - 1]!; p[0]! += x; p[1]! += y; },
        createLinearGradient: () => ({ addColorStop: () => undefined }),
        createRadialGradient: (x: number, y: number) => ({ addColorStop: () => undefined, x, y }),
        arc: () => { shadows.push([...at[at.length - 1]!]); },
        fillRect: (x: number, y: number, w: number, h: number) => { const p = at[at.length - 1]!; if (!p[0] && !p[1]) washes.push([x, y, x + w, y + h]); },
      } as Record<string, unknown>, {
        get: (o, k) => (k in o ? o[k as string] : () => undefined),
        set: (o, k, v) => { if (k === 'fillStyle' && shadows.length === 1 && v && typeof v === 'object' && 'x' in v && shadows[0]!.length === 2) shadows[0]!.push(v.x as number, v.y as number); o[k as string] = v; return true; },
      });
      const { surface } = new Function('cx', 'frame', 'TAU', 'clamp', 'lerp', 'trace', 'stroke', 'grad', `${partsSource(['surface'])}\nreturn { surface };`)(
        cx, { width: 400, height: 400 }, Math.PI * 2, (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), (a: number, b: number, u: number) => a + (b - a) * u, () => undefined, () => undefined, () => ({}));
      surface(pts, '#336699', { material, ground: true });
      for (const [a, b, c, d] of washes) {
        expect(a!, material).toBeLessThan(x0 - 20); expect(c!, material).toBeGreaterThan(x1 + 20); expect(d!, material).toBeGreaterThan(y1 + 20);
        void b;
      }
      // Its own centre is the middle of the gradient, so the dark part is under the shape.
      const [sx, sy, gx, gy] = shadows[0]!;
      expect([gx, gy], material).toEqual([0, 0]);
      expect(sx!).toBeGreaterThan(x0); expect(sx!).toBeLessThan(x1); expect(sy!).toBeGreaterThanOrEqual(y1);
    }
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
    expect(mp4QualityOf('function draw(ctx) { disc(1, 2, 3, "#fff"); }')).toBe(DRAWN_MP4_QUALITY);
    // Grain is new in every frame: at 19 the file is several times larger and looks the same.
    expect(mp4QualityOf('function draw(ctx, t) { filmFinish(t, { grain: .03 }); }')).toBe(GRAINY_MP4_QUALITY);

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
