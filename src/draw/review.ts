/**
 * Review plan and rubric for multi-scale visual inspection of drawn films.
 */

export const REVIEW_QUESTIONS: readonly string[] = [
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
  keyFrames: Array<{ label: string; time: number }>;
  strips: ReviewStrip[];
  phoneTime: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function buildReviewPlan(duration: number, fps: number, cuts: readonly number[]): ReviewPlan {
  const safeDur = Math.max(0.5, Number.isFinite(duration) ? duration : 4);
  const safeFps = Math.max(1, Number.isFinite(fps) ? fps : 30);
  const maxT = Math.max(0, safeDur - 1 / safeFps);
  const clampT = (t: number) => r2(Math.max(0, Math.min(maxT, t)));

  const keyFrames = [
    { label: 'early', time: clampT(safeDur * 0.18) },
    { label: 'mid', time: clampT(safeDur * 0.50) },
    { label: 'late', time: clampT(safeDur * 0.86) },
  ];

  const cutTargets = cuts.length > 0 ? cuts.slice(0, 2) : [safeDur * 0.50];
  const strips: ReviewStrip[] = cutTargets.map((cut) => ({
    cut: clampT(cut),
    times: [-0.35, -0.15, 0, 0.15, 0.35].map((dt) => clampT(cut + dt)),
  }));

  const phoneTime = clampT(safeDur * 0.50);
  return { keyFrames, strips, phoneTime };
}
