/**
 * pinepaper_design_proof — a design proof as a graph node.
 *
 * A proof is one measured answer to "can this be built, by which route, at what cost, and did it hold on this
 * build?": a subject, the route taken, the scene and the artifact it produced, the builds it ran on, what it cost
 * and a verdict, with edges to the tools it exercised, the claims it verifies or refutes, the findings it exhibits,
 * the proof it supersedes and the pattern it is an instance of. Until now these lived as prose in a tester's
 * workspace, where nothing could query them.
 *
 * This is the door that checks a proof and keeps it WITHOUT compiling a scene: pinepaper_instantiate_ontology is a
 * scene compiler, and a node type it does not draw becomes a rectangle there. The node is JSON-LD in the pp:
 * vocabulary, the shape that tool reads, so the same document can go to a shared store unchanged.
 *
 * Where proofs are kept: the export folder, under proofs/, one .jsonld file per proof. That is a local store. A
 * shared one (the knowledge graph's shared tier) is not this server's to provide; `record` says where the file is so
 * it can be sent on.
 *
 * Nothing here touches the studio: it runs in the server, in every execution mode.
 */

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { CallToolResult } from '../../mcp/index.js';
import { errorResult, type HandlerOptions } from '../handlers.js';
import { DesignProofInputSchema, ErrorCodes } from '../../types/schemas.js';
import { getExportDir } from '../../utils/export-dir.js';
import { existsSync, mkdir, readFile, readdirSync, writeFile } from '../../utils/fs.js';
import { PINEPAPER_TOOLS } from '../definitions.js';

export const PROOF_TYPE = 'pp:DesignProof';
export const PROOF_ROUTES = ['native', 'custom-js', 'relations', 'mixed'] as const;
export const PROOF_VERDICTS = ['feasible', 'feasible-with-gaps', 'infeasible'] as const;
/** Edges from a proof. Each takes one reference or a list; a reference is an id string or { "@id": id }. */
export const PROOF_EDGES = ['exercises', 'verifies', 'refutes', 'exhibits', 'supersedes', 'instanceOf'] as const;
const COST_KEYS = ['wireBytes', 'tokens', 'toolCalls', 'wallMs'] as const;
const KNOWN_KEYS = new Set<string>(['@context', '@type', '@id', 'subject', 'technique', 'route', 'sceneSpec', 'artifact', 'engineBuild', 'cost', 'verdict', 'measuredAt', 'notes', ...PROOF_EDGES]);

export const PROOF_CONTEXT = { pp: 'https://pinepaper.studio/ontology#' } as const;

export interface ProofCheck {
  ok: boolean;
  problems: string[];
  /** Keys the proof carries that are not part of the node; kept in the stored file, named so a typo is seen. */
  unknownKeys: string[];
  /** The node as stored: pp:-prefixed keys, references as { "@id" }, an @id minted when none was given. */
  proof: Record<string, unknown> | null;
}

const bare = (k: string) => (k.startsWith('pp:') ? k.slice(3) : k);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

