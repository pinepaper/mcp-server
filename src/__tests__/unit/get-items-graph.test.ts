/**
 * pinepaper_get_items graph: true — the scene as a graph in one call (tracks, edges with targets and params,
 * patterns). The plain list said only that an item had an animation and which relation types it held; keyframes were
 * not readable through any tool.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { GetItemsInputSchema } from '../../types/schemas.js';

const scene = () => {
  const entries = [
    { id: 'item_1', type: 'circle', item: { className: 'Path', position: { x: 10, y: 20 }, scaling: { x: 1, y: 1 }, name: 'hub',
      data: { keyframes: [{ time: 0, easing: 'linear', properties: { x: 10 } }, { time: 2, easing: 'easeOutCubic', properties: { x: 500 } }] } } },
    { id: 'item_2', type: 'circle', item: { className: 'Path', position: { x: 0, y: 0 }, scaling: { x: 1, y: 1 }, data: { animationType: 'pulse', animationSpeed: 1.5 } } },
  ];
  const rels: Record<string, unknown[]> = { item_2: [{ relation: 'follows', target: 'item_1', params: { smoothing: 0.2, _itemRegistry: {}, _startTime: 5, onTick() {} } }] };
  const app = { itemRegistry: { getAll: () => entries }, getRelations: (id: string) => rels[id] ?? [], listPatterns: () => [{ id: 'wave', kind: 'phase_wave', members: ['item_1', 'item_2'] }] };
  return { app };
};
const run = (code: string, app: unknown) => new Function('app', `${code.replace(/\(\{ items[^\n]*\}\);\s*$/, (m) => 'return ' + m)}`)(app);

describe('get_items graph', () => {
  it('returns tracks, edges with targets and public params, and patterns', () => {
    const r = run(codeGenerator.generateGetItems(undefined, true), scene().app);
    const [hub, follower] = r.items;
    expect(hub.keyframes).toEqual([{ time: 0, properties: { x: 10 } }, { time: 2, easing: 'easeOutCubic', properties: { x: 500 } }]);
    expect(hub.edges).toEqual([]);
    expect(follower.animation).toEqual({ type: 'pulse', speed: 1.5 });
    expect(follower.edges).toEqual([{ type: 'follows', to: 'item_1', params: { smoothing: 0.2 } }]);
    expect(follower.relations).toBeUndefined();
    expect(r.patterns).toEqual([{ id: 'wave', kind: 'phase_wave', members: ['item_1', 'item_2'] }]);
    expect(r.graph).toEqual({ items: 2, edges: 1, tracks: 1, patterns: 1 });
  });
  it('a studio with no pattern list answers an empty list, not an error', () => {
    const { app } = scene();
    delete (app as Record<string, unknown>).listPatterns;
    expect(run(codeGenerator.generateGetItems(undefined, true), app).patterns).toEqual([]);
  });
  it('the plain list is unchanged', () => {
    const r = run(codeGenerator.generateGetItems(), scene().app);
    expect(r.items[1].relations).toEqual(['follows']);
    expect(r.items[0].keyframes).toBeUndefined();
    expect(r.graph).toBeUndefined();
  });
  it('graph is a boolean of the schema', () => {
    expect(GetItemsInputSchema.safeParse({ graph: true }).success).toBe(true);
  });
});
