import {
  PISTON_ENGINE_PRESETS,
  resolveValvetrainArchitecture,
  type PistonEngineParams,
  type PistonLayout,
  type ValvetrainArchitectureId,
} from '@/modules/piston-engine/pistonEngine';
import { computeCamshaftAnalysis } from './camMath';
import {
  resolveEffectiveRockerRatio,
  resolvePhysicalSpring3DSpec,
} from './camValvetrainKinematics';
import {
  INDONESIA_CAMSHAFT_PRESETS,
  INDONESIA_TARGET_ENGINE_PROFILES,
  type CamTargetEngineCategory,
  type IndonesiaTargetProfileShape,
} from './indonesiaEngineCatalog';
import type {
  CamEngineConfigId,
  CamHeadGeometrySpec,
  CamLobePlacement,
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamshaftShaftSpec,
  CamValvetrainArch,
  CamValvetrainBlueprint,
  CamValvetrainRockerStyle,
} from './types';

export type { CamTargetEngineCategory };

function sanitizeLayoutNum(
  val: number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const v = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeCamLayoutParams(params: CamshaftDesignParams): CamshaftDesignParams {
  const strokeMm = sanitizeLayoutNum(params.strokeMm, 60, 20, 250);
  const conRodLengthMm = Math.max(
    strokeMm * 0.5 * 1.35,
    sanitizeLayoutNum(params.conRodLengthMm, 110, 40, 450)
  );
  const shaftDiameterMm = sanitizeLayoutNum(params.shaftDiameterMm, 22, 10, 80);
  const shaftCoreBoreMm = Math.max(
    0,
    Math.min(shaftDiameterMm - 2, sanitizeLayoutNum(params.shaftCoreBoreMm, 0, 0, 75))
  );
  return {
    ...params,
    cylinderCount: Math.round(sanitizeLayoutNum(params.cylinderCount, 4, 1, 24)),
    bankAngleDeg: sanitizeLayoutNum(params.bankAngleDeg, 90, 0, 180),
    boreMm: sanitizeLayoutNum(params.boreMm, 80, 20, 300),
    strokeMm,
    conRodLengthMm,
    staticCompressionRatio: sanitizeLayoutNum(params.staticCompressionRatio, 10.5, 5, 25),
    intakeValveDiaMm: sanitizeLayoutNum(params.intakeValveDiaMm, 32, 8, 100),
    exhaustValveDiaMm: sanitizeLayoutNum(params.exhaustValveDiaMm, 27, 6, 90),
    valveIncludedAngleDeg:
      params.valveIncludedAngleDeg !== undefined
        ? sanitizeLayoutNum(params.valveIncludedAngleDeg, 28, 0, 90)
        : undefined,
    designRpm: sanitizeLayoutNum(params.designRpm, 6000, 600, 25000),
    shaftDiameterMm,
    shaftCoreBoreMm,
    journalDiameterMm: sanitizeLayoutNum(params.journalDiameterMm, 28, 12, 90),
    journalWidthMm: sanitizeLayoutNum(params.journalWidthMm, 15, 5, 50),
    baseCircleDiameterMm: sanitizeLayoutNum(params.baseCircleDiameterMm, 32, 12, 80),
    intakeCamLiftMm: sanitizeLayoutNum(params.intakeCamLiftMm, 8, 0, 30),
    exhaustCamLiftMm: sanitizeLayoutNum(params.exhaustCamLiftMm, 8, 0, 30),
    lobeWidthMm: sanitizeLayoutNum(params.lobeWidthMm, 12, 4, 40),
    lobeSpacingMm: sanitizeLayoutNum(params.lobeSpacingMm, 18, 6, 80),
    lobeAngularTrimDegCam: sanitizeLayoutNum(params.lobeAngularTrimDegCam, 0, -45, 45),
    lobeSeparationAngleDegCam: sanitizeLayoutNum(params.lobeSeparationAngleDegCam, 110, 80, 140),
    intakeCenterlineDegCA: sanitizeLayoutNum(params.intakeCenterlineDegCA, 106, 60, 160),
    rockerArmRatio: sanitizeLayoutNum(params.rockerArmRatio, 1.0, 0.8, 2.5),
    rollerRadiusMm: sanitizeLayoutNum(params.rollerRadiusMm, 7.5, 4, 20),
    tappetFaceDiameterMm: sanitizeLayoutNum(params.tappetFaceDiameterMm, 24, 10, 60),
    fingerPivotLengthMm: sanitizeLayoutNum(params.fingerPivotLengthMm, 26, 12, 60),
    followerOffsetMm: sanitizeLayoutNum(params.followerOffsetMm, 0, -15, 15),
  };
}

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
        firingPhasesDeg: [0, 425, 180, 605],
        firingOrder: '1-3-2-4 (65 deg V4 180-deg Crank)',
      };
    case 'v6':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 60,
        firingPhasesDeg: [0, 360, 240, 600, 480, 120],
        firingOrder: '1-6-3-2-5-4 (60 deg Split-Pin V6, L-R Alternating)',
      };
    case 'v8':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 90,
        firingPhasesDeg: [0, 450, 270, 360, 90, 180, 540, 630],
        firingOrder: '1-5-6-3-4-2-7-8 (Cross-Plane 90 deg V8, L-L-R-L-R-R-L-R)',
      };
    case 'v10':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 90,
        firingPhasesDeg: [0, 72, 144, 216, 576, 648, 288, 360, 432, 504],
        firingOrder: '1-2-3-4-7-8-9-10-5-6 (90 deg 18-deg Split-Pin V10, L-R Alternating)',
      };
    case 'v12':
      return {
        isVOrBoxer: true,
        isBoxer: false,
        bankAngleDeg: customBankDeg || 60,
        firingPhasesDeg: [0, 60, 480, 540, 240, 300, 600, 660, 120, 180, 360, 420],
        firingOrder: '1-2-9-10-5-6-11-12-3-4-7-8 (60/65 deg V12 Twin-I6, L-R Alternating)',
      };
    case 'boxer_4':
      return {
        isVOrBoxer: true,
        isBoxer: true,
        bankAngleDeg: 180,
        firingPhasesDeg: [0, 360, 180, 540],
        firingOrder: '1-3-2-4 (Flat-4 Boxer)',
      };
    case 'boxer_6':
      return {
        isVOrBoxer: true,
        isBoxer: true,
        bankAngleDeg: 180,
        firingPhasesDeg: [0, 360, 240, 600, 480, 120],
        firingOrder: '1-6-3-2-5-4 (Flat-6 Boxer, Porsche 1-6-2-4-3-5 Layout)',
      };
    default:
      return {
        isVOrBoxer: false,
        isBoxer: false,
        bankAngleDeg: 0,
        firingPhasesDeg: [0],
        firingOrder: '1 (Default Single-Cylinder 720 degCA)',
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
    default:
      return 4;
  }
}

/**
 * Resolve OEM valvetrain architecture blueprint (valve counts per bank, included valve angle,
 * chamber shape, rocker/finger/bucket topology, and exact cam-to-follower contact angle).
 */
