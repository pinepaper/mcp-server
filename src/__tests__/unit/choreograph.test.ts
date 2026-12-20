/**
 * Beat verbs (D67). Two layers: the compiler's math, against the engine's
 * transform semantics (x/y = centre, scale absolute about the centre,
 * rotation absolute degrees); and the EMITTED code run against a fake studio,
 * which is what catches the serialised compiler reaching for a name outside
 * its own body.
 */
import { describe, it, expect } from 'bun:test';
import { compileChoreography } from '../../tools/choreograph.js';
import { codeGenerator } from '../../types/code-generator.js';
import { ChoreographInputSchema } from '../../types/schemas.js';

const FRAME = { x: 0, y: 0, width: 1920, height: 1080 };
const BALL = { x: 200, y: 760, w: 80, h: 80, sx: 1, sy: 1, rot: 0 };
const bottomOf = (k: { properties: Record<string, number> }, h: number) => k.properties.y + (h * k.properties.scaleY) / 2;

describe('compileChoreography', () => {
  it('a squash keeps the bottom on the ground', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'squash', amount: 0.3 }]);
    for (const k of r.keyframes!) expect(bottomOf(k, BALL.h)).toBeCloseTo(BALL.y + BALL.h / 2, 3);
    expect(Math.min(...r.keyframes!.map((k) => k.properties.scaleY))).toBeCloseTo(0.7, 3);
  });

  it('hop lands at its destination, at rest, after squashing on contact', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 1, verb: 'hop', to: [600, 760] }]);
    const last = r.keyframes!.at(-1)!;
    expect(last.properties).toMatchObject({ x: 600, y: 760, scaleX: 1, scaleY: 1 });
    expect(r.keyframes![0].time).toBe(0);
    expect(r.keyframes![1].time).toBe(1);
    expect(r.keyframes!.some((k) => k.properties.scaleY < 0.8)).toBe(true);   // contact squash
    expect(Math.min(...r.keyframes!.map((k) => k.properties.y))).toBeLessThan(760 - 80);  // it left the ground
  });

  it('actor sits still at rest from t=0 before a beat starting at at > 0', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 1.5, verb: 'hop', to: [400, 760] }]);
    expect(r.keyframes![0].time).toBe(0);
    expect(r.keyframes![0].properties.opacity).toBe(1);
    expect(r.keyframes![0].properties.x).toBe(BALL.x);
    expect(r.keyframes![0].properties.y).toBe(BALL.y);
    expect(r.keyframes![1].time).toBe(1.5);
  });

  it('roll turns by distance over radius, clockwise to the right', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'roll', to: [200 + Math.PI * 40, 760] }]);
    expect(r.keyframes!.at(-1)!.properties.rotation).toBeCloseTo(180, 1);
    const left = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'roll', to: [100, 760] }]);
    expect(left.keyframes!.at(-1)!.properties.rotation).toBeLessThan(0);
  });

  it("keeps the actor's own scale and rotation as the rest pose", () => {
    const r = compileChoreography({ ...BALL, sx: 2, sy: 2, rot: 30 }, FRAME, [{ at: 0, verb: 'bounce', times: 2 }]);
    const last = r.keyframes!.at(-1)!.properties;
    expect(last.scaleX).toBe(2);
    expect(last.rotation).toBe(30);
  });

  it('peek ends off screen and says so', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'peek', edge: 'right', amount: 0.5 }]);
    expect(r.final!.onScreen).toBe(false);
    expect(Math.max(...r.keyframes!.map((k) => k.properties.x))).toBeGreaterThan(1920);
  });

  it('drop after fly falls from where the actor is, never up and off screen first', () => {
    const r = compileChoreography({ ...BALL, x: 300, y: 820, w: 100, h: 100 }, FRAME,
      [{ at: 3.5, verb: 'fly', to: [1600, 300] }, { at: 4.8, verb: 'drop', to: [1600, 820] }]);
    const atDrop = r.keyframes!.filter((k) => k.time >= 4.7);
    const ys = atDrop.map((k) => k.properties.y);
    // From the fly's end (300) the centre only goes DOWN until the landing squash.
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(300 - 1);
    expect(r.keyframes!.at(-1)!.properties.y).toBe(820);
  });

  it('a drop from the ground still comes in from above the frame', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'drop' }]);
    expect(r.keyframes![0].properties.y).toBeLessThan(0);
  });

  it('refuses overlapping beats and unknown verbs by name', () => {
    expect(compileChoreography(BALL, FRAME, [{ at: 0, verb: 'hop' }, { at: 0.2, verb: 'pop' }]).error).toContain('starts before the previous beat ends');
    expect(compileChoreography(BALL, FRAME, [{ at: 0, verb: 'moonwalk' }]).error).toContain('unknown verb');
  });

  it('every key carries the full property set (no merge gaps)', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'pop' }, { at: 0.6, verb: 'fly', to: [1500, 300] }, { at: 2, verb: 'drop', to: [1500, 800] }]);
    for (const k of r.keyframes!) expect(Object.keys(k.properties).sort()).toEqual(['opacity', 'rotation', 'scaleX', 'scaleY', 'x', 'y']);
  });
});

