#!/usr/bin/env bun
/**
 * What a guide, a skill or a tool description sends a reader to has to be there:
 *   - every `pinepaper_*` tool it names is a tool this server has,
 *   - every `pinepaper://` guide address it gives opens,
 *   - every link from one page of the repository to another leads to a file,
 *   - and no text tells a model to fetch an SVG because drawing is too hard.
 *
 * `bun scripts/check-doc-references.mjs` prints what is wrong and exits 1. The unit test runs the same functions.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Names that are not tools, each with the reason it may appear. */
const NOT_TOOLS = new Set([
  'pinepaper_example_tool', // CONTRIBUTING.md: the name of the tool the reader is about to write
]);

/** The changelog says what older versions had, so it may name tools that are gone. */
const HISTORY = new Set(['CHANGELOG.md']);

export function toolNamesIn(text) {
  return [...new Set([...text.matchAll(/(?<![\w/.-])pinepaper_[a-z0-9_]*[a-z0-9](?![\w*{]|\.(?:json|js|ts|md)\b)/g)].map((m) => m[0]))];
}

export function unknownTools(text, known) {
  return toolNamesIn(text).filter((n) => !known.has(n) && !NOT_TOOLS.has(n));
}

/** Guide addresses in a text; `docs/{a,b}` counts as each of them. */
export function guideUrisIn(text) {
  const out = new Set();
  for (const m of text.matchAll(/pinepaper:\/\/(docs|examples)\/(\{[^}]+\}|[A-Za-z0-9-]+(?:\/[A-Za-z-]+)?)/g)) {
    const names = m[2].startsWith('{') ? m[2].slice(1, -1).split(/[,|]/) : [m[2]];
    for (const n of names) if (/^[A-Za-z0-9/-]+$/.test(n.trim())) out.add(`pinepaper://${m[1]}/${n.trim()}`);
  }
  return [...out];
}

