/**
 * `pinepaper-mcp test [scenes-dir-or-file]` — Batch validation, lock verification,
 * and deterministic frame-snapshot regression testing for PinePaper scenes.
 */

import { dirname, join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from '../../utils/fs.js';
import { handleToolCall } from '../../tools/handlers.js';
import { boolFlag, numFlag, strFlag } from '../args.js';
import { emitJson, extractToolJson, failWith, resolveSceneInput, type ResolvedSceneInput } from '../output.js';
import { comparePngBuffers, type PngCompareResult } from '../png-diff.js';
import { loadSceneIntoStudio, withCliBrowser } from '../scene-runner.js';
import { parseCommandArgs, type CliCommand } from '../types.js';
import { runOfflineChecks, type CheckFinding } from './check.js';
import { parseTimes } from './snapshot.js';

const HELP = `PinePaper Scene Test Runner

Validate and regression-test a directory of scenes (or single scene) against
PNG frame snapshots with configurable perceptual pixel tolerance.

USAGE:
  pinepaper-mcp test [scenes-dir-or-file] [options]

OPTIONS:
  --snapshots <dir>          Baseline snapshot directory (default: <target>/snapshots)
  -u, --update-snapshots     Capture and write/overwrite baseline frame PNGs
  --tolerance <pct>          Max pixel-diff % per frame (default: 0.5)
  --channel-threshold <n>    Per-channel RGBA threshold 0..255 (default: 2)
  --times <t1,t2,...>        Comma-separated capture timestamps in seconds
  --count <n>                Evenly spaced frame count when --times omitted (default: 3)
  --duration <sec>           Timeline span when --times omitted (default: project duration or 4s)
  --offline                  Validate schemas, vocabulary, and assets.lock without launching Chrome
  --lock <path>              Explicit assets.lock to verify against project scenes
  --strict-canonical         Fail if a .pp.json / .pinepaper.json file is not canonical IR
  --strict-engine            Treat assets.lock engineVersion mismatch as error
  --allow-code               Allow custom relations/hooks in loaded scenes
  --allow-local-files        Allow scenes to read local files outside export dir
  --allow-stale-build        Allow capture if Studio page reports an older build
  --studio-url <url>         Override Studio URL
  --json                     Emit machine-readable JSON report
  -h, --help                 Show help`;

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'renders', 'snapshots']);

function isSceneFileName(name: string): boolean {
  return (
    name.endsWith('.pp.json')
    || name.endsWith('.pinepaper.json')
    || name.endsWith('.batch.json')
  );
}

/** Discover scene files deterministically under a file or directory target. */
export function discoverSceneFiles(targetPath: string): { baseDir: string; files: string[] } {
  const abs = resolve(targetPath);
  if (!existsSync(abs)) {
    throw new Error(`Path not found: ${abs}`);
  }
  const st = statSync(abs);
  if (!st.isDirectory()) {
    return { baseDir: dirname(abs), files: [abs] };
  }

  const found: string[] = [];
  const walk = (dir: string): void => {
    const entries = readdirSync(dir).sort();
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry)) continue;
      const full = join(dir, entry);
      let est;
      try {
        est = statSync(full);
      } catch {
        continue;
      }
      if (est.isDirectory()) {
        walk(full);
      } else if (isSceneFileName(entry)) {
        found.push(full);
      }
    }
  };
  walk(abs);
  if (!found.length) {
    throw new Error(`No scene files (*.pp.json, *.pinepaper.json, *.batch.json) found in ${abs}.`);
  }
  return { baseDir: abs, files: found };
}

function decodePngDataUrl(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',');
  const b64 = comma !== -1 ? dataUrl.slice(comma + 1) : dataUrl;
  return Buffer.from(b64, 'base64');
}

export interface FrameTestResult {
  time: number;
  status: 'passed' | 'updated' | 'failed';
  snapshotPath: string;
  compare?: PngCompareResult;
  error?: string;
}

export interface SceneTestReport {
  file: string;
  relPath: string;
  kind: 'project' | 'batch';
  ok: boolean;
  findings: CheckFinding[];
  frames: FrameTestResult[];
  error?: string;
}

