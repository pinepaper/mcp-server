#!/usr/bin/env node
/**
 * Repository-wide internal-marker & credential leak guard for public PinePaper repos.
 *
 * Scans tracked/non-ignored files in the current repository (or any directory
 * passed via `--dir <path>` / `--partner <path>`) for accidental internal-only
 * doc markers, restricted terms (kept as hashes) and real API keys.
 *
 * Usage:
 *   node scripts/check-internal-leaks.mjs
 *   node scripts/check-internal-leaks.mjs --partner /path/to/FxTool
 *   node scripts/check-internal-leaks.mjs --dir /path/to/dir [--json]
 */

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO_ROOT = resolve(HERE, '..');

// Built dynamically so this scanner file never self-matches.
export const INTERNAL_LEAK_PATTERNS = [
  {
    id: 'internal-marker',
    description: 'Internal-only header or marker',
    regex: new RegExp('(^|[^A-Za-z0-9_])INTERNAL' + '(?:\\s+\\u2014\\s+|\\s+--\\s+|\\s+ONLY([^A-Za-z0-9_]|$))'),
  },
  {
    id: 'real-api-key',
    description: 'Potential real PinePaper service/live API key',
    regex: new RegExp(
      '(^|[^A-Za-z0-9_])(?:pp_' + 'sa_|pp_' + 'live_)(?![A-Za-z0-9_]*(?:fake|test|secret|example|sample|dummy|placeholder|redacted|xxx|diag))[A-Za-z0-9]{16,}([^A-Za-z0-9_]|$)',
      'i',
    ),
  },
];

export const INTERNAL_LEAK_COMBINED_PATTERN = new RegExp(
  INTERNAL_LEAK_PATTERNS.map((p) => p.regex.source).join('|'),
  'i',
);

const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', 'mcpb']);
const EXCLUDED_PREFIXES = ['node_modules/', '.git/', 'dist/', 'coverage/', 'mcpb/', 'js/vendor/'];
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff',
  '.mp4', '.webm', '.mov', '.avi', '.mkv', '.mp3', '.wav', '.ogg',
  '.wasm', '.ttf', '.otf', '.woff', '.woff2', '.eot',
  '.pdf', '.zip', '.gz', '.tgz', '.tar', '.mcpb', '.node', '.bin',
]);

