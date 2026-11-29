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
