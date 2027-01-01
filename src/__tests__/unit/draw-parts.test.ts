import { describe, expect, it } from 'vitest';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KIT_NAMES, KIT_SOURCE } from '../../draw/kit.js';
import { findParts, PARTS, partsSource, partsText, partsUsed } from '../../draw/parts/index.js';
import { drawingFirstLine, workerScript } from '../../draw/sandbox.js';
import { DRAW_DESCRIPTIONS } from '../../draw/instructions.js';
import { findDesigns, recordDesign } from '../../ontology/designs.js';
import { handleToolCall } from '../../tools/handlers.js';
import { PEN_LETTERS } from '../../draw/parts/letters.js';

type P = [number, number];
const NAMES = PARTS.map((p) => p.name);
const frame = { width: 1920, height: 1080 };
const drawn: string[] = [];
const cx = new Proxy({} as Record<string, unknown>, { get: (t, k) => t[k as string] ?? ((...a: unknown[]) => { drawn.push(`${String(k)}(${a.join(',')})`); return { width: 40 }; }), set: (t, k, v) => { t[k as string] = v; return true; } });
const parts = new Function('cx', 'frame', 'random', 'Path2D', `${KIT_SOURCE}${partsSource(NAMES)}; return { ${[...NAMES, 'say'].join(', ')} };`)(cx, frame, () => { throw new Error('a part used the drawing\'s own random numbers'); }, class { constructor(readonly d: string) {} }) as Record<string, (...a: unknown[]) => any>;
const near = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('the functions a drawing can call', () => {
  it('are sent only when a drawing calls them, and its own of that name wins', () => {
    expect(partsUsed('const m = maze(1,2,3,4); function draw() { say(`${walker(1,2,3).head}`); }')).toEqual(['maze', 'walker']);
    expect(partsUsed('// maze(1)\nconst a = "walker(2)"; const along = (x) => x; along(2); o.along(3); function draw() {}')).toEqual([]);
    const plain = workerScript('function draw() {}'), with1 = workerScript('const m = maze(1,2,3,4);\nfunction draw() {}');
    expect(plain).not.toContain('carveMaze'); expect(with1).toContain('carveMaze');
    // The line an error names is still the drawing's own.
    expect(with1.split('\n')[drawingFirstLine(with1) - 1]).toBe('const m = maze(1,2,3,4);');
    for (const n of NAMES) { expect(KIT_NAMES as readonly string[]).not.toContain(n); expect(DRAW_DESCRIPTIONS.pinepaper_draw).toContain(n); }
    expect(() => new Function(workerScript(PARTS.map((p) => `${p.name}();`).join('') + 'function draw() {}'))).not.toThrow();
  });
  it('are found by plain words, in a short reply, without a studio', async () => {
    for (const [ask, name] of [['a labyrinth', 'maze'], ['word search puzzle', 'wordSearch'], ['handwriting', 'tracing'], ['walking man', 'walker'], ['plane on a route', 'along'], ['curved text', 'textOn'], ...NAMES.map((n) => [n, n])] as const) expect(findParts(ask)[0]?.name, ask).toBe(name);
    // About 150 tokens each; a lookup costs less than writing the thing.
    for (const p of PARTS) expect(`${p.call}${p.example}`.length, p.name).toBeLessThan(640);
    const r = await handleToolCall('pinepaper_draw', { find: 'maze, walker' }, { executionMode: 'code' });
    expect((r.content![0] as { text: string }).text).toMatch(/^maze: [\s\S]*\nwalker: /);
    for (const ask of ['something for a birthday', 'part of the art', 'a']) expect(findParts(ask), ask).toEqual([]);
    expect(partsText('submarine')).toContain('Nothing fits "submarine"');
    const g = await handleToolCall('pinepaper_query_ontology', { query: 'drawing_functions' }, { executionMode: 'code' });
    expect((g.content![0] as { text: string }).text).toContain('pp:draw/walker');
  });
  it('are in the record of a film, so films that use one can be found', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pp-parts-'))), was = process.env.PINEPAPER_EXPORT_DIR; process.env.PINEPAPER_EXPORT_DIR = dir;
    try {
      for (const [file, functions] of [['a.pdf', ['maze']], ['b.mp4', []]] as const) await recordDesign({ file: join(dir, file), madeWith: 'pinepaper_draw', texts: [], colours: [], fonts: [], functions: [...functions] });
      const found = await findDesigns('maze');
      expect(found.count).toBe(1); expect(found.designs[0]).toMatchObject({ functions: ['maze'] });
    } finally { if (was === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = was; rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('maze', () => {
  it('has one way through at every level, the path crosses no wall, and a seed gives the same maze', () => {
    for (const level of ['easy', 'medium', 'hard', 'expert']) for (const seed of [1, 2, 3]) {
      const m = parts.maze(80, 200, 656, 760, { level, seed });
      expect(m.path[0]).toEqual(m.start); expect(m.path.at(-1)).toEqual(m.end);
      const crosses = (a: P, b: P) => m.walls.some(([p, q]: [P, P]) => p[0] === q[0] ? (a[0] - p[0]) * (b[0] - p[0]) < -1e-6 && a[1] > p[1] && a[1] < q[1] : (a[1] - p[1]) * (b[1] - p[1]) < -1e-6 && a[0] > p[0] && a[0] < q[0]);
      for (let i = 1; i < m.path.length; i++) { expect(near(m.path[i - 1], m.path[i])).toBeLessThan(m.cell * 1.001); expect(crosses(m.path[i - 1], m.path[i])).toBe(false); }
      // A maze with one way between any two cells has exactly cells - 1 openings.
      const inner = m.walls.reduce((n: number, [p, q]: [P, P]) => n + near(p, q) / m.cell, 0) - 2 * (m.cols + m.rows) + 2;
      expect(Math.round(m.cols * (m.rows - 1) + m.rows * (m.cols - 1) - inner)).toBe(m.cols * m.rows - 1);
      for (const [p, q] of m.walls) for (const c of [p, q]) { expect(c[0]).toBeGreaterThanOrEqual(80 - 1e-6); expect(c[0]).toBeLessThanOrEqual(736 + 1e-6); expect(c[1]).toBeGreaterThanOrEqual(200 - 1e-6); expect(c[1]).toBeLessThanOrEqual(960 + 1e-6); }
      expect(parts.maze(80, 200, 656, 760, { level, seed })).toEqual(m);
    }
    expect(parts.maze(0, 0, 100, 100, { seed: 1 })).not.toEqual(parts.maze(0, 0, 100, 100, { seed: 2 }));
    expect(() => parts.maze(0, 0, 1, 1, { level: 'huge' })).toThrow(/easy, medium/);
  });
});

describe('wordSearch', () => {
  it('holds every word exactly once, where its answer says', () => {
    const words = ['OCEAN', 'WHALE', 'Ice cream', 'CRAB', 'CORAL', 'SQUID', 'TURTLE', 'EEL', 'SHARK'];
    for (let seed = 1; seed <= 12; seed++) {
      const w = parts.wordSearch(words, 100, 200, 600, { seed }), n = Math.sqrt(w.letters.length), at = (r: number, c: number) => (r < 0 || c < 0 || r >= n || c >= n ? '' : w.letters[r * n + c][0]);
      expect(w.letters.every((l: unknown[]) => /^[A-Z]$/.test(String(l[0])))).toBe(true);
      expect(w.answers.map((a: { word: string }) => a.word)).toEqual(words);
      for (const a of w.answers) {
        const plain = a.word.toUpperCase().replace(' ', ''), read = [...plain].map((_, i) => { const u = i / (plain.length - 1), x = a.from[0] + (a.to[0] - a.from[0]) * u, y = a.from[1] + (a.to[1] - a.from[1]) * u; return w.letters.find((l: [string, number, number]) => near([l[1], l[2]], [x, y]) < 1)?.[0]; }).join('');
        expect(read).toBe(plain);
        let times = 0;
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1], [0, -1], [-1, 0], [-1, -1], [-1, 1]]) if ([...plain].every((l, k) => at(r + k * dr!, c + k * dc!) === l)) times++;
        expect(times, `${plain} seed ${seed}`).toBe(1);
      }
    }
  });
  it('refuses what it cannot hold instead of leaving a word out', () => {
    expect(() => parts.wordSearch(['CAFÉ'], 0, 0, 9)).toThrow(/A to Z, not "CAFÉ"/); expect(() => parts.wordSearch(['CAT', 'cat'], 0, 0, 9)).toThrow(/twice/); expect(() => parts.wordSearch([], 0, 0, 9)).toThrow();
  });
});

describe('walker', () => {
  it('never slides a foot that carries weight, keeps limbs their length and stays above the ground', () => {
    for (const dir of [1, -1]) {
      const h = 400, L = .25 * h; let planted = 0;
      const at = (d: number) => parts.walker(1000 + d * dir, 800, h, { from: 1000, dir });
      for (let d = 0; d < 900; d += 3) {
        const a = at(d), b = at(d + 3); let down = 0;
        for (const s of ['near', 'far']) {
          expect(near(a.hip, a[s].knee)).toBeCloseTo(L, 1); expect(near(a[s].knee, a[s].ankle)).toBeCloseTo(L, 1);
          // The knee is ahead of the line from hip to ankle.
          expect((a[s].knee[0] - (a.hip[0] + a[s].ankle[0]) / 2) * dir).toBeGreaterThan(-1);
          for (const p of ['heel', 'toe']) { expect(a[s][p][1]).toBeLessThan(800 + 1); if (Math.abs(a[s][p][1] - 800) < 1e-6 && Math.abs(b[s][p][1] - 800) < 1e-6) { expect(Math.abs(a[s][p][0] - b[s][p][0])).toBeLessThan(1e-6); down++; } }
          for (const j of ['knee', 'ankle', 'heel', 'toe', 'hand']) expect(near(a[s][j], b[s][j]), `${j} at ${d}`).toBeLessThan(16);
        }
        if (down) planted++;
      }
      // One foot or the other is always on the ground.
      expect(planted).toBeGreaterThan(295);
    }
  });
  it('comes to stand with both feet flat', () => {
    const p = parts.walker(777, 800, 400, { from: 0, stop: 1 });
    for (const s of ['near', 'far']) { expect(p[s].heel[1]).toBeCloseTo(800, 6); expect(p[s].toe[1]).toBeCloseTo(800, 6); expect(Math.abs(p[s].ankle[0] - 777)).toBeLessThan(20); }
    expect(p.head[1]).toBeGreaterThan(400);
    expect(Number.isFinite(p.torsoAngle)).toBe(true);
    expect(Number.isFinite(p.headTilt)).toBe(true);
    const pTimed = parts.walker(777, 800, 400, { from: 0, stop: 1, t: 1.5 });
    expect(pTimed.near.heel[1]).toBeCloseTo(800, 6);
    expect(pTimed.far.toe[1]).toBeCloseTo(800, 6);
    expect(near(pTimed.hip, pTimed.near.knee)).toBeCloseTo(100, 1);
    expect(Number.isFinite(pTimed.headTilt)).toBe(true);
    expect(pTimed.headTilt).not.toBe(p.headTilt);
    expect(Number.isFinite(p.hipTwist)).toBe(true);
    expect(p.groundShadow).toHaveLength(4);
    expect(p.groundShadow[1]).toBe(800);
    expect(p.groundShadow[2]).toBeGreaterThan(0);
    expect(p.groundShadow[3]).toBeGreaterThan(0);
    expect(p.stepPhase).toBeGreaterThanOrEqual(0);
    expect(p.stepPhase).toBeLessThan(1);
  });
});

describe('a wrong call', () => {
  it('refuses a wrong call of any function, and says how to call it', () => {
    // Without this a call with a number left out painted nothing and was reported as made.
    for (const [name, ...given] of [['maze', 'medium'], ['maze', 10, 10, {}], ['walker'], ['walker', { x: 1 }], ['along', [[0, 0], [9, 9]]], ['along', [[0, 0]], .5], ['along', .5, [[0, 0], [9, 9]]], ['tracing', 'Aa'], ['textOn', 'HI', 200, 200, 50, '#000'], ['textOn', 'HI', [[0, 9], [9, 9]]], ['wordSearch', 0, 0, 300, ['CAT']]] as [string, ...unknown[]][]) expect(() => parts[name](...given), name).toThrow(new RegExp(`^${name}: .* must be .*Call it as ${name}\\(`));
    expect(() => parts.along([[0, 0], [9, 9]])).toThrow('along: u must be a number, not left out. Call it as along(pts,u 0..1,{closed:false})');
    expect(() => parts.along([[0, 0], [9, 9]], NaN)).toThrow('not NaN');
  });
});

describe('curves and letters', () => {
  it('goes along a curve at an even speed, from its first point to its last', () => {
    const pts = [[0, 0], [100, 0], [400, 0], [500, 300]];
    expect(parts.along(pts, 0).slice(0, 2)).toEqual([0, 0]); expect(near(parts.along(pts, 1), [500, 300])).toBeLessThan(1e-6);
    const steps = Array.from({ length: 50 }, (_, i) => near(parts.along(pts, i / 50), parts.along(pts, (i + 1) / 50)));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
    const ring = [[0, -10], [10, 0], [0, 10], [-10, 0]]; expect(near(parts.along(ring, 0, { closed: true }), parts.along(ring, 1, { closed: true }))).toBeLessThan(1e-6);
  });
  it('sets every letter, and has a pen stroke for each letter and figure', () => {
    drawn.length = 0; parts.textOn('OPEN', [[0, 0], [900, 0]], 40, '#000');
    expect(drawn.filter((d) => d.startsWith('fillText')).map((d) => d[9])).toEqual(['O', 'P', 'E', 'N']);
    // Letters and figures never fall back to a font's outline, which would be dotted twice over.
    drawn.length = 0; for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') expect(parts.tracing(c, 0, 0, 700, 100)).toBeGreaterThan(1);
    expect(drawn.some((d) => d.startsWith('strokeText') || (d.startsWith('fillText') && !/^fillText\([1-4],/.test(d)))).toBe(false);
    parts.tracing('é', 0, 0, 700, 100); expect(drawn.some((d) => d.startsWith('strokeText(é'))).toBe(true);
    expect(parts.tracing('Aa', 0, 0, 700, 100, { times: 3 })).toBe(3); expect(parts.tracing('a very long line of words', 0, 0, 300, 100)).toBe(1);
  });
});

describe('a row of handwriting', () => {
  const spots = () => drawn.filter((d) => d.startsWith('arc(')).length, numbers = () => drawn.filter((d) => d.startsWith('fillText(')).map((d) => d[9]);
  // The first translate of each copy is where it stands in the row.
  const columns = (text: string, options: object) => { drawn.length = 0; const n = parts.tracing(text, 40, 0, 714, 82, options); return drawn.filter((d) => /^translate\((?!0,|-?\d+,0\))/.test(d)).map((d) => Number(/\(([-\d.]+)/.exec(d)![1])).filter((v, i, a) => i === 0 || v > a[i - 1]! + 30).slice(0, n); };
  it('fills the whole width, however many copies are asked for', () => {
    // Eight small letters were set close together, and a third of the page stayed empty.
    for (const [text, times] of [['r', 8], ['d', 8], ['k', 5], ['Aa', 4]] as const) {
      const at = columns(text, { times, start: false });
      expect(at.length, text).toBe(times);
      const steps = at.slice(1).map((v, i) => v - at[i]!);
      expect(Math.max(...steps) - Math.min(...steps), text).toBeLessThan(.01);
      expect(at.at(-1)! + steps[0]!, text).toBeGreaterThan(40 + 714 * .97);
      expect(at.at(-1)!, text).toBeLessThan(40 + 714);
    }
  });
  it('shows where the pen starts, and the order of the strokes on one letter to copy', () => {
    drawn.length = 0; let copies = parts.tracing('k', 0, 0, 700, 120); expect(numbers()).toEqual(['1', '2', '3']); expect(spots()).toBe(3 + copies - 1);
    drawn.length = 0; copies = parts.tracing('k', 0, 0, 700, 120, { model: false }); expect(numbers()).toEqual([]); expect(spots()).toBe(copies);
    drawn.length = 0; copies = parts.tracing('Aa', 0, 0, 700, 120); expect(numbers()).toEqual([]); expect(spots()).toBe(2 * copies);
    // A row too low for the numbers has the dot only.
    drawn.length = 0; copies = parts.tracing('k', 0, 0, 700, 80); expect(numbers()).toEqual([]); expect(spots()).toBe(copies);
    for (const [text, o] of [['cat', {}], ['k', { start: false }], ['é', {}]] as const) { drawn.length = 0; parts.tracing(text, 0, 0, 700, 120, o); expect(spots(), text).toBe(0); }
  });
  it('has a number for every stroke of a letter with more than one, none on top of a stroke of ink', () => {
    for (const [c, [, strokes, order]] of Object.entries(PEN_LETTERS)) {
      if (!/[A-Za-z0-9]/.test(c)) continue;
      const n = strokes.split('M').length - 1;
      expect(order?.length ?? 2, c).toBe(n > 1 ? 2 * n : 2);
      // On one page, and clear of where any stroke starts.
      for (let i = 0; order && i < order.length; i += 2) for (const s of strokes.split('M').slice(1)) { const [x, y] = s.split(' ').map(Number); expect(Math.hypot(order[i]! - x!, order[i + 1]! - y!), c).toBeGreaterThan(9); }
    }
  });
});

describe('the pieces of a card', () => {
  const inside = (a: number[], b: number[]) => a[0]! >= b[0]! - .01 && a[0]! + a[2]! <= b[0]! + b[2]! + .01;
  it('a title, its rule, its second line and its button never touch, and stay within the width', () => {
    for (const [title, sub, button] of [['Merry Christmas,\nAnna!', 'to you and your family', 'Call me when you are free'], ['Sale', 'x', 'y'], ['A very long title that does not end', 'a second line that is much longer than the title over it and has to break', 'See all of it before the end of the week']] as const) for (const width of [300, 860]) {
      const b = parts.titleBlock(title, 540, 100, width, { sub, button });
      const rows = [b.title, b.rule, b.sub, b.button];
      for (let i = 1; i < rows.length; i++) expect(rows[i][1]).toBeGreaterThanOrEqual(rows[i - 1][1] + rows[i - 1][3]);
      for (const r of rows) expect(inside(r, [540 - width / 2, 0, width, 0]), `${title} ${width} ${r}`).toBe(true);
      expect(b.bottom).toBe(b.button[1] + b.button[3]);
    }
    expect(parts.titleBlock('Only this', 540, 100, 500)).not.toHaveProperty('button');
  });
  it('snow is the same for the same moment, falls, fills its area, and comes round in a loop', () => {
    const at = (t: number, o = {}) => parts.snowfall(t, { count: 50, seed: 3, ...o }) as number[][];
    expect(at(1.2)).toEqual(at(1.2)); expect(at(0)).toHaveLength(50);
    const a = at(1), b = at(1.02); expect(b.filter((f, i) => f[1]! > a[i]![1]!).length).toBeGreaterThan(40);
    for (let i = 1; i < a.length; i++) expect(a[i]![3]).toBeGreaterThanOrEqual(a[i - 1]![3]!);
    const x = at(0, { loop: 4, wind: 30 }), y = at(4, { loop: 4, wind: 30 });
    x.forEach((f, i) => f.forEach((v, k) => { const d = Math.abs(v - y[i]![k]!), across = [frame.width, frame.height][k]; expect(across ? Math.min(d, Math.abs(d - across - 8 * f[2]!)) : d).toBeLessThan(1e-4); }));
  });
  it('a sky says where the ground is, and refuses a time or a colour it does not know', () => {
    for (const k of ['createLinearGradient', 'createRadialGradient']) (cx as Record<string, unknown>)[k] = () => ({ addColorStop: () => undefined });
    const g = parts.backdrop(1, { time: 'night' }); expect(g.ground).toBeGreaterThan(frame.height * .6); expect(g.ground).toBeLessThanOrEqual(frame.height);
    expect(() => parts.backdrop(1, { time: 'noon' })).toThrow('dusk, night, dawn, day'); expect(() => parts.backdrop(1, { colors: ['red', '#000000', '#000000', '#000000'] })).toThrow('like #1a2b3c');
  });
  it('a character gathers itself, jumps, lands flat and comes to rest, without a leap between two frames', () => {
    const o = { jump: [2], look: [[1, 1]], wave: [4] }, at = (t: number) => parts.acting(t, o);
    expect(at(1.95).sy).toBeLessThan(.9); expect(at(1.95).lift).toBe(0); expect(at(2.35).lift).toBeGreaterThan(.95); expect(at(2.77).sy).toBeLessThan(.9); expect(Math.abs(at(3.8).sy - 1)).toBeLessThan(.03); expect(at(1.5).look).toBe(1);
    let was = at(0);
    for (let i = 1; i <= 360; i++) { const now = at(i / 60); for (const k of ['lift', 'sx', 'sy', 'lean', 'headTilt', 'sway', 'shadowScale', 'armSwing', 'look', 'trail', 'wave'] as const) expect(Math.abs(now[k] - was[k]), `${k} at ${i / 60}`).toBeLessThan(.25); expect(now.lift).toBeGreaterThanOrEqual(0); expect(Math.abs(now.sx * now.sy - 1)).toBeLessThan(1e-6); expect(now.sway).toBeGreaterThanOrEqual(-1); expect(now.sway).toBeLessThanOrEqual(1); expect(now.shadowScale).toBeGreaterThanOrEqual(.55); expect(now.shadowScale).toBeLessThanOrEqual(1.05); expect(now.armSwing).toBeGreaterThanOrEqual(-1); expect(now.armSwing).toBeLessThanOrEqual(1); was = now; }
    expect(Array.from({ length: 360 }, (_, i) => at(i / 60).blink).filter((b) => b > .8).length).toBeGreaterThan(2);
  });
});

describe('volume shading, callout, 2.5D camera, and filmFinish', () => {
  it('shade paints directional volume fill, clipped shadow band, rim, and outline deterministically', () => {
    for (const k of ['createLinearGradient', 'createRadialGradient']) (cx as Record<string, unknown>)[k] = () => ({ addColorStop: () => undefined });
    drawn.length = 0;
    const pts: P[] = [[-40, -60], [40, -60], [50, 40], [-50, 40]];
    parts.shade(pts, '#3b82f6', { angle: -2.2, rim: 0.5, edge: '#0f172a', edgeW: 3 });
    const first = [...drawn];
    expect(first.some((c) => c.startsWith('clip('))).toBe(true);
    expect(first.some((c) => c.startsWith('fill('))).toBe(true);
    expect(first.some((c) => c.startsWith('stroke('))).toBe(true);
    drawn.length = 0;
    parts.shade(pts, '#3b82f6', { angle: -2.2, rim: 0.5, edge: '#0f172a', edgeW: 3 });
    expect(drawn).toEqual(first);
  });

  it('callout draws auto-elbow and polyline leaders and returns a label box without overlapping the anchor', () => {
    drawn.length = 0;
    const r0 = parts.callout([[640, 420], [880, 290]], 'Sensor Pod', { sub: 'Depth 420m', in: 0 });
    expect(r0.anchor).toEqual([640, 420]);
    expect(r0.end).toEqual([880, 290]);
    expect(r0.box[2]).toBeGreaterThan(0);
    expect(r0.box[3]).toBeGreaterThan(0);
    expect(r0.box[0]).toBeGreaterThanOrEqual(880);
    const len0 = drawn.length;
    drawn.length = 0;
    const r1 = parts.callout([[640, 420], [740, 320], [880, 290]], 'Sensor Pod', { sub: 'Depth 420m', in: 1 });
    expect(r1.box).toEqual(r0.box);
    expect(drawn.length).toBeGreaterThan(len0);
  });

  it('camera wraps 2D transforms and projects 3D points with orbit, tilt, and depth scale', () => {
    drawn.length = 0;
    const cam = parts.camera(1.5, { zoom: 1.2, panX: 40, panY: -20, orbit: 0.5, tilt: 0.2, focal: 800, drift: 0.02 });
    let ran = false;
    cam.apply(() => { ran = true; });
    expect(ran).toBe(true);
    expect(drawn.some((c) => c.startsWith('save('))).toBe(true);
    expect(drawn.some((c) => c.startsWith('restore('))).toBe(true);
    const [fx, fy, fk] = cam.project(0, 0, -200);
    const [bx, by, bk] = cam.project(0, 0, 200);
    expect([fx, fy, fk, bx, by, bk].every(Number.isFinite)).toBe(true);
    expect(fk).toBeGreaterThan(bk);
    expect(fx).not.toBeCloseTo(bx, 1);
  });

  it('filmFinish draws a vignette and stays safe when OffscreenCanvas is absent', () => {
    const stops: Array<[number, string]> = [];
    for (const k of ['createLinearGradient', 'createRadialGradient']) (cx as Record<string, unknown>)[k] = () => ({ addColorStop: (u: number, c: string) => stops.push([u, c]) });
    drawn.length = 0;
    parts.filmFinish(2.0, { vignette: 0.24, grain: 0.04, tint: '#0a0f1a', seed: 7 });
    expect(stops).toHaveLength(2);
    expect(stops[1]![1]).toContain('rgba(10,15,26,0.24)');
    expect(drawn.some((c) => c.startsWith('fillRect('))).toBe(true);
  });

  it('finds all four new helpers by plain keywords', () => {
    for (const [ask, name] of [['cel shading rim shadow', 'shade'], ['technical diagram leader label', 'callout'], ['2.5d orbit zoom perspective', 'camera'], ['cinematic vignette grain', 'filmFinish'], ['3d lighting', 'studioLight'], ['glsl softbox', 'studioLight'], ['clearcoat raymarch', 'studioLight'], ['wood grain', 'studioLight']] as const) {
      expect(findParts(ask)[0]?.name, ask).toBe(name);
    }
  });
});

describe('studioLight', () => {
  it('stays out of unused worker scripts and generates customizable GLSL ES 3.0 code', () => {
    expect(workerScript('function draw() {}')).not.toContain('studioShade');
    expect(workerScript('function draw() {}')).not.toContain('studioTone');
    expect(workerScript('const l = studioLight(); function draw() {}')).toContain('studioShade');

    const glsl = parts.studioLight({
      key: [-1, 2, 1],
      rim: [1, 0, -1],
      rimColor: [0.6, 0.25, 1],
      keySize: 0.5,
      rimPower: 1.8,
      fill: 0.9,
      sdf: 'map.x',
      soft: true,
    }) as string;
    expect(glsl).toContain('#define STUDIO_SIMPLE 1');
    expect(glsl).toContain('vec2 map(vec3 p);');
    expect(glsl).toContain('return map(p).x;');
    expect(glsl).toContain('const vec3 STUDIO_RIM_COL=vec3(0.6000,0.2500,1.0000);');
    expect(glsl).toContain('studioEnv(');
    expect(glsl).toContain('studioShadow(');
    expect(glsl).toContain('studioAO(');
    expect(glsl).toContain('studioShade(');
    expect(glsl).toContain('studioTone(');

    const noSdf = parts.studioLight({ sdf: false, soft: false }) as string;
    expect(noSdf).not.toContain('STUDIO_SIMPLE');
    expect(noSdf).not.toContain('studioShadow(');
    expect(noSdf).toContain('studioShade(');
    expect(() => parts.studioLight({ sdf: 'bad(name)' })).toThrow(/sdf must be/);
    for (const fn of ['studioWood(', 'studioBrushed(', 'studioPebble(', 'studioBump(']) expect(noSdf).toContain(fn);
    // The edge lamp adds what a surface reflects: a matt floor stays its own colour, and paint does not turn white.
    expect(noSdf).toContain('float shiny=');
    expect(noSdf).not.toContain('mix(f0,STUDIO_RIM_COL');
  });
});
