import {
  attachSuggestionsToFields,
  type CoupledParameterSuggestion,
  type ParameterHealthCheck,
  type SystemDesignHealth,
} from '@/core/engineering/validation/designHealth';
import { pickLang, type AppLanguage } from '@/core/i18n/lang';

export type TurbofanPresetId = 'f110_ge_129' | 'f119_pw_100';

export interface TurbofanDesignParams {
  presetId: TurbofanPresetId;
  fanDiameterMm: number;
  engineLengthMm: number;
  dryMassKg: number;
  bypassRatio: number;
  fanPressureRatio: number;
  overallPressureRatio: number;
  airMassFlowKgS: number;
  designN1Rpm: number;
  designN2Rpm: number;
  turbineInletTempK: number;
  afterburnerTempK: number;
  fanStages: number;
  hpcStages: number;
  hptStages: number;
  lptStages: number;
  altitudeM: number;
  flightMach: number;
}

export interface TurbofanBenchmark {
  name: string;
  aircraft: string;
  dryThrustKn: number;
  wetThrustKn: number;
  opr: number;
  bpr: number;
  mdotKgS: number;
  dryTsfcGKnS: number;
  wetTsfcGKnS: number;
  twRatio: number;
  source: string;
}

export const TURBOFAN_PRESETS: Array<{
  id: TurbofanPresetId;
  label: string;
  shortLabel: string;
  description: string;
  params: TurbofanDesignParams;
  benchmark: TurbofanBenchmark;
}> = [
  {
    id: 'f110_ge_129',
    label: 'GE F110-GE-129 (F-16C/D & F-15EX - 3D CAD)',
    shortLabel: 'F110-GE-129',
    description:
      'Low-bypass mixed-flow augmented fighter turbofan matching the 126-part MIT 3D CAD cutaway (29,500 lbf / 131.6 kN wet class).',
    params: {
      presetId: 'f110_ge_129',
      fanDiameterMm: 1180,
      engineLengthMm: 4630,
      dryMassKg: 1780,
      bypassRatio: 0.76,
      fanPressureRatio: 3.4,
      overallPressureRatio: 30.7,
      airMassFlowKgS: 122.5,
      designN1Rpm: 7400,
      designN2Rpm: 14400,
      turbineInletTempK: 1650,
      afterburnerTempK: 2050,
      fanStages: 3,
      hpcStages: 9,
      hptStages: 1,
      lptStages: 2,
      altitudeM: 0,
      flightMach: 0,
    },
    benchmark: {
      name: 'General Electric F110-GE-129',
      aircraft: 'F-16C/D Fighting Falcon, F-15EX',
      dryThrustKn: 76.3,
      wetThrustKn: 131.6,
      opr: 30.7,
      bpr: 0.76,
      mdotKgS: 122.5,
      dryTsfcGKnS: 20.5,
      wetTsfcGKnS: 54.5,
      twRatio: 7.54,
      source: 'GE Aviation / Mattingly Elements of Gas Turbine Propulsion',
    },
  },
  {
    id: 'f119_pw_100',
    label: 'P&W F119-PW-100 (F-22 Raptor Supercruise)',
    shortLabel: 'F119-PW-100',
    description:
      'Fifth-generation counter-rotating supercruise fighter turbofan powering the twin-engine Lockheed Martin F-22 Raptor (35,000 lbf / 156 kN wet class).',
    params: {
      presetId: 'f119_pw_100',
      fanDiameterMm: 1170,
      engineLengthMm: 5160,
      dryMassKg: 1770,
      bypassRatio: 0.3,
      fanPressureRatio: 4.2,
      overallPressureRatio: 35.0,
      airMassFlowKgS: 132.0,
      designN1Rpm: 7900,
      designN2Rpm: 15800,
      turbineInletTempK: 1900,
      afterburnerTempK: 2150,
      fanStages: 3,
      hpcStages: 6,
      hptStages: 1,
      lptStages: 1,
      altitudeM: 0,
      flightMach: 0,
    },
    benchmark: {
      name: 'Pratt & Whitney F119-PW-100',
      aircraft: 'Lockheed Martin F-22 Raptor (Twin-Engine)',
      dryThrustKn: 116.0,
      wetThrustKn: 156.0,
      opr: 35.0,
      bpr: 0.3,
      mdotKgS: 132.0,
      dryTsfcGKnS: 22.0,
      wetTsfcGKnS: 52.0,
      twRatio: 8.98,
      source: "Jane's Aero-Engines / Pratt & Whitney Published SLS Spec",
    },
  },
];

