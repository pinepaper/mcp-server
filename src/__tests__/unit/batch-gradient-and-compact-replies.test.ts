import { describe, it, expect } from 'bun:test';
import { readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AgentBatchExecuteInputSchema } from '../../types/schemas.js';
import { parseGradientString } from '../../types/gradient-shorthand.js';
import { codeGenerator, normalizeBatchDashAliases } from '../../types/code-generator.js';
import { handleToolCall, engineReceipts } from '../../tools/handlers.js';
import { compileBatchTimelines } from '../../tools/timeline.js';
import { batchOpCountWarning, BATCH_OP_COUNT_WARNING_THRESHOLD } from '../../cli/commands/render.js';
import { CLOUD_SKILLS_CATALOG } from '../../skills/catalog.js';

describe('set_background gradient shorthand support', () => {
  it('accepts linear and radial gradient strings on backgroundColor and color alias while still refusing invalid colors', () => {
    expect(
      AgentBatchExecuteInputSchema.safeParse({
        operations: [{ type: 'set_background', backgroundColor: 'linear(180deg, #090d1f, #1e1b4b 52%, #311035)' }],
      }).success,
    ).toBe(true);

    expect(
      AgentBatchExecuteInputSchema.safeParse({
        operations: [{ type: 'set_background', color: 'radial(#fde68a, #f59e0b 60%, #111827)' }],
      }).success,
    ).toBe(true);

    const bad = AgentBatchExecuteInputSchema.safeParse({
      operations: [{ type: 'set_background', backgroundColor: 'not-a-color' }],
    });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(JSON.stringify(bad.error)).toContain('is not a colour');
    }
  });

  it('emits guarded __ppBatchBgGrad rectangle code for gradient backgrounds and clears prior gradient on solid reset', () => {
    const gradCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'set_canvas_size', width: 1920, height: 1080 },
        { type: 'set_background', backgroundColor: 'linear(180deg, #0b1026, #311035)' },
      ],
    });
    expect(gradCode).toContain('__ppBatchBgGrad');
    expect(gradCode).toContain("app.setBackgroundColor(\"#0b1026\")");
    expect(gradCode).toContain('stops: [["#0b1026", 0], ["#311035", 1]]');

    const solidCode = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'set_background', backgroundColor: '#111827' }],
    });
    expect(solidCode).toContain('__ppBatchBgGrad');
    expect(solidCode).toContain('app.setBackgroundColor("#111827")');
  });
});

describe('compact MCP tool replies', () => {
  it('deduplicates repeated governor warnings, engineWarnings, and receipts.notes while serializing compact JSON', async () => {
    const repeatedWarn = 'first keyframe easing is unused';
    const repeatedEngineWarn = {
      code: 'keyframe_first_easing_unused',
      message: repeatedWarn,
      itemId: 'item_1',
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        operations: [{ type: 'create', itemType: 'circle', position: [100, 100], properties: { radius: 20 } }],
      },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: {
              success: true,
              completed: 1,
              itemIds: ['item_1'],
              results: [{ success: true, result: { itemId: 'item_1', type: 'circle', position: { x: 100, y: 100 } } }],
            },
            report: {
              warnings: [repeatedWarn, repeatedWarn, repeatedWarn],
              engineWarnings: [repeatedEngineWarn, { ...repeatedEngineWarn, itemId: 'item_2' }, { ...repeatedEngineWarn, itemId: 'item_3' }],
              items: { created: 1 },
              receipts: {
                calls: 3,
                byDoor: { animate: 3 },
                notes: [
                  { door: 'animate', note: 'same note' },
                  { door: 'animate', note: 'same note' },
                  { door: 'animate', note: 'same note' },
                ],
              },
            },
          }),
        },
      } as never,
    );

    const text = (res.content?.[0] as { text: string }).text;
    // Compact single-line JSON (no pretty-print indentation)
    expect(text).not.toContain('\n  ');
    const body = JSON.parse(text) as {
      result: { resultsOmitted?: number };
      governor: { warnings: string[]; engineWarnings: Array<{ code: string; repeatCount?: number }> };
      receipts: { notes: unknown[]; notesOmitted?: number };
    };
    expect(body.result.resultsOmitted).toBe(1);
    expect(body.governor.warnings).toEqual([repeatedWarn]);
    expect(body.governor.engineWarnings).toHaveLength(1);
    expect(body.governor.engineWarnings[0]?.repeatCount).toBe(3);
    expect(body.receipts.notes).toHaveLength(1);
    expect(body.receipts.notesOmitted).toBe(2);
  });

  it('caps pinepaper_lint_scene suggestions to 5 by default and records suggestionsOmitted', async () => {
    const manySuggestions = Array.from({ length: 12 }, (_, i) => ({
      relationType: 'orbits',
      confidence: 0.9 - i * 0.02,
      sourceId: `item_${i + 1}`,
      targetId: 'center',
    }));
    const res = await handleToolCall(
      'pinepaper_lint_scene',
      {},
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: {
              success: true,
              density: 0.5,
              suggestions: manySuggestions,
              relations: [],
            },
          }),
        },
      } as never,
    );
    const text = (res.content?.[0] as { text: string }).text;
    const body = JSON.parse(text) as { result: { suggestions: unknown[]; suggestionsOmitted?: number } };
    expect(body.result.suggestions).toHaveLength(5);
    expect(body.result.suggestionsOmitted).toBe(7);
  });

  it('groups repeated lint warnings with large clusterMembers down to a compact summary', async () => {
    const members = Array.from({ length: 55 }, (_, i) => `item_${i + 1}`);
    const warnings = members.map((id) => ({
      code: 'ANIMATION_ON_PART_NOT_WHOLE',
      severity: 'warning',
      itemId: id,
      animationType: 'keyframe',
      clusterMembers: members,
      message: 'Animating individual parts instead of the group container.',
    }));
    const res = await handleToolCall(
      'pinepaper_lint_scene',
      {},
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: { success: true, density: { itemCount: 55 }, suggestions: [], warnings, relations: [] },
          }),
        },
      } as never,
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(2000);
    const body = JSON.parse(text) as {
      result: { warnings: Array<{ code: string; count: number; clusterSize: number; clusterSample: string[]; sampleItemIds: string[] }> };
    };
    expect(body.result.warnings).toHaveLength(1);
    expect(body.result.warnings[0]?.code).toBe('ANIMATION_ON_PART_NOT_WHOLE');
    expect(body.result.warnings[0]?.count).toBe(55);
    expect(body.result.warnings[0]?.clusterSize).toBe(55);
    expect(body.result.warnings[0]?.clusterSample).toHaveLength(6);
    expect(body.result.warnings[0]?.sampleItemIds).toHaveLength(5);
  });

  it('strips modify/keyframe/timeline routine echoes and deduplicates repeated note strings in batch replies', async () => {
    const entries = Array.from({ length: 33 }, (_, i) => ({
      success: true,
      result: {
        success: true,
        itemId: `item_${i + 1}`,
        modified: true,
        duration: 4,
        loop: false,
        note: "easing 'easeOut' on first keyframe only applies during hold/delay",
      },
    }));
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        operations: [{ type: 'create', itemType: 'circle', position: [100, 100], properties: { radius: 20 } }],
      },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: { success: true, itemIds: [], results: entries },
          }),
        },
      } as never,
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(600);
    const body = JSON.parse(text) as {
      result: { results: unknown[]; resultsOmitted: number; notes: Array<{ note: string; count: number }> };
    };
    expect(body.result.results).toEqual([]);
    expect(body.result.resultsOmitted).toBe(33);
    expect(body.result.notes).toEqual([
      { note: "easing 'easeOut' on first keyframe only applies during hold/delay", count: 33 },
    ]);
  });

  it('groups lint warnings with same code even when per-item message varies', async () => {
    const members = Array.from({ length: 90 }, (_, i) => `item_${i + 1}`);
    const warnings = members.map((id) => ({
      code: 'ANIMATION_ON_PART_NOT_WHOLE',
      severity: 'warning',
      itemId: id,
      clusterMembers: members,
      message: `Animation on ${id} targets part rather than container`,
    }));
    const res = await handleToolCall(
      'pinepaper_lint_scene',
      {},
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({
            success: true,
            result: { success: true, density: { itemCount: 90 }, suggestions: [], warnings, relations: [] },
          }),
        },
      } as never,
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(1000);
    const body = JSON.parse(text) as { result: { warnings: Array<{ code: string; count: number }> } };
    expect(body.result.warnings).toHaveLength(1);
    expect(body.result.warnings[0]?.code).toBe('ANIMATION_ON_PART_NOT_WHOLE');
    expect(body.result.warnings[0]?.count).toBe(90);
  });

  it('trims long frameHashes.hashes arrays in compactExportStructured while keeping digest and count', async () => {
    const { compactExportStructured } = await import('../../tools/handlers.js');
    const full = {
      success: true,
      filePath: '/tmp/out.mp4',
      video: {
        duration: 4,
        fps: 30,
        frameHashes: {
          algorithm: 'fnv1a-32/rgba',
          digest: 'abc123:120',
          count: 120,
          unread: 0,
          hashes: Array.from({ length: 120 }, (_, i) => `h${i}`),
        },
      },
    };
    const compact = compactExportStructured(full);
    const fh = (compact.video as { frameHashes: Record<string, unknown> }).frameHashes;
    expect(fh.digest).toBe('abc123:120');
    expect(fh.count).toBe(120);
    expect(fh.hashes).toBeUndefined();
    expect(fh.hashesOmitted).toBe(120);
  });
});

