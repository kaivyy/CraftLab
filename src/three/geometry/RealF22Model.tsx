import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Edges, Html, useGLTF } from '@react-three/drei';
import type { AircraftDesignState } from '@/types/aircraft';
import type { VisualizationMode } from '@/stores/useAppStore';
import { useAppStore } from '@/stores/useAppStore';
import {
  ASSEMBLY_PART_MAP,
  computeStagedExplodeOffset,
} from '@/modules/aircraft/geometry/assemblyConfig';
import { animationRuntime } from '../animationRuntime';

const MODEL_URL = '/models/f22-raptor.glb';
const NATIVE_LENGTH_M = 1.96;
const NATIVE_SPAN_M = 1.342;
const MM_TO_M = 0.001;

interface ExtractedPart {
  id: string;
  geometry: THREE.BufferGeometry;
  basePosition: [number, number, number];
  baseColor: string;
  metalness: number;
  roughness: number;
  baseOpacity: number;
  isGlass: boolean;
  isTurbineFront: boolean;
  isTurbineRear: boolean;
  isNozzle: boolean;
  isGear: boolean;
  isLeft: boolean;
  size: [number, number, number];
}

interface RealF22ModelProps {
  aircraft: AircraftDesignState;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  showBoundingBoxes: boolean;
  showLabels: boolean;
  sectionClipPercent: number;
  assemblyPlaying: boolean;
  assemblyDirection: 'disassemble' | 'assemble';
  assemblyLoop: boolean;
  assemblySpeed: number;
  gearDeployed: boolean;
  engineRunning: boolean;
}

