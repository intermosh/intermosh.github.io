import * as THREE from 'three';
import { spatialBiomeState, chooseCellBiome } from './SpatialBiomes.js';

// Additive visual-only details for revision 4. Road/building/tree IDs and the
// collision model remain unchanged. Per-object sampling spreads small details
// across the cinematic transition instead of selecting one biome per sector.
export function addSpatialScenicDetails(world, root, generated, cx, cz) {
  const size=world.size, x0=cx*size, z0=cz*size, mx=x0+size/2, mz=z0+size/2;
  const box=(material,x,y,z,sx,sy,sz)=>{
    const part=new THREE.Mesh(world.renderer.box,material);part.position.set(x,y,z);part.scale.set(sx,sy,sz);root.add(part);return part;
  };
  const biomeAt=(x,z,n)=>{
    if(world.scenery!=='cinematic')return generated.biome;
    return chooseCellBiome(spatialBiomeState(world.config,x,z,size),world.randomForCell(cx,cz,n));
  };
  // Sidewalks stop before the crossing: never paint over either road surface.
  if(['treeAvenue','townStreet','downtown','sunsetStreet','urbanRail'].includes(generated.biome)) {
    const length=size/2-7, offset=(size/2+7)/2;
    for(const side of [-1,1]) for(const along of [-1,1]) {
      box(world.scenicAssets.matConcrete,mx+side*7.65,.03,mz+along*offset,3,.11,length);
      box(world.scenicAssets.matConcrete,mx+along*offset,.03,mz+side*7.65,length,.11,3);
    }
  }
  const sc=world.config.scenarios ?? {};
  // Global spacing makes wires meet across sector boundaries. Poles at the
  // east/west intersection are skipped; subsequent wires are not disconnected.
  for(let i=0;i<4;i++) {
    const z=z0+(i+.25)*size/4, biome=biomeAt(mx,z,1200+i);
    if(Math.abs(z-mz)<10)continue;
    if(['bridge','treeAvenue','powerlineHighway','townStreet','downtown','sunsetStreet','urbanRail'].includes(biome)) {
      const sides=biome==='bridge'||biome==='downtown'||biome==='powerlineHighway'?[-1,1]:[1];
      for(const side of sides) {
        const x=mx+side*9.2, h=biome==='powerlineHighway'?10.6:8;
        box(world.lampPoleMaterial,x,h/2,z,.12,h,.12);
        box(world.lampPoleMaterial,x-side*.8,h,z,1.6,.12,.12);
        const bulb=box(world.scenicLampMaterials[biome] ?? world.lampBulbMaterial,x-side*1.6,h-.08,z,.38,.14,.32);
        bulb.userData.scenicLamp=true;
      }
    }
  }
  // Utility poles and multiple strands match the original streets. Spacing is
  // absolute rather than per-cell, so endpoints match after sector streaming.
  if(['townStreet','sunsetStreet'].includes(generated.biome)) {
    const density=Math.max(0,Math.min(2,Number(sc.townStreet?.poleDensity ?? 1)||0));
    const spacing=generated.biome==='sunsetStreet' ? Math.max(25,Math.min(80,Number(sc.sunsetStreet?.poleSpacingMeters)||42)) : density>0?Math.max(18,28/density):0;
    if(spacing)for(let k=Math.ceil(z0/spacing);k*spacing<z0+size;k++) {
      const z=k*spacing;
      const f={pos:new THREE.Vector3(mx,0,z),right:new THREE.Vector3(1,0,0),up:new THREE.Vector3(0,1,0),fwd:new THREE.Vector3(0,0,-1),yaw:0};
      for(const side of [-1,1]) {
        const base=Math.abs(z-mz)<10 ? f.pos.clone().addScaledVector(f.right,side*10.5) : world.scenicAssets._addUtilityPoleAndWires(root,f,side,10.5,10.5,true);
        for(const h of [9.0,9.7,10.2]) {
          const a=base.clone().add(new THREE.Vector3(0,h,0)), b=a.clone().add(new THREE.Vector3(0,0,spacing));
          world.scenicAssets._addCatenaryWire(root,a,b,.7);
        }
      }
    }
  }
  // Powerline scene's low forest frame, using the original multi-crown asset.
  if(generated.biome==='powerlineHighway') {
    const density=Math.max(0,Math.min(2,Number(sc.powerlineHighway?.treeDensity ?? 1)||0));
    for(let i=0;i<6;i++) for(const side of [-1,1]) {
      if(world.randomForCell(cx,cz,1300+i*2+(side+1)/2)>=Math.min(1,density/1.2))continue;
      const f={pos:new THREE.Vector3(mx,0,z0+(i+.5)*size/6),right:new THREE.Vector3(1,0,0),up:new THREE.Vector3(0,1,0),fwd:new THREE.Vector3(0,0,-1),yaw:0};
      if(Math.abs(f.pos.z-mz)<10)continue;
      world.scenicAssets._addTreeCluster(root,f,side,14,.55,cx*733+cz*511+i*31+side,0.15);
    }
  }
  // Stepped roof silhouettes use the original canyon architecture language.
  if(generated.biome==='downtown' || generated.biome==='urbanRail') for(const b of generated.buildings) {
    if(b.height<35)continue;
    const xs=b.points.map(p=>p[0]), zs=b.points.map(p=>p[1]), minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
    box(world.roofMaterial,(minX+maxX)/2,b.height+b.height*.11,(minZ+maxZ)/2,(maxX-minX)*.72,b.height*.22,(maxZ-minZ)*.72);
  }
}
