import { SpatialIndex } from './SpatialIndex.js';
import { boxPenetration, sweptBlocks } from '../../game/Collision.js';

// Broad phase shared by road-relative and free-roaming vehicle adapters.
// Rebuilt when poses change; callers provide actual world-space poses.
export class VehicleSpatialIndex {
  constructor(cellSize = 48) { this.cellSize = cellSize; this.index = new SpatialIndex(cellSize); }
  rebuild(vehicles) {
    this.index = new SpatialIndex(this.cellSize);
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!Number.isFinite(v.x) || !Number.isFinite(v.z) || !Number.isFinite(v.yaw)) continue;
      const box = {x:v.x, z:v.z, yaw:v.yaw, y:Number.isFinite(v.y)?v.y:0, halfWidth:1, halfLength:2.4};
      // Circumscribed radius contains the footprint at any heading.
      const pad = Math.hypot(box.halfWidth, box.halfLength);
      this.index.add(String(i),[box.x-pad,box.z-pad,box.x+pad,box.z+pad],box);
    }
  }
  blocksMotion(x0,z0,x1,z1,radius=0.6,height=null) {
    const items=this.index.query([Math.min(x0,x1)-radius,Math.min(z0,z1)-radius,Math.max(x0,x1)+radius,Math.max(z0,z1)+radius]);
    for (const item of items) {
      const box=item.data;
      if (Number.isFinite(height) && Math.abs(box.y-height)>3) continue;
      if (sweptBlocks(x0,z0,x1,z1,radius,(x,z,r)=>boxPenetration(x,z,box,r))) return true;
    }
    return false;
  }
}
