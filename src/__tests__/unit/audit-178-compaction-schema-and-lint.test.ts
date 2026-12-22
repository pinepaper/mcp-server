import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectBatchRiggingWarnings, compactRenamedArguments, normalizeBatchOperationNames, renamedArgumentsNote } from '../../tools/batch-op-names.js';
import { buildOcclusionNotice, lintForegroundOverText } from '../../tools/scene-geometry-lint.js';
import { sceneHelpersNote } from '../../tools/server-instructions.js';
import { DIRECT_DESCRIPTIONS, DIRECT_INSTRUCTIONS, DIRECT_TOOL_NAMES, LANE_INSTRUCTIONS, LANE_TOOL_NAMES, LANE_TOOLS, MINIMAL_INSTRUCTIONS, applyLane } from '../../tools/lane.js';
import { COMPACT_DESCRIPTIONS } from '../../tools/compact-descriptions.js';
import { DEFAULT_TOOLKIT, getToolsForToolkit } from '../../tools/toolkits.js';
import { PINEPAPER_TOOLS, getToolsForVerbosity } from '../../tools/definitions.js';
import { handleToolCall } from '../../tools/handlers.js';
import { collectLoadNotes } from '../../cli/commands/check.js';
import { codeGenerator } from '../../types/code-generator.js';
import { OntologyValidator } from '../../ontology/ontology-validator.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../index.js';
import { securityBoundaryNotice } from '../../utils/capabilities.js';

