import * as THREE from 'three';

const SHARED_FBM_GLSL = /* glsl */ `
float fxHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float fxNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = fxHash(i);
  float b = fxHash(i + vec2(1.0, 0.0));
  float c = fxHash(i + vec2(0.0, 1.0));
  float d = fxHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fxFbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    value += amp * fxNoise(p);
    p = p * 2.07 + vec2(19.3, 37.1);
    amp *= 0.5;
  }
  return value;
}
`;

/**
 * Builds an open paraboloid/teardrop flame envelope starting at y = 0 (nozzle exit)
 * and extending along +Y to y = length with continuous UV coordinates and smooth normals.
 */
export function createFlamePlumeGeometry(
  baseRadius = 1,
  length = 1,
  radialSegs = 28,
  heightSegs = 20
): THREE.BufferGeometry {
  const segR = Math.max(8, radialSegs);
  const segH = Math.max(6, heightSegs);
  const ringVerts = segR + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segH; iy++) {
    const v = iy / segH;
    const y = v * length;
    const rFactor = Math.max(0.05, 1.0 + 0.14 * Math.sin(v * Math.PI) - 0.94 * Math.pow(Math.max(0.0001, v), 1.35));
    const r = baseRadius * rFactor;
    for (let ir = 0; ir <= segR; ir++) {
      const u = ir / segR;
      const theta = u * Math.PI * 2;
      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < segH; iy++) {
    for (let ir = 0; ir < segR; ir++) {
      const a = iy * ringVerts + ir;
      const b = a + 1;
      const c = (iy + 1) * ringVerts + ir;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds an aerodynamic teardrop/spindle streak aligned along +X (nose at +X, tapered tail at -X).
 */
export function createTaperedStreakGeometry(
  length = 1,
  radius = 0.5,
  radialSegs = 10
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = (t - 0.5) * length;
    // Blunt nose near t = 1 (+Y before rotation -> +X after rotation), tapered wake tail toward t = 0
    const arch = Math.pow(Math.sin(t * Math.PI), 0.72) * (0.45 + 0.65 * Math.pow(t, 0.55));
    const r = Math.max(0.0005, radius * arch);
    pts.push(new THREE.Vector2(i === 0 || i === steps ? 0 : r, y));
  }
  const geom = new THREE.LatheGeometry(pts, Math.max(6, radialSegs));
  geom.rotateZ(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a volumetric GLSL flame shader tailored for bright studio backgrounds (#F4F6F9 / #F5F7FA),
 * featuring scrolling fBm plasma turbulence, Fresnel edge melt, and optional Mach shock diamonds.
 */
export function createVolumetricFlameMaterial(opts?: {
  innerCore?: boolean;
  shockDiamonds?: boolean;
  dispScale?: number;
}): THREE.ShaderMaterial {
  const innerCore = Boolean(opts?.innerCore);
  const shockDiamonds = Boolean(opts?.shockDiamonds);
  const dispScale = opts?.dispScale ?? 0.06;

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uAfterburner: { value: 0.0 },
      uTurbulence: { value: 1.0 },
      uShockStrength: { value: 0.0 },
      uDispAmp: { value: dispScale },
    },
    defines: {
      IS_INNER_CORE: innerCore ? 1 : 0,
      HAS_SHOCK_DIAMONDS: shockDiamonds ? 1 : 0,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uTurbulence;
      uniform float uDispAmp;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        float distGrow = pow(clamp(uv.y, 0.0, 1.0), 0.85);
        float angle = uv.x * 6.2831853;
        float rippleA = sin(uv.y * 12.0 - uTime * 22.0 + angle * 2.0);
        float rippleB = cos(uv.y * 19.0 - uTime * 31.0 - angle * 3.0);
        float disp = uDispAmp * (rippleA + 0.55 * rippleB) * distGrow * uTurbulence;
        vec3 displaced = position + normal * disp;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uAfterburner;
      uniform float uTurbulence;
      uniform float uShockStrength;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      ${SHARED_FBM_GLSL}

      void main() {
        float y = clamp(vUv.y, 0.0, 1.0);
        float nDotV = max(0.001, abs(dot(normalize(vNormalView), normalize(vViewDir))));
        float fresnel = pow(nDotV, IS_INNER_CORE == 1 ? 0.78 : 0.96);

        float scrollSpeed = 6.5 + 3.5 * uTurbulence;
        float n1 = fxFbm(vec2(vUv.x * 4.0 + sin(y * 5.0) * 0.25, y * 5.5 - uTime * scrollSpeed));
        float n2 = fxFbm(vec2(vUv.x * 7.5 - uTime * 1.4, y * 8.5 - uTime * scrollSpeed * 1.35));
        float turb = mix(n1, n2, 0.45);

        float rootFade = smoothstep(0.0, 0.08, y);
        float tailFade = pow(max(0.001, 1.0 - y), IS_INNER_CORE == 1 ? 1.55 : 1.25);
        float axialEnv = rootFade * tailFade;

        float shock = 0.0;
        #if HAS_SHOCK_DIAMONDS == 1
          float wave = cos(y * 22.0 - uTime * 3.0);
          shock = pow(max(0.001, wave), 6.0) * exp(-y * 2.1) * uShockStrength;
        #endif

        float ab = clamp(uAfterburner, 0.0, 1.0);
        vec3 redAmber = vec3(0.76, 0.14, 0.05);
        vec3 flameOrange = vec3(0.96, 0.43, 0.07);
        vec3 warmGold = vec3(0.98, 0.78, 0.14);
        vec3 hotCream = vec3(1.0, 0.96, 0.78);
        vec3 abBlue = vec3(0.04, 0.56, 0.88);
        vec3 abCyan = vec3(0.55, 0.88, 1.0);

        vec3 color;
        float alpha;

        if (IS_INNER_CORE == 1) {
          vec3 coreWarm = mix(flameOrange, hotCream, smoothstep(0.15, 0.85, 1.0 - y + turb * 0.28));
          vec3 coreAb = mix(abBlue, vec3(0.92, 0.98, 1.0), smoothstep(0.1, 0.82, 1.0 - y + shock * 0.65));
          color = mix(coreWarm, coreAb, smoothstep(0.28, 0.85, ab));
          color = mix(color, abCyan, shock * 0.55);
          alpha = fresnel * axialEnv * (0.68 + 0.32 * turb + shock * 0.35);
        } else {
          float heatBand = clamp((1.0 - y) * 0.82 + (turb - 0.5) * 0.55, 0.0, 1.0);
          vec3 outerWarm = mix(redAmber, mix(flameOrange, warmGold, smoothstep(0.45, 0.92, heatBand)), smoothstep(0.12, 0.68, heatBand));
          vec3 outerAb = mix(vec3(0.92, 0.32, 0.06), abBlue, smoothstep(0.55, 0.96, heatBand) * smoothstep(0.45, 1.0, ab));
          color = mix(outerWarm, outerAb, smoothstep(0.42, 0.92, ab));
          color = mix(color, abCyan * 0.95, shock * 0.42);
          alpha = fresnel * axialEnv * (0.58 + 0.46 * turb + shock * 0.22);
        }

        alpha = clamp(alpha * uIntensity, 0.0, 0.96);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}

/**
 * Creates a traveling aerodynamic pulse ribbon shader for airflow streamlines, wingtip vortices, and EM flux loops.
 */
export function createFlowRibbonMaterial(opts?: {
  baseColor?: string;
  pulseColor?: string;
  baseOpacity?: number;
  pulseOpacity?: number;
  pulseFreq?: number;
  closedLoop?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 1.0 },
      uIntensity: { value: 1.0 },
      uBaseColor: { value: new THREE.Color(opts?.baseColor ?? '#0284C7') },
      uPulseColor: { value: new THREE.Color(opts?.pulseColor ?? '#7DD3FC') },
      uBaseOpacity: { value: opts?.baseOpacity ?? 0.22 },
      uPulseOpacity: { value: opts?.pulseOpacity ?? 0.72 },
      uPulseFreq: { value: opts?.pulseFreq ?? 3.0 },
      uLoopFade: { value: opts?.closedLoop ? 0.0 : 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform float uIntensity;
      uniform vec3 uBaseColor;
      uniform vec3 uPulseColor;
      uniform float uBaseOpacity;
      uniform float uPulseOpacity;
      uniform float uPulseFreq;
      uniform float uLoopFade;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        float nDotV = max(0.001, abs(dot(normalize(vNormalView), normalize(vViewDir))));
        float fresnel = pow(nDotV, 0.75);
        float rawEndFade = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float endFade = mix(1.0, rawEndFade, uLoopFade);

        float phase = fract(vUv.x * uPulseFreq - uTime * uSpeed);
        float packet = pow(max(0.001, sin(phase * 3.14159265)), 3.2);

        vec3 color = mix(uBaseColor, uPulseColor, packet * 0.82);
        float alpha = (uBaseOpacity + uPulseOpacity * packet) * endFade * fresnel * uIntensity;
        alpha = clamp(alpha, 0.0, 0.94);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}

/**
 * Creates a soft volumetric exhaust vapor/smoke puff shader with Fresnel edge melt and scrolling fBm cloud wisps.
 */
export function createSmokePuffMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.45 },
      uColorHot: { value: new THREE.Color('#EA580C') },
      uColorCool: { value: new THREE.Color('#475569') },
      uHeat: { value: 0.0 },
      uSeed: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColorHot;
      uniform vec3 uColorCool;
      uniform float uHeat;
      uniform float uSeed;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      ${SHARED_FBM_GLSL}

      void main() {
        float nDotV = max(0.001, abs(dot(normalize(vNormalView), normalize(vViewDir))));
        float fresnel = pow(nDotV, 1.85);
        float cloud = fxFbm(vec2(vUv.x * 4.5 + uSeed * 7.1 + uTime * 0.55, vUv.y * 4.5 - uTime * 0.85));
        float wisp = smoothstep(0.18, 0.88, cloud + nDotV * 0.28);
        vec3 color = mix(uColorCool, uColorHot, clamp(uHeat * (0.65 + 0.5 * cloud), 0.0, 1.0));
        float alpha = clamp(fresnel * wisp * uOpacity * 1.35, 0.0, 0.85);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
}

/**
 * Creates a displaced, turbulent volumetric fireball shader for internal 4-stroke combustion chambers.
 */
export function createCombustionFireballMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uCoreHeat: { value: 1.0 },
      uSeed: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        float ph = uTime * 24.0 + uSeed * 6.28318;
        float h1 = sin(position.x * 5.0 + ph) * cos(position.y * 4.5 - ph * 0.8);
        float h2 = sin(position.z * 6.0 - ph * 1.15) * cos(position.x * 3.5 + ph * 0.65);
        float disp = 0.11 * (h1 + 0.65 * h2);
        vec3 displaced = position + normal * disp;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uCoreHeat;
      uniform float uSeed;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      ${SHARED_FBM_GLSL}

      void main() {
        float nDotV = max(0.001, abs(dot(normalize(vNormalView), normalize(vViewDir))));
        float fresnel = pow(nDotV, 1.25);
        float n = fxFbm(vec2(vUv.x * 5.0 + uSeed * 5.3 + uTime * 2.2, vUv.y * 4.5 - uTime * 4.8));
        float temp = clamp(n * 0.65 + nDotV * 0.45 * uCoreHeat, 0.0, 1.0);

        vec3 ember = vec3(0.75, 0.12, 0.04);
        vec3 orange = vec3(0.98, 0.44, 0.05);
        vec3 gold = vec3(1.0, 0.84, 0.22);
        vec3 whiteCore = vec3(1.0, 0.98, 0.86);

        vec3 col = mix(ember, orange, smoothstep(0.15, 0.48, temp));
        col = mix(col, gold, smoothstep(0.46, 0.78, temp));
        col = mix(col, whiteCore, smoothstep(0.76, 0.98, temp) * uCoreHeat);

        float alpha = clamp(fresnel * (0.55 + 0.5 * n) * uIntensity, 0.0, 0.95);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}

/**
 * Creates a scrolling helical mist/vapor shader for cylinder intake tumble and exhaust scavenging.
 */
export function createHelicalSwirlMaterial(opts?: {
  color?: string;
  opacity?: number;
  twists?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(opts?.color ?? '#0284C7') },
      uOpacity: { value: opts?.opacity ?? 0.55 },
      uTwists: { value: opts?.twists ?? 3.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTwists;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      ${SHARED_FBM_GLSL}

      void main() {
        float nDotV = max(0.001, abs(dot(normalize(vNormalView), normalize(vViewDir))));
        float fresnel = pow(nDotV, 0.9);
        float axialFade = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
        float helix = max(0.001, 0.5 + 0.5 * sin((vUv.x * 2.0 + vUv.y * uTwists - uTime) * 6.2831853));
        float mist = fxFbm(vec2(vUv.x * 4.0 - uTime * 1.4, vUv.y * 3.0 - uTime * 2.2));
        float band = pow(helix, 1.7) * (0.45 + 0.65 * mist);

        float alpha = clamp(axialFade * fresnel * band * uOpacity * 1.35, 0.0, 0.92);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}
