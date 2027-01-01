import { describe, expect, it } from 'bun:test';
import { buildReviewPlan, fastestMoment, REVIEW_CHECK_NOTE } from '../../draw/review.js';

describe('compact multi-scale review plan', () => {
  it('builds opening, mid, late keyframes, 1 cut strip, and phone preview within bounds', () => {
    const plan = buildReviewPlan(10, 30, [3.2, 6.8]);
    expect(plan.keyFrames.map((k) => k.label)).toEqual(['opening', 'mid', 'late']);
    expect(plan.keyFrames[0]!.time).toBe(0.6);
    expect(plan.keyFrames[1]!.time).toBe(5);
    expect(plan.keyFrames[2]!.time).toBe(8.8);
    expect(plan.strips).toHaveLength(1);
    expect(plan.strips[0]!.cut).toBe(3.2);
    expect(plan.strips[0]!.times).toEqual([2.9, 3.05, 3.2, 3.35, 3.5]);
    expect(plan.phoneTime).toBe(5);
    expect(REVIEW_CHECK_NOTE.length).toBeGreaterThan(20);
  });

  it('defaults cut strip to midpoint when no cuts detected and clamps short films safely', () => {
    const plan = buildReviewPlan(0.6, 30, []);
    expect(plan.strips).toHaveLength(1);
    expect(plan.strips[0]!.cut).toBe(0.3);
    for (const kf of plan.keyFrames) {
      expect(kf.time).toBeGreaterThanOrEqual(0);
      expect(kf.time).toBeLessThanOrEqual(0.57);
    }
    for (const t of plan.strips[0]!.times) {
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(0.57);
    }
  });

  it('includes a blurred frame at fastestMoment away from cuts when blurAt is provided', () => {
    const diffs = [
      { t: 3.1, d: 90 },
      { t: 5.0, d: 45 },
      { t: 7.0, d: 12 },
    ];
    const fastest = fastestMoment(diffs, [3.2]);
    expect(fastest).toBe(5.0);
    const plan = buildReviewPlan(10, 30, [3.2], fastest);
    expect(plan.keyFrames).toHaveLength(4);
    expect(plan.keyFrames[3]).toEqual({ label: 'fastest_with_blur', time: 5, blur: true });
  });
});