describe('pinepaper_choreograph emitted code', () => {
  function fakeApp(prev: Array<Record<string, any>> = []) {
    const item: Record<string, any> = { position: { x: 200, y: 760 }, bounds: { width: 80, height: 80 }, scaling: { x: 1, y: 1 }, rotation: 0, data: { keyframes: prev.slice() } };
    return {
      item,
      getItemById: (id: string) => (id === 'item_1' ? item : null),
      getCanvasSize: () => ({ width: 1920, height: 1080 }),
      addAnimation: (_id: string, keys: Array<Record<string, any>>) => { item.data.keyframes = item.data.keyframes.concat(keys); },
    };
  }
  const run = (input: unknown, app: Record<string, any>) => {
    const code = codeGenerator.generateChoreograph(ChoreographInputSchema.parse(input));
    return new Function('app', `return ${code.replace(/^(\s*\/\/.*\n)+/, '')}`)(app) as Record<string, any>;
  };

  it('runs the serialised compiler in the studio and writes the track', () => {
    const app = fakeApp();
    const r = run({ itemId: 'item_1', beats: [{ at: 0, verb: 'pop' }, { at: 0.6, verb: 'bounce', times: 3, to: [700, 760] }, { at: 2.4, verb: 'roll', to: [1200, 760] }] }, app);
    expect(r).toMatchObject({ success: true, itemId: 'item_1', beats: 3 });
    expect(r.keyframes).toBe(app.item.data.keyframes.length);
    expect(r.final).toMatchObject({ x: 1200, y: 760, onScreen: true });
  });

  it('warns when the actor already animates a property the beats leave out', () => {
    const r = run({ itemId: 'item_1', beats: [{ at: 0, verb: 'squash' }] }, fakeApp([{ time: 0, properties: { fillColor: '#f00' } }]));
    expect(r.warnings.join(' ')).toContain('fillColor');
  });

  it('refuses a missing actor and an invalid beat', () => {
    expect(run({ itemId: 'item_9', beats: [{ at: 0, verb: 'pop' }] }, fakeApp()).success).toBe(false);
    expect(() => ChoreographInputSchema.parse({ itemId: 'item_1', beats: [{ at: 0, verb: 'roll' }] })).toThrow(/roll needs to/);
  });

  it('sound: true places a sound on every pop, launch and landing, quieter as bounces decay', () => {
    const app = fakeApp() as Record<string, any>;
    const placed: Array<{ spec: Record<string, any>; at: number }> = [];
    app.sfxSpec = (n: string) => (['pop', 'whoosh'].includes(n) ? { gain: 0.8, duration: 0.3, sfx: n } : null);
    app.percussionSpec = (n: string) => (['tom', 'hat', 'kick'].includes(n) ? { gain: 0.9, duration: 0.35, drum: n } : null);
    app.createSound = (spec: Record<string, any>, o: { startTime: number }) => { placed.push({ spec, at: o.startTime }); return { data: { id: 'snd_' + placed.length } }; };
    const r = run({ itemId: 'item_1', sound: true, beats: [{ at: 0, verb: 'pop' }, { at: 0.6, verb: 'bounce', times: 3, to: [700, 760] }] }, app);
    // The bounce's push-off is a whoosh, as a hop's is; then one tom per landing.
    expect(r.sounds.map((x: any) => x.sound)).toEqual(['pop', 'whoosh', 'tom', 'tom', 'tom']);
    // MP4 priming swallows the first ~50 ms: the 0 s pop is placed at 0.06 s.
    expect(r.sounds[0]).toMatchObject({ t: 0.06, movedFrom: 0 });
    expect(placed[0].at).toBe(0.06);
    const toms = placed.filter((p) => p.spec.drum === 'tom').map((p) => p.spec.gain);
    expect(toms[0]).toBeGreaterThan(toms[1]);
    expect(toms[1]).toBeGreaterThan(toms[2]);
  });

  it('an unknown sound name is reported, a false one is silent, and the motion stands', () => {
    const app = fakeApp() as Record<string, any>;
    app.sfxSpec = () => null; app.percussionSpec = () => null; app.createSound = () => ({ data: { id: 's' } });
    const r = run({ itemId: 'item_1', sound: { contact: 'boing', pop: false }, beats: [{ at: 0, verb: 'pop' }, { at: 0.6, verb: 'squash' }] }, app);
    expect(r.success).toBe(true);
    expect(r.warnings.join(' ')).toContain('boing');
    expect(r.sounds).toEqual([]);
  });
});

