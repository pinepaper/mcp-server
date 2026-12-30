/**
 * Unit tests for drawn-film quality upgrades: multi-scale review workflow,
 * scene-cut detection, GPU supersampling on
 * longer films, studio `surface` helper, category craft guides, shutter
 * `motionBlur`, non-repeating grain, and raised MP4 quantizer quality.
 */
import { describe, it, expect } from 'bun:test';
import { buildReviewPlan, fastestMoment, REVIEW_QUESTIONS, reviewNext } from '../../draw/review.js';
import { drawInstructions } from '../../draw/instructions.js';
import { DRAWN_MP4_QUALITY, GRAINY_MP4_QUALITY, mp4QualityOf } from '../../draw/limits.js';
import { KIT_SOURCE } from '../../draw/kit.js';
import { PARTS, findParts, partsSource, partsText } from '../../draw/parts/index.js';
import { DRAW_GUIDES, findGuides } from '../../draw/guides.js';
import { buildDrawingReviewCode, WORKER_SOURCE } from '../../draw/sandbox.js';
import { keptText, madeAs } from '../../draw/source.js';
import { detectSceneCuts, WORDS_SOURCE } from '../../draw/words.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall } from '../../tools/handlers.js';
import { finishedNote } from '../../tools/handlers.js';
import { DrawInputSchema } from '../../types/schemas.js';

