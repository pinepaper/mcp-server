/**
 * A WARM BROWSER STOPS ITSELF WHEN NOTHING USES IT, AND NEVER UNDER A SESSION THAT DOES.
 *
 * The CLI leaves a browser running for reuse three ways: `browser daemon start`, `render --warm` (and the automatic warm
 * browser of an interactive terminal, which is the same code), and PINEPAPER_AUTO_DAEMON=1. Each one must stop after its
 * idle timeout with nothing attached, enforced by the browser itself or the process that owns it, not by a later CLI run
 * that may never come. A session attached to it, working or waiting, counts as use for as long as it is attached.
 * `--no-warm` takes a fresh browser of its own and leaves nothing running.
 *
 * Real Chromium, the real CLI (`bun src/cli.ts`) and a stand-in studio page served on 127.0.0.1, so nothing leaves the
 * machine. Every browser a test starts gets a profile under the test's own folder, which is how a leftover is found and
 * how only those processes are stopped. Skipped (and said) where no Chrome-family browser is installed, and on Windows,
 * where processes are not listed with their command line here.
 */
import { afterEach, beforeAll, afterAll, describe, expect, it } from 'bun:test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectInstalledBrowsers, PinePaperBrowserController } from '../../browser/puppeteer-controller.js';
import { readBrowserDaemon, writeBrowserDaemon } from '../../browser/browser-daemon.js';

const exe = process.env.PINEPAPER_CHROME_PATH || detectInstalledBrowsers()[0]?.path;
const usable = !!exe && process.platform !== 'win32';
if (!usable) console.warn('[browser-daemon-idle] no Chrome-family browser installed (or Windows): these tests are skipped');

const REPO = join(import.meta.dir, '..', '..', '..');
const CLI = join(REPO, 'src', 'cli.ts');
/** Idle timeout the tests give a warm browser, in seconds; sessions stay attached for well over it. */
const IDLE_SEC = 2;
/** How long a warm browser may take to stop once its idle timeout has passed, on a loaded machine. */
const STOP_WITHIN_MS = 30_000;
const TEST_TIMEOUT_MS = 240_000;

/** Just enough of a studio for the controller's readiness check and for app.create. */
const STUDIO_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>studio</title></head><body>
<canvas id="pinepaper-canvas" width="320" height="180"></canvas>
<script>
  var n = 0;
  window.app = {
    create: function () { n++; return { id: 'item_' + n }; },
    itemRegistry: { getAll: function () { return []; } },
    getCanvasSize: function () { return { width: 320, height: 180 }; },
  };
