/**
 * The agent lane (PINEPAPER_TOOLKIT=lane, src/tools/lane.ts): five existing tools, shown with descriptions that carry
 * the lessons, under a 10k-token contract.
 *
 * What this pins is what the lane PROMISES, not what is easy to assert:
 * - every call the lane shows (its schemas and every example it prints) is one the full server accepts, because the
 *   lane is the same handlers and an example that the handler refuses is a lesson that teaches a failure;
 * - it names no tool it does not list;
 * - the contract an agent must load stays under budget.
 * Whether a fresh model builds T1 from it is behaviour, proved by scripts/acceptance/agent-lane-t1.ts, not here.
 */
import { describe, it, expect } from 'bun:test';
import { PINEPAPER_TOOLS, getToolsForVerbosity } from '../../tools/definitions.js';
import { getToolsForToolkit } from '../../tools/toolkits.js';
import { LANE_TOOL_NAMES, LANE_TOOLS, LANE_INSTRUCTIONS, laneContractText, DIRECT_TOOL_NAMES, DIRECT_INSTRUCTIONS } from '../../tools/lane.js';
import { expandBatchMacros } from '../../tools/batch-macros.js';
import {
  AgentBatchExecuteInputSchema, AgentBatchOperationSchema, KeyframeAnimateInputSchema, PatternInputSchema,
  AgentExportInputSchema, LintSceneInputSchema, SetToolkitInputSchema, EventInputSchema,
} from '../../types/schemas.js';
import { validateBatchVocabulary, detectBatchPropertyTypos } from '../../ontology/hints.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../index.js';
import { securityBoundaryNotice } from '../../utils/capabilities.js';
import { listSkillsMetadata, getSkillBundle } from '../../skills/catalog.js';
import { ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';

async function connect(toolkit: string): Promise<Client> {
  const server = await createServer({ browserMode: false, executionMode: 'code', toolkit } as never);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'lane-test', version: '0' });
  await client.connect(b);
  return client;
}

type JsonSchema = { type?: unknown; properties?: Record<string, JsonSchema>; items?: JsonSchema; enum?: unknown[]; oneOf?: JsonSchema[] };

const lane = getToolsForToolkit(PINEPAPER_TOOLS as never, 'lane' as never) as unknown as Array<{ name: string; description: string; inputSchema: JsonSchema }>;
const full = new Map(PINEPAPER_TOOLS.map((t) => [t.name, t]));

/** Every property path (and enum value) in `sub` exists in `sup`. */
function subsetProblems(sub: JsonSchema, sup: JsonSchema, path: string): string[] {
  const out: string[] = [];
  if (sub.enum) {
    const allowed = new Set(sup.enum ?? []);
    if (sup.enum) for (const v of sub.enum) if (!allowed.has(v)) out.push(`${path}: enum value ${String(v)} is not in the full schema`);
  }
  if (sup.oneOf && !sub.oneOf) {
    // A lane field that picks one branch of a full-schema union: it must fit some branch.
    const fits = sup.oneOf.some((branch) => subsetProblems(sub, branch, path).length === 0);
    return fits ? out : [...out, `${path} fits no branch of the full schema's oneOf`];
  }
  if (sub.properties) {
    for (const [k, v] of Object.entries(sub.properties)) {
      const s = sup.properties?.[k];
      if (!s) { out.push(`${path}.${k} is not in the full schema`); continue; }
      out.push(...subsetProblems(v, s, `${path}.${k}`));
    }
  }
  if (sub.items && sup.items) out.push(...subsetProblems(sub.items, sup.items, `${path}[]`));
  return out;
}

/** The one-line JSON examples a description prints: lines that are a whole JSON object. */
function exampleLines(text: string): Array<Record<string, unknown>> {
  return text.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('{') && l.endsWith('}')).map((l) => JSON.parse(l));
}
function inlineExample(text: string): Record<string, unknown> {
  const m = /EXAMPLE: (\{.*\})\s*$/m.exec(text);
  if (!m) throw new Error('no EXAMPLE line');
  return JSON.parse(m[1]);
}

