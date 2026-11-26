import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import {
  computePistonKinematics,
  computePistonPartDimensions,
  computePistonTargetSpool,
  PISTON_MM_TO_SCENE,
  verifyPiston3DHeadGeometry,
  type PistonEngineParams,
} from '@/modules/piston-engine/pistonEngine';
import { useAppStore, type VisualizationMode } from '@/stores/useAppStore';
import { computeCamshaftAnalysis } from '@/modules/camshaft/camMath';
import { createMillimeterLobeGeometry } from '@/modules/camshaft/camExport';
import { evaluateValveLiftAtCrankAngle } from '@/modules/camshaft/valveTiming';
import type { CamProfileSample } from '@/modules/camshaft/types';
import { animationRuntime } from '../animationRuntime';
import { createAnimatedBeltTexture } from './engineKinematicsRig';
import {
  CylinderFourStrokeFx,
  ExternalFlowAndPlumeFx,
  type CylinderChamberAnchor,
  type FlowAnchor,
} from './EngineCombustionEffects';

export interface PistonEnginePartMeta {
  id: string;
  label: string;
  explodeOffset: [number, number, number];
  description: string;
}

export const PISTON_ENGINE_PARTS: Record<string, PistonEnginePartMeta> = {
  ice_crankshaft: {
    id: 'ice_crankshaft',
    label: 'Forged Crankshaft, Counterweights & Flywheel',
    explodeOffset: [-0.45, -0.18, 0],
    description:
      'Precision-ground alloy crankshaft with teardrop counterweight webs and machined ring-gear flywheel.',
  },
  ice_pistons_rods: {
    id: 'ice_pistons_rods',
    label: 'Forged 3-Ring Pistons & H-Beam Con-Rods',
    explodeOffset: [0, 0.34, 0],
    description:
      'Slipper-skirt 3-ring forged aluminum pistons, floating wrist pins & pocketed H-beam rods.',
  },
  ice_block: {
    id: 'ice_block',
    label: 'Contoured Crankcase, Liners & Stepped Oil Sump',
    explodeOffset: [0, -0.35, 0],
    description:
      'Arched main-saddle crankcase, honed water-jacket liners, bolted main caps & stepped baffled sump.',
  },
  ice_heads: {
    id: 'ice_heads',
    label: 'Sculpted Heads, Cams, Valves, Plugs & Coils',
    explodeOffset: [0, 0.56, 0],
    description:
      'Continuous pent-roof aluminum heads, MLS fire-ring gasket, 0.5x cams, poppet springs & pencil coils.',
  },
  ice_timing_fead: {
    id: 'ice_timing_fead',
    label: 'Front Timing Chain, Serpentine V-Belt & Alternator',
    explodeOffset: [0.58, 0.08, 0],
    description:
      'Front timing chain plane & separate FEAD multi-ribbed serpentine V-belt driving alternator & water pump.',
  },
  ice_manifolds: {
    id: 'ice_manifolds',
    label: 'Tapered Plenum, Throttle Body, Fuel Rail & Headers',
    explodeOffset: [0.22, 0.24, 0.36],
    description:
      'Curved runners, live-butterfly throttle body, billet fuel rail + injectors & thermal-glow headers.',
  },
  ice_accessories: {
    id: 'ice_accessories',
    label: 'Starter Motor, Spin-On Oil Filter & Dipstick',
    explodeOffset: [-0.36, -0.26, 0.34],
    description:
      'High-torque reduction starter engaging ring gear, spin-on oil filter canister & crankcase dipstick.',
  },
  ice_turbo: {
    id: 'ice_turbo',
    label: 'Turbocharger Airfoil Inducer & Exhaust Volute',
    explodeOffset: [-0.28, 0.16, -0.44],
    description:
      'Dual-volute snail housings with spinning backswept 8-blade billet compressor wheel.',
  },
};

interface PistonEngineModelProps {
  pistonParams: PistonEngineParams;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  showLabels: boolean;
  engineRunning: boolean;
  engineThrottlePct: number;
  engineCoverMode: EngineCoverMode;
  showCombustionFx?: boolean;
  ignitionAdvanceDeg?: number;
  exhaustGasTempC?: number;
}

const MM_TO_SCENE = PISTON_MM_TO_SCENE;

/** Compute normalized 4-stroke valve lift factor [0..1] via exact sin^2 lobe profile. */
function computeValveLiftFactor(
  thetaDeg: number,
  firingPhaseDeg: number,
  kind: 'in' | 'ex'
): number {
  const [start, end] = kind === 'in' ? [345, 585] : [135, 375];
  const pos = (((thetaDeg - firingPhaseDeg) % 720) + 720) % 720;
  for (const q of [pos, pos + 720, pos - 720]) {
    if (q >= start && q <= end) {
      const u = (q - start) / (end - start);
      const s = Math.sin(Math.PI * u);
      return s * s;
    }
  }
  return 0;
}

