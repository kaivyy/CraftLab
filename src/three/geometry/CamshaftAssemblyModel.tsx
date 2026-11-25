import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { createMillimeterLobeGeometry } from '@/modules/camshaft/camExport';
import { sampleCamProfileAtDegCam } from '@/modules/camshaft/camMath';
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

const MM_TO_SCENE = 0.0042;
const DEG_TO_RAD = Math.PI / 180;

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
  wireR: number
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const turns = 5.5;
  const segs = 56;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(ang) * coilR, t * height, Math.sin(ang) * coilR));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, wireR, 8, false);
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

function createLeverFollowerGeometry(
  zA: number,
  zB: number,
  height: number,
  widthX: number
): THREE.ExtrudeGeometry {
  const zMin = Math.min(zA, zB);
  const zMax = Math.max(zA, zB);
  const zMid = (zMin + zMax) * 0.5;
  const s = new THREE.Shape();
  s.moveTo(zMin, -height * 0.42);
  s.lineTo(zMin, height * 0.45);
  s.quadraticCurveTo(zMid, height * 0.72, zMax, height * 0.38);
  s.lineTo(zMax, -height * 0.44);
  s.quadraticCurveTo(zMid, -height * 0.24, zMin, -height * 0.42);
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: widthX,
    bevelEnabled: true,
    bevelThickness: widthX * 0.08,
    bevelSize: height * 0.08,
    bevelSegments: 2,
  });
  g.translate(0, 0, -widthX * 0.5);
  g.rotateY(-Math.PI / 2); // Map shapeX -> +Z in pivot-local coordinates
  g.computeVertexNormals();
  return g;
}

/** Create curved prong/arm geometry connecting rocker fulcrum hub at (0,0,0) out to valve tip (dx, 0, dz). */
function createForkProngTubeGeometry(
  dx: number,
  dz: number,
  radius: number
): THREE.TubeGeometry {
  const pts = [
    new THREE.Vector3(0, 0, dz * 0.08),
    new THREE.Vector3(dx * 0.55, 0, dz * 0.52),
    new THREE.Vector3(dx, 0, dz),
  ];
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, radius, 8, false);
}

