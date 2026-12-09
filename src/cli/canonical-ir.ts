/**
 * Canonical Deterministic Scene IR, validation, and content-addressed asset lock
 * verification — mirrors `FxTool/js/core/ProjectDocument.js` (`pinepaper.project`).
 */

import { readFileSync } from '../utils/fs.js';

export const PROJECT_FORMAT_VERSION = '1.0.0';
export const PROJECT_DOCUMENT_KIND = 'pinepaper.project';
export const ASSET_LOCK_KIND = 'pinepaper.asset-lock';
export const ASSET_LOCK_VERSION = '1.0.0';
export const EXACT_NUMBER_PRECISION = 17;
export const NUMBERS_EXACT = 'exact';

export const SNAPSHOT_CHANNELS = Object.freeze([
  'paper',
  'animationConfig',
  'mapRegionColors',
  'connectorData',
  'riggingData',
  'characterBindings',
  'relationData',
  'sceneData',
  'filterData',
  'comments',
] as const);

export interface CanonicalSerializeOptions {
  engineVersion?: string;
  schemaVersion?: string;
  keepVolatile?: boolean;
  floatPrecision?: number | null;
  canonicalizeEmbeddedPaper?: boolean;
  indent?: number;
}

export interface AssetLockFont {
  family: string;
  hash: string;
}

export interface AssetLockEntry {
  kind: string;
  uri: string;
  hash: string;
  inline: boolean;
}

export interface AssetLockManifest {
  kind: typeof ASSET_LOCK_KIND;
  lockVersion: typeof ASSET_LOCK_VERSION;
  schemaVersion: string;
  engineVersion: string;
  fonts: AssetLockFont[];
  assets: AssetLockEntry[];
}

export interface CanonicalValidationResult {
  valid: boolean;
  isCanonical: boolean;
  errors: string[];
  warnings: string[];
  formatVersion: string | null;
  schemaVersion: string | null;
  engineVersion: string | null;
}

export interface AssetLockDiff {
  missingFonts: string[];
  extraFonts: string[];
  missingAssets: AssetLockEntry[];
  extraAssets: AssetLockEntry[];
  hashMismatches: Array<{
    kind: string;
    uri: string;
    expectedHash: string;
    actualHash: string;
  }>;
  schemaVersionMismatch: { expected: string; actual: string } | null;
  engineVersionMismatch: { expected: string; actual: string } | null;
}

export interface AssetLockVerificationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  actual: AssetLockManifest;
  diff: AssetLockDiff;
}

const DEFAULT_VOLATILE_KEYS = new Set([
  'updatedAt',
  'createdAt',
  'savedAt',
  'sessionId',
  'lastModified',
  'dirty',
  'renderTimestamp',
  'nonce',
  '_runtimeId',
]);

const ASSET_KEY_HINTS = new Set([
  'source',
  'src',
  'url',
  'imageUrl',
  'audioUrl',
  'videoUrl',
  'svgUrl',
  'assetUri',
  'href',
  'fontUrl',
]);

function majorOf(v: unknown): number {
  const n = Number.parseInt(String(v).split('.')[0], 10);
  return Number.isFinite(n) ? n : 0;
}

function unserializedOf(snapshot: Record<string, unknown> | null | undefined): Array<{ kind: string; id: string }> {
  const animCfg = snapshot?.animationConfig as Record<string, unknown> | null | undefined;
  const list = animCfg?.unserialized;
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (u): u is { kind: 'renderHook' | 'frameCallback'; id: string } =>
        Boolean(u)
        && typeof u === 'object'
        && typeof (u as { id?: unknown }).id === 'string'
        && ((u as { kind?: unknown }).kind === 'renderHook' || (u as { kind?: unknown }).kind === 'frameCallback'),
    )
    .map((u) => ({ kind: u.kind, id: u.id }));
}

function extractCanvas(snapshot: Record<string, unknown> | null | undefined): {
  width: unknown;
  height: unknown;
  preset: unknown;
} | null {
  const animCfg = snapshot?.animationConfig as Record<string, unknown> | null | undefined;
  const cs = animCfg?.canvasSize as Record<string, unknown> | null | undefined;
  if (!cs || !cs.width || !cs.height) return null;
  return { width: cs.width, height: cs.height, preset: cs.preset ?? null };
}

