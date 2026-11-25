import { PISTON_ENGINE_PRESETS, resolveValvetrainArchitecture } from '@/modules/piston-engine/pistonEngine';
import type {
  CamEngineConfigId,
  CamLobePlacement,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamshaftShaftSpec,
  CamValvetrainArch,
} from './types';

interface EngineLayoutDescriptor {
  isVOrBoxer: boolean;
  isBoxer: boolean;
  bankAngleDeg: number;
  firingPhasesDeg: number[];
  firingOrder: string;
}

export function describeCamEngineConfig(
  config: CamEngineConfigId,
  customBankDeg?: number
): EngineLayoutDescriptor {
  switch (config) {
    case 'single_1':
      return {
        isVOrBoxer: false,
        isBoxer: false,
        bankAngleDeg: 0,
        firingPhasesDeg: [0],
        firingOrder: '1 (Single-Cylinder 720 degCA)',
      };
    case 'inline_2':
      return {
        isVOrBoxer: false,
        isBoxer: false,
        bankAngleDeg: 0,
        firingPhasesDeg: [0, 180],
        firingOrder: '1-2 (180 deg Parallel-Twin)',
      };
    case 'inline_4':
      return {
        isVOrBoxer: false,
        isBoxer: false,
        bankAngleDeg: 0,
        firingPhasesDeg: [0, 540, 180, 360],
        firingOrder: '1-3-4-2',
      };
    case 'inline_6':
      return {
        isVOrBoxer: false,
        isBoxer: false,
        bankAngleDeg: 0,
        firingPhasesDeg: [0, 480, 240, 600, 120, 360],
        firingOrder: '1-5-3-6-2-4',
      };
    case 'v_twin':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 90,
        firingPhasesDeg: [0, 450],
        firingOrder: '1-2 (Odd-Fire 90 deg V-Twin)',
      };
    case 'v4':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 65,
        firingPhasesDeg: [0, 180, 360, 540],
        firingOrder: '1-3-2-4 (V4)',
      };
    case 'v6':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 60,
        firingPhasesDeg: [0, 120, 240, 360, 480, 600],
        firingOrder: '1-4-2-5-3-6',
      };
    case 'v8':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 90,
        firingPhasesDeg: [0, 90, 450, 270, 540, 360, 630, 180],
        firingOrder: '1-5-4-2-6-3-7-8 (Cross-Plane V8)',
      };
    case 'v10':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 90,
        firingPhasesDeg: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648],
        firingOrder: '1-6-5-10-2-7-3-8-4-9',
      };
    case 'v12':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 60,
        firingPhasesDeg: [0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660],
        firingOrder: '1-7-5-11-3-9-6-12-2-8-4-10',
      };
    case 'boxer_4':
      return {
        isVOrBoxer: true,
        isBoxer: true,
        bankAngleDeg: 180,
        firingPhasesDeg: [0, 180, 360, 540],
        firingOrder: '1-3-2-4 (Flat-4 Boxer)',
      };
    case 'boxer_6':
      return {
        isVOrBoxer: true,
        isBoxer: true,
        bankAngleDeg: 180,
        firingPhasesDeg: [0, 120, 240, 360, 480, 600],
        firingOrder: '1-6-2-4-3-5 (Flat-6 Boxer)',
      };
  }
}

export function getCylinderCountForConfig(config: CamEngineConfigId): number {
  switch (config) {
    case 'single_1':
      return 1;
    case 'inline_2':
    case 'v_twin':
      return 2;
    case 'inline_4':
    case 'v4':
    case 'boxer_4':
      return 4;
    case 'inline_6':
    case 'v6':
    case 'boxer_6':
      return 6;
    case 'v8':
      return 8;
    case 'v10':
      return 10;
    case 'v12':
      return 12;
  }
}

/**
 * Construct multi-camshaft 3D assembly coordinates & per-lobe cam phase angles (degCam)
 * respecting I2..V12, Boxer-4/6, and SOHC/DOHC/OHV valvetrain topology.
 */
