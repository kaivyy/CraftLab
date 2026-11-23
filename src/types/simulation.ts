import type { ResultProvenance } from './engineering';

export type SimulationCategory =
  | 'geometry_validation'
  | 'parametric_sensitivity'
  | 'mass_distribution'
  | 'cg_scenarios'
  | 'electrical_load'
  | 'thermal_analysis'
  | 'preliminary_aero'
  | 'component_interference'
  | 'structural_estimation';

export const SIMULATION_CATEGORY_LABELS: Record<SimulationCategory, string> = {
  geometry_validation: 'Geometry Validation',
  parametric_sensitivity: 'Parametric Sensitivity',
  mass_distribution: 'Mass Distribution',
  cg_scenarios: 'Center of Gravity Scenarios',
  electrical_load: 'Electrical Load Scenarios',
  thermal_analysis: 'Thermal Analysis',
  preliminary_aero: 'Preliminary Aerodynamic Analysis',
  component_interference: 'Component Interference',
  structural_estimation: 'Structural Estimation',
};

export interface SimulationDataPoint {
  x: number;
  y: number;
  y2?: number;
  label?: string;
}

export interface SimulationResult {
  id: string;
  category: SimulationCategory;
  title: string;
  executedAt: string;
  durationMs: number;
  status: 'idle' | 'running' | 'completed' | 'failed';
  provenance: ResultProvenance;
  method: string;
  inputsSummary: Record<string, string>;
  assumptions: string[];
  limitations: string[];
  metrics: Array<{
    label: string;
    value: string;
    unit: string;
    status?: 'ok' | 'warning' | 'error';
  }>;
  series?: {
    xLabel: string;
    yLabel: string;
    y2Label?: string;
    chartQuestion: string;
    points: SimulationDataPoint[];
  };
  errorMessage?: string;
}

export interface ExternalSolverAdapterSpec {
  id: string;
  name: string;
  domain: string;
  status: 'not_connected';
  supportedFormats: string[];
  description: string;
  endpointConfigHint: string;
}
