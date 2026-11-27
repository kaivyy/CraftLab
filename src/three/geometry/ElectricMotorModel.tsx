import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import {
  computeElectricMotorTargetSpool,
  type ElectricMotorParams,
} from '@/modules/electric-motor/electricMotor';
import type { VisualizationMode } from '@/stores/useAppStore';
import { animationRuntime } from '../animationRuntime';
import { createFlowRibbonMaterial } from '../effects/volumetricFxShaders';

export interface ElectricMotorPartMeta {
  id: string;
  label: string;
  explodeOffset: [number, number, number];
  description: string;
}

export const ELECTRIC_MOTOR_PARTS: Record<string, ElectricMotorPartMeta> = {
  em_rotor_magnets: {
    id: 'em_rotor_magnets',
    label: 'Permanent Magnet Rotor (NdFeB Poles)',
    explodeOffset: [-0.45, 0, 0],
    description: 'Alternating N/S NdFeB permanent magnet array spinning on the rotor core with radial cooling impeller.',
  },
  em_stator_windings: {
    id: 'em_stator_windings',
    label: 'Laminated Stator & Copper Windings',
    explodeOffset: [0, 0.34, 0],
    description: 'Electrical steel stator teeth wound with 3-phase enameled copper coils & end-turn crowns.',
  },
  em_shaft_bearings: {
    id: 'em_shaft_bearings',
    label: 'Keyed Output Shaft & Ball Bearings',
    explodeOffset: [-0.65, -0.18, 0],
    description: 'Hardened alloy drive shaft with drive keyway supported by front and rear ball bearings.',
  },
  em_housing: {
    id: 'em_housing',
    label: '24-Fin Aluminum Cooling Housing & Endbells',
    explodeOffset: [0, 0.52, 0],
    description: 'Extruded 24-fin aluminum stator shell & bolted endbell flanges (hidden in Open Core mode).',
  },
  em_terminals: {
    id: 'em_terminals',
    label: '3-Phase U/V/W Bus Terminals',
    explodeOffset: [0.42, -0.32, 0],
    description: 'Three-phase inverter power bus and Hall/resolver position feedback leads.',
  },
};

interface ElectricMotorModelProps {
  motorParams: ElectricMotorParams;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  showLabels: boolean;
  engineRunning: boolean;
  engineThrottlePct: number;
  engineCoverMode: EngineCoverMode;
}

const MM_TO_SCENE = 0.0022;

