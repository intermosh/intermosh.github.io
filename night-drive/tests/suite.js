import * as THREE from "three";
import {
  SandboxWorld,
  generateGridCell,
  generateScenicGridCell,
  scenicPositionBlocked,
  normalizeEdits,
  GRID_GENERATOR_VERSION,
} from "../src/world/spatial/SandboxWorld.js";
import {
  spatialBiomeState,
  SPATIAL_SCENARIOS,
} from "../src/world/spatial/SpatialBiomes.js";
import { makeSave, validateSave } from "../src/save/SaveGame.js";
import {
  boxPenetration,
  polygonPenetration,
  sweptBlocks,
  vehicleSweepBlocked,
} from "../src/game/Collision.js";
import { RoadSpline } from "../src/world/RoadSpline.js";
import { SplineRoadGraph } from "../src/world/spatial/SplineRoadGraph.js";
import { VehicleSpatialIndex } from "../src/world/spatial/VehicleSpatialIndex.js";
import { CarPhysics } from "../src/game/CarPhysics.js";
import { WalkController } from "../src/game/WalkController.js";
import {
  doorTransitionAngle,
  easeInOutCubic,
} from "../src/game/PlayerTransitions.js";
import { advancePowertrain, inDoorRange } from "../src/game/DrivingDynamics.js";
import { walkIntent } from "../src/game/WalkMotion.js";
import { SpatialIndex } from "../src/world/spatial/SpatialIndex.js";
import { buildRoadGraph, getRoadGraphIndex } from "../src/world/spatial/RoadGraph.js";
import { FixedWorld } from "../src/world/spatial/FixedWorld.js";
import { GraphTraffic } from "../src/world/spatial/GraphTraffic.js";
import { TrafficCarFactory } from "../src/world/TrafficCarFactory.js";
import { safeTrafficAdvance, updateTrafficLights, followingSpeed, approachTrafficSpeed } from "../src/world/TrafficBehavior.js";
import { JunctionSignals } from "../src/world/spatial/JunctionSignals.js";
import { SpatialNpcSystem } from "../src/world/spatial/SpatialNpcSystem.js";
import { CinematicSky } from "../src/world/CinematicSky.js";
import { EnvironmentCycle } from "../src/world/EnvironmentCycle.js";
import { ScenarioManager } from "../src/world/ScenarioManager.js";
import { CarMusicPlayer } from "../src/audio/CarMusicPlayer.js";
import { NukeSequence } from "../src/world/NukeSequence.js";
import { normalizeLevel, importOSM } from "../src/level/LevelData.js";
import { normalizeCatalog, DEFAULT_CATALOG } from "../src/npc/NpcCatalog.js";
import { normalizeConfig, deepMerge } from "../src/config/ConfigSchema.js";
const results = [],
  assert = (condition, message = "Assertion failed") => {
    if (!condition) throw Error(message);
  };
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: e.stack });
  }
}
function throws(fn) {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}
const legacy = {
  format: "night-drive-level-v1",
  name: "Test",
  spawn: { x: 0, z: 0, heading: 0 },
  settings: { groundSize: 2000 },
  roads: [
    {
      id: "horizontal",
      width: 12,
      points: [
        [-200, 0],
        [200, 0],
      ],
    },
    {
      id: "vertical",
      width: 12,
      points: [
        [0, -200],
        [0, 200],
      ],
    },
  ],
  buildings: [
    {
      id: "b",
      height: 10,
      points: [
        [20, 20],
        [30, 20],
        [30, 30],
        [20, 30],
      ],
    },
  ],
  trees: [{ x: 600, z: 600, height: 7 }],
};
test("Configuración anterior sin versión migra a v1", () => {
  let c = normalizeConfig({ world: { trafficDensity: 3 } });
  assert(
    c.formatVersion === 1 &&
      c.world.trafficDensity === 3 &&
      c.world.chunkSizeMeters === 120,
  );
});
test("La configuración rechaza parámetros de sectores no numéricos", () => {
  assert(
    throws(() => normalizeConfig({ world: { chunkSizeMeters: "invalid" } })),
  );
});
test("Versiones futuras rechazadas", () => {
  assert(throws(() => normalizeConfig({ formatVersion: 2 })));
  assert(throws(() => normalizeCatalog({ ...DEFAULT_CATALOG, version: 2 })));
  assert(
    throws(() => normalizeLevel({ ...legacy, format: "night-drive-level-v2" })),
  );
});
test("La combinación ignora claves inseguras", () => {
  deepMerge({}, JSON.parse('{"__proto__":{"polluted":true}}'));
  assert(!{}.polluted);
});
test("Índice espacial usa coordenadas negativas y deduplica objetos", () => {
  let s = new SpatialIndex(100);
  s.add("a", [-110, -10, 110, 10], { a: 1 });
  assert(s.query([-100, -5, 100, 5]).length === 1);
  assert(s.query([200, 200, 300, 300]).length === 0);
});
test("Objeto enorme se consulta sin crear millones de celdas", () => {
  let s = new SpatialIndex(10);
  s.add("large", [-10000, -10000, 10000, 10000], {});
  assert(s.overflow.has("large"));
  assert(s.query([0, 0, 1, 1]).length === 1);
});
test("Las calles se convierten en una red con cruce conectado", () => {
  let g = buildRoadGraph(legacy.roads, 120);
  let n = [...g.nodes.values()].find(
    (n) => Math.abs(n.x) < 0.001 && Math.abs(n.z) < 0.001,
  );
  assert(n && n.edges.length === 4, JSON.stringify(n));
  assert(g.edges.every((e) => g.nodes.has(e.from) && g.nodes.has(e.to)));
});
test("Construcción y reciclado 2D; colisión independiente de visibilidad", () => {
  let scene = new THREE.Scene(),
    level = normalizeLevel(legacy),
    world = new FixedWorld(scene, level, {
      world: { chunkSizeMeters: 100, chunkRadius: 1 },
    });
  world.update(0, 0);
  assert(world.active.has("building:0"));
  assert(!world.active.has("tree:0"));
  assert(world.blocked(25, 25));
  assert(!world.blocked(45, 45));
  world.update(600, 600);
  assert(world.active.has("tree:0"));
  assert(!world.active.has("building:0"));
  assert(world.blocked(25, 25));
  world.update(0, 0);
  assert(world.active.has("building:0"));
  world.dispose();
  assert(!scene.children.includes(world.group));
});
test("Importación OSM local mantiene la atribución", () => {
  let osm =
    '<osm><node id="1" lat="-34" lon="-58"/><node id="2" lat="-34.001" lon="-58"/><way id="3"><nd ref="1"/><nd ref="2"/><tag k="highway" v="residential"/></way></osm>';
  let level = importOSM(osm);
  assert(
    level.roads.length === 1 && level.attribution.includes("OpenStreetMap"),
  );
});
test("Los identificadores de NPC se validan", () => {
  assert(normalizeCatalog(DEFAULT_CATALOG).profiles.length > 0);
  assert(
    throws(() =>
      normalizeCatalog({ profiles: [{ id: "same" }, { id: "same" }] }),
    ),
  );
});
test("La generación 2D es reproducible y une carreteras entre sectores", () => {
  const a = generateGridCell(2026, -1, 0, 120),
    again = generateGridCell(2026, -1, 0, 120),
    b = generateGridCell(2026, 0, 0, 120);
  assert(JSON.stringify(a) === JSON.stringify(again));
  assert(
    JSON.stringify(a.roads[0].points[1]) ===
      JSON.stringify(b.roads[0].points[0]),
  );
  assert(
    JSON.stringify(a.buildings) !==
      JSON.stringify(generateGridCell(2027, -1, 0, 120).buildings),
  );
});
test("El mundo 2D descarga sectores y recupera cambios al volver", () => {
  const config = normalizeConfig({
      world: { mode: "sandbox", sandboxRadius: 1 },
    }),
    scene = new THREE.Scene(),
    w = new SandboxWorld(scene, config);
  w.update(60, 60);
  assert(w.chunks.size === 9);
  let id = w.addTree(70, 70);
  assert(w.edits["0,0"].added.some((t) => t.id === id));
  w.update(1200, 1200);
  assert(!w.chunks.has("0,0") && w.chunks.size === 9);
  w.update(60, 60);
  assert(w.chunks.get("0,0").trees.some((t) => t.id === id));
  let node = w.graph.nodes.get("0,60000");
  assert(node && node.edges.length >= 2);
  w.dispose();
  assert(scene.children.length === 0);
});
test("Paisajes 2D deterministas preservan calles y partidas clásicas", () => {
  const legacy = normalizeConfig({ world: { mode: "sandbox" } });
  assert(legacy.world.sandboxScenery === "classic");
  assert(
    throws(() => normalizeConfig({ world: { sandboxScenery: "future" } })),
  );
  for (const mode of ["classic", "urbanRail", "pylonSteppe"])
    for (const [x, z] of [
      [0, 0],
      [-1, -2],
      [1, 0],
    ]) {
      const cell = generateScenicGridCell(2026, x, z, 120, mode);
      assert(
        JSON.stringify(cell) ===
          JSON.stringify(generateScenicGridCell(2026, x, z, 120, mode)),
      );
      assert(
        JSON.stringify(cell.roads) ===
          JSON.stringify(generateGridCell(2026, x, z, 120).roads),
      );
      if (mode === "classic")
        assert(
          JSON.stringify(cell.buildings) ===
            JSON.stringify(generateGridCell(2026, x, z, 120).buildings),
        );
    }
});
test("Viaducto espacial anima tren, conserva paso y recicla recursos", () => {
  const scene = new THREE.Scene(),
    config = normalizeConfig({
      world: { sandboxRadius: 1, sandboxScenery: "urbanRail" },
    }),
    w = new SandboxWorld(scene, config);
  w.update(60, 60);
  const c = w.chunks.get("0,0");
  assert(c.crossing && c.crossing.userData.railCrossing);
  assert(!w.blocked(60, 30) && w.blocked(70.5, 30));
  w.updateFrame(1);
  const x = c.crossing.railTrain.position.x;
  w.updateFrame(2);
  assert(c.crossing.railTrain.position.x !== x);
  config.scenarios.urbanRail.trainEnabled = false;
  w.updateFrame(3);
  assert(!c.crossing.railTrain.visible);
  w.update(500, 500);
  assert(!w.chunks.has("0,0"));
  w.update(60, 60);
  assert(w.chunks.get("0,0").crossing);
  w.dispose();
  assert(!scene.children.length);
});
test("Torres y cables espaciales continuos y colisión", () => {
  const scene = new THREE.Scene(),
    config = normalizeConfig({
      world: { sandboxRadius: 1, sandboxScenery: "pylonSteppe" },
    }),
    w = new SandboxWorld(scene, config);
  w.update(60, 60);
  const c = w.chunks.get("0,0");
  assert(
    c.buildings.length === 0 &&
      c.root.children.some((o) => o.userData.powerPylon),
  );
  assert(w.blocked(24, 30) && !w.blocked(60, 60));
  const next = generateScenicGridCell(2026, 0, 1, 120, "pylonSteppe");
  assert(next.pylon.x === 24 && next.pylon.z === 150);
  w.dispose();
  assert(!scene.children.length);
});
test("Guardado conserva selección espacial sin alterar formato previo", () => {
  const config = normalizeConfig({
    world: { mode: "sandbox", sandboxScenery: "urbanRail" },
  });
  const env = {
    currentHour: 19,
    currentRain: 0,
    currentWetness: 0.2,
    weatherElapsedSec: 0,
  };
  const player = {
    mode: "driving",
    car: { x: 60, z: 60, yaw: 0, speed: 0, steer: 0 },
    walk: { x: 60, z: 60, yaw: 0, pitch: 0 },
    distance: 0,
  };
  const save = makeSave("sandbox", config, env, player, {
    generatorVersion: GRID_GENERATOR_VERSION,
    edits: {},
  });
  assert(
    validateSave(JSON.parse(JSON.stringify(save))).config.world
      .sandboxScenery === "urbanRail",
  );
  delete save.config.world.sandboxScenery;
  assert(validateSave(save).config.world.sandboxScenery === "classic");
});
test("Diez paisajes seleccionables sin alterar la red de calles clásica", () => {
  const size = 120,
    seed = 2026;
  for (const biome of SPATIAL_SCENARIOS) {
    const config = normalizeConfig({ world: { sandboxScenery: biome } });
    assert(spatialBiomeState(config, 60, 96, size).primaryId === biome, biome);
    const cell = generateScenicGridCell(seed, 0, 0, size, biome, config);
    assert(
      JSON.stringify(cell.roads) ===
        JSON.stringify(generateGridCell(seed, 0, 0, size).roads),
      biome,
    );
    assert(
      JSON.stringify(cell) ===
        JSON.stringify(generateScenicGridCell(seed, 0, 0, size, biome, config)),
      biome,
    );
  }
});
test("Cambio de paisaje detecta obstáculos sin crear escena", () => {
  const open = normalizeConfig({ world: { sandboxScenery: "poppyField" } }),
    city = normalizeConfig({ world: { sandboxScenery: "classic" } });
  assert(!scenicPositionBlocked(open, 28, 28));
  assert(scenicPositionBlocked(city, 28, 28));
  assert(!scenicPositionBlocked(city, 60, 60));
});
test("Secuencia 2D mezcla continua en frontera y admite coordenadas negativas", () => {
  const config = normalizeConfig({
    world: { sandboxScenery: "cinematic" },
    scenarios: {
      initialScenario: "bridge",
      lockCurrentScenario: false,
      biomeLengthMeters: 800,
      transitionLengthMeters: 160,
      sequence: ["bridge", "treeAvenue", "poppyField"],
    },
  });
  // First boundary lies at z = spawnZ - half a biome length.
  const boundary = 96 - 400;
  const left = spatialBiomeState(config, 0, boundary + 0.001, 120),
    right = spatialBiomeState(config, 0, boundary - 0.001, 120);
  assert(Math.abs(left.weights.bridge - right.weights.bridge) < 0.001);
  assert(
    Math.abs(left.weights.bridge - 0.5) < 0.001 &&
      Math.abs(left.weights.treeAvenue - 0.5) < 0.001,
  );
  assert(spatialBiomeState(config, 999, 96, 120).primaryId === "bridge");
  const far = spatialBiomeState(config, -200, -50000, 120);
  assert(
    Math.abs(Object.values(far.weights).reduce((a, b) => a + b, 0) - 1) < 1e-9,
  );
  config.scenarios.lockCurrentScenario = true;
  assert(spatialBiomeState(config, 0, -50000, 120).primaryId === "bridge");
});
test("Pradera 2D usa pools acotados y conserva shader interactivo al reciclar", () => {
  const scene = new THREE.Scene(),
    config = normalizeConfig({
      world: { sandboxRadius: 1, sandboxScenery: "poppyField" },
    }),
    w = new SandboxWorld(scene, config);
  w.update(60, 60);
  assert(w.flora.slotKeys.size === 9);
  assert(
    w.flora.grassPool.allocatedBySlot.size === 9 &&
      w.flora.poppyPool.allocatedBySlot.size === 9,
  );
  assert(w.flora.grassMesh.material.vertexShader.includes("uPlayerFootPos"));
  assert(!w.blocked(24, 24));
  w.update(1200, 1200);
  assert(w.flora.slotKeys.size === 9 && !w.flora.slotKeys.has("0,0"));
  w.update(60, 60);
  assert(w.flora.slotKeys.has("0,0"));
  w.dispose();
  assert(scene.children.length === 0);
});
test("Streaming 2D estable durante recorridos largos y en cambios de bioma", () => {
  const scene = new THREE.Scene(),
    config = normalizeConfig({
      world: { sandboxRadius: 1, sandboxScenery: "cinematic" },
    }),
    w = new SandboxWorld(scene, config);
  for (let i = -16; i <= 16; i++) {
    w.update(60, -i * 240);
    assert(w.chunks.size === 9);
    assert(w.graph.edges.length > 0);
    assert(w.flora.slotKeys.size <= 9);
  }
  w.dispose();
  assert(!scene.children.length);
});
test("La partida sandbox conserva cambios y rechaza versiones futuras", () => {
  const config = normalizeConfig({ world: { mode: "sandbox" } }),
    env = {
      currentHour: 19,
      currentRain: 0,
      currentWetness: 0.2,
      weatherElapsedSec: 2,
    };
  const player = {
    mode: "walking",
    car: { x: 60, z: 60, yaw: 0, speed: 0, steer: 0 },
    walk: { x: 61, z: 60, yaw: 1, pitch: 0 },
    distance: 10,
  };
  const edits = {
    "0,0": {
      removed: ["0,0:t1"],
      added: [{ id: "0,0:added-a", x: 65, z: 65, height: 7 }],
    },
  };
  const save = makeSave("sandbox", config, env, player, {
    generatorVersion: GRID_GENERATOR_VERSION,
    edits,
  });
  assert(
    validateSave(JSON.parse(JSON.stringify(save))).edits["0,0"].added.length ===
      1,
  );
  assert(throws(() => validateSave({ ...save, generatorVersion: 999 })));
  assert(throws(() => normalizeEdits({ x: { removed: [], added: [] } })));
});
test("Colisiones comunes consideran orientación y radio de contacto", () => {
  const b = { x: 0, z: 0, yaw: Math.PI / 2, halfWidth: 1, halfLength: 2.4 };
  assert(boxPenetration(2, 0, b, 0) > 0);
  assert(boxPenetration(0, 2, b, 0) === 0);
  const polygon = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ];
  assert(polygonPenetration(2, 2, polygon, 0.35) > 0);
  assert(polygonPenetration(4.2, 2, polygon, 0.35) > 0);
  assert(polygonPenetration(4.5, 2, polygon, 0.35) === 0);
});
test("Barrido impide atravesar obstáculos y permite salir de una superposición", () => {
  const b = { x: 0, z: 0, halfWidth: 0.2, halfLength: 4 };
  const depth = (x, z, r) => boxPenetration(x, z, b, r);
  assert(sweptBlocks(-5, 0, 5, 0, 0.35, depth));
  assert(!sweptBlocks(0, 0, 2, 0, 0.35, depth));
  assert(sweptBlocks(0.4, 0, 0, 0, 0.35, depth));
  assert(!sweptBlocks(-5, 6, 5, 6, 0.35, depth));
});
test("La carrocería extendida detiene el frente antes de tocar una pared", () => {
  const wall = { x: 4, z: 0, halfWidth: 0.2, halfLength: 10 };
  const blocks = (x0, z0, x1, z1, r) =>
    sweptBlocks(x0, z0, x1, z1, r, (x, z, r) => boxPenetration(x, z, wall, r));
  assert(vehicleSweepBlocked(0, 0, 2, 0, 1, 0, blocks));
  assert(!vehicleSweepBlocked(0, 0, 0.5, 0, 1, 0, blocks));
});
test("Colisiones fijas comprueban fachadas y troncos aun fuera de vista", () => {
  const w = new FixedWorld(
    new THREE.Scene(),
    normalizeLevel(legacy),
    normalizeConfig({}),
  );
  assert(w.collisionDepth(19.8, 25, 0.35) > 0);
  assert(w.collisionDepth(18, 25, 0.35) === 0);
  assert(w.collisionDepth(600, 600, 0.35) > 0);
  w.dispose();
});
test("Colisiones de sectores consideran árboles guardados y apoyos", () => {
  const w = new SandboxWorld(
    new THREE.Scene(),
    normalizeConfig({
      world: { sandboxScenery: "urbanRail", sandboxRadius: 1 },
    }),
  );
  w.update(60, 60);
  assert(w.collisionDepth(70.5, 30, 0.35) > 0);
  assert(w.collisionDepth(60, 30, 0.35) === 0);
  w.addTree(75, 75);
  assert(w.collisionDepth(75, 75, 0.35) > 0);
  w.dispose();
});
test("Revisión 2 es explícita, reproducible y respeta la revisión anterior", () => {
  const old = normalizeConfig({ world: { sandboxScenery: "townStreet" } }),
    v2 = normalizeConfig({
      world: { sandboxScenery: "townStreet", sandboxSceneryRevision: 2 },
      scenarios: { townStreet: { buildingDensity: 0 } },
    });
  assert(old.world.sandboxSceneryRevision === 1);
  assert(
    generateScenicGridCell(2026, 0, 0, 120, "townStreet", old).buildings
      .length === 4,
  );
  assert(
    generateScenicGridCell(2026, 0, 0, 120, "townStreet", v2).buildings
      .length === 0,
  );
  assert(
    throws(() => normalizeConfig({ world: { sandboxSceneryRevision: 5 } })),
  );
  const future = normalizeConfig({
    world: { sandboxScenery: "pylonSteppe", sandboxSceneryRevision: 2 },
    scenarios: { pylonSteppe: { pylonDensity: 0.25 } },
  });
  const a = generateScenicGridCell(2026, 0, 0, 120, "pylonSteppe", future);
  const b = generateScenicGridCell(2026, 0, 1, 120, "pylonSteppe", future);
  const c = generateScenicGridCell(2026, 0, 4, 120, "pylonSteppe", future);
  assert(
    a.pylon.wireDistance === 480 && !b.pylon && c.pylon.z === a.pylon.z + 480,
  );
});
test("Animación de puertas común completa y continua", () => {
  for (const mode of ["exiting", "entering"]) {
    assert(
      doorTransitionAngle(mode, 0) === 0 && doorTransitionAngle(mode, 1) === 0,
    );
    assert(Math.abs(doorTransitionAngle(mode, 0.5) - 0.92) < 1e-9);
    for (let i = 0; i < 100; i++)
      assert(
        Math.abs(
          doorTransitionAngle(mode, i / 100) -
            doorTransitionAngle(mode, (i + 1) / 100),
        ) < 0.12,
      );
  }
  assert(
    doorTransitionAngle("walking", 0.5) === 0 &&
      easeInOutCubic(0) === 0 &&
      easeInOutCubic(1) === 1,
  );
});
test("Spline conserva posiciones previas al reciclar y retroceder", () => {
  const config = normalizeConfig({}),
    r = new RoadSpline(config, new ScenarioManager(config));
  const checks = [
    [-400, [0, -0.5455789508911927, 400]],
    [7199.5, [-1404.6512459583832, -4.114798788163288, -6978.195394928808]],
    [10001.3, [-2699.134970260116, 3.771752025517395, -9431.445774568394]],
    [30000, [-19050.509633707872, -3.3588270458692793, -3382.186609863586]],
    [8500, [-2142.4186044985745, 2.8509491534345095, -8047.994682043058]],
    [150000, [-6327.90779566388, -3.841754431603926, -11330.930767569542]],
    [0, [0, 0, 0.0007297130057286605]],
  ];
  for (const [s, expected] of checks) {
    const f = r.getFrameAt(s);
    assert(
      f.pos.distanceTo(new THREE.Vector3(...expected)) < 1e-6,
      `Posición incorrecta en ${s}`,
    );
    r.trimBehind(s);
    assert(r.samples.length < 5000);
  }
});
test("Consultas lejanas no desplazan ventana activa de spline", () => {
  const cfg = normalizeConfig({}),
    r = new RoadSpline(cfg, new ScenarioManager(cfg));
  r.getFrameAt(150000);
  const base = r.baseS,
    count = r.samples.length;
  for (let i = 0; i < 40; i++) r.getFrameAt(i * 512);
  assert(r.baseS === base && r.samples.length === count);
  assert(r.historicalWindows.size <= 32);
  const f = r.getFrameAt(150000);
  assert(
    f.pos.distanceTo(
      new THREE.Vector3(
        -6327.90779566388,
        -3.841754431603926,
        -11330.930767569542,
      ),
    ) < 1e-6,
  );
});
test("Reconstrucción de spline conserva la ruta original tras cambiar parámetros", () => {
  const cfg = normalizeConfig({}),
    r = new RoadSpline(cfg, new ScenarioManager(cfg));
  r.getFrameAt(30000);
  r.applyConfig(
    normalizeConfig({
      world: { curveIntensity: 0.37, elevationIntensity: 0.9 },
    }),
  );
  const f = r.getFrameAt(30000);
  assert(
    f.pos.distanceTo(
      new THREE.Vector3(
        -13845.631799763529,
        -3.0245857130982006,
        -24792.60042096389,
      ),
    ) < 1e-6,
  );
  assert(r.samples.length < 6000);
});
test("Revisión de paisaje se guarda sin modificar partidas anteriores", () => {
  const cfg = normalizeConfig({
      world: {
        mode: "sandbox",
        sandboxScenery: "urbanRail",
        sandboxSceneryRevision: 2,
      },
    }),
    env = {
      currentHour: 19,
      currentRain: 0,
      currentWetness: 0,
      weatherElapsedSec: 0,
    },
    player = {
      mode: "driving",
      car: { x: 60, z: 96, yaw: 0, speed: 0, steer: 0 },
      walk: { x: 60, z: 96, yaw: 0, pitch: 0 },
      distance: 0,
    };
  const save = makeSave("sandbox", cfg, env, player, {
    generatorVersion: GRID_GENERATOR_VERSION,
    edits: {},
  });
  assert(
    validateSave(JSON.parse(JSON.stringify(save))).config.world
      .sandboxSceneryRevision === 2,
  );
  delete save.config.world.sandboxSceneryRevision;
  assert(validateSave(save).config.world.sandboxSceneryRevision === 1);
});
test("Dinámica de conducción compartida y proximidad de puerta", () => {
  let config = normalizeConfig({});
  let result = advancePowertrain(0, { w: true }, 0.05, config);
  assert(result.speed > 0);
  result = advancePowertrain(10, { s: true }, 0.05, config);
  assert(result.speed < 10 && result.isBraking);
  assert(inDoorRange({ x: 0, z: 0 }, { x: 2, z: 0 }));
  assert(!inDoorRange({ x: 0, z: 0 }, { x: 4, z: 0 }));
});
test("Tráfico espacial recorre intersecciones y restaura vehículos", () => {
  const scene = new THREE.Scene();
  const config = normalizeConfig({ world: { trafficDensity: 1 } });
  const graph = buildRoadGraph(
    [
      {
        id: "a",
        width: 12,
        points: [
          [-60, 0],
          [60, 0],
        ],
      },
      {
        id: "b",
        width: 12,
        points: [
          [0, -60],
          [0, 60],
        ],
      },
    ],
    120,
  );
  const traffic = new GraphTraffic(scene, config);
  const edge = graph.edges.find((e) => e.to === "0,0");
  const v = traffic.add({
    edge: edge.id,
    from: edge.from,
    t: 0.99,
    speed: 10,
    target: 10,
    type: "sedan",
    silver: false,
  });
  traffic.update(0.3, graph, { x: 500, z: 500 }, { headlightFactor: 1 }, null);
  assert(v.edge !== edge.id, "El vehículo no tomó una calle conectada");
  const snap = traffic.snapshot();
  traffic.restore(snap, graph);
  assert(
    traffic.vehicles.length === 1 && traffic.vehicles[0].edge === snap[0].edge,
  );
  traffic.dispose();
});
test("Evento nuclear espacial y compatibilidad de partidas antiguas", () => {
  const config = normalizeConfig({
    world: { mode: "sandbox" },
    nuke: { enabled: true, triggerSeconds: 5 },
  });
  const nuke = new NukeSequence(new THREE.Scene(), config);
  const pos = new THREE.Vector3(),
    dir = new THREE.Vector3(0, 0, -1);
  assert(nuke.update(4, pos, dir, 4).phase === "countdown");
  assert(nuke.update(1.1, pos, dir, 5.1).phase !== "countdown");
  const phases = new Set();
  for (let i = 0; i < 2000 && !nuke.ended; i++)
    phases.add(nuke.update(0.1, pos, dir, 5.2 + i * 0.1).phase);
  assert(
    nuke.ended && phases.has("flash") && phases.has("blackout"),
    "El evento no llegó al final",
  );
  const env = {
    currentHour: 19,
    currentRain: 0,
    currentWetness: 0,
    weatherElapsedSec: 0,
  };
  const player = {
    mode: "driving",
    car: { x: 60, z: 60, yaw: 0, speed: 0, steer: 0 },
    walk: { x: 0, z: 0, yaw: 0, pitch: 0 },
    distance: 0,
  };
  const save = makeSave("sandbox", config, env, player, {
    generatorVersion: GRID_GENERATOR_VERSION,
    edits: {},
  });
  assert(save.nukeElapsed === 0 && save.traffic.length === 0);
  assert(throws(() => validateSave({ ...save, nukeElapsed: 5 })));
  assert(throws(() => validateSave({ ...save, traffic: [{ edge: "bad" }] })));
});
test("NPC espaciales: veredas, reacciones y restauración", () => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x111111, 0.001);
  const graph = buildRoadGraph(
    [
      {
        id: "street",
        width: 12,
        points: [
          [0, 0],
          [100, 0],
        ],
      },
    ],
    120,
  );
  const world = { graph, blocked: (x, z) => z > 15 && z < 35 };
  const config = normalizeConfig({
    world: { mode: "fixed" },
    npcAi: { density: 0 },
  });
  const system = new SpatialNpcSystem(scene, world, config, DEFAULT_CATALOG);
  const result = system.spawnAt(
    { x: 10, z: 8 },
    { x: 1, z: 0 },
    { archetype: "local", side: 1, forceAnywhere: true },
  );
  assert(result.ok && system.npcs.length === 1);
  const npc = system.npcs[0];
  assert(Math.abs(npc.pos.z - 8) < 0.01 && npc.track.dx === 1);
  let approved = 0,
    hostile = 0;
  const audio = {
    playNpcApproval: () => approved++,
    playNpcHostile: () => hostile++,
  };
  const player = new THREE.Vector3(npc.pos.x + 1, 1.66, npc.pos.z);
  assert(
    system.tryTalkToNearest(player, new THREE.Vector3(1, 0, 0), false, audio)
      .state === "friendly" && approved === 1,
  );
  assert(
    system.tryTalkToNearest(player, new THREE.Vector3(1, 0, 0), true, audio)
      .state === "hostile" && hostile === 1,
  );
  const snap = system.snapshot();
  system.restore(snap);
  assert(
    system.npcs.length === 1 &&
      system.npcs[0].state === "hostile" &&
      system.customNpcs.length === 1,
  );
  system.clearCustomNpcs();
  assert(system.npcs.length === 0);
});
test("Colisión de tráfico espacial evita atravesar vehículos y permite salir", () => {
  const scene = new THREE.Scene(),
    config = normalizeConfig({ world: { trafficDensity: 0 } });
  const traffic = new GraphTraffic(scene, config);
  const v = traffic.add({
    edge: "e0",
    from: "a",
    t: 0,
    speed: 0,
    target: 10,
    type: "sedan",
    silver: false,
  });
  Object.assign(v, { x: 0, z: 0, yaw: 0, hasPose: true });
  assert(traffic.blocksMotion(0, 10, 0, -10, 1));
  assert(!traffic.blocksMotion(0, 0, 0, 4, 1));
  assert(!traffic.blocksMotion(10, 10, 10, -10, 1));
  traffic.dispose();
});
test("Partidas espaciales preservan NPC y rechazan rutas corruptas", () => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x111111, 0.001);
  const graph = buildRoadGraph(
    [
      {
        id: "street",
        width: 12,
        points: [
          [0, 0],
          [100, 0],
        ],
      },
    ],
    120,
  );
  const world = { graph, blocked: () => false };
  const config = normalizeConfig({
    world: { mode: "sandbox" },
    npcAi: { density: 0 },
  });
  const system = new SpatialNpcSystem(scene, world, config, DEFAULT_CATALOG);
  assert(
    system.spawnAt(
      { x: 10, z: 8 },
      { x: 1, z: 0 },
      { archetype: "local", side: 1, forceAnywhere: true },
    ).ok,
  );
  const env = {
    currentHour: 19,
    currentRain: 0,
    currentWetness: 0,
    weatherElapsedSec: 0,
  };
  const player = {
    mode: "driving",
    car: { x: 60, z: 60, yaw: 0, speed: 0, steer: 0 },
    walk: { x: 0, z: 0, yaw: 0, pitch: 0 },
    distance: 0,
  };
  const save = makeSave("sandbox", config, env, player, {
    generatorVersion: GRID_GENERATOR_VERSION,
    edits: {},
    spatialNpcs: system.snapshot(),
  });
  assert(
    validateSave(JSON.parse(JSON.stringify(save))).spatialNpcs.entities
      .length === 1,
  );
  const invalid = JSON.parse(JSON.stringify(save));
  invalid.spatialNpcs.entities[0].track.dx = 200;
  assert(throws(() => validateSave(invalid)));
  delete save.spatialNpcs;
  assert(validateSave(save).spatialNpcs === null);
});
test("NPC transitan entre calles, esperan vehículos y reanudan cruces guardados", () => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x111111, 0.001);
  const graph = buildRoadGraph(
    [
      {
        id: "horizontal",
        width: 12,
        points: [
          [-60, 0],
          [60, 0],
        ],
      },
      {
        id: "vertical",
        width: 12,
        points: [
          [0, -60],
          [0, 60],
        ],
      },
    ],
    120,
  );
  const world = { graph, blocked: () => false };
  const config = normalizeConfig({
    world: { mode: "sandbox" },
    npcAi: { density: 0 },
  });
  const system = new SpatialNpcSystem(scene, world, config, DEFAULT_CATALOG);
  const edge = graph.edges.find((e) => e.to === "0,0");
  const n = system._make(edge, edge.length - 1, 8, "custom-10", "local", true);
  n.walkDir = 1;
  system.npcs.push(n);
  system.customNpcs.push(n);
  system.postNpcMovement(n, 0.05, 3);
  assert(
    n.crossing && n.sourceEdge !== edge.id,
    "No eligió una calle conectada",
  );
  system.obstructionTest = () => true;
  system.postNpcMovement(n, 0.05, 3);
  assert(n.crossing.progress === 0, "No esperó el tráfico");
  system.obstructionTest = () => false;
  system.postNpcMovement(n, 0.05, 3);
  assert(n.crossing.progress > 0 && n.crossing.progress < 1);
  const env = {
    currentHour: 19,
    currentRain: 0,
    currentWetness: 0,
    weatherElapsedSec: 0,
  };
  const player = {
    mode: "driving",
    car: { x: 60, z: 60, yaw: 0, speed: 0, steer: 0 },
    walk: { x: 0, z: 0, yaw: 0, pitch: 0 },
    distance: 0,
  };
  const save = makeSave("sandbox", config, env, player, {
    generatorVersion: GRID_GENERATOR_VERSION,
    edits: {},
    spatialNpcs: system.snapshot(),
  });
  const restored = validateSave(JSON.parse(JSON.stringify(save)));
  const progress = restored.spatialNpcs.entities[0].crossing.progress;
  system.restore(restored.spatialNpcs);
  const loaded = system.npcs[0];
  assert(loaded.crossing.progress === progress);
  for (let i = 0; i < 300 && loaded.crossing; i++)
    system.postNpcMovement(loaded, 0.05, 3);
  assert(!loaded.crossing, "El cruce no terminó");
  const corrupt = JSON.parse(JSON.stringify(save));
  corrupt.spatialNpcs.entities[0].crossing.toX += 100;
  assert(throws(() => validateSave(corrupt)));
});
test("La simulación de NPC atraviesa una intersección del grafo", () => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x111111, 0.001);
  const graph = buildRoadGraph(
    [
      {
        id: "h",
        width: 12,
        points: [
          [-60, 0],
          [60, 0],
        ],
      },
      {
        id: "v",
        width: 12,
        points: [
          [0, -60],
          [0, 60],
        ],
      },
    ],
    120,
  );
  const world = { graph, blocked: () => false };
  const config = normalizeConfig({
    world: { mode: "fixed" },
    npcAi: { density: 0, walkSpeedMps: 4 },
  });
  const system = new SpatialNpcSystem(scene, world, config, DEFAULT_CATALOG);
  const edge = graph.edges.find((e) => e.to === "0,0");
  const npc = system._make(
    edge,
    edge.length - 2.01,
    8,
    "custom-55",
    "local",
    true,
  );
  npc.walkDir = 1;
  system.npcs.push(npc);
  system.customNpcs.push(npc);
  const cam = new THREE.Vector3(500, 2, 500),
    quat = new THREE.Quaternion(),
    car = {
      s: 0,
      carGroundPos: new THREE.Vector3(1000, 0, 1000),
      speedMph: 0,
      lookFwd: new THREE.Vector3(0, 0, -1),
    };
  const env = { headlightFactor: 0, daylightFactor: 1, duskFactor: 0 };
  for (let i = 0; i < 400; i++)
    system.update(0.05, 0, cam, quat, car, false, false, env, i * 0.05, null);
  assert(npc.junctionCount > 0, "La simulación no cambió de calle");
  assert(Number.isFinite(npc.pos.x) && Number.isFinite(npc.pos.z));
});
test("NPC cruzan la frontera entre sectores sandbox conectados", () => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x111111, 0.001);
  const config = normalizeConfig({
    world: { mode: "sandbox", sandboxRadius: 1, chunkSizeMeters: 120 },
    npcAi: { density: 0 },
  });
  const world = new SandboxWorld(scene, config);
  world.update(60, 60);
  const graph = world.graph,
    node = graph.nodes.get("120000,60000");
  assert(node && node.edges.length === 2);
  const edge = graph.edges.find(
    (e) => e.id.startsWith("0,0/") && (e.to === node.id || e.from === node.id),
  );
  const atEnd = edge.to === node.id,
    system = new SpatialNpcSystem(scene, world, config, DEFAULT_CATALOG);
  const npc = system._make(
    edge,
    atEnd ? edge.length - 1 : 1,
    8,
    "custom-boundary",
    "local",
    true,
  );
  npc.walkDir = atEnd ? 1 : -1;
  system.npcs.push(npc);
  system.customNpcs.push(npc);
  system.postNpcMovement(npc, 0.05, 3);
  assert(
    npc.crossing && npc.sourceEdge.startsWith("1,0/"),
    "No conectó ambos sectores",
  );
  world.dispose();
});
test("Cielo cinematográfico común responde al ambiente y evento nuclear", () => {
  const scene = new THREE.Scene(),
    config = normalizeConfig({});
  const sky = new CinematicSky(scene, config),
    environment = new EnvironmentCycle(config),
    scenarios = new ScenarioManager(config);
  environment.setHour(19);
  const env = environment.update(0, scenarios.getStateAt(0));
  const player = new THREE.Vector3(10, 2, 30);
  sky.update(player, env, 1, {
    flashIntensity: 2,
    ashDarkness: 0.3,
    blackout: 0.5,
    groundZero: new THREE.Vector3(10, 0, -100),
  });
  assert(sky.skyDome.position.distanceTo(player) < 0.001);
  assert(
    sky.skyUniforms.uNukeFlash.value === 2 &&
      sky.skyUniforms.uNukeBlackout.value === 0.5,
  );
  assert(sky.skyUniforms.uSkyHorizon.value.equals(env.skyHorizon));
  sky.dispose();
  assert(!scene.children.includes(sky.skyDome));
});
test("Semáforos 2D: fases, compatibilidad, peatones y recursos", () => {
  const scene = new THREE.Scene();
  assert(normalizeConfig({}).world.trafficSignalsEnabled === false);
  assert(throws(() => normalizeConfig({world:{trafficSignalsEnabled:'yes'}})));
  assert(throws(() => normalizeConfig({world:{trafficSignalCycleSeconds:'invalid'}})));
  assert(normalizeConfig({world:{trafficSignalCycleSeconds:4}}).world.trafficSignalCycleSeconds===16);
  const config = normalizeConfig({ world: {trafficSignalsEnabled: true, trafficSignalCycleSeconds: 30} });
  const graph = buildRoadGraph(legacy.roads);
  const signals = new JunctionSignals(scene, config);
  signals.update(graph, 0, 0, 0);
  const node = graph.nodes.get("0,0");
  assert(node && signals.junctions.has(node.id));
  assert(signals.phase(node) === "z" && signals.canDrive(node, 0, 1));
  assert(!signals.canDrive(node, 1, 0));
  assert(!signals.canStartCrossing({fromX: -7, fromZ: 0, toX: 7, toZ: 0}));
  assert(signals.canStartCrossing({fromX: 0, fromZ: -7, toX: 0, toZ: 7}));
  signals.update(graph, 0, 0, 14);
  assert(signals.phase(node) === "red");
  signals.update(graph, 0, 0, 20);
  assert(signals.phase(node) === "x" && signals.canDrive(node, 1, 0));
  assert(signals.poleMesh.count === 4);
  const partial = buildRoadGraph([{id:'one',width:12,points:[[-100,0],[100,0]]}, {id:'two',width:12,points:[[0,0],[0,100]]}]);
  signals.setGraph(partial);
  assert(signals.junctions.size === 0); // no inferred traffic light at a T-junction
  signals.setGraph(graph);
  signals.applyConfig(normalizeConfig({}));
  signals.update(graph, 0, 0, 20);
  assert(signals.poleMesh.count === 0 && signals.canDrive(node, 0, 1));
  signals.dispose();
  assert(!scene.children.includes(signals.group));
});
test("Semáforo rojo detiene al tráfico sin bocina y permite reanudar", () => {
  const scene = new THREE.Scene();
  const config = normalizeConfig({world: { trafficDensity: 1, trafficSignalsEnabled: true }});
  const graph = buildRoadGraph(legacy.roads), node = graph.nodes.get("0,0");
  const edge = graph.edges.find(e => e.to === node.id && e.a[0] < 0 && e.a[1] === 0);
  assert(edge);
  const signals = new JunctionSignals(scene, config);
  signals.update(graph, 0, 0, 0);
  const traffic = new GraphTraffic(scene, config);
  const v = traffic.add({edge: edge.id, from: edge.from, t: (edge.length - 16) / edge.length, speed: 12, target: 12, type: "sedan", silver: false});
  let horns = 0;
  for(let i=0;i<150;i++) traffic.update(.05, graph, {x:120,z:120}, {headlightFactor:1}, {playTrafficHorn:()=>horns++}, signals);
  assert(v.edge === edge.id && (1-v.t)*edge.length >= 11.99 && v.speed === 0 && horns === 0, JSON.stringify({edge:v.edge,expected:edge.id,remain:(1-v.t)*edge.length,speed:v.speed,horns}));
  signals.update(graph, 0, 0, 20);
  for(let i=0;i<80;i++) traffic.update(.05, graph, {x:120,z:120}, {headlightFactor:1}, null, signals);
  assert(v.edge !== edge.id || (1-v.t)*edge.length < 11.99);
  traffic.dispose(); signals.dispose();
});
test("Peatón espera autorización solo antes de iniciar el cruce", () => {
  const prototype = SpatialNpcSystem.prototype;
  const npc = {track:{}, crossing:{fromX:0,fromZ:0,toX:10,toZ:0,progress:0,targetS:2}, pos:new THREE.Vector3(), yaw:0};
  const ctx = { crossingPermission:()=>false, obstructionTest:()=>false, _lerpAngle:(a,b,t)=>a+(b-a)*t };
  prototype.postNpcMovement.call(ctx,npc,.05,2);
  assert(npc.crossing.progress === 0);
  ctx.crossingPermission = ()=>true;
  prototype.postNpcMovement.call(ctx,npc,.05,2);
  assert(npc.crossing.progress > 0);
  ctx.crossingPermission = ()=>false;
  const before = npc.crossing.progress;
  prototype.postNpcMovement.call(ctx,npc,.05,2);
  assert(npc.crossing.progress > before);
});
test("Tráfico espacial cede ante peatón ya cruzando", () => {
  const scene = new THREE.Scene(), config=normalizeConfig({world:{trafficDensity:1}});
  const graph=buildRoadGraph(legacy.roads), edge=graph.edges.find(e=>e.a[0]<0 && e.to==='0,0');
  const traffic=new GraphTraffic(scene,config);
  const v=traffic.add({edge:edge.id,from:edge.from,t:(edge.length-25)/edge.length,speed:8,target:12,type:'sedan',silver:false});
  traffic.update(0,graph,{x:120,z:120},{headlightFactor:1},null);
  const npc={crossing:{progress:0.5},pos:new THREE.Vector3(v.x+5,0,v.z)};
  traffic.update(.05,graph,{x:120,z:120},{headlightFactor:1},null,null,[npc]);
  assert(v.speed<8);
  traffic.dispose();
});
test("Control común de caminata: giro y paso lateral normalizado", () => {
  const w=walkIntent(0,{w:true,a:true},false,.05,1.7);
  assert(Math.abs(w.yaw-.085)<1e-10 && Math.abs(Math.hypot(w.x,w.z)-1)<1e-10);
  const diagonal=walkIntent(0,{w:true,d:true},true,.05,1.7);
  assert(diagonal.yaw===0 && Math.abs(diagonal.x-Math.SQRT1_2)<1e-10 && Math.abs(diagonal.z+Math.SQRT1_2)<1e-10);
  const idle=walkIntent(0,{},false,.05,1.7);
  assert(idle.x===0 && idle.z===0);
});
test("Revisión visual 3 preserva trazado y colisiones generadas de revisión 2", () => {
  for(const name of ["classic","cinematic",...SPATIAL_SCENARIOS]) {
    const two=normalizeConfig({world:{sandboxScenery:name,sandboxSceneryRevision:2}});
    const three=normalizeConfig({world:{sandboxScenery:name,sandboxSceneryRevision:3}});
    for (const [x,z] of [[0,0],[-2,3],[2,-4]]) {
      const a=generateScenicGridCell(2026,x,z,120,name,two), b=generateScenicGridCell(2026,x,z,120,name,three);
      assert(JSON.stringify(a)===JSON.stringify(b),name+': generación cambió');
    }
  }
});
test("Decorado original compartido: streaming seguro de árboles y agua", () => {
  const scene=new THREE.Scene();
  const config=normalizeConfig({world:{sandboxScenery:'treeAvenue',sandboxSceneryRevision:3,sandboxRadius:1}});
  const w=new SandboxWorld(scene,config);
  let disposed=0; w.scenicAssets.geoCanopyA.addEventListener('dispose',()=>disposed++);
  w.update(60,60); const chunk=w.chunks.get('0,0');
  let crowns=0; chunk.root.traverse(o=>{if(o.geometry===w.scenicAssets.geoCanopyA) crowns++;});
  assert(crowns>0);
  const tree=chunk.trees[0];assert(w.collisionDepth(tree.x,tree.z,.2)>0);
  w.update(500,500);assert(disposed===0);
  w.update(60,60);assert(disposed===0);
  w.dispose();assert(disposed===1);
  const bridge=new SandboxWorld(scene,normalizeConfig({world:{sandboxScenery:'bridge',sandboxSceneryRevision:3,sandboxRadius:1}}));
  bridge.update(60,60);let water=0;bridge.chunks.get('0,0').root.traverse(o=>{if(o.userData.scenicWater)water++;});
  assert(water===1);bridge.dispose();
});
test("Tren espacial v3 conserva fase al reciclar un sector", () => {
  const scene=new THREE.Scene(), config=normalizeConfig({world:{sandboxScenery:'urbanRail',sandboxSceneryRevision:3,sandboxRadius:1}});
  const world=new SandboxWorld(scene,config); world.update(60,60); world.updateFrame(100,42);
  const a=world.chunks.get('0,0').crossing.railTrain.position.x;
  world.update(500,500);world.update(60,60);world.updateFrame(150,42);
  const b=world.chunks.get('0,0').crossing.railTrain.position.x;
  assert(a===b);world.dispose();
});
test("Recorrido espacial largo mantiene streaming acotado en revisión 3", () => {
  const scene=new THREE.Scene();
  const cfg=normalizeConfig({world:{sandboxScenery:'treeAvenue',sandboxSceneryRevision:3,sandboxRadius:1}});
  const w=new SandboxWorld(scene,cfg);
  let last;
  for(let i=0;i<16;i++) {
    const x=60+i*1200, z=60-i*600;
    w.update(x,z);
    assert(w.chunks.size===9 && w.active.size===9);
    assert(w.graph.edges.length>0 && w.graph.nodes.size>0);
    last=w.chunks.get(`${w.cell(x)},${w.cell(z)}`);
    assert(last && last.trees.length>0);
  }
  w.update(60,60);
  const initial=w.chunks.get('0,0').trees;
  assert(JSON.stringify(initial)===JSON.stringify(w.generate(0,0).trees));
  w.dispose();
});
test("Fábrica común libera componentes individuales sin destruir materiales compartidos", () => {
  const factory=new TrafficCarFactory(normalizeConfig({}));
  const a=factory._buildCarMesh('suv',true,true), b=factory._buildCarMesh('sedan',true,false);
  let shared=0, tail=0, wheel=0;
  factory.bodyMatSilver.addEventListener('dispose',()=>shared++);
  a.tailMat.addEventListener('dispose',()=>tail++);
  const wheelGeo=a.root.children.find(o=>o.geometry?.type==='CylinderGeometry').geometry;
  wheelGeo.addEventListener('dispose',()=>wheel++);
  factory.disposeMesh(a.root);
  assert(tail===1 && wheel===1 && shared===0);
  assert(b.root.children.some(o=>o.material===factory.bodyMatDark));
  factory.disposeMesh(b.root);factory.dispose();assert(shared===1);
});
test("Luces comunes distinguen frente, cola y oscuridad", () => {
  const factory=new TrafficCarFactory(normalizeConfig({})), car=factory._buildCarMesh('sedan');
  const config=normalizeConfig({});
  updateTrafficLights(car,{headlightFactor:1},config,false,.05,{x:0,z:-10},0,-1);
  assert(car.headSprites.every(s=>s.visible) && car.tailSprites.every(s=>!s.visible));
  updateTrafficLights(car,{headlightFactor:1},config,true,.05,{x:0,z:10},0,-1);
  assert(car.headSprites.every(s=>!s.visible) && car.tailSprites.every(s=>s.visible));
  updateTrafficLights(car,{headlightFactor:0},config,false,.05,{x:0,z:-10},0,-1);
  assert(car.headSprites.every(s=>!s.visible));
  factory.disposeMesh(car.root);factory.dispose();
});
test("Tráfico comparte barrido de distancia segura", () => {
  assert(safeTrafficAdvance(20,.05,5)>.19 && safeTrafficAdvance(20,.05,5)<.21);
  assert(safeTrafficAdvance(20,.05,4.7)===0);
  assert(safeTrafficAdvance(20,.05,Infinity)===1);
  const scene=new THREE.Scene(), config=normalizeConfig({world:{trafficDensity:1}});
  const graph=buildRoadGraph(legacy.roads),edge=graph.edges.find(e=>e.a[0]<0 && e.to==='0,0');
  const traffic=new GraphTraffic(scene,config);
  const v=traffic.add({edge:edge.id,from:edge.from,t:.2,speed:20,target:20,type:'sedan',silver:false});
  traffic.update(0,graph,{x:120,z:120},{headlightFactor:1},null);
  const player={x:v.x+5,z:v.z};
  for(let i=0;i<40;i++)traffic.update(.05,graph,player,{headlightFactor:1},null);
  assert(v.x <= player.x-4.79);
  traffic.dispose();
});
test("Guardado procedural conserva pintura y acepta partidas anteriores", () => {
  const config=normalizeConfig({world:{mode:'procedural'}});
  const env={currentHour:19,currentRain:0,currentWetness:0,weatherElapsedSec:0};
  const player={mode:'driving',car:{s:0,latOffset:0,headingOffset:0,speedMps:0},walk:{s:0,lat:0,yaw:0,pitch:0}};
  const vehicle={type:'suv',dir:1,brightTails:true,silverBody:true,aiState:'cruise',s:20,laneOffset:2,speedMps:4,baseSpeedMps:5,blockedTime:0,hornCooldown:0,targetLane:2,parkTimer:0};
  const save=makeSave('procedural',config,env,player,{dynamics:{catalog:DEFAULT_CATALOG,npcs:[],vehicles:[vehicle],sectors:[],nukeElapsed:0}});
  assert(validateSave(save).dynamics.vehicles[0].silverBody===true);
  delete save.dynamics.vehicles[0].silverBody;
  assert(validateSave(save).dynamics.vehicles[0].silverBody===false);
  save.dynamics.vehicles[0].silverBody='true';assert(throws(()=>validateSave(save)));
});
test("Política común conserva distancia y adapta velocidad al vehículo de adelante", () => {
  assert(followingSpeed(10,20,100,0)===20);
  assert(followingSpeed(10,20,5,0)===0);
  assert(followingSpeed(10,20,19,8)>0 && followingSpeed(10,20,19,8)<8);
  assert(approachTrafficSpeed(10,0,.05)===9.4);
  assert(approachTrafficSpeed(10,20,.04)===10.1);
});
test("Tráfico 2D persiste espera y bocina, con compatibilidad anterior", () => {
  const cfg=normalizeConfig({world:{mode:'sandbox',trafficDensity:1}}), scene=new THREE.Scene();
  const graph=buildRoadGraph(legacy.roads), edge=graph.edges[0];
  const traffic=new GraphTraffic(scene,cfg);
  traffic.add({edge:edge.id,from:edge.from,t:.3,speed:1,target:9,type:'sedan',silver:false,blocked:6,hornCooldown:3});
  const env={currentHour:19,currentRain:0,currentWetness:0,weatherElapsedSec:0};
  const player={mode:'driving',car:{x:60,z:60,yaw:0,speed:0,steer:0},walk:{x:0,z:0,yaw:0,pitch:0},distance:0};
  const save=makeSave('sandbox',cfg,env,player,{generatorVersion:GRID_GENERATOR_VERSION,edits:{},traffic:traffic.snapshot()});
  const validated=validateSave(save);traffic.restore(validated.traffic,graph);
  assert(traffic.vehicles[0].blocked===6 && traffic.vehicles[0].hornCooldown===3);
  delete save.traffic[0].blocked;delete save.traffic[0].hornCooldown;
  assert(validateSave(save).traffic[0].blocked===0 && validateSave(save).traffic[0].hornCooldown===0);
  save.traffic[0].blocked=-1;assert(throws(()=>validateSave(save)));
  traffic.dispose();
});
test("Índice espacial de vehículos: orientación, altura, salida y renovación", () => {
  const index=new VehicleSpatialIndex(16);
  index.rebuild([{x:10,z:10,y:0,yaw:Math.PI/2},{x:100,z:0,y:12,yaw:0}]);
  assert(index.blocksMotion(0,10,20,10,.35,0));
  assert(!index.blocksMotion(0,5,20,5,.35,0));
  assert(!index.blocksMotion(100,10,100,-10,.35,0));
  assert(index.blocksMotion(100,10,100,-10,.35,12));
  assert(!index.blocksMotion(10,10,10,15,.35,0));
  index.rebuild([]);assert(!index.blocksMotion(0,10,20,10,.35,0));
});
test("Vehículo procedural usa barrido espacial sin alterar coordenadas de partida", () => {
  const cfg=normalizeConfig({}), spline=new RoadSpline(cfg,new ScenarioManager(cfg));
  const physics=new CarPhysics(spline,cfg);physics.s=0;physics.latOffset=0;physics.speedMps=40;
  const f=spline.getFrameAt(0), pos=f.pos.clone().addScaledVector(f.fwd,5);
  const index=new VehicleSpatialIndex();index.rebuild([{x:pos.x,z:pos.z,y:pos.y,yaw:f.yaw}]);
  const before=physics.s;
  physics.update(.05,{w:false,a:false,s:false,d:false},[],{trafficWorld:index});
  assert(Math.abs(physics.s-before)<1e-9 && physics.speedMps===0);
  index.rebuild([]);physics.speedMps=40;
  physics.update(.05,{w:false,a:false,s:false,d:false},[],{trafficWorld:index});
  assert(physics.s>before);
});
test("Vehículos 2D restaurados colisionan antes del primer fotograma", () => {
  const scene=new THREE.Scene(), cfg=normalizeConfig({world:{trafficDensity:1}});
  const graph=buildRoadGraph(legacy.roads),edge=graph.edges[0], t=new GraphTraffic(scene,cfg);
  t.restore([{edge:edge.id,from:edge.from,t:.5,speed:0,target:10,type:'sedan',silver:false}],graph);
  const v=t.vehicles[0];assert(v.hasPose);
  assert(t.blocksMotion(v.x-10,v.z,v.x+10,v.z,.5));
  t.clear();assert(!t.blocksMotion(v.x-10,v.z,v.x+10,v.z,.5));t.dispose();
});
test("Peatón procedural comparte detección espacial de vehículos", () => {
  const cfg=normalizeConfig({}), scenarios=new ScenarioManager(cfg), spline=new RoadSpline(cfg,scenarios);
  const pedestrian=new WalkController(spline,scenarios,cfg);pedestrian.mode='walking';pedestrian.walkS=0;pedestrian.walkLat=0;pedestrian.walkYaw=0;
  pedestrian.walkVel.set(0,0,-4.8);
  const f=spline.getFrameAt(0), obstacle=f.pos.clone().addScaledVector(f.fwd,2.9);
  const index=new VehicleSpatialIndex();index.rebuild([{x:obstacle.x,z:obstacle.z,y:obstacle.y,yaw:f.yaw}]);
  const car={s:-100,latOffset:0,eyePos:new THREE.Vector3(0,1,100),lookFwd:new THREE.Vector3(0,0,-1),roadUp:new THREE.Vector3(0,1,0),carRight:new THREE.Vector3(1,0,0),pitch:0,roll:0,carGroundPos:new THREE.Vector3(0,0,100)};
  pedestrian.update(.05,{w:true},car,[],{trafficWorld:index});
  assert(Math.abs(pedestrian.walkS)<.01);
  index.rebuild([]);pedestrian.update(.05,{w:true},car,[],{trafficWorld:index});
  assert(pedestrian.walkS>.1);
});
test("Índice de vehículos coincide con la comprobación exhaustiva", () => {
  let seed=9837;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const vehicles=Array.from({length:70},()=>({x:(rand()-.5)*300,z:(rand()-.5)*300,y:rand()*8,yaw:rand()*Math.PI*2}));
  const index=new VehicleSpatialIndex(32);index.rebuild(vehicles);
  for(let i=0;i<200;i++) {
    const x0=(rand()-.5)*300,z0=(rand()-.5)*300,x1=x0+(rand()-.5)*25,z1=z0+(rand()-.5)*25,r=.35+rand(),h=rand()*8;
    const brute=vehicles.some(v=>Math.abs(v.y-h)<=3 && sweptBlocks(x0,z0,x1,z1,r,(x,z,rr)=>boxPenetration(x,z,{...v,halfWidth:1,halfLength:2.4},rr)));
    assert(index.blocksMotion(x0,z0,x1,z1,r,h)===brute,'consulta '+i);
  }
});
test("Grafo 2D de la ruta conserva nodos conectados y límites acotados", () => {
  const cfg=normalizeConfig({}), spline=new RoadSpline(cfg,new ScenarioManager(cfg)), adapter=new SplineRoadGraph(spline);
  assert(adapter.update(0));assert(adapter.graph.edges.length>70 && adapter.graph.edges.length<120);
  for(const e of adapter.graph.edges) {
    assert(adapter.graph.nodes.get(e.from).edges.includes(e.id));
    assert(adapter.graph.nodes.get(e.to).edges.includes(e.id));
    assert(Math.abs(e.s1-e.s0-20)<1e-9 && e.length>19.9 && e.width===spline.roadHalfWidth*2);
  }
  const e=adapter.graph.edges.find(e=>e.s0===200), old=e.id;
  assert(!adapter.update(100));assert(adapter.update(130));
  assert(adapter.graph.edges.find(e=>e.s0===200).id===old);
  adapter.update(150000);assert(adapter.graph.edges.length<120);
});
test("Proyección 2D recupera coordenadas del recorrido original", () => {
  const cfg=normalizeConfig({}), spline=new RoadSpline(cfg,new ScenarioManager(cfg)), route=new SplineRoadGraph(spline);
  for(const s of [-399,0,317,1040,7200,30000,150000,2000]) {
    route.update(s);
    for(const lat of [-32,-6,0,6,32]) {
      const frame=spline.getFrameAt(s), pos=frame.pos.clone().addScaledVector(frame.right,lat);
      const p=route.project(pos.x,pos.z,{hintS:s,height:pos.y});
      assert(p && Math.abs(p.s-s)<.05 && Math.abs(p.lat-lat)<.05, JSON.stringify({s,lat,p}));
    }
  }
});
test("Grafo reconstruye trazado tras cambios y rechaza otra altura", () => {
  const cfg=normalizeConfig({}), scenarios=new ScenarioManager(cfg), spline=new RoadSpline(cfg,scenarios), route=new SplineRoadGraph(spline);
  route.update(1000);const old=route.graph.nodes.get('route-node:50').x;
  const newCfg=normalizeConfig({world:{curveIntensity:0}});scenarios.applyConfig(newCfg);spline.applyConfig(newCfg,scenarios);route.invalidate();
  assert(route.update(1000));const node=route.graph.nodes.get('route-node:50');assert(Math.abs(old-node.x)>.1);
  assert(route.project(node.x,node.z,{hintS:1000,height:node.y+20})===null);
  assert(route.project(node.x+10000,node.z,{hintS:1000})===null);
});
test("Índice vial común filtra sin perder tramos y conserva orden", () => {
  const roads=[];
  for(let i=0;i<25;i++) roads.push({id:'r'+i,width:4+(i%10),points:[[i*100-1200,-400],[i*100-1200,400]]});
  const graph=buildRoadGraph(roads,120), idx=getRoadGraphIndex(graph);
  assert(idx===getRoadGraphIndex(graph));
  for(const bounds of [[-20,-20,20,20],[-350,20,350,120],[300,-600,650,600],[2500,2500,2600,2600]]) {
    const expected=graph.edges.filter(e=>{
      const p=e.width/2+2;
      return Math.min(e.a[0],e.b[0])-p<=bounds[2] && Math.max(e.a[0],e.b[0])+p>=bounds[0] && Math.min(e.a[1],e.b[1])-p<=bounds[3] && Math.max(e.a[1],e.b[1])+p>=bounds[1];
    }).map(e=>e.id);
    assert(JSON.stringify(idx.query(bounds).map(e=>e.id))===JSON.stringify(expected));
  }
  assert(idx.byId.get(graph.edges[0].id)===graph.edges[0]);
});
test("Grafo procedural distingue ramas próximas con pista de recorrido", () => {
  const radius=200/(2*Math.PI), spline={minS:-400,roadHalfWidth:8,getFrameAt(s){
    const a=s/radius;
    return {pos:new THREE.Vector3(radius*Math.sin(a),0,radius*(1-Math.cos(a))),fwd:new THREE.Vector3(Math.cos(a),0,Math.sin(a)),right:new THREE.Vector3(-Math.sin(a),0,Math.cos(a))};
  }};
  const route=new SplineRoadGraph(spline);route.update(1100);
  const a=route.project(0,0,{hintS:1000,maxDeltaS:50}), b=route.project(0,0,{hintS:1200,maxDeltaS:50});
  assert(a&&b&&Math.abs(a.s-1000)<.01&&Math.abs(b.s-1200)<.01);
});

