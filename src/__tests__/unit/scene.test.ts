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
import { buildScene, expandSceneArgs, SceneError, sceneTiming } from '../../scene/scene.js';

type Rec = Record<string, unknown>;
const scene = (things: Rec[], more: Rec = {}): Rec => ({ type: 'scene', size: [1280, 720], seconds: 4, colours: ['rust', 'navy', 'cream'], place: 'plain', things, ...more });
const named = (ops: Rec[], name: RegExp): Rec[] => ops.filter((o) => name.test(String((o.properties as Rec | undefined)?.name ?? '')));
const keysOf = (ops: Rec[], id: RegExp): Rec => ops.find((o) => o.type === 'keyframe_animate' && id.test(String(o.itemId)))?.keys as Rec;

describe('scene', () => {
  it('builds the example its own instructions give', () => {
    const text = MINIMAL_INSTRUCTIONS.slice(MINIMAL_INSTRUCTIONS.indexOf('SCENE={') + 6);
    const example = JSON.parse(text.slice(0, text.indexOf('\n{"text":"Chop","at":"top"}]}') + '\n{"text":"Chop","at":"top"}]}'.length)) as Rec;
    const { ops, notes } = buildScene(example);
    expect(notes).toEqual([]);
    expect(ops.every((o) => o.type !== 'scene')).toBe(true);
    expect(named(ops, /^log/).length).toBeGreaterThan(1);
    expect(serverInstructions('minimal').length).toBeLessThanOrEqual(4096);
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
