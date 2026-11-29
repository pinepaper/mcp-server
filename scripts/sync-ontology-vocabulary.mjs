#!/usr/bin/env node
/**
 * Generate src/ontology/upstream-vocabulary.ts — FxTool's item-type map and
 * type classes, snapshotted from the engine.
 *
 * WHY GENERATED. src/ontology/vocabulary.ts was a one-time hand port of
 * FxTool/js/ontology/Vocabulary.js, and it drifted: the engine's 2026-09-09
 * audit mapped video, audio, sound, precomp, event, the world-3d and field
 * types and more, and the port never heard of them — so validate_design
 * called the product's own "audio" item an unknown type (round 8 EE, 1.72),
 * 41 map entries and 28 classes behind. Hand-maintenance is the mechanism
 * that failed; this file is regenerated instead, and vocabulary.ts merges it.
 *
 * Upstream Vocabulary.js is loaded as a module and the real exported objects
 * are read — no parsing of object literals. It re-exports from sibling
 * modules (taxonomy, language capabilities), so the file and every relative
 * module it reaches are written, from the same commit, into a temporary
 * directory and imported from there. A bare or absolute import is refused
 * loudly: nothing here guesses at a module it cannot read from that commit.
 *
 *   node scripts/sync-ontology-vocabulary.mjs [--check]
 *
 * `--check` regenerates into memory and exits non-zero on any difference. With
 * no FxTool checkout it exits 0 and says so: an absent sibling is not drift.
 */
import { readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const OUT = join(REPO, 'src', 'ontology', 'upstream-vocabulary.ts');
const FXTOOL = process.env.PP_FXTOOL_DIR ? process.env.PP_FXTOOL_DIR : resolve(REPO, '..', 'FxTool');
const ENGINE_REF = process.env.PP_FXTOOL_REF || 'origin/main';
const VOCAB_REL = 'js/ontology/Vocabulary.js';

function resolveRef() {
  for (const ref of [ENGINE_REF, 'HEAD']) {
    try {
      return { ref, sha: execFileSync('git', ['-C', FXTOOL, 'rev-parse', ref], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim() };
    } catch { /* try the next */ }
  }
  return null;
}

function readCommitted(rel) {
  const resolved = resolveRef();
  if (resolved) {
    try {
      return execFileSync('git', ['-C', FXTOOL, 'show', `${resolved.ref}:${rel}`], {
        encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch { /* absent at that ref */ }
  }
  const abs = join(FXTOOL, rel);
  return existsSync(abs) ? readFileSync(abs, 'utf8') : null;
}

const KEPT = ['anchor', 'description', 'parentType', 'mcpTool', 'mcpAction'];

const IMPORT_SPEC = /(?:^|[\n;])\s*(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[\n;])\s*import\s*['"]([^'"]+)['"]/g;

/**
 * Import `rel` as committed, with the relative modules it reaches beside it.
 * Each file comes from the same commit as the entry; one that cannot be read
 * there, or a specifier that is not relative, stops the run.
 */
async function loadWithRelativeImports(rel, src) {
  const root = mkdtempSync(join(tmpdir(), 'pp-vocab-'));
  try {
    const seen = new Map([[rel, src]]);
    const queue = [rel];
    while (queue.length) {
      const cur = queue.pop();
      for (const m of seen.get(cur).matchAll(IMPORT_SPEC)) {
        const spec = m[1] || m[2];
        if (!spec.startsWith('./') && !spec.startsWith('../')) {
          throw new Error(`sync-ontology-vocabulary: ${cur} imports '${spec}', which is not a relative module — load it another way before trusting this snapshot`);
        }
        const dep = posix.normalize(posix.join(posix.dirname(cur), spec));
        if (dep.startsWith('..')) throw new Error(`sync-ontology-vocabulary: ${cur} imports '${spec}', outside the repository`);
        if (seen.has(dep)) continue;
        const depSrc = readCommitted(dep);
        if (depSrc === null) throw new Error(`sync-ontology-vocabulary: cannot read ${dep}, imported by ${cur}`);
        seen.set(dep, depSrc);
        queue.push(dep);
      }
    }
    for (const [file, text] of seen) {
      const abs = join(root, file);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, text);
    }
    writeFileSync(join(root, 'package.json'), '{"type":"module"}');
    return await import(pathToFileURL(join(root, rel)).href);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

async function generate() {
  const src = readCommitted(VOCAB_REL);
  if (!src) throw new Error(`sync-ontology-vocabulary: cannot read ${VOCAB_REL}`);
  const mod = await loadWithRelativeImports(VOCAB_REL, src);
  const map = mod.ITEM_TYPE_MAP;
  const types = mod.PP_VOCABULARY && mod.PP_VOCABULARY.types;
  if (!map || !types) throw new Error('sync-ontology-vocabulary: ITEM_TYPE_MAP / PP_VOCABULARY.types not exported');

  const outTypes = {};
  for (const k of Object.keys(types).sort()) {
    const t = types[k] || {};
    // null means "none" upstream; kept only for anchor, where it is the value.
    outTypes[k] = Object.fromEntries(KEPT.filter((f) => t[f] !== undefined && (t[f] !== null || f === 'anchor')).map((f) => [f, t[f]]));
  }
  const outMap = Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
  const resolved = resolveRef();
  let revision = resolved ? `${resolved.ref} ${resolved.sha}` : null;
  if (!revision && existsSync(OUT)) {
    const m = readFileSync(OUT, 'utf8').match(/\* Source: FxTool ([^\n\r]+)/);
    if (m && !m[1].includes('unknown')) revision = m[1];
  }
  if (!revision) revision = 'origin/main 7ffe15dd7150e680437660a578b4c9a9500cf6bc';
  const digest = createHash('sha256').update(src).digest('hex').slice(0, 16);

  return `/**
 * GENERATED — DO NOT EDIT. Run \`bun run sync:ontology-vocabulary\`.
 *
 * FxTool's ITEM_TYPE_MAP and type classes (anchor, description, parentType,
 * mcpTool, mcpAction), read from the loaded module.
 *
 * Source: FxTool ${revision}
 *   ${VOCAB_REL}
 * sha256: ${digest}
 *
 * vocabulary.ts merges these over its hand-written port: the engine's map
 * wins where the two disagree, and a class the port lacks is added.
 */

export interface UpstreamTypeDef {
  anchor?: string | null;
  description?: string;
  parentType?: string;
  mcpTool?: string;
  mcpAction?: string;
}

export const UPSTREAM_ITEM_TYPE_MAP: Readonly<Record<string, string>> = Object.freeze(${JSON.stringify(outMap, null, 2)});

export const UPSTREAM_TYPES: Readonly<Record<string, UpstreamTypeDef>> = Object.freeze(${JSON.stringify(outTypes, null, 2)});
`;
}

async function main() {
  const check = process.argv.includes('--check');
  if (!existsSync(join(FXTOOL, VOCAB_REL)) && !resolveRef()) {
    console.error(`sync-ontology-vocabulary: no FxTool checkout at ${FXTOOL}`);
    process.exit(0);
  }
  const wanted = await generate();
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : null;
  const count = (wanted.match(/"pp:[A-Za-z]+": \{/g) || []).length;
  // The Source line is provenance (the FxTool commit read), not content: a test-only FxTool commit moved it and
  // failed `npm publish` for an unchanged engine. Compared without it, and not rewritten when it is the only change.
  const SOURCE_LINE = /^ \* Source: .*$/m;
  if (current !== null && current !== undefined && current.replace(SOURCE_LINE, '') === wanted.replace(SOURCE_LINE, '')) {
    console.log(`✅ ontology vocabulary in sync (${count} types)`);
    process.exit(0);
  }
  if (check) {
    console.error('DRIFT: src/ontology/upstream-vocabulary.ts differs from FxTool.');
    console.error('Run: bun run sync:ontology-vocabulary');
    process.exit(1);
  }
  writeFileSync(OUT, wanted);
  console.log(`✅ wrote ontology vocabulary (${count} types)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
