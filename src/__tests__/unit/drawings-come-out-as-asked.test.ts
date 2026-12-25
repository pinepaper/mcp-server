import { afterEach, describe, expect, it } from 'bun:test';
import { CRAFT_MENDS, generateDrawKnots, generateDrawSashiko, generateDrawSubdivision, generateDrawWeave, generateUiKit } from '../../tools/craft-tools.js';
import { generateTextileCode } from '../../vendor/design/textile-weave-generator.js';
import { getBrowserController } from '../../browser/puppeteer-controller.js';
import { handleToolCall } from '../../tools/handlers.js';
import { codeGenerator, inTheMiddle, world3dMeshColors } from '../../types/code-generator.js';
import { CreateGlossySphereInputSchema, CreateItemInputSchema, EquationInputSchema, MIDDLE, PathOpInputSchema, World3DInputSchema } from '../../types/schemas.js';
import * as designSystems from '../../design/design-systems.js';
import { withBags } from '../../ontology/plain-nodes.js';
import { P5_HELPERS } from '../../tools/p5-compat/p5-helpers.js';

/** A paper.js that draws nothing: any call or property answers with something that can be called or read again. */
const fakePaper = () => {
  const thing = () => ({ data: {}, bounds: { x: 0, y: 0, right: 10, bottom: 10 }, parent: null as unknown, insertChild() {}, insertBelow() {} });
  const Path = Object.assign(function () { return thing(); }, { Line: function () { return thing(); }, Rectangle: function () { return thing(); }, Circle: function () { return thing(); }, Arc: function () { return thing(); } });
  return { Path, Group: function () { return thing(); }, Point: function (x: number, y: number) { return { x, y }; } };
};
const inPage = (code: string, app: Record<string, unknown>) =>
  new Function('app', 'paper', `return ${code.slice(code.indexOf('(function'))}`)(app, fakePaper());

describe('craft drawings fill the page they are on', () => {
  const page = getBrowserController();
  const own = { connect: page.connect, executeCode: page.executeCode };
  afterEach(() => { Object.assign(page, own); delete (page as { connected?: boolean }).connected; });

  it('the page is asked for its size, and a browser that is not up yet is started first', async () => {
    let up = false;
    const ran: string[] = [];
    Object.defineProperty(page, 'connected', { configurable: true, get: () => up });
    page.connect = (async () => { up = true; }) as never;
    page.executeCode = (async (code: string) => {
      ran.push(code);
      return code.includes('app.getCanvasSize()') ? { success: true, result: { x: 0, y: 0, width: 1080, height: 1350 } } : { success: true, result: { success: true } };
    }) as never;
    await handleToolCall('pinepaper_draw_sashiko', {}, { executeInBrowser: true, executionMode: 'browser' as never });
    expect(ran.some((c) => c.includes('x1 = 1080, y1 = 1350'))).toBe(true);
  });

  it('every sashiko pattern is stitched, away from the corner too', () => {
    for (const pattern of ['seigaiha', 'asanoha', 'hishi', 'kaki_no_hana'] as const) {
      const r = inPage(generateDrawSashiko({ pattern, bounds: { x: 600, y: 300, width: 240, height: 240 } }), { registerItem() {} });
      expect(r).toMatchObject({ success: true });
    }
  });

  it('a page-sized drawing goes behind the work, over other page-sized sheets; a patch is cut at its edge', () => {
    for (const code of [generateDrawWeave({}), generateDrawSashiko({}), generateDrawSubdivision({ seed: 1 })]) {
      expect(code).toContain('__made.insertBelow(above)');
      expect(code).toContain('var __made = (function() {');
      expect(code).not.toContain('__made.clipped');
    }
    expect(generateDrawSashiko({ bounds: { x: 10, y: 10, width: 50, height: 50 } })).toContain('__made.clipped = true');
  });
});

/** A tool's page code, run against a studio that has only what is passed in. */
const run = async (code: string, app: Record<string, unknown>, more: Record<string, unknown> = {}) =>
  new Function('app', ...Object.keys(more), `return ${code.replace(/^(\s*\/\/[^\n]*\n)+/, '')}`)(app, ...Object.values(more));

