/**
 * A beat grid from detected onsets and a tempo, and cut points on it — the
 * server half of beat-snapped cuts (plan B2). The studio's analysis gives
 * onsets and a bpm, not a grid; the grid's phase is fitted to the onsets.
 */

/** `other`: where the beat could be as well, half a beat on, when what falls between the beats is played as often. */
export interface BeatGrid { bpm: number; period: number; phase: number; beats: number[]; other?: number }

/**
 * The beat period is 60 / bpm; the phase is the circular mean of every
 * onset's offset within a period (circular, so offsets either side of the
 * beat — 0.49 and 0.01 of a 0.5 s beat — average to the beat, not to its
 * middle). Hats between the beats pull that mean to nowhere, so when the
 * offsets do not agree the fullest place in the period is taken; of two equally
 * full ones, the one the music starts on.
 */
export function beatGrid(onsets: number[], bpm: number, duration: number): BeatGrid {
  const period = 60 / bpm;
  const offs = onsets.filter((t) => Number.isFinite(t) && t >= 0).map((t) => ((t % period) + period) % period);
  let phase = 0, other: number | undefined;
  if (offs.length) {
    // Circular mean of the offsets, as angles on the beat circle.
    const ang = offs.map((o) => (o / period) * 2 * Math.PI);
    const y = ang.reduce((s, a) => s + Math.sin(a), 0), x = ang.reduce((s, a) => s + Math.cos(a), 0);
    phase = ((((Math.atan2(y, x) / (2 * Math.PI)) * period) % period) + period) % period;
    if (Math.hypot(x, y) / offs.length < 0.6) ({ phase, other } = fullestPhase(offs, period, Math.min(...onsets.filter((t) => t >= 0))));
  }
  // Onsets a hair before the beat put the phase at the very end of a period. That is a beat at the start of the music,
  // not one missing there: left out, every bar was counted from its second beat.
  if (period - phase < Math.min(0.06, period * 0.15)) phase -= period;
  const beats: number[] = [];
  if (phase < 0) beats.push(0);
  for (let t = phase < 0 ? phase + period : phase; t <= duration + 1e-9; t += period) beats.push(Math.round(t * 1000) / 1000);
  return { bpm, period, phase: Math.round(phase * 1000) / 1000, beats, ...(other !== undefined ? { other: Math.round(other * 1000) / 1000 } : {}) };
}

/**
 * The offset within a period that most onsets share, for onsets that fall in more than one place, and the one half a period on if it is as
 * full. `first` is the time of the first onset.
 */
function fullestPhase(offs: number[], period: number, first: number): { phase: number; other?: number } {
  const N = 48, bins = new Array<number>(N).fill(0);
  for (const o of offs) bins[Math.floor((o / period) * N) % N]!++;
  const full = bins.map((_, i) => [-2, -1, 0, 1, 2].reduce((n, d) => n + bins[(i + d + N) % N]!, 0));
  const most = Math.max(...full);
  const apart = (a: number, b: number) => { const d = Math.abs(a - b) % period; return Math.min(d, period - d); };
  /** The full place nearest to `to`: the mean of the onsets around it, measured from there so that it cannot wrap. */
  const place = (to: number): number => {
    let at = 0, near = Infinity;
    full.forEach((n, i) => { const c = ((i + 0.5) / N) * period, d = apart(c, to); if (n >= most * 0.8 && d < near) { near = d; at = c; } });
    const by = offs.filter((o) => apart(o, at) <= period * 0.06).map((o) => { const d = o - at; return d > period / 2 ? d - period : d < -period / 2 ? d + period : d; });
    const mean = at + (by.length ? by.reduce((s, d) => s + d, 0) / by.length : 0);
    return ((mean % period) + period) % period;
  };
  // A loop starts on its beat. The hit in the first moment of a file is the one a detector does not hear: when the first onset is as far
  // from 0 s as the place at the start is from its own, that was it. Later it would have been heard, and the first onset is the beat.
  const start = place(0), own = place(first % period), unheard = first - ((((own - start) % period) + period) % period);
  const phase = unheard > -0.015 && unheard < 0.03 ? start : own;
  const across = place((phase + period / 2) % period);
  return { phase, ...(apart(across, phase) > period * 0.4 ? { other: across } : {}) };
}

/**
 * Cut points: every beat, every bar (beatsPerBar beats), or every N beats,
 * inside an optional range. Bars are counted on the WHOLE grid and then
 * filtered: counting from the range's start moved the downbeats (range [1, 6]
 * cut at 1, 3, 5 instead of 2, 4, 6).
 */
export function cutPoints(beats: number[], every: 'beat' | 'bar' | number, beatsPerBar = 4, range?: [number, number]): number[] {
  const step = every === 'beat' ? 1 : every === 'bar' ? beatsPerBar : Math.max(1, Math.round(every));
  return beats.filter((t, i) => i % step === 0 && (!range || (t >= range[0] - 1e-9 && t <= range[1] + 1e-9)));
}

export interface TempoCandidate { bpm: number; confidence: number; phase: number; weighted?: number; /** How far its onsets are from its beats, on average (s). */ off?: number }

/**
 * A tempo prior (Ellis-style): log-Gaussian around 120 bpm, one octave wide.
 * The fit score cannot choose between a tempo and its double — a real 120
 * track scored 0.24 at 240 and 0.18 at 120 — and people tap near 120, so the
 * ranking weights the score by this; 240 then ranks 0.15, 120 0.18.
 */
