/**
 * `pinepaper-mcp check [file-or-dir]` (aliases: `validate`, `lint`) —
 * Run offline schema/macro/vocabulary validation and live Studio scene + lint checks.
 */

import { resolve } from 'node:path';
import { inspectSceneAudioVideoSync, probeMediaAvSync, type MediaAvSyncResult } from '../av-sync.js';
import { readAssetLockFile, serializeCanonicalProject, validateCanonicalProject, verifyAssetLock } from '../canonical-ir.js';
import { buildCapabilityReport, type CapabilityReport, type ExportTarget } from '../export-adapters.js';
import { confineManifestPath } from '../safe-path.js';
import { detectBatchPropertyTypos, detectBatchRelationOptionViolations, validateBatchVocabulary } from '../../ontology/hints.js';
import { BatchMacroError, batchPreflightView, expandBatchMacros } from '../../tools/batch-macros.js';
import { collectBatchRiggingWarnings, compactRenamedArguments, normalizeBatchOperationNames } from '../../tools/batch-op-names.js';
import { buildOcclusionNotice, lintForegroundOverText } from '../../tools/scene-geometry-lint.js';
import { PATTERN_KINDS } from '../../tools/engine-lists.js';
import { batchOpIgnoredPaths, CUSTOM_RELATION_NAMES, handleToolCall, normalizeBatchEasingAliases } from '../../tools/handlers.js';
import { normalizeBatchDashAliases, normalizeBatchLineAliases } from '../../types/code-generator.js';
import { compileBatchTimelines } from '../../tools/timeline.js';
import { AgentBatchExecuteInputSchema } from '../../types/schemas.js';
import { boolFlag, numFlag, strFlag } from '../args.js';
import { findBadItemRefs } from '../batch-refs.js';
import { emitJson, extractToolJson, failWith, formatCheckLine, resolveSceneInput, type ResolvedSceneInput } from '../output.js';
import { loadSceneIntoStudio, normalizeBatchPayload, withCliBrowser } from '../scene-runner.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

export interface CheckFinding {
  stage: 'offline' | 'av-sync' | 'capability' | 'validate' | 'lint';
  /** suggestion: the studio's lint proposes a relation; nothing is wrong with the scene. */
  severity: 'error' | 'warning' | 'suggestion';
  message: string;
  path?: string;
}

const HELP = `PinePaper Scene Checker

Validate a PinePaper project folder, .pp.json, .batch.json, or .pinepaper.json file.
Aliases: validate, lint

USAGE:
  pinepaper-mcp check [file-or-dir] [options]

OPTIONS:
  --offline                    Run schema, macro, canonical IR, A/V sync, and lock checks without launching Chrome
  --lock <path>                Verify pinned fonts/assets against an assets.lock file
  --strict-canonical           Fail if a .pp.json / .pinepaper.json file has volatile keys or non-canonical ordering
  --strict-engine              Fail when assets.lock engineVersion differs from scene engineVersion
  --media <path>               Probe a rendered MP4/WebM against timeline duration and A/V stream drift (via ffprobe)
  --av-tolerance <sec>         A/V duration & stream drift tolerance in seconds (default: 0.1)
  --capability-target <target> Emit target export capability diagnostics (react | html)
  --allow-code                 Allow custom relations/hooks in loaded scene
  --allow-local-files          Let the live check read local files (a saved .pinepaper.json project, image paths); off by default
  --studio-url <url>           Override Studio URL
  --json                       Emit machine-readable JSON output
  -h, --help                   Show help`;

export interface OfflineCheckOptions {
  lockPath?: string;
  strictCanonical?: boolean;
  strictEngine?: boolean;
  avTolerance?: number;
}

