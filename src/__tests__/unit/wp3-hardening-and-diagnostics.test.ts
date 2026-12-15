import { describe, expect, it } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../index.js';
import { handleToolCall, computeStaticBatchDiagnostics } from '../../tools/handlers.js';
import { normalizeBatchOperationNames, RENAMED_ARGUMENTS_META_KEY } from '../../tools/batch-op-names.js';
import { detectBatchPropertyTypos } from '../../ontology/hints.js';
import { TOOL_TAGS, SELECTABLE_TOOLKITS } from '../../tools/toolkits.js';
import { LANE_INSTRUCTIONS, DIRECT_DESCRIPTIONS, DIRECT_INSTRUCTIONS } from '../../tools/lane.js';

describe('WP3 Weak-Model Alias Recovery, Toolkit Hints & Inline Diagnostics', () => {
  it('recovers weak-model aliases (shadowOffsetX/Y, radius:0, icon stages, position vs x/y, title vs quote)', async () => {
    const rawArgs = {
      operations: [
        { type: 'set_canvas_size', width: '1280', height: '720' },
        {
          type: 'create',
          itemType: 'circle',
          x: 320,
          y: 240,
          properties: { radius: 0, fillColor: '#38bdf8', shadowX: 4, shadow_offset_y: 8 },
        },
        {
          type: 'create',
          itemType: 'rectangle',
          properties: { x: 640, y: 360, width: 200, height: 120, fillColor: '#0f172a', shadowOffset: { x: 2, y: 6 } },
        },
        {
          type: 'icon_morph',
          params: { stages: ['database', 'gear', 'shield-check'], captions: ['Store', 'Sync', 'Done'] },
        },
        {
          type: 'compare_slide',
          params: { quote: 'BEFORE VS AFTER', columns: [{ title: 'A', bullets: ['x'] }, { title: 'B', bullets: ['y'] }] },
        },
        {
          type: 'compose_graph',
          register: 'editorial_light',
          components: [
            { componentType: 'header', slot: 'header', quote: 'QUARTERLY REVIEW' },
            { componentType: 'header', slot: 'header', params: { quote: 'SUBHEADER REVIEW' } },
            { componentType: 'quote_card', slot: 'main', params: { quote: 'KEEP EXPLICIT QUOTE' } },
            { componentType: 'kpi_tile', position: { x: 48, y: 180 }, width: 320, height: 180, label: 'LATENCY', value: 12 },
          ],
        },
      ],
    };

    const norm = normalizeBatchOperationNames(rawArgs);
    const ops = norm.args.operations as Array<Record<string, unknown>>;

    expect(ops[0]).toMatchObject({ width: 1280, height: 720 });
    expect(ops[1]).toMatchObject({
      position: { x: 320, y: 240 },
      properties: { radius: 1, shadowOffsetX: 4, shadowOffsetY: 8 },
    });
    expect(ops[2]).toMatchObject({
      position: { x: 640, y: 360 },
      properties: { shadowOffset: [2, 6] },
    });
    expect((ops[3].params as { stages: string[] }).stages).toEqual(['cloud', 'spinner', 'shield_check']);
    expect((ops[4].params as { title: string }).title).toBe('BEFORE VS AFTER');
    const comps = ops[5].components as Array<Record<string, unknown>>;
    expect(comps[0].title).toBe('QUARTERLY REVIEW');
    expect((comps[1].params as { title?: string; quote?: string }).title).toBe('SUBHEADER REVIEW');
    expect((comps[1].params as { quote?: string }).quote).toBeUndefined();
    expect((comps[2].params as { quote?: string; title?: string }).quote).toBe('KEEP EXPLICIT QUOTE');
    expect(comps[3].position).toEqual([48, 180]);
    expect(norm.renamed.some((r) => r.includes('radius 0 → 1'))).toBe(true);

    // Property typo detector catches typos close to shadowOffsetX/Y without false-positives on valid keys
    expect(detectBatchPropertyTypos([
      { type: 'create', itemType: 'rectangle', properties: { width: 100, height: 80, shadowOffestX: 4 } },
    ]).map((v) => v.suggestion)).toContain('shadowOffsetX');
    expect(detectBatchPropertyTypos([
      { type: 'create', itemType: 'rectangle', properties: { width: 100, height: 80, shadowOffsetX: 4, shadowOffsetY: 6 } },
    ])).toEqual([]);

    // Full handler executes cleanly in code mode and reports renamed arguments in _meta + text
    const res = await handleToolCall('pinepaper_agent_batch_execute', rawArgs, { executionMode: 'code', executeInBrowser: false });
    expect(res.isError).toBeFalsy();
    const renamedMeta = res._meta?.[RENAMED_ARGUMENTS_META_KEY] as string[] | undefined;
    expect(Array.isArray(renamedMeta)).toBe(true);
    expect(renamedMeta!.length).toBeGreaterThan(0);
    const fullText = (res.content ?? []).map((c) => ('text' in c ? c.text : '')).join('\n');
    expect(fullText).toContain('Read under the batch op\'s own names:');
  });

  it('returns structured availableToolkits and availableGroups on pinepaper_set_toolkit errors', async () => {
    const server = await createServer({ browserMode: false, executionMode: 'code', toolkit: 'direct' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'wp3-toolkit-test', version: '0' });
    await client.connect(b);

    const unknownRes = await client.callTool({ name: 'pinepaper_set_toolkit', arguments: { load: ['animations', 'bogus_group'] } });
    expect(unknownRes.isError).toBe(true);
    const unknownJson = JSON.parse((unknownRes.content as Array<{ text: string }>)[0]!.text) as {
      success: boolean;
      unknown: string[];
      availableToolkits: string[];
      availableGroups: string[];
    };
    expect(unknownJson.success).toBe(false);
    expect(unknownJson.unknown).toEqual(['animations', 'bogus_group']);
    expect(unknownJson.availableToolkits).toEqual([...SELECTABLE_TOOLKITS]);
    expect(unknownJson.availableGroups).toEqual(Object.keys(TOOL_TAGS));

    const badToolkitRes = await client.callTool({ name: 'pinepaper_set_toolkit', arguments: { toolkit: 'nonexistent_profile' } });
    expect(badToolkitRes.isError).toBe(true);
    const badToolkitJson = JSON.parse((badToolkitRes.content as Array<{ text: string }>)[0]!.text) as {
      success: boolean;
      availableToolkits: string[];
      availableGroups: string[];
    };
    expect(badToolkitJson.success).toBe(false);
    expect(badToolkitJson.availableToolkits).toEqual([...SELECTABLE_TOOLKITS]);
    expect(badToolkitJson.availableGroups).toEqual(Object.keys(TOOL_TAGS));

    await client.close();
  });

  it('computes inline layout/motion diagnostics (overlapCount, clippedIds, heroMotionPct, frozenAfterSec) for verify and sheet preview', async () => {
    // Static / compiled diagnostics check: overlapping text + clipped item + early freeze
    const badDiag = computeStaticBatchDiagnostics([
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'create', itemType: 'text', position: { x: 200, y: 200 }, properties: { content: 'HEADLINE ONE', fontSize: 36, name: 'h1' } },
      { type: 'create', itemType: 'text', position: { x: 210, y: 205 }, properties: { content: 'HEADLINE TWO', fontSize: 36, name: 'h2' } },
      { type: 'create', itemType: 'rectangle', position: { x: 1275, y: 360 }, properties: { width: 120, height: 80, name: 'edgeBox' } },
      { type: 'keyframe_animate', itemId: '$0', keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: 1.5, properties: { opacity: 1 } }] },
    ], 4);
    expect(badDiag.overlapCount).toBeGreaterThanOrEqual(1);
    expect(badDiag.clippedIds).toContain('edgeBox');
    expect(badDiag.heroMotionPct).toBeGreaterThan(0);
    expect(badDiag.frozenAfterSec).toBe(1.5);

    // Edge anchors (left/right/top/bottom) place bounds inside canvas without false clippedIds
    const anchoredDiag = computeStaticBatchDiagnostics([
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'create', itemType: 'text', position: { x: 84, y: 200 }, properties: { content: 'LONG LEFT-ANCHORED METRIC LABEL HERE', fontSize: 22, anchor: 'left', name: 'cmp-rm-0' } },
      { type: 'create', itemType: 'text', position: { x: 1200, y: 200 }, properties: { content: 'RIGHT-ANCHORED VALUE', fontSize: 22, anchor: 'right', name: 'cmp-val-0' } },
      { type: 'create', itemType: 'rectangle', position: { x: 640, y: 40 }, properties: { width: 200, height: 60, anchor: 'top', name: 'topBanner' } },
      { type: 'create', itemType: 'rectangle', position: { x: 640, y: 680 }, properties: { width: 200, height: 60, anchor: 'bottom', name: 'botBanner' } },
      { type: 'create', itemType: 'rectangle', position: { x: 20, y: 360 }, properties: { width: 100, height: 40, anchor: 'right', name: 'realLeftClip' } },
    ], 4);
    expect(anchoredDiag.clippedIds).toEqual(['realLeftClip']);

    // Mock live browser run with export:{format:'sheet'} + verify:true returns contactSheetPath + diagnostics
    const fakePngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async (code: string) => {
        if (code.includes('agent_clear') || code.includes('clearCanvas')) {
          return { success: true, result: { cleared: true } };
        }
        if (code.includes('captureFramesAt')) {
          return { success: true, result: { success: true, dataUrl: fakePngDataUrl, width: 1284, height: 724 } };
        }
        if (code.includes('__ppVerifyProbe')) {
          return { success: true, result: { __ppVerifyProbe: true, clippedIds: [], textOverlapCount: 0 } };
        }
        return {
          success: true,
          result: {
            success: true,
            itemIds: ['item_1', 'item_2', 'item_3'],
            failedCount: 0,
            results: [],
          },
        };
      },
    };

    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        clearCanvas: true,
        verify: true,
        operations: [
          { type: 'set_canvas_size', width: 1280, height: 720 },
          {
            type: 'compose_graph',
            register: 'editorial_light',
            margin: 48,
            gap: 24,
            components: [
              { name: 'hdr', componentType: 'header', slot: 'header', eyebrow: 'Q4', title: 'Velocity' },
              { name: 'kpi', componentType: 'kpi_tile', slot: 'left', label: 'P99', value: 14.2, unit: 'ms' },
              { name: 'plt', componentType: 'series_plot', slot: 'right', title: 'RPS', xLabels: ['09:00', '12:00'], series: [{ name: 'RPS', values: [18, 68], endpointBadge: true }] },
            ],
          },
        ],
        export: { format: 'sheet', duration: 4 },
      },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: controller as never,
        staleBuildChecked: true,
      } as never,
    );
    expect(res.isError).toBeFalsy();
    const parsed = JSON.parse((res.content?.[0] as { text: string }).text) as {
      result: {
        export?: { success: boolean; format?: string; contactSheetPath?: string };
        diagnostics?: { overlapCount: number; clippedIds: string[]; heroMotionPct: number; frozenAfterSec: number | null };
      };
    };
    expect(parsed.result.export?.success).toBe(true);
    expect(parsed.result.export?.format).toBe('sheet');
    expect(typeof parsed.result.export?.contactSheetPath).toBe('string');
    expect(parsed.result.diagnostics).toBeDefined();
    expect(parsed.result.diagnostics!.overlapCount).toBe(0);
    expect(parsed.result.diagnostics!.clippedIds).toEqual([]);
    expect(parsed.result.diagnostics!.heroMotionPct).toBeGreaterThanOrEqual(50);
    expect(parsed.result.diagnostics!.frozenAfterSec).toBeNull();
  });

  it('removes the load:["map"] trap from lane/direct instructions and exposes compose_graph patterns', () => {
    expect(LANE_INSTRUCTIONS).not.toContain('"load":["map"]');
    expect(DIRECT_INSTRUCTIONS).not.toContain('"load":["map"]');
    expect(DIRECT_INSTRUCTIONS).toContain('output.mp4');
    expect(DIRECT_DESCRIPTIONS.pinepaper_agent_batch_execute).toContain('compose_graph');
    expect(DIRECT_DESCRIPTIONS.pinepaper_agent_batch_execute).toContain('editorial_light');
  });

  it('recovers set_background_color, time_expression property aliases, macro top-level params, and compose_graph dryRun', async () => {
    const rawArgs = {
      operations: [
        { type: 'set_canvas_size', width: 1280, height: 720 },
        { type: 'set_background_color', color: '#0f172a' },
        { type: 'create', itemType: 'circle', position: [640, 360], properties: { radius: 40, name: 'orb' } },
        { type: 'relation', sourceId: 'orb', relationType: 'time_expression', relationOptions: { property: 'scaleX', expression: '1+0.1*sin(t)' } },
        { type: 'relation', sourceId: 'orb', relationType: 'time_expression', params: { property: 'radius', expression: '1+0.05*cos(t)' } },
        { type: 'relation', sourceId: 'orb', relationType: 'time_expression', relationOptions: { property: 'trimEnd', expression: '0.8+0.2*sin(t)' } },
        { type: 'flow_diagram', title: 'PIPELINE', nodes: [{ label: 'IN' }, { label: 'OUT' }] },
        { type: 'sequence_diagram', actors: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], messages: [{ from: 'a', to: 'b', label: 'PING' }] },
        {
          type: 'compose_graph',
          register: 'editorial_light',
          dryRun: true,
          components: [{ componentType: 'header', slot: 'header', title: 'OK' }],
        },
      ],
    };

    const norm = normalizeBatchOperationNames(rawArgs);
    const ops = norm.args.operations as Array<Record<string, unknown>>;

    expect(ops[1]).toEqual({ type: 'set_background', backgroundColor: '#0f172a' });
    expect((ops[3].relationOptions as { property: string }).property).toBe('scale');
    expect((ops[4].relationOptions as { property: string }).property).toBe('scale');
    expect((ops[5].relationOptions as { property: string }).property).toBe('opacity');
    expect(ops[6].params).toEqual({ title: 'PIPELINE', nodes: [{ label: 'IN' }, { label: 'OUT' }] });
    expect(ops[6].nodes).toBeUndefined();
    expect(ops[7].params).toEqual({
      actors: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      messages: [{ from: 'a', to: 'b', label: 'PING' }],
    });
    expect(ops[8].dryRun).toBeUndefined();
    expect(norm.dropped).toContain('operations[8].dryRun');

    const res = await handleToolCall('pinepaper_agent_batch_execute', rawArgs, { executionMode: 'code', executeInBrowser: false });
    expect(res.isError).toBeFalsy();
  });
});
