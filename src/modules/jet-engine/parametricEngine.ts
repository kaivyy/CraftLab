import {
  attachSuggestionsToFields,
  type CoupledParameterSuggestion,
  type ParameterHealthCheck,
  type SystemDesignHealth,
} from '@/core/engineering/validation/designHealth';

export type EngineAccessoryMode = 'fuel_only' | 'fuel_and_ecu' | 'bare_core';

export interface JetEngineDesignParams {
  outerDiameterMm: number;
  engineLengthMm: number;
  compressorDiameterMm: number;
  hubTipRatio: number;
  compressorBladeCount: number;
  compressorStages: number;
  diffuserVaneCount: number;
  turbineNgvCount: number;
  turbineBladeCount: number;
  turbineStages: number;
  turbineDiameterMm: number;
  nozzleExitDiameterMm: number;
  designRpm: number;
  turbineInletTempK: number;
  accessoryMode: EngineAccessoryMode;
  fuelInjectorCount: number;
  fuelLineDiameterMm: number;
  coverThicknessMm: number;
  intakeLengthMm: number;
  shaftDiameterMm: number;
  bearingSpanMm: number;
  bladeChordMm: number;
  bladeThicknessMm: number;
  bladePitchDeg: number;
  tipClearanceMm: number;
}

/**
 * Multi-stage parametric micro-turbojet baseline grounded in KJ-66 / axial-hybrid literature
 * (Proc. IMechE Part G), Zweifel (1945) turbine loading (0.80 <= psi_Z <= 1.08),
 * Lieblein / de Haller (W2/W1 >= 0.72), Lefebvre & Ballal Combustion, Rao Rotor Dynamics,
 * ISO 1940-1 G2.5 / ISO 286-2 h5-JS5 / AGARD CP-390 tip clearance, and Saravanamuttoo.
 */
export const DEFAULT_JET_ENGINE_PARAMS: JetEngineDesignParams = {
  outerDiameterMm: 110,
  engineLengthMm: 260,
  compressorDiameterMm: 66,
  hubTipRatio: 0.42,
  compressorBladeCount: 24,
  compressorStages: 3,
  diffuserVaneCount: 19,
  turbineNgvCount: 23,
  turbineBladeCount: 27,
  turbineStages: 2,
  turbineDiameterMm: 62,
  nozzleExitDiameterMm: 56,
  designRpm: 117000,
  turbineInletTempK: 1120,
  accessoryMode: 'fuel_only',
  fuelInjectorCount: 8,
  fuelLineDiameterMm: 4,
  coverThicknessMm: 2.0,
  intakeLengthMm: 45,
  shaftDiameterMm: 12,
  bearingSpanMm: 115,
  bladeChordMm: 14,
  bladeThicknessMm: 1.8,
  bladePitchDeg: 38,
  tipClearanceMm: 0.35,
};

export type EngineCoverMode = 'no_cover' | 'half_cutaway' | 'ghost_cover' | 'full_cover';

export type EngineSectionId =
  | 'all'
  | 'sec_a_inlet_fan'
  | 'sec_b_compressor'
  | 'sec_c_combustor'
  | 'sec_d_turbine'
  | 'sec_e_shaft_bearings'
  | 'sec_f_nozzle'
  | 'sec_g_accessories';

export type EngineFocusIsolation = 'isolate_only' | 'ghost_context';

import { pickLang, type AppLanguage } from '@/core/i18n/lang';

export function getEngineSectionLabels(
  lang: AppLanguage = 'en'
): Record<
  EngineSectionId,
  { code: string; label: string; shortLabel: string; station: string; description: string }
> {
  const isId = lang === 'id';
  return {
    all: {
      code: 'ALL',
      label: isId ? 'Semua Bagian (Mesin Polos)' : 'All Sections (Bare Engine)',
      shortLabel: isId ? 'Semua' : 'All',
      station: 'Full Core',
      description: isId
        ? 'Menampilkan seluruh inti mesin jet lintas semua stasiun.'
        : 'Displays the entire jet engine core across all stations.',
    },
    sec_a_inlet_fan: {
      code: 'A',
      label: isId ? 'Bagian A: Fan / Impeller Inlet (St. 1-2)' : 'Section A: Fan / Impeller Inlet (St. 1-2)',
      shortLabel: 'A: Fan/Inlet',
      station: 'St. 1-2',
      description: isId
        ? 'Alur masuk depan, sudu pengarah masuk, serta kipas LP / impeller depan.'
        : 'Front intake flowpath, inlet guide vanes, and LP fan / front impeller stage.',
    },
    sec_b_compressor: {
      code: 'B',
      label: isId
        ? 'Bagian B: Kompresor & Diffuser (St. 2.5-3)'
        : 'Section B: Compressor & Diffuser (St. 2.5-3)',
      shortLabel: isId ? 'B: Kompresor' : 'B: Compressor',
      station: 'St. 2.5-3',
      description: isId
        ? 'Tingkat rotor kompresi bertekanan tinggi dan sudu diffuser / stator.'
        : 'High-pressure compression rotor stages and diffuser / stator vanes.',
    },
    sec_c_combustor: {
      code: 'C',
      label: isId
        ? 'Bagian C: Inti Termal & Cincin Bahan Bakar (St. 3-4)'
        : 'Section C: Core Thermal & Fuel Ring (St. 3-4)',
      shortLabel: 'C: Combustor',
      station: 'St. 3-4',
      description: isId
        ? 'Zona termal penambahan panas konseptual dan selubung manifold bahan bakar internal.'
        : 'Conceptual heat-addition thermal zone and internal fuel manifold envelope.',
    },
    sec_d_turbine: {
      code: 'D',
      label: isId ? 'Bagian D: Rotor Turbin & NGV (St. 4-5)' : 'Section D: Turbine Rotor & NGV (St. 4-5)',
      shortLabel: isId ? 'D: Turbin' : 'D: Turbine',
      station: 'St. 4-5',
      description: isId
        ? 'Nozzle guide vanes (NGV) dan tingkat rotor turbin aksial penggerak kompresor.'
        : 'Nozzle guide vanes (NGV) and axial turbine rotor stages driving the compressor.',
    },
    sec_e_shaft_bearings: {
      code: 'E',
      label: isId ? 'Bagian E: Poros Utama & Bantalan' : 'Section E: Main Shaft & Bearings',
      shortLabel: 'E: Shaft/Brg',
      station: 'Rotor Axis',
      description: isId
        ? 'Poros rotor konsentris, rumah bantalan struktural, dan rangka penopang.'
        : 'Concentric rotor shaft(s), structural bearing housings, and support frames.',
    },
    sec_f_nozzle: {
      code: 'F',
      label: isId
        ? 'Bagian F: Knalpot & Nosel Vektor (St. 6-8)'
        : 'Section F: Exhaust & Vectoring Nozzle (St. 6-8)',
      shortLabel: 'F: Nozzle',
      station: 'St. 6-8',
      description: isId
        ? 'Tailcone, seksi augmentor/mixer, dan nosel buang konvergen.'
        : 'Tailcone, augmentor/mixer section, and convergent exhaust nozzle.',
    },
    sec_g_accessories: {
      code: 'G',
      label: isId
        ? 'Bagian G: Sistem Kelistrikan (ECU) & Bahan Bakar'
        : 'Section G: Electrical (ECU) & Fuel System',
      shortLabel: 'G: Fuel & ECU',
      station: 'External Bus',
      description: isId
        ? 'Kontroler ECU, paket baterai, kabel sensor RPM/EGT, serta pompa dan tangki bahan bakar eksternal.'
        : 'ECU controller, battery pack, RPM/EGT harnesses, and external fuel pump/tank envelopes.',
    },
  };
}

export const ENGINE_SECTION_LABELS = getEngineSectionLabels('en');

export interface Kj66BenchmarkData {
  thrustN: number;
  rpm: number;
  mdotKgS: number;
  pr: number;
  etaC: number;
  t04K: number;
  egtK: number;
  dP34: number;
}

export interface JetEngineCycleSummary {
  lengthToDiameterRatio: number;
  tipSpeedMs: number;
  tipMachNumber: number;
  inducerRelMach: number;
  impellerTipSpeedMs: number;
  turbineTipSpeedMs: number;
  turbineAn2: number;
  impellerBurstMargin: number;
  kj66Benchmark: Kj66BenchmarkData;
  compressorSolidity: number;
  deHallerRatio: number;
  turbineSolidity: number;
  zweifelCoefficient: number;
  ngvTurbineGcd: number;
  overallPressureRatio: number;
  airMassFlowKgS: number;
  estimatedThrustN: number;
  nozzleAreaRatio: number;
  radialClearanceMm: number;
  compressorExitTempK: number;
  egtCelsius: number;
  fuelFlowMlMin: number;
  fuelLineVelocityMs: number;
  injectorPitchMm: number;
  totalRotatingBlades: number;
  shaftCriticalRpmRatio: number;
  bearingDnIndex: number;
  casingHoopStressMPa: number;
  bladeCentrifugalStressMPa: number;
  thermalExpansionClearanceMm: number;
  hotTipClearanceMarginMm: number;
  tipClearanceLossPct: number;
  rotorMassG: number;
  isoBalanceEccentricityUm: number;
  isoBalanceMaxUnbalanceGmm: number;
  isoBalancePerPlaneGmm: number;
  isoShaftFitCode: string;
  isoHousingFitCode: string;
  isoCasingToleranceMm: number;
  isoLengthToleranceMm: number;
  fuelAirRatio: number;
  exhaustVelocityMs: number;
  nozzlePressureRatio: number;
  nozzleChoked: boolean;
  tsfcGKnS: number;
  rotorLumpedCriticalRpm: number;
  combustorResidenceTimeMs: number;
  combustorPressureDropPct: number;
  combustorLdRatio: number;
  combustorRefVelMs: number;
  diffuserVaneAngleDeg: number;
  bearingOuterDiaMm: number;
  bearingTunnelOdMm: number;
  tunnelRadialClearanceMm: number;
  outerAnnulusGapMm: number;
  axialBearingMarginMm: number;
  bearingFrictionPowerW: number;
  discWindagePowerW: number;
  mechanicalEfficiencyPct: number;
  idleSpoolFraction: number;
  selfSustainingIdleRpm: number;
  layout: EngineAxialLayoutMm;
  stations: BraytonStationState[];
}

export interface EngineAxialLayoutMm {
  engineLengthMm: number;
  xIntakeStartMm: number;
  xIntakeEndMm: number;
  compStageXMm: number[];
  compInterStatorXMm: number[];
  xCompStartMm: number;
  xCompEndMm: number;
  xDiffuserMm: number;
  xCombStartMm: number;
  xCombEndMm: number;
  combustorLengthMm: number;
  xNgvMm: number;
  turbStageXMm: number[];
  xTurbStartMm: number;
  xTurbEndMm: number;
  xNozzleStartMm: number;
  xNozzleEndMm: number;
  nozzleLengthMm: number;
  xFrontBearingMm: number;
  xRearBearingMm: number;
  bearingWidthMm: number;
  bearingOuterDiaMm: number;
  bearingTunnelOdMm: number;
  xTunnelStartMm: number;
  xTunnelEndMm: number;
  xShaftStartMm: number;
  xShaftEndMm: number;
  shaftLengthMm: number;
  casingIdMm: number;
  outerLinerOdMm: number;
  innerLinerIdMm: number;
  tunnelRadialClearanceMm: number;
  outerAnnulusGapMm: number;
  axialBearingMarginMm: number;
  xFuelManifoldMm: number;
}

export interface BraytonStationState {
  code: string;
  name: string;
  tempK: number;
  pressureKPa: number;
  velocityMs: number;
}

const R_AIR = 287.052874; // ISO 2533 dry air specific gas constant [J/(kg*K)]

// Quartic cp_air(T) fitted to Keenan & Kaye / Cengel-Boles Table A-17 (300-1800 K, within 0.18%)
const _CP_A4 = 1.216428e-10;
const _CP_A3 = -5.616647e-7;
const _CP_A2 = 8.489141e-4;
const _CP_A1 = -2.986003e-1;
const _CP_A0 = 1.030663e3;
const _H_DATUM_T = 300.0;

function cpAir(T: number): number {
  const t = Math.max(200, Math.min(1900, T));
  return (((_CP_A4 * t + _CP_A3) * t + _CP_A2) * t + _CP_A1) * t + _CP_A0;
}

function hIndefinite(t: number): number {
  return (
    (_CP_A4 / 5) * Math.pow(t, 5) +
    (_CP_A3 / 4) * Math.pow(t, 4) +
    (_CP_A2 / 3) * Math.pow(t, 3) +
    (_CP_A1 / 2) * Math.pow(t, 2) +
    _CP_A0 * t
  );
}

function hAir(T: number): number {
  const t = Math.max(200, Math.min(1900, T));
  return hIndefinite(t) - hIndefinite(_H_DATUM_T);
}

function hProducts(T: number, far: number): number {
  return hAir(T) * (1.0 + 0.75 * Math.max(0, Math.min(0.06, far)));
}

