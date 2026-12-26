// Shared 2D footprint primitives. Positive penetration means overlap; zero
// means separation. Used by the spline and streamed-world adapters.
export function boxPenetration(x, z, box, radius = 0) {
  const c = Math.cos(box.yaw || 0),
    s = Math.sin(box.yaw || 0);
  const dx = x - box.x,
    dz = z - box.z;
  const rx = dx * c - dz * s,
    rz = -dx * s - dz * c;
  const qx = Math.abs(rx) - (box.halfWidth ?? 1),
    qz = Math.abs(rz) - (box.halfLength ?? 2.4);
  const outside = Math.hypot(Math.max(0, qx), Math.max(0, qz));
  const signed = outside + Math.min(0, Math.max(qx, qz));
  return Math.max(0, radius - signed);
}
export function polygonPenetration(x, z, points, radius = 0) {
  let inside = false,
    min = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j],
      b = points[i],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = dx * dx + dz * dz;
    const t = length
      ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length))
      : 0;
    min = Math.min(min, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz));
    if (
      a[1] > z !== b[1] > z &&
      x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside ? radius + min : Math.max(0, radius - min);
}
export function circlePenetration(x, z, cx, cz, objectRadius, radius = 0) {
  return Math.max(0, objectRadius + radius - Math.hypot(x - cx, z - cz));
}
// Never tunnel through thin obstacles, and permit actors already embedded in an
// old save to move toward an exit. The maximum step depends on the footprint.
export function sweptBlocks(x0, z0, x1, z1, radius, depthAt) {
  const distance = Math.hypot(x1 - x0, z1 - z0);
  if (distance < 1e-9) return false;
  const steps = Math.max(
    1,
    Math.ceil(distance / Math.max(0.1, Math.min(0.3, radius * 0.5 || 0.1))),
  );
  let previous = depthAt(x0, z0, radius);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps,
      depth = depthAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, radius);
    if (depth > 1e-7 && (previous <= 1e-7 || depth > previous + 1e-6))
      return true;
    previous = depth;
  }
  return false;
}

// Long vehicle approximated by three circles, swept separately so the front
// and rear cannot pass through walls while the centre remains clear.
export function vehicleSweepBlocked(x0, z0, x1, z1, forwardX, forwardZ, test) {
  for (const offset of [-1.25, 0, 1.25]) {
    const ox = forwardX * offset,
      oz = forwardZ * offset;
    if (test(x0 + ox, z0 + oz, x1 + ox, z1 + oz, 0.95)) return true;
  }
  return false;
}
