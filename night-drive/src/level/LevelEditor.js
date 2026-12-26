import { loadLevel, normalizeLevel, importOSM } from "./LevelData.js";
const $ = (id) => document.getElementById(id),
  canvas = $("canvas"),
  ctx = canvas.getContext("2d"),
  view = $("view");
let level = await loadLevel(),
  tool = "road",
  zoom = 0.8,
  center = { x: 0, z: 0 },
  drag = null,
  history = [],
  dirty = false,
  handle = null;
const channel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("night-drive-level");
const hints = {
  road: "Calle: arrastrá para pintar una carretera.",
  building: "Edificio: arrastrá para dibujar un rectángulo.",
  tree: "Árbol: hacé clic o arrastrá para plantar.",
  spawn:
    "Inicio: hacé clic sobre una calle. Ajustá su orientación a la izquierda.",
  erase: "Borrar: hacé clic o arrastrá sobre un elemento.",
  pan: "Mover: arrastrá el lienzo. Usá la rueda para el zoom.",
};
function status(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}
const clone = (x) => JSON.parse(JSON.stringify(x));
function snapshot() {
  history.push(clone(level));
  if (history.length > 30) history.shift();
  dirty = true;
}
function world(e) {
  const r = canvas.getBoundingClientRect();
  return [
    center.x + (e.clientX - r.left - r.width / 2) / zoom,
    center.z + (e.clientY - r.top - r.height / 2) / zoom,
  ];
}
function screen(p) {
  return [
    (p[0] - center.x) * zoom + view.clientWidth / 2,
    (p[1] - center.z) * zoom + view.clientHeight / 2,
  ];
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function nearSegment(p, a, b) {
  let dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function erase(p) {
  let limit = 12 / zoom,
    best = null;
  for (let i = 0; i < level.trees.length; i++) {
    let t = level.trees[i],
      d = dist(p, [t.x, t.z]);
    if (d < limit) {
      limit = d;
      best = ["trees", i];
    }
  }
  for (let i = 0; i < level.roads.length; i++) {
    let r = level.roads[i];
    for (let j = 1; j < r.points.length; j++) {
      let d = nearSegment(p, r.points[j - 1], r.points[j]);
      if (d < Math.max(limit, r.width / 2)) {
        limit = d;
        best = ["roads", i];
      }
    }
  }
  for (let i = 0; i < level.buildings.length; i++) {
    const pts = level.buildings[i].points;
    let minX = Math.min(...pts.map((q) => q[0])),
      maxX = Math.max(...pts.map((q) => q[0])),
      minZ = Math.min(...pts.map((q) => q[1])),
      maxZ = Math.max(...pts.map((q) => q[1]));
    if (p[0] >= minX && p[0] <= maxX && p[1] >= minZ && p[1] <= maxZ) {
      best = ["buildings", i];
      break;
    }
  }
  if (best) level[best[0]].splice(best[1], 1);
}
function tree(p) {
  if (level.trees.length >= 5000) return;
  let t = level.trees.at(-1);
  if (!t || dist(p, [t.x, t.z]) > 6)
    level.trees.push({ x: +p[0].toFixed(1), z: +p[1].toFixed(1), height: 7 });
}
function render() {
  const w = view.clientWidth,
    h = view.clientHeight,
    dpr = Math.min(devicePixelRatio || 1, 2);
  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(h * dpr)
  ) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#16231b";
  ctx.fillRect(0, 0, w, h);
  let step = zoom < 0.35 ? 100 : zoom < 1 ? 50 : 20;
  ctx.strokeStyle = "#263b2c";
  ctx.lineWidth = 1;
  ctx.beginPath();
  let firstX = Math.floor((center.x - w / (2 * zoom)) / step) * step,
    firstZ = Math.floor((center.z - h / (2 * zoom)) / step) * step;
  for (let x = firstX; x < center.x + w / (2 * zoom); x += step) {
    let [sx] = screen([x, 0]);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
  }
  for (let z = firstZ; z < center.z + h / (2 * zoom); z += step) {
    let [, sy] = screen([0, z]);
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
  }
  ctx.stroke();
  for (const r of level.roads) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#67776b";
    ctx.lineWidth = Math.max(1, r.width * zoom);
    ctx.beginPath();
    r.points.forEach((p, i) => {
      const [x, y] = screen(p);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
    ctx.strokeStyle = "#d6d9ab";
    ctx.lineWidth = Math.max(0.7, zoom * 0.18);
    ctx.setLineDash([6 * zoom, 6 * zoom]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const b of level.buildings) {
    ctx.fillStyle = "#b89c7d";
    ctx.strokeStyle = "#d9c2a4";
    ctx.lineWidth = 1;
    ctx.beginPath();
    b.points.forEach((p, i) => {
      const [x, y] = screen(p);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  for (const t of level.trees) {
    const [x, y] = screen([t.x, t.z]);
    ctx.fillStyle = "#568a59";
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, 3 * zoom), 0, Math.PI * 2);
    ctx.fill();
  }
  if (drag?.tool === "building") {
    const a = screen(drag.start),
      b = screen(drag.end);
    ctx.fillStyle = "#e4c89b66";
    ctx.strokeStyle = "#f7e2b8";
    ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  }
  const [sx, sy] = screen([level.spawn.x, level.spawn.z]),
    ang = (level.spawn.heading * Math.PI) / 180;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-ang);
  ctx.fillStyle = "#dafa7e";
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 9);
  ctx.lineTo(0, 5);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  $("stats").textContent =
    `· ${level.roads.length} calles · ${level.buildings.length} edificios · ${level.trees.length} árboles`;
}
function setFields() {
  $("name").value = level.name;
  $("ground").value = level.settings.groundSize;
  $("roadWidth").value = level.settings.roadWidth;
  $("height").value = level.settings.buildingHeight;
  $("heading").value = level.spawn.heading;
  $("mapName").textContent = level.name;
  updateLabels();
  render();
}
function updateLabels() {
  $("widthValue").textContent = $("roadWidth").value + " m";
  $("heightValue").textContent = $("height").value + " m";
  $("headingValue").textContent = $("heading").value + "°";
}
function fit() {
  let pts = level.roads
    .flatMap((r) => r.points)
    .concat(
      level.buildings.flatMap((b) => b.points),
      [[level.spawn.x, level.spawn.z]],
    );
  let xs = pts.map((p) => p[0]),
    zs = pts.map((p) => p[1]);
  let minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minZ = Math.min(...zs),
    maxZ = Math.max(...zs);
  center = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
  zoom = Math.max(
    0.03,
    Math.min(
      4,
      (view.clientWidth - 60) / Math.max(100, maxX - minX),
      (view.clientHeight - 60) / Math.max(100, maxZ - minZ),
    ),
  );
  render();
}
function id(prefix) {
  return (
    prefix +
    "-" +
    Date.now().toString(36) +
    "-" +
    Math.floor(Math.random() * 1e6).toString(36)
  );
}
for (const b of document.querySelectorAll("[data-tool]"))
  b.onclick = () => {
    tool = b.dataset.tool;
    document
      .querySelectorAll("[data-tool]")
      .forEach((x) => x.classList.toggle("active", x === b));
    $("hint").textContent = hints[tool];
    canvas.style.cursor = tool === "pan" ? "grab" : "crosshair";
  };
canvas.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  let p = world(e);
  drag = {
    tool,
    start: p,
    end: p,
    last: p,
    screenX: e.clientX,
    screenY: e.clientY,
  };
  if (tool !== "pan") snapshot();
  if (tool === "road") {
    drag.road = {
      id: id("road"),
      width: +$("roadWidth").value,
      points: [[+p[0].toFixed(1), +p[1].toFixed(1)]],
    };
    level.roads.push(drag.road);
  }
  if (tool === "tree") tree(p);
  if (tool === "erase") erase(p);
  if (tool === "spawn") {
    level.spawn.x = +p[0].toFixed(1);
    level.spawn.z = +p[1].toFixed(1);
  }
  render();
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const p = world(e);
  if (drag.tool === "pan") {
    center.x -= (e.clientX - drag.screenX) / zoom;
    center.z -= (e.clientY - drag.screenY) / zoom;
    drag.screenX = e.clientX;
    drag.screenY = e.clientY;
  } else {
    drag.end = p;
    if (drag.tool === "road" && dist(p, drag.last) > Math.max(2, 3 / zoom)) {
      drag.road.points.push([+p[0].toFixed(1), +p[1].toFixed(1)]);
      drag.last = p;
    }
    if (drag.tool === "tree") tree(p);
    if (drag.tool === "erase") erase(p);
  }
  render();
});
function finish() {
  if (!drag) return;
  if (drag.tool === "road" && drag.road.points.length < 2) level.roads.pop();
  if (drag.tool === "building") {
    let [x, z] = drag.start,
      [x2, z2] = drag.end;
    if (Math.abs(x - x2) > 2 && Math.abs(z - z2) > 2)
      level.buildings.push({
        id: id("building"),
        height: +$("height").value,
        points: [
          [x, z],
          [x2, z],
          [x2, z2],
          [x, z2],
        ].map((p) => p.map((n) => +n.toFixed(1))),
      });
  }
  drag = null;
  render();
  if (dirty)
    status("Cambios sin guardar. Guardá level.json para conservarlos.");
}
canvas.addEventListener("pointerup", finish);
canvas.addEventListener("pointercancel", finish);
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    let before = world(e);
    zoom = Math.max(0.03, Math.min(6, zoom * Math.exp(-e.deltaY * 0.001)));
    let after = world(e);
    center.x += before[0] - after[0];
    center.z += before[1] - after[1];
    render();
  },
  { passive: false },
);
$("zoomIn").onclick = () => {
  zoom = Math.min(6, zoom * 1.3);
  render();
};
$("zoomOut").onclick = () => {
  zoom = Math.max(0.03, zoom / 1.3);
  render();
};
$("fit").onclick = fit;
$("undo").onclick = () => {
  if (history.length) {
    level = history.pop();
    dirty = true;
    setFields();
    status("Cambio deshecho.");
  }
};
$("clear").onclick = () => {
  if (!confirm("¿Vaciar el mapa?")) return;
  snapshot();
  level.roads = [];
  level.buildings = [];
  level.trees = [];
  level.attribution = "";
  render();
};
for (const [el, fn] of [
  ["roadWidth", (v) => (level.settings.roadWidth = +v)],
  ["height", (v) => (level.settings.buildingHeight = +v)],
  ["heading", (v) => (level.spawn.heading = +v)],
  ["ground", (v) => (level.settings.groundSize = +v)],
  ["name", (v) => (level.name = v)],
])
  $(el).addEventListener("change", (e) => {
    snapshot();
    fn(e.target.value);
    setFields();
    status("Cambios sin guardar.");
  });