describe('formulas', () => {
  const eq = (input: unknown) => codeGenerator.generateEquation(EquationInputSchema.parse(input));
  const math = { _loadLatexMath() {}, _mathRuntime: { trackers: { trackers: new Map([['t', {}]]) } }, getValueTrackerValue: () => 0 };

  it('a tracker nobody made is refused by name, with the ones there are', async () => {
    expect(await run(eq({ action: 'get_tracker', name: 'nobody' }), math)).toMatchObject({ success: false, error: expect.stringContaining('"nobody". There is "t".') });
    expect(await run(eq({ action: 'get_tracker', name: 't' }), math)).toMatchObject({ success: true });
    expect(await run(eq({ action: 'get_tracker', name: 't' }), { ...math, _mathRuntime: null })).toMatchObject({ success: false });
    expect(await run(eq({ action: 'always_redraw', id: 'a', preset: 'tangent_line', trackers: ['x0'] }), { ...math, alwaysRedraw: async () => ({}) })).toMatchObject({ success: false });
  });

  it('a readout keeps its place, is dark on a light page, and the reply is small', async () => {
    let got: Record<string, unknown> = {};
    const text = { className: 'PointText', _content: 'x', bounds: { x: 1, y: 2, width: 3, height: 4 } };
    const code = eq({ action: 'always_redraw', id: 'ro', preset: 'valueReadout', trackers: ['t'], fn: 'x^2', x: 300, y: 60 });
    const app = { ...math, alwaysRedraw: async (_id: string, spec: Record<string, unknown>) => { got = spec; return text; } };
    const r = await run(code, app, { paper: { Color: function () { return { alpha: 1, red: 1, green: 1, blue: 1 }; } } });
    expect(got).toMatchObject({ x: 300, y: 60, style: { fillColor: '#0f172a' } });
    expect(r).toEqual({ success: true, action: 'always_redraw', id: 'ro', itemId: 'ro', preset: 'derivative_callout', bounds: { x: 1, y: 2, width: 3, height: 4 } });
  });

  it('a hat is lowered onto its letter once, and stays when it sits right', async () => {
    const child = (content: string, fontSize: number) => ({ content, fontSize, fontFamily: 'serif', moved: 0, translate(p: { y: number }) { this.moved += p.y; } });
    const kids = [child('x', 100), child('^', 80)];
    const item = { position: { clone: () => ({}) }, children: kids, data: { texTokens: [
      { kind: 'text', texKey: 'x', x: 0, y: 0, width: 50, fontSize: 100 }, { kind: 'text', texKey: '\\hat_mark', x: 5, y: -84, width: 40, fontSize: 80 }] } };
    const document = { createElement: () => ({ getContext: () => ({ measureText: (t: string) => t === 'x' ? { actualBoundingBoxAscent: 45, actualBoundingBoxDescent: 0 } : { actualBoundingBoxAscent: 60, actualBoundingBoxDescent: -40 } }) }) };
    const more = { document, paper: { Point: function (x: number, y: number) { return { x, y }; } } };
    const app = { createEquation: async () => 'item_1', getItemById: () => item };
    await run(eq({ action: 'create', latex: '\\hat{x}' }), app, more);
    expect(kids[1].moved).toBe(71); // its lower edge 8 px above the letter, from 79 px
    await run(eq({ action: 'create', latex: '\\hat{x}' }), app, more);
    expect(kids[1].moved).toBe(71);
  });

  it('a sum takes left, right or midpoint, and a preset the studio does not have is refused', () => {
    expect(eq({ action: 'always_redraw', id: 'r', preset: 'riemann_sum', sample: 'midpoint' })).toContain('"sample":"midpoint"');
    expect(EquationInputSchema.safeParse({ action: 'always_redraw', id: 'r', preset: 'custom' }).success).toBe(false);
  });
});

it('the grid of a tilemap carries its walls', async () => {
  const walls = [{ x: 160, y: 0, width: 32, height: 288 }];
  const r = await run(codeGenerator.generateGame({ action: 'create_tilemap', cols: 10, rows: 10 } as never),
    { createTilemap: async () => ({ ok: true, map: {}, grid: { cols: 10, rows: 10 }, collisionRects: walls }) });
  expect(r.grid).toEqual({ cols: 10, rows: 10, obstacles: walls });
});

