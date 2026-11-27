import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { animationRuntime } from '../animationRuntime';
import {
  createFlowRibbonMaterial,
  createTaperedStreakGeometry,
} from './volumetricFxShaders';

interface WindFlowEffectsProps {
  enabled: boolean;
  airspeedMs: number;
  wingspanM: number;
  lengthM: number;
  engineRunning: boolean;
}

interface StreamlineDef {
  curve: THREE.CatmullRomCurve3;
  kind: 'laminar' | 'intake' | 'vortex';
  side: number;
}

const STREAKS_PER_LINE = 6;
const VORTEX_STREAKS_PER_LINE = 14;

export function WindFlowEffects({
  enabled,
  airspeedMs,
  wingspanM,
  lengthM,
  engineRunning,
}: WindFlowEffectsProps) {
  const instMeshRef = useRef<THREE.InstancedMesh>(null);
  const vortexInstRef = useRef<THREE.InstancedMesh>(null);
  const flowPhaseRef = useRef(0);
  const smoothSpeedRef = useRef(0.5);
  const vortexBlendRef = useRef(0);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  const pos = useMemo(() => new THREE.Vector3(), []);
  const perp = useMemo(() => new THREE.Vector3(), []);
  const xAxis = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);
  const colObj = useMemo(() => new THREE.Color(), []);
  const colInBase = useMemo(() => new THREE.Color('#F97316'), []);
  const colInTip = useMemo(() => new THREE.Color('#FDE047'), []);
  const colLamBase = useMemo(() => new THREE.Color('#0284C7'), []);
  const colLamTip = useMemo(() => new THREE.Color('#38BDF8'), []);

  const halfL = lengthM * 0.5;
  const halfB = wingspanM * 0.5;

  const { laminarLines, vortexLines, lamTubeGeoms, vorTubeGeoms, streakGeom, lamMat, intakeMat, vorMat } =
    useMemo(() => {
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
        lam.push({ curve: new THREE.CatmullRomCurve3(pts), kind: 'laminar', side: 0 });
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
            curve: new THREE.CatmullRomCurve3(pts),
            kind: isIntake ? 'intake' : 'laminar',
            side,
          });
        }

        // 3. Expanding helical wingtip trailing vortex behind each wingtip
        const tipZ = side * halfB * 0.98;
        const tipXStart = halfL * 0.44;
        const vortexPts: THREE.Vector3[] = [];
        for (let k = 0; k <= 24; k++) {
          const u = k / 24;
          const x = tipXStart + u * (halfL * 1.55);
          const swirlRad = 0.012 + Math.pow(u, 0.9) * 0.064;
          const angle = u * Math.PI * 5.4 * side;
          const y = -0.018 + Math.sin(angle) * swirlRad - u * 0.045;
          const z = tipZ + Math.cos(angle) * swirlRad;
          vortexPts.push(new THREE.Vector3(x, y, z));
        }
        vor.push({
          curve: new THREE.CatmullRomCurve3(vortexPts),
          kind: 'vortex',
          side,
        });
      }

      const lTubes = lam.map((line) => new THREE.TubeGeometry(line.curve, 48, 0.0042, 6, false));
      const vTubes = vor.map((line) => new THREE.TubeGeometry(line.curve, 56, 0.0052, 6, false));
      const stGeom = createTaperedStreakGeometry(1, 0.5, 10);

      const lMat = createFlowRibbonMaterial({
        baseColor: '#0284C7',
        pulseColor: '#7DD3FC',
        baseOpacity: 0.2,
        pulseOpacity: 0.72,
        pulseFreq: 3.4,
      });
      const inMat = createFlowRibbonMaterial({
        baseColor: '#0284C7',
        pulseColor: '#7DD3FC',
        baseOpacity: 0.22,
        pulseOpacity: 0.78,
        pulseFreq: 3.8,
      });
      const vMat = createFlowRibbonMaterial({
        baseColor: '#0369A1',
        pulseColor: '#BAE6FD',
        baseOpacity: 0.2,
        pulseOpacity: 0.76,
        pulseFreq: 4.5,
      });

      return {
        laminarLines: lam,
        vortexLines: vor,
        lamTubeGeoms: lTubes,
        vorTubeGeoms: vTubes,
        streakGeom: stGeom,
        lamMat: lMat,
        intakeMat: inMat,
        vorMat: vMat,
      };
    }, [halfL, halfB]);

  useEffect(() => {
    return () => {
      lamTubeGeoms.forEach((g) => g.dispose());
      vorTubeGeoms.forEach((g) => g.dispose());
      streakGeom.dispose();
      lamMat.dispose();
      intakeMat.dispose();
      vorMat.dispose();
    };
  }, [lamTubeGeoms, vorTubeGeoms, streakGeom, lamMat, intakeMat, vorMat]);

  const totalLamInstances = laminarLines.length * STREAKS_PER_LINE;
  const totalVortexInstances = vortexLines.length * VORTEX_STREAKS_PER_LINE;

  useFrame((_, delta) => {
    if (!enabled) return;
    const dt = Math.min(0.05, delta);
    const targetSpeed = 0.28 + (airspeedMs / 44) * 0.6 + animationRuntime.spool * 0.26;
    const damp = 1 - Math.exp(-6.0 * dt);
    smoothSpeedRef.current += (targetSpeed - smoothSpeedRef.current) * damp;
    flowPhaseRef.current += dt * smoothSpeedRef.current;

    const targetVortex = airspeedMs >= 22 ? Math.min(1, (airspeedMs - 22) / 18) : 0;
    vortexBlendRef.current += (targetVortex - vortexBlendRef.current) * (1 - Math.exp(-5.0 * dt));

    const phase = flowPhaseRef.current;
    lamMat.uniforms.uTime.value = phase;
    lamMat.uniforms.uIntensity.value = 0.85 + Math.min(0.45, airspeedMs / 180);

    intakeMat.uniforms.uTime.value = phase * 1.15;
    intakeMat.uniforms.uIntensity.value = 0.9 + animationRuntime.spool * 0.35;
    if (engineRunning) {
      intakeMat.uniforms.uBaseColor.value.set('#EA580C');
      intakeMat.uniforms.uPulseColor.value.set('#FDE047');
    } else {
      intakeMat.uniforms.uBaseColor.value.set('#0284C7');
      intakeMat.uniforms.uPulseColor.value.set('#7DD3FC');
    }

    vorMat.uniforms.uTime.value = phase * 1.25;
    vorMat.uniforms.uIntensity.value = vortexBlendRef.current * 1.05;

    if (instMeshRef.current) {
      let idx = 0;
      for (let li = 0; li < laminarLines.length; li++) {
        const line = laminarLines[li];
        const curve = line.curve;
        const isIntake = line.kind === 'intake' && engineRunning;
        for (let s = 0; s < STREAKS_PER_LINE; s++) {
          const u = (phase + s / STREAKS_PER_LINE + li * 0.13) % 1;
          curve.getPointAt(u, pos);
          curve.getTangentAt(u, tangent).normalize();
          const flutter = Math.sin(u * 14 + phase * 8 + li) * 0.005;
          perp.set(0, flutter, flutter * 0.5);
          dummy.position.copy(pos).add(perp);
          quat.setFromUnitVectors(xAxis, tangent);
          dummy.quaternion.copy(quat);
          const fade = Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.85);
          dummy.scale.set((0.12 + 0.09 * fade) * (0.6 + 0.4 * fade), 0.011 * fade, 0.011 * fade);
          dummy.updateMatrix();
          instMeshRef.current.setMatrixAt(idx, dummy.matrix);
          colObj
            .copy(isIntake ? colInBase : colLamBase)
            .lerp(isIntake ? colInTip : colLamTip, fade * 0.65);
          instMeshRef.current.setColorAt(idx, colObj);
          idx++;
        }
      }
      instMeshRef.current.instanceMatrix.needsUpdate = true;
      if (instMeshRef.current.instanceColor) instMeshRef.current.instanceColor.needsUpdate = true;
    }

    if (vortexInstRef.current) {
      const showVortex = vortexBlendRef.current > 0.02;
      vortexInstRef.current.visible = showVortex;
      if (showVortex) {
        let idx = 0;
        for (let vi = 0; vi < vortexLines.length; vi++) {
          const curve = vortexLines[vi].curve;
          for (let s = 0; s < VORTEX_STREAKS_PER_LINE; s++) {
            const u = (phase * 1.18 + s / VORTEX_STREAKS_PER_LINE + vi * 0.35) % 1;
            curve.getPointAt(u, pos);
            curve.getTangentAt(u, tangent).normalize();
            quat.setFromUnitVectors(xAxis, tangent);
            dummy.position.copy(pos);
            dummy.quaternion.copy(quat);
            const fade = Math.pow(Math.max(0.001, Math.sin(u * Math.PI)), 0.85) * vortexBlendRef.current;
            dummy.scale.set(0.075 + 0.055 * fade, 0.009 * fade, 0.009 * fade);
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
      {/* Translucent aerodynamic laminar & caret intake flow ribbons */}
      {laminarLines.map((line, i) => (
        <mesh
          key={`lam-tube-${i}`}
          geometry={lamTubeGeoms[i]}
          material={line.kind === 'intake' ? intakeMat : lamMat}
          raycast={() => null}
        />
      ))}

      {/* Helical expanding wingtip condensation vortex ribbons */}
      {vortexLines.map((_, i) => (
        <mesh
          key={`vor-tube-${i}`}
          geometry={vorTubeGeoms[i]}
          material={vorMat}
          visible={airspeedMs >= 22}
          raycast={() => null}
        />
      ))}

      {/* Animated tapered aerodynamic velocity streaks */}
      <instancedMesh
        ref={instMeshRef}
        args={[streakGeom, undefined, totalLamInstances]}
        raycast={() => null}
      >
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.88} depthWrite={false} />
      </instancedMesh>

      {/* Animated helical wingtip vortex condensation streaks */}
      <instancedMesh
        ref={vortexInstRef}
        args={[streakGeom, undefined, totalVortexInstances]}
        raycast={() => null}
      >
        <meshBasicMaterial color="#0369A1" transparent opacity={0.84} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
