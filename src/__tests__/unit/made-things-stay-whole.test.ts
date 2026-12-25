/** A figure that acts, a card, a poster and a world keep every part they are made of. The page code runs here against small stand-ins for the studio. */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { FIGURE_ACTS } from '../../character/figure-acts.js';
import { generateUiKit } from '../../tools/craft-tools.js';
import * as designSystems from '../../design/design-systems.js';
import { resolveCharacter } from '../../character/resolve.js';
import { World3DInputSchema, SetCanvasSizeInputSchema } from '../../types/schemas.js';

type Any = Record<string, any>;
const run = async (code: string, app: unknown, more: Any = {}): Promise<Any> =>
  new Function('app', ...Object.keys(more), 'return ' + code.replace(/^(\s*\/\/[^\n]*\n)+/, '').replace(/;\s*$/, ''))(app, ...Object.values(more));

/** A made figure on a rig, as far as the actions read it: bones that hang on each other, items that hang on bones, tracks that are kept. */
const RIGS: Record<string, Array<[string, string | null, number, number, string?]>> = {
  person: [['hip', null, 0, 0], ['spine', 'hip', 36, -90], ['chest', 'spine', 21, 0, 'torso'], ['neck', 'chest', 6, 0], ['head', 'neck', 111, 0, 'head'],
    ['clavicle_L', 'chest', 66, 90], ['clavicle_R', 'chest', 67, -90], ['upperArm_L', 'clavicle_L', 62, 73, 'arm_right'], ['lowerArm_L', 'upperArm_L', 51, 6],
    ['upperArm_R', 'clavicle_R', 62, -73, 'arm_left'], ['lowerArm_R', 'upperArm_R', 51, -6], ['pelvis_L', 'hip', 59, 45], ['pelvis_R', 'hip', 59, 135],
    ['upperLeg_L', 'pelvis_L', 84, 51, 'leg_right'], ['upperLeg_R', 'pelvis_R', 84, -51, 'leg_left']],
  cat: [['hip', null, 60, 0], ['spine', 'hip', 60, 0], ['chest', 'spine', 50, 0, 'torso'], ['head', 'chest', 40, -17, 'head'], ['frontUpper_L', 'chest', 40, 101], ['frontUpper_R', 'chest', 40, 79], ['tail', 'hip', 50, 163, 'tail']],
  bird: [['body', null, 50, 0, 'torso'], ['head', 'body', 18, 17, 'head'], ['wing_upper_L', 'body', 40, 17, 'wing_left'], ['wing_upper_R', 'body', 40, -17, 'wing_right']],
  blob: [['upperArm', null, 80, 45, 'arm_left'], ['lowerArm', 'upperArm', 70, 0]],
};
const LOOSE: Record<string, string[]> = { cat: ['leg_front_left', 'leg_front_right', 'leg_back_left', 'leg_back_right'], bird: ['leg_left', 'leg_right'], blob: ['torso', 'arm_right'], person: [] };
const rad = (d: number) => (d * Math.PI) / 180;

function figure(base: string, opts: { keyframes?: Any[]; library?: boolean } = {}) {
  const sk: Any = { id: 'sk1', bones: new Map(), poseLayers: [], rootPosition: { x: 480, y: 260 }, rootItem: { id: 'torso' }, rootBoneId: 'b1' };
  const items: Any = {};
  const item = (role: string, x = 480, y = 300) => (items[role] ??= { data: { id: role, characterRoot: 'torso' }, name: '', bounds: { center: { x, y }, top: y - 40, width: 40, height: 80 } });
  item('torso'); item('head', base === 'cat' || base === 'bird' ? 390 : 480, 200);
  LOOSE[base]!.forEach((r, i) => item(r, 420 + 40 * i, 400));
  const find = (n: string) => [...sk.bones.values()].find((b: Any) => b.name === n || b.id === n);
  const rs: Any = {
    skeletons: new Map([['sk1', sk]]), poses: new Map(), solved: 0,
    solveFK() {
      const go = (b: Any, at: Any, world: number) => { b.position = at; const w = world + b.angle; b.endPosition = { x: at.x + Math.cos(w) * b.length, y: at.y + Math.sin(w) * b.length }; b._worldTransform = { angle: w }; b.childBoneIds.forEach((c: string) => go(sk.bones.get(c), b.endPosition, w)); };
      go(sk.bones.get('b1'), { ...sk.rootPosition }, 0);
    },
    addBone(_: string, c: Any) { const b: Any = { id: `b${sk.bones.size + 1}`, name: c.name, parentBoneId: c.parentBoneId, childBoneIds: [], length: c.length, angle: c.angle, restAngle: c.angle, attachedItemIds: [] }; sk.bones.set(b.id, b); if (c.parentBoneId) sk.bones.get(c.parentBoneId).childBoneIds.push(b.id); return b.id; },
    attachItem(_: string, bone: string, id: string) { sk.bones.get(bone).attachedItemIds.push(id); return true; },
    playPoseSequence(_: string, seq: Any[], o: Any) { sk.activePoseSeq = { seq, ...o }; return true; },
    stopPoseSequence() { delete sk.activePoseSeq; return true; },
    removePoseLayer(_: string, id: string) { sk.poseLayers = sk.poseLayers.filter((l: Any) => l.id !== id); return true; },
    moveRoot(_: string, seq: Any[], o: Any) { sk.rootTrack = { seq, ...o }; return true; },
    stopRootTrack() { delete sk.rootTrack; return true; },
    applyBoneAngles(_: string, a: Any) { Object.entries(a).forEach(([n, v]) => { const b = find(n); if (b) b.angle = v; }); },
  };
  RIGS[base]!.forEach(([name, parent, length, deg, role]) => { const id = rs.addBone('', { name, parentBoneId: parent && find(parent).id, length, angle: rad(deg) }); if (role) { item(role); rs.attachItem('', id, role); } });
  if (base === 'person' && opts.library !== false) {
    for (const n of ['walk_00', 'walk_01', 'walk_02', 'walk_03', 'walk_04', 'walk_05', 'walk_06', 'walk_07', 'run_contact_L', 'run_flight', 'run_contact_R']) {
      rs.poses.set(n, { name: n, skeletonId: 'sk1', boneAngles: Object.fromEntries([...sk.bones.values()].map((b: Any) => [b.id, b.angle + (/Leg/.test(b.name) ? 0.3 : 0)])) });
    }
  }
  items.torso.data.characterRig = { authoredHeight: 400, parts: Object.fromEntries(Object.keys(items).map((r) => [r, r])) };
  items.torso.data.keyframes = opts.keyframes;
  rs.solveFK();
  const app: Any = { riggingSystem: rs, canvasSize: { width: 960, height: 540 }, getItemById: (id: string) => items[id] ?? null, getAllItems: () => Object.values(items), removeOnFrameCallback: (id: string) => { app.stopped = id; } };
  /** Degrees away from rest of a bone in a pose of the running sequence, or undefined where the pose leaves it alone. */
  const away = (name: string, i = 0) => { const a = sk.activePoseSeq?.seq[i]?.angles[find(name).id]; return a === undefined ? undefined : Math.round(((a - find(name).restAngle) * 180) / Math.PI); };
  const act = (action: string, more: Any = {}) => run(codeGenerator.generateCharacterAction({ characterId: 'torso', action, ...more } as never), app);
  return { app, sk, items, away, act, bone: find };
}

