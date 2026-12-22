/** What the export reply says when nothing is left to do, and when it must stay quiet. */
import { describe, expect, it } from 'bun:test';
import { finishedNote } from '../../tools/handlers.js';

const good = { success: true, contactSheetShown: true, video: { frames: { fed: 120, distinct: 71, outputMoves: true } } };

describe('finishedNote', () => {
  it('calls a checked file final, with the frame count that was checked', () => {
    expect(finishedNote(good)).toContain('All 120 frames');
    expect(finishedNote(good)).toContain('final file');
  });

  it('says nothing when a check has something to say or did not run', () => {
    expect(finishedNote(undefined)).toBeNull();
    expect(finishedNote({ ...good, contactSheetShown: undefined })).toBeNull();
    expect(finishedNote({ ...good, warning: 'the picture never changes' })).toBeNull();
    expect(finishedNote({ ...good, video: { frames: { fed: 120, distinct: 1, outputMoves: false } } })).toBeNull();
    expect(finishedNote({ ...good, video: { frames: { fed: 120 } } })).toBeNull();
    expect(finishedNote({ ...good, video: undefined })).toBeNull();
  });
});
