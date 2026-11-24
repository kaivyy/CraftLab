import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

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
 * Animates authentic 4-stroke internal cylinder phenomena with zero per-frame allocations:
 * - Intake stroke (360-540 deg): cyan air-fuel mist charge swirling downward
 * - Compression stroke (540-720 deg): dense pressurized blue-violet charge compression toward TDC
 * - Spark Ignition / Diesel DI (720-adv to +18 deg ATDC): crisp electric blue-white arc / spray cone
 * - Power Combustion Flame (0-155 deg ATDC): 3-layer volumetric plasma fireball chasing piston
 * - Exhaust stroke (180-360 deg ATDC): hot amber-grey gas wisps scavenging upward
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
  const midFlameRefs = useRef<Array<THREE.Mesh | null>>([]);
  const coreFlameRefs = useRef<Array<THREE.Mesh | null>>([]);
  const airGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const airMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const exhaustRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const exhaustMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);

  useFrame(({ clock }) => {
    const active = enabled && running;
    const tClock = clock.getElapsedTime();
    const loadScale = 0.68 + 0.55 * (throttlePct / 100) + Math.min(0.4, boostBar * 0.22);
    const theta = crankDegRef.current;
    const adv = Math.max(6, Math.min(36, ignitionAdvanceDeg));

    for (let i = 0; i < chambers.length; i++) {
      const ch = chambers[i];
      const sparkGrp = sparkRefs.current[i];
      const outFlame = outerFlameRefs.current[i];
      const midFlame = midFlameRefs.current[i];
      const coreFlame = coreFlameRefs.current[i];
      const airGrp = airGroupRefs.current[i];
      const airMat = airMatRefs.current[i];
      const exRing = exhaustRingRefs.current[i];
      const exMat = exhaustMatRefs.current[i];

      if (!active) {
        if (sparkGrp) sparkGrp.visible = false;
        if (outFlame) outFlame.visible = false;
        if (midFlame) midFlame.visible = false;
        if (coreFlame) coreFlame.visible = false;
        if (airGrp) airGrp.visible = false;
        if (exRing) exRing.visible = false;
        continue;
      }

      const pos = (((theta - ch.fireAtDeg) % 720) + 720) % 720;
      const rB = ch.boreRadius;
      const stroke = ch.strokeLength;

      // 1. Ignition Spark Arc (or Diesel DI spray flash) around TDC combustion
      const inSpark = pos >= 720 - adv || pos <= 22;
      if (sparkGrp) {
        sparkGrp.visible = inSpark;
        if (inSpark) {
          const pulse = 0.82 + 0.38 * Math.abs(Math.sin(tClock * 55 + i * 2.1));
          sparkGrp.rotation.y = (tClock * 24 + i * 1.7) % (Math.PI * 2);
          sparkGrp.scale.set(rB * pulse, rB * pulse, rB * pulse);
        }
      }

      // 2. Three-Layer Volumetric Combustion Fireball (0..155 deg ATDC)
      const inPower = pos >= 0 && pos <= 155;
      if (outFlame && midFlame && coreFlame) {
        outFlame.visible = inPower;
        midFlame.visible = inPower;
        coreFlame.visible = inPower;
        if (inPower) {
          const u = pos / 155;
          const flameEnv = Math.sin(Math.PI * Math.pow(u, 0.55));
          const chaseY = -rB * 0.14 - stroke * 0.62 * Math.sin((pos / 180) * Math.PI * 0.5);
          const radScale = rB * (0.35 + 0.62 * flameEnv) * loadScale;
          const heightScale = Math.max(rB * 0.28, (rB * 0.45 + stroke * 0.34 * flameEnv) * loadScale);
          const flicker = 0.92 + 0.16 * Math.sin(tClock * 62 + i * 3.3);

          outFlame.position.set(0, chaseY, 0);
          outFlame.scale.set(radScale * flicker, heightScale, radScale * flicker);
          (outFlame.material as THREE.MeshBasicMaterial).opacity = Math.min(0.85, 0.68 * flameEnv * loadScale);

          midFlame.position.set(0, chaseY + rB * 0.06, 0);
          midFlame.scale.set(radScale * 0.72 * flicker, heightScale * 0.78, radScale * 0.72 * flicker);
          (midFlame.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, 0.84 * flameEnv);

          const coreEnv = Math.max(0, 1 - u * 1.6);
          coreFlame.visible = coreEnv > 0.05;
          coreFlame.position.set(0, chaseY + rB * 0.12, 0);
          coreFlame.scale.setScalar(rB * (0.32 + 0.32 * coreEnv) * loadScale);
          (coreFlame.material as THREE.MeshBasicMaterial).opacity = Math.min(0.98, 0.95 * coreEnv);
        }
      }

      // 3. Intake Swirl & Compression Charge Mist (360..720 deg ATDC)
      const inIntake = pos >= 360 && pos < 540;
      const inComp = pos >= 540 && pos < 720;
      if (airGrp && airMat) {
        airGrp.visible = inIntake || inComp;
        if (inIntake) {
          const u = (pos - 360) / 180;
          const pistonFrac = Math.sin(Math.PI * 0.5 * u);
          airGrp.position.set(0, -stroke * 0.78 * pistonFrac - rB * 0.1, 0);
          airGrp.rotation.y = tClock * 14 + u * 6;
          airGrp.scale.set(rB * 0.82, rB * (0.28 + 0.3 * pistonFrac), rB * 0.82);
          airMat.color.set('#38BDF8');
          airMat.opacity = 0.42 * Math.sin(Math.PI * u) * (0.8 + boostBar * 0.35);
        } else if (inComp) {
          const u = (pos - 540) / 180;
          const remFrac = Math.cos(Math.PI * 0.5 * u);
          airGrp.position.set(0, -stroke * 0.72 * remFrac - rB * 0.08, 0);
          airGrp.rotation.y = tClock * 18 + u * 8;
          airGrp.scale.set(rB * (0.76 - 0.16 * u), rB * (0.16 + 0.25 * remFrac), rB * (0.76 - 0.16 * u));
          airMat.color.set(u > 0.7 ? '#A5F3FC' : '#60A5FA');
          airMat.opacity = 0.22 + 0.38 * u;
        }
      }

      // 4. Exhaust Scavenging Pulse (180..360 deg ATDC)
      const inExh = pos >= 180 && pos < 360;
      if (exRing && exMat) {
        exRing.visible = inExh;
        if (inExh) {
          const u = (pos - 180) / 180;
          exRing.position.set(0, -stroke * 0.75 * (1 - u) + rB * 0.05, 0);
          exRing.scale.set(rB * (0.85 - 0.3 * u), rB * 0.35, rB * (0.85 - 0.3 * u));
          exMat.color.set(u < 0.45 ? '#FB923C' : '#94A3B8');
          exMat.opacity = 0.36 * Math.sin(Math.PI * u);
        }
      }
    }
  });

  return (
    <group>
      {chambers.map((ch, idx) => (
        <group key={idx} position={ch.position} rotation={ch.rotation ?? [0, 0, 0]}>
          {/* Electric Spark Ignition Arc / Diesel Auto-Ignition Cone */}
          <group
            ref={(el) => {
              sparkRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh>
              <sphereGeometry args={[0.26, 10, 10]} />
              <meshBasicMaterial
                color={isDiesel ? '#FEF08A' : '#E0F2FE'}
                transparent
                opacity={0.95}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            {[0, Math.PI / 3, (2 * Math.PI) / 3].map((ang, bi) => (
              <mesh key={bi} position={[0, -0.22, 0]} rotation={[0, ang, bi === 1 ? 0.35 : -0.3]}>
                <boxGeometry args={[0.07, 0.56, 0.07]} />
                <meshBasicMaterial
                  color={isDiesel ? '#F59E0B' : '#38BDF8'}
                  transparent
                  opacity={0.92}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </group>

          {/* Outer Flame Sphere */}
          <mesh
            ref={(el) => {
              outerFlameRefs.current[idx] = el;
            }}
            visible={false}
          >
            <sphereGeometry args={[1, 14, 12]} />
            <meshBasicMaterial
              color="#EA580C"
              transparent
              opacity={0.72}
              blending={THREE.NormalBlending}
              depthWrite={false}
            />
          </mesh>

          {/* Mid Orange Flame */}
          <mesh
            ref={(el) => {
              midFlameRefs.current[idx] = el;
            }}
            visible={false}
          >
            <sphereGeometry args={[1, 12, 10]} />
            <meshBasicMaterial
              color="#FF7B00"
              transparent
              opacity={0.82}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>

          {/* Hot Yellow-White Plasma Core */}
          <mesh
            ref={(el) => {
              coreFlameRefs.current[idx] = el;
            }}
            visible={false}
          >
            <sphereGeometry args={[1, 10, 10]} />
            <meshBasicMaterial
              color="#FEF08A"
              transparent
              opacity={0.95}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>

          {/* Swirling Intake / Compression Charge Rings */}
          <group
            ref={(el) => {
              airGroupRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.62, 0.18, 8, 20]} />
              <meshBasicMaterial
                ref={(el) => {
                  airMatRefs.current[idx] = el;
                }}
                color="#38BDF8"
                transparent
                opacity={0.42}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.72, 0.56, 0.45, 16, 1, true]} />
              <meshBasicMaterial
                color="#7DD3FC"
                transparent
                opacity={0.22}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </group>

          {/* Scavenging Exhaust Gas Wisp */}
          <mesh
            ref={(el) => {
              exhaustRingRefs.current[idx] = el;
            }}
            visible={false}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <torusGeometry args={[0.58, 0.16, 8, 18]} />
            <meshBasicMaterial
              ref={(el) => {
                exhaustMatRefs.current[idx] = el;
              }}
              color="#FB923C"
              transparent
              opacity={0.34}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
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

const STREAM_COUNT = 6;
const PLUME_COUNT = 5;

/**
 * Animates directional blue intake airflow streamlines into the throttle/plenum
 * and hot exhaust vapor + high-load flame pulses exiting the tailpipe/collector.
 */
export function ExternalFlowAndPlumeFx({
  intakeAnchor,
  exhaustAnchor,
  running,
  throttlePct,
  boostBar = 0,
  enabled,
}: ExternalFlowAndPlumeFxProps) {
  const airStreakRefs = useRef<Array<THREE.Mesh | null>>([]);
  const plumeOrbRefs = useRef<Array<THREE.Mesh | null>>([]);
  const exFlameRef = useRef<THREE.Group | null>(null);

  const inQuat = useMemo(() => {
    if (!intakeAnchor) return new THREE.Quaternion();
    const d = new THREE.Vector3(...intakeAnchor.dir).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  }, [intakeAnchor]);

  const exQuat = useMemo(() => {
    if (!exhaustAnchor) return new THREE.Quaternion();
    const d = new THREE.Vector3(...exhaustAnchor.dir).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  }, [exhaustAnchor]);

  const tmpPerpA = useMemo(() => new THREE.Vector3(), []);
  const tmpPerpB = useMemo(() => new THREE.Vector3(), []);
  const tmpDir = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    const active = enabled && running;
    const t = clock.getElapsedTime();
    const thrNorm = throttlePct / 100;
    const flowSpeed = 1.6 + 3.2 * thrNorm + Math.min(1.5, boostBar * 0.7);

    // 1. Intake Airflow Streamlines flowing INTO intakeAnchor.pos along intakeAnchor.dir
    if (intakeAnchor) {
      tmpDir.set(...intakeAnchor.dir).normalize();
      tmpPerpA.set(Math.abs(tmpDir.y) < 0.9 ? 0 : 1, Math.abs(tmpDir.y) < 0.9 ? 1 : 0, 0).cross(tmpDir).normalize();
      tmpPerpB.copy(tmpDir).cross(tmpPerpA).normalize();

      for (let i = 0; i < STREAM_COUNT; i++) {
        const m = airStreakRefs.current[i];
        if (!m) continue;
        m.visible = active;
        if (!active) continue;

        const phase = (t * flowSpeed + i / STREAM_COUNT) % 1;
        const distBack = intakeAnchor.span * (1 - phase);
        const radAngle = (i / STREAM_COUNT) * Math.PI * 2 + phase * 1.4;
        const rRing = intakeAnchor.radius * (0.35 + 0.55 * (1 - phase));
        m.position.set(
          intakeAnchor.pos[0] - tmpDir.x * distBack + (tmpPerpA.x * Math.cos(radAngle) + tmpPerpB.x * Math.sin(radAngle)) * rRing,
          intakeAnchor.pos[1] - tmpDir.y * distBack + (tmpPerpA.y * Math.cos(radAngle) + tmpPerpB.y * Math.sin(radAngle)) * rRing,
          intakeAnchor.pos[2] - tmpDir.z * distBack + (tmpPerpA.z * Math.cos(radAngle) + tmpPerpB.z * Math.sin(radAngle)) * rRing
        );
        m.quaternion.copy(inQuat);
        const env = Math.sin(Math.PI * phase);
        const sR = intakeAnchor.radius * 0.065;
        const sL = intakeAnchor.span * (0.14 + 0.12 * thrNorm);
        m.scale.set(sR, sL * env + 0.0001, sR);
        const aMat = m.material as THREE.MeshBasicMaterial;
        aMat.color.set(boostBar > 0.25 ? '#0EA5E9' : '#0284C7');
        aMat.opacity = Math.min(0.86, (0.52 + 0.34 * thrNorm) * env);
      }
    }

    // 2. Exhaust Plume & Flame Jet shooting OUT from exhaustAnchor.pos along exhaustAnchor.dir
    if (exhaustAnchor) {
      tmpDir.set(...exhaustAnchor.dir).normalize();
      const pulseSpeed = 2.0 + 3.6 * thrNorm;

      for (let i = 0; i < PLUME_COUNT; i++) {
        const m = plumeOrbRefs.current[i];
        if (!m) continue;
        m.visible = active;
        if (!active) continue;

        const u = (t * pulseSpeed + i / PLUME_COUNT) % 1;
        const dist = exhaustAnchor.span * u;
        const spread = exhaustAnchor.radius * (0.24 + 0.52 * u);
        m.position.set(
          exhaustAnchor.pos[0] + tmpDir.x * dist,
          exhaustAnchor.pos[1] + tmpDir.y * dist,
          exhaustAnchor.pos[2] + tmpDir.z * dist
        );
        m.scale.setScalar(spread);
        const mat = m.material as THREE.MeshBasicMaterial;
        const hot = thrNorm >= 0.45 && u < 0.36;
        mat.color.set(hot ? '#EA580C' : '#64748B');
        mat.opacity = Math.sin(Math.PI * u) * (hot ? 0.38 : 0.24);
      }

      if (exFlameRef.current) {
        const showJet = active && thrNorm >= 0.45;
        exFlameRef.current.visible = showJet;
        if (showJet) {
          const jetBurst = Math.max(0.25, 0.55 + 0.5 * Math.sin(t * (28 + 30 * thrNorm)));
          const jetLen = exhaustAnchor.span * (0.42 + 0.42 * thrNorm) * jetBurst;
          const jetRad = exhaustAnchor.radius * (0.36 + 0.16 * thrNorm);
          exFlameRef.current.position.set(
            exhaustAnchor.pos[0] + tmpDir.x * jetLen * 0.45,
            exhaustAnchor.pos[1] + tmpDir.y * jetLen * 0.45,
            exhaustAnchor.pos[2] + tmpDir.z * jetLen * 0.45
          );
          exFlameRef.current.quaternion.copy(exQuat);
          exFlameRef.current.scale.set(jetRad, jetLen, jetRad);
        }
      }
    }
  });

  return (
    <group>
      {intakeAnchor &&
        Array.from({ length: STREAM_COUNT }, (_, i) => (
          <mesh
            key={`air_${i}`}
            ref={(el) => {
              airStreakRefs.current[i] = el;
            }}
            visible={false}
          >
            <cylinderGeometry args={[0.7, 1, 1, 8]} />
            <meshBasicMaterial
              color="#0284C7"
              transparent
              opacity={0.72}
              blending={THREE.NormalBlending}
              depthWrite={false}
            />
          </mesh>
        ))}

      {exhaustAnchor && (
        <>
          {Array.from({ length: PLUME_COUNT }, (_, i) => (
            <mesh
              key={`ex_orb_${i}`}
              ref={(el) => {
                plumeOrbRefs.current[i] = el;
              }}
              visible={false}
            >
              <sphereGeometry args={[1, 10, 10]} />
              <meshBasicMaterial
                color="#64748B"
                transparent
                opacity={0.28}
                blending={THREE.NormalBlending}
                depthWrite={false}
              />
            </mesh>
          ))}
          <group
            ref={(el) => {
              exFlameRef.current = el;
            }}
            visible={false}
          >
            <mesh>
              <coneGeometry args={[1, 1, 14]} />
              <meshBasicMaterial
                color="#EA580C"
                transparent
                opacity={0.78}
                blending={THREE.NormalBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, -0.18, 0]} scale={[0.56, 0.65, 0.56]}>
              <coneGeometry args={[1, 1, 12]} />
              <meshBasicMaterial
                color="#FACC15"
                transparent
                opacity={0.9}
                blending={THREE.NormalBlending}
                depthWrite={false}
              />
            </mesh>
          </group>
        </>
      )}
    </group>
  );
}