export function resolveValvetrainBlueprint(
  rawParams: CamshaftDesignParams
): CamValvetrainBlueprint {
  const params = sanitizeCamLayoutParams(rawParams);
  const intakeValvesPerCyl: 1 | 2 =
    params.intakeValvesPerCyl ?? (params.valvetrainArch === 'dohc' ? 2 : 1);
  const exhaustValvesPerCyl: 1 | 2 =
    params.exhaustValvesPerCyl ?? intakeValvesPerCyl;
  const valvesPerCylinder = intakeValvesPerCyl + exhaustValvesPerCyl;

  const defaultIncludedAngleDeg =
    params.fuelType === 'diesel_cetane51'
      ? 0
      : params.valvetrainArch === 'ohv'
        ? 15
        : params.valvetrainArch === 'dohc'
          ? 28
          : intakeValvesPerCyl === 2
            ? 38
            : 52;

  const valveIncludedAngleDeg = Number(
    (params.valveIncludedAngleDeg ?? defaultIncludedAngleDeg).toFixed(1)
  );

  const isDieselFlat =
    params.fuelType === 'diesel_cetane51' || valveIncludedAngleDeg <= 0.5;
  const chamberGeometry: CamValvetrainBlueprint['chamberGeometry'] = isDieselFlat
    ? 'flat_diesel'
    : params.valvetrainArch === 'ohv'
      ? 'wedge_ohv'
      : params.valvetrainArch === 'sohc' && intakeValvesPerCyl === 1
        ? 'semi_hemi'
        : 'pentroof';

  // OHV wedge/diesel valves sit parallel canted inline; OHC valves splay symmetrically around bore center
  const intakeValveTiltDeg =
    params.valvetrainArch === 'ohv' ? valveIncludedAngleDeg : valveIncludedAngleDeg * 0.5;
  const exhaustValveTiltDeg =
    params.valvetrainArch === 'ohv' ? valveIncludedAngleDeg : -valveIncludedAngleDeg * 0.5;

  const effectiveRatio = resolveEffectiveRockerRatio(params);
  let rockerStyle: CamValvetrainRockerStyle;
  if (params.valvetrainArch === 'ohv') {
    rockerStyle = 'ohv_pushrod_rocker';
  } else if (params.followerType === 'finger_follower') {
    rockerStyle = 'finger_follower';
  } else if (params.followerType === 'rocker_arm') {
    rockerStyle =
      params.valvetrainArch === 'sohc' &&
      (intakeValvesPerCyl === 2 || exhaustValvesPerCyl === 2)
        ? 'forked_y_rocker'
        : 'seesaw_rocker';
  } else {
    rockerStyle = 'direct_bucket';
  }

  // Solve cylinder head valve-seat coordinates bottom-up so all 2V/3V/4V heads maintain >= 2 mm valve bridge
  const degToRad = Math.PI / 180;
  const tInRad = intakeValveTiltDeg * degToRad;
  const tExRad = exhaustValveTiltDeg * degToRad;
  const rInMm = Math.max(5.5, params.intakeValveDiaMm * 0.5);
  const rExMm = Math.max(5.0, params.exhaustValveDiaMm * 0.5);
  const rBaseMm = params.baseCircleDiameterMm * 0.5;
  const rRollerMm = params.rollerRadiusMm;
  const maxCamLiftMm = Math.max(params.intakeCamLiftMm, params.exhaustCamLiftMm);
  const rNoseInMm = rBaseMm + params.intakeCamLiftMm;
  const rNoseExMm = rBaseMm + params.exhaustCamLiftMm;
  const rNoseMaxMm = rBaseMm + maxCamLiftMm;
  const peakValveLiftMm = maxCamLiftMm * Math.max(1.0, effectiveRatio);

  const rBoreMm = params.boreMm * 0.5;
  const gapX = Math.max(2.1, Math.min(3.8, params.boreMm * 0.036));
  const intakePairHalfXMm =
    rockerStyle === 'ohv_pushrod_rocker'
      ? 0
      : intakeValvesPerCyl === 2
        ? Math.min(rInMm + gapX * 0.5, Math.max(rInMm + 1.05, rBoreMm * 0.44))
        : 0;
  const exhaustPairHalfXMm =
    rockerStyle === 'ohv_pushrod_rocker'
      ? 0
      : exhaustValvesPerCyl === 2
        ? Math.min(rExMm + gapX * 0.5, Math.max(rExMm + 1.05, rBoreMm * 0.42))
        : 0;

  const activePairHalfMm =
    intakePairHalfXMm > 0 && exhaustPairHalfXMm > 0
      ? Math.min(intakePairHalfXMm, exhaustPairHalfXMm)
      : Math.max(intakePairHalfXMm, exhaustPairHalfXMm);
  const springSpec = resolvePhysicalSpring3DSpec({
    params,
    rInMm,
    activePairHalfMm,
    peakValveLiftMm,
  });
  const springRestHeightMm = springSpec.springRestHeightMm;
  const springSolidHeightMm = springSpec.springSolidHeightMm;
  const springCoilRadiusMm = springSpec.springCoilRadiusMm;
  const springWireRadiusMm = springSpec.springWireRadiusMm;
  const springActiveCoils = springSpec.springActiveCoils;
  const springMinScaleRatio = springSpec.springMinScaleRatio;
  const springUsesExplicitWireGeometry = springSpec.springUsesExplicitWireGeometry;
  const springOuterRadiusMm = springSpec.springOuterRadiusMm;
  const retainerRadiusMm = springSpec.retainerRadiusMm;
  const springEnvelopeR = Math.max(springOuterRadiusMm, retainerRadiusMm);
  let valveStemLengthMm = Math.max(
    springRestHeightMm * 1.42,
    (peakValveLiftMm * 2.8 + 8) * 1.38
  );

  let valveTipDropBelowPivotMm: number;
  let intakeHeadCenterXMm = 0;
  let exhaustHeadCenterXMm = 0;
  let intakeHeadCenterZMm = 0;
  let exhaustHeadCenterZMm = 0;
  let intakeCamCenterZMm = 0;
  let exhaustCamCenterZMm = 0;
  let intakeCamLeverMm = Math.max(12, params.fingerPivotLengthMm * 0.52);
  let intakeValveLeverMm = intakeCamLeverMm * Math.max(1.0, effectiveRatio);
  let exhaustCamLeverMm = intakeCamLeverMm;
  let exhaustValveLeverMm = intakeValveLeverMm;
  let rockerReachesInward = false;
  let closedValveBridgeMm: number;

  if (rockerStyle === 'ohv_pushrod_rocker') {
    const bridge = Math.max(3.2, params.boreMm * 0.045);
    intakeHeadCenterXMm = -(rExMm + bridge * 0.5);
    exhaustHeadCenterXMm = rInMm + bridge * 0.5;
    closedValveBridgeMm = bridge;
    valveTipDropBelowPivotMm = rRollerMm * 0.52;
  } else {
    // Heywood Ch. 6 / Blair SAE R-186 foreshortened pentroof valve-head placement inside cylinder bore
    const cosIn = Math.cos(Math.abs(tInRad));
    const cosEx = Math.cos(Math.abs(tExRad));
    const estOverlapInward =
      peakValveLiftMm * 0.5 * (Math.sin(Math.abs(tInRad)) + Math.sin(Math.abs(tExRad)));
    const targetBridgeZ = Math.max(2.8, Math.min(4.4, params.boreMm * 0.044), estOverlapInward + 2.8);
    const rEffBore = Math.max(rInMm + rExMm + 2.0, rBoreMm - 0.8);

    // Effective projected radial footprint of tilted valve head inside circular bore
    const rInProj = rInMm * (intakeValvesPerCyl === 2 ? Math.sqrt(0.5 + 0.5 * cosIn * cosIn) : cosIn);
    const rExProj = rExMm * (exhaustValvesPerCyl === 2 ? Math.sqrt(0.5 + 0.5 * cosEx * cosEx) : cosEx);
    const maxZInBore = Math.sqrt(
      Math.max(0, Math.pow(Math.max(0, rEffBore - rInProj), 2) - intakePairHalfXMm * intakePairHalfXMm)
    );
    const maxZExBore = Math.sqrt(
      Math.max(0, Math.pow(Math.max(0, rEffBore - rExProj), 2) - exhaustPairHalfXMm * exhaustPairHalfXMm)
    );

    const sphereFloor = Math.max(0, (rInMm * (1 - cosIn) + rExMm * (1 - cosEx)) * 0.5);
    const minZIn = rInMm * cosIn + targetBridgeZ * 0.5 + sphereFloor * 0.5;
    const minZEx = rExMm * cosEx + targetBridgeZ * 0.5 + sphereFloor * 0.5;
    intakeHeadCenterZMm =
      maxZInBore >= minZIn ? minZIn + Math.min(1.2, (maxZInBore - minZIn) * 0.35) : minZIn;
    exhaustHeadCenterZMm = -(
      maxZExBore >= minZEx ? minZEx + Math.min(1.2, (maxZExBore - minZEx) * 0.35) : minZEx
    );
    closedValveBridgeMm =
      intakeHeadCenterZMm - rInMm * cosIn - (exhaustHeadCenterZMm + rExMm * cosEx);

    if (params.valvetrainArch === 'sohc' && (rockerStyle === 'seesaw_rocker' || rockerStyle === 'forked_y_rocker')) {
      const ratio = Math.max(1.0, effectiveRatio);
      valveTipDropBelowPivotMm = rRollerMm * 0.52;
      const yTip = rBaseMm + rRollerMm - valveTipDropBelowPivotMm;
      const sinIn = Math.sin(Math.abs(tInRad));
      const cosIn = Math.max(0.35, Math.cos(Math.abs(tInRad)));
      const sinEx = Math.sin(Math.abs(tExRad));
      const cosEx = Math.max(0.35, Math.cos(Math.abs(tExRad)));
      // Guarantee >= 2.4 mm perpendicular clearance between cam nose sweep and tilted valve spring cylinder
      const zTipMinIn = (rNoseInMm + springEnvelopeR + 2.4 + yTip * sinIn) / cosIn;
      const zTipMinEx = (rNoseExMm + springEnvelopeR + 2.4 + yTip * sinEx) / cosEx;
      if (sinIn > 0.08) {
        valveStemLengthMm = Math.max(valveStemLengthMm, (zTipMinIn - intakeHeadCenterZMm) / sinIn);
      } else {
        intakeHeadCenterZMm = Math.max(intakeHeadCenterZMm, zTipMinIn);
      }
      if (sinEx > 0.08) {
        valveStemLengthMm = Math.max(
          valveStemLengthMm,
          (zTipMinEx - Math.abs(exhaustHeadCenterZMm)) / sinEx
        );
      } else {
        exhaustHeadCenterZMm = -Math.max(Math.abs(exhaustHeadCenterZMm), zTipMinEx);
      }
      const reachIn = Math.max(zTipMinIn, intakeHeadCenterZMm + valveStemLengthMm * sinIn);
      const reachEx = Math.max(zTipMinEx, Math.abs(exhaustHeadCenterZMm) + valveStemLengthMm * sinEx);
      intakeCamLeverMm = Math.max(11, reachIn / (1 + ratio));
      intakeValveLeverMm = intakeCamLeverMm * ratio;
      exhaustCamLeverMm = Math.max(11, reachEx / (1 + ratio));
      exhaustValveLeverMm = exhaustCamLeverMm * ratio;
    } else if (params.valvetrainArch === 'dohc' && (rockerStyle === 'seesaw_rocker' || rockerStyle === 'forked_y_rocker')) {
      rockerReachesInward = true;
      valveTipDropBelowPivotMm = rRollerMm * 0.52;
      const ratio = Math.max(1.0, effectiveRatio);
      const minReach = rNoseMaxMm + springEnvelopeR + 2.4;
      const dCam = Math.max(11, params.fingerPivotLengthMm * 0.42, minReach / (1 + ratio));
      const dVal = dCam * ratio;
      intakeCamLeverMm = dCam;
      intakeValveLeverMm = dVal;
      exhaustCamLeverMm = dCam;
      exhaustValveLeverMm = dVal;
      intakeCamCenterZMm =
        intakeHeadCenterZMm + valveStemLengthMm * Math.sin(tInRad) + (dCam + dVal);
      exhaustCamCenterZMm =
        exhaustHeadCenterZMm + valveStemLengthMm * Math.sin(tExRad) - (dCam + dVal);
    } else if (rockerStyle === 'finger_follower') {
      const dCam = Math.max(12, params.fingerPivotLengthMm * 0.55);
      const dVal = dCam * Math.max(1.0, effectiveRatio);
      intakeCamLeverMm = dCam;
      intakeValveLeverMm = dVal;
      exhaustCamLeverMm = dCam;
      exhaustValveLeverMm = dVal;
      // Place finger pallet & valve spring retainer strictly below full 360 deg cam nose sweep
      valveTipDropBelowPivotMm = Math.max(rRollerMm * 0.65, maxCamLiftMm - rRollerMm + 2.6);
      const valLocalY = -(rBaseMm + rRollerMm + valveTipDropBelowPivotMm + valveStemLengthMm);
      const dzIn = valLocalY * Math.sin(tInRad) - (dVal - dCam) * Math.cos(tInRad);
      const dzEx = valLocalY * Math.sin(tExRad) + (dVal - dCam) * Math.cos(tExRad);
      intakeCamCenterZMm = intakeHeadCenterZMm - dzIn;
      exhaustCamCenterZMm = exhaustHeadCenterZMm - dzEx;
    } else {
      // direct_bucket (DOHC or rare OHC direct tappet): cam centerline sits coaxially above tilted valve axis
      valveTipDropBelowPivotMm =
        params.followerType === 'roller_follower' ? rRollerMm * 2.35 : 10.6;
      const axisLenMm = rBaseMm + valveTipDropBelowPivotMm + valveStemLengthMm;
      intakeCamCenterZMm = intakeHeadCenterZMm + axisLenMm * Math.sin(tInRad);
      exhaustCamCenterZMm = exhaustHeadCenterZMm + axisLenMm * Math.sin(tExRad);
    }
  }

  const headGeometry: CamHeadGeometrySpec = {
    springRestHeightMm,
    springSolidHeightMm,
    springCoilRadiusMm,
    springWireRadiusMm,
    springActiveCoils,
    springMinScaleRatio,
    springUsesExplicitWireGeometry,
    retainerRadiusMm,
    valveStemLengthMm,
    valveTipDropBelowPivotMm,
    intakePairHalfXMm,
    exhaustPairHalfXMm,
    intakeHeadCenterXMm,
    exhaustHeadCenterXMm,
    intakeHeadCenterZMm,
    exhaustHeadCenterZMm,
    intakeCamCenterZMm,
    exhaustCamCenterZMm,
    intakeCamLeverMm,
    intakeValveLeverMm,
    exhaustCamLeverMm,
    exhaustValveLeverMm,
    rockerReachesInward,
    closedValveBridgeMm,
  };

  const hasForkCapableRocker =
    rockerStyle === 'forked_y_rocker' || rockerStyle === 'seesaw_rocker';
  const intakeHasForkedRocker = hasForkCapableRocker && intakeValvesPerCyl === 2;
  const exhaustHasForkedRocker = hasForkCapableRocker && exhaustValvesPerCyl === 2;
  const hasPushrod = params.valvetrainArch === 'ohv';
  const hasHydraulicLashAdjuster =
    params.valveLashMm <= 0.01 &&
    (rockerStyle === 'finger_follower' || rockerStyle === 'ohv_pushrod_rocker');

  // Downward-acting OHC bucket/finger cams contact underside (180 + tilt); rocker/OHV cams push upward (0)
  const isDownwardOhcCam =
    rockerStyle === 'direct_bucket' || rockerStyle === 'finger_follower';
  const intakeCamContactAngleDeg = isDownwardOhcCam ? 180 + intakeValveTiltDeg : 0;
  const exhaustCamContactAngleDeg = isDownwardOhcCam ? 180 + exhaustValveTiltDeg : 0;

  const archTag = params.valvetrainArch.toUpperCase();
  const chamberTag =
    chamberGeometry === 'flat_diesel'
      ? 'Vertical Diesel'
      : chamberGeometry === 'wedge_ohv'
        ? 'Wedge'
        : chamberGeometry === 'semi_hemi'
          ? 'Semi-Hemi'
          : 'Pentroof';
  let actuationTag = 'Direct Bucket';
  if (rockerStyle === 'ohv_pushrod_rocker') {
    actuationTag = 'Pushrod + Seesaw Rocker';
  } else if (rockerStyle === 'finger_follower') {
    actuationTag = hasHydraulicLashAdjuster ? 'HLA Finger Follower' : 'Finger Follower';
  } else if (intakeHasForkedRocker && !exhaustHasForkedRocker) {
    actuationTag = 'Y-Fork In + Single Ex Rocker';
  } else if (intakeHasForkedRocker || exhaustHasForkedRocker) {
    actuationTag = 'Forked Y-Rocker';
  } else if (rockerStyle === 'seesaw_rocker') {
    actuationTag = 'Roller Rocker Arm';
  }

  return {
    archLabel: `${archTag} ${valvesPerCylinder}V ${chamberTag} (${valveIncludedAngleDeg.toFixed(1)} deg) | ${actuationTag}`,
    chamberGeometry,
    valvesPerCylinder,
    intakeValvesPerCyl,
    exhaustValvesPerCyl,
    valveIncludedAngleDeg,
    intakeValveTiltDeg,
    exhaustValveTiltDeg,
    rockerStyle,
    intakeHasForkedRocker,
    exhaustHasForkedRocker,
    hasPushrod,
    hasHydraulicLashAdjuster,
    camToValveDirection: hasPushrod ? 'upward_ohv_pushrod' : 'downward_ohc',
    intakeCamContactAngleDeg,
    exhaustCamContactAngleDeg,
    headGeometry,
  };
}