function isExcludedRelPath(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  if (EXCLUDED_DIRS.has(norm)) return true;
  return EXCLUDED_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

function isLikelyBinary(filePath, buf) {
  if (BINARY_EXTENSIONS.has(extname(filePath).toLowerCase())) return true;
  const sampleLen = Math.min(buf.length, 8192);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function listFilesViaGit(rootDir) {
  try {
    const trackedRaw = execFileSync('git', ['-C', rootDir, 'ls-files', '-z'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const untrackedRaw = execFileSync('git', ['-C', rootDir, 'ls-files', '-z', '--others', '--exclude-standard'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const files = new Set();
    for (const entry of (trackedRaw + '\0' + untrackedRaw).split('\0')) {
      if (!entry || isExcludedRelPath(entry)) continue;
      const abs = join(rootDir, entry);
      if (!existsSync(abs)) continue;
      const st = lstatSync(abs);
      if (st.isSymbolicLink() || !st.isFile()) continue;
      files.add(entry);
    }
    return [...files].sort();
  } catch {
    return null;
  }
}

function listFilesViaWalk(rootDir) {
  const files = [];
  function walk(currentDir) {
    for (const entry of readdirSync(currentDir)) {
      const abs = join(currentDir, entry);
      const rel = relative(rootDir, abs).replace(/\\/g, '/');
      if (!rel || isExcludedRelPath(rel)) continue;
      const st = lstatSync(abs);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry)) continue;
        walk(abs);
      } else if (st.isFile()) {
        files.push(rel);
      }
    }
  }
  walk(rootDir);
  return files.sort();
}

// Restricted terms are kept as salted hashes, so this public file names none of them. A line is split into
// lower-case words; each word, and each run of two or three words joined with '-' and without a separator, is hashed
// and looked up. Add a term with:  node -e "console.log(require('crypto').createHash('sha256').update('pp-restricted:' + process.argv[1]).digest('hex').slice(0, 24))" <term>
export const RESTRICTED_TERM_HASHES = new Set([
  "6ca1defde074caa6e406511d",
  "5a5a59439182292222b6cf78",
  "b232c4a7290ff8dac5a0c5a2",
  "9e05590e201bef22e0a0ca23",
  "9604db934a14f787c2cac49e",
  "a9c1fd4f75fd5d9e8081ada9",
  "9991f4f5d509c0d27dba2572",
]);

export function restrictedTermHash(term) {
  return createHash('sha256').update('pp-restricted:' + term).digest('hex').slice(0, 24);
}

export function matchRestrictedTerm(line, hashes = RESTRICTED_TERM_HASHES) {
  const words = String(line).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 3 && i + n <= words.length; n++) {
      const run = words.slice(i, i + n);
      if (hashes.has(restrictedTermHash(run.join('-')))) return true;
      if (n > 1 && hashes.has(restrictedTermHash(run.join('')))) return true;
    }
  }
  return false;
}

export function matchInternalLeak(line, hashes = RESTRICTED_TERM_HASHES) {
  for (const p of INTERNAL_LEAK_PATTERNS) {
    if (p.regex.test(line)) return p.id;
  }
  return matchRestrictedTerm(line, hashes) ? 'restricted-term' : null;
}

export function scanDirectoryForInternalLeaks(targetDir, opts = {}) {
  const rootDir = resolve(targetDir);
  if (!existsSync(rootDir)) {
    throw new Error(`Directory does not exist: ${rootDir}`);
  }
  const files = opts.forceWalk ? listFilesViaWalk(rootDir) : (listFilesViaGit(rootDir) ?? listFilesViaWalk(rootDir));
  const matches = [];

  for (const relPath of files) {
    const pathHit = matchInternalLeak(relPath);
    if (pathHit) {
      matches.push({
        file: relPath,
        line: 0,
        rule: pathHit,
        snippet: `[filename] ${relPath}`,
      });
    }
    const abs = join(rootDir, relPath);
    const buf = readFileSync(abs);
    if (isLikelyBinary(abs, buf)) continue;
    const lines = buf.toString('utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const hit = matchInternalLeak(lines[i]);
      if (hit) {
        matches.push({
          file: relPath,
          line: i + 1,
          rule: hit,
          snippet: lines[i].trim().slice(0, 160),
        });
      }
    }
  }

  return { rootDir, scannedFiles: files.length, matches };
}

function parseArgs(argv) {
  const targets = [];
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--dir' || arg === '--partner') {
      const val = argv[i + 1];
      if (!val) {
        console.error(`Missing path argument after ${arg}`);
        process.exit(2);
      }
      targets.push({ dir: resolve(val), forceWalk: true });
      i++;
    } else if (arg === '-h' || arg === '--help') {
      console.log('Usage: node scripts/check-internal-leaks.mjs [--dir <path>] [--partner <path>] [--json]');
      process.exit(0);
    }
  }
  if (!targets.length) {
    targets.push({ dir: REPO_ROOT, forceWalk: false });
  }
  return { targets, json };
}

if (import.meta.main || process.argv[1] === fileURLToPath(import.meta.url)) {
  const { targets, json } = parseArgs(process.argv.slice(2));
  const reports = targets.map((t) => scanDirectoryForInternalLeaks(t.dir, { forceWalk: t.forceWalk }));
  const totalMatches = reports.reduce((acc, r) => acc + r.matches.length, 0);

  if (json) {
    console.log(JSON.stringify({ ok: totalMatches === 0, totalMatches, reports }, null, 2));
    process.exit(totalMatches === 0 ? 0 : 1);
  }

  for (const r of reports) {
    if (r.matches.length === 0) {
      console.log(`✅ check-internal-leaks: 0 matches across ${r.scannedFiles} file(s) in ${r.rootDir}`);
    } else {
      console.error(`❌ check-internal-leaks: ${r.matches.length} match(es) in ${r.rootDir}:`);
      for (const m of r.matches) {
        console.error(`${m.file}:${m.line} [${m.rule}]: ${m.snippet}`);
      }
    }
  }

  process.exit(totalMatches === 0 ? 0 : 1);
}
