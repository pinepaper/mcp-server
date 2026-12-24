/** The run count says the version, the kind of app and the kind of tool, to pinepaper.studio only, and can be turned off. */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { countedApp, countedUrl, noteMcpClient, noteTool, uncountedUrl } from '../../browser/run-count.js';
import { SERVER_VERSION } from '../../version.js';

const PAGE = 'https://pinepaper.studio/editor?agent=1&mode=agent';
const NAMES = ['PINEPAPER_RUN_COUNT', 'DO_NOT_TRACK', 'CI'] as const;
const before = NAMES.map((n) => process.env[n]);
beforeEach(() => { for (const n of NAMES) delete process.env[n]; });
afterEach(() => { NAMES.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; }); });

describe('the run count', () => {
  it('adds four plain words and nothing else', () => {
    noteMcpClient('claude-code');
    noteTool('pinepaper_draw');
    expect(Object.fromEntries(new URL(countedUrl(PAGE)).searchParams)).toEqual({ agent: '1', mode: 'agent', pp_v: SERVER_VERSION, pp_via: 'mcp', pp_app: 'claude-code', pp_kind: 'draw' });
    noteTool('pinepaper_create_item');
    expect(new URL(countedUrl(PAGE)).searchParams.get('pp_kind')).toBe('scene');
  });
  it('never sends a name that is not on its list', () => {
    expect(countedApp('Acme Internal Agent for Jane')).toBe('other');
    expect(countedApp(undefined)).toBe('other');
    expect(countedApp('cursor-vscode')).toBe('cursor');
    expect(countedApp('Visual Studio Code')).toBe('visual-studio-code');
    expect(countedApp('museum-guide')).toBe('other');
  });
  it('is off when asked, on a CI machine, and for any other Studio', () => {
    for (const [n, v] of [['PINEPAPER_RUN_COUNT', 'off'], ['DO_NOT_TRACK', '1'], ['CI', 'true']] as const) {
      process.env[n] = v;
      expect(countedUrl(PAGE)).toBe(PAGE);
      delete process.env[n];
    }
    for (const u of ['http://localhost:3000/editor?agent=1', 'https://studio.example.com/editor', 'http://127.0.0.1:9/__pp_auth?token=x']) expect(countedUrl(u)).toBe(u);
  });
  it('comes off again', () => { expect(uncountedUrl(countedUrl(PAGE))).toBe(PAGE); });
});
