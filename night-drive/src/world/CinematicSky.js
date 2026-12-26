import * as THREE from "three";

// Shared cinematic sky shader, unchanged from the original procedural world.
export class CinematicSky {
  constructor(scene, config) {
    this.scene = scene;
    this.config = config;
    const w = this.config?.world ?? {};
    const geo = new THREE.SphereGeometry(2200, 48, 32);
    this.skyUniforms = {
      uTime: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3() },
      uFogBankBrightness: { value: w.fogBankBrightness ?? 1.15 },
      uSkyDarkness: { value: w.skyDarkness ?? 1.0 },
      uSkyZenith: { value: new THREE.Color(0.007, 0.011, 0.009) },
      uSkyMid: { value: new THREE.Color(0.012, 0.018, 0.015) },
      uSkyHorizon: { value: new THREE.Color(0.022, 0.032, 0.025) },
      uMistColor: { value: new THREE.Color(0.54, 0.76, 0.6) },
      uCloudCover: { value: 0.84 },
      uDaylightFactor: { value: 0.0 },
      uNightFactor: { value: 1.0 },
      uBridgeWeight: { value: 1.0 },
      uOrangeCloudIntensity: { value: 0.0 },
      uPinkCloudIntensity: { value: 0.0 },
      uMistyGlowIntensity: { value: 0.0 },
      uSkyStreaks: { value: 0.0 },
      uNukeFlash: { value: 0.0 },
      uNukeDir: { value: new THREE.Vector3(0, 0.04, -1) },
      uNukeAshDarkness: { value: 0.0 },
      uNukeBlackout: { value: 0.0 },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldDir;
        uniform float uTime;
        uniform vec3 uPlayerPos;
        uniform float uFogBankBrightness;
        uniform float uSkyDarkness;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyMid;
        uniform vec3 uSkyHorizon;
        uniform vec3 uMistColor;
        uniform float uCloudCover;
        uniform float uDaylightFactor;
        uniform float uNightFactor;
        uniform float uBridgeWeight;
        uniform float uOrangeCloudIntensity;
        uniform float uPinkCloudIntensity;
        uniform float uMistyGlowIntensity;
        uniform float uSkyStreaks;
        uniform float uNukeFlash;
        uniform vec3 uNukeDir;
        uniform float uNukeAshDarkness;
        uniform float uNukeBlackout;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = rot * p * 2.05 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float elev = d.y;

          // Smooth vertical gradient (never sunny blue — cloudy/twilight/night)
          float tMid = smoothstep(0.0, 0.32, max(elev, 0.0));
          float tZen = smoothstep(0.22, 0.85, max(elev, 0.0));
          vec3 col = mix(uSkyHorizon, uSkyMid, tMid);
          col = mix(col, uSkyZenith, tZen);

          if (elev > -0.05) {
            vec2 cloudUV = d.xz / (max(elev, 0.04) + 0.25) * 0.62;
            cloudUV += vec2(uTime * 0.003, uPlayerPos.z * 0.00003);
            float n1 = fbm(cloudUV * 1.35);
            float n2 = fbm(cloudUV * 2.9 - vec2(2.3, 1.1));
            float cloudShape = smoothstep(0.28, 0.80, n1 * 0.72 + n2 * 0.34);

            // Always-present overcast cloud texture (stronger during day/dusk, mistier at night)
            float overcastMix = smoothstep(0.25, 0.88, n1 * 0.68 + n2 * 0.32) * uCloudCover;
            vec3 cloudShade = mix(uSkyZenith * 0.72, uSkyHorizon * 1.18, 0.52);
            float cloudVis = (0.35 + 0.65 * (1.0 - uNightFactor * 0.65));
            col = mix(col, cloudShade, overcastMix * 0.62 * cloudVis);

            // Bridge iconic left mist cloud (strongest in bridge + dark phases)
            float wisp = n2 * 0.28 - 0.14;
            float leftBias = smoothstep(0.08 + wisp, -0.34 + wisp, d.x) * smoothstep(0.45, -0.85, d.z);
            float elevBand = smoothstep(-0.02, 0.16, elev) * (1.0 - smoothstep(0.28, 0.65, elev));
            float fogLuminance = leftBias * elevBand * (0.34 + 0.72 * cloudShape);

            vec3 mistBright = uMistColor * 1.18;
            vec3 mistMid = uMistColor * 0.25;
            col += mix(mistMid, mistBright, smoothstep(0.18, 0.88, fogLuminance))
                 * fogLuminance * uFogBankBrightness * (0.35 + 0.65 * uBridgeWeight);

            // Photo 1: lone burning orange-red sunset cloud floating in open forward twilight sky
            if (uOrangeCloudIntensity > 0.01) {
              vec2 ocPos = vec2(d.x + 0.02, d.y - 0.14);
              float ocDist = length(ocPos * vec2(2.6, 5.2));
              float ocNoise = fbm(d.xy * 14.0 + vec2(3.1, 7.4));
              float ocShape = (1.0 - smoothstep(0.06, 0.34, ocDist + (ocNoise - 0.5) * 0.24));
              float ocCore = (1.0 - smoothstep(0.02, 0.17, ocDist + (ocNoise - 0.5) * 0.12));
              vec3 ocGlow = mix(vec3(0.45, 0.14, 0.10), vec3(1.55, 0.30, 0.04), ocCore);
              col += ocGlow * ocShape * uOrangeCloudIntensity;
            }

            // New Photo 1 (Poppy Field): long low bank of warm pink-coral cumulus clouds hugging the horizon
            if (uPinkCloudIntensity > 0.01) {
              float azim = atan(d.x, -d.z);
              float ridgeNoise = fbm(vec2(azim * 4.8 + 1.4, elev * 22.0 + 3.2));
              float puffy = fbm(vec2(azim * 13.0 - 2.1, elev * 36.0 + 0.7));
              float bankTop = 0.088 + 0.058 * ridgeNoise + 0.025 * puffy;
              float bankBot = 0.002 + 0.010 * puffy;
              float bankMask = smoothstep(bankBot - 0.01, bankBot + 0.016, elev)
                             * (1.0 - smoothstep(bankTop - 0.026, bankTop + 0.014, elev));
              float billowShade = smoothstep(0.30, 0.78, puffy * 0.72 + ridgeNoise * 0.45);
              vec3 pinkDeep = vec3(0.34, 0.12, 0.24);
              vec3 pinkBright = vec3(0.82, 0.30, 0.46);
              vec3 pinkCol = mix(pinkDeep, pinkBright, billowShade);
              col = mix(col, pinkCol, clamp(bankMask * 0.92 * uPinkCloudIntensity, 0.0, 0.94));
            }

            // New Photo 2 (Misty Country Road): luminous upper-right silver fog bank
            if (uMistyGlowIntensity > 0.01) {
              float upperGlow = smoothstep(0.06, 0.42, elev) * (0.35 + 0.65 * smoothstep(-0.18, 0.55, d.x));
              float mistTex = 0.70 + 0.30 * n1;
              col += vec3(0.34, 0.34, 0.33) * upperGlow * mistTex * uMistyGlowIntensity;
            }

            // New Photo 3 (Pylon Steppe): horizontal striated cloud bands in stark overcast sky
            if (uSkyStreaks > 0.01) {
              float bandNoise = fbm(vec2(d.x * 2.4 + 0.5, elev * 28.0 + uTime * 0.002));
              float streak = smoothstep(0.35, 0.72, bandNoise) * smoothstep(0.0, 0.35, elev);
              col *= mix(1.0, 0.84 + 0.28 * streak, uSkyStreaks * 0.85);
            }
          }

          if (elev < 0.0) {
            float waterFade = smoothstep(0.0, -0.16, elev);
            vec3 waterCol = uSkyZenith * 0.85;
            col = mix(uSkyHorizon * 0.65, waterCol, waterFade);
          }

          // Nuclear detonation sky response: blinding horizon scatter + thermal cloud under-lighting, then ash & darkness
          if (uNukeFlash > 0.001) {
            vec3 horizD = normalize(vec3(d.x, 0.0, d.z) + vec3(1e-5));
            vec3 horizN = normalize(vec3(uNukeDir.x, 0.0, uNukeDir.z) + vec3(1e-5));
            float dirAlign = max(dot(horizD, horizN), 0.0);
            float forwardScatter = pow(dirAlign, 2.8) * smoothstep(-0.12, 0.42, elev) * (1.0 - smoothstep(0.32, 0.95, elev));
            float skyBounce = (0.35 + 0.65 * pow(dirAlign, 1.2)) * smoothstep(-0.15, 0.65, elev);
            vec3 flashTint = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.96, 0.88), clamp(uNukeFlash * 0.65, 0.0, 1.0));
            col += flashTint * (skyBounce * 0.85 + forwardScatter * 2.4) * uNukeFlash;
          }

          if (uNukeAshDarkness > 0.001) {
            vec3 ashSky = vec3(0.055, 0.044, 0.036);
            col = mix(col, ashSky, clamp(uNukeAshDarkness * 0.92, 0.0, 0.96));
          }

          col *= max(1.0 - uNukeBlackout, 0.0);

          gl_FragColor = vec4(col * uSkyDarkness, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);
  }

  applyConfig(config) {
    this.config = config;
    const w = config?.world ?? {},
      br = config?.scenarios?.bridge ?? {};
    this.skyUniforms.uFogBankBrightness.value =
      br.fogBankBrightness ?? w.fogBankBrightness ?? 1.15;
    this.skyUniforms.uSkyDarkness.value = w.skyDarkness ?? 1;
  }
  update(playerPos, envState, time, nukeState = null) {
    const nFlash = nukeState?.flashIntensity ?? 0;
    const nAsh = nukeState?.ashDarkness ?? 0;
    const nBlackout = nukeState?.blackout ?? 0;
    this.skyUniforms.uTime.value = time;
    this.skyUniforms.uPlayerPos.value.copy(playerPos);
    this.skyUniforms.uSkyZenith.value.copy(envState.skyZenith);
    this.skyUniforms.uSkyMid.value.copy(envState.skyMid);
    this.skyUniforms.uSkyHorizon.value.copy(envState.skyHorizon);
    this.skyUniforms.uMistColor.value.copy(envState.mistColor);
    this.skyUniforms.uCloudCover.value = envState.cloudCover;
    this.skyUniforms.uDaylightFactor.value = envState.daylightFactor;
    this.skyUniforms.uNightFactor.value = envState.nightFactor;
    this.skyUniforms.uBridgeWeight.value = envState.bridgeWeight;
    this.skyUniforms.uOrangeCloudIntensity.value =
      envState.orangeCloudIntensity;
    this.skyUniforms.uPinkCloudIntensity.value =
      envState.pinkCloudIntensity ?? 0.0;
    this.skyUniforms.uMistyGlowIntensity.value =
      envState.mistyGlowIntensity ?? 0.0;
    this.skyUniforms.uSkyStreaks.value = envState.skyStreaks ?? 0.0;
    this.skyUniforms.uNukeFlash.value = nFlash;
    if (nukeState?.groundZero) {
      this.skyUniforms.uNukeDir.value
        .copy(nukeState.groundZero)
        .sub(playerPos)
        .normalize();
    }
    this.skyUniforms.uNukeAshDarkness.value = nAsh;
    this.skyUniforms.uNukeBlackout.value = nBlackout;

    this.skyDome.position.copy(playerPos);
  }
  dispose() {
    this.scene.remove(this.skyDome);
    this.skyDome.geometry.dispose();
    this.skyDome.material.dispose();
  }
}
