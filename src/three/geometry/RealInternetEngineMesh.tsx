import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import type { VisualizationMode } from '@/stores/useAppStore';
import { animationRuntime } from '../animationRuntime';
import {
  applyRigTransform,
  applySeamlessLoopBeltUVs,
  classify2JzPart,
  classifyGenericSpinPart,
  classifyTwoCylPart,
  createAnimatedBeltTexture,
  describeRigMode,
  detectEngineRigMode,
  isInline4HousingShell,
  loadRigJson,
  type Inline4AtlasRig,
  type Inline62JzRig,
  type WrappedPart,
} from './engineKinematicsRig';
import {
  CylinderFourStrokeFx,
  ExternalFlowAndPlumeFx,
  type CylinderChamberAnchor,
  type FlowAnchor,
} from './EngineCombustionEffects';

interface RealInternetEngineMeshProps {
  glbUrl: string;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  engineRunning: boolean;
  engineThrottlePct: number;
  targetSpool?: number;
  maxRpm?: number;
  engineCoverMode: EngineCoverMode;
  explodeProgress: number;
  onRigSummaryChange?: (summary: string) => void;
  showCombustionFx?: boolean;
  isDiesel?: boolean;
  boostBar?: number;
  ignitionAdvanceDeg?: number;
  exhaustGasTempC?: number;
}

const mThrottleA = new THREE.Matrix4();
const mThrottleB = new THREE.Matrix4();
const mThrottleC = new THREE.Matrix4();
const SELECTED_HIGHLIGHT_COLOR = new THREE.Color('#00D9FF');

interface DynoCouplingConfig {
  axis: 'x' | 'y' | 'z';
  position: [number, number, number];
  radius: number;
  kind: 'spinner_cone' | 'bolt_ring' | 'dyno_flange';
  ratio: number;
}

/**
 * True internal 90 deg L-Twin crankshaft, shared crankpin, dual H-beam con-rods & forged pistons
 * aligned to vtwin-moto.glb's exact cylinder banks (visible in Ghost Block, Half Cutaway & Internal Only).
 */
