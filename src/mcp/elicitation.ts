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

export async function maybeElicitUrl(
  server: Pick<Server, 'elicitInput'>,
  input: UrlElicitationInput,
  opts?: { timeoutMs?: number },
): Promise<ElicitationOutcome> {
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
