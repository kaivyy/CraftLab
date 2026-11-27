import type { AircraftDesignState, StructuralLoadCase } from '@/types/aircraft';
import type { EngineeringMaterial } from '@/types/material';
import type { ResultProvenance } from '@/types/engineering';
import { SCIENTIFIC_CONSTANTS } from '@/core/engineering/constants';

export interface StructuralBeamEstimate {
  materialName: string;
  semiSpanM: number;
  halfWingLoadN: number;
  rootBendingMomentNm: number;
  secondMomentAreaM4: number;
  sectionModulusM3: number;
  maxBendingStressMPa: number;
  maxAxialStrain: number;
  tipDeflectionMm: number;
  deflectionRatioPct: number;
  safetyFactor: number;
  status: 'ok' | 'warning' | 'error';
  warnings: string[];
  provenance: ResultProvenance;
  methodologyNotice: string;
}

export interface MaterialComparisonRow {
  materialId: string;
  materialName: string;
  sparMassGrams: number;
  maxBendingStressMPa: number;
  tipDeflectionMm: number;
  safetyFactor: number;
}

export interface ExternalFEAAdapterContract {
  solverId: string;
  solverName: string;
  status: 'not_connected';
  exportSchemaVersion: string;
  payloadPreview: {
    loadCaseName: string;
    loadFactorG: number;
    materialId: string;
    geometrySource: string;
  };
}

/**
 * Computes a preliminary Euler-Bernoulli cantilever beam approximation for a hollow rectangular wing spar.
 * Explicitly separated from finite element analysis (FEA).
 */
export function computePreliminarySparAnalysis(
  state: AircraftDesignState,
  totalMassKg: number,
  material: EngineeringMaterial,
  loadCase: StructuralLoadCase = state.structuralLoadCase
): StructuralBeamEstimate {
  const semiSpanM = Math.max(0.1, (state.geometry.wingspanMm - state.geometry.fuselageWidthMm) / 2000);
  const weightN = Math.max(0.1, totalMassKg) * SCIENTIFIC_CONSTANTS.STANDARD_GRAVITY.value;
  // Half aircraft weight carried per wing multiplied by load factor G
  const halfWingLoadN = 0.5 * weightN * loadCase.loadFactorG;
  const loadArmM = semiSpanM * Math.max(0.2, Math.min(0.95, loadCase.spanFractionLoadCenter));
  const rootBendingMomentNm = halfWingLoadN * loadArmM;

  const bOuter = loadCase.sparWidthMm / 1000;
  const hOuter = loadCase.sparHeightMm / 1000;
  const wall = Math.min(loadCase.sparWallThicknessMm / 1000, Math.min(bOuter, hOuter) * 0.48);
  const bInner = Math.max(0, bOuter - 2 * wall);
  const hInner = Math.max(0, hOuter - 2 * wall);

  const I = (bOuter * Math.pow(hOuter, 3) - bInner * Math.pow(hInner, 3)) / 12;
  const c = hOuter / 2;
  const S = I / Math.max(1e-9, c);

  const maxBendingStressPa = rootBendingMomentNm / Math.max(1e-12, S);
  const maxBendingStressMPa = maxBendingStressPa / 1e6;
  const EPa = material.properties.youngsModulusGPa.value * 1e9;
  const maxAxialStrain = maxBendingStressPa / Math.max(1, EPa);

  // Cantilever beam tip deflection with point load P at distance a from root:
  // delta_tip = (P * a^2 / (6 * E * I)) * (3 * L - a)
  const tipDeflectionM =
    ((halfWingLoadN * loadArmM * loadArmM) / (6 * Math.max(1, EPa) * Math.max(1e-14, I))) *
    (3 * semiSpanM - loadArmM);
  const tipDeflectionMm = tipDeflectionM * 1000;
  const deflectionRatioPct = (tipDeflectionM / semiSpanM) * 100;

  const allowableMPa = Math.min(
    material.properties.yieldStrengthMPa?.value ?? material.properties.tensileStrengthMPa.value,
    material.properties.compressiveStrengthMPa.value
  );
  const safetyFactor = allowableMPa / Math.max(1e-6, maxBendingStressMPa);

  const warnings: string[] = [];
  if (safetyFactor < 1.5) {
    warnings.push(
      `Preliminary Factor of Safety (${safetyFactor.toFixed(2)}) is below 1.5 under ${loadCase.loadFactorG}G load.`
    );
  }
  if (deflectionRatioPct > 5) {
    warnings.push(
      `Estimated tip deflection (${deflectionRatioPct.toFixed(1)}% of semi-span) exceeds 5% small-deflection linear beam guideline.`
    );
  }
  if (material.category === 'carbon_fiber_composite' || material.category === 'fiberglass_composite') {
    warnings.push(
      'Composite laminates are anisotropic; isotropic Euler-Bernoulli bending does not evaluate interlaminar shear, delamination, or buckling.'
    );
  }

  const status: 'ok' | 'warning' | 'error' =
    safetyFactor < 1.25 ? 'error' : safetyFactor < 2.0 || deflectionRatioPct > 5 ? 'warning' : 'ok';

  return {
    materialName: material.name,
    semiSpanM,
    halfWingLoadN,
    rootBendingMomentNm,
    secondMomentAreaM4: I,
    sectionModulusM3: S,
    maxBendingStressMPa,
    maxAxialStrain,
    tipDeflectionMm,
    deflectionRatioPct,
    safetyFactor,
    status,
    warnings,
    provenance: 'theoretical',
    methodologyNotice:
      'Analytical Euler-Bernoulli beam approximation only. This is NOT finite element analysis (FEA) and does not account for torsion, shear web buckling, stress concentrations, or composite ply failure.',
  };
}

export function compareSparMaterials(
  state: AircraftDesignState,
  totalMassKg: number,
  materials: EngineeringMaterial[]
): MaterialComparisonRow[] {
  const lc = state.structuralLoadCase;
  const semiSpanM = Math.max(0.1, (state.geometry.wingspanMm - state.geometry.fuselageWidthMm) / 2000);
  const bO = lc.sparWidthMm / 1000;
  const hO = lc.sparHeightMm / 1000;
  const t = Math.min(lc.sparWallThicknessMm / 1000, Math.min(bO, hO) * 0.48);
  const areaM2 = bO * hO - Math.max(0, bO - 2 * t) * Math.max(0, hO - 2 * t);
  const fullSpanVolumeM3 = areaM2 * (semiSpanM * 2);

  return materials.map((mat) => {
    const est = computePreliminarySparAnalysis(state, totalMassKg, mat, lc);
    const sparMassGrams = fullSpanVolumeM3 * mat.properties.densityKgM3.value * 1000;
    return {
      materialId: mat.id,
      materialName: mat.name,
      sparMassGrams,
      maxBendingStressMPa: est.maxBendingStressMPa,
      tipDeflectionMm: est.tipDeflectionMm,
      safetyFactor: est.safetyFactor,
    };
  });
}

export function buildExternalFEAAdapterStub(
  state: AircraftDesignState
): ExternalFEAAdapterContract {
  return {
    solverId: 'calculix_adapter',
    solverName: 'CalculiX / External FEA Integration Interface',
    status: 'not_connected',
    exportSchemaVersion: 'craftlab-fea-v1',
    payloadPreview: {
      loadCaseName: state.structuralLoadCase.name,
      loadFactorG: state.structuralLoadCase.loadFactorG,
      materialId: state.structuralLoadCase.materialId,
      geometrySource: 'parametric_wing_spar_envelope',
    },
  };
}
