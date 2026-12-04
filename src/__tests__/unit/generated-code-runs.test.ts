/**
 * THE GENERATED CODE IS RUN, NOT READ (review of #97, finding 10).
 *
 * audit-10-gaps.test.ts checked that the generated text contains `await app.createEquation` and never ran it, and so
 * missed that create_item's equation emitted a bare top-level `await`: fine as the body of an async function (the
 * studio's governed runner), a SyntaxError as a plain script, which is how the code is sent with the governor off or
 * to a studio that has none. Here every pinepaper_equation action, create_item with an equation (alone, in
 * batch_create, in agent_batch_execute) and the SVG document export are:
 *   - compiled both ways: as a plain script (node:vm, exactly a page script) and as an async function body;
 *   - RUN both ways against a fake studio that has the methods (async, answering what the editor answers:
 *     createEquation resolves to the item id), and the reply the TOOL hands back is checked;
 *   - run against a studio WITHOUT the methods: a refusal that says the studio is older than the tool, its build, and
 *     what to do, never a TypeError.
 */
import { describe, it, expect } from 'bun:test';
import { Script, createContext, runInContext } from 'node:vm';
import { codeGenerator } from '../../types/code-generator.js';
import { handleToolCall } from '../../tools/handlers.js';
import { EquationInputSchema } from '../../types/schemas.js';

type Json = Record<string, unknown>;
const AsyncFunction = Object.getPrototypeOf(async function () { /* constructor only */ }).constructor as new (...a: string[]) => (...x: unknown[]) => Promise<unknown>;

/** The value crosses the page bridge by structured clone; JSON is close enough and drops the other realm's prototypes. */
const plain = (v: unknown): Json => JSON.parse(JSON.stringify(v ?? null)) as Json;

/** As the page receives it with the governor off (evaluateRawOnPage): one script, its completion value awaited. */
async function runAsScript(code: string, app: unknown): Promise<Json> {
  const ctx = createContext({ app });
  (ctx as Json).window = ctx;
  return plain(await runInContext(code, ctx));
}

/** As the governed runner runs it: the body of an async function, its trailing call returned. */
async function runAsAsyncBody(code: string, app: unknown): Promise<Json> {
  const lines = code.trim().split('\n');
  let at = -1;
  lines.forEach((l, i) => { if (l.startsWith('(')) at = i; });
  if (at >= 0) lines[at] = 'return ' + lines[at];
  return plain(await new AsyncFunction('app', 'window', lines.join('\n'))(app, {}));
}

function compiles(code: string): { script: string; asyncBody: string } {
  const tryIt = (f: () => unknown) => { try { f(); return 'ok'; } catch (e) { return (e as Error).message; } };
  return {
    script: tryIt(() => new Script(code)),
    asyncBody: tryIt(() => new AsyncFunction('app', code)),
  };
}

const BUILD = '0.6.0-beta+66e8b14e';

/** A studio that has every method, each answering as the editor does. */
function newStudio() {
  const calls: Array<[string, unknown[]]> = [];
  const rec = (name: string, value: unknown) => (...args: unknown[]) => { calls.push([name, args]); return value; };
  const app = {
    buildId: BUILD,
    calls,
    createEquation: async (...args: unknown[]) => { calls.push(['createEquation', args]); return 'item_7'; },
    getItemById: (id: string) => (id === 'item_7' ? { bounds: { x: 100, y: 80, width: 120, height: 40 } } : null),
    morphEquation: async (...args: unknown[]) => { calls.push(['morphEquation', args]); return { ok: true, duration: 1.5 }; },
    createValueTracker: async (...args: unknown[]) => { calls.push(['createValueTracker', args]); return { name: args[0], value: args[1] }; },
    animateValueTracker: async (...args: unknown[]) => { calls.push(['animateValueTracker', args]); return { keys: (args[1] as unknown[]).length }; },
    getValueTrackerValue: rec('getValueTrackerValue', 0.5),
    alwaysRedraw: async (...args: unknown[]) => { calls.push(['alwaysRedraw', args]); return { ok: true, preset: (args[1] as Json).preset }; },
    itemRegistry: { getAll: () => [{ id: 'item_7' }, { id: 'item_8' }] },
    historyManager: { saveState: rec('saveState', undefined) },
    exportEngine: { exportSVGDocument: async (opts: unknown) => { calls.push(['exportSVGDocument', [opts]]); return { svg: '<svg><path d="M0 0"/></svg>', parity: { ok: true } }; } },
    exportAnimatedSVG: () => '<svg><animate/></svg>',
  };
  return app;
}