function pickChannels(snapshot: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const ch of SNAPSHOT_CHANNELS) {
    out[ch] = snapshot[ch] ?? null;
  }
  return out;
}

export function migrateSnapshot(snapshot: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const ch of SNAPSHOT_CHANNELS) {
    out[ch] = snapshot && ch in snapshot ? snapshot[ch] : null;
  }
  return out;
}

function wrapProject(
  snapshot: Record<string, unknown>,
  meta: Record<string, unknown> = {},
): Record<string, unknown> {
  const doc: Record<string, unknown> = {
    kind: PROJECT_DOCUMENT_KIND,
    formatVersion: PROJECT_FORMAT_VERSION,
    id: meta.id ?? null,
    name: meta.name ?? 'Untitled',
    createdAt: meta.createdAt ?? null,
    updatedAt: meta.updatedAt ?? null,
    engineVersion: meta.engineVersion ?? null,
    ...(meta.numbers === NUMBERS_EXACT ? { numbers: NUMBERS_EXACT } : {}),
    canvas: extractCanvas(snapshot),
    thumbnail: meta.thumbnail ?? null,
    assetIds: Array.isArray(meta.assetIds) ? meta.assetIds.slice() : [],
    unserialized: unserializedOf(snapshot),
    snapshot: pickChannels(snapshot),
  };
  return doc;
}

function unwrapProject(doc: unknown): {
  snapshot: Record<string, unknown>;
  meta: Record<string, unknown>;
  formatVersion: string | null;
} {
  if (typeof doc === 'string') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(doc);
    } catch {
      return { snapshot: migrateSnapshot({ paper: doc }), meta: {}, formatVersion: null };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { snapshot: migrateSnapshot({ paper: doc }), meta: {}, formatVersion: null };
    }
    return unwrapProject(parsed);
  }
  if (!doc || typeof doc !== 'object') {
    throw new TypeError('unwrapProject: expected an object or JSON string');
  }

  const obj = doc as Record<string, unknown>;
  if (obj.kind === PROJECT_DOCUMENT_KIND || (obj.snapshot && typeof obj.snapshot === 'object')) {
    const snap = (obj.snapshot && typeof obj.snapshot === 'object' ? obj.snapshot : {}) as Record<string, unknown>;
    return {
      snapshot: migrateSnapshot(snap),
      meta: {
        id: obj.id ?? null,
        name: obj.name ?? 'Untitled',
        createdAt: obj.createdAt ?? null,
        updatedAt: obj.updatedAt ?? null,
        engineVersion: obj.engineVersion ?? null,
        schemaVersion: obj.schemaVersion ?? null,
        canvas: obj.canvas ?? null,
        thumbnail: obj.thumbnail ?? null,
        assetIds: Array.isArray(obj.assetIds) ? obj.assetIds.slice() : [],
        unserialized: Array.isArray(obj.unserialized)
          ? obj.unserialized.map((u) => ({ ...(u as Record<string, unknown>) }))
          : unserializedOf(snap),
      },
      formatVersion: typeof obj.formatVersion === 'string' ? obj.formatVersion : null,
    };
  }

  return { snapshot: migrateSnapshot(obj), meta: {}, formatVersion: null };
}

