/**
 * The AAC route on the npm package (the tester's build list, item 14). FFmpeg is not PinePaper's to ship: the server
 * runs the user's own copy, and only after PINEPAPER_ALLOW_FFMPEG=1. Three states have to read differently, because
 * each has a different next step: not allowed, allowed but not installed, ready.
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from 'bun:test';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deliverAacIfOpus, ffmpegUnavailableWhy, hasFfmpegAddon, setFfmpegRunner, currentFfmpegRunner } from '../../tools/export-file-receipt.js';
import { ffmpegAllowed, setFfmpegAllowed, securityBoundaryNotice, FFMPEG_HOW_TO } from '../../utils/capabilities.js';
import { run } from '../../utils/ffmpeg-runner.js';
import { PINEPAPER_TOOLS } from '../../tools/definitions.js';

// Every temp folder this file makes is removed when it ends: a full run left ~80 MB behind in the temp folder each time.
const madeDirs: string[] = [];
const tempDir = (prefix: string): string => { const d = mkdtempSync(join(tmpdir(), prefix)); madeDirs.push(d); return d; };
afterAll(() => { for (const d of madeDirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const opus = { video: { audioCodec: 'opus', encode: { container: 'mp4', codec: 'avc1', width: 640, height: 360, fps: 30, durationS: 2, frames: 60 } } };
const file = () => { const f = join(tempDir('ffopt-'), 'out.mp4'); writeFileSync(f, 'OPUS-BYTES'); return f; };
let prior: ReturnType<typeof currentFfmpegRunner>;
beforeAll(() => { prior = currentFfmpegRunner(); });
const restore = () => { setFfmpegRunner(prior); setFfmpegAllowed(undefined); delete process.env.PINEPAPER_ALLOW_FFMPEG; };
afterEach(restore);
afterAll(restore);

describe('the switch', () => {
  it('is off by default and read from the environment only', () => {
    delete process.env.PINEPAPER_ALLOW_FFMPEG;
    expect(ffmpegAllowed()).toBe(false);
    for (const v of ['1', 'true', 'on', 'YES']) { process.env.PINEPAPER_ALLOW_FFMPEG = v; expect(ffmpegAllowed()).toBe(true); }
    for (const v of ['0', '', 'no']) { process.env.PINEPAPER_ALLOW_FFMPEG = v; expect(ffmpegAllowed()).toBe(false); }
  });
  it('no runner is loaded while it is off; the built-in one is loaded when it is on', async () => {
    setFfmpegAllowed(false); setFfmpegRunner(undefined);
    expect(await hasFfmpegAddon()).toBe(false);
    setFfmpegAllowed(true); setFfmpegRunner(undefined);
    expect(await hasFfmpegAddon()).toBe(true);
  });
  it('the agent is told the state on connect, and that the user installs FFmpeg', () => {
    setFfmpegAllowed(false);
    expect(securityBoundaryNotice()).toMatch(/Running the user's own FFmpeg is OFF \(PINEPAPER_ALLOW_FFMPEG=1/);
    setFfmpegAllowed(true);
    expect(securityBoundaryNotice()).toContain("Running the user's own FFmpeg is ON");
  });
  it('no tool takes it as an argument', () => {
    for (const t of PINEPAPER_TOOLS) expect(Object.keys((t.inputSchema as { properties?: object }).properties ?? {}).join(' ')).not.toMatch(/ffmpeg/i);
  });
});

describe('the three states', () => {
  it('not allowed: install it yourself, then set the switch', async () => {
    setFfmpegRunner(null);
    const why = await ffmpegUnavailableWhy();
    expect(why).toBe(FFMPEG_HOW_TO);
    expect(why).toContain('does not include, download or install FFmpeg');
    expect(why).toContain('PINEPAPER_ALLOW_FFMPEG=1');
    expect(why).toContain('its own licence');
  });
  it('allowed, not installed: says so, and does not mention the switch again', async () => {
    setFfmpegRunner(async () => ({ ok: false, stdout: '', stderr: 'ENOENT' }));
    const why = await ffmpegUnavailableWhy();
    expect(why).toContain('no ffmpeg was found on PATH');
    expect(why).not.toContain('PINEPAPER_ALLOW_FFMPEG');
  });
  it('ready: null', async () => {
    setFfmpegRunner(async () => ({ ok: true, stdout: 'ffmpeg version', stderr: '' }));
    expect(await ffmpegUnavailableWhy()).toBeNull();
  });
});

describe("audioCodec 'aac' is a demand like a share-ready platform", () => {
  it('ready: the Opus soundtrack is re-encoded', async () => {
    setFfmpegRunner(async (_c, args) => { if (args[0] !== '-version') writeFileSync(args[args.length - 1], 'AAC-BYTES'); return { ok: true, stdout: '', stderr: '' }; });
    const f = file();
    expect((await deliverAacIfOpus(f, 'mp4', opus, 'web', true)).action).toBe('transcoded');
    expect(readFileSync(f, 'utf8')).toBe('AAC-BYTES');
  });
  it('a failed re-encode is refused, not delivered as Opus, and names what asked', async () => {
    setFfmpegRunner(async (_c, args) => (args[0] === '-version' ? { ok: true, stdout: '', stderr: '' } : { ok: false, stdout: '', stderr: 'boom' }));
    const r = await deliverAacIfOpus(file(), 'mp4', opus, 'web', true);
    expect(r.action).toBe('refuse');
    if (r.action === 'refuse') { expect(r.message).toContain("audioCodec 'aac'"); expect(r.message).not.toContain('refused for web'); }
  });
  it('not allowed: the refusal and the kept-Opus note both carry the way to turn it on', async () => {
    setFfmpegRunner(null);
    const r = await deliverAacIfOpus(file(), 'mp4', opus, 'whatsapp');
    expect(r.action === 'refuse' && r.message).toContain('PINEPAPER_ALLOW_FFMPEG=1');
    const k = await deliverAacIfOpus(file(), 'mp4', opus, 'web');
    expect(k.action === 'kept-opus' && k.note).toContain('install FFmpeg yourself');
  });
});

describe('the built-in runner', () => {
  it('refuses any program but ffmpeg and ffprobe before a process starts', async () => {
    const r = await run('sh' as never, ['-c', 'echo hi']);
    expect(r).toEqual({ ok: false, stdout: '', stderr: 'refused: sh is not ffmpeg or ffprobe' });
    expect((await run('ffmpeg', [1 as never])).stderr).toContain('array of strings');
  });
});