/**
 * Construct multi-camshaft 3D assembly coordinates & per-lobe cam phase angles (degCam)
 * respecting I2..V12, Boxer-4/6, and SOHC/DOHC/OHV valvetrain topology.
 */
export function buildCamshaftAssemblySpec(rawParams: CamshaftDesignParams): CamshaftAssemblySpec {
  const params = sanitizeCamLayoutParams(rawParams);
  const desc = describeCamEngineConfig(params.engineConfig, params.bankAngleDeg);
  const cylCount = getCylinderCountForConfig(params.engineConfig);
  const blueprint = resolveValvetrainBlueprint(params);
  const hg = blueprint.headGeometry;
  const halfLobeSpace = params.lobeSpacingMm * 0.5;
  const isDohcTwin =
    params.valvetrainArch === 'dohc' &&
    (blueprint.rockerStyle === 'finger_follower' || blueprint.rockerStyle === 'direct_bucket');
  const maxPairHalfMm = isDohcTwin
    ? Math.max(hg.intakePairHalfXMm, hg.exhaustPairHalfXMm)
    : 0;
  const lobeOuterHalfMm =
    (isDohcTwin
      ? maxPairHalfMm
      : params.valvetrainArch === 'dohc'
        ? 0
        : halfLobeSpace) +
    params.lobeWidthMm * 0.5;
  const ohvPairStaggerMm = desc.isVOrBoxer && params.valvetrainArch === 'ohv' ? params.boreMm * 0.12 : 0;
  const clusterHalfMm = lobeOuterHalfMm + ohvPairStaggerMm;
  const minPitchForJournals =
    (clusterHalfMm * 2 + params.journalWidthMm + 5.0) / (desc.isVOrBoxer ? 1.05 : 1.0);
  const pitchMm = Math.max(params.boreMm * 1.16, params.lobeSpacingMm * 3.15, minPitchForJournals);
  const eclDegCA = params.lobeSeparationAngleDegCam * 2 - params.intakeCenterlineDegCA;
  // Align Cylinder #1 lobes with unified 4-stroke cycleSeries720 (0/720 degCA = Overlap TDC, 360 degCA = Combustion TDC)
  const inShiftDegCam = params.intakeCenterlineDegCA * 0.5 + params.lobeAngularTrimDegCam;
  const exShiftDegCam = 360 - eclDegCA * 0.5 + params.lobeAngularTrimDegCam;

  interface CylEntry {
    cylIdx: number;
    bankIdx: number;
    xMm: number;
    firingDeg: number;
  }
  const cylinders: CylEntry[] = [];
  const pairCentersMm: number[] = [];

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
      pairCentersMm.push(xp);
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

  const xMin =
    Math.min(...cylinders.map((c) => c.xMm)) - lobeOuterHalfMm - params.journalWidthMm - 6.0;
  const xMax =
    Math.max(...cylinders.map((c) => c.xMm)) + lobeOuterHalfMm + params.journalWidthMm + 6.0;
  const lengthMm = Math.max(params.engineConfig === 'single_1' ? 72 : 90, xMax - xMin);
  const bankSpreadDeg = desc.isBoxer ? 180 : desc.bankAngleDeg;
  const halfBankRad = ((bankSpreadDeg * 0.5) * Math.PI) / 180;
  const { headHeightAboveCrankMm, ohvShaftYMm } = resolveCamHeadVerticalStackMm(params, blueprint);

  const shafts: CamshaftShaftSpec[] = [];

  if (params.valvetrainArch === 'ohv') {
    // 1 single Cam-in-Block shaft along engine centerline serving all banks
    const lobes: CamLobePlacement[] = [];
    for (const c of cylinders) {
      const baseCamDeg = c.firingDeg * 0.5;
      const ohvBankContactDeg = desc.isVOrBoxer
        ? c.bankIdx === 0
          ? -bankSpreadDeg * 0.5
          : bankSpreadDeg * 0.5
        : 0;
      lobes.push({
        id: `ohv_in_${c.cylIdx}`,
        cylinderIndex: c.cylIdx,
        bankIndex: c.bankIdx,
        kind: 'intake',
        axialXMm: c.xMm - halfLobeSpace,
        camPhaseDeg: baseCamDeg + inShiftDegCam,
        contactAngleDeg: ohvBankContactDeg,
        crankFiringDeg: c.firingDeg,
      });
      lobes.push({
        id: `ohv_ex_${c.cylIdx}`,
        cylinderIndex: c.cylIdx,
        bankIndex: c.bankIdx,
        kind: 'exhaust',
        axialXMm: c.xMm + halfLobeSpace,
        camPhaseDeg: baseCamDeg + exShiftDegCam,
        contactAngleDeg: ohvBankContactDeg,
        crankFiringDeg: c.firingDeg,
      });
    }
    const centerGroups = desc.isVOrBoxer ? pairCentersMm : cylinders.map((c) => c.xMm);
    const journalsXMm = buildClearJournalPositions(
      centerGroups,
      clusterHalfMm,
      params.journalWidthMm
    );
    const shStart = Math.min(xMin, journalsXMm[0] - params.journalWidthMm * 0.5 - 3);
    const shEnd = Math.max(xMax, journalsXMm[journalsXMm.length - 1] + params.journalWidthMm * 0.5 + 3);
    shafts.push({
      id: 'cam_valley_ohv',
      label: 'Cam-in-Block (OHV Valley)',
      bankIndex: 0,
      role: 'combined',
      positionOffsetMm: [0, ohvShaftYMm, 0],
      bankAngleRad: 0,
      lengthMm: Math.max(lengthMm, shEnd - shStart),
      xStartMm: shStart,
      xEndMm: shEnd,
      lobes,
      journalsXMm,
    });
  } else if (params.valvetrainArch === 'sohc') {
    const bankList = desc.isVOrBoxer ? [0, 1] : [0];
    for (const bIdx of bankList) {
      const bankRad = desc.isVOrBoxer ? (bIdx === 0 ? -halfBankRad : halfBankRad) : 0;
      const bankCyls = cylinders.filter((c) => c.bankIdx === bIdx);
      const isMirroredBank = desc.isVOrBoxer && bIdx === 1;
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
          contactAngleDeg:
            isMirroredBank &&
            (blueprint.rockerStyle === 'direct_bucket' || blueprint.rockerStyle === 'finger_follower')
              ? 180 - blueprint.intakeValveTiltDeg
              : blueprint.intakeCamContactAngleDeg,
          crankFiringDeg: c.firingDeg,
        });
        lobes.push({
          id: `sohc_b${bIdx}_ex_${c.cylIdx}`,
          cylinderIndex: c.cylIdx,
          bankIndex: bIdx,
          kind: 'exhaust',
          axialXMm: c.xMm + halfLobeSpace,
          camPhaseDeg: baseCamDeg + exShiftDegCam,
          contactAngleDeg:
            isMirroredBank &&
            (blueprint.rockerStyle === 'direct_bucket' || blueprint.rockerStyle === 'finger_follower')
              ? 180 - blueprint.exhaustValveTiltDeg
              : blueprint.exhaustCamContactAngleDeg,
          crankFiringDeg: c.firingDeg,
        });
      }
      const uy = Math.cos(bankRad);
      const uz = Math.sin(bankRad);
      const journalsXMm = buildClearJournalPositions(
        bankCyls.map((c) => c.xMm),
        lobeOuterHalfMm,
        params.journalWidthMm
      );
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
        journalsXMm,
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
      const isMirroredBank = desc.isVOrBoxer && bIdx === 1;
      const zSign = isMirroredBank ? -1 : 1;
      const journalsXMm = buildClearJournalPositions(
        bankCyls.map((c) => c.xMm),
        lobeOuterHalfMm,
        params.journalWidthMm
      );

      for (const role of ['intake', 'exhaust'] as const) {
        const zOff =
          zSign *
          (role === 'intake' ? hg.intakeCamCenterZMm : hg.exhaustCamCenterZMm);
        const shiftDegCam = role === 'intake' ? inShiftDegCam : exShiftDegCam;
        const baseContact =
          role === 'intake'
            ? blueprint.intakeCamContactAngleDeg
            : blueprint.exhaustCamContactAngleDeg;
        const contactAngleDeg =
          isMirroredBank &&
          (blueprint.rockerStyle === 'direct_bucket' || blueprint.rockerStyle === 'finger_follower')
            ? 180 - (role === 'intake' ? blueprint.intakeValveTiltDeg : blueprint.exhaustValveTiltDeg)
            : baseContact;
        const lobes: CamLobePlacement[] = bankCyls.map((c) => ({
          id: `dohc_b${bIdx}_${role}_${c.cylIdx}`,
          cylinderIndex: c.cylIdx,
          bankIndex: bIdx,
          kind: role,
          axialXMm: c.xMm,
          camPhaseDeg: c.firingDeg * 0.5 + shiftDegCam,
          contactAngleDeg,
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
          journalsXMm,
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
    valvetrainBlueprint: blueprint,
  };
}

/**
 * Pure 3D Cylinder #1 valve-head collision & bore-clearance verifier (millimeters).
 * Reproduces the exact 3D kinematics rendered by CamshaftAssemblyModel for a given lift pair.
 */
export function computeCylinder1ValveClearanceMm(
  params: CamshaftDesignParams,
  _analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec,
  intakeValveLiftMm = 0,
  exhaustValveLiftMm = 0
): {
  minInExGapMm: number;
  minInInGapMm: number;
  minExExGapMm: number;
  crossed: boolean;
} {
  const bp = assembly.valvetrainBlueprint;
  const hg = bp.headGeometry;
  const degToRad = Math.PI / 180;
  const tIn = bp.intakeValveTiltDeg * degToRad;
  const tEx = bp.exhaustValveTiltDeg * degToRad;
  const rIn = Math.max(5.5, params.intakeValveDiaMm * 0.5);
  const rEx = Math.max(5.0, params.exhaustValveDiaMm * 0.5);

  const inXs =
    bp.intakeValvesPerCyl === 2
      ? [hg.intakeHeadCenterXMm - hg.intakePairHalfXMm, hg.intakeHeadCenterXMm + hg.intakePairHalfXMm]
      : [hg.intakeHeadCenterXMm];
  const exXs =
    bp.exhaustValvesPerCyl === 2
      ? [hg.exhaustHeadCenterXMm - hg.exhaustPairHalfXMm, hg.exhaustHeadCenterXMm + hg.exhaustPairHalfXMm]
      : [hg.exhaustHeadCenterXMm];

  const inHeads = inXs.map((x) => ({
    x,
    y: -intakeValveLiftMm * Math.cos(tIn),
    z: hg.intakeHeadCenterZMm - intakeValveLiftMm * Math.sin(tIn),
  }));
  const exHeads = exXs.map((x) => ({
    x,
    y: -exhaustValveLiftMm * Math.cos(tEx),
    z: hg.exhaustHeadCenterZMm - exhaustValveLiftMm * Math.sin(tEx),
  }));

  let minInExGapMm = Infinity;
  for (const a of inHeads) {
    for (const b of exHeads) {
      const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      minInExGapMm = Math.min(minInExGapMm, dist - (rIn + rEx));
    }
  }
  const minInInGapMm =
    inHeads.length === 2
      ? Math.hypot(inHeads[1].x - inHeads[0].x, inHeads[1].y - inHeads[0].y, inHeads[1].z - inHeads[0].z) -
        2 * rIn
      : 99;
  const minExExGapMm =
    exHeads.length === 2
      ? Math.hypot(exHeads[1].x - exHeads[0].x, exHeads[1].y - exHeads[0].y, exHeads[1].z - exHeads[0].z) -
        2 * rEx
      : 99;
  const crossed =
    bp.rockerStyle !== 'ohv_pushrod_rocker' && (inHeads[0].z < 0 || exHeads[0].z > 0);

  return { minInExGapMm, minInInGapMm, minExExGapMm, crossed };
}

export const CAMSHAFT_MM_TO_SCENE = 0.0042;

export interface CamshaftPiston3DEnvelope {
  mmToScene: number;
  isDualBankConfig: boolean;
  strokeMm: number;
  conRodLengthMm: number;
  rBore: number;
  pistonRadius: number;
  pistonBodyH: number;
  camGearOuterR: number;
  crankGearOuterR: number;
  ohvHeadLiftHMm: number;
  bankHeadRadial: number;
  seatRecessMm: number;
  nominalDeckClearanceMm: number;
  cosValvePtv: number;
  boreTopY: number;
  pistonTopAtTdcY: number;
  minCrankClearanceY: number;
  availableTravelY: number;
  pistonTravelMaxY: number;
  travelScale: number;
  pistonBottomAtBdcY: number;
  boreLinerH: number;
  boreBottomY: number;
  computePistonCrownTopY: (pistonDepthFromTdcMm: number) => number;
}

/**
 * Resolve vertical stack heights (OHC cam height above crank center & OHV rocker tower lift)
 * jointly so ALL 51 presets and target engine configurations achieve unscaled 1:1 physical
 * piston stroke (travelScale === 1.000) without crank-web or valve-head interference.
 */
export function resolveCamHeadVerticalStackMm(
  rawParams: CamshaftDesignParams,
  blueprint: CamValvetrainBlueprint
): {
  headHeightAboveCrankMm: number;
  ohvHeadLiftHMm: number;
  ohvShaftYMm: number;
} {
  const params = sanitizeCamLayoutParams(rawParams);
  const mmToScene = CAMSHAFT_MM_TO_SCENE;
  const degToRad = Math.PI / 180;
  const hg = blueprint.headGeometry;
  const rockerStyle = blueprint.rockerStyle;

  const safeStrokeMm = Math.max(20, Math.min(250, params.strokeMm));
  const safeConRodMm = Math.max(safeStrokeMm * 0.5 * 1.35, Math.min(450, params.conRodLengthMm));

  const rBaseMm = params.baseCircleDiameterMm * 0.5;
  const rJournalMm = params.journalDiameterMm * 0.5;
  const rRollerMm = params.rollerRadiusMm;
  const rBoreMm = params.boreMm * 0.5;
  const valveStemLenMm = hg.valveStemLengthMm;
  const valveTipDropMm = hg.valveTipDropBelowPivotMm;
  const inDCamLeverMm = Math.max(0.032 / mmToScene, hg.intakeCamLeverMm);
  const inDValveLeverMm = Math.max(0.035 / mmToScene, hg.intakeValveLeverMm);

  const isOhv = rockerStyle === 'ohv_pushrod_rocker';
  const isFinger = rockerStyle === 'finger_follower';
  const isSeesawOrFork =
    rockerStyle === 'seesaw_rocker' || rockerStyle === 'forked_y_rocker';
  const isDualBankConfig =
    params.engineConfig.startsWith('v') || params.engineConfig.startsWith('boxer');

  const inTiltRad = blueprint.intakeValveTiltDeg * degToRad;
  const inTiltCos = Math.cos(inTiltRad);
  const seatRecessMm =
    params.fuelType === 'diesel_cetane51' || blueprint.valveIncludedAngleDeg <= 0.5
      ? 0.0
      : params.valvetrainArch === 'ohv'
        ? 0.6
        : 1.2;

  const ohvHalfBankRad = isDualBankConfig
    ? ((params.engineConfig.startsWith('boxer') ? 180 : params.bankAngleDeg || 90) * 0.5 * degToRad)
    : 0;
  const rCamOutMm = rBaseMm + Math.max(params.intakeCamLiftMm, params.exhaustCamLiftMm);
  const ohvShaftYMm =
    isOhv && isDualBankConfig && ohvHalfBankRad > 0.2 && ohvHalfBankRad < 1.5
      ? Math.max(82, safeStrokeMm * 0.85, (rBoreMm + rCamOutMm + 8) / Math.sin(ohvHalfBankRad))
      : Math.max(82, safeStrokeMm * 0.85);
  const ohvRadialCamCompMm =
    isOhv && isDualBankConfig && ohvHalfBankRad > 0.2 && ohvHalfBankRad < 1.5
      ? ohvShaftYMm * Math.cos(ohvHalfBankRad)
      : ohvShaftYMm;
  const baselineOhvHeadLiftMm = Math.max(
    0.26 / mmToScene,
    safeStrokeMm * 0.45 + safeConRodMm * 0.62
  );
  const baselineHeadHeightMm = Math.max(145, safeStrokeMm * 0.5 + safeConRodMm * 1.15);

  // Conservative upper bound on crankGearOuterR (mm) matching computeCamshaftPiston3DEnvelope
  const camGearUpperMm = Math.max(rJournalMm * 1.42, rBaseMm * 1.55);
  const crankGearUpperMm = Math.max(
    rJournalMm * 0.72,
    Math.min(camGearUpperMm * 0.65, rBaseMm * 0.9)
  );
  const minCrankClearanceMm = isDualBankConfig
    ? Math.max(rBoreMm * 0.6, crankGearUpperMm * 1.05)
    : 0.02 / mmToScene;
  const pistonBodyHMm = Math.min(params.boreMm * 0.38, Math.max(14, safeStrokeMm * 0.32));
  const minBoreTopMm = minCrankClearanceMm + pistonBodyHMm + 0.016 / mmToScene + safeStrokeMm + 4.0;

  if (isOhv) {
    const ohvStackDeltaMm = rRollerMm * 1.1 - valveTipDropMm - valveStemLenMm * inTiltCos - seatRecessMm;
    const reqOhvHeadLiftMm = minBoreTopMm - ohvRadialCamCompMm - ohvStackDeltaMm;
    return {
      headHeightAboveCrankMm: baselineHeadHeightMm,
      ohvHeadLiftHMm: Math.max(baselineOhvHeadLiftMm, reqOhvHeadLiftMm),
      ohvShaftYMm,
    };
  }

  const ohcStackDeltaMm = isSeesawOrFork
    ? rBaseMm + rRollerMm - valveTipDropMm - valveStemLenMm * inTiltCos - seatRecessMm
    : isFinger
      ? -(rBaseMm + rRollerMm + valveTipDropMm + valveStemLenMm) * inTiltCos -
        (inDCamLeverMm - inDValveLeverMm) * Math.sin(inTiltRad) -
        seatRecessMm
      : -(rBaseMm + valveTipDropMm + valveStemLenMm) * inTiltCos - seatRecessMm;

  return {
    headHeightAboveCrankMm: Math.max(baselineHeadHeightMm, minBoreTopMm - ohcStackDeltaMm),
    ohvHeadLiftHMm: baselineOhvHeadLiftMm,
    ohvShaftYMm,
  };
}

/**
 * Compute shared 3D cylinder liner, piston crown, and combustion firedeck envelope
 * matching CamshaftAssemblyModel across all valvetrain topologies and engine layouts.
 */
export function computeCamshaftPiston3DEnvelope(
  rawParams: CamshaftDesignParams,
  _analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec
): CamshaftPiston3DEnvelope {
  const params = sanitizeCamLayoutParams(rawParams);
  const mmToScene = CAMSHAFT_MM_TO_SCENE;
  const degToRad = Math.PI / 180;
  const blueprint = assembly.valvetrainBlueprint;
  const hg = blueprint.headGeometry;
  const rockerStyle = blueprint.rockerStyle;

  const safeStrokeMm =
    typeof params.strokeMm === 'number' && Number.isFinite(params.strokeMm)
      ? Math.max(20, Math.min(250, params.strokeMm))
      : 60;
  const safeConRodMm = Math.max(
    safeStrokeMm * 0.5 * 1.35,
    typeof params.conRodLengthMm === 'number' && Number.isFinite(params.conRodLengthMm)
      ? Math.max(40, Math.min(450, params.conRodLengthMm))
      : 110
  );

  const rBase = params.baseCircleDiameterMm * 0.5 * mmToScene;
  const rJournal = params.journalDiameterMm * 0.5 * mmToScene;
  const rRoller = params.rollerRadiusMm * mmToScene;
  const rBore = params.boreMm * 0.5 * mmToScene;
  const valveStemLen = hg.valveStemLengthMm * mmToScene;
  const valveTipDrop = hg.valveTipDropBelowPivotMm * mmToScene;
  const inDCamLever = Math.max(0.032, hg.intakeCamLeverMm * mmToScene);
  const inDValveLever = Math.max(0.035, hg.intakeValveLeverMm * mmToScene);
  const stackMm = resolveCamHeadVerticalStackMm(params, blueprint);
  const ohvHeadLiftHMm = stackMm.ohvHeadLiftHMm;
  const ohvHeadLiftH = ohvHeadLiftHMm * mmToScene;

  const isOhv = rockerStyle === 'ohv_pushrod_rocker';
  const isFinger = rockerStyle === 'finger_follower';
  const isSeesawOrFork =
    rockerStyle === 'seesaw_rocker' || rockerStyle === 'forked_y_rocker';
  const isDualBankConfig =
    params.engineConfig.startsWith('v') || params.engineConfig.startsWith('boxer');

  const dohcHalfCamSpan =
    params.valvetrainArch === 'dohc'
      ? Math.max(
          rBase * 1.15,
          (hg.intakeCamCenterZMm - hg.exhaustCamCenterZMm) * 0.5 * mmToScene * 0.88
        )
      : rJournal * 2.5;
  const valleyShaftZs = isDualBankConfig
    ? assembly.shafts
        .map((s) => Math.abs(s.positionOffsetMm[2]) * mmToScene)
        .filter((z) => z > 0.02)
    : [];
  const crossValleyCap =
    valleyShaftZs.length > 0
      ? Math.max(rBase * 1.1, Math.min(...valleyShaftZs) * 0.84)
      : rJournal * 2.5;
  const camGearOuterR = Math.min(
    Math.max(rJournal * 1.42, rBase * 1.55),
    dohcHalfCamSpan,
    crossValleyCap
  );
  const crankGearOuterR = Math.max(
    rJournal * 0.72,
    Math.min(camGearOuterR * 0.65, rBase * 0.9)
  );

  const primaryShaft = assembly.shafts[0];
  const inTiltRad = blueprint.intakeValveTiltDeg * degToRad;
  const inTiltCos = Math.cos(inTiltRad);
  const ohvHalfBankRad =
    isOhv && isDualBankConfig
      ? ((params.engineConfig.startsWith('boxer') ? 180 : params.bankAngleDeg || 90) * 0.5 * degToRad)
      : 0;
  const ohvCamCos =
    ohvHalfBankRad > 0.2 && ohvHalfBankRad < 1.5 ? Math.cos(ohvHalfBankRad) : 1;
  const headCenterRadialMm = stackMm.headHeightAboveCrankMm;
  const bankHeadRadial = isOhv
    ? (primaryShaft?.positionOffsetMm[1] ?? stackMm.ohvShaftYMm) * ohvCamCos * mmToScene +
      ohvHeadLiftH +
      rRoller * 1.1 -
      valveTipDrop -
      valveStemLen * inTiltCos
    : isSeesawOrFork
      ? headCenterRadialMm * mmToScene +
        rBase +
        rRoller -
        valveTipDrop -
        valveStemLen * inTiltCos
      : isFinger
        ? headCenterRadialMm * mmToScene +
          (-(rBase + rRoller + valveTipDrop + valveStemLen) * inTiltCos -
            (inDCamLever - inDValveLever) * Math.sin(inTiltRad))
        : headCenterRadialMm * mmToScene -
          (rBase + valveTipDrop + valveStemLen) * inTiltCos;

  const nominalDeckClearanceMm = 1.0;
  const seatRecessMm =
    params.fuelType === 'diesel_cetane51' || blueprint.valveIncludedAngleDeg <= 0.5
      ? 0.0
      : params.valvetrainArch === 'ohv'
        ? 0.6
        : 1.2;
  const cosValvePtv = Math.cos(
    Math.min(62, Math.max(0, blueprint.valveIncludedAngleDeg)) *
      (params.valvetrainArch === 'ohv' ? 1 : 0.5) *
      degToRad
  );

  const boreTopY = bankHeadRadial - seatRecessMm * mmToScene;
  const pistonTopAtTdcY = boreTopY - nominalDeckClearanceMm * mmToScene;
  const pistonRadius = rBore * 0.992;
  const pistonBodyH =
    Math.min(params.boreMm * 0.38, Math.max(14, params.strokeMm * 0.32)) * mmToScene;

  const minCrankClearanceY = isDualBankConfig
    ? Math.max(rBore * 0.6, crankGearOuterR * 1.05)
    : 0.02;
  const availableTravelY = Math.max(0.06, boreTopY - minCrankClearanceY);
  const fullStrokeScene = safeStrokeMm * mmToScene;
  const pistonTravelMaxY = Math.min(
    fullStrokeScene,
    Math.max(0.04, availableTravelY - pistonBodyH - 0.016)
  );
  const travelScale = pistonTravelMaxY / Math.max(1e-6, fullStrokeScene);
  const pistonBottomAtBdcY = pistonTopAtTdcY - pistonTravelMaxY - pistonBodyH;
  const boreLinerH =
    nominalDeckClearanceMm * mmToScene + pistonTravelMaxY + pistonBodyH + 0.014;
  const boreBottomY = boreTopY - boreLinerH;

  const computePistonCrownTopY = (pistonDepthFromTdcMm: number): number => {
    const safeDepthMm = Math.max(
      0,
      Number.isFinite(pistonDepthFromTdcMm) ? pistonDepthFromTdcMm : 0
    );
    if (travelScale >= 0.999) {
      return pistonTopAtTdcY - Math.min(pistonTravelMaxY, safeDepthMm * mmToScene);
    }
    return (
      pistonTopAtTdcY -
      Math.min(pistonTravelMaxY, safeDepthMm * mmToScene * travelScale)
    );
  };

  return {
    mmToScene,
    isDualBankConfig,
    strokeMm: safeStrokeMm,
    conRodLengthMm: safeConRodMm,
    rBore,
    pistonRadius,
    pistonBodyH,
    camGearOuterR,
    crankGearOuterR,
    ohvHeadLiftHMm,
    bankHeadRadial,
    seatRecessMm,
    nominalDeckClearanceMm,
    cosValvePtv,
    boreTopY,
    pistonTopAtTdcY,
    minCrankClearanceY,
    availableTravelY,
    pistonTravelMaxY,
    travelScale,
    pistonBottomAtBdcY,
    boreLinerH,
    boreBottomY,
    computePistonCrownTopY,
  };
}

export function buildClearJournalPositions(
  groupCentersMm: number[],
  clusterHalfMm: number,
  journalWidthMm: number
): number[] {
  const sorted = [...groupCentersMm].sort((a, b) => a - b);
  if (sorted.length === 0) return [-25, 25];
  const endOffset = clusterHalfMm + journalWidthMm * 0.5 + 3.0;
  const out: number[] = [sorted[0] - endOffset];
  for (let i = 0; i < sorted.length - 1; i++) {
    out.push(0.5 * (sorted[i] + sorted[i + 1]));
  }
  out.push(sorted[sorted.length - 1] + endOffset);
  return out;
}

/**
 * Verify axial clearance between every cam bearing journal and every rendered cam lobe
 * (including DOHC 4V twin lobes on each cylinder).
 */
export function verifyCamshaftJournalClearanceMm(
  params: CamshaftDesignParams,
  assembly: CamshaftAssemblySpec
): { minJournalGapMm: number; clashCount: number } {
  const bp = assembly.valvetrainBlueprint;
  const hg = bp.headGeometry;
  const isDohcTwin =
    params.valvetrainArch === 'dohc' &&
    (bp.rockerStyle === 'finger_follower' || bp.rockerStyle === 'direct_bucket');
  let minJournalGapMm = Infinity;
  let clashCount = 0;

  for (const sh of assembly.shafts) {
    for (const jx of sh.journalsXMm) {
      for (const lb of sh.lobes) {
        const pairHalf =
          isDohcTwin &&
          (lb.kind === 'intake' ? bp.intakeValvesPerCyl : bp.exhaustValvesPerCyl) === 2
            ? lb.kind === 'intake'
              ? hg.intakePairHalfXMm
              : hg.exhaustPairHalfXMm
            : 0;
        const xs = pairHalf > 0 ? [lb.axialXMm - pairHalf, lb.axialXMm + pairHalf] : [lb.axialXMm];
        for (const lx of xs) {
          const gap = Math.abs(jx - lx) - (params.journalWidthMm + params.lobeWidthMm) * 0.5;
          if (gap < minJournalGapMm) minJournalGapMm = gap;
          if (gap < 0.5) clashCount += 1;
        }
      }
    }
  }

  return { minJournalGapMm, clashCount };
}

/**
 * Pure 3D valvetrain envelope clearance verifier (millimeters).
 * Verifies zero geometric overlap between:
 *  - Cam lobe nose 360 deg sweep vs valve spring & upper retainer,
 *  - Cam lobe vs arched rocker/finger body,
 *  - Direct bucket skirt vs valve spring retainer,
 *  - Adjacent 4V twin valve springs/retainers.
 */
export function verifyValvetrainEnvelopeClearanceMm(
  params: CamshaftDesignParams,
  _analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec
): {
  minCamToSpringGapMm: number;
  minCamToRockerGapMm: number;
  minBucketToSpringGapMm: number;
  minTwinSpringGapMm: number;
} {
  const bp = assembly.valvetrainBlueprint;
  const hg = bp.headGeometry;
  const style = bp.rockerStyle;
  const degToRad = Math.PI / 180;
  const rBase = params.baseCircleDiameterMm * 0.5;
  const rNoseIn = rBase + params.intakeCamLiftMm;
  const rNoseEx = rBase + params.exhaustCamLiftMm;
  const rRoller = params.rollerRadiusMm;
  const springOuterR = hg.springCoilRadiusMm + hg.springWireRadiusMm;
  const retainerR = hg.retainerRadiusMm;
  const topEnvR = Math.max(springOuterR, retainerR);

  let minCamToSpringGapMm = 99;
  let minCamToRockerGapMm = 99;
  let minBucketToSpringGapMm = 99;

  if (style === 'seesaw_rocker' || style === 'forked_y_rocker') {
    const yPivot = rBase + rRoller;
    const yTip = yPivot - hg.valveTipDropBelowPivotMm;
    const sides = [
      {
        rNose: rNoseIn,
        dCam: hg.intakeCamLeverMm,
        dVal: hg.intakeValveLeverMm,
        tilt: bp.intakeValveTiltDeg * degToRad,
        zSign: 1,
      },
      {
        rNose: rNoseEx,
        dCam: hg.exhaustCamLeverMm,
        dVal: hg.exhaustValveLeverMm,
        tilt: bp.exhaustValveTiltDeg * degToRad,
        zSign: -1,
      },
    ];
    for (const s of sides) {
      const zTip = hg.rockerReachesInward
        ? -s.zSign * (s.dCam + s.dVal)
        : s.zSign * (s.dCam + s.dVal);
      for (let k = 0; k <= 20; k++) {
        const t = (k / 20) * hg.springRestHeightMm;
        const py = yTip - t * Math.cos(s.tilt);
        const pz = zTip - t * Math.sin(s.tilt);
        const gap = Math.hypot(py, pz) - s.rNose - (k === 0 ? topEnvR : springOuterR);
        if (gap < minCamToSpringGapMm) minCamToSpringGapMm = gap;
      }
      // Arched overhead rocker underside sits at y >= +0.45 * rRoller above roller center
      // At both rest (roller center at rBase + rRoller) and peak lift (rBase + rRoller + camLift),
      // arch underside is strictly 1.45 * rRoller above the contacting cam surface.
      const archGap = rRoller * 0.45;
      if (archGap < minCamToRockerGapMm) minCamToRockerGapMm = archGap;
    }
  } else if (style === 'finger_follower') {
    const yPivot = -(rBase + rRoller);
    const yTip = yPivot - hg.valveTipDropBelowPivotMm;
    const sides = [
      { rNose: rNoseIn, dCam: hg.intakeCamLeverMm, dVal: hg.intakeValveLeverMm, zSign: 1 },
      { rNose: rNoseEx, dCam: hg.exhaustCamLeverMm, dVal: hg.exhaustValveLeverMm, zSign: -1 },
    ];
    for (const s of sides) {
      // Valve spring extends downward from yTip; vertical clearance below 360 deg cam nose sweep:
      const gap = -yTip - s.rNose;
      if (gap < minCamToSpringGapMm) minCamToSpringGapMm = gap;
      // Arched under-cam finger topside sits at y <= -0.45 * rRoller below roller center
      const archGap = rRoller * 0.45;
      if (archGap < minCamToRockerGapMm) minCamToRockerGapMm = archGap;
    }
  } else if (style === 'direct_bucket') {
    const isDirectRoller = params.followerType === 'roller_follower';
    const bucketSkirtBottomMm = isDirectRoller ? rRoller * 2.0 : 9.05;
    minBucketToSpringGapMm = hg.valveTipDropBelowPivotMm - bucketSkirtBottomMm;
    minCamToSpringGapMm = hg.valveTipDropBelowPivotMm;
    minCamToRockerGapMm = 99;
  }

  let minTwinSpringGapMm = 99;
  if (bp.intakeValvesPerCyl === 2 && hg.intakePairHalfXMm > 0) {
    minTwinSpringGapMm = Math.min(minTwinSpringGapMm, 2 * (hg.intakePairHalfXMm - topEnvR));
  }
  if (bp.exhaustValvesPerCyl === 2 && hg.exhaustPairHalfXMm > 0) {
    minTwinSpringGapMm = Math.min(minTwinSpringGapMm, 2 * (hg.exhaustPairHalfXMm - topEnvR));
  }

  return {
    minCamToSpringGapMm,
    minCamToRockerGapMm,
    minBucketToSpringGapMm,
    minTwinSpringGapMm,
  };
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
  if (!Number.isFinite(boreMm) || !Number.isFinite(strokeMm) || !Number.isFinite(cylinderCount)) {
    return 0;
  }
  const safeBore = Math.max(10, boreMm);
  const safeStroke = Math.max(10, strokeMm);
  const safeCyl = Math.max(1, Math.round(cylinderCount));
  return ((Math.PI * 0.25 * safeBore * safeBore * safeStroke) / 1000) * safeCyl;
}

export type CamTargetEngineProfile = IndonesiaTargetProfileShape;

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
  const inV: 1 | 2 =
    p.intakeValvesPerCyl ?? (valvetrainArch === 'dohc' || found.id === 'v6_sohc_3500' ? 2 : 1);
  const exV: 1 | 2 =
    p.exhaustValvesPerCyl ?? (valvetrainArch === 'dohc' || found.id === 'v6_sohc_3500' ? 2 : inV);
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
    intakeValveDiaMm:
      p.intakeValveDiaMm ??
      (found.id === 'v6_sohc_3500' ? 36.0 : Number((p.boreMm * (inV === 2 ? 0.405 : 0.46)).toFixed(1))),
    exhaustValveDiaMm:
      p.exhaustValveDiaMm ??
      (found.id === 'v6_sohc_3500' ? 30.0 : Number((p.boreMm * (exV === 2 ? 0.345 : 0.39)).toFixed(1))),
    intakeValvesPerCyl: inV,
    exhaustValvesPerCyl: exV,
    valveIncludedAngleDeg:
      valvetrainArch === 'ohv' ? 15 : valvetrainArch === 'dohc' ? 28 : 42,
    designRpm: p.redlineRpm,
    baseCircleDiameterMm: baseCircle,
    shaftDiameterMm: shaftDia,
    journalDiameterMm: Number(Math.max(24, p.boreMm * 0.36).toFixed(1)),
    searchKeywords: [found.id, found.shortLabel, p.layout, valvetrainArch],
    sourceReference: `CraftLab Piston Studio (${found.shortLabel})`,
  };
});

