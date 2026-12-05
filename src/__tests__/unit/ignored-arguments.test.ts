/**
 * Top-level arguments a tool drops are reported, so a call such as
 * agent_export {loop, seamless} does not answer success while doing nothing.
 */
import { describe, it, expect } from 'bun:test';
import { ignoredArgumentsNote } from '../../tools/handlers.js';

describe('ignoredArgumentsNote', () => {
  it('names loop / seamless on agent_export, with the recipe that works', () => {
    // loop became a real (gif) parameter; seamless is still not one.
    const note = ignoredArgumentsNote('pinepaper_agent_export', { format: 'mp4', seamless: true });
    expect(note).toContain('seamless is not a parameter');
    expect(note).toContain('SAME state at t = 0 and at t = duration');
  });

  it('says nothing for real parameters, including superRefine-wrapped ones', () => {
    expect(ignoredArgumentsNote('pinepaper_agent_export', { format: 'pdf', pdf: { bleed: 3 }, duration: 5 })).toBeNull();
  });

  it('without a published schema to judge by, a tool outside the zod table is not guessed at', () => {
    // handleToolCall passes the published schema, so every tool is checked
    // there (ignored-arguments-coverage.test.ts); this is the bare function.
    expect(ignoredArgumentsNote('pinepaper_add_relation', { anything: 1 })).toBeNull();
    expect(ignoredArgumentsNote('pinepaper_add_relation', { anything: 1 }, new Set(['sourceId']))).toContain('anything is not a parameter');
  });

  it('create_item names shape properties passed beside properties, and accepts a top-level anchor', () => {
    const note = ignoredArgumentsNote('pinepaper_create_item', { itemType: 'rectangle', anchor: 'top-left', width: 615, properties: {} });
    expect(note).toContain('width is not a parameter');
    expect(note).toContain('INSIDE properties');
    expect(note).toMatch(/^IGNORED ARGUMENTS: width is not/);
  });
});
