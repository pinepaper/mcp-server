/**
 * A skill is instructions a model follows to the letter, so every tool, toolkit group, action and generator it names
 * has to exist. The first catalogue told a model to load the groups "character" and "world3d" (neither exists, and
 * set_toolkit refuses the whole call), to create a figure with action "create" (the actions are figure and set), and
 * to run the generators bokeh, waves and gradient_mesh (drawBokeh, drawWaves, drawGradientMesh).
 */
import { describe, it, expect } from 'bun:test';
import { listSkillsMetadata, getSkillBundle } from '../../skills/catalog.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { unknownLoadNames } from '../../tools/toolkits.js';

type Prop = { enum?: unknown[] };
const TOOLS = new Map(PINEPAPER_TOOLS.map((t) => [t.name, (t.inputSchema as { properties?: Record<string, Prop> }).properties ?? {}]));
const NAMES = new Set(TOOLS.keys());
const skills = listSkillsMetadata().map((s) => ({ name: s.name, lines: getSkillBundle(s.name)!.content.split('\n') }));
const toolsOn = (line: string) => [...line.matchAll(/`(pinepaper_[a-z0-9_]+)`/g)].map((m) => m[1]!);

describe('what a skill names exists', () => {
  it('every tool', () => {
    const missing = skills.flatMap((s) => s.lines.flatMap(toolsOn).filter((n) => !NAMES.has(n)).map((n) => `${s.name}: ${n}`));
    expect(missing).toEqual([]);
  });

  it('every name passed to set_toolkit load is a group or a tool', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const s of skills) for (const line of s.lines) {
      for (const m of line.matchAll(/load: (\[[^\]]*\])/g)) {
        seen++;
        const unknown = unknownLoadNames(JSON.parse(m[1]!) as string[], NAMES);
        if (unknown.length) bad.push(`${s.name}: ${unknown.join(', ')}`);
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });

  it('every `key: "value"` beside a tool is a value that tool takes, where the tool lists its values', () => {
    const bad: string[] = [];
    let checked = 0;
    for (const s of skills) for (const line of s.lines) {
      const tools = toolsOn(line);
      if (!tools.length) continue;
      for (const m of line.matchAll(/`([A-Za-z]+): ((?:"[^"]+"(?: \| )?)+)`/g)) {
        const lists = tools.map((t) => TOOLS.get(t)?.[m[1]!]?.enum).filter((e): e is unknown[] => Array.isArray(e));
        if (!lists.length) continue;
        for (const v of m[2]!.match(/"[^"]+"/g)!.map((q) => q.slice(1, -1))) {
          checked++;
          if (!lists.some((e) => e.includes(v))) bad.push(`${s.name}: ${m[1]}: "${v}" (${tools.join(', ')})`);
        }
      }
    }
    expect(checked).toBeGreaterThan(5);
    expect(bad).toEqual([]);
  });

  it('every generator named beside execute_generator is one the tool runs', () => {
    const generators = TOOLS.get('pinepaper_execute_generator')!.generatorName!.enum!;
    const bad: string[] = [];
    let seen = 0;
    for (const s of skills) for (const line of s.lines) {
      if (!line.includes('`pinepaper_execute_generator`')) continue;
      for (const m of line.matchAll(/`([A-Za-z_]+)`/g)) {
        if (m[1]!.startsWith('pinepaper_')) continue;
        seen++;
        if (!generators.includes(m[1]!)) bad.push(`${s.name}: ${m[1]}`);
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
});
