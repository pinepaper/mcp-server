#!/usr/bin/env node
// Points this clone's git hooks at .githooks (pre-commit and commit-msg run the internal-leak check).
// Runs from `prepare`; does nothing outside a git checkout (an npm install of the package).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
if (!existsSync(resolve(root, '.git')) || !existsSync(resolve(root, '.githooks'))) process.exit(0);
try {
  execFileSync('git', ['-C', root, 'config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
  console.log('git hooks: core.hooksPath = .githooks');
} catch {
  // git missing or not a work tree: nothing to set.
}
