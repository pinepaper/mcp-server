/**
 * RUNS ARE COUNTED FROM THE STUDIO PAGE'S OWN ADDRESS. The browser this package starts has to load that page anyway,
 * so a few words are added to its address: the package version, the app that asked (from a fixed list, else "other"),
 * whether it came over MCP or the command line, and whether the first tool draws a film or edits a scene. There is no
 * extra request, no identifier, and nothing about what is being made. Only pinepaper.studio is told: a Studio of the
 * person's own never is. PINEPAPER_RUN_COUNT=off, DO_NOT_TRACK=1 or a CI machine leaves the address as it was.
 */
import { env } from '../utils/env.js';
import { SERVER_VERSION } from '../version.js';

const PREFIX = 'pp_';
/** Client names are matched against this list and never sent as they came: a private agent's name stays private. */
const APPS = ['claude-code', 'claude', 'cursor', 'windsurf', 'vscode', 'visual studio code', 'codex', 'gemini', 'antigravity', 'muse',
  'chatgpt', 'openai', 'cline', 'roo', 'zed', 'goose', 'opencode', 'hermes', 'kiro', 'copilot', 'jetbrains', 'continue', 'lm studio', 'warp'];

let via: 'cli' | 'mcp' = 'cli';
let app = '';
let kind = '';

export function countedApp(name: string | undefined): string {
  const n = (name ?? '').toLowerCase();
  const hit = APPS.find((a) => new RegExp(`(^|[^a-z])${a}([^a-z]|$)`).test(n));
  return hit ? hit.replace(/ /g, '-') : 'other';
}

/** An MCP client connected. */
export function noteMcpClient(name: string | undefined): void { via = 'mcp'; app = countedApp(name); }

/** A tool was called; the one in flight when the browser starts is the one counted. */
export function noteTool(tool: string): void { kind = tool === 'pinepaper_draw' ? 'draw' : 'scene'; }

function counting(url: URL): boolean {
  if (url.protocol !== 'https:' || url.hostname !== 'pinepaper.studio') return false;
  if (/^(off|0|false|no)$/i.test(env('PINEPAPER_RUN_COUNT')?.trim() ?? '')) return false;
  if (/^(1|true|yes)$/i.test(env('DO_NOT_TRACK')?.trim() ?? '')) return false;
  const ci = env('CI')?.trim();
  return !ci || /^(0|false)$/i.test(ci);
}

/** The address with the count on it, or the address as it was. */
export function countedUrl(address: string): string {
  try {
    const url = new URL(address);
    if (!counting(url)) return address;
    url.searchParams.set(`${PREFIX}v`, SERVER_VERSION);
    url.searchParams.set(`${PREFIX}via`, via);
    if (app) url.searchParams.set(`${PREFIX}app`, app);
    if (kind) url.searchParams.set(`${PREFIX}kind`, kind);
    return url.toString();
  } catch { return address; }
}

/** The address without the count, so that a reload, or a later run in a warm browser, is not counted as another start. */
export function uncountedUrl(address: string): string {
  try {
    const url = new URL(address);
    const keys = [...url.searchParams.keys()].filter((k) => k.startsWith(PREFIX));
    if (!keys.length) return address;
    for (const k of keys) url.searchParams.delete(k);
    return url.toString();
  } catch { return address; }
}
