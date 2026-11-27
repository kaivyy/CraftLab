export type CamUnitSystem = 'metric' | 'imperial';

export type CamMotionLawId =
  | 'cycloidal'
  | 'shm'
  | 'modified_sine'
  | 'polynomial_345'
  | 'polynomial_4567'
  | 'automotive_poly'
  | 'custom_spline';

export type CamFollowerType =
  | 'flat_tappet'
  | 'roller_follower'
  | 'mushroom_tappet'
  | 'finger_follower'
  | 'rocker_arm';

export type CamEngineConfigId =
  | 'single_1'
  | 'inline_2'
  | 'inline_4'
  | 'inline_6'
  | 'v_twin'
  | 'v4'
  | 'v6'
  | 'v8'
  | 'v10'
  | 'v12'
  | 'boxer_4'
  | 'boxer_6';

export type CamValvetrainArch = 'sohc' | 'dohc' | 'ohv';

export type CamMaterialId =
  | 'chilled_cast_iron'
  | 'ductile_iron'
  | 'sae_4140_nitrided'
  | 'billet_8620_carburized';

export type CamOilGradeId = '0w20' | '5w30' | '10w40' | '15w50_racing';

export type CamFuelTypeId = 'pump_98' | 'e85' | 'methanol_drag' | 'nitromethane' | 'diesel_cetane51';

export interface CustomSplineControlPoint {
  u: number;
  liftFrac: number;
}

export interface CamshaftDesignParams {
  presetId: string;
  targetEnginePresetId: string;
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
  intakeValvesPerCyl?: 1 | 2;
  exhaustValvesPerCyl?: 1 | 2;
  valveIncludedAngleDeg?: number;
  designRpm: number;

  // Camshaft shaft & lobe geometry (mm / cam deg)
  shaftDiameterMm: number;
  shaftCoreBoreMm: number;
  journalDiameterMm: number;
  journalWidthMm: number;
  baseCircleDiameterMm: number;
  intakeCamLiftMm: number;
  exhaustCamLiftMm: number;
  noseRadiusTargetMm: number;
  lobeWidthMm: number;
  lobeSpacingMm: number;
  lobeAngularTrimDegCam: number;

  // Timing parameters (crank degCA vs cam degCam kept distinct)
  lobeSeparationAngleDegCam: number;
  intakeCenterlineDegCA: number;
  intakeDurationAtCheckDegCA: number;
  exhaustDurationAtCheckDegCA: number;
  checkingLiftMm: number;
  valveLashMm: number;
  exhaustValveLashMm?: number;
  closingDurationRatio?: number;
  rockerArmRatio: number;

  // Motion law & follower geometry
  motionLaw: CamMotionLawId;
  followerType: CamFollowerType;
  rollerRadiusMm: number;
  tappetFaceDiameterMm: number;
  fingerPivotLengthMm: number;
  followerOffsetMm: number;
  customSplinePoints: CustomSplineControlPoint[];

  // Valvetrain dynamics, tribology & combustion chemistry
  effectiveValvetrainMassG: number;
  springSeatForceN: number;
  springRateNPerMm: number;
  springCoilBindClearanceMm: number;
  springInstalledHeightMm?: number;
  springSolidHeightMm?: number;
  springFreeLengthMm?: number;
  springWireDiameterMm?: number;
  springMeanCoilDiaMm?: number;
  springActiveCoils?: number;
  camMaterialId: CamMaterialId;
  oilGrade: CamOilGradeId;
  zddpPpm: number;
  fuelType: CamFuelTypeId;
}

export interface CamProfileSample {
  /** Lobe-local camshaft angle [-180..+180 degCam] where 0 is nose peak. */
  camAngleDeg: number;
  /** Corresponding 4-stroke crankshaft offset [-360..+360 degCA]. */
  crankAngleDeg: number;
  camLiftMm: number;
  valveLiftMm: number;
  camVelMmPerRad: number;
  camVelMmPerDeg: number;
  valveVelMs: number;
  camAccelMmPerRad2: number;
  valveAccelMs2: number;
  valveAccelG: number;
  camJerkMmPerRad3: number;
  valveJerkMs3: number;
  /** Numerical central-difference velocity & acceleration verification (mm/rad, mm/rad^2). */
  numVelMmPerRad: number;
  numAccelMmPerRad2: number;
  pressureAngleDeg: number;
  pitchCurvatureRadiusMm: number;
  camCurvatureRadiusMm: number;
  /** Exact conjugate cam profile Cartesian coordinate (mm) relative to shaft center. */
  camXMm: number;
  camYMm: number;
  springForceN: number;
  inertiaForceN: number;
  contactForceN: number;
  hertzStressMPa: number;
}