function normalizeNumber(val: number, floatPrecision: number | null | undefined): number | null {
  if (!Number.isFinite(val)) return null;
  const zeroFixed = Object.is(val, -0) ? 0 : val;
  if (typeof floatPrecision === 'number' && Number.isInteger(floatPrecision) && floatPrecision >= 0 && floatPrecision <= 15) {
    const rounded = Number(zeroFixed.toFixed(floatPrecision));
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  return zeroFixed;
}

function canonicalizeValue(
  value: unknown,
  opts: {
    keepVolatile: boolean;
    volatileKeys: Set<string>;
    floatPrecision: number | null;
    canonicalizeEmbeddedPaper: boolean;
  },
): unknown {
  if (value === null || value === undefined) return value === undefined ? undefined : null;
  if (typeof value === 'number') return normalizeNumber(value, opts.floatPrecision);
  if (typeof value === 'boolean' || typeof value === 'string') return value;

  if (Array.isArray(value)) {
    return value.map((item) => {
      const c = canonicalizeValue(item, opts);
      return c === undefined ? null : c;
    });
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      if (!opts.keepVolatile && opts.volatileKeys.has(k)) continue;
      if (k === 'paper' && opts.canonicalizeEmbeddedPaper && typeof obj[k] === 'string') {
        const paperStr = obj[k] as string;
        const trimmed = paperStr.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            const parsedPaper = JSON.parse(paperStr);
            out[k] = JSON.stringify(canonicalizeValue(parsedPaper, opts));
            continue;
          } catch {
            // Keep opaque string when non-JSON
          }
        }
      }
      const next = canonicalizeValue(obj[k], opts);
      if (next !== undefined) out[k] = next;
    }
    return out;
  }

  return undefined;
}

/**
 * Serialize a PinePaper project document (or bare snapshot) into deterministic,
 * Git-diff-friendly Canonical Scene IR JSON (exact parity with ProjectDocument.js).
 */
export function serializeCanonicalProject(doc: unknown, opts: CanonicalSerializeOptions = {}): string {
  let envelope: Record<string, unknown>;
  let formatVersion = PROJECT_FORMAT_VERSION;

  if (typeof doc === 'string') {
    const unwrapped = unwrapProject(doc);
    const sourceMeta = unwrapped.meta;
    if (unwrapped.formatVersion) formatVersion = unwrapped.formatVersion;
    envelope = wrapProject(unwrapped.snapshot, {
      ...sourceMeta,
      engineVersion: opts.engineVersion ?? sourceMeta.engineVersion ?? '0.6.0-beta',
      numbers: NUMBERS_EXACT,
    });
  } else if (doc && typeof doc === 'object') {
    const obj = doc as Record<string, unknown>;
    if (obj.kind === PROJECT_DOCUMENT_KIND || obj.snapshot) {
      formatVersion = typeof obj.formatVersion === 'string' && obj.formatVersion ? obj.formatVersion : PROJECT_FORMAT_VERSION;
      const snap = migrateSnapshot((obj.snapshot && typeof obj.snapshot === 'object' ? obj.snapshot : {}) as Record<string, unknown>);
      envelope = wrapProject(snap, {
        id: obj.id ?? null,
        name: obj.name ?? 'Untitled',
        createdAt: obj.createdAt ?? null,
        updatedAt: obj.updatedAt ?? null,
        thumbnail: obj.thumbnail ?? null,
        assetIds: obj.assetIds,
        engineVersion: opts.engineVersion ?? obj.engineVersion ?? '0.6.0-beta',
        numbers: obj.numbers || NUMBERS_EXACT,
      });
    } else {
      envelope = wrapProject(migrateSnapshot(obj), {
        id: obj.id ?? null,
        name: obj.name ?? 'Untitled',
        createdAt: obj.createdAt ?? null,
        updatedAt: obj.updatedAt ?? null,
        engineVersion: opts.engineVersion ?? obj.engineVersion ?? '0.6.0-beta',
        numbers: NUMBERS_EXACT,
      });
    }
  } else {
    throw new TypeError('serializeCanonicalProject: doc must be a project object, snapshot, or JSON string');
  }

  const docObj = doc && typeof doc === 'object' ? (doc as Record<string, unknown>) : null;
  const stamped: Record<string, unknown> = {
    ...envelope,
    formatVersion,
    schemaVersion: opts.schemaVersion || (docObj && typeof docObj.schemaVersion === 'string' ? docObj.schemaVersion : null) || formatVersion,
    engineVersion: opts.engineVersion || envelope.engineVersion || '0.6.0-beta',
  };

  const canonical = canonicalizeValue(stamped, {
    keepVolatile: Boolean(opts.keepVolatile),
    volatileKeys: DEFAULT_VOLATILE_KEYS,
    floatPrecision: opts.floatPrecision ?? null,
    canonicalizeEmbeddedPaper: opts.canonicalizeEmbeddedPaper !== false,
  });

  const indent = opts.indent === undefined ? 2 : opts.indent;
  return `${JSON.stringify(canonical, null, indent)}\n`;
}

