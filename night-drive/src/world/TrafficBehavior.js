// Shared conservative longitudinal spacing rule. Adapters supply the gap in
// their own road coordinates and retain their own route/avoidance policies.
export function safeTrafficAdvance(speed, dt, gap, clearance = 4.8) {
  return Math.min(Math.max(0, speed) * Math.max(0, dt),
    Number.isFinite(gap) ? Math.max(0, gap - clearance) : Infinity);
}

// Cars use local -Z as their front. Tail and head sprites are billboards, so
// show only the end facing the viewer to avoid headlights on the rear.
export function updateTrafficLights(car, environment, config, braking, step, viewer, forwardX, forwardZ) {
  const factor = environment?.headlightFactor ?? 1;
  const glow = config?.world?.taillightGlow ?? 0.92;
  const tail = Math.min(1, (braking ? 1.15 : car.baseWeight) * glow * (0.45 + 0.55 * Math.max(factor, 0.4)));
  const head = Math.min(1, 0.12 + factor * 0.88);
  for (const sprite of car.tailSprites) sprite.material.opacity += (tail - sprite.material.opacity) * Math.min(1, 10 * step);
  for (const sprite of car.headSprites) sprite.material.opacity += (head - sprite.material.opacity) * Math.min(1, 10 * step);
  if (viewer) {
    const toward = (viewer.x - car.root.position.x) * forwardX + (viewer.z - car.root.position.z) * forwardZ;
    for (const sprite of car.tailSprites) sprite.visible = toward < 0;
    for (const sprite of car.headSprites) sprite.visible = toward >= 0 && factor > 0.03;
  }
}

// Common following policy; terrain adapters determine their own lead vehicle,
// hard stops, lane changes and route. Same tuning as the original drive mode.
export function followingSpeed(speed, desired, gap, leadSpeed) {
  const safeGap = 8 + speed * 1.15;
  return gap < safeGap
    ? Math.min(desired, Math.max(0, leadSpeed + (gap - safeGap) * 0.65))
    : desired;
}
export function approachTrafficSpeed(speed, target, step) {
  const limit = (target < speed ? 12 : 2.5) * Math.max(0, step);
  return speed + Math.max(-limit, Math.min(limit, target - speed));
}
