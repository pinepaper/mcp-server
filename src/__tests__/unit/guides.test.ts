/**
 * The guides, skills and docs send readers to things that are there, show calls that run, and leave drawing to the model.
 */
import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DRAW_GUIDE, GUIDES, MOVED_GUIDES, readGuide } from '../../guides/index.js';
import { GUIDE_CALLS, type GuideCall } from '../../guides/examples.js';
import { RESOURCES } from '../../index.js';
import { DRAW_EDIT_WHEN } from '../../draw/instructions.js';
import { AI_AGENT_GUIDE, PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { serverInstructions } from '../../tools/server-instructions.js';
import { handleToolCall } from '../../tools/handlers.js';
import { guideUrisIn, problems, ROOT, turnsAwayFromDrawing, unknownTools } from '../../../scripts/check-doc-references.mjs';

const tools = new Map(PINEPAPER_TOOLS.map((t) => [t.name, t]));

describe('what the text sends a reader to', () => {
  it('every tool, guide and link named in served text, skills and docs is there', async () => {
    expect(await problems()).toEqual([]);
  }, 30_000);

  it('the check sees a tool that does not exist, a guide that does not open, and advice not to draw', () => {
    const known = new Set(tools.keys());
    expect(unknownTools('Use pinepaper_load_map, then pinepaper_map_regions.', known)).toEqual(['pinepaper_load_map']);
    expect(guideUrisIn('pinepaper://docs/{masks,maps} and pinepaper://examples/map')).toEqual(['pinepaper://docs/masks', 'pinepaper://docs/maps', 'pinepaper://examples/map']);
    for (const bad of [
      '- These are VERY time-consuming to draw with paths (10-20+ operations per character)',
      '- Use pinepaper_import_svg instead - import pre-made SVG graphics',
      '- DO NOT attempt pixel-level character drawing with paths',
      'Instead of drawing "a witch" or "a cat" with many path operations, use SVG import:',
      '- Need graphics that are too complex to draw with paths',
      '- Want to avoid manual SVG creation',
      'SVG imports for recognizable objects (planes, cars, animals, buildings):',
    ]) expect(turnsAwayFromDrawing(bad)).toEqual([bad]);
    expect(turnsAwayFromDrawing('NOT FOR a character you were asked to draw: draw it as named path items.')).toEqual([]);
  });
});

describe('one message, wherever a model reads it', () => {
  const says = {
    'the agent guide': AI_AGENT_GUIDE,
    'getting started': readGuide('pinepaper://docs/getting-started')!,
    'the workflow guide': readFileSync(join(ROOT, 'docs/WORKFLOW_GUIDE.md'), 'utf8'),
    'the instructions on connecting': serverInstructions('core'),
  };
  for (const [where, text] of Object.entries(says)) {
    it(`${where}: a film is drawn, an editable scene is one call of named path parts, an SVG is the person's own, one look`, () => {
      const film = text.indexOf('pinepaper_draw'), batch = text.indexOf('pinepaper_agent_batch_execute');
      expect(film).toBeGreaterThan(-1);
      expect(batch).toBeGreaterThan(film);
      expect(text).toMatch(/one (?:path item per part|call)/i);
      expect(text).toMatch(/draw (?:it yourself|them|people, animals and objects yourself)/i);
      expect(text).toMatch(/named/);
      expect(text).toMatch(/\bgroup\b/i);
      expect(text).toMatch(/(?:already ha[sv]e?|artwork the user has|their own logo)/i);
      expect(text).toMatch(/\bonce\b/i);
    });
  }

  it('the default set says it beside its tool', () => {
    expect(serverInstructions('draw')).toContain('To keep it editable: pinepaper_agent_batch_execute');
    expect(DRAW_EDIT_WHEN.pinepaper_agent_batch_execute).toMatch(/yourself: a named path per part/);
  });
});

describe('guide addresses', () => {
  // Everything 1.7.10 served: a client may have saved any of them.
  const BEFORE = [
    ...['agent-guide', 'getting-started', 'relations', 'map-tools', 'diagrams', 'generators', 'effects-and-filters', 'masks', 'fonts', 'custom-paths', 'customization', 'templates', 'mathematical-patterns', 'interactive-animations', 'paperjs-in-pinepaper'].map((n) => `pinepaper://docs/${n}`),
    ...['solar-system', 'logo-animation', 'data-visualization', 'flowchart', 'particle-systems', 'world-population-map', 'us-election-map', 'us-states-animated', 'travel-route-map', 'reveal-animation'].map((n) => `pinepaper://examples/${n}`),
  ];

  it('every address that ever was a guide still answers', () => {
    for (const uri of BEFORE) expect(readGuide(uri), uri).toBeTruthy();
    expect(readGuide('pinepaper://docs/no-such-guide')).toBeUndefined();
    expect(readGuide('constructor')).toBeUndefined();
  });

  it('a moved guide leads to one that is listed, and is not listed itself', () => {
    const listed = new Set(RESOURCES.map((r) => String(r.uri)));
    for (const [old, now] of Object.entries(MOVED_GUIDES)) {
      expect(listed.has(now), now).toBe(true);
      expect(listed.has(old), old).toBe(false);
      expect(readGuide(old)).toContain(now);
    }
  });

  it('the drawing guide is listed and gives the drawing instructions', () => {
    expect(RESOURCES.some((r) => r.uri === DRAW_GUIDE.uri)).toBe(true);
    expect(readGuide(DRAW_GUIDE.uri)).toContain('function draw(ctx, t');
  });
});

describe('examples', () => {
  async function runs({ tool, args }: GuideCall) {
    const props = Object.keys((tools.get(tool)!.inputSchema as { properties: object }).properties);
    expect(Object.keys(args).filter((k) => !props.includes(k)), `${tool} inputs`).toEqual([]);
    for (const [k, v] of Object.entries(args)) {
      const allowed = (tools.get(tool)!.inputSchema as { properties: Record<string, { enum?: unknown[] }> }).properties[k]?.enum;
      if (allowed) expect(allowed, `${tool} ${k}`).toContain(v);
    }
    const r = await handleToolCall(tool, args, { executionMode: 'code' });
    const text = JSON.stringify(r);
    expect(r.isError ? text.slice(0, 600) : '').toBe('');
    // A name the server had to correct, or dropped, is not one to teach.
    expect(text).not.toMatch(/ignoredArguments|translatedArguments/);
  }

  it('the check refuses a name the server would quietly correct', async () => {
    for (const bad of [
      { tool: 'pinepaper_add_filter', args: { filterType: 'saturate', params: { value: 1 } } },
      { tool: 'pinepaper_connect', args: { sourceItemId: 'a', targetItemId: 'b', animated: true } },
      { tool: 'pinepaper_agent_batch_execute', args: { operations: [{ type: 'set_canvas_size', presett: 'tiktok' }] } },
    ]) expect(await runs(bad).then(() => 'accepted', () => 'refused'), bad.tool).toBe('refused');
  });

  for (const [guide, calls] of Object.entries(GUIDE_CALLS)) {
    it(`${guide}: every call is accepted as written`, async () => { for (const c of calls) await runs(c); });
  }

  it('the guides show the calls that are checked', () => {
    const all = GUIDES.map((g) => g.text).join('\n');
    for (const calls of Object.values(GUIDE_CALLS)) for (const c of calls) {
      const ops = (c.args as { operations?: unknown[] }).operations;
      for (const piece of ops ?? [c.args]) expect(all).toContain(JSON.stringify(piece));
    }
  });

  it('operations written out in the paths guide and the workflow guide are accepted', async () => {
    const json = (text: string) => [...text.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
    const operations = json(readGuide('pinepaper://docs/custom-paths')!);
    expect(operations.length).toBeGreaterThan(1);
    await runs({ tool: 'pinepaper_agent_batch_execute', args: { operations } });
    const [batch] = json(readFileSync(join(ROOT, 'docs/WORKFLOW_GUIDE.md'), 'utf8'));
    await runs({ tool: 'pinepaper_agent_batch_execute', args: batch });
  });
});
