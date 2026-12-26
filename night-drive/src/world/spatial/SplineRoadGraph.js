import { getRoadGraphIndex } from './RoadGraph.js';

// Streaming 2D view of the original route. The spline stays authoritative for
// positions and saved s/lat; this graph enables bounded X/Z queries without
// flattening unrelated crossings into junctions or changing the route.
export class SplineRoadGraph {
  constructor(spline, {step = 20, behind = 640, ahead = 1440} = {}) {
    this.spline = spline; this.step = step; this.behind = behind; this.ahead = ahead;
    this.graph = {nodes:new Map(),edges:[]}; this.index = getRoadGraphIndex(this.graph); this.windowKey = null;
  }
  invalidate() { this.windowKey = null; }
  update(centerS, force = false) {
    const bucket = Math.floor(centerS / 120);
    if (!force && this.windowKey === bucket) return false;
    this.windowKey = bucket;
    const first = Math.max(Math.ceil(this.spline.minS / this.step), Math.floor((bucket * 120 - this.behind) / this.step));
    const last = Math.ceil((bucket * 120 + this.ahead + 120) / this.step);
    const nodes = new Map(), edges = [];
    let previous = null;
    for (let i=first;i<=last;i++) {
      const s=i*this.step, frame=this.spline.getFrameAt(s), id=`route-node:${i}`;
      const node={id,x:frame.pos.x,z:frame.pos.z,y:frame.pos.y,s,edges:[]};
      nodes.set(id,node);
      if(previous) {
        const a=[previous.x,previous.z], b=[node.x,node.z], length=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(length>1e-6) {
          const edge={id:`route-edge:${i-1}`,roadId:'original-route',width:this.spline.roadHalfWidth*2,from:previous.id,to:id,a,b,length,offset:previous.s,s0:previous.s,s1:s,y0:previous.y,y1:node.y};
          edges.push(edge);previous.edges.push(edge.id);node.edges.push(edge.id);
        }
      }
      previous=node;
    }
    this.graph={nodes,edges}; this.index=getRoadGraphIndex(this.graph); return true;
  }
  // Hint disambiguates a looping road at near-identical X/Z. It is not a
  // world-wide inverse: callers outside the active window receive null.
  project(x,z,{hintS=null,height=null,maxDistance=80,maxDeltaS=80}={}) {
    if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(maxDistance)||maxDistance<=0)return null;
    const nearby=this.index.query([x-maxDistance,z-maxDistance,x+maxDistance,z+maxDistance]);
    let best=null;
    for(const e of nearby) {
      if(Number.isFinite(hintS) && (e.s1<hintS-maxDeltaS || e.s0>hintS+maxDeltaS)) continue;
      const dx=e.b[0]-e.a[0], dz=e.b[1]-e.a[1], len2=dx*dx+dz*dz;
      const t=Math.max(0,Math.min(1,((x-e.a[0])*dx+(z-e.a[1])*dz)/len2));
      let s=e.s0+(e.s1-e.s0)*t;
      // Refine against the authoritative curve rather than the chord.
      for(let i=0;i<3;i++) {
        const f=this.spline.getFrameAt(s), norm=f.fwd.x*f.fwd.x+f.fwd.z*f.fwd.z;
        const shift=norm ? ((x-f.pos.x)*f.fwd.x+(z-f.pos.z)*f.fwd.z)/norm : 0;
        s=Math.max(e.s0,Math.min(e.s1,s+shift));
      }
      const f=this.spline.getFrameAt(s);
      if(Number.isFinite(height) && Math.abs(height-f.pos.y)>3)continue;
      const ox=x-f.pos.x, oz=z-f.pos.z, distance=Math.hypot(ox,oz);
      if(distance>maxDistance)continue;
      const bias=Number.isFinite(hintS)?Math.abs(s-hintS)*1e-5:0;
      const score=distance+bias;
      if(!best || score<best.score)best={s,lat:ox*f.right.x+oz*f.right.z,distance,edge:e,score};
    }
    if(best)delete best.score;
    return best;
  }
}