it('width and height in a drawing are the page, not the view it is shown in', () => {
  const window: Record<string, unknown> = {};
  new Function('window', 'app', 'paper', 'console', P5_HELPERS)(window, { canvasSize: { width: 1080, height: 1920 } }, { view: { size: { width: 1300, height: 700 } } }, { log() {} });
  expect([window.width, window.height]).toEqual([1080, 1920]);
});

describe('patterns, points and balls', () => {
  const pattern = (kind: string, options: Record<string, unknown>) =>
    codeGenerator.generatePathOp(PathOpInputSchema.parse({ action: 'pattern', itemId: 'dot', kind, pattern: options }));
  const sent = async (kind: string, options: Record<string, unknown>) => {
    let got: Record<string, unknown> = {};
    const r = await run(pattern(kind, options), { patternFrom: (_: string, __: string, o: Record<string, unknown>) => { got = o; return { ok: true, id: 'item_2' }; } });
    return { got, r };
  };

  it('the options reach the studio in its own units', async () => {
    expect((await sent('radial', { count: 2, phase: 90 })).got.phase).toBeCloseTo(Math.PI / 2);
    expect((await sent('extrude', { count: 12, depth: 60 })).got).toMatchObject({ depth: 5, shade: true });
    expect((await sent('extrude', { step: 4, shade: false })).got).toMatchObject({ depth: 4, shade: false });
    expect((await sent('concentric', { step: 1.5 })).got.step).toBe(1.5);
    expect((await sent('concentric', { step: 18 })).got.step).toBeUndefined();
  });

  it('an option the kind does not read is named', async () => {
    expect((await sent('concentric', { radius: 50 })).r.warning).toContain('does not read radius');
    expect((await sent('grid', { rows: 2, gapX: 40 })).r.warning).toBeUndefined();
  });

  it('two points become two marks, not a shape', async () => {
    const made: Array<Record<string, unknown>> = [];
    const app = { geometry: { tangentPointsFromExternal: () => [{ x: 1, y: 2 }, { x: 3, y: 4 }] },
      create: (type: string, p: Record<string, unknown>) => { made.push({ type, ...p }); return { data: { registryId: `item_${made.length}` } }; } };
    const r = await run(codeGenerator.generateGeometry({ operation: 'tangentPointsFromExternal', args: [], createAs: { name: 'touch' } } as never), app);
    expect(r).toMatchObject({ success: true, itemId: 'item_1', itemIds: ['item_1', 'item_2'] });
    expect(made).toEqual([{ type: 'circle', x: 1, y: 2, radius: 6, name: 'touch' }, { type: 'circle', x: 3, y: 4, radius: 6, name: 'touch 2' }]);
  });

  it('a ball is shaded away from its light, whichever side that is', () => {
    const dark = (lightDirection: string) => /destination: \[([-\d.]+), ([-\d.]+)\]/.exec(codeGenerator.generateCreateGlossySphere({ position: { x: 0, y: 0 }, radius: 100, baseColor: '#22c55e', lightDirection } as never))!.slice(1).map((n) => Math.round(Number(n)));
    expect(dark('top-left')).toEqual([80, 80]);
    expect(dark('bottom-right')).toEqual([-80, -80]);
    expect(dark('right')).toEqual([-113, 0]);
    expect(CreateGlossySphereInputSchema.safeParse({ radius: 10, baseColor: 'greenish' }).success).toBe(false);
  });
});

it('a rounded mask moves as a whole outline, and a mask keyed by scale is left alone', async () => {
  let keys: Array<{ time: number; properties: Record<string, unknown[]> }> = [];
  const item = { parent: {}, bounds: { x: 100, y: 100, width: 600, height: 400 } };
  const app = { getItemById: () => item, applyAnimatedMask: (_: unknown, how: { keyframes: typeof keys }) => { keys = how.keyframes; return {}; }, maskingSystem: {
    applyCustomMask() {},
    _interpolateMaskState: (k: Array<{ time: number; properties: Record<string, number> }>, t: number) => (t <= k[0].time ? k[0] : k[1]).properties } };
  const paper = { Path: { Rectangle: function (o: { rectangle: number[]; radius: number }) {
    return { segments: Array.from({ length: 8 }, () => ({ point: { x: o.rectangle[0], y: o.rectangle[2] }, handleIn: { x: o.radius, y: 0 }, handleOut: { x: 0, y: 0 } })) }; } } };
  const mask = (properties: Array<Record<string, number>>) => codeGenerator.generateApplyCustomMask({ itemId: 'a', maskType: 'rounded', keyframes: properties.map((p, i) => ({ time: i, properties: p })) } as never);
  await run(mask([{ x: 300, y: 200, width: 100, height: 100 }, { width: 500, height: 300 }]), app, { paper });
  expect(keys[0].properties.pathSegments).toHaveLength(8);
  expect(keys).toHaveLength(61); // one a frame between the two keys
  expect(keys.at(-1)!.properties.pathSegments[0]).toMatchObject({ point: [100, 500], handleIn: [45, 0] }); // x from the item
  await run(mask([{ scale: 0 }, { scale: 1 }]), app, { paper });
  expect(keys).toHaveLength(2);
});