export function buildCamshaftAssemblySpec(params: CamshaftDesignParams): CamshaftAssemblySpec {
  const desc = describeCamEngineConfig(params.engineConfig, params.bankAngleDeg);
  const cylCount = getCylinderCountForConfig(params.engineConfig);
  const pitchMm = Math.max(params.boreMm * 1.16, params.lobeSpacingMm * 3.15);
  const eclDegCA = params.lobeSeparationAngleDegCam * 2 - params.intakeCenterlineDegCA;
  // Align Cylinder #1 lobes with 4-stroke cycleSeries720 (0 degCA = Combustion TDC, 360 degCA = Overlap TDC)
  const inShiftDegCam = 180 + params.intakeCenterlineDegCA * 0.5 + params.lobeAngularTrimDegCam;
  const exShiftDegCam = 180 - eclDegCA * 0.5 + params.lobeAngularTrimDegCam;

  interface CylEntry {
    cylIdx: number;
    bankIdx: number;
    xMm: number;
    firingDeg: number;
  }
  const cylinders: CylEntry[] = [];

  if (!desc.isVOrBoxer) {
    const x0 = -0.5 * (cylCount - 1) * pitchMm;
    for (let i = 0; i < cylCount; i++) {
      cylinders.push({
        cylIdx: i,
        bankIdx: 0,
        xMm: x0 + i * pitchMm,
        firingDeg: desc.firingPhasesDeg[i] ?? (i * 720) / cylCount,
      });
    }
  } else {
    const pairs = Math.floor(cylCount / 2);
    const x0 = -0.5 * (pairs - 1) * pitchMm * 1.05;
    for (let p = 0; p < pairs; p++) {
      const xp = x0 + p * pitchMm * 1.05;
      cylinders.push({
        cylIdx: p * 2,
        bankIdx: 0,
        xMm: xp - params.boreMm * 0.12,
        firingDeg: desc.firingPhasesDeg[p * 2] ?? (p * 2 * 720) / cylCount,
      });
      cylinders.push({
        cylIdx: p * 2 + 1,
        bankIdx: 1,
        xMm: xp + params.boreMm * 0.12,
        firingDeg: desc.firingPhasesDeg[p * 2 + 1] ?? ((p * 2 + 1) * 720) / cylCount,
      });
    }
  }

  const xMin = Math.min(...cylinders.map((c) => c.xMm)) - params.lobeSpacingMm * 1.4;
  const xMax = Math.max(...cylinders.map((c) => c.xMm)) + params.lobeSpacingMm * 1.8;
  const lengthMm = Math.max(params.engineConfig === 'single_1' ? 72 : 90, xMax - xMin);
  const bankSpreadDeg = desc.isBoxer ? 180 : desc.bankAngleDeg;
  const halfBankRad = ((bankSpreadDeg * 0.5) * Math.PI) / 180;
  const headHeightAboveCrankMm = Math.max(145, params.strokeMm * 0.5 + params.conRodLengthMm * 1.15);
  const camCenterSpacingMm = params.boreMm * 0.72;
  const halfLobeSpace = params.lobeSpacingMm * 0.5;

  const shafts: CamshaftShaftSpec[] = [];

  if (params.valvetrainArch === 'ohv') {
    // 1 single Cam-in-Block shaft along engine centerline serving all banks
    const lobes: CamLobePlacement[] = [];
    for (const c of cylinders) {
      const baseCamDeg = c.firingDeg * 0.5;
      lobes.push({
        id: `ohv_in_${c.cylIdx}`,
        cylinderIndex: c.cylIdx,
        bankIndex: c.bankIdx,
        kind: 'intake',
        axialXMm: c.xMm - halfLobeSpace,
        camPhaseDeg: baseCamDeg + inShiftDegCam,
        crankFiringDeg: c.firingDeg,
      });
      lobes.push({
        id: `ohv_ex_${c.cylIdx}`,
        cylinderIndex: c.cylIdx,
        bankIndex: c.bankIdx,
        kind: 'exhaust',
        axialXMm: c.xMm + halfLobeSpace,
        camPhaseDeg: baseCamDeg + exShiftDegCam,
        crankFiringDeg: c.firingDeg,
      });
    }
    const journalsXMm = buildJournalPositions(xMin, xMax, desc.isVOrBoxer ? Math.floor(cylCount / 2) + 1 : cylCount + 1);
    shafts.push({
      id: 'cam_valley_ohv',
      label: 'Cam-in-Block (OHV Valley)',
      bankIndex: 0,
      role: 'combined',
      positionOffsetMm: [0, Math.max(82, params.strokeMm * 0.85), 0],
      bankAngleRad: 0,
      lengthMm,
      xStartMm: xMin,
      xEndMm: xMax,
      lobes,
      journalsXMm,
    });
  } else if (params.valvetrainArch === 'sohc') {
    const bankList = desc.isVOrBoxer ? [0, 1] : [0];
    for (const bIdx of bankList) {
      const bankRad = desc.isVOrBoxer ? (bIdx === 0 ? -halfBankRad : halfBankRad) : 0;
      const bankCyls = cylinders.filter((c) => c.bankIdx === bIdx);
      const lobes: CamLobePlacement[] = [];
      for (const c of bankCyls) {
        const baseCamDeg = c.firingDeg * 0.5;
        lobes.push({
          id: `sohc_b${bIdx}_in_${c.cylIdx}`,
          cylinderIndex: c.cylIdx,
          bankIndex: bIdx,
          kind: 'intake',
          axialXMm: c.xMm - halfLobeSpace,
          camPhaseDeg: baseCamDeg + inShiftDegCam,
          crankFiringDeg: c.firingDeg,
        });
        lobes.push({
          id: `sohc_b${bIdx}_ex_${c.cylIdx}`,
          cylinderIndex: c.cylIdx,
          bankIndex: bIdx,
          kind: 'exhaust',
          axialXMm: c.xMm + halfLobeSpace,
          camPhaseDeg: baseCamDeg + exShiftDegCam,
          crankFiringDeg: c.firingDeg,
        });
      }
      const uy = Math.cos(bankRad);
      const uz = Math.sin(bankRad);
      shafts.push({
        id: `cam_sohc_b${bIdx}`,
        label: desc.isVOrBoxer ? `Bank ${bIdx + 1} SOHC Cam` : 'SOHC Overhead Cam',
        bankIndex: bIdx,
        role: 'combined',
        positionOffsetMm: [0, headHeightAboveCrankMm * uy, headHeightAboveCrankMm * uz],
        bankAngleRad: bankRad,
        lengthMm,
        xStartMm: xMin,
        xEndMm: xMax,
        lobes,
        journalsXMm: buildJournalPositions(xMin, xMax, bankCyls.length + 1),
      });
    }
  } else {
    // DOHC: 2 independent Intake & Exhaust camshafts per cylinder bank
    const bankList = desc.isVOrBoxer ? [0, 1] : [0];
    for (const bIdx of bankList) {
      const bankRad = desc.isVOrBoxer ? (bIdx === 0 ? -halfBankRad : halfBankRad) : 0;
      const bankCyls = cylinders.filter((c) => c.bankIdx === bIdx);
      const uy = Math.cos(bankRad);
      const uz = Math.sin(bankRad);
      const wy = -uz;
      const wz = uy;
      const zSign = desc.isVOrBoxer && bIdx === 1 ? -1 : 1;

      for (const role of ['intake', 'exhaust'] as const) {
        const zOff = zSign * (role === 'intake' ? camCenterSpacingMm * 0.5 : -camCenterSpacingMm * 0.5);
        const shiftDegCam = role === 'intake' ? inShiftDegCam : exShiftDegCam;
        const lobes: CamLobePlacement[] = bankCyls.map((c) => ({
          id: `dohc_b${bIdx}_${role}_${c.cylIdx}`,
          cylinderIndex: c.cylIdx,
          bankIndex: bIdx,
          kind: role,
          axialXMm: c.xMm,
          camPhaseDeg: c.firingDeg * 0.5 + shiftDegCam,
          crankFiringDeg: c.firingDeg,
        }));
        shafts.push({
          id: `cam_dohc_b${bIdx}_${role}`,
          label: `${desc.isVOrBoxer ? `Bank ${bIdx + 1} ` : ''}${role === 'intake' ? 'Intake' : 'Exhaust'} Cam`,
          bankIndex: bIdx,
          role,
          positionOffsetMm: [
            0,
            headHeightAboveCrankMm * uy + zOff * wy,
            headHeightAboveCrankMm * uz + zOff * wz,
          ],
          bankAngleRad: bankRad,
          lengthMm,
          xStartMm: xMin,
          xEndMm: xMax,
          lobes,
          journalsXMm: buildJournalPositions(xMin, xMax, bankCyls.length + 1),
        });
      }
    }
  }

  return {
    shafts,
    firingOrder: desc.firingOrder,
    totalCamshaftCount: shafts.length,
    totalLobeCount: shafts.reduce((acc, s) => acc + s.lobes.length, 0),
    maxShaftLengthMm: Math.max(...shafts.map((s) => s.lengthMm)),
  };
}

