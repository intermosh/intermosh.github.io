import * as THREE from 'three';

// Same bay-water shader for instanced procedural and spatial surfaces.
export function createBayWaterMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedUniforms.uTime,
        uCarPos: sharedUniforms.uCarPos,
        uFogColor: sharedUniforms.uFogColor,
        uFogDensity: sharedUniforms.uFogDensity,
        uSkyZenith: sharedUniforms.uSkyZenith,
        uSkyHorizon: sharedUniforms.uSkyHorizon,
        uWaterReflection: sharedUniforms.uWaterReflection,
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          vec4 wp = modelMatrix * p;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform vec3 uCarPos;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform float uWaterReflection;

        void main() {
          float ripple = sin(vWorldPos.x * 0.28 + uTime * 1.3) * 0.5 +
                         cos(vWorldPos.z * 0.22 - uTime * 1.1) * 0.5;
          vec3 viewDir = normalize(uCarPos - vWorldPos);
          float fresnel = pow(1.0 - max(viewDir.y, 0.03), 3.0);
          vec3 deepWater = uSkyZenith * 0.65 + vec3(0.004, 0.007, 0.006);
          vec3 refl = uSkyHorizon * (0.55 + 0.25 * ripple) * fresnel * uWaterReflection;
          vec3 col = deepWater + refl;

          float dist = length(vWorldPos - uCarPos);
          float fogFactor = 1.0 - exp(-dist * (0.0011 + 0.0010 * uFogDensity));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
}