describe('a design graph written plainly', () => {
  it('looks and words go where the studio reads them, and the rest is named', () => {
    const { doc, unread } = withBags({ nodes: [
      { id: 't', type: 'pp:Text', x: 1, content: 'Hello', 'pp:fontSize': 90, fill: '#f00', mood: 'happy', 'pp:below': 'b' },
      { id: 'c', type: 'pp:Circle', properties: { radius: 40 }, position: [5, 6] },
    ] });
    expect(doc.nodes).toEqual([
      { id: 't', type: 'pp:Text', x: 1, 'pp:text': { content: 'Hello', fontSize: 90 }, 'pp:paint': { fillColor: '#f00' }, mood: 'happy', 'pp:below': 'b' },
      { id: 'c', type: 'pp:Circle', 'pp:geometry': { radius: 40 }, x: 5, y: 6 },
    ]);
    expect(unread).toEqual(['t.mood']);
  });

  it('a graph a studio wrote goes back as it is', () => {
    const doc = { 'pp:nodes': [{ '@id': 'pp:node/a', '@type': 'pp:Text', 'pp:x': 1, 'pp:layer': 'front', 'pp:text': { content: 'A' }, 'pp:paint': { color: '#111' } }] };
    expect(withBags(doc)).toEqual({ doc, unread: [] });
  });
});

it('a relation of one\'s own does not take the name of a studio\'s, and can be sent again', async () => {
  const code = codeGenerator.generateRegisterCustomRelation({ name: 'orbits', computeFunction: 'return {};', applyFunction: '' } as never);
  let made = 0;
  const app = (rule: unknown) => ({ relationRegistry: { getRule: () => rule }, registerRelationRule() { made++; } });
  expect(await run(code, app({ name: 'orbits' }), { window: {} })).toMatchObject({ success: false, error: expect.stringContaining('already has a relation called "orbits"') });
  expect(made).toBe(0);
  expect(await run(code, app({ name: 'orbits', custom: true }), { window: {} })).toMatchObject({ success: true });
  expect(await run(code, app(undefined), { window: {} })).toMatchObject({ success: true });
});

it('handwriting breaks its own lines, stays on the page and names what it cannot write', async () => {
  const drawn: Array<{ text: string; opts: Record<string, unknown> }> = [];
  let moved: unknown = null;
  const app = {
    canvasSize: { width: 1000, height: 800 },
    synthesizeHandwriting(text: string, opts: Record<string, unknown>) {
      if (opts.materialize === false) return { strokes: /[€é]/.test(text) && text.length === 1 ? [] : [1], bounds: { x: 0, width: text.length * 100 } };
      drawn.push({ text, opts });
      return { itemId: 'item_1', items: [{}], strokes: [1] };
    },
    getItemById: () => ({ bounds: { x: 0, y: 0, width: 200, height: 40, center: { x: 100, y: 20 } }, translate(p: unknown) { moved = p; } }),
  };
  const more = { paper: { Color: function () { return { alpha: 1, red: 1, green: 1, blue: 1 }; }, Point: function (x: number, y: number) { return { x, y }; } } };
  const r = await run(codeGenerator.generateProStudio({ action: 'handwriting', text: 'Café 5 € now', handwriting: { maxWidth: 650, x: 10 } } as never), app, more);
  expect(drawn).toEqual([{ text: 'Cafe 5\nnow', opts: { x: 10 } }]);
  expect(moved).toEqual({ x: 0, y: 380 });
  expect(r.warning).toContain('no €');
  expect(r.warning).toContain('é is written e');
  expect(r).toMatchObject({ success: true, lines: 2 });
});

