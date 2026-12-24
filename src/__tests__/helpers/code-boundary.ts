/**
 * Does text an argument carries ever become CODE in what the server runs in the studio page?
 *
 * Every tool is called through the real handler with a marker string in one argument at a time, and with a stand-in
 * browser that keeps the code it is given. The code is parsed: a marker inside a string literal is data; a marker that
 * is an identifier (or that broke the parse) got out of its quotes.
 */
import { parse } from 'acorn';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { CREATE_KNOWN_KEYS, CREATE_APPLIED_KEYS } from '../../tools/create-known-keys.js';
import { handleToolCall } from '../../tools/handlers.js';

export const MARK = 'ZZMARK';
/** Bare, and closing each kind of quote a careless splice could sit in; an array too, because `${[x]}` is x. */
export const PAYLOADS: ReadonlyArray<unknown> = [
  `${MARK}()`, `'+${MARK}()+'`, `"+${MARK}()+"`, `\${${MARK}()}`, `\`+${MARK}()+\``, `*/${MARK}()/*`, `\n${MARK}()\n`, [`${MARK}()`], { x: `${MARK}()`, y: `${MARK}()`, value: `${MARK}()` },
];

type Json = Record<string, any>;

/** 'data' when every marker is inside a string, 'code' when one is not, 'unparsed' when the code does not parse. */
export function markerIn(code: string): 'data' | 'code' | 'unparsed' {
  if (!code.includes(MARK)) return 'data';
  let ast: any = null;
  for (const wrap of [(c: string) => `(async function(){${c}\n})`, (c: string) => c]) {
    try { ast = parse(wrap(code), { ecmaVersion: 'latest', allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true }); break; } catch { /* the other form */ }
  }
  if (!ast) return 'unparsed';
  let found = false;
  const walk = (n: any): void => {
    if (found || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'Identifier' && n.name === MARK) { found = true; return; }
    for (const k of Object.keys(n)) if (k !== 'loc') walk(n[k]);
  };
  walk(ast);
  return found ? 'code' : 'data';
}

const branchesOf = (s: Json): Json[] => { const u = s?.oneOf ?? s?.anyOf ?? s?.allOf; return Array.isArray(u) ? u.flatMap(branchesOf) : [s ?? {}]; };

/** A value the schema takes. */
export function sample(s: Json, key = '', depth = 0): unknown {
  const b = branchesOf(s)[0];
  if (b.const !== undefined) return b.const;
  if (Array.isArray(b.enum)) return b.enum[0];
  if (/itemId|targetId|sourceId|fromId|toId/i.test(key)) return 'item_1';
  const t = Array.isArray(b.type) ? b.type[0] : b.type;
  if (t === 'number' || t === 'integer') return Math.max(1, b.minimum ?? 1);
  if (t === 'boolean') return true;
  if (t === 'array') return Array.from({ length: Math.max(2, b.minItems ?? 1) }, (_, i) => { const v = sample(b.items ?? {}, key, depth + 1); return v && typeof v === 'object' && 'time' in (v as Json) ? { ...(v as Json), time: i } : v; });
  if (t === 'object' || b.properties) {
    const o: Json = {};
    for (const r of b.required ?? []) o[r] = sample(b.properties?.[r] ?? {}, r, depth + 1);
    return o;
  }
  if (/color|fill|stroke/i.test(key)) return '#ff0000';
  return 'a';
}

export const PROPERTY_KEYS: readonly string[] = [...new Set([...CREATE_KNOWN_KEYS, ...CREATE_APPLIED_KEYS, 'x', 'y', 'position', 'scale', 'scaleX', 'scaleY', 'rotation', 'opacity', 'visible', 'width', 'height', 'radius', 'color', 'fillColor', 'strokeColor', 'strokeWidth', 'fontSize', 'fontFamily', 'fontWeight', 'content', 'blendMode', 'shadowColor', 'shadowBlur', 'shadowOffset', 'skewX', 'skewY', 'matrix', 'pathData', 'zIndex', 'name', 'letterSpacing', 'lineHeight', 'textAlign', 'cornerRadius', 'dashArray', 'keyframes', 'animationType', 'animationSpeed'])];

/** Every place in a schema a marker can go: a path, and the smallest value that has it. */
export function* slots(s: Json, key = '', depth = 0): Generator<{ path: string; put: (v: unknown) => unknown }> {
  yield { path: '', put: (v) => v };
  if (depth > 5) return;
  for (const b of branchesOf(s)) {
    if (b.type === 'array' || b.items) {
      const base = sample(b, key, depth) as unknown[];
      for (const x of slots(b.items ?? {}, key, depth + 1)) if (x.path || !b.items?.properties) yield { path: `[0]${x.path}`, put: (v) => [x.put(v), ...(Array.isArray(base) ? base.slice(1) : [])] };
      continue;
    }
    if (!b.properties && b.type !== 'object') continue;
    const base = sample(b, key, depth) as Json;
    for (const [k, sub] of Object.entries(b.properties ?? {})) {
      for (const x of slots(sub as Json, k, depth + 1)) yield { path: `.${k}${x.path}`, put: (v) => ({ ...base, [k]: x.put(v) }) };
    }
    const open = b.additionalProperties === true || (b.additionalProperties && typeof b.additionalProperties === 'object') || !b.properties;
    if (open) for (const k of PROPERTY_KEYS) if (!b.properties?.[k]) yield { path: `.${k}`, put: (v) => ({ ...base, [k]: v }) };
  }
}

export async function codeRunFor(tool: string, args: Json): Promise<string[]> {
  const ran: string[] = [];
  const browserController = {
    connected: true, connect: async () => undefined,
    executeCode: async (code: string) => { ran.push(String(code)); return { success: true, result: { success: true, itemId: 'item_1', id: 'item_1', items: [], width: 800, height: 600 } }; },
    evaluate: async (code: unknown) => { ran.push(String(code)); return {}; },
  };
  try { await handleToolCall(tool, args, { executeInBrowser: true, browserController: browserController as never, executionMode: 'puppeteer', screenshotMode: 'on_request' as never }); } catch { /* a refusal is fine */ }
  return ran;
}

export const toolSchema = (name: string): Json => PINEPAPER_TOOLS.find((t) => t.name === name)!.inputSchema as Json;
