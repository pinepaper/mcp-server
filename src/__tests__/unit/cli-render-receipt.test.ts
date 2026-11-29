/**
 * `render --json` carries the receipt: the studio build that drew the file, whether it repeats byte for byte, and the
 * warnings. Before 1.7.2 it printed the hash and dropped these, so a scripted caller had no build id and never saw
 * a warning such as bitrate_below_floor.
 */
import { describe, it, expect } from 'bun:test';
import { renderReceipt } from '../../cli/commands/render.js';

describe('renderReceipt', () => {
  it('lifts the build, bitExact and every fidelity warning out of an export reply', () => {
    const r = renderReceipt({
      studioBuild: '0.6.0-beta+3e2e046d', liveBuild: '0.6.0-beta+3e2e046d',
      video: { bitExact: true },
      fidelity: { warnings: [{ code: 'bitrate_below_floor', message: 'achieved 0.49 Mbps' }, 'a plain one', { nope: 1 }] },
      warning: 'the 152×152 frame is letterboxed',
    });
    expect(r).toEqual({
      studioBuild: '0.6.0-beta+3e2e046d', liveBuild: '0.6.0-beta+3e2e046d', bitExact: true,
      warnings: [{ code: 'bitrate_below_floor', message: 'achieved 0.49 Mbps' }, { message: 'a plain one' }, { message: 'the 152×152 frame is letterboxed' }],
    });
  });
  it('says only what the reply said: no bitExact for a gif, an empty list when nothing was raised', () => {
    expect(renderReceipt({ studioBuild: 'b', video: { loop: {} } })).toEqual({ studioBuild: 'b', warnings: [] });
    expect(renderReceipt(null)).toEqual({ warnings: [] });
  });
});
