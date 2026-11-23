import {
  attachSuggestionsToFields,
  type ParameterHealthCheck,
  type SystemDesignHealth,
} from '@/core/engineering/validation/designHealth';

export type PistonLayout = 'single' | 'inline' | 'v_angle' | 'boxer' | 'radial';
export type PistonCycleType = 'otto_4s' | 'otto_2s' | 'diesel_4s';

export interface PistonEngineParams {
  presetId: string;
  layout: PistonLayout;
  cylinderCount: number;
  bankAngleDeg: number;
  boreMm: number;
  strokeMm: number;
  conRodLengthMm: number;
  compressionRatio: number;
  cycleType: PistonCycleType;
  redlineRpm: number;
  boostBar: number;
  valvesPerCyl: number;
  dryMassKg: number;
}

export interface PistonCylinderKinematics {
  index: number;
  bankIndex: number;
  axialXMm: number;
  bankAngleRad: number;
  crankThrowRad: number;
  firingPhaseDeg: number;
}

export interface PistonKinematicsResult {
  cylinders: PistonCylinderKinematics[];
  crankRadiusMm: number;
  rodToCrankRatio: number;
  firingOrder: string;
  balanceSummary: string;
  engineLengthMm: number;
}

export interface PistonEngineSummary {
  liveRpm: number;
  idleRpm: number;
  displacementCc: number;
  displacementL: number;
  boreStrokeRatio: number;
  rodStrokeRatio: number;
  meanPistonSpeedMs: number;
  peakPistonAccelG: number;
  volumetricEfficiencyPct: number;
  thermalEfficiencyPct: number;
  mechanicalEfficiencyPct: number;
  imepBar: number;
  fmepBar: number;
  bmepBar: number;
  airMassFlowKgS: number;
  fuelFlowKgS: number;
  fuelFlowLhr: number;
  brakePowerKw: number;
  brakePowerHp: number;
  brakeTorqueNm: number;
  bsfcGKh: number;
  specificPowerHpL: number;
  firingOrder: string;
  balanceSummary: string;
}

export interface RealEngineCadAssetMeta {
  glbUrl: string;
  label: string;
  source: string;
  license: string;
  partCountLabel: string;
}