test("Revisión 4 conserva topología e identificadores de revisión 3 en diez escenarios", () => {
  for(const name of [...SPATIAL_SCENARIOS,'cinematic','classic']) {
    const a=normalizeConfig({world:{sandboxScenery:name,sandboxSceneryRevision:3}}), b=normalizeConfig({world:{sandboxScenery:name,sandboxSceneryRevision:4}});
    for(const [x,z] of [[0,0],[-1,0],[2,-7],[0,9]])
      assert(JSON.stringify(generateScenicGridCell(2026,x,z,120,name,a))===JSON.stringify(generateScenicGridCell(2026,x,z,120,name,b)),name);
  }
  assert(normalizeConfig({}).world.sandboxSceneryRevision===1);
});
test("Escenarios v4 cargan, reciclan sectores y mantienen ediciones", () => {
  for(const name of SPATIAL_SCENARIOS) {
    const scene=new THREE.Scene(), cfg=normalizeConfig({world:{sandboxScenery:name,sandboxSceneryRevision:4,sandboxRadius:1}}), world=new SandboxWorld(scene,cfg);
    world.update(0,0); assert(world.chunks.size===9,name);
    const id=world.addTree(5,5); assert(world.edits['0,0'].added.some(t=>t.id===id));
    world.update(2000,2000);world.update(0,0);assert(world.chunks.get('0,0').trees.some(t=>t.id===id));
    assert(world.removeNearestTree(5,5)); assert(!world.chunks.get('0,0').trees.some(t=>t.id===id));
    world.updateEnvironment({skyHorizon:new THREE.Color(0xabcdef),daylightFactor:.4},12);assert(world.waterUniforms.uTime.value===12);
    world.dispose(); assert(scene.children.length===0,name);
  }
});
test("Agua v4 comparte shader con procedural y controles de ambiente", () => {
  const scene=new THREE.Scene(), cfg=normalizeConfig({world:{sandboxScenery:'bridge',sandboxSceneryRevision:4,sandboxRadius:1},backdropPool:{waterReflectionStrength:1.7}}), world=new SandboxWorld(scene,cfg);
  world.update(0,0);assert(world.waterMaterial.isShaderMaterial);assert(world.waterMaterial.vertexShader.includes('USE_INSTANCING'));
  for(const name of ['uTime','uCarPos','uFogColor','uFogDensity','uSkyZenith','uSkyHorizon','uWaterReflection']) assert(world.waterMaterial.uniforms[name]?.value !== undefined,name);
  world.updateEnvironment({skyHorizon:new THREE.Color(0xffaacd),daylightFactor:.3},25);
  assert(world.waterUniforms.uWaterReflection.value===1.7 && world.waterUniforms.uSkyHorizon.value.getHex()===0xffaacd);
  world.dispose();
});
test("Postes v4 responden a densidad y la opción sunset controla distancia", () => {
  function lines(name, patch) {
    const scene=new THREE.Scene(),cfg=normalizeConfig({world:{sandboxScenery:name,sandboxSceneryRevision:4,sandboxRadius:1},scenarios:{[name]:patch}}),w=new SandboxWorld(scene,cfg);
    w.update(0,0);let n=0;w.chunks.get('0,0').root.traverse(o=>{if(o.isLine)n++});w.dispose();return n;
  }
  assert(lines('townStreet',{poleDensity:0})===0);assert(lines('townStreet',{poleDensity:1})>0);
  assert(lines('sunsetStreet',{poleSpacingMeters:25})>lines('sunsetStreet',{poleSpacingMeters:80}));
});


