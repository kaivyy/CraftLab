import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import {
  CAMSHAFT_MM_TO_SCENE,
  computeCamshaftPiston3DEnvelope,
} from '@/modules/camshaft/camEngineLayout';
import { createMillimeterLobeGeometry } from '@/modules/camshaft/camExport';
import { sampleCamProfileAtDegCam } from '@/modules/camshaft/camMath';
import {
  computeMechanismKinematicsAtSample,
  computeValveFloatVisualDisplacement,
} from '@/modules/camshaft/camValvetrainKinematics';
import { computeSliderCrankDepthMm } from '@/modules/camshaft/valveTiming';
import type {
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamUnitSystem,
} from '@/modules/camshaft/types';
import type { VisualizationMode } from '@/stores/useAppStore';

interface CamshaftAssemblyModelProps {
  params: CamshaftDesignParams;
  analysis: CamshaftAnalysisResult;
  assembly: CamshaftAssemblySpec;
  visualizationMode: VisualizationMode;
  explodeProgress: number;
  running: boolean;
  speedMultiplier: number;
  manualCrankDeg: number;
  showDimensions: boolean;
  unitSystem: CamUnitSystem;
  selectedShaftId: string;
  lobeFocusMode: boolean;
  onLiveCrankDegChange?: (degCA: number) => void;
}

const MM_TO_SCENE = CAMSHAFT_MM_TO_SCENE;
const DEG_TO_RAD = Math.PI / 180;

interface BankValvetrainRefs {
  inFollower: THREE.Group | null;
  exFollower: THREE.Group | null;
  inRoller: THREE.Group | null;
  exRoller: THREE.Group | null;
  inRocker: THREE.Group | null;
  exRocker: THREE.Group | null;
  inPushrod: THREE.Mesh | null;
  exPushrod: THREE.Mesh | null;
  inValve: THREE.Group | null;
  exValve: THREE.Group | null;
  inSpring: THREE.Group | null;
  exSpring: THREE.Group | null;
}

function createEmptyBankRefs(): BankValvetrainRefs {
  return {
    inFollower: null,
    exFollower: null,
    inRoller: null,
    exRoller: null,
    inRocker: null,
    exRocker: null,
    inPushrod: null,
    exPushrod: null,
    inValve: null,
    exValve: null,
    inSpring: null,
    exSpring: null,
  };
}

function createHollowShaftGeometry(
  outerR: number,
  innerR: number,
  lengthX: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, Math.max(0.006, outerR), 0, Math.PI * 2, false);
  if (innerR > 0.002 && innerR < outerR * 0.9) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: lengthX,
    bevelEnabled: false,
    curveSegments: 24,
  });
  g.translate(0, 0, -lengthX * 0.5);
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function createHelicalValveSpringGeometry(
  coilR: number,
  height: number,
  wireR: number,
  turns = 5.5
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const safeTurns = Math.max(2.5, Math.min(12, Number.isFinite(turns) ? turns : 5.5));
  const segs = Math.max(48, Math.round(safeTurns * 11));
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = t * safeTurns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(ang) * coilR, t * height, Math.sin(ang) * coilR));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs, wireR, 8, false);
}

function createCamGearWheelGeometry(
  outerR: number,
  innerR: number,
  depth: number,
  teeth: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const rootR = outerR * 0.91;
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const ph = i % 4;
    const r = ph === 1 || ph === 2 ? outerR : rootR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();

  const bore = new THREE.Path();
  bore.absarc(0, 0, Math.max(0.004, innerR), 0, Math.PI * 2, true);
  s.holes.push(bore);

  const webIn = innerR + outerR * 0.14;
  const webOut = rootR - outerR * 0.12;
  const holeR = Math.min((webOut - webIn) * 0.42, outerR * 0.14);
  if (holeR > 0.005) {
    const rMid = (webIn + webOut) * 0.5;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(a) * rMid, Math.sin(a) * rMid, holeR, 0, Math.PI * 2, true);
      s.holes.push(hole);
    }
  }

  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.08,
    bevelSize: outerR * 0.015,
    bevelSegments: 2,
    curveSegments: 12,
  });
  g.translate(0, 0, -depth * 0.5);
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/**
 * Create an OEM arched rocker / finger-follower spine that arches strictly AWAY from the cam lobe
 * (archDir = +1 for overhead seesaw/fork/OHV rockers, -1 for under-cam DOHC finger followers)
 * so the rising cam nose and roller wheel never clip the lever beam.
 */
function createArchedRockerGeometry(
  zPivot: number,
  zEndA: number,
  zEndB: number,
  archDir: 1 | -1,
  rRoller: number,
  beamH: number,
  widthX: number
): THREE.ExtrudeGeometry {
  const zMin = Math.min(zPivot, zEndA, zEndB);
  const zMax = Math.max(zPivot, zEndA, zEndB);
  const zMid = (zMin + zMax) * 0.5;
  const clearY = rRoller * 0.45;
  const spineH = Math.max(beamH * 0.62, rRoller * 0.36);
  const yInner = archDir * clearY;
  const yOuter = archDir * (clearY + spineH);
  const yEndInner = archDir * (clearY * 0.55);
  const yEndOuter = archDir * (clearY * 0.55 + spineH * 0.85);

  const s = new THREE.Shape();
  if (archDir > 0) {
    s.moveTo(zMin, yEndInner);
    s.lineTo(zMin, yEndOuter);
    s.quadraticCurveTo(zMid, yOuter + spineH * 0.32, zMax, yEndOuter);
    s.lineTo(zMax, yEndInner);
    s.quadraticCurveTo(zMid, yInner + spineH * 0.12, zMin, yEndInner);
  } else {
    s.moveTo(zMin, yEndInner);
    s.quadraticCurveTo(zMid, yInner - spineH * 0.12, zMax, yEndInner);
    s.lineTo(zMax, yEndOuter);
    s.quadraticCurveTo(zMid, yOuter - spineH * 0.32, zMin, yEndOuter);
    s.lineTo(zMin, yEndInner);
  }
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: widthX,
    bevelEnabled: true,
    bevelThickness: widthX * 0.08,
    bevelSize: spineH * 0.08,
    bevelSegments: 2,
  });
  g.translate(0, 0, -widthX * 0.5);
  g.rotateY(-Math.PI / 2); // Map shapeX -> +Z in pivot-local coordinates
  g.computeVertexNormals();
  return g;
}

/**
 * Create a slim clevis side-cheek plate connecting the arched rocker spine to the roller axle pin
 * at (0, 0, 0) in roller-local space, leaving the center roller pocket open for the cam lobe nose.
 */
function createRollerClevisCheekGeometry(
  archDir: 1 | -1,
  rRoller: number,
  cheekThicknessX: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const halfW = rRoller * 0.42;
  const yTop = archDir * (rRoller * 0.72);
  const yPin = -archDir * (rRoller * 0.24);
  if (archDir > 0) {
    s.moveTo(-halfW, yPin);
    s.lineTo(halfW, yPin);
    s.lineTo(halfW * 1.15, yTop);
    s.lineTo(-halfW * 1.15, yTop);
  } else {
    s.moveTo(-halfW, yPin);
    s.lineTo(-halfW * 1.15, yTop);
    s.lineTo(halfW * 1.15, yTop);
    s.lineTo(halfW, yPin);
  }
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: cheekThicknessX,
    bevelEnabled: false,
  });
  g.translate(0, 0, -cheekThicknessX * 0.5);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/** Create curved prong/arm geometry connecting rocker fulcrum arch at (0, archY, 0) out to valve tip (dx, archY, dz). */
function createForkProngTubeGeometry(
  dx: number,
  dz: number,
  archY: number,
  radius: number
): THREE.TubeGeometry {
  const pts = [
    new THREE.Vector3(0, archY, dz * 0.08),
    new THREE.Vector3(dx * 0.55, archY * 1.05, dz * 0.52),
    new THREE.Vector3(dx, archY * 0.7, dz),
  ];
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, radius, 8, false);
}

/**
 * Create a closed 2D timing chain / belt loop in the front (Y, Z) sprocket plane
 * wrapping cleanly around the crankshaft sprocket and one bank's camshaft sprocket(s).
 */
function createTimingChainLoopGeometry(
  sprockets: Array<{ y: number; z: number; r: number }>,
  tubeRadius: number
): THREE.TubeGeometry | null {
  if (sprockets.length < 2) return null;
  const cy = sprockets.reduce((a, p) => a + p.y, 0) / sprockets.length;
  const cz = sprockets.reduce((a, p) => a + p.z, 0) / sprockets.length;

  const sorted = [...sprockets].sort(
    (a, b) => Math.atan2(a.y - cy, a.z - cz) - Math.atan2(b.y - cy, b.z - cz)
  );

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const prev = sorted[(i - 1 + sorted.length) % sorted.length];
    const curr = sorted[i];
    const next = sorted[(i + 1) % sorted.length];
    const inAng = Math.atan2(prev.z - curr.z, prev.y - curr.y);
    const outAng = Math.atan2(next.z - curr.z, next.y - curr.y);
    // Walk around outer sector facing away from polygon interior
    const r = curr.r + tubeRadius * 0.7;
    const midOut = Math.atan2(curr.y - cy, curr.z - cz);
    void inAng;
    void outAng;
    const arcSamples = 4;
    const span = sorted.length === 2 ? Math.PI : Math.PI * 0.75;
    for (let k = 0; k <= arcSamples; k++) {
      const a = midOut - span * 0.5 + (k / arcSamples) * span;
      pts.push(new THREE.Vector3(0, cy + (curr.y - cy) + Math.sin(a) * r, curr.z + Math.cos(a) * r));
    }
  }
  if (pts.length < 4) return null;
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, tubeRadius, 8, true);
}

interface ValveAndSpringUnitProps {
  valveOffsetsX: number[];
  valveStemLen: number;
  springRestH: number;
  rValve: number;
  rRetainer: number;
  retainerThickness?: number;
  springGeom: THREE.TubeGeometry;
  isIn: boolean;
  explodeYOffset: number;
  isSpringAlert: boolean;
  setSpringRef: (el: THREE.Group | null) => void;
  setValveRef: (el: THREE.Group | null) => void;
  springMatRefCb: (m: THREE.MeshStandardMaterial | null) => void;
}

