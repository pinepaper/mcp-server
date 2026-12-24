/**
 * Tests for P1 (split-file layout, A/V sync checks, capability reports)
 * and P3 (one-way deterministic React TSX & HTML5/SVG timeline export adapters).
 */

import { afterEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { inspectSceneAudioVideoSync, probeMediaAvSync } from '../../cli/av-sync.js';
import { extractAssetLock, PROJECT_DOCUMENT_KIND, serializeCanonicalProject } from '../../cli/canonical-ir.js';
import {
  buildCapabilityReport,
  exportToHtml,
  exportToReact,
} from '../../cli/export-adapters.js';
import { runCliCommand } from '../../cli/index.js';
import {
  bundleSplitProject,
  SPLIT_MANIFEST_KIND,
  splitCanonicalProject,
  writeSplitProject,
} from '../../cli/project-split.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pinepaper-p1-p3-'));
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

function makeRichProject(opts: { includeUnsupported?: boolean } = {}): Record<string, unknown> {
  const paperJson = JSON.stringify([
    [
      'Layer',
      {
        name: 'content',
        children: [
          [
            'Shape',
            {
              type: 'circle',
              radius: 60,
              fillColor: [0.2, 0.6, 1],
              matrix: [1, 0, 0, 1, 200, 300],
              opacity: 1,
              data: {
                registryId: 'orb_1',
                type: 'circle',
                keyframes: [
                  { time: 0, easing: 'linear', properties: { x: 200, opacity: 0.2 } },
                  { time: 3, easing: 'easeInOut', properties: { x: 800, opacity: 1 } },
                ],
              },
            },
          ],
          [
            'PointText',
            {
              content: 'Hello P3 Export',
              fontFamily: 'Inter',
              fontSize: 48,
              fillColor: '#ffffff',
              matrix: [1, 0, 0, 1, 960, 540],
              data: {
                registryId: 'title_1',
                type: 'text',
                animationType: 'pulse',
                animationSpeed: 1,
              },
            },
          ],
          [
            'Path',
            {
              closed: true,
              segments: [
                [0, 0],
                [120, 0],
                [60, 100],
              ],
              fillColor: [1, 0.3, 0.2],
              matrix: [1, 0, 0, 1, 500, 200],
              data: {
                registryId: 'tri_1',
              },
            },
          ],
        ],
      },
    ],
  ]);

  const includeUnsupported = opts.includeUnsupported !== false;

  return {
    kind: PROJECT_DOCUMENT_KIND,
    formatVersion: '1.0.0',
    engineVersion: '0.6.0-beta',
    id: 'proj_p1_p3_test',
    name: 'DemoP3Scene',
    createdAt: '2026-12-08T10:00:00Z',
    updatedAt: '2026-12-08T12:00:00Z',
    snapshot: {
      paper: paperJson,
      animationConfig: {
        fps: 30,
        keyframeDuration: 4,
        backgroundColor: '#111827',
        canvasSize: { width: 1920, height: 1080, preset: 'youtube' },
        audioTracks: [
          { id: 'bgm', source: 'https://cdn.example.com/bgm.mp3', startSec: 0, durationSec: 3.5, volume: 0.8 },
        ],
        keyframeTracks: {
          orb_1: [
            { time: 0, easing: 'linear', properties: { x: 200, opacity: 0.2 } },
            { time: 3, easing: 'easeInOut', properties: { x: 800, opacity: 1 } },
          ],
        },
        ...(includeUnsupported
          ? { unserialized: [{ kind: 'frameCallback', id: 'custom_ticker' }] }
          : {}),
      },
      sceneData: {
        fps: 30,
        duration: 4,
        components: {
          BadgeCard: {
            name: 'BadgeCard',
            props: { label: { type: 'string', default: 'New' } },
          },
        },
      },
      relationData: includeUnsupported
        ? [{ from: 'orb_1', to: 'title_1', type: 'orbit', params: { radius: 120 } }]
        : null,
      riggingData: includeUnsupported
        ? { hero_rig: { bones: ['root', 'spine'] } }
        : null,
      filterData: includeUnsupported
        ? { glow: { type: 'shader', intensity: 0.8 } }
        : null,
    },
  };
}

