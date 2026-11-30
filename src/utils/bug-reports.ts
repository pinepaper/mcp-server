import { env } from './env.js';

/** PINEPAPER_BUG_REPORTS=off (or 0, false, no, disabled) turns pinepaper_report_bug off on this machine. */
export function bugReportsEnabled(): boolean {
  const v = (env('PINEPAPER_BUG_REPORTS') || '').trim().toLowerCase();
  return !['off', '0', 'false', 'no', 'disabled'].includes(v);
}