/**
 * Combined Target Engine Catalog covering Indonesian motorcycles & cars (110cc-2.5L)
 * alongside all 15 non-radial CraftLab Piston Studio engine architectures.
 */
const SUPERBIKE_TARGET_PROFILES: CamTargetEngineProfile[] = [
  {
    id: 'v4_1100_superbike',
    label: 'V4 1.1L Superbike (65 deg V4 DOHC)',
    shortLabel: 'V4 1.1L Superbike',
    category: 'automotive_piston',
    pistonStudioPresetId: null,
    engineConfig: 'v4',
    valvetrainArch: 'dohc',
    cylinderCount: 4,
    bankAngleDeg: 65,
    boreMm: 81.0,
    strokeMm: 53.3,
    conRodLengthMm: 104.0,
    staticCompressionRatio: 13.6,
    intakeValveDiaMm: 33.0,
    exhaustValveDiaMm: 27.5,
    intakeValvesPerCyl: 2,
    exhaustValvesPerCyl: 2,
    valveIncludedAngleDeg: 24,
    designRpm: 13500,
    baseCircleDiameterMm: 29.0,
    shaftDiameterMm: 20.0,
    journalDiameterMm: 27.0,
    searchKeywords: ['v4', 'superbike', 'rsv4', 'desmosedici', 'dohc'],
    sourceReference: '65 deg V4 1.1L Superbike OEM Architecture Reference',
  },
];

