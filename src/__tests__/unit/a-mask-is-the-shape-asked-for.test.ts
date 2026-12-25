/** A mask with keys has the shape that was named, through every tool that makes one, and all texts say the same of what its keys change. */
import { describe, expect, it } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { MaskTypeSchema } from '../../types/schemas.js';
import { MASK_KEYS, MASK_KEYS_SENTENCE } from '../../types/mask-keys.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { GUIDES } from '../../guides/index.js';

type Any = Record<string, any>;

/** A path that keeps its box, as far as these outlines need one. */
class Box {
  segments: Any[];
  constructor(public x: number, public y: number, public w: number, public h: number, public radius: number) { this.segments = this.outline(); }
  private outline(): Any[] {
    const p = (x: number, y: number): Any => ({ point: { x, y }, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } });
    const corners = [p(this.x, this.y + this.h), p(this.x, this.y), p(this.x + this.w, this.y), p(this.x + this.w, this.y + this.h)];
    return this.radius ? [...corners, ...corners] : corners;
  }
  rotate() { /* the angle is the studio's */ }
  scale(k: number) { this.x += (this.w * (1 - k)) / 2; this.y += (this.h * (1 - k)) / 2; this.w *= k; this.h *= k; this.segments = this.outline(); }
}
const paper = { Path: { Rectangle: class extends Box { constructor(o: Any) { super(o.rectangle[0], o.rectangle[1], o.rectangle[2], o.rectangle[3], o.radius || 0); } } } };

/** A studio that keeps what mask it was asked for. */
function studio(): Any {
  const item: Any = { data: {}, bounds: { x: 100, y: 100, width: 600, height: 400 } };
  const app: Any = {
    made: [] as Any[], getItemById: (id: string) => (id === 'r' || id === 'item_1' ? item : null), itemRegistry: { getAll: () => [{ id: 'item_1', itemId: 'item_1', item }], get: () => ({ item }) },
    // A preset by its name, or a shape with keys of its own.
    applyAnimatedMask: (_i: Any, how: Any, options: Any) => { app.made.push(typeof how === 'string' ? { preset: how, options } : { shape: how.maskType, keys: how.keyframes, options }); return { data: {} }; },
    maskingSystem: {
      // Taken directly it drops the keys of the item.
      applyCustomMask: () => { throw new Error('the item loses its keys this way'); },
      _interpolateMaskState: (keys: Any[], t: number) => (keys.find((k) => k.time >= t) ?? keys.at(-1))!.properties,
    },
  };
  return app;
}
const run = async (code: string, app: Any): Promise<Any> => {
  const AsyncFunction = Object.getPrototypeOf(async function () { /* its constructor */ }).constructor;
  const at = code.search(/^\(/m);
  return await new AsyncFunction('app', 'paper', 'window', `${code.slice(0, at)}return ${code.slice(at)}`)(app, paper, { app });
};
const grow = (a: Any, b: Any) => [{ time: 0, properties: a }, { time: 2, properties: b }];
const sides = { x: 200, y: 150, width: 400, height: 300 };

describe('a mask with keys has the shape that was named', () => {
  const animated = async (args: Any) => { const app = studio(); const reply = await run(codeGenerator.generateApplyAnimatedMask({ itemId: 'r', ...args } as never), app); return { ...app.made[0], reply }; };

  it('by its own name, by the preset it stands for, or a rectangle', async () => {
    const keys = grow({ scale: 0.3 }, { scale: 1 });
    for (const shape of MaskTypeSchema.options) expect((await animated({ maskType: shape, keyframes: keys })).shape).toBe(shape);
    expect((await animated({ preset: 'iris', keyframes: grow({ radius: 0 }, { radius: 300 }) })).shape).toBe('circle');
    expect((await animated({ preset: 'heart', keyframes: keys })).shape).toBe('heart');
    expect((await animated({ preset: 'star', maskType: 'hexagon', keyframes: keys })).shape).toBe('hexagon');
    expect((await animated({ preset: 'wipeLeft', keyframes: grow(sides, sides) })).shape).toBe('rectangle');
    // Keys of a box draw a box, whatever the preset is.
    expect((await animated({ preset: 'iris', keyframes: grow(sides, sides) })).shape).toBe('rectangle');
    expect((await animated({ maskType: 'heart', keyframes: keys })).reply).toMatchObject({ success: true, maskType: 'heart' });
  });

  it('without keys a preset is a preset', async () => {
    expect(await animated({ preset: 'iris' })).toMatchObject({ preset: 'iris', reply: { success: true, preset: 'iris' } });
  });

  it('a rounded one keyed by its sides keeps its corners, through all three tools', async () => {
    const keys = grow({ x: 100, y: 100, width: 200, height: 200 }, sides);
    const custom = studio(), batch = studio();
    await run(codeGenerator.generateApplyCustomMask({ itemId: 'r', maskType: 'rounded', keyframes: keys } as never), custom);
    await run(codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'apply_mask', itemId: 'r', maskType: 'rounded', keyframes: keys }] } as never), batch);
    for (const made of [await animated({ maskType: 'rounded', keyframes: keys }), custom.made[0], batch.made[0]]) {
      expect(made.shape).toBe('rounded');
      expect(made.keys.at(-1).time).toBe(2);
      expect(made.keys.at(-1).properties.pathSegments).toHaveLength(8);
    }
  });

  it('sides and scale together both count, on a rounded and on a plain one', async () => {
    for (const maskType of ['rounded', 'rectangle']) {
      const { keys } = await animated({ maskType, keyframes: grow({ ...sides, scale: 1 }, { ...sides, scale: 0.5 }) });
      const wide = (k: Any) => Math.max(...k.properties.pathSegments.map((s: Any) => s.point[0])) - Math.min(...k.properties.pathSegments.map((s: Any) => s.point[0]));
      expect([wide(keys[0]), wide(keys.at(-1))]).toEqual([400, 200]);
    }
    // A plain rectangle keyed by its sides alone is the studio's own business.
    expect((await animated({ maskType: 'rectangle', keyframes: grow(sides, sides) })).keys).toEqual(grow(sides, sides));
  });
});

