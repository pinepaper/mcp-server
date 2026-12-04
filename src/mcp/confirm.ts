/**
 * Asking the person before a destructive or paid action, and building the one link an elicitation may carry.
 *
 * THE RULE.
 *  - The client supports elicitation: the person is asked, and THEIR answer decides. An argument the model passes
 *    (`confirm: true`) never skips it: the model is the thing being checked.
 *  - The client does not support elicitation: nobody can be asked, so the action proceeds exactly as it did before
 *    elicitation existed (Claude Desktop and other clients are unchanged).
 *  - PINEPAPER_SKIP_CONFIRMATIONS=1, set in the server's environment by the person who runs it (for unattended runs),
 *    waives the ask. A tool argument can never do that.
 *  - The ask cannot be answered (the client errors, the transport fails, nobody answers within the bound): a
 *    destructive or paid action does NOT proceed. The tool answers, without throwing, that confirmation could not
 *    be obtained and how to go on.
 */
import { env } from '../utils/env.js';
import { ffmpegAllowed, ffmpegExplicitlyDenied, setFfmpegAllowed } from '../utils/capabilities.js';
import type { Server } from './server.js';
import { maybeElicitForm, type FormElicitationInput } from './elicitation.js';

/** How long the person has to answer a prompt, ms. */
export const ELICITATION_TIMEOUT_MS = 120_000;

/** True when the person who runs the server asked, in its environment, for no confirmation prompts. */
export function confirmationsSkipped(): boolean {
  return ['1', 'true', 'on', 'yes'].includes((env('PINEPAPER_SKIP_CONFIRMATIONS') || '').trim().toLowerCase());
}

export type Confirmation =
  | { proceed: true }
  | { proceed: false; reason: 'declined' }
  | { proceed: false; reason: 'unavailable'; detail: string };

export async function confirmWithPerson(
  server: Pick<Server, 'elicitInput'>,
  input: FormElicitationInput,
  opts: { timeoutMs?: number } = {},
): Promise<Confirmation> {
  if (confirmationsSkipped()) return { proceed: true };
  let outcome;
  try {
    outcome = await maybeElicitForm(server, input, { timeoutMs: opts.timeoutMs ?? ELICITATION_TIMEOUT_MS });
  } catch (err) {
    return { proceed: false, reason: 'unavailable', detail: err instanceof Error ? err.message : String(err) };
  }
  if (outcome.action === 'unsupported') return { proceed: true };
  if (outcome.action === 'accept' && outcome.content?.confirm === true) return { proceed: true };
  return { proceed: false, reason: 'declined' };
}

/** What the tool says when the prompt could not be answered. `done` is what did not happen. */
export function unavailableMessage(done: string, detail: string): string {
  return `Confirmation could not be obtained (${detail}), so ${done}. Nothing was changed or charged. `
    + 'Answer the confirmation prompt in your client and call the tool again. '
    + 'Where nobody is there to answer (an unattended run), the person who runs this server can set PINEPAPER_SKIP_CONFIRMATIONS=1 in its environment; a tool argument cannot do this.';
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The page where an account key is minted, on the configured cloud origin: `${origin}/account#service-accounts`.
 * https, or http to this machine, and nothing else; the path, query and any user name are dropped. Takes no tool or
 * model input: the only source is the server's own environment. null when the configured origin is not allowed.
 */
export function apiKeysUrl(): string | null {
  const base = (env('PINEPAPER_CLOUD_URL') || 'https://cloud.pinepaper.studio').trim();
  let u: URL;
  try { u = new URL(base); } catch { return null; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && LOOPBACK.has(u.hostname))) return null;
  return `${u.origin}/account#service-accounts`;
}

export interface FfmpegConsentResult {
  allowed: boolean;
  declined?: boolean;
  unsupported?: boolean;
}

const ffmpegDecisions = new WeakMap<Pick<Server, 'elicitInput'>, 'accepted' | 'declined'>();

/**
 * Interactive first-run consent for running the user's own FFmpeg/FFprobe on PATH.
 * Only activates when client supports form elicitation AND the operator did not
 * explicitly forbid FFmpeg in env; otherwise leaves FFmpeg disabled cleanly.
 */
