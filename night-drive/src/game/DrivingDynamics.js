// Shared vehicle powertrain and steering. World adapters choose how yaw and
// movement map to a road spline or unrestricted X/Z coordinates.
const MPH_TO_MPS = 0.44704;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export function advancePowertrain(speed, input, dt, config, autoPark = false) {
  const p = config?.physics ?? {},
    step = Math.min(dt, 0.05),
    max = (p.maxSpeedMph ?? 140) * MPH_TO_MPS,
    min = -(p.reverseMaxMph ?? 24) * MPH_TO_MPS;
  const acceleration = p.accelerationPower ?? 12.5,
    brake = p.brakingPower ?? 18.5,
    drag = p.coastDrag ?? 0.18;
  const throttle = !autoPark && input.w ? 1 : 0,
    reverse = !autoPark && input.s ? 1 : 0;
  let force = 0,
    isBraking = false;
  if (autoPark) {
    if (Math.abs(speed) > 0.15) {
      speed *= Math.exp(-5.4 * step);
      force = -Math.sign(speed) * Math.max(16, brake * 1.15);
      isBraking = true;
    } else speed = 0;
  } else {
    if (throttle)
      force +=
        acceleration * (1 - 0.65 * Math.max(0, speed / Math.max(1, max)));
    if (reverse) {
      if (speed > 0.6) {
        force -= brake;
        isBraking = true;
      } else force -= acceleration * 0.68;
    }
    if (!throttle && !reverse)
      force -= Math.sign(speed) * (drag + 0.0022 * speed * Math.abs(speed));
  }
  const previous = speed;
  if (!(autoPark && speed === 0)) {
    speed = clamp(speed + force * step, min, max);
    if (autoPark && Math.sign(speed) !== Math.sign(previous)) speed = 0;
    if (!throttle && !reverse && Math.abs(speed) < 0.08) speed = 0;
  }
  return {
    speed,
    accel: (speed - previous) / Math.max(step, 0.001),
    isBraking,
    throttle,
  };
}
export function advanceSteering(steer, input, dt, config, autoPark = false) {
  const p = config?.physics ?? {},
    wanted = autoPark ? 0 : (input.a ? 1 : 0) - (input.d ? 1 : 0),
    rate =
      wanted !== 0 ? (p.steerSensitivity ?? 6.5) : (p.steerReturnRate ?? 8.5);
  return steer + (wanted - steer) * Math.min(1, rate * Math.min(dt, 0.05));
}
export function steeringYawRate(steer, speed) {
  const t = clamp((Math.abs(speed) - 0.2) / (5.5 - 0.2), 0, 1),
    smooth = t * t * (3 - 2 * t);
  return (
    ((steer * 1.45 * smooth) / (1 + Math.abs(speed) * 0.028)) *
    (speed >= -0.1 ? 1 : -1)
  );
}
export function inDoorRange(a, b, radius = 2.8) {
  return Math.hypot(a.x - b.x, a.z - b.z) <= radius;
}
