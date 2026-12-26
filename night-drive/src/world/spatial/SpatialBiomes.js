import { SCENARIO_META } from "../../config/ConfigSchema.js";

export const SPATIAL_SCENARIOS = Object.keys(SCENARIO_META);

// Infinite bands perpendicular to the initial north/south road, continuous in X.
// Unlike the original spline progression this function works on both sides of the origin.
export function spatialBiomeState(config, x, z, size) {
  const scenery = config.world?.sandboxScenery ?? "classic";
  if (scenery === "classic") return null;
  const sc = config.scenarios ?? {};
  let sequence = Array.isArray(sc.sequence)
    ? sc.sequence.filter((id) => SPATIAL_SCENARIOS.includes(id))
    : [];
  if (!sequence.length) sequence = SPATIAL_SCENARIOS.slice();
  const initial = SPATIAL_SCENARIOS.includes(sc.initialScenario)
    ? sc.initialScenario
    : sequence[0];
  const at = sequence.indexOf(initial);
  sequence =
    at < 0
      ? [initial, ...sequence]
      : [...sequence.slice(at), ...sequence.slice(0, at)];
  const weights = Object.fromEntries(SPATIAL_SCENARIOS.map((id) => [id, 0]));
  if (scenery !== "cinematic" || sc.lockCurrentScenario) {
    const id = scenery === "cinematic" ? initial : scenery;
    weights[id] = 1;
    return { primaryId: id, secondaryId: id, blend: 0, weights };
  }
  const length = Math.max(200, Number(sc.biomeLengthMeters) || 780);
  const transition = Math.min(
    length * 0.45,
    Math.max(40, Number(sc.transitionLengthMeters) || 160),
  );
  const s = length * 0.5 + size * 0.8 - z,
    i = Math.floor(s / length),
    local = s - i * length;
  const id = (n) =>
    sequence[((n % sequence.length) + sequence.length) % sequence.length];
  const current = id(i);
  let a = current,
    b = current,
    blend = 0;
  if (local < transition / 2) {
    a = id(i - 1);
    b = current;
    blend = 0.5 + (0.5 * local) / (transition / 2);
  } else if (local > length - transition / 2) {
    a = current;
    b = id(i + 1);
    blend = (0.5 * (local - (length - transition / 2))) / (transition / 2);
  }
  weights[a] += 1 - blend;
  weights[b] += blend;
  const primaryId = blend >= 0.5 ? b : a,
    secondaryId = blend >= 0.5 ? a : b;
  return { primaryId, secondaryId, blend: Math.min(blend, 1 - blend), weights };
}

// Deterministic dithering distributes adjacent sector features through transition zones.
export function chooseCellBiome(state, sample) {
  if (!state) return "classic";
  let cumulative = 0;
  for (const id of SPATIAL_SCENARIOS) {
    cumulative += state.weights[id] || 0;
    if (sample < cumulative) return id;
  }
  return state.primaryId;
}
