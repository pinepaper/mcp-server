/**
 * TEXT AN ARGUMENT CARRIES IS NEVER CODE. With code switched off, the server must not be a way to run JavaScript in the
 * studio page, so no argument may reach the generated code outside a string. Every tool is called with a marker in each
 * argument its schema has, and the calls and batch ops below in every place of a call that is known to run. The marker
 * is looked for in the parsed code (helpers/code-boundary.ts).
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { booleanJs, numberJs } from '../../utils/js-literal.js';
import { codeRunFor, MARK, markerIn, PAYLOADS, PROPERTY_KEYS, slots, toolSchema } from '../helpers/code-boundary.js';

const P = { x: 1, y: 1 };
const KF = [{ time: 0, properties: { x: 1 } }, { time: 1, properties: { x: 9 } }];
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9"/></svg>';

/** Calls that run, one per tool or action the schema alone does not build a valid call for. */
const CALLS: Array<[string, any]> = [
 ['import_image', { url: PNG, name: 'a', position: P, maxWidth: 9, opacity: 1, shadowColor: '#fff', shadowBlur: 1 }], ['import_svg', { svgString: SVG, position: P, scale: 1 }],
 ['capture_frames', { times: [0, 1] }], ['text_effect', { action: 'apply', itemId: 'item_1', effect: 'wave', options: { a: 1 } }],
 ['game', { action: 'create_tilemap', cols: 2, rows: 2, tileSize: 9, origin: P }],
 ['design_system', { action: 'compose', style: 'minimal', title: 'a', subtitle: 'b', body: 'c' }], ['motion', { action: 'apply', itemId: 'item_1', motion: 'fade' }],
 ['character', { concept: 'pp:Bird', id: 'a', at: P, position: P, palette: { a: '#fff' }, ink: '#000' }],
 ['camera_animate', { keyframes: [{ time: 0, x: 1, y: 1, zoom: 1 }, { time: 1, x: 2, y: 2, zoom: 2 }], duration: 1 }], ['camera', { action: 'zoom', direction: 'in' }], ['camera', { action: 'pan', direction: 'left' }], ['camera', { action: 'move_to', x: 1, y: 1, zoom: 1 }],
  ['export_store', { action: 'save', exportId: 'a' }], ['export_store', { action: 'release', exportId: 'a' }], ['draw_knots', { points: [P, P], threadColor: '#fff' }], ['draw_weave', { warpColor: '#fff', bounds: { x: 0, y: 0, width: 9, height: 9 } }], ['get_items', { filter: { type: 'circle' } }],
 ['set_background_color', { color: '#fff' }], ['agent_export', { format: 'mp4', duration: 1, fps: 5 }], ['agent_export', { format: 'svg' }], ['agent_export', { format: 'pdf', pdf: {} }], ['agent_export', { format: 'gif', loop: 1, duration: 1 }], ['agent_export', { format: 'sheet', duration: 1 }], ['agent_export', { format: 'html5-ad', ad: {} }],
 ['apply_custom_mask', { itemId: 'item_1', maskType: 'circle', keyframes: [{ time: 0, properties: { radius: 1 } }, { time: 1, properties: { radius: 9 } }], maskOptions: { a: 1 } }],
 ['relight', { action: 'set', itemId: 'item_1', lights: [{ type: 'point', x: 1, y: 1, color: '#fff', intensity: 1 }] }],
 ['render_batch', { rows: [{ changes: { item_1: { content: 'x' } } }], export: { format: 'png' } }],
 ['game', { action: 'pathfind', grid: { cols: 2, rows: 2, tileSize: 9, data: [0, 0, 0, 0] }, start: P, goal: P }],
 ['scene_graph', { action: 'create', graph: { nodes: [{ id: 'a', next: 'b', title: 't' }, { id: 'b', kind: 'end' }] }, opts: { a: 1 } }],
 ['morph_sequence', { itemId: 'item_1', states: [{ at: 0, shape: { itemType: 'circle', position: P, properties: { radius: 9 } } }, { at: 1, shape: { itemType: 'circle', position: P, properties: { radius: 4 } } }] }],
 ['map_data', { action: 'export_geojson', selectedOnly: true, download: false, filename: 'a' }], ['map_data', { action: 'export_original_geojson', download: false, filename: 'a' }], ['hand_drawn', { action: 'reveal', itemId: 'item_1', duration: 1 }],
];
/** Batch ops that run. */
const OPS: Record<string, any> = { set_canvas_size: { width: 800, height: 600 }, set_background: { backgroundColor: '#fff' }, execute_generator: { generatorName: 'drawWaves', generatorParams: { a: 1 } }, delete: { itemId: 'item_1' }, group: { itemIds: ['item_1', 'item_2'], name: 'g' }, animate: { itemId: 'item_1', animationType: 'pulse', animationOptions: { speed: 1 } }, apply_mask: { itemId: 'item_1', maskType: 'wipeLeft', maskOptions: { duration: 1 } }, play_timeline: { action: 'play', duration: 2 }, relation: { sourceId: 'item_1', targetId: 'item_2', relationType: 'orbits', relationOptions: { radius: 4 } }, pattern: { kind: 'wave', members: ['item_1'], params: { a: 1 } }, patch: { itemId: 'item_1', properties: { x: 1 }, keyframes: KF }, add_filter: { filterType: 'blur', params: { radius: 1 } }, apply_effect: { itemId: 'item_1', effectType: 'sparkle', params: { a: 1 } }, import_svg: { svgString: SVG, position: P }, import_image: { url: PNG, position: P }, import_video: { url: 'data:video/mp4;base64,AAAA' }, media: { action: 'upload_video', url: 'data:video/mp4;base64,AAAA' }, rigging: { action: 'create_skeleton', name: 'a' }, ring: { count: 3, radius: 9, center: P, itemType: 'circle', create: { itemType: 'circle', properties: { radius: 4 } } }, grid: { rows: 2, cols: 2, itemType: 'circle', create: { itemType: 'circle', properties: { radius: 4 } } }, stagger: { itemIds: ['item_1', 'item_2'], keyframes: KF, step: 0.1 }, orbit: { itemIds: ['item_1'], center: P, radius: 4 }, timeline: { itemId: 'item_1', keyframes: KF, tracks: [{ itemId: 'item_1', keyframes: KF }] }, create_many: { itemType: 'circle', items: [{ x: 1, y: 1, radius: 3 }] }, link: { from: 'item_1', to: 'item_2' }, keyframe_animate: { itemId: 'item_1', keyframes: KF, duration: 1, properties: {} }, create: { itemType: 'text', position: P, properties: { content: 'a' } }, modify: { itemId: 'item_1', properties: { x: 1 } } };
Object.assign(OPS, { orbit: { targetId: 'item_2', count: 2, radius: 4, itemType: 'circle' }, timeline: { tweens: [{ to: 'item_1', vars: { x: 2 }, duration: 1, at: 0 }] }, link: { from: 'item_1', to: 'item_2', length: 9, properties: { color: '#fff' } }, pattern: { id: 'p', kind: 'phase_wave', members: ['item_1'], params: { a: 1 } } });