describe('a 3D world', () => {
  const world = (input: Record<string, unknown>) => codeGenerator.generateWorld3D(World3DInputSchema.parse(input) as never);

  it('the colour of a mesh is sent as light; a box and a cloth take the screen colour', () => {
    expect(world3dMeshColors({ color: '#ff8000', size: 2 })).toEqual({ color: [1, 0.2159, 0], size: 2 });
    expect(world3dMeshColors({ color: [255, 128, 0] })).toEqual({ color: [1, 0.2159, 0] });
    expect(world3dMeshColors({ color: [1, 0.5, 0] })).toEqual({ color: [1, 0.5, 0] });
    expect(world({ action: 'extrude_path', pathId: 'p', mesh: { color: '#ff8000' } })).toContain('"diffuse":[1,0.2159,0]');
    expect(world({ action: 'add_text3d', text3d: { text: 'A', color: '#ff8000' } })).toContain('[1,0.2159,0]');
    expect(world({ action: 'add_object', object: { color: '#ff0000' } })).toContain('"color":[1,0,0]');
    expect(world({ action: 'add_cloth', simulation: { color: '#ff8000' } })).toContain('"#ff8000"');
  });

  it('an effect that was not asked for is sent as nothing, and what is set stays', async () => {
    const sent: unknown[] = [];
    const app = (postfx?: unknown) => ({ _world3d: { spec: { id: 'studio', env: { postfx } } }, setWorldPostFX: (c: unknown) => { sent.push(c); return {}; } });
    const fx = world({ action: 'set_post_fx', postFx: { bloom: 0.4 } });
    await run(fx, app());
    await run(fx, app({ enabled: true, ao: 0.5, vignette: 0.2 }));
    expect(sent).toEqual([{ bloom: 0.4, ao: 0, vignette: 0, dof: 0, ssr: 0 }, { bloom: 0.4, dof: 0, ssr: 0 }]);
    const land = { ...app(), _world3d: { spec: { id: 'field', env: {} } } };
    expect((await run(fx, land)).warning).toContain('studio floor');
  });
});

it('the lines of an imported drawing grow with it, once', async () => {
  const el = (attrs: Record<string, string>, parentNode: unknown) => ({ attrs, parentNode, getAttribute: (k: string) => attrs[k] ?? null, hasAttribute: (k: string) => k in attrs, setAttribute: (k: string, v: string) => { attrs[k] = v; } });
  const root = Object.assign(el({ viewBox: '0 0 24 24', width: '240', height: '240', 'stroke-width': '2' }, null), { tagName: 'svg' });
  const group = el({ transform: 'translate(1 1) scale(2)' }, root);
  const shapes = [el({}, root), el({ id: 'hand', 'stroke-width': '1' }, group)];
  const more = {
    DOMParser: class { parseFromString() { return { documentElement: root, querySelector: () => null, querySelectorAll: () => shapes }; } },
    XMLSerializer: class { serializeToString() { return '<svg/>'; } },
    paper: { Point: class {} },
  };
  let sent = '';
  const widths = async (first: number, second: number) => {
    const leaf = (name: string, strokeWidth: number, dashArray: number[]) => ({ className: 'Path', name: name as string | null, strokeColor: {}, strokeWidth, dashArray, dashOffset: 0 });
    const kids = [leaf('__line1', first, [3, 2]), leaf('hand', second, [])];
    const item = { className: 'Group', children: kids, data: {}, scale() {}, bounds: { width: 240, height: 240 }, on() {} };
    shapes[0].attrs = {}; shapes[0] = el({}, root);
    const r = await run(codeGenerator.generateImportSVG('<svg viewBox="0 0 24 24" width="240" height="240"><path d="M0 0h9"/></svg>'), { importSVG: (svg: string) => { sent = svg; return item; }, registerItem: () => 'item_1', historyManager: { saveState() {} } }, more);
    expect(r.success).toBe(true);
    return kids.map((k) => [k.name, k.strokeWidth, k.dashArray]);
  };
  expect(await widths(2, 1)).toEqual([[null, 20, [30, 20]], ['hand', 20, []]]);
  expect(await widths(20, 20)).toEqual([[null, 20, [3, 2]], ['hand', 20, []]]); // a studio that widens them itself
  delete (more as { DOMParser?: unknown }).DOMParser; // a page that cannot read it: the drawing goes in as it is, with its namespace
  await widths(2, 1);
  expect(sent).toStartWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox=');
});