interface ValveAndSpringUnitProps {
  valveOffsetsX: number[];
  valveStemLen: number;
  springRestH: number;
  rValve: number;
  springGeom: THREE.TubeGeometry;
  isIn: boolean;
  explodeYOffset: number;
  isSpringAlert: boolean;
  sRef: React.MutableRefObject<THREE.Group | null>;
  vRef: React.MutableRefObject<THREE.Group | null>;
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
  springGeom,
  isIn,
  explodeYOffset,
  isSpringAlert,
  sRef,
  vRef,
  springMatRefCb,
}: ValveAndSpringUnitProps) {
  return (
    <group>
      {/* Stationary Lower Cylinder Head Spring Seat Washer(s) */}
      {valveOffsetsX.map((vx, idx) => (
        <mesh key={`seat_${idx}`} position={[vx, -springRestH - 0.004, 0]}>
          <cylinderGeometry args={[rValve * 0.62, rValve * 0.68, 0.008, 18]} />
          <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.28} />
        </mesh>
      ))}

      {/* Helical Spring(s): bottom pinned at y = -springRestH, top compresses downward */}
      <group
        ref={(el) => {
          sRef.current = el;
        }}
        position={[0, -springRestH + explodeYOffset, 0]}
      >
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

      {/* Moving Poppet Valve Stem(s), Upper Retainer(s) & Combustion-Facing Head(s) */}
      <group
        ref={(el) => {
          vRef.current = el;
        }}
      >
        {valveOffsetsX.map((vx, idx) => (
          <group key={`vlv_${idx}`} position={[vx, 0, 0]}>
            <mesh position={[0, -valveStemLen * 0.5, 0]}>
              <cylinderGeometry args={[rValve * 0.14, rValve * 0.14, valveStemLen, 12]} />
              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
            </mesh>
            <mesh position={[0, -0.006, 0]}>
              <cylinderGeometry args={[rValve * 0.56, rValve * 0.42, 0.012, 18]} />
              <meshStandardMaterial
                color={isIn ? '#0284C7' : '#EA580C'}
                metalness={0.86}
                roughness={0.22}
              />
            </mesh>
            <mesh position={[0, -valveStemLen, 0]}>
              <cylinderGeometry args={[rValve * 0.28, rValve, 0.012, 22]} />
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
  const inFollowerRef = useRef<THREE.Group>(null);
  const exFollowerRef = useRef<THREE.Group>(null);
  const inRollerRef = useRef<THREE.Group>(null);
  const exRollerRef = useRef<THREE.Group>(null);
  const inRockerRef = useRef<THREE.Group>(null);
  const exRockerRef = useRef<THREE.Group>(null);
  const inValveRef = useRef<THREE.Group>(null);
  const exValveRef = useRef<THREE.Group>(null);
  const inSpringRef = useRef<THREE.Group>(null);
  const exSpringRef = useRef<THREE.Group>(null);
  const dangerPulseMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const hertzMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const springMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);

  const liveCrankDegRef = useRef(manualCrankDeg);
  const uiEmitTimerRef = useRef(0);

  useEffect(() => {
    if (!running) {
      liveCrankDegRef.current = manualCrankDeg;
    }
  }, [manualCrankDeg, running]);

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
  const intakeShaft =
    visibleShafts.find((s) => s.role === 'intake') ??
    visibleShafts.find((s) => s.role === 'combined');
  const exhaustShaft =
    visibleShafts.find((s) => s.role === 'exhaust') ??
    visibleShafts.find((s) => s.role === 'combined');
  const inSampleLobe = intakeShaft?.lobes.find((l) => l.kind === 'intake');
  const exSampleLobe = exhaustShaft?.lobes.find((l) => l.kind === 'exhaust');

  const rBase = params.baseCircleDiameterMm * 0.5 * MM_TO_SCENE;
  const rShaft = params.shaftDiameterMm * 0.5 * MM_TO_SCENE;
  const rShaftCore =
    Math.max(0, Math.min(params.shaftDiameterMm - 2, params.shaftCoreBoreMm ?? 0)) *
    0.5 *
    MM_TO_SCENE;
  const rJournal = params.journalDiameterMm * 0.5 * MM_TO_SCENE;
  const journalW = params.journalWidthMm * MM_TO_SCENE;
  const lobeW = params.lobeWidthMm * MM_TO_SCENE;
  const rRoller = params.rollerRadiusMm * MM_TO_SCENE;
  const rTappetFace = params.tappetFaceDiameterMm * 0.5 * MM_TO_SCENE;
  const rBore = params.boreMm * 0.5 * MM_TO_SCENE;
  const inMaxLift = analysis.timingCard.intakePeakValveLiftMm * MM_TO_SCENE;
  const springRestH = hg.springRestHeightMm * MM_TO_SCENE;
  const valveStemLen = hg.valveStemLengthMm * MM_TO_SCENE;
  const rInValve = Math.max(0.022, params.intakeValveDiaMm * 0.5 * MM_TO_SCENE);
  const rExValve = Math.max(0.02, params.exhaustValveDiaMm * 0.5 * MM_TO_SCENE);
  const primaryLenScene = (visibleShafts[0]?.lengthMm ?? 120) * MM_TO_SCENE + 0.06;

  // Twin-valve transverse spacing derived bottom-up from valve diameter + clearance bridge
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

  const ohvHeadLiftH = Math.max(
    0.26,
    (params.strokeMm * 0.45 + params.conRodLengthMm * 0.62) * MM_TO_SCENE
  );

  // Axially center Cylinder #1 valves on bore centerline while connecting rockers/pushrods cleanly to lobes
  const cyl1MidX =
    inSampleLobe && exSampleLobe
      ? ((inSampleLobe.axialXMm + exSampleLobe.axialXMm) * 0.5) * MM_TO_SCENE
      : (inSampleLobe?.axialXMm ?? 0) * MM_TO_SCENE;
  const inHeadOffsetX =
    inSampleLobe ? cyl1MidX + hg.intakeHeadCenterXMm * MM_TO_SCENE - inSampleLobe.axialXMm * MM_TO_SCENE : 0;
  const exHeadOffsetX =
    exSampleLobe ? cyl1MidX + hg.exhaustHeadCenterXMm * MM_TO_SCENE - exSampleLobe.axialXMm * MM_TO_SCENE : 0;

  // Cap DOHC cam sprocket radius cleanly so twin DOHC timing gears never collide
  const dohcHalfCamSpan =
    params.valvetrainArch === 'dohc'
      ? Math.max(rBase * 1.15, (hg.intakeCamCenterZMm - hg.exhaustCamCenterZMm) * 0.5 * MM_TO_SCENE * 0.88)
      : rJournal * 2.5;
  const camGearOuterR = Math.min(Math.max(rJournal * 1.42, rBase * 1.55), dohcHalfCamSpan);

  // Build Three.js geometries scaled cleanly in scene units
  const geoms = useMemo(() => {
    const inLobe = createMillimeterLobeGeometry(analysis.intakeProfile, params.lobeWidthMm);
    inLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    inLobe.computeVertexNormals();

    const exLobe = createMillimeterLobeGeometry(analysis.exhaustProfile, params.lobeWidthMm);
    exLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    exLobe.computeVertexNormals();

    const shaftCore = createHollowShaftGeometry(rShaft, rShaftCore, primaryLenScene);
    const camGear = createCamGearWheelGeometry(camGearOuterR, rShaft * 0.72, lobeW * 0.9, 40);
    const crankGear = createCamGearWheelGeometry(
      Math.max(rJournal * 0.75, rBase * 0.85),
      rShaft * 0.65,
      lobeW * 0.9,
      20
    );
    const springCoilR = Math.min(
      rInValve * 0.5,
      blueprint.intakeValvesPerCyl === 2 ? Math.max(0.012, inPairHalfX * 0.48) : rInValve * 0.52
    );
    const spring = createHelicalValveSpringGeometry(
      springCoilR,
      springRestH,
      Math.max(0.0038, springCoilR * 0.16)
    );

    const leverH = Math.max(0.016, rBase * 0.38);
    const leverW = lobeW * 0.84;

    const inLever = isFinger
      ? createLeverFollowerGeometry(rRoller * 0.45, -(inDValveLever + rRoller * 0.35), leverH, leverW)
      : isOhv
        ? createLeverFollowerGeometry(-(inDCamLever + rRoller * 0.35), inDValveLever + rRoller * 0.35, leverH, leverW)
        : rockerReachesInward
          ? createLeverFollowerGeometry(inDCamLever + rRoller * 0.35, -(inDValveLever + rRoller * 0.35), leverH, leverW)
          : createLeverFollowerGeometry(-(inDCamLever + rRoller * 0.35), 0.25 * rRoller, leverH, leverW);

    const exLever = isFinger
      ? createLeverFollowerGeometry(-rRoller * 0.45, exDValveLever + rRoller * 0.35, leverH, leverW)
      : isOhv
        ? createLeverFollowerGeometry(-(exDCamLever + rRoller * 0.35), exDValveLever + rRoller * 0.35, leverH, leverW)
        : rockerReachesInward
          ? createLeverFollowerGeometry(-(exDCamLever + rRoller * 0.35), exDValveLever + rRoller * 0.35, leverH, leverW)
          : createLeverFollowerGeometry(exDCamLever + rRoller * 0.35, -0.25 * rRoller, leverH, leverW);

    const prongR = Math.max(0.006, leverH * 0.38);
    const inValPivotZ = rockerReachesInward ? -inDValveLever : inDValveLever;
    const exValPivotZ = rockerReachesInward ? exDValveLever : -exDValveLever;

    const inArmOffsets = blueprint.intakeValvesPerCyl === 2 ? [-inPairHalfX, inPairHalfX] : [0];
    const exArmOffsets = blueprint.exhaustValvesPerCyl === 2 ? [-exPairHalfX, exPairHalfX] : [0];

    const inArms = inArmOffsets.map((vx) =>
      createForkProngTubeGeometry(inHeadOffsetX + vx, inValPivotZ, prongR)
    );
    const exArms = exArmOffsets.map((vx) =>
      createForkProngTubeGeometry(exHeadOffsetX + vx, exValPivotZ, prongR)
    );

    return {
      inLobe,
      exLobe,
      shaftCore,
      camGear,
      crankGear,
      spring,
      inLever,
      exLever,
      inArms,
      exArms,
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
    inHeadOffsetX,
    exHeadOffsetX,
    rRoller,
    rBase,
    rJournal,
    rShaft,
    rShaftCore,
    primaryLenScene,
    camGearOuterR,
    lobeW,
    rInValve,
    springRestH,
  ]);

  useEffect(() => {
    return () => {
      geoms.inLobe.dispose();
      geoms.exLobe.dispose();
      geoms.shaftCore.dispose();
      geoms.camGear.dispose();
      geoms.crankGear.dispose();
      geoms.spring.dispose();
      geoms.inLever.dispose();
      geoms.exLever.dispose();
      for (const a of geoms.inArms) a.dispose();
      for (const a of geoms.exArms) a.dispose();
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

  // Compute global or per-shaft/lobe-focus fit scale so every configuration (1-cyl to V12) frames sharply
  const { fitScale, centerOffsetX, centerOffsetY, centerOffsetZ } = useMemo(() => {
    if (lobeFocusMode && intakeShaft && inSampleLobe) {
      const sy = intakeShaft.positionOffsetMm[1] * MM_TO_SCENE;
      const sz = intakeShaft.positionOffsetMm[2] * MM_TO_SCENE;
      const lx = inSampleLobe.axialXMm * MM_TO_SCENE;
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
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const sh of visibleShafts) {
      minX = Math.min(minX, sh.xStartMm * MM_TO_SCENE);
      maxX = Math.max(maxX, sh.xEndMm * MM_TO_SCENE);
      const sy = sh.positionOffsetMm[1] * MM_TO_SCENE;
      const sz = sh.positionOffsetMm[2] * MM_TO_SCENE;
      minY = Math.min(minY, sy - valveStemLen - 0.14);
      maxY = Math.max(maxY, sy + (isOhv ? ohvHeadLiftH + 0.16 : 0.24));
      minZ = Math.min(minZ, sz - rBore * 1.15 - 0.12);
      maxZ = Math.max(maxZ, sz + rBore * 1.15 + 0.12);
    }
    const spanX = Math.max(0.34, maxX - minX + 0.28);
    const spanY = Math.max(0.36, maxY - Math.min(minY, -0.05) + 0.18);
    const spanZ = Math.max(0.36, maxZ - minZ + 0.22);
    const scale = Math.max(0.32, Math.min(1.65, 1.78 / Math.max(spanX, spanY * 1.15, spanZ)));
    const midX = (maxX + minX) * 0.5;
    const midY = (maxY + Math.min(minY, -0.04)) * 0.5;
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
    intakeShaft,
    inSampleLobe,
    rBase,
    inMaxLift,
    springRestH,
    valveStemLen,
    isOhv,
    ohvHeadLiftH,
    rBore,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    if (running) {
      const degPerSec = 95 * speedMultiplier * Math.max(0.35, params.designRpm / 6000);
      liveCrankDegRef.current = (liveCrankDegRef.current + degPerSec * dt) % 720;
      uiEmitTimerRef.current += dt;
      if (onLiveCrankDegChange && uiEmitTimerRef.current >= 0.08) {
        uiEmitTimerRef.current = 0;
        onLiveCrankDegChange(Math.round(liveCrankDegRef.current));
      }
    } else {
      liveCrankDegRef.current = manualCrankDeg;
    }

    const degCA = liveCrankDegRef.current;
    const degCam = degCA * 0.5;

    // 4-Stroke Camshafts turn at exactly 0.5x Crankshaft speed
    for (let i = 0; i < visibleShafts.length; i++) {
      const g = shaftRefs.current[i];
      if (g) g.rotation.x = -degCam * DEG_TO_RAD;
    }
    if (crankGearRef.current) {
      crankGearRef.current.rotation.x = -degCA * DEG_TO_RAD;
    }

    // Sample exact continuous cam lift directly from each rendered 3D lobe's phase angle!
    const inSample = inSampleLobe
      ? sampleCamProfileAtDegCam(analysis.intakeProfile, degCam - inSampleLobe.camPhaseDeg)
      : null;
    const exSample = exSampleLobe
      ? sampleCamProfileAtDegCam(analysis.exhaustProfile, degCam - exSampleLobe.camPhaseDeg)
      : null;

    const inCamRawY = (inSample?.camLiftMm ?? 0) * MM_TO_SCENE;
    const exCamRawY = (exSample?.camLiftMm ?? 0) * MM_TO_SCENE;
    const floatInLoft =
      analysis.dangers.hasValveFloat &&
      (inSample?.valveLiftMm ?? 0) > analysis.timingCard.intakePeakValveLiftMm * 0.35
        ? running
          ? 0.015 * Math.abs(Math.sin(state.clock.elapsedTime * 20)) + 0.004
          : 0.008
        : 0;
    const floatExLoft =
      analysis.dangers.hasValveFloat &&
      (exSample?.valveLiftMm ?? 0) > analysis.timingCard.exhaustPeakValveLiftMm * 0.35
        ? running
          ? 0.015 * Math.abs(Math.sin(state.clock.elapsedTime * 20 + 1.2)) + 0.004
          : 0.008
        : 0;

    const inCamY = inCamRawY + floatInLoft;
    const exCamY = exCamRawY + floatExLoft;
    const inSinAlpha = Math.min(0.85, Math.max(-0.1, inCamY / inDCamLever));
    const exSinAlpha = Math.min(0.85, Math.max(-0.1, exCamY / exDCamLever));
    const inLeverValY = inDValveLever * inSinAlpha;
    const exLeverValY = exDValveLever * exSinAlpha;
    const rollerRollRad = (degCam * DEG_TO_RAD * rBase) / Math.max(0.005, rRoller);

    if (isLeverStyle) {
      if (isFinger) {
        if (inRockerRef.current) inRockerRef.current.rotation.x = -Math.asin(inSinAlpha);
        if (exRockerRef.current) exRockerRef.current.rotation.x = Math.asin(exSinAlpha);
      } else if (isOhv) {
        if (inRockerRef.current) inRockerRef.current.rotation.x = Math.asin(inSinAlpha);
        if (exRockerRef.current) exRockerRef.current.rotation.x = Math.asin(exSinAlpha);
        if (inFollowerRef.current) {
          inFollowerRef.current.position.y = rBase + inCamY + explodeProgress * 0.08;
        }
        if (exFollowerRef.current) {
          exFollowerRef.current.position.y = rBase + exCamY + explodeProgress * 0.08;
        }
      } else if (rockerReachesInward) {
        // DOHC Rocker (K20A/K56/4N15): roller outboard on cam (+zSign*dCam), valve tip inward (-zSign*dVal)
        if (inRockerRef.current) inRockerRef.current.rotation.x = -Math.asin(inSinAlpha);
        if (exRockerRef.current) exRockerRef.current.rotation.x = Math.asin(exSinAlpha);
      } else {
        // SOHC Seesaw or Y-Forked Rocker: cam at z=0 pushes roller UP, valve tip pushes DOWN outward
        if (inRockerRef.current) inRockerRef.current.rotation.x = Math.asin(inSinAlpha);
        if (exRockerRef.current) exRockerRef.current.rotation.x = -Math.asin(exSinAlpha);
      }

      if (inRollerRef.current) inRollerRef.current.rotation.x = rollerRollRad;
      if (exRollerRef.current) exRollerRef.current.rotation.x = rollerRollRad;

      if (inValveRef.current) {
        inValveRef.current.position.y = -inLeverValY - explodeProgress * 0.16;
      }
      if (exValveRef.current) {
        exValveRef.current.position.y = -exLeverValY - explodeProgress * 0.16;
      }
      if (inSpringRef.current) {
        inSpringRef.current.scale.y = Math.max(0.3, (springRestH - inLeverValY) / springRestH);
      }
      if (exSpringRef.current) {
        exSpringRef.current.scale.y = Math.max(0.3, (springRestH - exLeverValY) / springRestH);
      }
    } else {
      // Direct-Acting OHC Bucket / Mushroom / Direct Roller: cam pushes DOWNWARD directly on follower
      const directInLift = inCamY * params.rockerArmRatio;
      const directExLift = exCamY * params.rockerArmRatio;
      if (inFollowerRef.current) {
        inFollowerRef.current.position.y = -(rBase + inCamY) - explodeProgress * 0.09;
      }
      if (exFollowerRef.current) {
        exFollowerRef.current.position.y = -(rBase + exCamY) - explodeProgress * 0.09;
      }
      if (inRollerRef.current) inRollerRef.current.rotation.x = -rollerRollRad;
      if (exRollerRef.current) exRollerRef.current.rotation.x = -rollerRollRad;

      if (inValveRef.current) {
        inValveRef.current.position.y = -directInLift - explodeProgress * 0.18;
      }
      if (exValveRef.current) {
        exValveRef.current.position.y = -directExLift - explodeProgress * 0.18;
      }
      if (inSpringRef.current) {
        inSpringRef.current.scale.y = Math.max(0.3, (springRestH - directInLift) / springRestH);
      }
      if (exSpringRef.current) {
        exSpringRef.current.scale.y = Math.max(0.3, (springRestH - directExLift) / springRestH);
      }
    }

    // Pulse emissive red/orange danger materials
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
    role: 'intake' | 'exhaust',
    shaft: (typeof assembly.shafts)[number] | undefined,
    lobe: NonNullable<typeof inSampleLobe> | undefined,
    fRef: React.MutableRefObject<THREE.Group | null>,
    rlRef: React.MutableRefObject<THREE.Group | null>,
    rkRef: React.MutableRefObject<THREE.Group | null>,
    vRef: React.MutableRefObject<THREE.Group | null>,
    sRef: React.MutableRefObject<THREE.Group | null>,
    rValve: number
  ) => {
    if (!shaft || !lobe) return null;
    const isIn = role === 'intake';
    const xPos = lobe.axialXMm * MM_TO_SCENE;
    const shPos = shaft.positionOffsetMm;
    const pairHalfX = isIn ? inPairHalfX : exPairHalfX;
    const valveCount = isIn ? blueprint.intakeValvesPerCyl : blueprint.exhaustValvesPerCyl;
    const valveOffsetsX = valveCount === 2 ? [-pairHalfX, pairHalfX] : [0];
    const headOffsetX = isIn ? inHeadOffsetX : exHeadOffsetX;
    const dCamLever = isIn ? inDCamLever : exDCamLever;
    const dValveLever = isIn ? inDValveLever : exDValveLever;
    const valveTiltDeg = isIn ? blueprint.intakeValveTiltDeg : blueprint.exhaustValveTiltDeg;
    const valveTiltRad = valveTiltDeg * DEG_TO_RAD;
    const zSign = isIn ? 1 : -1;
    const isDirectRoller =
      !isOhv && !isFinger && !isSeesawOrFork && params.followerType === 'roller_follower';
    const isMushroom = params.followerType === 'mushroom_tappet';

    // 1. OHV Pushrod + Inline Bore-Centered Seesaw Rocker + Canted/Vertical Valve
    if (isOhv) {
      const ohvBankRad = lobe.contactAngleDeg * DEG_TO_RAD;
      const yRockerPivot = ohvHeadLiftH + rRoller * 1.1;
      const pushrodBotY = rBase + rRoller * 1.6;
      const pushrodDy = yRockerPivot - pushrodBotY;
      const pushrodLen = Math.hypot(headOffsetX, pushrodDy);
      const pushrodTiltZ = -Math.atan2(headOffsetX, pushrodDy);

      return (
        <group
          key={`station_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[ohvBankRad, 0, 0]}
        >
          {/* Cam Lifter & Angled Steel Pushrod routing from Cam Lobe to Bore-Centered Rocker */}
          <group
            ref={(el) => {
              fRef.current = el;
            }}
            position={[0, rBase, params.followerOffsetMm * MM_TO_SCENE]}
          >
            <group position={[0, rRoller, 0]}>
              <group
                ref={(el) => {
                  rlRef.current = el;
                }}
              >
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rRoller * 0.85, rRoller * 0.85, lobeW * 0.88, 20]} />
                  <meshStandardMaterial
                    ref={(m) => {
                      hertzMatRefs.current[isIn ? 0 : 1] = m;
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
            <mesh
              position={[headOffsetX * 0.5, rRoller * 1.6 + pushrodDy * 0.5, 0]}
              rotation={[0, 0, pushrodTiltZ]}
            >
              <cylinderGeometry args={[rRoller * 0.24, rRoller * 0.24, pushrodLen, 12]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
            </mesh>
          </group>

          {/* Overhead OHV Rocker Shaft Pedestal + Seesaw Rocker + Inline Poppet Valve at Bore Center */}
          <group position={[headOffsetX, 0, 0]}>
            <mesh
              position={[0, yRockerPivot + explodeProgress * 0.14, dCamLever]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[rRoller * 0.44, rRoller * 0.44, lobeW * 1.45, 16]} />
              <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
            </mesh>

            <group
              ref={(el) => {
                rkRef.current = el;
              }}
              position={[0, yRockerPivot + explodeProgress * 0.14, dCamLever]}
            >
              <mesh geometry={isIn ? geoms.inLever : geoms.exLever}>
                <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
              </mesh>
              <mesh position={[0, -rRoller * 0.28, dValveLever]}>
                <cylinderGeometry args={[rValve * 0.14, rValve * 0.18, rRoller * 0.42, 12]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
              </mesh>
            </group>

            <group
              position={[0, yRockerPivot - rRoller * 0.52, dCamLever + dValveLever]}
              rotation={[valveTiltRad, 0, 0]}
            >
              <ValveAndSpringUnit
                valveOffsetsX={[0]}
                valveStemLen={valveStemLen}
                springRestH={springRestH}
                rValve={rValve}
                springGeom={geoms.spring}
                isIn={isIn}
                explodeYOffset={-explodeProgress * 0.14}
                isSpringAlert={isSpringAlert}
                sRef={sRef}
                vRef={vRef}
                springMatRefCb={(m) => {
                  springMatRefs.current[isIn ? 0 : 1] = m;
                }}
              />
            </group>
          </group>
        </group>
      );
    }

    // 2. DOHC Roller Finger Follower UNDERNEATH cam (renders 1 follower + HLA per valve in 4V DOHC!)
    if (isFinger) {
      const yPivot = -(rBase + rRoller);
      const leverPivotZ = zSign * dCamLever;
      const rollerLocalZ = -zSign * dCamLever;
      const valvePivotZ = -zSign * dValveLever;
      const valveWorldZ = leverPivotZ + valvePivotZ;

      return (
        <group
          key={`station_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[shaft.bankAngleRad + valveTiltRad, 0, 0]}
        >
          {/* Stationary HLA Pivot Post(s) aligned with each valve in Cylinder #1 */}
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

          {/* Pivoting Twin/Single Finger Follower + Needle Roller(s) kissing cam underside */}
          <group
            ref={(el) => {
              rkRef.current = el;
            }}
            position={[0, yPivot - explodeProgress * 0.08, leverPivotZ]}
          >
            {valveOffsetsX.map((vx, idx) => (
              <group key={`ff_${idx}`} position={[vx, 0, 0]}>
                <mesh geometry={isIn ? geoms.inLever : geoms.exLever}>
                  <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
                </mesh>
                <group position={[0, 0, rollerLocalZ]}>
                  <group
                    ref={
                      idx === 0
                        ? (el) => {
                            rlRef.current = el;
                          }
                        : undefined
                    }
                  >
                    <mesh rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rRoller, rRoller, lobeW * 0.88, 24]} />
                      <meshStandardMaterial
                        ref={
                          idx === 0
                            ? (m) => {
                                hertzMatRefs.current[isIn ? 0 : 1] = m;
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
                    <cylinderGeometry args={[rRoller * 0.36, rRoller * 0.36, lobeW * 1.1, 12]} />
                    <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
                  </mesh>
                </group>
                <mesh position={[0, -rRoller * 0.36, valvePivotZ]}>
                  <cylinderGeometry args={[rValve * 0.18, rValve * 0.14, rRoller * 0.38, 12]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
                </mesh>
              </group>
            ))}
          </group>

          {/* Downward-Opening Poppet Valve(s) & Spring(s) beneath Finger Tips */}
          <group position={[0, yPivot - rRoller * 0.56, valveWorldZ]}>
            <ValveAndSpringUnit
              valveOffsetsX={valveOffsetsX}
              valveStemLen={valveStemLen}
              springRestH={springRestH}
              rValve={rValve}
              springGeom={geoms.spring}
              isIn={isIn}
              explodeYOffset={-explodeProgress * 0.16}
              isSpringAlert={isSpringAlert}
              sRef={sRef}
              vRef={vRef}
              springMatRefCb={(m) => {
                springMatRefs.current[isIn ? 0 : 1] = m;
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
      const armGeoms = isIn ? geoms.inArms : geoms.exArms;

      return (
        <group
          key={`station_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[shaft.bankAngleRad, 0, 0]}
        >
          {/* Stationary Rocker Fulcrum Shaft Pin */}
          <mesh
            position={[0, yPivot + explodeProgress * 0.14, leverPivotZ]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[rRoller * 0.44, rRoller * 0.44, lobeW * 1.45, 16]} />
            <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
          </mesh>

          {/* Mirrored Seesaw or Y-Forked Rocker Assembly */}
          <group
            ref={(el) => {
              rkRef.current = el;
            }}
            position={[0, yPivot + explodeProgress * 0.14, leverPivotZ]}
          >
            <mesh geometry={isIn ? geoms.inLever : geoms.exLever}>
              <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
            </mesh>
            {!rockerReachesInward &&
              armGeoms.map((armG, idx) => (
                <mesh key={`arm_${idx}`} geometry={armG}>
                  <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
                </mesh>
              ))}
            {rockerReachesInward &&
              valveOffsetsX.length === 2 &&
              armGeoms.map((armG, idx) => (
                <mesh key={`darm_${idx}`} geometry={armG}>
                  <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
                </mesh>
              ))}

            {/* Low-Friction Cam Needle Roller Wheel */}
            <group position={[0, 0, rollerLocalZ]}>
              <group
                ref={(el) => {
                  rlRef.current = el;
                }}
              >
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rRoller, rRoller, lobeW * 0.92, 24]} />
                  <meshStandardMaterial
                    ref={(m) => {
                      hertzMatRefs.current[isIn ? 0 : 1] = m;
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
                <cylinderGeometry args={[rRoller * 0.36, rRoller * 0.36, lobeW * 1.15, 12]} />
                <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
              </mesh>
            </group>

            {/* Tappet Adjuster Screw(s) + Locknut(s) aligned with bore-centered Valve Tip(s) */}
            {valveOffsetsX.map((vx, idx) => (
              <group key={`tapp_${idx}`} position={[headOffsetX + vx, -rRoller * 0.25, valvePivotZ]}>
                <mesh>
                  <cylinderGeometry args={[rValve * 0.16, rValve * 0.2, rRoller * 0.48, 12]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
                </mesh>
                <mesh position={[0, rRoller * 0.24, 0]}>
                  <cylinderGeometry args={[rValve * 0.28, rValve * 0.28, 0.008, 6]} />
                  <meshStandardMaterial color="#D97706" metalness={0.86} roughness={0.24} />
                </mesh>
              </group>
            ))}
          </group>

          {/* Tilted Downward-Opening Poppet Valve(s) & Spring(s) centered on Cylinder #1 Bore */}
          <group
            position={[headOffsetX, yPivot - rRoller * 0.48, valveWorldZ]}
            rotation={[valveTiltRad, 0, 0]}
          >
            <ValveAndSpringUnit
              valveOffsetsX={valveOffsetsX}
              valveStemLen={valveStemLen}
              springRestH={springRestH}
              rValve={rValve}
              springGeom={geoms.spring}
              isIn={isIn}
              explodeYOffset={-explodeProgress * 0.14}
              isSpringAlert={isSpringAlert}
              sRef={sRef}
              vRef={vRef}
              springMatRefCb={(m) => {
                springMatRefs.current[isIn ? 0 : 1] = m;
              }}
            />
          </group>
        </group>
      );
    }

    // 4. Direct-Acting OHC Bucket Tappet / Mushroom Tappet / Direct Roller (Cam sits ABOVE bucket)
    const directValveTopY = -(rBase + (isDirectRoller ? rRoller * 2.15 : 0.048));
    const bucketR =
      valveCount === 2 ? Math.min(rTappetFace, pairHalfX * 0.86) : rTappetFace;
    return (
      <group
        key={`station_${role}`}
        position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
        rotation={[shaft.bankAngleRad + valveTiltRad, 0, 0]}
      >
        {/* Follower Bucket(s) directly UNDER cam lobe at y = -(rBase + camLift) */}
        <group
          ref={(el) => {
            fRef.current = el;
          }}
          position={[0, -rBase, params.followerOffsetMm * MM_TO_SCENE]}
        >
          {valveOffsetsX.map((vx, idx) =>
            isDirectRoller ? (
              <group key={`dr_${idx}`} position={[vx, -rRoller, 0]}>
                <group
                  ref={
                    idx === 0
                      ? (el) => {
                          rlRef.current = el;
                        }
                      : undefined
                  }
                >
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rRoller, rRoller, lobeW * 0.88, 24]} />
                    <meshStandardMaterial
                      ref={
                        idx === 0
                          ? (m) => {
                              hertzMatRefs.current[isIn ? 0 : 1] = m;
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
                <mesh position={[0, -rRoller * 1.15, 0]}>
                  <cylinderGeometry args={[rRoller * 0.72, rRoller * 0.72, rRoller * 1.4, 16]} />
                  <meshStandardMaterial color="#64748B" metalness={0.85} roughness={0.26} />
                </mesh>
              </group>
            ) : (
              <group key={`bk_${idx}`} position={[vx, 0, 0]}>
                <mesh position={[0, -0.008, 0]}>
                  <cylinderGeometry
                    args={[
                      bucketR * (isMushroom ? 1.12 : 1),
                      bucketR * (isMushroom ? 1.12 : 1),
                      0.016,
                      24,
                    ]}
                  />
                  <meshStandardMaterial
                    ref={
                      idx === 0
                        ? (m) => {
                            hertzMatRefs.current[isIn ? 0 : 1] = m;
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
                <mesh position={[0, -0.036, 0]}>
                  <cylinderGeometry
                    args={[
                      bucketR * (isMushroom ? 0.65 : 0.92),
                      bucketR * (isMushroom ? 0.65 : 0.92),
                      0.044,
                      20,
                    ]}
                  />
                  <meshStandardMaterial color="#475569" metalness={0.82} roughness={0.28} />
                </mesh>
              </group>
            )
          )}
        </group>

        {/* Downward-Opening Poppet Valve(s) & Spring(s) aligned with Chamber Inclination */}
        <group position={[0, directValveTopY, params.followerOffsetMm * MM_TO_SCENE]}>
          <ValveAndSpringUnit
            valveOffsetsX={valveOffsetsX}
            valveStemLen={valveStemLen}
            springRestH={springRestH}
            rValve={rValve}
            springGeom={geoms.spring}
            isIn={isIn}
            explodeYOffset={-explodeProgress * 0.14}
            isSpringAlert={isSpringAlert}
            sRef={sRef}
            vRef={vRef}
            springMatRefCb={(m) => {
              springMatRefs.current[isIn ? 0 : 1] = m;
            }}
          />
        </group>
      </group>
    );
  };

  // Compute exact Cylinder #1 Bore Deck Y from real closed/open valve geometry so Bore Ring sits cleanly below valves
  const inTiltRad = blueprint.intakeValveTiltDeg * DEG_TO_RAD;
  const inTiltCos = Math.cos(inTiltRad);
  const intakeShY = (intakeShaft?.positionOffsetMm[1] ?? primaryShaft?.positionOffsetMm[1] ?? 0) * MM_TO_SCENE;
  const isDirectRoller =
    !isOhv && !isFinger && !isSeesawOrFork && params.followerType === 'roller_follower';
  let cyl1ClosedValveHeadY: number;
  if (isOhv) {
    cyl1ClosedValveHeadY =
      intakeShY + ohvHeadLiftH + rRoller * 0.58 - valveStemLen * inTiltCos;
  } else if (isSeesawOrFork) {
    cyl1ClosedValveHeadY =
      intakeShY + rBase + rRoller * 0.52 - valveStemLen * inTiltCos;
  } else if (isFinger) {
    const valLocalY = -(rBase + rRoller * 1.56 + valveStemLen);
    const valLocalZ = inDCamLever - inDValveLever;
    cyl1ClosedValveHeadY =
      intakeShY + valLocalY * inTiltCos - valLocalZ * Math.sin(inTiltRad);
  } else {
    cyl1ClosedValveHeadY =
      intakeShY - (rBase + (isDirectRoller ? rRoller * 2.15 : 0.048) + valveStemLen) * inTiltCos;
  }
  const boreDeckY = cyl1ClosedValveHeadY - inMaxLift - 0.015;
  const boreRefHeight = Math.max(0.09, Math.min(0.18, params.strokeMm * 0.38 * MM_TO_SCENE));

  const outlineColor = analysis.dangers.hasUndercut
    ? '#EF4444'
    : analysis.dangers.hasPressureAngleDanger
      ? '#F2B84B'
      : '#28C78A';

  return (
    <group position={[centerOffsetX, centerOffsetY, centerOffsetZ]} scale={fitScale}>
      {/* Synchronized 2x-Speed Crankshaft Timing Reference Gear */}
      {primaryShaft && (
        <group
          position={[
            (primaryShaft.xEndMm + 28) * MM_TO_SCENE + explodeProgress * 0.24,
            0,
            0,
          ]}
        >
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
              position={[0, Math.max(rJournal * 0.55, rBase * 0.62), lobeW * 0.65]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.006, 0.006, 0.01, 10]} />
              <meshStandardMaterial color="#F59E0B" metalness={0.6} roughness={0.3} />
            </mesh>
          </group>
        </group>
      )}

      {/* Multi-Camshaft Assembly (1..4 Shafts or Per-Shaft Isolation + Hollow Bore + TDC Pointer + Conjugate Lobes) */}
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
            {/* Stationary 12-o'clock TDC Index Reference Pointer above Cam Sprocket */}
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
              {/* Dynamic Hollow or Solid Machined Alloy Camshaft Core */}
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

              {/* Precision Ground Cam Bearing Journals */}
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

              {/* 40-Tooth 2:1 Camshaft Timing Sprocket + Rotating TDC Timing Pin at Front Nose */}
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

              {/* Conjugate Cam Lobes mounted with exact (camPhaseDeg + contactAngleDeg) phasing */}
              {sh.lobes.map((lb, lIdx) => {
                const isSampleIn = inSampleLobe && lb.id === inSampleLobe.id;
                const totalMountRad = (lb.camPhaseDeg + lb.contactAngleDeg) * DEG_TO_RAD;
                const isTwinCyl1Dohc =
                  lb.cylinderIndex === 0 &&
                  params.valvetrainArch === 'dohc' &&
                  (isFinger || !isLeverStyle) &&
                  (lb.kind === 'intake' ? blueprint.intakeValvesPerCyl : blueprint.exhaustValvesPerCyl) === 2;
                const pairX = lb.kind === 'intake' ? inPairHalfX : exPairHalfX;
                const lobeRenderXs = isTwinCyl1Dohc ? [-pairX, pairX] : [0];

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
                      <Html position={[0, -(rBase + 0.03), 0]} center zIndexRange={[20, 0]}>
                        <div className="pointer-events-none whitespace-nowrap bg-[#0D0D0D]/90 border border-[#292929] px-1 py-0.5 text-[8px] font-mono-num text-[#CBD5E1] rounded-[2px]">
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

      {/* Live Cutaway Valvetrain Follower, Rocker/Finger, Spring & Valve Stations (Cylinder #1) */}
      {renderFollowerStation(
        'intake',
        intakeShaft,
        inSampleLobe,
        inFollowerRef,
        inRollerRef,
        inRockerRef,
        inValveRef,
        inSpringRef,
        rInValve
      )}
      {renderFollowerStation(
        'exhaust',
        exhaustShaft,
        exSampleLobe,
        exFollowerRef,
        exRollerRef,
        exRockerRef,
        exValveRef,
        exSpringRef,
        rExValve
      )}

      {/* Cylinder #1 Cutaway Bore Sleeve & Combustion Deck Ring Reference (Bore Diameter) */}
      {primaryShaft && (
        <group
          position={[cyl1MidX, boreDeckY - boreRefHeight * 0.5, 0]}
          rotation={[primaryShaft.bankAngleRad, 0, 0]}
        >
          <mesh>
            <cylinderGeometry args={[rBore, rBore, boreRefHeight, 32, 1, true]} />
            <meshStandardMaterial
              color="#334155"
              metalness={0.5}
              roughness={0.6}
              transparent
              opacity={0.18}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0, boreRefHeight * 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[rBore, 0.0035, 8, 36]} />
            <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      )}

      {showDimensions && inSampleLobe && analysis.dangers.hasUndercut && (
        <Html
          position={[
            inSampleLobe.axialXMm * MM_TO_SCENE,
            (intakeShaft?.positionOffsetMm[1] ?? 0) * MM_TO_SCENE + rBase + 0.08,
            (intakeShaft?.positionOffsetMm[2] ?? 0) * MM_TO_SCENE,
          ]}
          center
          zIndexRange={[20, 0]}
        >
          <div className="pointer-events-none whitespace-nowrap bg-[#7F1D1D]/95 border border-[#EF4444] px-1.5 py-0.5 text-[9px] font-mono-num text-[#FEE2E2] rounded-[2px]">
            DANGER: UNDERCUT FLANK ({analysis.dynamics.minCamCurvatureRadiusMm.toFixed(2)} mm)
          </div>
        </Html>
      )}
      {showDimensions && primaryShaft && (
        <group>
          <Line
            points={[
              [primaryShaft.xStartMm * MM_TO_SCENE, -0.22, 0.18],
              [primaryShaft.xEndMm * MM_TO_SCENE, -0.22, 0.18],
            ]}
            color="#00D9FF"
            lineWidth={1.5}
          />
          <Html
            position={[
              ((primaryShaft.xStartMm + primaryShaft.xEndMm) * 0.5) * MM_TO_SCENE,
              -0.28,
              0.18,
            ]}
            center
            zIndexRange={[20, 0]}
          >
            <div className="pointer-events-none whitespace-nowrap bg-[#0D0D0D]/95 border border-[#00D9FF] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono-num text-[#00D9FF] rounded-[2px]">
              Shaft L: {fmtDim(assembly.maxShaftLengthMm)} | {assembly.totalCamshaftCount}x Cams ({assembly.totalLobeCount} Lobes)
            </div>
          </Html>
          {inSampleLobe && (
            <Html
              position={[
                inSampleLobe.axialXMm * MM_TO_SCENE,
                primaryShaft.positionOffsetMm[1] * MM_TO_SCENE + rBase + springRestH * 1.45 + 0.14,
                primaryShaft.positionOffsetMm[2] * MM_TO_SCENE,
              ]}
              center
              zIndexRange={[20, 0]}
            >
              <div className="pointer-events-none whitespace-nowrap bg-[#0D0D0D]/95 border border-[#28C78A] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono-num text-[#28C78A] rounded-[2px]">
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