export const PISTON_REAL_CAD_ASSETS: Record<string, RealEngineCadAssetMeta> = {
  single_250: {
    glbUrl: '/models/engines/single-1cyl.glb',
    label: 'Single-Cylinder Finned ICE CAD Assembly',
    source: 'Objaverse CC-BY-4.0 (anjikosanagi)',
    license: 'CC-BY-4.0',
    partCountLabel: 'Finned Cylinder Head + Crankcase',
  },
  inline_2_650: {
    glbUrl: '/models/engines/2cyl-inline.glb',
    label: '2-Cylinder Industrial Engine CAD',
    source: 'KhronosGroupArchives / Dassault Systemes',
    license: 'CC-BY-4.0',
    partCountLabel: '29 meshes / 82 nodes',
  },
  v2_1000: {
    glbUrl: '/models/engines/vtwin-moto.glb',
    label: 'V-Twin Motorcycle Engine (Fins & Exhaust)',
    source: 'Objaverse CC-BY-4.0 (Kevin.Popescu)',
    license: 'CC-BY-4.0',
    partCountLabel: '134 nodes / 66 meshes',
  },
  inline_4_2000: {
    glbUrl: '/models/engines/inline4-atlas.glb',
    label: 'Engine-Atlas 2.0L DOHC Inline-4 CAD',
    source: 'SampleSize1/Engine-Atlas (GitHub)',
    license: 'MIT License',
    partCountLabel: '223 named parts',
  },
  inline_6_2jz: {
    glbUrl: '/models/engines/inline6-2jz.glb',
    label: 'Toyota 2JZ-GE / GTE 3.0L Inline-6 CAD',
    source: 'Objaverse CC-BY-NC-SA (rpautomotive)',
    license: 'CC-BY-NC-SA-4.0',
    partCountLabel: '348 nodes / DOHC Straight-6',
  },
  inline_6_3000: {
    glbUrl: '/models/engines/inline6-turbo.glb',
    label: 'DOHC Inline-6 Turbo with Valve Cover & Manifolds',
    source: 'Objaverse CC-BY-4.0 (DiccChops)',
    license: 'CC-BY-4.0',
    partCountLabel: '32 nodes / Textured Straight-6',
  },
  v6_3500: {
    glbUrl: '/models/engines/v6-fsi.glb',
    label: 'V6 FSI DOHC Twin-Bank Engine CAD',
    source: 'Objaverse CC-BY-4.0 (javierggonzalez)',
    license: 'CC-BY-4.0',
    partCountLabel: 'V6 FSI Multi-Bank Assembly',
  },
  v8_5000: {
    glbUrl: '/models/engines/v8-animated.glb',
    label: 'Animated 90 deg V8 Supercar Engine CAD',
    source: 'Objaverse CC-BY-4.0 (meeww)',
    license: 'CC-BY-4.0',
    partCountLabel: '380 nodes / 40 PBR textures (Animated)',
  },
  v12_6500: {
    glbUrl: '/models/engines/v12-supercar.glb',
    label: '6.5L 60 deg Supercar V12 Engine CAD',
    source: 'Objaverse CC-BY-4.0 (Lambo_SC04)',
    license: 'CC-BY-4.0',
    partCountLabel: '38 nodes / 23 meshes / 7 PBR maps',
  },
  boxer_6_4000: {
    glbUrl: '/models/engines/boxer-flat6.glb',
    label: 'Flat-6 Boxer Engine CAD Assembly',
    source: 'Objaverse CC-BY-4.0 (scudmorello)',
    license: 'CC-BY-4.0',
    partCountLabel: '23 nodes / 21 meshes / 15 materials',
  },
  radial_7_air: {
    glbUrl: '/models/engines/radial-7cyl.glb',
    label: '7-Cylinder Radial Aircraft Engine CAD',
    source: 'Objaverse CC-BY-4.0 (sparklehorse77)',
    license: 'CC-BY-4.0',
    partCountLabel: '274 nodes / Radial Aero Engine',
  },
};

