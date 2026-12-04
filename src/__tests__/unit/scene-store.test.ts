import { describe, it, expect, afterEach } from 'bun:test';
import { mkdtempSync, rmSync, linkSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  resolveSceneDir,
  sanitizeProjectId,
  saveSceneToStore,
  loadSceneFromStore,
  listSceneProjects,
} from '../../utils/scene-store.js';
import { handleToolCall } from '../../tools/handlers.js';

const origDir = process.env.PINEPAPER_SCENE_DIR;
const origProject = process.env.PINEPAPER_SCENE_PROJECT;
const tmpDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pp-scenes-'));
  tmpDirs.push(dir);
  process.env.PINEPAPER_SCENE_DIR = dir;
  return dir;
}

afterEach(() => {
  if (origDir === undefined) delete process.env.PINEPAPER_SCENE_DIR;
  else process.env.PINEPAPER_SCENE_DIR = origDir;
  if (origProject === undefined) delete process.env.PINEPAPER_SCENE_PROJECT;
  else process.env.PINEPAPER_SCENE_PROJECT = origProject;
  while (tmpDirs.length) {
    const d = tmpDirs.pop()!;
    rmSync(d, { recursive: true, force: true });
  }
});

describe('persistent PINEPAPER_SCENE_DIR store (Item #6)', () => {
  it('refuses an id it would have to change, and empty or traversal-only ids', () => {
    // Was rewritten to "hero-banner-..-test" before the review of #96 (finding 12): an id is now used as given or refused.
    const r = sanitizeProjectId('hero/banner .. test');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('"hero-banner-..-test"');
    expect(sanitizeProjectId('hero-banner-..-test')).toEqual({ ok: true, slug: 'hero-banner-..-test' });
    expect(sanitizeProjectId('../..').ok).toBe(false);
    expect(sanitizeProjectId('   ').ok).toBe(false);
  });

  it('saves, lists, and loads project documents inside PINEPAPER_SCENE_DIR', async () => {
    const dir = makeTempDir();
    expect(resolveSceneDir()).toBe(dir);

    const docJson = JSON.stringify({ kind: 'pinepaper.project', formatVersion: '1.0.0', items: [] });
    const saved = await saveSceneToStore('campaign-hero', docJson, {
      description: 'Landing page hero animation',
      counts: { items: 4 },
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.entry.projectId).toBe('campaign-hero');

    const listed = await listSceneProjects();
    expect(listed.length).toBe(1);
    expect(listed[0]!.description).toBe('Landing page hero animation');

    const loaded = await loadSceneFromStore('campaign-hero');
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.json).toBe(docJson);
    }

    const missing = await loadSceneFromStore('does-not-exist');
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.notFound).toBe(true);
  });

  it('round-trips via pinepaper_export_scene, listProjects, and pinepaper_import_scene { projectId }', async () => {
    makeTempDir();
    const docJson = JSON.stringify({ kind: 'pinepaper.project', formatVersion: '1.0.0', items: [{ id: 't1' }] });
    let importedStageDoc: string | undefined;

    const mockController = {
      connected: true,
      executeCode: async (code: string, _shot?: boolean, opts?: { stage?: Record<string, string> }) => {
        if (opts?.stage?.projectDoc) {
          importedStageDoc = opts.stage.projectDoc;
          return { success: true, result: { success: true, counts: { items: 1 } } };
        }
        if (code.includes('__ppCustomRelations')) {
          return { success: true, result: [] };
        }
        return {
          success: true,
          result: { success: true, json: docJson, counts: { items: 1 } },
        };
      },
    };

    const saveRes = await handleToolCall(
      'pinepaper_export_scene',
      { projectId: 'cron-daily', description: 'Daily summary card', allowStaleBuild: true },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController as never, staleBuildChecked: true },
    );
    expect(saveRes.isError).toBeFalsy();
    expect((saveRes.content[0] as { text: string }).text).toContain('cron-daily');

    const listRes = await handleToolCall(
      'pinepaper_export_scene',
      { listProjects: true },
      { executeInBrowser: false, executionMode: 'code' },
    );
    const parsedList = JSON.parse((listRes.content[0] as { text: string }).text) as { count: number; projects: Array<{ projectId: string }> };
    expect(parsedList.count).toBe(1);
    expect(parsedList.projects[0]!.projectId).toBe('cron-daily');

    const loadRes = await handleToolCall(
      'pinepaper_import_scene',
      { projectId: 'cron-daily' },
      { executeInBrowser: true, executionMode: 'puppeteer', browserController: mockController as never },
    );
    expect(loadRes.isError).toBeFalsy();
    expect(importedStageDoc).toBe(docJson);
  });
});

