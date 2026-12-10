#!/usr/bin/env bun
/**
 * Sync built-in MIT Agent Skills from `src/skills/catalog.ts` into root
 * `skills/<name>/SKILL.md` and `skills-manifest.json` so file-based installers
 * (`npx skills add pinepaper/mcp-server`, Claude/Cursor/Codex/Gemini plugins)
 * stay in strict lockstep with MCP `skill://<name>/SKILL.md` resources.
 *
 * Usage:
 *   bun scripts/sync-skills-dir.mjs
 *   bun scripts/sync-skills-dir.mjs --check
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLOUD_PRO_SKILLS_CATALOG, getSkillBundle, listSkillsMetadata } from '../src/skills/catalog.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(HERE, '..');
const SKILLS_DIR = join(REPO_ROOT, 'skills');
const MANIFEST_PATH = join(REPO_ROOT, 'skills-manifest.json');
const CHECK_MODE = process.argv.includes('--check');

function computeHash(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex').slice(0, 16);
}

function buildExpected() {
  const metas = [...listSkillsMetadata()].sort((a, b) => a.name.localeCompare(b.name));
  const files = new Map();
  const manifestSkills = {};

  for (const meta of metas) {
    const bundle = getSkillBundle(meta.name);
    if (!bundle) {
      throw new Error(`Missing skill bundle for metadata entry "${meta.name}"`);
    }
    files.set(meta.name, bundle.content);
    manifestSkills[meta.name] = {
      hash: computeHash(bundle.content),
      files: bundle.files.length,
      bytes: Buffer.byteLength(bundle.content, 'utf8'),
    };
  }

  const manifestJson =
    JSON.stringify(
      {
        source: 'pinepaper/mcp-server',
        license: 'MIT',
        cloudCatalog: CLOUD_PRO_SKILLS_CATALOG,
        skills: manifestSkills,
      },
      null,
      2,
    ) + '\n';

  return { files, manifestJson };
}

function runCheck(expected) {
  const errors = [];

  if (!existsSync(SKILLS_DIR)) {
    errors.push('Missing skills/ directory');
  } else {
    const actualDirs = readdirSync(SKILLS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    for (const dirName of actualDirs) {
      if (!expected.files.has(dirName)) {
        errors.push(`Stale skill directory skills/${dirName}/ (not in catalog)`);
      }
    }

    for (const [name, content] of expected.files.entries()) {
      const skillFile = join(SKILLS_DIR, name, 'SKILL.md');
      if (!existsSync(skillFile)) {
        errors.push(`Missing skills/${name}/SKILL.md`);
        continue;
      }
      const actual = readFileSync(skillFile, 'utf8');
      if (actual !== content) {
        errors.push(`Out-of-sync skills/${name}/SKILL.md`);
      }
    }
  }

  if (!existsSync(MANIFEST_PATH)) {
    errors.push('Missing skills-manifest.json');
  } else {
    const actualManifest = readFileSync(MANIFEST_PATH, 'utf8');
    if (actualManifest !== expected.manifestJson) {
      errors.push('Out-of-sync skills-manifest.json');
    }
  }

  if (errors.length > 0) {
    console.error('❌ check:skills failed:\n  - ' + errors.join('\n  - '));
    console.error('Run `bun run sync:skills` to regenerate skills/ and skills-manifest.json.');
    process.exit(1);
  }

  console.log(`✅ check:skills: ${expected.files.size} skills and skills-manifest.json are in sync`);
}

function runSync(expected) {
  mkdirSync(SKILLS_DIR, { recursive: true });

  for (const ent of readdirSync(SKILLS_DIR, { withFileTypes: true })) {
    if (ent.isDirectory() && !expected.files.has(ent.name)) {
      rmSync(join(SKILLS_DIR, ent.name), { recursive: true, force: true });
    }
  }

  for (const [name, content] of expected.files.entries()) {
    const dir = join(SKILLS_DIR, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), content, 'utf8');
  }

  writeFileSync(MANIFEST_PATH, expected.manifestJson, 'utf8');
  console.log(`✅ sync:skills: wrote ${expected.files.size} skills to skills/ and updated skills-manifest.json`);
}

const expected = buildExpected();
if (CHECK_MODE) {
  runCheck(expected);
} else {
  runSync(expected);
}
