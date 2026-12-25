import { describe, expect, it } from 'vitest';
import { goalRefundAmount } from './goals.js';

describe('goalRefundAmount', () => {
  it('refunds the saved amount when savings covers it', () => {
    expect(goalRefundAmount(250, 1000)).toBe(250);
  });

  it('never refunds more than the savings wallet holds (no money from nothing)', () => {
    expect(goalRefundAmount(2680, 300)).toBe(300);
    expect(goalRefundAmount(100, 0)).toBe(0);
  });

  it('ignores negative inputs and rounds to cents', () => {
    expect(goalRefundAmount(-5, 100)).toBe(0);
    expect(goalRefundAmount(10.005, 100)).toBe(10.01);
  });
});
