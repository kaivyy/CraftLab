import {
  attachSuggestionsToFields,
  type ParameterHealthCheck,
  type SystemDesignHealth,
} from '@/core/engineering/validation/designHealth';
import type { RealEngineCadAssetMeta } from '@/modules/piston-engine/pistonEngine';

export type ElectricMotorTopology = 'bldc_outrunner' | 'pmsm_ipm' | 'axial_flux';

export const MOTOR_REAL_CAD_ASSETS: Record<string, RealEngineCadAssetMeta> = {
  ev_pmsm_200kw: {
    glbUrl: '/models/engines/ev-tesla-motor.glb',
    label: 'Tesla EV Traction Drive Unit Motor CAD',
    source: 'Objaverse CC-BY-4.0 (jtressle)',
    license: 'CC-BY-4.0',
    partCountLabel: 'EV Traction Assembly',
  },
  rc_outrunner_5065: {
    glbUrl: '/models/engines/bldc-outrunner.glb',
    label: 'Animated BLDC Outrunner Motor (Rotor & Copper Stator)',
    source: 'Objaverse CC-BY-4.0 (Flikd_Design)',
    license: 'CC-BY-4.0',
    partCountLabel: 'Animated Rotor + Copper Windings',
  },
  ebike_hub_5kw: {
    glbUrl: '/models/engines/bldc-hub.glb',
    label: 'Direct-Drive High-Torque BLDC Motor CAD',
    source: 'Objaverse CC-BY-4.0 (LUNATIK2114)',
    license: 'CC-BY-4.0',
    partCountLabel: '33 nodes / 31 meshes',
  },
  axial_flux_150kw: {
    glbUrl: '/models/engines/ac-motor.glb',
    label: 'Animated Stator & Squirrel-Cage/PM Rotor CAD',
    source: 'Objaverse CC-BY-4.0 (ciobanumihaiioan)',
    license: 'CC-BY-4.0',
    partCountLabel: '14 nodes (Animated Rotor)',
  },
};

export interface ElectricMotorParams {
  presetId: string;
  topology: ElectricMotorTopology;
  statorOuterDiaMm: number;
  stackLengthMm: number;
  shaftDiaMm: number;
  statorSlots: number;
  poleCount: number;
  busVoltageV: number;
  kvRpmPerVolt: number;
  phaseResistanceMohm: number;
  maxCurrentA: number;
  dryMassKg: number;
}

export interface ElectricMotorSummary {
  liveRpm: number;
  noLoadRpm: number;
  ktNmPerA: number;
  electricalFreqHz: number;
  phaseCurrentA: number;
  inputPowerKw: number;
  copperLossW: number;
  coreLossW: number;
  mechLossW: number;
  shaftPowerKw: number;
  shaftPowerHp: number;
  shaftTorqueNm: number;
  efficiencyPct: number;
  powerDensityKwKg: number;
  rotorTipSpeedMs: number;
  windingTempC: number;
  coggingLcm: number;
}