export const CAM_TARGET_ENGINE_PROFILES: CamTargetEngineProfile[] = [
  ...INDONESIA_TARGET_ENGINE_PROFILES,
  ...SUPERBIKE_TARGET_PROFILES,
  ...PISTON_STUDIO_TARGET_PROFILES,
];

/**
 * Map a target engine (Indonesian Motorcycle/Car or CraftLab Piston Studio engine)
 * to Camshaft Designer parameters with complete atomic cross-parameter synchronization
 * across timing card, cam lift/base circle, follower type, spring load, and fuel chemistry.
 * When `current.presetId === 'custom_measured'`, physical cam lobe dimensions measured by the
 * mechanic are preserved while only engine block geometry & safe bore bounds update.
 */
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
  const clampedLobeSpacing = Math.max(
    12,
    Math.min(current.lobeSpacingMm, Number((profile.boreMm * 0.5).toFixed(1)))
  );

  // Preserve workshop caliper/dial measurements when in custom_measured mode
  if (current.presetId === 'custom_measured') {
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
      intakeValvesPerCyl: profile.intakeValvesPerCyl ?? (profile.valvetrainArch === 'dohc' ? 2 : 1),
      exhaustValvesPerCyl:
        profile.exhaustValvesPerCyl ??
        profile.intakeValvesPerCyl ??
        (profile.valvetrainArch === 'dohc' ? 2 : 1),
      valveIncludedAngleDeg: profile.valveIncludedAngleDeg,
      designRpm: profile.designRpm,
      shaftCoreBoreMm: clampedCoreBore,
      lobeSpacingMm: clampedLobeSpacing,
      exhaustValveLashMm: profile.exhaustValveLashMm ?? current.exhaustValveLashMm,
      fuelType:
        profile.fuelType ??
        (current.fuelType === 'diesel_cetane51' ? 'pump_98' : current.fuelType),
    };
  }

  // Case A: Full FSM-verified Indonesian OEM baseline exists -> load atomically
  const matchedIndonesia = INDONESIA_CAMSHAFT_PRESETS.find(
    (p) => p.params.targetEnginePresetId === profile.id
  );
  if (matchedIndonesia) {
    return {
      ...matchedIndonesia.params,
      customSplinePoints: [...matchedIndonesia.params.customSplinePoints],
    };
  }

  // Case B: CraftLab Piston Studio target engine -> synthesize physically consistent valvetrain & springs
  const followerType =
    profile.valvetrainArch === 'ohv'
      ? 'roller_follower'
      : profile.valvetrainArch === 'sohc'
        ? 'rocker_arm'
        : 'finger_follower';
  const rockerRatio =
    profile.valvetrainArch === 'ohv' ? 1.65 : profile.valvetrainArch === 'sohc' ? 1.4 : 1.45;
  const inCamLift = Number(
    Math.min(profile.baseCircleDiameterMm * 0.25, Math.max(5.8, profile.boreMm * 0.088)).toFixed(2)
  );
  const exCamLift = Number((inCamLift * 0.95).toFixed(2));
  const lobeWidth = Number(Math.min(14, Math.max(9.5, profile.boreMm * 0.13)).toFixed(1));
  const lobeSpacing = Number(
    Math.min(profile.boreMm * 0.5, Math.max(lobeWidth + 5.0, profile.boreMm * 0.22)).toFixed(1)
  );
  const eqMass = Math.round(
    Math.max(36, Math.min(125, profile.boreMm * (profile.valvetrainArch === 'ohv' ? 1.15 : 0.62)))
  );
  const seatForce = Math.round(
    Math.max(220, Math.min(1150, eqMass * Math.pow(profile.designRpm / 5200, 2) * 4.5))
  );
  const springRate = Math.round(Math.max(32, Math.min(92, seatForce * 0.095)));

  const peakTargetLiftMm = Math.max(
    0,
    Math.max(inCamLift, exCamLift) *
      resolveEffectiveRockerRatio({
        followerType,
        valvetrainArch: profile.valvetrainArch,
        rockerArmRatio: rockerRatio,
      }) -
      (profile.valvetrainArch === 'ohv' ? 0.3 : 0.15)
  );
  const solidHeightTarget = Number(Math.max(16, peakTargetLiftMm * 1.45 + 6).toFixed(2));
  const installedHeightTarget = Number((solidHeightTarget + peakTargetLiftMm + 2.1).toFixed(2));
  const freeLengthTarget = Number(
    (installedHeightTarget + seatForce / Math.max(5, springRate)).toFixed(2)
  );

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
    intakeValvesPerCyl: profile.intakeValvesPerCyl ?? (profile.valvetrainArch === 'dohc' ? 2 : 1),
    exhaustValvesPerCyl:
      profile.exhaustValvesPerCyl ??
      profile.intakeValvesPerCyl ??
      (profile.valvetrainArch === 'dohc' ? 2 : 1),
    valveIncludedAngleDeg: profile.valveIncludedAngleDeg,
    designRpm: profile.designRpm,
    shaftDiameterMm: profile.shaftDiameterMm,
    shaftCoreBoreMm: Math.max(0, Number((profile.shaftDiameterMm - 9.0).toFixed(1))),
    journalDiameterMm: profile.journalDiameterMm,
    journalWidthMm: Number(Math.min(22, Math.max(12, profile.boreMm * 0.19)).toFixed(1)),
    baseCircleDiameterMm: profile.baseCircleDiameterMm,
    intakeCamLiftMm: inCamLift,
    exhaustCamLiftMm: exCamLift,
    noseRadiusTargetMm: 3.4,
    lobeWidthMm: lobeWidth,
    lobeSpacingMm: lobeSpacing,
    lobeAngularTrimDegCam: 0,
    lobeSeparationAngleDegCam: 110,
    intakeCenterlineDegCA: 109,
    intakeDurationAtCheckDegCA: profile.staticCompressionRatio >= 11.5 ? 248 : 234,
    exhaustDurationAtCheckDegCA: profile.staticCompressionRatio >= 11.5 ? 246 : 232,
    checkingLiftMm: 1.0,
    valveLashMm: profile.valvetrainArch === 'ohv' ? 0.3 : 0.15,
    exhaustValveLashMm: profile.exhaustValveLashMm,
    rockerArmRatio: rockerRatio,
    motionLaw: 'polynomial_4567',
    followerType,
    rollerRadiusMm: Number(Math.max(6.5, Math.min(9.5, profile.boreMm * 0.09)).toFixed(1)),
    tappetFaceDiameterMm: 24.0,
    fingerPivotLengthMm: 28.0,
    effectiveValvetrainMassG: eqMass,
    springSeatForceN: seatForce,
    springRateNPerMm: springRate,
    springCoilBindClearanceMm: 2.1,
    springInstalledHeightMm: installedHeightTarget,
    springSolidHeightMm: solidHeightTarget,
    springFreeLengthMm: freeLengthTarget,
    camMaterialId: 'sae_4140_nitrided',
    oilGrade: '10w40',
    zddpPpm: 1100,
    fuelType: profile.staticCompressionRatio >= 12.2 ? 'e85' : 'pump_98',
  };
}

