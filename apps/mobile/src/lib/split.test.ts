import { expect, it } from 'vitest';
import { evenSplit, splitShares } from './split';

it('always adds up to the total', () => {
  for (const total of [0.05, 10, 33.33, 100, 99.99]) for (let n = 1; n <= 10; n++) {
    expect(evenSplit(total, n).reduce((s, x) => s + Math.round(x * 100), 0)).toBe(Math.round(total * 100));
  }
  expect(evenSplit(10, 3)).toEqual([3.34, 3.33, 3.33]);
});
it('leaves my own share out of what is asked', () => {
  expect(splitShares(30, 2, true)).toEqual({ mine: 10, theirs: [10, 10] });
  expect(splitShares(30, 2, false)).toEqual({ mine: 0, theirs: [15, 15] });
});
it('handles nothing to split', () => { expect(evenSplit(0, 3)).toEqual([]); expect(evenSplit(5, 0)).toEqual([]); });
