import { CAM_FUEL_CHEMISTRY, CAM_MATERIALS, computeCamshaftAnalysis } from './camMath';
import { buildCamshaftAssemblySpec } from './camEngineLayout';
import { evaluateCamshaftHealth } from './camValidation';
import { withPhysicalSpringGeometry } from './presets';
import type {
  CamFuelTypeId,
  CamMaterialId,
  CamOilGradeId,
  CamshaftDesignParams,
} from './types';

export type CamTuningStageId = 'oem' | 'stage1_street' | 'stage2_roadrace' | 'stage3_drag';

export interface CamTuningStageMeta {
  id: CamTuningStageId;
  label: string;
  shortLabel: string;
  description: string;
}

export const CAM_TUNING_STAGES: readonly CamTuningStageMeta[] = [
  {
    id: 'oem',
    label: 'OEM',
    shortLabel: 'OEM',
    description: 'Restore baseline factory timing, lift, springs, RPM, alloy, and fuel.',
  },
  {
    id: 'stage1_street',
    label: 'Stage 1',
    shortLabel: 'Stage 1 Harian',
    description: 'Daily street profile with broader midrange torque and mild spring upgrade.',
  },
  {
    id: 'stage2_roadrace',
    label: 'Stage 2',
    shortLabel: 'Stage 2 Road Race',
    description: 'Road race / track profile with higher lift, stiffer springs, and lighter mass.',
  },
  {
    id: 'stage3_drag',
    label: 'Stage 3 Drag',
    shortLabel: 'Stage 3 Drag',
    description: 'Full drag/race tune with billet core, high-RPM springs, and knock-safe fuel.',
  },
];

interface StageRecipe {
  durationAddDegCA: number;
  lsaShiftDegCam: number;
  minLsaDegCam: number;
  liftScale: number;
  rpmScale: number;
  springScale: number;
  massScale: number;
  minMaterial: CamMaterialId;
  minOil: CamOilGradeId;
  minZddp: number;
}

const PETROL_RECIPES: Record<Exclude<CamTuningStageId, 'oem'>, StageRecipe> = {
  stage1_street: {
    durationAddDegCA: 10,
    lsaShiftDegCam: -1.5,
    minLsaDegCam: 102,
    liftScale: 1.08,
    rpmScale: 1.12,
    springScale: 1.2,
    massScale: 1.0,
    minMaterial: 'sae_4140_nitrided',
    minOil: '5w30',
    minZddp: 1000,
  },
  stage2_roadrace: {
    durationAddDegCA: 22,
    lsaShiftDegCam: -3.0,
    minLsaDegCam: 102,
    liftScale: 1.15,
    rpmScale: 1.22,
    springScale: 1.4,
    massScale: 0.9,
    minMaterial: 'sae_4140_nitrided',
    minOil: '10w40',
    minZddp: 1150,
  },
  stage3_drag: {
    durationAddDegCA: 36,
    lsaShiftDegCam: -4.5,
    minLsaDegCam: 102,
    liftScale: 1.22,
    rpmScale: 1.32,
    springScale: 1.65,
    massScale: 0.82,
    minMaterial: 'billet_8620_carburized',
    minOil: '15w50_racing',
    minZddp: 1400,
  },
};

const DIESEL_RECIPES: Record<Exclude<CamTuningStageId, 'oem'>, StageRecipe> = {
  stage1_street: {
    durationAddDegCA: 6,
    lsaShiftDegCam: 0,
    minLsaDegCam: 111,
    liftScale: 1.04,
    rpmScale: 1.08,
    springScale: 1.15,
    massScale: 1.0,
    minMaterial: 'sae_4140_nitrided',
    minOil: '10w40',
    minZddp: 1100,
  },
  stage2_roadrace: {
    durationAddDegCA: 12,
    lsaShiftDegCam: 0,
    minLsaDegCam: 111,
    liftScale: 1.08,
    rpmScale: 1.14,
    springScale: 1.3,
    massScale: 0.94,
    minMaterial: 'sae_4140_nitrided',
    minOil: '10w40',
    minZddp: 1200,
  },
  stage3_drag: {
    durationAddDegCA: 18,
    lsaShiftDegCam: 0,
    minLsaDegCam: 111,
    liftScale: 1.12,
    rpmScale: 1.2,
    springScale: 1.5,
    massScale: 0.88,
    minMaterial: 'billet_8620_carburized',
    minOil: '15w50_racing',
    minZddp: 1300,
  },
};

