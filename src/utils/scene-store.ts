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
import { basename, join, resolve, sep } from 'node:path';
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
/** The bound on a project document, from a path or from the store (pinepaper_import_scene and the restore on connect). */
export const MAX_PROJECT_BYTES = 200 * 1024 * 1024;
const MAX_STORED_BYTES = MAX_PROJECT_BYTES;
/** The longest projectId. */
export const MAX_PROJECT_ID_LENGTH = 96;

/**
 * The one check every restore makes before a project document reaches the canvas: within the size bound, JSON, and
 * the document a full export writes (`kind: "pinepaper.project"` with a string `formatVersion`). The engine's loader
 * also takes legacy shapes (a bare snapshot, raw Paper JSON), so anything else could load as an empty scene and wipe
 * the canvas. `source` names the file in the message.
 */
export function checkProjectDocument(
  text: string,
  source: string,
): { ok: true; doc: Record<string, unknown> } | { ok: false; reason: 'too_large' | 'not_json' | 'not_project'; error: string } {
  const bytes = Buffer.byteLength(text, 'utf-8');
  if (bytes > MAX_PROJECT_BYTES) {
    return { ok: false, reason: 'too_large', error: `${source} is ${(bytes / 1048576).toFixed(0)} MB, over the ${MAX_PROJECT_BYTES / 1048576} MB import limit.` };
  }
  let doc: { kind?: unknown; formatVersion?: unknown } | null;
  try { doc = JSON.parse(text); } catch {
    return { ok: false, reason: 'not_json', error: `${source} is not a PinePaper scene file (not JSON). Save one with pinepaper_export_scene { full: true }.` };
  }
  if (!doc || typeof doc !== 'object' || doc.kind !== 'pinepaper.project' || typeof doc.formatVersion !== 'string') {
    return { ok: false, reason: 'not_project', error: `${source} is not a PinePaper scene file (no "kind": "pinepaper.project" marker). Nothing was changed. Save one with pinepaper_export_scene { full: true }.` };
  }
  return { ok: true, doc: doc as Record<string, unknown> };
}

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
  if (st.isSymbolicLink() || !st.isFile()) return { ok: false, error: `Refused ${scenePathForReply(path)}: a stored scene must be a regular file, not a link.` };
  if (st.size > MAX_STORED_BYTES) return { ok: false, error: `${scenePathForReply(path)} is ${(st.size / 1048576).toFixed(0)} MB, over the ${MAX_STORED_BYTES / 1048576} MB limit.` };
  return { ok: true, text: await readFile(path, 'utf-8') };
}

/** True when the person who runs the server chose the scene folder (PINEPAPER_SCENE_DIR); saves then need no ask. */
export function sceneDirConfigured(): boolean {
  return Boolean((env('PINEPAPER_SCENE_DIR') || '').trim());
}

/** Tests only: the home folder the default scene folder is made in (the runtime may not re-read HOME). */
let homeForTests: string | undefined;
export function setSceneHomeForTests(dir: string | undefined): void { homeForTests = dir; }

/**
 * A scene-store path as a reply to the model gives it: `~/…` when it is under the home folder, else the file's or
 * folder's own name. An absolute path names the person's own folders (often their user name). Only the consent
 * question put to the PERSON names the full folder; nothing a caller does needs the path (a project is reopened by
 * its projectId).
 */
export function scenePathForReply(p: string): string {
  let home: string | undefined;
  try { home = homeForTests ?? homedir(); } catch { home = undefined; }
  if (home) {
    const h = resolve(home);
    if (p === h) return '~';
    if (p.startsWith(h + sep)) return `~/${p.slice(h.length + 1).split(sep).join('/')}`;
  }
  return basename(p) || p;
}

export function resolveSceneDir(): string {
  const configured = env('PINEPAPER_SCENE_DIR');
  if (configured && configured.trim()) return resolve(configured.trim());
  try {
    const home = homeForTests ?? homedir();
    if (home) return join(home, '.pinepaper', 'scenes');
  } catch { /* fallback below */ }
  return join(tmpdir(), 'pinepaper-scenes');
}

