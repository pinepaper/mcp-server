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
import { existsSync, mkdir, readFile, readdir, stat, writeFile } from './fs.js';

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
  await mkdir(paths.dir, { recursive: true });
  await writeFile(paths.scenePath, json, 'utf-8');
  const entry: SceneProjectMeta = {
    projectId: paths.slug,
    filePath: paths.scenePath,
    bytes: Buffer.byteLength(json, 'utf-8'),
    savedAt: new Date().toISOString(),
    ...(meta?.description ? { description: meta.description } : {}),
    ...(meta?.counts ? { counts: meta.counts } : {}),
  };
  await writeFile(paths.metaPath, JSON.stringify(entry, null, 2), 'utf-8');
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
  const json = await readFile(paths.scenePath, 'utf-8');
  let meta: SceneProjectMeta | undefined;
  if (existsSync(paths.metaPath)) {
    try { meta = JSON.parse(await readFile(paths.metaPath, 'utf-8')) as SceneProjectMeta; } catch { /* optional */ }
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
        const meta = JSON.parse(await readFile(metaPath, 'utf-8')) as SceneProjectMeta;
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