function tempFromEnthalpy(hTarget: number, far = 0): number {
  let lo = 200.0;
  let hi = 1900.0;
  for (let i = 0; i < 48; i++) {
    const mid = 0.5 * (lo + hi);
    if (hProducts(mid, far) < hTarget) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function lookupIso286ShaftFit(
  shaftDiameterMm: number,
  housingBoreMm = shaftDiameterMm
): {
  isoShaftFitCode: string;
  isoHousingFitCode: string;
} {
  let h5 = -11;
  let js5 = 5.5;
  if (shaftDiameterMm <= 3) {
    h5 = -4;
    js5 = 2.0;
  } else if (shaftDiameterMm <= 6) {
    h5 = -5;
    js5 = 2.5;
  } else if (shaftDiameterMm <= 10) {
    h5 = -6;
    js5 = 3.0;
  } else if (shaftDiameterMm <= 18) {
    h5 = -8;
    js5 = 4.0;
  } else if (shaftDiameterMm <= 30) {
    h5 = -9;
    js5 = 4.5;
  }

  let H6 = 16;
  if (housingBoreMm <= 3) H6 = 6;
  else if (housingBoreMm <= 6) H6 = 8;
  else if (housingBoreMm <= 10) H6 = 9;
  else if (housingBoreMm <= 18) H6 = 11;
  else if (housingBoreMm <= 30) H6 = 13;

  return {
    isoShaftFitCode: `ISO 286-2 h5 (0/${h5} um) / JS5 (+/-${js5.toFixed(1)} um)`,
    isoHousingFitCode: `ISO 286-2 H6 (+${H6}/0 um)`,
  };
}

function lookupIso2768FineMm(nominalMm: number): number {
  if (nominalMm <= 6) return 0.05;
  if (nominalMm <= 30) return 0.1;
  if (nominalMm <= 120) return 0.15;
  if (nominalMm <= 400) return 0.2;
  return 0.3;
}

export function lookupIsoBearingOuterDiaMm(boreMm: number): number {
  if (boreMm <= 8) return 22; // ISO 608
  if (boreMm <= 10) return 26; // ISO 7000
  if (boreMm <= 12) return 28; // ISO 7001
  if (boreMm <= 15) return 32; // ISO 7002
  if (boreMm <= 20) return 42; // ISO 7004
  return Math.round(boreMm * 2.05);
}

export function lookupIsoBearingWidthMm(boreMm: number): number {
  if (boreMm <= 8) return 7;
  if (boreMm <= 10) return 8;
  if (boreMm <= 12) return 8;
  if (boreMm <= 15) return 9;
  if (boreMm <= 20) return 12;
  return Math.round(boreMm * 0.6);
}

/**
 * Single source of truth for millimeter axial stations and radial clearances,
 * grounded in Aditya200247/Micro-Turbojet (0..234 mm) and Rensselaer CORE/core/assembly.py.
 */
export function computeEngineAxialLayoutMm(params: JetEngineDesignParams): EngineAxialLayoutMm {
  const engineLengthMm = Math.max(120, params.engineLengthMm);
  const xIntakeStartMm = 0;
  const xIntakeEndMm = Math.max(20, Math.min(engineLengthMm * 0.32, params.intakeLengthMm));
  const nozzleLengthMm = Math.max(28, Math.min(55, engineLengthMm * 0.155));
  const xNozzleEndMm = engineLengthMm;
  const xNozzleStartMm = engineLengthMm - nozzleLengthMm;

  const nC = Math.max(1, Math.round(params.compressorStages));
  let compStageXMm: number[];
  if (nC === 1) {
    compStageXMm = [Math.max(24, xIntakeEndMm * 0.78)];
  } else {
    const xStart = Math.max(18, xIntakeEndMm * 0.52);
    const maxCompSpan = Math.max(16, engineLengthMm * 0.34 - xStart);
    const pitch = Math.min(Math.max(10, params.bladeChordMm * 1.15), maxCompSpan / (nC - 1));
    compStageXMm = Array.from({ length: nC }, (_, i) => xStart + i * pitch);
  }
  const xCompStartMm = compStageXMm[0];
  const xCompEndMm = compStageXMm[compStageXMm.length - 1];
  const compInterStatorXMm: number[] = [];
  for (let i = 0; i < compStageXMm.length - 1; i++) {
    compInterStatorXMm.push(0.5 * (compStageXMm[i] + compStageXMm[i + 1]));
  }
  const xDiffuserMm = xCompEndMm + Math.max(6, Math.min(14, params.bladeChordMm * 0.5));

  const nT = Math.max(1, Math.round(params.turbineStages));
  const xTurbEndMm = xNozzleStartMm - Math.max(8, Math.min(14, params.bladeChordMm * 0.65));
  let turbStageXMm: number[];
  if (nT === 1) {
    turbStageXMm = [xTurbEndMm];
  } else {
    const tPitch = Math.min(
      Math.max(10, params.bladeChordMm * 1.0),
      Math.max(12, engineLengthMm * 0.14) / (nT - 1)
    );
    const xT0 = xTurbEndMm - tPitch * (nT - 1);
    turbStageXMm = Array.from({ length: nT }, (_, i) => xT0 + i * tPitch);
  }
  const xTurbStartMm = turbStageXMm[0];
  const xNgvMm = xTurbStartMm - Math.max(7, Math.min(12, params.bladeChordMm * 0.55));

  const xCombStartMm = xDiffuserMm + 12;
  const xCombEndMm = Math.max(xCombStartMm + 28, xNgvMm - 6);
  const combustorLengthMm = xCombEndMm - xCombStartMm;
  const xFuelManifoldMm = xCombStartMm - 5;

  const bearingOuterDiaMm = lookupIsoBearingOuterDiaMm(params.shaftDiameterMm);
  const bearingWidthMm = lookupIsoBearingWidthMm(params.shaftDiameterMm);
  const bearingTunnelOdMm = bearingOuterDiaMm + 8;

  const xCoreMidMm = 0.5 * (xDiffuserMm + xNgvMm);
  const xFrontBearingMm = xCoreMidMm - 0.5 * params.bearingSpanMm;
  const xRearBearingMm = xCoreMidMm + 0.5 * params.bearingSpanMm;
  const xTunnelStartMm = xFrontBearingMm - bearingWidthMm * 0.6;
  const xTunnelEndMm = xRearBearingMm + bearingWidthMm * 0.6;

  const xShaftStartMm = Math.max(4, xCompStartMm - Math.max(10, params.bladeChordMm * 0.7));
  const xShaftEndMm = Math.min(engineLengthMm - 4, xTurbEndMm + Math.max(10, params.bladeChordMm * 0.7));
  const shaftLengthMm = Math.max(40, xShaftEndMm - xShaftStartMm);

  const casingIdMm = Math.max(20, params.outerDiameterMm - 2 * params.coverThicknessMm);
  const innerLinerIdMm = casingIdMm * 0.48;
  const outerLinerOdMm = casingIdMm * 0.84;
  const tunnelRadialClearanceMm = 0.5 * (innerLinerIdMm - bearingTunnelOdMm);
  const outerAnnulusGapMm = 0.5 * (casingIdMm - outerLinerOdMm);

  const frontBrgMargin =
    xFrontBearingMm - 0.5 * bearingWidthMm - (xCompEndMm + params.bladeChordMm * 0.35);
  const rearBrgMargin =
    xTurbStartMm - params.bladeChordMm * 0.35 - (xRearBearingMm + 0.5 * bearingWidthMm);
  const axialBearingMarginMm = Math.min(frontBrgMargin, rearBrgMargin);

  return {
    engineLengthMm,
    xIntakeStartMm,
    xIntakeEndMm,
    compStageXMm,
    compInterStatorXMm,
    xCompStartMm,
    xCompEndMm,
    xDiffuserMm,
    xCombStartMm,
    xCombEndMm,
    combustorLengthMm,
    xNgvMm,
    turbStageXMm,
    xTurbStartMm,
    xTurbEndMm,
    xNozzleStartMm,
    xNozzleEndMm,
    nozzleLengthMm,
    xFrontBearingMm,
    xRearBearingMm,
    bearingWidthMm,
    bearingOuterDiaMm,
    bearingTunnelOdMm,
    xTunnelStartMm,
    xTunnelEndMm,
    xShaftStartMm,
    xShaftEndMm,
    shaftLengthMm,
    casingIdMm,
    outerLinerOdMm,
    innerLinerIdMm,
    tunnelRadialClearanceMm,
    outerAnnulusGapMm,
    axialBearingMarginMm,
    xFuelManifoldMm,
  };
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function computeJetEngineCycleAndGeometry(
  params: JetEngineDesignParams
): JetEngineCycleSummary {
  const dcM = params.compressorDiameterMm / 1000;
  const dtM = params.turbineDiameterMm / 1000;
  const doM = params.outerDiameterMm / 1000;
  const dnM = params.nozzleExitDiameterMm / 1000;
  const lengthToDiameterRatio = params.engineLengthMm / Math.max(1, params.outerDiameterMm);
  const radialClearanceMm = (params.outerDiameterMm - params.compressorDiameterMm) / 2;

  const omega = (2 * Math.PI * params.designRpm) / 60;
  const tipSpeedMs = omega * (dcM * 0.5);
  const turbTipSpeedMs = omega * (dtM * 0.5);

  // Station 0 -> 1 ambient & intake static thermodynamic state
  const t0 = 288.15;
  const p0 = 101325.0;
  const c1Inlet = 115.0 * (params.designRpm / 117000.0);
  const cp0 = cpAir(t0);
  const gam0 = cp0 / (cp0 - R_AIR);
  const t1Static = Math.max(180, t0 - (c1Inlet * c1Inlet) / (2 * cp0));
  const p1Static = p0 * Math.pow(t1Static / t0, gam0 / (gam0 - 1));
  const a1Static = Math.sqrt(gam0 * R_AIR * t1Static);
  const tipMachNumber = Math.hypot(tipSpeedMs, c1Inlet) / a1Static;

  // Custom blade chord & stagger pitch scaling
  const chordScale = Math.max(0.4, params.bladeChordMm / 14);
  const pitchCos = Math.max(0.55, Math.cos(((params.bladePitchDeg - 38) * Math.PI) / 180));

  // Multi-stage compressor solidity & Lieblein/de Haller diffusion approximation
  const dMeanCompM = dcM * ((1 + params.hubTipRatio) / 2);
  const stageChordFactor = Math.pow(Math.max(1, params.compressorStages), 0.58);
  const compChordM = ((0.24 * dcM) / stageChordFactor) * chordScale;
  const compressorSolidity =
    (params.compressorBladeCount * compChordM * pitchCos) / Math.max(1e-6, Math.PI * dMeanCompM);
  const deHallerRatio = Math.max(
    0.42,
    Math.min(
      0.95,
      0.96 - 0.24 / Math.max(0.35, compressorSolidity) - 0.02 * Math.max(0, tipMachNumber - 1.0)
    )
  );

  // Multi-stage turbine solidity & Zweifel (1945) blade loading coefficient
  const dMeanTurbM = dtM * 0.83;
  const turbStageFactor = Math.pow(Math.max(1, params.turbineStages), 0.24);
  const turbChordM = ((0.145 * dtM) / turbStageFactor) * chordScale;
  const turbineSolidity =
    (params.turbineBladeCount * turbChordM * pitchCos) / Math.max(1e-6, Math.PI * dMeanTurbM);
  const zweifelCoefficient = 1.18 / Math.max(0.25, turbineSolidity);

  const ngvTurbineGcd = gcd(params.turbineNgvCount, params.turbineBladeCount);

  // Tip clearance aerodynamic penalty (AGARD CP-390 / Lakshminarayana)
  const bladeSpanMm = Math.max(4, params.compressorDiameterMm * (1 - params.hubTipRatio) * 0.5);
  const tipClearanceLossPct = 2.1 * (params.tipClearanceMm / bladeSpanMm) * 100;

  // Thermally perfect Brayton cycle (ISA sea level 288.15 K, 101325 Pa, variable cp(T))
  const rho1 = p1Static / (R_AIR * t1Static);
  const annulusAreaM2 =
    (Math.PI / 4) * dcM * dcM * Math.max(0.1, 1 - params.hubTipRatio * params.hubTipRatio);
  const airMassFlowKgS = rho1 * annulusAreaM2 * c1Inlet * 0.68;

  // Compressor stage work with Wiesner slip factor & tip clearance efficiency coupling
  const slipWorkFactor = Math.max(0.7, 1.0 - (0.63 * Math.PI) / Math.max(6, params.compressorBladeCount));
  const etaComp = Math.max(
    0.52,
    Math.min(0.85, 0.78 * (deHallerRatio / 0.76) * (1 - tipClearanceLossPct / 400))
  );
  const dhStage = 0.62 * slipWorkFactor * tipSpeedMs * tipSpeedMs;
  const effStages = 1 + (params.compressorStages - 1) * 0.35;
  const dhComp = dhStage * effStages;
  const compressorExitTempK = tempFromEnthalpy(hAir(t0) + dhComp, 0.0);
  const t03s = tempFromEnthalpy(hAir(t0) + dhComp * etaComp, 0.0);
  const cpCompMean = cpAir(0.5 * (t0 + compressorExitTempK));
  const gamComp = cpCompMean / (cpCompMean - R_AIR);
  const overallPressureRatio = Math.pow(Math.max(1.0001, t03s / t0), gamComp / (gamComp - 1));
  const p03 = p0 * 0.99 * overallPressureRatio;

  // Bearing carrier, shaft tunnel & combustor 1D screening (CORE/core/assembly.py + combustor.py)
  const layout = computeEngineAxialLayoutMm(params);
  const dShaftM = Math.max(0.004, params.shaftDiameterMm / 1000);
  const {
    bearingOuterDiaMm,
    bearingTunnelOdMm,
    tunnelRadialClearanceMm,
    outerAnnulusGapMm,
    axialBearingMarginMm,
  } = layout;
  const idCasing = layout.casingIdMm / 1000;
  const odTunnel = bearingTunnelOdMm / 1000;
  const aAnnulusTotal = (Math.PI / 4) * Math.max(1e-4, idCasing * idCasing - odTunnel * odTunnel);
  const aComb = 0.66 * aAnnulusTotal;
  const dMeanComb = 0.5 * (idCasing + odTunnel);
  const lComb = layout.combustorLengthMm / 1000;
  const rho3Cold = p03 / (R_AIR * compressorExitTempK);
  const vColdLiner = airMassFlowKgS / Math.max(1e-5, rho3Cold * aComb);
  const qRefCold = 0.5 * rho3Cold * vColdLiner * vColdLiner;
  const combustorPressureDropPct = Math.min(
    18.0,
    Math.max(2.5, ((20.0 * qRefCold) / Math.max(1e3, p03)) * 100.0)
  );
  const p04 = p03 * (1 - combustorPressureDropPct / 100.0);
  const lhvJPerKg = 43.15e6;
  const etaCombustor = 0.96;
  let fuelAirRatio = 0.015;
  for (let i = 0; i < 5; i++) {
    const num = Math.max(1e3, hProducts(params.turbineInletTempK, fuelAirRatio) - hAir(compressorExitTempK));
    const den = Math.max(1e6, etaCombustor * lhvJPerKg - hProducts(params.turbineInletTempK, fuelAirRatio));
    fuelAirRatio = Math.max(0.003, Math.min(0.055, num / den));
  }
  const fuelMassKgS = airMassFlowKgS * fuelAirRatio;
  const tBulkComb = 0.5 * (compressorExitTempK + params.turbineInletTempK);
  const rhoBulkComb = p03 / (R_AIR * tBulkComb);
  const combustorRefVelMs = (airMassFlowKgS + fuelMassKgS) / Math.max(1e-5, rhoBulkComb * aComb);
  const combustorResidenceTimeMs = (lComb / Math.max(0.5, combustorRefVelMs)) * 1000.0;
  const combustorLdRatio = lComb / Math.max(0.01, dMeanComb);

  // Vaned diffuser free-vortex leading-edge flow angle alpha3 (CORE/core/diffuser.py)
  const d3Diff = 1.08 * dcM;
  const b2Diff = 0.075 * dcM;
  const ct2Diff = 0.62 * slipWorkFactor * tipSpeedMs;
  const cm2Diff = airMassFlowKgS / Math.max(1e-5, rho3Cold * Math.PI * dcM * b2Diff);
  const ct3Diff = (ct2Diff * dcM) / Math.max(1e-4, d3Diff);
  const cm3Diff = (cm2Diff * dcM) / Math.max(1e-4, d3Diff);
  const diffuserVaneAngleDeg = Math.atan2(ct3Diff, Math.max(1, cm3Diff)) * (180 / Math.PI);

  const fuelFlowMlMin = Math.round((fuelMassKgS / 804.0) * 1e6 * 60.0);
  const fuelAreaM2 = Math.PI * Math.pow(Math.max(1, params.fuelLineDiameterMm) * 0.0005, 2);
  const fuelLineVelocityMs = ((fuelFlowMlMin / 60) * 1e-6) / Math.max(1e-9, fuelAreaM2);
  const injectorPitchMm = (Math.PI * layout.outerLinerOdMm) / Math.max(1, params.fuelInjectorCount);

  // SKF / Palmgren 2-bearing hybrid ceramic friction + turbine disc windage (CORE/core/engine_match.py)
  const dmMm = 0.5 * (params.shaftDiameterMm + bearingOuterDiaMm);
  const m0Bearing = 1.7 * Math.pow(8.0 * params.designRpm, 2 / 3) * Math.pow(dmMm, 3) * 1e-7;
  const m1Bearing = 0.5 * 0.0015 * 45.0 * dmMm;
  const bearingFrictionPowerW = 2.0 * (m0Bearing + m1Bearing) * 1e-3 * omega;
  const rHubTMPre = 0.5 * dtM * 0.56;
  const rhoCavity = 0.5 * rho3Cold;
  const discWindagePowerW =
    2.0 * 0.004 * 0.5 * rhoCavity * Math.pow(omega, 3) * Math.pow(rHubTMPre, 5);
  const pCompW = Math.max(100, airMassFlowKgS * dhComp);
  const etaMech = Math.max(
    0.85,
    Math.min(0.998, pCompW / (pCompW + bearingFrictionPowerW + discWindagePowerW))
  );
  const mechanicalEfficiencyPct = etaMech * 100;

  // Turbine exact shaft work match with coupled mechanical efficiency
  const etaTurb = Math.max(
    0.62,
    Math.min(0.88, 0.84 * (1 - Math.max(0, zweifelCoefficient - 1.08) * 0.35))
  );
  const dhTurb = dhComp / (etaMech * (1 + fuelAirRatio));
  const h04 = hProducts(params.turbineInletTempK, fuelAirRatio);
  const t05K = tempFromEnthalpy(h04 - dhTurb, fuelAirRatio);
  const t05s = tempFromEnthalpy(h04 - dhTurb / etaTurb, fuelAirRatio);
  const cpGas = cpAir(0.5 * (params.turbineInletTempK + t05K)) * (1 + 0.75 * fuelAirRatio);
  const gamGas = cpGas / (cpGas - R_AIR);
  const p05 = p04 * Math.pow(Math.max(0.1, t05s / params.turbineInletTempK), gamGas / (gamGas - 1));
  const egtCelsius = Math.round(t05K - 273.15);

  // Non-isentropic choked / unchoked convergent nozzle expansion (Cv = 0.97, eta_n = Cv^2)
  const nozzlePressureRatio = p05 / p0;
  const nozzleCv = 0.97;
  const etaNoz = nozzleCv * nozzleCv;
  const nprCrit = Math.pow(
    Math.max(1.01, 1 - (gamGas - 1) / (etaNoz * (gamGas + 1))),
    -gamGas / (gamGas - 1)
  );
  const mdotTot = airMassFlowKgS * (1 + fuelAirRatio);
  const a8 = (Math.PI / 4) * dnM * dnM;
  let exhaustVelocityMs: number;
  let rawThrustN: number;
  let p8: number;
  let t8: number;
  const nozzleChoked = nozzlePressureRatio >= nprCrit;
  if (nozzleChoked) {
    p8 = p05 / nprCrit;
    t8 = t05K * (2 / (gamGas + 1));
    exhaustVelocityMs = Math.sqrt(gamGas * R_AIR * t8);
    const rho8 = p8 / (R_AIR * t8);
    const a8Eff = Math.min(a8, mdotTot / Math.max(1e-6, rho8 * exhaustVelocityMs));
    rawThrustN = nozzleCv * (mdotTot * exhaustVelocityMs) + (p8 - p0) * a8Eff;
  } else {
    p8 = p0;
    const t8s = t05K * Math.pow(Math.min(1, p0 / p05), (gamGas - 1) / gamGas);
    t8 = t05K - etaNoz * (t05K - t8s);
    exhaustVelocityMs = Math.sqrt(Math.max(0, 2 * cpGas * (t05K - t8)));
    rawThrustN = mdotTot * exhaustVelocityMs;
  }
  const nozzleMatch = Math.max(0.65, Math.min(1.03, 1 - Math.abs(dnM / Math.max(0.01, dcM) - 0.85) * 0.45));
  const estimatedThrustN = rawThrustN * nozzleMatch;
  const nozzleAreaRatio = Math.pow(params.nozzleExitDiameterMm / Math.max(1, params.compressorDiameterMm), 2);
  const tsfcGKnS = (fuelMassKgS * 1000) / Math.max(0.001, estimatedThrustN / 1000);
  const totalRotatingBlades =
    params.compressorStages * params.compressorBladeCount +
    params.turbineStages * params.turbineBladeCount;

  // Physical rotor mass from component volumes & alloy densities (4140 steel, Al 7075-T6, Inconel 713C)
  const rShaftM = 0.5 * dShaftM;
  const rCompM = 0.5 * dcM;
  const rHubCM = rCompM * params.hubTipRatio;
  const rTurbM = 0.5 * dtM;
  const rHubTM = rTurbM * 0.56;

  const mShaftKg = 7850 * (Math.PI / 4) * dShaftM * dShaftM * (layout.shaftLengthMm / 1000);
  const compWebVol = Math.max(0, Math.PI * (rHubCM * rHubCM - rShaftM * rShaftM) * 0.007);
  const compBladeVol =
    params.compressorBladeCount *
    (params.bladeChordMm / 1000) *
    (params.bladeThicknessMm / 1000) *
    Math.max(0.002, rCompM - rHubCM);
  const mCompKg = params.compressorStages * 2810 * (compWebVol + compBladeVol);
  const turbWebVol = Math.max(0, Math.PI * (rHubTM * rHubTM - rShaftM * rShaftM) * 0.0065);
  const turbBladeVol =
    params.turbineBladeCount *
    ((params.bladeChordMm * 0.85) / 1000) *
    (params.bladeThicknessMm / 1000) *
    Math.max(0.002, rTurbM - rHubTM);
  const mTurbKg = params.turbineStages * 7913 * (turbWebVol + turbBladeVol);
  const rotorMassKg = mShaftKg + mCompKg + mTurbKg;
  const rotorMassG = rotorMassKg * 1000;

  // Euler-Bernoulli 1st shaft bending mode (eigenvalue 3.65 for semi-rigid duplex angular-contact bearing preloaded ends, between pinned-pinned pi and pinned-clamped 3.927)
  const eSteel = 205e9;
  const rhoSteel = 7850;
  const iShaft = (Math.PI / 64) * Math.pow(dShaftM, 4);
  const aShaft = (Math.PI / 4) * Math.pow(dShaftM, 2);
  const lBrgM = Math.max(0.04, params.bearingSpanMm / 1000);
  const shaftBendingCriticalRpm =
    (60 / (2 * Math.PI)) *
    Math.pow(3.65 / lBrgM, 2) *
    Math.sqrt((eSteel * iShaft) / (rhoSteel * aShaft));
  const shaftCriticalRpmRatio = shaftBendingCriticalRpm / Math.max(1000, params.designRpm);

  const kShaft = (48 * eSteel * iShaft) / Math.pow(lBrgM, 3);
  const kEff = 1 / (1 / kShaft + 1 / (2 * 5e7));
  const mEff = mCompKg + mTurbKg + 0.5 * mShaftKg;
  const rotorLumpedCriticalRpm = (60 / (2 * Math.PI)) * Math.sqrt(kEff / Math.max(1e-4, mEff));

  const bearingDnIndex = params.shaftDiameterMm * params.designRpm;
  // Lame thick-wall inner hoop stress
  const rOuterM = doM * 0.5;
  const rInnerM = Math.max(0.005, rOuterM - params.coverThicknessMm / 1000);
  const dPCasing = Math.max(0.1, overallPressureRatio - 1) * p0;
  const casingHoopStressMPa =
    (dPCasing * ((rOuterM * rOuterM + rInnerM * rInnerM) / Math.max(1e-8, rOuterM * rOuterM - rInnerM * rInnerM))) /
    1e6;
  const bladeCentrifugalStressMPa =
    (0.5 * 7913 * turbTipSpeedMs * turbTipSpeedMs * (1 - 0.56 * 0.56)) / 1e6;

  // CORE tip_clearance_hot differential thermal + centrifugal hot clearance
  const tTipMetal = 0.72 * params.turbineInletTempK;
  const tShroud = 0.48 * params.turbineInletTempK;
  const drTh = 13.5e-6 * rTurbM * Math.max(0, tTipMetal - 293.15);
  const drCf = ((1 - 0.29) * 7913 * omega * omega * Math.pow(rHubTM, 3)) / (4 * 175e9);
  const drBlade =
    (7913 * omega * omega * Math.pow(rTurbM - rHubTM, 2) * (2 * rTurbM + rHubTM)) / (6 * 175e9);
  const drShroud =
    14.0e-6 * (rTurbM + params.tipClearanceMm / 1000) * Math.max(0, tShroud - 293.15);
  const thermalExpansionClearanceMm = Math.max(0.02, (drTh + drCf + drBlade - drShroud) * 1000);
  const hotTipClearanceMarginMm = params.tipClearanceMm - thermalExpansionClearanceMm;

  // ISO 21940-11:2016 (ISO 1940-1) Grade G2.5 exact permissible residual unbalance
  const isoBalanceEccentricityUm = (1000 * 2.5) / Math.max(100, omega);
  const isoBalanceMaxUnbalanceGmm = Number((isoBalanceEccentricityUm * rotorMassKg).toFixed(4));
  const isoBalancePerPlaneGmm = Number((isoBalanceMaxUnbalanceGmm * 0.5).toFixed(4));

  // Dynamic ISO 286-2 & ISO 2768-1 Fine tolerances
  const { isoShaftFitCode, isoHousingFitCode } = lookupIso286ShaftFit(
    params.shaftDiameterMm,
    bearingOuterDiaMm
  );
  const isoCasingToleranceMm = lookupIso2768FineMm(params.outerDiameterMm);
  const isoLengthToleranceMm = lookupIso2768FineMm(params.engineLengthMm);

  // RSS CORE / Xiang, Schluter & Duan (2017) & Robinson burst criteria
  const r1s = 0.5 * dcM * 0.667; // KKK KJ-66 inducer/exducer diameter ratio ~ 44/66
  const u1s = omega * r1s;
  const c1 = c1Inlet;
  const t1Ind = Math.max(180, t0 - (c1 * c1) / (2 * cp0));
  const inducerRelMach = Math.hypot(u1s, c1) / Math.sqrt(gam0 * R_AIR * t1Ind);
  const impellerTipSpeedMs = tipSpeedMs;
  const turbineTipSpeedMs = turbTipSpeedMs;
  const turbAnnulusAreaM2 = (Math.PI / 4) * dtM * dtM * (1 - 0.56 * 0.56);
  const turbineAn2 = turbAnnulusAreaM2 * params.designRpm * params.designRpm;
  const sigmaAvgPa =
    (2810 * omega * omega * (rCompM * rCompM + rCompM * rShaftM + rShaftM * rShaftM)) / 3; // 7075-T6 bored disc Robinson avg tangential stress
  const impellerBurstMargin = Math.sqrt((0.85 * 572e6) / Math.max(1e3, sigmaAvgPa));
  // Self-sustaining idle RPM from shaft power balance (P_turb >= P_comp + P_brg + P_wind) & OPR >= 1.12
  let loIdle = 0.22;
  let hiIdle = 0.65;
  const t04Idle = t0 + Math.max(200, params.turbineInletTempK - t0) * 0.69;
  const cpGS = cpAir(0.92 * t04Idle) * 1.01;
  const gamGS = cpGS / (cpGS - R_AIR);
  const p05Min = 1.02 * p0;
  for (let i = 0; i < 20; i++) {
    const mid = 0.5 * (loIdle + hiIdle);
    const rpmS = Math.max(1000, params.designRpm * mid);
    const omS = (2 * Math.PI * rpmS) / 60;
    const uTipS = omS * (dcM * 0.5);
    const c1S = 115.0 * (rpmS / 117000.0);
    const t1S = Math.max(180, t0 - (c1S * c1S) / (2 * cp0));
    const p1S = p0 * Math.pow(t1S / t0, gam0 / (gam0 - 1));
    const rho1S = p1S / (R_AIR * t1S);
    const mdotS = rho1S * annulusAreaM2 * c1S * 0.68;
    const dhCS = 0.62 * slipWorkFactor * uTipS * uTipS * effStages;
    const t03sS = tempFromEnthalpy(hAir(t0) + dhCS * etaComp, 0.0);
    const oprS = Math.pow(Math.max(1.001, t03sS / t0), gamComp / (gamComp - 1));
    const p03S = p0 * 0.99 * oprS;
    const dpFracS = Math.min(0.18, Math.max(0.025, (combustorPressureDropPct / 100) * Math.max(0.25, mid * mid)));
    const p04S = p03S * (1 - dpFracS);
    const m0S = 1.7 * Math.pow(8.0 * rpmS, 2 / 3) * Math.pow(dmMm, 3) * 1e-7;
    const m1S = 0.5 * 0.0015 * 45.0 * params.shaftDiameterMm;
    const pBrgS = 2.0 * (m0S + m1S) * 1e-3 * omS;
    const rhoCavS = 0.5 * (p03S / (R_AIR * Math.max(t0, t03sS)));
    const pWindS = 2.0 * 0.004 * 0.5 * rhoCavS * Math.pow(omS, 3) * Math.pow(rHubTMPre, 5);
    const pReqS = mdotS * dhCS + pBrgS + pWindS;
    const dhTurbAvail =
      p04S > p05Min ? etaTurb * cpGS * t04Idle * (1 - Math.pow(p05Min / p04S, (gamGS - 1) / gamGS)) : 0;
    const pTurbAvail = mdotS * 1.012 * dhTurbAvail;
    if (pTurbAvail >= pReqS && oprS >= 1.12) hiIdle = mid;
    else loIdle = mid;
  }
  const idleSpoolFraction = Number(hiIdle.toFixed(4));
  const selfSustainingIdleRpm = Math.round(params.designRpm * idleSpoolFraction);

  // Published KJ-66 values from GTBA, Xiang et al. (2017), and U. Sydney / Mentor CFD.
  // Note per Rensselaer CORE kj66_baseline.yaml: multiple independent sources do NOT fully close as a single self-consistent cycle.
  const kj66Benchmark: Kj66BenchmarkData = {
    thrustN: 75.0,
    rpm: 117000,
    mdotKgS: 0.23,
    pr: 1.96,
    etaC: 0.55,
    t04K: 983,
    egtK: 843,
    dP34: 0.12,
  };

  const stations: BraytonStationState[] = [
    { code: '0', name: 'Ambient (ISA)', tempK: t0, pressureKPa: p0 / 1000, velocityMs: 0 },
    { code: '1', name: 'Intake Lip', tempK: t1Static, pressureKPa: p1Static / 1000, velocityMs: c1Inlet },
    { code: '2', name: 'Compressor Face', tempK: t0, pressureKPa: (p0 * 0.99) / 1000, velocityMs: c1Inlet },
    { code: '3', name: 'Compressor Exit', tempK: compressorExitTempK, pressureKPa: p03 / 1000, velocityMs: cm3Diff },
    { code: '4', name: 'Combustor Exit (TIT)', tempK: params.turbineInletTempK, pressureKPa: p04 / 1000, velocityMs: combustorRefVelMs },
    { code: '5', name: 'Turbine Exit (EGT)', tempK: t05K, pressureKPa: p05 / 1000, velocityMs: Math.min(exhaustVelocityMs * 0.6, 220) },
    { code: '8', name: 'Nozzle Exit', tempK: t8, pressureKPa: p8 / 1000, velocityMs: exhaustVelocityMs },
  ];

  return {
    lengthToDiameterRatio,
    tipSpeedMs,
    tipMachNumber,
    inducerRelMach,
    impellerTipSpeedMs,
    turbineTipSpeedMs,
    turbineAn2,
    impellerBurstMargin,
    kj66Benchmark,
    compressorSolidity,
    deHallerRatio,
    turbineSolidity,
    zweifelCoefficient,
    ngvTurbineGcd,
    overallPressureRatio,
    airMassFlowKgS,
    estimatedThrustN,
    nozzleAreaRatio,
    radialClearanceMm,
    compressorExitTempK,
    egtCelsius,
    fuelFlowMlMin,
    fuelLineVelocityMs,
    injectorPitchMm,
    totalRotatingBlades,
    shaftCriticalRpmRatio,
    bearingDnIndex,
    casingHoopStressMPa,
    bladeCentrifugalStressMPa,
    thermalExpansionClearanceMm,
    hotTipClearanceMarginMm,
    tipClearanceLossPct,
    rotorMassG,
    isoBalanceEccentricityUm,
    isoBalanceMaxUnbalanceGmm,
    isoBalancePerPlaneGmm,
    isoShaftFitCode,
    isoHousingFitCode,
    isoCasingToleranceMm,
    isoLengthToleranceMm,
    fuelAirRatio,
    exhaustVelocityMs,
    nozzlePressureRatio,
    nozzleChoked,
    tsfcGKnS,
    rotorLumpedCriticalRpm,
    combustorResidenceTimeMs,
    combustorPressureDropPct,
    combustorLdRatio,
    combustorRefVelMs,
    diffuserVaneAngleDeg,
    bearingOuterDiaMm,
    bearingTunnelOdMm,
    tunnelRadialClearanceMm,
    outerAnnulusGapMm,
    axialBearingMarginMm,
    bearingFrictionPowerW,
    discWindagePowerW,
    mechanicalEfficiencyPct,
    idleSpoolFraction,
    selfSustainingIdleRpm,
    layout,
    stations,
  };
}

/**
 * Maps ECU throttle percentage (0..100%) to physical spool fraction (idleSpoolFraction..1.0)
 * so 0% throttle corresponds to self-sustaining idle RPM rather than non-physical sub-idle crank.
 */
export function throttlePctToSpoolFraction(
  throttlePct: number,
  idleSpoolFraction: number
): number {
  const t = Math.max(0, Math.min(1, throttlePct / 100));
  const idle = Math.max(0.2, Math.min(0.7, idleSpoolFraction));
  return idle + (1 - idle) * t;
}

/**
 * Off-design steady/spool operating-point solver grounded in Saravanamuttoo Ch. 8,
 * Mattingly Ch. 8, and Rensselaer CORE (engine_match.py / RPM_Sweep_OffDesign.py).
 * At spoolFraction = 1.0, reproduces computeJetEngineCycleAndGeometry(params) identically.
 */
export function computeJetEngineOperatingPoint(
  params: JetEngineDesignParams,
  spoolFraction: number
): JetEngineCycleSummary {
  const s = Math.max(0, Math.min(1.15, spoolFraction));
  if (Math.abs(s - 1.0) < 1e-4) {
    return computeJetEngineCycleAndGeometry(params);
  }

  const designBase = computeJetEngineCycleAndGeometry(params);
  const idleS = designBase.idleSpoolFraction;

  if (s <= 0.005) {
    return {
      ...designBase,
      tipSpeedMs: 0,
      tipMachNumber: 0,
      inducerRelMach: 0,
      impellerTipSpeedMs: 0,
      turbineTipSpeedMs: 0,
      turbineAn2: 0,
      impellerBurstMargin: 99,
      overallPressureRatio: 1.0,
      airMassFlowKgS: 0,
      estimatedThrustN: 0,
      compressorExitTempK: 288.15,
      egtCelsius: 15,
      fuelFlowMlMin: 0,
      fuelLineVelocityMs: 0,
      fuelAirRatio: 0,
      exhaustVelocityMs: 0,
      nozzlePressureRatio: 1.0,
      nozzleChoked: false,
      tsfcGKnS: 0,
      bearingDnIndex: 0,
      casingHoopStressMPa: 0,
      bladeCentrifugalStressMPa: 0,
      bearingFrictionPowerW: 0,
      discWindagePowerW: 0,
      mechanicalEfficiencyPct: 100,
      combustorPressureDropPct: 0,
      combustorRefVelMs: 0,
      combustorResidenceTimeMs: 0,
      stations: designBase.stations.map((st) => ({
        ...st,
        tempK: 288.15,
        pressureKPa: 101.325,
        velocityMs: 0,
      })),
    };
  }

  const t0 = 288.15;
  const tempFrac =
    s >= idleS
      ? 0.69 + 0.31 * Math.pow((s - idleS) / Math.max(0.05, 1 - idleS), 1.35)
      : (s / Math.max(0.05, idleS)) * 0.69;
  const liveRpm = Math.max(1000, params.designRpm * s);
  const liveT04 = t0 + Math.max(0, params.turbineInletTempK - t0) * tempFrac;

  const raw = computeJetEngineCycleAndGeometry({
    ...params,
    designRpm: liveRpm,
    turbineInletTempK: liveT04,
  });

  const deHallerRatio = Math.max(
    0.42,
    Math.min(0.95, raw.deHallerRatio - 0.055 * (1 - s) * (1 - s))
  );
  const zweifelCoefficient = Number(
    (raw.zweifelCoefficient * Math.max(0.78, Math.min(1.35, Math.pow(Math.max(0.2, s), -0.18)))).toFixed(4)
  );

  return {
    ...raw,
    idleSpoolFraction: designBase.idleSpoolFraction,
    selfSustainingIdleRpm: designBase.selfSustainingIdleRpm,
    isoBalanceMaxUnbalanceGmm: designBase.isoBalanceMaxUnbalanceGmm,
    isoBalancePerPlaneGmm: designBase.isoBalancePerPlaneGmm,
    deHallerRatio,
    zweifelCoefficient,
  };
}

function checkRange(opts: {
  key: string;
  label: string;
  value: number;
  unit: string;
  optMin: number;
  optMax: number;
  critMin?: number;
  critMax?: number;
  lowMsg: string;
  overMsg: string;
  critLowMsg?: string;
  critHighMsg?: string;
  reference: string;
}): ParameterHealthCheck {
  const rec = `${opts.optMin} to ${opts.optMax} ${opts.unit}`.trim();
  if (opts.critMin !== undefined && opts.value < opts.critMin) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'critical',
      badgeText: 'CRITICAL LOW',
      reason: opts.critLowMsg ?? opts.lowMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  if (opts.critMax !== undefined && opts.value > opts.critMax) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'critical',
      badgeText: 'CRITICAL OVER',
      reason: opts.critHighMsg ?? opts.overMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  if (opts.value < opts.optMin) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'low',
      badgeText: 'UNDER',
      reason: opts.lowMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  if (opts.value > opts.optMax) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'over',
      badgeText: 'OVER',
      reason: opts.overMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  return {
    key: opts.key,
    label: opts.label,
    status: 'optimal',
    badgeText: 'OPTIMAL',
    reason: `Within scientific envelope (${rec}).`,
    recommendedRange: rec,
    reference: opts.reference,
  };
}

export function evaluateJetEngineHealth(
  params: JetEngineDesignParams,
  lang: AppLanguage = 'en'
): SystemDesignHealth {
  const calc = computeJetEngineCycleAndGeometry(params);
  const fields: Record<string, ParameterHealthCheck> = {};

  fields.outerDiameterMm = checkRange({
    key: 'outerDiameterMm',
    label: 'Outer Casing Diameter',
    value: params.outerDiameterMm,
    unit: 'mm',
    optMin: Math.max(85, Math.round(params.compressorDiameterMm * 1.45)),
    optMax: Math.round(params.compressorDiameterMm * 1.95),
    critMin: params.compressorDiameterMm + 12,
    critMax: 260,
    lowMsg: 'Tight casing annulus restricts diffuser and cooling airflow passage.',
    overMsg: 'Oversized outer casing adds unnecessary frontal drag.',
    critLowMsg: 'Outer casing collides with compressor rotor tip diameter.',
    reference: 'KJ-66 Micro-Turbojet Geometry (D_outer = 110 mm, D_comp = 66 mm)',
  });

  fields.engineLengthMm = checkRange({
    key: 'engineLengthMm',
    label: 'Engine Length',
    value: params.engineLengthMm,
    unit: 'mm',
    optMin: Math.round(params.outerDiameterMm * 1.9),
    optMax: Math.round(params.outerDiameterMm * 2.8),
    critMin: Math.round(params.outerDiameterMm * 1.35),
    critMax: 520,
    lowMsg: 'Short core length limits diffuser recovery and turbine shaft stability.',
    overMsg: 'Long shaft span lowers critical bending frequency (whirl risk).',
    critLowMsg: 'Engine too short to house compressor, thermal core, and turbine stages.',
    reference: 'Gas Turbine L/D Aspect Ratio (2.0 to 2.6)',
  });

  fields.compressorDiameterMm = checkRange({
    key: 'compressorDiameterMm',
    label: 'Compressor Tip Diameter',
    value: params.compressorDiameterMm,
    unit: 'mm',
    optMin: 52,
    optMax: Math.min(130, Math.round(params.outerDiameterMm * 0.72)),
    critMin: 36,
    critMax: params.outerDiameterMm - 12,
    lowMsg: 'Small rotor diameter reduces mass flow and pressure ratio.',
    overMsg: 'Large rotor raises tip Mach speed and leaves minimal outer shroud clearance.',
    critHighMsg: 'Compressor rotor exceeds outer casing inner bore.',
    reference: 'KJ-66 Impeller Benchmark (66 mm) / Tip Speed Limit',
  });

  fields.hubTipRatio = checkRange({
    key: 'hubTipRatio',
    label: 'Inlet Hub-to-Tip Ratio',
    value: params.hubTipRatio,
    unit: '-',
    optMin: 0.35,
    optMax: 0.55,
    critMin: 0.25,
    critMax: 0.75,
    lowMsg: 'Low hub-to-tip ratio (< 0.35) causes severe root-to-tip work gradient and hub-corner stall.',
    overMsg: 'High hub-to-tip ratio (> 0.55) chokes inlet annulus area and reduces mass flow.',
    critLowMsg: 'Hub radius structurally too small for main shaft nut and root centrifugal stress.',
    reference: 'Saravanamuttoo Gas Turbine Theory (Inlet r_h/r_t = 0.38 to 0.52)',
  });

  const compStageScale = Math.pow(Math.max(1, params.compressorStages), 0.58);
  const turbStageScale = Math.pow(Math.max(1, params.turbineStages), 0.24);
  const minOptCompBlades = Math.max(
    10,
    Math.round(
      11 * compStageScale * (params.compressorDiameterMm / 66) * (0.71 / ((1 + params.hubTipRatio) / 2))
    )
  );
  const maxOptCompBlades = Math.min(
    46,
    Math.round(18 * compStageScale * (params.compressorDiameterMm / 66))
  );

  fields.compressorBladeCount = checkRange({
    key: 'compressorBladeCount',
    label: 'Compressor Blade Count',
    value: params.compressorBladeCount,
    unit: 'blades',
    optMin: minOptCompBlades,
    optMax: maxOptCompBlades,
    critMin: 7,
    critMax: 48,
    lowMsg: 'Too few blades for stage count lowers solidity, risking Lieblein / de Haller suction-side separation.',
    overMsg: 'Excessive blade count increases inlet blockage and viscous wetted friction.',
    critLowMsg: 'Insufficient blade solidity (W2/W1 < 0.72) triggers compressor stall/surge.',
    reference: 'KJ-66 / Axial Multi-Stage Solidity & Lieblein NACA Diffusion Factor',
  });

  fields.compressorStages = checkRange({
    key: 'compressorStages',
    label: 'Compressor Stages',
    value: params.compressorStages,
    unit: 'stages',
    optMin: 1,
    optMax: 4,
    critMin: 1,
    critMax: 6,
    lowMsg: 'Minimum 1 compressor stage required.',
    overMsg: 'More than 4 stages increases shaft overhang and axial thrust load.',
    reference: 'Saravanamuttoo Multi-Stage Compressor Sizing (1 to 4 stages)',
  });

  fields.diffuserVaneCount = checkRange({
    key: 'diffuserVaneCount',
    label: 'Diffuser Vane Count',
    value: params.diffuserVaneCount,
    unit: 'vanes',
    optMin: 11,
    optMax: 31,
    critMin: 7,
    critMax: 40,
    lowMsg: 'Wide vane spacing causes diffuser passage stall and poor pressure recovery.',
    overMsg: 'Dense diffuser vanes raise throat blockage and frictional pressure loss.',
    reference: 'Proc. IMechE Part G Diffuser Vanes (11 to 31 vanes)',
  });

  fields.turbineNgvCount = checkRange({
    key: 'turbineNgvCount',
    label: 'Turbine NGV Count',
    value: params.turbineNgvCount,
    unit: 'vanes',
    optMin: 15,
    optMax: 24,
    critMin: 10,
    critMax: 38,
    lowMsg: 'Too few NGV vanes fail to turn gas cleanly onto turbine rotor incidence.',
    overMsg: 'High NGV count increases trailing-edge wake loss and thermal surface area.',
    reference: 'KJ-66 / Axial Turbine Nozzle Guide Vane Ring (15 to 24 vanes)',
  });

  const minOptTurbBlades = Math.round(20 * turbStageScale);
  const maxOptTurbBlades = Math.round(30 * turbStageScale);
  fields.turbineBladeCount = checkRange({
    key: 'turbineBladeCount',
    label: 'Turbine Rotor Blade Count',
    value: params.turbineBladeCount,
    unit: 'blades',
    optMin: minOptTurbBlades,
    optMax: maxOptTurbBlades,
    critMin: 14,
    critMax: 54,
    lowMsg: 'Low turbine blade count pushes Zweifel loading > 1.08 (risks flow separation).',
    overMsg: 'Excessive blade count increases disc rim centrifugal stress and profile drag.',
    critLowMsg: 'Severe Zweifel overloading (> 1.35): turbine efficiency collapses.',
    reference: 'Zweifel (1945) Optimal Loading (0.80 <= psi_Z <= 1.08)',
  });

  fields.turbineStages = checkRange({
    key: 'turbineStages',
    label: 'Turbine Stages',
    value: params.turbineStages,
    unit: 'stages',
    optMin: 1,
    optMax: 3,
    critMin: 1,
    critMax: 4,
    lowMsg: 'Minimum 1 turbine stage required to drive compressor.',
    overMsg: 'Excessive turbine stages increase rear overhung rotor mass.',
    reference: 'Gas Turbine Work-Matching Stage Count (1 to 3 stages)',
  });

  fields.fuelInjectorCount = checkRange({
    key: 'fuelInjectorCount',
    label: 'Fuel Ring Injector Ports',
    value: params.fuelInjectorCount,
    unit: 'ports',
    optMin: 6,
    optMax: 12,
    critMin: 3,
    critMax: 16,
    lowMsg: 'Wide circumferential injector pitch creates hot-streaks and uneven turbine EGT pattern factor.',
    overMsg: 'Too many small injector orifices increase metering clogging risk at low throttle.',
    reference: 'Lefebvre & Ballal Gas Turbine Combustion Ch. 10 (Circumferential Injector Pitch)',
  });

  fields.fuelLineDiameterMm = checkRange({
    key: 'fuelLineDiameterMm',
    label: 'Fuel Supply Line Diameter',
    value: params.fuelLineDiameterMm,
    unit: 'mm',
    optMin: 3,
    optMax: 6,
    critMin: 2,
    critMax: 10,
    lowMsg: 'Narrow feed tube increases Darcy-Weisbach pressure drop and pump cavitation risk.',
    overMsg: 'Oversized fuel line increases dead volume lag during rapid throttle transients.',
    reference: 'Fuel Manifold Feed Velocity & Pressure Drop Envelope (3 to 6 mm)',
  });

  fields.coverThicknessMm = checkRange({
    key: 'coverThicknessMm',
    label: 'Cover Wall Thickness',
    value: params.coverThicknessMm,
    unit: 'mm',
    optMin: 1.2,
    optMax: 4.5,
    critMin: 0.8,
    critMax: 8.0,
    lowMsg: 'Thin casing wall elevates hoop stress and risks thermal distortion under OPR.',
    overMsg: 'Heavy casing wall adds unnecessary engine deadweight.',
    critLowMsg: 'Casing wall thickness violates thin-wall pressure vessel safety margin.',
    reference: 'Shigley Thin-Wall Pressure Vessel Hoop Stress (t >= 1.2 mm)',
  });

  fields.intakeLengthMm = checkRange({
    key: 'intakeLengthMm',
    label: 'Intake Bellmouth Length',
    value: params.intakeLengthMm,
    unit: 'mm',
    optMin: 30,
    optMax: 75,
    critMin: 20,
    critMax: 120,
    lowMsg: 'Short bellmouth increases inlet lip flow separation distortion at high mass flow.',
    overMsg: 'Excessive intake shroud adds boundary-layer friction loss.',
    reference: 'KJ-66 / Inlet Bellmouth Lip Radius & Distortion Envelope',
  });

  fields.shaftDiameterMm = checkRange({
    key: 'shaftDiameterMm',
    label: 'Main Shaft Diameter',
    value: params.shaftDiameterMm,
    unit: 'mm',
    optMin: Math.max(8, Math.round(params.bearingSpanMm * 0.085)),
    optMax: 20,
    critMin: 6,
    critMax: 28,
    lowMsg: 'Slender shaft lowers 1st bending critical speed (whirl risk near max RPM).',
    overMsg: 'Oversized shaft raises hybrid bearing DN index and centrifugal cage loads.',
    critLowMsg: 'Shaft stiffness insufficient for high-RPM rotor dynamics.',
    reference: 'Rao Rotor Dynamics (Rayleigh-Dunkerley Critical Speed & Harris Bearing DN)',
  });

  fields.bearingSpanMm = checkRange({
    key: 'bearingSpanMm',
    label: 'Bearing Support Span',
    value: params.bearingSpanMm,
    unit: 'mm',
    optMin: Math.round(params.engineLengthMm * 0.34),
    optMax: Math.round(params.engineLengthMm * 0.62),
    critMin: 60,
    critMax: Math.min(200, Math.max(80, params.engineLengthMm - 30)),
    lowMsg: 'Short bearing span reduces bending lever arm resistance to rotor unbalance.',
    overMsg: 'Long bearing span sharply drops 1st critical whirl frequency (N_crit ~ 1/L^1.5).',
    reference: 'Rao Rotor Dynamics Bearing Span & Overhung Moment Spacing',
  });

  fields.turbineDiameterMm = checkRange({
    key: 'turbineDiameterMm',
    label: 'Turbine Rotor Tip Diameter',
    value: params.turbineDiameterMm,
    unit: 'mm',
    optMin: Math.max(46, Math.round(params.compressorDiameterMm * 0.84)),
    optMax: Math.min(130, Math.round(params.outerDiameterMm * 0.72)),
    critMin: 36,
    critMax: params.outerDiameterMm - 10,
    lowMsg: 'Small turbine tip diameter limits expansion work capacity to drive compressor.',
    overMsg: 'Large turbine rotor increases blade root centrifugal stress and shroud clearance tightness.',
    critHighMsg: 'Turbine rotor tip interferes with outer casing wall.',
    reference: 'Saravanamuttoo Work-Matching & Centrifugal Stress Scaling',
  });

  fields.bladeChordMm = checkRange({
    key: 'bladeChordMm',
    label: 'Blade Chord Width',
    value: params.bladeChordMm,
    unit: 'mm',
    optMin: 10,
    optMax: 22,
    critMin: 6,
    critMax: 34,
    lowMsg: 'Narrow blade chord lowers solidity and Reynolds number (risks flow separation).',
    overMsg: 'Wide axial chord increases stage length and profile wetted drag.',
    reference: 'Lieblein NACA Blade Chord Solidity & Re >= 1e5 Margin',
  });

  fields.bladeThicknessMm = checkRange({
    key: 'bladeThicknessMm',
    label: 'Blade Airfoil Thickness',
    value: params.bladeThicknessMm,
    unit: 'mm',
    optMin: 1.2,
    optMax: 3.0,
    critMin: 0.8,
    critMax: 5.0,
    lowMsg: 'Thin airfoil edge weakens centrifugal bending and foreign-object damage tolerance.',
    overMsg: 'Thick blade profile raises trailing-edge blockage and wake mixing loss.',
    reference: 'NACA 65-Series Max Thickness Ratio (8% to 15% chord)',
  });

  fields.bladePitchDeg = checkRange({
    key: 'bladePitchDeg',
    label: 'Blade Pitch / Stagger Angle',
    value: params.bladePitchDeg,
    unit: 'deg',
    optMin: 28,
    optMax: 48,
    critMin: 18,
    critMax: 65,
    lowMsg: 'Shallow pitch angle narrows choke margin and increases incidence at design speed.',
    overMsg: 'Steep stagger angle reduces effective blade solidity and work deflection.',
    reference: 'Saravanamuttoo Ch. 5 Mean-Line Velocity Triangles (30 to 46 deg)',
  });

  const optTipMin = Number(Math.max(0.2, calc.thermalExpansionClearanceMm + 0.08).toFixed(2));
  const critTipMin = Number(Math.max(0.08, calc.thermalExpansionClearanceMm + 0.02).toFixed(2));
  fields.tipClearanceMm = checkRange({
    key: 'tipClearanceMm',
    label: 'Radial Blade Tip Clearance (ISO)',
    value: params.tipClearanceMm,
    unit: 'mm',
    optMin: optTipMin,
    optMax: 0.85,
    critMin: critTipMin,
    critMax: 2.0,
    lowMsg: 'Clearance tightly approaches hot thermal growth margin (risk of shroud rub at T04).',
    overMsg: 'Large radial tip gap elevates leakage loss (~' + calc.tipClearanceLossPct.toFixed(1) + '% stage loss).',
    critLowMsg: 'Blade tips risk hard thermal rub against outer shroud at operating temperature.',
    reference: 'API 617 / AGARD CP-390 Radial Tip Clearance & Thermal Growth',
  });

  fields.nozzleExitDiameterMm = checkRange({
    key: 'nozzleExitDiameterMm',
    label: 'Nozzle Exit Diameter',
    value: params.nozzleExitDiameterMm,
    unit: 'mm',
    optMin: Math.round(params.compressorDiameterMm * 0.72),
    optMax: Math.round(params.compressorDiameterMm * 0.98),
    critMin: Math.round(params.compressorDiameterMm * 0.5),
    critMax: params.outerDiameterMm - 6,
    lowMsg: 'Undersized nozzle chokes back-pressure, raising EGT and risk of compressor surge.',
    overMsg: 'Oversized nozzle drops exhaust jet velocity and specific thrust.',
    critLowMsg: 'Severe nozzle restriction risks over-temperature and surge.',
    critHighMsg: 'Nozzle diameter exceeds outer engine casing diameter.',
    reference: 'Convergent Nozzle Throat Sizing (A_nozzle / A_comp)',
  });

  fields.designRpm = checkRange({
    key: 'designRpm',
    label: 'Design Max Speed',
    value: params.designRpm,
    unit: 'RPM',
    optMin: 80000,
    optMax: 135000,
    critMin: 35000,
    critMax: 165000,
    lowMsg: 'Low shaft speed limits pressure ratio and thrust.',
    overMsg: 'High RPM pushes transonic tip Mach and blade root centrifugal stress.',
    critHighMsg: 'Exceeds safe tip Mach and bearing DN limit.',
    reference: 'KJ-66 Nominal Max Speed (117,000 RPM) & Tip Mach Limits',
  });

  fields.turbineInletTempK = checkRange({
    key: 'turbineInletTempK',
    label: 'Turbine Inlet Temp (T04)',
    value: params.turbineInletTempK,
    unit: 'K',
    optMin: 980,
    optMax: 1200,
    critMin: 820,
    critMax: 1380,
    lowMsg: 'Low T04 limits available turbine expansion work and net thrust.',
    overMsg: 'Elevated T04 reduces creep life of nickel superalloy turbine blades.',
    critHighMsg: 'Exceeds uncooled superalloy thermal creep limit (~1350 K).',
    reference: 'Mattingly Elements of Gas Turbine Propulsion (Uncooled Alloy Limit)',
  });

  // Coupled Scientific Criterion Checks
  const systemChecks: ParameterHealthCheck[] = [
    checkRange({
      key: 'eng_de_haller',
      label: 'de Haller Diffusion (W2/W1)',
      value: Number(calc.deHallerRatio.toFixed(3)),
      unit: '',
      optMin: 0.72,
      optMax: 0.88,
      critMin: 0.65,
      critMax: 0.96,
      lowMsg: 'de Haller ratio < 0.72: adverse pressure gradient risks compressor blade stall.',
      overMsg: 'Very light stage loading (< 12% diffusion): inefficient under-loaded stage.',
      critLowMsg: 'Severe de Haller stall violation (W2/W1 < 0.65).',
      reference: 'Saravanamuttoo Gas Turbine Theory (de Haller >= 0.72)',
    }),
    checkRange({
      key: 'eng_zweifel',
      label: 'Zweifel Blade Loading (psi_Z)',
      value: Number(calc.zweifelCoefficient.toFixed(3)),
      unit: '',
      optMin: 0.78,
      optMax: 1.08,
      critMin: 0.55,
      critMax: 1.35,
      lowMsg: 'Low Zweifel loading (< 0.78): excess blade count adds profile friction drag.',
      overMsg: 'High Zweifel loading (> 1.08): risk of turbine suction-surface separation.',
      critHighMsg: 'Critical Zweifel overload (> 1.35): add turbine blades or chord.',
      reference: 'O. Zweifel (1945) Brown Boveri Review (Optimum 0.8 to 1.0)',
    }),
    checkRange({
      key: 'eng_tip_mach',
      label: 'Compressor Tip Mach',
      value: Number(calc.tipMachNumber.toFixed(2)),
      unit: 'M',
      optMin: 0.65,
      optMax: 1.35,
      critMin: 0.3,
      critMax: 1.5,
      lowMsg: 'Subsonic tip speed limits single-stage pressure ratio.',
      overMsg: 'Strong transonic tip shock waves (> M 1.35) elevate shock losses.',
      critHighMsg: 'Exceeds transonic rotor tip limit (M 1.50).',
      reference: 'NASA Transonic Compressor Limits (M_tip <= 1.35-1.50)',
    }),
    {
      key: 'eng_resonance',
      label: 'NGV / Rotor Resonance (GCD)',
      status: calc.ngvTurbineGcd <= 2 ? 'optimal' : calc.ngvTurbineGcd <= 4 ? 'over' : 'critical',
      badgeText: calc.ngvTurbineGcd <= 2 ? 'OPTIMAL' : calc.ngvTurbineGcd <= 4 ? 'HARMONIC' : 'RESONANCE',
      reason:
        calc.ngvTurbineGcd <= 2
          ? `Prime-balanced vane/blade ratio gcd(${params.turbineNgvCount}, ${params.turbineBladeCount}) = ${calc.ngvTurbineGcd} avoids synchronous excitation.`
          : `Common factor gcd(${params.turbineNgvCount}, ${params.turbineBladeCount}) = ${calc.ngvTurbineGcd} increases synchronous acoustic & HCF blade vibration.`,
      recommendedRange: 'gcd(V_ngv, Z_t) <= 2',
      reference: 'Tyler-Sofrin / Campbell Rotor-Stator Excitation Criterion',
    },
    checkRange({
      key: 'eng_shaft_whirl',
      label: 'Shaft Whirl Margin (N_crit / N)',
      value: Number(calc.shaftCriticalRpmRatio.toFixed(2)),
      unit: 'x',
      optMin: 1.25,
      optMax: 4.0,
      critMin: 1.0,
      critMax: 8.0,
      lowMsg: 'Operating RPM approaches 1st shaft bending critical speed (< 1.25x margin).',
      overMsg: 'Rigid overspecified shaft.',
      critLowMsg: 'Resonant shaft whirl crossing (N_crit <= design RPM): increase shaft diameter or shorten bearing span.',
      reference: 'Rao Rotor Dynamics Rayleigh-Dunkerley Critical Speed (>= 1.25x Margin)',
    }),
    checkRange({
      key: 'eng_inducer_mach',
      label: 'Inducer Shroud Relative Mach (M1s,rel)',
      value: Number(calc.inducerRelMach.toFixed(3)),
      unit: 'M',
      optMin: 0.4,
      optMax: 0.9,
      critMin: 0.2,
      critMax: 1.0,
      lowMsg: 'Low inducer relative Mach reduces stage pressure rise per spool.',
      overMsg: 'Inducer shroud shock onset (> M 0.90) degrades compressor adiabatic efficiency.',
      critHighMsg: 'Severe inducer shroud choking/shock (> M 1.00): lower RPM or reduce inducer tip radius.',
      reference: 'RSS CORE limits.yaml M1s_rel <= 0.90 / Xiang et al. 2017',
    }),
    checkRange({
      key: 'eng_impeller_tip_speed',
      label: 'Impeller Tip Speed (U2)',
      value: Number(calc.impellerTipSpeedMs.toFixed(1)),
      unit: 'm/s',
      optMin: 250,
      optMax: 520,
      critMin: 150,
      critMax: 560,
      lowMsg: 'Low impeller peripheral speed limits centrifugal pressure ratio.',
      overMsg: 'Impeller tip speed exceeds 7075-T6 aluminum fatigue limit (520 m/s): requires titanium alloy.',
      critHighMsg: 'Critical impeller over-speed (> 560 m/s) risks disc burst failure.',
      reference: 'RSS CORE U2_max 520 m/s (7075-T6)',
    }),
    checkRange({
      key: 'eng_turbine_tip_speed',
      label: 'Turbine Tip Speed (U_tip)',
      value: Number(calc.turbineTipSpeedMs.toFixed(1)),
      unit: 'm/s',
      optMin: 200,
      optMax: 450,
      critMin: 120,
      critMax: 500,
      lowMsg: 'Low turbine pitchline velocity increases aerodynamic stage work coefficient.',
      overMsg: 'Turbine tip speed exceeds Inconel 713C continuous thermal creep envelope (450 m/s).',
      critHighMsg: 'Critical turbine rotor tip speed (> 500 m/s): risk of hot creep rupture.',
      reference: 'RSS CORE tip_speed_turb_max 450 m/s (Inconel 713C)',
    }),
    checkRange({
      key: 'eng_an2',
      label: 'Turbine Centrifugal Index (AN^2)',
      value: Number((calc.turbineAn2 / 1e7).toFixed(2)),
      unit: 'e7 m2rpm2',
      optMin: 0.3,
      optMax: 5.0,
      critMin: 0.1,
      critMax: 6.0,
      lowMsg: 'Conservative centrifugal blade root stress index.',
      overMsg: 'Elevated AN^2 centrifugal loading demands certified nickel superalloy casting.',
      critHighMsg: 'AN^2 exceeds uncooled superalloy limit (6.0e7 m2*rpm2).',
      reference: 'RSS CORE AN2_max 6.0e7 (Saravanamuttoo)',
    }),
    checkRange({
      key: 'eng_burst_margin',
      label: 'Impeller Burst Margin (Robinson)',
      value: Number(calc.impellerBurstMargin.toFixed(2)),
      unit: 'x',
      optMin: 1.5,
      optMax: 4.0,
      critMin: 1.2,
      critMax: 8.0,
      lowMsg: 'Burst speed margin below 1.50x standard for uncontained micro-turbojet rotor.',
      overMsg: 'Overspecified heavy impeller disc.',
      critLowMsg: 'Unsafe rotor burst margin (< 1.20x design speed): lower RPM or diameter immediately.',
      reference: 'RSS CORE burst_margin_min 1.50 / Robinson criterion',
    }),
    checkRange({
      key: 'eng_combustor_tau',
      label: 'Combustor Residence Time (tau_res)',
      value: Number(calc.combustorResidenceTimeMs.toFixed(2)),
      unit: 'ms',
      optMin: 1.8,
      optMax: 8.0,
      critMin: 1.2,
      critMax: 15.0,
      lowMsg: 'Short combustor residence time (< 1.8 ms) risks incomplete vaporization and lean blowout.',
      overMsg: 'Excessive combustor volume adds skin friction and thermal mass.',
      critLowMsg: 'Residence time below 1.2 ms floor: risk of flameout or high unburned fuel.',
      reference: 'CORE/core/combustor.py & limits.yaml tau_res_min >= 1.2 ms',
    }),
    checkRange({
      key: 'eng_combustor_ld',
      label: 'Combustor Annular L/D',
      value: Number(calc.combustorLdRatio.toFixed(2)),
      unit: '',
      optMin: 0.7,
      optMax: 2.0,
      critMin: 0.45,
      critMax: 2.8,
      lowMsg: 'Very short combustor L/D (< 0.70) limits dilution mixing before NGV.',
      overMsg: 'Reverse-flow combustor L/D > 2.00 increases pressure loss and shaft length.',
      critLowMsg: 'Combustor L/D below minimum mixing envelope.',
      reference: 'CORE/core/combustor.py PATCH P9 (0.70 <= L/D <= 2.00)',
    }),
    checkRange({
      key: 'eng_tunnel_clearance',
      label: 'Bearing Tunnel / Inner Liner Clearance',
      value: Number(calc.tunnelRadialClearanceMm.toFixed(2)),
      unit: 'mm',
      optMin: 3.0,
      optMax: 25.0,
      critMin: 1.0,
      critMax: 45.0,
      lowMsg: 'Tight radial clearance (< 3.0 mm) between bearing tunnel OD and combustor inner liner.',
      overMsg: 'Oversized radial gap reduces combustor annulus flow area.',
      critLowMsg: 'Bearing tunnel interferes with combustor inner liner (< 1.0 mm): reduce shaft dia or enlarge casing.',
      reference: 'CORE/core/assembly.py (inner_liner_id - tunnel_od >= 3 mm radial)',
    }),
    checkRange({
      key: 'eng_outer_annulus_gap',
      label: 'Combustor Outer Liner / Casing Gap',
      value: Number(calc.outerAnnulusGapMm.toFixed(2)),
      unit: 'mm',
      optMin: 4.0,
      optMax: 30.0,
      critMin: 1.5,
      critMax: 45.0,
      lowMsg: 'Narrow outer cooling annulus (< 4.0 mm) restricts secondary air feed around combustor liner.',
      overMsg: 'Wide outer annulus gap.',
      critLowMsg: 'Outer combustor liner interferes with casing ID (< 1.5 mm radial).',
      reference: 'CORE/core/assembly.py (outer_liner_od inside casing_id >= 4 mm radial)',
    }),
    checkRange({
      key: 'eng_bearing_axial_fit',
      label: 'Bearing Axial Stack Margin',
      value: Number(calc.axialBearingMarginMm.toFixed(2)),
      unit: 'mm',
      optMin: 1.5,
      optMax: 80.0,
      critMin: -4.0,
      critMax: 140.0,
      lowMsg: 'Bearing carrier sits very close to compressor/turbine wheel (< 1.5 mm axial margin).',
      overMsg: 'Generous axial bearing clearance.',
      critLowMsg: 'Bearing span overlaps compressor or turbine rotor axially: shorten bearingSpanMm or lengthen engineLengthMm.',
      reference: 'CORE/core/assembly.py & Aditya200247/Micro-Turbojet Axial Bearing Stack',
    }),
  ];

  const rawRecommendations: CoupledParameterSuggestion[] = [];
  const roundToEven = (v: number) => Math.round(v / 2) * 2;
  const roundToFive = (v: number) => Math.round(v / 5) * 5;

  if (params.compressorBladeCount < minOptCompBlades) {
    const hubRec = Number(
      Math.min(
        0.54,
        Math.max(0.46, Number((0.42 + (minOptCompBlades - params.compressorBladeCount) * 0.015).toFixed(2)))
      ).toFixed(2)
    );
    if (params.hubTipRatio < hubRec - 0.005) {
      rawRecommendations.push({
        id: 'eng_compblade_hubtip',
        sourceKey: 'compressorBladeCount',
        sourceLabel: 'Compressor Blade Count',
        targetKey: 'hubTipRatio',
        targetLabel: 'Inlet Hub-to-Tip Ratio',
        currentValue: params.hubTipRatio,
        suggestedValue: hubRec,
        unit: '-',
        actionText: pickLang(
          lang,
          `Increase Inlet Hub-to-Tip Ratio from ${params.hubTipRatio.toFixed(2)} to ${hubRec.toFixed(2)}`,
          `Naikkan Inlet Hub-to-Tip Ratio dari ${params.hubTipRatio.toFixed(2)} ke ${hubRec.toFixed(2)}`
        ),
        rationale: pickLang(
          lang,
          `With ${params.compressorBladeCount} blades, raising the hub-to-tip ratio narrows annulus height so mean solidity sigma >= 1.20 and de Haller W2/W1 >= 0.72 are preserved.`,
          `Dengan ${params.compressorBladeCount} bilah, kenaikan hub-to-tip ratio memperkecil tinggi saluran anulus agar soliditas rata-rata sigma >= 1.20 dan de Haller W2/W1 >= 0.72 tetap terjaga.`
        ),
        journalReference: 'Lieblein (1953) NACA RM E53D01 & de Haller (1953) Diffusion Limit',
      });
    }

    const stageRec = params.compressorStages > 1 ? 1 : 2;
    rawRecommendations.push({
      id: 'eng_compblade_stages',
      sourceKey: 'compressorBladeCount',
      sourceLabel: 'Compressor Blade Count',
      targetKey: 'compressorStages',
      targetLabel: 'Compressor Stage Count',
      currentValue: params.compressorStages,
      suggestedValue: stageRec,
      unit: 'stg',
      actionText:
        stageRec === 1
          ? pickLang(
              lang,
              `Reduce Compressor Stage Count from ${params.compressorStages} to 1 stg (wide-chord impeller)`,
              `Turunkan Compressor Stage Count dari ${params.compressorStages} ke 1 stg (wide-chord impeller)`
            )
          : pickLang(
              lang,
              `Increase Compressor Stage Count from ${params.compressorStages} to 2 stg`,
              `Naikkan Compressor Stage Count dari ${params.compressorStages} ke 2 stg`
            ),
      rationale:
        stageRec === 1
          ? pickLang(
              lang,
              `For ${params.compressorBladeCount} blades, a 1-stage wide-chord impeller provides longer axial chord so solidity remains above the de Haller stall limit.`,
              `Untuk ${params.compressorBladeCount} bilah, konfigurasi 1 tingkat wide-chord memiliki panjang chord aksial lebih besar sehingga soliditas tetap di atas ambang stall de Haller.`
            )
          : pickLang(
              lang,
              `Splits enthalpy rise Delta_h0c across 2 compressor stages so deflection per stage does not stall at ${params.compressorBladeCount} blades.`,
              `Membagi beban entalpi Delta_h0c ke 2 tingkat kompresor agar defleksi per tingkat tidak memicu separasi aliran pada jumlah bilah ${params.compressorBladeCount}.`
            ),
      journalReference: 'Saravanamuttoo et al. Gas Turbine Theory Ch. 5 Stage Loading',
    });

    if (params.compressorDiameterMm > 58) {
      const compDiaRec = Math.max(48, roundToEven((66 * params.compressorBladeCount) / minOptCompBlades));
      if (Math.abs(params.compressorDiameterMm - compDiaRec) >= 2) {
        rawRecommendations.push({
          id: 'eng_compblade_dia',
          sourceKey: 'compressorBladeCount',
          sourceLabel: 'Compressor Blade Count',
          targetKey: 'compressorDiameterMm',
          targetLabel: 'Compressor Tip Diameter',
          currentValue: params.compressorDiameterMm,
          suggestedValue: compDiaRec,
          unit: 'mm',
          actionText: pickLang(
            lang,
            `Reduce Compressor Tip Diameter from ${params.compressorDiameterMm} to ${compDiaRec} mm`,
            `Turunkan Compressor Tip Diameter dari ${params.compressorDiameterMm} ke ${compDiaRec} mm`
          ),
          rationale: pickLang(
            lang,
            `Maintains circumferential pitch spacing s = pi * D_m / Z_c so pitch-to-chord stays optimal for a ${params.compressorBladeCount}-blade impeller.`,
            `Mempertahankan jarak pitch keliling s = pi * D_m / Z_c agar rasio pitch-to-chord tetap optimal untuk impeler ${params.compressorBladeCount} bilah.`
          ),
          journalReference: 'KJ-66 Micro-Turbojet Geometry (Proc. IMechE Part G)',
        });
      }
    }

    if (gcd(params.compressorBladeCount, params.diffuserVaneCount) > 1 && params.diffuserVaneCount !== 13) {
      rawRecommendations.push({
        id: 'eng_compblade_diffuser',
        sourceKey: 'compressorBladeCount',
        sourceLabel: 'Compressor Blade Count',
        targetKey: 'diffuserVaneCount',
        targetLabel: 'Diffuser Stator Vane Count',
        currentValue: params.diffuserVaneCount,
        suggestedValue: 13,
        unit: 'vanes',
        actionText: pickLang(
          lang,
          `Change Diffuser Stator Vane Count from ${params.diffuserVaneCount} to 13 vanes`,
          `Ubah Diffuser Stator Vane Count dari ${params.diffuserVaneCount} ke 13 vanes`
        ),
        rationale: pickLang(
          lang,
          `Avoids common factor gcd(${params.compressorBladeCount}, ${params.diffuserVaneCount}) > 1 to suppress rotor-stator acoustic harmonic excitation.`,
          `Menghindari faktor persekutuan gcd(${params.compressorBladeCount}, ${params.diffuserVaneCount}) > 1 untuk meredam eksitasi harmonik akustik rotor-stator.`
        ),
        journalReference: 'Tyler & Sofrin (1962) SAE Trans. Vol. 70 Rotor-Stator Mode Coupling',
      });
    }
  } else if (params.compressorBladeCount > maxOptCompBlades) {
    if (params.hubTipRatio > 0.39) {
      rawRecommendations.push({
        id: 'eng_compblade_high_hub',
        sourceKey: 'compressorBladeCount',
        sourceLabel: 'Compressor Blade Count',
        targetKey: 'hubTipRatio',
        targetLabel: 'Inlet Hub-to-Tip Ratio',
        currentValue: params.hubTipRatio,
        suggestedValue: 0.38,
        unit: '-',
        actionText: pickLang(
          lang,
          `Reduce Inlet Hub-to-Tip Ratio from ${params.hubTipRatio.toFixed(2)} to 0.38`,
          `Turunkan Inlet Hub-to-Tip Ratio dari ${params.hubTipRatio.toFixed(2)} ke 0.38`
        ),
        rationale: pickLang(
          lang,
          `High blade count (${params.compressorBladeCount}) adds throat blockage; lowering hub ratio opens inlet flow area.`,
          `Jumlah bilah tinggi (${params.compressorBladeCount}) menambah sumbatan tenggorokan (throat blockage); penurunan hub ratio memperluas area masuk udara.`
        ),
        journalReference: 'Saravanamuttoo Gas Turbine Theory Ch. 5 Annulus Blockage',
      });
    }
    const compDiaHighRec = Math.min(
      110,
      roundToEven((66 * params.compressorBladeCount) / Math.max(14, maxOptCompBlades - 4))
    );
    if (compDiaHighRec - params.compressorDiameterMm >= 4) {
      rawRecommendations.push({
        id: 'eng_compblade_high_dia',
        sourceKey: 'compressorBladeCount',
        sourceLabel: 'Compressor Blade Count',
        targetKey: 'compressorDiameterMm',
        targetLabel: 'Compressor Tip Diameter',
        currentValue: params.compressorDiameterMm,
        suggestedValue: compDiaHighRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `Increase Compressor Tip Diameter from ${params.compressorDiameterMm} to ${compDiaHighRec} mm`,
          `Naikkan Compressor Tip Diameter dari ${params.compressorDiameterMm} ke ${compDiaHighRec} mm`
        ),
        rationale: pickLang(
          lang,
          `Provides wider annulus perimeter so profile drag of ${params.compressorBladeCount} blades does not choke mass flow.`,
          `Memberikan keliling saluran lebih lebar agar viskositas dan hambatan profil ${params.compressorBladeCount} bilah tidak mencekik aliran massa.`
        ),
        journalReference: 'Saravanamuttoo Gas Turbine Theory Ch. 5 Tip Sizing',
      });
    }
  }

  if (params.compressorBladeCount < minOptCompBlades || params.compressorBladeCount > maxOptCompBlades) {
    const recBladesForStage = Math.max(
      10,
      Math.min(44, Math.round(12.5 * compStageScale * (params.compressorDiameterMm / 66)))
    );
    if (Math.abs(params.compressorBladeCount - recBladesForStage) >= 2) {
      rawRecommendations.push({
        id: 'eng_stage_compblades',
        sourceKey: 'compressorStages',
        sourceLabel: 'Compressor Stages',
        targetKey: 'compressorBladeCount',
        targetLabel: 'Compressor Rotor Blade Count',
        currentValue: params.compressorBladeCount,
        suggestedValue: recBladesForStage,
        unit: 'blades',
        actionText: pickLang(
          lang,
          `${recBladesForStage > params.compressorBladeCount ? 'Increase' : 'Reduce'} Compressor Blade Count from ${params.compressorBladeCount} to ${recBladesForStage} blades`,
          `${recBladesForStage > params.compressorBladeCount ? 'Naikkan' : 'Turunkan'} Compressor Blade Count dari ${params.compressorBladeCount} ke ${recBladesForStage} blades`
        ),
        rationale: pickLang(
          lang,
          `At ${params.compressorStages} compressor stage(s), ${recBladesForStage} blades keep per-row solidity inside the optimal de Haller window.`,
          `Pada konfigurasi ${params.compressorStages} tingkat (bagian baling-baling), jumlah ${recBladesForStage} bilah menjaga soliditas per baris pada zona optimal de Haller.`
        ),
        journalReference: 'Saravanamuttoo Ch. 5 Multi-Stage Axial Solidity Scaling',
      });
    }
  }

  if (params.fuelInjectorCount < 6 || params.fuelInjectorCount > 12) {
    const idealInjectors = Math.max(6, Math.min(12, Math.round((params.outerDiameterMm * 0.76 * Math.PI) / 33)));
    rawRecommendations.push({
      id: 'eng_fuel_inj_pitch',
      sourceKey: 'fuelInjectorCount',
      sourceLabel: 'Fuel Ring Injector Ports',
      targetKey: 'fuelInjectorCount',
      targetLabel: 'Fuel Ring Injector Ports',
      currentValue: params.fuelInjectorCount,
      suggestedValue: idealInjectors,
      unit: 'ports',
      actionText: pickLang(
        lang,
        `Adjust Fuel Ring Injector Ports from ${params.fuelInjectorCount} to ${idealInjectors} ports`,
        `Sesuaikan Fuel Ring Injector Ports dari ${params.fuelInjectorCount} ke ${idealInjectors} ports`
      ),
      rationale: pickLang(
        lang,
        'Maintains ~33 mm circumferential spacing between nozzles for uniform fuel atomization and low EGT pattern factor.',
        'Menjaga jarak keliling antar nozel sekitar 33 mm agar pencampuran kabut bahan bakar seragam dan EGT di muka turbin tidak berpola panas tajam.'
      ),
      journalReference: 'Lefebvre & Ballal (2010) Gas Turbine Combustion Ch. 10',
    });

    const idealLineDia = params.fuelInjectorCount < 6 ? 5 : 3.5;
    if (Math.abs(params.fuelLineDiameterMm - idealLineDia) >= 0.5) {
      rawRecommendations.push({
        id: 'eng_fuel_line_match',
        sourceKey: 'fuelInjectorCount',
        sourceLabel: 'Fuel Ring Injector Ports',
        targetKey: 'fuelLineDiameterMm',
        targetLabel: 'Fuel Supply Line Diameter',
        currentValue: params.fuelLineDiameterMm,
        suggestedValue: idealLineDia,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `Adjust Fuel Supply Line Diameter from ${params.fuelLineDiameterMm} to ${idealLineDia} mm`,
          `Sesuaikan Fuel Supply Line Diameter dari ${params.fuelLineDiameterMm} ke ${idealLineDia} mm`
        ),
        rationale: pickLang(
          lang,
          `Balances manifold feed pressure drop against injector flow capacity across ${params.fuelInjectorCount} ports.`,
          `Menyeimbangkan penurunan tekanan jalur manifold dengan kapasitas aliran nozel pada ${params.fuelInjectorCount} titik injeksi.`
        ),
        journalReference: 'Darcy-Weisbach Manifold Feed Continuity / Lefebvre Ch. 10',
      });
    }
  }

  if (params.turbineBladeCount < 20) {
    if (params.turbineStages < 2) {
      rawRecommendations.push({
        id: 'eng_turbblade_stages',
        sourceKey: 'turbineBladeCount',
        sourceLabel: 'Turbine Rotor Blade Count',
        targetKey: 'turbineStages',
        targetLabel: 'Turbine Stage Count',
        currentValue: params.turbineStages,
        suggestedValue: 2,
        unit: 'stg',
        actionText: pickLang(
          lang,
          `Increase Turbine Stage Count from ${params.turbineStages} to 2 stg`,
          `Naikkan Turbine Stage Count dari ${params.turbineStages} ke 2 stg`
        ),
        rationale: pickLang(
          lang,
          `${params.turbineBladeCount} turbine blades raise Zweifel loading (> 1.08); 2 turbine stages reduce aerodynamic loading per row.`,
          `Jumlah bilah turbin ${params.turbineBladeCount} meningkatkan koefisien beban Zweifel (> 1.08); 2 tingkat turbin menurunkan beban aerodinamika per baris bilah.`
        ),
        journalReference: 'O. Zweifel (1945) Brown Boveri Review Vol. 32 (psi_Z <= 1.08)',
      });
    }
    if (gcd(params.turbineNgvCount, params.turbineBladeCount) > 1) {
      const coprimeNgv = [17, 19, 23, 15, 21].find((cand) => gcd(cand, params.turbineBladeCount) === 1) ?? 17;
      if (coprimeNgv !== params.turbineNgvCount) {
        rawRecommendations.push({
          id: 'eng_turbblade_ngv',
          sourceKey: 'turbineBladeCount',
          sourceLabel: 'Turbine Rotor Blade Count',
          targetKey: 'turbineNgvCount',
          targetLabel: 'Turbine NGV Vane Count',
          currentValue: params.turbineNgvCount,
          suggestedValue: coprimeNgv,
          unit: 'vanes',
          actionText: pickLang(
            lang,
            `Change Turbine NGV Vane Count from ${params.turbineNgvCount} to ${coprimeNgv} vanes`,
            `Ubah Turbine NGV Vane Count dari ${params.turbineNgvCount} ke ${coprimeNgv} vanes`
          ),
          rationale: pickLang(
            lang,
            `Eliminates synchronous Campbell resonance (gcd = ${gcd(params.turbineNgvCount, params.turbineBladeCount)}) using a coprime vane/blade pair.`,
            `Menghindari resonansi sinkron Campbell (gcd = ${gcd(params.turbineNgvCount, params.turbineBladeCount)}) menuju pasangan relatif prima.`
          ),
          journalReference: 'Campbell (1924) & Tyler & Sofrin (1962) Blade Excitation Criterion',
        });
      }
    }
  }

  if (Math.abs(params.compressorDiameterMm - 66) >= 4) {
    const outerRec = Math.max(75, Math.min(240, roundToEven(params.compressorDiameterMm * 1.667)));
    if (Math.abs(params.outerDiameterMm - outerRec) >= 4) {
      rawRecommendations.push({
        id: 'eng_compdia_outer',
        sourceKey: 'compressorDiameterMm',
        sourceLabel: 'Compressor Tip Diameter',
        targetKey: 'outerDiameterMm',
        targetLabel: 'Outer Casing Diameter',
        currentValue: params.outerDiameterMm,
        suggestedValue: outerRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `${outerRec > params.outerDiameterMm ? 'Increase' : 'Adjust'} Outer Casing Diameter from ${params.outerDiameterMm} to ${outerRec} mm`,
          `${outerRec > params.outerDiameterMm ? 'Naikkan' : 'Sesuaikan'} Outer Casing Diameter dari ${params.outerDiameterMm} ke ${outerRec} mm`
        ),
        rationale: pickLang(
          lang,
          'Preserves KJ-66 housing ratio (D_outer / D_comp = 1.67) so the radial diffuser has adequate static pressure recovery volume.',
          'Menjaga rasio selubung luar KJ-66 (D_outer / D_comp = 1.67) supaya diffuser radial memiliki ruang pemulihan tekanan statik yang cukup.'
        ),
        journalReference: 'KJ-66 Radial Diffuser Ratio D_outer/D_c = 1.67 (Proc. IMechE Part G)',
      });
    }

    const nozzleRec = Math.max(32, Math.min(160, roundToEven(params.compressorDiameterMm * 0.848)));
    if (Math.abs(params.nozzleExitDiameterMm - nozzleRec) >= 2) {
      rawRecommendations.push({
        id: 'eng_compdia_nozzle',
        sourceKey: 'compressorDiameterMm',
        sourceLabel: 'Compressor Tip Diameter',
        targetKey: 'nozzleExitDiameterMm',
        targetLabel: 'Exhaust Nozzle Exit Dia.',
        currentValue: params.nozzleExitDiameterMm,
        suggestedValue: nozzleRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `${nozzleRec > params.nozzleExitDiameterMm ? 'Increase' : 'Adjust'} Exhaust Nozzle Exit Dia. from ${params.nozzleExitDiameterMm} to ${nozzleRec} mm`,
          `${nozzleRec > params.nozzleExitDiameterMm ? 'Naikkan' : 'Sesuaikan'} Exhaust Nozzle Exit Dia. dari ${params.nozzleExitDiameterMm} ke ${nozzleRec} mm`
        ),
        rationale: pickLang(
          lang,
          'Maintains convergent nozzle throat matching (D_8 / D_2 = 0.85) to prevent turbine over-backpressure or thrust loss.',
          'Menjaga pencocokan luas tenggorokan nosel konvergen (D_8 / D_2 = 0.85) agar back-pressure turbin tidak terlalu tinggi maupun kehilangan dorongan.'
        ),
        journalReference: 'Mattingly Elements of Gas Turbine Propulsion (Nozzle Area Matching)',
      });
    }

    const rpmRec = Math.max(
      45000,
      Math.min(160000, Math.round((117000 * (66 / params.compressorDiameterMm)) / 1000) * 1000)
    );
    if (Math.abs(params.designRpm - rpmRec) >= 4000) {
      rawRecommendations.push({
        id: 'eng_compdia_rpm',
        sourceKey: 'compressorDiameterMm',
        sourceLabel: 'Compressor Tip Diameter',
        targetKey: 'designRpm',
        targetLabel: 'Design Max Speed',
        currentValue: params.designRpm,
        suggestedValue: rpmRec,
        unit: 'RPM',
        actionText: pickLang(
          lang,
          `${rpmRec > params.designRpm ? 'Increase' : 'Adjust'} Design Max Speed from ${params.designRpm.toLocaleString()} to ${rpmRec.toLocaleString()} RPM`,
          `${rpmRec > params.designRpm ? 'Naikkan' : 'Sesuaikan'} Design Max Speed dari ${params.designRpm.toLocaleString()} ke ${rpmRec.toLocaleString()} RPM`
        ),
        rationale: pickLang(
          lang,
          `Keeps impeller tip speed constant (U_tip ~ 404 m/s, safe tip Mach <= 1.35) when compressor tip diameter is set to ${params.compressorDiameterMm} mm.`,
          `Menjaga kecepatan ujung impeler konstan (U_tip ~ 404 m/s, Mach ujung aman <= 1.35) saat diameter kompresor diubah ke ${params.compressorDiameterMm} mm.`
        ),
        journalReference: 'NASA SP-36 Aerodynamic Design of Axial-Flow Compressors (Tip Mach Scaling)',
      });
    }
  }

  if (Math.abs(params.outerDiameterMm - 110) >= 6) {
    const lenRec = Math.max(150, Math.min(500, roundToFive(params.outerDiameterMm * 2.18)));
    if (Math.abs(params.engineLengthMm - lenRec) >= 10) {
      rawRecommendations.push({
        id: 'eng_outer_len',
        sourceKey: 'outerDiameterMm',
        sourceLabel: 'Outer Casing Diameter',
        targetKey: 'engineLengthMm',
        targetLabel: 'Engine Length',
        currentValue: params.engineLengthMm,
        suggestedValue: lenRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `${lenRec > params.engineLengthMm ? 'Extend' : 'Adjust'} Engine Length from ${params.engineLengthMm} to ${lenRec} mm`,
          `${lenRec > params.engineLengthMm ? 'Panjangkan' : 'Sesuaikan'} Engine Length dari ${params.engineLengthMm} ke ${lenRec} mm`
        ),
        rationale: pickLang(
          lang,
          'Maintains combustor/shaft slenderness L/D = 2.18 for full combustion residence time and shaft bending stiffness.',
          'Mempertahankan rasio kelangsingan ruang bakar dan poros L/D = 2.18 untuk waktu tinggal pembakaran penuh serta kekakuan lentur poros.'
        ),
        journalReference: 'Lefebvre & Ballal Gas Turbine Combustion (Core L/D = 2.18)',
      });
    }
  }

  if (calc.shaftCriticalRpmRatio < 1.25) {
    const reqShaftDia = Math.min(
      28,
      Math.max(
        params.shaftDiameterMm + 1,
        Math.ceil(params.shaftDiameterMm * (1.28 / Math.max(0.05, calc.shaftCriticalRpmRatio)))
      )
    );
    rawRecommendations.push({
      id: 'eng_shaft_whirl_dia',
      sourceKey: 'shaftDiameterMm',
      sourceLabel: 'Main Shaft Diameter',
      targetKey: 'shaftDiameterMm',
      targetLabel: 'Main Shaft Diameter',
      currentValue: params.shaftDiameterMm,
      suggestedValue: reqShaftDia,
      unit: 'mm',
      actionText: pickLang(
        lang,
        `Increase Main Shaft Diameter from ${params.shaftDiameterMm} to ${reqShaftDia} mm`,
        `Naikkan Main Shaft Diameter dari ${params.shaftDiameterMm} ke ${reqShaftDia} mm`
      ),
      rationale: pickLang(
        lang,
        `Current critical speed margin N_crit / N is ${calc.shaftCriticalRpmRatio.toFixed(2)}x (< 1.25x); increasing shaft diameter to ${reqShaftDia} mm avoids bending whirl at ${params.designRpm.toLocaleString()} RPM.`,
        `Margin kecepatan kritis poros N_crit / N saat ini ${calc.shaftCriticalRpmRatio.toFixed(2)}x (< 1.25x); menaikkan diameter ke ${reqShaftDia} mm menghindari getaran whirl pada ${params.designRpm.toLocaleString()} RPM.`
      ),
      journalReference: 'Euler-Bernoulli 1st Bending Critical Speed (N_crit ~ d / L^2)',
    });

    const reqBearingSpan = Math.max(
      60,
      Math.floor((params.bearingSpanMm * Math.sqrt(Math.max(0.05, calc.shaftCriticalRpmRatio) / 1.28)) / 5) * 5
    );
    if (params.bearingSpanMm - reqBearingSpan >= 10) {
      rawRecommendations.push({
        id: 'eng_shaft_whirl_span',
        sourceKey: 'bearingSpanMm',
        sourceLabel: 'Bearing Support Span',
        targetKey: 'bearingSpanMm',
        targetLabel: 'Bearing Support Span',
        currentValue: params.bearingSpanMm,
        suggestedValue: reqBearingSpan,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `Shorten Bearing Support Span from ${params.bearingSpanMm} to ${reqBearingSpan} mm`,
          `Pendekkan Bearing Support Span dari ${params.bearingSpanMm} ke ${reqBearingSpan} mm`
        ),
        rationale: pickLang(
          lang,
          'Shortening the bearing span raises shaft bending stiffness so the first critical speed clears operating RPM.',
          'Memperpendek jarak tumpuan bantalan menaikkan kekakuan lentur poros sehingga kecepatan kritis pertama menjauhi RPM kerja.'
        ),
        journalReference: 'Euler-Bernoulli 1st Bending Critical Speed (N_crit ~ d / L^2)',
      });
    }
  }

  if (Math.abs(params.bladeChordMm - 14) >= 3 && calc.deHallerRatio < 0.72) {
    rawRecommendations.push({
      id: 'eng_chord_pitch_balance',
      sourceKey: 'bladeChordMm',
      sourceLabel: 'Blade Chord Width',
      targetKey: 'compressorBladeCount',
      targetLabel: 'Compressor Rotor Blade Count',
      currentValue: params.compressorBladeCount,
      suggestedValue: Math.min(44, Math.round(params.compressorBladeCount * (14 / Math.max(6, params.bladeChordMm)))),
      unit: 'blades',
      actionText: pickLang(
        lang,
        `Adjust Compressor Blade Count for ${params.bladeChordMm} mm chord`,
        `Sesuaikan Compressor Blade Count untuk chord ${params.bladeChordMm} mm`
      ),
      rationale: pickLang(
        lang,
        `Narrow blade chord (${params.bladeChordMm} mm) reduces solidity; adding blades restores de Haller W2/W1 >= 0.72.`,
        `Chord bilah sempit (${params.bladeChordMm} mm) menurunkan soliditas; menambah jumlah bilah mengembalikan rasio de Haller W2/W1 >= 0.72.`
      ),
      journalReference: 'Lieblein (1953) NACA Solidity sigma = Z * c / (pi * D_m)',
    });
  }

  if (calc.axialBearingMarginMm < 1.5) {
    const recSpan = Math.max(
      60,
      Math.floor((params.bearingSpanMm - (2.5 - calc.axialBearingMarginMm) * 2) / 5) * 5
    );
    if (params.bearingSpanMm - recSpan >= 5) {
      rawRecommendations.push({
        id: 'eng_bearing_axial_overlap',
        sourceKey: 'bearingSpanMm',
        sourceLabel: 'Bearing Support Span',
        targetKey: 'bearingSpanMm',
        targetLabel: 'Bearing Support Span',
        currentValue: params.bearingSpanMm,
        suggestedValue: recSpan,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `Shorten Bearing Support Span from ${params.bearingSpanMm} to ${recSpan} mm`,
          `Pendekkan Bearing Support Span dari ${params.bearingSpanMm} ke ${recSpan} mm`
        ),
        rationale: pickLang(
          lang,
          `Current bearing span leaves only ${calc.axialBearingMarginMm.toFixed(1)} mm axial clearance to wheels; ${recSpan} mm maintains >= 1.5 mm assembly gap.`,
          `Jarak tumpuan bantalan saat ini menyisakan margin aksial ${calc.axialBearingMarginMm.toFixed(1)} mm terhadap roda kompresor/turbin; pemendekan ke ${recSpan} mm menjaga celah rakitan >= 1.5 mm.`
        ),
        journalReference: 'CORE/core/assembly.py Axial Stack Interference Check',
      });
    }
  }

  const reqTipMin = Number(Math.max(0.25, calc.thermalExpansionClearanceMm + 0.1).toFixed(2));
  if (params.tipClearanceMm < optTipMin || params.tipClearanceMm > 0.85) {
    const recTip = params.tipClearanceMm < optTipMin ? reqTipMin : 0.35;
    rawRecommendations.push({
      id: 'eng_tip_clearance_iso',
      sourceKey: 'tipClearanceMm',
      sourceLabel: 'Radial Blade Tip Clearance (ISO)',
      targetKey: 'tipClearanceMm',
      targetLabel: 'Radial Blade Tip Clearance (ISO)',
      currentValue: params.tipClearanceMm,
      suggestedValue: recTip,
      unit: 'mm',
      actionText: pickLang(
        lang,
        `Adjust Radial Blade Tip Clearance from ${params.tipClearanceMm.toFixed(2)} to ${recTip.toFixed(2)} mm`,
        `Sesuaikan Radial Blade Tip Clearance dari ${params.tipClearanceMm.toFixed(2)} ke ${recTip.toFixed(2)} mm`
      ),
      rationale:
        params.tipClearanceMm < optTipMin
          ? pickLang(
              lang,
              `Radial thermal expansion at ${params.turbineInletTempK} K reaches ${calc.thermalExpansionClearanceMm.toFixed(2)} mm; ${recTip.toFixed(2)} mm clearance prevents tip rub.`,
              `Ekspansi termal radial pada ${params.turbineInletTempK} K mencapai ${calc.thermalExpansionClearanceMm.toFixed(2)} mm; celah ${recTip.toFixed(2)} mm mencegah gesekan ujung bilah.`
            )
          : pickLang(
              lang,
              `Excess tip gap lowers stage efficiency (~${calc.tipClearanceLossPct.toFixed(1)}% tip-leakage loss); 0.35 mm fits CNC ISO 2768-1 f (+/-${calc.isoCasingToleranceMm.toFixed(2)} mm).`,
              `Celah besar menurunkan efisiensi stage (~${calc.tipClearanceLossPct.toFixed(1)}% kerugian celah ujung); 0.35 mm menjaga toleransi CNC ISO 2768-1 f (+/-${calc.isoCasingToleranceMm.toFixed(2)} mm).`
            ),
      journalReference: 'AGARD CP-390 & ISO 2768-1 Class f Turbomachinery Tip Clearance',
    });
  }

  const coupledRecommendations = attachSuggestionsToFields(fields, rawRecommendations);

  const allChecks = [...Object.values(fields), ...systemChecks];
  const criticalCount = allChecks.filter((c) => c.status === 'critical').length;
  const warningCount = allChecks.filter((c) => c.status === 'low' || c.status === 'over').length;
  const optimalCount = allChecks.filter((c) => c.status === 'optimal').length;

  const overallStatus =
    criticalCount > 0 ? 'critical' : warningCount > 0 ? 'warning' : 'optimal';
  const headline =
    criticalCount > 0
      ? `${criticalCount} turbomachinery limit(s) violated`
      : warningCount > 0
        ? `${warningCount} parameter(s) outside journal envelope`
        : 'All turbomachinery parameters aligned with journal limits';

  return {
    overallStatus,
    headline,
    optimalCount,
    warningCount,
    criticalCount,
    fields,
    systemChecks,
    coupledRecommendations,
  };
}