function refs(v: unknown): { ids: string[]; bad: boolean } {
  const list = v === undefined || v === null ? [] : Array.isArray(v) ? v : [v];
  const ids: string[] = [];
  let bad = false;
  for (const r of list) {
    const id = typeof r === 'string' ? r : isObj(r) ? r['@id'] : undefined;
    if (str(id)) ids.push(id.trim());
    else bad = true;
  }
  return { ids, bad };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'proof';

/**
 * Checks one proof and returns it in stored form. Pure: no files, no studio.
 * Keys may be written with or without the pp: prefix.
 */
export function checkDesignProof(input: unknown, toolNames: ReadonlySet<string> = new Set(PINEPAPER_TOOLS.map((t) => t.name))): ProofCheck {
  const problems: string[] = [];
  if (!isObj(input)) return { ok: false, problems: ['proof must be an object: a JSON-LD node of @type "pp:DesignProof".'], unknownKeys: [], proof: null };
  const node: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) node[bare(k)] = v;

  const type = node['@type'];
  if (type !== PROOF_TYPE && type !== 'DesignProof') problems.push(`@type must be "${PROOF_TYPE}"; got ${JSON.stringify(type)}.`);
  if (!str(node.subject)) problems.push('subject is required: what was built, in a phrase ("Sankey diagram, 27 nodes, 40 links").');
  if (!PROOF_ROUTES.includes(node.route as never)) problems.push(`route must be one of ${PROOF_ROUTES.join(' | ')}; got ${JSON.stringify(node.route)}.`);
  if (!PROOF_VERDICTS.includes(node.verdict as never)) problems.push(`verdict must be one of ${PROOF_VERDICTS.join(' | ')}; got ${JSON.stringify(node.verdict)}.`);

  // The builds are what make a proof re-checkable: a verdict with no build cannot be superseded by a later one.
  const build: Record<string, unknown> = {};
  if (isObj(node.engineBuild)) for (const [k, v] of Object.entries(node.engineBuild)) build[bare(k)] = v;
  if (!str(build.serverVersion)) problems.push('engineBuild.serverVersion is required: the mcp-server version the proof ran on ("1.7.2").');
  if (!str(build.studioBuildId)) problems.push('engineBuild.studioBuildId is required: the studio build that drew it, as an export reply gives it in studioBuild.');

  const cost: Record<string, number> = {};
  if (node.cost !== undefined) {
    if (!isObj(node.cost)) problems.push('cost must be an object: { wireBytes, tokens, toolCalls, wallMs }, each optional.');
    else {
      for (const [k, v] of Object.entries(node.cost)) {
        const key = bare(k);
        if (!COST_KEYS.includes(key as never)) problems.push(`cost.${key} is not a cost this node has (${COST_KEYS.join(', ')}).`);
        else if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) problems.push(`cost.${key} must be a number, 0 or more; got ${JSON.stringify(v)}.`);
        else cost[key] = v;
      }
    }
  }

  const one = (key: 'sceneSpec' | 'artifact'): Record<string, unknown> | undefined => {
    const v = node[key];
    if (v === undefined || v === null) return undefined;
    if (typeof v === 'string' && str(v)) return { '@id': v.trim() };
    if (isObj(v) && str(v['@id'])) {
      const out: Record<string, unknown> = { '@id': String(v['@id']).trim() };
      const sha = v.sha256 ?? v['pp:sha256'];
      if (sha !== undefined) {
        if (typeof sha === 'string' && /^[0-9a-f]{64}$/i.test(sha)) out['pp:sha256'] = sha.toLowerCase();
        else problems.push(`${key}.sha256 must be 64 hex characters, as an export reply gives it in file.sha256.`);
      }
      return out;
    }
    problems.push(`${key} must be a reference: a path or URL, or { "@id": that, "sha256"?: the file's hash }.`);
    return undefined;
  };
  const sceneSpec = one('sceneSpec');
  const artifact = one('artifact');

  const edges: Record<string, string[]> = {};
  for (const e of PROOF_EDGES) {
    const { ids, bad } = refs(node[e]);
    if (bad) problems.push(`${e} takes references: an id string or { "@id": id }, one or a list.`);
    if (ids.length) edges[e] = ids;
  }
  // A tool reference is checked against this server's own catalogue: a proof that says it exercised a tool that
  // does not exist is wrong about itself, and it is the one edge target this server can check.
  for (const id of edges.exercises ?? []) {
    if (id.startsWith('tool:') && !toolNames.has(id.slice(5))) problems.push(`exercises names tool "${id.slice(5)}", which this server does not have. Tool references are "tool:<name>", such as "tool:pinepaper_agent_batch_execute".`);
  }
  if (node.measuredAt !== undefined && !(typeof node.measuredAt === 'string' && !Number.isNaN(Date.parse(node.measuredAt)))) problems.push('measuredAt must be a date string (ISO 8601), such as "2026-11-20".');
  if (node.technique !== undefined && !str(node.technique)) problems.push('technique must be a phrase when given.');
  if (node['@id'] !== undefined && !str(node['@id'])) problems.push('@id must be a string when given; leave it out and one is made from the subject, the build and the content.');

  const unknownKeys = Object.keys(node).filter((k) => !KNOWN_KEYS.has(k));
  if (problems.length) return { ok: false, problems, unknownKeys, proof: null };

  // A key this node does not have is kept, but never under a name the node does have: "pp:pp:verdict" reads as
  // pp:verdict once stored, and would have replaced the checked value.
  const body: Record<string, unknown> = {
    ...Object.fromEntries(unknownKeys.filter((k) => !/^(pp:|@)/.test(k)).map((k) => [k, node[k]])),
    'pp:subject': String(node.subject).trim(),
    ...(str(node.technique) ? { 'pp:technique': node.technique.trim() } : {}),
    'pp:route': node.route,
    ...(sceneSpec ? { 'pp:sceneSpec': sceneSpec } : {}),
    ...(artifact ? { 'pp:artifact': artifact } : {}),
    'pp:engineBuild': { 'pp:serverVersion': String(build.serverVersion).trim(), 'pp:studioBuildId': String(build.studioBuildId).trim() },
    ...(Object.keys(cost).length ? { 'pp:cost': Object.fromEntries(Object.entries(cost).map(([k, v]) => [`pp:${k}`, v])) } : {}),
    'pp:verdict': node.verdict,
    ...(typeof node.measuredAt === 'string' ? { 'pp:measuredAt': node.measuredAt } : {}),
    ...(str(node.notes) ? { 'pp:notes': node.notes } : {}),
    ...Object.fromEntries(Object.entries(edges).map(([e, ids]) => [`pp:${e}`, ids.map((id) => ({ '@id': id }))])),
  };
  // The id is the CLAIM's: what was built, how, on which builds, with what verdict and edges, and the artifact's
  // hash. Two people who measure the same thing get the same node. What is one author's own is left out of it:
  // notes, the date, the cost of that run, where their files are, and keys this node does not have. Those are also
  // the fields a shared store may refuse (free text, local paths), so the id survives their removal.
  const claim = {
    subject: String(node.subject).trim().toLowerCase().replace(/\s+/g, ' '),
    technique: str(node.technique) ? node.technique.trim().toLowerCase() : null,
    route: node.route, verdict: node.verdict,
    build: [String(build.serverVersion).trim(), String(build.studioBuildId).trim()],
    artifact: (artifact && artifact['pp:sha256']) || null,
    edges: Object.fromEntries(Object.entries(edges).sort(([a], [b]) => a.localeCompare(b)).map(([e, ids]) => [e, [...ids].sort()])),
  };
  const digest = createHash('sha256').update(JSON.stringify(claim)).digest('hex');
  const id = str(node['@id']) ? node['@id'].trim() : `proof:${slug(String(node.subject))}-${slug(String(build.studioBuildId)).slice(-12)}-${digest.slice(0, 8)}`;
  return { ok: true, problems: [], unknownKeys, proof: { '@context': PROOF_CONTEXT, '@type': PROOF_TYPE, '@id': id, ...body } };
}