describe('1.7.8 audit fixes: compaction, lane rigging schema, SVG line coords, and geometry lint', () => {
  it('compactRenamedArguments keeps <=16 entries verbatim and collapses large batches losslessly', () => {
    const small = ['operations[0].type "add" → "create"', 'operations[1].t → time'];
    expect(compactRenamedArguments(small)).toEqual(small);

    const many: string[] = ['operations[0].type "size" → "set_canvas_size"'];
    for (let i = 1; i <= 20; i++) {
      for (let k = 0; k < 75; k++) {
        many.push(`operations[${i}].keyframes[${k}].x → properties.x`);
        many.push(`operations[${i}].keyframes[${k}].y → properties.y`);
        many.push(`operations[${i}].keyframes[${k}].rotation → properties.rotation`);
      }
    }
    const compacted = compactRenamedArguments(many);
    expect(compacted).toEqual([
      'operations[0].type "size" → "set_canvas_size"',
      'operations[*].keyframes[*].x → properties.x (1500×)',
      'operations[*].keyframes[*].y → properties.y (1500×)',
      'operations[*].keyframes[*].rotation → properties.rotation (1500×)',
    ]);
    expect(Buffer.byteLength(JSON.stringify(compacted))).toBeLessThan(400);
    const note = renamedArgumentsNote(many);
    expect(note).toContain('operations[*].keyframes[*].x → properties.x (1500×)');
    expect(collectLoadNotes({ translatedArguments: many })).toEqual(
      compacted.map((c) => `The Studio rewrote ${c}`),
    );
  });

  it('compacts a 75-op x 75-keyframe batch reply below 2 KB while keeping verbose:true intact', async () => {
    const ops: Array<Record<string, unknown>> = [{ type: 'size', width: 1280, height: 720 }];
    for (let i = 0; i < 20; i++) {
      ops.push({ type: 'add', itemType: 'rectangle', name: `seg_${i}`, x: 100 + i * 10, y: 300, width: 20, height: 8 });
      const kfs = Array.from({ length: 75 }, (_, k) => ({
        t: Number((k / 15).toFixed(3)),
        x: 100 + i * 10 + k,
        y: 300 + (k % 5),
        rotation: k,
      }));
      ops.push({ type: 'kf', target: `seg_${i}`, keyframes: kfs });
    }
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({ success: true, result: { success: true, itemIds: [], results: [] } }),
    };
    const opts = { executeInBrowser: true, browserController: controller as never, executionMode: 'puppeteer' as const, staleBuildChecked: true };

    const compactRes = await handleToolCall('pinepaper_agent_batch_execute', { operations: ops }, opts);
    const compactText = (compactRes.content?.[0] as { text: string }).text;
    expect(Buffer.byteLength(compactText, 'utf8')).toBeLessThan(2048);
    const parsed = JSON.parse(compactText);
    expect(parsed.translatedArguments.some((s: string) => s.includes('(1500×)'))).toBe(true);

    const verboseRes = await handleToolCall('pinepaper_agent_batch_execute', { operations: ops, verbose: true }, opts);
    const verboseText = (verboseRes.content?.[0] as { text: string }).text;
    const verboseParsed = JSON.parse(verboseText);
    expect(verboseParsed.translatedArguments.length).toBeGreaterThan(4000);
  });

  it('unblocks rigging actions in LANE schema and keeps all wire/skill budgets within caps', () => {
    const actionProp = (LANE_TOOLS.pinepaper_agent_batch_execute.inputSchema as {
      properties: { operations: { items: { properties: { action: { type: string; enum?: string[] } } } } };
    }).properties.operations.items.properties.action;
    expect(actionProp.type).toBe('string');
    expect(actionProp.enum).toBeUndefined();

    const directTools = applyLane(PINEPAPER_TOOLS, DIRECT_TOOL_NAMES, 'direct');
    expect(Buffer.byteLength(DIRECT_INSTRUCTIONS + JSON.stringify(directTools), 'utf8')).toBeLessThanOrEqual(3600);
    expect(Buffer.byteLength(JSON.stringify(LANE_TOOLS), 'utf8')).toBeLessThanOrEqual(13500);
    expect(Buffer.byteLength(LANE_INSTRUCTIONS + JSON.stringify(LANE_TOOLS), 'utf8')).toBeLessThanOrEqual(21500);
    const skillBytes = readFileSync(join(process.cwd(), 'skills/pinepaper-cli-warm-render/SKILL.md')).byteLength;
    expect(skillBytes).toBeLessThanOrEqual(2600);

    const batchDesc = LANE_TOOLS.pinepaper_agent_batch_execute.description;
    expect(batchDesc).toContain('minSpeed,fadeRate');
    expect(batchDesc).toContain('shadowBlur,shadowColor,dashOffset');
  });

  it('normalizes SVG x1/y1/x2/y2 strictly on line items and leaves non-line items untouched', () => {
    const out = normalizeBatchOperationNames({
      operations: [
        { type: 'add', itemType: 'line', name: 'connector', x1: 10, y1: 20, x2: 110, y2: 40, strokeColor: '#ffffff' },
        { type: 'add', itemType: 'rectangle', name: 'box', x: 200, y: 200, width: 80, height: 40, x1: 1, y1: 2, x2: 3, y2: 4 },
        {
          type: 'create_many',
          itemType: 'line',
          name: 'tick',
          items: [{ x1: 0, y1: 10, x2: 0, y2: 20 }],
        },
      ],
    });
    const ops = out.args.operations as Array<Record<string, unknown>>;
    expect(ops[0]!.position).toEqual([60, 30]);
    expect((ops[0]!.properties as Record<string, unknown>).from).toEqual([10, 20]);
    expect((ops[0]!.properties as Record<string, unknown>).to).toEqual([110, 40]);
    expect((ops[0]!.properties as Record<string, unknown>).x1).toBeUndefined();
    expect(out.renamed).toContain('operations[0].x1/y1/x2/y2 → from/to');

    // Non-line item must NOT translate x1/y1/x2/y2.
    expect(ops[1]!.x1).toBe(1);
    expect(ops[1]!.y2).toBe(4);
    expect((ops[1]!.properties as Record<string, unknown>).from).toBeUndefined();

    // create_many line item also maps cleanly.
    const manyItems = ops[2]!.items as Array<Record<string, unknown>>;
    expect(manyItems[0]!.from).toEqual([0, 10]);
    expect(manyItems[0]!.to).toEqual([0, 20]);
    expect(manyItems[0]!.position).toEqual([0, 15]);
  });

  it('groups first_key_warning across timestamps, compacts timeline tracks, deduplicates export lintWarnings, and keeps bounds warning valid JSON', async () => {
    const mockResults = [
      ...Array.from({ length: 5 }, (_, i) => ({
        index: i,
        success: true,
        result: {
          success: true,
          itemId: `n_${i}`,
          firstKeyWarning: `the first key is at time ${(i + 1) * 0.5}: until then the item is drawn with that key's opacity.`,
        },
      })),
      {
        index: 5,
        success: true,
        result: {
          success: true,
          timeline: {
            duration: 4,
            tracks: Array.from({ length: 12 }, (_, i) => ({ ref: `card-${i}`, itemId: `item_${i}`, keys: 2 })),
          },
        },
      },
    ];
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async (code: string) => {
        if (code.includes('exportVideo') || code.includes('quickExport')) {
          return {
            success: true,
            result: {
              success: true,
              filePath: '/tmp/fake.mp4',
              fileSize: 100,
              format: 'mp4',
              lintWarnings: [{ code: 'TEXT_LOW_CONTRAST', itemId: 'sub', message: 'low contrast' }],
            },
          };
        }
        return {
          success: true,
          result: {
            success: true,
            itemIds: ['n_0'],
            results: mockResults,
            __ppLint: [{ code: 'TEXT_LOW_CONTRAST', itemId: 'sub', message: 'low contrast' }],
          },
        };
      },
    };
    const r = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        operations: [
          { type: 'set_canvas_size', width: 1280, height: 720 },
          { type: 'create', itemType: 'circle', position: [1400, 300], properties: { radius: 10, color: '#fff' } },
        ],
      },
      { executeInBrowser: true, browserController: controller as never, executionMode: 'puppeteer' as const, staleBuildChecked: true },
    );
    const parsed = JSON.parse((r.content?.[0] as { text: string }).text);
    const fk = parsed.result.warnings.find((w: { code?: string }) => w.code === 'first_key_warning');
    expect(fk).toBeDefined();
    expect(fk.count).toBe(5);
    expect(fk.sampleTimes).toEqual([0.5, 1, 1.5, 2, 2.5]);
    expect(parsed.result.timeline).toEqual({ duration: 4, trackCount: 12 });
    expect(parsed.result.results).toEqual([]);
    const oob = parsed.result.warnings.find((w: { code?: string }) => w.code === 'out_of_bounds');
    expect(oob).toBeDefined();
    expect(oob.message).toContain('(1400,300)');
  });

  it('lintForegroundOverText flags opaque shapes crossing above text while allowing behind-text cards and clear lanes', () => {
    const warnings = lintForegroundOverText([
      { type: 'create', itemType: 'rectangle', position: [300, 300], properties: { name: 'card', width: 220, height: 120, color: '#112233' } },
      { type: 'create', itemType: 'text', position: [300, 300], properties: { name: 'lbl', content: 'NODE ALPHA', fontSize: 22, color: '#ffffff' } },
      { type: 'create', itemType: 'circle', position: [100, 300], properties: { name: 'orb_hit', radius: 12, color: '#ffffff' } },
      { type: 'keyframe_animate', itemId: 'orb_hit', keyframes: [{ time: 0, properties: { x: 100, y: 300 } }, { time: 2, properties: { x: 500, y: 300 } }] },
      { type: 'create', itemType: 'circle', position: [100, 420], properties: { name: 'orb_clear', radius: 12, color: '#ffffff' } },
      { type: 'keyframe_animate', itemId: 'orb_clear', keyframes: [{ time: 0, properties: { x: 100, y: 420 } }, { time: 2, properties: { x: 500, y: 420 } }] },
      { type: 'create', itemType: 'circle', position: [300, 300], properties: { name: 'wash', radius: 40, color: '#ffffff', opacity: 0.1 } },
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.code).toBe('FOREGROUND_OVER_TEXT');
    expect(warnings[0]!.itemId).toBe('orb_hit');
    expect(warnings[0]!.textId).toBe('lbl');
    expect(warnings[0]!.time!).toBeCloseTo(0.6969, 3);
  });

  it('maps unambiguous action -> type only when type is omitted and leaves pattern/play_timeline intact', () => {
    const out = normalizeBatchOperationNames({
      operations: [
        { action: 'size', width: 1280, height: 720 },
        { action: 'create', itemType: 'circle', position: [100, 100], radius: 20 },
        { type: 'pattern', action: 'create', id: 'p1', kind: 'phase_wave' },
        { type: 'play_timeline', action: 'play' },
        { action: 'create', id: 'no_item_type' },
      ],
    });
    const ops = out.args.operations as Array<Record<string, unknown>>;
    expect(ops[0]!.type).toBe('set_canvas_size');
    expect(ops[0]!.action).toBeUndefined();
    expect(ops[1]!.type).toBe('create');
    expect(ops[1]!.action).toBeUndefined();
    expect(ops[2]!.type).toBe('pattern');
    expect(ops[2]!.action).toBe('create');
    expect(ops[3]!.type).toBe('play_timeline');
    expect(ops[3]!.action).toBe('play');
    expect(ops[4]!.type).toBeUndefined();
    expect(ops[4]!.action).toBe('create');
    expect(out.renamed).toContain('operations[0].action → type');
    expect(out.renamed).toContain('operations[1].action → type');
  });

  it('compacts repeated per-item governor warnings and engineWarnings below 1.5 KB while preserving singletons', async () => {
    const warnings = [
      ...Array.from({ length: 19 }, (_, i) => (
        `addAnimation on item_${i + 7}: easing 'easeInOut' is on the FIRST key, where it shapes nothing (an easing shapes the move ARRIVING at its key). Put it on the next key, or pass { easingAt: 'departure' } to read every easing as the move LEAVING its key.`
      )),
      'singleton custom warning on item_99',
    ];
    const engineWarnings = [
      ...Array.from({ length: 19 }, (_, i) => ({
        message: `addAnimation on item_${i + 7}: easing 'easeInOut' is on the FIRST key, where it shapes nothing (an easing shapes the move ARRIVING at its key). Put it on the next key, or pass { easingAt: 'departure' } to read every easing as the move LEAVING its key.`,
        code: 'keyframe_first_easing_unused',
      })),
      { message: 'unique engine notice', code: 'unique_notice' },
    ];
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: { success: true, itemIds: [], results: [] },
        report: { warnings, engineWarnings },
      }),
    };
    const r = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: [{ type: 'create', itemType: 'circle', position: [100, 100], properties: { radius: 10 } }] },
      { executeInBrowser: true, browserController: controller as never, executionMode: 'puppeteer' as const, staleBuildChecked: true },
    );
    const parsed = JSON.parse((r.content?.[0] as { text: string }).text);
    const govBytes = Buffer.byteLength(JSON.stringify(parsed.governor), 'utf8');
    expect(govBytes).toBeLessThan(1500);
    // The repeated one is in engineWarnings with its count and items; it is not also given as a sentence.
    expect(parsed.governor.warnings).toEqual(['singleton custom warning on item_99']);
    expect(parsed.governor.engineWarnings).toHaveLength(2);
    expect(parsed.governor.engineWarnings[0].repeatCount).toBe(19);
    expect(parsed.governor.engineWarnings[0].sampleItemIds).toEqual(['item_7', 'item_8', 'item_9', 'item_10', 'item_11']);
    expect(parsed.governor.engineWarnings[1]).toEqual({ message: 'unique engine notice', code: 'unique_notice' });
  });

  it('normalizes justify -> justification and scaling -> scaleX/scaleY across create, modify, and keyframes', () => {
    const out = normalizeBatchOperationNames({
      operations: [
        { type: 'create', itemType: 'text', position: [80, 80], content: 'HELLO', justify: 'left' },
        { type: 'create', itemType: 'text', position: [80, 120], content: 'WORLD', justify: true },
        { type: 'modify', itemId: 'curve', properties: { scaling: [1, 0.62], y: 545 } },
        { type: 'modify', itemId: 'curve2', properties: { scaling: { x: 0.5, y: 1.5 } } },
        { type: 'keyframe_animate', itemId: 'curve', keyframes: [{ time: 0, properties: { scaling: [1, 1] } }] },
      ],
    });
    const ops = out.args.operations as Array<Record<string, any>>;
    expect(ops[0]!.properties.justification).toBe('left');
    expect(ops[0]!.properties.justify).toBeUndefined();
    expect(ops[1]!.properties.justification).toBe('justify');
    expect(ops[1]!.properties.justify).toBeUndefined();
    expect(ops[2]!.properties.scaleX).toBe(1);
    expect(ops[2]!.properties.scaleY).toBe(0.62);
    expect(ops[2]!.properties.scaling).toBeUndefined();
    expect(ops[3]!.properties.scaleX).toBe(0.5);
    expect(ops[3]!.properties.scaleY).toBe(1.5);
    expect(ops[4]!.keyframes[0].properties.scaleX).toBe(1);
    expect(ops[4]!.keyframes[0].properties.scaleY).toBe(1);
  });

  it('applies trimStart/trimEnd/trimOffset via modifyItem on create with zero ignored_properties warnings', () => {
    const code = codeGenerator.generateCreateItem({
      itemType: 'path',
      position: { x: 0, y: 0 },
      properties: {
        segments: [[60, 600], [400, 500], [900, 420]],
        strokeColor: '#22d3ee',
        strokeWidth: 4,
        trimStart: 0,
        trimEnd: 0,
      },
    });
    expect(code).toContain('app.modifyItem(item.data.registryId, {"trimStart":0,"trimEnd":0})');
    expect(code).not.toContain('trimStart, trimEnd are not read');
    expect(code).not.toContain('ignored');
  });

  it('accepts null in OntologyValidator when schema default is null while rejecting wrong non-null types', () => {
    const rules: Record<string, { params: Record<string, { type: string; default: null }> }> = {
      trail: { params: { localOffset: { type: 'array', default: null } } },
    };
    const makeCtx = (val: unknown) => ({
      getItem: (id: string) => (id === 'a' ? { data: { associations: { trail: [{ target: null, params: { localOffset: val } }] } } } : null),
      getAllItems: () => [{ itemId: 'a', type: 'circle', item: { data: { associations: { trail: [{ target: null, params: { localOffset: val } }] } } } }],
      hasItemType: () => true,
      getRule: (n: string) => rules[n] ?? null,
    });
    const okRes = new OntologyValidator(makeCtx(null)).validateScene();
    expect(okRes.diagnostics.some((d) => d.code === 'PARAM_TYPE')).toBe(false);
    expect(okRes.ok).toBe(true);

    const badRes = new OntologyValidator(makeCtx('bad')).validateScene();
    expect(badRes.diagnostics.some((d) => d.code === 'PARAM_TYPE')).toBe(true);
    expect(badRes.ok).toBe(false);
  });

  it('lintForegroundOverText emits PATH_OCCLUDED for opaque foreground cards over open paths and stays quiet when clear', () => {
    const segWarnings = lintForegroundOverText([
      {
        type: 'create',
        itemType: 'path',
        properties: { name: 'curve_seg', segments: [[60, 640], [340, 560], [640, 320], [1000, 300]], closed: false, strokeColor: '#22d3ee', strokeWidth: 4 },
      },
      {
        type: 'create',
        itemType: 'rectangle',
        position: [640, 310],
        properties: { name: 'card_mid', width: 320, height: 180, fillColor: '#0c2a3a' },
      },
    ]);
    expect(segWarnings.some((w) => w.code === 'PATH_OCCLUDED' && w.itemId === 'card_mid' && w.pathId === 'curve_seg')).toBe(true);

    const pdWarnings = lintForegroundOverText([
      {
        type: 'create',
        itemType: 'path',
        properties: { name: 'curve_pd', pathData: 'M 60 600 C 300 595, 420 560, 560 430 S 900 250, 1220 235', strokeColor: '#22d3ee', strokeWidth: 4 },
      },
      {
        type: 'create',
        itemType: 'rectangle',
        position: [640, 320],
        properties: { name: 'card_over', width: 360, height: 220, fillColor: '#0c2a3a' },
      },
    ]);
    expect(pdWarnings.some((w) => w.code === 'PATH_OCCLUDED' && w.itemId === 'card_over' && w.pathId === 'curve_pd')).toBe(true);

    const clearWarnings = lintForegroundOverText([
      {
        type: 'create',
        itemType: 'path',
        properties: { name: 'curve_low', segments: [[60, 660], [640, 580], [1220, 540]], closed: false, strokeColor: '#22d3ee', strokeWidth: 4 },
      },
      {
        type: 'create',
        itemType: 'rectangle',
        position: [640, 260],
        properties: { name: 'card_top', width: 320, height: 160, fillColor: '#0c2a3a' },
      },
      {
        type: 'create',
        itemType: 'circle',
        position: [640, 580],
        properties: { name: 'dot', radius: 10, fillColor: '#ffffff' },
      },
    ]);
    expect(clearWarnings).toEqual([]);
  });

  it('normalizes text -> properties.content on create/create_many and lints raw text field', () => {
    const { args, renamed } = normalizeBatchOperationNames({
      operations: [
        { type: 'create', itemType: 'text', position: [100, 100], text: 'NODE A' },
        { type: 'create', itemType: 'text', position: [200, 100], properties: { text: 'NODE B' } },
        {
          type: 'create_many',
          itemType: 'text',
          name: 'lbl',
          items: [{ x: 100, y: 200, text: 'ITEM 1' }, { x: 200, y: 200, properties: { text: 'ITEM 2' } }],
        },
      ],
    });
    const ops = args.operations as Array<Record<string, any>>;
    expect(ops[0]!.properties.content).toBe('NODE A');
    expect(ops[1]!.properties.content).toBe('NODE B');
    expect(ops[2]!.items[0].content).toBe('ITEM 1');
    expect(ops[2]!.items[1].properties.content).toBe('ITEM 2');
    expect(renamed.some((r) => r.includes('text → properties.content'))).toBe(true);

    const rawLint = lintForegroundOverText([
      { type: 'create', itemType: 'text', name: 't1', position: [200, 300], text: 'STEP ONE', fontSize: 22 },
      { type: 'create', itemType: 'circle', name: 'marker', position: [200, 300], radius: 10, fillColor: '#fff', zIndex: 10 },
    ]);
    expect(rawLint.some((w) => w.code === 'FOREGROUND_OVER_TEXT' && w.itemId === 'marker' && w.textId === 't1')).toBe(true);
  });

  it('uses exact Liang-Barsky segment-vs-AABB intersection for moving foreground shapes', () => {
    const multiHit = lintForegroundOverText([
      { type: 'create', itemType: 'text', properties: { name: 'a', content: 'ALPHA', fontSize: 20 }, position: [300, 300] },
      { type: 'create', itemType: 'text', properties: { name: 'b', content: 'BETA', fontSize: 20 }, position: [500, 300] },
      { type: 'create', itemType: 'text', properties: { name: 'c', content: 'GAMMA', fontSize: 20 }, position: [700, 300] },
      {
        type: 'create',
        itemType: 'circle',
        position: [100, 300],
        properties: { name: 'runner', radius: 10, fillColor: '#fff', zIndex: 5 },
      },
      {
        type: 'keyframe_animate',
        itemId: 'runner',
        keyframes: [
          { time: 0, properties: { x: 100, y: 300 } },
          { time: 4, properties: { x: 900, y: 300 } },
        ],
      },
    ]);
    expect(multiHit.map((w) => w.textId)).toEqual(['a', 'b', 'c']);
    expect(multiHit[0]!.time!).toBeGreaterThan(0.5);
    expect(multiHit[0]!.time!).toBeLessThan(1.0);
    expect(multiHit[1]!.time!).toBeGreaterThan(multiHit[0]!.time!);
    expect(multiHit[2]!.time!).toBeGreaterThan(multiHit[1]!.time!);

    const clearLane = lintForegroundOverText([
      { type: 'create', itemType: 'text', properties: { name: 'a', content: 'ALPHA', fontSize: 20 }, position: [300, 300] },
      { type: 'create', itemType: 'circle', position: [100, 220], properties: { name: 'runner', radius: 10, fillColor: '#fff', zIndex: 5 } },
      { type: 'keyframe_animate', itemId: 'runner', keyframes: [{ time: 0, properties: { x: 100, y: 220 } }, { time: 2, properties: { x: 500, y: 220 } }] },
    ]);
    expect(clearLane).toEqual([]);

    const hiddenSpan = lintForegroundOverText([
      { type: 'create', itemType: 'text', properties: { name: 'a', content: 'ALPHA', fontSize: 20 }, position: [300, 300] },
      { type: 'create', itemType: 'circle', position: [100, 300], properties: { name: 'runner', radius: 10, fillColor: '#fff', zIndex: 5 } },
      { type: 'keyframe_animate', itemId: 'runner', keyframes: [{ time: 0, properties: { x: 100, y: 300, opacity: 0 } }, { time: 2, properties: { x: 500, y: 300, opacity: 1 } }] },
    ]);
    expect(hiddenSpan).toEqual([]);
  });

  it('collectBatchRiggingWarnings warns on repeated move_root calls without mutating ops', () => {
    const ops = [
      { type: 'rigging', action: 'move_root', skeletonId: '$sk0', keyframes: [{ t: 0, x: 10, y: 20 }] },
      { type: 'rigging', action: 'move_root', skeletonId: '$sk0', keyframes: [{ t: 1, x: 30, y: 40 }] },
      { type: 'rigging', action: 'move_root', skeletonId: '$sk1', keyframes: [{ t: 0, x: 0, y: 0 }] },
    ];
    const warns = collectBatchRiggingWarnings(ops);
    expect(warns).toHaveLength(1);
    expect(warns[0]!.code).toBe('move_root_overwritten');
    expect(warns[0]!.skeletonId).toBe('$sk0');
    expect(warns[0]!.count).toBe(2);
    expect(ops).toHaveLength(3);
    expect(collectBatchRiggingWarnings([ops[0]!, ops[2]!])).toEqual([]);
  });

  it('codeGenerator warns on unknown top-level render_limbs keys and lists live skeletons when missing', () => {
    const badRlCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'rigging', action: 'render_limbs', skeletonId: 'skeleton_1', color: '#ff0000', limbs: [{ bones: ['torso'] }] } as any,
      ],
    });
    expect(badRlCode).toContain('render_limbs_unknown_keys');
    expect(badRlCode).toContain('R.renderLimbs(__skId, {})');
    expect(badRlCode).toContain('live skeletons:');
    expect(badRlCode).toContain('use "$sk0"');

    const okRlCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'rigging', action: 'render_limbs', skeletonId: '$sk0', style: { color: '#ffffff' } } as any,
      ],
    });
    expect(okRlCode).not.toContain('render_limbs_unknown_keys');
  });

  it('buildOcclusionNotice returns factual notice only for occlusion warnings', () => {
    expect(buildOcclusionNotice([{ code: 'TEXT_LOW_CONTRAST', itemId: 't1' }])).toBeUndefined();
    const notice = buildOcclusionNotice([
      { code: 'FOREGROUND_OVER_TEXT', itemId: 'dot', textId: 'lbl1', time: 1.234 },
      { code: 'PATH_OCCLUDED', itemId: 'card', pathId: 'line1', time: null },
    ]);
    expect(notice).toBeDefined();
    expect(notice).toContain('if unintended');
    expect(notice).toContain('FOREGROUND_OVER_TEXT dot→lbl1@1.23s');
    expect(notice).toContain('PATH_OCCLUDED card→line1');
  });

  it('documents operationsFile in cwd on lane and compact descriptions and keeps wire budgets tight', () => {
    expect(LANE_TOOLS.pinepaper_agent_batch_execute.description).toContain('operationsFile in cwd');
    expect(COMPACT_DESCRIPTIONS.pinepaper_agent_batch_execute).toContain('inside cwd/export dir, never /tmp');
    const serializedLane = JSON.stringify(LANE_TOOL_NAMES.map((n) => ({ name: n, ...LANE_TOOLS[n] })));
    expect(Buffer.byteLength(serializedLane, 'utf8')).toBeLessThanOrEqual(12_000);
    const directTools = applyLane(PINEPAPER_TOOLS, DIRECT_TOOL_NAMES, 'direct');
    expect(Buffer.byteLength(DIRECT_INSTRUCTIONS + JSON.stringify(directTools), 'utf8')).toBeLessThanOrEqual(3600);
  });

  it('reuses self-contained lane batch/export contract on default minimal toolkit while keeping all 20 tools and < 50% of core', () => {
    expect(DEFAULT_TOOLKIT).toBe('minimal');
    const compact = getToolsForVerbosity('compact');
    const minTools = getToolsForToolkit(compact, 'minimal');
    const coreTools = getToolsForToolkit(compact, 'core');
    expect(minTools.length).toBe(20);
    const minBytes = Buffer.byteLength(JSON.stringify(minTools), 'utf8');
    const coreBytes = Buffer.byteLength(JSON.stringify(coreTools), 'utf8');
    expect(minBytes).toBeLessThan(coreBytes * 0.5);
    const batch = minTools.find((t) => t.name === 'pinepaper_agent_batch_execute');
    const exp = minTools.find((t) => t.name === 'pinepaper_agent_export');
    expect(batch?.description).toBe(LANE_TOOLS.pinepaper_agent_batch_execute.description);
    expect(exp?.description).toBe(LANE_TOOLS.pinepaper_agent_export.description);
    expect(batch?.inputSchema).toEqual(LANE_TOOLS.pinepaper_agent_batch_execute.inputSchema);
    expect(exp?.inputSchema).toEqual(LANE_TOOLS.pinepaper_agent_export.inputSchema);
  });

  it('serves dedicated 1-call instructions for minimal, keeps core/agent on CHOOSE_THE_DOOR, and documents CLI JSON envelope within caps', async () => {
    const connectToolkit = async (toolkit: string) => {
      const server = await createServer({ browserMode: false, executionMode: 'code', toolkit } as never);
      const [a, b] = InMemoryTransport.createLinkedPair();
      await server.connect(a);
      const client = new Client({ name: 'instructions-test', version: '0' });
      await client.connect(b);
      return client;
    };

    const minimalClient = await connectToolkit('minimal');
    const minInstr = minimalClient.getInstructions();
    expect(minInstr).toBe(securityBoundaryNotice() + '\n\n' + MINIMAL_INSTRUCTIONS + sceneHelpersNote());
    expect(minInstr).toContain('operationsFile');
    expect(minInstr).toContain('contactSheet');
    expect(minInstr).toContain('PINEPAPER_TOOLKIT=lane');
    expect(minInstr).not.toContain('CHOOSE THE HIGHEST-LEVEL TOOL FIRST');
    await minimalClient.close();

    const coreClient = await connectToolkit('core');
    expect(coreClient.getInstructions()).toContain('CHOOSE THE HIGHEST-LEVEL TOOL FIRST');
    await coreClient.close();

    expect(LANE_INSTRUCTIONS.length).toBeLessThanOrEqual(900);
    expect(LANE_INSTRUCTIONS).toContain('contactSheet:true');
    expect(MINIMAL_INSTRUCTIONS).toContain('NEVER load render_hook/execute_custom_code via set_toolkit');
    expect(LANE_TOOLS.pinepaper_agent_batch_execute.description).toContain('counterValue,content');
    expect(LANE_TOOLS.pinepaper_agent_batch_execute.description).toContain('segments');
    expect(DIRECT_DESCRIPTIONS.pinepaper_agent_batch_execute).toContain('counterValue,content');
    expect(DIRECT_DESCRIPTIONS.pinepaper_agent_batch_execute).toContain('segments');
    const skillText = readFileSync(join(process.cwd(), 'skills/pinepaper-cli-warm-render/SKILL.md'), 'utf8');
    expect(Buffer.byteLength(skillText, 'utf8')).toBeLessThanOrEqual(2600);
    expect(skillText).toContain('{"operations":[{"type":"size"');
    expect(skillText).toContain('counterValue,content');
    expect(skillText).toContain('segments');
  });

  it('expands segments keyframes in batch codegen and serves compact tool_guide on minimal/lane', async () => {
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'path', properties: { name: 'morph_wave_curve', segments: [[0, 100], [200, 100]] } },
        {
          type: 'keyframe_animate',
          itemId: 'morph_wave_curve',
          keys: {
            time: [0, 1],
            segments: [
              [[0, 100], [200, 100]],
              [[0, 100], [200, 40]],
            ],
          },
        },
      ],
    } as never);
    expect(code).toContain('morph_wave_curve');
    expect(code).toContain('segments');

    const minGuide = await handleToolCall(
      'pinepaper_tool_guide',
      { tool: 'pinepaper_agent_batch_execute' },
      { executeInBrowser: false, executionMode: 'code', toolkit: 'minimal' },
    );
    const minGuideText = JSON.stringify(minGuide.content);
    expect(minGuideText).toContain('operationsFile in cwd');
    expect(minGuideText.length).toBeLessThan(8000);

    const agentGuide = await handleToolCall(
      'pinepaper_tool_guide',
      { tool: 'pinepaper_agent_batch_execute' },
      { executeInBrowser: false, executionMode: 'code', toolkit: 'agent' },
    );
    expect(JSON.stringify(agentGuide.content).length).toBeGreaterThan(minGuideText.length);
  });

  it('configures createVideoContactSheet as an 8-frame 4x2 grid', () => {
    const src = readFileSync(join(process.cwd(), 'src/tools/export-file-receipt.ts'), 'utf8');
    expect(src).toContain('[0.05, 0.18, 0.31, 0.44, 0.57, 0.70, 0.83, 0.95]');
    expect(src).toContain('hstack=inputs=4[top]');
    expect(src).toContain('hstack=inputs=4[bot]');
    expect(src).toContain('scale=400:-2');
  });

  it('promotes onionSkin on create/group ops, accepts zero-length root bones, and surfaces onionSkin in lane/direct/skill', () => {
    const norm = normalizeBatchOperationNames({
      operations: [
        { type: 'create', itemType: 'circle', position: [100, 100], radius: 12, onionSkin: { count: 3, step: 0.06, tint: '#7fd4ff' } },
        { type: 'group', itemIds: ['$0'], groupName: 'motion_actor_group', onionSkin: { times: [0.5, 1.5], opacity: 0.35, persist: true } },
      ],
    });
    const ops = norm.args.operations as Array<Record<string, unknown>>;
    expect((ops[0].properties as Record<string, unknown>).onionSkin).toEqual({ count: 3, step: 0.06, tint: '#7fd4ff' });
    expect((ops[1].properties as Record<string, unknown>).onionSkin).toEqual({ times: [0.5, 1.5], opacity: 0.35, persist: true });

    const code = codeGenerator.generateAgentBatchExecute({ operations: ops } as never);
    expect(code).toContain('app.setOnionSkin(group, __gp.onionSkin)');

    expect(LANE_TOOLS.pinepaper_agent_batch_execute.description).toContain('onionSkin');
    expect(DIRECT_DESCRIPTIONS.pinepaper_agent_batch_execute).toContain('onionSkin');
    const skillText = readFileSync(join(process.cwd(), 'skills/pinepaper-cli-warm-render/SKILL.md'), 'utf8');
    expect(skillText).toContain('onionSkin');
  });
});