function buildJournalPositions(xMin: number, xMax: number, count: number): number[] {
  const n = Math.max(2, count);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(xMin + ((xMax - xMin) * i) / (n - 1));
  }
  return out;
}

/**
 * Compute swept engine displacement in cubic centimeters (cc).
 * V_d = (pi / 4) * B^2 * S * N_cyl / 1000 [cc].
 */
export function computeEngineDisplacementCc(
  boreMm: number,
  strokeMm: number,
  cylinderCount: number
): number {
  const safeBore = Math.max(10, boreMm);
  const safeStroke = Math.max(10, strokeMm);
  const safeCyl = Math.max(1, Math.round(cylinderCount));
  return ((Math.PI * 0.25 * safeBore * safeBore * safeStroke) / 1000) * safeCyl;
}

export interface CamTargetEngineProfile {
  id: string;
  label: string;
  shortLabel: string;
  category: 'motorcycle_single' | 'motorcycle_twin' | 'automotive_piston';
  pistonStudioPresetId: string | null;
  engineConfig: CamEngineConfigId;
  valvetrainArch: CamValvetrainArch;
  cylinderCount: number;
  bankAngleDeg: number;
  boreMm: number;
  strokeMm: number;
  conRodLengthMm: number;
  staticCompressionRatio: number;
  intakeValveDiaMm: number;
  exhaustValveDiaMm: number;
  designRpm: number;
  baseCircleDiameterMm: number;
  shaftDiameterMm: number;
  journalDiameterMm: number;
  sourceReference: string;
}