export const testCommand: CliCommand = {
  name: 'test',
  category: 'Quality & Rendering',
  summary: 'Batch-validate scenes and verify deterministic frame snapshots',
  usage: 'pinepaper-mcp test [scenes-dir] [--snapshots dir] [--offline] [--update-snapshots] [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, testCommand, {
      snapshots: { type: 'string' },
      'update-snapshots': { type: 'boolean', short: 'u' },
      tolerance: { type: 'number' },
      'channel-threshold': { type: 'number' },
      times: { type: 'string' },
      count: { type: 'number' },
      duration: { type: 'number' },
      offline: { type: 'boolean' },
      lock: { type: 'string' },
      'strict-canonical': { type: 'boolean' },
      'strict-engine': { type: 'boolean' },
      'allow-code': { type: 'boolean' },
      'allow-local-files': { type: 'boolean' },
      'allow-stale-build': { type: 'boolean' },
      'studio-url': { type: 'string' },
    });
    if (parsed.kind !== 'ok') return parsed.code;

    const target = parsed.parsed.positionals[0] || '.';
    let discovered: { baseDir: string; files: string[] };
    try {
      discovered = discoverSceneFiles(target);
    } catch (e) {
      return failWith(parsed.json, 'test', e instanceof Error ? e.message : String(e), 1);
    }

    const offline = boolFlag(parsed.parsed.flags, 'offline') === true;
    const updateSnapshots = boolFlag(parsed.parsed.flags, 'update-snapshots') === true;
    const tolerance = numFlag(parsed.parsed.flags, 'tolerance') ?? 0.5;
    const channelThreshold = numFlag(parsed.parsed.flags, 'channel-threshold') ?? 2;
    const count = numFlag(parsed.parsed.flags, 'count') ?? 3;
    const durationFlag = numFlag(parsed.parsed.flags, 'duration');
    const timesRaw = strFlag(parsed.parsed.flags, 'times');
    const lockFlag = strFlag(parsed.parsed.flags, 'lock');
    const strictCanonical = boolFlag(parsed.parsed.flags, 'strict-canonical') === true;
    const strictEngine = boolFlag(parsed.parsed.flags, 'strict-engine') === true;
    const allowCode = boolFlag(parsed.parsed.flags, 'allow-code') === true;
    const allowLocalFiles = boolFlag(parsed.parsed.flags, 'allow-local-files') === true;
    const studioUrl = strFlag(parsed.parsed.flags, 'studio-url');
    const stale = boolFlag(parsed.parsed.flags, 'allow-stale-build') === true ? { allowStaleBuild: true } : {};
    const snapshotsDir = resolve(strFlag(parsed.parsed.flags, 'snapshots') || join(discovered.baseDir, 'snapshots'));

    // Validate --times upfront if provided
    if (timesRaw !== undefined) {
      try {
        parseTimes(timesRaw, count, durationFlag ?? 4);
      } catch (e) {
        return failWith(parsed.json, 'test', e instanceof Error ? e.message : String(e), 2);
      }
    }

    const reports: SceneTestReport[] = [];
    const liveQueue: Array<{ report: SceneTestReport; input: ResolvedSceneInput }> = [];

    for (const filePath of discovered.files) {
      const relPath = relative(discovered.baseDir, filePath) || filePath;
      let input: ResolvedSceneInput;
      try {
        input = resolveSceneInput(filePath);
      } catch (e) {
        reports.push({
          file: filePath,
          relPath,
          kind: 'batch',
          ok: false,
          findings: [],
          frames: [],
          error: e instanceof Error ? e.message : String(e),
        });
        continue;
      }

      const siblingLock = !lockFlag && input.kind === 'project' && existsSync(join(input.dir, 'assets.lock'))
        ? join(input.dir, 'assets.lock')
        : undefined;

      const findings = runOfflineChecks(input, {
        lockPath: lockFlag || siblingLock,
        strictCanonical,
        strictEngine,
      });
      const offlineErrors = findings.filter((f) => f.severity === 'error');
      const report: SceneTestReport = {
        file: filePath,
        relPath,
        kind: input.kind,
        ok: offlineErrors.length === 0,
        findings,
        frames: [],
      };
      reports.push(report);
      if (!offline && report.ok) {
        liveQueue.push({ report, input });
      }
    }

    if (!offline && liveQueue.length > 0) {
      try {
        await withCliBrowser({ studioUrl, headless: true, allowCode, allowLocalFiles }, async (_ctl, handlerOpts) => {
          for (const { report, input } of liveQueue) {
            const loaded = await loadSceneIntoStudio(input, handlerOpts, allowCode);
            if (!loaded.ok) {
              report.ok = false;
              report.error = loaded.error || 'Failed to load scene';
              continue;
            }

            const span = durationFlag ?? input.projectConfig?.export?.duration ?? 4;
            const times = parseTimes(timesRaw, count, span);
            const capRes = extractToolJson(
              await handleToolCall('pinepaper_capture_frames', { times, includeDataUrls: true, ...stale }, handlerOpts),
            );
            const capFrames = (
              capRes.data as { result?: { frames?: Array<{ time: number; dataUrl?: string }> } } | null
            )?.result?.frames;

            if (!capRes.ok || !Array.isArray(capFrames) || !capFrames.length) {
              report.ok = false;
              report.error = capRes.text || 'Frame capture failed';
              continue;
            }

            const sceneSlug = report.relPath.replace(/[\\/]/g, '__').replace(/\.json$/i, '');
            const sceneSnapDir = join(snapshotsDir, sceneSlug);
            if (updateSnapshots) mkdirSync(sceneSnapDir, { recursive: true });

            for (let idx = 0; idx < capFrames.length; idx++) {
              const f = capFrames[idx];
              if (typeof f.dataUrl !== 'string' || !f.dataUrl) {
                report.ok = false;
                report.frames.push({
                  time: f.time,
                  status: 'failed',
                  snapshotPath: join(sceneSnapDir, `frame_${String(idx).padStart(3, '0')}.png`),
                  error: 'Captured frame missing image dataUrl',
                });
                continue;
              }
              const snapFile = join(sceneSnapDir, `frame_${String(idx).padStart(3, '0')}.png`);
              const actualBuf = decodePngDataUrl(f.dataUrl);

              if (updateSnapshots) {
                writeFileSync(snapFile, actualBuf);
                report.frames.push({
                  time: f.time,
                  status: 'updated',
                  snapshotPath: snapFile,
                  compare: {
                    ok: true,
                    exact: true,
                    diffPercent: 0,
                    diffPixels: 0,
                    totalPixels: 0,
                    actualSha256: createHash('sha256').update(actualBuf).digest('hex'),
                    expectedSha256: createHash('sha256').update(actualBuf).digest('hex'),
                  },
                });
                continue;
              }

              if (!existsSync(snapFile)) {
                report.ok = false;
                report.frames.push({
                  time: f.time,
                  status: 'failed',
                  snapshotPath: snapFile,
                  error: `Missing baseline snapshot (${snapFile}). Re-run with --update-snapshots to record baselines.`,
                });
                continue;
              }

              const expectedBuf = readFileSync(snapFile);
              const compare = comparePngBuffers(actualBuf, expectedBuf, {
                maxDiffPercent: tolerance,
                channelThreshold,
              });
              if (!compare.ok) report.ok = false;
              report.frames.push({
                time: f.time,
                status: compare.ok ? 'passed' : 'failed',
                snapshotPath: snapFile,
                compare,
                ...(compare.ok ? {} : { error: compare.note || `Pixel diff ${compare.diffPercent}% > ${tolerance}%` }),
              });
            }
          }
        });
      } catch (e) {
        return failWith(parsed.json, 'test', e instanceof Error ? e.message : String(e), 1, { reports });
      }
    }

    const passedCount = reports.filter((r) => r.ok).length;
    const failedCount = reports.length - passedCount;
    const ok = failedCount === 0;

    if (parsed.json) {
      emitJson('test', {
        ok,
        offline,
        updateSnapshots,
        tolerance,
        channelThreshold,
        snapshotsDir,
        totalScenes: reports.length,
        passedScenes: passedCount,
        failedScenes: failedCount,
        reports,
      });
      return ok ? 0 : 1;
    }

    console.log(
      `PinePaper Test (${reports.length} scene(s), ${offline ? 'offline' : `tolerance=${tolerance}%`}${updateSnapshots ? ', update-snapshots' : ''})\n`,
    );
    for (const r of reports) {
      console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.relPath}${r.error ? ` — ${r.error}` : ''}`);
      for (const f of r.findings.filter((x) => x.severity === 'error')) {
        console.log(`       error: ${f.path ? `${f.path}: ` : ''}${f.message}`);
      }
      for (const fr of r.frames) {
        const diffNote = fr.compare ? ` (${fr.compare.diffPercent}% diff)` : '';
        console.log(`       frame t=${fr.time}s: ${fr.status.toUpperCase()}${diffNote}${fr.error ? ` — ${fr.error}` : ''}`);
      }
    }
    console.log(`\nSummary: ${passedCount} passed, ${failedCount} failed`);
    return ok ? 0 : 1;
  },
};
