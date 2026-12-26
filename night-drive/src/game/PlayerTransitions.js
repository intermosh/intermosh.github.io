export function easeInOutCubic(t) {
  t = Math.max(0, Math.min(1, t));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function quadBezier(p0, p1, p2, t, out) {
  const u = 1 - t;
  return out
    .set(0, 0, 0)
    .addScaledVector(p0, u * u)
    .addScaledVector(p1, 2 * u * t)
    .addScaledVector(p2, t * t);
}
export function doorTransitionAngle(mode, t) {
  t = Math.max(0, Math.min(1, t));
  const open = mode === "exiting" ? 0.42 : 0.28,
    close = mode === "exiting" ? 0.72 : 0.78;
  if (mode !== "exiting" && mode !== "entering") return 0;
  if (t < open) return easeInOutCubic(t / open) * 0.92;
  if (t < close) return 0.92;
  return (1 - easeInOutCubic((t - close) / (1 - close))) * 0.92;
}
