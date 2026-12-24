#!/usr/bin/env node
/**
 * Ship zod's compiled files inside dist/, so the package installs nothing.
 *
 * WHY. zod is the one library the server needs at run time (tool input schemas). Its npm package also carries its own
 * `src/` tree with its tests, and a supply-chain scanner reads every file of every package an install brings in: 11
 * of the 44 findings counted against 1.7.1 were in zod's test files (node:v8, node:vm, long test strings), none in
 * code this server runs. Copying only what `import { z } from 'zod'` reaches leaves those files behind, and an
 * install of this package then fetches one tarball and nothing else.
 *
 * WHAT IT DOES, after tsc:
 *   1. walks the relative imports from zod's entry (index.js, and index.d.ts for the types) and copies exactly those
 *      files to dist/vendor/zod/, unminified, with zod's LICENSE and a note of the version. They are unchanged but
 *      for the three places that hand text to the Function constructor (EDITS below), which the server never uses;
 *   2. rewrites the specifier 'zod' in every emitted .js and .d.ts to the relative path of that copy.
 * Source and tests keep importing 'zod' (a devDependency), so the version is still the one package.json and the
 * lockfiles name, and `npm audit` in this repository still covers it.
 *
 * It runs last in the build, after split-long-strings, so the copy is never rewritten.
 *
 * --check verifies a built dist without changing it: no file names 'zod' as a package, every copied file is
 * the installed zod's file (with the same edits, where there are any), and the recorded version is the installed one.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const ZOD = join(ROOT, 'node_modules', 'zod');
const OUT = join(DIST, 'vendor', 'zod');
const CHECK = process.argv.includes('--check');

const fail = (msg) => { console.error(`vendor-zod: ${msg}`); process.exit(1); };
if (!existsSync(DIST)) fail('no dist/: run the build first');
if (!existsSync(ZOD)) fail('zod is not installed');

const zodPkg = JSON.parse(readFileSync(join(ZOD, 'package.json'), 'utf8'));

// A relative specifier in an import / export / import() of a compiled file.
const REL = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"']+)\1/g;

/** Every file reachable from `entry` by relative specifiers; `.js` in a .d.ts names the .d.ts beside it. */
function closure(entry, types) {
  const seen = new Set();
  const queue = [join(ZOD, entry)];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    if (!existsSync(file)) fail(`zod's ${relative(ZOD, file)} is imported and missing`);
    if (!file.startsWith(ZOD + sep) || file.startsWith(join(ZOD, 'src') + sep)) fail(`refusing ${relative(ZOD, file)}`);
    seen.add(file);
    for (const m of readFileSync(file, 'utf8').matchAll(REL)) {
      const target = resolve(dirname(file), m[2]);
      queue.push(types ? target.replace(/\.js$/, '.d.ts') : target);
    }
  }
  return seen;
}

const files = [...closure('index.js', false), ...closure('index.d.ts', true)].sort();
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

// The server runs zod with `jitless`, so zod never writes code here. These edits take the ability out of the copy too:
// each site then does what zod itself does where a browser forbids generated code. Every anchor must be found once, so
// a zod update that moves one stops the build.
const NO_CODE = `const F = class { constructor() { throw new Error("generated code is turned off in this copy of zod"); } };`;
const EDITS = {
  'v4/core/doc.js': [['const F = Function;', NO_CODE]],
  'v4/core/compile.js': [['const F = Function;', NO_CODE]],
  'v4/core/util.js': [['const F = Function;', NO_CODE]],
};
const posix = (rel) => rel.split(sep).join('/');

