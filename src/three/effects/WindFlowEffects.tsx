import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { animationRuntime } from '../animationRuntime';

interface WindFlowEffectsProps {
  enabled: boolean;
  airspeedMs: number;
  wingspanM: number;
  lengthM: number;
  engineRunning: boolean;
}

interface StreamlineDef {
  points: THREE.Vector3[];
  curve: THREE.CatmullRomCurve3;
  kind: 'laminar' | 'intake' | 'vortex';
}

const STREAKS_PER_LINE = 4;

export function WindFlowEffects({
  enabled,
  airspeedMs,
  wingspanM,
  lengthM,
  engineRunning,
}: WindFlowEffectsProps) {
  const instMeshRef = useRef<THREE.InstancedMesh>(null);
  const vortexInstRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const xAxis = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  const halfL = lengthM * 0.5;
  const halfB = wingspanM * 0.5;

  const { laminarLines, vortexLines } = useMemo(() => {
    const lam: StreamlineDef[] = [];
    const vor: StreamlineDef[] = [];

    // 1. Centerline over-canopy & fuselage streamlines
    const centerHeights = [0.06, 0.16, -0.07];
    for (const h of centerHeights) {
      const bump = h > 0 ? 0.14 : -0.05;
      const pts = [
        new THREE.Vector3(-halfL * 1.45, h, 0),
        new THREE.Vector3(-halfL * 0.72, h + bump * 0.5, 0),
        new THREE.Vector3(-halfL * 0.25, h + bump * 1.15, 0),
        new THREE.Vector3(halfL * 0.35, h + bump * 0.35, 0),
        new THREE.Vector3(halfL * 1.15, h - 0.02, 0),
        new THREE.Vector3(halfL * 1.65, h - 0.04, 0),
      ];
      lam.push({ points: pts, curve: new THREE.CatmullRomCurve3(pts), kind: 'laminar' });
    }

    // 2. Bilateral wing over/under + caret intake streamlines (symmetric across Z=0)
    const zFractions = [0.16, 0.36, 0.58, 0.8];
    for (const side of [-1, 1]) {
      for (const zf of zFractions) {
        const z = side * halfB * zf;
        const isIntake = zf < 0.22;
        const liftArch = 0.075 * (1 - zf * 0.45);
        const pts = [
          new THREE.Vector3(-halfL * 1.4, 0.03, z * 0.92),
          new THREE.Vector3(-halfL * 0.55, isIntake ? -0.02 : 0.04, z * 0.96),
          new THREE.Vector3(0.05 * halfL, liftArch + 0.04, z),
          new THREE.Vector3(0.55 * halfL, liftArch * 0.45, z * 1.03),
          new THREE.Vector3(halfL * 1.2, -0.025, z * 1.06),
          new THREE.Vector3(halfL * 1.7, -0.05, z * 1.08),
        ];
        lam.push({
          points: pts,
          curve: new THREE.CatmullRomCurve3(pts),
          kind: isIntake ? 'intake' : 'laminar',
        });
      }

      // 3. Helical wingtip trailing vortex behind each wingtip
      const tipZ = side * halfB * 0.98;
      const tipXStart = halfL * 0.44;
      const vortexPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 18; k++) {
        const u = k / 18;
        const x = tipXStart + u * (halfL * 1.55);
        const swirlRad = 0.015 + u * 0.058;
        const angle = u * Math.PI * 5.2 * side;
        const y = -0.02 + Math.sin(angle) * swirlRad - u * 0.04;
        const z = tipZ + Math.cos(angle) * swirlRad;
        vortexPts.push(new THREE.Vector3(x, y, z));
      }
      vor.push({
        points: vortexPts,
        curve: new THREE.CatmullRomCurve3(vortexPts),
        kind: 'vortex',
      });
    }

    return { laminarLines: lam, vortexLines: vor };
  }, [halfL, halfB]);

  const totalLamInstances = laminarLines.length * STREAKS_PER_LINE;
  const totalVortexInstances = vortexLines.length * 10;

  useFrame((state) => {
    if (!enabled) return;
    const t = state.clock.elapsedTime;
    const speedFactor = 0.25 + (airspeedMs / 45) * 0.55 + animationRuntime.spool * 0.25;

    if (instMeshRef.current) {
      let idx = 0;
      for (let li = 0; li < laminarLines.length; li++) {
        const curve = laminarLines[li].curve;
        for (let s = 0; s < STREAKS_PER_LINE; s++) {
          const u = (t * speedFactor + s / STREAKS_PER_LINE + li * 0.13) % 1;
          curve.getPointAt(u, pos);
          curve.getTangentAt(u, tangent).normalize();
          quat.setFromUnitVectors(xAxis, tangent);
          dummy.position.copy(pos);
          dummy.quaternion.copy(quat);
          const fade = Math.sin(u * Math.PI);
          dummy.scale.set(0.14 + 0.08 * fade, 0.0055, 0.0055);
          dummy.updateMatrix();
          instMeshRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      instMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (vortexInstRef.current) {
      const showVortex = airspeedMs >= 25;
      vortexInstRef.current.visible = showVortex;
      if (showVortex) {
        let idx = 0;
        for (let vi = 0; vi < vortexLines.length; vi++) {
          const curve = vortexLines[vi].curve;
          for (let s = 0; s < 10; s++) {
            const u = (t * (speedFactor * 1.15) + s / 10 + vi * 0.35) % 1;
            curve.getPointAt(u, pos);
            curve.getTangentAt(u, tangent).normalize();
            quat.setFromUnitVectors(xAxis, tangent);
            dummy.position.copy(pos);
            dummy.quaternion.copy(quat);
            const fade = Math.sin(u * Math.PI);
            dummy.scale.set(0.08 + 0.05 * fade, 0.0045, 0.0045);
            dummy.updateMatrix();
            vortexInstRef.current.setMatrixAt(idx++, dummy.matrix);
          }
        }
        vortexInstRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  if (!enabled) return null;

  return (
    <group>
      {/* Guide streamline paths (high-contrast aerospace blue on white studio bg) */}
      {laminarLines.map((line, i) => (
        <Line
          key={`lam-${i}`}
          points={line.points}
          color={line.kind === 'intake' && engineRunning ? '#EA580C' : '#0284C7'}
          lineWidth={1.1}
          transparent
          opacity={0.32}
        />
      ))}

      {/* Wingtip trailing vortex guide paths */}
      {airspeedMs >= 25 &&
        vortexLines.map((line, i) => (
          <Line
            key={`vor-${i}`}
            points={line.points}
            color="#0369A1"
            lineWidth={1.3}
            transparent
            opacity={0.42}
          />
        ))}

      {/* Animated laminar airflow velocity streaks */}
      <instancedMesh ref={instMeshRef} args={[undefined, undefined, totalLamInstances]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#0284C7" transparent opacity={0.85} />
      </instancedMesh>

      {/* Animated helical wingtip vortex streaks */}
      <instancedMesh ref={vortexInstRef} args={[undefined, undefined, totalVortexInstances]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#0369A1" transparent opacity={0.8} />
      </instancedMesh>
    </group>
  );
}
