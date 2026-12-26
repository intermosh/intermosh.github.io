import * as THREE from "three";
import { loadLevel, normalizeLevel } from "./LevelData.js";
import { loadNpcCatalog, normalizeCatalog } from "../npc/NpcCatalog.js";
import { deepMerge, normalizeConfig } from "../config/ConfigSchema.js";
import {
  GameRuntime,
  bindKeyboard,
  bindEditorMessages,
} from "../core/GameRuntime.js";
import {
  createGameServices,
  updateMovementKeys,
} from "../core/GameServices.js";
import { FixedWorld } from "../world/spatial/FixedWorld.js";
import { NukeSequence } from "../world/NukeSequence.js";
import { CinematicSky } from "../world/CinematicSky.js";
import { GraphTraffic } from "../world/spatial/GraphTraffic.js";
import { JunctionSignals } from "../world/spatial/JunctionSignals.js";
import { SpatialNpcSystem } from "../world/spatial/SpatialNpcSystem.js";
import { PlayerSidearm } from "../game/PlayerSidearm.js";
import { walkIntent } from "../game/WalkMotion.js";
import {
  sweptBlocks,
  boxPenetration,
  vehicleSweepBlocked,
} from "../game/Collision.js";
import {
  easeInOutCubic,
  quadBezier,
  doorTransitionAngle,
} from "../game/PlayerTransitions.js";
import {
  advancePowertrain,
  advanceSteering,
  steeringYawRate,
  inDoorRange,
} from "../game/DrivingDynamics.js";
import {
  SandboxWorld,
  GRID_GENERATOR_VERSION,
  scenicPositionBlocked,
} from "../world/spatial/SandboxWorld.js";
import {
  createSaveHandler,
  makeSave,
  applySavedEnvironment,
} from "../save/SaveGame.js";

