/**
 * Figures and what moves them: the drawings of the character tool, a voice, a rig, a captured walk, a drop, a bend, a push.
 * Each test holds something a person saw go wrong in a picture, or an assistant read in a reply.
 */
import { describe, it, expect } from 'bun:test';
import { planCharacter, generateCharacterCode } from '../../tools/handlers/character.js';
import { pathBBox } from '../../character/path-bbox.js';
import { CreateItemInputSchema, KeyframeAnimateInputSchema } from '../../types/schemas.js';
import { codeGenerator } from '../../types/code-generator.js';
import { compileChoreography } from '../../tools/choreograph.js';
import { handleToolCall } from '../../tools/handlers.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Props = Record<string, any>;
const plan = (args: Props) => {
  const r = planCharacter(args as never);
  if (!r.ok) throw new Error(r.reason);
  return r;
};
const partsOf = (args: Props): Record<string, Props> => {
  const id = `${args.id ?? args.concept.slice(3).toLowerCase()}_`;
  return Object.fromEntries(plan(args).ops.filter((o) => o.tool === 'pinepaper_create_item')
    .map((o) => [String((o.args.properties as Props).id).slice(id.length), { ...(o.args.properties as Props), position: o.args.position }]));
};
const box = (p: Props) => {
  const b = pathBBox(p.pathData)!;
  return { left: p.position.x + b.minX, right: p.position.x + b.maxX, top: p.position.y + b.minY, bottom: p.position.y + b.maxY };
};

describe('the drawings of the character tool hold together', () => {
  it('a bird has a body and a head, and its beak, tail and legs touch them', () => {
    const p = partsOf({ concept: 'pp:Bird', at: { x: 400, y: 300 }, height: 500 });
    const [body, head] = [box(p.body), box(p.head)];
    expect(head.bottom).toBeGreaterThan(body.top);
    expect(box(p.beak).left).toBeLessThan(head.right);
    expect(box(p.tail).right).toBeGreaterThan(body.left);
    for (const leg of ['leg1', 'leg2']) expect(box(p[leg]).top).toBeLessThan(body.bottom);
  });

  it('a tree stands on its trunk', () => {
    const p = partsOf({ concept: 'pp:Tree', height: 500 });
    expect(box(p.trunk).top).toBeLessThan(box(p.foliage).bottom);
  });

  it('a part that is a line is drawn as a line, in its own colour, with the ink around it', () => {
    const p = partsOf({ concept: 'pp:Bird', height: 500, palette: { foot: '#ff0000' } });
    expect(p.leg1).toMatchObject({ closed: false, fillColor: 'transparent', strokeColor: '#ff0000' });
    expect(p.leg1__ink).toMatchObject({ closed: false, fillColor: 'transparent', strokeColor: '#1b1b1b' });
    expect(p.leg1__ink.strokeWidth).toBeGreaterThan(p.leg1.strokeWidth);
    expect(p.body.closed).toBe(true);
  });

  it('a pigeon keeps its own drawing: nothing of the bird shows through', () => {
    const p = partsOf({ concept: 'pp:Pigeon' });
    expect(Object.keys(p).filter((k) => /^(leg|breast)/.test(k))).toEqual([]);
    expect(p.body.fillColor).toBe('#8d949e');
  });
});

describe('somebody who speaks opens the mouth for every syllable', () => {
  const mouth = (beats: Props[], more: Props = {}) => plan({ concept: 'pp:Character', durationSeconds: 5, beats, ...more }).ops
    .filter((o) => o.tool === 'pinepaper_keyframe_animate' && String(o.args.itemId).endsWith('_mouth'))
    .flatMap((o) => o.args.keyframes as Array<{ time: number; properties: Props }>)
    .filter((k) => k.properties.scaleY !== undefined);
  const openings = (ks: Array<{ time: number; properties: Props }>) => ks.filter((k, i) => k.properties.scaleY === 1 && ks[i - 1]?.properties.scaleY < 0.5).length;

  it('three to four times a second, and is shut when the line is over', () => {
    const ks = mouth([{ at: 0.5, channel: 'say', until: 3.5 }]);
    expect(openings(ks)).toBeGreaterThanOrEqual(8);
    expect(openings(ks)).toBeLessThanOrEqual(12);
    expect(ks.filter((k) => k.time >= 3.5 && k.properties.scaleY > 0.5)).toEqual([]);
  });

  it('once for each word of a voice that gives its timings', () => {
    expect(openings(mouth([], { timings: [{ at: 0.5, until: 0.9 }, { at: 1.2, until: 2.4 }] }))).toBe(2);
  });
});