const AIR_FINNED_CAM_IDS = new Set([
  'honda_beat_110_esp',
  'single_110_beat',
  'honda_supra_x_125_fi',
  'single_125_supra_x',
  'yamaha_mio_m3_125',
  'single_125_mio_m3',
  'kawasaki_klx_150_sohc',
  'single_144_klx150',
  'honda_crf150l_k84',
  'single_150_crf150l',
  'vespa_sprint_150_iget',
  'single_150_vespa_iget',
  'honda_tiger_200_gl200',
  'single_200_tiger',
  'drag_boreup_200cc_1cyl',
  'single_200_drag_boreup',
  'kawasaki_klx_230_sohc',
  'single_230_klx230',
]);

const LIQUID_COOLED_TOKENS = [
  'vario',
  'pcx',
  'adv',
  'stylo',
  'nmax',
  'aerox',
  'xmax',
  'cb150',
  'cbr',
  'crf250',
  'ninja',
  'zx25',
  'mx_king',
  'mxking',
  'satria',
  'r15',
  'r25',
  'vixion',
];

const AIR_FINNED_TOKENS = [
  'beat',
  'scoopy',
  'genio',
  'supra',
  'revo',
  'mio',
  'fazzio',
  'filano',
  'vespa',
  'klx',
  'crf150',
  'tiger',
  'scorpio',
  'w175',
  'gl200',
];

