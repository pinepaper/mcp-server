/**
 * Measures schema + prompt token savings when pairing slim toolkits (`minimal`,
 * `core`, `lane`, `starter`) with compact built-in Agent Skills (`skill://<name>/SKILL.md`)
 * compared to exposing the unfiltered `full` + `verbose` tool catalogue.
 */
import { describe, it, expect } from 'bun:test';
import { PINEPAPER_TOOLS, getToolsForVerbosity } from '../../tools/definitions.js';
import { getToolsForToolkit, DEFAULT_TOOLKIT, type ToolkitProfile } from '../../tools/toolkits.js';
import { listSkillsMetadata, getSkillBundle } from '../../skills/catalog.js';

const approxTokens = (text: string): number => Math.ceil(text.length / 4);

function wireToolBytes(profile: ToolkitProfile, verbosity: 'verbose' | 'compact' | 'minimal', load: string[] = []): number {
  const withVerbosity = getToolsForVerbosity(verbosity);
  const filtered = getToolsForToolkit(withVerbosity, profile, load);
  return Buffer.byteLength(JSON.stringify(filtered), 'utf8');
}

describe('token optimization via built-in Agent Skills', () => {
  it('keeps all 18 built-in skills compact (<= 2,600 bytes each)', () => {
    const skills = listSkillsMetadata();
    expect(skills).toHaveLength(18);
    for (const meta of skills) {
      expect(meta.byteSize).toBeLessThanOrEqual(2600);
      expect(meta.byteSize).toBeGreaterThan(200);
    }
  });

  it('delivers >= 65% to >= 90% tools/list token savings vs full+verbose across every skill profile', () => {
    const fullVerboseBytes = wireToolBytes('full', 'verbose');
    const fullVerboseTokens = Math.ceil(fullVerboseBytes / 4);

    // Preset slim profiles
    const laneBytes = wireToolBytes('lane', 'compact');
    const starterBytes = wireToolBytes('starter', 'compact');
    const minimalBytes = wireToolBytes('minimal', 'compact');
    const coreBytes = wireToolBytes('core', 'compact');

    expect((fullVerboseBytes - laneBytes) / fullVerboseBytes).toBeGreaterThanOrEqual(0.90);
    expect((fullVerboseBytes - starterBytes) / fullVerboseBytes).toBeGreaterThanOrEqual(0.92);
    expect((fullVerboseBytes - minimalBytes) / fullVerboseBytes).toBeGreaterThanOrEqual(0.80);
    expect((fullVerboseBytes - coreBytes) / fullVerboseBytes).toBeGreaterThanOrEqual(0.45);

    const savingsTable: Array<{ skill: string; load: string[]; combinedBytes: number; savingsPct: number }> = [];
    for (const meta of listSkillsMetadata()) {
      const bundle = getSkillBundle(meta.name)!;
      const loads = [...bundle.content.matchAll(/load: (\[[^\]]*\])/g)].flatMap((m) => JSON.parse(m[1]!) as string[]);
      const profile = (/`toolkit: "([a-z]+)"`/.exec(bundle.content)?.[1] ?? DEFAULT_TOOLKIT) as ToolkitProfile;
      const listBytes = wireToolBytes(profile, 'compact', loads);
      const combinedBytes = listBytes + bundle.descriptor.byteSize;
      const savingsPct = ((fullVerboseBytes - combinedBytes) / fullVerboseBytes) * 100;
      savingsTable.push({
        skill: meta.name,
        load: loads,
        combinedBytes,
        savingsPct: Math.round(savingsPct * 10) / 10,
      });
      // Even including the full SKILL.md markdown payload, every skill saves >= 65% vs full+verbose.
      expect(savingsPct).toBeGreaterThanOrEqual(65);
    }

    expect(approxTokens(JSON.stringify(PINEPAPER_TOOLS))).toBeGreaterThan(10_000);
    expect(fullVerboseTokens).toBeGreaterThan(10_000);
    expect(savingsTable.length).toBe(18);
  });

  it('keeps minimal+compact and minimal+minimal wire schemas tightly bounded', () => {
    const minimalCompactBytes = wireToolBytes('minimal', 'compact');
    const minimalMinimalBytes = wireToolBytes('minimal', 'minimal');
    // Bumped 34_000 -> 36_000 and 24_000 -> 25_500 when declarative pinepaper_build_scene joined TOOL_TAGS.agent.
    expect(minimalCompactBytes).toBeLessThan(36_000);
    expect(minimalMinimalBytes).toBeLessThan(25_500);
  });
});
