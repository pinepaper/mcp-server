/**
 * Unit tests for what 1.7.18 adds to drawn films: scene-cut detection, the studio `surface` helper,
 * word checks and shutter `motionBlur`.
 */
import { describe, it, expect } from 'bun:test';
import { findParts, partsSource, partsText } from '../../draw/parts/index.js';
import { WORKER_SOURCE } from '../../draw/sandbox.js';
import { keptText, madeAs } from '../../draw/source.js';
import { detectSceneCuts, WORDS_SOURCE } from '../../draw/words.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall } from '../../tools/handlers.js';
import { DrawInputSchema } from '../../types/schemas.js';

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
    expect(partsText('surface')).toContain('studioLight');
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

      // The film made from one with sound has it too, until it is told not to or the file is gone.
      const again = async (more: object) => {
        calls.length = 0;
        writeFileSync(join(tmp, 'a.mp4'), 'x');
        writeFileSync(join(tmp, 'a.mp4.draw.js'), keptText('function draw(ctx, t) { box(0, 0, 10, 10, 0, "#fff"); }', { width: 640, height: 360, duration: 1, fps: 30, audio: { file: 'bed.wav', volume: .5, start: 0, loop: false } }));
        await handleToolCall('pinepaper_draw', { from: 'a.mp4', change: { '#fff': '#eee' }, output: 'b.mp4', ...more }, { executionMode: 'browser', executeInBrowser: true, browserController: mockController as never });
      };
      await again({});
      expect(calls).toContain('upload_audio');
      await again({ audio: 'none' });
      expect(calls).not.toContain('upload_audio');
      await again({ output: 'b.png' });
      expect(calls).not.toContain('upload_audio');
      rmSync(join(tmp, 'bed.wav'));
      await again({});
      expect(calls).not.toContain('upload_audio');
    } finally {
      if (prevDir === undefined) delete process.env.PINEPAPER_EXPORT_DIR;
      else process.env.PINEPAPER_EXPORT_DIR = prevDir;
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('motionBlur', () => {
  it('accepts valid motionBlur inputs, rejects invalid ones, and round-trips through keptText', () => {
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: true }).motionBlur).toBe(true);
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: 0.5 }).motionBlur).toBe(0.5);
    expect(DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: { shutter: 0.5, subframes: 6 } }).motionBlur).toEqual({ shutter: 0.5, subframes: 6 });
    expect(() => DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: 1.5 })).toThrow();
    expect(() => DrawInputSchema.parse({ width: 640, height: 360, duration: 3, motionBlur: { subframes: 33 } })).toThrow();

    const kept = keptText('function draw() {}', { width: 1280, height: 720, duration: 6, fps: 30, motionBlur: { shutter: 0.5, subframes: 5 } });
    expect(madeAs(kept).motionBlur).toEqual({ shutter: 0.5, subframes: 5 });
  });

});
