/**
 * Re-matting an image: the studio replaces the matte, or (uncut pixels not kept) stacks it, and remove_track_matte
 * takes it off. Run against a stand-in studio that answers the way it does.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';
import { MediaInputSchema } from '../../types/schemas.js';

const run = (input: Record<string, unknown>, app: Record<string, unknown>) =>
  new Function('app', 'window', codeGenerator.generateMedia(MediaInputSchema.parse(input) as never).replace('(async function()', 'return (async function()'))(app, {});

describe('track matte replace and remove', () => {
  it('says when a matte replaced the one before, and warns when it stacked', async () => {
    const replaced = await run({ action: 'apply_track_matte', id: 'img', matteItemId: 'strip' }, { applyTrackMatte: async () => ({ ok: true, replaced: 1 }) });
    expect(replaced).toMatchObject({ success: true, replaced: 1 });
    expect(replaced.warning).toBeUndefined();
    const stacked = await run({ action: 'apply_track_matte', id: 'img', matteItemId: 'strip' }, { applyTrackMatte: async () => ({ ok: true, stacked: true }) });
    expect(stacked.stacked).toBe(true);
    expect(stacked.warning).toContain('intersection');
    const older = await run({ action: 'apply_track_matte', id: 'img', matteItemId: 'strip' }, { applyTrackMatte: async () => undefined });
    expect(older).toEqual({ success: true, action: 'apply_track_matte', id: 'img', matte: 'strip', live: false });
  });

  it('reports what the studio did: a text matte is cut live through its glyphs', async () => {
    const glyph = await run({ action: 'apply_track_matte', id: 'img', matteItemId: 'title' }, { applyTrackMatte: async () => ({ ok: true, matte: 'title', live: true, route: 'glyph', group: 'item_4' }) });
    expect(glyph).toMatchObject({ success: true, live: true, route: 'glyph' });
    const asked = await run({ action: 'apply_track_matte', id: 'img', matteItemId: 'strip', live: true }, { applyTrackMatte: async () => ({ ok: true }) });
    expect(asked.live).toBe(true);
    expect(asked.route).toBeUndefined();
  });

  it('removes a matte, passes the refusal on, and needs a studio that can', async () => {
    const seen: unknown[] = [];
    expect(await run({ action: 'remove_track_matte', id: 'img' }, { removeTrackMatte: async (id: unknown) => { seen.push(id); return { ok: true, removed: 1 }; } }))
      .toEqual({ success: true, action: 'remove_track_matte', id: 'img', removed: 1 });
    expect(seen).toEqual(['img']);
    expect(await run({ action: 'remove_track_matte', id: 'img' }, { removeTrackMatte: async () => ({ ok: false, error: 'img has no track matte' }) }))
      .toEqual({ success: false, error: 'img has no track matte' });
    expect((await run({ action: 'remove_track_matte', id: 'img' }, {})).error).toContain('older');
    expect(MediaInputSchema.safeParse({ action: 'remove_track_matte' }).success).toBe(false);
  });
});