describe('scene store file safety (review of #96)', () => {
  it('creates the folder 0700 and files 0600, and does not write through a planted symlink', async () => {
    const { symlinkSync, statSync, writeFileSync, readFileSync, lstatSync } = await import('node:fs');
    const base = makeTempDir();
    const dir = join(base, 'store');
    process.env.PINEPAPER_SCENE_DIR = dir;
    const saved = await saveSceneToStore('first', '{"a":1}');
    expect(saved.ok).toBe(true);
    if (process.platform !== 'win32') {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      expect(statSync(join(dir, 'first.pinepaper.json')).mode & 0o777).toBe(0o600);
    }
    const victim = join(base, 'victim.txt');
    writeFileSync(victim, 'KEEP');
    symlinkSync(victim, join(dir, 'w.pinepaper.json'));
    const again = await saveSceneToStore('w', 'OVERWRITTEN');
    expect(again.ok).toBe(true);
    expect(readFileSync(victim, 'utf-8')).toBe('KEEP');
    expect(lstatSync(join(dir, 'w.pinepaper.json')).isSymbolicLink()).toBe(false);
  });

  it('refuses to read a stored scene that is a symlink', async () => {
    const { symlinkSync, writeFileSync } = await import('node:fs');
    const base = makeTempDir();
    const secret = join(base, 'secret.txt');
    writeFileSync(secret, 'SECRET');
    await saveSceneToStore('seed', '{}');
    symlinkSync(secret, join(base, 'evil.pinepaper.json'));
    const loaded = await loadSceneFromStore('evil');
    expect(loaded.ok).toBe(false);
    if (!loaded.ok) expect(loaded.error).toContain('regular file');
  });
});

describe('two ids that differ only in case (review of #101)', () => {
  // A disk that ignores case (macOS by default, Windows) opens "p1.pinepaper.json" as the file "P1.pinepaper.json".
  // A disk that tells case apart (Linux) does not, so there the alias is simulated with a hard link: two names, ONE file.
  it('refuses a save whose name opens a project saved under the same id in another case, and leaves that file alone', async () => {
    const dir = makeTempDir();
    const first = await saveSceneToStore('Hero', '{"kind":"pinepaper.project","formatVersion":"1","a":1}');
    expect(first.ok).toBe(true);
    try {
      linkSync(join(dir, 'Hero.pinepaper.json'), join(dir, 'hero.pinepaper.json'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    const second = await saveSceneToStore('hero', '{"kind":"pinepaper.project","formatVersion":"1","b":2}');
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.error).toContain('"Hero"');
      expect(second.error).toContain('Nothing was written');
    }
    expect(readFileSync(join(dir, 'Hero.pinepaper.json'), 'utf-8')).toContain('"a":1');
  });

  it('on a disk that tells case apart, "P1" and "p1" are two projects; on a case-insensitive disk, "p1" is refused', async () => {
    const dir = makeTempDir();
    expect((await saveSceneToStore('P1', '{"kind":"pinepaper.project","formatVersion":"1","a":1}')).ok).toBe(true);
    const caseSensitive = !existsSync(join(dir, 'p1.pinepaper.json'));
    const second = await saveSceneToStore('p1', '{"kind":"pinepaper.project","formatVersion":"1","b":2}');
    if (caseSensitive) {
      expect(second.ok).toBe(true);
      expect(readdirSync(dir).filter((n) => n.endsWith('.pinepaper.json')).sort()).toEqual(['P1.pinepaper.json', 'p1.pinepaper.json']);
      const p1 = await loadSceneFromStore('P1');
      expect(p1.ok && p1.json).toContain('"a":1');
    } else {
      expect(second.ok).toBe(false);
      if (!second.ok) expect(second.error).toContain('"P1"');
    }
    // Saving the same id again in the same case is an ordinary overwrite on any disk.
    expect((await saveSceneToStore('P1', '{"kind":"pinepaper.project","formatVersion":"1","c":3}')).ok).toBe(true);
  });
});