describe('the agent lane', () => {
  it('lists exactly the lane tools, in lane order', () => {
    expect(lane.map((t) => t.name)).toEqual([...LANE_TOOL_NAMES]);
    expect(lane.length).toBe(9);
  });

  // The lane can start over and has events, and keeps its five core tools.
  it('keeps the five core tools, and adds clearing and events', () => {
    const names = lane.map((t) => t.name);
    for (const had of ['pinepaper_agent_batch_execute', 'pinepaper_keyframe_animate', 'pinepaper_pattern', 'pinepaper_agent_export', 'pinepaper_lint_scene']) {
      expect(names).toContain(had);
    }
    expect(names).toContain('pinepaper_clear_canvas');
    expect(names).toContain('pinepaper_event');
    expect(LANE_INSTRUCTIONS).toMatch(/pinepaper_clear_canvas/);
    expect(LANE_INSTRUCTIONS).toMatch(/pinepaper_event/);
  });

  it('teaches a timed event and a click, and every example is accepted', () => {
    const ev = LANE_TOOLS.pinepaper_event.description;
    for (const line of exampleLines(ev)) expect(EventInputSchema.safeParse(line).success, JSON.stringify(line)).toBe(true);
    expect(ev).toContain('"at":');
    // The reactions ride in the batch as relation ops; their examples are batch ops the preflight accepts.
    const batch = LANE_TOOLS.pinepaper_agent_batch_execute.description;
    expect(batch).toMatch(/"relationType":"on_event_set_visibility"/);
    expect(batch).toMatch(/"relationType":"on_click_fire"/);
    // show/hide is params.visible: the engine reads visible, not value.
    expect(batch).toContain('"visible":true');
  });

  // The lane carries register_custom_relation's lane schema (not its full one), name patterns, the lint read-back,
  // the time_expression grammar generated from the engine, and the compact forms (keys, create_many), which pay for
  // themselves in one dense call. It stays well inside the 10k token contract.
  it('the lane tools/list stays small: ≤ 21,500 bytes', async () => {
    const client = await connect('lane');
    const listed = await client.listTools();
    expect(Buffer.byteLength(JSON.stringify(listed), 'utf8')).toBeLessThanOrEqual(21_500);
    await client.close();
  });

  it('is the same tools whatever the verbosity', () => {
    for (const v of ['verbose', 'compact', 'minimal'] as const) {
      const got = getToolsForToolkit(getToolsForVerbosity(v) as never, 'lane' as never) as unknown as typeof lane;
      expect(got.map((t) => [t.name, t.description])).toEqual(lane.map((t) => [t.name, t.description]));
    }
  });

  it('shows each tool its lane description and a schema that is a subset of the full one', () => {
    for (const t of lane) {
      expect(t.description).toBe(LANE_TOOLS[t.name as keyof typeof LANE_TOOLS].description);
      expect(subsetProblems(t.inputSchema, full.get(t.name)!.inputSchema as JsonSchema, t.name)).toEqual([]);
    }
  });

  it('names no tool it does not list — descriptions or instructions', () => {
    const listed = new Set(LANE_TOOL_NAMES as readonly string[]);
    const texts = [LANE_INSTRUCTIONS, ...lane.map((t) => JSON.stringify(t))];
    const dangling = PINEPAPER_TOOLS.map((t) => t.name).filter((n) => !listed.has(n) && texts.some((x) => x.includes(n)));
    expect(dangling).toEqual([]);
  });

  it('the contract an agent loads is ≤ 10k tokens (bytes / 4)', () => {
    const bytes = Buffer.byteLength(laneContractText(PINEPAPER_TOOLS as never), 'utf8');
    expect(bytes / 4).toBeLessThanOrEqual(10_000);
  });

  it('every batch op the description prints passes the batch schema and the vocabulary preflight', () => {
    const ops = exampleLines(LANE_TOOLS.pinepaper_agent_batch_execute.description);
    expect(ops.length).toBeGreaterThanOrEqual(8);
    for (const op of ops) expect(AgentBatchOperationSchema.safeParse(op).success, JSON.stringify(op)).toBe(true);
    const input = AgentBatchExecuteInputSchema.parse({ operations: ops });
    expect(validateBatchVocabulary(input.operations as never)).toEqual([]);
    expect(detectBatchPropertyTypos(input.operations as never)).toEqual([]);
  });

  it('every other tool\'s example is accepted by that tool', () => {
    expect(LANE_TOOLS.pinepaper_clear_canvas.inputSchema).toEqual({ type: 'object', properties: {} });
    expect(KeyframeAnimateInputSchema.safeParse(inlineExample(LANE_TOOLS.pinepaper_keyframe_animate.description)).success).toBe(true);
    expect(PatternInputSchema.safeParse(inlineExample(LANE_TOOLS.pinepaper_pattern.description)).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'mp4', duration: 8, fps: 30 }).success).toBe(true);
    expect(AgentExportInputSchema.safeParse({ format: 'png', time: 4 }).success).toBe(true);
    expect(LintSceneInputSchema.safeParse({ cap: 5 }).success).toBe(true);
  });

  it('the lessons live in the tool they belong to', () => {
    const batch = LANE_TOOLS.pinepaper_agent_batch_execute.description;
    // Keyframe shape: values inside properties, and the wrong shape named.
    expect(batch).toContain('{"time":1,"properties":{"opacity":1}}, not {"time":1,"opacity":1}');
    expect(LANE_TOOLS.pinepaper_keyframe_animate.description).toContain('{"time":1,"properties":{"opacity":1}}');
    // Content in properties; position at the top level, and it is the centre.
    expect(batch).toContain('"properties":{"content":"SIGNAL / NOISE"');
    expect(batch).toMatch(/position \{x,y\} goes at the op's top level/);
    expect(batch).toMatch(/position is the item's CENTRE/);
    expect(batch).toContain('"anchor":"top-left"');
    // Export: the 5 s default duration.
    expect(LANE_TOOLS.pinepaper_agent_export.description).toMatch(/duration defaults to 5 s/);
  });

  it('set_toolkit can switch to it', () => {
    expect(SetToolkitInputSchema.parse({ toolkit: 'lane' }).toolkit).toBe('lane');
  });

  it('a lane server lists the lane tools with their lane descriptions, and its instructions are the lane\'s', async () => {
    const client = await connect('lane');
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([...LANE_TOOL_NAMES]);
    expect(tools.map((t) => t.description)).toEqual(LANE_TOOL_NAMES.map((n) => LANE_TOOLS[n].description));
    // The security boundary leads every instruction set; the rest is the lane's own text.
    expect(client.getInstructions()).toBe(securityBoundaryNotice() + '\n\n' + LANE_INSTRUCTIONS);
    expect(client.getInstructions()).toContain('PINEPAPER_ALLOW_CODE=1');
    // The handler behind the lane is the full one: the description's own batch runs (code mode here).
    const ops = exampleLines(LANE_TOOLS.pinepaper_agent_batch_execute.description).filter((o) => o.type !== 'modify');
    const r = await client.callTool({ name: 'pinepaper_agent_batch_execute', arguments: { operations: ops } });
    expect(r.isError, JSON.stringify(r.content).slice(0, 400)).toBeFalsy();
    // The lane's own event examples and a bare clear reach their handlers and are accepted.
    for (const args of exampleLines(LANE_TOOLS.pinepaper_event.description)) {
      const e = await client.callTool({ name: 'pinepaper_event', arguments: args });
      expect(e.isError, JSON.stringify(e.content).slice(0, 400)).toBeFalsy();
    }
    const c = await client.callTool({ name: 'pinepaper_clear_canvas', arguments: {} });
    expect(c.isError, JSON.stringify(c.content).slice(0, 400)).toBeFalsy();
    await client.close();
  });

  it('the default surface says the lane exists, in the instructions and in tool_guide', async () => {
    const client = await connect('agent');
    expect(client.getInstructions()).toContain('PINEPAPER_TOOLKIT=lane');
    const guide = await client.callTool({ name: 'pinepaper_tool_guide', arguments: {} });
    expect(JSON.stringify(guide.content)).toContain('PINEPAPER_TOOLKIT=lane');
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'pinepaper_tool_guide')!.description).toContain('PINEPAPER_TOOLKIT=lane');
    await client.close();
  });

  it('supports dynamic load on lane without dragging minimal/core closure bloat', () => {
    const compact = getToolsForVerbosity('compact') as never;
    const loaded = getToolsForToolkit(compact, 'lane', ['pinepaper_styled_scene', 'pinepaper_capture_frames']) as Array<{ name: string; description: string }>;
    const names = loaded.map((t) => t.name);
    expect(names.slice(0, LANE_TOOL_NAMES.length)).toEqual([...LANE_TOOL_NAMES]);
    expect(names).toContain('pinepaper_styled_scene');
    expect(names).toContain('pinepaper_capture_frames');
    expect(loaded.length).toBe(LANE_TOOL_NAMES.length + 2);
    // Base lane descriptions remain intact.
    expect(loaded[0]!.description).toBe(LANE_TOOLS.pinepaper_agent_batch_execute.description);
  });

  it('omits unused slash prompts under lane while keeping full PROMPTS under agent', async () => {
    const laneClient = await connect('lane');
    const lanePrompts = await laneClient.listPrompts();
    expect(lanePrompts.prompts).toEqual([]);
    await laneClient.close();

    const agentClient = await connect('agent');
    const agentPrompts = await agentClient.listPrompts();
    expect(agentPrompts.prompts.length).toBe(10);
    await agentClient.close();
  });

  it('serves a slim 3-tool direct profile with subset schemas, empty prompts, 0 dangling refs, and valid macro examples', async () => {
    const direct = getToolsForToolkit(PINEPAPER_TOOLS as never, 'direct' as never) as unknown as Array<{ name: string; description: string; inputSchema: JsonSchema }>;
    expect(direct.map((t) => t.name)).toEqual([...DIRECT_TOOL_NAMES]);
    expect(direct).toHaveLength(3);

    // Schema subset check against full server
    for (const tool of direct) {
      const f = full.get(tool.name)!;
      expect(f).toBeDefined();
      expect(subsetProblems(tool.inputSchema, f.inputSchema as unknown as JsonSchema, tool.name)).toEqual([]);
    }

    // The direct toolkit stays within 6,200 characters of instructions + tools/list (< 1,550 tokens vs ~8,210 on minimal).
    const contract = DIRECT_INSTRUCTIONS + JSON.stringify(direct);
    expect(contract.length).toBeLessThanOrEqual(6200);

    // Zero dangling tool references outside DIRECT_TOOL_NAMES
    const allowed = new Set<string>(DIRECT_TOOL_NAMES);
    const mentioned = new Set([...contract.matchAll(/\bpinepaper_[a-z_]+\b/g)].map((m) => m[0]));
    for (const m of mentioned) expect(allowed.has(m)).toBe(true);

    // Example ops in direct batch description validate & expand cleanly
    const batchDesc = direct.find((t) => t.name === 'pinepaper_agent_batch_execute')!.description;
    const ops = exampleLines(batchDesc);
    expect(ops.length).toBeGreaterThanOrEqual(8);
    for (const op of ops) {
      expect(() => AgentBatchOperationSchema.parse(op)).not.toThrow();
    }
    expect(() => AgentBatchExecuteInputSchema.parse({ operations: ops })).not.toThrow();
    expect(() => expandBatchMacros(ops)).not.toThrow();
    expect(validateBatchVocabulary(ops)).toEqual([]);
    expect(detectBatchPropertyTypos(ops)).toEqual([]);

    // MCP initialize + prompts/list under direct (uses compact security boundary)
    const directClient = await connect('direct');
    const instr = directClient.getInstructions() ?? '';
    expect(instr).toContain('SECURITY BOUNDARY (host-set):');
    expect(instr).toContain('PinePaper direct:');
    expect(instr.length).toBeLessThanOrEqual(900);
    const directPrompts = await directClient.listPrompts();
    expect(directPrompts.prompts).toEqual([]);
    const { tools: beforeLoad } = await directClient.listTools();
    expect(beforeLoad.map((t) => t.name)).toEqual([...DIRECT_TOOL_NAMES]);
    await directClient.callTool({ name: 'pinepaper_set_toolkit', arguments: { load: ['pinepaper_agent_export'] } });
    const { tools: afterLoad } = await directClient.listTools();
    expect(afterLoad.map((t) => t.name)).toContain('pinepaper_agent_export');
    await directClient.close();
  });
});

