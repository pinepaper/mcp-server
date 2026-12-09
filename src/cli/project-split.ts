/**
 * P1 Split-File Project Layout for clean PR reviews and modular Git diffs.
 *
 * Splits a canonical `pinepaper.project` document into deterministic files:
 *   - `project.pp.json`            manifest, metadata, and channel/component/track index
 *   - `channels/<channel>.pp.json`   per-channel files (pretty-printed Paper JSON, etc.)
 *   - `components/<slug>.pp.json`    reusable component definitions
 *   - `tracks/<slug>.pp.json`        animationConfig keyframe tracks
 *
 * Bundling reconstructs the exact original document and produces byte-identical
 * output to `serializeCanonicalProject(doc)`.
 */

import { dirname, isAbsolute, join, resolve } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from '../utils/fs.js';
import {
  SNAPSHOT_CHANNELS,
  type CanonicalSerializeOptions,
  serializeCanonicalProject,
} from './canonical-ir.js';
import { confineManifestPath } from './safe-path.js';

export const SPLIT_MANIFEST_KIND = 'pinepaper.split-project';
export const SPLIT_MANIFEST_VERSION = '1.0.0';

export type PaperStorageFormat = 'json-string' | 'string' | 'object' | 'null';

export interface SplitProjectManifest {
  kind: typeof SPLIT_MANIFEST_KIND;
  splitVersion: string;
  meta: Record<string, unknown>;
  paperFormat: PaperStorageFormat;
  componentsLocation: 'sceneData' | 'animationConfig' | null;
  tracksLocation: 'animationConfig' | null;
  channels: Record<string, string>;
  nullChannels: string[];
  components: Record<string, string>;
  tracks: Record<string, string>;
}

export interface SplitProjectResult {
  manifest: SplitProjectManifest;
  files: Record<string, string>;
  canonicalJson: string;
}