const quiet = { fetch: globalThis.fetch, error: console.error, warn: console.warn, dir: process.env.PINEPAPER_EXPORT_DIR };
let out = '';
beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'pp-boundary-'));
  process.env.PINEPAPER_EXPORT_DIR = out;
  globalThis.fetch = (async () => { throw new Error('no network in this test'); }) as never;
  console.error = () => {}; console.warn = () => {};
});
afterAll(() => {
  globalThis.fetch = quiet.fetch; console.error = quiet.error; console.warn = quiet.warn;
  if (quiet.dir === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = quiet.dir;
  rmSync(out, { recursive: true, force: true });
});

/** Every option name the generators read off a call or an op, so an open record is tried with the names that matter. */
const OPTION_NAMES = [...new Set([...PROPERTY_KEYS, ...['src/types/code-generator.ts', 'src/tools/batch-macros.ts', 'src/tools/batch-op-names.ts']
  .flatMap((f) => [...readFileSync(join(import.meta.dir, '../../..', f), 'utf8').matchAll(/\b(?:op|ao|cop|o|opts|options|params|p|props|properties|po|ro|entry|cfg)(?: as [^)]{1,60})?\)?\??\.([a-zA-Z]\w*)/g)].map((m) => m[1]))])];

/** The call with one place replaced: each value in it, and each option name it does not have. */
function* places(v: any, path = ''): Generator<[string, (x: unknown) => any]> {
  if (path) yield [path, (x) => x];
  if (Array.isArray(v)) {
    for (let i = 0; i < Math.min(v.length, 2); i++) for (const [p, f] of places(v[i], `${path}[${i}]`)) yield [p, (x) => v.map((e, j) => (j === i ? f(x) : e))];
  } else if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) for (const [p, f] of places(v[k], `${path}.${k}`)) yield [p, (x) => ({ ...v, [k]: f(x) })];
    for (const k of OPTION_NAMES) if (!(k in v)) yield [`${path}.${k}`, (x) => ({ ...v, [k]: x })];
  }
}
const BARE = PAYLOADS[0];
const soon = (p: Promise<string[]>) => Promise.race([p, new Promise<string[]>((r) => setTimeout(() => r([]), 1500))]);
async function escapes(tool: string, args: any): Promise<boolean> { return (await soon(codeRunFor(tool, args))).some((c) => markerIn(c) !== 'data'); }

