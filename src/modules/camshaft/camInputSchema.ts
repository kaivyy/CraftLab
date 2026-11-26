import { z } from 'zod';
import type {
  CamshaftDesignParams,
  CamshaftInputValidationIssue,
  CamshaftInputValidationResult,
  CustomSplineControlPoint,
} from './types';

export const CAM_UNIT_SYSTEM_SCHEMA = z.enum(['metric', 'imperial']);

export const CAM_MOTION_LAW_SCHEMA = z.enum([
  'cycloidal',
  'shm',
  'modified_sine',
  'polynomial_345',
  'polynomial_4567',
  'automotive_poly',
  'custom_spline',
]);

export const CAM_FOLLOWER_TYPE_SCHEMA = z.enum([
  'flat_tappet',
  'roller_follower',
  'mushroom_tappet',
  'finger_follower',
  'rocker_arm',
]);

export const CAM_ENGINE_CONFIG_SCHEMA = z.enum([
  'single_1',
  'inline_2',
  'inline_4',
  'inline_6',
  'v_twin',
  'v4',
  'v6',
  'v8',
  'v10',
  'v12',
  'boxer_4',
  'boxer_6',
]);

export const CAM_VALVETRAIN_ARCH_SCHEMA = z.enum(['sohc', 'dohc', 'ohv']);

export const CAM_MATERIAL_ID_SCHEMA = z.enum([
  'chilled_cast_iron',
  'ductile_iron',
  'sae_4140_nitrided',
  'billet_8620_carburized',
]);

export const CAM_OIL_GRADE_SCHEMA = z.enum(['0w20', '5w30', '10w40', '15w50_racing']);

export const CAM_FUEL_TYPE_SCHEMA = z.enum([
  'pump_98',
  'e85',
  'methanol_drag',
  'nitromethane',
  'diesel_cetane51',
]);

export const CUSTOM_SPLINE_POINT_SCHEMA = z.object({
  u: z.number().finite().gt(0).lt(1),
  liftFrac: z.number().finite().min(0).max(1),
});

export const SAVED_CAMSHAFT_UI_SCHEMA = z.object({
  unitSystem: CAM_UNIT_SYSTEM_SCHEMA.optional(),
  manualCrankDeg: z.number().finite().min(0).max(720).optional(),
  sourceTab: z.enum(['preset', 'custom_measure']).optional(),
  mobileSheetExpanded: z.boolean().optional(),
});

function addIssue(
  issues: CamshaftInputValidationIssue[],
  field: string,
  code: string,
  message: string
): void {
  issues.push({ field, code, message });
}

function checkFiniteNum(
  issues: CamshaftInputValidationIssue[],
  obj: Record<string, unknown>,
  field: string,
  code: string,
  constraint: { gt?: number; gte?: number; lt?: number; lte?: number; integer?: boolean; label?: string }
): number | null {
  const val = obj[field];
  const label = constraint.label ?? field;
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    addIssue(issues, field, code, `${label} must be a finite number.`);
    return null;
  }
  if (constraint.integer && !Number.isInteger(val)) {
    addIssue(issues, field, code, `${label} must be an integer.`);
    return null;
  }
  if (constraint.gt !== undefined && !(val > constraint.gt)) {
    addIssue(issues, field, code, `${label} must be > ${constraint.gt}.`);
    return null;
  }
  if (constraint.gte !== undefined && !(val >= constraint.gte)) {
    addIssue(issues, field, code, `${label} must be >= ${constraint.gte}.`);
    return null;
  }
  if (constraint.lt !== undefined && !(val < constraint.lt)) {
    addIssue(issues, field, code, `${label} must be < ${constraint.lt}.`);
    return null;
  }
  if (constraint.lte !== undefined && !(val <= constraint.lte)) {
    addIssue(issues, field, code, `${label} must be <= ${constraint.lte}.`);
    return null;
  }
  return val;
}

function checkOptionalFiniteNum(
  issues: CamshaftInputValidationIssue[],
  obj: Record<string, unknown>,
  field: string,
  code: string,
  constraint: { gt?: number; gte?: number; lt?: number; lte?: number; label?: string }
): number | undefined {
  const val = obj[field];
  if (val === undefined) return undefined;
  const checked = checkFiniteNum(issues, obj, field, code, constraint);
  return checked === null ? undefined : checked;
}