describe('custom relation ergonomics and anchor aliases', () => {
  it('accepts scalar param defaults and wraps function/arrow bodies in generateRegisterCustomRelation', async () => {
    const { RegisterCustomRelationInputSchema } = await import('../../types/schemas.js');
    const parsed = RegisterCustomRelationInputSchema.safeParse({
      name: 'rainfall',
      params: { speed: 800, label: 'drop' },
      computeFunction: 'function(fromPosition, toPosition, params, delta, time) { return { y: (fromPosition.y + params.speed * time) % 1080 }; }',
      applyFunction: '(item, target, computed) => { item.position.y = computed.y; }',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.params?.speed).toEqual({ type: 'number', default: 800 });
      expect(parsed.data.params?.label).toEqual({ type: 'string', default: 'drop' });
    }
    const code = codeGenerator.generateRegisterCustomRelation({
      name: 'rainfall',
      params: { speed: 800 } as never,
      computeFunction: 'function(fromPosition, toPosition, params, delta, time) { return { y: (fromPosition.y + params.speed * time) % 1080 }; }',
      applyFunction: '(item, target, computed) => { item.position.y = computed.y; }',
    });
    expect(code).toContain('return (function(fromPosition, toPosition, params, delta, time)');
    expect(code).toContain('(fromPosition, toPosition, params, delta, time);');
    expect(code).toContain('return ((item, target, computed) =>');
    expect(code).toContain('(item, target, computed, params);');
  });

  it('normalizes left-center and top-center anchor aliases while refusing unknown anchors', () => {
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'text', position: [100, 200], properties: { content: 'Hi', anchor: 'left-center' } },
        { type: 'create', itemType: 'text', position: [100, 200], properties: { content: 'Top', anchor: 'top-center' } },
      ],
    });
    expect(code).toContain('"anchor": "left"');
    expect(code).toContain('"anchor": "top"');
    expect(code).not.toContain('is not one of');

    const bad = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'text', position: [100, 200], properties: { content: 'Bad', anchor: 'diagonal-foo' } },
      ],
    });
    expect(bad).toContain('is not one of');
  });
});

