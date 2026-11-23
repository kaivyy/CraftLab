import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import {
  computePistonKinematics,
  type PistonEngineParams,
} from '@/modules/piston-engine/pistonEngine';
import type { VisualizationMode } from '@/stores/useAppStore';
import { animationRuntime } from '../animationRuntime';

export interface PistonEnginePartMeta {
  id: string;
  label: string;
  explodeOffset: [number, number, number];
  description: string;
}

export const PISTON_ENGINE_PARTS: Record<string, PistonEnginePartMeta> = {
  ice_crankshaft: {
    id: 'ice_crankshaft',
    label: 'Crankshaft & Flywheel Assembly',
    explodeOffset: [-0.45, -0.18, 0],
    description: 'Forged steel crankshaft with counterweights, crankpins, and rear flywheel.',
  },
  ice_pistons_rods: {
    id: 'ice_pistons_rods',
    label: 'Pistons & Connecting Rods (Slider-Crank)',
    explodeOffset: [0, 0.34, 0],
    description: 'Forged aluminum pistons & H-beam con-rods driven by exact slider-crank kinematics.',
  },
  ice_block: {
    id: 'ice_block',
    label: 'Cylinder Block & Crankcase',
    explodeOffset: [0, -0.35, 0],
    description: 'Cylinder sleeves & crankcase housing supporting main bearing journals.',
  },
  ice_heads: {
    id: 'ice_heads',
    label: 'DOHC Cylinder Heads & Camshafts',
    explodeOffset: [0, 0.55, 0],
    description: 'Multi-valve cylinder heads, intake/exhaust valves, and overhead camshafts.',
  },
  ice_manifolds: {
    id: 'ice_manifolds',
    label: 'Intake Plenum, Exhaust Headers & Turbo',
    explodeOffset: [0.35, 0.2, 0.35],
    description: 'Tuned intake runners, exhaust headers, and turbocharger snail when boosted.',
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
}

const MM_TO_SCENE = 0.0028;

export function PistonEngineModel({
  pistonParams,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  showLabels,
  engineRunning,
  engineThrottlePct,
  engineCoverMode,
}: PistonEngineModelProps) {
  const partRefs = useRef<Record<string, THREE.Group | null>>({});
  const crankGroupRef = useRef<THREE.Group>(null);
  const pistonRefs = useRef<Array<THREE.Group | null>>([]);
  const rodRefs = useRef<Array<THREE.Group | null>>([]);
  const flashRefs = useRef<Array<THREE.Mesh | null>>([]);
  const crankAngleRef = useRef(0);

  const kin = useMemo(() => computePistonKinematics(pistonParams), [pistonParams]);
  const rBore = (pistonParams.boreMm * 0.5) * MM_TO_SCENE;
  const rCrank = kin.crankRadiusMm * MM_TO_SCENE;
  const lRod = pistonParams.conRodLengthMm * MM_TO_SCENE;
  const engLen = kin.engineLengthMm * MM_TO_SCENE;
  const pistonHeight = Math.max(rBore * 0.85, 0.045);
  const cylOuterR = rBore * 1.18;
  const cylLen = (pistonParams.strokeMm + pistonParams.boreMm * 0.45) * MM_TO_SCENE;
  const cylBaseR = Math.max(rCrank + lRod - pistonParams.strokeMm * 0.35 * MM_TO_SCENE, rCrank * 1.6);
  const headDist = rCrank + lRod + pistonHeight * 0.55 + 0.015;
  const halfCutPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const tmpPin = useMemo(() => new THREE.Vector3(), []);
  const tmpWrist = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const targetSpool = engineRunning ? 0.15 + 0.85 * (engineThrottlePct / 100) : 0;
    animationRuntime.spool = THREE.MathUtils.lerp(
      animationRuntime.spool,
      targetSpool,
      Math.min(1, dt * (engineRunning ? 3.2 : 2.0))
    );
    if (!engineRunning && animationRuntime.spool < 0.004) animationRuntime.spool = 0;

    const spool = animationRuntime.spool;
    const k = animationRuntime.assemblyProgress;
    for (const meta of Object.values(PISTON_ENGINE_PARTS)) {
      const g = partRefs.current[meta.id];
      if (!g) continue;
      g.position.set(meta.explodeOffset[0] * k, meta.explodeOffset[1] * k, meta.explodeOffset[2] * k);
    }

    if (spool > 0.004) {
      const rpmScale = pistonParams.redlineRpm / 7500;
      crankAngleRef.current += dt * (4 + spool * 28 * rpmScale);
    }
    const theta = crankAngleRef.current;
    if (crankGroupRef.current) {
      crankGroupRef.current.rotation.x = theta;
    }

    const thetaDeg = ((theta * 180) / Math.PI) % 720;
    for (let i = 0; i < kin.cylinders.length; i++) {
      const c = kin.cylinders[i];
      const bankRad = c.bankAngleRad;
      const uy = Math.cos(bankRad);
      const uz = Math.sin(bankRad);
      const pinAng = theta + c.crankThrowRad;
      const pinY = rCrank * Math.cos(pinAng);
      const pinZ = rCrank * Math.sin(pinAng);

      // Exact projection along cylinder bank axis: s = pin·u + sqrt(L^2 - |pin_perp|^2)
      const proj = pinY * uy + pinZ * uz;
      const perp = -pinY * uz + pinZ * uy;
      const underRoot = Math.max(0.0001, lRod * lRod - perp * perp);
      const wristDist = proj + Math.sqrt(underRoot);

      const pGrp = pistonRefs.current[i];
      if (pGrp) {
        pGrp.position.set(c.axialXMm * MM_TO_SCENE, wristDist * uy, wristDist * uz);
        pGrp.rotation.x = -bankRad;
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

      const fMesh = flashRefs.current[i];
      if (fMesh) {
        const diff = Math.abs(((thetaDeg - c.firingPhaseDeg + 1080) % 720) - 360);
        const firing = spool > 0.05 && diff > 315;
        fMesh.visible = firing;
        if (firing) {
          fMesh.scale.setScalar(0.85 + 0.35 * spool);
        }
      }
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
      {/* 1. Crankshaft, Counterweights & Rear Flywheel */}
      <group
        ref={(el) => {
          partRefs.current.ice_crankshaft = el;
        }}
        onClick={(e) => handleClick('ice_crankshaft', e)}
      >
        <group ref={crankGroupRef}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[rCrank * 0.42, rCrank * 0.42, engLen + 0.08, 20]} />
            <meshStandardMaterial
              color={pCrank.isSelected ? '#00D9FF' : '#94A3B8'}
              metalness={0.88}
              roughness={0.22}
              wireframe={pCrank.wireframe}
            />
          </mesh>
          {/* Rear Flywheel */}
          <mesh position={[-engLen * 0.5 - 0.035, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[rBore * 1.45, rBore * 1.45, 0.032, 32]} />
            <meshStandardMaterial
              color={pCrank.isSelected ? '#00D9FF' : '#475569'}
              metalness={0.85}
              roughness={0.3}
              wireframe={pCrank.wireframe}
            />
            {pCrank.isSelected && <Edges color="#00D9FF" />}
          </mesh>
          {/* Crankpins & Counterweight Webs */}
          {kin.cylinders.map((c) => {
            const cx = c.axialXMm * MM_TO_SCENE;
            const py = rCrank * Math.cos(c.crankThrowRad);
            const pz = rCrank * Math.sin(c.crankThrowRad);
            return (
              <group key={c.index}>
                <mesh position={[cx, py, pz]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rCrank * 0.34, rCrank * 0.34, rBore * 0.45, 16]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[cx, -py * 0.45, -pz * 0.45]} rotation={[c.crankThrowRad, 0, 0]}>
                  <boxGeometry args={[rBore * 0.22, rCrank * 1.35, rBore * 0.65]} />
                  <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.35} />
                </mesh>
              </group>
            );
          })}
        </group>
        {renderLabel('ice_crankshaft', [-engLen * 0.5, -rBore * 1.6, 0])}
      </group>

      {/* 2. Articulated Pistons, Connecting Rods & Combustion Flashes */}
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
              {/* Piston Crown & Skirt */}
              <mesh>
                <cylinderGeometry args={[rBore * 0.96, rBore * 0.94, pistonHeight, 24]} />
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#E2E8F0'}
                  metalness={0.86}
                  roughness={0.22}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
              {/* Compression Rings */}
              <mesh position={[0, pistonHeight * 0.32, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[rBore * 0.96, 0.0028, 6, 24]} />
                <meshStandardMaterial color="#475569" metalness={0.9} roughness={0.25} />
              </mesh>
              {/* Combustion Flash Disk */}
              <mesh
                ref={(el) => {
                  flashRefs.current[idx] = el;
                }}
                visible={false}
                position={[0, pistonHeight * 0.58, 0]}
              >
                <cylinderGeometry args={[rBore * 0.72, rBore * 0.72, 0.014, 16]} />
                <meshBasicMaterial color="#FF6B00" transparent opacity={0.82} />
              </mesh>
            </group>
            {/* Connecting Rod */}
            <group
              ref={(el) => {
                rodRefs.current[idx] = el;
              }}
            >
              <mesh>
                <boxGeometry args={[rBore * 0.24, lRod, rBore * 0.2]} />
                <meshStandardMaterial
                  color={pPistons.isSelected ? '#00D9FF' : '#94A3B8'}
                  metalness={0.85}
                  roughness={0.28}
                  wireframe={pPistons.wireframe}
                />
              </mesh>
            </group>
          </React.Fragment>
        ))}
        {renderLabel('ice_pistons_rods', [0, headDist + 0.14, 0])}
      </group>

      {/* 3. Cylinder Sleeves / Block (Hidden in Tanpa Cover for Bare Kinematics) */}
      <group
        visible={pBlock.visible}
        ref={(el) => {
          partRefs.current.ice_block = el;
        }}
        onClick={(e) => handleClick('ice_block', e)}
      >
        {kin.cylinders.map((c) => {
          const uy = Math.cos(c.bankAngleRad);
          const uz = Math.sin(c.bankAngleRad);
          const midR = cylBaseR + cylLen * 0.45;
          return (
            <mesh
              key={c.index}
              position={[c.axialXMm * MM_TO_SCENE, midR * uy, midR * uz]}
              rotation={[-c.bankAngleRad, 0, 0]}
            >
              <cylinderGeometry args={[cylOuterR, cylOuterR, cylLen, 24, 1, true]} />
              <meshStandardMaterial
                color={pBlock.isSelected ? '#00D9FF' : '#475569'}
                metalness={0.72}
                roughness={0.38}
                side={THREE.DoubleSide}
                wireframe={pBlock.wireframe}
                transparent={pBlock.transparent}
                opacity={pBlock.opacity}
                clippingPlanes={pBlock.clippingPlanes}
              />
            </mesh>
          );
        })}
        {renderLabel('ice_block', [0, -rBore * 1.4, 0])}
      </group>

      {/* 4. Cylinder Heads & Valve Covers */}
      <group
        visible={pHeads.visible}
        ref={(el) => {
          partRefs.current.ice_heads = el;
        }}
        onClick={(e) => handleClick('ice_heads', e)}
      >
        {kin.cylinders.map((c) => {
          const uy = Math.cos(c.bankAngleRad);
          const uz = Math.sin(c.bankAngleRad);
          return (
            <mesh
              key={c.index}
              position={[c.axialXMm * MM_TO_SCENE, headDist * uy, headDist * uz]}
              rotation={[-c.bankAngleRad, 0, 0]}
            >
              <boxGeometry args={[rBore * 2.1, 0.055, rBore * 2.2]} />
              <meshStandardMaterial
                color={pHeads.isSelected ? '#00D9FF' : '#64748B'}
                metalness={0.76}
                roughness={0.34}
                wireframe={pHeads.wireframe}
                transparent={pHeads.transparent}
                opacity={pHeads.opacity}
                clippingPlanes={pHeads.clippingPlanes}
              />
            </mesh>
          );
        })}
      </group>

      {/* 5. Intake Plenum, Exhaust Headers & Optional Turbocharger */}
      <group
        ref={(el) => {
          partRefs.current.ice_manifolds = el;
        }}
        onClick={(e) => handleClick('ice_manifolds', e)}
      >
        {kin.cylinders.map((c) => {
          const uy = Math.cos(c.bankAngleRad);
          const uz = Math.sin(c.bankAngleRad);
          const sign = c.bankAngleRad < 0 ? -1 : 1;
          return (
            <mesh
              key={c.index}
              position={[
                c.axialXMm * MM_TO_SCENE,
                headDist * uy + 0.04,
                headDist * uz + sign * rBore * 1.15,
              ]}
              rotation={[sign * 0.45, 0, 0]}
            >
              <cylinderGeometry args={[rBore * 0.34, rBore * 0.38, rBore * 1.35, 12]} />
              <meshStandardMaterial
                color={pManifolds.isSelected ? '#00D9FF' : '#B45309'}
                metalness={0.78}
                roughness={0.3}
                wireframe={pManifolds.wireframe}
              />
            </mesh>
          );
        })}
        {pistonParams.boostBar > 0.05 && (
          <mesh position={[engLen * 0.5 + 0.08, headDist * 0.55, rBore * 1.4]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[rBore * 0.55, rBore * 0.24, 12, 24]} />
            <meshStandardMaterial
              color={pManifolds.isSelected ? '#00D9FF' : '#94A3B8'}
              metalness={0.85}
              roughness={0.25}
            />
          </mesh>
        )}
      </group>
    </group>
  );
}
