/**
 * Every tool description, and every set of server instructions, is served short enough to arrive whole.
 *
 * A client cuts a longer one and tells nobody. The lane's batch text ran past the limit and its last section, the
 * rigging actions, was documented and never read.
 */
import { describe, it, expect } from 'bun:test';
import { getToolsForVerbosity } from '../../tools/definitions.js';
import { DEFAULT_TOOLKIT, getToolsForToolkit, type ToolkitProfile } from '../../tools/toolkits.js';
import { serverInstructions } from '../../tools/server-instructions.js';
import { LANE_TOOLS, MAX_SERVED_TEXT } from '../../tools/lane.js';

const PROFILES: ToolkitProfile[] = [DEFAULT_TOOLKIT, 'minimal', 'lane', 'starter', 'direct', 'edit', 'core', 'agent', 'full'];

describe('served tool descriptions', () => {
  for (const profile of PROFILES) {
    it(`${profile}: none is long enough to be cut`, () => {
      const tools = getToolsForToolkit(getToolsForVerbosity('compact'), profile);
      expect(tools.length).toBeGreaterThan(0);
      const over = tools.filter((t) => (t.description ?? '').length > MAX_SERVED_TEXT).map((t) => `${t.name}: ${t.description!.length}`);
      expect(over).toEqual([]);
    });

    it(`${profile}: the instructions are not cut`, () => {
      expect(serverInstructions(profile).length).toBeLessThanOrEqual(MAX_SERVED_TEXT);
    });
  }

  it('the general instructions reach the export step before the door table', () => {
    const s = serverInstructions('agent');
    expect(s.indexOf('pinepaper_agent_export')).toBeGreaterThan(0);
    expect(s.indexOf('pinepaper_agent_export')).toBeLessThan(s.indexOf('CHOOSE THE HIGHEST-LEVEL TOOL FIRST'));
  });

  it('the lanes that ask for a contact sheet say the reply shows it', () => {
    for (const p of ['lane', 'minimal'] as const) expect(serverInstructions(p)).toMatch(/reply[^.]*sheet[\s\S]*do not Read/i);
  });

  it('the lane batch text reaches the rigging actions and relations before its lookup lists', () => {
    const d = LANE_TOOLS.pinepaper_agent_batch_execute.description;
    for (const word of ['create_skeleton', 'add_secondary_motion', 'maintains_distance']) expect(d.indexOf(word)).toBeGreaterThan(0);
    expect(d.indexOf('add_secondary_motion')).toBeLessThan(d.indexOf('- Shaders'));
  });
});
