/**
 * WHAT A FIXED DRAWING PAINTS, WITHOUT A BROWSER.
 *
 * A drawing kept beside a film is run again months later, by a newer version. Its own code has not changed, but the helpers it calls
 * (kit.ts, parts/) are the server's, so a change to one of them changes a film nobody touched. This runs the worker's own code on a
 * canvas that paints nothing and writes down every call: the same calls are the same picture on the same browser.
 *
 * WHAT IT DOES NOT SEE: the browser's fonts and encoder, the studio's exporter, 3D (no graphics here, so a drawing takes its flat
 * version) and what a picture holds. Those need a real studio: `bun run verify:saved-files --studio <url>`.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Moments of a film that are looked at, as shares of its length. */
const MOMENTS = [0, 0.13, 0.29, 0.46, 0.62, 0.81, 0.97];

type Matrix = [number, number, number, number, number, number];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

class Pixels {
  data: Uint8ClampedArray; colorSpace = 'srgb';
  constructor(public width: number, public height: number) { this.data = new Uint8ClampedArray(Math.max(0, Math.round(width) * Math.round(height) * 4)); }
}

/** A canvas that keeps a record in place of a picture. One hash takes the calls of every canvas, in the order they were made. */
function recorder() {
  let hash = createHash('sha256'), calls = 0;
  const made: Record<string, number> = {};
  const ids = new WeakMap<object, string>();
  const named = <T extends object>(kind: string, o: T): T => { ids.set(o, `${kind}${made[kind] = (made[kind] ?? 0) + 1}`); return o; };
  // The last digits of a sine differ between JavaScript engines, and no pixel shows a thousandth.
  const plain = (v: unknown): unknown => {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1000) / 1000 + 0 : String(v);
    if (typeof v === 'string') return v.replace(/-?\d+\.\d{4,}/g, (m) => String(Math.round(Number(m) * 1000) / 1000 + 0));
    if (v === null || typeof v !== 'object') return v === undefined ? null : v;
    const id = ids.get(v);
    if (id) return id;
    // Pixels are named by what they hold: written out, a frame of them is millions of numbers.
    if (v instanceof Pixels) return { width: v.width, height: v.height, data: createHash('sha256').update(v.data).digest('hex') };
    if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<unknown>, plain);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  };
  const note = (on: object, what: string, args: readonly unknown[]): void => { calls++; hash.update(`${ids.get(on)}.${what}(${JSON.stringify(args.map(plain))})\n`); };

  class Context2D {
    canvas: Canvas;
    #font = '10px sans-serif';
    #m: Matrix = [1, 0, 0, 1, 0, 0];
    #kept: Array<{ m: Matrix; font: string; set: Record<string, unknown> }> = [];
    #set: Record<string, unknown> = {};
    constructor(canvas: Canvas) { this.canvas = canvas; }
    get font(): string { return this.#font; }
    set font(v: string) { this.#font = String(v); note(this, 'font', [v]); }
    read(k: string): unknown { return this.#set[k] ?? DEFAULTS[k]; }
    write(k: string, v: unknown): void { this.#set[k] = v; note(this, k, [v]); }
    save(): void { this.#kept.push({ m: this.#m, font: this.#font, set: { ...this.#set } }); note(this, 'save', []); }
    restore(): void { const k = this.#kept.pop(); if (k) { this.#m = k.m; this.#font = k.font; this.#set = k.set; } note(this, 'restore', []); }
    reset(): void { this.#kept = []; this.#set = {}; this.#m = [1, 0, 0, 1, 0, 0]; this.#font = '10px sans-serif'; note(this, 'reset', []); }
    move(what: string, args: number[], n: Matrix, fresh = false): void { this.#m = fresh ? n : times(this.#m, n); note(this, what, args); }
    translate(x: number, y: number): void { this.move('translate', [x, y], [1, 0, 0, 1, x, y]); }
    scale(x: number, y: number): void { this.move('scale', [x, y], [x, 0, 0, y, 0, 0]); }
    rotate(a: number): void { this.move('rotate', [a], [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }
    transform(...m: Matrix): void { this.move('transform', m, m); }
    setTransform(...m: unknown[]): void {
      const o = (typeof m[0] === 'object' && m[0] ? m[0] : null) as Record<string, number> | null;
      const n = (o ? [o.a, o.b, o.c, o.d, o.e, o.f] : m.length ? m : [1, 0, 0, 1, 0, 0]) as Matrix;
      this.move('setTransform', n, n, true);
    }
    resetTransform(): void { this.setTransform(); }
    getTransform(): Record<string, unknown> { const [a, b, c, d, e, f] = this.#m; return { a, b, c, d, e, f, is2D: true, isIdentity: false }; }
    measureText(s: string): Record<string, number> {
      const px = Number(/([\d.]+)px/.exec(this.#font)?.[1] ?? 10), heavy = /\b(bold|[6-9]00)\b/.test(this.#font) ? 0.58 : 0.52;
      const width = [...String(s)].reduce((w, ch) => w + (/[ilI.,'!|]/.test(ch) ? 0.5 : /[mwMW@]/.test(ch) ? 1.5 : 1) * heavy * px, 0);
      return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: px * 0.74, actualBoundingBoxDescent: px * 0.21, fontBoundingBoxAscent: px * 0.93, fontBoundingBoxDescent: px * 0.25 };
    }
    getImageData(x: number, y: number, w: number, h: number): unknown { note(this, 'getImageData', [x, y, w, h]); return new Pixels(w, h); }
    createImageData(w: number, h: number): unknown { return new Pixels(w, h); }
    isPointInPath(): boolean { return false; }
    isPointInStroke(): boolean { return false; }
    getLineDash(): unknown[] { return []; }
    getContextAttributes(): object { return {}; }
  }
  const DEFAULTS: Record<string, unknown> = {
    fillStyle: '#000000', strokeStyle: '#000000', globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    miterLimit: 10, lineDashOffset: 0, shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, filter: 'none', textAlign: 'start',
    textBaseline: 'alphabetic', direction: 'inherit', letterSpacing: '0px', wordSpacing: '0px', fontKerning: 'auto', imageSmoothingEnabled: true, imageSmoothingQuality: 'low',
  };
  for (const k of Object.keys(DEFAULTS)) Object.defineProperty(Context2D.prototype, k, { configurable: true, get(this: Context2D) { return this.read(k); }, set(this: Context2D, v: unknown) { this.write(k, v); } });
  for (const k of ['beginPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'fill', 'stroke', 'clip', 'fillRect',
    'strokeRect', 'clearRect', 'fillText', 'strokeText', 'drawImage', 'putImageData', 'setLineDash']) {
    (Context2D.prototype as unknown as Record<string, unknown>)[k] = function (this: Context2D, ...a: unknown[]) { note(this, k, a); };
  }
  for (const k of ['createLinearGradient', 'createRadialGradient', 'createConicGradient', 'createPattern']) {
    (Context2D.prototype as unknown as Record<string, unknown>)[k] = function (this: Context2D, ...a: unknown[]) {
      const g = named('paint', { addColorStop(at: number, c: string) { note(g, 'addColorStop', [at, c]); }, setTransform(m: unknown) { note(g, 'setTransform', [m]); } });
      note(this, k, [...a, g]);
      return g;
    };
  }
  class Canvas {
    #c: Context2D | null = null;
    constructor(public width: number, public height: number) { named('canvas', this); }
    getContext(kind: string): Context2D | null {
      if (kind !== '2d') return null;
      if (!this.#c) { this.#c = named('ctx', new Context2D(this)); note(this.#c, 'canvas', [this.width, this.height]); }
      return this.#c;
    }
    transferToImageBitmap(): object { return named('bitmap', { width: this.width, height: this.height, close() {} }); }
  }
  class Path {
    constructor(from?: unknown) { named('path', this); note(this, 'path', from === undefined ? [] : [from]); }
  }
  for (const k of ['closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'addPath']) {
    (Path.prototype as unknown as Record<string, unknown>)[k] = function (this: Path, ...a: unknown[]) { note(this, k, a); };
  }
  return { Canvas, Context2D, Path, Pixels, take: () => { const d = hash.digest('hex').slice(0, 16), n = calls; hash = createHash('sha256'); calls = 0; return { digest: d, calls: n }; } };
}

interface Film { width: number; height: number; duration: number; fps: number; brand?: unknown }

/** One line for a drawing: a digest of its calls at each moment. `workerScript` is the version's own (src/draw/sandbox.ts). */
export async function paintsOf(source: string, workerScript: (source: string) => string): Promise<string> {
  const head = /^\/\/ pinepaper_draw (\{.*\})/.exec(source);
  const film: Film = { width: 1280, height: 720, duration: 0, fps: 30, ...(head ? JSON.parse(head[1]!) as Partial<Film> : {}) };
  const r = recorder(), self = { fonts: { add() {} } };
  const script = workerScript(source).replace(/^const FIRST_LINE/, 'var FIRST_LINE');
  const run = new Function('self', 'OffscreenCanvas', 'OffscreenCanvasRenderingContext2D', 'Path2D', 'ImageData', 'FontFace', 'createImageBitmap',
    `${script}\n;return { load, paint: typeof paintAt === 'function' ? paintAt : one };`) as (...a: unknown[]) => { load(m: object): Promise<void>; paint(m: object): unknown };
  const api = run(self, r.Canvas, r.Context2D, r.Path, r.Pixels, class {}, async () => { throw new Error('a picture is not read here'); });
  await api.load({ ...film, scale: 1, still: !film.duration, source, fonts: [], pictures: [], brand: film.brand });
  const at = film.duration ? MOMENTS.map((k) => Math.round(k * film.duration * film.fps) / film.fps) : [0];
  const out: string[] = [];
  for (const t of at) { api.paint({ t, film: false }); const { digest, calls } = r.take(); if (calls < 3) throw new Error(`nothing was painted at ${t} s`); out.push(digest); }
  return createHash('sha256').update(out.join()).digest('hex').slice(0, 24);
}

/** The drawings of a folder that name no picture, as file name and text. */
export function drawingsIn(folder: string): Array<[name: string, source: string]> {
  return readdirSync(folder).filter((n) => n.endsWith('.draw.js')).sort().map((n): [string, string] => [n, readFileSync(join(folder, n), 'utf8')]).filter(([, source]) => !/\bimage\(\s*['"`]/.test(source));
}
