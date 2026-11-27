import {
  attachSuggestionsToFields,
  type CoupledParameterSuggestion,
  type ParameterHealthCheck,
  type SystemDesignHealth,
} from '@/core/engineering/validation/designHealth';
import { pickLang, type AppLanguage } from '@/core/i18n/lang';
import { CAM_FUEL_CHEMISTRY, CAM_MATERIALS } from './camMath';
import type {
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
} from './types';

function camRangeCheck(opts: {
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
    reason: `Within engineering target (${rec}).`,
    recommendedRange: rec,
    reference: opts.reference,
  };
}

/**
 * Evaluate camshaft kinematic, tribological, dynamic, and clearance health
 * against Norton (Cam Design), Blair (4-Stroke Engines), and Shigley limits.
 */
export function evaluateCamshaftHealth(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  _assembly: CamshaftAssemblySpec,
  lang: AppLanguage = 'en'
): SystemDesignHealth {
  const d = analysis.dynamics;
  const tc = analysis.timingCard;
  const isFlat =
    params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet';
  const isOscillating =
    params.followerType === 'finger_follower' || params.followerType === 'rocker_arm';
  const phiOptMax = isOscillating ? 35.0 : 30.0;
  const phiCritMax = isOscillating ? 39.0 : 36.0;
  const mat = CAM_MATERIALS[params.camMaterialId] ?? CAM_MATERIALS.sae_4140_nitrided;
  const fuel = CAM_FUEL_CHEMISTRY[params.fuelType] ?? CAM_FUEL_CHEMISTRY.pump_98;

  const fields: Record<string, ParameterHealthCheck> = {};

  const maxSafeDcrAdjusted =
    params.boreMm <= 66 && params.fuelType === 'pump_98'
      ? Number((fuel.maxSafeDcr + 0.85).toFixed(2))
      : fuel.maxSafeDcr;

  fields.baseCircleDiameterMm = camRangeCheck({
    key: 'baseCircleDiameterMm',
    label: 'Base Circle Diameter',
    value: params.baseCircleDiameterMm,
    unit: 'mm',
    optMin: Math.ceil(params.shaftDiameterMm + 4.5),
    optMax: Math.round(params.boreMm * 0.65),
    critMin: params.shaftDiameterMm + 2.0,
    lowMsg: 'Base circle encroaches on camshaft core shaft wall or causes concave flank undercut.',
    overMsg: 'Oversized base circle increases surface rubbing speed and rocker geometry height.',
    reference: 'Norton Ch. 8 Prime/Base Circle Wall & Undercut Envelope',
  });

  if ((params.shaftCoreBoreMm ?? 0) > 0.5) {
    fields.shaftCoreBoreMm = camRangeCheck({
      key: 'shaftCoreBoreMm',
      label: 'Hollow Core Bore',
      value: params.shaftCoreBoreMm ?? 0,
      unit: 'mm',
      optMin: 0,
      optMax: Number(Math.max(4, params.shaftDiameterMm - 6.4).toFixed(1)),
      critMax: Number(Math.max(5, params.shaftDiameterMm - 4.4).toFixed(1)),
      lowMsg: 'Solid core.',
      overMsg: `Hollow bore leaves thin wall (${d.shaftWallThicknessMm.toFixed(2)} mm) raising torsional wind-up (${d.shaftTwistDeg.toFixed(3)} deg).`,
      reference: 'Shigley Eq. 3-37 Hollow Camshaft Polar Moment & Wall Thickness',
    });
  }

  fields.lobeSpacingMm = camRangeCheck({
    key: 'lobeSpacingMm',
    label: 'Axial Lobe Pitch',
    value: params.lobeSpacingMm,
    unit: 'mm',
    optMin: Math.ceil(params.lobeWidthMm + 4.0),
    optMax: Math.round(params.boreMm * 0.55),
    critMin: params.lobeWidthMm + 1.0,
    lowMsg: 'Adjacent cam lobes leave insufficient axial clearance against tappets/rockers.',
    overMsg: 'Excessive axial spacing stretches cylinder bore pitch.',
    reference: 'OEM Multi-Cylinder Axial Clearance Standard (>= +4 mm)',
  });

  if (isFlat) {
    fields.tappetFaceDiameterMm = camRangeCheck({
      key: 'tappetFaceDiameterMm',
      label: 'Tappet Face Diameter',
      value: params.tappetFaceDiameterMm,
      unit: 'mm',
      optMin: Math.ceil(d.requiredTappetFaceDiaMm),
      optMax: 34,
      critMin: d.requiredTappetFaceDiaMm - 2.0,
      lowMsg: `Cam maximum velocity requires >= ${d.requiredTappetFaceDiaMm.toFixed(1)} mm tappet diameter to prevent edge riding and galling.`,
      overMsg: 'Very wide tappet raises reciprocating mass.',
      reference: 'Norton Eq. 8.34 Flat-Faced Follower Minimum Width',
    });
  }

  fields.zddpPpm = camRangeCheck({
    key: 'zddpPpm',
    label: 'Oil ZDDP Anti-Wear',
    value: params.zddpPpm,
    unit: 'ppm',
    optMin: d.zddpRequiredPpm,
    optMax: 2400,
    critMin: isFlat ? 900 : 500,
    lowMsg: `Low Zinc/Phosphorus (${params.zddpPpm} ppm) risks boundary scuffing on ${isFlat ? 'flat tappet' : 'roller'} sliding/rolling contact.`,
    overMsg: 'Excessive ZDDP (> 2400 ppm) degrades catalytic emission substrates on street engines.',
    reference: 'SAE Tribology & Flat-Tappet Boundary ZDDP Guideline',
  });

  const systemChecks: ParameterHealthCheck[] = [
    ...(analysis.inputValidation && !analysis.inputValidation.valid
      ? [
          {
            key: 'cam_input_validation',
            label: 'Input Parameter Validation',
            status: 'critical' as const,
            badgeText: 'INVALID INPUT',
            reason: analysis.inputValidation.issues.map((i) => i.message).join(' '),
            recommendedRange: 'Finite physical parameters and supported enum values',
            reference: 'CraftLab Input Schema & Physical Bound Validator',
          },
        ]
      : []),
    {
      key: 'cam_continuity',
      label: 'Motion Continuity (C1/C2/C3)',
      status: d.hasAccelerationDiscontinuity ? 'over' : 'optimal',
      badgeText: d.hasAccelerationDiscontinuity ? 'C2 DISCONTINUOUS' : 'C2+ SMOOTH',
      reason: d.hasAccelerationDiscontinuity
        ? 'Simple Harmonic Motion creates infinite jerk spikes at seat opening/closing boundaries (use Cycloidal, Modified Sine, or 4-5-6-7 Polynomial above 4000 RPM).'
        : `Continuous C2 acceleration and bounded jerk across rise/fall; numerical vs analytical velocity error ${d.maxDiffVelErrorPct.toFixed(2)}%.`,
      recommendedRange: 'C2 continuous acceleration',
      reference: 'Fundamental Law of Cam Design (Norton Ch. 3)',
    },
    camRangeCheck({
      key: 'cam_pressure_angle',
      label: 'Peak Pressure Angle (phi)',
      value: d.maxPressureAngleDeg,
      unit: 'deg',
      optMin: 0,
      optMax: phiOptMax,
      critMax: phiCritMax,
      lowMsg: 'Pressure angle within bounds.',
      overMsg: isFlat
        ? 'Flat tappet theoretical phi = 0 deg.'
        : isOscillating
          ? 'High oscillating-follower pressure angle (> 35 deg) increases pivot bearing reaction and Hertz contact stress.'
          : 'High pressure angle (> 30 deg) induces excessive side-thrust and follower guide wear.',
      reference: isOscillating
        ? 'Norton / Rothbart Oscillating Follower Pressure Angle Limit (phi <= 35 deg)'
        : 'Norton Cam Design Side-Thrust Limit (phi <= 30 deg)',
    }),
    {
      key: 'cam_undercut',
      label: 'Curvature & Undercut Risk',
      status: d.undercutDetected
        ? 'critical'
        : d.minCamCurvatureRadiusMm <
            Math.max(isFlat ? 3.0 : 1.8, (params.noseRadiusTargetMm ?? 0) * 0.85)
          ? 'over'
          : 'optimal',
      badgeText: d.undercutDetected
        ? 'UNDERCUT'
        : d.minCamCurvatureRadiusMm <
            Math.max(isFlat ? 3.0 : 1.8, (params.noseRadiusTargetMm ?? 0) * 0.85)
          ? 'SHARP NOSE'
          : 'OPTIMAL',
      reason: d.undercutDetected
        ? `Curvature radius dropped to ${d.minCamCurvatureRadiusMm.toFixed(2)} mm (concave undercut / cusp)! Increase base circle diameter or reduce nose acceleration.`
        : d.minCamCurvatureRadiusMm < (params.noseRadiusTargetMm ?? 0) * 0.85
          ? `Minimum nose curvature radius ${d.minCamCurvatureRadiusMm.toFixed(2)} mm is sharper than target ${params.noseRadiusTargetMm.toFixed(2)} mm; contact stress is elevated.`
          : `Minimum cam surface radius ${d.minCamCurvatureRadiusMm.toFixed(2)} mm (${isFlat ? 'flat' : 'pitch ' + d.minPitchCurvatureRadiusMm.toFixed(2) + ' mm > roller ' + params.rollerRadiusMm + ' mm'}) avoids undercutting.`,
      recommendedRange: isFlat
        ? `rho_cam >= ${Math.max(3.0, (params.noseRadiusTargetMm ?? 3.0) * 0.85).toFixed(1)} mm`
        : `rho_pitch > ${params.rollerRadiusMm} mm`,
      reference: 'Norton Eq. 8.27/8.35 Radius of Curvature & Undercut Limit',
    },
    camRangeCheck({
      key: 'cam_hertz_stress',
      label: 'Hertz Contact Stress',
      value: d.peakHertzStressMPa,
      unit: 'MPa',
      optMin: 100,
      optMax: mat.allowableHertzMPa,
      critMax: Math.round(mat.allowableHertzMPa * 1.18),
      lowMsg: 'Light contact stress.',
      overMsg: `Peak Hertz stress ${d.peakHertzStressMPa} MPa approaches/exceeds ${mat.label} surface fatigue limit (${mat.allowableHertzMPa} MPa).`,
      reference: 'Shigley Hertzian Line Contact & SAE Cam Pitting Fatigue',
    }),
    {
      key: 'cam_valve_float',
      label: 'Quasi-Static Valve Float Margin',
      status:
        d.predictedValveFloatRpm < params.designRpm
          ? 'critical'
          : d.predictedValveFloatRpm < params.designRpm * 1.1
            ? 'low'
            : 'optimal',
      badgeText:
        d.predictedValveFloatRpm < params.designRpm
          ? 'VALVE FLOAT'
          : d.predictedValveFloatRpm < params.designRpm * 1.1
            ? 'TIGHT MARGIN'
            : 'SAFE',
      reason:
        d.predictedValveFloatRpm < params.designRpm
          ? `Quasi-static force balance predicts valve separation near ${d.predictedValveFloatRpm} RPM (< target ${params.designRpm} RPM)! Spring force cannot control nose deceleration (${d.maxIntakeNegAccelG.toFixed(0)} g).`
          : `Quasi-static valve float limit ${d.predictedValveFloatRpm} RPM gives ${d.predictedValveFloatRpm - params.designRpm} RPM margin (surge order ${d.springSurgeHarmonicOrder}th harmonic, ${d.springSurgeMassSource}).`,
      recommendedRange: `>= ${Math.round(params.designRpm * 1.1)} RPM`,
      reference: 'Blair Ch. 8 Quasi-Static Separation & Spring Surge',
    },
    {
      key: 'cam_spring_coil_bind',
      label: 'Spring Coil Bind Clearance',
      status:
        d.springGeometryStatus !== 'Evaluated' || d.springCoilBindClearanceMm === null
          ? 'low'
          : d.springCoilBindClearanceMm < 1.0
            ? 'critical'
            : d.springCoilBindClearanceMm < 1.5
              ? 'over'
              : 'optimal',
      badgeText:
        d.springGeometryStatus !== 'Evaluated' || d.springCoilBindClearanceMm === null
          ? 'NOT EVALUATED'
          : d.springCoilBindClearanceMm <= 0
            ? 'SOLID BIND'
            : d.springCoilBindClearanceMm < 1.0
              ? 'BIND HAZARD'
              : d.springCoilBindClearanceMm < 1.5
                ? 'TIGHT'
                : 'SAFE',
      reason:
        d.springGeometryStatus !== 'Evaluated' || d.springCoilBindClearanceMm === null
          ? 'Installed height and solid height are incomplete; lift-coupled coil bind clearance is not evaluated.'
          : `Open height ${d.springOpenHeightMm?.toFixed(2)} mm vs solid height ${params.springSolidHeightMm?.toFixed(2)} mm leaves ${d.springCoilBindClearanceMm.toFixed(2)} mm coil bind clearance at peak valve lift.`,
      recommendedRange: '>= 1.50 mm clearance',
      reference: 'Shigley Helical Compression Spring Solid Height Margin',
    },
    camRangeCheck({
      key: 'cam_dcr_knock',
      label: 'Dynamic CR & Fuel Knock',
      value: Number(tc.dynamicCompressionRatio.toFixed(2)),
      unit: ':1',
      optMin: 6.2,
      optMax: maxSafeDcrAdjusted,
      critMax: Number((maxSafeDcrAdjusted + 1.0).toFixed(1)),
      lowMsg: 'Very late IVC reduces low-RPM cylinder trapping pressure.',
      overMsg: `Dynamic CR ${tc.dynamicCompressionRatio.toFixed(2)}:1 exceeds ${fuel.label} knock ceiling (${maxSafeDcrAdjusted}:1).`,
      reference: 'Heywood Ch. 9 Effective Trapped Compression & Small-Bore Fast-Burn',
    }),
    camRangeCheck({
      key: 'cam_torsion_twist',
      label: 'Camshaft Torsional Wind-Up',
      value: d.shaftTwistDeg,
      unit: 'deg',
      optMin: 0,
      optMax: 0.35,
      critMax: 0.65,
      lowMsg: 'Rigid torsion.',
      overMsg: `Shaft torsional deflection ${d.shaftTwistDeg.toFixed(3)} deg (wall ${d.shaftWallThicknessMm.toFixed(2)} mm) shifts rear-cylinder phase.`,
      reference: 'Shigley Eq. 3-37 Torsional Stiffness J = pi/32*(D^4-d^4)',
    }),
    {
      key: 'cam_ptv_clearance',
      label: 'Piston-to-Valve Overlap Clearance',
      status:
        d.minIntakePtvMm >= 1.5 && d.minExhaustPtvMm >= 2.0 ? 'optimal' : 'low',
      badgeText:
        d.minIntakePtvMm >= 1.5 && d.minExhaustPtvMm >= 2.0 ? 'CLEAR' : 'CLAY CHECK',
      reason:
        d.minIntakePtvMm >= 1.5 && d.minExhaustPtvMm >= 2.0
          ? `Minimum TDC overlap PTV clearance In ${d.minIntakePtvMm.toFixed(2)} mm / Ex ${d.minExhaustPtvMm.toFixed(2)} mm meets street margin (>= 1.50 / 2.00 mm).`
          : `Minimum PTV clearance In ${d.minIntakePtvMm.toFixed(2)} mm / Ex ${d.minExhaustPtvMm.toFixed(2)} mm requires clay-check & piston valve reliefs (recommended pocket: In ${d.requiredIntakePocketMm.toFixed(1)} mm / Ex ${d.requiredExhaustPocketMm.toFixed(1)} mm).`,
      recommendedRange: '>= 1.50 mm In / >= 2.00 mm Ex (with pocket reliefs)',
      reference: 'Heywood & OEM Clay-Check PTV Overlap Clearance Guideline',
    },
  ];

  const rawSuggestions: CoupledParameterSuggestion[] = [];

  if (d.undercutDetected || d.maxPressureAngleDeg > (isOscillating ? 35 : 32)) {
    const recBase = Math.ceil(params.baseCircleDiameterMm + 4);
    rawSuggestions.push({
      id: 'cam_fix_undercut_base',
      sourceKey: 'baseCircleDiameterMm',
      sourceLabel: 'Base Circle Diameter',
      targetKey: 'baseCircleDiameterMm',
      targetLabel: 'Base Circle Diameter',
      currentValue: params.baseCircleDiameterMm,
      suggestedValue: recBase,
      unit: 'mm',
      actionText: pickLang(
        lang,
        `Increase Base Circle Diameter from ${params.baseCircleDiameterMm} to ${recBase} mm`,
        `Naikkan Base Circle Diameter dari ${params.baseCircleDiameterMm} ke ${recBase} mm`
      ),
      rationale: pickLang(
        lang,
        'A larger base circle increases minimum flank radius of curvature and lowers pressure angle to eliminate undercut.',
        'Memperbesar lingkaran dasar meningkatkan radius kelengkungan minimum dan menurunkan pressure angle sisi flank untuk menghilangkan risiko undercut.'
      ),
      journalReference: 'Norton Cam Design Handbook Ch. 8 Undercut & Pressure Angle',
    });
  }

  if (d.predictedValveFloatRpm < params.designRpm * 1.1) {
    const recSeatForce = Math.ceil(params.springSeatForceN * 1.25 / 20) * 20;
    rawSuggestions.push({
      id: 'cam_fix_float_spring',
      sourceKey: 'designRpm',
      sourceLabel: 'Valve Float Margin',
      targetKey: 'springSeatForceN',
      targetLabel: 'Spring Seat Force',
      currentValue: params.springSeatForceN,
      suggestedValue: recSeatForce,
      unit: 'N',
      actionText: pickLang(
        lang,
        `Increase Spring Seat Force from ${params.springSeatForceN} N to ${recSeatForce} N`,
        `Tingkatkan Spring Seat Force dari ${params.springSeatForceN} N ke ${recSeatForce} N`
      ),
      rationale: pickLang(
        lang,
        `Predicted valve float speed (${d.predictedValveFloatRpm} RPM) is too close to the ${params.designRpm} RPM target.`,
        `Margin float (${d.predictedValveFloatRpm} RPM) terlalu dekat terhadap target ${params.designRpm} RPM.`
      ),
      journalReference: 'Blair Four-Stroke Engine Simulation Ch. 8 Spring Control',
    });
  }

  if (isFlat && params.tappetFaceDiameterMm < d.requiredTappetFaceDiaMm) {
    const recDia = Math.ceil(d.requiredTappetFaceDiaMm + 1);
    rawSuggestions.push({
      id: 'cam_fix_tappet_dia',
      sourceKey: 'tappetFaceDiameterMm',
      sourceLabel: 'Tappet Face Diameter',
      targetKey: 'tappetFaceDiameterMm',
      targetLabel: 'Tappet Face Diameter',
      currentValue: params.tappetFaceDiameterMm,
      suggestedValue: recDia,
      unit: 'mm',
      actionText: pickLang(
        lang,
        `Widen Tappet Face Diameter from ${params.tappetFaceDiameterMm} mm to ${recDia} mm`,
        `Perlebar Tappet Face Diameter dari ${params.tappetFaceDiameterMm} mm ke ${recDia} mm`
      ),
      rationale: pickLang(
        lang,
        'Prevents lobe flank edge contact from gouging the outer edge of flat tappets (edge-riding).',
        'Mencegah sisi tepi lobe menggerus tepi luar tappet datar (edge-riding).'
      ),
      journalReference: 'Norton Eq. 8.34 Flat-Faced Follower Contact Width',
    });
  }

  if (params.zddpPpm < d.zddpRequiredPpm) {
    rawSuggestions.push({
      id: 'cam_fix_zddp',
      sourceKey: 'zddpPpm',
      sourceLabel: 'Oil ZDDP Anti-Wear',
      targetKey: 'zddpPpm',
      targetLabel: 'Oil ZDDP Anti-Wear',
      currentValue: params.zddpPpm,
      suggestedValue: d.zddpRequiredPpm,
      unit: 'ppm',
      actionText: pickLang(
        lang,
        `Increase Oil ZDDP to ${d.zddpRequiredPpm} ppm`,
        `Tingkatkan Oli ZDDP ke ${d.zddpRequiredPpm} ppm`
      ),
      rationale: pickLang(
        lang,
        'Forms a ZDP anti-wear boundary tribofilm during break-in and high-stress cam contact.',
        'Membentuk lapisan tribokimia anti-aus ZDP selama fase break-in dan kontak beban tinggi.'
      ),
      journalReference: 'SAE Tribology Flat/Roller Boundary Film Study',
    });
  }

  const coupledRecommendations = attachSuggestionsToFields(fields, rawSuggestions);
  const allChecks = [...Object.values(fields), ...systemChecks];
  const criticalCount = allChecks.filter((c) => c.status === 'critical').length;
  const warningCount = allChecks.filter((c) => c.status === 'low' || c.status === 'over').length;
  const optimalCount = allChecks.filter((c) => c.status === 'optimal').length;
  const overallStatus = criticalCount > 0 ? 'critical' : warningCount > 0 ? 'warning' : 'optimal';
  const headline =
    criticalCount > 0
      ? `${criticalCount} critical valvetrain violation(s) detected`
      : warningCount > 0
        ? `${warningCount} tribology / dynamic margin advisory`
        : 'All camshaft kinematic & dynamic checks optimal (theoretical)';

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