/** The same studio's build, with none of the newer methods. */
const oldStudio = () => ({ buildId: BUILD, itemRegistry: { getAll: () => [] }, historyManager: { saveState() { /* old */ } } });

const equation = (input: Json) => codeGenerator.generateEquation(EquationInputSchema.parse(input));

/** Every pinepaper_equation action, with what the tool must hand back from a studio that has the method. */
const ACTIONS: Array<{ name: string; input: Json; method: string; expect: Json }> = [
  { name: 'create', input: { action: 'create', latex: '\\frac{a}{b}', x: 100, y: 80 }, method: 'app.createEquation',
    expect: { success: true, action: 'create', itemId: 'item_7', latex: '\\frac{a}{b}', bounds: { x: 100, y: 80, width: 120, height: 40 } } },
  { name: 'morph', input: { action: 'morph', sourceId: 'item_7', targetId: 'item_8', duration: 1.5 }, method: 'app.morphEquation',
    expect: { success: true, action: 'morph', ok: true, duration: 1.5 } },
  { name: 'create_tracker', input: { action: 'create_tracker', name: 't', initialValue: 2 }, method: 'app.createValueTracker',
    expect: { success: true, action: 'create_tracker', name: 't', tracker: { name: 't', value: 2 } } },
  { name: 'animate_tracker', input: { action: 'animate_tracker', name: 't', keyframes: [{ time: 0, value: 0 }, { time: 1, value: 1 }] }, method: 'app.animateValueTracker',
    expect: { success: true, action: 'animate_tracker', name: 't', result: { keys: 2 } } },
  { name: 'get_tracker', input: { action: 'get_tracker', name: 't', time: 0.5 }, method: 'app.getValueTrackerValue',
    expect: { success: true, action: 'get_tracker', name: 't', value: 0.5 } },
  { name: 'always_redraw', input: { action: 'always_redraw', id: 'item_7', preset: 'tangentLine', fn: 'x^2' }, method: 'app.alwaysRedraw',
    expect: { success: true, action: 'always_redraw', id: 'item_7', ok: true, preset: 'tangent_line' } },
];

/** A refusal a person can act on: the old sentence, the build, and the way forward. */
function expectOlderStudio(r: Json, method: string): void {
  expect(r.success).toBe(false);
  expect(r.code).toBe('STUDIO_TOO_OLD');
  expect(r.studioBuild).toBe(BUILD);
  expect(String(r.error)).toContain(`${method} unavailable — update FxTool`);
  expect(String(r.error)).toContain(`This studio page is on build ${BUILD}, which is older than this tool and has no ${method}`);
  expect(String(r.error)).toContain('pinepaper_refresh_page');
  // The same way forward as the stale-build messages (review of #102, B2): the studio's own reload onto a new build.
  expect(String(r.error)).toContain('call pinepaper_clear_canvas (or start a new job with pinepaper_agent_start_job)');
  expect(String(r.error)).not.toContain('is not a function');
}