describe('a made figure that is told to act stays whole', () => {
  it('a waving person raises one arm and swings it; the trunk stays at its rest', async () => {
    const f = figure('person');
    const r = await f.act('wave');
    expect(r).toMatchObject({ success: true, skeleton: true, applied: ['it raises an arm and waves it, over and over'] });
    expect([f.away('upperArm_R', 0), f.away('upperArm_R', 1)]).toEqual([125, 165]);
    expect(f.sk.activePoseSeq.loop).toBe(true);
    expect(Object.keys(f.sk.activePoseSeq.seq[0].angles)).toEqual([f.bone('upperArm_R').id]);
    for (const b of f.sk.bones.values()) expect(b.angle).toBe(b.restAngle);
  });

  for (const base of Object.keys(RIGS)) {
    it(`a ${base}: every action turns bones it has, by little where the trunk hangs on them, or is refused by name`, async () => {
      for (const act of FIGURE_ACTS) {
        const f = figure(base);
        const r = await f.act(act);
        if (base === 'blob' && (act === 'walk' || act === 'run')) {
          expect(r.error).toContain(`cannot ${act}. It can wave, nod, idle, dance, jump`);
          expect(f.sk.activePoseSeq).toBeUndefined();
          continue;
        }
        expect(r.success).toBe(true);
        for (const k of f.sk.activePoseSeq.seq) {
          for (const id of Object.keys(k.angles)) expect(f.sk.bones.has(id)).toBe(true);
        }
        for (const trunk of ['hip', 'spine', 'chest', 'body']) {
          if (!f.bone(trunk)) continue;
          f.sk.activePoseSeq.seq.forEach((_: Any, i: number) => expect(Math.abs(f.away(trunk, i) ?? 0)).toBeLessThanOrEqual(6));
        }
      }
    });
  }

  it('a cat steps with legs of its own, from their tops, and the way its head points', async () => {
    const f = figure('cat');
    expect((await f.act('walk', { speed: 118 })).applied[0]).toContain('walks to the left at 118 px a second');
    const leg = f.bone('leg_front_left');
    expect(leg.attachedItemIds).toEqual(['leg_front_left']);
    f.app.riggingSystem.solveFK();
    expect(leg.position.x).toBeCloseTo(f.items.leg_front_left.bounds.center.x, 6);
    expect(leg.position.y).toBeCloseTo(f.items.leg_front_left.bounds.top, 6);
    expect([f.away('leg_front_left', 0), f.away('leg_front_right', 0), f.away('leg_front_left', 1)]).toEqual([20, -20, -20]);
    const bones = f.sk.bones.size;
    await f.act('wave');
    expect(f.sk.bones.size).toBe(bones);
  });

  it('one action at a time: the one before ends, and the figure stands where it was put', async () => {
    const f = figure('person');
    await f.act('jump');
    expect(f.sk.rootTrack.seq.map((k: Any) => k.y)).toEqual([260, 192, 260, 260]);
    f.sk.rootPosition.y = 200; f.bone('upperArm_L').angle = 1;
    expect((await f.act('wave')).note).toContain('jump it was doing has ended');
    expect(f.sk.rootTrack).toBeUndefined();
    expect(f.sk.rootPosition).toEqual({ x: 480, y: 260 });
    expect(f.bone('upperArm_L').angle).toBe(f.bone('upperArm_L').restAngle);
    f.sk.poseLayers.push({ id: 'walk_sk1' });
    await f.act('dance');
    expect(f.sk.poseLayers).toEqual([]);
    expect(f.app.stopped).toBe('walk_move_sk1');
  });

  it('a walk is on the spot until it is given a speed or a direction, and follows a path it has', async () => {
    const f = figure('person');
    const r = await f.act('walk');
    expect(r.applied[0]).toMatch(/on the spot\. To cross the page pass speed.*move_root.*x: 480, y: 260/);
    expect(f.sk.rootTrack).toBeUndefined();
    await f.act('walk', { direction: -1, speed: 60 });
    expect(f.sk.rootTrack.seq[0]).toEqual({ t: 0, x: 480, y: 260 });
    expect(f.sk.rootTrack.seq[1].x).toBe(480 - 60 * 600);
    const onPath = figure('person', { keyframes: [{ time: 0, properties: { x: 100 } }] });
    expect((await onPath.act('walk')).applied[0]).toContain('along the path it already has');
    expect(onPath.sk.rootTrack).toBeUndefined();
    expect((await onPath.act('jump')).error).toContain('path of its own');
  });

  it('for a time that is asked for, and then it stands', async () => {
    const f = figure('person');
    expect((await f.act('wave', { duration: 2 })).applied[0]).toContain('for 2.1 s');
    expect(f.sk.activePoseSeq.loop).toBe(false);
    expect(f.away('upperArm_R', f.sk.activePoseSeq.seq.length - 1)).toBe(0);
  });

  it('an action there is not, or poses that are not loaded, change nothing', async () => {
    const f = figure('person', { library: false });
    expect((await f.act('moonwalk')).error).toContain('wave, nod, idle, dance, jump, walk, run');
    expect((await f.act('walk')).error).toContain('load_pose_library');
    expect(f.sk.activePoseSeq).toBeUndefined();
  });

  it('answers to the name and the characterId it was made with, and to its parts', async () => {
    const f = figure('person');
    f.app.createCharacter = async () => ({ ok: true, id: 'torso', rigId: 'sk1', parts: {}, name: 'Bolt' });
    const made = await run(codeGenerator.generateCreateCharacter({ base: 'person', name: 'Mira', characterId: 'hero' } as never), f.app);
    for (const characterId of [made.characterId, 'Mira', 'head']) expect((await f.act('wave', { characterId })).success).toBe(true);
    await run(codeGenerator.generateOriginalCharacter({ action: 'create', base: 'person', variant: { name: 'Bolt' } } as never), f.app);
    expect((await f.act('wave', { characterId: 'Bolt' })).success).toBe(true);
  });
});

