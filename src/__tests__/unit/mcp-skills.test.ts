import { describe, it, expect } from 'bun:test';
import { createHash } from 'node:crypto';
import { createServer } from '../../index.js';
import {
  listSkillResources,
  readSkillResource,
  listSkillsMetadata,
  getSkillBundle,
} from '../../skills/catalog.js';
import type { Transport } from '../../mcp/server.js';
import type { JSONRPCMessage } from '../../mcp/types.js';

function createMemoryTransport() {
  const sent: JSONRPCMessage[] = [];
  const transport: Transport = {
    start: async () => {},
    close: async () => {},
    send: async (msg) => { sent.push(msg); },
  };
  const rpc = async (id: number, method: string, params?: Record<string, unknown>) => {
    const before = sent.length;
    transport.onmessage?.({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) } as JSONRPCMessage);
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 5));
      const hit = sent.slice(before).find((m) => 'id' in m && m.id === id) as
        | { id: number; result?: Record<string, unknown>; error?: { code: number; message: string } }
        | undefined;
      if (hit) return hit;
    }
    throw new Error(`No reply for id=${id} (${method})`);
  };
  return { sent, transport, rpc };
}

const EXPECTED_SKILLS = [
  'pinepaper-cinema-export',
  'pinepaper-edm-stage',
  'pinepaper-character-choreography',
  'pinepaper-3d-world',
  'pinepaper-token-efficient-lane',
  'pinepaper-motion-graphics-batch',
  'pinepaper-diagrams-and-charts',
  'pinepaper-maps-and-geodata',
  'pinepaper-brand-and-ui-design',
  'pinepaper-cli-warm-render',
  'pinepaper-typography-and-letter-collage',
  'pinepaper-masks-and-image-compositing',
  'pinepaper-generative-craft-and-p5',
  'pinepaper-physics-and-interactive-games',
  'pinepaper-math-and-scientific-visuals',
  'pinepaper-storyboarding-and-multi-scene',
  'pinepaper-hand-drawn-and-morph-explainers',
  'pinepaper-design-review-and-accessibility',
  'pinepaper-editorial-explainer',
  'pinepaper-storybook-rune',
];

describe('Skills over MCP catalog', () => {
  it('exposes 20 MIT-licensed Agent-Skills-compliant SKILL.md bundles with valid frontmatter and SHA-256 digests', () => {
    const skills = listSkillsMetadata();
    expect(skills.map((s) => s.name)).toEqual(EXPECTED_SKILLS);

    for (const s of skills) {
      expect(s.name.length).toBeLessThanOrEqual(64);
      expect(s.name).toMatch(/^[a-z0-9-]+$/);
      expect(s.uri).toBe(`skill://${s.name}/SKILL.md`);
      expect(s.description.length).toBeGreaterThan(20);
      expect(s.compatibility).toBeDefined();
      expect(s.metadata?.version).toBe('1.0.0');
      expect(s.metadata?.license).toBe('MIT');

      const bundle = getSkillBundle(s.name);
      expect(bundle).toBeDefined();
      const digest = createHash('sha256').update(bundle!.content, 'utf8').digest('hex');
      const bytes = Buffer.byteLength(bundle!.content, 'utf8');
      expect(s.sha256).toBe(digest);
      expect(s.byteSize).toBe(bytes);
      expect(bundle!.content).toMatch(/^---\nname: [a-z0-9-]+\n/);
      expect(bundle!.files).toHaveLength(1);
      expect(bundle!.files[0]!.path).toBe('SKILL.md');
      expect(bundle!.files[0]!.sha256).toBe(digest);
    }
  });

  it('lists and reads skill:// resources and returns undefined for unknown ones', () => {
    const resources = listSkillResources();
    expect(resources.map((r) => r.uri)).toEqual(EXPECTED_SKILLS.map((n) => `skill://${n}/SKILL.md`));
    for (const r of resources) {
      const read = readSkillResource(r.uri);
      expect(read).toBeDefined();
      expect(read!.mimeType).toBe('text/markdown');
      expect(read!.text).toContain('---');
    }
    expect(readSkillResource('skill://does-not-exist/SKILL.md')).toBeUndefined();
    expect(getSkillBundle('does-not-exist')).toBeUndefined();
  });

  it('serves skills/list, skills/get, and skill:// resources through createServer', async () => {
    const server = await createServer({ browserMode: false, executionMode: 'code' });
    const { transport, rpc } = createMemoryTransport();
    await server.connect(transport);

    const init = await rpc(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'skills-test', version: '1.0.0' },
    });
    expect((init.result?.capabilities as Record<string, unknown>)?.experimental).toEqual({
      'io.modelcontextprotocol/skills': { version: '2026-07-28' },
    });

    const listRes = await rpc(2, 'resources/list');
    const uris = ((listRes.result?.resources ?? []) as Array<{ uri: string }>).map((r) => r.uri);
    for (const name of EXPECTED_SKILLS) {
      expect(uris).toContain(`skill://${name}/SKILL.md`);
    }

    const readRes = await rpc(3, 'resources/read', { uri: 'skill://pinepaper-cinema-export/SKILL.md' });
    const contents = readRes.result?.contents as Array<{ uri: string; mimeType: string; text: string }>;
    expect(contents[0]!.uri).toBe('skill://pinepaper-cinema-export/SKILL.md');
    expect(contents[0]!.text).toContain('# PinePaper Cinema Export');

    const badRead = await rpc(4, 'resources/read', { uri: 'skill://unknown/SKILL.md' });
    expect(badRead.error?.code).toBe(-32002);

    const skillsList = await rpc(5, 'skills/list');
    const listed = skillsList.result?.skills as Array<{ name: string; sha256: string }>;
    expect(listed.map((s) => s.name)).toEqual(EXPECTED_SKILLS);

    const skillGet = await rpc(6, 'skills/get', { name: 'pinepaper-edm-stage' });
    expect((skillGet.result?.skill as { name: string }).name).toBe('pinepaper-edm-stage');
    expect(skillGet.result?.content).toContain('# PinePaper EDM Stage');
    expect(Array.isArray(skillGet.result?.files)).toBe(true);

    const missingSkill = await rpc(7, 'skills/get', { name: 'nonexistent-skill' });
    expect(missingSkill.error?.code).toBe(-32002);

    const setToolkit = await rpc(8, 'tools/call', {
      name: 'pinepaper_set_toolkit',
      arguments: { verbosity: 'verbose' },
    });
    const setText = ((setToolkit.result?.content as Array<{ text: string }>)?.[0]?.text) ?? '';
    expect(setText).toContain('Verbosity: compact');
    expect(setText).toContain('deprecated');

    await server.close();
  });

  it('normalizes deprecated verbose server option to compact wire descriptions', async () => {
    const server = await createServer({ browserMode: false, executionMode: 'code', verbosity: 'verbose' });
    const { transport, rpc } = createMemoryTransport();
    await server.connect(transport);
    await rpc(1, 'initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'v-test', version: '1.0' } });
    const setToolkit = await rpc(2, 'tools/call', { name: 'pinepaper_set_toolkit', arguments: {} });
    const setText = ((setToolkit.result?.content as Array<{ text: string }>)?.[0]?.text) ?? '';
    expect(setText).toContain('Verbosity: compact');
    await server.close();
  });
});