/**
 * Strictly validate camshaft design parameters against physical, finite-number,
 * and enum membership bounds without mutating inputs or returning fabricated fallbacks.
 */
export function validateCamshaftDesignParams(params: unknown): CamshaftInputValidationResult {
  const issues: CamshaftInputValidationIssue[] = [];
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    addIssue(issues, 'params', 'INVALID_PARAMS_OBJECT', 'Camshaft parameters must be a valid object.');
    return { valid: false, issues };
  }
  const obj = params as Record<string, unknown>;

  if (typeof obj.presetId !== 'string' || obj.presetId.trim().length === 0) {
    addIssue(issues, 'presetId', 'INVALID_PRESET_ID', 'Preset identifier must be a non-empty string.');
  }
  if (typeof obj.targetEnginePresetId !== 'string' || obj.targetEnginePresetId.trim().length === 0) {
    addIssue(issues, 'targetEnginePresetId', 'INVALID_TARGET_ID', 'Target engine identifier must be a non-empty string.');
  }

  if (!CAM_ENGINE_CONFIG_SCHEMA.safeParse(obj.engineConfig).success) {
    addIssue(issues, 'engineConfig', 'INVALID_ENGINE_CONFIG', `Invalid engine configuration '${String(obj.engineConfig)}'.`);
  }
  if (!CAM_VALVETRAIN_ARCH_SCHEMA.safeParse(obj.valvetrainArch).success) {
    addIssue(issues, 'valvetrainArch', 'INVALID_VALVETRAIN_ARCH', `Invalid valvetrain architecture '${String(obj.valvetrainArch)}'.`);
  }
  if (!CAM_MOTION_LAW_SCHEMA.safeParse(obj.motionLaw).success) {
    addIssue(issues, 'motionLaw', 'INVALID_MOTION_LAW', `Invalid motion law '${String(obj.motionLaw)}'.`);
  }
  if (!CAM_FOLLOWER_TYPE_SCHEMA.safeParse(obj.followerType).success) {
    addIssue(issues, 'followerType', 'INVALID_FOLLOWER_TYPE', `Invalid follower type '${String(obj.followerType)}'.`);
  }
  if (!CAM_MATERIAL_ID_SCHEMA.safeParse(obj.camMaterialId).success) {
    addIssue(issues, 'camMaterialId', 'INVALID_CAM_MATERIAL', `Invalid camshaft material '${String(obj.camMaterialId)}'.`);
  }
  if (!CAM_OIL_GRADE_SCHEMA.safeParse(obj.oilGrade).success) {
    addIssue(issues, 'oilGrade', 'INVALID_OIL_GRADE', `Invalid oil grade '${String(obj.oilGrade)}'.`);
  }
  if (!CAM_FUEL_TYPE_SCHEMA.safeParse(obj.fuelType).success) {
    addIssue(issues, 'fuelType', 'INVALID_FUEL_TYPE', `Invalid fuel type '${String(obj.fuelType)}'.`);
  }

  checkFiniteNum(issues, obj, 'cylinderCount', 'INVALID_CYLINDER_COUNT', {
    gte: 1,
    lte: 24,
    integer: true,
    label: 'Cylinder count',
  });
  checkFiniteNum(issues, obj, 'bankAngleDeg', 'INVALID_BANK_ANGLE', {
    gte: 0,
    lte: 180,
    label: 'Bank angle (deg)',
  });
  checkFiniteNum(issues, obj, 'boreMm', 'INVALID_BORE', {
    gt: 0,
    label: 'Cylinder bore (mm)',
  });
  const strokeMm = checkFiniteNum(issues, obj, 'strokeMm', 'INVALID_STROKE', {
    gt: 0,
    label: 'Engine stroke (mm)',
  });
  const conRodLengthMm = checkFiniteNum(issues, obj, 'conRodLengthMm', 'INVALID_CON_ROD_LENGTH', {
    gt: 0,
    label: 'Connecting rod length (mm)',
  });
  if (strokeMm !== null && conRodLengthMm !== null && !(conRodLengthMm > strokeMm * 0.5)) {
    addIssue(
      issues,
      'conRodLengthMm',
      'INVALID_ROD_RATIO',
      `Connecting rod length (${conRodLengthMm} mm) must exceed crank radius (${(strokeMm * 0.5).toFixed(2)} mm) so L > r > 0.`
    );
  }
  checkFiniteNum(issues, obj, 'staticCompressionRatio', 'INVALID_COMPRESSION_RATIO', {
    gt: 1,
    label: 'Static compression ratio',
  });
  checkFiniteNum(issues, obj, 'intakeValveDiaMm', 'INVALID_INTAKE_VALVE_DIA', {
    gt: 0,
    label: 'Intake valve diameter (mm)',
  });
  checkFiniteNum(issues, obj, 'exhaustValveDiaMm', 'INVALID_EXHAUST_VALVE_DIA', {
    gt: 0,
    label: 'Exhaust valve diameter (mm)',
  });
  checkOptionalFiniteNum(issues, obj, 'valveIncludedAngleDeg', 'INVALID_VALVE_INCLUDED_ANGLE', {
    gte: 0,
    lte: 120,
    label: 'Valve included angle (deg)',
  });
  if (obj.intakeValvesPerCyl !== undefined && obj.intakeValvesPerCyl !== 1 && obj.intakeValvesPerCyl !== 2) {
    addIssue(issues, 'intakeValvesPerCyl', 'INVALID_INTAKE_VALVES_PER_CYL', 'Intake valves per cylinder must be 1 or 2.');
  }
  if (obj.exhaustValvesPerCyl !== undefined && obj.exhaustValvesPerCyl !== 1 && obj.exhaustValvesPerCyl !== 2) {
    addIssue(issues, 'exhaustValvesPerCyl', 'INVALID_EXHAUST_VALVES_PER_CYL', 'Exhaust valves per cylinder must be 1 or 2.');
  }
  checkFiniteNum(issues, obj, 'designRpm', 'INVALID_RPM', {
    gt: 0,
    label: 'Design RPM',
  });

  const shaftDia = checkFiniteNum(issues, obj, 'shaftDiameterMm', 'INVALID_SHAFT_DIAMETER', {
    gt: 0,
    label: 'Shaft core diameter (mm)',
  });
  const coreBore = checkFiniteNum(issues, obj, 'shaftCoreBoreMm', 'INVALID_CORE_BORE', {
    gte: 0,
    label: 'Hollow core bore (mm)',
  });
  if (shaftDia !== null && coreBore !== null && !(coreBore < shaftDia)) {
    addIssue(
      issues,
      'shaftCoreBoreMm',
      'INVALID_CORE_BORE_GEOMETRY',
      `Hollow core bore (${coreBore} mm) must be strictly less than shaft OD (${shaftDia} mm).`
    );
  }
  checkFiniteNum(issues, obj, 'journalDiameterMm', 'INVALID_JOURNAL_DIAMETER', {
    gt: 0,
    label: 'Journal diameter (mm)',
  });
  checkFiniteNum(issues, obj, 'journalWidthMm', 'INVALID_JOURNAL_WIDTH', {
    gt: 0,
    label: 'Journal width (mm)',
  });
  const baseDia = checkFiniteNum(issues, obj, 'baseCircleDiameterMm', 'INVALID_BASE_CIRCLE', {
    gt: 0,
    label: 'Base circle diameter (mm)',
  });
  checkFiniteNum(issues, obj, 'intakeCamLiftMm', 'INVALID_INTAKE_CAM_LIFT', {
    gte: 0,
    label: 'Intake cam lift (mm)',
  });
  checkFiniteNum(issues, obj, 'exhaustCamLiftMm', 'INVALID_EXHAUST_CAM_LIFT', {
    gte: 0,
    label: 'Exhaust cam lift (mm)',
  });
  checkFiniteNum(issues, obj, 'noseRadiusTargetMm', 'INVALID_NOSE_RADIUS_TARGET', {
    gt: 0,
    label: 'Nose radius target (mm)',
  });
  checkFiniteNum(issues, obj, 'lobeWidthMm', 'INVALID_LOBE_WIDTH', {
    gt: 0,
    label: 'Lobe width (mm)',
  });
  checkFiniteNum(issues, obj, 'lobeSpacingMm', 'INVALID_LOBE_SPACING', {
    gt: 0,
    label: 'Axial lobe pitch (mm)',
  });
  checkFiniteNum(issues, obj, 'lobeAngularTrimDegCam', 'INVALID_PHASE_TRIM', {
    gte: -45,
    lte: 45,
    label: 'Camshaft phase trim (degCam)',
  });

  checkFiniteNum(issues, obj, 'lobeSeparationAngleDegCam', 'INVALID_LSA', {
    gt: 0,
    lt: 360,
    label: 'Lobe separation angle (degCam)',
  });
  checkFiniteNum(issues, obj, 'intakeCenterlineDegCA', 'INVALID_ICL', {
    label: 'Intake centerline (degCA)',
  });
  checkFiniteNum(issues, obj, 'intakeDurationAtCheckDegCA', 'INVALID_INTAKE_DURATION', {
    gt: 0,
    lt: 720,
    label: 'Intake checking duration (degCA)',
  });
  checkFiniteNum(issues, obj, 'exhaustDurationAtCheckDegCA', 'INVALID_EXHAUST_DURATION', {
    gt: 0,
    lt: 720,
    label: 'Exhaust checking duration (degCA)',
  });
  checkFiniteNum(issues, obj, 'checkingLiftMm', 'INVALID_CHECKING_LIFT', {
    gt: 0,
    label: 'Checking lift height (mm)',
  });
  checkFiniteNum(issues, obj, 'valveLashMm', 'INVALID_INTAKE_LASH', {
    gte: 0,
    label: 'Intake valve lash (mm)',
  });
  checkOptionalFiniteNum(issues, obj, 'exhaustValveLashMm', 'INVALID_EXHAUST_LASH', {
    gte: 0,
    label: 'Exhaust valve lash (mm)',
  });
  checkOptionalFiniteNum(issues, obj, 'closingDurationRatio', 'INVALID_CLOSING_RATIO', {
    gte: 0.5,
    lte: 2.0,
    label: 'Closing-to-opening duration ratio',
  });
  checkFiniteNum(issues, obj, 'rockerArmRatio', 'INVALID_ROCKER_RATIO', {
    gte: 0.8,
    lte: 3.0,
    label: 'Rocker arm ratio',
  });

  const rollerRadiusMm = checkFiniteNum(issues, obj, 'rollerRadiusMm', 'INVALID_ROLLER_RADIUS', {
    gt: 0,
    label: 'Roller radius (mm)',
  });
  checkFiniteNum(issues, obj, 'tappetFaceDiameterMm', 'INVALID_TAPPET_FACE_DIA', {
    gt: 0,
    label: 'Tappet face diameter (mm)',
  });
  checkFiniteNum(issues, obj, 'fingerPivotLengthMm', 'INVALID_FINGER_PIVOT_LEN', {
    gt: 0,
    label: 'Follower pivot length (mm)',
  });
  const offsetMm = checkFiniteNum(issues, obj, 'followerOffsetMm', 'INVALID_FOLLOWER_OFFSET', {
    label: 'Follower offset / eccentricity (mm)',
  });
  if (
    offsetMm !== null &&
    baseDia !== null &&
    rollerRadiusMm !== null &&
    obj.followerType !== 'flat_tappet' &&
    obj.followerType !== 'mushroom_tappet'
  ) {
    const rPrime = baseDia * 0.5 + rollerRadiusMm;
    if (Math.abs(offsetMm) >= rPrime * 0.92) {
      addIssue(
        issues,
        'followerOffsetMm',
        'INVALID_ECCENTRICITY_GEOMETRY',
        `Follower offset |${offsetMm}| mm must stay below 92% of prime circle radius (${(rPrime * 0.92).toFixed(2)} mm).`
      );
    }
  }

  if (!Array.isArray(obj.customSplinePoints)) {
    addIssue(issues, 'customSplinePoints', 'INVALID_CUSTOM_SPLINE', 'Custom spline control points must be an array.');
  } else {
    for (let i = 0; i < obj.customSplinePoints.length; i++) {
      if (!CUSTOM_SPLINE_POINT_SCHEMA.safeParse(obj.customSplinePoints[i]).success) {
        addIssue(
          issues,
          'customSplinePoints',
          'INVALID_CUSTOM_SPLINE_POINT',
          `Custom spline point at index ${i} must have finite 0 < u < 1 and 0 <= liftFrac <= 1.`
        );
        break;
      }
    }
  }

  checkFiniteNum(issues, obj, 'effectiveValvetrainMassG', 'INVALID_VALVETRAIN_MASS', {
    gt: 0,
    label: 'Effective valvetrain mass (g)',
  });
  checkFiniteNum(issues, obj, 'springSeatForceN', 'INVALID_SPRING_SEAT_FORCE', {
    gt: 0,
    label: 'Spring seat force (N)',
  });
  checkFiniteNum(issues, obj, 'springRateNPerMm', 'INVALID_SPRING_RATE', {
    gt: 0,
    label: 'Spring rate (N/mm)',
  });
  checkFiniteNum(issues, obj, 'springCoilBindClearanceMm', 'INVALID_COIL_BIND_FIELD', {
    label: 'Coil bind clearance (mm)',
  });
  const instH = checkOptionalFiniteNum(issues, obj, 'springInstalledHeightMm', 'INVALID_SPRING_INSTALLED_HEIGHT', {
    gt: 0,
    label: 'Spring installed height (mm)',
  });
  const solidH = checkOptionalFiniteNum(issues, obj, 'springSolidHeightMm', 'INVALID_SPRING_SOLID_HEIGHT', {
    gt: 0,
    label: 'Spring solid height (mm)',
  });
  const freeH = checkOptionalFiniteNum(issues, obj, 'springFreeLengthMm', 'INVALID_SPRING_FREE_LENGTH', {
    gt: 0,
    label: 'Spring free length (mm)',
  });
  if (instH !== undefined && solidH !== undefined && !(instH > solidH)) {
    addIssue(
      issues,
      'springInstalledHeightMm',
      'INVALID_SPRING_HEIGHT_GEOMETRY',
      `Spring installed height (${instH} mm) must exceed solid height (${solidH} mm).`
    );
  }
  if (freeH !== undefined && instH !== undefined && !(freeH >= instH)) {
    addIssue(
      issues,
      'springFreeLengthMm',
      'INVALID_SPRING_FREE_LENGTH_GEOMETRY',
      `Spring free length (${freeH} mm) must be >= installed height (${instH} mm).`
    );
  }
  checkOptionalFiniteNum(issues, obj, 'springWireDiameterMm', 'INVALID_SPRING_WIRE_DIA', {
    gt: 0,
    label: 'Spring wire diameter (mm)',
  });
  checkOptionalFiniteNum(issues, obj, 'springMeanCoilDiaMm', 'INVALID_SPRING_COIL_DIA', {
    gt: 0,
    label: 'Spring mean coil diameter (mm)',
  });
  checkOptionalFiniteNum(issues, obj, 'springActiveCoils', 'INVALID_SPRING_COILS', {
    gt: 0,
    label: 'Spring active coils',
  });
  checkFiniteNum(issues, obj, 'zddpPpm', 'INVALID_ZDDP', {
    gte: 0,
    label: 'Oil ZDDP concentration (ppm)',
  });

  return {
    valid: issues.length === 0,
    issues,
  };
}

