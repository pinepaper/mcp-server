/** What the checks against a real studio share: a server to drive over stdio, and the pixels of the files it writes. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

export const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
/** The studio to check against. Without one this FAILS: a run that checked nothing must not read as a pass. */
export async function givenStudio() {
  const studio = arg('--studio') ?? process.env.PINEPAPER_STUDIO_URL;
  if (!studio) { console.error('FAIL: no studio given. Pass --studio <url> (or PINEPAPER_STUDIO_URL).'); process.exit(1); }
  try { const r = await fetch(studio); if (!r.ok) throw new Error(`HTTP ${r.status}`); } catch (e) { console.error(`FAIL: the studio at ${studio} did not answer: ${e.message}`); process.exit(1); }
  return studio;
}
const cli = join(dirname(fileURLToPath(import.meta.url)), '../../dist/cli.js');

/** One server process: its own browser, as a new session would have. */
export function start({ studio, out, server = cli, name = 'real-studio' }) {
  const child = spawn(process.execPath, [server], {
    stdio: ['pipe', 'pipe', 'ignore'],
    // Custom code is allowed for one thing: moving an item the way a person's drag does.
    env: { ...process.env, PINEPAPER_STUDIO_URL: studio, PINEPAPER_EXPORT_DIR: out, PINEPAPER_TOOLKIT: 'full', PINEPAPER_ALLOW_CODE: '1', PINEPAPER_RUN_COUNT: 'off' },
  });
  let id = 0;
  const waiting = new Map();
  createInterface({ input: child.stdout }).on('line', (l) => { try { const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id); } catch { /* not a reply */ } });
  const rpc = (method, params) => new Promise((ok, no) => {
    const n = ++id;
    const t = setTimeout(() => no(new Error(`${method} ${params.name ?? ''}: no answer in 180 s`)), 180_000);
    waiting.set(n, (m) => { clearTimeout(t); ok(m); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`);
  });
  const call = async (tool, args, { mayFail = false } = {}) => {
    const r = (await rpc('tools/call', { name: `pinepaper_${tool}`, arguments: args })).result ?? {};
    const text = (r.content ?? []).map((c) => c.text ?? '').join('\n');
    if (r.isError && !mayFail) throw new Error(`${tool} failed: ${text.slice(0, 300)}`);
    return { text, isError: !!r.isError };
  };
  return {
    call,
    ready: rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name, version: '1' } }).then(() => { child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); }),
    batch: (operations, more = {}) => call('agent_batch_execute', { operations, ...more }),
    items: async () => JSON.parse((await call('get_items', {})).text).result.items,
    stop: () => new Promise((ok) => { child.once('exit', ok); child.stdin.end(); setTimeout(() => child.kill(), 5000).unref(); }),
  };
}

/** Pixels of an 8-bit PNG. */
export function png(file) {
  const b = readFileSync(file);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), n = { 2: 3, 6: 4 }[b[25]];
  if (b[24] !== 8 || !n || b[28]) throw new Error('unexpected kind of PNG');
  const parts = [];
  for (let i = 8; i < b.length;) { const len = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'IDAT') parts.push(b.subarray(i + 8, i + 8 + len)); i += len + 12; }
  const raw = inflateSync(Buffer.concat(parts)), row = w * n, px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? px[y * row + x - n] : 0, u = y ? px[(y - 1) * row + x] : 0, c = x >= n && y ? px[(y - 1) * row + x - n] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
      px[y * row + x] = raw[y * (row + 1) + 1 + x] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0);
    }
  }
  return { w, h, n, px };
}
/** The box around every pixel that differs, as fractions of the picture, or null. */
export function changedBox(fa, fb) {
  const a = png(fa), b = png(fb);
  if (a.w !== b.w || a.h !== b.h) throw new Error(`sizes differ: ${a.w}x${a.h} and ${b.w}x${b.h}`);
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) for (let c = 0; c < 3; c++) if (a.px[(y * a.w + x) * a.n + c] !== b.px[(y * b.w + x) * b.n + c]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); break; }
  return x1 < 0 ? null : { x0: x0 / a.w, y0: y0 / a.h, x1: x1 / a.w, y1: y1 / a.h };
}
/** The share of pixels a person could tell apart: an edge a rounding away is not one. */
export function differs(fa, fb) {
  const a = png(fa), b = png(fb); let n = 0;
  if (a.w !== b.w || a.h !== b.h) throw new Error(`sizes differ: ${a.w}x${a.h} and ${b.w}x${b.h}`);
  for (let i = 0; i < a.w * a.h; i++) { let d = 0; for (let c = 0; c < 3; c++) d += Math.abs(a.px[i * a.n + c] - b.px[i * b.n + c]); if (d > 60) n++; }
  return n / (a.w * a.h);
}
/**
 * How much two pictures differ to the eye: the share of pixels with nothing like them within one pixel, and the same for the worst square of
 * 32. An edge that is smoothed a little differently does not count; a letter in another face does.
 */
export function looks(fa, fb) {
  const a = png(fa), b = png(fb);
  if (a.w !== b.w || a.h !== b.h) return { all: 1, square: 1, size: `${a.w}x${a.h} and ${b.w}x${b.h}` };
  const like = (p, i, q, j) => { for (let c = 0; c < 3; c++) if (Math.abs(p.px[i * p.n + c] - q.px[j * q.n + c]) > 32) return false; return true; };
  const near = (p, q, x, y) => { for (let v = Math.max(0, y - 1); v <= Math.min(a.h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(a.w - 1, x + 1); u++) if (like(p, y * a.w + x, q, v * a.w + u)) return true; return false; };
  const off = new Uint8Array(a.w * a.h); let n = 0, square = 0;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) if (!like(a, y * a.w + x, b, y * a.w + x) && (!near(a, b, x, y) || !near(b, a, x, y))) { off[y * a.w + x] = 1; n++; }
  for (let y = 0; y < a.h; y += 16) for (let x = 0; x < a.w; x += 16) { let m = 0; for (let v = y; v < Math.min(a.h, y + 32); v++) for (let u = x; u < Math.min(a.w, x + 32); u++) m += off[v * a.w + u]; square = Math.max(square, m / 1024); }
  return { all: n / (a.w * a.h), square };
}
/** How many clearly different colours a picture has: one means there is nothing on it. */
export function colours(f) { const a = png(f), seen = new Set(); for (let i = 0; i < a.w * a.h; i += 3) seen.add([0, 1, 2].map((c) => a.px[i * a.n + c] >> 5).join()); return seen.size; }
