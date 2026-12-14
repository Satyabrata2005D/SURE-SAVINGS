import * as THREE from "three";

/**
 * Custom GLSL Botanical Forest Sunlight Shader for floating green financial cards
 * (Matches Scene 3's sunlit diagonal leaf shadow texture across #1D2514 -> #485735 -> #99AD6A)
 */
export function createBotanicalLeafShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uDeepColor: { value: new THREE.Color("#1d2514") },
      uMidColor: { value: new THREE.Color("#3b4d2a") },
      uSunColor: { value: new THREE.Color("#9ab069") },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uPointer;
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uSunColor;
      varying vec2 vUv;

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
        float val = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p *= 2.02;
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec2 uv = vUv;
        float drift = uTime * 0.08;
        vec2 skewed = vec2(uv.x * 1.4 + uv.y * 0.9, uv.y * 1.6 - uv.x * 0.55);
        skewed += uPointer * 0.08;

        float canopy = fbm(skewed * 2.2 + vec2(drift, -drift * 0.6));
        float streak = smoothstep(0.32, 0.78, canopy);
        float sunBeam = smoothstep(0.54, 0.92, sin((uv.x * 3.1 + uv.y * 2.3) + canopy * 2.1 + drift) * 0.5 + 0.5);

        vec3 base = mix(uDeepColor, uMidColor, smoothstep(0.15, 0.75, uv.y + canopy * 0.25));
        base = mix(base, uSunColor, sunBeam * 0.55 + streak * 0.22);

        // Soft studio edge vignette
        float vig = smoothstep(1.05, 0.25, length(uv - vec2(0.56, 0.35)));
        base *= (0.78 + 0.26 * vig);

        gl_FragColor = vec4(base, 1.0);
      }
    `,
  });
}

/**
 * Custom GLSL Moss-on-Rock Shader: blends weathered stone strata (#1E1A14 -> #9A8C72)
 * with upward-facing velvet moss (#58620C -> #75864D -> #A9B77F).
 */
export function createMossyRockShaderMaterial(mossCoverage = 0.62): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMossCoverage: { value: mossCoverage },
      uLightDir: { value: new THREE.Vector3(-0.4, 0.85, 0.45).normalize() },
      uStoneDark: { value: new THREE.Color("#14120f") },
      uStoneWarm: { value: new THREE.Color("#9e8e74") },
      uMossDeep: { value: new THREE.Color("#3b4416") },
      uMossBright: { value: new THREE.Color("#889a4e") },
      uWildflower: { value: new THREE.Color("#9e8ec7") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMossCoverage;
      uniform vec3 uLightDir;
      uniform vec3 uStoneDark;
      uniform vec3 uStoneWarm;
      uniform vec3 uMossDeep;
      uniform vec3 uMossBright;
      uniform vec3 uWildflower;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        vec3 n = normalize(vWorldNormal);
        float strata = noise3(vWorldPos * vec3(1.6, 5.2, 1.6));
        float micro = noise3(vWorldPos * 9.5);

        float diff = max(dot(n, uLightDir), 0.0);
        float ao = smoothstep(-1.4, 1.2, vWorldPos.y) * 0.65 + 0.35;

        vec3 stone = mix(uStoneDark, uStoneWarm, clamp(diff * 0.85 + strata * 0.38, 0.0, 1.0));
        stone *= (0.72 + 0.28 * micro) * ao;

        // Upward-facing moss accumulation
        float upFactor = n.y + (micro - 0.5) * 0.45 + (strata - 0.5) * 0.3;
        float mossMask = smoothstep(1.0 - uMossCoverage, 1.15 - uMossCoverage * 0.6, upFactor);
        vec3 moss = mix(uMossDeep, uMossBright, clamp(diff * 0.9 + micro * 0.45, 0.0, 1.0));

        // Subtle lavender moss blossoms (matches Scene 1 right cliff detail)
        float blossomNoise = noise3(vWorldPos * 16.0);
        float blossom = smoothstep(0.84, 0.94, blossomNoise) * mossMask * step(0.45, diff);
        moss = mix(moss, uWildflower, blossom * 0.65);

        vec3 finalCol = mix(stone, moss, mossMask);
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

/**
 * Custom GLSL Calm Lagoon Water Reflection Shader for Scene 8 Footer Horizon
 */
export function createLagoonWaterShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSkyColor: { value: new THREE.Color("#f4f4f4") },
      uWaterColor: { value: new THREE.Color("#738764") },
      uMossShadow: { value: new THREE.Color("#1b2515") },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyColor;
      uniform vec3 uWaterColor;
      uniform vec3 uMossShadow;
      varying vec2 vUv;

      void main() {
        float waveA = sin(vUv.y * 86.0 + uTime * 0.72 + sin(vUv.x * 16.0 - uTime * 0.3) * 1.4);
        float waveB = cos(vUv.y * 52.0 - uTime * 0.45 + cos(vUv.x * 24.0 + uTime * 0.25) * 1.1);
        float ripple = waveA * 0.3 + waveB * 0.2 + 0.5;
        float glint = pow(clamp(waveA * 0.5 + 0.5, 0.0, 1.0), 18.0) * smoothstep(0.15, 0.78, vUv.y);
        float horizonGlow = smoothstep(0.08, 0.92, vUv.y);
        float shoreReflection = smoothstep(0.0, 0.38, vUv.y) * (1.0 - smoothstep(0.45, 0.88, vUv.y));

        vec3 base = mix(uMossShadow, uWaterColor, 0.55 + ripple * 0.22);
        base = mix(base, uSkyColor, horizonGlow * 0.82 + ripple * 0.08);
        base = mix(base, uWaterColor * 0.65, shoreReflection * 0.28);
        base += vec3(0.92, 0.94, 0.82) * glint * 0.34;
        gl_FragColor = vec4(base, 1.0);
      }
    `,
  });
}