export const PISTON_ENGINE_PRESETS: Array<{
  id: string;
  label: string;
  shortLabel: string;
  reference: string;
  publishedPowerHp: number;
  publishedTorqueNm: number;
  params: PistonEngineParams;
}> = [
  {
    id: 'single_250',
    label: 'Single 250cc 4S (V1 / CRF250 Class)',
    shortLabel: '1-Cyl 250',
    reference: 'Honda CRF250R DOHC 4-Valve Benchmark',
    publishedPowerHp: 42,
    publishedTorqueNm: 28,
    params: {
      presetId: 'single_250',
      layout: 'single',
      cylinderCount: 1,
      bankAngleDeg: 0,
      boreMm: 79.0,
      strokeMm: 50.9,
      conRodLengthMm: 94.0,
      compressionRatio: 13.9,
      cycleType: 'otto_4s',
      redlineRpm: 13500,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 26,
    },
  },
  {
    id: 'inline_2_650',
    label: 'Inline-2 Parallel Twin 650cc (EX650 Class)',
    shortLabel: 'I2 650cc',
    reference: '180 deg Parallel Twin / Khronos 2-Cyl CAD Benchmark',
    publishedPowerHp: 68,
    publishedTorqueNm: 64,
    params: {
      presetId: 'inline_2_650',
      layout: 'inline',
      cylinderCount: 2,
      bankAngleDeg: 0,
      boreMm: 83.0,
      strokeMm: 60.0,
      conRodLengthMm: 118.0,
      compressionRatio: 10.8,
      cycleType: 'otto_4s',
      redlineRpm: 9000,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 52,
    },
  },
  {
    id: 'inline_4_2000',
    label: 'Inline-4 2.0L DOHC NA (K20 Class)',
    shortLabel: 'I4 2.0L',
    reference: 'Honda K20A / Engine-Atlas 211-Part CAD',
    publishedPowerHp: 220,
    publishedTorqueNm: 206,
    params: {
      presetId: 'inline_4_2000',
      layout: 'inline',
      cylinderCount: 4,
      bankAngleDeg: 0,
      boreMm: 86.0,
      strokeMm: 86.0,
      conRodLengthMm: 139.0,
      compressionRatio: 11.5,
      cycleType: 'otto_4s',
      redlineRpm: 8400,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 135,
    },
  },
  {
    id: 'inline_6_2jz',
    label: 'Toyota 2JZ-GTE 3.0L Inline-6 Twin-Turbo',
    shortLabel: '2JZ-GTE I6',
    reference: 'Toyota 2JZ-GTE 2997 cc Cast-Iron Inline-6 (Stock 320 hp)',
    publishedPowerHp: 320,
    publishedTorqueNm: 440,
    params: {
      presetId: 'inline_6_2jz',
      layout: 'inline',
      cylinderCount: 6,
      bankAngleDeg: 0,
      boreMm: 86.0,
      strokeMm: 86.0,
      conRodLengthMm: 142.0,
      compressionRatio: 8.5,
      cycleType: 'otto_4s',
      redlineRpm: 7200,
      boostBar: 1.05,
      valvesPerCyl: 4,
      dryMassKg: 230,
    },
  },
  {
    id: 'inline_6_3000',
    label: 'Inline-6 3.0L Turbo (B58 / 2JZ Class)',
    shortLabel: 'I6 3.0L T',
    reference: 'BMW B58 / Inline-6 Primary+Secondary Balanced',
    publishedPowerHp: 382,
    publishedTorqueNm: 500,
    params: {
      presetId: 'inline_6_3000',
      layout: 'inline',
      cylinderCount: 6,
      bankAngleDeg: 0,
      boreMm: 82.0,
      strokeMm: 94.6,
      conRodLengthMm: 148.0,
      compressionRatio: 10.2,
      cycleType: 'otto_4s',
      redlineRpm: 7000,
      boostBar: 1.25,
      valvesPerCyl: 4,
      dryMassKg: 185,
    },
  },
  {
    id: 'v2_1000',
    label: 'V2 90 deg 1.0L L-Twin (Ducati Class)',
    shortLabel: 'V2 1.0L',
    reference: '90 deg V-Twin Primary Balance Benchmark',
    publishedPowerHp: 155,
    publishedTorqueNm: 115,
    params: {
      presetId: 'v2_1000',
      layout: 'v_angle',
      cylinderCount: 2,
      bankAngleDeg: 90,
      boreMm: 100.0,
      strokeMm: 63.5,
      conRodLengthMm: 118.0,
      compressionRatio: 12.5,
      cycleType: 'otto_4s',
      redlineRpm: 11000,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 64,
    },
  },
  {
    id: 'v6_3500',
    label: 'V6 60 deg 3.5L Twin-Turbo (VR38/EcoBoost)',
    shortLabel: 'V6 3.5L TT',
    reference: '60 deg V6 Twin-Turbo Benchmark',
    publishedPowerHp: 480,
    publishedTorqueNm: 588,
    params: {
      presetId: 'v6_3500',
      layout: 'v_angle',
      cylinderCount: 6,
      bankAngleDeg: 60,
      boreMm: 95.5,
      strokeMm: 81.4,
      conRodLengthMm: 142.0,
      compressionRatio: 9.8,
      cycleType: 'otto_4s',
      redlineRpm: 7200,
      boostBar: 1.15,
      valvesPerCyl: 4,
      dryMassKg: 205,
    },
  },
  {
    id: 'v8_5000',
    label: 'V8 90 deg 5.0L Cross-Plane (Coyote/F136)',
    shortLabel: 'V8 5.0L',
    reference: 'Ford Coyote / 90 deg Cross-Plane V8 Benchmark',
    publishedPowerHp: 480,
    publishedTorqueNm: 569,
    params: {
      presetId: 'v8_5000',
      layout: 'v_angle',
      cylinderCount: 8,
      bankAngleDeg: 90,
      boreMm: 92.2,
      strokeMm: 92.7,
      conRodLengthMm: 150.7,
      compressionRatio: 12.0,
      cycleType: 'otto_4s',
      redlineRpm: 7500,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 202,
    },
  },
  {
    id: 'v10_5200',
    label: 'V10 90 deg 5.2L NA (Huracan/R8 Class)',
    shortLabel: 'V10 5.2L',
    reference: 'Odd-Fire/Split-Pin 90 deg V10 NA Benchmark',
    publishedPowerHp: 630,
    publishedTorqueNm: 600,
    params: {
      presetId: 'v10_5200',
      layout: 'v_angle',
      cylinderCount: 10,
      bankAngleDeg: 90,
      boreMm: 84.5,
      strokeMm: 92.8,
      conRodLengthMm: 148.0,
      compressionRatio: 12.7,
      cycleType: 'otto_4s',
      redlineRpm: 8200,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 235,
    },
  },
  {
    id: 'v12_6500',
    label: 'V12 60 deg 6.5L NA (Ferrari 812 Class)',
    shortLabel: 'V12 6.5L',
    reference: '60 deg V12 Fully Balanced NA Benchmark',
    publishedPowerHp: 789,
    publishedTorqueNm: 718,
    params: {
      presetId: 'v12_6500',
      layout: 'v_angle',
      cylinderCount: 12,
      bankAngleDeg: 60,
      boreMm: 95.0,
      strokeMm: 76.4,
      conRodLengthMm: 145.0,
      compressionRatio: 13.6,
      cycleType: 'otto_4s',
      redlineRpm: 9500,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 255,
    },
  },
  {
    id: 'boxer_6_4000',
    label: 'Boxer Flat-6 4.0L NA (911 GT3 Class)',
    shortLabel: 'Flat-6 4.0L',
    reference: '180 deg Opposed Flat-6 Balanced Benchmark',
    publishedPowerHp: 502,
    publishedTorqueNm: 470,
    params: {
      presetId: 'boxer_6_4000',
      layout: 'boxer',
      cylinderCount: 6,
      bankAngleDeg: 180,
      boreMm: 102.0,
      strokeMm: 81.5,
      conRodLengthMm: 146.0,
      compressionRatio: 13.3,
      cycleType: 'otto_4s',
      redlineRpm: 9000,
      boostBar: 0,
      valvesPerCyl: 4,
      dryMassKg: 198,
    },
  },
  {
    id: 'radial_7_air',
    label: 'Radial 7-Cyl 12.4L (Jacobs R-755 Aircraft)',
    shortLabel: 'Radial 7',
    reference: '7-Cylinder Single-Row Aircraft Radial (Taylor)',
    publishedPowerHp: 300,
    publishedTorqueNm: 960,
    params: {
      presetId: 'radial_7_air',
      layout: 'radial',
      cylinderCount: 7,
      bankAngleDeg: 360,
      boreMm: 133.4,
      strokeMm: 127.0,
      conRodLengthMm: 235.0,
      compressionRatio: 6.5,
      cycleType: 'otto_4s',
      redlineRpm: 2400,
      boostBar: 0,
      valvesPerCyl: 2,
      dryMassKg: 229,
    },
  },
];