export interface CamCyclePoint720 {
  crankAngleDeg: number;
  camAngleDeg: number;
  intakeValveLiftMm: number;
  exhaustValveLiftMm: number;
  intakeCamLiftMm: number;
  exhaustCamLiftMm: number;
  intakeVelMmPerDeg: number;
  exhaustVelMmPerDeg: number;
  intakeAccelMs2: number;
  exhaustAccelMs2: number;
  intakeJerkMs3: number;
  exhaustJerkMs3: number;
  pistonDepthFromTdcMm: number;
  intakePtvClearanceMm: number;
  exhaustPtvClearanceMm: number;
}

export interface CamTimingCard {
  /** Camshaft Lobe Separation Angle in CAMSHAFT degrees (degCam). */
  lsaDegCam: number;
  /** Lobe Center Angle in CRANKSHAFT degrees (2 * LSA). */
  lobeCenterAngleDegCA: number;
  /** Intake Centerline ATDC in CRANKSHAFT degrees (degCA). */
  iclDegCA: number;
  /** Exhaust Centerline BTDC in CRANKSHAFT degrees (degCA). */
  eclDegCA: number;
  /** Positive = ground advance (degCA). */
  camAdvanceDegCA: number;
  /** Valve opening/closing at checking lift (degCA relative to TDC/BDC). */
  ivoAtCheckDegCA: number;
  ivcAtCheckDegCA: number;
  evoAtCheckDegCA: number;
  evcAtCheckDegCA: number;
  overlapAtCheckDegCA: number;
  intakeSeatDurationDegCA: number;
  exhaustSeatDurationDegCA: number;
  intakeSeatDurationDegCam: number;
  exhaustSeatDurationDegCam: number;
  overlapSeatDegCA: number;
  dynamicCompressionRatio: number;
  intakePeakValveLiftMm: number;
  exhaustPeakValveLiftMm: number;
}

export type CamDangerFlagId =
  | 'invalid_input'
  | 'undercut'
  | 'valve_float'
  | 'hertz_scuffing'
  | 'pressure_angle'
  | 'coil_bind'
  | 'torsional_twist'
  | 'ptv_overlap_risk'
  | 'ehl_starvation'
  | 'shaft_wall_thin';

export interface CamDangerItem {
  id: CamDangerFlagId;
  severity: 'warning' | 'danger';
  title: string;
  measuredText: string;
  limitText: string;
  formulaRef: string;
  remedy: string;
}

export interface CamDangerReport {
  severity: 'safe' | 'warning' | 'danger';
  dangerCount: number;
  warningCount: number;
  hasValveFloat: boolean;
  hasUndercut: boolean;
  hasHertzDanger: boolean;
  hasCoilBind: boolean;
  hasPressureAngleDanger: boolean;
  flags: CamDangerItem[];
}

export interface CamRegrindSample {
  camAngleDeg: number;
  crankAngleDeg: number;
  customRadiusMm: number;
  oemRadiusMm: number;
  deltaRadiusMm: number;
  camLiftMm: number;
  curvatureRadiusMm: number;
  pressureAngleDeg: number;
  status: 'grind' | 'weld_needed' | 'danger';
}

export interface CamRegrindReport {
  canRegrindWithoutWeld: boolean;
  maxGrindRemovalMm: number;
  maxWeldUpNeededMm: number;
  recommendedBaseCircleDropMm: number;
  samples: CamRegrindSample[];
}

export interface CamDynamicsSummary {
  maxIntakeVelMmPerDeg: number;
  maxIntakeValveVelMs: number;
  maxIntakeValveAccelG: number;
  maxIntakeNegAccelG: number;
  maxIntakeJerkMs3: number;
  maxExhaustVelMmPerDeg: number;
  maxExhaustValveAccelG: number;
  maxPressureAngleDeg: number;
  minCamCurvatureRadiusMm: number;
  minPitchCurvatureRadiusMm: number;
  minFlatTappetRadiusMm: number;
  requiredTappetFaceDiaMm: number;
  peakHertzStressMPa: number;
  allowableHertzStressMPa: number;
  contactStressRatio: number;
  predictedValveFloatRpm: number;
  quasiStaticFloatRpm: number;
  floatModelType: 'quasi_static_force_balance';
  floatModelAssumptions: string[];
  springSurgeNaturalHz: number;
  springSurgeHarmonicOrder: number;
  springSurgeMassSource: 'wire_geometry' | 'empirical_estimate';
  springGeometryStatus: 'Evaluated' | 'Not Evaluated';
  springOpenHeightMm: number | null;
  springCoilBindClearanceMm: number | null;
  springPreloadCompressionMm: number | null;
  minSpringForceMarginN: number;
  ehlFilmThicknessUm: number;
  zddpRequiredPpm: number;
  taylorMachIndex: number;
  intakeMeanCurtainAreaMm2: number;
  specificTimeAreaDegMm: number;
  estimatedPowerbandMinRpm: number;
  estimatedPowerbandMaxRpm: number;
  hasAccelerationDiscontinuity: boolean;
  maxDiffVelErrorPct: number;
  undercutDetected: boolean;
  peakCamTorqueNm: number;
  shaftPolarMomentMm4: number;
  shaftTwistDeg: number;
  shaftWallThicknessMm: number;
  hollowWeightSavingsPct: number;
  minIntakePtvMm: number;
  minExhaustPtvMm: number;
  minIntakePtvCrankDeg: number;
  minExhaustPtvCrankDeg: number;
  requiredIntakePocketMm: number;
  requiredExhaustPocketMm: number;
}

