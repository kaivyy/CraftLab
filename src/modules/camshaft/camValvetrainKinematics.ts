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
