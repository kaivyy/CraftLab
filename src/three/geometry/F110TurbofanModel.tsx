import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Edges, Html, Line, useGLTF } from '@react-three/drei';
import type { EngineSystemFocus, VisualizationMode } from '@/stores/useAppStore';
import { useAppStore } from '@/stores/useAppStore';
import type {
  EngineCoverMode,
  EngineFocusIsolation,
  EngineSectionId,
  JetEngineDesignParams,
} from '@/modules/jet-engine/parametricEngine';
import type { TurbofanDesignParams } from '@/modules/jet-engine/turbofanEngine';
import { animationRuntime } from '../animationRuntime';
import {
  createFlamePlumeGeometry,
  createTaperedStreakGeometry,
  createVolumetricFlameMaterial,
} from '../effects/volumetricFxShaders';

const F110_GLB_URL = '/models/f110-turbofan.glb';
const F110_PARTS_URL = '/models/f110-parts.json';
const BASE_ENGINE_SCALE = 0.46;
const CENTER_X_M = -1.895;

export interface F110PartInfo {
  m: string;
  mat: string;
  x0: number;
  x1: number;
  f: number;
  spool: 'lp' | 'hp' | null;
  spin: number | null;
}

interface F110Manifest {
  engine: string;
  parts: Record<string, F110PartInfo>;
}

const FUEL_KEYWORDS = ['fuel', 'oil', 'augmentor_spray', 'spraybar', 'nozzle_fuel'];
const ELEC_KEYWORDS = ['harness', 'ignit', 'exciter', 't5_', 'sensor', 'gearbox', 'fadec', 'ecu', 'generator'];

const INTERNAL_STRUCTURAL_FRAMES = new Set([
  'fan_frame_hub',
  'fan_frame_struts',
  'turbine_frame_hub',
  'turbine_frame_struts',
  'splitter',
]);

const EXTRA_OUTER_COVERS = new Set([
  'fan_containment',
  'combustor_liner_outer',
  'turbine_blade_outer_air_seals',
  'augmentor_liner',
  'nozzle_ext_flaps',
  'nozzle_seals',
  'access_panels',
  'fan_cowl_door',
  'fan_door_hardware',
  'panel_bolts',
  'vbv_doors',
  'borescope_bosses',
  'borescope_ports',
]);

function isFuelPart(name: string): boolean {
  const n = name.toLowerCase();
  return FUEL_KEYWORDS.some((k) => n.includes(k));
}

function isElectricalPart(name: string): boolean {
  const n = name.toLowerCase();
  return ELEC_KEYWORDS.some((k) => n.includes(k));
}

function isOuterCoverPart(name: string, mod: string): boolean {
  if (INTERNAL_STRUCTURAL_FRAMES.has(name)) return false;
  if (mod.startsWith('07')) return true;
  return EXTRA_OUTER_COVERS.has(name);
}

function getSectionForF110Part(name: string, mod: string): Exclude<EngineSectionId, 'all'> {
  if (INTERNAL_STRUCTURAL_FRAMES.has(name)) return 'sec_e_shaft_bearings';
  if (mod.startsWith('01')) return 'sec_a_inlet_fan';
  if (mod.startsWith('02')) return 'sec_b_compressor';
  if (mod.startsWith('03')) return 'sec_c_combustor';
  if (mod.startsWith('04')) return 'sec_d_turbine';
  if (mod.startsWith('05') || mod.startsWith('06')) return 'sec_f_nozzle';
  if (mod.startsWith('08')) return 'sec_e_shaft_bearings';
  if (mod.startsWith('09')) return 'sec_g_accessories';
  return 'sec_e_shaft_bearings';
}

