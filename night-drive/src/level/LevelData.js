export const DEFAULT_LEVEL = {
  format: "night-drive-level-v1",
  name: "Distrito nocturno",
  spawn: { x: 0, z: 35, heading: 0 },
  settings: { groundSize: 1200, buildingHeight: 13, roadWidth: 12 },
  roads: [
    {
      id: "r1",
      width: 12,
      points: [
        [0, 180],
        [0, -180],
      ],
    },
    {
      id: "r2",
      width: 12,
      points: [
        [-180, 0],
        [180, 0],
      ],
    },
    {
      id: "r3",
      width: 10,
      points: [
        [-140, -100],
        [140, -100],
      ],
    },
  ],
  buildings: [],
  trees: [],
  attribution: "",
};
const num = (n, d, min, max) =>
  Number.isFinite(Number(n)) ? Math.min(max, Math.max(min, Number(n))) : d;
export function normalizeLevel(raw) {
  if (!raw || raw.format !== "night-drive-level-v1")
    throw Error("Formato de nivel inválido.");
  const points = (arr, min) => {
    if (!Array.isArray(arr) || arr.length < min)
      throw Error("Geometría incompleta.");
    return arr.map((p) => {
      if (
        !Array.isArray(p) ||
        !Number.isFinite(Number(p[0])) ||
        !Number.isFinite(Number(p[1]))
      )
        throw Error("Coordenadas inválidas.");
      return [num(p[0], 0, -10000, 10000), num(p[1], 0, -10000, 10000)];
    });
  };
  if (
    !Array.isArray(raw.roads) ||
    raw.roads.length > 3000 ||
    !Array.isArray(raw.buildings) ||
    raw.buildings.length > 5000
  )
    throw Error("El nivel contiene demasiados elementos.");
  let vertices = 0;
  const roads = raw.roads.map((r, i) => {
    const pts = points(r.points, 2);
    vertices += pts.length;
    return {
      id: String(r.id || `r${i}`).slice(0, 50),
      width: num(r.width, 12, 3, 32),
      points: pts,
    };
  });
  const buildings = raw.buildings.map((b, i) => {
    const pts = points(b.points, 3);
    vertices += pts.length;
    return {
      id: String(b.id || `b${i}`).slice(0, 50),
      height: num(b.height, 13, 2, 150),
      points: pts,
    };
  });
  if (vertices > 120000)
    throw Error("Demasiados vértices; reducí el área importada.");
  const trees = Array.isArray(raw.trees)
    ? raw.trees
        .slice(0, 5000)
        .map((t) => ({
          x: num(t.x, 0, -10000, 10000),
          z: num(t.z, 0, -10000, 10000),
          height: num(t.height, 7, 2, 25),
        }))
    : [];
  return {
    format: "night-drive-level-v1",
    name: String(raw.name || "Nivel").slice(0, 80),
    spawn: {
      x: num(raw.spawn?.x, 0, -10000, 10000),
      z: num(raw.spawn?.z, 0, -10000, 10000),
      heading: num(raw.spawn?.heading, 0, -360, 360),
    },
    settings: {
      groundSize: num(raw.settings?.groundSize, 1200, 200, 20000),
      buildingHeight: num(raw.settings?.buildingHeight, 13, 3, 100),
      roadWidth: num(raw.settings?.roadWidth, 12, 3, 32),
    },
    roads,
    buildings,
    trees,
    attribution: String(raw.attribution || "").slice(0, 500),
  };
}
export async function loadLevel() {
  try {
    let r = await fetch("./level.json", { cache: "no-store" });
    if (!r.ok) throw Error(`HTTP ${r.status}`);
    return normalizeLevel(await r.json());
  } catch (e) {
    console.warn(
      "No se pudo cargar level.json; se usa el mapa de respaldo:",
      e.message,
    );
    return structuredClone(DEFAULT_LEVEL);
  }
}
export function importOSM(data) {
  let elements;
  if (typeof data === "string") {
    const doc = new DOMParser().parseFromString(data, "text/xml");
    if (
      doc.querySelector("parsererror") ||
      doc.documentElement.nodeName !== "osm"
    )
      throw Error("Archivo OSM XML inválido.");
    elements = [];
    for (const n of doc.querySelectorAll("node"))
      elements.push({
        type: "node",
        id: n.getAttribute("id"),
        lat: Number(n.getAttribute("lat")),
        lon: Number(n.getAttribute("lon")),
      });
    for (const w of doc.querySelectorAll("way")) {
      const tags = {};
      for (const t of w.querySelectorAll("tag"))
        tags[t.getAttribute("k")] = t.getAttribute("v");
      elements.push({
        type: "way",
        id: w.getAttribute("id"),
        nodes: [...w.querySelectorAll("nd")].map((n) => n.getAttribute("ref")),
        tags,
      });
    }
  } else elements = data?.elements;
  if (!Array.isArray(elements))
    throw Error("El archivo no contiene elementos OSM.");
  const nodes = new Map();
  for (const e of elements)
    if (e.type === "node" && Number.isFinite(+e.lat) && Number.isFinite(+e.lon))
      nodes.set(String(e.id), e);
  const ways = elements.filter(
    (e) =>
      e.type === "way" &&
      Array.isArray(e.nodes) &&
      (e.tags?.highway || e.tags?.building),
  );
  const referenced = [];
  for (const w of ways)
    for (const id of w.nodes) {
      let n = nodes.get(String(id));
      if (n) referenced.push(n);
    }
  if (referenced.length < 2)
    throw Error("No se encontraron calles o edificios con nodos completos.");
  const lat = referenced.reduce((a, n) => a + +n.lat, 0) / referenced.length,
    lon = referenced.reduce((a, n) => a + +n.lon, 0) / referenced.length;
  const project = (n) => [
    +((n.lon - lon) * 111320 * Math.cos((lat * Math.PI) / 180)).toFixed(2),
    +(-(n.lat - lat) * 111320).toFixed(2),
  ];
  const roads = [],
    buildings = [];
  for (const w of ways) {
    const coords = w.nodes.map((id) => nodes.get(String(id)));
    if (coords.some((n) => !n)) continue;
    let p = coords.map(project);
    const tags = w.tags || {};
    if (
      tags.highway &&
      ![
        "footway",
        "path",
        "steps",
        "cycleway",
        "pedestrian",
        "bridleway",
        "construction",
        "proposed",
      ].includes(tags.highway) &&
      p.length >= 2
    ) {
      const lanes = Math.max(1, Math.min(6, parseInt(tags.lanes) || 2));
      roads.push({
        id: `osm-${w.id}`,
        width: Math.max(
          5,
          Math.min(22, parseFloat(tags.width) || lanes * 3.3 + 1),
        ),
        points: p,
      });
    }
    if (tags.building && tags.building !== "no" && p.length >= 4) {
      if (p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1]) p.pop();
      let h =
        parseFloat(tags.height) ||
        (parseFloat(tags["building:levels"]) || 4) * 3;
      buildings.push({
        id: `osm-${w.id}`,
        height: Math.min(120, Math.max(3, h)),
        points: p,
      });
    }
  }
  if (!roads.length)
    throw Error("No hay calles transitables en el área importada.");
  const road = roads.find((r) => r.points.length >= 2),
    [a, b] = road.points;
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  let extent = 0;
  for (const n of referenced) {
    const p = project(n);
    extent = Math.max(extent, Math.abs(p[0]), Math.abs(p[1]));
  }
  const spawn = {
    x: (a[0] + b[0]) / 2,
    z: (a[1] + b[1]) / 2,
    heading: (Math.atan2(-dx, -dz) * 180) / Math.PI,
  };
  return normalizeLevel({
    format: "night-drive-level-v1",
    name: "Zona OpenStreetMap",
    spawn,
    settings: {
      groundSize: Math.max(600, extent * 2 + 300),
      buildingHeight: 13,
      roadWidth: 12,
    },
    roads,
    buildings,
    trees: [],
    attribution:
      "© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright",
  });
}
