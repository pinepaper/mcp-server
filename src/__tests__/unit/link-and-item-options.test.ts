/**
 * A relation that names further items in its options, and the link macro built on one.
 *
 * The stub looks items up as the studio does: getItemById takes a name or an id, the relation registry an id only.
 * That difference is the fault these tests hold: a name stored as written binds, reports success and moves nothing.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator as gen } from '../../types/code-generator.js';
import { expandBatchMacros } from '../../tools/batch-macros.js';
import { findBadItemRefs } from '../../cli/batch-refs.js';

type Op = Record<string, unknown>;
type Rule = { priority: number; compute(ctx: unknown): { stretch: number } | undefined };

async function run(operations: Op[]) {
  const items = new Map<string, { data: Record<string, unknown>; position: { x: number; y: number }; pivot?: { x: number; y: number }; bringToFront(): void }>();
  const relations: Array<{ source: unknown; target: unknown; type: string; opts: Record<string, unknown> }> = [];
  const rules = new Map<string, Rule>();
  const all = () => [...items.entries()].map(([id, item]) => ({ id, item }));
  const named = (s: string) => [...items.values()].filter((i) => i.data.name === s);
  const app = {
    create(_type: string, params: Record<string, unknown>) {
      const id = `item_${items.size + 1}`;
      const pts = (params.segments as number[][] | undefined) ?? [[0, 0]];
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
      const left = Math.min(...xs);
      const item = {
        data: { registryId: id, name: params.name }, position: { x: 0, y: 0 }, bringToFront() {}, pivot: undefined as { x: number; y: number } | undefined,
        bounds: { left, center: { x: (left + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 } },
        matrix: { inverseTransform: (p: unknown) => p },
      };
      items.set(id, item);
      return item;
    },
    itemRegistry: { get: (id: string) => (items.has(id) ? { item: items.get(id) } : undefined), getItem: (id: string) => items.get(id), getAll: all },
    getItemById: (s: string) => items.get(s) ?? named(s)[0] ?? null,
    getItemsByName: named,
    registerRelationRule(name: string, rule: Rule) { rules.set(name, rule); },
    addRelation(s: { data: Op }, t: { data: Op } | null, type: string, opts: Op) {
      relations.push({ source: s.data.registryId, target: t && t.data.registryId, type, opts });
      return true;
    },
    historyManager: { saveState() {} },
  };
  const code = gen.generateAgentBatchExecute({ operations: expandBatchMacros(operations as never) } as never);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const reply = await new Function('app', 'window', 'paper', `return ${code.slice(code.indexOf('(async function'))}`)(app, { app }, { Point: class { constructor(public x: number, public y: number) {} } });
  return { reply: reply as { success?: boolean; failedCount?: number }, relations, rules, items };
}

const dot = (name: string, x: number, y: number): Op => ({ type: 'create', itemType: 'circle', position: [x, y], properties: { radius: 5, name } });

describe('items named in relation options', () => {
  it('stores the registry id for a name and for $N', async () => {
    for (const other of ['b', '$1']) {
      const { relations } = await run([dot('a', 0, 0), dot('b', 100, 0), dot('m', 9, 9),
        { type: 'relation', sourceId: 'm', targetId: 'a', relationType: 'is_midpoint_of', relationOptions: { other } }]);
      expect(relations[0].opts.other).toBe('item_2');
    }
  });

  it('resolves every entry of a list', async () => {
    const { relations } = await run([dot('a', 0, 0), dot('b', 1, 0), dot('c', 2, 0), dot('m', 9, 9),
      { type: 'relation', sourceId: 'm', targetId: 'a', relationType: 'is_centroid_of', relationOptions: { others: ['b', '$2'] } }]);
    expect(relations[0].opts.others).toEqual(['item_2', 'item_3']);
  });

  it('binds nothing when the named item does not exist, or none is named', async () => {
    for (const relationOptions of [{ other: 'nobody' }, {}]) {
      const { relations, reply } = await run([dot('a', 0, 0), dot('m', 9, 9),
        { type: 'relation', sourceId: 'm', targetId: 'a', relationType: 'is_midpoint_of', relationOptions }]);
      expect(relations).toHaveLength(0);
      expect(reply.success === false || (reply.failedCount ?? 0) > 0).toBe(true);
    }
  });

  it('reports an out-of-range $N before the studio is asked', () => {
    const bad = findBadItemRefs([dot('a', 0, 0), dot('m', 9, 9),
      { type: 'relation', sourceId: 'm', targetId: 'a', relationType: 'is_midpoint_of', relationOptions: { other: '$7' } }] as never);
    expect(bad.map((b) => b.path)).toEqual(['operations[2].relationOptions.other']);
  });

  it('resolves a name through the single-relation tool too', () => {
    const code = gen.generateAddRelation({ sourceId: 'm', targetId: 'a', relationType: 'is_midpoint_of', params: { other: 'b' } } as never);
    expect(code).toMatch(/"other": __must\(/);
    expect(gen.generateAddRelation({ sourceId: 'm', targetId: 'a', relationType: 'is_midpoint_of', params: {} } as never)).toContain('success: false');
  });
});

describe('link', () => {
  const link = (o: Op = {}): Op => ({ type: 'link', from: 'a', to: 'b', name: 'bar', ...o });

  it('is a bar and three relations, with no keyframes', async () => {
    const { relations } = await run([dot('a', 0, 0), dot('b', 100, 0), link()]);
    expect(relations.map((r) => [r.source, r.target, r.type])).toEqual([['item_3', 'item_2', 'link_length'], ['item_3', 'item_1', 'lies_on_line'], ['item_3', 'item_2', 'points_at']]);
    expect(relations[0].opts).toMatchObject({ other: 'item_1', rest: 100 });
    expect(relations[1].opts).toMatchObject({ other: 'item_2', t: 0.5 });
  });

  it('takes its length from where the two items were created, and takes one slot', () => {
    const ops = expandBatchMacros([dot('a', 0, 0), dot('b', 30, 40), link({ thickness: 10 }), dot('c', 0, 0), { type: 'delete', itemId: '$3' }] as never) as Op[];
    const xs = ((ops[2].properties as Op).segments as number[][]).map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(60, 1); // 50 between centres, a 5 px cap at each end
    expect(findBadItemRefs([dot('a', 0, 0), dot('b', 30, 40), link(), dot('c', 0, 0), { type: 'delete', itemId: '$3' }] as never)).toEqual([]);
  });

  it('turns a tapered bar about the middle of its two joints, not of its bounds', async () => {
    for (const thickness of [[18, 190], [40, 20], [8, 8]]) {
      const { items, relations } = await run([dot('a', 100, 50), dot('b', 300, 50), link({ thickness })]);
      const pivot = items.get('item_3')!.pivot!;
      expect(pivot.x).toBeCloseTo(200, 1);
      expect(pivot.y).toBeCloseTo(50, 1);
      expect(relations[1].opts.t).toBe(0.5);
    }
  });

  it('grows and shrinks with the distance between its items, after they have moved', async () => {
    const { rules, items } = await run([dot('a', 0, 0), dot('b', 100, 0), link()]);
    const rule = rules.get('link_length')!;
    items.get('item_1')!.position = { x: 0, y: 0 };
    const at = (x: number, y: number) => rule.compute({ params: { other: 'item_1', rest: 100 }, toPosition: { x, y }, itemRegistry: { get: (id: string) => ({ item: items.get(id) }) } });
    expect(at(100, 0)).toEqual({ stretch: 1 });
    expect(at(0, 250)).toEqual({ stretch: 2.5 });
    expect(rule.compute({ params: { other: 'gone', rest: 100 }, toPosition: { x: 1, y: 1 }, itemRegistry: { get: () => undefined } })).toBeUndefined();
    expect(rule.priority).toBeGreaterThan(0);
  });

  it('refuses what it cannot build', () => {
    const make = (l: Op) => () => expandBatchMacros([dot('a', 0, 0), dot('b', 100, 0), l] as never);
    expect(make(link({ to: 'a' }))).toThrow(/joins two items/);
    expect(make(link({ to: 'elsewhere' }))).toThrow(/length/);
    expect(make(link({ thickness: 0 }))).toThrow(/thickness/);
    expect(make(link({ color: 'red' }))).toThrow(/color is not read here/);
  });
});
