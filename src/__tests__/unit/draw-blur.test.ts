/**
 * Motion blur of a drawn film, run in the worker's own code on a small stand-in canvas: a frame gets as many copies as its
 * movement needs, so fast things do not come out as separate ghosts and still ones cost next to nothing.
 */
import { describe, expect, it } from 'bun:test';
import { DEFAULT_BLUR_COPIES, MOST_BLUR_COPIES, workerScript } from '../../draw/sandbox.js';

const W = 240, H = 12;
interface Bits { width: number; height: number; px: Float64Array; close?: () => void }

/** Only what the worker needs here: filled boxes, pictures laid over each other with an alpha, and pixels read back. */
class Ctx {
  fillStyle = '#000'; globalAlpha = 1; globalCompositeOperation = 'source-over'; #font = '10px serif'; #dx = 0;
  constructor(readonly canvas: Canvas) {}
  get font() { return this.#font; } set font(v: string) { this.#font = v; }
  reset() { this.canvas.px.fill(0); this.#dx = 0; this.globalAlpha = 1; }
  scale() {} save() {} restore() {} setTransform() { this.#dx = 0; } translate(x: number) { this.#dx += x; }
  getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: this.#dx, f: 0 }; }
  fillText() {} strokeText() {} measureText() { return { width: 0 }; }
  clearRect() { this.canvas.px.fill(0); }
  #over(i: number, c: number[], a: number) { const p = this.canvas.px; for (let k = 0; k < 3; k++) p[i * 4 + k] = Math.round(p[i * 4 + k]! * (1 - a) + c[k]! * a); p[i * 4 + 3] = Math.round(p[i * 4 + 3]! * (1 - a) + 255 * a); }
  fillRect(x: number, _y: number, w: number) {
    const v = this.fillStyle === '#fff' ? 255 : 0;
    for (let q = Math.max(0, Math.floor(x)); q < Math.min(W, Math.ceil(x + w)); q++) {
      const part = Math.min(q + 1, x + w) - Math.max(q, x);
      for (let y = 0; y < H; y++) this.#over(y * W + q, [v, v, v], part * this.globalAlpha);
    }
  }
  drawImage(b: Bits) { for (let i = 0; i < W * H; i++) this.#over(i, [b.px[i * 4]!, b.px[i * 4 + 1]!, b.px[i * 4 + 2]!], this.globalAlpha); }
  getImageData() { return { data: Uint8ClampedArray.from(this.canvas.px) }; }
}
class Canvas {
  px: Float64Array; #c: Ctx | null = null;
  constructor(public width: number, public height: number) { this.px = new Float64Array(W * H * 4); }
  getContext(_kind: string, _o?: unknown) { return this.#c ??= new Ctx(this); }
  transferToImageBitmap(): Bits { return { width: this.width, height: this.height, px: this.px.slice(), close() {} }; }
}

/** A white bar, `speed` pixels a second. Its film is 30 frames a second, so an open shutter of half a frame sees a sixtieth of that. */
async function film(speed: number, subframes: number) {
  const seen: number[] = [];
  const code = `function draw(ctx, t) { tell(t); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, ${W}, ${H}); ctx.fillStyle = '#fff'; ctx.fillRect(40 + ${speed} * (t - 1), 0, 4, ${H}); }`;
  const canvas = class extends Canvas {};
  const api = new Function('self', 'OffscreenCanvas', 'OffscreenCanvasRenderingContext2D', 'FontFace', 'createImageBitmap', 'tell', `${workerScript(code).replace(/^const FIRST_LINE/, 'var FIRST_LINE')}\n;return { load, one };`)(
    { fonts: { add() {} } }, canvas, Ctx, class {}, async () => null, (t: number) => seen.push(t)) as { load(m: unknown): Promise<void>; one(m: { t: number; review?: boolean }): Bits };
  await api.load({ width: W, height: H, duration: 4, fps: 30, scale: 1, source: code, fonts: [], pictures: [], motionBlur: { shutter: 0.5, subframes } });
  return { seen, one: api.one };
}
const row = (b: Bits) => Array.from({ length: W }, (_, x) => b.px[x * 4]!);

describe('motion blur of a drawn film', () => {
  it('takes two copies when nothing moves and few for a slow move', async () => {
    const still = await film(0, MOST_BLUR_COPIES);
    still.one({ t: 1 });
    expect(still.seen).toHaveLength(2);
    const slow = await film(12, MOST_BLUR_COPIES);
    slow.one({ t: 1 });
    expect(slow.seen.length).toBeGreaterThanOrEqual(4);
    expect(slow.seen.length).toBeLessThanOrEqual(8);
  });

  it('takes as many as it may for a fast move, evenly apart, and leaves one smear where few copies leave ghosts', async () => {
    // 60 px while the shutter is open: five copies of a 4 px bar stand 12 px apart.
    const few = await film(3600, 5), many = await film(3600, MOST_BLUR_COPIES);
    const ghosts = row(few.one({ t: 1 })).slice(20, 60), smear = row(many.one({ t: 1 })).slice(20, 60);
    expect(few.seen).toHaveLength(5);
    expect(many.seen).toHaveLength(MOST_BLUR_COPIES);
    const times = many.seen.slice().sort((a, b) => a - b), gaps = times.slice(1).map((t, i) => t - times[i]!);
    for (const g of gaps) expect(g).toBeCloseTo(1 / 60 / MOST_BLUR_COPIES, 5);
    expect((times[0]! + times[times.length - 1]!) / 2).toBeCloseTo(1, 4);
    const dark = (r: number[]) => r.filter((v) => v < 6).length;
    expect(dark(ghosts)).toBeGreaterThan(15);
    expect(dark(smear)).toBe(0);
    expect(Math.max(...smear) - Math.min(...smear)).toBeLessThan(14);
  });

  it('keeps to the number that was asked for, and leaves blur out of a review frame', async () => {
    const eight = await film(3600, 8);
    eight.one({ t: 1 });
    expect(eight.seen).toHaveLength(8);
    const sixteen = await film(3600, 16);
    sixteen.one({ t: 1 });
    expect(sixteen.seen).toHaveLength(16);
    const review = await film(3600, MOST_BLUR_COPIES);
    review.one({ t: 1, review: true });
    expect(review.seen).toEqual([1]);
  });

  it('defaults adaptive upper bound to DEFAULT_BLUR_COPIES (12) while keeping MOST_BLUR_COPIES (32) opt-in', async () => {
    expect(DEFAULT_BLUR_COPIES).toBe(12);
    expect(MOST_BLUR_COPIES).toBe(32);
    const def = await film(3600, DEFAULT_BLUR_COPIES);
    def.one({ t: 1 });
    expect(def.seen.length).toBeLessThanOrEqual(DEFAULT_BLUR_COPIES);
    expect(def.seen.length).toBeGreaterThanOrEqual(8);
  });
});