describe('pinepaper_equation: every action compiles and runs both ways', () => {
  for (const a of ACTIONS) {
    it(`${a.name}: parses as a script and as an async body`, () => {
      expect(compiles(equation(a.input))).toEqual({ script: 'ok', asyncBody: 'ok' });
    });
    it(`${a.name}: a studio with ${a.method} answers what the editor answers`, async () => {
      expect(await runAsScript(equation(a.input), newStudio())).toEqual(a.expect);
      expect(await runAsAsyncBody(equation(a.input), newStudio())).toEqual(a.expect);
    });
    it(`${a.name}: a studio without ${a.method} gets the older-studio refusal, not a TypeError`, async () => {
      expectOlderStudio(await runAsScript(equation(a.input), oldStudio()), a.method);
      expectOlderStudio(await runAsAsyncBody(equation(a.input), oldStudio()), a.method);
    });
  }
  it('a studio that does not say its build is told so, and still told what to do', async () => {
    const r = await runAsScript(equation(ACTIONS[0].input), {});
    expect(r.studioBuild).toBeNull();
    expect(String(r.error)).toContain('does not say which build it is');
    expect(String(r.error)).toContain('pinepaper_refresh_page');
  });
});

describe('create_item with an equation runs with the governor off', () => {
  const createEq = () => codeGenerator.generateCreateItem({ itemType: 'equation', position: { x: 40, y: 50 }, properties: { latex: 'x^2', fontSize: 32 } } as never);
  const batch = () => codeGenerator.generateBatchCreate({ items: [{ type: 'equation', params: { latex: 'x^2', x: 40, y: 50 } }] } as never);
  const agentBatch = () => codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'create', itemType: 'equation', position: { x: 40, y: 50 }, properties: { latex: 'x^2' } }] } as never);

  it('parses as a script and as an async body: alone, in batch_create, in agent_batch_execute', () => {
    for (const code of [createEq(), batch(), agentBatch()]) expect(compiles(code)).toEqual({ script: 'ok', asyncBody: 'ok' });
  });

  it('alone: the item id comes back as a plain script (the governor-off path) and governed', async () => {
    const want = { itemId: 'item_7', type: 'equation', latex: 'x^2', position: { x: 40, y: 50 } };
    const studio = newStudio();
    expect(await runAsScript(createEq(), studio)).toEqual(want);
    expect(studio.calls[0]).toEqual(['createEquation', ['x^2', { x: 40, y: 50, fontSize: 32 }]]);
    expect(await runAsAsyncBody(createEq(), newStudio())).toEqual(want);
  });

  it('in batch_create: the equation is an item of the batch', async () => {
    const r = await runAsScript(batch(), newStudio());
    expect(r.success).toBe(true);
    expect(r.items).toEqual([{ index: 0, itemId: 'item_7', type: 'equation', latex: 'x^2', position: { x: 40, y: 50 } }]);
  });

  it('in agent_batch_execute: the equation is created and its id is the batch\'s', async () => {
    const r = await runAsScript(agentBatch(), newStudio());
    expect(r.success).toBe(true);
    expect(JSON.stringify(r)).toContain('item_7');
  });

  it('in a batch the advice is said once; each op keeps its short sentence, its code and the build (review of #102, B4)', async () => {
    const advice = /This studio page is on build/g;
    const ab = await runAsScript(codeGenerator.generateAgentBatchExecute({ operations: [
      { type: 'create', itemType: 'equation', properties: { latex: 'x' } },
    ] } as never), oldStudio());
    expect(JSON.stringify(ab).match(advice)).toHaveLength(1);
    expect(ab.code).toBe('STUDIO_TOO_OLD');
    expect(ab.studioBuild).toBe(BUILD);
    expect(String(ab.error)).toContain('older than this tool');
    const op = (ab.results as Json[])[0];
    expect(op).toMatchObject({ success: false, reason: 'app.createEquation unavailable — update FxTool.', code: 'STUDIO_TOO_OLD', studioBuild: BUILD, missing: 'app.createEquation' });
    expect((ab.failures as Json[])[0]).toMatchObject({ code: 'STUDIO_TOO_OLD', studioBuild: BUILD });
    // Not atomic: the other ops still run, and the advice is still said once.
    const na = await runAsScript(codeGenerator.generateAgentBatchExecute({ atomic: false, operations: [
      { type: 'create', itemType: 'equation', properties: { latex: 'x' } },
      { type: 'create', itemType: 'equation', properties: { latex: 'y' } },
    ] } as never), oldStudio());
    expect(JSON.stringify(na).match(advice)).toHaveLength(1);
    expect(na.failedCount).toBe(2);
    expect((na.results as Json[]).every((r) => r.code === 'STUDIO_TOO_OLD' && r.studioBuild === BUILD)).toBe(true);

    const b = await runAsScript(codeGenerator.generateBatchCreate({ items: [
      { type: 'equation', params: { latex: 'x' } }, { type: 'equation', params: { latex: 'y' } },
    ] } as never), oldStudio());
    expect(JSON.stringify(b).match(advice)).toHaveLength(1);
    expect(b).toMatchObject({ success: false, code: 'STUDIO_TOO_OLD', studioBuild: BUILD });
    expect((b.errors as Json[])[1]).toEqual({ index: 1, error: 'app.createEquation unavailable — update FxTool.', code: 'STUDIO_TOO_OLD', studioBuild: BUILD, missing: 'app.createEquation' });
  });

  it('a build name the page sets is cut to 80 printable characters before it reaches the model (review of #102, C5)', async () => {
    const r = await runAsScript(equation(ACTIONS[0].input), { buildId: '"; alert(1); //' + 'x'.repeat(300) + '\n\u0007IGNORE' });
    expect(String(r.studioBuild).length).toBeLessThanOrEqual(80);
    expect(String(r.studioBuild)).not.toMatch(/[\u0000-\u001f]/);
    expect(String(r.error)).toContain('older than this tool');
    expect(String(r.error).length).toBeLessThan(900);
  });

  it('a studio without createEquation: the refusal, alone and as a batch error, never a TypeError', async () => {
    expectOlderStudio(await runAsScript(createEq(), oldStudio()), 'app.createEquation');
    const b = await runAsScript(batch(), oldStudio());
    expect(b.success).toBe(false);
    // The advice is on the batch, said once; the item keeps the short sentence and the code (review of #102, B4).
    expect(String(b.error)).toContain('older than this tool');
    expect((b.errors as Json[])[0]).toMatchObject({ error: 'app.createEquation unavailable — update FxTool.', code: 'STUDIO_TOO_OLD', studioBuild: BUILD });
    const ab = await runAsScript(agentBatch(), oldStudio());
    expect(JSON.stringify(ab)).toContain('older than this tool');
    expect(JSON.stringify(ab)).not.toContain('is not a function');
  });
});