describe('P1 Split-File Project Layout (src/cli/project-split.ts)', () => {
  it('splits canonical project into channels/components/tracks and bundles back byte-identically', () => {
    const dir = makeTempDir();
    const project = makeRichProject();
    const expectedCanonical = serializeCanonicalProject(project);

    const split = splitCanonicalProject(project);
    expect(split.manifest.kind).toBe(SPLIT_MANIFEST_KIND);
    expect(Object.keys(split.files)).toContain('project.pp.json');
    expect(Object.keys(split.files)).toContain('channels/paper.pp.json');
    expect(Object.keys(split.files)).toContain('components/BadgeCard.pp.json');
    expect(Object.keys(split.files)).toContain('tracks/orb_1.pp.json');

    const sceneChannel = JSON.parse(split.files['channels/sceneData.pp.json']) as Record<string, unknown>;
    expect(sceneChannel.components).toBeUndefined();
    const animChannel = JSON.parse(split.files['channels/animationConfig.pp.json']) as Record<string, unknown>;
    expect(animChannel.keyframeTracks).toBeUndefined();

    const splitDir = join(dir, 'split-scene');
    const written = writeSplitProject(splitDir, split);
    expect(written.length).toBe(Object.keys(split.files).length);

    const bundled = bundleSplitProject(splitDir);
    expect(bundled.canonicalJson).toBe(expectedCanonical);
    expect(bundled.fileCount).toBe(Object.keys(split.files).length);
  });

  it('rejects manifest path traversal outside the split project directory', () => {
    const dir = makeTempDir();
    const splitDir = join(dir, 'evil-split');
    mkdirSync(splitDir, { recursive: true });
    writeFileSync(
      join(splitDir, 'project.pp.json'),
      JSON.stringify({
        kind: SPLIT_MANIFEST_KIND,
        splitVersion: '1.0.0',
        meta: { name: 'Bad' },
        paperFormat: 'json-string',
        componentsLocation: null,
        tracksLocation: null,
        channels: { paper: '../outside-secret.json' },
        nullChannels: [],
        components: {},
        tracks: {},
      }),
      'utf-8',
    );
    expect(() => bundleSplitProject(splitDir)).toThrow(/traversal|outside/i);
  });
});

describe('P1 A/V Sync & Duration Checks (src/cli/av-sync.ts)', () => {
  it('validates offline scene A/V alignment, errors on out-of-bounds audio, and warns on tail overflow', () => {
    const valid = inspectSceneAudioVideoSync(makeRichProject());
    expect(valid.ok).toBe(true);
    expect(valid.durationSec).toBe(4);
    expect(valid.fps).toBe(30);
    expect(valid.errors).toEqual([]);
    expect(valid.warnings).toEqual([]);

    const badStart = makeRichProject();
    ((badStart.snapshot as Record<string, unknown>).animationConfig as Record<string, unknown>).audioTracks = [
      { id: 'late', startSec: 5, durationSec: 1 },
    ];
    const badRes = inspectSceneAudioVideoSync(badStart);
    expect(badRes.ok).toBe(false);
    expect(badRes.errors[0]).toMatch(/outside timeline duration/i);

    const tailOverflow = makeRichProject();
    ((tailOverflow.snapshot as Record<string, unknown>).animationConfig as Record<string, unknown>).audioTracks = [
      { id: 'long_bgm', startSec: 1, durationSec: 6 },
    ];
    const warnRes = inspectSceneAudioVideoSync(tailOverflow);
    expect(warnRes.ok).toBe(true);
    expect(warnRes.warnings.length).toBe(1);
    expect(warnRes.warnings[0]).toMatch(/truncated/i);

    const strictRes = inspectSceneAudioVideoSync(tailOverflow, { strict: true });
    expect(strictRes.ok).toBe(false);
    expect(strictRes.errors.length).toBe(1);
  });

  it('probes rendered media durations and catches A/V drift via ffprobe runner', async () => {
    const clean = await probeMediaAvSync('/tmp/fake.mp4', 4, {
      toleranceSec: 0.1,
      runner: () =>
        JSON.stringify({
          format: { duration: '4.01' },
          streams: [
            { codec_type: 'video', duration: '4.00' },
            { codec_type: 'audio', duration: '4.02' },
          ],
        }),
    });
    expect(clean.ok).toBe(true);
    expect(clean.driftSec).toBeCloseTo(0.02, 5);

    const drifted = await probeMediaAvSync('/tmp/fake.mp4', 4, {
      toleranceSec: 0.1,
      runner: () =>
        JSON.stringify({
          format: { duration: '4.80' },
          streams: [
            { codec_type: 'video', duration: '4.50' },
            { codec_type: 'audio', duration: '4.00' },
          ],
        }),
    });
    expect(drifted.ok).toBe(false);
    expect(drifted.errors.length).toBe(2);
  });
});