/** Relative links in a Markdown file that lead to nothing. */
export function brokenLinks(file, root = ROOT) {
  const text = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  const out = [];
  const targets = [
    ...[...text.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)].map((m) => m[1]),
    ...[...text.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]),
  ];
  for (const t of targets) {
    if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(t)) continue;
    const path = decodeURIComponent(t.split(/[?#]/)[0]);
    if (!existsSync(path.startsWith('/') ? join(root, path) : join(dirname(file), path))) out.push(t);
  }
  return out;
}

/** Sentences that turn a model away from drawing. A person, an animal or an object is the model's to draw. */
export const TURNS_AWAY_FROM_DRAWING = [
  /\b(?:do not|don't|never|avoid)\b[^.\n]{0,40}\bdraw(?:ing)?\b[^.\n]{0,30}\bpaths?\b/i,
  /\b(?:do not|don't|never)\s+attempt\b[^.\n]*\b(?:draw|character|illustration)/i,
  /\btoo\s+(?:complex|hard|difficult|detailed)\s+to\s+draw\b/i,
  /\btime-consuming\s+to\s+draw\b/i,
  /\b(?:instead of|rather than)\s+drawing\b[^.\n]*\b(?:paths?|operations|cat|witch|person|character|animal)\b/i,
  /\bavoid\s+(?:manual|hand-drawn)\s+SVG\b/i,
  /\bRECOMMENDED FOR COMPLEX CHARACTERS\b/i,
  /\bSVG imports? for recognizable objects\b/i,
  /\b(?:characters?|animals?|people|illustrations?|vehicles?|cars?)\b[^.\n]{0,50}(?:→|->|:)\s*`?pinepaper_(?:search_assets|import_svg|import_asset)\b/i,
  /pinepaper_import_svg\s+instead\b/i,
];

export function turnsAwayFromDrawing(text) {
  return text.split('\n').filter((line) => TURNS_AWAY_FROM_DRAWING.some((re) => re.test(line))).map((l) => l.trim());
}

function markdownUnder(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'node_modules' || n.startsWith('.') ? [] : markdownUnder(p);
    return n.endsWith('.md') ? [p] : [];
  });
}

/** The pages a reader or an agent opens in the repository. */
export function repoPages(root = ROOT) {
  return [
    ...readdirSync(root).filter((n) => n.endsWith('.md')).map((n) => join(root, n)),
    ...markdownUnder(join(root, 'docs')),
    ...markdownUnder(join(root, 'skills')),
  ];
}

/** Everything this server hands a model as text, with where it is. */
export async function servedTexts() {
  const { PINEPAPER_TOOLS, AI_AGENT_GUIDE } = await import('../src/tools/definitions.js');
  const { COMPACT_DESCRIPTIONS } = await import('../src/tools/compact-descriptions.js');
  const { MINIMAL_DESCRIPTIONS } = await import('../src/tools/minimal-descriptions.js');
  const { SERVER_INFO, RESOURCES, RESOURCE_CONTENTS, readGuide } = await import('../src/index.js');
  const { listSkillResources, readSkillResource } = await import('../src/skills/catalog.js');
  const { PROMPTS, getPromptMessages } = await import('../src/prompts/index.js');
  const { DRAW_DESCRIPTIONS, DRAW_EDIT_WHEN, DRAW_SAVE_SCENE, drawInstructions } = await import('../src/draw/instructions.js');
  const { serverInstructions } = await import('../src/tools/server-instructions.js');
  const { TOOLKIT_PROFILES_LIST } = await import('../src/tools/toolkits.js');
  const lane = await import('../src/tools/lane.js');
  const entries = (o, tag) => Object.entries(o ?? {}).map(([n, t]) => ({ where: `${tag}:${n}`, text: String(t) }));
  const describe = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
  return {
    tools: new Set(PINEPAPER_TOOLS.map((t) => t.name)),
    uris: RESOURCES.map((r) => String(r.uri)),
    readGuide,
    texts: [
      { where: 'SERVER_INFO.description', text: String(SERVER_INFO.description) },
      { where: 'agent guide', text: AI_AGENT_GUIDE },
      // A copy of its own, kept in step by hand: registries and the desktop app show it.
      { where: 'manifest.json', text: readFileSync(join(ROOT, 'manifest.json'), 'utf8') },
      ...Object.entries(RESOURCE_CONTENTS).map(([where, text]) => ({ where, text })),
      ...RESOURCES.map((r) => ({ where: `listed ${r.uri}`, text: `${r.name}\n${r.description}` })),
      // The inputs too: a parameter's description is read as closely as the tool's.
      ...PINEPAPER_TOOLS.map((t) => ({ where: t.name, text: `${t.description}\n${JSON.stringify(t.inputSchema)}` })),
      ...entries(COMPACT_DESCRIPTIONS, 'compact'),
      ...entries(MINIMAL_DESCRIPTIONS, 'minimal'),
      ...entries(DRAW_DESCRIPTIONS, 'draw'),
      ...entries(DRAW_EDIT_WHEN, 'draw-edit'),
      { where: 'draw:export_scene', text: DRAW_SAVE_SCENE.description },
      { where: 'draw instructions', text: drawInstructions() },
      ...TOOLKIT_PROFILES_LIST.map((p) => ({ where: `instructions:${p}`, text: serverInstructions(p) })),
      ...Object.entries(lane).filter(([, v]) => typeof v === 'string' || (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Set))).map(([n, v]) => ({ where: `lane:${n}`, text: describe(v) })),
      ...listSkillResources().map((r) => ({ where: r.uri, text: readSkillResource(r.uri)?.text ?? '' })),
      ...PROMPTS.flatMap((p) => {
        try { return getPromptMessages(p.name, {}).messages.map((m, i) => ({ where: `prompt:${p.name}#${i}`, text: m.content.text })); } catch { return []; }
      }),
    ],
  };
}

export async function problems() {
  const { tools, uris, texts, readGuide } = await servedTexts();
  const pages = repoPages();
  const out = [];
  const opens = (u) => uris.includes(u) || (readGuide ? readGuide(u) !== undefined : false);
  for (const { where, text } of [...texts, ...pages.map((p) => ({ where: relative(ROOT, p), text: readFileSync(p, 'utf8') }))]) {
    if (!HISTORY.has(where)) for (const n of unknownTools(text, tools)) out.push(`${where}: names ${n}, which is not a tool`);
    for (const u of guideUrisIn(text)) if (!opens(u)) out.push(`${where}: gives ${u}, which does not open`);
    for (const l of turnsAwayFromDrawing(text)) out.push(`${where}: turns a model away from drawing: ${l.slice(0, 140)}`);
  }
  for (const p of pages) for (const l of brokenLinks(p)) out.push(`${relative(ROOT, p)}: links to ${l}, which is not there`);
  return out;
}

if (import.meta.main) {
  const found = await problems();
  if (found.length) {
    console.error(found.join('\n'));
    console.error(`\n${found.length} reference(s) lead nowhere, or turn a model away from drawing.`);
    process.exit(1);
  }
  console.log('docs: every tool, guide and link they name is there.');
  process.exit(0);
}
