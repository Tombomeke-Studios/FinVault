import { describe, expect, it } from 'vitest';
import { goalPct, reachesGoal } from './goals';

describe('goalPct', () => {
  it('rounds to whole percent and caps at 100', () => {
    expect(goalPct(250, 1000)).toBe(25);
    expect(goalPct(1500, 1000)).toBe(100);
  });

  it('treats a missing or zero target as no progress', () => {
    expect(goalPct(50, 0)).toBe(0);
    expect(goalPct(50, NaN)).toBe(0);
  });
});

describe('reachesGoal', () => {
  it('fires when a deposit completes the goal, including overshoot', () => {
    expect(reachesGoal(900, 1000, 1000)).toBe(true);
    expect(reachesGoal(900, 1200, 1000)).toBe(true);
  });

  it('agrees with the card, which rounds 99.6 % up to Done', () => {
    expect(reachesGoal(500, 996, 1000)).toBe(true);
  });

  it('does not fire for partial progress or a goal that was already done', () => {
    expect(reachesGoal(100, 500, 1000)).toBe(false);
    expect(reachesGoal(1000, 1100, 1000)).toBe(false);
  });
});
