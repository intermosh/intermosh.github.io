// X/Z world coordinates. Large features are kept in an overflow bucket so a
// malformed or city-sized polygon cannot allocate millions of grid cells.
export class SpatialIndex {
  constructor(cellSize = 120) {
    if (!Number.isFinite(cellSize) || cellSize <= 0)
      throw Error("Invalid cell size");
    this.cellSize = cellSize;
    this.cells = new Map();
    this.items = new Map();
    this.overflow = new Set();
  }
  cell(x) {
    return Math.floor(x / this.cellSize);
  }
  key(x, z) {
    return `${x},${z}`;
  }
  add(id, bounds, data) {
    if (this.items.has(id)) throw Error(`Duplicate spatial ID ${id}`);
    const [minX, minZ, maxX, maxZ] = bounds;
    if (!bounds.every(Number.isFinite) || minX > maxX || minZ > maxZ)
      throw Error("Invalid spatial bounds");
    this.items.set(id, { id, bounds, data });
    const x0 = this.cell(minX),
      x1 = this.cell(maxX),
      z0 = this.cell(minZ),
      z1 = this.cell(maxZ);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4096) {
      this.overflow.add(id);
      return;
    }
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const key = this.key(x, z);
        let ids = this.cells.get(key);
        if (!ids) this.cells.set(key, (ids = new Set()));
        ids.add(id);
      }
  }
  query(bounds) {
    const [minX, minZ, maxX, maxZ] = bounds,
      ids = new Set(this.overflow);
    for (let x = this.cell(minX); x <= this.cell(maxX); x++)
      for (let z = this.cell(minZ); z <= this.cell(maxZ); z++)
        for (const id of this.cells.get(this.key(x, z)) ?? []) ids.add(id);
    return [...ids]
      .map((id) => this.items.get(id))
      .filter((i) => {
        const b = i.bounds;
        return b[0] <= maxX && b[2] >= minX && b[1] <= maxZ && b[3] >= minZ;
      });
  }
}
export function boundsOf(points, padding = 0) {
  let minX = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxZ = -Infinity;
  for (const [x, z] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return [minX - padding, minZ - padding, maxX + padding, maxZ + padding];
}
