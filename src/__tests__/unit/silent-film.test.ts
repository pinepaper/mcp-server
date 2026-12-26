/** A film without sound says that it is silent: a card went out without music and its export had nothing to say about it. */
import { describe, expect, it } from 'bun:test';
import { soundLine, soundReport } from '../../tools/export-file-receipt.js';

const encode = { container: 'mp4', codec: 'avc1.640028', width: 1080, height: 1080, fps: 30, durationS: 8, frames: 240 };

describe('the sound of a film', () => {
  it('is none where the studio wrote a silent track, though the file has an audio stream', () => {
    const r = soundReport('mp4', { video: { encode, audioCodec: 'aac' }, audio: { silent: true, sampleRate: 48000 } });
    expect(r).toEqual({ present: false });
    expect(soundLine(r)).toContain('SOUND: none.');
    expect(soundLine(r)).toContain('pinepaper_sound');
  });
  it('is none for a film with no track at all', () => {
    expect(soundReport('webm', { video: { encode: { ...encode, container: 'webm' }, audioCodec: 'none' } })).toEqual({ present: false });
    expect(soundReport('mp4', { probe: { ...encode, audio: null } })).toEqual({ present: false });
  });
  it('is there with its codec, and then the reply has no line for it', () => {
    const r = soundReport('mp4', { video: { encode, audioCodec: 'aac' }, audio: { sampleRate: 48000 } });
    expect(r).toEqual({ present: true, codec: 'aac' });
    expect(soundLine(r)).toBe('');
  });
  it('is not guessed where the studio did not say, and is not asked of a picture or a GIF', () => {
    expect(soundReport('mp4', { success: true })).toEqual({ present: null });
    expect(soundLine({ present: null })).toContain('not known');
    for (const format of ['gif', 'png', 'svg', 'apng']) expect(soundReport(format, {})).toBeNull();
    expect(soundLine(null)).toBe('');
  });
});
