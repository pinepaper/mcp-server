import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkMediaLicense, handleStockMedia, renderCreditsMarkdown, slugify, stripHtmlTags } from '../../tools/stock-media.js';
import { DrawInputSchema, StockMediaInputSchema } from '../../types/schemas.js';
import { safeFetchDeps } from '../../utils/safe-fetch.js';

describe('checkMediaLicense', () => {
  it('allows commercial-permissive structured licenses', () => {
    for (const lic of ['CC0', 'CC0-1.0', 'Public Domain', 'PDM', 'CC-BY', 'CC BY 4.0', 'cc-by-3.0', 'Pexels License', 'Pixabay Content License']) {
      expect(checkMediaLicense(lic, true).allowed, lic).toBe(true);
    }
    expect(checkMediaLicense('CC0-1.0', true).attributionRequired).toBe(false);
    expect(checkMediaLicense('CC-BY-4.0', true).attributionRequired).toBe(true);
    expect(checkMediaLicense('Pexels License', true).attributionRequired).toBe(false);
  });

  it('rejects NC, ND, reserved, and missing/unknown licenses in commercial mode', () => {
    for (const lic of ['', '   ', 'CC-BY-NC-4.0', 'CC BY-NC-SA', 'CC-BY-ND', 'All Rights Reserved', 'Copyrighted', 'Custom Mystery License']) {
      const res = checkMediaLicense(lic, true);
      expect(res.allowed, lic).toBe(false);
      expect(res.reason).toBeTruthy();
    }
  });
});

