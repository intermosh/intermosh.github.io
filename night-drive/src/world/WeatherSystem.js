import * as THREE from 'three';

export class WeatherSystem {
  constructor(worldScene, config) {
    this.scene = worldScene;
    this.config = config;
    this.maxDrops = 1400;

    this.positions = new Float32Array(this.maxDrops * 2 * 3);
    this.drops = new Float32Array(this.maxDrops * 4); // x, y, z, speedSeed

    for (let i = 0; i < this.maxDrops; i++) {
      this.drops[i * 4 + 0] = (Math.random() - 0.5) * 34;
      this.drops[i * 4 + 1] = Math.random() * 18 - 2;
      this.drops[i * 4 + 2] = (Math.random() - 0.5) * 46;
      this.drops[i * 4 + 3] = 0.75 + Math.random() * 0.6;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);

    this.material = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xc8ddd2),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    this.scene.add(this.lines);

    // 3D branched lightning bolt mesh (double-thick core + luminous forks)
    this.boltMaxVerts = 260;
    this.boltPositions = new Float32Array(this.boltMaxVerts * 3);
    this.boltGeo = new THREE.BufferGeometry();
    this.boltAttr = new THREE.BufferAttribute(this.boltPositions, 3);
    this.boltAttr.setUsage(THREE.DynamicDrawUsage);
    this.boltGeo.setAttribute('position', this.boltAttr);
    this.boltMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xddeeff),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.boltMesh = new THREE.LineSegments(this.boltGeo, this.boltMat);
    this.boltMesh.frustumCulled = false;
    this.boltMesh.visible = false;
    this.scene.add(this.boltMesh);

    this.lightningCooldown = 3.2;
    this.lightningTimer = -1;
    this.lightningDuration = 0.44;
    this.lightningDist = 420;
    this.lightningDir = new THREE.Vector3(0, 0.25, -1);
    this._forceStrikeNext = false;
  }

  applyConfig(config) {
    this.config = config;
  }

  triggerLightningNow() {
    this._forceStrikeNext = true;
  }

  _buildBoltGeometry(originPos) {
    let idx = 0;
    const pushSeg = (ax, ay, az, bx, by, bz, thick = true) => {
      if (idx + 12 > this.boltPositions.length) return;
      this.boltPositions[idx++] = ax;
      this.boltPositions[idx++] = ay;
      this.boltPositions[idx++] = az;
      this.boltPositions[idx++] = bx;
      this.boltPositions[idx++] = by;
      this.boltPositions[idx++] = bz;
      if (thick) {
        this.boltPositions[idx++] = ax + 0.55;
        this.boltPositions[idx++] = ay;
        this.boltPositions[idx++] = az + 0.25;
        this.boltPositions[idx++] = bx + 0.55;
        this.boltPositions[idx++] = by;
        this.boltPositions[idx++] = bz + 0.25;
      }
    };

    let cx = originPos.x;
    let cy = originPos.y + 155;
    let cz = originPos.z;
    const steps = 16;
    const dy = 162 / steps;

    for (let s = 0; s < steps; s++) {
      const nx = cx + (Math.random() - 0.5) * 14.5;
      const ny = cy - dy;
      const nz = cz + (Math.random() - 0.5) * 10.5;
      pushSeg(cx, cy, cz, nx, ny, nz);

      // Fork branches
      if (s >= 2 && s <= 11 && Math.random() > 0.52) {
        let bx = nx;
        let by = ny;
        let bz = nz;
        const sideSign = Math.random() > 0.5 ? 1 : -1;
        for (let b = 0; b < 5; b++) {
          const nbx = bx + sideSign * (4 + Math.random() * 8);
          const nby = by - (7 + Math.random() * 6);
          const nbz = bz + (Math.random() - 0.5) * 6;
          pushSeg(bx, by, bz, nbx, nby, nbz);
          bx = nbx;
          by = nby;
          bz = nbz;
        }
      }

      cx = nx;
      cy = ny;
      cz = nz;
    }

    this.boltGeo.setDrawRange(0, idx / 3);
    this.boltAttr.needsUpdate = true;
  }

  update(dt, playerPos, playerFwd, playerRight, speedMps, envState) {
    const wt = this.config?.weather ?? {};
    const rainAmt = envState.rainAmount ?? 0;
    const densityMult = wt.rainStreakDensity ?? 1.0;

    // 1) Lightning & thunder scheduling (only active when raining & lightningEnabled)
    const lightningOn = wt.lightningEnabled !== false && rainAmt > 0.16;
    let lightningFlash = 0;
    let justStruck = false;

    if (lightningOn || this._forceStrikeNext) {
      this.lightningCooldown -= dt * Math.max(0.2, wt.lightningFrequency ?? 1.0);
      if (this.lightningCooldown <= 0 || this._forceStrikeNext) {
        this._forceStrikeNext = false;
        this.lightningTimer = 0;
        this.lightningDist = 260 + Math.random() * 440;
        const sideSpread = (Math.random() - 0.5) * 1.15;
        const strikeOrigin = playerPos
          .clone()
          .addScaledVector(playerFwd, this.lightningDist)
          .addScaledVector(playerRight, this.lightningDist * sideSpread);
        strikeOrigin.y = playerPos.y;
        this._buildBoltGeometry(strikeOrigin);
        this.lightningDir.copy(strikeOrigin).sub(playerPos).normalize();
        this.lightningDir.y = 0.28;
        this.lightningDir.normalize();

        const baseGap = 5.5 + Math.random() * 8.5;
        this.lightningCooldown = baseGap / Math.max(0.25, wt.lightningFrequency ?? 1.0);
        justStruck = true;
      }
    } else {
      this.boltMesh.visible = false;
    }

    if (this.lightningTimer >= 0) {
      this.lightningTimer += dt;
      const t = this.lightningTimer;
      if (t < 0.055) {
        lightningFlash = 0.95;
      } else if (t < 0.105) {
        lightningFlash = 0.15;
      } else if (t < 0.22) {
        lightningFlash = 1.45;
      } else if (t < this.lightningDuration) {
        const u = (t - 0.22) / (this.lightningDuration - 0.22);
        lightningFlash = 1.3 * Math.pow(1.0 - u, 2.2);
      } else {
        this.lightningTimer = -1;
        lightningFlash = 0;
      }
      this.boltMesh.visible = lightningFlash > 0.12;
      this.boltMat.opacity = Math.min(1.0, lightningFlash * 0.95);
    } else {
      this.boltMesh.visible = false;
    }

    if (rainAmt < 0.02 || densityMult <= 0.01) {
      this.lines.visible = false;
      return {
        flash: lightningFlash,
        dir: this.lightningDir,
        justStruck,
        distanceMeters: this.lightningDist,
        thunderVolume: wt.thunderVolume ?? 1.0,
      };
    }

    this.lines.visible = true;
    const activeCount = Math.min(
      this.maxDrops,
      Math.max(40, Math.floor(this.maxDrops * Math.min(1.0, rainAmt * 0.85 * densityMult)))
    );
    this.geometry.setDrawRange(0, activeCount * 2);

    const wind = wt.windStrength ?? 0.35;
    const fallSpeed = 20.0 + rainAmt * 10.0;
    const relFwdSpeed = Math.max(0, speedMps * 0.45);
    const streakLen = 0.55 + rainAmt * 0.55;

    // Orient drops relative to car forward & right
    const rx = playerRight.x;
    const rz = playerRight.z;
    const fx = playerFwd.x;
    const fz = playerFwd.z;

    // Color mixes subtle ambient + headlight glow + lightning flash
    const bright = 0.22 + envState.daylightFactor * 0.24 + envState.headlightFactor * 0.22 + lightningFlash * 0.65;
    this.material.opacity = Math.min(0.65, rainAmt * 0.32 + lightningFlash * 0.25);
    this.material.color.setRGB(
      (envState.skyHorizon.r * 0.5 + 0.55) * bright,
      (envState.skyHorizon.g * 0.5 + 0.62) * bright,
      (envState.skyHorizon.b * 0.5 + 0.58) * bright
    );

    const posArr = this.positions;
    const boxW = 34;
    const boxH = 18;
    const boxD = 46;

    for (let i = 0; i < activeCount; i++) {
      const base = i * 4;
      let lx = this.drops[base + 0];
      let ly = this.drops[base + 1];
      let lz = this.drops[base + 2];
      const seed = this.drops[base + 3];

      ly -= fallSpeed * seed * dt;
      lx += wind * 4.5 * dt;
      lz -= relFwdSpeed * dt;

      if (ly < -1.5) ly += boxH;
      if (lx < -boxW * 0.5) lx += boxW;
      if (lx > boxW * 0.5) lx -= boxW;
      if (lz < -6) lz += boxD;
      if (lz > boxD - 6) lz -= boxD;

      this.drops[base + 0] = lx;
      this.drops[base + 1] = ly;
      this.drops[base + 2] = lz;

      // World space around player camera
      const wx = playerPos.x + rx * lx + fx * lz;
      const wy = playerPos.y + ly;
      const wz = playerPos.z + rz * lx + fz * lz;

      const tailX = wx - rx * wind * 0.22 - fx * (relFwdSpeed * 0.026);
      const tailY = wy + streakLen;
      const tailZ = wz - rz * wind * 0.22 - fz * (relFwdSpeed * 0.026);

      const o = i * 6;
      posArr[o + 0] = wx;
      posArr[o + 1] = wy;
      posArr[o + 2] = wz;
      posArr[o + 3] = tailX;
      posArr[o + 4] = tailY;
      posArr[o + 5] = tailZ;
    }

    this.posAttr.needsUpdate = true;
    return {
      flash: lightningFlash,
      dir: this.lightningDir,
      justStruck,
      distanceMeters: this.lightningDist,
      thunderVolume: wt.thunderVolume ?? 1.0,
    };
  }
}
