import type { CamshaftDesignParams } from './types';

function sanitizeFiniteNumber(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, num));
}

function isPosFinite(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export interface MechanismKinematicsSampleInput {
  camLiftMm: number;
  valveLiftMm: number;
  camLeverMm: number;
}

export interface MechanismKinematicsSampleOutput {
  leverSinAlpha: number;
  leverAngleRad: number;
  valveDisplacementMm: number;
}

export interface PhysicalSpring3DInput {
  params: Pick<
    CamshaftDesignParams,
    | 'springInstalledHeightMm'
    | 'springSolidHeightMm'
    | 'springFreeLengthMm'
    | 'springWireDiameterMm'
    | 'springMeanCoilDiaMm'
    | 'springActiveCoils'
    | 'springRateNPerMm'
    | 'springSeatForceN'
  >;
  rInMm: number;
  activePairHalfMm: number;
  peakValveLiftMm: number;
}

export interface PhysicalSpring3DSpec {
  springRestHeightMm: number;
  springSolidHeightMm: number;
  springCoilRadiusMm: number;
  springWireRadiusMm: number;
  springOuterRadiusMm: number;
  retainerRadiusMm: number;
  springActiveCoils: number;
  springMinScaleRatio: number;
  springUsesExplicitWireGeometry: boolean;
}

export interface ValveFloatVisualInput {
  isRunning: boolean;
  liveRpm: number;
  predictedValveFloatRpm: number;
  valveLiftMm: number;
  peakValveLiftMm: number;
  lobeLocalCamDeg: number;
}

export interface ValveFloatVisualOutput {
  effectiveValveLiftMm: number;
  separationGapMm: number;
  isFloatingNow: boolean;
  floatSeverity: number;
}

/**
 * Resolve envelope-safe 3D helical valve spring dimensions from physical spring geometry,
 * rate/seat-force stiffness cues, and bore/pair packaging limits.
 */
export function resolvePhysicalSpring3DSpec(
  input: PhysicalSpring3DInput
): PhysicalSpring3DSpec {
  const { params, rInMm, activePairHalfMm, peakValveLiftMm } = input;
  const fallbackRestHeightMm = Math.max(20, peakValveLiftMm * 2.8 + 8);
  const springRestHeightMm = isPosFinite(params.springInstalledHeightMm)
    ? Math.max(18, Math.min(72, params.springInstalledHeightMm))
    : fallbackRestHeightMm;

  const maxSafeOuterR =
    activePairHalfMm > 0
      ? Math.max(3.5, activePairHalfMm - 1.05)
      : Math.max(5.5, rInMm * 0.62);
  const baseCoilR = Math.min(
    rInMm * 0.45,
    activePairHalfMm > 0 ? Math.max(2.6, activePairHalfMm * 0.42) : rInMm * 0.48
  );

  const springWireRadiusMm = isPosFinite(params.springWireDiameterMm)
    ? Math.max(0.65, Math.min(maxSafeOuterR * 0.38, params.springWireDiameterMm * 0.5))
    : (() => {
        const rateScale = Math.pow(
          Math.max(12, Math.min(200, params.springRateNPerMm || 38)) / 38,
          0.25
        );
        return Math.max(0.85, Math.min(maxSafeOuterR * 0.32, baseCoilR * 0.16 * rateScale));
      })();

  const maxCoilR = Math.max(2.4, maxSafeOuterR - springWireRadiusMm);
  const minCoilR = Math.max(2.2, springWireRadiusMm * 2.05);
  const clampCoilR = (rawR: number) =>
    Math.max(Math.min(minCoilR, maxCoilR), Math.min(maxCoilR, rawR));

  const springCoilRadiusMm = isPosFinite(params.springMeanCoilDiaMm)
    ? clampCoilR(params.springMeanCoilDiaMm * 0.5)
    : clampCoilR(baseCoilR);

  const springOuterRadiusMm = springCoilRadiusMm + springWireRadiusMm;
  const rawRetainerR =
    activePairHalfMm > 0
      ? Math.min(activePairHalfMm - 1.05, Math.max(springOuterRadiusMm, activePairHalfMm - 1.1))
      : rInMm * 0.54;
  const retainerRadiusMm = Math.max(
    springOuterRadiusMm,
    Math.min(rawRetainerR, Math.max(springOuterRadiusMm * 1.06, rInMm * 0.52))
  );

  let springActiveCoils = 5.5;
  if (isPosFinite(params.springActiveCoils)) {
    springActiveCoils = Math.max(2.5, Math.min(12.0, params.springActiveCoils));
  } else if (isPosFinite(params.springSolidHeightMm)) {
    // Shigley Table 10-1 squared-and-ground ends: L_s = d * (N_a + 2.0)
    const derivedCoils = params.springSolidHeightMm / (2 * springWireRadiusMm) - 2.0;
    springActiveCoils = Math.max(3.5, Math.min(9.5, derivedCoils));
  }

  const springSolidHeightMm = isPosFinite(params.springSolidHeightMm)
    ? Math.max(8, Math.min(Math.max(8.5, springRestHeightMm - 0.4), params.springSolidHeightMm))
    : Math.min(
        springRestHeightMm * 0.78,
        Math.max(
          springRestHeightMm * 0.35,
          2 * springWireRadiusMm * (springActiveCoils + 2.0)
        )
      );

  const springMinScaleRatio = Math.max(
    0.24,
    Math.min(0.92, springSolidHeightMm / Math.max(1, springRestHeightMm))
  );

  const springUsesExplicitWireGeometry =
    isPosFinite(params.springWireDiameterMm) &&
    isPosFinite(params.springMeanCoilDiaMm) &&
    isPosFinite(params.springActiveCoils);

  return {
    springRestHeightMm,
    springSolidHeightMm,
    springCoilRadiusMm,
    springWireRadiusMm,
    springOuterRadiusMm,
    retainerRadiusMm,
    springActiveCoils,
    springMinScaleRatio,
    springUsesExplicitWireGeometry,
  };
}

/**
 * Deterministic visual valve lofting + closing-seat bounce when live simulation runs above
 * quasi-static valve float RPM; returns zero separation when paused or below float threshold.
 */
export function computeValveFloatVisualDisplacement(
  input: ValveFloatVisualInput
): ValveFloatVisualOutput {
  const baseLift =
    typeof input.valveLiftMm === 'number' && Number.isFinite(input.valveLiftMm)
      ? Math.max(0, input.valveLiftMm)
      : 0;

  if (
    !input.isRunning ||
    !Number.isFinite(input.liveRpm) ||
    !Number.isFinite(input.predictedValveFloatRpm) ||
    input.liveRpm <= input.predictedValveFloatRpm ||
    input.peakValveLiftMm <= 0.1
  ) {
    return {
      effectiveValveLiftMm: baseLift,
      separationGapMm: 0,
      isFloatingNow: false,
      floatSeverity: 0,
    };
  }

  const floatSeverity = Math.min(
    1,
    (input.liveRpm - input.predictedValveFloatRpm) /
      Math.max(500, input.predictedValveFloatRpm) /
      0.35
  );
  const deg = ((((input.lobeLocalCamDeg + 180) % 360) + 360) % 360) - 180;

  let loftMm = 0;
  if (deg >= -16 && deg <= 64) {
    const uLoft = (deg + 16) / 80;
    const env =
      Math.pow(Math.sin(Math.PI * uLoft), 1.6) *
      (0.65 + 0.35 * Math.sin(Math.PI * Math.min(1, Math.max(0, (deg + 16) / 56))));
    loftMm = input.peakValveLiftMm * (0.07 + 0.17 * floatSeverity) * env;
  }

  let bounceMm = 0;
  if (deg >= 48 && deg <= 104 && baseLift <= 0.35) {
    const uBounce = (deg - 48) / 56;
    bounceMm =
      input.peakValveLiftMm *
      0.085 *
      floatSeverity *
      Math.exp(-3.1 * uBounce) *
      Math.abs(Math.sin(uBounce * Math.PI * 2.2));
  }

  const separationGapMm = Math.min(
    Math.min(3.4, input.peakValveLiftMm * 0.25),
    Math.max(loftMm, bounceMm)
  );

  return {
    effectiveValveLiftMm: baseLift + separationGapMm,
    separationGapMm,
    isFloatingNow: separationGapMm > 0.04,
    floatSeverity,
  };
}

/**
 * Resolve the effective valvetrain rocker/finger leverage ratio used identically by
 * 1D/2D lift synthesis, timing calculations, exports, and 3D CAD animation.
 *
 * Direct-acting bucket/tappet configurations (all OHC flat/mushroom tappets and OHC
 * direct roller tappets) bypass rocker multiplication (1.00:1), whereas OHV pushrod
 * rockers and pivoted oscillating followers (finger_follower, rocker_arm) transmit
 * the configured rockerArmRatio.
 */
export function resolveEffectiveRockerRatio(
  params: Pick<CamshaftDesignParams, 'followerType' | 'valvetrainArch' | 'rockerArmRatio'>
): number {
  const rawRatio = sanitizeFiniteNumber(params.rockerArmRatio, 1.0, 0.8, 2.5);
  if (params.valvetrainArch === 'ohv') {
    return rawRatio;
  }
  if (params.followerType === 'finger_follower' || params.followerType === 'rocker_arm') {
    return rawRatio;
  }
  return 1.0;
}

/** True when the valvetrain drives the valve directly without a multiplying rocker or finger lever. */
export function isDirectActingMechanism(
  params: Pick<CamshaftDesignParams, 'followerType' | 'valvetrainArch' | 'rockerArmRatio'>
): boolean {
  if (params.valvetrainArch === 'ohv') return false;
  if (params.followerType === 'finger_follower' || params.followerType === 'rocker_arm') {
    return false;
  }
  return true;
}

/**
 * Compute consistent lever rotation angle (derived from cam displacement against the cam-side
 * lever arm) and lash-adjusted linear valve stem displacement (derived strictly from net
 * valveLiftMm) for 3D mechanism kinematics.
 */
export function computeMechanismKinematicsAtSample({
  camLiftMm,
  valveLiftMm,
  camLeverMm,
}: MechanismKinematicsSampleInput): MechanismKinematicsSampleOutput {
  const safeCamLift = Number.isFinite(camLiftMm) ? Math.max(0, camLiftMm) : 0;
  const safeValveLift = Number.isFinite(valveLiftMm) ? Math.max(0, valveLiftMm) : 0;
  const safeLever = Number.isFinite(camLeverMm) ? Math.max(1e-3, camLeverMm) : 10;
  const leverSinAlpha = Math.min(0.85, Math.max(-0.1, safeCamLift / safeLever));
  return {
    leverSinAlpha,
    leverAngleRad: Math.asin(leverSinAlpha),
    valveDisplacementMm: safeValveLift,
  };
}
