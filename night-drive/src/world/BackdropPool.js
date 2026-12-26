import * as THREE from 'three';
import { createBayWaterMaterial } from './BayWaterMaterial.js';

function seeded(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function createSecondaryAtlas(style = 'downtown') {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = style === 'town' ? '#1c1110' : '#090c10';
  ctx.fillRect(0, 0, w, h);

  const cols = style === 'town' ? 6 : 14;
  const rows = style === 'town' ? 12 : 36;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 2; r < rows - 2; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const rnd = seeded(r * 31.3 + c * 17.7 + (style === 'town' ? 11 : 43));
      const thresh = style === 'town' ? 0.78 : 0.85;
      if (rnd > thresh) {
        const warm = rnd > (style === 'town' ? 0.86 : 0.91);
        ctx.fillStyle = warm ? '#ffd49b' : '#b7d6da';
        ctx.fillRect(c * cw + cw * 0.28, r * ch + ch * 0.3, cw * 0.44, ch * 0.4);
      } else {
        ctx.fillStyle = style === 'town' ? '#120a0a' : '#0d1117';
        ctx.fillRect(c * cw + cw * 0.28, r * ch + ch * 0.3, cw * 0.44, ch * 0.4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSoftLightDotTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255,248,220,1)');
  g.addColorStop(0.28, 'rgba(255,196,120,0.65)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Fixed-capacity, zero-allocation Object Pool ("second-hand" recycler)
 * for InstancedMesh matrix slots indexed by logical slot keys.
 */
class InstanceSlotPool {
  constructor(mesh, capacity) {
    this.mesh = mesh;
    this.capacity = capacity;
    this.freeIndices = [];
    for (let i = capacity - 1; i >= 0; i--) {
      this.freeIndices.push(i);
    }
    this.allocatedBySlot = new Map(); // slotIdx -> number[]
    this.reclaimCount = 0;
    this.reuseCount = 0;
    this.hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.hiddenMatrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.frustumCulled = false;
  }

  releaseSlot(slotIdx) {
    const indices = this.allocatedBySlot.get(slotIdx);
    if (!indices) return;
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      this.mesh.setMatrixAt(idx, this.hiddenMatrix);
      this.freeIndices.push(idx);
      this.reclaimCount++;
    }
    this.allocatedBySlot.delete(slotIdx);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  allocateForSlot(slotIdx, matrices) {
    this.releaseSlot(slotIdx);
    if (!matrices || matrices.length === 0) return;
    const assigned = [];
    for (let i = 0; i < matrices.length; i++) {
      if (this.freeIndices.length === 0) break;
      const idx = this.freeIndices.pop();
      this.mesh.setMatrixAt(idx, matrices[i]);
      assigned.push(idx);
      this.reuseCount++;
    }
    if (assigned.length > 0) {
      this.allocatedBySlot.set(slotIdx, assigned);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  clearAll() {
    for (const slotIdx of [...this.allocatedBySlot.keys()]) {
      this.releaseSlot(slotIdx);
    }
  }

  getStats() {
    return {
      used: this.capacity - this.freeIndices.length,
      capacity: this.capacity,
      reclaimed: this.reclaimCount,
      allocated: this.reuseCount,
    };
  }
}

export class BackdropPool {
  constructor(scene, spline, scenarioManager, config) {
    this.scene = scene;
    this.spline = spline;
    this.scenarioManager = scenarioManager;
    this.config = config;

    this.slotStep = 28.0;
    this.activeSlots = new Set();

    // Shared fog & lighting uniforms across all pooled second-hand backdrops
    this.sharedUniforms = {
      uTime: { value: 0 },
      uCarPos: { value: new THREE.Vector3() },
      uFogColor: { value: new THREE.Color(0.045, 0.068, 0.052) },
      uFogDensity: { value: 0.56 },
      uSkyZenith: { value: new THREE.Color(0.01, 0.015, 0.012) },
      uSkyHorizon: { value: new THREE.Color(0.03, 0.045, 0.036) },
      uDaylight: { value: 0.0 },
      uStreetLights: { value: 1.0 },
      uWetness: { value: 0.24 },
      uWaterReflection: { value: 1.0 },
      uMistyFogBoost: { value: 0.0 },
    };

    this._initMaterials();
    this._initPools();
    this.applyConfig(config);
  }

  _makeInstancedFogMat({ baseColor, emissiveMap = null, emissiveColor = 0xffd2a0, emissiveGain = 0.0, fogScale = 1.0 }) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.sharedUniforms.uTime,
        uCarPos: this.sharedUniforms.uCarPos,
        uFogColor: this.sharedUniforms.uFogColor,
        uFogDensity: this.sharedUniforms.uFogDensity,
        uSkyZenith: this.sharedUniforms.uSkyZenith,
        uSkyHorizon: this.sharedUniforms.uSkyHorizon,
        uDaylight: this.sharedUniforms.uDaylight,
        uStreetLights: this.sharedUniforms.uStreetLights,
        uBaseColor: { value: new THREE.Color(baseColor) },
        uHasMap: { value: emissiveMap ? 1.0 : 0.0 },
        uMap: { value: emissiveMap },
        uEmissiveColor: { value: new THREE.Color(emissiveColor) },
        uEmissiveGain: { value: emissiveGain },
        uFogScale: { value: fogScale },
        uMistyFogBoost: this.sharedUniforms.uMistyFogBoost,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          mat4 m = modelMatrix * instanceMatrix;
          vec4 wp = m * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(m) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;

        uniform vec3 uCarPos;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform float uDaylight;
        uniform float uStreetLights;
        uniform vec3 uBaseColor;
        uniform float uHasMap;
        uniform sampler2D uMap;
        uniform vec3 uEmissiveColor;
        uniform float uEmissiveGain;
        uniform float uFogScale;
        uniform float uMistyFogBoost;

        void main() {
          float hemi = vNormalW.y * 0.5 + 0.5;
          vec3 ambientSky = mix(uSkyZenith * 0.8, uSkyHorizon * 1.15, hemi);
          vec3 col = uBaseColor * (0.28 + 0.72 * uDaylight) + ambientSky * uBaseColor * 2.2;

          if (uHasMap > 0.5) {
            vec3 tex = texture2D(uMap, vUv * vec2(1.0, 1.8)).rgb;
            float winMask = smoothstep(0.32, 0.72, max(tex.r, max(tex.g, tex.b)));
            vec3 dayFacade = mix(uBaseColor, tex * 0.65, 0.65);
            vec3 nightEmit = tex * uEmissiveColor * uEmissiveGain * (0.12 + 0.88 * uStreetLights);
            col = mix(col, dayFacade * (0.35 + 0.65 * uDaylight) + ambientSky * 0.14, 0.55);
            col += nightEmit * winMask;
          }

          float dist = length(vWorldPos - uCarPos);
          float mistyCoeff = uMistyFogBoost * 0.0108;
          float fogFactor = 1.0 - exp(-dist * ((0.0012 + 0.0011 * uFogDensity) * uFogScale + mistyCoeff));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.985));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  _initMaterials() {
    this.texTownAtlas = createSecondaryAtlas('town');
    this.texCityAtlas = createSecondaryAtlas('downtown');
    this.texLightDot = createSoftLightDotTexture();

    this.matTerrain = this._makeInstancedFogMat({
      baseColor: 0x0b150e,
      fogScale: 0.95,
    });
    this.matFoliage = this._makeInstancedFogMat({
      baseColor: 0x08110b,
      fogScale: 1.0,
    });
    this.matSuburban = this._makeInstancedFogMat({
      baseColor: 0x1b1212,
      emissiveMap: this.texTownAtlas,
      emissiveColor: 0xffcfa0,
      emissiveGain: 0.65,
      fogScale: 1.02,
    });
    this.matSkyline = this._makeInstancedFogMat({
      baseColor: 0x0b0f14,
      emissiveMap: this.texCityAtlas,
      emissiveColor: 0xffe0b8,
      emissiveGain: 0.88,
      fogScale: 0.92,
    });

    // Bay Water surface shader under bridge spans
    this.matWater = createBayWaterMaterial(this.sharedUniforms);

    // Pooled distant glow lights (coastline across water / deep street lights)
    this.matDistantLight = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMap: { value: this.texLightDot },
        uOpacity: { value: 0.65 },
        uCarPos: this.sharedUniforms.uCarPos,
        uFogDensity: this.sharedUniforms.uFogDensity,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        uniform sampler2D uMap;
        uniform float uOpacity;
        uniform vec3 uCarPos;
        uniform float uFogDensity;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float dist = length(vWorldPos - uCarPos);
          float atten = exp(-dist * (0.0012 + 0.0008 * uFogDensity));
          float op = uOpacity * atten;
          gl_FragColor = vec4(tex.rgb * op, tex.a * op);
        }
      `,
    });
  }

  _initPools() {
    this.group = new THREE.Group();
    this.scene.add(this.group);

    // 1) Lateral Terrain Slices (level ground extending cleanly to lateral horizon without step seams)
    const geoGround = new THREE.BoxGeometry(1, 1, 1);
    this.terrainMesh = new THREE.InstancedMesh(geoGround, this.matTerrain, 320);
    this.terrainPool = new InstanceSlotPool(this.terrainMesh, 320);
    this.group.add(this.terrainMesh);

    // 2) Rolling Organic Hill Domes (smooth rounded ridge silhouettes for parkways & highways)
    const geoHill = new THREE.SphereGeometry(1, 12, 8);
    this.hillMesh = new THREE.InstancedMesh(geoHill, this.matTerrain, 360);
    this.hillPool = new InstanceSlotPool(this.hillMesh, 360);
    this.group.add(this.hillMesh);

    // 3) Bay Water Plane Slices under bridges
    const geoWater = new THREE.PlaneGeometry(1, 1);
    geoWater.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.InstancedMesh(geoWater, this.matWater, 180);
    this.waterPool = new InstanceSlotPool(this.waterMesh, 180);
    this.group.add(this.waterMesh);

    // 4) Second-Hand Forest Masses / Tree Ridges
    const geoFoliage = new THREE.DodecahedronGeometry(1, 1);
    this.foliageMesh = new THREE.InstancedMesh(geoFoliage, this.matFoliage, 960);
    this.foliagePool = new InstanceSlotPool(this.foliageMesh, 960);
    this.group.add(this.foliageMesh);

    // 5) Second-Hand Suburban & Town Secondary Buildings
    const geoBox = new THREE.BoxGeometry(1, 1, 1);
    this.suburbanMesh = new THREE.InstancedMesh(geoBox, this.matSuburban, 640);
    this.suburbanPool = new InstanceSlotPool(this.suburbanMesh, 640);
    this.group.add(this.suburbanMesh);

    // 6) Second-Hand Downtown Skyscraper Blocks (2nd & 3rd depth rows)
    this.skylineMesh = new THREE.InstancedMesh(geoBox, this.matSkyline, 720);
    this.skylinePool = new InstanceSlotPool(this.skylineMesh, 720);
    this.group.add(this.skylineMesh);

    // 7) Distant Horizon & Coastline Light Clusters (billboarded quads)
    const geoLight = new THREE.PlaneGeometry(1, 1);
    this.lightMesh = new THREE.InstancedMesh(geoLight, this.matDistantLight, 560);
    this.lightPool = new InstanceSlotPool(this.lightMesh, 560);
    this.group.add(this.lightMesh);

    this._tmpMat = new THREE.Matrix4();
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpScale = new THREE.Vector3();
    this._tmpEuler = new THREE.Euler();
  }

  applyConfig(config) {
    this.config = config;
    const bp = config?.backdropPool ?? {};
    this.group.visible = bp.enabled !== false;
    this.sharedUniforms.uWaterReflection.value = bp.waterReflectionStrength ?? 1.0;
  }

  rebuildAll() {
    this.terrainPool.clearAll();
    this.hillPool.clearAll();
    this.waterPool.clearAll();
    this.foliagePool.clearAll();
    this.suburbanPool.clearAll();
    this.skylinePool.clearAll();
    this.lightPool.clearAll();
    this.activeSlots.clear();
  }

  getPoolStats() {
    return {
      activeSlots: this.activeSlots.size,
      pools: {
        terrain: this.terrainPool.getStats(),
        hills: this.hillPool.getStats(),
        water: this.waterPool.getStats(),
        foliage: this.foliagePool.getStats(),
        suburban: this.suburbanPool.getStats(),
        skyline: this.skylinePool.getStats(),
        lights: this.lightPool.getStats(),
      },
    };
  }

  _composeMatrix(pos, yaw, pitch, roll, sx, sy, sz) {
    this._tmpEuler.set(pitch, yaw, roll, 'YXZ');
    this._tmpQuat.setFromEuler(this._tmpEuler);
    this._tmpScale.set(sx, sy, sz);
    return new THREE.Matrix4().compose(pos, this._tmpQuat, this._tmpScale);
  }

  _populateSlot(slotIdx) {
    const s = slotIdx * this.slotStep;
    const f = this.spline.getFrameAt(s);
    const st = this.scenarioManager.getStateAt(s);
    const w = st.weights;

    const bp = this.config?.backdropPool ?? {};
    const latExtent = Math.max(80, bp.lateralExtentMeters ?? 240);
    const relief = bp.terrainReliefHeight ?? 9.5;
    const cityFill = bp.cityFillDensity ?? 1.0;
    const forestFill = bp.forestFillDensity ?? 1.0;

    const hw = this.spline.roadHalfWidth;
    const sliceLen = this.slotStep + 6.0;

    const terrainMats = [];
    const hillMats = [];
    const waterMats = [];
    const foliageMats = [];
    const suburbanMats = [];
    const skylineMats = [];
    const lightMats = [];

    // A) Continuous Lateral Water under Bridge OR Level Lateral Ground + Rolling Organic Hills
    if (w.bridge > 0.35) {
      const waterPos = f.pos.clone().addScaledVector(f.up, -14.5);
      waterMats.push(this._composeMatrix(waterPos, f.yaw, 0, 0, latExtent * 2.4, 1, sliceLen));

      // Distant coastline hills & shoreline lights across the bay on both far banks
      for (const side of [-1, 1]) {
        const hSeed = slotIdx * 43 + side * 19;
        if (seeded(hSeed) > 0.25) {
          const coastPos = f.pos
            .clone()
            .addScaledVector(f.right, side * (latExtent * 0.72 + seeded(hSeed + 1) * 45))
            .addScaledVector(f.up, -14.5);
          hillMats.push(
            this._composeMatrix(
              coastPos,
              f.yaw,
              0,
              0,
              46 + seeded(hSeed + 2) * 32,
              12 + seeded(hSeed + 3) * 14,
              52 + seeded(hSeed + 4) * 30
            )
          );
        }

        const count = 2;
        for (let k = 0; k < count; k++) {
          const seed = slotIdx * 31 + side * 7 + k * 13;
          const distLat = 95 + seeded(seed) * (latExtent * 0.75);
          const lPos = f.pos
            .clone()
            .addScaledVector(f.right, side * distLat)
            .addScaledVector(f.up, -11.5 + seeded(seed + 1) * 5.0)
            .addScaledVector(f.fwd, (seeded(seed + 2) - 0.5) * this.slotStep);
          const ls = 2.6 + seeded(seed + 3) * 2.8;
          lightMats.push(this._composeMatrix(lPos, f.yaw, 0, 0, ls, ls, 1));
        }
      }
    }

    if (w.bridge < 0.85) {
      const sideSpan = latExtent * 1.05;
      const urbanFlatness = w.townStreet + w.downtown + (w.sunsetStreet ?? 0) + (w.urbanRail ?? 0);
      const ruralW = (w.poppyField ?? 0) + (w.mistyCountryRoad ?? 0) + (w.pylonSteppe ?? 0);

      for (const side of [-1, 1]) {
        // Level continuous ground base anchored cleanly under rural road verge so organic edge fade never shows a seam
        const groundY = -1.45 - w.bridge * 1.8 + Math.min(1, ruralW) * 0.21;
        const ruralTuck = Math.min(1, ruralW) * 2.6;
        const gPos = f.pos
          .clone()
          .addScaledVector(f.right, side * (hw + 0.35 - ruralTuck + sideSpan * 0.5))
          .addScaledVector(f.up, groundY);
        terrainMats.push(
          this._composeMatrix(gPos, f.yaw, 0, 0, sideSpan, 2.4, sliceLen)
        );

        // Smooth rounded hills in treeAvenue, powerlineHighway, and outer town backdrop
        // (Keep poppyField, mistyCountryRoad, and pylonSteppe open/flat so horizons match photos)
        const hillWeight =
          (w.treeAvenue + w.powerlineHighway * 1.1 + w.townStreet * 0.45) *
          (1.0 - urbanFlatness * 0.45) *
          (1.0 - Math.min(1, ruralW * 1.3));
        if (hillWeight > 0.12 && relief > 0.5) {
          const hCount = w.powerlineHighway > 0.4 || w.treeAvenue > 0.4 ? 2 : 1;
          for (let hIdx = 0; hIdx < hCount; hIdx++) {
            const seed = slotIdx * 37 + side * 61 + hIdx * 17;
            const latOff = hw + 38 + hIdx * 42 + seeded(seed + 1) * (latExtent * 0.36);
            const hRadiusX = 30 + hIdx * 14 + seeded(seed + 2) * 24;
            const hHeight =
              (5.5 + relief * 1.25 * (0.5 + seeded(seed + 3) * 0.7)) * Math.min(1.1, hillWeight);
            const hRadiusZ = 38 + seeded(seed + 4) * 28;
            const hPos = f.pos
              .clone()
              .addScaledVector(f.right, side * latOff)
              .addScaledVector(f.up, -2.5)
              .addScaledVector(f.fwd, (seeded(seed + 5) - 0.5) * this.slotStep);
            hillMats.push(
              this._composeMatrix(hPos, seeded(seed + 6) * 1.5, 0, 0, hRadiusX, hHeight, hRadiusZ)
            );
          }
        }
      }
    }

    // B) Second-Hand Forest Mass Ridges (TreeAvenue + PowerlineHighway + Town outer rim + soft Misty Road right trees)
    const mistyForest = (w.mistyCountryRoad ?? 0) > 0.45 ? (w.mistyCountryRoad ?? 0) * 0.25 : 0.0;
    const forestWeight = w.treeAvenue + w.powerlineHighway * 0.95 + w.townStreet * 0.35 + mistyForest;
    if (forestWeight > 0.12 && forestFill > 0.05) {
      const clusterPerSide = Math.max(1, Math.round((2 + forestWeight * 2.2) * forestFill));
      const sides = (w.mistyCountryRoad ?? 0) > 0.5 && w.treeAvenue < 0.2 ? [1] : [-1, 1];
      for (const side of sides) {
        for (let k = 0; k < clusterPerSide; k++) {
          const seed = slotIdx * 53 + side * 101 + k * 29;
          const tier = k % 2;
          const latDist =
            hw + 20 + tier * 24 + seeded(seed + 1) * Math.min(95, latExtent * 0.42);
          const rad = (8.5 + tier * 5.5 + seeded(seed + 2) * 8.5) * (0.7 + 0.3 * forestWeight);
          const h = rad * (0.85 + seeded(seed + 3) * 0.48);
          const lift = relief * 0.18 * tier;

          const pos = f.pos
            .clone()
            .addScaledVector(f.right, side * latDist)
            .addScaledVector(f.up, h * 0.34 + lift)
            .addScaledVector(f.fwd, (seeded(seed + 4) - 0.5) * this.slotStep);

          foliageMats.push(
            this._composeMatrix(pos, seeded(seed + 5) * 3.1, 0, 0, rad * 1.15, h, rad * 1.2)
          );
        }
      }

      // Subtle distant warm hillside pinpoint lights deep past trees in TreeAvenue / PowerlineHighway
      if (w.treeAvenue > 0.35 || w.powerlineHighway > 0.35) {
        for (const side of [-1, 1]) {
          const lSeed = slotIdx * 79 + side * 23;
          if (seeded(lSeed) > 0.48) {
            const lPos = f.pos
              .clone()
              .addScaledVector(f.right, side * (hw + 44 + seeded(lSeed + 1) * 75))
              .addScaledVector(f.up, 2.2 + seeded(lSeed + 2) * 6.0)
              .addScaledVector(f.fwd, (seeded(lSeed + 3) - 0.5) * this.slotStep);
            lightMats.push(this._composeMatrix(lPos, f.yaw, 0, 0, 1.8, 1.8, 1));
          }
        }
      }
    }

    // C) Second-Hand Suburban & Town Secondary Blocks (strictly for TownStreet side alleys & outer town blocks!)
    const townWeight = w.townStreet + (w.sunsetStreet ?? 0);
    if (townWeight > 0.22 && cityFill > 0.05) {
      const countPerSide = Math.max(1, Math.round((1 + townWeight * 2) * cityFill));
      for (const side of [-1, 1]) {
        for (let k = 0; k < countPerSide; k++) {
          const seed = slotIdx * 67 + side * 149 + k * 37;
          const latDist = hw + 24 + seeded(seed + 1) * Math.min(110, latExtent * 0.50);
          const bw = 11 + seeded(seed + 2) * 13;
          const bh = (5.5 + seeded(seed + 3) * 7.5) * (0.65 + 0.35 * townWeight);
          const bd = 13 + seeded(seed + 4) * 13;
          const pos = f.pos
            .clone()
            .addScaledVector(f.right, side * latDist)
            .addScaledVector(f.up, bh * 0.5 - 0.2)
            .addScaledVector(f.fwd, (seeded(seed + 5) - 0.5) * this.slotStep);
          suburbanMats.push(this._composeMatrix(pos, f.yaw, 0, 0, bw, bh, bd));

          if (k === 0) {
            const lPos = pos.clone().addScaledVector(f.up, bh * 0.3).addScaledVector(f.right, -side * (bw * 0.45));
            lightMats.push(this._composeMatrix(lPos, f.yaw, 0, 0, 2.0, 2.0, 1));
          }
        }
      }
    }

    // D) Second-Hand Downtown Skyscraper Canyon Depth (2nd & 3rd depth rows + distant urban skyline!)
    const cityWeight = w.downtown + (w.urbanRail ?? 0);
    if (cityWeight > 0.25 && cityFill > 0.05) {
      const dtCfg = this.config?.scenarios?.downtown ?? {};
      const hScale = dtCfg.skyscraperHeight ?? 1.0;
      const countPerSide = Math.max(1, Math.round(3 * cityWeight * cityFill));

      for (const side of [-1, 1]) {
        for (let k = 0; k < countPerSide; k++) {
          const seed = slotIdx * 83 + side * 211 + k * 41;
          const row = k % 2;
          const latDist = hw + 28 + row * 28 + seeded(seed + 1) * Math.min(115, latExtent * 0.55);
          const bw = 15 + seeded(seed + 2) * 14;
          const bh = (24 + row * 18 + seeded(seed + 3) * 56) * hScale * (0.5 + 0.5 * cityWeight);
          const bd = 16 + seeded(seed + 4) * 12;

          const pos = f.pos
            .clone()
            .addScaledVector(f.right, side * latDist)
            .addScaledVector(f.up, bh * 0.5 - 0.2)
            .addScaledVector(f.fwd, (seeded(seed + 5) - 0.5) * this.slotStep);

          skylineMats.push(this._composeMatrix(pos, f.yaw, 0, 0, bw, bh, bd));
        }

        // Cross-street distant warm glow lights in alleys
        const lSeed = slotIdx * 91 + side * 17;
        const lPos = f.pos
          .clone()
          .addScaledVector(f.right, side * (hw + 32 + seeded(lSeed) * 55))
          .addScaledVector(f.up, 4.5 + seeded(lSeed + 1) * 8.0);
        lightMats.push(this._composeMatrix(lPos, f.yaw, 0, 0, 3.2, 3.2, 1));
      }
    }

    this.terrainPool.allocateForSlot(slotIdx, terrainMats);
    this.hillPool.allocateForSlot(slotIdx, hillMats);
    this.waterPool.allocateForSlot(slotIdx, waterMats);
    this.foliagePool.allocateForSlot(slotIdx, foliageMats);
    this.suburbanPool.allocateForSlot(slotIdx, suburbanMats);
    this.skylinePool.allocateForSlot(slotIdx, skylineMats);
    this.lightPool.allocateForSlot(slotIdx, lightMats);
    this.activeSlots.add(slotIdx);
  }

  _releaseSlot(slotIdx) {
    this.terrainPool.releaseSlot(slotIdx);
    this.hillPool.releaseSlot(slotIdx);
    this.waterPool.releaseSlot(slotIdx);
    this.foliagePool.releaseSlot(slotIdx);
    this.suburbanPool.releaseSlot(slotIdx);
    this.skylinePool.releaseSlot(slotIdx);
    this.lightPool.releaseSlot(slotIdx);
    this.activeSlots.delete(slotIdx);
  }

  update(playerS, playerPos, envState, time) {
    const bp = this.config?.backdropPool ?? {};
    this.group.visible = bp.enabled !== false;
    if (!this.group.visible) return;

    // Sync shared fog/lighting uniforms
    this.sharedUniforms.uTime.value = time;
    this.sharedUniforms.uCarPos.value.copy(playerPos);
    this.sharedUniforms.uFogColor.value.copy(envState.fogColor);
    this.sharedUniforms.uFogDensity.value = envState.fogDensity;
    this.sharedUniforms.uSkyZenith.value.copy(envState.skyZenith);
    this.sharedUniforms.uSkyHorizon.value.copy(envState.skyHorizon);
    this.sharedUniforms.uDaylight.value = envState.daylightFactor;
    this.sharedUniforms.uStreetLights.value = envState.streetLightFactor;
    this.sharedUniforms.uWetness.value = envState.wetness;
    this.sharedUniforms.uWaterReflection.value = bp.waterReflectionStrength ?? 1.0;
    this.sharedUniforms.uMistyFogBoost.value = envState.mistyWeight ?? 0.0;

    const dlGain = bp.distantLightsIntensity ?? 1.0;
    this.matDistantLight.uniforms.uOpacity.value = Math.min(
      1.0,
      (0.10 + 0.72 * envState.streetLightFactor) * dlGain
    );

    const farSight = Math.max(500, bp.farSightMeters ?? 1020);
    const minSlot = Math.floor((playerS - 180) / this.slotStep);
    const maxSlot = Math.floor((playerS + farSight) / this.slotStep);

    // 1) Recycle slots behind/too far ahead back to pool first (zero-churn second-hand reuse)
    for (const sIdx of this.activeSlots) {
      if (sIdx < minSlot || sIdx > maxSlot) {
        this._releaseSlot(sIdx);
      }
    }

    // 2) Populate missing slots ahead using recycled pool instances
    for (let sIdx = minSlot; sIdx <= maxSlot; sIdx++) {
      if (!this.activeSlots.has(sIdx)) {
        this._populateSlot(sIdx);
      }
    }
  }
}
