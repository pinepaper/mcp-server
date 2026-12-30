/**
 * Review plan and rubric for multi-scale visual inspection of drawn films.
 */

// The first two are about the idea. A film can be clean in every frame and still lose to one that is better directed.
export const REVIEW_QUESTIONS: readonly string[] = [
  'Does the first second already hook: is something happening, or a question asked, rather than an empty or static setup?',
  'Does the subject itself act out what was asked, large enough to see, with a closer or wider view where that helps?',
  'Is the main subject large, clear, and fully inside the frame (at both full size and phone size)?',
  'Is there one clear focal point per beat without competing text, shapes, or clutter?',
  'Is every word high-contrast, spelled accurately, unobstructed, and held long enough to read?',
  'Do 3D, glossy, glass, or shaded forms show convincing light direction, reflections, shadows, and smooth edges?',
  'Across the transition strip, do cuts, fades, and layered elements overlap cleanly with no abrupt popping or bad z-order?',
  'Does the final third stay alive with purposeful motion and resolve into a clean ending hold?',
];

export interface ReviewStrip {
  cut: number;
  times: number[];
}

export interface ReviewPlan {
  /** `blur`: painted with the film's motion blur, which the others leave out. */
  keyFrames: Array<{ label: string; time: number; blur?: true }>;
  strips: ReviewStrip[];
  phoneTime: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The moment most changes from one look to the next, away from a cut: where motion blur shows most. */
export function fastestMoment(diffs: ReadonlyArray<{ t: number; d: number }>, cuts: readonly number[]): number | null {
  let best: { t: number; d: number } | null = null;
  for (const x of diffs) if (x.d > (best?.d ?? 0) && !cuts.some((c) => Math.abs(c - x.t) < 0.25)) best = x;
  return best ? best.t : null;
}

/** What to say after the frames: a warning is fixed or explained, on the last look as well as the first. */
export function reviewNext(o: { verify: boolean; warnings: number }): string {
  const open = o.warnings > 0 ? `${o.warnings} automatic check${o.warnings === 1 ? ' names' : 's name'} something (wordsToCheck, visualChecks, pacingNotes). Look at each in the frames: ` : '';
  if (o.verify) {
    return open
      ? `${open}if it is right, fix it in one more {from, change, output} pass before you stop. Leave one only when it names what you meant, and say so in your answer.`
      : 'Confirm all prior defects are resolved across the updated frames, then stop with one sentence.';
  }
  return `Answer the ${REVIEW_QUESTIONS.length} questions from the opening, key, strip and phone frames.${open ? ` ${open}a right one is fixed; leave one only when it names what you meant, and say so.` : ''} Fix any issues in one {from, change, output} pass and verify the updated frames.`;
}

export function buildReviewPlan(duration: number, fps: number, cuts: readonly number[], blurAt: number | null = null): ReviewPlan {
  const safeDur = Math.max(0.5, Number.isFinite(duration) ? duration : 4);
  const safeFps = Math.max(1, Number.isFinite(fps) ? fps : 30);
  const maxT = Math.max(0, safeDur - 1 / safeFps);
  const clampT = (t: number) => r2(Math.max(0, Math.min(maxT, t)));

  const keyFrames: ReviewPlan['keyFrames'] = [
    { label: 'opening', time: clampT(Math.min(1, safeDur * 0.08)) },
    { label: 'early', time: clampT(safeDur * 0.18) },
    { label: 'mid', time: clampT(safeDur * 0.50) },
    { label: 'late', time: clampT(safeDur * 0.86) },
    ...(blurAt === null ? [] : [{ label: 'fastest_with_blur', time: clampT(blurAt), blur: true as const }]),
  ];

  const cutTargets = cuts.length > 0 ? cuts.slice(0, 2) : [safeDur * 0.50];
  const strips: ReviewStrip[] = cutTargets.map((cut) => ({
    cut: clampT(cut),
    times: [-0.35, -0.15, 0, 0.15, 0.35].map((dt) => clampT(cut + dt)),
  }));

  const phoneTime = clampT(safeDur * 0.50);
  return { keyFrames, strips, phoneTime };
}
