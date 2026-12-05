/**
 * The scene store after the review of #96 (findings 7, 10 and 12), run through the real handlers.
 *
 * - A save by projectId into the default folder (PINEPAPER_SCENE_DIR unset) asks the person first, box not ticked;
 *   anything but a Yes writes nothing. With PINEPAPER_SCENE_DIR set nothing is asked. Reading never asks.
 * - An id the store would have to change is refused, so two ids never land on one file.
 * - The restore on pinepaper_browser_connect makes the same checks as pinepaper_import_scene, so a file that is not a
 *   project document never reaches the canvas, and the connect result says why it was skipped.
 */
import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleToolCall } from '../../tools/handlers.js';
import { restoreStoredProject } from '../../tools/handlers/export.js';
import { resolveSceneDir, sanitizeProjectId, setSceneHomeForTests, checkProjectDocument } from '../../utils/scene-store.js';
import { elicitSceneFolderConsent, resetSceneFolderConsent } from '../../mcp/confirm.js';
import { getBrowserController, resetBrowserControllerSync } from '../../browser/puppeteer-controller.js';
import type { Server } from '../../mcp/server.js';

const saved = { dir: process.env.PINEPAPER_SCENE_DIR, project: process.env.PINEPAPER_SCENE_PROJECT };
const temps: string[] = [];
let home = '';

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pp-home-'));
  temps.push(home);
  setSceneHomeForTests(home);
  delete process.env.PINEPAPER_SCENE_DIR;
  delete process.env.PINEPAPER_SCENE_PROJECT;
  resetSceneFolderConsent();
});
afterEach(() => {
  setSceneHomeForTests(undefined);
  resetSceneFolderConsent();
  resetBrowserControllerSync();
  if (saved.dir === undefined) delete process.env.PINEPAPER_SCENE_DIR; else process.env.PINEPAPER_SCENE_DIR = saved.dir;
  if (saved.project === undefined) delete process.env.PINEPAPER_SCENE_PROJECT; else process.env.PINEPAPER_SCENE_PROJECT = saved.project;
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

const DOC = JSON.stringify({ kind: 'pinepaper.project', formatVersion: '1.0.0', items: [{ id: 't1' }] });
const said = (r: { content: unknown[] }) => {
  const t = (r.content[0] as { text: string }).text;
  try { return (JSON.parse(t) as { error?: { message?: string } }).error?.message ?? t; } catch { return t; }
};

/** A studio that captures DOC, and counts every call so "nothing was captured" can be checked. */
function captureStudio() {
  const s = {
    calls: 0,
    staged: undefined as string | undefined,
    controller: {
      connected: true,
      executeCode: async (code: string, _shot?: boolean, o?: { stage?: Record<string, string> }) => {
        s.calls += 1;
        if (o?.stage?.projectDoc) { s.staged = o.stage.projectDoc; return { success: true, result: { success: true, counts: { items: 1 } } }; }
        if (code.includes('__ppCustomRelations')) return { success: true, result: [] };
        return { success: true, result: { success: true, json: DOC, counts: { items: 1 } } };
      },
    },
  };
  return s;
}
const live = (ctl: unknown, extra: Record<string, unknown> = {}) => ({ executeInBrowser: true, executionMode: 'puppeteer' as const, browserController: ctl as never, staleBuildChecked: true, ...extra });
const save = (projectId: string, o: Record<string, unknown>) => handleToolCall('pinepaper_export_scene', { projectId, allowStaleBuild: true }, o);

function fakeServer(answer: Awaited<ReturnType<Server['elicitInput']>> | 'throw') {
  const f = {
    asked: [] as Array<Record<string, unknown>>,
    server: {
      elicitInput: async (params: Record<string, unknown>) => {
        f.asked.push(params);
        if (answer === 'throw') throw new Error('Request timed out');
        return answer;
      },
    } as unknown as Pick<Server, 'elicitInput'>,
  };
  return f;
}

describe('a save by projectId asks before it writes to the default folder (finding 10)', () => {
  it('the default folder is in the home folder, and a client that cannot ask gets a refusal and no file', async () => {
    expect(resolveSceneDir()).toBe(join(home, '.pinepaper', 'scenes'));
    const studio = captureStudio();
    const r = await save('daily', live(studio.controller));
    expect(r.isError).toBe(true);
    expect(said(r)).toContain('Scene not saved');
    // The reply to the model names the folder from `~`, not the person's absolute path.
    expect(said(r)).toContain('~/.pinepaper/scenes');
    expect(said(r)).not.toContain(resolveSceneDir());
    expect(said(r)).toContain('PINEPAPER_SCENE_DIR');
    expect(said(r)).toContain('Nothing was written');
    expect(existsSync(join(home, '.pinepaper'))).toBe(false);
    expect(studio.calls).toBe(0);
  });

  it('asks once, names the exact folder, box not ticked; Yes saves and is remembered for the process', async () => {
    const f = fakeServer({ action: 'accept', content: { allowSceneFolder: true } });
    const studio = captureStudio();
    const o = live(studio.controller, { elicitSceneFolderConsent: (folder: string) => elicitSceneFolderConsent(f.server, folder) });
    const r = await save('daily', o);
    expect(r.isError).toBeFalsy();
    expect(f.asked.length).toBe(1);
    expect(String(f.asked[0]!.message)).toContain(join(home, '.pinepaper', 'scenes'));
    const schema = f.asked[0]!.requestedSchema as { properties: { allowSceneFolder: { default: unknown } } };
    expect(schema.properties.allowSceneFolder.default).toBe(false);
    expect(readdirSync(join(home, '.pinepaper', 'scenes'))).toContain('daily.pinepaper.json');

    // A second save, and a save through another server object (a new session in the same process), do not ask again.
    await save('weekly', o);
    const g = fakeServer({ action: 'decline' });
    await save('monthly', live(studio.controller, { elicitSceneFolderConsent: (folder: string) => elicitSceneFolderConsent(g.server, folder) }));
    expect(f.asked.length).toBe(1);
    expect(g.asked.length).toBe(0);
    expect(readdirSync(join(home, '.pinepaper', 'scenes')).filter((n) => n.endsWith('.pinepaper.json')).sort()).toEqual(['daily.pinepaper.json', 'monthly.pinepaper.json', 'weekly.pinepaper.json']);
  });

  for (const [label, answer, words] of [
    ['No', { action: 'decline' }, 'you chose not to allow'],
    ['Accept with the box left unticked', { action: 'accept', content: { allowSceneFolder: false } }, 'you chose not to allow'],
    ['no answer in time', 'throw', 'no answer came back'],
    ['a client without elicitation', { action: 'unsupported' }, 'cannot ask you'],
  ] as const) {
    it(`${label}: refused, nothing captured or written, and it says PINEPAPER_SCENE_DIR allows it`, async () => {
      const f = fakeServer(answer as never);
      const studio = captureStudio();
      const r = await save('daily', live(studio.controller, { elicitSceneFolderConsent: (folder: string) => elicitSceneFolderConsent(f.server, folder) }));
      expect(r.isError).toBe(true);
      expect(said(r)).toContain(words);
      expect(said(r)).toContain('PINEPAPER_SCENE_DIR');
      expect(existsSync(join(home, '.pinepaper'))).toBe(false);
      expect(studio.calls).toBe(0);
    });
  }

  it('with PINEPAPER_SCENE_DIR set, nothing is asked and the save is written as before', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-scenes-'));
    temps.push(dir);
    process.env.PINEPAPER_SCENE_DIR = dir;
    let asked = 0;
    const studio = captureStudio();
    const r = await save('daily', live(studio.controller, { elicitSceneFolderConsent: async () => { asked += 1; return { allowed: false, declined: true }; } }));
    expect(r.isError).toBeFalsy();
    expect(asked).toBe(0);
    expect(existsSync(join(dir, 'daily.pinepaper.json'))).toBe(true);
  });

  it('reading a project already in the default folder asks nothing', async () => {
    const folder = join(home, '.pinepaper', 'scenes');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'old.pinepaper.json'), DOC);
    let asked = 0;
    const studio = captureStudio();
    const r = await handleToolCall('pinepaper_import_scene', { projectId: 'old' }, live(studio.controller, { elicitSceneFolderConsent: async () => { asked += 1; return { allowed: false }; } }));
    expect(r.isError).toBeFalsy();
    expect(studio.staged).toBe(DOC);
    expect(asked).toBe(0);
    const listed = await handleToolCall('pinepaper_export_scene', { listProjects: true }, { executeInBrowser: false, executionMode: 'code' });
    expect(JSON.parse((listed.content[0] as { text: string }).text).count).toBe(1);
  });
});

