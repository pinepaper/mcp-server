/**
 * pinepaper_add_relation takes an item's name, as modify and keyframe_animate do. Measured on production 2026-11-29:
 * add_relation { sourceId: 'tail', targetId: 'hub' } on two items so named answered "are not items on the canvas".
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

const studio = (names: Record<string, string>) => {
  const entries = Object.entries(names).map(([id, name]) => ({ id, item: { name, data: { name } } }));
  const added: unknown[][] = [];
  const app = {
    _isKnownRelationEndpoint: (id: string) => id in names || id === 'camera',
    itemRegistry: { getAll: () => entries },
    addRelation: (...a: unknown[]) => { added.push(a); return true; },
    historyManager: { saveState() {} },
  };
  return { app, added };
};
const run = (args: Record<string, unknown>, app: unknown) => {
  const code = codeGenerator.generateAddRelation({ relationType: 'follows', params: {}, ...args } as never);
  return new Function('app', 'return ' + code.replace(/^(\s*\/\/[^\n]*\n)+/, '').replace(/;\s*$/, ''))(app);
};

describe('add_relation endpoints by name', () => {
  it('a name held by one item becomes its id, and the reply says which', () => {
    const s = studio({ item_1: 'hub', item_2: 'tail' });
    const r = run({ sourceId: 'tail', targetId: 'hub' }, s.app);
    expect(r.success).toBe(true);
    expect(s.added[0].slice(0, 2)).toEqual(['item_2', 'item_1']);
    expect(r).toMatchObject({ sourceId: 'item_2', targetId: 'item_1', resolvedNames: { item_2: 'tail', item_1: 'hub' } });
  });
  it('an id is used as it is, and wins over a name', () => {
    const s = studio({ item_1: 'item_2', item_2: 'tail' });
    const r = run({ sourceId: 'item_2', targetId: 'item_1' }, s.app);
    expect(s.added[0].slice(0, 2)).toEqual(['item_2', 'item_1']);
    expect(r.resolvedNames).toBeUndefined();
  });
  it('a name several items hold is refused by count', () => {
    const s = studio({ item_1: 'dot', item_2: 'dot', item_3: 'hub' });
    const r = run({ sourceId: 'dot', targetId: 'hub' }, s.app);
    expect(r.success).toBe(false);
    expect(r.error).toContain('"dot" is the name of 2 items');
    expect(s.added).toHaveLength(0);
  });
  it('an unknown endpoint is still refused', () => {
    const s = studio({ item_1: 'hub' });
    const r = run({ sourceId: 'nobody', targetId: 'hub' }, s.app);
    expect(r.success).toBe(false);
    expect(r.error).toContain('"nobody" is not an item');
  });
});

describe('remove_relation and query_relations by name (they answered success / an empty list for a name)', () => {
  const world = () => {
    const entries = [{ id: 'item_1', item: { name: 'hub', data: {} } }, { id: 'item_2', item: { name: 'tail', data: {} } }];
    const rels: Record<string, Array<{ relation: string; target: string; params: object }>> = { item_2: [{ relation: 'follows', target: 'item_1', params: {} }] };
    const app = {
      itemRegistry: { getAll: () => entries },
      getRelations: (id: string, type?: string) => (rels[id] ?? []).filter((r) => !type || r.relation === type),
      removeRelation: (s: string, t: string, type?: string) => { rels[s] = (rels[s] ?? []).filter((r) => !(r.target === t && (!type || r.relation === type))); },
      queryByRelationTarget: (id: string) => Object.entries(rels).flatMap(([src, list]) => list.filter((r) => r.target === id).map((r) => ({ itemId: src, relation: r.relation, params: r.params }))),
      historyManager: { saveState() {} },
    };
    return { app, rels };
  };
  // These emitters end in an expression statement; the last one is the reply.
  const run = (code: string, app: unknown) => {
    const body = code.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n').trim().replace(/;\s*$/, '');
    const at = body.lastIndexOf('\n(');
    return new Function('app', `${body.slice(0, at)}\nreturn ${body.slice(at + 1)};`)(app);
  };

  it('remove by name removes the relation and says how many', () => {
    const w = world();
    const r = run(codeGenerator.generateRemoveRelation('tail', 'hub', 'follows' as never), w.app);
    expect(r).toMatchObject({ success: true, sourceId: 'item_2', targetId: 'item_1', removed: 1 });
    expect(w.rels.item_2).toHaveLength(0);
  });
  it('a pair with no relation between them is an error, not a success', () => {
    const w = world();
    const r = run(codeGenerator.generateRemoveRelation('hub', 'tail'), w.app);
    expect(r.success).toBe(false);
    expect(r.error).toContain('nothing was removed');
  });
  it('query by name reads the item, outgoing and incoming', () => {
    const w = world();
    const out = run(codeGenerator.generateQueryRelations('tail'), w.app);
    expect(out.relations).toEqual([{ sourceId: 'item_2', targetId: 'item_1', relationType: 'follows', params: {} }]);
    const inc = run(codeGenerator.generateQueryRelations('hub', undefined, 'incoming'), w.app);
    expect(inc.relations).toEqual([{ sourceId: 'item_2', targetId: 'item_1', relationType: 'follows', params: {} }]);
  });
});
