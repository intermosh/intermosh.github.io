import * as THREE from 'three';

/**
 * Historical nuclear test footage sequence (Trinity / Buster-Jangle / Ivy / Teapot 16mm/35mm aesthetic):
 * - Countdown (default 60s when nukeMode is enabled)
 * - Ballistic missile atmospheric descent onto the forward horizon
 * - Authentic physical double-flash (brief ionizing pulse -> thermal dip -> blinding broad peak)
 * - Turbulent glowing 3D fireball, Wilson condensation dome, Mach stem dust skirt, rising torus mushroom cloud
 * - Delayed ground-sweeping dust shockwave wall reaching the camera with gate rattle, wind blast, ash darkness & game end
 */
export class NukeSequence {
  constructor(worldScene, config) {
    this.scene = worldScene;
    this.config = config;

    this.enabled = false;
    this.elapsed = 0;
    this.active = false;
    this.ended = false;
    this.phase = 'idle'; // 'idle' | 'countdown' | 'reentry' | 'flash' | 'mushroom' | 'shockwave' | 'blackout' | 'ended'

    this.groundZero = new THREE.Vector3();
    this.detonated = false;
    this.shockwaveImpactTime = 0;
    this.shockwaveHit = false;
    this.lastDetonationClock = -1;

    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this._initMeshes();
    this.applyConfig(config);
  }

