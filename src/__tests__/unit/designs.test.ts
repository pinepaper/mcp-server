/** What a film, a picture or a project leaves behind in the design graph, and finding it again. */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brandOf, keptText, madeAs, usesBrand } from '../../draw/source.js';
import { readWords, wordFaults } from '../../draw/words.js';
import { colourName, designOfScene, findDesigns, hexOf, recordDesign } from '../../ontology/designs.js';
import { DesignGraph } from '../../ontology/design-graph.js';
import { CAPTURE_GRAPH_CODE, definitionOfGraph } from '../../ontology/live-graph.js';
import { handleToolCall } from '../../tools/handlers.js';
import { codeGenerator } from '../../types/code-generator.js';

describe('the record of what was made', () => {
  let dir = '', was: string | undefined;
  beforeEach(() => { was = process.env.PINEPAPER_EXPORT_DIR; dir = mkdtempSync(join(tmpdir(), 'pp-designs-')); process.env.PINEPAPER_EXPORT_DIR = dir; delete process.env.PINEPAPER_DESIGN_RECORDS; });
  afterEach(() => { if (was === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = was; delete process.env.PINEPAPER_DESIGN_RECORDS; rmSync(dir, { recursive: true, force: true }); });
  const film = (name: string, text: string, colour: string) => { const file = join(dir, name); writeFileSync(file, 'x'); return recordDesign({ file, madeWith: 'pinepaper_draw', width: 1280, height: 720, duration: 5, texts: [{ text, font: 'Anton', size: 80, color: colour, from: 1, to: 4 }], colours: [colour], fonts: ['Anton'] }); };

  it('finds a film by its words, by a colour in words or in hex, and by its font', async () => {
    await film('one.mp4', 'Early Bird Bakery', '#2f855a'); await film('two.mp4', 'Ember Lane', '#c23a22');
    const files = async (ask?: string) => (await findDesigns(ask)).designs.map((d) => String(d.file).split('/').pop()).sort();
    expect(await files()).toEqual(['one.mp4', 'two.mp4']);
    expect(await files('bakery')).toEqual(['one.mp4']);
    expect(await files('green')).toEqual(['one.mp4']);
    expect(await files('#308459')).toEqual(['one.mp4']);
    expect(await files('anton lane')).toEqual(['two.mp4']);
    expect(await files('boat')).toEqual([]);
    await film('three.mp4', 'L E EWARD', '#000000');
    expect(await files('leeward')).toEqual(['three.mp4']);
  });
  it('keeps one record for a file made again, and says when the file is gone', async () => {
    await film('one.mp4', 'First', '#000000'); await film('one.mp4', 'Second', '#000000');
    expect(readdirSync(join(dir, 'designs'))).toHaveLength(1);
    rmSync(join(dir, 'one.mp4'));
    expect((await findDesigns('second')).designs[0]).toMatchObject({ gone: true, words: ['Second'] });
  });
  it('writes nothing when switched off, or where there is no export folder', async () => {
    process.env.PINEPAPER_DESIGN_RECORDS = 'off';
    expect(await film('one.mp4', 'First', '#000000')).toBeNull();
    expect(existsSync(join(dir, 'designs'))).toBe(false);
    delete process.env.PINEPAPER_DESIGN_RECORDS;
    process.env.PINEPAPER_EXPORT_DIR = join(dir, 'none');
    expect(await recordDesign({ file: join(dir, 'x.mp4'), madeWith: 'pinepaper_draw', texts: [], colours: [], fonts: [] })).toBeNull();
    expect(existsSync(join(dir, 'none'))).toBe(false);
  });
  it('is asked for through the ontology tool, and passes over files that are not records', async () => {
    await film('one.mp4', 'Early Bird Bakery', '#2f855a'); writeFileSync(join(dir, 'designs', 'other.jsonld'), '{"a":');
    const r = await handleToolCall('pinepaper_query_ontology', { query: 'designs', search: 'bakery' }, {});
    expect(JSON.parse((r.content![0] as { text: string }).text)).toMatchObject({ total: 1, count: 1, designs: [{ words: ['Early Bird Bakery'], size: '1280x720', duration: 5 }] });
  });
  it('reads colours as a person names them', () => {
    expect(hexOf('#abc')).toBe('#aabbcc'); expect(hexOf('rgb(1, 2, 3)')).toBe('#010203'); expect(hexOf('none')).toBeNull();
    expect(['#2f855a', '#c23a22', '#ffffff', '#111111', '#1d4ed8', '#fbbf24', '#7c4a21'].map(colourName)).toEqual(['green', 'red', 'white', 'black', 'blue', 'yellow', 'brown']);
  });
});

describe('an open scene as a graph', () => {
  const doc = {
    'pp:dimensions': { 'schema:width': 1280, 'schema:height': 720 }, 'pp:duration': { '@value': 'PT2S' }, 'pp:backgroundColor': 'rgb(255, 244, 230)',
    'pp:nodes': [
      { '@id': 'pp:node/item_1', '@type': 'pp:Circle', 'pp:runtimeType': 'circle', 'pp:paint': { fillColor: '#ffaa00' }, 'pp:placement': { position: [640, 360] }, 'pp:kind': { name: 'sun' } },
      { '@id': 'pp:node/item_2', '@type': 'pp:Text', 'pp:runtimeType': 'text', 'pp:text': { content: 'Bakery opens', fontSize: 64, fontFamily: 'Anton' }, 'pp:paint': { fillColor: '#112233' }, 'pp:placement': { position: [640, 100] }, 'pp:motion': { keyframes: [{ time: 0, properties: { opacity: 0 } }] } },
    ],
    'pp:edges': [{ '@type': 'pp:orbits', 'pp:source': 'pp:node/item_2', 'pp:target': 'pp:node/item_1' }, { '@type': 'pp:contains', 'pp:source': 'pp:node/item_2', 'pp:target': 'pp:node/item_1' }],
  };
  it('reads back as a definition, with what is structure left out of the relations', () => {
    const d = definitionOfGraph(doc);
    expect(d).toMatchObject({ dimensions: { width: 1280, height: 720 }, duration: 2 });
    expect(d.data!.items![1]).toMatchObject({ id: 'item_2', type: 'text', content: 'Bakery opens', position: [640, 100], keyframes: [{ time: 0 }] });
    expect(d.data!.relations).toEqual([{ type: 'orbits', source: 'item_2', target: 'item_1', params: {} }] as never);
    expect(designOfScene('/x/a.mp4', 't', doc)).toMatchObject({ width: 1280, duration: 2, texts: [{ text: 'Bakery opens', font: 'Anton', color: '#112233' }], parts: ['sun'], relations: ['orbits'] });
  });
  it('keeps place, size, colours, words and keyframes of a definition', () => {
    const dg = new DesignGraph();
    const keyframes = [{ time: 0, properties: { x: 10 } }, { time: 1, properties: { x: 90 } }];
    const out = dg.toJsonLd(dg.extractFromDefinition({ id: 'a', name: 'A', category: 'c', data: { items: [{ id: 'title', type: 'text', content: 'Hi', fontSize: 40, position: [10, 20], fillColor: '#ff0000', keyframes }] } } as never)) as { 'pp:nodes': Record<string, unknown>[] };
    expect(out['pp:nodes'][0]).toMatchObject({ 'pp:text': { content: 'Hi', fontSize: 40 }, 'pp:placement': { position: [10, 20] }, 'pp:paint': { fillColor: '#ff0000' }, 'pp:motion': { keyframes }, 'pp:x': 10, 'pp:y': 20 });
  });
  type Node = Record<string, Record<string, unknown>> & { 'pp:runtimeType': string };
  const capture = (nodes: unknown[]) => {
    const seen: number[] = [];
    const app = { playbackTime: 1.5, sceneAt: (t: number) => { seen.push(t); }, canvasEl: { style: { backgroundColor: 'rgb(1, 2, 3)' } }, designGraph: { extractFromCanvas: () => ({}), toJsonLd: () => ({ 'pp:nodes': nodes }) } };
    const r = new Function('app', `return ${CAPTURE_GRAPH_CODE}`)(app) as { doc: { 'pp:nodes': Node[]; 'pp:backgroundColor': string } };
    return { ...r.doc, seen };
  };
  it('is taken at the start and leaves the playhead where it was', () => {
    expect(capture([])).toMatchObject({ seen: [0, 1.5], 'pp:backgroundColor': 'rgb(1, 2, 3)' });
  });
  it('sends as an outline every shape its type alone would not redraw', () => {
    const g = { space: 'position-relative', segments: [1, 2, 3, 4] }, fill = { fillColor: '#ff0000' };
    const type = (n: object) => capture([{ 'pp:geometry': g, 'pp:paint': fill, ...n }])['pp:nodes'][0]['pp:runtimeType'];
    expect(type({ 'pp:runtimeType': 'rectangle' })).toBe('rectangle');
    expect(type({ 'pp:runtimeType': 'rectangle', 'pp:placement': { rotation: 15 } })).toBe('path');
    expect(type({ 'pp:runtimeType': 'circle' })).toBe('circle');
    expect(type({ 'pp:runtimeType': 'circle', 'pp:paint': { ...fill, dashArray: [4, 4] } })).toBe('path');
    expect(type({ 'pp:runtimeType': 'circle', 'pp:paint': { strokeColor: '#ff0000' } })).toBe('path');
    expect(type({ 'pp:runtimeType': 'star' })).toBe('path');
  });
  it('gives a group that moves along one axis its place on the other', () => {
    const n = capture([{ 'pp:runtimeType': 'group', 'pp:placement': { position: [400, 300] }, 'pp:motion': { keyframes: [{ time: 0, properties: { x: 400 } }, { time: 2, properties: { x: 900 } }] } }])['pp:nodes'][0];
    expect(n['pp:motion'].keyframes).toEqual([{ time: 0, properties: { x: 400, y: 300 } }, { time: 2, properties: { x: 900, y: 300 } }]);
  });
  it('leaves the keyframes of an animated mask to the mask', () => {
    const mask = { type: 'circle', animated: true, animation: 'iris' }, motion = (properties: object) => capture([{ 'pp:runtimeType': 'rectangle', 'pp:motion': { mask, keyframes: [{ time: 0, properties }] } }])['pp:nodes'][0]['pp:motion'];
    expect(motion({ centerX: 1, centerY: 1, radius: 0 })).toEqual({ mask });
    expect(motion({ x: 5 }).keyframes).toHaveLength(1);
  });
  it('says what is missing where there is no studio to read', async () => {
    const r = await handleToolCall('pinepaper_analyze_design', {}, { executionMode: 'code' });
    expect(r.isError).toBe(true);
  });
  it('checks a proposed change by an item\'s name', () => {
    let asked: Record<string, unknown> = {};
    const app = { validateScene: () => ({}), validateOp: (op: Record<string, unknown>) => { asked = op; return { ok: true, diagnostics: [] }; }, getItemById: () => ({}), itemRegistry: { getAll: () => [{ itemId: 'item_1', item: {} }, { itemId: 'item_2', item: { data: { name: 'moon' } } }] } };
    new Function('app', `return ${codeGenerator.generateValidate({ mode: 'op', op: { kind: 'addRelation', from: 'moon', to: 'item_1', relation: 'orbits' } }).replace(/^\/\/[^\n]*\n/, '')}`)(app);
    expect(asked).toMatchObject({ from: 'item_2', to: 'item_1' });
  });
});

describe('a brand in a drawing', () => {
  it('has every role, from the ones the kit names', () => {
    expect(brandOf({ name: 'Oak', colors: { primary: '#2f855a' } })).toEqual({ name: 'Oak', colors: { primary: '#2f855a', secondary: '#2f855a', accent: '#2f855a', background: '#ffffff', text: '#111111' }, fonts: { heading: 'Poppins', body: 'Poppins' } });
    expect(brandOf(null)).toBeNull(); expect(brandOf({ colors: {} })).toBeNull();
  });
  it('is given only to a drawing whose code asks for it', () => {
    expect(usesBrand('function draw(ctx) { say(`${brand.name}`, 1, 2, 3, brand.colors.primary); }')).toBe(true);
    expect(usesBrand("// the brand\nfunction draw(ctx) { say('brand new', 1, 2, 3); }")).toBe(false);
    expect(usesBrand("const brand = '#fff'; function draw(ctx) { x(brand); }")).toBe(false);
    expect(usesBrand('function draw(ctx) { x(my.brand); }')).toBe(false);
  });
  it('reads past comments in linear time', () => {
    expect(usesBrand('/* brand */ function draw() {} // brand')).toBe(false);
    expect(usesBrand('/* a */ x(brand.name); /* b */')).toBe(true);
    const t0 = performance.now();
    for (const long of ['/*' + 'a/*'.repeat(100_000), '//\n/**/'.repeat(50_000)]) expect(usesBrand(long)).toBe(false);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
  it('is kept with the drawing, so a film changed later has the same one', () => {
    const brand = brandOf({ name: 'Oak', colors: { primary: '#2f855a' } })!;
    expect(madeAs(keptText('function draw() {}', { width: 9, height: 9, duration: 1, fps: 30, brand }))).toEqual({ width: 9, height: 9, duration: 1, fps: 30, brand });
  });
});

describe('what a drawing says about its words', () => {
  it('is read as data: anything malformed is left out', () => {
    for (const bad of [undefined, '', '{', '[]', 'null', '{"words":3,"found":[1,{"kind":"x"}]}']) expect(readWords(bad)).toEqual({ words: [], found: [], holds: [], diffs: [], visual: [] });
    expect(readWords(JSON.stringify({ words: [{ s: 'a', box: 'no', color: ['x', 1, 999] }] })).words[0]).toMatchObject({ text: 'a', box: [0, 0, 0, 0], color: '#0001ff' });
  });
  it('is named only when it lasts, and at most five times', () => {
    const f = (a: string, times: number) => ({ kind: 'off' as const, a, from: 1, to: 2, times, much: 12.4 });
    const made = { width: 9, height: 9, duration: 5, fps: 30, still: false };
    expect(wordFaults({ words: [], found: [f('a', 2), f('b', 9)] }, made)).toEqual(['"b" runs 12 px off the frame at 1 s.']);
    expect(wordFaults({ words: [], found: 'abcdefg'.split('').map((a) => f(a, 9)) }, made)).toHaveLength(5);
  });
  it('names type too small for a phone once, in a film and not on a page', () => {
    const w = (text: string, size: number, still = 1) => ({ text, font: 'Inter', size, color: '#000000', from: 0, to: 2, seen: 2, still, box: [0, 0, 9, 9] as [number, number, number, number], alpha: 1 });
    const made = { width: 1080, height: 1920, duration: 5, fps: 30, still: false }, words = [w('Terms apply', 15), w('Not in all shops', 18), w('Big news', 90), w('passing by', 9, 0)];
    expect(wordFaults({ words, found: [] }, made)).toEqual(['"Terms apply" is 15 px high, and 1 more: too small to read on a phone. From 24 px it can be read.']);
    expect(wordFaults({ words, found: [] }, { ...made, still: true })).toEqual([]);
    expect(wordFaults({ words: [w('Just enough', 24)], found: [] }, made)).toEqual([]);
  });
});