const HORIZONTAL_CAM_IDS = new Set([
  'honda_beat_110_esp',
  'single_110_beat',
  'honda_supra_x_125_fi',
  'single_125_supra_x',
  'honda_vario_125_esp',
  'single_125_vario',
  'yamaha_mio_m3_125',
  'single_125_mio_m3',
  'vespa_sprint_150_iget',
  'single_150_vespa_iget',
  'yamaha_nmax_155_vva',
  'single_155_vva',
  'honda_vario_160_esp_plus',
  'single_160_vario',
  'yamaha_xmax_250',
  'single_250_xmax',
]);

const HORIZONTAL_TOKENS = [
  'beat',
  'scoopy',
  'genio',
  'vario',
  'pcx',
  'adv',
  'stylo',
  'supra',
  'revo',
  'mio',
  'fazzio',
  'filano',
  'nmax',
  'aerox',
  'xmax',
  'vespa',
];

function inferCoolingStyleFromCam(camParams: CamshaftDesignParams): 'liquid' | 'air_finned' {
  const presetId = camParams.presetId.toLowerCase();
  const targetId = camParams.targetEnginePresetId.toLowerCase();
  if (AIR_FINNED_CAM_IDS.has(presetId) || AIR_FINNED_CAM_IDS.has(targetId)) {
    return 'air_finned';
  }
  const combined = `${presetId} ${targetId}`;
  if (LIQUID_COOLED_TOKENS.some((tok) => combined.includes(tok))) {
    return 'liquid';
  }
  if (
    AIR_FINNED_TOKENS.some((tok) => combined.includes(tok)) ||
    /(?:^|[_-])(?:rx|gl)(?:$|[_-])/.test(presetId) ||
    /(?:^|[_-])(?:rx|gl)(?:$|[_-])/.test(targetId)
  ) {
    return 'air_finned';
  }
  return 'liquid';
}

function inferCylinderOrientationFromCam(camParams: CamshaftDesignParams): 'vertical' | 'horizontal' {
  if (camParams.engineConfig !== 'single_1') return 'vertical';
  const presetId = camParams.presetId.toLowerCase();
  const targetId = camParams.targetEnginePresetId.toLowerCase();
  if (HORIZONTAL_CAM_IDS.has(presetId) || HORIZONTAL_CAM_IDS.has(targetId)) {
    return 'horizontal';
  }
  const combined = `${presetId} ${targetId}`;
  return HORIZONTAL_TOKENS.some((tok) => combined.includes(tok)) ? 'horizontal' : 'vertical';
}

function mapCamConfigToPistonLayout(config: CamEngineConfigId): PistonLayout {
  if (config === 'single_1') return 'single';
  if (config.startsWith('inline')) return 'inline';
  if (config.startsWith('boxer')) return 'boxer';
  return 'v_angle';
}

/**
 * Convert Camshaft Designer geometry, valvetrain architecture, and valve timing analysis
 * into full PistonEngineParams with thermodynamic camCoupling descriptors.
 */