describe('a card or a switch that is put somewhere shares the page', () => {
  const code = generateUiKit({ action: 'toggle', text: 'Dark mode' } as never)!, from = code.lastIndexOf('  (function() {\n    var c = app.getCanvasSize');
  const drawn = (name: string, o: Any) => {
    let got: Any = {};
    const UIKit = Object.fromEntries(['notifications', 'adCard', 'calendarCard', 'promptBox', 'toggle'].map((n) => [n, (given: Any) => { got = given; }]));
    const paper = { Color: function () { return { alpha: 1, red: 1, green: 1, blue: 1 }; } };
    new Function('app', 'UIKit', 'paper', code.slice(from, code.indexOf('})();', from) + 5))({ getCanvasSize: () => ({ width: 1080, height: 1080 }), exportPageColor: () => [1, 1, 1] }, UIKit, paper);
    (UIKit[name] as (o: Any) => void)(o);
    return got;
  };
  for (const name of ['notifications', 'adCard', 'calendarCard', 'promptBox', 'toggle']) {
    it(`${name}: grows alone on its page, and is the kit's size with a place or a size of its own`, () => {
      const plain = { items: [{ title: 'Left' }], label: 'Dark mode' };
      expect(drawn(name, plain).scale).toBeGreaterThan(1.5);
      for (const given of [{ x: 290, y: 80 }, { x: 290 }, { y: 80 }, { width: 300 }, { height: 90 }, { size: 40 }]) {
        expect(drawn(name, { ...plain, ...given })).toEqual({ ...plain, ...given });
      }
    });
  }
});

describe('a poster prints the words that were given, whatever they are', () => {
  const lines: Array<{ title: string; subtitle?: string; body?: string }> = [
    { title: 'Q1' }, { title: 'q1' }, { title: 'Sale' }, { title: 'A' }, { title: 'Q2 outlook' }, { title: 'BOOM!' }, { title: 'Q1', subtitle: 'Q2 outlook' },
    { title: 'Q1', subtitle: 'Q2', body: 'Q3' }, { title: 'Sale', subtitle: 'Sale ends Sunday', body: 'A big sale on all shoes' }, { title: 'Straße', subtitle: 'straße', body: 'STRASSE' },
  ];
  const styles = designSystems.ALL_STYLES.filter((s) => designSystems.compose(s, { title: 'x' }));

  it('in every style that composes: all of them, in full, and no other', () => {
    expect(styles.length).toBe(designSystems.COMPOSABLE_STYLE_COUNT);
    for (const style of styles) {
      for (const given of lines) {
        const texts = designSystems.compose(style, given)!.elements.filter((e) => e.content !== undefined);
        // Printed inks out of register: this style sets its second line twice, one ink over the other.
        const printed = texts.filter((e) => e.id !== 'riso_subtitle_shadow').map((e) => [e.role, e.content!.replace(/^\/\/ /, '').toUpperCase()]);
        expect([style, Object.fromEntries(printed), printed.length]).toEqual([style, Object.fromEntries(Object.entries(given).map(([role, text]) => [role, text.toUpperCase()])), Object.keys(given).length]);
      }
    }
  });

  it('a line of nothing but spaces is not drawn as a bar', () => {
    for (const style of styles) expect(designSystems.compose(style, { title: 'Sale', subtitle: '  ' })!.elements.filter((e) => e.content !== undefined).map((e) => e.role)).toEqual(['title']);
  });
});

