import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import type { VisualizationMode } from '@/stores/useAppStore';

interface RealInternetEngineMeshProps {
  glbUrl: string;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  engineRunning: boolean;
  engineThrottlePct: number;
  engineCoverMode: EngineCoverMode;
  explodeProgress: number;
}

interface MeshTrackItem {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  explodeVec: THREE.Vector3;
  baseColor: THREE.Color;
  baseMetalness: number;
  baseRoughness: number;
  baseOpacity: number;
  isOuterCover: boolean;
  isRotor: boolean;
  isPiston: boolean;
  index: number;
}

const OUTER_KEYWORDS = ['block', 'cover', 'housing', 'case', 'sump', 'pan', 'head', 'stator_base', 'boxer_flat'];
const ROTOR_KEYWORDS = ['crank', 'gear', 'pulley', 'flywheel', 'rotor', 'wheel', 'cam'];
const PISTON_KEYWORDS = ['piston', 'axerodhaut', 'valve', 'voztuv'];

export function RealInternetEngineMesh({
  glbUrl,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  engineRunning,
  engineThrottlePct,
  engineCoverMode,
  explodeProgress,
}: RealInternetEngineMeshProps) {
  const gltf = useGLTF(glbUrl);
  const rootRef = useRef<THREE.Group>(null);
  const animPhaseRef = useRef(0);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  const { clonedScene, normScale, centerOffset, tracks, hasEmbeddedAnims } = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = 2.05 / maxDim;

    const list: MeshTrackItem[] = [];
    let idx = 0;

    clone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mesh = obj;
      const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const clonedMat = rawMat
        ? rawMat.clone()
        : new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.78, roughness: 0.3 });
      mesh.material = clonedMat;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      if (!mesh.name) {
        mesh.name = mesh.parent?.name || `Part_${idx + 1}`;
      }

      const mBox = new THREE.Box3().setFromObject(mesh);
      const mCenter = mBox.getCenter(new THREE.Vector3());
      const radialDir = mCenter.clone().sub(center);
      if (radialDir.lengthSq() < 1e-6) {
        radialDir.set(0, 1, 0);
      } else {
        radialDir.normalize();
      }

      const lname = mesh.name.toLowerCase();
      const stdMat = clonedMat as THREE.MeshStandardMaterial;
      const baseColor = stdMat.color ? stdMat.color.clone() : new THREE.Color('#94A3B8');
      const baseMetalness = typeof stdMat.metalness === 'number' ? stdMat.metalness : 0.75;
      const baseRoughness = typeof stdMat.roughness === 'number' ? stdMat.roughness : 0.32;
      const baseOpacity = typeof stdMat.opacity === 'number' ? stdMat.opacity : 1;

      list.push({
        mesh,
        basePos: mesh.position.clone(),
        explodeVec: radialDir.multiplyScalar((0.35 / scale) * (0.65 + (idx % 5) * 0.14)),
        baseColor,
        baseMetalness,
        baseRoughness,
        baseOpacity,
        isOuterCover: OUTER_KEYWORDS.some((k) => lname.includes(k)),
        isRotor: ROTOR_KEYWORDS.some((k) => lname.includes(k)),
        isPiston: PISTON_KEYWORDS.some((k) => lname.includes(k)),
        index: idx,
      });
      idx += 1;
    });

    return {
      clonedScene: clone,
      normScale: scale,
      centerOffset: center.multiplyScalar(-scale),
      tracks: list,
      hasEmbeddedAnims: Array.isArray(gltf.animations) && gltf.animations.length > 0,
    };
  }, [gltf]);

  useEffect(() => {
    if (!hasEmbeddedAnims) {
      mixerRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(clonedScene);
    for (const clip of gltf.animations) {
      mixer.clipAction(clip).play();
    }
    mixerRef.current = mixer;
    return () => {
      mixer.stopAllAction();
      mixerRef.current = null;
    };
  }, [clonedScene, gltf.animations, hasEmbeddedAnims]);

  useEffect(() => {
    for (const item of tracks) {
      const mat = item.mesh.material as THREE.MeshStandardMaterial;
      const isSelected = selectedPartId === item.mesh.name;
      const wireframe = visualizationMode === 'wireframe';
      const xray = visualizationMode === 'xray';
      const transp = visualizationMode === 'transparent';

      let visible = true;
      let opacity = item.baseOpacity;

      if (item.isOuterCover && !isSelected) {
        if (engineCoverMode === 'no_cover' && tracks.length > 2) {
          visible = false;
        } else if (engineCoverMode === 'ghost_cover' || engineCoverMode === 'half_cutaway') {
          opacity = 0.22;
        }
      }

      if (xray) opacity = Math.min(opacity, 0.34);
      else if (transp) opacity = Math.min(opacity, 0.52);

      if (visualizationMode === 'isolate' && selectedPartId && !isSelected) {
        opacity = Math.min(opacity, 0.12);
      }

      item.mesh.visible = visible;
      mat.wireframe = wireframe;
      mat.transparent = opacity < 0.99;
      mat.opacity = opacity;
      mat.color.copy(isSelected ? new THREE.Color('#00D9FF') : item.baseColor);
      mat.metalness = isSelected ? 0.5 : Math.max(0.45, item.baseMetalness);
      mat.roughness = isSelected ? 0.25 : Math.min(0.48, item.baseRoughness);
      mat.needsUpdate = true;
    }
  }, [tracks, selectedPartId, visualizationMode, engineCoverMode]);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const speedFactor = engineRunning ? 0.45 + 1.55 * (engineThrottlePct / 100) : 0;

    if (mixerRef.current && speedFactor > 0) {
      mixerRef.current.update(dt * speedFactor * 1.4);
    }

    if (speedFactor > 0) {
      animPhaseRef.current += dt * (8 + 26 * (engineThrottlePct / 100));
    }
    const phase = animPhaseRef.current;

    for (const item of tracks) {
      const ex = explodeProgress;
      const p = item.basePos;
      let dx = item.explodeVec.x * ex;
      let dy = item.explodeVec.y * ex;
      let dz = item.explodeVec.z * ex;

      if (speedFactor > 0 && !hasEmbeddedAnims) {
        if (item.isPiston) {
          dy += Math.sin(phase + item.index * 1.05) * (0.018 / normScale);
        }
        if (item.isRotor) {
          item.mesh.rotation.z = phase * 0.65;
        }
      }
      item.mesh.position.set(p.x + dx, p.y + dy, p.z + dz);
    }

    if (rootRef.current) {
      if (speedFactor > 0) {
        const vib = 0.0028 * (0.4 + 0.6 * (engineThrottlePct / 100));
        rootRef.current.position.set(
          centerOffset.x,
          centerOffset.y + Math.sin(phase * 2.1) * vib,
          centerOffset.z + Math.cos(phase * 1.7) * vib * 0.7
        );
      } else {
        rootRef.current.position.copy(centerOffset);
      }
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const hit = e.object;
    if (hit && hit.name) {
      onSelectPart(hit.name);
    }
  };

  return (
    <group
      ref={rootRef}
      position={[centerOffset.x, centerOffset.y, centerOffset.z]}
      scale={[normScale, normScale, normScale]}
      onClick={handleClick}
    >
      <primitive object={clonedScene} />
    </group>
  );
}

export function RealEngineLoadingFallback({ label = 'Loading 3D CAD Model...' }: { label?: string }) {
  return (
    <Html center>
      <div className="bg-[#111111]/95 border border-[#00D9FF] px-3 py-1.5 rounded-[2px] text-xs font-mono-num text-[#F5F5F5] whitespace-nowrap">
        {label}
      </div>
    </Html>
  );
}
