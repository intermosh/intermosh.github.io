import * as THREE from "three";
import { GaussianNpcSystem } from "../GaussianNpcSystem.js";
import { getRoadGraphIndex } from "./RoadGraph.js";

const dummySpline = {
  roadHalfWidth: 6,
  getFrameAt: (s) => ({
    pos: new THREE.Vector3(0, 0, -s),
    right: new THREE.Vector3(1, 0, 0),
    fwd: new THREE.Vector3(0, 0, -1),
    yaw: 0,
  }),
};
const urban = {
  getStateAt: () => ({
    weights: { townStreet: 1, downtown: 0, sunsetStreet: 0, urbanRail: 0 },
  }),
};
const MAX_NPCS = 26;
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

// Reuses Gaussian rendering, profiles and reaction AI. Each pedestrian walks a
// bounded segment of a real sidewalk, rather than sharing a global road spline.
export class SpatialNpcSystem extends GaussianNpcSystem {
  constructor(scene, world, config, catalog) {
    super(scene, dummySpline, urban, config, catalog);
    this.world = world;
    this.viewX = 0;
    this.viewZ = 0;
    this.generationKey = "";
    this.graphRef = null;
    this.obstructionTest = null;
    this.crossingPermission = null;
  }
  setWorld(world) {
    this.world = world;
    this.rebuildAmbientPopulation();
    this.generationKey = "";
    this.graphRef = null;
  }
  applyCatalog(catalog) {
    super.applyCatalog(catalog);
    this.generationKey = "";
  }
  clearAll() {
    super.clearAll();
    this.generationKey = "";
  }
  rebuildAmbientPopulation() {
    super.rebuildAmbientPopulation();
    this.generationKey = "";
  }
  getNpcFrame(npc) {
    if (!npc.track) return super.getNpcFrame(npc);
    const t = npc.track;
    return {
      pos: new THREE.Vector3(t.ax + t.dx * npc.s, 0, t.az + t.dz * npc.s),
      fwd: new THREE.Vector3(t.dx, 0, t.dz),
      right: new THREE.Vector3(-t.dz, 0, t.dx),
      yaw: Math.atan2(-t.dx, -t.dz),
    };
  }
  awayDirection(npc, viewS, carState, isWalking, frame) {
    const dx = npc.lastKnownPlayerPos.x - npc.pos.x,
      dz = npc.lastKnownPlayerPos.z - npc.pos.z;
    return dx * frame.fwd.x + dz * frame.fwd.z > 0 ? -1 : 1;
  }
  _nearBuilding(x, z) {
    for (const d of [8, 16, 25, 36])
      for (const [dx, dz] of [
        [d, 0],
        [-d, 0],
        [0, d],
        [0, -d],
      ])
        if (this.world.blocked(x + dx, z + dz)) return true;
    return false;
  }
  _make(edge, s, lat, id, archetype, isCustom = false, behavior = null) {
    const dx = (edge.b[0] - edge.a[0]) / edge.length,
      dz = (edge.b[1] - edge.a[1]) / edge.length;
    const npc = this._createNpcRecord({
      id,
      s,
      lat,
      archetypeKey: archetype,
      walkDir: hash(id + "dir") > 0.5 ? 1 : -1,
      sectorIdx: 0,
      isCustom,
      hostileBehavior: behavior,
    });
    npc.track = { ax: edge.a[0], az: edge.a[1], dx, dz, length: edge.length };
    npc.sourceEdge = edge.id;
    const f = this.getNpcFrame(npc);
    npc.pos.copy(f.pos).addScaledVector(f.right, lat);
    npc.yaw = f.yaw + (npc.walkDir < 0 ? Math.PI : 0);
    return npc;
  }
  _ensureSectors() {
    if (this.config?.npcAi?.enabled === false) {
      this.npcs = [...this.customNpcs];
      this.builtSectors.clear();
      this.generationKey = "";
      return;
    }
    const graph = this.world.graph,
      key = `${Math.floor(this.viewX / 40)},${Math.floor(this.viewZ / 40)}`;
    if (this.generationKey === key && this.graphRef === graph) return;
    this.generationKey = key;
    this.graphRef = graph;
    const edges = getRoadGraphIndex(graph).query([this.viewX-185,this.viewZ-185,this.viewX+185,this.viewZ+185]).filter(
      (e) =>
        e.length > 12 &&
        Math.hypot(
          (e.a[0] + e.b[0]) / 2 - this.viewX,
          (e.a[1] + e.b[1]) / 2 - this.viewZ,
        ) < 185,
    );
    const valid = new Set(edges.map((e) => e.id));
    this.npcs = this.npcs.filter((n) => n.isCustom || valid.has(n.sourceEdge));
    for (const id of [...this.builtSectors])
      if (!valid.has(id)) this.builtSectors.delete(id);
    const density = Math.max(
      0,
      Math.min(3, this.config?.npcAi?.density ?? 1.2),
    );
    for (const edge of edges.sort(
      (a, b) =>
        Math.hypot(
          (a.a[0] + a.b[0]) / 2 - this.viewX,
          (a.a[1] + a.b[1]) / 2 - this.viewZ,
        ) -
        Math.hypot(
          (b.a[0] + b.b[0]) / 2 - this.viewX,
          (b.a[1] + b.b[1]) / 2 - this.viewZ,
        ),
    )) {
      if (this.npcs.length >= MAX_NPCS) break;
      if (this.builtSectors.has(edge.id)) continue;
      this.builtSectors.add(edge.id);
      if (hash(edge.id + "density") >= Math.min(0.95, density * 0.48)) continue;
      const s = edge.length * (0.25 + hash(edge.id + "pos") * 0.5),
        side = hash(edge.id + "side") < 0.5 ? -1 : 1,
        lat = side * (edge.width / 2 + 2);
      const dx = (edge.b[0] - edge.a[0]) / edge.length,
        dz = (edge.b[1] - edge.a[1]) / edge.length;
      let x = edge.a[0] + dx * s - dz * lat,
        z = edge.a[1] + dz * s + dx * lat;
      if (this.world.blocked(x, z) || !this._nearBuilding(x, z)) continue;
      const profile = this._chooseProfile(hash(edge.id + "profile") * 10000);
      if (!profile) continue;
      this.npcs.push(
        this._make(edge, s, lat, `spatial:${edge.id}`, profile.id),
      );
    }
  }
  spawnAt(view, direction, options = {}) {
    if (this.config?.npcAi?.enabled === false)
      return { ok: false, reason: "disabled" };
    if (this.npcs.length >= MAX_NPCS) return { ok: false, reason: "limit" };
    const graph = this.world.graph,
      dist = Math.max(2, Math.min(20, Number(options.distanceAhead) || 6.2));
    const targetX = view.x + direction.x * dist,
      targetZ = view.z + direction.z * dist;
    let best = null;
    for (const edge of getRoadGraphIndex(graph).query([targetX-30,targetZ-30,targetX+30,targetZ+30])) {
      if (edge.length < 12) continue;
      const dx = (edge.b[0] - edge.a[0]) / edge.length,
        dz = (edge.b[1] - edge.a[1]) / edge.length;
      const s = THREE.MathUtils.clamp(
        (targetX - edge.a[0]) * dx + (targetZ - edge.a[1]) * dz,
        2,
        edge.length - 2,
      );
      const side =
        options.side === 1 || options.side === -1
          ? options.side
          : (targetX - edge.a[0]) * -dz + (targetZ - edge.a[1]) * dx >= 0
            ? 1
            : -1;
      const lat = side * (edge.width / 2 + 2),
        x = edge.a[0] + dx * s - dz * lat,
        z = edge.a[1] + dz * s + dx * lat,
        score = Math.hypot(x - targetX, z - targetZ);
      if (
        score < 30 &&
        !this.world.blocked(x, z) &&
        (options.forceAnywhere || this._nearBuilding(x, z)) &&
        (!best || score < best.score)
      )
        best = { edge, s, lat, score };
    }
    if (!best) return { ok: false, reason: "no_buildings" };
    const id = `custom-${this._customIdSeq++}`;
    const npc = this._make(
      best.edge,
      best.s,
      best.lat,
      id,
      options.archetype || this.catalog.profiles[0].id,
      true,
      options.hostileBehavior,
    );
    this.npcs.push(npc);
    this.customNpcs.push(npc);
    return { ok: true, id };
  }
  _edge(id) {
    const graph = this.world.graph;
    if (this.edgeGraph !== graph) {
      this.edgeGraph = graph;
      this.edgeLookup = getRoadGraphIndex(graph).byId;
    }
    return this.edgeLookup.get(id);
  }
  // NPCs join an adjacent road at the same graph node. The transition is
  // animated in world coordinates and suspended when traffic blocks it.
  postNpcMovement(npc, dt, moveSpeed) {
    const track = npc.track;
    if (!track) return;
    if (npc.crossing) {
      const c = npc.crossing;
      npc.s = c.targetS;
      const length = Math.hypot(c.toX - c.fromX, c.toZ - c.fromZ);
      const x = c.fromX + (c.toX - c.fromX) * c.progress;
      const z = c.fromZ + (c.toZ - c.fromZ) * c.progress;
      if (moveSpeed > 0 && (c.progress > 0 || !this.crossingPermission || this.crossingPermission(c)) && !this.obstructionTest?.(x, z, c.toX, c.toZ))
        c.progress = Math.min(
          1,
          c.progress +
            (Math.min(dt, 0.05) * moveSpeed) / Math.max(0.01, length),
        );
      npc.pos.set(
        c.fromX + (c.toX - c.fromX) * c.progress,
        0,
        c.fromZ + (c.toZ - c.fromZ) * c.progress,
      );
      if (length > 0.01 && moveSpeed > 0)
        npc.yaw = this._lerpAngle(
          npc.yaw,
          Math.atan2(-(c.toX - c.fromX), -(c.toZ - c.fromZ)),
          Math.min(1, dt * 5),
        );
      if (c.progress >= 1) npc.crossing = null;
      return;
    }
    if (npc.s >= 2 && npc.s <= track.length - 2) {
      if (!this.world.blocked(npc.pos.x, npc.pos.z)) return;
      npc.s = npc.previousS ?? npc.s;
      npc.walkDir *= -1;
      const f = this.getNpcFrame(npc);
      npc.pos.copy(f.pos).addScaledVector(f.right, npc.lat);
      return;
    }
    npc.s = THREE.MathUtils.clamp(npc.s, 2, track.length - 2);
    const f = this.getNpcFrame(npc);
    npc.pos.copy(f.pos).addScaledVector(f.right, npc.lat);
    const current = this._edge(npc.sourceEdge);
    const atEnd = npc.s >= track.length - 2;
    const node =
      current && this.world.graph.nodes.get(atEnd ? current.to : current.from);
    const candidates = [];
    if (node)
      for (const id of node.edges) {
        if (id === current.id) continue;
        const e = this._edge(id);
        if (!e || e.length < 12) continue;
        const dx = (e.b[0] - e.a[0]) / e.length,
          dz = (e.b[1] - e.a[1]) / e.length;
        const forward = e.from === node.id,
          s = forward ? 2 : e.length - 2;
        let best = null;
        for (const sign of [-1, 1]) {
          const lat = sign * (e.width / 2 + 2),
            x = e.a[0] + dx * s - dz * lat,
            z = e.a[1] + dz * s + dx * lat;
          let blocked = false;
          for (let k = 1; k <= 8; k++) {
            const t = k / 8;
            if (
              this.world.blocked(
                npc.pos.x + (x - npc.pos.x) * t,
                npc.pos.z + (z - npc.pos.z) * t,
              )
            ) {
              blocked = true;
              break;
            }
          }
          const distance = Math.hypot(x - npc.pos.x, z - npc.pos.z);
          if (!blocked && (!best || distance < best.distance))
            best = { e, dx, dz, s, lat, x, z, forward, distance };
        }
        if (best) candidates.push(best);
      }
    if (!candidates.length) {
      npc.walkDir = atEnd ? -1 : 1;
      return;
    }
    const seq = npc.junctionCount ?? 0;
    candidates.sort((a, b) => a.e.id.localeCompare(b.e.id));
    const chosen =
      candidates[
        Math.floor(hash(npc.id + ":" + node.id + ":" + seq) * candidates.length)
      ];
    const fromX = npc.pos.x,
      fromZ = npc.pos.z;
    npc.track = {
      ax: chosen.e.a[0],
      az: chosen.e.a[1],
      dx: chosen.dx,
      dz: chosen.dz,
      length: chosen.e.length,
    };
    npc.s = chosen.s;
    npc.lat = chosen.lat;
    npc.baseLat = chosen.lat;
    npc.sourceEdge = chosen.e.id;
    npc.walkDir = chosen.forward ? 1 : -1;
    npc.junctionCount = seq + 1;
    npc.crossing = {
      fromX,
      fromZ,
      toX: chosen.x,
      toZ: chosen.z,
      progress: 0,
      targetS: chosen.s,
    };
  }
  update(
    dt,
    viewS,
    camPos,
    camQuat,
    carState,
    isWalking,
    weaponDrawn,
    env,
    time,
    audio,
  ) {
    this.viewX = camPos.x;
    this.viewZ = camPos.z;
    for (const n of this.npcs) n.previousS = n.s;
    return super.update(
      dt,
      viewS,
      camPos,
      camQuat,
      carState,
      isWalking,
      weaponDrawn,
      env,
      time,
      audio,
    );
  }
  snapshot() {
    return {
      catalog: this.catalog,
      entities: this.npcs.map((n) => ({
        id: n.id,
        sourceEdge: n.sourceEdge,
        track: { ...n.track },
        crossing: n.crossing ? { ...n.crossing } : null,
        junctionCount: n.junctionCount ?? 0,
        s: n.s,
        lat: n.lat,
        baseLat: n.baseLat,
        yaw: n.yaw,
        walkPhase: n.walkPhase,
        stateTimer: n.stateTimer,
        greetTimer: n.greetTimer,
        voiceCooldown: n.voiceCooldown,
        hp: n.hp,
        hitFlash: n.hitFlash,
        threatX: n.lastKnownPlayerPos.x,
        threatY: n.lastKnownPlayerPos.y,
        threatZ: n.lastKnownPlayerPos.z,
        archetype: n.archetype,
        state: n.state,
        walkDir: n.walkDir,
        isCustom: n.isCustom,
        hostileBehavior: n.hostileBehavior,
      })),
    };
  }
  restore(data) {
    this.clearAll();
    if (!data) return;
    this.applyCatalog(data.catalog);
    for (const n of data.entities) {
      const npc = this._createNpcRecord({
        id: n.id,
        s: n.s,
        lat: n.lat,
        archetypeKey: n.archetype,
        walkDir: n.walkDir,
        sectorIdx: 0,
        isCustom: n.isCustom,
        hostileBehavior: n.hostileBehavior,
      });
      npc.track = { ...n.track };
      npc.crossing = n.crossing ? { ...n.crossing } : null;
      npc.junctionCount = n.junctionCount ?? 0;
      npc.sourceEdge = n.sourceEdge;
      for (const key of [
        "baseLat",
        "yaw",
        "walkPhase",
        "stateTimer",
        "greetTimer",
        "voiceCooldown",
        "hp",
        "hitFlash",
        "state",
      ])
        npc[key] = n[key];
      npc.lastKnownPlayerPos.set(n.threatX, n.threatY, n.threatZ);
      const f = this.getNpcFrame(npc);
      npc.pos.copy(f.pos).addScaledVector(f.right, npc.lat);
      if (npc.crossing) {
        const c = npc.crossing;
        npc.pos.set(
          c.fromX + (c.toX - c.fromX) * c.progress,
          0,
          c.fromZ + (c.toZ - c.fromZ) * c.progress,
        );
      }
      this.npcs.push(npc);
      if (n.isCustom) this.customNpcs.push(npc);
      else this.builtSectors.add(n.sourceEdge);
    }
    this._customIdSeq =
      1 +
      Math.max(
        0,
        ...this.customNpcs.map(
          (n) => Number(n.id.match(/^custom-(\d+)$/)?.[1]) || 0,
        ),
      );
    this.generationKey = "";
  }
}
