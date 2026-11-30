/**
 * Scrub secrets and personal paths from text before it leaves this machine (pinepaper_report_bug).
 *
 * The text is the model's own free text, so anything it has seen in a tool result can be in it. Each match is
 * replaced by `[removed:<kind>]`; never a prefix, suffix or hash of what was there. The home directory is the one
 * exception to the marker: `/Users/alice/proj/a.ts` becomes `~/proj/a.ts`, so a path stays useful.
 * Counted by kind so the caller can tell the person what was taken out.
 */
import { homedir } from 'node:os';

export interface ScrubResult {
  text: string;
  total: number;
  byKind: Record<string, number>;
}

type Rule = { kind: string; re: RegExp; replace: string | ((...m: string[]) => string) };

const marker = (kind: string) => `[removed:${kind}]`;

const RULES: Rule[] = [
  // Header values, whole line or quoted value: Authorization / Cookie / Set-Cookie / Proxy-Authorization.
  { kind: 'header', re: /\b(authorization|proxy-authorization|cookie|set-cookie)(["']?\s*[:=]\s*)(["']?)[^\r\n"']+\3/gi,
    replace: (_m, name, sep, q) => `${name}${sep}${q}${marker('header')}${q}` },
  { kind: 'bearer-token', re: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/g, replace: `Bearer ${marker('bearer-token')}` },
  { kind: 'api-key', re: /\bpp_(?:sa|live)_[A-Za-z0-9_-]+/g, replace: marker('api-key') },
  { kind: 'jwt', re: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, replace: marker('jwt') },
  { kind: 'vendor-key', re: /\bsk-[A-Za-z0-9_-]{16,}/g, replace: marker('vendor-key') },
  { kind: 'vendor-key', re: /\bAIza[0-9A-Za-z_-]{30,}/g, replace: marker('vendor-key') },
  { kind: 'vendor-key', re: /\bgh[pousr]_[A-Za-z0-9]{30,}/g, replace: marker('vendor-key') },
  { kind: 'vendor-key', re: /\bgithub_pat_[A-Za-z0-9_]{20,}/g, replace: marker('vendor-key') },
  { kind: 'vendor-key', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g, replace: marker('vendor-key') },
  { kind: 'vendor-key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, replace: marker('vendor-key') },
  // A secret in a URL query: ?token=… &key=… &signature=… (also X-Amz-Signature, api_key, access_token, secret, password).
  { kind: 'query-secret', re: /([?&;](?:[A-Za-z0-9-]*(?:token|key|signature|sig|secret|password|passwd))=)[^&\s"'#)<>]+/gi,
    replace: (_m, head) => `${head}${marker('query-secret')}` },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Home-directory rules: the real one first (it may be anywhere), then the generic shapes. */
function homeRules(): RegExp[] {
  const rules: RegExp[] = [];
  let home = '';
  try { home = homedir(); } catch { /* no home: the generic shapes still apply */ }
  if (home && home.length > 2 && home !== '/') {
    const fwd = home.replace(/\\/g, '/').replace(/\/+$/, '');
    const back = fwd.replace(/\//g, '\\');
    rules.push(new RegExp(`(?<![\\w.~-])${escapeRe(fwd)}(?![\\w-])`, 'gi'));
    if (back !== fwd) rules.push(new RegExp(`(?<![\\w.~-])${escapeRe(back)}(?![\\w-])`, 'gi'));
  }
  rules.push(
    /(?<![\w.~-])[A-Za-z]:[\\/]+Users[\\/]+[^/\\\s"'`:<>|*?]+/gi,
    /(?<![\w.~-])\/Users\/[^/\\\s"'`:<>|*?]+/g,
    /(?<![\w.~-])\/home\/[^/\\\s"'`:<>|*?]+/g,
  );
  return rules;
}

export function scrubText(input: string, literals: readonly string[] = []): ScrubResult {
  let text = input;
  const byKind: Record<string, number> = {};
  const count = (kind: string, n: number) => { if (n > 0) byKind[kind] = (byKind[kind] || 0) + n; };
  // A key the caller holds is removed wherever it appears, in any shape.
  for (const lit of literals) {
    if (lit && lit.length >= 8 && text.includes(lit)) {
      const parts = text.split(lit);
      count('api-key', parts.length - 1);
      text = parts.join(marker('api-key'));
    }
  }
  for (const rule of RULES) {
    let n = 0;
    text = text.replace(rule.re, (...args: unknown[]) => {
      n++;
      return typeof rule.replace === 'string' ? rule.replace : rule.replace(...(args as string[]));
    });
    count(rule.kind, n);
  }
  for (const re of homeRules()) {
    let n = 0;
    text = text.replace(re, () => { n++; return '~'; });
    count('home-path', n);
  }
  // Windows separators after the prefix stay as typed; only the account name is gone.
  const total = Object.values(byKind).reduce((a, b) => a + b, 0);
  return { text, total, byKind };
}

/** Scrub every string inside a JSON-like value, in place of a copy; returns the merged counts. */
export function scrubValue<T>(value: T, literals: readonly string[], acc: ScrubResult): T {
  if (typeof value === 'string') {
    const r = scrubText(value, literals);
    acc.total += r.total;
    for (const [k, n] of Object.entries(r.byKind)) acc.byKind[k] = (acc.byKind[k] || 0) + n;
    return r.text as unknown as T;
  }
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, literals, acc)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = scrubValue(v, literals, acc);
    return out as T;
  }
  return value;
}