function easeInOut(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function getModuleExplodeOffset(name: string, info: F110PartInfo | undefined, p: number): [number, number, number] {
  if (p <= 0.001) return [0, 0, 0];
  const mod = info?.m ?? '';
  if (mod.startsWith('07')) {
    const k = easeInOut(p / 0.42);
    const side = name.toLowerCase().includes('lower') ? -1 : 1;
    return [0, side * 0.95 * k, 0];
  }
  if (mod.startsWith('09')) {
    const k = easeInOut(p / 0.45);
    return [0, -0.82 * k, isElectricalPart(name) ? 0.45 * k : -0.45 * k];
  }
  const k = easeInOut((p - 0.22) / 0.78);
  if (mod.startsWith('01')) return [-1.35 * k, 0, 0];
  if (mod.startsWith('02')) return [-0.55 * k, 0, 0];
  if (mod.startsWith('03')) return [0.18 * k, 0, 0];
  if (mod.startsWith('04')) return [0.78 * k, 0, 0];
  if (mod.startsWith('05')) return [1.38 * k, 0, 0];
  if (mod.startsWith('06')) return [2.05 * k, 0, 0];
  if (mod.startsWith('08')) return [-0.15 * k, 0, 0];
  return [0, 0, 0];
}

interface F110TurbofanModelProps {
  jetParams: JetEngineDesignParams;
  turbofanParams?: TurbofanDesignParams;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  showLabels: boolean;
  sectionClipPercent: number;
  assemblyPlaying: boolean;
  assemblyDirection: 'disassemble' | 'assemble';
  assemblyLoop: boolean;
  assemblySpeed: number;
  engineRunning: boolean;
  engineThrottlePct: number;
  windEnabled: boolean;
  engineCoverMode: EngineCoverMode;
  engineSystemFocus: EngineSystemFocus;
  engineSectionFocus: EngineSectionId;
  engineFocusIsolation: EngineFocusIsolation;
}

const GAS_PARTICLE_COUNT = 84;
const F110_SPRAY_COUNT = 48;

export function F110TurbofanModel({
  jetParams,
  turbofanParams,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  showLabels,
  sectionClipPercent,
  assemblyPlaying,
  assemblyDirection,
  assemblyLoop,
  assemblySpeed,
  engineRunning,
  engineThrottlePct,
  windEnabled,
  engineCoverMode,
  engineSystemFocus,
  engineSectionFocus,
  engineFocusIsolation,
}: F110TurbofanModelProps) {
  const gltf = useGLTF(F110_GLB_URL);
  const [manifest, setManifest] = useState<F110Manifest | null>(null);
  const groupRefs = useRef<Record<string, THREE.Group | null>>({});
  const gasParticlesRef = useRef<THREE.InstancedMesh>(null);
  const f110SprayInstRef = useRef<THREE.InstancedMesh>(null);
  const abOuterRef = useRef<THREE.Mesh>(null);
  const abInnerRef = useRef<THREE.Mesh>(null);
  const abGroupRef = useRef<THREE.Group>(null);
  const uiSyncRef = useRef(0);
  const flowPhaseRef = useRef(0);
  const smoothFlowSpeedRef = useRef(0.5);
  const abTimeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const colIn = useMemo(() => new THREE.Color('#0284C7'), []);
  const colComp = useMemo(() => new THREE.Color('#0EA5E9'), []);
  const colComb = useMemo(() => new THREE.Color('#F97316'), []);
  const colExh = useMemo(() => new THREE.Color('#DC2626'), []);
  const colColdExh = useMemo(() => new THREE.Color('#0369A1'), []);

  const { gasStreakGeom, abOuterGeom, abInnerGeom, abOuterMat, abInnerMat } = useMemo(
    () => ({
      gasStreakGeom: createTaperedStreakGeometry(1, 0.45, 8),
      abOuterGeom: createFlamePlumeGeometry(0.38, 1.0, 28, 22),
      abInnerGeom: createFlamePlumeGeometry(0.25, 1.0, 22, 18),
      abOuterMat: createVolumetricFlameMaterial({
        innerCore: false,
        shockDiamonds: true,
        dispScale: 0.038,
      }),
      abInnerMat: createVolumetricFlameMaterial({
        innerCore: true,
        shockDiamonds: true,
        dispScale: 0.025,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      gasStreakGeom.dispose();
      abOuterGeom.dispose();
      abInnerGeom.dispose();
      abOuterMat.dispose();
      abInnerMat.dispose();
    };
  }, [gasStreakGeom, abOuterGeom, abInnerGeom, abOuterMat, abInnerMat]);

  useEffect(() => {
    let active = true;
    fetch(F110_PARTS_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: F110Manifest | null) => {
        if (active && data) setManifest(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const extracted = useMemo(() => {
    const list: Array<{
      id: string;
      geometry: THREE.BufferGeometry;
      basePos: [number, number, number];
      baseColor: string;
      metalness: number;
      roughness: number;
    }> = [];
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const id = obj.name || obj.parent?.name || `part_${list.length}`;
      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const std = srcMat as THREE.MeshStandardMaterial | undefined;
      list.push({
        id,
        geometry: obj.geometry,
        basePos: [obj.position.x, obj.position.y, obj.position.z],
        baseColor: std?.color ? `#${std.color.getHexString()}` : '#6B7280',
        metalness: std?.metalness ?? 0.65,
        roughness: std?.roughness ?? 0.42,
      });
    });
    return list;
  }, [gltf.scene]);

  const sectionXPlane = useMemo(() => {
    const cutX = (sectionClipPercent / 100 - 0.5) * 2.4;
    return new THREE.Plane(new THREE.Vector3(-1, 0, 0), cutX);
  }, [sectionClipPercent]);

  // 180-deg half-cutaway plane along Z=0 so front casing half is sliced open cleanly
  const halfCutZPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);

  const gasSeeds = useMemo(
    () =>
      Array.from({ length: GAS_PARTICLE_COUNT }, (_, i) => ({
        phase: (i / GAS_PARTICLE_COUNT) % 1,
        angle: (i * 2.39996) % (Math.PI * 2),
        radiusFrac: 0.22 + ((i * 37) % 68) / 100,
        speedMul: 0.85 + ((i * 17) % 30) / 100,
      })),
    []
  );

  // Parametric scaling synchronized with Jet Engine Dimension sliders
  const lScale = BASE_ENGINE_SCALE * (jetParams.engineLengthMm / 240);
  const rScale = BASE_ENGINE_SCALE * (jetParams.outerDiameterMm / 110);

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const dt = Math.min(0.05, delta);
    const t = state.clock.elapsedTime;

    if (assemblyPlaying) {
      const dir = assemblyDirection === 'disassemble' ? 1 : -1;
      const next = animationRuntime.assemblyProgress + dir * dt * 0.22 * assemblySpeed;
      if (next >= 1) {
        animationRuntime.assemblyProgress = 1;
        if (assemblyLoop) {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyDirection: 'assemble', assemblyProgress: 1 },
          }));
        } else {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyPlaying: false, assemblyProgress: 1 },
          }));
        }
      } else if (next <= 0) {
        animationRuntime.assemblyProgress = 0;
        if (assemblyLoop) {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyDirection: 'disassemble', assemblyProgress: 0 },
          }));
        } else {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyPlaying: false, assemblyProgress: 0 },
          }));
        }
      } else {
        animationRuntime.assemblyProgress = next;
        uiSyncRef.current += dt;
        if (uiSyncRef.current >= 0.08) {
          uiSyncRef.current = 0;
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyProgress: next },
          }));
        }
      }
    }

    const targetSpool = engineRunning ? 0.26 + 0.74 * Math.max(0, Math.min(1, engineThrottlePct / 100)) : 0;
    if (engineRunning && !animationRuntime.wasRunning) {
      animationRuntime.startSparkTimer = 4.5;
    }
    animationRuntime.wasRunning = engineRunning;
    if (engineRunning && animationRuntime.startSparkTimer > 0) {
      animationRuntime.startSparkTimer = Math.max(0, animationRuntime.startSparkTimer - dt);
    } else if (!engineRunning) {
      animationRuntime.startSparkTimer = 0;
    }

    animationRuntime.spool = THREE.MathUtils.lerp(
      animationRuntime.spool,
      targetSpool,
      Math.min(1, dt * (engineRunning ? 2.2 : 1.5))
    );
    if (!engineRunning && animationRuntime.spool < 0.004) animationRuntime.spool = 0;

    const spool = animationRuntime.spool;
    const isStartSparkActive =
      engineRunning && (animationRuntime.startSparkTimer > 0 || (spool > 0.01 && spool < 0.82));
    const prog = animationRuntime.assemblyProgress;
    const partMap = manifest?.parts;
    const n1Scale = (turbofanParams?.designN1Rpm ?? 7400) / 7400;
    const n2Scale = (turbofanParams?.designN2Rpm ?? 14400) / 14400;
    const abBoost = engineRunning && engineThrottlePct > 80 ? 1 + ((engineThrottlePct - 80) / 20) * 0.45 : 1;

    for (const part of extracted) {
      const grp = groupRefs.current[part.id];
      if (!grp) continue;
      const info = partMap?.[part.id];
      const off = getModuleExplodeOffset(part.id, info, prog);
      grp.position.set(
        part.basePos[0] + off[0],
        part.basePos[1] + off[1],
        part.basePos[2] + off[2]
      );

      if (spool > 0.005 && info?.spool) {
        const dir = info.spin ?? (info.spool === 'hp' ? -1 : 1);
        const speedMul = info.spool === 'hp' ? 1.5 * n2Scale : 1.0 * n1Scale;
        grp.rotation.x += dt * (3 + spool * 26) * speedMul * dir;
      }
    }

    const showFlow = windEnabled || spool > 0.02;
    if (gasParticlesRef.current) {
      gasParticlesRef.current.visible = showFlow;
      if (showFlow) {
        const targetSpeed = 0.35 + spool * 1.15 + (windEnabled ? 0.35 : 0);
        smoothFlowSpeedRef.current +=
          (targetSpeed - smoothFlowSpeedRef.current) * (1 - Math.exp(-6.0 * dt));
        flowPhaseRef.current += dt * smoothFlowSpeedRef.current;
        for (let i = 0; i < GAS_PARTICLE_COUNT; i++) {
          const s = gasSeeds[i];
          const u = (s.phase + flowPhaseRef.current * s.speedMul) % 1;
          const x = -0.85 + u * 5.6;
          const rMax = u < 0.25 ? 0.46 : u < 0.72 ? 0.33 : 0.36;
          const r = rMax * s.radiusFrac;
          const swirl = s.angle + u * (spool > 0.1 ? 5.0 : 1.2);
          const fade = Math.sin(u * Math.PI);
          dummy.position.set(x, Math.sin(swirl) * r, Math.cos(swirl) * r);
          dummy.scale.set((0.18 + spool * 0.16) * (0.45 + 0.55 * fade), 0.026 * fade, 0.026 * fade);
          dummy.updateMatrix();
          gasParticlesRef.current.setMatrixAt(i, dummy.matrix);

          if (spool <= 0.1) {
            colorObj.lerpColors(colIn, colColdExh, u);
          } else if (u < 0.32) {
            colorObj.lerpColors(colIn, colComp, u / 0.32);
          } else if (u < 0.62) {
            colorObj.lerpColors(colComp, colComb, (u - 0.32) / 0.3);
          } else {
            colorObj.lerpColors(colComb, colExh, (u - 0.62) / 0.38);
          }
          gasParticlesRef.current.setColorAt(i, colorObj);
        }
        gasParticlesRef.current.instanceMatrix.needsUpdate = true;
        if (gasParticlesRef.current.instanceColor) {
          gasParticlesRef.current.instanceColor.needsUpdate = true;
        }
      }
    }

    if (abGroupRef.current) {
      const showAb =
        spool > 0.05 && (engineSectionFocus === 'all' || engineSectionFocus === 'sec_f_nozzle');
      abGroupRef.current.visible = showAb;
      const nozOff = getModuleExplodeOffset(
        'nozzle',
        { m: '06 Nozzle', mat: '', x0: 0, x1: 0, f: 0, spool: null, spin: null },
        prog
      );
      abGroupRef.current.position.set(4.22 + nozOff[0], 0, 0);
      if (showAb && abOuterRef.current && abInnerRef.current) {
        abTimeRef.current += dt * (0.85 + spool * 1.45);
        const tAb = abTimeRef.current;
        const flicker = 0.94 + 0.06 * Math.sin(tAb * 28);
        const lenOuter = (0.72 + 1.95 * spool) * abBoost * flicker;
        const lenInner = (0.46 + 1.38 * spool) * abBoost * flicker;
        const rScaleAb = abBoost > 1 ? 1.15 : 1;
        abOuterRef.current.scale.set((0.92 + spool * 0.22) * rScaleAb, lenOuter, (0.92 + spool * 0.22) * rScaleAb);
        abInnerRef.current.scale.set((0.68 + spool * 0.18) * rScaleAb, lenInner, (0.68 + spool * 0.18) * rScaleAb);

        const abFrac = THREE.MathUtils.smoothstep(abBoost > 1 ? 0.55 + spool * 0.45 : spool, 0.42, 0.9);
        abOuterMat.uniforms.uTime.value = tAb;
        abOuterMat.uniforms.uIntensity.value = Math.min(1.25, 0.45 + spool * 0.8);
        abOuterMat.uniforms.uAfterburner.value = abFrac;
        abOuterMat.uniforms.uShockStrength.value = THREE.MathUtils.smoothstep(spool, 0.38, 0.85);

        abInnerMat.uniforms.uTime.value = tAb * 1.15;
        abInnerMat.uniforms.uIntensity.value = Math.min(1.3, 0.52 + spool * 0.82);
        abInnerMat.uniforms.uAfterburner.value = abFrac;
        abInnerMat.uniforms.uShockStrength.value = THREE.MathUtils.smoothstep(spool, 0.35, 0.82);
      }
    }

    if (f110SprayInstRef.current) {
      const showCombustorFx =
        spool > 0.02 &&
        (engineSectionFocus === 'all' ||
          engineSectionFocus === 'sec_c_combustor' ||
          engineSectionFocus === 'sec_g_accessories');
      f110SprayInstRef.current.visible = showCombustorFx;
      if (showCombustorFx) {
        const injCount = Math.max(1, jetParams.fuelInjectorCount);
        const combOff = getModuleExplodeOffset(
          'combustor',
          { m: '03 Combustor', mat: '', x0: 0, x1: 0, f: 0, spool: null, spin: null },
          prog
        );
        for (let i = 0; i < F110_SPRAY_COUNT; i++) {
          const isSpark = isStartSparkActive && i < 8;
          if (isSpark) {
            const plugAng = i < 4 ? 0.85 : -2.2;
            const pulse = ((i % 4) / 4 + t * 4.5) % 1;
            const sparkX = 1.54 + combOff[0] + Math.sin(t * 90 + i) * 0.04;
            const sparkR = 0.25 - pulse * 0.08;
            dummy.position.set(
              sparkX,
              Math.sin(plugAng) * sparkR + combOff[1],
              Math.cos(plugAng) * sparkR + combOff[2]
            );
            dummy.scale.setScalar(0.032 + 0.02 * Math.abs(Math.sin(t * 70 + i)));
            colorObj.set(i % 2 === 0 ? '#00D9FF' : '#E0F2FE');
          } else {
            const injIdx = i % injCount;
            const baseAng = (injIdx / injCount) * Math.PI * 2;
            const phase = ((i / F110_SPRAY_COUNT) * 3.1 + t * (0.9 + spool * 2.0)) % 1;
            const x = 1.45 + phase * 0.6 + combOff[0];
            const r = Math.max(0.11, 0.26 * (1 - phase * 0.35));
            dummy.position.set(
              x,
              Math.sin(baseAng) * r + combOff[1],
              Math.cos(baseAng) * r + combOff[2]
            );
            const sz = 0.024 * (1 - phase * 0.45);
            dummy.scale.set(sz * (1.8 + spool), sz, sz);
            colorObj.set(phase < 0.35 ? '#FBBF24' : phase < 0.7 ? '#F97316' : '#38BDF8');
          }
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          f110SprayInstRef.current.setMatrixAt(i, dummy.matrix);
          f110SprayInstRef.current.setColorAt(i, colorObj);
        }
        f110SprayInstRef.current.instanceMatrix.needsUpdate = true;
        if (f110SprayInstRef.current.instanceColor) {
          f110SprayInstRef.current.instanceColor.needsUpdate = true;
        }
      }
    }
  });

  return (
    <group scale={[lScale, rScale, rScale]} position={[CENTER_X_M * lScale, 0, 0]}>
      {extracted.map((part) => {
        const info = manifest?.parts[part.id];
        const mod = info?.m ?? '';
        const isCover = isOuterCoverPart(part.id, mod);
        const partSection = getSectionForF110Part(part.id, mod);
        const isRotating = !!info?.spool;
        const isFuel = isFuelPart(part.id);
        const isElec = isElectricalPart(part.id);
        const isSelected = selectedPartId === part.id;

        // Rule 1: Tanpa Cover hides outer shells & cowls completely
        const hiddenByNoCover =
          isCover && engineCoverMode === 'no_cover' && engineSystemFocus !== 'casings';

        // Rule 2: Section A..G and System Focus filtering
        const sectionMismatch =
          engineSectionFocus !== 'all' && partSection !== engineSectionFocus;
        const systemMismatch =
          (engineSystemFocus === 'rotating' && !isRotating) ||
          (engineSystemFocus === 'fuel' && !isFuel) ||
          (engineSystemFocus === 'electrical' && !isElec) ||
          (engineSystemFocus === 'casings' && !isCover);

        const hiddenByFocus =
          (sectionMismatch || systemMismatch) &&
          engineFocusIsolation === 'isolate_only' &&
          !isSelected;
        const ghostedByFocus =
          (sectionMismatch || systemMismatch) &&
          engineFocusIsolation === 'ghost_context' &&
          !isSelected;

        if (hiddenByNoCover || hiddenByFocus) return null;

        const ghostedCover = isCover && engineCoverMode === 'ghost_cover' && !isSelected;
        const halfCutCover = isCover && engineCoverMode === 'half_cutaway';
        const wireframe = visualizationMode === 'wireframe';
        const transparent =
          ghostedCover ||
          ghostedByFocus ||
          visualizationMode === 'transparent' ||
          visualizationMode === 'xray';

        let opacity = 1;
        if (ghostedByFocus) opacity = 0.08;
        else if (ghostedCover) opacity = 0.12;
        else if (visualizationMode === 'xray') opacity = isRotating || isFuel || isElec ? 0.9 : 0.22;
        else if (visualizationMode === 'transparent') opacity = isRotating ? 0.9 : 0.42;

        let displayColor = part.baseColor;
        if (isSelected) displayColor = '#00D9FF';
        else if (engineSystemFocus === 'fuel' && isFuel) displayColor = '#FF9B45';
        else if (engineSystemFocus === 'electrical' && isElec) displayColor = '#00D9FF';
        else if (engineSystemFocus === 'rotating' && info?.spool === 'lp') displayColor = '#0284C7';
        else if (engineSystemFocus === 'rotating' && info?.spool === 'hp') displayColor = '#EA580C';

        const clippingPlanes: THREE.Plane[] = [];
        if (visualizationMode === 'section') clippingPlanes.push(sectionXPlane);
        if (halfCutCover) clippingPlanes.push(halfCutZPlane);

        return (
          <group
            key={part.id}
            ref={(el) => {
              groupRefs.current[part.id] = el;
            }}
            position={part.basePos}
          >
            <mesh
              geometry={part.geometry}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPart(part.id);
              }}
            >
              <meshStandardMaterial
                color={displayColor}
                metalness={part.metalness}
                roughness={part.roughness}
                wireframe={wireframe}
                transparent={transparent}
                opacity={opacity}
                depthWrite={!transparent || (!ghostedCover && !ghostedByFocus)}
                side={halfCutCover ? THREE.DoubleSide : THREE.FrontSide}
                clippingPlanes={clippingPlanes}
              />
              {isSelected && <Edges scale={1.003} threshold={24} color="#0284C7" />}
            </mesh>
            {showLabels && !ghostedByFocus && !ghostedCover && (
              <Html
                position={[info ? (info.x0 + info.x1) / 2000 : 1.5, 0.72, 0]}
                center
                distanceFactor={4}
                zIndexRange={[10, 0]}
              >
                <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#F5F5F5] rounded-[2px]">
                  {part.id} {info?.spool ? `[${info.spool.toUpperCase()} Spool]` : ''}
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {/* Engine centerline shaft reference */}
      <Line
        points={[
          [-0.9, 0, 0],
          [5.0, 0, 0],
        ]}
        color="#0284C7"
        lineWidth={1.1}
        dashed
        dashSize={0.14}
        gapSize={0.07}
      />

      {/* Animated Gas-Path Thermal Tapered Streaks */}
      <instancedMesh
        ref={gasParticlesRef}
        args={[gasStreakGeom, undefined, GAS_PARTICLE_COUNT]}
        visible={false}
        raycast={() => null}
      >
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.86} depthWrite={false} />
      </instancedMesh>

      {/* Combustor Fuel Spray Ring & Start-Up Ignition Spark Particles */}
      <instancedMesh ref={f110SprayInstRef} args={[undefined, undefined, F110_SPRAY_COUNT]} visible={false}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.9} />
      </instancedMesh>

      {/* Volumetric GLSL Afterburner Exhaust Plume */}
      <group ref={abGroupRef} visible={false}>
        <mesh
          ref={abOuterRef}
          geometry={abOuterGeom}
          material={abOuterMat}
          rotation={[0, 0, -Math.PI / 2]}
          raycast={() => null}
        />
        <mesh
          ref={abInnerRef}
          geometry={abInnerGeom}
          material={abInnerMat}
          rotation={[0, 0, -Math.PI / 2]}
          raycast={() => null}
        />
      </group>
    </group>
  );
}
