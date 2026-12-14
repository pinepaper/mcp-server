/**
 * `pinepaper-mcp render [file-or-dir]` — Compile and export a PinePaper scene or batch
 * into MP4, WebM, GIF, APNG, SVG, PNG, PDF, or standalone HTML.
 */

import { copyFileSync, mkdirSync, rmSync, statSync, writeFileSync } from '../../utils/fs.js';
import { basename, dirname, resolve } from 'node:path';
import { createVideoContactSheet, sha256OfFile } from '../../tools/export-file-receipt.js';
import { expandBatchMacros } from '../../tools/batch-macros.js';
import { auditBatchDesignDepth } from '../../tools/craft-audit.js';
import { computeStaticBatchDiagnostics, handleToolCall, type BatchInlineDiagnostics } from '../../tools/handlers.js';
import { boolFlag, numFlag, strFlag } from '../args.js';
import { env } from '../../utils/env.js';
import { readAssetLockFile, validateCanonicalProject, verifyAssetLock } from '../canonical-ir.js';
import { emitJson, extractToolJson, failWith, resolveSceneInput, type ResolvedSceneInput } from '../output.js';
import { confineManifestPath } from '../safe-path.js';
import { loadSceneIntoStudio, normalizeBatchPayload, withCliBrowser } from '../scene-runner.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

const SUPPORTED_FORMATS = new Set(['mp4', 'webm', 'gif', 'apng', 'svg', 'png', 'pdf', 'html', 'sheet']);
const SUPPORTED_CODECS = new Set(['h264', 'hevc', 'h265', 'hevc10', 'h265-10bit', 'hevc-10bit', 'av1']);
const SUPPORTED_COLOR_SPACES = new Set(['bt709', 'bt709-limited']);

const HELP = `PinePaper Render

Build and export a PinePaper project folder, .pp.json, .batch.json, or .pinepaper.json file.

USAGE:
  pinepaper-mcp render [file-or-dir] [options]

OPTIONS:
  -o, --output, --out <path>  Output file path (defaults to pinepaper.json export.output or renders/<name>.<ext>)
  -f, --format <fmt>        mp4 (default), webm, gif, apng, svg, png, pdf, html, sheet
  --sheet-only              Fast ~2s 2x2 4-frame PNG preview sheet without full video encode (alias for -f sheet)
  --lock <path>             Verify pinned fonts/assets against assets.lock before rendering
  --strict-engine           Fail if assets.lock engineVersion differs from scene
  --platform <preset>       Target platform preset (auto, youtube, tiktok, instagram-post, etc.)
  --fps <n>                 Frame rate for video exports (e.g. 30, 60, 29.97)
  --duration <sec>          Video duration in seconds
  --quality <lvl>           draft (or low), standard (or medium), high
  --codec <name>            MP4 codec: h264 (default), hevc, h265, hevc10, h265-10bit, hevc-10bit, av1
  --color-space <cs>        MP4 color space: bt709 or bt709-limited
  --deband                  Smooth banding across gradients during MP4/WebM export
  --encoder <name>          MP4 encoder: browser (default), x264, x265, x265-10bit, hevc-vt-10bit, hevc-nvenc-10bit, or hevc-vaapi-10bit (requires PINEPAPER_ALLOW_FFMPEG=1)
  --bit-depth <8|10>        MP4 pipeline bit depth: 8 (default) or 10 (requires a 10-bit HEVC encoder)
  --warm                    Keep launched Chrome alive as a warm daemon for subsequent CLI runs (it stops itself
                            after PINEPAPER_WARM_IDLE_SECONDS, default 300, with no run attached)
  --no-warm                 Use a fresh browser of its own: do not reuse a warm one, and leave none running
  --deterministic           Request deterministic frame timing & encode
  --audio-codec <any|aac>   Require AAC audio for MP4 (fails fast if unavailable)
  --allow-code              Allow custom relations/hooks in loaded scene
  --allow-local-files       Let the render read local files (a saved .pinepaper.json project, image paths); off by default
  --allow-stale-build       Export even if the studio page is on an old build (default: refused, nothing exported)
  --studio-url <url>        Override Studio URL
  --sheet, --contact-sheet <path>  Write a 2x2 4-frame preview PNG sheet from rendered video (requires PINEPAPER_ALLOW_FFMPEG=1)
  --json                    Emit machine-readable JSON output
  -h, --help                Show help`;

