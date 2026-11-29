/**
 * What the published package's own code is able to do, held to a list.
 *
 * Supply-chain scanners (Socket) score a package partly by the capabilities its
 * files use: running commands, eval, reading the environment. The score slid
 * 74 → 71 over 1.6.16–1.6.24 as each new feature added one more file doing one
 * of these. This holds each capability to the files that need it, so a new one
 * is a decision made here, not drift. Comments are not code: they are stripped
 * before matching.
 */
import { describe, it, expect } from 'bun:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dir, '..', '..');

function shipped(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === '__tests__' || name.endsWith('.test.ts')) continue;
    if (statSync(full).isDirectory()) shipped(full, out);
    else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const files = shipped(SRC).map((f) => ({ rel: relative(SRC, f), code: stripComments(readFileSync(f, 'utf8')) }));
const using = (re: RegExp) => files.filter((f) => re.test(f.code)).map((f) => f.rel).sort();

describe('capability footprint of the published code', () => {
  it('reads the environment in env.ts only (safe-fetch is bundled alone and keeps its own reader)', () => {
    expect(using(/process\.env/)).toEqual(['utils/env.ts', 'utils/safe-fetch.ts']);
  });

  it('opens the filesystem module in utils/fs.ts only: one import, so the list there is everything the package can do to a disk', () => {
    expect(using(/['"](node:)?fs(\/promises)?['"]/)).toEqual(['utils/fs.ts']);
    const fsModule = files.find((f) => f.rel === 'utils/fs.ts')!.code;
    expect(fsModule.match(/['"](node:)?fs(\/promises)?['"]/g)).toHaveLength(1);
  });

  it('starts a process from utils/ffmpeg-runner.ts only, and that file is loaded only behind PINEPAPER_ALLOW_FFMPEG', () => {
    expect(using(/['"](node:)?child_process['"]/)).toEqual(['utils/ffmpeg-runner.ts']);
    const loaders = files.filter((f) => /ffmpeg-runner\.js/.test(f.code)).map((f) => f.rel);
    expect(loaders).toEqual(['tools/export-file-receipt.ts']);
    const receipt = files.find((f) => f.rel === 'tools/export-file-receipt.ts')!.code;
    expect(receipt).toMatch(/if \(!runner && ffmpegAllowed\(\)\) \{\s*try \{ runner = \(await import\('\.\.\/utils\/ffmpeg-runner\.js'\)\)/);
    expect(receipt).not.toMatch(/^import .*ffmpeg-runner/m);
  });

  it('reaches the network in safe-fetch.ts only: every outbound request goes through the guarded fetch', () => {
    // A bare fetch( outside a string (generated page code is a string, so it does not count), or a node network module.
    const bareFetch = (code: string) => code.replace(/`(?:\\[\s\S]|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
    // code-generator.ts writes page code whose fetch() runs in the browser; its nested template literals defeat this
    // stripping, so it is named here rather than read as a server-side request.
    expect(files.filter((f) => /(^|[^.\w])fetch\s*\(/.test(bareFetch(f.code))).map((f) => f.rel).sort()).toEqual(['types/code-generator.ts', 'utils/safe-fetch.ts']);
    expect(using(/['"](node:)?(http|https|net|tls|dns|dgram)(\/promises)?['"]/)).toEqual(['utils/safe-fetch.ts']);
  });

  it('has no eval or new Function: page code runs through CDP Runtime.evaluate', () => {
    expect(using(/\beval\s*\(|new\s+Function\s*\(/)).toEqual([]);
  });
});

describe('runtime dependencies', () => {
  it('ships with zod only; the MCP layer is the server\'s own (src/mcp), the fetch is node:http (utils/safe-fetch)', () => {
    const pkg = JSON.parse(readFileSync(join(SRC, '..', 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['zod']);
  });

  it('no shipped file imports @modelcontextprotocol/sdk (a devDependency, for the tests)', () => {
    expect(using(/from\s+['"]@modelcontextprotocol\/sdk/)).toEqual([]);
  });
});