describe('P3 One-Way React TSX & HTML5/SVG Export Adapters', () => {
  it('emits deterministic React TSX project files and accurate capability reports', () => {
    const proj = makeRichProject({ includeUnsupported: true });
    const b1 = exportToReact(proj, { compositionId: 'HeroIntro' });
    const b2 = exportToReact(proj, { compositionId: 'HeroIntro' });
    expect(b1.files).toEqual(b2.files);

    expect(b1.files['src/Composition.tsx']).toContain('id: "HeroIntro"');
    expect(b1.files['src/Composition.tsx']).toContain('durationInFrames: 120');
    expect(b1.files['src/Composition.tsx']).toContain('fps: 30');
    expect(b1.files['src/Scene.tsx']).toContain('Hello P3 Export');
    expect(b1.files['src/Scene.tsx']).toContain('<audio');

    const report = b1.capabilityReport;
    expect(report.kind).toBe('pinepaper.capability-report');
    expect(report.summary.unsupported).toBe(4);
    const featureNames = report.features.map((f) => f.feature);
    expect(featureNames).toContain('live-relations');
    expect(featureNames).toContain('skeletal-rigging');
    expect(featureNames).toContain('webgl-filters');
    expect(featureNames).toContain('unserialized-hooks');

    const cleanReport = buildCapabilityReport(makeRichProject({ includeUnsupported: false }), 'react');
    expect(cleanReport.summary.unsupported).toBe(0);
    expect(cleanReport.summary.fidelityScore).toBe(100);
  });

  it('emits deterministic HTML5/SVG composition whose timeline.js evaluates keyframes at t=0 and t=1.5', () => {
    const proj = makeRichProject({ includeUnsupported: false });
    const b1 = exportToHtml(proj, { title: 'HtmlTimelineDemo' });
    const b2 = exportToHtml(proj, { title: 'HtmlTimelineDemo' });
    expect(b1.files).toEqual(b2.files);

    const cfg = JSON.parse(b1.files['composition.config.json']) as Record<string, unknown>;
    expect(cfg.title).toBe('HtmlTimelineDemo');
    expect(cfg.width).toBe(1920);
    expect(cfg.height).toBe(1080);
    expect(cfg.fps).toBe(30);
    expect(cfg.duration).toBe(4);
    expect(b1.files['index.html']).toContain('data-item-id="orb_1"');

    const attrs = new Map<string, Record<string, string>>();
    const sandbox: Record<string, unknown> = {
      Math,
      Number,
      String,
      document: {
        querySelectorAll: () =>
          [...b1.files['index.html']!.matchAll(/data-item-id="([^"]+)"/g)].map(([, id]) => ({
            getAttribute: () => id,
            setAttribute: (k: string, v: string) => {
              const rec = attrs.get(id!) ?? {};
              rec[k] = v;
              attrs.set(id!, rec);
            },
          })),
      },
      window: {},
    };
    sandbox.globalThis = sandbox;
    runInNewContext(b1.files['timeline.js'], sandbox);

    const api = sandbox.__pinepaperTimeline as {
      renderAtTime: (t: number) => Record<string, { x: number; opacity: number }>;
    };
    const atZero = api.renderAtTime(0);
    expect(atZero.orb_1.x).toBe(200);
    expect(atZero.orb_1.opacity).toBeCloseTo(0.2, 4);

    // Midpoint t=1.5s under easeInOut between (t=0, x=200, op=0.2) and (t=3, x=800, op=1.0)
    const atMid = api.renderAtTime(1.5);
    expect(atMid.orb_1.x).toBeCloseTo(500, 4);
    expect(atMid.orb_1.opacity).toBeCloseTo(0.6, 4);
    expect(attrs.get('orb_1')?.transform).toContain('translate(500 ');
  });
});

