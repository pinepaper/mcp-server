/** The scene op: a described picture becomes plain create and keyframe operations, and says what is wrong when it cannot. */
import { describe, expect, it } from 'bun:test';
import { MINIMAL_INSTRUCTIONS } from '../../tools/lane.js';
import { serverInstructions } from '../../tools/server-instructions.js';
import { expandBatchMacros } from '../../tools/batch-macros.js';
import { splitTone } from '../../scene/looks.js';
import { shapeLines } from '../../scene/shorthand.js';
import { batchOpIgnoredPaths } from '../../tools/handlers.js';
import { AgentBatchExecuteInputSchema } from '../../types/schemas.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { pictureSize, pictureSizes } from '../../scene/picture.js';
import { buildScene, expandSceneArgs, expandScenes, SceneError, sceneTiming } from '../../scene/scene.js';

type Rec = Record<string, unknown>;
const scene = (things: Rec[], more: Rec = {}): Rec => ({ type: 'scene', size: [1280, 720], seconds: 4, colours: ['rust', 'navy', 'cream'], place: 'plain', things, ...more });
const named = (ops: Rec[], name: RegExp): Rec[] => ops.filter((o) => name.test(String((o.properties as Rec | undefined)?.name ?? '')));
const keysOf = (ops: Rec[], id: RegExp): Rec => ops.find((o) => o.type === 'keyframe_animate' && id.test(String(o.itemId)))?.keys as Rec;