  _initMeshes() {
    // 1. Descending missile warhead & glowing atmospheric reentry trail
    this.missileGroup = new THREE.Group();
    this.missileGroup.visible = false;
    this.root.add(this.missileGroup);

    const trailGeo = new THREE.CylinderGeometry(11.5, 1.8, 360, 14, 1, true);
    trailGeo.translate(0, 180, 0);
    this.trailMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uFade: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uFade;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float y = vUv.y; // 0 = hot warhead tip, 1 = upper fading wake
          float core = exp(-y * 6.5);
          float wake = (1.0 - smoothstep(0.02, 0.98, y)) * (0.58 + 0.42 * noise(vec2(vUv.x * 10.0, y * 18.0 - uTime * 22.0)));
          float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
          edge = smoothstep(0.0, 0.65, edge);
          vec3 col = mix(vec3(1.0, 0.46, 0.14), vec3(1.0, 0.98, 0.90), core);
          float alpha = clamp((core * 1.8 + wake * 0.78) * edge * uFade, 0.0, 1.0);
          gl_FragColor = vec4(col * alpha * 3.4, alpha);
        }
      `,
    });
    this.missileTrail = new THREE.Mesh(trailGeo, this.trailMat);
    this.missileGroup.add(this.missileTrail);

    this.warheadMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false });
    this.warheadMesh = new THREE.Mesh(new THREE.SphereGeometry(7.2, 14, 12), this.warheadMat);
    this.missileGroup.add(this.warheadMesh);

    this.warheadHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff9b44,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.warheadHalo = new THREE.Mesh(new THREE.SphereGeometry(20.0, 14, 12), this.warheadHaloMat);
    this.missileGroup.add(this.warheadHalo);

    // 2. Boiling volumetric Fireball Sphere (Shader FBM plasma -> cooling soot crust)
    this.fireballMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAge: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalL;
        varying vec3 vPosL;
        uniform float uTime;
        uniform float uAge;
        float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float noise3(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }
        void main() {
          vNormalL = normalize(normal);
          float turb = noise3(position * 2.2 + vec3(0.0, -uTime * 1.4, 0.0)) * 0.18
                     + noise3(position * 4.8 + vec3(uTime * 0.9, -uTime * 2.4, 0.0)) * 0.09;
          vec3 p = position * (1.0 + turb * smoothstep(0.0, 2.5, uAge));
          vPosL = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormalL;
        varying vec3 vPosL;
        uniform float uTime;
        uniform float uAge;
        uniform float uOpacity;

        float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float vnoise(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }
        float fbm(vec3 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.05 + vec3(1.3, -1.7, 0.9); a *= 0.5; }
          return v;
        }
        void main() {
          vec3 q = vPosL * 2.6 + vec3(0.0, -uAge * 0.95, uTime * 0.25);
          float n = fbm(q);
          float cool = clamp(uAge * 0.13, 0.0, 1.0);
          float heat = clamp(n * 1.35 - cool * 0.72 + (1.0 - abs(vNormalL.y)) * 0.14, 0.0, 1.0);

          vec3 whiteHot = vec3(2.8, 2.45, 1.9);
          vec3 yellowPlasma = vec3(2.1, 1.15, 0.28);
          vec3 magmaOrange = vec3(1.35, 0.30, 0.04);
          vec3 sootCrust = vec3(0.06, 0.045, 0.04);

          vec3 col = mix(sootCrust, magmaOrange, smoothstep(0.18, 0.44, heat));
          col = mix(col, yellowPlasma, smoothstep(0.42, 0.72, heat));
          col = mix(col, whiteHot, smoothstep(0.70, 0.96, heat));

          // Soft volumetric edge fade at high age as fireball turns into mushroom cap smoke
          float rim = pow(clamp(abs(vNormalL.z) + 0.35, 0.0, 1.0), 0.75);
          float alpha = clamp(uOpacity * (0.85 + 0.15 * rim), 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.fireballMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 28), this.fireballMat);
    this.fireballMesh.visible = false;
    this.root.add(this.fireballMesh);

    // 3. Wilson Condensation Dome (ephemeral white-silver pressure cloud appearing briefly after flash)
    this.wilsonMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalL;
        varying vec2 vUv;
        void main() {
          vNormalL = normalize(normal);
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormalL;
        varying vec2 vUv;
        uniform float uOpacity;
        uniform float uTime;
        void main() {
          float band = smoothstep(0.08, 0.45, vUv.y) * (1.0 - smoothstep(0.68, 0.98, vUv.y));
          float fresnel = 1.0 - abs(vNormalL.z) * 0.4;
          float alpha = band * fresnel * uOpacity;
          vec3 col = vec3(0.95, 0.97, 0.99);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
        }
      `,
    });
    this.wilsonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.56),
      this.wilsonMat
    );
    this.wilsonMesh.visible = false;
    this.root.add(this.wilsonMesh);

    // 4. Toroidal Mushroom Cloud Cap & Rising Stem + Ground Dust Skirt + Collar Ring
    this.smokeShaderUniforms = {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uCoreGlow: { value: 1.0 },
      uOpacity: { value: 0.0 },
      uFlashTint: { value: new THREE.Color(1.0, 0.52, 0.16) },
    };

    const makeSmokeMat = ({ isStem = false, isSkirt = false }) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          ...this.smokeShaderUniforms,
          uIsStem: { value: isStem ? 1.0 : 0.0 },
          uIsSkirt: { value: isSkirt ? 1.0 : 0.0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalL;
          varying vec3 vPosL;
          varying vec2 vUv;
          uniform float uTime;
          uniform float uAge;
          uniform float uIsStem;
          uniform float uIsSkirt;

          float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float noise(vec3 p) {
            vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }

          void main() {
            vNormalL = normalize(normal);
            vUv = uv;
            float rise = uAge * (uIsStem > 0.5 ? 0.95 : 0.65);
            float billow = noise(position * 2.2 + vec3(0.0, -rise, uTime * 0.16)) * 0.36
                         + noise(position * 4.8 + vec3(uTime * 0.14, -rise * 1.7, 0.0)) * 0.19
                         + noise(position * 9.6 - vec3(0.0, rise * 2.2, uTime * 0.2)) * 0.08;
            vec3 p = position + normal * (billow - 0.18) * (uIsSkirt > 0.5 ? 0.42 : 0.38);
            if (uIsStem > 0.5) {
              // Classic flared stem narrowing toward waist and flaring at base/cap
              float yN = clamp(position.y + 0.5, 0.0, 1.0);
              float waist = 0.72 + 0.55 * pow(abs(yN - 0.52) * 2.0, 1.6);
              p.xz *= waist;
            }
            vPosL = p;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vNormalL;
          varying vec3 vPosL;
          varying vec2 vUv;
          uniform float uTime;
          uniform float uAge;
          uniform float uCoreGlow;
          uniform float uOpacity;
          uniform float uIsStem;
          uniform float uIsSkirt;
          uniform vec3 uFlashTint;

          float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float vnoise(vec3 p) {
            vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }
          float fbm(vec3 p) {
            float v = 0.0; float a = 0.5;
            for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.02 + vec3(0.7, -1.4, 1.1); a *= 0.5; }
            return v;
          }

          void main() {
            float n = fbm(vPosL * 2.8 + vec3(0.0, -uAge * 0.55, uTime * 0.08));
            float detail = fbm(vPosL * 6.4 - vec3(uTime * 0.14, uAge * 1.1, 0.0));

            // 16mm/35mm nuclear footage shading: charcoal smoke crests lit from underneath by inner nuclear embers
            vec3 darkAsh = vec3(0.08, 0.072, 0.068);
            vec3 warmDust = vec3(0.32, 0.27, 0.24);
            vec3 brightTop = vec3(0.68, 0.64, 0.60);

            float topLit = smoothstep(-0.3, 0.85, vNormalL.y);
            vec3 smokeCol = mix(darkAsh, mix(warmDust, brightTop, topLit), smoothstep(0.24, 0.78, n * 0.72 + detail * 0.36));

            // Internal magma under-glow inside mushroom cap & top of stem
            float underLit = smoothstep(0.4, -0.75, vNormalL.y) * smoothstep(0.35, 0.75, n);
            float stemCore = uIsStem > 0.5 ? smoothstep(0.15, 0.95, vPosL.y + 0.5) * 0.7 : 1.0;
            float skirtDim = uIsSkirt > 0.5 ? 0.35 : 1.0;
            vec3 innerEmber = uFlashTint * (0.9 + 0.8 * detail) * underLit * uCoreGlow * stemCore * skirtDim;

            vec3 col = smokeCol + innerEmber;
            float softEdge = smoothstep(0.02, 0.72, abs(vNormalL.z) + 0.22 * n);
            float alpha = clamp(uOpacity * softEdge * (0.55 + 0.52 * n), 0.0, 0.96);
            if (uIsSkirt > 0.5) {
              alpha *= smoothstep(0.0, 0.32, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
            }
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

    // Stem (rising vertical debris column)
    this.stemMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.82, 1.0, 24, 16, true),
      makeSmokeMat({ isStem: true })
    );
    this.stemMesh.visible = false;
    this.root.add(this.stemMesh);

    // Torus Mushroom Cap (boiling vortex ring + top dome)
    this.capTorusMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.74, 0.46, 22, 36),
      makeSmokeMat({})
    );
    this.capTorusMesh.rotation.x = Math.PI * 0.5;
    this.capTorusMesh.visible = false;
    this.root.add(this.capTorusMesh);

    this.capDomeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 28, 20),
      makeSmokeMat({})
    );
    this.capDomeMesh.visible = false;
    this.root.add(this.capDomeMesh);

    // Thin horizontal condensation collar around stem waist (classic Ivy/Teapot detail)
    this.collarMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.085, 12, 32),
      this.wilsonMat
    );
    this.collarMesh.rotation.x = Math.PI * 0.5;
    this.collarMesh.visible = false;
    this.root.add(this.collarMesh);

    // Ground Mach-stem dust skirt expanding along the horizon base
    this.skirtMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.45, 0.45, 28, 4, true),
      makeSmokeMat({ isSkirt: true })
    );
    this.skirtMesh.visible = false;
    this.root.add(this.skirtMesh);

    // 5. Approaching Ground-Sweeping Shockwave Dust Wall (advances from groundZero toward player!)
    this.shockWallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uHeatGlow: { value: 0.3 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalL;
        void main() {
          vUv = uv;
          vNormalL = normalize(normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalL;
        uniform float uTime;
        uniform float uOpacity;
        uniform float uHeatGlow;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float n = noise(vec2(vUv.x * 24.0, vUv.y * 8.0 - uTime * 2.2)) * 0.65
                  + noise(vec2(vUv.x * 52.0 + uTime * 0.6, vUv.y * 16.0)) * 0.35;
          float hFade = smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(0.42, 0.96, vUv.y + (n - 0.5) * 0.34));
          float ringLine = exp(-pow((vUv.y - 0.16) * 12.0, 2.0));
          vec3 dustCol = mix(vec3(0.18, 0.15, 0.13), vec3(0.58, 0.50, 0.42), n);
          dustCol += vec3(0.55, 0.28, 0.12) * ringLine * uHeatGlow;
          float alpha = hFade * (0.62 + 0.38 * n) * uOpacity;
          gl_FragColor = vec4(dustCol, clamp(alpha, 0.0, 0.96));
        }
      `,
    });
    // Wide cylindrical arc sweeping across ground toward camera
    this.shockWallMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 48, 4, true),
      this.shockWallMat
    );
    this.shockWallMesh.visible = false;
    this.root.add(this.shockWallMesh);
  }

  applyConfig(config) {
    this.config = config;
    const nk = config?.nuke ?? {};
    const nextEnabled = Boolean(nk.enabled);
    if (nextEnabled && !this.enabled) {
      this.reset();
      this.enabled = true;
      this.active = true;
      this.phase = 'countdown';
    } else if (!nextEnabled && this.enabled) {
      this.reset();
      this.enabled = false;
    }
  }

  reset() {
    const nk = this.config?.nuke ?? {};
    this.enabled = Boolean(nk.enabled);
    this.elapsed = 0;
    this.active = this.enabled;
    this.ended = false;
    this.detonated = false;
    this.shockwaveHit = false;
    this.shockwaveImpactTime = 0;
    this.lastDetonationClock = -1;
    this._hasTarget = false;
    this._anchoredHorizon = false;
    this.phase = this.enabled ? 'countdown' : 'idle';

    this.root.visible = false;
    this.missileGroup.visible = false;
    this.fireballMesh.visible = false;
    this.wilsonMesh.visible = false;
    this.stemMesh.visible = false;
    this.capTorusMesh.visible = false;
    this.capDomeMesh.visible = false;
    this.collarMesh.visible = false;
    this.skirtMesh.visible = false;
    this.shockWallMesh.visible = false;
  }

  update(dt, playerPos, camFwd, nowSec) {
    const nk = this.config?.nuke ?? {};
    const triggerSec = Math.max(5, Number(nk.triggerSeconds ?? 60));
    const horizonDist = Math.max(600, Math.min(2000, Number(nk.horizonDistanceMeters ?? 1400)));
    const flashGain = Math.max(0, Number(nk.flashIntensity ?? 1.0));
    const mScale = Math.max(0.4, Number(nk.mushroomScale ?? 1.0));
    const swSpeed = Math.max(0.4, Number(nk.shockwaveSpeed ?? 1.0));

    if (!this.enabled) {
      return this._idleState(triggerSec);
    }

    if (!this.ended) {
      this.elapsed += dt;
    }

    const t = this.elapsed;

    // Countdown before missile reentry
    if (t < triggerSec) {
      this.phase = 'countdown';
      return {
        ...this._idleState(triggerSec),
        enabled: true,
        phase: 'countdown',
        remainingSec: Math.max(0, triggerSec - t),
        elapsedSec: t,
      };
    }

    // Timeline relative to triggerSec (default 60s):
    // 0.0s .. 2.8s : missile reentry falling on the horizon
    // 2.8s         : detonation!
    const fallDur = 3.2;
    const tSinceTrigger = t - triggerSec;

    // Anchor Ground Zero cleanly on the forward horizon right as the missile begins descent
    if (!this.active || !this._anchoredHorizon) {
      this._anchoredHorizon = true;
    }
    if (tSinceTrigger >= 0 && tSinceTrigger - dt < 0.05 && !this.detonated && !this._hasTarget) {
      this._anchorGroundZero(playerPos, camFwd, horizonDist);
    }
    if (!this._hasTarget) {
      this._anchorGroundZero(playerPos, camFwd, horizonDist);
    }

    this.root.visible = true;
    const gz = this.groundZero;

    // Default outputs
    let flashIntensity = 0;
    let exposureBoost = 0;
    let overexposeWhite = 0;
    let cameraShake = 0;
    let blastWind = 0;
    let ashDarkness = 0;
    let blackout = 0;
    let audioCue = 'none';
    let shockwaveDistToPlayer = 9999;

    // Phase A: Missile Descent onto Horizon (0 .. 3.0s)
    if (tSinceTrigger < fallDur) {
      this.phase = 'reentry';
      const u = THREE.MathUtils.clamp(tSinceTrigger / fallDur, 0, 1);
      // Visible diagonal ballistic reentry trajectory descending inside upper windshield toward horizon groundZero
      const startAlt = horizonDist * 0.25 * mScale;
      const alt = (1.0 - Math.pow(u, 1.28)) * startAlt;
      const startLat = horizonDist * 0.17;
      const latDrift = (1.0 - u) * startLat;

      const rightHoriz = new THREE.Vector3(-this._gzDir.z, 0, this._gzDir.x).normalize();
      const curPos = gz
        .clone()
        .addScaledVector(rightHoriz, -latDrift)
        .add(new THREE.Vector3(0, alt, 0));

      this.missileGroup.visible = true;
      this.missileGroup.position.copy(curPos);

      // Orient trail backward up along trajectory
      const velDir = new THREE.Vector3(
        rightHoriz.x * startLat,
        -startAlt * 1.28 * Math.pow(Math.max(u, 0.08), 0.28),
        rightHoriz.z * startLat
      ).normalize();
      const backDir = velDir.clone().negate();
      this.missileGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), backDir);

      this.trailMat.uniforms.uTime.value = nowSec;
      this.trailMat.uniforms.uFade.value = 0.85 + 0.15 * Math.sin(nowSec * 36.0);
      this.warheadHaloMat.opacity = 0.55 + 0.30 * Math.sin(nowSec * 28.0);

      // Pre-detonation micro-glint
      const preGlow = THREE.MathUtils.smoothstep(u, 0.88, 1.0) * 0.35;

      return {
        enabled: true,
        phase: 'reentry',
        remainingSec: 0,
        elapsedSec: t,
        groundZero: gz,
        groundZeroDir: this._gzDir,
        flashIntensity: preGlow * flashGain,
        exposureBoost: preGlow * 0.4,
        overexpose: 0,
        cameraShake: 0,
        blastWind: 0,
        ashDarkness: 0,
        blackout: 0,
        shockwaveRadius: 0,
        shockwaveDistToPlayer: horizonDist,
        audioCue: 'reentry',
        ended: false,
      };
    }

    // Detonation starts at tDet >= 0
    const tDet = tSinceTrigger - fallDur;
    this.detonated = true;
    this.missileGroup.visible = false;

    // 1. Authentic Double-Flash curve (16mm/35mm nuclear camera signature)
    // Pulse 1 (0..0.14s): razor-sharp ionizing flash -> Dip (0.14..0.34s) -> Broad Thermal Peak (0.34..1.45s) -> Glow decay
    const pulse1 = Math.exp(-Math.pow((tDet - 0.05) / 0.06, 2.0)) * 1.15;
    const pulse2 = Math.exp(-Math.pow((tDet - 0.56) / 0.36, 2.0)) * 1.45;
    const afterThermal = Math.exp(-Math.max(0, tDet - 0.6) * 0.42) * 0.55;
    flashIntensity = Math.min(2.4, (pulse1 + pulse2 + afterThermal) * flashGain);

    // Overexposure film burn peak during the two flash spikes
    const whiteSpike1 = Math.exp(-Math.pow((tDet - 0.05) / 0.055, 2.0)) * 0.92;
    const whiteSpike2 = Math.exp(-Math.pow((tDet - 0.54) / 0.24, 2.0)) * 0.96;
    overexposeWhite = Math.min(0.98, Math.max(whiteSpike1, whiteSpike2) * Math.min(1.25, flashGain));
    exposureBoost = (pulse1 * 1.8 + pulse2 * 1.9 + afterThermal * 0.6) * flashGain;

    // 2. Fireball expansion & buoyant rise
    const fbFadeOut = 1.0 - THREE.MathUtils.smoothstep(tDet, 5.2, 10.5);
    if (fbFadeOut > 0.01) {
      this.fireballMesh.visible = true;
      const fbRadius = (24 + Math.pow(Math.min(tDet, 6.0), 0.62) * 48) * mScale;
      const fbLift = Math.pow(Math.max(0, tDet - 0.4), 1.12) * 24 * mScale;
      this.fireballMesh.position.copy(gz).add(new THREE.Vector3(0, fbRadius * 0.58 + fbLift, 0));
      this.fireballMesh.scale.setScalar(fbRadius);
      this.fireballMat.uniforms.uTime.value = nowSec;
      this.fireballMat.uniforms.uAge.value = tDet;
      this.fireballMat.uniforms.uOpacity.value = fbFadeOut;
    } else {
      this.fireballMesh.visible = false;
    }

    // 3. Wilson Condensation Dome (appears 0.25s..3.2s as shock sphere compresses humid air)
    if (tDet > 0.2 && tDet < 3.6) {
      this.wilsonMesh.visible = true;
      const wAge = tDet - 0.2;
      const wRadius = (75 + wAge * 135) * mScale;
      const wOp = THREE.MathUtils.smoothstep(wAge, 0.0, 0.35) * (1.0 - THREE.MathUtils.smoothstep(wAge, 1.3, 3.2)) * 0.68;
      this.wilsonMesh.position.copy(gz).add(new THREE.Vector3(0, 0, 0));
      this.wilsonMesh.scale.set(wRadius, wRadius * 0.72, wRadius);
      this.wilsonMat.uniforms.uOpacity.value = wOp;
      this.wilsonMat.uniforms.uTime.value = nowSec;
    } else {
      this.wilsonMesh.visible = false;
    }

    // 4. Rising Mushroom Cloud (Stem, Toroidal Cap, Top Dome, Collar, Mach Skirt)
    const riseProgress = Math.max(0, tDet - 0.55);
    const stemH = Math.min(430, 32 + riseProgress * 46) * mScale;
    const stemR = (42 + Math.min(35, riseProgress * 3.8)) * mScale;
    const capLift = Math.min(470, 58 + riseProgress * 50) * mScale;
    const capScale = (70 + Math.pow(Math.min(riseProgress, 12.0), 0.72) * 34) * mScale;
    const cloudFadeIn = THREE.MathUtils.smoothstep(tDet, 0.45, 2.1);

    this.smokeShaderUniforms.uTime.value = nowSec;
    this.smokeShaderUniforms.uAge.value = tDet;
    this.smokeShaderUniforms.uCoreGlow.value = Math.max(0.08, 1.45 * Math.exp(-tDet * 0.15));
    this.smokeShaderUniforms.uOpacity.value = cloudFadeIn * 0.95;

    this.stemMesh.visible = cloudFadeIn > 0.01;
    this.stemMesh.position.copy(gz).add(new THREE.Vector3(0, stemH * 0.5, 0));
    this.stemMesh.scale.set(stemR, stemH, stemR);

    this.capTorusMesh.visible = cloudFadeIn > 0.01;
    this.capTorusMesh.position.copy(gz).add(new THREE.Vector3(0, capLift, 0));
    this.capTorusMesh.scale.set(capScale, capScale, capScale * 0.78);
    this.capTorusMesh.rotation.z = nowSec * 0.04;

    this.capDomeMesh.visible = cloudFadeIn > 0.01;
    this.capDomeMesh.position.copy(gz).add(new THREE.Vector3(0, capLift + capScale * 0.22, 0));
    this.capDomeMesh.scale.set(capScale * 1.12, capScale * 0.62, capScale * 1.12);

    // Waist condensation collar ring around stem mid-height
    if (tDet > 2.0 && tDet < 9.2) {
      this.collarMesh.visible = true;
      this.collarMesh.position.copy(gz).add(new THREE.Vector3(0, stemH * 0.62, 0));
      const cRad = (55 + (tDet - 2.0) * 18) * mScale;
      this.collarMesh.scale.set(cRad, cRad, cRad);
    } else {
      this.collarMesh.visible = false;
    }

    // Ground Mach stem dust skirt expanding outward along horizon
    this.skirtMesh.visible = cloudFadeIn > 0.01;
    const skirtR = (80 + tDet * 52) * mScale;
    this.skirtMesh.position.copy(gz).add(new THREE.Vector3(0, 18 * mScale, 0));
    this.skirtMesh.scale.set(skirtR, 72 * mScale, skirtR);

    // 5. Delayed Shockwave Front traveling from groundZero to camera (~340 m/s * swSpeed)
    // At 1400m distance, wave arrives around tDet ~ 8.8s (cinematic pacing allowing full mushroom formation!)
    const waveVelocity = (horizonDist / 8.8) * swSpeed;
    const waveRadius = Math.max(10, (tDet - 1.2) * waveVelocity);
    const playerDist = playerPos.distanceTo(gz);
    shockwaveDistToPlayer = playerDist - waveRadius;

    if (tDet > 1.2 && waveRadius < horizonDist + 450) {
      this.shockWallMesh.visible = true;
      this.shockWallMesh.position.set(gz.x, Math.min(gz.y, playerPos.y) + 52 * mScale, gz.z);
      this.shockWallMesh.scale.set(waveRadius, 155 * mScale, waveRadius);
      this.shockWallMat.uniforms.uTime.value = nowSec;
      const distFade = THREE.MathUtils.smoothstep(tDet, 1.2, 2.4);
      this.shockWallMat.uniforms.uOpacity.value = distFade * 0.90;
      this.shockWallMat.uniforms.uHeatGlow.value = Math.exp(-tDet * 0.22);
    } else {
      this.shockWallMesh.visible = false;
    }

    // Shockwave Arrival & Impact on Camera
    if (!this.shockwaveHit && shockwaveDistToPlayer <= 18) {
      this.shockwaveHit = true;
      this.shockwaveImpactTime = tDet;
    }

    if (tDet < 1.5) {
      this.phase = 'flash';
      audioCue = 'flash';
    } else if (!this.shockwaveHit) {
      this.phase = shockwaveDistToPlayer < 260 ? 'shockwave' : 'mushroom';
      audioCue = 'tension';
    } else {
      const tPostImpact = tDet - this.shockwaveImpactTime;
      if (tPostImpact < 4.2) {
        this.phase = tPostImpact < 0.75 ? 'impact' : 'blackout';
        audioCue = tPostImpact < 0.3 ? 'impact' : 'rumble';
      } else {
        this.phase = 'ended';
        this.ended = true;
        audioCue = 'silence';
      }
    }

    // Violent film-gate camera rattle, wind blast & ash engulfment when wave hits
    if (this.shockwaveHit) {
      const tPost = tDet - this.shockwaveImpactTime;
      const hitPulse = Math.exp(-tPost * 0.95);
      cameraShake = (0.95 * hitPulse + 0.18 * Math.exp(-tPost * 0.4)) * (1.0 - THREE.MathUtils.smoothstep(tPost, 2.8, 4.0));
      blastWind = Math.min(1.8, 1.5 * Math.exp(-tPost * 0.35));
      ashDarkness = THREE.MathUtils.smoothstep(tPost, 0.2, 2.5);
      blackout = THREE.MathUtils.smoothstep(tPost, 1.1, 3.85);
      if (this.ended) blackout = 1.0;
    } else if (shockwaveDistToPlayer < 220) {
      // Pre-arrival ground tremor & foliage flattening ahead of the wall
      const approach = 1.0 - Math.max(0, shockwaveDistToPlayer) / 220;
      cameraShake = approach * 0.08;
      blastWind = approach * 0.65;
    }

    return {
      enabled: true,
      phase: this.phase,
      remainingSec: 0,
      elapsedSec: t,
      groundZero: gz,
      groundZeroDir: this._gzDir,
      flashIntensity,
      exposureBoost,
      overexpose: overexposeWhite,
      cameraShake,
      blastWind,
      ashDarkness,
      blackout,
      shockwaveRadius: waveRadius,
      shockwaveDistToPlayer,
      audioCue,
      ended: this.ended,
    };
  }

  _anchorGroundZero(playerPos, camFwd, horizonDist) {
    this._hasTarget = true;
    const horizFwd = new THREE.Vector3(camFwd.x, 0, camFwd.z);
    if (horizFwd.lengthSq() < 1e-4) horizFwd.set(0, 0, -1);
    horizFwd.normalize();
    this._gzDir = horizFwd.clone();
    this.groundZero.copy(playerPos).addScaledVector(horizFwd, horizonDist);
    this.groundZero.y = playerPos.y - 2.0;
  }

  _idleState(triggerSec) {
    this._hasTarget = false;
    return {
      enabled: false,
      phase: 'idle',
      remainingSec: triggerSec,
      elapsedSec: 0,
      groundZero: this.groundZero,
      groundZeroDir: this._gzDir || new THREE.Vector3(0, 0, -1),
      flashIntensity: 0,
      exposureBoost: 0,
      overexpose: 0,
      cameraShake: 0,
      blastWind: 0,
      ashDarkness: 0,
      blackout: 0,
      shockwaveRadius: 0,
      shockwaveDistToPlayer: 9999,
      audioCue: 'none',
      ended: false,
    };
  }
}
