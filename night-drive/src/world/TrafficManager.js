import * as THREE from 'three';
import { TrafficCarFactory } from './TrafficCarFactory.js';
import { VehicleSpatialIndex } from './spatial/VehicleSpatialIndex.js';
import { safeTrafficAdvance, updateTrafficLights, followingSpeed, approachTrafficSpeed } from './TrafficBehavior.js';

export class TrafficManager extends TrafficCarFactory {
  constructor(scene, spline, scenarioManager, config, options = {}) {
    super(config);
    this.scene = scene;
    this.spline = spline;
    this.scenarioManager = scenarioManager;
    this.config = config;
    this.vehicles = [];
    this.vehicleIndex = new VehicleSpatialIndex();
    this.indexDirty = true;

    if (!options.skipInitialSpawn) this._spawnInitialTraffic(0);
  }

  _addVehicle({ s, laneOffset, targetSpeedMph, type, brightTails, silverBody = false, dir = 1 }) {
    const built = this._buildCarMesh(type, brightTails, silverBody);
    for (const hs of built.headSprites) {
      hs.visible = dir < 0;
      hs.material.opacity = dir < 0 ? 0.85 : 0.0;
    }
    this.scene.add(built.root);
    const v = {
      s,
      laneOffset,
      dir,
      speedMps: targetSpeedMph * 0.44704,
      baseSpeedMps: targetSpeedMph * 0.44704,
      type,
      brightTails,
      silverBody,
      mesh: built.root,
      tailMat: built.tailMat,
      tailSprites: built.tailSprites,
      headSprites: built.headSprites,
      baseWeight: built.baseWeight,
      tailWorldPos: new THREE.Vector3(),
      headWorldPos: new THREE.Vector3(),
      braking: false,
      blockedTime: 0,
      hornCooldown: 0,
      targetLane: laneOffset,
      parkTimer: 0,
      aiState: 'cruise', 
    };
    this.vehicles.push(v);
    this._syncTransform(v);
    return v;
  }

  _clearAll() {
    for (const v of this.vehicles) {
      this.scene.remove(v.mesh);
      this.disposeMesh(v.mesh);
    }
    this.vehicles = [];
    this.indexDirty = true;
  }

  resetToSpawn(config, spawnS = 0) {
    this.config = config;
    this._clearAll();
    this._spawnInitialTraffic(spawnS);
  }

  _desiredCountAt(s) {
    const w = this.config?.world ?? {};
    const baseCount = Math.max(2, Math.round(w.trafficDensity ?? 11));
    const st = this.scenarioManager.getStateAt(s);
    const boost = 1 + (this.config?.scenarios?.downtown?.urbanTrafficBoost - 1 || 0) * st.weights.downtown;
    const ruralW = st.ruralWeight ?? 0;
    if (ruralW > 0.65) {
      const pfTraffic = this.config?.scenarios?.poppyField?.countryTraffic ?? 0.15;
      // Keep countryside roads nearly empty (only occasional distant car if user increases countryTraffic)
      return pfTraffic > 0.25 ? Math.round(pfTraffic * 3 * (st.weights.poppyField ?? 0)) : 0;
    }
    const ruralFactor = 1.0 - ruralW * 0.92;
    return Math.max(0, Math.round(baseCount * boost * Math.max(0.05, ruralFactor)));
  }

  _spawnInitialTraffic(spawnS = 0) {
    const w = this.config?.world ?? {};
    const minMph = w.trafficMinSpeedMph ?? 60;
    const maxMph = Math.max(minMph + 2, w.trafficMaxSpeedMph ?? 84);
    const targetCount = this._desiredCountAt(spawnS);
    const st = this.scenarioManager.getStateAt(spawnS);

    if (st.primaryId === 'bridge' && spawnS < 40) {
      // Exact Photo 0 hero lead traffic
      this._addVehicle({
        s: spawnS + 74,
        laneOffset: -1.6,
        targetSpeedMph: 75.0,
        type: 'suv',
        brightTails: false,
        dir: 1,
      });
      this._addVehicle({
        s: spawnS + 61,
        laneOffset: 2.02,
        targetSpeedMph: 76.2,
        type: 'sedan',
        brightTails: true,
        dir: 1,
      });
    } else if (st.primaryId === 'powerlineHighway') {
      // Photo 2 iconic silver/white SUV ahead on left lane
      this._addVehicle({
        s: spawnS + 46,
        laneOffset: -2.0,
        targetSpeedMph: 72.0,
        type: 'suv',
        brightTails: true,
        silverBody: true,
        dir: 1,
      });
      this._addVehicle({
        s: spawnS + 88,
        laneOffset: 2.1,
        targetSpeedMph: 74.0,
        type: 'sedan',
        brightTails: true,
        dir: 1,
      });
    } else if (targetCount > 0 && (st.ruralWeight ?? 0) <= 0.5) {
      // Two-way avenue / street / downtown spawn (Photos 1, 3, 4)
      this._addVehicle({
        s: spawnS + 68,
        laneOffset: 2.1,
        targetSpeedMph: 62.0,
        type: 'sedan',
        brightTails: true,
        dir: 1,
      });
      if (st.oncomingWeight > 0.4) {
        this._addVehicle({
          s: spawnS + 95,
          laneOffset: -3.2,
          targetSpeedMph: 45.0,
          type: 'sedan',
          brightTails: true,
          dir: -1,
        });
      }
    }

    const baseLen = this.vehicles.length;
    for (let i = baseLen; i < targetCount; i++) {
      const dist = spawnS + 135 + (i - baseLen) * 80 + Math.random() * 35;
      const dstState = this.scenarioManager.getStateAt(dist);
      const isOncoming = dstState.oncomingWeight > 0.5 && i % 3 === 0;
      const laneOffset = isOncoming
        ? (Math.random() > 0.5 ? -3.4 : -5.4)
        : dstState.oncomingWeight > 0.5
          ? (Math.random() > 0.5 ? 1.9 : 4.8)
          : this.spline.getLaneOffset((i * 3 + 1) % 4) + (Math.random() - 0.5) * 0.35;

      this._addVehicle({
        s: dist,
        laneOffset,
        targetSpeedMph: isOncoming ? 36 + Math.random() * 18 : minMph + Math.random() * (maxMph - minMph),
        type: i % 3 === 0 ? 'suv' : 'sedan',
        brightTails: true,
        silverBody: Math.random() > 0.72,
        dir: isOncoming ? -1 : 1,
      });
    }
  }