function mapQuality(raw?: string): 'draft' | 'standard' | 'high' | undefined {
  if (!raw) return undefined;
  const v = raw.toLowerCase();
  if (v === 'low' || v === 'draft') return 'draft';
  if (v === 'medium' || v === 'standard') return 'standard';
  if (v === 'high') return 'high';
  return undefined;
}

/** Where a render goes when neither -o nor the manifest names a file: renders/<scene name>.<ext> in the project. */
function defaultOutputPath(input: ResolvedSceneInput, format: string): string {
  const base = basename(input.filePath).replace(/\.(pp|batch|pinepaper)\.json$|\.json$/i, '') || 'output';
  return resolve(input.dir, 'renders', `${base}.${format}`);
}

const STILL_FORMATS = new Set(['png', 'pdf', 'jpg', 'jpeg', 'webp']);

/**
 * fps and duration for an export. The manifest's describe its video; a still (png, pdf) has neither, and the export
 * refuses an fps for one, so `render -f png` failed on every starter. For a still only a flag the person typed is
 * passed (and the export says why it is refused).
 */

/**
 * The part of an export reply that says what was rendered and how far to trust it, for `render --json`: which studio
 * build drew it, whether the file repeats byte for byte, and every warning the export raised. The command used to
 * print the hash and drop these, so a script could not tell which build made a file or that a warning had been raised.
 */
export function renderReceipt(data: Record<string, unknown> | null | undefined): {
  studioBuild?: string;
  liveBuild?: string;
  bitExact?: boolean;
  warnings: Array<{ code?: string; message: string }>;
} {
  const d = data ?? {};
  const video = (d.video ?? {}) as Record<string, unknown>;
  const fidelity = (d.fidelity ?? {}) as { warnings?: unknown };
  const warnings: Array<{ code?: string; message: string }> = [];
  for (const w of Array.isArray(fidelity.warnings) ? fidelity.warnings : []) {
    if (typeof w === 'string') warnings.push({ message: w });
    else if (w && typeof w === 'object' && typeof (w as { message?: unknown }).message === 'string') {
      const { code, message } = w as { code?: unknown; message: string };
      warnings.push(typeof code === 'string' ? { code, message } : { message });
    }
  }
  if (typeof d.warning === 'string' && d.warning) warnings.push({ message: d.warning });
  return {
    ...(typeof d.studioBuild === 'string' ? { studioBuild: d.studioBuild } : {}),
    ...(typeof d.liveBuild === 'string' ? { liveBuild: d.liveBuild } : {}),
    ...(typeof video.bitExact === 'boolean' ? { bitExact: video.bitExact } : {}),
    warnings,
  };
}

export const BATCH_OP_COUNT_WARNING_THRESHOLD = 600;

export function batchOpCountWarning(input: ResolvedSceneInput): { code: string; message: string } | null {
  if (input.kind !== 'batch') return null;
  const ops = normalizeBatchPayload(input.parsed).operations;
  if (!Array.isArray(ops) || ops.length <= BATCH_OP_COUNT_WARNING_THRESHOLD) return null;
  return {
    code: 'batch_op_count_high',
    message: `Batch contains ${ops.length} operations; pack repeated shapes into create_many, merge static strokes into compound SVG pathData, and target <= 300 ops with timeline globs for faster renders.`,
  };
}

function withOpWarning<T extends { warnings: Array<{ code?: string; message: string }> }>(
  receipt: T,
  extra: { code?: string; message: string } | null,
): T {
  return extra ? { ...receipt, warnings: [...receipt.warnings, extra] } : receipt;
}

export function timingFor(
  format: string,
  flags: { fps?: number; duration?: number },
  cfg: { fps?: number; duration?: number },
): { fps?: number; duration?: number } {
  const still = STILL_FORMATS.has(format);
  return { fps: flags.fps ?? (still ? undefined : cfg.fps), duration: flags.duration ?? (still ? undefined : cfg.duration) };
}