function mapPistonPresetLayout(
  layout: string,
  cylinderCount: number
): CamEngineConfigId {
  if (layout === 'single' || cylinderCount === 1) return 'single_1';
  if (layout === 'inline') {
    if (cylinderCount === 2) return 'inline_2';
    return cylinderCount >= 6 ? 'inline_6' : 'inline_4';
  }
  if (layout === 'boxer') {
    return cylinderCount <= 4 ? 'boxer_4' : 'boxer_6';
  }
  if (layout === 'v_angle') {
    if (cylinderCount <= 2) return 'v_twin';
    if (cylinderCount === 4) return 'v4';
    if (cylinderCount === 6) return 'v6';
    if (cylinderCount === 8) return 'v8';
    if (cylinderCount === 10) return 'v10';
    return 'v12';
  }
  return 'v8';
}

const MOTORCYCLE_TARGET_ENGINE_PROFILES: CamTargetEngineProfile[] = [
  {
    id: 'single_110_beat',
    label: '1-Cyl 110cc SOHC 2V - Honda BeAT eSP (47.0 x 63.1 mm, CR 10.0:1)',
    shortLabel: '1-Cyl 110cc BeAT',
    category: 'motorcycle_single',
    pistonStudioPresetId: 'single_250',
    engineConfig: 'single_1',
    valvetrainArch: 'sohc',
    cylinderCount: 1,
    bankAngleDeg: 0,
    boreMm: 47.0,
    strokeMm: 63.1,
    conRodLengthMm: 102.0,
    staticCompressionRatio: 10.0,
    intakeValveDiaMm: 25.5,
    exhaustValveDiaMm: 21.0,
    designRpm: 8500,
    baseCircleDiameterMm: 26.8,
    shaftDiameterMm: 18.0,
    journalDiameterMm: 28.0,
    sourceReference: 'Honda K1A Service Manual (109.5 cc)',
  },
  {
    id: 'single_125_vario',
    label: '1-Cyl 125cc SOHC 2V - Honda Vario 125 eSP (52.4 x 57.9 mm, CR 11.0:1)',
    shortLabel: '1-Cyl 125cc Vario',
    category: 'motorcycle_single',
    pistonStudioPresetId: 'single_250',
    engineConfig: 'single_1',
    valvetrainArch: 'sohc',
    cylinderCount: 1,
    bankAngleDeg: 0,
    boreMm: 52.4,
    strokeMm: 57.9,
    conRodLengthMm: 101.0,
    staticCompressionRatio: 11.0,
    intakeValveDiaMm: 26.0,
    exhaustValveDiaMm: 21.0,
    designRpm: 8500,
    baseCircleDiameterMm: 27.0,
    shaftDiameterMm: 18.0,
    journalDiameterMm: 28.0,
    sourceReference: 'Honda K60/K2V Service Manual (124.8 cc, 11.1 PS @ 8500 RPM)',
  },
  {
    id: 'single_150_satria',
    label: '1-Cyl 150cc DOHC 4V - Suzuki Satria F150 FI (62.0 x 48.8 mm, CR 11.5:1)',
    shortLabel: '1-Cyl 150cc Satria',
    category: 'motorcycle_single',
    pistonStudioPresetId: 'single_250',
    engineConfig: 'single_1',
    valvetrainArch: 'dohc',
    cylinderCount: 1,
    bankAngleDeg: 0,
    boreMm: 62.0,
    strokeMm: 48.8,
    conRodLengthMm: 95.0,
    staticCompressionRatio: 11.5,
    intakeValveDiaMm: 24.0,
    exhaustValveDiaMm: 21.0,
    designRpm: 11500,
    baseCircleDiameterMm: 27.6,
    shaftDiameterMm: 18.0,
    journalDiameterMm: 22.0,
    sourceReference: 'Suzuki FU150SC Service Manual (147.3 cc)',
  },
  {
    id: 'single_155_vva',
    label: '1-Cyl 155cc SOHC 4V - Sport/Scooter 155 VVA Class (58.0 x 58.7 mm, CR 11.6:1)',
    shortLabel: '1-Cyl 155cc 4V',
    category: 'motorcycle_single',
    pistonStudioPresetId: 'single_250',
    engineConfig: 'single_1',
    valvetrainArch: 'sohc',
    cylinderCount: 1,
    bankAngleDeg: 0,
    boreMm: 58.0,
    strokeMm: 58.7,
    conRodLengthMm: 100.0,
    staticCompressionRatio: 11.6,
    intakeValveDiaMm: 20.5,
    exhaustValveDiaMm: 17.5,
    designRpm: 10500,
    baseCircleDiameterMm: 27.4,
    shaftDiameterMm: 18.5,
    journalDiameterMm: 29.0,
    sourceReference: '155cc Liquid-Cooled SOHC 4V Spec (155.1 cc, 58.0 x 58.7 mm)',
  },
  {
    id: 'single_160_vario',
    label: '1-Cyl 160cc SOHC 4V - Honda Vario 160 eSP+ (60.0 x 55.5 mm, CR 12.0:1)',
    shortLabel: '1-Cyl 160cc Vario',
    category: 'motorcycle_single',
    pistonStudioPresetId: 'single_250',
    engineConfig: 'single_1',
    valvetrainArch: 'sohc',
    cylinderCount: 1,
    bankAngleDeg: 0,
    boreMm: 60.0,
    strokeMm: 55.5,
    conRodLengthMm: 100.0,
    staticCompressionRatio: 12.0,
    intakeValveDiaMm: 20.0,
    exhaustValveDiaMm: 17.5,
    designRpm: 9200,
    baseCircleDiameterMm: 27.6,
    shaftDiameterMm: 18.5,
    journalDiameterMm: 30.0,
    sourceReference: 'Honda K2S Service Manual (156.9 cc)',
  },
  {
    id: 'single_200_drag_boreup',
    label: '1-Cyl 200cc Drag Bore-Up 2V/4V Class (66.0 x 58.0 mm, CR 12.6:1)',
    shortLabel: '1-Cyl 200cc Drag',
    category: 'motorcycle_single',
    pistonStudioPresetId: 'single_250',
    engineConfig: 'single_1',
    valvetrainArch: 'sohc',
    cylinderCount: 1,
    bankAngleDeg: 0,
    boreMm: 66.0,
    strokeMm: 58.0,
    conRodLengthMm: 102.0,
    staticCompressionRatio: 12.6,
    intakeValveDiaMm: 31.0,
    exhaustValveDiaMm: 26.0,
    designRpm: 11500,
    baseCircleDiameterMm: 28.0,
    shaftDiameterMm: 19.0,
    journalDiameterMm: 30.0,
    sourceReference: 'Indonesian 200cc Drag Bore-Up Reference (198.4 cc, 66.0 x 58.0 mm)',
  },
  {
    id: 'inline_2_250_ninja',
    label: 'Inline-2 250cc DOHC 8V - Kawasaki Ninja 250 (62.0 x 41.2 mm, CR 11.6:1)',
    shortLabel: 'I2 250cc Ninja',
    category: 'motorcycle_twin',
    pistonStudioPresetId: 'inline_2_650',
    engineConfig: 'inline_2',
    valvetrainArch: 'dohc',
    cylinderCount: 2,
    bankAngleDeg: 0,
    boreMm: 62.0,
    strokeMm: 41.2,
    conRodLengthMm: 92.0,
    staticCompressionRatio: 11.6,
    intakeValveDiaMm: 24.0,
    exhaustValveDiaMm: 20.5,
    designRpm: 12500,
    baseCircleDiameterMm: 28.0,
    shaftDiameterMm: 19.0,
    journalDiameterMm: 23.0,
    sourceReference: 'Kawasaki EX250P Service Manual (249.0 cc)',
  },
  {
    id: 'inline_2_250_cbr250rr',
    label: 'Inline-2 250cc DOHC 8V - Honda CBR250RR MC51 (62.0 x 41.4 mm, CR 12.5:1)',
    shortLabel: 'I2 250cc CBR250RR',
    category: 'motorcycle_twin',
    pistonStudioPresetId: 'inline_2_650',
    engineConfig: 'inline_2',
    valvetrainArch: 'dohc',
    cylinderCount: 2,
    bankAngleDeg: 0,
    boreMm: 62.0,
    strokeMm: 41.4,
    conRodLengthMm: 92.0,
    staticCompressionRatio: 12.5,
    intakeValveDiaMm: 24.0,
    exhaustValveDiaMm: 21.5,
    designRpm: 13500,
    baseCircleDiameterMm: 27.0,
    shaftDiameterMm: 19.0,
    journalDiameterMm: 23.0,
    sourceReference: 'Honda MC51 2023-2025 Manual (249.7 cc)',
  },
];

