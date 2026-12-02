// Pure timing and threshold math behind the motion primitives in
// components/Motion.tsx, kept free of React Native so it can be unit-tested.

/**
 * How far a tappable surface shrinks while pressed. A fixed ratio feels wrong
 * across sizes: 0.95 is a 19 px jump on a full-width row but barely visible on
 * a 36 px icon button. Aim for a constant ~10 px inset instead, clamped so big
 * rows still move a little and small buttons never collapse.
 */
export function pressScaleFor(width: number, insetPx = 10, min = 0.94, max = 0.985): number {
  if (!Number.isFinite(width) || width <= 0) return 0.97;
  const scale = 1 - insetPx / width;
  return Math.min(max, Math.max(min, scale));
}