describe('multi-scale review plan and instructions', () => {
  it('builds an opening and 3 key frames, 5-frame cut strips clamped to bounds, and a phone preview time', () => {
    const plan = buildReviewPlan(12, 30, [0.2, 4.5, 9.8, 11.9]);
    expect(plan.keyFrames).toHaveLength(4);
    expect(plan.keyFrames.map((k) => k.label)).toEqual(['opening', 'early', 'mid', 'late']);
    expect(plan.keyFrames[0]!.time).toBeLessThanOrEqual(1);
    expect(plan.strips).toHaveLength(2);
    for (const s of plan.strips) {
      expect(s.times).toHaveLength(5);
      for (const t of s.times) {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(12 - 1 / 30);
      }
    }
    expect(plan.phoneTime).toBeCloseTo(6, 1);
    expect(REVIEW_QUESTIONS).toHaveLength(5);
    // The film first, its faults after.
    expect(REVIEW_QUESTIONS[0]).toMatch(/does it itself with its own parts/);
    expect(REVIEW_QUESTIONS[2]).toMatch(/at the start, and is the last picture complete/);

    const noCutPlan = buildReviewPlan(8, 30, []);
    expect(noCutPlan.strips).toHaveLength(1);
    expect(noCutPlan.strips[0]!.cut).toBeCloseTo(4, 1);
  });

  it('requires real multi-scale review and stays under 4096 chars even with a long export dir', () => {
    const doc = drawInstructions();
    expect(doc.length).toBeLessThan(4096);
    for (const part of [' Idea: ', ' Place: ', ' Beats: ', ' Look: ']) expect(doc).toContain(part);
    expect(doc).toContain('A plain or exact brief stays so.');
    expect(doc).toContain(`${REVIEW_QUESTIONS.length} review questions`);
    // The sheet of sketches was skipped in most films and did not change the idea in the others.
    expect(doc).not.toContain('ideas.png');
    expect(doc).toMatch(/Fix every right warning, on the last look too/);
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
    expect(findGuides('art')).toEqual([]);
    expect(findGuides('chart')[0]?.name).toBe('charts');
    expect(findGuides('charts')[0]?.name).toBe('charts');
    expect(findGuides('3d')[0]?.name).toBe('3d');
  });

  it('deduplicates outlined/extruded words, preserves edge color, avoids bridging across intervening words, and skips occluded words', () => {
    const { joined, occluded } = new Function(
      'RealMath',
      `${WORDS_SOURCE}\nreturn { joined, occluded };`,
    )(Math) as {
      joined: (raw: Array<Record<string, unknown>>) => Array<Record<string, unknown>>;
      occluded: (w: Record<string, unknown>, boxes: Array<{ box: number[]; n: number; opaque: boolean }>) => boolean;
    };

    const mk = (s: string, box: number[], n: number, opts: { color?: number[]; size?: number; stroke?: boolean; sw?: number } = {}) => ({
      s,
      box,
      n,
      alpha: 1,
      color: opts.color ?? [255, 255, 255, 1],
      paint: false,
      font: 'Poppins',
      size: opts.size ?? 80,
      rot: 0,
      sw: opts.sw ?? 0,
      ink: [{ s, x: box[0], y: box[3], font: `${opts.size ?? 80}px Poppins`, space: '0px', align: 'left', base: 'alphabetic', stroke: !!opts.stroke, lw: opts.sw ?? 0, T: [1, 0, 0, 1, 0, 0] }],
    });

    // Multi-pass extruded + outlined text collapses to one entry with stroke edge preserved.
    const outlined = joined([
      mk('HELLO', [104, 104, 304, 184], 1, { color: [11, 36, 88, 1], stroke: true, sw: 14 }),
      mk('HELLO', [102, 102, 302, 182], 2, { color: [11, 36, 88, 1], stroke: false }),
      mk('HELLO', [100, 100, 300, 180], 3, { color: [11, 36, 88, 1], stroke: true, sw: 14 }),
      mk('HELLO', [100, 100, 300, 180], 4, { color: [255, 255, 255, 1], stroke: false }),
    ]);
    expect(outlined).toHaveLength(1);
    expect(outlined[0]?.color).toEqual([255, 255, 255, 1]);
    expect(outlined[0]?.edge).toEqual([11, 36, 88, 1]);

    // Stroke after fill keeps the fill color while recording the outline edge.
    const fillThenStroke = joined([
      mk('BADGE', [100, 100, 300, 180], 1, { color: [255, 255, 255, 1], stroke: false }),
      mk('BADGE', [100, 100, 300, 180], 2, { color: [11, 36, 88, 1], stroke: true, sw: 12 }),
    ]);
    expect(fillThenStroke).toHaveLength(1);
    expect(fillThenStroke[0]?.color).toEqual([255, 255, 255, 1]);
    expect(fillThenStroke[0]?.edge).toEqual([11, 36, 88, 1]);

    // Non-adjacent digits with another word between them must not merge into "2 1".
    const bridged = joined([
      mk('2', [100, 100, 220, 300], 1, { size: 220 }),
      mk('FOR', [230, 160, 330, 240], 2, { size: 90 }),
      mk('1', [340, 100, 440, 300], 3, { size: 220 }),
    ]);
    expect(bridged.map((w) => w.s)).toEqual(['2', 'FOR', '1']);

    // Adjacent single-letter glyphs still join cleanly into one word.
    const letters = joined(['S', 'p', 'o', 'k', 'e'].map((ch, i) => mk(ch, [100 + i * 42, 100, 138 + i * 42, 180], i + 1, { size: 80 })));
    expect(letters.map((w) => w.s)).toEqual(['Spoke']);

    // Occlusion only triggers for later opaque boxes covering most of the word.
    const word = { box: [100, 100, 200, 140], n: 5 };
    expect(occluded(word, [{ box: [0, 0, 400, 400], n: 10, opaque: true }])).toBe(true);
    expect(occluded(word, [{ box: [0, 0, 400, 400], n: 10, opaque: false }])).toBe(false);
    expect(occluded(word, [{ box: [0, 0, 400, 400], n: 2, opaque: true }])).toBe(false);
  });

  it('stops boxUnder at rotated panels via exact parallelogram hit testing and guards faint warnings by visible text color', () => {
    const makeCtx = (transform: { a: number; b: number; c: number; d: number; e: number; f: number }, fillStyle = '#fff5dd') => ({
      fillStyle,
      globalAlpha: 1,
      getTransform: () => transform,
    });
    const rotTransform = (cx: number, cy: number, rad: number) => {
      const cos = Math.cos(rad), sin = Math.sin(rad);
      return { a: cos, b: sin, c: -sin, d: cos, e: cx, f: cy };
    };
    type BoxEntry = { box: number[]; quad: number[] | null; aligned: boolean; n: number; opaque: boolean };
    const api = new Function(
      'RealMath',
      'canvas',
      'frame',
      `${WORDS_SOURCE}\nreturn { words, noteBox, boxUnder };`,
    )(Math, { width: 1080, height: 1920 }, { width: 1080, height: 1920 }) as {
      words: { on: unknown[]; boxes: BoxEntry[]; clip: unknown; n: number };
      noteBox: (c: ReturnType<typeof makeCtx>, x: number, y: number, w: number, h: number) => void;
      boxUnder: (w: { box: number[]; n: number; size: number }, boxes: BoxEntry[]) => number[] | null;
    };

    // Axis-aligned small background tile behind a slightly rotated larger panel (0.018 rad):
    // text drawn on the rotated panel must stop at the rotated panel and return null (not fall through to the tile).
    api.words.on = [];
    api.noteBox(makeCtx({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, '#2e6f52'), 430, 560, 146, 70);
    api.noteBox(makeCtx(rotTransform(500, 600, 0.018), '#fff5dd'), -212, -354, 424, 708);
    expect(api.words.boxes).toHaveLength(2);
    expect(api.words.boxes[0]?.aligned).toBe(true);
    expect(api.words.boxes[0]?.opaque).toBe(true);
    expect(api.words.boxes[1]?.aligned).toBe(false);
    expect(api.words.boxes[1]?.opaque).toBe(false);
    expect(api.words.boxes[1]?.quad).not.toBeNull();
    const textOnRotatedPanel = { box: [390, 580, 610, 620], n: api.words.n++, size: 36 };
    expect(api.boxUnder(textOnRotatedPanel, api.words.boxes)).toBeNull();

    // A rotated thin diagonal strip whose axis-aligned bounding box encloses the text midpoint,
    // but whose actual parallelogram misses it, must NOT block boxUnder from finding the axis-aligned button beneath.
    api.words.boxes = [];
    api.words.n = 0;
    api.noteBox(makeCtx({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, '#112233'), 400, 560, 200, 80);
    // Thin rotated strip centered at (540, 540), angled 45 deg, length 260, thickness 12:
    // its AABB spans roughly [443..637, 443..637] which includes (500, 600), while the strip itself misses (500, 600).
    api.noteBox(makeCtx(rotTransform(540, 540, Math.PI / 4), '#ffaa00'), -130, -6, 260, 12);
    const textOnButton = { box: [380, 585, 620, 615], n: api.words.n++, size: 30 };
    expect(api.boxUnder(textOnButton, api.words.boxes)).toEqual([400, 560, 600, 640]);

    // Normal axis-aligned button still returns its bounds for overflowing text.
    api.words.boxes = [];
    api.words.n = 0;
    api.noteBox(makeCtx({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, '#112233'), 400, 560, 200, 80);
    expect(api.boxUnder({ box: [360, 585, 640, 615], n: api.words.n++, size: 30 }, api.words.boxes)).toEqual([400, 560, 600, 640]);

    // Faint warning must require the word's own color to be present in the finished frame, matching off and past.
    expect(WORDS_SOURCE).toContain("find('faint', a, null, effCR, () => (a.color ? share(bitmap, a.box, a.color) > .06 : true)");
  });

  it('notes the words of a blurred frame once, on the copy at its own moment, before a later copy is drawn', () => {
    const body = WORKER_SOURCE.slice(WORKER_SOURCE.indexOf('function blurred('), WORKER_SOURCE.indexOf('function one('));
    expect(body).toContain('k === noted && !words.seenAt.has(slot)');
    expect(body).toContain('words.boxes = [];');
    // Inside the loop that draws the copies, and nowhere after it.
    expect(body.indexOf('noteFrame(m.t, noteBitmap)')).toBeGreaterThan(body.indexOf('for (let i = 0; i < n; i++)'));
    expect(body.split('noteFrame(')).toHaveLength(2);
  });

  it('keeps a right warning open on the last look, and stops when there is none', () => {
    expect(reviewNext({ verify: true, warnings: 0 })).toMatch(/then stop/);
    const open = reviewNext({ verify: true, warnings: 1 });
    expect(open).toMatch(/1 automatic check names something/);
    expect(open).toMatch(/fix it in one more .* pass before you stop/);
    expect(open).toMatch(/say so in your answer/);
    expect(reviewNext({ verify: false, warnings: 2 })).toMatch(/5 questions.*redraw that part.*2 automatic checks name something/);
  });

  it('shows one frame with the blur, at the fastest moment that is not a cut', () => {
    const diffs = [{ t: 1, d: 5 }, { t: 2, d: 30 }, { t: 3.1, d: 90 }, { t: 4, d: 12 }];
    expect(fastestMoment(diffs, [3])).toBe(2);
    expect(fastestMoment([], [])).toBeNull();
    const plan = buildReviewPlan(8, 30, [3], 2);
    expect(plan.keyFrames.at(-1)).toEqual({ label: 'fastest_with_blur', time: 2, blur: true });
    expect(plan.keyFrames.filter((k) => k.blur)).toHaveLength(1);
    expect(buildReviewPlan(8, 30, [3]).keyFrames.some((k) => k.blur)).toBe(false);
    expect(buildDrawingReviewCode(plan)).toContain('review: !blur');
  });

  it('cleans up uploaded audio after pinepaper_draw finishes so follow-up passes are not blocked', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'pp-draw-audio-'));
    const prevDir = process.env.PINEPAPER_EXPORT_DIR;
    process.env.PINEPAPER_EXPORT_DIR = tmp;
    const calls: string[] = [];
    try {
      const wav = Buffer.alloc(48);
      wav.write('RIFF', 0);
      wav.writeUInt32LE(40, 4);
      wav.write('WAVEfmt ', 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(8000, 24);
      wav.writeUInt32LE(16000, 28);
      wav.writeUInt16LE(2, 32);
      wav.writeUInt16LE(16, 34);
      wav.write('data', 36);
      wav.writeUInt32LE(4, 40);
      writeFileSync(join(tmp, 'bed.wav'), wav);

      const mockController = {
        connected: true,
        executeCode: async (code: string) => {
          if (code.includes('A.uploadAudio(')) {
            calls.push('upload_audio');
            return { success: true, result: { success: true, action: 'upload_audio', media: { id: 'aud_1', registryId: 'reg_1' } } };
          }
          if (code.includes('A.removeMedia(')) {
            calls.push(code.includes('"aud_1"') || code.includes("'aud_1'") ? 'remove:aud_1' : 'remove:list');
            return { success: true, result: { success: true, action: 'remove', id: 'aud_1', removed: true } };
          }
          if (code.includes('listMedia().length')) {
            return { success: true, result: { success: true, open: false, media: 0, page: { width: 640, height: 360, color: '#ffffff' }, items: 0 } };
          }
          if (code.includes('installDrawingCode') || code.includes('registerRenderHook')) {
            return { success: true, result: { success: true, fontsMissing: [], msPerFrame: 2 } };
          }
          if (code.includes('__ppDrawing')) {
            if (code.includes("do: 'words'")) return { success: true, result: { success: true, words: '{}' } };
            return { success: true, result: { success: true, taken: 30, failed: null } };
          }
          return { success: true, result: { success: true } };
        },
      };

      await handleToolCall(
        'pinepaper_draw',
        { code: 'function draw(ctx, t) { box(0, 0, 10, 10, 0, "#fff"); }', width: 640, height: 360, duration: 1, output: 'out.mp4', audio: 'bed.wav' },
        { executionMode: 'browser', executeInBrowser: true, browserController: mockController as never },
      );

      expect(calls).toContain('upload_audio');
      expect(calls.some((c) => c === 'remove:aud_1' || c === 'remove:list')).toBe(true);
    } finally {
      if (prevDir === undefined) delete process.env.PINEPAPER_EXPORT_DIR;
      else process.env.PINEPAPER_EXPORT_DIR = prevDir;
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('motionBlur and non-repeating filmFinish grain', () => {
  it('accepts valid motionBlur inputs, rejects invalid ones, and round-trips through keptText', () => {
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: true }).motionBlur).toBe(true);
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: 0.5 }).motionBlur).toBe(0.5);
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: { shutter: 0.5, subframes: 6 } }).motionBlur).toEqual({ shutter: 0.5, subframes: 6 });
    expect(() => DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: 1.5 })).toThrow();
    expect(() => DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: { subframes: 33 } })).toThrow();

    const kept = keptText('function draw() {}', { width: 1280, height: 720, duration: 6, fps: 30, motionBlur: { shutter: 0.5, subframes: 5 } });
    expect(madeAs(kept).motionBlur).toEqual({ shutter: 0.5, subframes: 5 });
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
