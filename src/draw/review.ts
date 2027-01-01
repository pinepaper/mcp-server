/**
 * Compact multi-scale review plan for drawn video replies.
 */

export const REVIEW_CHECK_NOTE =
  'Verify every requested beat appears, text reads cleanly at phone size, and openings/transitions have no abrupt pops or vanishes; fix concrete defects in one {from, change, output} pass, else stop.';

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

export function buildReviewPlan(duration: number, fps: number, cuts: readonly number[], blurAt: number | null = null): ReviewPlan {
  const safeDur = Math.max(0.5, Number.isFinite(duration) ? duration : 4);
  const safeFps = Math.max(1, Number.isFinite(fps) ? fps : 30);
  const maxT = Math.max(0, safeDur - 1 / safeFps);
  const clampT = (t: number) => r2(Math.max(0, Math.min(maxT, t)));

  const keyFrames: ReviewPlan['keyFrames'] = [
    { label: 'opening', time: clampT(Math.max(0.1, safeDur * 0.06)) },
    { label: 'mid', time: clampT(safeDur * 0.50) },
    { label: 'late', time: clampT(safeDur * 0.88) },
    ...(blurAt === null ? [] : [{ label: 'fastest_with_blur', time: clampT(blurAt), blur: true as const }]),
  ];

  const cut = clampT(cuts.length > 0 ? cuts[0]! : safeDur * 0.50);
  const strips: ReviewStrip[] = [{
    cut,
    times: [-0.30, -0.15, 0, 0.15, 0.30].map((dt) => clampT(cut + dt)),
  }];

  const phoneTime = clampT(safeDur * 0.50);
  return { keyFrames, strips, phoneTime };
}