const PISTON_STUDIO_TARGET_PROFILES: CamTargetEngineProfile[] = PISTON_ENGINE_PRESETS.filter(
  (p) => p.params.layout !== 'radial'
).map((found) => {
  const p = found.params;
  const vt = resolveValvetrainArchitecture(p);
  const valvetrainArch: CamValvetrainArch =
    vt === 'ohv_pushrod' ? 'ohv' : vt === 'sohc' ? 'sohc' : 'dohc';
  const engineConfig = mapPistonPresetLayout(p.layout, p.cylinderCount);
  const cylCount = getCylinderCountForConfig(engineConfig);
  const baseCircle = Number(Math.max(24, p.boreMm * 0.38).toFixed(1));
  const shaftDia = Math.min(baseCircle - 6, Number(Math.max(16, p.boreMm * 0.25).toFixed(1)));
  return {
    id: found.id,
    label: found.label,
    shortLabel: found.shortLabel,
    category: 'automotive_piston',
    pistonStudioPresetId: found.id,
    engineConfig,
    valvetrainArch,
    cylinderCount: cylCount,
    bankAngleDeg: p.bankAngleDeg,
    boreMm: p.boreMm,
    strokeMm: p.strokeMm,
    conRodLengthMm: p.conRodLengthMm,
    staticCompressionRatio: p.compressionRatio,
    intakeValveDiaMm: Number((p.boreMm * (valvetrainArch === 'dohc' ? 0.405 : 0.46)).toFixed(1)),
    exhaustValveDiaMm: Number((p.boreMm * (valvetrainArch === 'dohc' ? 0.345 : 0.39)).toFixed(1)),
    designRpm: p.redlineRpm,
    baseCircleDiameterMm: baseCircle,
    shaftDiameterMm: shaftDia,
    journalDiameterMm: Number(Math.max(24, p.boreMm * 0.36).toFixed(1)),
    sourceReference: `CraftLab Piston Studio (${found.shortLabel})`,
  };
});

