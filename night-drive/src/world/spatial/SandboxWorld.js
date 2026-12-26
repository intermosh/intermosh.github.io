import * as THREE from "three";
import { FixedWorld, pointInside } from "./FixedWorld.js";
import { buildRoadGraph } from "./RoadGraph.js";
import { ScenicAssets } from "../ScenicAssets.js";
import { createBayWaterMaterial } from "../BayWaterMaterial.js";
import { addSpatialScenicDetails } from "./SpatialScenicDetails.js";
import { spatialBiomeState, chooseCellBiome } from "./SpatialBiomes.js";
import { SpatialPoppyField } from "./SpatialPoppyField.js";
import {
  polygonPenetration,
  boxPenetration,
  circlePenetration,
} from "../../game/Collision.js";

// Stable, versioned grid generator. Shared edges always meet at the midpoint.
export const GRID_GENERATOR_VERSION = 1;
function random(seed, x, z, n) {
  let h =
    (seed ^
      Math.imul(x, 374761393) ^
      Math.imul(z, 668265263) ^
      Math.imul(n, 1274126177)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function generateGridCell(seed, cx, cz, size) {
  const x = cx * size,
    z = cz * size,
    midX = x + size / 2,
    midZ = z + size / 2;
  const roads = [
    {
      id: `${cx},${cz}:ew`,
      width: 12,
      points: [
        [x, midZ],
        [x + size, midZ],
      ],
    },
    {
      id: `${cx},${cz}:ns`,
      width: 12,
      points: [
        [midX, z],
        [midX, z + size],
      ],
    },
  ];
  const buildings = [],
    trees = [];
  let n = 0;
  for (const ax of [0.24, 0.76])
    for (const az of [0.24, 0.76]) {
      const px = x + size * ax,
        pz = z + size * az,
        half = Math.min(size * 0.13, 15),
        height = 8 + Math.floor(random(seed, cx, cz, n++) * 18);
      buildings.push({
        id: `${cx},${cz}:b${n}`,
        height,
        points: [
          [px - half, pz - half],
          [px + half, pz - half],
          [px + half, pz + half],
          [px - half, pz + half],
        ],
      });
      const tx = x + size * (ax < 0.5 ? 0.08 : 0.92),
        tz = z + size * (az < 0.5 ? 0.08 : 0.92);
      trees.push({
        id: `${cx},${cz}:t${n}`,
        x: tx,
        z: tz,
        height: 5 + random(seed, cx, cz, n + 10) * 5,
      });
    }
  return { roads, buildings, trees };
}
// Extends the original grid without changing the road graph or v1 classic layout.
// Scenic layouts are explicit configuration choices, so old saves remain identical.
export function generateScenicGridCell(
  seed,
  cx,
  cz,
  size,
  scenery = "classic",
  config = null,
) {
  const cell = generateGridCell(seed, cx, cz, size);
  const biomeState =
    scenery === "cinematic" && config
      ? spatialBiomeState(config, (cx + 0.5) * size, (cz + 0.5) * size, size)
      : null;
  const biome = biomeState
    ? chooseCellBiome(biomeState, random(seed, cx, cz, 41))
    : scenery;
  const floraWeight = biomeState
    ? biomeState.weights.poppyField
    : biome === "poppyField"
      ? 1
      : 0;
  const obstacles = [];
  let railway = null,
    pylon = null;
  if (biome === "urbanRail") {
    // The bridge crosses the north/south road between intersections; its piers
    // stay clear of the centreline. Spare the building row under the viaduct.
    const railRow = ((cz % 2) + 2) % 2 === 0;
    const hasRail = railRow && ((cx % 2) + 2) % 2 === 0;
    if (railRow)
      cell.buildings = cell.buildings.filter((b) => {
        const zs = b.points.map((p) => p[1]),
          railZ = cz * size + size * 0.25;
        return Math.max(...zs) < railZ - 5 || Math.min(...zs) > railZ + 5;
      });
    cell.buildings = cell.buildings.map((b) => ({
      ...b,
      height: b.height * 1.8,
    }));
    if (hasRail) {
      const x = (cx + 0.5) * size,
        z = (cz + 0.25) * size;
      railway = { x, z };
      for (const dx of [-49, -10.5, 10.5, 49])
        obstacles.push({ x: x + dx, z, rx: 2, rz: 3.3 });
    }
  } else if (biome === "pylonSteppe" || biome === "powerlineHighway") {
    cell.buildings = [];
    if (biome === "pylonSteppe") cell.trees = [];
    pylon = { x: (cx + 0.2) * size, z: (cz + 0.25) * size, height: 28 };
    obstacles.push({ x: pylon.x, z: pylon.z, rx: 3.2, rz: 3.2 });
  }
  if (
    biome === "bridge" ||
    biome === "treeAvenue" ||
    biome === "poppyField" ||
    biome === "mistyCountryRoad"
  )
    cell.buildings = [];
  if (biome === "bridge" || biome === "poppyField") cell.trees = [];
  if (biome === "downtown")
    cell.buildings = cell.buildings.map((b) => ({
      ...b,
      height: b.height * 3.2,
    }));
  if (biome === "townStreet" || biome === "sunsetStreet")
    cell.buildings = cell.buildings.map((b) => ({
      ...b,
      height: b.height * 0.48,
    }));
  if (biome === "treeAvenue") {
    for (let i = 0; i < 5; i++)
      for (const side of [-1, 1])
        cell.trees.push({
          id: `${cx},${cz}:avenue${i}:${side}`,
          x: (cx + 0.5) * size + side * 12,
          z: (cz + (i + 0.5) / 5) * size,
          height: 10 + random(seed, cx, cz, 80 + i) * 4,
        });
  }
  // Revision 1 remains byte-for-byte compatible with 0.1.1 saves. Revision 2
  // adds deterministic use of scenario controls while preserving road IDs.
  if (
    (config?.world?.sandboxSceneryRevision ?? 1) >= 2 &&
    biome !== "classic"
  ) {
    const sc = config?.scenarios ?? {},
      cfg = sc[biome] ?? {};
    const number = (v, fallback) =>
      Number.isFinite(Number(v))
        ? Math.max(0, Math.min(2, Number(v)))
        : fallback;
    let density = null;
    if (biome === "townStreet") density = number(cfg.buildingDensity, 1);
    if (biome === "sunsetStreet") density = number(cfg.houseDensity, 1);
    if (biome === "downtown") density = number(cfg.skyscraperDensity, 1);
    if (biome === "urbanRail") density = number(cfg.towerDensity, 1);
    if (density !== null) {
      cell.buildings = cell.buildings.filter(
        (b, i) => random(seed, cx, cz, 401 + i) < Math.min(1, density),
      );
      if (biome === "downtown")
        cell.buildings = cell.buildings.map((b) => ({
          ...b,
          height: b.height * number(cfg.skyscraperHeight, 1),
        }));
      if (density > 1) {
        let i = 0;
        for (const ax of [0.08, 0.92])
          for (const az of [0.08, 0.92]) {
            const id = i++,
              x = (cx + ax) * size,
              z = (cz + az) * size,
              half = Math.min(size * 0.055, 6);
            if (random(seed, cx, cz, 430 + id) >= density - 1) continue;
            if (
              biome === "urbanRail" &&
              ((cz % 2) + 2) % 2 === 0 &&
              Math.abs(z - (cz + 0.25) * size) < half + 5
            )
              continue;
            const h =
              (biome === "downtown" ? 35 : biome === "urbanRail" ? 20 : 6) +
              random(seed, cx, cz, 450 + id) * (biome === "downtown" ? 32 : 10);
            cell.buildings.push({
              id: `${cx},${cz}:extra${id}`,
              height: h,
              points: [
                [x - half, z - half],
                [x + half, z - half],
                [x + half, z + half],
                [x - half, z + half],
              ],
            });
            cell.trees = cell.trees.filter(
              (t) => Math.hypot(t.x - x, t.z - z) > half + 1,
            );
          }
      }
    }
    if (biome === "treeAvenue") {
      const density = number(cfg.treeDensity, 1),
        scale = number(cfg.treeScale, 1);
      cell.trees = cell.trees.filter(
        (t, i) =>
          !t.id.includes(":avenue") ||
          random(seed, cx, cz, 500 + i) < Math.min(1, density),
      );
      cell.trees = cell.trees.map((t) =>
        t.id.includes(":avenue") ? { ...t, height: t.height * scale } : t,
      );
    }
    if (pylon) {
      const density = number(
        biome === "pylonSteppe" ? cfg.pylonDensity : cfg.powerlineSpanDensity,
        1,
      );
      const gap = density > 0 ? Math.max(1, Math.round(1 / density)) : 0;
      if (!gap || ((cz % gap) + gap) % gap !== 0) {
        pylon = null;
        obstacles.length = 0;
      } else pylon.wireDistance = size * gap;
    }
  }
  const bridge =
    biome === "bridge" ? { x: (cx + 0.5) * size, z: (cz + 0.25) * size } : null;
  if (bridge)
    for (const dx of [-10, 10])
      obstacles.push({ x: bridge.x + dx, z: bridge.z, rx: 0.8, rz: 0.8 });
  return { ...cell, railway, pylon, bridge, biome, floraWeight, obstacles };
}

// This pure query can also validate live scenery changes before replacing the world.
export function scenicPositionBlocked(config, x, z) {
  const size = Math.max(
    80,
    Math.min(300, config.world?.chunkSizeMeters ?? 120),
  );
  const cx = Math.floor(x / size),
    cz = Math.floor(z / size),
    scenery = config.world?.sandboxScenery ?? "classic",
    seed = config.world?.sandboxSeed ?? 2026;
  const own = generateScenicGridCell(seed, cx, cz, size, scenery, config);
  if (own.buildings.some((b) => pointInside(x, z, b.points))) return true;
  if (scenery !== "classic")
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const cell =
          dx === 0 && dz === 0
            ? own
            : generateScenicGridCell(
                seed,
                cx + dx,
                cz + dz,
                size,
                scenery,
                config,
              );
        if (
          cell.obstacles.some(
            (o) => Math.abs(x - o.x) < o.rx && Math.abs(z - o.z) < o.rz,
          )
        )
          return true;
      }
  return false;
}

export function normalizeEdits(raw) {
  if (raw == null) return {};
  if (
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    Object.keys(raw).length > 20000
  )
    throw Error("Cambios del mundo inválidos.");
  const out = {};
  let count = 0;
  for (const [key, entry] of Object.entries(raw)) {
    if (
      !/^-?\d{1,7},-?\d{1,7}$/.test(key) ||
      !entry ||
      !Array.isArray(entry.removed) ||
      !Array.isArray(entry.added)
    )
      throw Error("Sector guardado inválido.");
    const removed = entry.removed.map((id) => {
      if (
        typeof id !== "string" ||
        id.length > 100 ||
        !id.startsWith(key + ":")
      )
        throw Error("Objeto eliminado inválido.");
      return id;
    });
    const added = entry.added.map((t) => {
      if (
        !t ||
        typeof t.id !== "string" ||
        !t.id.startsWith(key + ":") ||
        t.id.length > 100 ||
        ![t.x, t.z, t.height].every(Number.isFinite) ||
        Math.abs(t.x) > 1e6 ||
        Math.abs(t.z) > 1e6 ||
        t.height < 2 ||
        t.height > 25
      )
        throw Error("Árbol guardado inválido.");
      return { id: t.id, x: t.x, z: t.z, height: t.height };
    });
    count += removed.length + added.length;
    if (count > 50000) throw Error("Demasiados cambios guardados.");
    out[key] = { removed: [...new Set(removed)], added };
  }
  return out;
}
export class SandboxWorld {
  constructor(scene, config, edits = {}) {
    this.scene = scene;
    this.size = Math.max(
      80,
      Math.min(300, config.world?.chunkSizeMeters ?? 120),
    );
    this.radius = Math.max(
      1,
      Math.min(3, Math.round(config.world?.sandboxRadius ?? 2)),
    );
    this.seed = (config.world?.sandboxSeed ?? 2026) | 0;
    this.scenery = config.world?.sandboxScenery ?? "classic";
    this.config = config;
    this.scenicAssets = this.scenery === "classic" ? null : new ScenicAssets();
    this.flora = ["cinematic", "poppyField"].includes(this.scenery)
      ? new SpatialPoppyField(scene, config)
      : null;
    this.edits = normalizeEdits(edits);
    this.chunks = new Map();
    this.active = new Map();
    this.lastCell = "";
    this.graph = { nodes: new Map(), edges: [] };
    const empty = {
      settings: { groundSize: 2000 },
      roads: [],
      buildings: [],
      trees: [],
    };
    this.renderer = new FixedWorld(scene, empty, config);
    this.renderer.ground.scale.set(5, 5, 1); // large recentered ground, never defines a traversal boundary
    this.group = this.renderer.group;
    this.renderer.protectedGeometries = new Set(
      this.scenicAssets ? [this.scenicAssets.geoBox1, this.scenicAssets.geoCyl1,
        this.scenicAssets.geoCanopyA, this.scenicAssets.geoCanopyB] : [],
    );
    // Visual-only water sits above the ground and below the road. It does not
    // change the road graph or collision data of revisions 1 and 2.
    this.waterUniforms = { uTime:{value:0}, uCarPos:{value:new THREE.Vector3()}, uFogColor:{value:new THREE.Color(0x718078)}, uFogDensity:{value:0.001}, uSkyZenith:{value:new THREE.Color(0x293b3b)}, uSkyHorizon:{value:new THREE.Color(0x718078)}, uWaterReflection:{value:1} };
    this.waterMaterial = (config.world?.sandboxSceneryRevision ?? 1) >= 4
      ? createBayWaterMaterial(this.waterUniforms)
      : new THREE.MeshStandardMaterial({color:0x263d3b, roughness:0.24, metalness:0.42});
    this.houseMaterial = new THREE.MeshStandardMaterial({color:0x261412, roughness:.9});
    this.roofMaterial = new THREE.MeshStandardMaterial({color:0x161814, roughness:.9});
    this.houseWindowMaterial = new THREE.MeshBasicMaterial({color:0x9b754c});
    this.sunsetWindowMaterial = new THREE.MeshBasicMaterial({color:0x9b754c});
    this.neonMaterial = new THREE.MeshBasicMaterial({color:0xd87944});
    if ((config.world?.sandboxSceneryRevision ?? 1) >= 4) {
      const gain = (v) => Number.isFinite(Number(v)) ? Math.max(0, Math.min(2.5, Number(v))) : 1;
      this.houseWindowMaterial.color.multiplyScalar(gain(config.scenarios?.townStreet?.windowGlow));
      this.neonMaterial.color.multiplyScalar(gain(config.scenarios?.downtown?.neonSignGlow));
    }
    // Shared city-window atlas and warm lamps provide legible streets at night.
    const atlas = document.createElement("canvas");
    atlas.width = 128;
    atlas.height = 128;
    const ctx = atlas.getContext("2d");
    ctx.fillStyle = "#0a1110";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 4; y < 128; y += 14)
      for (let x = 4; x < 128; x += 12) {
        const light = random(this.seed, x, y, 7);
        ctx.fillStyle =
          light > 0.66 ? (light > 0.9 ? "#f4c488" : "#8dbdb1") : "#162321";
        ctx.fillRect(x, y, 6, 7);
      }
    this.windowTexture = new THREE.CanvasTexture(atlas);
    this.windowTexture.colorSpace = THREE.SRGBColorSpace;
    this.windowTexture.wrapS = this.windowTexture.wrapT = THREE.RepeatWrapping;
    this.windowTexture.repeat.set(0.08, 0.08);
    this.windowMaterial = new THREE.MeshStandardMaterial({
      map: this.windowTexture,
      emissiveMap: this.windowTexture,
      emissive: new THREE.Color(0x9ec6a5),
      emissiveIntensity: 0.8,
      roughness: 0.85,
    });
    this.renderer.materials.road.emissive.setHex(0x242523);
    this.renderer.materials.road.emissiveIntensity = 0.35;
    this.lampPoleMaterial = new THREE.MeshStandardMaterial({
      color: 0x30342d,
      roughness: 0.8,
    });
    this.lampBulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffc881 });
    const lightGain = (v) => Number.isFinite(Number(v)) ? Math.max(0, Math.min(2.5, Number(v))) : 1;
    this.scenicLampMaterials = {
      bridge: new THREE.MeshBasicMaterial({color:new THREE.Color(0xffc881).multiplyScalar(lightGain(config.scenarios?.bridge?.streetLampIntensity))}),
      powerlineHighway: new THREE.MeshBasicMaterial({color:new THREE.Color(0xffc881).multiplyScalar(lightGain(config.scenarios?.powerlineHighway?.lampIntensity))}),
      cable: new THREE.MeshBasicMaterial({color:new THREE.Color(0xffc881).multiplyScalar(lightGain(config.scenarios?.bridge?.cableLightIntensity))}),
    };
    const glow = document.createElement("canvas");
    glow.width = 128;
    glow.height = 128;
    const g = glow.getContext("2d"),
      rad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rad.addColorStop(0, "rgba(255,245,195,1)");
    rad.addColorStop(0.16, "rgba(255,155,58,.75)");
    rad.addColorStop(1, "rgba(255,80,0,0)");
    g.fillStyle = rad;
    g.fillRect(0, 0, 128, 128);
    const sign = document.createElement("canvas");
    sign.width = 512;
    sign.height = 256;
    const signCtx = sign.getContext("2d");
    signCtx.fillStyle = "#125c3a";
    signCtx.fillRect(0, 0, 512, 256);
    signCtx.strokeStyle = "#e5f0dc";
    signCtx.lineWidth = 8;
    signCtx.strokeRect(12, 12, 488, 232);
    signCtx.textAlign = "center";
    signCtx.fillStyle = "#eef4e7";
    signCtx.font = "bold 52px sans-serif";
    signCtx.fillText("NORTH", 256, 95);
    signCtx.font = "34px sans-serif";
    signCtx.fillText("CITY  •  2 MILES", 256, 155);
    signCtx.fillText("↑", 256, 220);
    this.signTexture = new THREE.CanvasTexture(sign);
    this.signTexture.colorSpace = THREE.SRGBColorSpace;
    this.signMaterial = new THREE.MeshBasicMaterial({
      map: this.signTexture,
      side: THREE.DoubleSide,
    });
    this.signGeometry = new THREE.PlaneGeometry(7, 3.5);
    this.renderer.protectedGeometries.add(this.signGeometry);
    this.glowTexture = new THREE.CanvasTexture(glow);
    this.glowMaterial = new THREE.SpriteMaterial({
      map: this.glowTexture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.85,
    });
  }
  cell(x) {
    return Math.floor(x / this.size);
  }
  randomForCell(cx, cz, n) {
    return random(this.seed, cx, cz, n);
  }
  biomeState(x, z) {
    return spatialBiomeState(this.config, x, z, this.size);
  }
  generate(cx, cz) {
    return generateScenicGridCell(
      this.seed,
      cx,
      cz,
      this.size,
      this.scenery,
      this.config,
    );
  }
  _load(cx, cz) {
    const key = `${cx},${cz}`,
      generated = this.generate(cx, cz),
      edit = this.edits[key] || { removed: [], added: [] };
    const removed = new Set(edit.removed),
      trees = [
        ...generated.trees.filter((t) => !removed.has(t.id)),
        ...edit.added.filter((t) => !removed.has(t.id)),
      ];
    const graph = buildRoadGraph(generated.roads, this.size);
    const root = new THREE.Group();
    const detailed = this.scenery !== "classic" && (this.config.world?.sandboxSceneryRevision ?? 1) >= 3;
    if (detailed && generated.biome === "bridge") {
      const water = new THREE.Mesh(this.renderer.box, this.waterMaterial);
      water.position.set((cx + .5) * this.size, -.055, (cz + .5) * this.size);
      water.scale.set(this.size, .05, this.size);
      water.userData.scenicWater = true;
      root.add(water);
    }
    for (const edge of graph.edges)
      root.add(this.renderer.build({ data: { type: "road", value: edge } }));
    for (const building of generated.buildings) {
      const mesh = this.renderer.build({data:{type:"building", value:building}});
      const residential = detailed && ["townStreet","sunsetStreet"].includes(generated.biome);
      mesh.children[0].material = residential ? this.houseMaterial : this.windowMaterial;
      root.add(mesh);
      if (detailed) {
        const xs=building.points.map(p=>p[0]), zs=building.points.map(p=>p[1]);
        const minX=Math.min(...xs), maxX=Math.max(...xs), minZ=Math.min(...zs), maxZ=Math.max(...zs);
        const centerX=(minX+maxX)/2, centerZ=(minZ+maxZ)/2;
        const addDetail=(material,x,y,z,sx,sy,sz)=>{
          const part=new THREE.Mesh(this.renderer.box,material);
          part.position.set(x,y,z);part.scale.set(sx,sy,sz);root.add(part);
        };
        if (residential) {
          addDetail(this.roofMaterial,centerX,building.height+.16,centerZ,maxX-minX,.32,maxZ-minZ);
          const glow=generated.biome === 'townStreet' ? Math.max(0,Math.min(2,Number(this.config.scenarios?.townStreet?.windowGlow ?? 1))) : 1;
          if (glow > 0) {
            const y=Math.min(building.height*.62,4), width=Math.min(5,(maxX-minX)*.55);
            const windowMat = (this.config.world?.sandboxSceneryRevision ?? 1) >= 4 && generated.biome === 'sunsetStreet' ? this.sunsetWindowMaterial : this.houseWindowMaterial;
            addDetail(windowMat,centerX,y,minZ-.01,width,1.1,.03);
            addDetail(windowMat,centerX,y,maxZ+.01,width,1.1,.03);
            addDetail(windowMat,minX-.01,y,centerZ,.03,1.1,Math.min(5,(maxZ-minZ)*.55));
            addDetail(windowMat,maxX+.01,y,centerZ,.03,1.1,Math.min(5,(maxZ-minZ)*.55));
          }
        } else if (generated.biome === 'downtown' && Number(this.config.scenarios?.downtown?.neonSignGlow ?? 1)>0) {
          addDetail(this.neonMaterial,centerX,Math.min(6,building.height*.5),minZ-.02,Math.min(8,(maxX-minX)*.65),.18,.05);
        }
      }
    }
    for (const [i, tree] of trees.entries()) {
      if (detailed) {
        const f = {pos:new THREE.Vector3(tree.x,0,tree.z), right:new THREE.Vector3(1,0,0), up:new THREE.Vector3(0,1,0), fwd:new THREE.Vector3(0,0,-1), yaw:0};
        // The collidable trunk stays at the same coordinate as revision 2.
        this.scenicAssets._addTreeCluster(root, f, 1, 0, tree.height / 10, cx * 7369 + cz * 9151 + i * 71, 0.25);
      } else root.add(this.renderer.build({ data: { type: "tree", value: tree } }));
    }
    if (detailed && generated.biome === "mistyCountryRoad") {
      const density = Math.max(0, Math.min(2, Number(this.config.scenarios?.mistyCountryRoad?.propDensity ?? 1) || 0));
      const f = {pos:new THREE.Vector3((cx+.5)*this.size,0,(cz+.32)*this.size), right:new THREE.Vector3(1,0,0), up:new THREE.Vector3(0,1,0), fwd:new THREE.Vector3(0,0,-1), yaw:0};
      if (this.randomForCell(cx,cz,710) < Math.min(1,density)) {
        this.scenicAssets._addRusticBarrier(root, f, -1, 9.5, 6.4);
        this.scenicAssets._addCountrySigns(root, f, 1, 9.5);
      }
      if (this.config.scenarios?.mistyCountryRoad?.silhouettesEnabled !== false && this.randomForCell(cx,cz,711)<.3) {
        const sf = {...f, pos:f.pos.clone().add(new THREE.Vector3(0,0,24))};
        this.scenicAssets._addMistySilhouettes(root, sf, 19);
      }
    }
    const lx = (cx + 0.5) * this.size + 9,
      lz = (cz + 0.5) * this.size + 10;
    const pole = new THREE.Mesh(this.renderer.box, this.lampPoleMaterial);
    pole.position.set(lx, 4, lz);
    pole.scale.set(0.15, 8, 0.15);
    root.add(pole);
    const arm = new THREE.Mesh(this.renderer.box, this.lampPoleMaterial);
    arm.position.set(lx - 1, 8, lz);
    arm.scale.set(2, 0.13, 0.13);
    root.add(arm);
    const bulb = new THREE.Mesh(this.renderer.box, this.lampBulbMaterial);
    bulb.position.set(lx - 2, 7.95, lz);
    bulb.scale.set(0.5, 0.15, 0.35);
    if ((this.config.world?.sandboxSceneryRevision ?? 1) >= 4 && this.scenicLampMaterials[generated.biome]) bulb.material = this.scenicLampMaterials[generated.biome];
    root.add(bulb);
    const halo = new THREE.Sprite(this.glowMaterial);
    halo.position.set(lx - 2, 7.95, lz);
    halo.scale.set(6, 6, 1);
    const lampGain = generated.biome === 'bridge' ? Number(this.config.scenarios?.bridge?.streetLampIntensity ?? 1) : generated.biome === 'powerlineHighway' ? Number(this.config.scenarios?.powerlineHighway?.lampIntensity ?? 1) : 1;
    if ((this.config.world?.sandboxSceneryRevision ?? 1) < 4 || lampGain > 0) root.add(halo);
    if (["poppyField", "mistyCountryRoad"].includes(generated.biome)) {
      root.remove(pole, arm, bulb, halo);
    }
    if (
      [
        "townStreet",
        "sunsetStreet",
        "downtown",
        "urbanRail",
        "bridge",
        "treeAvenue",
        "powerlineHighway",
      ].includes(generated.biome) &&
      cx % 3 === 0 &&
      cz % 3 === 0 &&
      this.config.world?.roadSignsEnabled !== false
    ) {
      const sign = new THREE.Mesh(this.signGeometry, this.signMaterial);
      sign.position.set((cx + 0.5) * this.size + 9, 6, (cz + 0.2) * this.size);
      root.add(sign);
      const support = new THREE.Mesh(this.renderer.box, this.lampPoleMaterial);
      support.position.set(sign.position.x, 2.5, sign.position.z);
      support.scale.set(0.18, 5, 0.18);
      root.add(support);
    }
    if ((this.config.world?.sandboxSceneryRevision ?? 1) < 4 && ["townStreet", "sunsetStreet"].includes(generated.biome)) {
      const x = (cx + 0.5) * this.size + 11,
        z = cz * this.size;
      const utility = new THREE.Mesh(this.renderer.box, this.lampPoleMaterial);
      utility.position.set(x, 4.5, z);
      utility.scale.set(0.18, 9, 0.18);
      root.add(utility);
      this.scenicAssets._addCatenaryWire(
        root,
        new THREE.Vector3(x, 8.8, z),
        new THREE.Vector3(x, 8.8, z + this.size),
        1.4,
      );
    }
    let crossing = null;
    if (generated.railway)
      crossing = this.scenicAssets.rail(
        root,
        generated.railway.x,
        generated.railway.z,
      );
    if (generated.pylon) {
      const p = generated.pylon;
      const anchors = this.scenicAssets._addLatticePylon(
        root,
        new THREE.Vector3(p.x, 0, p.z),
        0,
        p.height,
        "tall",
      );
      for (const anchor of anchors)
        this.scenicAssets._addCatenaryWire(
          root,
          anchor,
          anchor
            .clone()
            .add(new THREE.Vector3(0, 0, p.wireDistance ?? this.size)),
          Math.min(5, (p.wireDistance ?? this.size) * 0.018),
        );
    }
    if (generated.bridge) {
      const { x, z } = generated.bridge,
        box = (px, py, pz, sx, sy, sz, mat = this.scenicAssets.steelMat) => {
          const mesh = new THREE.Mesh(this.scenicAssets.geoBox1, mat);
          mesh.position.set(px, py, pz);
          mesh.scale.set(sx, sy, sz);
          root.add(mesh);
        };
      for (const side of [-1, 1]) {
        box(x + side * 10, 10, z, 1, 20, 1);
        const a = new THREE.Vector3(x + side * 10, 20, z),
          b = new THREE.Vector3(x + side * 10, 20, z + this.size);
        this.scenicAssets._addCatenaryWire(root, a, b, 8);
        // A row of small luminous points makes the cable visible at night.
        for (let i = 0; i <= 6; i++) {
          const t = i / 6,
            orb = new THREE.Mesh(
              this.scenicAssets.geoBox1,
              (this.config.world?.sandboxSceneryRevision ?? 1) >= 4 ? this.scenicLampMaterials.cable : this.lampBulbMaterial,
            );
          orb.position.set(a.x, 20 - 32 * t * (1 - t), z + t * this.size);
          const cableSize = (this.config.world?.sandboxSceneryRevision ?? 1) >= 4 ? Math.max(0, Math.min(2.5, Number(this.config.scenarios?.bridge?.cableLightSize ?? 1))) : 1;
          orb.scale.setScalar(0.25 * cableSize);
          root.add(orb);
        }
      }
      box(x, 19.5, z, 21, 1, 1);
    }
    if (detailed && (this.config.world?.sandboxSceneryRevision ?? 1) >= 4) addSpatialScenicDetails(this, root, generated, cx, cz);
    this.group.add(root);
    this.chunks.set(key, {
      root,
      graph,
      buildings: generated.buildings,
      trees,
      crossing,
      obstacles: generated.obstacles,
      biome: generated.biome,
      floraWeight: generated.floraWeight,
    });
    this.active.set(key, root);
  }
  _unload(key) {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    this.group.remove(chunk.root);
    this.renderer._disposeFeature(chunk.root);
    this.chunks.delete(key);
    this.active.delete(key);
  }
  _graph() {
    const nodes = new Map(),
      edges = [];
    for (const [key, chunk] of this.chunks) {
      for (const [id, n] of chunk.graph.nodes) {
        if (!nodes.has(id)) nodes.set(id, { ...n, edges: [] });
        nodes.get(id).edges.push(...n.edges.map((e) => `${key}/${e}`));
      }
      for (const e of chunk.graph.edges)
        edges.push({ ...e, id: `${key}/${e.id}` });
    }
    this.graph = { nodes, edges };
  }
  update(x, z, force = false) {
    this.renderer.ground.position.x = x;
    this.renderer.ground.position.z = z;
    const cx = this.cell(x),
      cz = this.cell(z),
      key = `${cx},${cz}`;
    if (!force && this.lastCell === key) return;
    this.lastCell = key;
    const needed = new Set();
    for (let dx = -this.radius; dx <= this.radius; dx++)
      for (let dz = -this.radius; dz <= this.radius; dz++) {
        const k = `${cx + dx},${cz + dz}`;
        needed.add(k);
        if (!this.chunks.has(k)) this._load(cx + dx, cz + dz);
      }
    for (const k of this.chunks.keys()) if (!needed.has(k)) this._unload(k);
    this._graph();
    this.flora?.updateCells(this);
  }
  blocked(x, z) {
    const cx = this.cell(x),
      cz = this.cell(z);
    const own = this.chunks.get(`${cx},${cz}`) ?? this.generate(cx, cz);
    if (own.buildings.some((b) => pointInside(x, z, b.points))) return true;
    // Rail supports can overlap a neighbouring cell.
    if (this.scenery !== "classic")
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const c =
            this.chunks.get(`${cx + dx},${cz + dz}`) ??
            this.generate(cx + dx, cz + dz);
          if (
            c.obstacles.some(
              (o) => Math.abs(x - o.x) < o.rx && Math.abs(z - o.z) < o.rz,
            )
          )
            return true;
        }
    return false;
  }
  collisionDepth(x, z, radius = 0) {
    const cx = this.cell(x),
      cz = this.cell(z);
    let depth = 0;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const key = `${cx + dx},${cz + dz}`;
        const loaded = this.chunks.get(key);
        const cell = loaded ?? this.generate(cx + dx, cz + dz);
        const edit = this.edits[key] ?? { removed: [], added: [] };
        const trees = loaded
          ? cell.trees
          : [
              ...cell.trees.filter((t) => !edit.removed.includes(t.id)),
              ...edit.added,
            ];
        for (const b of cell.buildings)
          depth = Math.max(depth, polygonPenetration(x, z, b.points, radius));
        for (const o of cell.obstacles)
          depth = Math.max(
            depth,
            boxPenetration(
              x,
              z,
              { x: o.x, z: o.z, yaw: 0, halfWidth: o.rx, halfLength: o.rz },
              radius,
            ),
          );
        for (const t of trees)
          depth = Math.max(
            depth,
            circlePenetration(x, z, t.x, t.z, 0.3, radius),
          );
      }
    return depth;
  }
  updateEnvironment(env, time, cameraPosition = null) {
    this.waterUniforms.uTime.value = time;
    this.waterUniforms.uSkyHorizon.value.copy(env.skyHorizon);
    if (cameraPosition) this.waterUniforms.uCarPos.value.copy(cameraPosition);
    if (env.fogColor) this.waterUniforms.uFogColor.value.copy(env.fogColor);
    if (env.skyZenith) this.waterUniforms.uSkyZenith.value.copy(env.skyZenith);
    this.waterUniforms.uFogDensity.value = env.fogDensity ?? 0;
    this.waterUniforms.uWaterReflection.value = this.config.backdropPool?.waterReflectionStrength ?? 1;
  }
  updateFrame(time, savedClock = time) {
    for (const chunk of this.chunks.values())
      if (chunk.crossing) {
        const crossing = chunk.crossing;
        let phase;
        if ((this.config.world?.sandboxSceneryRevision ?? 1) >= 3) {
          // A stable per-crossing phase from the saved ambient clock survives
          // chunk recycling and save/load without serializing transient meshes.
          const offset = this.randomForCell(this.cell(crossing.position.x), this.cell(crossing.position.z), 902) * 22;
          phase = (((savedClock + offset) % 22) + 22) % 22;
        } else {
          if (crossing.railStartTime === null) crossing.railStartTime = time;
          phase = (((time - crossing.railStartTime) % 22) + 22) % 22;
        }
        const lateral = -58 + ((phase * 6 + 33) % 132);
        crossing.railTrain.position.x = lateral;
        crossing.railTrain.visible =
          this.config.scenarios?.urbanRail?.trainEnabled !== false &&
          lateral <= 43;
      }
  }
  addTree(x, z) {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(z) ||
      Math.abs(x) > 1e6 ||
      Math.abs(z) > 1e6
    )
      throw Error("Posición inválida.");
    const key = `${this.cell(x)},${this.cell(z)}`,
      entry = (this.edits[key] ??= { removed: [], added: [] });
    const uid =
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    const id = `${key}:added-${uid}`;
    entry.added.push({ id, x, z, height: 7 });
    this._unload(key);
    this.update(x, z, true);
    return id;
  }
  removeNearestTree(x, z) {
    let nearest = null;
    for (const [key, chunk] of this.chunks)
      for (const tree of chunk.trees) {
        const d = Math.hypot(tree.x - x, tree.z - z);
        if (d < 30 && (!nearest || d < nearest.d)) nearest = { key, tree, d };
      }
    if (!nearest) return false;
    const e = (this.edits[nearest.key] ??= { removed: [], added: [] });
    if (e.added.some((t) => t.id === nearest.tree.id))
      e.added = e.added.filter((t) => t.id !== nearest.tree.id);
    else if (!e.removed.includes(nearest.tree.id))
      e.removed.push(nearest.tree.id);
    if (!e.added.length && !e.removed.length) delete this.edits[nearest.key];
    this._unload(nearest.key);
    this.update(x, z, true);
    return true;
  }
  dispose() {
    for (const key of [...this.chunks.keys()]) this._unload(key);
    this.renderer.dispose();
    this.waterMaterial.dispose();
    this.houseMaterial.dispose();
    this.roofMaterial.dispose();
    this.houseWindowMaterial.dispose();
    this.sunsetWindowMaterial.dispose();
    this.neonMaterial.dispose();
    this.windowMaterial.dispose();
    this.windowTexture.dispose();
    this.lampPoleMaterial.dispose();
    this.lampBulbMaterial.dispose();
    Object.values(this.scenicLampMaterials).forEach(material => material.dispose());
    this.glowMaterial.dispose();
    this.glowTexture.dispose();
    this.signTexture.dispose();
    this.signMaterial.dispose();
    this.signGeometry.dispose();
    this.flora?.dispose();
    this.scenicAssets?.dispose();
  }
}
