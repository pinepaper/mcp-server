/**
 * Tests for the PinePaper CLI subcommand layer (Phases 1 & 2),
 * browser environment probes, argument parsing, and backwards-compatible entrypoint.
 */

import { afterEach, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectInstalledBrowsers, probeBrowserEnvironment } from '../../browser/puppeteer-controller.js';
import { parseArgs, suggestCommand } from '../../cli/args.js';
import { runCliCommand } from '../../cli/index.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';
import { SERVER_VERSION } from '../../version.js';

const REPO_ROOT = join(import.meta.dir, '..', '..', '..');
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pinepaper-cli-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

async function captureCli(argv: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...a: unknown[]) => { out.push(a.map(String).join(' ')); };
  console.error = (...a: unknown[]) => { err.push(a.map(String).join(' ')); };
  try {
    const code = await runCliCommand(argv);
    return { code, stdout: out.join('\n'), stderr: err.join('\n') };
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
}

describe('CLI arg parser & command suggestions', () => {
  it('parses flags, short aliases, inline values, and boolean negation', () => {
    const res = parseArgs(
      ['./proj', '-f', 'mp4', '--fps=60', '--no-watch', '--deterministic', '-o', 'out.mp4', '--', '--literal'],
      {
        format: { type: 'string', short: 'f' },
        fps: { type: 'number' },
        watch: { type: 'boolean' },
        deterministic: { type: 'boolean' },
        output: { type: 'string', short: 'o' },
      },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.positionals).toEqual(['./proj', '--literal']);
    expect(res.data.flags.format).toBe('mp4');
    expect(res.data.flags.fps).toBe(60);
    expect(res.data.flags.watch).toBe(false);
    expect(res.data.flags.deterministic).toBe(true);
    expect(res.data.flags.output).toBe('out.mp4');
  });

  it('rejects unknown flags and invalid numbers cleanly', () => {
    expect(parseArgs(['--bogus']).ok).toBe(false);
    expect(parseArgs(['--fps', 'notanumber'], { fps: { type: 'number' } }).ok).toBe(false);
    expect(parseArgs(['--fps'], { fps: { type: 'number' } }).ok).toBe(false);
  });

  it('suggests the closest subcommand for typos', () => {
    const cmds = ['doctor', 'info', 'browser', 'docs', 'tools', 'setup', 'init', 'check', 'render', 'snapshot', 'preview', 'benchmark', 'call'];
    expect(suggestCommand('doctr', cmds)).toBe('doctor');
    expect(suggestCommand('rendr', cmds)).toBe('render');
    expect(suggestCommand('completely_unrelated_xyz', cmds)).toBeNull();
  });
});

describe('Browser environment probe', () => {
  it('returns structured driver and binary metadata without throwing', async () => {
    const probe = await probeBrowserEnvironment();
    expect(probe.minMajor).toBe(22);
    expect(Array.isArray(probe.detectedBrowsers)).toBe(true);
    expect(Array.isArray(detectInstalledBrowsers())).toBe(true);
    if (probe.chromePathEnv) {
      expect(typeof probe.chromePathExists).toBe('boolean');
    } else {
      expect(probe.chromePathExists).toBeNull();
    }
  });
});

