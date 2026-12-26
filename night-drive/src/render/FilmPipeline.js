import * as THREE from 'three';
import { hexToRgb01 } from '../config/ConfigSchema.js';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export class FilmPipeline {
  constructor(renderer, width, height, config) {
    this.renderer = renderer;
    this.width = width;
    this.height = height;
    this.config = config;

    this.orthoScene = new THREE.Scene();
    this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMesh = new THREE.Mesh(this.quadGeo, null);
    this.quadMesh.frustumCulled = false;
    this.orthoScene.add(this.quadMesh);

    const makeRT = (w, h) =>
      new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      });

    this.rtWorld = makeRT(width, height);
    this.rtWorldSoftA = makeRT(Math.floor(width / 2), Math.floor(height / 2));
    this.rtWorldSoftB = makeRT(Math.floor(width / 2), Math.floor(height / 2));

    this.rtCockpit = makeRT(width, height);
    this.rtCockpitBlurA = makeRT(Math.floor(width / 2), Math.floor(height / 2));
    this.rtCockpitBlurB = makeRT(Math.floor(width / 2), Math.floor(height / 2));

    this.rtComposite = makeRT(width, height);
    this.rtBloomMips = [
      { a: makeRT(Math.floor(width / 2), Math.floor(height / 2)), b: makeRT(Math.floor(width / 2), Math.floor(height / 2)) },
      { a: makeRT(Math.floor(width / 4), Math.floor(height / 4)), b: makeRT(Math.floor(width / 4), Math.floor(height / 4)) },
      { a: makeRT(Math.floor(width / 8), Math.floor(height / 8)), b: makeRT(Math.floor(width / 8), Math.floor(height / 8)) },
      { a: makeRT(Math.floor(width / 16), Math.floor(height / 16)), b: makeRT(Math.floor(width / 16), Math.floor(height / 16)) },
    ];

    this._initMaterials();
    this.applyConfig(config);
  }

  _initMaterials() {
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(tDiffuse, vUv);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) },
        uDirection: { value: new THREE.Vector2(1, 0) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uTexelSize;
        uniform vec2 uDirection;
        varying vec2 vUv;

        void main() {
          vec2 step = uTexelSize * uDirection;
          vec4 c = texture2D(tDiffuse, vUv) * 0.19648255;
          c += texture2D(tDiffuse, vUv + step * 1.41176) * 0.29690696;
          c += texture2D(tDiffuse, vUv - step * 1.41176) * 0.29690696;
          c += texture2D(tDiffuse, vUv + step * 3.29412) * 0.09447039;
          c += texture2D(tDiffuse, vUv - step * 3.29412) * 0.09447039;
          c += texture2D(tDiffuse, vUv + step * 5.17647) * 0.01038136;
          c += texture2D(tDiffuse, vUv - step * 5.17647) * 0.01038136;
          gl_FragColor = c;
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tWorldSharp: { value: null },
        tWorldSoft: { value: null },
        tCockpitBlur: { value: null },
        uWorldSoftness: { value: 0.72 },
        uWindshieldRain: { value: 0.0 },
        uCockpitOpacity: { value: 1.0 },
        uTime: { value: 0.0 },
        uAspect: { value: 1.0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tWorldSharp;
        uniform sampler2D tWorldSoft;
        uniform sampler2D tCockpitBlur;
        uniform float uWorldSoftness;
        uniform float uWindshieldRain;
        uniform float uCockpitOpacity;
        uniform float uTime;
        uniform float uAspect;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        // Procedural windshield raindrops & sliding streaks
        vec3 rainLayer(vec2 uv, float scale, float speed) {
          vec2 st = uv * vec2(scale * uAspect, scale);
          float colId = floor(st.x);
          float h = hash21(vec2(colId, scale));
          float t = uTime * speed + h * 12.0;
          st.y += t * 0.55;

          vec2 cell = floor(st);
          vec2 f = fract(st) - 0.5;
          float n = hash21(cell);

          // Main falling bead inside cell
          float xJitter = (n - 0.5) * 0.55;
          float yShift = sin(t * 1.4 + n * 6.28) * 0.25;
          vec2 dPos = f - vec2(xJitter, yShift);
          dPos.y *= 0.85;
          float r = length(dPos);
          float drop = smoothstep(0.24, 0.07, r) * step(0.45, n);

          // Micro static condensation beads
          vec2 microF = fract(uv * vec2(scale * 2.2 * uAspect, scale * 2.2)) - 0.5;
          float microN = hash21(floor(uv * vec2(scale * 2.2 * uAspect, scale * 2.2)));
          float microDrop = smoothstep(0.18, 0.04, length(microF)) * step(0.62, microN) * 0.45;

          vec2 offset = dPos * drop * 0.14 + microF * microDrop * 0.06;
          float wetnessBlur = clamp(drop * 0.6 + microDrop * 0.35, 0.0, 1.0);
          return vec3(offset, wetnessBlur);
        }

        void main() {
          vec2 worldUv = vUv;
          float dropBlur = 0.0;

          if (uWindshieldRain > 0.01) {
            vec3 r1 = rainLayer(vUv, 14.0, 0.42);
            vec3 r2 = rainLayer(vUv + vec2(0.37, 0.19), 22.0, 0.58);
            vec2 refractOff = (r1.xy + r2.xy * 0.65) * clamp(uWindshieldRain, 0.0, 1.5);
            worldUv = clamp(vUv + refractOff, 0.0, 1.0);
            dropBlur = clamp((r1.z + r2.z * 0.7) * uWindshieldRain, 0.0, 0.85);
          }

          vec4 wSharp = texture2D(tWorldSharp, worldUv);
          vec4 wSoft = texture2D(tWorldSoft, worldUv);
          float softMix = clamp(0.16 * uWorldSoftness + dropBlur * 0.32, 0.0, 0.85);
          vec4 worldCol = mix(wSharp, wSoft, softMix);

          // Cockpit blurred interior renders on top (unaffected by exterior glass drops)
          if (uCockpitOpacity > 0.002) {
            vec4 cab = texture2D(tCockpitBlur, vUv);
            float alpha = clamp(cab.a * 1.15, 0.0, 1.0) * clamp(uCockpitOpacity, 0.0, 1.0);
            vec3 cabRGB = cab.rgb / max(cab.a, 0.001);
            gl_FragColor = vec4(mix(worldCol.rgb, cabRGB, alpha), 1.0);
          } else {
            gl_FragColor = vec4(worldCol.rgb, 1.0);
          }
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.brightPassMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.36 },
        uHalationWarmth: { value: 1.0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uThreshold;
        uniform float uHalationWarmth;
        varying vec2 vUv;

        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          float lum = max(col.r, max(col.g, col.b));
          float soft = smoothstep(uThreshold * 0.55, uThreshold + 0.45, lum);
          vec3 halo = col * soft;
          vec3 warmTint = mix(vec3(1.0), vec3(1.12, 1.04, 0.90), clamp(uHalationWarmth, 0.0, 2.0) * 0.5);
          halo *= warmTint;
          gl_FragColor = vec4(halo, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.finalMat = new THREE.ShaderMaterial({
      uniforms: {
        tBase: { value: null },
        tBloom0: { value: null },
        tBloom1: { value: null },
        tBloom2: { value: null },
        tBloom3: { value: null },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uBloomIntensity: { value: 0.62 },
        uBarrelDistortion: { value: 0.022 },
        uChromaticAberration: { value: 0.0028 },
        uVignetteStrength: { value: 0.18 },
        uExposure: { value: 1.18 },
        uShadowLiftColor: { value: new THREE.Vector3(39 / 255, 26 / 255, 13 / 255) },
        uMidtoneTintColor: { value: new THREE.Vector3(0.835, 1.06, 0.865) },
        uMidtoneSageStrength: { value: 0.76 },
        uHighlightWarmth: { value: 0.5 },
        uGrainShadow: { value: 0.095 },
        uGrainHighlight: { value: 0.032 },
        uGrainFps: { value: 24.0 },
        uBridgeSageWeight: { value: 1.0 },
        uMonochromeWeight: { value: 0.0 },
        uOliveTintWeight: { value: 0.0 },
        uStreakGrain: { value: 0.0 },
        uExtraGrainBoost: { value: 0.0 },
        uExtraVignette: { value: 0.0 },
        uNukeExposureBoost: { value: 0.0 },
        uNukeOverexpose: { value: 0.0 },
        uNukeGateJitter: { value: new THREE.Vector2(0, 0) },
        uNukeBlackout: { value: 0.0 },
        uNukeAshTint: { value: 0.0 },
        uNukeGrainBoost: { value: 0.0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tBase;
        uniform sampler2D tBloom0;
        uniform sampler2D tBloom1;
        uniform sampler2D tBloom2;
        uniform sampler2D tBloom3;
        uniform float uTime;
        uniform vec2 uResolution;

        uniform float uBloomIntensity;
        uniform float uBarrelDistortion;
        uniform float uChromaticAberration;
        uniform float uVignetteStrength;
        uniform float uExposure;
        uniform vec3 uShadowLiftColor;
        uniform vec3 uMidtoneTintColor;
        uniform float uMidtoneSageStrength;
        uniform float uHighlightWarmth;
        uniform float uGrainShadow;
        uniform float uGrainHighlight;
        uniform float uGrainFps;
        uniform float uBridgeSageWeight;
        uniform float uMonochromeWeight;
        uniform float uOliveTintWeight;
        uniform float uStreakGrain;
        uniform float uExtraGrainBoost;
        uniform float uExtraVignette;
        uniform float uNukeExposureBoost;
        uniform float uNukeOverexpose;
        uniform vec2 uNukeGateJitter;
        uniform float uNukeBlackout;
        uniform float uNukeAshTint;
        uniform float uNukeGrainBoost;

        varying vec2 vUv;

        vec2 barrelDistort(vec2 uv, float k) {
          vec2 c = uv - 0.5;
          float r2 = dot(c, c);
          return 0.5 + c * (1.0 + k * r2);
        }

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        vec3 sampleSceneWithCA(vec2 uv, float r2) {
          vec2 dir = uv - 0.5;
          float caAmount = (uChromaticAberration + uNukeGrainBoost * 0.04) * (0.4 + 1.8 * r2);
          float r = texture2D(tBase, clamp(uv + dir * caAmount, 0.0, 1.0)).r;
          float g = texture2D(tBase, clamp(uv, 0.0, 1.0)).g;
          float b = texture2D(tBase, clamp(uv - dir * caAmount, 0.0, 1.0)).b;
          return vec3(r, g, b);
        }

        vec3 toneMapACES(vec3 x) {
          float a = 2.51;
          float b = 0.03;
          float c = 2.43;
          float d = 0.59;
          float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        void main() {
          vec2 dUv = barrelDistort(vUv, uBarrelDistortion) + uNukeGateJitter;
          vec2 centered = dUv - 0.5;
          float r2 = dot(centered, centered);

          vec3 col = sampleSceneWithCA(dUv, r2);

          vec3 bloom =
            texture2D(tBloom0, dUv).rgb * 0.34 +
            texture2D(tBloom1, dUv).rgb * 0.30 +
            texture2D(tBloom2, dUv).rgb * 0.22 +
            texture2D(tBloom3, dUv).rgb * 0.14;
          col += bloom * (uBloomIntensity + uNukeOverexpose * 0.65);

          col *= uExposure * (1.0 + uNukeExposureBoost);
          col = toneMapACES(col);
          col = pow(col, vec3(1.0 / 2.2));
          col = mix(col, vec3(1.0, 0.96, 0.90), clamp(uNukeOverexpose, 0.0, 0.96));

          float lum = dot(col, vec3(0.299, 0.587, 0.114));

          vec3 midTinted = col * uMidtoneTintColor;
          float midMask = smoothstep(0.06, 0.24, lum) * (1.0 - smoothstep(0.55, 0.90, lum));
          float sageWeight = uMidtoneSageStrength * (0.42 + 0.58 * uBridgeSageWeight) * (1.0 - uMonochromeWeight * 0.92);
          col = mix(col, midTinted, clamp(midMask * sageWeight, 0.0, 1.0));

          float hiMask = smoothstep(0.62, 0.98, lum);
          col = mix(col, col * vec3(1.03, 1.00, 0.93), clamp(hiMask * uHighlightWarmth * (1.0 - uMonochromeWeight * 0.85), 0.0, 1.0));

          vec3 effectiveShadow = mix(uShadowLiftColor, vec3(0.032, 0.034, 0.032), clamp(uMonochromeWeight, 0.0, 1.0));
          col = max(col, effectiveShadow);
          float lowLift = 1.0 - smoothstep(0.0, 0.26, lum);
          col = mix(col, max(col, effectiveShadow * 1.15), lowLift * 0.45);

          // Near-monochrome silver / olive-sepia 35mm darkroom pass for rural mist & pylon steppe
          if (uMonochromeWeight > 0.005) {
            float mLum = dot(col, vec3(0.28, 0.60, 0.12));
            // Subtle silver-halide contrast curve
            float contrastLum = clamp((mLum - 0.5) * 1.12 + 0.5, 0.0, 1.0);
            vec3 oliveCast = mix(vec3(0.99, 0.995, 0.985), vec3(0.97, 1.01, 0.85), clamp(uOliveTintWeight, 0.0, 1.0));
            vec3 monoCol = vec3(contrastLum) * oliveCast;
            col = mix(col, monoCol, clamp(uMonochromeWeight, 0.0, 0.95));
          }

          float totalVig = uVignetteStrength + uExtraVignette;
          float vig = 1.0 - r2 * totalVig;
          col *= clamp(vig, 0.34, 1.0);

          float frameTick = floor(uTime * max(1.0, uGrainFps));
          vec2 grainCoord = floor(gl_FragCoord.xy * 0.65);
          float g1 = hash12(grainCoord + vec2(frameTick * 17.3, frameTick * 31.7));
          float g2 = hash12(grainCoord * 1.37 - vec2(frameTick * 11.1, frameTick * 7.9));
          float grain = (g1 + g2 - 1.0);
          float grainAmp = mix(uGrainShadow, uGrainHighlight, smoothstep(0.05, 0.85, lum)) + uExtraGrainBoost + uNukeGrainBoost;

          // Subtle horizontal film-streak grain in upper frame for aged B&W steppe film look
          float hStreak = (hash12(vec2(floor(gl_FragCoord.y * 0.7), floor(gl_FragCoord.x * 0.08) + frameTick * 0.5)) - 0.5) * 0.08 * uStreakGrain;

          vec3 chromaGrain = mix(
            vec3(grain, grain * 0.92 + (g2 - 0.5) * 0.25, grain * 0.85 + (g1 - 0.5) * 0.25),
            vec3(grain),
            clamp(uMonochromeWeight, 0.0, 1.0)
          );
          col = clamp(col + chromaGrain * grainAmp + vec3(hStreak), 0.0, 1.0);

          if (uNukeAshTint > 0.001) {
            col = mix(col, vec3(0.085, 0.068, 0.052), clamp(uNukeAshTint * 0.85, 0.0, 0.9));
          }
          col *= max(1.0 - uNukeBlackout, 0.0);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
  }

  applyConfig(config) {
    this.config = config;
    const o = config?.optics ?? {};
    const f = config?.filmGrade ?? {};

    this.compositeMat.uniforms.uWorldSoftness.value = o.worldSoftness ?? 0.72;
    this.compositeMat.uniforms.uAspect.value = this.width / Math.max(1, this.height);
    this.brightPassMat.uniforms.uThreshold.value = o.bloomThreshold ?? 0.36;
    this.brightPassMat.uniforms.uHalationWarmth.value = o.halationWarmth ?? 1.0;

    const u = this.finalMat.uniforms;
    u.uBloomIntensity.value = o.bloomIntensity ?? 0.62;
    u.uBarrelDistortion.value = o.barrelDistortion ?? 0.022;
    u.uChromaticAberration.value = o.chromaticAberration ?? 0.0028;
    u.uVignetteStrength.value = o.vignetteStrength ?? 0.18;

    u.uExposure.value = f.exposure ?? 1.18;
    const [sr, sg, sb] = hexToRgb01(f.shadowLiftColor ?? '#271a0d');
    u.uShadowLiftColor.value.set(sr, sg, sb);
    const [mr, mg, mb] = hexToRgb01(f.midtoneTintColor ?? '#c9ffd0');
    u.uMidtoneTintColor.value.set(mr * 1.06, mg * 1.06, mb * 1.06);
    u.uMidtoneSageStrength.value = f.midtoneSageStrength ?? 0.76;
    u.uHighlightWarmth.value = f.highlightWarmth ?? 0.5;
    u.uGrainShadow.value = f.grainShadowIntensity ?? 0.095;
    u.uGrainHighlight.value = f.grainHighlightIntensity ?? 0.032;
    u.uGrainFps.value = f.grainFps ?? 24.0;
  }

  resize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.rtWorld.setSize(this.width, this.height);
    this.rtWorldSoftA.setSize(Math.max(1, Math.floor(this.width / 2)), Math.max(1, Math.floor(this.height / 2)));
    this.rtWorldSoftB.setSize(Math.max(1, Math.floor(this.width / 2)), Math.max(1, Math.floor(this.height / 2)));
    this.rtCockpit.setSize(this.width, this.height);
    this.rtCockpitBlurA.setSize(Math.max(1, Math.floor(this.width / 2)), Math.max(1, Math.floor(this.height / 2)));
    this.rtCockpitBlurB.setSize(Math.max(1, Math.floor(this.width / 2)), Math.max(1, Math.floor(this.height / 2)));
    this.rtComposite.setSize(this.width, this.height);

    const divs = [2, 4, 8, 16];
    for (let i = 0; i < 4; i++) {
      const mw = Math.max(1, Math.floor(this.width / divs[i]));
      const mh = Math.max(1, Math.floor(this.height / divs[i]));
      this.rtBloomMips[i].a.setSize(mw, mh);
      this.rtBloomMips[i].b.setSize(mw, mh);
    }
    this.finalMat.uniforms.uResolution.value.set(this.width, this.height);
    this.compositeMat.uniforms.uAspect.value = this.width / Math.max(1, this.height);
  }

  _runPass(mat, target) {
    this.quadMesh.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.orthoScene, this.orthoCamera);
  }

  _blurRT(srcRT, scratchA, scratchB, passes = 1, spread = 1.0) {
    if (passes <= 0 || spread <= 0.001) {
      if (srcRT !== scratchB) {
        this.copyMat.uniforms.tDiffuse.value = srcRT.texture;
        this._runPass(this.copyMat, scratchB);
      }
      return;
    }

    if (srcRT !== scratchB) {
      this.copyMat.uniforms.tDiffuse.value = srcRT.texture;
      this._runPass(this.copyMat, scratchB);
    }

    const tx = 1.0 / scratchB.width;
    const ty = 1.0 / scratchB.height;
    for (let i = 0; i < passes; i++) {
      const mult = spread * (1.0 + i * 0.45);
      this.blurMat.uniforms.tDiffuse.value = scratchB.texture;
      this.blurMat.uniforms.uTexelSize.value.set(tx * mult, ty * mult);
      this.blurMat.uniforms.uDirection.value.set(1, 0);
      this._runPass(this.blurMat, scratchA);

      this.blurMat.uniforms.tDiffuse.value = scratchA.texture;
      this.blurMat.uniforms.uDirection.value.set(0, 1);
      this._runPass(this.blurMat, scratchB);
    }
  }

  render(
    worldScene,
    worldCamera,
    cockpitScene,
    cockpitCamera,
    envState,
    time,
    cockpitOpacity = 1.0,
    windshieldRainFactor = 1.0,
    nukeState = null
  ) {
    const r = this.renderer;
    const o = this.config?.optics ?? {};
    const blurPasses = Math.max(0, Math.min(6, Math.round(o.cockpitBlurPasses ?? 4)));
    const blurSpread = o.cockpitBlurSpread ?? 1.52;
    const worldSoft = o.worldSoftness ?? 0.72;

    r.setRenderTarget(this.rtWorld);
    r.setClearColor(0x040705, 1.0);
    r.clear(true, true, false);
    r.render(worldScene, worldCamera);

    this._blurRT(this.rtWorld, this.rtWorldSoftA, this.rtWorldSoftB, 1, Math.max(0.05, worldSoft));

    if (cockpitOpacity > 0.002) {
      r.setRenderTarget(this.rtCockpit);
      r.setClearColor(0x000000, 0.0);
      r.clear(true, true, false);
      r.render(cockpitScene, cockpitCamera);

      this._blurRT(this.rtCockpit, this.rtCockpitBlurA, this.rtCockpitBlurB, blurPasses, blurSpread);
    }

    this.compositeMat.uniforms.tWorldSharp.value = this.rtWorld.texture;
    this.compositeMat.uniforms.tWorldSoft.value = this.rtWorldSoftB.texture;
    this.compositeMat.uniforms.tCockpitBlur.value = this.rtCockpitBlurB.texture;
    this.compositeMat.uniforms.uCockpitOpacity.value = cockpitOpacity;
    this.compositeMat.uniforms.uWindshieldRain.value = (envState?.windshieldRain ?? 0.0) * windshieldRainFactor;
    this.compositeMat.uniforms.uTime.value = time;
    this._runPass(this.compositeMat, this.rtComposite);

    this.brightPassMat.uniforms.tDiffuse.value = this.rtComposite.texture;
    this._runPass(this.brightPassMat, this.rtBloomMips[0].b);

    this._blurRT(this.rtBloomMips[0].b, this.rtBloomMips[0].a, this.rtBloomMips[0].b, 1, 1.2);
    for (let i = 1; i < 4; i++) {
      this._blurRT(this.rtBloomMips[i - 1].b, this.rtBloomMips[i].a, this.rtBloomMips[i].b, 1, 1.35);
    }

    this.finalMat.uniforms.tBase.value = this.rtComposite.texture;
    this.finalMat.uniforms.tBloom0.value = this.rtBloomMips[0].b.texture;
    this.finalMat.uniforms.tBloom1.value = this.rtBloomMips[1].b.texture;
    this.finalMat.uniforms.tBloom2.value = this.rtBloomMips[2].b.texture;
    this.finalMat.uniforms.tBloom3.value = this.rtBloomMips[3].b.texture;
    this.finalMat.uniforms.uTime.value = time;
    // Allow photo-accurate sage cast in bridge + natural dusk/overcast tones in other scenarios
    // and near-B&W film darkroom grading in mistyCountryRoad / pylonSteppe
    this.finalMat.uniforms.uBridgeSageWeight.value =
      0.25 + 0.75 * (envState?.bridgeWeight ?? 1.0);
    this.finalMat.uniforms.uMonochromeWeight.value = envState?.monochromeWeight ?? 0.0;
    this.finalMat.uniforms.uOliveTintWeight.value = envState?.oliveTintWeight ?? 0.0;
    this.finalMat.uniforms.uStreakGrain.value = envState?.skyStreaks ?? 0.0;
    this.finalMat.uniforms.uExtraGrainBoost.value = envState?.extraGrainBoost ?? 0.0;
    this.finalMat.uniforms.uExtraVignette.value = envState?.extraVignette ?? 0.0;

    const nFlash = nukeState?.flashIntensity ?? 0.0;
    const nExp = nukeState?.exposureBoost ?? nFlash * 1.45;
    const nOver = nukeState?.overexpose ?? 0.0;
    const nShake = nukeState?.cameraShake ?? 0.0;
    const nAsh = nukeState?.ashDarkness ?? 0.0;
    const nBlack = nukeState?.blackout ?? 0.0;
    this.finalMat.uniforms.uNukeExposureBoost.value = nExp;
    this.finalMat.uniforms.uNukeOverexpose.value = nOver;
    this.finalMat.uniforms.uNukeGateJitter.value.set(
      Math.sin(time * 93.0) * 0.008 * nShake,
      Math.cos(time * 71.0) * 0.011 * nShake
    );
    this.finalMat.uniforms.uNukeAshTint.value = nAsh;
    this.finalMat.uniforms.uNukeBlackout.value = nBlack;
    this.finalMat.uniforms.uNukeGrainBoost.value = nShake * 0.14 + nAsh * 0.05;

    this._runPass(this.finalMat, null);
  }
}