export const DEFAULT_PISTON_ENGINE_PARAMS: PistonEngineParams = {
  ...PISTON_ENGINE_PRESETS.find((p) => p.id === 'v12_6500')!.params, // Supercar V12 6.5L default
};

function clampCylinders(layout: PistonLayout, rawCount: number): number {
  const n = Math.max(1, Math.min(12, Math.round(rawCount)));
  if (layout === 'single') return 1;
  if (layout === 'v_angle' || layout === 'boxer') {
    return Math.max(2, Math.min(12, n % 2 === 0 ? n : n + 1));
  }
  if (layout === 'radial') {
    return Math.max(3, Math.min(9, n % 2 === 1 ? n : n + 1));
  }
  return Math.max(2, Math.min(8, n));
}

export function computePistonKinematics(params: PistonEngineParams): PistonKinematicsResult {
  const n = clampCylinders(params.layout, params.cylinderCount);
  const crankRadiusMm = params.strokeMm * 0.5;
  const rodToCrankRatio = params.conRodLengthMm / Math.max(1, crankRadiusMm);
  const borePitchMm = params.boreMm * 1.18;
  const cylinders: PistonCylinderKinematics[] = [];

  let firingOrder = '1';
  let balanceSummary = 'Single-cylinder: 1st & 2nd order vertical shake';

  if (params.layout === 'single') {
    cylinders.push({
      index: 0,
      bankIndex: 0,
      axialXMm: 0,
      bankAngleRad: 0,
      crankThrowRad: 0,
      firingPhaseDeg: 0,
    });
  } else if (params.layout === 'inline') {
    const throwsDeg =
      n === 2
        ? [0, 180]
        : n === 3
          ? [0, 120, 240]
          : n === 4
            ? [0, 180, 180, 0]
            : n === 5
              ? [0, 144, 288, 72, 216]
              : Array.from({ length: n }, (_, i) => ((i * 720) / n) % 360);
    const x0 = -0.5 * (n - 1) * borePitchMm;
    for (let i = 0; i < n; i++) {
      cylinders.push({
        index: i,
        bankIndex: 0,
        axialXMm: x0 + i * borePitchMm,
        bankAngleRad: 0,
        crankThrowRad: (throwsDeg[i] * Math.PI) / 180,
        firingPhaseDeg: (i * 720) / n,
      });
    }
    firingOrder =
      n === 4 ? '1-3-4-2' : n === 6 ? '1-5-3-6-2-4' : Array.from({ length: n }, (_, i) => i + 1).join('-');
    balanceSummary =
      n === 6
        ? 'I6: Inherently balanced 1st & 2nd order forces + couples'
        : n === 4
          ? 'I4: Primary balanced; 2nd-order vertical harmonic'
          : `I${n}: Multi-throw inline balance`;
  } else if (params.layout === 'v_angle' || params.layout === 'boxer') {
    const pairs = Math.max(1, Math.floor(n / 2));
    const bankDeg = params.layout === 'boxer' ? 180 : Math.max(15, Math.min(180, params.bankAngleDeg || 90));
    const halfBankRad = ((bankDeg * 0.5) * Math.PI) / 180;
    const x0 = -0.5 * (pairs - 1) * borePitchMm * 1.05;
    const pairThrows =
      pairs === 1
        ? [0]
        : pairs === 2
          ? [0, 180]
          : pairs === 3
            ? [0, 120, 240]
            : pairs === 4
              ? [0, 90, 270, 180]
              : pairs === 5
                ? [0, 72, 144, 216, 288]
                : [0, 120, 240, 240, 120, 0];

    for (let p = 0; p < pairs; p++) {
      const baseThrowRad = ((pairThrows[p] ?? (p * 360) / pairs) * Math.PI) / 180;
      const xp = x0 + p * borePitchMm * 1.05;
      // Left bank (-halfBankRad)
      cylinders.push({
        index: p * 2,
        bankIndex: 0,
        axialXMm: xp - params.boreMm * 0.12,
        bankAngleRad: -halfBankRad,
        crankThrowRad: baseThrowRad,
        firingPhaseDeg: ((p * 2) * 720) / n,
      });
      // Right bank (+halfBankRad): Boxer uses 180-deg opposed crankpins
      cylinders.push({
        index: p * 2 + 1,
        bankIndex: 1,
        axialXMm: xp + params.boreMm * 0.12,
        bankAngleRad: halfBankRad,
        crankThrowRad: params.layout === 'boxer' ? baseThrowRad + Math.PI : baseThrowRad,
        firingPhaseDeg: ((p * 2 + 1) * 720) / n,
      });
    }
    firingOrder =
      n === 8
        ? '1-5-4-2-6-3-7-8'
        : n === 12
          ? '1-7-5-11-3-9-6-12-2-8-4-10'
          : n === 10
            ? '1-6-5-10-2-7-3-8-4-9'
            : n === 6
              ? '1-4-2-5-3-6'
              : '1-2';
    balanceSummary =
      params.layout === 'boxer'
        ? `Boxer-${n}: Opposed primary + secondary force cancellation`
        : n === 12 && Math.abs(bankDeg - 60) < 5
          ? '60 deg V12: Twin balanced I6 banks (zero free forces/couples)'
          : n === 8 && Math.abs(bankDeg - 90) < 5
            ? '90 deg Cross-Plane V8: Balanced 1st & 2nd order couples'
            : `${bankDeg} deg V${n}: Shared crankpin multi-bank kinematics`;
  } else {
    // Radial star engine (all master/articulated rods share single crank throw)
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      cylinders.push({
        index: i,
        bankIndex: i,
        axialXMm: 0,
        bankAngleRad: ang,
        crankThrowRad: 0,
        firingPhaseDeg: (i * 720) / n,
      });
    }
    firingOrder = Array.from({ length: n }, (_, i) => ((i * 2) % n) + 1).join('-');
    balanceSummary = `${n}-Cyl Radial: Odd-cylinder 4-stroke even firing every ${(720 / n).toFixed(0)} deg`;
  }

  const maxSpanX = cylinders.reduce((acc, c) => Math.max(acc, Math.abs(c.axialXMm)), 0);
  const engineLengthMm = Math.max(params.boreMm * 1.8, maxSpanX * 2 + params.boreMm * 1.6);

  return {
    cylinders,
    crankRadiusMm,
    rodToCrankRatio,
    firingOrder,
    balanceSummary,
    engineLengthMm,
  };
}

