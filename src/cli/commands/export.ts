/**
 * `pinepaper-mcp export [file-or-dir] --target react|html` —
 * One-way deterministic Scene IR export with capability-report diagnostics.
 */

import { resolve } from 'node:path';
import { boolFlag, strFlag } from '../args.js';
import { readAssetLockFile, validateCanonicalProject, verifyAssetLock } from '../canonical-ir.js';
import {
  exportCanonicalProject,
  writeExportBundle,
  type ExportTarget,
} from '../export-adapters.js';
import { emitJson, failWith, resolveSceneInput, type ResolvedSceneInput } from '../output.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

const HELP = `PinePaper One-Way Code Exporter

Compile a canonical \`scene.pp.json\` project into a deterministic React TSX
component bundle or HTML5/SVG timeline composition alongside \`capability-report.json\`.

USAGE:
  pinepaper-mcp export [file-or-dir] --target <react|html> [options]

OPTIONS:
  -t, --target <target>        Export target: react | html (required)
  -o, --out, --output <dir>    Output directory (default: ./<target>-export)
  --lock <path>                Verify scene fonts/assets against assets.lock before exporting
  --strict-engine              Fail --lock verification on engineVersion mismatch
  --strict                     Exit 1 if capability-report.json lists any unsupported features
  --report-only                Evaluate and emit capability report without writing files
  --composition-id <id>        React composition ID (default: scene name)
  --title <text>               HTML document title (default: scene name)
  --json                       Emit machine-readable JSON output
  -h, --help                   Show help`;

export const exportCommand: CliCommand = {
  name: 'export',
  category: 'Quality & Rendering',
  summary: 'Export scene.pp.json to React TSX or HTML5 timeline with capability reports',
  usage: 'pinepaper-mcp export [file-or-dir] --target react|html [-o dir] [--strict] [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, exportCommand, {
      target: { type: 'string', short: 't' },
      out: { type: 'string' },
      output: { type: 'string', short: 'o' },
      lock: { type: 'string' },
      strict: { type: 'boolean' },
      'strict-engine': { type: 'boolean' },
      'report-only': { type: 'boolean' },
      'composition-id': { type: 'string' },
      title: { type: 'string' },
    });
    if (parsed.kind !== 'ok') return parsed.code;

    const rawTarget = (strFlag(parsed.parsed.flags, 'target') || '').trim().toLowerCase();
    if (rawTarget !== 'react' && rawTarget !== 'html') {
      return failWith(
        parsed.json,
        'export',
        `Missing or invalid --target "${rawTarget}". Expected "react" or "html".`,
        2,
      );
    }
    const target: ExportTarget = rawTarget;

    let input: ResolvedSceneInput;
    try {
      input = resolveSceneInput(parsed.parsed.positionals[0] || '.');
    } catch (e) {
      return failWith(parsed.json, 'export', e instanceof Error ? e.message : String(e), 1);
    }

    if (input.kind !== 'project') {
      return failWith(
        parsed.json,
        'export',
        `${input.filePath} is a batch spec. \`export --target\` requires a saved project document ("kind": "pinepaper.project", e.g. scene.pp.json).`,
        2,
      );
    }

    const validation = validateCanonicalProject(input.parsed, input.rawText);
    if (!validation.valid) {
      return failWith(parsed.json, 'export', `Invalid project document: ${validation.errors.join('; ')}`, 1, { validation });
    }

    const lockPath = strFlag(parsed.parsed.flags, 'lock');
    const strictEngine = boolFlag(parsed.parsed.flags, 'strict-engine') === true;
    if (lockPath) {
      try {
        const expectedLock = readAssetLockFile(resolve(lockPath));
        const verification = verifyAssetLock(input.parsed, expectedLock, { strictEngine });
        if (!verification.ok) {
          return failWith(
            parsed.json,
            'export',
            `assets.lock verification failed: ${verification.errors.join('; ')}`,
            1,
            { lockPath: resolve(lockPath), lockVerification: verification },
          );
        }
      } catch (e) {
        return failWith(parsed.json, 'export', e instanceof Error ? e.message : String(e), 1, { lockPath: resolve(lockPath) });
      }
    }

    const strict = boolFlag(parsed.parsed.flags, 'strict') === true;
    const reportOnly = boolFlag(parsed.parsed.flags, 'report-only') === true;
    const compositionId = strFlag(parsed.parsed.flags, 'composition-id');
    const title = strFlag(parsed.parsed.flags, 'title');
    const explicitOut = strFlag(parsed.parsed.flags, 'out') || strFlag(parsed.parsed.flags, 'output');
    const outDir = resolve(explicitOut || `./${target}-export`);

    const bundle = exportCanonicalProject(input.parsed, target, { compositionId, title });
    const report = bundle.capabilityReport;

    if (strict && report.summary.unsupported > 0) {
      return failWith(
        parsed.json,
        'export',
        `Strict capability check failed: ${report.summary.unsupported} unsupported feature(s) for ${target}.`,
        1,
        { target, capabilityReport: report },
      );
    }

    let writtenFiles: string[] = [];
    if (!reportOnly) {
      writtenFiles = writeExportBundle(outDir, bundle);
    }

    const fileList = Object.keys(bundle.files).sort();

    if (parsed.json) {
      emitJson('export', {
        ok: true,
        target,
        reportOnly,
        ...(reportOnly ? {} : { outDir, writtenCount: writtenFiles.length }),
        files: fileList,
        capabilityReport: report,
      });
      return 0;
    }

    console.log(
      `PinePaper Export (${target}${reportOnly ? ', report-only' : ` -> ${outDir}`})`,
    );
    console.log(
      `  Fidelity: ${report.summary.fidelityScore}/100 `
      + `(native=${report.summary.native}, approximated=${report.summary.approximated}, unsupported=${report.summary.unsupported})`,
    );
    if (!reportOnly) {
      console.log(`  Written:  ${writtenFiles.length} file(s)`);
    }
    for (const w of report.warnings) {
      console.log(`  Warn: ${w}`);
    }
    return 0;
  },
};