const programOf = (args: Props) => generateCharacterCode(plan(args), {
  generateCreateItem: (i) => codeGenerator.generateCreateItem(i as never),
  generateKeyframeAnimate: (i) => codeGenerator.generateKeyframeAnimate(i as never),
}, { createItem: (a) => CreateItemInputSchema.parse(a), keyframeAnimate: (a) => KeyframeAnimateInputSchema.parse(a) });

describe('the colours and names of a figure are its own', () => {
  const fills = (palette: Props) => Object.fromEntries(Object.entries(partsOf({ concept: 'pp:Character', palette })).map(([k, p]) => [k, p.fillColor]));

  it('a hair colour colours the hair and leaves the face as it is', () => {
    const f = fills({ hair: '#ff8800' });
    expect(f.head_2).toBe('#ff8800');
    expect(f.head_1).toBe('#1f2937');
    expect(f.eye_l).toBe('#1f2937');
    expect(fills({ ink: '#223344' }).head_2).toBe('#223344');
  });

  it('a colour the drawing has no use for is said, with the ones it has; a part goes by its own name', () => {
    const notes = plan({ concept: 'pp:Character', palette: { shoes: '#00ff00', skin: '#8d5524' } }).notes.join(' ');
    expect(notes).toContain('"shoes"');
    expect(notes).toMatch(/It has: .*hair/);
    expect(notes).not.toContain('"skin"');
    expect(partsOf({ concept: 'pp:Pigeon', palette: { neck: '#123456' } }).neck.fillColor).toBe('#123456');
  });

  it('the reply names the parts by the ids the studio gave', () => {
    const code = programOf({ concept: 'pp:Bird' });
    const tail = code.slice(code.lastIndexOf('return Object.assign'));
    const reply = new Function('__ppChar', tail)({ bird_body: 'bird_body_2' });
    expect(reply.parts).toContain('bird_body_2');
    expect(reply.parts).not.toContain('bird_body');
    expect(reply.parts).toContain('bird_head');
  });
});

/** Page code run against a stand-in for the studio. */
const run = (code: string, app: Props, more: Props = {}): any => {
  const names = ['app', 'window', ...Object.keys(more)];
  const body = code.trim().replace(/^(?:\s*\/\/[^\n]*\n)+/, '').replace(/;\s*$/, '');
  return new Function(...names, `return (${body});`)(app, more.window ?? {}, ...Object.values(more));
};

describe('a captured clip plays', () => {
  const clip = { ok: true, skeletonId: 'sk', bones: 2, poses: 3, duration: 2, matched: 1, warnings: ['root translation is returned as rootTrack, not baked into poses', 'flat'],
    steps: [{ pose: 'a', at: 0 }, { pose: 'b', at: 1 }, { pose: 'c', at: 2 }], rootTrack: [{ time: 0, x: 5, y: 0 }, { time: 2, x: 105, y: 10 }] };
  const studio = (end = 200) => {
    const seen: Props = {};
    const bones = new Map([['b', { position: { x: 0, y: 100 }, endPosition: { x: 0, y: 340 } }]]);
    const app = {
      canvasSize: { width: 960, height: 540 }, seen,
      importBVH: async () => clip,
      retargetBVH: async (_t: string, _id: string, o: Props) => { seen.opts = o; return clip; },
      riggingSystem: {
        skeletons: new Map([['sk', { rootPosition: { x: end, y: 250 }, bones }]]),
        playPoseSequence: (id: string, seq: Props[]) => { seen.seq = [id, seq]; return true; },
        moveRoot: (id: string, keys: Props[]) => { seen.root = [id, keys]; return true; },
      },
    };
    return app;
  };
  const calls = {
    'import': () => codeGenerator.generateImportMotionCapture({ bvh: 'x', mode: 'import' } as never),
    'retarget': () => codeGenerator.generateImportMotionCapture({ bvh: 'x', mode: 'retarget', skeletonId: 'sk' } as never),
    'import_bvh': () => codeGenerator.generateRigging({ action: 'import_bvh', bvhText: 'x' } as never),
    'retarget_bvh': () => codeGenerator.generateRigging({ action: 'retarget_bvh', bvhText: 'x', skeletonId: 'sk' } as never),
  };
  for (const [name, code] of Object.entries(calls)) {
    it(`${name}: its poses in time, and its way from where the figure stands`, async () => {
      const app = studio();
      const r = await run(code(), app);
      expect(app.seen.seq).toEqual(['sk', [{ t: 0, pose: 'a' }, { t: 1, pose: 'b' }, { t: 2, pose: 'c' }]]);
      expect(app.seen.root).toEqual(['sk', [{ t: 0, x: 200, y: 250 }, { t: 2, x: 300, y: 260 }]]);
      expect(r).toMatchObject({ success: true, plays: '0 to 2 s, once; then the last pose is held', travels: { to: { x: 300, y: 260 } }, notes: ['flat'] });
      if (/retarget/.test(name)) expect(app.seen.opts.height).toBe(240);
    });
  }
  it('says when it carries the figure off the page', async () => {
    expect((await run(calls.import(), studio(900))).warning).toContain('off the page');
  });
});

