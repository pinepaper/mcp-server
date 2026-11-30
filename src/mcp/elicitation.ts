/**
 * MCP Elicitation helpers (MCP 2025-11-25).
 *
 * Wraps server.elicitInput for form-based confirmation and out-of-band URL
 * interactions. Non-elicitation clients receive `{ action: 'unsupported' }`
 * immediately without waiting or hanging.
 */
import { randomUUID } from 'node:crypto';
import type { Server } from './server.js';
import type { ElicitRequestFormParams, ElicitResult } from './types.js';

export type ElicitationOutcome = ElicitResult | { action: 'unsupported' };

export interface FormElicitationInput {
  message: string;
  requestedSchema: ElicitRequestFormParams['requestedSchema'];
}

export interface UrlElicitationInput {
  message: string;
  url: string;
  elicitationId?: string;
}

export async function maybeElicitForm(
  server: Pick<Server, 'elicitInput'>,
  input: FormElicitationInput,
  opts?: { timeoutMs?: number },
): Promise<ElicitationOutcome> {
  return server.elicitInput(
    {
      mode: 'form',
      message: input.message,
      requestedSchema: input.requestedSchema,
    },
    opts,
  );
}

/** An elicitation URL is https, or http to this machine, with no user name and no query. */
export function isSafeElicitationUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.username || u.password || u.search) return false;
  return u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname));
}

export async function maybeElicitUrl(
  server: Pick<Server, 'elicitInput'>,
  input: UrlElicitationInput,
  opts?: { timeoutMs?: number },
): Promise<ElicitationOutcome> {
  if (!isSafeElicitationUrl(input.url)) throw new Error('refused an elicitation URL that is not https (or local http) or that carries credentials or a query');
  return server.elicitInput(
    {
      mode: 'url',
      message: input.message,
      url: input.url,
      elicitationId: input.elicitationId ?? randomUUID(),
    },
    opts,
  );
}
