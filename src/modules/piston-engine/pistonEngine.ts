import {
  attachSuggestionsToFields,
  type CoupledParameterSuggestion,
  type ParameterHealthCheck,
  type SystemDesignHealth,
} from '@/core/engineering/validation/designHealth';
import { pickLang, type AppLanguage } from '@/core/i18n/lang';

export type PistonLayout = 'single' | 'inline' | 'v_angle' | 'boxer' | 'radial';
export type PistonCycleType = 'otto_4s' | 'otto_2s' | 'diesel_4s';
export type FeadArchitectureId =
  | 'moto_internal'
  | 'i4_transverse'
  | 'i6_longitudinal'
  | 'v8_dual_belt'
  | 'supercar_dry_sump'
  | 'boxer_high_deck'
  | 'radial_aero';

export type TimingDriveArchitectureId =
  | 'inline_1chain'
  | 'inline_1belt'
  | 'v_single_belt'
  | 'sohc_v_single_belt'
  | 'sohc_v_endless_chain'
  | 'sohc_v_dual_chain'
  | 'ohv_valley_1chain'
  | 'v_coyote_4chain'
  | 'v_rear_4chain'
  | 'ims_3chain'
  | 'ducati_layshaft_2belt'
  | 'radial_ohv';

export type ValvetrainArchitectureId = 'dohc' | 'sohc' | 'ohv_pushrod';

export type PistonFollowerStyleId =
  | 'direct_bucket'
  | 'finger_follower'
  | 'rocker_arm'
  | 'ohv_pushrod';

export interface PistonCamCoupling {
  sourcePresetId: string;
  intakeDurationDegCA: number;
  exhaustDurationDegCA: number;
  overlapDegCA: number;
  ivcAbdcDegCA: number;
  peakValveLiftMm: number;
  exhaustPeakValveLiftMm?: number;
  meanValveLiftMm: number;
  lobeAngularTrimDegCam?: number;
  intakeValveDiaMm: number;
  exhaustValveDiaMm: number;
  intakeValvesPerCyl: 1 | 2;
  valveIncludedAngleDeg?: number;
  followerType?:
    | 'flat_tappet'
    | 'roller_follower'
    | 'mushroom_tappet'
    | 'finger_follower'
    | 'rocker_arm';
  rockerArmRatio?: number;
  baseCircleDiameterMm?: number;
  intakeCamLiftMm?: number;
  exhaustCamLiftMm?: number;
  rollerRadiusMm?: number;
  springInstalledHeightMm?: number;
  springSolidHeightMm?: number;
  springWireDiameterMm?: number;
  springMeanCoilDiaMm?: number;
  springActiveCoils?: number;
  springSeatForceN?: number;
  springRateNPerMm?: number;
  predictedValveFloatRpm?: number;
  springCoilBindClearanceMm?: number | null;
  hasCoilBindDanger?: boolean;
}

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
  valvetrainArchitecture?: ValvetrainArchitectureId;
  intakeValvesPerCyl?: 1 | 2;
  exhaustValvesPerCyl?: 1 | 2;
  valveIncludedAngleDeg?: number;
  intakeValveDiaMm?: number;
  exhaustValveDiaMm?: number;
  followerStyle?: PistonFollowerStyleId;
  coolingStyle?: 'liquid' | 'air_finned';
  cylinderOrientation?: 'vertical' | 'horizontal';
  camCoupling?: PistonCamCoupling;
  dryMassKg: number;
}

export const PISTON_MM_TO_SCENE = 0.0028;

export interface Piston3DHeadGeometryCheck {
  inCount: 1 | 2;
  exCount: 1 | 2;
  valvetrainArch: ValvetrainArchitectureId;
  coolingStyle: 'liquid' | 'air_finned';
  cylinderOrientation: 'vertical' | 'horizontal';
  isDiesel: boolean;
  boreMm: number;
  rBoreMm: number;
  borePitchMm: number;
  cylOuterRMm: number;
  finOuterRMm: number;
  finCount: number;
  finRelOffsets: number[];
  adjacentFinClearanceMm: number;
  visualInValveRMm: number;
  visualExValveRMm: number;
  inGroupXMm: number;
  exGroupXMm: number;
  pairHalfInXMm: number;
  pairHalfExXMm: number;
  zSeatInMm: number;
  zSeatExMm: number;
  inValveOffsetsXMm: number[];
  exValveOffsetsXMm: number[];
  sohcLobeOffsetXMm: number;
  ohvPedestalRMm: number;
  injectorBodyRMm: number;
  injectorClearanceMm: number;
  minValveBridgeMm: number;
  minPairGapMm: number;
  minInExGapMm: number;
  maxRadialExtentRatio: number;
  allValvesInsideBore: boolean;
  horizontalTiltRad: number;
  rBoreScene: number;
  cylOuterRScene: number;
  finOuterRScene: number;
  visualInValveRScene: number;
  visualExValveRScene: number;
  inGroupXScene: number;
  exGroupXScene: number;
  zSeatInScene: number;
  zSeatExScene: number;
  inXOffsetsScene: number[];
  exXOffsetsScene: number[];
  sohcLobeOffsetXScene: number;
  ohvPedestalRScene: number;
  injectorBodyRScene: number;
}

/** Resolve active valvetrain architecture cleanly with backward compatibility for legacy params. */
export function resolveValvetrainArchitecture(params: PistonEngineParams): ValvetrainArchitectureId {
  if (params.layout === 'radial') return 'ohv_pushrod';
  if (params.valvetrainArchitecture) return params.valvetrainArchitecture;
  return params.valvesPerCyl >= 4 ? 'dohc' : 'sohc';
}