describe('intensity is shake\'s alone, and said elsewhere', () => {
  const BALL = { x: 500, y: 800, w: 100, h: 100, sx: 1, sy: 1, rot: 0 };
  const FRAME = { x: 0, y: 0, width: 1920, height: 1080 };
  it('a non-shake beat with intensity is warned, naming the verb\'s own size', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'hop', intensity: 3 }, { at: 1, verb: 'pop', intensity: 2 }]);
    expect(r.warnings!.some((w) => /beat 0 \(hop\): intensity .* height/.test(w))).toBe(true);
    expect(r.warnings!.some((w) => /beat 1 \(pop\): intensity/.test(w) && !/size this beat/.test(w))).toBe(true);
  });
  it('shake reads it quietly', () => {
    const r = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'shake', intensity: 30 }]);
    expect(r.warnings).toEqual([]);
    expect(Math.max(...r.keyframes!.map((k) => Math.abs(k.properties.x - 500)))).toBeGreaterThan(20);
  });
});

describe('the figure, not its centre, is checked against the frame (including when no size is given)', () => {
  const frame = { x: 0, y: 0, width: 1920, height: 1080 };
  // A character 480 tall standing on y = 900: centre 660, reaching 240 above and below.
  const actor = { x: 400, y: 660, w: 200, h: 480, sx: 1, sy: 1, rot: 0, feetBelow: 240, headAbove: 240, leftOf: 100, rightOf: 100 } as never;
  it('fly to a ground height: the landing is not onScreen and the warning gives the y that stands it there', async () => {
    const { compileChoreography } = await import('../../tools/choreograph.js');
    const r = compileChoreography(actor, frame, [{ at: 0.2, verb: 'fly', to: [1560, 900], arc: 400, duration: 1.6 }]);
    expect(r.final).toMatchObject({ onScreen: false, centreOnScreen: true });
    const w = r.warnings!.join(' ');
    expect(w).toContain("is where the actor's CENTRE ends");
    expect(w).toContain('60 px of it below the frame');
    expect(w).toContain('pass to.y = 660');
  });
  it('fly to the centre height lands on screen with no such warning', async () => {
    const { compileChoreography } = await import('../../tools/choreograph.js');
    const r = compileChoreography(actor, frame, [{ at: 0.2, verb: 'fly', to: [1560, 660], arc: 400, duration: 1.6 }]);
    expect(r.final).toMatchObject({ onScreen: true, centreOnScreen: true });
    expect(r.warnings!.join(' ')).not.toContain('CENTRE');
  });
  it('a default arc that takes the actor out of the top of the frame is said, naming the setting', async () => {
    const { compileChoreography } = await import('../../tools/choreograph.js');
    const r = compileChoreography(actor, frame, [{ at: 0.2, verb: 'fly', to: [1560, 660], duration: 1.6 }]);
    expect(r.defaultsUsed!.some((d) => d.setting === 'arc')).toBe(true);
    const w = r.warnings!.find((x) => x.includes('with the default'))!;
    expect(w).toContain('past the top of the frame');
    expect(w).toContain('Pass arc');
  });
  it('an explicit arc that leaves the frame is the caller\'s choice and is not called a default', async () => {
    const { compileChoreography } = await import('../../tools/choreograph.js');
    const r = compileChoreography(actor, frame, [{ at: 0.2, verb: 'fly', to: [1560, 660], arc: 2000, duration: 1.6 }]);
    expect(r.warnings!.join(' ')).not.toContain('with the default');
  });
});