export function runOfflineChecks(input: ResolvedSceneInput, opts: OfflineCheckOptions = {}): CheckFinding[] {
  const findings: CheckFinding[] = [];
  if (input.kind === 'project') {
    const val = validateCanonicalProject(input.parsed, input.rawText);
    for (const err of val.errors) {
      findings.push({ stage: 'offline', severity: 'error', message: err });
    }
    for (const warn of val.warnings) {
      findings.push({ stage: 'offline', severity: 'warning', message: warn });
    }
    if (val.valid && opts.strictCanonical && !val.isCanonical) {
      let canonicalHint = 'Run `pinepaper-mcp lock --canonicalize` to write canonical deterministic JSON.';
      try {
        void serializeCanonicalProject(input.parsed);
      } catch (e) {
        canonicalHint = e instanceof Error ? e.message : String(e);
      }
      findings.push({
        stage: 'offline',
        severity: 'error',
        message: `Scene file is not canonical IR (volatile timestamp/session fields or unsorted keys). ${canonicalHint}`,
      });
    }

    let resolvedLockPath: string | null = null;
    if (opts.lockPath) {
      resolvedLockPath = resolve(opts.lockPath);
    } else if (typeof input.projectConfig?.lock === 'string' && input.projectConfig.lock.trim()) {
      const confined = confineManifestPath(input.dir, input.projectConfig.lock.trim(), 'lock');
      if (!confined.ok) {
        findings.push({ stage: 'offline', severity: 'error', message: confined.error });
        return findings;
      }
      resolvedLockPath = confined.path;
    }

    if (resolvedLockPath) {
      try {
        const expectedLock = readAssetLockFile(resolvedLockPath);
        const lockRes = verifyAssetLock(input.parsed, expectedLock, { strictEngine: opts.strictEngine });
        for (const err of lockRes.errors) {
          findings.push({ stage: 'offline', severity: 'error', path: 'assets.lock', message: err });
        }
        for (const warn of lockRes.warnings) {
          findings.push({ stage: 'offline', severity: 'warning', path: 'assets.lock', message: warn });
        }
      } catch (e) {
        findings.push({
          stage: 'offline',
          severity: 'error',
          path: 'assets.lock',
          message: e instanceof Error ? e.message : String(e),
        });
      }
    }
    const avCheck = inspectSceneAudioVideoSync(input.parsed, { toleranceSec: opts.avTolerance });
    for (const err of avCheck.errors) {
      findings.push({ stage: 'av-sync', severity: 'error', path: 'animationConfig', message: err });
    }
    for (const warn of avCheck.warnings) {
      findings.push({ stage: 'av-sync', severity: 'warning', path: 'animationConfig', message: warn });
    }
    return findings;
  }

  if (opts.lockPath) {
    findings.push({
      stage: 'offline',
      severity: 'error',
      path: 'assets.lock',
      message: '--lock verification requires a saved project document ("kind": "pinepaper.project", e.g. .pp.json).',
    });
  }

  const rawPayload = normalizeBatchPayload(input.parsed);
  const { args: payload } = normalizeBatchOperationNames(rawPayload);
  if (Array.isArray(payload.operations)) {
    payload.operations = normalizeBatchLineAliases(
      normalizeBatchEasingAliases(
        normalizeBatchDashAliases(payload.operations as Array<Record<string, unknown>>),
      ),
    );
  }
  const parsedBatch = AgentBatchExecuteInputSchema.safeParse(payload);
  if (!parsedBatch.success) {
    for (const issue of parsedBatch.error.issues) {
      findings.push({
        stage: 'offline',
        severity: 'error',
        path: issue.path.join('.'),
        message: issue.message,
      });
    }
    const avCheck = inspectSceneAudioVideoSync(input.parsed, { toleranceSec: opts.avTolerance });
    for (const err of avCheck.errors) {
      findings.push({ stage: 'av-sync', severity: 'error', path: 'animationConfig', message: err });
    }
    for (const warn of avCheck.warnings) {
      findings.push({ stage: 'av-sync', severity: 'warning', path: 'animationConfig', message: warn });
    }
    return findings;
  }

  if (!parsedBatch.data.skipValidation) {
    const { ops, paths } = batchPreflightView(parsedBatch.data.operations as ReadonlyArray<Record<string, unknown>>);
    for (const v of validateBatchVocabulary(ops, { relationType: CUSTOM_RELATION_NAMES })) {
      const hint = v.hint;
      findings.push({
        stage: 'offline',
        severity: 'error',
        path: `${paths[v.opIndex]}.${v.field}`,
        message: `Unknown ${hint.label} "${String(hint.received)}"${hint.suggestion ? ` (did you mean "${hint.suggestion}"?)` : ''}`,
      });
    }
    for (const t of detectBatchPropertyTypos(ops)) {
      findings.push({
        stage: 'offline',
        severity: 'error',
        path: `${paths[t.opIndex]}.properties.${t.property}`,
        message: `Likely property typo "${t.property}" on ${t.itemType} (did you mean "${t.suggestion}"?)`,
      });
    }
    for (const rv of detectBatchRelationOptionViolations(ops)) {
      findings.push({
        stage: 'offline',
        severity: 'error',
        path: `${paths[rv.opIndex]}.relationOptions.${rv.key}`,
        message: rv.message,
      });
    }
    for (let i = 0; i < ops.length; i++) {
      const pOp = ops[i];
      if (pOp.type !== 'pattern') continue;
      const act = typeof pOp.action === 'string' ? pOp.action : 'create';
      if (!['create', 'modify', 'remove'].includes(act)) {
        findings.push({ stage: 'offline', severity: 'error', path: `${paths[i]}.action`, message: `Invalid pattern action "${act}". Accepted: create, modify, remove.` });
      }
      if (typeof pOp.id !== 'string' || !pOp.id.trim()) {
        findings.push({ stage: 'offline', severity: 'error', path: `${paths[i]}.id`, message: 'Pattern op requires a non-empty string "id".' });
      }
      if (act === 'create') {
        if (typeof pOp.kind !== 'string' || !(PATTERN_KINDS as readonly string[]).includes(pOp.kind)) {
          findings.push({ stage: 'offline', severity: 'error', path: `${paths[i]}.kind`, message: `Pattern create requires "kind" to be one of: ${PATTERN_KINDS.join(', ')}.` });
        }
        if (!pOp.members || (Array.isArray(pOp.members) && pOp.members.length === 0)) {
          findings.push({ stage: 'offline', severity: 'error', path: `${paths[i]}.members`, message: 'Pattern create requires non-empty "members" ({ names, ids, tag } or array).' });
        }
      }
    }
  }

  // $N must name an item this batch has already made, whether or not vocabulary checks were skipped.
  for (const ref of findBadItemRefs(parsedBatch.data.operations as ReadonlyArray<Record<string, unknown>>)) {
    findings.push({ stage: 'offline', severity: 'error', path: ref.path, message: ref.message });
  }

  try {
    const expanded = expandBatchMacros(parsedBatch.data.operations as Array<Record<string, unknown>>);
    if (expanded.some((op) => op.type === 'timeline')) {
      const tl = compileBatchTimelines(expanded);
      for (const e of tl.errors) {
        findings.push({ stage: 'offline', severity: 'error', path: e.path, message: e.message });
      }
    }
    for (const w of lintForegroundOverText(expanded)) {
      findings.push({ stage: 'offline', severity: 'warning', path: w.itemId, message: `[${w.code}] ${w.message}` });
    }
    for (const w of collectBatchRiggingWarnings(expanded)) {
      findings.push({ stage: 'offline', severity: 'warning', path: w.skeletonId, message: `[${w.code}] ${w.message}` });
    }
  } catch (e) {
    findings.push({
      stage: 'offline',
      severity: 'error',
      message: e instanceof BatchMacroError ? e.message : (e instanceof Error ? e.message : String(e)),
    });
  }

  for (const ignored of batchOpIgnoredPaths(payload)) {
    findings.push({
      stage: 'offline',
      severity: 'warning',
      path: ignored,
      message: `Unrecognized batch field "${ignored}" will be ignored.`,
    });
  }
  return findings;
}