export function computePistonEngineOperatingPoint(
  params: PistonEngineParams,
  throttlePct: number,
  spoolOverride?: number
): PistonEngineSummary {
  const kin = computePistonKinematics(params);
  const n = kin.cylinders.length;
  const boreM = params.boreMm / 1000;
  const strokeM = params.strokeMm / 1000;
  const dispM3 = n * (Math.PI / 4) * boreM * boreM * strokeM;
  const displacementCc = dispM3 * 1e6;
  const displacementL = dispM3 * 1000;

  const idleRpm = Math.max(
    650,
    Math.min(2200, Math.round(750 + 35000 / Math.max(40, params.strokeMm) - 22 * n))
  );
  const thr = Math.max(0, Math.min(100, throttlePct));
  const targetSpool = idleRpm / params.redlineRpm + (1 - idleRpm / params.redlineRpm) * (thr / 100);
  const effectiveSpool = spoolOverride !== undefined ? Math.max(0, spoolOverride) : targetSpool;
  const liveRpm = effectiveSpool <= 0.004 ? 0 : Math.round(params.redlineRpm * effectiveSpool);

  const boreStrokeRatio = params.boreMm / Math.max(1, params.strokeMm);
  const rodStrokeRatio = params.conRodLengthMm / Math.max(1, params.strokeMm);
  const meanPistonSpeedMs = (2 * strokeM * liveRpm) / 60;
  const omega = (2 * Math.PI * liveRpm) / 60;
  const crankRm = strokeM * 0.5;
  const peakPistonAccelG =
    (crankRm * omega * omega * (1 + 1 / Math.max(1.1, kin.rodToCrankRatio))) / 9.80665;

  // Otto / Diesel cycle thermal efficiency (Heywood Ch. 5)
  const gamma = params.cycleType === 'diesel_4s' ? 1.33 : 1.3;
  const etaIdeal = 1 - Math.pow(Math.max(4, params.compressionRatio), 1 - gamma);
  const etaIndicated = (params.cycleType === 'otto_2s' ? 0.68 : 0.8) * etaIdeal;

  // Volumetric efficiency curve peaking near 78% redline
  const rpmRatio = liveRpm / Math.max(1000, params.redlineRpm);
  const baseVe =
    params.valvesPerCyl >= 4 ? 1.02 : 0.86;
  const etaVol =
    liveRpm === 0
      ? 0
      : Math.max(0.45, Math.min(1.06, baseVe * (0.72 + 0.56 * rpmRatio - 0.36 * rpmRatio * rpmRatio)));

  const mapBar = 1.01325 * (0.35 + 0.65 * (thr / 100)) + Math.max(0, params.boostBar) * Math.pow(rpmRatio, 1.3);
  const rhoAir = (mapBar * 1e5) / (287.05 * (298 + Math.max(0, params.boostBar) * 32));
  const strokesPerCycle = params.cycleType === 'otto_2s' ? 1 : 2;
  const airMassFlowKgS = (rhoAir * dispM3 * etaVol * (liveRpm / 60)) / strokesPerCycle;

  const far = params.cycleType === 'diesel_4s' ? 0.045 : 0.068;
  const lhv = params.cycleType === 'diesel_4s' ? 42.6e6 : 43.4e6;
  const fuelFlowKgS = airMassFlowKgS * far;
  const fuelFlowLhr = (fuelFlowKgS / (params.cycleType === 'diesel_4s' ? 835 : 745)) * 3600 * 1000;

  // Chen-Flynn FMEP (bar)
  const pMaxBar = Math.max(15, mapBar * Math.pow(params.compressionRatio, 1.28) * 1.45);
  const fmepBar = 0.42 + 0.005 * pMaxBar + 0.085 * meanPistonSpeedMs + 0.0008 * meanPistonSpeedMs * meanPistonSpeedMs;
  const imepBar =
    liveRpm === 0
      ? 0
      : ((fuelFlowKgS * lhv * etaIndicated) / Math.max(1e-6, (dispM3 * (liveRpm / 60)) / strokesPerCycle)) / 1e5;
  const bmepBar = Math.max(0, imepBar - fmepBar);
  const mechanicalEfficiencyPct = imepBar > 0.1 ? (bmepBar / imepBar) * 100 : 0;

  const brakePowerW = (bmepBar * 1e5 * dispM3 * (liveRpm / 60)) / strokesPerCycle;
  const brakePowerKw = brakePowerW / 1000;
  const brakePowerHp = brakePowerW / 745.69987;
  const brakeTorqueNm = omega > 1 ? brakePowerW / omega : 0;
  const bsfcGKh = brakePowerKw > 0.2 ? (fuelFlowKgS * 1000 * 3600) / brakePowerKw : 0;
  const specificPowerHpL = brakePowerHp / Math.max(0.05, displacementL);

  return {
    liveRpm,
    idleRpm,
    displacementCc,
    displacementL,
    boreStrokeRatio,
    rodStrokeRatio,
    meanPistonSpeedMs,
    peakPistonAccelG,
    volumetricEfficiencyPct: etaVol * 100,
    thermalEfficiencyPct: etaIndicated * 100,
    mechanicalEfficiencyPct,
    imepBar,
    fmepBar,
    bmepBar,
    airMassFlowKgS,
    fuelFlowKgS,
    fuelFlowLhr,
    brakePowerKw,
    brakePowerHp,
    brakeTorqueNm,
    bsfcGKh,
    specificPowerHpL,
    firingOrder: kin.firingOrder,
    balanceSummary: kin.balanceSummary,
  };
}

