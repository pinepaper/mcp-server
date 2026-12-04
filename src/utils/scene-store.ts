/**
 * Persistent scene project store (Item #6 — PINEPAPER_SCENE_DIR).
 *
 * Allows agents across separate sessions or scheduled cron jobs to save and
 * restore full `pinepaper.project` documents by a stable `projectId` without
 * relying on ephemeral export timestamps or manual path handoffs.
 *
 * Path safety: every filesystem access goes through `./fs.js` (capability
 * footprint rule) and every projectId is sanitized and confined inside
 * `resolveSceneDir()`.
 */
import { homedir, tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { env } from './env.js';
import { existsSync, lstat, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from './fs.js';

export interface SceneProjectMeta {
  projectId: string;
  filePath: string;
  bytes: number;
  savedAt: string;
  description?: string;
  counts?: Record<string, unknown>;
}

const SCENE_EXT = '.pinepaper.json';
const META_EXT = '.meta.json';
/** The same bound pinepaper_import_scene puts on a file path. */
const MAX_STORED_BYTES = 200 * 1024 * 1024;

/**
 * Write through a temp file made with owner-only permissions, then rename it over the target. A rename replaces a
 * symlink planted at the target instead of following it, so a write can never land outside the scene folder.
 */
async function writePrivate(target: string, data: string): Promise<void> {
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tmp, data, { encoding: 'utf-8', mode: 0o600, flag: 'wx' });
    await rename(tmp, target);
  } catch (e) {
    await unlink(tmp).catch(() => undefined);
    throw e;
  }
}

/** A stored file is read only when it is a plain file (not a symlink) within the size bound. */
async function readStored(path: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const st = await lstat(path);
  if (st.isSymbolicLink() || !st.isFile()) return { ok: false, error: `Refused ${path}: a stored scene must be a regular file, not a link.` };
  if (st.size > MAX_STORED_BYTES) return { ok: false, error: `${path} is ${(st.size / 1048576).toFixed(0)} MB, over the ${MAX_STORED_BYTES / 1048576} MB limit.` };
  return { ok: true, text: await readFile(path, 'utf-8') };
}

export function resolveSceneDir(): string {
  const configured = env('PINEPAPER_SCENE_DIR');
  if (configured && configured.trim()) return resolve(configured.trim());
  try {
    const home = homedir();
    if (home) return join(home, '.pinepaper', 'scenes');
  } catch { /* fallback below */ }
  return join(tmpdir(), 'pinepaper-scenes');
}

export function sanitizeProjectId(raw: string): { ok: true; slug: string } | { ok: false; error: string } {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 96);
  if (!cleaned) {
    return { ok: false, error: 'projectId must contain at least one ASCII letter or digit (a-z, A-Z, 0-9).' };
  }
  return { ok: true, slug: cleaned };
}

function confinedPaths(projectId: string): { ok: true; slug: string; dir: string; scenePath: string; metaPath: string } | { ok: false; error: string } {
  const parsed = sanitizeProjectId(projectId);
  if (!parsed.ok) return parsed;
  const dir = resolveSceneDir();
  const prefix = dir.endsWith(sep) ? dir : dir + sep;
  const scenePath = resolve(dir, `${parsed.slug}${SCENE_EXT}`);
  const metaPath = resolve(dir, `${parsed.slug}${META_EXT}`);
  if (!scenePath.startsWith(prefix) || !metaPath.startsWith(prefix)) {
    return { ok: false, error: `Refused projectId "${projectId}": resolves outside PINEPAPER_SCENE_DIR.` };
  }
  return { ok: true, slug: parsed.slug, dir, scenePath, metaPath };
}

export async function saveSceneToStore(
  projectId: string,
  json: string,
  meta?: { description?: string; counts?: Record<string, unknown> },
): Promise<{ ok: true; entry: SceneProjectMeta } | { ok: false; error: string }> {
  const paths = confinedPaths(projectId);
  if (!paths.ok) return paths;
  await mkdir(paths.dir, { recursive: true, mode: 0o700 });
  await writePrivate(paths.scenePath, json);
  const entry: SceneProjectMeta = {
    projectId: paths.slug,
    filePath: paths.scenePath,
    bytes: Buffer.byteLength(json, 'utf-8'),
    savedAt: new Date().toISOString(),
    ...(meta?.description ? { description: meta.description } : {}),
    ...(meta?.counts ? { counts: meta.counts } : {}),
  };
  await writePrivate(paths.metaPath, JSON.stringify(entry, null, 2));
  return { ok: true, entry };
}

export async function loadSceneFromStore(
  projectId: string,
): Promise<{ ok: true; filePath: string; json: string; meta?: SceneProjectMeta } | { ok: false; error: string; notFound?: boolean }> {
  const paths = confinedPaths(projectId);
  if (!paths.ok) return paths;
  if (!existsSync(paths.scenePath)) {
    return {
      ok: false,
      notFound: true,
      error: `No saved scene found for projectId "${paths.slug}" in ${paths.dir}. Save one first with pinepaper_export_scene { full: true, projectId: "${paths.slug}" }.`,
    };
  }
  const read = await readStored(paths.scenePath);
  if (!read.ok) return read;
  const json = read.text;
  let meta: SceneProjectMeta | undefined;
  if (existsSync(paths.metaPath)) {
    try {
      const m = await readStored(paths.metaPath);
      if (m.ok) meta = JSON.parse(m.text) as SceneProjectMeta;
    } catch { /* optional */ }
  }
  return { ok: true, filePath: paths.scenePath, json, meta };
}

export async function listSceneProjects(): Promise<SceneProjectMeta[]> {
  const dir = resolveSceneDir();
  if (!existsSync(dir)) return [];
  const names = await readdir(dir);
  const out: SceneProjectMeta[] = [];
  for (const name of names) {
    if (!name.endsWith(SCENE_EXT)) continue;
    const slug = name.slice(0, -SCENE_EXT.length);
    const scenePath = join(dir, name);
    const metaPath = join(dir, `${slug}${META_EXT}`);
    if (existsSync(metaPath)) {
      try {
        const m = await readStored(metaPath);
        if (!m.ok) throw new Error(m.error);
        const meta = JSON.parse(m.text) as SceneProjectMeta;
        out.push({ ...meta, projectId: slug, filePath: scenePath });
        continue;
      } catch { /* fall through to stat */ }
    }
    try {
      const st = await stat(scenePath);
      out.push({
        projectId: slug,
        filePath: scenePath,
        bytes: st.size,
        savedAt: st.mtime.toISOString(),
      });
    } catch { /* skip unreadable */ }
  }
  out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  return out;
}