export function RealF22Model({
  aircraft,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  showBoundingBoxes,
  showLabels,
  sectionClipPercent,
  assemblyPlaying,
  assemblyDirection,
  assemblyLoop,
  assemblySpeed,
  gearDeployed,
  engineRunning,
}: RealF22ModelProps) {
  const gltf = useGLTF(MODEL_URL);
  const partGroupRefs = useRef<Record<string, THREE.Group | null>>({});
  const rearMatRefs = useRef<Record<string, THREE.MeshStandardMaterial | null>>({});
  const internalGroupRefs = useRef<Record<string, THREE.Group | null>>({});
  const uiSyncTimerRef = useRef(0);
  const gearBlendRef = useRef(gearDeployed ? 1 : 0);

  // Extract clean part descriptors from the loaded GLB once
  const extractedParts = useMemo<ExtractedPart[]>(() => {
    const list: ExtractedPart[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const id = obj.name || obj.parent?.name || 'fuselage';
      const geo = obj.geometry;
      geo.computeBoundingBox();
      const bb = geo.boundingBox ?? new THREE.Box3();
      const sizeVec = new THREE.Vector3();
      bb.getSize(sizeVec);

      const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const std = srcMat as THREE.MeshStandardMaterial | undefined;
      const hex = std?.color ? `#${std.color.getHexString()}` : '#5A6470';

      list.push({
        id,
        geometry: geo,
        basePosition: [obj.position.x, obj.position.y, obj.position.z],
        baseColor: hex,
        metalness: std?.metalness ?? 0.45,
        roughness: std?.roughness ?? 0.55,
        baseOpacity: std?.opacity ?? 1,
        isGlass: id === 'canopy',
        isTurbineFront: id.startsWith('turbine_front_'),
        isTurbineRear: id.startsWith('turbine_rear_'),
        isNozzle: id.startsWith('nozzle_'),
        isGear: id.startsWith('gear_'),
        isLeft: id.includes('_left'),
        size: [
          Math.max(0.01, sizeVec.x),
          Math.max(0.01, sizeVec.y),
          Math.max(0.01, sizeVec.z),
        ],
      });
    });
    return list;
  }, [gltf.scene]);

  // Parametric scaling synchronized to aircraft geometry state
  const scaleX = (aircraft.geometry.overallLengthMm * MM_TO_M) / NATIVE_LENGTH_M;
  const scaleZ = (aircraft.geometry.wingspanMm * MM_TO_M) / NATIVE_SPAN_M;
  const scaleY = scaleX * (aircraft.geometry.fuselageHeightMm / 165);

  // Section clipping plane along X axis in world meters
  const clipPlane = useMemo(() => {
    const lengthM = aircraft.geometry.overallLengthMm * MM_TO_M;
    const worldCutX = (sectionClipPercent / 100 - 0.5) * lengthM;
    return new THREE.Plane(new THREE.Vector3(-1, 0, 0), worldCutX);
  }, [sectionClipPercent, aircraft.geometry.overallLengthMm]);

  // Keep animationRuntime synchronized when Exploded visualization mode is picked directly
  useEffect(() => {
    if (visualizationMode === 'exploded' && animationRuntime.assemblyProgress < 0.05 && !assemblyPlaying) {
      animationRuntime.assemblyProgress = 0.85;
      useAppStore.setState((s) => ({
        viewport: { ...s.viewport, assemblyProgress: 0.85 },
      }));
    }
  }, [visualizationMode, assemblyPlaying]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    const t = state.clock.elapsedTime;

    // 1. Advance staged Assembly/Disassembly progress when playing
    if (assemblyPlaying) {
      const dir = assemblyDirection === 'disassemble' ? 1 : -1;
      const next = animationRuntime.assemblyProgress + dir * dt * 0.24 * assemblySpeed;
      if (next >= 1) {
        animationRuntime.assemblyProgress = 1;
        if (assemblyLoop) {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyDirection: 'assemble', assemblyProgress: 1 },
          }));
        } else {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyPlaying: false, assemblyProgress: 1 },
          }));
        }
      } else if (next <= 0) {
        animationRuntime.assemblyProgress = 0;
        if (assemblyLoop) {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyDirection: 'disassemble', assemblyProgress: 0 },
          }));
        } else {
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyPlaying: false, assemblyProgress: 0 },
          }));
        }
      } else {
        animationRuntime.assemblyProgress = next;
        uiSyncTimerRef.current += dt;
        if (uiSyncTimerRef.current >= 0.08) {
          uiSyncTimerRef.current = 0;
          useAppStore.setState((s) => ({
            viewport: { ...s.viewport, assemblyProgress: next },
          }));
        }
      }
    }

    const prog = animationRuntime.assemblyProgress;
    const spool = animationRuntime.spool;

    // Smooth landing gear retract/deploy transition
    const gearTarget = gearDeployed || prog > 0.05 ? 1 : 0;
    gearBlendRef.current = THREE.MathUtils.lerp(gearBlendRef.current, gearTarget, Math.min(1, dt * 6));

    // 2. Transform every real F-22 sub-assembly
    for (const part of extractedParts) {
      const grp = partGroupRefs.current[part.id];
      if (!grp) continue;

      const off = computeStagedExplodeOffset(part.id, prog);
      let extraY = 0;
      if (part.isGear) {
        // Retract gear upward into bays when retracted & assembled
        extraY = (1 - gearBlendRef.current) * 0.14;
        grp.visible = gearBlendRef.current > 0.06 || prog > 0.05;
      }

      grp.position.set(
        part.basePosition[0] + off[0],
        part.basePosition[1] + off[1] + extraY,
        part.basePosition[2] + off[2]
      );

      // Spin compressor & rear turbine rotors concentrically around X shaft axis
      if (part.isTurbineFront || part.isTurbineRear) {
        if (spool > 0.005) {
          const spinDir = part.isLeft ? 1 : -1;
          grp.rotation.x += dt * (4 + spool * 38) * spinDir;
        }
      }

      // Subtle 2D thrust-vectoring nozzle pitch animation when jet engines are active
      if (part.isNozzle) {
        const targetPitch = engineRunning && spool > 0.15 ? Math.sin(t * 1.8) * 0.11 * spool : 0;
        grp.rotation.z = THREE.MathUtils.lerp(grp.rotation.z, targetPitch, Math.min(1, dt * 5));
      }

      // Hot glowing emissive core on rear turbine faces
      if (part.isTurbineRear) {
        const mat = rearMatRefs.current[part.id];
        if (mat) {
          mat.emissive.set('#FF5500');
          mat.emissiveIntensity = spool > 0.05 ? 0.4 + spool * 2.2 : 0;
        }
      }
    }

    // 3. Transform internal RC placeholder bays (fuel tanks + avionics)
    for (const key of ['fuel_tank_main', 'fuel_tank_aux', 'avionics_bay']) {
      const grp = internalGroupRefs.current[key];
      if (!grp) continue;
      const off = computeStagedExplodeOffset(key, prog);
      const basePos = grp.userData.basePos as [number, number, number];
      grp.position.set(basePos[0] + off[0], basePos[1] + off[1], basePos[2] + off[2]);
    }
  });

  // Internal RC bays in normalized model meters (centered X=0, Y=0, Z=0)
  const internalBays = useMemo(() => {
    const halfLen = aircraft.geometry.overallLengthMm * 0.5;
    const toNormX = (xMm: number) => ((xMm - halfLen) * MM_TO_M) / scaleX;
    const items: Array<{
      id: string;
      label: string;
      basePos: [number, number, number];
      size: [number, number, number];
      color: string;
    }> = [];

    const mainTank = aircraft.fuelTanks[0];
    if (mainTank) {
      items.push({
        id: 'fuel_tank_main',
        label: 'Main Fuel Tank',
        basePos: [toNormX(mainTank.xMm), mainTank.yMm * MM_TO_M, mainTank.zMm * MM_TO_M],
        size: [mainTank.lengthMm * MM_TO_M, mainTank.heightMm * MM_TO_M, mainTank.widthMm * MM_TO_M],
        color: '#0284C7',
      });
    }
    const auxTank = aircraft.fuelTanks[1];
    if (auxTank) {
      items.push({
        id: 'fuel_tank_aux',
        label: 'Header Fuel Tank',
        basePos: [toNormX(auxTank.xMm), auxTank.yMm * MM_TO_M, auxTank.zMm * MM_TO_M],
        size: [auxTank.lengthMm * MM_TO_M, auxTank.heightMm * MM_TO_M, auxTank.widthMm * MM_TO_M],
        color: '#059669',
      });
    }
    items.push({
      id: 'avionics_bay',
      label: 'Avionics Bay',
      basePos: [-0.36, -0.01, 0],
      size: [0.18, 0.055, 0.095],
      color: '#10B981',
    });
    return items;
  }, [aircraft.fuelTanks, aircraft.geometry.overallLengthMm, scaleX]);

  const showInternalBays =
    visualizationMode === 'xray' ||
    visualizationMode === 'transparent' ||
    visualizationMode === 'section' ||
    visualizationMode === 'exploded' ||
    animationRuntime.assemblyProgress > 0.35;

  return (
    <group scale={[scaleX, scaleY, scaleZ]}>
      {extractedParts.map((part) => {
        const isSelected = selectedPartId === part.id;
        const isIsolatedOut =
          visualizationMode === 'isolate' && selectedPartId !== null && !isSelected;

        const isInternalEngine = part.isTurbineFront || part.isTurbineRear || part.id === 'cockpit';
        const wireframe = visualizationMode === 'wireframe';
        const transparent =
          part.isGlass ||
          visualizationMode === 'transparent' ||
          visualizationMode === 'xray' ||
          isIsolatedOut;

        let opacity = part.baseOpacity;
        if (isIsolatedOut) opacity = 0.08;
        else if (visualizationMode === 'xray') opacity = isInternalEngine ? 0.92 : 0.24;
        else if (visualizationMode === 'transparent') opacity = isInternalEngine ? 0.9 : 0.45;
        else if (part.isGlass) opacity = 0.52;

        const clippingPlanes = visualizationMode === 'section' ? [clipPlane] : [];
        const meta = ASSEMBLY_PART_MAP[part.id];

        return (
          <group
            key={part.id}
            ref={(el) => {
              partGroupRefs.current[part.id] = el;
            }}
            position={part.basePosition}
          >
            <mesh
              geometry={part.geometry}
              castShadow
              receiveShadow
              onClick={(e) => {
                e.stopPropagation();
                onSelectPart(part.id);
              }}
            >
              <meshStandardMaterial
                ref={(mat) => {
                  if (part.isTurbineRear) rearMatRefs.current[part.id] = mat;
                }}
                color={isSelected ? '#00D9FF' : part.baseColor}
                metalness={part.metalness}
                roughness={part.roughness}
                wireframe={wireframe}
                transparent={transparent}
                opacity={opacity}
                depthWrite={!transparent || isInternalEngine}
                side={THREE.DoubleSide}
                clippingPlanes={clippingPlanes}
                clipShadows
              />
              {(isSelected || visualizationMode === 'xray') && (
                <Edges
                  scale={1.002}
                  threshold={24}
                  color={isSelected ? '#0284C7' : '#334155'}
                />
              )}
            </mesh>

            {(showBoundingBoxes || isSelected) && !isIsolatedOut && (
              <mesh>
                <boxGeometry args={part.size} />
                <meshBasicMaterial
                  color={isSelected ? '#0284C7' : '#EA580C'}
                  wireframe
                  transparent
                  opacity={isSelected ? 0.6 : 0.28}
                />
              </mesh>
            )}

            {showLabels && !isIsolatedOut && (
              <Html position={[0, part.size[1] * 0.6 + 0.03, 0]} center distanceFactor={2.6} zIndexRange={[10, 0]}>
                <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono-num text-[#F5F5F5] rounded-[2px]">
                  {meta?.label ?? part.id}
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {/* Internal RC Engineering Placeholders (Fuel Tanks + Avionics) */}
      {showInternalBays &&
        internalBays.map((bay) => {
          const isSelected = selectedPartId === bay.id;
          return (
            <group
              key={bay.id}
              ref={(el) => {
                internalGroupRefs.current[bay.id] = el;
              }}
              userData={{ basePos: bay.basePos }}
              position={bay.basePos}
            >
              <mesh
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPart(bay.id);
                }}
              >
                <boxGeometry args={bay.size} />
                <meshStandardMaterial
                  color={isSelected ? '#00D9FF' : bay.color}
                  metalness={0.25}
                  roughness={0.45}
                  transparent
                  opacity={0.82}
                />
                <Edges color="#0F172A" />
              </mesh>
              {showLabels && (
                <Html position={[0, bay.size[1] * 0.7 + 0.02, 0]} center distanceFactor={2.6} zIndexRange={[10, 0]}>
                  <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono-num text-[#F5F5F5] rounded-[2px]">
                    {bay.label}
                  </div>
                </Html>
              )}
            </group>
          );
        })}
    </group>
  );
}

useGLTF.preload(MODEL_URL);
