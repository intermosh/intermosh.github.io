// Common camera-relative WASD input. World adapters keep their own position,
// collision policy and inertia; those differences preserve existing saves.
export function walkIntent(yaw, input, freeLook, dt, turnRate) {
  const turn = (input.a ? 1 : 0) - (input.d ? 1 : 0);
  if (!freeLook) yaw += turn * turnRate * Math.min(dt, 0.05);
  const forward = (input.w ? 1 : 0) - (input.s ? 1 : 0);
  const strafe = freeLook ? (input.d ? 1 : 0) - (input.a ? 1 : 0) : 0;
  const norm = 1 / Math.max(1, Math.hypot(forward, strafe));
  return {
    yaw,
    x: (-Math.sin(yaw) * forward + Math.cos(yaw) * strafe) * norm,
    z: (-Math.cos(yaw) * forward - Math.sin(yaw) * strafe) * norm,
  };
}