/**
 * `s` without the dots and hyphens at its two ends, read once from each end. This was a pattern
 * (`/^[.-]+|[.-]+$/g`) that tries its second half again from every position: on an id of 40,000 hyphens and a
 * letter it took more than a second, and four times as long for each doubling. An id comes from the caller, so
 * its length is not ours to trust.
 */
function trimDotsAndHyphens(s: string): string {
  const isEdge = (code: number): boolean => code === 0x2e || code === 0x2d; // "." or "-"
  let start = 0;
  let end = s.length;
  while (start < end && isEdge(s.charCodeAt(start))) start += 1;
  while (end > start && isEdge(s.charCodeAt(end - 1))) end -= 1;
  return s.slice(start, end);
}

/**
 * A projectId is used AS the file name, so it must already be in the allowed form: 1 to 96 characters, only ASCII
 * letters, digits, dot, underscore and hyphen, not starting or ending with a dot or hyphen. An id that would have to be
 * changed is refused, never rewritten: "a/b" and "a-b" once both became "a-b", and two names cut at 96 characters
 * became one, so one project silently overwrote another. An id in the allowed form is used exactly as given.
 */
export function sanitizeProjectId(raw: string): { ok: true; slug: string } | { ok: false; error: string } {
  const given = String(raw ?? '');
  const cleaned = trimDotsAndHyphens(given.trim().replace(/[^a-zA-Z0-9._-]+/g, '-'))
    .slice(0, MAX_PROJECT_ID_LENGTH);
  if (cleaned && cleaned === given) return { ok: true, slug: cleaned };
  const form = `A projectId is used as the file name, so it must be 1 to ${MAX_PROJECT_ID_LENGTH} characters of A-Z, a-z, 0-9, dot (.), underscore (_) and hyphen (-), not starting or ending with a dot or hyphen, for example "campaign-hero_v2".`;
  const nearest = cleaned && cleaned !== given ? ` The nearest allowed id is "${cleaned}"; another project may already use it, so check before saving under it.` : '';
  return { ok: false, error: `Refused projectId ${JSON.stringify(given.length > 120 ? given.slice(0, 120) + '...' : given)}: ${form}${nearest} Nothing was read or written.` };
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

/**
 * The id of a project already saved whose name differs from `slug` only in case, when this disk opens both names as
 * ONE file (macOS and Windows ignore case by default: "Hero" and "hero" are the same file there). Saving would
 * overwrite that project. On a disk that tells case apart the two names are two files and nothing is returned, so
 * "P1" and "p1" stay two projects there, as before. Judged by the file (same device and inode), not by the names.
 */
async function caseTwin(dir: string, slug: string, scenePath: string): Promise<string | undefined> {
  if (!existsSync(dir)) return undefined;
  let target: { dev: number; ino: number };
  try { target = await lstat(scenePath); } catch { return undefined; }
  const want = `${slug}${SCENE_EXT}`.toLowerCase();
  for (const name of await readdir(dir)) {
    if (name === `${slug}${SCENE_EXT}` || name.toLowerCase() !== want) continue;
    try {
      const st = await lstat(join(dir, name));
      if (st.dev === target.dev && st.ino === target.ino) return name.slice(0, -SCENE_EXT.length);
    } catch { /* gone meanwhile */ }
  }
  return undefined;
}

export async function saveSceneToStore(
  projectId: string,
  json: string,
  meta?: { description?: string; counts?: Record<string, unknown> },
): Promise<{ ok: true; entry: SceneProjectMeta } | { ok: false; error: string }> {
  const paths = confinedPaths(projectId);
  if (!paths.ok) return paths;
  const twin = await caseTwin(paths.dir, paths.slug, paths.scenePath);
  if (twin) {
    return {
      ok: false,
      error: `Refused projectId "${paths.slug}": this disk does not tell upper and lower case apart, and the project "${twin}" is saved under that name, so saving would overwrite it. Nothing was written. Save under "${twin}" to replace it, or choose another id.`,
    };
  }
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
      error: `No saved scene found for projectId "${paths.slug}" in ${scenePathForReply(paths.dir)}. Save one first with pinepaper_export_scene { full: true, projectId: "${paths.slug}" }.`,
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
