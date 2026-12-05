/**
 * Zero internal-leakage guard for public mcp-server.
 * Verifies repository files contain 0 internal doc markers, private repo refs, or live keys.
 */
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
// @ts-ignore - JS helper script in scripts/
import { matchInternalLeak, restrictedTermHash, RESTRICTED_TERM_HASHES, scanDirectoryForInternalLeaks } from '../../../scripts/check-internal-leaks.mjs';

const REPO_ROOT = resolve(import.meta.dir, '..', '..', '..');

describe('public repository internal-leakage guard', () => {
  it('flags internal doc markers, private repo refs, and real keys while ignoring test placeholders', () => {
    expect(matchInternalLeak(`INTERNAL ${'\u2014'} private strategy doc`)).toBe('internal-marker');
    // Restricted terms are hashed: test the matcher with a term of its own, so no real one is written here.
    const own = new Set([restrictedTermHash('zyxw'), restrictedTermHash('acme-widget')]);
    expect(matchInternalLeak('built with Zyxw today', own)).toBe('restricted-term');
    expect(matchInternalLeak('the Acme Widget kit', own)).toBe('restricted-term');
    expect(matchInternalLeak('see acme_widget/x', own)).toBe('restricted-term');
    expect(matchInternalLeak('AcmeWidget', own)).toBeNull();
    expect(matchInternalLeak('zyxwv and acme', own)).toBeNull();
    expect(RESTRICTED_TERM_HASHES.size).toBeGreaterThan(0);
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
