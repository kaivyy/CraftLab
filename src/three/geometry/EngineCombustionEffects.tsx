import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  createCombustionFireballMaterial,
  createFlamePlumeGeometry,
  createFlowRibbonMaterial,
  createHelicalSwirlMaterial,
  createSmokePuffMaterial,
  createTaperedStreakGeometry,
  createVolumetricFlameMaterial,
} from '../effects/volumetricFxShaders';

export interface CylinderChamberAnchor {
  position: [number, number, number];
  rotation?: [number, number, number];
  boreRadius: number;
  strokeLength: number;
  fireAtDeg: number;
}

export interface FlowAnchor {
  pos: [number, number, number];
  dir: [number, number, number];
  radius: number;
  span: number;
}

interface CylinderFourStrokeFxProps {
  chambers: CylinderChamberAnchor[];
  crankDegRef: React.MutableRefObject<number>;
  running: boolean;
  throttlePct: number;
  boostBar?: number;
  isDiesel?: boolean;
  ignitionAdvanceDeg?: number;
  enabled: boolean;
}

/**
 * Animates authentic 4-stroke internal cylinder phenomena with volumetric GLSL shaders and zero per-frame allocations:
 * - Intake stroke (360-540 deg): helical cyan air-fuel mist charge swirling downward
 * - Compression stroke (540-720 deg): dense pressurized blue-violet charge compression toward TDC
 * - Spark Ignition / Diesel DI (720-adv to +22 deg ATDC): crisp electric plasma cones / spray flash
 * - Power Combustion Flame (0-155 deg ATDC): dual-layer displaced GLSL plasma fireball chasing piston
 * - Exhaust stroke (180-360 deg ATDC): turbulent amber-to-slate scavenging vapor rising to valves
 */