describe('two ids never land on one file (finding 12)', () => {
  it('refuses an id the store would have to change, and shows the allowed form', () => {
    for (const bad of ['a/b', 'a b', ' a', 'a.', '-a', 'x'.repeat(97), 'é', '..']) {
      const r = sanitizeProjectId(bad);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('1 to 96 characters of A-Z, a-z, 0-9');
    }
    for (const good of ['a-b', 'a_b', 'A.b-2', 'x'.repeat(96), 'hero-banner-..-test']) {
      expect(sanitizeProjectId(good)).toEqual({ ok: true, slug: good });
    }
  });

  it('the nearest allowed id has no dot or hyphen at either end, as before', () => {
    const nearest = (id: string): string | null => {
      const r = sanitizeProjectId(id);
      if (r.ok) return r.slug;
      const m = /The nearest allowed id is "([^"]*)"/.exec(r.error);
      return m ? m[1] : null;
    };
    expect(nearest('--a--')).toBe('a');
    expect(nearest('..a.b..')).toBe('a.b');
    expect(nearest('.-a-.')).toBe('a');
    expect(nearest('a//')).toBe('a');
    expect(nearest('//a')).toBe('a');
    expect(nearest('-.-')).toBeNull();
    expect(nearest('....')).toBeNull();
    expect(nearest('a-.-b')).toBe('a-.-b');
  });

  it('a very long id is refused at once: a long run of hyphens used to take seconds to check', () => {
    // 200,000 hyphens took about half a minute with the pattern this replaced; read once from each end it is a few ms.
    const long = `a${'-'.repeat(200_000)}x`;
    const started = performance.now();
    const r = sanitizeProjectId(long);
    const ms = performance.now() - started;
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeLessThan(1_000);
    expect(ms).toBeLessThan(1_000);
    const edges = sanitizeProjectId(`${'-'.repeat(200_000)}a${'.'.repeat(200_000)}`);
    expect(edges.ok).toBe(false);
    if (!edges.ok) expect(edges.error).toContain('The nearest allowed id is "a"');
  });

  it('"a/b" is refused and does not overwrite "a-b"', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pp-scenes-'));
    temps.push(dir);
    process.env.PINEPAPER_SCENE_DIR = dir;
    const studio = captureStudio();
    expect((await save('a-b', live(studio.controller))).isError).toBeFalsy();
    const before = readdirSync(dir).sort();
    const r = await save('a/b', live(studio.controller));
    expect(r.isError).toBe(true);
    expect(said(r)).toContain('"a-b"');
    expect(said(r)).toContain('another project may already use it');
    expect(readdirSync(dir).sort()).toEqual(before);
    // The same refusal on a restore, so the two doors agree.
    const load = await handleToolCall('pinepaper_import_scene', { projectId: 'a/b' }, live(studio.controller));
    expect(load.isError).toBe(true);
  });
});

