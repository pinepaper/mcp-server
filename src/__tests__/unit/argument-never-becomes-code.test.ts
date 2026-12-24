/**
 * A tool argument is data. The camera actions wrote `level`, `duration`, `amount`, `x`, `y` and `zoom` into page code
 * unchecked, so a string in a number's place became part of the program; font create_glyph wrote `pathId` inside a
 * quoted error message, so an apostrophe in an id ended the string. Neither went through PINEPAPER_ALLOW_CODE.
 */
import { describe, it, expect } from 'bun:test';
import { handleToolCall } from '../../tools/handlers.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';

const MARK = '__PWNED__';
const PAYLOAD = `0); globalThis.${MARK} = 1; ((0`;

const call = async (tool: string, args: Record<string, unknown>) =>
  JSON.stringify(await handleToolCall(tool, args, { executionMode: 'code' } as never));

describe('pinepaper_camera numbers are numbers', () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ['zoom duration', { action: 'zoom', direction: 'in', duration: PAYLOAD }],
    ['zoom level', { action: 'zoom', direction: 'in', level: PAYLOAD }],
    ['pan amount', { action: 'pan', direction: 'left', amount: PAYLOAD }],
    ['pan x', { action: 'pan', x: PAYLOAD, y: 10 }],
    ['pan y', { action: 'pan', x: 10, y: PAYLOAD }],
    ['move_to duration', { action: 'move_to', x: 1, y: 2, zoom: 1, duration: PAYLOAD }],
    ['reset duration', { action: 'reset', duration: PAYLOAD }],
    ['a NaN duration', { action: 'reset', duration: Number.NaN }],
  ];
  for (const [name, args] of cases) {
    it(`${name}: refused, and never written into the code`, async () => {
      const reply = await call('pinepaper_camera', args);
      // The refusal may quote the value back; what must not exist is page code built from it.
      expect(reply).not.toContain('app.camera');
      expect(reply).toContain('"isError":true');
      expect(reply).toMatch(/must be a finite number/);
    });
  }

  it('real numbers still reach the camera', async () => {
    expect(await call('pinepaper_camera', { action: 'zoom', direction: 'in', level: 3, duration: 1.5 })).toContain('zoomIn(3, 1.5)');
    expect(await call('pinepaper_camera', { action: 'pan', x: -40, y: 12 })).toContain('panTo(-40, 12, 0.5)');
    expect(await call('pinepaper_camera', { action: 'reset' })).toContain('reset(0.5)');
  });
});

describe('pinepaper_font create_glyph', () => {
  it('an id with an apostrophe stays inside its string', async () => {
    const pathId = `x' }; globalThis.${MARK} = 1; return { a: '`;
    const reply = JSON.parse(await call('pinepaper_font', { action: 'create_glyph', character: 'A', pathId })) as {
      content: Array<{ text: string }>;
    };
    const text = reply.content.map((c) => c.text).join('\n');
    const code = text.slice(text.indexOf('(async function'));
    // Every appearance of the marker is inside a JSON string literal, so the generated program parses and assigns nothing.
    const g = globalThis as Record<string, unknown>;
    delete g[MARK];
    const fn = new Function('app', `return ${code.slice(0, code.lastIndexOf('})();') + 5)}`);
    const out = await fn({ getItemById: () => null }) as { success: boolean; error: string };
    expect(g[MARK]).toBeUndefined();
    expect(out.success).toBe(false);
    expect(out.error).toContain(pathId);
  });
});

/**
 * Every tool, every top-level number and string argument, one at a time: a code-shaped value must be refused or end up
 * inside a string literal of the generated code. It reaches top-level arguments only; nested ones are not probed.
 */
describe('no top-level argument of any tool is written into page code as code', () => {
  type Prop = { type?: string; enum?: unknown[] };
  const REACHED_FLOOR = 2500;
  const NUM = `0); globalThis.${MARK} = 1; ((0`;
  // One payload per quote kind: with both in one string, a raw landing inside '…' could be hidden by the later ".
  const STRS = [`x'); globalThis.${MARK} = 1; (('`, `x"); globalThis.${MARK} = 1; (("`, `x\`); globalThis.${MARK} = 1; ((\``];
  const sample = (p?: Prop): unknown =>
    p?.enum ? p.enum[0] : p?.type === 'number' || p?.type === 'integer' ? 1 : p?.type === 'boolean' ? true : p?.type === 'array' ? [] : p?.type === 'object' ? {} : 'a';
  const outsideStrings = (code: string) => code.replace(/\\[\s\S]/g, '__').replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g, 'S');

  it('holds across the catalogue', async () => {
    const hits: string[] = [];
    let probes = 0;
    let reachedCode = 0;
    for (const tool of PINEPAPER_TOOLS) {
      const schema = tool.inputSchema as { properties?: Record<string, Prop>; required?: string[] };
      const props = schema.properties ?? {};
      const actions = (props.action?.enum as string[] | undefined) ?? [undefined];
      for (const action of actions) {
        for (const [key, prop] of Object.entries(props)) {
          if (key === 'action' || prop.enum || !['number', 'integer', 'string'].includes(prop.type ?? '')) continue;
          const args: Record<string, unknown> = {};
          for (const r of schema.required ?? []) args[r] = sample(props[r]);
          // An optional choice often gates the branch that reads a number (camera zoom reads level only with a direction).
          for (const [k, q] of Object.entries(props)) if (q.enum && args[k] === undefined) args[k] = q.enum[0];
          if (action) args.action = action;
          for (const payload of prop.type === 'string' ? STRS : [NUM]) {
            args[key] = payload;
            probes++;
            let text = '';
            try {
              const r = await handleToolCall(tool.name, args, { executionMode: 'code' } as never);
              if (r.isError) continue;
              text = r.content.map((c) => ('text' in c ? c.text : '')).join('\n');
            } catch {
              continue;
            }
            const code = /```javascript\n([\s\S]*?)```/.exec(text)?.[1] ?? '';
            if (code) reachedCode++;
            if (outsideStrings(code).includes(MARK)) hits.push(`${tool.name}${action ? ':' + action : ''}.${key}`);
          }
        }
      }
    }
    expect(probes).toBeGreaterThan(3000);
    // A probe that is refused proves nothing; this many have to get as far as generated code.
    expect(reachedCode).toBeGreaterThan(REACHED_FLOOR);
    if (process.env.SWEEP_REPORT) console.log('sweep', { probes, reachedCode });
    expect(hits).toEqual([]);
  }, 120_000);
});