/** Pure deterministic 64-bit FNV-1a fingerprint matching ProjectDocument.js byte for byte. */
export function fnv1a64Hex(input: string): string {
  const s = String(input);
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x9e3779b9 >>> 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function classifyAssetUri(uri: unknown): { kind: string; inline: boolean; value: string } | null {
  if (typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (/^data:image\//i.test(trimmed)) return { kind: 'image', inline: true, value: trimmed };
  if (/^data:audio\//i.test(trimmed)) return { kind: 'audio', inline: true, value: trimmed };
  if (/^data:video\//i.test(trimmed)) return { kind: 'video', inline: true, value: trimmed };
  if (/^(https?:\/\/|\/assets\/|\/templates\/|\/fonts\/)/i.test(trimmed)) {
    let kind = 'asset';
    if (/\.(woff2?|ttf|otf)(\?|$)/i.test(trimmed) || /^\/fonts\//i.test(trimmed)) kind = 'font';
    else if (/\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(trimmed)) kind = 'image';
    else if (/\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(trimmed)) kind = 'audio';
    else if (/\.(mp4|webm|mov)(\?|$)/i.test(trimmed)) kind = 'video';
    else if (/\.svg(\?|$)/i.test(trimmed)) kind = 'svg';
    return { kind, inline: false, value: trimmed };
  }
  return null;
}

/**
 * Extract a deterministic `pinepaper.asset-lock` manifest of fonts and external
 * or inline media assets referenced by a project document or snapshot.
 */
export function extractAssetLock(
  doc: unknown,
  opts: { schemaVersion?: string; engineVersion?: string } = {},
): AssetLockManifest {
  const { snapshot, formatVersion, meta } =
    doc && typeof doc === 'object' && 'snapshot' in doc && (doc as Record<string, unknown>).snapshot
      ? {
          snapshot: (doc as Record<string, unknown>).snapshot as Record<string, unknown>,
          formatVersion:
            typeof (doc as Record<string, unknown>).formatVersion === 'string'
              ? ((doc as Record<string, unknown>).formatVersion as string)
              : null,
          meta: doc as Record<string, unknown>,
        }
      : unwrapProject(doc);

  const fontSet = new Map<string, AssetLockFont>();
  const assetMap = new Map<string, AssetLockEntry>();

  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const el of node) visit(el);
      return;
    }
    const rec = node as Record<string, unknown>;
    const keys = Object.keys(rec).sort();
    for (const k of keys) {
      const v = rec[k];
      if (k === 'fontFamily' && typeof v === 'string' && v.trim()) {
        const normalized = v.split(',')[0].replace(/^['"]|['"]$/g, '').trim();
        if (normalized && !fontSet.has(normalized)) {
          fontSet.set(normalized, {
            family: normalized,
            hash: `fnv1a64:${fnv1a64Hex(normalized)}`,
          });
        }
      } else if (ASSET_KEY_HINTS.has(k) && typeof v === 'string') {
        const cls = classifyAssetUri(v);
        if (cls) {
          const hash = `fnv1a64:${fnv1a64Hex(cls.value)}`;
          const compactUri =
            cls.inline && cls.value.length > 160 ? `${cls.value.slice(0, 64)}…(${cls.value.length}B)` : cls.value;
          const dedupKey = `${cls.kind}|${hash}|${compactUri}`;
          if (!assetMap.has(dedupKey)) {
            assetMap.set(dedupKey, {
              kind: cls.kind,
              uri: compactUri,
              hash,
              inline: cls.inline,
            });
          }
        }
      } else if (k === 'paper' && typeof v === 'string') {
        try {
          visit(JSON.parse(v));
        } catch {
          // Ignore non-JSON paper string
        }
      } else if (v && typeof v === 'object') {
        visit(v);
      }
    }
  };

  visit(snapshot);

  const fonts = [...fontSet.values()].sort((a, b) => (a.family < b.family ? -1 : a.family > b.family ? 1 : 0));
  const assets = [...assetMap.values()].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    if (a.hash !== b.hash) return a.hash < b.hash ? -1 : 1;
    return a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0;
  });

  const metaSchema = typeof meta?.schemaVersion === 'string' ? meta.schemaVersion : null;
  const metaEngine = typeof meta?.engineVersion === 'string' ? meta.engineVersion : null;

  return {
    kind: ASSET_LOCK_KIND,
    lockVersion: ASSET_LOCK_VERSION,
    schemaVersion: opts.schemaVersion || metaSchema || formatVersion || PROJECT_FORMAT_VERSION,
    engineVersion: opts.engineVersion || metaEngine || '0.6.0-beta',
    fonts,
    assets,
  };
}

/** Validate a Canonical / saved `pinepaper.project` document and check canonical formatting. */
export function validateCanonicalProject(doc: unknown, rawText?: string): CanonicalValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return {
      valid: false,
      isCanonical: false,
      errors: ['Project document must be a JSON object.'],
      warnings,
      formatVersion: null,
      schemaVersion: null,
      engineVersion: null,
    };
  }

  const obj = doc as Record<string, unknown>;
  const formatVersion = typeof obj.formatVersion === 'string' ? obj.formatVersion : null;
  const schemaVersion = typeof obj.schemaVersion === 'string' ? obj.schemaVersion : null;
  const engineVersion = typeof obj.engineVersion === 'string' ? obj.engineVersion : null;

  if (obj.kind !== PROJECT_DOCUMENT_KIND) {
    errors.push(`Project document kind must be "${PROJECT_DOCUMENT_KIND}" (got ${JSON.stringify(obj.kind)}).`);
  }
  if (!formatVersion) {
    errors.push('Project document must declare string "formatVersion".');
  } else if (majorOf(formatVersion) > majorOf(PROJECT_FORMAT_VERSION)) {
    errors.push(
      `formatVersion ${formatVersion} is newer than this CLI supports (${PROJECT_FORMAT_VERSION}) — refusing to load.`,
    );
  }

  const snap = obj.snapshot;
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) {
    errors.push('Project document is missing "snapshot" object.');
  } else {
    const snapObj = snap as Record<string, unknown>;
    if (snapObj.paper == null) {
      errors.push('snapshot.paper is required.');
    }
    for (const ch of SNAPSHOT_CHANNELS) {
      if (!(ch in snapObj)) {
        warnings.push(`snapshot.${ch} absent — older project format; restores as empty.`);
      }
    }
    for (const key of Object.keys(snapObj)) {
      if (!(SNAPSHOT_CHANNELS as readonly string[]).includes(key)) {
        warnings.push(`snapshot.${key} is not a known channel and will be ignored.`);
      }
    }
  }

  let isCanonical = errors.length === 0;
  if (errors.length === 0 && rawText !== undefined) {
    try {
      const canonical = serializeCanonicalProject(obj);
      isCanonical = rawText === canonical;
    } catch {
      isCanonical = false;
    }
  } else if (errors.length === 0) {
    isCanonical = !Object.keys(obj).some((k) => DEFAULT_VOLATILE_KEYS.has(k));
  }

  return {
    valid: errors.length === 0,
    isCanonical,
    errors,
    warnings,
    formatVersion,
    schemaVersion,
    engineVersion,
  };
}