describe('a sprite sheet shows the whole figure', () => {
  it('with the parts that hang on no bone, directly or by another part, and nothing else on the page', async () => {
    const item = (id: string, partOf?: string) => ({ id, visible: true, data: partOf ? { associations: { part_of: [{ target: partOf }] } } : {}, isAbove: () => false, clone: () => id });
    const items: Any = { trunk: item('trunk'), leg: item('leg', 'trunk'), sock: item('sock', 'leg'), head: item('head', 'trunk'), sun: item('sun'), ray: item('ray', 'sun') };
    const sk = { bones: new Map([['b', { angle: 0, attachedItemIds: ['head'] }]]), rootPosition: { x: 0, y: 0 }, rootItem: { id: 'trunk' } };
    const drawn: string[][] = [];
    const sys: Any = Object.create({ _collectFrameSpecs: () => [{ name: 'f', type: 'baked', time: 0 }], _applyFrameState() {}, _computeCharacterBounds() {}, _captureFrame() {} });
    const app = { spriteSystem: sys, sceneAt() {}, getItemById: (id: string) => items[id], itemRegistry: { getAll: () => Object.values(items).map((it) => ({ item: it })) }, riggingSystem: { skeletons: new Map([['sk', sk]]), poses: new Map() }, generateSpriteSheet: async () => ({ id: 's' }) };
    class Group { constructor(o: Any) { drawn.push(o.children); } rasterize() { return { canvas: {}, bounds: { x: 0, y: 0, width: 1, height: 1 } }; } }
    await run(codeGenerator.generateSpriteSheet({ action: 'generate', skeletonId: 'sk', bakedAnimation: { duration: 1, fps: 1 } } as never), app, { paper: { Group } });
    expect(drawn.map((d) => [...d].sort())).toEqual([['head', 'leg', 'sock', 'trunk']]);
  });
});