export type ValveTimingDetectionMode = 'seat' | 'checking_height' | 'custom_threshold';

export type ValveTimingValidationStatus = 'Valid' | 'Warning' | 'Not Evaluated' | 'Invalid Input';

export type FourStrokeName = 'Intake' | 'Compression' | 'Power' | 'Exhaust';

export type ValveMechanicalState = 'Closed' | 'Opening Ramp' | 'Open' | 'Closing Ramp';

export interface ValveTimingOptions {
  detectionMode?: ValveTimingDetectionMode;
  customThresholdMm?: number;
}

export interface ValveEventDetail {
  id: 'IVO' | 'IVC' | 'EVO' | 'EVC';
  available: boolean;
  crankAngleDeg: number | null;
  camAngleDeg: number | null;
  referencePoint: 'TDC_OVERLAP' | 'BDC_INTAKE' | 'TDC_COMBUSTION' | 'BDC_POWER';
  relativeDegCA: number | null;
  relativeLabel: string;
  thresholdMm: number;
  detectionMode: ValveTimingDetectionMode;
  crossingCount: number;
  method: string;
}

export interface ValveCenterlineResult {
  available: boolean;
  iclDegCA: number | null;
  eclDegCA: number | null;
  iclCycleCrankDeg: number | null;
  eclCycleCrankDeg: number | null;
  lsaDegCam: number | null;
  method: string;
  isIntakeAsymmetric: boolean;
  isExhaustAsymmetric: boolean;
  intakeAsymmetryDegCA: number;
  exhaustAsymmetryDegCA: number;
}

export interface ValveOverlapResult {
  available: boolean;
  hasOverlap: boolean;
  overlapDegCA: number;
  startCrankAngleDeg: number | null;
  endCrankAngleDeg: number | null;
  separationGapDegCA: number;
  thresholdMm: number;
  detectionMode: ValveTimingDetectionMode;
  explanation: string;
}

export interface ValveTimingSnapshot {
  events: {
    ivo: ValveEventDetail;
    ivc: ValveEventDetail;
    evo: ValveEventDetail;
    evc: ValveEventDetail;
  };
  intakeDurationDegCA: number | null;
  intakeDurationDegCam: number | null;
  exhaustDurationDegCA: number | null;
  exhaustDurationDegCam: number | null;
  overlap: ValveOverlapResult;
  centerlines: ValveCenterlineResult;
  intakePeakLiftMm: number;
  intakePeakCrankAngleDeg: number | null;
  exhaustPeakLiftMm: number;
  exhaustPeakCrankAngleDeg: number | null;
}

export interface ValveTimingPhaseComparison {
  phaseShiftDegCam: number;
  phaseShiftDegCA: number;
  installedAdvanceDegCam: number;
  installedAdvanceDegCA: number;
  direction: 'Straight-Up' | 'Advanced' | 'Retarded';
  baseline: ValveTimingSnapshot;
  adjusted: ValveTimingSnapshot;
  baselineDcr: number;
  adjustedDcr: number;
  lobeShapePreserved: boolean;
}

export interface ValveTimingPointInspection {
  crankAngleDeg: number;
  camAngleDeg: number;
  stroke: FourStrokeName;
  intakeValveLiftMm: number;
  exhaustValveLiftMm: number;
  intakeCamLiftMm: number;
  exhaustCamLiftMm: number;
  intakeState: ValveMechanicalState;
  exhaustState: ValveMechanicalState;
  isOverlapNow: boolean;
  activeThresholdMm: number;
}

export interface ValveTimingValidationIssue {
  code: string;
  status: ValveTimingValidationStatus;
  message: string;
}

