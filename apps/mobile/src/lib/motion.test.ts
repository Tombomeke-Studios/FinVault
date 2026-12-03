import { describe, expect, it } from 'vitest';
import { entranceDelay, ENTRANCE_MAX_STAGGERED, ENTRANCE_STEP_MS, pressScaleFor, shouldDismissToast, toastDragOffset } from './motion';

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

describe('entranceDelay', () => {
  it('staggers rows that mount while the list opens', () => {
    expect(entranceDelay(0, 0)).toBe(0);
    expect(entranceDelay(3, 0)).toBe(3 * ENTRANCE_STEP_MS);
  });

  it('caps the stagger so a long list settles quickly', () => {
    expect(entranceDelay(40, 0)).toBe(ENTRANCE_MAX_STAGGERED * ENTRANCE_STEP_MS);
  });

  it('subtracts time already elapsed, so late rows keep their place in the wave', () => {
    expect(entranceDelay(4, 100, { step: 35 })).toBe(40);
    expect(entranceDelay(1, 100)).toBe(0);
  });

  it('skips rows that mount after the list opened (scrolling, filtering)', () => {
    expect(entranceDelay(0, 2000)).toBeNull();
    expect(entranceDelay(0, -1)).toBeNull();
  });
});

describe('shouldDismissToast', () => {
  it('dismisses a clear upward swipe', () => {
    expect(shouldDismissToast(-40, 0)).toBe(true);
  });

  it('dismisses a short but fast flick up', () => {
    expect(shouldDismissToast(-10, -0.8)).toBe(true);
  });

  it('springs back from a small or downward drag', () => {
    expect(shouldDismissToast(-12, -0.1)).toBe(false);
    expect(shouldDismissToast(30, 1)).toBe(false);
    expect(shouldDismissToast(5, -0.9)).toBe(false);
  });
});

describe('toastDragOffset', () => {
  it('follows the finger upwards and resists downwards', () => {
    expect(toastDragOffset(-50)).toBe(-50);
    expect(toastDragOffset(50)).toBe(10);
  });
});
