/** Which urls a video op is sent to import_image for. */
import { describe, expect, it } from 'bun:test';
import { isImageUrl } from '../../tools/batch-op-names.js';

describe('isImageUrl', () => {
  it('reads the ending before a query or a fragment', () => {
    for (const u of ['a.gif', 'https://x.test/a.PNG?w=2#f', ' b.jpeg#x ', 'data:image/png;base64,AA']) expect(isImageUrl(u), u).toBe(true);
    for (const u of ['a.mp4', 'a.mp4?poster=b.png', 'gif', 'data:video/mp4;base64,AA']) expect(isImageUrl(u), u).toBe(false);
  });
  it('stays quick on a long repeated ending', () => {
    const t = performance.now();
    isImageUrl(`${'.gif#'.repeat(200_000)}\n`);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
