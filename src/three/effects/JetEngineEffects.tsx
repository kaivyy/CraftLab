import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { computeStagedExplodeOffset } from '@/modules/aircraft/geometry/assemblyConfig';
import { animationRuntime } from '../animationRuntime';
import {
  createFlamePlumeGeometry,
  createTaperedStreakGeometry,
  createVolumetricFlameMaterial,
} from './volumetricFxShaders';

interface JetEngineEffectsProps {
  engineRunning: boolean;
  throttlePct: number;
  scaleXYZ: [number, number, number];
}

const PARTICLE_COUNT = 64;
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
  const particlesRef = useRef<THREE.InstancedMesh>(null);

  const plumeTimeRef = useRef(0);
  const wakePhaseRef = useRef(0);
  const smoothWakeSpeedRef = useRef(1.5);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  const hotCol = useMemo(() => new THREE.Color('#FACC15'), []);
  const warmCol = useMemo(() => new THREE.Color('#EA580C'), []);
  const coolCol = useMemo(() => new THREE.Color('#64748B'), []);

  const seeds = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
        side: i % 2 === 0 ? -1 : 1,
        phase: (i / PARTICLE_COUNT) * 1.0,
        angle: (i * 2.39996) % (Math.PI * 2),
        radOffsetY: (((i * 37) % 100) / 100 - 0.5) * 0.032,
        radOffsetZ: (((i * 53) % 100) / 100 - 0.5) * 0.044,
        speedMul: 0.82 + ((i * 19) % 38) / 100,
      })),
    []
  );

  const { outerGeom, innerGeom, streakGeom, outerMat, innerMat } = useMemo(
    () => ({
      outerGeom: createFlamePlumeGeometry(0.048, 1.0, 28, 22),
      innerGeom: createFlamePlumeGeometry(0.036, 1.0, 22, 18),
      streakGeom: createTaperedStreakGeometry(1, 0.45, 8),
      outerMat: createVolumetricFlameMaterial({
        innerCore: false,
        shockDiamonds: true,
        dispScale: 0.0055,
      }),
      innerMat: createVolumetricFlameMaterial({
        innerCore: true,
        shockDiamonds: true,
        dispScale: 0.0042,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      outerGeom.dispose();
      innerGeom.dispose();
      streakGeom.dispose();
      outerMat.dispose();
      innerMat.dispose();
    };
  }, [outerGeom, innerGeom, streakGeom, outerMat, innerMat]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const targetSpool = engineRunning ? 0.26 + 0.74 * Math.max(0, Math.min(1, throttlePct / 100)) : 0;
    const rate = engineRunning ? 2.4 : 1.6;
    animationRuntime.spool += (targetSpool - animationRuntime.spool) * (1 - Math.exp(-rate * dt));
    if (!engineRunning && animationRuntime.spool < 0.004) {
      animationRuntime.spool = 0;
    }

    const spool = animationRuntime.spool;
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

    plumeTimeRef.current += dt * (0.8 + spool * 1.45);
    const tPlume = plumeTimeRef.current;

    const flicker = 0.94 + 0.06 * Math.sin(tPlume * 26) + 0.03 * Math.cos(tPlume * 41);
    const outerLen = (0.28 + 0.74 * spool) * flicker;
    const innerLen = (0.18 + 0.54 * spool) * (0.95 + 0.05 * Math.sin(tPlume * 33));
    const radScale = 0.76 + 0.42 * spool;

    outerMat.uniforms.uTime.value = tPlume;
    outerMat.uniforms.uIntensity.value = Math.min(1.3, 0.52 + spool * 0.78);
    outerMat.uniforms.uAfterburner.value = THREE.MathUtils.smoothstep(spool, 0.45, 0.88);
    outerMat.uniforms.uShockStrength.value = THREE.MathUtils.smoothstep(spool, 0.42, 0.82);

    innerMat.uniforms.uTime.value = tPlume * 1.15;
    innerMat.uniforms.uIntensity.value = Math.min(1.35, 0.58 + spool * 0.8);
    innerMat.uniforms.uAfterburner.value = THREE.MathUtils.smoothstep(spool, 0.42, 0.86);
    innerMat.uniforms.uShockStrength.value = THREE.MathUtils.smoothstep(spool, 0.38, 0.8);

    for (const m of [leftOuterRef.current, rightOuterRef.current]) {
      if (!m) continue;
      m.scale.set(radScale, outerLen, radScale);
    }

    for (const m of [leftInnerRef.current, rightInnerRef.current]) {
      if (!m) continue;
      m.scale.set(radScale * 0.72, innerLen, radScale * 0.72);
    }

    // Streaming tapered exhaust embers & wake wisps (delta-integrated phase)
    if (particlesRef.current) {
      particlesRef.current.visible = true;
      const targetWakeSpeed = 1.6 + spool * 3.8;
      smoothWakeSpeedRef.current += (targetWakeSpeed - smoothWakeSpeedRef.current) * (1 - Math.exp(-6.0 * dt));
      wakePhaseRef.current += dt * smoothWakeSpeedRef.current;

      const travelLen = 0.38 + spool * 0.98;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const s = seeds[i];
        const age = (s.phase + wakePhaseRef.current * s.speedMul) % 1;
        const base = s.side < 0 ? LEFT_NOZZLE_EXIT : RIGHT_NOZZLE_EXIT;
        const off = s.side < 0 ? offL : offR;
        const swirl = s.angle + age * 4.2 * s.side;
        const spread = 1 + age * 1.45;
        const px = (base[0] + off[0]) * scaleXYZ[0] + age * travelLen;
        const py = (base[1] + off[1]) * scaleXYZ[1] + (s.radOffsetY + Math.sin(swirl) * 0.012) * spread;
        const pz = (base[2] + off[2]) * scaleXYZ[2] + (s.radOffsetZ + Math.cos(swirl) * 0.012) * spread;
        const fade = Math.sin(age * Math.PI);
        const pScale = fade * (0.014 + spool * 0.016);
        dummy.position.set(px, py, pz);
        dummy.scale.set(pScale * 4.4, pScale * 0.75, pScale * 0.75);
        dummy.updateMatrix();
        particlesRef.current.setMatrixAt(i, dummy.matrix);

        if (age < 0.35) {
          colorObj.lerpColors(hotCol, warmCol, age / 0.35);
        } else {
          colorObj.lerpColors(warmCol, coolCol, (age - 0.35) / 0.65);
        }
        particlesRef.current.setColorAt(i, colorObj);
      }
      particlesRef.current.instanceMatrix.needsUpdate = true;
      if (particlesRef.current.instanceColor) particlesRef.current.instanceColor.needsUpdate = true;
    }
  });

  const renderPlume = (
    groupRef: React.RefObject<THREE.Group | null>,
    outerRef: React.RefObject<THREE.Mesh | null>,
    innerRef: React.RefObject<THREE.Mesh | null>
  ) => (
    <group ref={groupRef} visible={false}>
      {/* Volumetric turbulent afterburner flame envelope with Mach shock diamonds */}
      <mesh
        ref={outerRef}
        geometry={outerGeom}
        material={outerMat}
        rotation={[0, 0, -Math.PI / 2]}
        raycast={() => null}
      />
      {/* High-temperature inner plasma core */}
      <mesh
        ref={innerRef}
        geometry={innerGeom}
        material={innerMat}
        rotation={[0, 0, -Math.PI / 2]}
        raycast={() => null}
      />
    </group>
  );

  return (
    <group>
      {renderPlume(leftGroupRef, leftOuterRef, leftInnerRef)}
      {renderPlume(rightGroupRef, rightOuterRef, rightInnerRef)}

      <instancedMesh
        ref={particlesRef}
        args={[streakGeom, undefined, PARTICLE_COUNT]}
        visible={false}
        raycast={() => null}
      >
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.72} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
