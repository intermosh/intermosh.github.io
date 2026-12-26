import { SpatialIndex, boundsOf } from "./SpatialIndex.js";
// Converts centerline polylines into a planar graph, splitting at crossings.
// level-v1 has no bridge/layer tags: intersections are assumed at ground level.
export function buildRoadGraph(roads, cellSize = 120) {
  const index = new SpatialIndex(cellSize),
    segments = [];
  for (let ri = 0; ri < roads.length; ri++) {
    const road = roads[ri];
    let travelled = 0;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1],
        b = road.points[i],
        length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.001) continue;
      // Short fragments keep the spatial index and intersection search bounded.
      const count = Math.ceil(length / cellSize);
      for (let k = 0; k < count; k++) {
        const from = k / count,
          to = (k + 1) / count,
          p = [a[0] + (b[0] - a[0]) * from, a[1] + (b[1] - a[1]) * from],
          q = [a[0] + (b[0] - a[0]) * to, a[1] + (b[1] - a[1]) * to];
        const seg = {
          id: `s${segments.length}`,
          roadId: road.id,
          roadIndex: ri,
          width: road.width,
          a: p,
          b: q,
          offset: travelled + length * from,
          length: length / count,
          cuts: [0, 1],
        };
        segments.push(seg);
        index.add(seg.id, boundsOf([p, q], 0.001), seg);
      }
      travelled += length;
    }
  }
  const cross = (ax, az, bx, bz) => ax * bz - az * bx;
  for (const s of segments) {
    for (const item of index.query(boundsOf([s.a, s.b], 0.001))) {
      const t = item.data;
      if (t === s || Number(t.id.slice(1)) <= Number(s.id.slice(1))) continue;
      const rx = s.b[0] - s.a[0],
        rz = s.b[1] - s.a[1],
        sx = t.b[0] - t.a[0],
        sz = t.b[1] - t.a[1],
        den = cross(rx, rz, sx, sz);
      if (Math.abs(den) < 1e-9) continue;
      const qx = t.a[0] - s.a[0],
        qz = t.a[1] - s.a[1],
        u = cross(qx, qz, sx, sz) / den,
        v = cross(qx, qz, rx, rz) / den;
      if (u >= -1e-8 && u <= 1 + 1e-8 && v >= -1e-8 && v <= 1 + 1e-8) {
        s.cuts.push(Math.max(0, Math.min(1, u)));
        t.cuts.push(Math.max(0, Math.min(1, v)));
      }
    }
  }
  const nodes = new Map(),
    edges = [];
  const key = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  function node(p) {
    const id = key(p);
    if (!nodes.has(id)) nodes.set(id, { id, x: p[0], z: p[1], edges: [] });
    return nodes.get(id);
  }
  for (const s of segments) {
    const cuts = [
      ...new Set(s.cuts.map((v) => Math.round(v * 1e8) / 1e8)),
    ].sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      let a = cuts[i - 1],
        b = cuts[i];
      if (b - a < 1e-8) continue;
      const point = (t) => [
          s.a[0] + (s.b[0] - s.a[0]) * t,
          s.a[1] + (s.b[1] - s.a[1]) * t,
        ],
        p = point(a),
        q = point(b),
        n1 = node(p),
        n2 = node(q);
      const edge = {
        id: `e${edges.length}`,
        roadId: s.roadId,
        width: s.width,
        from: n1.id,
        to: n2.id,
        a: p,
        b: q,
        offset: s.offset + s.length * a,
        length: s.length * (b - a),
      };
      edges.push(edge);
      n1.edges.push(edge.id);
      n2.edges.push(edge.id);
    }
  }
  return { nodes, edges };
}

// Shared broad phase for any immutable graph snapshot (fixed, grid or spline).
// A WeakMap lets adapters share one lookup and releases it with the graph.
const graphIndexes = new WeakMap();
export class RoadGraphIndex {
  constructor(graph, cellSize = 120) {
    this.graph = graph;
    this.byId = new Map();
    this.spatial = new SpatialIndex(cellSize);
    graph.edges.forEach((edge, order) => {
      this.byId.set(edge.id, edge);
      // Include sidewalks in NPC queries as well as the road surface.
      this.spatial.add(edge.id, boundsOf([edge.a,edge.b], Math.max(0, (edge.width ?? 0)/2 + 2)), {edge,order});
    });
  }
  query(bounds) {
    return this.spatial.query(bounds).map(item=>item.data).sort((a,b)=>a.order-b.order).map(item=>item.edge);
  }
}
export function getRoadGraphIndex(graph) {
  let cached=graphIndexes.get(graph);
  if(!cached){cached=new RoadGraphIndex(graph);graphIndexes.set(graph,cached);}
  return cached;
}