describe('Phase 1 CLI commands', () => {
  it('info --json emits version, build, and tool counts', async () => {
    const r = await captureCli(['info', '--json']);
    expect(r.code).toBe(0);
    const data = JSON.parse(r.stdout);
    expect(data._meta.package).toBe('@pinepaper.studio/mcp-server');
    expect(data._meta.version).toBe(SERVER_VERSION);
    expect(data._meta.command).toBe('info');
    expect(data.tools.total).toBe(PINEPAPER_TOOLS.length);
    expect(typeof data.tools.toolkits.core).toBe('number');
    expect(typeof data.cloud.keyConfigured).toBe('boolean');
    expect(data.cloud.hostedMcpUrl).toContain('/mcp');

    const prevKey = process.env.PINEPAPER_API_KEY;
    try {
      process.env.PINEPAPER_API_KEY = 'pp_sa_secret_should_never_leak';
      const secretCheck = await captureCli(['info', '--json']);
      expect(secretCheck.code).toBe(0);
      expect(secretCheck.stdout).not.toContain('pp_sa_secret_should_never_leak');
      expect(JSON.parse(secretCheck.stdout).cloud.keyConfigured).toBe(true);
    } finally {
      if (prevKey === undefined) delete process.env.PINEPAPER_API_KEY;
      else process.env.PINEPAPER_API_KEY = prevKey;
    }
  });

  it('info reports offline-unconfigured and desktop-app cleanly under PINEPAPER_OFFLINE=1 without leaking tokens', async () => {
    const dir = makeTempDir();
    const missingDisc = join(dir, 'missing-desktop.json');
    const liveDisc = join(dir, 'desktop-studio.json');
    const desktopToken = 'desktop_secret_token_should_never_leak_0123456789';
    writeFileSync(
      liveDisc,
      JSON.stringify({ url: 'http://127.0.0.1:43123', token: desktopToken, pid: process.pid, version: '0.6.0' }),
      'utf8',
    );

    const savedEnv = {
      PINEPAPER_OFFLINE: process.env.PINEPAPER_OFFLINE,
      PINEPAPER_STUDIO_URL: process.env.PINEPAPER_STUDIO_URL,
      PINEPAPER_STUDIO_DIR: process.env.PINEPAPER_STUDIO_DIR,
      PINEPAPER_DESKTOP_DISCOVERY: process.env.PINEPAPER_DESKTOP_DISCOVERY,
    };

    try {
      process.env.PINEPAPER_OFFLINE = '1';
      delete process.env.PINEPAPER_STUDIO_URL;
      delete process.env.PINEPAPER_STUDIO_DIR;
      process.env.PINEPAPER_DESKTOP_DISCOVERY = missingDisc;

      const offlineJson = await captureCli(['info', '--json']);
      expect(offlineJson.code).toBe(0);
      const parsedOffline = JSON.parse(offlineJson.stdout);
      expect(parsedOffline.config.offlineMode).toBe(true);
      expect(parsedOffline.config.studioSource).toBe('offline-unconfigured');
      expect(parsedOffline.config.studioUrl).toBeNull();

      const offlineText = await captureCli(['info']);
      expect(offlineText.code).toBe(0);
      expect(offlineText.stdout).toContain('Offline mode:    on (PINEPAPER_OFFLINE=1 — hosted fallback disabled)');
      expect(offlineText.stdout).toContain('Studio (offline): not running');
      expect(offlineText.stdout).not.toContain('Studio (hosted): https://pinepaper.studio');

      process.env.PINEPAPER_DESKTOP_DISCOVERY = liveDisc;
      const desktopJson = await captureCli(['info', '--json']);
      expect(desktopJson.code).toBe(0);
      expect(desktopJson.stdout).not.toContain(desktopToken);
      const parsedDesktop = JSON.parse(desktopJson.stdout);
      expect(parsedDesktop.config.offlineMode).toBe(true);
      expect(parsedDesktop.config.studioSource).toBe('desktop-app');
      expect(parsedDesktop.config.studioUrl).toBe('http://127.0.0.1:43123');

      const desktopText = await captureCli(['info']);
      expect(desktopText.code).toBe(0);
      expect(desktopText.stdout).not.toContain(desktopToken);
      expect(desktopText.stdout).toContain('Studio (desktop-app): http://127.0.0.1:43123');
    } finally {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it('doctor --offline --json reports core health checks', async () => {
    const r = await captureCli(['doctor', '--offline', '--json']);
    expect(r.code).toBe(0);
    const data = JSON.parse(r.stdout);
    expect(data.ok).toBe(true);
    const ids = (data.checks as Array<{ id: string }>).map((c) => c.id);
    expect(ids).toEqual(['node', 'driver', 'browser', 'studio', 'exportDir', 'ffmpeg']);
  });

  it('browser --json outputs probe details and install options', async () => {
    const r = await captureCli(['browser', '--json']);
    expect(r.code).toBe(0);
    const data = JSON.parse(r.stdout);
    expect(data.action).toBe('status');
    expect(data.probe.minMajor).toBe(22);
    expect(data.install.npx).toContain('puppeteer');
  });

  it('docs lists built-in guides, reads getting-started, resolves URLs, and suggests on typo', async () => {
    const list = await captureCli(['docs', '--list', '--json']);
    expect(list.code).toBe(0);
    const listJson = JSON.parse(list.stdout);
    expect(listJson.topics.some((t: { slug: string }) => t.slug === 'getting-started')).toBe(true);

    const doc = await captureCli(['docs', 'getting-started', '--json']);
    expect(doc.code).toBe(0);
    expect(JSON.parse(doc.stdout).content).toContain('PinePaper');

    const url = await captureCli(['docs', '--url', 'skills']);
    expect(url.code).toBe(0);
    expect(url.stdout.trim()).toBe('https://pinepaper.studio/api/guides/skills');

    const bad = await captureCli(['docs', 'relationz']);
    expect(bad.code).toBe(1);
    expect(bad.stderr).toContain('relations');
  });

  it('tools searches and shows schemas accurately', async () => {
    const search = await captureCli(['tools', 'search', 'morph', '--json']);
    expect(search.code).toBe(0);
    const searchJson = JSON.parse(search.stdout);
    expect(searchJson.tools.some((t: { name: string }) => t.name === 'pinepaper_morph_sequence')).toBe(true);

    const show = await captureCli(['tools', 'show', 'pinepaper_agent_export', '--json']);
    expect(show.code).toBe(0);
    const showJson = JSON.parse(show.stdout);
    expect(showJson.tool.name).toBe('pinepaper_agent_export');
    expect(showJson.tool.inputSchema.properties.format).toBeDefined();

    const bad = await captureCli(['tools', 'show', 'pinepaper_nonexistent_xyz']);
    expect(bad.code).toBe(1);
  });

  it('setup prints ready-to-paste client configs and marketplace instructions', async () => {
    for (const target of ['claude-code', 'claude-desktop', 'cursor', 'codex', 'vscode', 'skills', 'cloud']) {
      const r = await captureCli(['setup', target, '--json']);
      expect(r.code).toBe(0);
      const d = JSON.parse(r.stdout);
      expect(d.target).toBe(target);
      expect(typeof d.snippet).toBe('string');
    }
    const cc = JSON.parse((await captureCli(['setup', 'claude-code', '--json'])).stdout);
    expect(cc.snippet).toContain('pinepaper/pinepaper-claude-marketplace');

    const cloudSpec = JSON.parse((await captureCli(['setup', 'cloud', '--json'])).stdout);
    // Browser sign-in (OAuth) works at /mcp/v1 only; /mcp takes service-account keys only.
    const cloudUrls = (cloudSpec.snippet as string).match(/https:\/\/cloud\.pinepaper\.studio\/mcp[\w/]*/g);
    expect(cloudUrls).toEqual(['https://cloud.pinepaper.studio/mcp/v1', 'https://cloud.pinepaper.studio/mcp/v1']);
    expect(cloudSpec.location).toStartWith('https://cloud.pinepaper.studio/mcp/v1 ');
    const notes = (cloudSpec.notes as string[]).join('\n');
    expect(notes).toContain('/auth.md');
    expect(notes).toContain('/pricing');
    expect(notes).toContain('/account#service-accounts');
    expect(notes).toMatch(/Service-account keys .* connect at https:\/\/cloud\.pinepaper\.studio\/mcp instead/);

    const hostedAlias = JSON.parse((await captureCli(['setup', 'hosted', '--json'])).stdout);
    expect(hostedAlias.target).toBe('cloud');
  });

  it('setup prints the solo-developer note only in human output, not --json', async () => {
    const human = await captureCli(['setup', 'claude-code']);
    expect(human.code).toBe(0);
    expect(human.stdout).toContain('Made with PinePaper');

    const jsonRes = await captureCli(['setup', 'claude-code', '--json']);
    expect(jsonRes.code).toBe(0);
    expect(jsonRes.stdout).not.toContain('Made with PinePaper');
    expect(() => JSON.parse(jsonRes.stdout)).not.toThrow();
  });
});

describe('Phase 2 CLI commands (init, check, call, help)', () => {
  for (const template of ['minimal', 'social-post', 'chart', 'diagram', 'solar-system']) {
    it(`init (${template}) creates valid files that pass check --offline`, async () => {
      const dir = makeTempDir();
      const initRes = await captureCli(['init', dir, '--template', template, '--json']);
      expect(initRes.code).toBe(0);
      expect(existsSync(join(dir, 'pinepaper.json'))).toBe(true);
      expect(existsSync(join(dir, 'scene.batch.json'))).toBe(true);

      const cfg = JSON.parse(readFileSync(join(dir, 'pinepaper.json'), 'utf-8'));
      expect(cfg.entry).toBe('scene.batch.json');

      const chkRes = await captureCli(['check', dir, '--offline', '--json']);
      expect(chkRes.code).toBe(0);
      const chkJson = JSON.parse(chkRes.stdout);
      expect(chkJson.ok).toBe(true);
      expect(chkJson.errorCount).toBe(0);
    });
  }

  it('check --offline catches schema, macro, and ontology typos with exit code 1', async () => {
    const dir = makeTempDir();
    const badPath = join(dir, 'bad.batch.json');
    writeFileSync(badPath, JSON.stringify({
      operations: [{ type: 'create', itemType: 'circel', position: { x: 100, y: 100 } }],
    }), 'utf-8');

    const res = await captureCli(['check', badPath, '--offline', '--json']);
    expect(res.code).toBe(1);
    const data = JSON.parse(res.stdout);
    expect(data.ok).toBe(false);
    expect(data.errorCount).toBeGreaterThan(0);
    expect(JSON.stringify(data.findings)).toContain('circle');
  });

  it('validate and lint aliases route to check', async () => {
    const dir = makeTempDir();
    await captureCli(['init', dir, '--template', 'minimal']);
    expect((await captureCli(['validate', dir, '--offline', '--json'])).code).toBe(0);
    expect((await captureCli(['lint', dir, '--offline', '--json'])).code).toBe(0);
  });

  it('call invokes tools in --mode code cleanly', async () => {
    const res = await captureCli(['call', 'pinepaper_query_capabilities', '{"action":"list"}', '--mode', 'code', '--json']);
    expect(res.code).toBe(0);
    const data = JSON.parse(res.stdout);
    expect(data.tool).toBe('pinepaper_query_capabilities');
    expect(data.ok).toBe(true);
  });

  it('handles help and unknown subcommands with suggestions and exit code 2', async () => {
    expect((await captureCli(['help', 'doctor'])).code).toBe(0);
    const bad = await captureCli(['doctr']);
    expect(bad.code).toBe(2);
    expect(bad.stderr).toContain('Did you mean "doctor"?');
  });
});

describe('Real CLI binary entrypoint (src/cli.ts)', () => {
  it('prints version on --version and unified help on --help', () => {
    const v = spawnSync('bun', ['src/cli.ts', '--version'], { cwd: REPO_ROOT, encoding: 'utf-8' });
    expect(v.status).toBe(0);
    expect(v.stdout.trim()).toBe(SERVER_VERSION);

    const h = spawnSync('bun', ['src/cli.ts', '--help'], { cwd: REPO_ROOT, encoding: 'utf-8' });
    expect(h.status).toBe(0);
    expect(h.stdout).toContain('COMMANDS:');
    expect(h.stdout).toContain('doctor');
    expect(h.stdout).toContain('render');
    expect(h.stdout).toContain('serve (default)');

    const info = spawnSync('bun', ['src/cli.ts', 'info', '--json'], { cwd: REPO_ROOT, encoding: 'utf-8' });
    expect(info.status).toBe(0);
    const parsed = JSON.parse(info.stdout);
    expect(parsed._meta.version).toBe(SERVER_VERSION);
  });
});
