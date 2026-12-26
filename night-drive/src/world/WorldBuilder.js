import * as THREE from 'three';
import { CinematicSky } from './CinematicSky.js';
import { ScenicAssets } from './ScenicAssets.js';

function createGlowTexture(innerColor, midColor, outerColor) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.14, innerColor);
  grad.addColorStop(0.32, midColor);
  grad.addColorStop(0.62, outerColor);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWindowAtlasTexture(style = 'downtown') {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = style === 'town' ? '#211210' : '#080b0f';
  ctx.fillRect(0, 0, w, h);

  const cols = style === 'town' ? 6 : 18;
  const rows = style === 'town' ? 12 : 48;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 2; r < rows - 2; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const rnd = Math.sin(r * 19.7 + c * 43.3 + (style === 'town' ? 5 : 17)) * 43758.5453;
      const frac = rnd - Math.floor(rnd);
      const threshold = style === 'town' ? 0.72 : 0.84;
      if (frac > threshold) {
        const warm = frac > (style === 'town' ? 0.82 : 0.90);
        ctx.fillStyle = warm
          ? 'rgba(245, 195, 132, 0.82)'
          : 'rgba(176, 208, 214, 0.55)';
        const padX = cellW * 0.28;
        const padY = cellH * 0.30;
        ctx.fillRect(c * cellW + padX, r * cellH + padY, cellW - padX * 2, cellH - padY * 2);
      } else {
        ctx.fillStyle = style === 'town' ? '#120b0b' : '#0c1015';
        const padX = cellW * 0.28;
        const padY = cellH * 0.30;
        ctx.fillRect(c * cellW + padX, r * cellH + padY, cellW - padX * 2, cellH - padY * 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Retro reflective highway panels are generated locally and shared across chunks.
function createRoadSignTexture(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#165a3c'; ctx.fillRect(0, 0, 1024, 512);
  ctx.strokeStyle = '#e7eddd'; ctx.lineWidth = 13; ctx.strokeRect(22, 22, 980, 468);
  ctx.textAlign = 'center'; ctx.fillStyle = '#f4f5e8';
  ctx.font = 'bold 104px sans-serif'; ctx.fillText(title, 512, 181, 900);
  ctx.font = '600 69px sans-serif'; ctx.fillText(subtitle, 512, 284, 900);
  // Down arrows mark lanes, not exits; signs are scenery, not navigation UI.
  ctx.lineWidth = 18; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const x of [290, 735]) {
    ctx.beginPath(); ctx.moveTo(x, 332); ctx.lineTo(x, 432);
    ctx.moveTo(x - 35, 399); ctx.lineTo(x, 434); ctx.lineTo(x + 35, 399); ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export class WorldBuilder {
  constructor(scene, spline, scenarioManager, config) {
    this.scene = scene;
    this.spline = spline;
    this.scenarioManager = scenarioManager;
    this.config = config;

    this.chunkLength = 120;
    this.chunks = new Map();
    this.spansBuilt = new Set();
    this.spanGroups = new Map();

    // Dynamic sprite/material pools updated every frame with config + day/night cycle
    this.cableLightSprites = [];
    this.streetLampSprites = [];
    this.ambientLightSprites = []; // traffic lights, signs, orange lamps
    this.windowMeshes = [];

    this.texAmberGlow = createGlowTexture(
      'rgba(255, 246, 214, 1.0)',
      'rgba(255, 192, 92, 0.52)',
      'rgba(210, 125, 42, 0.06)'
    );
    this.texCoolAmberGlow = createGlowTexture(
      'rgba(255, 250, 224, 1.0)',
      'rgba(248, 214, 138, 0.45)',
      'rgba(195, 155, 85, 0.05)'
    );
    this.texLampGlow = createGlowTexture(
      'rgba(255, 255, 252, 1.0)',
      'rgba(210, 240, 212, 0.52)',
      'rgba(110, 165, 125, 0.07)'
    );
    this.texOrangeLampGlow = createGlowTexture(
      'rgba(255, 236, 195, 1.0)',
      'rgba(255, 136, 52, 0.65)',
      'rgba(200, 72, 18, 0.06)'
    );
    this.texRedSignalGlow = createGlowTexture(
      'rgba(255, 195, 180, 1.0)',
      'rgba(255, 46, 32, 0.72)',
      'rgba(165, 10, 8, 0.0)'
    );
    this.texGreenSignalGlow = createGlowTexture(
      'rgba(200, 255, 220, 1.0)',
      'rgba(55, 235, 130, 0.65)',
      'rgba(12, 120, 60, 0.0)'
    );

    const w = config?.world ?? {};
    this.roadUniforms = {
      uTime: { value: 0 },
      uCarPos: { value: new THREE.Vector3() },
      uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
      uCarRight: { value: new THREE.Vector3(1, 0, 0) },
      uTrafficTailPos: { value: Array.from({ length: 12 }, () => new THREE.Vector3(0, -999, 0)) },
      uTrafficHeadPos: { value: Array.from({ length: 12 }, () => new THREE.Vector3(0, -999, 0)) },
      uLampStep: { value: 42.0 },
      uAsphaltBrightness: { value: w.asphaltBrightness ?? 1.0 },
      uHeadlightStrength: { value: w.headlightStrength ?? 0.62 },
      uHeadlightActive: { value: 1.0 },
      uHeadlightRange: { value: w.headlightRange ?? 0.022 },
      uRoadMistDensity: { value: w.roadMistDensity ?? 0.68 },
      uWetness: { value: 0.24 },
      uDaylightFactor: { value: 0.0 },
      uStreetLightFactor: { value: 1.0 },
      uSkyHorizon: { value: new THREE.Color(0.045, 0.068, 0.052) },
      uFogColor: { value: new THREE.Color(0.045, 0.068, 0.052) },
      uFogDensity: { value: 0.56 },
      uNukeFlash: { value: 0.0 },
      uNukeAshDarkness: { value: 0.0 },
      uNukeBlackout: { value: 0.0 },
    };

    this._initSharedAssets();
    this.sky = new CinematicSky(scene, config);
    this.skyUniforms = this.sky.skyUniforms;
    this.skyDome = this.sky.skyDome;
    this._initMaterials();
    this._initDistantSkyline();
    this._initUrbanTrain();
  }

  _initSharedAssets() {
    // Shared Geometries & Materials (prevents allocation churn across chunks)
    this.geoBox1 = new THREE.BoxGeometry(1, 1, 1);
    this.geoCyl1 = new THREE.CylinderGeometry(1, 1, 1, 7);
    this.geoCanopyA = new THREE.IcosahedronGeometry(1, 1);
    this.geoCanopyB = new THREE.DodecahedronGeometry(1, 1);
    this.geoSidewalk = new THREE.BoxGeometry(3.4, 0.22, 1);
    this.geoRoadSignFace = new THREE.PlaneGeometry(1, 1);
    this.matRoadSignFrame = new THREE.MeshStandardMaterial({color:0x36423a, metalness:0.65, roughness:0.7});
    this.matRoadSignBack = new THREE.MeshStandardMaterial({color:0x123f2c, metalness:0.15, roughness:0.8});
    this.roadSignMaterials = [
      ['CITY CENTER', 'THROUGH TRAFFIC'],
      ['NORTH BRIDGE', 'ALL LANES'],
      ['DOWNTOWN', 'STRAIGHT AHEAD'],
      ['RIVER ROAD', 'THROUGH TRAFFIC'],
    ].map(([title, subtitle]) => new THREE.MeshBasicMaterial({map:createRoadSignTexture(title, subtitle), fog:true}));


    this.matFoliageDark = new THREE.MeshStandardMaterial({
      color: 0x09130b,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.matFoliageMid = new THREE.MeshStandardMaterial({
      color: 0x0f1c13,
      roughness: 0.94,
      metalness: 0.0,
    });
    this.matTrunk = new THREE.MeshStandardMaterial({
      color: 0x0c0907,
      roughness: 0.95,
    });
    this.matPylonLine = new THREE.LineBasicMaterial({ color:0x121710, transparent:true, opacity:0.88 });
    this.matWoodPole = new THREE.MeshStandardMaterial({
      color: 0x16120e,
      roughness: 0.92,
    });
    this.matConcrete = new THREE.MeshStandardMaterial({
      color: 0x1d231f,
      roughness: 0.9,
    });
    this.matBrickWall = new THREE.MeshStandardMaterial({
      color: 0x261412,
      roughness: 0.88,
    });
    this.matBrickDark = new THREE.MeshStandardMaterial({
      color: 0x171416,
      roughness: 0.9,
    });
    this.matTowerBody = new THREE.MeshStandardMaterial({
      color: 0x0b0e12,
      roughness: 0.8,
      metalness: 0.15,
    });

    const texTownWin = createWindowAtlasTexture('town');
    const texCityWin = createWindowAtlasTexture('downtown');

    this.matTownWindows = new THREE.MeshStandardMaterial({
      map: texTownWin,
      emissiveMap: texTownWin,
      emissive: new THREE.Color(0xffcfa0),
      emissiveIntensity: 0.65,
      roughness: 0.85,
    });
    this.matCityWindows = new THREE.MeshStandardMaterial({
      map: texCityWin,
      emissiveMap: texCityWin,
      emissive: new THREE.Color(0xffe1be),
      emissiveIntensity: 0.85,
      roughness: 0.75,
    });

    this.matNeonWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a44) });
    this.matNeonCyan = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7be0d6) });
    this.matWire = new THREE.LineBasicMaterial({
      color: 0x090b0b,
      transparent: true,
      opacity: 0.75,
    });
  }


  _initMaterials() {
    this.roadMat = new THREE.ShaderMaterial({
      uniforms: this.roadUniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: /* glsl */ `
        attribute vec3 aRoadStyle;
        attribute vec2 aRoadStyle2;
        varying float vS;
        varying float vLat;
        varying vec3 vWorldPos;
        varying vec3 vRoadStyle;
        varying vec2 vRoadStyle2;
        void main() {
          vLat = uv.x;
          vS = uv.y;
          vRoadStyle = aRoadStyle;
          vRoadStyle2 = aRoadStyle2;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vS;
        varying float vLat;
        varying vec3 vWorldPos;
        varying vec3 vRoadStyle; // x=highway, y=yellowDouble, z=urban
        varying vec2 vRoadStyle2; // x=ruralWeight, y=mistyWeight

        uniform float uTime;
        uniform vec3 uCarPos;
        uniform vec3 uCarFwd;
        uniform vec3 uCarRight;
        uniform vec3 uTrafficTailPos[12];
        uniform vec3 uTrafficHeadPos[12];
        uniform float uLampStep;
        uniform float uAsphaltBrightness;
        uniform float uHeadlightStrength;
        uniform float uHeadlightActive;
        uniform float uHeadlightRange;
        uniform float uRoadMistDensity;
        uniform float uWetness;
        uniform float uDaylightFactor;
        uniform float uStreetLightFactor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uNukeFlash;
        uniform float uNukeAshDarkness;
        uniform float uNukeBlackout;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float grain = vnoise(vec2(vLat * 14.0, vS * 14.0)) * 0.5 +
                        vnoise(vec2(vLat * 48.0, vS * 48.0)) * 0.5;
          float puddleNoise = vnoise(vec2(vLat * 0.42, vS * 0.11)) * 0.65 +
                              vnoise(vec2(vLat * 1.15, vS * 0.35)) * 0.35;
          float puddleMask = smoothstep(0.32, 0.72, puddleNoise) * uWetness;
          float tireTrack = 1.0 - 0.14 * exp(-pow(abs(fract((vLat + 1.8) / 3.6) - 0.5) * 3.8, 2.0));

          // Asphalt albedo responds smoothly to overcast daylight & wet darkening
          vec3 nightAsphalt = vec3(0.030, 0.044, 0.034);
          vec3 dayAsphalt = vec3(0.11, 0.13, 0.135);
          vec3 baseAsphalt = mix(nightAsphalt, dayAsphalt, uDaylightFactor) * (0.82 + 0.36 * grain) * tireTrack * uAsphaltBrightness;
          baseAsphalt *= (1.0 - 0.38 * uWetness - 0.22 * puddleMask);

          // Streetlamp pools on road (fade with uStreetLightFactor, disabled on rural roads)
          float lampPhase = mod(vS - 28.0, uLampStep);
          float distToLampZ = min(lampPhase, uLampStep - lampPhase);
          float lampPool = exp(-distToLampZ * distToLampZ * 0.0055) * uStreetLightFactor * (1.0 - clamp(vRoadStyle2.x, 0.0, 1.0));
          float edgeSheen = 0.50 + 0.50 * smoothstep(2.0, 7.5, abs(vLat));
          baseAsphalt += vec3(0.024, 0.038, 0.029) * lampPool * edgeSheen * (0.7 + 0.5 * grain) * uAsphaltBrightness;

          // Road Markings blended smoothly across scenarios
          float dashCycle = mod(vS + 3.5, 13.0);
          float dashOn = smoothstep(0.0, 0.15, dashCycle) * (1.0 - smoothstep(3.4, 3.6, dashCycle));

          // 1) Highway 4-lane dashed lines
          float hwyWhite = 0.0;
          for (int i = -1; i <= 1; i++) {
            float divX = float(i) * 3.6;
            float w = 1.0 - smoothstep(0.055, 0.115, abs(vLat - divX));
            hwyWhite = max(hwyWhite, w * dashOn * 0.82);
          }

          // 2) Two-way Double Yellow Center + Side Dashes (Photo 1 & 3)
          float yLine1 = 1.0 - smoothstep(0.055, 0.10, abs(vLat - 0.16));
          float yLine2 = 1.0 - smoothstep(0.055, 0.10, abs(vLat + 0.16));
          float yellowCenter = max(yLine1, yLine2) * 0.92;
          float sideDashL = (1.0 - smoothstep(0.055, 0.10, abs(vLat + 3.6))) * dashOn * 0.72;
          float sideDashR = (1.0 - smoothstep(0.055, 0.10, abs(vLat - 3.6))) * dashOn * 0.72;

          // 3) Urban crosswalk zebra stripes every ~120m (Photo 4)
          float urbanCycle = mod(vS, 120.0);
          float inCrosswalk = smoothstep(55.0, 55.3, urbanCycle) * (1.0 - smoothstep(58.4, 58.7, urbanCycle));
          float zebraBar = smoothstep(0.28, 0.36, fract(vLat * 0.72)) * (1.0 - smoothstep(0.76, 0.84, fract(vLat * 0.72)));
          float crosswalk = inCrosswalk * zebraBar * 0.85;

          float leftEdge = 1.0 - smoothstep(0.07, 0.14, abs(vLat + 7.25));
          float rightEdge = 1.0 - smoothstep(0.07, 0.14, abs(vLat - 7.25));
          float edgeLines = max(leftEdge, rightEdge) * 0.68;

          float wHwy = vRoadStyle.x;
          float wYel = vRoadStyle.y;
          float wUrb = vRoadStyle.z;
          float wRural = clamp(vRoadStyle2.x, 0.0, 1.0);
          float wMisty = clamp(vRoadStyle2.y, 0.0, 1.0);

          // Rural worn dark dirt/cracked tar road (fine aggregate + subtle wheel ruts, no cartoonish swirls)
          float fineGravel = vnoise(vec2(vLat * 11.5, vS * 11.5)) * 0.55 + vnoise(vec2(vLat * 34.0, vS * 34.0)) * 0.45;
          float crackNoise = vnoise(vec2(vLat * 5.2 + sin(vS * 0.65) * 0.18, vS * 1.45));
          float ruralCrack = smoothstep(0.06, 0.24, abs(crackNoise - 0.5));
          float wheelRut = exp(-pow((abs(vLat) - 1.55) * 1.15, 2.0));
          float edgeNoise = (vnoise(vec2(vLat * 0.9, vS * 0.45)) - 0.5) * 1.9;
          float shoulderBlend = smoothstep(3.6, 7.6, abs(vLat) + edgeNoise);

          vec3 ruralCol = mix(vec3(0.048, 0.048, 0.045), vec3(0.095, 0.096, 0.092), uDaylightFactor)
                        * (0.74 + 0.38 * fineGravel)
                        * mix(1.0, 0.72, wheelRut * 0.58)
                        * (0.86 + 0.14 * ruralCrack);
          vec3 vergeDark = vec3(0.016, 0.020, 0.014) * (0.45 + 0.75 * uDaylightFactor);
          ruralCol = mix(ruralCol, vergeDark, shoulderBlend * 0.96);
          ruralCol *= (1.0 - 0.25 * wMisty * (1.0 - uDaylightFactor));

          // Streetlamp pools disappear on country roads
          float urbanRoadAlpha = 1.0 - wRural;
          baseAsphalt = mix(baseAsphalt, ruralCol, wRural);

          float whiteMask = max(hwyWhite * wHwy, max(sideDashL, sideDashR) * (wYel + wUrb)) * (0.82 + 0.22 * grain);
          whiteMask = max(whiteMask, crosswalk * clamp(wUrb + wYel * 0.35, 0.0, 1.0));
          whiteMask = max(whiteMask, edgeLines * (wHwy + wYel * 0.45));
          whiteMask *= urbanRoadAlpha;

          float yellowMask = yellowCenter * clamp(wYel + wUrb * 0.45, 0.0, 1.0) * (0.86 + 0.14 * grain) * urbanRoadAlpha;

          vec3 whiteCol = mix(vec3(0.42, 0.54, 0.45), vec3(0.68, 0.72, 0.72), uDaylightFactor);
          vec3 yellowCol = mix(vec3(0.62, 0.50, 0.08), vec3(0.84, 0.68, 0.14), uDaylightFactor);

          vec3 baseCol = mix(baseAsphalt, whiteCol, whiteMask);
          baseCol = mix(baseCol, yellowCol, yellowMask);

          // Dual Car Headlights projected forward onto road (auto on at night & rain!)
          vec3 hlLeftOrigin = uCarPos - uCarRight * 0.72;
          vec3 hlRightOrigin = uCarPos + uCarRight * 0.72;
          vec3 toFrag = vWorldPos - uCarPos;
          float dist = length(toFrag);

          float dL = length(vWorldPos - hlLeftOrigin);
          float dR = length(vWorldPos - hlRightOrigin);
          float dotL = dot((vWorldPos - hlLeftOrigin) / max(dL, 0.001), normalize(uCarFwd - uCarRight * 0.03));
          float dotR = dot((vWorldPos - hlRightOrigin) / max(dR, 0.001), normalize(uCarFwd + uCarRight * 0.03));
          float beamCone = max(smoothstep(0.86, 0.988, dotL), smoothstep(0.86, 0.988, dotR));
          float beamFalloff = exp(-dist * uHeadlightRange) * smoothstep(2.0, 7.5, dist);
          float headlightIntensity = beamCone * beamFalloff * uHeadlightStrength * uHeadlightActive;

          // Traffic taillight & headlight pools + stretched wet asphalt specular streaks!
          vec3 trafficGlow = vec3(0.0);
          vec3 wetStreaks = vec3(0.0);
          for (int i = 0; i < 12; i++) {
            vec3 tp = uTrafficTailPos[i];
            if (tp.y > -500.0) {
              vec3 dTail = vWorldPos - tp;
              float r2 = dot(dTail.xz, dTail.xz);
              trafficGlow += vec3(0.42, 0.08, 0.03) * exp(-r2 * 0.065);
              if (uWetness > 0.05) {
                float latErr = abs(dot(dTail.xz, uCarRight.xz));
                float longErr = abs(dot(dTail.xz, uCarFwd.xz));
                float streak = exp(-latErr * latErr * 3.6) * exp(-longErr * 0.10) * smoothstep(0.0, 12.0, longErr);
                wetStreaks += vec3(0.68, 0.14, 0.06) * streak * uWetness * (0.45 + 0.75 * puddleMask);
              }
            }
            vec3 hp = uTrafficHeadPos[i];
            if (hp.y > -500.0) {
              vec3 dHead = vWorldPos - hp;
              float r2 = dot(dHead.xz, dHead.xz);
              trafficGlow += vec3(0.14, 0.16, 0.13) * exp(-r2 * 0.016) * max(uHeadlightActive, 0.25);
              if (uWetness > 0.05) {
                float latErr = abs(dot(dHead.xz, uCarRight.xz));
                float longErr = abs(dot(dHead.xz, uCarFwd.xz));
                float streak = exp(-latErr * latErr * 2.2) * exp(-longErr * 0.065) * smoothstep(0.0, 16.0, longErr);
                wetStreaks += vec3(0.55, 0.42, 0.28) * streak * uWetness * (0.45 + 0.85 * puddleMask) * max(uHeadlightActive, 0.35);
              }
            }
          }

          // Wet sky Fresnel reflection on puddles (Photo 3 magenta/orange/grey sky reflection!)
          vec3 viewDir = normalize(uCarPos - vWorldPos);
          float fresnel = pow(1.0 - max(viewDir.y, 0.02), 3.2);
          float centerSheen = 1.0 - smoothstep(2.0, 8.2, abs(vLat));
          vec3 skyRefl = uSkyHorizon * (0.28 + 0.72 * puddleMask) * fresnel * uWetness * (0.55 + 0.45 * centerSheen);

          vec3 litCol = baseCol * (0.72 + headlightIntensity * 1.65)
                      + vec3(0.055, 0.072, 0.058) * headlightIntensity * (1.0 + 0.4 * uWetness)
                      + trafficGlow * (0.65 + 0.5 * grain)
                      + wetStreaks * (0.75 + 0.4 * grain)
                      + skyRefl;

          float fogAmt = 1.0 - exp(-dist * (0.0011 + 0.0008 * uFogDensity + 0.0105 * wMisty));
          float maxFog = mix(0.92, 0.985, wMisty);
          litCol = mix(litCol, uFogColor, clamp(fogAmt * mix(uRoadMistDensity, 1.0, wMisty), 0.0, maxFog));

          if (uNukeFlash > 0.001) {
            vec3 flashRoad = mix(vec3(1.0, 0.78, 0.48), vec3(1.0, 0.97, 0.90), clamp(uNukeFlash * 0.5, 0.0, 1.0));
            litCol += (baseCol * 1.4 + flashRoad * 0.28) * uNukeFlash;
          }
          if (uNukeAshDarkness > 0.001) {
            litCol = mix(litCol, vec3(0.035, 0.028, 0.022), clamp(uNukeAshDarkness * 0.92, 0.0, 0.96));
          }
          litCol *= max(1.0 - uNukeBlackout, 0.0);

          float ruralFadeEdge = smoothstep(5.6, 8.2, abs(vLat) + edgeNoise * 0.95);
          float alpha = 1.0 - ruralFadeEdge * wRural;
          gl_FragColor = vec4(litCol, clamp(alpha, 0.0, 1.0));
        }
      `,
    });

    this.barrierMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x162119),
      roughness: 0.88,
      metalness: 0.06,
    });

    this.steelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x090d0a),
      roughness: 0.85,
      metalness: 0.2,
    });

    this.cableMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x18231b),
      transparent: true,
      opacity: 0.72,
    });

    this.poleMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x16211a),
      transparent: true,
      opacity: 0.65,
    });
  }

  _initDistantSkyline() {
    const count = 240;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = 420 + Math.random() * 950;
      const angle = (Math.random() - 0.5) * 1.9;
      positions[i * 3 + 0] = side * (180 + Math.random() * 750);
      positions[i * 3 + 1] = -8 + Math.random() * 18;
      positions[i * 3 + 2] = Math.sin(angle) * dist - 300;
      const warm = Math.random();
      const c = warm > 0.45 ? new THREE.Color(0xdcc38a) : new THREE.Color(0x98cbb0);
      colors[i * 3 + 0] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 4.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      map: this.texCoolAmberGlow,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.skylinePoints = new THREE.Points(geo, mat);
    this.skylinePoints.frustumCulled = false;
    this.scene.add(this.skylinePoints);
  }

  applyConfig(config) {
    this.config = config;
    const w = config?.world ?? {};
    const sc = config?.scenarios ?? {};
    const br = sc.bridge ?? {};

    this.skyUniforms.uFogBankBrightness.value = br.fogBankBrightness ?? w.fogBankBrightness ?? 1.15;
    this.skyUniforms.uSkyDarkness.value = w.skyDarkness ?? 1.0;

    this.roadUniforms.uAsphaltBrightness.value = w.asphaltBrightness ?? 1.0;
    this.roadUniforms.uHeadlightStrength.value =
      (w.headlightStrength ?? 0.62) * (config?.dayNight?.headlightBeamIntensity ?? 1.15);
    this.roadUniforms.uHeadlightRange.value = w.headlightRange ?? 0.022;
    this.roadUniforms.uRoadMistDensity.value = w.roadMistDensity ?? 0.68;

    const cableInt = br.cableLightIntensity ?? w.cableLightIntensity ?? 1.0;
    const cableSize = br.cableLightSize ?? w.cableLightSize ?? 1.0;
    for (let i = 0; i < this.cableLightSprites.length; i++) {
      const item = this.cableLightSprites[i];
      item.sprite.material.opacity = Math.min(1.0, item.baseOpacity * cableInt);
      const s = item.baseScale * cableSize;
      item.sprite.scale.set(s, s, 1);
    }
  }

  rebuildGeometry() {
    for (const grp of this.chunks.values()) {
      this.scene.remove(grp);
      grp.traverse((obj) => {
        // Dispose per-chunk generated geometries/sprite materials, keep shared geometries alive
        if (
          obj.geometry &&
          obj.geometry !== this.geoBox1 &&
          obj.geometry !== this.geoCyl1 &&
          obj.geometry !== this.geoCanopyA &&
          obj.geometry !== this.geoCanopyB &&
          obj.geometry !== this.geoSidewalk &&
          obj.geometry !== this.geoRoadSignFace
        ) {
          obj.geometry.dispose();
        }
        if (obj.isInstancedMesh) obj.dispose();
        if (obj.isSprite && obj.material) {
          obj.material.dispose();
        }
      });
    }
    this.chunks.clear();

    for (const grp of this.spanGroups.values()) {
      this.scene.remove(grp);
      grp.traverse((obj) => {
        if (obj.geometry && obj.geometry !== this.geoBox1) obj.geometry.dispose();
        if (obj.isSprite && obj.material) obj.material.dispose();
      });
    }
    this.spanGroups.clear();
    this.spansBuilt.clear();
    this.cableLightSprites = [];
    this.streetLampSprites = [];
    this.ambientLightSprites = [];
  }

  _addTreeCluster(group, f, side, latDist, scale, seed, inwardMult = 0.45){ return ScenicAssets.prototype._addTreeCluster.call(this, group, f, side, latDist, scale, seed, inwardMult); }

  _addUtilityPoleAndWires(group, f, side, latDist, height, hasCrossbar = true){ return ScenicAssets.prototype._addUtilityPoleAndWires.call(this, group, f, side, latDist, height, hasCrossbar); }

  _addCatenaryWire(group, pA, pB, sag = 0.85) { return ScenicAssets.prototype._addCatenaryWire.call(this, group,pA,pB,sag); }

  _addLampPost(group, f, side, latDist, poleHeight, armInward, style, chunkIdx) {
    const poleBase = f.pos.clone().addScaledVector(f.right, side * latDist);

    const poleMesh = new THREE.Mesh(this.geoCyl1, this.poleMat);
    poleMesh.scale.set(0.032, poleHeight, 0.032);
    poleMesh.position.copy(poleBase).addScaledVector(f.up, poleHeight * 0.5);
    poleMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), f.up);
    group.add(poleMesh);

    const lampPos = poleBase
      .clone()
      .addScaledVector(f.up, poleHeight + 0.25)
      .addScaledVector(f.right, -side * armInward);

    const armStart = poleBase.clone().addScaledVector(f.up, poleHeight - 0.12);
    const armLen = armStart.distanceTo(lampPos);
    const armMesh = new THREE.Mesh(this.geoCyl1, this.poleMat);
    armMesh.scale.set(0.022, armLen, 0.022);
    armMesh.position.copy(armStart.clone().lerp(lampPos, 0.5));
    armMesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      lampPos.clone().sub(armStart).normalize()
    );
    group.add(armMesh);

    const isOrange = style === 'orange';
    const isHeroRight = style === 'heroRight';
    const tex = isOrange ? this.texOrangeLampGlow : this.texLampGlow;
    const coreColor = isOrange ? 0xffbb6e : isHeroRight ? 0xfffef0 : 0xf4fff6;
    const haloColor = isOrange ? 0xff7b28 : isHeroRight ? 0xeef5d8 : 0xcfe8d2;

    const baseCoreOp = isHeroRight ? 1.0 : isOrange ? 0.96 : 0.88;
    const baseCoreScale = isHeroRight ? 4.4 : isOrange ? 2.8 : 2.3;

    const coreSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color(coreColor),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: baseCoreOp,
      })
    );
    coreSprite.position.copy(lampPos);
    coreSprite.scale.set(baseCoreScale, baseCoreScale, 1);
    group.add(coreSprite);

    const baseHaloOp = isHeroRight ? 0.52 : isOrange ? 0.34 : 0.22;
    const baseHaloScale = isHeroRight ? 12.5 : isOrange ? 7.8 : 6.5;

    const haloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color(haloColor),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: baseHaloOp,
      })
    );
    haloSprite.position.copy(lampPos);
    haloSprite.scale.set(baseHaloScale, baseHaloScale, 1);
    group.add(haloSprite);

    this.streetLampSprites.push(
      { sprite: coreSprite, baseOpacity: baseCoreOp, baseScale: baseCoreScale, isHalo: false, style, chunkIdx },
      { sprite: haloSprite, baseOpacity: baseHaloOp, baseScale: baseHaloScale, isHalo: true, style, chunkIdx }
    );
  }

  _addTrafficSignal(group, f, side, latDist, isGreen, chunkIdx) {
    const basePos = f.pos.clone().addScaledVector(f.right, side * latDist);
    const poleH = 4.6;
    const pole = new THREE.Mesh(this.geoCyl1, this.steelMat);
    pole.scale.set(0.06, poleH, 0.06);
    pole.position.copy(basePos).addScaledVector(f.up, poleH * 0.5);
    group.add(pole);

    const head = new THREE.Mesh(this.geoBox1, this.steelMat);
    head.scale.set(0.32, 0.78, 0.26);
    const headPos = basePos.clone().addScaledVector(f.up, poleH - 0.15).addScaledVector(f.right, -side * 0.35);
    head.position.copy(headPos);
    head.rotation.y = f.yaw;
    group.add(head);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: isGreen ? this.texGreenSignalGlow : this.texRedSignalGlow,
        color: new THREE.Color(isGreen ? 0x62ff9e : 0xff3b26),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0.94,
      })
    );
    glow.position.copy(headPos).addScaledVector(f.fwd, -0.2);
    glow.scale.set(2.3, 2.3, 1);
    group.add(glow);

    this.ambientLightSprites.push({
      sprite: glow,
      baseOpacity: 0.94,
      type: 'signal',
      chunkIdx,
    });
  }

  _addLatticePylon(group, basePos, yaw, height = 28.0, style = 'tall') { return ScenicAssets.prototype._addLatticePylon.call(this, group,basePos,yaw,height,style); }

  _pylonWireAnchors(f, sideOffset, height) { return ScenicAssets.prototype._pylonWireAnchors.call(this, f,sideOffset,height); }

  _initUrbanTrain() { return ScenicAssets.prototype._initUrbanTrain.call(this, ); }

  // The same deterministic anchors are used for bridge placement and building setbacks.
  _urbanCrossingsInRange(start, end) {
    const len=this.scenarioManager.biomeLength;
    const result=[];
    for(let i=Math.max(0,Math.floor(start/len));i<=Math.floor(end/len);i++) {
      for(const frac of [.15,.52,.87]) {
        const at=i*len+frac*len;
        if(at>=start && at<end && (this.scenarioManager.getStateAt(at).weights.urbanRail??0)>.4) result.push(at);
      }
    }
    return result;
  }

  _createUrbanTrain() { return ScenicAssets.prototype._createUrbanTrain.call(this, ); }

  _addUrbanRailCrossing(group, sCross) { return ScenicAssets.prototype._addUrbanRailCrossing.call(this, group,sCross); }

  _addRusticBarrier(group, f, side, latDist, length = 6.5){ return ScenicAssets.prototype._addRusticBarrier.call(this, group, f, side, latDist, length); }

  _addCountrySigns(group, f, side, latDist){ return ScenicAssets.prototype._addCountrySigns.call(this, group, f, side, latDist); }

  _addMistySilhouettes(group, f, latDist){ return ScenicAssets.prototype._addMistySilhouettes.call(this, group, f, latDist); }

  _addRoadSignGantry(group, s, index) {
    const f = this.spline.getFrameAt(s);
    const root = new THREE.Group();
    root.position.copy(f.pos);
    root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.right, f.up, f.fwd.clone().negate()));
    root.userData.roadSign = true;
    root.userData.roadSignS = s;
    const hw = this.spline.roadHalfWidth;
    const poleHeight = 9.2;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(this.geoBox1, this.matRoadSignFrame);
      post.scale.set(0.22, poleHeight, 0.24);
      post.position.set(side * (hw + 0.9), poleHeight / 2, 0);
      root.add(post);
    }
    const beam = new THREE.Mesh(this.geoBox1, this.matRoadSignFrame);
    beam.scale.set(hw * 2 + 2.1, 0.23, 0.3);
    beam.position.set(0, 8.85, 0);
    root.add(beam);
    for (const [side, offset] of [[-1,0], [1,1]]) {
      const board = new THREE.Mesh(this.geoBox1, this.matRoadSignBack);
      board.scale.set(5.5, 2.45, 0.12);
      board.position.set(side * 3.0, 7.5, 0.11);
      root.add(board);
      const face = new THREE.Mesh(this.geoRoadSignFace, this.roadSignMaterials[(index * 2 + offset) % this.roadSignMaterials.length]);
      face.scale.set(5.5, 2.45, 1);
      face.position.set(side * 3.0, 7.5, 0.18);
      root.add(face);
    }
    group.add(root);
  }

  _buildRoadChunk(chunkIdx) {
    const sStart = chunkIdx * this.chunkLength;
    const sEnd = sStart + this.chunkLength;
    const steps = 30;
    const hw = this.spline.roadHalfWidth;
    const group = new THREE.Group();
    const sc = this.config?.scenarios ?? {};

    const positions = [];
    const normals = [];
    const uvs = [];
    const roadStyles = [];
    const roadStyles2 = [];
    const indices = [];

    for (let i = 0; i <= steps; i++) {
      const s = sStart + (i / steps) * this.chunkLength;
      const f = this.spline.getFrameAt(s);
      const st = this.scenarioManager.getStateAt(s);

      const leftPos = f.pos.clone().addScaledVector(f.right, -hw);
      const rightPos = f.pos.clone().addScaledVector(f.right, hw);

      positions.push(leftPos.x, leftPos.y, leftPos.z);
      positions.push(rightPos.x, rightPos.y, rightPos.z);
      normals.push(f.up.x, f.up.y, f.up.z, f.up.x, f.up.y, f.up.z);
      uvs.push(-hw, s, hw, s);
      roadStyles.push(
        st.highwayWeight,
        st.yellowDoubleWeight,
        st.urbanWeight,
        st.highwayWeight,
        st.yellowDoubleWeight,
        st.urbanWeight
      );
      const rw = st.ruralWeight ?? 0;
      const mw = st.weights.mistyCountryRoad ?? 0;
      roadStyles2.push(rw, mw, rw, mw);

      if (i < steps) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setAttribute('aRoadStyle', new THREE.Float32BufferAttribute(roadStyles, 3));
    roadGeo.setAttribute('aRoadStyle2', new THREE.Float32BufferAttribute(roadStyles2, 2));
    roadGeo.setIndex(indices);
    group.add(new THREE.Mesh(roadGeo, this.roadMat));

    // Check mid-chunk scenario composition & skip concrete barriers in open rural countryside
    const midS = sStart + this.chunkLength * 0.5;
    const midSt = this.scenarioManager.getStateAt(midS);
    const w = midSt.weights;

    if ((midSt.ruralWeight ?? 0) < 0.45) {
      // Side Barriers or Curbs depending on scenario weight along chunk
      for (const side of [-1, 1]) {
        const bPos = [];
        const bNorm = [];
        const bIdx = [];
        const xIn = side * (hw - 0.15);
        const xOut = side * (hw + 0.65);

        for (let i = 0; i <= steps; i++) {
          const s = sStart + (i / steps) * this.chunkLength;
          const f = this.spline.getFrameAt(s);
          const st = this.scenarioManager.getStateAt(s);
          const ruralDrop = 1.0 - Math.min(1.0, (st.ruralWeight ?? 0) * 1.4);
          const wallH = (0.24 + 1.3 * st.weights.bridge + 0.55 * st.weights.powerlineHighway) * ruralDrop;

          const pBotIn = f.pos.clone().addScaledVector(f.right, xIn);
          const pTopIn = pBotIn.clone().addScaledVector(f.up, wallH);
          const pTopOut = f.pos.clone().addScaledVector(f.right, xOut).addScaledVector(f.up, wallH);
          const pBotOut = f.pos.clone().addScaledVector(f.right, xOut).addScaledVector(f.up, -2.5);

          const pts = side === -1 ? [pBotIn, pTopIn, pTopOut, pBotOut] : [pBotOut, pTopOut, pTopIn, pBotIn];
          for (const p of pts) bPos.push(p.x, p.y, p.z);
          for (let k = 0; k < 4; k++) bNorm.push(-side * f.right.x, 0.35, -side * f.right.z);

          if (i < steps) {
            const base = i * 4;
            const next = (i + 1) * 4;
            for (let q = 0; q < 3; q++) {
              bIdx.push(base + q, base + q + 1, next + q);
              bIdx.push(base + q + 1, next + q + 1, next + q);
            }
          }
        }
        const bGeo = new THREE.BufferGeometry();
        bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
        bGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
        bGeo.setIndex(bIdx);
        bGeo.computeVertexNormals();
        group.add(new THREE.Mesh(bGeo, this.barrierMat));
      }
    }

    // Highway signage recycles with the road chunks and is excluded from rural scenery.
    const signCfg = this.config?.world ?? {};
    const spacing = THREE.MathUtils.clamp(signCfg.roadSignSpacingMeters ?? 440, 180, 1200);
    if (signCfg.roadSignsEnabled !== false) {
      const first = Math.max(0, Math.ceil((sStart - 110) / spacing));
      const last = Math.floor((sEnd - 0.001 - 110) / spacing);
      for (let idx = first; idx <= last; idx++) {
        const signS = 110 + idx * spacing;
        const state = this.scenarioManager.getStateAt(signS);
        const sw = state.weights;
        if ((state.ruralWeight ?? 0) < 0.4 && sw.bridge + sw.treeAvenue + sw.powerlineHighway + sw.townStreet + sw.downtown > 0.5) {
          this._addRoadSignGantry(group, signS, idx);
        }
      }
    }

    // 1) Bridge Lamps (Photo 0 iconic lamps)
    if (w.bridge > 0.2) {
      const lampStep = 42.0;
      const firstIdx = Math.ceil((sStart - 28.0) / lampStep);
      const lastIdx = Math.floor((sEnd - 0.001 - 28.0) / lampStep);
      for (let idx = firstIdx; idx <= lastIdx; idx++) {
        const sLamp = 28.0 + idx * lampStep;
        const stL = this.scenarioManager.getStateAt(sLamp);
        if (stL.weights.bridge < 0.35) continue;
        const f = this.spline.getFrameAt(sLamp);
        for (const side of [-1, 1]) {
          if (idx === 0 && side === -1 && stL.primaryId === 'bridge') continue;
          const isHeroRight = idx === 0 && side === 1 && sStart < 100 && sEnd > 0;
          this._addLampPost(
            group,
            f,
            side,
            hw + 0.6,
            8.4,
            0.95,
            isHeroRight ? 'heroRight' : 'bridge',
            chunkIdx
          );
        }
      }
    }

    // 2) Photo 1 — Twilight Tree Avenue (dense dark tree tunnel + red signals + sidewalks)
    if (w.treeAvenue > 0.15) {
      const taCfg = sc.treeAvenue ?? {};
      const density = taCfg.treeDensity ?? 1.0;
      const scaleMult = taCfg.treeScale ?? 1.0;
      const step = Math.max(8, 13.5 / Math.max(0.25, density));

      for (let side of [-1, 1]) {
        const sw = new THREE.Mesh(this.geoSidewalk, this.matConcrete);
        const fMid = this.spline.getFrameAt(midS);
        sw.scale.set(1.0, 1.0, this.chunkLength);
        sw.position.copy(fMid.pos).addScaledVector(fMid.right, side * (hw + 2.0)).addScaledVector(fMid.up, 0.06);
        sw.rotation.y = fMid.yaw;
        group.add(sw);
      }

      for (let s = sStart + 4; s < sEnd; s += step) {
        const st = this.scenarioManager.getStateAt(s);
        if (st.weights.treeAvenue < 0.18) continue;
        const f = this.spline.getFrameAt(s);
        for (const side of [-1, 1]) {
          const seed = Math.floor(s * 3.1 + side * 97);
          const scTree = (1.05 + seededRand(seed) * 0.40) * scaleMult * (0.65 + 0.35 * st.weights.treeAvenue);
          this._addTreeCluster(group, f, side, hw + 4.4 + seededRand(seed + 5) * 1.6, scTree, seed, 0.55);
          // Background secondary tree row for thick outer forest depth
          if (seededRand(seed + 8) > 0.25) {
            this._addTreeCluster(group, f, side, hw + 9.2 + seededRand(seed + 9) * 3.0, scTree * 1.25, seed + 1000, 0.2);
          }
        }
      }

      // Red traffic signals flanking the avenue every ~100m (Photo 1 red glowing dots)
      const sSig = sStart + 58;
      if (this.scenarioManager.getStateAt(sSig).weights.treeAvenue > 0.35) {
        const fSig = this.spline.getFrameAt(sSig);
        this._addTrafficSignal(group, fSig, -1, hw + 0.75, false, chunkIdx);
        this._addTrafficSignal(group, fSig, 1, hw + 0.75, false, chunkIdx);
      }
    }

    // 3) Photo 2 — Powerline Overpass (tall amber-orange streetlamps + forest border + overhead crossing wires!)
    if (w.powerlineHighway > 0.15) {
      const plCfg = sc.powerlineHighway ?? {};
      const treeDens = plCfg.treeDensity ?? 1.0;
      const wireDens = plCfg.powerlineSpanDensity ?? 1.0;

      // Dense roadside dark trees flanking highway (lower than Tree Avenue so sky stays wide open!)
      const tStep = Math.max(9, 14 / Math.max(0.25, treeDens));
      for (let s = sStart + 4; s < sEnd; s += tStep) {
        const st = this.scenarioManager.getStateAt(s);
        if (st.weights.powerlineHighway < 0.2) continue;
        const f = this.spline.getFrameAt(s);
        for (const side of [-1, 1]) {
          const seed = Math.floor(s * 2.7 + side * 51);
          const scTree = (0.58 + seededRand(seed) * 0.25);
          this._addTreeCluster(group, f, side, hw + 5.2 + seededRand(seed + 2) * 2.2, scTree, seed, 0.15);
        }
      }

      // Tall orange curved-arm streetlamps receding into distance (Photo 2!)
      const lampStep = 38.0;
      const fIdx = Math.ceil(sStart / lampStep);
      const lIdx = Math.floor((sEnd - 0.1) / lampStep);
      for (let i = fIdx; i <= lIdx; i++) {
        const sL = i * lampStep;
        if (this.scenarioManager.getStateAt(sL).weights.powerlineHighway < 0.3) continue;
        const fL = this.spline.getFrameAt(sL);
        for (const side of [-1, 1]) {
          this._addLampPost(group, fL, side, hw + 0.85, 10.6, 1.85, 'orange', chunkIdx);
        }
      }

      // Overhead crossing diagonal powerlines (Photo 2!)
      if (wireDens > 0.05) {
        const spanEvery = Math.max(30, 85 / wireDens);
        for (let sW = sStart + 22; sW < sEnd - 10; sW += spanEvery) {
          if (this.scenarioManager.getStateAt(sW).weights.powerlineHighway < 0.3) continue;
          const fA = this.spline.getFrameAt(sW);
          const fB = this.spline.getFrameAt(sW + 24);
          this._addUtilityPoleAndWires(group, fA, -1, hw + 3.2, 13.5, true);
          this._addUtilityPoleAndWires(group, fB, 1, hw + 3.2, 13.5, true);

          for (let wireIdx = 0; wireIdx < 2; wireIdx++) {
            const hOff = 12.2 + wireIdx * 0.65;
            const pLeft = fA.pos.clone().addScaledVector(fA.right, -(hw + 3.0)).addScaledVector(fA.up, hOff);
            const pRight = fB.pos.clone().addScaledVector(fB.right, hw + 3.0).addScaledVector(fB.up, hOff);
            this._addCatenaryWire(group, pLeft, pRight, 0.55 + wireIdx * 0.18);
          }
        }
      }
    }

    // 4) Photo 3 — Wet Town Street (brick storefronts + dense wooden poles & catenary wires + trees + signals)
    if (w.townStreet > 0.15) {
      const tsCfg = sc.townStreet ?? {};
      const bDens = tsCfg.buildingDensity ?? 1.0;
      const pDens = tsCfg.poleDensity ?? 1.0;

      // Sidewalks
      for (const side of [-1, 1]) {
        const sw = new THREE.Mesh(this.geoSidewalk, this.matConcrete);
        const fMid = this.spline.getFrameAt(midS);
        sw.scale.set(1.2, 1.0, this.chunkLength);
        sw.position.copy(fMid.pos).addScaledVector(fMid.right, side * (hw + 2.2)).addScaledVector(fMid.up, 0.08);
        sw.rotation.y = fMid.yaw;
        group.add(sw);
      }

      // Brick low-rise storefronts (especially prominent on the right, trees & mixed buildings on left like Photo 3!)
      const bStep = Math.max(16, 26 / Math.max(0.25, bDens));
      for (let s = sStart + 10; s < sEnd; s += bStep) {
        if (this.scenarioManager.getStateAt(s).weights.townStreet < 0.2) continue;
        const f = this.spline.getFrameAt(s);
        for (const side of [-1, 1]) {
          const seed = Math.floor(s * 1.9 + side * 73);
          if (side === -1 && seededRand(seed) > 0.42) {
            this._addTreeCluster(group, f, -1, hw + 4.8, 0.85, seed, 0.2);
          } else {
            const bW = 10 + seededRand(seed + 1) * 6;
            const bH = 6.2 + seededRand(seed + 2) * 5.2;
            const bD = 12 + seededRand(seed + 3) * 8;
            const bMesh = new THREE.Mesh(
              this.geoBox1,
              seededRand(seed + 4) > 0.35 ? this.matTownWindows : this.matBrickWall
            );
            bMesh.scale.set(bW, bH, bD);
            bMesh.position
              .copy(f.pos)
              .addScaledVector(f.right, side * (hw + 4.4 + bW * 0.5))
              .addScaledVector(f.up, bH * 0.5);
            bMesh.rotation.y = f.yaw;
            group.add(bMesh);

            // Gable/cornice silhouette roof on select buildings (Photo 3 right brick building!)
            if (seededRand(seed + 5) > 0.45) {
              const roof = new THREE.Mesh(this.geoBox1, this.matBrickDark);
              roof.scale.set(bW * 0.94, 1.4, bD * 0.96);
              roof.position.copy(bMesh.position).addScaledVector(f.up, bH * 0.5 + 0.65);
              roof.rotation.y = f.yaw;
              group.add(roof);
            }
          }
        }
      }

      // Utility poles along street with multi-strand drooping wires + street crossings (Photo 3!)
      const poleStep = Math.max(18, 28 / Math.max(0.3, pDens));
      let prevRightPole = null;
      let prevLeftPole = null;
      for (let s = sStart + 8; s < sEnd + 8; s += poleStep) {
        if (this.scenarioManager.getStateAt(s).weights.townStreet < 0.2) continue;
        const f = this.spline.getFrameAt(s);
        const pRightBase = this._addUtilityPoleAndWires(group, f, 1, hw + 1.5, 11.4, true);
        const pLeftBase = this._addUtilityPoleAndWires(group, f, -1, hw + 1.9, 10.8, true);

        if (prevRightPole) {
          for (let wIdx = 0; wIdx < 3; wIdx++) {
            const hW = 9.2 + wIdx * 0.75;
            this._addCatenaryWire(
              group,
              prevRightPole.clone().add(new THREE.Vector3(0, hW, 0)),
              pRightBase.clone().add(new THREE.Vector3(0, hW, 0)),
              0.75 + wIdx * 0.12
            );
          }
        }
        if (prevLeftPole) {
          this._addCatenaryWire(
            group,
            prevLeftPole.clone().add(new THREE.Vector3(0, 9.6, 0)),
            pLeftBase.clone().add(new THREE.Vector3(0, 9.6, 0)),
            0.7
          );
        }
        // Occasional crossing wire overhead
        if (Math.floor(s / poleStep) % 2 === 0) {
          this._addCatenaryWire(
            group,
            pLeftBase.clone().add(new THREE.Vector3(0, 10.1, 0)),
            pRightBase.clone().add(new THREE.Vector3(0, 10.6, 0)),
            0.55
          );
        }
        prevRightPole = pRightBase;
        prevLeftPole = pLeftBase;
      }

      // Traffic signals ahead
      const sSig = sStart + 58;
      if (this.scenarioManager.getStateAt(sSig).weights.townStreet > 0.3) {
        const fSig = this.spline.getFrameAt(sSig);
        this._addTrafficSignal(group, fSig, 1, hw + 0.85, true, chunkIdx);
        this._addTrafficSignal(group, fSig, -1, hw + 0.85, true, chunkIdx);
      }
    }

    // 5) Photo 4 — Downtown Skyscraper Canyon (tall stepped towers, lit window grids, neon signs, urban amber lamps)
    if (w.downtown > 0.15) {
      const dtCfg = sc.downtown ?? {};
      const skyDens = dtCfg.skyscraperDensity ?? 1.0;
      const skyHeightMult = dtCfg.skyscraperHeight ?? 1.0;

      for (const side of [-1, 1]) {
        const sw = new THREE.Mesh(this.geoSidewalk, this.matConcrete);
        const fMid = this.spline.getFrameAt(midS);
        sw.scale.set(1.6, 1.0, this.chunkLength);
        sw.position.copy(fMid.pos).addScaledVector(fMid.right, side * (hw + 2.6)).addScaledVector(fMid.up, 0.08);
        sw.rotation.y = fMid.yaw;
        group.add(sw);
      }

      const bStep = Math.max(16, 23 / Math.max(0.3, skyDens));
      for (let s = sStart + 8; s < sEnd; s += bStep) {
        if (this.scenarioManager.getStateAt(s).weights.downtown < 0.2) continue;
        const f = this.spline.getFrameAt(s);
        for (const side of [-1, 1]) {
          const seed = Math.floor(s * 2.3 + side * 137);
          const bW = 14 + seededRand(seed + 1) * 10;
          const bH = (26 + seededRand(seed + 2) * 52) * skyHeightMult * (0.55 + 0.45 * w.downtown);
          const bD = 15 + seededRand(seed + 3) * 7;

          const useLitMat = seededRand(seed + 4) > 0.22;
          const tower = new THREE.Mesh(this.geoBox1, useLitMat ? this.matCityWindows : this.matTowerBody);
          tower.scale.set(bW, bH, bD);
          tower.position
            .copy(f.pos)
            .addScaledVector(f.right, side * (hw + 5.2 + bW * 0.5))
            .addScaledVector(f.up, bH * 0.5);
          tower.rotation.y = f.yaw;
          group.add(tower);

          // Stepped architectural crown on taller towers
          if (bH > 40) {
            const crownH = bH * 0.22;
            const crown = new THREE.Mesh(this.geoBox1, this.matTowerBody);
            crown.scale.set(bW * 0.72, crownH, bD * 0.72);
            crown.position.copy(tower.position).addScaledVector(f.up, bH * 0.5 + crownH * 0.5);
            crown.rotation.y = f.yaw;
            group.add(crown);
          }

          // Vertical glowing storefront/theater sign on lower facade (Photo 4!)
          if (seededRand(seed + 6) > 0.54) {
            const signH = 3.2 + seededRand(seed + 7) * 2.4;
            const isWarm = seededRand(seed + 8) > 0.35;
            const sign = new THREE.Mesh(this.geoBox1, isWarm ? this.matNeonWarm : this.matNeonCyan);
            sign.scale.set(0.28, signH, 0.85);
            sign.position
              .copy(f.pos)
              .addScaledVector(f.right, side * (hw + 4.4))
              .addScaledVector(f.up, 5.2 + signH * 0.5);
            sign.rotation.y = f.yaw;
            group.add(sign);

            const signGlow = new THREE.Sprite(
              new THREE.SpriteMaterial({
                map: isWarm ? this.texOrangeLampGlow : this.texLampGlow,
                color: new THREE.Color(isWarm ? 0xffae52 : 0x90e8dc),
                blending: THREE.AdditiveBlending,
                transparent: true,
                depthWrite: false,
                opacity: 0.36,
              })
            );
            signGlow.position.copy(sign.position);
            signGlow.scale.set(3.2, 5.2, 1);
            group.add(signGlow);
            this.ambientLightSprites.push({
              sprite: signGlow,
              baseOpacity: 0.36,
              type: 'neon',
              chunkIdx,
            });
          }
        }
      }

      // Dense warm urban streetlamps along both sidewalks (Photo 4!)
      const uLampStep = 28.0;
      const fIdx = Math.ceil(sStart / uLampStep);
      const lIdx = Math.floor((sEnd - 0.1) / uLampStep);
      for (let i = fIdx; i <= lIdx; i++) {
        const sL = i * uLampStep;
        if (this.scenarioManager.getStateAt(sL).weights.downtown < 0.25) continue;
        const fL = this.spline.getFrameAt(sL);
        for (const side of [-1, 1]) {
          this._addLampPost(group, fL, side, hw + 1.1, 7.2, 1.1, 'orange', chunkIdx);
        }
      }
    }

    // 6) New Photo 2 — Misty Country Road (near B&W fog, rustic barrier, silhouette signs, trees, distant silhouettes)
    if ((w.mistyCountryRoad ?? 0) > 0.35) {
      const mcCfg = sc.mistyCountryRoad ?? {};
      const propDens = mcCfg.propDensity ?? 1.0;

      // Left foreground rustic wooden/metal barrier + circular/triangular silhouette signposts
      const stepB = Math.max(46, 84 / Math.max(0.3, propDens));
      let idxM = 0;
      for (let s = sStart + 18; s < sEnd - 8; s += stepB) {
        if ((this.scenarioManager.getStateAt(s).weights.mistyCountryRoad ?? 0) < 0.25) continue;
        const f = this.spline.getFrameAt(s);
        this._addRusticBarrier(group, f, -1, hw - 1.5, 6.4);
        this._addCountrySigns(group, f, -1, hw - 0.75);

        // Right-side single round pole sign + sparse soft distant trees like Photo 2
        this._addCountrySigns(group, f, 1, hw + 0.45);
        const seed = Math.floor(s * 2.1 + 37);
        this._addTreeCluster(group, f, 1, hw + 10.5 + seededRand(seed) * 6.0, 0.62, seed, 0.04);
        this._addTreeCluster(group, f, 1, hw + 16.5 + seededRand(seed + 1) * 7.0, 0.72, seed + 17, 0.04);

        // Occasional distant lattice pylon fading softly into left fog (never a sharp row)
        if (idxM % 2 === 0) {
          const pPos = f.pos.clone().addScaledVector(f.right, -38.0).addScaledVector(f.fwd, 20.0);
          this._addLatticePylon(group, pPos, f.yaw, 23.0, 'tall');
        }
        idxM++;
      }

      // Mysterious pair of dark walking figures in the fog ahead-right (configurable)
      if (mcCfg.silhouettesEnabled !== false) {
        const sSil = sStart + 46;
        if ((this.scenarioManager.getStateAt(sSil).weights.mistyCountryRoad ?? 0) > 0.35) {
          const fSil = this.spline.getFrameAt(sSil);
          this._addMistySilhouettes(group, fSil, 3.3);
        }
      }
    }

    // A single high-voltage corridor: towers share a global grid and conductors cross chunk boundaries.
    if ((w.pylonSteppe ?? 0) > 0.15) {
      const density = Math.max(0.25, sc.pylonSteppe?.pylonDensity ?? 1);
      const spacing = THREE.MathUtils.clamp(220 / Math.sqrt(density), 155, 400);
      const first = Math.ceil((sStart - 35) / spacing), last = Math.floor((sEnd - 0.001 - 35) / spacing);
      for (let i=first; i<=last; i++) {
        const sPole=35+i*spacing;
        if (sPole < 0) continue;
        if ((this.scenarioManager.getStateAt(sPole).weights.pylonSteppe ?? 0) < 0.25) continue;
        const f=this.spline.getFrameAt(sPole), next=this.spline.getFrameAt(sPole+spacing);
        const side=-25, height=30;
        const base=f.pos.clone().addScaledVector(f.right,side);
        const anchors=this._addLatticePylon(group,base,f.yaw,height,'tall');
        if ((this.scenarioManager.getStateAt(sPole+spacing).weights.pylonSteppe ?? 0) > 0.15) {
          const nextAnchors=this._pylonWireAnchors(next,side,height);
          for(let j=0;j<anchors.length;j++) this._addCatenaryWire(group,anchors[j],nextAnchors[j],Math.min(5,spacing*.018));
        }
      }
    }

    // Sunset residential street: low dark houses, repeating utility poles, wires and warm lamps.
    if ((w.sunsetStreet ?? 0) > 0.15) {
      const cfg=sc.sunsetStreet ?? {}, step=Math.max(18,30/Math.max(.3,cfg.houseDensity??1));
      const first=Math.ceil((sStart-8)/step), last=Math.floor((sEnd-.001-8)/step);
      for(let i=first;i<=last;i++) {
        const ss=8+i*step;if(ss<0)continue;if((this.scenarioManager.getStateAt(ss).weights.sunsetStreet??0)<.2)continue;
        const f=this.spline.getFrameAt(ss);
        for(const side of [-1,1]) {
          const seed=i*53+side*41, width=10+seededRand(seed)*4, height=5+seededRand(seed+1)*3;
          const house=new THREE.Mesh(this.geoBox1,this.matBrickDark);house.scale.set(width,height,step*.82);
          house.position.copy(f.pos).addScaledVector(f.right,side*(hw+5+width*.5)).addScaledVector(f.up,height*.5);house.rotation.y=f.yaw;group.add(house);
          const roof=new THREE.Mesh(this.geoBox1,this.matTowerBody);roof.scale.set(width*1.08,.7,step*.88);roof.position.copy(house.position).addScaledVector(f.up,height*.5+.35);roof.rotation.y=f.yaw;group.add(roof);
        }
      }
      const poleStep=THREE.MathUtils.clamp(cfg.poleSpacingMeters??42,25,80), firstP=Math.ceil((sStart-10)/poleStep),lastP=Math.floor((sEnd-.001-10)/poleStep);
      for(let i=firstP;i<=lastP;i++) {
        const ss=10+i*poleStep;if(ss<0)continue;if((this.scenarioManager.getStateAt(ss).weights.sunsetStreet??0)<.2)continue;
        const f=this.spline.getFrameAt(ss),next=this.spline.getFrameAt(ss+poleStep);
        const base=this._addUtilityPoleAndWires(group,f,-1,hw+1.6,10.5,true);
        if((this.scenarioManager.getStateAt(ss+poleStep).weights.sunsetStreet??0)>.15){
          const nextBase=next.pos.clone().addScaledVector(next.right,-(hw+1.6));
          for(const [offset,height] of [[-.8,9.95],[0,9.95],[.8,9.95],[-.55,9.15],[.55,9.15]]) this._addCatenaryWire(group,base.clone().addScaledVector(f.up,height).addScaledVector(f.right,offset),nextBase.clone().addScaledVector(next.up,height).addScaledVector(next.right,offset),.7);
        }
        if(i%2===0)this._addLampPost(group,f,-1,hw+2.1,8.5,1.2,'orange',chunkIdx);
      }
    }

    // Urban rail crosses the road overhead; the crossing belongs to exactly one chunk.
    if ((w.urbanRail ?? 0) > 0.15) {
      for(const at of this._urbanCrossingsInRange(Math.max(0,sStart),sEnd)) this._addUrbanRailCrossing(group,at);
      const nearbyCrossings=this._urbanCrossingsInRange(Math.max(0,sStart-25),sEnd+25);
      const towerStep=Math.max(22,40/Math.max(.3,sc.urbanRail?.towerDensity??1));
      for(let ss=sStart+9;ss<sEnd;ss+=towerStep){if(ss<0 || nearbyCrossings.some(at=>Math.abs(at-ss)<20))continue;const ft=this.spline.getFrameAt(ss);for(const side of [-1,1]){const seed=Math.floor(ss*3+side*29),height=24+seededRand(seed)*48,width=11+seededRand(seed+3)*7;
        const tower=new THREE.Mesh(this.geoBox1,this.matCityWindows);tower.scale.set(width,height,towerStep*.78);tower.position.copy(ft.pos).addScaledVector(ft.right,side*(hw+5+width*.5)).addScaledVector(ft.up,height*.5);tower.rotation.y=ft.yaw;group.add(tower);}}
      const signS=sStart+65;if((this.scenarioManager.getStateAt(signS).weights.urbanRail??0)>.3){const fs=this.spline.getFrameAt(signS);this._addTrafficSignal(group,fs,1,hw+1.2,false,chunkIdx);}
      const lampStep=36,firstL=Math.ceil((sStart-18)/lampStep),lastL=Math.floor((sEnd-.001-18)/lampStep);
      for(let i=firstL;i<=lastL;i++){let ss=18+i*lampStep,fl=this.spline.getFrameAt(ss);if((this.scenarioManager.getStateAt(ss).weights.urbanRail??0)>.25)this._addLampPost(group,fl,1,hw+1,8,1.1,'orange',chunkIdx);}
    }

    this.scene.add(group);
    this.chunks.set(chunkIdx, group);
  }

  _buildBridgeSpan(span) {
    const group = new THREE.Group();
    const xCable = 10.2;
    const cableSegments = 48;
    const scBr = this.config?.scenarios?.bridge ?? {};
    const wCfg = this.config?.world ?? {};
    const cableInt = scBr.cableLightIntensity ?? wCfg.cableLightIntensity ?? 1.0;
    const cableSize = scBr.cableLightSize ?? wCfg.cableLightSize ?? 1.0;

    for (const side of [-1, 1]) {
      const cablePoints = [];
      for (let i = 0; i <= cableSegments; i++) {
        const u = i / cableSegments;
        const s = span.sStart + u * (span.sEnd - span.sStart);
        const f = this.spline.getFrameAt(s);
        const norm = (s - span.sMid) / span.halfSpan;
        const h = span.midHeight + (span.towerHeight - span.midHeight) * (norm * norm);
        const pt = f.pos
          .clone()
          .addScaledVector(f.right, side * xCable)
          .addScaledVector(f.up, h);
        cablePoints.push(pt);
      }

      const curve = new THREE.CatmullRomCurve3(cablePoints);
      const cableGeo = new THREE.TubeGeometry(curve, 56, 0.055, 5, false);
      group.add(new THREE.Mesh(cableGeo, this.cableMat));

      const hangerMat = new THREE.LineBasicMaterial({ color: 0x101812, transparent: true, opacity: 0.52 });
      const hangerVerts = [];
      for (let s = span.sStart + 14; s <= span.sEnd - 14; s += 13.0) {
        const f = this.spline.getFrameAt(s);
        const norm = (s - span.sMid) / span.halfSpan;
        const h = span.midHeight + (span.towerHeight - span.midHeight) * (norm * norm);
        if (h > 2.2) {
          const topPt = f.pos.clone().addScaledVector(f.right, side * xCable).addScaledVector(f.up, h);
          const botPt = f.pos.clone().addScaledVector(f.right, side * (xCable - 0.35)).addScaledVector(f.up, 1.3);
          hangerVerts.push(topPt.x, topPt.y, topPt.z, botPt.x, botPt.y, botPt.z);
        }
      }
      if (hangerVerts.length > 0) {
        const hGeo = new THREE.BufferGeometry();
        hGeo.setAttribute('position', new THREE.Float32BufferAttribute(hangerVerts, 3));
        group.add(new THREE.LineSegments(hGeo, hangerMat));
      }

      const tex = side === -1 ? this.texAmberGlow : this.texCoolAmberGlow;
      const orbColor = side === -1 ? new THREE.Color(0xffe0a0) : new THREE.Color(0xffebc2);
      const haloColor = side === -1 ? new THREE.Color(0xffb452) : new THREE.Color(0xf2c870);

      for (let s = span.sStart + 12; s <= span.sEnd - 12; s += 10.6) {
        const f = this.spline.getFrameAt(s);
        const norm = (s - span.sMid) / span.halfSpan;
        const h = span.midHeight + (span.towerHeight - span.midHeight) * (norm * norm);
        const lightPos = f.pos
          .clone()
          .addScaledVector(f.right, side * xCable)
          .addScaledVector(f.up, h - 0.14);

        const tipFade = 1.0 - THREE.MathUtils.smoothstep(Math.abs(norm), 0.78, 1.0) * 0.65;

        const baseOrbOp = 0.95 * tipFade;
        const orb = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: tex,
            color: orbColor,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            opacity: Math.min(1.0, baseOrbOp * cableInt),
          })
        );
        orb.position.copy(lightPos);
        orb.scale.set(1.38 * cableSize, 1.38 * cableSize, 1);
        group.add(orb);

        const baseHaloOp = 0.42 * tipFade;
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: tex,
            color: haloColor,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false,
            opacity: Math.min(1.0, baseHaloOp * cableInt),
          })
        );
        halo.position.copy(lightPos);
        halo.scale.set(3.2 * cableSize, 3.2 * cableSize, 1);
        group.add(halo);

        this.cableLightSprites.push(
          { sprite: orb, baseOpacity: baseOrbOp, baseScale: 1.38, spanId: span.id },
          { sprite: halo, baseOpacity: baseHaloOp, baseScale: 3.2, spanId: span.id }
        );
      }
    }

    const placeTower = (sTower) => {
      const f = this.spline.getFrameAt(sTower);
      const hT = span.towerHeight + 4.0;
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(this.geoBox1, this.steelMat);
        leg.scale.set(0.95, hT + 14.0, 1.4);
        leg.position
          .copy(f.pos)
          .addScaledVector(f.right, side * xCable)
          .addScaledVector(f.up, (hT - 14.0) * 0.5);
        leg.rotation.y = f.yaw;
        group.add(leg);
      }
      const cross = new THREE.Mesh(this.geoBox1, this.steelMat);
      cross.scale.set(xCable * 2 + 1.0, 1.0, 1.0);
      cross.position.copy(f.pos).addScaledVector(f.up, span.towerHeight * 0.96);
      cross.rotation.y = f.yaw;
      group.add(cross);
    };

    if (span.hasStartTower) placeTower(span.sStart);
    if (span.hasEndTower) placeTower(span.sEnd);

    this.scene.add(group);
    this.spanGroups.set(span.id, group);
    this.spansBuilt.add(span.id);
  }

  update(playerS, playerPos, playerFwd, playerRight, trafficVehicles, envState, time, carPose = null, nukeState = null) {
    // 1. Update Sky Dome with Day/Night + Weather + Scenario State + Nuclear Sequence
    const nFlash = nukeState?.flashIntensity ?? 0.0;
    const nAsh = nukeState?.ashDarkness ?? 0.0;
    const nBlackout = nukeState?.blackout ?? 0.0;
    const nVis = Math.max(0.0, 1.0 - nBlackout);

    this.sky.update(playerPos, envState, time, nukeState);
    const ruralSkyFade = Math.max(
      0,
      1.0 - ((envState.poppyWeight ?? 0) + (envState.mistyWeight ?? 0) + (envState.pylonWeight ?? 0))
    );
    this.skylinePoints.position.set(playerPos.x * 0.65, 0, playerPos.z * 0.65);
    this.skylinePoints.material.opacity = (0.1 + 0.34 * envState.streetLightFactor) * ruralSkyFade * nVis * (1.0 - nAsh * 0.85);

    // 2. Update Road Shader (Headlights stay anchored to carPose even while walking!)
    const hlOrigin = carPose?.pos || playerPos;
    const hlFwd = carPose?.fwd || playerFwd;
    const hlRight = carPose?.right || playerRight;
    this.roadUniforms.uTime.value = time;
    this.roadUniforms.uCarPos.value.copy(hlOrigin);
    this.roadUniforms.uCarFwd.value.copy(hlFwd);
    this.roadUniforms.uCarRight.value.copy(hlRight);
    this.roadUniforms.uHeadlightActive.value = envState.headlightFactor * (1.0 - nBlackout);
    this.roadUniforms.uWetness.value = envState.wetness;
    this.roadUniforms.uDaylightFactor.value = envState.daylightFactor;
    this.roadUniforms.uStreetLightFactor.value = envState.streetLightFactor;
    this.roadUniforms.uSkyHorizon.value.copy(envState.skyHorizon);
    this.roadUniforms.uFogColor.value.copy(envState.fogColor);
    this.roadUniforms.uFogDensity.value = envState.fogDensity;
    this.roadUniforms.uNukeFlash.value = nFlash;
    this.roadUniforms.uNukeAshDarkness.value = nAsh;
    this.roadUniforms.uNukeBlackout.value = nBlackout;

    const tailArr = this.roadUniforms.uTrafficTailPos.value;
    const headArr = this.roadUniforms.uTrafficHeadPos.value;
    let idx = 0;
    if (carPose?.isParked && carPose.tailPos) {
      tailArr[idx].copy(carPose.tailPos);
      headArr[idx].set(0, -999, 0);
      idx++;
    }
    for (let i = 0; i < trafficVehicles.length && idx < 12; i++) {
      const v = trafficVehicles[i];
      if (v.s > playerS - 30 && v.s < playerS + 260) {
        tailArr[idx].copy(v.tailWorldPos);
        headArr[idx].copy(v.headWorldPos);
        idx++;
      }
    }
    for (; idx < 12; idx++) {
      tailArr[idx].set(0, -999, 0);
      headArr[idx].set(0, -999, 0);
    }

    // 3. Modulate Lamp, Signal, Neon & Building Window Glows by Day/Night + Config
    const wCfg = this.config?.world ?? {};
    const sc = this.config?.scenarios ?? {};
    const lampInt = wCfg.streetLampIntensity ?? 1.0;
    const lampHalo = wCfg.streetLampHaloScale ?? 1.0;
    const slFactor = envState.streetLightFactor;

    for (let i = 0; i < this.streetLampSprites.length; i++) {
      const item = this.streetLampSprites[i];
      const mult = item.style === 'orange' ? (sc.powerlineHighway?.lampIntensity ?? 1.0) : 1.0;
      const dayFade = 0.08 + 0.92 * slFactor;
      item.sprite.material.opacity = Math.min(1.0, item.baseOpacity * lampInt * mult * dayFade);
      const s = item.baseScale * (item.isHalo ? lampHalo : 0.65 + 0.35 * lampHalo);
      item.sprite.scale.set(s, s, 1);
    }

    const sigGlow = sc.treeAvenue?.trafficLightGlow ?? 1.0;
    const neonGlow = sc.downtown?.neonSignGlow ?? 1.0;
    for (let i = 0; i < this.ambientLightSprites.length; i++) {
      const item = this.ambientLightSprites[i];
      if (item.type === 'signal') {
        item.sprite.material.opacity = Math.min(1.0, item.baseOpacity * sigGlow * (0.45 + 0.55 * slFactor));
      } else {
        item.sprite.material.opacity = Math.min(1.0, item.baseOpacity * neonGlow * (0.25 + 0.75 * slFactor));
      }
    }

    const cableInt = sc.bridge?.cableLightIntensity ?? wCfg.cableLightIntensity ?? 1.0;
    const cableSize = sc.bridge?.cableLightSize ?? wCfg.cableLightSize ?? 1.0;
    for (let i = 0; i < this.cableLightSprites.length; i++) {
      const item = this.cableLightSprites[i];
      item.sprite.material.opacity = Math.min(1.0, item.baseOpacity * cableInt * (0.18 + 0.82 * slFactor));
      const s = item.baseScale * cableSize;
      item.sprite.scale.set(s, s, 1);
    }

    this.matTownWindows.emissiveIntensity = (sc.townStreet?.windowGlow ?? 1.0) * (0.15 + 0.85 * slFactor);
    this.matCityWindows.emissiveIntensity = (sc.downtown?.windowGlow ?? 1.0) * (0.20 + 0.95 * slFactor);

    // Animate each train in its own chunk, moving sideways across the street.
    // It is only displayed while fully supported by its 140 m bridge.
    const trainEnabled=this.config?.scenarios?.urbanRail?.trainEnabled !== false;
    for(const grp of this.chunks.values()) for(const crossing of grp.children) {
      if(!crossing.userData.railCrossing) continue;
      if(crossing.railStartTime===null) crossing.railStartTime=time;
      const phase=((time-crossing.railStartTime)%22+22)%22;
      const lateral=-58+((phase*6+33)%132);
      crossing.railTrain.position.x=lateral;
      crossing.railTrain.visible=trainEnabled && lateral<=43;
    }

    // 4. Chunk & Span Streaming
    const minChunk = Math.floor((playerS - 480) / this.chunkLength);
    const maxChunk = Math.floor((playerS + 1320) / this.chunkLength);

    for (let c = minChunk; c <= maxChunk; c++) {
      if (!this.chunks.has(c)) {
        this._buildRoadChunk(c);
      }
    }
    for (const [c, grp] of this.chunks.entries()) {
      if (c < minChunk - 1 || c > maxChunk + 1) {
        this.scene.remove(grp);
        grp.traverse((obj) => {
          if (
            obj.geometry &&
            obj.geometry !== this.geoBox1 &&
            obj.geometry !== this.geoCyl1 &&
            obj.geometry !== this.geoCanopyA &&
            obj.geometry !== this.geoCanopyB &&
            obj.geometry !== this.geoSidewalk &&
          obj.geometry !== this.geoRoadSignFace
          ) {
            obj.geometry.dispose();
          }
          if (obj.isInstancedMesh) obj.dispose();
          if (obj.isSprite && obj.material) obj.material.dispose();
        });
        this.chunks.delete(c);
        this.streetLampSprites = this.streetLampSprites.filter((item) => item.chunkIdx !== c);
        this.ambientLightSprites = this.ambientLightSprites.filter((item) => item.chunkIdx !== c);
      }
    }

    const visibleSpans = this.spline.getBridgeSpansInRange(playerS - 300, playerS + 1400);
    const activeIds = new Set(visibleSpans.map((s) => s.id));
    for (const span of visibleSpans) {
      if (!this.spansBuilt.has(span.id)) {
        this._buildBridgeSpan(span);
      }
    }
    for (const [id, grp] of this.spanGroups.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(grp);
        grp.traverse((obj) => {
          if (obj.geometry && obj.geometry !== this.geoBox1) obj.geometry.dispose();
          if (obj.isSprite && obj.material) obj.material.dispose();
        });
        this.spanGroups.delete(id);
        this.spansBuilt.delete(id);
        this.cableLightSprites = this.cableLightSprites.filter((item) => item.spanId !== id);
      }
    }
  }
}
