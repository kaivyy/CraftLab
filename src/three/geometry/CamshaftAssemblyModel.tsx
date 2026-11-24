import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { createMillimeterLobeGeometry } from '@/modules/camshaft/camExport';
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
  onLiveCrankDegChange?: (degCA: number) => void;
}

const MM_TO_SCENE = 0.0042;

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
  len: number,
  height: number,
  widthX: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-len * 0.5, -height * 0.4);
  s.lineTo(-len * 0.5, height * 0.45);
  s.quadraticCurveTo(0, height * 0.72, len * 0.5, height * 0.35);
  s.lineTo(len * 0.5, -height * 0.45);
  s.quadraticCurveTo(0, -height * 0.25, -len * 0.5, -height * 0.4);
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: widthX,
    bevelEnabled: true,
    bevelThickness: widthX * 0.08,
    bevelSize: height * 0.08,
    bevelSegments: 2,
  });
  g.translate(0, 0, -widthX * 0.5);
  g.rotateY(Math.PI / 2);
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

  const liveCrankDegRef = useRef(manualCrankDeg);
  const uiEmitTimerRef = useRef(0);

  useEffect(() => {
    if (!running) {
      liveCrankDegRef.current = manualCrankDeg;
    }
  }, [manualCrankDeg, running]);

  const clipPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);

  const rBase = params.baseCircleDiameterMm * 0.5 * MM_TO_SCENE;
  const rShaft = params.shaftDiameterMm * 0.5 * MM_TO_SCENE;
  const rJournal = params.journalDiameterMm * 0.5 * MM_TO_SCENE;
  const journalW = params.journalWidthMm * MM_TO_SCENE;
  const lobeW = params.lobeWidthMm * MM_TO_SCENE;
  const rRoller = params.rollerRadiusMm * MM_TO_SCENE;
  const rTappetFace = params.tappetFaceDiameterMm * 0.5 * MM_TO_SCENE;
  const inMaxLift = analysis.timingCard.intakePeakValveLiftMm * MM_TO_SCENE;
  const exMaxLift = analysis.timingCard.exhaustPeakValveLiftMm * MM_TO_SCENE;
  const springRestH = Math.max(0.08, inMaxLift * 3.1 + 0.03);
  const valveStemLen = springRestH * 1.45;
  const rInValve = Math.max(0.024, params.intakeValveDiaMm * 0.5 * MM_TO_SCENE);
  const rExValve = Math.max(0.022, params.exhaustValveDiaMm * 0.5 * MM_TO_SCENE);

  // Build Three.js geometries scaled cleanly in scene units
  const geoms = useMemo(() => {
    const inLobe = createMillimeterLobeGeometry(analysis.intakeProfile, params.lobeWidthMm);
    inLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    inLobe.computeVertexNormals();

    const exLobe = createMillimeterLobeGeometry(analysis.exhaustProfile, params.lobeWidthMm);
    exLobe.scale(MM_TO_SCENE, MM_TO_SCENE, MM_TO_SCENE);
    exLobe.computeVertexNormals();

    const camGear = createCamGearWheelGeometry(Math.max(rJournal * 1.45, rBase * 1.65), rShaft * 0.72, lobeW * 0.9, 40);
    const crankGear = createCamGearWheelGeometry(Math.max(rJournal * 0.75, rBase * 0.85), rShaft * 0.65, lobeW * 0.9, 20);
    const spring = createHelicalValveSpringGeometry(rInValve * 0.52, springRestH, Math.max(0.004, rInValve * 0.095));
    const lever = createLeverFollowerGeometry(
      Math.max(0.075, params.fingerPivotLengthMm * MM_TO_SCENE * 0.95),
      Math.max(0.018, rBase * 0.42),
      lobeW * 0.9
    );

    return { inLobe, exLobe, camGear, crankGear, spring, lever };
  }, [analysis.intakeProfile, analysis.exhaustProfile, params.lobeWidthMm, params.fingerPivotLengthMm, rBase, rJournal, rShaft, lobeW, rInValve, springRestH]);

  useEffect(() => {
    return () => {
      geoms.inLobe.dispose();
      geoms.exLobe.dispose();
      geoms.camGear.dispose();
      geoms.crankGear.dispose();
      geoms.spring.dispose();
      geoms.lever.dispose();
    };
  }, [geoms]);

  // Compute global fit scale so every engine (Inline-2 up to V12) fits inside viewport uncropped
  const { fitScale, centerOffsetY } = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const sh of assembly.shafts) {
      minX = Math.min(minX, sh.xStartMm * MM_TO_SCENE);
      maxX = Math.max(maxX, sh.xEndMm * MM_TO_SCENE);
      const sy = sh.positionOffsetMm[1] * MM_TO_SCENE;
      const sz = sh.positionOffsetMm[2] * MM_TO_SCENE;
      minY = Math.min(minY, sy - 0.14);
      maxY = Math.max(maxY, sy + 0.34);
      minZ = Math.min(minZ, sz - 0.18);
      maxZ = Math.max(maxZ, sz + 0.18);
    }
    const spanX = Math.max(0.45, maxX - minX + 0.32);
    const spanY = Math.max(0.35, maxY - Math.min(minY, -0.05) + 0.18);
    const spanZ = Math.max(0.35, maxZ - minZ + 0.2);
    const scale = Math.max(0.32, Math.min(1.15, 1.75 / Math.max(spanX, spanY * 1.15, spanZ)));
    const midY = (maxY + Math.min(minY, -0.04)) * 0.5;
    return { fitScale: scale, centerOffsetY: -midY * scale };
  }, [assembly]);

  const primaryShaft = assembly.shafts[0];
  const intakeShaft = assembly.shafts.find((s) => s.role === 'intake') ?? primaryShaft;
  const exhaustShaft = assembly.shafts.find((s) => s.role === 'exhaust') ?? primaryShaft;
  const inSampleLobe =
    intakeShaft?.lobes.find((l) => l.cylinderIndex === 0 && l.kind === 'intake') ?? intakeShaft?.lobes[0];
  const exSampleLobe =
    exhaustShaft?.lobes.find((l) => l.cylinderIndex === 0 && l.kind === 'exhaust') ?? exhaustShaft?.lobes[0];

  useFrame((_, delta) => {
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
    for (let i = 0; i < assembly.shafts.length; i++) {
      const g = shaftRefs.current[i];
      if (g) g.rotation.x = -(degCam * Math.PI) / 180;
    }
    if (crankGearRef.current) {
      crankGearRef.current.rotation.x = -(degCA * Math.PI) / 180;
    }

    // Look up synchronized 720-degCA sample for Cylinder #1 cutaway follower/rocker/valve station
    const idx = Math.min(
      analysis.cycleSeries720.length - 1,
      Math.max(0, Math.round((((degCA % 720) + 720) % 720) / 2))
    );
    const pt = analysis.cycleSeries720[idx];
    if (!pt) return;

    const inCamY = pt.intakeCamLiftMm * MM_TO_SCENE;
    const exCamY = pt.exhaustCamLiftMm * MM_TO_SCENE;
    const inValY = pt.intakeValveLiftMm * MM_TO_SCENE;
    const exValY = pt.exhaustValveLiftMm * MM_TO_SCENE;

    if (inFollowerRef.current) {
      inFollowerRef.current.position.y = rBase + inCamY + explodeProgress * 0.14;
    }
    if (exFollowerRef.current) {
      exFollowerRef.current.position.y = rBase + exCamY + explodeProgress * 0.14;
    }
    if (inRollerRef.current && running) {
      inRollerRef.current.rotation.x += dt * 12 * speedMultiplier;
    }
    if (exRollerRef.current && running) {
      exRollerRef.current.rotation.x += dt * 12 * speedMultiplier;
    }

    const leverLen = Math.max(0.04, params.fingerPivotLengthMm * MM_TO_SCENE * 0.5);
    if (inRockerRef.current) {
      inRockerRef.current.rotation.x = -Math.atan2(inValY, leverLen);
    }
    if (exRockerRef.current) {
      exRockerRef.current.rotation.x = -Math.atan2(exValY, leverLen);
    }

    if (inValveRef.current) {
      inValveRef.current.position.y = inValY + explodeProgress * 0.24;
    }
    if (exValveRef.current) {
      exValveRef.current.position.y = exValY + explodeProgress * 0.24;
    }
    if (inSpringRef.current) {
      inSpringRef.current.scale.y = Math.max(0.32, (springRestH - inValY) / springRestH);
    }
    if (exSpringRef.current) {
      exSpringRef.current.scale.y = Math.max(0.32, (springRestH - exValY) / springRestH);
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
    const isRoller =
      params.followerType === 'roller_follower' ||
      params.followerType === 'finger_follower' ||
      params.followerType === 'rocker_arm';
    const isLever =
      params.followerType === 'finger_follower' || params.followerType === 'rocker_arm';
    const isMushroom = params.followerType === 'mushroom_tappet';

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
          {isRoller ? (
            <group position={[0, rRoller, 0]}>
              <group
                ref={(el) => {
                  rlRef.current = el;
                }}
              >
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rRoller, rRoller, lobeW * 0.92, 24]} />
                  <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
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
                <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.16} />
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

        {/* Finger Follower / Rocker Arm Lever Bridge (when active) */}
        {isLever && (
          <group
            position={[0, rBase + (isRoller ? rRoller * 2.1 : 0.05) + explodeProgress * 0.18, 0.04]}
            ref={(el) => {
              rkRef.current = el;
            }}
          >
            <mesh geometry={geoms.lever}>
              <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
            </mesh>
          </group>
        )}

        {/* Synchronized Poppet Valve & Compressing Helical Spring */}
        <group position={[0, rBase + (isRoller ? rRoller * 2.2 : 0.056) + inMaxLift * 0.25, 0]}>
          <group
            ref={(el) => {
              sRef.current = el;
            }}
            position={[0, springRestH * 0.15 + explodeProgress * 0.2, 0]}
          >
            <mesh geometry={geoms.spring}>
              <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.22} />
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

  return (
    <group position={[0, centerOffsetY, 0]} scale={fitScale}>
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

      {/* Multi-Camshaft Assembly (1..4 Shafts + Bearings + Spoked Timing Gears + Conjugate Lobes) */}
      {assembly.shafts.map((sh, sIdx) => {
        const shCenterX = ((sh.xStartMm + sh.xEndMm) * 0.5) * MM_TO_SCENE;
        const shLen = sh.lengthMm * MM_TO_SCENE;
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
              ref={(el) => {
                shaftRefs.current[sIdx] = el;
              }}
            >
              {/* Machined Hollow Alloy Camshaft Core */}
              <mesh position={[shCenterX, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rShaft, rShaft, shLen + 0.06, 24]} />
                <meshStandardMaterial
                  color="#94A3B8"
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

              {/* 40-Tooth 2:1 Camshaft Timing Sprocket at Front Nose */}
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
                <mesh position={[0, rJournal * 1.1, lobeW * 0.55]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.0055, 0.0055, 0.009, 10]} />
                  <meshStandardMaterial color="#00D9FF" metalness={0.5} roughness={0.25} />
                </mesh>
              </group>

              {/* Conjugate Cam Lobes (Exact Follower-Compensated Geometry) */}
              {sh.lobes.map((lb) => (
                <mesh
                  key={lb.id}
                  position={[
                    lb.axialXMm * MM_TO_SCENE,
                    0,
                    0,
                  ]}
                  rotation={[(lb.camPhaseDeg * Math.PI) / 180, 0, 0]}
                  geometry={lb.kind === 'intake' ? geoms.inLobe : geoms.exLobe}
                >
                  <meshStandardMaterial
                    color={lb.kind === 'intake' ? '#38BDF8' : '#FB923C'}
                    metalness={0.82}
                    roughness={0.2}
                    wireframe={wireframe}
                    transparent={transparent}
                    opacity={opacity}
                    clippingPlanes={clipPlanes}
                  />
                </mesh>
              ))}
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

      {/* 3D Dimension Lines & Callouts */}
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
          >
            <div className="pointer-events-none whitespace-nowrap bg-[#0D0D0D]/95 border border-[#00D9FF] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono-num text-[#00D9FF] rounded-[2px]">
              Shaft L: {fmtDim(assembly.maxShaftLengthMm)} | {assembly.totalCamshaftCount}x Cams ({assembly.totalLobeCount} Lobes)
            </div>
          </Html>
          {inSampleLobe && (
            <Html
              position={[
                inSampleLobe.axialXMm * MM_TO_SCENE,
                primaryShaft.positionOffsetMm[1] * MM_TO_SCENE + rBase + params.intakeCamLiftMm * MM_TO_SCENE + 0.44,
                primaryShaft.positionOffsetMm[2] * MM_TO_SCENE,
              ]}
              center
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
