import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame, useLoader } from '@react-three/fiber';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { Edges, Html, Line } from '@react-three/drei';
import type { EngineSystemFocus, RepoCadOverlay, VisualizationMode } from '@/stores/useAppStore';
import { useAppStore } from '@/stores/useAppStore';
import type {
  EngineCoverMode,
  EngineFocusIsolation,
  EngineSectionId,
  JetEngineDesignParams,
} from '@/modules/jet-engine/parametricEngine';
import { animationRuntime } from '../animationRuntime';

/**
 * Parametric Single-Spool / Modular Jet Turbine Educational & Conceptual Visualizer.
 * Supports true "Tanpa Cover (Bare Engine)", 180-deg half cutaway, section-by-section focus
 * (Bagian A..G), and real-time 3D geometry updates for length, diameter, hub/tip ratio,
 * compressor stages & blade counts, diffuser vanes, NGVs, turbine stages & blades, and nozzle.
 */

export interface SimpleEnginePartMeta {
  id: string;
  label: string;
  system: 'rotating' | 'casings' | 'fuel' | 'electrical' | 'core';
  section: Exclude<EngineSectionId, 'all'>;
  explodeOffset: [number, number, number];
  description: string;
}

export const SIMPLE_ENGINE_PARTS: Record<string, SimpleEnginePartMeta> = {
  mj_intake_bell: {
    id: 'mj_intake_bell',
    label: 'Bagian A: Intake Bellmouth Shroud',
    system: 'casings',
    section: 'sec_a_inlet_fan',
    explodeOffset: [-0.55, 0, 0],
    description: 'Smooth aerodynamic inlet lip guiding ambient air into Stage 1.',
  },
  mj_impeller: {
    id: 'mj_impeller',
    label: 'Bagian B: Parametric Compressor Rotor(s)',
    system: 'rotating',
    section: 'sec_b_compressor',
    explodeOffset: [-0.26, 0, 0],
    description: 'Parametric rotating compressor stages with live blade count and hub-to-tip ratio.',
  },
  mj_diffuser: {
    id: 'mj_diffuser',
    label: 'Bagian B: Diffuser Stator Vanes',
    system: 'core',
    section: 'sec_b_compressor',
    explodeOffset: [-0.1, 0.16, 0],
    description: 'Vaned radial/axial diffuser ring converting kinetic energy into static pressure.',
  },
  mj_outer_casing: {
    id: 'mj_outer_casing',
    label: 'Outer Cover / Casing Shell',
    system: 'casings',
    section: 'sec_c_combustor',
    explodeOffset: [0, 0.52, 0],
    description: 'Outer structural cover enclosing the core. Hidden completely in Tanpa Cover mode.',
  },
  mj_thermal_zone: {
    id: 'mj_thermal_zone',
    label: 'Bagian C: Conceptual Thermal Core Envelope',
    system: 'core',
    section: 'sec_c_combustor',
    explodeOffset: [0.08, 0, 0],
    description: 'Conceptual Brayton heat-addition envelope placeholder (no DIY combustor blueprints).',
  },
  mj_ngv_ring: {
    id: 'mj_ngv_ring',
    label: 'Bagian D: Turbine Nozzle Guide Vanes (NGV)',
    system: 'core',
    section: 'sec_d_turbine',
    explodeOffset: [0.24, 0.15, 0],
    description: 'Stationary stator ring accelerating and swirling gas onto the turbine rotor.',
  },
  mj_turbine_wheel: {
    id: 'mj_turbine_wheel',
    label: 'Bagian D: Parametric Turbine Rotor Stage(s)',
    system: 'rotating',
    section: 'sec_d_turbine',
    explodeOffset: [0.38, 0, 0],
    description: 'Axial turbine wheel(s) with live blade count governed by Zweifel loading limits.',
  },
  mj_shaft_bearings: {
    id: 'mj_shaft_bearings',
    label: 'Bagian E: Main Rotor Shaft & Bearings',
    system: 'rotating',
    section: 'sec_e_shaft_bearings',
    explodeOffset: [0, -0.22, 0],
    description:
      'Stepped rotor shaft, hybrid Si3N4 ceramic angular-contact bearings, central shaft tunnel, and radial body-support struts.',
  },
  mj_exhaust_cone: {
    id: 'mj_exhaust_cone',
    label: 'Bagian F: Convergent Exhaust Nozzle & Tailcone',
    system: 'casings',
    section: 'sec_f_nozzle',
    explodeOffset: [0.64, 0, 0],
    description: 'Convergent exhaust nozzle and tailcone sized by nozzle exit diameter.',
  },
  mj_elec_ecu: {
    id: 'mj_elec_ecu',
    label: 'Bagian G: Electrical System (ECU, 3S Pack, RPM/EGT)',
    system: 'electrical',
    section: 'sec_g_accessories',
    explodeOffset: [0, -0.44, 0.42],
    description: 'Electronic Control Unit, battery feed, optical/Hall RPM pickup, and EGT probe.',
  },
  mj_fuel_system: {
    id: 'mj_fuel_system',
    label: 'Bagian G: Annular Fuel Manifold & Supply Line',
    system: 'fuel',
    section: 'sec_g_accessories',
    explodeOffset: [0, -0.34, -0.26],
    description: 'Engine-mounted annular fuel manifold ring, customizable radial injector ports, metering valve, and 3D fuel feed tube.',
  },
};

export interface CurvedAirfoilBladeOptions {
  rHub: number;
  rTip: number;
  chord: number;
  thickness: number;
  camber: number;
  hubStaggerRad: number;
  tipStaggerRad: number;
  sweepTipRatio?: number;
  chordSegments?: number;
  spanSegments?: number;
}

/**
 * Generates a 3D cambered, twisted airfoil blade mesh along local +Z (from rHub to rTip)
 * whose outer tip vertices conform to a circular cylindrical arc (sqrt(y^2 + z^2) <= rTip).
 */
