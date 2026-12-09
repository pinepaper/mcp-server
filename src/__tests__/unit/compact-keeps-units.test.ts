/**
 * Compact is the most detailed form a client is sent, so a compact parameter description must keep its unit or
 * range: a model cannot guess that one angle takes radians where the rest take degrees, or that a duration is seconds.
 */
import { describe, it, expect } from 'bun:test';
import { PINEPAPER_TOOLS, getToolsForVerbosity } from '../../tools/definitions.js';

const UNIT = /\b(?:degrees?|radians?|seconds?|ms|milliseconds?|px|pixels?|percent)\b|%|\b0(?:\.0)?\s*(?:-|–|to)\s*1\b/i;

const lost: string[] = [];
const walk = (full: any, compact: any, path: string) => {
  if (!full || typeof full !== 'object') return;
  for (const k of Object.keys(full)) {
    if (k === 'description' && typeof full[k] === 'string') {
      if (UNIT.test(full[k]) && !(compact && typeof compact[k] === 'string' && UNIT.test(compact[k]))) lost.push(path);
    } else walk(full[k], compact ? compact[k] : undefined, `${path}.${k}`);
  }
};

describe('compact parameter descriptions keep their units', () => {
  const compact = getToolsForVerbosity('compact');
  for (const t of PINEPAPER_TOOLS) walk(t.inputSchema, compact.find((c) => c.name === t.name)?.inputSchema, t.name);

  it('no description that names a unit or range loses it', () => {
    expect(lost).toEqual([]);
  });

  it('keeps the radians exception and the degrees rule visible', () => {
    const schema = (name: string) => JSON.stringify(compact.find((c) => c.name === name)!.inputSchema);
    expect(schema('pinepaper_world3d')).toContain('RADIANS');
    expect(schema('pinepaper_design_medium')).toMatch(/DEGREES/);
  });
});