describe('a shape without keys', () => {
  it('is refused with the keys that open it, before the item is touched, and one that opens by itself is not', async () => {
    const touched = new Proxy({}, { get: () => { throw new Error('the item was touched'); } });
    const alone = (maskType: string): Any => run(codeGenerator.generateApplyAnimatedMask({ itemId: 'r', maskType } as never), touched);
    for (const maskType of MaskTypeSchema.options.filter((t) => t !== 'star' && t !== 'heart')) {
      const r = await alone(maskType);
      expect(r).toMatchObject({ success: false, itemId: 'r' });
      expect(r.error).toContain(`'${maskType}' needs keyframes`);
      expect(r.error).toContain('properties: { scale: 0.01 }');
    }
    for (const maskType of ['star', 'heart']) await expect(alone(maskType)).rejects.toThrow('the item was touched');
    const op = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'apply_mask', itemId: 'r', maskType: 'circle' }] } as never);
    expect(op).toContain("'circle' needs keyframes");
    expect(op).not.toContain('app.applyAnimatedMask(');
  });
});

describe('one list says what the keys of a mask change', () => {
  const manual = (name: string) => PINEPAPER_TOOLS.find((t) => t.name === name)!;

  it('the table has a row for every shape there is, and is the list', async () => {
    expect(Object.keys(MASK_KEYS).sort()).toEqual([...MaskTypeSchema.options].sort());
    const table = await run(codeGenerator.generateGetAnimatableProperties(), {});
    expect(table).toEqual(JSON.parse(JSON.stringify(MASK_KEYS)));
  });

  it('the manuals and the warning about a mask that stands still are made from it', () => {
    for (const name of ['pinepaper_apply_animated_mask', 'pinepaper_apply_custom_mask']) expect(manual(name).description).toContain(MASK_KEYS_SENTENCE);
    expect(GUIDES.find((g) => g.uri === 'pinepaper://docs/masks')!.text).toContain(MASK_KEYS_SENTENCE);
    expect(codeGenerator.generateApplyCustomMask({ itemId: 'r', maskType: 'star', keyframes: grow({ scale: 0 }, { scale: 1 }) } as never)).toContain(MASK_KEYS_SENTENCE);
    // Each shape is named with what moves it: the sides, a radius, or its scale.
    const [bySides, byRadius] = [/^(.*?) take x, y, width and height/.exec(MASK_KEYS_SENTENCE)![1]!, /a '(\w+)' takes radius/.exec(MASK_KEYS_SENTENCE)![1]!];
    for (const [shape, { properties }] of Object.entries(MASK_KEYS)) {
      expect(bySides.includes(`'${shape}'`)).toBe(properties.includes('width'));
      expect(byRadius === shape).toBe(properties.includes('radius'));
      expect(properties).toContain('scale');
    }
  });
});