/** What the Studio ignored or rewrote while loading the scene, as warnings (ignoredOptions, translated arguments). */
export type LintSuggestion = { message?: string; relation?: string; type?: string; from?: string; to?: string; params?: Record<string, unknown> };

/** One warning from Studio lintScene().warnings (COLLAPSED_GROUP, UNINTENDED_OVERLAP, TEXT_CLIPS_FRAME, etc.). */
export type LintWarning = { code?: string; severity?: string; message?: string; itemId?: string };

export function lintWarningFindings(warnings: readonly LintWarning[] | undefined): CheckFinding[] {
  if (!Array.isArray(warnings)) return [];
  return warnings.map((w) => ({
    stage: 'lint' as const,
    severity: w.severity === 'error' ? 'error' : 'warning',
    ...(w.itemId ? { path: w.itemId } : {}),
    message: w.code ? `[${w.code}] ${w.message || ''}` : (w.message || 'Scene lint warning'),
  }));
}

/** One relation the studio's lint proposes, as a finding: a suggestion, with what it relates to what. */
export function lintSuggestionFinding(s: LintSuggestion): CheckFinding {
  const rel = s.type || s.relation || 'relation';
  const params = s.params && Object.keys(s.params).length ? ` ${JSON.stringify(s.params)}` : '';
  return {
    stage: 'lint',
    severity: 'suggestion',
    message: s.message || `consider ${rel}${s.from ? ` ${s.from}` : ''}${s.to ? ` -> ${s.to}` : ''}${params}`,
  };
}

