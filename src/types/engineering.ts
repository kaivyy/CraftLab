export type ResultProvenance =
  | 'theoretical'
  | 'empirical'
  | 'manufacturer_spec'
  | 'experimental'
  | 'numerical_simulation'
  | 'verified_engineering';

export const PROVENANCE_LABELS: Record<ResultProvenance, string> = {
  theoretical: 'Theoretical Calculation',
  empirical: 'Empirical Estimate',
  manufacturer_spec: 'Manufacturer Specification',
  experimental: 'Experimental Measurement',
  numerical_simulation: 'Numerical Simulation',
  verified_engineering: 'Verified Engineering Result',
};

export type VerificationStatus = 'verified' | 'preliminary' | 'user_defined' | 'unverified';

export type DimensionKey =
  | 'length'
  | 'area'
  | 'volume'
  | 'mass'
  | 'time'
  | 'force'
  | 'pressure'
  | 'energy'
  | 'power'
  | 'temperature'
  | 'temperature_delta'
  | 'voltage'
  | 'current'
  | 'charge'
  | 'resistance'
  | 'velocity'
  | 'acceleration'
  | 'angle'
  | 'angular_velocity'
  | 'density'
  | 'viscosity_dynamic'
  | 'mass_flow'
  | 'volumetric_flow'
  | 'torque'
  | 'momentum'
  | 'specific_heat'
  | 'thermal_conductivity'
  | 'thermal_expansion'
  | 'molar_mass'
  | 'concentration'
  | 'wing_loading'
  | 'dimensionless';

export interface UnitDefinition {
  id: string;
  symbol: string;
  name: string;
  dimension: DimensionKey;
  /** Multiply value by toSI to convert to SI base unit (linear units). */
  toSI: number;
  /** Optional nonlinear conversion to SI (e.g., Celsius/Fahrenheit to Kelvin). */
  convertToSI?: (value: number) => number;
  /** Optional nonlinear conversion from SI. */
  convertFromSI?: (siValue: number) => number;
}

export interface ScientificConstant {
  id: string;
  symbol: string;
  name: string;
  value: number;
  unit: string;
  dimension: DimensionKey;
  uncertainty?: string;
  source: string;
  provenance: ResultProvenance;
}

export type ScientificDomain =
  | 'mathematics'
  | 'classical_physics'
  | 'mechanics'
  | 'fluid_mechanics'
  | 'aerodynamics'
  | 'thermodynamics'
  | 'heat_transfer'
  | 'electrical_engineering'
  | 'chemistry'
  | 'material_science'
  | 'structural_engineering'
  | 'numerical_methods'
  | 'biomimetics';

export const SCIENTIFIC_DOMAIN_LABELS: Record<ScientificDomain, string> = {
  mathematics: 'Mathematics',
  classical_physics: 'Classical Physics',
  mechanics: 'Mechanics',
  fluid_mechanics: 'Fluid Mechanics',
  aerodynamics: 'Aerodynamics',
  thermodynamics: 'Thermodynamics',
  heat_transfer: 'Heat Transfer',
  electrical_engineering: 'Electrical Engineering',
  chemistry: 'Chemistry',
  material_science: 'Material Science',
  structural_engineering: 'Structural Engineering',
  numerical_methods: 'Numerical Methods',
  biomimetics: 'Biomimetics',
};

export interface FormulaVariable {
  key: string;
  symbol: string;
  name: string;
  dimension: DimensionKey;
  siUnit: string;
  defaultUnit: string;
  defaultValue?: number;
  min?: number;
  max?: number;
  description: string;
}

export interface FormulaTestCase {
  name: string;
  inputsSI: Record<string, number>;
  expectedSI: number;
  tolerance: number;
}

export interface FormulaEvaluationResult {
  valueSI: number;
  displayValue: number;
  displayUnit: string;
  siUnit: string;
  provenance: ResultProvenance;
  warnings: string[];
  formatted: string;
}

export interface FormulaDefinition {
  id: string;
  name: string;
  domain: ScientificDomain;
  expression: string;
  description: string;
  inputs: FormulaVariable[];
  output: {
    symbol: string;
    name: string;
    dimension: DimensionKey;
    siUnit: string;
    defaultUnit: string;
  };
  constantsUsed: string[];
  validityConditions: string[];
  assumptions: string[];
  reference: string;
  provenance: ResultProvenance;
  verificationStatus: VerificationStatus;
  evaluateSI: (inputsSI: Record<string, number>) => number;
  testCases: FormulaTestCase[];
}

export interface EngineeringValue {
  valueSI: number;
  unit: string;
  provenance: ResultProvenance;
  source?: string;
  assumptions?: string[];
}

export interface CalculationHistoryEntry {
  id: string;
  timestamp: string;
  formulaId: string;
  formulaName: string;
  inputs: Record<string, { value: number; unit: string }>;
  resultValue: number;
  resultUnit: string;
  provenance: ResultProvenance;
  projectId?: string;
}
