/**
 * The PinePaper Desktop discovery file names an address the server sends a token to and opens a page from. It is read only when
 * it is the user's own file and not writable by every user, and only while the process it names is the user's own and running.
 */
import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { chmodSync, chownSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDesktopDiscovery } from '../../browser/local-studio.js';

const dirs: string[] = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });

function discoveryFile(mode: number, pid?: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'pp-discovery-trust-'));
  dirs.push(dir);
  const path = join(dir, 'desktop-studio.json');
  writeFileSync(path, JSON.stringify({ url: 'http://127.0.0.1:41234', token: '0123456789abcdef0123456789abcdef', ...(pid ? { pid } : {}) }));
  chmodSync(path, mode);
  return path;
}

describe('the desktop discovery file is trusted only when it is the user\'s own', () => {
  it('a file the user owns is read, whether private, group-readable or group-writable (a private-group umask makes it so)', () => {
    for (const mode of [0o600, 0o644, 0o664]) expect(readDesktopDiscovery(discoveryFile(mode))?.url).toBe('http://127.0.0.1:41234');
  });

  it('a file every user can write to is ignored, and the server says so on stderr', () => {
    const lines: string[] = [];
    const spy = spyOn(console, 'error').mockImplementation((...a: unknown[]) => { lines.push(a.join(' ')); });
    try {
      const path = discoveryFile(0o666);
      expect(readDesktopDiscovery(path)).toBeNull();
      expect(readDesktopDiscovery(path)).toBeNull();
      expect(lines.filter((l) => l.includes('every user can write to it')).length).toBe(1);
      expect(lines.join('\n')).not.toContain('0123456789abcdef');
    } finally { spy.mockRestore(); }
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() !== 0)('a file that belongs to another user is ignored', () => {
    const spy = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const path = discoveryFile(0o600);
      chownSync(path, 65534, 65534);
      expect(readDesktopDiscovery(path)).toBeNull();
    } finally { spy.mockRestore(); }
  });

  it('a process id that exists but may not be signalled belongs to someone else, so the file is not trusted', () => {
    const path = discoveryFile(0o600, 4242);
    const kill = spyOn(process, 'kill').mockImplementation(() => { throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); });
    try {
      expect(readDesktopDiscovery(path)).toBeNull();
    } finally { kill.mockRestore(); }
    const alive = spyOn(process, 'kill').mockImplementation(() => true);
    try {
      expect(readDesktopDiscovery(path)?.pid).toBe(4242);
    } finally { alive.mockRestore(); }
  });
});