test("Luces v4 responden a los parámetros de cada paisaje", () => {
 const scene=new THREE.Scene(), cfg=normalizeConfig({world:{sandboxScenery:'bridge',sandboxSceneryRevision:4,sandboxRadius:1},scenarios:{bridge:{streetLampIntensity:0,cableLightIntensity:0,cableLightSize:0},townStreet:{windowGlow:0},downtown:{neonSignGlow:0}}}),w=new SandboxWorld(scene,cfg);
 w.update(0,0);assert(w.scenicLampMaterials.bridge.color.r===0);assert(w.scenicLampMaterials.cable.color.r===0);assert(w.houseWindowMaterial.color.r===0);assert(w.neonMaterial.color.r===0);w.dispose();
});

test("Configuración rechaza tipos inválidos anidados y conserva datos antiguos", () => {
  for (const bad of [{physics:null},{cockpit:[]},{scenarios:{bridge:null}},{physics:{walkSpeedMps:'no'}},{audio:{enabled:'false'}},{weather:{mode:'snow'}},{scenarios:{sequence:[{}]}}]) assert(throws(()=>normalizeConfig(bad)),JSON.stringify(bad));
  const config=normalizeConfig({world:{trafficDensity:9999},scenarios:{downtown:{urbanTrafficBoost:999}},physics:{walkSpeedMps:'4.8'}});
  assert(config.world.trafficDensity===24 && config.scenarios.downtown.urbanTrafficBoost===3 && config.physics.walkSpeedMps===4.8);
  assert(normalizeConfig({}).world.sandboxSceneryRevision===1);
});
async function testAsync(name, fn) {
  try { await fn(); results.push({name,ok:true}); }
  catch (e) { results.push({name,ok:false,error:e.stack}); }
}
await testAsync("Música: lista alternativa y reescaneo cambian pistas y repetición", async () => {
  const origFetch=window.fetch, origAudio=window.Audio;
  let list=['./primero.mp3'];
  class FakeAudio { constructor(){this.paused=true;this.src='';this.loop=false;} addEventListener(){} pause(){this.paused=true;} play(){this.paused=false;return Promise.resolve();} removeAttribute(n){if(n==='src')this.src='';} load(){} }
  try {
    window.Audio=FakeAudio;
    window.fetch=async url => url.endsWith('playlist.json') ? {ok:true,json:async()=>({tracks:list})} : {ok:true,headers:{get:()=> 'text/html'},text:async()=>'<html>Generic app page</html>'};
    const player=new CarMusicPlayer({}); await player.discoverTracks();
    assert(player.tracks[0]==='./music/primero.mp3' && player.audioEl.loop);
    list=['segundo.mp3','tercero.mp3']; await player.discoverTracks(true);
    assert(player.audioEl.src==='./music/segundo.mp3' && !player.audioEl.loop);
    list=[];await player.discoverTracks(true);assert(!player.hasTracks && player.audioEl.src==='' && player.audioEl.paused);
    list=['vuelta.mp3'];await player.discoverTracks(true);assert(player.audioEl.src==='./music/vuelta.mp3' && player.audioEl.loop);
  } finally {window.fetch=origFetch;window.Audio=origAudio;}
});

window.__TEST_RESULTS__ = results;
document.querySelector("#results").textContent = results
  .map((r) => `${r.ok ? "✓" : "✗"} ${r.name}${r.error ? "\n" + r.error : ""}`)
  .join("\n");
document.querySelector("#results").className = results.every((r) => r.ok)
  ? "ok"
  : "error";