/**
 * Safely hydrate persisted localStorage camshaft parameters using strict Zod and physical
 * constraints, quarantine any corrupted fields back to `fallback`, and surface warnings.
 */
export function hydrateCamshaftParamsFromStorage(
  raw: unknown,
  fallback: CamshaftDesignParams
): {
  params: CamshaftDesignParams;
  recovered: boolean;
  recoveryWarnings: string[];
} {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      params: { ...fallback, customSplinePoints: fallback.customSplinePoints.map((p) => ({ ...p })) },
      recovered: raw !== undefined && raw !== null,
      recoveryWarnings: raw !== undefined && raw !== null ? ['Persisted camshaft payload was malformed; restored default preset.'] : [],
    };
  }

  const obj = raw as Record<string, unknown>;
  const out: CamshaftDesignParams = {
    ...fallback,
    customSplinePoints: fallback.customSplinePoints.map((p) => ({ ...p })),
  };

  if (typeof obj.presetId === 'string' && obj.presetId.trim().length > 0) out.presetId = obj.presetId;
  else if (obj.presetId !== undefined) warnings.push('Invalid presetId restored to default.');

  if (typeof obj.targetEnginePresetId === 'string' && obj.targetEnginePresetId.trim().length > 0) {
    out.targetEnginePresetId = obj.targetEnginePresetId;
  } else if (obj.targetEnginePresetId !== undefined) {
    warnings.push('Invalid targetEnginePresetId restored to default.');
  }

  const enumChecks: Array<[keyof CamshaftDesignParams, z.ZodTypeAny]> = [
    ['engineConfig', CAM_ENGINE_CONFIG_SCHEMA],
    ['valvetrainArch', CAM_VALVETRAIN_ARCH_SCHEMA],
    ['motionLaw', CAM_MOTION_LAW_SCHEMA],
    ['followerType', CAM_FOLLOWER_TYPE_SCHEMA],
    ['camMaterialId', CAM_MATERIAL_ID_SCHEMA],
    ['oilGrade', CAM_OIL_GRADE_SCHEMA],
    ['fuelType', CAM_FUEL_TYPE_SCHEMA],
  ];
  for (const [k, schema] of enumChecks) {
    if (obj[k] !== undefined) {
      const parsed = schema.safeParse(obj[k]);
      if (parsed.success) {
        (out as unknown as Record<string, unknown>)[k] = parsed.data;
      } else {
        warnings.push(`Invalid ${String(k)} ('${String(obj[k])}') recovered to '${String(fallback[k])}'.`);
      }
    }
  }

  const numericBounds: Array<[keyof CamshaftDesignParams, { gt?: number; gte?: number; lt?: number; lte?: number; integer?: boolean }]> = [
    ['cylinderCount', { gte: 1, lte: 24, integer: true }],
    ['bankAngleDeg', { gte: 0, lte: 180 }],
    ['boreMm', { gt: 0 }],
    ['strokeMm', { gt: 0 }],
    ['conRodLengthMm', { gt: 0 }],
    ['staticCompressionRatio', { gt: 1 }],
    ['intakeValveDiaMm', { gt: 0 }],
    ['exhaustValveDiaMm', { gt: 0 }],
    ['valveIncludedAngleDeg', { gte: 0, lte: 120 }],
    ['designRpm', { gt: 0 }],
    ['shaftDiameterMm', { gt: 0 }],
    ['shaftCoreBoreMm', { gte: 0 }],
    ['journalDiameterMm', { gt: 0 }],
    ['journalWidthMm', { gt: 0 }],
    ['baseCircleDiameterMm', { gt: 0 }],
    ['intakeCamLiftMm', { gte: 0 }],
    ['exhaustCamLiftMm', { gte: 0 }],
    ['noseRadiusTargetMm', { gt: 0 }],
    ['lobeWidthMm', { gt: 0 }],
    ['lobeSpacingMm', { gt: 0 }],
    ['lobeAngularTrimDegCam', { gte: -45, lte: 45 }],
    ['lobeSeparationAngleDegCam', { gt: 0, lt: 360 }],
    ['intakeCenterlineDegCA', {}],
    ['intakeDurationAtCheckDegCA', { gt: 0, lt: 720 }],
    ['exhaustDurationAtCheckDegCA', { gt: 0, lt: 720 }],
    ['checkingLiftMm', { gt: 0 }],
    ['valveLashMm', { gte: 0 }],
    ['exhaustValveLashMm', { gte: 0 }],
    ['closingDurationRatio', { gte: 0.5, lte: 2.0 }],
    ['rockerArmRatio', { gte: 0.8, lte: 3.0 }],
    ['rollerRadiusMm', { gt: 0 }],
    ['tappetFaceDiameterMm', { gt: 0 }],
    ['fingerPivotLengthMm', { gt: 0 }],
    ['followerOffsetMm', {}],
    ['effectiveValvetrainMassG', { gt: 0 }],
    ['springSeatForceN', { gt: 0 }],
    ['springRateNPerMm', { gt: 0 }],
    ['springCoilBindClearanceMm', {}],
    ['springInstalledHeightMm', { gt: 0 }],
    ['springSolidHeightMm', { gt: 0 }],
    ['springFreeLengthMm', { gt: 0 }],
    ['springWireDiameterMm', { gt: 0 }],
    ['springMeanCoilDiaMm', { gt: 0 }],
    ['springActiveCoils', { gt: 0 }],
    ['zddpPpm', { gte: 0 }],
  ];

  for (const [k, rule] of numericBounds) {
    const rawVal = obj[k];
    if (rawVal === undefined) continue;
    const valid =
      typeof rawVal === 'number' &&
      Number.isFinite(rawVal) &&
      (!rule.integer || Number.isInteger(rawVal)) &&
      (rule.gt === undefined || rawVal > rule.gt) &&
      (rule.gte === undefined || rawVal >= rule.gte) &&
      (rule.lt === undefined || rawVal < rule.lt) &&
      (rule.lte === undefined || rawVal <= rule.lte);
    if (valid) {
      (out as unknown as Record<string, unknown>)[k] = rawVal;
    } else {
      warnings.push(`Invalid ${String(k)} ('${String(rawVal)}') recovered to '${String(fallback[k])}'.`);
    }
  }

  if (obj.intakeValvesPerCyl === 1 || obj.intakeValvesPerCyl === 2) {
    out.intakeValvesPerCyl = obj.intakeValvesPerCyl;
  } else if (obj.intakeValvesPerCyl !== undefined) {
    warnings.push('Invalid intakeValvesPerCyl recovered.');
  }
  if (obj.exhaustValvesPerCyl === 1 || obj.exhaustValvesPerCyl === 2) {
    out.exhaustValvesPerCyl = obj.exhaustValvesPerCyl;
  } else if (obj.exhaustValvesPerCyl !== undefined) {
    warnings.push('Invalid exhaustValvesPerCyl recovered.');
  }

  if (obj.customSplinePoints !== undefined) {
    if (Array.isArray(obj.customSplinePoints)) {
      const validPts: CustomSplineControlPoint[] = [];
      let hadBad = false;
      for (const pt of obj.customSplinePoints) {
        const res = CUSTOM_SPLINE_POINT_SCHEMA.safeParse(pt);
        if (res.success) validPts.push(res.data);
        else hadBad = true;
      }
      if (!hadBad && validPts.length > 0) {
        out.customSplinePoints = validPts;
      } else {
        warnings.push('Corrupted customSplinePoints recovered to default points.');
      }
    } else {
      warnings.push('Invalid customSplinePoints recovered to default.');
    }
  }

  // Enforce coupled geometric constraints
  if (!(out.conRodLengthMm > out.strokeMm * 0.5)) {
    out.strokeMm = fallback.strokeMm;
    out.conRodLengthMm = Math.max(fallback.conRodLengthMm, out.strokeMm * 0.65);
    warnings.push('Incompatible con-rod/stroke ratio (L <= r) recovered to default.');
  }
  if (!(out.shaftCoreBoreMm < out.shaftDiameterMm)) {
    out.shaftCoreBoreMm = Math.min(fallback.shaftCoreBoreMm, Math.max(0, out.shaftDiameterMm - 4));
    warnings.push('Hollow core bore exceeding shaft OD recovered.');
  }
  if (
    out.followerType !== 'flat_tappet' &&
    out.followerType !== 'mushroom_tappet' &&
    Math.abs(out.followerOffsetMm) >= (out.baseCircleDiameterMm * 0.5 + out.rollerRadiusMm) * 0.92
  ) {
    out.followerOffsetMm = fallback.followerOffsetMm;
    warnings.push('Follower eccentricity exceeding prime circle envelope recovered.');
  }
  if (
    out.springInstalledHeightMm !== undefined &&
    out.springSolidHeightMm !== undefined &&
    !(out.springInstalledHeightMm > out.springSolidHeightMm)
  ) {
    out.springInstalledHeightMm = fallback.springInstalledHeightMm;
    out.springSolidHeightMm = fallback.springSolidHeightMm;
    warnings.push('Invalid spring solid >= installed height recovered.');
  }
  if (
    out.springFreeLengthMm !== undefined &&
    out.springInstalledHeightMm !== undefined &&
    !(out.springFreeLengthMm >= out.springInstalledHeightMm)
  ) {
    out.springFreeLengthMm = fallback.springFreeLengthMm;
    warnings.push('Invalid spring free length < installed height recovered.');
  }

  return {
    params: out,
    recovered: warnings.length > 0,
    recoveryWarnings: warnings,
  };
}

/** Validate a single store mutation before committing it to reactive state and persistence. */
export function isValidSingleCamshaftParam<K extends keyof CamshaftDesignParams>(
  key: K,
  value: CamshaftDesignParams[K],
  currentParams: CamshaftDesignParams
): boolean {
  const candidate: CamshaftDesignParams = {
    ...currentParams,
    [key]: value,
  };
  return validateCamshaftDesignParams(candidate).valid;
}
