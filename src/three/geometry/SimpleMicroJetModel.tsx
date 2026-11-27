import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame, useLoader } from '@react-three/fiber';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { Edges, Html, Line } from '@react-three/drei';
import type { EngineSystemFocus, RepoCadOverlay, VisualizationMode } from '@/stores/useAppStore';
import { useAppStore } from '@/stores/useAppStore';
import { pickLang, useLanguage, type AppLanguage } from '@/core/i18n';
import {
  computeEngineAxialLayoutMm,
  computeJetEngineCycleAndGeometry,
  throttlePctToSpoolFraction,
  type EngineCoverMode,
  type EngineFocusIsolation,
  type EngineSectionId,
  type JetEngineDesignParams,
} from '@/modules/jet-engine/parametricEngine';
import { animationRuntime } from '../animationRuntime';
import {
  createFlamePlumeGeometry,
  createTaperedStreakGeometry,
  createVolumetricFlameMaterial,
} from '../effects/volumetricFxShaders';

/**
 * Parametric Single-Spool / Modular Jet Turbine Educational & Conceptual Visualizer.
 * Supports true Open Core (Bare Engine), 180-deg half cutaway, section-by-section focus
 * (Section A..G), and real-time 3D geometry updates for length, diameter, hub/tip ratio,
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

export function getSimpleEngineParts(
  lang: AppLanguage = 'en'
): Record<string, SimpleEnginePartMeta> {
  return {
    mj_intake_bell: {
      id: 'mj_intake_bell',
      label: pickLang(lang, 'Section A: Intake Bellmouth Shroud', 'Bagian A: Intake Bellmouth Shroud'),
      system: 'casings',
      section: 'sec_a_inlet_fan',
      explodeOffset: [-0.55, 0, 0],
      description: pickLang(
        lang,
        'Smooth aerodynamic inlet lip guiding ambient air into Stage 1.',
        'Bibir intake aerodinamis halus yang mengarahkan udara sekitar ke Tingkat 1.'
      ),
    },
    mj_impeller: {
      id: 'mj_impeller',
      label: pickLang(
        lang,
        'Section B: Parametric Compressor Rotor(s)',
        'Bagian B: Rotor Kompresor Parametrik'
      ),
      system: 'rotating',
      section: 'sec_b_compressor',
      explodeOffset: [-0.26, 0, 0],
      description: pickLang(
        lang,
        'Parametric rotating compressor stages with live blade count and hub-to-tip ratio.',
        'Tingkat rotor kompresor berputar parametrik dengan jumlah sudu dan rasio hub-to-tip langsung.'
      ),
    },
    mj_diffuser: {
      id: 'mj_diffuser',
      label: pickLang(lang, 'Section B: Diffuser Stator Vanes', 'Bagian B: Sudu Stator Diffuser'),
      system: 'core',
      section: 'sec_b_compressor',
      explodeOffset: [-0.1, 0.16, 0],
      description: pickLang(
        lang,
        'Vaned radial/axial diffuser ring converting kinetic energy into static pressure.',
        'Cincin diffuser bersudu radial/aksial yang mengubah energi kinetik menjadi tekanan statis.'
      ),
    },
    mj_outer_casing: {
      id: 'mj_outer_casing',
      label: pickLang(lang, 'Outer Cover / Casing Shell', 'Penutup Luar / Casing Shell'),
      system: 'casings',
      section: 'sec_c_combustor',
      explodeOffset: [0, 0.52, 0],
      description: pickLang(
        lang,
        'Outer structural cover enclosing the core. Hidden completely in Open Core mode.',
        'Penutup struktural luar yang membungkus inti. Disembunyikan penuh pada mode Terbuka.'
      ),
    },
    mj_thermal_zone: {
      id: 'mj_thermal_zone',
      label: pickLang(
        lang,
        'Section C: Conceptual Thermal Core Envelope',
        'Bagian C: Selubung Inti Termal Konseptual'
      ),
      system: 'core',
      section: 'sec_c_combustor',
      explodeOffset: [0.08, 0, 0],
      description: pickLang(
        lang,
        'Conceptual Brayton heat-addition envelope placeholder (no DIY combustor blueprints).',
        'Selubung konseptual zona penambahan panas Brayton (tanpa cetak biru pembakar DIY).'
      ),
    },
    mj_ngv_ring: {
      id: 'mj_ngv_ring',
      label: pickLang(
        lang,
        'Section D: Turbine Nozzle Guide Vanes (NGV)',
        'Bagian D: Sudu Pengarah Nosel Turbin (NGV)'
      ),
      system: 'core',
      section: 'sec_d_turbine',
      explodeOffset: [0.24, 0.15, 0],
      description: pickLang(
        lang,
        'Stationary stator ring accelerating and swirling gas onto the turbine rotor.',
        'Cincin stator stasioner yang mempercepat dan memutar gas menuju rotor turbin.'
      ),
    },
    mj_turbine_wheel: {
      id: 'mj_turbine_wheel',
      label: pickLang(
        lang,
        'Section D: Parametric Turbine Rotor Stage(s)',
        'Bagian D: Tingkat Rotor Turbin Parametrik'
      ),
      system: 'rotating',
      section: 'sec_d_turbine',
      explodeOffset: [0.38, 0, 0],
      description: pickLang(
        lang,
        'Axial turbine wheel(s) with live blade count governed by Zweifel loading limits.',
        'Roda turbin aksial dengan jumlah sudu langsung yang dibatasi beban Zweifel.'
      ),
    },
    mj_shaft_bearings: {
      id: 'mj_shaft_bearings',
      label: pickLang(
        lang,
        'Section E: Main Rotor Shaft & Bearings',
        'Bagian E: Poros Rotor Utama & Bantalan'
      ),
      system: 'rotating',
      section: 'sec_e_shaft_bearings',
      explodeOffset: [0, -0.22, 0],
      description: pickLang(
        lang,
        'Stepped rotor shaft, hybrid Si3N4 ceramic angular-contact bearings, central shaft tunnel, and radial body-support struts.',
        'Poros rotor bertingkat, bantalan keramik hibrida Si3N4 kontak sudut, terowongan poros pusat, dan penyangga bodi radial.'
      ),
    },
    mj_exhaust_cone: {
      id: 'mj_exhaust_cone',
      label: pickLang(
        lang,
        'Section F: Convergent Exhaust Nozzle & Tailcone',
        'Bagian F: Nosel Buang Konvergen & Tailcone'
      ),
      system: 'casings',
      section: 'sec_f_nozzle',
      explodeOffset: [0.64, 0, 0],
      description: pickLang(
        lang,
        'Convergent exhaust nozzle and tailcone sized by nozzle exit diameter.',
        'Nosel buang konvergen dan tailcone yang berukuran sesuai diameter keluar nosel.'
      ),
    },
    mj_elec_ecu: {
      id: 'mj_elec_ecu',
      label: pickLang(
        lang,
        'Section G: Electrical System (ECU, 3S Pack, RPM/EGT)',
        'Bagian G: Sistem Kelistrikan (ECU, Paket 3S, RPM/EGT)'
      ),
      system: 'electrical',
      section: 'sec_g_accessories',
      explodeOffset: [0, -0.44, 0.42],
      description: pickLang(
        lang,
        'Electronic Control Unit, battery feed, optical/Hall RPM pickup, and EGT probe.',
        'Unit Kontrol Elektronik (ECU), suplai baterai, sensor RPM optik/Hall, dan probe EGT.'
      ),
    },
    mj_fuel_system: {
      id: 'mj_fuel_system',
      label: pickLang(
        lang,
        'Section G: Annular Fuel Manifold & Supply Line',
        'Bagian G: Manifold Bahan Bakar Anular & Saluran Suplai'
      ),
      system: 'fuel',
      section: 'sec_g_accessories',
      explodeOffset: [0, -0.34, -0.26],
      description: pickLang(
        lang,
        'Engine-mounted annular fuel manifold ring, customizable radial injector ports, metering valve, and 3D fuel feed tube.',
        'Cincin manifold bahan bakar anular pada mesin, port injektor radial kustom, katup pengukur, dan pipa suplai bahan bakar 3D.'
      ),
    },
  };
}

export const SIMPLE_ENGINE_PARTS: Record<string, SimpleEnginePartMeta> = getSimpleEngineParts('en');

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
  xCombMid,
}: {
  mode: Exclude<RepoCadOverlay, 'none'>;
  xFront: number;
  xEnd: number;
  rOuter: number;
  xCombMid: number;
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
    const uniformScale = (2 * rOuter * 0.84) / yzMax;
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
        position={[xCombMid, 0, 0]}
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
  const { language } = useLanguage();
  const localizedParts = useMemo(() => getSimpleEngineParts(language), [language]);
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
  const flowPhaseRef = useRef(0);
  const smoothFlowSpeedRef = useRef(0.5);
  const plumeTimeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const colIn = useMemo(() => new THREE.Color('#0284C7'), []);
  const colDiff = useMemo(() => new THREE.Color('#0EA5E9'), []);
  const colExh = useMemo(() => new THREE.Color('#EA580C'), []);
  const colColdExh = useMemo(() => new THREE.Color('#0369A1'), []);

  const { flowStreakGeom, plumeOuterGeom, plumeInnerGeom, plumeOuterMat, plumeInnerMat } = useMemo(
    () => ({
      flowStreakGeom: createTaperedStreakGeometry(1, 0.45, 8),
      plumeOuterGeom: createFlamePlumeGeometry(0.14, 1.0, 24, 20),
      plumeInnerGeom: createFlamePlumeGeometry(0.085, 1.0, 20, 16),
      plumeOuterMat: createVolumetricFlameMaterial({
        innerCore: false,
        shockDiamonds: true,
        dispScale: 0.014,
      }),
      plumeInnerMat: createVolumetricFlameMaterial({
        innerCore: true,
        shockDiamonds: true,
        dispScale: 0.009,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      flowStreakGeom.dispose();
      plumeOuterGeom.dispose();
      plumeInnerGeom.dispose();
      plumeOuterMat.dispose();
      plumeInnerMat.dispose();
    };
  }, [flowStreakGeom, plumeOuterGeom, plumeInnerGeom, plumeOuterMat, plumeInnerMat]);

  // Exact 1:1 millimeter-to-scene scale (1 mm = 0.005 scene units) from single-source-of-truth axial layout
  const MM_TO_SCENE = 0.005;
  const layout = useMemo(() => computeEngineAxialLayoutMm(jetParams), [jetParams]);
  const idleSpoolFrac = useMemo(
    () => computeJetEngineCycleAndGeometry(jetParams).idleSpoolFraction,
    [jetParams]
  );
  const xScene = (xMm: number) => (xMm - jetParams.engineLengthMm * 0.5) * MM_TO_SCENE;
  const lScale = jetParams.engineLengthMm / 260;

  const rOuter = jetParams.outerDiameterMm * 0.5 * MM_TO_SCENE;
  const rCasingIn = layout.casingIdMm * 0.5 * MM_TO_SCENE;
  const rComp = jetParams.compressorDiameterMm * 0.5 * MM_TO_SCENE;
  const rShaft = Math.max(0.01, jetParams.shaftDiameterMm * 0.5 * MM_TO_SCENE);
  const rHub = Math.max(rShaft * 1.15, rComp * jetParams.hubTipRatio);
  const rTurb = jetParams.turbineDiameterMm * 0.5 * MM_TO_SCENE;
  const rTurbHub = Math.max(rShaft * 1.15, rTurb * 0.56);
  const rNozzle = jetParams.nozzleExitDiameterMm * 0.5 * MM_TO_SCENE;
  const rBrgOuter = layout.bearingOuterDiaMm * 0.5 * MM_TO_SCENE;
  const rTunnel = layout.bearingTunnelOdMm * 0.5 * MM_TO_SCENE;
  const rInnerLiner = layout.innerLinerIdMm * 0.5 * MM_TO_SCENE;
  const rOuterLiner = layout.outerLinerOdMm * 0.5 * MM_TO_SCENE;
  const brgWidthScene = layout.bearingWidthMm * MM_TO_SCENE;

  const tipClearScene = Math.max(0.0006, jetParams.tipClearanceMm * MM_TO_SCENE);
  const intakeLenScene = (layout.xIntakeEndMm - layout.xIntakeStartMm) * MM_TO_SCENE;
  const coverWallR = Math.max(0.003, jetParams.coverThicknessMm * MM_TO_SCENE);
  const bladeChordScene = Math.max(0.015, jetParams.bladeChordMm * MM_TO_SCENE);
  const bladeThickVal = Math.max(0.002, jetParams.bladeThicknessMm * MM_TO_SCENE);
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

    const targetSpool = engineRunning
      ? throttlePctToSpoolFraction(engineThrottlePct, idleSpoolFrac)
      : 0;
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
      engineRunning &&
      (animationRuntime.startSparkTimer > 0 || (spool > 0.01 && spool < idleSpoolFrac * 0.92));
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
        const targetSpd = 0.4 + spool * 1.2 + (windEnabled ? 0.35 : 0);
        smoothFlowSpeedRef.current +=
          (targetSpd - smoothFlowSpeedRef.current) * (1 - Math.exp(-6.0 * dt));
        flowPhaseRef.current += dt * smoothFlowSpeedRef.current;

        const flowX0 = xScene(0) - 0.12;
        const flowX1 = xScene(layout.xNozzleEndMm) + 0.2;
        const compU = layout.xDiffuserMm / layout.engineLengthMm;
        const nozU = layout.xNozzleStartMm / layout.engineLengthMm;
        for (let i = 0; i < FLOW_COUNT; i++) {
          const s = flowSeeds[i];
          const u = (s.phase + flowPhaseRef.current) % 1;
          const x = THREE.MathUtils.lerp(flowX0, flowX1, u);
          const r = (u < compU ? rComp * 0.85 : u < nozU ? rOuterLiner * 0.92 : rNozzle * 0.9) * s.rFrac;
          const ang = s.angle + u * 3.8;
          const fade = Math.sin(u * Math.PI);
          dummy.position.set(x, Math.sin(ang) * r, Math.cos(ang) * r);
          dummy.scale.set((0.08 + spool * 0.07) * (0.45 + 0.55 * fade), 0.014 * fade, 0.014 * fade);
          dummy.updateMatrix();
          flowInstRef.current.setMatrixAt(i, dummy.matrix);
          if (spool <= 0.05) {
            colorObj.lerpColors(colIn, colColdExh, u);
          } else if (u < compU) {
            colorObj.lerpColors(colIn, colDiff, u / Math.max(0.05, compU));
          } else if (u < nozU) {
            colorObj.lerpColors(colDiff, colExh, (u - compU) / Math.max(0.05, nozU - compU));
          } else {
            colorObj.copy(colExh);
          }
          flowInstRef.current.setColorAt(i, colorObj);
        }
        flowInstRef.current.instanceMatrix.needsUpdate = true;
        if (flowInstRef.current.instanceColor) flowInstRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (plumeGroupRef.current) {
      const showPlume = spool > 0.05 && (engineSectionFocus === 'all' || engineSectionFocus === 'sec_f_nozzle');
      plumeGroupRef.current.visible = showPlume;
      plumeGroupRef.current.position.set(xScene(layout.xNozzleEndMm) + 0.64 * lScale * k, 0, 0);
      if (showPlume && plumeOuterRef.current && plumeInnerRef.current) {
        plumeTimeRef.current += dt * (0.85 + spool * 1.45);
        const tPlume = plumeTimeRef.current;
        const fl = 0.94 + 0.06 * Math.sin(tPlume * 28);
        const l1 = (0.3 + 0.85 * spool) * fl;
        const l2 = (0.18 + 0.58 * spool) * fl;
        const nozRadScale = rNozzle / 0.14;
        plumeOuterRef.current.scale.set((0.82 + spool * 0.25) * nozRadScale, l1, (0.82 + spool * 0.25) * nozRadScale);
        plumeInnerRef.current.scale.set((0.68 + spool * 0.2) * nozRadScale, l2, (0.68 + spool * 0.2) * nozRadScale);

        plumeOuterMat.uniforms.uTime.value = tPlume;
        plumeOuterMat.uniforms.uIntensity.value = Math.min(1.22, 0.42 + spool * 0.8);
        plumeOuterMat.uniforms.uAfterburner.value = THREE.MathUtils.smoothstep(spool, 0.5, 0.95);
        plumeOuterMat.uniforms.uShockStrength.value = THREE.MathUtils.smoothstep(spool, 0.48, 0.92);

        plumeInnerMat.uniforms.uTime.value = tPlume * 1.15;
        plumeInnerMat.uniforms.uIntensity.value = Math.min(1.28, 0.5 + spool * 0.82);
        plumeInnerMat.uniforms.uAfterburner.value = THREE.MathUtils.smoothstep(spool, 0.48, 0.92);
        plumeInnerMat.uniforms.uShockStrength.value = THREE.MathUtils.smoothstep(spool, 0.45, 0.88);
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
        const rCombMid = 0.5 * (rInnerLiner + rOuterLiner);
        const xComb0 = xScene(layout.xCombStartMm);
        const combSpanScene = layout.combustorLengthMm * MM_TO_SCENE;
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
            const coneSpread = (0.01 + phase * 0.045 * (0.5 + spool)) * (Math.sin(j * 4.1) * 0.85);
            const angJitter = baseAng + Math.cos(j * 3.3 + uSpinPhase(t, spool)) * 0.07 * phase;
            const x = xComb0 + phase * combSpanScene * (0.55 + 0.35 * spool);
            const r = Math.max(rInnerLiner * 1.05, rCombMid + coneSpread);
            dummy.position.set(x, Math.sin(angJitter) * r, Math.cos(angJitter) * r);
            const dropletSize = (0.0075 + fuelTubeR * 0.35) * (1 - phase * 0.45);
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
    if (!p.visible || !showLabels || p.opacity < 0.2) return null;
    const partLabel = localizedParts[id]?.label ?? p.meta.label;
    return (
      <Html position={pos} center distanceFactor={2.6} zIndexRange={[10, 0]}>
        <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#F5F5F5] rounded-[2px]">
          {partLabel}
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
      Math.hypot(e.point.y, e.point.z) < rTunnel * 1.15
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

  // Multi-stage compressor & turbine axial station arrays from single-source-of-truth layout
  const compStagePositions = useMemo(
    () => layout.compStageXMm.map((xm) => (xm - jetParams.engineLengthMm * 0.5) * MM_TO_SCENE),
    [layout.compStageXMm, jetParams.engineLengthMm]
  );

  const compInterStatorPositions = useMemo(
    () => layout.compInterStatorXMm.map((xm) => (xm - jetParams.engineLengthMm * 0.5) * MM_TO_SCENE),
    [layout.compInterStatorXMm, jetParams.engineLengthMm]
  );

  const turbStagePositions = useMemo(
    () => layout.turbStageXMm.map((xm) => (xm - jetParams.engineLengthMm * 0.5) * MM_TO_SCENE),
    [layout.turbStageXMm, jetParams.engineLengthMm]
  );

  const compBladeChord = Math.max(
    0.015,
    bladeChordScene / Math.pow(Math.max(1, jetParams.compressorStages), 0.25)
  );
  const turbBladeChord = Math.max(0.014, bladeChordScene * 0.85);
  const fuelTubeR = Math.max(0.004, jetParams.fuelLineDiameterMm * 0.5 * MM_TO_SCENE);

  const fuelTubeCurve = useMemo(() => {
    const xMan = (layout.xFuelManifoldMm - jetParams.engineLengthMm * 0.5) * MM_TO_SCENE;
    const rRing = Math.min(rCasingIn * 0.95, rOuterLiner * 1.03);
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(xMan - 0.16, -rOuter * 1.14, -0.22),
      new THREE.Vector3(xMan - 0.07, -rOuter * 1.08, -0.13),
      new THREE.Vector3(xMan - 0.03, -rOuter * 0.96, -0.06),
      new THREE.Vector3(xMan, -rRing, 0),
    ]);
  }, [layout.xFuelManifoldMm, jetParams.engineLengthMm, rOuter, rCasingIn, rOuterLiner]);

  const fuelTubeGeometry = useMemo(
    () => new THREE.TubeGeometry(fuelTubeCurve, 24, fuelTubeR, 10, false),
    [fuelTubeCurve, fuelTubeR]
  );

  const compBladeGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rHub * 0.94,
        rTip: Math.max(rHub + 0.01, rComp - tipClearScene),
        chord: compBladeChord,
        thickness: bladeThickVal,
        camber: 0.14,
        hubStaggerRad: bladePitchRad * 0.62,
        tipStaggerRad: bladePitchRad * 1.15,
        sweepTipRatio: 0.14,
      }),
    [rHub, rComp, tipClearScene, compBladeChord, bladeThickVal, bladePitchRad]
  );

  const interStatorVaneGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rHub * 0.98,
        rTip: rComp * 1.02,
        chord: Math.max(0.012, bladeChordScene * 0.55),
        thickness: bladeThickVal * 0.85,
        camber: -0.15,
        hubStaggerRad: -0.34,
        tipStaggerRad: -0.44,
        sweepTipRatio: -0.05,
      }),
    [rHub, rComp, bladeChordScene, bladeThickVal]
  );

  const diffuserVaneGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: Math.max(rHub, rComp * 0.62),
        rTip: Math.min(rCasingIn * 0.96, rComp * 1.08),
        chord: Math.max(0.018, bladeChordScene * 0.85),
        thickness: bladeThickVal * 1.05,
        camber: -0.18,
        hubStaggerRad: -0.42,
        tipStaggerRad: -0.52,
        sweepTipRatio: -0.06,
      }),
    [rHub, rComp, rCasingIn, bladeChordScene, bladeThickVal]
  );

  const ngvVaneGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rTurbHub * 0.96,
        rTip: rTurb * 1.0,
        chord: Math.max(0.016, bladeChordScene * 0.72),
        thickness: bladeThickVal * 0.92,
        camber: -0.22,
        hubStaggerRad: -0.52,
        tipStaggerRad: -0.62,
        sweepTipRatio: -0.04,
      }),
    [rTurbHub, rTurb, bladeChordScene, bladeThickVal]
  );

  const turbBladeGeo = useMemo(
    () =>
      createCurvedAirfoilBladeGeometry({
        rHub: rTurbHub * 0.94,
        rTip: Math.max(rTurbHub + 0.01, rTurb - tipClearScene),
        chord: turbBladeChord,
        thickness: bladeThickVal,
        camber: 0.24,
        hubStaggerRad: bladePitchRad * 0.7,
        tipStaggerRad: bladePitchRad * 1.08,
        sweepTipRatio: 0.08,
      }),
    [rTurbHub, rTurb, tipClearScene, turbBladeChord, bladeThickVal, bladePitchRad]
  );

  useEffect(() => () => fuelTubeGeometry.dispose(), [fuelTubeGeometry]);
  useEffect(() => () => compBladeGeo.dispose(), [compBladeGeo]);
  useEffect(() => () => interStatorVaneGeo.dispose(), [interStatorVaneGeo]);
  useEffect(() => () => diffuserVaneGeo.dispose(), [diffuserVaneGeo]);
  useEffect(() => () => ngvVaneGeo.dispose(), [ngvVaneGeo]);
  useEffect(() => () => turbBladeGeo.dispose(), [turbBladeGeo]);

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
          position={[xScene(0.5 * layout.xIntakeEndMm), 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          onClick={(e) => handlePartClick('mj_intake_bell', e, { isCover: true })}
        >
          <cylinderGeometry args={[Math.min(rOuter * 0.96, rComp * 1.12), rOuter, intakeLenScene, 32, 1, true]} />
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
        {renderLabel('mj_intake_bell', [xScene(0.5 * layout.xIntakeEndMm), rOuter + 0.08, 0])}
      </group>

      {/* 2. Outer Cover / Casing Shell (hidden in Tanpa Cover mode) */}
      <group
        visible={pCasing.visible}
        ref={(el) => {
          partRefs.current.mj_outer_casing = el;
        }}
      >
        <mesh
          position={[xScene(0.5 * (layout.xIntakeEndMm + layout.xNozzleStartMm)), 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          onClick={(e) => handlePartClick('mj_outer_casing', e, { isCover: true })}
        >
          <cylinderGeometry
            args={[rOuter, rOuter, (layout.xNozzleStartMm - layout.xIntakeEndMm) * MM_TO_SCENE, 36, 1, true]}
          />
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
        {[xScene(layout.xIntakeEndMm), xScene(layout.xNozzleStartMm)].map((fx) => (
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
        {renderLabel('mj_outer_casing', [xScene(0.5 * layout.engineLengthMm), rOuter + 0.09, 0])}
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
        {renderLabel('mj_impeller', [xScene(0.5 * (layout.xCompStartMm + layout.xCompEndMm)), rComp + 0.09, 0])}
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
          <group position={[xScene(layout.xDiffuserMm), 0, 0]}>
            <mesh
              rotation={[0, 0, Math.PI / 2]}
              raycast={pDiffuser.visible && pDiffuser.opacity >= 0.25 ? undefined : () => null}
            >
              <cylinderGeometry args={[rComp * 1.1, rComp * 1.1, 0.036, 24]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[Math.min(rCasingIn * 0.96, rComp * 1.09), 0.013, 12, 36]} />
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
        {renderLabel('mj_diffuser', [xScene(layout.xDiffuserMm), rComp + 0.14, 0])}
      </group>

      {/* 5. Bagian E: Main Rotor Shaft, Hybrid Ceramic Bearings, Tunnel & Body-Support Struts */}
      <group
        visible={pShaft.visible}
        ref={(el) => {
          partRefs.current.mj_shaft_bearings = el;
        }}
      >
        {(() => {
          const rInnerRace = rShaft * 1.24;
          const rPitch = 0.5 * (rInnerRace + rBrgOuter);
          const ballR = Math.max(0.004, (rBrgOuter - rInnerRace) * 0.34);
          const rBodyMount = rCasingIn;
          const strutLen = Math.max(0.015, rBodyMount - rTunnel);
          const strutMidR = rTunnel + strutLen * 0.5;
          const xFrontBrg = xScene(layout.xFrontBearingMm);
          const xRearBrg = xScene(layout.xRearBearingMm);
          const tunnelLen = (layout.xTunnelEndMm - layout.xTunnelStartMm) * MM_TO_SCENE;
          const xTunnelMid = xScene(0.5 * (layout.xTunnelStartMm + layout.xTunnelEndMm));
          const shaftLenScene = layout.shaftLengthMm * MM_TO_SCENE;
          const xShaftMid = xScene(0.5 * (layout.xShaftStartMm + layout.xShaftEndMm));

          return (
            <>
              {/* Rotating Shaft, Lock Nuts, Bearing Inner Races & Ceramic Balls */}
              <group
                ref={(el) => {
                  rotorSpinRefs.current[1] = el;
                }}
                onClick={(e) => handlePartClick('mj_shaft_bearings', e)}
              >
                <mesh position={[xShaftMid, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rShaft, rShaft, shaftLenScene, 20]} />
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
                {[xScene(layout.xShaftStartMm + 3), xScene(layout.xShaftEndMm - 3)].map((nx) => (
                  <mesh key={nx} position={[nx, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rShaft * 1.35, rShaft * 1.35, 0.025, 6]} />
                    <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
                  </mesh>
                ))}
                {/* Inner Bearing Races + 8 Ceramic Si3N4 Balls per Bearing */}
                {[xFrontBrg, xRearBrg].map((bx) => (
                  <group key={bx} position={[bx, 0, 0]}>
                    <mesh rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rInnerRace, rInnerRace, brgWidthScene, 20]} />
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
                <mesh position={[xTunnelMid, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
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
                <mesh position={[xScene(layout.xRearBearingMm - layout.bearingWidthMm * 0.85), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                  <torusGeometry args={[rBrgOuter * 0.96, 0.004, 8, 24]} />
                  <meshStandardMaterial color="#D97706" metalness={0.8} roughness={0.25} />
                </mesh>

                {/* Front & Rear Bearing Outer Carriers + Outer Body-Support Rings + 5 Radial Struts */}
                {[xFrontBrg, xRearBrg].map((bx) => (
                  <group key={bx} position={[bx, 0, 0]}>
                    {/* Bearing Carrier Housing Ring */}
                    <mesh rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rTunnel * 1.05, rTunnel * 1.05, brgWidthScene * 1.35, 24]} />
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
                      <torusGeometry args={[rBodyMount, 0.009, 10, 32]} />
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
                      const sang = (si / 5) * Math.PI * 2 + (bx > xTunnelMid ? 0.31 : 0);
                      return (
                        <group key={si} rotation={[-sang, 0, 0]}>
                          <mesh position={[0, strutMidR, 0]}>
                            <cylinderGeometry args={[0.009, 0.011, strutLen, 8]} />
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
        {renderLabel('mj_shaft_bearings', [xScene(0.5 * (layout.xFrontBearingMm + layout.xRearBearingMm)), -rTunnel - 0.06, 0])}
      </group>

      {/* 6. Bagian C: Conceptual Thermal Core Envelope (Outer + Inner Liner per CORE/assembly.py) */}
      <group
        visible={pThermal.visible}
        ref={(el) => {
          partRefs.current.mj_thermal_zone = el;
        }}
      >
        <mesh
          position={[xScene(0.5 * (layout.xCombStartMm + layout.xCombEndMm)), 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          onClick={(e) => handlePartClick('mj_thermal_zone', e, { isThermalShell: true })}
        >
          <cylinderGeometry args={[rOuterLiner, rOuterLiner, layout.combustorLengthMm * MM_TO_SCENE, 28, 1, true]} />
          <meshStandardMaterial
            ref={thermalMatRef}
            color={pThermal.isSelected ? '#00D9FF' : '#B45309'}
            metalness={0.5}
            roughness={0.45}
            side={THREE.DoubleSide}
            wireframe={pThermal.wireframe}
            transparent
            opacity={Math.min(0.62, pThermal.opacity)}
          />
          <Edges color="#78350F" />
        </mesh>
        <mesh
          position={[xScene(0.5 * (layout.xCombStartMm + layout.xCombEndMm)), 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          onClick={(e) => handlePartClick('mj_thermal_zone', e, { isThermalShell: true })}
        >
          <cylinderGeometry args={[rInnerLiner, rInnerLiner, layout.combustorLengthMm * MM_TO_SCENE, 24, 1, true]} />
          <meshStandardMaterial
            color={pThermal.isSelected ? '#00D9FF' : '#92400E'}
            metalness={0.55}
            roughness={0.42}
            side={THREE.DoubleSide}
            wireframe={pThermal.wireframe}
            transparent
            opacity={Math.min(0.55, pThermal.opacity)}
          />
        </mesh>
        {renderLabel('mj_thermal_zone', [xScene(0.5 * (layout.xCombStartMm + layout.xCombEndMm)), rOuterLiner + 0.05, 0])}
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
            <group key={sIdx} position={[sIdx === 0 ? xScene(layout.xNgvMm) : turbX - 0.036, 0, 0]}>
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
        {renderLabel('mj_ngv_ring', [xScene(layout.xNgvMm), rTurb + 0.14, 0])}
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
        {renderLabel('mj_turbine_wheel', [xScene(0.5 * (layout.xTurbStartMm + layout.xTurbEndMm)), rTurb + 0.08, 0])}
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
          <mesh
            position={[xScene(0.5 * (layout.xNozzleStartMm + layout.xNozzleEndMm)), 0, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[rNozzle, rOuter, layout.nozzleLengthMm * MM_TO_SCENE, 32, 1, true]} />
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
          <mesh
            position={[xScene(layout.xTurbEndMm + 4 + layout.nozzleLengthMm * 0.52), 0, 0]}
            rotation={[0, 0, -Math.PI / 2]}
          >
            <coneGeometry args={[rTurbHub * 0.9, (layout.nozzleLengthMm + 12) * MM_TO_SCENE, 24]} />
            <meshStandardMaterial color="#3F3F46" metalness={0.8} roughness={0.35} />
          </mesh>
        </group>
        {renderLabel('mj_exhaust_cone', [xScene(0.5 * (layout.xNozzleStartMm + layout.xNozzleEndMm)), rOuter + 0.06, 0])}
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
        <mesh position={[xScene(layout.xFuelManifoldMm), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[Math.min(rCasingIn * 0.95, rOuterLiner * 1.03), fuelTubeR, 12, 36]} />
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
          const rRing = Math.min(rCasingIn * 0.95, rOuterLiner * 1.03);
          const rCore = 0.5 * (rInnerLiner + rOuterLiner);
          const midR = (rRing + rCore) * 0.5;
          const radialLen = Math.max(0.015, rRing - rCore);
          return (
            <group key={idx} position={[xScene(layout.xFuelManifoldMm), 0, 0]}>
              <mesh
                position={[0.012, Math.sin(ang) * midR, Math.cos(ang) * midR]}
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
              <mesh position={[0.022, Math.sin(ang) * rCore, Math.cos(ang) * rCore]}>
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
                position={[0.06, Math.sin(ang) * rCore, Math.cos(ang) * rCore]}
                rotation={[0, 0, -Math.PI / 2]}
              >
                <coneGeometry args={[0.018 + fuelTubeR * 0.75, 0.085, 10, 1, true]} />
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
        <mesh position={[xScene(layout.xFuelManifoldMm - 14), -rOuter * 1.08, -0.13]}>
          <boxGeometry args={[0.1, 0.05, 0.07]} />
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
        {renderLabel('mj_fuel_system', [xScene(layout.xFuelManifoldMm - 10), -rOuter * 1.24, -0.14])}
      </group>

      {/* Dual Combustor Igniter Plugs & Start-Up Electrical Ignition Spark Effect */}
      <group visible={engineSectionFocus === 'all' || engineSectionFocus === 'sec_c_combustor' || engineSectionFocus === 'sec_g_accessories'}>
        {[0.85, -2.2].map((ignAng, idx) => {
          const plugR = rOuterLiner * 0.98;
          const sparkR = 0.5 * (rInnerLiner + rOuterLiner);
          return (
            <group key={ignAng} position={[xScene(layout.xCombStartMm + 12), 0, 0]}>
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

      {/* Animated Tapered Airflow Streaks */}
      <instancedMesh
        ref={flowInstRef}
        args={[flowStreakGeom, undefined, FLOW_COUNT]}
        visible={false}
        raycast={() => null}
      >
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.88} depthWrite={false} />
      </instancedMesh>

      {/* Volumetric GLSL Exhaust Plume */}
      <group ref={plumeGroupRef} visible={false}>
        <mesh
          ref={plumeOuterRef}
          geometry={plumeOuterGeom}
          material={plumeOuterMat}
          rotation={[0, 0, -Math.PI / 2]}
          raycast={() => null}
        />
        <mesh
          ref={plumeInnerRef}
          geometry={plumeInnerGeom}
          material={plumeInnerMat}
          rotation={[0, 0, -Math.PI / 2]}
          raycast={() => null}
        />
      </group>
      {/* Optional Cloned GitHub Repository CAD Reference Overlay */}
      {repoCadOverlay !== 'none' && (
        <Suspense fallback={null}>
          <RepoCadOverlayMesh
            mode={repoCadOverlay}
            xFront={xScene(0)}
            xEnd={xScene(jetParams.engineLengthMm)}
            rOuter={rOuter}
            xCombMid={xScene(0.5 * (layout.xCombStartMm + layout.xCombEndMm))}
          />
        </Suspense>
      )}
    </group>
  );
}
