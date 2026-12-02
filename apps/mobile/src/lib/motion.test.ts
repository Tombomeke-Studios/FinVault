import { describe, expect, it } from 'vitest';
import { pressScaleFor } from './motion';

describe('pressScaleFor', () => {
  it('shrinks a full-width row by roughly 10 px, not by a fixed ratio', () => {
    expect(pressScaleFor(375)).toBeCloseTo(1 - 10 / 375, 5);
  });

  it('clamps small buttons so they never collapse', () => {
    expect(pressScaleFor(36)).toBe(0.94);
  });

  it('keeps very wide surfaces moving a little', () => {
    expect(pressScaleFor(2000)).toBe(0.985);
  });

  it('falls back before the first layout', () => {
    expect(pressScaleFor(0)).toBe(0.97);
    expect(pressScaleFor(NaN)).toBe(0.97);
  });
});