describe('a thing without a place stands in the middle of its page', () => {
  const eachWay: Array<[string, string]> = [
    ...['circle', 'text', 'star', 'rectangle', 'polygon', 'equation', 'shader'].map((itemType) => [itemType,
      codeGenerator.generateCreateItem(CreateItemInputSchema.parse({ itemType, properties: { content: 'A', latex: 'x', shader: 'water', color: 'linear(90deg,#111,#eee)' } }) as never)] as [string, string]),
    ['svg', codeGenerator.generateImportSVG('<svg width="9" height="9"/>')],
    ['formula', codeGenerator.generateEquation({ action: 'create', latex: 'x' } as never)],
    ['shape of a diagram', codeGenerator.generateCreateDiagramShape({ shapeType: 'process' } as never)],
    ['several at once', codeGenerator.generateBatchCreate({ items: [{ type: 'circle', params: { radius: 5 } }] } as never)],
    ['a batch', codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'create', itemType: 'circle', properties: { radius: 5 } }, { type: 'import_svg', svgString: '<svg width="9" height="9"/>' }] } as never)],
    ['ball', codeGenerator.generateCreateGlossySphere({ radius: 50, baseColor: '#22c55e' } as never)],
    ['stripes', codeGenerator.generateCreateDiagonalStripes({ width: 50, height: 50, colors: ['#111', '#eee'] } as never)],
  ];
  for (const [what, code] of eachWay) it(what, () => {
    expect(code).toContain('app.canvasSize.width / 2');
    expect(code).toContain('app.canvasSize.height / 2');
    expect((code.match(/\d+\.\d{9,}/g) ?? []).filter((n) => [MIDDLE.x - 400, MIDDLE.y - 300].includes(Number(n) - Math.round(Number(n) * 2) / 2))).toEqual([]);
    expect(() => new Function(`return async () => {${code}}`)).not.toThrow();
  });

  it('what the caller wrote is not touched, with a place or without', () => {
    const d = 'M12.0078125 4.00390625 L400.00390625 300.0078125 L1.00000095 2.0000004768';
    for (const position of [undefined, { x: 5, y: 6 }]) {
      expect(codeGenerator.generateImportSVG(`<svg viewBox="0 0 9 9" width="9" height="9"><path d="${d}"/></svg>`, undefined, position)).toContain(d);
      expect(codeGenerator.generateCreateItem({ itemType: 'path', position, properties: { pathData: d } } as never)).toContain(d);
      expect(codeGenerator.generateCreateItem({ itemType: 'text', position, properties: { content: d } } as never)).toContain(d);
      expect(codeGenerator.generateBatchCreate({ items: [{ type: 'text', params: { content: d, ...(position ? { position } : {}) } }] } as never)).toContain(d);
      expect(codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'create', itemType: 'text', position, properties: { content: d } }] } as never)).toContain(d);
      expect(codeGenerator.generateEquation({ action: 'create', latex: '400.00390625', position } as never)).toContain('"400.00390625"');
    }
  });

  it('one side given keeps it, and an offset from the middle is kept', () => {
    expect(codeGenerator.generateEquation({ action: 'create', latex: 'x', y: 90 } as never)).toContain('y: 90 }');
    expect(inTheMiddle(`[${MIDDLE.x - 10}, ${MIDDLE.y + 30}]`)).toBe('[(app.canvasSize && app.canvasSize.width > 0 ? app.canvasSize.width / 2 : 400) + -10, (app.canvasSize && app.canvasSize.height > 0 ? app.canvasSize.height / 2 : 300) + 30]');
    expect(codeGenerator.generateCreateGlossySphere({ position: { x: 1, y: 2 }, radius: 50, baseColor: '#22c55e' } as never)).not.toContain('app.canvasSize');
  });
});