describe('operationsFile loading, track/warning dedup, and compactExportStructured', () => {
  it('loads operationsFile from export dir (object or array), merges flags, and rejects traversal/dual/oversized inputs', async () => {
    const { mkdtempSync, rmSync, writeFileSync, symlinkSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'pp-batch-file-'));
    const outside = mkdtempSync(join(tmpdir(), 'pp-batch-out-'));
    const prevExportDir = process.env.PINEPAPER_EXPORT_DIR;
    const prevAllowLocal = process.env.PINEPAPER_ALLOW_LOCAL_FILES;
    process.env.PINEPAPER_EXPORT_DIR = dir;
    delete process.env.PINEPAPER_ALLOW_LOCAL_FILES;
    try {
      const { handleToolCall } = await import('../../tools/handlers.js');
      writeFileSync(
        join(dir, 'scene.batch.json'),
        JSON.stringify({
          operations: [
            { type: 'set_canvas_size', width: 1280, height: 720 },
            { type: 'set_background', backgroundColor: 'linear(180deg, #090d1f, #311035)' },
            { type: 'create', itemType: 'circle', position: { x: 640, y: 360 }, properties: { radius: 80, fillColor: '#fbbf24' } },
          ],
          atomic: false,
        }),
      );
      writeFileSync(
        join(dir, 'arr.batch.json'),
        JSON.stringify([
          { type: 'set_canvas_size', width: 800, height: 600 },
        ]),
      );
      writeFileSync(join(outside, 'secret.json'), JSON.stringify([{ type: 'set_background', backgroundColor: '#000' }]));
      symlinkSync(join(outside, 'secret.json'), join(dir, 'escape.json'));

      const okObj = await handleToolCall(
        'pinepaper_agent_batch_execute',
        { operationsFile: 'scene.batch.json' },
        { executeInBrowser: false, executionMode: 'code' },
      );
      expect(okObj.isError).toBeFalsy();
      const objText = (okObj.content?.[0] as { text: string }).text;
      expect(objText).toContain('Batch executed 3 operations');
      expect(objText).not.toContain('(atomic)');

      const okArr = await handleToolCall(
        'pinepaper_agent_batch_execute',
        { operationsFile: 'arr.batch.json' },
        { executeInBrowser: false, executionMode: 'code' },
      );
      expect(okArr.isError).toBeFalsy();
      expect((okArr.content?.[0] as { text: string }).text).toContain('Batch executed 1 operations');

      const bothRes = await handleToolCall(
        'pinepaper_agent_batch_execute',
        { operationsFile: 'arr.batch.json', operations: [{ type: 'set_background', backgroundColor: '#111' }] },
        { executeInBrowser: false, executionMode: 'code' },
      );
      expect(bothRes.isError).toBe(true);
      expect((bothRes.content?.[0] as { text: string }).text).toContain('not both');

      const travRes = await handleToolCall(
        'pinepaper_agent_batch_execute',
        { operationsFile: '../../etc/passwd' },
        { executeInBrowser: false, executionMode: 'code' },
      );
      expect(travRes.isError).toBe(true);
      expect((travRes.content?.[0] as { text: string }).text).toMatch(/PINEPAPER_ALLOW_LOCAL_FILES|export folder|outside/i);

      const symRes = await handleToolCall(
        'pinepaper_agent_batch_execute',
        { operationsFile: 'escape.json' },
        { executeInBrowser: false, executionMode: 'code' },
      );
      expect(symRes.isError).toBe(true);
      expect((symRes.content?.[0] as { text: string }).text).toMatch(/PINEPAPER_ALLOW_LOCAL_FILES|export folder|outside/i);

      // Oversized >10 MB check
      writeFileSync(join(dir, 'huge.json'), ' '.repeat(10 * 1024 * 1024 + 32));
      const hugeRes = await handleToolCall(
        'pinepaper_agent_batch_execute',
        { operationsFile: 'huge.json' },
        { executeInBrowser: false, executionMode: 'code' },
      );
      expect(hugeRes.isError).toBe(true);
      expect((hugeRes.content?.[0] as { text: string }).text).toContain('max allowed is 10 MB');
    } finally {
      if (prevExportDir === undefined) delete process.env.PINEPAPER_EXPORT_DIR;
      else process.env.PINEPAPER_EXPORT_DIR = prevExportDir;
      if (prevAllowLocal === undefined) delete process.env.PINEPAPER_ALLOW_LOCAL_FILES;
      else process.env.PINEPAPER_ALLOW_LOCAL_FILES = prevAllowLocal;
      rmSync(dir, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('collapses repeated track.note and per-op warnings in batch replies into compact summaries', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const entries = Array.from({ length: 30 }, (_, i) => ({
      index: i,
      success: true,
      result: {
        success: true,
        itemId: `item_${i + 1}`,
        duration: 4,
        loop: false,
        note: "easing 'easeInOut' is on the first keyframe",
        track: { replaced: true, previousKeys: 2, note: 'replaced existing keyframe track' },
        warnings: [{ code: 'keyframe_first_easing_unused', itemId: `item_${i + 1}`, easing: 'easeInOut', message: 'Put easing on the arrival key' }],
      },
    }));
    const ops = entries.map((_, i) => ({ type: 'keyframe_animate', itemId: `item_${i + 1}`, keys: { time: [0, 1], x: [0, 100] } }));
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: ops },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({ success: true, result: { success: true, itemIds: [], results: entries } }),
        },
      } as never,
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(800);
    const body = JSON.parse(text) as {
      result: {
        results: unknown[];
        resultsOmitted: number;
        notes: Array<{ note: string; count: number }>;
        warnings: Array<{ code: string; count: number; sampleItemIds: string[] }>;
      };
    };
    expect(body.result.results).toEqual([]);
    expect(body.result.resultsOmitted).toBe(30);
    expect(body.result.notes).toHaveLength(2);
    expect(body.result.notes[0]?.count).toBe(30);
    expect(body.result.warnings).toHaveLength(1);
    expect(body.result.warnings[0]?.code).toBe('keyframe_first_easing_unused');
    expect(body.result.warnings[0]?.count).toBe(30);
    expect(body.result.warnings[0]?.sampleItemIds).toEqual(['item_1', 'item_2', 'item_3', 'item_4', 'item_5']);
  });

  it('compacts verbose 4.9KB export metadata down to <1KB while preserving test contracts', async () => {
    const { compactExportStructured } = await import('../../tools/handlers.js');
    const realistic = {
      success: true,
      platform: 'auto',
      framing: 'canvas',
      format: 'mp4',
      retained: true,
      exportId: 'pp-export-1.mp4',
      mimeType: 'video/mp4',
      size: 2065439,
      chunkBytes: 1048576,
      chunks: 2,
      studioBuild: '0.6.0-beta',
      liveBuild: '0.6.0-beta',
      dimensions: { width: 1280, height: 720 },
      filePath: '/tmp/out.mp4',
      fileSize: 2065439,
      fidelity: { available: true, warnings: [], checked: { animated: true }, note: 'this scene loses nothing to mp4' },
      video: {
        duration: 4,
        fps: 30,
        codec: 'avc1.64001f',
        bitExact: true,
        achievedBitrate: 4123698,
        encode: { container: 'mp4', codec: 'avc1.64001f', width: 1280, height: 720, fps: 30, frames: 120 },
        determinism: { blob: 'x'.repeat(2000) },
        frameReadback: { method: 'copyTo', checked: 0 },
        frameWait: { steps: 121 },
        encoderRan: { codec: 'avc1.64001f' },
        bitrateReport: { achieved: 4123698 },
        quantizer: 30,
        frameHashes: { algorithm: 'fnv1a-32/rgba', digest: 'abc123:120', count: 120, hashes: Array.from({ length: 120 }, (_, i) => `h${i}`) },
        frames: { fed: 120, distinct: 120, sampled: true, changes: 119, outputMoves: true },
      },
      audio: {
        codec: 'mp4a.40.2',
        silent: true,
        source: 'pre-built silent AAC-LC frames (no encoder)',
        frames: 188,
        mediaDurationS: 4.01,
        measuredFromOutput: true,
        outputEditList: { mediaTime: 0, segmentDuration: 4000, mediaTimescale: 48000 },
      },
      file: {
        sha256: 'deadbeef',
        bytes: 2065439,
        frameDigest: 'abc123:120',
        probe: { container: 'mp4', codec: 'avc1.64001f', width: 1280, height: 720 },
        probeCheck: { tool: 'ffprobe', ok: true, file: { container: 'mov,mp4', extra: 'y'.repeat(200) } },
      },
      parallel: { used: false },
      bitrateCap: { requested: false },
    };
    const compacted = compactExportStructured(realistic);
    expect(JSON.stringify(compacted).length).toBeLessThan(1000);
    expect(compacted.fidelity).toBeUndefined();
    expect(compacted.platform).toBeUndefined();
    expect((compacted.video as Record<string, unknown>).determinism).toBeUndefined();
    expect((compacted.video as { frameHashes: Record<string, unknown> }).frameHashes.digest).toBe('abc123:120');
    expect((compacted.video as { encode: Record<string, unknown> }).encode.codec).toBe('avc1.64001f');
    expect((compacted.file as { probeCheck: Record<string, unknown> }).probeCheck).toEqual({ ok: true });
    expect((compacted.audio as Record<string, unknown>).silent).toBe(true);
  });

  it('caps itemIds arrays larger than 40 items in non-verbose batch replies', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const manyIds = Array.from({ length: 120 }, (_, i) => `item_${i + 1}`);
    const ops = manyIds.map((_, i) => ({
      type: 'create',
      itemType: 'circle',
      position: { x: 100 + i, y: 100 },
      properties: { radius: 4, fillColor: '#fff' },
    }));
    const entries = manyIds.map((id, i) => ({
      index: i,
      success: true,
      result: { success: true, itemId: id, type: 'circle', position: { x: 100 + i, y: 100 } },
    }));
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: ops },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({ success: true, result: { success: true, itemIds: manyIds, results: entries } }),
        },
      } as never,
    );
    const text = (res.content?.[0] as { text: string }).text;
    const body = JSON.parse(text) as {
      result: { itemIds: string[]; itemIdsCount: number; itemIdsOmitted: number; resultsOmitted: number };
    };
    expect(body.result.itemIdsCount).toBe(120);
    expect(body.result.itemIdsOmitted).toBe(104);
    expect(body.result.itemIds).toEqual([
      ...manyIds.slice(0, 12),
      '...',
      ...manyIds.slice(-4),
    ]);
    expect(body.result.resultsOmitted).toBe(120);
  });

  it('compiles camera_animates relation in agent batch execute without item lookup', () => {
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'relation',
          sourceId: 'camera',
          relationType: 'camera_animates',
          relationOptions: {
            keyframes: [
              { time: 0, zoom: 1, focus: [640, 360], easing: 'easeInOut' },
              { time: 4, zoom: 1.06, focus: [660, 354] },
            ],
            duration: 4,
          },
        },
      ],
    });
    expect(code).toContain("camera_animates");
    expect(code).toContain("app.camera.animate");
    expect(code).not.toContain("app.getItemById(\"camera\")");
  });

  it('compacts warningCode/note echoes and loaded font receipts in batch replies down to <1.5KB', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const ops = Array.from({ length: 80 }, (_, i) => ({
      type: 'create',
      itemType: 'text',
      position: { x: 100 + i, y: 100 },
      properties: { content: 'X', fontSize: 20, fillColor: '#fff' },
    }));
    const entries = [
      {
        index: 0,
        success: true,
        result: {
          itemId: 'item_1',
          type: 'text',
          position: { x: 100, y: 100 },
          font: { family: 'Inter', available: true, loadedNow: true, via: 'google-fonts' },
        },
      },
      ...Array.from({ length: 80 }, (_, i) => ({
        index: i + 1,
        success: true,
        result: {
          success: true,
          itemId: `item_${i + 1}`,
          duration: 4,
          loop: false,
          note: "easing 'easeOut' is on the first keyframe, where it has no effect by default.",
          warningCode: 'keyframe_first_easing_unused',
        },
      })),
    ];
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: ops },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: {
          connected: true,
          executeCode: async () => ({ success: true, result: { success: true, itemIds: ops.map((_, i) => `item_${i + 1}`), results: entries } }),
        },
      } as never,
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(1500);
    const body = JSON.parse(text) as {
      result: { results: unknown[]; resultsOmitted: number; warnings: Array<{ code?: string; count: number }>; fontsLoaded: string[] };
    };
    expect(body.result.results).toEqual([]);
    expect(body.result.resultsOmitted).toBe(81);
    expect(body.result.fontsLoaded).toEqual(['Inter']);
    expect(body.result.warnings).toHaveLength(1);
    expect(body.result.warnings[0]).toMatchObject({ code: 'keyframe_first_easing_unused', count: 80 });
  });

  it('caps large lint relations and edit.relations arrays while preserving only:"edit"', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const bigTimes = Array.from({ length: 40 }, (_, i) => i * 0.1);
    const makeRel = (i: number) => ({
      from: `item_${i}`,
      name: `wave-${i}`,
      to: null,
      type: 'custom_wave',
      params: { times: bigTimes, values: bigTimes, phase: i },
    });
    const makeEdit = (i: number) => ({
      from: `item_${i}`,
      relationType: 'custom_wave',
      change: { type: 'relation', sourceId: `wave-${i}`, relationType: 'custom_wave', update: true, relationOptions: { times: bigTimes, values: bigTimes } },
    });
    const payload = {
      success: true,
      density: { itemCount: 60, edgeCount: 60 },
      relations: Array.from({ length: 60 }, (_, i) => makeRel(i + 1)),
      edit: {
        groups: [],
        relations: Array.from({ length: 60 }, (_, i) => makeEdit(i + 1)),
      },
    };
    const mockOpts = {
      executeInBrowser: true,
      executionMode: 'puppeteer',
      browserController: { connected: true, executeCode: async () => ({ success: true, result: structuredClone(payload) }) },
    } as never;
    const res = await handleToolCall('pinepaper_lint_scene', {}, mockOpts);
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(6000);
    const body = JSON.parse(text) as { result: { relations: unknown[]; relationsOmitted: number; edit: { relations: unknown[]; relationsOmitted: number } } };
    expect(body.result.relations).toHaveLength(10);
    expect(body.result.relationsOmitted).toBe(50);
    expect(body.result.edit.relations).toHaveLength(8);
    expect(body.result.edit.relationsOmitted).toBe(52);

    const editOnly = await handleToolCall('pinepaper_lint_scene', { only: 'edit' }, {
      executeInBrowser: true,
      executionMode: 'puppeteer',
      browserController: {
        connected: true,
        executeCode: async () => ({ success: true, result: { success: true, edit: { groups: [], relations: Array.from({ length: 12 }, (_, i) => makeEdit(i + 1)) } } }),
      },
    } as never);
    const editBody = JSON.parse((editOnly.content?.[0] as { text: string }).text) as { result: { edit: { relations: unknown[] } } };
    expect(editBody.result.edit.relations).toHaveLength(12);
  });

  it('resolveExportSubpath confines paths strictly inside exportDir', async () => {
    const { resolveExportSubpath } = await import('../../utils/contact-sheet.js');
    const okRel = resolveExportSubpath('sub/sheet.png');
    expect(okRel.ok).toBe(true);
    const badRel = resolveExportSubpath('../escape.mp4');
    expect(badRel.ok).toBe(false);
    const badAbs = resolveExportSubpath('/etc/passwd');
    expect(badAbs.ok).toBe(false);
  });

  it('pinepaper_agent_batch_execute supports clearCanvas + export in one call', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const executedCodes: string[] = [];
    const fakeMp4 = Buffer.from('00000018667479706d703432', 'hex').toString('base64');
    const controller = {
      connected: true,
      executeCode: async (code: string) => {
        executedCodes.push(code);
        if (code.includes('agent_clear') || code.includes('clearCanvas')) {
          return { success: true, result: { cleared: true } };
        }
        if (code.includes('exportVideo') || code.includes('exportForPlatform') || code.includes('quickExport')) {
          return {
            success: true,
            result: {
              success: true,
              format: 'mp4',
              data: fakeMp4,
              video: { duration: 4, fps: 30, codec: 'h264', frames: { fed: 120, distinct: 120 } },
            },
          };
        }
        return {
          success: true,
          result: {
            success: true,
            itemIds: ['item_1'],
            failedCount: 0,
            results: [{ index: 0, success: true, result: { itemId: 'item_1', type: 'circle', position: { x: 100, y: 100 } } }],
          },
        };
      },
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        clearCanvas: true,
        operations: [{ type: 'create', itemType: 'circle', position: { x: 100, y: 100 }, properties: { radius: 20, fillColor: '#fff' } }],
        export: { format: 'mp4', duration: 4, fps: 30, outputPath: 'single_call_out.mp4' },
      },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: controller,
        staleBuildChecked: true,
      } as never,
    );
    expect(res.isError).toBeFalsy();
    const parsed = JSON.parse((res.content?.[0] as { text: string }).text) as {
      result: { export?: { success: boolean; filePath?: string; format?: string } };
    };
    expect(parsed.result.export?.success).toBe(true);
    expect(parsed.result.export?.format).toBe('mp4');
    expect(parsed.result.export?.filePath?.endsWith('/single_call_out.mp4')).toBe(true);
    expect(executedCodes.length).toBeGreaterThanOrEqual(3);
  });

  it('normalizeBatchDashAliases rewrites strokeDashArray/strokeDashOffset to dashArray/dashOffset across ops while leaving explicit keys untouched', () => {
    const ops = [
      { type: 'create', itemType: 'path', properties: { pathData: 'M0 0 L100 0', strokeDashArray: [100, 100], strokeDashOffset: 100 } },
      { type: 'modify', itemId: 'p1', properties: { strokeDashOffset: 0 } },
      { type: 'keyframe_animate', itemId: 'p1', keyframes: [{ time: 0, properties: { strokeDashOffset: 100 } }], keys: { time: [0, 1], strokeDashArray: [[10, 5], [10, 5]] } },
      { type: 'timeline', tweens: [{ to: 'p1', from: { strokeDashOffset: 50 }, vars: { strokeDashOffset: 0 } }] },
      { type: 'create', itemType: 'path', properties: { pathData: 'M0 0 L50 0', dashArray: [8, 4], strokeDashArray: [1, 1], dashOffset: 2, strokeDashOffset: 9 } },
    ] as Array<Record<string, unknown>>;

    const out = normalizeBatchDashAliases(ops);
    expect((out[0].properties as Record<string, unknown>).dashArray).toEqual([100, 100]);
    expect((out[0].properties as Record<string, unknown>).dashOffset).toBe(100);
    expect((out[0].properties as Record<string, unknown>).strokeDashArray).toBeUndefined();
    expect((out[1].properties as Record<string, unknown>).dashOffset).toBe(0);
    expect(((out[2].keyframes as Array<{ properties: Record<string, unknown> }>)[0].properties).dashOffset).toBe(100);
    expect((out[2].keys as Record<string, unknown>).dashArray).toEqual([[10, 5], [10, 5]]);
    expect(((out[3].tweens as Array<{ from: Record<string, unknown>; vars: Record<string, unknown> }>)[0].from).dashOffset).toBe(50);
    expect(((out[3].tweens as Array<{ from: Record<string, unknown>; vars: Record<string, unknown> }>)[0].vars).dashOffset).toBe(0);
    // Explicit dashArray/dashOffset remain untouched
    expect((out[4].properties as Record<string, unknown>).dashArray).toEqual([8, 4]);
    expect((out[4].properties as Record<string, unknown>).dashOffset).toBe(2);
  });

  it('engineReceipts collapses per-target identical warnings into repeatCount + sampleTargets while keeping singletons unchanged', () => {
    const singleNote = { door: 'create', target: { id: 'item_1' }, warnings: [{ code: 'font_weight_no_face', message: 'no 300 face' }] };
    const single = engineReceipts({ receipts: { calls: 1, byDoor: { create: 1 }, notes: [singleNote] } });
    expect(single).toEqual({ calls: 1, byDoor: { create: 1 }, notes: [singleNote] });

    const manyNotes = Array.from({ length: 10 }, (_, idx) => ({
      door: 'create',
      target: { id: `item_${idx + 1}`, name: `NORDIC-${idx}` },
      warnings: [{ code: 'font_weight_no_face', message: 'fontWeight 300 draws as 400' }],
    }));
    const collapsed = engineReceipts({ receipts: { calls: 10, byDoor: { create: 10 }, notes: manyNotes } });
    expect(collapsed?.notes.length).toBe(1);
    expect((collapsed?.notes[0] as { repeatCount: number }).repeatCount).toBe(10);
    expect((collapsed?.notes[0] as { sampleTargets: unknown[] }).sampleTargets.length).toBe(3);
    expect(collapsed?.notesOmitted).toBe(9);
  });

  it('pinepaper_agent_batch_execute compacts repeated ignoredProperties results into a grouped warning', async () => {
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          itemIds: ['item_1', 'item_2', 'item_3'],
          failedCount: 0,
          results: [
            { index: 0, success: true, result: { itemId: 'item_1', ignoredProperties: ['strokeDashArray'], warning: 'strokeDashArray is not read when creating an item.' } },
            { index: 1, success: true, result: { itemId: 'item_2', ignoredProperties: ['strokeDashArray'], warning: 'strokeDashArray is not read when creating an item.' } },
            { index: 2, success: true, result: { itemId: 'item_3', ignoredProperties: ['strokeDashArray'], warning: 'strokeDashArray is not read when creating an item.' } },
          ],
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        operations: [
          { type: 'create', itemType: 'circle', position: { x: 10, y: 10 }, properties: { radius: 5, fillColor: '#fff' } },
          { type: 'create', itemType: 'circle', position: { x: 20, y: 20 }, properties: { radius: 5, fillColor: '#fff' } },
          { type: 'create', itemType: 'circle', position: { x: 30, y: 30 }, properties: { radius: 5, fillColor: '#fff' } },
        ],
      },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller as never } as never,
    );
    expect(res.isError).toBeFalsy();
    const parsed = JSON.parse((res.content?.[0] as { text: string }).text) as {
      result: {
        results: unknown[];
        resultsOmitted?: number;
        warnings?: Array<{ code?: string; message: string; count: number; sampleItemIds?: string[] }>;
      };
    };
    expect(parsed.result.results).toEqual([]);
    expect(parsed.result.resultsOmitted).toBe(3);
    expect(parsed.result.warnings).toEqual([
      {
        code: 'ignored_properties',
        message: 'strokeDashArray is not read when creating an item.',
        count: 3,
        sampleItemIds: ['item_1', 'item_2', 'item_3'],
      },
    ]);
  });

  it('parseGradientString and AgentBatchExecuteInputSchema accept radial shape/extent/position prefixes and reject bogus ones', () => {
    expect(parseGradientString('radial(circle, #fde68a, transparent)')?.stops).toHaveLength(2);
    expect(parseGradientString('radial-gradient(ellipse at 50% 40%, #f59e0b 0%, #111827 100%)')?.stops).toHaveLength(2);
    expect(parseGradientString('radial(closest-side at center, rgba(255,200,120,0.4), transparent)')?.stops).toHaveLength(2);
    expect(parseGradientString('radial(bogus, #fff, #000)')).toBeNull();

    expect(
      AgentBatchExecuteInputSchema.safeParse({
        operations: [
          { type: 'set_background', backgroundColor: 'radial(circle at 30% 40%, #fde68a, transparent)' },
        ],
      }).success,
    ).toBe(true);
    expect(
      AgentBatchExecuteInputSchema.safeParse({
        operations: [
          { type: 'set_background', backgroundColor: 'radial(bogus, #fff, #000)' },
        ],
      }).success,
    ).toBe(false);
  });

  it('pinepaper_agent_batch_execute preserves result.export even when out-of-bounds items append boundsWarning', async () => {
    const fakeMp4 = Buffer.from('00000018667479706d703432', 'hex').toString('base64');
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async (code: string) => {
        if (code.includes('agent_clear') || code.includes('clearCanvas')) {
          return { success: true, result: { cleared: true } };
        }
        if (code.includes('exportVideo') || code.includes('exportForPlatform') || code.includes('quickExport')) {
          return {
            success: true,
            result: {
              success: true,
              format: 'mp4',
              data: fakeMp4,
              video: { duration: 4, fps: 30, codec: 'h264', frames: { fed: 120, distinct: 120 } },
            },
          };
        }
        return {
          success: true,
          result: {
            success: true,
            itemIds: ['item_1'],
            failedCount: 0,
            results: [{ index: 0, success: true, result: { itemId: 'item_1', type: 'ellipse' } }],
          },
        };
      },
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      {
        clearCanvas: true,
        operations: [
          { type: 'set_canvas_size', width: 1280, height: 720 },
          { type: 'create', itemType: 'ellipse', position: { x: -30, y: 240 }, properties: { width: 100, height: 40, fillColor: '#fff' } },
        ],
        export: { format: 'mp4', duration: 4, fps: 30, outputPath: 'oob_export_out.mp4' },
      },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: controller as never,
        staleBuildChecked: true,
      } as never,
    );
    expect(res.isError).toBeFalsy();
    const text = (res.content?.[0] as { text: string }).text;
    const warnIdx = text.indexOf('\n\nWARNING:');
    expect(warnIdx).toBeGreaterThan(0);
    const parsed = JSON.parse(text.slice(0, warnIdx)) as {
      result: { export?: { success: boolean; filePath?: string; format?: string } };
    };
    expect(parsed.result.export?.success).toBe(true);
    expect(parsed.result.export?.format).toBe('mp4');
    expect(parsed.result.export?.filePath?.endsWith('/oob_export_out.mp4')).toBe(true);
    expect(text.slice(warnIdx)).toContain('positioned outside canvas bounds');
  });

  it('compacts repeated firstKeyWarning entries across 50 items to < 1024 bytes', async () => {
    const ops = Array.from({ length: 50 }, (_, i) => ({
      type: 'keyframe_animate',
      itemId: `b1-item-${i}`,
      keyframes: [
        { time: 0.65, properties: { opacity: 1 } },
        { time: 1.0, properties: { opacity: 0 } },
      ],
    }));
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          itemIds: [],
          failedCount: 0,
          results: Array.from({ length: 50 }, (_, i) => ({
            index: i,
            success: true,
            result: {
              success: true,
              itemId: `b1-item-${i}`,
              keyframeCount: 2,
              replaced: true,
              firstKeyWarning: 'first key is at time 0.65 (animated properties: opacity). Add a time 0 hold key so the property stays at its created value until then.',
            },
          })),
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: ops },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller as never, staleBuildChecked: true } as never,
    );
    expect(res.isError).toBeFalsy();
    const rawText = (res.content?.[0] as { text: string }).text;
    expect(rawText.length).toBeLessThan(1024);
    const parsed = JSON.parse(rawText) as {
      result: {
        results: unknown[];
        resultsOmitted?: number;
        warnings?: Array<{ code?: string; message: string; count: number; sampleItemIds?: string[] }>;
      };
    };
    expect(parsed.result.results).toEqual([]);
    expect(parsed.result.resultsOmitted).toBe(50);
    expect(parsed.result.warnings).toHaveLength(1);
    expect(parsed.result.warnings?.[0]?.code).toBe('first_key_warning');
    expect(parsed.result.warnings?.[0]?.count).toBe(50);
    expect(parsed.result.warnings?.[0]?.sampleItemIds).toEqual(['b1-item-0', 'b1-item-1', 'b1-item-2', 'b1-item-3', 'b1-item-4']);
  });

  it('finalizeSavedExportOutputs rewrites resource_link uri and name when outputPath moves a saved export', async () => {
    const fakeMp4 = Buffer.from('00000018667479706d703432', 'hex').toString('base64');
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          format: 'mp4',
          data: fakeMp4,
          video: { duration: 4, fps: 30, codec: 'h264', frames: { fed: 120, distinct: 120 } },
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_export',
      { format: 'mp4', duration: 4, fps: 30, outputPath: 'moved_resource_link_test.mp4' },
      {
        executeInBrowser: true,
        executionMode: 'puppeteer',
        browserController: controller as never,
        staleBuildChecked: true,
      } as never,
    );
    expect(res.isError).toBeFalsy();
    const sc = res.structuredContent as { filePath?: string };
    expect(sc.filePath?.endsWith('/moved_resource_link_test.mp4')).toBe(true);
    const link = res.content?.find((c) => c.type === 'resource_link') as { type: 'resource_link'; uri: string; name: string } | undefined;
    expect(link).toBeDefined();
    expect(link?.name).toBe('moved_resource_link_test.mp4');
    expect(link?.uri).toBe(pathToFileURL(sc.filePath!).href);
    const textBlock = (res.content?.[0] as { text: string }).text;
    expect(textBlock).toContain(`File: ${sc.filePath}`);
    if (sc.filePath) {
      try { unlinkSync(sc.filePath); } catch { /* ignore cleanup */ }
    }
  });

  it('compiles 4-beat b1-*/b2-*/b3-*/lockup-* duration:0 hard-cut kinetic timelines without errors', () => {
    const ops: Array<Record<string, unknown>> = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      { type: 'create', itemType: 'rectangle', position: { x: 640, y: 360 }, properties: { width: 1280, height: 720, fillColor: '#0b1020', opacity: 1, name: 'b1-bg' } },
      { type: 'create', itemType: 'text', position: { x: 640, y: 360 }, properties: { content: 'FIRST', fontSize: 120, color: '#f8fafc', opacity: 1, name: 'b1-word' } },
      { type: 'create', itemType: 'rectangle', position: { x: 640, y: 360 }, properties: { width: 1280, height: 720, fillColor: '#f8fafc', opacity: 0, name: 'b2-bg' } },
      { type: 'create', itemType: 'text', position: { x: 640, y: 360 }, properties: { content: 'SECOND', fontSize: 120, color: '#0b1020', opacity: 0, name: 'b2-word' } },
      { type: 'create', itemType: 'rectangle', position: { x: 640, y: 360 }, properties: { width: 1280, height: 720, fillColor: '#dc2626', opacity: 0, name: 'b3-bg' } },
      { type: 'create', itemType: 'text', position: { x: 640, y: 360 }, properties: { content: 'THIRD', fontSize: 120, color: '#ffffff', opacity: 0, name: 'b3-word' } },
      { type: 'create', itemType: 'rectangle', position: { x: 640, y: 360 }, properties: { width: 1280, height: 720, fillColor: '#09090b', opacity: 0, name: 'lockup-bg' } },
      { type: 'create', itemType: 'text', position: { x: 640, y: 360 }, properties: { content: 'BRAND MARK', fontSize: 84, color: '#facc15', opacity: 0, name: 'lockup-word' } },
      {
        type: 'timeline',
        defaults: { ease: 'expo.out' },
        tweens: [
          { to: 'b1-word', from: { scale: 0.85, y: 390 }, vars: { scale: 1, y: 360 }, duration: 0.35, at: 0.0 },
          { to: 'b1-*', vars: { opacity: 0 }, duration: 0, at: 0.65 },
          { to: 'b2-*', vars: { opacity: 1 }, duration: 0, at: 0.65 },
          { to: 'b2-word', from: { scale: 1.15, x: 560 }, vars: { scale: 1, x: 640 }, duration: 0.32, at: 0.65 },
          { to: 'b2-*', vars: { opacity: 0 }, duration: 0, at: 1.35 },
          { to: 'b3-*', vars: { opacity: 1 }, duration: 0, at: 1.35 },
          { to: 'b3-word', from: { y: 420 }, vars: { y: 360 }, duration: 0.32, ease: 'power3.out', at: 1.35 },
          { to: 'b3-*', vars: { opacity: 0 }, duration: 0, at: 2.05 },
          { to: 'lockup-*', vars: { opacity: 1 }, duration: 0, at: 2.05 },
          { to: 'lockup-word', from: { scale: 0.9 }, vars: { scale: 1 }, duration: 0.38, at: 2.05 },
        ],
      },
    ];
    const compiled = compileBatchTimelines(ops);
    expect(compiled.errors).toEqual([]);
    const plan = compiled.plans.get(ops.length - 1);
    expect(plan).toBeDefined();
    expect(plan!.tracks.length).toBeGreaterThanOrEqual(8);
    const b1Track = plan!.tracks.find((t) => t.ref === 'b1-word');
    const lockupTrack = plan!.tracks.find((t) => t.ref === 'lockup-word');
    expect(b1Track?.keyframes.some((k) => (Math.abs(k.time - 0.65) < 0.02 || Math.abs(k.time - 0.651) < 0.02) && k.properties.opacity === 0)).toBe(true);
    expect(lockupTrack?.keyframes.some((k) => Math.abs(k.time - 2.05) < 0.02 || Math.abs(k.time - 2.051) < 0.02)).toBe(true);
  });

  it('batchOpCountWarning flags batches above threshold and ignores compact batches', () => {
    const compactOps = Array.from({ length: BATCH_OP_COUNT_WARNING_THRESHOLD }, () => ({ type: 'create', itemType: 'circle' }));
    const bloatedOps = Array.from({ length: BATCH_OP_COUNT_WARNING_THRESHOLD + 1 }, () => ({ type: 'create', itemType: 'circle' }));
    expect(batchOpCountWarning({ kind: 'project', filePath: 'a.pp.json', parsed: {} } as never)).toBeNull();
    expect(batchOpCountWarning({ kind: 'batch', filePath: 'compact.batch.json', parsed: { operations: compactOps } } as never)).toBeNull();
    const warn = batchOpCountWarning({ kind: 'batch', filePath: 'huge.batch.json', parsed: { operations: bloatedOps } } as never);
    expect(warn?.code).toBe('batch_op_count_high');
    expect(warn?.message).toContain(String(BATCH_OP_COUNT_WARNING_THRESHOLD + 1));
    expect(warn?.message).toContain('create_many');
  });

  it('exports the PinePaper Cloud skills discovery links and syncs them into skills-manifest.json', () => {
    expect(CLOUD_SKILLS_CATALOG.mcpUrl).toBe('https://cloud.pinepaper.studio/mcp');
    expect(CLOUD_SKILLS_CATALOG.indexUrl).toBe('https://cloud.pinepaper.studio/.well-known/agent-skills/index.json');
    expect(CLOUD_SKILLS_CATALOG).not.toHaveProperty('tier');
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'skills-manifest.json'), 'utf8')) as {
      cloudCatalog?: typeof CLOUD_SKILLS_CATALOG;
    };
    expect(manifest.cloudCatalog).toEqual(CLOUD_SKILLS_CATALOG);
  });

  it('generateAgentBatchExecute lifts properties.counter on text create ops and emits app.setCounter', async () => {
    const { codeGenerator } = await import('../../types/code-generator.js');
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [
        {
          type: 'create',
          itemType: 'text',
          position: { x: 120, y: 200 },
          properties: {
            content: '0.00M',
            fontSize: 52,
            color: '#ffffff',
            anchor: 'top-left',
            tabularFigures: true,
            counter: {
              from: 0,
              to: 1.92,
              decimals: 2,
              suffix: 'M',
              start: 0.3,
              duration: 1.8,
              easing: 'easeOutCubic',
              tabular: true,
            },
            name: 'kpi-1',
          },
        },
      ],
    });
    expect(code).toContain('app.setCounter');
    expect(code).toContain('"to":1.92');
    expect(code).toContain('"tabular":true');
  });

  it('compacts large timeline track arrays in non-verbose batch replies from >50KB down to <1.5KB while preserving verbose mode', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const bigTracks = Array.from({ length: 350 }, (_, i) => ({
      ref: `dot-${i}`,
      itemId: `item_${i + 1}`,
      duration: 4,
      keyframes: [
        { time: 0, properties: { opacity: 0.2, x: 100 + i } },
        { time: 2, properties: { opacity: 0.9, x: 140 + i } },
        { time: 4, properties: { opacity: 0.2, x: 180 + i } },
      ],
    }));
    const entries = [
      {
        index: 0,
        success: true,
        result: {
          success: true,
          timeline: {
            duration: 4,
            tracks: bigTracks,
            tweens: [{ to: 'dot-*', vars: { opacity: 0.9 }, duration: 2 }],
            notes: ['compiled timeline safely'],
          },
        },
      },
    ];
    const mockController = {
      connected: true,
      executeCode: async () => ({ success: true, result: { success: true, itemIds: [], results: JSON.parse(JSON.stringify(entries)) } }),
    } as never;

    const sampleOps = [
      { type: 'create', itemType: 'circle', position: { x: 100, y: 100 }, properties: { name: 'dot-0', radius: 4, color: '#ffffff' } },
      { type: 'timeline', tweens: [{ to: 'dot-*', vars: { opacity: 0.9 }, duration: 2 }] },
    ];
    const compactRes = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: sampleOps },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController },
    );
    const compactText = (compactRes.content?.[0] as { text: string }).text;
    expect(compactText.length).toBeLessThan(1500);
    const compactBody = JSON.parse(compactText) as {
      result: {
        results: unknown[];
        resultsOmitted: number;
        timelines: Array<{ duration: number; trackCount: number; tweenCount: number }>;
        notes: Array<{ note: string; count: number }>;
      };
    };
    expect(compactBody.result.results).toEqual([]);
    expect(compactBody.result.resultsOmitted).toBe(1);
    expect(compactBody.result.timelines).toEqual([{ duration: 4, trackCount: 350, tweenCount: 1 }]);
    expect(compactBody.result.notes).toEqual([{ note: 'compiled timeline safely', count: 1 }]);

    const verboseRes = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { verbose: true, operations: sampleOps },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController },
    );
    const verboseText = (verboseRes.content?.[0] as { text: string }).text;
    expect(verboseText.length).toBeGreaterThan(50_000);
  });

  it('pinepaper_agent_batch_execute collapses repeated stroke-without-fill outline notes into notes[] instead of keeping per-item results', async () => {
    const outlineNote = 'none: a strokeColor with no fill draws an outline. Pass fillColor to fill it.';
    const strokeOps = Array.from({ length: 25 }, (_, i) => ({
      type: 'create',
      itemType: 'circle',
      position: { x: 100 + i * 10, y: 100 },
      properties: { radius: 8, strokeColor: '#ffffff' },
    }));
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          itemIds: strokeOps.map((_, i) => `item_${i + 1}`),
          failedCount: 0,
          results: strokeOps.map((_, i) => ({
            index: i,
            success: true,
            result: {
              itemId: `item_${i + 1}`,
              type: 'circle',
              fill: outlineNote,
              position: { x: 100 + i * 10, y: 100 },
            },
          })),
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: strokeOps },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller },
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(800);
    const body = JSON.parse(text) as {
      result: {
        results: unknown[];
        resultsOmitted: number;
        notes: Array<{ note: string; count: number }>;
      };
    };
    expect(body.result.results).toEqual([]);
    expect(body.result.resultsOmitted).toBe(25);
    expect(body.result.notes).toEqual([{ note: outlineNote, count: 25 }]);
  });

  it('pinepaper_agent_batch_execute keeps a counter whose width is not known steady in full', async () => {
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          itemIds: ['item_1'],
          failedCount: 0,
          results: [{ index: 0, success: true, result: { itemId: 'item_1', type: 'text', tabularFigures: { applied: 'unverified', steadyWidth: false, digitSpread: 4.2 }, position: { x: 1, y: 1 } } }],
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: [{ type: 'create', itemType: 'text', position: { x: 1, y: 1 }, properties: { content: '12', tabularFigures: true } }] },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller },
    );
    const body = JSON.parse((res.content?.[0] as { text: string }).text) as { result: { results: Array<{ result: { tabularFigures?: { steadyWidth?: boolean } } }> } };
    expect(body.result.results[0]!.result.tabularFigures!.steadyWidth).toBe(false);
  });

  it('pinepaper_agent_batch_execute compacts repeated tabularFigures and propertyGaps/gapWarning entries down to < 1 KB', async () => {
    const ops = [
      ...Array.from({ length: 40 }, (_, i) => ({
        type: 'create',
        itemType: 'text',
        position: { x: 100, y: 50 + i * 15 },
        properties: { content: 'LABEL', fontSize: 16, tabularFigures: true },
      })),
      ...Array.from({ length: 30 }, (_, i) => ({
        type: 'keyframe_animate',
        itemId: `$${i}`,
        keyframes: [{ time: 0, properties: { opacity: 0, trimEnd: 0 } }, { time: 1, properties: { opacity: 1 } }],
      })),
    ];
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          itemIds: Array.from({ length: 40 }, (_, i) => `item_${i + 1}`),
          failedCount: 0,
          results: [
            ...Array.from({ length: 40 }, (_, i) => ({
              index: i,
              success: true,
              result: {
                itemId: `item_${i + 1}`,
                type: 'text',
                tabularFigures: {
                  applied: true,
                  steadyWidth: true,
                  reason: 'no-digits',
                  note: 'no digits yet: the layout applies when there are some',
                  digitSpread: 9.57,
                  width: { proportional: 122.7, tabular: 126.97 },
                },
                position: { x: 100, y: 50 + i * 15 },
              },
            })),
            ...Array.from({ length: 30 }, (_, i) => ({
              index: 40 + i,
              success: true,
              result: {
                success: true,
                itemId: `item_${i + 1}`,
                duration: 1,
                loop: false,
                propertyGaps: [{ time: 1, missing: ['trimEnd'] }],
                gapWarning: '1 keyframe(s) leave out a property other keys animate (trimEnd).',
              },
            })),
          ],
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: ops },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller },
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(1000);
    const body = JSON.parse(text) as {
      result: {
        results: unknown[];
        resultsOmitted: number;
        notes: Array<{ note: string; count: number }>;
        warnings: Array<{ code?: string; message: string; count: number }>;
      };
    };
    expect(body.result.results).toEqual([]);
    expect(body.result.resultsOmitted).toBe(70);
    expect(body.result.notes).toEqual([{ note: 'no digits yet: the layout applies when there are some', count: 40 }]);
    expect(body.result.warnings).toEqual([
      expect.objectContaining({
        code: 'property_gaps',
        message: '1 keyframe(s) leave out a property other keys animate (trimEnd).',
        count: 30,
      }),
    ]);
  });

  it('normalizeBatchEasingAliases maps GSAP easing aliases across keyframe_animate, counter, and camera_animates while keeping invalid names untouched', async () => {
    const { normalizeBatchEasingAliases } = await import('../../tools/handlers.js');
    const ops = [
      { type: 'keyframe_animate', itemId: '$0', keyframes: [{ time: 0, properties: { opacity: 0 }, easing: 'power2.out' }, { time: 1, properties: { opacity: 1 }, easing: 'bogusEase' }] },
      { type: 'keyframe_animate', itemId: '$1', keys: { time: [0, 1], x: [0, 100], easing: 'back.out' } },
      { type: 'keyframe_animate', itemId: '$2', keys: { time: [0, 1], y: [0, 50], easing: ['none', 'power3.inOut'] } },
      { type: 'create', itemType: 'text', position: { x: 10, y: 10 }, properties: { content: '0', counter: { from: 0, to: 10, easing: 'power2.out' } } },
      { type: 'relation', sourceId: 'camera', relationType: 'camera_animates', relationOptions: { keyframes: [{ time: 0, zoom: 1, focus: [0, 0], easing: 'expo.inOut' }] } },
    ] as Array<Record<string, unknown>>;
    normalizeBatchEasingAliases(ops);
    expect((ops[0]!.keyframes as Array<Record<string, unknown>>)[0]!.easing).toBe('easeOutCubic');
    expect((ops[0]!.keyframes as Array<Record<string, unknown>>)[1]!.easing).toBe('bogusEase');
    expect((ops[1]!.keys as Record<string, unknown>).easing).toBe('easeOutBack');
    expect((ops[2]!.keys as Record<string, unknown>).easing).toEqual(['linear', 'easeInOutQuart']);
    expect(((ops[3]!.properties as Record<string, unknown>).counter as Record<string, unknown>).easing).toBe('easeOutCubic');
    expect((((ops[4]!.relationOptions as Record<string, unknown>).keyframes as Array<Record<string, unknown>>)[0]!).easing).toBe('easeInOutExpo');
  });

  it('normalizeBatchOperationNames translates camelCase op type aliases (setCanvasSize, setBackground, createMany) before validation', async () => {
    const { normalizeBatchOperationNames } = await import('../../tools/batch-op-names.js');
    const { normalized, args, renamed } = (() => {
      const res = normalizeBatchOperationNames({
        operations: [
          { type: 'setCanvasSize', width: 1280, height: 720 },
          { type: 'setBackground', backgroundColor: '#0f172a' },
          { type: 'createMany', itemType: 'circle', items: [[100, 100]] },
        ],
      });
      return { ...res, normalized: res.args.operations as Array<Record<string, unknown>> };
    })();
    expect(normalized[0]!.type).toBe('set_canvas_size');
    expect(normalized[1]!.type).toBe('set_background');
    expect(normalized[2]!.type).toBe('create_many');
    expect(renamed).toEqual([
      'operations[0].type "setCanvasSize" → "set_canvas_size"',
      'operations[1].type "setBackground" → "set_background"',
      'operations[2].type "createMany" → "create_many"',
    ]);
    void args;
  });

  it('pinepaper_agent_batch_execute compacts routine import_svg results with changes:[] and size metadata under 1KB', async () => {
    const svgOps = Array.from({ length: 100 }, (_, i) => ({
      type: 'import_svg',
      svgString: `<svg width="20" height="20"><circle cx="10" cy="10" r="8"/></svg>`,
      position: { x: 100 + i, y: 100 },
    }));
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          itemIds: Array.from({ length: 100 }, (_, i) => `item_${i + 1}`),
          failedCount: 0,
          results: Array.from({ length: 100 }, (_, i) => ({
            index: i,
            success: true,
            result: {
              success: true,
              itemId: `item_${i + 1}`,
              changes: [],
              position: { x: 100 + i, y: 100 },
              size: { width: 20, height: 20 },
            },
          })),
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: svgOps },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller },
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text.length).toBeLessThan(1000);
    const body = JSON.parse(text) as { result: { results: unknown[]; resultsOmitted: number } };
    expect(body.result.results).toEqual([]);
    expect(body.result.resultsOmitted).toBe(100);
  });

  it('normalizes lowercase pi/tau in time_expression while preserving Math.pi rejection, and compacts group/capped oob warnings', async () => {
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'set_canvas_size', width: 1280, height: 720 },
        { type: 'create', itemType: 'circle', position: { x: 640, y: 360 }, properties: { radius: 20, name: 'wheel' } },
        { type: 'relation', sourceId: 'wheel', relationType: 'time_expression', relationOptions: { property: 'rotation', expression: 'atan2(1,1)*180/pi+sin(t*tau)' } },
      ],
    });
    expect(code).toContain('atan2(1,1)*180/PI+sin(t*TAU)');

    const badCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'circle', position: { x: 640, y: 360 }, properties: { radius: 20, name: 'wheel' } },
        { type: 'relation', sourceId: 'wheel', relationType: 'time_expression', relationOptions: { property: 'rotation', expression: 'Math.pi*t' } },
      ],
    });
    expect(badCode).toContain('Math.pi');
    expect(badCode).toContain('formula is not JavaScript');

    const { batchOpIgnoredPaths } = await import('../../tools/handlers.js');
    expect(batchOpIgnoredPaths({
      operations: [{ type: 'import_video', url: 'clip.mp4', fit: 'cover', clipInPoint: 0, clipOutPoint: 4, name: 'broll' }],
    })).toEqual([]);

    const oobOps = [
      { type: 'set_canvas_size', width: 1280, height: 720 },
      ...Array.from({ length: 12 }, (_, i) => ({ type: 'create', itemType: 'rectangle', position: { x: 1400 + i, y: 100 }, properties: { width: 10, height: 10 } })),
      { type: 'group', itemIds: ['$0', '$1'], groupName: 'rain-grp' },
    ];
    const controller = {
      connected: true,
      connect: async () => undefined,
      executeCode: async () => ({
        success: true,
        result: {
          success: true,
          itemIds: Array.from({ length: 13 }, (_, i) => `item_${i + 1}`),
          failedCount: 0,
          results: [
            { index: 0, success: true, result: { success: true, width: 1280, height: 720 } },
            ...Array.from({ length: 12 }, (_, i) => ({ index: i + 1, success: true, result: { itemId: `item_${i + 1}`, type: 'rectangle', position: { x: 1400 + i, y: 100 } } })),
            { index: 13, success: true, result: { success: true, groupId: 'item_13', itemId: 'item_13', groupName: 'rain-grp', itemCount: 2 } },
          ],
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: oobOps },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: controller },
    );
    const text = (res.content?.[0] as { text: string }).text;
    expect(text).toContain('... (+7 more)');
    const jsonPart = text.split('\n\nWARNING:')[0]!;
    expect(JSON.parse(jsonPart).result.results).toEqual([]);
  });
});
