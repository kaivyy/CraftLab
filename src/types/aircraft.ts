import type { ResultProvenance, VerificationStatus } from './engineering';

export type ParametricEditMode = 'independent' | 'proportional' | 'constrained';

export interface AircraftGeometryParams {
  /** All primary linear dimensions stored in mm for RC CAD ergonomics; converted to SI (m) in calculations */
  wingspanMm: number;
  overallLengthMm: number;
  fuselageWidthMm: number;
  fuselageHeightMm: number;
  wingRootChordMm: number;
  wingTipChordMm: number;
  wingSweepDeg: number;
  wingDihedralDeg: number;
  wingThicknessRatio: number;
  wingXPositionMm: number;
  hStabSpanMm: number;
  hStabRootChordMm: number;
  hStabTipChordMm: number;
  hStabSweepDeg: number;
  vStabHeightMm: number;
  vStabRootChordMm: number;
  vStabTipChordMm: number;
  vStabCantDeg: number;
  noseLengthMm: number;
  canopyLengthMm: number;
  canopyHeightMm: number;
  intakeWidthMm: number;
  intakeHeightMm: number;
  intakeLengthMm: number;
  engineSpacingMm: number;
  nozzleLengthMm: number;
  editMode: ParametricEditMode;
  symmetryLocked: boolean;
  /** Independent right-wing span offset in mm when symmetryLocked is false */
  rightWingSpanOffsetMm: number;
  /** Independent right-wing dihedral offset in deg when symmetryLocked is false */
  rightWingDihedralOffsetDeg: number;
}

export type AircraftPartId =
  | 'fuselage'
  | 'nose_cone'
  | 'canopy'
  | 'wing_left'
  | 'wing_right'
  | 'hstab_left'
  | 'hstab_right'
  | 'vstab_left'
  | 'vstab_right'
  | 'intake_left'
  | 'intake_right'
  | 'engine_left'
  | 'engine_right'
  | 'exhaust_left'
  | 'exhaust_right'
  | 'fuel_tank_main'
  | 'fuel_tank_aux'
  | 'avionics_bay'
  | 'landing_gear_nose'
  | 'landing_gear_left'
  | 'landing_gear_right';

export interface MassComponentItem {
  id: string;
  name: string;
  category:
    | 'airframe'
    | 'propulsion'
    | 'fuel'
    | 'battery'
    | 'avionics'
    | 'servos'
    | 'landing_gear'
    | 'payload';
  massGrams: number;
  /** Coordinate convention: X=Longitudinal (nose=0 to tail=+L), Y=Vertical, Z=Lateral (centerline=0) */
  xMm: number;
  yMm: number;
  zMm: number;
  referenceSource: string;
  measurementStatus: VerificationStatus;
  provenance: ResultProvenance;
  linkedPartId?: AircraftPartId;
}

export type PropulsionSystemType = 'micro_turbojet' | 'edf';

export interface PropulsionUnitSpec {
  id: string;
  type: PropulsionSystemType;
  manufacturer: string;
  model: string;
  quantity: number;
  unitMassGrams: number;
  ratedThrustNewtons: number;
  maxRpm?: number;
  /** Turbojet only: manufacturer published fuel burn at max rated thrust (mL/min) */
  fuelConsumptionMlPerMin?: number;
  /** EDF only: nominal voltage and max continuous current */
  nominalVoltageV?: number;
  maxCurrentA?: number;
  envelopeDiameterMm: number;
  envelopeLengthMm: number;
  intakeClearanceMm: number;
  exhaustClearanceMm: number;
  mountingSpanMm: number;
  electricalRequirementNote: string;
  operatingLimitsNote: string;
  datasheetReference: string;
  provenance: ResultProvenance;
}

export interface FuelTankPlacement {
  id: string;
  name: string;
  nominalCapacityMl: number;
  dryMassGrams: number;
  fluidDensityKgM3: number;
  fillFraction: number;
  xMm: number;
  yMm: number;
  zMm: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  manufacturerRef: string;
  provenance: ResultProvenance;
}

export type ElectricalComponentKind =
  | 'battery'
  | 'flight_controller'
  | 'receiver'
  | 'servo'
  | 'voltage_regulator'
  | 'power_distribution'
  | 'telemetry'
  | 'sensor'
  | 'esc'
  | 'auxiliary';

export interface ElectricalComponentSpec {
  id: string;
  name: string;
  kind: ElectricalComponentKind;
  manufacturer: string;
  model: string;
  minVoltageV: number;
  maxVoltageV: number;
  nominalVoltageV: number;
  continuousCurrentA: number;
  peakCurrentA: number;
  /** Battery capacity in mAh if kind === 'battery' */
  capacityMah?: number;
  massGrams: number;
  datasheetUrl: string;
  provenance: ResultProvenance;
}

export interface ElectricalConnection {
  id: string;
  fromId: string;
  toId: string;
  busLabel: string;
  busVoltageV: number;
}

export interface StructuralLoadCase {
  id: string;
  name: string;
  loadFactorG: number;
  materialId: string;
  sparWidthMm: number;
  sparHeightMm: number;
  sparWallThicknessMm: number;
  spanFractionLoadCenter: number;
}

export interface SymmetryCheckItem {
  pairName: string;
  leftPartId: AircraftPartId;
  rightPartId: AircraftPartId;
  vertexCountMatch: boolean;
  maxDeviationMm: number;
  rmsDeviationMm: number;
  toleranceMm: number;
  passed: boolean;
}

export interface SymmetryValidationReport {
  checkedAt: string;
  coordinateConvention: string;
  centerlineAxis: string;
  toleranceMm: number;
  overallPassed: boolean;
  maxOverallDeviationMm: number;
  pairs: SymmetryCheckItem[];
}

export interface AircraftDesignState {
  geometry: AircraftGeometryParams;
  massItems: MassComponentItem[];
  cgReferenceRegionMm: {
    forwardLimitXMm: number;
    aftLimitXMm: number;
    sourceNote: string;
  };
  propulsion: PropulsionUnitSpec;
  comparisonPropulsion: PropulsionUnitSpec;
  fuelTanks: FuelTankPlacement[];
  electricalComponents: ElectricalComponentSpec[];
  electricalConnections: ElectricalConnection[];
  structuralLoadCase: StructuralLoadCase;
  aeroTestConditions: {
    airspeedMs: number;
    altitudeM: number;
    angleOfAttackDeg: number;
    clEstimate: number;
    cd0Estimate: number;
    oswaldEfficiency: number;
  };
}
