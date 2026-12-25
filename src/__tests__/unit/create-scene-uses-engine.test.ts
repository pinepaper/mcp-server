/**
 * create_scene builds its items through app.create, not its own shapes.
 *
 * A per-type switch of raw Paper constructors would be a parallel
 * implementation of app.create: every type it does not name (ellipse,
 * triangle, polygon, path, line, arc) falls to a default shape, and every
 * property it does not name is dropped. Going through app.create keeps
 * create_scene and agent_batch_execute drawing the same thing for the same
 * values, e.g. an ellipse's width/height.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { SceneItemSchema, SceneRelationSchema, ItemTypeSchema, RelationTypeSchema } from '../../types/schemas.js';

const scene = (extra: Record<string, unknown>): string =>
  codeGenerator.generateCreateScene({ items: [], ...extra } as never);

describe('create_scene builds through the engine, not beside it', () => {
  it('calls app.create for every type', () => {
    for (const t of ['ellipse', 'triangle', 'polygon', 'heart', 'speech-bubble']) {
      const code = scene({ items: [{ name: 'x', itemType: t, position: { x: 1, y: 2 } }] });
      expect(code, t).toContain(`app.create("${t}"`);
    }
  });

  it('emits no hand-rolled Paper constructors', () => {
    const code = scene({ items: [{ name: 'x', itemType: 'ellipse', position: { x: 1, y: 2 } }] });
    expect(code).not.toContain('new paper.Path.Circle');
    expect(code).not.toContain('new paper.Path.Rectangle({');
  });

  it('carries every property of an item through to app.create', () => {
    const code = scene({
      items: [{ name: 'e', itemType: 'ellipse', position: { x: 10, y: 20 }, properties: { width: 300, height: 90 } }],
    });
    expect(code).toContain('"width": 300');
    expect(code).toContain('"height": 90');
  });

  it('names a type the engine refuses instead of drawing something else', () => {
    // A fallback shape for anything unrecognised would turn a wrong type into
    // a plausible picture and a reported success.
    const code = scene({ items: [{ name: 'x', itemType: 'circle', position: { x: 1, y: 2 } }] });
    expect(code).toContain('the studio made nothing for type');
  });

  it('takes the registry id create already minted', () => {
    const code = scene({ items: [{ name: 'x', itemType: 'circle', position: { x: 1, y: 2 } }] });
    expect(code).toContain('item.data.registryId');
    expect(code).not.toContain('app.registerItem(');
  });
});

describe('create_scene accepts what the engine accepts', () => {
  it('takes every item type, not a subset of ten', () => {
    expect(SceneItemSchema.shape.itemType.options.length).toBe(ItemTypeSchema.options.length);
    expect(() => SceneItemSchema.parse({ name: 'a', itemType: 'heart' })).not.toThrow();
  });

  it('takes every relation type the catalogue documents', () => {
    // The docs listed ~90 and this accepted 8, so following the catalogue —
    // grows_from, say — failed validation before the call was made.
    expect(SceneRelationSchema.shape.type.options.length).toBe(RelationTypeSchema.options.length);
    expect(() => SceneRelationSchema.parse({ source: 'a', target: 'b', type: 'grows_from' })).not.toThrow();
  });
});

describe('a scene animation can start late', () => {
  it('maps startTime to the animationDelay the engine reads', () => {
    const code = codeGenerator.generateCreateScene({
      items: [{ name: 'e', itemType: 'circle', position: { x: 1, y: 2 } }],
      animations: [{ target: 'e', type: 'pulse', startTime: 2.5 }],
    } as never);
    expect(code).toContain('animationDelay: 2.5');
  });

  it('says nothing about delay when none was asked for', () => {
    const code = codeGenerator.generateCreateScene({
      items: [{ name: 'e', itemType: 'circle', position: { x: 1, y: 2 } }],
      animations: [{ target: 'e', type: 'pulse' }],
    } as never);
    // Comments stripped: the emitted code EXPLAINS the startTime mapping and
    // names animationDelay in prose, which satisfies a naive search.
    const executable = code.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    expect(executable).not.toContain('animationDelay');
  });
});
