/**
 * Every tool description is served short enough to arrive whole, in every toolkit.
 *
 * A client cuts a longer one and tells nobody. The lane's batch text ran past the limit and its last section, the
 * rigging actions, was documented and never read.
 */
import { describe, it, expect } from 'bun:test';
import { getToolsForVerbosity } from '../../tools/definitions.js';
import { getToolsForToolkit, type ToolkitProfile } from '../../tools/toolkits.js';
import { LANE_TOOLS, MAX_SERVED_DESCRIPTION } from '../../tools/lane.js';

const PROFILES: ToolkitProfile[] = ['minimal', 'lane', 'starter', 'direct', 'edit', 'core', 'agent', 'full'];

describe('served tool descriptions', () => {
  for (const profile of PROFILES) {
    it(`${profile}: none is long enough to be cut`, () => {
      const tools = getToolsForToolkit(getToolsForVerbosity('compact'), profile);
      expect(tools.length).toBeGreaterThan(0);
      const over = tools.filter((t) => (t.description ?? '').length > MAX_SERVED_DESCRIPTION).map((t) => `${t.name}: ${t.description!.length}`);
      expect(over).toEqual([]);
    });
  }

  it('the lane batch text reaches the rigging actions and relations before its lookup lists', () => {
    const d = LANE_TOOLS.pinepaper_agent_batch_execute.description;
    for (const word of ['create_skeleton', 'add_secondary_motion', 'maintains_distance']) expect(d.indexOf(word)).toBeGreaterThan(0);
    expect(d.indexOf('add_secondary_motion')).toBeLessThan(d.indexOf('- Shaders'));
  });
});