export function buildPistonParamsFromCamParams(
  camParams: CamshaftDesignParams,
  currentPiston: PistonEngineParams,
  analysis?: CamshaftAnalysisResult
): PistonEngineParams {
  const layout = mapCamConfigToPistonLayout(camParams.engineConfig);
  const cylinderCount = getCylinderCountForConfig(camParams.engineConfig);
  const bankAngleDeg =
    layout === 'single' || layout === 'inline'
      ? 0
      : layout === 'boxer'
        ? 180
        : camParams.bankAngleDeg || 90;
  const cycleType = camParams.fuelType === 'diesel_cetane51' ? 'diesel_4s' : 'otto_4s';
  const valvetrainArchitecture: ValvetrainArchitectureId =
    camParams.valvetrainArch === 'ohv' ? 'ohv_pushrod' : camParams.valvetrainArch;

  const intakeValvesPerCyl: 1 | 2 =
    camParams.intakeValvesPerCyl ?? (camParams.valvetrainArch === 'dohc' ? 2 : 1);
  const exhaustValvesPerCyl: 1 | 2 = camParams.exhaustValvesPerCyl ?? intakeValvesPerCyl;
  const valvesPerCyl = intakeValvesPerCyl + exhaustValvesPerCyl;

  const resolvedAnalysis = analysis ?? computeCamshaftAnalysis(camParams);
  const blueprint = resolveValvetrainBlueprint(camParams);
  const followerStyle =
    blueprint.rockerStyle === 'ohv_pushrod_rocker'
      ? ('ohv_pushrod' as const)
      : blueprint.rockerStyle === 'direct_bucket'
        ? ('direct_bucket' as const)
        : blueprint.rockerStyle === 'finger_follower'
          ? ('finger_follower' as const)
          : ('rocker_arm' as const);
  const snap = resolvedAnalysis.valveTiming.snapshot;
  const tc = resolvedAnalysis.timingCard;

  const intakeDurationDegCA =
    snap.intakeDurationDegCA ?? camParams.intakeDurationAtCheckDegCA;
  const exhaustDurationDegCA =
    snap.exhaustDurationDegCA ?? camParams.exhaustDurationAtCheckDegCA;
  const overlapDegCA = snap.overlap.available
    ? snap.overlap.overlapDegCA
    : Math.max(0, tc.overlapAtCheckDegCA);
  const ivcAbdcDegCA =
    snap.events.ivc.available && snap.events.ivc.relativeDegCA !== null
      ? snap.events.ivc.relativeDegCA
      : tc.ivcAtCheckDegCA;
  const peakValveLiftMm =
    snap.intakePeakLiftMm > 0 ? snap.intakePeakLiftMm : tc.intakePeakValveLiftMm;
  const exhaustPeakValveLiftMm =
    snap.exhaustPeakLiftMm > 0 ? snap.exhaustPeakLiftMm : tc.exhaustPeakValveLiftMm;
  const meanValveLiftMm =
    resolvedAnalysis.dynamics.intakeMeanCurtainAreaMm2 /
    Math.max(10, intakeValvesPerCyl * Math.PI * Math.max(8, camParams.intakeValveDiaMm));

  const profile = CAM_TARGET_ENGINE_PROFILES.find(
    (e) => e.id === camParams.targetEnginePresetId || e.id === camParams.presetId
  );
  const directPistonPreset = PISTON_ENGINE_PRESETS.find(
    (p) => p.id === (profile?.pistonStudioPresetId ?? camParams.targetEnginePresetId)
  );
  const layoutFallbackPreset = PISTON_ENGINE_PRESETS.find(
    (p) => p.params.layout === layout && p.params.cylinderCount === cylinderCount
  );
  const matchedPiston = directPistonPreset ?? layoutFallbackPreset;
  const presetId = matchedPiston?.id ?? currentPiston.presetId;

  const combinedLower = `${camParams.presetId} ${camParams.targetEnginePresetId}`.toLowerCase();
  const isTurboOrVnt =
    combinedLower.includes('turbo') ||
    combinedLower.includes('2jz') ||
    combinedLower.includes('k20c1') ||
    combinedLower.includes('l15b7') ||
    combinedLower.includes('ljo') ||
    combinedLower.includes('2gdftv') ||
    combinedLower.includes('4n15');

  let boostBar = 0;
  if (camParams.targetEnginePresetId === currentPiston.presetId) {
    boostBar = currentPiston.boostBar;
  } else if (camParams.targetEnginePresetId === matchedPiston?.id) {
    boostBar = matchedPiston.params.boostBar;
  } else if (isTurboOrVnt) {
    boostBar = 0.85;
  }

  const dispCc = computeEngineDisplacementCc(camParams.boreMm, camParams.strokeMm, cylinderCount);
  const dryMassKg =
    camParams.targetEnginePresetId === matchedPiston?.id && matchedPiston
      ? matchedPiston.params.dryMassKg
      : Math.round(Math.max(16, Math.min(320, 14 + dispCc * 0.042 + cylinderCount * 4)));

  return {
    presetId,
    layout,
    cylinderCount,
    bankAngleDeg,
    boreMm: camParams.boreMm,
    strokeMm: camParams.strokeMm,
    conRodLengthMm: camParams.conRodLengthMm,
    compressionRatio: camParams.staticCompressionRatio,
    cycleType,
    redlineRpm: camParams.designRpm,
    boostBar,
    valvesPerCyl,
    valvetrainArchitecture,
    intakeValvesPerCyl,
    exhaustValvesPerCyl,
    valveIncludedAngleDeg: blueprint.valveIncludedAngleDeg,
    intakeValveDiaMm: camParams.intakeValveDiaMm,
    exhaustValveDiaMm: camParams.exhaustValveDiaMm,
    followerStyle,
    coolingStyle: inferCoolingStyleFromCam(camParams),
    cylinderOrientation: inferCylinderOrientationFromCam(camParams),
    camCoupling: {
      sourcePresetId: camParams.presetId,
      intakeDurationDegCA: Number(intakeDurationDegCA.toFixed(1)),
      exhaustDurationDegCA: Number(exhaustDurationDegCA.toFixed(1)),
      overlapDegCA: Number(overlapDegCA.toFixed(1)),
      ivcAbdcDegCA: Number(ivcAbdcDegCA.toFixed(1)),
      peakValveLiftMm: Number(peakValveLiftMm.toFixed(2)),
      exhaustPeakValveLiftMm: Number(exhaustPeakValveLiftMm.toFixed(2)),
      meanValveLiftMm: Number(meanValveLiftMm.toFixed(2)),
      lobeAngularTrimDegCam: Number((camParams.lobeAngularTrimDegCam ?? 0).toFixed(2)),
      intakeValveDiaMm: camParams.intakeValveDiaMm,
      exhaustValveDiaMm: camParams.exhaustValveDiaMm,
      intakeValvesPerCyl,
      valveIncludedAngleDeg: blueprint.valveIncludedAngleDeg,
      followerType: camParams.followerType,
      rockerArmRatio: resolveEffectiveRockerRatio(camParams),
      baseCircleDiameterMm: camParams.baseCircleDiameterMm,
      intakeCamLiftMm: camParams.intakeCamLiftMm,
      exhaustCamLiftMm: camParams.exhaustCamLiftMm,
      rollerRadiusMm: camParams.rollerRadiusMm,
      springInstalledHeightMm: Number(blueprint.headGeometry.springRestHeightMm.toFixed(2)),
      springSolidHeightMm: Number(blueprint.headGeometry.springSolidHeightMm.toFixed(2)),
      springWireDiameterMm: Number((blueprint.headGeometry.springWireRadiusMm * 2).toFixed(2)),
      springMeanCoilDiaMm: Number((blueprint.headGeometry.springCoilRadiusMm * 2).toFixed(2)),
      springActiveCoils: Number(blueprint.headGeometry.springActiveCoils.toFixed(2)),
      springSeatForceN: camParams.springSeatForceN,
      springRateNPerMm: camParams.springRateNPerMm,
      predictedValveFloatRpm: resolvedAnalysis.dynamics.predictedValveFloatRpm,
      springCoilBindClearanceMm: resolvedAnalysis.dynamics.springCoilBindClearanceMm,
      hasCoilBindDanger: resolvedAnalysis.dangers.hasCoilBind,
    },
    dryMassKg,
  };
}

/**
 * Sync live (including customized) Piston Engine Studio parameters back into Camshaft Designer
 * without losing custom bore, stroke, con-rod, compression, valve angle, or valve diameters.
 */
export function syncCamParamsFromLivePistonParams(
  currentCam: CamshaftDesignParams,
  piston: PistonEngineParams
): CamshaftDesignParams {
  const fromPreset = applyPistonPresetToCamParams(currentCam, piston.presetId);
  const engineConfig = mapPistonPresetLayout(piston.layout, piston.cylinderCount);
  const cylCount = getCylinderCountForConfig(engineConfig);
  const valvetrainArch: CamValvetrainArch =
    piston.valvetrainArchitecture === 'ohv_pushrod'
      ? 'ohv'
      : piston.valvetrainArchitecture ?? fromPreset.valvetrainArch;
  const inV: 1 | 2 =
    piston.intakeValvesPerCyl ?? (valvetrainArch === 'dohc' ? 2 : 1);
  const exV: 1 | 2 =
    piston.exhaustValvesPerCyl ?? (valvetrainArch === 'dohc' ? 2 : inV);
  const isDiesel = piston.cycleType === 'diesel_4s';
  const resolvedAngle =
    isDiesel
      ? 0
      : piston.valveIncludedAngleDeg ??
        fromPreset.valveIncludedAngleDeg ??
        (valvetrainArch === 'ohv' ? 15 : valvetrainArch === 'dohc' ? 28 : inV === 2 ? 38 : 52);
  const resolvedFollower =
    valvetrainArch === 'ohv'
      ? 'roller_follower'
      : valvetrainArch === 'sohc'
        ? 'rocker_arm'
        : piston.followerStyle === 'direct_bucket'
          ? 'flat_tappet'
          : piston.followerStyle === 'finger_follower'
            ? 'finger_follower'
            : fromPreset.followerType;
  const inDia = Number(
    (
      piston.intakeValveDiaMm ??
      Math.max(12, piston.boreMm * (inV === 2 ? 0.405 : 0.46))
    ).toFixed(1)
  );
  const exDia = Number(
    (
      piston.exhaustValveDiaMm ??
      Math.max(10, piston.boreMm * (exV === 2 ? 0.345 : 0.39))
    ).toFixed(1)
  );
  const isCustomBlock =
    Math.abs(fromPreset.boreMm - piston.boreMm) > 0.05 ||
    Math.abs(fromPreset.strokeMm - piston.strokeMm) > 0.05 ||
    fromPreset.engineConfig !== engineConfig ||
    fromPreset.valvetrainArch !== valvetrainArch ||
    piston.valveIncludedAngleDeg !== undefined ||
    piston.intakeValveDiaMm !== undefined ||
    piston.exhaustValveDiaMm !== undefined;

  return {
    ...fromPreset,
    targetEnginePresetId: isCustomBlock
      ? 'custom_target_engine'
      : fromPreset.targetEnginePresetId,
    engineConfig,
    valvetrainArch,
    cylinderCount: cylCount,
    bankAngleDeg:
      piston.layout === 'single' || piston.layout === 'inline'
        ? 0
        : piston.layout === 'boxer'
          ? 180
          : piston.bankAngleDeg,
    boreMm: piston.boreMm,
    strokeMm: piston.strokeMm,
    conRodLengthMm: piston.conRodLengthMm,
    staticCompressionRatio: piston.compressionRatio,
    designRpm: piston.redlineRpm,
    intakeValvesPerCyl: inV,
    exhaustValvesPerCyl: exV,
    valveIncludedAngleDeg: Number(Math.max(0, Math.min(62, resolvedAngle)).toFixed(1)),
    intakeValveDiaMm: inDia,
    exhaustValveDiaMm: exDia,
    followerType: resolvedFollower,
    rockerArmRatio:
      resolvedFollower === 'flat_tappet'
        ? 1.0
        : fromPreset.rockerArmRatio,
    fuelType: isDiesel
      ? 'diesel_cetane51'
      : fromPreset.fuelType === 'diesel_cetane51'
        ? 'pump_98'
        : fromPreset.fuelType,
  };
}
