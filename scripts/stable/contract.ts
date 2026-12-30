/**
 * WHAT THIS SERVER PROMISES, WRITTEN DOWN AND COMPARED.
 *
 * `contractOf` starts a checkout's server over stdin/stdout and keeps what a client or a kept drawing depends on: the tools of each
 * toolkit, every argument with its type and limits, prompts, resources, refusals, the drawing helpers and fonts, settings and commands.
 * `changesBetween` says what is different and how big a version step each difference asks for:
 *
 *   breaking  a call, drawing or setting that worked may not        -> a new major version
 *   picture   a drawing somebody kept is painted or filmed          -> a new minor version, with the old and new picture shown
 *             differently, though nothing in it changed
 *   guidance  what the assistant is told, so films may come out     -> a new minor version
 *             different though every old call still works
 *   added     something new that nothing old depends on             -> a new minor version
 *
 * A patch version may have none of the four.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

export type Step = 'breaking' | 'picture' | 'guidance' | 'added';
export interface Change { step: Step; where: string; what: string }
type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
export interface Contract {
  version: string;
  toolkits: Record<string, string[]>;
  tools: Record<string, { input: Json; output: Json; hints: Json }>;
  prompts: string[]; resources: string[]; refusals: Record<string, Json>;
  drawing: Record<string, Json>; settings: string[]; commands: string[];
  guidance: Record<string, string>;
}

/** Marks the entry of a tool as a new session sees it. */
const START = ' (as a session starts)';
/** The tools by name, each once. */
export const toolNames = (c: Contract): string[] => Object.keys(c.tools).filter((n) => !n.endsWith(START));

const digest = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 12);
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** A schema without its prose: an argument CALLED description stays, a description OF an argument goes. */
export function bare(s: Json | undefined, names = false): Json {
  if (Array.isArray(s)) return s.map((x) => bare(x));
  if (!isObj(s)) return s ?? null;
  return Object.fromEntries(Object.keys(s).filter((k) => names || !(k === 'description' && typeof s[k] === 'string')).sort().map((k) => [k, bare(s[k], k === 'properties' && !names)]));
}
/** The shape of a reply: its fields and their types, not what they say. */
function shape(v: unknown): Json {
  if (Array.isArray(v)) return v.length ? [shape(v[0])] : [];
  if (isObj(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, k === 'code' && typeof v[k] !== 'object' ? v[k]! : shape(v[k])]));
  return v === null ? 'null' : typeof v;
}

/** Calls that need no browser. What a wrong call is answered with is part of the contract: a program reads it. */
const CALLS: Record<string, { name: string; arguments: Obj }> = {
  'unknown tool': { name: 'pinepaper_no_such_tool', arguments: {} },
  'draw with nothing': { name: 'pinepaper_draw', arguments: {} },
  'draw with a wrong output': { name: 'pinepaper_draw', arguments: { output: 'film.xyz', code: 'function draw(){}' } },
  'export with a wrong format': { name: 'pinepaper_agent_export', arguments: { format: 'nope' } },
  'batch with a wrong operation': { name: 'pinepaper_agent_batch_execute', arguments: { operations: [{ type: 'nope' }] } },
  'create without a type': { name: 'pinepaper_create_item', arguments: {} },
  'find a drawing helper': { name: 'pinepaper_draw', arguments: { find: 'walker' } },
  'list design styles': { name: 'pinepaper_design_styles', arguments: {} },
};

