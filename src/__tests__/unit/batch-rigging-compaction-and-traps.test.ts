import { describe, expect, it } from 'bun:test';
import { findBadItemRefs } from '../../cli/batch-refs.js';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { detectBatchRelationOptionViolations } from '../../ontology/hints.js';
import { handleToolCall } from '../../tools/handlers.js';
import { codeGenerator } from '../../types/code-generator.js';

describe('batch normalizer traps and scoped rigging aliases', () => {
  it('maps numeric from/to to startTime/endTime on ribbon_trail (passing preflight) while keeping string "0" as source/target IDs', () => {
    const out = normalizeBatchOperationNames({
      operations: [
        { type: 'rel', relationType: 'ribbon_trail', sourceId: 'socket_a', from: 0.25, to: 1.75 },
        { type: 'rel', relationType: 'ribbon_trail', sourceId: 'socket_b', relationOptions: { from: 0.5, to: 2.0 } },
        { type: 'rel', relationType: 'attached_to', from: '0', to: 'anchor_b' },
      ],
    });
    const ops = out.args.operations as Array<Record<string, any>>;
    expect(ops[0].relationOptions?.startTime).toBe(0.25);
    expect(ops[0].relationOptions?.endTime).toBe(1.75);
    expect(ops[0].from).toBeUndefined();
    expect(ops[0].to).toBeUndefined();
    expect(ops[1].relationOptions?.startTime).toBe(0.5);
    expect(ops[1].relationOptions?.endTime).toBe(2.0);
    expect(ops[1].relationOptions?.from).toBeUndefined();
    expect(ops[1].relationOptions?.to).toBeUndefined();
    expect(ops[2].sourceId).toBe('0');
    expect(ops[2].targetId).toBe('anchor_b');
    expect(detectBatchRelationOptionViolations(ops)).toEqual([]);
  });

  it('copies zIndex/anchor/pivot and normalizes flat keyframes on create(image) and import_image', () => {
    const out = normalizeBatchOperationNames({
      operations: [
        {
          type: 'create',
          itemType: 'image',
          url: 'https://example.com/a.png',
          zIndex: 5,
          anchor: 'top-left',
          pivot: 'center',
          keyframes: [{ t: 0, opacity: 0 }, { t: 1, opacity: 1 }],
        },
        {
          type: 'import_image',
          url: 'https://example.com/b.png',
          keys: [{ t: 0, x: 10 }, { t: 1, x: 50 }],
        },
      ],
    });
    const ops = out.args.operations as Array<Record<string, any>>;
    expect(ops[0].type).toBe('import_image');
    expect(ops[0].zIndex).toBe(5);
    expect(ops[0].anchor).toBe('top-left');
    expect(ops[0].pivot).toBe('center');
    expect(ops[0].keyframes[0]).toEqual({ time: 0, properties: { opacity: 0 } });
    expect(ops[1].keyframes[1]).toEqual({ time: 1, properties: { x: 50 } });
  });

  it('scopes rigging aliases strictly to rigging ops without colliding with non-rigging target/parent', () => {
    const out = normalizeBatchOperationNames({
      operations: [
        { type: 'rigging', action: 'add_bone', skeleton: '$sk0', parent: 'spine', name: 'armL' },
        { type: 'rigging', action: 'plants_on', skeleton: '$sk0', bone: 'shinL', target: '$0' },
        { type: 'rigging', action: 'move_root', skeleton: '$sk0', keys: [{ t: 0, x: 100, y: 200 }] },
        { type: 'modify', target: 'badge', parent: 'group_1', opacity: 0.8 },
      ],
    });
    const ops = out.args.operations as Array<Record<string, any>>;
    expect(ops[0].skeletonId).toBe('$sk0');
    expect(ops[0].parentBoneId).toBe('spine');
    expect(ops[1].boneId).toBe('shinL');
    expect(ops[1].targetItemId).toBe('$0');
    expect(ops[2].keyframes).toEqual([{ t: 0, x: 100, y: 200 }]);
    expect(ops[3].itemId).toBe('badge');
    expect(ops[3].targetItemId).toBeUndefined();
    expect(ops[3].properties.parent).toBe('group_1');
    expect(ops[3].properties.parentBoneId).toBeUndefined();
    expect(ops[3].parentBoneId).toBeUndefined();
  });
});