/**
 * Combined Target Engine Catalog covering Indonesian small-displacement 110cc-250cc motorcycles
 * alongside all 15 non-radial CraftLab Piston Studio engine architectures.
 */
export const CAM_TARGET_ENGINE_PROFILES: CamTargetEngineProfile[] = [
  ...MOTORCYCLE_TARGET_ENGINE_PROFILES,
  ...PISTON_STUDIO_TARGET_PROFILES,
];

/** Map an existing CraftLab Piston Engine or small-displacement target preset to Camshaft Designer parameters. */
export function applyPistonPresetToCamParams(
  current: CamshaftDesignParams,
  pistonPresetId: string
): CamshaftDesignParams {
  if (pistonPresetId === 'custom_target_engine') {
    return {
      ...current,
      targetEnginePresetId: 'custom_target_engine',
    };
  }

  const profile = CAM_TARGET_ENGINE_PROFILES.find((e) => e.id === pistonPresetId);
  if (!profile) return current;

  const safeMaxCoreBore = Math.max(0, Number((profile.shaftDiameterMm - 8).toFixed(1)));
  const clampedCoreBore = Math.min(current.shaftCoreBoreMm ?? 0, safeMaxCoreBore);

  return {
    ...current,
    targetEnginePresetId: profile.id,
    engineConfig: profile.engineConfig,
    valvetrainArch: profile.valvetrainArch,
    cylinderCount: profile.cylinderCount,
    bankAngleDeg: profile.bankAngleDeg,
    boreMm: profile.boreMm,
    strokeMm: profile.strokeMm,
    conRodLengthMm: profile.conRodLengthMm,
    staticCompressionRatio: profile.staticCompressionRatio,
    intakeValveDiaMm: profile.intakeValveDiaMm,
    exhaustValveDiaMm: profile.exhaustValveDiaMm,
    designRpm: profile.designRpm,
    baseCircleDiameterMm: profile.baseCircleDiameterMm,
    shaftDiameterMm: profile.shaftDiameterMm,
    shaftCoreBoreMm: clampedCoreBore,
    journalDiameterMm: profile.journalDiameterMm,
  };
}