describe('a rig stands where it was put, and says what turned', () => {
  const batch = (op: Props) => codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'rigging', ...op }] } as never);

  it('a preset takes its place, alone and in a batch', () => {
    const at = '"x":250,"y":400';
    expect(codeGenerator.generateRigging({ action: 'apply_rig_preset', preset: 'humanoid', rootPosition: { x: 250, y: 400 } } as never)).toContain(at);
    expect(batch({ action: 'apply_rig_preset', preset: 'humanoid', rootPosition: [250, 400] })).toContain(at);
    expect(codeGenerator.generateRigging({ action: 'apply_rig_preset', preset: 'humanoid' } as never)).toContain('const opts = {};');
  });

  const rig = () => {
    const seen: Props[] = [];
    return { seen, riggingSystem: {
      getSkeleton: (id: string) => (id === 'sk' ? {} : null),
      listBones: () => [{ id: 'b1', name: 'arm', attachedItemIds: ['i'] }],
      // The studio answers nothing here, for a rig that is there as well.
      applyBoneAngles: (...a: unknown[]) => { seen.push(a); },
    } };
  };
  const turn = (skeletonId: string, boneAngles: Props) => codeGenerator.generateRigging({ action: 'apply_bone_angles', skeletonId, boneAngles } as never);

  it('turning a bone is a success; a rig that is not there, or no bone of it, is not', () => {
    const app = rig();
    expect(run(turn('sk', { arm: 90 }), app)).toEqual({ success: true, action: 'apply_bone_angles', skeletonId: 'sk' });
    expect(app.seen).toEqual([['sk', { arm: Math.PI / 2 }, {}]] as never);
    expect(run(turn('nope', { arm: 90 }), app).error).toContain('no such skeleton');
    expect(run(turn('sk', { wing: 90 }), app).error).toContain('wing');
    expect(run(turn('sk', { arm: 90, wing: 90 }), app)).toMatchObject({ success: true, warnings: [{ bones: ['wing'] }] });
    expect(app.seen.length).toBe(2);
  });

  it('limbs drawn along the bones are not called bare', () => {
    const app = rig();
    app.riggingSystem.listBones = () => [{ id: 'b1', name: 'arm', attachedItemIds: [] as string[] }];
    expect(run(turn('sk', { arm: 9 }), app, { window: { __ppLimbs: { sk: {} } } }).warnings).toBeUndefined();
    expect(run(turn('sk', { arm: 9 }), app).warnings[0].code).toBe('pose_bone_carries_nothing');
  });
});