/** One session of the server: every request is answered before the next is sent. */
async function session(root: string, env: Record<string, string>, asks: Array<{ method: string; params?: Obj }>): Promise<Obj[]> {
  const child = spawn('bun', ['src/cli.ts'], {
    cwd: root, stdio: ['pipe', 'pipe', 'pipe'],
    // Nothing of this computer decides what is recorded, and no browser is started.
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', DO_NOT_TRACK: '1', LANG: 'en_US.UTF-8', PINEPAPER_CHROME_PATH: '/no/browser/here', PINEPAPER_DESIGN_RECORDS: 'off', ...env },
  });
  let text = '', noise = '';
  const got = new Map<number, Obj>(), wake = new Map<number, () => void>();
  child.stderr.on('data', (d: Buffer) => { noise = (noise + d).slice(-600); });
  child.stdout.on('data', (d: Buffer) => {
    text += d;
    for (let n; (n = text.indexOf('\n')) >= 0; text = text.slice(n + 1)) {
      try { const f = JSON.parse(text.slice(0, n)) as Obj; if (typeof f.id === 'number') { got.set(f.id, f); wake.get(f.id)?.(); } } catch { /* a line that is not a message */ }
    }
  });
  const ended = new Promise<never>((_, no) => { child.on('error', no); child.on('exit', () => no(new Error(`the server of ${root} stopped: ${noise}`))); });
  ended.catch(() => {});
  const send = (o: Obj): void => { child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`); };
  try {
    const out: Obj[] = [];
    for (const [i, a] of [{ method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'contract', version: '1' } } }, ...asks].entries()) {
      const id = i + 1, answer = new Promise<void>((yes) => wake.set(id, yes));
      send({ id, method: a.method, params: (a.params ?? {}) as Json });
      await Promise.race([answer, ended, new Promise((_, no) => setTimeout(() => no(new Error(`no answer to ${a.method} in 60 s: ${noise}`)), 60_000).unref())]);
      if (i === 0) send({ method: 'notifications/initialized' });
      out.push(got.get(id)!);
    }
    return out;
  } finally { child.removeAllListeners('exit'); child.on('error', () => {}); child.stdin.end(); child.kill(); }
}

export async function contractOf(root: string): Promise<Contract> {
  // Where a checkout stands is written into some instructions, and is no part of them.
  const words = (v: unknown): string => digest([realpathSync(root), root].reduce((s, p) => s.replaceAll(p, '<here>'), String(v ?? '')));
  const load = async (p: string): Promise<Record<string, any>> => (existsSync(join(root, p)) ? await import(join(root, p)) as Record<string, any> : {});
  const [kits, kit, parts, fonts, limits, env, cli] = await Promise.all(['src/tools/toolkits.ts', 'src/draw/kit.ts', 'src/draw/parts/index.ts', 'src/draw/fonts.ts', 'src/draw/limits.ts', 'src/utils/env.ts', 'src/cli/index.ts'].map(load)) as Array<Record<string, any>>;
  const names: string[] = kits!.TOOLKIT_PROFILES_LIST ?? ['core', 'full'];
  const list = [{ method: 'tools/list' }];
  const [first, ...others] = await Promise.all([
    session(root, {}, [...list, { method: 'prompts/list' }, { method: 'resources/list' }]),
    session(root, { PINEPAPER_TOOLKIT: 'full', PINEPAPER_SHOW_CLOUD_TOOLS: '1' }, [...list, ...Object.values(CALLS).map((params) => ({ method: 'tools/call', params: params as unknown as Obj }))]),
    ...names.map((t) => session(root, { PINEPAPER_TOOLKIT: t }, list)),
  ]);
  const [full, ...each] = others as Obj[][];
  const result = (f: Obj | undefined): Obj => (isObj(f?.result) ? f!.result as Obj : {});
  const tools = (f: Obj | undefined): Obj[] => ((result(f).tools ?? []) as Obj[]);
  // The toolkit a session starts on describes its tools in its own words, and some with arguments of their own.
  const all = [...tools(full![1]), ...tools(first![1]).map((t): Obj => ({ ...t, name: `${String(t.name)}${START}` }))];
  const c: Contract = {
    version: (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version,
    toolkits: { '(where a session starts)': tools(first![1]).map((t) => String(t.name)).sort(), ...Object.fromEntries(names.map((n, i) => [n, tools(each[i]![1]).map((t) => String(t.name)).sort()])) },
    tools: Object.fromEntries(all.map((t) => [String(t.name), { input: bare(t.inputSchema), output: bare(t.outputSchema), hints: bare(t.annotations) }] as const).sort(([a], [b]) => (a < b ? -1 : 1))),
    prompts: ((result(first![2]).prompts ?? []) as Obj[]).map((p) => String(p.name)).sort(),
    resources: ((result(first![3]).resources ?? []) as Obj[]).map((p) => String(p.uri)).sort(),
    refusals: Object.fromEntries(Object.keys(CALLS).map((k, i): [string, Json] => {
      const f = full![i + 2]!, r = result(f), said = ((r.content ?? []) as Obj[])[0]?.text;
      let body: unknown = null;
      try { body = typeof said === 'string' ? JSON.parse(said) : null; } catch { /* plain words */ }
      return [k, f.error ? { rpc: (f.error as Obj).code ?? null } : { isError: r.isError === true, body: body ? shape(body) : 'words' }];
    })),
    drawing: {
      helpers: [...(kit!.KIT_NAMES ?? []) as string[]].sort(),
      parts: Object.fromEntries(((parts!.PARTS ?? []) as Array<{ name: string; takes?: string }>).map((p) => [p.name, p.takes ?? '']).sort()),
      fonts: Object.fromEntries(Object.entries((fonts!.DRAW_FONTS ?? {}) as Record<string, number[]>).sort()), italics: Object.fromEntries(Object.entries((fonts!.DRAW_FONT_ITALICS ?? {}) as Record<string, number[]>).sort()),
      mp4Quality: (limits!.DRAWN_MP4_QUALITY ?? null) as Json,
    },
    settings: [...(env!.ENV_VARS ?? []) as string[]].sort(),
    commands: ((cli!.CLI_COMMANDS ?? []) as Array<{ name: string }>).map((x) => x.name).sort(),
    guidance: {
      ...Object.fromEntries([['(where a session starts)', first!], ...names.map((n, i) => [n, each[i]!] as const)].map(([n, s]) => [`instructions, ${String(n)}`, words(result((s as Obj[])[0]).instructions)])),
      ...Object.fromEntries(all.map((t) => [`description, ${String(t.name)}`, words(t.description)])),
      'how to draw': words(((result(full![2 + Object.keys(CALLS).indexOf('find a drawing helper')]).content ?? []) as Obj[])[0]?.text),
    },
  };
  return JSON.parse(JSON.stringify(c)) as Contract;
}

const say = (v: unknown): string => { const s = JSON.stringify(v); return s === undefined ? 'nothing' : s.length > 90 ? `${s.slice(0, 87)}...` : s; };
const typesOf = (s: Obj): string[] | null => (s.type === undefined ? null : ([] as Json[]).concat(s.type as Json).map(String));
const valuesOf = (s: Obj): Json[] | null => (Array.isArray(s.enum) ? s.enum : s.const !== undefined ? [s.const] : null);
/** A limit, and which way is looser. */
const LIMITS: Record<string, 1 | -1> = { maximum: 1, exclusiveMaximum: 1, maxLength: 1, maxItems: 1, maxProperties: 1, minimum: -1, exclusiveMinimum: -1, minLength: -1, minItems: -1, minProperties: -1 };

/** What an argument may be, before and after. A narrower argument breaks a caller; a wider one breaks nobody. */
export function inputChanges(a: Json | undefined, b: Json | undefined, where: string, out: Change[] = []): Change[] {
  const add = (step: Step, what: string): void => { out.push({ step, where, what }); };
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (!isObj(a) || !isObj(b)) { add('breaking', `was ${say(a)}, is ${say(b)}`); return out; }
  const ta = typesOf(a), tb = typesOf(b);
  const lost = ta && tb ? ta.filter((t) => !tb.includes(t) && !(t === 'integer' && tb.includes('number'))) : tb && !ta ? ['any type'] : [];
  const won = ta && tb ? tb.filter((t) => !ta.includes(t)) : ta && !tb ? ['more types'] : [];
  if (lost.length) add('breaking', `no longer takes ${lost.join(', ')}`); else if (won.length) add('added', `also takes ${won.join(', ')}`);
  const va = valuesOf(a), vb = valuesOf(b), has = (l: Json[], v: Json): boolean => l.some((x) => JSON.stringify(x) === JSON.stringify(v));
  if (vb && !va) add('breaking', `takes only ${say(vb)}, was not limited`);
  else if (va && !vb) add('added', 'is no longer limited to a list');
  else if (va && vb) {
    const gone = va.filter((v) => !has(vb, v)), fresh = vb.filter((v) => !has(va, v));
    if (gone.length) add('breaking', `no longer takes ${say(gone)}`);
    if (fresh.length) add('added', `also takes ${say(fresh)}`);
  }
  for (const [k, looser] of Object.entries(LIMITS)) {
    const x = a[k] as number | undefined, y = b[k] as number | undefined;
    if (x === y) continue;
    add(y === undefined || (x !== undefined && (y - x) * looser > 0) ? 'added' : 'breaking', `${k} was ${x ?? 'not set'}, is ${y ?? 'not set'}`);
  }
  if (a.pattern !== b.pattern) add(b.pattern === undefined ? 'added' : 'breaking', `must match ${say(b.pattern)}, was ${say(a.pattern)}`);
  if (JSON.stringify(a.default) !== JSON.stringify(b.default)) add('breaking', `left out, it is ${say(b.default)}, was ${say(a.default)}`);
  const pa = isObj(a.properties) ? a.properties : {}, pb = isObj(b.properties) ? b.properties : {};
  const ra = (a.required ?? []) as string[], rb = (b.required ?? []) as string[];
  for (const k of Object.keys(pa)) if (!(k in pb)) out.push({ step: 'breaking', where: `${where}.${k}`, what: 'is gone' });
  for (const k of Object.keys(pb)) if (!(k in pa)) out.push({ step: rb.includes(k) ? 'breaking' : 'added', where: `${where}.${k}`, what: rb.includes(k) ? 'is new and must be given' : 'is new' });
  for (const k of rb) if (k in pa && !ra.includes(k)) out.push({ step: 'breaking', where: `${where}.${k}`, what: 'must be given now' });
  for (const k of ra) if (k in pb && !rb.includes(k)) out.push({ step: 'added', where: `${where}.${k}`, what: 'may be left out now' });
  for (const k of Object.keys(pa)) if (k in pb) inputChanges(pa[k], pb[k], `${where}.${k}`, out);
  if (a.items !== undefined || b.items !== undefined) inputChanges(a.items ?? {}, b.items ?? {}, `${where}[]`, out);
  if (JSON.stringify(a.additionalProperties) !== JSON.stringify(b.additionalProperties)) {
    if (isObj(a.additionalProperties) && isObj(b.additionalProperties)) inputChanges(a.additionalProperties, b.additionalProperties, `${where}.*`, out);
    else add(b.additionalProperties === false ? 'breaking' : 'added', `other keys: was ${say(a.additionalProperties)}, is ${say(b.additionalProperties)}`);
  }
  // One of several shapes: the ones that stayed are not named, and one that went is a shape a caller may still send.
  for (const k of ['anyOf', 'oneOf', 'allOf']) {
    const x = ((a[k] ?? []) as Json[]).map((s) => JSON.stringify(s)), y = ((b[k] ?? []) as Json[]).map((s) => JSON.stringify(s));
    const gone = x.filter((s) => !y.includes(s)), fresh = y.filter((s) => !x.includes(s));
    if (gone.length === fresh.length) gone.forEach((s, i) => inputChanges(JSON.parse(s) as Json, JSON.parse(fresh[i]!) as Json, `${where} (${k} ${x.indexOf(s) + 1})`, out));
    else if (gone.length) add('breaking', `one of its shapes is gone: ${gone[0]!.slice(0, 80)}`);
    else if (fresh.length) add(x.length ? 'added' : 'breaking', x.length ? 'takes one more shape' : 'takes only some shapes now');
  }
  return out;
}

/** What a reply holds. A field a program reads may not go; a new one hurts nobody. */
function replyChanges(a: Json | undefined, b: Json | undefined, where: string, out: Change[]): void {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(a)) if (k in b) replyChanges(a[k], b[k], `${where}.${k}`, out); else out.push({ step: 'breaking', where: `${where}.${k}`, what: 'is no longer in the reply' });
    for (const k of Object.keys(b)) if (!(k in a)) out.push({ step: 'added', where: `${where}.${k}`, what: 'is new in the reply' });
  } else out.push({ step: 'breaking', where, what: `was ${say(a)}, is ${say(b)}` });
}

const listChanges = (a: readonly string[], b: readonly string[], where: string, out: Change[]): void => {
  for (const n of a) if (!b.includes(n)) out.push({ step: 'breaking', where, what: `${n} is gone` });
  for (const n of b) if (!a.includes(n)) out.push({ step: 'added', where, what: `${n} is new` });
};

export function changesBetween(a: Contract, b: Contract): Change[] {
  const out: Change[] = [];
  listChanges(toolNames(a), toolNames(b), 'tools', out);
  for (const [n, t] of Object.entries(a.tools)) {
    const u = b.tools[n];
    if (!u) continue;
    inputChanges(t.input, u.input, n, out);
    if (t.output === null && u.output !== null) out.push({ step: 'added', where: n, what: 'says what its reply holds' });
    else replyChanges(t.output, u.output, `${n} reply`, out);
    if (JSON.stringify(t.hints) !== JSON.stringify(u.hints)) out.push({ step: 'guidance', where: n, what: `hints were ${say(t.hints)}, are ${say(u.hints)}` });
  }
  listChanges(Object.keys(a.toolkits), Object.keys(b.toolkits), 'toolkits', out);
  for (const [n, l] of Object.entries(a.toolkits)) if (b.toolkits[n]) listChanges(l, b.toolkits[n]!, `toolkit ${n}`, out);
  listChanges(a.prompts, b.prompts, 'prompts', out);
  listChanges(a.resources, b.resources, 'resources', out);
  replyChanges(a.refusals, b.refusals, 'answers', out);
  listChanges(a.settings, b.settings, 'settings', out);
  listChanges(a.commands, b.commands, 'commands', out);
  for (const k of new Set([...Object.keys(a.drawing), ...Object.keys(b.drawing)])) {
    const x = a.drawing[k], y = b.drawing[k], at = `drawing ${k}`;
    if (Array.isArray(x) && Array.isArray(y)) listChanges(x as string[], y as string[], at, out);
    else if (isObj(x) && isObj(y)) {
      listChanges(Object.keys(x), Object.keys(y), at, out);
      for (const n of Object.keys(x)) if (n in y && JSON.stringify(x[n]) !== JSON.stringify(y[n])) {
        const more = Array.isArray(x[n]) && Array.isArray(y[n]) && (x[n] as Json[]).every((v) => (y[n] as Json[]).includes(v));
        out.push({ step: more ? 'added' : 'breaking', where: at, what: `${n} was ${say(x[n])}, is ${say(y[n])}` });
      }
    } else if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ step: 'picture', where: at, what: `was ${say(x)}, is ${say(y)}, so every drawn film is another file` });
  }
  for (const [k, d] of Object.entries(a.guidance)) if (k in b.guidance && b.guidance[k] !== d) out.push({ step: 'guidance', where: k, what: 'has other words' });
  return out;
}

/** The version step a list of changes asks for, and whether `to` is that far from `from`. */
export function stepNeeded(changes: readonly Change[]): 'major' | 'minor' | 'patch' {
  return changes.some((c) => c.step === 'breaking') ? 'major' : changes.length ? 'minor' : 'patch';
}
export function stepTaken(from: string, to: string): 'major' | 'minor' | 'patch' | 'none' {
  const [a, b] = [from, to].map((v) => v.split('-')[0]!.split('.').map(Number)) as [number[], number[]];
  return b[0]! !== a[0]! ? (b[0]! > a[0]! ? 'major' : 'none') : b[1]! !== a[1]! ? (b[1]! > a[1]! ? 'minor' : 'none') : b[2]! > a[2]! ? 'patch' : 'none';
}
/** Two copies of one version may not differ at all; a later version must be as far as its changes ask for. */
export const farEnough = (needed: 'major' | 'minor' | 'patch', taken: 'major' | 'minor' | 'patch' | 'none'): boolean => {
  const size = { none: 0, patch: 1, minor: 2, major: 3 };
  return size[taken] >= size[needed];
};