/** What dist gets for one zod file: the installed text, with its edits. */
function shipped(file) {
  const raw = readFileSync(file);
  const edits = EDITS[posix(relative(ZOD, file))];
  if (!edits) return raw;
  let text = raw.toString('utf8');
  for (const [from, to] of edits) {
    if (text.split(from).length !== 2) fail(`${posix(relative(ZOD, file))}: expected "${from}" exactly once; zod has changed, look at it again`);
    text = text.replace(from, () => to);
  }
  return Buffer.from(text);
}
for (const rel of Object.keys(EDITS)) if (!files.includes(join(ZOD, rel))) fail(`${rel} is no longer copied; look at EDITS again`);
// Any other way to the constructor would be a new site.
for (const file of files.filter((f) => f.endsWith('.js'))) {
  const code = shipped(file).toString('utf8').replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '');
  if (/\bnew Function\b|=\s*Function\b|(?<![.\w])Function\s*\(|(?<![.\w])eval\s*\(/.test(code)) fail(`${posix(relative(ZOD, file))} can still turn text into code`);
}

/** dist files that are ours: everything outside the zod copy. */
function emitted(dir = DIST, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (p === OUT) continue;
    if (statSync(p).isDirectory()) emitted(p, out);
    else if (/\.(js|d\.ts)$/.test(name)) out.push(p);
  }
  return out;
}

// 'zod' as a module specifier: from 'zod', import('zod'), import 'zod', and the same with a subpath.
const BARE = /((?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(["']))zod(\/[^"']*)?\2/g;

if (CHECK) {
  const problems = [];
  for (const file of emitted()) {
    if (BARE.test(readFileSync(file, 'utf8'))) problems.push(`${relative(ROOT, file)} still imports the package 'zod'`);
    BARE.lastIndex = 0;
  }
  const note = join(OUT, 'VERSION.json');
  if (!existsSync(note)) problems.push('dist/vendor/zod/VERSION.json is missing');
  else {
    const recorded = JSON.parse(readFileSync(note, 'utf8'));
    if (recorded.version !== zodPkg.version) problems.push(`vendored zod is ${recorded.version}, installed is ${zodPkg.version}`);
    for (const file of files) {
      const rel = relative(ZOD, file);
      const copy = join(OUT, rel);
      if (!existsSync(copy)) problems.push(`dist/vendor/zod/${rel} is missing`);
      else if (sha(readFileSync(copy)) !== sha(shipped(file)) || recorded.files?.[rel.split(sep).join('/')] !== sha(readFileSync(file))) problems.push(`dist/vendor/zod/${rel} is not the installed file (with its edits)`);
    }
  }
  if (!existsSync(join(OUT, 'LICENSE'))) problems.push("zod's LICENSE is not in dist/vendor/zod");
  if (problems.length) fail(`\n  ${problems.join('\n  ')}`);
  console.log(`✅ vendor-zod: zod ${zodPkg.version}, ${files.length} files, no bare 'zod' import in dist`);
  process.exit(0);
}

rmSync(OUT, { recursive: true, force: true });
const hashes = {};
for (const file of files) {
  const rel = relative(ZOD, file);
  mkdirSync(dirname(join(OUT, rel)), { recursive: true });
  writeFileSync(join(OUT, rel), shipped(file));
  hashes[rel.split(sep).join('/')] = sha(readFileSync(file));
}
cpSync(join(ZOD, 'LICENSE'), join(OUT, 'LICENSE'));
writeFileSync(
  join(OUT, 'VERSION.json'),
  JSON.stringify(
    {
      name: 'zod',
      version: zodPkg.version,
      license: zodPkg.license,
      source: `https://registry.npmjs.org/zod/-/zod-${zodPkg.version}.tgz`,
      edited: Object.keys(EDITS),
      note: "Compiled files of zod, copied by scripts/vendor-zod.mjs: the files `import { z } from 'zod'` reaches, and their type declarations. Unmodified, except the files under `edited`, where the Function constructor was replaced by one that throws. sha256 of each file as zod published it follows.",
      files: hashes,
    },
    null,
    2,
  ) + '\n',
);

let rewritten = 0;
for (const file of emitted()) {
  const text = readFileSync(file, 'utf8');
  let to = relative(dirname(file), join(OUT, 'index.js')).split(sep).join('/');
  if (!to.startsWith('.')) to = `./${to}`;
  const next = text.replace(BARE, (whole, head, quote, subpath) => {
    if (subpath) fail(`${relative(ROOT, file)} imports zod${subpath}; only the main entry is vendored`);
    return `${head}${to}${quote}`;
  });
  if (next !== text) { writeFileSync(file, next); rewritten++; }
}
console.log(`✅ vendor-zod: zod ${zodPkg.version}, ${files.length} files copied, ${rewritten} dist files now import the copy`);