describe('handleStockMedia', () => {
  let dir: string;
  let prevExport: string | undefined;
  let prevPexels: string | undefined;
  let prevPixabay: string | undefined;
  let prevFreesound: string | undefined;
  const origLookup = safeFetchDeps.lookup;
  const origRequest = safeFetchDeps.request;

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pp-stock-')));
    prevExport = process.env.PINEPAPER_EXPORT_DIR;
    prevPexels = process.env.PEXELS_API_KEY;
    prevPixabay = process.env.PIXABAY_API_KEY;
    prevFreesound = process.env.FREESOUND_API_KEY;
    process.env.PINEPAPER_EXPORT_DIR = dir;
    delete process.env.PEXELS_API_KEY;
    delete process.env.PIXABAY_API_KEY;
    delete process.env.FREESOUND_API_KEY;
    safeFetchDeps.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
  });

  afterEach(() => {
    safeFetchDeps.lookup = origLookup;
    safeFetchDeps.request = origRequest;
    if (prevExport === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = prevExport;
    if (prevPexels === undefined) delete process.env.PEXELS_API_KEY; else process.env.PEXELS_API_KEY = prevPexels;
    if (prevPixabay === undefined) delete process.env.PIXABAY_API_KEY; else process.env.PIXABAY_API_KEY = prevPixabay;
    if (prevFreesound === undefined) delete process.env.FREESOUND_API_KEY; else process.env.FREESOUND_API_KEY = prevFreesound;
    rmSync(dir, { recursive: true, force: true });
  });

  it('filters Openverse results through license check and downloads with ledger + CREDITS.md', async () => {
    safeFetchDeps.request = async (url) => {
      if (url.hostname === 'api.openverse.org') {
        return new Response(JSON.stringify({
          results: [
            { title: 'Blocked NC Photo', creator: 'Alice', license: 'by-nc', license_version: '4.0', url: 'https://cdn.example.com/nc.jpg', foreign_landing_url: 'https://example.com/nc', filetype: 'jpg' },
            { title: 'Sunny Coast', creator: 'Bob', license: 'by', license_version: '4.0', url: 'https://cdn.example.com/coast.jpg', foreign_landing_url: 'https://example.com/coast', filetype: 'jpg', width: 1200, height: 800 },
          ],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
    };

    const search = await handleStockMedia(StockMediaInputSchema.parse({ action: 'search', type: 'image', query: 'coast', provider: 'openverse' }));
    expect(search.isError).toBeUndefined();
    const sData = search.structuredContent as { count: number; results: Array<{ candidateId: string; title: string; license: string; attributionRequired: boolean }> };
    expect(sData.count).toBe(1);
    expect(sData.results[0]!.title).toBe('Sunny Coast');
    expect(sData.results[0]!.license).toBe('CC-BY-4.0');
    expect(sData.results[0]!.attributionRequired).toBe(true);

    const dl = await handleStockMedia(StockMediaInputSchema.parse({ action: 'download', candidateId: sData.results[0]!.candidateId }));
    expect(dl.isError).toBeUndefined();
    const dData = dl.structuredContent as { filePath: string; relativePath: string; creditsPath: string; ledgerPath: string };
    expect(dData.relativePath.startsWith('.media/image/')).toBe(true);
    expect(existsSync(dData.filePath)).toBe(true);
    expect(existsSync(dData.ledgerPath)).toBe(true);
    const credits = readFileSync(dData.creditsPath, 'utf8');
    expect(credits).toContain('Sunny Coast');
    expect(credits).toContain('Bob');
    expect(credits).toContain('CC-BY-4.0');
    expect(credits).toContain('Verify commercial rights');

    const credCall = await handleStockMedia(StockMediaInputSchema.parse({ action: 'credits' }));
    expect((credCall.structuredContent as { count: number }).count).toBe(1);
  });

  it('parses Pexels video search when PEXELS_API_KEY is set and gives setupHint when missing', async () => {
    safeFetchDeps.request = async (url) => {
      if (url.hostname === 'api.pexels.com') {
        return new Response(JSON.stringify({
          videos: [{ id: 42, duration: 8, url: 'https://www.pexels.com/video/42', user: { name: 'Eve' }, video_files: [{ file_type: 'video/mp4', width: 1280, height: 720, link: 'https://cdn.pexels.com/42.mp4' }] }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ query: { pages: {} } }), { status: 200, headers: { 'content-type': 'application/json' } });
    };

    const noKey = await handleStockMedia(StockMediaInputSchema.parse({ action: 'search', type: 'video', query: 'beach' }));
    expect((noKey.structuredContent as { setupHint?: string }).setupHint).toContain('PEXELS_API_KEY');

    process.env.PEXELS_API_KEY = 'test-key';
    const withKey = await handleStockMedia(StockMediaInputSchema.parse({ action: 'search', type: 'video', query: 'beach' }));
    const data = withKey.structuredContent as { count: number; results: Array<{ provider: string; license: string }>; setupHint?: string };
    expect(data.setupHint).toBeUndefined();
    expect(data.count).toBe(1);
    expect(data.results[0]!.provider).toBe('pexels');
    expect(data.results[0]!.license).toBe('Pexels License');
  });

  it('refuses direct download with non-commercial or missing license before fetching', async () => {
    let fetched = false;
    safeFetchDeps.request = async () => { fetched = true; return new Response('nope', { status: 500 }); };
    const bad = await handleStockMedia(StockMediaInputSchema.parse({
      action: 'download',
      url: 'https://cdn.example.com/song.mp3',
      type: 'audio',
      license: 'CC-BY-NC-4.0',
    }));
    expect(bad.isError).toBe(true);
    expect(fetched).toBe(false);
  });

  it('supports optional audio field on DrawInputSchema', () => {
    expect(DrawInputSchema.parse({ width: 1280, height: 720, duration: 5, audio: 'track.mp3' }).audio).toBe('track.mp3');
    expect(DrawInputSchema.parse({ width: 1280, height: 720, duration: 5, audio: { file: '.media/audio/bed.mp3', volume: 0.6, start: 0.5, loop: true } }).audio).toEqual({ file: '.media/audio/bed.mp3', volume: 0.6, start: 0.5, loop: true });
    expect(() => DrawInputSchema.parse({ width: 1280, height: 720, duration: 5, audio: { file: 'a.mp3', volume: 2 } })).toThrow();
  });

  it('renders clean empty CREDITS.md markdown', () => {
    expect(renderCreditsMarkdown([])).toContain('No stock media assets recorded yet.');
  });

  it('escapes backslashes before pipes in CREDITS.md markdown', () => {
    const md = renderCreditsMarkdown([{
      id: 'abc123456789',
      provider: 'openverse',
      type: 'image',
      title: 'A\\B | C\\|D\nNext',
      author: 'Pat\\Smith',
      license: 'CC-BY-4.0',
      attributionRequired: true,
      sourceUrl: 'https://example.com/a|b\\c',
      relativePath: '.media/image/test.jpg',
      bytes: 10,
      sha256: 'abc123',
      fetchedAt: '2026-12-28T00:00:00.000Z',
    }]);
    expect(md).toContain('A\\\\B \\| C\\\\\\|D Next');
    expect(md).toContain('Pat\\\\Smith');
    expect(md).toContain('https://example.com/a\\|b\\\\c');
  });
});

describe('slugify and stripHtmlTags', () => {
  it('slugifies repeated dashes, punctuation, and >48-char boundary dashes', () => {
    expect(slugify('---')).toBe('asset');
    expect(slugify('foo---bar---')).toBe('foo-bar');
    expect(slugify('Hello, World! 2026')).toBe('hello-world-2026');
    expect(slugify('a'.repeat(47) + '---b')).toBe('a'.repeat(47));
    expect(slugify('a'.repeat(60))).toBe('a'.repeat(48));
  });

  it('strips standard, nested, and unclosed HTML tags without leaving brackets', () => {
    expect(stripHtmlTags('<a href="https://example.com">Jane Doe</a> (photo)')).toBe('Jane Doe (photo)');
    const nested = stripHtmlTags('<scr<script>ipt>alert(1)');
    expect(nested).not.toContain('<');
    expect(nested).not.toContain('>');
    const unclosed = stripHtmlTags('Alice <script src="x"');
    expect(unclosed).toBe('Alice');
    expect(unclosed).not.toContain('<');
    expect(unclosed).not.toContain('>');
  });
});
