/**
 * The translated READMEs carry what the English one does.
 *
 * Their words are translated; their commands, settings and links are not, so those are compared with the English text:
 * a command that changes there fails here until every language has it.
 */
import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..', '..');
const read = (f: string) => readFileSync(join(ROOT, f), 'utf-8');
const ENGLISH = read('README.md');
const LANGS = ['zh-CN', 'ja', 'ko', 'es', 'pt-BR', 'fr', 'de', 'hi'];

const fences = (t: string) => [...t.matchAll(/```\w+\n[\s\S]*?```/g)].map((m) => m[0]);
const commands = (t: string) => [...t.matchAll(/^\| (`pinepaper-mcp [^|]*`) \|/gm)].map((m) => m[1]!);
const madeFrom = (t: string) => [...t.matchAll(/<sub>"([^"]+)"<br>/g)].map((m) => m[1]!);

describe.each(LANGS)('README.%s.md', (lang) => {
  const text = read(`README.${lang}.md`);

  it('has the same install text, settings and commands as the English one', () => {
    expect(fences(ENGLISH).length).toBeGreaterThan(3);
    expect(fences(text)).toEqual(fences(ENGLISH));
    expect(commands(ENGLISH).length).toBeGreaterThan(5);
    expect(commands(text)).toEqual(commands(ENGLISH));
  });

  it('sends an agent to the install steps, and names doctor and the two switches', () => {
    for (const s of ['](docs/AGENT_INSTALL.md)', 'main/docs/AGENT_INSTALL.md)', 'pinepaper-mcp doctor --launch`', 'PINEPAPER_ALLOW_CODE=1', 'PINEPAPER_ALLOW_LOCAL_FILES=1', 'docs/AGENT_INSTALL.md#which-addresses-it-contacts']) {
      expect(text, s).toContain(s);
      expect(ENGLISH, s).toContain(s);
    }
  });

  it('shows examples with the sentence that really made them', () => {
    expect(madeFrom(text).length).toBeGreaterThan(3);
    for (const s of madeFrom(text)) expect(madeFrom(ENGLISH)).toContain(s);
  });

  it('says when to use Cloud, with the same links, and that new accounts wait', () => {
    const cloud = (t: string) => [...t.matchAll(/https:\/\/cloud\.pinepaper\.studio[^)\s]*/g)].map((m) => m[0]);
    expect(cloud(ENGLISH).length).toBeGreaterThan(5);
    expect([...new Set(cloud(text))].sort()).toEqual([...new Set(cloud(ENGLISH))].sort());
    expect(cloud(text).some((u) => u.includes('/waitlist'))).toBe(true);
  });

  it('links only to files and headings that exist, and to every other language', () => {
    for (const [, to] of text.matchAll(/(?:\]\(|href="|main\/)((?:docs\/|README|CHANGELOG|SECURITY|CONTRIBUTING|LICENSE)[^)"\s]*)/g)) {
      const [file, heading] = to!.split('#');
      expect(existsSync(join(ROOT, file!)), to).toBe(true);
      if (!heading) continue;
      const slugs = [...read(file!).matchAll(/^#+ (.+)$/gm)].map((m) => m[1]!.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-'));
      expect(slugs, to).toContain(heading);
    }
    for (const other of LANGS.filter((l) => l !== lang)) expect(text).toContain(`(README.${other}.md)`);
  });
});
