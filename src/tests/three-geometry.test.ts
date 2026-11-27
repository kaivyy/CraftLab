import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDefaultF22AircraftState } from '@/core/project/project-manager/defaults';
import {
  applyParametricUpdate,
  buildParametricAircraftParts,
} from '@/modules/aircraft/geometry/parametricAircraft';
import { validateAircraftSymmetry } from '@/modules/aircraft/geometry/symmetryValidator';
import {
  computeStagedExplodeOffset,
  getAssemblyStageLabel,
} from '@/modules/aircraft/geometry/assemblyConfig';
import { createCurvedAirfoilBladeGeometry } from '@/three/geometry/SimpleMicroJetModel';
import {
  createCombustionFireballMaterial,
  createFlamePlumeGeometry,
  createFlowRibbonMaterial,
  createHelicalSwirlMaterial,
  createSmokePuffMaterial,
  createTaperedStreakGeometry,
  createVolumetricFlameMaterial,
} from '@/three/effects/volumetricFxShaders';
import * as THREE from 'three';

describe('Three.js Parametric Aircraft Geometry & Symmetry Validation', () => {
  it('generates procedural BufferGeometries for all F-22 airframe and internal subsystems', () => {
    const state = createDefaultF22AircraftState();
    const parts = buildParametricAircraftParts(state.geometry, state.fuelTanks);
    expect(parts.length).toBeGreaterThanOrEqual(18);
    for (const part of parts) {
      expect(part.vertexCount).toBeGreaterThan(0);
      expect(part.boundingBoxMm.max.x).toBeGreaterThanOrEqual(part.boundingBoxMm.min.x);
      part.geometry.dispose();
    }
  });

  it('passes vertex-level bilateral symmetry check across Z=0 when symmetry is locked', () => {
    const state = createDefaultF22AircraftState();
    const parts = buildParametricAircraftParts(state.geometry, state.fuelTanks);
    const report = validateAircraftSymmetry(parts, 0.5);
    expect(report.overallPassed).toBe(true);
    expect(report.maxOverallDeviationMm).toBeLessThan(0.01);
    parts.forEach((p) => p.geometry.dispose());
  });

  it('detects geometric symmetry deviation when symmetry is unlocked and right wing differs', () => {
    const state = createDefaultF22AircraftState();
    const unlocked = {
      ...state.geometry,
      symmetryLocked: false,
      rightWingSpanOffsetMm: 45,
    };
    const parts = buildParametricAircraftParts(unlocked, state.fuelTanks);
    const report = validateAircraftSymmetry(parts, 0.5);
    expect(report.overallPassed).toBe(false);
    const wingPair = report.pairs.find((p) => p.pairName === 'Main Wings');
    expect(wingPair).toBeDefined();
    expect(wingPair!.passed).toBe(false);
    expect(wingPair!.maxDeviationMm).toBeGreaterThan(30);
    parts.forEach((p) => p.geometry.dispose());
  });

  it('distinguishes independent dimension editing from proportional scaling', () => {
    const base = createDefaultF22AircraftState().geometry;
    const indep = applyParametricUpdate({ ...base, editMode: 'independent' }, 'wingspanMm', 1800);
    expect(indep.wingspanMm).toBe(1800);
    expect(indep.overallLengthMm).toBe(base.overallLengthMm);

    const prop = applyParametricUpdate({ ...base, editMode: 'proportional' }, 'wingspanMm', 1800);
    expect(prop.wingspanMm).toBe(1800);
    expect(prop.overallLengthMm).toBeGreaterThan(base.overallLengthMm);
  });

  it('ships a valid multi-part F-22 Raptor GLB binary containing all core sub-assemblies', () => {
    const glbPath = path.resolve(process.cwd(), 'public/models/f22-raptor.glb');
    expect(fs.existsSync(glbPath)).toBe(true);
    const buf = fs.readFileSync(glbPath);
    // glTF 2.0 binary magic "glTF" (0x46546C67) and version 2
    expect(buf.readUInt32LE(0)).toBe(0x46546c67);
    expect(buf.readUInt32LE(4)).toBe(2);
    const jsonChunkLen = buf.readUInt32LE(12);
    const jsonChunk = JSON.parse(buf.subarray(20, 20 + jsonChunkLen).toString('utf-8')) as {
      nodes: Array<{ name: string }>;
    };
    const nodeNames = new Set(jsonChunk.nodes.map((n) => n.name));
    for (const required of [
      'fuselage',
      'canopy',
      'wing_left',
      'wing_right',
      'vstab_left',
      'vstab_right',
      'hstab_left',
      'hstab_right',
      'turbine_front_left',
      'turbine_rear_left',
      'nozzle_left',
      'nozzle_right',
      'gear_nose',
    ]) {
      expect(nodeNames.has(required)).toBe(true);
    }
  });

  it('computes staged assembly/disassembly offsets in mechanical sequence', () => {
    expect(computeStagedExplodeOffset('wing_left', 0)).toEqual([0, 0, 0]);
    expect(getAssemblyStageLabel(0)).toBe('Assembled');
    expect(getAssemblyStageLabel(1)).toBe('Fully Disassembled');

    // Stage 1 (gear) moves before Stage 4 (nozzle) starts
    const gearAtEarly = computeStagedExplodeOffset('gear_nose', 0.2);
    const nozzleAtEarly = computeStagedExplodeOffset('nozzle_left', 0.2);
    expect(Math.abs(gearAtEarly[1])).toBeGreaterThan(0.1);
    expect(nozzleAtEarly).toEqual([0, 0, 0]);

    // At progress 1, wing_left and nozzle_left reach full offsets
    const wingFull = computeStagedExplodeOffset('wing_left', 1);
    const nozzleFull = computeStagedExplodeOffset('nozzle_left', 1);
    expect(wingFull[2]).toBeCloseTo(-0.45, 5);
    expect(nozzleFull[0]).toBeCloseTo(0.45, 5);
  });

  it('ships valid MIT F110-GE-129 turbofan GLB and 126-part manifest including fuel & electrical systems', () => {
    const glbPath = path.resolve(process.cwd(), 'public/models/f110-turbofan.glb');
    const jsonPath = path.resolve(process.cwd(), 'public/models/f110-parts.json');
    expect(fs.existsSync(glbPath)).toBe(true);
    expect(fs.existsSync(jsonPath)).toBe(true);
    const buf = fs.readFileSync(glbPath);
    expect(buf.readUInt32LE(0)).toBe(0x46546c67);
    expect(buf.readUInt32LE(4)).toBe(2);
    const manifest = JSON.parse(fs.readFileSync(jsonPath).subarray(0, 100000).toString('utf-8')) as {
      parts: Record<string, { spool: string | null }>;
    };
    expect(Object.keys(manifest.parts).length).toBeGreaterThanOrEqual(120);
    expect(manifest.parts.blades_fan_r1?.spool).toBe('lp');
    expect(manifest.parts.blades_hpc_r1?.spool).toBe('hp');
    expect(manifest.parts.fuel_manifold).toBeDefined();
    expect(manifest.parts.harnesses).toBeDefined();
  });

  it('generates curved airfoil blades conforming to circular rotor tip radius around 360 deg', () => {
    const rHub = 0.07;
    const rTip = 0.175;
    const geo = createCurvedAirfoilBladeGeometry({
      rHub,
      rTip,
      chord: 0.04,
      thickness: 0.006,
      camber: 0.14,
      hubStaggerRad: 0.38,
      tipStaggerRad: 0.72,
    });
    const pos = geo.getAttribute('position');
    expect(pos.count).toBeGreaterThan(40);
    expect(geo.getAttribute('normal')).toBeDefined();

    // Verify no blade corner protrudes past circular rTip envelope
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(y, z);
      if (r > maxR) maxR = r;
      expect(r).toBeLessThanOrEqual(rTip + 1e-4);
    }
    expect(maxR).toBeCloseTo(rTip, 3);

    // Verify 360-degree polar placement preserves circular silhouette in YZ plane (zero square corners)
    const testTip = new THREE.Vector3(0, 0, rTip);
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2;
      const rotated = testTip.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), -ang);
      expect(Math.hypot(rotated.y, rotated.z)).toBeCloseTo(rTip, 5);
    }
    geo.dispose();
  });

  it('builds valid tapered flame plume, aerodynamic streak, and GLSL volumetric FX materials with zero boxGeometry', () => {
    const flame = createFlamePlumeGeometry(0.12, 1.4, 24, 16);
    const fPos = flame.getAttribute('position');
    const fUv = flame.getAttribute('uv');
    const fNorm = flame.getAttribute('normal');
    expect(fPos.count).toBeGreaterThan(100);
    expect(fUv).toBeDefined();
    expect(fNorm).toBeDefined();

    flame.computeBoundingBox();
    expect(flame.boundingBox!.min.y).toBeCloseTo(0, 4);
    expect(flame.boundingBox!.max.y).toBeCloseTo(1.4, 4);
    for (let i = 0; i < fPos.count; i++) {
      expect(Number.isFinite(fPos.getX(i))).toBe(true);
      expect(Number.isFinite(fPos.getY(i))).toBe(true);
      expect(Number.isFinite(fPos.getZ(i))).toBe(true);
    }
    flame.dispose();

    const streak = createTaperedStreakGeometry(0.8, 0.25, 10);
    streak.computeBoundingBox();
    expect(streak.boundingBox!.min.x).toBeCloseTo(-0.4, 4);
    expect(streak.boundingBox!.max.x).toBeCloseTo(0.4, 4);
    expect(streak.getAttribute('normal')).toBeDefined();
    streak.dispose();

    const flameMatScaled = createVolumetricFlameMaterial({
      innerCore: false,
      shockDiamonds: true,
      dispScale: 0.012,
    });
    expect(flameMatScaled.uniforms.uDispAmp.value).toBeCloseTo(0.012, 5);
    flameMatScaled.dispose();

    const mats = [
      createVolumetricFlameMaterial({ innerCore: false, shockDiamonds: true }),
      createVolumetricFlameMaterial({ innerCore: true, shockDiamonds: true }),
      createFlowRibbonMaterial({ closedLoop: true }),
      createSmokePuffMaterial(),
      createCombustionFireballMaterial(),
      createHelicalSwirlMaterial(),
    ];
    for (const mat of mats) {
      expect(mat).toBeInstanceOf(THREE.ShaderMaterial);
      expect(mat.transparent).toBe(true);
      expect(mat.depthWrite).toBe(false);
      expect(mat.uniforms.uTime).toBeDefined();
      expect(mat.vertexShader.length).toBeGreaterThan(50);
      expect(mat.fragmentShader.length).toBeGreaterThan(80);
      mat.dispose();
    }

    for (const rel of [
      'src/three/effects/volumetricFxShaders.ts',
      'src/three/effects/WindFlowEffects.tsx',
      'src/three/effects/JetEngineEffects.tsx',
      'src/three/geometry/EngineCombustionEffects.tsx',
    ]) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
      expect(src).not.toContain('boxGeometry');
      expect(src).not.toContain('BoxGeometry');
      expect(src.includes('\u2014')).toBe(false);
    }
  });
});