export function tempoPrior(bpm: number, centre = 120, octaves = 1): number {
  const x = Math.log2(bpm / centre) / octaves;
  return Math.exp(-0.5 * x * x);
}

/** Candidates ranked by fit x prior; the reported confidence stays the fit. */
export function rankCandidates(cs: TempoCandidate[]): TempoCandidate[] {
  return cs.map(({ off: _off, ...c }) => ({ ...c, phase: Math.max(0, c.phase), weighted: Math.round(c.confidence * tempoPrior(c.bpm) * 100) / 100 }))
    .sort((a, b) => (b.weighted! - a.weighted!) || Math.abs(a.bpm - 120) - Math.abs(b.bpm - 120));
}

/**
 * How well a tempo explains the onsets, 0-1: precision x recall — the share of
 * onsets that land on a grid beat, times the share of grid beats that have an
 * onset. Either alone picks the wrong tempo: every onset of a 120 track sits
 * on a 240 grid (precision 1) but half of 240's beats are empty (recall 0.5);
 * every beat of a 60 grid has an onset (recall 1) but half the onsets miss it.
 * Phase coherence was tried and failed on off-beat hi-hats, which sit on the
 * double-time grid and pull the true tempo's coherence down.
 */
export function scoreTempo(onsets: number[], bpm: number, duration: number): TempoCandidate {
  const g = beatGrid(onsets, bpm, duration);
  const ok = onsets.filter((t) => Number.isFinite(t) && t >= 0);
  if (!ok.length || !g.beats.length) return { bpm, confidence: 0, phase: g.phase };
  const tol = Math.min(0.05, g.period * 0.12);
  const dist = ok.map((t) => { const d = ((((t - g.phase) % g.period) + g.period) % g.period); return Math.min(d, g.period - d); }).filter((d) => d <= tol);
  const onGrid = dist.length / ok.length;
  // Recall over the span the onsets cover: a grid beat after the music's last
  // onset (or before its first) is not a miss, and counting it favoured a
  // slightly wrong tempo whose grid happened to end sooner.
  const lo = Math.min(...ok) - tol, hi = Math.max(...ok) + tol;
  const span = g.beats.filter((b) => b >= lo && b <= hi);
  const covered = span.length ? span.filter((b) => ok.some((t) => Math.abs(t - b) <= tol)).length / span.length : 0;
  return { bpm: Math.round(bpm * 10) / 10, confidence: Math.round(onGrid * covered * 100) / 100, phase: g.phase, off: dist.length ? dist.reduce((s, d) => s + d, 0) / dist.length : tol };
}

/**
 * The detected tempo and its usual confusions (double, half, 3:4, 4:3, 2:3,
 * 3:2), each scored against the onsets, best first. With a hint range, only
 * tempos inside it are kept (the detected one is folded into it by
 * doubling / halving when it lies outside).
 */
export function tempoCandidates(onsets: number[], detected: number, duration: number, hint?: [number, number]): TempoCandidate[] {
  const ratios = [1, 2, 0.5, 0.75, 4 / 3, 2 / 3, 1.5];
  let pool = ratios.map((r) => detected * r).filter((b) => b >= 40 && b <= 300);
  if (hint) {
    let f = detected;
    while (f > hint[1] && f / 2 >= 20) f /= 2;
    while (f < hint[0] && f * 2 <= 400) f *= 2;
    pool = [...pool, f].filter((b) => b >= hint[0] - 1e-9 && b <= hint[1] + 1e-9);
  }
  // A ratio of a mis-detected tempo is only near the true one (162.2 x 3/4
  // is 121.7, not 120 — a quarter-second drift over 20 s), so each is refined
  // by a fine search within +-5%.
  const refine = (b: number): TempoCandidate => {
    let best = scoreTempo(onsets, b, duration);
    for (let x = b * 0.95; x <= b * 1.05; x += 0.1) {
      if (hint && (x < hint[0] || x > hint[1])) continue;
      const c = scoreTempo(onsets, x, duration);
      // Many tempos fit equally well within the tolerance; the one whose beats are nearest the onsets drifts least.
      if (c.confidence > best.confidence || (c.confidence === best.confidence && (c.off ?? 1) < (best.off ?? 1))) best = c;
    }
    return best;
  };
  const seen = new Set<number>();
  const ranked = rankCandidates(pool.map(refine).filter((c) => (seen.has(c.bpm) ? false : (seen.add(c.bpm), true))));
  // TWICE THE TEMPO FITS EVERY LOOP WITH OFF-BEAT HATS, better than its own: the hats fill the faster grid and miss the
  // slower one. When the studio heard half of the best one, and each of those slower beats is played, that is the beat.
  const best = ranked[0], heard = ranked.findIndex((c) => best && Math.abs(best.bpm / c.bpm - 2) < 0.04 && Math.abs(c.bpm / detected - 1) < 0.06);
  if (!hint && heard > 0 && best!.bpm > 140 && beatsPlayed(onsets, ranked[heard]!, duration) >= 0.85) ranked.unshift(...ranked.splice(heard, 1));
  return ranked;
}

/** The share of a tempo's beats that have an onset. */
function beatsPlayed(onsets: number[], c: TempoCandidate, duration: number): number {
  const beats = beatGrid(onsets, c.bpm, duration).beats, last = Math.max(...onsets) + 0.05;
  const span = beats.filter((b) => b <= last);
  return span.length ? span.filter((b) => onsets.some((t) => Math.abs(t - b) <= 0.05)).length / span.length : 0;
}