/** Read and structurally validate an `assets.lock` JSON file. */
export function readAssetLockFile(lockPath: string): AssetLockManifest {
  const raw = readFileSync(lockPath, 'utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error(`Invalid JSON in lockfile ${lockPath}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Lockfile ${lockPath} must contain a JSON object.`);
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.kind !== ASSET_LOCK_KIND) {
    throw new Error(`Lockfile ${lockPath} must declare "kind": "${ASSET_LOCK_KIND}".`);
  }
  if (!Array.isArray(obj.fonts) || !Array.isArray(obj.assets)) {
    throw new Error(`Lockfile ${lockPath} must declare arrays "fonts" and "assets".`);
  }
  return obj as unknown as AssetLockManifest;
}

/** Verify a scene document against a pinned `assets.lock` manifest. */
export function verifyAssetLock(
  doc: unknown,
  expectedLock: AssetLockManifest,
  opts: { strictEngine?: boolean } = {},
): AssetLockVerificationResult {
  const actual = extractAssetLock(doc);
  const errors: string[] = [];
  const warnings: string[] = [];

  if (expectedLock.kind !== ASSET_LOCK_KIND) {
    errors.push(`Expected lockfile kind "${ASSET_LOCK_KIND}", got ${JSON.stringify(expectedLock.kind)}.`);
  }

  let schemaVersionMismatch: AssetLockDiff['schemaVersionMismatch'] = null;
  if (expectedLock.schemaVersion && actual.schemaVersion !== expectedLock.schemaVersion) {
    schemaVersionMismatch = { expected: expectedLock.schemaVersion, actual: actual.schemaVersion };
    errors.push(`Schema version mismatch: lock expects ${expectedLock.schemaVersion}, scene is ${actual.schemaVersion}.`);
  }

  let engineVersionMismatch: AssetLockDiff['engineVersionMismatch'] = null;
  if (expectedLock.engineVersion && actual.engineVersion !== expectedLock.engineVersion) {
    engineVersionMismatch = { expected: expectedLock.engineVersion, actual: actual.engineVersion };
    const msg = `Engine version mismatch: lock expects ${expectedLock.engineVersion}, scene is ${actual.engineVersion}.`;
    if (opts.strictEngine) errors.push(msg);
    else warnings.push(msg);
  }

  const expectedFonts = new Map((expectedLock.fonts ?? []).map((f) => [f.family, f.hash]));
  const actualFonts = new Map(actual.fonts.map((f) => [f.family, f.hash]));

  const missingFonts: string[] = [];
  const extraFonts: string[] = [];
  for (const [family, expectedHash] of expectedFonts) {
    const gotHash = actualFonts.get(family);
    if (!gotHash) {
      missingFonts.push(family);
      errors.push(`Pinned font "${family}" in assets.lock is no longer used or missing in scene.`);
    } else if (expectedHash && gotHash !== expectedHash) {
      errors.push(`Font hash mismatch for "${family}": expected ${expectedHash}, got ${gotHash}.`);
    }
  }
  for (const family of actualFonts.keys()) {
    if (!expectedFonts.has(family)) {
      extraFonts.push(family);
      errors.push(`Unpinned font "${family}" used by scene is not listed in assets.lock.`);
    }
  }

  const keyFor = (a: AssetLockEntry) => `${a.kind}|${a.uri}`;
  const expectedAssets = new Map((expectedLock.assets ?? []).map((a) => [keyFor(a), a]));
  const actualAssets = new Map(actual.assets.map((a) => [keyFor(a), a]));

  const missingAssets: AssetLockEntry[] = [];
  const extraAssets: AssetLockEntry[] = [];
  const hashMismatches: AssetLockDiff['hashMismatches'] = [];

  for (const [k, exp] of expectedAssets) {
    const act = actualAssets.get(k);
    if (!act) {
      missingAssets.push(exp);
      errors.push(`Pinned ${exp.kind} asset "${exp.uri}" in assets.lock is missing from scene.`);
    } else if (exp.hash && act.hash !== exp.hash) {
      hashMismatches.push({
        kind: exp.kind,
        uri: exp.uri,
        expectedHash: exp.hash,
        actualHash: act.hash,
      });
      errors.push(`Asset hash mismatch for ${exp.kind} "${exp.uri}": expected ${exp.hash}, got ${act.hash}.`);
    }
  }
  for (const [k, act] of actualAssets) {
    if (!expectedAssets.has(k)) {
      extraAssets.push(act);
      errors.push(`Unpinned ${act.kind} asset "${act.uri}" is not listed in assets.lock.`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    actual,
    diff: {
      missingFonts,
      extraFonts,
      missingAssets,
      extraAssets,
      hashMismatches,
      schemaVersionMismatch,
      engineVersionMismatch,
    },
  };
}