export const ELECTRIC_MOTOR_PRESETS: Array<{
  id: string;
  label: string;
  shortLabel: string;
  reference: string;
  params: ElectricMotorParams;
}> = [
  {
    id: 'ev_pmsm_200kw',
    label: 'EV Traction IPM PMSM (200 kW, 400V, 48s8p)',
    shortLabel: 'EV PMSM 200kW',
    reference: 'Hanselman / IEEE Std 112 EV Traction PMSM Benchmark',
    params: {
      presetId: 'ev_pmsm_200kw',
      topology: 'pmsm_ipm',
      statorOuterDiaMm: 240,
      stackLengthMm: 165,
      shaftDiaMm: 38,
      statorSlots: 48,
      poleCount: 8,
      busVoltageV: 400,
      kvRpmPerVolt: 42,
      phaseResistanceMohm: 6,
      maxCurrentA: 560,
      dryMassKg: 42,
    },
  },
  {
    id: 'rc_outrunner_5065',
    label: 'BLDC Outrunner 5065 (380 Kv, 6S 22.2V, 12s14p)',
    shortLabel: 'BLDC 5065',
    reference: 'Turnigy/Scorpion 5065 UAV Outrunner Benchmark',
    params: {
      presetId: 'rc_outrunner_5065',
      topology: 'bldc_outrunner',
      statorOuterDiaMm: 50,
      stackLengthMm: 65,
      shaftDiaMm: 8,
      statorSlots: 12,
      poleCount: 14,
      busVoltageV: 22.2,
      kvRpmPerVolt: 380,
      phaseResistanceMohm: 22,
      maxCurrentA: 85,
      dryMassKg: 0.42,
    },
  },
  {
    id: 'ebike_hub_5kw',
    label: 'Direct-Drive Hub Outrunner (5 kW, 72V, 42s46p)',
    shortLabel: 'Hub BLDC 5kW',
    reference: 'High-Pole Direct-Drive Outrunner Benchmark',
    params: {
      presetId: 'ebike_hub_5kw',
      topology: 'bldc_outrunner',
      statorOuterDiaMm: 210,
      stackLengthMm: 45,
      shaftDiaMm: 16,
      statorSlots: 42,
      poleCount: 46,
      busVoltageV: 72,
      kvRpmPerVolt: 18,
      phaseResistanceMohm: 38,
      maxCurrentA: 90,
      dryMassKg: 7.8,
    },
  },
  {
    id: 'axial_flux_150kw',
    label: 'Axial-Flux Dual-Rotor (150 kW, 800V, YASA Class)',
    shortLabel: 'Axial 150kW',
    reference: 'YASA / Yokeless Segmented Armature Axial-Flux Benchmark',
    params: {
      presetId: 'axial_flux_150kw',
      topology: 'axial_flux',
      statorOuterDiaMm: 295,
      stackLengthMm: 78,
      shaftDiaMm: 42,
      statorSlots: 12,
      poleCount: 16,
      busVoltageV: 800,
      kvRpmPerVolt: 11,
      phaseResistanceMohm: 14,
      maxCurrentA: 240,
      dryMassKg: 24,
    },
  },
];

export const DEFAULT_ELECTRIC_MOTOR_PARAMS: ElectricMotorParams = {
  ...ELECTRIC_MOTOR_PRESETS[0].params,
};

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

function lcm(a: number, b: number): number {
  const x = Math.max(1, Math.round(a));
  const y = Math.max(1, Math.round(b));
  return (x * y) / gcd(x, y);
}

export function computeElectricMotorTargetSpool(
  _params: ElectricMotorParams,
  throttlePct: number
): number {
  const thr = Math.max(0, Math.min(100, throttlePct));
  if (thr <= 0.01) return 0;
  // PMSM/BLDC inverter duty + aerodynamic load balance saturating near 88% no-load Kv speed under load
  return Math.min(0.92, Math.pow(thr / 100, 0.85) * 0.88);
}

