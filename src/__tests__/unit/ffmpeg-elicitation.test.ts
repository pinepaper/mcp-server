import { describe, it, expect, afterEach } from 'bun:test';
import { elicitFfmpegConsent } from '../../mcp/confirm.js';
import { ffmpegAllowed, ffmpegExplicitlyDenied, setFfmpegAllowed } from '../../utils/capabilities.js';
import { setupCommand } from '../../cli/commands/setup.js';
import type { Server } from '../../mcp/server.js';

const origEnv = process.env.PINEPAPER_ALLOW_FFMPEG;

afterEach(() => {
  setFfmpegAllowed(undefined);
  if (origEnv === undefined) delete process.env.PINEPAPER_ALLOW_FFMPEG;
  else process.env.PINEPAPER_ALLOW_FFMPEG = origEnv;
});

function fakeServer(outcome: Awaited<ReturnType<Server['elicitInput']>>): {
  server: Pick<Server, 'elicitInput'>;
  calls: number;
} {
  const state = {
    calls: 0,
    server: {
      elicitInput: async () => {
        state.calls += 1;
        return outcome;
      },
    } as Pick<Server, 'elicitInput'>,
  };
  return state;
}

describe('FFmpeg first-run elicitation and setup helper (Item #2)', () => {
  it('detects explicit denial values in PINEPAPER_ALLOW_FFMPEG', () => {
    delete process.env.PINEPAPER_ALLOW_FFMPEG;
    expect(ffmpegExplicitlyDenied()).toBe(false);
    for (const v of ['0', 'false', 'no', 'off', 'FALSE']) {
      process.env.PINEPAPER_ALLOW_FFMPEG = v;
      expect(ffmpegExplicitlyDenied()).toBe(true);
    }
    process.env.PINEPAPER_ALLOW_FFMPEG = '1';
    expect(ffmpegExplicitlyDenied()).toBe(false);
  });

  it('keeps FFmpeg off when client does not support elicitation', async () => {
    setFfmpegAllowed(undefined);
    delete process.env.PINEPAPER_ALLOW_FFMPEG;
    const { server } = fakeServer({ action: 'unsupported' });
    const res = await elicitFfmpegConsent(server, 'transcode audio to AAC');
    expect(res).toEqual({ allowed: false, unsupported: true });
    expect(ffmpegAllowed()).toBe(false);
  });

  it('prompts once on accept, enables session FFmpeg, and caches the consent', async () => {
    setFfmpegAllowed(undefined);
    delete process.env.PINEPAPER_ALLOW_FFMPEG;
    const mock = fakeServer({ action: 'accept', content: { allowFfmpeg: true } });

    const first = await elicitFfmpegConsent(mock.server, 'transcode audio to AAC');
    expect(first).toEqual({ allowed: true });
    expect(ffmpegAllowed()).toBe(true);
    expect(mock.calls).toBe(1);

    // Reset process flag to prove per-server decision cache works without re-prompting.
    setFfmpegAllowed(false);
    // Once false explicitly via setFfmpegAllowed(false), ffmpegExplicitlyDenied() stops before cache;
    // reset override back to undefined to test session cache directly:
    setFfmpegAllowed(undefined);
    const second = await elicitFfmpegConsent(mock.server, 'join segments');
    expect(second).toEqual({ allowed: true });
    expect(mock.calls).toBe(1);
  });

  it('prompts once on decline and caches the refusal for the session', async () => {
    setFfmpegAllowed(undefined);
    delete process.env.PINEPAPER_ALLOW_FFMPEG;
    const mock = fakeServer({ action: 'decline' });

    const first = await elicitFfmpegConsent(mock.server, 'transcode audio to AAC');
    expect(first).toEqual({ allowed: false, declined: true });
    expect(ffmpegAllowed()).toBe(false);
    expect(mock.calls).toBe(1);

    const second = await elicitFfmpegConsent(mock.server, 'transcode audio to AAC');
    expect(second).toEqual({ allowed: false, declined: true });
    expect(mock.calls).toBe(1);
  });

  it('respects PINEPAPER_ALLOW_FFMPEG=0 without sending elicitation', async () => {
    process.env.PINEPAPER_ALLOW_FFMPEG = '0';
    const mock = fakeServer({ action: 'accept', content: { allowFfmpeg: true } });
    const res = await elicitFfmpegConsent(mock.server, 'transcode audio');
    expect(res).toEqual({ allowed: false, declined: true });
    expect(mock.calls).toBe(0);
  });

  it('setup command accepts --allow-ffmpeg and writes PINEPAPER_ALLOW_FFMPEG=1', async () => {
    const logged: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => logged.push(args.map(String).join(' '));
    try {
      const code = await setupCommand.run(['claude-code', '--allow-ffmpeg', '--json']);
      expect(code).toBe(0);
    } finally {
      console.log = origLog;
    }
    const payload = JSON.parse(logged.join('\n')) as { options?: { allowFfmpeg?: boolean }; snippet?: string };
    expect(payload.options?.allowFfmpeg).toBe(true);
    expect(payload.snippet).toContain('PINEPAPER_ALLOW_FFMPEG=1');
  });
});