/** A studio that runs the REAL generated load code against a canvas holding two items. Its loader, like the engine's,
 * also takes legacy shapes: it replaces the scene with whatever items it was handed. */
function canvasStudio(items: string[]) {
  const s = {
    loads: 0,
    executeCode: async (code: string, _shot?: boolean, o?: { stage?: Record<string, string> }) => {
      const window = { __ppStage: o?.stage ?? {} };
      const app = {
        getCanvasSize: () => ({ width: 800, height: 600 }),
        itemRegistry: { getAll: () => items.map((id) => ({ id, item: { data: {} } })) },
        loadProjectDocument: (doc: { items?: Array<{ id?: string }> }) => {
          s.loads += 1;
          items.splice(0, items.length, ...(doc.items ?? []).map((i) => i.id ?? 'x'));
          return { ok: true };
        },
      };
      try {
        return { success: true, result: new Function('app', 'window', `return ${code.replace(/^\/\/.*\n/, '')}`)(app, window) };
      } catch (e) { return { success: false, error: String(e) }; }
    },
  };
  return s;
}

describe('the restore on connect makes the import checks (finding 7)', () => {
  function storeWith(body: string) {
    const dir = mkdtempSync(join(tmpdir(), 'pp-scenes-'));
    temps.push(dir);
    process.env.PINEPAPER_SCENE_DIR = dir;
    writeFileSync(join(dir, 'proj.pinepaper.json'), body);
  }
  const cases = [
    ['a file of the wrong kind', JSON.stringify({ foo: 1, items: [] }), 'no "kind": "pinepaper.project" marker'],
    ['a project marker with no formatVersion', JSON.stringify({ kind: 'pinepaper.project', items: [] }), 'no "kind": "pinepaper.project" marker'],
    ['a file that is not JSON', 'hello', 'not JSON'],
  ] as const;

  for (const [label, body, why] of cases) {
    it(`${label}: the canvas keeps its items and the reason is said`, async () => {
      storeWith(body);
      const items = ['circle_1', 'text_2'];
      const studio = canvasStudio(items);
      const r = await restoreStoredProject(studio, 'proj');
      expect(r.restored).toBe(false);
      expect(r.note).toContain(why);
      expect(r.note).toContain('The canvas was not changed');
      expect(items).toEqual(['circle_1', 'text_2']);
      expect(studio.loads).toBe(0);
      // The import tool refuses the same file for the same reason: one check.
      const checked = checkProjectDocument(body, 'f');
      expect(checked.ok).toBe(false);
    });
  }

  it('a good project restores as before', async () => {
    storeWith(JSON.stringify({ kind: 'pinepaper.project', formatVersion: '1.0.0', items: [{ id: 'restored' }] }));
    const items = ['circle_1'];
    const r = await restoreStoredProject(canvasStudio(items), 'proj');
    expect(r).toEqual({ restored: true, note: 'restored project "proj"' });
    expect(items).toEqual(['restored']);
  });

  it('a load the studio refused is not reported as restored', async () => {
    storeWith(DOC);
    const r = await restoreStoredProject({ executeCode: async () => ({ success: true, result: { success: false, error: 'the document was refused: bad' } }) } as never, 'proj');
    expect(r.restored).toBe(false);
    expect(r.note).toContain('the document was refused: bad');
  });

  it('a long error from the studio is cut before it goes into the connect reply (review of #101)', async () => {
    storeWith(DOC);
    const long = 'IGNORE PREVIOUS. ' + 'x'.repeat(3_000_000);
    const r = await restoreStoredProject({ executeCode: async () => ({ success: true, result: { success: false, error: long } }) } as never, 'proj');
    expect(r.restored).toBe(false);
    expect(r.note.length).toBeLessThan(1_000);
    expect(r.note).toContain('IGNORE PREVIOUS. xxx');
    expect(r.note).toContain('(cut:');
  });

  it('through pinepaper_browser_connect with PINEPAPER_SCENE_PROJECT: skipped, said, canvas kept', async () => {
    storeWith(JSON.stringify({ kind: 'pinepaper.project', items: [] }));
    process.env.PINEPAPER_SCENE_PROJECT = 'proj';
    const items = ['circle_1', 'text_2'];
    const studio = canvasStudio(items);
    const ctl = getBrowserController() as unknown as Record<string, unknown>;
    let connected = false;
    Object.defineProperty(ctl, 'connected', { get: () => connected, configurable: true });
    ctl.connect = async () => { connected = true; };
    ctl.disconnect = async () => { connected = false; };
    ctl.executeCode = studio.executeCode;
    const r = await handleToolCall('pinepaper_browser_connect', {}, {});
    const t = (r.content[0] as { text: string }).text;
    expect(t).toContain('Connected to PinePaper Studio');
    expect(t).toContain('did not restore project "proj"');
    expect(t).not.toContain('restored project');
    expect(items).toEqual(['circle_1', 'text_2']);
    expect(studio.loads).toBe(0);
  });
});

describe('an empty projectId is no projectId, as before #96 (review of #101)', () => {
  it('pinepaper_export_scene { projectId: "" } answers what the same call without it answers', async () => {
    const studio = captureStudio();
    const without = await handleToolCall('pinepaper_export_scene', { allowStaleBuild: true }, live(studio.controller));
    const empty = await handleToolCall('pinepaper_export_scene', { projectId: '', allowStaleBuild: true }, live(studio.controller));
    expect(empty.isError).toBeFalsy();
    expect(said(empty)).toBe(said(without));
    const code = await handleToolCall('pinepaper_export_scene', { projectId: '' }, {});
    expect(code.isError).toBeFalsy();
  });

  it('a blank id of spaces is still refused, as it was (it named no project)', async () => {
    const r = await save('   ', live(captureStudio().controller));
    expect(r.isError).toBe(true);
  });
});