export function computeElectricMotorOperatingPoint(
  params: ElectricMotorParams,
  throttlePct: number,
  spoolOverride?: number
): ElectricMotorSummary {
  const ktNmPerA = 30 / (Math.PI * Math.max(1, params.kvRpmPerVolt));
  const noLoadRpm = params.kvRpmPerVolt * params.busVoltageV;
  const thr = Math.max(0, Math.min(100, throttlePct));
  const targetFrac = computeElectricMotorTargetSpool(params, thr);
  const effectiveFrac = spoolOverride !== undefined ? Math.max(0, spoolOverride) : targetFrac;

  const coggingLcm = lcm(params.statorSlots, params.poleCount);
  if (effectiveFrac <= 0.004) {
    return {
      liveRpm: 0,
      noLoadRpm,
      ktNmPerA,
      electricalFreqHz: 0,
      phaseCurrentA: 0,
      inputPowerKw: 0,
      copperLossW: 0,
      coreLossW: 0,
      mechLossW: 0,
      shaftPowerKw: 0,
      shaftPowerHp: 0,
      shaftTorqueNm: 0,
      efficiencyPct: 0,
      powerDensityKwKg: 0,
      rotorTipSpeedMs: 0,
      windingTempC: 25,
      coggingLcm,
    };
  }

  const liveRpm = Math.round(noLoadRpm * effectiveFrac);
  const omega = (2 * Math.PI * liveRpm) / 60;
  const electricalFreqHz = (params.poleCount * liveRpm) / 120;

  // Constant-torque up to ~75% base speed, smooth field-weakening above, bounded by Kirchhoff's Voltage Law (I <= (V_bus - E_bemf) / R_LL)
  const baseFrac = 0.75;
  const fwScale = effectiveFrac > baseFrac ? baseFrac / effectiveFrac : 1.0;
  const requestedCurrentA = Math.min(
    params.maxCurrentA,
    params.maxCurrentA * (0.05 + 0.91 * Math.pow(thr / 100, 1.05)) * (0.45 + 0.55 * fwScale)
  );
  // Effective line-to-line resistance (2 * R_phase for 6-step BLDC DC-equivalent or 2 * R_phase at I_eq = sqrt(3)/2 * I_ph,pk for SVPWM PMSM)
  const rOhm = (params.phaseResistanceMohm / 1000) * (1.2 + 0.0003 * electricalFreqHz);
  const rLineLineOhm = 2.0 * rOhm;
  const backEmfV = liveRpm / Math.max(1, params.kvRpmPerVolt);
  const kvlMaxCurrentA = Math.max(0, (params.busVoltageV - backEmfV) / Math.max(1e-4, rLineLineOhm));
  const phaseCurrentA = Math.min(requestedCurrentA, kvlMaxCurrentA);
  const copperLossW = phaseCurrentA * phaseCurrentA * rLineLineOhm;

  // Steinmetz iron hysteresis + eddy-current core loss & actual speed-dependent bearing/windage loss
  const massCoreKg = params.dryMassKg * 0.45;
  const coreLossW =
    massCoreKg * (0.062 * electricalFreqHz + 0.000028 * electricalFreqHz * electricalFreqHz);
  const mechLossW =
    0.006 * liveRpm * Math.pow(Math.min(1.5, liveRpm / 10000), 1.2) * (params.statorOuterDiaMm / 100);

  const emTorqueNm = ktNmPerA * phaseCurrentA;
  const emPowerW = emTorqueNm * omega;
  // IEEE Std 112 Method B stray-load + PWM inverter harmonic loss (~1.2% of electromagnetic power)
  const strayLossW = 0.012 * emPowerW;
  const shaftPowerW = Math.max(0, emPowerW - coreLossW - mechLossW - strayLossW);
  const inputPowerW = emPowerW + copperLossW;

  const shaftPowerKw = shaftPowerW / 1000;
  const shaftPowerHp = shaftPowerW / 745.69987;
  const shaftTorqueNm = omega > 1 ? shaftPowerW / omega : emTorqueNm;
  const inputPowerKw = inputPowerW / 1000;
  const efficiencyPct = inputPowerW > 1 ? (shaftPowerW / inputPowerW) * 100 : 0;
  const powerDensityKwKg = shaftPowerKw / Math.max(0.05, params.dryMassKg);

  const rotorDiaMm =
    params.topology === 'bldc_outrunner'
      ? params.statorOuterDiaMm * 1.12
      : params.topology === 'axial_flux'
        ? params.statorOuterDiaMm * 0.96
        : params.statorOuterDiaMm * 0.64;
  const rotorTipSpeedMs = omega * (rotorDiaMm / 2000);
  const totalLossW = copperLossW + coreLossW + mechLossW + strayLossW;
  const surfaceAreaRatio = (params.statorOuterDiaMm * params.stackLengthMm) / 30000;
  const coolingCoeff =
    params.topology === 'bldc_outrunner' ? 60 * Math.max(0.08, surfaceAreaRatio) : 95 * Math.max(0.12, surfaceAreaRatio);
  const windingTempC = Math.min(220, 25 + totalLossW / coolingCoeff);

  return {
    liveRpm,
    noLoadRpm,
    ktNmPerA,
    electricalFreqHz,
    phaseCurrentA,
    inputPowerKw,
    copperLossW,
    coreLossW,
    mechLossW,
    shaftPowerKw,
    shaftPowerHp,
    shaftTorqueNm,
    efficiencyPct,
    powerDensityKwKg,
    rotorTipSpeedMs,
    windingTempC,
    coggingLcm,
  };
}