function isMultiCylAirFinned(params: PistonEngineParams, cylCount: number): boolean {
  return params.coolingStyle === 'air_finned' && cylCount > 1 && params.layout !== 'radial';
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

export interface PistonAxialLayoutMm {
  xMinCylMm: number;
  xMaxCylMm: number;
  xBlockRearMm: number;
  xBlockFrontMm: number;
  xFlywheelMm: number;
  xTimingPlaneMm: number;
  xTimingPrimaryPlaneMm: number;
  timingBankCount: number;
  timingBankStepMm: number;
  xTimingRearPlaneMm: number;
  xTimingFrontPlaneMm: number;
  timingArchitecture: TimingDriveArchitectureId;
  timingLabel: string;
  timingElementCount: number;
  timingMedium: 'belt' | 'chain' | 'gear_pushrod';
  timingLocation: 'front' | 'rear';
  valvetrainArchitecture: ValvetrainArchitectureId;
  camSprocketsPerBank: number;
  camshaftCountTotal: number;
  xAccessoryBeltPlaneMm: number;
  beltClearanceFromPistonMm: number;
  overallLengthMm: number;
  overallWidthMm: number;
  overallHeightMm: number;
  crankPulleyDiaMm: number;
  crankPulleyWidthMm: number;
  acCrankPulleyDiaMm: number;
  crankSprocketDiaMm: number;
  crankSprocketWidthMm: number;
  camSprocketDiaMm: number;
  camSprocketWidthMm: number;
  camCenterSpacingMm: number;
  camGearGapMm: number;
  timingBeltWidthMm: number;
  timingBeltThicknessMm: number;
  serpentineBeltWidthMm: number;
  serpentineBeltThicknessMm: number;
  waterPumpPulleyDiaMm: number;
  alternatorPulleyDiaMm: number;
  acCompressorPulleyDiaMm: number;
  powerSteeringPulleyDiaMm: number;
  idlerPulleyDiaMm: number;
  tensionerPulleyDiaMm: number;
  accessoryPulleyWidthMm: number;
  feadArchitecture: FeadArchitectureId;
  feadLabel: string;
  feadBeltCount: number;
  feadPulleyCount: number;
  xAcBeltPlaneMm: number;
  oilFilterDiaMm: number;
  oilFilterBossZMm: number;
  oilFilterClearanceFromCrankMm: number;
  starterMotorDiaMm: number;
  throttleBoreDiaMm: number;
  isoMainBearingClearanceUm: number;
  isoPistonWallClearanceUm: number;
  isoMainJournalFitCode: string;
  isoValveGuideFitCode: string;
}

export interface PistonPartDimensions {
  borePitchMm: number;
  linerWallThicknessMm: number;
  pistonCompressionHeightMm: number;
  pistonSkirtHeightMm: number;
  pistonTotalHeightMm: number;
  deckHeightMm: number;
  blockLengthMm: number;
  blockWidthMm: number;
  oilSumpDepthMm: number;
  clearanceVolumeCc: number;
  combustionChamberHeightMm: number;
  headHeightMm: number;
  valveCoverHeightMm: number;
  intakeValveDiaMm: number;
  exhaustValveDiaMm: number;
  valveLengthMm: number;
  valveIncludedAngleDeg: number;
  maxValveLiftMm: number;
  camBaseCircleDiaMm: number;
  camLobeLiftMm: number;
  exhaustCamLobeLiftMm?: number;
  rockerArmRatio: number;
  rollerFollowerDiaMm: number;
  followerStyle: PistonFollowerStyleId;
  valvetrainType: string;
  springInstalledHeightMm?: number;
  springCoilDiaMm?: number;
  springWireDiaMm?: number;
  springActiveCoils?: number;
  camshaftJournalDiaMm: number;
  crankMainJournalDiaMm: number;
  crankPinDiaMm: number;
  wristPinDiaMm: number;
  crankshaftLengthMm: number;
  flywheelDiaMm: number;
  conRodBeamWidthMm: number;
  intakeRunnerDiaMm: number;
  exhaustRunnerDiaMm: number;
  layout: PistonAxialLayoutMm;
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
  manifoldPressureBar: number;
  activeBoostBar: number;
  throttleAngleDeg: number;
  airMassFlowKgS: number;
  fuelFlowKgS: number;
  fuelFlowLhr: number;
  brakePowerKw: number;
  brakePowerHp: number;
  brakeTorqueNm: number;
  peakPowerHp: number;
  peakPowerRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  bsfcGKh: number;
  specificPowerHpL: number;
  ignitionAdvanceDegBTDC: number;
  peakCylPressureBar: number;
  exhaustGasTempC: number;
  partDimensions: PistonPartDimensions;
  firingOrder: string;
  balanceSummary: string;
}

export interface BoxerFeadNodeMm {
  id: 'wp' | 'ac' | 'idl' | 'alt' | 'tens';
  kind: 'water_pump' | 'ac_compressor' | 'idler' | 'alternator' | 'tensioner';
  yMm: number;
  zMm: number;
  rMm: number;
  dir: 1 | -1;
  smooth: boolean;
}

export interface BoxerFeadLayoutResult {
  nodes: BoxerFeadNodeMm[];
  maxTopYMm: number;
  minPulleyGapMm: number;
  maxBeltCosT: number;
}

export interface RadialCylinderRodKinematics {
  cylinderIndex: number;
  bankAngleRad: number;
  isMasterRod: boolean;
  startYMm: number;
  startZMm: number;
  wristYMm: number;
  wristZMm: number;
  wristDistMm: number;
  rodAngleRad: number;
  rodLengthMm: number;
  expectedRodLengthMm: number;
}

export interface RadialMasterLinkEnvelope {
  rKnuckleMm: number;
  lLinkMm: number;
  minWristDistMm: number;
  maxWristDistMm: number;
  minAdjPistonSkirtGapMm: number;
  knucklePitchMm: number;
  maxRodLengthErrMm: number;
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
    glbUrl: '/models/engines/inline6-2jz-gte-full.glb',
    label: 'Toyota 2JZ-GTE 3.0L Turbo Full PBR CAD (HKS Cam Gears)',
    source: 'Sketchfab CC-BY-4.0 (autoNgraphic)',
    license: 'CC-BY-4.0',
    partCountLabel: 'PBR 2JZ-GTE + Dual HKS Cams, 3 Belts & Pulleys',
  },
  inline_6_3000: {
    glbUrl: '/models/engines/inline6-2jz.glb',
    label: 'Toyota 2JZ / Straight-6 Internal Cutaway Assembly CAD',
    source: 'Objaverse CC-BY-NC-SA (rpautomotive)',
    license: 'CC-BY-NC-SA-4.0',
    partCountLabel: '348 nodes / Pistons, Valves & Dual Cam Cutaway',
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
  v8_sohc_5000: {
    glbUrl: '/models/engines/v8-animated.glb',
    label: 'Extracted 90 deg SOHC V8 CAD (3-Gear Endless Drive)',
    source: 'Objaverse CC-BY-4.0 (meeww)',
    license: 'CC-BY-4.0',
    partCountLabel: '380 nodes / 1 Crank + 2 SOHC Cam Gears (Animated)',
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
      valvetrainArchitecture: 'dohc',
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
      valvetrainArchitecture: 'dohc',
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
      valvetrainArchitecture: 'dohc',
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
      redlineRpm: 6800,
      boostBar: 0.78,
      valvesPerCyl: 4,
      valvetrainArchitecture: 'dohc',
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
      boostBar: 1.05,
      valvesPerCyl: 4,
      valvetrainArchitecture: 'dohc',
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
      valvetrainArchitecture: 'dohc',
      dryMassKg: 64,
    },
  },
  {
    id: 'v6_3500',
    label: 'V6 60 deg 3.5L Twin-Turbo (Ford EcoBoost Class)',
    shortLabel: 'V6 3.5L TT',
    reference: 'Ford 3.5L EcoBoost 60 deg V6 Twin-Turbo Benchmark',
    publishedPowerHp: 450,
    publishedTorqueNm: 691,
    params: {
      presetId: 'v6_3500',
      layout: 'v_angle',
      cylinderCount: 6,
      bankAngleDeg: 60,
      boreMm: 92.5,
      strokeMm: 86.7,
      conRodLengthMm: 142.0,
      compressionRatio: 10.0,
      cycleType: 'otto_4s',
      redlineRpm: 6500,
      boostBar: 1.25,
      valvesPerCyl: 4,
      valvetrainArchitecture: 'dohc',
      dryMassKg: 205,
    },
  },
  {
    id: 'v6_sohc_3500',
    label: 'V6 60 deg 3.5L SOHC i-VTEC (Honda J35 Class)',
    shortLabel: 'V6 3.5 SOHC',
    reference: 'Honda J35Y 60 deg SOHC Single-Belt Benchmark',
    publishedPowerHp: 290,
    publishedTorqueNm: 355,
    params: {
      presetId: 'v6_sohc_3500',
      layout: 'v_angle',
      cylinderCount: 6,
      bankAngleDeg: 60,
      boreMm: 89.0,
      strokeMm: 93.0,
      conRodLengthMm: 158.5,
      compressionRatio: 10.5,
      cycleType: 'otto_4s',
      redlineRpm: 6800,
      boostBar: 0,
      valvesPerCyl: 4,
      valvetrainArchitecture: 'sohc',
      dryMassKg: 162,
    },
  },
  {
    id: 'v8_5000',
    label: 'V8 90 deg 5.0L Cross-Plane (Coyote Gen 3/F136)',
    shortLabel: 'V8 5.0L',
    reference: 'Ford Coyote Gen 3 / 90 deg Cross-Plane V8 Benchmark',
    publishedPowerHp: 480,
    publishedTorqueNm: 569,
    params: {
      presetId: 'v8_5000',
      layout: 'v_angle',
      cylinderCount: 8,
      bankAngleDeg: 90,
      boreMm: 93.0,
      strokeMm: 92.7,
      conRodLengthMm: 150.7,
      compressionRatio: 12.0,
      cycleType: 'otto_4s',
      redlineRpm: 7500,
      boostBar: 0,
      valvesPerCyl: 4,
      valvetrainArchitecture: 'dohc',
      dryMassKg: 202,
    },
  },
  {
    id: 'v8_sohc_5000',
    label: 'V8 90 deg 5.0L SOHC (Mercedes M113 / Animated CAD)',
    shortLabel: 'V8 SOHC',
    reference: 'Mercedes-Benz M113 E50 90 deg SOHC 1-Chain Benchmark',
    publishedPowerHp: 302,
    publishedTorqueNm: 460,
    params: {
      presetId: 'v8_sohc_5000',
      layout: 'v_angle',
      cylinderCount: 8,
      bankAngleDeg: 90,
      boreMm: 97.0,
      strokeMm: 84.0,
      conRodLengthMm: 148.5,
      compressionRatio: 10.0,
      cycleType: 'otto_4s',
      redlineRpm: 6300,
      boostBar: 0,
      valvesPerCyl: 3,
      valvetrainArchitecture: 'sohc',
      dryMassKg: 192,
    },
  },
  {
    id: 'v8_sohc_4600',
    label: 'V8 90 deg 4.6L 3V SOHC Modular (Mustang GT Class)',
    shortLabel: 'V8 4.6 SOHC',
    reference: 'Ford 4.6L Modular 3V SOHC Stepped 2-Chain Benchmark',
    publishedPowerHp: 315,
    publishedTorqueNm: 440,
    params: {
      presetId: 'v8_sohc_4600',
      layout: 'v_angle',
      cylinderCount: 8,
      bankAngleDeg: 90,
      boreMm: 90.2,
      strokeMm: 90.0,
      conRodLengthMm: 150.7,
      compressionRatio: 9.8,
      cycleType: 'otto_4s',
      redlineRpm: 6500,
      boostBar: 0,
      valvesPerCyl: 3,
      valvetrainArchitecture: 'sohc',
      dryMassKg: 195,
    },
  },
  {
    id: 'v8_ohv_6200',
    label: 'V8 90 deg 6.2L OHV Pushrod (Corvette LS3/LT2)',
    shortLabel: 'V8 6.2 OHV',
    reference: 'GM Small-Block LS3/LT2 Cam-in-Block OHV Benchmark',
    publishedPowerHp: 436,
    publishedTorqueNm: 575,
    params: {
      presetId: 'v8_ohv_6200',
      layout: 'v_angle',
      cylinderCount: 8,
      bankAngleDeg: 90,
      boreMm: 103.25,
      strokeMm: 92.0,
      conRodLengthMm: 154.9,
      compressionRatio: 10.7,
      cycleType: 'otto_4s',
      redlineRpm: 6600,
      boostBar: 0,
      valvesPerCyl: 2,
      valvetrainArchitecture: 'ohv_pushrod',
      dryMassKg: 189,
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
      redlineRpm: 8200, // 8,200 RPM rated continuous (8,500 RPM transient fuel cut)
      boostBar: 0,
      valvesPerCyl: 4,
      valvetrainArchitecture: 'dohc',
      dryMassKg: 235,
    },
  },
  {
    id: 'v12_6500',
    label: 'V12 65 deg 6.5L NA (Ferrari 812 Class)',
    shortLabel: 'V12 6.5L',
    reference: '65 deg V12 Fully Balanced NA Benchmark (F140 GA)',
    publishedPowerHp: 789,
    publishedTorqueNm: 718,
    params: {
      presetId: 'v12_6500',
      layout: 'v_angle',
      cylinderCount: 12,
      bankAngleDeg: 65,
      boreMm: 94.0,
      strokeMm: 78.0,
      conRodLengthMm: 145.0,
      compressionRatio: 13.6,
      cycleType: 'otto_4s',
      redlineRpm: 8900,
      boostBar: 0,
      valvesPerCyl: 4,
      valvetrainArchitecture: 'dohc',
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
      valvetrainArchitecture: 'dohc',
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
      conRodLengthMm: 265.0,
      compressionRatio: 6.5,
      cycleType: 'otto_4s',
      redlineRpm: 2400,
      boostBar: 0,
      valvesPerCyl: 2,
      valvetrainArchitecture: 'ohv_pushrod',
      coolingStyle: 'air_finned',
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
  const borePitchMm = isMultiCylAirFinned(params, n) ? params.boreMm * 1.38 : params.boreMm * 1.18;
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
              : n === 6
                ? [0, 240, 120, 120, 240, 0]
                : Array.from({ length: n }, (_, i) => ((i * 720) / n) % 360);
    const inlinePhasesDeg =
      n === 2
        ? [0, 180]
        : n === 3
          ? [0, 240, 480]
          : n === 4
            ? [0, 540, 180, 360]
            : n === 5
              ? [0, 144, 576, 288, 432]
              : n === 6
                ? [0, 480, 240, 600, 120, 360]
                : throwsDeg.map((t, i) => {
                    const baseTdc = (((360 - t) % 360) + 360) % 360;
                    return (baseTdc + (i % 2 === 1 ? 360 : 0)) % 720;
                  });
    const inlineThrowsDeg =
      n === 5 ? [0, 216, 144, 72, 288] : throwsDeg;
    const x0 = -0.5 * (n - 1) * borePitchMm;
    for (let i = 0; i < n; i++) {
      cylinders.push({
        index: i,
        bankIndex: 0,
        axialXMm: x0 + i * borePitchMm,
        bankAngleRad: 0,
        crankThrowRad: (inlineThrowsDeg[i] * Math.PI) / 180,
        firingPhaseDeg: inlinePhasesDeg[i] ?? (i * 720) / n,
      });
    }
    firingOrder =
      n === 4
        ? '1-3-4-2'
        : n === 5
          ? '1-2-4-5-3'
          : n === 6
            ? '1-5-3-6-2-4'
            : Array.from({ length: n }, (_, i) => i + 1).join('-');
    balanceSummary =
      n === 6
        ? 'I6: Mirror-balanced 120 deg throws (zero 1st/2nd order forces + couples)'
        : n === 4
          ? 'I4: Primary balanced; 2nd-order vertical harmonic'
          : `I${n}: Multi-throw inline balance`;
  } else if (params.layout === 'v_angle' || params.layout === 'boxer') {
    const pairs = Math.max(1, Math.floor(n / 2));
    const bankDeg = params.layout === 'boxer' ? 180 : Math.max(15, Math.min(180, params.bankAngleDeg || 90));
    const halfBankRad = ((bankDeg * 0.5) * Math.PI) / 180;
    const x0 = -0.5 * (pairs - 1) * borePitchMm * 1.05;
    const isBoxer = params.layout === 'boxer';
    const isSplitPinV6 = !isBoxer && pairs === 3;
    const isSplitPinV10 = !isBoxer && pairs === 5;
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
                ? [0, 216, 144, 72, 288]
                : [0, 240, 120, 120, 240, 0];

    const presetV8Phases = [315, 45, 585, 675, 405, 495, 135, 225];
    const presetV6Phases60 = [330, 690, 570, 210, 90, 450];
    const presetV10Phases = [315, 387, 459, 531, 171, 243, 603, 675, 27, 99];
    const presetBoxer4Phases = [270, 630, 450, 90];
    const presetBoxer6Phases = [270, 630, 510, 150, 30, 390];
    // Twin-I6 alternating L-R order (1-2-9-10-5-6-11-12-3-4-7-8)
    const v12RevOffsetByPairB0 = [0, 0, 360, 0, 360, 360];
    const v12RevOffsetByPairB1 = [360, 0, 360, 0, 360, 0];

    const usedPhases: number[] = [];
    const pickPhysicalTdcPhase = (cylBankDeg: number, cylThrowDeg: number): number => {
      const baseTdc = (((cylBankDeg - cylThrowDeg) % 360) + 360) % 360;
      if (usedPhases.length === 0) {
        usedPhases.push(baseTdc);
        return baseTdc;
      }
      const minDist = (cand: number) =>
        usedPhases.reduce((best, u) => {
          const d = Math.abs(cand - u);
          return Math.min(best, Math.min(d, 720 - d));
        }, 720);
      const cA = baseTdc;
      const cB = baseTdc + 360;
      const chosen = minDist(cB) > minDist(cA) ? cB : cA;
      usedPhases.push(chosen);
      return chosen;
    };

    for (let p = 0; p < pairs; p++) {
      const throwDeg = pairThrows[p] ?? (p * 360) / pairs;
      const baseThrowRad = (throwDeg * Math.PI) / 180;
      const xp = x0 + p * borePitchMm * 1.05;
      const b0Deg = -bankDeg * 0.5;
      const b1Deg = bankDeg * 0.5;
      const b1ThrowDeg = isBoxer
        ? throwDeg + 180
        : isSplitPinV6
          ? throwDeg + bankDeg
          : isSplitPinV10
            ? throwDeg + 18
            : throwDeg;

      let p0Phase: number;
      let p1Phase: number;
      if (isBoxer && pairs === 2) {
        p0Phase = presetBoxer4Phases[p * 2];
        p1Phase = presetBoxer4Phases[p * 2 + 1];
      } else if (isBoxer && pairs === 3) {
        p0Phase = presetBoxer6Phases[p * 2];
        p1Phase = presetBoxer6Phases[p * 2 + 1];
      } else if (!isBoxer && pairs === 3 && Math.abs(bankDeg - 60) < 0.5) {
        p0Phase = presetV6Phases60[p * 2];
        p1Phase = presetV6Phases60[p * 2 + 1];
      } else if (!isBoxer && pairs === 4 && Math.abs(bankDeg - 90) < 0.5) {
        p0Phase = presetV8Phases[p * 2];
        p1Phase = presetV8Phases[p * 2 + 1];
      } else if (!isBoxer && pairs === 5 && Math.abs(bankDeg - 90) < 0.5) {
        p0Phase = presetV10Phases[p * 2];
        p1Phase = presetV10Phases[p * 2 + 1];
      } else if (!isBoxer && pairs === 6) {
        const b0Base = (((b0Deg - throwDeg) % 360) + 360) % 360;
        const b1Base = (((b1Deg - b1ThrowDeg) % 360) + 360) % 360;
        p0Phase = (b0Base + v12RevOffsetByPairB0[p]) % 720;
        p1Phase = (b1Base + v12RevOffsetByPairB1[p]) % 720;
      } else {
        p0Phase = pickPhysicalTdcPhase(b0Deg, throwDeg);
        p1Phase = pickPhysicalTdcPhase(b1Deg, b1ThrowDeg);
      }

      // Left bank (-halfBankRad)
      cylinders.push({
        index: p * 2,
        bankIndex: 0,
        axialXMm: xp - params.boreMm * 0.12,
        bankAngleRad: -halfBankRad,
        crankThrowRad: baseThrowRad,
        firingPhaseDeg: p0Phase,
      });
      // Right bank (+halfBankRad): Boxer uses 180-deg opposed crankpins, V6/V10 use split pins
      cylinders.push({
        index: p * 2 + 1,
        bankIndex: 1,
        axialXMm: xp + params.boreMm * 0.12,
        bankAngleRad: halfBankRad,
        crankThrowRad: (b1ThrowDeg * Math.PI) / 180,
        firingPhaseDeg: p1Phase,
      });
    }
    firingOrder =
      n === 8
        ? '1-5-6-3-4-2-7-8 (Cross-Plane)'
        : n === 12
          ? '1-2-9-10-5-6-11-12-3-4-7-8'
          : n === 10
            ? '1-2-3-4-7-8-9-10-5-6'
            : n === 6 && isBoxer
              ? '1-6-3-2-5-4'
              : n === 6
                ? '1-6-3-2-5-4'
                : n === 4 && isBoxer
                  ? '1-3-2-4'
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
    // Radial star engine (all master/articulated rods share single crank throw; alternate odd cylinders fire every 2nd pass)
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const bankDeg = (i * 360) / n;
      cylinders.push({
        index: i,
        bankIndex: i,
        axialXMm: 0,
        bankAngleRad: ang,
        crankThrowRad: 0,
        firingPhaseDeg: (bankDeg + (i % 2 === 1 ? 360 : 0)) % 720,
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

/**
 * Derive physical ICE component dimensions (mm & cc) & collision-free axial layout
 * using Heywood / Taylor / Bosch empirical sizing and ISO 286 clearance fits.
 */
export function computePistonPartDimensions(params: PistonEngineParams): PistonPartDimensions {
  const kin = computePistonKinematics(params);
  const bore = Math.max(30, params.boreMm);
  const stroke = Math.max(30, params.strokeMm);
  const rod = Math.max(50, params.conRodLengthMm);
  const cr = Math.max(4, params.compressionRatio);
  const n = kin.cylinders.length;

  const isRadialPiston = params.layout === 'radial';
  const borePitchMm = isMultiCylAirFinned(params, n) ? bore * 1.38 : bore * 1.16;
  const linerWallThicknessMm = Math.max(3.5, bore * 0.065);
  const pistonCompressionHeightMm = isRadialPiston
    ? Math.max(20, bore * 0.28)
    : Math.max(22, bore * 0.36);
  const pistonSkirtHeightMm = isRadialPiston
    ? Math.max(18, bore * 0.22)
    : Math.max(24, bore * 0.42);
  const pistonTotalHeightMm = pistonCompressionHeightMm + pistonSkirtHeightMm;
  const crankR = stroke * 0.5;
  const deckHeightMm = crankR + rod + pistonCompressionHeightMm + 1.0;

  const vtArch = resolveValvetrainArchitecture(params);

  // Real OEM Timing Drive Classification (DOHC vs SOHC vs OHV Pushrod, Front vs Rear Cassette)
  let timingArchitecture: TimingDriveArchitectureId;
  let timingLabel: string;
  let timingMedium: 'belt' | 'chain' | 'gear_pushrod';
  let timingLocation: 'front' | 'rear' = 'front';
  let timingPlaneCount: number;
  let timingElementCount: number;
  if (params.layout === 'radial') {
    timingArchitecture = 'radial_ohv';
    timingLabel = 'OHV Nose Cam Ring + Pushrods';
    timingMedium = 'gear_pushrod';
    timingPlaneCount = 0;
    timingElementCount = 0;
  } else if (vtArch === 'ohv_pushrod') {
    timingArchitecture = 'ohv_valley_1chain';
    timingLabel = '1 Short Valley Chain (Cam-in-Block OHV)';
    timingMedium = 'chain';
    timingPlaneCount = 1;
    timingElementCount = 1;
  } else if (params.layout === 'single' || params.layout === 'inline') {
    const camTag = vtArch === 'sohc' ? 'SOHC' : 'DOHC';
    if (params.cylinderCount >= 6) {
      timingArchitecture = 'inline_1belt';
      timingLabel = `Single ${camTag} Cogged Belt + Tens`;
      timingMedium = 'belt';
    } else {
      timingArchitecture = 'inline_1chain';
      timingLabel = `Single ${camTag} Silent Chain + Tens`;
      timingMedium = 'chain';
    }
    timingPlaneCount = 1;
    timingElementCount = 1;
  } else if (params.layout === 'v_angle' && params.cylinderCount <= 2) {
    timingArchitecture = 'ducati_layshaft_2belt';
    timingLabel = 'Layshaft Gear + 2 Toothed Belts';
    timingMedium = 'belt';
    timingPlaneCount = 3;
    timingElementCount = 2;
  } else if (vtArch === 'sohc') {
    if (params.layout === 'v_angle' && params.cylinderCount <= 6 && (params.bankAngleDeg || 60) <= 100) {
      timingArchitecture = 'sohc_v_single_belt';
      timingLabel = '1 Serpentine Timing Belt (L+R SOHC)';
      timingMedium = 'belt';
      timingPlaneCount = 1;
      timingElementCount = 1;
    } else if (
      params.layout === 'v_angle' &&
      params.cylinderCount === 8 &&
      (params.bankAngleDeg || 90) <= 100 &&
      (params.presetId === 'v8_sohc_5000' || bore >= 94)
    ) {
      timingArchitecture = 'sohc_v_endless_chain';
      timingLabel = '1 Endless Duplex Chain (M113 SOHC V8)';
      timingMedium = 'chain';
      timingPlaneCount = 1;
      timingElementCount = 1;
    } else {
      timingArchitecture = 'sohc_v_dual_chain';
      timingLabel = '2 Stepped Primary Chains (L/R SOHC)';
      timingMedium = 'chain';
      timingPlaneCount = 2;
      timingElementCount = 2;
    }
  } else if (params.layout === 'v_angle' && params.cylinderCount <= 6) {
    if (params.boostBar <= 0.05 && (params.bankAngleDeg || 60) <= 95) {
      timingArchitecture = 'v_single_belt';
      timingLabel = '1 Serpentine Timing Belt (L+R DOHC)';
      timingMedium = 'belt';
      timingPlaneCount = 1;
      timingElementCount = 1;
    } else {
      timingArchitecture = 'ims_3chain';
      timingLabel = '3-Chain DOHC Cassette (1 Pri + 2 Sec)';
      timingMedium = 'chain';
      timingPlaneCount = 3;
      timingElementCount = 3;
    }
  } else if (params.layout === 'v_angle' && params.cylinderCount === 8) {
    timingArchitecture = 'v_coyote_4chain';
    timingLabel = '4-Chain Front (2 Pri VCT + 2 Sec Cam)';
    timingMedium = 'chain';
    timingPlaneCount = 2;
    timingElementCount = 4;
  } else if (params.layout === 'v_angle' && params.cylinderCount === 10) {
    timingArchitecture = 'v_rear_4chain';
    timingLabel = '4-Chain Rear Flywheel-Side (V10 FSI)';
    timingMedium = 'chain';
    timingLocation = 'rear';
    timingPlaneCount = 2;
    timingElementCount = 4;
  } else {
    timingArchitecture = 'ims_3chain';
    timingLabel = '3-Chain IMS Cassette (1 Pri + 2 Sec)';
    timingMedium = 'chain';
    timingPlaneCount = 3;
    timingElementCount = 3;
  }

  const isRadial = params.layout === 'radial';
  const isDiesel = params.cycleType === 'diesel_4s';
  const inCount: 1 | 2 = isRadial
    ? 1
    : (params.intakeValvesPerCyl ?? (params.valvesPerCyl >= 3 ? 2 : 1));
  const exCount: 1 | 2 = isRadial
    ? 1
    : (params.exhaustValvesPerCyl ?? (params.valvesPerCyl >= 4 ? 2 : 1));
  const totalValvesResolved = inCount + exCount;
  const isFourValve = vtArch === 'dohc' && totalValvesResolved >= 4;

  // Resolve exact follower style (honoring Camshaft link/preset or architecture convention)
  let followerStyle: PistonFollowerStyleId;
  if (isRadial || vtArch === 'ohv_pushrod') {
    followerStyle = 'ohv_pushrod';
  } else if (vtArch === 'sohc') {
    followerStyle = 'rocker_arm';
  } else if (params.followerStyle) {
    followerStyle = params.followerStyle;
  } else if (params.camCoupling?.followerType) {
    followerStyle =
      params.camCoupling.followerType === 'finger_follower' ||
      params.camCoupling.followerType === 'rocker_arm'
        ? 'finger_follower'
        : 'direct_bucket';
  } else {
    followerStyle =
      params.presetId === 'inline_2_650' || params.presetId === 'inline_6_2jz'
        ? 'direct_bucket'
        : 'finger_follower';
  }

  // Resolve exact valve included angle (deg), valve diameters & valvetrain lift/rocker ratio
  const defaultIncludedAngleDeg = isDiesel
    ? 0
    : isRadial
      ? 46
      : vtArch === 'ohv_pushrod'
        ? 24
        : vtArch === 'sohc'
          ? totalValvesResolved >= 3
            ? 38
            : 50
          : isFourValve
            ? params.redlineRpm >= 10000 || bore <= 76
              ? 26
              : 28
            : 42;
  const rawIncludedAngle =
    params.valveIncludedAngleDeg ??
    params.camCoupling?.valveIncludedAngleDeg ??
    defaultIncludedAngleDeg;
  const valveIncludedAngleDeg = Number(
    Math.max(0, Math.min(62, Number.isFinite(rawIncludedAngle) ? rawIncludedAngle : defaultIncludedAngleDeg)).toFixed(1)
  );

  const fallbackInValveDia = bore * (isFourValve ? 0.405 : 0.46);
  const fallbackExValveDia = bore * (isFourValve ? 0.345 : 0.39);
  const intakeValveDiaMm = Number(
    Math.max(
      10,
      Math.min(
        bore * 0.65,
        params.intakeValveDiaMm ?? params.camCoupling?.intakeValveDiaMm ?? fallbackInValveDia
      )
    ).toFixed(2)
  );
  const exhaustValveDiaMm = Number(
    Math.max(
      9,
      Math.min(
        bore * 0.6,
        params.exhaustValveDiaMm ?? params.camCoupling?.exhaustValveDiaMm ?? fallbackExValveDia
      )
    ).toFixed(2)
  );

  const isHighRpmNa = params.boostBar <= 0.05 && params.redlineRpm >= 8500;
  const defaultRockerRatio = isRadial
    ? 1.5
    : vtArch === 'ohv_pushrod'
      ? 1.6
      : vtArch === 'sohc'
        ? 1.55
        : followerStyle === 'direct_bucket'
          ? 1.0
          : isHighRpmNa
            ? 1.45
            : 1.48;
  const rockerArmRatio = Number(
    Math.max(
      1.0,
      Math.min(2.2, params.camCoupling?.rockerArmRatio ?? defaultRockerRatio)
    ).toFixed(2)
  );
  const camBaseCircleDiaMm =
    Math.round(
      Math.max(
        20,
        params.camCoupling?.baseCircleDiameterMm ?? Math.max(26, bore * 0.38)
      ) * 10
    ) / 10;
  const maxValveLiftMm = Number(
    Math.max(
      3.5,
      Math.min(
        intakeValveDiaMm * 0.42,
        params.camCoupling?.peakValveLiftMm ??
          Math.min(intakeValveDiaMm * 0.31, Math.max(7.5, stroke * 0.135))
      )
    ).toFixed(2)
  );
  const camLobeLiftMm = Number(
    Math.max(
      2.5,
      params.camCoupling?.intakeCamLiftMm ?? maxValveLiftMm / Math.max(1.0, rockerArmRatio)
    ).toFixed(2)
  );
  const exhaustCamLobeLiftMm = Number(
    Math.max(
      2.5,
      params.camCoupling?.exhaustCamLiftMm ?? camLobeLiftMm
    ).toFixed(2)
  );
  const rollerFollowerDiaMm =
    Math.round(
      Math.max(
        10,
        params.camCoupling?.rollerRadiusMm !== undefined
          ? params.camCoupling.rollerRadiusMm * 2
          : Math.max(14, bore * 0.21)
      ) * 10
    ) / 10;
  const valvetrainType = isRadial
    ? 'OHV Pushrod Rocker (2V)'
    : vtArch === 'ohv_pushrod'
      ? 'OHV Cam-in-Block Pushrod Rocker (2V)'
      : vtArch === 'sohc'
        ? totalValvesResolved >= 3
          ? `SOHC ${totalValvesResolved}V Y-Fork Roller Rocker`
          : 'SOHC Single-Cam Roller Rocker'
        : followerStyle === 'direct_bucket'
          ? `DOHC ${totalValvesResolved}V Direct Bucket (Shim-Under)`
          : `DOHC ${totalValvesResolved}V Roller Finger Follower`;

  const valveLengthMm =
    Math.round(Math.max(46, bore * (isFourValve ? 1.12 : 1.18)) * 10) / 10;
  const camshaftJournalDiaMm = Math.max(18, bore * 0.31);
  const springInstalledHeightMm = Number(
    (params.camCoupling?.springInstalledHeightMm ?? valveLengthMm * 0.56).toFixed(2)
  );
  const defaultCoilDiaMm = Number((Math.min(intakeValveDiaMm, exhaustValveDiaMm) * 0.56).toFixed(2));
  const springCoilDiaMm = Number(
    (params.camCoupling?.springMeanCoilDiaMm ?? defaultCoilDiaMm).toFixed(2)
  );
  const springWireDiaMm = Number(
    (params.camCoupling?.springWireDiameterMm ?? Math.max(1.8, springCoilDiaMm * 0.19)).toFixed(2)
  );
  const springActiveCoils = Number((params.camCoupling?.springActiveCoils ?? 5.5).toFixed(2));

  const bankCountForCam =
    params.layout === 'v_angle' || params.layout === 'boxer'
      ? 2
      : params.layout === 'radial'
        ? 0
        : 1;
  const camSprocketsPerBank = vtArch === 'dohc' ? 2 : vtArch === 'sohc' ? 1 : 0;
  const camshaftCountTotal =
    params.layout === 'radial'
      ? 0
      : vtArch === 'ohv_pushrod'
        ? 1
        : bankCountForCam * camSprocketsPerBank;
  const halfTiltRadForCam =
    (isDiesel || valveIncludedAngleDeg <= 0.5 ? 0 : valveIncludedAngleDeg * 0.5) *
    (Math.PI / 180);
  const zSeatEstMm = bore * 0.22;
  const zCamSideMm =
    followerStyle === 'direct_bucket'
      ? zSeatEstMm + (valveLengthMm + camBaseCircleDiaMm * 0.5 + 8) * Math.sin(halfTiltRadForCam)
      : zSeatEstMm +
        valveLengthMm * Math.sin(halfTiltRadForCam) +
        Math.min(11, Math.max(5.5, bore * 0.13));
  const minDohcCamSpanMm = Math.max(camBaseCircleDiaMm + 16, bore * 0.84);
  const fullCamCenterSpacingMm =
    Math.round(
      Math.max(minDohcCamSpanMm, Math.min(bore * 1.48, zCamSideMm * 2)) * 10
    ) / 10;
  const camSprocketDiaMm = Math.round(
    Math.min(bore * 1.18, fullCamCenterSpacingMm - Math.max(14, bore * 0.18))
  );
  const camCenterSpacingMm = vtArch === 'dohc' ? fullCamCenterSpacingMm : 0;
  const camGearGapMm =
    vtArch === 'dohc' ? Math.round((fullCamCenterSpacingMm - camSprocketDiaMm) * 10) / 10 : 0;
  const crankSprocketDiaMm = Math.round(camSprocketDiaMm * 0.5);
  const timingBeltWidthMm =
    timingArchitecture === 'ducati_layshaft_2belt'
      ? Math.round(Math.max(18, Math.min(20, bore * 0.19)))
      : timingMedium === 'belt'
        ? Math.round(Math.max(20, bore * 0.25))
        : Math.round(Math.max(12, bore * 0.145));
  const timingBeltThicknessMm = timingMedium === 'belt' ? 5.2 : 4.4;
  const camSprocketWidthMm = timingBeltWidthMm + 3;
  const crankSprocketWidthMm = camSprocketWidthMm;

  // ISO 9981 multi-ribbed 6PK/7PK serpentine V-belt & FEAD pulleys (mm)
  const isBoxerFead = params.layout === 'boxer';
  const serpentineBeltWidthMm = Math.round(Math.max(17, Math.min(28, bore * 0.25)) * 10) / 10;
  const serpentineBeltThicknessMm = 4.6;
  const crankPulleyDiaMm = Math.round(
    isBoxerFead ? Math.max(100, bore * 1.24) : Math.max(108, bore * 1.72)
  );
  const crankPulleyWidthMm = Math.round(serpentineBeltWidthMm + 11);
  const accessoryPulleyWidthMm = Math.round(serpentineBeltWidthMm + 7);
  const waterPumpPulleyDiaMm = Math.round(
    Math.max(isBoxerFead ? 68 : 72, crankPulleyDiaMm * (isBoxerFead ? 0.68 : 0.7))
  );
  const alternatorPulleyDiaMm = Math.round(
    Math.max(isBoxerFead ? 46 : 48, crankPulleyDiaMm * 0.41)
  );
  const idlerPulleyDiaMm = Math.round(
    Math.max(isBoxerFead ? 44 : 48, crankPulleyDiaMm * (isBoxerFead ? 0.39 : 0.4))
  );
  const tensionerPulleyDiaMm = Math.round(
    Math.max(isBoxerFead ? 46 : 50, crankPulleyDiaMm * (isBoxerFead ? 0.41 : 0.42))
  );

  const isMotoMultiCyl =
    params.layout === 'inline' &&
    params.cylinderCount <= 4 &&
    bore <= 76 &&
    params.redlineRpm >= 11500;
  let feadArchitecture: FeadArchitectureId = 'i4_transverse';
  let feadLabel = 'Transverse I4 7PK (Crk/AC/Alt/Tens/PS/Idl)';
  let feadBeltCount = 1;
  let feadPulleyCount = 6;
  if (params.layout === 'radial') {
    feadArchitecture = 'radial_aero';
    feadLabel = 'Aero Nose Reduction + Rear Dual Magnetos';
    feadBeltCount = 0;
    feadPulleyCount = 0;
  } else if (
    params.layout === 'single' ||
    (params.cylinderCount <= 2 && bore <= 105) ||
    isMotoMultiCyl
  ) {
    feadArchitecture = 'moto_internal';
    feadLabel = 'Moto Internal Magneto + Gear Water Pump';
    feadBeltCount = 0;
    feadPulleyCount = 0;
  } else if (params.layout === 'boxer') {
    feadArchitecture = 'boxer_high_deck';
    feadLabel = 'GT3 High-Deck 6PK (Crk/WP/AC/Idl/Alt/Tens)';
    feadBeltCount = 1;
    feadPulleyCount = 6;
  } else if (params.layout === 'v_angle' && params.cylinderCount >= 10) {
    feadArchitecture = 'supercar_dry_sump';
    feadLabel = 'Supercar Dry-Sump 6PK (Crk/Alt/AC/Idl/WP/Scav)';
    feadBeltCount = 1;
    feadPulleyCount = 6;
  } else if (params.presetId === 'v6_sohc_3500') {
    feadArchitecture = 'i4_transverse';
    feadLabel = 'Transverse V6 6PK (Crk/AC/Alt/Tens/PS/Idl)';
    feadBeltCount = 1;
    feadPulleyCount = 6;
  } else if (params.presetId === 'v8_sohc_5000') {
    feadArchitecture = 'i6_longitudinal';
    feadLabel = 'Longitudinal V8 6PK (Crk/AC/Alt/WP/PS/Tens)';
    feadBeltCount = 1;
    feadPulleyCount = 6;
  } else if (params.layout === 'v_angle') {
    feadArchitecture = 'v8_dual_belt';
    feadLabel = 'Dual-Belt V-FEAD (6PK Main + 4PK A/C Stretch)';
    feadBeltCount = 2;
    feadPulleyCount = 7;
  } else if (params.layout === 'inline' && params.cylinderCount >= 6) {
    feadArchitecture = 'i6_longitudinal';
    feadLabel = 'Longitudinal I6 6PK (Crk/AC/Alt/WP/PS/Tens)';
    feadBeltCount = 1;
    feadPulleyCount = 6;
  }

  // Architecture-matched 1:1 driven pulley diameters (mm) shared identically by Blueprint & 3D
  const acCompressorPulleyDiaMm = isBoxerFead
    ? Math.round(Math.max(72, crankPulleyDiaMm * 0.64))
    : feadArchitecture === 'supercar_dry_sump'
      ? Math.round(Math.max(76, crankPulleyDiaMm * 0.66))
      : feadArchitecture === 'v8_dual_belt'
        ? Math.round(Math.max(82, crankPulleyDiaMm * 0.72))
        : Math.round(Math.max(88, crankPulleyDiaMm * 0.78));
  const powerSteeringPulleyDiaMm =
    feadArchitecture === 'supercar_dry_sump'
      ? Math.round(Math.max(68, crankPulleyDiaMm * 0.62))
      : Math.round(Math.max(92, crankPulleyDiaMm * 0.82));
  const acCrankPulleyDiaMm = Math.round(crankPulleyDiaMm * 0.84);

  const xMinCylMm = kin.cylinders.reduce((acc, c) => Math.min(acc, c.axialXMm), 0);
  const xMaxCylMm = kin.cylinders.reduce((acc, c) => Math.max(acc, c.axialXMm), 0);
  const blockEndPadMm = bore * 0.5 + linerWallThicknessMm + 16;
  const xBlockRearMm = xMinCylMm - blockEndPadMm;
  const xBlockFrontMm = xMaxCylMm + blockEndPadMm;
  const timingBankCount = timingPlaneCount;
  const timingBankStepMm = timingPlaneCount >= 2 ? camSprocketWidthMm + 9 : 0;

  let xTimingPrimaryPlaneMm = xBlockFrontMm + 22;
  let xTimingRearPlaneMm =
    timingPlaneCount === 3 ? xTimingPrimaryPlaneMm + timingBankStepMm : xTimingPrimaryPlaneMm;
  let xTimingFrontPlaneMm =
    timingPlaneCount >= 2 ? xTimingRearPlaneMm + timingBankStepMm : xTimingRearPlaneMm;
  let xFlywheelMm = xBlockRearMm - 28;
  let xAccessoryBeltPlaneMm =
    xTimingFrontPlaneMm +
    Math.round(
      Math.max(
        52,
        camSprocketWidthMm * 0.5 + crankPulleyWidthMm * 0.5 + Math.max(22, bore * 0.26)
      )
    );
  if (timingLocation === 'rear') {
    xTimingFrontPlaneMm = xBlockRearMm - 22;
    xTimingRearPlaneMm = xTimingFrontPlaneMm - timingBankStepMm;
    xTimingPrimaryPlaneMm = xTimingRearPlaneMm;
    xFlywheelMm = xTimingRearPlaneMm - Math.round(camSprocketWidthMm * 0.5 + 26);
    xAccessoryBeltPlaneMm =
      xBlockFrontMm +
      Math.round(Math.max(48, crankPulleyWidthMm * 0.5 + Math.max(24, bore * 0.3)));
  }
  const xTimingPlaneMm = xTimingPrimaryPlaneMm;
  const xAcBeltPlaneMm =
    feadArchitecture === 'v8_dual_belt'
      ? xAccessoryBeltPlaneMm + Math.round(serpentineBeltWidthMm + 8)
      : xAccessoryBeltPlaneMm;
  const beltClearanceFromPistonMm =
    timingLocation === 'rear'
      ? Math.min(
          xMinCylMm - bore * 0.5 - xTimingFrontPlaneMm,
          xAccessoryBeltPlaneMm - (xMaxCylMm + bore * 0.5)
        )
      : xTimingPlaneMm - (xMaxCylMm + bore * 0.5);

  const blockLengthMm = xBlockFrontMm - xBlockRearMm;

  let blockWidthMm = bore * 2.25;
  if (params.layout === 'v_angle') {
    const halfRad = ((Math.max(15, Math.min(135, params.bankAngleDeg || 90)) * 0.5) * Math.PI) / 180;
    const headSpreadBore = vtArch === 'ohv_pushrod' ? 1.18 : vtArch === 'sohc' ? 1.52 : 1.85;
    blockWidthMm = 2 * deckHeightMm * Math.sin(halfRad) + bore * headSpreadBore;
  } else if (params.layout === 'boxer') {
    blockWidthMm = 2 * (deckHeightMm + 85);
  } else if (params.layout === 'radial') {
    blockWidthMm = 2 * (deckHeightMm + 120);
  }
  const oilSumpDepthMm = crankR * 1.35 + 32;

  const boreAreaMm2 = Math.PI * (bore * 0.5) * (bore * 0.5);
  const singleCylDispCc = (boreAreaMm2 * stroke) / 1000;
  const clearanceVolumeCc = singleCylDispCc / Math.max(1, cr - 1);
  const combustionChamberHeightMm = (clearanceVolumeCc * 1000) / Math.max(1, boreAreaMm2);

  const headHeightMm = Math.max(72, bore * 1.18);
  const valveCoverHeightMm =
    params.layout === 'radial'
      ? Math.max(38, bore * 0.54)
      : vtArch === 'ohv_pushrod'
        ? Math.max(26, bore * 0.34)
        : vtArch === 'sohc'
          ? Math.max(32, bore * 0.44)
          : Math.max(38, bore * 0.54);

  const crankMainJournalDiaMm = Math.max(
    38,
    bore * (params.boostBar > 0.3 || n >= 8 ? 0.7 : 0.64)
  );
  const crankPinDiaMm = Math.max(32, bore * (params.boostBar > 0.3 ? 0.6 : 0.56));
  const wristPinDiaMm = Math.max(16, bore * 0.24);
  const crankshaftLengthMm = Math.max(xAccessoryBeltPlaneMm, xAcBeltPlaneMm) - xFlywheelMm;
  const flywheelDiaMm =
    n === 1 ? Math.max(145, bore * 2.35) : Math.max(180, Math.min(340, bore * 3.15));
  const conRodBeamWidthMm = Math.max(11, bore * 0.17);
  const intakeRunnerDiaMm = Math.max(28, bore * 0.5);
  const exhaustRunnerDiaMm = Math.max(26, bore * 0.44);

  const oilFilterDiaMm = Math.round(Math.max(66, bore * 0.85));
  const crankCounterweightSweepMm = crankR * 1.48;
  const oilFilterBossZMm = Math.round(
    Math.max(
      bore * 0.5 * (params.layout === 'v_angle' || params.layout === 'boxer' ? 1.46 : 1.3),
      crankCounterweightSweepMm + 16
    )
  );
  const oilFilterClearanceFromCrankMm = Math.round((oilFilterBossZMm - crankCounterweightSweepMm) * 10) / 10;
  const starterMotorDiaMm = Math.round(Math.max(68, bore * 0.82));
  const throttleBoreDiaMm = Math.round(Math.max(40, bore * 0.68));

  const overallLengthMm =
    Math.max(xAccessoryBeltPlaneMm, xAcBeltPlaneMm) + 18 - (xFlywheelMm - 16);
  const overallWidthMm =
    params.layout === 'boxer' || params.layout === 'radial'
      ? Math.max(blockWidthMm + 90, flywheelDiaMm + 40)
      : Math.max(blockWidthMm + 150, flywheelDiaMm + 45);
  const overallHeightMm =
    params.layout === 'radial'
      ? overallWidthMm
      : deckHeightMm + headHeightMm * 0.55 + valveCoverHeightMm + oilSumpDepthMm;

  const isoMainBearingClearanceUm = Math.round(crankMainJournalDiaMm * 0.82);
  const isoPistonWallClearanceUm = Math.round(bore * 0.55);

  return {
    borePitchMm,
    linerWallThicknessMm,
    pistonCompressionHeightMm,
    pistonSkirtHeightMm,
    pistonTotalHeightMm,
    deckHeightMm,
    blockLengthMm,
    blockWidthMm,
    oilSumpDepthMm,
    clearanceVolumeCc,
    combustionChamberHeightMm,
    headHeightMm,
    valveCoverHeightMm,
    intakeValveDiaMm,
    exhaustValveDiaMm,
    valveLengthMm,
    valveIncludedAngleDeg,
    maxValveLiftMm,
    camBaseCircleDiaMm,
    camLobeLiftMm,
    exhaustCamLobeLiftMm,
    rockerArmRatio,
    rollerFollowerDiaMm,
    followerStyle,
    valvetrainType,
    springInstalledHeightMm,
    springCoilDiaMm,
    springWireDiaMm,
    springActiveCoils,
    camshaftJournalDiaMm,
    crankMainJournalDiaMm,
    crankPinDiaMm,
    wristPinDiaMm,
    crankshaftLengthMm,
    flywheelDiaMm,
    conRodBeamWidthMm,
    intakeRunnerDiaMm,
    exhaustRunnerDiaMm,
    layout: {
      xMinCylMm,
      xMaxCylMm,
      xBlockRearMm,
      xBlockFrontMm,
      xFlywheelMm,
      xTimingPlaneMm,
      xTimingPrimaryPlaneMm,
      timingBankCount,
      timingBankStepMm,
      xTimingRearPlaneMm,
      xTimingFrontPlaneMm,
      timingArchitecture,
      timingLabel,
      timingElementCount,
      timingMedium,
      timingLocation,
      valvetrainArchitecture: vtArch,
      camSprocketsPerBank,
      camshaftCountTotal,
      xAccessoryBeltPlaneMm,
      beltClearanceFromPistonMm,
      overallLengthMm,
      overallWidthMm,
      overallHeightMm,
      crankPulleyDiaMm,
      crankPulleyWidthMm,
      acCrankPulleyDiaMm,
      crankSprocketDiaMm,
      crankSprocketWidthMm,
      camSprocketDiaMm,
      camSprocketWidthMm,
      camCenterSpacingMm,
      camGearGapMm,
      timingBeltWidthMm,
      timingBeltThicknessMm,
      serpentineBeltWidthMm,
      serpentineBeltThicknessMm,
      waterPumpPulleyDiaMm,
      alternatorPulleyDiaMm,
      acCompressorPulleyDiaMm,
      powerSteeringPulleyDiaMm,
      idlerPulleyDiaMm,
      tensionerPulleyDiaMm,
      accessoryPulleyWidthMm,
      feadArchitecture,
      feadLabel,
      feadBeltCount,
      feadPulleyCount,
      xAcBeltPlaneMm,
      oilFilterDiaMm,
      oilFilterBossZMm,
      oilFilterClearanceFromCrankMm,
      starterMotorDiaMm,
      throttleBoreDiaMm,
      isoMainBearingClearanceUm,
      isoPistonWallClearanceUm,
      isoMainJournalFitCode: 'ISO 286-2 g6 / H6',
      isoValveGuideFitCode: 'ISO 286-2 f7 / H7',
    },
  };
}

interface RawPistonCycleEval {
  idleRpm: number;
  liveRpm: number;
  displacementCc: number;
  displacementL: number;
  boreStrokeRatio: number;
  rodStrokeRatio: number;
  meanPistonSpeedMs: number;
  peakPistonAccelG: number;
  etaVol: number;
  etaIndicated: number;
  mechanicalEfficiencyPct: number;
  imepBar: number;
  fmepBar: number;
  bmepBar: number;
  mapBar: number;
  activeBoostBar: number;
  throttleAngleDeg: number;
  airMassFlowKgS: number;
  fuelFlowKgS: number;
  fuelFlowLhr: number;
  brakePowerKw: number;
  brakePowerHp: number;
  brakeTorqueNm: number;
  bsfcGKh: number;
  specificPowerHpL: number;
  ignitionAdvanceDegBTDC: number;
  peakCylPressureBar: number;
  exhaustGasTempC: number;
}

function computeIdleRpm(params: PistonEngineParams, n: number): number {
  const baseIdle = 750 + 35000 / Math.max(40, params.strokeMm) - 22 * n;
  const overlapDegCA = params.camCoupling?.overlapDegCA ?? 0;
  // Blair rough-idle compensation for elevated cam overlap dilution at idle vacuum
  const overlapIdleBump = params.camCoupling
    ? Math.min(480, Math.max(0, (overlapDegCA - 25) * 7.5))
    : 0;
  return Math.max(650, Math.min(2400, Math.round(baseIdle + overlapIdleBump)));
}

/**
 * Evaluate quasi-steady 1D Heywood / Woschni / Chen-Flynn cycle at exact (rpm, throttlePct).
 */
function evaluatePistonStateAtRpm(
  params: PistonEngineParams,
  rpm: number,
  throttlePct: number,
  kin: PistonKinematicsResult
): RawPistonCycleEval {
  const n = kin.cylinders.length;
  const idleRpm = computeIdleRpm(params, n);
  const boreM = params.boreMm / 1000;
  const strokeM = params.strokeMm / 1000;
  const dispM3 = n * (Math.PI / 4) * boreM * boreM * strokeM;
  const displacementCc = dispM3 * 1e6;
  const displacementL = dispM3 * 1000;
  const liveRpm = Math.max(0, Math.round(rpm));
  const u = Math.max(0, Math.min(1, throttlePct / 100));
  const throttleAngleDeg = 7 + 78 * u;

  const boreStrokeRatio = params.boreMm / Math.max(1, params.strokeMm);
  const rodStrokeRatio = params.conRodLengthMm / Math.max(1, params.strokeMm);
  const meanPistonSpeedMs = (2 * strokeM * liveRpm) / 60;
  const omega = (2 * Math.PI * liveRpm) / 60;
  const crankRm = strokeM * 0.5;
  const peakPistonAccelG =
    (crankRm * omega * omega * (1 + 1 / Math.max(1.1, kin.rodToCrankRatio))) / 9.80665;

  // Heywood Ch. 6.2 Helmholtz + VVT Volumetric Efficiency & high-Sp Mach choke
  const rpmRatio = liveRpm / Math.max(1000, params.redlineRpm);
  const vtMode = resolveValvetrainArchitecture(params);
  const highCrPortBonus =
    params.boostBar <= 0.05 && vtMode === 'dohc' && params.compressionRatio >= 11.2
      ? Math.min(0.11, (params.compressionRatio - 10.8) * 0.04)
      : 0;
  const baseVe =
    (vtMode === 'dohc' ? 1.04 : vtMode === 'sohc' ? 0.96 : 0.91) + highCrPortBonus;
  const baseVePeak = params.boostBar > 0.1 ? 0.58 : 0.72;
  const veCurvature = vtMode === 'dohc' ? 0.36 : 0.44;
  const redlineTaper =
    rpmRatio > 0.88 && meanPistonSpeedMs > 16
      ? 0.095 * Math.pow((rpmRatio - 0.88) / 0.12, 1.45)
      : 0;
  const machChoke =
    meanPistonSpeedMs > 23.0 ? 0.015 * Math.pow(meanPistonSpeedMs - 23.0, 1.45) : 0;

  let vePeak = baseVePeak;
  let effectiveBaseVe = baseVe;
  let camTaper = redlineTaper;
  let camMachChoke = machChoke;

  if (params.camCoupling) {
    const cc = params.camCoupling;
    const camPeakShift =
      (cc.ivcAbdcDegCA - 46) * 0.0038 + (cc.intakeDurationDegCA - 232) * 0.0024;
    vePeak = Math.max(0.58, Math.min(0.88, baseVePeak + camPeakShift));

    const boreAreaMm2 = Math.PI * 0.25 * params.boreMm * params.boreMm;
    const curtainAreaMm2 =
      cc.intakeValvesPerCyl *
      Math.PI *
      Math.max(8, params.intakeValveDiaMm ?? cc.intakeValveDiaMm) *
      Math.max(0.5, cc.meanValveLiftMm);
    const curtainRatio = curtainAreaMm2 / Math.max(100, boreAreaMm2);
    const curtainScale = Math.max(
      0.92,
      Math.min(
        1.16,
        0.96 +
          (curtainRatio - 0.16) * 0.95 +
          Math.max(0, cc.intakeDurationDegCA - 232) * 0.0012
      )
    );

    const lowRpmFrac = Math.max(0, (0.58 - rpmRatio) / 0.58);
    const reversionPenalty =
      (Math.max(0, cc.overlapDegCA - 18) * 0.0022 +
        Math.max(0, cc.ivcAbdcDegCA - 46) * 0.0024) *
      lowRpmFrac *
      lowRpmFrac;

    const pentroofCompactFactor =
      params.cycleType !== 'diesel_4s' && vtMode === 'dohc' && params.valveIncludedAngleDeg !== undefined
        ? Math.max(0.985, Math.min(1.015, 1.012 - Math.abs(params.valveIncludedAngleDeg - 26) * 0.0008))
        : 1.0;

    effectiveBaseVe = baseVe * curtainScale * pentroofCompactFactor - reversionPenalty;

    const taperStart = Math.max(
      0.8,
      Math.min(0.96, 0.85 + (cc.intakeDurationDegCA - 225) * 0.0022)
    );
    const taperSpan = Math.max(0.04, 1.0 - taperStart);
    camTaper =
      rpmRatio > taperStart && meanPistonSpeedMs > 10
        ? 0.115 * Math.pow((rpmRatio - taperStart) / taperSpan, 1.45)
        : 0;

    const zLive =
      (meanPistonSpeedMs * boreAreaMm2) / (Math.max(40, curtainAreaMm2) * 352 * 0.78);
    camMachChoke = zLive > 0.54 ? 0.36 * Math.pow(zLive - 0.54, 1.4) : 0;
  } else if (
    params.intakeValveDiaMm !== undefined ||
    params.valveIncludedAngleDeg !== undefined
  ) {
    const inCountResolved = params.intakeValvesPerCyl ?? (params.valvesPerCyl >= 3 ? 2 : 1);
    const isFourV = inCountResolved === 2;
    const baseDia = params.boreMm * (isFourV ? 0.405 : 0.46);
    const actualDia = params.intakeValveDiaMm ?? baseDia;
    const diaRatio = actualDia / Math.max(10, baseDia);
    const curtainAdj = Math.max(0.93, Math.min(1.07, 1.0 + (diaRatio - 1.0) * 0.35));
    const pentroofCompactFactor =
      params.cycleType !== 'diesel_4s' && vtMode === 'dohc' && params.valveIncludedAngleDeg !== undefined
        ? Math.max(0.985, Math.min(1.015, 1.012 - Math.abs(params.valveIncludedAngleDeg - 26) * 0.0008))
        : 1.0;
    effectiveBaseVe = baseVe * curtainAdj * pentroofCompactFactor;
  }

  const veDrop = rpmRatio - vePeak;
  const etaVol =
    liveRpm === 0
      ? 0
      : Math.max(
          0.42,
          Math.min(
            1.16,
            effectiveBaseVe * (1.0 - veCurvature * veDrop * veDrop) - camTaper - camMachChoke
          )
        );

  // Heywood Eq. 7.10-7.14 Butterfly-Valve Orifice Manifold Pressure Balance (unthrottled quality-governed Diesel)
  const cos0 = Math.cos((7 * Math.PI) / 180);
  const cosMax = Math.cos((85 * Math.PI) / 180);
  const aRel = Math.max(
    0,
    Math.min(1, (1 - Math.cos((throttleAngleDeg * Math.PI) / 180) / cos0) / (1 - cosMax / cos0))
  );
  const idleBypass = 0.015 * Math.min(1, params.redlineRpm / 7500);
  const phiTh = idleBypass + (1 - idleBypass) * aRel;
  const kappa = (2.15 * phiTh) / Math.max(0.05, etaVol * Math.max(0.06, rpmRatio));
  const mapRatioNa =
    params.cycleType === 'diesel_4s'
      ? 1.0
      : Math.max(
          0.3,
          Math.min(0.996, (kappa * 1.45) / Math.sqrt(1 + kappa * kappa * 1.45 * 1.45))
        );

  // Wastegated Turbocharger Boost Map
  let activeBoostBar = 0;
  if (params.boostBar > 0 && liveRpm > 0) {
    const loadDriver = params.cycleType === 'diesel_4s' ? 0.25 + 0.75 * u : mapRatioNa;
    const loadDrive =
      Math.pow(loadDriver, 1.5) * Math.pow(Math.min(1, rpmRatio / 0.5), 1.9);
    const highRpmTaper =
      rpmRatio > 0.74 ? 1 - 0.32 * Math.pow((rpmRatio - 0.74) / 0.26, 1.35) : 1.0;
    activeBoostBar = params.boostBar * Math.min(1, loadDrive) * Math.max(0.66, highRpmTaper);
  }

  const mapBar = 1.01325 * mapRatioNa + activeBoostBar;
  const prComp = Math.max(1, (1.01325 + activeBoostBar) / 1.01325);
  const tCompOut = 298 * (1 + (Math.pow(prComp, 0.286) - 1) / 0.74);
  const tManK = 298 + (tCompOut - 298) * (1 - 0.72);
  const rhoAir = (mapBar * 1e5) / (287.05 * tManK);

  const strokesPerCycle = params.cycleType === 'otto_2s' ? 1 : 2;
  const airMassFlowKgS = (rhoAir * dispM3 * etaVol * (liveRpm / 60)) / strokesPerCycle;

  const far =
    params.cycleType === 'diesel_4s'
      ? 0.011 + 0.037 * u
      : 0.068 * (1 + 0.14 * Math.min(1.5, activeBoostBar));
  const lhv = params.cycleType === 'diesel_4s' ? 42.6e6 : 43.4e6;
  const fuelFlowKgS = airMassFlowKgS * far;
  const effectiveFar = params.cycleType === 'diesel_4s' ? far : Math.min(far, 0.07);
  const effectiveFuelKgS = airMassFlowKgS * effectiveFar;
  const fuelFlowLhr =
    (fuelFlowKgS / (params.cycleType === 'diesel_4s' ? 835 : 745)) * 3600 * 1000;

  // Heywood Ch. 5 Fuel-Air Otto / Diesel (Eq. 5.31 cutoff-ratio beta) cycle thermal efficiency + Woschni heat-loss scaling
  const gamma = params.cycleType === 'diesel_4s' ? 1.33 : 1.3;
  const safeCr = Math.max(4, params.compressionRatio);
  const tCompEndK = tManK * Math.pow(safeCr, gamma - 1);
  const dieselBeta =
    params.cycleType === 'diesel_4s'
      ? Math.max(1.12, Math.min(2.8, 1 + (effectiveFar * lhv) / (1150 * tCompEndK)))
      : 1.0;
  const etaIdeal =
    params.cycleType === 'diesel_4s'
      ? 1 -
        (Math.pow(safeCr, 1 - gamma) * (Math.pow(dieselBeta, gamma) - 1)) /
          (gamma * (dieselBeta - 1))
      : 1 - Math.pow(safeCr, 1 - gamma);
  const boostRichPenalty =
    params.cycleType === 'diesel_4s'
      ? 1.0
      : 1 / (1 + 0.08 * Math.max(0, params.boostBar) * (0.35 + 0.65 * u));
  const svRatio =
    (2 / Math.max(30, params.strokeMm) + 4 / Math.max(40, params.boreMm)) / (6 / 85);
  const heatFactor =
    liveRpm === 0
      ? 1
      : Math.max(
          0.84,
          Math.min(
            1.03,
            1.0 - (0.045 * Math.max(0.7, svRatio)) / Math.max(0.45, Math.sqrt(meanPistonSpeedMs / 12))
          )
        );
  const etaIndicated =
    (params.cycleType === 'otto_2s' ? 0.68 : 0.82) * etaIdeal * boostRichPenalty * heatFactor;

  const imepBar =
    liveRpm === 0
      ? 0
      : (effectiveFuelKgS * lhv * etaIndicated) /
        Math.max(1e-6, (dispM3 * (liveRpm / 60)) / strokesPerCycle) /
        1e5;
  const pCompBar = mapBar * Math.pow(params.compressionRatio, 1.28);
  const pMaxBar = Math.max(
    12,
    pCompBar + imepBar * (params.cycleType === 'diesel_4s' ? 5.2 : 4.2)
  );

  // Chen-Flynn FMEP + Throttle Vacuum & Turbo Exhaust Backpressure PMEP
  const pmepTurbo = 0.45 * activeBoostBar * (0.65 + 0.65 * rpmRatio * rpmRatio);
  const pmepThrottle =
    params.cycleType === 'diesel_4s' ? 0 : 0.85 * Math.max(0, 1.01325 - mapBar);
  const fmepBar =
    0.29 +
    0.0038 * pMaxBar +
    0.056 * meanPistonSpeedMs +
    0.0005 * meanPistonSpeedMs * meanPistonSpeedMs +
    pmepTurbo +
    pmepThrottle;
  const bmepBar = Math.max(0, imepBar - fmepBar);
  const mechanicalEfficiencyPct = imepBar > 0.1 ? (bmepBar / imepBar) * 100 : 0;

  const brakePowerW = (bmepBar * 1e5 * dispM3 * (liveRpm / 60)) / strokesPerCycle;
  const brakePowerKw = brakePowerW / 1000;
  const brakePowerHp = brakePowerW / 745.69987;
  const brakeTorqueNm = omega > 1 ? brakePowerW / omega : 0;
  const bsfcGKh = brakePowerKw > 0.2 ? (fuelFlowKgS * 1000 * 3600) / brakePowerKw : 0;
  const specificPowerHpL = brakePowerHp / Math.max(0.05, displacementL);

  const rawAdvance =
    params.cycleType === 'diesel_4s'
      ? 6 + 16 * Math.pow(rpmRatio, 0.8)
      : 10 + 22 * Math.pow(rpmRatio, 0.75) - Math.max(0, activeBoostBar) * 5.0;
  const ignitionAdvanceDegBTDC =
    liveRpm === 0 ? 0 : Number(Math.max(5, Math.min(36, rawAdvance)).toFixed(1));
  const peakCylPressureBar = liveRpm === 0 ? 1 : Number(pMaxBar.toFixed(1));
  const exhaustGasTempC =
    liveRpm === 0
      ? 0
      : Math.round(
          420 +
            370 * Math.pow(rpmRatio, 0.78) +
            Math.max(0, activeBoostBar) * 48 +
            u * 75
        );

  return {
    idleRpm,
    liveRpm,
    displacementCc,
    displacementL,
    boreStrokeRatio,
    rodStrokeRatio,
    meanPistonSpeedMs,
    peakPistonAccelG,
    etaVol,
    etaIndicated,
    mechanicalEfficiencyPct,
    imepBar,
    fmepBar,
    bmepBar,
    mapBar,
    activeBoostBar,
    throttleAngleDeg,
    airMassFlowKgS,
    fuelFlowKgS,
    fuelFlowLhr,
    brakePowerKw,
    brakePowerHp,
    brakeTorqueNm,
    bsfcGKh,
    specificPowerHpL,
    ignitionAdvanceDegBTDC,
    peakCylPressureBar,
    exhaustGasTempC,
  };
}

/**
 * Solve nonlinear butterfly-valve orifice equilibrium RPM fraction [idleRpm/redline .. 1.0].
 * Balances brake torque against a quadratic dyno load curve T_load(N) = T_wot_red * x^1.45.
 */
export function computePistonTargetSpool(
  params: PistonEngineParams,
  throttlePct: number
): number {
  const kin = computePistonKinematics(params);
  const n = kin.cylinders.length;
  const idleRpm = computeIdleRpm(params, n);
  const thr = Math.max(0, Math.min(100, throttlePct));
  const u = thr / 100;
  if (u <= 0.001) return idleRpm / Math.max(1000, params.redlineRpm);
  if (u >= 0.999) return 1.0;

  const tWotRed = Math.max(5, evaluatePistonStateAtRpm(params, params.redlineRpm, 100, kin).brakeTorqueNm);
  let lo = idleRpm;
  let hi = params.redlineRpm;
  const span = Math.max(100, params.redlineRpm - idleRpm);
  for (let i = 0; i < 24; i++) {
    const mid = 0.5 * (lo + hi);
    const tEng = evaluatePistonStateAtRpm(params, mid, thr, kin).brakeTorqueNm;
    const x = (mid - idleRpm) / span;
    const tLoad = tWotRed * Math.pow(x, 1.45);
    if (tEng > tLoad) lo = mid;
    else hi = mid;
  }
  return Math.min(1, Math.max(idleRpm / params.redlineRpm, (0.5 * (lo + hi)) / Math.max(1000, params.redlineRpm)));
}

export function computePistonEngineOperatingPoint(
  params: PistonEngineParams,
  throttlePct: number,
  spoolOverride?: number
): PistonEngineSummary {
  const kin = computePistonKinematics(params);
  const partDimensions = computePistonPartDimensions(params);
  const thr = Math.max(0, Math.min(100, throttlePct));
  const effectiveSpool =
    spoolOverride !== undefined
      ? Math.max(0, spoolOverride)
      : computePistonTargetSpool(params, thr);
  const rpm = effectiveSpool <= 0.004 ? 0 : Math.round(params.redlineRpm * effectiveSpool);
  const ev = evaluatePistonStateAtRpm(params, rpm, thr, kin);

  let peakPowerHp = 0;
  let peakPowerRpm = params.redlineRpm;
  let peakTorqueNm = 0;
  let peakTorqueRpm = Math.round(params.redlineRpm * 0.55);
  for (let f = 0.25; f <= 1.001; f += 0.025) {
    const r = Math.round(params.redlineRpm * f);
    const pt = evaluatePistonStateAtRpm(params, r, 100, kin);
    if (pt.brakePowerHp > peakPowerHp) {
      peakPowerHp = pt.brakePowerHp;
      peakPowerRpm = r;
    }
    if (pt.brakeTorqueNm > peakTorqueNm) {
      peakTorqueNm = pt.brakeTorqueNm;
      peakTorqueRpm = r;
    }
  }

  return {
    liveRpm: ev.liveRpm,
    idleRpm: ev.idleRpm,
    displacementCc: ev.displacementCc,
    displacementL: ev.displacementL,
    boreStrokeRatio: ev.boreStrokeRatio,
    rodStrokeRatio: ev.rodStrokeRatio,
    meanPistonSpeedMs: ev.meanPistonSpeedMs,
    peakPistonAccelG: ev.peakPistonAccelG,
    volumetricEfficiencyPct: ev.etaVol * 100,
    thermalEfficiencyPct: ev.etaIndicated * 100,
    mechanicalEfficiencyPct: ev.mechanicalEfficiencyPct,
    imepBar: ev.imepBar,
    fmepBar: ev.fmepBar,
    bmepBar: ev.bmepBar,
    manifoldPressureBar: ev.mapBar,
    activeBoostBar: ev.activeBoostBar,
    throttleAngleDeg: ev.throttleAngleDeg,
    airMassFlowKgS: ev.airMassFlowKgS,
    fuelFlowKgS: ev.fuelFlowKgS,
    fuelFlowLhr: ev.fuelFlowLhr,
    brakePowerKw: ev.brakePowerKw,
    brakePowerHp: ev.brakePowerHp,
    brakeTorqueNm: ev.brakeTorqueNm,
    peakPowerHp,
    peakPowerRpm,
    peakTorqueNm,
    peakTorqueRpm,
    bsfcGKh: ev.bsfcGKh,
    specificPowerHpL: ev.specificPowerHpL,
    ignitionAdvanceDegBTDC: ev.ignitionAdvanceDegBTDC,
    peakCylPressureBar: ev.peakCylPressureBar,
    exhaustGasTempC: ev.exhaustGasTempC,
    partDimensions,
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

export function evaluatePistonEngineHealth(
  params: PistonEngineParams,
  lang: AppLanguage = 'en'
): SystemDesignHealth {
  const full = computePistonEngineOperatingPoint(params, 100);
  const nCylHealth = clampCylinders(params.layout, params.cylinderCount);
  const dispM3Health =
    (Math.PI * 0.25 * params.boreMm * params.boreMm * params.strokeMm * nCylHealth) / 1e9;
  const revPerCycle = params.cycleType === 'otto_2s' ? 1 : 2;
  const peakBmepBar =
    (2 * Math.PI * revPerCycle * full.peakTorqueNm) / Math.max(1e-6, dispM3Health) / 1e5;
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
      value: Number(peakBmepBar.toFixed(1)),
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
      optMax: 5800,
      critMin: 10,
      critMax: 8500,
      lowMsg: 'Low reciprocating inertia.',
      overMsg: 'High TDC tensile load requires forged H-beam/titanium connecting rods.',
      reference: 'Bosch Automotive Handbook & High-Revving Con-Rod Tensile Limit',
    }),
  ];

  const rawRecommendations: CoupledParameterSuggestion[] = [];

  if (params.cycleType !== 'diesel_4s' && params.boostBar > 0.5 && params.compressionRatio > 11.0) {
    const recCr = 9.5;
    rawRecommendations.push({
      id: 'ice-boost-cr',
      sourceKey: 'compressionRatio',
      sourceLabel: 'Compression Ratio',
      targetKey: 'compressionRatio',
      targetLabel: 'Compression Ratio',
      currentValue: params.compressionRatio,
      suggestedValue: recCr,
      unit: ':1',
      actionText: pickLang(
        lang,
        `Lower Compression Ratio from ${params.compressionRatio.toFixed(1)}:1 to ${recCr.toFixed(1)}:1 for ${params.boostBar.toFixed(1)} bar Boost`,
        `Turunkan Compression Ratio dari ${params.compressionRatio.toFixed(1)}:1 ke ${recCr.toFixed(1)}:1 untuk Boost ${params.boostBar.toFixed(1)} bar`
      ),
      rationale: pickLang(
        lang,
        'Combining high compression ratio with turbocharger boost raises full-load knock and detonation risk.',
        'Kombinasi rasio kompresi tinggi dengan boost turbo memperbesar risiko knocking/detonasi saat beban penuh.'
      ),
      journalReference: 'Heywood Ch. 9 Knock-Limited SI Turbo Compression Envelope',
    });
  }

  if (full.meanPistonSpeedMs > 25.5) {
    const safeRedline =
      Math.floor(((24.5 * 60) / (2 * (params.strokeMm / 1000))) / 100) * 100;
    rawRecommendations.push({
      id: 'ice-sp-redline',
      sourceKey: 'redlineRpm',
      sourceLabel: 'Mean Piston Speed (Sp)',
      targetKey: 'redlineRpm',
      targetLabel: 'Redline Speed',
      currentValue: params.redlineRpm,
      suggestedValue: Math.max(2000, safeRedline),
      unit: 'RPM',
      actionText: pickLang(
        lang,
        `Lower Redline Speed from ${params.redlineRpm} RPM to ${Math.max(2000, safeRedline)} RPM`,
        `Turunkan Redline Speed dari ${params.redlineRpm} RPM ke ${Math.max(2000, safeRedline)} RPM`
      ),
      rationale: pickLang(
        lang,
        `Mean piston speed ${full.meanPistonSpeedMs.toFixed(1)} m/s exceeds the 25.5 m/s ring/intake choke limit.`,
        `Mean piston speed ${full.meanPistonSpeedMs.toFixed(1)} m/s melampaui batas aman cincin piston/choke intake 25.5 m/s.`
      ),
      journalReference: 'Heywood / Bosch Mean Piston Speed Limit (<= 25 m/s)',
    });
  }

  if (full.rodStrokeRatio < 1.45) {
    const recRod = Math.round(params.strokeMm * 1.65);
    rawRecommendations.push({
      id: 'ice-rod-stroke',
      sourceKey: 'conRodLengthMm',
      sourceLabel: 'Con-Rod / Stroke Ratio',
      targetKey: 'conRodLengthMm',
      targetLabel: 'Connecting Rod Length',
      currentValue: params.conRodLengthMm,
      suggestedValue: recRod,
      unit: 'mm',
      actionText: pickLang(
        lang,
        `Lengthen Connecting Rod from ${params.conRodLengthMm} mm to ${recRod} mm`,
        `Panjangkan Connecting Rod dari ${params.conRodLengthMm} mm ke ${recRod} mm`
      ),
      rationale: pickLang(
        lang,
        `Rod/stroke ratio L/S = ${full.rodStrokeRatio.toFixed(2)} is overly short (< 1.45), increasing cylinder wall side thrust.`,
        `Rasio L/S ${full.rodStrokeRatio.toFixed(2)} terlalu pendek (< 1.45) sehingga menimbulkan gaya dorong samping piston tinggi.`
      ),
      journalReference: 'Taylor Internal Combustion Engine (L/S = 1.5 - 2.1)',
    });
  }

  if (peakBmepBar > 28) {
    const recBoost = 1.4;
    rawRecommendations.push({
      id: 'ice-bmep-boost',
      sourceKey: 'boostBar',
      sourceLabel: 'Peak BMEP',
      targetKey: 'boostBar',
      targetLabel: 'Turbo / Supercharger Boost',
      currentValue: params.boostBar,
      suggestedValue: recBoost,
      unit: 'bar',
      actionText: pickLang(
        lang,
        `Reduce Boost from ${params.boostBar.toFixed(1)} bar to ${recBoost.toFixed(1)} bar`,
        `Kurangi Boost dari ${params.boostBar.toFixed(1)} bar ke ${recBoost.toFixed(1)} bar`
      ),
      rationale: pickLang(
        lang,
        `Peak BMEP ${peakBmepBar.toFixed(1)} bar exceeds typical production engine block limits (28 bar).`,
        `Peak BMEP ${peakBmepBar.toFixed(1)} bar melewati batas blok produksi standar (28 bar).`
      ),
      journalReference: 'Heywood Ch. 2 Production BMEP Limit',
    });
  }

  const coupledRecommendations = attachSuggestionsToFields(fields, rawRecommendations);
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

/**
 * Pure 3D head, valve-bridge, air-cooled fin, diesel injector, and scooter-orientation
 * geometry solver shared between PistonEngineModel and Vitest spatial verification.
 */
export function verifyPiston3DHeadGeometry(params: PistonEngineParams): Piston3DHeadGeometryCheck {
  const dims = computePistonPartDimensions(params);
  const kin = computePistonKinematics(params);
  const n = kin.cylinders.length;
  const bore = Math.max(30, params.boreMm);
  const rBoreMm = bore * 0.5;
  const valvetrainArch = resolveValvetrainArchitecture(params);
  const isRadial = params.layout === 'radial';
  const isOhvValley = !isRadial && valvetrainArch === 'ohv_pushrod';
  const isSohc = !isRadial && valvetrainArch === 'sohc';
  const isDohc = !isRadial && valvetrainArch === 'dohc';
  const isDiesel = params.cycleType === 'diesel_4s';
  const coolingStyle: 'liquid' | 'air_finned' =
    params.coolingStyle === 'air_finned' || (isRadial && !params.coolingStyle)
      ? 'air_finned'
      : 'liquid';
  const cylinderOrientation: 'vertical' | 'horizontal' =
    params.cylinderOrientation === 'horizontal' && params.layout === 'single'
      ? 'horizontal'
      : 'vertical';
  const horizontalTiltRad = cylinderOrientation === 'horizontal' ? (78 * Math.PI) / 180 : 0;

  const inCount: 1 | 2 = isRadial
    ? 1
    : (params.intakeValvesPerCyl ?? (params.valvesPerCyl >= 3 ? 2 : 1));
  const exCount: 1 | 2 = isRadial
    ? 1
    : (params.exhaustValvesPerCyl ?? (params.valvesPerCyl >= 4 ? 2 : 1));

  const cylOuterRMm = rBoreMm + dims.linerWallThicknessMm;
  const borePitchMm = dims.borePitchMm;
  const finCount = 9;
  const finRelOffsets = [-0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4];
  const finOuterRMm =
    n > 1 && !isRadial
      ? Math.min(cylOuterRMm * 1.24, borePitchMm * 0.46)
      : cylOuterRMm * 1.24;
  const adjacentFinClearanceMm =
    n > 1 && !isRadial ? borePitchMm - 2 * finOuterRMm : finOuterRMm * 0.5;

  const rBoreSafeMm = Math.min(rBoreMm * 0.939, rBoreMm - 1.5);
  const minBridgeTargetMm = Math.max(1.8, Math.min(3.5, bore * 0.032));
  const sohcLobeOffsetXMm = isSohc ? rBoreMm * 0.18 : 0;
  const ohvPedestalRMm = isOhvValley
    ? Math.min(rBoreMm * 0.11, dims.rollerFollowerDiaMm * 0.5 * 0.52)
    : 0;
  const injectorZMm = isDohc ? 0 : isOhvValley ? rBoreMm * 0.28 : rBoreMm * 0.14;
  const nominalInjRMm = isDiesel
    ? Math.max(3.2, Math.min(7.5, bore * 0.072))
    : isDohc
      ? Math.max(2.0, Math.min(4.0, bore * 0.042))
      : 0;
  const centerClearReqMm = isDiesel ? nominalInjRMm + 1.0 : isDohc ? nominalInjRMm + 0.8 : 0;

  let visualInValveRMm = 0;
  let visualExValveRMm = 0;
  let inGroupXMm = 0;
  let exGroupXMm = 0;
  let pairHalfInXMm: number;
  let pairHalfExXMm: number;
  let zSeatInMm = 0;
  let zSeatExMm = 0;

  if (isOhvValley) {
    const zOhvMm = rBoreMm * 0.14;
    const rIn0 = Math.min(
      dims.intakeValveDiaMm * 0.5,
      rBoreMm * (inCount === 2 ? 0.22 : 0.42)
    );
    const rEx0 = Math.min(
      dims.exhaustValveDiaMm * 0.5,
      rBoreMm * (exCount === 2 ? 0.2 : 0.36)
    );

    const checkOhvScale = (s: number) => {
      const rIn = rIn0 * s;
      const rEx = rEx0 * s;
      const rRemIn = rBoreSafeMm - rIn;
      const rRemEx = rBoreSafeMm - rEx;
      if (rRemIn <= zOhvMm || rRemEx <= zOhvMm) return null;
      const xInMax = Math.sqrt(rRemIn * rRemIn - zOhvMm * zOhvMm);
      const xExMax = Math.sqrt(rRemEx * rRemEx - zOhvMm * zOhvMm);
      const pairGapIn = inCount === 2 ? Math.max(minBridgeTargetMm, rBoreMm * 0.06) : 0;
      const pairGapEx = exCount === 2 ? Math.max(minBridgeTargetMm, rBoreMm * 0.06) : 0;
      const halfIn = inCount === 2 ? rIn + pairGapIn * 0.5 : 0;
      const halfEx = exCount === 2 ? rEx + pairGapEx * 0.5 : 0;
      const inSpan = inCount === 2 ? 2 * halfIn + 2 * rIn : 2 * rIn;
      const exSpan = exCount === 2 ? 2 * halfEx + 2 * rEx : 2 * rEx;
      const totalW = inSpan + minBridgeTargetMm + exSpan;
      if (xInMax + rIn + xExMax + rEx < totalW) return null;
      const shift =
        Math.max(0, totalW * 0.5 - rIn - xInMax) - Math.max(0, totalW * 0.5 - rEx - xExMax);
      const inGroup = -totalW * 0.5 + inSpan * 0.5 + shift;
      const exGroup = totalW * 0.5 - exSpan * 0.5 + shift;
      if (isDiesel) {
        const injClearReq = Math.min(nominalInjRMm, 2.5) + 0.9;
        const inXs = inCount === 2 ? [inGroup - halfIn, inGroup + halfIn] : [inGroup];
        const exXs = exCount === 2 ? [exGroup - halfEx, exGroup + halfEx] : [exGroup];
        for (const ix of inXs) {
          if (Math.hypot(ix, -zOhvMm - injectorZMm) - rIn < injClearReq) return null;
        }
        for (const ex of exXs) {
          if (Math.hypot(ex, -zOhvMm - injectorZMm) - rEx < injClearReq) return null;
        }
      }
      return { rIn, rEx, halfIn, halfEx, inGroup, exGroup };
    };

    let lo = 0.36;
    let hi = 1.0;
    let best = checkOhvScale(lo);
    for (let i = 0; i < 20; i++) {
      const mid = 0.5 * (lo + hi);
      const cand = checkOhvScale(mid);
      if (cand) {
        best = cand;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const chosen = best ?? checkOhvScale(0.36)!;
    visualInValveRMm = chosen.rIn;
    visualExValveRMm = chosen.rEx;
    pairHalfInXMm = chosen.halfIn;
    pairHalfExXMm = chosen.halfEx;
    inGroupXMm = chosen.inGroup;
    exGroupXMm = chosen.exGroup;
    zSeatInMm = zOhvMm;
    zSeatExMm = zOhvMm;
  } else {
    const rInBase = Math.min(
      dims.intakeValveDiaMm * 0.5,
      rBoreMm * (inCount === 2 ? 0.39 : isDiesel ? 0.38 : 0.44)
    );
    const rExBase = Math.min(
      dims.exhaustValveDiaMm * 0.5,
      rBoreMm * (exCount === 2 ? 0.34 : isDiesel ? 0.34 : 0.39)
    );
    const isCenteredCrossflow =
      inCount === 2 || exCount === 2 || isDohc || isDiesel || isRadial;
    inGroupXMm = isCenteredCrossflow ? 0 : -sohcLobeOffsetXMm;
    exGroupXMm = isCenteredCrossflow ? 0 : sohcLobeOffsetXMm;

    const evalCrossflowScale = (s: number) => {
      const rIn = rInBase * s;
      const rEx = rExBase * s;
      const halfGapIn =
        inCount === 2 ? Math.max(minBridgeTargetMm * 0.55, rBoreMm * 0.045) : 0;
      const halfGapEx =
        exCount === 2 ? Math.max(minBridgeTargetMm * 0.55, rBoreMm * 0.045) : 0;
      const xInPair = inCount === 2 ? rIn + halfGapIn : 0;
      const xExPair = exCount === 2 ? rEx + halfGapEx : 0;
      const xInAbs = inCount === 2 ? xInPair : Math.abs(inGroupXMm);
      const xExAbs = exCount === 2 ? xExPair : Math.abs(exGroupXMm);

      const remIn = rBoreSafeMm - rIn;
      const remEx = rBoreSafeMm - rEx;
      if (remIn <= xInAbs || remEx <= xExAbs) return null;

      const zInMax = Math.sqrt(remIn * remIn - xInAbs * xInAbs);
      const zExMax = Math.sqrt(remEx * remEx - xExAbs * xExAbs);

      const inCenterR = rIn + centerClearReqMm;
      const exCenterR = rEx + centerClearReqMm;
      const zInMinCenter =
        centerClearReqMm > 0
          ? Math.max(
              0,
              Math.sqrt(Math.max(0, inCenterR * inCenterR - xInAbs * xInAbs)) + injectorZMm
            )
          : 0;
      const zExMinCenter =
        centerClearReqMm > 0
          ? Math.max(
              0,
              Math.sqrt(Math.max(0, exCenterR * exCenterR - xExAbs * xExAbs)) - injectorZMm
            )
          : 0;

      const zInMin = Math.max(zInMinCenter, rBoreMm * 0.16);
      const zExMin = Math.max(zExMinCenter, rBoreMm * 0.16);
      if (zInMax < zInMin || zExMax < zExMin) return null;

      const inXs = inCount === 2 ? [-xInPair, xInPair] : [inGroupXMm];
      const exXs = exCount === 2 ? [-xExPair, xExPair] : [exGroupXMm];
      let dxMin = Infinity;
      for (const ix of inXs) {
        for (const ex of exXs) {
          dxMin = Math.min(dxMin, Math.abs(ix - ex));
        }
      }
      const reqDist = rIn + rEx + minBridgeTargetMm;
      const zSumReq = Math.sqrt(Math.max(0, reqDist * reqDist - dxMin * dxMin));
      if (zInMax + zExMax < zSumReq) return null;

      const zPref = rBoreMm * 0.38;
      let zIn = Math.max(zInMin, Math.min(zInMax, zPref));
      let zEx = Math.max(zExMin, Math.min(zExMax, zPref));
      if (zIn + zEx < zSumReq) {
        const deficit = zSumReq - (zIn + zEx);
        const slackIn = zInMax - zIn;
        const slackEx = zExMax - zEx;
        const totalSlack = Math.max(1e-6, slackIn + slackEx);
        zIn = Math.min(zInMax, zIn + deficit * (slackIn / totalSlack));
        zEx = Math.min(zExMax, zEx + deficit * (slackEx / totalSlack));
      }
      return { rIn, rEx, xInPair, xExPair, zIn, zEx };
    };

    let lo = 0.42;
    let hi = 1.0;
    let best = evalCrossflowScale(lo);
    for (let i = 0; i < 20; i++) {
      const mid = 0.5 * (lo + hi);
      const cand = evalCrossflowScale(mid);
      if (cand) {
        best = cand;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const chosen = best ?? evalCrossflowScale(0.42)!;
    visualInValveRMm = chosen.rIn;
    visualExValveRMm = chosen.rEx;
    pairHalfInXMm = chosen.xInPair;
    pairHalfExXMm = chosen.xExPair;
    zSeatInMm = chosen.zIn;
    zSeatExMm = chosen.zEx;
  }

  const inValveOffsetsXMm = inCount === 2 ? [-pairHalfInXMm, pairHalfInXMm] : [0];
  const exValveOffsetsXMm = exCount === 2 ? [-pairHalfExXMm, pairHalfExXMm] : [0];

  const inDiscs = inValveOffsetsXMm.map((vx) => ({
    x: inGroupXMm + vx,
    z: isOhvValley ? -zSeatInMm : zSeatInMm,
    r: visualInValveRMm,
  }));
  const exDiscs = exValveOffsetsXMm.map((vx) => ({
    x: exGroupXMm + vx,
    z: -zSeatExMm,
    r: visualExValveRMm,
  }));
  const allDiscs = [...inDiscs, ...exDiscs];

  let maxRadialExtentRatio = 0;
  let minCenterToValveEdgeMm = Infinity;
  for (const d of allDiscs) {
    const centerDist = Math.hypot(d.x, d.z);
    maxRadialExtentRatio = Math.max(maxRadialExtentRatio, (centerDist + d.r) / rBoreMm);
    minCenterToValveEdgeMm = Math.min(
      minCenterToValveEdgeMm,
      Math.hypot(d.x, d.z - injectorZMm) - d.r
    );
  }
  const minInjObstructionClearMm =
    isOhvValley && isDiesel
      ? Math.min(minCenterToValveEdgeMm, Math.abs(injectorZMm) - ohvPedestalRMm)
      : minCenterToValveEdgeMm;

  const minInInGapMm =
    inDiscs.length === 2
      ? Math.hypot(inDiscs[1].x - inDiscs[0].x, inDiscs[1].z - inDiscs[0].z) -
        (inDiscs[1].r + inDiscs[0].r)
      : 99;
  const minExExGapMm =
    exDiscs.length === 2
      ? Math.hypot(exDiscs[1].x - exDiscs[0].x, exDiscs[1].z - exDiscs[0].z) -
        (exDiscs[1].r + exDiscs[0].r)
      : 99;
  const minPairGapMm = Math.min(minInInGapMm, minExExGapMm);

  let minInExGapMm = Infinity;
  for (const a of inDiscs) {
    for (const b of exDiscs) {
      minInExGapMm = Math.min(minInExGapMm, Math.hypot(a.x - b.x, a.z - b.z) - (a.r + b.r));
    }
  }
  const minValveBridgeMm = Math.min(minPairGapMm, minInExGapMm);

  const injectorBodyRMm = isDiesel
    ? Math.min(nominalInjRMm, Math.max(1.8, minInjObstructionClearMm - 0.9))
    : nominalInjRMm;
  const injectorClearanceMm = isDiesel
    ? minInjObstructionClearMm - injectorBodyRMm
    : Math.max(0, minCenterToValveEdgeMm - nominalInjRMm);
  const allValvesInsideBore = maxRadialExtentRatio <= 0.9401 && minValveBridgeMm >= 1.5;

  return {
    inCount,
    exCount,
    valvetrainArch,
    coolingStyle,
    cylinderOrientation,
    isDiesel,
    boreMm: bore,
    rBoreMm,
    borePitchMm,
    cylOuterRMm,
    finOuterRMm,
    finCount,
    finRelOffsets,
    adjacentFinClearanceMm,
    visualInValveRMm,
    visualExValveRMm,
    inGroupXMm,
    exGroupXMm,
    pairHalfInXMm,
    pairHalfExXMm,
    zSeatInMm,
    zSeatExMm,
    inValveOffsetsXMm,
    exValveOffsetsXMm,
    sohcLobeOffsetXMm,
    ohvPedestalRMm,
    injectorBodyRMm,
    injectorClearanceMm,
    minValveBridgeMm,
    minPairGapMm,
    minInExGapMm,
    maxRadialExtentRatio,
    allValvesInsideBore,
    horizontalTiltRad,
    rBoreScene: rBoreMm * PISTON_MM_TO_SCENE,
    cylOuterRScene: cylOuterRMm * PISTON_MM_TO_SCENE,
    finOuterRScene: finOuterRMm * PISTON_MM_TO_SCENE,
    visualInValveRScene: visualInValveRMm * PISTON_MM_TO_SCENE,
    visualExValveRScene: visualExValveRMm * PISTON_MM_TO_SCENE,
    inGroupXScene: inGroupXMm * PISTON_MM_TO_SCENE,
    exGroupXScene: exGroupXMm * PISTON_MM_TO_SCENE,
    zSeatInScene: zSeatInMm * PISTON_MM_TO_SCENE,
    zSeatExScene: zSeatExMm * PISTON_MM_TO_SCENE,
    inXOffsetsScene: inValveOffsetsXMm.map((v) => v * PISTON_MM_TO_SCENE),
    exXOffsetsScene: exValveOffsetsXMm.map((v) => v * PISTON_MM_TO_SCENE),
    sohcLobeOffsetXScene: sohcLobeOffsetXMm * PISTON_MM_TO_SCENE,
    ohvPedestalRScene: ohvPedestalRMm * PISTON_MM_TO_SCENE,
    injectorBodyRScene: injectorBodyRMm * PISTON_MM_TO_SCENE,
  };
}

export interface Piston3DAssemblyClearanceReport {
  allCylindersFireAtTdc: boolean;
  maxTdcPhaseErrorDeg: number;
  pistonBottomInsideLinerAtBdc: boolean;
  bdcLinerMarginMm: number;
  ohvCamClearOfLinersMm: number;
  ohvCamInsideBlockValleyMarginMm: number;
  dohcCamInsideCoverMarginMm: number;
  dohcCamRoofMarginMm: number;
  crankInsideCrankcaseMarginMm: number;
  vPlenumClearanceMm: number;
  vHeadInnerClearanceMm: number;
  allClear: boolean;
}

/**
 * Pure compact flat-engine Boxer FEAD pulley placement (mm) keeping alternator, A/C compressor,
 * water pump, idler, and tensioner tucked closely above the horizontal crankcase deck.
 */
export function computeBoxerFeadLayout(
  dims: PistonPartDimensions,
  boreMm: number
): BoxerFeadLayoutResult {
  const ax = dims.layout;
  const B = Math.max(30, boreMm) * 0.5;
  const rCrk = ax.crankPulleyDiaMm * 0.5;
  const rWp = ax.waterPumpPulleyDiaMm * 0.5;
  const rAc = ax.acCompressorPulleyDiaMm * 0.5;
  const rAlt = ax.alternatorPulleyDiaMm * 0.5;
  const rIdl = ax.idlerPulleyDiaMm * 0.5;
  const rTens = ax.tensionerPulleyDiaMm * 0.5;

  const wpY = B * 0.04;
  const wpZ = rCrk + rWp + B * 0.52;
  const acY = rCrk + rAc * 0.58 + B * 0.28;
  const acZ = rIdl + rAc + B * 0.62;
  const idlY = rCrk + rIdl + B * 0.26;
  const idlZ = 0;
  const altY = acY - B * 0.04;
  const altZ = -(rIdl + rAlt + B * 0.88);
  const tensY = B * 0.36;
  const tensZ = -(rCrk + rTens + B * 0.42);

  const nodes: BoxerFeadNodeMm[] = [
    { id: 'wp', kind: 'water_pump', yMm: wpY, zMm: wpZ, rMm: rWp, dir: 1, smooth: false },
    { id: 'ac', kind: 'ac_compressor', yMm: acY, zMm: acZ, rMm: rAc, dir: 1, smooth: false },
    { id: 'idl', kind: 'idler', yMm: idlY, zMm: idlZ, rMm: rIdl, dir: -1, smooth: true },
    { id: 'alt', kind: 'alternator', yMm: altY, zMm: altZ, rMm: rAlt, dir: 1, smooth: false },
    { id: 'tens', kind: 'tensioner', yMm: tensY, zMm: tensZ, rMm: rTens, dir: -1, smooth: true },
  ];

  const allStops = [{ yMm: 0, zMm: 0, rMm: rCrk, dir: 1 as const }, ...nodes];
  let minPulleyGapMm = Infinity;
  for (let i = 0; i < allStops.length; i++) {
    for (let j = i + 1; j < allStops.length; j++) {
      const gap =
        Math.hypot(allStops[i].yMm - allStops[j].yMm, allStops[i].zMm - allStops[j].zMm) -
        (allStops[i].rMm + allStops[j].rMm);
      minPulleyGapMm = Math.min(minPulleyGapMm, gap);
    }
  }

  let maxBeltCosT = 0;
  const beltHalfT = ax.serpentineBeltThicknessMm * 0.5;
  for (let i = 0; i < allStops.length; i++) {
    const a = allStops[i];
    const b = allStops[(i + 1) % allStops.length];
    const dist = Math.hypot(b.zMm - a.zMm, b.yMm - a.yMm);
    const cosT =
      Math.abs((a.rMm + beltHalfT - a.dir * b.dir * (b.rMm + beltHalfT)) / Math.max(1e-4, dist));
    maxBeltCosT = Math.max(maxBeltCosT, cosT);
  }

  const maxTopYMm = allStops.reduce((acc, s) => Math.max(acc, s.yMm + s.rMm), rCrk);
  return { nodes, maxTopYMm, minPulleyGapMm, maxBeltCosT };
}

/**
 * Compute exact 2D in-plane radial Master Connecting Rod + articulated Link Rod kinematics (mm)
 * with Cylinder 0 as the forged master rod holding n - 1 knuckle pins at radius rKnuckleMm.
 */
export function computeRadialMasterLinkKinematics(
  params: PistonEngineParams,
  crankAngleRad: number
): {
  rKnuckleMm: number;
  lLinkMm: number;
  masterAngleRad: number;
  crankPinYMm: number;
  crankPinZMm: number;
  cylinders: RadialCylinderRodKinematics[];
} {
  const kin = computePistonKinematics(params);
  const dims = computePistonPartDimensions(params);
  const crankRMm = kin.crankRadiusMm;
  const lRodMm = Math.max(50, params.conRodLengthMm);
  const rCrankPinMm = Math.min(crankRMm * 0.45, dims.crankPinDiaMm * 0.5);
  const rKnuckleMm = Math.max(rCrankPinMm * 1.65, Math.min(lRodMm * 0.26, crankRMm * 0.88));
  const lLinkMm = Math.max(20, lRodMm - rKnuckleMm);

  const crankPinYMm = crankRMm * Math.cos(crankAngleRad);
  const crankPinZMm = crankRMm * Math.sin(crankAngleRad);
  const wrist0YMm =
    crankPinYMm + Math.sqrt(Math.max(1e-4, lRodMm * lRodMm - crankPinZMm * crankPinZMm));
  const masterAngleRad = Math.atan2(-crankPinZMm, wrist0YMm - crankPinYMm);

  const cylinders: RadialCylinderRodKinematics[] = kin.cylinders.map((c, idx) => {
    const uy = Math.cos(c.bankAngleRad);
    const uz = Math.sin(c.bankAngleRad);
    let startYMm: number;
    let startZMm: number;
    let wristDistMm: number;
    let expectedRodLengthMm: number;
    const isMasterRod = idx === 0;

    if (isMasterRod) {
      startYMm = crankPinYMm;
      startZMm = crankPinZMm;
      wristDistMm = wrist0YMm;
      expectedRodLengthMm = lRodMm;
    } else {
      const knuckleAng = masterAngleRad + c.bankAngleRad;
      startYMm = crankPinYMm + rKnuckleMm * Math.cos(knuckleAng);
      startZMm = crankPinZMm + rKnuckleMm * Math.sin(knuckleAng);
      const proj = startYMm * uy + startZMm * uz;
      const perp = -startYMm * uz + startZMm * uy;
      wristDistMm = proj + Math.sqrt(Math.max(1e-4, lLinkMm * lLinkMm - perp * perp));
      expectedRodLengthMm = lLinkMm;
    }

    const wristYMm = wristDistMm * uy;
    const wristZMm = wristDistMm * uz;
    const dY = wristYMm - startYMm;
    const dZ = wristZMm - startZMm;
    return {
      cylinderIndex: c.index,
      bankAngleRad: c.bankAngleRad,
      isMasterRod,
      startYMm,
      startZMm,
      wristYMm,
      wristZMm,
      wristDistMm,
      rodAngleRad: Math.atan2(dZ, dY),
      rodLengthMm: Math.hypot(dY, dZ),
      expectedRodLengthMm,
    };
  });

  return {
    rKnuckleMm,
    lLinkMm,
    masterAngleRad,
    crankPinYMm,
    crankPinZMm,
    cylinders,
  };
}

/** Sweep a full 360 deg crank rotation to quantify radial link-rod stroke bounds and skirt clearances. */
export function computeRadialMasterLinkEnvelope(
  params: PistonEngineParams
): RadialMasterLinkEnvelope {
  const dims = computePistonPartDimensions(params);
  const bore = Math.max(30, params.boreMm);
  const rSkirtMm = bore * 0.5 * 0.87;
  const skirtHMm = dims.pistonSkirtHeightMm;
  let rKnuckleMm = 0;
  let lLinkMm = 0;
  let cylCount = 7;
  let minWristDistMm = Infinity;
  let maxWristDistMm = 0;
  let minAdjPistonSkirtGapMm = Infinity;
  let maxRodLengthErrMm = 0;

  for (let deg = 0; deg < 360; deg += 5) {
    const step = computeRadialMasterLinkKinematics(params, (deg * Math.PI) / 180);
    rKnuckleMm = step.rKnuckleMm;
    lLinkMm = step.lLinkMm;
    cylCount = step.cylinders.length;
    for (const cy of step.cylinders) {
      minWristDistMm = Math.min(minWristDistMm, cy.wristDistMm);
      maxWristDistMm = Math.max(maxWristDistMm, cy.wristDistMm);
      maxRodLengthErrMm = Math.max(
        maxRodLengthErrMm,
        Math.abs(cy.rodLengthMm - cy.expectedRodLengthMm)
      );
    }
    const halfStepAng = Math.PI / Math.max(3, cylCount);
    for (let k = 0; k < step.cylinders.length; k++) {
      const a = step.cylinders[k];
      const b = step.cylinders[(k + 1) % step.cylinders.length];
      const rMin = Math.min(a.wristDistMm - skirtHMm, b.wristDistMm - skirtHMm);
      const adjGap = 2 * rMin * Math.sin(halfStepAng) - 2 * rSkirtMm;
      minAdjPistonSkirtGapMm = Math.min(minAdjPistonSkirtGapMm, adjGap);
    }
  }

  const knucklePitchMm = 2 * rKnuckleMm * Math.sin(Math.PI / Math.max(3, cylCount));
  return {
    rKnuckleMm,
    lLinkMm,
    minWristDistMm,
    maxWristDistMm,
    minAdjPistonSkirtGapMm,
    knucklePitchMm,
    maxRodLengthErrMm,
  };
}

/**
 * Pure 3D scene spatial & timing clearance verifier shared identically between
 * PistonEngineModel.tsx and Vitest regression tests across all presets and Camshaft syncs.
 */
export function verifyPiston3DAssemblyClearances(
  params: PistonEngineParams
): Piston3DAssemblyClearanceReport {
  const s = PISTON_MM_TO_SCENE;
  const kin = computePistonKinematics(params);
  const dims = computePistonPartDimensions(params);
  const head = verifyPiston3DHeadGeometry(params);

  let maxTdcPhaseErrorDeg = 0;
  for (const c of kin.cylinders) {
    const thetaRad = (c.firingPhaseDeg * Math.PI) / 180;
    const pinAng = thetaRad + c.crankThrowRad;
    const cosProj = Math.cos(pinAng - c.bankAngleRad);
    const errDeg = (Math.acos(Math.max(-1, Math.min(1, cosProj))) * 180) / Math.PI;
    maxTdcPhaseErrorDeg = Math.max(maxTdcPhaseErrorDeg, errDeg);
  }

  const isRadial = params.layout === 'radial';
  const rBore = head.rBoreScene;
  const rCrank = kin.crankRadiusMm * s;
  const lRod = params.conRodLengthMm * s;
  const pistonSkirtH = dims.pistonSkirtHeightMm * s;
  const deckDist = dims.deckHeightMm * s;
  const cylTop = deckDist;
  const radialEnv = isRadial ? computeRadialMasterLinkEnvelope(params) : null;
  const bdcWristDist = radialEnv ? radialEnv.minWristDistMm * s : lRod - rCrank;
  const minSafeCylBottom = radialEnv ? rCrank + radialEnv.rKnuckleMm * s * 1.15 : rCrank * 1.08;
  const bdcSkirtBottom = bdcWristDist - pistonSkirtH - rBore * 0.025;
  const cylBottom = Math.max(minSafeCylBottom, Math.min(cylTop - 0.04, bdcSkirtBottom));
  const bdcLinerMarginMm = (bdcWristDist - pistonSkirtH - cylBottom) / s;
  const isOhv = !isRadial && head.valvetrainArch === 'ohv_pushrod';
  const isSohc = !isRadial && head.valvetrainArch === 'sohc';
  const isDohc = !isRadial && head.valvetrainArch === 'dohc';
  const isDohcDirectBucket = isDohc && dims.followerStyle === 'direct_bucket';

  const rCamBase = dims.camBaseCircleDiaMm * 0.5 * s;
  const camLobeLift = dims.camLobeLiftMm * s;
  const exCamLobeLift = (dims.exhaustCamLobeLiftMm ?? dims.camLobeLiftMm) * s;
  const maxCamLobeLift = Math.max(camLobeLift, exCamLobeLift);
  const rCamOuter = rCamBase + maxCamLobeLift;
  const rCrankSpr = dims.layout.crankSprocketDiaMm * 0.5 * s;
  const rCamSpr = dims.layout.camSprocketDiaMm * 0.5 * s;

  let ohvCamClearOfLinersMm = 999;
  let ohvCamInsideBlockValleyMarginMm = 999;
  if (isOhv) {
    if (params.layout === 'v_angle') {
      const halfVRad = ((Math.max(15, Math.min(180, params.bankAngleDeg || 90)) * 0.5) * Math.PI) / 180;
      const minValleyCamY = (head.cylOuterRScene + rCamOuter + 0.008) / Math.max(0.35, Math.sin(halfVRad));
      const yOhvCam = Math.max(rCrank * 1.62, (rCrankSpr + rCamSpr) * 1.18, minValleyCamY);
      ohvCamClearOfLinersMm = (yOhvCam * Math.sin(halfVRad) - head.cylOuterRScene - rCamOuter) / s;
      const cylInnerDeckY = deckDist * Math.cos(halfVRad) + head.cylOuterRScene * Math.sin(halfVRad);
      const ohvValleyDeckY = Math.min(
        cylInnerDeckY - 0.022,
        Math.max(yOhvCam + rCamOuter + 0.048, cylInnerDeckY * 0.9)
      );
      ohvCamInsideBlockValleyMarginMm = (ohvValleyDeckY - (yOhvCam + rCamOuter)) / s;
    } else {
      const zOhvCam = head.cylOuterRScene + rCamOuter + 0.012;
      ohvCamClearOfLinersMm = (zOhvCam - head.cylOuterRScene - rCamOuter) / s;
    }
  }

  const headCastingH = Math.max(0.05, dims.headHeightMm * s * 0.44);
  const chamberRecess = Math.max(0.007, Math.min(headCastingH * 0.28, dims.combustionChamberHeightMm * s * 0.6));
  const ySeatLocal = -headCastingH * 0.5 + chamberRecess;
  const headDist = deckDist + headCastingH * 0.5 + 0.002;
  const valveHalfRad =
    head.isDiesel || dims.valveIncludedAngleDeg <= 0.5
      ? 0
      : isOhv
        ? (Math.min(11, dims.valveIncludedAngleDeg * 0.5) * Math.PI) / 180
        : ((dims.valveIncludedAngleDeg * 0.5) * Math.PI) / 180;
  const valveLen = dims.valveLengthMm * s;
  const yTipLocal = ySeatLocal + valveLen * Math.cos(valveHalfRad);
  const zTipInAbs = head.zSeatInScene + valveLen * Math.sin(valveHalfRad);
  const zTipExAbs = head.zSeatExScene + valveLen * Math.sin(valveHalfRad);
  const zTipAbs = Math.max(zTipInAbs, zTipExAbs);
  const rRoller = dims.rollerFollowerDiaMm * 0.5 * s;
  const bucketH = Math.max(0.012, rCamBase * 0.56);
  const camZAbs = (dims.layout.camCenterSpacingMm > 0 ? dims.layout.camCenterSpacingMm : params.boreMm * 1.46) * 0.5 * s;
  const zGapFingerMin = Math.max(rRoller * 0.72, rBore * 0.14);
  const bucketCamAxisDist = valveLen + bucketH * 0.45 + rCamBase;
  const minDohcPlugCamZ = (head.isDiesel ? head.injectorBodyRScene : rBore * 0.095) + rCamOuter + 0.008;
  const zCamInAbs = Math.max(
    minDohcPlugCamZ,
    isDohcDirectBucket
      ? Math.max(rCamBase + 0.004, head.zSeatInScene + bucketCamAxisDist * Math.sin(valveHalfRad))
      : Math.max(zTipInAbs + zGapFingerMin, camZAbs)
  );
  const zCamExAbs = Math.max(
    minDohcPlugCamZ,
    isDohcDirectBucket
      ? Math.max(rCamBase + 0.004, head.zSeatExScene + bucketCamAxisDist * Math.sin(valveHalfRad))
      : Math.max(zTipExAbs + zGapFingerMin, camZAbs)
  );
  const fingerRatio = Math.max(1.15, Math.min(1.65, dims.rockerArmRatio));
  const rockerLCamIn = Math.min(rBore * 0.55, Math.max(rRoller * 0.9, (zCamInAbs - zTipInAbs) / Math.max(0.25, fingerRatio - 1)));
  const rockerLCamEx = Math.min(rBore * 0.55, Math.max(rRoller * 0.9, (zCamExAbs - zTipExAbs) / Math.max(0.25, fingerRatio - 1)));
  const zPivotAbs = Math.max(zCamInAbs + rockerLCamIn, zCamExAbs + rockerLCamEx);
  const zHeadDohcEdge = Math.max(
    isDohcDirectBucket ? Math.max(zCamInAbs, zCamExAbs) + Math.max(rBore * 0.25, rBore * 0.14) : zPivotAbs + rBore * 0.18,
    (Math.max(zCamInAbs, zCamExAbs) + rCamOuter + 0.012) / 0.92
  );
  const headHalfW = isRadial
    ? rBore * 1.18
    : isOhv
      ? Math.max(rBore * 0.94, zTipAbs + rBore * 0.28)
      : isSohc
        ? Math.max(rBore * 1.04, zTipAbs + rBore * 0.24)
        : Math.max(rBore * 1.08, zHeadDohcEdge);

  const rCrankPin = Math.min(rCrank * 0.55, dims.crankPinDiaMm * 0.5 * s);
  const rCrankSweep = Math.max(rCrank + Math.max(rCrankPin * 1.5, rCrank * 0.4), rCrank * 1.56);
  const isVOrBoxer = params.layout === 'v_angle' || params.layout === 'boxer';
  const crankcaseHalfW = Math.max(rBore * (isVOrBoxer ? 1.34 : 1.2), rCrankSweep + 0.032);
  const crankInsideCrankcaseMarginMm = isRadial ? 999 : (crankcaseHalfW - rCrankSweep) / s;

  const yCamLocalDohc = isDohcDirectBucket
    ? ySeatLocal + bucketCamAxisDist * Math.cos(valveHalfRad)
    : yTipLocal + rRoller + rCamBase;
  const coverBaseHeadY = headCastingH * 0.46;
  const coverHeightDohc = Math.max(0.056, yCamLocalDohc - coverBaseHeadY + rCamOuter + 0.028);
  const dohcCamRoofMarginMm = isDohc
    ? (coverHeightDohc - (yCamLocalDohc - coverBaseHeadY + rCamOuter)) / s
    : 999;

  const dohcHw = Math.max(
    rBore * 1.16,
    headHalfW * 0.98,
    (Math.max(zCamInAbs, zCamExAbs) + rCamOuter + 0.018) / 0.94
  );
  const dohcInnerShoulder = Math.max(
    head.isDiesel ? head.injectorBodyRScene + 0.002 : rBore * 0.095,
    Math.min(Math.max(rBore * 0.28, dohcHw * 0.28), Math.min(zCamInAbs, zCamExAbs) - rCamOuter - 0.012)
  );
  const dohcCamInsideCoverMarginMm = isDohc
    ? Math.min(
        dohcHw * 0.94 - (Math.max(zCamInAbs, zCamExAbs) + rCamOuter),
        Math.min(zCamInAbs, zCamExAbs) - rCamOuter - dohcInnerShoulder
      ) / s
    : 999;

  let vHeadInnerClearanceMm = 999;
  let vPlenumClearanceMm = 999;
  if (params.layout === 'v_angle') {
    const halfRad = ((Math.max(15, Math.min(180, params.bankAngleDeg || 90)) * 0.5) * Math.PI) / 180;
    const uy = Math.cos(halfRad);
    const uz = Math.sin(halfRad);
    const wz = uy;
    const headInnerZ0 = -(headDist - headCastingH * 0.5) * uz + headHalfW * wz;
    vHeadInnerClearanceMm = (-headInnerZ0 * 2) / s;
    const activeCam = isOhv
      ? headDist + yTipLocal
      : isSohc
        ? headDist + yTipLocal - (rRoller + rCamBase)
        : headDist + yCamLocalDohc;
    const vPlenumY = Math.max(
      headDist + rBore * 0.65,
      activeCam * uy + rBore * 0.28
    );
    const bankCamTopY = (activeCam + rBore * 0.4) * uy - headHalfW * uz;
    vPlenumClearanceMm = Math.min((-headInnerZ0 * 2) / s, (vPlenumY - bankCamTopY + 0.05) / s);
  }

  const allCylindersFireAtTdc = maxTdcPhaseErrorDeg < 0.05;
  const pistonBottomInsideLinerAtBdc = bdcLinerMarginMm >= 0;
  const allClear =
    allCylindersFireAtTdc &&
    pistonBottomInsideLinerAtBdc &&
    ohvCamClearOfLinersMm >= 2.0 &&
    ohvCamInsideBlockValleyMarginMm >= 5.0 &&
    dohcCamInsideCoverMarginMm >= 1.2 &&
    dohcCamRoofMarginMm >= 2.0 &&
    crankInsideCrankcaseMarginMm >= 2.0 &&
    vHeadInnerClearanceMm >= 0;

  return {
    allCylindersFireAtTdc,
    maxTdcPhaseErrorDeg,
    pistonBottomInsideLinerAtBdc,
    bdcLinerMarginMm,
    ohvCamClearOfLinersMm,
    ohvCamInsideBlockValleyMarginMm,
    dohcCamInsideCoverMarginMm,
    dohcCamRoofMarginMm,
    crankInsideCrankcaseMarginMm,
    vPlenumClearanceMm,
    vHeadInnerClearanceMm,
    allClear,
  };
}
