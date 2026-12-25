/**
 * Whether a sound is the one that was asked for, as page code: (spec, kind?) => { error?, warning? }.
 *
 * The studio plays something for every spec: an instrument it does not have is a plain tone, a note it cannot read is
 * silence, a pitch under a name it does not know is an A4, and none of it is said. The names are asked of the studio
 * itself, so a sound defined at runtime and every other name it answers to pass. `kind` holds a name to one catalogue.
 */
import { jsLiteral } from '../utils/js-literal.js';

const KNOWN = [
  'note', 'root', 'hz', 'base_hz', 'frequencies', 'chord', 'inversion', 'octaves', 'just', 'rootIsHz', 'waveform', 'timbre', 'instrument', 'partials',
  'envelope', 'env', 'gain', 'pan', 'duration', 'pitch', 'noise', 'noiseFreq', 'harmonicDecay', 'feel', 'feels', 'seed', 'room', 'reverb', 'percussion', 'sfx',
];

export const SOUND_CHECK_JS: string = `(function(spec, kind) {
  const g = app.audioGraph, S = JSON.stringify, wrong = [], unread = [];
  if (!spec || !g || typeof g.buildSignal !== 'function') return {};
  const build = function(s) { try { return g.buildSignal(s); } catch (e) { return null; } };
  const names = function(list) { try { return (app[list]() || []).map(function(x) { return x.name; }); } catch (e) { return []; } };
  const lists = kind === 'percussion' ? ['listPercussion'] : kind === 'sfx' ? ['listSfx'] : ['listInstruments', 'listPercussion', 'listSfx'];
  const known = lists.reduce(function(all, l) { return all.concat(names(l)); }, []);
  const name = spec.instrument;
  const hit = name === undefined ? null : (g.percussionSpec && g.percussionSpec(name)) || (g.sfxSpec && g.sfxSpec(name)) || null;
  if (name !== undefined && known.length && !Array.isArray(spec.partials)) {
    const at = String(name).trim().toLowerCase();
    let ok = known.indexOf(at) >= 0;
    if (!ok && kind) ok = !!(kind === 'percussion' ? g.percussionSpec && g.percussionSpec(name) : g.sfxSpec && g.sfxSpec(name));
    if (!ok && !kind) {
      // A name the studio does not have changes nothing: the sound is then the plain tone of a spec without one.
      const plain = build({ note: 'A4' }), named = build({ note: 'A4', instrument: name });
      ok = !!hit || /^(sine|pure|tone)$/.test(at) || !plain || !named || S(plain.ir) !== S(named.ir);
    }
    if (!ok) {
      const near = known.filter(function(k) { return k.indexOf(at.slice(0, 3)) >= 0 || at.indexOf(k) >= 0; }).slice(0, 6);
      wrong.push('there is no ' + (kind === 'percussion' ? 'drum' : kind === 'sfx' ? 'effect' : 'instrument') + ' ' + S(name) + (near.length ? ' (near it: ' + near.join(', ') + ')' : '')
        + '; ' + (kind === 'percussion' ? 'list_percussion' : kind === 'sfx' ? 'list_sfx' : 'list_instruments, list_percussion and list_sfx') + ' name what there is, and define_' + (kind || 'instrument') + ' makes a new one.');
    }
  }
  ['note', 'root'].forEach(function(k) {
    if (spec[k] === undefined || spec[k] === null || spec.rootIsHz) return;
    const b = build({ note: spec[k] });
    if (b && !b.freqs.length) wrong.push(S(spec[k]) + ' is not a note: write a letter A to G, # or b, and the octave (C4, F#3, Bb5).');
  });
  const chords = g.resolveChordKind && g.listChords;
  if (spec.chord !== undefined && chords && g.resolveChordKind(spec.chord) === null) wrong.push('there is no chord ' + S(spec.chord) + '. Chords: ' + g.listChords().map(function(c) { return c.name; }).join(', ') + '.');
  const wave = spec.waveform !== undefined ? spec.waveform : spec.timbre;
  if (wave !== undefined && ['sine', 'square', 'sawtooth', 'triangle'].indexOf(wave) < 0) wrong.push('there is no waveform ' + S(wave) + '. Waveforms: sine, square, sawtooth, triangle; a named sound goes in instrument.');
  const pitched = ['note', 'root', 'hz', 'base_hz', 'frequencies', 'chord'].some(function(k) { return spec[k] !== undefined; });
  Object.keys(spec).forEach(function(k) { if (${jsLiteral(KNOWN)}.indexOf(k) < 0) unread.push(k); });
  if (typeof spec.pitch === 'string' || typeof spec.pitch === 'number') unread.push('pitch (a glide { from, tau })');
  const env = spec.envelope || spec.env;
  if (env && typeof env === 'object') Object.keys(env).forEach(function(k) { if (['attack', 'decay', 'sustain', 'release'].indexOf(k) < 0) unread.push('envelope.' + k); });
  const fixed = hit && !(typeof name === 'string' && names('listInstruments').indexOf(name.trim().toLowerCase()) >= 0);
  if (unread.length && !pitched && !fixed) wrong.push('it has no pitch the studio reads (not read: ' + unread.join(', ') + '), so it would be an A4. The pitch goes in note ("C4"), hz (440), or chord and root.');
  if (!wrong.length && !(spec.noise > 0) && !(hit && hit.noise > 0)) {
    const b = build(spec), f = (b && b.freqs) || [];
    if (b && (!f.length || f.every(function(x) { return x < 16 || x > 20000; }))) wrong.push('nobody can hear it: ' + (f.length ? 'it is at ' + Math.round(f[0]) + ' Hz.' : 'it has no pitch.'));
  }
  if (wrong.length) return { error: wrong.join(' ') };
  const said = [];
  if (unread.length) said.push('not read: ' + unread.join(', ') + '.');
  if (fixed && hit.hz && spec.note !== undefined && spec.hz === undefined) said.push(S(name) + ' keeps its own pitch, so the note was not used; hz changes it.');
  return said.length ? { warning: said.join(' ') } : {};
})`;

/** How long a sound is by itself (s), as page code: (spec) => number. */
export const SOUND_LENGTH_JS: string = `(function(spec) {
  try { return app.audioGraph.buildSignal(spec).duration || 1; } catch (e) { return spec.duration || 1; }
})`;