describe('choreograph gap-glide, cross-call flush handoff, overlap guard & timing disclosures', () => {
  const BALL = { x: 200, y: 760, w: 80, h: 80, sx: 1, sy: 1, rot: 0 };
  const FRAME = { x: 0, y: 0, width: 1920, height: 1080 };
  function fakeApp(prev: Array<Record<string, any>> = []) {
    const item: Record<string, any> = { position: { x: 200, y: 760 }, bounds: { width: 80, height: 80 }, scaling: { x: 1, y: 1 }, rotation: 0, data: { keyframes: prev.slice() } };
    return {
      item,
      getItemById: (id: string) => (id === 'item_1' ? item : null),
      getCanvasSize: () => ({ width: 1920, height: 1080 }),
      addAnimation: (_id: string, keys: Array<Record<string, any>>, opts?: { mode?: string }) => {
        if (opts?.mode === 'merge') {
          const byT = new Map<number, Record<string, any>>();
          for (const k of item.data.keyframes) byT.set(k.time, k);
          for (const k of keys) byT.set(k.time, k);
          item.data.keyframes = [...byT.values()].sort((a, b) => a.time - b.time);
        } else {
          item.data.keyframes = item.data.keyframes.concat(keys);
        }
      },
    };
  }
  const run = (input: unknown, app: Record<string, any>) => {
    const code = codeGenerator.generateChoreograph(ChoreographInputSchema.parse(input));
    return new Function('app', `return ${code.replace(/^(\s*\/\/.*\n)+/, '')}`)(app) as Record<string, any>;
  };

  it('uses hold easing on same-call enter/drop after an inter-beat gap so it does not glide across the gap', () => {
    const r = compileChoreography(BALL, FRAME, [
      { at: 0, verb: 'hop', duration: 0.7, to: [960, 760] },
      { at: 2.7, verb: 'enter', from: 'left', duration: 0.8, to: [960, 760] },
    ]);
    const enterStart = r.keyframes!.find((k) => Math.abs(k.time - 2.7) < 1e-3)!;
    expect(enterStart.easing).toBe('hold');
  });

  it('offsets cross-call flush handoff to +0.001s with hold easing so roll ending key is never overwritten', () => {
    const app = fakeApp();
    const r1 = run({ itemId: 'item_1', beats: [{ at: 0, verb: 'roll', duration: 4, to: [960, 760] }] }, app);
    expect(r1.success).toBe(true);
    const r2 = run({ itemId: 'item_1', beats: [{ at: 4, verb: 'enter', from: 'left', duration: 0.8, to: [500, 760] }] }, app);
    expect(r2.success).toBe(true);
    const at4 = app.item.data.keyframes.find((k: { time: number }) => k.time === 4);
    const at4001 = app.item.data.keyframes.find((k: { time: number }) => k.time === 4.001);
    expect(at4.properties.x).toBe(960);
    expect(at4001.easing).toBe('hold');
    expect(at4001.properties.x).toBeLessThan(0);
  });

  it('merges cross-call overlapping beats by default with a warning (1.7.7 behavior)', () => {
    const app = fakeApp();
    expect(run({ itemId: 'item_1', beats: [{ at: 0, verb: 'hop', duration: 1, to: [600, 760] }] }, app).success).toBe(true);
    const overlap = run({ itemId: 'item_1', beats: [{ at: 0.5, verb: 'squash' }] }, app);
    expect(overlap.success).toBe(true);
    expect(Array.isArray(overlap.warnings) && overlap.warnings.some((w: string) => w.includes('overlapping the existing track') && w.includes('onOverlap: "refuse"'))).toBe(true);
  });

  it('refuses cross-call overlapping beats when onOverlap is "refuse"', () => {
    const app = fakeApp();
    expect(run({ itemId: 'item_1', beats: [{ at: 0, verb: 'hop', duration: 1, to: [600, 760] }] }, app).success).toBe(true);
    const countBefore = app.item.data.keyframes.length;
    const overlap = run({ itemId: 'item_1', beats: [{ at: 0.5, verb: 'squash' }], onOverlap: 'refuse' }, app);
    expect(overlap.success).toBe(false);
    expect(overlap.error).toContain('overlapping the existing track');
    expect(app.item.data.keyframes.length).toBe(countBefore);
  });

  it('discloses bounce +0.22s settle and peek 2*duration+hold span when duration is given', () => {
    const b = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'bounce', duration: 1 }]);
    expect(b.warnings!.some((w) => w.includes('settles 0.22 s after duration 1 s'))).toBe(true);
    const p = compileChoreography(BALL, FRAME, [{ at: 0, verb: 'peek', duration: 2, hold: 1 }]);
    expect(p.warnings!.some((w) => w.includes('occupying 5 s total'))).toBe(true);
  });
});