  applyConfig(config, playerS = 0) {
    this.config = config;
    const w = config?.world ?? {};
    const targetCount = this._desiredCountAt(playerS);
    const minMph = w.trafficMinSpeedMph ?? 60;
    const maxMph = Math.max(minMph + 2, w.trafficMaxSpeedMph ?? 84);

    while (this.vehicles.length < targetCount) {
      const spawnDist = playerS + 240 + Math.random() * 640;
      const dstState = this.scenarioManager.getStateAt(spawnDist);
      const isOncoming = dstState.oncomingWeight > 0.5 && Math.random() < 0.35;
      const laneOffset = isOncoming
        ? -3.4 - Math.random() * 1.8
        : dstState.oncomingWeight > 0.5
          ? 1.9 + Math.random() * 2.8
          : this.spline.getLaneOffset(Math.floor(Math.random() * 4)) + (Math.random() - 0.5) * 0.35;

      this._addVehicle({
        s: spawnDist,
        laneOffset,
        targetSpeedMph: isOncoming ? 38 + Math.random() * 16 : minMph + Math.random() * (maxMph - minMph),
        type: Math.random() < 0.35 ? 'suv' : 'sedan',
        brightTails: true,
        silverBody: Math.random() > 0.74,
        dir: isOncoming ? -1 : 1,
      });
    }
    while (this.vehicles.length > targetCount) {
      const removed = this.vehicles.pop();
      this.indexDirty = true;
      this.scene.remove(removed.mesh);
      this.disposeMesh(removed.mesh);
    }
  }

  _syncTransform(v) {
    this.indexDirty = true;
    const f = this.spline.getFrameAt(v.s);
    const pos = f.pos.clone().addScaledVector(f.right, v.laneOffset);
    v.mesh.position.copy(pos);

    const fwdDir = v.dir >= 0 ? f.fwd : f.fwd.clone().negate();
    // Group.lookAt points local +Z at the target; the vehicle front is local -Z.
    const lookTarget = pos.clone().sub(fwdDir);
    v.mesh.up.copy(f.up);
    v.mesh.lookAt(lookTarget);

    v.tailWorldPos.copy(pos).addScaledVector(fwdDir, -2.5).addScaledVector(f.up, 0.35);
    v.headWorldPos.copy(pos).addScaledVector(fwdDir, 10.0).addScaledVector(f.up, 0.25);
  }

  blocksMotion(x0, z0, x1, z1, radius = 0.6, height = null) {
    if (this.indexDirty) {
      this.vehicleIndex.rebuild(this.vehicles.map(v => ({x:v.mesh.position.x, z:v.mesh.position.z, y:v.mesh.position.y, yaw:v.mesh.rotation.y})));
      this.indexDirty = false;
    }
    return this.vehicleIndex.blocksMotion(x0,z0,x1,z1,radius,height);
  }

