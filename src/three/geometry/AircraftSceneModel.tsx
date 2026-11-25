import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import type { AircraftDesignState } from '@/types/aircraft';
import { buildParametricAircraftParts } from '@/modules/aircraft/geometry/parametricAircraft';
import type { VisualizationMode } from '@/stores/useAppStore';
import { animationRuntime } from '../animationRuntime';

// Scale scene: 1 Three.js world unit = 1 meter (1000 mm)
const MM_TO_M = 0.001;

interface AircraftSceneModelProps {
  aircraft: AircraftDesignState;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  showBoundingBoxes: boolean;
  showLabels: boolean;
  sectionClipPercent: number;
}

export function AircraftSceneModel({
  aircraft,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  showBoundingBoxes,
  showLabels,
  sectionClipPercent,
}: AircraftSceneModelProps) {
  const partRefs = useRef<Record<string, THREE.Group | null>>({});

  const parts = useMemo(
    () => buildParametricAircraftParts(aircraft.geometry, aircraft.fuelTanks),
    [aircraft.geometry, aircraft.fuelTanks]
  );

  // Dispose geometries cleanly on rebuild
  useEffect(() => {
    return () => {
      parts.forEach((p) => p.geometry.dispose());
    };
  }, [parts]);

  const centerXOffsetM = -(aircraft.geometry.overallLengthMm * 0.5) * MM_TO_M;

  const clipPlane = useMemo(() => {
    const cutXMm = (sectionClipPercent / 100) * aircraft.geometry.overallLengthMm;
    const worldCutX = cutXMm * MM_TO_M + centerXOffsetM;
    return new THREE.Plane(new THREE.Vector3(-1, 0, 0), worldCutX);
  }, [sectionClipPercent, aircraft.geometry.overallLengthMm, centerXOffsetM]);

  useFrame(() => {
    const factor =
      visualizationMode === 'exploded'
        ? Math.max(0.85, animationRuntime.assemblyProgress)
        : animationRuntime.assemblyProgress;
    for (const part of parts) {
      const grp = partRefs.current[part.id];
      if (!grp) continue;
      grp.position.set(
        part.explodeOffsetMm[0] * factor,
        part.explodeOffsetMm[1] * factor,
        part.explodeOffsetMm[2] * factor
      );
    }
  });

  return (
    <group position={[centerXOffsetM, 0, 0]} scale={[MM_TO_M, MM_TO_M, MM_TO_M]}>
      {parts.map((part) => {
        const isSelected = selectedPartId === part.id;
        const isIsolatedOut =
          visualizationMode === 'isolate' && selectedPartId !== null && !isSelected;

        const isInternal = part.group === 'internal' || part.id.startsWith('engine_');
        const wireframe = visualizationMode === 'wireframe';
        const transparent =
          visualizationMode === 'transparent' ||
          visualizationMode === 'xray' ||
          isIsolatedOut ||
          part.id === 'canopy';

        let opacity = 1.0;
        if (isIsolatedOut) opacity = 0.08;
        else if (visualizationMode === 'xray') opacity = isInternal ? 0.92 : 0.22;
        else if (visualizationMode === 'transparent') opacity = isInternal ? 0.88 : 0.42;
        else if (part.id === 'canopy') opacity = 0.65;

        const clippingPlanes = visualizationMode === 'section' ? [clipPlane] : [];
        const bbCenter: [number, number, number] = [
          (part.boundingBoxMm.min.x + part.boundingBoxMm.max.x) / 2,
          (part.boundingBoxMm.min.y + part.boundingBoxMm.max.y) / 2,
          (part.boundingBoxMm.min.z + part.boundingBoxMm.max.z) / 2,
        ];
        const bbSize: [number, number, number] = [
          Math.max(1, part.boundingBoxMm.max.x - part.boundingBoxMm.min.x),
          Math.max(1, part.boundingBoxMm.max.y - part.boundingBoxMm.min.y),
          Math.max(1, part.boundingBoxMm.max.z - part.boundingBoxMm.min.z),
        ];

        return (
          <group
            key={part.id}
            ref={(el) => {
              partRefs.current[part.id] = el;
            }}
          >
            <mesh
              geometry={part.geometry}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPart(part.id);
              }}
            >
              <meshStandardMaterial
                color={isSelected ? '#00D9FF' : part.color}
                metalness={part.group === 'propulsion' ? 0.55 : 0.35}
                roughness={part.id === 'canopy' ? 0.15 : 0.52}
                wireframe={wireframe}
                transparent={transparent}
                opacity={opacity}
                depthWrite={!transparent || isInternal}
                side={THREE.DoubleSide}
                clippingPlanes={clippingPlanes}
                clipShadows
              />
              {(isSelected || visualizationMode === 'xray') && (
                <Edges
                  scale={1.002}
                  threshold={20}
                  color={isSelected ? '#0284C7' : '#334155'}
                />
              )}
            </mesh>

            {(showBoundingBoxes || isSelected) && !isIsolatedOut && (
              <mesh position={bbCenter}>
                <boxGeometry args={bbSize} />
                <meshBasicMaterial
                  color={isSelected ? '#0284C7' : '#EA580C'}
                  wireframe
                  transparent
                  opacity={isSelected ? 0.55 : 0.25}
                />
              </mesh>
            )}

            {showLabels && !isIsolatedOut && (
              <Html
                position={[bbCenter[0], bbCenter[1] + bbSize[1] * 0.6, bbCenter[2]]}
                center
                distanceFactor={2.6}
                zIndexRange={[10, 0]}
              >
                <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-[9px] sm:text-[10px] font-mono-num text-[#F5F5F5] rounded-[2px]">
                  {part.label}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