describe('the check itself', () => {
  it('tells a marker in a string from one that runs', () => {
    expect(markerIn(`app.create('circle', { name: "${MARK}()" });`)).toBe('data');
    expect(markerIn(`item.opacity = ${MARK}();`)).toBe('code');
    expect(markerIn(`item.name = "a"; }} ${MARK}`)).toBe('unparsed');
  });
  it('writes numbers and flags as literals', () => {
    expect([numberJs('0.5'), numberJs(2), numberJs('alert(1)', 1), numberJs(NaN, 5), numberJs([`${MARK}()`], 1), numberJs('')]).toEqual(['0.5', '2', '1', '5', '1', '0']);
    expect([booleanJs(true), booleanJs('true'), booleanJs('alert(1)'), booleanJs(undefined)]).toEqual(['true', 'true', 'false', 'false']);
  });
});

describe('no argument runs as code', () => {
  // These take code by design and are refused while the switch is off, or call out of the page.
  const APART = /custom_code|register_custom_relation|browser_|p5_draw|report_bug|^pinepaper_draw$/;
  it('in any argument of any tool', async () => {
    const found: string[] = [];
    for (const t of PINEPAPER_TOOLS) {
      if (APART.test(t.name)) continue;
      const s = toolSchema(t.name);
      for (const action of s.properties?.action?.enum ?? [undefined]) {
        let n = 0;
        for (const slot of slots(s)) {
          if (!slot.path || slot.path === '.action' || ++n > 700) continue;
          if (await escapes(t.name, { ...(slot.put(BARE) as object), ...(action ? { action } : {}) })) found.push(`${t.name} ${action ?? ''} ${slot.path}`);
        }
      }
    }
    expect(found).toEqual([]);
  }, 300_000);

  it('in any place of a call that runs', async () => {
    const found: string[] = [], idle: string[] = [];
    for (const [name, base] of CALLS) {
      const tool = `pinepaper_${name}`;
      if (!(await soon(codeRunFor(tool, base))).length) idle.push(`${name} ${base.action ?? ''}`);
      for (const [path, put] of places(base)) if (await escapes(tool, put(BARE))) found.push(`${name} ${base.action ?? ''} ${path}`);
    }
    expect({ found, idle }).toEqual({ found: [], idle: [] });
  }, 300_000);

  it('in any option of any batch op', async () => {
    const found: string[] = [], idle: string[] = [];
    for (const [type, fields] of Object.entries(OPS)) {
      const op = { type, ...fields };
      if (!(await soon(codeRunFor('pinepaper_agent_batch_execute', { operations: [op] }))).length) idle.push(type);
      for (const [path, put] of places(op)) if (path !== '.type' && await escapes('pinepaper_agent_batch_execute', { operations: [put(BARE)] })) found.push(`${type} ${path}`);
    }
    expect({ found, idle }).toEqual({ found: [], idle: [] });
  }, 300_000);

  it('in a quoted value that tries to close its quotes', async () => {
    const found: string[] = [];
    for (const [type, fields] of Object.entries(OPS)) for (const [path, put] of places({ type, ...fields })) {
      if (path === '.type' || path.split('.').length > 3) continue;
      for (const p of PAYLOADS.slice(1, 7)) if (OPTION_NAMES.indexOf(path.split('.').pop()!) < 40 && await escapes('pinepaper_agent_batch_execute', { operations: [put(p)] })) found.push(`${type} ${path} ${JSON.stringify(p)}`);
    }
    expect(found).toEqual([]);
  }, 300_000);
});

describe('an opacity that is not a number', () => {
  it('is refused by name on every door, and a numeric string still works', async () => {
    const { handleToolCall } = await import('../../tools/handlers.js');
    const ran: string[] = [];
    const o = { executeInBrowser: true, executionMode: 'puppeteer' as const, browserController: { connected: true, connect: async () => undefined, executeCode: async (c: string) => { ran.push(c); return { success: true, result: { success: true } }; } } as never };
    const bad: Array<[string, any]> = [
      ['pinepaper_create_item', { itemType: 'circle', position: P, properties: { opacity: 'half' } }],
      ['pinepaper_modify_item', { itemId: 'item_1', properties: { opacity: 'half' } }],
      ['pinepaper_agent_batch_execute', { operations: [{ type: 'create', itemType: 'circle', position: P, properties: { opacity: 'half' } }] }],
    ];
    for (const [tool, args] of bad) {
      const r = await handleToolCall(tool, args, o);
      expect(r.isError).toBe(true);
      expect(JSON.stringify(r.content)).toMatch(/opacity must be a (number from 0 to 1|finite number)/);
    }
    expect(ran).toEqual([]);
    await handleToolCall('pinepaper_create_item', { itemType: 'circle', position: P, properties: { opacity: '0.5' } }, o);
    expect(ran.join('')).toContain('item.opacity = 0.5;');
  });
});
