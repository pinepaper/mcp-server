/**
 * The FFmpeg question after the review of #96 (findings 8 and 9), through the real consent function and handler.
 *
 * - The box is not ticked for the person: Accept without changing it allows nothing.
 * - The person is asked only when a step that needs FFmpeg is about to run AND an ffmpeg is on PATH. With none
 *   installed, the reply says so and nobody is asked. Declining, no elicitation, a timeout and
 *   PINEPAPER_ALLOW_FFMPEG=0 are held by ffmpeg-elicitation.test.ts.
 */
import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { elicitFfmpegConsent } from '../../mcp/confirm.js';
import { ffmpegAllowed, setFfmpegAllowed } from '../../utils/capabilities.js';
import { ffmpegOnPath } from '../../utils/ffmpeg-on-path.js';
import { currentFfmpegRunner, setFfmpegRunner } from '../../tools/export-file-receipt.js';
import { handleToolCall } from '../../tools/handlers.js';
import { resetBackgroundExportRegistry } from '../../tools/background-exports.js';
import type { Server } from '../../mcp/server.js';

const saved = { path: process.env.PATH, allow: process.env.PINEPAPER_ALLOW_FFMPEG, runner: currentFfmpegRunner() };
const temps: string[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'pp-ffpath-')); temps.push(d); return d; };
/** A folder holding a program named ffmpeg (it is never run: only its presence is looked at). */
function folderWithFfmpeg(): string {
  const d = tmp();
  writeFileSync(join(d, 'ffmpeg'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(d, 'ffmpeg'), 0o755);
  return d;
}

beforeEach(() => {
  setFfmpegAllowed(undefined);
  delete process.env.PINEPAPER_ALLOW_FFMPEG;
  // No ffmpeg can run in these tests, whatever is installed: the runner says it is missing.
  setFfmpegRunner(null);
});
afterEach(() => {
  process.env.PATH = saved.path;
  if (saved.allow === undefined) delete process.env.PINEPAPER_ALLOW_FFMPEG; else process.env.PINEPAPER_ALLOW_FFMPEG = saved.allow;
  setFfmpegAllowed(undefined);
  setFfmpegRunner(saved.runner);
  resetBackgroundExportRegistry();
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

describe('the box is not ticked for the person (finding 8)', () => {
  it('the form offers false, and Accept with the default allows nothing', async () => {
    const asked: Array<{ requestedSchema: { properties: { allowFfmpeg: { default: unknown } } } }> = [];
    const server = {
      elicitInput: async (p: never) => {
        asked.push(p);
        // A client that sends the form back unchanged returns its default.
        return { action: 'accept', content: { allowFfmpeg: (p as typeof asked[number]).requestedSchema.properties.allowFfmpeg.default } };
      },
    } as unknown as Pick<Server, 'elicitInput'>;
    const r = await elicitFfmpegConsent(server, 'join segments');
    expect(asked[0]!.requestedSchema.properties.allowFfmpeg.default).toBe(false);
    expect(r.allowed).toBe(false);
    expect(ffmpegAllowed()).toBe(false);
  });
});

describe('ffmpegOnPath looks at the folders and runs nothing', () => {
  it('finds an executable ffmpeg, and not a plain file or an empty PATH', () => {
    expect(ffmpegOnPath(folderWithFfmpeg(), 'linux')).toBe(true);
    const plain = tmp();
    writeFileSync(join(plain, 'ffmpeg'), 'not a program');
    chmodSync(join(plain, 'ffmpeg'), 0o644);
    expect(ffmpegOnPath(plain, 'linux')).toBe(false);
    expect(ffmpegOnPath('', 'linux')).toBe(false);
    expect(ffmpegOnPath(`${tmp()}:${folderWithFfmpeg()}`, 'linux')).toBe(true);
  });
  it('on Windows, by the extensions in PATHEXT', () => {
    const d = tmp();
    writeFileSync(join(d, 'ffmpeg.EXE'), 'MZ');
    expect(ffmpegOnPath(d, 'win32', '.COM;.EXE')).toBe(true);
    expect(ffmpegOnPath(d, 'win32', '.COM;.BAT')).toBe(false);
  });
});

/** A studio whose export answers `exportAnswer`; it counts what reached the encoder, in order with the asks. */
function studio(exportAnswer: unknown, events: string[]) {
  return {
    connected: true,
    exportStatus: async () => null,
    cancelExport: async () => false,
    executeCode: async (code: string) => {
      if (code.includes('sceneManager') && code.includes('sceneChain')) { events.push('read-chain'); return { success: true, result: { ok: false, reason: 'this studio has no scene manager' } }; }
      if (code.includes('Smart export')) { events.push('export'); return exportAnswer; }
      return { success: true, result: null };
    },
    takeScreenshot: async () => undefined,
  };
}
const failedExport = { success: true, result: { success: false, error: 'the encoder stopped' } };

async function exportWith(args: Record<string, unknown>, events: string[], answer: unknown = failedExport) {
  const asked: string[] = [];
  const r = await handleToolCall('pinepaper_agent_export', { platform: 'web', allowStaleBuild: true, ...args }, {
    executeInBrowser: true,
    executionMode: 'puppeteer',
    staleBuildChecked: true,
    browserController: studio(answer, events) as never,
    elicitFfmpegConsent: async (reason: string) => { asked.push(reason); events.push('ask'); return { allowed: false, declined: true }; },
  });
  return { r, asked, all: (r.content as Array<{ type: string; text?: string }>).map((c) => c.text ?? '').join('\n') };
}

describe('asked only when the answer matters (finding 9)', () => {
  it('no ffmpeg on PATH: nobody is asked, and the reply says it is not installed', async () => {
    process.env.PATH = tmp();
    const events: string[] = [];
    const { asked, all } = await exportWith({ format: 'mp4', audioCodec: 'aac' }, events);
    expect(asked).toEqual([]);
    expect(all).toContain('No ffmpeg was found on PATH, so you were not asked to allow FFmpeg');
    expect(all).toContain('AAC');
  });

  it('ffmpeg on PATH: the step that needs it asks, once', async () => {
    process.env.PATH = folderWithFfmpeg();
    const events: string[] = [];
    const { asked, all } = await exportWith({ format: 'mp4', audioCodec: 'aac' }, events);
    expect(asked.length).toBe(1);
    expect(asked[0]).toContain('AAC');
    // audioCodec 'aac' decides the code the studio runs, so it is asked before the export.
    expect(events.indexOf('ask')).toBeLessThan(events.indexOf('export'));
    expect(all).not.toContain('No ffmpeg was found on PATH');
  });

  it('a bitrate cap is not asked about before the export runs: an export that fails never asks', async () => {
    process.env.PATH = folderWithFfmpeg();
    const events: string[] = [];
    const { asked } = await exportWith({ format: 'mp4', bitrate: 2_000_000, enforceBitrate: true }, events);
    expect(events).toContain('export');
    expect(asked).toEqual([]);
  });

  it('perScene asks only once the chain can be cached: a chain the studio cannot split never asks', async () => {
    process.env.PATH = folderWithFfmpeg();
    const events: string[] = [];
    const { asked } = await exportWith({ format: 'mp4', perScene: true, parallel: 1 }, events);
    expect(events[0]).toBe('read-chain');
    expect(asked).toEqual([]);
  });
});
