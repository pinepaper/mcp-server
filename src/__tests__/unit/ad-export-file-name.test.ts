/**
 * THE AD EXPORT'S FILE NAME STAYS INSIDE THE EXPORT FOLDER (merged #77: `saveAdExport` builds
 * `pinepaper_${fileLabel(platform)}_${Date.now()}`; the function is not exported, so it is reached through the real tool).
 *
 * Through `pinepaper_agent_export` with an ad format and a stubbed studio:
 *   - a platform label that tries to leave the folder never reaches the sink: the schema's enum refuses it first (a validation
 *     error, the studio is not asked, nothing is written). `fileLabel` in `saveAdExport` is therefore defence in depth;
 *   - a real platform's files (zip, backup image, playable html) are written directly inside the export folder, named from it.
 */
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'pp-adname-'));
const saved = process.env.PINEPAPER_EXPORT_DIR;
beforeAll(() => { process.env.PINEPAPER_EXPORT_DIR = dir; });
afterAll(() => { if (saved === undefined) delete process.env.PINEPAPER_EXPORT_DIR; else process.env.PINEPAPER_EXPORT_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

const PAGE = '<!doctype html><html lang="en"><head><title>w</title></head><body><div id="w"></div><script>/*widget*/</script></body></html>';
function studio(format: 'html5-ad' | 'playable') {
  let asked = 0;
  return {
    get asked() { return asked; },
    connected: true,
    connect: async () => undefined,
    executeCode: async () => { asked++; return { success: true, result: { success: true, format, platform: 'auto', adPage: PAGE, adSize: { width: 300, height: 250 }, cta: null, backupImage: 'data:image/png;base64,iVBORw0KGgo=', fidelity: { warnings: [] } } }; },
  };
}
/** Everything a playable needs, so a refusal below can only be about the platform. */
const AD = { ctaItemId: 'cta', clickUrl: 'https://example.com' };
const files = () => readdirSync(dir);
async function run(args: Record<string, unknown>, controller: unknown) {
  const { handleToolCall } = await import('../../tools/handlers.js');
  const out = await handleToolCall('pinepaper_agent_export', args, { executeInBrowser: true, browserController: controller, executionMode: 'puppeteer' } as never);
  return (out as { content: Array<{ text: string }>; isError?: boolean });
}
const HOSTILE = ['../../../etc/cron.d/x', '..', 'a/b', '..\\..\\evil', 'instagram/../../x', '/abs/path', 'x\0y'];

describe('a platform label that tries to leave the export folder', () => {
  for (const format of ['html5-ad', 'playable'] as const) {
    it(`${format}: is refused by the schema before the sink, the studio is not asked and nothing is written`, async () => {
      for (const platform of HOSTILE) {
        const before = files();
        const c = studio(format);
        const out = await run({ format, platform, ad: AD }, c);
        expect(out.isError).toBe(true);
        expect(out.content[0].text).toContain('"path": "platform"');
        expect(c.asked).toBe(0);
        expect(files()).toEqual(before);
      }
    });
  }
});

describe('a real platform: every file is directly inside the export folder, named from the label', () => {
  for (const [format, ext] of [['html5-ad', 'zip'], ['playable', 'html']] as const) {
    it(`${format}`, async () => {
      const before = new Set(files());
      const out = await run({ format, platform: 'instagram', ad: AD }, studio(format));
      expect(out.isError).toBeFalsy();
      const added = files().filter((f) => !before.has(f));
      expect(added.length).toBeGreaterThan(0);
      for (const f of added) {
        expect(f).toMatch(/^pinepaper_instagram_\d+/);
        expect(f).not.toMatch(/[\\/]/);
        expect(resolve(dirname(join(dir, f)))).toBe(resolve(dir));
      }
      expect(added.some((f) => f.endsWith(`.${ext}`))).toBe(true);
      // The paths the reply names are the files written: no path in it points outside the folder.
      for (const p of out.content[0].text.match(/\/\S+?\.(?:zip|png|html)/g) ?? []) expect(resolve(dirname(p))).toBe(resolve(dir));
    });
  }
  it('the default platform ("auto") names the files pinepaper_auto_…', async () => {
    const before = new Set(files());
    await run({ format: 'html5-ad', ad: AD }, studio('html5-ad'));
    const added = files().filter((f) => !before.has(f));
    expect(added.length).toBeGreaterThan(0);
    for (const f of added) expect(f).toMatch(/^pinepaper_auto_\d+/);
    expect(existsSync(join(dir, added[0]!))).toBe(true);
  });
});
