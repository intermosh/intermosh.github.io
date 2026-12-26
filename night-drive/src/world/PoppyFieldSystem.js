import * as THREE from 'three';

function seeded(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Builds a single multi-segment grass blade + seed-head stalk geometry (height 0..1)
 * with per-vertex color weights in vTint (0 = dark stalk, 1 = pale seed tip).
 */
function buildGrassStalkGeometry() {
  const positions = [];
  const colors = [];
  const indices = [];

  // Two crossed vertical strips with 4 height segments so they read smoothly from any walk angle
  const segs = 4;
  const strips = [0, Math.PI * 0.48];
  let vBase = 0;

  for (const ang of strips) {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      // Fine organic grass stalk tapering into delicate seed-head tip at t > 0.80
      const w = t > 0.80 ? 0.024 * (1.0 - (t - 0.80) * 3.2) : 0.016 * (1.0 - t * 0.40);
      const halfW = Math.max(0.003, w);
      const y = t;
      const tipMix = t > 0.78 ? Math.min(1.0, (t - 0.78) * 4.5) : 0.0;

      positions.push(-halfW * ca, y, -halfW * sa);
      positions.push(halfW * ca, y, halfW * sa);

      colors.push(tipMix, t, 0);
      colors.push(tipMix, t, 0);
    }
    for (let i = 0; i < segs; i++) {
      const a = vBase + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    vBase += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a poppy flower geometry (height 0..1):
 * dark curved stem (0..0.82) + 5 angled crimson poppy petals forming a cupped bloom (0.78..1.0).
 */
function buildPoppyGeometry() {
  const positions = [];
  const colors = []; // r = 1 for red bloom petal, 0 for dark stem; g = normalized height
  const indices = [];
  let vBase = 0;

  // Stem (2 crossed thin ribbons, 3 segments)
  const stemSegs = 3;
  for (const ang of [0, Math.PI * 0.5]) {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    for (let i = 0; i <= stemSegs; i++) {
      const t = i / stemSegs;
      const y = t * 0.84;
      const hw = 0.015 * (1 - t * 0.25);
      positions.push(-hw * ca, y, -hw * sa);
      positions.push(hw * ca, y, hw * sa);
      colors.push(0.0, y, 0.0);
      colors.push(0.0, y, 0.0);
    }
    for (let i = 0; i < stemSegs; i++) {
      const a = vBase + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vBase += (stemSegs + 1) * 2;
  }

  // Cupped 5-petal poppy flower head at y = 0.82..1.02
  const petals = 5;
  const centerY = 0.83;
  for (let p = 0; p < petals; p++) {
    const a0 = (p / petals) * Math.PI * 2;
    const aL = a0 - 0.42;
    const aR = a0 + 0.42;
    const rOut = 0.19;
    const yOut = 0.96;

    // Base near stem center, two flared outer vertices, rounded tip
    positions.push(0, centerY, 0);
    positions.push(Math.cos(aL) * rOut * 0.72, yOut - 0.02, Math.sin(aL) * rOut * 0.72);
    positions.push(Math.cos(aR) * rOut * 0.72, yOut - 0.02, Math.sin(aR) * rOut * 0.72);
    positions.push(Math.cos(a0) * rOut, yOut + 0.03, Math.sin(a0) * rOut);

    // Inner center slightly darker stamen tint (color.r = 0.45), outer petals vivid crimson (1.0)
    colors.push(0.45, centerY, 0.0);
    colors.push(1.0, yOut, 0.0);
    colors.push(1.0, yOut, 0.0);
    colors.push(1.0, yOut + 0.03, 0.0);

    indices.push(vBase, vBase + 1, vBase + 3, vBase, vBase + 3, vBase + 2);
    vBase += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

class FloraSlotPool {
  constructor(mesh, capacity) {
    this.mesh = mesh;
    this.capacity = capacity;
    this.freeIndices = [];
    for (let i = capacity - 1; i >= 0; i--) {
      this.freeIndices.push(i);
    }
    this.allocatedBySlot = new Map();
    this.hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    this.seedAttr = mesh.geometry.getAttribute('aSeed');
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.hiddenMatrix);
      this.seedAttr.setX(i, (i * 0.6180339) % 1);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.seedAttr.needsUpdate = true;
    this.mesh.frustumCulled = false;
  }

  releaseSlot(slotIdx) {
    const indices = this.allocatedBySlot.get(slotIdx);
    if (!indices) return;
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      this.mesh.setMatrixAt(idx, this.hiddenMatrix);
      this.freeIndices.push(idx);
    }
    this.allocatedBySlot.delete(slotIdx);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  allocateForSlot(slotIdx, items) {
    this.releaseSlot(slotIdx);
    if (!items || items.length === 0) return;
    const assigned = [];
    for (let i = 0; i < items.length; i++) {
      if (this.freeIndices.length === 0) break;
      const idx = this.freeIndices.pop();
      this.mesh.setMatrixAt(idx, items[i].mat);
      this.seedAttr.setX(idx, items[i].seed);
      assigned.push(idx);
    }
    if (assigned.length > 0) {
      this.allocatedBySlot.set(slotIdx, assigned);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.seedAttr.needsUpdate = true;
    }
  }

  clearAll() {
    for (const slotIdx of [...this.allocatedBySlot.keys()]) {
      this.releaseSlot(slotIdx);
    }
  }
}

/**
 * Pooled interactive meadow flora system for the Poppy Field scenario:
 * renders dense tall wild grass, pale seed heads, and red poppies along both sides
 * of the country road, reacting dynamically to player footsteps and breeze in GPU vertex shaders.
 */
export class PoppyFieldSystem {
  constructor(scene, spline, scenarioManager, config) {
    this.scene = scene;
    this.spline = spline;
    this.scenarioManager = scenarioManager;
    this.config = config;

    this.slotStep = 20.0;
    this.activeSlots = new Set();

    this.uniforms = {
      uTime: { value: 0 },
      uCarPos: { value: new THREE.Vector3() },
      uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
      uPlayerFootPos: { value: new THREE.Vector3(0, -999, 0) },
      uPlayerMoveDir: { value: new THREE.Vector2(0, 0) },
      uPlayerActive: { value: 0.0 },
      uBendRadius: { value: 1.95 },
      uBendStrength: { value: 1.25 },
      uWindStrength: { value: 0.35 },
      uHeadlightActive: { value: 0.0 },
      uFogColor: { value: new THREE.Color(0.24, 0.25, 0.28) },
      uFogDensity: { value: 0.56 },
      uSkyHorizon: { value: new THREE.Color(0.32, 0.25, 0.28) },
      uDaylight: { value: 0.0 },
      uDusk: { value: 0.5 },
      uNight: { value: 0.5 },
      uNukeBlastWind: { value: 0.0 },
      uNukeBlastDir: { value: new THREE.Vector2(0, 1) },
      uNukeFlash: { value: 0.0 },
      uNukeBlackout: { value: 0.0 },
    };

    this.grassCap = 7200;
    this.poppyCap = 1600;

    this._initMeshes();
    this.applyConfig(config);
  }

  _makeFloraShader({ isPoppy }) {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        ...this.uniforms,
        uIsPoppy: { value: isPoppy ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute vec3 color;
        varying vec3 vColorAttr;
        varying vec3 vWorldPos;
        varying float vPush;

        uniform float uTime;
        uniform vec3 uPlayerFootPos;
        uniform vec2 uPlayerMoveDir;
        uniform float uPlayerActive;
        uniform float uBendRadius;
        uniform float uBendStrength;
        uniform float uWindStrength;
        uniform float uNukeBlastWind;
        uniform vec2 uNukeBlastDir;

        void main() {
          vColorAttr = color;
          float h = clamp(color.g, 0.0, 1.0);

          vec4 worldBase = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 origin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;

          // Gentle organic breeze ripple across the meadow
          float phase = uTime * (1.55 + aSeed * 0.85) + origin.x * 0.27 + origin.z * 0.23 + aSeed * 6.283;
          float gust = sin(uTime * 0.65 + origin.x * 0.06 + origin.z * 0.05) * 0.5 + 0.5;
          float windAmp = (0.065 + abs(uWindStrength) * 0.14) * (0.55 + 0.65 * gust);
          vec2 windDir = normalize(vec2(0.85 + uWindStrength * 0.4, 0.35));
          float sway = sin(phase) * windAmp + cos(phase * 1.7 + 1.1) * windAmp * 0.35;

          vec3 wp = worldBase.xyz;
          float bendFactor = h * h;
          wp.xz += windDir * sway * bendFactor;

          if (uNukeBlastWind > 0.005) {
            float blastFlutter = sin(uTime * 28.0 + aSeed * 15.0) * 0.18 + 1.0;
            wp.xz += uNukeBlastDir * uNukeBlastWind * 1.1 * bendFactor * blastFlutter;
            wp.y -= min(0.55, uNukeBlastWind * 0.42) * bendFactor;
          }

          // Reactive radial bend away from player footsteps (or nearby vehicle)
          float pushAmt = 0.0;
          if (uPlayerActive > 0.01) {
            vec2 delta = origin.xz - uPlayerFootPos.xz;
            float dist = length(delta);
            float r = max(0.35, uBendRadius);
            if (dist < r) {
              float falloff = 1.0 - smoothstep(0.08, r, dist);
              pushAmt = falloff * uBendStrength * uPlayerActive;
              vec2 pushDir = dist > 0.02 ? delta / dist : vec2(1.0, 0.0);
              // Add slight forward parting bias from walking momentum
              vec2 dir = normalize(pushDir + uPlayerMoveDir * 0.35);
              wp.xz += dir * pushAmt * bendFactor * 0.85;
              wp.y -= min(0.42, pushAmt * 0.34) * bendFactor;
            }
          }

          vPush = pushAmt;
          vWorldPos = wp;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColorAttr;
        varying vec3 vWorldPos;
        varying float vPush;

        uniform float uIsPoppy;
        uniform vec3 uCarPos;
        uniform vec3 uCarFwd;
        uniform float uHeadlightActive;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uSkyHorizon;
        uniform float uDaylight;
        uniform float uDusk;
        uniform float uNight;
        uniform float uNukeFlash;
        uniform float uNukeBlackout;

        void main() {
          float kind = vColorAttr.r;
          float h = vColorAttr.g;

          vec3 col;
          float ambientLift = 0.38 + 0.62 * max(uDaylight, uDusk * 0.82);

          if (uIsPoppy > 0.5) {
            // Stem vs crimson poppy petals (Photo 1 vivid crimson-red popping from dark grass)
            vec3 stemCol = vec3(0.025, 0.036, 0.020) * (0.42 + 0.72 * ambientLift);
            vec3 petalBase = mix(vec3(0.20, 0.015, 0.012), vec3(0.95, 0.048, 0.035), kind);
            vec3 litPetal = petalBase * (0.38 + 0.88 * ambientLift) + uSkyHorizon * vec3(0.35, 0.06, 0.06) * 0.25;
            col = mix(stemCol, litPetal, smoothstep(0.15, 0.55, kind));
          } else {
            // Deep dark meadow grass stalk transitioning delicately to warm oat/cream seed tips (Photo 1)
            vec3 stalkDark = vec3(0.024, 0.028, 0.019) * (0.36 + 0.75 * ambientLift);
            vec3 seedPale = vec3(0.24, 0.21, 0.16) * (0.32 + 0.78 * ambientLift);
            col = mix(stalkDark, seedPale, kind) * (0.58 + 0.48 * h);
            col += uSkyHorizon * 0.045 * kind;
          }

          // Subtle headlight illumination if parked car points at grass edge
          if (uHeadlightActive > 0.02) {
            vec3 toF = vWorldPos - uCarPos;
            float dist = length(toF);
            if (dist < 42.0 && dist > 1.2) {
              float fwdDot = dot(toF / dist, normalize(uCarFwd));
              float beam = smoothstep(0.76, 0.96, fwdDot) * exp(-dist * 0.075);
              col += col * beam * 1.45 * uHeadlightActive;
            }
          }

          float distCam = length(vWorldPos - uCarPos);
          float fogFactor = 1.0 - exp(-distCam * (0.0018 + 0.0018 * uFogDensity));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));

          if (uNukeFlash > 0.001) {
            col += (col * 1.6 + vec3(0.14, 0.10, 0.06)) * uNukeFlash;
          }
          col *= max(1.0 - uNukeBlackout, 0.0);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  _initMeshes() {
    this.group = new THREE.Group();
    this.scene.add(this.group);

    const grassGeo = buildGrassStalkGeometry();
    grassGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(this.grassCap), 1));
    this.grassMat = this._makeFloraShader({ isPoppy: false });
    this.grassMesh = new THREE.InstancedMesh(grassGeo, this.grassMat, this.grassCap);
    this.grassPool = new FloraSlotPool(this.grassMesh, this.grassCap);
    this.group.add(this.grassMesh);

    const poppyGeo = buildPoppyGeometry();
    poppyGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(this.poppyCap), 1));
    this.poppyMat = this._makeFloraShader({ isPoppy: true });
    this.poppyMesh = new THREE.InstancedMesh(poppyGeo, this.poppyMat, this.poppyCap);
    this.poppyPool = new FloraSlotPool(this.poppyMesh, this.poppyCap);
    this.group.add(this.poppyMesh);

    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
    this._tmpScale = new THREE.Vector3();
  }

  applyConfig(config) {
    this.config = config;
    const pf = config?.scenarios?.poppyField ?? {};
    this.uniforms.uBendRadius.value = pf.flowerBendRadius ?? 1.95;
    this.uniforms.uBendStrength.value = pf.flowerBendStrength ?? 1.25;
  }

  rebuildAll() {
    this.grassPool.clearAll();
    this.poppyPool.clearAll();
    this.activeSlots.clear();
  }

  _populateSlot(slotIdx) {
    const s = slotIdx * this.slotStep;
    const st = this.scenarioManager.getStateAt(s);
    const poppyW = st.weights.poppyField ?? 0;

    if (poppyW < 0.08) return;

    const pf = this.config?.scenarios?.poppyField ?? {};
    const density = Math.max(0, Math.min(2.0, pf.flowerDensity ?? 1.0));
    if (density <= 0.02) return;

    const hw = this.spline.roadHalfWidth;
    const f = this.spline.getFrameAt(s);
    const scaleFactor = Math.min(1.0, poppyW * 1.15);

    const grassCount = Math.round(360 * density * scaleFactor);
    const poppyCount = Math.round(78 * density * scaleFactor);

    const grassItems = [];
    const poppyItems = [];

    for (let i = 0; i < grassCount; i++) {
      const seed = slotIdx * 313 + i * 17.3;
      const side = seeded(seed) < 0.5 ? -1 : 1;
      // Dense near walkable meadow zone and organic shoulder (hw-1.85 .. hw+39m)
      const u = seeded(seed + 1.1);
      const latDist = hw - 1.85 + Math.pow(u, 1.38) * 40.5;
      const ds = (seeded(seed + 2.2) - 0.5) * this.slotStep;

      const pos = f.pos
        .clone()
        .addScaledVector(f.fwd, ds)
        .addScaledVector(f.right, side * latDist)
        .addScaledVector(f.up, -0.06);

      const h = (0.76 + seeded(seed + 3.3) * 0.66) * scaleFactor;
      const w = 0.92 + seeded(seed + 4.4) * 0.52;
      this._tmpEuler.set((seeded(seed + 5.5) - 0.5) * 0.14, seeded(seed + 6.6) * Math.PI * 2, 0);
      this._tmpQuat.setFromEuler(this._tmpEuler);
      this._tmpScale.set(w, h, w);

      grassItems.push({
        mat: new THREE.Matrix4().compose(pos, this._tmpQuat, this._tmpScale),
        seed: seeded(seed + 7.7),
      });
    }

    for (let i = 0; i < poppyCount; i++) {
      const seed = slotIdx * 577 + i * 29.1;
      const side = seeded(seed) < 0.5 ? -1 : 1;
      // Poppies cluster naturally in the walkable field zone hw+0.1 .. hw+33m
      const u = seeded(seed + 1.4);
      const latDist = hw + 0.1 + Math.pow(u, 1.22) * 33.0;
      const ds = (seeded(seed + 2.8) - 0.5) * this.slotStep;

      const pos = f.pos
        .clone()
        .addScaledVector(f.fwd, ds)
        .addScaledVector(f.right, side * latDist)
        .addScaledVector(f.up, -0.05);

      const h = (0.74 + seeded(seed + 3.7) * 0.54) * scaleFactor;
      const w = 0.92 + seeded(seed + 4.9) * 0.45;
      this._tmpEuler.set((seeded(seed + 5.1) - 0.5) * 0.16, seeded(seed + 6.2) * Math.PI * 2, 0);
      this._tmpQuat.setFromEuler(this._tmpEuler);
      this._tmpScale.set(w, h, w);

      poppyItems.push({
        mat: new THREE.Matrix4().compose(pos, this._tmpQuat, this._tmpScale),
        seed: seeded(seed + 8.3),
      });
    }

    this.grassPool.allocateForSlot(slotIdx, grassItems);
    this.poppyPool.allocateForSlot(slotIdx, poppyItems);
  }

  update(viewS, camPos, time, envState, carPose, walkFootPos, walkMoveDir, isOnFoot, nukeState = null) {
    const centerSlot = Math.floor(viewS / this.slotStep);
    const minSlot = centerSlot - 5;
    const maxSlot = centerSlot + 11;

    for (const sIdx of [...this.activeSlots]) {
      if (sIdx < minSlot || sIdx > maxSlot) {
        this.grassPool.releaseSlot(sIdx);
        this.poppyPool.releaseSlot(sIdx);
        this.activeSlots.delete(sIdx);
      }
    }

    for (let sIdx = minSlot; sIdx <= maxSlot; sIdx++) {
      if (!this.activeSlots.has(sIdx)) {
        this._populateSlot(sIdx);
        this.activeSlots.add(sIdx);
      }
    }

    this.updateAtmosphere(camPos,time,envState,carPose,walkFootPos,walkMoveDir,isOnFoot,nukeState);
  }

  updateAtmosphere(camPos,time,envState,carPose,walkFootPos,walkMoveDir,isOnFoot,nukeState=null) {
    this.uniforms.uTime.value = time;
    this.uniforms.uCarPos.value.copy(camPos);
    this.uniforms.uCarFwd.value.copy(carPose.fwd);
    this.uniforms.uHeadlightActive.value = envState.headlightFactor * (1.0 - (nukeState?.blackout ?? 0.0));
    this.uniforms.uFogColor.value.copy(envState.fogColor);
    this.uniforms.uFogDensity.value = envState.fogDensity;
    this.uniforms.uSkyHorizon.value.copy(envState.skyHorizon);
    this.uniforms.uDaylight.value = envState.daylightFactor;
    this.uniforms.uDusk.value = envState.duskFactor;
    this.uniforms.uNight.value = envState.nightFactor;
    this.uniforms.uWindStrength.value = this.config?.weather?.windStrength ?? 0.35;
    this.uniforms.uNukeBlastWind.value = nukeState?.blastWind ?? 0.0;
    this.uniforms.uNukeFlash.value = nukeState?.flashIntensity ?? 0.0;
    this.uniforms.uNukeBlackout.value = nukeState?.blackout ?? 0.0;
    if (nukeState?.groundZero) {
      const dx = camPos.x - nukeState.groundZero.x;
      const dz = camPos.z - nukeState.groundZero.z;
      const len = Math.hypot(dx, dz) || 1;
      this.uniforms.uNukeBlastDir.value.set(dx / len, dz / len);
    }

    if (isOnFoot && walkFootPos) {
      this.uniforms.uPlayerFootPos.value.copy(walkFootPos);
      this.uniforms.uPlayerMoveDir.value.set(walkMoveDir?.x ?? 0, walkMoveDir?.z ?? 0);
      this.uniforms.uPlayerActive.value = 1.0;
    } else if (carPose?.pos) {
      // Even when driving near shoulder, tall weeds at the edge sway slightly from slipstream
      this.uniforms.uPlayerFootPos.value.copy(carPose.pos);
      this.uniforms.uPlayerMoveDir.value.set(carPose.fwd.x, carPose.fwd.z);
      this.uniforms.uPlayerActive.value = 0.85;
    } else {
      this.uniforms.uPlayerActive.value = 0.0;
    }
  }
  dispose() {
    this.scene.remove(this.group);
    this.grassMesh.dispose();
    this.poppyMesh.dispose();
    this.grassMesh.geometry.dispose();
    this.poppyMesh.geometry.dispose();
    this.grassMat.dispose();
    this.poppyMat.dispose();
  }

}