describe('offline batch ref validation', () => {
  it('flags out-of-range targetItemId $N and out-of-range $skN skeleton refs', () => {
    const bad = findBadItemRefs([
      { type: 'rigging', action: 'add_bone', skeletonId: '$sk0', name: 'spine' },
      { type: 'rigging', action: 'create_skeleton', name: 'figure_a' },
      { type: 'rigging', action: 'plants_on', skeletonId: '$sk0', boneId: 'shinL', targetItemId: '$0' },
      { type: 'rigging', action: 'reaches_for', skeletonId: '$sk1', boneId: 'handR', targetItemId: '$0' },
    ]);
    expect(bad.map((b) => b.path)).toEqual([
      'operations[0].skeletonId',
      'operations[2].targetItemId',
      'operations[3].targetItemId',
      'operations[3].skeletonId',
    ]);
  });
});

describe('atomic clearCanvas and rigging reply compaction', () => {
  it('does not clear or execute in browser when preflight rejects an invalid batch', async () => {
    let calls = 0;
    const controller = {
      connected: true,
      executeCode: async () => {
        calls++;
        return { success: true, result: { success: true, itemIds: [], results: [] } };
      },
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        clearCanvas: true,
        operations: [{ type: 'rigging', action: 'add_bone', skeletonId: '$sk0', name: 'spine' }],
      },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller as never, staleBuildChecked: true } as never,
    );
    expect(res.isError).toBe(true);
    expect(calls).toBe(0);
  });

  it('executes clearCanvas + batch in one executeCode call and compacts rigging echoes while preserving IDs and messages', async () => {
    const executedCodes: string[] = [];
    const rawResults = [
      { index: 0, success: true, result: { success: true, action: 'create_skeleton', skeletonId: 'skeleton_1', ref: '$sk0' } },
      { index: 1, success: true, result: { success: true, action: 'add_bone', skeletonId: 'skeleton_1', boneId: 'bone_1', name: 'spine' } },
      { index: 2, success: true, result: { success: true, action: 'add_bone', skeletonId: 'skeleton_1', boneId: 'bone_2', name: 'armL' } },
      { index: 3, success: true, result: { success: true, action: 'render_limbs', skeletonId: 'skeleton_1', count: 6, sockets: { armL: 'fig_armL_tip' } } },
      { index: 4, success: true, result: { success: true, action: 'plants_on', skeletonId: 'skeleton_1', chainId: 'ik_1', targetItemId: 'item_1' } },
      { index: 5, success: true, result: { success: true, action: 'save_pose', skeletonId: 'skeleton_1', poseId: 'pose_1' } },
      { index: 6, success: true, result: { success: true, action: 'save_shape_key', skeletonId: 'skeleton_1', shapeKeyId: 'sk_1' } },
      { index: 7, success: true, result: { success: true, message: 'explicit caller message kept' } },
    ];
    const controller = {
      connected: true,
      executeCode: async (code: string) => {
        executedCodes.push(code);
        return { success: true, result: { success: true, itemIds: [], failedCount: 0, results: rawResults } };
      },
    };
    const ops = [
      { type: 'rigging', action: 'create_skeleton', name: 'fig' },
      { type: 'rigging', action: 'add_bone', skeletonId: '$sk0', name: 'spine' },
    ];
    const compactRes = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { clearCanvas: true, operations: ops },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller as never, staleBuildChecked: true } as never,
    );
    expect(compactRes.isError).toBeFalsy();
    const batchCalls = executedCodes.filter((c) => c.includes('// Batch execute'));
    expect(batchCalls).toHaveLength(1);
    expect(batchCalls[0]).toContain('app.clearCanvas()');

    const text = (compactRes.content?.[0] as { text: string }).text;
    const parsed = JSON.parse(text).result;
    expect(parsed.resultsOmitted).toBe(7);
    expect(parsed.results).toHaveLength(1);
    expect(parsed.results[0].result.message).toBe('explicit caller message kept');
    expect(parsed.rigging).toEqual({
      skeletons: [{ ref: '$sk0', skeletonId: 'skeleton_1', sockets: { armL: 'fig_armL_tip' } }],
      bones: { skeleton_1: { spine: 'bone_1', armL: 'bone_2' } },
      chains: [{ skeletonId: 'skeleton_1', chainId: 'ik_1', targetItemId: 'item_1' }],
      poses: [{ skeletonId: 'skeleton_1', poseId: 'pose_1' }],
      shapeKeys: [{ skeletonId: 'skeleton_1', shapeKeyId: 'sk_1' }],
    });

    // verbose: true returns every entry uncompacted.
    const verboseRes = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: ops, verbose: true },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller as never, staleBuildChecked: true } as never,
    );
    const vParsed = JSON.parse((verboseRes.content?.[0] as { text: string }).text).result;
    expect(vParsed.results).toHaveLength(8);
    expect(vParsed.rigging).toBeUndefined();

    // Direct codegen emits clearCanvas inline.
    const code = codeGenerator.generateAgentBatchExecute({ clearCanvas: true, operations: ops });
    expect(code).toContain('app.clearCanvas()');
  });
});
