import type { AircraftDesignState } from '@/types/aircraft';
import type { ResultProvenance } from '@/types/engineering';
import { SCIENTIFIC_CONSTANTS } from '@/core/engineering/constants';
import { evaluateFormula } from '@/core/engineering/formula-engine';

export interface AircraftAeroSummary {
  wingAreaM2: number;
  wingAreaDm2: number;
  aspectRatio: number;
  taperRatio: number;
  macMm: number;
  wingLoadingGDm2: number;
  wingLoadingNM2: number;
  airDensityKgM3: number;
  airViscosityPaS: number;
  dynamicPressurePa: number;
  reynoldsNumber: number;
  estimatedLiftN: number;
  estimatedDragN: number;
  cdTotalEstimate: number;
  liftToDragRatio: number;
  estimatedStallSpeedMs: number;
  provenance: ResultProvenance;
  assumptions: string[];
  validityLimits: string[];
}

export function computeAircraftAerodynamics(
  state: AircraftDesignState,
  totalMassKg: number
): AircraftAeroSummary {
  const g = state.geometry;
  const cond = state.aeroTestConditions;

  // Exposed trapezoidal wing area + carry-through reference area
  const bM = g.wingspanMm / 1000;
  const crM = g.wingRootChordMm / 1000;
  const ctM = g.wingTipChordMm / 1000;
  const wingAreaM2 = 0.5 * (crM + ctM) * bM;
  const wingAreaDm2 = wingAreaM2 * 100;
  const taperRatio = ctM / crM;

  const arRes = evaluateFormula('aero_aspect_ratio', {
    b: { value: bM, unit: 'm' },
    S: { value: wingAreaM2, unit: 'm^2' },
  });
  const macRes = evaluateFormula('aero_mac', {
    c_r: { value: crM, unit: 'm' },
    c_t: { value: ctM, unit: 'm' },
  }, 'mm');
  const rhoRes = evaluateFormula('aero_isa_density', {
    h: { value: cond.altitudeM, unit: 'm' },
  });
  const altM = Math.max(0, Math.min(32000, cond.altitudeM));
  const t11K =
    SCIENTIFIC_CONSTANTS.ISA_SEA_LEVEL_TEMP.value -
    SCIENTIFIC_CONSTANTS.ISA_LAPSE_RATE.value * 11000;
  const isaTempK =
    altM <= 11000
      ? SCIENTIFIC_CONSTANTS.ISA_SEA_LEVEL_TEMP.value -
        SCIENTIFIC_CONSTANTS.ISA_LAPSE_RATE.value * altM
      : altM <= 20000
        ? t11K
        : t11K + 0.001 * (altM - 20000);
  const muRes = evaluateFormula('fluid_sutherland_viscosity', {
    T: { value: isaTempK, unit: 'K' },
  });
  const qRes = evaluateFormula('fluid_dynamic_pressure', {
    rho: { value: rhoRes.valueSI, unit: 'kg/m^3' },
    V: { value: cond.airspeedMs, unit: 'm/s' },
  });
  const reRes = evaluateFormula('fluid_reynolds_number', {
    rho: { value: rhoRes.valueSI, unit: 'kg/m^3' },
    V: { value: cond.airspeedMs, unit: 'm/s' },
    L: { value: macRes.valueSI, unit: 'm' },
    mu: { value: muRes.valueSI, unit: 'Pa*s' },
  });

  const wlRes = evaluateFormula('aero_wing_loading', {
    m: { value: Math.max(0.01, totalMassKg), unit: 'kg' },
    S: { value: wingAreaM2, unit: 'm^2' },
  }, 'g/dm^2');

  const kInduced = 1 / (Math.PI * Math.max(0.3, cond.oswaldEfficiency) * Math.max(0.5, arRes.valueSI));
  const cdTotalEstimate = cond.cd0Estimate + kInduced * cond.clEstimate * cond.clEstimate;

  const liftRes = evaluateFormula('aero_lift', {
    rho: { value: rhoRes.valueSI, unit: 'kg/m^3' },
    V: { value: cond.airspeedMs, unit: 'm/s' },
    S: { value: wingAreaM2, unit: 'm^2' },
    CL: { value: cond.clEstimate, unit: '1' },
  });
  const dragRes = evaluateFormula('aero_drag', {
    rho: { value: rhoRes.valueSI, unit: 'kg/m^3' },
    V: { value: cond.airspeedMs, unit: 'm/s' },
    S: { value: wingAreaM2, unit: 'm^2' },
    CD: { value: cdTotalEstimate, unit: '1' },
  });

  // Conceptual stall speed estimate assuming representative thin swept wing CL_max = 1.05
  const clMaxAssumed = 1.05;
  const weightN = Math.max(0.1, totalMassKg) * SCIENTIFIC_CONSTANTS.STANDARD_GRAVITY.value;
  const estimatedStallSpeedMs = Math.sqrt(
    (2 * weightN) / (rhoRes.valueSI * wingAreaM2 * clMaxAssumed)
  );

  return {
    wingAreaM2,
    wingAreaDm2,
    aspectRatio: arRes.valueSI,
    taperRatio,
    macMm: macRes.displayValue,
    wingLoadingGDm2: wlRes.displayValue,
    wingLoadingNM2: wlRes.valueSI,
    airDensityKgM3: rhoRes.valueSI,
    airViscosityPaS: muRes.valueSI,
    dynamicPressurePa: qRes.valueSI,
    reynoldsNumber: reRes.valueSI,
    estimatedLiftN: liftRes.valueSI,
    estimatedDragN: dragRes.valueSI,
    cdTotalEstimate,
    liftToDragRatio: dragRes.valueSI > 0 ? liftRes.valueSI / dragRes.valueSI : 0,
    estimatedStallSpeedMs,
    provenance: 'theoretical',
    assumptions: [
      'Trapezoidal wing planform reference area S = 0.5 * (c_root + c_tip) * b.',
      'Incompressible subsonic steady flow (Mach < 0.3) using ISA standard day density.',
      'Parabolic drag polar C_D = C_D0 + C_L^2 / (pi * e * AR) with user-entered C_D0 and Oswald factor e.',
      'Conceptual stall speed uses assumed C_Lmax = 1.05 without vortex-lift or high-lift device modeling.',
    ],
    validityLimits: [
      'Does not model vortex lift of chined forebodies, transonic compressibility, or wing-body interference.',
      'Valid for conceptual sizing and sensitivity trends only; requires wind-tunnel or flight test validation.',
    ],
  };
}