describe('a face in a session that had no rig', () => {
  const PRESETS: Props = {
    blink: { affectedRoles: ['eye_left'], transforms: { eye_left: { scaleY: 0.1 } } },
    talk: { affectedRoles: ['mouth'], transforms: { mouth: { segmentOffsets: [] } } },
    smile: { affectedRoles: ['mouth', 'eye_left'], transforms: { mouth: { segmentOffsets: [] }, eye_left: { scaleY: 0.8 } } },
  };
  const studio = (mouth: Props = {}) => {
    const bound: unknown[][] = [];
    const face = { data: { registryId: 'face' }, id: 77 };
    const app: Props = {
      bound, itemRegistry: { getAll: () => [{ itemId: 'face', item: face }], get: () => ({ item: face }) },
      getItemById: (id: string) => (id === 'face' ? face : null),
      ensureRigging: async () => { app.riggingSystem = { getExpressionPreset: (n: string) => PRESETS[n] ?? null, getAvailableExpressions: () => Object.keys(PRESETS) }; return app.riggingSystem; },
      relationRegistry: { queryByTarget: () => [{ itemId: 'e', item: {}, params: { role: 'eye_left' } }, { itemId: 'm', item: mouth, params: { role: 'mouth' } }] },
      // Refused until the rigging is there, as the studio does.
      addRelation: (...a: unknown[]) => !!app.riggingSystem && a[0] === 'face' && !!bound.push(a),
      historyManager: { saveState() {} },
    };
    return app;
  };
  const relation = (expression?: string) => codeGenerator.generateAddRelation({ sourceId: 'face', relationType: 'expresses', params: expression ? { expression } : {} } as never);
  const pose = (expression: string) => codeGenerator.generateCharacterPose({ characterId: 'face', expression } as never);

  for (const [name, code] of [['a relation', relation], ['character_pose', pose]] as const) {
    it(`${name}: loads the rigging first, and is held to the character's own id`, async () => {
      const app = studio();
      expect((await run(code('blink'), app)).success).toBe(true);
      expect(app.bound[0][0]).toBe('face');
    });
    it(`${name}: an expression that is not there, or that bends a picture, is refused by name`, async () => {
      expect((await run(code('rage'), studio())).error).toContain('blink, talk, smile');
      const app = studio();
      expect((await run(code('talk'), app)).error).toMatch(/mouth \(m\) is a picture.*scaleY/);
      expect(app.bound).toEqual([]);
      expect((await run(code('talk'), studio({ segments: [] }))).success).toBe(true);
      expect((await run(code('smile'), studio())).warning).toContain('mouth (m)');
    });
  }

  it('a batch loads it as well, and only for a relation of the rig', () => {
    const op = (relationType: string, params: Props) => codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'relation', sourceId: 'a', targetId: 'b', relationType, relationOptions: params }] } as never);
    expect(op('expresses', { expression: 'blink' })).toContain('await app.ensureRigging()');
    expect(op('orbits', { radius: 5 })).not.toContain('ensureRigging');
  });
});

