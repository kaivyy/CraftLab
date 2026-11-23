import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import type { VisualizationMode } from '@/stores/useAppStore';
import {
  applyRigTransform,
  applySeamlessLoopBeltUVs,
  classify2JzPart,
  classifyGenericSpinPart,
  classifyTwoCylPart,
  createAnimatedBeltTexture,
  describeRigMode,
  detectEngineRigMode,
  loadRigJson,
  type Inline4AtlasRig,
  type Inline62JzRig,
  type WrappedPart,
} from './engineKinematicsRig';

interface RealInternetEngineMeshProps {
  glbUrl: string;
  visualizationMode: VisualizationMode;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  engineRunning: boolean;
  engineThrottlePct: number;
  engineCoverMode: EngineCoverMode;
  explodeProgress: number;
  onRigSummaryChange?: (summary: string) => void;
}

interface DynoCouplingConfig {
  axis: 'x' | 'y' | 'z';
  position: [number, number, number];
  radius: number;
  kind: 'spinner_cone' | 'bolt_ring' | 'dyno_flange';
  ratio: number;
}

export function RealInternetEngineMesh({
  glbUrl,
  visualizationMode,
  selectedPartId,
  onSelectPart,
  engineRunning,
  engineThrottlePct,
  engineCoverMode,
  explodeProgress,
  onRigSummaryChange,
}: RealInternetEngineMeshProps) {
  const gltf = useGLTF(glbUrl);
  const rigMode = detectEngineRigMode(glbUrl);
  const rootRef = useRef<THREE.Group>(null);
  const fixtureGroupRef = useRef<THREE.Group>(null);
  const secondaryFixtureRef = useRef<THREE.Group>(null);
  const crankDegRef = useRef(0);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  const [i4Rig, setI4Rig] = useState<Inline4AtlasRig | null>(null);
  const [twoJzRig, setTwoJzRig] = useState<Inline62JzRig | null>(null);

  useEffect(() => {
    onRigSummaryChange?.(describeRigMode(rigMode));
  }, [rigMode, onRigSummaryChange]);

  useEffect(() => {
    let alive = true;
    if (rigMode === 'inline4_atlas') {
      loadRigJson<Inline4AtlasRig>('/models/engines/inline4-atlas-rig.json')
        .then((d) => {
          if (alive) setI4Rig(d);
        })
        .catch(() => {});
    } else if (rigMode === 'inline6_2jz') {
      loadRigJson<Inline62JzRig>('/models/engines/inline6-2jz-rig.json')
        .then((d) => {
          if (alive) setTwoJzRig(d);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [rigMode]);

  const {
    clonedScene,
    normScale,
    centerOffset,
    parts,
    hasEmbeddedAnims,
    beltTextures,
    primaryFixture,
    secondaryFixture,
    torqueAxis,
  } = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = 2.05 / maxDim;

    const offset = new THREE.Vector3(
      -center.x * scale,
      -0.62 - box.min.y * scale,
      -center.z * scale
    );

    const createdBeltTextures: Array<{ tex: THREE.CanvasTexture; ratio: number }> = [];
    const meshes: THREE.Mesh[] = [];
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes.push(obj);
    });

    const wrappedParts: WrappedPart[] = [];
    for (let idx = 0; idx < meshes.length; idx++) {
      const mesh = meshes[idx];
      const parent = mesh.parent;
      if (!parent) continue;

      mesh.updateMatrixWorld(true);
      parent.updateMatrixWorld(true);
      const wParent = parent.matrixWorld.clone();
      const wParentInv = wParent.clone().invert();
      const mBox = new THREE.Box3().setFromObject(mesh);
      const mCenter = mBox.getCenter(new THREE.Vector3());
      const mSize = mBox.getSize(new THREE.Vector3());

      const rawName = mesh.name || parent.name || `Part_${idx + 1}`;
      const parentName = parent.name || '';
      mesh.name = rawName;
      const ln = rawName.toLowerCase();

      // Ensure photogrammetry/scanned GLBs without vertex normals (e.g. ev-tesla-motor, bldc-hub) compute smooth normals
      if (mesh.geometry && !mesh.geometry.attributes.normal) {
        mesh.geometry = mesh.geometry.clone();
        mesh.geometry.computeVertexNormals();
      }

      const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      let mat: THREE.MeshStandardMaterial;
      if (rawMat && rawMat instanceof THREE.MeshPhysicalMaterial) {
        const phys = rawMat as THREE.MeshPhysicalMaterial;
        const hadTrans = (phys.transmission ?? 0) > 0.05;
        mat = new THREE.MeshStandardMaterial({
          color: phys.color ? phys.color.clone() : new THREE.Color('#B8C2CE'),
          map: phys.map ?? null,
          normalMap: phys.normalMap ?? null,
          roughnessMap: phys.roughnessMap ?? null,
          metalnessMap: phys.metalnessMap ?? null,
          metalness: hadTrans ? 0.15 : phys.metalness ?? 0.65,
          roughness: hadTrans ? 0.18 : phys.roughness ?? 0.35,
          transparent: hadTrans || phys.transparent,
          opacity: hadTrans ? 0.28 : phys.opacity ?? 1,
        });
      } else if (rawMat && rawMat instanceof THREE.MeshStandardMaterial) {
        mat = rawMat.clone();
      } else if (rawMat) {
        const basic = rawMat as THREE.MeshBasicMaterial;
        mat = new THREE.MeshStandardMaterial({
          color: basic.color ? basic.color.clone() : new THREE.Color('#D1D5DB'),
          map: basic.map ?? null,
          emissiveMap: basic.map ?? null,
          emissive: basic.map ? new THREE.Color('#FFFFFF') : new THREE.Color('#000000'),
          emissiveIntensity: basic.map ? 0.32 : 0,
          metalness: basic.map ? 0.24 : 0.78,
          roughness: basic.map ? 0.56 : 0.3,
        });
      } else {
        mat = new THREE.MeshStandardMaterial({
          color: '#A8B2BF',
          metalness: 0.78,
          roughness: 0.3,
        });
      }

      if (!mat.map) {
        mat.metalness = Math.max(0.25, mat.metalness ?? 0.65);
        mat.roughness = Math.min(0.68, mat.roughness ?? 0.35);
      }
      mat.envMapIntensity = 1.25;

      // Detect belt & timing chain meshes on i4 & 2jz and apply seamless animated ribbed texture
      const isBeltOrChain =
        (rigMode === 'inline4_atlas' && (ln === 'belt' || ln === 'chain')) ||
        (rigMode === 'inline6_2jz' && ln.includes('courroie'));
      const beltPlane: 'yz' | 'xy' = rigMode === 'inline6_2jz' ? 'xy' : 'yz';

      if (isBeltOrChain) {
        const isChain = ln === 'chain';
        applySeamlessLoopBeltUVs(mesh, beltPlane);
        const tex = createAnimatedBeltTexture(isChain ? 'timing_chain' : 'ribbed_belt');
        mat.map = tex;
        mat.color.set('#FFFFFF');
        mat.metalness = isChain ? 0.72 : 0.18;
        mat.roughness = isChain ? 0.32 : 0.75;
        createdBeltTextures.push({ tex, ratio: isChain ? 1.8 : 2.2 });
      }

      mesh.material = mat;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const wrapper = new THREE.Group();
      wrapper.name = `KinWrap_${rawName}_${idx}`;
      wrapper.matrixAutoUpdate = false;
      wrapper.matrix.identity();
      if (rigMode !== 'native_anim') {
        parent.add(wrapper);
        parent.remove(mesh);
        wrapper.add(mesh);
      }

      const radialDir = mCenter.clone().sub(center);
      if (radialDir.lengthSq() < 1e-6) radialDir.set(0, 1, 0);
      else radialDir.normalize();

      let explodeVec = radialDir.clone().multiplyScalar(0.18 / scale);
      let isOuterCover = false;

      if (rigMode === 'v12_supercar') {
        const v12OuterSet = new Set([
          'object_4',
          'object_16',
          'object_17',
          'object_19',
          'object_20',
          'object_24',
          'object_28',
          'object_31',
          'object_33',
          'object_37',
        ]);
        isOuterCover =
          v12OuterSet.has(ln) ||
          (mSize.x > 1.4 && mSize.z > 1.3) ||
          mCenter.z < 0.72;
        explodeVec = new THREE.Vector3(
          (mCenter.x - center.x) * 0.18,
          (mCenter.y - center.y) * 0.25 + (isOuterCover ? -0.18 : 0.12),
          (mCenter.z - center.z) * 0.18
        );
      } else if (rigMode === 'radial_7cyl') {
        const pn = parentName.toLowerCase();
        if (pn.includes('coverfront') || mCenter.z > 0.32) {
          isOuterCover = true;
          explodeVec = new THREE.Vector3(0, 0, 0.36);
        } else if (pn.includes('exhaust') || mCenter.z < -0.15) {
          explodeVec = new THREE.Vector3(0, 0, -0.3);
        } else {
          const rxy = new THREE.Vector2(mCenter.x, mCenter.y);
          if (rxy.lengthSq() > 0.04) {
            rxy.normalize();
            explodeVec = new THREE.Vector3(rxy.x * 0.32, rxy.y * 0.32, 0);
          } else {
            explodeVec = new THREE.Vector3(0, 0, 0);
          }
        }
      }

      const generic = classifyGenericSpinPart(rigMode, rawName, parentName, mCenter);
      if (generic.isOuter) {
        isOuterCover = true;
      }

      wrappedParts.push({
        mesh,
        wrapper,
        wParent,
        wParentInv,
        name: rawName,
        parentName,
        centerScene: mCenter,
        baseColor: mat.color.clone(),
        baseMetalness: mat.metalness,
        baseRoughness: mat.roughness,
        baseOpacity: mat.opacity,
        baseTransparent: mat.transparent,
        isOuterCover,
        isBeltOrChain,
        beltPlane,
        spinSpec: generic.spinSpec,
        explodeVec,
      });
    }

    // Precision-aligned rotating mechanical drive fixture per model so EVERY CAD GLB has real rotational motion
    let fix1: DynoCouplingConfig | null = null;
    let fix2: DynoCouplingConfig | null = null;
    if (rigMode === 'radial_7cyl') {
      fix1 = { axis: 'z', position: [0, 0, 0.565], radius: 0.195, kind: 'spinner_cone', ratio: 1.0 };
    } else if (rigMode === 'inline6_turbo') {
      fix1 = { axis: 'z', position: [0, 0, 135.4], radius: 24, kind: 'bolt_ring', ratio: 1.0 };
    } else if (rigMode === 'two_cyl_khronos') {
      fix1 = { axis: 'z', position: [0, 0, 114.2], radius: 28, kind: 'bolt_ring', ratio: -1.0 };
      fix2 = { axis: 'z', position: [0, -100, 11.2], radius: 46, kind: 'bolt_ring', ratio: 0.5 };
    } else if (rigMode === 'boxer_flat6') {
      fix1 = { axis: 'z', position: [-0.73, 0.219, -6.42], radius: 0.34, kind: 'bolt_ring', ratio: 1.0 };
    } else if (rigMode === 'v12_supercar') {
      fix1 = {
        axis: 'z',
        position: [0.304, 0.68, 1.56],
        radius: 0.115,
        kind: 'dyno_flange',
        ratio: 1.0,
      };
    } else if (rigMode === 'closed_cad_dyno') {
      if (glbUrl.includes('v6-fsi.glb')) {
        fix1 = {
          axis: 'x',
          position: [box.max.x - maxDim * 0.02, box.min.y + size.y * 0.32, center.z],
          radius: maxDim * 0.08,
          kind: 'dyno_flange',
          ratio: 1.0,
        };
      } else if (glbUrl.includes('single-1cyl.glb')) {
        fix1 = {
          axis: 'z',
          position: [center.x + size.x * 0.08, box.min.y + size.y * 0.36, box.max.z + maxDim * 0.015],
          radius: maxDim * 0.095,
          kind: 'dyno_flange',
          ratio: 1.0,
        };
      } else {
        // ev-tesla-motor.glb output shaft coupling
        fix1 = {
          axis: 'z',
          position: [center.x, center.y - size.y * 0.04, box.max.z + maxDim * 0.01],
          radius: maxDim * 0.08,
          kind: 'dyno_flange',
          ratio: 1.0,
        };
      }
    }

    const mechAnims = (gltf.animations ?? []).filter(
      (c) => !c.name.toLowerCase().includes('camera')
    );

    const tAxis: 'x' | 'z' =
      rigMode === 'inline4_atlas' || rigMode === 'bldc_hub' || glbUrl.includes('v6-fsi.glb')
        ? 'x'
        : 'z';

    return {
      clonedScene: clone,
      normScale: scale,
      centerOffset: offset,
      parts: wrappedParts,
      hasEmbeddedAnims: mechAnims.length > 0 && rigMode === 'native_anim',
      beltTextures: createdBeltTextures,
      primaryFixture: fix1,
      secondaryFixture: fix2,
      torqueAxis: tAxis,
    };
  }, [gltf, rigMode, glbUrl]);

  useEffect(() => {
    return () => {
      for (const b of beltTextures) {
        b.tex.dispose();
      }
    };
  }, [beltTextures]);

  useEffect(() => {
    if (rigMode === 'inline4_atlas' && i4Rig) {
      for (const p of parts) {
        const spec = i4Rig.parts[p.name];
        p.atlasSpec = spec;
        if (spec) {
          p.isOuterCover = spec.layer === 0 && spec.kin === null;
          if (!p.isBeltOrChain && spec.mat && i4Rig.palette[spec.mat]) {
            const pal = i4Rig.palette[spec.mat];
            p.baseColor = new THREE.Color(pal.c);
            p.baseRoughness = pal.r;
            p.baseMetalness = pal.m;
            if (spec.mat === 'clear') {
              p.baseTransparent = true;
              p.baseOpacity = 0.25;
            }
          }
        }
      }
    } else if (rigMode === 'inline6_2jz' && twoJzRig) {
      for (const p of parts) {
        const cls = classify2JzPart(p.name, p.centerScene.x, p.centerScene.y, p.centerScene.z, twoJzRig);
        p.twoJzRole = cls.role;
        p.explodeVec = cls.explodeVec;
        p.isOuterCover = cls.isOuter;
      }
    } else if (rigMode === 'two_cyl_khronos') {
      for (const p of parts) {
        const cls = classifyTwoCylPart(p.name, p.centerScene.x);
        p.twoCylRole = cls.role;
        p.explodeVec = cls.explodeVec;
        p.isOuterCover = cls.isOuter;
      }
    }
  }, [parts, rigMode, i4Rig, twoJzRig]);

  useEffect(() => {
    if (!hasEmbeddedAnims) {
      mixerRef.current = null;
      return;
    }
    const mixer = new THREE.AnimationMixer(clonedScene);
    for (const clip of gltf.animations) {
      if (clip.name.toLowerCase().includes('camera')) continue;
      mixer.clipAction(clip).play();
    }
    mixerRef.current = mixer;
    return () => {
      mixer.stopAllAction();
      mixerRef.current = null;
    };
  }, [clonedScene, gltf.animations, hasEmbeddedAnims]);

  useEffect(() => {
    for (const item of parts) {
      const mat = item.mesh.material as THREE.MeshStandardMaterial;
      const isSelected = selectedPartId === item.name;
      const wireframe = visualizationMode === 'wireframe';
      const xray = visualizationMode === 'xray';
      const transp = visualizationMode === 'transparent';

      let visible = true;
      let opacity = item.baseOpacity;

      if (item.isOuterCover && !isSelected) {
        if (engineCoverMode === 'no_cover' && parts.length > 4) {
          visible = false;
        } else if (engineCoverMode === 'ghost_cover' || engineCoverMode === 'half_cutaway') {
          opacity = Math.min(opacity, 0.2);
        }
      }

      if (xray) opacity = Math.min(opacity, 0.34);
      else if (transp) opacity = Math.min(opacity, 0.52);

      if (visualizationMode === 'isolate' && selectedPartId && !isSelected) {
        visible = false;
      }

      item.mesh.visible = visible;
      mat.wireframe = wireframe;
      mat.transparent = item.baseTransparent || opacity < 0.99;
      mat.opacity = opacity;
      mat.color.copy(isSelected ? new THREE.Color('#00D9FF') : item.baseColor);
      mat.metalness = isSelected ? 0.5 : item.baseMetalness;
      mat.roughness = isSelected ? 0.25 : item.baseRoughness;
      mat.needsUpdate = true;
    }
  }, [parts, selectedPartId, visualizationMode, engineCoverMode, i4Rig, twoJzRig]);

  const setFixtureRotation = (
    grp: THREE.Group | null,
    cfg: DynoCouplingConfig | null,
    thetaDeg: number
  ) => {
    if (!grp || !cfg) return;
    const rad = (thetaDeg * cfg.ratio * Math.PI) / 180;
    grp.rotation.set(
      cfg.axis === 'x' ? rad : 0,
      cfg.axis === 'y' ? rad : 0,
      cfg.axis === 'z' ? rad : 0
    );
  };

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const running = engineRunning;
    const throttleNorm = engineThrottlePct / 100;

    if (mixerRef.current) {
      if (running) {
        mixerRef.current.update(dt * (0.45 + 1.45 * throttleNorm));
        crankDegRef.current = (crankDegRef.current + dt * (220 + 780 * throttleNorm)) % 720;
      }
      if (rootRef.current) {
        if (running) {
          const pRad = (crankDegRef.current * Math.PI) / 180;
          const roll = 0.008 * (0.3 + 0.7 * throttleNorm) + Math.sin(pRad * 3) * 0.0025;
          rootRef.current.position.copy(centerOffset);
          rootRef.current.rotation.set(0, 0, roll);
        } else {
          rootRef.current.position.copy(centerOffset);
          rootRef.current.rotation.set(0, 0, 0);
        }
      }
      return;
    }

    if (running) {
      const dDeg = dt * (110 + 420 * throttleNorm);
      crankDegRef.current = (crankDegRef.current + dDeg) % 720;
      const revDelta = dDeg / 360;
      for (const b of beltTextures) {
        b.tex.offset.x = (b.tex.offset.x + revDelta * b.ratio) % 1;
      }
    }

    const theta = crankDegRef.current;
    for (const part of parts) {
      applyRigTransform(part, rigMode, theta, explodeProgress, i4Rig, twoJzRig);
    }

    setFixtureRotation(fixtureGroupRef.current, primaryFixture, theta);
    setFixtureRotation(secondaryFixtureRef.current, secondaryFixture, theta);

    if (rootRef.current) {
      if (running) {
        // Subtle physically-grounded engine block torque-reaction roll along crankshaft axis
        const pRad = (theta * Math.PI) / 180;
        const torqueRoll =
          (0.0045 + 0.0085 * throttleNorm) * Math.sin(pRad * 2) * 0.25 +
          0.0055 * throttleNorm;
        rootRef.current.position.set(
          centerOffset.x,
          centerOffset.y + Math.sin(pRad * 4) * 0.0004,
          centerOffset.z
        );
        rootRef.current.rotation.set(
          torqueAxis === 'x' ? torqueRoll : 0,
          0,
          torqueAxis === 'z' ? torqueRoll : 0
        );
      } else {
        rootRef.current.position.copy(centerOffset);
        rootRef.current.rotation.set(0, 0, 0);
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

  const renderFixture = (
    cfg: DynoCouplingConfig | null,
    refObj: React.RefObject<THREE.Group>
  ) => {
    if (!cfg) return null;
    const r = cfg.radius;
    const alignRot: [number, number, number] =
      cfg.axis === 'x' ? [0, 0, Math.PI / 2] : cfg.axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    return (
      <group position={cfg.position}>
        <group ref={refObj}>
          <group rotation={alignRot}>
            {cfg.kind === 'spinner_cone' ? (
              <>
                <mesh position={[0, r * 0.72, 0]}>
                  <coneGeometry args={[r * 0.86, r * 1.45, 24]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.18} />
                </mesh>
                <mesh position={[0, r * 0.06, 0]}>
                  <cylinderGeometry args={[r, r, r * 0.14, 24]} />
                  <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.28} />
                </mesh>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const a = (i / 6) * Math.PI * 2;
                  return (
                    <mesh
                      key={i}
                      position={[Math.cos(a) * r * 0.72, r * 0.16, Math.sin(a) * r * 0.72]}
                    >
                      <cylinderGeometry args={[r * 0.08, r * 0.08, r * 0.1, 6]} />
                      <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.22} />
                    </mesh>
                  );
                })}
                {[0, Math.PI].map((ba, idx) => (
                  <mesh
                    key={idx}
                    position={[Math.cos(ba) * r * 0.5, r * 0.28, Math.sin(ba) * r * 0.5]}
                    rotation={[0, -ba, 0]}
                  >
                    <boxGeometry args={[r * 0.85, r * 0.18, r * 0.24]} />
                    <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.3} />
                  </mesh>
                ))}
              </>
            ) : cfg.kind === 'bolt_ring' ? (
              <>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const a = (i / 6) * Math.PI * 2;
                  return (
                    <mesh key={i} position={[Math.cos(a) * r * 0.7, 0, Math.sin(a) * r * 0.7]}>
                      <cylinderGeometry args={[r * 0.11, r * 0.11, r * 0.14, 6]} />
                      <meshStandardMaterial color="#E2E8F0" metalness={0.92} roughness={0.2} />
                    </mesh>
                  );
                })}
                <mesh position={[r * 0.35, 0, 0]}>
                  <boxGeometry args={[r * 0.65, r * 0.08, r * 0.08]} />
                  <meshStandardMaterial color="#00D9FF" metalness={0.7} roughness={0.25} />
                </mesh>
              </>
            ) : (
              <>
                {/* Machined CNC Dyno Output Flywheel Flange */}
                <mesh>
                  <cylinderGeometry args={[r, r * 1.04, r * 0.22, 28]} />
                  <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.26} />
                </mesh>
                <mesh position={[0, r * 0.16, 0]}>
                  <cylinderGeometry args={[r * 0.32, r * 0.32, r * 0.24, 16]} />
                  <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.18} />
                </mesh>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const a = (i / 6) * Math.PI * 2;
                  return (
                    <mesh
                      key={i}
                      position={[Math.cos(a) * r * 0.68, r * 0.12, Math.sin(a) * r * 0.68]}
                    >
                      <cylinderGeometry args={[r * 0.09, r * 0.09, r * 0.12, 6]} />
                      <meshStandardMaterial color="#1E293B" metalness={0.9} roughness={0.22} />
                    </mesh>
                  );
                })}
                <mesh position={[r * 0.45, r * 0.13, 0]}>
                  <boxGeometry args={[r * 0.75, r * 0.06, r * 0.11]} />
                  <meshStandardMaterial color="#00D9FF" metalness={0.6} roughness={0.3} />
                </mesh>
              </>
            )}
          </group>
        </group>
      </group>
    );
  };

  return (
    <group
      ref={rootRef}
      position={[centerOffset.x, centerOffset.y, centerOffset.z]}
      scale={[normScale, normScale, normScale]}
      onClick={handleClick}
    >
      <primitive object={clonedScene} />
      {renderFixture(primaryFixture, fixtureGroupRef)}
      {renderFixture(secondaryFixture, secondaryFixtureRef)}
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