// Deterministic road-side rectangles, avoiding existing building centers and road surfaces.
$("generate").onclick = () => {
  snapshot();
  let added = 0;
  for (const r of level.roads) {
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1],
        b = r.points[i],
        length = dist(a, b),
        dx = (b[0] - a[0]) / length,
        dz = (b[1] - a[1]) / length;
      if (length < 8) continue;
      for (let t = 18; t < length - 12 && added < 1000; t += 30)
        for (const side of [-1, 1]) {
          let x = a[0] + dx * t - dz * side * (r.width / 2 + 11),
            z = a[1] + dz * t + dx * side * (r.width / 2 + 11);
          let tooNear = level.roads.some((rr) =>
            rr.points.some(
              (p, j) =>
                j &&
                nearSegment([x, z], rr.points[j - 1], p) < rr.width / 2 + 7,
            ),
          );
          let occupied = level.buildings.some((bb) => {
            let x0 = bb.points.reduce((n, p) => n + p[0], 0) / bb.points.length,
              z0 = bb.points.reduce((n, p) => n + p[1], 0) / bb.points.length;
            return Math.hypot(x - x0, z - z0) < 16;
          });
          if (tooNear || occupied) continue;
          let half = 5;
          level.buildings.push({
            id: id("heuristic"),
            height: level.settings.buildingHeight,
            points: [
              [x - half, z - half],
              [x + half, z - half],
              [x + half, z + half],
              [x - half, z + half],
            ],
          });
          added++;
        }
    }
  }
  render();
  status(`Generados ${added} edificios. Guardá el mapa.`);
};
function replaceLevel(v) {
  level = normalizeLevel(v);
  history = [];
  dirty = false;
  setFields();
  fit();
}
$("open").onclick = async () => {
  try {
    if (window.showOpenFilePicker) {
      const [h] = await showOpenFilePicker({
        types: [
          {
            description: "Nivel JSON",
            accept: { "application/json": [".json"] },
          },
        ],
      });
      const file = await h.getFile();
      if (file.size > 16 * 1024 * 1024) throw Error("El archivo supera 16 MB.");
      replaceLevel(JSON.parse(await file.text()));
      handle = h;
      status("Nivel abierto.");
    } else $("levelFile").click();
  } catch (e) {
    if (e.name !== "AbortError") status(e.message, true);
  }
};
$("levelFile").onchange = async (e) => {
  try {
    if (e.target.files[0]) {
      if (e.target.files[0].size > 16 * 1024 * 1024) throw Error("El archivo supera 16 MB.");
      replaceLevel(JSON.parse(await e.target.files[0].text()));
      handle = null;
      status("Nivel abierto.");
    }
  } catch (err) {
    status(err.message, true);
  }
  e.target.value = "";
};
$("save").onclick = async () => {
  try {
    level = normalizeLevel(level);
    let data = JSON.stringify(level, null, 2) + "\n";
    if (!handle && window.showSaveFilePicker)
      handle = await showSaveFilePicker({
        suggestedName: "level.json",
        types: [
          {
            description: "Nivel JSON",
            accept: { "application/json": [".json"] },
          },
        ],
      });
    if (handle) {
      const w = await handle.createWritable();
      await w.write(data);
      await w.close();
      status(
        "Archivo guardado. Seleccioná level.json en la carpeta del proyecto.",
      );
    } else {
      let u = URL.createObjectURL(
          new Blob([data], { type: "application/json" }),
        ),
        a = document.createElement("a");
      a.href = u;
      a.download = "level.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
      status("Descargado: reemplazá level.json en la carpeta del proyecto.");
    }
    dirty = false;
  } catch (e) {
    if (e.name !== "AbortError") status("Error al guardar: " + e.message, true);
  }
};
$("apply").onclick = () => {
  try {
    const data = normalizeLevel(level);
    if (!channel)
      throw Error(
        "Sin sincronización entre pestañas: guardá level.json y recargá el juego.",
      );
    channel.postMessage({ type: "NIGHT_DRIVE_LEVEL", level: data });
    status(
      "Enviado al juego fijo abierto. Guardá level.json para conservarlo.",
    );
  } catch (e) {
    status(e.message, true);
  }
};
$("osmFile").onchange = async (e) => {
  try {
    let file = e.target.files[0];
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) throw Error("El archivo supera 16 MB.");
    const text = await file.text(),
      raw = text.trim().startsWith("{") ? JSON.parse(text) : text;
    replaceLevel(importOSM(raw));
    handle = null;
    dirty = true;
    status("Datos OSM importados. Guardá level.json.");
  } catch (err) {
    status("No se pudo importar OSM: " + err.message, true);
  }
  e.target.value = "";
};
$("downloadOSM").onclick = async () => {
  const lat = +$("lat").value,
    lon = +$("lon").value,
    m = +$("area").value;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 85 ||
    Math.abs(lon) > 180 ||
    m < 100 ||
    m > 1200
  )
    return status(
      "Ingresá coordenadas válidas y un área entre 100 y 1200 m.",
      true,
    );
  const dy = m / 2 / 111320,
    dx = dy / Math.cos((lat * Math.PI) / 180);
  const bbox = [lon - dx, lat - dy, lon + dx, lat + dy]
    .map((n) => n.toFixed(6))
    .join(",");
  try {
    status("Descargando datos de OpenStreetMap…");
    $("downloadOSM").disabled = true;
    const response = await fetch(
      "https://api.openstreetmap.org/api/0.6/map.json?bbox=" + bbox,
      { signal: AbortSignal.timeout(45000) },
    );
    if (!response.ok) throw Error("HTTP " + response.status);
    replaceLevel(importOSM(await response.json()));
    handle = null;
    dirty = true;
    status("Zona importada. Guardá level.json.");
  } catch (e) {
    status(
      "No se pudo descargar la zona: " +
        e.message +
        ". Probá importar un archivo local.",
      true,
    );
  } finally {
    $("downloadOSM").disabled = false;
  }
};
window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});
new ResizeObserver(render).observe(view);
setFields();
fit();
status("Dibujá con las herramientas de la izquierda.");