export const DEFAULT_TURBOFAN_PARAMS: TurbofanDesignParams = {
  ...TURBOFAN_PRESETS[0].params,
};

export interface TurbofanStationState {
  code: string;
  name: string;
  tempK: number;
  pressureKPa: number;
  velocityMs: number;
}

export type TurbofanRegime =
  | 'STANDBY'
  | 'STARTER_CRANK'
  | 'GROUND_IDLE'
  | 'DRY_CRUISE'
  | 'MILITARY_DRY'
  | 'AFTERBURNER';

export interface TurbofanCycleSummary {
  n1Rpm: number;
  n2Rpm: number;
  n1Pct: number;
  n2Pct: number;
  fanTipSpeedMs: number;
  fanTipMach: number;
  deHallerHpc: number;
  zweifelHpt: number;
  effectiveOpr: number;
  effectiveFpr: number;
  airMassFlowKgS: number;
  coreMassFlowKgS: number;
  bypassMassFlowKgS: number;
  compressorExitTempK: number;
  turbineInletTempK: number;
  egtCelsius: number;
  afterburnerTempK: number;
  afterburnerActive: boolean;
  regime: TurbofanRegime;
  coreFuelKgS: number;
  abFuelKgS: number;
  totalFuelKgS: number;
  exhaustVelocityMs: number;
  netThrustKn: number;
  netThrustLbf: number;
  tsfcGKnS: number;
  thrustToWeightRatio: number;
  nozzlePressureRatio: number;
  stations: TurbofanStationState[];
}

const R_AIR = 287.052874;
const G0 = 9.80665;
// McBride, Zehe & Gordon (NASA/TP-2002-211556) dry air mixture (78.084% N2, 20.9476% O2, 0.9365% Ar, 0.0319% CO2)
const _AIR_LO = [3.56839620, -6.78729429e-4, 1.55371476e-6, -3.29937060e-12, -4.66395387e-13] as const;
const _AIR_HI = [3.08792717, 1.24597184e-3, -4.23718945e-7, 6.74774789e-11, -3.97076972e-15] as const;
const _H_DATUM_T = 300.0;

function cpAir(T: number): number {
  const t = Math.max(200, Math.min(2600, T));
  const c = t <= 1000 ? _AIR_LO : _AIR_HI;
  return R_AIR * (c[0] + c[1] * t + c[2] * t * t + c[3] * t * t * t + c[4] * t * t * t * t);
}

function hPoly(t: number, c: readonly number[]): number {
  return (
    R_AIR *
    (c[0] * t +
      (c[1] / 2) * t * t +
      (c[2] / 3) * t * t * t +
      (c[3] / 4) * t * t * t * t +
      (c[4] / 5) * t * t * t * t * t)
  );
}

function hAir(T: number): number {
  const t = Math.max(200, Math.min(2600, T));
  const hDatum = hPoly(_H_DATUM_T, _AIR_LO);
  if (t <= 1000) {
    return hPoly(t, _AIR_LO) - hDatum;
  }
  const h1000 = hPoly(1000, _AIR_LO) - hDatum;
  return h1000 + (hPoly(t, _AIR_HI) - hPoly(1000, _AIR_HI));
}

function hProducts(T: number, far: number): number {
  return hAir(T) * (1.0 + 0.75 * Math.max(0, Math.min(0.08, far)));
}