  // A compact road-relative driver: keep a safe gap, change to a clear lane,
  // warn nearby players and pull over temporarily if blocked for a long time.
  update(dt, carS, carLat, carSpeedMps, envState, viewS = carS, viewerPos = null, pedestrian = null, audio = null) {
    const w = this.config?.world ?? {};
    const minMph = w.trafficMinSpeedMph ?? 60;
    const maxMph = Math.max(minMph + 2, w.trafficMaxSpeedMph ?? 84);
    const step = Math.min(0.05, Math.max(0, dt));
    const player = {s:carS, laneOffset:carLat, speedMps:Math.max(0, carSpeedMps), dir:1};
    const obstacles = [...this.vehicles, player];
    if (pedestrian) obstacles.push({s:pedestrian.s, laneOffset:pedestrian.lat, speedMps:0, dir:0});

    for (const v of this.vehicles) {
      v.hornCooldown = Math.max(0, v.hornCooldown - step);
      const road = this.scenarioManager.getStateAt(v.s);
      const twoWay = road.oncomingWeight > 0.5;
      const inLane = (o, lane, margin = 2.1) => Math.abs(o.laneOffset - lane) < margin;
      const clearLane = (lane) => Math.abs(lane) <= this.spline.roadHalfWidth - 1.15 &&
        (!twoWay || (v.dir > 0 ? lane > 0.9 : lane < -0.9)) &&
        !obstacles.some(o => o !== v && inLane(o, lane, 2.35) &&
          Math.abs(o.s - v.s) < (o.dir !== v.dir ? 60 : 30));
      let gap = Infinity, leadSpeed = v.baseSpeedMps;
      for (const o of obstacles) {
        if (o === v || !inLane(o, v.laneOffset)) continue;
        const distance = (o.s - v.s) * v.dir;
        if (distance > 0 && distance < gap) {
          gap = distance;
          leadSpeed = o.dir === v.dir ? Math.max(0, o.speedMps) : 0;
        }
      }
      const safeGap = 8 + v.speedMps * 1.15;
      const obstructed = gap < safeGap;
      v.blockedTime = obstructed && v.speedMps < 4 ? v.blockedTime + step : Math.max(0, v.blockedTime - step * 0.4);
      if (obstructed && gap < 30 && v.hornCooldown <= 0 && Math.abs(v.s - viewS) < 90) {
        audio?.playTrafficHorn(Math.abs(v.s - viewS));
        v.hornCooldown = 5 + Math.random() * 3;
      }
      if (v.parkTimer > 0) {
        v.parkTimer -= step;
        v.aiState = 'parked';
      } else if (obstructed && Math.abs(v.targetLane - v.laneOffset) < 0.35) {
        const choices = [v.laneOffset - 3.6, v.laneOffset + 3.6];
        const next = choices.find(clearLane);
        if (next !== undefined) {
          v.targetLane = next;
          v.aiState = 'avoid';
        } else if (v.blockedTime > 7) {
          const shoulder = Math.sign(v.laneOffset || v.dir) * (this.spline.roadHalfWidth - 1.2);
          if (clearLane(shoulder)) {
            v.targetLane = shoulder;
            v.parkTimer = 4;
            v.blockedTime = 0;
            v.aiState = 'parked';
          }
        }
      } else if (!obstructed && Math.abs(v.targetLane - v.laneOffset) < 0.35) {
        v.aiState = 'cruise';
      }
      v.laneOffset += THREE.MathUtils.clamp(v.targetLane - v.laneOffset, -1.5 * step, 1.5 * step);
      let desiredSpeed = v.parkTimer > 0 ? 0 : v.baseSpeedMps;
      desiredSpeed = followingSpeed(v.speedMps, desiredSpeed, gap, leadSpeed);
      v.braking = desiredSpeed < v.speedMps - 0.5;
      v.speedMps = approachTrafficSpeed(v.speedMps, desiredSpeed, step);
      // Do not advance into a stopped obstacle even at large frame intervals.
      const advance = safeTrafficAdvance(v.speedMps, step, gap);
      v.s += advance * v.dir;

      // Recycle vehicles smoothly ahead of active camera view without spawning on top of parked car
      if (v.s < viewS - 85 || v.s > viewS + 1080) {
        let respawnS = viewS + (v.dir === -1 ? 480 + Math.random() * 340 : 640 + Math.random() * 280);
        if (Math.abs(respawnS - carS) < 16) respawnS += 24;
        const dstState = this.scenarioManager.getStateAt(respawnS);
        const allowOncoming = dstState.oncomingWeight > 0.55;
        const makeOncoming = allowOncoming && Math.random() < 0.36;

        v.s = respawnS;
        v.dir = makeOncoming ? -1 : 1;
        if (makeOncoming) {
          v.laneOffset = -3.4 - Math.random() * 1.8;
          v.baseSpeedMps = (36 + Math.random() * 18) * 0.44704;
        } else if (allowOncoming) {
          v.laneOffset = 1.9 + Math.random() * 2.8;
          v.baseSpeedMps = (minMph + Math.random() * (maxMph - minMph)) * 0.44704;
        } else {
          const laneIdx = Math.floor(Math.random() * 4);
          v.laneOffset = this.spline.getLaneOffset(laneIdx) + (Math.random() - 0.5) * 0.35;
          v.baseSpeedMps = (minMph + Math.random() * (maxMph - minMph)) * 0.44704;
        }
        v.speedMps = v.baseSpeedMps;
        v.targetLane = v.laneOffset; v.blockedTime = 0; v.parkTimer = 0; v.aiState = 'cruise';
        v.brightTails = true;
        v.baseWeight = 1.0;
      }

      this._syncTransform(v);
      const f = this.spline.getFrameAt(v.s);
      updateTrafficLights({root:v.mesh,tailSprites:v.tailSprites,headSprites:v.headSprites,baseWeight:v.baseWeight}, envState, this.config, v.braking, step, viewerPos, f.fwd.x * v.dir, f.fwd.z * v.dir);
    }
  }
}