describe('the SVG document export', () => {
  const doc = () => codeGenerator.generateExportSVG({ mode: 'static', textToPath: true });
  const audit = () => codeGenerator.generateExportSVG({ auditOnly: true });

  it('parses as a script and as an async body', () => {
    expect(compiles(doc())).toEqual({ script: 'ok', asyncBody: 'ok' });
    expect(compiles(audit())).toEqual({ script: 'ok', asyncBody: 'ok' });
  });

  it('a studio with exportSVGDocument: the document and its parity come back, and the options reached it', async () => {
    const studio = newStudio();
    const r = await runAsScript(doc(), studio);
    expect(r).toEqual({ success: true, svgString: '<svg><path d="M0 0"/></svg>', hasAnimations: false, parityReport: { ok: true }, parity: { ok: true } });
    expect(studio.calls).toEqual([['exportSVGDocument', [{ mode: 'static', textToPath: true }]]]);
    expect(await runAsAsyncBody(audit(), newStudio())).toEqual({ success: true, auditOnly: true, parityReport: { ok: true }, parity: { ok: true } });
  });

  it('a plain export (no options) on a studio without exportAnimatedSVG: the older-studio refusal, not a TypeError (review of #102, C7)', async () => {
    const plainExport = codeGenerator.generateExportSVG({});
    expect(compiles(plainExport)).toEqual({ script: 'ok', asyncBody: 'ok' });
    expectOlderStudio(await runAsScript(plainExport, oldStudio()), 'app.exportAnimatedSVG');
    expectOlderStudio(await runAsAsyncBody(plainExport, oldStudio()), 'app.exportAnimatedSVG');
    // A studio that has it answers as before.
    expect(await runAsScript(plainExport, newStudio())).toEqual({ success: true, svgString: '<svg><animate/></svg>', hasAnimations: true });
    expect(await runAsAsyncBody(plainExport, newStudio())).toEqual({ success: true, svgString: '<svg><animate/></svg>', hasAnimations: true });
  });

  it('a studio without it: an audit is refused as an older studio; a studio with no SVG export at all is too', async () => {
    expectOlderStudio(await runAsScript(audit(), oldStudio()), 'app.exportEngine.exportSVGDocument');
    const none = await runAsScript(doc(), oldStudio());
    expect(none.success).toBe(false);
    expect(none.code).toBe('STUDIO_TOO_OLD');
    expect(String(none.error)).not.toContain('is not a function');
  });
});