</script></body></html>`;

let server: Server | null = null;
let studioUrl = '';
const works: string[] = [];
const daemons: ChildProcess[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The process exists and has not finished (a finished child waiting to be reaped is not running). */
function running(pid: number): boolean {
  try { process.kill(pid, 0); } catch { return false; }
  if (process.platform !== 'linux') return true;
  try { return !/^\d+ \(.*\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; }
}

async function waitFor(cond: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await sleep(100);
  }
  return cond();
}

/** Process ids whose command line names `dir`: the browsers started with a profile under it. */
function processesUnder(dir: string): number[] {
  const out = spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).stdout ?? '';
  return out.split('\n')
    .filter((line) => line.includes(dir))
    .map((line) => Number(line.trim().split(/\s+/)[0]))
    .filter((pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid && running(pid));
}

function newWork(): { dir: string; tmp: string; daemonFile: string; scene: string } {
  const dir = mkdtempSync(join(tmpdir(), 'pp-daemon-idle-'));
  works.push(dir);
  const tmp = join(dir, 'tmp');
  mkdirSync(tmp);
  const scene = join(dir, 'scene.batch.json');
  writeFileSync(scene, '{ "operations": [] }\n');
  return { dir, tmp, daemonFile: join(dir, 'daemon.json'), scene };
}

/** The environment of a CLI run: its own discovery file and temp folder, this machine's browser, nothing inherited that picks a browser. */
function cliEnv(work: { tmp: string; daemonFile: string }, extra: Record<string, string> = {}): Record<string, string> {
  const e: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) e[k] = v;
  for (const k of ['PINEPAPER_BROWSER_WS', 'PINEPAPER_STUDIO_URL', 'PINEPAPER_STUDIO_DIR', 'PINEPAPER_AUTO_DAEMON', 'PINEPAPER_WARM_IDLE_SECONDS']) delete e[k];
  return { ...e, PINEPAPER_BROWSER_DAEMON_FILE: work.daemonFile, TMPDIR: work.tmp, PINEPAPER_CHROME_PATH: exe!, ...extra };
}

/**
 * One `render` run. Asynchronous on purpose: the stand-in studio is served by this process, which a synchronous wait
 * would stop from answering the run's browser.
 */
async function render(work: { dir: string; tmp: string; daemonFile: string; scene: string }, flags: string[], extra: Record<string, string> = {}): Promise<{ status: number | null | 'running'; stderr: string }> {
  const child = spawn(process.execPath, [CLI, 'render', work.scene, '--studio-url', studioUrl, '-f', 'svg', '-o', join(work.dir, 'out.svg'), '--json', ...flags], {
    cwd: REPO, env: cliEnv(work, extra), stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr?.on('data', (chunk) => { stderr += String(chunk); });
  // 'close', not 'exit': the run's last lines are read only once its output has ended.
  const status = await new Promise<number | null | 'running'>((resolve) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); resolve('running'); }, 180_000);
    child.once('close', (code) => { clearTimeout(timer); resolve(code); });
  });
  return { status, stderr };
}

function startDaemon(work: { tmp: string; daemonFile: string }, idleSec: number): ChildProcess {
  const child = spawn(process.execPath, [CLI, 'browser', 'daemon', 'start', '--idle-timeout', String(idleSec), '--studio-url', studioUrl], {
    cwd: REPO, env: cliEnv(work), stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr?.on('data', () => { /* drained */ });
  daemons.push(child);
  return child;
}

function exitOf(child: ChildProcess, ms: number): Promise<number | null | 'running'> {
  if (child.exitCode !== null) return Promise.resolve(child.exitCode);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('running'), ms);
    child.once('exit', (code) => { clearTimeout(timer); resolve(code); });
  });
}

/**
 * A session attached to the warm browser named by `daemonFile`, making a call every 250 ms for `ms`. Every call must
 * succeed on the same page: a call that had to relaunch or recover means the browser was closed under the session.
 */
async function busySession(daemonFile: string, ms: number): Promise<{ attached: boolean; calls: number; notOk: string[] }> {
  const saved = { file: process.env.PINEPAPER_BROWSER_DAEMON_FILE, ws: process.env.PINEPAPER_BROWSER_WS };
  process.env.PINEPAPER_BROWSER_DAEMON_FILE = daemonFile;
  delete process.env.PINEPAPER_BROWSER_WS;
  const ctl = new PinePaperBrowserController({ studioUrl, headless: true });
  const notOk: string[] = [];
  let calls = 0;
  try {
    await ctl.connect();
    const attached = ctl.isAttachedToDaemon;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const r = await ctl.executeCode('app.create("circle")', false) as { success: boolean; error?: string; recovered?: boolean; relaunched?: boolean };
      calls++;
      if (!r.success) notOk.push(`failed: ${r.error}`);
      else if (r.relaunched) notOk.push('relaunched');
      else if (r.recovered) notOk.push('recovered');
      await sleep(250);
    }
    return { attached: attached && ctl.isAttachedToDaemon, calls, notOk };
  } finally {
    await ctl.disconnect();
    if (saved.file === undefined) delete process.env.PINEPAPER_BROWSER_DAEMON_FILE; else process.env.PINEPAPER_BROWSER_DAEMON_FILE = saved.file;
    if (saved.ws !== undefined) process.env.PINEPAPER_BROWSER_WS = saved.ws;
  }
}

/** Read a record the way the next CLI run does, as if run with the warm browser's own temp folder. */
function readAsNextRun(work: { tmp: string; daemonFile: string }): ReturnType<typeof readBrowserDaemon> {
  const saved = process.env.TMPDIR;
  process.env.TMPDIR = work.tmp;
  try {
    return readBrowserDaemon(work.daemonFile);
  } finally {
    if (saved === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = saved;
  }
}

describe.skipIf(!usable)('a warm browser the CLI leaves running', () => {
  beforeAll(async () => {
    server = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(STUDIO_PAGE);
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    studioUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/editor`;
  });

  afterEach(async () => {
    for (const child of daemons.splice(0)) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM');
        if ((await exitOf(child, 10_000)) === 'running') child.kill('SIGKILL');
      }
    }
    // Only what these tests started: browsers whose profile is under a test folder.
    for (const dir of works.splice(0)) {
      for (const pid of processesUnder(dir)) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
      rmSync(dir, { recursive: true, force: true });
    }
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  });

  it('`render --warm` leaves it running, it serves a busy session past its idle timeout, then it stops itself', async () => {
    const work = newWork();
    const run = await render(work, ['--warm'], { PINEPAPER_WARM_IDLE_SECONDS: String(IDLE_SEC) });
    expect(run.stderr).toMatch(/Connected to PinePaper Studio/);
    expect(existsSync(work.daemonFile)).toBe(true);
    const { pid } = JSON.parse(readFileSync(work.daemonFile, 'utf8')) as { pid: number };
    // Left warm for the next run.
    expect(running(pid)).toBe(true);

    // Attached and working for more than twice its idle timeout: it is not closed under the session.
    const session = await busySession(work.daemonFile, IDLE_SEC * 2500);
    expect(session.attached).toBe(true);
    expect(session.calls).toBeGreaterThan(4);
    expect(session.notOk).toEqual([]);
    expect(running(pid)).toBe(true);

    // Nothing attached now, and the CLI that started it is long gone: it stops itself.
    const left = Date.now();
    expect(await waitFor(() => !running(pid), IDLE_SEC * 1000 + STOP_WITHIN_MS)).toBe(true);
    expect(Date.now() - left).toBeGreaterThanOrEqual(IDLE_SEC * 1000 - 500);
    // Its helper processes follow it out within moments.
    expect(await waitFor(() => processesUnder(work.dir).length === 0, 10_000)).toBe(true);

    // The next run finds no warm browser, and takes away the record and the profile it left.
    expect(readAsNextRun(work)).toBeNull();
    expect(existsSync(work.daemonFile)).toBe(false);
    expect(readdirSync(work.tmp).filter((n) => n.startsWith('puppeteer_dev_chrome_profile-'))).toEqual([]);
  }, TEST_TIMEOUT_MS);

  it('the next run inside the idle timeout reuses the warm browser', async () => {
    const work = newWork();
    const first = await render(work, ['--warm'], { PINEPAPER_WARM_IDLE_SECONDS: '120' });
    expect(first.stderr).toMatch(/Connected to PinePaper Studio/);
    expect(first.stderr).not.toMatch(/Attached to warm browser daemon/);
    const { pid } = JSON.parse(readFileSync(work.daemonFile, 'utf8')) as { pid: number };
    expect(running(pid)).toBe(true);

    const second = await render(work, ['--warm'], { PINEPAPER_WARM_IDLE_SECONDS: '120' });
    expect(second.stderr).toMatch(/Attached to warm browser daemon/);
    expect(second.stderr).not.toMatch(/Launching browser/);
    expect((JSON.parse(readFileSync(work.daemonFile, 'utf8')) as { pid: number }).pid).toBe(pid);
    expect(running(pid)).toBe(true);
  }, TEST_TIMEOUT_MS);

  it('`browser daemon start` keeps a busy session past its idle timeout, then exits by itself and removes its record', async () => {
    const work = newWork();
    const daemon = startDaemon(work, IDLE_SEC);
    expect(await waitFor(() => readBrowserDaemon(work.daemonFile) !== null, 120_000)).toBe(true);

    const session = await busySession(work.daemonFile, IDLE_SEC * 2500);
    expect(session.attached).toBe(true);
    expect(session.calls).toBeGreaterThan(4);
    expect(session.notOk).toEqual([]);
    expect(daemon.exitCode).toBeNull();

    expect(await exitOf(daemon, IDLE_SEC * 1000 + STOP_WITHIN_MS)).toBe(0);
    expect(existsSync(work.daemonFile)).toBe(false);
    expect(await waitFor(() => processesUnder(work.dir).length === 0, 10_000)).toBe(true);
  }, TEST_TIMEOUT_MS);

  it('a warm browser that has no idle watchdog (left by an earlier version) is given one when a session lets go of it', async () => {
    const work = newWork();
    const puppeteer = (await import('puppeteer-core')).default;
    const browser = await puppeteer.launch({
      executablePath: exe, headless: true, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
      args: ['--no-sandbox', `--user-data-dir=${join(work.dir, 'earlier-profile')}`],
    });
    const proc = browser.process()!;
    const exited = new Promise<void>((resolve) => { if (proc.exitCode !== null) resolve(); else proc.once('exit', () => resolve()); });
    const [page] = await browser.pages();
    await page.goto(`${studioUrl}?agent=1&mode=agent`);
    const wsEndpoint = browser.wsEndpoint();
    // Left as an earlier version left it: running, recorded, and watched by nothing.
    await browser.disconnect();
    const now = new Date().toISOString();
    writeBrowserDaemon({ wsEndpoint, studioUrl: `${studioUrl}?agent=1&mode=agent`, pid: proc.pid!, startedAt: now, lastUsedAt: now, idleTimeoutSec: IDLE_SEC, headless: true }, work.daemonFile);

    const session = await busySession(work.daemonFile, 500);
    expect(session.attached).toBe(true);
    expect(session.notOk).toEqual([]);

    const stopped = await Promise.race([exited.then(() => true), sleep(IDLE_SEC * 1000 + STOP_WITHIN_MS).then(() => false)]);
    expect(stopped).toBe(true);
  }, TEST_TIMEOUT_MS);

  it('`render --no-warm` uses a fresh browser of its own even with a warm one running, and leaves nothing running', async () => {
    const work = newWork();
    startDaemon(work, 120);
    expect(await waitFor(() => readBrowserDaemon(work.daemonFile) !== null, 120_000)).toBe(true);
    const record = readFileSync(work.daemonFile, 'utf8');

    const runTmp = join(work.dir, 'run-tmp');
    mkdirSync(runTmp);
    const r = await render(work, ['--no-warm'], { TMPDIR: runTmp });
    expect(r.stderr).not.toMatch(/Attached to warm browser daemon/);
    expect(r.stderr).toMatch(/Launching browser/);
    expect(r.stderr).toMatch(/Connected to PinePaper Studio/);
    expect(processesUnder(runTmp)).toEqual([]);
    // The warm browser was not used: its record is as it was.
    expect(readFileSync(work.daemonFile, 'utf8')).toBe(record);

    // And with no warm browser at all, nothing is left behind either.
    const alone = newWork();
    await render(alone, ['--no-warm']);
    expect(existsSync(alone.daemonFile)).toBe(false);
    expect(processesUnder(alone.dir)).toEqual([]);
  }, TEST_TIMEOUT_MS);
});