export function CylinderFourStrokeFx({
  chambers,
  crankDegRef,
  running,
  throttlePct,
  boostBar = 0,
  isDiesel = false,
  ignitionAdvanceDeg = 22,
  enabled,
}: CylinderFourStrokeFxProps) {
  const sparkRefs = useRef<Array<THREE.Group | null>>([]);
  const outerFlameRefs = useRef<Array<THREE.Mesh | null>>([]);
  const coreFlameRefs = useRef<Array<THREE.Mesh | null>>([]);
  const airMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const exhaustMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const fxTimeRef = useRef(0);

  const {
    fireSphereGeom,
    coreSphereGeom,
    swirlCylGeom,
    sparkConeGeom,
    sparkCoreGeom,
    outerFireMats,
    innerFireMats,
    airSwirlMats,
    exSwirlMats,
  } = useMemo(() => {
    const count = Math.max(1, chambers.length);
    return {
      fireSphereGeom: new THREE.SphereGeometry(1, 22, 16),
      coreSphereGeom: new THREE.SphereGeometry(1, 16, 12),
      swirlCylGeom: new THREE.CylinderGeometry(0.76, 0.56, 0.56, 24, 1, true),
      sparkConeGeom: new THREE.ConeGeometry(0.045, 0.52, 8),
      sparkCoreGeom: new THREE.SphereGeometry(0.24, 12, 10),
      outerFireMats: Array.from({ length: count }, () => createCombustionFireballMaterial()),
      innerFireMats: Array.from({ length: count }, () => createCombustionFireballMaterial()),
      airSwirlMats: Array.from({ length: count }, () =>
        createHelicalSwirlMaterial({ color: '#0284C7', opacity: 0.62, twists: 2.8 })
      ),
      exSwirlMats: Array.from({ length: count }, () =>
        createHelicalSwirlMaterial({ color: '#EA580C', opacity: 0.48, twists: 2.2 })
      ),
    };
  }, [chambers.length]);

  useEffect(() => {
    return () => {
      fireSphereGeom.dispose();
      coreSphereGeom.dispose();
      swirlCylGeom.dispose();
      sparkConeGeom.dispose();
      sparkCoreGeom.dispose();
      outerFireMats.forEach((m) => m.dispose());
      innerFireMats.forEach((m) => m.dispose());
      airSwirlMats.forEach((m) => m.dispose());
      exSwirlMats.forEach((m) => m.dispose());
    };
  }, [
    fireSphereGeom,
    coreSphereGeom,
    swirlCylGeom,
    sparkConeGeom,
    sparkCoreGeom,
    outerFireMats,
    innerFireMats,
    airSwirlMats,
    exSwirlMats,
  ]);

  const colAirIntake = useMemo(() => new THREE.Color('#0284C7'), []);
  const colAirComp = useMemo(() => new THREE.Color('#38BDF8'), []);
  const colExHot = useMemo(() => new THREE.Color('#EA580C'), []);
  const colExCool = useMemo(() => new THREE.Color('#64748B'), []);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    fxTimeRef.current += dt;
    const tFx = fxTimeRef.current;
    const active = enabled && running;
    const loadScale = 0.68 + 0.55 * (throttlePct / 100) + Math.min(0.4, boostBar * 0.22);
    const theta = crankDegRef.current;
    const adv = Math.max(6, Math.min(36, ignitionAdvanceDeg));

    for (let i = 0; i < chambers.length; i++) {
      const ch = chambers[i];
      const sparkGrp = sparkRefs.current[i];
      const outFlame = outerFlameRefs.current[i];
      const coreFlame = coreFlameRefs.current[i];
      const airMesh = airMeshRefs.current[i];
      const exMesh = exhaustMeshRefs.current[i];

      if (!active) {
        if (sparkGrp) sparkGrp.visible = false;
        if (outFlame) outFlame.visible = false;
        if (coreFlame) coreFlame.visible = false;
        if (airMesh) airMesh.visible = false;
        if (exMesh) exMesh.visible = false;
        continue;
      }

      const pos = (((theta - ch.fireAtDeg) % 720) + 720) % 720;
      const rB = ch.boreRadius;
      const stroke = ch.strokeLength;

      // 1. Ignition Spark Plasma Cones (or Diesel DI spray flash) around TDC combustion
      const inSpark = pos >= 720 - adv || pos <= 22;
      if (sparkGrp) {
        sparkGrp.visible = inSpark;
        if (inSpark) {
          const pulse = 0.84 + 0.36 * Math.abs(Math.sin(tFx * 52 + i * 2.1));
          sparkGrp.rotation.y = (tFx * 22 + i * 1.7) % (Math.PI * 2);
          sparkGrp.scale.set(rB * pulse, rB * pulse, rB * pulse);
        }
      }

      // 2. Dual-Layer Displaced GLSL Volumetric Fireball (0..155 deg ATDC)
      const inPower = pos >= 0 && pos <= 155;
      if (outFlame && coreFlame) {
        outFlame.visible = inPower;
        coreFlame.visible = inPower;
        if (inPower) {
          const u = pos / 155;
          const flameEnv = Math.sin(Math.PI * Math.pow(Math.max(0.001, u), 0.55));
          const chaseY = -rB * 0.14 - stroke * 0.62 * Math.sin((pos / 180) * Math.PI * 0.5);
          const radScale = rB * (0.36 + 0.58 * flameEnv) * loadScale;
          const heightScale = Math.max(rB * 0.28, (rB * 0.44 + stroke * 0.32 * flameEnv) * loadScale);

          outFlame.position.set(0, chaseY, 0);
          outFlame.scale.set(radScale, heightScale, radScale);
          const oMat = outerFireMats[i];
          if (oMat) {
            oMat.uniforms.uTime.value = tFx;
            oMat.uniforms.uSeed.value = i * 0.19;
            oMat.uniforms.uCoreHeat.value = 0.35 + 0.55 * (1 - u);
            oMat.uniforms.uIntensity.value = Math.min(1.18, 0.9 * flameEnv * loadScale);
          }

          const coreEnv = Math.max(0, 1 - u * 1.55);
          coreFlame.visible = coreEnv > 0.04;
          coreFlame.position.set(0, chaseY + rB * 0.1, 0);
          coreFlame.scale.set(
            rB * (0.3 + 0.34 * coreEnv) * loadScale,
            rB * (0.28 + 0.32 * coreEnv) * loadScale,
            rB * (0.3 + 0.34 * coreEnv) * loadScale
          );
          const cMat = innerFireMats[i];
          if (cMat) {
            cMat.uniforms.uTime.value = tFx * 1.2;
            cMat.uniforms.uSeed.value = i * 0.31 + 0.5;
            cMat.uniforms.uCoreHeat.value = 1.0;
            cMat.uniforms.uIntensity.value = Math.min(1.25, 1.05 * coreEnv);
          }
        }
      }

      // 3. Helical Intake Swirl & Pressurized Compression Mist (360..720 deg ATDC)
      const inIntake = pos >= 360 && pos < 540;
      const inComp = pos >= 540 && pos < 720;
      if (airMesh) {
        airMesh.visible = inIntake || inComp;
        const aMat = airSwirlMats[i];
        if (inIntake && aMat) {
          const u = (pos - 360) / 180;
          const pistonFrac = Math.sin(Math.PI * 0.5 * u);
          airMesh.position.set(0, -stroke * 0.72 * pistonFrac - rB * 0.12, 0);
          airMesh.rotation.y = tFx * 10 + u * 5;
          airMesh.scale.set(rB * 0.88, rB * (0.38 + 0.45 * pistonFrac), rB * 0.88);
          aMat.uniforms.uTime.value = tFx * 2.4;
          aMat.uniforms.uColor.value.copy(colAirIntake);
          aMat.uniforms.uOpacity.value = Math.min(
            0.78,
            0.54 * Math.sin(Math.PI * u) * (0.85 + boostBar * 0.35)
          );
        } else if (inComp && aMat) {
          const u = (pos - 540) / 180;
          const remFrac = Math.cos(Math.PI * 0.5 * u);
          airMesh.position.set(0, -stroke * 0.68 * remFrac - rB * 0.08, 0);
          airMesh.rotation.y = tFx * 14 + u * 7;
          airMesh.scale.set(
            rB * (0.82 - 0.16 * u),
            rB * (0.2 + 0.35 * remFrac),
            rB * (0.82 - 0.16 * u)
          );
          aMat.uniforms.uColor.value.copy(colAirIntake).lerp(colAirComp, u * 0.85);
          aMat.uniforms.uTime.value = tFx * 3.0;
          aMat.uniforms.uOpacity.value = 0.28 + 0.42 * u;
        }
      }

      // 4. Exhaust Scavenging Helical Vapor (180..360 deg ATDC)
      const inExh = pos >= 180 && pos < 360;
      if (exMesh) {
        exMesh.visible = inExh;
        const eMat = exSwirlMats[i];
        if (inExh && eMat) {
          const u = (pos - 180) / 180;
          exMesh.position.set(0, -stroke * 0.7 * (1 - u) + rB * 0.05, 0);
          exMesh.rotation.y = -tFx * 8 + u * 4;
          exMesh.scale.set(rB * (0.88 - 0.28 * u), rB * 0.5, rB * (0.88 - 0.28 * u));
          eMat.uniforms.uTime.value = tFx * 2.2;
          eMat.uniforms.uColor.value.copy(colExHot).lerp(colExCool, Math.min(1, u * 1.15));
          eMat.uniforms.uOpacity.value = 0.44 * Math.sin(Math.PI * u);
        }
      }
    }
  });

  return (
    <group>
      {chambers.map((ch, idx) => (
        <group key={idx} position={ch.position} rotation={ch.rotation ?? [0, 0, 0]}>
          {/* Electric Spark Plasma Cones / Diesel Auto-Ignition Core */}
          <group
            ref={(el) => {
              sparkRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh geometry={sparkCoreGeom} raycast={() => null}>
              <meshBasicMaterial
                color={isDiesel ? '#FACC15' : '#0EA5E9'}
                transparent
                opacity={0.92}
                depthWrite={false}
              />
            </mesh>
            {[0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((ang, bi) => (
              <mesh
                key={bi}
                geometry={sparkConeGeom}
                position={[0, -0.22, 0]}
                rotation={[0, ang, bi % 2 === 0 ? 0.34 : -0.3]}
                raycast={() => null}
              >
                <meshBasicMaterial
                  color={isDiesel ? '#F97316' : '#38BDF8'}
                  transparent
                  opacity={0.88}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </group>

          {/* Outer Volumetric GLSL Turbulent Flame Front */}
          <mesh
            ref={(el) => {
              outerFlameRefs.current[idx] = el;
            }}
            geometry={fireSphereGeom}
            material={outerFireMats[idx]}
            visible={false}
            raycast={() => null}
          />

          {/* Inner High-Temperature Incandescent Core */}
          <mesh
            ref={(el) => {
              coreFlameRefs.current[idx] = el;
            }}
            geometry={coreSphereGeom}
            material={innerFireMats[idx]}
            visible={false}
            raycast={() => null}
          />

          {/* Helical Swirling Intake / Compression Charge Mist */}
          <mesh
            ref={(el) => {
              airMeshRefs.current[idx] = el;
            }}
            geometry={swirlCylGeom}
            material={airSwirlMats[idx]}
            visible={false}
            raycast={() => null}
          />

          {/* Scavenging Exhaust Vapor Swirl */}
          <mesh
            ref={(el) => {
              exhaustMeshRefs.current[idx] = el;
            }}
            geometry={swirlCylGeom}
            material={exSwirlMats[idx]}
            visible={false}
            raycast={() => null}
          />
        </group>
      ))}
    </group>
  );
}

interface ExternalFlowAndPlumeFxProps {
  intakeAnchor: FlowAnchor | null;
  exhaustAnchor: FlowAnchor | null;
  running: boolean;
  throttlePct: number;
  boostBar?: number;
  enabled: boolean;
}

const INTAKE_RIBBON_COUNT = 3;
const INTAKE_STREAK_COUNT = 14;
const PLUME_PUFF_COUNT = 14;

/**
 * Animates converging helical blue intake airflow ribbons + tapered slipstream streaks
 * into the throttle/plenum, plus volumetric billowing thermal smoke/vapor and turbulent
 * exhaust flame jet exiting the tailpipe/collector.
 */
export function ExternalFlowAndPlumeFx({
  intakeAnchor,
  exhaustAnchor,
  running,
  throttlePct,
  boostBar = 0,
  enabled,
}: ExternalFlowAndPlumeFxProps) {
  const airInstRef = useRef<THREE.InstancedMesh | null>(null);
  const puffRefs = useRef<Array<THREE.Mesh | null>>([]);
  const exFlameRef = useRef<THREE.Group | null>(null);
  const exOuterMeshRef = useRef<THREE.Mesh | null>(null);
  const exInnerMeshRef = useRef<THREE.Mesh | null>(null);

  const inPhaseRef = useRef(0);
  const exPhaseRef = useRef(0);
  const fxTimeRef = useRef(0);
  const smoothInSpeedRef = useRef(1.8);
  const smoothExSpeedRef = useRef(2.0);
  const smoothJetBlendRef = useRef(0);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpPos = useMemo(() => new THREE.Vector3(), []);
  const tmpTan = useMemo(() => new THREE.Vector3(), []);
  const xAxis = useMemo(() => new THREE.Vector3(1, 0, 0), []);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpPerpA = useMemo(() => new THREE.Vector3(), []);
  const tmpPerpB = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);

  const exQuat = useMemo(() => {
    if (!exhaustAnchor) return new THREE.Quaternion();
    const d = new THREE.Vector3(...exhaustAnchor.dir).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  }, [exhaustAnchor]);

  const {
    inCurves,
    inTubeGeoms,
    inRibbonMat,
    streakGeom,
    puffGeom,
    puffMats,
    exOuterGeom,
    exInnerGeom,
    exOuterMat,
    exInnerMat,
  } = useMemo(() => {
    const curves: THREE.CatmullRomCurve3[] = [];
    const tubes: THREE.TubeGeometry[] = [];
    if (intakeAnchor) {
      const dir = new THREE.Vector3(...intakeAnchor.dir).normalize();
      const perpA = new THREE.Vector3(
        Math.abs(dir.y) < 0.9 ? 0 : 1,
        Math.abs(dir.y) < 0.9 ? 1 : 0,
        0
      )
        .cross(dir)
        .normalize();
      const perpB = new THREE.Vector3().copy(dir).cross(perpA).normalize();
      const anchorV = new THREE.Vector3(...intakeAnchor.pos);

      for (let ri = 0; ri < INTAKE_RIBBON_COUNT; ri++) {
        const baseAng = (ri / INTAKE_RIBBON_COUNT) * Math.PI * 2;
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 8; k++) {
          const u = k / 8;
          const distBack = intakeAnchor.span * (1 - u);
          const ang = baseAng + u * 1.55;
          const rRing = intakeAnchor.radius * (0.94 - 0.68 * Math.pow(u, 0.85));
          const p = new THREE.Vector3()
            .copy(anchorV)
            .addScaledVector(dir, -distBack)
            .addScaledVector(perpA, Math.cos(ang) * rRing)
            .addScaledVector(perpB, Math.sin(ang) * rRing);
          pts.push(p);
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        curves.push(curve);
        tubes.push(
          new THREE.TubeGeometry(curve, 32, Math.max(0.0022, intakeAnchor.radius * 0.042), 6, false)
        );
      }
    }

    const rMat = createFlowRibbonMaterial({
      baseColor: '#0284C7',
      pulseColor: '#38BDF8',
      baseOpacity: 0.18,
      pulseOpacity: 0.72,
      pulseFreq: 2.8,
    });
    const stGeom = createTaperedStreakGeometry(1, 0.45, 8);
    const pGeom = new THREE.SphereGeometry(1, 14, 12);
    const pMats = Array.from({ length: PLUME_PUFF_COUNT }, () => createSmokePuffMaterial());
    const flOutGeom = createFlamePlumeGeometry(1.0, 1.0, 24, 18);
    const flInGeom = createFlamePlumeGeometry(0.62, 0.76, 20, 14);
    const flOutMat = createVolumetricFlameMaterial({
      innerCore: false,
      shockDiamonds: false,
      dispScale: 0.085,
    });
    const flInMat = createVolumetricFlameMaterial({
      innerCore: true,
      shockDiamonds: false,
      dispScale: 0.055,
    });

    return {
      inCurves: curves,
      inTubeGeoms: tubes,
      inRibbonMat: rMat,
      streakGeom: stGeom,
      puffGeom: pGeom,
      puffMats: pMats,
      exOuterGeom: flOutGeom,
      exInnerGeom: flInGeom,
      exOuterMat: flOutMat,
      exInnerMat: flInMat,
    };
  }, [intakeAnchor]);

  useEffect(() => {
    return () => {
      inTubeGeoms.forEach((g) => g.dispose());
      inRibbonMat.dispose();
      streakGeom.dispose();
      puffGeom.dispose();
      puffMats.forEach((m) => m.dispose());
      exOuterGeom.dispose();
      exInnerGeom.dispose();
      exOuterMat.dispose();
      exInnerMat.dispose();
    };
  }, [
    inTubeGeoms,
    inRibbonMat,
    streakGeom,
    puffGeom,
    puffMats,
    exOuterGeom,
    exInnerGeom,
    exOuterMat,
    exInnerMat,
  ]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    fxTimeRef.current += dt;
    const tFx = fxTimeRef.current;
    const active = enabled && running;
    const thrNorm = throttlePct / 100;
    const damp = 1 - Math.exp(-6.0 * dt);

    // 1. Converging Intake Airflow Streamline Ribbons & Streaks
    if (intakeAnchor) {
      const targetInSpeed = 1.6 + 3.2 * thrNorm + Math.min(1.5, boostBar * 0.7);
      smoothInSpeedRef.current += (targetInSpeed - smoothInSpeedRef.current) * damp;
      inPhaseRef.current += dt * smoothInSpeedRef.current;

      inRibbonMat.uniforms.uTime.value = inPhaseRef.current;
      inRibbonMat.uniforms.uIntensity.value = active ? 0.78 + 0.35 * thrNorm : 0;
      if (boostBar > 0.25) {
        inRibbonMat.uniforms.uBaseColor.value.set('#0284C7');
        inRibbonMat.uniforms.uPulseColor.value.set('#7DD3FC');
      } else {
        inRibbonMat.uniforms.uBaseColor.value.set('#0369A1');
        inRibbonMat.uniforms.uPulseColor.value.set('#38BDF8');
      }

      if (airInstRef.current) {
        airInstRef.current.visible = active;
        if (active && inCurves.length > 0) {
          for (let i = 0; i < INTAKE_STREAK_COUNT; i++) {
            const curve = inCurves[i % inCurves.length];
            const u = (inPhaseRef.current + i / INTAKE_STREAK_COUNT) % 1;
            curve.getPointAt(u, tmpPos);
            curve.getTangentAt(u, tmpTan).normalize();
            tmpQuat.setFromUnitVectors(xAxis, tmpTan);
            dummy.position.copy(tmpPos);
            dummy.quaternion.copy(tmpQuat);
            const fade = Math.sin(u * Math.PI);
            const sR = Math.max(0.003, intakeAnchor.radius * 0.14 * fade);
            const sL = intakeAnchor.span * (0.14 + 0.12 * thrNorm) * fade;
            dummy.scale.set(sL + 0.0001, sR, sR);
            dummy.updateMatrix();
            airInstRef.current.setMatrixAt(i, dummy.matrix);
          }
          airInstRef.current.instanceMatrix.needsUpdate = true;
        }
      }
    }

    // 2. Exhaust Buoyant Volumetric Smoke/Vapor Plume & Turbulent Flame Jet
    if (exhaustAnchor) {
      tmpDir.set(...exhaustAnchor.dir).normalize();
      tmpPerpA
        .set(Math.abs(tmpDir.y) < 0.9 ? 0 : 1, Math.abs(tmpDir.y) < 0.9 ? 1 : 0, 0)
        .cross(tmpDir)
        .normalize();
      tmpPerpB.copy(tmpDir).cross(tmpPerpA).normalize();

      const targetExSpeed = 1.85 + 3.4 * thrNorm + Math.min(0.8, boostBar * 0.4);
      smoothExSpeedRef.current += (targetExSpeed - smoothExSpeedRef.current) * damp;
      exPhaseRef.current += dt * smoothExSpeedRef.current;

      const targetJetBlend = active
        ? THREE.MathUtils.smoothstep(thrNorm + Math.min(0.25, boostBar * 0.12), 0.34, 0.72)
        : 0;
      smoothJetBlendRef.current += (targetJetBlend - smoothJetBlendRef.current) * (1 - Math.exp(-8.0 * dt));
      const jetBlend = smoothJetBlendRef.current;

      for (let i = 0; i < PLUME_PUFF_COUNT; i++) {
        const m = puffRefs.current[i];
        if (!m) continue;
        m.visible = active;
        if (!active) continue;

        const u = (exPhaseRef.current + i / PLUME_PUFF_COUNT) % 1;
        const dist = exhaustAnchor.span * (0.06 + 0.98 * u);
        const swirlAng = u * 3.6 + i * 1.45 + tFx * 1.2;
        const swirlOff = exhaustAnchor.radius * (0.06 + 0.24 * u);
        const buoyancyY = u * u * exhaustAnchor.span * 0.32;
        const puffRad = exhaustAnchor.radius * (0.28 + 0.72 * Math.pow(Math.max(0.001, u), 0.75));

        m.position.set(
          exhaustAnchor.pos[0] +
            tmpDir.x * dist +
            (tmpPerpA.x * Math.cos(swirlAng) + tmpPerpB.x * Math.sin(swirlAng)) * swirlOff,
          exhaustAnchor.pos[1] +
            tmpDir.y * dist +
            buoyancyY +
            (tmpPerpA.y * Math.cos(swirlAng) + tmpPerpB.y * Math.sin(swirlAng)) * swirlOff,
          exhaustAnchor.pos[2] +
            tmpDir.z * dist +
            (tmpPerpA.z * Math.cos(swirlAng) + tmpPerpB.z * Math.sin(swirlAng)) * swirlOff
        );
        m.scale.set(puffRad * (1.0 + u * 0.25), puffRad, puffRad * (1.0 + u * 0.25));

        const pMat = puffMats[i];
        if (pMat) {
          pMat.uniforms.uTime.value = tFx + i * 0.37;
          pMat.uniforms.uSeed.value = (i * 0.17) % 1;
          const heatEnv = jetBlend * Math.max(0, 1 - u * 2.2);
          pMat.uniforms.uHeat.value = heatEnv;
          pMat.uniforms.uOpacity.value = Math.sin(Math.PI * u) * (0.34 + 0.16 * thrNorm);
        }
      }

      if (exFlameRef.current && exOuterMeshRef.current && exInnerMeshRef.current) {
        const showJet = active && jetBlend > 0.03;
        exFlameRef.current.visible = showJet;
        if (showJet) {
          const jetBurst = Math.max(0.45, 0.78 + 0.26 * Math.sin(tFx * (24 + 22 * thrNorm)));
          const jetLen = exhaustAnchor.span * (0.46 + 0.44 * thrNorm) * jetBlend * jetBurst;
          const jetRad = exhaustAnchor.radius * (0.34 + 0.18 * thrNorm) * (0.7 + 0.3 * jetBlend);
          exFlameRef.current.position.set(
            exhaustAnchor.pos[0],
            exhaustAnchor.pos[1],
            exhaustAnchor.pos[2]
          );
          exFlameRef.current.quaternion.copy(exQuat);
          exFlameRef.current.scale.set(jetRad, jetLen, jetRad);

          exOuterMat.uniforms.uTime.value = tFx * 1.3;
          exOuterMat.uniforms.uIntensity.value = 0.88 * jetBlend;
          exOuterMat.uniforms.uAfterburner.value = boostBar > 0.6 && thrNorm > 0.8 ? 0.35 : 0.0;

          exInnerMat.uniforms.uTime.value = tFx * 1.5;
          exInnerMat.uniforms.uIntensity.value = 0.96 * jetBlend;
          exInnerMat.uniforms.uAfterburner.value = boostBar > 0.6 && thrNorm > 0.8 ? 0.45 : 0.0;
        }
      }
    }
  });

  return (
    <group>
      {intakeAnchor && (
        <>
          {inTubeGeoms.map((geom, ri) => (
            <mesh
              key={`air_rib_${ri}`}
              geometry={geom}
              material={inRibbonMat}
              visible={enabled && running}
              raycast={() => null}
            />
          ))}
          <instancedMesh
            ref={airInstRef}
            args={[streakGeom, undefined, INTAKE_STREAK_COUNT]}
            visible={false}
            raycast={() => null}
          >
            <meshBasicMaterial color="#0EA5E9" transparent opacity={0.85} depthWrite={false} />
          </instancedMesh>
        </>
      )}

      {exhaustAnchor && (
        <>
          {Array.from({ length: PLUME_PUFF_COUNT }, (_, i) => (
            <mesh
              key={`ex_puff_${i}`}
              ref={(el) => {
                puffRefs.current[i] = el;
              }}
              geometry={puffGeom}
              material={puffMats[i]}
              visible={false}
              raycast={() => null}
            />
          ))}
          <group
            ref={(el) => {
              exFlameRef.current = el;
            }}
            visible={false}
          >
            <mesh
              ref={(el) => {
                exOuterMeshRef.current = el;
              }}
              geometry={exOuterGeom}
              material={exOuterMat}
              raycast={() => null}
            />
            <mesh
              ref={(el) => {
                exInnerMeshRef.current = el;
              }}
              geometry={exInnerGeom}
              material={exInnerMat}
              raycast={() => null}
            />
          </group>
        </>
      )}
    </group>
  );
}
