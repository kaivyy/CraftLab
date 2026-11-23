import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { computeStagedExplodeOffset } from '@/modules/aircraft/geometry/assemblyConfig';
import { animationRuntime } from '../animationRuntime';

interface JetEngineEffectsProps {
  engineRunning: boolean;
  throttlePct: number;
  scaleXYZ: [number, number, number];
}

const PARTICLE_COUNT = 56;
// Base nozzle exit centers in normalized F-22 GLB meters (length = 1.96 m)
const LEFT_NOZZLE_EXIT: [number, number, number] = [0.77, -0.015, -0.068];
const RIGHT_NOZZLE_EXIT: [number, number, number] = [0.77, -0.015, 0.068];

export function JetEngineEffects({
  engineRunning,
  throttlePct,
  scaleXYZ,
}: JetEngineEffectsProps) {
  const leftGroupRef = useRef<THREE.Group>(null);
  const rightGroupRef = useRef<THREE.Group>(null);
  const leftOuterRef = useRef<THREE.Mesh>(null);
  const rightOuterRef = useRef<THREE.Mesh>(null);
  const leftInnerRef = useRef<THREE.Mesh>(null);
  const rightInnerRef = useRef<THREE.Mesh>(null);
  const leftDiamondsRef = useRef<THREE.Group>(null);
  const rightDiamondsRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
        side: i % 2 === 0 ? -1 : 1,
        phase: (i / PARTICLE_COUNT) * 1.0,
        radOffsetY: (((i * 37) % 100) / 100 - 0.5) * 0.036,
        radOffsetZ: (((i * 53) % 100) / 100 - 0.5) * 0.052,
        speedMul: 0.8 + ((i * 19) % 40) / 100,
      })),
    []
  );

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    const targetSpool = engineRunning ? 0.26 + 0.74 * Math.max(0, Math.min(1, throttlePct / 100)) : 0;
    const rate = engineRunning ? 2.4 : 1.6;
    animationRuntime.spool = THREE.MathUtils.lerp(
      animationRuntime.spool,
      targetSpool,
      Math.min(1, dt * rate)
    );
    if (!engineRunning && animationRuntime.spool < 0.004) {
      animationRuntime.spool = 0;
    }

    const spool = animationRuntime.spool;
    const t = state.clock.elapsedTime;
    const prog = animationRuntime.assemblyProgress;
    const offL = computeStagedExplodeOffset('nozzle_left', prog);
    const offR = computeStagedExplodeOffset('nozzle_right', prog);

    const visible = spool > 0.01;
    if (leftGroupRef.current) {
      leftGroupRef.current.visible = visible;
      leftGroupRef.current.position.set(
        (LEFT_NOZZLE_EXIT[0] + offL[0]) * scaleXYZ[0],
        (LEFT_NOZZLE_EXIT[1] + offL[1]) * scaleXYZ[1],
        (LEFT_NOZZLE_EXIT[2] + offL[2]) * scaleXYZ[2]
      );
    }
    if (rightGroupRef.current) {
      rightGroupRef.current.visible = visible;
      rightGroupRef.current.position.set(
        (RIGHT_NOZZLE_EXIT[0] + offR[0]) * scaleXYZ[0],
        (RIGHT_NOZZLE_EXIT[1] + offR[1]) * scaleXYZ[1],
        (RIGHT_NOZZLE_EXIT[2] + offR[2]) * scaleXYZ[2]
      );
    }

    if (!visible) {
      if (particlesRef.current) particlesRef.current.visible = false;
      return;
    }

    const flicker = 0.92 + 0.08 * Math.sin(t * 48) + 0.05 * Math.cos(t * 73);
    const outerLen = (0.14 + 0.56 * spool) * flicker;
    const innerLen = (0.09 + 0.36 * spool) * (0.94 + 0.06 * Math.sin(t * 62));
    const radScale = 0.72 + 0.42 * spool;

    for (const m of [leftOuterRef.current, rightOuterRef.current]) {
      if (!m) continue;
      m.scale.set(radScale, outerLen, radScale);
      m.position.x = outerLen * 0.5;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.88, 0.25 + spool * 0.65);
      mat.color.setHSL(0.06 + (1 - spool) * 0.03, 0.98, 0.52);
    }

    for (const m of [leftInnerRef.current, rightInnerRef.current]) {
      if (!m) continue;
      m.scale.set(radScale * 0.58, innerLen, radScale * 0.58);
      m.position.x = innerLen * 0.48;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.95, 0.35 + spool * 0.6);
      // Shifts from warm yellow-white at low thrust to bright afterburner cyan-white above 70%
      if (spool > 0.68) {
        mat.color.set('#38BDF8');
      } else {
        mat.color.set('#FDBA74');
      }
    }

    const showDiamonds = spool > 0.55;
    for (const dg of [leftDiamondsRef.current, rightDiamondsRef.current]) {
      if (!dg) continue;
      dg.visible = showDiamonds;
      if (showDiamonds) {
        dg.children.forEach((child, idx) => {
          const baseX = (0.09 + idx * 0.115) * (0.65 + 0.55 * spool);
          const pulse = 1 + 0.12 * Math.sin(t * 55 - idx * 1.4);
          child.position.x = baseX;
          child.scale.set(pulse * (1 - idx * 0.16), pulse * (1 - idx * 0.16), 1);
        });
      }
    }

    // Streaming exhaust wake particles
    if (particlesRef.current) {
      particlesRef.current.visible = true;
      const travelLen = 0.35 + spool * 0.95;
      const speed = 1.6 + spool * 3.8;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const s = seeds[i];
        const age = (s.phase + t * speed * s.speedMul) % 1;
        const base = s.side < 0 ? LEFT_NOZZLE_EXIT : RIGHT_NOZZLE_EXIT;
        const off = s.side < 0 ? offL : offR;
        const px = (base[0] + off[0]) * scaleXYZ[0] + age * travelLen;
        const spread = 1 + age * 1.3;
        const py = (base[1] + off[1]) * scaleXYZ[1] + s.radOffsetY * spread;
        const pz = (base[2] + off[2]) * scaleXYZ[2] + s.radOffsetZ * spread;
        const pScale = (1 - age) * (0.012 + spool * 0.014);
        dummy.position.set(px, py, pz);
        dummy.scale.set(pScale * 4.5, pScale * 0.65, pScale * 0.65);
        dummy.updateMatrix();
        particlesRef.current.setMatrixAt(i, dummy.matrix);
      }
      particlesRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const renderPlume = (
    groupRef: React.RefObject<THREE.Group>,
    outerRef: React.RefObject<THREE.Mesh>,
    innerRef: React.RefObject<THREE.Mesh>,
    diamondsRef: React.RefObject<THREE.Group>
  ) => (
    <group ref={groupRef} visible={false}>
      {/* Outer amber-orange afterburner cone pointing +X aft */}
      <mesh ref={outerRef} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.048, 1, 16, 1, true]} />
        <meshBasicMaterial
          color="#FF6B00"
          transparent
          opacity={0.75}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Inner hot core cone */}
      <mesh ref={innerRef} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.042, 1, 14, 1, true]} />
        <meshBasicMaterial
          color="#38BDF8"
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Oscillating Mach shock diamond rings at high throttle */}
      <group ref={diamondsRef} visible={false}>
        {[0, 1, 2].map((idx) => (
          <mesh key={idx} rotation={[0, Math.PI / 2, 0]}>
            <ringGeometry args={[0.008, 0.025, 16]} />
            <meshBasicMaterial
              color={idx === 0 ? '#E0F2FE' : '#FF9B45'}
              transparent
              opacity={0.85}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );

  return (
    <group>
      {renderPlume(leftGroupRef, leftOuterRef, leftInnerRef, leftDiamondsRef)}
      {renderPlume(rightGroupRef, rightOuterRef, rightInnerRef, rightDiamondsRef)}

      <instancedMesh ref={particlesRef} args={[undefined, undefined, PARTICLE_COUNT]} visible={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#EA580C" transparent opacity={0.65} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
