/**
 * Zero internal-leakage guard for public mcp-server.
 * Verifies repository files contain 0 internal doc markers, private repo refs, or live keys.
 */
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
// @ts-ignore - JS helper script in scripts/
import { matchInternalLeak, restrictedTermHash, RESTRICTED_TERM_HASHES, scanDirectoryForInternalLeaks, scanMessage } from '../../../scripts/check-internal-leaks.mjs';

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

  it('flags tracking codes, home-folder paths and session links, and leaves ordinary tokens', () => {
    const code = ['ABCDE', '12'].join('');
    expect(matchInternalLeak(`fixes ${code}`)).toBe('tracking-code');
    expect(matchInternalLeak(`the ${'B'}45 route`)).toBe('tracking-code');
    expect(matchInternalLeak(`see /Users/${'jdoe'}/work`)).toBe('local-home-path');
    expect(matchInternalLeak(`https://claude.ai/code/${'session'}_abc`)).toBe('session-link');
    for (const ok of ['BASE64 data', 'H264 video', 'FLOAT32', '/Users/alice/x', '/home/runner/work', 'FAKETOKENVALUE123', 'B4 paper', 'AB1234']) {
      expect(matchInternalLeak(ok)).toBeNull();
    }
  });

  it('scans a commit message and skips its comment lines', () => {
    const code = ['ABCDE', '12'].join('');
    const found = scanMessage(`fix: wrap text\n\nfound by ${code}\n# ${code} in a comment is dropped by git`);
    expect(found.map((f) => [f.line, f.rule])).toEqual([[3, 'tracking-code']]);
    expect(scanMessage('fix: wrap text\n\nA neutral body.')).toEqual([]);
  });

  it('all tracked and non-ignored repository files contain zero internal leaks', () => {
    const report = scanDirectoryForInternalLeaks(REPO_ROOT);
    expect(report.scannedFiles).toBeGreaterThan(20);
    expect(report.matches).toEqual([]);
  });
});