export async function initFixedGame(initialConfig, worldMode = "fixed") {
  const sandbox = worldMode === "sandbox";
  let config = initialConfig;
  let [level, catalog] = await Promise.all([loadLevel(), loadNpcCatalog()]);
  const runtime = new GameRuntime(config, { far: 4000 });
  const { renderer, scene, cockpitScene, camera, cockpitCamera, pipeline } =
    runtime;
  scene.fog = new THREE.FogExp2(0x1a2821, 0.0015);
  const ambient = new THREE.AmbientLight(0x94b3a0, 1.1),
    sun = new THREE.DirectionalLight(0xaeb9b8, 0.6);
  sun.position.set(3, 10, 2);
  scene.add(ambient, sun);
  const headLamp = new THREE.SpotLight(
      0xffebc7,
      220,
      85,
      Math.PI / 5,
      0.65,
      1.3,
    ),
    headTarget = new THREE.Object3D();
  scene.add(headLamp, headTarget);
  headLamp.target = headTarget;
  const services = createGameServices(runtime, config);
  const { scenario, environment, weather, cockpit, player, audio, music } =
    services;
  const nuke = new NukeSequence(scene, config);
  const sky = new CinematicSky(scene, config);
  const traffic = new GraphTraffic(scene, config);
  const signals = new JunctionSignals(scene, config);
  let world = null;
  let npcSystem = null;
  const sidearm = new PlayerSidearm(cockpitScene, scene);
  let npcStats = { total: 0, friendly: 0, hostile: 0, nearby: 0 };
  let currentFov = config.camera?.fov ?? 54;
  function rebuildMap() {
    const oldEdits = sandbox ? world?.edits : null;
    world?.dispose();
    world = sandbox
      ? new SandboxWorld(scene, config, oldEdits)
      : new FixedWorld(scene, level, config);
    const spawn = spawnPosition();
    world.update(spawn.x, spawn.z, true);
    if (npcSystem) npcSystem.setWorld(world);
  }
  const blocked = (x, z) => world.blocked(x, z);
  function spawnPosition() {
    return sandbox
      ? {
          x:
            Math.max(80, Math.min(300, config.world?.chunkSizeMeters ?? 120)) /
            2,
          z:
            Math.max(80, Math.min(300, config.world?.chunkSizeMeters ?? 120)) *
            0.8,
          heading: 0,
        }
      : level.spawn;
  }
  let car = {
      x: spawnPosition().x,
      z: spawnPosition().z,
      yaw: (spawnPosition().heading * Math.PI) / 180,
      speed: 0,
      steer: 0,
    },
    walk = { x: 0, z: 0, yaw: 0, pitch: 0 },
    mode = "driving",
    exitRequested = false,
    transition = 0,
    startPos = new THREE.Vector3(),
    startQuat = new THREE.Quaternion(),
    time = performance.now() / 1000,
    telemetry = 0,
    totalDistance = 0;
  const input = {
    w: false,
    a: false,
    s: false,
    d: false,
    adsKey: false,
    adsMouse: false,
  };
  function reset() {
    car = {
      x: spawnPosition().x,
      z: spawnPosition().z,
      yaw: (spawnPosition().heading * Math.PI) / 180,
      speed: 0,
      steer: 0,
    };
    mode = "driving";
    exitRequested = false;
    totalDistance = 0;
    nuke.reset();
    traffic.clear();
    npcSystem?.clearAll();
    sidearm.holster();
  }
  function setLevel(v) {
    level = normalizeLevel(v);
    rebuildMap();
    reset();
  }
  rebuildMap();
  npcSystem = new SpatialNpcSystem(scene, world, config, catalog);
  npcSystem.crossingPermission = (crossing) => signals.canStartCrossing(crossing);
  npcSystem.obstructionTest = (x, z, tx, tz) => {
    if (traffic.blocksMotion(x, z, tx, tz, 0.4)) return true;
    const dx = tx - x,
      dz = tz - z,
      len = dx * dx + dz * dz;
    const u = len
      ? THREE.MathUtils.clamp(((car.x - x) * dx + (car.z - z) * dz) / len, 0, 1)
      : 0;
    return Math.hypot(car.x - (x + dx * u), car.z - (z + dz * u)) < 2.2;
  };
  const forward = () =>
    new THREE.Vector3(-Math.sin(car.yaw), 0, -Math.cos(car.yaw));
  const right = () =>
    new THREE.Vector3(Math.cos(car.yaw), 0, -Math.sin(car.yaw));
  function unlockAudio() {
    audio.unlock();
    if (audio.ctx) {
      music.attachAudioContext(audio.ctx);
      music.tryStartPlayback();
    }
  }
  function talkToNearby() {
    if (nuke.ended) return { talked: false };
    unlockAudio();
    const dir = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(camera.quaternion)
      .normalize();
    return npcSystem.tryTalkToNearest(
      camera.position,
      dir,
      mode === "walking" && sidearm.drawn,
      audio,
    );
  }
  function fire() {
    if (
      mode !== "walking" ||
      !sidearm.drawn ||
      nuke.ended ||
      !sidearm.fire(camera.position, camera.quaternion)
    )
      return;
    unlockAudio();
    audio.playSidearmShot();
    const dir = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(camera.quaternion)
      .normalize();
    npcSystem.onWeaponFired(camera.position, camera.position, dir, audio);
  }
  function beginExit() {
    const f = forward(), r = right();
    const doorX = car.x - r.x * 1.5 - f.x * 0.55;
    const doorZ = car.z - r.z * 1.5 - f.z * 0.55;
    if (world.collisionDepth(doorX, doorZ, 0.35) > 0 || traffic.blocksMotion(car.x, car.z, doorX, doorZ, 0.35)) return false;
    car.speed = 0;
    mode = "exiting";
    transition = 0;
    startPos.copy(camera.position);
    startQuat.copy(camera.quaternion);
    return true;
  }
  function handleKey(e, down) {
    let k = updateMovementKeys(input, e, down);
    if (k === "q") input.adsKey = down;
    if (down && !e.repeat && !nuke.ended) {
      unlockAudio();
      if (k === "1" && mode === "walking")
        sidearm.toggle(config.npcAi?.allowPlayerSidearm !== false);
      if (k === "t") talkToNearby();
      if (k === "m") music.nextTrack();
      if (k === "n") music.togglePlayPause();
      if (k === "f" && mode === "driving") {
        if (exitRequested) exitRequested = false;
        else if (Math.abs(car.speed) > 0.08) exitRequested = true;
        else beginExit();
      } else if (k === "f" && mode === "walking") {
        let f = forward(),
          r = right(),
          doorX = car.x - r.x * 1.5 - f.x * 0.55,
          doorZ = car.z - r.z * 1.5 - f.z * 0.55;
        if (inDoorRange(walk, { x: doorX, z: doorZ })) {
          sidearm.holster();
          if (document.pointerLockElement === renderer.domElement)
            document.exitPointerLock?.();
          mode = "entering";
          transition = 0;
          startPos.copy(camera.position);
          startQuat.copy(camera.quaternion);
        }
      }
    }
  }
  bindKeyboard(handleKey, () => {
    input.w =
      input.a =
      input.s =
      input.d =
      input.adsKey =
      input.adsMouse =
        false;
  });
  window.addEventListener("contextmenu", (e) => e.preventDefault());
  renderer.domElement.addEventListener("mousedown", (e) => {
    if (mode !== "walking") return;
    if (e.button === 2) input.adsMouse = true;
    if (e.button === 0 && sidearm.drawn) fire();
    if (document.pointerLockElement !== renderer.domElement) {
      try {
        renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
      } catch {}
    }
  });
  window.addEventListener("mouseup", (e) => {
    if (e.button === 2) input.adsMouse = false;
  });
  window.addEventListener("mousemove", (e) => {
    if (
      mode === "walking" &&
      document.pointerLockElement === renderer.domElement
    ) {
      walk.yaw -= e.movementX * 0.0022;
      walk.pitch = THREE.MathUtils.clamp(
        walk.pitch - e.movementY * 0.0022,
        -1.15,
        1.15,
      );
    }
  });
  const saveHandler = createSaveHandler(
    worldMode,
    () => {
      if (exitRequested) throw Error("Esperá a que el auto termine de detenerse.");
      if (nuke.enabled && nuke.phase !== "countdown" && nuke.phase !== "idle")
        throw Error("No se puede guardar durante el evento nuclear.");
      const snapshotConfig = {
        ...config,
        world: { ...config.world, mode: worldMode },
      };
      return makeSave(
        worldMode,
        snapshotConfig,
        environment,
        { mode, car: { ...car }, walk: { ...walk }, distance: totalDistance },
        sandbox
          ? {
              generatorVersion: GRID_GENERATOR_VERSION,
              edits: world.edits,
              nukeElapsed: nuke.elapsed,
              traffic: traffic.snapshot(),
              spatialNpcs: npcSystem.snapshot(),
            }
          : {
              level,
              nukeElapsed: nuke.elapsed,
              traffic: traffic.snapshot(),
              spatialNpcs: npcSystem.snapshot(),
            },
      );
    },
    (save) => {
      config = save.config;
      if (!sandbox) level = save.level;
      const oldWorld = world;
      world = sandbox
        ? new SandboxWorld(scene, config, save.edits)
        : new FixedWorld(scene, level, config);
      oldWorld.dispose();
      traffic.applyConfig(config);
      signals.applyConfig(config);
      car = { ...save.player.car };
      walk = { ...save.player.walk };
      mode = save.player.mode;
      exitRequested = false;
      totalDistance = save.player.distance;
      transition = 0;
      input.w = input.a = input.s = input.d = false;
      nuke.applyConfig(config);
      sky.applyConfig(config);
      nuke.reset();
      nuke.elapsed = save.nukeElapsed;
      environment.applyConfig(config, false);
      applySavedEnvironment(environment, save.environment);
      scenario.applyConfig(config);
      weather.applyConfig(config);
      cockpit.applyConfig(config);
      runtime.applyConfig(config);
      pipeline.applyConfig(config);
      audio.applyConfig(config);
      music.applyConfig(config);
      world.update(
        mode === "walking" ? walk.x : car.x,
        mode === "walking" ? walk.z : car.z,
        true,
      );
      traffic.restore(save.traffic, world.graph);
      npcSystem.applyConfig(config);
      npcSystem.setWorld(world);
      npcSystem.restore(save.spatialNpcs);
      catalog = npcSystem.catalog;
      sidearm.holster();
    },
  );
  function sendEditResult(ok, message) {
    if (window.parent !== window)
      window.parent.postMessage(
        { type: "NIGHT_DRIVE_WORLD_EDIT_RESULT", ok, message },
        location.origin,
      );
  }
  function message(d) {
    if (!d || typeof d !== "object") return;
    if (d.type === "NIGHT_DRIVE_SAVE_REQUEST") {
      saveHandler(d);
      return;
    }
    if (d.type === "NIGHT_DRIVE_WORLD_EDIT") {
      if (!sandbox) {
        sendEditResult(
          false,
          "La edición rápida está disponible en Sandbox 2D.",
        );
        return;
      }
      const f = forward(),
        r = right(),
        px = mode === "walking" ? walk.x : car.x,
        pz = mode === "walking" ? walk.z : car.z;
      if (d.action === "addTree") {
        world.addTree(px + f.x * 12 + r.x * 12, pz + f.z * 12 + r.z * 12);
        world.update(px, pz, true);
        sendEditResult(
          true,
          "Árbol agregado. Guardá la partida para conservarlo.",
        );
      } else if (d.action === "removeTree") {
        const ok = world.removeNearestTree(px, pz);
        sendEditResult(
          ok,
          ok
            ? "Árbol eliminado. Guardá la partida para conservarlo."
            : "No hay árboles a menos de 30 metros.",
        );
      }
      return;
    }
    if (d.type === "NIGHT_DRIVE_LEVEL" && d.level && !sandbox) {
      try {
        setLevel(d.level);
      } catch (e) {
        console.warn(e.message);
      }
    } else if (d.type === "NIGHT_DRIVE_CONFIG_UPDATE" && d.config) {
      const previous = config;
      try {
        config = normalizeConfig(deepMerge(config, d.config));
      } catch (err) {
        console.warn(err.message);
        return;
      }
      if (
        sandbox &&
        Object.keys(world.edits).length > 0 &&
        (previous.world?.sandboxSeed !== config.world?.sandboxSeed ||
          previous.world?.chunkSizeMeters !== config.world?.chunkSizeMeters)
      ) {
        config = previous;
        if (window.parent !== window)
          window.parent.postMessage(
            {
              type: "NIGHT_DRIVE_CONFIG_REJECT",
              config: {
                ...config,
                world: { ...config.world, mode: worldMode },
              },
              message:
                "Guardá tus cambios y recargá antes de cambiar la semilla o el tamaño de sector.",
            },
            location.origin,
          );
        return;
      }
      const sceneryChanges =
        sandbox &&
        (previous.world?.sandboxScenery !== config.world?.sandboxScenery ||
          previous.world?.sandboxSceneryRevision !==
            config.world?.sandboxSceneryRevision ||
          (config.world?.sandboxScenery !== "classic" &&
            JSON.stringify(previous.scenarios) !==
              JSON.stringify(config.scenarios)));
      if (
        sceneryChanges &&
        [car, ...(mode === "walking" ? [walk] : [])].some(
          (pos) =>
            !scenicPositionBlocked(previous, pos.x, pos.z) &&
            scenicPositionBlocked(config, pos.x, pos.z),
        )
      ) {
        config = previous;
        if (window.parent !== window)
          window.parent.postMessage(
            {
              type: "NIGHT_DRIVE_CONFIG_REJECT",
              config: {
                ...config,
                world: { ...config.world, mode: worldMode },
              },
              message:
                "Ese paisaje colocaría al jugador o al auto dentro de un obstáculo. Movelos antes de cambiarlo.",
            },
            location.origin,
          );
        return;
      }
      if (
        previous.world?.chunkSizeMeters !== config.world?.chunkSizeMeters ||
        previous.world?.chunkRadius !== config.world?.chunkRadius ||
        previous.world?.sandboxRadius !== config.world?.sandboxRadius ||
        previous.world?.sandboxSeed !== config.world?.sandboxSeed ||
        previous.world?.sandboxScenery !== config.world?.sandboxScenery ||
        previous.world?.sandboxSceneryRevision !==
          config.world?.sandboxSceneryRevision ||
        (sandbox &&
          config.world?.sandboxScenery !== "classic" &&
          previous.world?.roadSignsEnabled !==
            config.world?.roadSignsEnabled) ||
        (sandbox &&
          config.world?.sandboxScenery !== "classic" &&
          JSON.stringify(previous.scenarios) !==
            JSON.stringify(config.scenarios))
      ) {
        rebuildMap();
        world.update(
          mode === "walking" ? walk.x : car.x,
          mode === "walking" ? walk.z : car.z,
          true,
        );
      }
      environment.applyConfig(config, false);
      scenario.applyConfig(config);
      if (sandbox) {
        world.config = config;
        world.flora?.applyConfig(config);
      }
      weather.applyConfig(config);
      cockpit.applyConfig(config);
      runtime.applyConfig(config);
      pipeline.applyConfig(config);
      audio.applyConfig(config);
      music.applyConfig(config);
      nuke.applyConfig(config);
      sky.applyConfig(config);
      traffic.applyConfig(config);
      signals.applyConfig(config);
      npcSystem.applyConfig(config);
      if (config.npcAi?.allowPlayerSidearm === false) sidearm.holster();
    } else if (d.type === "NIGHT_DRIVE_RESPAWN") reset();
    else if (d.type === "NIGHT_DRIVE_SPAWN_NPC") {
      const dir = new THREE.Vector3(0, 0, -1)
        .applyQuaternion(camera.quaternion)
        .normalize();
      const result = npcSystem.spawnAt(camera.position, dir, {
        distanceAhead: mode === "walking" ? 6.2 : 14,
        ...(d.options || {}),
      });
      if (window.parent !== window)
        window.parent.postMessage(
          { type: "NIGHT_DRIVE_SPAWN_NPC_RESULT", result },
          location.origin,
        );
    } else if (d.type === "NIGHT_DRIVE_CLEAR_NPCS") npcSystem.clearCustomNpcs();
    else if (d.type === "NIGHT_DRIVE_TALK_NPC") {
      const result = talkToNearby();
      if (window.parent !== window)
        window.parent.postMessage(
          { type: "NIGHT_DRIVE_TALK_RESULT", result },
          location.origin,
        );
    } else if (d.type === "NIGHT_DRIVE_SET_TIME") environment.setHour(d.hour);
    else if (d.type === "NIGHT_DRIVE_KEY")
      handleKey({ key: d.key, repeat: d.repeat }, d.down);
    else if (d.type === "NIGHT_DRIVE_FOCUS") renderer.domElement.focus();
    else if (d.type === "NIGHT_DRIVE_TRIGGER_LIGHTNING")
      weather.triggerLightningNow();
    else if (d.type === "NIGHT_DRIVE_MUSIC_NEXT") { unlockAudio(); music.nextTrack(); }
    else if (d.type === "NIGHT_DRIVE_MUSIC_TOGGLE") { unlockAudio(); music.togglePlayPause(); }
    else if (d.type === "NIGHT_DRIVE_MUSIC_RESCAN") music.discoverTracks(true).then(tracks => {
      if (tracks.length && audio.initialized && audio.ctx) { music.attachAudioContext(audio.ctx); music.tryStartPlayback(); }
    });
  }
  bindEditorMessages(
    (d) => {
      if (d?.catalog) {
        try {
          catalog = normalizeCatalog(d.catalog);
          npcSystem.applyCatalog(catalog);
        } catch (e) {
          console.warn(e);
        }
      } else message(d);
    },
    ["night-drive-level", "night-drive-npc", ...(window.parent === window ? ["night-drive-config"] : [])],
  );
  window.__NIGHT_DRIVE_STATE__ = () => ({
    worldMode,
    mode,
    x: +car.x.toFixed(1),
    z: +car.z.toFixed(1),
    heading: +car.yaw.toFixed(2),
    speed: +car.speed.toFixed(2),
    scenario: sandbox
      ? (world.biomeState(
          mode === "walking" ? walk.x : car.x,
          mode === "walking" ? walk.z : car.z,
        )?.primaryId ?? world.scenery)
      : worldMode,
    sandboxScenery: sandbox ? world.scenery : undefined,
    level: sandbox ? "Ciudad generativa" : level.name,
    roads: sandbox ? world.chunks.size * 2 : level.roads.length,
    buildings: sandbox
      ? [...world.chunks.values()].reduce(
          (sum, c) => sum + c.buildings.length,
          0,
        )
      : level.buildings.length,
    chunks: sandbox ? world.chunks.size : null,
    changedChunks: sandbox ? Object.keys(world.edits).length : 0,
    activeFeatures: world.active.size,
    roadNodes: world.graph.nodes.size,
    roadEdges: world.graph.edges.length,
    chunkSize: world.size,
    npcProfiles: catalog.profiles.map((p) => p.id),
    nukePhase: nuke.phase,
    nukeElapsed: nuke.elapsed,
    nukeEnded: nuke.ended,
    trafficCount: traffic.vehicles.length,
    signalizedJunctions: signals.enabled ? signals.junctions.size : 0,
    npcs: npcStats,
    sidearmDrawn: sidearm.drawn,
    exitRequested,
    adsBlend: sidearm.adsBlend,
    music: music.getStatus(),
  });
  if (window.parent !== window)
    window.parent.postMessage(
      { type: "NIGHT_DRIVE_READY", config },
      location.origin,
    );
  function frame({ now, dt }) {
    time = now;
    if (nuke.ended) {
      exitRequested = false;
      dt = 0;
      input.w = input.a = input.s = input.d = false;
    }
    let f = forward(),
      r = right();
    if (mode === "driving") {
      const power = advancePowertrain(car.speed, input, dt, config, exitRequested);
      car.speed = power.speed;
      car.steer = advanceSteering(car.steer, input, dt, config, exitRequested);
      car.yaw += steeringYawRate(car.steer, car.speed) * dt;
      f = forward();
      r = right();
      let nx = car.x + f.x * car.speed * dt,
        nz = car.z + f.z * car.speed * dt,
        half = sandbox ? 999000 : level.settings.groundSize / 2 - 2;
      if (
        Math.abs(nx) < half &&
        Math.abs(nz) < half &&
        !vehicleSweepBlocked(
          car.x,
          car.z,
          nx,
          nz,
          f.x,
          f.z,
          (x0, z0, x1, z1, radius) =>
            sweptBlocks(x0, z0, x1, z1, radius, (x, z, r) =>
              world.collisionDepth(x, z, r),
            ) || traffic.blocksMotion(x0, z0, x1, z1, radius),
        )
      ) {
        car.x = nx;
        car.z = nz;
        totalDistance += Math.abs(car.speed * dt);
      } else car.speed = 0;
      if (exitRequested && Math.abs(car.speed) <= 0.08) {
        exitRequested = false;
        beginExit();
      }
    } else if (mode === "walking") {
      const intent = walkIntent(walk.yaw, input, document.pointerLockElement === renderer.domElement, dt, 1.7);
      walk.yaw = intent.yaw;
      const nx = walk.x + intent.x * (config.physics?.walkSpeedMps ?? 4.8) * dt;
      const nz = walk.z + intent.z * (config.physics?.walkSpeedMps ?? 4.8) * dt;
      const footprint = {
        x: car.x,
        z: car.z,
        yaw: car.yaw,
        halfWidth: 1.0,
        halfLength: 2.4,
      };
      const half = sandbox ? 999000 : level.settings.groundSize / 2 - 1;
      const blockedMove = (x, z) =>
        Math.abs(x) >= half ||
        Math.abs(z) >= half ||
        sweptBlocks(walk.x, walk.z, x, z, 0.35, (px, pz, r) =>
          world.collisionDepth(px, pz, r),
        ) ||
        sweptBlocks(walk.x, walk.z, x, z, 0.35, (px, pz, r) =>
          boxPenetration(px, pz, footprint, r),
        ) ||
        traffic.blocksMotion(walk.x, walk.z, x, z, 0.35);
      if (!blockedMove(nx, nz)) {
        walk.x = nx;
        walk.z = nz;
      } else {
        // Sliding along walls avoids trapping the player at oblique angles.
        if (!blockedMove(nx, walk.z)) walk.x = nx;
        if (!blockedMove(walk.x, nz)) walk.z = nz;
      }
    } else {
      car.speed = advancePowertrain(car.speed, input, dt, config, true).speed;
      transition = Math.min(
        1,
        transition +
          dt / Math.max(0.1, config.physics?.doorTransitionSeconds ?? 1.15),
      );
      if (transition >= 1) {
        if (mode === "exiting") {
          mode = "walking";
          walk.x = car.x - r.x * 1.5 - f.x * 0.55;
          walk.z = car.z - r.z * 1.5 - f.z * 0.55;
          walk.yaw = car.yaw;
          walk.pitch = 0;
        } else mode = "driving";
      }
    }
    const seat = new THREE.Vector3(
        car.x,
        config.camera?.eyeHeight ?? 1.24,
        car.z,
      ),
      seatQ = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, car.yaw, 0, "YXZ"),
      ),
      standing = new THREE.Vector3(
        car.x - r.x * 1.5 - f.x * 0.55,
        config.physics?.walkEyeHeight ?? 1.66,
        car.z - r.z * 1.5 - f.z * 0.55,
      );
    let opacity = mode === "driving" ? 1 : 0;
    const doorOpenRad = doorTransitionAngle(mode, transition);
    let exteriorVisible = mode === "walking";
    if (mode === "driving") {
      camera.position.copy(seat);
      camera.quaternion.copy(seatQ);
    } else if (mode === "walking") {
      camera.position.set(
        walk.x,
        config.physics?.walkEyeHeight ?? 1.66,
        walk.z,
      );
      camera.quaternion.setFromEuler(
        new THREE.Euler(walk.pitch, walk.yaw, 0, "YXZ"),
      );
    } else {
      const t = easeInOutCubic(transition);
      const threshold = seat
        .clone()
        .addScaledVector(r, -0.82)
        .addScaledVector(f, -0.28);
      if (mode === "exiting")
        quadBezier(startPos, threshold, standing, t, camera.position);
      else if (t < 0.52)
        camera.position.lerpVectors(
          startPos,
          standing,
          easeInOutCubic(t / 0.52),
        );
      else
        quadBezier(
          standing,
          threshold,
          seat,
          easeInOutCubic((t - 0.52) / 0.48),
          camera.position,
        );
      camera.quaternion.copy(startQuat).slerp(seatQ, t);
      opacity =
        mode === "exiting"
          ? 1 - THREE.MathUtils.smoothstep(transition, 0.14, 0.42)
          : THREE.MathUtils.smoothstep(transition, 0.56, 0.86);
      exteriorVisible =
        mode === "exiting" ? transition >= 0.36 : transition < 0.68;
    }
    world.update(
      mode === "walking" ? walk.x : car.x,
      mode === "walking" ? walk.z : car.z,
    );
    world.updateFrame?.(now, environment.weatherElapsedSec);
    let st = scenario.getStateAt(0);
    if (sandbox) {
      const current = world.biomeState(
        mode === "walking" ? walk.x : car.x,
        mode === "walking" ? walk.z : car.z,
      );
      if (current)
        st = scenario._finalizeState(
          current.primaryId,
          current.secondaryId,
          current.blend,
          current.weights,
          0,
        );
    }
    const env = environment.update(dt, st);
    if (sandbox) world.updateEnvironment(env, now, camera.position);
    scene.background = env.skyHorizon.clone().multiplyScalar(0.72);
    scene.fog.color.copy(env.fogColor);
    ambient.intensity = 0.85 + env.daylightFactor * 0.9 + env.duskFactor * 0.4;
    sun.intensity = 0.2 + env.daylightFactor * 0.9;
    let cf = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion),
      cr = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    signals.update(world.graph, camera.position.x, camera.position.z, environment.weatherElapsedSec);
    traffic.update(
      dt,
      world.graph,
      {
        x: mode === "walking" ? walk.x : car.x,
        z: mode === "walking" ? walk.z : car.z,
        vx: mode === "walking" ? 0 : f.x * car.speed,
        vz: mode === "walking" ? 0 : f.z * car.speed,
      },
      env,
      audio,
      signals,
      npcSystem.npcs,
    );
    const nukeState = nuke.update(dt, camera.position, cf, now);
    sky.update(camera.position, env, now, nukeState);
    if (sandbox && world.flora) {
      const carPos = new THREE.Vector3(car.x, 0, car.z),
        carFwd = forward();
      const walkPos = new THREE.Vector3(walk.x, 0, walk.z);
      const moveDir = new THREE.Vector3(
        -Math.sin(walk.yaw),
        0,
        -Math.cos(walk.yaw),
      );
      world.flora.updateAtmosphere(
        camera.position,
        now,
        env,
        { pos: carPos, fwd: carFwd },
        walkPos,
        moveDir,
        mode === "walking",
        nukeState,
      );
    }
    if (nukeState.ended && document.pointerLockElement === renderer.domElement)
      document.exitPointerLock?.();
    const visibleLight = Math.max(0, 1 - nukeState.blackout);
    ambient.intensity =
      (ambient.intensity + nukeState.flashIntensity * 1.45) * visibleLight;
    sun.intensity =
      (sun.intensity + nukeState.flashIntensity * 3.8) * visibleLight;
    scene.fog.color.lerp(
      new THREE.Color(0.045, 0.036, 0.03),
      Math.min(0.95, nukeState.ashDarkness),
    );
    scene.fog.color.multiplyScalar(visibleLight);
    scene.background.multiplyScalar(visibleLight);
    if (nukeState.cameraShake > 0.002) {
      camera.position.addScaledVector(
        cr,
        Math.sin(now * 57.3) * 0.065 * nukeState.cameraShake,
      );
      camera.position.y += Math.cos(now * 63.7) * 0.052 * nukeState.cameraShake;
      camera.rotateZ(Math.sin(now * 44) * 0.022 * nukeState.cameraShake);
    }
    const lightning = weather.update(
      dt,
      camera.position,
      cf,
      cr,
      car.speed,
      env,
    );
    if (lightning.justStruck)
      audio.triggerThunder(lightning.distanceMeters, lightning.thunderVolume);
    headLamp.position.set(car.x + f.x * 2, 1, car.z + f.z * 2);
    headTarget.position.set(car.x + f.x * 30, 0, car.z + f.z * 30);
    headLamp.intensity = 180 * Math.max(0, env.headlightFactor) * visibleLight;
    const state = {
      s: totalDistance,
      latOffset: 0,
      headingOffset: 0,
      speedMps: car.speed,
      speedMph: Math.abs(car.speed) * 2.23694,
      rpm: 1200 + Math.abs(car.speed) * 100,
      reversing: car.speed < 0,
      isBraking: input.s,
      steerNorm: car.steer,
      steerAngleVisual: car.steer,
      laneCenterError: 0,
      pitch: 0,
      roll: 0,
      carGroundPos: new THREE.Vector3(car.x, 0, car.z),
      carRight: r,
      eyePos: seat,
      lookFwd: f,
      roadUp: new THREE.Vector3(0, 1, 0),
      roadRight: r,
    };
    npcStats = npcSystem.update(
      dt,
      0,
      camera.position,
      camera.quaternion,
      state,
      mode === "walking",
      mode === "walking" && sidearm.drawn,
      env,
      now,
      audio,
    );
    const sidearmState = sidearm.update(
      dt,
      mode === "walking" && !nuke.ended,
      input.adsKey || input.adsMouse,
      env,
      now,
      mode === "walking" && (input.w || input.s),
    );
    const targetFov =
      mode === "walking" && sidearm.drawn
        ? THREE.MathUtils.lerp(
            config.camera?.fov ?? 54,
            41,
            sidearmState.adsFactor,
          )
        : (config.camera?.fov ?? 54);
    currentFov += (targetFov - currentFov) * Math.min(1, 11.5 * dt);
    if (Math.abs(camera.fov - currentFov) > 0.02) {
      camera.fov = currentFov;
      cockpitCamera.fov = currentFov;
      camera.updateProjectionMatrix();
      cockpitCamera.updateProjectionMatrix();
    }
    player.update(
      exteriorVisible,
      state.carGroundPos,
      f,
      r,
      doorOpenRad,
      env,
      state.isBraking,
    );
    cockpit.cockpitRoot.visible = opacity > 0;
    cockpit.hudRoot.visible = opacity > 0;
    cockpit.hudRoot.position.copy(seat);
    cockpit.hudRoot.quaternion.copy(seatQ);
    if (opacity > 0)
      cockpit.update(
        dt,
        state,
        env,
        now,
        0,
        opacity,
        nukeState,
        lightning.flash ?? 0,
      );
    cockpitCamera.position.set(0, 0, 0);
    cockpitCamera.quaternion.identity();
    audio.update(
      state.speedMph,
      state.rpm,
      env.rainAmount,
      mode === "walking",
      camera.position.distanceTo(seat),
      mode === "walking" && (st.weights.poppyField ?? 0) > 0.2,
      mode === "walking" && (input.w || input.s),
      nukeState,
    );
    music.update(
      mode === "walking",
      camera.position.distanceTo(seat),
      doorOpenRad,
      nukeState,
    );
    // Keep the sidearm sharp without mutating the user's persistent optics config.
    if (mode === "walking" && sidearm.drawn) {
      const blur = sidearm.getBlurParams();
      pipeline.config = {
        ...config,
        optics: {
          ...config.optics,
          cockpitBlurPasses: blur.passes,
          cockpitBlurSpread: blur.spread,
        },
      };
    } else pipeline.config = config;
    pipeline.render(
      scene,
      camera,
      cockpitScene,
      cockpitCamera,
      env,
      now,
      mode === "walking" && sidearm.drawn ? 1 : opacity,
      opacity,
      nukeState,
    );
    if (window.parent !== window && now - telemetry > 0.3) {
      telemetry = now;
      window.parent.postMessage(
        {
          type: "NIGHT_DRIVE_TELEMETRY",
          telemetry: {
            hour: env.timeOfDay,
            phaseName: env.phaseName,
            weatherName: env.weatherName,
            headlightsOn: env.headlightFactor > 0.25,
            wetness: env.wetness,
            scenarioId: sandbox ? st.primaryId : worldMode,
            nextScenarioId: sandbox ? st.secondaryId : worldMode,
            blend: sandbox ? st.blend : 0,
            distanceM: Math.round(totalDistance),
            playerMode: mode,
            npcTotal: npcStats.total,
            npcFriendly: npcStats.friendly,
            npcHostile: npcStats.hostile,
            buildingsNearby: [...(sandbox ? world.chunks.values() : [])].some(chunk => chunk.buildings.length > 0) || (!sandbox && level.buildings.length > 0),
            musicHasTracks: music.getStatus().hasTracks,
            musicTrack: music.getStatus().currentTrack,
            musicPlaying: music.getStatus().playing,
            nukeEnabled: nukeState.enabled,
            nukePhase: nukeState.phase,
            nukeRemainingSec: nukeState.remainingSec,
            nukeEnded: nukeState.ended,
            lightningEnabled: config.weather?.lightningEnabled !== false,
          },
        },
        location.origin,
      );
    }
  }
  runtime.start(frame);
}
