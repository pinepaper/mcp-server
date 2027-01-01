/** pinepaper_draw {find}, asked in the words people use, and the names and sizes a call is given. */
import { describe, expect, it } from 'bun:test';
import { findText } from '../../draw/find.js';
import { PARTS } from '../../draw/parts/index.js';
import { LOAD_WORDS, resolveLoad } from '../../tools/load-words.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { projectFileName } from '../../tools/handlers/export.js';
import { codeGenerator } from '../../types/code-generator.js';
import { AgentExportInputSchema, DrawInputSchema } from '../../types/schemas.js';

describe('find', () => {
  it('answers a helper by its name in the words it always had', () => {
    for (const p of PARTS) expect(findText(p.name), p.name).toContain(`${p.name}: ${p.makes}.\n ${p.call}\n ${p.example}`);
  });
  it('finds a helper from everyday words', () => {
    for (const [ask, name] of [['letter tracing', 'tracing'], ['dinosaur maze', 'maze'], ['snow falling', 'snowfall'], ['two people walking', 'walker'], ['glossy bottle', 'surface'], ['cute mascot', 'acting'], ['curved text', 'textOn']] as const) expect(findText(ask).startsWith(`${name}: `), ask).toBe(true);
  });
  it('says first that there is nothing, and does not pass off a helper that shares one loose word', () => {
    for (const ask of ['wave', 'weekly chart printable', 'planets orbiting', 'flash cards', 'stained glass', 'watercolour', 'unicorn']) expect(findText(ask), ask).toStartWith(`No helper is made for ${JSON.stringify(ask)}: draw it yourself`);
    for (const ask of ['perspective drawing', 'shadow puppets', 'vintage travel poster', 'human face', 'elephant walking', 'yoga studio', 'mermaid coloring page', 'sound wave poster', 'reward chart', 'treasure map']) expect(findText(ask).split('\n').slice(0, -1), ask).toEqual([`No helper is made for ${JSON.stringify(ask)}: draw it yourself with the functions you have.`]);
  });
  it('takes two loose words for the same helper as meaning it', () => {
    for (const [ask, name] of [['studio lighting', 'studioLight'], ['text on a path', 'textOn'], ['word find', 'wordSearch'], ['map route', 'along'], ['falling leaves', 'snowfall']] as const) expect(findText(ask).startsWith(`${name}: `), ask).toBe(true);
  });
  it('points to the tools that hold what a drawing cannot', () => {
    for (const [ask, load] of [['map with two countries', 'map'], ['flowchart', 'diagram'], ['flow chart', 'diagram'], ['mind map', 'diagram'], ['animated line chart', 'chart'], ['cheerful music', 'sound'], ['subtitles', 'captions']] as const) expect(findText(ask), ask).toContain(`{load:["${load}"]}`);
    expect(findText('transparent background gif')).toContain('format:"apng"');
  });
  it('names only words that load', () => {
    const words = [...new Set(['map with flowchart chart music captions lottie equation quiz'].flatMap((a) => [...findText(a).matchAll(/load:\["(\w+)"\]/g)].map((m) => m[1]!)))];
    expect(words.length).toBe(8);
    expect(Object.keys(LOAD_WORDS).length).toBeGreaterThan(0);
    for (const w of words) expect(resolveLoad([w], PINEPAPER_TOOLS).unknown, w).toEqual([]);
  });
  it('lists the looks, and gives one by its everyday name', () => {
    for (const ask of ['styles', 'art styles', 'looks']) expect(findText(ask), ask).toContain('bauhaus geometric');
    expect(findText('gatsby party poster')).toContain('Look "art deco geometric": page #0b0d17');
    expect(findText('pixel art')).toContain('Look "pixel art 8bit"');
    expect(findText('helpers')).toContain('walker (where every joint');
  });
});

describe('an edge named as the anchor and as the pivot', () => {
  it('is held once while the item grows', () => {
    const make = (properties: object) => codeGenerator.generateCreateItem({ itemType: 'rectangle', position: { x: 100, y: 300 }, properties: { width: 80, height: 200, ...properties } });
    const once = 'item.anchor = undefined; delete item.data.anchor;';
    for (const edge of ['bottom', 'top']) expect(make({ anchor: edge, pivot: edge })).toContain(once);
    for (const p of [{ anchor: 'bottom' }, { pivot: 'bottom' }, { anchor: 'bottom', pivot: 'top' }]) expect(make(p)).not.toContain(once);
  });
});

describe('what a call is given', () => {
  it('names a saved project as asked, and never another kind of file', () => {
    expect(projectFileName('sales-by-quarter')).toBe('sales-by-quarter.pinepaper.json');
    for (const n of ['my card.json', 'my card.pinepaper.json', ' my card ']) expect(projectFileName(n)).toBe('my card.pinepaper.json');
    expect(projectFileName('package.json')).toBe('package.pinepaper.json');
    expect(projectFileName('../../etc/x')).toBe('etc-x.pinepaper.json');
    for (const n of [undefined, '', '..', '.json', '///']) expect(projectFileName(n)).toBeNull();
  });
  it('takes the moment of a picture', () => {
    expect(DrawInputSchema.parse({ from: 'a.mp4', time: 4.6, output: 'a.png' }).time).toBe(4.6);
    expect(DrawInputSchema.safeParse({ time: -1 }).success).toBe(false);
  });
  it('says what makes a picture larger when scale does not', () => {
    const r = AgentExportInputSchema.safeParse({ format: 'png', scale: 2 });
    expect(r.success ? '' : r.error.message).toContain('resolution: ');
  });
});
