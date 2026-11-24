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
    label: 'Forged Crankshaft, Ring-Gear Flywheel & Damper',
    explodeOffset: [-0.45, -0.18, 0],
    description: 'Forged steel crankshaft with teardrop counterweights, toothed flywheel, and harmonic damper.',
  },
  ice_pistons_rods: {
    id: 'ice_pistons_rods',
    label: 'Forged Pistons & H-Beam Connecting Rods',
    explodeOffset: [0, 0.34, 0],
    description: '3-ring forged aluminum pistons with gudgeon pins & H-beam rods driven by exact slider-crank kinematics.',
  },
  ice_block: {
    id: 'ice_block',
    label: 'Cast Cylinder Block, Sleeves & Finned Sump',
    explodeOffset: [0, -0.35, 0],
    description: 'Honed cylinder liners, cast cooling jackets, and finned aluminum oil pan.',
  },
  ice_heads: {
    id: 'ice_heads',
    label: 'DOHC Pent-Roof Heads, Cams & Live Valve Springs',
    explodeOffset: [0, 0.55, 0],
    description: 'Synchronized 0.5x camshafts, animated 4-valve/cyl poppet springs, and contoured DOHC covers.',
  },
  ice_manifolds: {
    id: 'ice_manifolds',
    label: 'Tuned Intake Plenum, Swept Headers & Billet Turbo',
    explodeOffset: [0.35, 0.2, 0.35],
    description: 'Curved intake runners, swept tubular headers with thermal glow, and live billet compressor wheel.',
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

  // Lightweight H-beam web pocket cutout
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

/** Build contoured twin-cam DOHC valve cover ExtrudeGeometry spanning one bank along X. */
function createDohcCoverGeometry(
  bankSpanX: number,
  rBore: number,
  coverHeight: number,
  isRadial: boolean
): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hw = isRadial ? rBore * 0.62 : rBore * 0.92;
  const hRidge = isRadial ? coverHeight * 0.75 : coverHeight;
  const hBase = hRidge * 0.62;
  s.moveTo(-hw, 0);
  s.lineTo(-hw * 0.92, hRidge);
  s.lineTo(-hw * 0.34, hRidge);
  s.lineTo(-hw * 0.18, hBase);
  s.lineTo(hw * 0.18, hBase);
  s.lineTo(hw * 0.34, hRidge);
  s.lineTo(hw * 0.92, hRidge);
  s.lineTo(hw, 0);
  s.closePath();

  const depth = Math.max(rBore * 1.45, bankSpanX + rBore * 1.35);
  const geom = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -depth * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/** Build helical valve coil spring centered at y = [0..springH] for live compression. */
function createHelicalSpringGeometry(radius: number, springH: number, wireR: number): THREE.TubeGeometry {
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
}: PistonEngineModelProps) {
  const partRefs = useRef<Record<string, THREE.Group | null>>({});
  const crankGroupRef = useRef<THREE.Group>(null);
  const pistonRefs = useRef<Array<THREE.Group | null>>([]);
  const rodRefs = useRef<Array<THREE.Group | null>>([]);
  const intakeValveRefs = useRef<Array<THREE.Group | null>>([]);
  const exhaustValveRefs = useRef<Array<THREE.Group | null>>([]);
  const intakeSpringRefs = useRef<Array<THREE.Group | null>>([]);
  const exhaustSpringRefs = useRef<Array<THREE.Group | null>>([]);
  const bankCamInRefs = useRef<Array<THREE.Group | null>>([]);
  const bankCamExRefs = useRef<Array<THREE.Group | null>>([]);
  const turboWheelRef = useRef<THREE.Group>(null);
  const headerMatsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const crankAngleRef = useRef(0);
  const crankDegRef = useRef(0);

  const kin = useMemo(() => computePistonKinematics(pistonParams), [pistonParams]);
  const dims = useMemo(() => computePistonPartDimensions(pistonParams), [pistonParams]);
  const rBore = (pistonParams.boreMm * 0.5) * MM_TO_SCENE;
  const rCrank = kin.crankRadiusMm * MM_TO_SCENE;
  const lRod = pistonParams.conRodLengthMm * MM_TO_SCENE;
  const engLen = dims.blockLengthMm * MM_TO_SCENE;
  const rMainJournal = Math.min(rCrank * 0.65, (dims.crankMainJournalDiaMm * 0.5) * MM_TO_SCENE);
  const rCrankPin = Math.min(rCrank * 0.55, (dims.crankPinDiaMm * 0.5) * MM_TO_SCENE);
  const rWristPin = Math.max(0.012, (dims.wristPinDiaMm * 0.5) * MM_TO_SCENE);
  const rFlywheel = (dims.flywheelDiaMm * 0.5) * MM_TO_SCENE;
  const pistonCompH = dims.pistonCompressionHeightMm * MM_TO_SCENE;
  const pistonSkirtH = dims.pistonSkirtHeightMm * MM_TO_SCENE;
  const deckDist = dims.deckHeightMm * MM_TO_SCENE;
  const cylOuterR = rBore + dims.linerWallThicknessMm * MM_TO_SCENE;
  const cylLen = (pistonParams.strokeMm + dims.pistonSkirtHeightMm) * MM_TO_SCENE;
  // Clamp honed cylinder sleeve deck cleanly at blueprint deckDist (flush under head)
  const cylTop = deckDist;
  const cylBottom = Math.max(rCrank * 1.15, cylTop - cylLen);
  const cylActualLen = Math.max(0.03, cylTop - cylBottom);
  const cylMidR = (cylTop + cylBottom) * 0.5;
  const cylBaseR = cylBottom;
  const headCastingH = Math.max(0.042, dims.headHeightMm * MM_TO_SCENE * 0.28);
  const headDist = deckDist + headCastingH * 0.5 + 0.002;
  const isRadial = pistonParams.layout === 'radial';
  const isVOrBoxer = pistonParams.layout === 'v_angle' || pistonParams.layout === 'boxer';
  const valveLen = Math.max(rBore * 0.48, dims.headHeightMm * MM_TO_SCENE * 0.42);
  const springH = valveLen * 0.6;
  const camDeckDist = Math.max(headDist + 0.034 + springH * 0.72, deckDist + dims.headHeightMm * MM_TO_SCENE * 0.85);
  const maxLift = dims.maxValveLiftMm * MM_TO_SCENE;
  const rValveIn = (dims.intakeValveDiaMm * 0.5) * MM_TO_SCENE;
  const rValveEx = (dims.exhaustValveDiaMm * 0.5) * MM_TO_SCENE;
  const rCamJournal = (dims.camshaftJournalDiaMm * 0.5) * MM_TO_SCENE * 0.45;
  const coverHeight = Math.max(0.032, dims.valveCoverHeightMm * MM_TO_SCENE * 0.45);
  const rInRunner = Math.max(0.018, (dims.intakeRunnerDiaMm * 0.5) * MM_TO_SCENE * 0.55);
  const rExRunner = Math.max(0.016, (dims.exhaustRunnerDiaMm * 0.5) * MM_TO_SCENE * 0.55);
  const sumpDepth = dims.oilSumpDepthMm * MM_TO_SCENE * 0.7;

  const halfCutPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const tmpPin = useMemo(() => new THREE.Vector3(), []);
  const tmpWrist = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);

  // Group cylinders into distinct banks so camshafts, DOHC covers & collectors span cleanly per bank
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

  // Cached precision machined CAD geometries per parameter configuration
  const cadGeoms = useMemo(() => {
    const webGeom = createCounterweightGeometry(rCrank, rCrankPin, rBore * 0.14);
    const flywheelGeom = createGearGeometry(rFlywheel * 0.88, rMainJournal * 0.65, 0.024, 38);
    const crankSprocketGeom = createGearGeometry(rCrank * 0.62, rMainJournal * 0.6, 0.016, 20);
    const camSprocketGeom = createGearGeometry(rBore * 0.42, rCamJournal * 0.5, 0.014, 28);
    const rodBeamGeom = createHBeamRodGeometry(lRod, rBore);
    const camLobeGeom = createCamLobeGeometry(rCamJournal * 1.25, maxLift * 1.25, rBore * 0.18);
    const springGeom = createHelicalSpringGeometry(rBore * 0.125, springH, rBore * 0.024);

    // Exhaust curved tube geometries (+1 = normal inline/left bank, -1 = mirrored right V/Boxer bank)
    const makeExGeom = (zSign: number) =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, headDist + 0.006, zSign * -rBore * 0.9),
          new THREE.Vector3(0, headDist - rBore * 0.12, zSign * -rBore * 1.68),
          new THREE.Vector3(0, headDist - rBore * 0.74, zSign * -rBore * 2.08),
        ]),
        14,
        rExRunner,
        10,
        false
      );
    const makeInGeom = (zSign: number) =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, headDist + 0.014, zSign * rBore * 0.85),
          new THREE.Vector3(0, headDist + rBore * 0.45, zSign * rBore * 1.38),
          new THREE.Vector3(0, camDeckDist + rBore * 0.62, zSign * rBore * 0.96),
        ]),
        12,
        rInRunner,
        10,
        false
      );
    const exRunnerGeom = makeExGeom(1);
    const exRunnerMirrorGeom = makeExGeom(-1);
    const inRunnerGeom = makeInGeom(1);
    const inRunnerMirrorGeom = makeInGeom(-1);

    // Timing belt closed ribbon connecting crank (0,0) to twin cams (camDeckDist, ±camZ)
    const camZ = rBore * 0.44;
    const beltSpanY = camDeckDist;
    const beltGeoms = banks.map((b) => {
      const uy = Math.cos(b.bankAngleRad);
      const uz = Math.sin(b.bankAngleRad);
      const wy = -uz;
      const wz = uy;
      const beltX = b.maxX + rBore * 0.72;
      const pts = [
        new THREE.Vector3(beltX, -rCrank * 0.55 * uy, -rCrank * 0.55 * uz),
        new THREE.Vector3(beltX, beltSpanY * uy - camZ * wy, beltSpanY * uz - camZ * wz),
        new THREE.Vector3(beltX, (beltSpanY + rBore * 0.34) * uy, (beltSpanY + rBore * 0.34) * uz),
        new THREE.Vector3(beltX, beltSpanY * uy + camZ * wy, beltSpanY * uz + camZ * wz),
      ];
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 36, 0.0085, 8, true);
    });

    const coverGeoms = banks.map((b) =>
      createDohcCoverGeometry(b.maxX - b.minX, rBore, coverHeight, isRadial)
    );

    return {
      webGeom,
      flywheelGeom,
      crankSprocketGeom,
      camSprocketGeom,
      rodBeamGeom,
      camLobeGeom,
      springGeom,
      exRunnerGeom,
      exRunnerMirrorGeom,
      inRunnerGeom,
      inRunnerMirrorGeom,
      beltGeoms,
      coverGeoms,
    };
  }, [
    rCrank,
    rCrankPin,
    rMainJournal,
    rFlywheel,
    rCamJournal,
    maxLift,
    rInRunner,
    rExRunner,
    coverHeight,
    rBore,
    lRod,
    springH,
    headDist,
    camDeckDist,
    banks,
    isRadial,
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
        inFlowAnchor: { pos: [-rBore * 1.2, cylTop * 0.8, 0], dir: [1, -0.35, 0], radius: rBore * 0.45, span: 0.24 },
        exFlowAnchor: { pos: [-rBore * 1.25, -cylTop * 0.85, 0], dir: [-1, -0.25, 0], radius: rBore * 0.45, span: 0.28 },
      };
    }
    const uy = Math.cos(b0.bankAngleRad);
    const uz = Math.sin(b0.bankAngleRad);
    const wy = -uz;
    const wz = uy;
    const pLen = Math.max(rBore * 1.8, b0.maxX - b0.minX + rBore * 1.4);
    const zS = isVOrBoxer && b0.bankIndex === 1 ? -1 : 1;
    const inY = camDeckDist + rBore * 0.62;
    const inZ = zS * rBore * 0.96;
    const exY = headDist - rBore * 0.74;
    const exZ = -zS * rBore * 2.08;
    return {
      inFlowAnchor: {
        pos: [b0.midX + pLen * 0.54, inY * uy + inZ * wy, inY * uz + inZ * wz],
        dir: [-1, 0, 0],
        radius: rInRunner * 1.35,
        span: 0.28,
      },
      exFlowAnchor: {
        pos: [b0.midX - (pLen * 0.5 + 0.05), exY * uy + exZ * wy, exY * uz + exZ * wz],
        dir: [-1, 0, 0],
        radius: rExRunner * 1.5,
        span: 0.32,
      },
    };
  }, [banks, isRadial, isVOrBoxer, rBore, cylTop, camDeckDist, headDist, rInRunner, rExRunner]);

  useEffect(() => {
    return () => {
      cadGeoms.webGeom.dispose();
      cadGeoms.flywheelGeom.dispose();
      cadGeoms.crankSprocketGeom.dispose();
      cadGeoms.camSprocketGeom.dispose();
      cadGeoms.rodBeamGeom.dispose();
      cadGeoms.camLobeGeom.dispose();
      cadGeoms.springGeom.dispose();
      cadGeoms.exRunnerGeom.dispose();
      cadGeoms.exRunnerMirrorGeom.dispose();
      cadGeoms.inRunnerGeom.dispose();
      cadGeoms.inRunnerMirrorGeom.dispose();
      cadGeoms.beltGeoms.forEach((g) => g.dispose());
      cadGeoms.coverGeoms.forEach((g) => g.dispose());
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
        meta.explodeOffset[0] * k,
        meta.explodeOffset[1] * k,
        meta.explodeOffset[2] * k
      );
    }

    if (spool > 0.004) {
      const rpmScale = pistonParams.redlineRpm / 7500;
      crankAngleRef.current += dt * (4 + spool * 26 * rpmScale);
    }
    const theta = crankAngleRef.current;
    if (crankGroupRef.current) {
      crankGroupRef.current.rotation.x = theta;
    }

    // Dual Overhead Camshafts turn at exactly 0.5x crank speed
    for (let bi = 0; bi < banks.length; bi++) {
      const camIn = bankCamInRefs.current[bi];
      const camEx = bankCamExRefs.current[bi];
      if (camIn) camIn.rotation.x = theta * 0.5;
      if (camEx) camEx.rotation.x = theta * 0.5;
    }

    // Live spinning billet turbo compressor wheel (spool speed)
    if (turboWheelRef.current && spool > 0.004) {
      turboWheelRef.current.rotation.x += dt * (18 + spool * 75);
    }

    // Subtle load-driven exhaust thermal glow
    const glowIntensity = Math.max(0, (spool - 0.32) * 1.15);
    for (const mat of headerMatsRef.current) {
      if (!mat) continue;
      mat.emissiveIntensity = glowIntensity;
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
        // Align piston +Y axis exactly along bank vector (0, cos(bankRad), sin(bankRad))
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

      // 4-stroke synchronized poppet valve lift & helical coil spring compression
      const fIn = computeValveLiftFactor(thetaDeg, c.firingPhaseDeg, 'in');
      const fEx = computeValveLiftFactor(thetaDeg, c.firingPhaseDeg, 'ex');
      const liftIn = fIn * maxLift;
      const liftEx = fEx * maxLift;

      const vIn = intakeValveRefs.current[i];
      if (vIn) vIn.position.y = -liftIn;
      const sIn = intakeSpringRefs.current[i];
      if (sIn) sIn.scale.y = Math.max(0.32, (springH - liftIn) / springH);

      const vEx = exhaustValveRefs.current[i];
      if (vEx) vEx.position.y = -liftEx;
      const sEx = exhaustSpringRefs.current[i];
      if (sEx) sEx.scale.y = Math.max(0.32, (springH - liftEx) / springH);
    }
  });

  const evalPart = (id: string, isCover = false) => {
    const isSelected = selectedPartId === id;
    const hidden = isCover && engineCoverMode === 'no_cover';
    const ghost = isCover && engineCoverMode === 'ghost_cover' && !isSelected;
    const halfCut = isCover && engineCoverMode === 'half_cutaway';
    const wireframe = visualizationMode === 'wireframe';
    const transparent =
      ghost || visualizationMode === 'transparent' || visualizationMode === 'xray';
    let opacity = 1;
    if (ghost) opacity = 0.16;
    else if (visualizationMode === 'xray') opacity = 0.35;
    else if (visualizationMode === 'transparent') opacity = 0.55;
    return {
      isSelected,
      visible: !hidden,
      wireframe,
      transparent,
      opacity,
      clippingPlanes: halfCut ? [halfCutPlane] : [],
    };
  };

  const pCrank = evalPart('ice_crankshaft');
  const pPistons = evalPart('ice_pistons_rods');
  const pBlock = evalPart('ice_block', true);
  const pHeads = evalPart('ice_heads', true);
  const pManifolds = evalPart('ice_manifolds');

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

  return (
    <group>
      {/* 1. Forged Crankshaft, Counterweight Webs, Ring-Gear Flywheel & Harmonic Damper */}
      <group
        ref={(el) => {
          partRefs.current.ice_crankshaft = el;
        }}
        onClick={(e) => handleClick('ice_crankshaft', e)}
      >
        <group ref={crankGroupRef}>
          {/* Precision ground main journal shaft */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[rMainJournal * 0.55, rMainJournal * 0.55, engLen + 0.12, 24]} />
            <meshStandardMaterial
              color={pCrank.isSelected ? '#00D9FF' : '#94A3B8'}
              metalness={0.9}
              roughness={0.2}
              wireframe={pCrank.wireframe}
            />
          </mesh>

          {/* Rear Lightened Flywheel with Machined Ring Gear & Clutch Bolt Pattern */}
          <group position={[-engLen * 0.5 - 0.045, 0, 0]}>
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
                  position={[-0.015, Math.cos(ba) * rFlywheel * 0.56, Math.sin(ba) * rFlywheel * 0.56]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.007, 0.007, 0.012, 6]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
                </mesh>
              );
            })}
          </group>

          {/* Front Multi-Ribbed Harmonic Damper Pulley + Timing Sprocket */}
          <group position={[engLen * 0.5 + 0.042, 0, 0]}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rBore * 0.62, rBore * 0.62, 0.026, 28]} />
              <meshStandardMaterial color="#1E293B" metalness={0.62} roughness={0.38} />
            </mesh>
            <mesh position={[0.008, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rBore * 0.42, rBore * 0.42, 0.014, 24]} />
              <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.2} />
            </mesh>
            {[0, 1, 2, 3, 4, 5].map((bi) => {
              const ba = (bi / 6) * Math.PI * 2;
              return (
                <mesh
                  key={bi}
                  position={[0.018, Math.cos(ba) * rBore * 0.34, Math.sin(ba) * rBore * 0.34]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.005, 0.005, 0.008, 6]} />
                  <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.16} />
                </mesh>
              );
            })}
            <mesh position={[-0.022, 0, 0]} geometry={cadGeoms.crankSprocketGeom}>
              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
            </mesh>
          </group>

          {/* Crankpins flanked by Twin Forged Teardrop Counterweight Cheeks */}
          {kin.cylinders.map((c) => {
            const cx = c.axialXMm * MM_TO_SCENE;
            const py = rCrank * Math.cos(c.crankThrowRad);
            const pz = rCrank * Math.sin(c.crankThrowRad);
            return (
              <group key={c.index}>
                <mesh position={[cx, py, pz]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rCrankPin * 0.68, rCrankPin * 0.68, rBore * 0.42, 18]} />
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
        {renderLabel('ice_crankshaft', [-engLen * 0.5, -rBore * 1.65, 0])}
      </group>

      {/* 2. Forged 3-Ring Pistons, Wrist Pins & Tapered H-Beam Connecting Rods */}
      <group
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
              {/* Machined Compression Crown (y = 0..+pistonCompH from wrist pin) */}
              <mesh position={[0, pistonCompH * 0.5, 0]}>
                <cylinderGeometry args={[rBore * 0.96, rBore * 0.96, pistonCompH, 28]} />
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#E2E8F0'}
                  metalness={0.88}
                  roughness={0.2}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
              {/* Tapered Forged Skirt (y = 0..-pistonSkirtH below wrist pin) */}
              <mesh position={[0, -pistonSkirtH * 0.5, 0]}>
                <cylinderGeometry args={[rBore * 0.91, rBore * 0.87, pistonSkirtH, 24]} />
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#CBD5E1'}
                  metalness={0.82}
                  roughness={0.26}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
              {/* 3 Distinct Piston Rings (2 Compression + 1 Oil Control) */}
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
              {/* Hardened Steel Wrist / Gudgeon Pin */}
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rWristPin * 0.72, rWristPin * 0.72, rBore * 1.48, 16]} />
                <meshStandardMaterial color="#94A3B8" metalness={0.94} roughness={0.14} />
              </mesh>
            </group>

            {/* Tapered H-Beam Connecting Rod with Big-End Journal & ARP Cap Bolts */}
            <group
              ref={(el) => {
                rodRefs.current[idx] = el;
              }}
            >
              {/* Tapered H-Beam Shank */}
              <mesh geometry={cadGeoms.rodBeamGeom}>
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#94A3B8'}
                  metalness={0.88}
                  roughness={0.24}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
              {/* Small-End Wrist Eye */}
              <mesh position={[0, lRod * 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rBore * 0.29, rBore * 0.29, rBore * 0.24, 16]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
              </mesh>
              {/* Big-End Bearing Journal + Split Cap */}
              <mesh position={[0, -lRod * 0.5, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[rCrank * 0.5, rCrank * 0.5, rBore * 0.26, 20]} />
                <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.24} />
              </mesh>
              {/* Twin Forged Cap Bolts */}
              {[-rBore * 0.24, rBore * 0.24].map((bz) => (
                <mesh key={bz} position={[0, -lRod * 0.5, bz]}>
                  <cylinderGeometry args={[0.0045, 0.0045, rCrank * 0.68, 6]} />
                  <meshStandardMaterial color="#D97706" metalness={0.9} roughness={0.2} />
                </mesh>
              ))}
            </group>
          </React.Fragment>
        ))}
        {renderLabel('ice_pistons_rods', [0, headDist + 0.14, 0])}
      </group>

      {/* 3. Cast Aluminum Crankcase, Finned Sump Oil Pan & Honed Cooling-Rib Cylinder Sleeves */}
      <group
        visible={pBlock.visible}
        ref={(el) => {
          partRefs.current.ice_block = el;
        }}
        onClick={(e) => handleClick('ice_block', e)}
      >
        {isRadial ? (
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[cylBaseR * 0.92, cylBaseR * 0.92, rBore * 2.1, 28]} />
            <meshStandardMaterial
              color={pBlock.isSelected ? '#00D9FF' : '#475569'}
              metalness={0.78}
              roughness={0.34}
              wireframe={pBlock.wireframe}
              transparent={pBlock.transparent}
              opacity={pBlock.opacity}
              clippingPlanes={pBlock.clippingPlanes}
            />
          </mesh>
        ) : (
          <group>
            {/* Upper Ribbed Cast Crankcase Skirt */}
            <mesh position={[0, -cylBaseR * 0.28, 0]}>
              <boxGeometry args={[engLen + 0.03, cylBaseR * 0.42, rBore * 2.25]} />
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#475569'}
                metalness={0.74}
                roughness={0.38}
                wireframe={pBlock.wireframe}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
            {/* Stepped Deep Oil Sump Pan + Cooling Fins */}
            <mesh position={[0, -cylBaseR * 0.52 - sumpDepth * 0.5, 0]}>
              <boxGeometry args={[engLen * 0.94, sumpDepth, rBore * 1.88]} />
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#1E293B'}
                metalness={0.62}
                roughness={0.44}
                wireframe={pBlock.wireframe}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
            {[-0.6, -0.3, 0, 0.3, 0.6].map((fz) => (
              <mesh key={fz} position={[0, -cylBaseR * 0.54 - sumpDepth, fz * rBore]}>
                <boxGeometry args={[engLen * 0.88, 0.008, 0.006]} />
                <meshStandardMaterial color="#334155" metalness={0.72} roughness={0.36} />
              </mesh>
            ))}
          </group>
        )}

        {/* Honed Cylinder Liners + Water-Jacket Cooling Collars */}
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
                  />
                </mesh>
              ))}
            </group>
          );
        })}
        {renderLabel('ice_block', [0, -rBore * 1.45, 0])}
      </group>

      {/* 4. DOHC Pent-Roof Cylinder Heads, 0.5x Live Camshafts, Animated 4-Valve Springs & Crimson Cam Covers */}
      <group
        ref={(el) => {
          partRefs.current.ice_heads = el;
        }}
        onClick={(e) => handleClick('ice_heads', e)}
      >
        {/* Per-Cylinder Cast Head, 4 Animated Poppet Valves & 4 Helical Springs */}
        {kin.cylinders.map((c, idx) => {
          const uy = Math.cos(c.bankAngleRad);
          const uz = Math.sin(c.bankAngleRad);
          const vBaseY = headDist - 0.015;
          return (
            <group
              key={c.index}
              position={[c.axialXMm * MM_TO_SCENE, headDist * uy, headDist * uz]}
              rotation={[c.bankAngleRad, 0, 0]}
            >
              {/* Machined Aluminum Pent-Roof Cylinder Head Block */}
              <mesh visible={pHeads.visible}>
                <boxGeometry args={[rBore * 2.12, headCastingH, rBore * 2.02]} />
                <meshStandardMaterial
                  color={pHeads.isSelected ? '#00D9FF' : '#B4BECA'}
                  metalness={0.82}
                  roughness={0.26}
                  wireframe={pHeads.wireframe}
                  transparent={pHeads.transparent}
                  opacity={pHeads.opacity}
                  clippingPlanes={pHeads.clippingPlanes}
                />
              </mesh>

              {/* Pair of Animated Intake Valves + Springs (mirrored into V-valley for V/Boxer) */}
              {(() => {
                const zS = isVOrBoxer && c.bankIndex === 1 ? -1 : 1;
                return (
                  <>
                    <group position={[0, 0.012, zS * rBore * 0.34]} rotation={[zS * 0.26, 0, 0]}>
                      <group
                        ref={(el) => {
                          intakeValveRefs.current[idx] = el;
                        }}
                      >
                        {[-rBore * 0.34, rBore * 0.34].map((vx) => (
                          <group key={vx} position={[vx, 0, 0]}>
                            <mesh position={[0, valveLen * 0.38, 0]}>
                              <cylinderGeometry args={[rBore * 0.036, rBore * 0.036, valveLen, 8]} />
                              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                            </mesh>
                            <mesh position={[0, -valveLen * 0.14, 0]}>
                              <cylinderGeometry args={[rValveIn * 0.45, rValveIn * 0.12, 0.007, 16]} />
                              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                            </mesh>
                          </group>
                        ))}
                      </group>
                      <group
                        ref={(el) => {
                          intakeSpringRefs.current[idx] = el;
                        }}
                        position={[0, 0.008, 0]}
                      >
                        {[-rBore * 0.34, rBore * 0.34].map((vx) => (
                          <mesh key={vx} position={[vx, 0, 0]} geometry={cadGeoms.springGeom}>
                            <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                          </mesh>
                        ))}
                      </group>
                    </group>

                    <group position={[0, 0.012, -zS * rBore * 0.34]} rotation={[-zS * 0.26, 0, 0]}>
                      <group
                        ref={(el) => {
                          exhaustValveRefs.current[idx] = el;
                        }}
                      >
                        {[-rBore * 0.34, rBore * 0.34].map((vx) => (
                          <group key={vx} position={[vx, 0, 0]}>
                            <mesh position={[0, valveLen * 0.38, 0]}>
                              <cylinderGeometry args={[rBore * 0.036, rBore * 0.036, valveLen, 8]} />
                              <meshStandardMaterial color="#E2E8F0" metalness={0.94} roughness={0.14} />
                            </mesh>
                            <mesh position={[0, -valveLen * 0.14, 0]}>
                              <cylinderGeometry args={[rValveEx * 0.45, rValveEx * 0.12, 0.007, 16]} />
                              <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.22} />
                            </mesh>
                          </group>
                        ))}
                      </group>
                      <group
                        ref={(el) => {
                          exhaustSpringRefs.current[idx] = el;
                        }}
                        position={[0, 0.008, 0]}
                      >
                        {[-rBore * 0.34, rBore * 0.34].map((vx) => (
                          <mesh key={vx} position={[vx, 0, 0]} geometry={cadGeoms.springGeom}>
                            <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.24} />
                          </mesh>
                        ))}
                      </group>
                    </group>
                  </>
                );
              })()}
              {/* Suppress unused vBaseY lint if needed */}
              <group position={[0, vBaseY - vBaseY, 0]} />
            </group>
          );
        })}

        {/* Per-Bank 0.5x Overhead Camshafts, Lobes, Sprockets, Belt Loops & Contoured DOHC Valve Covers */}
        {banks.map((b, bi) => {
          const uy = Math.cos(b.bankAngleRad);
          const uz = Math.sin(b.bankAngleRad);
          const camDist = camDeckDist;
          const camBarLen = Math.max(rBore * 1.4, b.maxX - b.minX + rBore * 1.45);
          const zS = isVOrBoxer && b.bankIndex === 1 ? -1 : 1;
          const camZOff = zS * rBore * 0.44;
          return (
            <React.Fragment key={b.bankIndex}>
              <group
                position={[b.midX, camDist * uy, camDist * uz]}
                rotation={[b.bankAngleRad, 0, 0]}
              >
                {/* Intake Camshaft (0.5x rotation) */}
                <group
                  ref={(el) => {
                    bankCamInRefs.current[bi] = el;
                  }}
                  position={[0, 0, camZOff]}
                >
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rBore * 0.11, rBore * 0.11, camBarLen, 14]} />
                    <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                  </mesh>
                  {b.cylinders.map((c) => {
                    const lx = c.axialXMm * MM_TO_SCENE - b.midX;
                    const peakDeg = (c.firingPhaseDeg + 465) * 0.5;
                    const lobeAngle = Math.PI - (peakDeg * Math.PI) / 180;
                    return [-rBore * 0.34, rBore * 0.34].map((dx) => (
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
                  <mesh position={[camBarLen * 0.5, 0, 0]} geometry={cadGeoms.camSprocketGeom}>
                    <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.26} />
                  </mesh>
                </group>

                {/* Exhaust Camshaft (0.5x rotation) */}
                <group
                  ref={(el) => {
                    bankCamExRefs.current[bi] = el;
                  }}
                  position={[0, 0, -camZOff]}
                >
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[rBore * 0.11, rBore * 0.11, camBarLen, 14]} />
                    <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                  </mesh>
                  {b.cylinders.map((c) => {
                    const lx = c.axialXMm * MM_TO_SCENE - b.midX;
                    const peakDeg = (c.firingPhaseDeg + 255) * 0.5;
                    const lobeAngle = Math.PI - (peakDeg * Math.PI) / 180;
                    return [-rBore * 0.34, rBore * 0.34].map((dx) => (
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
                  <mesh position={[camBarLen * 0.5, 0, 0]} geometry={cadGeoms.camSprocketGeom}>
                    <meshStandardMaterial color="#64748B" metalness={0.86} roughness={0.26} />
                  </mesh>
                </group>

                {/* Contoured Crimson DOHC Valve Cover + Coil-on-Plug Packs (Respects Cover Cutaway) */}
                <group visible={pHeads.visible} position={[0, -0.008, 0]}>
                  <mesh geometry={cadGeoms.coverGeoms[bi]}>
                    <meshStandardMaterial
                      color={pHeads.isSelected ? '#00D9FF' : '#B91C1C'}
                      metalness={0.46}
                      roughness={0.28}
                      wireframe={pHeads.wireframe}
                      transparent={pHeads.transparent}
                      opacity={pHeads.opacity}
                      clippingPlanes={pHeads.clippingPlanes}
                    />
                  </mesh>
                  {b.cylinders.map((c) => (
                    <mesh
                      key={c.index}
                      position={[c.axialXMm * MM_TO_SCENE - b.midX, 0.032, 0]}
                    >
                      <boxGeometry args={[rBore * 0.38, 0.018, rBore * 0.32]} />
                      <meshStandardMaterial
                        color="#111827"
                        metalness={0.35}
                        roughness={0.48}
                        transparent={pHeads.transparent}
                        opacity={pHeads.opacity}
                      />
                    </mesh>
                  ))}
                  {/* Machined Billet Oil Filler Cap on first bank */}
                  {bi === 0 && !isRadial && (
                    <mesh position={[-camBarLen * 0.34, 0.044, camZOff * 0.58]}>
                      <cylinderGeometry args={[rBore * 0.22, rBore * 0.24, 0.014, 16]} />
                      <meshStandardMaterial
                        color="#CBD5E1"
                        metalness={0.9}
                        roughness={0.2}
                        transparent={pHeads.transparent}
                        opacity={pHeads.opacity}
                      />
                    </mesh>
                  )}
                </group>
              </group>

              {/* Timing Belt / Chain Ribbon connecting Crank to Cam Sprockets */}
              <mesh geometry={cadGeoms.beltGeoms[bi]}>
                <meshStandardMaterial color="#1F2937" metalness={0.22} roughness={0.72} />
              </mesh>
            </React.Fragment>
          );
        })}
      </group>

      {/* 5. Curved Intake Plenum, Swept Tubular Exhaust Headers & Spinning Billet Turbocharger */}
      <group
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
              {/* Swept Tubular Bronze/Titanium Exhaust Header with Load Thermal Glow */}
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
              {/* Curved Intake Runner */}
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

        {/* Contoured Intake Surge Tank / Plenum & Exhaust Collector Pipes per Bank */}
        {!isRadial &&
          banks.map((b) => {
            const uy = Math.cos(b.bankAngleRad);
            const uz = Math.sin(b.bankAngleRad);
            const wy = -uz;
            const wz = uy;
            const zS = isVOrBoxer && b.bankIndex === 1 ? -1 : 1;
            const pLen = Math.max(rBore * 1.8, b.maxX - b.minX + rBore * 1.4);
            const inY = camDeckDist + rBore * 0.62;
            const inZ = zS * rBore * 0.96;
            const exY = headDist - rBore * 0.74;
            const exZ = -zS * rBore * 2.08;
            return (
              <React.Fragment key={b.bankIndex}>
                {/* Cast Aluminum Intake Plenum Log */}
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

        {/* Boosted Turbocharger Assembly with Live Spinning 8-Blade Billet Compressor Wheel */}
        {pistonParams.boostBar > 0.05 && (
          <group position={[-engLen * 0.5 - 0.14, headDist * 0.48, -rBore * 1.55]}>
            {/* Snail Compressor Housing */}
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rBore * 0.58, rBore * 0.28, 16, 28]} />
              <meshStandardMaterial
                color={pManifolds.isSelected ? '#00D9FF' : '#CBD5E1'}
                metalness={0.86}
                roughness={0.22}
              />
            </mesh>
            {/* Turbine Hot-Side Volute */}
            <mesh position={[rBore * 0.52, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rBore * 0.52, rBore * 0.24, 14, 24]} />
              <meshStandardMaterial color="#78350F" metalness={0.8} roughness={0.36} />
            </mesh>
            {/* Center Cartridge Bearing Housing */}
            <mesh position={[rBore * 0.26, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[rBore * 0.28, rBore * 0.28, rBore * 0.52, 16]} />
              <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.28} />
            </mesh>
            {/* Spinning 8-Blade Billet Compressor Inducer */}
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
                    position={[0, Math.sin(ang) * rBore * 0.24, Math.cos(ang) * rBore * 0.24]}
                    rotation={[-ang, 0.35, 0]}
                  >
                    <boxGeometry args={[rBore * 0.12, rBore * 0.32, 0.004]} />
                    <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.16} />
                  </mesh>
                );
              })}
            </group>
          </group>
        )}
      </group>

      {/* 6. 4-Stroke Combustion Flame, Spark Ignition, Intake Air Swirl & Exhaust Plume FX */}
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
