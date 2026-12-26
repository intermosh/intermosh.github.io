import * as THREE from "three";
import { PoppyFieldSystem } from "../PoppyFieldSystem.js";
import { pointInside } from "./FixedWorld.js";

// Reuses the original flower meshes, shaders and bounded instance pools; only
// the spatial allocation policy differs from the old spline's longitudinal slots.
export class SpatialPoppyField extends PoppyFieldSystem {
  constructor(scene, config) {
    super(scene, null, null, config);
    this.slotKeys = new Set();
  }
  updateCells(world) {
    const density = Math.max(
      0,
      Math.min(
        2,
        Number(this.config.scenarios?.poppyField?.flowerDensity ?? 1),
      ),
    );
    const center = world.lastCell.split(",").map(Number);
    const wanted = [...world.chunks.entries()].filter(
      ([, chunk]) => chunk.floraWeight > 0.04,
    );
    wanted.sort((a, b) => {
      const dist = (key) => {
        const [x, z] = key.split(",").map(Number);
        return (x - center[0]) ** 2 + (z - center[1]) ** 2;
      };
      return dist(a[0]) - dist(b[0]) || a[0].localeCompare(b[0]);
    });
    // Reallocate on sector movement so bounded pools prioritize the player's vicinity.
    this.clearCells();
    for (const [key, chunk] of wanted) {
      const [cx, cz] = key.split(",").map(Number),
        size = world.size,
        items = [[], []];
      // Keep a visible walkable meadow in all four quadrants but never on either road.
      for (let kind = 0; kind < 2; kind++) {
        const pool = kind === 0 ? this.grassPool : this.poppyPool;
        const count = Math.min(
          pool.freeIndices.length,
          Math.round((kind === 0 ? 250 : 54) * density * chunk.floraWeight),
        );
        for (let i = 0; i < count; i++) {
          const r = (n) =>
            world.randomForCell(cx, cz, 5000 + kind * 3000 + i * 11 + n);
          // Concentrate plants near either road while leaving a clear asphalt strip.
          const side = r(7) < 0.5 ? -1 : 1,
            offset = 8 + Math.pow(r(8), 1.35) * Math.min(35, size * 0.4);
          const northSouth = r(9) < 0.5;
          let x = northSouth
            ? (cx + 0.5) * size + side * offset
            : cx * size + r(1) * size;
          let z = northSouth
            ? cz * size + r(2) * size
            : (cz + 0.5) * size + side * offset;
          if (
            Math.abs(x - (cx + 0.5) * size) < 7.5 ||
            Math.abs(z - (cz + 0.5) * size) < 7.5 ||
            chunk.buildings.some((b) => pointInside(x, z, b.points))
          )
            continue;
          const pos = new THREE.Vector3(x, -0.04, z),
            rot = new THREE.Quaternion().setFromAxisAngle(
              new THREE.Vector3(0, 1, 0),
              r(3) * Math.PI * 2,
            );
          const h = 0.75 + r(4) * 0.65,
            w = 0.9 + r(5) * 0.5;
          items[kind].push({
            mat: new THREE.Matrix4().compose(
              pos,
              rot,
              new THREE.Vector3(w, h, w),
            ),
            seed: r(6),
          });
        }
      }
      this.grassPool.allocateForSlot(key, items[0]);
      this.poppyPool.allocateForSlot(key, items[1]);
      this.slotKeys.add(key);
    }
    this.grassMesh.visible = this.grassPool.allocatedBySlot.size > 0;
    this.poppyMesh.visible = this.poppyPool.allocatedBySlot.size > 0;
  }
  clearCells() {
    this.grassPool.clearAll();
    this.poppyPool.clearAll();
    this.slotKeys.clear();
  }
}
