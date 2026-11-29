/**
 * pinepaper_design_proof: a measured proof as a pp:DesignProof node, checked and kept without compiling a scene
 * (pinepaper_instantiate_ontology would draw a rectangle for a type it does not know how to draw).
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall } from '../../tools/handlers.js';
import { checkDesignProof, PROOF_TYPE } from '../../tools/handlers/design-proof.js';

const SANKEY = {
  '@type': PROOF_TYPE, subject: 'Sankey diagram, 27 nodes, 40 links', technique: 'native batch', route: 'native', verdict: 'feasible',
  engineBuild: { serverVersion: '1.7.2', studioBuildId: '0.6.0-beta+3e2e046d' }, cost: { wireBytes: 18400, toolCalls: 3 },
  exercises: ['tool:pinepaper_agent_batch_execute'], instanceOf: 'pattern:flow-diagram',
};

describe('checkDesignProof', () => {
  it('stores pp: keys, references as { "@id" }, and an id made from the content', () => {
    const c = checkDesignProof(SANKEY);
    expect(c.ok).toBe(true);
    expect(c.proof).toMatchObject({
      '@type': PROOF_TYPE, 'pp:subject': SANKEY.subject, 'pp:route': 'native', 'pp:verdict': 'feasible',
      'pp:engineBuild': { 'pp:serverVersion': '1.7.2', 'pp:studioBuildId': '0.6.0-beta+3e2e046d' },
      'pp:cost': { 'pp:wireBytes': 18400, 'pp:toolCalls': 3 },
      'pp:exercises': [{ '@id': 'tool:pinepaper_agent_batch_execute' }], 'pp:instanceOf': [{ '@id': 'pattern:flow-diagram' }],
    });
    expect(String(c.proof!['@id'])).toMatch(/^proof:sankey-diagram-27-nodes-40-links-.*-[0-9a-f]{8}$/);
  });
  it('the same proof has the same id, with or without the pp: prefix; a changed one has another', () => {
    const prefixed = Object.fromEntries(Object.entries(SANKEY).map(([k, v]) => [k.startsWith('@') ? k : `pp:${k}`, v]));
    expect(checkDesignProof(prefixed).proof!['@id']).toBe(checkDesignProof(SANKEY).proof!['@id']);
    expect(checkDesignProof({ ...SANKEY, verdict: 'feasible-with-gaps' }).proof!['@id']).not.toBe(checkDesignProof(SANKEY).proof!['@id']);
  });
  it('the id is the claim: notes, date, cost and file locations do not change it; a different artifact does', () => {
    const id = checkDesignProof(SANKEY).proof!['@id'];
    const mine = { ...SANKEY, notes: 'ran on my laptop', measuredAt: '2026-11-20', cost: { wallMs: 9000 }, sceneSpec: '/Users/me/sankey.json', artifact: '/Users/me/out.mp4', subject: '  Sankey  diagram, 27 NODES, 40 links ' };
    expect(checkDesignProof(mine).proof!['@id']).toBe(id);
    expect(checkDesignProof({ ...SANKEY, artifact: { '@id': 'out.mp4', sha256: 'a'.repeat(64) } }).proof!['@id']).not.toBe(id);
    expect(checkDesignProof({ ...SANKEY, exercises: ['tool:pinepaper_create_item'] }).proof!['@id']).not.toBe(id);
  });
  it('names every problem at once', () => {
    const c = checkDesignProof({ '@type': 'pp:Circle', route: 'js', cost: { tokens: -1, pixels: 4 }, exercises: ['tool:pinepaper_nope'], artifact: { '@id': 'out.mp4', sha256: 'abc' } });
    expect(c.ok).toBe(false);
    const all = c.problems.join('\n');
    for (const part of ['@type must be "pp:DesignProof"', 'subject is required', 'route must be one of', 'verdict must be one of', 'engineBuild.serverVersion', 'engineBuild.studioBuildId', 'cost.tokens', 'cost.pixels', 'tool "pinepaper_nope"', 'artifact.sha256']) expect(all).toContain(part);
  });
  it('keeps a key it does not know, and says so', () => {
    const c = checkDesignProof({ ...SANKEY, frameDiff: 0.82 });
    expect(c.ok).toBe(true);
    expect(c.unknownKeys).toEqual(['frameDiff']);
    expect(c.proof!.frameDiff).toBe(0.82);
  });
});

describe('pinepaper_design_proof', () => {
  let dir: string;
  const prev = process.env.PINEPAPER_EXPORT_DIR;
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'pp-proof-')); process.env.PINEPAPER_EXPORT_DIR = dir; });
  afterAll(() => { if (prev === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = prev; rmSync(dir, { recursive: true, force: true }); });
  const call = async (args: Record<string, unknown>) => {
    const r = await handleToolCall('pinepaper_design_proof', args, { executionMode: 'code' } as never);
    return { r, j: r.structuredContent as Record<string, any> };
  };

  it('schema describes the node', async () => {
    const { j } = await call({ action: 'schema' });
    expect(j.schema['@type']).toBe(PROOF_TYPE);
    expect(Object.keys(j.schema.edges)).toEqual(['exercises', 'verifies', 'refutes', 'exhibits', 'supersedes', 'instanceOf']);
  });
  it('validate writes nothing; a bad proof is an error that lists its problems', async () => {
    expect((await call({ action: 'validate', proof: SANKEY })).j.valid).toBe(true);
    const bad = await call({ action: 'validate', proof: { '@type': PROOF_TYPE } });
    expect(bad.r.isError).toBe(true);
    expect(bad.j.problems.length).toBeGreaterThan(3);
    expect(readdirSync(dir)).toEqual([]);
  });
  it('record writes one file per proof, once; a different proof under a taken id is refused', async () => {
    const a = await call({ action: 'record', proof: SANKEY });
    expect(a.j.recorded).toBe(true);
    expect(JSON.parse(readFileSync(a.j.filePath, 'utf8'))['pp:subject']).toBe(SANKEY.subject);
    expect((await call({ action: 'record', proof: SANKEY })).j).toMatchObject({ recorded: false, alreadyRecorded: true });
    expect(readdirSync(join(dir, 'proofs'))).toHaveLength(1);
    // The same claim with other notes is the same node: it is not written twice, and it does not replace the first.
    const renoted = await call({ action: 'record', proof: { ...SANKEY, notes: 'second look' } });
    expect(renoted.j.id).toBe(a.j.id);
    expect(renoted.r.isError).toBe(true);
    expect(renoted.j.error).toContain('same claim');
    expect(readdirSync(join(dir, 'proofs'))).toHaveLength(1);
    const clash = await call({ action: 'record', proof: { ...SANKEY, '@id': a.j.id, verdict: 'infeasible' } });
    expect(clash.r.isError).toBe(true);
    expect(clash.j.error).toContain('supersedes');
  });
  it('list filters, and current leaves out what a newer proof supersedes', async () => {
    const old = (await call({ action: 'list' })).j.proofs[0].id;
    await call({ action: 'record', proof: { ...SANKEY, engineBuild: { serverVersion: '1.7.3', studioBuildId: '0.6.0-beta+ffffffff' }, supersedes: old } });
    await call({ action: 'record', proof: { '@type': PROOF_TYPE, subject: 'Spirograph', route: 'custom-js', verdict: 'feasible-with-gaps', engineBuild: { serverVersion: '1.7.2', studioBuildId: 'b' }, exercises: 'tool:pinepaper_execute_custom_code' } });
    expect((await call({ action: 'list' })).j.count).toBe(3);
    expect((await call({ action: 'list', filter: { subject: 'sankey' } })).j.count).toBe(2);
    const current = (await call({ action: 'list', filter: { subject: 'sankey', current: true } })).j;
    expect(current.count).toBe(1);
    expect(current.proofs[0].serverVersion).toBe('1.7.3');
    expect((await call({ action: 'list', filter: { exercises: 'pinepaper_execute_custom_code' } })).j.proofs.map((p: any) => p.subject)).toEqual(['Spirograph']);
    expect((await call({ action: 'list', filter: { verdict: 'infeasible' } })).j.count).toBe(0);
  });
  it('an unknown action is refused by name', async () => {
    expect((await call({ action: 'publish' })).r.isError).toBe(true);
  });
});