/** What the node is, for `schema`: the reply an agent reads before writing a proof. */
export function designProofSchema(): Record<string, unknown> {
  return {
    '@type': PROOF_TYPE,
    parentType: 'pp:Concept',
    required: { subject: 'what was built, in a phrase', route: PROOF_ROUTES, verdict: PROOF_VERDICTS, engineBuild: { serverVersion: 'the mcp-server version', studioBuildId: 'studioBuild from an export reply' } },
    optional: {
      '@id': 'made from the subject, the build and the content when left out',
      technique: 'how, in a phrase',
      sceneSpec: 'a reference to the scene: a path or URL, or { "@id", sha256? }',
      artifact: 'a reference to what was rendered: a path or URL, or { "@id", sha256? }',
      cost: Object.fromEntries(COST_KEYS.map((k) => [k, 'number, 0 or more'])),
      measuredAt: 'ISO date',
      notes: 'free text',
    },
    edges: {
      exercises: 'tools, relations or design systems the proof used; a tool is "tool:<name>" and is checked against this server',
      verifies: 'claims it supports (a release note, a doc line)',
      refutes: 'claims it contradicts',
      exhibits: 'findings it surfaces (a bug id)',
      supersedes: 'an earlier proof of the same design, re-probed on a newer build',
      instanceOf: 'the design pattern it demonstrates',
    },
    keys: 'with or without the pp: prefix; a reference is an id string or { "@id": id }',
    identity: 'the @id is made from subject, technique, route, verdict, engineBuild, the artifact sha256 and the edges. notes, measuredAt, cost, file locations and unknown keys are not part of it.',
    local: ['notes', 'measuredAt', 'cost', 'sceneSpec @id', 'artifact @id', 'subject as free text'],
    localNote: 'these describe one author\'s run or are written in their words. A shared store may refuse free text and local paths; an artifact\'s sha256 and the edges are what travel.',
    example: {
      '@type': PROOF_TYPE, subject: 'Sankey diagram, 27 nodes, 40 links', technique: 'native batch', route: 'native', verdict: 'feasible',
      engineBuild: { serverVersion: '1.7.2', studioBuildId: '0.6.0-beta+3e2e046d' }, cost: { wireBytes: 18400, toolCalls: 3 },
      exercises: ['tool:pinepaper_agent_batch_execute'], instanceOf: 'pattern:flow-diagram',
    },
  };
}

const proofsDir = () => join(getExportDir(), 'proofs');
// Two ids must not share a file ("a/b" and "a_b" both cleaned to a_b): an id that had to be cleaned carries its own hash.
const fileFor = (id: string) => {
  const clean = id.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
  return join(proofsDir(), `${clean === id ? clean : `${clean.slice(0, 100)}-${createHash('sha256').update(id).digest('hex').slice(0, 12)}`}.jsonld`);
};

const reply = (result: Record<string, unknown>, isError = false): CallToolResult => ({
  structuredContent: result,
  content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
  ...(isError ? { isError: true } : {}),
});

export type DesignProofHandler = (args: Record<string, unknown>, options: HandlerOptions) => Promise<CallToolResult>;