export const renderCommand: CliCommand = {
  name: 'render',
  category: 'Quality & Rendering',
  summary: 'Export a PinePaper scene or batch to MP4, WebM, GIF, APNG, SVG, PNG, PDF, or HTML',
  usage: 'pinepaper-mcp render [file-or-dir] [-o out.mp4] [-f mp4|webm|svg|html] [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, renderCommand, {
      output: { type: 'string', short: 'o' },
      out: { type: 'string' },
      format: { type: 'string', short: 'f' },
      lock: { type: 'string' },
      'strict-engine': { type: 'boolean' },
      platform: { type: 'string' },
      fps: { type: 'number' },
      duration: { type: 'number' },
      quality: { type: 'string' },
      codec: { type: 'string' },
      'color-space': { type: 'string' },
      deband: { type: 'boolean' },
      encoder: { type: 'string' },
      'bit-depth': { type: 'number' },
      warm: { type: 'boolean' },
      'no-warm': { type: 'boolean' },
      deterministic: { type: 'boolean' },
      'audio-codec': { type: 'string' },
      'allow-code': { type: 'boolean' },
      'allow-local-files': { type: 'boolean' },
      'allow-stale-build': { type: 'boolean' },
      'studio-url': { type: 'string' },
      sheet: { type: 'string' },
      'contact-sheet': { type: 'string' },
      'sheet-only': { type: 'boolean' },
    });
    if (parsed.kind !== 'ok') return parsed.code;

    let input: ResolvedSceneInput;
    try {
      input = resolveSceneInput(parsed.parsed.positionals[0] || '.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (parsed.json) emitJson('render', { ok: false, error: msg });
      else console.error(`pinepaper-mcp render: ${msg}`);
      return 1;
    }

    const cfg = input.projectConfig?.export || {};
    const sheetOnlyFlag = boolFlag(parsed.parsed.flags, 'sheet-only') === true;
    const format = sheetOnlyFlag ? 'sheet' : (strFlag(parsed.parsed.flags, 'format') || cfg.format || 'mp4').toLowerCase();
    if (!SUPPORTED_FORMATS.has(format)) {
      return failWith(parsed.json, 'render', `Unsupported format "${format}". Supported: ${[...SUPPORTED_FORMATS].join(', ')}.`, 2);
    }

    const qualityRaw = strFlag(parsed.parsed.flags, 'quality') || cfg.quality;
    const quality = mapQuality(qualityRaw);
    if (qualityRaw && !quality) {
      return failWith(parsed.json, 'render', `Invalid --quality "${qualityRaw}". Use draft (low), standard (medium), or high.`, 2);
    }

    const encoderRaw = strFlag(parsed.parsed.flags, 'encoder')?.toLowerCase();
    const tenBitEncoders = new Set(['x265-10bit', 'hevc-vt-10bit', 'hevc-nvenc-10bit', 'hevc-vaapi-10bit']);
    const validEncoders = new Set(['browser', 'x264', 'x265', ...tenBitEncoders]);
    if (encoderRaw && !validEncoders.has(encoderRaw)) {
      return failWith(parsed.json, 'render', `Invalid --encoder "${encoderRaw}". Use browser, x264, x265, x265-10bit, hevc-vt-10bit, hevc-nvenc-10bit, or hevc-vaapi-10bit.`, 2);
    }

    const bitDepthRaw = numFlag(parsed.parsed.flags, 'bit-depth');
    if (bitDepthRaw !== undefined && bitDepthRaw !== 8 && bitDepthRaw !== 10) {
      return failWith(parsed.json, 'render', `Invalid --bit-depth "${bitDepthRaw}". Use 8 or 10.`, 2);
    }
    if (bitDepthRaw === 10 && (!encoderRaw || !tenBitEncoders.has(encoderRaw))) {
      return failWith(parsed.json, 'render', '--bit-depth 10 requires --encoder x265-10bit, hevc-vt-10bit, hevc-nvenc-10bit, or hevc-vaapi-10bit.', 2);
    }

    const codecRaw = strFlag(parsed.parsed.flags, 'codec')?.toLowerCase();
    if (codecRaw && !SUPPORTED_CODECS.has(codecRaw)) {
      return failWith(parsed.json, 'render', `Invalid --codec "${codecRaw}". Use ${[...SUPPORTED_CODECS].join(', ')}.`, 2);
    }

    const colorSpaceRaw = strFlag(parsed.parsed.flags, 'color-space')?.toLowerCase();
    if (colorSpaceRaw && !SUPPORTED_COLOR_SPACES.has(colorSpaceRaw)) {
      return failWith(parsed.json, 'render', `Invalid --color-space "${colorSpaceRaw}". Use bt709 or bt709-limited.`, 2);
    }

    const debandFlag = boolFlag(parsed.parsed.flags, 'deband');

    // The manifest's export.output must stay inside the project (checked before anything runs or is written);
    // an explicit -o / --out is the person's own choice and is not restricted.
    const explicitOut = strFlag(parsed.parsed.flags, 'output') || strFlag(parsed.parsed.flags, 'out');
    let desiredOut: string | null = null;
    if (explicitOut) {
      desiredOut = resolve(explicitOut);
    } else if (typeof cfg.output === 'string' && cfg.output) {
      const confined = confineManifestPath(input.dir, cfg.output);
      if (!confined.ok) return failWith(parsed.json, 'render', confined.error, 1);
      desiredOut = confined.path;
    }

    const explicitSheet = strFlag(parsed.parsed.flags, 'sheet') || strFlag(parsed.parsed.flags, 'contact-sheet');
    const desiredSheet = explicitSheet ? resolve(explicitSheet) : null;

    // Fail-fast Canonical IR + assets.lock verification BEFORE launching Chrome
    const lockFlag = strFlag(parsed.parsed.flags, 'lock');
    const strictEngine = boolFlag(parsed.parsed.flags, 'strict-engine') === true;
    let resolvedLockPath: string | null = null;
    if (lockFlag) {
      resolvedLockPath = resolve(lockFlag);
    } else if (typeof input.projectConfig?.lock === 'string' && input.projectConfig.lock.trim()) {
      const confined = confineManifestPath(input.dir, input.projectConfig.lock.trim(), 'lock');
      if (!confined.ok) return failWith(parsed.json, 'render', confined.error, 1);
      resolvedLockPath = confined.path;
    }

    let lockVerified = false;
    const lockWarnings: string[] = [];
    if (input.kind === 'project') {
      const projVal = validateCanonicalProject(input.parsed);
      if (!projVal.valid) {
        return failWith(parsed.json, 'render', `Invalid project document: ${projVal.errors.join('; ')}`, 1, { validation: projVal });
      }
      if (resolvedLockPath) {
        try {
          const expectedLock = readAssetLockFile(resolvedLockPath);
          const verification = verifyAssetLock(input.parsed, expectedLock, { strictEngine });
          if (!verification.ok) {
            return failWith(
              parsed.json,
              'render',
              `Asset lock verification failed (${resolvedLockPath}): ${verification.errors.join('; ')}`,
              1,
              { lockPath: resolvedLockPath, lockVerification: verification },
            );
          }
          lockVerified = true;
          lockWarnings.push(...verification.warnings);
        } catch (e) {
          return failWith(
            parsed.json,
            'render',
            e instanceof Error ? e.message : String(e),
            1,
            { lockPath: resolvedLockPath },
          );
        }
      }
    } else if (resolvedLockPath) {
      return failWith(
        parsed.json,
        'render',
        `--lock (${resolvedLockPath}) requires a saved project document ("kind": "pinepaper.project", e.g. .pp.json).`,
        2,
      );
    }
    const allowCode = boolFlag(parsed.parsed.flags, 'allow-code') === true;
    const allowLocalFiles = boolFlag(parsed.parsed.flags, 'allow-local-files') === true;
    const studioUrl = strFlag(parsed.parsed.flags, 'studio-url');
    const noWarmFlag = boolFlag(parsed.parsed.flags, 'no-warm') === true;
    const warmFlag = boolFlag(parsed.parsed.flags, 'warm') === true;
    const keepWarm = noWarmFlag ? false : warmFlag ? true : undefined;
    const stale = boolFlag(parsed.parsed.flags, 'allow-stale-build') === true ? { allowStaleBuild: true } : {};
    const platform = strFlag(parsed.parsed.flags, 'platform') || cfg.platform || 'auto';
    // The manifest's fps and duration describe its video. A still (png, pdf) has neither, and the export refuses an
    // fps for one, so `render -f png` failed on every starter. Only a flag the person typed is passed for a still.
    const { fps, duration } = timingFor(format, { fps: numFlag(parsed.parsed.flags, 'fps'), duration: numFlag(parsed.parsed.flags, 'duration') }, cfg);
    const deterministic = boolFlag(parsed.parsed.flags, 'deterministic') ?? cfg.deterministic;
    const audioCodec = strFlag(parsed.parsed.flags, 'audio-codec') || cfg.audioCodec;
    const opWarning = batchOpCountWarning(input);
    let craftHints: string[] = [];
    let diagnostics: BatchInlineDiagnostics | undefined;
    if (input.kind === 'batch') {
      try {
        const rawOps = normalizeBatchPayload(input.parsed).operations as Array<Record<string, unknown>>;
        const expandedOps = expandBatchMacros(rawOps);
        craftHints = auditBatchDesignDepth(expandedOps as ReadonlyArray<Record<string, unknown>>, duration ?? 4);
        diagnostics = computeStaticBatchDiagnostics(expandedOps as ReadonlyArray<Record<string, unknown>>, duration ?? 4);
      } catch {
        craftHints = [];
      }
    }

    const quietBoot = !parsed.json && boolFlag(parsed.parsed.flags, 'verbose') !== true && !env('PINEPAPER_VERBOSE');
    const origConsoleError = console.error;
    if (quietBoot) {
      console.error = (...errArgs: unknown[]) => {
        if (typeof errArgs[0] === 'string' && (errArgs[0].startsWith('[PinePaper]') || errArgs[0].startsWith('[AgentSession]'))) return;
        origConsoleError.apply(console, errArgs);
      };
    }
    try {
      const result = await withCliBrowser({ studioUrl, headless: true, allowCode, allowLocalFiles, keepWarm, noWarm: noWarmFlag }, async (_ctl, handlerOpts) => {
        const loaded = await loadSceneIntoStudio(input, handlerOpts, allowCode);
        if (!loaded.ok) return { ok: false as const, error: loaded.error || 'Scene load failed', loadMs: loaded.loadMs };

        const expStart = Date.now();
        if (format === 'svg' || format === 'html') {
          const toolName = format === 'svg' ? 'pinepaper_export_svg' : 'pinepaper_export_widget_html';
          const extRes = extractToolJson(await handleToolCall(toolName, { ...stale }, handlerOpts));
          const payloadObj = (extRes.data as { result?: Record<string, unknown> } | null)?.result;
          const contentStr = format === 'svg' ? payloadObj?.svgString : payloadObj?.html;
          if (!extRes.ok || typeof contentStr !== 'string' || !contentStr.length) {
            return { ok: false as const, error: extRes.text || `${toolName} returned empty output`, loadMs: loaded.loadMs };
          }
          const outPath = desiredOut || defaultOutputPath(input, format);
          mkdirSync(dirname(outPath), { recursive: true });
          writeFileSync(outPath, contentStr, 'utf-8');
          const { sha256, bytes } = await sha256OfFile(outPath);
          return {
            ok: true as const,
            outputPath: outPath,
            format,
            bytes,
            sha256,
            frameDigest: undefined as string | undefined,
            frames: undefined as number | undefined,
            contactSheetPath: undefined as string | undefined,
            contactSheetWarning: undefined as string | undefined,
            ...withOpWarning(renderReceipt(extRes.data as Record<string, unknown> | null), opWarning),
            loadMs: loaded.loadMs,
            exportMs: Date.now() - expStart,
          };
        }

        const exportArgs: Record<string, unknown> = {
          platform,
          format,
          ...(duration !== undefined ? { duration } : {}),
          ...(fps !== undefined && format !== 'sheet' ? { fps } : {}),
          ...(quality && format !== 'sheet' ? { quality } : {}),
          ...(codecRaw ? { codec: codecRaw } : {}),
          ...(colorSpaceRaw ? { colorSpace: colorSpaceRaw } : {}),
          ...(debandFlag !== undefined ? { deband: debandFlag } : {}),
          ...(encoderRaw ? { encoder: encoderRaw } : {}),
          ...(bitDepthRaw !== undefined ? { bitDepth: bitDepthRaw } : {}),
          ...(deterministic !== undefined ? { deterministic } : {}),
          ...(audioCodec ? { audioCodec } : {}),
          ...stale,
        };
        const callRes = await handleToolCall('pinepaper_agent_export', exportArgs, { ...handlerOpts, saveToFile: true });
        const ext = extractToolJson(callRes);
        const exportMs = Date.now() - expStart;
        if (!ext.ok) {
          return { ok: false as const, error: ext.text || 'Export failed', loadMs: loaded.loadMs, details: ext.data };
        }
        const dataObj = (ext.data ?? {}) as { filePath?: string; fileSize?: number; file?: Record<string, unknown>; warning?: string };
        if (typeof dataObj.filePath !== 'string' || !dataObj.filePath) {
          return { ok: false as const, error: 'Export succeeded but produced no filePath.', loadMs: loaded.loadMs, details: ext.data };
        }

        const effectiveOut = format === 'sheet' ? (desiredSheet || desiredOut || defaultOutputPath(input, 'png')) : desiredOut;
        let finalPath = dataObj.filePath;
        if (effectiveOut && resolve(effectiveOut) !== resolve(dataObj.filePath)) {
          mkdirSync(dirname(effectiveOut), { recursive: true });
          copyFileSync(dataObj.filePath, effectiveOut);
          try {
            rmSync(dataObj.filePath, { force: true });
          } catch {
            /* ignore temp auto-file cleanup failure */
          }
          finalPath = effectiveOut;
        }
        const st = statSync(finalPath);
        if (st.size === 0) {
          return { ok: false as const, error: `Rendered file is empty: ${finalPath}`, loadMs: loaded.loadMs };
        }
        const receipt = (dataObj.file ?? {}) as { sha256?: string; bytes?: number; frameDigest?: string; frames?: number };
        const sha = receipt.sha256 || (await sha256OfFile(finalPath)).sha256;
        let contactSheetPath: string | undefined = format === 'sheet' ? finalPath : undefined;
        let contactSheetWarning: string | undefined;
        if (desiredSheet && (format === 'mp4' || format === 'webm' || format === 'gif')) {
          const sheetRes = await createVideoContactSheet(finalPath, desiredSheet, duration ?? 4);
          if (sheetRes.ok) contactSheetPath = sheetRes.sheetPath;
          else contactSheetWarning = sheetRes.reason;
        }
        return {
          ok: true as const,
          outputPath: finalPath,
          format,
          bytes: st.size,
          sha256: sha,
          ...(contactSheetPath ? { contactSheetPath } : {}),
          ...(contactSheetWarning ? { contactSheetWarning } : {}),
          frameDigest: receipt.frameDigest,
          frames: receipt.frames,
          warning: dataObj.warning,
          ...withOpWarning(renderReceipt(dataObj as Record<string, unknown>), opWarning),
          loadMs: loaded.loadMs,
          exportMs,
        };
      });

      if (!result.ok) {
        if (parsed.json) emitJson('render', { ...result, file: input.filePath, format });
        else console.error(`Render failed: ${result.error}`);
        return 1;
      }

      if (parsed.json) {
        emitJson('render', {
          source: input.filePath,
          ...(lockVerified ? { lockVerified: true, lockPath: resolvedLockPath, ...(lockWarnings.length ? { lockWarnings } : {}) } : {}),
          ...(craftHints.length ? { craftHints } : {}),
          ...(diagnostics ? { diagnostics } : {}),
          ...result,
        });
        return 0;
      }

      console.log(`Rendered ${format.toUpperCase()}: ${result.outputPath} (${(result.bytes / 1024).toFixed(1)} KB${result.frames ? `, ${result.frames} frames` : ''}, ${result.loadMs + result.exportMs} ms)`);
      if (result.contactSheetPath) console.log(`  Sheet:  ${result.contactSheetPath}`);
      if (result.contactSheetWarning) console.log(`  Warn:   contactSheet skipped (${result.contactSheetWarning})`);
      if (lockVerified) console.log(`  Lock:   verified (${resolvedLockPath})`);
      for (const lw of lockWarnings) console.log(`  Warn:   ${lw}`);
      console.log(`  SHA256: ${result.sha256}`);
      if (result.studioBuild) console.log(`  Studio: ${result.studioBuild}${result.bitExact === undefined ? '' : result.bitExact ? ' (file repeats byte for byte)' : ' (file does not repeat byte for byte)'}`);
      for (const w of result.warnings) console.log(`  Warn:   ${w.code ? w.code + ': ' : ''}${w.message}`);
      for (const ch of craftHints) console.log(`  Craft:  ${ch}`);
      if (diagnostics && (diagnostics.overlapCount > 0 || diagnostics.clippedIds.length > 0 || diagnostics.frozenAfterSec !== null)) {
        console.log(`  Diag:   overlap=${diagnostics.overlapCount}, clipped=[${diagnostics.clippedIds.join(',')}], heroMotion=${diagnostics.heroMotionPct}%, frozenAfter=${diagnostics.frozenAfterSec === null ? 'none' : diagnostics.frozenAfterSec + 's'}`);
      }
      return 0;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (parsed.json) emitJson('render', { ok: false, error: msg });
      else console.error(`pinepaper-mcp render: ${msg}`);
      return 1;
    } finally {
      console.error = origConsoleError;
    }
  },
};
