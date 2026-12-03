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

/** Rows that mount within this window after their list opened take part in the entrance. */
export const ENTRANCE_WINDOW_MS = 450;
/** Gap between two neighbouring rows in a staggered entrance. */
export const ENTRANCE_STEP_MS = 35;
/** Rows past this index start together, so a long list never takes long to settle. */
export const ENTRANCE_MAX_STAGGERED = 8;

/**
 * Delay before row `index` of a list starts its entrance, or `null` when it
 * should simply appear. A row only animates when it mounts while its list is
 * opening (`sinceOpenMs` within the window): rows that mount later, because the
 * user scrolled a virtualised list or changed a filter, appear at rest instead
 * of re-running the entrance.
 */
export function entranceDelay(
  index: number,
  sinceOpenMs: number,
  { step = ENTRANCE_STEP_MS, maxStaggered = ENTRANCE_MAX_STAGGERED, windowMs = ENTRANCE_WINDOW_MS } = {},
): number | null {
  if (sinceOpenMs > windowMs || sinceOpenMs < 0) return null;
  const slot = Math.min(Math.max(0, Math.floor(index)), maxStaggered);
  return Math.max(0, slot * step - sinceOpenMs);
}

/**
 * Whether a toast let go after a vertical drag of `dy` px at `vy` px/ms should
 * fly away (swiped up far or fast enough) or spring back into place.
 */
export function shouldDismissToast(dy: number, vy: number, distance = 28, velocity = 0.45): boolean {
  return dy < -distance || (vy < -velocity && dy < 0);
}

/** Drag offset shown for a toast: free upwards, a stiff rubber band downwards. */
export function toastDragOffset(dy: number): number {
  return dy < 0 ? dy : dy * 0.2;
}