function tempFromEnthalpy(hTarget: number, far = 0): number {
  let lo = 200.0;
  let hi = 2600.0;
  for (let i = 0; i < 48; i++) {
    const mid = 0.5 * (lo + hi);
    if (hProducts(mid, far) < hTarget) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function isaAtmosphere(altM: number): { tAmb: number; pAmb: number } {
  const h = Math.max(0, Math.min(25000, altM));
  if (h <= 11000) {
    const t = 288.15 - 0.0065 * h;
    const p = 101325 * Math.pow(t / 288.15, 5.255876);
    return { tAmb: t, pAmb: p };
  }
  const t11 = 216.65;
  const p11 = 22632.06;
  if (h <= 20000) {
    const p = p11 * Math.exp((-G0 * (h - 11000)) / (R_AIR * t11));
    return { tAmb: t11, pAmb: p };
  }
  const p20 = p11 * Math.exp((-G0 * (20000 - 11000)) / (R_AIR * t11));
  const l2 = 0.001;
  const t = t11 + l2 * (h - 20000);
  const p = p20 * Math.pow(t / t11, -G0 / (R_AIR * l2));
  return { tAmb: t, pAmb: p };
}

/**
 * Dual-spool mixed-flow augmented fighter turbofan Brayton solver
 * grounded in Mattingly (Elements of Gas Turbine Propulsion) & Saravanamuttoo Ch. 8.
 */
export function computeTurbofanOperatingPoint(
  params: TurbofanDesignParams,
  throttlePct: number,
  spoolOverride?: number
): TurbofanCycleSummary {
  const { tAmb, pAmb } = isaAtmosphere(params.altitudeM);
  const cp0 = cpAir(tAmb);
  const gam0 = cp0 / (cp0 - R_AIR);
  const a0 = Math.sqrt(gam0 * R_AIR * tAmb);
  const m0 = Math.max(0, Math.min(2.4, params.flightMach));
  const v0 = m0 * a0;

  // Ram stagnation + MIL-E-5008B inlet recovery
  const t02 = tAmb * (1 + 0.5 * (gam0 - 1) * m0 * m0);
  const etaInlet = m0 <= 1.0 ? 0.985 : 0.985 * (1 - 0.075 * Math.pow(m0 - 1, 1.35));
  const p02 = pAmb * etaInlet * Math.pow(1 + 0.5 * (gam0 - 1) * m0 * m0, gam0 / (gam0 - 1));

  const thr = Math.max(0, Math.min(100, throttlePct));
  const idleN1 = 0.28;
  const idleN2 = 0.62;

  if (spoolOverride !== undefined && spoolOverride <= 0.004) {
    const idleSt: TurbofanStationState[] = [
      { code: '0', name: 'Ambient (ISA)', tempK: tAmb, pressureKPa: pAmb / 1000, velocityMs: v0 },
      { code: '2', name: 'Fan Face', tempK: t02, pressureKPa: p02 / 1000, velocityMs: v0 },
      { code: '13', name: 'Fan Bypass Exit', tempK: t02, pressureKPa: p02 / 1000, velocityMs: 0 },
      { code: '3', name: 'HPC Exit', tempK: t02, pressureKPa: p02 / 1000, velocityMs: 0 },
      { code: '4', name: 'Combustor Exit (TIT)', tempK: t02, pressureKPa: p02 / 1000, velocityMs: 0 },
      { code: '5', name: 'LPT Exit (EGT)', tempK: t02, pressureKPa: p02 / 1000, velocityMs: 0 },
      { code: '6', name: 'Mixer Plane', tempK: t02, pressureKPa: p02 / 1000, velocityMs: 0 },
      { code: '9', name: 'C-D Nozzle Exit', tempK: t02, pressureKPa: p02 / 1000, velocityMs: 0 },
    ];
    return {
      n1Rpm: 0,
      n2Rpm: 0,
      n1Pct: 0,
      n2Pct: 0,
      fanTipSpeedMs: 0,
      fanTipMach: 0,
      deHallerHpc: 0.78,
      zweifelHpt: 0.92,
      effectiveOpr: 1.0,
      effectiveFpr: 1.0,
      airMassFlowKgS: 0,
      coreMassFlowKgS: 0,
      bypassMassFlowKgS: 0,
      compressorExitTempK: t02,
      turbineInletTempK: t02,
      egtCelsius: Math.round(t02 - 273.15),
      afterburnerTempK: t02,
      afterburnerActive: false,
      regime: 'STANDBY',
      coreFuelKgS: 0,
      abFuelKgS: 0,
      totalFuelKgS: 0,
      exhaustVelocityMs: 0,
      netThrustKn: 0,
      netThrustLbf: 0,
      tsfcGKnS: 0,
      thrustToWeightRatio: 0,
      nozzlePressureRatio: 1.0,
      stations: idleSt,
    };
  }

  let n1Spool: number;
  let n2Spool: number;
  let afterburnerFrac = 0;
  let regime: TurbofanRegime;

  if (spoolOverride !== undefined && spoolOverride < idleN1) {
    n1Spool = Math.max(0.02, spoolOverride);
    n2Spool = (n1Spool / idleN1) * idleN2;
    regime = 'STARTER_CRANK';
  } else {
    const dryFrac = Math.min(1, thr / 80);
    if (spoolOverride !== undefined) {
      const targetN1 = idleN1 + (1 - idleN1) * dryFrac;
      n1Spool = Math.min(1, Math.max(idleN1, spoolOverride));
      const relDry = Math.min(1, Math.max(0, (n1Spool - idleN1) / Math.max(0.05, 1 - idleN1)));
      n2Spool = idleN2 + (1 - idleN2) * Math.pow(relDry, 0.85);
      if (thr > 80 && n1Spool >= targetN1 * 0.96) {
        afterburnerFrac = (thr - 80) / 20;
        regime = 'AFTERBURNER';
      } else if (thr <= 2) {
        regime = 'GROUND_IDLE';
      } else if (thr >= 78) {
        regime = 'MILITARY_DRY';
      } else {
        regime = 'DRY_CRUISE';
      }
    } else {
      n1Spool = idleN1 + (1 - idleN1) * dryFrac;
      n2Spool = idleN2 + (1 - idleN2) * Math.pow(dryFrac, 0.85);
      if (thr > 80) {
        afterburnerFrac = (thr - 80) / 20;
        regime = 'AFTERBURNER';
      } else if (thr <= 2) {
        regime = 'GROUND_IDLE';
      } else if (thr >= 78) {
        regime = 'MILITARY_DRY';
      } else {
        regime = 'DRY_CRUISE';
      }
    }
  }

  const n1Rpm = Math.round(params.designN1Rpm * n1Spool);
  const n2Rpm = Math.round(params.designN2Rpm * n2Spool);
  const n1Pct = n1Spool * 100;
  const n2Pct = n2Spool * 100;

  const fanTipSpeedMs = ((2 * Math.PI * n1Rpm) / 60) * (params.fanDiameterMm / 2000);
  const c1Inlet = 165 * n1Spool;
  const t1Static = Math.max(180, t02 - (c1Inlet * c1Inlet) / (2 * cp0));
  const a1Static = Math.sqrt(gam0 * R_AIR * t1Static);
  const fanTipMach = Math.hypot(fanTipSpeedMs, c1Inlet) / a1Static;

  // Corrected mass flow & stage pressure ratios
  const delta02 = p02 / 101325;
  const theta02 = t02 / 288.15;
  const airMassFlowKgS = Math.max(
    1,
    params.airMassFlowKgS * (delta02 / Math.sqrt(Math.max(0.4, theta02))) * n1Spool
  );
  const bpr = Math.max(0.1, params.bypassRatio);
  const coreMassFlowKgS = airMassFlowKgS / (1 + bpr);
  const bypassMassFlowKgS = airMassFlowKgS - coreMassFlowKgS;

  const effectiveFpr = Math.max(1.03, 1 + (params.fanPressureRatio - 1) * n1Spool * n1Spool);
  const effectiveOpr = Math.max(1.08, 1 + (params.overallPressureRatio - 1) * n2Spool * n2Spool);
  const piHpc = Math.max(1.05, effectiveOpr / effectiveFpr);

  // Fan (St. 2 -> 13)
  const etaFan = 0.87;
  const t013s = t02 * Math.pow(effectiveFpr, (gam0 - 1) / gam0);
  const dhFan = (hAir(t013s) - hAir(t02)) / etaFan;
  const t013 = tempFromEnthalpy(hAir(t02) + dhFan, 0);
  const p013 = p02 * effectiveFpr;

  // HPC (St. 13 -> 3)
  const etaHpc = 0.86;
  const cpHpc = cpAir(t013 * 1.35);
  const gamHpc = cpHpc / (cpHpc - R_AIR);
  const t03s = t013 * Math.pow(piHpc, (gamHpc - 1) / gamHpc);
  const dhHpc = (hAir(t03s) - hAir(t013)) / etaHpc;
  const compressorExitTempK = tempFromEnthalpy(hAir(t013) + dhHpc, 0);
  const p03 = p02 * effectiveOpr;

  // Main Combustor (St. 3 -> 4, capped at FADEC rated TIT limit)
  const dryT04Schedule = Math.min(
    params.turbineInletTempK,
    t02 +
      Math.max(250, params.turbineInletTempK - 288.15) *
        (n2Spool >= idleN2
          ? 0.56 + 0.44 * Math.pow((n2Spool - idleN2) / Math.max(0.05, 1 - idleN2), 1.25)
          : 0.56 * (n2Spool / idleN2))
  );
  const turbineInletTempK = Math.max(compressorExitTempK + 60, dryT04Schedule);
  const p04 = p03 * 0.96;
  const lhv = 43.15e6;
  const etaComb = 0.99;
  let farCore = 0.022;
  for (let i = 0; i < 5; i++) {
    const num = Math.max(1e3, hProducts(turbineInletTempK, farCore) - hAir(compressorExitTempK));
    const den = Math.max(1e6, etaComb * lhv - hProducts(turbineInletTempK, farCore));
    farCore = Math.max(0.004, Math.min(0.06, num / den));
  }
  const coreFuelKgS = coreMassFlowKgS * farCore;

  // Cooled HPT (St. 4 -> 45, exact HPC shaft work match)
  const etaHpt = 0.89;
  const etaMech = 0.99;
  const dhHpt = dhHpc / (etaMech * (1 + farCore));
  const h04 = hProducts(turbineInletTempK, farCore);
  const t045 = tempFromEnthalpy(h04 - dhHpt, farCore);
  const t045s = tempFromEnthalpy(h04 - dhHpt / etaHpt, farCore);
  const cpHpt = cpAir(0.5 * (turbineInletTempK + t045)) * (1 + 0.75 * farCore);
  const gamHpt = cpHpt / (cpHpt - R_AIR);
  const p045 = p04 * Math.pow(Math.max(0.1, t045s / turbineInletTempK), gamHpt / (gamHpt - 1));

  // LPT (St. 45 -> 5, exact Fan shaft work match)
  const etaLpt = 0.9;
  const dhLpt = ((1 + bpr) * dhFan) / (etaMech * (1 + farCore));
  const h045 = hProducts(t045, farCore);
  const t05 = tempFromEnthalpy(h045 - dhLpt, farCore);
  const t05s = tempFromEnthalpy(h045 - dhLpt / etaLpt, farCore);
  const cpLpt = cpAir(0.5 * (t045 + t05)) * (1 + 0.75 * farCore);
  const gamLpt = cpLpt / (cpLpt - R_AIR);
  const p05 = p045 * Math.pow(Math.max(0.1, t05s / t045), gamLpt / (gamLpt - 1));
  const egtCelsius = Math.round(t05 - 273.15);

  // Constant-area Bypass + Core Mixer (St. 6) with mass-flow-weighted total pressure
  const mCoreGas = coreMassFlowKgS * (1 + farCore);
  const mTotalGas = mCoreGas + bypassMassFlowKgS;
  const h06 = (mCoreGas * hProducts(t05, farCore) + bypassMassFlowKgS * hAir(t013)) / mTotalGas;
  const farMixed = coreFuelKgS / Math.max(1e-6, airMassFlowKgS);
  const t06 = tempFromEnthalpy(h06, farMixed);
  const p06 = 0.97 * ((mCoreGas * p05 + bypassMassFlowKgS * p013) / Math.max(1e-6, mTotalGas));

  // Afterburner / Augmentor (St. 6 -> 7, energy balance with stoichiometric ceiling far <= 0.0686)
  // Rayleigh heating + flameholder total-pressure loss (~12% at max AB per Mattingly Table 4.4)
  const afterburnerActive = afterburnerFrac > 0.01;
  const afterburnerTempK = afterburnerActive
    ? t06 + Math.max(150, params.afterburnerTempK - t06) * afterburnerFrac
    : t06;
  const p07 = afterburnerActive ? p06 * (1 - 0.12 * afterburnerFrac) : p06 * 0.99;
  let abFuelKgS = 0;
  let farFinal = farMixed;
  if (afterburnerActive) {
    const etaAb = 0.92;
    const h6Mix = hProducts(t06, farMixed);
    let farAb = farMixed;
    for (let i = 0; i < 4; i++) {
      const h7 = hProducts(afterburnerTempK, farAb);
      const abMass = (mTotalGas * Math.max(0, h7 - h6Mix)) / Math.max(1e6, etaAb * lhv - h7);
      const maxAbFuel = Math.max(0, airMassFlowKgS * 0.0686 - coreFuelKgS);
      abFuelKgS = Math.min(maxAbFuel, Math.max(0, abMass));
      farAb = (coreFuelKgS + abFuelKgS) / Math.max(1e-6, airMassFlowKgS);
    }
    farFinal = farAb;
  }
  const totalFuelKgS = coreFuelKgS + abFuelKgS;
  const mExitGas = airMassFlowKgS + totalFuelKgS;

  // Variable Convergent-Divergent Nozzle (St. 7 -> 9; dry Cv = 0.97, wet C-D flap/seal leakage Cv = 0.94)
  const cpNoz = cpAir(afterburnerTempK * 0.88) * (1 + 0.75 * farFinal);
  const gamNoz = cpNoz / (cpNoz - R_AIR);
  const nozzlePressureRatio = p07 / pAmb;
  const nozzleCv = afterburnerActive ? 0.94 : 0.97;
  const t9s = afterburnerTempK * Math.pow(Math.min(1, pAmb / Math.max(pAmb, p07)), (gamNoz - 1) / gamNoz);
  const t9 = afterburnerTempK - nozzleCv * nozzleCv * (afterburnerTempK - t9s);
  const exhaustVelocityMs =
    nozzleCv * Math.sqrt(Math.max(0, 2 * cpNoz * (afterburnerTempK - t9s)));

  const netThrustN = Math.max(0, mExitGas * exhaustVelocityMs - airMassFlowKgS * v0);
  const netThrustKn = netThrustN / 1000;
  const netThrustLbf = netThrustN * 0.224808943;
  const tsfcGKnS = netThrustKn > 0.1 ? (totalFuelKgS * 1000) / netThrustKn : 0;
  const thrustToWeightRatio = netThrustN / Math.max(1, params.dryMassKg * G0);

  // Representative mean-line HPC de Haller & HPT Zweifel indices scaled by stage pressure/loading
  const piHpcStage = Math.pow(Math.max(1, piHpc), 1 / Math.max(1, params.hpcStages));
  const deHallerHpc = Math.max(
    0.58,
    Math.min(
      0.9,
      0.86 - 0.14 * Math.max(0, piHpcStage - 1) - 0.04 * (1 - n2Spool)
    )
  );
  const uBladeHpt = Math.max(120, 445 * n2Spool);
  const stageLoadPsi = dhHpt / (Math.max(1, params.hptStages) * uBladeHpt * uBladeHpt);
  const zweifelHpt = Math.max(0.72, Math.min(1.18, 0.42 * stageLoadPsi));

  const stations: TurbofanStationState[] = [
    { code: '0', name: 'Ambient (ISA)', tempK: tAmb, pressureKPa: pAmb / 1000, velocityMs: v0 },
    { code: '2', name: 'Fan Inlet', tempK: t02, pressureKPa: p02 / 1000, velocityMs: c1Inlet },
    { code: '13', name: 'Fan Bypass Exit', tempK: t013, pressureKPa: p013 / 1000, velocityMs: 185 * n1Spool },
    { code: '3', name: 'HPC Exit', tempK: compressorExitTempK, pressureKPa: p03 / 1000, velocityMs: 145 * n2Spool },
    { code: '4', name: 'Combustor Exit (TIT)', tempK: turbineInletTempK, pressureKPa: p04 / 1000, velocityMs: 165 * n2Spool },
    { code: '5', name: 'LPT Exit (EGT)', tempK: t05, pressureKPa: p05 / 1000, velocityMs: 260 * n1Spool },
    { code: '6', name: 'Mixer Plane', tempK: t06, pressureKPa: p06 / 1000, velocityMs: 230 * n1Spool },
    {
      code: '9',
      name: afterburnerActive ? 'AB + C-D Nozzle Exit' : 'C-D Nozzle Exit',
      tempK: t9,
      pressureKPa: pAmb / 1000,
      velocityMs: exhaustVelocityMs,
    },
  ];

  return {
    n1Rpm,
    n2Rpm,
    n1Pct,
    n2Pct,
    fanTipSpeedMs,
    fanTipMach,
    deHallerHpc,
    zweifelHpt,
    effectiveOpr,
    effectiveFpr,
    airMassFlowKgS,
    coreMassFlowKgS,
    bypassMassFlowKgS,
    compressorExitTempK,
    turbineInletTempK,
    egtCelsius,
    afterburnerTempK,
    afterburnerActive,
    regime,
    coreFuelKgS,
    abFuelKgS,
    totalFuelKgS,
    exhaustVelocityMs,
    netThrustKn,
    netThrustLbf,
    tsfcGKnS,
    thrustToWeightRatio,
    nozzlePressureRatio,
    stations,
  };
}

function tfCheck(opts: {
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
  reference: string;
}): ParameterHealthCheck {
  const rec = `${opts.optMin} to ${opts.optMax} ${opts.unit}`.trim();
  if (opts.critMin !== undefined && opts.value < opts.critMin) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'critical',
      badgeText: 'CRITICAL LOW',
      reason: opts.lowMsg,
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
      reason: opts.overMsg,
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
    reason: `Within fighter turbofan journal envelope (${rec}).`,
    recommendedRange: rec,
    reference: opts.reference,
  };
}

export function evaluateTurbofanHealth(
  params: TurbofanDesignParams,
  lang: AppLanguage = 'en'
): SystemDesignHealth {
  const wet = computeTurbofanOperatingPoint(params, 100);
  const fields: Record<string, ParameterHealthCheck> = {};

  fields.bypassRatio = tfCheck({
    key: 'bypassRatio',
    label: 'Bypass Ratio (BPR)',
    value: params.bypassRatio,
    unit: '',
    optMin: 0.2,
    optMax: 1.2,
    critMin: 0.05,
    critMax: 2.5,
    lowMsg: 'Ultra-low bypass raises dry TSFC and exhaust thermal signature.',
    overMsg: 'High bypass lowers supersonic specific thrust for fighter airframes.',
    reference: 'Mattingly Fighter Turbofan Envelope (BPR 0.20 to 1.20)',
  });

  fields.overallPressureRatio = tfCheck({
    key: 'overallPressureRatio',
    label: 'Overall Pressure Ratio (OPR)',
    value: params.overallPressureRatio,
    unit: ':1',
    optMin: 20,
    optMax: 42,
    critMin: 12,
    critMax: 52,
    lowMsg: 'Low OPR reduces thermal efficiency and raises cruise TSFC.',
    overMsg: 'Excessive OPR pushes HPC exit temperature T03 beyond titanium/Inconel limits.',
    reference: 'GE F110 / P&W F119 Cycle Envelope (OPR 25 to 38)',
  });

  fields.turbineInletTempK = tfCheck({
    key: 'turbineInletTempK',
    label: 'Turbine Inlet Temp (T04)',
    value: params.turbineInletTempK,
    unit: 'K',
    optMin: 1450,
    optMax: 2000,
    critMin: 1200,
    critMax: 2150,
    lowMsg: 'Low T04 restricts specific thrust and supercruise capability.',
    overMsg: 'Exceeds film-cooled single-crystal nickel superalloy thermal limit (~2000 K).',
    reference: 'Mattingly Single-Crystal Cooled HPT Limit (1600 to 2000 K)',
  });

  const systemChecks: ParameterHealthCheck[] = [
    tfCheck({
      key: 'tf_fan_tip_mach',
      label: 'Transonic Fan Tip Mach',
      value: Number(wet.fanTipMach.toFixed(2)),
      unit: 'M',
      optMin: 1.0,
      optMax: 1.65,
      critMin: 0.6,
      critMax: 1.85,
      lowMsg: 'Low fan tip speed limits stage pressure rise.',
      overMsg: 'Excessive fan tip Mach causes severe shock loss and blade flutter.',
      reference: 'NASA Transonic Fan Stage Envelope (M_tip 1.2 to 1.65)',
    }),
    tfCheck({
      key: 'tf_hpc_t03',
      label: 'HPC Discharge Temp (T03)',
      value: Math.round(wet.compressorExitTempK),
      unit: 'K',
      optMin: 650,
      optMax: 960,
      critMin: 450,
      critMax: 1050,
      lowMsg: 'Low T03 indicates under-compressed core cycle.',
      overMsg: 'T03 > 960 K exceeds standard compressor rear-stage alloy thermal margin.',
      reference: 'Saravanamuttoo HPC Discharge Material Limit (<= 960 K)',
    }),
    tfCheck({
      key: 'tf_de_haller',
      label: 'HPC de Haller (W2/W1)',
      value: Number(wet.deHallerHpc.toFixed(3)),
      unit: '',
      optMin: 0.72,
      optMax: 0.88,
      critMin: 0.64,
      critMax: 0.94,
      lowMsg: 'HPC stage loading too high (surge risk): add HPC stages or lower OPR.',
      overMsg: 'Under-loaded HPC stages.',
      reference: 'Saravanamuttoo / de Haller >= 0.72',
    }),
    tfCheck({
      key: 'tf_tw_ratio',
      label: 'Engine Thrust-to-Weight',
      value: Number(wet.thrustToWeightRatio.toFixed(2)),
      unit: ':1',
      optMin: 5.5,
      optMax: 12.0,
      critMin: 3.5,
      critMax: 15.0,
      lowMsg: 'Low thrust-to-weight ratio for fighter class propulsion.',
      overMsg: 'Unusually high thrust-to-weight ratio (verify structural mass).',
      reference: 'Fighter Augmented Turbofan Class (F110 ~7.5:1, F119 ~9.0:1)',
    }),
  ];

  const rawRecs: CoupledParameterSuggestion[] = [];
  if (wet.compressorExitTempK > 960) {
    rawRecs.push({
      id: 'tf_t03_opr',
      sourceKey: 'overallPressureRatio',
      sourceLabel: 'Overall Pressure Ratio (OPR)',
      targetKey: 'overallPressureRatio',
      targetLabel: 'Overall Pressure Ratio (OPR)',
      currentValue: params.overallPressureRatio,
      suggestedValue: 32,
      unit: ':1',
      actionText: pickLang(
        lang,
        `Lower OPR from ${params.overallPressureRatio} to 32:1`,
        `Turunkan OPR dari ${params.overallPressureRatio} ke 32:1`
      ),
      rationale: pickLang(
        lang,
        `T03 reaches ${wet.compressorExitTempK.toFixed(0)} K (> 960 K); reducing OPR preserves aft HPC disk thermal margin.`,
        `T03 mencapai ${wet.compressorExitTempK.toFixed(0)} K (> 960 K); menurunkan OPR menjaga margin termal cakram belakang HPC.`
      ),
      journalReference: 'Saravanamuttoo Ch. 5 Compressor Discharge Limit',
    });
  }

  const coupledRecommendations = attachSuggestionsToFields(fields, rawRecs);
  const allChecks = [...Object.values(fields), ...systemChecks];
  const criticalCount = allChecks.filter((c) => c.status === 'critical').length;
  const warningCount = allChecks.filter((c) => c.status === 'low' || c.status === 'over').length;
  const optimalCount = allChecks.filter((c) => c.status === 'optimal').length;

  return {
    overallStatus: criticalCount > 0 ? 'critical' : warningCount > 0 ? 'warning' : 'optimal',
    headline:
      criticalCount > 0
        ? `${criticalCount} fighter turbofan limit(s) violated`
        : warningCount > 0
          ? `${warningCount} parameter(s) outside fighter envelope`
          : 'Fighter dual-spool cycle aligned with published specs',
    optimalCount,
    warningCount,
    criticalCount,
    fields,
    systemChecks,
    coupledRecommendations,
  };
}