export function collectLoadNotes(summary: unknown): string[] {
  const notes: string[] = [];
  const seen = new Set<unknown>();
  const walk = (v: unknown, depth: number): void => {
    if (!v || typeof v !== 'object' || depth > 4 || seen.has(v)) return;
    seen.add(v);
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.translatedArguments)) {
      const strings = o.translatedArguments.filter((t): t is string => typeof t === 'string');
      for (const t of compactRenamedArguments(strings)) notes.push(`The Studio rewrote ${t}`);
    }
    if (Array.isArray(o.results)) {
      o.results.forEach((r, i) => {
        const rec = r && typeof r === 'object' ? (r as { index?: unknown; result?: { warning?: unknown } }) : undefined;
        const inner = rec?.result;
        const at = typeof rec?.index === 'number' ? rec.index : i;
        if (inner && typeof inner.warning === 'string' && inner.warning) notes.push(`op ${at}: ${inner.warning}`);
      });
    }
    for (const child of Object.values(o)) walk(child, depth + 1);
  };
  walk(summary, 0);
  return [...new Set(notes)];
}

export const checkCommand: CliCommand = {
  name: 'check',
  aliases: ['validate', 'lint'],
  category: 'Quality & Rendering',
  summary: 'Validate scene schema/ontology offline and lint live in Studio',
  usage: 'pinepaper-mcp check [file-or-dir] [--offline] [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, checkCommand, {
      offline: { type: 'boolean' },
      lock: { type: 'string' },
      'strict-canonical': { type: 'boolean' },
      'strict-engine': { type: 'boolean' },
      media: { type: 'string' },
      'av-tolerance': { type: 'number' },
      'capability-target': { type: 'string' },
      'allow-code': { type: 'boolean' },
      'allow-local-files': { type: 'boolean' },
      'studio-url': { type: 'string' },
    });
    if (parsed.kind !== 'ok') return parsed.code;

    const offline = boolFlag(parsed.parsed.flags, 'offline') === true;
    const lockPath = strFlag(parsed.parsed.flags, 'lock');
    const strictCanonical = boolFlag(parsed.parsed.flags, 'strict-canonical') === true;
    const strictEngine = boolFlag(parsed.parsed.flags, 'strict-engine') === true;
    const mediaPath = strFlag(parsed.parsed.flags, 'media');
    const avTolerance = numFlag(parsed.parsed.flags, 'av-tolerance');
    const rawCapTarget = strFlag(parsed.parsed.flags, 'capability-target');
    const allowCode = boolFlag(parsed.parsed.flags, 'allow-code') === true;
    const allowLocalFiles = boolFlag(parsed.parsed.flags, 'allow-local-files') === true;
    const studioUrl = strFlag(parsed.parsed.flags, 'studio-url');

    let capabilityTarget: ExportTarget | null = null;
    if (rawCapTarget !== undefined) {
      const normalized = rawCapTarget.trim().toLowerCase();
      if (normalized !== 'react' && normalized !== 'html') {
        return failWith(
          parsed.json,
          'check',
          `Invalid --capability-target "${rawCapTarget}". Expected "react" or "html".`,
          2,
        );
      }
      capabilityTarget = normalized;
    }

    let input: ResolvedSceneInput;
    try {
      input = resolveSceneInput(parsed.parsed.positionals[0] || '.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (parsed.json) emitJson('check', { ok: false, errors: [{ stage: 'offline', severity: 'error', message: msg }] });
      else console.error(`pinepaper-mcp check: ${msg}`);
      return 1;
    }

    const findings: CheckFinding[] = runOfflineChecks(input, { lockPath, strictCanonical, strictEngine, avTolerance });
    const offlineErrors = findings.filter((f) => f.severity === 'error');

    let capabilityReport: CapabilityReport | null = null;
    if (capabilityTarget) {
      if (input.kind !== 'project') {
        findings.push({
          stage: 'capability',
          severity: 'error',
          message: '--capability-target requires a saved project document ("kind": "pinepaper.project").',
        });
      } else {
        capabilityReport = buildCapabilityReport(input.parsed, capabilityTarget);
        for (const entry of capabilityReport.features) {
          if (entry.status === 'unsupported' || entry.status === 'approximated') {
            findings.push({
              stage: 'capability',
              severity: 'warning',
              path: entry.feature,
              message: `[${entry.status}] ${entry.message}`,
            });
          }
        }
      }
    }

    let mediaAvSync: MediaAvSyncResult | null = null;
    if (mediaPath) {
      const sceneAv = input.kind === 'project'
        ? inspectSceneAudioVideoSync(input.parsed, { toleranceSec: avTolerance })
        : null;
      const expectedDur = sceneAv?.durationSec ?? input.projectConfig?.export?.duration ?? 5;
      mediaAvSync = await probeMediaAvSync(mediaPath, expectedDur, { toleranceSec: avTolerance });
      for (const err of mediaAvSync.errors) {
        findings.push({ stage: 'av-sync', severity: 'error', path: mediaPath, message: err });
      }
      for (const warn of mediaAvSync.warnings) {
        findings.push({ stage: 'av-sync', severity: 'warning', path: mediaPath, message: warn });
      }
    }
    let liveValidate: unknown = null;
    let liveLint: unknown = null;

    if (!offline && offlineErrors.length === 0) {
      try {
        await withCliBrowser({ studioUrl, headless: true, allowCode, allowLocalFiles }, async (_ctl, handlerOpts) => {
          const loaded = await loadSceneIntoStudio(input, handlerOpts, allowCode);
          if (!loaded.ok) {
            findings.push({ stage: 'validate', severity: 'error', message: loaded.error || 'Scene failed to load in Studio' });
            return;
          }

          for (const note of collectLoadNotes(loaded.summary)) {
            findings.push({ stage: 'validate', severity: 'warning', message: note });
          }

          const valRes = extractToolJson(await handleToolCall('pinepaper_validate_scene', {}, handlerOpts));
          const valInner = (valRes.data as { result?: { diagnostics?: Array<{ severity?: string; code?: string; message?: string }> } } | null)?.result;
          liveValidate = valInner ?? valRes.data;
          if (!valRes.ok) {
            findings.push({ stage: 'validate', severity: 'error', message: valRes.text || 'validate_scene failed' });
          } else if (Array.isArray(valInner?.diagnostics)) {
            for (const d of valInner.diagnostics) {
              findings.push({
                stage: 'validate',
                severity: d.severity === 'warning' || d.severity === 'info' ? 'warning' : 'error',
                message: d.code ? `[${d.code}] ${d.message || ''}` : (d.message || 'Validation issue'),
              });
            }
          }

          const lintRes = extractToolJson(await handleToolCall('pinepaper_lint_scene', {}, handlerOpts));
          const lintInner = (lintRes.data as {
            result?: {
              suggestions?: LintSuggestion[];
              warnings?: LintWarning[];
            };
          } | null)?.result;
          liveLint = lintInner ?? lintRes.data;
          findings.push(...lintWarningFindings(lintInner?.warnings));
          if (Array.isArray(lintInner?.suggestions)) {
            // The studio's lint proposes relations ({ from, to, type, params }): suggestions, not problems. They were
            // read as { message, relation }, which the studio does not send, so each printed as a bare
            // "Consider relation constraint" WARN.
            for (const s of lintInner.suggestions) findings.push(lintSuggestionFinding(s));
          }
        });
      } catch (e) {
        findings.push({ stage: 'validate', severity: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    }

    const errors = findings.filter((f) => f.severity === 'error');
    const warnings = findings.filter((f) => f.severity === 'warning');
    const suggestions = findings.filter((f) => f.severity === 'suggestion');
    const actionRequired = buildOcclusionNotice(
      warnings.map((w) => {
        const m = /^\[(FOREGROUND_OVER_TEXT|TEXT_OCCLUDED|PATH_OCCLUDED)\]\s*/.exec(w.message);
        return m ? { code: m[1], itemId: w.path, message: w.message } : w;
      }),
    );
    const ok = errors.length === 0;

    if (parsed.json) {
      emitJson('check', {
        ok,
        file: input.filePath,
        kind: input.kind,
        offline,
        errorCount: errors.length,
        warningCount: warnings.length,
        suggestionCount: suggestions.length,
        findings,
        ...(actionRequired ? { actionRequired } : {}),
        ...(capabilityReport ? { capabilityReport } : {}),
        ...(mediaAvSync ? { mediaAvSync } : {}),
        ...(liveValidate ? { validate: liveValidate } : {}),
        ...(liveLint ? { lint: liveLint } : {}),
      });
      return ok ? 0 : 1;
    }

    console.log(`PinePaper Check: ${input.filePath} (${input.kind}${offline ? ', offline' : ''})\n`);
    console.log(formatCheckLine(ok ? 'PASS' : 'FAIL', 'Offline check', offlineErrors.length ? `${offlineErrors.length} error(s)` : 'valid schema, macros, and vocabulary'));
    if (!offline && offlineErrors.length === 0) {
      console.log(formatCheckLine(ok ? 'PASS' : 'FAIL', 'Studio audit', `${errors.length} error(s), ${warnings.length} warning(s)${suggestions.length ? `, ${suggestions.length} relation suggestion(s)` : ''}`));
    }
    for (const f of findings) {
      const loc = f.path ? `${f.path}: ` : '';
      console.log(formatCheckLine(f.severity === 'error' ? 'FAIL' : f.severity === 'suggestion' ? 'INFO' : 'WARN', f.stage, `${loc}${f.message}`));
    }
    if (actionRequired) console.error(`\nNotice: ${actionRequired}`);
    return ok ? 0 : 1;
  },
};