export function evaluateElectricMotorHealth(params: ElectricMotorParams): SystemDesignHealth {
  const full = computeElectricMotorOperatingPoint(params, 100);
  const fields: Record<string, ParameterHealthCheck> = {};

  fields.poleCount = {
    key: 'poleCount',
    label: 'Magnetic Pole Count',
    status: params.poleCount >= 2 && params.poleCount % 2 === 0 ? 'optimal' : 'critical',
    badgeText: params.poleCount % 2 === 0 ? 'OPTIMAL' : 'INVALID POLES',
    reason:
      params.poleCount % 2 === 0
        ? `Even N/S pole pair configuration (${params.poleCount / 2} pole pairs).`
        : 'Permanent magnet rotor must have an even pole count (N/S pairs).',
    recommendedRange: 'Even integer (2 to 56)',
    reference: 'Hanselman Brushless PM Motor Design Ch. 3',
  };

  fields.statorSlots = {
    key: 'statorSlots',
    label: '3-Phase Stator Slots',
    status: params.statorSlots >= 3 && params.statorSlots % 3 === 0 ? 'optimal' : 'critical',
    badgeText: params.statorSlots % 3 === 0 ? 'OPTIMAL' : 'INVALID SLOTS',
    reason:
      params.statorSlots % 3 === 0
        ? `Balanced 3-phase winding symmetry (${params.statorSlots / 3} slots per phase).`
        : 'Balanced 3-phase BLDC/PMSM stator slot count must be a multiple of 3.',
    recommendedRange: 'Multiple of 3 (6 to 72)',
    reference: 'Hanselman Ch. 4 3-Phase Winding Symmetry',
  };

  const systemChecks: ParameterHealthCheck[] = [
    {
      key: 'em_winding_temp',
      label: 'Est. Winding Temp (Class H)',
      status: full.windingTempC <= 155 ? 'optimal' : full.windingTempC <= 180 ? 'over' : 'critical',
      badgeText: full.windingTempC <= 155 ? 'OPTIMAL' : full.windingTempC <= 180 ? 'HOT' : 'OVER TEMP',
      reason: `Estimated ${full.windingTempC.toFixed(0)} C (Class H insulation limit 180 C).`,
      recommendedRange: '<= 155 C continuous',
      reference: 'IEC 60034 Class H Thermal Limit (180 C)',
    },
    {
      key: 'em_rotor_tip',
      label: 'Rotor Magnet Tip Speed',
      status: full.rotorTipSpeedMs <= 165 ? 'optimal' : full.rotorTipSpeedMs <= 190 ? 'over' : 'critical',
      badgeText: full.rotorTipSpeedMs <= 165 ? 'OPTIMAL' : 'HIGH TIP SPD',
      reason: `Rotor peripheral speed ${full.rotorTipSpeedMs.toFixed(1)} m/s.`,
      recommendedRange: '<= 165 m/s',
      reference: 'NdFeB / Carbon-Sleeve Centrifugal Retention Limit',
    },
    {
      key: 'em_eff',
      label: 'Electromagnetic Efficiency',
      status: full.efficiencyPct >= 82 ? 'optimal' : full.efficiencyPct >= 70 ? 'low' : 'critical',
      badgeText: full.efficiencyPct >= 82 ? 'OPTIMAL' : 'LOW EFF',
      reason: `IEEE 112 efficiency ${full.efficiencyPct.toFixed(1)}%.`,
      recommendedRange: '>= 82%',
      reference: 'IEEE Std 112 / Miller BLDC Efficiency',
    },
  ];

  const coupledRecommendations = attachSuggestionsToFields(fields, []);
  const allChecks = [...Object.values(fields), ...systemChecks];
  const criticalCount = allChecks.filter((c) => c.status === 'critical').length;
  const warningCount = allChecks.filter((c) => c.status === 'low' || c.status === 'over').length;
  const optimalCount = allChecks.filter((c) => c.status === 'optimal').length;

  return {
    overallStatus: criticalCount > 0 ? 'critical' : warningCount > 0 ? 'warning' : 'optimal',
    headline:
      criticalCount > 0
        ? `${criticalCount} electric motor limit(s) violated`
        : warningCount > 0
          ? `${warningCount} motor parameter(s) outside nominal envelope`
          : 'Electric motor electromagnetic & thermal limits optimal',
    optimalCount,
    warningCount,
    criticalCount,
    fields,
    systemChecks,
    coupledRecommendations,
  };
}