export function createCurvedAirfoilBladeGeometry(
  opts: CurvedAirfoilBladeOptions
): THREE.BufferGeometry {
  const rHub = Math.max(0.01, opts.rHub);
  const rTip = Math.max(rHub + 0.008, opts.rTip);
  const chord = Math.max(0.006, opts.chord);
  const thickness = Math.max(0.0015, opts.thickness);
  const sweepTip = opts.sweepTipRatio ?? 0.12;
  const chordSegments = opts.chordSegments ?? 6;
  const spanSegments = opts.spanSegments ?? 6;
  const cols = chordSegments + 1;

  const positions: number[] = [];
  const uvs: number[] = [];

  for (let si = 0; si <= spanSegments; si++) {
    const v = si / spanSegments;
    const chordV = chord * (1 - 0.14 * v);
    const beta = opts.hubStaggerRad + (opts.tipStaggerRad - opts.hubStaggerRad) * v;
    const cosB = Math.cos(beta);
    const sinB = Math.sin(beta);
    const sweepX = sweepTip * chord * v * v;

    for (let ci = 0; ci <= chordSegments; ci++) {
      const uNorm = ci / chordSegments;
      const u = uNorm - 0.5;
      const x0 = u * chordV;
      const camberY = opts.camber * chordV * (1 - 4 * u * u);
      const halfT =
        0.5 *
        thickness *
        Math.sqrt(Math.max(0.02, 1 - 4 * u * u)) *
        (1.12 - 0.45 * u);

      // Tip arc R(u, v) stays strictly inside the circular rTip envelope
      const R =
        rHub + (rTip - rHub) * v * (1 - 0.08 * (2 * u) * (2 * u) * v * v);

      for (const side of [1, -1] as const) {
        const yLocal = camberY + side * halfT;
        const xRot = x0 * cosB - yLocal * sinB + sweepX;
        const yRaw = x0 * sinB + yLocal * cosB;
        const yClamped = Math.sign(yRaw) * Math.min(Math.abs(yRaw), R * 0.92);
        const zArc = Math.sqrt(Math.max(1e-6, R * R - yClamped * yClamped));
        positions.push(xRot, yClamped, zArc);
        uvs.push(uNorm, v);
      }
    }
  }

  const indices: number[] = [];
  const upperIdx = (si: number, ci: number) => (si * cols + ci) * 2;
  const lowerIdx = (si: number, ci: number) => (si * cols + ci) * 2 + 1;

  // Upper & lower airfoil skins + leading/trailing edges
  for (let si = 0; si < spanSegments; si++) {
    for (let ci = 0; ci < chordSegments; ci++) {
      const u00 = upperIdx(si, ci);
      const u10 = upperIdx(si + 1, ci);
      const u01 = upperIdx(si, ci + 1);
      const u11 = upperIdx(si + 1, ci + 1);
      indices.push(u00, u10, u11, u00, u11, u01);

      const l00 = lowerIdx(si, ci);
      const l10 = lowerIdx(si + 1, ci);
      const l01 = lowerIdx(si, ci + 1);
      const l11 = lowerIdx(si + 1, ci + 1);
      indices.push(l00, l11, l10, l00, l01, l11);
    }

    // Leading edge seam (ci = 0) and trailing edge seam (ci = chordSegments)
    indices.push(
      upperIdx(si, 0),
      lowerIdx(si, 0),
      lowerIdx(si + 1, 0),
      upperIdx(si, 0),
      lowerIdx(si + 1, 0),
      upperIdx(si + 1, 0)
    );
    indices.push(
      upperIdx(si, chordSegments),
      upperIdx(si + 1, chordSegments),
      lowerIdx(si + 1, chordSegments),
      upperIdx(si, chordSegments),
      lowerIdx(si + 1, chordSegments),
      lowerIdx(si, chordSegments)
    );
  }

  // Tip cap (si = spanSegments) & root cap (si = 0)
  for (let ci = 0; ci < chordSegments; ci++) {
    indices.push(
      upperIdx(spanSegments, ci),
      upperIdx(spanSegments, ci + 1),
      lowerIdx(spanSegments, ci + 1),
      upperIdx(spanSegments, ci),
      lowerIdx(spanSegments, ci + 1),
      lowerIdx(spanSegments, ci)
    );
    indices.push(
      upperIdx(0, ci),
      lowerIdx(0, ci + 1),
      upperIdx(0, ci + 1),
      upperIdx(0, ci),
      lowerIdx(0, ci),
      lowerIdx(0, ci + 1)
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function uSpinPhase(t: number, spool: number): number {
  return t * (1 + spool * 3);
}

function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

interface SimpleMicroJetModelProps {
  jetParams: JetEngineDesignParams;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  showLabels: boolean;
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
  repoCadOverlay?: RepoCadOverlay;
}

const REPO_STL_PATHS: Record<Exclude<RepoCadOverlay, 'none'>, string> = {
  kj66_cutaway: '/models/repos/kj66_turbojet_cutaway.stl',
  kj66_full: '/models/repos/kj66_turbojet_full.stl',
  fuel_chamber: '/models/repos/kj66_fuel_chamber.stl',
};

function RepoCadOverlayMesh({
  mode,
  xFront,
  xEnd,
  rOuter,
  lScale,
}: {
  mode: Exclude<RepoCadOverlay, 'none'>;
  xFront: number;
  xEnd: number;
  rOuter: number;
  lScale: number;
}) {
  const url = REPO_STL_PATHS[mode];
  const rawGeo = useLoader(STLLoader, url);

  const engineGeo = useMemo(() => {
    rawGeo.computeBoundingBox();
    return rawGeo;
  }, [rawGeo]);

  const chamberInfo = useMemo(() => {
    if (mode !== 'fuel_chamber') return null;
    const g = rawGeo.clone();
    g.center();
    g.computeBoundingBox();
    const size = new THREE.Vector3();
    g.boundingBox?.getSize(size);
    let rot: [number, number, number] = [0, 0, 0];
    let yzMax = Math.max(size.y, size.z, 1);
    if (size.y > size.x && size.y >= size.z) {
      rot = [0, 0, Math.PI / 2];
      yzMax = Math.max(size.x, size.z, 1);
    } else if (size.z > size.x && size.z > size.y) {
      rot = [0, Math.PI / 2, 0];
      yzMax = Math.max(size.x, size.y, 1);
    }
    const uniformScale = (2 * rOuter * 0.72) / yzMax;
    return { g, rot, uniformScale };
  }, [mode, rawGeo, rOuter]);

  useEffect(() => {
    return () => {
      if (chamberInfo) chamberInfo.g.dispose();
    };
  }, [chamberInfo]);

  if (mode === 'fuel_chamber' && chamberInfo) {
    return (
      <mesh
        geometry={chamberInfo.g}
        position={[0.08 * lScale, 0, 0]}
        rotation={chamberInfo.rot}
        scale={[chamberInfo.uniformScale, chamberInfo.uniformScale, chamberInfo.uniformScale]}
        raycast={() => null}
      >
        <meshBasicMaterial color="#F2B84B" wireframe transparent opacity={0.35} depthWrite={false} />
      </mesh>
    );
  }

  const sx = (xEnd - xFront) / 234;
  const sy = rOuter / 55;
  return (
    <mesh geometry={engineGeo} position={[xFront, 0, 0]} scale={[sx, sy, sy]} raycast={() => null}>
      <meshBasicMaterial color="#F2B84B" wireframe transparent opacity={0.35} depthWrite={false} />
    </mesh>
  );
}

const FLOW_COUNT = 54;
const FUEL_SPRAY_COUNT = 64;
const ELEC_PULSE_COUNT = 8;

export function SimpleMicroJetModel({
  jetParams,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  showLabels,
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
  repoCadOverlay = 'none',
}: SimpleMicroJetModelProps) {
  const partRefs = useRef<Record<string, THREE.Group | null>>({});
  const rotorSpinRefs = useRef<Array<THREE.Group | null>>([]);
  const thermalMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const flowInstRef = useRef<THREE.InstancedMesh>(null);
  const fuelSprayInstRef = useRef<THREE.InstancedMesh>(null);
  const sprayConeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const sparkGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const elecPulseInstRef = useRef<THREE.InstancedMesh>(null);
  const plumeGroupRef = useRef<THREE.Group>(null);
  const plumeOuterRef = useRef<THREE.Mesh>(null);
  const plumeInnerRef = useRef<THREE.Mesh>(null);
  const uiSyncRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  // Live geometric proportions normalized to baseline (240 mm L, 110 mm outer D, 66 mm comp D, 56 mm nozzle D)
  const lScale = jetParams.engineLengthMm / 240;
  const rOuter = (jetParams.outerDiameterMm / 110) * 0.27;
  const rComp = (jetParams.compressorDiameterMm / 66) * 0.175;
  const rHub = Math.max(0.032, rComp * jetParams.hubTipRatio);
  const rNozzle = (jetParams.nozzleExitDiameterMm / 56) * 0.145;
  const rTurb = Math.max(0.09, (jetParams.turbineDiameterMm / 62) * 0.164);
  const rTurbHub = rTurb * 0.56;
  const rShaft = Math.max(0.012, (jetParams.shaftDiameterMm / 12) * 0.028);
  const tipClearScene = THREE.MathUtils.clamp((jetParams.tipClearanceMm / 66) * 0.175, 0.001, 0.018);
  const bearingHalfSpan = (jetParams.bearingSpanMm / 260) * 0.48 * lScale;
  const intakeLen = Math.max(0.08, jetParams.intakeLengthMm / 240);
  const coverWallR = Math.max(0.004, (jetParams.coverThicknessMm / 2.0) * 0.009);
  const bladeChordScale = Math.max(0.4, jetParams.bladeChordMm / 14);
  const bladeThickVal = Math.max(0.0025, (jetParams.bladeThicknessMm / 1.8) * 0.006);
  const bladePitchRad = (jetParams.bladePitchDeg * Math.PI) / 180;

  const halfCutClipPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);

  const flowSeeds = useMemo(
    () =>
      Array.from({ length: FLOW_COUNT }, (_, i) => ({
        phase: (i / FLOW_COUNT) % 1,
        angle: (i * 2.39996) % (Math.PI * 2),
        rFrac: 0.3 + ((i * 29) % 60) / 100,
      })),
    []
  );

  useFrame((state, delta) => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const dt = Math.min(0.05, delta);
    const t = state.clock.elapsedTime;

    if (assemblyPlaying) {
      const dir = assemblyDirection === 'disassemble' ? 1 : -1;
      const next = animationRuntime.assemblyProgress + dir * dt * 0.24 * assemblySpeed;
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

    const targetSpool = engineRunning ? Math.max(0.15, engineThrottlePct / 100) : 0;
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
      Math.min(1, dt * (engineRunning ? 2.5 : 1.6))
    );
    if (!engineRunning && animationRuntime.spool < 0.004) animationRuntime.spool = 0;

    const spool = animationRuntime.spool;
    const isStartSparkActive =
      engineRunning && (animationRuntime.startSparkTimer > 0 || (spool > 0.01 && spool < 0.82));
    const k = ease(animationRuntime.assemblyProgress);

    for (const meta of Object.values(SIMPLE_ENGINE_PARTS)) {
      const grp = partRefs.current[meta.id];
      if (!grp) continue;
      grp.position.set(
        meta.explodeOffset[0] * lScale * k,
        meta.explodeOffset[1] * k,
        meta.explodeOffset[2] * k
      );
    }

    if (spool > 0.005) {
      const rpmRatio = jetParams.designRpm / 117000;
      const spinDelta = dt * (5 + spool * 40 * rpmRatio);
      for (const r of rotorSpinRefs.current) {
        if (r) r.rotation.x += spinDelta;
      }
    }

    if (thermalMatRef.current) {
      const tempFactor = Math.min(1.5, Math.max(0.6, (jetParams.turbineInletTempK - 700) / 500));
      thermalMatRef.current.emissive.set('#FF5500');
      thermalMatRef.current.emissiveIntensity = spool > 0.05 ? (0.3 + spool * 1.3) * tempFactor : 0;
    }

    const showFlow = windEnabled || spool > 0.02;
    if (flowInstRef.current) {
      flowInstRef.current.visible = showFlow;
      if (showFlow) {
        const spd = 0.4 + spool * 1.2 + (windEnabled ? 0.35 : 0);
        for (let i = 0; i < FLOW_COUNT; i++) {
          const s = flowSeeds[i];
          const u = (s.phase + t * spd) % 1;
          const x = (-0.95 + u * 2.25) * lScale;
          const r = (u < 0.28 ? rComp * 0.85 : u < 0.72 ? rOuter * 0.82 : rNozzle * 0.9) * s.rFrac;
          const ang = s.angle + u * 3.8;
          dummy.position.set(x, Math.sin(ang) * r, Math.cos(ang) * r);
          dummy.scale.set(0.08 + spool * 0.06, 0.009, 0.009);
          dummy.updateMatrix();
          flowInstRef.current.setMatrixAt(i, dummy.matrix);
          if (u < 0.35) colorObj.set('#0284C7');
          else if (u < 0.55) colorObj.set('#0EA5E9');
          else colorObj.set(spool > 0.05 ? '#F97316' : '#0369A1');
          flowInstRef.current.setColorAt(i, colorObj);
        }
        flowInstRef.current.instanceMatrix.needsUpdate = true;
        if (flowInstRef.current.instanceColor) flowInstRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (plumeGroupRef.current) {
      const showPlume = spool > 0.05 && (engineSectionFocus === 'all' || engineSectionFocus === 'sec_f_nozzle');
      plumeGroupRef.current.visible = showPlume;
      plumeGroupRef.current.position.set((0.76 + 0.64 * k) * lScale, 0, 0);
      if (showPlume && plumeOuterRef.current && plumeInnerRef.current) {
        const fl = 0.94 + 0.06 * Math.sin(t * 55);
        const l1 = (0.28 + 0.8 * spool) * fl;
        const l2 = (0.16 + 0.52 * spool) * fl;
        const nozRadScale = rNozzle / 0.145;
        plumeOuterRef.current.scale.set((0.8 + spool * 0.25) * nozRadScale, l1, (0.8 + spool * 0.25) * nozRadScale);
        plumeOuterRef.current.position.x = l1 * 0.5;
        plumeInnerRef.current.scale.set((0.5 + spool * 0.2) * nozRadScale, l2, (0.5 + spool * 0.2) * nozRadScale);
        plumeInnerRef.current.position.x = l2 * 0.48;
      }
    }

    // Animated Fuel Injection Spray ("Animasi Fuel Saat Tembak")
    const showFuelSpray = spool > 0.02 && pFuel.visible;
    for (let idx = 0; idx < sprayConeRefs.current.length; idx++) {
      const cone = sprayConeRefs.current[idx];
      if (!cone) continue;
      cone.visible = showFuelSpray;
      if (showFuelSpray) {
        const pulse = 0.86 + 0.16 * Math.sin(t * 42 + idx * 1.1);
        const lenScale = (0.45 + spool * 0.95) * pulse;
        const spreadScale = (0.6 + spool * 0.65) * pulse;
        cone.scale.set(spreadScale, lenScale, spreadScale);
      }
    }

    if (fuelSprayInstRef.current) {
      fuelSprayInstRef.current.visible = showFuelSpray;
      if (showFuelSpray) {
        const injCount = Math.max(1, jetParams.fuelInjectorCount);
        const spraySpd = 0.9 + spool * 2.1;
        const rCoreTip = rOuter * 0.72;
        for (let i = 0; i < FUEL_SPRAY_COUNT; i++) {
          if (i < 12) {
            // Slugs pulsing inside custom curved 3D fuel supply tube toward manifold ring
            const u = ((i / 12) + t * (0.7 + spool * 1.3)) % 1;
            const pt = fuelTubeCurve.getPointAt(u);
            dummy.position.copy(pt);
            const dropR = fuelTubeR * 1.35;
            dummy.scale.set(dropR * 1.4, dropR, dropR);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            fuelSprayInstRef.current.setMatrixAt(i, dummy.matrix);
            colorObj.set('#F59E0B');
            fuelSprayInstRef.current.setColorAt(i, colorObj);
          } else {
            // Atomized fuel spray shooting from every custom radial injector port into core combustor
            const j = i - 12;
            const injIdx = j % injCount;
            const baseAng = (injIdx / injCount) * Math.PI * 2;
            const phase = ((j / 52) * 3.7 + t * spraySpd) % 1;
            const coneSpread = (0.015 + phase * 0.065 * (0.5 + spool)) * (Math.sin(j * 4.1) * 0.85);
            const angJitter = baseAng + Math.cos(j * 3.3 + uSpinPhase(t, spool)) * 0.07 * phase;
            const x = (-0.085 + phase * (0.18 + 0.16 * spool)) * lScale;
            const r = Math.max(rHub * 0.8, rCoreTip * (1 - phase * 0.34) + coneSpread);
            dummy.position.set(x, Math.sin(angJitter) * r, Math.cos(angJitter) * r);
            const dropletSize = (0.0085 + fuelTubeR * 0.35) * (1 - phase * 0.45);
            dummy.scale.set(dropletSize * (1.8 + spool * 1.2), dropletSize, dropletSize);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            fuelSprayInstRef.current.setMatrixAt(i, dummy.matrix);
            if (phase < 0.28) colorObj.set('#FBBF24');
            else if (phase < 0.65) colorObj.set('#F97316');
            else colorObj.set('#38BDF8');
            fuelSprayInstRef.current.setColorAt(i, colorObj);
          }
        }
        fuelSprayInstRef.current.instanceMatrix.needsUpdate = true;
        if (fuelSprayInstRef.current.instanceColor) {
          fuelSprayInstRef.current.instanceColor.needsUpdate = true;
        }
      }
    }

    // Electrical Start Ignition Spark & Starter Current Pulses ("Efek Listrik Saat Start")
    const sparkFlicker = Math.sin(t * 78) > -0.25;
    for (let idx = 0; idx < sparkGroupRefs.current.length; idx++) {
      const grp = sparkGroupRefs.current[idx];
      if (!grp) continue;
      grp.visible = isStartSparkActive && sparkFlicker;
      if (isStartSparkActive) {
        const sPulse = 0.78 + 0.52 * Math.abs(Math.sin(t * 64 + idx * 1.9));
        grp.scale.setScalar(sPulse);
        grp.rotation.x = t * 14 + idx;
        grp.rotation.z = t * 11;
      }
    }

    if (elecPulseInstRef.current) {
      const showElecPulses = isStartSparkActive && (pElec.visible || engineSectionFocus === 'all');
      elecPulseInstRef.current.visible = showElecPulses;
      if (showElecPulses) {
        for (let i = 0; i < ELEC_PULSE_COUNT; i++) {
          const u = ((i / ELEC_PULSE_COUNT) + t * 2.4) % 1;
          const xStart = -0.22 * lScale;
          const xEnd = i % 2 === 0 ? -0.38 * lScale : -0.06 * lScale;
          const yStart = -rOuter * 1.08;
          const yEnd = i % 2 === 0 ? -rComp * 0.92 : -rOuter * 0.76;
          const zStart = 0.14;
          const zEnd = i % 2 === 0 ? 0.06 : 0.0;
          dummy.position.set(
            THREE.MathUtils.lerp(xStart, xEnd, u),
            THREE.MathUtils.lerp(yStart, yEnd, u),
            THREE.MathUtils.lerp(zStart, zEnd, u)
          );
          dummy.scale.setScalar(0.015);
          dummy.updateMatrix();
          elecPulseInstRef.current.setMatrixAt(i, dummy.matrix);
          colorObj.set(i % 2 === 0 ? '#00D9FF' : '#E0F2FE');
          elecPulseInstRef.current.setColorAt(i, colorObj);
        }
        elecPulseInstRef.current.instanceMatrix.needsUpdate = true;
        if (elecPulseInstRef.current.instanceColor) {
          elecPulseInstRef.current.instanceColor.needsUpdate = true;
        }
      }
    }
  });

  const evalPart = (id: string) => {
    const meta = SIMPLE_ENGINE_PARTS[id];
    const isSelected = selectedPartId === id;
    const isCover = id === 'mj_outer_casing' || id === 'mj_intake_bell';

    // Cover visibility rule: in 'no_cover', hide outer covers completely unless Bagian A/C explicitly focused
    const hiddenByNoCover = isCover && engineCoverMode === 'no_cover' && engineSectionFocus === 'all';
    const sectionMismatch =
      engineSectionFocus !== 'all' &&
      !(
        meta.section === engineSectionFocus ||
        (engineSectionFocus === 'sec_a_inlet_fan' && id === 'mj_impeller')
      );
    const systemMismatch = engineSystemFocus !== 'all' && meta.system !== engineSystemFocus;

    const hiddenByFocus =
      (sectionMismatch || systemMismatch) && engineFocusIsolation === 'isolate_only' && !isSelected;
    const ghostedByFocus =
      (sectionMismatch || systemMismatch) && engineFocusIsolation === 'ghost_context' && !isSelected;

    const hiddenByAccessoryMode =
      (id === 'mj_elec_ecu' &&
        jetParams.accessoryMode !== 'fuel_and_ecu' &&
        !isSelected) ||
      (id === 'mj_fuel_system' &&
        jetParams.accessoryMode === 'bare_core' &&
        engineSectionFocus !== 'sec_g_accessories' &&
        !isSelected);

    const visible = !hiddenByNoCover && !hiddenByFocus && !hiddenByAccessoryMode;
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
    else if (ghostedCover) opacity = 0.14;
    else if (visualizationMode === 'xray') opacity = 0.35;
    else if (visualizationMode === 'transparent') opacity = 0.55;

    return {
      meta,
      isSelected,
      visible,
      halfCutCover,
      wireframe,
      transparent,
      opacity,
      clippingPlanes: halfCutCover ? [halfCutClipPlane] : [],
    };
  };

  const renderLabel = (id: string, pos: [number, number, number]) => {
    const p = evalPart(id);
    if (!p.visible || (!showLabels && !p.isSelected) || p.opacity < 0.2) return null;
    return (
      <Html position={pos} center distanceFactor={2.6}>
        <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-[10px] font-mono-num text-[#F5F5F5] rounded-[2px]">
          {p.meta.label}
        </div>
      </Html>
    );
  };

  const handlePartClick = (
    id: string,
    e: ThreeEvent<MouseEvent>,
    opts?: { isCover?: boolean; isThermalShell?: boolean }
  ) => {
    const p = evalPart(id);
    if (!p.visible || p.opacity < 0.25) return;
    if (opts?.isCover && p.halfCutCover && e.point.z > -0.01) return;
    if (
      opts?.isThermalShell &&
      engineCoverMode !== 'full_cover' &&
      Math.hypot(e.point.y, e.point.z) < rShaft * 2.2
    ) {
      return;
    }
    e.stopPropagation();
    onSelectPart(id);
  };

  const pIntake = evalPart('mj_intake_bell');
  const pCasing = evalPart('mj_outer_casing');
  const pImpeller = evalPart('mj_impeller');
  const pDiffuser = evalPart('mj_diffuser');
  const pShaft = evalPart('mj_shaft_bearings');
  const pThermal = evalPart('mj_thermal_zone');
  const pNgv = evalPart('mj_ngv_ring');
  const pTurbine = evalPart('mj_turbine_wheel');
  const pNozzle = evalPart('mj_exhaust_cone');
  const pElec = evalPart('mj_elec_ecu');
  const pFuel = evalPart('mj_fuel_system');

  // Multi-stage compressor & turbine axial station arrays
  const compStagePositions = useMemo(() => {
    const n = Math.max(1, jetParams.compressorStages);
    if (n === 1) return [-0.39 * lScale];
    const xStart = -0.48 * lScale;
    const xEnd = -0.22 * lScale;
    return Array.from({ length: n }, (_, i) => xStart + ((xEnd - xStart) * i) / (n - 1));
  }, [jetParams.compressorStages, lScale]);

  const compInterStatorPositions = useMemo(() => {
    const res: number[] = [];
    for (let i = 0; i < compStagePositions.length - 1; i++) {
      res.push((compStagePositions[i] + compStagePositions[i + 1]) * 0.5);
    }
    return res;
  }, [compStagePositions]);

  const turbStagePositions = useMemo(() => {
    const n = Math.max(1, jetParams.turbineStages);
    if (n === 1) return [0.42 * lScale];
    const xStart = 0.34 * lScale;
    const xEnd = 0.5 * lScale;
    return Array.from({ length: n }, (_, i) => xStart + ((xEnd - xStart) * i) / (n - 1));
  }, [jetParams.turbineStages, lScale]);

  const compBladeChord =
    Math.max(
      0.018,
      0.085 /
        (Math.pow(Math.max(1, jetParams.compressorStages), 0.35) *
          Math.max(0.75, jetParams.compressorBladeCount / 14))
    ) * lScale;
  const turbBladeChord =
    Math.max(0.016, 0.048 / Math.max(0.85, jetParams.turbineBladeCount / 22)) * lScale;
  const fuelTubeR = Math.max(0.007, (jetParams.fuelLineDiameterMm / 4) * 0.011);

  const fuelTubeCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.42 * lScale, -rOuter * 1.12, -0.24),
        new THREE.Vector3(-0.24 * lScale, -rOuter * 1.08, -0.14),
        new THREE.Vector3(-0.16 * lScale, -rOuter * 0.96, -0.07),
        new THREE.Vector3(-0.11 * lScale, -rOuter * 0.84, 0),
      ]),
    [lScale, rOuter]
  );

  const fuelTubeGeometry = useMemo(
    () => new THREE.TubeGeometry(fuelTubeCurve, 24, fuelTubeR, 10, false),
    [fuelTubeCurve, fuelTubeR]
  );

  const compBladeGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rHub * 0.94,
        rTip: Math.max(rHub + 0.012, rComp - tipClearScene),
        chord: compBladeChord * bladeChordScale,
        thickness: bladeThickVal,
        camber: 0.14,
        hubStaggerRad: bladePitchRad * 0.62,
        tipStaggerRad: bladePitchRad * 1.15,
        sweepTipRatio: 0.14,
      }),
    [rHub, rComp, tipClearScene, compBladeChord, bladeChordScale, bladeThickVal, bladePitchRad]
  );

  const interStatorVaneGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rHub * 0.98,
        rTip: rComp * 1.02,
        chord: 0.026 * lScale * bladeChordScale,
        thickness: bladeThickVal * 0.85,
        camber: -0.15,
        hubStaggerRad: -0.34,
        tipStaggerRad: -0.44,
        sweepTipRatio: -0.05,
      }),
    [rHub, rComp, lScale, bladeChordScale, bladeThickVal]
  );

  const diffuserVaneGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: Math.max(rHub, rComp * 0.62),
        rTip: rComp * 1.08,
        chord: 0.044 * lScale * bladeChordScale,
        thickness: bladeThickVal * 1.05,
        camber: -0.18,
        hubStaggerRad: -0.42,
        tipStaggerRad: -0.52,
        sweepTipRatio: -0.06,
      }),
    [rHub, rComp, lScale, bladeChordScale, bladeThickVal]
  );

  const ngvVaneGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rTurbHub * 0.96,
        rTip: rTurb * 1.0,
        chord: 0.034 * lScale * bladeChordScale,
        thickness: bladeThickVal * 0.92,
        camber: -0.22,
        hubStaggerRad: -0.52,
        tipStaggerRad: -0.62,
        sweepTipRatio: -0.04,
      }),
    [rTurbHub, rTurb, lScale, bladeChordScale, bladeThickVal]
  );

  const turbBladeGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rTurbHub * 0.94,
        rTip: Math.max(rTurbHub + 0.012, rTurb - tipClearScene),
        chord: turbBladeChord * bladeChordScale,
        thickness: bladeThickVal,
        camber: 0.24,
        hubStaggerRad: bladePitchRad * 0.7,
        tipStaggerRad: bladePitchRad * 1.08,
        sweepTipRatio: 0.08,
      }),
    [rTurbHub, rTurb, tipClearScene, turbBladeChord, bladeChordScale, bladeThickVal, bladePitchRad]
  );

  return (
    <group>
      {/* 1. Bagian A: Intake Bellmouth Shroud */}
      <group
        visible={pIntake.visible}
        ref={(el) => {
          partRefs.current.mj_intake_bell = el;
        }}
      >
        <mesh
          position={[(-0.5 - intakeLen * 0.5) * lScale, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          onClick={(e) => handlePartClick('mj_intake_bell', e, { isCover: true })}
        >
          <cylinderGeometry args={[rComp * 1.18, rOuter, intakeLen * lScale, 32, 1, true]} />
          <meshStandardMaterial
            color={pIntake.isSelected ? '#00D9FF' : '#475569'}
            metalness={0.65}
            roughness={0.35}
            side={THREE.DoubleSide}
            wireframe={pIntake.wireframe}
            transparent={pIntake.transparent}
            opacity={pIntake.opacity}
            clippingPlanes={pIntake.clippingPlanes}
          />
          {pIntake.isSelected && <Edges color="#0284C7" />}
        </mesh>
        {renderLabel('mj_intake_bell', [-0.6 * lScale, rOuter + 0.08, 0])}
      </group>

      {/* 2. Outer Cover / Casing Shell (hidden in Tanpa Cover mode) */}
      <group
        visible={pCasing.visible}
        ref={(el) => {
          partRefs.current.mj_outer_casing = el;
        }}
      >
        <mesh
          position={[0.02 * lScale, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          onClick={(e) => handlePartClick('mj_outer_casing', e, { isCover: true })}
        >
          <cylinderGeometry args={[rOuter, rOuter, 1.04 * lScale, 36, 1, true]} />
          <meshStandardMaterial
            color={pCasing.isSelected ? '#00D9FF' : '#64748B'}
            metalness={0.7}
            roughness={0.35}
            side={THREE.DoubleSide}
            wireframe={pCasing.wireframe}
            transparent={pCasing.transparent}
            opacity={pCasing.opacity}
            clippingPlanes={pCasing.clippingPlanes}
          />
          {pCasing.isSelected && <Edges color="#0284C7" />}
        </mesh>
        {/* Front & Rear Cover Wall Thickness Structural Flanges */}
        {[-0.5 * lScale, 0.54 * lScale].map((fx) => (
          <mesh key={fx} position={[fx, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[rOuter, coverWallR, 10, 36]} />
            <meshStandardMaterial
              color={pCasing.isSelected ? '#00D9FF' : '#475569'}
              metalness={0.78}
              roughness={0.3}
              transparent={pCasing.transparent}
              opacity={pCasing.opacity}
              clippingPlanes={pCasing.clippingPlanes}
            />
          </mesh>
        ))}
        {renderLabel('mj_outer_casing', [0.02 * lScale, rOuter + 0.09, 0])}
      </group>

      {/* 3. Bagian B: Parametric Multi-Stage Compressor Rotor(s) with Live Blade Count & Hub-Tip Ratio */}
      <group
        visible={pImpeller.visible}
        ref={(el) => {
          partRefs.current.mj_impeller = el;
        }}
      >
        <group
          ref={(el) => {
            rotorSpinRefs.current[0] = el;
          }}
          position={[0, 0, 0]}
          onClick={(e) => handlePartClick('mj_impeller', e)}
        >
          {compStagePositions.map((stageX, sIdx) => {
            const stageScale = 1 - sIdx * 0.045;
            const discWidth = Math.max(0.032, compBladeChord * 1.15);
            return (
              <group key={sIdx} position={[stageX, 0, 0]} scale={[1, stageScale, stageScale]}>
                {/* Transparent Annular Pick-Disc so clicking between blades selects compressor cleanly */}
                <mesh
                  rotation={[0, 0, Math.PI / 2]}
                  raycast={pImpeller.visible && pImpeller.opacity >= 0.25 ? undefined : () => null}
                >
                  <cylinderGeometry args={[rComp, rComp, Math.max(0.04, compBladeChord * 0.9), 24]} />
                  <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                </mesh>
                {/* Forward Conical Spinner Bullet on Stage 0 */}
                {sIdx === 0 && (
                  <mesh position={[-discWidth * 0.85, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <coneGeometry args={[rHub * 0.96, 0.095 * lScale, 24]} />
                    <meshStandardMaterial
                      color={pImpeller.isSelected ? '#00D9FF' : '#475569'}
                      metalness={0.88}
                      roughness={0.24}
                      wireframe={pImpeller.wireframe}
                      transparent={pImpeller.transparent}
                      opacity={pImpeller.opacity}
                    />
                  </mesh>
                )}
                {/* Individual Stage Rotor Disc Drum */}
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rHub, rHub, discWidth, 24]} />
                  <meshStandardMaterial
                    color={pImpeller.isSelected ? '#00D9FF' : '#64748B'}
                    metalness={0.86}
                    roughness={0.25}
                    wireframe={pImpeller.wireframe}
                    transparent={pImpeller.transparent}
                    opacity={pImpeller.opacity}
                  />
                </mesh>
                <mesh rotation={[0, Math.PI / 2, 0]}>
                  <torusGeometry args={[rHub * 0.98, 0.008, 8, 24]} />
                  <meshStandardMaterial
                    color={pImpeller.isSelected ? '#00D9FF' : '#94A3B8'}
                    metalness={0.88}
                    roughness={0.22}
                    transparent={pImpeller.transparent}
                    opacity={pImpeller.opacity}
                  />
                </mesh>
                {/* Outer Circular Rotor Tip Shroud Ring */}
                <mesh rotation={[0, Math.PI / 2, 0]}>
                  <torusGeometry args={[rComp, 0.0045, 8, 36]} />
                  <meshStandardMaterial
                    color={pImpeller.isSelected ? '#00D9FF' : '#94A3B8'}
                    metalness={0.85}
                    roughness={0.28}
                    wireframe={pImpeller.wireframe}
                    transparent={pImpeller.transparent}
                    opacity={pImpeller.opacity}
                  />
                </mesh>
                {/* Live Parametric Curved Airfoil Compressor Blades */}
                {Array.from({ length: jetParams.compressorBladeCount }, (_, bIdx) => {
                  const ang = (bIdx / jetParams.compressorBladeCount) * Math.PI * 2 + sIdx * 0.14;
                  return (
                    <group key={bIdx} rotation={[-ang, 0, 0]}>
                      <mesh geometry={compBladeGeo}>
                        <meshStandardMaterial
                          color={pImpeller.isSelected ? '#00D9FF' : sIdx % 2 === 0 ? '#CBD5E1' : '#94A3B8'}
                          metalness={0.88}
                          roughness={0.22}
                          side={THREE.DoubleSide}
                          wireframe={pImpeller.wireframe}
                          transparent={pImpeller.transparent}
                          opacity={pImpeller.opacity}
                        />
                      </mesh>
                    </group>
                  );
                })}
              </group>
            );
          })}
        </group>
        {renderLabel('mj_impeller', [-0.36 * lScale, rComp + 0.09, 0])}
      </group>

      {/* 4. Bagian B: Inter-Stage Stators & Parametric Diffuser Stator Vanes */}
      <group
        visible={pDiffuser.visible}
        ref={(el) => {
          partRefs.current.mj_diffuser = el;
        }}
      >
        <group
          onClick={(e) => handlePartClick('mj_diffuser', e)}
        >
          {/* Inter-stage compressor stator vane rings between rotor discs */}
          {compInterStatorPositions.map((statorX, idx) => (
            <group key={idx} position={[statorX, 0, 0]} scale={[1, 1 - idx * 0.04, 1 - idx * 0.04]}>
              <mesh
                rotation={[0, 0, Math.PI / 2]}
                raycast={pDiffuser.visible && pDiffuser.opacity >= 0.25 ? undefined : () => null}
              >
                <cylinderGeometry args={[rComp * 1.04, rComp * 1.04, 0.03 * lScale, 24]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              <mesh rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[rComp * 1.03, 0.009, 10, 32]} />
                <meshStandardMaterial
                  color={pDiffuser.isSelected ? '#00D9FF' : '#475569'}
                  metalness={0.75}
                  roughness={0.35}
                  transparent={pDiffuser.transparent}
                  opacity={pDiffuser.opacity}
                />
              </mesh>
              {Array.from({ length: jetParams.diffuserVaneCount }, (_, vIdx) => {
                const ang = (vIdx / jetParams.diffuserVaneCount) * Math.PI * 2;
                return (
                  <group key={vIdx} rotation={[-ang, 0, 0]}>
                    <mesh geometry={interStatorVaneGeo}>
                      <meshStandardMaterial
                        color={pDiffuser.isSelected ? '#00D9FF' : '#334155'}
                        metalness={0.76}
                        roughness={0.32}
                        side={THREE.DoubleSide}
                        wireframe={pDiffuser.wireframe}
                        transparent={pDiffuser.transparent}
                        opacity={pDiffuser.opacity}
                      />
                    </mesh>
                  </group>
                );
              })}
            </group>
          ))}

          {/* Main Rear Diffuser Ring */}
          <group position={[(compStagePositions[compStagePositions.length - 1] ?? -0.24 * lScale) + 0.075 * lScale, 0, 0]}>
            <mesh
              rotation={[0, 0, Math.PI / 2]}
              raycast={pDiffuser.visible && pDiffuser.opacity >= 0.25 ? undefined : () => null}
            >
              <cylinderGeometry args={[rComp * 1.1, rComp * 1.1, 0.045 * lScale, 24]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rComp * 1.09, 0.015, 12, 36]} />
              <meshStandardMaterial
                color={pDiffuser.isSelected ? '#00D9FF' : '#475569'}
                metalness={0.72}
                roughness={0.38}
                wireframe={pDiffuser.wireframe}
                transparent={pDiffuser.transparent}
                opacity={pDiffuser.opacity}
              />
            </mesh>
            {Array.from({ length: jetParams.diffuserVaneCount }, (_, vIdx) => {
              const ang = (vIdx / jetParams.diffuserVaneCount) * Math.PI * 2;
              return (
                <group key={vIdx} rotation={[-ang, 0, 0]}>
                  <mesh geometry={diffuserVaneGeo}>
                    <meshStandardMaterial
                      color={pDiffuser.isSelected ? '#00D9FF' : '#334155'}
                      metalness={0.75}
                      roughness={0.32}
                      side={THREE.DoubleSide}
                      wireframe={pDiffuser.wireframe}
                      transparent={pDiffuser.transparent}
                      opacity={pDiffuser.opacity}
                    />
                  </mesh>
                </group>
              );
            })}
          </group>
        </group>
        {renderLabel('mj_diffuser', [-0.22 * lScale, rComp + 0.14, 0])}
      </group>

      {/* 5. Bagian E: Main Rotor Shaft, Hybrid Ceramic Bearings, Tunnel & Body-Support Struts */}
      <group
        visible={pShaft.visible}
        ref={(el) => {
          partRefs.current.mj_shaft_bearings = el;
        }}
      >
        {(() => {
          const bearingOuterDiaMm =
            jetParams.shaftDiameterMm <= 8
              ? 22
              : jetParams.shaftDiameterMm <= 10
                ? 26
                : jetParams.shaftDiameterMm <= 12
                  ? 28
                  : jetParams.shaftDiameterMm <= 15
                    ? 32
                    : 42;
          const rBrgOuter = Math.max(rShaft * 1.65, (bearingOuterDiaMm / 110) * 0.27);
          const rInnerRace = rShaft * 1.24;
          const rPitch = 0.5 * (rInnerRace + rBrgOuter);
          const ballR = Math.max(0.0045, (rBrgOuter - rInnerRace) * 0.34);
          const rTunnel = Math.min(rOuter * 0.52, rBrgOuter + 0.015);
          const rBodyMount = rOuter * 0.96;
          const strutLen = Math.max(0.02, rBodyMount - rTunnel);
          const strutMidR = rTunnel + strutLen * 0.5;
          const tunnelLen = Math.max(0.12, bearingHalfSpan * 2 + 0.055 * lScale);

          return (
            <>
              {/* Rotating Shaft, Lock Nuts, Bearing Inner Races & Ceramic Balls */}
              <group
                ref={(el) => {
                  rotorSpinRefs.current[1] = el;
                }}
                onClick={(e) => handlePartClick('mj_shaft_bearings', e)}
              >
                <mesh position={[-0.02 * lScale, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rShaft, rShaft, 0.94 * lScale, 20]} />
                  <meshStandardMaterial
                    color={pShaft.isSelected ? '#00D9FF' : '#94A3B8'}
                    metalness={0.9}
                    roughness={0.2}
                    wireframe={pShaft.wireframe}
                    transparent={pShaft.transparent}
                    opacity={pShaft.opacity}
                  />
                </mesh>
                {/* Front & Rear Shaft Lock Nuts */}
                {[-0.47 * lScale, 0.49 * lScale].map((nx) => (
                  <mesh key={nx} position={[nx, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rShaft * 1.35, rShaft * 1.35, 0.032 * lScale, 6]} />
                    <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
                  </mesh>
                ))}
                {/* Inner Bearing Races + 8 Ceramic Si3N4 Balls per Bearing */}
                {[-bearingHalfSpan, bearingHalfSpan].map((bx) => (
                  <group key={bx} position={[bx, 0, 0]}>
                    <mesh rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rInnerRace, rInnerRace, 0.038 * lScale, 20]} />
                      <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.2} />
                    </mesh>
                    {Array.from({ length: 8 }, (_, bi) => {
                      const bang = (bi / 8) * Math.PI * 2;
                      return (
                        <mesh
                          key={bi}
                          position={[0, Math.sin(bang) * rPitch, Math.cos(bang) * rPitch]}
                        >
                          <sphereGeometry args={[ballR, 10, 10]} />
                          <meshStandardMaterial color="#1E293B" metalness={0.45} roughness={0.12} />
                        </mesh>
                      );
                    })}
                  </group>
                ))}
              </group>

              {/* Stationary Bearing Tunnel, Carriers, Preload Spring & 5-Strut Body Mounts */}
              <group onClick={(e) => handlePartClick('mj_shaft_bearings', e)}>
                {/* Central Bearing Tunnel (TU-01) */}
                <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rTunnel, rTunnel, tunnelLen, 28, 1, true]} />
                  <meshStandardMaterial
                    color={pShaft.isSelected ? '#00D9FF' : '#475569'}
                    metalness={0.72}
                    roughness={0.38}
                    side={THREE.DoubleSide}
                    wireframe={pShaft.wireframe}
                    transparent={pShaft.transparent}
                    opacity={pShaft.opacity}
                  />
                </mesh>

                {/* Rear Preload Wave-Spring Collar */}
                <mesh position={[bearingHalfSpan - 0.032 * lScale, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                  <torusGeometry args={[rBrgOuter * 0.96, 0.005, 8, 24]} />
                  <meshStandardMaterial color="#D97706" metalness={0.8} roughness={0.25} />
                </mesh>

                {/* Front & Rear Bearing Outer Carriers + Outer Body-Support Rings + 5 Radial Struts */}
                {[-bearingHalfSpan, bearingHalfSpan].map((bx) => (
                  <group key={bx} position={[bx, 0, 0]}>
                    {/* Bearing Carrier Housing Ring */}
                    <mesh rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rTunnel * 1.06, rTunnel * 1.06, 0.052 * lScale, 24]} />
                      <meshStandardMaterial
                        color={pShaft.isSelected ? '#00D9FF' : '#334155'}
                        metalness={0.78}
                        roughness={0.32}
                        wireframe={pShaft.wireframe}
                        transparent={pShaft.transparent}
                        opacity={pShaft.opacity}
                      />
                    </mesh>
                    {/* Stationary Outer Body Mounting Ring */}
                    <mesh rotation={[0, Math.PI / 2, 0]}>
                      <torusGeometry args={[rBodyMount, 0.011, 10, 32]} />
                      <meshStandardMaterial
                        color={pShaft.isSelected ? '#00D9FF' : '#475569'}
                        metalness={0.74}
                        roughness={0.35}
                        transparent={pShaft.transparent}
                        opacity={pShaft.opacity}
                      />
                    </mesh>
                    {/* 5 Radial Support Struts Anchoring Bearing Tunnel to Outer Engine Body */}
                    {Array.from({ length: 5 }, (_, si) => {
                      const sang = (si / 5) * Math.PI * 2 + (bx > 0 ? 0.31 : 0);
                      return (
                        <group key={si} rotation={[-sang, 0, 0]}>
                          <mesh position={[0, strutMidR, 0]}>
                            <cylinderGeometry args={[0.011, 0.013, strutLen, 8]} />
                            <meshStandardMaterial
                              color={pShaft.isSelected ? '#00D9FF' : '#64748B'}
                              metalness={0.78}
                              roughness={0.3}
                              transparent={pShaft.transparent}
                              opacity={pShaft.opacity}
                            />
                          </mesh>
                        </group>
                      );
                    })}
                  </group>
                ))}
              </group>
            </>
          );
        })()}
        {renderLabel('mj_shaft_bearings', [-0.02 * lScale, -0.14, 0])}
      </group>

      {/* 6. Bagian C: Conceptual Thermal Core Envelope */}
      <group
        visible={pThermal.visible}
        ref={(el) => {
          partRefs.current.mj_thermal_zone = el;
        }}
      >
        <mesh
          position={[0.06 * lScale, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          onClick={(e) => handlePartClick('mj_thermal_zone', e, { isThermalShell: true })}
        >
          <cylinderGeometry args={[rOuter * 0.78, rOuter * 0.78, 0.46 * lScale, 28, 1, true]} />
          <meshStandardMaterial
            ref={thermalMatRef}
            color={pThermal.isSelected ? '#00D9FF' : '#B45309'}
            metalness={0.5}
            roughness={0.45}
            side={THREE.DoubleSide}
            wireframe={pThermal.wireframe}
            transparent
            opacity={Math.min(0.68, pThermal.opacity)}
          />
          <Edges color="#78350F" />
        </mesh>
        {renderLabel('mj_thermal_zone', [0.06 * lScale, rOuter * 0.85, 0])}
      </group>

      {/* 7. Bagian D: Multi-Stage Parametric Turbine Nozzle Guide Vanes (NGV Rings) */}
      <group
        visible={pNgv.visible}
        ref={(el) => {
          partRefs.current.mj_ngv_ring = el;
        }}
      >
        <group
          onClick={(e) => handlePartClick('mj_ngv_ring', e)}
        >
          {turbStagePositions.map((turbX, sIdx) => (
            <group key={sIdx} position={[turbX - 0.045 * lScale, 0, 0]}>
              <mesh
                rotation={[0, 0, Math.PI / 2]}
                raycast={pNgv.visible && pNgv.opacity >= 0.25 ? undefined : () => null}
              >
                <cylinderGeometry args={[rTurb * 1.02, rTurb * 1.02, 0.035 * lScale, 24]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              <mesh rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[rTurb * 1.02, 0.011, 10, 36]} />
                <meshStandardMaterial
                  color={pNgv.isSelected ? '#00D9FF' : '#78716C'}
                  metalness={0.82}
                  roughness={0.32}
                  transparent={pNgv.transparent}
                  opacity={pNgv.opacity}
                />
              </mesh>
              {Array.from({ length: jetParams.turbineNgvCount }, (_, idx) => {
                const ang = (idx / jetParams.turbineNgvCount) * Math.PI * 2;
                return (
                  <group key={idx} rotation={[-ang, 0, 0]}>
                    <mesh geometry={ngvVaneGeo}>
                      <meshStandardMaterial
                        color={pNgv.isSelected ? '#00D9FF' : '#D97706'}
                        metalness={0.8}
                        roughness={0.35}
                        side={THREE.DoubleSide}
                        wireframe={pNgv.wireframe}
                        transparent={pNgv.transparent}
                        opacity={pNgv.opacity}
                      />
                    </mesh>
                  </group>
                );
              })}
            </group>
          ))}
        </group>
        {renderLabel('mj_ngv_ring', [0.31 * lScale, rTurb + 0.14, 0])}
      </group>

      {/* 8. Bagian D: Parametric Multi-Stage Axial Turbine Rotor Stage(s) with Live Blade Count */}
      <group
        visible={pTurbine.visible}
        ref={(el) => {
          partRefs.current.mj_turbine_wheel = el;
        }}
      >
        <group
          ref={(el) => {
            rotorSpinRefs.current[2] = el;
          }}
          position={[0, 0, 0]}
          onClick={(e) => handlePartClick('mj_turbine_wheel', e)}
        >
          {turbStagePositions.map((turbX, sIdx) => (
            <group key={sIdx} position={[turbX, 0, 0]}>
              <mesh
                rotation={[0, 0, Math.PI / 2]}
                raycast={pTurbine.visible && pTurbine.opacity >= 0.25 ? undefined : () => null}
              >
                <cylinderGeometry args={[rTurb, rTurb, Math.max(0.04, turbBladeChord * 0.9), 24]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rTurbHub, rTurbHub, 0.048 * lScale, 24]} />
                <meshStandardMaterial
                  color={pTurbine.isSelected ? '#00D9FF' : '#57534E'}
                  metalness={0.86}
                  roughness={0.28}
                  wireframe={pTurbine.wireframe}
                  transparent={pTurbine.transparent}
                  opacity={pTurbine.opacity}
                />
              </mesh>
              <mesh rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[rTurb, 0.0045, 8, 36]} />
                <meshStandardMaterial
                  color={pTurbine.isSelected ? '#00D9FF' : '#78716C'}
                  metalness={0.85}
                  roughness={0.3}
                  wireframe={pTurbine.wireframe}
                  transparent={pTurbine.transparent}
                  opacity={pTurbine.opacity}
                />
              </mesh>
              {Array.from({ length: jetParams.turbineBladeCount }, (_, idx) => {
                const ang = (idx / jetParams.turbineBladeCount) * Math.PI * 2 + sIdx * 0.11;
                return (
                  <group key={idx} rotation={[-ang, 0, 0]}>
                    <mesh geometry={turbBladeGeo}>
                      <meshStandardMaterial
                        color={pTurbine.isSelected ? '#00D9FF' : '#A8A29E'}
                        metalness={0.88}
                        roughness={0.26}
                        side={THREE.DoubleSide}
                        wireframe={pTurbine.wireframe}
                        transparent={pTurbine.transparent}
                        opacity={pTurbine.opacity}
                      />
                    </mesh>
                  </group>
                );
              })}
            </group>
          ))}
        </group>
        {renderLabel('mj_turbine_wheel', [0.43 * lScale, rTurb + 0.08, 0])}
      </group>

      {/* 9. Bagian F: Convergent Exhaust Nozzle & Tailcone */}
      <group
        visible={pNozzle.visible}
        ref={(el) => {
          partRefs.current.mj_exhaust_cone = el;
        }}
      >
        <group
          onClick={(e) => handlePartClick('mj_exhaust_cone', e)}
        >
          <mesh position={[0.64 * lScale, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[rNozzle, rOuter * 0.92, 0.26 * lScale, 32, 1, true]} />
            <meshStandardMaterial
              color={pNozzle.isSelected ? '#00D9FF' : '#52525B'}
              metalness={0.78}
              roughness={0.32}
              side={THREE.DoubleSide}
              wireframe={pNozzle.wireframe}
              transparent={pNozzle.transparent}
              opacity={pNozzle.opacity}
            />
          </mesh>
          <mesh position={[0.62 * lScale, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[rTurbHub * 0.9, 0.32 * lScale, 24]} />
            <meshStandardMaterial color="#3F3F46" metalness={0.8} roughness={0.35} />
          </mesh>
        </group>
        {renderLabel('mj_exhaust_cone', [0.64 * lScale, rOuter + 0.06, 0])}
      </group>

      {/* 10. Bagian G: Compact Electrical Module & Sensor Harness (Shown in Fuel + ECU Mode) */}
      <group
        visible={pElec.visible}
        ref={(el) => {
          partRefs.current.mj_elec_ecu = el;
        }}
        onClick={(e) => handlePartClick('mj_elec_ecu', e)}
      >
        <mesh position={[-0.22 * lScale, -rOuter * 1.08, 0.14]}>
          <boxGeometry args={[0.16, 0.055, 0.11]} />
          <meshStandardMaterial
            color={pElec.isSelected ? '#00D9FF' : '#0284C7'}
            metalness={0.35}
            roughness={0.45}
            transparent={pElec.transparent}
            opacity={pElec.opacity}
          />
          <Edges color="#0F172A" />
        </mesh>
        <Line
          points={[
            [-0.22 * lScale, -rOuter * 1.08, 0.14],
            [-0.36 * lScale, -rComp * 0.95, 0.08],
          ]}
          color="#0284C7"
          lineWidth={2.0}
        />
        <Line
          points={[
            [-0.14 * lScale, -rOuter * 1.08, 0.14],
            [0.32 * lScale, -rTurb * 1.02, 0.08],
          ]}
          color="#0EA5E9"
          lineWidth={1.8}
        />
        {renderLabel('mj_elec_ecu', [-0.22 * lScale, -rOuter * 1.24, 0.16])}
      </group>

      {/* 11. Bagian G: Engine-Mounted Annular Fuel Manifold, Customizable Injectors & 3D Supply Tube */}
      <group
        visible={pFuel.visible}
        ref={(el) => {
          partRefs.current.mj_fuel_system = el;
        }}
        onClick={(e) => handlePartClick('mj_fuel_system', e)}
      >
        {/* Annular Fuel Manifold Ring */}
        <mesh position={[-0.11 * lScale, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[rOuter * 0.84, fuelTubeR, 12, 36]} />
          <meshStandardMaterial
            color={pFuel.isSelected ? '#00D9FF' : '#EA580C'}
            metalness={0.65}
            roughness={0.28}
            transparent={pFuel.transparent}
            opacity={Math.min(0.95, pFuel.opacity)}
          />
        </mesh>

        {/* Customizable Radial Fuel Injector Ports & Brass/Copper Nozzles */}
        {Array.from({ length: jetParams.fuelInjectorCount }, (_, idx) => {
          const ang = (idx / jetParams.fuelInjectorCount) * Math.PI * 2;
          const rRing = rOuter * 0.84;
          const rCore = rOuter * 0.72;
          const midR = (rRing + rCore) * 0.5;
          const radialLen = Math.max(0.018, rRing - rCore);
          return (
            <group key={idx} position={[-0.11 * lScale, 0, 0]}>
              <mesh
                position={[0.015 * lScale, Math.sin(ang) * midR, Math.cos(ang) * midR]}
                rotation={[ang, 0, 0]}
              >
                <cylinderGeometry args={[fuelTubeR * 0.65, fuelTubeR * 0.55, radialLen, 8]} />
                <meshStandardMaterial
                  color={pFuel.isSelected ? '#00D9FF' : '#F59E0B'}
                  metalness={0.78}
                  roughness={0.25}
                  transparent={pFuel.transparent}
                  opacity={pFuel.opacity}
                />
              </mesh>
              <mesh position={[0.025 * lScale, Math.sin(ang) * rCore, Math.cos(ang) * rCore]}>
                <sphereGeometry args={[fuelTubeR * 0.85, 8, 8]} />
                <meshStandardMaterial
                  color="#D97706"
                  metalness={0.82}
                  roughness={0.25}
                  transparent={pFuel.transparent}
                  opacity={pFuel.opacity}
                />
              </mesh>
              {/* Animated Hollow Atomized Fuel Spray Cone per Injector Port */}
              <mesh
                ref={(el) => {
                  sprayConeRefs.current[idx] = el;
                }}
                visible={false}
                raycast={() => null}
                position={[0.075 * lScale, Math.sin(ang) * (rCore * 0.9), Math.cos(ang) * (rCore * 0.9)]}
                rotation={[0, 0, -Math.PI / 2]}
              >
                <coneGeometry args={[0.02 + fuelTubeR * 0.75, 0.11 * lScale, 10, 1, true]} />
                <meshBasicMaterial
                  color="#FF9B45"
                  transparent
                  opacity={0.62}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            </group>
          );
        })}

        {/* Curved 3D Main Fuel Supply Tube */}
        <mesh geometry={fuelTubeGeometry}>
          <meshStandardMaterial
            color={pFuel.isSelected ? '#00D9FF' : '#EA580C'}
            metalness={0.65}
            roughness={0.3}
            transparent={pFuel.transparent}
            opacity={pFuel.opacity}
          />
        </mesh>

        {/* Compact Side Fuel Metering Valve Block */}
        <mesh position={[-0.24 * lScale, -rOuter * 1.08, -0.14]}>
          <boxGeometry args={[0.11, 0.055, 0.075]} />
          <meshStandardMaterial
            color={pFuel.isSelected ? '#00D9FF' : '#C2410C'}
            metalness={0.55}
            roughness={0.38}
            transparent={pFuel.transparent}
            opacity={pFuel.opacity}
          />
          <Edges color="#431407" />
        </mesh>

        {/* Instanced Fuel Supply Pulses + Combustor Injector Droplets */}
        <instancedMesh
          ref={fuelSprayInstRef}
          args={[undefined, undefined, FUEL_SPRAY_COUNT]}
          visible={false}
          raycast={() => null}
        >
          <sphereGeometry args={[1, 8, 8]} />
          <meshBasicMaterial color="#FFFFFF" transparent opacity={0.9} />
        </instancedMesh>
        {renderLabel('mj_fuel_system', [-0.16 * lScale, -rOuter * 1.24, -0.14])}
      </group>

      {/* Dual Combustor Igniter Plugs & Start-Up Electrical Ignition Spark Effect */}
      <group visible={engineSectionFocus === 'all' || engineSectionFocus === 'sec_c_combustor' || engineSectionFocus === 'sec_g_accessories'}>
        {[0.85, -2.2].map((ignAng, idx) => {
          const plugR = rOuter * 0.76;
          const sparkR = rOuter * 0.64;
          return (
            <group key={ignAng} position={[-0.06 * lScale, 0, 0]}>
              <mesh
                position={[0, Math.sin(ignAng) * plugR, Math.cos(ignAng) * plugR]}
                rotation={[-ignAng, 0, 0]}
                onClick={(e) => handlePartClick('mj_elec_ecu', e)}
              >
                <cylinderGeometry args={[0.011, 0.014, 0.055, 10]} />
                <meshStandardMaterial color="#38BDF8" metalness={0.75} roughness={0.28} />
              </mesh>
              <group
                ref={(el) => {
                  sparkGroupRefs.current[idx] = el;
                }}
                visible={false}
                position={[0.02 * lScale, Math.sin(ignAng) * sparkR, Math.cos(ignAng) * sparkR]}
              >
                <mesh raycast={() => null}>
                  <octahedronGeometry args={[0.032, 0]} />
                  <meshBasicMaterial color="#E0F2FE" transparent opacity={0.95} />
                </mesh>
                <mesh rotation={[0.7, 0.4, 0.9]} raycast={() => null}>
                  <octahedronGeometry args={[0.044, 0]} />
                  <meshBasicMaterial color="#00D9FF" transparent opacity={0.68} wireframe />
                </mesh>
              </group>
            </group>
          );
        })}
        <instancedMesh
          ref={elecPulseInstRef}
          args={[undefined, undefined, ELEC_PULSE_COUNT]}
          visible={false}
          raycast={() => null}
        >
          <sphereGeometry args={[1, 8, 8]} />
          <meshBasicMaterial color="#FFFFFF" transparent opacity={0.95} />
        </instancedMesh>
      </group>

      {/* Animated Airflow Particles */}
      <instancedMesh
        ref={flowInstRef}
        args={[undefined, undefined, FLOW_COUNT]}
        visible={false}
        raycast={() => null}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.85} />
      </instancedMesh>

      {/* Exhaust Plume */}
      <group ref={plumeGroupRef} visible={false}>
        <mesh ref={plumeOuterRef} rotation={[0, 0, -Math.PI / 2]} raycast={() => null}>
          <coneGeometry args={[0.14, 1, 18, 1, true]} />
          <meshBasicMaterial color="#FF6B00" transparent opacity={0.7} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        <mesh ref={plumeInnerRef} rotation={[0, 0, -Math.PI / 2]} raycast={() => null}>
          <coneGeometry args={[0.085, 1, 14, 1, true]} />
          <meshBasicMaterial color="#38BDF8" transparent opacity={0.85} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>
      {/* Optional Cloned GitHub Repository CAD Reference Overlay */}
      {repoCadOverlay !== 'none' && (
        <Suspense fallback={null}>
          <RepoCadOverlayMesh
            mode={repoCadOverlay}
            xFront={(-0.5 - intakeLen) * lScale}
            xEnd={0.77 * lScale}
            rOuter={rOuter}
            lScale={lScale}
          />
        </Suspense>
      )}
    </group>
  );
}
