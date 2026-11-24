import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import {
  computePistonKinematics,
  computePistonPartDimensions,
  computePistonTargetSpool,
  type PistonEngineParams,
} from '@/modules/piston-engine/pistonEngine';
import type { VisualizationMode } from '@/stores/useAppStore';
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

const MM_TO_SCENE = 0.0028;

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

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.14,
    bevelSize: outerR * 0.018,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geom.translate(0, 0, -thickness * 0.5);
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

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.12,
    bevelSize: outerR * 0.014,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geom.translate(0, 0, -thickness * 0.5);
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

/**
 * Generate a closed flat belt / timing chain ribbon mesh in the X-plane wrapping
 * strictly tangentially around a CCW loop of (y, z, r) pulleys with continuous UVs.
 */
function createClosedBeltRibbonGeometry(
  xPlane: number,
  beltWidthX: number,
  beltThickness: number,
  circles: PulleyLoopCircle[]
): THREE.BufferGeometry {
  const n = circles.length;
  if (n < 2) return new THREE.BufferGeometry();

  // Sort pulleys CCW around centroid in (z, y) so outward normals never cross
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

  // Build dense 2D centerline spine along external tangent segments + pulley wrap arcs
  const pts2d: Array<[number, number]> = [];
  const startAngles: number[] = [];
  const endAngles: number[] = [];

  for (let i = 0; i < n; i++) {
    const c1 = ordered[i];
    const c2 = ordered[(i + 1) % n];
    const dy = c2.y - c1.y;
    const dz = c2.z - c1.z;
    const d = Math.max(1e-5, Math.hypot(dy, dz));
    const ratio = Math.max(-0.92, Math.min(0.92, (c1.r - c2.r) / d));
    const phi = Math.atan2(dy, dz);
    const tanAng = phi - Math.PI * 0.5 + Math.asin(ratio);
    endAngles[i] = tanAng;
    startAngles[(i + 1) % n] = tanAng;
  }

  for (let i = 0; i < n; i++) {
    const c = ordered[i];
    const a0 = startAngles[i];
    let a1 = endAngles[i];
    while (a1 <= a0) a1 += Math.PI * 2;
    const arcSteps = Math.max(4, Math.ceil(((a1 - a0) / (Math.PI * 2)) * 28));
    for (let s = 0; s <= arcSteps; s++) {
      const a = a0 + ((a1 - a0) * s) / arcSteps;
      const rMid = c.r + beltThickness * 0.5;
      pts2d.push([c.z + Math.cos(a) * rMid, c.y + Math.sin(a) * rMid]);
    }
  }

  const m = pts2d.length;
  if (m < 4) return new THREE.BufferGeometry();

  // Compute cumulative arc length and unit outward normals along spine
  const arcU = new Float32Array(m + 1);
  const normYZ: Array<[number, number]> = [];
  for (let i = 0; i < m; i++) {
    const [zPrev, yPrev] = pts2d[(i - 1 + m) % m];
    const [zCurr, yCurr] = pts2d[i];
    const [zNext, yNext] = pts2d[(i + 1) % m];
    const tz = zNext - zPrev;
    const ty = yNext - yPrev;
    const tLen = Math.max(1e-6, Math.hypot(tz, ty));
    // CCW in (z, y) -> outward normal is (ty, -tz) / tLen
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

    // 4 corners per cross-section: outer-right (+x), outer-left (-x), inner-left (-x), inner-right (+x)
    const oR0: [number, number, number, number, number] = [
      xPlane + hx,
      y0 + ny0 * ht,
      z0 + nz0 * ht,
      u0,
      1,
    ];
    const oL0: [number, number, number, number, number] = [
      xPlane - hx,
      y0 + ny0 * ht,
      z0 + nz0 * ht,
      u0,
      0,
    ];
    const iR0: [number, number, number, number, number] = [
      xPlane + hx,
      y0 - ny0 * ht,
      z0 - nz0 * ht,
      u0,
      1,
    ];
    const iL0: [number, number, number, number, number] = [
      xPlane - hx,
      y0 - ny0 * ht,
      z0 - nz0 * ht,
      u0,
      0,
    ];

    const oR1: [number, number, number, number, number] = [
      xPlane + hx,
      y1 + ny1 * ht,
      z1 + nz1 * ht,
      u1,
      1,
    ];
    const oL1: [number, number, number, number, number] = [
      xPlane - hx,
      y1 + ny1 * ht,
      z1 + nz1 * ht,
      u1,
      0,
    ];
    const iR1: [number, number, number, number, number] = [
      xPlane + hx,
      y1 - ny1 * ht,
      z1 - nz1 * ht,
      u1,
      1,
    ];
    const iL1: [number, number, number, number, number] = [
      xPlane - hx,
      y1 - ny1 * ht,
      z1 - nz1 * ht,
      u1,
      0,
    ];

    // Outer face
    pushTri(oR0, oR1, oL1);
    pushTri(oR0, oL1, oL0);
    // Inner face
    pushTri(iL0, iL1, iR1);
    pushTri(iL0, iR1, iR0);
    // +X sidewall
    pushTri(iR0, iR1, oR1);
    pushTri(iR0, oR1, oR0);
    // -X sidewall
    pushTri(oL0, oL1, iL1);
    pushTri(oL0, iL1, iL0);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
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
  const bankCamInRefs = useRef<Array<THREE.Group | null>>([]);
  const bankCamExRefs = useRef<Array<THREE.Group | null>>([]);
  const altPulleyRef = useRef<THREE.Group>(null);
  const wpPulleyRef = useRef<THREE.Group>(null);
  const tensPulleyRef = useRef<THREE.Group>(null);
  const throttleButterflyRef = useRef<THREE.Group>(null);
  const turboWheelRef = useRef<THREE.Group>(null);
  const headerMatsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const crankAngleRef = useRef(0);
  const crankDegRef = useRef(0);

  const kin = useMemo(() => computePistonKinematics(pistonParams), [pistonParams]);
  const dims = useMemo(() => computePistonPartDimensions(pistonParams), [pistonParams]);
  const ax = dims.layout;

  const rBore = pistonParams.boreMm * 0.5 * MM_TO_SCENE;
  const rCrank = kin.crankRadiusMm * MM_TO_SCENE;
  const lRod = pistonParams.conRodLengthMm * MM_TO_SCENE;
  const xBlockRear = ax.xBlockRearMm * MM_TO_SCENE;
  const xBlockFront = ax.xBlockFrontMm * MM_TO_SCENE;
  const blockLen = xBlockFront - xBlockRear;
  const blockMidX = (xBlockRear + xBlockFront) * 0.5;
  const xFlywheel = ax.xFlywheelMm * MM_TO_SCENE;
  const xTiming = ax.xTimingPlaneMm * MM_TO_SCENE;
  const xBelt = ax.xAccessoryBeltPlaneMm * MM_TO_SCENE;

  const rMainJournal = Math.min(rCrank * 0.65, dims.crankMainJournalDiaMm * 0.5 * MM_TO_SCENE);
  const rCrankPin = Math.min(rCrank * 0.55, dims.crankPinDiaMm * 0.5 * MM_TO_SCENE);
  const rWristPin = Math.max(0.012, dims.wristPinDiaMm * 0.5 * MM_TO_SCENE);
  const rFlywheel = dims.flywheelDiaMm * 0.5 * MM_TO_SCENE;
  const rCrankPulley = ax.crankPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const crankPulleyW = ax.crankPulleyWidthMm * MM_TO_SCENE;
  const accPulleyW = ax.accessoryPulleyWidthMm * MM_TO_SCENE;
  const rCrankSpr = ax.crankSprocketDiaMm * 0.5 * MM_TO_SCENE;
  const crankSprW = ax.crankSprocketWidthMm * MM_TO_SCENE;
  const rCamSpr = ax.camSprocketDiaMm * 0.5 * MM_TO_SCENE;
  const camSprW = ax.camSprocketWidthMm * MM_TO_SCENE;
  const camZAbs = ax.camCenterSpacingMm * 0.5 * MM_TO_SCENE;
  const timingBeltW = ax.timingBeltWidthMm * MM_TO_SCENE;
  const timingBeltT = ax.timingBeltThicknessMm * MM_TO_SCENE;
  const serpBeltW = ax.serpentineBeltWidthMm * MM_TO_SCENE;
  const serpBeltT = ax.serpentineBeltThicknessMm * MM_TO_SCENE;
  const rAltPulley = ax.alternatorPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rWpPulley = ax.waterPumpPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rTensPulley = ax.tensionerPulleyDiaMm * 0.5 * MM_TO_SCENE;
  const rOilFilter = ax.oilFilterDiaMm * 0.5 * MM_TO_SCENE;
  const oilFilterBossZ = ax.oilFilterBossZMm * MM_TO_SCENE;
  const rStarter = ax.starterMotorDiaMm * 0.5 * MM_TO_SCENE;
  const rThrottle = ax.throttleBoreDiaMm * 0.5 * MM_TO_SCENE;

  const pistonCompH = dims.pistonCompressionHeightMm * MM_TO_SCENE;
  const pistonSkirtH = dims.pistonSkirtHeightMm * MM_TO_SCENE;
  const deckDist = dims.deckHeightMm * MM_TO_SCENE;
  const cylOuterR = rBore + dims.linerWallThicknessMm * MM_TO_SCENE;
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
  const isTwoValve = pistonParams.valvesPerCyl < 4;

  // Exact zero-gap valvetrain kinematic chain (Valve Seat -> Inclined Stem Tip -> Roller Finger Follower -> Cam Lobe)
  const valveHalfRad = ((dims.valveIncludedAngleDeg * 0.5) * Math.PI) / 180;
  const valveLen = dims.valveLengthMm * MM_TO_SCENE;
  const springH = valveLen * 0.56;
  const springSeatOffsetY = valveLen - 0.005 - springH;
  const ySeatLocal = -headCastingH * 0.42;
  const zSeatAbs = rBore * 0.34;
  const yTipLocal = ySeatLocal + valveLen * Math.cos(valveHalfRad);
  const zTipAbs = zSeatAbs + valveLen * Math.sin(valveHalfRad);

  const rCamBase = dims.camBaseCircleDiaMm * 0.5 * MM_TO_SCENE;
  const camLobeLift = dims.camLobeLiftMm * MM_TO_SCENE;
  const rRoller = dims.rollerFollowerDiaMm * 0.5 * MM_TO_SCENE;
  const rCamJournal = Math.min(rCamBase * 0.84, dims.camshaftJournalDiaMm * 0.5 * MM_TO_SCENE * 0.82);

  const zGap = Math.max(rBore * 0.14, camZAbs - zTipAbs);
  const rockerLCam = Math.min(rBore * 0.78, zGap / Math.max(0.35, dims.rockerArmRatio - 1));
  const zPivotAbs = camZAbs + rockerLCam;
  const rockerLValve = zPivotAbs - zTipAbs;
  const yPivotLocal = yTipLocal;
  const yCamLocal = yPivotLocal + rRoller + rCamBase;
  const camDeckDist = headDist + yCamLocal;
  const headHalfW = Math.max(rBore * 1.18, camZAbs + rBore * 0.42, isRadial ? 0 : zPivotAbs + rBore * 0.22);

  const maxLift = dims.maxValveLiftMm * MM_TO_SCENE;
  const rValveIn = dims.intakeValveDiaMm * 0.5 * MM_TO_SCENE;
  const rValveEx = dims.exhaustValveDiaMm * 0.5 * MM_TO_SCENE;
  const coverBaseHeadY = headCastingH * 0.46;
  const coverHeight = isRadial
    ? Math.max(0.032, dims.valveCoverHeightMm * MM_TO_SCENE * 0.45)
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
      : isBoxer
        ? Math.max(rCrankPulley * 2.4 + rWpPulley, camZAbs + rCamSpr + rBore * 0.7)
        : Math.max(
            camDeckDist * maxBankCos + camZAbs * (1 - minBankCos) + rCamSpr + rBore * 0.75,
            camDeckDist * maxBankCos + rBore * 1.15
          );
    const yBottom = isRadial ? -radialSpan * 0.5 : -(cylBaseR * 0.55 + sumpDepth + rBore * 0.18);
    const spanY = Math.max(0.35, yTop - yBottom);
    const midY = (yTop + yBottom) * 0.5;
    const spanX = Math.max(0.45, xBelt - xFlywheel + rBore * 1.1);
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
    cylTop,
    headCastingH,
    rBore,
    rCrankPulley,
    rWpPulley,
    camZAbs,
    rCamSpr,
    camDeckDist,
    sumpDepth,
    cylBaseR,
    xBelt,
    xFlywheel,
    blockLen,
  ]);

  // Convex non-overlapping front FEAD accessory pulley coordinates strictly sized to pulley radii
  const feadLayout = useMemo(() => {
    const wpY = Math.max(
      rCrankPulley + rWpPulley + rBore * 0.36,
      isBoxer ? rCrankPulley + rWpPulley + rBore * 0.38 : deckDist * 0.6
    );
    const altY = wpY * 0.56;
    const altZ = Math.max(
      rCrankPulley + rAltPulley + rBore * 0.55,
      rWpPulley + rAltPulley + rBore * 0.48
    );
    const tensY = wpY * 0.46;
    const tensZ = -Math.max(
      rCrankPulley + rTensPulley + rBore * 0.48,
      rWpPulley + rTensPulley + rBore * 0.42
    );
    return {
      altPos: [altY, altZ] as [number, number],
      wpPos: [wpY, 0] as [number, number],
      tensPos: [tensY, tensZ] as [number, number],
    };
  }, [isBoxer, rBore, deckDist, rCrankPulley, rWpPulley, rAltPulley, rTensPulley]);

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

  // Cached sculpted CAD geometries per parameter configuration
  const cadGeoms = useMemo(() => {
    const webGeom = createCounterweightGeometry(rCrank, rCrankPin, rBore * 0.14);
    const flywheelGeom = createGearGeometry(rFlywheel * 0.9, rMainJournal * 0.65, 0.024, 42);
    // Exact 1:2 timing sprocket tooth counts (20T crank vs 40T spoked billet cam gears) & real mm widths
    const crankSprocketGeom = createGearGeometry(rCrankSpr, rMainJournal * 0.58, crankSprW, 20);
    const camSprocketGeom = createSpokedCamGearGeometry(rCamSpr, rCamJournal * 0.9, camSprW, 40);
    const crankPulleyGeom = createFlangedPulleyGeometry(
      rCrankPulley,
      serpBeltW,
      crankPulleyW,
      serpBeltT
    );
    const altPulleyGeom = createFlangedPulleyGeometry(rAltPulley, serpBeltW, accPulleyW, serpBeltT);
    const wpPulleyGeom = createFlangedPulleyGeometry(rWpPulley, serpBeltW, accPulleyW, serpBeltT);
    const tensPulleyGeom = createFlangedPulleyGeometry(
      rTensPulley,
      serpBeltW,
      accPulleyW,
      serpBeltT
    );
    const rodBeamGeom = createHBeamRodGeometry(lRod, rBore);
    const camLobeGeom = createCamLobeGeometry(rCamBase, camLobeLift, rBore * 0.16);
    const rockerArmGeom = createRockerArmGeometry(
      rockerLValve,
      rockerLCam,
      rRoller,
      rBore * 0.16
    );
    const springGeom = createHelicalSpringGeometry(rBore * 0.125, springH, rBore * 0.024);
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
      return createDohcCoverGeometry(coverLen, rBore, coverHeight, isRadial, headHalfW);
    });

    // Exact tangent timing chain per bank at exact xTiming plane wrapping separated In/Ex cam gears
    const timingChainGeoms = banks.map((b) => {
      const uy = Math.cos(b.bankAngleRad);
      const uz = Math.sin(b.bankAngleRad);
      const wy = -uz;
      const wz = uy;
      const yIn = camDeckDist * uy + camZAbs * wy;
      const zIn = camDeckDist * uz + camZAbs * wz;
      const yEx = camDeckDist * uy - camZAbs * wy;
      const zEx = camDeckDist * uz - camZAbs * wz;
      const loops: PulleyLoopCircle[] = [
        { y: 0, z: 0, r: rCrankSpr * 0.93 },
        { y: yIn, z: zIn, r: rCamSpr * 0.93 },
        { y: yEx, z: zEx, r: rCamSpr * 0.93 },
      ];
      return createClosedBeltRibbonGeometry(xTiming, timingBeltW, timingBeltT, loops);
    });

    // Exact tangent front multi-ribbed serpentine V-belt seated inside flanged FEAD pulley channels
    const feadBeltGeom = createClosedBeltRibbonGeometry(xBelt, serpBeltW, serpBeltT, [
      { y: 0, z: 0, r: rCrankPulley },
      { y: feadLayout.altPos[0], z: feadLayout.altPos[1], r: rAltPulley },
      { y: feadLayout.wpPos[0], z: feadLayout.wpPos[1], r: rWpPulley },
      { y: feadLayout.tensPos[0], z: feadLayout.tensPos[1], r: rTensPulley },
    ]);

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
          new THREE.Vector3(0, camDeckDist + rBore * 0.64, zSign * (headHalfW + rBore * 0.12)),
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
      crankPulleyGeom,
      altPulleyGeom,
      wpPulleyGeom,
      tensPulleyGeom,
      rodBeamGeom,
      camLobeGeom,
      rockerArmGeom,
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
    crankPulleyW,
    accPulleyW,
    rAltPulley,
    rWpPulley,
    rTensPulley,
    rCamJournal,
    rCamBase,
    camLobeLift,
    rRoller,
    rockerLValve,
    rockerLCam,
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
    camDeckDist,
    sumpDepth,
    blockLen,
    blockMidX,
    xTiming,
    xBelt,
    banks,
    feadLayout,
    isRadial,
    isVOrBoxer,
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
    const inY = camDeckDist + rBore * 0.64;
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
  }, [banks, isRadial, isVOrBoxer, rBore, cylTop, camDeckDist, headDist, headHalfW, rThrottle, rExRunner]);

  useEffect(() => {
    return () => {
      cadGeoms.webGeom.dispose();
      cadGeoms.flywheelGeom.dispose();
      cadGeoms.crankSprocketGeom.dispose();
      cadGeoms.camSprocketGeom.dispose();
      cadGeoms.crankPulleyGeom.dispose();
      cadGeoms.altPulleyGeom.dispose();
      cadGeoms.wpPulleyGeom.dispose();
      cadGeoms.tensPulleyGeom.dispose();
      cadGeoms.rodBeamGeom.dispose();
      cadGeoms.camLobeGeom.dispose();
      cadGeoms.rockerArmGeom.dispose();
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

    // Live accessory pulley speeds inversely scaled by diameter ratio (Crank/Pulley)
    if (altPulleyRef.current) {
      altPulleyRef.current.rotation.x = theta * (rCrankPulley / Math.max(0.005, rAltPulley));
    }
    if (wpPulleyRef.current) {
      wpPulleyRef.current.rotation.x = theta * (rCrankPulley / Math.max(0.005, rWpPulley));
    }
    if (tensPulleyRef.current) {
      tensPulleyRef.current.rotation.x = -theta * (rCrankPulley / Math.max(0.005, rTensPulley));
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

    // Dual Overhead Camshafts turn at exactly 0.5x crank speed
    for (let bi = 0; bi < banks.length; bi++) {
      const camIn = bankCamInRefs.current[bi];
      const camEx = bankCamExRefs.current[bi];
      if (camIn) camIn.rotation.x = theta * 0.5;
      if (camEx) camEx.rotation.x = theta * 0.5;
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

      const fIn = computeValveLiftFactor(thetaDeg, c.firingPhaseDeg, 'in');
      const fEx = computeValveLiftFactor(thetaDeg, c.firingPhaseDeg, 'ex');
      const liftIn = fIn * maxLift;
      const liftEx = fEx * maxLift;
      const cosValve = Math.max(0.5, Math.cos(valveHalfRad));

      const vIn = intakeValveRefs.current[i];
      if (vIn) vIn.position.y = -liftIn / cosValve;
      const sIn = intakeSpringRefs.current[i];
      if (sIn) sIn.scale.y = Math.max(0.32, (springH - liftIn / cosValve) / springH);
      const rIn = intakeRockerRefs.current[i];
      if (rIn) {
        if (isRadial) rIn.rotation.z = Math.atan2(liftIn, Math.max(0.01, Math.abs(xTiming * 0.14)));
        else rIn.rotation.x = -Math.atan2(liftIn, Math.max(0.01, rockerLValve));
      }

      const vEx = exhaustValveRefs.current[i];
      if (vEx) vEx.position.y = -liftEx / cosValve;
      const sEx = exhaustSpringRefs.current[i];
      if (sEx) sEx.scale.y = Math.max(0.32, (springH - liftEx / cosValve) / springH);
      const rEx = exhaustRockerRefs.current[i];
      if (rEx) {
        if (isRadial) rEx.rotation.z = Math.atan2(liftEx, Math.max(0.01, Math.abs(xTiming * 0.14)));
        else rEx.rotation.x = -Math.atan2(liftEx, Math.max(0.01, rockerLValve));
      }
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
    if (!showLabels && selectedPartId !== id) return null;
    return (
      <Html position={pos} center distanceFactor={2.6}>
        <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-[10px] font-mono-num text-[#F5F5F5] rounded-[2px]">
          {PISTON_ENGINE_PARTS[id]?.label}
        </div>
      </Html>
    );
  };

  const b0 = banks[0];

  return (
    <group position={[0, centerYOffset, 0]} scale={modelFitScale}>
      {/* 1. Forged Crankshaft, Counterweight Webs, Flywheel, Timing Sprocket & Damper Pulley */}
      <group
        visible={pCrank.visible}
        ref={(el) => {
          partRefs.current.ice_crankshaft = el;
        }}
        onClick={(e) => handleClick('ice_crankshaft', e)}
      >
        <group ref={crankGroupRef}>
          {/* Precision ground main journal shaft spanning full axial layout [xFlywheel .. xBelt+0.015] */}
          <mesh position={[(xFlywheel + xBelt) * 0.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry
              args={[
                rMainJournal * 0.55,
                rMainJournal * 0.55,
                xBelt - xFlywheel + 0.03,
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

          {/* Crankshaft Timing Sprocket strictly at x = xTiming (or Nose Gear on Radial) */}
          {!isRadial ? (
            <>
              <mesh position={[xTiming, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
                <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
              </mesh>

              {/* Front Multi-Ribbed Harmonic Damper Pulley strictly at x = xBelt */}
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
                {/* Center Crank Damper Hex Bolt */}
                <mesh position={[crankPulleyW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rMainJournal * 0.42, rMainJournal * 0.42, 0.012, 6]} />
                  <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                </mesh>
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

          {/* Crankpins flanked by Twin Forged Teardrop Counterweight Cheeks */}
          {kin.cylinders.map((c) => {
            const cx = c.axialXMm * MM_TO_SCENE;
            const py = rCrank * Math.cos(c.crankThrowRad);
            const pz = rCrank * Math.sin(c.crankThrowRad);
            return (
              <group key={c.index}>
                <mesh position={[cx, py, pz]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry
                    args={[rCrankPin * 0.68, rCrankPin * 0.68, rBore * 0.42, 18]}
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
          })}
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
                <cylinderGeometry args={[rCrank * 0.5, rCrank * 0.5, rBore * 0.26, 20]} />
                <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.24} />
              </mesh>
              {[-rBore * 0.24, rBore * 0.24].map((bz) => (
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
            {/* Front Timing-Chest Backing Plate & Accessory Bracket Bridge (xBlockFront .. xTiming) */}
            <mesh position={[blockLen * 0.5 + 0.012, deckDist * 0.28, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry
                args={[rBore * 0.95, rBore * 1.15, xTiming - xBlockFront + 0.02, 20]}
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

        {/* Per-Cylinder Copper MLS Fire Rings, Spark Plugs, Inclined Valves, HLA Pivots & Roller Rocker Arms */}
        {kin.cylinders.map((c, idx) => {
          const uy = Math.cos(c.bankAngleRad);
          const uz = Math.sin(c.bankAngleRad);
          const zS = isVOrBoxer && c.bankIndex === 1 ? -1 : 1;
          const vXOffsets = isTwoValve ? [0] : [-rBore * 0.34, rBore * 0.34];
          const hlaHeight = Math.max(0.018, yPivotLocal - headCastingH * 0.2);
          const hlaBaseY = yPivotLocal - hlaHeight;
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

              {/* Ceramic Insulator Spark Plug down Cylinder Centerline */}
              <group position={[0, headCastingH * 0.45, 0]}>
                <mesh>
                  <cylinderGeometry args={[rBore * 0.09, rBore * 0.09, 0.022, 6]} />
                  <meshStandardMaterial color="#94A3B8" metalness={0.92} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0.024, 0]}>
                  <cylinderGeometry args={[rBore * 0.068, rBore * 0.075, 0.032, 12]} />
                  <meshStandardMaterial color="#F8FAFC" metalness={0.1} roughness={0.35} />
                </mesh>
              </group>

              {/* Intake Valves + Helical Springs + Titanium Retainers */}
              <group position={[0, ySeatLocal, zS * zSeatAbs]} rotation={[zS * valveHalfRad, 0, 0]}>
                <group
                  ref={(el) => {
                    intakeValveRefs.current[idx] = el;
                  }}
                >
                  {vXOffsets.map((vx) => (
                    <group key={vx} position={[vx, 0, 0]}>
                      <mesh position={[0, valveLen * 0.5, 0]}>
                        <cylinderGeometry args={[rBore * 0.036, rBore * 0.036, valveLen, 8]} />
                        <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                      </mesh>
                      <mesh position={[0, valveLen - 0.006, 0]}>
                        <cylinderGeometry args={[rBore * 0.125, rBore * 0.095, 0.008, 14]} />
                        <meshStandardMaterial color="#64748B" metalness={0.9} roughness={0.22} />
                      </mesh>
                      <mesh position={[0, 0.004, 0]}>
                        <cylinderGeometry args={[rValveIn * 0.14, rValveIn * 0.48, 0.007, 16]} />
                        <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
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
                  {vXOffsets.map((vx) => (
                    <mesh key={vx} position={[vx, 0, 0]} geometry={cadGeoms.springGeom}>
                      <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                    </mesh>
                  ))}
                </group>
              </group>

              {/* Exhaust Valves + Helical Springs + Titanium Retainers */}
              <group position={[0, ySeatLocal, -zS * zSeatAbs]} rotation={[-zS * valveHalfRad, 0, 0]}>
                <group
                  ref={(el) => {
                    exhaustValveRefs.current[idx] = el;
                  }}
                >
                  {vXOffsets.map((vx) => (
                    <group key={vx} position={[vx, 0, 0]}>
                      <mesh position={[0, valveLen * 0.5, 0]}>
                        <cylinderGeometry args={[rBore * 0.036, rBore * 0.036, valveLen, 8]} />
                        <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                      </mesh>
                      <mesh position={[0, valveLen - 0.006, 0]}>
                        <cylinderGeometry args={[rBore * 0.125, rBore * 0.095, 0.008, 14]} />
                        <meshStandardMaterial color="#64748B" metalness={0.9} roughness={0.22} />
                      </mesh>
                      <mesh position={[0, 0.004, 0]}>
                        <cylinderGeometry args={[rValveEx * 0.14, rValveEx * 0.48, 0.007, 16]} />
                        <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.22} />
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
                  {vXOffsets.map((vx) => (
                    <mesh key={vx} position={[vx, 0, 0]} geometry={cadGeoms.springGeom}>
                      <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                    </mesh>
                  ))}
                </group>
              </group>

              {/* Intake & Exhaust HLA Hydraulic Lash Adjuster Pivots + Roller Finger Follower Rocker Arms (0.000mm contact!) */}
              {!isRadial && (
                <>
                  {[
                    { dirSign: zS, rockerRef: intakeRockerRefs, tag: 'in' },
                    { dirSign: -zS, rockerRef: exhaustRockerRefs, tag: 'ex' },
                  ].map(({ dirSign, rockerRef, tag }) => (
                    <React.Fragment key={tag}>
                      {/* Stationary HLA Pedestals anchored into Cylinder Head */}
                      {vXOffsets.map((vx) => (
                        <group
                          key={`hla_${tag}_${vx}`}
                          position={[vx, hlaBaseY + hlaHeight * 0.5, dirSign * zPivotAbs]}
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

                      {/* Pivoting Roller Finger Follower contacting both Cam Lobe & Valve Tip */}
                      <group
                        position={[0, yPivotLocal, dirSign * zPivotAbs]}
                        rotation={[0, dirSign > 0 ? 0 : Math.PI, 0]}
                      >
                        <group
                          ref={(el) => {
                            rockerRef.current[idx] = el;
                          }}
                        >
                          {vXOffsets.map((vx) => (
                            <group key={`rkr_${tag}_${vx}`} position={[vx, 0, 0]}>
                              <mesh geometry={cadGeoms.rockerArmGeom}>
                                <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                              </mesh>
                              {/* Needle-Bearing Steel Cam Follower Roller strictly tangent to Cam Base/Nose at y = +rRoller */}
                              <mesh
                                position={[0, 0, -rockerLCam]}
                                rotation={[0, 0, Math.PI / 2]}
                              >
                                <cylinderGeometry args={[rRoller, rRoller, rBore * 0.14, 18]} />
                                <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                              </mesh>
                              <mesh
                                position={[0, 0, -rockerLCam]}
                                rotation={[0, 0, Math.PI / 2]}
                              >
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
            </group>
          );
        })}

        {/* Per-Bank 0.5x Overhead Camshafts (DOHC for non-radial) OR OHV Pushrods, Rockers & Covers (Radial) */}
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
          : banks.map((b, bi) => {
              const uy = Math.cos(b.bankAngleRad);
              const uz = Math.sin(b.bankAngleRad);
              const camDist = camDeckDist;
              const bRearX = b.minX - rBore * 0.68;
              const camLenX = Math.max(rBore * 1.2, xTiming - bRearX);
              const camMidX = (bRearX + xTiming) * 0.5;
              const coverLenX = b.maxX - b.minX + rBore * 1.48;
              const zS = isVOrBoxer && b.bankIndex === 1 ? -1 : 1;
              const camZOff = zS * camZAbs;
              const vXOffsets = isTwoValve ? [0] : [-rBore * 0.34, rBore * 0.34];
              return (
                <React.Fragment key={b.bankIndex}>
                  <group
                    position={[0, camDist * uy, camDist * uz]}
                    rotation={[b.bankAngleRad, 0, 0]}
                  >
                    {/* Intake Camshaft (0.5x rotation, physically separated 5-spoke sprocket at xTiming) */}
                    <group
                      ref={(el) => {
                        bankCamInRefs.current[bi] = el;
                      }}
                      position={[camMidX, 0, camZOff]}
                    >
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rCamJournal * 0.88, rCamJournal * 0.88, camLenX, 14]} />
                        <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                      </mesh>
                      {b.cylinders.map((c) => {
                        const lx = c.axialXMm * MM_TO_SCENE - camMidX;
                        const peakDeg = (c.firingPhaseDeg + 465) * 0.5;
                        const lobeAngle = Math.PI - (peakDeg * Math.PI) / 180;
                        return vXOffsets.map((dx) => (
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
                      {/* 40-Tooth 5-Spoke Billet Intake Cam Sprocket + Hex Cam Bolt + Timing Mark */}
                      <group position={[camLenX * 0.5, 0, 0]}>
                        <mesh geometry={cadGeoms.camSprocketGeom}>
                          <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                        </mesh>
                        <mesh position={[camSprW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[rCamJournal * 0.85, rCamJournal * 0.85, 0.01, 6]} />
                          <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                        </mesh>
                        <mesh position={[camSprW * 0.56, rCamSpr * 0.82, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[0.0042, 0.0042, 0.006, 10]} />
                          <meshStandardMaterial color="#38BDF8" metalness={0.5} roughness={0.3} />
                        </mesh>
                      </group>
                    </group>

                    {/* Exhaust Camshaft (0.5x rotation, physically separated 5-spoke sprocket at xTiming) */}
                    <group
                      ref={(el) => {
                        bankCamExRefs.current[bi] = el;
                      }}
                      position={[camMidX, 0, -camZOff]}
                    >
                      <mesh rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[rCamJournal * 0.88, rCamJournal * 0.88, camLenX, 14]} />
                        <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                      </mesh>
                      {b.cylinders.map((c) => {
                        const lx = c.axialXMm * MM_TO_SCENE - camMidX;
                        const peakDeg = (c.firingPhaseDeg + 255) * 0.5;
                        const lobeAngle = Math.PI - (peakDeg * Math.PI) / 180;
                        return vXOffsets.map((dx) => (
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
                      {/* 40-Tooth 5-Spoke Billet Exhaust Cam Sprocket + Hex Cam Bolt + Timing Mark */}
                      <group position={[camLenX * 0.5, 0, 0]}>
                        <mesh geometry={cadGeoms.camSprocketGeom}>
                          <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.22} />
                        </mesh>
                        <mesh position={[camSprW * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[rCamJournal * 0.85, rCamJournal * 0.85, 0.01, 6]} />
                          <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                        </mesh>
                        <mesh position={[camSprW * 0.56, rCamSpr * 0.82, 0]} rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[0.0042, 0.0042, 0.006, 10]} />
                          <meshStandardMaterial color="#F59E0B" metalness={0.5} roughness={0.3} />
                        </mesh>
                      </group>
                    </group>

                    {/* Cam Bearing Towers Anchoring Intake & Exhaust Camshafts to Cylinder Head */}
                    {b.cylinders.map((c) => {
                      const cx = c.axialXMm * MM_TO_SCENE;
                      const capH = Math.max(0.025, yCamLocal - headCastingH * 0.32);
                      return [camZOff, -camZOff].map((cz, ci) => (
                        <mesh
                          key={`camcap_${c.index}_${ci}`}
                          position={[cx, -capH * 0.5, cz]}
                        >
                          <cylinderGeometry args={[rCamJournal * 1.15, rCamJournal * 1.35, capH, 12]} />
                          <meshStandardMaterial color="#64748B" metalness={0.78} roughness={0.34} />
                        </mesh>
                      ));
                    })}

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
                        </group>
                      ))}
                      {bi === 0 && (
                        <mesh position={[-coverLenX * 0.32, coverHeight + 0.007, camZOff * 0.68]}>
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

      {/* 5. Collision-Free Front Timing Chain (xTiming) & Serpentine V-Belt FEAD Drive (xBelt) */}
      {!isRadial && (
        <group
          visible={pTiming.visible}
          ref={(el) => {
            partRefs.current.ice_timing_fead = el;
          }}
          onClick={(e) => handleClick('ice_timing_fead', e)}
        >
          {/* Per-Bank Animated Timing Chain Ribbon + Nylon Chain Guides at x = xTiming */}
          {banks.map((b, bi) => {
            const uy = Math.cos(b.bankAngleRad);
            const uz = Math.sin(b.bankAngleRad);
            const wy = -uz;
            const wz = uy;
            return (
              <React.Fragment key={`chain_${b.bankIndex}`}>
                <mesh geometry={cadGeoms.timingChainGeoms[bi]}>
                  <meshStandardMaterial
                    map={chainTex}
                    color={pTiming.isSelected ? '#00D9FF' : '#FFFFFF'}
                    metalness={0.76}
                    roughness={0.3}
                    wireframe={pTiming.wireframe}
                  />
                </mesh>
                {/* Twin Nylon Timing Chain Guide Shoes aligned strictly to outer tangent spans */}
                {[-1, 1].map((sideSign) => {
                  const r1 = rCrankSpr * 0.93;
                  const r2 = rCamSpr * 0.93;
                  const vy = camDeckDist;
                  const vz = sideSign * camZAbs;
                  const d = Math.max(1e-5, Math.hypot(vy, vz));
                  const uY = vy / d;
                  const uZ = vz / d;
                  const pY = -uZ;
                  const pZ = uY;
                  const sinA = Math.max(-0.92, Math.min(0.92, (r1 - r2) / d));
                  const cosA = Math.sqrt(Math.max(0.01, 1 - sinA * sinA));
                  const nY = sinA * uY + sideSign * cosA * pY;
                  const nZ = sinA * uZ + sideSign * cosA * pZ;
                  const p1Y = r1 * nY;
                  const p1Z = r1 * nZ;
                  const p2Y = vy + r2 * nY;
                  const p2Z = vz + r2 * nZ;
                  const off = timingBeltT * 1.15;
                  const midYL = (p1Y + p2Y) * 0.5 + nY * off;
                  const midZL = (p1Z + p2Z) * 0.5 + nZ * off;
                  const spanLen = Math.hypot(p2Y - p1Y, p2Z - p1Z) * 0.58;
                  const localAng = Math.atan2(p2Z - p1Z, p2Y - p1Y);
                  return (
                    <mesh
                      key={sideSign}
                      position={[
                        xTiming,
                        midYL * uy + midZL * wy,
                        midYL * uz + midZL * wz,
                      ]}
                      rotation={[b.bankAngleRad + localAng, 0, 0]}
                    >
                      <cylinderGeometry args={[timingBeltT * 0.45, timingBeltT * 0.45, spanLen, 8]} />
                      <meshStandardMaterial color="#334155" metalness={0.22} roughness={0.68} />
                    </mesh>
                  );
                })}
              </React.Fragment>
            );
          })}

          {/* Multi-Ribbed Scrolling Serpentine V-Belt strictly at x = xBelt */}
          <mesh geometry={cadGeoms.feadBeltGeom}>
            <meshStandardMaterial
              map={beltTex}
              color={pTiming.isSelected ? '#00D9FF' : '#FFFFFF'}
              metalness={0.18}
              roughness={0.78}
              wireframe={pTiming.wireframe}
            />
          </mesh>

          {/* Alternator (Finned Aluminum Housing + Copper Stator + Flanged Multi-Ribbed Pulley) */}
          <group position={[xBelt, feadLayout.altPos[0], feadLayout.altPos[1]]}>
            <group ref={altPulleyRef}>
              <mesh geometry={cadGeoms.altPulleyGeom}>
                <meshStandardMaterial color="#334155" metalness={0.84} roughness={0.26} />
              </mesh>
              {[0, Math.PI * 0.67, Math.PI * 1.33].map((ba) => (
                <mesh
                  key={ba}
                  position={[
                    accPulleyW * 0.46,
                    Math.sin(ba) * rAltPulley * 0.52,
                    Math.cos(ba) * rAltPulley * 0.52,
                  ]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.004, 0.004, 0.006, 6]} />
                  <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
                </mesh>
              ))}
            </group>
            {/* Finned Alternator Housing & Copper Stator Ring behind pulley */}
            <mesh position={[-(accPulleyW * 0.5 + 0.036), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rAltPulley * 1.48, rAltPulley * 1.48, 0.056, 20]} />
              <meshStandardMaterial
                color={pTiming.isSelected ? '#00D9FF' : '#94A3B8'}
                metalness={0.78}
                roughness={0.34}
              />
            </mesh>
            <mesh position={[-(accPulleyW * 0.5 + 0.036), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rAltPulley * 1.5, rAltPulley * 1.5, 0.016, 20]} />
              <meshStandardMaterial color="#B45309" metalness={0.86} roughness={0.28} />
            </mesh>
          </group>

          {/* Water Pump (Scroll Volute + Coolant Outlet Neck + Flanged Multi-Ribbed Pulley) */}
          <group position={[xBelt, feadLayout.wpPos[0], feadLayout.wpPos[1]]}>
            <group ref={wpPulleyRef}>
              <mesh geometry={cadGeoms.wpPulleyGeom}>
                <meshStandardMaterial color="#1E293B" metalness={0.78} roughness={0.3} />
              </mesh>
              {[0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].map((ba) => (
                <mesh
                  key={ba}
                  position={[
                    accPulleyW * 0.44,
                    Math.sin(ba) * rWpPulley * 0.54,
                    Math.cos(ba) * rWpPulley * 0.54,
                  ]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.004, 0.004, 0.006, 6]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                </mesh>
              ))}
            </group>
            <mesh position={[-(accPulleyW * 0.5 + 0.022), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rWpPulley * 1.05, rWpPulley * 1.18, 0.028, 20]} />
              <meshStandardMaterial color="#64748B" metalness={0.8} roughness={0.34} />
            </mesh>
            {/* Thermostat / Upper Radiator Hose Neck */}
            <mesh position={[-(accPulleyW * 0.5 + 0.022), rWpPulley * 0.78, -rWpPulley * 0.65]} rotation={[0.55, 0, 0]}>
              <cylinderGeometry args={[rWpPulley * 0.24, rWpPulley * 0.3, rWpPulley * 0.85, 14]} />
              <meshStandardMaterial color="#94A3B8" metalness={0.8} roughness={0.3} />
            </mesh>
          </group>

          {/* Spring-Loaded Belt Tensioner & Pivoting Arm */}
          <group position={[xBelt, feadLayout.tensPos[0], feadLayout.tensPos[1]]}>
            <group ref={tensPulleyRef}>
              <mesh geometry={cadGeoms.tensPulleyGeom}>
                <meshStandardMaterial color="#94A3B8" metalness={0.86} roughness={0.24} />
              </mesh>
              <mesh position={[accPulleyW * 0.45, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rTensPulley * 0.28, rTensPulley * 0.28, 0.008, 6]} />
                <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.22} />
              </mesh>
            </group>
            <mesh position={[-(accPulleyW * 0.5 + 0.018), -rTensPulley * 0.75, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rTensPulley * 0.72, rTensPulley * 0.72, 0.022, 16]} />
              <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.36} />
            </mesh>
          </group>
          {renderLabel('ice_timing_fead', [xBelt, feadLayout.wpPos[0] + rWpPulley * 1.4, 0])}
        </group>
      )}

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
            const inY = camDeckDist + rBore * 0.64;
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

                {/* Anodized Billet Fuel Rail + Per-Cylinder Fuel Injectors */}
                <group position={[b.midX, railY * uy + railZ * wy, railY * uz + railZ * wz]}>
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rBore * 0.085, rBore * 0.085, pLen * 0.92, 12]} />
                    <meshStandardMaterial color="#0284C7" metalness={0.86} roughness={0.22} />
                  </mesh>
                  {b.cylinders.map((c) => (
                    <mesh
                      key={`inj_${c.index}`}
                      position={[c.axialXMm * MM_TO_SCENE - b.midX, -rBore * 0.14, -zS * rBore * 0.12]}
                      rotation={[zS * 0.55, 0, 0]}
                    >
                      <cylinderGeometry args={[rBore * 0.06, rBore * 0.04, rBore * 0.32, 10]} />
                      <meshStandardMaterial color="#1E293B" metalness={0.5} roughness={0.4} />
                    </mesh>
                  ))}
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
            camDeckDist + rBore * 1.15,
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
  );
}