describe('scene', () => {
  it('builds the example its own instructions give', () => {
    const text = MINIMAL_INSTRUCTIONS.slice(MINIMAL_INSTRUCTIONS.indexOf('SCENE={') + 6);
    const example = JSON.parse(text.slice(0, text.indexOf('\nA short ask'))) as Rec;
    const { ops, notes } = buildScene(example);
    expect(notes).toEqual([]);
    expect(ops.every((o) => o.type !== 'scene')).toBe(true);
    expect(named(ops, /^log/).length).toBeGreaterThan(1);
    expect(serverInstructions('minimal').length).toBeLessThanOrEqual(4096);
  });

  const cut = (more: Rec = {}): Rec => ({
    type: 'scene', size: [1280, 720], colours: ['rust', 'navy', 'cream'],
    shots: [
      { for: 1, back: 'main', things: [{ name: 'a', text: 'ONE' }] },
      { for: 2, place: 'hills', camera: [[0, 2, 'a'], [1, 1, 'a']], things: [{ name: 'a', at: 0.5, h: 0.4, draw: 'circle 0 0 10 navy', do: '1 jump' }] },
      { for: 1, back: 'second', things: [{ text: '172' }] },
    ],
    ...more,
  });
  const at = (keys: Rec, prop: string, t: number): number | undefined => {
    const time = keys.time as number[], i = time.filter((v) => v <= t + 1e-6).length - 1;
    return (keys[prop] as number[])[i];
  };

  it('lays shots end to end: each is on screen only between its own cuts, on its own clock', () => {
    const { ops, notes } = buildScene(cut());
    expect(sceneTiming([cut()] as never)?.duration).toBe(4);
    expect(notes).toEqual([]);
    const keys = keysOf(ops, /^a~\d-p/);
    expect(at(keys, 'opacity', 0.5)).toBe(0);
    expect(at(keys, 'opacity', 2)).toBe(1);
    expect(at(keys, 'opacity', 3.1)).toBe(0);
    expect(named(ops, /^n172/)).toHaveLength(1);
  });

  it('says so when the shots cannot fill the seconds asked, and holds the last when they fall short', () => {
    expect(() => buildScene(cut({ seconds: 2 }))).toThrow(/add up to 4 s/);
    expect(buildScene(cut({ seconds: 5 })).notes.join()).toContain('held to end at 5 s');
  });

  it('changes one thing inside a shot', () => {
    expandScenes([cut()]);
    const { ops } = expandScenes([{ type: 'scene', change: { things: [{ name: 'a', text: 'TWO' }] } }]);
    expect(JSON.stringify(ops)).toContain('TWO');
  });

  it('fills the frame with a supplied picture, films it, and keeps its shape', () => {
    pictureSizes.set('assets/p.png', [1000, 1000]);
    const { ops } = buildScene({ type: 'scene', size: [1280, 720], things: [{ name: 'p', picture: 'assets/p.png' }], shots: [
      { for: 1, camera: [[0, 2, [0.5, 0.5]]] }, { for: 1, camera: 'still' }] });
    const image = ops.find((o) => o.type === 'import_image')!;
    expect(image).toMatchObject({ name: 'p', url: 'assets/p.png', maxWidth: 1000, maxHeight: 1000 });
    const keys = keysOf(ops, /^p$/);
    expect(at(keys, 'scale', 0)).toBeCloseTo(2.56, 2);
    expect(at(keys, 'scale', 1.5)).toBeCloseTo(1.28, 2);
  });

  it('reads the size of a png, a jpeg and a gif, and no other bytes', () => {
    const png = Buffer.alloc(32); png.write('\x89PNG', 0, 'latin1'); png.writeUInt32BE(640, 16); png.writeUInt32BE(480, 20);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 1, 0x2c, 1, 0x90, 3, 0, 0]);
    const gif = Buffer.alloc(16); gif.write('GIF89a'); gif.writeUInt16LE(50, 6); gif.writeUInt16LE(40, 8);
    expect([png, jpg, gif, Buffer.from('not a picture at all')].map(pictureSize)).toEqual([[640, 480], [400, 300], [50, 40], null]);
  });

  it('draws an open arc, and a line with no fill before its colour', () => {
    const draw = (d: string) => buildScene(scene([{ name: 'a', at: [0.5, 0.5], h: 0.4, draw: d }])).ops;
    expect(JSON.stringify(draw('arc 50 50 46 0 270 main w=6'))).toContain('strokeColor');
    expect(draw('circle 50 50 46 none navy w=2')).toEqual(draw('circle 50 50 46 navy w=2'));
  });

  it('is the same every time', () => {
    const op = scene([{ name: 'cat', at: 0.4, h: 0.3, draw: 'circle 0 0 10 rust', do: '1 jump' }], { place: 'forest rain' });
    expect(JSON.stringify(buildScene(op))).toBe(JSON.stringify(buildScene(op)));
  });

  it('moves a shape as a whole, without redrawing its outline', () => {
    const { ops } = buildScene(scene([{ name: 'ball', at: [0.2, 0.5], h: 0.1, draw: 'circle 0 0 10 rust', do: '1 go to=0.8,0.5 d=1; 1 turn by=360 d=1; 2 squash' }]));
    const keys = keysOf(ops, /^ball/);
    expect(keys.x).toBeDefined();
    expect(keys.segments).toBeUndefined();
  });

  it('lists every fault at once, with what is allowed', () => {
    let said = '';
    try {
      buildScene(scene([{ name: 'a', at: 0.5, h: 0.2, draw: 'circle 0 0 5', do: '1 wobblify' }, { name: 'b', person: {}, at: 0.5, act: '1 yodel' }]));
    } catch (e) {
      expect(e).toBeInstanceOf(SceneError);
      said = (e as Error).message;
    }
    expect(said).toContain('wobblify');
    expect(said).toContain('yodel');
  });

  it('takes a path written with the word path before it', () => {
    const draw = (d: string) => buildScene(scene([{ name: 'a', at: 0.5, h: 0.2, draw: d }])).ops;
    expect(draw('path M0 0 L40 0 L40 30 Z rust part=lid; circle 9 9 4')).toEqual(draw('M0 0 L40 0 L40 30 Z rust part=lid; circle 9 9 4'));
  });

  it('puts a thing on a named bar, above its value', () => {
    const { ops } = buildScene(scene([
      { chart: 'bars', data: [4, 9], labels: ['Low', 'High'], at: [0.5, 0.6], w: 0.7, h: 0.6 },
      { name: 'crown', at: 'High', h: 0.05, draw: 'circle 0 0 5 gold' },
    ]));
    const crown = named(ops, /^crown/)[0]!.properties as { segments: number[][] };
    const x = crown.segments.reduce((n, p) => n + p[0]!, 0) / crown.segments.length;
    expect(x).toBeGreaterThan(640);
    expect(Math.max(...crown.segments.map((p) => p[1]!))).toBeLessThan(720 * 0.45);
  });

  it('changes the scene it drew last, on a cleared canvas', () => {
    expandSceneArgs({ operations: [scene([{ name: 'a', at: 0.3, h: 0.2, draw: 'circle 0 0 5 rust' }, { name: 'b', at: 0.7, h: 0.2, draw: 'circle 0 0 5 navy' }])] });
    const { args } = expandSceneArgs({ operations: [{ type: 'scene', change: { things: [{ name: 'a', at: 0.5 }], remove: ['b'] } }] });
    const ops = args.operations as Rec[];
    expect(args.clearCanvas).toBe(true);
    expect(named(ops, /^a/).length).toBeGreaterThan(0);
    expect(named(ops, /^b(-|$)/)).toEqual([]);
  });

  it('gives a lasting export its length and rate', () => {
    const { args } = expandSceneArgs({ operations: [scene([{ text: 'Hi', at: 'top' }])], export: { format: 'mp4' } });
    expect((args.export as Rec).duration).toBe(4);
  });

  it('expands wherever macros do', () => {
    const out = expandBatchMacros([scene([{ text: 'Hi', at: 'top' }])] as never) as unknown;
    expect(JSON.stringify(out)).not.toContain('"type":"scene"');
  });

  it('is a published operation whose own fields are not called ignored', () => {
    const op = scene([{ text: 'Hi', at: 'top' }]);
    expect(AgentBatchExecuteInputSchema.safeParse({ operations: [op] }).success).toBe(true);
    expect(batchOpIgnoredPaths({ operations: [op] })).toEqual([]);
    const tool = PINEPAPER_TOOLS.find((t) => t.name === 'pinepaper_agent_batch_execute')!;
    expect(JSON.stringify(tool.inputSchema)).toContain('"scene"');
    expect(tool.description).toContain('SCENE={');
  });

  it('tells a renderer how long it lasts', () => {
    expect(sceneTiming([{ type: 'create' }, scene([], { fps: 24 })])).toEqual({ duration: 4, fps: 24 });
    expect(sceneTiming([{ type: 'create' }])).toEqual({});
  });

  it('reads long odd lines quickly', () => {
    const n = 100_000;
    for (const line of ['+'.repeat(n) + 'x', `path${' '.repeat(n)}x`, `M0 0${' '.repeat(n)}!`, `${'a=['.repeat(n)}`, `${'a-'.repeat(n)}!`, `x${' '.repeat(n)}glow!`]) {
      const t = performance.now();
      shapeLines(line);
      splitTone(line);
      expect(performance.now() - t, line.slice(0, 8)).toBeLessThan(400);
    }
  });

  it('takes the last word of a shape as its colour', () => {
    expect(shapeLines('circle 1 2 3 wood++ glow')).toEqual([['circle 1 2 3', 'wood++', { glow: true }]]);
    expect(shapeLines('M0 0 L9 0 Z')).toEqual([['M0 0 L9 0 Z', undefined, {}]]);
    expect(shapeLines('box 0 0 9 9 #a1b2c3-')).toEqual([['box 0 0 9 9', '#a1b2c3-', {}]]);
  });
});
