#!/usr/bin/env node
/**
 * The published dist/ must not refer to @modelcontextprotocol/sdk (1.6.25).
 *
 * The SDK is a devDependency: the tests drive this server with its client. An
 * installed copy of the package does not have it, so a .js import would crash
 * on start, and a .d.ts reference would break every consumer's typecheck.
 * Runs after the build in prepublishOnly.
 *
 * Nor may it load node:child_process (1.6.28), except in the one file that
 * runs the user's own ffmpeg / ffprobe, and only after they set
 * PINEPAPER_ALLOW_FFMPEG=1 (1.7.2): utils/ffmpeg-runner.js. A scanner reads
 * the published files, so a second file starting a process fails here.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const RUNNER = join('utils', 'ffmpeg-runner.js');
const hits = [];
const shell = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(js|d\.ts|mjs|cjs)$/.test(name)) {
      const text = readFileSync(full, 'utf8');
      if (/(from\s+|import\s*\(\s*|require\s*\(\s*)['"]@modelcontextprotocol\/sdk/.test(text)) hits.push(relative(DIST, full));
      if (/(from\s+|import\s*\(\s*|require\s*\(\s*)['"](node:)?child_process['"]/.test(text) && relative(DIST, full) !== RUNNER) shell.push(relative(DIST, full));
    }
  }
})(DIST);
if (hits.length) {
  console.error(`dist/ refers to @modelcontextprotocol/sdk, which an installed copy does not have:\n  ${hits.join('\n  ')}`);
  process.exit(1);
}
if (shell.length) {
  console.error(`dist/ loads node:child_process, which only utils/ffmpeg-runner.js may:\n  ${shell.join('\n  ')}`);
  process.exit(1);
}
console.log('✅ dist/ does not refer to @modelcontextprotocol/sdk or load node:child_process outside utils/ffmpeg-runner.js');
