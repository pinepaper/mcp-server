/**
 * `pinepaper-mcp lock [file-or-dir]` — Extract, verify (--check), or canonicalize
 * a PinePaper project's deterministic Canonical Scene IR and `assets.lock`.
 */

import { dirname, join, resolve } from 'node:path';
import { mkdirSync, writeFileSync } from '../../utils/fs.js';
import { boolFlag, strFlag } from '../args.js';
import {
  extractAssetLock,
  readAssetLockFile,
  serializeCanonicalProject,
  validateCanonicalProject,
  verifyAssetLock,
} from '../canonical-ir.js';
import { emitJson, failWith, resolveSceneInput, type ResolvedSceneInput } from '../output.js';
import { parseCommandArgs, type CliCommand } from '../types.js';

const HELP = `PinePaper Lock & Canonicalize

Extract or verify content-addressed fonts & media assets (\`assets.lock\`) and
canonicalize \`.pp.json\` / \`.pinepaper.json\` scenes offline.

USAGE:
  pinepaper-mcp lock [file-or-dir] [options]

OPTIONS:
  -o, --output, --out <path>   Lockfile path (default: <scene-dir>/assets.lock)
  --check                      Verify scene matches existing lockfile (exit 0 on match, 1 on drift)
  --canonicalize               Rewrite input scene (or --write-canonical target) as deterministic canonical IR
  --write-canonical <path>     Write canonical IR to an explicit file instead of overwriting input
  --strict-engine              Fail --check when engineVersion differs from lockfile
  --json                       Emit machine-readable JSON output
  -h, --help                   Show help`;

export const lockCommand: CliCommand = {
  name: 'lock',
  category: 'Quality & Rendering',
  summary: 'Generate or verify assets.lock and canonicalize scene.pp.json IR offline',
  usage: 'pinepaper-mcp lock [file-or-dir] [-o assets.lock] [--check] [--canonicalize] [--json]',
  helpText: HELP,
  async run(argv) {
    const parsed = parseCommandArgs(argv, lockCommand, {
      output: { type: 'string', short: 'o' },
      out: { type: 'string' },
      check: { type: 'boolean' },
      canonicalize: { type: 'boolean' },
      'write-canonical': { type: 'string' },
      'strict-engine': { type: 'boolean' },
    });
    if (parsed.kind !== 'ok') return parsed.code;

    let input: ResolvedSceneInput;
    try {
      input = resolveSceneInput(parsed.parsed.positionals[0] || '.');
    } catch (e) {
      return failWith(parsed.json, 'lock', e instanceof Error ? e.message : String(e), 1);
    }

    if (input.kind !== 'project') {
      return failWith(
        parsed.json,
        'lock',
        `${input.filePath} is a batch spec. \`lock\` requires a saved project document ("kind": "pinepaper.project", e.g. scene.pp.json).`,
        2,
      );
    }

    const validation = validateCanonicalProject(input.parsed, input.rawText);
    if (!validation.valid) {
      return failWith(parsed.json, 'lock', `Invalid project document: ${validation.errors.join('; ')}`, 1, { validation });
    }

    const explicitLockOut = strFlag(parsed.parsed.flags, 'output') || strFlag(parsed.parsed.flags, 'out');
    const lockPath = resolve(explicitLockOut || join(input.dir, input.projectConfig?.lock || 'assets.lock'));
    const checkOnly = boolFlag(parsed.parsed.flags, 'check') === true;
    const doCanonicalize = boolFlag(parsed.parsed.flags, 'canonicalize') === true;
    const writeCanonicalPath = strFlag(parsed.parsed.flags, 'write-canonical');
    const strictEngine = boolFlag(parsed.parsed.flags, 'strict-engine') === true;

    let canonicalTarget: string | null = null;
    if (doCanonicalize || writeCanonicalPath) {
      const canonicalJson = serializeCanonicalProject(input.parsed);
      canonicalTarget = resolve(writeCanonicalPath || input.filePath);
      mkdirSync(dirname(canonicalTarget), { recursive: true });
      writeFileSync(canonicalTarget, canonicalJson, 'utf-8');
    }

    if (checkOnly) {
      let expectedLock;
      try {
        expectedLock = readAssetLockFile(lockPath);
      } catch (e) {
        return failWith(parsed.json, 'lock', e instanceof Error ? e.message : String(e), 1, { lockPath });
      }
      const verification = verifyAssetLock(input.parsed, expectedLock, { strictEngine });
      if (parsed.json) {
        emitJson('lock', {
          mode: 'check',
          file: input.filePath,
          lockPath,
          ...(canonicalTarget ? { canonicalPath: canonicalTarget } : {}),
          ...verification,
        });
      } else if (verification.ok) {
        console.log(`Lock OK: ${lockPath} (${verification.actual.fonts.length} font(s), ${verification.actual.assets.length} asset(s))`);
        for (const w of verification.warnings) console.log(`  Warn: ${w}`);
      } else {
        console.error(`Lock FAILED (${lockPath}):`);
        for (const err of verification.errors) console.error(`  - ${err}`);
      }
      return verification.ok ? 0 : 1;
    }

    const lockManifest = extractAssetLock(input.parsed);
    mkdirSync(dirname(lockPath), { recursive: true });
    writeFileSync(lockPath, `${JSON.stringify(lockManifest, null, 2)}\n`, 'utf-8');

    if (parsed.json) {
      emitJson('lock', {
        ok: true,
        mode: 'write',
        file: input.filePath,
        lockPath,
        ...(canonicalTarget ? { canonicalPath: canonicalTarget } : {}),
        lock: lockManifest,
      });
      return 0;
    }

    console.log(`Wrote lockfile: ${lockPath} (${lockManifest.fonts.length} font(s), ${lockManifest.assets.length} asset(s))`);
    if (canonicalTarget) console.log(`Canonicalized: ${canonicalTarget}`);
    return 0;
  },
};