it('a swarm fills its page in a colour that shows on it, unless it is told otherwise', async () => {
  const made: Array<Record<string, unknown>> = [];
  const make = (input: Record<string, unknown>, light = 1) => run(codeGenerator.generateInstances({ action: 'create', count: 10, ...input } as never),
    { canvasSize: { width: 1000, height: 600 }, describeInstances: () => ({}), create: (_: string, spec: Record<string, unknown>) => { made.push(spec); return { data: { registryId: 'item_1' } }; } },
    { paper: { Color: function () { return { alpha: 1, red: light, green: light, blue: light }; } } });
  await make({});
  await make({ x: 200, init: { layout: 'disc' } }, 0);
  await make({ x: 1, y: 2, palette: ['#f00'], init: { layout: 'grid', width: 5, height: 6 } });
  expect(made).toEqual([
    { count: 10, x: 500, y: 300, init: { width: 1000, height: 600 }, palette: ['#0f172a'] },
    { count: 10, x: 200, y: 300, init: { layout: 'disc', radius: 168 }, palette: ['#ffffff'] },
    { count: 10, x: 1, y: 2, init: { layout: 'grid', width: 5, height: 6 }, palette: ['#f00'] },
  ]);
});

describe('what is put right in the shared cloth and knot generators', () => {
  const raw: Record<keyof typeof CRAFT_MENDS, string> = {
    weave: ['plain', 'twill', 'herringbone'].map((type) => generateTextileCode({ type } as never)).join('\n'),
    knots: ['french_knot', 'bullion_roll'].map((type) => generateTextileCode({ type, points: [{ x: 1, y: 1 }] } as never)).join('\n'),
    asanoha: generateTextileCode({ type: 'sashiko', pattern: 'asanoha' } as never),
  };
  // A line that is not there any more was changed at its source: look whether the source draws it right now, then drop the mend.
  for (const [kind, mends] of Object.entries(CRAFT_MENDS)) for (const [from] of mends) it(`${kind}: ${from.split('\n')[0].trim().slice(0, 60)}`, () => {
    expect(raw[kind as keyof typeof CRAFT_MENDS]).toContain(from);
  });

  it('the mended code parses, threads are solid and nearly touch, and what a caller names wins', () => {
    for (const weave of ['plain', 'twill', 'herringbone', 'basket'] as const) expect(() => new Function(`return ${generateDrawWeave({ weave })}`)).not.toThrow();
    expect(generateDrawWeave({})).toContain('const strokeWidth = 13.4;');
    expect(generateDrawWeave({ threadThickness: 3, warpColor: '#123456' })).toMatch(/const strokeWidth = 3;[\s\S]*"#123456"/);
    expect(generateDrawWeave({ weave: 'herringbone', density: 16 })).toContain('const chevronWidth = 144;');
  });

  it('a knot is 1.5% of the page wide, and less where knots stand close', () => {
    const page = { x: 0, y: 0, width: 1000, height: 1000 };
    expect(generateDrawKnots({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }, page)).toContain('const defR = 15;');
    expect(generateDrawKnots({ points: [{ x: 0, y: 0 }, { x: 20, y: 0 }] }, page)).toContain('const defR = 8.4;');
    expect(generateDrawKnots({ points: [{ x: 0, y: 0 }], defaultRadius: 5 }, page)).toContain('const defR = 5;');
  });
});

describe('a composed poster', () => {
  const styles = designSystems.listStyles().filter((s) => s.composable).map((s) => s.style);

  it('prints only what the caller wrote, in every style', () => {
    expect(styles.length).toBeGreaterThan(15);
    for (const style of styles) for (const [title, subtitle, body] of [['Zebra 2027', undefined, undefined], ['Zebra 2027', 'Ostrich fair', 'Yonder body']]) {
      const said = designSystems.compose(style, { title: title!, subtitle, body })!.elements.filter((e) => e.content !== undefined).map((e) => e.content!);
      expect(said.length).toBeGreaterThan(0);
      for (const line of said) expect([title, subtitle, body].some((w) => w && line.replace(/^\/\/ /, '').toUpperCase() === w.toUpperCase())).toBe(true);
    }
  });

  it('a short title that is part of a word of the generator does not keep that word', () => {
    for (const [style, title] of [['cyberpunk_neon', 'Core'], ['pop_art_expression', 'Boom'], ['neumorphic_glass', 'Soft']] as const) {
      expect(designSystems.compose(style, { title })!.elements.filter((e) => e.content !== undefined).map((e) => e.content!.toLowerCase())).toEqual([title.toLowerCase()]);
    }
  });

  it('the panel of a line that is not printed goes with it, and stays for one that is', () => {
    const ids = (o: { title: string; subtitle?: string }) => designSystems.compose('pop_art_expression', o)!.elements.map((e) => e.id);
    expect(ids({ title: 'A' })).not.toContain('pop-art-subtitle-card');
    expect(ids({ title: 'A', subtitle: 'B' })).toContain('pop-art-subtitle-card');
  });
});

