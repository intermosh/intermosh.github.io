import * as THREE from "three";
import { SpatialIndex, boundsOf } from "./SpatialIndex.js";
import { buildRoadGraph } from "./RoadGraph.js";
import { polygonPenetration, circlePenetration } from "../../game/Collision.js";

// Static world data is indexed independently of the visible Three.js objects.
// Each feature is created once while any active cell needs it.
export class FixedWorld {
  constructor(scene, level, config) {
    this.scene = scene;
    this.level = level;
    this.size = Math.max(
      50,
      Math.min(500, config.world?.chunkSizeMeters ?? 120),
    );
    this.radius = Math.max(
      1,
      Math.min(10, Math.round(config.world?.chunkRadius ?? 4)),
    );
    this.index = new SpatialIndex(this.size);
    this.graph = buildRoadGraph(level.roads, this.size);
    this.active = new Map();
    this.lastCell = "";
    this.group = new THREE.Group();
    scene.add(this.group);
    this.materials = {
      ground: new THREE.MeshStandardMaterial({ color: 0x263529, roughness: 1 }),
      road: new THREE.MeshStandardMaterial({
        color: 0x242a29,
        roughness: 0.68,
        metalness: 0.08,
      }),
      line: new THREE.MeshBasicMaterial({ color: 0xbabda7 }),
      building: new THREE.MeshStandardMaterial({
        color: 0x445047,
        roughness: 0.9,
      }),
      tree: new THREE.MeshStandardMaterial({ color: 0x1b3625, roughness: 1 }),
      trunk: new THREE.MeshStandardMaterial({ color: 0x27271c }),
    };
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.trunk = new THREE.CylinderGeometry(1, 1, 1, 6);
    this.crown = new THREE.IcosahedronGeometry(1, 1);
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(
        level.settings.groundSize,
        level.settings.groundSize,
      ),
      this.materials.ground,
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.08;
    this.group.add(this.ground);
    for (const e of this.graph.edges)
      this.index.add(`road:${e.id}`, boundsOf([e.a, e.b], e.width / 2), {
        type: "road",
        value: e,
      });
    level.buildings.forEach((b, i) =>
      this.index.add(`building:${i}`, boundsOf(b.points), {
        type: "building",
        value: b,
      }),
    );
    level.trees.forEach((t, i) => {
      const radius = Math.max(1, t.height * 0.28);
      this.index.add(
        `tree:${i}`,
        [t.x - radius, t.z - radius, t.x + radius, t.z + radius],
        {
          type: "tree",
          value: t,
        },
      );
    });
  }
  build(item) {
    const root = new THREE.Group(),
      { type, value: v } = item.data,
      m = this.materials;
    const box = (mat, x, y, z, sx, sy, sz, yaw = 0) => {
      const o = new THREE.Mesh(this.box, mat);
      o.scale.set(sx, sy, sz);
      o.position.set(x, y, z);
      o.rotation.y = yaw;
      root.add(o);
    };
    if (type === "road") {
      const dx = v.b[0] - v.a[0],
        dz = v.b[1] - v.a[1],
        len = Math.hypot(dx, dz),
        yaw = Math.atan2(dx, dz);
      box(
        m.road,
        (v.a[0] + v.b[0]) / 2,
        0,
        (v.a[1] + v.b[1]) / 2,
        v.width,
        0.08,
        len,
        yaw,
      );
      // Dash positions remain continuous even when intersections split an edge.
      for (
        let global = Math.ceil((v.offset - 6) / 12) * 12 + 6;
        global < v.offset + v.length;
        global += 12
      ) {
        const t = (global - v.offset) / v.length;
        if (t < 0 || t > 1) continue;
        box(
          m.line,
          v.a[0] + dx * t,
          0.052,
          v.a[1] + dz * t,
          0.12,
          0.02,
          Math.min(4, v.length),
          yaw,
        );
      }
    } else if (type === "building") {
      const shape = new THREE.Shape();
      v.points.forEach((p, i) =>
        i ? shape.lineTo(p[0], -p[1]) : shape.moveTo(p[0], -p[1]),
      );
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: v.height,
        bevelEnabled: false,
        curveSegments: 1,
      });
      geo.rotateX(-Math.PI / 2);
      root.add(new THREE.Mesh(geo, m.building));
    } else {
      const t = new THREE.Mesh(this.trunk, m.trunk);
      t.scale.set(0.25, v.height * 0.38, 0.25);
      t.position.set(v.x, v.height * 0.19, v.z);
      root.add(t);
      const crown = new THREE.Mesh(this.crown, m.tree);
      crown.scale.setScalar(v.height * 0.28);
      crown.position.set(v.x, v.height * 0.65, v.z);
      root.add(crown);
    }
    return root;
  }
  update(x, z, force = false) {
    const cx = this.index.cell(x),
      cz = this.index.cell(z),
      key = `${cx},${cz}`;
    if (!force && this.lastCell === key) return;
    this.lastCell = key;
    const minX = (cx - this.radius) * this.size,
      minZ = (cz - this.radius) * this.size,
      maxX = (cx + this.radius + 1) * this.size,
      maxZ = (cz + this.radius + 1) * this.size;
    const visible = this.index.query([minX, minZ, maxX, maxZ]),
      wanted = new Set(visible.map((i) => i.id));
    for (const [id, root] of this.active)
      if (!wanted.has(id)) {
        this.group.remove(root);
        this._disposeFeature(root);
        this.active.delete(id);
      }
    for (const item of visible)
      if (!this.active.has(item.id)) {
        const root = this.build(item);
        this.active.set(item.id, root);
        this.group.add(root);
      }
  }
  blocked(x, z) {
    return this.index
      .query([x, z, x, z])
      .some(
        (item) =>
          item.data.type === "building" &&
          pointInside(x, z, item.data.value.points),
      );
  }
  collisionDepth(x, z, radius = 0) {
    let depth = 0;
    for (const item of this.index.query([
      x - radius - 1,
      z - radius - 1,
      x + radius + 1,
      z + radius + 1,
    ])) {
      if (item.data.type === "building")
        depth = Math.max(
          depth,
          polygonPenetration(x, z, item.data.value.points, radius),
        );
      else if (item.data.type === "tree") {
        const t = item.data.value;
        depth = Math.max(depth, circlePenetration(x, z, t.x, t.z, 0.3, radius));
      }
    }
    return depth;
  }
  _disposeFeature(root) {
    root.traverse((o) => {
      if (
        o.geometry &&
        o.geometry !== this.box &&
        o.geometry !== this.trunk &&
        o.geometry !== this.crown &&
        !this.protectedGeometries?.has(o.geometry)
      )
        o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
  }
  dispose() {
    for (const root of this.active.values()) this._disposeFeature(root);
    this.active.clear();
    this.scene.remove(this.group);
    this.ground.geometry.dispose();
    this.box.dispose();
    this.trunk.dispose();
    this.crown.dispose();
    for (const m of Object.values(this.materials)) m.dispose();
  }
}
export function pointInside(x, z, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j];
    if (
      a[1] > z !== b[1] > z &&
      x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}