describe('a sprite sheet is a file, and plays in time', () => {
  it('the export names the picture and the list of its frames', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-sheet-')), before = process.env.PINEPAPER_EXPORT_DIR;
    process.env.PINEPAPER_EXPORT_DIR = dir;
    try {
      const data = `data:image/png;base64,${Buffer.from('a picture').toString('base64')}`, metadata = { frames: { walk_0: { frame: { x: 0 } } } };
      const controller = { connected: true, executeCode: async () => ({ success: true, result: { success: true, action: 'export', format: 'png', data, metadata } }) };
      const out = await handleToolCall('pinepaper_sprite_sheet', { action: 'export', spriteSheetId: 's' }, { executeInBrowser: true, browserController: controller, executionMode: 'puppeteer' } as never);
      const { result } = JSON.parse((out.content[0] as { text: string }).text);
      expect(readFileSync(result.filePath, 'utf8')).toBe('a picture');
      expect(JSON.parse(readFileSync(result.metadataPath, 'utf8'))).toEqual(metadata);
      expect(result.data).toBeUndefined();
      expect(codeGenerator.generateSpriteSheet({ action: 'export', spriteSheetId: 's' } as never)).toContain('download: false');
    } finally {
      if (before === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = before;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('shows the frame of the moment asked for, at the rate asked for', async () => {
    let tick: (e: Props) => void = () => {};
    const frame = (name: string) => [name, { name, x: 0, y: 0, w: 4, h: 4 }] as const;
    const player: Props = { _callbackId: 'p', _raster: {}, _playing: true, _loop: true, _fps: 12, _cropFrame() {},
      _sheet: { frames: new Map([frame('a'), frame('b'), frame('c')]) }, _currentAnimation: { name: 'walk', frames: ['a', 'b', 'c'] } };
    const app = { spriteSystem: {}, playSpriteSheet: async () => player, addOnFrameCallback: (_id: string, fn: typeof tick) => { tick = fn; } };
    const document = { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) };
    const r = await run(codeGenerator.generateSpriteSheet({ action: 'play', spriteSheetId: 's', fps: 2 } as never), app, { document });
    expect(r).toMatchObject({ success: true, playerId: 'p', animation: 'walk', fps: 2 });
    const at = (sceneTime: number) => { tick({ sceneTime }); return player._frameIndex; };
    expect([0, 0.4, 0.5, 1.2, 1.5, 0.6].map(at)).toEqual([0, 0, 1, 2, 0, 1]);
    player._loop = false;
    expect(at(9)).toBe(2);
    player._loop = true; player._currentAnimation.direction = 'pingpong';
    expect([0, 0.5, 1, 1.5, 2].map(at)).toEqual([0, 1, 2, 1, 0]);
  });
});

describe('a stick figure can be seen', () => {
  const studio = (page: number[], items: Props[] = []) => {
    const seen: Props = {};
    const app = { seen, canvasSize: { width: 960, height: 540 }, exportPageColor: () => page, stickFigure: async (o: Props) => { seen.o = o; return { ok: true, id: o.id, items: {}, warnings: [] }; },
      getItemById: () => null, itemRegistry: { getAll: () => items.map((item) => ({ item })) } };
    return app;
  };
  class Color { red: number; green: number; blue: number; alpha = 1; constructor(c: number[]) { [this.red, this.green, this.blue] = c as [number, number, number]; } }
  const paper = { Color, Point: class { constructor(public x: number, public y: number) {} } };
  const wall = (c: number[]): Props => ({ visible: true, opacity: 1, bounds: { width: 900, height: 400 }, fillColor: new Color(c), contains: () => true, isAbove: () => true });
  const draw = async (args: Props, app: ReturnType<typeof studio>) => [await run(codeGenerator.generateStick({ action: 'figure', id: 'h', ...args } as never), app, { paper }), app.seen.o] as const;
  const NIGHT = [0.05, 0.08, 0.16], DAY = [1, 1, 1];

  it('light lines on a dark page or before a dark wall, its own elsewhere, the asked for always', async () => {
    const [reply, asked] = await draw({}, studio(NIGHT));
    expect(asked.ink).toBe('#f1f5f9');
    expect(reply.ink).toBe('#f1f5f9');
    expect((await draw({}, studio(DAY)))[1].ink).toBeUndefined();
    expect((await draw({}, studio(NIGHT, [wall([0.95, 0.9, 0.85])])))[1].ink).toBeUndefined();
    expect((await draw({}, studio(DAY, [wall(NIGHT)])))[1].ink).toBe('#f1f5f9');
    expect((await draw({ ink: '#ff0000' }, studio(NIGHT)))[1]).toMatchObject({ ink: '#ff0000' });
  });

  it('a hair colour draws hair, unless none is asked for', async () => {
    expect((await draw({ hair: '#ff8800' }, studio(DAY)))[1]).toMatchObject({ hair: '#ff8800', withHair: true });
    expect((await draw({ hair: '#ff8800', withHair: false }, studio(DAY)))[1].withHair).toBe(false);
  });

  it('a prop or a face there is not is said, with the ones there are', async () => {
    const [r] = await draw({ prop: 'umbrella', expression: 'gleeful' }, studio(DAY));
    expect(r.warnings.join(' ')).toMatch(/"umbrella".*tray.*"gleeful"/);
    expect((await draw({ prop: 'cup' }, studio(DAY)))[0].warnings).toEqual([]);
  });
});

describe('a drop that comes later is an entrance', () => {
  const actor = { x: 480, y: 270, w: 200, h: 80, sx: 1, sy: 1, rot: 0 }, frame = { x: 0, y: 0, width: 960, height: 540 };
  it('the actor waits above the page, not in its place', () => {
    const k = compileChoreography(actor, frame, [{ at: 0.8, verb: 'drop' }]).keyframes!;
    expect(k[0]!.time).toBe(0.8);
    expect(k[0]!.properties.y).toBeLessThan(-40);
    expect(k[k.length - 1]!.properties.y).toBe(270);
  });
  it('told to land well below, it stands where it is until it falls', () => {
    const k = compileChoreography({ ...actor, y: 100 }, frame, [{ at: 0.8, verb: 'drop', to: [480, 440] }]).keyframes!;
    expect(k[0]).toMatchObject({ time: 0, properties: { y: 100 } });
    expect(k[1]).toMatchObject({ time: 0.8, properties: { x: 480 } });
  });
});

describe('a motion without a partner comes off the way it went on', () => {
  const world = () => {
    let rels: Props[] = [{ relation: 'time_expression', target: 'sun' }, { relation: 'wiggles', target: null }, { relation: 'orbits', target: 'moon' }];
    return {
      get left() { return rels.map((r) => r.relation); }, historyManager: { saveState() {} }, itemRegistry: { getAll: () => [{ itemId: 'sun', item: { name: 'Sol' } }] },
      getRelations: () => rels, removeRelation: (_s: string, t: unknown, type: string) => { rels = rels.filter((r) => !(r.target === t && r.relation === type)); },
    };
  };
  const off = (target: string | null | undefined, type?: string) => codeGenerator.generateRemoveRelation('Sol', target, type as never);

  it('with no target, null or "none", and only what has no partner', () => {
    for (const t of [undefined, null, 'none', 'Sol']) {
      const w = world();
      expect(run(off(t), w)).toMatchObject({ success: true, removed: 2 });
      expect(w.left).toEqual(['orbits']);
    }
    const w = world();
    run(off(undefined, 'time_expression'), w);
    expect(w.left).toEqual(['wiggles', 'orbits']);
  });
  it('what is not there is an error that says what is', () => {
    const r = run(off(null, 'orbits'), world());
    expect(r.success).toBe(false);
    expect(r.error).toContain('orbits to moon');
  });
});

describe('a push moves a body by its mass, and things rest on the ground line', () => {
  const world = (middleAt: (y: number) => number = (y) => y) => {
    const bodies = new Map<string, Props>();
    let n = 0;
    const item = { data: {} };
    return {
      bodies, getItemById: () => item, itemRegistry: { getAll: () => [{ itemId: 'a', item }], get: () => ({ item }) },
      physicsWorld: {
        _bodies: bodies,
        // As the studio weighs: by size (7 here), times the density.
        addBody: (id: string, cfg: Props) => { bodies.set(id, { cfg, body: { getMass: () => 7 * (cfg.density ?? 1) } }); return true; },
        removeBody: (id: string) => bodies.delete(id),
        createGround: (y: number) => { const id = `g${n++}`; bodies.set(id, { cfg: { type: 'static' }, y: middleAt(y) }); return id; },
        getBodyState: (id: string) => { const b = bodies.get(id); return b ? { x: 100, y: b.y ?? 300, type: b.cfg.type } : null; },
        applyImpulse() {}, setVelocity() {},
      },
    };
  };
  const physics = (o: Props) => codeGenerator.generatePhysics(o as never);

  it('mass 1 whatever the size, or the mass asked for', () => {
    const w = world();
    run(physics({ action: 'add_body', itemId: 'a' }), w);
    expect(w.bodies.get('a')!.body.getMass()).toBeCloseTo(1);
    run(physics({ action: 'add_body', itemId: 'a', mass: 4 }), w);
    expect(w.bodies.get('a')!.body.getMass()).toBeCloseTo(4);
    run(physics({ action: 'add_body', itemId: 'a', bodyType: 'static' }), w);
    expect(w.bodies.get('a')!.cfg.density).toBeUndefined();
  });

  it('the top of the ground is at y, also in a studio that puts it there itself', () => {
    for (const middle of [(y: number) => y, (y: number) => y + 5]) {
      const w = world(middle);
      const r = run(physics({ action: 'create_ground', y: 400 }), w);
      expect([...w.bodies.keys()]).toEqual([r.groundId]);
      expect(w.bodies.get(r.groundId)!.y).toBe(405);
    }
  });

  it('a body that follows its item takes no speed, and the reply says how to move it', () => {
    const w = world();
    run(physics({ action: 'add_body', itemId: 'a', bodyType: 'kinematic' }), w);
    const r = run(physics({ action: 'set_velocity', itemId: 'a', velocity: { x: 0, y: -50 } }), w);
    expect(r.success).toBe(false);
    expect(r.error).toContain('property: "y", expression: "300 + -50 * t"');
    expect(run(physics({ action: 'apply_impulse', itemId: 'a', impulse: { x: 9, y: 0 } }), w).success).toBe(false);
  });
});

describe('a deform bends what it is given, or says that it cannot', () => {
  const studio = (item: Props, more: Props = {}) => {
    const seen: Props[] = [], phases: Record<string, (t: number, f: number) => number> = {};
    return { seen, phases, itemRegistry: { get: () => ({ item }), getAll: () => [{ itemId: 'a', item }] }, getItemById: (id: string) => (id === 'o' ? { name: 'outlines' } : item),
      deformPresets: { registerPhase: (n: string, f: (t: number, q: number) => number) => { phases[n] = f; }, remove: (it: Props) => { seen.push({ removed: it }); },
        apply: (it: Props, preset: string, params: Props) => { seen.push({ it, preset, params }); return true; }, trigger: (it: Props, preset: string, params: Props) => { seen.push({ it, preset, params }); return true; } }, ...more };
  };
  const deform = (o: Props) => codeGenerator.generateDeform({ action: 'apply', itemId: 'a', preset: 'wave', ...o } as never);

  it('pinch and fold stop short of nothing, unless full strength is asked for', () => {
    const app = studio({ className: 'Path' });
    for (const o of [{ preset: 'pinch' }, { preset: 'fold' }, { preset: 'fold', amplitude: 1 }, { preset: 'wave' }]) run(deform(o), app);
    expect(app.seen.map((s) => s.params.amplitude)).toEqual([0.4, 0.4, 1, undefined]);
  });

  it('loop false plays once, there and back, and a phase that repeats is named', () => {
    const app = studio({ className: 'Path' });
    expect(run(deform({ loop: false, phase: 'heartbeat' }), app).note).toContain('heartbeat');
    expect(app.seen[0]!.params).toMatchObject({ phase: 'once', loop: false });
    const once = app.phases.once!;
    expect([0, 0.5, 0.999].map((t) => Math.round(once(t, 1) * 10) / 10)).toEqual([0, 1, 0]);
    expect(once(0.5, 1)).toBeLessThan(1);
    expect(once(1, 1)).toBe(1);
  });

  it('a picture is only stretched, and the reply says so', () => {
    expect(run(deform({}), studio({ className: 'Raster' })).warning).toContain('a picture has no outline');
    expect(run(deform({ preset: 'squash' }), studio({ className: 'Raster' })).warning).toBeUndefined();
    expect(run(deform({}), studio({ className: 'Path' })).warning).toBeUndefined();
  });

  it('words are bent as their letters, and be still by their own name', async () => {
    const text: Props = { className: 'PointText', data: {} };
    const app = studio(text, { textToOutlines: async () => { text.data.outlinedBy = 'o'; return { ok: true, id: 'o' }; } });
    expect(await run(deform({}), app)).toMatchObject({ success: true, outlines: 'o' });
    expect(app.seen[0]!.it.name).toBe('outlines');
    run(deform({ action: 'remove' }), app);
    expect(app.seen[1]!.removed.name).toBe('outlines');
  });

  it('words with a motion of their own, or in a face that cannot be read, stay words, and that is said', async () => {
    const refused = studio({ className: 'PointText', data: {} }, { textToOutlines: async () => ({ ok: false, error: 'no font file' }) });
    expect((await run(deform({}), refused)).warning).toContain('no font file');
    const moving = studio({ className: 'PointText', data: { keyframes: [{}] } }, { textToOutlines: async () => { throw new Error('not asked'); } });
    expect((await run(deform({}), moving)).warning).toContain('deform it first');
  });
});

describe('a new outline stays where the shape was', () => {
  // As the studio takes it: page coordinates. Only the corners matter here.
  const studio = (at: { x: number; y: number }) => {
    const item: Props = { data: {}, box: [at.x - 50, at.y - 50, at.x + 50, at.y + 50] };
    const [mid, vec] = [(b: number[]) => ({ x: (b[0]! + b[2]!) / 2, y: (b[1]! + b[3]!) / 2 }), (v: { x: number; y: number }): Props => ({ ...v, add: (d: number[]) => vec({ x: v.x + d[0]!, y: v.y + d[1]! }) })];
    Object.defineProperty(item, 'bounds', { get: () => ({ left: item.box[0], top: item.box[1], right: item.box[2], bottom: item.box[3], center: mid(item.box) }) });
    Object.defineProperty(item, 'position', { get: () => vec(mid(item.box)), set: (p: Props) => { const m = mid(item.box); item.box = item.box.map((v: number, i: number) => v + (i % 2 ? p.y - m.y : p.x - m.x)); } });
    return { item, getItemById: () => item, itemRegistry: { get: () => ({ item }) }, historyManager: { saveState() {} },
      modifyItem: (_id: string, c: Props) => { const n = c.pathData.match(/-?\d+/g).map(Number); item.box = [n[0], n[1], n[2], n[3]]; return true; } };
  };
  const reshape = (pathData: string, at = { x: 600, y: 300 }) => run(codeGenerator.generateModifyItem({ itemId: 'p', properties: { pathData } } as never), studio(at));

  it('drawn from 0 0, or about its middle, it keeps its place', () => {
    expect(reshape('M 0 0 L 150 100').position).toEqual({ x: 600, y: 300 });
    expect(reshape('M -40 -20 L 40 20').position).toEqual({ x: 600, y: 300 });
  });
  it('drawn in page coordinates it goes there, and so does one that is at the corner anyway', () => {
    expect(reshape('M 500 200 L 700 260').position).toEqual({ x: 600, y: 230 });
    expect(reshape('M 0 0 L 100 80', { x: 50, y: 50 }).position).toEqual({ x: 50, y: 40 });
  });
});

describe('a component is made of what was named', () => {
  it('items go by name, and a missing one is said instead of left out', () => {
    const items = [{ itemId: 'item_1', item: { name: 'card' } }];
    let made: unknown[] = [];
    const app = { itemRegistry: { getAll: () => items, get: () => null }, defineComponent: (l: unknown[]) => { made = l; return { ok: true, componentId: 'c' }; }, syncComponent: () => ({ ok: true, rebuilt: 2 }) };
    const component = (o: Props) => run(codeGenerator.generateComponent(o as never), app);
    expect(component({ action: 'define', itemIds: ['card'] }).success).toBe(true);
    expect(made).toEqual([items[0]!.item]);
    expect(component({ action: 'define', itemIds: ['card', 'label'] })).toMatchObject({ success: false, error: expect.stringContaining('label') });
    expect(component({ action: 'sync', componentId: 'c' }).note).toContain('update_from_instance');
  });
});

describe('making a sprite sheet', () => {
  const page = () => {
    const bone = { angle: 1, attachedItemIds: ['i'] }, item: Props = { visible: true, isAbove: () => false, clone: () => ({}) };
    const layer = { _timeAccum: 0.4, _cycleProgress: 0.4 };
    const sk: Props = { bones: new Map([['b', bone]]), rootPosition: { x: 10, y: 20 }, poseLayers: [layer], _distanceTraveled: 5 };
    const drawn: number[] = [], got: Props[] = [];
    const sys: Props = Object.create({ _collectFrameSpecs: (_id: string, o: Props) => o.poses.map((p: Props) => ({ name: p.name, poseId: p.poseId, type: 'pose' })), _applyFrameState() {}, _computeCharacterBounds() {}, _captureFrame() {} }) as Props;
    const app: Props = {
      spriteSystem: sys, playbackTime: 0, getItemById: () => item, itemRegistry: { getAll: () => [] },
      riggingSystem: { skeletons: new Map([['sk', sk]]), poses: new Map([['p1', { a: 2 }], ['p2', { a: 3 }]]), playPoseSequence: (_id: string, seq: Props[]) => { sk.activePoseSeq = { pose: seq[0]!.pose }; return true; } },
      sceneAt: () => { if (sk.activePoseSeq) { bone.angle = app.riggingSystem.poses.get(sk.activePoseSeq.pose).a; sk.rootPosition.x += 3; layer._timeAccum += 1; drawn.push(bone.angle); } },
      generateSpriteSheet: async (_id: string, o: Props) => { for (const f of sys._collectFrameSpecs('sk', o)) { sys._applyFrameState(null, sk, f); got.push(sys._captureFrame({ x: -4, y: -4, width: 9, height: 9 })); } return { id: 's', frames: new Map() }; },
    };
    const paper = { Group: class { rasterize() { return { canvas: { of: bone.angle }, bounds: { x: sk.rootPosition.x, y: 20, width: 4, height: 4 } }; } } };
    const document = { createElement: () => { const c: Props = {}; c.getContext = () => ({ drawImage: (from: Props, x: number) => { c.of = from.of; c.x = x; } }); return c; } };
    return { app, sk, bone, layer, got, sys, own: Object.getPrototypeOf(sys) as Props, more: { paper, document } };
  };
  const generate = (poses: Props[]) => codeGenerator.generateSpriteSheet({ action: 'generate', skeletonId: 'sk', poses } as never);

  it('each frame is its own pose, held still at the root', async () => {
    const w = page();
    expect((await run(generate([{ name: 'one', poseId: 'p1' }, { name: 'two', poseId: 'p2' }]), w.app, w.more)).success).toBe(true);
    expect(w.got.map((c) => [c.of, c.x])).toEqual([[2, 4], [3, 4]]);
  });
  it('the figure is left as it stood, also when a pose is not there', async () => {
    for (const last of ['p2', 'nothing']) {
      const w = page();
      await run(generate([{ name: 'one', poseId: 'p1' }, { name: 'two', poseId: last }]), w.app, w.more).catch(() => {});
      expect([w.bone.angle, w.sk.rootPosition.x, w.layer._timeAccum, w.sk._distanceTraveled, w.sk.poseLayers.length, w.sk.activePoseSeq]).toEqual([1, 10, 0.4, 5, 1, undefined]);
      expect(w.sys._captureFrame).toBe(w.own._captureFrame);
    }
  });
});
