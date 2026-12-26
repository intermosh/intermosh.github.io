import * as THREE from 'three';
import { DEFAULT_CATALOG, normalizeCatalog } from '../npc/NpcCatalog.js';

const SPLATS_PER_NPC = 180;
const MAX_ACTIVE_NPCS = 26;
const MAX_SPLATS = MAX_ACTIVE_NPCS * SPLATS_PER_NPC;

function seeded(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// Build canonical Gaussian Splat anatomical template (~180 anisotropic 3D Gaussians per pedestrian)
function buildSplatTemplate() {
  const splats = [];
  const addPart = (bone, count, fn) => {
    for (let i = 0; i < count; i++) {
      splats.push({ bone, ...fn(i, count) });
    }
  };

  // Bone 0: Head + Hair + Neck (28 splats)
  addPart(0, 28, (i) => {
    const u = seeded(i * 3.1 + 1);
    const v = seeded(i * 5.7 + 2);
    const w = seeded(i * 7.3 + 3);
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = 0.062 + w * 0.032;
    const x = Math.sin(phi) * Math.cos(theta) * r * 0.85;
    const y = Math.cos(phi) * r * 1.15;
    const z = Math.sin(phi) * Math.sin(theta) * r * 0.90;
    const isHair = y > 0.028 || z > 0.025;
    return {
      lx: x,
      ly: y,
      lz: z,
      rx: 0.034 + w * 0.014,
      ry: 0.040 + u * 0.015,
      part: isHair ? 'hair' : 'skin',
      alpha: 0.92,
    };
  });

  // Bone 1: Torso / Coat / Collar (60 splats)
  addPart(1, 60, (i, n) => {
    const t = i / n;
    const u = seeded(i * 11.1 + 5);
    const v = seeded(i * 13.7 + 7);
    const h = (t - 0.5) * 0.58; // -0.29 .. +0.29
    const taper = 1.0 - Math.max(0, -h) * 0.35 + Math.max(0, h) * 0.32;
    const ang = u * Math.PI * 2;
    const radX = (0.105 + v * 0.045) * taper;
    const radZ = (0.068 + v * 0.032) * taper;
    const isCollar = h > 0.20;
    return {
      lx: Math.cos(ang) * radX,
      ly: h,
      lz: Math.sin(ang) * radZ,
      rx: 0.062 + v * 0.024,
      ry: 0.078 + u * 0.026,
      part: isCollar ? 'accent' : 'coat',
      alpha: 0.90,
    };
  });

  // Bone 2 & 3: Left & Right Arms (20 splats each)
  for (const [boneId, seedOff] of [
    [2, 100],
    [3, 200],
  ]) {
    addPart(boneId, 20, (i, n) => {
      const t = i / (n - 1);
      const u = seeded(i * 4.3 + seedOff);
      const v = seeded(i * 6.9 + seedOff);
      const isHand = t > 0.84;
      return {
        lx: (u - 0.5) * 0.036,
        ly: -t * 0.56,
        lz: (v - 0.5) * 0.036,
        rx: isHand ? 0.028 : 0.038,
        ry: isHand ? 0.032 : 0.066,
        part: isHand ? 'skin' : 'coat',
        alpha: 0.89,
      };
    });
  }

  // Bone 4 & 5: Left & Right Legs (26 splats each)
  for (const [boneId, seedOff] of [
    [4, 300],
    [5, 400],
  ]) {
    addPart(boneId, 26, (i, n) => {
      const t = i / (n - 1);
      const u = seeded(i * 8.1 + seedOff);
      const v = seeded(i * 9.7 + seedOff);
      const isShoe = t > 0.89;
      return {
        lx: (u - 0.5) * 0.044,
        ly: -t * 0.84,
        lz: (v - 0.5) * 0.046 + (isShoe ? -0.04 : 0),
        rx: isShoe ? 0.044 : 0.046,
        ry: isShoe ? 0.032 : 0.078,
        part: isShoe ? 'hair' : 'pants',
        alpha: 0.92,
      };
    });
  }

  return splats;
}

const TEMPLATE_SPLATS = buildSplatTemplate();

export class GaussianNpcSystem {
  constructor(worldScene, spline, scenarioManager, config, catalog = DEFAULT_CATALOG) {
    this.scene = worldScene;
    this.spline = spline;
    this.scenarioManager = scenarioManager;
    this.config = config;
    this.catalog = normalizeCatalog(catalog);

    this.npcs = [];
    this.customNpcs = [];
    this.builtSectors = new Set();
    this.sectorLength = 48;
    this._customIdSeq = 1;

    this._buildInstancedMesh();

    // Reusable temp objects to keep render zero-allocation
    this._camFwd = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._toCam = new THREE.Vector3();
    this._tmpVec = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._sortPairs = [];
    for (let i = 0; i < MAX_SPLATS; i++) {
      this._sortPairs.push({ idx: i, depth: 0 });
    }
    this._rawCenters = new Float32Array(MAX_SPLATS * 3);
    this._rawScaleAngle = new Float32Array(MAX_SPLATS * 3);
    this._rawColorAlpha = new Float32Array(MAX_SPLATS * 4);
  }

  _buildInstancedMesh() {
    const baseGeo = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseGeo.index;
    geo.attributes.position = baseGeo.attributes.position;
    geo.attributes.uv = baseGeo.attributes.uv;
    geo.instanceCount = 0;

    this.aCenter = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 3), 3);
    this.aCenter.setUsage(THREE.DynamicDrawUsage);
    this.aScaleAngle = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 3), 3);
    this.aScaleAngle.setUsage(THREE.DynamicDrawUsage);
    this.aColorAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 4), 4);
    this.aColorAlpha.setUsage(THREE.DynamicDrawUsage);

    geo.setAttribute('aCenter', this.aCenter);
    geo.setAttribute('aScaleAngle', this.aScaleAngle);
    geo.setAttribute('aColorAlpha', this.aColorAlpha);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uSplatScale: { value: 1.0 },
        uSoftness: { value: 1.0 },
        uFogColor: { value: new THREE.Color(0x101412) },
        uFogDensity: { value: 0.0012 },
      },
      vertexShader: `
        attribute vec3 aCenter;
        attribute vec3 aScaleAngle;
        attribute vec4 aColorAlpha;

        uniform vec3 uCamRight;
        uniform vec3 uCamUp;
        uniform float uSplatScale;

        varying vec2 vQuad;
        varying vec4 vColorAlpha;
        varying float vDepth;

        void main() {
          vQuad = position.xy;
          vColorAlpha = aColorAlpha;

          float rx = aScaleAngle.x * uSplatScale * 2.15;
          float ry = aScaleAngle.y * uSplatScale * 2.15;
          float ang = aScaleAngle.z;
          float c = cos(ang);
          float s = sin(ang);

          vec2 local = vec2(position.x * rx, position.y * ry);
          vec2 rot = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
          vec3 worldPos = aCenter + uCamRight * rot.x + uCamUp * rot.y;

          vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
          vDepth = -mvPos.z;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uSoftness;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec2 vQuad;
        varying vec4 vColorAlpha;
        varying float vDepth;

        void main() {
          // True 3D Gaussian Splatting anisotropic exponential falloff over 2.55 sigma
          vec2 sigmaCoord = vQuad * (2.55 / max(0.35, uSoftness));
          float r2 = dot(sigmaCoord, sigmaCoord);
          if (r2 > 6.6) discard;
          float gauss = exp(-0.5 * r2);
          float alpha = vColorAlpha.a * gauss;
          if (alpha < 0.015) discard;

          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
          vec3 col = mix(vColorAlpha.rgb, uFogColor, clamp(fogFactor, 0.0, 0.98));
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  applyCatalog(catalog) {
    this.catalog = normalizeCatalog(catalog);
    this.customNpcs = []; this.npcs = []; this.builtSectors.clear();
    this.mesh.geometry.instanceCount = 0;
  }

  _profile(id) { return this.catalog.profiles.find(p => p.id === id) || this.catalog.profiles[0]; }
  _chooseProfile(seed) {
    const profiles = this.catalog.profiles;
    const total = profiles.reduce((n, p) => n + p.weight, 0);
    if (total <= 0) return null;
    let n = seeded(seed) * total;
    for (const p of profiles) { n -= p.weight; if (n < 0) return p; }
    return profiles[profiles.length - 1];
  }

  applyConfig(config) {
    const prevDens = this.config?.npcAi?.density;
    this.config = config;
    const nextDens = config?.npcAi?.density;
    if (prevDens !== nextDens) {
      this.rebuildAmbientPopulation();
    }
  }

  rebuildAmbientPopulation() {
    this.npcs = [...this.customNpcs];
    this.builtSectors.clear();
  }

  clearAll() {
    this.npcs = [];
    this.customNpcs = [];
    this.builtSectors.clear();
    this.mesh.geometry.instanceCount = 0;
  }

  clearCustomNpcs() {
    this.customNpcs = [];
    this.npcs = this.npcs.filter((n) => !n.isCustom);
  }

  spawnCustomNpcAhead(playerS, camYaw = 0, options = {}) {
    const st = this.scenarioManager.getStateAt(playerS + 14);
    const hasBuildings = (st.weights.townStreet ?? 0) + (st.weights.downtown ?? 0) + (st.weights.sunsetStreet ?? 0) + (st.weights.urbanRail ?? 0) > 0.18;
    if (!hasBuildings && !options.forceAnywhere) {
      return { ok: false, reason: 'no_buildings' };
    }

    const hw = this.spline.roadHalfWidth;
    const side = options.side ?? (Math.sin(camYaw) > 0.15 ? 1 : -1);
    const s = Math.max(0, playerS + (options.distanceAhead ?? 7.8));
    const lat = side * (hw + 1.85);
    const npc = this._createNpcRecord({
      id: `custom-${this._customIdSeq++}`,
      s,
      lat,
      archetypeKey: options.archetype || this.catalog.profiles[0].id,
      walkDir: options.walkDir ?? -1,
      sectorIdx: -999,
      isCustom: true,
      hostileBehavior: options.hostileBehavior || null,
    });
    this.customNpcs.push(npc);
    this.npcs.push(npc);
    return { ok: true, id: npc.id, s: Math.round(s) };
  }

  _createNpcRecord({ id, s, lat, archetypeKey, walkDir, sectorIdx, isCustom = false, hostileBehavior = null }) {
    const profile = this._profile(archetypeKey);
    const asRgb = (hex) => [1,3,5].map(i => parseInt(hex.slice(i, i+2),16) / 255);
    const arch = {pitch:profile.behavior.pitch};
    for (const k of ['coat','pants','skin','hair','accent']) arch[k] = asRgb(profile.figure[k]);
    const f = this.spline.getFrameAt(s);
    const pos = f.pos.clone().addScaledVector(f.right, lat);
    const yaw = f.yaw + (walkDir > 0 ? Math.PI : 0);

    return {
      id,
      s,
      lat,
      baseLat: lat,
      walkDir,
      sectorIdx,
      isCustom,
      hostileBehavior: hostileBehavior || (profile.behavior.hostileBehavior !== 'inherit' ? profile.behavior.hostileBehavior : null),
      profile,
      archetype: profile.id,
      palette: arch,
      pos,
      yaw,
      walkPhase: seeded(s * 3.7 + lat) * Math.PI * 2,
      state: 'idle', // 'idle' | 'friendly' | 'hostile'
      stateTimer: 0,
      greetTimer: 0,
      voiceCooldown: 0,
      heightScale: profile.figure.height * (0.96 + seeded(s * 1.9 + lat * 2.1) * 0.08),
      hp: 3,
      hitFlash: 0,
      lastKnownPlayerPos: new THREE.Vector3(),
    };
  }

  _ensureSectors(viewS) {
    const cfg = this.config?.npcAi ?? {};
    if (cfg.enabled === false) {
      this.npcs = [...this.customNpcs];
      this.builtSectors.clear();
      return;
    }

    const density = Math.max(0, Math.min(3.0, cfg.density ?? 1.2));
    const curSec = Math.floor(viewS / this.sectorLength);
    const minSec = Math.max(0, curSec - 2);
    const maxSec = curSec + 4;

    for (const sec of Array.from(this.builtSectors)) {
      if (sec < minSec || sec > maxSec) {
        this.builtSectors.delete(sec);
        this.npcs = this.npcs.filter((n) => n.isCustom || n.sectorIdx !== sec);
      }
    }

    const hw = this.spline.roadHalfWidth;

    for (let sec = minSec; sec <= maxSec; sec++) {
      if (this.builtSectors.has(sec)) continue;
      this.builtSectors.add(sec);
      if (density <= 0.02) continue;

      const sMid = (sec + 0.5) * this.sectorLength;
      const st = this.scenarioManager.getStateAt(sMid);
      const buildingWeight = (st.weights.townStreet ?? 0) + (st.weights.downtown ?? 0) + (st.weights.sunsetStreet ?? 0) + (st.weights.urbanRail ?? 0);
      if (buildingWeight < 0.25) continue;

      const targetCount = Math.min(5, Math.round(buildingWeight * density * 2.2));
      for (let i = 0; i < targetCount; i++) {
        if (this.npcs.length >= MAX_ACTIVE_NPCS) break;
        const seed = sec * 37 + i * 13;
        const s = sec * this.sectorLength + 6 + seeded(seed) * (this.sectorLength - 12);
        const stLocal = this.scenarioManager.getStateAt(s);
        if ((stLocal.weights.townStreet ?? 0) + (stLocal.weights.downtown ?? 0) + (stLocal.weights.sunsetStreet ?? 0) + (stLocal.weights.urbanRail ?? 0) < 0.2) continue;

        const side = seeded(seed + 1) > 0.5 ? 1 : -1;
        const lat = side * (hw + 1.85 + seeded(seed + 2) * 1.15);
        const chosenProfile = this._chooseProfile(seed + 3);
        if (!chosenProfile) continue;
        const archKey = chosenProfile.id;
        const walkDir = seeded(seed + 4) > 0.5 ? 1 : -1;
        this.npcs.push(
          this._createNpcRecord({
            id: `sec-${sec}-${i}`,
            s,
            lat,
            archetypeKey: archKey,
            walkDir,
            sectorIdx: sec,
          })
        );
      }
    }
  }

  _setHostile(npc, playerPos, audio) {
    const cfg = this.config?.npcAi ?? {};
    const wasHostile = npc.state === 'hostile';
    npc.state = 'hostile';
    npc.stateTimer = 8.5;
    npc.greetTimer = 0;
    npc.lastKnownPlayerPos.copy(playerPos);

    if (!wasHostile && npc.voiceCooldown <= 0 && cfg.hostileAudioEnabled !== false && audio) {
      const dist = npc.pos.distanceTo(playerPos);
      audio.playNpcHostile(npc.palette.pitch, dist);
      npc.voiceCooldown = 2.6;
    }
  }

  tryTalkToNearest(playerPos, camFwd, weaponDrawn, audio) {
    const cfg = this.config?.npcAi ?? {};
    if (cfg.enabled === false) return { talked: false };
    const maxR = cfg.talkRadius ?? 8.5;
    let best = null;
    let bestDist = Infinity;

    for (const npc of this.npcs) {
      const dx = npc.pos.x - playerPos.x;
      const dz = npc.pos.z - playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d > maxR * npc.profile.behavior.talkRadiusMultiplier) continue;
      if (d < bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    if (!best) return { talked: false };

    if (weaponDrawn) {
      this._setHostile(best, playerPos, audio);
      return { talked: true, state: 'hostile', id: best.id };
    }

    if (best.state === 'hostile' && best.stateTimer > 5.0) {
      // Still startled from recent weapon/violence; re-triggers tense warning
      if (best.voiceCooldown <= 0 && cfg.hostileAudioEnabled !== false && audio) {
        audio.playNpcHostile(best.palette.pitch, bestDist);
        best.voiceCooldown = 2.2;
      }
      return { talked: true, state: 'hostile', id: best.id };
    }

    if (!best.profile.behavior.friendly) return { talked: true, state: 'neutral', id: best.id };
    best.state = 'friendly';
    best.stateTimer = 4.5;
    best.greetTimer = 2.4;
    best.lastKnownPlayerPos.copy(playerPos);
    if (cfg.approvalAudioEnabled !== false && audio) {
      audio.playNpcApproval(best.palette.pitch, bestDist);
    }
    return { talked: true, state: 'friendly', id: best.id };
  }

  onWeaponFired(playerPos, rayOrigin, rayDir, audio) {
    const cfg = this.config?.npcAi ?? {};
    if (cfg.enabled === false) return { hitNpc: false, alerted: 0 };

    const alertRadius = (cfg.hostilityRadius ?? 18) * 1.45;
    let hitNpc = false;
    let alerted = 0;

    for (const npc of this.npcs) {
      if (!npc.profile.behavior.reactToWeapons) continue;
      const d = npc.pos.distanceTo(playerPos);
      // Direct ray hit test against NPC torso/head cylinder
      const center = new THREE.Vector3(npc.pos.x, npc.pos.y + 1.05 * npc.heightScale, npc.pos.z);
      const toNpc = center.clone().sub(rayOrigin);
      const proj = toNpc.dot(rayDir);
      if (proj > 0.3 && proj < 95) {
        const closest = rayOrigin.clone().addScaledVector(rayDir, proj);
        const perp = closest.distanceTo(center);
        if (perp < 0.48) {
          hitNpc = true;
          npc.hitFlash = 0.25;
          npc.hp = Math.max(0, npc.hp - 1);
          this._setHostile(npc, playerPos, audio);
          alerted++;
          continue;
        }
      }

      if (d <= alertRadius * npc.profile.behavior.hostilityRadiusMultiplier) {
        this._setHostile(npc, playerPos, audio);
        alerted++;
      }
    }
    return { hitNpc, alerted };
  }

  getNpcFrame(npc) { return this.spline.getFrameAt(npc.s); }

  awayDirection(npc, viewS, carState, isWalking, frame) {
    return npc.s >= (isWalking ? viewS : carState.s) ? 1 : -1;
  }

  postNpcMovement(npc, dt, moveSpeed) {}

  update(dt, viewS, camPos, camQuat, carState, isWalking, weaponDrawn, envState, time, audio) {
    const cfg = this.config?.npcAi ?? {};
    const enabled = cfg.enabled !== false;

    if (!enabled) {
      this.mesh.visible = false;
      this.mesh.geometry.instanceCount = 0;
      return { total: 0, friendly: 0, hostile: 0, nearby: 0 };
    }

    this.mesh.visible = true;
    this._ensureSectors(viewS);

    const clampedDt = Math.min(0.05, dt);
    const walkSpeed = cfg.walkSpeedMps ?? 1.35;
    const hostRadius = cfg.hostilityRadius ?? 18;
    const panicMult = cfg.panicSpeedMult ?? 2.4;
    const defaultBehavior = cfg.hostileBehavior ?? 'retaliate_flee';

    this._camFwd.set(0, 0, -1).applyQuaternion(camQuat).normalize();
    this._camRight.set(1, 0, 0).applyQuaternion(camQuat).normalize();
    this._camUp.set(0, 1, 0).applyQuaternion(camQuat).normalize();

    this.material.uniforms.uCamRight.value.copy(this._camRight);
    this.material.uniforms.uCamUp.value.copy(this._camUp);
    this.material.uniforms.uSplatScale.value = cfg.splatPointScale ?? 1.0;
    this.material.uniforms.uSoftness.value = cfg.splatSoftness ?? 1.0;
    this.material.uniforms.uFogColor.value.copy(this.scene.fog.color);
    this.material.uniforms.uFogDensity.value = this.scene.fog.density;

    // 1) Update AI state & locomotion for each NPC
    let friendlyCount = 0;
    let hostileCount = 0;
    let nearbyCount = 0;
    let nearestDist = Infinity;

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.voiceCooldown > 0) npc.voiceCooldown = Math.max(0, npc.voiceCooldown - clampedDt);
      if (npc.hitFlash > 0) npc.hitFlash = Math.max(0, npc.hitFlash - clampedDt);
      if (npc.greetTimer > 0) npc.greetTimer = Math.max(0, npc.greetTimer - clampedDt);

      const distToPlayer = Math.hypot(npc.pos.x - camPos.x, npc.pos.z - camPos.z);
      if (distToPlayer < nearestDist) nearestDist = distToPlayer;
      if (distToPlayer < 26) nearbyCount++;

      // Weapon brandished threat check (walking with drawn sidearm near NPCs)
      if (npc.profile.behavior.reactToWeapons && isWalking && weaponDrawn && distToPlayer < hostRadius * npc.profile.behavior.hostilityRadiusMultiplier * 0.78) {
        this._setHostile(npc, camPos, audio);
      }

      // Vehicular violence / sidewalk aggression check
      const distToCar = npc.pos.distanceTo(carState.carGroundPos);
      if (npc.profile.behavior.reactToCars && distToCar < 4.6 && carState.speedMph > 12) {
        this._setHostile(npc, carState.carGroundPos, audio);
      }

      if (npc.state !== 'idle') {
        npc.stateTimer -= clampedDt;
        if (npc.stateTimer <= 0) {
          npc.state = 'idle';
        }
      }

      if (npc.state === 'friendly') friendlyCount++;
      if (npc.state === 'hostile') hostileCount++;

      // Locomotion & orientation by state
      const f = this.getNpcFrame(npc);
      const threatPos = npc.lastKnownPlayerPos;
      const toThreat = threatPos.clone().sub(npc.pos);
      const threatYaw = Math.atan2(-toThreat.x, -toThreat.z);

      const npcWalkSpeed = walkSpeed * npc.profile.behavior.speedMultiplier;
      let moveSpeed = npcWalkSpeed;
      if (npc.state === 'friendly') {
        moveSpeed = 0;
        // Turn gently to face player (-Z local faces player)
        const toCam = camPos.clone().sub(npc.pos);
        const faceYaw = Math.atan2(-toCam.x, -toCam.z);
        npc.yaw = this._lerpAngle(npc.yaw, faceYaw, Math.min(1, 7.0 * clampedDt));
      } else if (npc.state === 'hostile') {
        const behav = npc.hostileBehavior || defaultBehavior;
        if (behav === 'confront') {
          npc.yaw = this._lerpAngle(npc.yaw, threatYaw, Math.min(1, 9.0 * clampedDt));
          moveSpeed = distToPlayer > 2.4 ? npcWalkSpeed * 1.45 : 0;
          if (moveSpeed > 0) {
            const dsStep = toThreat.dot(f.fwd);
            npc.s += Math.sign(dsStep || 1) * moveSpeed * clampedDt;
          }
        } else if (behav === 'retaliate_flee' && npc.stateTimer > 7.4) {
          // Initial hostile confrontation shout facing threat before backing off rapidly
          npc.yaw = this._lerpAngle(npc.yaw, threatYaw, Math.min(1, 10.0 * clampedDt));
          moveSpeed = npcWalkSpeed * 0.6;
          const awayS = this.awayDirection(npc, viewS, carState, isWalking, f);
          npc.s += awayS * moveSpeed * clampedDt;
        } else {
          // Run away along sidewalk
          const awayDir = this.awayDirection(npc, viewS, carState, isWalking, f);
          npc.walkDir = awayDir;
          moveSpeed = npcWalkSpeed * panicMult * npc.profile.behavior.panicMultiplier;
          npc.s += npc.walkDir * moveSpeed * clampedDt;
          npc.yaw = this._lerpAngle(npc.yaw, f.yaw + (npc.walkDir < 0 ? Math.PI : 0), Math.min(1, 9.0 * clampedDt));
        }
      } else {
        // Calm sidewalk stroll where buildings exist
        npc.s += npc.walkDir * npcWalkSpeed * clampedDt;
        const stLocal = this.scenarioManager.getStateAt(npc.s);
        if ((stLocal.weights.townStreet ?? 0) + (stLocal.weights.downtown ?? 0) + (stLocal.weights.sunsetStreet ?? 0) + (stLocal.weights.urbanRail ?? 0) < 0.15) {
          npc.walkDir *= -1;
          npc.s += npc.walkDir * 1.5;
        }
        npc.yaw = this._lerpAngle(npc.yaw, f.yaw + (npc.walkDir < 0 ? Math.PI : 0), Math.min(1, 4.5 * clampedDt));
      }

      if (moveSpeed > 0.05) {
        npc.walkPhase += clampedDt * (moveSpeed * 3.8 * npc.profile.animation.tempo);
      }

      const fCur = this.getNpcFrame(npc);
      npc.pos.copy(fCur.pos).addScaledVector(fCur.right, npc.lat);
      this.postNpcMovement(npc, clampedDt, moveSpeed);
    }

    // 2) Build & depth-sort visible Gaussian Splats for active NPCs near camera
    const headlightLitPos = carState.carGroundPos;
    const hlFactor = envState?.headlightFactor ?? 0.3;
    const ambLight = 0.24 + (envState?.daylightFactor ?? 0.2) * 0.65 + (envState?.duskFactor ?? 0.2) * 0.22;

    let splatCount = 0;
    for (let nIdx = 0; nIdx < this.npcs.length; nIdx++) {
      const npc = this.npcs[nIdx];
      this._toCam.copy(npc.pos).sub(camPos);
      const fwdDist = this._toCam.dot(this._camFwd);
      if (fwdDist < -3.0 || fwdDist > 165.0) continue;
      if (splatCount + SPLATS_PER_NPC > MAX_SPLATS) break;

      const sinY = Math.sin(npc.yaw);
      const cosY = Math.cos(npc.yaw);
      const hs = npc.heightScale;

      // Headlight illumination on NPCs in front of car
      const toNpcFromCar = npc.pos.clone().sub(headlightLitPos);
      const carFwdDot = toNpcFromCar.dot(carState.lookFwd);
      const carDist = toNpcFromCar.length();
      const hlBoost =
        hlFactor > 0.1 && carFwdDot > 1.0 && carDist < 52
          ? hlFactor * Math.max(0, 1.0 - carDist / 52) * 0.55
          : 0.0;
      const lightGain = ambLight + hlBoost;

      const stride = Math.sin(npc.walkPhase);
      const isMoving = npc.state !== 'friendly';
      const legSwing = isMoving ? stride * (npc.state === 'hostile' ? 0.68 : 0.42) * npc.profile.animation.stride : 0;
      const armSwing = isMoving ? stride * 0.38 * npc.profile.animation.armSwing : 0;

      // Pose bone angles & offsets
      let rArmPitch = armSwing;
      let rArmRoll = 0.12;
      let lArmPitch = -armSwing;
      let lArmRoll = -0.12;
      let headPitch = 0;

      if (npc.state === 'friendly') {
        // Raised friendly wave & warm nod
        rArmPitch = -2.2 + Math.sin(time * 7.5) * 0.32;
        rArmRoll = 0.42 + Math.cos(time * 7.5) * 0.18;
        lArmPitch = 0.08;
        headPitch = Math.sin(time * 4.5) * 0.12;
      } else if (npc.state === 'hostile') {
        // Defensive/confrontational raised arms
        rArmPitch = -1.35 + Math.sin(time * 12.0) * 0.22;
        lArmPitch = -1.42 - Math.sin(time * 12.0) * 0.22;
        rArmRoll = 0.38;
        lArmRoll = -0.38;
      }

      const hipY = 0.86 * hs + Math.abs(Math.cos(npc.walkPhase)) * 0.03 * (isMoving ? 1 : 0);
      const shoulderY = hipY + 0.52 * hs;
      const headY = shoulderY + 0.22 * hs;

      const bones = [
        // 0: Head
        { ox: 0, oy: headY, oz: 0, pitch: headPitch, roll: 0 },
        // 1: Torso
        { ox: 0, oy: hipY + 0.27 * hs, oz: 0, pitch: npc.state === 'hostile' ? 0.12 : 0.03, roll: 0 },
        // 2: Left Arm
        { ox: -0.21 * hs, oy: shoulderY, oz: 0, pitch: lArmPitch, roll: lArmRoll },
        // 3: Right Arm
        { ox: 0.21 * hs, oy: shoulderY, oz: 0, pitch: rArmPitch, roll: rArmRoll },
        // 4: Left Leg
        { ox: -0.1 * hs, oy: hipY, oz: 0, pitch: legSwing, roll: 0 },
        // 5: Right Leg
        { ox: 0.1 * hs, oy: hipY, oz: 0, pitch: -legSwing, roll: 0 },
      ];

      for (let k = 0; k < SPLATS_PER_NPC; k++) {
        const sp = TEMPLATE_SPLATS[k];
        const b = bones[sp.bone];

        // Rotate local splat point by bone pitch/roll then NPC yaw
        const cp = Math.cos(b.pitch);
        const spP = Math.sin(b.pitch);
        const cr = Math.cos(b.roll);
        const sr = Math.sin(b.roll);

        // Apply pitch (around X) & roll (around Z)
        const rx0 = sp.lx * cr - sp.ly * sr;
        const ry0 = sp.lx * sr + sp.ly * cr;
        const rz0 = sp.lz;

        const py = ry0 * cp - rz0 * spP;
        const pz = ry0 * spP + rz0 * cp;
        const px = rx0;

        const bx = (b.ox + px * hs) * npc.profile.figure.width;
        const by = b.oy + py * hs;
        const bz = (b.oz + pz * hs) * npc.profile.figure.width;

        // World transform by NPC yaw (0 = +Z)
        const wx = npc.pos.x + bx * cosY + bz * sinY;
        const wy = npc.pos.y + by;
        const wz = npc.pos.z - bx * sinY + bz * cosY;

        const cArr = npc.palette[sp.part] || npc.palette.coat;
        let rCol = cArr[0] * lightGain;
        let gCol = cArr[1] * lightGain;
        let bCol = cArr[2] * lightGain;

        if (npc.hitFlash > 0) {
          rCol += npc.hitFlash * 2.2;
          gCol += npc.hitFlash * 0.4;
        } else if (npc.state === 'hostile' && sp.part === 'accent') {
          rCol = Math.min(1.0, rCol * 1.45 + 0.12);
        } else if (npc.state === 'friendly' && sp.part === 'accent') {
          gCol = Math.min(1.0, gCol * 1.3 + 0.08);
        }

        const idx = splatCount++;
        const i3 = idx * 3;
        const i4 = idx * 4;

        this._rawCenters[i3 + 0] = wx;
        this._rawCenters[i3 + 1] = wy;
        this._rawCenters[i3 + 2] = wz;

        this._rawScaleAngle[i3 + 0] = sp.rx * hs * npc.profile.figure.width;
        this._rawScaleAngle[i3 + 1] = sp.ry * hs;
        this._rawScaleAngle[i3 + 2] = (sp.bone >= 2 ? b.roll * 0.8 + b.pitch * 0.25 : 0) + (k % 5) * 0.15;

        this._rawColorAlpha[i4 + 0] = Math.min(1.0, rCol);
        this._rawColorAlpha[i4 + 1] = Math.min(1.0, gCol);
        this._rawColorAlpha[i4 + 2] = Math.min(1.0, bCol);
        this._rawColorAlpha[i4 + 3] = sp.alpha;

        const dx = wx - camPos.x;
        const dy = wy - camPos.y;
        const dz = wz - camPos.z;
        this._sortPairs[idx].idx = idx;
        this._sortPairs[idx].depth = dx * dx + dy * dy + dz * dz;
      }
    }

    if (splatCount === 0) {
      this.mesh.geometry.instanceCount = 0;
      return { total: this.npcs.length, friendly: friendlyCount, hostile: hostileCount, nearby: nearbyCount };
    }

    // Back-to-front depth sort required for Gaussian Splatting alpha blending
    const activePairs = this._sortPairs.slice(0, splatCount);
    activePairs.sort((a, b) => b.depth - a.depth);

    const outC = this.aCenter.array;
    const outSA = this.aScaleAngle.array;
    const outCA = this.aColorAlpha.array;

    for (let i = 0; i < splatCount; i++) {
      const src = activePairs[i].idx;
      const s3 = src * 3;
      const d3 = i * 3;
      outC[d3 + 0] = this._rawCenters[s3 + 0];
      outC[d3 + 1] = this._rawCenters[s3 + 1];
      outC[d3 + 2] = this._rawCenters[s3 + 2];

      outSA[d3 + 0] = this._rawScaleAngle[s3 + 0];
      outSA[d3 + 1] = this._rawScaleAngle[s3 + 1];
      outSA[d3 + 2] = this._rawScaleAngle[s3 + 2];

      const s4 = src * 4;
      const d4 = i * 4;
      outCA[d4 + 0] = this._rawColorAlpha[s4 + 0];
      outCA[d4 + 1] = this._rawColorAlpha[s4 + 1];
      outCA[d4 + 2] = this._rawColorAlpha[s4 + 2];
      outCA[d4 + 3] = this._rawColorAlpha[s4 + 3];
    }

    this.aCenter.needsUpdate = true;
    this.aScaleAngle.needsUpdate = true;
    this.aColorAlpha.needsUpdate = true;
    this.mesh.geometry.instanceCount = splatCount;

    return {
      total: this.npcs.length,
      friendly: friendlyCount,
      hostile: hostileCount,
      nearby: nearbyCount,
      nearestDist: Number.isFinite(nearestDist) ? Number(nearestDist.toFixed(1)) : 999,
      splatsRendered: splatCount,
    };
  }

  _lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }
}
