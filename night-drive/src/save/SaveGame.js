import { normalizeConfig } from "../config/ConfigSchema.js";
import { normalizeLevel } from "../level/LevelData.js";
import { normalizeCatalog } from "../npc/NpcCatalog.js";
import {
  normalizeEdits,
  GRID_GENERATOR_VERSION,
} from "../world/spatial/SandboxWorld.js";

const FORMAT = "night-drive-save-v1",
  LIMIT = 8 * 1024 * 1024;
function numbers(object, keys, max = 1e6) {
  if (!object || typeof object !== "object")
    throw Error("Estado de jugador inválido.");
  const out = {};
  for (const key of keys) {
    const n = object[key];
    if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > max)
      throw Error(`Valor inválido: ${key}.`);
    out[key] = n;
  }
  return out;
}
export function validateSave(raw) {
  if (
    !raw ||
    typeof raw !== "object" ||
    raw.format !== FORMAT ||
    !["procedural", "fixed", "sandbox"].includes(raw.mode)
  )
    throw Error("Formato o modo de partida incompatible.");
  if (JSON.stringify(raw).length > LIMIT)
    throw Error("La partida es demasiado grande.");
  const config = normalizeConfig(raw.config);
  if (config.world.mode !== raw.mode)
    throw Error("El modo de la partida no coincide con su configuración.");
  const env = numbers(
    raw.environment,
    ["hour", "rain", "wetness", "weatherElapsed"],
    1e9,
  );
  if (
    env.hour < 0 ||
    env.hour >= 24 ||
    env.rain < 0 ||
    env.rain > 3 ||
    env.wetness < 0 ||
    env.wetness > 3 ||
    env.weatherElapsed < 0
  )
    throw Error("Ambiente guardado inválido.");
  const p = raw.player;
  if (!p || !["driving", "walking"].includes(p.mode))
    throw Error("Guardá cuando hayas terminado de entrar o salir del auto.");
  const player =
    raw.mode === "procedural"
      ? {
          mode: p.mode,
          car: numbers(
            p.car,
            ["s", "latOffset", "headingOffset", "speedMps"],
            200000,
          ),
          walk: numbers(p.walk, ["s", "lat", "yaw", "pitch"], 200000),
        }
      : {
          mode: p.mode,
          car: numbers(p.car, ["x", "z", "yaw", "speed", "steer"]),
          walk: numbers(p.walk, ["x", "z", "yaw", "pitch"]),
          distance: numbers(p, ["distance"], 1e9).distance,
        };
  if (
    raw.mode === "procedural" &&
    (player.car.s < -400 || player.walk.s < -400)
  )
    throw Error("Posición procedural inválida.");
  const out = {
    format: FORMAT,
    mode: raw.mode,
    savedAt: String(raw.savedAt || "").slice(0, 40),
    config,
    environment: env,
    player,
  };
  if (raw.mode === "procedural") {
    const dyn = raw.dynamics ?? {
      npcs: [],
      sectors: [],
      vehicles: [],
      nukeElapsed: 0,
    };
    if (
      !Array.isArray(dyn.npcs) ||
      dyn.npcs.length > 26 ||
      !Array.isArray(dyn.vehicles) ||
      dyn.vehicles.length > 80 ||
      !Array.isArray(dyn.sectors) ||
      dyn.sectors.length > 100
    )
      throw Error("Entidades guardadas inválidas.");
    const catalog = normalizeCatalog(dyn.catalog);
    const profiles = new Set(catalog.profiles.map((p) => p.id));
    const npcs = dyn.npcs.map((n) => {
      if (
        !n ||
        typeof n.id !== "string" ||
        n.id.length > 80 ||
        !profiles.has(n.archetype) ||
        !["idle", "friendly", "hostile"].includes(n.state) ||
        ![1, -1].includes(n.walkDir) ||
        typeof n.isCustom !== "boolean" ||
        !Number.isInteger(n.sectorIdx)
      )
        throw Error("NPC guardado inválido.");
      const v = numbers(
        n,
        [
          "s",
          "lat",
          "baseLat",
          "yaw",
          "walkPhase",
          "stateTimer",
          "greetTimer",
          "voiceCooldown",
          "hp",
          "hitFlash",
          "threatX",
          "threatY",
          "threatZ",
        ],
        200000,
      );
      if (v.s < -400 || v.hp < 0 || v.hp > 100)
        throw Error("Estado NPC inválido.");
      return {
        id: n.id,
        archetype: n.archetype,
        state: n.state,
        walkDir: n.walkDir,
        isCustom: n.isCustom,
        sectorIdx: n.sectorIdx,
        hostileBehavior: ["retaliate_flee", "confront", "panic"].includes(
          n.hostileBehavior,
        )
          ? n.hostileBehavior
          : null,
        ...v,
      };
    });
    const vehicles = dyn.vehicles.map((v) => {
      if (
        !v ||
        !["sedan", "suv"].includes(v.type) ||
        ![1, -1].includes(v.dir) ||
        typeof v.brightTails !== "boolean" ||
        (v.silverBody !== undefined && typeof v.silverBody !== "boolean") ||
        !["cruise", "avoid", "parked"].includes(v.aiState)
      )
        throw Error("Vehículo guardado inválido.");
      return {
        type: v.type,
        dir: v.dir,
        brightTails: v.brightTails,
        silverBody: v.silverBody ?? false,
        aiState: v.aiState,
        ...numbers(
          v,
          [
            "s",
            "laneOffset",
            "speedMps",
            "baseSpeedMps",
            "blockedTime",
            "hornCooldown",
            "targetLane",
            "parkTimer",
          ],
          200000,
        ),
      };
    });
    if (
      !dyn.sectors.every((v) => Number.isInteger(v) && v >= -10 && v < 100000)
    )
      throw Error("Sectores NPC inválidos.");
    let nukeElapsed = Number(dyn.nukeElapsed);
    if (!Number.isFinite(nukeElapsed) || nukeElapsed < 0 || nukeElapsed > 1e7)
      throw Error("Tiempo nuclear inválido.");
    const trigger = Number(config.nuke?.triggerSeconds ?? 60);
    if (config.nuke?.enabled && nukeElapsed >= trigger)
      throw Error("La partida contiene un evento nuclear en curso.");
    out.dynamics = {
      catalog,
      npcs,
      vehicles,
      sectors: [...new Set(dyn.sectors)],
      nukeElapsed,
    };
  }
  if (raw.mode !== "procedural") {
    const elapsed = raw.nukeElapsed ?? 0;
    if (
      typeof elapsed !== "number" ||
      !Number.isFinite(elapsed) ||
      elapsed < 0 ||
      elapsed > 1e7
    )
      throw Error("Tiempo nuclear inválido.");
    const trigger = Math.max(5, Number(config.nuke?.triggerSeconds ?? 60));
    if (config.nuke?.enabled && elapsed >= trigger)
      throw Error("La partida contiene un evento nuclear en curso.");
    out.nukeElapsed = elapsed;
    if (raw.spatialNpcs == null)
      out.spatialNpcs = null; // Saves made before v0.1.1.
    else {
      const saved = raw.spatialNpcs;
      if (
        !saved ||
        typeof saved !== "object" ||
        !Array.isArray(saved.entities) ||
        saved.entities.length > 26
      )
        throw Error("NPC espaciales inválidos.");
      const catalog = normalizeCatalog(saved.catalog);
      const profiles = new Set(catalog.profiles.map((p) => p.id));
      const ids = new Set();
      const entities = saved.entities.map((n) => {
        if (
          !n ||
          typeof n.id !== "string" ||
          !n.id.length ||
          n.id.length > 100 ||
          ids.has(n.id) ||
          typeof n.sourceEdge !== "string" ||
          n.sourceEdge.length > 100 ||
          !profiles.has(n.archetype) ||
          !["idle", "friendly", "hostile"].includes(n.state) ||
          ![1, -1].includes(n.walkDir) ||
          typeof n.isCustom !== "boolean"
        )
          throw Error("NPC espacial inválido.");
        ids.add(n.id);
        const v = numbers(n, [
          "s",
          "lat",
          "baseLat",
          "yaw",
          "walkPhase",
          "stateTimer",
          "greetTimer",
          "voiceCooldown",
          "hp",
          "hitFlash",
          "threatX",
          "threatY",
          "threatZ",
        ]);
        const track = numbers(n.track, ["ax", "az", "dx", "dz", "length"]);
        const norm = Math.hypot(track.dx, track.dz);
        if (
          track.length < 12 ||
          track.length > 2000 ||
          norm < 0.999 ||
          norm > 1.001 ||
          v.s < 0 ||
          v.s > track.length ||
          Math.abs(v.lat) > 100 ||
          v.hp < 0 ||
          v.hp > 100
        )
          throw Error("Ruta o estado de NPC inválido.");
        let crossing = null;
        if (n.crossing != null) {
          crossing = numbers(n.crossing, [
            "fromX",
            "fromZ",
            "toX",
            "toZ",
            "progress",
            "targetS",
          ]);
          const expectedX =
            track.ax + track.dx * crossing.targetS - track.dz * v.lat;
          const expectedZ =
            track.az + track.dz * crossing.targetS + track.dx * v.lat;
          if (
            crossing.progress < 0 ||
            crossing.progress > 1 ||
            Math.abs(crossing.targetS - v.s) > 0.001 ||
            Math.hypot(crossing.toX - expectedX, crossing.toZ - expectedZ) >
              0.01 ||
            Math.hypot(
              crossing.toX - crossing.fromX,
              crossing.toZ - crossing.fromZ,
            ) > 250
          )
            throw Error("Cruce de NPC inválido.");
        }
        const junctionCount = n.junctionCount ?? 0;
        if (
          !Number.isInteger(junctionCount) ||
          junctionCount < 0 ||
          junctionCount > 10000000
        )
          throw Error("Ruta de NPC inválida.");
        return {
          id: n.id,
          sourceEdge: n.sourceEdge,
          track,
          crossing,
          junctionCount,
          ...v,
          archetype: n.archetype,
          state: n.state,
          walkDir: n.walkDir,
          isCustom: n.isCustom,
          hostileBehavior: ["retaliate_flee", "confront", "panic"].includes(
            n.hostileBehavior,
          )
            ? n.hostileBehavior
            : null,
        };
      });
      out.spatialNpcs = { catalog, entities };
    }
    const traffic = raw.traffic ?? [];
    if (!Array.isArray(traffic) || traffic.length > 24)
      throw Error("Tráfico guardado inválido.");
    out.traffic = traffic.map((v) => {
      if (
        !v ||
        typeof v.edge !== "string" ||
        v.edge.length > 100 ||
        typeof v.from !== "string" ||
        v.from.length > 100 ||
        !["sedan", "suv"].includes(v.type) ||
        typeof v.silver !== "boolean" ||
        ![v.t, v.speed, v.target].every(Number.isFinite) ||
        v.t < 0 ||
        v.t > 1 ||
        v.speed < 0 ||
        v.speed > 100 ||
        v.target < 0 ||
        v.target > 100 ||
        (v.blocked !== undefined && (!Number.isFinite(v.blocked) || v.blocked < 0 || v.blocked > 1e7)) ||
        (v.hornCooldown !== undefined && (!Number.isFinite(v.hornCooldown) || v.hornCooldown < 0 || v.hornCooldown > 1e7))
      )
        throw Error("Vehículo espacial inválido.");
      return {
        edge: v.edge,
        from: v.from,
        t: v.t,
        speed: v.speed,
        target: v.target,
        type: v.type,
        silver: v.silver,
        blocked: v.blocked ?? 0,
        hornCooldown: v.hornCooldown ?? 0,
      };
    });
  }
  if (raw.mode === "fixed") out.level = normalizeLevel(raw.level);
  if (raw.mode === "sandbox") {
    if (raw.generatorVersion !== GRID_GENERATOR_VERSION)
      throw Error("Versión de generador incompatible.");
    out.generatorVersion = GRID_GENERATOR_VERSION;
    out.edits = normalizeEdits(raw.edits);
    const size = Math.max(80, Math.min(300, config.world.chunkSizeMeters));
    for (const [key, entry] of Object.entries(out.edits))
      for (const t of entry.added)
        if (`${Math.floor(t.x / size)},${Math.floor(t.z / size)}` !== key)
          throw Error("Árbol guardado fuera de su sector.");
  }
  return out;
}
export function makeSave(mode, config, environment, player, extra = {}) {
  return validateSave({
    format: FORMAT,
    mode,
    savedAt: new Date().toISOString(),
    config,
    environment: {
      hour: environment.currentHour,
      rain: environment.currentRain,
      wetness: environment.currentWetness,
      weatherElapsed: environment.weatherElapsedSec,
    },
    player,
    ...extra,
  });
}
export function applySavedEnvironment(env, data) {
  env.setHour(data.hour);
  env.currentRain = data.rain;
  env.currentWetness = data.wetness;
  env.weatherElapsedSec = data.weatherElapsed;
}
function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("night-drive-saves", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("slots");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || Error("No se pudo abrir el almacenamiento local."));
    req.onblocked = () =>
      reject(Error("Almacenamiento bloqueado por otra pestaña."));
  });
}
async function transaction(mode, write, value) {
  const database = await db();
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction(
          "slots",
          write ? "readwrite" : "readonly",
        ),
        store = tx.objectStore("slots"),
        req = write ? store.put(value, mode) : store.get(mode);
      let result;
      req.onsuccess = () => {
        result = req.result;
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () =>
        reject(tx.error || Error("Error al acceder a la partida."));
      tx.onabort = () => reject(tx.error || Error("Operación cancelada."));
    });
  } finally {
    database.close();
  }
}
export function createSaveHandler(mode, capture, restore) {
  return async (data) => {
    const action = data.action;
    try {
      let snapshot;
      if (action === "save") {
        snapshot = capture();
        await transaction(mode, true, snapshot);
      } else if (action === "load") {
        snapshot = await transaction(mode, false);
        if (!snapshot) throw Error("No hay partida guardada para este modo.");
        snapshot = validateSave(snapshot);
        if (snapshot.mode !== mode)
          throw Error("La partida pertenece a otro modo.");
        restore(snapshot);
      } else if (action === "export") {
        snapshot = capture();
      } else if (action === "import") {
        snapshot = validateSave(data.snapshot);
        if (snapshot.mode !== mode)
          throw Error(
            `Esta partida corresponde al modo ${snapshot.mode}. Cambiá de modo antes de importarla.`,
          );
        restore(snapshot);
      } else throw Error("Operación desconocida.");
      if (window.parent !== window)
        window.parent.postMessage(
          {
            type: "NIGHT_DRIVE_SAVE_RESULT",
            action,
            ok: true,
            snapshot: action === "export" ? snapshot : undefined,
            config:
              action === "load" || action === "import"
                ? snapshot.config
                : undefined,
          },
          location.origin,
        );
    } catch (e) {
      if (window.parent !== window)
        window.parent.postMessage(
          {
            type: "NIGHT_DRIVE_SAVE_RESULT",
            action,
            ok: false,
            error: e.message,
          },
          location.origin,
        );
      else console.warn("Partida:", e.message);
    }
  };
}
