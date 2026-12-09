/**
 * Unit & CLI integration tests for P0 Canonical Scene IR, assets.lock verification,
 * zero-dep PNG pixel diffing, and `lock` / `check` / `render` / `test` commands.
 */

import { afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import {
  ASSET_LOCK_KIND,
  ASSET_LOCK_VERSION,
  extractAssetLock,
  fnv1a64Hex,
  PROJECT_DOCUMENT_KIND,
  PROJECT_FORMAT_VERSION,
  serializeCanonicalProject,
  validateCanonicalProject,
  verifyAssetLock,
} from '../../cli/canonical-ir.js';
import { runCliCommand } from '../../cli/index.js';
import { comparePngBuffers, decodePngRgba } from '../../cli/png-diff.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pinepaper-p0-ir-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    try { rmSync(tempDirs.pop()!, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

async function captureCli(argv: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...a: unknown[]) => { out.push(a.map(String).join(' ')); };
  console.error = (...a: unknown[]) => { err.push(a.map(String).join(' ')); };
  try {
    const code = await runCliCommand(argv);
    return { code, stdout: out.join('\n'), stderr: err.join('\n') };
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
}

/** Encode an 8-bit RGBA PNG buffer without external deps (valid CRC/chunks optional; decoder checks IHDR/IDAT/IEND). */
function makeMinimalRgbaPng(width: number, height: number, pixels: Uint8Array, filterType = 0): Buffer {
  const makeChunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); // decoder checks chunk bounds + IDAT zlib stream
    return Buffer.concat([len, typeBuf, data, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bitDepth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = filterType;
    for (let x = 0; x < stride; x++) {
      const val = pixels[y * stride + x];
      if (filterType === 1 && x >= 4) {
        raw[y * (stride + 1) + 1 + x] = (val - pixels[y * stride + x - 4]) & 0xff;
      } else {
        raw[y * (stride + 1) + 1 + x] = val;
      }
    }
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', deflateSync(raw)),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sampleRawDoc() {
  return {
    kind: PROJECT_DOCUMENT_KIND,
    formatVersion: PROJECT_FORMAT_VERSION,
    id: 'proj_p0',
    name: 'P0 Demo',
    createdAt: 1700000000000,
    updatedAt: 1700000999999,
    sessionId: 'sess-volatile-1',
    engineVersion: '0.6.0-beta',
    snapshot: {
      comments: [],
      filterData: null,
      sceneData: {
        sceneChain: ['s1', 's2'],
        scenes: [{ id: 's2', index: 1 }, { id: 's1', index: 0 }],
      },
      relationData: [],
      characterBindings: null,
      riggingData: null,
      connectorData: null,
      mapRegionColors: null,
      animationConfig: {
        keyframeDuration: 2,
        canvasSize: { preset: 'square', height: 1080, width: 1080 },
        audioUrl: 'https://cdn.pinepaper.studio/theme.mp3',
      },
      paper: JSON.stringify([
        ['Layer', {
          children: [
            ['PointText', { position: [100, -0], fontFamily: 'Inter, sans-serif', content: 'Hello P0' }],
            ['Raster', { source: 'https://cdn.pinepaper.studio/logo.png', position: [300, 300] }],
          ],
          name: 'content',
        }],
      ]),
    },
  };
}

describe('Canonical Scene IR core parity', () => {
  it('produces deterministic JSON across shuffled key orders and strips volatile fields', () => {
    const docA = sampleRawDoc();
    const docB = {
      engineVersion: '0.6.0-beta',
      formatVersion: PROJECT_FORMAT_VERSION,
      kind: PROJECT_DOCUMENT_KIND,
      name: 'P0 Demo',
      id: 'proj_p0',
      updatedAt: 1999999999999,
      snapshot: {
        paper: docA.snapshot.paper,
        animationConfig: {
          audioUrl: 'https://cdn.pinepaper.studio/theme.mp3',
          canvasSize: { width: 1080, height: 1080, preset: 'square' },
          keyframeDuration: 2,
        },
        sceneData: docA.snapshot.sceneData,
        relationData: [],
        comments: [],
      },
    };

    const sA = serializeCanonicalProject(docA);
    const sB = serializeCanonicalProject(docB);
    expect(sA).toBe(sB);

    const parsed = JSON.parse(sA);
    expect(parsed.schemaVersion).toBe(PROJECT_FORMAT_VERSION);
    expect(parsed.updatedAt).toBeUndefined();
    expect(parsed.sessionId).toBeUndefined();
    expect(Object.is(JSON.parse(parsed.snapshot.paper)[0][1].children[0][1].position[1], -0)).toBe(false);
    // Layer and scene array ordering is preserved
    expect(parsed.snapshot.sceneData.scenes.map((s: { id: string }) => s.id)).toEqual(['s2', 's1']);
  });

  it('extracts and verifies assets.lock with exact FNV-1a hashes and strict-engine toggle', () => {
    const doc = JSON.parse(serializeCanonicalProject(sampleRawDoc()));
    const lock = extractAssetLock(doc);
    expect(lock.kind).toBe(ASSET_LOCK_KIND);
    expect(lock.lockVersion).toBe(ASSET_LOCK_VERSION);
    expect(lock.fonts.map((f) => f.family)).toEqual(['Inter']);
    expect(lock.fonts[0].hash).toBe(`fnv1a64:${fnv1a64Hex('Inter')}`);
    expect(lock.assets.map((a) => a.kind)).toEqual(['audio', 'image']);

    expect(verifyAssetLock(doc, lock).ok).toBe(true);

    // Mutate an asset URI -> error
    const tampered = structuredClone(doc);
    tampered.snapshot.animationConfig.audioUrl = 'https://cdn.pinepaper.studio/other.mp3';
    const mismatch = verifyAssetLock(tampered, lock);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.diff.missingAssets.length).toBe(1);
    expect(mismatch.diff.extraAssets.length).toBe(1);

    // Engine version bump: warning by default, error with --strict-engine
    const upgraded = structuredClone(doc);
    upgraded.engineVersion = '0.7.0';
    expect(verifyAssetLock(upgraded, lock).ok).toBe(true);
    expect(verifyAssetLock(upgraded, lock).warnings.length).toBeGreaterThan(0);
    expect(verifyAssetLock(upgraded, lock, { strictEngine: true }).ok).toBe(false);
  });

  it('validates canonical formatting on project documents', () => {
    const nonCanonical = sampleRawDoc();
    const rawNonCanon = JSON.stringify(nonCanonical, null, 2);
    const v1 = validateCanonicalProject(nonCanonical, rawNonCanon);
    expect(v1.valid).toBe(true);
    expect(v1.isCanonical).toBe(false);

    const canonText = serializeCanonicalProject(nonCanonical);
    const v2 = validateCanonicalProject(JSON.parse(canonText), canonText);
    expect(v2.valid).toBe(true);
    expect(v2.isCanonical).toBe(true);
  });
});

describe('PNG pixel-diff helper', () => {
  it('supports Sub filter decoding, exact match, within-tolerance, pixel-delta failure, and dimension mismatch', () => {
    const px = new Uint8Array([
      255, 0, 0, 255, 0, 255, 0, 255,
      0, 0, 255, 255, 255, 255, 255, 255,
    ]);
    const png1 = makeMinimalRgbaPng(2, 2, px, 1); // Sub-filtered
    const decoded = decodePngRgba(png1);
    expect(decoded).not.toBeNull();
    expect(decoded!.width).toBe(2);
    expect(decoded!.height).toBe(2);
    expect(Array.from(decoded!.rgba)).toEqual(Array.from(px));

    expect(comparePngBuffers(png1, png1).exact).toBe(true);

    // Subtle 1-level jitter inside default channelThreshold=2 passes
    const jittered = new Uint8Array(px);
    jittered[0] = 254;
    const pngJitter = makeMinimalRgbaPng(2, 2, jittered, 0);
    const jitterRes = comparePngBuffers(pngJitter, png1, { maxDiffPercent: 0.5, channelThreshold: 2 });
    expect(jitterRes.ok).toBe(true);
    expect(jitterRes.diffPixels).toBe(0);

    // Big pixel change (1/4 = 25% diff) fails
    const changed = new Uint8Array(px);
    changed[0] = 0;
    const pngChanged = makeMinimalRgbaPng(2, 2, changed, 0);
    const diffRes = comparePngBuffers(pngChanged, png1, { maxDiffPercent: 0.5, channelThreshold: 2 });
    expect(diffRes.ok).toBe(false);
    expect(diffRes.diffPercent).toBe(25);
    expect(diffRes.reason).toBe('pixel_delta');

    // Different dimensions fail
    const pngSmall = makeMinimalRgbaPng(1, 1, new Uint8Array([255, 0, 0, 255]), 0);
    const dimRes = comparePngBuffers(png1, pngSmall);
    expect(dimRes.ok).toBe(false);
    expect(dimRes.reason).toBe('dimension_mismatch');
  });
});

describe('P0 CLI subcommands: lock, check/lint, render --lock, and test --offline', () => {
  it('lock canonicalizes scene.pp.json, writes assets.lock, and detects drift via --check', async () => {
    const dir = makeTempDir();
    const scenePath = join(dir, 'scene.pp.json');
    const lockPath = join(dir, 'assets.lock');
    writeFileSync(scenePath, JSON.stringify(sampleRawDoc(), null, 2));

    // Before canonicalize: check --strict-canonical fails
    const failStrict = await captureCli(['check', scenePath, '--offline', '--strict-canonical', '--json']);
    expect(failStrict.code).toBe(1);

    // Canonicalize + write assets.lock
    const wrote = await captureCli(['lock', scenePath, '--canonicalize', '-o', lockPath, '--json']);
    expect(wrote.code).toBe(0);
    const wroteJson = JSON.parse(wrote.stdout);
    expect(wroteJson.ok).toBe(true);
    expect(wroteJson.lock.fonts[0].family).toBe('Inter');

    // Now lock --check, check --strict-canonical, and `lint` alias all pass
    expect((await captureCli(['lock', scenePath, '-o', lockPath, '--check', '--json'])).code).toBe(0);
    expect((await captureCli(['check', scenePath, '--offline', '--lock', lockPath, '--strict-canonical', '--json'])).code).toBe(0);
    expect((await captureCli(['lint', scenePath, '--offline', '--lock', lockPath])).code).toBe(0);

    // Tamper scene -> lock --check and render --lock --out fail before launching Chrome
    const tampered = JSON.parse(readFileSync(scenePath, 'utf-8'));
    tampered.snapshot.animationConfig.audioUrl = 'https://cdn.pinepaper.studio/rogue.mp3';
    writeFileSync(scenePath, JSON.stringify(tampered, null, 2));

    const checkFail = await captureCli(['lock', scenePath, '-o', lockPath, '--check', '--json']);
    expect(checkFail.code).toBe(1);

    const renderFail = await captureCli([
      'render',
      scenePath,
      '--lock',
      lockPath,
      '--out',
      join(dir, 'video.mp4'),
      '--json',
    ]);
    expect(renderFail.code).toBe(1);
    const renderJson = JSON.parse(renderFail.stdout);
    expect(renderJson.ok).toBe(false);
    expect(renderJson.error).toContain('Asset lock verification failed');
  });

  it('test scenes/ --offline discovers .pp.json and .batch.json scenes and aggregates pass/fail cleanly', async () => {
    const dir = makeTempDir();
    const scenesDir = join(dir, 'scenes');
    mkdirSync(scenesDir, { recursive: true });

    const canon = serializeCanonicalProject(sampleRawDoc());
    writeFileSync(join(scenesDir, 'alpha.pp.json'), canon);
    writeFileSync(join(scenesDir, 'assets.lock'), JSON.stringify(extractAssetLock(JSON.parse(canon)), null, 2));
    writeFileSync(
      join(scenesDir, 'beta.batch.json'),
      JSON.stringify({ operations: [{ type: 'create', itemType: 'circle', position: { x: 100, y: 100 } }] }),
    );

    const passRun = await captureCli(['test', scenesDir, '--offline', '--strict-canonical', '--json']);
    expect(passRun.code).toBe(0);
    const passJson = JSON.parse(passRun.stdout);
    expect(passJson.totalScenes).toBe(2);
    expect(passJson.passedScenes).toBe(2);
    expect(passJson.failedScenes).toBe(0);

    // Add a broken scene -> exit code 1 with per-scene failure
    writeFileSync(join(scenesDir, 'broken.pp.json'), JSON.stringify({ kind: 'wrong', formatVersion: '1.0.0' }));
    const failRun = await captureCli(['test', scenesDir, '--offline', '--json']);
    expect(failRun.code).toBe(1);
    const failJson = JSON.parse(failRun.stdout);
    expect(failJson.totalScenes).toBe(3);
    expect(failJson.passedScenes).toBe(2);
    expect(failJson.failedScenes).toBe(1);
  });
});
