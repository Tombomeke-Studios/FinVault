// Savings-goal progress, shared by the goal cards and the funding flow so the
// card's "Done" state and the "Goal reached" moment always agree.

/** Whole-percent progress, capped at 100; a goal without a target counts as 0 %. */
export function goalPct(saved: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round((saved / target) * 100)));
}

/** True when a deposit takes a goal from unfinished to done: the moment to celebrate. */
export function reachesGoal(savedBefore: number, savedAfter: number, target: number): boolean {
  return goalPct(savedBefore, target) < 100 && goalPct(savedAfter, target) >= 100;
}