export async function elicitFfmpegConsent(
  server: Pick<Server, 'elicitInput'>,
  reason: string,
  opts: { timeoutMs?: number } = {},
): Promise<FfmpegConsentResult> {
  if (ffmpegAllowed()) return { allowed: true };
  if (ffmpegExplicitlyDenied()) return { allowed: false, declined: true };
  const cached = ffmpegDecisions.get(server);
  if (cached === 'accepted') {
    setFfmpegAllowed(true);
    return { allowed: true };
  }
  if (cached === 'declined') {
    return { allowed: false, declined: true };
  }
  let outcome;
  try {
    outcome = await maybeElicitForm(
      server,
      {
        message: `PinePaper needs local FFmpeg on PATH to ${reason}. PinePaper does not download or bundle FFmpeg — it only runs the ffmpeg and ffprobe already installed on your system. Allow local FFmpeg for this session?`,
        requestedSchema: {
          type: 'object',
          properties: {
            allowFfmpeg: {
              type: 'boolean',
              title: 'Allow local FFmpeg on PATH for this session?',
              // Not ticked for the person: pressing Accept without reading must not allow a program to run.
              default: false,
            },
          },
          required: ['allowFfmpeg'],
        },
      },
      { timeoutMs: opts.timeoutMs ?? ELICITATION_TIMEOUT_MS },
    );
  } catch {
    return { allowed: false, declined: true };
  }
  if (outcome.action === 'unsupported') {
    return { allowed: false, unsupported: true };
  }
  if (outcome.action === 'accept' && outcome.content?.allowFfmpeg === true) {
    ffmpegDecisions.set(server, 'accepted');
    setFfmpegAllowed(true);
    return { allowed: true };
  }
  ffmpegDecisions.set(server, 'declined');
  return { allowed: false, declined: true };
}

export interface SceneFolderConsentResult {
  allowed: boolean;
  declined?: boolean;
  unsupported?: boolean;
  /** The ask could not be answered (an error or no answer in time). */
  unavailable?: boolean;
}

/** Yes for a folder lasts the process; a No lasts the session (one server). Unanswered asks are not remembered. */
const sceneFolderAllowed = new Set<string>();
const sceneFolderDeclined = new WeakMap<Pick<Server, 'elicitInput'>, Set<string>>();

/** Tests only: forget every answer. */
export function resetSceneFolderConsent(): void {
  sceneFolderAllowed.clear();
}

/**
 * Before the first save by projectId into the default scene folder (in the home folder; PINEPAPER_SCENE_DIR is not
 * set), the person is asked once, by name of the exact folder, with the box NOT ticked. Fails closed: a No, a client
 * that cannot ask, an error or no answer within the bound all refuse the save. Reading never asks.
 */
export async function elicitSceneFolderConsent(
  server: Pick<Server, 'elicitInput'>,
  folder: string,
  opts: { timeoutMs?: number } = {},
): Promise<SceneFolderConsentResult> {
  if (sceneFolderAllowed.has(folder)) return { allowed: true };
  if (sceneFolderDeclined.get(server)?.has(folder)) return { allowed: false, declined: true };
  let outcome;
  try {
    outcome = await maybeElicitForm(
      server,
      {
        message: `PinePaper wants to save a scene by projectId in the default scene folder, ${folder} (PINEPAPER_SCENE_DIR is not set). `
          + 'It writes only scene files there, readable by you alone, and creates the folder if it is missing. Allow saving scenes in this folder for this session?',
        requestedSchema: {
          type: 'object',
          properties: {
            allowSceneFolder: {
              type: 'boolean',
              title: `Allow saving scenes in ${folder}?`,
              default: false,
            },
          },
          required: ['allowSceneFolder'],
        },
      },
      { timeoutMs: opts.timeoutMs ?? ELICITATION_TIMEOUT_MS },
    );
  } catch {
    return { allowed: false, unavailable: true };
  }
  if (outcome.action === 'unsupported') return { allowed: false, unsupported: true };
  if (outcome.action === 'accept' && outcome.content?.allowSceneFolder === true) {
    sceneFolderAllowed.add(folder);
    return { allowed: true };
  }
  const declined = sceneFolderDeclined.get(server) ?? new Set<string>();
  declined.add(folder);
  sceneFolderDeclined.set(server, declined);
  return { allowed: false, declined: true };
}