describe('a stick figure can be seen before what stands behind it', () => {
  class Color { red: number; green: number; blue: number; alpha = 1; constructor(c: number[] | string) { [this.red, this.green, this.blue] = (typeof c === 'string' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) : c) as [number, number, number]; } }
  class Point { constructor(public x: number, public y: number) {} }
  const paper = { Color, Point, Rectangle: class { constructor(public x: number, public y: number) {} } };
  const NIGHT = [0.05, 0.06, 0.12], DAY = [1, 1, 1], GREY = [0.5, 0.5, 0.5];
  /** A backdrop from x 0 to `width` on a white page. */
  const sheet = (more: Any, width = 960): Any => ({ visible: true, opacity: 1, bounds: { width, height: 540 }, contains: (p: Point) => p.x <= width, isAbove: () => true, ...more });
  const gradient = (stops: number[][], to = { x: 0, y: 540 }, radial = false, origin = { x: 0, y: 0 }) =>
    sheet({ fillColor: { alpha: 1, gradient: { radial, stops: stops.map((c, i) => ({ color: new Color(c), offset: i / (stops.length - 1) })) }, origin, destination: to } });
  const draw = async (args: Any, ...items: Any[]) => {
    let asked: Any = {};
    const app = { canvasSize: { width: 960, height: 540 }, exportPageColor: () => DAY, stickFigure: async (o: Any) => { asked = o; return { ok: true, items: {}, warnings: [] }; }, getItemById: () => null, itemRegistry: { getAll: () => items.map((item) => ({ item })) } };
    const r = await run(codeGenerator.generateStick({ action: 'figure', id: 'h', ...args } as never), app, { paper });
    return { ink: asked.ink as string | undefined, skin: asked.skin as string | undefined, warnings: r.warnings as string[] };
  };
  const at = (x: number) => ({ at: { x, y: 480 }, scale: 1.6 });

  it('a dark gradient asks for light lines, a light one for its own', async () => {
    expect((await draw(at(480), gradient([NIGHT, [0.12, 0.1, 0.3]]))).ink).toBe('#f1f5f9');
    expect((await draw(at(480), gradient([DAY, [0.9, 0.95, 1]]))).ink).toBeUndefined();
  });

  it('it is the colour where the figure stands that counts', async () => {
    const across = gradient([DAY, NIGHT], { x: 960, y: 0 });
    expect((await draw(at(160), across)).ink).toBeUndefined();
    expect((await draw(at(900), across)).ink).toBe('#f1f5f9');
    const glow = gradient([DAY, NIGHT], { x: 960, y: 270 }, true, { x: 480, y: 270 });
    expect((await draw(at(480), glow)).ink).toBeUndefined();
    expect((await draw(at(40), glow)).ink).toBe('#f1f5f9');
    // Light above and dark at the feet: light lines show all the way down.
    expect((await draw(at(480), gradient([GREY, GREY, NIGHT]))).ink).toBe('#f1f5f9');
  });

  it('a photo and the wall of a grouped room count too', async () => {
    const photo = (c: number[]) => sheet({ className: 'Raster', getAverageColor: () => new Color(c) });
    expect((await draw(at(480), photo(NIGHT))).ink).toBe('#f1f5f9');
    expect((await draw(at(480), photo(DAY))).ink).toBeUndefined();
    expect((await draw(at(480), sheet({ className: 'Raster', getAverageColor: () => { throw new Error('tainted'); } }))).ink).toBeUndefined();
    expect((await draw(at(480), sheet({ className: 'Group', children: [sheet({ fillColor: new Color(NIGHT) })] }))).ink).toBe('#f1f5f9');
  });

  it('a walk from light into dark is said, with a colour that shows on both', async () => {
    const wall = sheet({ fillColor: new Color(NIGHT) }, 480), travel = [{ t: 0, x: 800, y: 430 }, { t: 2, x: 150, y: 430 }];
    const { ink, warnings } = await draw({ travel, gait: 'walk' }, wall);
    expect(ink).toBeUndefined();
    expect(warnings).toEqual([expect.stringMatching(/from a light place to a dark one.*ink.*#e11d48/)]);
    expect((await draw({ travel, gait: 'walk', ink: '#e11d48' }, wall)).warnings).toEqual([]);
    expect((await draw({ travel, gait: 'walk' })).warnings).toEqual([]);
  });

  it('light lines that are asked for have a dark face to show on, unless a skin is given', async () => {
    expect((await draw({ ...at(480), ink: '#ffffff' })).skin).toBe('#1f2937');
    expect((await draw({ ...at(480), ink: '#ffffff', skin: '#8d5524' })).skin).toBe('#8d5524');
    expect((await draw({ ...at(480), ink: '#e11d48' })).skin).toBeUndefined();
  });
});

describe('a new outline of a turned or scaled shape keeps its place', () => {
  // As the studio takes it: the outline is written into the item, whose own turn and scale stay on top.
  type P = { x: number; y: number };
  const studio = (at: P, turn = 0, scale = 1) => {
    const [c, s] = [Math.cos(rad(turn)) * scale, Math.sin(rad(turn)) * scale];
    let corners: P[] = [{ x: at.x - 50, y: at.y - 50 }, { x: at.x + 50, y: at.y + 50 }], move = { x: at.x - (at.x * c - at.y * s), y: at.y - (at.x * s + at.y * c) };
    const box = (ps: P[]) => { const [xs, ys] = [ps.map((p) => p.x), ps.map((p) => p.y)], b = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; return { ...b, center: { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 } }; };
    const drawn = (p: P) => ({ x: p.x * c - p.y * s + move.x, y: p.x * s + p.y * c + move.y });
    const all = () => { const b = box(corners); return [{ x: b.left, y: b.top }, { x: b.right, y: b.top }, { x: b.right, y: b.bottom }, { x: b.left, y: b.bottom }]; };
    const vec = (v: P): Any => ({ ...v, add: (d: number[]) => vec({ x: v.x + d[0]!, y: v.y + d[1]! }) });
    const item: Any = { data: {}, matrix: { transform: drawn } };
    Object.defineProperty(item, 'internalBounds', { get: () => box(corners) });
    Object.defineProperty(item, 'bounds', { get: () => box(all().map(drawn)) });
    Object.defineProperty(item, 'position', { get: () => vec(item.bounds.center), set: (p: P) => { const m = item.bounds.center; move = { x: move.x + p.x - m.x, y: move.y + p.y - m.y }; } });
    return { item, canvasSize: { width: 960, height: 540 }, getItemById: () => item, itemRegistry: { get: () => ({ item }) }, historyManager: { saveState() {} },
      modifyItem: (_id: string, o: Any) => { const n = o.pathData.match(/-?\d+/g).map(Number); corners = [{ x: n[0], y: n[1] }, { x: n[2], y: n[3] }]; if (o.x !== undefined || o.y !== undefined) item.position = { x: o.x ?? item.position.x, y: o.y ?? item.position.y }; return true; } };
  };
  const reshape = (app: ReturnType<typeof studio>, pathData: string, more: Any = {}) => run(codeGenerator.generateModifyItem({ itemId: 'p', properties: { pathData, ...more } } as never), app);

  it('written from 0 0, about its middle, or as an icon with a margin in its box', async () => {
    for (const [turn, scale] of [[0, 1], [30, 1], [0, 4], [-120, 0.5]] as const) {
      for (const d of ['M 0 0 L 200 80', 'M -40 -20 L 40 20', 'M 10 10 L 90 90', 'M 2 2 L 22 22']) {
        expect([turn, scale, d, (await reshape(studio({ x: 700, y: 300 }, turn, scale), d)).position]).toEqual([turn, scale, d, { x: 700, y: 300 }]);
      }
    }
  });

  it('written in page coordinates it has its middle there, turned and scaled or not', async () => {
    for (const [turn, scale] of [[0, 1], [30, 1], [0, 4], [45, 2]] as const) {
      expect((await reshape(studio({ x: 480, y: 270 }, turn, scale), 'M 500 200 L 700 260')).position).toEqual({ x: 600, y: 230 });
    }
  });

  it('the place a loop goes back to moves along, and stays where the shape does', async () => {
    const app = studio({ x: 480, y: 270 });
    app.item.data = { originalPosition: { x: 480, y: 270 }, originalKeyframeState: { position: { x: 480, y: 270 } } };
    await reshape(app, 'M 0 0 L 200 80');
    expect(app.item.data.originalPosition).toEqual({ x: 480, y: 270 });
    await reshape(app, 'M 500 200 L 700 260');
    expect(app.item.data).toEqual({ originalPosition: { x: 600, y: 230 }, originalKeyframeState: { position: { x: 600, y: 230 } } });
  });

  it('a place that is given with it wins, also on one side alone', async () => {
    expect((await reshape(studio({ x: 480, y: 270 }, 30), 'M 0 0 L 200 80', { x: 100, y: 90 })).position).toEqual({ x: 100, y: 90 });
    expect((await reshape(studio({ x: 480, y: 270 }, 30), 'M 0 0 L 200 80', { x: 100 })).position).toEqual({ x: 100, y: 270 });
  });

  it('one that is drawn off the page says so', async () => {
    const r = await reshape(studio({ x: 480, y: 270 }), 'M 1200 700 L 1300 800');
    expect(r.position).toEqual({ x: 1250, y: 750 });
    expect(r.placeWarning).toContain('outside the page');
    expect((await reshape(studio({ x: 480, y: 270 }), 'M 400 200 L 500 300')).placeWarning).toBeUndefined();
  });
});

describe('a 3D world', () => {
  const world = (more: Any = {}) => {
    const items: Any[] = [], set: Any[] = [], meshes: Any[] = [], materials: Any[] = [], cameras: Any[] = [];
    const app: Any = {
      items, set, meshes, materials, cameras, canvasSize: { width: 800, height: 500 }, historyManager: { saveState() {} },
      _world3d: { spec: { id: 'field', env: {} }, meshes, cameraDirection: { mode: 'follow', target: null }, controlled: null, ...more.world },
      itemRegistry: { getAll: () => [...items] }, deleteItem: (id: string) => { items.splice(items.findIndex((e) => e.itemId === id), 1); },
      registerItem: (item: Any) => { item.data ??= {}; const itemId = `item_${items.length + 1}`; items.push({ itemId, item }); return itemId; },
      setCanvasSize: (o: Any) => { app.canvasSize = o; return { ok: true, ...o }; }, setWorldPostFX: () => ({ ok: true }),
      removeWorld3D: () => { app._world3d = null; }, createWorld3D: async () => { app._world3d = world()._world3d; },
      listWorldActors: () => (more.actors ?? []).map((id: string) => ({ id })), setWorldCamera: (c: Any) => { if (!['follow', 'orbit', 'fixed', undefined].includes(c.mode)) return { ok: false, errors: ['unknown camera mode'] }; cameras.push(c); return { ok: true }; },
      getWorldNodePosition: (id: string) => (id === 'box' ? new Float32Array([1, 2.5, -3]) : null),
      addWorldMaterial: (m: Any) => { materials.push({ metalness: 0, roughness: 0.5, emissive: [0, 0, 0], ...m }); return { ok: true, id: m.id, material: m }; }, listWorldMaterials: () => materials,
      setWorldMaterial: (id: string, p: Any) => { const m = materials.find((x) => x.id === id); return m ? !!Object.assign(m, p) : false; },
      extrudeToMesh: async (_p: string, o: Any) => { const m = { ...o, id: o.id ?? 'm' }; meshes.push(m); return { ok: true, id: m.id }; }, addWorldText3D: (o: Any) => { meshes.push({ id: 't', uniforms: {} }); return { ok: true, id: 't', text: o.text }; },
      setWorldMesh: (id: string, p: Any) => { const m = meshes.find((x) => x.id === id); m.uniforms = { ...m.uniforms, ...p.uniforms }; set.push(id); return true; },
    };
    return app;
  };
  class Shape { data: Any = {}; name = ''; bounds: Any; constructor(o: Any) { this.bounds = { x: 0, y: 0, width: o.size[0], height: o.size[1] }; } sendToBack() {} remove() {} }
  const paper = { Point: class { constructor(public x: number, public y: number) {} }, Color: class {}, Rectangle: class { constructor(public x: number, public y: number, public width: number, public height: number) {} }, Path: { Rectangle: Shape } };
  const act = (app: Any, input: Any) => run(codeGenerator.generateWorld3D(World3DInputSchema.parse(input)), app, { paper });

  describe('its dark corners belong to it', () => {
    const dark = { action: 'set_post_fx', postFx: { vignette: 0.8 } };
    it('they go with it, with a new one, and when they are taken off', async () => {
      for (const ends of [{ action: 'remove_world' }, { action: 'create', spec: 'forest' }, { action: 'set_post_fx', postFx: false }]) {
        const app = world();
        await act(app, dark);
        expect(app.items.length).toBe(1);
        expect((await act(app, ends)).success).toBe(true);
        expect(app.items).toEqual([]);
      }
    });
    it('corners a lost world left behind can be taken off without one', async () => {
      const app = world();
      await act(app, dark);
      app._world3d = null;
      expect(await act(app, { action: 'set_post_fx', postFx: false })).toMatchObject({ success: true, note: expect.stringContaining('off') });
      expect((await act(app, { action: 'set_post_fx', postFx: false })).error).toContain('no 3D world');
    });
    it('they are as large as the page after its size is changed, alone and in a batch', async () => {
      const app = world();
      await act(app, dark);
      await run(codeGenerator.generateSetCanvasSize(SetCanvasSizeInputSchema.parse({ width: 1280, height: 720 })), app, { paper });
      expect(app.items[0].item.bounds).toMatchObject({ x: 0, y: 0, width: 1280, height: 720 });
      expect(codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'set_canvas_size', width: 600, height: 600 }] } as never)).toMatch(/worldVignette[^\n]*paper\.Rectangle/);
      for (const kept of [codeGenerator.generateAgentStartJob({ clearCanvas: false, canvasSize: { width: 600, height: 600 } } as never), codeGenerator.generateCreateScene({ width: 600, height: 600, clearFirst: false } as never)]) expect(kept).toMatch(/worldVignette[^\n]*paper\.Rectangle/);
    });
  });

  describe('a camera looks at what is there', () => {
    const aim = (camera: Any, more: Any = {}) => { const app = world(more); return act(app, { action: 'set_camera', camera }).then((r) => ({ r, sent: app.cameras[0] })); };
    it('follow needs an actor: without one it is refused, with the ones there are', async () => {
      const alone = await aim({ mode: 'follow', target: 'character' });
      expect(alone.r.success).toBe(false);
      expect(alone.r.error).toMatch(/no actor "character" to follow.*has no actors.*character: true.*orbit/);
      expect(alone.sent).toBeUndefined();
      expect((await aim({ mode: 'follow' })).r.error).toContain('needs an actor');
      expect((await aim({ mode: 'follow', target: 'cat' }, { actors: ['dog', 'cat'] })).r.success).toBe(true);
      expect((await aim({ mode: 'follow', target: 'cow' }, { actors: ['dog', 'cat'] })).r.error).toContain('dog, cat');
      expect((await aim({ mode: 'follow' }, { actors: ['character'], world: { controlled: {} } })).r.success).toBe(true);
    });
    it('orbit and fixed take the place of any node, and refuse one that is not there', async () => {
      const round = await aim({ mode: 'orbit', target: 'box' });
      expect(round.sent.target).toEqual([1, 2.5, -3]);
      expect(round.r.note).toContain('where box is now');
      expect((await aim({ mode: 'fixed', eye: [0, 5, 9], target: 'box' })).sent).toMatchObject({ eye: [0, 5, 9], lookAt: [1, 2.5, -3] });
      expect((await aim({ mode: 'orbit', target: 'hero' }, { actors: ['hero'] })).sent.target).toBe('hero');
      expect((await aim({ mode: 'fixed', eye: [0, 5, 9], lookAt: 'nobody' })).r.error).toContain('"nobody"');
      expect((await aim({ mode: 'fixed', eye: [0, 5, 9], lookAt: [0, 1, 0] })).r).toEqual({ success: true });
    });
    it('a mode the studio does not have is not a success', async () => {
      expect((await aim({ mode: 'drone' })).r).toMatchObject({ success: false, error: 'unknown camera mode' });
    });
  });

  describe('a shared material on a mesh', () => {
    const gold = { action: 'add_material', material: { id: 'gold', color: '#ff8000', metalness: 0.4, emissive: '#000000' } };
    const extrude = (mesh: Any) => ({ action: 'extrude_path', pathId: 'p', mesh });
    it('by either name it has the colour in light and the rest of the surface, and its own words win', async () => {
      const app = world();
      await act(app, gold);
      expect(await act(app, extrude({ id: 'a', material: 'gold' }))).toMatchObject({ success: true, material: 'gold' });
      await act(app, extrude({ id: 'b', materialId: 'gold', roughness: 0.1, color: '#0000ff' }));
      const [a, b] = app.meshes;
      expect(a.uniforms).toMatchObject({ metalness: 0.4, roughness: 0.5, emissive: [0, 0, 0] });
      expect(a.uniforms.diffuse.map((v: number) => Math.round(v * 1000) / 1000)).toEqual([1, 0.216, 0]);
      expect(b.uniforms).toMatchObject({ diffuse: [0, 0, 1], metalness: 0.4, roughness: 0.1 });
      await act(app, { action: 'add_text3d', text3d: { text: 'HI', material: 'gold' } });
      expect(app.meshes[2].uniforms.metalness).toBe(0.4);
    });
    it('one edit of the material reaches every mesh that wears it', async () => {
      const app = world();
      await act(app, gold);
      await act(app, extrude({ id: 'a', material: 'gold' }));
      await act(app, extrude({ id: 'b', material: 'gold', color: '#0000ff' }));
      await act(app, extrude({ id: 'c', color: '#0000ff' }));
      expect((await act(app, { action: 'set_material', materialId: 'gold', material: { color: '#ff0000', metalness: 1 } })).success).toBe(true);
      expect(app.set).toEqual(['a', 'b']);
      expect(app.meshes.map((m: Any) => [m.uniforms.diffuse, m.uniforms.metalness])).toEqual([[[1, 0, 0], 1], [[0, 0, 1], 1], [[0, 0, 1], undefined]]);
      expect((await act(app, { action: 'set_material', materialId: 'silver', material: { color: '#ffffff' } })).error).toContain('There are: gold');
    });
    it('one there is not is refused before anything is made; a surface of its own is read', async () => {
      const app = world();
      expect((await act(app, extrude({ material: 'gold' }))).error).toContain('add_material');
      expect(app.meshes).toEqual([]);
      await act(app, extrude({ material: { color: '#ff0000', roughness: 0.2, emissive: '#00ff00' }, metalness: 0.7 }));
      expect(app.meshes[0].uniforms).toEqual({ diffuse: [1, 0, 0], roughness: 0.2, emissive: [0, 1, 0], metalness: 0.7 });
    });
  });
});