/**
 * Custom GLSL Sculpted Satin Ribbon Shader (Image 4 layered moss/sand/slate-blue organic flow)
 */
export function createSatinRibbonShaderMaterial(
  colorDarkHex: string,
  colorLightHex: string,
  sheenHex = "#ffffff",
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uDark: { value: new THREE.Color(colorDarkHex) },
      uLight: { value: new THREE.Color(colorLightHex) },
      uSheen: { value: new THREE.Color(sheenHex) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalView;
      varying vec3 vPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.38 + uTime * 0.85) * 0.16;
        p.z += cos(p.x * 0.28 - uTime * 0.65) * 0.2;
        vPos = p;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uPointer;
      uniform vec3 uDark;
      uniform vec3 uLight;
      uniform vec3 uSheen;
      varying vec3 vNormalView;
      varying vec3 vPos;
      varying vec2 vUv;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 viewDir = vec3(0.0, 0.0, 1.0);
        vec3 lightDir = normalize(vec3(-0.42 + uPointer.x * 0.35, 0.78 + uPointer.y * 0.25, 0.68));
        vec3 halfVec = normalize(lightDir + viewDir);

        float lambert = clamp(dot(n, lightDir) * 0.5 + 0.5, 0.0, 1.0);
        float spec = pow(max(dot(n, halfVec), 0.0), 16.0);
        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.2);
        float silkWeave = sin(vUv.x * 58.0 + uTime * 0.32) * 0.028 + cos(vUv.y * 32.0 - uTime * 0.2) * 0.022;

        // Soft feathered edge blend so ribbons dissolve smoothly into mist instead of sharp horizontal stripes
        float featherY = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.74, vUv.y);
        float featherX = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);

        vec3 base = mix(uDark, uLight, smoothstep(0.14, 0.9, lambert + silkWeave));
        base = mix(base, uSheen, fresnel * 0.34 + spec * 0.28);

        gl_FragColor = vec4(base, 0.9 * featherY * featherX);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Custom GLSL Volumetric Sunbeam / Forest Light Shaft Shader (Image 2 atmosphere)
 */
export function createVolumetricSunbeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBeamColor: { value: new THREE.Color("#ededd2") },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uBeamColor;
      varying vec2 vUv;

      void main() {
        float radialFade = smoothstep(0.0, 0.35, vUv.x) * (1.0 - smoothstep(0.65, 1.0, vUv.x));
        float verticalFade = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
        float shimmer = 0.75 + 0.25 * sin(vUv.x * 18.0 - uTime * 0.55);
        float alpha = radialFade * verticalFade * shimmer * 0.19;
        gl_FragColor = vec4(uBeamColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Custom GLSL Photorealistic 3D Sanctuary Backdrop Shader:
 * Maps studio CGI/fjord horizon textures onto curved 3D geometry with subtle wind breath,
 * edge/top alpha feathering into section sky fog, and smooth pointer depth glow.
 */
export function createFeatheredHorizonPlateMaterial(
  mistColorHex = "#fcfdfd",
  topFadeStart = 0.52,
  bottomFade = 0.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null },
      uHasMap: { value: 0 },
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uMistColor: { value: new THREE.Color(mistColorHex) },
      uTopFadeStart: { value: topFadeStart },
      uBottomFade: { value: bottomFade },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(p.x * 0.25 + uTime * 0.35) * 0.12;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform float uTime;
      uniform vec2 uPointer;
      uniform vec3 uMistColor;
      uniform float uTopFadeStart;
      uniform float uBottomFade;
      varying vec2 vUv;

      void main() {
        vec2 uv = vUv;
        // Subtle atmospheric mirage shimmer on lower edge without blurring stone detail
        float microBreath = sin(uv.x * 14.0 + uTime * 0.6) * 0.0012 * (1.0 - uv.y);
        vec2 sampleUv = clamp(uv + vec2(microBreath, 0.0), 0.002, 0.998);

        vec3 texCol = uHasMap > 0.5 ? texture2D(uMap, sampleUv).rgb : uMistColor;

        // Smooth top & horizontal edge mist blend so backdrop plates never show rectangular borders
        float topMist = smoothstep(uTopFadeStart, 0.94, uv.y);
        float sideVis = smoothstep(0.0, 0.1, uv.x) * smoothstep(1.0, 0.9, uv.x);
        float botMist = uBottomFade > 0.01 ? (1.0 - smoothstep(0.0, uBottomFade, uv.y)) : 0.0;

        float totalMist = clamp(max(topMist, max(1.0 - sideVis, botMist)), 0.0, 1.0);
        vec3 finalCol = mix(texCol, uMistColor, totalMist);

        // Warm morning sunlight bloom shifted smoothly by pointer
        float sunGlow = smoothstep(0.75, 0.0, length(uv - vec2(0.18 + uPointer.x * 0.08, 0.72 + uPointer.y * 0.05)));
        finalCol += vec3(0.035, 0.04, 0.025) * sunGlow * (1.0 - topMist * 0.4);

        float alpha = uHasMap > 0.5 ? (1.0 - smoothstep(uTopFadeStart + 0.08, 0.98, uv.y)) * sideVis : 0.0;
        gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}