/**
 * Downward-opening poppet valve(s) and stationary-bottom-seat helical spring(s).
 * Origin (0,0,0) sits at the closed valve stem tip; valves open along -Y into the chamber.
 */
function ValveAndSpringUnit({
  valveOffsetsX,
  valveStemLen,
  springRestH,
  rValve,
  rRetainer,
  retainerThickness = 0.012,
  springGeom,
  isIn,
  explodeYOffset,
  isSpringAlert,
  setSpringRef,
  setValveRef,
  springMatRefCb,
}: ValveAndSpringUnitProps) {
  return (
    <group>
      {valveOffsetsX.map((vx, idx) => (
        <mesh key={`seat_${idx}`} position={[vx, -springRestH - 0.004, 0]}>
          <cylinderGeometry args={[rRetainer * 1.06, rRetainer * 1.14, 0.008, 18]} />
          <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.28} />
        </mesh>
      ))}

      <group ref={setSpringRef} position={[0, -springRestH + explodeYOffset, 0]}>
        {valveOffsetsX.map((vx, idx) => (
          <mesh key={`spr_${idx}`} position={[vx, 0, 0]} geometry={springGeom}>
            <meshStandardMaterial
              ref={idx === 0 ? springMatRefCb : undefined}
              color={isSpringAlert ? '#F87171' : '#94A3B8'}
              emissive="#DC2626"
              emissiveIntensity={0}
              metalness={0.9}
              roughness={0.22}
            />
          </mesh>
        ))}
      </group>

      <group ref={setValveRef}>
        {valveOffsetsX.map((vx, idx) => (
          <group key={`vlv_${idx}`} position={[vx, 0, 0]}>
            <mesh position={[0, -valveStemLen * 0.5, 0]}>
              <cylinderGeometry args={[rValve * 0.14, rValve * 0.14, valveStemLen, 12]} />
              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
            </mesh>
            <mesh position={[0, -retainerThickness * 0.5, 0]}>
              <cylinderGeometry args={[rRetainer, rRetainer * 0.78, retainerThickness, 18]} />
              <meshStandardMaterial
                color={isIn ? '#0284C7' : '#EA580C'}
                metalness={0.86}
                roughness={0.22}
              />
            </mesh>
            <mesh position={[0, -valveStemLen + 0.005, 0]}>
              <cylinderGeometry args={[rValve * 0.28, rValve, 0.01, 22]} />
              <meshStandardMaterial
                color={isIn ? '#38BDF8' : '#FB923C'}
                metalness={0.88}
                roughness={0.2}
              />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

const _pushrodDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

export function CamshaftAssemblyModel({
  params,
  analysis,
  assembly,
  visualizationMode,
  explodeProgress,
  running,
  speedMultiplier,
  manualCrankDeg,
  showDimensions,
  unitSystem,
  selectedShaftId,
  lobeFocusMode,
  onLiveCrankDegChange,
}: CamshaftAssemblyModelProps) {
  const shaftRefs = useRef<Array<THREE.Group | null>>([]);
  const crankGearRef = useRef<THREE.Group>(null);
  const bank0Refs = useRef<BankValvetrainRefs>(createEmptyBankRefs());
  const bank1Refs = useRef<BankValvetrainRefs>(createEmptyBankRefs());
  const pistonCrown0Ref = useRef<THREE.Group | null>(null);
  const pistonCrown1Ref = useRef<THREE.Group | null>(null);
  const pistonCrownMat0Ref = useRef<THREE.MeshStandardMaterial | null>(null);
  const pistonCrownMat1Ref = useRef<THREE.MeshStandardMaterial | null>(null);
  const dangerPulseMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const hertzMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const springMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);

  const liveCrankDegRef = useRef(manualCrankDeg);
  const lastPushedCrankRef = useRef(manualCrankDeg);
  const uiEmitTimerRef = useRef(0);

  const pistonEnv = useMemo(
    () => computeCamshaftPiston3DEnvelope(params, analysis, assembly),
    [params, analysis, assembly]
  );

  const clipPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);
  const blueprint = assembly.valvetrainBlueprint;
  const hg = blueprint.headGeometry;
  const rockerStyle = blueprint.rockerStyle;

  const visibleShafts = useMemo(() => {
    if (!selectedShaftId || selectedShaftId === 'all') return assembly.shafts;
    const match = assembly.shafts.filter((s) => s.id === selectedShaftId);
    return match.length > 0 ? match : assembly.shafts;
  }, [assembly.shafts, selectedShaftId]);

  const primaryShaft = visibleShafts[0];
  const isDualBankConfig =
    params.engineConfig.startsWith('v') || params.engineConfig.startsWith('boxer');
  const showDualBankCutaway =
    isDualBankConfig && selectedShaftId === 'all' && !lobeFocusMode;

  const resolveBankStations = (targetBankIdx: number) => {
    if (params.valvetrainArch === 'ohv') {
      const sh = visibleShafts[0];
      const inLb = sh?.lobes.find(
        (l) => l.kind === 'intake' && (targetBankIdx === 0 ? l.bankIndex === 0 : l.bankIndex === 1)
      );
      const exLb = sh?.lobes.find(
        (l) => l.kind === 'exhaust' && (targetBankIdx === 0 ? l.bankIndex === 0 : l.bankIndex === 1)
      );
      return { intakeShaft: sh, exhaustShaft: sh, inLobe: inLb, exLobe: exLb };
    }
    const bankShafts = visibleShafts.filter((s) => s.bankIndex === targetBankIdx);
    const inSh =
      bankShafts.find((s) => s.role === 'intake') ??
      bankShafts.find((s) => s.role === 'combined') ??
      (targetBankIdx === 0
        ? visibleShafts.find((s) => s.role === 'intake') ?? visibleShafts[0]
        : undefined);
    const exSh =
      bankShafts.find((s) => s.role === 'exhaust') ??
      bankShafts.find((s) => s.role === 'combined') ??
      (targetBankIdx === 0
        ? visibleShafts.find((s) => s.role === 'exhaust') ?? visibleShafts[0]
        : undefined);
    return {
      intakeShaft: inSh,
      exhaustShaft: exSh,
      inLobe: inSh?.lobes.find((l) => l.kind === 'intake'),
      exLobe: exSh?.lobes.find((l) => l.kind === 'exhaust'),
    };
  };

  const b0 = resolveBankStations(0);
  const b1 = showDualBankCutaway
    ? resolveBankStations(1)
    : { intakeShaft: undefined, exhaustShaft: undefined, inLobe: undefined, exLobe: undefined };

  const finitePosMm = (v: number | undefined, fallback: number, min = 1) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, v) : fallback;
  const baseDiaMm = finitePosMm(params.baseCircleDiameterMm, 32, 10);
  const shaftDiaMm = finitePosMm(params.shaftDiameterMm, 22, 8);
  const coreBoreMm = Math.max(
    0,
    Math.min(shaftDiaMm - 2, typeof params.shaftCoreBoreMm === 'number' && Number.isFinite(params.shaftCoreBoreMm) ? params.shaftCoreBoreMm : 0)
  );
  const journalDiaMm = finitePosMm(params.journalDiameterMm, 28, 10);
  const journalWMm = finitePosMm(params.journalWidthMm, 15, 4);
  const lobeWMm = finitePosMm(params.lobeWidthMm, 12, 4);
  const rollerRadMm = finitePosMm(params.rollerRadiusMm, 7.5, 4);
  const tappetFaceDiaMm = finitePosMm(params.tappetFaceDiameterMm, 24, 10);
  const boreMmSafe = finitePosMm(params.boreMm, 80, 20);

  const rBase = baseDiaMm * 0.5 * MM_TO_SCENE;
  const rShaft = shaftDiaMm * 0.5 * MM_TO_SCENE;
  const rShaftCore = coreBoreMm * 0.5 * MM_TO_SCENE;
  const rJournal = journalDiaMm * 0.5 * MM_TO_SCENE;
  const journalW = journalWMm * MM_TO_SCENE;
  const lobeW = lobeWMm * MM_TO_SCENE;
  const rRoller = rollerRadMm * MM_TO_SCENE;
  const rTappetFace = tappetFaceDiaMm * 0.5 * MM_TO_SCENE;
  const rBore = boreMmSafe * 0.5 * MM_TO_SCENE;
  const inMaxLift = analysis.timingCard.intakePeakValveLiftMm * MM_TO_SCENE;
  const springRestH = hg.springRestHeightMm * MM_TO_SCENE;
  const springCoilR = hg.springCoilRadiusMm * MM_TO_SCENE;
  const springWireR = hg.springWireRadiusMm * MM_TO_SCENE;
  const springActiveCoils = hg.springActiveCoils;
  const springMinScaleRatio = hg.springMinScaleRatio;
  const rRetainer = hg.retainerRadiusMm * MM_TO_SCENE;
  const retainerThickness = Math.max(
    0.0085,
    Math.min(0.015, 0.0085 + ((params.effectiveValvetrainMassG - 35) / 145) * 0.0065)
  );
  const valveStemLen = hg.valveStemLengthMm * MM_TO_SCENE;
  const valveTipDrop = hg.valveTipDropBelowPivotMm * MM_TO_SCENE;
  const rInValve = Math.max(0.022, params.intakeValveDiaMm * 0.5 * MM_TO_SCENE);
  const rExValve = Math.max(0.02, params.exhaustValveDiaMm * 0.5 * MM_TO_SCENE);
  const primaryLenScene = (visibleShafts[0]?.lengthMm ?? 120) * MM_TO_SCENE + 0.06;

  const inPairHalfX = hg.intakePairHalfXMm * MM_TO_SCENE;
  const exPairHalfX = hg.exhaustPairHalfXMm * MM_TO_SCENE;

  const isFinger = rockerStyle === 'finger_follower';
  const isOhv = rockerStyle === 'ohv_pushrod_rocker';
  const isSeesawOrFork =
    rockerStyle === 'seesaw_rocker' || rockerStyle === 'forked_y_rocker';
  const isLeverStyle = isFinger || isOhv || isSeesawOrFork;
  const rockerReachesInward = hg.rockerReachesInward;

  const inDCamLever = Math.max(0.032, hg.intakeCamLeverMm * MM_TO_SCENE);
  const inDValveLever = Math.max(0.035, hg.intakeValveLeverMm * MM_TO_SCENE);
  const exDCamLever = Math.max(0.032, hg.exhaustCamLeverMm * MM_TO_SCENE);
  const exDValveLever = Math.max(0.035, hg.exhaustValveLeverMm * MM_TO_SCENE);

  const ohvHeadLiftH = pistonEnv.ohvHeadLiftHMm * MM_TO_SCENE;

  // Axially center each cutaway bank's valves inside its cylinder bore
  const computeBankOffsetsX = (st: ReturnType<typeof resolveBankStations>) => {
    const midX =
      st.inLobe && st.exLobe
        ? ((st.inLobe.axialXMm + st.exLobe.axialXMm) * 0.5) * MM_TO_SCENE
        : (st.inLobe?.axialXMm ?? 0) * MM_TO_SCENE;
    const inOffX = st.inLobe
      ? midX + hg.intakeHeadCenterXMm * MM_TO_SCENE - st.inLobe.axialXMm * MM_TO_SCENE
      : 0;
    const exOffX = st.exLobe
      ? midX + hg.exhaustHeadCenterXMm * MM_TO_SCENE - st.exLobe.axialXMm * MM_TO_SCENE
      : 0;
    return { midX, inOffX, exOffX };
  };
  const b0OffX = computeBankOffsetsX(b0);
  const b1OffX = computeBankOffsetsX(b1);

  const camGearOuterR = pistonEnv.camGearOuterR;
  const crankGearOuterR = pistonEnv.crankGearOuterR;

  const geoms = useMemo(() => {
    const inLobe = createMillimeterLobeGeometry(analysis.intakeProfile, params.lobeWidthMm);
    inLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    inLobe.computeVertexNormals();

    const exLobe = createMillimeterLobeGeometry(analysis.exhaustProfile, params.lobeWidthMm);
    exLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    exLobe.computeVertexNormals();

    const shaftCore = createHollowShaftGeometry(rShaft, rShaftCore, primaryLenScene);
    const camGear = createCamGearWheelGeometry(camGearOuterR, rShaft * 0.72, lobeW * 0.9, 40);
    const crankGear = createCamGearWheelGeometry(crankGearOuterR, rShaft * 0.62, lobeW * 0.9, 20);
    const spring = createHelicalValveSpringGeometry(
      springCoilR,
      springRestH,
      springWireR,
      springActiveCoils
    );

    const leverH = Math.max(0.014, rBase * 0.34);
    const leverW = lobeW * 0.78;
    const archDir: 1 | -1 = isFinger ? -1 : 1;
    const posSideInLever = isFinger
      ? createArchedRockerGeometry(0, -inDCamLever, -inDValveLever, -1, rRoller, leverH, leverW)
      : isOhv
        ? createArchedRockerGeometry(0, -inDCamLever, inDValveLever, 1, rRoller, leverH, leverW)
        : rockerReachesInward
          ? createArchedRockerGeometry(0, inDCamLever, -inDValveLever, 1, rRoller, leverH, leverW)
          : createArchedRockerGeometry(0, -inDCamLever, 0.15 * rRoller, 1, rRoller, leverH, leverW);

    const negSideExLever = isFinger
      ? createArchedRockerGeometry(0, exDCamLever, exDValveLever, -1, rRoller, leverH, leverW)
      : isOhv
        ? createArchedRockerGeometry(0, -exDCamLever, exDValveLever, 1, rRoller, leverH, leverW)
        : rockerReachesInward
          ? createArchedRockerGeometry(0, -exDCamLever, exDValveLever, 1, rRoller, leverH, leverW)
          : createArchedRockerGeometry(0, exDCamLever, -0.15 * rRoller, 1, rRoller, leverH, leverW);

    const ohvNegInLever = createArchedRockerGeometry(
      0,
      -inDValveLever,
      inDCamLever,
      1,
      rRoller,
      leverH,
      leverW
    );
    const ohvNegExLever = createArchedRockerGeometry(
      0,
      -exDValveLever,
      exDCamLever,
      1,
      rRoller,
      leverH,
      leverW
    );

    const clevisCheek = createRollerClevisCheekGeometry(archDir, rRoller, Math.max(0.004, lobeW * 0.14));

    const prongR = Math.max(0.0055, leverH * 0.32);
    const prongArchY = rRoller * 0.52;
    const inValPivotZ = rockerReachesInward ? -inDValveLever : inDValveLever;
    const exValPivotZ = rockerReachesInward ? exDValveLever : -exDValveLever;
    const inArmOffsets = blueprint.intakeValvesPerCyl === 2 ? [-inPairHalfX, inPairHalfX] : [0];
    const exArmOffsets = blueprint.exhaustValvesPerCyl === 2 ? [-exPairHalfX, exPairHalfX] : [0];

    const b0InArms = inArmOffsets.map((vx) =>
      createForkProngTubeGeometry(b0OffX.inOffX + vx, inValPivotZ, prongArchY, prongR)
    );
    const b0ExArms = exArmOffsets.map((vx) =>
      createForkProngTubeGeometry(b0OffX.exOffX + vx, exValPivotZ, prongArchY, prongR)
    );
    const b1InArms = inArmOffsets.map((vx) =>
      createForkProngTubeGeometry(b1OffX.inOffX + vx, -inValPivotZ, prongArchY, prongR)
    );
    const b1ExArms = exArmOffsets.map((vx) =>
      createForkProngTubeGeometry(b1OffX.exOffX + vx, -exValPivotZ, prongArchY, prongR)
    );

    // Front timing chain drive loops per visible cylinder bank (tube sweeps only)
    const chainLoops: THREE.TubeGeometry[] = [];
    const chainTubeR = Math.max(0.0042, lobeW * 0.2);
    const banks = Array.from(new Set(visibleShafts.map((s) => s.bankIndex)));
    for (const bIdx of banks) {
      const shs = visibleShafts.filter((s) => s.bankIndex === bIdx);
      const sprockets = [
        { y: 0, z: 0, r: crankGearOuterR },
        ...shs.map((s) => ({
          y: s.positionOffsetMm[1] * MM_TO_SCENE,
          z: s.positionOffsetMm[2] * MM_TO_SCENE,
          r: camGearOuterR,
        })),
      ];
      const loopGeom = createTimingChainLoopGeometry(sprockets, chainTubeR);
      if (loopGeom) chainLoops.push(loopGeom);
    }

    return {
      inLobe,
      exLobe,
      shaftCore,
      camGear,
      crankGear,
      spring,
      posSideInLever,
      negSideExLever,
      ohvNegInLever,
      ohvNegExLever,
      clevisCheek,
      b0InArms,
      b0ExArms,
      b1InArms,
      b1ExArms,
      chainLoops,
    };
  }, [
    analysis.intakeProfile,
    analysis.exhaustProfile,
    params.lobeWidthMm,
    blueprint.intakeValvesPerCyl,
    blueprint.exhaustValvesPerCyl,
    isFinger,
    isOhv,
    rockerReachesInward,
    inDCamLever,
    inDValveLever,
    exDCamLever,
    exDValveLever,
    inPairHalfX,
    exPairHalfX,
    b0OffX.inOffX,
    b0OffX.exOffX,
    b1OffX.inOffX,
    b1OffX.exOffX,
    rRoller,
    rBase,
    rJournal,
    rShaft,
    rShaftCore,
    primaryLenScene,
    camGearOuterR,
    crankGearOuterR,
    lobeW,
    springCoilR,
    springWireR,
    springRestH,
    springActiveCoils,
    visibleShafts,
  ]);

  useEffect(() => {
    return () => {
      geoms.inLobe.dispose();
      geoms.exLobe.dispose();
      geoms.shaftCore.dispose();
      geoms.camGear.dispose();
      geoms.crankGear.dispose();
      geoms.spring.dispose();
      geoms.posSideInLever.dispose();
      geoms.negSideExLever.dispose();
      geoms.ohvNegInLever.dispose();
      geoms.ohvNegExLever.dispose();
      geoms.clevisCheek.dispose();
      for (const a of [...geoms.b0InArms, ...geoms.b0ExArms, ...geoms.b1InArms, ...geoms.b1ExArms]) {
        a.dispose();
      }
      for (const c of geoms.chainLoops) c.dispose();
    };
  }, [geoms]);

  // Curvature outline points on Cylinder #1 Intake lobe so mechanics see curvature safety right on 3D lobe
  const inLobeOutlinePts = useMemo(() => {
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < analysis.intakeProfile.length; i += 2) {
      const p = analysis.intakeProfile[i];
      pts.push([lobeW * 0.53, p.camXMm * MM_TO_SCENE, p.camYMm * MM_TO_SCENE]);
    }
    if (pts.length > 0) pts.push(pts[0]);
    return pts;
  }, [analysis.intakeProfile, lobeW]);

  // Fit bounding box across Crankshaft + All Active Banks + Sprockets
  const { fitScale, centerOffsetX, centerOffsetY, centerOffsetZ } = useMemo(() => {
    if (lobeFocusMode && b0.intakeShaft && b0.inLobe) {
      const sy = b0.intakeShaft.positionOffsetMm[1] * MM_TO_SCENE;
      const sz = b0.intakeShaft.positionOffsetMm[2] * MM_TO_SCENE;
      const lx = b0.inLobe.axialXMm * MM_TO_SCENE;
      const focusScale = Math.max(1.3, Math.min(2.85, 0.72 / Math.max(0.08, rBase + inMaxLift)));
      return {
        fitScale: focusScale,
        centerOffsetX: -lx * focusScale,
        centerOffsetY: -(sy - springRestH * 0.32) * focusScale,
        centerOffsetZ: -sz * focusScale,
      };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = -crankGearOuterR - 0.08;
    let maxY = crankGearOuterR + 0.08;
    let minZ = -crankGearOuterR - 0.08;
    let maxZ = crankGearOuterR + 0.08;
    for (const sh of visibleShafts) {
      minX = Math.min(minX, sh.xStartMm * MM_TO_SCENE);
      maxX = Math.max(maxX, sh.xEndMm * MM_TO_SCENE + 0.14);
      const sy = sh.positionOffsetMm[1] * MM_TO_SCENE;
      const sz = sh.positionOffsetMm[2] * MM_TO_SCENE;
      minY = Math.min(minY, sy - valveStemLen - 0.16);
      maxY = Math.max(maxY, sy + (isOhv ? ohvHeadLiftH + 0.16 : camGearOuterR + 0.12));
      minZ = Math.min(minZ, sz - rBore * 1.15 - camGearOuterR);
      maxZ = Math.max(maxZ, sz + rBore * 1.15 + camGearOuterR);
    }
    const spanX = Math.max(0.36, maxX - minX + 0.24);
    const spanY = Math.max(0.4, maxY - minY + 0.16);
    const spanZ = Math.max(0.4, maxZ - minZ + 0.2);
    const scale = Math.max(0.3, Math.min(1.6, 1.78 / Math.max(spanX, spanY * 1.12, spanZ)));
    const midX = (maxX + minX) * 0.5;
    const midY = (maxY + minY) * 0.5;
    const midZ = (maxZ + minZ) * 0.5;
    return {
      fitScale: scale,
      centerOffsetX: -midX * scale,
      centerOffsetY: -midY * scale,
      centerOffsetZ: -midZ * scale,
    };
  }, [
    visibleShafts,
    lobeFocusMode,
    b0.intakeShaft,
    b0.inLobe,
    rBase,
    inMaxLift,
    springRestH,
    valveStemLen,
    isOhv,
    ohvHeadLiftH,
    rBore,
    crankGearOuterR,
    camGearOuterR,
  ]);

  const animatePushrodMesh = (
    mesh: THREE.Mesh | null,
    bankIdx: 0 | 1,
    headOffsetX: number,
    dCamLever: number,
    dValveLever: number,
    camY: number,
    sinAlpha: number
  ) => {
    if (!mesh) return;
    const yRockerPivot = ohvHeadLiftH + rRoller * 1.1;
    const cosAlpha = Math.sqrt(Math.max(0.01, 1 - sinAlpha * sinAlpha));
    const shPosY = (primaryShaft?.positionOffsetMm[1] ?? 0) * MM_TO_SCENE;
    const lobeForBank = bankIdx === 0 ? b0.inLobe : b1.inLobe;
    const ohvBankRad = (lobeForBank?.contactAngleDeg ?? 0) * DEG_TO_RAD;
    const ohvSide: 1 | -1 = isDualBankConfig ? (bankIdx === 0 ? -1 : 1) : 1;
    const camPerpScene = isDualBankConfig ? Math.abs(shPosY * Math.sin(ohvBankRad)) : 0;
    const ohvCupZ = isDualBankConfig ? ohvSide * (camPerpScene - (dCamLever + dValveLever)) : 0;
    const eccZ =
      (bankIdx === 1 ? -1 : 1) *
      (typeof params.followerOffsetMm === 'number' && Number.isFinite(params.followerOffsetMm)
        ? params.followerOffsetMm
        : 0) *
      MM_TO_SCENE;
    const botX = 0;
    const botY = rBase + camY + rRoller * 1.6 + explodeProgress * 0.08;
    const botZ = eccZ;
    const topX = headOffsetX;
    const topY = yRockerPivot + explodeProgress * 0.14 + dCamLever * sinAlpha;
    const topZ = ohvCupZ + ohvSide * dCamLever * (1 - cosAlpha);
    const dx = topX - botX;
    const dy = topY - botY;
    const dz = topZ - botZ;
    const len = Math.max(0.01, Math.hypot(dx, dy, dz));
    mesh.position.set((botX + topX) * 0.5, (botY + topY) * 0.5, (botZ + topZ) * 0.5);
    mesh.scale.set(1, len, 1);
    _pushrodDir.set(dx / len, dy / len, dz / len);
    mesh.quaternion.setFromUnitVectors(_upAxis, _pushrodDir);
  };

  const animateBankRefs = (
    refs: BankValvetrainRefs,
    inLobe: typeof b0.inLobe,
    exLobe: typeof b0.exLobe,
    bankIdx: 0 | 1,
    offX: { inOffX: number; exOffX: number },
    degCam: number
  ) => {
    const bankMirror: 1 | -1 = bankIdx === 0 ? 1 : -1;
    const ohvSide: 1 | -1 = isDualBankConfig ? (bankIdx === 0 ? -1 : 1) : 1;
    const inSample = inLobe
      ? sampleCamProfileAtDegCam(analysis.intakeProfile, degCam - inLobe.camPhaseDeg)
      : null;
    const exSample = exLobe
      ? sampleCamProfileAtDegCam(analysis.exhaustProfile, degCam - exLobe.camPhaseDeg)
      : null;

    const inCamLiftMm = inSample?.camLiftMm ?? 0;
    const exCamLiftMm = exSample?.camLiftMm ?? 0;
    const inFloat = computeValveFloatVisualDisplacement({
      isRunning: running,
      liveRpm: params.designRpm,
      predictedValveFloatRpm: analysis.dynamics.predictedValveFloatRpm,
      valveLiftMm: inSample?.valveLiftMm ?? 0,
      peakValveLiftMm: analysis.timingCard.intakePeakValveLiftMm,
      lobeLocalCamDeg: inLobe ? degCam - inLobe.camPhaseDeg : 180,
    });
    const exFloat = computeValveFloatVisualDisplacement({
      isRunning: running,
      liveRpm: params.designRpm,
      predictedValveFloatRpm: analysis.dynamics.predictedValveFloatRpm,
      valveLiftMm: exSample?.valveLiftMm ?? 0,
      peakValveLiftMm: analysis.timingCard.exhaustPeakValveLiftMm,
      lobeLocalCamDeg: exLobe ? degCam - exLobe.camPhaseDeg : 180,
    });
    const inKin = computeMechanismKinematicsAtSample({
      camLiftMm: inCamLiftMm,
      valveLiftMm: inFloat.effectiveValveLiftMm,
      camLeverMm: inDCamLever / MM_TO_SCENE,
    });
    const exKin = computeMechanismKinematicsAtSample({
      camLiftMm: exCamLiftMm,
      valveLiftMm: exFloat.effectiveValveLiftMm,
      camLeverMm: exDCamLever / MM_TO_SCENE,
    });

    const inCamY = inCamLiftMm * MM_TO_SCENE;
    const exCamY = exCamLiftMm * MM_TO_SCENE;
    const inSinAlpha = inKin.leverSinAlpha;
    const exSinAlpha = exKin.leverSinAlpha;
    const inValveDispY = inKin.valveDisplacementMm * MM_TO_SCENE;
    const exValveDispY = exKin.valveDisplacementMm * MM_TO_SCENE;
    const rollerRollRad = (degCam * DEG_TO_RAD * rBase) / Math.max(0.005, rRoller);

    if (isLeverStyle) {
      if (isFinger) {
        if (refs.inRocker) refs.inRocker.rotation.x = -Math.asin(inSinAlpha) * bankMirror;
        if (refs.exRocker) refs.exRocker.rotation.x = Math.asin(exSinAlpha) * bankMirror;
      } else if (isOhv) {
        if (refs.inRocker) refs.inRocker.rotation.x = ohvSide * Math.asin(inSinAlpha);
        if (refs.exRocker) refs.exRocker.rotation.x = ohvSide * Math.asin(exSinAlpha);
        if (refs.inFollower) refs.inFollower.position.y = rBase + inCamY + explodeProgress * 0.08;
        if (refs.exFollower) refs.exFollower.position.y = rBase + exCamY + explodeProgress * 0.08;
        animatePushrodMesh(
          refs.inPushrod,
          bankIdx,
          offX.inOffX,
          inDCamLever,
          inDValveLever,
          inCamY,
          inSinAlpha
        );
        animatePushrodMesh(
          refs.exPushrod,
          bankIdx,
          offX.exOffX,
          exDCamLever,
          exDValveLever,
          exCamY,
          exSinAlpha
        );
      } else if (rockerReachesInward) {
        if (refs.inRocker) refs.inRocker.rotation.x = -Math.asin(inSinAlpha) * bankMirror;
        if (refs.exRocker) refs.exRocker.rotation.x = Math.asin(exSinAlpha) * bankMirror;
      } else {
        if (refs.inRocker) refs.inRocker.rotation.x = Math.asin(inSinAlpha) * bankMirror;
        if (refs.exRocker) refs.exRocker.rotation.x = -Math.asin(exSinAlpha) * bankMirror;
      }

      if (refs.inRoller) refs.inRoller.rotation.x = rollerRollRad;
      if (refs.exRoller) refs.exRoller.rotation.x = rollerRollRad;
      if (refs.inValve) refs.inValve.position.y = -inValveDispY - explodeProgress * 0.16;
      if (refs.exValve) refs.exValve.position.y = -exValveDispY - explodeProgress * 0.16;
      if (refs.inSpring) {
        refs.inSpring.scale.y = Math.max(
          springMinScaleRatio,
          (springRestH - inValveDispY) / springRestH
        );
      }
      if (refs.exSpring) {
        refs.exSpring.scale.y = Math.max(
          springMinScaleRatio,
          (springRestH - exValveDispY) / springRestH
        );
      }
    } else {
      if (refs.inFollower) refs.inFollower.position.y = -(rBase + inCamY) - explodeProgress * 0.09;
      if (refs.exFollower) refs.exFollower.position.y = -(rBase + exCamY) - explodeProgress * 0.09;
      if (refs.inRoller) refs.inRoller.rotation.x = -rollerRollRad;
      if (refs.exRoller) refs.exRoller.rotation.x = -rollerRollRad;
      if (refs.inValve) refs.inValve.position.y = -inValveDispY - explodeProgress * 0.18;
      if (refs.exValve) refs.exValve.position.y = -exValveDispY - explodeProgress * 0.18;
      if (refs.inSpring) {
        refs.inSpring.scale.y = Math.max(
          springMinScaleRatio,
          (springRestH - inValveDispY) / springRestH
        );
      }
      if (refs.exSpring) {
        refs.exSpring.scale.y = Math.max(
          springMinScaleRatio,
          (springRestH - exValveDispY) / springRestH
        );
      }
    }
  };

  const updatePistonCrownRef = (
    crownGroup: THREE.Group | null,
    crownMat: THREE.MeshStandardMaterial | null,
    inLobe: typeof b0.inLobe,
    exLobe: typeof b0.exLobe,
    degCA: number,
    degCam: number
  ) => {
    if (!crownGroup) return;
    const degCABank = degCA - (inLobe?.crankFiringDeg ?? 0);
    const depthMm = computeSliderCrankDepthMm(
      degCABank * DEG_TO_RAD,
      pistonEnv.strokeMm,
      pistonEnv.conRodLengthMm,
      1.35
    );
    crownGroup.position.y = pistonEnv.computePistonCrownTopY(depthMm);

    if (crownMat) {
      const inSample = inLobe
        ? sampleCamProfileAtDegCam(analysis.intakeProfile, degCam - inLobe.camPhaseDeg)
        : null;
      const exSample = exLobe
        ? sampleCamProfileAtDegCam(analysis.exhaustProfile, degCam - exLobe.camPhaseDeg)
        : null;
      const inPtv =
        depthMm +
        pistonEnv.nominalDeckClearanceMm +
        pistonEnv.seatRecessMm -
        (inSample?.valveLiftMm ?? 0) * pistonEnv.cosValvePtv;
      const exPtv =
        depthMm +
        pistonEnv.nominalDeckClearanceMm +
        pistonEnv.seatRecessMm -
        (exSample?.valveLiftMm ?? 0) * pistonEnv.cosValvePtv;
      const minPtv = Math.min(inPtv, exPtv);
      if (minPtv < 1.5) {
        crownMat.color.setHex(0xef4444);
        crownMat.emissive.setHex(0xdc2626);
        crownMat.emissiveIntensity = 0.35;
      } else if (minPtv < 2.0) {
        crownMat.color.setHex(0xf59e0b);
        crownMat.emissive.setHex(0xd97706);
        crownMat.emissiveIntensity = 0.2;
      } else {
        crownMat.color.setHex(0x94a3b8);
        crownMat.emissive.setHex(0x000000);
        crownMat.emissiveIntensity = 0;
      }
    }
  };

  useEffect(() => {
    if (!running || manualCrankDeg !== lastPushedCrankRef.current) {
      liveCrankDegRef.current = manualCrankDeg;
      lastPushedCrankRef.current = manualCrankDeg;
    }
    if (!running) {
      const degCam = manualCrankDeg * 0.5;
      updatePistonCrownRef(
        pistonCrown0Ref.current,
        pistonCrownMat0Ref.current,
        b0.inLobe,
        b0.exLobe,
        manualCrankDeg,
        degCam
      );
      if (showDualBankCutaway) {
        updatePistonCrownRef(
          pistonCrown1Ref.current,
          pistonCrownMat1Ref.current,
          b1.inLobe,
          b1.exLobe,
          manualCrankDeg,
          degCam
        );
      }
    }
  }, [
    running,
    manualCrankDeg,
    showDualBankCutaway,
    analysis,
    pistonEnv,
    b0.inLobe,
    b0.exLobe,
    b1.inLobe,
    b1.exLobe,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    if (running) {
      const degPerSec = 95 * speedMultiplier * Math.max(0.35, params.designRpm / 6000);
      liveCrankDegRef.current = (liveCrankDegRef.current + degPerSec * dt) % 720;
      uiEmitTimerRef.current += dt;
      if (onLiveCrankDegChange && uiEmitTimerRef.current >= 0.08) {
        uiEmitTimerRef.current = 0;
        const rounded = Math.round(liveCrankDegRef.current);
        lastPushedCrankRef.current = rounded;
        onLiveCrankDegChange(rounded);
      }
    } else {
      liveCrankDegRef.current = manualCrankDeg;
      lastPushedCrankRef.current = manualCrankDeg;
    }

    const degCA = liveCrankDegRef.current;
    const degCam = degCA * 0.5;

    for (let i = 0; i < visibleShafts.length; i++) {
      const g = shaftRefs.current[i];
      if (g) g.rotation.x = -degCam * DEG_TO_RAD;
    }
    if (crankGearRef.current) {
      crankGearRef.current.rotation.x = -degCA * DEG_TO_RAD;
    }

    animateBankRefs(bank0Refs.current, b0.inLobe, b0.exLobe, 0, b0OffX, degCam);
    updatePistonCrownRef(
      pistonCrown0Ref.current,
      pistonCrownMat0Ref.current,
      b0.inLobe,
      b0.exLobe,
      degCA,
      degCam
    );
    if (showDualBankCutaway) {
      animateBankRefs(bank1Refs.current, b1.inLobe, b1.exLobe, 1, b1OffX, degCam);
      updatePistonCrownRef(
        pistonCrown1Ref.current,
        pistonCrownMat1Ref.current,
        b1.inLobe,
        b1.exLobe,
        degCA,
        degCam
      );
    }

    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(state.clock.elapsedTime * 7.5));
    const hasLobeDanger = analysis.dangers.hasUndercut;
    for (const mat of dangerPulseMatRefs.current) {
      if (mat) mat.emissiveIntensity = hasLobeDanger ? pulse * 1.15 : 0;
    }
    for (const mat of hertzMatRefs.current) {
      if (mat) mat.emissiveIntensity = analysis.dangers.hasHertzDanger ? pulse * 1.1 : 0;
    }
    for (const mat of springMatRefs.current) {
      if (mat) {
        mat.emissiveIntensity =
          analysis.dangers.hasValveFloat || analysis.dangers.hasCoilBind ? pulse * 1.25 : 0;
      }
    }
  });

  const isSection = visualizationMode === 'section';
  const wireframe = visualizationMode === 'wireframe';
  const transparent = visualizationMode === 'transparent' || visualizationMode === 'xray';
  const opacity =
    visualizationMode === 'xray' ? 0.38 : visualizationMode === 'transparent' ? 0.58 : 1;
  const clipPlanes = isSection ? [clipPlane] : [];
  const isSpringAlert = analysis.dangers.hasValveFloat || analysis.dangers.hasCoilBind;

  const fmtDim = (mm: number) =>
    unitSystem === 'imperial' ? `${(mm / 25.4).toFixed(3)} in` : `${mm.toFixed(1)} mm`;

  const renderFollowerStation = (
    bankIdx: 0 | 1,
    role: 'intake' | 'exhaust',
    shaft: (typeof assembly.shafts)[number] | undefined,
    lobe: (typeof b0)['inLobe'],
    bankRefs: React.MutableRefObject<BankValvetrainRefs>,
    headOffsetX: number,
    rValve: number
  ) => {
    if (!shaft || !lobe) return null;
    const isIn = role === 'intake';
    const bankMirror: 1 | -1 = bankIdx === 0 ? 1 : -1;
    const xPos = lobe.axialXMm * MM_TO_SCENE;
    const shPos = shaft.positionOffsetMm;
    const pairHalfX = isIn ? inPairHalfX : exPairHalfX;
    const valveCount = isIn ? blueprint.intakeValvesPerCyl : blueprint.exhaustValvesPerCyl;
    const valveOffsetsX = valveCount === 2 ? [-pairHalfX, pairHalfX] : [0];
    const dCamLever = isIn ? inDCamLever : exDCamLever;
    const dValveLever = isIn ? inDValveLever : exDValveLever;
    const baseTiltDeg = isIn ? blueprint.intakeValveTiltDeg : blueprint.exhaustValveTiltDeg;
    const valveTiltRad = baseTiltDeg * bankMirror * DEG_TO_RAD;
    const zSign = (isIn ? 1 : -1) * bankMirror;
    const matIdx = bankIdx * 2 + (isIn ? 0 : 1);
    const isDirectRoller =
      !isOhv && !isFinger && !isSeesawOrFork && params.followerType === 'roller_follower';
    const isMushroom = params.followerType === 'mushroom_tappet';

    const setFollower = (el: THREE.Group | null) => {
      if (isIn) bankRefs.current.inFollower = el;
      else bankRefs.current.exFollower = el;
    };
    const setRoller = (el: THREE.Group | null) => {
      if (isIn) bankRefs.current.inRoller = el;
      else bankRefs.current.exRoller = el;
    };
    const setRocker = (el: THREE.Group | null) => {
      if (isIn) bankRefs.current.inRocker = el;
      else bankRefs.current.exRocker = el;
    };
    const setValve = (el: THREE.Group | null) => {
      if (isIn) bankRefs.current.inValve = el;
      else bankRefs.current.exValve = el;
    };
    const setSpring = (el: THREE.Group | null) => {
      if (isIn) bankRefs.current.inSpring = el;
      else bankRefs.current.exSpring = el;
    };
    const setPushrod = (el: THREE.Mesh | null) => {
      if (isIn) bankRefs.current.inPushrod = el;
      else bankRefs.current.exPushrod = el;
    };

    // 1. OHV Pushrod + Symmetric Bore-Centered Seesaw Rocker + Compact Canted Valve
    if (isOhv) {
      const ohvBankRad = lobe.contactAngleDeg * DEG_TO_RAD;
      const ohvSide: 1 | -1 = isDualBankConfig ? (bankIdx === 0 ? -1 : 1) : 1;
      const camPerpScene = isDualBankConfig ? Math.abs(shPos[1] * MM_TO_SCENE * Math.sin(ohvBankRad)) : 0;
      const ohvCupZ = isDualBankConfig ? ohvSide * (camPerpScene - (dCamLever + dValveLever)) : 0;
      const ohvPivotZ = ohvCupZ + ohvSide * dCamLever;
      const ohvValveTipZ = ohvCupZ + ohvSide * (dCamLever + dValveLever);
      const yRockerPivot = ohvHeadLiftH + rRoller * 1.1;
      const pushrodBotY = rBase + rRoller * 1.6;
      const pushrodDy = yRockerPivot - pushrodBotY;
      const pushrodLen = Math.hypot(headOffsetX, pushrodDy, ohvCupZ);
      const pushrodTiltZ = -Math.atan2(headOffsetX, pushrodDy);
      const ohvLeverGeom =
        ohvSide > 0
          ? isIn
            ? geoms.posSideInLever
            : geoms.negSideExLever
          : isIn
            ? geoms.ohvNegInLever
            : geoms.ohvNegExLever;

      return (
        <group
          key={`station_b${bankIdx}_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[ohvBankRad, 0, 0]}
        >
          <group
            ref={setFollower}
            position={[0, rBase, (bankIdx === 1 ? -1 : 1) * params.followerOffsetMm * MM_TO_SCENE]}
          >
            <group position={[0, rRoller, 0]}>
              <group ref={setRoller}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rRoller * 0.85, rRoller * 0.85, lobeW * 0.88, 20]} />
                  <meshStandardMaterial
                    ref={(m) => {
                      hertzMatRefs.current[matIdx] = m;
                    }}
                    color={analysis.dangers.hasHertzDanger ? '#FCA5A5' : '#E2E8F0'}
                    emissive="#EF4444"
                    emissiveIntensity={0}
                    metalness={0.94}
                    roughness={0.14}
                  />
                </mesh>
              </group>
              <mesh position={[0, rRoller * 0.9, 0]}>
                <cylinderGeometry args={[rRoller * 0.65, rRoller * 0.65, rRoller * 1.1, 16]} />
                <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.26} />
              </mesh>
            </group>
          </group>
          <mesh
            ref={setPushrod}
            position={[headOffsetX * 0.5, pushrodBotY + pushrodDy * 0.5, ohvCupZ * 0.5]}
            scale={[1, pushrodLen, 1]}
            rotation={[0, 0, pushrodTiltZ]}
          >
            <cylinderGeometry args={[rRoller * 0.24, rRoller * 0.24, 1, 12]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
          </mesh>

          <group position={[headOffsetX, 0, 0]}>
            <mesh
              position={[0, yRockerPivot + explodeProgress * 0.14, ohvPivotZ]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[rRoller * 0.44, rRoller * 0.44, lobeW * 1.45, 16]} />
              <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
            </mesh>

            <group
              ref={setRocker}
              position={[0, yRockerPivot + explodeProgress * 0.14, ohvPivotZ]}
            >
              <mesh geometry={ohvLeverGeom}>
                <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
              </mesh>
              <mesh position={[0, (rRoller * 0.45 - valveTipDrop) * 0.5, ohvSide * dValveLever]}>
                <cylinderGeometry args={[rValve * 0.14, rValve * 0.18, rRoller * 0.45 + valveTipDrop, 12]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
              </mesh>
            </group>

            <group
              position={[0, yRockerPivot - valveTipDrop, ohvValveTipZ]}
              rotation={[ohvSide * baseTiltDeg * DEG_TO_RAD, 0, 0]}
            >
              <ValveAndSpringUnit
                valveOffsetsX={[0]}
                valveStemLen={valveStemLen}
                springRestH={springRestH}
                rValve={rValve}
                rRetainer={rRetainer}
                retainerThickness={retainerThickness}
                springGeom={geoms.spring}
                isIn={isIn}
                explodeYOffset={-explodeProgress * 0.14}
                isSpringAlert={isSpringAlert}
                setSpringRef={setSpring}
                setValveRef={setValve}
                springMatRefCb={(m) => {
                  springMatRefs.current[matIdx] = m;
                }}
              />
            </group>
          </group>
        </group>
      );
    }

    // 2. DOHC Roller Finger Follower UNDERNEATH cam
    if (isFinger) {
      const yPivot = -(rBase + rRoller);
      const leverPivotZ = zSign * dCamLever;
      const rollerLocalZ = -zSign * dCamLever;
      const valvePivotZ = -zSign * dValveLever;
      const valveWorldZ = leverPivotZ + valvePivotZ;
      const leverGeom = zSign > 0 ? geoms.posSideInLever : geoms.negSideExLever;

      return (
        <group
          key={`station_b${bankIdx}_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[shaft.bankAngleRad + valveTiltRad, 0, 0]}
        >
          {valveOffsetsX.map((vx, idx) => (
            <mesh key={`hla_${idx}`} position={[vx, yPivot - rRoller * 0.72, leverPivotZ]}>
              <cylinderGeometry args={[rRoller * 0.34, rRoller * 0.42, rRoller * 1.45, 14]} />
              <meshStandardMaterial
                color={blueprint.hasHydraulicLashAdjuster ? '#0EA5E9' : '#64748B'}
                metalness={0.86}
                roughness={0.24}
              />
            </mesh>
          ))}

          <group ref={setRocker} position={[0, yPivot - explodeProgress * 0.08, leverPivotZ]}>
            {valveOffsetsX.map((vx, idx) => (
              <group key={`ff_${idx}`} position={[vx, 0, 0]}>
                <mesh geometry={geoms.posSideInLever && leverGeom}>
                  <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
                </mesh>
                <group position={[0, 0, rollerLocalZ]}>
                  <mesh position={[-lobeW * 0.5, 0, 0]} geometry={geoms.clevisCheek}>
                    <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
                  </mesh>
                  <mesh position={[lobeW * 0.5, 0, 0]} geometry={geoms.clevisCheek}>
                    <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
                  </mesh>
                  <group ref={idx === 0 ? setRoller : undefined}>
                    <mesh rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rRoller, rRoller, lobeW * 0.84, 24]} />
                      <meshStandardMaterial
                        ref={
                          idx === 0
                            ? (m) => {
                                hertzMatRefs.current[matIdx] = m;
                              }
                            : undefined
                        }
                        color={analysis.dangers.hasHertzDanger ? '#FCA5A5' : '#E2E8F0'}
                        emissive="#EF4444"
                        emissiveIntensity={0}
                        metalness={0.94}
                        roughness={0.14}
                      />
                    </mesh>
                  </group>
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rRoller * 0.34, rRoller * 0.34, lobeW * 1.18, 12]} />
                    <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
                  </mesh>
                </group>
                <mesh position={[0, -(rRoller * 0.45 + valveTipDrop) * 0.5, valvePivotZ]}>
                  <cylinderGeometry
                    args={[rValve * 0.18, rValve * 0.14, Math.max(0.01, valveTipDrop - rRoller * 0.25), 12]}
                  />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
                </mesh>
              </group>
            ))}
          </group>

          <group position={[0, yPivot - valveTipDrop, valveWorldZ]}>
            <ValveAndSpringUnit
              valveOffsetsX={valveOffsetsX}
              valveStemLen={valveStemLen}
              springRestH={springRestH}
              rValve={rValve}
              rRetainer={rRetainer}
              retainerThickness={retainerThickness}
              springGeom={geoms.spring}
              isIn={isIn}
              explodeYOffset={-explodeProgress * 0.16}
              isSpringAlert={isSpringAlert}
              setSpringRef={setSpring}
              setValveRef={setValve}
              springMatRefCb={(m) => {
                springMatRefs.current[matIdx] = m;
              }}
            />
          </group>
        </group>
      );
    }

    // 3. SOHC / DOHC Seesaw Roller Rocker Arm or Y-Forked 4V/3V Rocker Arm
    if (isSeesawOrFork) {
      const yPivot = rBase + rRoller;
      const leverPivotZ = rockerReachesInward ? -zSign * dCamLever : zSign * dCamLever;
      const rollerLocalZ = rockerReachesInward ? zSign * dCamLever : -zSign * dCamLever;
      const valvePivotZ = rockerReachesInward ? -zSign * dValveLever : zSign * dValveLever;
      const valveWorldZ = leverPivotZ + valvePivotZ;
      const armGeoms =
        bankIdx === 0
          ? isIn
            ? geoms.b0InArms
            : geoms.b0ExArms
          : isIn
            ? geoms.b1InArms
            : geoms.b1ExArms;
      const leverGeom = zSign > 0 ? geoms.posSideInLever : geoms.negSideExLever;

      return (
        <group
          key={`station_b${bankIdx}_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[shaft.bankAngleRad, 0, 0]}
        >
          <mesh
            position={[0, yPivot + explodeProgress * 0.14, leverPivotZ]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[rRoller * 0.44, rRoller * 0.44, lobeW * 1.45, 16]} />
            <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
          </mesh>

          <group ref={setRocker} position={[0, yPivot + explodeProgress * 0.14, leverPivotZ]}>
            <mesh geometry={leverGeom}>
              <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
            </mesh>
            {(!rockerReachesInward || valveOffsetsX.length === 2) &&
              armGeoms.map((armG, idx) => (
                <mesh key={`arm_${idx}`} geometry={armG}>
                  <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
                </mesh>
              ))}

            <group position={[0, 0, rollerLocalZ]}>
              <mesh position={[-lobeW * 0.5, 0, 0]} geometry={geoms.clevisCheek}>
                <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
              </mesh>
              <mesh position={[lobeW * 0.5, 0, 0]} geometry={geoms.clevisCheek}>
                <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
              </mesh>
              <group ref={setRoller}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rRoller, rRoller, lobeW * 0.84, 24]} />
                  <meshStandardMaterial
                    ref={(m) => {
                      hertzMatRefs.current[matIdx] = m;
                    }}
                    color={analysis.dangers.hasHertzDanger ? '#FCA5A5' : '#E2E8F0'}
                    emissive="#EF4444"
                    emissiveIntensity={0}
                    metalness={0.94}
                    roughness={0.14}
                  />
                </mesh>
              </group>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rRoller * 0.34, rRoller * 0.34, lobeW * 1.18, 12]} />
                <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
              </mesh>
            </group>

            {valveOffsetsX.map((vx, idx) => (
              <group
                key={`tapp_${idx}`}
                position={[headOffsetX + vx, (rRoller * 0.45 - valveTipDrop) * 0.5, valvePivotZ]}
              >
                <mesh>
                  <cylinderGeometry
                    args={[rValve * 0.16, rValve * 0.2, rRoller * 0.45 + valveTipDrop, 12]}
                  />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
                </mesh>
                <mesh position={[0, (rRoller * 0.45 + valveTipDrop) * 0.5, 0]}>
                  <cylinderGeometry args={[rValve * 0.28, rValve * 0.28, 0.008, 6]} />
                  <meshStandardMaterial color="#D97706" metalness={0.86} roughness={0.24} />
                </mesh>
              </group>
            ))}
          </group>

          <group
            position={[headOffsetX, yPivot - valveTipDrop, valveWorldZ]}
            rotation={[valveTiltRad, 0, 0]}
          >
            <ValveAndSpringUnit
              valveOffsetsX={valveOffsetsX}
              valveStemLen={valveStemLen}
              springRestH={springRestH}
              rValve={rValve}
              rRetainer={rRetainer}
              retainerThickness={retainerThickness}
              springGeom={geoms.spring}
              isIn={isIn}
              explodeYOffset={-explodeProgress * 0.14}
              isSpringAlert={isSpringAlert}
              setSpringRef={setSpring}
              setValveRef={setValve}
              springMatRefCb={(m) => {
                springMatRefs.current[matIdx] = m;
              }}
            />
          </group>
        </group>
      );
    }

    // 4. Direct-Acting OHC Bucket Tappet / Mushroom Tappet / Direct Roller
    const directValveTopY = -(rBase + valveTipDrop);
    const bucketR =
      valveCount === 2 ? Math.min(rTappetFace, pairHalfX * 0.86) : rTappetFace;
    return (
      <group
        key={`station_b${bankIdx}_${role}`}
        position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
        rotation={[shaft.bankAngleRad + valveTiltRad, 0, 0]}
      >
        <group ref={setFollower} position={[0, -rBase, params.followerOffsetMm * MM_TO_SCENE]}>
          {valveOffsetsX.map((vx, idx) =>
            isDirectRoller ? (
              <group key={`dr_${idx}`} position={[vx, -rRoller, 0]}>
                <group ref={idx === 0 ? setRoller : undefined}>
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rRoller, rRoller, lobeW * 0.88, 24]} />
                    <meshStandardMaterial
                      ref={
                        idx === 0
                          ? (m) => {
                              hertzMatRefs.current[matIdx] = m;
                            }
                          : undefined
                      }
                      color={analysis.dangers.hasHertzDanger ? '#FCA5A5' : '#E2E8F0'}
                      emissive="#EF4444"
                      emissiveIntensity={0}
                      metalness={0.94}
                      roughness={0.14}
                    />
                  </mesh>
                </group>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rRoller * 0.38, rRoller * 0.38, lobeW * 1.1, 12]} />
                  <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
                </mesh>
                <mesh position={[0, -rRoller * 1.12, 0]}>
                  <cylinderGeometry args={[rRoller * 0.68, rRoller * 0.68, rRoller * 0.38, 16]} />
                  <meshStandardMaterial color="#64748B" metalness={0.85} roughness={0.26} />
                </mesh>
              </group>
            ) : (
              <group key={`bk_${idx}`} position={[vx, 0, 0]}>
                <mesh position={[0, -0.007, 0]}>
                  <cylinderGeometry
                    args={[
                      bucketR * (isMushroom ? 1.12 : 1),
                      bucketR * (isMushroom ? 1.12 : 1),
                      0.014,
                      24,
                    ]}
                  />
                  <meshStandardMaterial
                    ref={
                      idx === 0
                        ? (m) => {
                            hertzMatRefs.current[matIdx] = m;
                          }
                        : undefined
                    }
                    color={analysis.dangers.hasHertzDanger ? '#FCA5A5' : '#CBD5E1'}
                    emissive="#EF4444"
                    emissiveIntensity={0}
                    metalness={0.92}
                    roughness={0.16}
                  />
                </mesh>
                <mesh position={[0, -0.026, 0]}>
                  <cylinderGeometry
                    args={[
                      bucketR * (isMushroom ? 0.65 : 0.92),
                      bucketR * (isMushroom ? 0.65 : 0.92),
                      0.024,
                      20,
                    ]}
                  />
                  <meshStandardMaterial color="#475569" metalness={0.82} roughness={0.28} />
                </mesh>
                <mesh position={[0, -(0.038 + valveTipDrop) * 0.5, 0]}>
                  <cylinderGeometry
                    args={[rValve * 0.22, rValve * 0.22, Math.max(0.004, valveTipDrop - 0.038), 14]}
                  />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.16} />
                </mesh>
              </group>
            )
          )}
        </group>

        <group position={[0, directValveTopY, params.followerOffsetMm * MM_TO_SCENE]}>
          <ValveAndSpringUnit
            valveOffsetsX={valveOffsetsX}
            valveStemLen={valveStemLen}
            springRestH={springRestH}
            rValve={rValve}
            rRetainer={rRetainer}
            retainerThickness={retainerThickness}
            springGeom={geoms.spring}
            isIn={isIn}
            explodeYOffset={-explodeProgress * 0.14}
            isSpringAlert={isSpringAlert}
            setSpringRef={setSpring}
            setValveRef={setValve}
            springMatRefCb={(m) => {
              springMatRefs.current[matIdx] = m;
            }}
          />
        </group>
      </group>
    );
  };

  const frontSprocketX =
    primaryShaft ? (primaryShaft.xEndMm + 22) * MM_TO_SCENE + explodeProgress * 0.24 : 0;

  const outlineColor = analysis.dangers.hasUndercut
    ? '#EF4444'
    : analysis.dangers.hasPressureAngleDanger
      ? '#F2B84B'
      : '#28C78A';

  const boreEntries: Array<{ bankIdx: 0 | 1; midX: number; bankRad: number }> = [];
  if (b0.intakeShaft) {
    boreEntries.push({
      bankIdx: 0,
      midX: b0OffX.midX,
      bankRad:
        isOhv && isDualBankConfig && b0.inLobe
          ? b0.inLobe.contactAngleDeg * DEG_TO_RAD
          : b0.intakeShaft.bankAngleRad,
    });
  }
  if (showDualBankCutaway && (b1.intakeShaft || (isOhv && b1.inLobe))) {
    boreEntries.push({
      bankIdx: 1,
      midX: b1OffX.midX,
      bankRad:
        isOhv && b1.inLobe
          ? b1.inLobe.contactAngleDeg * DEG_TO_RAD
          : (b1.intakeShaft?.bankAngleRad ?? -b0.intakeShaft!.bankAngleRad),
    });
  }

  return (
    <group position={[centerOffsetX, centerOffsetY, centerOffsetZ]} scale={fitScale}>
      {/* Synchronized Co-Planar 2x-Speed Crankshaft Timing Sprocket + Bank Timing Chain Loops */}
      {primaryShaft && (
        <group position={[frontSprocketX, 0, 0]}>
          <group ref={crankGearRef}>
            <mesh geometry={geoms.crankGear}>
              <meshStandardMaterial
                color="#64748B"
                metalness={0.88}
                roughness={0.24}
                wireframe={wireframe}
                transparent={transparent}
                opacity={opacity}
              />
            </mesh>
            <mesh
              position={[0, crankGearOuterR * 0.72, lobeW * 0.58]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.006, 0.006, 0.01, 10]} />
              <meshStandardMaterial color="#F59E0B" metalness={0.6} roughness={0.3} />
            </mesh>
          </group>

          {/* Timing Chain Drive Loops from Crankshaft up to each Cam Bank */}
          {geoms.chainLoops.map((chainG, cIdx) => (
            <mesh key={`chain_${cIdx}`} geometry={chainG}>
              <meshStandardMaterial
                color="#64748B"
                metalness={0.82}
                roughness={0.3}
                wireframe={wireframe}
                transparent={transparent}
                opacity={opacity * 0.88}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Multi-Camshaft Assembly (1..4 Shafts + Clear Bearing Journals + Twin 4V DOHC Lobes) */}
      {visibleShafts.map((sh, sIdx) => {
        const shCenterX = ((sh.xStartMm + sh.xEndMm) * 0.5) * MM_TO_SCENE;
        const pos = sh.positionOffsetMm;
        const explodeY = (sh.role === 'combined' ? 0 : shIdxExplodeSign(sh)) * explodeProgress * 0.08;
        return (
          <group
            key={sh.id}
            position={[
              pos[0] * MM_TO_SCENE,
              pos[1] * MM_TO_SCENE + explodeY,
              pos[2] * MM_TO_SCENE,
            ]}
            rotation={[sh.bankAngleRad, 0, 0]}
          >
            <group
              position={[
                (sh.xEndMm + 22) * MM_TO_SCENE + explodeProgress * 0.24,
                camGearOuterR + 0.022,
                0,
              ]}
            >
              <mesh rotation={[Math.PI, 0, 0]}>
                <coneGeometry args={[0.011, 0.024, 12]} />
                <meshStandardMaterial color="#F59E0B" metalness={0.6} roughness={0.25} />
              </mesh>
            </group>

            <group
              ref={(el) => {
                shaftRefs.current[sIdx] = el;
              }}
            >
              <mesh position={[shCenterX, 0, 0]} geometry={geoms.shaftCore}>
                <meshStandardMaterial
                  color={
                    analysis.dynamics.shaftWallThicknessMm < 2.2 &&
                    (params.shaftCoreBoreMm ?? 0) > 0.5
                      ? '#FCA5A5'
                      : '#94A3B8'
                  }
                  metalness={0.9}
                  roughness={0.22}
                  wireframe={wireframe}
                  transparent={transparent}
                  opacity={opacity}
                  clippingPlanes={clipPlanes}
                />
              </mesh>

              {sh.journalsXMm.map((jx, ji) => (
                <mesh
                  key={`jr_${sh.id}_${ji}`}
                  position={[jx * MM_TO_SCENE, 0, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[rJournal, rJournal, journalW, 24]} />
                  <meshStandardMaterial
                    color="#CBD5E1"
                    metalness={0.92}
                    roughness={0.16}
                    wireframe={wireframe}
                    transparent={transparent}
                    opacity={opacity}
                    clippingPlanes={clipPlanes}
                  />
                </mesh>
              ))}

              <group position={[(sh.xEndMm + 22) * MM_TO_SCENE + explodeProgress * 0.24, 0, 0]}>
                <mesh geometry={geoms.camGear}>
                  <meshStandardMaterial
                    color="#475569"
                    metalness={0.86}
                    roughness={0.25}
                    wireframe={wireframe}
                    transparent={transparent}
                    opacity={opacity}
                  />
                </mesh>
                <mesh
                  position={[0, camGearOuterR * 0.78, lobeW * 0.58]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.007, 0.007, 0.012, 12]} />
                  <meshStandardMaterial
                    color="#00D9FF"
                    emissive="#00D9FF"
                    emissiveIntensity={0.45}
                    metalness={0.4}
                    roughness={0.2}
                  />
                </mesh>
              </group>

              {/* Render Twin Lobes uniformly across EVERY cylinder on 4V DOHC Direct/Finger shafts */}
              {sh.lobes.map((lb, lIdx) => {
                const isSampleIn = b0.inLobe && lb.id === b0.inLobe.id;
                const totalMountRad = (lb.camPhaseDeg + lb.contactAngleDeg) * DEG_TO_RAD;
                const isTwinDohcLobe =
                  params.valvetrainArch === 'dohc' &&
                  (isFinger || !isLeverStyle) &&
                  (lb.kind === 'intake' ? blueprint.intakeValvesPerCyl : blueprint.exhaustValvesPerCyl) === 2;
                const pairX = lb.kind === 'intake' ? inPairHalfX : exPairHalfX;
                const lobeRenderXs = isTwinDohcLobe ? [-pairX, pairX] : [0];

                return (
                  <group
                    key={lb.id}
                    position={[lb.axialXMm * MM_TO_SCENE, 0, 0]}
                    rotation={[totalMountRad, 0, 0]}
                  >
                    {lobeRenderXs.map((lxOff, lxIdx) => (
                      <mesh
                        key={`${lb.id}_m${lxIdx}`}
                        position={[lxOff, 0, 0]}
                        geometry={lb.kind === 'intake' ? geoms.inLobe : geoms.exLobe}
                      >
                        <meshStandardMaterial
                          ref={(m) => {
                            if (sIdx === 0 && lIdx < 2 && lxIdx === 0) {
                              dangerPulseMatRefs.current[lIdx] = m;
                            }
                          }}
                          color={
                            analysis.dangers.hasUndercut
                              ? '#EF4444'
                              : lb.kind === 'intake'
                                ? '#38BDF8'
                                : '#FB923C'
                          }
                          emissive="#DC2626"
                          emissiveIntensity={0}
                          metalness={0.82}
                          roughness={0.2}
                          wireframe={wireframe}
                          transparent={transparent}
                          opacity={opacity}
                          clippingPlanes={clipPlanes}
                        />
                      </mesh>
                    ))}
                    {isSampleIn && inLobeOutlinePts.length > 2 && (
                      <group position={[lobeRenderXs[0], 0, 0]}>
                        <Line points={inLobeOutlinePts} color={outlineColor} lineWidth={2} />
                      </group>
                    )}
                    {showDimensions && (selectedShaftId !== 'all' || lobeFocusMode) && (
                      <Html position={[0, -(rBase + 0.045), 0]} center distanceFactor={2.2} zIndexRange={[10, 0]}>
                        <div className="pointer-events-none select-none whitespace-nowrap bg-[#0D0D0D]/90 border border-[#292929] px-1 py-0.5 text-micro font-mono-num text-[#CBD5E1] rounded-[2px]">
                          #{lb.cylinderIndex + 1} {lb.kind === 'intake' ? 'IN' : 'EX'} ({lb.camPhaseDeg.toFixed(0)}C)
                        </div>
                      </Html>
                    )}
                  </group>
                );
              })}
            </group>
          </group>
        );
      })}

      {/* Live Animated Valvetrain Cutaways: Bank 1 (Cyl #1) + Mirrored Bank 2 (Cyl #2 on V/Boxer) */}
      {renderFollowerStation(0, 'intake', b0.intakeShaft, b0.inLobe, bank0Refs, b0OffX.inOffX, rInValve)}
      {renderFollowerStation(0, 'exhaust', b0.exhaustShaft, b0.exLobe, bank0Refs, b0OffX.exOffX, rExValve)}
      {showDualBankCutaway &&
        renderFollowerStation(1, 'intake', b1.intakeShaft, b1.inLobe, bank1Refs, b1OffX.inOffX, rInValve)}
      {showDualBankCutaway &&
        renderFollowerStation(1, 'exhaust', b1.exhaustShaft, b1.exLobe, bank1Refs, b1OffX.exOffX, rExValve)}

      {/* Coaxial Cylinder Bore Sleeves & Moving Piston Crowns aligned radially with each cylinder bank */}
      {boreEntries.map((be) => {
        const ringTubeR = Math.min(0.0022, pistonEnv.pistonBodyH * 0.035);
        const ringMajorR = Math.max(0.004, pistonEnv.pistonRadius - ringTubeR);
        const bowlRingTubeR = Math.min(0.0018, pistonEnv.pistonRadius * 0.025);
        const pinR = Math.min(pistonEnv.pistonBodyH * 0.18, pistonEnv.pistonRadius * 0.28);
        return (
          <group key={`bore_${be.bankIdx}`} rotation={[be.bankRad, 0, 0]}>
            <group position={[be.midX, pistonEnv.boreTopY - pistonEnv.boreLinerH * 0.5, 0]}>
              <mesh>
                <cylinderGeometry
                  args={[pistonEnv.rBore, pistonEnv.rBore, pistonEnv.boreLinerH, 32, 1, true]}
                />
                <meshStandardMaterial
                  color="#334155"
                  metalness={0.5}
                  roughness={0.6}
                  wireframe={wireframe}
                  transparent
                  opacity={transparent ? opacity * 0.45 : 0.2}
                  side={THREE.DoubleSide}
                />
              </mesh>
              <mesh position={[0, pistonEnv.boreLinerH * 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[pistonEnv.rBore, 0.0035, 8, 36]} />
                <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
              </mesh>
              <mesh position={[0, -pistonEnv.boreLinerH * 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[pistonEnv.rBore, 0.003, 8, 36]} />
                <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.35} />
              </mesh>
            </group>

            <group position={[be.midX, 0, 0]}>
              <group
                ref={(el) => {
                  if (be.bankIdx === 0) pistonCrown0Ref.current = el;
                  else pistonCrown1Ref.current = el;
                }}
              >
                {/* Forged Piston Crown + Ring Lands (origin y=0 at top crown face) */}
                <mesh position={[0, -pistonEnv.pistonBodyH * 0.225, 0]}>
                  <cylinderGeometry
                    args={[
                      pistonEnv.pistonRadius,
                      pistonEnv.pistonRadius * 0.994,
                      pistonEnv.pistonBodyH * 0.45,
                      32,
                    ]}
                  />
                  <meshStandardMaterial
                    ref={(m) => {
                      if (be.bankIdx === 0) pistonCrownMat0Ref.current = m;
                      else pistonCrownMat1Ref.current = m;
                    }}
                    color="#94A3B8"
                    emissive="#000000"
                    emissiveIntensity={0}
                    metalness={0.86}
                    roughness={0.22}
                    wireframe={wireframe}
                    transparent={transparent}
                    opacity={opacity}
                  />
                </mesh>

                {/* Slipper Skirt Section */}
                <mesh position={[0, -pistonEnv.pistonBodyH * 0.725, 0]}>
                  <cylinderGeometry
                    args={[
                      pistonEnv.pistonRadius * 0.985,
                      pistonEnv.pistonRadius * 0.98,
                      pistonEnv.pistonBodyH * 0.55,
                      32,
                    ]}
                  />
                  <meshStandardMaterial
                    color="#64748B"
                    metalness={0.82}
                    roughness={0.28}
                    wireframe={wireframe}
                    transparent={transparent}
                    opacity={opacity}
                  />
                </mesh>

                {/* 2 Compression Ring Bands */}
                <mesh position={[0, -pistonEnv.pistonBodyH * 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[ringMajorR, ringTubeR, 8, 32]} />
                  <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[0, -pistonEnv.pistonBodyH * 0.28, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[ringMajorR, ringTubeR, 8, 32]} />
                  <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.22} />
                </mesh>

                {/* Crown Bowl Squish Relief Ring & Wrist Pin Boss */}
                <mesh position={[0, -0.0008, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[pistonEnv.pistonRadius * 0.74, bowlRingTubeR, 8, 32]} />
                  <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.3} />
                </mesh>
                <mesh position={[0, -pistonEnv.pistonBodyH * 0.68, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[pinR, pinR, pistonEnv.pistonRadius * 1.72, 16]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.16} />
                </mesh>
              </group>
            </group>
          </group>
        );
      })}

      {showDimensions && primaryShaft && (
        <group>
          <Line
            points={[
              [primaryShaft.xStartMm * MM_TO_SCENE, -0.34, 0.24],
              [primaryShaft.xEndMm * MM_TO_SCENE, -0.34, 0.24],
            ]}
            color="#00D9FF"
            lineWidth={1.5}
          />
          <Html
            position={[
              ((primaryShaft.xStartMm + primaryShaft.xEndMm) * 0.5) * MM_TO_SCENE,
              -0.4,
              0.24,
            ]}
            center
            distanceFactor={2.5}
            zIndexRange={[10, 0]}
          >
            <div className="pointer-events-none select-none whitespace-nowrap bg-[#0D0D0D]/95 border border-[#00D9FF] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#00D9FF] rounded-[2px]">
              Shaft L: {fmtDim(assembly.maxShaftLengthMm)} | {assembly.totalCamshaftCount}x Cams ({assembly.totalLobeCount} Lobes)
            </div>
          </Html>
          {b0.inLobe && (
            <Html
              position={[
                b0.inLobe.axialXMm * MM_TO_SCENE,
                primaryShaft.positionOffsetMm[1] * MM_TO_SCENE + rBase + springRestH * 1.6 + 0.18,
                primaryShaft.positionOffsetMm[2] * MM_TO_SCENE,
              ]}
              center
              distanceFactor={2.5}
              zIndexRange={[10, 0]}
            >
              <div className="pointer-events-none select-none whitespace-nowrap bg-[#0D0D0D]/95 border border-[#28C78A] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#28C78A] rounded-[2px]">
                Base {fmtDim(params.baseCircleDiameterMm)} | Lift {fmtDim(params.intakeCamLiftMm)} | Incl {blueprint.valveIncludedAngleDeg.toFixed(1)} deg
              </div>
            </Html>
          )}
        </group>
      )}
    </group>
  );
}

function shIdxExplodeSign(sh: { role: string; bankIndex: number }): number {
  if (sh.role === 'intake') return 0.7;
  if (sh.role === 'exhaust') return -0.7;
  return sh.bankIndex === 0 ? 0.5 : -0.5;
}