// A client offers its model only the tools a tools/list names. Every skill tells an agent to load its tools with
// pinepaper_set_toolkit, so a lane session must list that tool, and what it loads must then be on the list.
describe('loading tools from the lane', () => {
  /** The load list each skill gives, as the agent reads it in SKILL.md. */
  const skillLoads = listSkillsMetadata().flatMap((d) => {
    const m = /`load: (\[[^\]]*\])`/.exec(getSkillBundle(d.name)!.content);
    return m ? [{ skill: d.name, load: JSON.parse(m[1]) as string[] }] : [];
  });

  it('a lane session lists pinepaper_set_toolkit, with load in its schema', async () => {
    const client = await connect('lane');
    const { tools } = await client.listTools();
    const st = tools.find((t) => t.name === 'pinepaper_set_toolkit');
    expect(st).toBeDefined();
    expect(Object.keys((st!.inputSchema as JsonSchema).properties ?? {})).toEqual(['load']);
    const example = inlineExample(st!.description!);
    expect(SetToolkitInputSchema.safeParse(example).success).toBe(true);
    await client.close();
  });

  it('every skill gives a load list, and each one, sent from a lane session, puts its tools on the lane\'s list', async () => {
    expect(skillLoads.length).toBe(listSkillsMetadata().length);
    for (const { skill, load } of skillLoads) {
      const client = await connect('lane');
      let listChanged = 0;
      client.setNotificationHandler(ToolListChangedNotificationSchema, async () => { listChanged++; });
      const before = (await client.listTools()).tools.map((t) => t.name);
      // Only a listed tool can be called by a model that reads the list.
      expect(before, skill).toContain('pinepaper_set_toolkit');
      const r = await client.callTool({ name: 'pinepaper_set_toolkit', arguments: { load } });
      expect(r.isError, `${skill}: ${JSON.stringify(r.content).slice(0, 300)}`).toBeFalsy();
      const after = (await client.listTools()).tools.map((t) => t.name);
      // The lane stays first and whole; every named tool (or each tool of a named group) is now listed.
      expect(after.slice(0, LANE_TOOL_NAMES.length), skill).toEqual([...LANE_TOOL_NAMES]);
      const expected = getToolsForToolkit(PINEPAPER_TOOLS as never, 'lane' as never, load).map((t) => t.name);
      expect(after, skill).toEqual(expected);
      for (const n of load.filter((x) => x.startsWith('pinepaper_') && !before.includes(x))) expect(after, `${skill}: ${n}`).toContain(n);
      expect(after.length, skill).toBeGreaterThan(before.length);
      await new Promise((r) => setTimeout(r, 0));
      expect(listChanged, skill).toBeGreaterThanOrEqual(1);
      await client.close();
    }
  }, 60000);

  it('a skill\'s call as written (toolkit "lane" with its load list) keeps the lane and loads the tools', async () => {
    const client = await connect('lane');
    const r = await client.callTool({ name: 'pinepaper_set_toolkit', arguments: { toolkit: 'lane', load: ['map', 'pinepaper_capture_frames'] } });
    expect(r.isError).toBeFalsy();
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names.slice(0, LANE_TOOL_NAMES.length)).toEqual([...LANE_TOOL_NAMES]);
    expect(names).toContain('pinepaper_capture_frames');
    expect(names.some((n) => n.includes('map'))).toBe(true);
    await client.close();
  });

  it('the starter and edit profiles still do not list it', () => {
    for (const p of ['starter', 'edit'] as const) {
      const names = getToolsForToolkit(PINEPAPER_TOOLS as never, p as never).map((t) => (t as { name: string }).name);
      expect(names).not.toContain('pinepaper_set_toolkit');
    }
  });
});
