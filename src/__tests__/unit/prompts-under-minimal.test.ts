/**
 * A prompt is a request the user picks from a menu. The server's session starts on the slim `minimal` tool list, so a prompt that
 * names a tool outside it has to say how to load it, or its first step cannot be taken (the same rule the skills keep).
 */
import { describe, expect, it } from 'bun:test';
import { PROMPTS, getPromptMessages } from '../../prompts/index.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { DEFAULT_TOOLKIT, getToolsForToolkit } from '../../tools/toolkits.js';

const REAL = new Set(PINEPAPER_TOOLS.map((t) => t.name));

describe('prompts name only tools that are listed, or load them first', () => {
  it('every tool a prompt names is in the default list once the prompt\'s own load step is done', () => {
    const missing: string[] = [];
    for (const p of PROMPTS) {
      const args = Object.fromEntries((p.arguments ?? []).map((a) => [a.name, 'x']));
      const text = getPromptMessages(p.name, args).messages.map((m) => m.content.text).join('\n');
      const named = [...new Set([...text.matchAll(/pinepaper_[a-z0-9_]+/g)].map((m) => m[0]))].filter((n) => REAL.has(n) && n !== 'pinepaper_set_toolkit');
      const loads = [...text.matchAll(/pinepaper_set_toolkit \{load: (\[[^\]]*\])\}/g)].flatMap((m) => JSON.parse(m[1]!) as string[]);
      const listed = new Set(getToolsForToolkit(PINEPAPER_TOOLS, DEFAULT_TOOLKIT, loads).map((t) => t.name));
      for (const n of named) if (!listed.has(n)) missing.push(`${p.name}: ${n}`);
    }
    expect(missing).toEqual([]);
  });

  it('a prompt that names a tool outside the default list says how to load it', () => {
    const listed = new Set(getToolsForToolkit(PINEPAPER_TOOLS, DEFAULT_TOOLKIT).map((t) => t.name));
    let checked = 0;
    for (const p of PROMPTS) {
      const args = Object.fromEntries((p.arguments ?? []).map((a) => [a.name, 'x']));
      const text = getPromptMessages(p.name, args).messages.map((m) => m.content.text).join('\n');
      const outside = [...text.matchAll(/pinepaper_[a-z0-9_]+/g)].map((m) => m[0]).filter((n) => REAL.has(n) && !listed.has(n));
      if (outside.length) { checked++; expect(text).toContain('pinepaper_set_toolkit'); }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
