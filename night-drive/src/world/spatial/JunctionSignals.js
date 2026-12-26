import * as THREE from 'three';
import {SpatialIndex} from './SpatialIndex.js';
import {getRoadGraphIndex} from './RoadGraph.js';

// Signals are limited to uncomplicated, roughly orthogonal four-way junctions.
// Other OSM geometry deliberately retains unsignalized yielding rather than
// guessing restrictions that are not represented by level-v1.
export class JunctionSignals {
  constructor(scene,config) {
    this.scene=scene;this.config=config;this.graph=null;this.index=new SpatialIndex(120);this.junctions=new Map();this.elapsed=0;this.lastView='';this.lastVisualPhase='';
    this.group=new THREE.Group();scene.add(this.group);
    this.box=new THREE.BoxGeometry(1,1,1);this.poles=new THREE.MeshStandardMaterial({color:0x252d28});
    this.lines=new THREE.MeshBasicMaterial({color:0xbec9b7});this.red=new THREE.MeshBasicMaterial({color:0xff3025});this.green=new THREE.MeshBasicMaterial({color:0x68ff94});
    this.capacity=48;const total=this.capacity*4;
    this.poleMesh=new THREE.InstancedMesh(this.box,this.poles,total);this.redMesh=new THREE.InstancedMesh(this.box,this.red,total);this.greenMesh=new THREE.InstancedMesh(this.box,this.green,total);this.lineMesh=new THREE.InstancedMesh(this.box,this.lines,total);
    for(const m of [this.poleMesh,this.redMesh,this.greenMesh,this.lineMesh]) {m.count=0;m.frustumCulled=false;this.group.add(m);}
  }
  applyConfig(config){this.config=config;}
  get enabled(){return this.config.world?.trafficSignalsEnabled === true;}
  setGraph(graph){
    if(this.graph===graph)return;
    this.graph=graph;this.index=new SpatialIndex(120);this.junctions.clear();this.lastView='';
    if(!graph)return;
    const edges=getRoadGraphIndex(graph).byId;
    for(const node of graph.nodes.values()) {
      if(node.edges.length!==4)continue;
      const axes=new Set(), directions=new Set();let valid=true;
      for(const id of node.edges) {
        const e=edges.get(id);if(!e || e.width < 8 || e.width > 16 || e.length < 20){valid=false;break;}
        const dx=e.b[0]-e.a[0],dz=e.b[1]-e.a[1],len=Math.hypot(dx,dz);
        if(!len || Math.min(Math.abs(dx),Math.abs(dz))/len>.22){valid=false;break;}
        const axis=Math.abs(dx)>Math.abs(dz)?'x':'z';
        axes.add(axis);
        const other=e.from===node.id?e.b:e.a;
        directions.add(axis+((axis==='x'?other[0]-node.x:other[1]-node.z)>0?'+':'-'));
      }
      if(!valid||axes.size!==2||directions.size!==4)continue;
      this.junctions.set(node.id,node);this.index.add(node.id,[node.x,node.z,node.x,node.z],node);
    }
  }
  // Both road axes receive equal green time, separated by all-red clearance.
  phase(node) {
    const cycle=Math.max(16,Math.min(120,Number(this.config.world?.trafficSignalCycleSeconds)||30));
    const clearance=Math.min(2,cycle*.1), green=(cycle-2*clearance)/2;
    const salt=((Math.imul(Math.round(node.x),31)^Math.imul(Math.round(node.z),17))>>>0)%Math.max(1,Math.floor(cycle));
    const t=((this.elapsed+salt)%cycle+cycle)%cycle;
    if(t<green)return 'z';if(t<green+clearance)return 'red';
    if(t<2*green+clearance)return 'x';return 'red';
  }
  canDrive(node,dx,dz) {
    if(!this.enabled||!node||!this.junctions.has(node.id))return true;
    const axis=Math.abs(dx)>Math.abs(dz)?'x':'z';return this.phase(node)===axis;
  }
  canStartCrossing(c) {
    if(!this.enabled || Math.hypot(c.toX-c.fromX,c.toZ-c.fromZ)<7)return true;
    const mx=(c.fromX+c.toX)/2,mz=(c.fromZ+c.toZ)/2;
    const list=this.index.query([mx-14,mz-14,mx+14,mz+14]);
    const closest=list.map(i=>i.data).sort((a,b)=>Math.hypot(a.x-mx,a.z-mz)-Math.hypot(b.x-mx,b.z-mz))[0];
    if(!closest)return true;
    const dx=Math.abs(c.toX-c.fromX),dz=Math.abs(c.toZ-c.fromZ),phase=this.phase(closest);
    if(Math.min(dx,dz)>Math.max(dx,dz)*.35)return phase==='red';
    return phase===(dx>dz?'x':'z');
  }
  update(graph,x,z,elapsed) {
    this.setGraph(graph);this.elapsed=Number.isFinite(elapsed)?elapsed:0;
    const key=`${Math.floor(x/60)},${Math.floor(z/60)},${this.enabled}`;
    const tick=Math.floor(this.elapsed*4);
    if(key===this.lastView && tick===this.lastVisualPhase)return;
    this.lastView=key;this.lastVisualPhase=tick;
    if(!this.enabled){for(const m of [this.poleMesh,this.redMesh,this.greenMesh,this.lineMesh])m.count=0;return;}
    const nodes=this.index.query([x-180,z-180,x+180,z+180]).map(v=>v.data).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z)).slice(0,this.capacity);
    const obj=new THREE.Object3D();let i=0;
    const set=(mesh,x,y,z,sx,sy,sz,rotation=0)=>{obj.position.set(x,y,z);obj.scale.set(sx,sy,sz);obj.rotation.set(0,rotation,0);obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);};
    for(const node of nodes){const phase=this.phase(node);
      // The X/Z approaches use separate lamps; stop lines stay outside the junction.
      for(const [axis,sign] of [['z',-1],['z',1],['x',-1],['x',1]]){
        const px=node.x+(axis==='z'?sign*7.5:sign*8.5), pz=node.z+(axis==='z'?sign*8.5:sign*7.5);
        set(this.poleMesh,px,2,pz,.13,4,.13);const isGreen=phase===axis;
        set(this.greenMesh,px,4.05,pz,isGreen?.3:0,isGreen?.3:0,isGreen?.3:0);
        set(this.redMesh,px,4.4,pz,isGreen?0:.3,isGreen?0:.3,isGreen?0:.3);
        const lx=node.x+(axis==='x'?sign*9:0),lz=node.z+(axis==='z'?sign*9:0);
        set(this.lineMesh,lx,.055,lz,axis==='z'?10:.18,.015,axis==='z'?.18:10);
        i++;
      }
    }
    for(const m of [this.poleMesh,this.redMesh,this.greenMesh,this.lineMesh]){m.count=i;m.instanceMatrix.needsUpdate=true;}
  }
  dispose(){this.scene.remove(this.group);for(const m of [this.poleMesh,this.redMesh,this.greenMesh,this.lineMesh])m.dispose();for(const x of [this.box,this.poles,this.lines,this.red,this.green])x.dispose();}
}