/** Build a precision toothed gear / sprocket ExtrudeGeometry lying in Y-Z plane, extruded along X. */
function createGearGeometry(
  outerR: number,
  innerR: number,
  thickness: number,
  teeth: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const rootR = outerR * 0.91;
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const phase = i % 4;
    const r = phase === 1 || phase === 2 ? outerR : rootR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  if (innerR > 0.002) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const bevelT = thickness * 0.1;
  const coreDepth = Math.max(0.002, thickness - bevelT * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevelT,
    bevelSize: outerR * 0.018,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geom.translate(0, 0, -coreDepth * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build a precision 5-spoke billet DOHC camshaft sprocket with radial lightening holes, extruded along X. */
function createSpokedCamGearGeometry(
  outerR: number,
  hubR: number,
  thickness: number,
  teeth: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const rootR = outerR * 0.915;
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const phase = i % 4;
    const r = phase === 1 || phase === 2 ? outerR : rootR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const safeHubR = Math.max(outerR * 0.24, Math.min(outerR * 0.34, hubR * 1.45));
  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, Math.max(0.004, hubR * 0.85), 0, Math.PI * 2, true);
  shape.holes.push(centerHole);

  // 5 radial circular lightening cutouts forming authentic 5-spoke billet cam gear webs
  const webInner = safeHubR + outerR * 0.07;
  const webOuter = rootR - outerR * 0.12;
  const rHoleCenter = (webInner + webOuter) * 0.5;
  const holeR = Math.min((webOuter - webInner) * 0.44, ((2 * Math.PI * rHoleCenter) / 5) * 0.28);
  if (holeR > 0.004 && webOuter > webInner + 0.008) {
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(
        Math.cos(ang) * rHoleCenter,
        Math.sin(ang) * rHoleCenter,
        holeR,
        0,
        Math.PI * 2,
        true
      );
      shape.holes.push(hole);
    }
  }

  const bevelT = thickness * 0.1;
  const coreDepth = Math.max(0.002, thickness - bevelT * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bevelT,
    bevelSize: outerR * 0.014,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geom.translate(0, 0, -coreDepth * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Build a turned multi-ribbed FEAD pulley with front & rear guide flanges and recessed belt channel.
 * Centered at origin with rotational axis along X.
 */
function createFlangedPulleyGeometry(
  rPitch: number,
  beltWidthX: number,
  totalWidthX: number,
  beltThickness: number
): THREE.LatheGeometry {
  const halfTot = totalWidthX * 0.5;
  const halfBelt = Math.min(halfTot * 0.82, beltWidthX * 0.54);
  const rFlange = rPitch + beltThickness * 0.72;
  const rGroove = rPitch * 0.985;
  const rRimInner = rPitch * 0.78;
  const rHub = Math.max(0.005, rPitch * 0.34);
  const webHalf = halfTot * 0.34;
  const ribPitch = (halfBelt * 2) / 5;

  // Clean closed non-self-intersecting outer/inner flange profile revolved around Y, rotated to X
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rHub, -halfTot),
    new THREE.Vector2(rFlange, -halfTot),
    new THREE.Vector2(rFlange, -halfBelt),
    new THREE.Vector2(rGroove, -halfBelt),
  ];
  for (let i = 1; i <= 4; i++) {
    const yPeak = -halfBelt + ribPitch * i;
    pts.push(new THREE.Vector2(rPitch + beltThickness * 0.12, yPeak - ribPitch * 0.15));
    pts.push(new THREE.Vector2(rGroove, yPeak + ribPitch * 0.15));
  }
  pts.push(
    new THREE.Vector2(rGroove, halfBelt),
    new THREE.Vector2(rFlange, halfBelt),
    new THREE.Vector2(rFlange, halfTot),
    new THREE.Vector2(rRimInner, halfTot),
    new THREE.Vector2(rRimInner, webHalf),
    new THREE.Vector2(rHub, webHalf),
    new THREE.Vector2(rHub, -halfTot)
  );

  const geom = new THREE.LatheGeometry(pts, 32);
  geom.rotateZ(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build a turned flat/crowned smooth backside guide pulley (Idler / Auto-Tensioner) with outer lip flanges. */
function createSmoothPulleyGeometry(
  rPitch: number,
  beltWidthX: number,
  totalWidthX: number,
  beltThickness: number
): THREE.LatheGeometry {
  const halfTot = totalWidthX * 0.5;
  const halfBelt = Math.min(halfTot * 0.84, beltWidthX * 0.54);
  const rFlange = rPitch + beltThickness * 0.78;
  const rRimInner = rPitch * 0.76;
  const rHub = Math.max(0.005, rPitch * 0.32);
  const webHalf = halfTot * 0.34;

  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rHub, -halfTot),
    new THREE.Vector2(rFlange, -halfTot),
    new THREE.Vector2(rFlange, -halfBelt),
    new THREE.Vector2(rPitch, -halfBelt),
    new THREE.Vector2(rPitch * 1.008, 0),
    new THREE.Vector2(rPitch, halfBelt),
    new THREE.Vector2(rFlange, halfBelt),
    new THREE.Vector2(rFlange, halfTot),
    new THREE.Vector2(rRimInner, halfTot),
    new THREE.Vector2(rRimInner, webHalf),
    new THREE.Vector2(rHub, webHalf),
    new THREE.Vector2(rHub, -halfTot),
  ];

  const geom = new THREE.LatheGeometry(pts, 28);
  geom.rotateZ(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build forged teardrop counterweight crank-cheek geometry (+Y toward pin, -Y counterweight fan), extruded along X. */
function createCounterweightGeometry(
  rCrank: number,
  rPin: number,
  thickness: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const fanR = rCrank * 1.18;
  const pinBossR = Math.max(rPin * 1.45, rCrank * 0.34);
  s.absarc(0, rCrank, pinBossR, 0.15, Math.PI - 0.15, false);
  s.lineTo(-fanR * 0.96, -rCrank * 0.18);
  s.absarc(0, -rCrank * 0.32, fanR * 0.98, Math.PI * 1.05, Math.PI * 1.95, false);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.16,
    bevelSize: thickness * 0.14,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geom.translate(0, 0, -thickness * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build tapered forged H-beam connecting rod shank from -lRod/2 to +lRod/2, extruded along X. */
function createHBeamRodGeometry(lRod: number, rBore: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const halfL = lRod * 0.48;
  const bigHalf = rBore * 0.19;
  const smallHalf = rBore * 0.115;
  s.moveTo(-bigHalf, -halfL);
  s.lineTo(bigHalf, -halfL);
  s.lineTo(smallHalf, halfL);
  s.lineTo(-smallHalf, halfL);
  s.closePath();

  const pocket = new THREE.Path();
  pocket.moveTo(-bigHalf * 0.45, -halfL * 0.62);
  pocket.lineTo(bigHalf * 0.45, -halfL * 0.62);
  pocket.lineTo(smallHalf * 0.45, halfL * 0.62);
  pocket.lineTo(-smallHalf * 0.45, halfL * 0.62);
  pocket.closePath();
  s.holes.push(pocket);

  const depth = rBore * 0.2;
  const geom = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.14,
    bevelSize: depth * 0.08,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -depth * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build teardrop camshaft lobe aligned along +Y apex, extruded along X. */
function createCamLobeGeometry(baseR: number, liftR: number, width: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, baseR, Math.PI * 0.9, Math.PI * 2.1, false);
  s.quadraticCurveTo(baseR * 0.55, baseR + liftR * 0.85, 0, baseR + liftR);
  s.quadraticCurveTo(-baseR * 0.55, baseR + liftR * 0.85, -baseR * 0.95, baseR * 0.31);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: width * 0.12,
    bevelSize: baseR * 0.05,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geom.translate(0, 0, -width * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Build a Class-3 forged Roller Finger Follower rocker arm centered at HLA pivot (0, 0, 0).
 * After rotateY(+PI/2), +x_shape maps to -Z_scene: extending through roller pin (z = -lCam)
 * to the valve contact shoe (z = -lValve, bottom face strictly at y = 0).
 */
function createRockerArmGeometry(
  lValve: number,
  lCam: number,
  rRoller: number,
  widthX: number
): THREE.ExtrudeGeometry {
  const pivotR = Math.max(rRoller * 0.65, widthX * 0.42);
  const padH = Math.max(rRoller * 0.42, 0.005);
  const padHalf = Math.max(rRoller * 0.42, (lValve - lCam) * 0.32);

  const s = new THREE.Shape();
  s.moveTo(-pivotR, 0);
  s.quadraticCurveTo(-pivotR, pivotR * 1.05, 0, pivotR * 0.92);
  s.lineTo(lCam - rRoller * 0.88, rRoller * 0.34);
  s.lineTo(lCam + rRoller * 0.88, rRoller * 0.34);
  s.lineTo(lValve - padHalf, padH);
  s.lineTo(lValve + padHalf * 0.65, padH * 0.85);
  s.quadraticCurveTo(lValve + padHalf * 0.85, 0, lValve, 0);
  s.quadraticCurveTo((lCam + lValve) * 0.5, -rRoller * 0.55, lCam, -rRoller * 0.88);
  s.quadraticCurveTo(lCam * 0.5, -rRoller * 0.86, -pivotR * 0.35, -pivotR * 0.72);
  s.quadraticCurveTo(-pivotR, -pivotR * 0.48, -pivotR, 0);
  s.closePath();

  const pinHole = new THREE.Path();
  pinHole.absarc(lCam, 0, rRoller * 0.32, 0, Math.PI * 2, true);
  s.holes.push(pinHole);

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: widthX,
    bevelEnabled: true,
    bevelThickness: widthX * 0.1,
    bevelSize: widthX * 0.06,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geom.translate(0, 0, -widthX * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build curved forged Y-fork / dogleg rocker prong from spine (0, archY, zStart) to valve tip (targetX, archY, zEnd). */
function createRockerForkProngGeometry(
  targetX: number,
  zStart: number,
  zEnd: number,
  archY: number,
  wireR: number
): THREE.TubeGeometry {
  const pts = [
    new THREE.Vector3(0, archY * 0.72, zStart),
    new THREE.Vector3(targetX * 0.55, archY, (zStart + zEnd) * 0.5),
    new THREE.Vector3(targetX, archY * 0.68, zEnd),
  ];
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, wireR, 8, false);
}

/**
 * Build a Class-1 see-saw rocker arm centered at central rocker-shaft pivot (0, 0, 0).
 * After rotateY(+PI/2), +x_shape maps to -Z_scene (valve tip shoe at y = 0) and
 * -x_shape maps to +Z_scene (inner cam roller or OHV pushrod cup at z = +lInner).
 * When shortenValveArm is true (Y-fork / dogleg), the ExtrudeGeometry spine terminates
 * cleanly at the fork root (lValve * 0.36) so only TubeGeometry prongs reach -lValve.
 */
function createClass1RockerGeometry(
  lInner: number,
  lValve: number,
  rRoller: number,
  widthX: number,
  shortenValveArm = false
): THREE.ExtrudeGeometry {
  const pivotR = Math.max(rRoller * 0.72, widthX * 0.45);
  const padH = Math.max(rRoller * 0.42, 0.005);
  const padHalf = Math.max(rRoller * 0.38, lValve * 0.22);
  const forkRootX = Math.max(pivotR * 0.68, lValve * 0.36);

  const s = new THREE.Shape();
  s.moveTo(-lInner - rRoller * 0.65, 0);
  s.quadraticCurveTo(-lInner * 0.65, pivotR * 0.9, 0, pivotR * 0.96);
  if (shortenValveArm) {
    s.quadraticCurveTo(forkRootX * 0.5, pivotR * 0.82, forkRootX, padH);
    s.quadraticCurveTo(forkRootX + rRoller * 0.24, padH * 0.52, forkRootX, 0);
    s.quadraticCurveTo(forkRootX * 0.45, -pivotR * 0.55, 0, -pivotR * 0.78);
  } else {
    s.quadraticCurveTo(lValve * 0.5, pivotR * 0.88, lValve - padHalf * 0.2, padH);
    s.lineTo(lValve + padHalf * 0.65, padH * 0.85);
    s.quadraticCurveTo(lValve + padHalf * 0.78, 0, lValve, 0);
    s.quadraticCurveTo(lValve * 0.45, -pivotR * 0.55, 0, -pivotR * 0.78);
  }
  s.quadraticCurveTo(-lInner * 0.5, -pivotR * 0.52, -lInner, -rRoller * 0.34);
  s.quadraticCurveTo(-lInner - rRoller * 0.65, -rRoller * 0.2, -lInner - rRoller * 0.65, 0);
  s.closePath();

  const shaftHole = new THREE.Path();
  shaftHole.absarc(0, 0, pivotR * 0.44, 0, Math.PI * 2, true);
  s.holes.push(shaftHole);

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: widthX,
    bevelEnabled: true,
    bevelThickness: widthX * 0.1,
    bevelSize: widthX * 0.06,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geom.translate(0, 0, -widthX * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build contoured twin-cam DOHC valve cover ExtrudeGeometry spanning one bank along X. */
function createDohcCoverGeometry(
  bankLenX: number,
  rBore: number,
  coverHeight: number,
  isRadial: boolean,
  headHalfW: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hw = isRadial ? rBore * 0.62 : Math.max(rBore * 1.12, headHalfW * 0.96);
  const hRidge = isRadial ? coverHeight * 0.75 : coverHeight;
  const hBase = hRidge * 0.58;
  const valleyHalf = isRadial ? hw * 0.18 : Math.max(rBore * 0.28, hw * 0.24);
  const innerShoulder = isRadial ? hw * 0.34 : Math.max(rBore * 0.46, hw * 0.36);
  s.moveTo(-hw, 0);
  s.lineTo(-hw * 0.94, hRidge);
  s.lineTo(-innerShoulder, hRidge);
  s.lineTo(-valleyHalf, hBase);
  s.lineTo(valleyHalf, hBase);
  s.lineTo(innerShoulder, hRidge);
  s.lineTo(hw * 0.94, hRidge);
  s.lineTo(hw, 0);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: bankLenX,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -bankLenX * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build sleek single-dome SOHC valve cover ExtrudeGeometry housing 1 central overhead cam. */
function createSohcCoverGeometry(
  bankLenX: number,
  rBore: number,
  coverHeight: number,
  headHalfW: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hw = Math.max(rBore * 0.9, headHalfW * 0.88);
  const hShoulder = coverHeight * 0.52;
  const domeHalf = hw * 0.32;
  s.moveTo(-hw, 0);
  s.lineTo(-hw * 0.94, hShoulder);
  s.quadraticCurveTo(-hw * 0.52, hShoulder * 1.08, -domeHalf, coverHeight);
  s.lineTo(domeHalf, coverHeight);
  s.quadraticCurveTo(hw * 0.52, hShoulder * 1.08, hw * 0.94, hShoulder);
  s.lineTo(hw, 0);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: bankLenX,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geom.translate(0, 0, -bankLenX * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build finned OHV pushrod rocker cover ExtrudeGeometry sized to clear springs, retainers, and rockers. */
function createOhvCoverGeometry(
  bankLenX: number,
  rBore: number,
  coverHeight: number,
  halfW: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hw = Math.max(rBore * 0.68, halfW);
  const hTop = Math.max(0.028, coverHeight * 0.92);
  const hFin = hTop + 0.005;
  s.moveTo(-hw, 0);
  s.lineTo(-hw * 0.94, hTop * 0.84);
  s.lineTo(-hw * 0.78, hTop);
  s.lineTo(-hw * 0.36, hTop);
  s.lineTo(-hw * 0.28, hFin);
  s.lineTo(-hw * 0.16, hTop);
  s.lineTo(-hw * 0.05, hFin);
  s.lineTo(hw * 0.05, hTop);
  s.lineTo(hw * 0.16, hFin);
  s.lineTo(hw * 0.28, hTop);
  s.lineTo(hw * 0.78, hTop);
  s.lineTo(hw * 0.94, hTop * 0.84);
  s.lineTo(hw, 0);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: bankLenX,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -bankLenX * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Sculpted arched aluminum/iron crankcase skirt with rounded sump flange, extruded along X. */
function createCrankcaseSaddleGeometry(
  blockLenX: number,
  rBore: number,
  skirtTopY: number,
  skirtBottomY: number,
  halfWidthZ: number
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const wTop = halfWidthZ * 0.88;
  const wRail = halfWidthZ * 1.06;
  const railH = Math.max(0.012, rBore * 0.16);
  s.moveTo(-wRail, skirtBottomY);
  s.lineTo(wRail, skirtBottomY);
  s.lineTo(wRail, skirtBottomY + railH);
  s.quadraticCurveTo(wTop * 1.04, (skirtBottomY + skirtTopY) * 0.5, wTop, skirtTopY);
  s.lineTo(rBore * 0.62, skirtTopY + rBore * 0.18);
  s.lineTo(-rBore * 0.62, skirtTopY + rBore * 0.18);
  s.lineTo(-wTop, skirtTopY);
  s.quadraticCurveTo(-wTop * 1.04, (skirtBottomY + skirtTopY) * 0.5, -wRail, skirtBottomY + railH);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: blockLenX,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -blockLenX * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Sculpted stepped oil sump pan (shallow front clearing frame + sloped deep rear sump), extruded along Z. */
function createSteppedOilPanGeometry(
  blockLenX: number,
  sumpTopY: number,
  sumpDepth: number,
  panWidthZ: number
): THREE.ExtrudeGeometry {
  const halfX = blockLenX * 0.48;
  const deepY = sumpTopY - sumpDepth;
  const shallowY = sumpTopY - sumpDepth * 0.44;
  const stepX = -blockLenX * 0.04;
  const chamfer = Math.min(0.025, sumpDepth * 0.25);

  const s = new THREE.Shape();
  s.moveTo(-halfX, sumpTopY);
  s.lineTo(halfX, sumpTopY);
  s.lineTo(halfX * 0.96, shallowY + chamfer);
  s.quadraticCurveTo(halfX * 0.94, shallowY, halfX * 0.85, shallowY);
  s.lineTo(stepX + chamfer * 1.4, shallowY);
  s.lineTo(stepX - chamfer, deepY + chamfer * 0.4);
  s.quadraticCurveTo(stepX - chamfer * 1.6, deepY, stepX - chamfer * 2.5, deepY);
  s.lineTo(-halfX * 0.86, deepY);
  s.quadraticCurveTo(-halfX * 0.96, deepY, -halfX * 0.97, deepY + chamfer);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: panWidthZ,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geom.translate(0, 0, -panWidthZ * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/** Continuous sculpted pent-roof cylinder head casting spanning a whole bank along X. */
function createCylinderHeadGeometry(
  bankLenX: number,
  rBore: number,
  headH: number,
  headHalfW: number
): THREE.ExtrudeGeometry {
  const hw = Math.max(rBore * 1.15, headHalfW);
  const hh = headH * 0.5;
  const bevel = Math.min(0.014, rBore * 0.14);

  const s = new THREE.Shape();
  s.moveTo(-hw + bevel, -hh);
  s.lineTo(hw - bevel, -hh);
  s.lineTo(hw, -hh + bevel);
  s.lineTo(hw * 0.97, hh * 0.45);
  s.lineTo(hw * 0.92, hh);
  s.lineTo(-hw * 0.92, hh);
  s.lineTo(-hw * 0.97, hh * 0.45);
  s.lineTo(-hw, -hh + bevel);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: bankLenX,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -bankLenX * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Back-swept curved airfoil turbocharger compressor blade extruded in Y-Z and radial X. */
function createTurboAirfoilBladeGeometry(rBore: number): THREE.ExtrudeGeometry {
  const rInner = rBore * 0.08;
  const rOuter = rBore * 0.42;
  const s = new THREE.Shape();
  s.moveTo(0, rInner);
  s.quadraticCurveTo(rBore * 0.09, (rInner + rOuter) * 0.52, rBore * 0.04, rOuter);
  s.quadraticCurveTo(rBore * 0.015, rOuter * 1.02, -rBore * 0.025, rOuter);
  s.quadraticCurveTo(rBore * 0.03, (rInner + rOuter) * 0.5, -rBore * 0.018, rInner);
  s.closePath();

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: rBore * 0.14,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.0015,
    bevelSegments: 1,
  });
  geom.translate(0, 0, -rBore * 0.07);
  geom.computeVertexNormals();
  return geom;
}

interface PulleyLoopCircle {
  y: number;
  z: number;
  r: number;
}

interface SerpentineBeltStop {
  y: number;
  z: number;
  r: number;
  /** +1 = CCW inner ribbed pulley wrap; -1 = CW backside smooth idler/tensioner wrap */
  dir: 1 | -1;
}

/** Shared 4-sided 3D ribbon extruder along a closed 2D (z, y) centerline spine with continuous UVs. */
function buildBeltRibbonFromSpine(
  pts2d: Array<[number, number]>,
  xPlane: number,
  beltWidthX: number,
  beltThickness: number
): THREE.BufferGeometry {
  const m = pts2d.length;
  if (m < 4) return new THREE.BufferGeometry();

  const arcU = new Float32Array(m + 1);
  const normYZ: Array<[number, number]> = [];
  for (let i = 0; i < m; i++) {
    const [zPrev, yPrev] = pts2d[(i - 1 + m) % m];
    const [zCurr, yCurr] = pts2d[i];
    const [zNext, yNext] = pts2d[(i + 1) % m];
    const tz = zNext - zPrev;
    const ty = yNext - yPrev;
    const tLen = Math.max(1e-6, Math.hypot(tz, ty));
    // Overall CCW closed loop -> (ty, -tz) / tLen always points strictly outward even across CW concave bends
    normYZ.push([ty / tLen, -tz / tLen]);
    arcU[i + 1] = arcU[i] + Math.hypot(zNext - zCurr, yNext - yCurr);
  }
  const totalLen = Math.max(1e-5, arcU[m]);

  const hx = beltWidthX * 0.5;
  const ht = beltThickness * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    p0: [number, number, number, number, number],
    p1: [number, number, number, number, number],
    p2: [number, number, number, number, number]
  ) => {
    positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    uvs.push(p0[3], p0[4], p1[3], p1[4], p2[3], p2[4]);
  };

  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const u0 = arcU[i] / totalLen;
    const u1 = i + 1 === m ? 1.0 : arcU[i + 1] / totalLen;

    const [z0, y0] = pts2d[i];
    const [z1, y1] = pts2d[j];
    const [nz0, ny0] = normYZ[i];
    const [nz1, ny1] = normYZ[j];

    const oR0: [number, number, number, number, number] = [xPlane + hx, y0 + ny0 * ht, z0 + nz0 * ht, u0, 1];
    const oL0: [number, number, number, number, number] = [xPlane - hx, y0 + ny0 * ht, z0 + nz0 * ht, u0, 0];
    const iR0: [number, number, number, number, number] = [xPlane + hx, y0 - ny0 * ht, z0 - nz0 * ht, u0, 1];
    const iL0: [number, number, number, number, number] = [xPlane - hx, y0 - ny0 * ht, z0 - nz0 * ht, u0, 0];

    const oR1: [number, number, number, number, number] = [xPlane + hx, y1 + ny1 * ht, z1 + nz1 * ht, u1, 1];
    const oL1: [number, number, number, number, number] = [xPlane - hx, y1 + ny1 * ht, z1 + nz1 * ht, u1, 0];
    const iR1: [number, number, number, number, number] = [xPlane + hx, y1 - ny1 * ht, z1 - nz1 * ht, u1, 1];
    const iL1: [number, number, number, number, number] = [xPlane - hx, y1 - ny1 * ht, z1 - nz1 * ht, u1, 0];

    pushTri(oR0, oR1, oL1);
    pushTri(oR0, oL1, oL0);
    pushTri(iL0, iL1, iR1);
    pushTri(iL0, iR1, iR0);
    pushTri(iR0, iR1, oR1);
    pushTri(iR0, oR1, oR0);
    pushTri(oL0, oL1, iL1);
    pushTri(oL0, iL1, iL0);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generate a closed timing chain ribbon mesh in the X-plane wrapping
 * strictly tangentially around a CCW loop of (y, z, r) sprockets.
 */
function createClosedBeltRibbonGeometry(
  xPlane: number,
  beltWidthX: number,
  beltThickness: number,
  circles: PulleyLoopCircle[]
): THREE.BufferGeometry {
  const n = circles.length;
  if (n < 2) return new THREE.BufferGeometry();

  let cy = 0;
  let cz = 0;
  for (const c of circles) {
    cy += c.y;
    cz += c.z;
  }
  cy /= n;
  cz /= n;
  const ordered = [...circles].sort(
    (a, b) => Math.atan2(a.y - cy, a.z - cz) - Math.atan2(b.y - cy, b.z - cz)
  );
  return createSerpentineBeltRibbonGeometry(
    xPlane,
    beltWidthX,
    beltThickness,
    ordered.map((c) => ({ ...c, dir: 1 as const }))
  );
}

/**
 * Multi-wrap serpentine belt solver supporting both CCW ribbed inner-wrap pulleys (dir: +1)
 * and CW smooth backside tensioner/idler pulleys (dir: -1) with continuous S-bend tangents.
 */
function createSerpentineBeltRibbonGeometry(
  xPlane: number,
  beltWidthX: number,
  beltThickness: number,
  stops: SerpentineBeltStop[]
): THREE.BufferGeometry {
  const n = stops.length;
  if (n < 2) return new THREE.BufferGeometry();

  const pts2d: Array<[number, number]> = [];
  const startAngles: number[] = new Array(n).fill(0);
  const endAngles: number[] = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    const c1 = stops[i];
    const c2 = stops[(i + 1) % n];
    const dz = c2.z - c1.z;
    const dy = c2.y - c1.y;
    const d = Math.max(1e-5, Math.hypot(dz, dy));
    const uz = dz / d;
    const uy = dy / d;
    const pz = -uy;
    const py = uz;

    const rEff1 = c1.r + beltThickness * 0.5;
    const rEff2 = c2.r + beltThickness * 0.5;
    const cosT = Math.max(-0.92, Math.min(0.92, (rEff1 - c1.dir * c2.dir * rEff2) / d));
    const sinT = Math.sqrt(Math.max(0.01, 1 - cosT * cosT));
    const nz = cosT * uz - c1.dir * sinT * pz;
    const ny = cosT * uy - c1.dir * sinT * py;

    endAngles[i] = Math.atan2(ny, nz);
    startAngles[(i + 1) % n] = c1.dir === c2.dir ? Math.atan2(ny, nz) : Math.atan2(-ny, -nz);
  }

  for (let i = 0; i < n; i++) {
    const c = stops[i];
    const a0 = startAngles[i];
    let a1 = endAngles[i];
    if (c.dir === 1) {
      while (a1 <= a0) a1 += Math.PI * 2;
    } else {
      while (a1 >= a0) a1 -= Math.PI * 2;
    }
    const span = Math.abs(a1 - a0);
    const arcSteps = Math.max(4, Math.ceil((span / (Math.PI * 2)) * 28));
    const rMid = c.r + beltThickness * 0.5;
    for (let s = 0; s <= arcSteps; s++) {
      const a = a0 + ((a1 - a0) * s) / arcSteps;
      pts2d.push([c.z + Math.cos(a) * rMid, c.y + Math.sin(a) * rMid]);
    }
  }

  return buildBeltRibbonFromSpine(pts2d, xPlane, beltWidthX, beltThickness);
}

/** Build helical valve coil spring centered at y = [0..springH] for live compression. */
function createHelicalSpringGeometry(
  radius: number,
  springH: number,
  wireR: number
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const turns = 5.5;
  const segments = 52;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const ang = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(ang) * radius, t * springH, Math.sin(ang) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 52, wireR, 7, false);
}

export function PistonEngineModel({
  pistonParams,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  showLabels,
  engineRunning,
  engineThrottlePct,
  engineCoverMode,
  showCombustionFx = true,
  ignitionAdvanceDeg = 22,
  exhaustGasTempC = 650,
}: PistonEngineModelProps) {
  const partRefs = useRef<Record<string, THREE.Group | null>>({});
  const crankGroupRef = useRef<THREE.Group>(null);
  const pistonRefs = useRef<Array<THREE.Group | null>>([]);
  const rodRefs = useRef<Array<THREE.Group | null>>([]);
  const intakeValveRefs = useRef<Array<THREE.Group | null>>([]);
  const exhaustValveRefs = useRef<Array<THREE.Group | null>>([]);
  const intakeSpringRefs = useRef<Array<THREE.Group | null>>([]);
  const exhaustSpringRefs = useRef<Array<THREE.Group | null>>([]);
  const intakeRockerRefs = useRef<Array<THREE.Group | null>>([]);
  const exhaustRockerRefs = useRef<Array<THREE.Group | null>>([]);
  const intakePushrodRefs = useRef<Array<THREE.Group | null>>([]);
  const exhaustPushrodRefs = useRef<Array<THREE.Group | null>>([]);
  const bankCamInRefs = useRef<Array<THREE.Group | null>>([]);
  const bankCamExRefs = useRef<Array<THREE.Group | null>>([]);
  const ohvValleyCamRef = useRef<THREE.Group>(null);
  const timingRollerRefs = useRef<Array<THREE.Group | null>>([]);
  const imsShaftRef = useRef<THREE.Group>(null);
  const feadPulleyRefs = useRef<Array<THREE.Group | null>>([]);
  const throttleButterflyRef = useRef<THREE.Group>(null);
  const turboWheelRef = useRef<THREE.Group>(null);
  const headerMatsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const crankAngleRef = useRef(0);
  const crankDegRef = useRef(0);

  const camshaftParams = useAppStore((s) => s.camshaftParams);
  const linkedCamToPiston = useAppStore((s) => s.linkedCamToPiston);
  const camAnalysis = useMemo(
    () => (linkedCamToPiston ? computeCamshaftAnalysis(camshaftParams) : null),
    [linkedCamToPiston, camshaftParams]
  );

  const kin = useMemo(() => computePistonKinematics(pistonParams), [pistonParams]);
  const dims = useMemo(() => computePistonPartDimensions(pistonParams), [pistonParams]);
  const headGeo = useMemo(() => verifyPiston3DHeadGeometry(pistonParams), [pistonParams]);
  const ax = dims.layout;

  const rBore = headGeo.rBoreScene;
  const rCrank = kin.crankRadiusMm * MM_TO_SCENE;
  const lRod = pistonParams.conRodLengthMm * MM_TO_SCENE;
  const xBlockRear = ax.xBlockRearMm * MM_TO_SCENE;
  const xBlockFront = ax.xBlockFrontMm * MM_TO_SCENE;
  const blockLen = xBlockFront - xBlockRear;
  const blockMidX = (xBlockRear + xBlockFront) * 0.5;
  const xFlywheel = ax.xFlywheelMm * MM_TO_SCENE;
  const timingArch = ax.timingArchitecture;
  const isTimingBelt = ax.timingMedium === 'belt';
  const xTimingPri = ax.xTimingPrimaryPlaneMm * MM_TO_SCENE;
  const xTimingRear = ax.xTimingRearPlaneMm * MM_TO_SCENE;
  const xTimingFront = ax.xTimingFrontPlaneMm * MM_TO_SCENE;
  const isRearTiming = ax.timingLocation === 'rear';
  const vtArch = ax.valvetrainArchitecture;
  const xTiming = xTimingRear;
  const xBelt = ax.xAccessoryBeltPlaneMm * MM_TO_SCENE;
  const xAcBelt = ax.xAcBeltPlaneMm * MM_TO_SCENE;
  const feadArch = ax.feadArchitecture;

  const rMainJournal = Math.min(rCrank * 0.65, dims.crankMainJournalDiaMm * 0.5 * MM_TO_SCENE);
  const rCrankPin = Math.min(rCrank * 0.55, dims.crankPinDiaMm * 0.5 * MM_TO_SCENE);
  const rWristPin = Math.max(0.012, dims.wristPinDiaMm * 0.5 * MM_TO_SCENE);
  const rFlywheel = dims.flywheelDiaMm * 0.5 * MM_TO_SCENE;
  const rCrankPulley = ax.crankPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rAcCrankPulley = ax.acCrankPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const crankPulleyW = ax.crankPulleyWidthMm * MM_TO_SCENE;
  const accPulleyW = ax.accessoryPulleyWidthMm * MM_TO_SCENE;
  const rCrankSpr = ax.crankSprocketDiaMm * 0.5 * MM_TO_SCENE;
  const crankSprW = ax.crankSprocketWidthMm * MM_TO_SCENE;
  const rCamSpr = ax.camSprocketDiaMm * 0.5 * MM_TO_SCENE;
  const camSprW = ax.camSprocketWidthMm * MM_TO_SCENE;
  const camZAbs = (ax.camCenterSpacingMm > 0 ? ax.camCenterSpacingMm : pistonParams.boreMm * 1.46) * 0.5 * MM_TO_SCENE;
  const timingBeltW = ax.timingBeltWidthMm * MM_TO_SCENE;
  const timingBeltT = ax.timingBeltThicknessMm * MM_TO_SCENE;
  const serpBeltW = ax.serpentineBeltWidthMm * MM_TO_SCENE;
  const serpBeltT = ax.serpentineBeltThicknessMm * MM_TO_SCENE;
  const rAltPulley = ax.alternatorPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rWpPulley = ax.waterPumpPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rAcPulley = ax.acCompressorPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rPsPulley = ax.powerSteeringPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rIdlerPulley = ax.idlerPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rTensPulley = ax.tensionerPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rOilFilter = ax.oilFilterDiaMm * 0.5 * MM_TO_SCENE;
  const oilFilterBossZ = ax.oilFilterBossZMm * MM_TO_SCENE;
  const rStarter = ax.starterMotorDiaMm * 0.5 * MM_TO_SCENE;
  const rThrottle = ax.throttleBoreDiaMm * 0.5 * MM_TO_SCENE;

  const pistonCompH = dims.pistonCompressionHeightMm * MM_TO_SCENE;
  const pistonSkirtH = dims.pistonSkirtHeightMm * MM_TO_SCENE;
  const deckDist = dims.deckHeightMm * MM_TO_SCENE;
  const cylOuterR = headGeo.cylOuterRScene;
  const borePitchScene = headGeo.borePitchMm * MM_TO_SCENE;
  const rOhvPedestal = headGeo.ohvPedestalRScene;
  const cylLen = (pistonParams.strokeMm + dims.pistonSkirtHeightMm) * MM_TO_SCENE;
  const cylTop = deckDist;
  const cylBottom = Math.max(rCrank * 1.15, cylTop - cylLen);
  const cylActualLen = Math.max(0.03, cylTop - cylBottom);
  const cylMidR = (cylTop + cylBottom) * 0.5;
  const cylBaseR = cylBottom;
  const headCastingH = Math.max(0.05, dims.headHeightMm * MM_TO_SCENE * 0.44);
  const headDist = deckDist + headCastingH * 0.5 + 0.002;
  const isRadial = pistonParams.layout === 'radial';
  const isVOrBoxer = pistonParams.layout === 'v_angle' || pistonParams.layout === 'boxer';
  const isBoxer = pistonParams.layout === 'boxer';
  const isOhvValley = !isRadial && vtArch === 'ohv_pushrod';
  const isSohc = !isRadial && vtArch === 'sohc';
  const isDohc = !isRadial && vtArch === 'dohc';
  const isDohcDirectBucket = isDohc && dims.followerStyle === 'direct_bucket';
  const isDiesel = headGeo.isDiesel;
  const isAirFinned = headGeo.coolingStyle === 'air_finned';
  const isHorizontalSingle = headGeo.cylinderOrientation === 'horizontal';
  const horizontalTiltRad = headGeo.horizontalTiltRad;
  const inCount = headGeo.inCount;
  const exCount = headGeo.exCount;
  const inGroupX = headGeo.inGroupXScene;
  const exGroupX = headGeo.exGroupXScene;
  const inXOffsets = headGeo.inXOffsetsScene;
  const exXOffsets = headGeo.exXOffsetsScene;
  const sohcLobeOffsetX = headGeo.sohcLobeOffsetXScene;
  const ohvInLobeX = inGroupX;
  const ohvExLobeX = exGroupX;
  const finOuterR = headGeo.finOuterRScene;
  const finOffsets = headGeo.finRelOffsets;
  const rInjector = headGeo.injectorBodyRScene;
  const dieselInjBaseY = isDohc
    ? headCastingH * 0.22
    : isOhvValley
      ? headCastingH * 0.26
      : headCastingH * 0.14;
  const dieselInjBarrelY = isSohc ? -headCastingH * 0.02 : 0;
  const dieselInjBarrelH = isSohc ? headCastingH * 0.48 : headCastingH * 0.52;
  const dieselInjCapY = isSohc ? headCastingH * 0.26 : headCastingH * 0.34;
  const dieselInjNippleY = isSohc ? headCastingH * 0.3 : headCastingH * 0.38;
  const dieselInjZFactor = isDohc ? 0 : isOhvValley ? 0.28 : 0.14;
  const dieselInjTiltFactor = isDohc ? 0 : isOhvValley ? 0.16 : 0.44;
  const vtSnap = camAnalysis?.valveTiming.snapshot;
  const inPeakOffsetDeg = camAnalysis
    ? 360 +
      (vtSnap?.intakePeakCrankAngleDeg ??
        camshaftParams.intakeCenterlineDegCA + (camshaftParams.lobeAngularTrimDegCam ?? 0) * 2)
    : 465;
  const exPeakOffsetDeg = camAnalysis
    ? 360 +
      (vtSnap?.exhaustPeakCrankAngleDeg ??
        720 -
          (2 * camshaftParams.lobeSeparationAngleDegCam - camshaftParams.intakeCenterlineDegCA) +
          (camshaftParams.lobeAngularTrimDegCam ?? 0) * 2)
    : 255;

  // Exact zero-gap valvetrain kinematic chain per architecture (DOHC Direct Bucket/Finger, SOHC 2V-4V, OHV Pushrod)
  const valveHalfRad =
    isDiesel || dims.valveIncludedAngleDeg <= 0.5
      ? 0
      : isOhvValley
        ? (Math.min(25, dims.valveIncludedAngleDeg) * Math.PI) / 180
        : ((dims.valveIncludedAngleDeg * 0.5) * Math.PI) / 180;
  const valveLen = dims.valveLengthMm * MM_TO_SCENE;
  const springH = valveLen * 0.56;
  const springSeatOffsetY = valveLen - 0.005 - springH;
  const ySeatLocal = -headCastingH * 0.42;
  const zSeatInAbs = headGeo.zSeatInScene;
  const zSeatExAbs = headGeo.zSeatExScene;
  const yTipLocal = ySeatLocal + valveLen * Math.cos(valveHalfRad);
  const zTipInAbs = zSeatInAbs + valveLen * Math.sin(valveHalfRad);
  const zTipExAbs = zSeatExAbs + valveLen * Math.sin(valveHalfRad);
  const zTipAbs = Math.max(zTipInAbs, zTipExAbs);

  const rCamBase = dims.camBaseCircleDiaMm * 0.5 * MM_TO_SCENE;
  const camLobeLift = dims.camLobeLiftMm * MM_TO_SCENE;
  const rRoller = dims.rollerFollowerDiaMm * 0.5 * MM_TO_SCENE;
  const rCamJournal = Math.min(rCamBase * 0.84, dims.camshaftJournalDiaMm * 0.5 * MM_TO_SCENE * 0.82);

  const maxLift = dims.maxValveLiftMm * MM_TO_SCENE;
  const rValveIn = headGeo.visualInValveRScene;
  const rValveEx = headGeo.visualExValveRScene;
  const minPairHalfScene = Math.min(
    inCount === 2 ? Math.abs(inXOffsets[1] ?? rBore * 0.34) : Infinity,
    exCount === 2 ? Math.abs(exXOffsets[1] ?? rBore * 0.34) : Infinity
  );
  const springCoilR = Math.min(rBore * 0.125, minPairHalfScene * 0.72, Math.min(rValveIn, rValveEx) * 0.56);
  const springWireR = springCoilR * 0.19;
  const retainerR = springCoilR * 1.02;

  const bucketH = Math.max(0.012, rCamBase * 0.56);
  const bucketR = Math.min(
    Math.max(retainerR * 1.04, rValveIn * 0.76),
    minPairHalfScene * 0.86,
    rBore * 0.25
  );

  // DOHC Direct Bucket (coaxial shim-under bucket on tilted stem) vs Finger Follower (pivoted lever)
  const fingerRatio = Math.max(1.15, Math.min(1.65, dims.rockerArmRatio));
  const zGapFingerMin = Math.max(rRoller * 0.72, rBore * 0.14);
  const bucketCamAxisDist = valveLen + bucketH * 0.45 + rCamBase;
  const zCamInAbs = isDohcDirectBucket
    ? Math.max(rCamBase + 0.004, zSeatInAbs + bucketCamAxisDist * Math.sin(valveHalfRad))
    : Math.max(zTipInAbs + zGapFingerMin, camZAbs);
  const zCamExAbs = isDohcDirectBucket
    ? Math.max(rCamBase + 0.004, zSeatExAbs + bucketCamAxisDist * Math.sin(valveHalfRad))
    : Math.max(zTipExAbs + zGapFingerMin, camZAbs);
  const rockerLCamIn = Math.min(
    rBore * 0.55,
    Math.max(rRoller * 0.9, (zCamInAbs - zTipInAbs) / Math.max(0.25, fingerRatio - 1))
  );
  const rockerLCamEx = Math.min(
    rBore * 0.55,
    Math.max(rRoller * 0.9, (zCamExAbs - zTipExAbs) / Math.max(0.25, fingerRatio - 1))
  );
  const zPivotInAbs = zCamInAbs + rockerLCamIn;
  const zPivotExAbs = zCamExAbs + rockerLCamEx;
  const zPivotAbs = Math.max(zPivotInAbs, zPivotExAbs);
  const rockerLValveIn = Math.max(rRoller * 0.8, zPivotInAbs - zTipInAbs);
  const rockerLValveEx = Math.max(rRoller * 0.8, zPivotExAbs - zTipExAbs);
  const yPivotLocal = yTipLocal;
  const yCamLocal = isDohcDirectBucket
    ? ySeatLocal + bucketCamAxisDist * Math.cos(valveHalfRad)
    : yPivotLocal + rRoller + rCamBase;
  const camDeckDist = headDist + yCamLocal;

  // SOHC central overhead cam + Class-1 see-saw / Y-fork rocker geometry (0.000mm contact at z = 0)
  const zSohcPivotIn = zTipInAbs / (1 + dims.rockerArmRatio);
  const sohcLCamIn = zSohcPivotIn;
  const sohcLValveIn = zTipInAbs - zSohcPivotIn;
  const zSohcPivotEx = zTipExAbs / (1 + dims.rockerArmRatio);
  const sohcLCamEx = zSohcPivotEx;
  const sohcLValveEx = zTipExAbs - zSohcPivotEx;
  const yCamSohc = yTipLocal - (rRoller + rCamBase);
  const sohcCamDeckDist = headDist + yCamSohc;

  // OHV Cam-in-Block + V-valley pushrod geometry
  const ohvLValveIn = zTipInAbs;
  const ohvLInnerIn = zTipInAbs / Math.max(1.2, dims.rockerArmRatio);
  const ohvLValveEx = zTipExAbs;
  const ohvLInnerEx = zTipExAbs / Math.max(1.2, dims.rockerArmRatio);
  const yOhvCam = Math.max(rCrank * 1.62, (rCrankSpr + rCamSpr) * 1.18);

  const activeCamDeckDist = isOhvValley
    ? headDist + yTipLocal
    : isSohc
      ? sohcCamDeckDist
      : camDeckDist;

  const zHeadDohcEdge = isDohcDirectBucket
    ? Math.max(zCamInAbs, zCamExAbs) + bucketR + rBore * 0.14
    : zPivotAbs + rBore * 0.18;
  const headHalfW = isRadial
    ? rBore * 1.18
    : isOhvValley
      ? Math.max(rBore * 0.94, zTipAbs + rBore * 0.28)
      : isSohc
        ? Math.max(rBore * 1.04, zTipAbs + rBore * 0.24)
        : Math.max(rBore * 1.08, zHeadDohcEdge);
  const ohvCoverHalfW = Math.max(rBore * 0.68, zTipAbs + rBore * 0.26);

  const coverBaseHeadY = headCastingH * 0.46;
  const coverHeight = isRadial
    ? Math.max(0.032, dims.valveCoverHeightMm * MM_TO_SCENE * 0.45)
    : isOhvValley
      ? Math.max(0.03, yTipLocal - coverBaseHeadY + rRoller * 1.1 + 0.018)
      : isSohc
        ? Math.max(0.036, Math.max(yCamSohc + rCamBase + camLobeLift, yTipLocal + rRoller) - coverBaseHeadY + 0.014)
        : Math.max(0.044, yCamLocal - coverBaseHeadY + rCamBase + camLobeLift + 0.018);
  const rInRunner = Math.max(0.018, dims.intakeRunnerDiaMm * 0.5 * MM_TO_SCENE * 0.55);
  const rExRunner = Math.max(0.016, dims.exhaustRunnerDiaMm * 0.5 * MM_TO_SCENE * 0.55);
  const sumpDepth = dims.oilSumpDepthMm * MM_TO_SCENE * 0.7;

  const halfCutPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const tmpPin = useMemo(() => new THREE.Vector3(), []);
  const tmpWrist = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);

  // Group cylinders into banks; each bank cam & head extends forward cleanly to xBlockFront / xTiming
  const banks = useMemo(() => {
    const map = new Map<
      number,
      {
        bankIndex: number;
        bankAngleRad: number;
        cylinders: typeof kin.cylinders;
        minX: number;
        maxX: number;
        midX: number;
      }
    >();
    for (const c of kin.cylinders) {
      const cx = c.axialXMm * MM_TO_SCENE;
      const existing = map.get(c.bankIndex);
      if (existing) {
        existing.cylinders.push(c);
        existing.minX = Math.min(existing.minX, cx);
        existing.maxX = Math.max(existing.maxX, cx);
        existing.midX = (existing.minX + existing.maxX) * 0.5;
      } else {
        map.set(c.bankIndex, {
          bankIndex: c.bankIndex,
          bankAngleRad: c.bankAngleRad,
          cylinders: [c],
          minX: cx,
          maxX: cx,
          midX: cx,
        });
      }
    }
    return Array.from(map.values());
  }, [kin.cylinders]);

  // Architecture-specific OEM Front End Accessory Drive (FEAD) node layout & serpentine belt loops
  const feadSpec = useMemo(() => {
    type AccKind =
      | 'alternator'
      | 'water_pump'
      | 'ac_compressor'
      | 'power_steering'
      | 'dry_sump_pump'
      | 'tensioner'
      | 'idler';
    interface FeadAccessoryNode {
      id: string;
      kind: AccKind;
      y: number;
      z: number;
      r: number;
      dir: 1 | -1;
      beltIndex: 0 | 1;
      planeX: number;
      smooth: boolean;
    }

    const nodes: FeadAccessoryNode[] = [];
    const mainStops: SerpentineBeltStop[] = [];
    const acStops: SerpentineBeltStop[] = [];
    const B = rBore;

    if (feadArch === 'i4_transverse') {
      // Honda K20A Transverse 7PK: Asymmetric +Z side tower (A/C low, Alt mid-out, Tens CW indent, PS high +Z, Idler CW)
      const acY = -B * 0.12;
      const acZ = rCrankPulley + rAcPulley + B * 0.65;
      const altY = acY + rAcPulley + rAltPulley + B * 0.72;
      const altZ = acZ + B * 0.65;
      const psY = Math.max(deckDist * 0.96, altY + rAltPulley + rTensPulley * 2 + rPsPulley + B * 0.95);
      const psZ = rCrankPulley * 0.92 + B * 0.35;
      const tensY = altY + (psY - altY) * 0.45;
      const tensZ = (altZ + psZ) * 0.5 + rTensPulley * 0.55;
      const idlY = psY * 0.52;
      const idlZ = -(rCrankPulley * 0.16 + rIdlerPulley * 0.45);

      nodes.push(
        { id: 'ac', kind: 'ac_compressor', y: acY, z: acZ, r: rAcPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'alt', kind: 'alternator', y: altY, z: altZ, r: rAltPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'tens', kind: 'tensioner', y: tensY, z: tensZ, r: rTensPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true },
        { id: 'ps', kind: 'power_steering', y: psY, z: psZ, r: rPsPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'idl', kind: 'idler', y: idlY, z: idlZ, r: rIdlerPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true }
      );
      mainStops.push(
        { y: 0, z: 0, r: rCrankPulley, dir: 1 },
        { y: acY, z: acZ, r: rAcPulley, dir: 1 },
        { y: altY, z: altZ, r: rAltPulley, dir: 1 },
        { y: tensY, z: tensZ, r: rTensPulley, dir: -1 },
        { y: psY, z: psZ, r: rPsPulley, dir: 1 },
        { y: idlY, z: idlZ, r: rIdlerPulley, dir: -1 }
      );
    } else if (feadArch === 'i6_longitudinal') {
      // Toyota 2JZ-GTE Longitudinal RWD 6PK: Wide symmetric double-wing + high center Fan/WP + CW lower tensioner
      const wpY = Math.max(rCrankPulley + rWpPulley + rTensPulley * 2 + B * 0.82, deckDist * 0.98);
      const acY = -B * 0.08;
      const acZ = rCrankPulley + rAcPulley + B * 0.78;
      const altY = wpY * 0.58;
      const altZ = rCrankPulley + rAcPulley + rAltPulley * 0.6 + B * 0.78;
      const psY = wpY * 0.78;
      const psZ = -(rCrankPulley + rPsPulley + B * 0.98);
      const tensY = psY * 0.42;
      const tensZ = -(rCrankPulley * 0.95 + rTensPulley * 0.85 + B * 0.25);

      nodes.push(
        { id: 'ac', kind: 'ac_compressor', y: acY, z: acZ, r: rAcPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'alt', kind: 'alternator', y: altY, z: altZ, r: rAltPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'wp', kind: 'water_pump', y: wpY, z: 0, r: rWpPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'ps', kind: 'power_steering', y: psY, z: psZ, r: rPsPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'tens', kind: 'tensioner', y: tensY, z: tensZ, r: rTensPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true }
      );
      mainStops.push(
        { y: 0, z: 0, r: rCrankPulley, dir: 1 },
        { y: acY, z: acZ, r: rAcPulley, dir: 1 },
        { y: altY, z: altZ, r: rAltPulley, dir: 1 },
        { y: wpY, z: 0, r: rWpPulley, dir: 1 },
        { y: psY, z: psZ, r: rPsPulley, dir: 1 },
        { y: tensY, z: tensZ, r: rTensPulley, dir: -1 }
      );
    } else if (feadArch === 'v8_dual_belt') {
      // Ford Coyote 5.0L V8 Dual-Belt: Main 6PK M-loop (Crk/Alt/Tens/WP/Idl) + Front 4PK Stretch A/C Belt (Crk/AC)
      const wpY = Math.max(rCrankPulley + rWpPulley + rIdlerPulley * 2.5 + B * 0.65, deckDist * 0.82);
      const altY = wpY * 0.36;
      const altZ = rCrankPulley + rAltPulley + B * 1.48;
      const tensY = wpY * 0.78;
      const tensZ = (altZ + rWpPulley * 0.6) * 0.54;
      const idlY = wpY * 0.52;
      const idlZ = -(rWpPulley * 0.55 + rIdlerPulley * 0.85);

      const acY = -B * 0.14;
      const acZ = -(rCrankPulley + rAcPulley + B * 0.52);

      nodes.push(
        { id: 'alt', kind: 'alternator', y: altY, z: altZ, r: rAltPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'tens', kind: 'tensioner', y: tensY, z: tensZ, r: rTensPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true },
        { id: 'wp', kind: 'water_pump', y: wpY, z: 0, r: rWpPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'idl', kind: 'idler', y: idlY, z: idlZ, r: rIdlerPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true },
        { id: 'ac', kind: 'ac_compressor', y: acY, z: acZ, r: rAcPulley, dir: 1, beltIndex: 1, planeX: xAcBelt, smooth: false }
      );
      mainStops.push(
        { y: 0, z: 0, r: rCrankPulley, dir: 1 },
        { y: altY, z: altZ, r: rAltPulley, dir: 1 },
        { y: tensY, z: tensZ, r: rTensPulley, dir: -1 },
        { y: wpY, z: 0, r: rWpPulley, dir: 1 },
        { y: idlY, z: idlZ, r: rIdlerPulley, dir: -1 }
      );
      acStops.push(
        { y: 0, z: 0, r: rAcCrankPulley, dir: 1 },
        { y: acY, z: acZ, r: rAcPulley, dir: 1 }
      );
    } else if (feadArch === 'supercar_dry_sump') {
      // Supercar V10 / V12 Dry-Sump 6PK: Low Alt + Compact A/C + CW Idler + Center WP + 3-Stage Billet Dry-Sump Pump
      const wpY = Math.max(rCrankPulley + rWpPulley + rIdlerPulley * 2.1 + B * 0.68, deckDist * 0.80);
      const altY = B * 0.28;
      const altZ = rCrankPulley + rAltPulley + B * 1.02;
      const acY = altY + rAltPulley + rAcPulley + B * 0.58;
      const acZ = rCrankPulley + rAcPulley + B * 1.52;
      const idlY = wpY * 0.84;
      const idlZ = (acZ + rWpPulley * 0.55) * 0.45;
      const scavY = B * 0.44;
      const scavZ = -(rCrankPulley + rPsPulley + B * 0.96);

      nodes.push(
        { id: 'alt', kind: 'alternator', y: altY, z: altZ, r: rAltPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'ac', kind: 'ac_compressor', y: acY, z: acZ, r: rAcPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'idl', kind: 'idler', y: idlY, z: idlZ, r: rIdlerPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true },
        { id: 'wp', kind: 'water_pump', y: wpY, z: 0, r: rWpPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'scav', kind: 'dry_sump_pump', y: scavY, z: scavZ, r: rPsPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false }
      );
      mainStops.push(
        { y: 0, z: 0, r: rCrankPulley, dir: 1 },
        { y: altY, z: altZ, r: rAltPulley, dir: 1 },
        { y: acY, z: acZ, r: rAcPulley, dir: 1 },
        { y: idlY, z: idlZ, r: rIdlerPulley, dir: -1 },
        { y: wpY, z: 0, r: rWpPulley, dir: 1 },
        { y: scavY, z: scavZ, r: rPsPulley, dir: 1 }
      );
    } else if (feadArch === 'boxer_high_deck') {
      // Porsche 911 GT3 Boxer High-Deck 6PK: Non-overlapping above horizontal flat-6 cylinders with clean V-dip CW idler & tensioner
      const wpY = rCrankPulley + rWpPulley * 0.78 + B * 0.36;
      const wpZ = rCrankPulley * 0.88 + rWpPulley * 0.96 + B * 0.16;
      const acY = wpY + rWpPulley + rAcPulley + B * 0.46;
      const acZ = rIdlerPulley + rAcPulley + B * 0.68;
      const altY = acY - B * 0.06;
      const altZ = -(rIdlerPulley + rAltPulley + B * 0.78);
      const idlY = Math.max(acY, altY) + B * 0.02;
      const idlZ = 0;
      const tensY = wpY * 0.98;
      const tensZ = -(rCrankPulley * 0.62 + rTensPulley * 0.78 + B * 0.14);

      nodes.push(
        { id: 'wp', kind: 'water_pump', y: wpY, z: wpZ, r: rWpPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'ac', kind: 'ac_compressor', y: acY, z: acZ, r: rAcPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'idl', kind: 'idler', y: idlY, z: idlZ, r: rIdlerPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true },
        { id: 'alt', kind: 'alternator', y: altY, z: altZ, r: rAltPulley, dir: 1, beltIndex: 0, planeX: xBelt, smooth: false },
        { id: 'tens', kind: 'tensioner', y: tensY, z: tensZ, r: rTensPulley, dir: -1, beltIndex: 0, planeX: xBelt, smooth: true }
      );
      mainStops.push(
        { y: 0, z: 0, r: rCrankPulley, dir: 1 },
        { y: wpY, z: wpZ, r: rWpPulley, dir: 1 },
        { y: acY, z: acZ, r: rAcPulley, dir: 1 },
        { y: idlY, z: idlZ, r: rIdlerPulley, dir: -1 },
        { y: altY, z: altZ, r: rAltPulley, dir: 1 },
        { y: tensY, z: tensZ, r: rTensPulley, dir: -1 }
      );
    }

    const maxNodeY = nodes.reduce((acc, nd) => Math.max(acc, nd.y + nd.r), rCrankPulley);
    return { nodes, mainStops, acStops, maxNodeY };
  }, [
    feadArch,
    rBore,
    deckDist,
    xBelt,
    xAcBelt,
    rCrankPulley,
    rAcCrankPulley,
    rWpPulley,
    rAltPulley,
    rAcPulley,
    rPsPulley,
    rIdlerPulley,
    rTensPulley,
  ]);

  // Compact normalized fit scale & vertical centering so every engine frames completely uncropped
  const { modelFitScale, centerYOffset } = useMemo(() => {
    const minBankCos = banks.reduce(
      (acc, b) => Math.min(acc, Math.abs(Math.cos(b.bankAngleRad))),
      1
    );
    const maxBankCos = banks.reduce(
      (acc, b) => Math.max(acc, Math.abs(Math.cos(b.bankAngleRad))),
      0
    );
    const radialSpan = (cylTop + headCastingH + rBore * 0.8) * 2.15;
    const yTop = isRadial
      ? radialSpan * 0.5
      : Math.max(
          feadSpec.maxNodeY + rBore * 0.25,
          isBoxer
            ? camZAbs + rCamSpr + rBore * 0.7
            : Math.max(
                activeCamDeckDist * maxBankCos + camZAbs * (1 - minBankCos) + rCamSpr + rBore * 0.75,
                activeCamDeckDist * maxBankCos + rBore * 1.15
              )
        );
    const yBottom = isRadial ? -radialSpan * 0.5 : -(cylBaseR * 0.55 + sumpDepth + rBore * 0.18);
    const spanX = Math.max(
      0.45,
      Math.max(xBelt, xAcBelt) - Math.min(xFlywheel, xTimingRear - camSprW * 0.5) + rBore * 1.1
    );

    if (isHorizontalSingle && !isRadial) {
      const cosT = Math.cos(horizontalTiltRad);
      const sinT = Math.sin(horizontalTiltRad);
      const zBoundIn = Math.max(headHalfW + rBore * 0.6, oilFilterBossZ + rOilFilter * 1.9, rFlywheel);
      const zBoundEx = Math.max(headHalfW + rBore * 1.35, rFlywheel);
      const samplePts: Array<[number, number]> = [
        [yBottom, -rBore * 1.1],
        [yBottom, rBore * 1.1],
        [yTop, -headHalfW],
        [yTop, headHalfW],
        [activeCamDeckDist + rBore * 0.64 + rBore * 0.44, zBoundIn],
        [headDist - rBore * 0.74 - rExRunner * 1.45, -zBoundEx],
        [-rFlywheel, -rFlywheel],
        [-rFlywheel, rFlywheel],
        [rFlywheel, -rFlywheel],
        [rFlywheel, rFlywheel],
        [-cylBaseR * 0.26 - rOilFilter, zBoundIn],
      ];
      let yRotMax = -Infinity;
      let yRotMin = Infinity;
      let zRotMax = -Infinity;
      let zRotMin = Infinity;
      for (const [py, pz] of samplePts) {
        const ry = py * cosT - pz * sinT;
        const rz = py * sinT + pz * cosT;
        yRotMax = Math.max(yRotMax, ry);
        yRotMin = Math.min(yRotMin, ry);
        zRotMax = Math.max(zRotMax, rz);
        zRotMin = Math.min(zRotMin, rz);
      }
      const spanY = Math.max(0.35, yRotMax - yRotMin);
      const spanZ = Math.max(0.45, zRotMax - zRotMin);
      const midY = (yRotMax + yRotMin) * 0.5;
      const raw = Math.min(1.86 / Math.max(spanX, spanZ, spanY), 1.14 / spanY);
      const scale = Math.max(0.4, Math.min(1.2, raw));
      return {
        modelFitScale: scale,
        centerYOffset: Math.max(-midY * scale, -0.58 - yRotMin * scale),
      };
    }

    const spanY = Math.max(0.35, yTop - yBottom);
    const midY = (yTop + yBottom) * 0.5;
    const spanZ = isRadial
      ? radialSpan
      : isBoxer
        ? radialSpan
        : Math.max(rBore * 5.2, blockLen * 0.72);
    const raw = Math.min(1.86 / Math.max(spanX, spanZ, spanY), 1.14 / spanY);
    const scale = Math.max(0.4, Math.min(1.2, raw));
    return {
      modelFitScale: scale,
      centerYOffset: isRadial ? 0 : -midY * scale,
    };
  }, [
    banks,
    isRadial,
    isBoxer,
    isHorizontalSingle,
    horizontalTiltRad,
    cylTop,
    headCastingH,
    headDist,
    headHalfW,
    rBore,
    feadSpec.maxNodeY,
    camZAbs,
    rCamSpr,
    camSprW,
    activeCamDeckDist,
    sumpDepth,
    cylBaseR,
    xBelt,
    xAcBelt,
    xFlywheel,
    xTimingRear,
    oilFilterBossZ,
    rOilFilter,
    rFlywheel,
    rExRunner,
    blockLen,
  ]);

  const { chainTex, beltTex } = useMemo(
    () => ({
      chainTex: createAnimatedBeltTexture('timing_chain'),
      beltTex: createAnimatedBeltTexture('ribbed_belt'),
    }),
    []
  );

  useEffect(() => {
    return () => {
      chainTex.dispose();
      beltTex.dispose();
    };
  }, [chainTex, beltTex]);

  // Per-architecture OEM Timing Drive loops, idler/tensioner rollers, and IMS/Layshaft layout
  const timingSpec = useMemo(() => {
    interface TimingLoopSpec {
      xPlane: number;
      stops: SerpentineBeltStop[];
    }
    interface TimingRollerNode {
      id: string;
      x: number;
      y: number;
      z: number;
      r: number;
      dir: 1 | -1;
    }
    const loops: TimingLoopSpec[] = [];
    const rollers: TimingRollerNode[] = [];
    let imsSpec: { active: boolean; isGearDriven: boolean; y: number; rGear: number } = {
      active: false,
      isGearDriven: false,
      y: 0,
      rGear: 0,
    };
    if (isRadial || banks.length === 0) {
      return { loops, rollers, imsSpec };
    }

    const bankCams = banks.map((b) => {
      const zS = isVOrBoxer && b.bankIndex === 1 ? -1 : 1;
      const uy = Math.cos(b.bankAngleRad);
      const uz = Math.sin(b.bankAngleRad);
      const wy = -uz;
      const wz = uy;
      return {
        bankIndex: b.bankIndex,
        yIn: camDeckDist * uy + zS * zCamInAbs * wy,
        zIn: camDeckDist * uz + zS * zCamInAbs * wz,
        yEx: camDeckDist * uy - zS * zCamExAbs * wy,
        zEx: camDeckDist * uz - zS * zCamExAbs * wz,
        ySohc: sohcCamDeckDist * uy,
        zSohc: sohcCamDeckDist * uz,
      };
    });

    const b0 = bankCams[0];
    const b1 = bankCams[1];
    const rCrk = rCrankSpr * 0.93;
    const rCam =
      (isDohc ? Math.min(rCamSpr, Math.max(rCamJournal * 1.4, (zCamInAbs + zCamExAbs) * 0.45)) : rCamSpr) *
      0.93;
    const rSec = rCam * 0.68;
    const rIdl = rCrk * 0.74;

    if (timingArch === 'ohv_valley_1chain') {
      // Short 2:1 Cam-in-Block OHV roller chain in crankcase/V-valley (GM LS3 / LT2)
      loops.push({
        xPlane: xTimingRear,
        stops: [
          { y: 0, z: 0, r: rCrk, dir: 1 },
          { y: yOhvCam, z: 0, r: rCam, dir: 1 },
        ],
      });
    } else if ((timingArch === 'inline_1chain' || timingArch === 'inline_1belt') && b0) {
      if (isSohc) {
        const tY = b0.ySohc * 0.48;
        const tZ = -rCrk * 0.65;
        loops.push({
          xPlane: xTimingRear,
          stops: [
            { y: 0, z: 0, r: rCrk, dir: 1 },
            { y: b0.ySohc, z: b0.zSohc, r: rCam, dir: 1 },
            { y: tY, z: tZ, r: rIdl, dir: -1 },
          ],
        });
        rollers.push({ id: 'tens', x: xTimingRear, y: tY, z: tZ, r: rIdl, dir: -1 });
      } else {
        const tY = camDeckDist * 0.46;
        const tZ = -(rCrk * 0.52 + zCamExAbs * 0.36);
        loops.push({
          xPlane: xTimingRear,
          stops: [
            { y: 0, z: 0, r: rCrk, dir: 1 },
            { y: b0.yIn, z: b0.zIn, r: rCam, dir: 1 },
            { y: b0.yEx, z: b0.zEx, r: rCam, dir: 1 },
            { y: tY, z: tZ, r: rIdl, dir: -1 },
          ],
        });
        rollers.push({ id: 'tens', x: xTimingRear, y: tY, z: tZ, r: rIdl, dir: -1 });
      }
    } else if (
      (timingArch === 'sohc_v_single_belt' || timingArch === 'sohc_v_endless_chain') &&
      b0 &&
      b1
    ) {
      // Single continuous belt (Honda J35 SOHC V6) or endless chain (Mercedes M113 SOHC V8) across 1 cam/head
      const lTensY = b1.ySohc * 0.46;
      const lTensZ = b1.zSohc * 0.52 - rIdl * 0.3;
      const valleyY = b1.ySohc * 0.67;
      const valleyZ = 0;
      const rIdlY = b0.ySohc * 0.46;
      const rIdlZ = b0.zSohc * 0.52 + rIdl * 0.3;
      loops.push({
        xPlane: xTimingRear,
        stops: [
          { y: 0, z: 0, r: rCrk, dir: 1 },
          { y: lTensY, z: lTensZ, r: rIdl, dir: -1 },
          { y: b1.ySohc, z: b1.zSohc, r: rCam, dir: 1 },
          { y: valleyY, z: valleyZ, r: rIdl * 1.08, dir: -1 },
          { y: b0.ySohc, z: b0.zSohc, r: rCam, dir: 1 },
          { y: rIdlY, z: rIdlZ, r: rIdl, dir: -1 },
        ],
      });
      rollers.push(
        { id: 'lTens', x: xTimingRear, y: lTensY, z: lTensZ, r: rIdl, dir: -1 },
        { id: 'vIdl', x: xTimingRear, y: valleyY, z: valleyZ, r: rIdl * 1.08, dir: -1 },
        { id: 'rIdl', x: xTimingRear, y: rIdlY, z: rIdlZ, r: rIdl, dir: -1 }
      );
    } else if (timingArch === 'sohc_v_dual_chain' && b0 && b1) {
      // 2 Stepped Primary Chains (Ford 4.6L Modular SOHC V8 / SOHC Boxer) across any bank angle
      const dist0 = Math.max(1e-4, Math.hypot(b0.zSohc, b0.ySohc));
      const u0z = b0.zSohc / dist0;
      const u0y = b0.ySohc / dist0;
      const dist1 = Math.max(1e-4, Math.hypot(b1.zSohc, b1.ySohc));
      const u1z = b1.zSohc / dist1;
      const u1y = b1.ySohc / dist1;
      const indent = rIdl * 0.65;
      const t0Y = b0.ySohc * 0.48 - u0z * indent;
      const t0Z = b0.zSohc * 0.48 + u0y * indent;
      const t1Y = b1.ySohc * 0.48 + u1z * indent;
      const t1Z = b1.zSohc * 0.48 - u1y * indent;
      loops.push(
        {
          xPlane: xTimingRear,
          stops: [
            { y: 0, z: 0, r: rCrk, dir: 1 },
            { y: b0.ySohc, z: b0.zSohc, r: rCam, dir: 1 },
            { y: t0Y, z: t0Z, r: rIdl, dir: -1 },
          ],
        },
        {
          xPlane: xTimingFront,
          stops: [
            { y: 0, z: 0, r: rCrk, dir: 1 },
            { y: t1Y, z: t1Z, r: rIdl, dir: -1 },
            { y: b1.ySohc, z: b1.zSohc, r: rCam, dir: 1 },
          ],
        }
      );
      rollers.push(
        { id: 'tens0', x: xTimingRear, y: t0Y, z: t0Z, r: rIdl, dir: -1 },
        { id: 'tens1', x: xTimingFront, y: t1Y, z: t1Z, r: rIdl, dir: -1 }
      );
    } else if (timingArch === 'v_single_belt' && b0 && b1) {
      // Single continuous serpentine cogged timing belt driving both DOHC banks via central V-valley idler
      const lTensY = b1.yEx * 0.48;
      const lTensZ = b1.zEx * 0.48 - rIdl * 0.28;
      const valleyY = b1.yIn * 0.72;
      const valleyZ = 0;
      const rIdlY = b0.yEx * 0.48;
      const rIdlZ = b0.zEx * 0.48 + rIdl * 0.28;
      loops.push({
        xPlane: xTimingRear,
        stops: [
          { y: 0, z: 0, r: rCrk, dir: 1 },
          { y: lTensY, z: lTensZ, r: rIdl, dir: -1 },
          { y: b1.yEx, z: b1.zEx, r: rCam, dir: 1 },
          { y: b1.yIn, z: b1.zIn, r: rCam, dir: 1 },
          { y: valleyY, z: valleyZ, r: rIdl * 1.08, dir: -1 },
          { y: b0.yIn, z: b0.zIn, r: rCam, dir: 1 },
          { y: b0.yEx, z: b0.zEx, r: rCam, dir: 1 },
          { y: rIdlY, z: rIdlZ, r: rIdl, dir: -1 },
        ],
      });
      rollers.push(
        { id: 'lTens', x: xTimingRear, y: lTensY, z: lTensZ, r: rIdl, dir: -1 },
        { id: 'vIdl', x: xTimingRear, y: valleyY, z: valleyZ, r: rIdl * 1.08, dir: -1 },
        { id: 'rIdl', x: xTimingRear, y: rIdlY, z: rIdlZ, r: rIdl, dir: -1 }
      );
    } else if ((timingArch === 'v_coyote_4chain' || timingArch === 'v_rear_4chain') && b0 && b1) {
      // Ford Coyote 5.0L Front 4-Chain OR Audi/Lambo 5.2L V10 Rear Flywheel-Side 4-Chain Cassette
      loops.push(
        {
          xPlane: xTimingRear,
          stops: [
            { y: 0, z: 0, r: rCrk, dir: 1 },
            { y: b0.yIn, z: b0.zIn, r: rCam, dir: 1 },
          ],
        },
        {
          xPlane: xTimingFront,
          stops: [
            { y: b0.yIn, z: b0.zIn, r: rSec, dir: 1 },
            { y: b0.yEx, z: b0.zEx, r: rSec, dir: 1 },
          ],
        },
        {
          xPlane: xTimingFront,
          stops: [
            { y: 0, z: 0, r: rCrk, dir: 1 },
            { y: b1.yIn, z: b1.zIn, r: rCam, dir: 1 },
          ],
        },
        {
          xPlane: xTimingRear,
          stops: [
            { y: b1.yEx, z: b1.zEx, r: rSec, dir: 1 },
            { y: b1.yIn, z: b1.zIn, r: rSec, dir: 1 },
          ],
        }
      );
    } else if (timingArch === 'ims_3chain' && b0 && b1) {
      // Ferrari F140 V12 / VR38 V6 / Porsche GT3 Flat-6 3-Chain IMS Cassette
      const imsY = isBoxer ? -rCrk * 2.35 : rCrk * 2.35;
      imsSpec = { active: true, isGearDriven: false, y: imsY, rGear: rCrk };
      loops.push(
        {
          xPlane: xTimingPri,
          stops: [
            { y: 0, z: 0, r: rCrk, dir: 1 },
            { y: imsY, z: 0, r: rCrk, dir: 1 },
          ],
        },
        {
          xPlane: xTimingRear,
          stops: [
            { y: imsY, z: 0, r: rCrk, dir: 1 },
            { y: b0.yIn, z: b0.zIn, r: rCam, dir: 1 },
            { y: b0.yEx, z: b0.zEx, r: rCam, dir: 1 },
          ],
        },
        {
          xPlane: xTimingFront,
          stops: [
            { y: imsY, z: 0, r: rCrk, dir: 1 },
            { y: b1.yEx, z: b1.zEx, r: rCam, dir: 1 },
            { y: b1.yIn, z: b1.zIn, r: rCam, dir: 1 },
          ],
        }
      );
    } else if (timingArch === 'ducati_layshaft_2belt' && b0 && b1) {
      // Ducati 90 deg L-Twin Gear-Driven Central Layshaft + 2 Stacked Toothed Belts
      const layY = rCrk * 2.35;
      imsSpec = { active: true, isGearDriven: true, y: layY, rGear: layY * 0.5 };
      const t0Y = ((layY + (isSohc ? b0.ySohc : b0.yEx)) * 0.5) + rBore * 0.08;
      const t0Z = (isSohc ? b0.zSohc : b0.zEx) * 0.48 + rIdl * 0.2;
      const t1Y = ((layY + (isSohc ? b1.ySohc : b1.yEx)) * 0.5) + rBore * 0.08;
      const t1Z = (isSohc ? b1.zSohc : b1.zEx) * 0.48 - rIdl * 0.2;
      loops.push(
        {
          xPlane: xTimingRear,
          stops: isSohc
            ? [
                { y: layY, z: 0, r: rCrk, dir: 1 },
                { y: b0.ySohc, z: b0.zSohc, r: rCam, dir: 1 },
                { y: t0Y, z: t0Z, r: rIdl * 0.85, dir: -1 },
              ]
            : [
                { y: layY, z: 0, r: rCrk, dir: 1 },
                { y: b0.yIn, z: b0.zIn, r: rCam, dir: 1 },
                { y: b0.yEx, z: b0.zEx, r: rCam, dir: 1 },
                { y: t0Y, z: t0Z, r: rIdl * 0.85, dir: -1 },
              ],
        },
        {
          xPlane: xTimingFront,
          stops: isSohc
            ? [
                { y: layY, z: 0, r: rCrk, dir: 1 },
                { y: t1Y, z: t1Z, r: rIdl * 0.85, dir: -1 },
                { y: b1.ySohc, z: b1.zSohc, r: rCam, dir: 1 },
              ]
            : [
                { y: layY, z: 0, r: rCrk, dir: 1 },
                { y: t1Y, z: t1Z, r: rIdl * 0.85, dir: -1 },
                { y: b1.yEx, z: b1.zEx, r: rCam, dir: 1 },
                { y: b1.yIn, z: b1.zIn, r: rCam, dir: 1 },
              ],
        }
      );
      rollers.push(
        { id: 'tens0', x: xTimingRear, y: t0Y, z: t0Z, r: rIdl * 0.85, dir: -1 },
        { id: 'tens1', x: xTimingFront, y: t1Y, z: t1Z, r: rIdl * 0.85, dir: -1 }
      );
    }

    return { loops, rollers, imsSpec };
  }, [
    isRadial,
    isVOrBoxer,
    isBoxer,
    isSohc,
    banks,
    timingArch,
    camDeckDist,
    sohcCamDeckDist,
    yOhvCam,
    zCamInAbs,
    zCamExAbs,
    isDohc,
    rCamJournal,
    rCrankSpr,
    rCamSpr,
    rBore,
    xTimingPri,
    xTimingRear,
    xTimingFront,
  ]);

  // Cached sculpted CAD geometries per parameter configuration
  const cadGeoms = useMemo(() => {
    const webGeom = createCounterweightGeometry(rCrank, rCrankPin, rBore * 0.14);
    const flywheelGeom = createGearGeometry(rFlywheel * 0.9, rMainJournal * 0.65, 0.024, 42);
    // Exact 1:2 timing sprocket tooth counts (20T crank vs 40T spoked billet cam gears + 28T Coyote secondary gear)
    const crankSprocketGeom = createGearGeometry(rCrankSpr, rMainJournal * 0.58, crankSprW, 20);
    const camSprocketGeom = createSpokedCamGearGeometry(rCamSpr, rCamJournal * 0.9, camSprW, 40);
    const secCamSprocketGeom = createSpokedCamGearGeometry(
      rCamSpr * 0.68,
      rCamJournal * 0.9,
      camSprW,
      28
    );
    const layGearGeom = createGearGeometry(
      timingSpec.imsSpec.isGearDriven ? timingSpec.imsSpec.rGear : rCrankSpr,
      rMainJournal * 0.58,
      crankSprW,
      24
    );
    const timingRollerGeoms = timingSpec.rollers.map((rl) =>
      createSmoothPulleyGeometry(rl.r, timingBeltW, camSprW, timingBeltT)
    );
    const crankPulleyGeom = createFlangedPulleyGeometry(
      rCrankPulley,
      serpBeltW,
      crankPulleyW,
      serpBeltT
    );
    const acCrankGrooveGeom = createFlangedPulleyGeometry(
      rAcCrankPulley,
      serpBeltW * 0.72,
      crankPulleyW * 0.72,
      serpBeltT * 0.9
    );
    const feadNodeGeoms = feadSpec.nodes.map((nd) => {
      const bw = nd.beltIndex === 1 ? serpBeltW * 0.72 : serpBeltW;
      const pw = nd.beltIndex === 1 ? accPulleyW * 0.74 : accPulleyW;
      const bt = nd.beltIndex === 1 ? serpBeltT * 0.9 : serpBeltT;
      return nd.smooth
        ? createSmoothPulleyGeometry(nd.r, bw, pw, bt)
        : createFlangedPulleyGeometry(nd.r, bw, pw, bt);
    });
    const buildLinkedCamLobeGeom = (profile: CamProfileSample[], rawCamLiftMm: number) => {
      const lobeW = Math.max(4, camshaftParams.lobeWidthMm);
      const geom = createMillimeterLobeGeometry(profile, lobeW, {
        mirrorZForPositiveXSpin: true,
      });
      const rawBaseR = Math.max(4, camshaftParams.baseCircleDiameterMm * 0.5);
      const rawNoseR = rawBaseR + Math.max(0, rawCamLiftMm);
      const camScale = Math.min(
        rCamBase / rawBaseR,
        (rCamBase + camLobeLift * 0.98) / Math.max(rawBaseR + 0.5, rawNoseR)
      );
      const xScale = Math.min(camScale, (rBore * 0.28) / lobeW);
      geom.scale(xScale, camScale, camScale);
      geom.computeVertexNormals();
      return geom;
    };
    const rodBeamGeom = createHBeamRodGeometry(lRod, rBore);
    const camLobeGeom = camAnalysis
      ? buildLinkedCamLobeGeom(camAnalysis.intakeProfile, camshaftParams.intakeCamLiftMm)
      : createCamLobeGeometry(rCamBase, camLobeLift, rBore * 0.16);
    const exCamLobeGeom = camAnalysis
      ? buildLinkedCamLobeGeom(camAnalysis.exhaustProfile, camshaftParams.exhaustCamLiftMm)
      : camLobeGeom;
    const needsForkArm = (xOffs: number[], groupX: number, lobeX: number) =>
      xOffs.length === 2 || Math.abs(groupX - lobeX) > 1e-4;
    const sohcInShortSpine = needsForkArm(inXOffsets, inGroupX, -sohcLobeOffsetX);
    const sohcExShortSpine = needsForkArm(exXOffsets, exGroupX, sohcLobeOffsetX);
    const ohvInShortSpine = needsForkArm(inXOffsets, inGroupX, ohvInLobeX);
    const ohvExShortSpine = needsForkArm(exXOffsets, exGroupX, ohvExLobeX);
    const inRockerArmGeom = isOhvValley
      ? createClass1RockerGeometry(ohvLInnerIn, ohvLValveIn, rRoller, rBore * 0.15, ohvInShortSpine)
      : isSohc
        ? createClass1RockerGeometry(
            sohcLCamIn,
            sohcLValveIn,
            rRoller,
            rBore * 0.15,
            sohcInShortSpine
          )
        : createRockerArmGeometry(rockerLValveIn, rockerLCamIn, rRoller, rBore * 0.16);
    const exRockerArmGeom = isOhvValley
      ? createClass1RockerGeometry(ohvLInnerEx, ohvLValveEx, rRoller, rBore * 0.15, ohvExShortSpine)
      : isSohc
        ? createClass1RockerGeometry(
            sohcLCamEx,
            sohcLValveEx,
            rRoller,
            rBore * 0.15,
            sohcExShortSpine
          )
        : createRockerArmGeometry(rockerLValveEx, rockerLCamEx, rRoller, rBore * 0.16);

    const forkWireR = Math.max(0.004, rBore * 0.036);
    const buildForkProngs = (
      active: boolean,
      xOffs: number[],
      groupX: number,
      lobeX: number,
      lValve: number,
      xSign: 1 | -1
    ) => {
      if (!active || !needsForkArm(xOffs, groupX, lobeX)) return [];
      return xOffs.map((vx) =>
        createRockerForkProngGeometry(
          xSign * (groupX + vx - lobeX),
          -lValve * 0.36,
          -lValve,
          rRoller * 0.42,
          forkWireR
        )
      );
    };
    const sohcInForkGeomsPos = buildForkProngs(isSohc, inXOffsets, inGroupX, -sohcLobeOffsetX, sohcLValveIn, -1);
    const sohcInForkGeomsNeg = buildForkProngs(isSohc, inXOffsets, inGroupX, -sohcLobeOffsetX, sohcLValveIn, 1);
    const sohcExForkGeomsPos = buildForkProngs(isSohc, exXOffsets, exGroupX, sohcLobeOffsetX, sohcLValveEx, -1);
    const sohcExForkGeomsNeg = buildForkProngs(isSohc, exXOffsets, exGroupX, sohcLobeOffsetX, sohcLValveEx, 1);

    const ohvInForkGeomsPos = buildForkProngs(isOhvValley, inXOffsets, inGroupX, ohvInLobeX, ohvLValveIn, 1);
    const ohvInForkGeomsNeg = buildForkProngs(isOhvValley, inXOffsets, inGroupX, ohvInLobeX, ohvLValveIn, -1);
    const ohvExForkGeomsPos = buildForkProngs(isOhvValley, exXOffsets, exGroupX, ohvExLobeX, ohvLValveEx, 1);
    const ohvExForkGeomsNeg = buildForkProngs(isOhvValley, exXOffsets, exGroupX, ohvExLobeX, ohvLValveEx, -1);

    const springGeom = createHelicalSpringGeometry(springCoilR, springH, springWireR);
    const turboBladeGeom = createTurboAirfoilBladeGeometry(rBore);

    const crankcaseGeom = createCrankcaseSaddleGeometry(
      blockLen,
      rBore,
      Math.max(0.01, -cylBaseR * 0.06),
      -cylBaseR * 0.52,
      rBore * (isVOrBoxer ? 1.28 : 1.12)
    );
    const sumpPanGeom = createSteppedOilPanGeometry(
      blockLen,
      -cylBaseR * 0.52,
      sumpDepth,
      rBore * 1.88
    );
    const pickupTubeGeom = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-blockLen * 0.18, -cylBaseR * 0.52 - sumpDepth * 0.72, 0),
        new THREE.Vector3(-blockLen * 0.1, -cylBaseR * 0.52 - sumpDepth * 0.45, 0),
        new THREE.Vector3(0, -cylBaseR * 0.25, 0),
      ]),
      12,
      rBore * 0.11,
      8,
      false
    );
    const dipstickGeom = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(blockMidX + blockLen * 0.12, -cylBaseR * 0.42, rBore * 0.95),
        new THREE.Vector3(blockMidX + blockLen * 0.2, deckDist * 0.35, rBore * 1.18),
        new THREE.Vector3(blockMidX + blockLen * 0.24, deckDist * 0.95, rBore * 1.24),
      ]),
      14,
      0.0055,
      8,
      false
    );

    const headGeoms = banks.map((b) => {
      const bankLen = b.maxX - b.minX + rBore * 1.65;
      return createCylinderHeadGeometry(bankLen, rBore, headCastingH, headHalfW);
    });
    const coverGeoms = banks.map((b) => {
      const coverLen = b.maxX - b.minX + rBore * 1.48;
      if (isRadial) return createDohcCoverGeometry(coverLen, rBore, coverHeight, true, headHalfW);
      if (isOhvValley) return createOhvCoverGeometry(coverLen, rBore, coverHeight, ohvCoverHalfW);
      if (isSohc) return createSohcCoverGeometry(coverLen, rBore, coverHeight, headHalfW);
      return createDohcCoverGeometry(coverLen, rBore, coverHeight, false, headHalfW);
    });

    // Per-architecture timing chain/belt ribbons built strictly from verified timingSpec loops
    const timingChainGeoms = timingSpec.loops.map((lp) =>
      createSerpentineBeltRibbonGeometry(lp.xPlane, timingBeltW, timingBeltT, lp.stops)
    );

    // Multi-wrap serpentine V-belt geometry per architecture (single or dual belt)
    const feadBeltGeom =
      feadSpec.mainStops.length >= 2
        ? createSerpentineBeltRibbonGeometry(xBelt, serpBeltW, serpBeltT, feadSpec.mainStops)
        : new THREE.BufferGeometry();
    const feadAcBeltGeom =
      feadSpec.acStops.length >= 2
        ? createSerpentineBeltRibbonGeometry(xAcBelt, serpBeltW * 0.72, serpBeltT * 0.9, feadSpec.acStops)
        : new THREE.BufferGeometry();

    // Sculpted cast-aluminum Y-carrier bracket for Porsche-style high-deck boxer FEAD accessories
    let boxerCarrierGeom: THREE.BufferGeometry = new THREE.BufferGeometry();
    if (feadArch === 'boxer_high_deck' && feadSpec.nodes.length >= 5) {
      const wpN = feadSpec.nodes.find((n) => n.id === 'wp');
      const acN = feadSpec.nodes.find((n) => n.id === 'ac');
      const altN = feadSpec.nodes.find((n) => n.id === 'alt');
      const tensN = feadSpec.nodes.find((n) => n.id === 'tens');
      if (wpN && acN && altN && tensN) {
        const s = new THREE.Shape();
        const crkCollar = rBore * 0.62;
        s.moveTo(-crkCollar, 0);
        s.lineTo(-wpN.z - wpN.r * 0.45, wpN.y);
        s.lineTo(-acN.z - acN.r * 0.45, acN.y + acN.r * 0.25);
        s.lineTo(-acN.z * 0.4, acN.y + acN.r * 0.45);
        s.lineTo(-altN.z * 0.4, altN.y + altN.r * 0.45);
        s.lineTo(-altN.z + altN.r * 0.45, altN.y + altN.r * 0.25);
        s.lineTo(-tensN.z + tensN.r * 0.45, tensN.y);
        s.lineTo(crkCollar, 0);
        s.quadraticCurveTo(0, -crkCollar * 0.75, -crkCollar, 0);
        s.closePath();

        const hole = new THREE.Path();
        hole.moveTo(-wpN.z * 0.42, wpN.y * 0.92);
        hole.lineTo(-acN.z * 0.56, acN.y * 0.76);
        hole.lineTo(-altN.z * 0.56, altN.y * 0.76);
        hole.lineTo(-tensN.z * 0.42, tensN.y * 0.92);
        hole.closePath();
        s.holes.push(hole);

        const carrierExt = new THREE.ExtrudeGeometry(s, {
          depth: 0.007,
          bevelEnabled: true,
          bevelThickness: 0.0025,
          bevelSize: 0.004,
          bevelSegments: 2,
          curveSegments: 10,
        });
        carrierExt.translate(0, 0, -0.0035);
        carrierExt.rotateY(Math.PI / 2);
        carrierExt.computeVertexNormals();
        boxerCarrierGeom = carrierExt;
      }
    }

    const makeExGeom = (zSign: number) =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, headDist + 0.006, zSign * -(headHalfW * 0.9)),
          new THREE.Vector3(0, headDist - rBore * 0.14, zSign * -(headHalfW + rBore * 0.62)),
          new THREE.Vector3(0, headDist - rBore * 0.74, zSign * -(headHalfW + rBore * 0.98)),
        ]),
        14,
        rExRunner,
        10,
        false
      );
    const makeInGeom = (zSign: number) =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, headDist + 0.014, zSign * (headHalfW * 0.88)),
          new THREE.Vector3(0, headDist + rBore * 0.48, zSign * (headHalfW + rBore * 0.42)),
          new THREE.Vector3(0, activeCamDeckDist + rBore * 0.64, zSign * (headHalfW + rBore * 0.12)),
        ]),
        12,
        rInRunner,
        10,
        false
      );

    return {
      webGeom,
      flywheelGeom,
      crankSprocketGeom,
      camSprocketGeom,
      secCamSprocketGeom,
      layGearGeom,
      timingRollerGeoms,
      crankPulleyGeom,
      acCrankGrooveGeom,
      feadNodeGeoms,
      rodBeamGeom,
      camLobeGeom,
      exCamLobeGeom,
      inRockerArmGeom,
      exRockerArmGeom,
      sohcInForkGeomsPos,
      sohcInForkGeomsNeg,
      sohcExForkGeomsPos,
      sohcExForkGeomsNeg,
      ohvInForkGeomsPos,
      ohvInForkGeomsNeg,
      ohvExForkGeomsPos,
      ohvExForkGeomsNeg,
      springGeom,
      turboBladeGeom,
      crankcaseGeom,
      sumpPanGeom,
      pickupTubeGeom,
      dipstickGeom,
      headGeoms,
      coverGeoms,
      timingChainGeoms,
      feadBeltGeom,
      feadAcBeltGeom,
      boxerCarrierGeom,
      exRunnerGeom: makeExGeom(1),
      exRunnerMirrorGeom: makeExGeom(-1),
      inRunnerGeom: makeInGeom(1),
      inRunnerMirrorGeom: makeInGeom(-1),
    };
  }, [
    rCrank,
    rCrankPin,
    rMainJournal,
    rFlywheel,
    rCrankSpr,
    crankSprW,
    rCamSpr,
    camSprW,
    camZAbs,
    timingBeltW,
    timingBeltT,
    serpBeltW,
    serpBeltT,
    rCrankPulley,
    rAcCrankPulley,
    crankPulleyW,
    accPulleyW,
    rCamJournal,
    rCamBase,
    camLobeLift,
    rRoller,
    rockerLValveIn,
    rockerLCamIn,
    rockerLValveEx,
    rockerLCamEx,
    sohcLValveIn,
    sohcLCamIn,
    sohcLValveEx,
    sohcLCamEx,
    ohvLValveIn,
    ohvLInnerIn,
    ohvLValveEx,
    ohvLInnerEx,
    isOhvValley,
    isSohc,
    inCount,
    exCount,
    inGroupX,
    exGroupX,
    inXOffsets,
    exXOffsets,
    sohcLobeOffsetX,
    ohvInLobeX,
    ohvExLobeX,
    ohvCoverHalfW,
    springCoilR,
    springWireR,
    maxLift,
    rInRunner,
    rExRunner,
    coverHeight,
    headCastingH,
    headHalfW,
    rBore,
    lRod,
    springH,
    cylBaseR,
    deckDist,
    headDist,
    activeCamDeckDist,
    sumpDepth,
    blockLen,
    blockMidX,
    xTimingPri,
    xTimingRear,
    xTimingFront,
    xBelt,
    xAcBelt,
    banks,
    timingSpec,
    feadSpec,
    feadArch,
    isRadial,
    isVOrBoxer,
    camAnalysis,
    camshaftParams.lobeWidthMm,
    camshaftParams.baseCircleDiameterMm,
    camshaftParams.intakeCamLiftMm,
    camshaftParams.exhaustCamLiftMm,
  ]);

  const fxChambers = useMemo<CylinderChamberAnchor[]>(() => {
    const strokeM = pistonParams.strokeMm * MM_TO_SCENE;
    return kin.cylinders.map((c) => {
      const uy = Math.cos(c.bankAngleRad);
      const uz = Math.sin(c.bankAngleRad);
      return {
        position: [c.axialXMm * MM_TO_SCENE, cylTop * uy, cylTop * uz],
        rotation: [c.bankAngleRad, 0, 0],
        boreRadius: rBore * 0.92,
        strokeLength: strokeM,
        fireAtDeg: c.firingPhaseDeg,
      };
    });
  }, [kin.cylinders, pistonParams.strokeMm, cylTop, rBore]);

  const { inFlowAnchor, exFlowAnchor } = useMemo<{
    inFlowAnchor: FlowAnchor | null;
    exFlowAnchor: FlowAnchor | null;
  }>(() => {
    const b0 = banks[0];
    if (!b0) return { inFlowAnchor: null, exFlowAnchor: null };
    if (isRadial) {
      return {
        inFlowAnchor: {
          pos: [-rBore * 1.2, cylTop * 0.8, 0],
          dir: [1, -0.35, 0],
          radius: rBore * 0.45,
          span: 0.24,
        },
        exFlowAnchor: {
          pos: [-rBore * 1.25, -cylTop * 0.85, 0],
          dir: [-1, -0.25, 0],
          radius: rBore * 0.45,
          span: 0.28,
        },
      };
    }
    const uy = Math.cos(b0.bankAngleRad);
    const uz = Math.sin(b0.bankAngleRad);
    const wy = -uz;
    const wz = uy;
    const pLen = Math.max(rBore * 1.8, b0.maxX - b0.minX + rBore * 1.4);
    const zS = isVOrBoxer && b0.bankIndex === 1 ? -1 : 1;
    const inY = activeCamDeckDist + rBore * 0.64;
    const inZ = zS * (headHalfW + rBore * 0.12);
    const exY = headDist - rBore * 0.74;
    const exZ = -zS * (headHalfW + rBore * 0.98);
    return {
      inFlowAnchor: {
        pos: [b0.midX + pLen * 0.56 + 0.04, inY * uy + inZ * wy, inY * uz + inZ * wz],
        dir: [-1, 0, 0],
        radius: rThrottle * 0.95,
        span: 0.28,
      },
      exFlowAnchor: {
        pos: [b0.midX - (pLen * 0.5 + 0.05), exY * uy + exZ * wy, exY * uz + exZ * wz],
        dir: [-1, 0, 0],
        radius: rExRunner * 1.5,
        span: 0.32,
      },
    };
  }, [banks, isRadial, isVOrBoxer, rBore, cylTop, activeCamDeckDist, headDist, headHalfW, rThrottle, rExRunner]);

  useEffect(() => {
    return () => {
      cadGeoms.webGeom.dispose();
      cadGeoms.flywheelGeom.dispose();
      cadGeoms.crankSprocketGeom.dispose();
      cadGeoms.camSprocketGeom.dispose();
      cadGeoms.secCamSprocketGeom.dispose();
      cadGeoms.layGearGeom.dispose();
      cadGeoms.timingRollerGeoms.forEach((g) => g.dispose());
      cadGeoms.crankPulleyGeom.dispose();
      cadGeoms.acCrankGrooveGeom.dispose();
      cadGeoms.feadNodeGeoms.forEach((g) => g.dispose());
      cadGeoms.rodBeamGeom.dispose();
      cadGeoms.camLobeGeom.dispose();
      if (cadGeoms.exCamLobeGeom !== cadGeoms.camLobeGeom) {
        cadGeoms.exCamLobeGeom.dispose();
      }
      cadGeoms.inRockerArmGeom.dispose();
      cadGeoms.exRockerArmGeom.dispose();
      [
        ...cadGeoms.sohcInForkGeomsPos,
        ...cadGeoms.sohcInForkGeomsNeg,
        ...cadGeoms.sohcExForkGeomsPos,
        ...cadGeoms.sohcExForkGeomsNeg,
        ...cadGeoms.ohvInForkGeomsPos,
        ...cadGeoms.ohvInForkGeomsNeg,
        ...cadGeoms.ohvExForkGeomsPos,
        ...cadGeoms.ohvExForkGeomsNeg,
      ].forEach((g) => g.dispose());
      cadGeoms.springGeom.dispose();
      cadGeoms.turboBladeGeom.dispose();
      cadGeoms.crankcaseGeom.dispose();
      cadGeoms.sumpPanGeom.dispose();
      cadGeoms.pickupTubeGeom.dispose();
      cadGeoms.dipstickGeom.dispose();
      cadGeoms.headGeoms.forEach((g) => g.dispose());
      cadGeoms.coverGeoms.forEach((g) => g.dispose());
      cadGeoms.timingChainGeoms.forEach((g) => g.dispose());
      cadGeoms.feadBeltGeom.dispose();
      cadGeoms.feadAcBeltGeom.dispose();
      cadGeoms.boxerCarrierGeom.dispose();
      cadGeoms.exRunnerGeom.dispose();
      cadGeoms.exRunnerMirrorGeom.dispose();
      cadGeoms.inRunnerGeom.dispose();
      cadGeoms.inRunnerMirrorGeom.dispose();
    };
  }, [cadGeoms]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const spoolDt = Math.min(0.35, delta);
    const targetSpool = engineRunning ? computePistonTargetSpool(pistonParams, engineThrottlePct) : 0;
    const spoolAlpha = 1 - Math.exp(-(engineRunning ? 3.8 : 2.6) * spoolDt);
    animationRuntime.spool += (targetSpool - animationRuntime.spool) * spoolAlpha;
    if (!engineRunning && animationRuntime.spool < 0.004) animationRuntime.spool = 0;

    const spool = animationRuntime.spool;
    const k = animationRuntime.assemblyProgress;
    for (const meta of Object.values(PISTON_ENGINE_PARTS)) {
      const g = partRefs.current[meta.id];
      if (!g) continue;
      g.position.set(
        (meta.explodeOffset[0] * k) / modelFitScale,
        (meta.explodeOffset[1] * k) / modelFitScale,
        (meta.explodeOffset[2] * k) / modelFitScale
      );
    }

    let dTheta = 0;
    if (spool > 0.004) {
      const rpmScale = pistonParams.redlineRpm / 7500;
      dTheta = dt * (4 + spool * 26 * rpmScale);
      crankAngleRef.current += dTheta;
    }
    const theta = crankAngleRef.current;
    if (crankGroupRef.current) {
      crankGroupRef.current.rotation.x = theta;
    }

    // Live accessory pulley speeds inversely scaled by diameter ratio & signed by wrap direction (+1/-1)
    for (let ni = 0; ni < feadSpec.nodes.length; ni++) {
      const pRef = feadPulleyRefs.current[ni];
      const nd = feadSpec.nodes[ni];
      if (!pRef || !nd) continue;
      const trackR = nd.beltIndex === 1 ? rAcCrankPulley : rCrankPulley;
      pRef.rotation.x = theta * nd.dir * (trackR / Math.max(0.005, nd.r));
    }

    // Animate timing idlers / tensioner rollers & IMS / Layshaft cassette
    for (let ti = 0; ti < timingSpec.rollers.length; ti++) {
      const tr = timingRollerRefs.current[ti];
      const rl = timingSpec.rollers[ti];
      if (!tr || !rl) continue;
      tr.rotation.x = theta * rl.dir * ((rCrankSpr * 0.93) / Math.max(0.004, rl.r));
    }
    if (imsShaftRef.current && timingSpec.imsSpec.active) {
      imsShaftRef.current.rotation.x = timingSpec.imsSpec.isGearDriven ? -theta : theta;
    }

    // Continuous GPU belt & chain texture scroll synchronized to crank delta
    if (dTheta > 0) {
      const revDelta = dTheta / (Math.PI * 2);
      beltTex.offset.x = (beltTex.offset.x + revDelta * 0.38) % 1;
      chainTex.offset.x = (chainTex.offset.x + revDelta * 0.42) % 1;
    }

    // Live Throttle Body Butterfly Valve opening (7 deg idle -> 85 deg WOT)
    if (throttleButterflyRef.current) {
      const alphaRad = ((7 + 78 * (engineThrottlePct / 100)) * Math.PI) / 180;
      throttleButterflyRef.current.rotation.y = engineRunning ? alphaRad : 0.12;
    }

    // Overhead Camshafts (DOHC/SOHC) & OHV Cam-in-Block turn at exactly 0.5x crank speed
    for (let bi = 0; bi < banks.length; bi++) {
      const camIn = bankCamInRefs.current[bi];
      const camEx = bankCamExRefs.current[bi];
      if (camIn) camIn.rotation.x = theta * 0.5;
      if (camEx) camEx.rotation.x = theta * 0.5;
    }
    if (ohvValleyCamRef.current && isOhvValley) {
      ohvValleyCamRef.current.rotation.x = theta * 0.5;
    }

    if (turboWheelRef.current && spool > 0.004) {
      turboWheelRef.current.rotation.x += dt * (18 + spool * 75);
    }

    const thermalIntensity =
      engineRunning && showCombustionFx && exhaustGasTempC > 520
        ? Math.min(0.65, ((exhaustGasTempC - 520) / 400) * (0.25 + 0.75 * spool))
        : Math.max(0, (spool - 0.35) * 0.85);
    for (const mat of headerMatsRef.current) {
      if (!mat) continue;
      mat.emissiveIntensity = thermalIntensity;
    }

    const thetaDeg = ((theta * 180) / Math.PI) % 720;
    crankDegRef.current = thetaDeg;
    for (let i = 0; i < kin.cylinders.length; i++) {
      const c = kin.cylinders[i];
      const bankRad = c.bankAngleRad;
      const uy = Math.cos(bankRad);
      const uz = Math.sin(bankRad);
      const pinAng = theta + c.crankThrowRad;
      const pinY = rCrank * Math.cos(pinAng);
      const pinZ = rCrank * Math.sin(pinAng);

      const proj = pinY * uy + pinZ * uz;
      const perp = -pinY * uz + pinZ * uy;
      const underRoot = Math.max(0.0001, lRod * lRod - perp * perp);
      const wristDist = proj + Math.sqrt(underRoot);

      const pGrp = pistonRefs.current[i];
      if (pGrp) {
        pGrp.position.set(c.axialXMm * MM_TO_SCENE, wristDist * uy, wristDist * uz);
        pGrp.rotation.x = bankRad;
      }

      const rGrp = rodRefs.current[i];
      if (rGrp) {
        tmpPin.set(c.axialXMm * MM_TO_SCENE, pinY, pinZ);
        tmpWrist.set(c.axialXMm * MM_TO_SCENE, wristDist * uy, wristDist * uz);
        rGrp.position.copy(tmpPin).add(tmpWrist).multiplyScalar(0.5);
        tmpDir.copy(tmpWrist).sub(tmpPin).normalize();
        tmpQuat.setFromUnitVectors(upVec, tmpDir);
        rGrp.quaternion.copy(tmpQuat);
      }

      let liftIn: number;
      let liftEx: number;
      let pushrodLiftIn = 0;
      let pushrodLiftEx = 0;
      if (camAnalysis) {
        const pos = (((thetaDeg - c.firingPhaseDeg) % 720) + 720) % 720;
        const eclDegCA =
          2 * camshaftParams.lobeSeparationAngleDegCam - camshaftParams.intakeCenterlineDegCA;
        const pt = evaluateValveLiftAtCrankAngle(
          pos + 360,
          camAnalysis.intakeProfile,
          camAnalysis.exhaustProfile,
          camshaftParams.intakeCenterlineDegCA,
          eclDegCA,
          camshaftParams.lobeAngularTrimDegCam
        );
        liftIn = Math.min(springH * 0.68, Math.max(0, pt.intakeValveLiftMm * MM_TO_SCENE));
        liftEx = Math.min(springH * 0.68, Math.max(0, pt.exhaustValveLiftMm * MM_TO_SCENE));
        pushrodLiftIn = Math.min(camLobeLift * 1.15, Math.max(0, pt.intakeCamLiftMm * MM_TO_SCENE));
        pushrodLiftEx = Math.min(camLobeLift * 1.15, Math.max(0, pt.exhaustCamLiftMm * MM_TO_SCENE));
      } else {
        const fIn = computeValveLiftFactor(thetaDeg, c.firingPhaseDeg, 'in');
        const fEx = computeValveLiftFactor(thetaDeg, c.firingPhaseDeg, 'ex');
        liftIn = fIn * maxLift;
        liftEx = fEx * maxLift;
        pushrodLiftIn = fIn * camLobeLift;
        pushrodLiftEx = fEx * camLobeLift;
      }
      const rArmLenIn = isOhvValley ? ohvLValveIn : isSohc ? sohcLValveIn : rockerLValveIn;
      const rArmLenEx = isOhvValley ? ohvLValveEx : isSohc ? sohcLValveEx : rockerLValveEx;

      const vIn = intakeValveRefs.current[i];
      if (vIn) vIn.position.y = -liftIn;
      const sIn = intakeSpringRefs.current[i];
      if (sIn) sIn.scale.y = Math.max(0.32, (springH - liftIn) / springH);
      const rIn = intakeRockerRefs.current[i];
      if (rIn) {
        if (isRadial) rIn.rotation.z = Math.atan2(liftIn, Math.max(0.01, Math.abs(xTiming * 0.14)));
        else rIn.rotation.x = -Math.atan2(liftIn, Math.max(0.01, rArmLenIn));
      }
      const pIn = intakePushrodRefs.current[i];
      if (pIn && isOhvValley) pIn.position.y = pushrodLiftIn;

      const vEx = exhaustValveRefs.current[i];
      if (vEx) vEx.position.y = -liftEx;
      const sEx = exhaustSpringRefs.current[i];
      if (sEx) sEx.scale.y = Math.max(0.32, (springH - liftEx) / springH);
      const rEx = exhaustRockerRefs.current[i];
      if (rEx) {
        if (isRadial) rEx.rotation.z = Math.atan2(liftEx, Math.max(0.01, Math.abs(xTiming * 0.14)));
        else rEx.rotation.x = -Math.atan2(liftEx, Math.max(0.01, rArmLenEx));
      }
      const pEx = exhaustPushrodRefs.current[i];
      if (pEx && isOhvValley) pEx.position.y = pushrodLiftEx;
    }
  });

  const evalPart = (id: string, isCover = false) => {
    const isSelected = selectedPartId === id;
    const isolatedOut =
      visualizationMode === 'isolate' && Boolean(selectedPartId) && !isSelected;
    const hidden = isolatedOut || (isCover && engineCoverMode === 'no_cover');
    const ghost = isCover && engineCoverMode === 'ghost_cover' && !isSelected;
    const halfCut = isCover && engineCoverMode === 'half_cutaway';
    const wireframe = visualizationMode === 'wireframe';
    const transparent =
      ghost || visualizationMode === 'transparent' || visualizationMode === 'xray';
    let opacity = 1;
    if (ghost) opacity = 0.22;
    else if (visualizationMode === 'xray') opacity = 0.35;
    else if (visualizationMode === 'transparent') opacity = 0.55;
    return {
      isSelected,
      visible: !hidden,
      wireframe,
      transparent,
      opacity,
      depthWrite: !transparent,
      clippingPlanes: halfCut ? [halfCutPlane] : [],
    };
  };

  const pCrank = evalPart('ice_crankshaft');
  const pPistons = evalPart('ice_pistons_rods');
  const pBlock = evalPart('ice_block', true);
  const pHeads = evalPart('ice_heads', true);
  const pTiming = evalPart('ice_timing_fead');
  const pManifolds = evalPart('ice_manifolds');
  const pAccessories = evalPart('ice_accessories');
  const pTurbo = evalPart('ice_turbo');

  const handleClick = (id: string, e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelectPart(id);
  };

  const renderLabel = (id: string, pos: [number, number, number]) => {
    if (!showLabels) return null;
    return (
      <Html position={pos} center distanceFactor={2.6} zIndexRange={[10, 0]}>
        <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#F5F5F5] rounded-[2px]">
          {PISTON_ENGINE_PARTS[id]?.label}
        </div>
      </Html>
    );
  };

  const b0 = banks[0];

  return (
    <group position={[0, centerYOffset, 0]} scale={modelFitScale}>
      <group rotation={[horizontalTiltRad, 0, 0]}>
      {/* 1. Forged Crankshaft, Counterweight Webs, Flywheel, Timing Sprocket & Damper Pulley */}
      <group
        visible={pCrank.visible}
        ref={(el) => {
          partRefs.current.ice_crankshaft = el;
        }}
        onClick={(e) => handleClick('ice_crankshaft', e)}
      >
        <group ref={crankGroupRef}>
          {/* Precision ground main journal shaft spanning full axial layout [xFlywheel .. maxBelt] */}
          <mesh
            position={[(xFlywheel + Math.max(xBelt, xAcBelt)) * 0.5, 0, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry
              args={[
                rMainJournal * 0.55,
                rMainJournal * 0.55,
                Math.max(xBelt, xAcBelt) - xFlywheel + 0.03,
                24,
              ]}
            />
            <meshStandardMaterial
              color={pCrank.isSelected ? '#00D9FF' : '#94A3B8'}
              metalness={0.9}
              roughness={0.2}
              wireframe={pCrank.wireframe}
            />
          </mesh>

          {/* Rear Lightened Flywheel with Machined Ring Gear & Clutch Bolts */}
          <group position={[xFlywheel, 0, 0]}>
            <mesh geometry={cadGeoms.flywheelGeom}>
              <meshStandardMaterial
                color={pCrank.isSelected ? '#00D9FF' : '#475569'}
                metalness={0.86}
                roughness={0.28}
                wireframe={pCrank.wireframe}
              />
              {pCrank.isSelected && <Edges color="#00D9FF" />}
            </mesh>
            {[0, 1, 2, 3, 4, 5].map((bi) => {
              const ba = (bi / 6) * Math.PI * 2;
              return (
                <mesh
                  key={bi}
                  position={[
                    -0.015,
                    Math.cos(ba) * rFlywheel * 0.56,
                    Math.sin(ba) * rFlywheel * 0.56,
                  ]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.007, 0.007, 0.012, 6]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
                </mesh>
              );
            })}
          </group>

          {/* Crankshaft Timing Sprocket(s) / Primary Gear strictly synchronized to timingArch */}
          {!isRadial ? (
            <>
              {timingArch === 'ducati_layshaft_2belt' ? (
                <mesh position={[xTimingPri, 0, 0]} geometry={cadGeoms.layGearGeom}>
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
                </mesh>
              ) : timingArch === 'ims_3chain' ? (
                <mesh position={[xTimingPri, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
                </mesh>
              ) : timingArch === 'v_coyote_4chain' ||
                timingArch === 'v_rear_4chain' ||
                timingArch === 'sohc_v_dual_chain' ? (
                <>
                  <mesh position={[xTimingRear, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
                    <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
                  </mesh>
                  <mesh position={[xTimingFront, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
                    <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.22} />
                  </mesh>
                  <mesh
                    position={[(xTimingRear + xTimingFront) * 0.5, 0, 0]}
                    rotation={[0, 0, Math.PI / 2]}
                  >
                    <cylinderGeometry
                      args={[
                        rCrankSpr * 0.68,
                        rCrankSpr * 0.68,
                        Math.max(0.004, xTimingFront - xTimingRear - crankSprW),
                        20,
                      ]}
                    />
                    <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.24} />
                  </mesh>
                </>
              ) : (
                <mesh position={[xTimingRear, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
                </mesh>
              )}

              {feadArch === 'moto_internal' ? (
                /* Motorcycle Compact Direct-Drive Flywheel Magneto Cup at x = xBelt */
                <group position={[xBelt, 0, 0]}>
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry
                      args={[rCrankPulley * 0.68, rCrankPulley * 0.68, crankPulleyW * 0.72, 24]}
                    />
                    <meshStandardMaterial color="#334155" metalness={0.86} roughness={0.24} />
                  </mesh>
                  <mesh position={[-crankPulleyW * 0.25, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry
                      args={[rCrankPulley * 0.56, rCrankPulley * 0.56, crankPulleyW * 0.35, 20]}
                    />
                    <meshStandardMaterial color="#B45309" metalness={0.88} roughness={0.26} />
                  </mesh>
                  <mesh position={[crankPulleyW * 0.42, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rMainJournal * 0.42, rMainJournal * 0.42, 0.012, 6]} />
                    <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                  </mesh>
                </group>
              ) : (
                /* Automotive Harmonic Damper Pulley at x = xBelt (+ Stepped Front A/C Groove at x = xAcBelt on Dual-Belt V8/V6) */
                <>
                  <group position={[xBelt, 0, 0]}>
                    <mesh geometry={cadGeoms.crankPulleyGeom}>
                      <meshStandardMaterial color="#1E293B" metalness={0.72} roughness={0.32} />
                    </mesh>
                    <mesh position={[crankPulleyW * 0.28, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry
                        args={[rCrankPulley * 0.44, rCrankPulley * 0.44, crankPulleyW * 0.48, 24]}
                      />
                      <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.2} />
                    </mesh>
                    {feadArch !== 'v8_dual_belt' && (
                      <mesh position={[crankPulleyW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rMainJournal * 0.42, rMainJournal * 0.42, 0.012, 6]} />
                        <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                      </mesh>
                    )}
                    {[0, 1, 2, 3, 4, 5].map((bi) => {
                      const ba = (bi / 6) * Math.PI * 2;
                      return (
                        <mesh
                          key={bi}
                          position={[
                            crankPulleyW * 0.52,
                            Math.cos(ba) * rCrankPulley * 0.34,
                            Math.sin(ba) * rCrankPulley * 0.34,
                          ]}
                          rotation={[0, 0, Math.PI / 2]}
                        >
                          <cylinderGeometry args={[0.005, 0.005, 0.008, 6]} />
                          <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                        </mesh>
                      );
                    })}
                  </group>

                  {feadArch === 'v8_dual_belt' && (
                    <group position={[xAcBelt, 0, 0]}>
                      <mesh geometry={cadGeoms.acCrankGrooveGeom}>
                        <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.28} />
                      </mesh>
                      <mesh position={[crankPulleyW * 0.42, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rMainJournal * 0.44, rMainJournal * 0.44, 0.012, 6]} />
                        <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                      </mesh>
                    </group>
                  )}
                </>
              )}
            </>
          ) : (
            /* Aircraft Radial Nose Propeller Drive Shaft & Polished Aero Spinner Hub */
            <group position={[xBelt, 0, 0]}>
              <mesh rotation={[0, 0, -Math.PI / 2]}>
                <coneGeometry args={[rMainJournal * 1.45, rBore * 0.95, 24]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.16} />
              </mesh>
              <mesh position={[-0.035, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rMainJournal * 1.38, rMainJournal * 1.38, 0.025, 24]} />
                <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.26} />
              </mesh>
            </group>
          )}

          {/* Crankpins flanked by Forged Teardrop Counterweight Cheeks (Shared V-pins / Split Boxer / Radial Master) */}
          {pistonParams.layout === 'radial' ? (
            <group>
              <mesh position={[0, rCrank, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry
                  args={[rCrankPin * 0.68, rCrankPin * 0.68, rBore * 0.52, 18]}
                />
                <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.16} />
              </mesh>
              {[-rBore * 0.34, rBore * 0.34].map((wx) => (
                <mesh key={wx} position={[wx, 0, 0]} geometry={cadGeoms.webGeom}>
                  <meshStandardMaterial color="#475569" metalness={0.84} roughness={0.32} />
                </mesh>
              ))}
            </group>
          ) : pistonParams.layout === 'v_angle' ? (
            Array.from({ length: Math.max(1, Math.floor(kin.cylinders.length / 2)) }, (_, pi) => {
              const c0 = kin.cylinders[pi * 2];
              const c1 = kin.cylinders[pi * 2 + 1];
              if (!c0 || !c1) return null;
              const cxMid = ((c0.axialXMm + c1.axialXMm) * 0.5) * MM_TO_SCENE;
              const pinSpan = Math.abs(c1.axialXMm - c0.axialXMm) * MM_TO_SCENE + rBore * 0.32;
              const py = rCrank * Math.cos(c0.crankThrowRad);
              const pz = rCrank * Math.sin(c0.crankThrowRad);
              return (
                <group key={`vpair_${pi}`}>
                  <mesh position={[cxMid, py, pz]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry
                      args={[rCrankPin * 0.68, rCrankPin * 0.68, pinSpan, 18]}
                    />
                    <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.16} />
                  </mesh>
                  {[-rBore * 0.48, rBore * 0.48].map((wx) => (
                    <mesh
                      key={wx}
                      position={[cxMid + wx, 0, 0]}
                      rotation={[c0.crankThrowRad, 0, 0]}
                      geometry={cadGeoms.webGeom}
                    >
                      <meshStandardMaterial color="#475569" metalness={0.84} roughness={0.32} />
                    </mesh>
                  ))}
                </group>
              );
            })
          ) : pistonParams.layout === 'boxer' ? (
            Array.from({ length: Math.max(1, Math.floor(kin.cylinders.length / 2)) }, (_, pi) => {
              const c0 = kin.cylinders[pi * 2];
              const c1 = kin.cylinders[pi * 2 + 1];
              if (!c0 || !c1) return null;
              const cx0 = c0.axialXMm * MM_TO_SCENE;
              const cx1 = c1.axialXMm * MM_TO_SCENE;
              return (
                <group key={`boxpair_${pi}`}>
                  <mesh
                    position={[cx0, rCrank * Math.cos(c0.crankThrowRad), rCrank * Math.sin(c0.crankThrowRad)]}
                    rotation={[0, 0, Math.PI / 2]}
                  >
                    <cylinderGeometry
                      args={[rCrankPin * 0.68, rCrankPin * 0.68, rBore * 0.28, 18]}
                    />
                    <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.16} />
                  </mesh>
                  <mesh
                    position={[cx1, rCrank * Math.cos(c1.crankThrowRad), rCrank * Math.sin(c1.crankThrowRad)]}
                    rotation={[0, 0, Math.PI / 2]}
                  >
                    <cylinderGeometry
                      args={[rCrankPin * 0.68, rCrankPin * 0.68, rBore * 0.28, 18]}
                    />
                    <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.16} />
                  </mesh>
                  <mesh
                    position={[cx0 - rBore * 0.24, 0, 0]}
                    rotation={[c0.crankThrowRad, 0, 0]}
                    geometry={cadGeoms.webGeom}
                  >
                    <meshStandardMaterial color="#475569" metalness={0.84} roughness={0.32} />
                  </mesh>
                  <mesh position={[(cx0 + cx1) * 0.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rCrank * 0.85, rCrank * 0.85, rBore * 0.08, 18]} />
                    <meshStandardMaterial color="#475569" metalness={0.84} roughness={0.32} />
                  </mesh>
                  <mesh
                    position={[cx1 + rBore * 0.24, 0, 0]}
                    rotation={[c1.crankThrowRad, 0, 0]}
                    geometry={cadGeoms.webGeom}
                  >
                    <meshStandardMaterial color="#475569" metalness={0.84} roughness={0.32} />
                  </mesh>
                </group>
              );
            })
          ) : (
            kin.cylinders.map((c) => {
              const cx = c.axialXMm * MM_TO_SCENE;
              const py = rCrank * Math.cos(c.crankThrowRad);
              const pz = rCrank * Math.sin(c.crankThrowRad);
              return (
                <group key={c.index}>
                  <mesh position={[cx, py, pz]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry
                      args={[rCrankPin * 0.68, rCrankPin * 0.68, rBore * 0.38, 18]}
                    />
                    <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.16} />
                  </mesh>
                  {[-rBore * 0.25, rBore * 0.25].map((wx) => (
                    <mesh
                      key={wx}
                      position={[cx + wx, 0, 0]}
                      rotation={[c.crankThrowRad, 0, 0]}
                      geometry={cadGeoms.webGeom}
                    >
                      <meshStandardMaterial color="#475569" metalness={0.84} roughness={0.32} />
                    </mesh>
                  ))}
                </group>
              );
            })
          )}
        </group>
        {renderLabel('ice_crankshaft', [xFlywheel, -rBore * 1.65, 0])}
      </group>

      {/* 2. Forged 3-Ring Pistons, Wrist Pins & Tapered H-Beam Connecting Rods */}
      <group
        visible={pPistons.visible}
        ref={(el) => {
          partRefs.current.ice_pistons_rods = el;
        }}
        onClick={(e) => handleClick('ice_pistons_rods', e)}
      >
        {kin.cylinders.map((c, idx) => (
          <React.Fragment key={c.index}>
            <group
              ref={(el) => {
                pistonRefs.current[idx] = el;
              }}
            >
              <mesh position={[0, pistonCompH * 0.5, 0]}>
                <cylinderGeometry args={[rBore * 0.96, rBore * 0.96, pistonCompH, 28]} />
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#E2E8F0'}
                  metalness={0.88}
                  roughness={0.2}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
              <mesh position={[0, -pistonSkirtH * 0.5, 0]}>
                <cylinderGeometry args={[rBore * 0.91, rBore * 0.87, pistonSkirtH, 24]} />
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#CBD5E1'}
                  metalness={0.82}
                  roughness={0.26}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
              {[0.86, 0.68, 0.5].map((ryFrac, ri) => (
                <mesh
                  key={ri}
                  position={[0, pistonCompH * ryFrac, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                >
                  <torusGeometry args={[rBore * 0.965, 0.0024, 6, 28]} />
                  <meshStandardMaterial
                    color={ri === 2 ? '#B45309' : '#334155'}
                    metalness={0.92}
                    roughness={0.2}
                  />
                </mesh>
              ))}
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry
                  args={[rWristPin * 0.72, rWristPin * 0.72, rBore * 1.48, 16]}
                />
                <meshStandardMaterial color="#94A3B8" metalness={0.94} roughness={0.14} />
              </mesh>
            </group>

            <group
              ref={(el) => {
                rodRefs.current[idx] = el;
              }}
            >
              <mesh geometry={cadGeoms.rodBeamGeom}>
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#94A3B8'}
                  metalness={0.88}
                  roughness={0.24}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
              <mesh position={[0, lRod * 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rBore * 0.29, rBore * 0.29, rBore * 0.24, 16]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
              </mesh>
              <mesh position={[0, -lRod * 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rCrank * 0.5, rCrank * 0.5, rBore * 0.22, 20]} />
                <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.24} />
              </mesh>
              {[-rBore * 0.21, rBore * 0.21].map((bz) => (
                <mesh key={bz} position={[0, -lRod * 0.5, bz]}>
                  <cylinderGeometry args={[0.0045, 0.0045, rCrank * 0.68, 6]} />
                  <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.2} />
                </mesh>
              ))}
            </group>
          </React.Fragment>
        ))}
        {renderLabel('ice_pistons_rods', [blockMidX, headDist + 0.14, 0])}
      </group>

      {/* 3. Sculpted Crankcase Saddle, Stepped Oil Sump Pan, Pickup Strainer & Honed Liners */}
      <group
        visible={pBlock.visible}
        ref={(el) => {
          partRefs.current.ice_block = el;
        }}
        onClick={(e) => handleClick('ice_block', e)}
      >
        {isRadial ? (
          <group>
            {/* Central Cylindrical Radial Crankcase Barrel + Tapered Front Nose Reduction Case */}
            <mesh position={[blockMidX, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[cylBaseR * 0.94, cylBaseR * 0.94, rBore * 2.1, 28]} />
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#475569'}
                metalness={0.78}
                roughness={0.34}
                wireframe={pBlock.wireframe}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                depthWrite={pBlock.depthWrite}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
            <mesh position={[xTiming - 0.015, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rMainJournal * 1.9, cylBaseR * 0.9, 0.085, 24]} />
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#334155'}
                metalness={0.76}
                roughness={0.36}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                depthWrite={pBlock.depthWrite}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
          </group>
        ) : (
          <group position={[blockMidX, 0, 0]}>
            {/* Contoured Crankcase Saddle */}
            <mesh geometry={cadGeoms.crankcaseGeom}>
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#475569'}
                metalness={0.74}
                roughness={0.36}
                wireframe={pBlock.wireframe}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                depthWrite={pBlock.depthWrite}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
            {/* Timing-Chest Backing Plate strictly between Block & Primary Timing Plane (Front or Rear Cassette) */}
            <mesh
              position={[
                isRearTiming
                  ? (xBlockRear + (xTimingFront + crankSprW * 0.55)) * 0.5 - blockMidX
                  : (xBlockFront + (xTimingPri - crankSprW * 0.55)) * 0.5 - blockMidX,
                isBoxer ? 0 : deckDist * 0.22,
                0,
              ]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry
                args={[
                  rBore * 0.92,
                  rBore * 1.12,
                  isRearTiming
                    ? Math.max(0.012, xBlockRear - (xTimingFront + crankSprW * 0.55))
                    : Math.max(0.012, xTimingPri - crankSprW * 0.55 - xBlockFront),
                  20,
                ]}
              />
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#64748B'}
                metalness={0.76}
                roughness={0.35}
                wireframe={pBlock.wireframe}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                depthWrite={pBlock.depthWrite}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
            {/* Stepped Chamfered Oil Sump Pan */}
            <mesh geometry={cadGeoms.sumpPanGeom}>
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#1E293B'}
                metalness={0.64}
                roughness={0.42}
                wireframe={pBlock.wireframe}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                depthWrite={pBlock.depthWrite}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
            {/* Internal Oil Pickup Tube & Mesh Strainer */}
            <mesh geometry={cadGeoms.pickupTubeGeom}>
              <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.28} />
            </mesh>
            <mesh position={[-blockLen * 0.18, -cylBaseR * 0.52 - sumpDepth * 0.72, 0]}>
              <cylinderGeometry args={[rBore * 0.24, rBore * 0.16, rBore * 0.12, 16]} />
              <meshStandardMaterial color="#64748B" metalness={0.82} roughness={0.32} />
            </mesh>
            {/* Longitudinal Cylindrical Sump Cooling Ribs & Brass Drain Plug */}
            {[-0.55, -0.2, 0.2, 0.55].map((fz) => (
              <mesh
                key={fz}
                position={[-blockLen * 0.22, -cylBaseR * 0.53 - sumpDepth, fz * rBore]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <cylinderGeometry args={[0.0045, 0.0045, blockLen * 0.42, 8]} />
                <meshStandardMaterial color="#334155" metalness={0.76} roughness={0.34} />
              </mesh>
            ))}
            <mesh position={[-blockLen * 0.36, -cylBaseR * 0.53 - sumpDepth, 0]}>
              <cylinderGeometry args={[0.011, 0.011, 0.012, 6]} />
              <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
            </mesh>
          </group>
        )}

        {/* Honed Cylinder Liners, Water-Jacket Collars & Freeze Plugs */}
        {kin.cylinders.map((c) => {
          const uy = Math.cos(c.bankAngleRad);
          const uz = Math.sin(c.bankAngleRad);
          return (
            <group
              key={c.index}
              position={[c.axialXMm * MM_TO_SCENE, cylMidR * uy, cylMidR * uz]}
              rotation={[c.bankAngleRad, 0, 0]}
            >
              <mesh>
                <cylinderGeometry args={[cylOuterR, cylOuterR, cylActualLen, 28, 1, true]} />
                <meshStandardMaterial
                  color={pBlock.isSelected ? '#00D9FF' : '#94A3B8'}
                  metalness={0.82}
                  roughness={0.3}
                  side={THREE.DoubleSide}
                  wireframe={pBlock.wireframe}
                  transparent={pBlock.transparent}
                  opacity={pBlock.opacity}
                  depthWrite={pBlock.depthWrite}
                  clippingPlanes={pBlock.clippingPlanes}
                />
              </mesh>
              {isAirFinned ? (
                finOffsets.map((rf) => (
                  <mesh key={rf} position={[0, cylActualLen * rf, 0]}>
                    <cylinderGeometry
                      args={[finOuterR, finOuterR, Math.min(0.0038, cylActualLen * 0.045), 28]}
                    />
                    <meshStandardMaterial
                      color={pBlock.isSelected ? '#00D9FF' : '#94A3B8'}
                      metalness={0.8}
                      roughness={0.34}
                      transparent={pBlock.transparent}
                      opacity={pBlock.opacity}
                      depthWrite={pBlock.depthWrite}
                    />
                  </mesh>
                ))
              ) : (
                <>
                  {[-0.28, 0, 0.28].map((rf) => (
                    <mesh key={rf} position={[0, cylActualLen * rf, 0]} rotation={[Math.PI / 2, 0, 0]}>
                      <torusGeometry args={[cylOuterR * 1.04, 0.0045, 6, 28]} />
                      <meshStandardMaterial
                        color={pBlock.isSelected ? '#00D9FF' : '#64748B'}
                        metalness={0.78}
                        roughness={0.36}
                        transparent={pBlock.transparent}
                        opacity={pBlock.opacity}
                        depthWrite={pBlock.depthWrite}
                      />
                    </mesh>
                  ))}
                  {/* Brass Coolant Freeze Plugs on cylinder outer side */}
                  <mesh position={[0, 0, cylOuterR * 1.01]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[rBore * 0.19, rBore * 0.19, 0.006, 16]} />
                    <meshStandardMaterial
                      color="#B45309"
                      metalness={0.88}
                      roughness={0.26}
                      transparent={pBlock.transparent}
                      opacity={pBlock.opacity}
                      depthWrite={pBlock.depthWrite}
                    />
                  </mesh>
                </>
              )}
            </group>
          );
        })}
        {renderLabel('ice_block', [blockMidX, -rBore * 1.55, 0])}
      </group>

      {/* 4. Sculpted Pent-Roof Heads, MLS Gasket, 0.5x Cams, Valves, Spark Plugs & Pencil Coils */}
      <group
        ref={(el) => {
          partRefs.current.ice_heads = el;
        }}
        onClick={(e) => handleClick('ice_heads', e)}
      >
        {/* Per-Bank Continuous Sculpted Aluminum Head Casting */}
        {banks.map((b, bi) => {
          const uy = Math.cos(b.bankAngleRad);
          const uz = Math.sin(b.bankAngleRad);
          return (
            <group
              key={`head_${b.bankIndex}`}
              position={[b.midX, headDist * uy, headDist * uz]}
              rotation={[b.bankAngleRad, 0, 0]}
            >
              <mesh visible={pHeads.visible} geometry={cadGeoms.headGeoms[bi]}>
                <meshStandardMaterial
                  color={pHeads.isSelected ? '#00D9FF' : '#B4BECA'}
                  metalness={0.82}
                  roughness={0.26}
                  wireframe={pHeads.wireframe}
                  transparent={pHeads.transparent}
                  opacity={pHeads.opacity}
                  depthWrite={pHeads.depthWrite}
                  clippingPlanes={pHeads.clippingPlanes}
                />
              </mesh>
            </group>
          );
        })}

        {/* Per-Cylinder Copper MLS Fire Rings, Spark Plugs / Diesel Injectors, Valves, Pivots & Rocker Arms */}
        {kin.cylinders.map((c, idx) => {
          const uy = Math.cos(c.bankAngleRad);
          const uz = Math.sin(c.bankAngleRad);
          const zS = isVOrBoxer && c.bankIndex === 1 ? -1 : 1;
          const hlaHeight = Math.max(0.018, yPivotLocal - headCastingH * 0.2);
          const hlaBaseY = yPivotLocal - hlaHeight;
          const glowPlugX = isOhvValley ? 0 : exCount === 2 ? 0 : rBore * 0.44;
          const glowPlugZ = isOhvValley ? zS * rBore * 0.62 : -zS * rBore * 0.64;
          const glowPlugTilt = isOhvValley ? zS * 0.52 : -zS * 0.52;
          return (
            <group
              key={c.index}
              position={[c.axialXMm * MM_TO_SCENE, headDist * uy, headDist * uz]}
              rotation={[c.bankAngleRad, 0, 0]}
            >
              {/* Copper Head Gasket Fire Ring at deck seam */}
              <mesh
                position={[0, -headCastingH * 0.5, 0]}
                rotation={[Math.PI / 2, 0, 0]}
              >
                <torusGeometry args={[rBore * 1.01, 0.0032, 6, 28]} />
                <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.24} />
              </mesh>

              {isDiesel ? (
                <>
                  {/* Central Machined Common-Rail Piezo/Solenoid Diesel Fuel Injector */}
                  <group
                    position={[0, dieselInjBaseY, zS * rBore * dieselInjZFactor]}
                    rotation={[zS * dieselInjTiltFactor, 0, 0]}
                  >
                    {/* Hardened Nozzle Tip penetrating combustion roof */}
                    <mesh position={[0, -headCastingH * 0.46, 0]}>
                      <cylinderGeometry args={[rInjector * 0.38, rInjector * 0.26, headCastingH * 0.42, 14]} />
                      <meshStandardMaterial color="#334155" metalness={0.9} roughness={0.22} />
                    </mesh>
                    {/* Copper Injector Crush Washer */}
                    <mesh position={[0, -headCastingH * 0.28, 0]}>
                      <cylinderGeometry args={[rInjector * 0.52, rInjector * 0.52, 0.003, 14]} />
                      <meshStandardMaterial color="#D97706" metalness={0.92} roughness={0.2} />
                    </mesh>
                    {/* Machined Stainless Injector Barrel & Clamp Sleeve */}
                    <mesh position={[0, dieselInjBarrelY, 0]}>
                      <cylinderGeometry args={[rInjector * 0.86, rInjector * 0.68, dieselInjBarrelH, 16]} />
                      <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
                    </mesh>
                    {/* Piezo / Solenoid Actuator Cap + Brass HP Fuel Inlet Nipple */}
                    <mesh position={[0, dieselInjCapY, 0]}>
                      <cylinderGeometry args={[rInjector, rInjector * 0.92, 0.022, 16]} />
                      <meshStandardMaterial color="#0F172A" metalness={0.42} roughness={0.44} />
                    </mesh>
                    <mesh position={[0, dieselInjNippleY, zS * rInjector * 0.95]} rotation={[Math.PI / 2, 0, 0]}>
                      <cylinderGeometry args={[rInjector * 0.28, rInjector * 0.28, rInjector * 0.85, 10]} />
                      <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
                    </mesh>
                  </group>

                  {/* Angled Metallic Diesel Glow Plug (Clear of Valves & Springs) */}
                  <group position={[glowPlugX, headCastingH * 0.14, glowPlugZ]} rotation={[glowPlugTilt, 0, 0]}>
                    <mesh position={[0, -0.014, 0]}>
                      <cylinderGeometry args={[rBore * 0.032, rBore * 0.022, 0.022, 10]} />
                      <meshStandardMaterial color="#F59E0B" emissive="#B45309" emissiveIntensity={0.25} metalness={0.7} roughness={0.3} />
                    </mesh>
                    <mesh>
                      <cylinderGeometry args={[rBore * 0.068, rBore * 0.068, 0.018, 6]} />
                      <meshStandardMaterial color="#94A3B8" metalness={0.92} roughness={0.18} />
                    </mesh>
                    <mesh position={[0, 0.018, 0]}>
                      <cylinderGeometry args={[rBore * 0.036, rBore * 0.044, 0.022, 10]} />
                      <meshStandardMaterial color="#D97706" metalness={0.88} roughness={0.22} />
                    </mesh>
                  </group>
                </>
              ) : (
                /* Ceramic Insulator Spark Plug (Central on DOHC, Angled Shoulder on SOHC/OHV) */
                <group
                  position={[
                    0,
                    isOhvValley
                      ? headCastingH * 0.22
                      : isSohc
                        ? headCastingH * 0.34
                        : headCastingH * 0.45,
                    isOhvValley
                      ? -zS * rBore * 0.66
                      : isSohc
                        ? -zS * rBore * 0.6
                        : 0,
                  ]}
                  rotation={[
                    isOhvValley ? -zS * 0.58 : isSohc ? -zS * 0.32 : 0,
                    0,
                    0,
                  ]}
                >
                  <mesh>
                    <cylinderGeometry args={[rBore * 0.09, rBore * 0.09, 0.022, 6]} />
                    <meshStandardMaterial color="#94A3B8" metalness={0.92} roughness={0.18} />
                  </mesh>
                  <mesh position={[0, 0.024, 0]}>
                    <cylinderGeometry args={[rBore * 0.068, rBore * 0.075, 0.032, 12]} />
                    <meshStandardMaterial color="#F8FAFC" metalness={0.1} roughness={0.35} />
                  </mesh>
                </group>
              )}

              {/* Intake Valves + Helical Springs + Titanium Retainers */}
              <group
                position={[
                  inGroupX,
                  ySeatLocal,
                  isOhvValley ? -zS * zSeatInAbs : zS * zSeatInAbs,
                ]}
                rotation={[isOhvValley ? -zS * valveHalfRad : zS * valveHalfRad, 0, 0]}
              >
                <group
                  ref={(el) => {
                    intakeValveRefs.current[idx] = el;
                  }}
                >
                  {inXOffsets.map((vx) => (
                    <group key={vx} position={[vx, 0, 0]}>
                      <mesh position={[0, valveLen * 0.5, 0]}>
                        <cylinderGeometry args={[rBore * 0.036, rBore * 0.036, valveLen, 8]} />
                        <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                      </mesh>
                      <mesh position={[0, valveLen - 0.006, 0]}>
                        <cylinderGeometry args={[retainerR, retainerR * 0.76, 0.008, 14]} />
                        <meshStandardMaterial color="#0284C7" metalness={0.86} roughness={0.22} />
                      </mesh>
                      {isDohcDirectBucket && (
                        <group position={[0, valveLen + bucketH * 0.05, 0]}>
                          <mesh>
                            <cylinderGeometry args={[bucketR, bucketR, bucketH * 0.78, 18]} />
                            <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.2} />
                          </mesh>
                          <mesh position={[0, bucketH * 0.36, 0]}>
                            <cylinderGeometry args={[bucketR * 0.94, bucketR * 0.94, bucketH * 0.1, 18]} />
                            <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                          </mesh>
                        </group>
                      )}
                      <mesh position={[0, 0.004, 0]}>
                        <cylinderGeometry args={[rValveIn * 0.28, rValveIn, 0.007, 16]} />
                        <meshStandardMaterial color="#38BDF8" metalness={0.86} roughness={0.2} />
                      </mesh>
                    </group>
                  ))}
                </group>
                <group
                  ref={(el) => {
                    intakeSpringRefs.current[idx] = el;
                  }}
                  position={[0, springSeatOffsetY, 0]}
                >
                  {inXOffsets.map((vx) => (
                    <mesh key={vx} position={[vx, 0, 0]} geometry={cadGeoms.springGeom}>
                      <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                    </mesh>
                  ))}
                </group>
              </group>

              {/* Exhaust Valves + Helical Springs + Titanium Retainers */}
              <group
                position={[
                  exGroupX,
                  ySeatLocal,
                  -zS * zSeatExAbs,
                ]}
                rotation={[-zS * valveHalfRad, 0, 0]}
              >
                <group
                  ref={(el) => {
                    exhaustValveRefs.current[idx] = el;
                  }}
                >
                  {exXOffsets.map((vx) => (
                    <group key={vx} position={[vx, 0, 0]}>
                      <mesh position={[0, valveLen * 0.5, 0]}>
                        <cylinderGeometry args={[rBore * 0.036, rBore * 0.036, valveLen, 8]} />
                        <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                      </mesh>
                      <mesh position={[0, valveLen - 0.006, 0]}>
                        <cylinderGeometry args={[retainerR, retainerR * 0.76, 0.008, 14]} />
                        <meshStandardMaterial color="#EA580C" metalness={0.86} roughness={0.22} />
                      </mesh>
                      {isDohcDirectBucket && (
                        <group position={[0, valveLen + bucketH * 0.05, 0]}>
                          <mesh>
                            <cylinderGeometry args={[bucketR, bucketR, bucketH * 0.78, 18]} />
                            <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.2} />
                          </mesh>
                          <mesh position={[0, bucketH * 0.36, 0]}>
                            <cylinderGeometry args={[bucketR * 0.94, bucketR * 0.94, bucketH * 0.1, 18]} />
                            <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                          </mesh>
                        </group>
                      )}
                      <mesh position={[0, 0.004, 0]}>
                        <cylinderGeometry args={[rValveEx * 0.28, rValveEx, 0.007, 16]} />
                        <meshStandardMaterial color="#FB923C" metalness={0.86} roughness={0.22} />
                      </mesh>
                    </group>
                  ))}
                </group>
                <group
                  ref={(el) => {
                    exhaustSpringRefs.current[idx] = el;
                  }}
                  position={[0, springSeatOffsetY, 0]}
                >
                  {exXOffsets.map((vx) => (
                    <mesh key={vx} position={[vx, 0, 0]} geometry={cadGeoms.springGeom}>
                      <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                    </mesh>
                  ))}
                </group>
              </group>

              {/* Architecture-Specific Rocker Pedestals & Rocker Arms (DOHC Finger / SOHC Y-Fork / OHV Pedestal) */}
              {isDohc && !isDohcDirectBucket && (
                <>
                  {[
                    {
                      dirSign: zS,
                      zPivot: zPivotInAbs,
                      rLCam: rockerLCamIn,
                      rGeom: cadGeoms.inRockerArmGeom,
                      rockerRef: intakeRockerRefs,
                      xOffs: inXOffsets,
                      tag: 'in',
                    },
                    {
                      dirSign: -zS,
                      zPivot: zPivotExAbs,
                      rLCam: rockerLCamEx,
                      rGeom: cadGeoms.exRockerArmGeom,
                      rockerRef: exhaustRockerRefs,
                      xOffs: exXOffsets,
                      tag: 'ex',
                    },
                  ].map(({ dirSign, zPivot, rLCam, rGeom, rockerRef, xOffs, tag }) => (
                    <React.Fragment key={tag}>
                      {xOffs.map((vx) => (
                        <group
                          key={`hla_${tag}_${vx}`}
                          position={[vx, hlaBaseY + hlaHeight * 0.5, dirSign * zPivot]}
                        >
                          <mesh>
                            <cylinderGeometry args={[rRoller * 0.46, rRoller * 0.58, hlaHeight, 12]} />
                            <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.28} />
                          </mesh>
                          <mesh position={[0, hlaHeight * 0.5, 0]}>
                            <sphereGeometry args={[rRoller * 0.42, 12, 10]} />
                            <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                          </mesh>
                        </group>
                      ))}
                      <group
                        position={[0, yPivotLocal, dirSign * zPivot]}
                        rotation={[0, dirSign > 0 ? 0 : Math.PI, 0]}
                      >
                        <group
                          ref={(el) => {
                            rockerRef.current[idx] = el;
                          }}
                        >
                          {xOffs.map((vx) => (
                            <group key={`rkr_${tag}_${vx}`} position={[vx, 0, 0]}>
                              <mesh geometry={rGeom}>
                                <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                              </mesh>
                              <mesh position={[0, 0, -rLCam]} rotation={[0, 0, Math.PI / 2]}>
                                <cylinderGeometry args={[rRoller, rRoller, rBore * 0.14, 18]} />
                                <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                              </mesh>
                              <mesh position={[0, 0, -rLCam]} rotation={[0, 0, Math.PI / 2]}>
                                <cylinderGeometry args={[rRoller * 0.4, rRoller * 0.4, rBore * 0.19, 10]} />
                                <meshStandardMaterial color="#D97706" metalness={0.88} roughness={0.22} />
                              </mesh>
                            </group>
                          ))}
                        </group>
                      </group>
                    </React.Fragment>
                  ))}
                </>
              )}

              {isSohc && (
                <>
                  {[
                    {
                      dirSign: zS,
                      lobeX: -sohcLobeOffsetX,
                      groupX: inGroupX,
                      xOffs: inXOffsets,
                      zPivot: zSohcPivotIn,
                      lCam: sohcLCamIn,
                      lValve: sohcLValveIn,
                      rGeom: cadGeoms.inRockerArmGeom,
                      forkGeoms: zS > 0 ? cadGeoms.sohcInForkGeomsPos : cadGeoms.sohcInForkGeomsNeg,
                      rockerRef: intakeRockerRefs,
                      tag: 'in',
                    },
                    {
                      dirSign: -zS,
                      lobeX: sohcLobeOffsetX,
                      groupX: exGroupX,
                      xOffs: exXOffsets,
                      zPivot: zSohcPivotEx,
                      lCam: sohcLCamEx,
                      lValve: sohcLValveEx,
                      rGeom: cadGeoms.exRockerArmGeom,
                      forkGeoms: -zS > 0 ? cadGeoms.sohcExForkGeomsPos : cadGeoms.sohcExForkGeomsNeg,
                      rockerRef: exhaustRockerRefs,
                      tag: 'ex',
                    },
                  ].map(({ dirSign, lobeX, groupX, xOffs, zPivot, lCam, lValve, rGeom, forkGeoms, rockerRef, tag }) => {
                    const localValveXs = xOffs.map((vx) => (dirSign > 0 ? -1 : 1) * (groupX + vx - lobeX));
                    const bridgeSpan =
                      localValveXs.length === 2 ? Math.abs(localValveXs[1] - localValveXs[0]) : 0;
                    const bridgeMidX =
                      localValveXs.length === 2 ? (localValveXs[0] + localValveXs[1]) * 0.5 : 0;
                    return (
                      <React.Fragment key={tag}>
                        <group position={[lobeX, hlaBaseY + hlaHeight * 0.5, dirSign * zPivot]}>
                          <mesh>
                            <cylinderGeometry args={[rRoller * 0.5, rRoller * 0.62, hlaHeight, 12]} />
                            <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.28} />
                          </mesh>
                          <mesh rotation={[0, 0, Math.PI / 2]} position={[0, hlaHeight * 0.5, 0]}>
                            <cylinderGeometry args={[rRoller * 0.38, rRoller * 0.38, rBore * 0.24, 12]} />
                            <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                          </mesh>
                        </group>
                        <group
                          position={[lobeX, yPivotLocal, dirSign * zPivot]}
                          rotation={[0, dirSign > 0 ? Math.PI : 0, 0]}
                        >
                          <group
                            ref={(el) => {
                              rockerRef.current[idx] = el;
                            }}
                          >
                            <mesh geometry={rGeom}>
                              <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                            </mesh>
                            {forkGeoms.map((fg, fi) => (
                              <mesh key={`fork_${tag}_${fi}`} geometry={fg}>
                                <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
                              </mesh>
                            ))}
                            {localValveXs.length === 2 && (
                              <mesh
                                position={[bridgeMidX, rRoller * 0.28, -lValve]}
                                rotation={[0, 0, Math.PI / 2]}
                              >
                                <cylinderGeometry args={[rBore * 0.042, rBore * 0.042, bridgeSpan, 10]} />
                                <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
                              </mesh>
                            )}
                            {(forkGeoms.length > 0 ? localValveXs : []).map((lvx, ti) => (
                              <group key={`tapp_${tag}_${ti}`} position={[lvx, rRoller * 0.22, -lValve]}>
                                <mesh>
                                  <cylinderGeometry args={[rBore * 0.058, rBore * 0.058, rRoller * 0.44, 10]} />
                                  <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.24} />
                                </mesh>
                                <mesh position={[0, rRoller * 0.26, 0]}>
                                  <cylinderGeometry args={[rBore * 0.042, rBore * 0.042, 0.008, 6]} />
                                  <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.2} />
                                </mesh>
                              </group>
                            ))}
                            <mesh position={[0, 0, lCam]} rotation={[0, 0, Math.PI / 2]}>
                              <cylinderGeometry args={[rRoller, rRoller, rBore * 0.13, 18]} />
                              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                            </mesh>
                            <mesh position={[0, 0, lCam]} rotation={[0, 0, Math.PI / 2]}>
                              <cylinderGeometry args={[rRoller * 0.4, rRoller * 0.4, rBore * 0.18, 10]} />
                              <meshStandardMaterial color="#38BDF8" metalness={0.88} roughness={0.22} />
                            </mesh>
                          </group>
                        </group>
                      </React.Fragment>
                    );
                  })}
                </>
              )}

              {isOhvValley && (
                <>
                  {/* Central OHV Rocker Shaft Pedestal + Dual See-Saw / Forked Rockers */}
                  <mesh position={[0, hlaBaseY + hlaHeight * 0.5, 0]}>
                    <cylinderGeometry args={[rOhvPedestal * 0.88, rOhvPedestal, hlaHeight, 12]} />
                    <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.28} />
                  </mesh>
                  <mesh position={[0, yPivotLocal, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rRoller * 0.38, rRoller * 0.38, rBore * 0.74, 12]} />
                    <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
                  </mesh>
                  {[
                    {
                      vx: ohvInLobeX,
                      groupX: inGroupX,
                      xOffs: inXOffsets,
                      rotY: zS > 0 ? 0 : Math.PI,
                      rotYSign: (zS > 0 ? 1 : -1) as 1 | -1,
                      lInner: ohvLInnerIn,
                      lValve: ohvLValveIn,
                      rGeom: cadGeoms.inRockerArmGeom,
                      forkGeoms: zS > 0 ? cadGeoms.ohvInForkGeomsPos : cadGeoms.ohvInForkGeomsNeg,
                      rockerRef: intakeRockerRefs,
                      tag: 'in',
                    },
                    {
                      vx: ohvExLobeX,
                      groupX: exGroupX,
                      xOffs: exXOffsets,
                      rotY: zS > 0 ? 0 : Math.PI,
                      rotYSign: (zS > 0 ? 1 : -1) as 1 | -1,
                      lInner: ohvLInnerEx,
                      lValve: ohvLValveEx,
                      rGeom: cadGeoms.exRockerArmGeom,
                      forkGeoms: zS > 0 ? cadGeoms.ohvExForkGeomsPos : cadGeoms.ohvExForkGeomsNeg,
                      rockerRef: exhaustRockerRefs,
                      tag: 'ex',
                    },
                  ].map(({ vx, groupX, xOffs, rotY, rotYSign, lInner, lValve, rGeom, forkGeoms, rockerRef, tag }) => {
                    const localValveXs = xOffs.map((off) => rotYSign * (groupX + off - vx));
                    const bridgeSpan =
                      localValveXs.length === 2 ? Math.abs(localValveXs[1] - localValveXs[0]) : 0;
                    const bridgeMidX =
                      localValveXs.length === 2 ? (localValveXs[0] + localValveXs[1]) * 0.5 : 0;
                    return (
                      <group key={tag} position={[vx, yPivotLocal, 0]} rotation={[0, rotY, 0]}>
                        <group
                          ref={(el) => {
                            rockerRef.current[idx] = el;
                          }}
                        >
                          <mesh geometry={rGeom}>
                            <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                          </mesh>
                          {forkGeoms.map((fg, fi) => (
                            <mesh key={`ohv_fork_${tag}_${fi}`} geometry={fg}>
                              <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
                            </mesh>
                          ))}
                          {localValveXs.length === 2 && (
                            <mesh
                              position={[bridgeMidX, rRoller * 0.28, -lValve]}
                              rotation={[0, 0, Math.PI / 2]}
                            >
                              <cylinderGeometry args={[rBore * 0.042, rBore * 0.042, bridgeSpan, 10]} />
                              <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
                            </mesh>
                          )}
                          {(forkGeoms.length > 0 ? localValveXs : []).map((lvx, ti) => (
                            <group key={`ohv_tapp_${tag}_${ti}`} position={[lvx, rRoller * 0.22, -lValve]}>
                              <mesh>
                                <cylinderGeometry args={[rBore * 0.058, rBore * 0.058, rRoller * 0.44, 10]} />
                                <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.24} />
                              </mesh>
                              <mesh position={[0, rRoller * 0.26, 0]}>
                                <cylinderGeometry args={[rBore * 0.042, rBore * 0.042, 0.008, 6]} />
                                <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.2} />
                              </mesh>
                            </group>
                          ))}
                          <mesh position={[0, 0, lInner]}>
                            <sphereGeometry args={[rRoller * 0.36, 10, 8]} />
                            <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.2} />
                          </mesh>
                        </group>
                      </group>
                    );
                  })}
                </>
              )}
            </group>
          );
        })}

        {/* Per-Bank 0.5x Camshafts (DOHC / SOHC / OHV Cam-in-Block) OR Radial OHV Pushrods & Rockers */}
        {isRadial
          ? kin.cylinders.map((c, rIdx) => {
              const uy = Math.cos(c.bankAngleRad);
              const uz = Math.sin(c.bankAngleRad);
              const wy = -uz;
              const wz = uy;
              const tubeTopR = headDist + yPivotLocal;
              const tubeBotR = cylBaseR * 0.72;
              const tubeMidR = (tubeBotR + tubeTopR) * 0.5;
              const tubeLen = Math.max(0.05, tubeTopR - tubeBotR);
              return (
                <group key={`rad_ohv_${c.index}`}>
                  {/* Cast Aluminum Hemispherical OHV Rocker Cover */}
                  <group
                    visible={pHeads.visible}
                    position={[0, (headDist + yPivotLocal + coverHeight * 0.45) * uy, (headDist + yPivotLocal + coverHeight * 0.45) * uz]}
                    rotation={[c.bankAngleRad, 0, 0]}
                  >
                    <mesh>
                      <cylinderGeometry args={[rBore * 0.62, rBore * 0.78, coverHeight * 1.18, 16]} />
                      <meshStandardMaterial
                        color={pHeads.isSelected ? '#00D9FF' : '#B91C1C'}
                        metalness={0.48}
                        roughness={0.28}
                        transparent={pHeads.transparent}
                        opacity={pHeads.opacity}
                        depthWrite={pHeads.depthWrite}
                        clippingPlanes={pHeads.clippingPlanes}
                      />
                    </mesh>
                  </group>
                  {/* Pair of Chrome OHV Pushrod Tubes from Nose Cam Ring to OHV Rocker Arms */}
                  {[-zTipAbs, zTipAbs].map((tz, ti) => (
                    <group key={ti}>
                      <mesh
                        position={[
                          xTiming * 0.25,
                          tubeMidR * uy + tz * wy,
                          tubeMidR * uz + tz * wz,
                        ]}
                        rotation={[c.bankAngleRad, 0, 0]}
                      >
                        <cylinderGeometry args={[rBore * 0.05, rBore * 0.05, tubeLen, 10]} />
                        <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                      </mesh>
                    </group>
                  ))}
                  {/* OHV Rocker Shaft Pedestals & Pivoting Rocker Arms bridging pushrod -> valve tips inside each Radial Head */}
                  <group
                    position={[0, (headDist + yPivotLocal) * uy, (headDist + yPivotLocal) * uz]}
                    rotation={[c.bankAngleRad, 0, 0]}
                  >
                    <group
                      position={[xTiming * 0.125, rRoller * 0.35, zTipAbs]}
                      ref={(el) => {
                        intakeRockerRefs.current[rIdx] = el;
                      }}
                    >
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rBore * 0.065, rBore * 0.065, Math.abs(xTiming * 0.3) + rBore * 0.1, 10]} />
                        <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                      </mesh>
                    </group>
                    <group
                      position={[xTiming * 0.125, rRoller * 0.35, -zTipAbs]}
                      ref={(el) => {
                        exhaustRockerRefs.current[rIdx] = el;
                      }}
                    >
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rBore * 0.065, rBore * 0.065, Math.abs(xTiming * 0.3) + rBore * 0.1, 10]} />
                        <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                      </mesh>
                    </group>
                  </group>
                </group>
              );
            })
          : isOhvValley
            ? (() => {
                const minCylX = kin.cylinders.reduce((acc, c) => Math.min(acc, c.axialXMm * MM_TO_SCENE), 0);
                const camStartX = minCylX - rBore * 0.62;
                const camLenX = Math.max(rBore * 1.2, xTimingRear - camStartX);
                const camMidX = (camStartX + xTimingRear) * 0.5;
                return (
                  <group>
                    {/* Central 0.5x Cam-in-Block (V-Valley / Crankcase) + Single 40T Timing Sprocket */}
                    <group ref={ohvValleyCamRef} position={[camMidX, yOhvCam, 0]}>
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rCamJournal * 0.92, rCamJournal * 0.92, camLenX, 14]} />
                        <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                      </mesh>
                      {kin.cylinders.map((c) => {
                        const lx = c.axialXMm * MM_TO_SCENE - camMidX;
                        const inAng = c.bankAngleRad - (((c.firingPhaseDeg + inPeakOffsetDeg) * 0.5) * Math.PI) / 180;
                        const exAng = c.bankAngleRad - (((c.firingPhaseDeg + exPeakOffsetDeg) * 0.5) * Math.PI) / 180;
                        return (
                          <React.Fragment key={`ohv_lobe_${c.index}`}>
                            <mesh
                              position={[lx + ohvInLobeX, 0, 0]}
                              rotation={[inAng, 0, 0]}
                              geometry={cadGeoms.camLobeGeom}
                            >
                              <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                            </mesh>
                            <mesh
                              position={[lx + ohvExLobeX, 0, 0]}
                              rotation={[exAng, 0, 0]}
                              geometry={cadGeoms.exCamLobeGeom}
                            >
                              <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                            </mesh>
                          </React.Fragment>
                        );
                      })}
                      <group position={[xTimingRear - camMidX, 0, 0]}>
                        <mesh geometry={cadGeoms.camSprocketGeom}>
                          <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                        </mesh>
                        <mesh position={[camSprW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[rCamJournal * 0.88, rCamJournal * 0.88, 0.01, 6]} />
                          <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                        </mesh>
                        <mesh position={[camSprW * 0.56, rCamSpr * 0.78, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[0.0042, 0.0042, 0.006, 10]} />
                          <meshStandardMaterial color="#F97316" metalness={0.5} roughness={0.3} />
                        </mesh>
                      </group>
                    </group>

                    {/* Hydraulic Roller Lifters & 2x/Cyl Reciprocating Chrome Pushrods from Valley Cam to Overhead Rockers */}
                    {kin.cylinders.map((c, cIdx) => {
                      const cx = c.axialXMm * MM_TO_SCENE;
                      const uy = Math.cos(c.bankAngleRad);
                      const uz = Math.sin(c.bankAngleRad);
                      const zS = isVOrBoxer && c.bankIndex === 1 ? -1 : 1;
                      const yL = headDist + yPivotLocal;
                      const prItems = [
                        {
                          vx: ohvInLobeX,
                          zL: zS * ohvLInnerIn,
                          pi: 0,
                        },
                        {
                          vx: ohvExLobeX,
                          zL: zS * ohvLInnerEx,
                          pi: 1,
                        },
                      ];
                      return prItems.map(({ vx, zL, pi }) => {
                        const cupY = yL * uy - zL * uz;
                        const cupZ = yL * uz + zL * uy;
                        const liftY = yOhvCam + rCamBase * 0.88;
                        const liftZ = Math.sin(c.bankAngleRad) * rCamBase * 0.55;
                        const prMidY = (liftY + cupY) * 0.5;
                        const prMidZ = (liftZ + cupZ) * 0.5;
                        const prDir = new THREE.Vector3(0, cupY - liftY, cupZ - liftZ);
                        const prLen = Math.max(0.05, prDir.length());
                        const prQuat = new THREE.Quaternion().setFromUnitVectors(
                          new THREE.Vector3(0, 1, 0),
                          prDir.clone().normalize()
                        );
                        return (
                        <group
                          key={`pr_${c.index}_${pi}`}
                          position={[cx + vx, prMidY, prMidZ]}
                          quaternion={prQuat}
                        >
                          <mesh position={[0, -prLen * 0.44, 0]}>
                            <cylinderGeometry args={[rCamBase * 0.34, rCamBase * 0.34, prLen * 0.16, 10]} />
                            <meshStandardMaterial color="#475569" metalness={0.84} roughness={0.28} />
                          </mesh>
                          <group
                            ref={(el) => {
                              if (pi === 0) intakePushrodRefs.current[cIdx] = el;
                              else exhaustPushrodRefs.current[cIdx] = el;
                            }}
                          >
                            <mesh>
                              <cylinderGeometry args={[rBore * 0.036, rBore * 0.036, prLen * 0.96, 10]} />
                              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                            </mesh>
                          </group>
                        </group>
                        );
                      });
                    })}

                    {/* Narrow Finned Cast-Aluminum OHV Rocker Covers + Oil Cap */}
                    {banks.map((b, bi) => {
                      const uy = Math.cos(b.bankAngleRad);
                      const uz = Math.sin(b.bankAngleRad);
                      const coverLenX = b.maxX - b.minX + rBore * 1.48;
                      return (
                        <group
                          key={`ohv_cov_${b.bankIndex}`}
                          visible={pHeads.visible}
                          position={[
                            b.midX,
                            (headDist + coverBaseHeadY) * uy,
                            (headDist + coverBaseHeadY) * uz,
                          ]}
                          rotation={[b.bankAngleRad, 0, 0]}
                        >
                          <mesh geometry={cadGeoms.coverGeoms[bi]}>
                            <meshStandardMaterial
                              color={pHeads.isSelected ? '#00D9FF' : '#C2410C'}
                              metalness={0.5}
                              roughness={0.28}
                              wireframe={pHeads.wireframe}
                              transparent={pHeads.transparent}
                              opacity={pHeads.opacity}
                              depthWrite={pHeads.depthWrite}
                              clippingPlanes={pHeads.clippingPlanes}
                            />
                          </mesh>
                          {bi === 0 && (
                            <mesh position={[-coverLenX * 0.28, coverHeight + 0.005, 0]}>
                              <cylinderGeometry args={[rBore * 0.18, rBore * 0.2, 0.012, 14]} />
                              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                            </mesh>
                          )}
                        </group>
                      );
                    })}
                  </group>
                );
              })()
            : isSohc
              ? banks.map((b, bi) => {
                  const uy = Math.cos(b.bankAngleRad);
                  const uz = Math.sin(b.bankAngleRad);
                  const bRearX = b.minX - rBore * 0.68;
                  const endX =
                    timingArch === 'sohc_v_dual_chain' && b.bankIndex === 1
                      ? xTimingFront
                      : xTimingRear;
                  const camLenX = Math.max(rBore * 1.2, endX - bRearX);
                  const camMidX = (bRearX + endX) * 0.5;
                  const coverLenX = b.maxX - b.minX + rBore * 1.48;
                  const zS = isVOrBoxer && b.bankIndex === 1 ? -1 : 1;
                  return (
                    <React.Fragment key={b.bankIndex}>
                      <group
                        position={[0, sohcCamDeckDist * uy, sohcCamDeckDist * uz]}
                        rotation={[b.bankAngleRad, 0, 0]}
                      >
                        {/* Single Central Overhead Camshaft (z = 0, paired Intake + Exhaust lobes, 1x 40T Sprocket) */}
                        <group
                          ref={(el) => {
                            bankCamInRefs.current[bi] = el;
                          }}
                          position={[camMidX, 0, 0]}
                        >
                          <mesh rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[rCamJournal * 0.9, rCamJournal * 0.9, camLenX, 14]} />
                            <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                          </mesh>
                          {b.cylinders.map((c) => {
                            const lx = c.axialXMm * MM_TO_SCENE - camMidX;
                            const inAng = -(((c.firingPhaseDeg + inPeakOffsetDeg) * 0.5) * Math.PI) / 180;
                            const exAng = -(((c.firingPhaseDeg + exPeakOffsetDeg) * 0.5) * Math.PI) / 180;
                            return (
                              <React.Fragment key={`sohc_lobe_${c.index}`}>
                                <mesh
                                  position={[lx - sohcLobeOffsetX, 0, 0]}
                                  rotation={[inAng, 0, 0]}
                                  geometry={cadGeoms.camLobeGeom}
                                >
                                  <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                                </mesh>
                                <mesh
                                  position={[lx + sohcLobeOffsetX, 0, 0]}
                                  rotation={[exAng, 0, 0]}
                                  geometry={cadGeoms.exCamLobeGeom}
                                >
                                  <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                                </mesh>
                              </React.Fragment>
                            );
                          })}
                          <group position={[endX - camMidX, 0, 0]}>
                            <mesh geometry={cadGeoms.camSprocketGeom}>
                              <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                            </mesh>
                            <mesh position={[camSprW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                              <cylinderGeometry args={[rCamJournal * 0.86, rCamJournal * 0.86, 0.01, 6]} />
                              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                            </mesh>
                            <mesh position={[camSprW * 0.56, rCamSpr * 0.8, 0]} rotation={[0, 0, Math.PI / 2]}>
                              <cylinderGeometry args={[0.0042, 0.0042, 0.006, 10]} />
                              <meshStandardMaterial color="#38BDF8" metalness={0.5} roughness={0.3} />
                            </mesh>
                          </group>
                        </group>

                        {/* SOHC Cam Bearing Saddle Towers at Inter-Cylinder Bulkheads & End Walls */}
                        {(() => {
                          const sortedC = [...b.cylinders].sort((a, d) => a.axialXMm - d.axialXMm);
                          const endWallOff = Math.min(rBore * 0.58, borePitchScene * 0.44);
                          const towerXs = [
                            sortedC[0].axialXMm * MM_TO_SCENE - endWallOff,
                            ...sortedC.slice(0, -1).map(
                              (c, ci) => (c.axialXMm + sortedC[ci + 1].axialXMm) * 0.5 * MM_TO_SCENE
                            ),
                            sortedC[sortedC.length - 1].axialXMm * MM_TO_SCENE + endWallOff,
                          ];
                          const capH = Math.max(0.02, yCamSohc - headCastingH * 0.32);
                          return towerXs.map((tx, ti) => (
                            <mesh key={`sohc_cap_${b.bankIndex}_${ti}`} position={[tx, -capH * 0.5, 0]}>
                              <cylinderGeometry args={[rCamJournal * 1.15, rCamJournal * 1.35, capH, 12]} />
                              <meshStandardMaterial color="#64748B" metalness={0.78} roughness={0.34} />
                            </mesh>
                          ));
                        })()}

                        {/* Sleek Single-Dome Blue SOHC Valve Cover + Offset Plug Caps */}
                        <group visible={pHeads.visible} position={[b.midX, headDist + coverBaseHeadY - sohcCamDeckDist, 0]}>
                          <mesh geometry={cadGeoms.coverGeoms[bi]}>
                            <meshStandardMaterial
                              color={pHeads.isSelected ? '#00D9FF' : '#1D4ED8'}
                              metalness={0.48}
                              roughness={0.28}
                              wireframe={pHeads.wireframe}
                              transparent={pHeads.transparent}
                              opacity={pHeads.opacity}
                              depthWrite={pHeads.depthWrite}
                              clippingPlanes={pHeads.clippingPlanes}
                            />
                          </mesh>
                          {bi === 0 && (
                            <mesh position={[-coverLenX * 0.3, coverHeight + 0.006, zS * rBore * 0.22]}>
                              <cylinderGeometry args={[rBore * 0.2, rBore * 0.22, 0.012, 16]} />
                              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                            </mesh>
                          )}
                        </group>
                      </group>
                    </React.Fragment>
                  );
                })
              : banks.map((b, bi) => {
                  const uy = Math.cos(b.bankAngleRad);
                  const uz = Math.sin(b.bankAngleRad);
                  const camDist = camDeckDist;
                  const bFarX = isRearTiming ? b.maxX + rBore * 0.68 : b.minX - rBore * 0.68;
                  const isCoyote = timingArch === 'v_coyote_4chain' || timingArch === 'v_rear_4chain';
                  const isStackedBanks =
                    timingArch === 'ims_3chain' || timingArch === 'ducati_layshaft_2belt';
                  const inGearX = isCoyote
                    ? isRearTiming
                      ? b.bankIndex === 0
                        ? xTimingRear
                        : xTimingFront
                      : xTimingFront
                    : isStackedBanks && b.bankIndex === 1
                      ? xTimingFront
                      : xTimingRear;
                  const inSecGearX = isRearTiming
                    ? b.bankIndex === 0
                      ? xTimingFront
                      : xTimingRear
                    : xTimingRear;
                  const exGearX = isCoyote
                    ? b.bankIndex === 0
                      ? xTimingFront
                      : xTimingRear
                    : isStackedBanks && b.bankIndex === 1
                      ? xTimingFront
                      : xTimingRear;
                  const inStartX = isRearTiming
                    ? Math.min(xTimingRear, xTimingFront)
                    : bFarX;
                  const inEndX = isRearTiming ? bFarX : Math.max(inGearX, inSecGearX);
                  const inCamLenX = Math.max(rBore * 1.2, inEndX - inStartX);
                  const inCamMidX = (inStartX + inEndX) * 0.5;
                  const exStartX = isRearTiming ? exGearX : bFarX;
                  const exEndX = isRearTiming ? bFarX : exGearX;
                  const exCamLenX = Math.max(rBore * 1.2, exEndX - exStartX);
                  const exCamMidX = (exStartX + exEndX) * 0.5;
                  const boltSideSign = isRearTiming ? -1 : 1;
                  const coverLenX = b.maxX - b.minX + rBore * 1.48;
                  const zS = isVOrBoxer && b.bankIndex === 1 ? -1 : 1;
                  const camZInOff = zS * zCamInAbs;
                  const camZExOff = -zS * zCamExAbs;
                  return (
                    <React.Fragment key={b.bankIndex}>
                      <group
                        position={[0, camDist * uy, camDist * uz]}
                        rotation={[b.bankAngleRad, 0, 0]}
                      >
                        {/* Intake Camshaft (0.5x rotation, physically separated 5-spoke sprocket(s)) */}
                        <group
                          ref={(el) => {
                            bankCamInRefs.current[bi] = el;
                          }}
                          position={[inCamMidX, 0, camZInOff]}
                        >
                          <mesh rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[rCamJournal * 0.88, rCamJournal * 0.88, inCamLenX, 14]} />
                            <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                          </mesh>
                          {b.cylinders.map((c) => {
                            const lx = c.axialXMm * MM_TO_SCENE - inCamMidX;
                            const peakDeg = (c.firingPhaseDeg + inPeakOffsetDeg) * 0.5;
                            const lobeAngle =
                              Math.PI +
                              (isDohcDirectBucket ? zS * valveHalfRad : 0) -
                              (peakDeg * Math.PI) / 180;
                            return inXOffsets.map((dx) => (
                              <mesh
                                key={`${c.index}_${dx}`}
                                position={[lx + dx, 0, 0]}
                                rotation={[lobeAngle, 0, 0]}
                                geometry={cadGeoms.camLobeGeom}
                              >
                                <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                              </mesh>
                            ));
                          })}
                          {/* Primary 40T Cam Sprocket (+ Secondary 28T Cam-to-Cam Sprocket on Coyote/V10 4-Chain) */}
                          {isCoyote ? (
                            <>
                              <group position={[xTimingRear - inCamMidX, 0, 0]}>
                                <mesh
                                  geometry={
                                    b.bankIndex === 0 ? cadGeoms.camSprocketGeom : cadGeoms.secCamSprocketGeom
                                  }
                                >
                                  <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                                </mesh>
                              </group>
                              <group position={[xTimingFront - inCamMidX, 0, 0]}>
                                <mesh
                                  geometry={
                                    b.bankIndex === 0 ? cadGeoms.secCamSprocketGeom : cadGeoms.camSprocketGeom
                                  }
                                >
                                  <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                                </mesh>
                              </group>
                              <group position={[(isRearTiming ? xTimingRear : xTimingFront) - inCamMidX, 0, 0]}>
                                <mesh position={[boltSideSign * camSprW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                                  <cylinderGeometry args={[rCamJournal * 0.85, rCamJournal * 0.85, 0.01, 6]} />
                                  <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                                </mesh>
                                <mesh position={[boltSideSign * camSprW * 0.56, rCamSpr * 0.62, 0]} rotation={[0, 0, Math.PI / 2]}>
                                  <cylinderGeometry args={[0.0042, 0.0042, 0.006, 10]} />
                                  <meshStandardMaterial color="#38BDF8" metalness={0.5} roughness={0.3} />
                                </mesh>
                              </group>
                            </>
                          ) : (
                            <group position={[inGearX - inCamMidX, 0, 0]}>
                              <mesh geometry={cadGeoms.camSprocketGeom}>
                                <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                              </mesh>
                              <mesh position={[boltSideSign * camSprW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                                <cylinderGeometry args={[rCamJournal * 0.85, rCamJournal * 0.85, 0.01, 6]} />
                                <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                              </mesh>
                              <mesh position={[boltSideSign * camSprW * 0.56, rCamSpr * 0.82, 0]} rotation={[0, 0, Math.PI / 2]}>
                                <cylinderGeometry args={[0.0042, 0.0042, 0.006, 10]} />
                                <meshStandardMaterial color="#38BDF8" metalness={0.5} roughness={0.3} />
                              </mesh>
                            </group>
                          )}
                        </group>

                        {/* Exhaust Camshaft (0.5x rotation, physically separated 5-spoke sprocket) */}
                        <group
                          ref={(el) => {
                            bankCamExRefs.current[bi] = el;
                          }}
                          position={[exCamMidX, 0, camZExOff]}
                        >
                          <mesh rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[rCamJournal * 0.88, rCamJournal * 0.88, exCamLenX, 14]} />
                            <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                          </mesh>
                          {b.cylinders.map((c) => {
                            const lx = c.axialXMm * MM_TO_SCENE - exCamMidX;
                            const peakDeg = (c.firingPhaseDeg + exPeakOffsetDeg) * 0.5;
                            const lobeAngle =
                              Math.PI +
                              (isDohcDirectBucket ? -zS * valveHalfRad : 0) -
                              (peakDeg * Math.PI) / 180;
                            return exXOffsets.map((dx) => (
                              <mesh
                                key={`${c.index}_${dx}`}
                                position={[lx + dx, 0, 0]}
                                rotation={[lobeAngle, 0, 0]}
                                geometry={cadGeoms.exCamLobeGeom}
                              >
                                <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                              </mesh>
                            ));
                          })}
                          {/* Billet Exhaust Cam Sprocket (28T Secondary on Coyote/V10, 40T Primary on others) */}
                          <group position={[exGearX - exCamMidX, 0, 0]}>
                            <mesh geometry={isCoyote ? cadGeoms.secCamSprocketGeom : cadGeoms.camSprocketGeom}>
                              <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                            </mesh>
                            <mesh position={[boltSideSign * camSprW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                              <cylinderGeometry args={[rCamJournal * 0.85, rCamJournal * 0.85, 0.01, 6]} />
                              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                            </mesh>
                            <mesh
                              position={[boltSideSign * camSprW * 0.56, rCamSpr * (isCoyote ? 0.56 : 0.82), 0]}
                              rotation={[0, 0, Math.PI / 2]}
                            >
                              <cylinderGeometry args={[0.0042, 0.0042, 0.006, 10]} />
                              <meshStandardMaterial color="#F59E0B" metalness={0.5} roughness={0.3} />
                            </mesh>
                          </group>
                        </group>

                        {/* Cam Bearing Towers at Inter-Cylinder Bulkheads & End Walls (Clear of Valves/Buckets) */}
                        {(() => {
                          const sortedC = [...b.cylinders].sort((a, d) => a.axialXMm - d.axialXMm);
                          const endWallOff = Math.min(rBore * 0.62, borePitchScene * 0.46);
                          const towerXs = [
                            sortedC[0].axialXMm * MM_TO_SCENE - endWallOff,
                            ...sortedC.slice(0, -1).map(
                              (c, ci) => (c.axialXMm + sortedC[ci + 1].axialXMm) * 0.5 * MM_TO_SCENE
                            ),
                            sortedC[sortedC.length - 1].axialXMm * MM_TO_SCENE + endWallOff,
                          ];
                          const capH = Math.max(0.024, yCamLocal - headCastingH * 0.34);
                          return towerXs.map((tx, ti) =>
                            [camZInOff, camZExOff].map((cz, ci) => (
                              <mesh
                                key={`camcap_${b.bankIndex}_${ti}_${ci}`}
                                position={[tx, -capH * 0.5, cz]}
                              >
                                <cylinderGeometry args={[rCamJournal * 1.12, rCamJournal * 1.32, capH, 12]} />
                                <meshStandardMaterial color="#64748B" metalness={0.78} roughness={0.34} />
                              </mesh>
                            ))
                          );
                        })()}

                        {/* Contoured Crimson DOHC Valve Cover + Cylindrical Ignition Coils + Oil Cap */}
                        <group visible={pHeads.visible} position={[b.midX, headDist + coverBaseHeadY - camDeckDist, 0]}>
                          <mesh geometry={cadGeoms.coverGeoms[bi]}>
                            <meshStandardMaterial
                              color={pHeads.isSelected ? '#00D9FF' : '#B91C1C'}
                              metalness={0.46}
                              roughness={0.28}
                              wireframe={pHeads.wireframe}
                              transparent={pHeads.transparent}
                              opacity={pHeads.opacity}
                              depthWrite={pHeads.depthWrite}
                              clippingPlanes={pHeads.clippingPlanes}
                            />
                          </mesh>
                          {b.cylinders.map((c) => (
                            <group
                              key={c.index}
                              position={[c.axialXMm * MM_TO_SCENE - b.midX, coverHeight * 0.58 + 0.011, 0]}
                            >
                              {isDiesel ? (
                                <>
                                  <mesh>
                                    <cylinderGeometry args={[rInjector * 1.02, rInjector * 1.15, 0.022, 16]} />
                                    <meshStandardMaterial
                                      color="#CBD5E1"
                                      metalness={0.88}
                                      roughness={0.22}
                                      transparent={pHeads.transparent}
                                      opacity={pHeads.opacity}
                                      depthWrite={pHeads.depthWrite}
                                    />
                                  </mesh>
                                  <mesh position={[0, 0.015, 0]}>
                                    <cylinderGeometry args={[rInjector * 0.78, rInjector * 0.88, 0.012, 14]} />
                                    <meshStandardMaterial
                                      color="#0F172A"
                                      metalness={0.45}
                                      roughness={0.42}
                                      transparent={pHeads.transparent}
                                      opacity={pHeads.opacity}
                                      depthWrite={pHeads.depthWrite}
                                    />
                                  </mesh>
                                  <mesh position={[0, 0.014, zS * rInjector * 0.95]} rotation={[Math.PI / 2, 0, 0]}>
                                    <cylinderGeometry args={[rInjector * 0.3, rInjector * 0.3, 0.018, 8]} />
                                    <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.2} />
                                  </mesh>
                                </>
                              ) : (
                                <>
                                  <mesh>
                                    <cylinderGeometry args={[rBore * 0.13, rBore * 0.16, 0.022, 16]} />
                                    <meshStandardMaterial
                                      color="#111827"
                                      metalness={0.35}
                                      roughness={0.48}
                                      transparent={pHeads.transparent}
                                      opacity={pHeads.opacity}
                                      depthWrite={pHeads.depthWrite}
                                    />
                                  </mesh>
                                  <mesh position={[0, 0.015, 0]}>
                                    <cylinderGeometry args={[rBore * 0.08, rBore * 0.12, 0.012, 6]} />
                                    <meshStandardMaterial
                                      color="#334155"
                                      metalness={0.68}
                                      roughness={0.32}
                                      transparent={pHeads.transparent}
                                      opacity={pHeads.opacity}
                                      depthWrite={pHeads.depthWrite}
                                    />
                                  </mesh>
                                </>
                              )}
                            </group>
                          ))}
                          {bi === 0 && (
                            <mesh position={[-coverLenX * 0.32, coverHeight + 0.007, camZInOff * 0.68]}>
                              <cylinderGeometry args={[rBore * 0.22, rBore * 0.24, 0.014, 16]} />
                              <meshStandardMaterial
                                color="#CBD5E1"
                                metalness={0.9}
                                roughness={0.2}
                                transparent={pHeads.transparent}
                                opacity={pHeads.opacity}
                                depthWrite={pHeads.depthWrite}
                              />
                            </mesh>
                          )}
                        </group>
                      </group>
                    </React.Fragment>
                  );
                })}
        {renderLabel('ice_heads', [blockMidX, camDeckDist + 0.1, 0])}
      </group>

      {/* 5. Architecture-Specific Timing Drive & Front End Accessory Drive (FEAD) / Radial Magnetos */}
      <group
        visible={pTiming.visible}
        ref={(el) => {
          partRefs.current.ice_timing_fead = el;
        }}
        onClick={(e) => handleClick('ice_timing_fead', e)}
      >
        {isRadial ? (
          /* Aircraft Radial Dual Rear Magnetos + Spark Distributor Collars */
          <group position={[xFlywheel + rBore * 0.3, 0, 0]}>
            {[-rBore * 0.72, rBore * 0.72].map((mz, mi) => (
              <group key={mi} position={[0, -rBore * 0.25, mz]} rotation={[0.25 * (mi === 0 ? 1 : -1), 0, 0]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rBore * 0.32, rBore * 0.36, rBore * 0.72, 16]} />
                  <meshStandardMaterial color="#1E293B" metalness={0.58} roughness={0.38} />
                </mesh>
                <mesh position={[-rBore * 0.42, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rBore * 0.34, rBore * 0.34, rBore * 0.22, 14]} />
                  <meshStandardMaterial color="#7C2D12" metalness={0.3} roughness={0.5} />
                </mesh>
              </group>
            ))}
          </group>
        ) : (
          <>
            {/* Architecture-Authentic Timing Chains / Belts, Smooth Idler/Tensioner Rollers, and IMS/Layshaft Cluster */}
            {cadGeoms.timingChainGeoms.map((tGeom, ti) => (
              <mesh key={`tloop_${ti}`} geometry={tGeom}>
                <meshStandardMaterial
                  map={isTimingBelt ? beltTex : chainTex}
                  color={pTiming.isSelected ? '#00D9FF' : '#FFFFFF'}
                  metalness={isTimingBelt ? 0.22 : 0.78}
                  roughness={isTimingBelt ? 0.74 : 0.28}
                  wireframe={pTiming.wireframe}
                />
              </mesh>
            ))}

            {/* Timing Idler & Tensioner Smooth Rollers */}
            {timingSpec.rollers.map((rl, ri) => (
              <group key={rl.id} position={[rl.x, rl.y, rl.z]}>
                <group
                  ref={(el) => {
                    timingRollerRefs.current[ri] = el;
                  }}
                >
                  <mesh geometry={cadGeoms.timingRollerGeoms[ri]}>
                    <meshStandardMaterial color="#94A3B8" metalness={0.86} roughness={0.24} />
                  </mesh>
                </group>
                <mesh position={[camSprW * 0.54, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rl.r * 0.34, rl.r * 0.34, 0.008, 6]} />
                  <meshStandardMaterial color="#D97706" metalness={0.92} roughness={0.18} />
                </mesh>
              </group>
            ))}

            {/* Intermediate Shaft (IMS) or Gear-Driven Layshaft Cluster (V12 / Boxer-6 / Ducati L-Twin) */}
            {timingSpec.imsSpec.active && (
              <group ref={imsShaftRef} position={[0, timingSpec.imsSpec.y, 0]}>
                <mesh
                  position={[(xTimingPri + xTimingFront) * 0.5, 0, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry
                    args={[
                      rMainJournal * 0.5,
                      rMainJournal * 0.5,
                      xTimingFront - xTimingPri + crankSprW * 1.25,
                      16,
                    ]}
                  />
                  <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh
                  position={[xTimingPri, 0, 0]}
                  geometry={
                    timingSpec.imsSpec.isGearDriven
                      ? cadGeoms.layGearGeom
                      : cadGeoms.crankSprocketGeom
                  }
                >
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
                </mesh>
                <mesh position={[xTimingRear, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
                  <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.22} />
                </mesh>
                <mesh position={[xTimingFront, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
                  <meshStandardMaterial color="#64748B" metalness={0.9} roughness={0.22} />
                </mesh>
              </group>
            )}

            {feadArch === 'moto_internal' ? (
              /* Motorcycle Compact Gear-Driven Water Pump Housing & Coolant Neck on Side Case */
              <group position={[xTimingFront, rCrank * 0.4, rBore * 0.96]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rBore * 0.36, rBore * 0.42, crankPulleyW * 0.8, 18]} />
                  <meshStandardMaterial color="#64748B" metalness={0.82} roughness={0.3} />
                </mesh>
                <mesh position={[0, rBore * 0.35, rBore * 0.25]} rotation={[0.6, 0, 0]}>
                  <cylinderGeometry args={[rBore * 0.14, rBore * 0.18, rBore * 0.48, 12]} />
                  <meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.26} />
                </mesh>
              </group>
            ) : (
              <>
                {/* Primary Multi-Ribbed Serpentine V-Belt at x = xBelt */}
                <mesh geometry={cadGeoms.feadBeltGeom}>
                  <meshStandardMaterial
                    map={beltTex}
                    color={pTiming.isSelected ? '#00D9FF' : '#FFFFFF'}
                    metalness={0.18}
                    roughness={0.78}
                    wireframe={pTiming.wireframe}
                  />
                </mesh>

                {/* Dedicated Outer 4PK A/C Stretch Belt on V8/V6 Dual-Belt at x = xAcBelt */}
                {feadArch === 'v8_dual_belt' && (
                  <mesh geometry={cadGeoms.feadAcBeltGeom}>
                    <meshStandardMaterial
                      map={beltTex}
                      color={pTiming.isSelected ? '#00D9FF' : '#FFFFFF'}
                      metalness={0.18}
                      roughness={0.78}
                      wireframe={pTiming.wireframe}
                    />
                  </mesh>
                )}

                {/* Cast Aluminum High-Deck FEAD Carrier Bridge (Boxer 911 GT3) */}
                {feadArch === 'boxer_high_deck' && (
                  <mesh
                    position={[
                      (xTimingFront + camSprW * 0.5 + (xBelt - accPulleyW * 0.5)) * 0.5,
                      0,
                      0,
                    ]}
                    geometry={cadGeoms.boxerCarrierGeom}
                  >
                    <meshStandardMaterial
                      color={pTiming.isSelected ? '#00D9FF' : '#94A3B8'}
                      metalness={0.78}
                      roughness={0.34}
                      wireframe={pTiming.wireframe}
                    />
                  </mesh>
                )}

                {/* Per-Architecture FEAD Accessory Pulleys + Distinct OEM Castings (Axially Clamped Ahead of Front Cam Gears) */}
                {feadSpec.nodes.map((nd, ni) => {
                  const pW = nd.beltIndex === 1 ? accPulleyW * 0.74 : accPulleyW;
                  const boltCount = nd.kind === 'alternator' ? 3 : nd.smooth ? 1 : 4;
                  const neck = 0.008;
                  const frontObstructionX = isRearTiming
                    ? xBlockFront + 0.016
                    : xTimingFront + camSprW * 0.5 + 0.016;
                  const maxSafeBackLen = Math.max(
                    0.024,
                    nd.planeX - pW * 0.5 - frontObstructionX
                  );
                  const nearCamGears =
                    Math.abs(nd.z) < headHalfW + nd.r * 1.35 && nd.y > deckDist * 0.45;
                  const clampHousing = (desiredLen: number) =>
                    nd.smooth ||
                    nd.kind === 'water_pump' ||
                    nd.kind === 'power_steering' ||
                    nearCamGears
                      ? Math.min(desiredLen, Math.max(0.016, maxSafeBackLen - neck))
                      : desiredLen;

                  const altLen = clampHousing(Math.max(0.036, rBore * 0.54));
                  const wpLen = clampHousing(Math.max(0.022, rBore * 0.28));
                  const acLen = clampHousing(Math.max(0.068, rBore * 0.92));
                  const psLen = clampHousing(Math.max(0.042, rBore * 0.62));
                  const dsStageLen = clampHousing(Math.max(0.056, rBore * 0.78)) / 3;
                  const tensLen = clampHousing(Math.max(0.018, rBore * 0.22));
                  const idlLen = clampHousing(Math.max(0.02, rBore * 0.24));
                  const centerFor = (len: number) => -(pW * 0.5 + neck + len * 0.5);

                  return (
                    <group key={nd.id} position={[nd.planeX, nd.y, nd.z]}>
                      <group
                        ref={(el) => {
                          feadPulleyRefs.current[ni] = el;
                        }}
                      >
                        <mesh geometry={cadGeoms.feadNodeGeoms[ni]}>
                          <meshStandardMaterial
                            color={nd.smooth ? '#94A3B8' : nd.kind === 'ac_compressor' ? '#0F172A' : '#334155'}
                            metalness={nd.smooth ? 0.88 : 0.78}
                            roughness={nd.smooth ? 0.22 : 0.3}
                          />
                        </mesh>
                        {boltCount === 1 ? (
                          <mesh position={[pW * 0.45, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[nd.r * 0.28, nd.r * 0.28, 0.008, 6]} />
                            <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
                          </mesh>
                        ) : (
                          Array.from({ length: boltCount }, (_, bi) => {
                            const ba = (bi / boltCount) * Math.PI * 2;
                            return (
                              <mesh
                                key={bi}
                                position={[
                                  pW * 0.45,
                                  Math.sin(ba) * nd.r * 0.5,
                                  Math.cos(ba) * nd.r * 0.5,
                                ]}
                                rotation={[0, 0, Math.PI / 2]}
                              >
                                <cylinderGeometry args={[0.004, 0.004, 0.007, 6]} />
                                <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                              </mesh>
                            );
                          })
                        )}
                      </group>

                      {nd.kind === 'alternator' && (
                        <>
                          <mesh position={[centerFor(altLen), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[nd.r * 1.48, nd.r * 1.48, altLen, 20]} />
                            <meshStandardMaterial
                              color={pTiming.isSelected ? '#00D9FF' : '#94A3B8'}
                              metalness={0.78}
                              roughness={0.34}
                            />
                          </mesh>
                          <mesh position={[centerFor(altLen), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[nd.r * 1.5, nd.r * 1.5, altLen * 0.28, 20]} />
                            <meshStandardMaterial color="#B45309" metalness={0.86} roughness={0.28} />
                          </mesh>
                        </>
                      )}

                      {nd.kind === 'water_pump' && (
                        <>
                          <mesh position={[centerFor(wpLen), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[nd.r * 1.05, nd.r * 1.18, wpLen, 20]} />
                            <meshStandardMaterial color="#64748B" metalness={0.8} roughness={0.34} />
                          </mesh>
                          <mesh
                            position={[centerFor(wpLen), nd.r * 0.78, -nd.r * 0.65]}
                            rotation={[0.55, 0, 0]}
                          >
                            <cylinderGeometry args={[nd.r * 0.24, nd.r * 0.3, nd.r * 0.82, 14]} />
                            <meshStandardMaterial color="#94A3B8" metalness={0.8} roughness={0.3} />
                          </mesh>
                        </>
                      )}

                      {nd.kind === 'ac_compressor' && (
                        <>
                          {/* Ribbed Aluminum A/C Compressor Barrel + Dark Clutch Face + Twin High/Low Refrigerant Ports */}
                          <mesh position={[centerFor(acLen), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[nd.r * 1.02, nd.r * 1.02, acLen, 22]} />
                            <meshStandardMaterial
                              color={pTiming.isSelected ? '#00D9FF' : '#CBD5E1'}
                              metalness={0.84}
                              roughness={0.28}
                            />
                          </mesh>
                          <mesh position={[pW * 0.36, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[nd.r * 0.72, nd.r * 0.72, 0.01, 18]} />
                            <meshStandardMaterial color="#1E293B" metalness={0.7} roughness={0.36} />
                          </mesh>
                          {[-0.016, 0.016].map((pz, pi) => (
                            <mesh key={pi} position={[centerFor(acLen), nd.r * 1.08, pz]}>
                              <cylinderGeometry args={[0.01, 0.012, 0.026, 10]} />
                              <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.24} />
                            </mesh>
                          ))}
                        </>
                      )}

                      {nd.kind === 'power_steering' && (
                        <>
                          {/* Cast Hydraulic Power Steering Pump Barrel + Upper Reservoir Canister */}
                          <mesh position={[centerFor(psLen), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                            <cylinderGeometry args={[nd.r * 0.85, nd.r * 0.92, psLen, 18]} />
                            <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.34} />
                          </mesh>
                          <mesh position={[centerFor(psLen), nd.r * 1.12, 0]}>
                            <cylinderGeometry args={[nd.r * 0.48, nd.r * 0.44, nd.r * 0.82, 16]} />
                            <meshStandardMaterial color="#0F172A" metalness={0.25} roughness={0.62} />
                          </mesh>
                        </>
                      )}

                      {nd.kind === 'dry_sump_pump' && (
                        <>
                          {/* Supercar 3-Stage Anodized Billet Dry-Sump Scavenge Pump + Blue AN Fittings */}
                          {[0, 1, 2].map((si) => {
                            const cxStage = -(pW * 0.5 + neck + dsStageLen * (si + 0.5) + si * 0.003);
                            return (
                              <mesh
                                key={si}
                                position={[cxStage, 0, 0]}
                                rotation={[0, 0, Math.PI / 2]}
                              >
                                <cylinderGeometry args={[nd.r * 0.94, nd.r * 0.94, dsStageLen * 0.92, 16]} />
                                <meshStandardMaterial
                                  color={si === 1 ? '#B45309' : '#334155'}
                                  metalness={0.88}
                                  roughness={0.22}
                                />
                              </mesh>
                            );
                          })}
                          <mesh
                            position={[-(pW * 0.5 + neck + dsStageLen * 1.5), nd.r * 1.05, -0.014]}
                          >
                            <cylinderGeometry args={[0.011, 0.011, 0.022, 6]} />
                            <meshStandardMaterial color="#0284C7" metalness={0.86} roughness={0.22} />
                          </mesh>
                        </>
                      )}

                      {nd.kind === 'tensioner' && (
                        <mesh position={[centerFor(tensLen), -nd.r * 0.72, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[nd.r * 0.72, nd.r * 0.72, tensLen, 16]} />
                          <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.36} />
                        </mesh>
                      )}

                      {nd.kind === 'idler' && (
                        <mesh position={[centerFor(idlLen), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[nd.r * 0.55, nd.r * 0.68, idlLen, 16]} />
                          <meshStandardMaterial color="#64748B" metalness={0.82} roughness={0.3} />
                        </mesh>
                      )}
                    </group>
                  );
                })}
              </>
            )}
          </>
        )}
        {renderLabel('ice_timing_fead', [
          xBelt,
          feadSpec.nodes[0] ? feadSpec.nodes[0].y + feadSpec.nodes[0].r * 1.4 : rCrankPulley * 1.5,
          0,
        ])}
      </group>

      {/* 6. Swept Headers, Curved Runners, Plenum, Live Throttle Butterfly & Billet Fuel Rail */}
      <group
        visible={pManifolds.visible}
        ref={(el) => {
          partRefs.current.ice_manifolds = el;
        }}
        onClick={(e) => handleClick('ice_manifolds', e)}
      >
        {kin.cylinders.map((c, idx) => {
          const mirrorZ = isVOrBoxer && c.bankIndex === 1;
          return (
            <group
              key={c.index}
              position={[c.axialXMm * MM_TO_SCENE, 0, 0]}
              rotation={[c.bankAngleRad, 0, 0]}
            >
              <mesh geometry={mirrorZ ? cadGeoms.exRunnerMirrorGeom : cadGeoms.exRunnerGeom}>
                <meshStandardMaterial
                  ref={(el) => {
                    headerMatsRef.current[idx] = el;
                  }}
                  color={pManifolds.isSelected ? '#00D9FF' : '#A16207'}
                  emissive="#EA580C"
                  emissiveIntensity={0}
                  metalness={0.82}
                  roughness={0.26}
                  wireframe={pManifolds.wireframe}
                />
              </mesh>
              <mesh geometry={mirrorZ ? cadGeoms.inRunnerMirrorGeom : cadGeoms.inRunnerGeom}>
                <meshStandardMaterial
                  color={pManifolds.isSelected ? '#00D9FF' : '#94A3B8'}
                  metalness={0.78}
                  roughness={0.3}
                  wireframe={pManifolds.wireframe}
                />
              </mesh>
            </group>
          );
        })}

        {!isRadial &&
          banks.map((b, bi) => {
            const uy = Math.cos(b.bankAngleRad);
            const uz = Math.sin(b.bankAngleRad);
            const wy = -uz;
            const wz = uy;
            const zS = isVOrBoxer && b.bankIndex === 1 ? -1 : 1;
            const pLen = Math.max(rBore * 1.8, b.maxX - b.minX + rBore * 1.4);
            const inY = activeCamDeckDist + rBore * 0.64;
            const inZ = zS * (headHalfW + rBore * 0.12);
            const exY = headDist - rBore * 0.74;
            const exZ = -zS * (headHalfW + rBore * 0.98);
            const railY = headDist + rBore * 0.36;
            const railZ = zS * (headHalfW + rBore * 0.14);
            return (
              <React.Fragment key={b.bankIndex}>
                {/* Contoured Aluminum Intake Plenum */}
                <mesh
                  position={[b.midX, inY * uy + inZ * wy, inY * uz + inZ * wz]}
                  rotation={[b.bankAngleRad, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[rBore * 0.44, rBore * 0.42, pLen, 20]} />
                  <meshStandardMaterial
                    color={pManifolds.isSelected ? '#00D9FF' : '#64748B'}
                    metalness={0.75}
                    roughness={0.34}
                    wireframe={pManifolds.wireframe}
                  />
                </mesh>

                {/* High-Pressure Diesel Common Rail OR Anodized Gasoline PFI Billet Fuel Rail */}
                <group
                  position={[b.midX, railY * uy + railZ * wy, railY * uz + railZ * wz]}
                  rotation={[b.bankAngleRad, 0, 0]}
                >
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rBore * 0.085, rBore * 0.085, pLen * 0.92, 12]} />
                    <meshStandardMaterial
                      color={isDiesel ? '#CBD5E1' : '#0284C7'}
                      metalness={isDiesel ? 0.92 : 0.86}
                      roughness={isDiesel ? 0.18 : 0.22}
                    />
                  </mesh>
                  {isDiesel && (
                    <mesh position={[pLen * 0.48, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rBore * 0.1, rBore * 0.1, 0.016, 6]} />
                      <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
                    </mesh>
                  )}
                  {(() => {
                    const injTilt = zS * dieselInjTiltFactor;
                    const injBaseY = headDist + dieselInjBaseY;
                    const injBaseZ = zS * rBore * dieselInjZFactor;
                    const nippleLocalY = dieselInjNippleY;
                    const nippleLocalZ = zS * rInjector * 0.95;
                    const inletY = isDohc
                      ? headDist + coverBaseHeadY + coverHeight * 0.58 + 0.025
                      : injBaseY + nippleLocalY * Math.cos(injTilt) - nippleLocalZ * Math.sin(injTilt);
                    const inletZ = isDohc
                      ? zS * rInjector * 0.95
                      : injBaseZ + nippleLocalY * Math.sin(injTilt) + nippleLocalZ * Math.cos(injTilt);
                    const dy = inletY - railY;
                    const dz = inletZ - railZ;
                    const feedLen = Math.max(0.02, Math.hypot(dy, dz));
                    const feedRotX = Math.atan2(dz, dy);
                    return b.cylinders.map((c) =>
                      isDiesel ? (
                        <mesh
                          key={`inj_${c.index}`}
                          position={[c.axialXMm * MM_TO_SCENE - b.midX, dy * 0.5, dz * 0.5]}
                          rotation={[feedRotX, 0, 0]}
                        >
                          <cylinderGeometry args={[rBore * 0.026, rBore * 0.026, feedLen, 10]} />
                          <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                        </mesh>
                      ) : (
                        <mesh
                          key={`inj_${c.index}`}
                          position={[c.axialXMm * MM_TO_SCENE - b.midX, -rBore * 0.14, -zS * rBore * 0.12]}
                          rotation={[zS * 0.55, 0, 0]}
                        >
                          <cylinderGeometry args={[rBore * 0.06, rBore * 0.04, rBore * 0.32, 10]} />
                          <meshStandardMaterial color="#1E293B" metalness={0.5} roughness={0.4} />
                        </mesh>
                      )
                    );
                  })()}
                </group>

                {/* Live Throttle Body + Rotating Brass Butterfly Valve on Primary Bank */}
                {bi === 0 && (
                  <group
                    position={[b.midX + pLen * 0.54, inY * uy + inZ * wy, inY * uz + inZ * wz]}
                  >
                    <mesh rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[rThrottle, rThrottle * 1.06, rThrottle * 1.15, 20, 1, true]} />
                      <meshStandardMaterial
                        color="#94A3B8"
                        metalness={0.85}
                        roughness={0.24}
                        side={THREE.DoubleSide}
                      />
                    </mesh>
                    {/* Live Throttle Butterfly Plate rotating 7 -> 85 deg */}
                    <group ref={throttleButterflyRef}>
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rThrottle * 0.9, rThrottle * 0.9, 0.004, 18]} />
                        <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.2} />
                      </mesh>
                    </group>
                    {/* Electronic TPS Actuator Motor */}
                    <mesh position={[0, rThrottle * 1.05, rThrottle * 0.5]}>
                      <cylinderGeometry args={[rThrottle * 0.45, rThrottle * 0.45, rThrottle * 0.85, 14]} />
                      <meshStandardMaterial color="#1E293B" metalness={0.45} roughness={0.5} />
                    </mesh>
                  </group>
                )}

                {/* Longitudinal Exhaust Collector Pipe */}
                <mesh
                  position={[b.midX, exY * uy + exZ * wy, exY * uz + exZ * wz]}
                  rotation={[b.bankAngleRad, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[rExRunner * 1.45, rExRunner * 1.45, pLen + 0.08, 16]} />
                  <meshStandardMaterial
                    color={pManifolds.isSelected ? '#00D9FF' : '#78350F'}
                    metalness={0.82}
                    roughness={0.28}
                    wireframe={pManifolds.wireframe}
                  />
                </mesh>
              </React.Fragment>
            );
          })}
        {b0 &&
          renderLabel('ice_manifolds', [
            b0.midX,
            activeCamDeckDist + rBore * 1.15,
            rBore * 1.15,
          ])}
      </group>

      {/* 7. Starter Motor & Solenoid, Spin-On Oil Filter & Engine Oil Dipstick */}
      {!isRadial && (
        <group
          visible={pAccessories.visible}
          ref={(el) => {
            partRefs.current.ice_accessories = el;
          }}
          onClick={(e) => handleClick('ice_accessories', e)}
        >
          {/* High-Torque Starter Motor + Solenoid meshing at Rear Flywheel Ring Gear */}
          <group
            position={[
              xFlywheel + rStarter * 1.65,
              -rFlywheel * 0.42,
              isBoxer ? -rBore * 1.45 : rBore * 1.25,
            ]}
          >
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rStarter, rStarter, rStarter * 2.35, 18]} />
              <meshStandardMaterial
                color={pAccessories.isSelected ? '#00D9FF' : '#1E293B'}
                metalness={0.65}
                roughness={0.38}
              />
            </mesh>
            {/* Top Piggyback Solenoid */}
            <mesh position={[0.01, rStarter * 1.15, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rStarter * 0.56, rStarter * 0.56, rStarter * 1.6, 14]} />
              <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.3} />
            </mesh>
            {/* Bendix Pinion Nose extending toward Flywheel Ring Gear */}
            <mesh position={[-rStarter * 1.45, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rStarter * 0.36, rStarter * 0.42, rStarter * 0.65, 12]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
            </mesh>
          </group>

          {/* Spin-On Oil Filter Canister + Exterior Block Oil-Cooler Pedestal (Strictly Outside Crank Sweep) */}
          <group
            position={[
              blockMidX + blockLen * 0.12,
              isBoxer ? -(cylBaseR * 0.52 + sumpDepth * 0.35) : -cylBaseR * 0.26,
              oilFilterBossZ,
            ]}
          >
            {/* Horizontal cast-aluminum oil filter housing boss bridging crankcase wall -> gasket flange */}
            <mesh position={[0, 0, -rOilFilter * 0.35]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[rOilFilter * 0.72, rOilFilter * 0.86, rOilFilter * 0.72, 18]} />
              <meshStandardMaterial color="#64748B" metalness={0.8} roughness={0.34} />
            </mesh>
            {/* Canister projects strictly outward (+Z) & slightly downward (-Y), never toward crankshaft */}
            <group rotation={[isBoxer ? 2.18 : 1.92, 0, 0]}>
              <mesh position={[0, 0.004, 0]}>
                <cylinderGeometry args={[rOilFilter * 0.98, rOilFilter * 0.98, 0.012, 20]} />
                <meshStandardMaterial color="#94A3B8" metalness={0.86} roughness={0.24} />
              </mesh>
              <mesh position={[0, rOilFilter * 0.96, 0]}>
                <cylinderGeometry args={[rOilFilter * 0.92, rOilFilter * 0.95, rOilFilter * 1.85, 20]} />
                <meshStandardMaterial
                  color={pAccessories.isSelected ? '#00D9FF' : '#0284C7'}
                  metalness={0.55}
                  roughness={0.32}
                />
              </mesh>
            </group>
          </group>

          {/* Dipstick Tube + Bright Yellow Pull Loop Handle */}
          <mesh geometry={cadGeoms.dipstickGeom}>
            <meshStandardMaterial color="#64748B" metalness={0.84} roughness={0.28} />
          </mesh>
          <mesh
            position={[blockMidX + blockLen * 0.24, deckDist * 0.99, rBore * 1.24]}
            rotation={[0, Math.PI / 4, 0]}
          >
            <torusGeometry args={[0.014, 0.004, 8, 16]} />
            <meshStandardMaterial color="#FACC15" metalness={0.2} roughness={0.4} />
          </mesh>
          {renderLabel('ice_accessories', [
            xFlywheel + rStarter * 1.65,
            -rFlywheel * 0.85,
            rBore * 1.25,
          ])}
        </group>
      )}

      {/* 8. Boosted Turbocharger Assembly with Swept Airfoil Billet Compressor Inducer */}
      {pistonParams.boostBar > 0.05 && (
        <group
          visible={pTurbo.visible}
          ref={(el) => {
            partRefs.current.ice_turbo = el;
          }}
          onClick={(e) => handleClick('ice_turbo', e)}
        >
          <group position={[xBlockRear - 0.11, headDist * 0.48, -rBore * 1.55]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rBore * 0.58, rBore * 0.28, 16, 28]} />
              <meshStandardMaterial
                color={pTurbo.isSelected ? '#00D9FF' : '#CBD5E1'}
                metalness={0.86}
                roughness={0.22}
              />
            </mesh>
            <mesh position={[rBore * 0.52, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rBore * 0.52, rBore * 0.24, 14, 24]} />
              <meshStandardMaterial color="#78350F" metalness={0.8} roughness={0.36} />
            </mesh>
            <mesh position={[rBore * 0.26, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rBore * 0.28, rBore * 0.28, rBore * 0.52, 16]} />
              <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.28} />
            </mesh>
            <group ref={turboWheelRef} position={[-rBore * 0.14, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <coneGeometry args={[rBore * 0.16, rBore * 0.24, 12]} />
                <meshStandardMaterial color="#00D9FF" metalness={0.8} roughness={0.2} />
              </mesh>
              {Array.from({ length: 8 }, (_, bi) => {
                const ang = (bi / 8) * Math.PI * 2;
                return (
                  <mesh
                    key={bi}
                    geometry={cadGeoms.turboBladeGeom}
                    rotation={[ang, 0.32, 0]}
                  >
                    <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.16} />
                  </mesh>
                );
              })}
            </group>
          </group>
          {renderLabel('ice_turbo', [xBlockRear - 0.11, headDist * 0.85, -rBore * 1.55])}
        </group>
      )}

      {/* 9. 4-Stroke Combustion Flame, Spark Ignition, Intake Air Swirl & Exhaust Plume FX */}
      <CylinderFourStrokeFx
        chambers={fxChambers}
        crankDegRef={crankDegRef}
        running={engineRunning}
        throttlePct={engineThrottlePct}
        boostBar={pistonParams.boostBar}
        isDiesel={pistonParams.cycleType === 'diesel_4s'}
        ignitionAdvanceDeg={ignitionAdvanceDeg}
        enabled={showCombustionFx}
      />
      <ExternalFlowAndPlumeFx
        intakeAnchor={inFlowAnchor}
        exhaustAnchor={exFlowAnchor}
        running={engineRunning}
        throttlePct={engineThrottlePct}
        boostBar={pistonParams.boostBar}
        enabled={showCombustionFx}
      />
      </group>
    </group>
  );
}