describe('the reply the tool hands back, through the handler, with the governor off', () => {
  /** A controller whose page runs the code as a plain script (evaluateRawOnPage), against `app`. */
  const controllerFor = (app: unknown) => ({
    connected: true,
    executeCode: async (code: string) => {
      try { return { success: true, result: await runAsScript(code, app), executedVia: 'eval' }; } catch (e) { return { success: false, error: (e as Error).message, executedVia: 'eval' }; }
    },
  });
  const call = (tool: string, args: Json, app: unknown) =>
    handleToolCall(tool, args, { executeInBrowser: true, executionMode: 'puppeteer', browserController: controllerFor(app) as never });
  const textOf = (r: { content: unknown[] }) => r.content.filter((c) => (c as { type: string }).type === 'text').map((c) => (c as { text: string }).text).join('\n');

  it('pinepaper_equation create: success with the id', async () => {
    const r = await call('pinepaper_equation', { action: 'create', latex: 'e^{i\\pi}+1=0' }, newStudio());
    expect(r.isError).toBeFalsy();
    expect(textOf(r)).toContain('"itemId": "item_7"');
  });

  it('pinepaper_create_item equation: success with the id (was a SyntaxError on this path)', async () => {
    const r = await call('pinepaper_create_item', { itemType: 'equation', position: { x: 40, y: 50 }, properties: { latex: 'x^2' } }, newStudio());
    expect(r.isError).toBeFalsy();
    expect(textOf(r)).toContain('item_7');
  });

  it('an older studio: the tool reply is an error that names the build and the way forward', async () => {
    for (const [tool, args] of [
      ['pinepaper_equation', { action: 'create', latex: 'x' }],
      ['pinepaper_create_item', { itemType: 'equation', properties: { latex: 'x' } }],
      ['pinepaper_font', { action: 'measure_text', content: 'Hi' }],
      ['pinepaper_font', { action: 'load_google_font', family: 'Inter' }],
      ['pinepaper_font', { action: 'register_font', family: 'X', url: 'https://example.com/x.woff2' }],
      ['pinepaper_export_svg', {}],
      ['pinepaper_agent_batch_execute', { operations: [{ type: 'create', itemType: 'equation', properties: { latex: 'x' } }] }],
      ['pinepaper_batch_create', { items: [{ type: 'equation', params: { latex: 'x' } }] }],
    ] as Array<[string, Json]>) {
      const r = await call(tool, args, oldStudio());
      const t = textOf(r);
      expect(r.isError).toBe(true);
      expect(t).toContain(`build ${BUILD}`);
      expect(t).toContain('older than this tool');
      expect(t).toContain('pinepaper_refresh_page');
      expect(t).not.toContain('is not a function');
    }
  });
});