describe('a construction without an answer', () => {
  const touch = (points: Any[], createAs?: Any) => {
    const made: Any[] = [];
    const app = { geometry: { tangentPointsFromExternal: () => points }, historyManager: { saveState() {} }, create: (type: string, o: Any) => { made.push([type, o.x]); return { data: { registryId: `item_${made.length}` } }; } };
    return run(codeGenerator.generateGeometry({ operation: 'tangentPointsFromExternal', args: [], ...(createAs ? { createAs } : {}) } as never), app).then((r) => ({ r, made }));
  };
  it('draws nothing and says why, and one or two points are still marked', async () => {
    const none = await touch([], { name: 'inside' });
    expect(none.made).toEqual([]);
    expect(none.r).toMatchObject({ success: false, result: [], error: expect.stringMatching(/inside the circle.*Nothing was drawn/) });
    expect((await touch([])).r.success).toBe(false);
    expect((await touch([{ x: 5, y: 1 }], {})).made).toEqual([['circle', 5]]);
    expect((await touch([{ x: 5, y: 1 }, { x: 9, y: 1 }], {})).r).toMatchObject({ success: true, itemIds: ['item_1', 'item_2'] });
  });
});

describe('handwriting that is wider than its room', () => {
  const write = (text: string, handwriting: Any = {}, page = { width: 600, height: 600 }) => {
    let drawn: Any = {}, at = { x: 0, y: 0 };
    // Each letter is as wide as the font is high.
    const wide = (t: string, o: Any) => Math.max(...t.split('\n').map((l) => l.length)) * (o.fontSize ?? 36);
    const app = {
      canvasSize: page, synthesizeHandwriting: (t: string, o: Any) => { if (o.materialize !== false) drawn = { t, o }; return { itemId: 'h', items: [{}], strokes: [1], bounds: { x: 0, width: wide(t, o) } }; },
      getItemById: () => ({
        get bounds() { const w = wide(drawn.t, drawn.o), h = drawn.t.split('\n').length * (drawn.o.fontSize ?? 36) * 1.5, x = at.x + (drawn.o.x ?? 0), y = at.y + (drawn.o.y ?? 0); return { x, y, width: w, height: h, center: { x: x + w / 2, y: y + h / 2 } }; },
        translate(p: Any) { at = p; },
      }),
    };
    const paper = { Color: function () { return { alpha: 1, red: 1, green: 1, blue: 1 }; }, Point: function (x: number, y: number) { return { x, y }; } };
    return run(codeGenerator.generateProStudio({ action: 'handwriting', text, handwriting } as never), app, { paper }).then((r) => ({ r, drawn }));
  };
  it('is written smaller where no size was given, and says the size', async () => {
    const { r, drawn } = await write('Congratulations everybody', {}, { width: 500, height: 600 });
    expect(drawn.o.fontSize).toBe(30);
    expect(r).toMatchObject({ success: true, fontSize: 30 });
    expect(r.warning).toBeUndefined();
    expect((await write('Hello you')).r.fontSize).toBeUndefined();
    expect((await write('Congratulations', { maxWidth: 300 })).drawn.o.fontSize).toBe(20);
  });
  it('keeps a size that was given, and names the one that fits', async () => {
    const { r, drawn } = await write('Congratulations', { fontSize: 120 });
    expect(drawn.o.fontSize).toBe(120);
    expect(r.warning).toMatch(/1800 px wide with fontSize 120 and there is room for 540: fontSize 36 fits\. It is cut off at the left \(600 px\) and right \(600 px\) of the page\./);
    expect((await write('Congratulations', { fontSize: 36 })).r.warning).toBeUndefined();
  });
  it('lines that run off the bottom are said', async () => {
    expect((await write('one two three four five six seven', { fontSize: 90, y: 100 })).r.warning).toMatch(/cut off at the bottom.*smaller fontSize/);
  });
});

describe('a drawing that is asked for what it cannot do', () => {
  const notes = (concept: string, more: Any) => { const r = resolveCharacter({ concept, ...more } as Any); return r.ok ? r.notes.filter((n) => n.includes('declares no channel')) : []; };
  it('says it once for a line of many syllables, for word timings and for several beats', () => {
    const line = notes('pp:Bird', { beats: [{ at: 0.5, channel: 'say', until: 2 }] });
    expect(line.length).toBe(1);
    expect(line[0]).toContain('"say"');
    expect(notes('pp:Bird', { timings: [0, 0.4, 0.8, 1.2].map((at) => ({ at, until: at + 0.3 })) }).length).toBe(1);
    expect(notes('pp:Bird', { beats: [{ at: 0, channel: 'say' }, { at: 1, channel: 'say' }, { at: 1, channel: 'gallop' }] }).length).toBe(2);
    expect(notes('pp:Character', { beats: [{ at: 0.5, channel: 'say', until: 2 }] })).toEqual([]);
  });
});