export interface BundledProjectResult {
  canonicalJson: string;
  doc: Record<string, unknown>;
  fileCount: number;
  manifest: SplitProjectManifest;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function sanitizeSlug(raw: string, used: Set<string>): string {
  const base =
    raw
      .replace(/[^A-Za-z0-9._-]+/g, '_')
      .replace(/^[._-]+|[._-]+$/g, '') || 'item';
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

function validateRelativeAssetPath(relPath: string, label: string): string {
  if (typeof relPath !== 'string' || !relPath.trim()) {
    throw new Error(`Invalid empty ${label} path in split project manifest.`);
  }
  if (relPath.includes('\0') || relPath.includes('\\') || isAbsolute(relPath)) {
    throw new Error(`Unsafe ${label} path "${relPath}" in split project manifest.`);
  }
  const parts = relPath.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) {
    throw new Error(`Path traversal rejected for ${label}: "${relPath}".`);
  }
  return parts.join('/');
}

function formatJson(value: unknown, indent = 2): string {
  return `${JSON.stringify(value, null, indent)}\n`;
}

/**
 * Split a PinePaper project document (or canonical JSON) into deterministic
 * multi-file chunks keyed by relative POSIX path.
 */
export function splitCanonicalProject(
  doc: unknown,
  opts: CanonicalSerializeOptions = {},
): SplitProjectResult {
  const canonicalJson = serializeCanonicalProject(doc, opts);
  const canonDoc = JSON.parse(canonicalJson) as Record<string, unknown>;
  const snapshot = isPlainObject(canonDoc.snapshot)
    ? (canonDoc.snapshot as Record<string, unknown>)
    : {};

  const meta: Record<string, unknown> = {};
  for (const key of Object.keys(canonDoc).sort()) {
    if (key !== 'snapshot') meta[key] = canonDoc[key];
  }

  const rawFiles: Record<string, string> = {};
  const channels: Record<string, string> = {};
  const nullChannels: string[] = [];
  const components: Record<string, string> = {};
  const tracks: Record<string, string> = {};

  let paperFormat: PaperStorageFormat = 'null';
  let componentsLocation: SplitProjectManifest['componentsLocation'] = null;
  let tracksLocation: SplitProjectManifest['tracksLocation'] = null;

  // Determine where components & keyframeTracks live so diffs live in dedicated files
  const sceneDataObj = isPlainObject(snapshot.sceneData) ? { ...snapshot.sceneData } : null;
  const animCfgObj = isPlainObject(snapshot.animationConfig) ? { ...snapshot.animationConfig } : null;

  let componentsMap: Record<string, unknown> | null = null;
  if (sceneDataObj && isPlainObject(sceneDataObj.components)) {
    componentsLocation = 'sceneData';
    componentsMap = sceneDataObj.components as Record<string, unknown>;
    delete sceneDataObj.components;
  } else if (animCfgObj && isPlainObject(animCfgObj.components)) {
    componentsLocation = 'animationConfig';
    componentsMap = animCfgObj.components as Record<string, unknown>;
    delete animCfgObj.components;
  }

  let tracksMap: Record<string, unknown> | null = null;
  if (animCfgObj && isPlainObject(animCfgObj.keyframeTracks)) {
    tracksLocation = 'animationConfig';
    tracksMap = animCfgObj.keyframeTracks as Record<string, unknown>;
    delete animCfgObj.keyframeTracks;
  }

  if (componentsMap) {
    const usedSlugs = new Set<string>();
    for (const compKey of Object.keys(componentsMap).sort()) {
      const slug = sanitizeSlug(compKey, usedSlugs);
      const rel = `components/${slug}.pp.json`;
      components[compKey] = rel;
      rawFiles[rel] = formatJson(componentsMap[compKey]);
    }
  }

  if (tracksMap) {
    const usedSlugs = new Set<string>();
    for (const trackKey of Object.keys(tracksMap).sort()) {
      const slug = sanitizeSlug(trackKey, usedSlugs);
      const rel = `tracks/${slug}.pp.json`;
      tracks[trackKey] = rel;
      rawFiles[rel] = formatJson(tracksMap[trackKey]);
    }
  }

  for (const ch of SNAPSHOT_CHANNELS) {
    const val = ch === 'sceneData' && sceneDataObj
      ? sceneDataObj
      : ch === 'animationConfig' && animCfgObj
        ? animCfgObj
        : snapshot[ch];

    if (ch === 'paper') {
      if (val === null || val === undefined) {
        paperFormat = 'null';
        nullChannels.push('paper');
        continue;
      }
      const rel = 'channels/paper.pp.json';
      channels.paper = rel;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            const parsedPaper = JSON.parse(val);
            paperFormat = 'json-string';
            rawFiles[rel] = formatJson(parsedPaper);
            continue;
          } catch {
            // Fall through to raw string wrapper
          }
        }
        paperFormat = 'string';
        rawFiles[rel] = formatJson({ __rawPaperString: val });
      } else {
        paperFormat = 'object';
        rawFiles[rel] = formatJson(val);
      }
      continue;
    }

    if (val === null || val === undefined) {
      nullChannels.push(ch);
      continue;
    }

    const rel = `channels/${ch}.pp.json`;
    channels[ch] = rel;
    rawFiles[rel] = formatJson(val);
  }

  const manifest: SplitProjectManifest = {
    kind: SPLIT_MANIFEST_KIND,
    splitVersion: SPLIT_MANIFEST_VERSION,
    meta,
    paperFormat,
    componentsLocation,
    tracksLocation,
    channels,
    nullChannels: nullChannels.sort(),
    components,
    tracks,
  };

  rawFiles['project.pp.json'] = formatJson(manifest);

  const files: Record<string, string> = {};
  for (const relPath of Object.keys(rawFiles).sort()) {
    files[relPath] = rawFiles[relPath];
  }

  return { manifest, files, canonicalJson };
}

/** Write all split project files under `outDir`, rejecting any escape outside `outDir`. */
export function writeSplitProject(outDir: string, split: SplitProjectResult): string[] {
  const root = resolve(outDir);
  mkdirSync(root, { recursive: true });
  const written: string[] = [];

  for (const rel of Object.keys(split.files).sort()) {
    const safeRel = validateRelativeAssetPath(rel, 'split file');
    const confined = confineManifestPath(root, safeRel, 'split file');
    if (!confined.ok) {
      throw new Error(confined.error);
    }
    const targetPath = join(root, safeRel);
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, split.files[rel], 'utf-8');
    written.push(targetPath);
  }

  return written;
}