export function ElectricMotorModel({
  motorParams,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  showLabels,
  engineRunning,
  engineThrottlePct,
  engineCoverMode,
}: ElectricMotorModelProps) {
  const partRefs = useRef<Record<string, THREE.Group | null>>({});
  const rotorRef = useRef<THREE.Group>(null);
  const fluxRef = useRef<THREE.Group>(null);
  const fluxPhaseRef = useRef(0);

  const rOuter = (motorParams.statorOuterDiaMm * 0.5) * MM_TO_SCENE;
  const stackLen = motorParams.stackLengthMm * MM_TO_SCENE;
  const rShaft = Math.max(0.012, (motorParams.shaftDiaMm * 0.5) * MM_TO_SCENE);
  const halfCutPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), []);

  const { fluxLoopGeoms, fluxMat } = useMemo(() => {
    const loopCount = 6;
    const geoms: THREE.TubeGeometry[] = [];
    const rGap = rOuter * 0.72;
    const rYoke = rOuter * 0.96;
    const rMid = (rGap + rYoke) * 0.5;
    const halfX = Math.max(0.025, stackLen * 0.44);
    const tubeR = Math.max(0.0038, rOuter * 0.022);

    for (let i = 0; i < loopCount; i++) {
      const a0 = (i / loopCount) * Math.PI * 2;
      const dA = (Math.PI / loopCount) * 0.58;
      const pts = [
        new THREE.Vector3(0, Math.sin(a0) * rYoke, Math.cos(a0) * rYoke),
        new THREE.Vector3(halfX * 0.65, Math.sin(a0 + dA) * rMid, Math.cos(a0 + dA) * rMid),
        new THREE.Vector3(0, Math.sin(a0) * rGap, Math.cos(a0) * rGap),
        new THREE.Vector3(-halfX * 0.65, Math.sin(a0 - dA) * rMid, Math.cos(a0 - dA) * rMid),
      ];
      geoms.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 36, tubeR, 6, true));
    }

    const mat = createFlowRibbonMaterial({
      baseColor: '#0284C7',
      pulseColor: '#38BDF8',
      baseOpacity: 0.28,
      pulseOpacity: 0.78,
      pulseFreq: 2.0,
      closedLoop: true,
    });
    return { fluxLoopGeoms: geoms, fluxMat: mat };
  }, [rOuter, stackLen]);

  useEffect(() => {
    return () => {
      fluxLoopGeoms.forEach((g) => g.dispose());
      fluxMat.dispose();
    };
  }, [fluxLoopGeoms, fluxMat]);

  const slotsToRender = Math.min(48, Math.max(6, Math.round(motorParams.statorSlots)));
  const polesToRender = Math.min(46, Math.max(4, Math.round(motorParams.poleCount)));

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const spoolDt = Math.min(0.35, delta);
    const targetSpool = engineRunning
      ? computeElectricMotorTargetSpool(motorParams, engineThrottlePct)
      : 0;
    const spoolAlpha = 1 - Math.exp(-(engineRunning ? 3.8 : 2.6) * spoolDt);
    animationRuntime.spool += (targetSpool - animationRuntime.spool) * spoolAlpha;
    if (!engineRunning && animationRuntime.spool < 0.004) animationRuntime.spool = 0;

    const spool = animationRuntime.spool;
    const k = animationRuntime.assemblyProgress;
    for (const meta of Object.values(ELECTRIC_MOTOR_PARTS)) {
      const g = partRefs.current[meta.id];
      if (!g) continue;
      g.position.set(
        meta.explodeOffset[0] * k,
        meta.explodeOffset[1] * k,
        meta.explodeOffset[2] * k
      );
    }

    if (spool > 0.004) {
      const spin = dt * (4 + spool * 32);
      if (rotorRef.current) rotorRef.current.rotation.x += spin;
      if (fluxRef.current) {
        fluxRef.current.visible = true;
        fluxRef.current.rotation.x += spin;
        fluxPhaseRef.current += dt * (1.2 + spool * 2.8);
        fluxMat.uniforms.uTime.value = fluxPhaseRef.current;
        fluxMat.uniforms.uIntensity.value = 0.65 + spool * 0.55;
      }
    } else if (fluxRef.current) {
      fluxRef.current.visible = false;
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

  const pRotor = evalPart('em_rotor_magnets');
  const pStator = evalPart('em_stator_windings');
  const pShaft = evalPart('em_shaft_bearings');
  const pHousing = evalPart('em_housing', true);
  const pTerms = evalPart('em_terminals');

  const isOutrunner = motorParams.topology === 'bldc_outrunner';
  const isAxial = motorParams.topology === 'axial_flux';
  const rStatorRing = isOutrunner ? rOuter * 0.72 : rOuter * 0.84;
  const rRotorRing = isOutrunner ? rOuter * 1.04 : rOuter * 0.54;

  const handleClick = (id: string, e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelectPart(id);
  };

  const renderLabel = (id: string, pos: [number, number, number]) => {
    if (!showLabels) return null;
    return (
      <Html position={pos} center distanceFactor={2.6} zIndexRange={[10, 0]}>
        <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#F5F5F5] rounded-[2px]">
          {ELECTRIC_MOTOR_PARTS[id]?.label}
        </div>
      </Html>
    );
  };

  return (
    <group>
      {/* 1. Keyed Output Shaft & Front/Rear Ball Bearings */}
      <group
        ref={(el) => {
          partRefs.current.em_shaft_bearings = el;
        }}
        onClick={(e) => handleClick('em_shaft_bearings', e)}
      >
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[rShaft, rShaft, stackLen + 0.28, 24]} />
          <meshStandardMaterial
            color={pShaft.isSelected ? '#00D9FF' : '#CBD5E1'}
            metalness={0.92}
            roughness={0.18}
            wireframe={pShaft.wireframe}
          />
        </mesh>
        {[-stackLen * 0.54, stackLen * 0.54].map((bx) => (
          <group key={bx} position={[bx, 0, 0]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rShaft * 1.55, rShaft * 0.42, 12, 24]} />
              <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.24} />
            </mesh>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rShaft * 2.15, rShaft * 0.25, 10, 24]} />
              <meshStandardMaterial color="#94A3B8" metalness={0.9} roughness={0.2} />
            </mesh>
          </group>
        ))}
        {/* Keyway spline bar on drive end moving with shaft bearings group */}
        <mesh position={[stackLen * 0.5 + 0.08, rShaft * 1.05, 0]}>
          <boxGeometry args={[0.075, rShaft * 0.34, rShaft * 0.34]} />
          <meshStandardMaterial color="#00D9FF" metalness={0.75} roughness={0.25} />
        </mesh>
        {renderLabel('em_shaft_bearings', [-stackLen * 0.65, -rOuter * 0.7, 0])}
      </group>

      {/* 2. Rotating Permanent Magnet Rotor & Integral Cooling Impeller */}
      <group
        ref={(el) => {
          partRefs.current.em_rotor_magnets = el;
        }}
        onClick={(e) => handleClick('em_rotor_magnets', e)}
      >
        <group ref={rotorRef}>
          {/* 8-blade internal rotor cooling fan (positioned axially clear of outrunner stator coils) */}
          {Array.from({ length: 8 }, (_, fi) => {
            const ang = (fi / 8) * Math.PI * 2;
            const rf = rRotorRing * 0.72;
            const fanX = isOutrunner ? -stackLen * 0.58 : -stackLen * 0.48;
            return (
              <mesh
                key={fi}
                position={[fanX, Math.sin(ang) * rf, Math.cos(ang) * rf]}
                rotation={[-ang, 0.4, 0]}
              >
                <boxGeometry args={[0.022, 0.005, rOuter * 0.16]} />
                <meshStandardMaterial color="#CBD5E1" metalness={0.88} roughness={0.22} />
              </mesh>
            );
          })}

          {isAxial ? (
            [-stackLen * 0.36, stackLen * 0.36].map((dx) => (
              <group key={dx} position={[dx, 0, 0]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[rOuter * 0.96, rOuter * 0.96, stackLen * 0.16, 32]} />
                  <meshStandardMaterial
                    color={pRotor.isSelected ? '#00D9FF' : '#334155'}
                    metalness={0.84}
                    roughness={0.26}
                    wireframe={pRotor.wireframe}
                  />
                </mesh>
                {Array.from({ length: polesToRender }, (_, i) => {
                  const ang = (i / polesToRender) * Math.PI * 2;
                  const rMag = rOuter * 0.7;
                  return (
                    <mesh
                      key={i}
                      position={[
                        dx > 0 ? -stackLen * 0.08 : stackLen * 0.08,
                        Math.sin(ang) * rMag,
                        Math.cos(ang) * rMag,
                      ]}
                      rotation={[-ang, 0, 0]}
                    >
                      <boxGeometry
                        args={[0.014, (Math.PI * rMag * 1.4) / polesToRender, rOuter * 0.24]}
                      />
                      <meshStandardMaterial
                        color={i % 2 === 0 ? '#EF4444' : '#3B82F6'}
                        metalness={0.62}
                        roughness={0.28}
                      />
                    </mesh>
                  );
                })}
              </group>
            ))
          ) : (
            <>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry
                  args={[
                    rRotorRing,
                    rRotorRing,
                    stackLen * (isOutrunner ? 1.04 : 0.96),
                    32,
                    1,
                    isOutrunner,
                  ]}
                />
                <meshStandardMaterial
                  color={pRotor.isSelected ? '#00D9FF' : '#334155'}
                  metalness={0.84}
                  roughness={0.26}
                  side={THREE.DoubleSide}
                  wireframe={pRotor.wireframe}
                  transparent={isOutrunner || pRotor.transparent}
                  opacity={isOutrunner ? Math.min(0.65, pRotor.opacity) : pRotor.opacity}
                />
              </mesh>
              {Array.from({ length: polesToRender }, (_, i) => {
                const ang = (i / polesToRender) * Math.PI * 2;
                const magR = isOutrunner ? rRotorRing * 0.94 : rRotorRing * 0.98;
                return (
                  <mesh
                    key={i}
                    position={[0, Math.sin(ang) * magR, Math.cos(ang) * magR]}
                    rotation={[-ang, 0, 0]}
                  >
                    <boxGeometry
                      args={[
                        stackLen * 0.9,
                        Math.max(0.012, (Math.PI * magR * 1.35) / polesToRender),
                        0.018,
                      ]}
                    />
                    <meshStandardMaterial
                      color={i % 2 === 0 ? '#EF4444' : '#3B82F6'}
                      metalness={0.62}
                      roughness={0.28}
                    />
                  </mesh>
                );
              })}
            </>
          )}
        </group>
        {renderLabel('em_rotor_magnets', [-stackLen * 0.35, rOuter + 0.08, 0])}
      </group>

      {/* 3. Laminated Stator, Enameled Copper Windings & End-Turn Crowns */}
      <group
        ref={(el) => {
          partRefs.current.em_stator_windings = el;
        }}
        onClick={(e) => handleClick('em_stator_windings', e)}
      >
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry
            args={[rStatorRing, rStatorRing, isAxial ? stackLen * 0.38 : stackLen, 36, 1, true]}
          />
          <meshStandardMaterial
            color={pStator.isSelected ? '#00D9FF' : '#64748B'}
            metalness={0.8}
            roughness={0.34}
            side={THREE.DoubleSide}
            wireframe={pStator.wireframe}
          />
        </mesh>
        {Array.from({ length: slotsToRender }, (_, i) => {
          const ang = (i / slotsToRender) * Math.PI * 2;
          const coilR = isAxial ? rOuter * 0.7 : rStatorRing * (isOutrunner ? 1.02 : 0.84);
          return (
            <mesh
              key={i}
              position={[0, Math.sin(ang) * coilR, Math.cos(ang) * coilR]}
              rotation={[-ang, 0, 0]}
            >
              <boxGeometry
                args={[
                  isAxial ? stackLen * 0.36 : stackLen * 1.06,
                  Math.max(0.01, (Math.PI * coilR * 1.2) / slotsToRender),
                  isAxial ? rOuter * 0.22 : rOuter * 0.14,
                ]}
              />
              <meshStandardMaterial
                color={pStator.isSelected ? '#00D9FF' : '#D97706'}
                metalness={0.84}
                roughness={0.24}
                wireframe={pStator.wireframe}
              />
            </mesh>
          );
        })}
        {/* Contoured copper end-turn winding crowns */}
        {!isAxial &&
          [-stackLen * 0.52, stackLen * 0.52].map((cx) => (
            <mesh key={cx} position={[cx, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rStatorRing * 0.86, rOuter * 0.08, 12, 32]} />
              <meshStandardMaterial
                color={pStator.isSelected ? '#00D9FF' : '#B45309'}
                metalness={0.82}
                roughness={0.28}
                wireframe={pStator.wireframe}
              />
            </mesh>
          ))}
        {renderLabel('em_stator_windings', [0.08, rOuter + 0.09, 0])}
      </group>

      {/* 4. 24-Fin Aluminum Cooling Housing & Bolted Front/Rear Endbells */}
      <group
        visible={pHousing.visible}
        ref={(el) => {
          partRefs.current.em_housing = el;
        }}
        onClick={(e) => handleClick('em_housing', e)}
      >
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[rOuter * 1.1, rOuter * 1.1, stackLen * 1.14, 36, 1, true]} />
          <meshStandardMaterial
            color={pHousing.isSelected ? '#00D9FF' : '#475569'}
            metalness={0.76}
            roughness={0.34}
            side={THREE.DoubleSide}
            wireframe={pHousing.wireframe}
            transparent={pHousing.transparent}
            opacity={pHousing.opacity}
            clippingPlanes={pHousing.clippingPlanes}
          />
          {pHousing.isSelected && <Edges color="#00D9FF" />}
        </mesh>

        {/* 24 Machined Radial Cooling Fins */}
        {Array.from({ length: 24 }, (_, fi) => {
          const ang = (fi / 24) * Math.PI * 2;
          const rFin = rOuter * 1.15;
          return (
            <mesh
              key={fi}
              position={[0, Math.sin(ang) * rFin, Math.cos(ang) * rFin]}
              rotation={[-ang, 0, 0]}
            >
              <boxGeometry args={[stackLen * 1.06, 0.008, rOuter * 0.12]} />
              <meshStandardMaterial
                color={pHousing.isSelected ? '#00D9FF' : '#64748B'}
                metalness={0.78}
                roughness={0.32}
                transparent={pHousing.transparent}
                opacity={pHousing.opacity}
                clippingPlanes={pHousing.clippingPlanes}
              />
            </mesh>
          );
        })}

        {/* Front & Rear Endbell Clamping Flanges with Perimeter Bolts */}
        {[-stackLen * 0.58, stackLen * 0.58].map((ex) => (
          <group key={ex} position={[ex, 0, 0]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[rOuter * 1.06, rOuter * 0.07, 10, 28]} />
              <meshStandardMaterial
                color={pHousing.isSelected ? '#00D9FF' : '#334155'}
                metalness={0.8}
                roughness={0.3}
                transparent={pHousing.transparent}
                opacity={pHousing.opacity}
                clippingPlanes={pHousing.clippingPlanes}
              />
            </mesh>
            {[0, 1, 2, 3, 4, 5].map((bi) => {
              const ba = (bi / 6) * Math.PI * 2;
              return (
                <mesh
                  key={bi}
                  position={[
                    ex > 0 ? 0.014 : -0.014,
                    Math.sin(ba) * rOuter * 1.06,
                    Math.cos(ba) * rOuter * 1.06,
                  ]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <cylinderGeometry args={[0.006, 0.006, 0.014, 6]} />
                  <meshStandardMaterial
                    color="#CBD5E1"
                    metalness={0.9}
                    roughness={0.2}
                    transparent={pHousing.transparent}
                    opacity={pHousing.opacity}
                    clippingPlanes={pHousing.clippingPlanes}
                  />
                </mesh>
              );
            })}
          </group>
        ))}
      </group>

      {/* 5. 3-Phase U/V/W Terminals & Live Rotating Flux Vectors */}
      <group
        ref={(el) => {
          partRefs.current.em_terminals = el;
        }}
        onClick={(e) => handleClick('em_terminals', e)}
      >
        <mesh position={[stackLen * 0.45, -rOuter * 1.08, 0]}>
          <boxGeometry args={[0.075, 0.032, 0.12]} />
          <meshStandardMaterial color="#1E293B" metalness={0.45} roughness={0.5} />
        </mesh>
        {[-0.038, 0, 0.038].map((tz, idx) => (
          <mesh key={tz} position={[stackLen * 0.48, -rOuter * 1.12, tz]}>
            <cylinderGeometry args={[0.011, 0.011, 0.075, 10]} />
            <meshStandardMaterial
              color={idx === 0 ? '#EF4444' : idx === 1 ? '#F59E0B' : '#00D9FF'}
              metalness={0.78}
              roughness={0.28}
            />
          </mesh>
        ))}
      </group>
      <group ref={fluxRef} visible={false}>
        {fluxLoopGeoms.map((geom, idx) => (
          <mesh key={`flux_loop_${idx}`} geometry={geom} material={fluxMat} raycast={() => null} />
        ))}
      </group>
    </group>
  );
}