describe('the shapes and lines of a poster', () => {
  const ops = (style: string, more: Record<string, unknown> = {}) => designSystems.sceneToOps(designSystems.compose(style, { title: 'Harvest Market 2027', subtitle: 'Saturday', body: 'Bread and music', ...more })!);

  it('a sun is round, a burst has rays, and a pattern of dots is dots', () => {
    expect(ops('vaporwave_retro').find((o) => o.note === 'sun_disk' || o.type === 'circle')).toMatchObject({ type: 'circle', radius: 243 });
    const pop = ops('pop_art_expression');
    expect(pop.find((o) => o.note === 'starburst')!.type).toBe('star');
    expect(pop.find((o) => o.note === 'benday_overlay')).toMatchObject({ type: 'path', pathData: expect.stringContaining('a7.5 7.5 0 1 0') });
    expect(ops('memphis_group').filter((o) => o.note === 'zigzag' || o.note === 'squiggle').map((o) => [o.type, o.fillColor])).toEqual([['path', null], ['path', null]]);
  });

  it('small lines can be read, and each knows how wide it may be', () => {
    for (const style of ['vaporwave_retro', 'bauhaus_geometric', 'claymorphism']) {
      const sizes = ops(style).filter((o) => o.type === 'text').map((o) => o.fontSize as number);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(28);
    }
    expect(ops('claymorphism').find((o) => o.type === 'text')!.fit).toMatchObject({ width: 1080 - 2 * 108 });
  });

  it('a line too long for its place is broken; one that is nearly right is set smaller', async () => {
    const text = (width: number) => ({ data: { id: 't' }, content: 'long', fontSize: 72, bounds: { left: 0, right: width, top: 100, bottom: 172, width, height: 72 }, translate() {} });
    const draw = async (item: ReturnType<typeof text>, wrapsTo: number) => {
      const code = codeGenerator.generateDesignCompose({ width: 1080, height: 1350 }, [{ type: 'text', name: 't', content: 'long', fit: { top: 81, width: 864, height: 90 } }], 'x');
      const wide = item.bounds.width;
      Object.defineProperty(item, 'content', { get: () => 'long', set: () => { item.bounds.width = wide; item.bounds.height = 72; } });
      await run(code, { create: () => item, wrapText: () => { item.bounds.width = 500; item.bounds.height = wrapsTo; } }, { paper: { Point: class {} } });
      return item;
    };
    expect((await draw(text(900), 160)).fontSize).toBeCloseTo(69.1, 1);
    expect((await draw(text(2000), 160)).fontSize).toBe(72);
  });
});

it('a single card fills 80% of the short side, a sized one is left as asked, and a switch keeps its label beside it', async () => {
  const code = generateUiKit({ action: 'toggle', text: 'Dark mode' } as never)!;
  const from = code.lastIndexOf('  (function() {\n    var c = app.getCanvasSize');
  const put = code.slice(from, code.indexOf('})();', from) + 5);
  const got: Array<[string, Record<string, unknown>]> = [];
  const draw = (name: string) => (o: Record<string, unknown>) => { got.push([name, o]); };
  const UIKit = Object.fromEntries(['notifications', 'adCard', 'calendarCard', 'promptBox', 'toggle'].map((n) => [n, draw(n)]));
  const paper = { Color: function () { return { alpha: 1, red: 0, green: 0, blue: 0 }; } };
  new Function('app', 'UIKit', 'paper', put)({ getCanvasSize: () => ({ width: 1080, height: 1920 }) }, UIKit, paper);
  UIKit.adCard({});
  UIKit.adCard({ width: 300 });
  UIKit.toggle({ label: 'Dark mode' });
  expect(got[0][1].scale).toBeCloseTo((0.8 * 1080) / 360);
  expect(got[1][1]).toEqual({ width: 300 });
  expect(got[2][1]).toMatchObject({ label: 'Dark mode', labelColor: '#ffffff' });
  expect(got[2][1].x as number).toBeGreaterThan(540);
});