/** Reassemble a split project directory (or in-memory file map) into Canonical Scene IR. */
export function bundleSplitProject(
  dirOrFiles: string | Record<string, string>,
  opts: CanonicalSerializeOptions = {},
): BundledProjectResult {
  const isMemoryMap = typeof dirOrFiles !== 'string';
  const baseDir = typeof dirOrFiles === 'string' ? resolve(dirOrFiles) : '';
  let fileCount = 0;

  const readJson = (relPath: string, label: string): unknown => {
    const safeRel = validateRelativeAssetPath(relPath, label);
    let raw: string;
    if (isMemoryMap) {
      if (!(safeRel in dirOrFiles)) {
        throw new Error(`Missing ${label} "${safeRel}" in split project bundle.`);
      }
      raw = dirOrFiles[safeRel];
    } else {
      const confined = confineManifestPath(baseDir, safeRel, label);
      if (!confined.ok) {
        throw new Error(confined.error);
      }
      if (!existsSync(confined.path)) {
        throw new Error(`Missing ${label} "${safeRel}" at ${confined.path}.`);
      }
      raw = readFileSync(confined.path, 'utf-8');
    }
    fileCount += 1;
    try {
      return JSON.parse(raw);
    } catch (e) {
      throw new Error(`Invalid JSON in ${label} "${safeRel}": ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const manifestRaw = readJson('project.pp.json', 'project manifest');
  if (!isPlainObject(manifestRaw) || manifestRaw.kind !== SPLIT_MANIFEST_KIND) {
    throw new Error(`project.pp.json must declare "kind": "${SPLIT_MANIFEST_KIND}".`);
  }

  const manifest = manifestRaw as unknown as SplitProjectManifest;
  const channelsMap = isPlainObject(manifest.channels) ? manifest.channels : {};
  const snapshot: Record<string, unknown> = {};

  for (const ch of SNAPSHOT_CHANNELS) {
    if (ch in channelsMap) {
      const chVal = readJson(String(channelsMap[ch]), `channel "${ch}"`);
      if (ch === 'paper') {
        if (manifest.paperFormat === 'json-string') {
          snapshot.paper = JSON.stringify(chVal);
        } else if (
          manifest.paperFormat === 'string'
          && isPlainObject(chVal)
          && typeof chVal.__rawPaperString === 'string'
        ) {
          snapshot.paper = chVal.__rawPaperString;
        } else {
          snapshot.paper = chVal;
        }
      } else {
        snapshot[ch] = chVal;
      }
    } else {
      snapshot[ch] = null;
    }
  }

  const componentsIdx = isPlainObject(manifest.components) ? manifest.components : {};
  if (Object.keys(componentsIdx).length > 0 && manifest.componentsLocation) {
    const restoredComponents: Record<string, unknown> = {};
    for (const key of Object.keys(componentsIdx).sort()) {
      restoredComponents[key] = readJson(String(componentsIdx[key]), `component "${key}"`);
    }
    const targetKey = manifest.componentsLocation;
    const targetObj = isPlainObject(snapshot[targetKey])
      ? (snapshot[targetKey] as Record<string, unknown>)
      : {};
    targetObj.components = restoredComponents;
    snapshot[targetKey] = targetObj;
  }

  const tracksIdx = isPlainObject(manifest.tracks) ? manifest.tracks : {};
  if (Object.keys(tracksIdx).length > 0 && manifest.tracksLocation === 'animationConfig') {
    const restoredTracks: Record<string, unknown> = {};
    for (const key of Object.keys(tracksIdx).sort()) {
      restoredTracks[key] = readJson(String(tracksIdx[key]), `track "${key}"`);
    }
    const animObj = isPlainObject(snapshot.animationConfig)
      ? (snapshot.animationConfig as Record<string, unknown>)
      : {};
    animObj.keyframeTracks = restoredTracks;
    snapshot.animationConfig = animObj;
  }

  const meta = isPlainObject(manifest.meta) ? manifest.meta : {};
  const reconstructed: Record<string, unknown> = {
    ...meta,
    snapshot,
  };

  const canonicalJson = serializeCanonicalProject(reconstructed, opts);
  const canonicalDoc = JSON.parse(canonicalJson) as Record<string, unknown>;

  return {
    canonicalJson,
    doc: canonicalDoc,
    fileCount,
    manifest,
  };
}