const MATERIAL_RANK: Record<CamMaterialId, number> = {
  chilled_cast_iron: 0,
  ductile_iron: 1,
  sae_4140_nitrided: 2,
  billet_8620_carburized: 3,
};

const OIL_RANK: Record<CamOilGradeId, number> = {
  '0w20': 0,
  '5w30': 1,
  '10w40': 2,
  '15w50_racing': 3,
};

function atLeastMaterial(current: CamMaterialId, minMat: CamMaterialId): CamMaterialId {
  return MATERIAL_RANK[current] >= MATERIAL_RANK[minMat] ? current : minMat;
}

function atLeastOil(current: CamOilGradeId, minOil: CamOilGradeId): CamOilGradeId {
  return OIL_RANK[current] >= OIL_RANK[minOil] ? current : minOil;
}

function clampRound(value: number, min: number, max: number, decimals = 2): number {
  const clamped = Math.min(max, Math.max(min, value));
  return Number(clamped.toFixed(decimals));
}

function refreshUpgradedSpringHeights(p: CamshaftDesignParams): CamshaftDesignParams {
  return withPhysicalSpringGeometry({
    ...p,
    springInstalledHeightMm: undefined,
    springSolidHeightMm: undefined,
    springFreeLengthMm: undefined,
  });
}

/**
 * Scale any engine configuration cleanly across OEM, Stage 1 Street, Stage 2 Road Race,
 * and Stage 3 Drag presets while preserving custom bore/stroke geometry and enforcing
 * closed-loop safety across curvature undercut, pressure angle, valve float, Hertz stress,
 * and fuel knock ceilings.
 */