export interface ValveTimingAnalysis {
  convention: {
    crankCycleDeg: 720;
    camCycleDeg: 360;
    tdcOverlapDegCA: 0;
    bdcIntakeDegCA: 180;
    tdcCombustionDegCA: 360;
    bdcPowerDegCA: 540;
  };
  detectionMode: ValveTimingDetectionMode;
  thresholdMm: number;
  validationStatus: ValveTimingValidationStatus;
  issues: ValveTimingValidationIssue[];
  snapshot: ValveTimingSnapshot;
  phaseComparison: ValveTimingPhaseComparison;
}

export interface CamshaftInputValidationIssue {
  field: string;
  code: string;
  message: string;
}

export interface CamshaftInputValidationResult {
  valid: boolean;
  issues: CamshaftInputValidationIssue[];
}

export interface CamshaftAnalysisResult {
  timingCard: CamTimingCard;
  intakeProfile: CamProfileSample[];
  exhaustProfile: CamProfileSample[];
  cycleSeries720: CamCyclePoint720[];
  dynamics: CamDynamicsSummary;
  dangers: CamDangerReport;
  valveTiming: ValveTimingAnalysis;
  inputValidation?: CamshaftInputValidationResult;
}

export interface CamLobePlacement {
  id: string;
  cylinderIndex: number;
  bankIndex: number;
  kind: 'intake' | 'exhaust';
  axialXMm: number;
  camPhaseDeg: number;
  /** Radial angle (degCam from +Y toward +Z) where the follower contacts this lobe nose at peak lift. */
  contactAngleDeg: number;
  crankFiringDeg: number;
}

export type CamValvetrainRockerStyle =
  | 'direct_bucket'
  | 'finger_follower'
  | 'seesaw_rocker'
  | 'forked_y_rocker'
  | 'ohv_pushrod_rocker';

export interface CamHeadGeometrySpec {
  springRestHeightMm: number;
  springSolidHeightMm: number;
  springCoilRadiusMm: number;
  springWireRadiusMm: number;
  springActiveCoils: number;
  springMinScaleRatio: number;
  springUsesExplicitWireGeometry: boolean;
  retainerRadiusMm: number;
  valveStemLengthMm: number;
  /** Vertical drop (mm) from rocker/finger pivot (or -rBase for direct bucket) to closed valve stem tip. */
  valveTipDropBelowPivotMm: number;
  intakePairHalfXMm: number;
  exhaustPairHalfXMm: number;
  intakeHeadCenterXMm: number;
  exhaustHeadCenterXMm: number;
  intakeHeadCenterZMm: number;
  exhaustHeadCenterZMm: number;
  intakeCamCenterZMm: number;
  exhaustCamCenterZMm: number;
  intakeCamLeverMm: number;
  intakeValveLeverMm: number;
  exhaustCamLeverMm: number;
  exhaustValveLeverMm: number;
  /** True when DOHC rocker arms reach inward from outboard cams toward valves. */
  rockerReachesInward: boolean;
  closedValveBridgeMm: number;
}

export interface CamValvetrainBlueprint {
  archLabel: string;
  chamberGeometry: 'pentroof' | 'semi_hemi' | 'wedge_ohv' | 'flat_diesel';
  valvesPerCylinder: number;
  intakeValvesPerCyl: 1 | 2;
  exhaustValvesPerCyl: 1 | 2;
  valveIncludedAngleDeg: number;
  intakeValveTiltDeg: number;
  exhaustValveTiltDeg: number;
  rockerStyle: CamValvetrainRockerStyle;
  intakeHasForkedRocker: boolean;
  exhaustHasForkedRocker: boolean;
  hasPushrod: boolean;
  hasHydraulicLashAdjuster: boolean;
  camToValveDirection: 'downward_ohc' | 'upward_ohv_pushrod';
  intakeCamContactAngleDeg: number;
  exhaustCamContactAngleDeg: number;
  headGeometry: CamHeadGeometrySpec;
}

export interface CamshaftShaftSpec {
  id: string;
  label: string;
  bankIndex: number;
  role: 'combined' | 'intake' | 'exhaust';
  positionOffsetMm: [number, number, number];
  bankAngleRad: number;
  lengthMm: number;
  xStartMm: number;
  xEndMm: number;
  lobes: CamLobePlacement[];
  journalsXMm: number[];
}

export interface CamshaftAssemblySpec {
  shafts: CamshaftShaftSpec[];
  firingOrder: string;
  totalCamshaftCount: number;
  totalLobeCount: number;
  maxShaftLengthMm: number;
  valvetrainBlueprint: CamValvetrainBlueprint;
}
