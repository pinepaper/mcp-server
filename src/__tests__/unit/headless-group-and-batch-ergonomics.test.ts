import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { handleToolCall } from '../../tools/handlers.js';

function makePoint(x: number, y: number) {
  return { x, y, clone: () => makePoint(x, y) };
}

function makeHeadlessStudio() {
  let next = 1;
  const items = new Map<string, Record<string, any>>();
  const removed: unknown[] = [];
  const rootLayer = {
    children: [] as Record<string, any>[],
    addChild(el: Record<string, any>) {
      if (el.parent && Array.isArray(el.parent.children)) {
        el.parent.children = el.parent.children.filter((c: unknown) => c !== el);
      }
      el.parent = rootLayer;
      rootLayer.children.push(el);
    },
  };
  const makeItem = (kind: string, name?: string, x = 0, y = 0) => {
    const id = `item_${next++}`;
    const it: Record<string, any> = {
      data: { registryId: id, ...(kind === 'group' ? { isUserGroup: true, groupId: `group_${next}`, groupName: name } : {}) },
      parent: rootLayer,
      children: [] as Record<string, any>[],
      position: makePoint(x, y),
      addChild(el: Record<string, any>) {
        if (el.parent && Array.isArray(el.parent.children)) {
          el.parent.children = el.parent.children.filter((c: unknown) => c !== el);
        }
        el.parent = it;
        it.children.push(el);
      },
      remove() {
        if (it.parent && Array.isArray(it.parent.children)) {
          it.parent.children = it.parent.children.filter((c: unknown) => c !== it);
        }
        removed.push(id);
      },
    };
    rootLayer.children.push(it);
    items.set(id, it);
    return it;
  };
  const a = makeItem('shape', 'a', 120, 240);
  const b = makeItem('shape', 'b', 320, 240);
  const app = {
    textItemGroup: rootLayer,
    getItemById: (id: string) => items.get(id) ?? null,
    createGroupItem: ({ name }: { name?: string }) => makeItem('group', name, 0, 0),
    itemRegistry: { remove: (it: Record<string, any>) => removed.push(it.data?.registryId) },
    historyManager: { saveState() {} },
  };
  return { app, a, b, rootLayer, items, removed };
}

describe('headless group/ungroup fallback', () => {
  it('groups and ungroups via app.createGroupItem when app.groupManager is absent', () => {
    const s = makeHeadlessStudio();
    const groupCode = codeGenerator.generateGroup({ action: 'group', itemIds: [s.a.data.registryId, s.b.data.registryId], groupName: 'rig' }).replace(/^\/\/.*\n/, '').replace(/;\s*$/, '');
    const gRes = new Function('app', `return ${groupCode}`)(s.app);
    expect(gRes.success).toBe(true);
    expect(gRes.groupName).toBe('rig');
    expect(gRes.itemCount).toBe(2);
    expect(s.a.data.isGroupChild).toBe(true);
    expect(s.b.data.isGroupChild).toBe(true);
    expect(s.a.position.x).toBe(120);
    expect(s.b.position.x).toBe(320);

    const ungroupCode = codeGenerator.generateGroup({ action: 'ungroup', groupId: gRes.groupId }).replace(/^\/\/.*\n/, '').replace(/;\s*$/, '');
    const uRes = new Function('app', `return ${ungroupCode}`)(s.app);
    expect(uRes.success).toBe(true);
    expect(uRes.ungrouped).toBe(true);
    expect(s.a.parent).toBe(s.rootLayer);
    expect(s.b.parent).toBe(s.rootLayer);
    expect(s.a.data.isGroupChild).toBeUndefined();
    expect(s.a.position.x).toBe(120);
    expect(s.removed).toContain(gRes.groupId);
  });

  it('still reports GroupManager not available when neither groupManager nor createGroupItem exists', () => {
    const groupCode = codeGenerator.generateGroup({ action: 'group', itemIds: ['a'] }).replace(/^\/\/.*\n/, '').replace(/;\s*$/, '');
    const res = new Function('app', `return ${groupCode}`)({});
    expect(res.success).toBe(false);
    expect(res.error).toContain('GroupManager not available');
  });
});

describe('camera_animate batch normalization', () => {
  it('normalizes standalone camera_animate and camera_animates ops to relation(camera_animates)', () => {
    const { args, renamed } = normalizeBatchOperationNames({
      operations: [
        { type: 'camera_animate', keyframes: [{ time: 0, zoom: 1 }, { time: 2, zoom: 1.05 }], duration: 2 },
        { type: 'camera_animates', params: { keyframes: [{ time: 0, zoom: 1.1 }] } },
      ],
    });
    const ops = args.operations as Array<Record<string, any>>;
    expect(ops[0]).toEqual({
      type: 'relation',
      sourceId: 'camera',
      relationType: 'camera_animates',
      relationOptions: { keyframes: [{ time: 0, zoom: 1 }, { time: 2, zoom: 1.05 }], duration: 2 },
    });
    expect(ops[1]).toEqual({
      type: 'relation',
      sourceId: 'camera',
      relationType: 'camera_animates',
      relationOptions: { keyframes: [{ time: 0, zoom: 1.1 }] },
    });
    expect(renamed.length).toBe(2);
  });
});

describe('batch error reply compaction', () => {
  it('strips succeeded ops and truncates long itemIds arrays on failed batch replies', async () => {
    const manyIds = Array.from({ length: 120 }, (_, i) => `item_${i + 1}`);
    const manyResults = [
      ...manyIds.map((id) => ({ success: true, result: { itemId: id, type: 'circle' } })),
      { success: false, error: 'boom on op 121' },
    ];
    const reply = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        operations: [{ type: 'create', itemType: 'circle', position: { x: 10, y: 10 }, properties: { radius: 5 } }],
      },
      {
        executionMode: 'puppeteer',
        executeInBrowser: true,
        browserController: {
          connect: async () => true,
          isConnected: () => true,
          executeCode: async () => ({
            success: true,
            result: {
              success: false,
              error: 'boom on op 121',
              itemIds: manyIds,
              results: manyResults,
            },
          }),
        },
      } as never,
    );
    expect(reply.isError).toBe(true);
    const txt = (reply.content[0] as { text: string }).text;
    expect(txt.length).toBeLessThan(1500);
    const parsed = JSON.parse(txt);
    expect(parsed.error.details.result.resultsOmitted).toBe(120);
    expect(parsed.error.details.result.results).toEqual([{ success: false, error: 'boom on op 121' }]);
    expect(parsed.error.details.result.itemIdsCount).toBe(120);
    expect(parsed.error.details.result.itemIds.length).toBe(9);
  });
});