async function dispatchDesignProof(args: Record<string, unknown>, _options?: HandlerOptions): Promise<CallToolResult> {
  const parsed = DesignProofInputSchema.safeParse(args);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return errorResult(ErrorCodes.INVALID_INPUT, `design_proof: ${first.path.join('.') || 'input'}: ${first.message}. Actions: schema, validate, record, list.`);
  }
  const action = args.action;
  if (action === 'schema') return reply({ success: true, action: 'schema', schema: designProofSchema() });

  if (action === 'validate' || action === 'record') {
    const check = checkDesignProof(args.proof);
    if (!check.ok || !check.proof) {
      return reply({ success: false, action, valid: false, problems: check.problems, ...(check.unknownKeys.length ? { unknownKeys: check.unknownKeys } : {}), error: `the proof has ${check.problems.length} problem(s): ${check.problems[0]}` }, true);
    }
    const unknown = check.unknownKeys.length ? { unknownKeys: check.unknownKeys, unknownKeysNote: 'these keys are not part of a pp:DesignProof; they are kept as written, and no query reads them' } : {};
    if (action === 'validate') return reply({ success: true, action, valid: true, id: check.proof['@id'], proof: check.proof, ...unknown });

    const id = String(check.proof['@id']);
    const path = fileFor(id);
    const text = `${JSON.stringify(check.proof, null, 2)}\n`;
    if (existsSync(path)) {
      const had = await readFile(path, 'utf8');
      if (had === text) return reply({ success: true, action, recorded: false, alreadyRecorded: true, id, filePath: path, proof: check.proof, ...unknown });
      return reply({ success: false, action, id, filePath: path, error: `${id} is already recorded with different content. A proof is not edited. If this is a new measurement (another build, another verdict, another artifact), its claim differs and it gets its own id: record it with the old one named in supersedes. If only the notes, date, cost or file locations differ, it is the same claim and the recorded file stands.` }, true);
    }
    await mkdir(proofsDir(), { recursive: true });
    await writeFile(path, text, 'utf8');
    return reply({
      success: true, action, recorded: true, id, filePath: path, sha256: createHash('sha256').update(text).digest('hex'), proof: check.proof, ...unknown,
      store: 'local: the export folder. The file is the node; send it on to share it.',
    });
  }

  if (action === 'list') {
    const proofs = await listProofs();
    const f = (isObj(args.filter) ? args.filter : {}) as { verdict?: unknown; route?: unknown; exercises?: unknown; subject?: unknown; current?: unknown };
    const superseded = new Set(proofs.flatMap((p) => refs(p['pp:supersedes']).ids));
    const rows = proofs.filter((p) => {
      if (str(f.verdict) && p['pp:verdict'] !== f.verdict) return false;
      if (str(f.route) && p['pp:route'] !== f.route) return false;
      if (str(f.subject) && !String(p['pp:subject'] ?? '').toLowerCase().includes(f.subject.toLowerCase())) return false;
      if (str(f.exercises)) {
        const want = f.exercises.startsWith('tool:') || f.exercises.includes(':') ? f.exercises : `tool:${f.exercises}`;
        if (!refs(p['pp:exercises']).ids.includes(want)) return false;
      }
      if (f.current === true && superseded.has(String(p['@id']))) return false;
      return true;
    }).map((p) => {
      const build = (isObj(p['pp:engineBuild']) ? p['pp:engineBuild'] : {}) as Record<string, unknown>;
      return {
        id: p['@id'], subject: p['pp:subject'], route: p['pp:route'], verdict: p['pp:verdict'],
        serverVersion: build['pp:serverVersion'], studioBuildId: build['pp:studioBuildId'],
        ...(p['pp:cost'] ? { cost: p['pp:cost'] } : {}),
        exercises: refs(p['pp:exercises']).ids,
        ...(superseded.has(String(p['@id'])) ? { supersededBy: proofs.filter((q) => refs(q['pp:supersedes']).ids.includes(String(p['@id']))).map((q) => q['@id']) } : {}),
      };
    });
    return reply({ success: true, action, count: rows.length, total: proofs.length, folder: proofsDir(), proofs: rows });
  }

  return errorResult(ErrorCodes.INVALID_INPUT, `Unknown design_proof action ${JSON.stringify(action)}. Valid: schema, validate, record, list.`);
}

/** Every recorded proof that still parses as one; a file that does not is skipped, not fatal. */
async function listProofs(): Promise<Array<Record<string, unknown>>> {
  const dir = proofsDir();
  if (!existsSync(dir)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.jsonld')).sort()) {
    try {
      const node = JSON.parse(await readFile(join(dir, name), 'utf8')) as Record<string, unknown>;
      if (node && node['@type'] === PROOF_TYPE) out.push(node);
    } catch { /* not a proof this server wrote */ }
  }
  return out;
}

export const designProofHandlers: Record<string, DesignProofHandler> = {
  pinepaper_design_proof: dispatchDesignProof,
};