describe('CLI Integration (`export`, `lock --split/--bundle`, `check --capability-target`)', () => {
  it('runs export --target react/html, enforces --lock and --strict, and runs split/bundle/check', async () => {
    const dir = makeTempDir();
    const richPath = join(dir, 'rich.pp.json');
    const cleanPath = join(dir, 'clean.pp.json');
    const rich = makeRichProject({ includeUnsupported: true });
    const clean = makeRichProject({ includeUnsupported: false });
    writeFileSync(richPath, serializeCanonicalProject(rich), 'utf-8');
    writeFileSync(cleanPath, serializeCanonicalProject(clean), 'utf-8');

    const lockPath = join(dir, 'assets.lock');
    writeFileSync(lockPath, `${JSON.stringify(extractAssetLock(rich), null, 2)}\n`, 'utf-8');

    // 1) React export to disk
    const reactOut = join(dir, 'out-react');
    const rReact = await captureCli(['export', richPath, '--target', 'react', '--out', reactOut, '--json']);
    expect(rReact.code).toBe(0);
    const reactPayload = JSON.parse(rReact.stdout) as { ok: boolean; writtenCount: number; files: string[] };
    expect(reactPayload.ok).toBe(true);
    expect(reactPayload.writtenCount).toBe(7);
    expect(existsSync(join(reactOut, 'src', 'Scene.tsx'))).toBe(true);
    expect(existsSync(join(reactOut, 'src', 'Composition.tsx'))).toBe(true);

    // 2) HTML export with matching lock succeeds, drifted lock fails
    const htmlOut = join(dir, 'out-html');
    const rHtmlOk = await captureCli(['export', richPath, '-t', 'html', '-o', htmlOut, '--lock', lockPath, '--json']);
    expect(rHtmlOk.code).toBe(0);
    expect(existsSync(join(htmlOut, 'timeline.js'))).toBe(true);

    const driftedLock = join(dir, 'drifted.lock');
    writeFileSync(
      driftedLock,
      JSON.stringify({ ...extractAssetLock(rich), fonts: [{ family: 'MissingFont', hash: 'fnv1a64:deadbeef' }] }),
      'utf-8',
    );
    const rHtmlDrift = await captureCli(['export', richPath, '-t', 'html', '--report-only', '--lock', driftedLock, '--json']);
    expect(rHtmlDrift.code).toBe(1);

    // 3) --strict --report-only fails on unsupported features, passes on clean vector scene
    const rStrictFail = await captureCli(['export', richPath, '--target', 'react', '--report-only', '--strict', '--json']);
    expect(rStrictFail.code).toBe(1);
    const rStrictPass = await captureCli(['export', cleanPath, '--target', 'react', '--report-only', '--strict', '--json']);
    expect(rStrictPass.code).toBe(0);

    // 4) lock --split & lock --bundle CLI round-trip
    const splitDir = join(dir, 'cli-split');
    const bundledOut = join(dir, 'rebundled.pp.json');
    const rSplit = await captureCli(['lock', cleanPath, '--split', splitDir, '--json']);
    expect(rSplit.code).toBe(0);
    const rBundle = await captureCli(['lock', '--bundle', splitDir, '--out', bundledOut, '--json']);
    expect(rBundle.code).toBe(0);
    expect(readFileSync(bundledOut, 'utf-8')).toBe(readFileSync(cleanPath, 'utf-8'));

    // 5) check --offline --capability-target react surfaces capabilityReport + A/V sync checks
    const rCheck = await captureCli(['check', richPath, '--offline', '--capability-target', 'react', '--json']);
    expect(rCheck.code).toBe(0);
    const checkJson = JSON.parse(rCheck.stdout) as {
      ok: boolean;
      capabilityReport: { summary: { unsupported: number } };
      findings: Array<{ stage: string }>;
    };
    expect(checkJson.ok).toBe(true);
    expect(checkJson.capabilityReport.summary.unsupported).toBe(4);
    expect(checkJson.findings.some((f) => f.stage === 'capability')).toBe(true);
  });
});
