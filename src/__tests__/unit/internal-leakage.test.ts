/**
 * Zero internal-leakage guard for public mcp-server.
 * Verifies repository files contain 0 internal doc markers, private repo refs, or live keys.
 */
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
// @ts-ignore - JS helper script in scripts/
import { matchInternalLeak, scanDirectoryForInternalLeaks } from '../../../scripts/check-internal-leaks.mjs';

const REPO_ROOT = resolve(import.meta.dir, '..', '..', '..');

describe('public repository internal-leakage guard', () => {
  it('flags internal doc markers, private repo refs, and real keys while ignoring test placeholders', () => {
    expect(matchInternalLeak(`INTERNAL ${'\u2014'} private strategy doc`)).toBe('internal-marker');
    expect(matchInternalLeak(`See benchmarks/${'competitive-'}` + '2026-12-01/REPORT.md')).toBe('internal-benchmarks-path');
    expect(matchInternalLeak(`pinepaper-${'marketing-bot'}`)).toBe('private-marketing-repo');
    expect(matchInternalLeak(`built with ${'Re'}motion`)).toBe('competitor-name');
    expect(matchInternalLeak(`${'Hyper'}Frames`)).toBe('competitor-name');
    expect(matchInternalLeak('emotional promotion')).toBeNull();
    expect(matchInternalLeak(`Bearer pp_${'sa_'}a1b2c3d4e5f6g7h8i9j0`)).toBe('real-api-key');

    expect(matchInternalLeak('pp_sa_fake0123456789abcd')).toBeNull();
    expect(matchInternalLeak('pp_live_FAKEFAKEFAKE1234')).toBeNull();
    expect(matchInternalLeak('internal studio rendering helper')).toBeNull();
  });

  it('all tracked and non-ignored repository files contain zero internal leaks', () => {
    const report = scanDirectoryForInternalLeaks(REPO_ROOT);
    expect(report.scannedFiles).toBeGreaterThan(20);
    expect(report.matches).toEqual([]);
  });
});
