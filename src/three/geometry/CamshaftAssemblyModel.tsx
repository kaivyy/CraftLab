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
  zStart: number,
  zEnd: number,
  height: number,
  widthX: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const zMid = (zStart + zEnd) * 0.5;
  s.moveTo(zStart, -height * 0.42);
  s.lineTo(zStart, height * 0.45);
  s.quadraticCurveTo(zMid, height * 0.72, zEnd, height * 0.35);
  s.lineTo(zEnd, -height * 0.45);
  s.quadraticCurveTo(zMid, -height * 0.25, zStart, -height * 0.42);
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

  const visibleShafts = useMemo(() => {
    if (!selectedShaftId || selectedShaftId === 'all') return assembly.shafts;
    const match = assembly.shafts.filter((s) => s.id === selectedShaftId);
    return match.length > 0 ? match : assembly.shafts;
  }, [assembly.shafts, selectedShaftId]);

  const rBase = params.baseCircleDiameterMm * 0.5 * MM_TO_SCENE;
  const rShaft = params.shaftDiameterMm * 0.5 * MM_TO_SCENE;
  const rShaftCore = Math.max(0, Math.min(params.shaftDiameterMm - 2, params.shaftCoreBoreMm ?? 0)) * 0.5 * MM_TO_SCENE;
  const rJournal = params.journalDiameterMm * 0.5 * MM_TO_SCENE;
  const journalW = params.journalWidthMm * MM_TO_SCENE;
  const lobeW = params.lobeWidthMm * MM_TO_SCENE;
  const rRoller = params.rollerRadiusMm * MM_TO_SCENE;
  const rTappetFace = params.tappetFaceDiameterMm * 0.5 * MM_TO_SCENE;
  const inMaxLift = analysis.timingCard.intakePeakValveLiftMm * MM_TO_SCENE;
  const springRestH = Math.max(0.08, inMaxLift * 3.1 + 0.03);
  const valveStemLen = springRestH * 1.45;
  const rInValve = Math.max(0.024, params.intakeValveDiaMm * 0.5 * MM_TO_SCENE);
  const rExValve = Math.max(0.022, params.exhaustValveDiaMm * 0.5 * MM_TO_SCENE);
  const primaryLenScene = (visibleShafts[0]?.lengthMm ?? 120) * MM_TO_SCENE + 0.06;

  const isFinger = params.followerType === 'finger_follower';
  const isRocker = params.followerType === 'rocker_arm';
  const dCamLever = Math.max(
    0.055,
    params.fingerPivotLengthMm * MM_TO_SCENE * (isRocker ? 0.52 : 0.55)
  );
  const dValveLever =
    dCamLever * Math.max(isFinger ? 1.05 : 1.0, params.rockerArmRatio);

  // Build Three.js geometries scaled cleanly in scene units
  const geoms = useMemo(() => {
    const inLobe = createMillimeterLobeGeometry(analysis.intakeProfile, params.lobeWidthMm);
    inLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    inLobe.computeVertexNormals();

    const exLobe = createMillimeterLobeGeometry(analysis.exhaustProfile, params.lobeWidthMm);
    exLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    exLobe.computeVertexNormals();

    const shaftCore = createHollowShaftGeometry(rShaft, rShaftCore, primaryLenScene);
    const camGear = createCamGearWheelGeometry(Math.max(rJournal * 1.45, rBase * 1.65), rShaft * 0.72, lobeW * 0.9, 40);
    const crankGear = createCamGearWheelGeometry(Math.max(rJournal * 0.75, rBase * 0.85), rShaft * 0.65, lobeW * 0.9, 20);
    const spring = createHelicalValveSpringGeometry(rInValve * 0.52, springRestH, Math.max(0.004, rInValve * 0.095));
    const leverZStart = isRocker ? -dCamLever - rRoller * 0.35 : -rRoller * 0.45;
    const leverZEnd = dValveLever + rRoller * 0.35;
    const lever = createLeverFollowerGeometry(
      leverZStart,
      leverZEnd,
      Math.max(0.018, rBase * 0.42),
      lobeW * 0.9
    );

    return { inLobe, exLobe, shaftCore, camGear, crankGear, spring, lever };
  }, [
    analysis.intakeProfile,
    analysis.exhaustProfile,
    params.lobeWidthMm,
    isRocker,
    dCamLever,
    dValveLever,
    rRoller,
    rBase,
    rJournal,
    rShaft,
    rShaftCore,
    primaryLenScene,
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
      geoms.lever.dispose();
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

  const primaryShaft = visibleShafts[0];
  const intakeShaft =
    visibleShafts.find((s) => s.role === 'intake') ??
    visibleShafts.find((s) => s.role === 'combined');
  const exhaustShaft =
    visibleShafts.find((s) => s.role === 'exhaust') ??
    visibleShafts.find((s) => s.role === 'combined');
  const inSampleLobe =
    intakeShaft?.lobes.find((l) => l.kind === 'intake');
  const exSampleLobe =
    exhaustShaft?.lobes.find((l) => l.kind === 'exhaust');

  // Compute global or per-shaft/lobe-focus fit scale so every configuration (1-cyl to V12) frames sharply
  const { fitScale, centerOffsetX, centerOffsetY, centerOffsetZ } = useMemo(() => {
    if (lobeFocusMode && intakeShaft && inSampleLobe) {
      const sy = intakeShaft.positionOffsetMm[1] * MM_TO_SCENE;
      const sz = intakeShaft.positionOffsetMm[2] * MM_TO_SCENE;
      const lx = inSampleLobe.axialXMm * MM_TO_SCENE;
      const focusScale = Math.max(1.4, Math.min(3.2, 0.72 / Math.max(0.08, rBase + inMaxLift)));
      return {
        fitScale: focusScale,
        centerOffsetX: -lx * focusScale,
        centerOffsetY: -(sy + rBase * 0.9) * focusScale,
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
      minY = Math.min(minY, sy - 0.14);
      maxY = Math.max(maxY, sy + 0.34);
      minZ = Math.min(minZ, sz - 0.18);
      maxZ = Math.max(maxZ, sz + 0.18);
    }
    const spanX = Math.max(0.32, maxX - minX + 0.28);
    const spanY = Math.max(0.32, maxY - Math.min(minY, -0.05) + 0.18);
    const spanZ = Math.max(0.32, maxZ - minZ + 0.2);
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
  }, [visibleShafts, lobeFocusMode, intakeShaft, inSampleLobe, rBase, inMaxLift]);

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
      if (g) g.rotation.x = -(degCam * Math.PI) / 180;
    }
    if (crankGearRef.current) {
      crankGearRef.current.rotation.x = -(degCA * Math.PI) / 180;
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

    // Exact rigid-body lever kinematics vs direct-acting follower
    const inSinAlpha = Math.min(0.85, Math.max(-0.1, inCamY / dCamLever));
    const exSinAlpha = Math.min(0.85, Math.max(-0.1, exCamY / dCamLever));
    const inLeverValY = dValveLever * inSinAlpha;
    const exLeverValY = dValveLever * exSinAlpha;

    if (isRocker || isFinger) {
      if (inRockerRef.current) {
        inRockerRef.current.rotation.x = isRocker
          ? Math.asin(inSinAlpha)
          : -Math.asin(inSinAlpha);
      }
      if (exRockerRef.current) {
        exRockerRef.current.rotation.x = isRocker
          ? Math.asin(exSinAlpha)
          : -Math.asin(exSinAlpha);
      }
      const rollerRollRad = (degCam * Math.PI) / 180 * (rBase / Math.max(0.005, rRoller));
      if (inRollerRef.current) inRollerRef.current.rotation.x = rollerRollRad;
      if (exRollerRef.current) exRollerRef.current.rotation.x = rollerRollRad;

      const inValShift = isRocker ? -inLeverValY : inLeverValY;
      const exValShift = isRocker ? -exLeverValY : exLeverValY;
      if (inValveRef.current) {
        inValveRef.current.position.y = inValShift + explodeProgress * (isRocker ? -0.18 : 0.24);
      }
      if (exValveRef.current) {
        exValveRef.current.position.y = exValShift + explodeProgress * (isRocker ? -0.18 : 0.24);
      }
      if (inSpringRef.current) {
        inSpringRef.current.scale.y = Math.max(0.32, (springRestH - inLeverValY) / springRestH);
        if (!isRocker) {
          inSpringRef.current.position.y = inLeverValY + explodeProgress * 0.2;
        }
      }
      if (exSpringRef.current) {
        exSpringRef.current.scale.y = Math.max(0.32, (springRestH - exLeverValY) / springRestH);
        if (!isRocker) {
          exSpringRef.current.position.y = exLeverValY + explodeProgress * 0.2;
        }
      }
    } else {
      if (inFollowerRef.current) {
        inFollowerRef.current.position.y = rBase + inCamY + explodeProgress * 0.14;
      }
      if (exFollowerRef.current) {
        exFollowerRef.current.position.y = rBase + exCamY + explodeProgress * 0.14;
      }
      const rollerRollRad = (degCam * Math.PI) / 180 * (rBase / Math.max(0.005, rRoller));
      if (inRollerRef.current) inRollerRef.current.rotation.x = rollerRollRad;
      if (exRollerRef.current) exRollerRef.current.rotation.x = rollerRollRad;

      if (inValveRef.current) {
        inValveRef.current.position.y = inCamY + explodeProgress * 0.24;
      }
      if (exValveRef.current) {
        exValveRef.current.position.y = exCamY + explodeProgress * 0.24;
      }
      if (inSpringRef.current) {
        inSpringRef.current.scale.y = Math.max(0.32, (springRestH - inCamY) / springRestH);
        inSpringRef.current.position.y = inCamY + explodeProgress * 0.2;
      }
      if (exSpringRef.current) {
        exSpringRef.current.scale.y = Math.max(0.32, (springRestH - exCamY) / springRestH);
        exSpringRef.current.position.y = exCamY + explodeProgress * 0.2;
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
  const opacity = visualizationMode === 'xray' ? 0.38 : visualizationMode === 'transparent' ? 0.58 : 1;
  const clipPlanes = isSection ? [clipPlane] : [];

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
    const leverPivotZ = isRocker ? dCamLever : -dCamLever;
    const rollerLocalZ = isRocker ? -dCamLever : dCamLever;
    const valveWorldZ = isRocker ? dCamLever + dValveLever : -dCamLever + dValveLever;
    const yPivot = rBase + rRoller;
    const isDirectRoller = !isRocker && !isFinger && params.followerType === 'roller_follower';
    const isMushroom = params.followerType === 'mushroom_tappet';
    const directValveYBase = rBase + (isDirectRoller ? rRoller * 2.15 : 0.056);

    if (isRocker) {
      // Center-Pivot Seesaw Rocker Arm: Cam roller (-dCam) rides lobe top; valve side (+dValve) pushes valve downward
      return (
        <group
          key={`station_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[shaft.bankAngleRad, 0, 0]}
        >
          {/* Stationary Rocker Fulcrum Shaft Pin */}
          <mesh position={[0, yPivot + explodeProgress * 0.14, leverPivotZ]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[rRoller * 0.44, rRoller * 0.44, lobeW * 1.45, 16]} />
            <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
          </mesh>

          {/* Rigid Seesaw Rocker Assembly (Arm + Cam Roller + Tappet Screw Pad) */}
          <group
            ref={(el) => {
              rkRef.current = el;
            }}
            position={[0, yPivot + explodeProgress * 0.14, leverPivotZ]}
          >
            <mesh geometry={geoms.lever}>
              <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
            </mesh>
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
            {/* Tappet Adjuster Elephant Foot kissing Valve Tip */}
            <mesh position={[0, -rRoller * 0.25, dValveLever]}>
              <cylinderGeometry args={[rValve * 0.16, rValve * 0.22, rRoller * 0.5, 12]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
            </mesh>
          </group>

          {/* Downward-Opening Poppet Valve & Compressing Spring */}
          <group position={[0, yPivot - rRoller * 0.5, valveWorldZ]}>
            <group
              ref={(el) => {
                sRef.current = el;
              }}
              position={[0, -springRestH + explodeProgress * 0.12, 0]}
            >
              <mesh geometry={geoms.spring}>
                <meshStandardMaterial
                  ref={(m) => {
                    springMatRefs.current[isIn ? 0 : 1] = m;
                  }}
                  color={
                    analysis.dangers.hasValveFloat || analysis.dangers.hasCoilBind ? '#F87171' : '#94A3B8'
                  }
                  emissive="#DC2626"
                  emissiveIntensity={0}
                  metalness={0.9}
                  roughness={0.22}
                />
              </mesh>
            </group>
            <group
              ref={(el) => {
                vRef.current = el;
              }}
            >
              <mesh position={[0, -valveStemLen * 0.5, 0]}>
                <cylinderGeometry args={[rValve * 0.14, rValve * 0.14, valveStemLen, 12]} />
                <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
              </mesh>
              <mesh position={[0, -0.006, 0]}>
                <cylinderGeometry args={[rValve * 0.42, rValve * 0.6, 0.012, 18]} />
                <meshStandardMaterial color={isIn ? '#0284C7' : '#EA580C'} metalness={0.86} roughness={0.22} />
              </mesh>
              <mesh position={[0, -valveStemLen, 0]}>
                <cylinderGeometry args={[rValve, rValve * 0.28, 0.012, 22]} />
                <meshStandardMaterial color={isIn ? '#38BDF8' : '#FB923C'} metalness={0.88} roughness={0.2} />
              </mesh>
            </group>
          </group>
        </group>
      );
    }

    if (isFinger) {
      // DOHC Finger Follower: Stationary HLA Pivot (-dCam), Cam Roller (world z=0), Valve Tip (-dCam+dValve)
      return (
        <group
          key={`station_${role}`}
          position={[xPos, shPos[1] * MM_TO_SCENE, shPos[2] * MM_TO_SCENE]}
          rotation={[shaft.bankAngleRad, 0, 0]}
        >
          {/* Stationary HLA Pivot Ball Post */}
          <mesh position={[0, yPivot * 0.72, leverPivotZ]}>
            <cylinderGeometry args={[rRoller * 0.42, rRoller * 0.48, yPivot * 0.56, 14]} />
            <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.26} />
          </mesh>

          {/* Pivoting Rigid Finger Follower + Attached Roller Wheel */}
          <group
            ref={(el) => {
              rkRef.current = el;
            }}
            position={[0, yPivot + explodeProgress * 0.14, leverPivotZ]}
          >
            <mesh geometry={geoms.lever}>
              <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
            </mesh>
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
            {/* Contact Pad under Finger Tip pushing Valve */}
            <mesh position={[0, rRoller * 0.35, dValveLever]}>
              <cylinderGeometry args={[rValve * 0.2, rValve * 0.16, rRoller * 0.45, 12]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
            </mesh>
          </group>

          {/* Synchronized Valve & Compressing Spring directly above Finger Tip */}
          <group position={[0, yPivot + rRoller * 0.55, valveWorldZ]}>
            <group
              ref={(el) => {
                sRef.current = el;
              }}
              position={[0, explodeProgress * 0.2, 0]}
            >
              <mesh geometry={geoms.spring}>
                <meshStandardMaterial
                  ref={(m) => {
                    springMatRefs.current[isIn ? 0 : 1] = m;
                  }}
                  color={
                    analysis.dangers.hasValveFloat || analysis.dangers.hasCoilBind ? '#F87171' : '#94A3B8'
                  }
                  emissive="#DC2626"
                  emissiveIntensity={0}
                  metalness={0.9}
                  roughness={0.22}
                />
              </mesh>
            </group>
            <group
              ref={(el) => {
                vRef.current = el;
              }}
            >
              <mesh position={[0, valveStemLen * 0.5, 0]}>
                <cylinderGeometry args={[rValve * 0.14, rValve * 0.14, valveStemLen, 12]} />
                <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
              </mesh>
              <mesh position={[0, springRestH * 0.95, 0]}>
                <cylinderGeometry args={[rValve * 0.6, rValve * 0.42, 0.012, 18]} />
                <meshStandardMaterial color={isIn ? '#0284C7' : '#EA580C'} metalness={0.86} roughness={0.22} />
              </mesh>
              <mesh position={[0, valveStemLen, 0]}>
                <cylinderGeometry args={[rValve * 0.28, rValve, 0.012, 22]} />
                <meshStandardMaterial color={isIn ? '#38BDF8' : '#FB923C'} metalness={0.88} roughness={0.2} />
              </mesh>
            </group>
          </group>
        </group>
      );
    }

    // Direct-Acting Bucket Tappet / Mushroom Tappet / Direct Roller Lifter
    return (
      <group
        key={`station_${role}`}
        position={[
          xPos,
          shPos[1] * MM_TO_SCENE,
          shPos[2] * MM_TO_SCENE,
        ]}
        rotation={[shaft.bankAngleRad, 0, 0]}
      >
        {/* Follower Body Contacting Cam Surface at y = rBase + camLift */}
        <group
          ref={(el) => {
            fRef.current = el;
          }}
          position={[0, rBase, params.followerOffsetMm * MM_TO_SCENE]}
        >
          {isDirectRoller ? (
            <group position={[0, rRoller, 0]}>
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
                <cylinderGeometry args={[rRoller * 0.38, rRoller * 0.38, lobeW * 1.15, 12]} />
                <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
              </mesh>
              <mesh position={[0, rRoller * 1.15, 0]}>
                <cylinderGeometry args={[rRoller * 0.72, rRoller * 0.72, rRoller * 1.4, 16]} />
                <meshStandardMaterial color="#64748B" metalness={0.85} roughness={0.26} />
              </mesh>
            </group>
          ) : (
            <group>
              {/* Flat / Mushroom Tappet Head & Cylindrical Body */}
              <mesh position={[0, 0.008, 0]}>
                <cylinderGeometry
                  args={[
                    rTappetFace * (isMushroom ? 1.16 : 1),
                    rTappetFace * (isMushroom ? 1.16 : 1),
                    0.016,
                    24,
                  ]}
                />
                <meshStandardMaterial
                  ref={(m) => {
                    hertzMatRefs.current[isIn ? 0 : 1] = m;
                  }}
                  color={analysis.dangers.hasHertzDanger ? '#FCA5A5' : '#CBD5E1'}
                  emissive="#EF4444"
                  emissiveIntensity={0}
                  metalness={0.92}
                  roughness={0.16}
                />
              </mesh>
              <mesh position={[0, 0.036, 0]}>
                <cylinderGeometry
                  args={[rTappetFace * (isMushroom ? 0.65 : 0.92), rTappetFace * (isMushroom ? 0.65 : 0.92), 0.044, 20]}
                />
                <meshStandardMaterial color="#475569" metalness={0.82} roughness={0.28} />
              </mesh>
            </group>
          )}
        </group>

        {/* Synchronized Poppet Valve & Compressing Helical Spring */}
        <group position={[0, directValveYBase, params.followerOffsetMm * MM_TO_SCENE]}>
          <group
            ref={(el) => {
              sRef.current = el;
            }}
            position={[0, explodeProgress * 0.2, 0]}
          >
            <mesh geometry={geoms.spring}>
              <meshStandardMaterial
                ref={(m) => {
                  springMatRefs.current[isIn ? 0 : 1] = m;
                }}
                color={
                  analysis.dangers.hasValveFloat || analysis.dangers.hasCoilBind ? '#F87171' : '#94A3B8'
                }
                emissive="#DC2626"
                emissiveIntensity={0}
                metalness={0.9}
                roughness={0.22}
              />
            </mesh>
          </group>
          <group
            ref={(el) => {
              vRef.current = el;
            }}
          >
            <mesh position={[0, valveStemLen * 0.5, 0]}>
              <cylinderGeometry args={[rValve * 0.14, rValve * 0.14, valveStemLen, 12]} />
              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
            </mesh>
            <mesh position={[0, springRestH * 0.95, 0]}>
              <cylinderGeometry args={[rValve * 0.6, rValve * 0.42, 0.012, 18]} />
              <meshStandardMaterial color={isIn ? '#0284C7' : '#EA580C'} metalness={0.86} roughness={0.22} />
            </mesh>
            <mesh position={[0, valveStemLen, 0]}>
              <cylinderGeometry args={[rValve * 0.28, rValve, 0.012, 22]} />
              <meshStandardMaterial color={isIn ? '#38BDF8' : '#FB923C'} metalness={0.88} roughness={0.2} />
            </mesh>
          </group>
        </group>
      </group>
    );
  };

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
            <mesh position={[0, Math.max(rJournal * 0.55, rBase * 0.62), lobeW * 0.65]} rotation={[0, 0, Math.PI / 2]}>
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
        const camGearR = Math.max(rJournal * 1.45, rBase * 1.65);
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
            <group position={[(sh.xEndMm + 22) * MM_TO_SCENE + explodeProgress * 0.24, camGearR + 0.022, 0]}>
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
                    analysis.dynamics.shaftWallThicknessMm < 2.2 && (params.shaftCoreBoreMm ?? 0) > 0.5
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
                <mesh position={[0, camGearR * 0.78, lobeW * 0.58]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.007, 0.007, 0.012, 12]} />
                  <meshStandardMaterial color="#00D9FF" emissive="#00D9FF" emissiveIntensity={0.45} metalness={0.4} roughness={0.2} />
                </mesh>
              </group>

              {/* Conjugate Cam Lobes (Exact Follower-Compensated Geometry + Curvature Ring) */}
              {sh.lobes.map((lb, lIdx) => {
                const isSampleIn = inSampleLobe && lb.id === inSampleLobe.id;
                return (
                  <group
                    key={lb.id}
                    position={[lb.axialXMm * MM_TO_SCENE, 0, 0]}
                    rotation={[(lb.camPhaseDeg * Math.PI) / 180, 0, 0]}
                  >
                    <mesh geometry={lb.kind === 'intake' ? geoms.inLobe : geoms.exLobe}>
                      <meshStandardMaterial
                        ref={(m) => {
                          if (sIdx === 0 && lIdx < 2) {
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
                    {isSampleIn && inLobeOutlinePts.length > 2 && (
                      <Line points={inLobeOutlinePts} color={outlineColor} lineWidth={2} />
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

      {/* Live Cutaway Valvetrain Follower, Spring & Valve Stations (Cylinder #1 Intake & Exhaust) */}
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
                Base {fmtDim(params.baseCircleDiameterMm)} | Lift {fmtDim(params.intakeCamLiftMm)} | W {fmtDim(params.lobeWidthMm)}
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