export function applyCamStageTuning(
  current: CamshaftDesignParams,
  baseline: CamshaftDesignParams,
  stage: CamTuningStageId
): CamshaftDesignParams {
  if (stage === 'oem') {
    return {
      ...current,
      lobeSeparationAngleDegCam: baseline.lobeSeparationAngleDegCam,
      intakeCenterlineDegCA: baseline.intakeCenterlineDegCA,
      intakeDurationAtCheckDegCA: baseline.intakeDurationAtCheckDegCA,
      exhaustDurationAtCheckDegCA: baseline.exhaustDurationAtCheckDegCA,
      checkingLiftMm: baseline.checkingLiftMm,
      valveLashMm: baseline.valveLashMm,
      exhaustValveLashMm: baseline.exhaustValveLashMm,
      closingDurationRatio: baseline.closingDurationRatio,
      rockerArmRatio: baseline.rockerArmRatio,
      lobeAngularTrimDegCam: baseline.lobeAngularTrimDegCam,
      intakeCamLiftMm: baseline.intakeCamLiftMm,
      exhaustCamLiftMm: baseline.exhaustCamLiftMm,
      motionLaw: baseline.motionLaw,
      customSplinePoints: baseline.customSplinePoints.map((pt) => ({ ...pt })),
      designRpm: baseline.designRpm,
      springSeatForceN: baseline.springSeatForceN,
      springRateNPerMm: baseline.springRateNPerMm,
      springCoilBindClearanceMm: baseline.springCoilBindClearanceMm,
      springInstalledHeightMm: baseline.springInstalledHeightMm,
      springSolidHeightMm: baseline.springSolidHeightMm,
      springFreeLengthMm: baseline.springFreeLengthMm,
      springWireDiameterMm: baseline.springWireDiameterMm,
      springMeanCoilDiaMm: baseline.springMeanCoilDiaMm,
      springActiveCoils: baseline.springActiveCoils,
      effectiveValvetrainMassG: baseline.effectiveValvetrainMassG,
      shaftDiameterMm: baseline.shaftDiameterMm,
      shaftCoreBoreMm: baseline.shaftCoreBoreMm,
      camMaterialId: baseline.camMaterialId,
      oilGrade: baseline.oilGrade,
      zddpPpm: baseline.zddpPpm,
      fuelType: baseline.fuelType,
    };
  }

  const isDiesel =
    baseline.fuelType === 'diesel_cetane51' || current.fuelType === 'diesel_cetane51';
  const recipe = isDiesel ? DIESEL_RECIPES[stage] : PETROL_RECIPES[stage];
  const isFlat =
    current.followerType === 'flat_tappet' || current.followerType === 'mushroom_tappet';

  const nextLsa = clampRound(
    Math.max(recipe.minLsaDegCam, baseline.lobeSeparationAngleDegCam + recipe.lsaShiftDegCam),
    98,
    120,
    1
  );
  const advanceDegCA = baseline.lobeSeparationAngleDegCam - baseline.intakeCenterlineDegCA;
  const nextIcl = clampRound(nextLsa - advanceDegCA, 94, 122, 1);

  let candidate: CamshaftDesignParams = {
    ...current,
    lobeSeparationAngleDegCam: nextLsa,
    intakeCenterlineDegCA: nextIcl,
    lobeAngularTrimDegCam: 0,
    intakeDurationAtCheckDegCA: Math.min(
      315,
      Math.round(baseline.intakeDurationAtCheckDegCA + recipe.durationAddDegCA)
    ),
    exhaustDurationAtCheckDegCA: Math.min(
      320,
      Math.round(baseline.exhaustDurationAtCheckDegCA + recipe.durationAddDegCA)
    ),
    intakeCamLiftMm: clampRound(baseline.intakeCamLiftMm * recipe.liftScale, 4, 15, 2),
    exhaustCamLiftMm: clampRound(baseline.exhaustCamLiftMm * recipe.liftScale, 4, 15, 2),
    designRpm: Math.min(17500, Math.round((baseline.designRpm * recipe.rpmScale) / 50) * 50),
    springSeatForceN: Math.min(1800, Math.round(baseline.springSeatForceN * recipe.springScale)),
    springRateNPerMm: Math.min(160, Math.round(baseline.springRateNPerMm * recipe.springScale)),
    springCoilBindClearanceMm: Math.max(1.5, baseline.springCoilBindClearanceMm),
    effectiveValvetrainMassG: Math.max(
      18,
      Math.round(baseline.effectiveValvetrainMassG * recipe.massScale)
    ),
    camMaterialId: atLeastMaterial(baseline.camMaterialId, recipe.minMaterial),
    oilGrade: atLeastOil(baseline.oilGrade, recipe.minOil),
    zddpPpm: Math.min(
      2400,
      Math.max(
        baseline.zddpPpm,
        recipe.minZddp,
        isFlat || stage === 'stage3_drag' ? 1200 : 800
      )
    ),
    fuelType: isDiesel ? 'diesel_cetane51' : baseline.fuelType,
  };
  candidate = refreshUpgradedSpringHeights(candidate);

  for (let iter = 0; iter < 4; iter++) {
    const analysis = computeCamshaftAnalysis(candidate);
    const assembly = buildCamshaftAssemblySpec(candidate);
    const health = evaluateCamshaftHealth(candidate, analysis, assembly);
    const dyn = analysis.dynamics;
    let changed = false;

    const tappetTooNarrow =
      isFlat && dyn.requiredTappetFaceDiaMm > candidate.tappetFaceDiameterMm + 1.2;
    if (dyn.undercutDetected || dyn.maxPressureAngleDeg > 31 || tappetTooNarrow) {
      const nextInLift = clampRound(candidate.intakeCamLiftMm * 0.93, 4.0, 15, 2);
      const nextExLift = clampRound(candidate.exhaustCamLiftMm * 0.93, 4.0, 15, 2);
      if (nextInLift < candidate.intakeCamLiftMm || nextExLift < candidate.exhaustCamLiftMm) {
        candidate = {
          ...candidate,
          intakeCamLiftMm: nextInLift,
          exhaustCamLiftMm: nextExLift,
        };
      } else {
        candidate = {
          ...candidate,
          intakeDurationAtCheckDegCA: Math.min(315, candidate.intakeDurationAtCheckDegCA + 4),
          exhaustDurationAtCheckDegCA: Math.min(320, candidate.exhaustDurationAtCheckDegCA + 4),
        };
      }
      changed = true;
    }

    if (dyn.predictedValveFloatRpm < candidate.designRpm * 1.12) {
      const ratioSq = Math.pow(
        (candidate.designRpm * 1.15) / Math.max(1000, dyn.predictedValveFloatRpm),
        2
      );
      const scale = Math.min(2.2, Math.max(1.08, ratioSq));
      const nextSeat = Math.min(1800, Math.round(candidate.springSeatForceN * scale));
      const nextRate = Math.min(160, Math.round(candidate.springRateNPerMm * Math.sqrt(scale)));
      if (nextSeat > candidate.springSeatForceN || nextRate > candidate.springRateNPerMm) {
        candidate = {
          ...candidate,
          springSeatForceN: nextSeat,
          springRateNPerMm: nextRate,
          springCoilBindClearanceMm: Math.max(1.5, candidate.springCoilBindClearanceMm),
        };
      } else if (candidate.effectiveValvetrainMassG > 20) {
        candidate = {
          ...candidate,
          effectiveValvetrainMassG: Math.max(
            18,
            Math.round(candidate.effectiveValvetrainMassG * 0.88)
          ),
        };
      } else {
        candidate = {
          ...candidate,
          designRpm: Math.max(
            baseline.designRpm,
            Math.floor(dyn.predictedValveFloatRpm / 1.14 / 50) * 50
          ),
        };
      }
      changed = true;
    }

    const matAllow = CAM_MATERIALS[candidate.camMaterialId].allowableHertzMPa;
    if (dyn.peakHertzStressMPa > matAllow * 1.1) {
      if (candidate.camMaterialId !== 'billet_8620_carburized') {
        candidate = { ...candidate, camMaterialId: 'billet_8620_carburized' };
        changed = true;
      } else if (dyn.peakHertzStressMPa > matAllow * 1.16) {
        candidate = {
          ...candidate,
          intakeCamLiftMm: clampRound(candidate.intakeCamLiftMm * 0.95, 4.0, 15, 2),
          exhaustCamLiftMm: clampRound(candidate.exhaustCamLiftMm * 0.95, 4.0, 15, 2),
        };
        changed = true;
      }
    }

    if (dyn.shaftTwistDeg > 0.62) {
      const maxSafeShaftDia = Math.max(
        candidate.shaftDiameterMm,
        Math.floor((candidate.baseCircleDiameterMm - 5.0) * 2) / 2
      );
      const nextShaftDia = Math.min(maxSafeShaftDia, candidate.shaftDiameterMm + 2.5);
      const nextCoreBore = candidate.shaftCoreBoreMm > 0 ? 0 : candidate.shaftCoreBoreMm;
      if (nextShaftDia > candidate.shaftDiameterMm || nextCoreBore < candidate.shaftCoreBoreMm) {
        candidate = {
          ...candidate,
          shaftDiameterMm: nextShaftDia,
          shaftCoreBoreMm: nextCoreBore,
        };
        changed = true;
      }
    }

    if (!isDiesel) {
      const dcr = Number(analysis.timingCard.dynamicCompressionRatio.toFixed(2));
      const pumpLimit =
        candidate.boreMm <= 66
          ? CAM_FUEL_CHEMISTRY.pump_98.maxSafeDcr + 0.85
          : CAM_FUEL_CHEMISTRY.pump_98.maxSafeDcr;
      const e85Limit = CAM_FUEL_CHEMISTRY.e85.maxSafeDcr;

      if (candidate.fuelType === 'pump_98' && dcr > pumpLimit) {
        const nextFuel: CamFuelTypeId =
          stage === 'stage3_drag' && dcr > e85Limit ? 'methanol_drag' : 'e85';
        candidate = { ...candidate, fuelType: nextFuel };
        changed = true;
      } else if (
        candidate.fuelType === 'e85' &&
        ((stage === 'stage3_drag' && dcr > e85Limit) || dcr > e85Limit + 0.8)
      ) {
        candidate = { ...candidate, fuelType: 'methanol_drag' };
        changed = true;
      }
    }

    if (!changed && health.criticalCount === 0) {
      break;
    }
    if (changed) {
      candidate = refreshUpgradedSpringHeights(candidate);
    }
  }

  return refreshUpgradedSpringHeights(candidate);
}