function VTwinInternalAssembly({
  crankDegRef,
}: {
  crankDegRef: React.MutableRefObject<number>;
}) {
  const crankRef = useRef<THREE.Group>(null);
  const rodLRef = useRef<THREE.Group>(null);
  const rodRRef = useRef<THREE.Group>(null);
  const pistonLRef = useRef<THREE.Group>(null);
  const pistonRRef = useRef<THREE.Group>(null);

  const rCrank = 0.088;
  const lRod = 0.335;
  const rBore = 0.132;
  const pistonH = 0.145;
  const bankCos = Math.SQRT1_2; // cos(45 deg)
  const bankSin = Math.SQRT1_2; // sin(45 deg)

  useFrame(() => {
    const thetaRad = (crankDegRef.current * Math.PI) / 180;
    if (crankRef.current) {
      crankRef.current.rotation.z = thetaRad;
    }

    // Shared crankpin in XY plane (at thetaRad = 0, pin points along +X/+Y or +Y)
    const pinX = -rCrank * Math.sin(thetaRad);
    const pinY = rCrank * Math.cos(thetaRad);

    // Left bank unit axis: uL = (-sin45, cos45); Right bank unit axis: uR = (+sin45, cos45)
    const solveBank = (ux: number, uy: number, pGrp: THREE.Group | null, rGrp: THREE.Group | null) => {
      const proj = pinX * ux + pinY * uy;
      const perp = pinX * -uy + pinY * ux;
      const reach = Math.sqrt(Math.max(1e-5, lRod * lRod - perp * perp));
      const wristS = proj + reach;
      const wx = ux * wristS;
      const wy = uy * wristS;
      if (pGrp) {
        pGrp.position.set(wx, wy, 0);
        pGrp.rotation.z = Math.atan2(-ux, uy);
      }
      if (rGrp) {
        rGrp.position.set((pinX + wx) * 0.5, (pinY + wy) * 0.5, 0);
        rGrp.rotation.z = Math.atan2(-(wx - pinX), wy - pinY);
      }
    };

    solveBank(-bankSin, bankCos, pistonLRef.current, rodLRef.current);
    solveBank(bankSin, bankCos, pistonRRef.current, rodRRef.current);
  });

  return (
    <group position={[-0.101, -0.114, -0.052]} rotation={[-0.13, 0, 0]}>
      {/* Forged Crankshaft + Twin Counterweight Webs + Shared Crankpin along Z */}
      <group ref={crankRef}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.048, 0.048, 0.52, 20]} />
          <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.22} />
        </mesh>
        {[-0.085, 0.085].map((wz, wi) => (
          <mesh key={wi} position={[0, -0.028, wz]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.145, 0.145, 0.042, 24]} />
            <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.3} />
          </mesh>
        ))}
        {/* Shared offset crankpin at (0, rCrank, 0) */}
        <mesh position={[0, rCrank, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.042, 0.042, 0.14, 18]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.18} />
        </mesh>
        {/* Front primary drive pinion gear */}
        <mesh position={[0, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.092, 0.092, 0.036, 16]} />
          <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.22} />
        </mesh>
      </group>

      {/* Left & Right Bank Connecting Rods (slightly staggered in Z like fork-and-blade / side-by-side L-Twin) */}
      {[
        { ref: rodLRef, zOff: -0.026 },
        { ref: rodRRef, zOff: 0.026 },
      ].map((rCfg, ri) => (
        <group key={ri} position={[0, 0, rCfg.zOff]}>
          <group ref={rCfg.ref}>
            <mesh>
              <boxGeometry args={[0.046, lRod, 0.032]} />
              <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.26} />
            </mesh>
            <mesh position={[0, -lRod * 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.056, 0.056, 0.044, 18]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
            </mesh>
            <mesh position={[0, lRod * 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.036, 0.036, 0.042, 16]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.22} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Left & Right Bank Forged Pistons with 3 Compression/Oil Rings */}
      {[pistonLRef, pistonRRef].map((pRef, pi) => (
        <group key={pi} position={[0, 0, pi === 0 ? -0.026 : 0.026]}>
          <group ref={pRef}>
            <mesh position={[0, pistonH * 0.25, 0]}>
              <cylinderGeometry args={[rBore, rBore, pistonH, 26]} />
              <meshStandardMaterial color="#E2E8F0" metalness={0.88} roughness={0.2} />
            </mesh>
            {[0.48, 0.34, 0.2].map((f, rIdx) => (
              <mesh key={rIdx} position={[0, pistonH * f, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[rBore * 1.01, 0.008, 6, 26]} />
                <meshStandardMaterial
                  color={rIdx === 2 ? '#D97706' : '#334155'}
                  metalness={0.92}
                  roughness={0.2}
                />
              </mesh>
            ))}
          </group>
        </group>
      ))}
    </group>
  );
}

export function RealInternetEngineMesh({
  glbUrl,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  engineRunning,
  engineThrottlePct,
  targetSpool,
  maxRpm = 8000,
  engineCoverMode,
  explodeProgress,
  onRigSummaryChange,
  showCombustionFx = true,
  isDiesel = false,
  boostBar = 0,
  ignitionAdvanceDeg = 22,
  exhaustGasTempC = 650,
}: RealInternetEngineMeshProps) {
  const gltf = useGLTF(glbUrl);
  const rigMode = detectEngineRigMode(glbUrl);
  const rootRef = useRef<THREE.Group>(null);
  const fixtureGroupRef = useRef<THREE.Group>(null);
  const secondaryFixtureRef = useRef<THREE.Group>(null);
  const crankDegRef = useRef(0);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const halfCutPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.02), []);

  const [i4Rig, setI4Rig] = useState<Inline4AtlasRig | null>(null);
  const [twoJzRig, setTwoJzRig] = useState<Inline62JzRig | null>(null);

  useEffect(() => {
    onRigSummaryChange?.(describeRigMode(rigMode));
  }, [rigMode, onRigSummaryChange]);

  useEffect(() => {
    let alive = true;
    if (rigMode === 'inline4_atlas') {
      loadRigJson<Inline4AtlasRig>('/models/engines/inline4-atlas-rig.json')
        .then((d) => {
          if (alive) setI4Rig(d);
        })
        .catch(() => {});
    } else if (rigMode === 'inline6_2jz') {
      loadRigJson<Inline62JzRig>('/models/engines/inline6-2jz-rig.json')
        .then((d) => {
          if (alive) setTwoJzRig(d);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [rigMode]);

  const {
    clonedScene,
    normScale,
    centerOffset,
    parts,
    hasEmbeddedAnims,
    beltTextures,
    createdMaterials,
    createdGeometries,
    primaryFixture,
    secondaryFixture,
    torqueAxis,
    fxChambers,
    intakeFlowAnchor,
    exhaustFlowAnchor,
  } = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = Math.min(2.05 / maxDim, 1.24 / Math.max(size.y, 0.001));

    const offset = new THREE.Vector3(
      -center.x * scale,
      -0.62 - box.min.y * scale,
      -center.z * scale
    );

    const createdBeltTextures: Array<{ tex: THREE.CanvasTexture; ratio: number }> = [];
    const createdMats: THREE.Material[] = [];
    const createdGeos: THREE.BufferGeometry[] = [];
    const meshes: THREE.Mesh[] = [];
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes.push(obj);
    });

    const wrappedParts: WrappedPart[] = [];
    for (let idx = 0; idx < meshes.length; idx++) {
      const mesh = meshes[idx];
      const parent = mesh.parent;
      if (!parent) continue;

      mesh.updateMatrixWorld(true);
      parent.updateMatrixWorld(true);
      const wParent = parent.matrixWorld.clone();
      const wParentInv = wParent.clone().invert();
      const mBox = new THREE.Box3().setFromObject(mesh);
      const mCenter = mBox.getCenter(new THREE.Vector3());
      const mSize = mBox.getSize(new THREE.Vector3());

      const rawName = mesh.name || parent.name || `Part_${idx + 1}`;
      const parentName = parent.name || '';
      mesh.name = rawName;
      const ln = rawName.toLowerCase();

      // Ensure photogrammetry/scanned GLBs without vertex normals (e.g. ev-tesla-motor, bldc-hub) compute smooth normals
      if (mesh.geometry && !mesh.geometry.attributes.normal) {
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.computeVertexNormals();
        createdGeos.push(mesh.geometry);
      }

      const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      let mat: THREE.MeshStandardMaterial;
      if (rawMat && rawMat instanceof THREE.MeshPhysicalMaterial) {
        const phys = rawMat as THREE.MeshPhysicalMaterial;
        const hadTrans = (phys.transmission ?? 0) > 0.05;
        mat = new THREE.MeshStandardMaterial({
          color: phys.color ? phys.color.clone() : new THREE.Color('#B8C2CE'),
          map: phys.map ?? null,
          normalMap: phys.normalMap ?? null,
          roughnessMap: phys.roughnessMap ?? null,
          metalnessMap: phys.metalnessMap ?? null,
          metalness: hadTrans ? 0.15 : phys.metalness ?? 0.65,
          roughness: hadTrans ? 0.18 : phys.roughness ?? 0.35,
          transparent: hadTrans || phys.transparent,
          opacity: hadTrans ? 0.28 : phys.opacity ?? 1,
        });
      } else if (rawMat && rawMat instanceof THREE.MeshStandardMaterial) {
        mat = rawMat.clone();
      } else if (rawMat) {
        const basic = rawMat as THREE.MeshBasicMaterial;
        mat = new THREE.MeshStandardMaterial({
          color: basic.color ? basic.color.clone() : new THREE.Color('#D1D5DB'),
          map: basic.map ?? null,
          emissiveMap: basic.map ?? null,
          emissive: basic.map ? new THREE.Color('#FFFFFF') : new THREE.Color('#000000'),
          emissiveIntensity: basic.map ? 0.32 : 0,
          metalness: basic.map ? 0.24 : 0.78,
          roughness: basic.map ? 0.56 : 0.3,
        });
      } else {
        mat = new THREE.MeshStandardMaterial({
          color: '#A8B2BF',
          metalness: 0.78,
          roughness: 0.3,
        });
      }

      if (!mat.map) {
        mat.metalness = Math.max(0.25, mat.metalness ?? 0.65);
        mat.roughness = Math.min(0.68, mat.roughness ?? 0.35);
      }
      mat.envMapIntensity = 1.25;

      // Detect belt & timing chain meshes on i4 & 2jz and apply seamless animated ribbed texture
      const isBeltOrChain =
        (rigMode === 'inline4_atlas' && (ln === 'belt' || ln === 'chain')) ||
        (rigMode === 'inline6_2jz' && ln.includes('courroie')) ||
        (rigMode === 'inline6_2jz_full' &&
          (ln === 'timing_belt' || ln === 'serp_belt_left' || ln === 'serp_belt_right'));
      const beltPlane: 'yz' | 'xy' =
        rigMode === 'inline6_2jz' || rigMode === 'inline6_2jz_full' ? 'xy' : 'yz';

      if (rigMode === 'inline6_2jz_full' && ln === 'cam_cover_clear') {
        mat.transparent = true;
        mat.opacity = 0.24;
        mat.roughness = 0.14;
        mat.metalness = 0.1;
        mat.depthWrite = false;
      }

      if (isBeltOrChain) {
        const isChain = ln === 'chain';
        const prevGeo = mesh.geometry;
        applySeamlessLoopBeltUVs(mesh, beltPlane);
        if (mesh.geometry && mesh.geometry !== prevGeo) {
          createdGeos.push(mesh.geometry);
        }
        const tex = createAnimatedBeltTexture(isChain ? 'timing_chain' : 'ribbed_belt');
        mat.map = tex;
        mat.color.set('#FFFFFF');
        mat.metalness = isChain ? 0.72 : 0.18;
        mat.roughness = isChain ? 0.32 : 0.75;
        createdBeltTextures.push({ tex, ratio: isChain ? 1.8 : 2.2 });
      }

      createdMats.push(mat);
      mesh.material = mat;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const wrapper = new THREE.Group();
      wrapper.name = `KinWrap_${rawName}_${idx}`;
      wrapper.matrixAutoUpdate = false;
      wrapper.matrix.identity();
      if (rigMode !== 'native_anim') {
        parent.add(wrapper);
        parent.remove(mesh);
        wrapper.add(mesh);
      }

      const radialDir = mCenter.clone().sub(center);
      if (radialDir.lengthSq() < 1e-6) radialDir.set(0, 1, 0);
      else radialDir.normalize();

      let explodeVec = radialDir.clone().multiplyScalar(0.18 / scale);
      let isOuterCover = false;

      if (rigMode === 'v12_supercar') {
        const v12OuterSet = new Set([
          'object_4',
          'object_16',
          'object_17',
          'object_19',
          'object_20',
          'object_24',
          'object_28',
          'object_31',
          'object_33',
          'object_37',
        ]);
        isOuterCover =
          v12OuterSet.has(ln) ||
          (mSize.x > 1.4 && mSize.z > 1.3) ||
          mCenter.z < 0.72;
        explodeVec = new THREE.Vector3(
          (mCenter.x - center.x) * 0.18,
          (mCenter.y - center.y) * 0.25 + (isOuterCover ? -0.18 : 0.12),
          (mCenter.z - center.z) * 0.18
        );
      } else if (rigMode === 'radial_7cyl') {
        const pn = parentName.toLowerCase();
        if (pn.includes('coverfront') || mCenter.z > 0.32) {
          isOuterCover = true;
          explodeVec = new THREE.Vector3(0, 0, 0.36);
        } else if (pn.includes('exhaust') || mCenter.z < -0.15) {
          explodeVec = new THREE.Vector3(0, 0, -0.3);
        } else {
          const rxy = new THREE.Vector2(mCenter.x, mCenter.y);
          if (rxy.lengthSq() > 0.04) {
            rxy.normalize();
            explodeVec = new THREE.Vector3(rxy.x * 0.32, rxy.y * 0.32, 0);
          } else {
            explodeVec = new THREE.Vector3(0, 0, 0);
          }
        }
      }

      const generic = classifyGenericSpinPart(rigMode, rawName, parentName, mCenter);
      if (generic.isOuter) {
        isOuterCover = true;
      }
      const isHousingShell =
        generic.isHousingShell !== undefined ? generic.isHousingShell : isOuterCover;

      wrappedParts.push({
        mesh,
        wrapper,
        wParent,
        wParentInv,
        name: rawName,
        parentName,
        centerScene: mCenter,
        baseColor: mat.color.clone(),
        baseMetalness: mat.metalness,
        baseRoughness: mat.roughness,
        baseOpacity: mat.opacity,
        baseTransparent: mat.transparent,
        baseSide: mat.side,
        isOuterCover,
        isHousingShell,
        isBeltOrChain,
        beltPlane,
        spinSpec: generic.spinSpec,
        explodeVec,
      });
    }

    // Precision-aligned rotating mechanical drive fixture per model so EVERY CAD GLB has real rotational motion
    let fix1: DynoCouplingConfig | null = null;
    let fix2: DynoCouplingConfig | null = null;
    if (rigMode === 'radial_7cyl') {
      fix1 = { axis: 'z', position: [0, 0, 0.565], radius: 0.195, kind: 'spinner_cone', ratio: 1.0 };
    } else if (rigMode === 'inline6_turbo') {
      fix1 = { axis: 'z', position: [0, 0, 135.4], radius: 24, kind: 'bolt_ring', ratio: 1.0 };
    } else if (rigMode === 'two_cyl_khronos') {
      fix1 = { axis: 'z', position: [0, 0, 114.2], radius: 28, kind: 'bolt_ring', ratio: -1.0 };
      fix2 = { axis: 'z', position: [0, -100, 11.2], radius: 46, kind: 'bolt_ring', ratio: 0.5 };
    } else if (rigMode === 'vtwin_moto') {
      // Brass primary clutch / flywheel drum on both sides of pCylinder61 (c=[0.184, -0.163, 0.026])
      fix1 = { axis: 'z', position: [0.184, -0.163, 0.435], radius: 0.185, kind: 'bolt_ring', ratio: 1.0 };
      fix2 = { axis: 'z', position: [0.184, -0.163, -0.385], radius: 0.175, kind: 'bolt_ring', ratio: 1.0 };
    } else if (rigMode === 'boxer_flat6') {
      fix1 = { axis: 'z', position: [-0.73, 0.219, -6.42], radius: 0.34, kind: 'bolt_ring', ratio: 1.0 };
    } else if (rigMode === 'v12_supercar') {
      fix1 = {
        axis: 'z',
        position: [0.304, 0.68, 1.56],
        radius: 0.115,
        kind: 'dyno_flange',
        ratio: 1.0,
      };
    } else if (rigMode === 'closed_cad_dyno') {
      if (glbUrl.includes('v6-fsi.glb')) {
        fix1 = {
          axis: 'x',
          position: [box.max.x - maxDim * 0.02, box.min.y + size.y * 0.32, center.z],
          radius: maxDim * 0.08,
          kind: 'dyno_flange',
          ratio: 1.0,
        };
      } else if (glbUrl.includes('single-1cyl.glb')) {
        fix1 = {
          axis: 'z',
          position: [center.x + size.x * 0.08, box.min.y + size.y * 0.36, box.max.z + maxDim * 0.015],
          radius: maxDim * 0.095,
          kind: 'dyno_flange',
          ratio: 1.0,
        };
      } else {
        // ev-tesla-motor.glb output shaft coupling
        fix1 = {
          axis: 'z',
          position: [center.x, center.y - size.y * 0.04, box.max.z + maxDim * 0.01],
          radius: maxDim * 0.08,
          kind: 'dyno_flange',
          ratio: 1.0,
        };
      }
    }

    const mechAnims = (gltf.animations ?? []).filter(
      (c) => !c.name.toLowerCase().includes('camera')
    );

    const tAxis: 'x' | 'z' =
      rigMode === 'inline4_atlas' || rigMode === 'bldc_hub' || glbUrl.includes('v6-fsi.glb')
        ? 'x'
        : 'z';

    const isElectricMotor =
      glbUrl.includes('ev-tesla-motor.glb') ||
      glbUrl.includes('bldc-outrunner.glb') ||
      glbUrl.includes('bldc-hub.glb') ||
      glbUrl.includes('ac-motor.glb');

    let chambers: CylinderChamberAnchor[] = [];
    let inAnchor: FlowAnchor | null = null;
    let exAnchor: FlowAnchor | null = null;

    if (!isElectricMotor) {
      if (rigMode === 'inline4_atlas') {
        const fireAt = [0, 540, 180, 360];
        chambers = [-0.144, -0.048, 0.048, 0.144].map((x, idx) => ({
          position: [x, 0.245, 0],
          boreRadius: 0.041,
          strokeLength: 0.086,
          fireAtDeg: fireAt[idx],
        }));
        inAnchor = { pos: [-0.215, 0.2, 0.26], dir: [1, 0, 0], radius: 0.036, span: 0.22 };
        exAnchor = { pos: [0, -0.095, -0.215], dir: [0, -1, 0], radius: 0.035, span: 0.26 };
      } else if (rigMode === 'inline6_2jz_full') {
        const fireAt = [0, 480, 240, 600, 120, 360];
        const zCyls = [-0.14, -0.044, 0.052, 0.148, 0.244, 0.34];
        chambers = zCyls.map((z, idx) => ({
          position: [-0.018, 0.15, z],
          boreRadius: 0.042,
          strokeLength: 0.086,
          fireAtDeg: fireAt[idx],
        }));
        inAnchor = { pos: [0.37, 0.17, -0.35], dir: [-0.7, -0.1, 0.7], radius: 0.075, span: 0.28 };
        exAnchor = { pos: [0.36, 0.06, 0.42], dir: [0.15, -0.15, 0.98], radius: 0.052, span: 0.34 };
      } else if (rigMode === 'inline6_2jz') {
        const phiTdcOffsetDeg = twoJzRig?.phi0Deg?.length ? -twoJzRig.phi0Deg[0] : 48.32;
        const fireAt = [0, 480, 240, 600, 120, 360].map((d) => (d + phiTdcOffsetDeg) % 720);
        const zCyls = [0, -0.0923, -0.1846, -0.2769, -0.3692, -0.4615];
        chambers = zCyls.map((z, idx) => ({
          position: [0, 0.232, z],
          boreRadius: 0.041,
          strokeLength: 0.076,
          fireAtDeg: fireAt[idx],
        }));
        inAnchor = { pos: [0.135, 0.27, -0.23], dir: [-1, -0.15, 0], radius: 0.044, span: 0.26 };
        exAnchor = { pos: [-0.135, 0.26, -0.23], dir: [-1, -0.2, 0], radius: 0.044, span: 0.3 };
      } else if (rigMode === 'two_cyl_khronos') {
        chambers = [
          {
            position: [-225, 0, 0],
            rotation: [0, 0, Math.PI / 2],
            boreRadius: 40,
            strokeLength: 50.6,
            fireAtDeg: 270,
          },
          {
            position: [225, 0, 0],
            rotation: [0, 0, -Math.PI / 2],
            boreRadius: 40,
            strokeLength: 50.6,
            fireAtDeg: 630,
          },
        ];
        inAnchor = { pos: [0, 115, 0], dir: [0, -1, 0], radius: 34, span: 150 };
        exAnchor = { pos: [0, -115, 0], dir: [0, -1, 0], radius: 36, span: 185 };
      } else if (rigMode === 'vtwin_moto') {
        chambers = [
          {
            position: [-0.54, 0.32, -0.109],
            rotation: [-0.13, 0, Math.PI / 4],
            boreRadius: 0.128,
            strokeLength: 0.176,
            fireAtDeg: 45,
          },
          {
            position: [0.34, 0.32, -0.109],
            rotation: [-0.13, 0, -Math.PI / 4],
            boreRadius: 0.128,
            strokeLength: 0.176,
            fireAtDeg: 315,
          },
        ];
        inAnchor = { pos: [-0.1, 0.44, -0.07], dir: [0, -1, 0], radius: 0.088, span: 0.32 };
        exAnchor = { pos: [0.91, 0.76, -0.25], dir: [0.12, 0.52, -0.85], radius: 0.062, span: 0.36 };
      } else {
        inAnchor = {
          pos: [center.x, box.max.y + size.y * 0.03, center.z],
          dir: [0, -1, 0],
          radius: maxDim * 0.065,
          span: maxDim * 0.24,
        };
        exAnchor = {
          pos: [
            center.x,
            rigMode === 'radial_7cyl' ? center.y : box.min.y + size.y * 0.24,
            box.min.z - maxDim * 0.015,
          ],
          dir: rigMode === 'radial_7cyl' ? [0, 0, -1] : [0, -0.2, -1],
          radius: maxDim * 0.06,
          span: maxDim * 0.28,
        };
      }
    }

    return {
      clonedScene: clone,
      normScale: scale,
      centerOffset: offset,
      parts: wrappedParts,
      hasEmbeddedAnims: mechAnims.length > 0 && rigMode === 'native_anim',
      beltTextures: createdBeltTextures,
      createdMaterials: createdMats,
      createdGeometries: createdGeos,
      primaryFixture: fix1,
      secondaryFixture: fix2,
      torqueAxis: tAxis,
      fxChambers: chambers,
      intakeFlowAnchor: inAnchor,
      exhaustFlowAnchor: exAnchor,
    };
  }, [gltf, rigMode, glbUrl]);

  useEffect(() => {
    return () => {
      for (const b of beltTextures) {
        b.tex.dispose();
      }
      for (const m of createdMaterials) {
        m.dispose();
      }
      for (const g of createdGeometries) {
        g.dispose();
      }
    };
  }, [beltTextures, createdMaterials, createdGeometries]);

  useEffect(() => {
    if (rigMode === 'inline4_atlas' && i4Rig) {
      for (const p of parts) {
        const spec = i4Rig.parts[p.name];
        p.atlasSpec = spec;
        p.isHousingShell = isInline4HousingShell(p.name);
        if (spec) {
          p.isOuterCover = spec.layer === 0 && spec.kin === null && !p.isHousingShell;
          if (!p.isBeltOrChain && spec.mat && i4Rig.palette[spec.mat]) {
            const pal = i4Rig.palette[spec.mat];
            p.baseColor = new THREE.Color(pal.c);
            p.baseRoughness = pal.r;
            p.baseMetalness = pal.m;
            if (spec.mat === 'clear') {
              p.baseTransparent = true;
              p.baseOpacity = 0.25;
            }
          }
        }
      }
    } else if (rigMode === 'inline6_2jz' && twoJzRig) {
      for (const p of parts) {
        const cls = classify2JzPart(p.name, p.centerScene.x, p.centerScene.y, p.centerScene.z, twoJzRig);
        p.twoJzRole = cls.role;
        p.explodeVec = cls.explodeVec;
        p.isOuterCover = cls.isOuter;
        p.isHousingShell = cls.isOuter;
      }
    } else if (rigMode === 'two_cyl_khronos') {
      for (const p of parts) {
        const cls = classifyTwoCylPart(p.name, p.centerScene.x);
        p.twoCylRole = cls.role;
        p.explodeVec = cls.explodeVec;
        p.isOuterCover = cls.isOuter;
        p.isHousingShell = cls.isOuter;
      }
    }
  }, [parts, rigMode, i4Rig, twoJzRig]);

  useEffect(() => {
    if (!hasEmbeddedAnims) {
      mixerRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(clonedScene);
    for (const clip of gltf.animations) {
      if (clip.name.toLowerCase().includes('camera')) continue;
      mixer.clipAction(clip).play();
    }
    mixerRef.current = mixer;
    return () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedScene);
      mixerRef.current = null;
    };
  }, [clonedScene, gltf.animations, hasEmbeddedAnims]);

  useEffect(() => {
    for (const item of parts) {
      const mat = item.mesh.material as THREE.MeshStandardMaterial;
      const isSelected = selectedPartId === item.name;
      const wireframe = visualizationMode === 'wireframe';
      const xray = visualizationMode === 'xray';
      const transp = visualizationMode === 'transparent';

      let visible = true;
      let opacity = item.baseOpacity;
      let clipPlanes: THREE.Plane[] = [];
      let side = item.baseSide;

      if (!isSelected) {
        if (engineCoverMode === 'no_cover' && parts.length > 4) {
          if (item.isHousingShell || item.isOuterCover) {
            visible = false;
          }
        } else if (engineCoverMode === 'ghost_cover') {
          if (item.isHousingShell) {
            opacity = Math.min(opacity, 0.16);
          }
        } else if (engineCoverMode === 'half_cutaway') {
          const cutThisPart =
            item.isHousingShell ||
            (rigMode === 'inline4_atlas' && item.name === 'intake_manifold');
          if (cutThisPart) {
            clipPlanes = [halfCutPlane];
            side = THREE.DoubleSide;
          }
        }
      }

      if (xray) opacity = Math.min(opacity, 0.34);
      else if (transp) opacity = Math.min(opacity, 0.52);

      if (visualizationMode === 'isolate' && selectedPartId && !isSelected) {
        visible = false;
      }

      const isTransp = item.baseTransparent || opacity < 0.99;
      const needsShaderRebuild =
        mat.wireframe !== wireframe ||
        mat.transparent !== isTransp ||
        (mat.clippingPlanes?.length ?? 0) !== clipPlanes.length ||
        (clipPlanes.length > 0 && mat.clippingPlanes?.[0] !== clipPlanes[0]) ||
        mat.side !== side;
      item.mesh.visible = visible;
      mat.wireframe = wireframe;
      mat.transparent = isTransp;
      mat.depthWrite = !isTransp;
      mat.opacity = opacity;
      mat.clippingPlanes = clipPlanes;
      mat.side = side;
      mat.color.copy(isSelected ? SELECTED_HIGHLIGHT_COLOR : item.baseColor);
      mat.metalness = isSelected ? 0.5 : item.baseMetalness;
      mat.roughness = isSelected ? 0.25 : item.baseRoughness;
      if (needsShaderRebuild) {
        mat.needsUpdate = true;
      }
    }
  }, [parts, selectedPartId, visualizationMode, engineCoverMode, i4Rig, twoJzRig, rigMode, halfCutPlane]);

  const setFixtureRotation = (
    grp: THREE.Group | null,
    cfg: DynoCouplingConfig | null,
    thetaDeg: number
  ) => {
    if (!grp || !cfg) return;
    const rad = (thetaDeg * cfg.ratio * Math.PI) / 180;
    grp.rotation.set(
      cfg.axis === 'x' ? rad : 0,
      cfg.axis === 'y' ? rad : 0,
      cfg.axis === 'z' ? rad : 0
    );
  };

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const spoolDt = Math.min(0.35, delta);
    const running = engineRunning;
    const throttleNorm = engineThrottlePct / 100;
    const desiredSpool = running
      ? targetSpool ?? (0.12 + 0.88 * throttleNorm)
      : 0;
    const spoolAlpha = 1 - Math.exp(-(running ? 3.8 : 2.6) * spoolDt);
    animationRuntime.spool += (desiredSpool - animationRuntime.spool) * spoolAlpha;
    if (!running && animationRuntime.spool < 0.004) animationRuntime.spool = 0;
    const spool = animationRuntime.spool;
    const rpmScale = Math.max(0.32, Math.min(1.65, maxRpm / 7500));

    if (mixerRef.current) {
      if (spool > 0.004) {
        mixerRef.current.update(dt * (0.28 + 1.65 * spool * rpmScale));
        crankDegRef.current = (crankDegRef.current + dt * (110 + 780 * spool * rpmScale)) % 720;
      }
      if (rootRef.current) {
        if (running) {
          const pRad = (crankDegRef.current * Math.PI) / 180;
          const roll = 0.008 * (0.3 + 0.7 * spool) + Math.sin(pRad * 3) * 0.0025;
          rootRef.current.position.copy(centerOffset);
          rootRef.current.rotation.set(0, 0, roll);
        } else {
          rootRef.current.position.copy(centerOffset);
          rootRef.current.rotation.set(0, 0, 0);
        }
      }
      return;
    }

    if (spool > 0.004) {
      const dDeg = dt * (90 + 480 * spool * rpmScale);
      crankDegRef.current = (crankDegRef.current + dDeg) % 720;
      const revDelta = dDeg / 360;
      for (const b of beltTextures) {
        b.tex.offset.x = (b.tex.offset.x + revDelta * b.ratio) % 1;
      }
    }

    const theta = crankDegRef.current;
    const throttlePlateAngleRad = ((8 + throttleNorm * 77) * Math.PI) / 180;
    const thermalGlow =
      running && showCombustionFx && exhaustGasTempC > 520
        ? Math.min(0.65, ((exhaustGasTempC - 520) / 400) * 0.62 * (0.4 + 0.6 * throttleNorm))
        : 0;

    for (const part of parts) {
      applyRigTransform(part, rigMode, theta, explodeProgress, i4Rig, twoJzRig);

      if (rigMode === 'inline4_atlas') {
        if (part.name === 'throttle_plate' && explodeProgress < 0.01) {
          mThrottleA
            .makeTranslation(-0.211, 0.2, 0.26)
            .multiply(mThrottleB.makeRotationZ(running ? throttlePlateAngleRad : 0.08))
            .multiply(mThrottleC.makeTranslation(0.211, -0.2, -0.26));
          part.wrapper.matrix.copy(part.wParentInv).multiply(mThrottleA).multiply(part.wParent);
          part.wrapper.matrixWorldNeedsUpdate = true;
        }
        if ((part.name === 'exhaust_manifold' || part.name === 'cat') && selectedPartId !== part.name) {
          const m = part.mesh.material as THREE.MeshStandardMaterial;
          if (m.emissiveIntensity !== thermalGlow) {
            m.emissive.set('#EA580C');
            m.emissiveIntensity = thermalGlow;
          }
        }
      } else if (rigMode === 'vtwin_moto' && selectedPartId !== part.name) {
        const lpn = part.parentName.toLowerCase();
        if (
          lpn.includes('pcylinder68') ||
          lpn.includes('pcylinder69') ||
          lpn.includes('pcylinder72') ||
          lpn.includes('pcylinder78')
        ) {
          const m = part.mesh.material as THREE.MeshStandardMaterial;
          if (m.emissiveIntensity !== thermalGlow * 0.72) {
            m.emissive.set('#EA580C');
            m.emissiveIntensity = thermalGlow * 0.72;
          }
        }
      }
    }

    setFixtureRotation(fixtureGroupRef.current, primaryFixture, theta);
    setFixtureRotation(secondaryFixtureRef.current, secondaryFixture, theta);

    if (rootRef.current) {
      if (running) {
        // Subtle physically-grounded engine block torque-reaction roll along crankshaft axis
        const pRad = (theta * Math.PI) / 180;
        const torqueRoll =
          (0.0045 + 0.0085 * throttleNorm) * Math.sin(pRad * 2) * 0.25 +
          0.0055 * throttleNorm;
        rootRef.current.position.set(
          centerOffset.x,
          centerOffset.y + Math.sin(pRad * 4) * 0.0004,
          centerOffset.z
        );
        rootRef.current.rotation.set(
          torqueAxis === 'x' ? torqueRoll : 0,
          0,
          torqueAxis === 'z' ? torqueRoll : 0
        );
      } else {
        rootRef.current.position.copy(centerOffset);
        rootRef.current.rotation.set(0, 0, 0);
      }
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const visibleHit = e.intersections.find(
      (ix) => ix.object instanceof THREE.Mesh && ix.object.visible
    )?.object;
    const hit = visibleHit ?? e.object;
    if (hit && hit.name) {
      onSelectPart(hit.name);
    }
  };

  const renderFixture = (
    cfg: DynoCouplingConfig | null,
    refObj: React.RefObject<THREE.Group | null>
  ) => {
    if (!cfg) return null;
    const r = cfg.radius;
    const alignRot: [number, number, number] =
      cfg.axis === 'x' ? [0, 0, Math.PI / 2] : cfg.axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    return (
      <group position={cfg.position}>
        <group ref={refObj}>
          <group rotation={alignRot}>
            {cfg.kind === 'spinner_cone' ? (
              <>
                <mesh position={[0, r * 0.72, 0]}>
                  <coneGeometry args={[r * 0.86, r * 1.45, 24]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
                </mesh>
                <mesh position={[0, r * 0.06, 0]}>
                  <cylinderGeometry args={[r, r, r * 0.14, 24]} />
                  <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.28} />
                </mesh>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const a = (i / 6) * Math.PI * 2;
                  return (
                    <mesh
                      key={i}
                      position={[Math.cos(a) * r * 0.72, r * 0.16, Math.sin(a) * r * 0.72]}
                    >
                      <cylinderGeometry args={[r * 0.08, r * 0.08, r * 0.1, 6]} />
                      <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.22} />
                    </mesh>
                  );
                })}
                {[0, Math.PI].map((ba, idx) => (
                  <mesh
                    key={idx}
                    position={[Math.cos(ba) * r * 0.5, r * 0.28, Math.sin(ba) * r * 0.5]}
                    rotation={[0, -ba, 0]}
                  >
                    <boxGeometry args={[r * 0.85, r * 0.18, r * 0.24]} />
                    <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.3} />
                  </mesh>
                ))}
              </>
            ) : cfg.kind === 'bolt_ring' ? (
              <>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const a = (i / 6) * Math.PI * 2;
                  return (
                    <mesh key={i} position={[Math.cos(a) * r * 0.7, 0, Math.sin(a) * r * 0.7]}>
                      <cylinderGeometry args={[r * 0.11, r * 0.11, r * 0.14, 6]} />
                      <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.2} />
                    </mesh>
                  );
                })}
                <mesh position={[r * 0.35, 0, 0]}>
                  <boxGeometry args={[r * 0.65, r * 0.08, r * 0.08]} />
                  <meshStandardMaterial color="#00D9FF" metalness={0.7} roughness={0.25} />
                </mesh>
              </>
            ) : (
              <>
                {/* Machined CNC Dyno Output Flywheel Flange */}
                <mesh>
                  <cylinderGeometry args={[r, r * 1.04, r * 0.22, 28]} />
                  <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.26} />
                </mesh>
                <mesh position={[0, r * 0.16, 0]}>
                  <cylinderGeometry args={[r * 0.32, r * 0.32, r * 0.24, 16]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
                </mesh>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const a = (i / 6) * Math.PI * 2;
                  return (
                    <mesh
                      key={i}
                      position={[Math.cos(a) * r * 0.68, r * 0.12, Math.sin(a) * r * 0.68]}
                    >
                      <cylinderGeometry args={[r * 0.09, r * 0.09, r * 0.12, 6]} />
                      <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.22} />
                    </mesh>
                  );
                })}
                <mesh position={[r * 0.45, r * 0.13, 0]}>
                  <boxGeometry args={[r * 0.75, r * 0.06, r * 0.11]} />
                  <meshStandardMaterial color="#00D9FF" metalness={0.6} roughness={0.3} />
                </mesh>
              </>
            )}
          </group>
        </group>
      </group>
    );
  };

  return (
    <group
      ref={rootRef}
      position={[centerOffset.x, centerOffset.y, centerOffset.z]}
      scale={[normScale, normScale, normScale]}
      onClick={handleClick}
    >
      <primitive object={clonedScene} />
      {rigMode === 'vtwin_moto' && <VTwinInternalAssembly crankDegRef={crankDegRef} />}
      {(rigMode !== 'vtwin_moto' || engineCoverMode !== 'no_cover') && (
        <>
          {renderFixture(primaryFixture, fixtureGroupRef)}
          {renderFixture(secondaryFixture, secondaryFixtureRef)}
        </>
      )}
      {fxChambers.length > 0 && (
        <CylinderFourStrokeFx
          chambers={fxChambers}
          crankDegRef={crankDegRef}
          running={engineRunning}
          throttlePct={engineThrottlePct}
          boostBar={boostBar}
          isDiesel={isDiesel}
          ignitionAdvanceDeg={ignitionAdvanceDeg}
          enabled={showCombustionFx}
        />
      )}
      <ExternalFlowAndPlumeFx
        intakeAnchor={intakeFlowAnchor}
        exhaustAnchor={exhaustFlowAnchor}
        running={engineRunning}
        throttlePct={engineThrottlePct}
        boostBar={boostBar}
        enabled={showCombustionFx}
      />
    </group>
  );
}

export function RealEngineLoadingFallback(_props: { label?: string }) {
  return (
    <mesh rotation={[Math.PI / 4, Math.PI / 4, 0]}>
      <octahedronGeometry args={[0.14, 0]} />
      <meshBasicMaterial color="#00D9FF" wireframe transparent opacity={0.65} />
    </mesh>
  );
}
