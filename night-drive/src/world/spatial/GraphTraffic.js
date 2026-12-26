import * as THREE from "three";
import { TrafficCarFactory } from "../TrafficCarFactory.js";
import { safeTrafficAdvance, updateTrafficLights, followingSpeed, approachTrafficSpeed } from "../TrafficBehavior.js";
import { VehicleSpatialIndex } from "./VehicleSpatialIndex.js";
import { getRoadGraphIndex } from "./RoadGraph.js";

// 2D traffic adapter: route along graph edges, with simple following and intersection yielding.
// Vehicles are transient outside the streamed graph. Fixed levels share this same adapter.
export class GraphTraffic {
  constructor(scene, config) {
    this.scene = scene;
    this.config = config;
    this.factory = new TrafficCarFactory(config);
    this.vehicles = [];
    this.serial = 0;
    this.spawnClock = 0;
    this.vehicleIndex = new VehicleSpatialIndex();
    this.indexDirty = true;
  }
  applyConfig(config) {
    this.config = config;
    this.factory.config = config;
  }
  remove(v) {
    this.scene.remove(v.mesh.root);
    this.factory.disposeMesh(v.mesh.root);
    this.vehicles.splice(this.vehicles.indexOf(v), 1);
    this.indexDirty = true;
  }
  clear() {
    while (this.vehicles.length) this.remove(this.vehicles[0]);
  }
  dispose() {
    this.clear();
    this.factory.dispose();
  }
  add(data) {
    const mesh = this.factory._buildCarMesh(data.type, true, data.silver);
    this.scene.add(mesh.root);
    const v = {
      ...data,
      mesh,
      x: 0,
      z: 0,
      yaw: 0,
      blocked: data.blocked ?? 0,
      hornCooldown: data.hornCooldown ?? 0,
    };
    this.vehicles.push(v);
    this.indexDirty = true;
    return v;
  }
  snapshot() {
    return this.vehicles.map(
      ({ edge, from, t, speed, target, type, silver, blocked, hornCooldown }) => ({
        edge,
        from,
        t,
        speed,
        target,
        type,
        silver,
        blocked,
        hornCooldown,
      }),
    );
  }
  restore(list, graph) {
    this.clear();
    const edges = getRoadGraphIndex(graph).byId;
    for (const data of list) {
      const e = edges.get(data.edge);
      if (e && (data.from === e.from || data.from === e.to)) {
        const v = this.add(data);
        // Restored vehicles must participate in collisions immediately, before
        // the first simulation frame or any player movement.
        const isForward = v.from === e.from, a = isForward ? e.a : e.b, b = isForward ? e.b : e.a;
        const dx = (b[0]-a[0])/e.length, dz = (b[1]-a[1])/e.length;
        const lane = Math.min(2.1, e.width * .23);
        v.x = a[0] + dx*e.length*v.t - dz*lane;
        v.z = a[1] + dz*e.length*v.t + dx*lane;
        v.yaw = Math.atan2(-dx,-dz); v.hasPose = true;
        v.mesh.root.position.set(v.x,0,v.z); v.mesh.root.rotation.y=v.yaw;
      }
    }
  }
  // Conservative swept test against an oriented vehicle footprint, allowing an
  // already-overlapping actor to move out instead of becoming permanently stuck.
  blocksMotion(x0, z0, x1, z1, radius = 0.6) {
    if (this.indexDirty) {
      this.vehicleIndex.rebuild(this.vehicles.filter(v=>v.hasPose).map(v=>({x:v.x,z:v.z,yaw:v.yaw,y:0})));
      this.indexDirty = false;
    }
    return this.vehicleIndex.blocksMotion(x0,z0,x1,z1,radius,0);
  }
  update(dt, graph, player, environment, audio, signals = null, pedestrians = []) {
    this.indexDirty = true;
    const edges = getRoadGraphIndex(graph).byId;
    for (const v of [...this.vehicles])
      if (
        !edges.has(v.edge) ||
        (v.hasPose && Math.hypot(v.x - player.x, v.z - player.z) > 350)
      )
        this.remove(v);
    const desired = Math.max(
      0,
      Math.min(24, Math.round(this.config.world?.trafficDensity ?? 11)),
    );
    while (this.vehicles.length > desired)
      this.remove(this.vehicles[this.vehicles.length - 1]);
    this.spawnClock -= dt;
    if (dt > 0 && this.spawnClock <= 0 && this.vehicles.length < desired) {
      this.spawnClock = 0.25;
      const candidates = getRoadGraphIndex(graph).query([player.x-250,player.z-250,player.x+250,player.z+250]).filter(
        (e) =>
          e.length > 15 &&
          Math.hypot(
            (e.a[0] + e.b[0]) / 2 - player.x,
            (e.a[1] + e.b[1]) / 2 - player.z,
          ) < 250 &&
          Math.hypot(
            (e.a[0] + e.b[0]) / 2 - player.x,
            (e.a[1] + e.b[1]) / 2 - player.z,
          ) > 38,
      );
      if (candidates.length) {
        const e = candidates[(Math.random() * candidates.length) | 0],
          from = Math.random() < 0.5 ? e.from : e.to;
        const u = 0.2 + Math.random() * 0.6;
        const x = e.a[0] + (e.b[0] - e.a[0]) * u,
          z = e.a[1] + (e.b[1] - e.a[1]) * u;
        if (this.vehicles.every((v) => Math.hypot(v.x - x, v.z - z) > 18)) {
          const min = Math.max(
              4,
              (this.config.world?.trafficMinSpeedMph ?? 60) * 0.44704,
            ),
            max = Math.max(
              min,
              (this.config.world?.trafficMaxSpeedMph ?? 84) * 0.44704,
            );
          this.add({
            edge: e.id,
            from,
            t: u,
            speed: Math.min(13, min),
            target: Math.min(22, min + Math.random() * (max - min)),
            type: Math.random() < 0.3 ? "suv" : "sedan",
            silver: Math.random() < 0.3,
          });
        }
      }
    }
    for (const v of this.vehicles) {
      let e = edges.get(v.edge);
      if (!e) continue;
      const isForward = v.from === e.from,
        a = isForward ? e.a : e.b,
        b = isForward ? e.b : e.a;
      const dx = (b[0] - a[0]) / e.length,
        dz = (b[1] - a[1]) / e.length;
      const lane = Math.min(2.1, e.width * 0.23),
        rightX = -dz,
        rightZ = dx;
      v.x = a[0] + dx * e.length * v.t + rightX * lane;
      v.z = a[1] + dz * e.length * v.t + rightZ * lane;
      let blocked = false;
      let gap = Infinity, leadSpeed = 0;
      const consider = (x, z, speed = 0) => {
        const rx = x - v.x, rz = z - v.z;
        const along = rx * dx + rz * dz;
        const lateral = Math.abs(rx * rightX + rz * rightZ);
        if (along > 0 && lateral < 3.5 && along < gap) { gap = along; leadSpeed = speed; }
      };
      consider(player.x, player.z, Math.max(0, (player.vx ?? 0) * dx + (player.vz ?? 0) * dz));
      for (const other of this.vehicles)
        if (other !== v && other.hasPose) {
          const alignment = -Math.sin(other.yaw) * dx - Math.cos(other.yaw) * dz;
          consider(other.x, other.z, alignment > .7 ? other.speed : 0);
        }
      // Never accelerate through an active crossing, even if the phase changes.
      for (const pedestrian of pedestrians)
        if (pedestrian.crossing) consider(pedestrian.pos.x, pedestrian.pos.z);
      if (gap < 8 + v.speed * 1.15) blocked = true;
      const nodeAhead = graph.nodes.get(isForward ? e.to : e.from);
      const remaining = (1 - v.t) * e.length;
      const red = remaining >= 11.9 && signals && !signals.canDrive(nodeAhead, dx, dz);
      const stopForSignal = red && remaining < 12 + v.speed * v.speed / 18 + 3;
      let hardStop = Boolean(stopForSignal);
      if (hardStop) blocked = true;
      // Yield to vehicles already close to the upcoming intersection.
      if ((1 - v.t) * e.length < 10) {
        const node = graph.nodes.get(isForward ? e.to : e.from);
        if (
          node &&
          this.vehicles.some(
            (o) =>
              o !== v &&
              Math.hypot(o.x - node.x, o.z - node.z) < 6 &&
              o.edge !== v.edge,
          )
        ) {
          blocked = true;
          hardStop = true;
        }
      }
      const desiredSpeed = hardStop ? 0 : followingSpeed(v.speed, v.target, gap, leadSpeed);
      v.speed = approachTrafficSpeed(v.speed, desiredSpeed, dt);
      v.blocked = blocked ? v.blocked + dt : 0;
      v.hornCooldown = Math.max(0, v.hornCooldown - dt);
      if (
        v.blocked > 3 &&
        !stopForSignal &&
        v.hornCooldown <= 0 &&
        Math.hypot(v.x - player.x, v.z - player.z) < 45
      ) {
        audio?.playTrafficHorn?.(Math.hypot(v.x - player.x, v.z - player.z));
        v.hornCooldown = 7;
      }
      let advance = safeTrafficAdvance(v.speed, dt, gap);
      if (red && advance > remaining - 12) {
        advance = Math.max(0, remaining - 12);
        v.speed = 0;
      }
      v.t += advance / e.length;
      if (v.t >= 1) {
        const node = graph.nodes.get(isForward ? e.to : e.from),
          choices = (node?.edges ?? []).filter(
            (id) => id !== e.id && edges.has(id),
          );
        if (choices.length) {
          v.edge = choices[(Math.random() * choices.length) | 0];
          v.from = node.id;
          v.t = 0;
        } else {
          v.from = isForward ? e.to : e.from;
          v.t = 0;
        }
      }
      const yaw = Math.atan2(-dx, -dz);
      if (!v.hasPose) v.yaw = yaw;
      else
        v.yaw +=
          Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw)) *
          Math.min(1, dt * 5);
      v.hasPose = true;
      v.mesh.root.position.set(v.x, 0, v.z);
      v.mesh.root.rotation.y = v.yaw;
      updateTrafficLights(v.mesh, environment, this.config, blocked, dt, player, dx, dz);
    }
  }
}
