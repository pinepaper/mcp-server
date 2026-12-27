/**
 * Guards against version drift across the codebase.
 *
 * Pre-1.5.6: package.json said 1.5.5, src/index.ts hardcoded 1.5.4,
 * diagnostic_report's serverSection hardcoded 1.5.1. Three sources, three
 * values. This test makes sure every version-emitting site stays pinned to
 * SERVER_VERSION (which itself reads package.json at runtime).
 */

import { describe, it, expect } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_VERSION } from '../../version.js';
import { getSkillBundle, listSkillsMetadata } from '../../skills/catalog.js';

const REPO_ROOT = join(import.meta.dir, '..', '..', '..');

describe('SERVER_VERSION — single source of truth', () => {
  it('matches package.json version exactly', () => {
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf-8')) as { version: string };
    expect(SERVER_VERSION).toBe(pkg.version);
  });

  it('is a semver string', () => {
    expect(SERVER_VERSION).toMatch(/^\d+\.\d+\.\d+(?:-[\w.]+)?$/);
  });

  it('manifest.json version matches package.json', () => {
    // manifest.json carries its own version field and is NOT reachable from
    // SERVER_VERSION (it's data, not code), so `npm version` doesn't touch it.
    // It silently sat at 1.6.4 through the whole 1.6.5 release — the manifest
    // is what MCP directory listings show, so the drift is user-visible.
    // check:manifest only compares tools[], which is why nothing caught it.
    const manifest = JSON.parse(
      readFileSync(join(REPO_ROOT, 'manifest.json'), 'utf-8')
    ) as { version: string };
    expect(manifest.version).toBe(SERVER_VERSION);
  });

  it('distribution plugin and registry manifests match SERVER_VERSION', () => {
    const manifestPaths = [
      'server.json',
      'plugin.json',
      'gemini-extension.json',
      '.claude-plugin/plugin.json',
      '.cursor-plugin/plugin.json',
      '.codex-plugin/plugin.json',
    ];
    for (const rel of manifestPaths) {
      const parsed = JSON.parse(readFileSync(join(REPO_ROOT, rel), 'utf-8')) as {
        version: string;
        packages?: Array<{ version?: string }>;
        remotes?: Array<{ type?: string; url?: string }>;
      };
      expect(parsed.version).toBe(SERVER_VERSION);
      if (rel === 'server.json') {
        expect(parsed.packages?.[0]?.version).toBe(SERVER_VERSION);
        // The hosted server is listed at the address where sign-in works, not the keys-only one.
        expect(parsed.remotes).toEqual([{ type: 'streamable-http', url: 'https://cloud.pinepaper.studio/mcp/v1' }]);
      }
    }
  });

  it('skills-manifest.json and on-disk skills/<name>/SKILL.md match catalog.ts', () => {
    const expectedNames = listSkillsMetadata().map((s) => s.name).sort();
    const manifest = JSON.parse(
      readFileSync(join(REPO_ROOT, 'skills-manifest.json'), 'utf-8')
    ) as { source: string; license: string; skills: Record<string, { hash: string; files: number; bytes: number }> };
    expect(manifest.source).toBe('pinepaper/mcp-server');
    expect(manifest.license).toBe('MIT');
    expect(Object.keys(manifest.skills).sort()).toEqual(expectedNames);
    for (const name of expectedNames) {
      const skillMd = join(REPO_ROOT, 'skills', name, 'SKILL.md');
      expect(existsSync(skillMd)).toBe(true);
      const bundle = getSkillBundle(name);
      expect(bundle).not.toBeNull();
      expect(readFileSync(skillMd, 'utf8')).toBe(bundle!.content);
    }
  });

  it('no source file hardcodes a different version string', () => {
    // Scan the version-emitting entry files for any quoted
    // semver literal that doesn't match SERVER_VERSION. These files MUST NOT
    // contain a quoted semver of their own — every version they emit has to
    // come from SERVER_VERSION (which reads package.json). cli.ts is included
    // because it surfaces a version via --version and the startup banner; it
    // was the site missed by the original 1.5.6 single-sourcing pass (it used
    // a bare `const VERSION = '1.5.1'`, which the old near-a-"version:"-key
    // heuristic never caught).
    const filesToScan = [
      'src/cli.ts',
      'src/index.ts',
      'src/tools/handlers.ts',
    ];
    const versionLiteralRe = /['"](\d+\.\d+\.\d+(?:-[\w.]+)?)['"]/g;
    for (const rel of filesToScan) {
      const content = readFileSync(join(REPO_ROOT, rel), 'utf-8');
      let match;
      while ((match = versionLiteralRe.exec(content)) !== null) {
        const literal = match[1];
        if (literal !== SERVER_VERSION) {
          throw new Error(`Hardcoded version literal "${literal}" in ${rel} drifts from SERVER_VERSION "${SERVER_VERSION}". Use SERVER_VERSION instead.`);
        }
      }
    }
  });
});

describe('serverInfo tells builds apart', () => {
  it('reports <version>+<sha> when the build is known, and stays valid semver', async () => {
    const { SERVER_VERSION, SERVER_BUILD, SERVER_VERSION_WITH_BUILD } = await import('../../version.js');
    if (SERVER_BUILD) {
      expect(SERVER_VERSION_WITH_BUILD).toBe(`${SERVER_VERSION}+${SERVER_BUILD}`);
      expect(SERVER_VERSION_WITH_BUILD).toMatch(/^\d+\.\d+\.\d+(?:-[\w.]+)?\+[0-9a-f]{7}(?:\.dirty)?$/);
    } else {
      expect(SERVER_VERSION_WITH_BUILD).toBe(SERVER_VERSION);
    }
  });
});