function iceCheck(opts: {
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
    reason: `Within Heywood ICE envelope (${rec}).`,
    recommendedRange: rec,
    reference: opts.reference,
  };
}

export function evaluatePistonEngineHealth(params: PistonEngineParams): SystemDesignHealth {
  const full = computePistonEngineOperatingPoint(params, 100);
  const fields: Record<string, ParameterHealthCheck> = {};

  fields.compressionRatio = iceCheck({
    key: 'compressionRatio',
    label: 'Compression Ratio',
    value: params.compressionRatio,
    unit: ':1',
    optMin: params.cycleType === 'diesel_4s' ? 14.0 : 6.0,
    optMax: params.cycleType === 'diesel_4s' ? 21.0 : params.boostBar > 0.5 ? 11.0 : 14.2,
    critMin: 5.0,
    critMax: params.cycleType === 'diesel_4s' ? 24.0 : 16.0,
    lowMsg: 'Low compression ratio reduces Otto/Diesel thermal efficiency.',
    overMsg: 'High compression ratio increases knock / detonation risk under load.',
    reference: 'Heywood Ch. 5 & 9 Knock-Limited Compression Envelope',
  });

  const systemChecks: ParameterHealthCheck[] = [
    iceCheck({
      key: 'ice_piston_speed',
      label: 'Mean Piston Speed (Sp)',
      value: Number(full.meanPistonSpeedMs.toFixed(2)),
      unit: 'm/s',
      optMin: 5,
      optMax: 25.5,
      critMin: 2,
      critMax: 28.5,
      lowMsg: 'Low mean piston speed.',
      overMsg: 'Sp > 25.5 m/s exceeds standard forged piston ring & intake choke limits.',
      reference: 'Heywood / Bosch Mean Piston Speed Limit (<= 25 m/s)',
    }),
    iceCheck({
      key: 'ice_rod_stroke',
      label: 'Con-Rod / Stroke Ratio',
      value: Number(full.rodStrokeRatio.toFixed(2)),
      unit: '',
      optMin: 1.45,
      optMax: 2.3,
      critMin: 1.25,
      critMax: 2.8,
      lowMsg: 'Short rod/stroke ratio (< 1.45) causes high piston side-thrust & skirt wear.',
      overMsg: 'Very long con-rod increases deck height and reciprocating inertia.',
      reference: 'Taylor Internal Combustion Engine (L/S = 1.5 to 2.1)',
    }),
    iceCheck({
      key: 'ice_bmep',
      label: 'Peak BMEP',
      value: Number(full.bmepBar.toFixed(1)),
      unit: 'bar',
      optMin: 6,
      optMax: 28,
      critMin: 3,
      critMax: 34,
      lowMsg: 'Low BMEP indicates under-filled cylinder volumetric efficiency.',
      overMsg: 'Extreme BMEP requires reinforced forged block, head studs & intercooling.',
      reference: 'Heywood Ch. 2 BMEP (NA 9-14 bar, Turbo 18-28 bar)',
    }),
    iceCheck({
      key: 'ice_tdc_accel',
      label: 'Peak TDC Piston Accel',
      value: Math.round(full.peakPistonAccelG),
      unit: 'g',
      optMin: 50,
      optMax: 5000,
      critMin: 10,
      critMax: 8500,
      lowMsg: 'Low reciprocating inertia.',
      overMsg: 'High TDC tensile load requires forged H-beam/titanium connecting rods.',
      reference: 'Bosch Automotive Handbook & High-Revving Con-Rod Tensile Limit',
    }),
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
        ? `${criticalCount} ICE mechanical limit(s) violated`
        : warningCount > 0
          ? `${warningCount} ICE parameter(s) outside journal envelope`
          : 'All reciprocating ICE kinematics & thermodynamics optimal',
    optimalCount,
    warningCount,
    criticalCount,
    fields,
    systemChecks,
    coupledRecommendations,
  };
}
