import { parseGradientString } from '../../types/gradient-shorthand.js';
import { resolveOklchColor } from '../../types/css-color.js';
import { describe, expect, test } from 'bun:test';
import { normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { findBadItemRefs } from '../../cli/batch-refs.js';
import { DEFAULT_TOOLKIT, TOOLKIT_PROFILES_LIST, getToolsForToolkit } from '../../tools/toolkits.js';
import { DIRECT_INSTRUCTIONS, DIRECT_TOOL_NAMES, LANE_INSTRUCTIONS, LANE_TOOLS, applyLane } from '../../tools/lane.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { codeGenerator, SHADER_ITEM_NAMES } from '../../types/code-generator.js';
import { OntologyCompiler } from '../../ontology/ontology-compiler.js';
import { buildDefinitionValidatorContext } from '../../ontology/ontology-validator.js';
import { resolveMediaSource } from '../../tools/handlers.js';
import { compileBatchTimelines } from '../../tools/timeline.js';
import { expandBatchMacros } from '../../tools/batch-macros.js';

describe('1.7.8 zero-error normalization, neutral ontology, and opt-in direct toolkit', () => {
  test('DEFAULT_TOOLKIT remains minimal and direct profile fits <= 3,600 B total wire payload', () => {
    expect(DEFAULT_TOOLKIT).toBe('minimal');
    expect(TOOLKIT_PROFILES_LIST).toContain('direct');
    const directTools = getToolsForToolkit(PINEPAPER_TOOLS, 'direct');
    expect(directTools.map((t) => t.name)).toEqual([...DIRECT_TOOL_NAMES]);
    const payloadBytes = Buffer.byteLength(DIRECT_INSTRUCTIONS + JSON.stringify(directTools), 'utf8');
    expect(payloadBytes).toBeLessThanOrEqual(3600);
  });

  test('batch normalizer lifts flat time_expression keys and expands multi-property maps', () => {
    const res1 = normalizeBatchOperationNames({
      operations: [
        { type: 'relation', sourceId: '$0', relationType: 'time_expression', prop: 'rotation', expr: 'sin(t)*15' },
        { type: 'relation', sourceId: '$0', relationType: 'time_expression', relationOptions: { x: '640+20*sin(t)', y: '360+10*cos(t)' } },
      ],
    });
    const ops = res1.args.operations as Array<Record<string, unknown>>;
    expect(ops.length).toBe(3);
    expect(ops[0].relationOptions).toEqual({ property: 'rotation', expression: 'sin(t)*15' });
    expect(ops[1].relationOptions).toEqual({ property: 'x', expression: '640+20*sin(t)' });
    expect(ops[2].relationOptions).toEqual({ property: 'y', expression: '360+10*cos(t)' });
  });

  test('batch normalizer routes GIF/image assets from import_video to import_image and resolveMediaSource hints import_image', async () => {
    const norm = normalizeBatchOperationNames({
      operations: [
        { type: 'import_video', url: './assets/anim.gif', position: [300, 300], fit: 'contain' },
      ],
    });
    const op = (norm.args.operations as Array<Record<string, unknown>>)[0];
    expect(op.type).toBe('import_image');

    const badData = await resolveMediaSource('data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    expect('error' in badData && badData.error.includes('import_image')).toBe(true);
    const badFile = await resolveMediaSource('/tmp/demo.gif');
    expect('error' in badFile && badFile.error.includes('import_image')).toBe(true);
  });

  test('batch normalizer promotes create_many flat props and derives line centroids', () => {
    const norm = normalizeBatchOperationNames({
      operations: [
        {
          type: 'create_many',
          itemType: 'line',
          name: 'seg',
          strokeColor: '#38bdf8',
          strokeWidth: 2,
          items: [{ from: [0, 0], to: [100, 0] }],
        },
      ],
    });
    const op = (norm.args.operations as Array<Record<string, unknown>>)[0];
    expect((op.properties as Record<string, unknown>).strokeColor).toBe('#38bdf8');
    expect((op.items as Array<Record<string, unknown>>)[0].position).toEqual([50, 0]);
  });

  test('batch-refs counts media imports as $N slots', () => {
    const bad = findBadItemRefs([
      { type: 'import_image', url: './a.png' },
      { type: 'import_svg', url: './b.svg' },
      { type: 'import_video', url: './c.mp4' },
      { type: 'modify', itemId: '$2', properties: { opacity: 0.5 } },
    ]);
    expect(bad).toEqual([]);
  });

  test('schema:Substance is never coerced to liquid shader and caustics is optical screen overlay', () => {
    const norm = normalizeBatchOperationNames({
      operations: [
        { type: 'create', itemType: 'schema:Substance', position: [100, 100] },
        { type: 'create', itemType: 'caustics', position: [200, 200] },
      ],
    });
    const ops = norm.args.operations as Array<Record<string, unknown>>;
    expect(ops[0].itemType).toBe('schema:Substance');
    expect(ops[1].itemType).toBe('shader');
    expect((ops[1].properties as Record<string, unknown>).shader).toBe('caustics');
    expect((ops[1].properties as Record<string, unknown>).behind).toBe(false);
    expect(SHADER_ITEM_NAMES).toContain('caustics');

    const compiled = new OntologyCompiler({ placement: 'derived' }).compile({
      'pp:nodes': [
        { '@id': 'a', '@type': 'pp:Rectangle', 'pp:x': 100, 'pp:y': 100 },
        { '@id': 'b', '@type': 'pp:Rectangle', 'pp:x': 999, 'pp:y': 999 },
        { '@id': 'bone1', '@type': 'pp:Bone' },
      ],
      'pp:edges': [
        { from: 'b', to: 'a', relation: 'below' },
      ],
    });
    expect(compiled.scene.items.map((i) => i.id)).toEqual(['a', 'b']);
    const bItem = compiled.scene.items.find((i) => i.id === 'b')!;
    expect(bItem.x).toBeUndefined();
  });

  test('batch codegen indexes createdIds[], shader name, and groupName into __byName', () => {
    const code = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'shader', position: { x: 640, y: 360 }, properties: { shader: 'caustics', name: 'beam' } },
        { type: 'group', itemIds: ['$0'], groupName: 'rig' },
        { type: 'modify', itemId: 'beam', properties: { opacity: 0.7 } },
        { type: 'modify', itemId: 'rig', properties: { rotation: 10 } },
      ],
    } as never);
    expect(code).toContain('item.data.name = "beam"');
    expect(code).toContain('result.createdIds');
    expect(code).toContain('it.data.groupName === s');
  });

  test('ontology validator populates getRule params from synced RELATION_PARAM_KEYS', () => {
    const ctx = buildDefinitionValidatorContext({ data: { items: [], relations: [] } });
    const rule = ctx.getRule('attached_to');
    expect(rule).not.toBeNull();
    expect(Object.keys(rule!.params)).toContain('offset');
    expect(Object.keys(rule!.params)).toContain('inherit_rotation');
  });

  test('lane and direct descriptions contain zero prescribed water/sunset/1-fix bias', () => {
    const all = [
      LANE_INSTRUCTIONS,
      DIRECT_INSTRUCTIONS,
      JSON.stringify(LANE_TOOLS),
      JSON.stringify(applyLane(PINEPAPER_TOOLS, DIRECT_TOOL_NAMES, 'direct')),
    ].join('\n');
    expect(all).not.toMatch(/ALWAYS use 1 op shader/i);
    expect(all).not.toMatch(/max 1 fix/i);
    expect(all).not.toMatch(/never sed -i/i);
    expect(all).not.toMatch(/post-sunset/i);
    expect(all).not.toMatch(/sheet\.png/i);
  });

  test('group op aliases name -> groupName', () => {
    const norm = normalizeBatchOperationNames({
      operations: [{ type: 'group', name: 'rig', itemIds: ['$0'] }],
    });
    const op = (norm.args.operations as Array<Record<string, unknown>>)[0];
    expect(op.groupName).toBe('rig');
    expect(op.name).toBeUndefined();
  });

  test('oklch gradient shorthand resolves perceptually with gamut mapping and promotes 14 craft/typography flat props', () => {
    expect(resolveOklchColor('oklch(0.65 0.4 150)')).toMatch(/^#[0-9a-f]{6}$/i);
    expect(resolveOklchColor('#123456')).toBe('#123456');
    const g = parseGradientString('linear(180deg, oklch(0.32 0.1 255), oklch(0.78 0.15 75))');
    expect(g).not.toBeNull();
    expect(g!.stops.length).toBe(6);
    expect(g!.stops[0]!.color).toMatch(/^#[0-9a-f]{6}$/i);

    const norm = normalizeBatchOperationNames({
      operations: [
        {
          type: 'create',
          itemType: 'rectangle',
          position: [100, 100],
          width: 200,
          height: 120,
          glass: { blur: 18 },
          motionBlur: { samples: 6 },
          rgbSplit: { amount: 2 },
          waterReflect: { y: 200 },
          relight: { intensity: 0.4 },
          paintedMedium: { medium: 'ink' },
          goo: { radius: 8 },
          stepTiming: 2,
          counter: { to: 100 },
        },
        {
          type: 'create',
          itemType: 'text',
          position: [100, 100],
          content: 'SPECIMEN',
          wordSpacing: 4,
          textTransform: 'uppercase',
          textDecoration: 'underline',
          justify: true,
        },
      ],
    });
    const ops = norm.args.operations as Array<{ properties: Record<string, unknown> }>;
    for (const k of ['glass', 'motionBlur', 'rgbSplit', 'waterReflect', 'relight', 'paintedMedium', 'goo', 'stepTiming', 'counter']) {
      expect(ops[0]!.properties[k]).toBeDefined();
    }
    for (const k of ['wordSpacing', 'textTransform', 'textDecoration']) {
      expect(ops[1]!.properties[k]).toBeDefined();
    }
    expect(ops[1]!.properties.justification).toBe('justify');
    expect(ops[1]!.properties.justify).toBeUndefined();
  });

  test('direct toolkit stays <= 3,600 B and contains zero Tailwind cliché hex anchoring', () => {
    const directTools = applyLane(PINEPAPER_TOOLS, DIRECT_TOOL_NAMES, 'direct');
    const total = DIRECT_INSTRUCTIONS + JSON.stringify(directTools);
    expect(Buffer.byteLength(total, 'utf8')).toBeLessThanOrEqual(3600);
    expect(total).not.toMatch(/#0f172a|#1e293b|#38bdf8|#f472b6/i);
    expect(total).toContain('oklch(');
    expect(total).toContain('glass');
    expect(total).toContain('localOffset');
  });

  test('__id is always declared when batchRef emits __id(...) while $N/item_1 batches omit it', () => {
    const withNamed = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'circle', position: [100, 100], properties: { name: 'a', radius: 20 } },
        { type: 'modify', itemId: 'a*', properties: { opacity: 0.5 } },
        { type: 'apply_mask', targetId: 'hero', maskType: 'circle' },
      ] as never,
    });
    expect(withNamed).toContain('const __id = function');

    const withPositionalOnly = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'circle', position: [100, 100], properties: { radius: 20 } },
        { type: 'modify', itemId: '$0', properties: { opacity: 0.5 } },
      ] as never,
    });
    expect(withPositionalOnly).not.toContain('const __id = function');
    expect(withPositionalOnly).not.toContain('__id(');
  });

  test('fill radial shorthand expands to gradient and op/keys aliases normalize cleanly', () => {
    const norm = normalizeBatchOperationNames({
      operations: [
        { op: 'size', width: 1280, height: 720 },
        { op: 'add', type: 'rectangle', position: [640, 360], width: 1280, height: 720, fill: 'radial(ellipse closest-side at 40% 45%,#1b2433,#07090d)' },
        { type: 'keyframe_animate', target: 't1', keys: [{ time: 0, x: 100 }, { time: 1, x: 200 }] },
      ],
    });
    const ops = norm.args.operations as Array<Record<string, unknown>>;
    expect(ops[0]!.type).toBe('set_canvas_size');
    expect(ops[1]!.type).toBe('create');
    expect(ops[1]!.itemType).toBe('rectangle');
    expect((ops[1]!.properties as Record<string, unknown>).fillColor).toBe('radial(ellipse closest-side at 40% 45%,#1b2433,#07090d)');
    expect(ops[2]!.itemId).toBe('t1');
    expect(ops[2]!.keys).toBeUndefined();
    expect(Array.isArray(ops[2]!.keyframes)).toBe(true);

    const js = codeGenerator.generateAgentBatchExecute({ operations: [ops[1]] as never });
    expect(js).not.toContain('"fillColor": "radial(');
    expect(js).not.toContain('"fill": "radial(');
    expect(js).toContain('radial');
  });

  test('group/relation aliases, timeline repeat:-1 duration inference, empty create_many no-op, and lane/direct budgets', () => {
    const gNorm = normalizeBatchOperationNames({
      operations: [
        { type: 'group', items: ['$0', '$1'], groupName: 'g1' },
        { type: 'group', ids: ['$2'], groupName: 'g2' },
        { type: 'group', children: ['$3'], groupName: 'g3' },
        { type: 'group', members: ['$4'], groupName: 'g4' },
      ],
    });
    const gOps = gNorm.args.operations as Array<Record<string, unknown>>;
    expect(gOps.map((o) => o.itemIds)).toEqual([['$0', '$1'], ['$2'], ['$3'], ['$4']]);
    for (const o of gOps) {
      expect(o.items).toBeUndefined();
      expect(o.ids).toBeUndefined();
      expect(o.children).toBeUndefined();
      expect(o.members).toBeUndefined();
    }

    const rNorm = normalizeBatchOperationNames({
      operations: [
        { type: 'relation', relationType: 'attached_to', source: 'hand', target: 'arm' },
        { type: 'relation', relationType: 'follows', from: 'a', to: 'b' },
        { type: 'relation', relationType: 'ribbon_trail', itemId: 'hand', targetId: 'hand' },
        { type: 'relation', relationType: 'time_expression', itemId: 'dot', targetId: null, prop: 'opacity', expr: '0.5' },
      ],
    });
    const rOps = rNorm.args.operations as Array<Record<string, unknown>>;
    expect(rOps[0]!.sourceId).toBe('hand');
    expect(rOps[0]!.targetId).toBe('arm');
    expect(rOps[1]!.sourceId).toBe('a');
    expect(rOps[1]!.targetId).toBe('b');
    expect(rOps[2]!.sourceId).toBe('hand');
    expect(rOps[3]!.sourceId).toBe('dot');

    const tlWithExport = normalizeBatchOperationNames({
      export: { format: 'mp4', duration: 6 },
      operations: [
        { type: 'create_many', itemType: 'circle', name: 'ring', items: [[10, 10], [20, 20]] },
        { type: 'timeline', tweens: [{ to: 'ring-*', from: { scale: 0.2 }, vars: { scale: 2 }, duration: 2, at: 0, stagger: 0.5, repeat: -1 }] },
      ],
    });
    const tlOps1 = tlWithExport.args.operations as Array<Record<string, unknown>>;
    expect(tlOps1[1]!.duration).toBe(6);
    expect(compileBatchTimelines(expandBatchMacros(tlOps1)).errors).toEqual([]);

    const tlNoExport = normalizeBatchOperationNames({
      operations: [
        { type: 'create_many', itemType: 'circle', name: 'ring', items: [[10, 10], [20, 20]] },
        { type: 'timeline', tweens: [{ to: 'ring-*', from: { scale: 0.2 }, vars: { scale: 2 }, duration: 2, at: 0, stagger: 0.5, repeat: -1 }] },
      ],
    });
    const tlOps2 = tlNoExport.args.operations as Array<Record<string, unknown>>;
    expect(Number(tlOps2[1]!.duration)).toBeGreaterThanOrEqual(10);
    expect(compileBatchTimelines(expandBatchMacros(tlOps2)).errors).toEqual([]);

    const ribNorm = normalizeBatchOperationNames({
      operations: [
        { type: 'relation', relation: 'ribbon_trail', source: 'hand', target: null, maxPoints: 40, color: 'oklch(0.8 0.17 10)', taper: true, blendMode: 'screen', localOffset: [10, 0] },
      ],
    });
    const ribOp = (ribNorm.args.operations as Array<Record<string, unknown>>)[0]!;
    expect(ribOp.relationType).toBe('ribbon_trail');
    expect(ribOp.sourceId).toBe('hand');
    expect((ribOp.relationOptions as Record<string, unknown>).maxPoints).toBe(40);
    expect((ribOp.relationOptions as Record<string, unknown>).localOffset).toEqual([10, 0]);
    const ribJs = codeGenerator.generateAgentBatchExecute({ operations: [ribOp] as never });
    expect(ribJs).not.toContain('oklch(0.8 0.17 10)');
    expect(ribJs).toMatch(/#[0-9a-f]{6}/i);

    const cmNorm = normalizeBatchOperationNames({
      operations: [
        { type: 'create_many', itemType: 'path', name: 'dummy', items: [] },
        { type: 'create', itemType: 'circle', position: [50, 50], radius: 10 },
      ],
    });
    expect((cmNorm.args.operations as unknown[]).length).toBe(1);
    expect(cmNorm.dropped.some((d) => d.includes('empty items[]'))).toBe(true);

    const directTools = applyLane(PINEPAPER_TOOLS, DIRECT_TOOL_NAMES, 'direct');
    expect(Buffer.byteLength(DIRECT_INSTRUCTIONS + JSON.stringify(directTools), 'utf8')).toBeLessThanOrEqual(3600);
    expect(Buffer.byteLength(LANE_INSTRUCTIONS + JSON.stringify(LANE_TOOLS), 'utf8')).toBeLessThanOrEqual(21500);
  });

  test('fixes 1.7.8 release blockers: canvas presets, hold keyframes, create image x/y/keyframes, add_filter name, __id, and unitless linear() extension', async () => {
    const { AgentBatchOperationSchema } = await import('../../types/schemas.js');
    const { isGradientString } = await import('../../types/gradient-shorthand.js');
    const { handleToolCall } = await import('../../tools/handlers.js');

    // 1. Canvas presets: tiktok stays 'tiktok', youtube maps to 'full-hd-1080p' (1920x1080), letter maps to 'letter-portrait'.
    const tiktokCode = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'set_canvas_size', preset: 'tiktok' }] as never });
    const letterCode = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'set_canvas_size', preset: 'letter' }] as never });
    const youtubeCode = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'set_canvas_size', preset: 'youtube' }] as never });
    expect(tiktokCode).toContain('app.setCanvasSize("tiktok")');
    expect(letterCode).toContain('app.setCanvasSize("letter-portrait")');
    expect(youtubeCode).toContain('app.setCanvasSize("full-hd-1080p")');

    // 2. hold: true & interpolation: 'hold' survive normalizeBatchOperationNames AND batch schema parse/codegen at top level.
    const holdNorm = normalizeBatchOperationNames({
      operations: [{
        type: 'keyframe_animate',
        itemId: 'hero',
        keyframes: [
          { time: 0, properties: { opacity: 0 }, hold: true, interpolation: 'hold', leadIn: 0.2 },
          { time: 1, properties: { opacity: 1 }, enterDuration: 0.3 },
        ],
      }],
    });
    const normHoldKf = ((holdNorm.args.operations as Array<Record<string, unknown>>)[0]!.keyframes as Array<Record<string, unknown>>)[0]!;
    expect(normHoldKf.hold).toBe(true);
    expect(normHoldKf.interpolation).toBe('hold');
    expect(normHoldKf.leadIn).toBe(0.2);
    expect((normHoldKf.properties as Record<string, unknown>).hold).toBeUndefined();
    const holdOp = AgentBatchOperationSchema.parse((holdNorm.args.operations as Array<Record<string, unknown>>)[0]!);
    expect((holdOp.keyframes![0] as Record<string, unknown>).hold).toBe(true);
    expect((holdOp.keyframes![0] as Record<string, unknown>).interpolation).toBe('hold');
    expect((holdOp.keyframes![0] as Record<string, unknown>).leadIn).toBe(0.2);
    expect((holdOp.keyframes![1] as Record<string, unknown>).enterDuration).toBe(0.3);

    // 3. Batch with ONLY create + named keyframe_animate declares const __id.
    const namedKfCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'circle', position: [100, 100], properties: { name: 'hero', radius: 20 } },
        holdOp,
      ] as never,
    });
    expect(namedKfCode).toContain('const __id = function');
    expect(namedKfCode).toContain('__id("hero")');
    expect(namedKfCode).toContain('"hold":true');

    // 4. create { itemType: 'image', src, x, y, keyframes } preserves position & keyframes without shifting $N.
    const imgNorm = normalizeBatchOperationNames({
      operations: [
        {
          type: 'create',
          itemType: 'image',
          src: 'https://example.com/a.png',
          x: 320,
          y: 240,
          keyframes: [{ time: 0, properties: { opacity: 0 } }, { time: 1, properties: { opacity: 1 } }],
        },
        { type: 'create', itemType: 'circle', position: [100, 100], radius: 10 },
      ],
    });
    const imgOps = imgNorm.args.operations as Array<Record<string, unknown>>;
    expect(imgOps.length).toBe(2);
    expect(imgOps[0]!.type).toBe('import_image');
    expect(imgOps[0]!.position).toEqual({ x: 320, y: 240 });
    expect((imgOps[0]!.keyframes as unknown[]).length).toBe(2);
    const imgCode = codeGenerator.generateAgentBatchExecute({ operations: imgOps as never });
    expect(imgCode).toContain('app.addAnimation(__imgRes.itemId');

    // 5. add_filter does NOT treat `name` as `filterType`.
    const filtNorm = normalizeBatchOperationNames({
      operations: [{ type: 'add_filter', name: 'myFilterItem', filterType: 'vignette' }],
    });
    const filtNoType = normalizeBatchOperationNames({
      operations: [{ type: 'add_filter', name: 'notAFilter' }],
    });
    expect((filtNorm.args.operations as Array<Record<string, unknown>>)[0]!.filterType).toBe('vignette');
    expect((filtNoType.args.operations as Array<Record<string, unknown>>)[0]!.filterType).toBeUndefined();
    expect((filtNoType.args.operations as Array<Record<string, unknown>>)[0]!.name).toBe('notAFilter');

    // 6. Unitless linear(180, ...) shorthand extension accepted.
    expect(isGradientString('linear(180, oklch(0.2 0.05 40), oklch(0.4 0.08 50))')).toBe(true);
    expect(isGradientString('linear(-45, #111111, #eeeeee)')).toBe(true);

    // 7. Partial batch failure compaction preserves warnings from omitted succeeded ops.
    const mockController = {
      connect: async () => true,
      isConnected: () => true,
      executeCode: async () => ({
        success: true,
        result: {
          success: false,
          results: [
            { index: 0, success: true, result: { itemId: 'item_1', warning: 'kept warn', warnings: [{ code: 'W1', message: 'nested warn' }] } },
            { index: 1, success: false, error: 'boom' },
          ],
          itemIds: ['item_1'],
        },
      }),
    };
    const res = await handleToolCall(
      'pinepaper_agent_batch_execute',
      { operations: [{ type: 'create', itemType: 'circle', position: [10, 10] }, { type: 'delete', itemId: 'missing' }] },
      { executionMode: 'puppeteer', executeInBrowser: true, browserController: mockController as never },
    );
    const parsed = JSON.parse((res.content[0] as { text: string }).text);
    expect(parsed.error.details.result.resultsOmitted).toBe(1);
    expect(JSON.stringify(parsed.error.details.result.warnings)).toContain('kept warn');
    expect(JSON.stringify(parsed.error.details.result.warnings)).toContain('nested warn');
  });

  test('batch rigging/rig codegen awaits ensureRigging, converts degrees, resolves $sk0/bone names, warns on pivot without anchor, and accepts zIndex keyframes', async () => {
    const { AgentBatchOperationSchema } = await import('../../types/schemas.js');
    const norm = normalizeBatchOperationNames({
      operations: [
        { type: 'rig', action: 'create_skeleton', name: 'hero', rootPosition: [640, 380] },
        { type: 'rig', action: 'add_bone', skeletonId: '$sk0', name: 'upperArm', length: 70, angle: 90 },
        { type: 'create', itemType: 'rectangle', position: [640, 380], width: 16, height: 70, pivot: 'top', name: 'arm' },
        { type: 'create', itemType: 'rectangle', position: [640, 380], width: 16, height: 70, pivot: 'top', anchor: 'top', name: 'anchoredArm' },
        { type: 'rig', action: 'attach_item', skeletonId: '$sk0', boneId: 'upperArm', itemId: '$0', attachPoint: 1, offset: [0, 4], inheritRotation: false },
        { type: 'rig', action: 'skin_path', skeletonId: '$sk0', itemId: 'arm', boneIds: ['upperArm'] },
        { type: 'rig', action: 'create_ik_chain', skeletonId: '$sk0', boneIds: ['upperArm', 'forearm'], solverType: 'two_bone' },
        { type: 'rig', action: 'set_ik_target', skeletonId: '$sk0', chainId: 'ik_1', targetItemId: 'anchoredArm' },
        { type: 'rig', action: 'add_pose_keyframe', skeletonId: '$sk0', time: 1, pose: { upperArm: 90 }, easing: 'easeInOut' },
        { type: 'rig', action: 'move_root', skeletonId: '$sk0', keyframes: [{ t: 0, x: 400, y: 380 }, { t: 2, x: 880, y: 320 }] },
        { type: 'rig', action: 'add_secondary_motion', skeletonId: '$sk0', boneNames: ['tail1', 'tail2'] },
        { type: 'keyframe_animate', itemId: 'arm', keyframes: [{ time: 0, properties: { zIndex: 1 } }, { time: 1, properties: { zIndex: 4 } }] },
      ],
    });
    const ops = norm.args.operations as Array<Record<string, unknown>>;
    expect(ops[0]!.type).toBe('rigging');
    // Validate every op passes AgentBatchOperationSchema.
    for (const o of ops) {
      expect(AgentBatchOperationSchema.safeParse(o).success).toBe(true);
    }
    const code = codeGenerator.generateAgentBatchExecute({ operations: ops as never });
    expect(code).toContain('const __skRefs = []');
    expect(code).toContain('await app.ensureRigging()');
    expect(code).toContain('__skRef("$sk0")');
    expect(code).toContain('"angleDegrees":90');
    expect(code).toContain('"offset":[0,4]');
    expect(code).toContain('"inheritRotation":false');
    expect(code).toContain('R.skinPath(');
    expect(code).toContain('R.createIKChain(');
    expect(code).toContain('R.setIKTarget(');
    expect(code).toContain('__id("anchoredArm")');
    expect(code).toContain(String(Math.PI / 2).slice(0, 8));
    expect(code).toContain('const __by = {}, __byName = {};');
    expect(code).toContain('R.moveRoot(');
    expect(code).toContain('R.addSecondaryMotion(');
    expect(code).toContain('"zIndex":4');
    // Advisory pivot-without-anchor warning emitted on 'arm' only, not on 'anchoredArm'.
    expect(code.match(/sets rotation pivot only while position remains center/g)?.length).toBe(1);

    // Byte budgets remain strictly within caps.
    const directTools = applyLane(PINEPAPER_TOOLS as never, DIRECT_TOOL_NAMES, 'direct');
    const laneTools = applyLane(PINEPAPER_TOOLS as never);
    expect(Buffer.byteLength(DIRECT_INSTRUCTIONS + JSON.stringify(directTools), 'utf8')).toBeLessThanOrEqual(3600);
    expect(Buffer.byteLength(JSON.stringify(laneTools), 'utf8')).toBeLessThanOrEqual(21500);
    expect(Buffer.byteLength(LANE_INSTRUCTIONS + JSON.stringify(LANE_TOOLS), 'utf8')).toBeLessThanOrEqual(21500);
  });

  test('direct keyframe_animate { id } declares __id, and add_filter refuses name/effect without filterType', () => {
    const kfCode = codeGenerator.generateAgentBatchExecute({
      operations: [
        { type: 'create', itemType: 'circle', position: [100, 100], properties: { name: 'hero', radius: 15 } },
        { type: 'keyframe_animate', id: 'hero', keyframes: [{ time: 0, properties: { opacity: 0.2 } }, { time: 1, properties: { opacity: 1 } }] },
      ] as never,
    });
    expect(kfCode).toContain('const __id = function');
    expect(kfCode).toContain('__id("hero")');

    const filtEff = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'add_filter', effect: 'vignette' } as never],
    });
    const filtName = codeGenerator.generateAgentBatchExecute({
      operations: [{ type: 'add_filter', name: 'vignette' } as never],
    });
    expect(filtEff).toContain('add_filter requires filterType');
    expect(filtName).toContain('add_filter requires filterType');
  });

  test('batch rigging supports render_limbs, set_ground_plane, plants_on, reaches_for, move_root yaw/rotation/grounded, and ribbon_trail minSpeed hoisting', async () => {
    const { AgentBatchExecuteInputSchema } = await import('../../types/schemas.js');
    const ops = [
      { type: 'rig', action: 'create_skeleton', name: 'hero', rootPosition: [400, 300] },
      { type: 'rig', action: 'add_bone', skeletonId: '$sk0', name: 'pelvis', length: 1, angle: -90 },
      { type: 'rig', action: 'add_bone', skeletonId: '$sk0', parentBoneId: 'pelvis', name: 'thighL', length: 70, angle: 180 },
      { type: 'rig', action: 'add_bone', skeletonId: '$sk0', parentBoneId: 'thighL', name: 'shinL', length: 70, angle: 0 },
      { type: 'rig', action: 'render_limbs', skeletonId: '$sk0', style: { color: '#111827', accent: '#dc2626', headband: true } },
      { type: 'rig', action: 'set_ground_plane', skeletonId: '$sk0', groundY: 568, footRadius: 6, mode: 'clamp' },
      { type: 'rig', action: 'plants_on', skeletonId: '$sk0', shinBoneId: 'shinL', targetItemId: 'floorAnchor' },
      { type: 'rig', action: 'reaches_for', skeletonId: '$sk0', endBoneId: 'shinL', targetItemId: 'kickTarget' },
      { type: 'rig', action: 'move_root', skeletonId: '$sk0', keyframes: [{ t: 0, x: 400, y: 300, yaw: 0, rotation: 0, grounded: true }, { t: 1, x: 520, y: 220, yaw: 180, rotation: -360, grounded: false }] },
      { type: 'rig', action: 'add_pose_keyframe', skeletonId: '$sk0', time: 0.5, pose: { shinL: 15, yaw: 90, rootRotation: 180 } },
      { type: 'rel', relationType: 'ribbon_trail', sourceId: 'hero_shinL_tip', targetId: null, minSpeed: 420, fadeRate: 3, from: 0.2, to: 1.5 },
    ];
    const norm = normalizeBatchOperationNames({ operations: ops as never });
    const parsed = AgentBatchExecuteInputSchema.parse(norm.args);
    const code = codeGenerator.generateAgentBatchExecute(parsed as never);
    expect(code).toContain('R.renderLimbs(');
    expect(code).toContain('R.setGroundPlane(');
    expect(code).toContain('R.plantsOn(');
    expect(code).toContain('R.reachesFor(');
    expect(code).toContain('"yaw":180');
    expect(code).toContain('"rotation":-360');
    expect(code).toContain('"grounded":false');
    expect(code).toContain('["shinL"].filter');
    expect(code).toContain('"minSpeed":420');
    expect(code).toContain('"fadeRate":3');
  });
});
