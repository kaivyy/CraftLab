import type { ResultProvenance, VerificationStatus } from './engineering';

export type MaterialCategory =
  | 'aluminum_alloy'
  | 'steel_alloy'
  | 'titanium_alloy'
  | 'carbon_fiber_composite'
  | 'fiberglass_composite'
  | 'pla'
  | 'petg'
  | 'abs'
  | 'nylon'
  | 'foam'
  | 'wood'
  | 'other';

export const MATERIAL_CATEGORY_LABELS: Record<MaterialCategory, string> = {
  aluminum_alloy: 'Aluminum Alloys',
  steel_alloy: 'Steel Alloys',
  titanium_alloy: 'Titanium Alloys',
  carbon_fiber_composite: 'Carbon Fiber Composites',
  fiberglass_composite: 'Fiberglass Composites',
  pla: 'PLA',
  petg: 'PETG',
  abs: 'ABS',
  nylon: 'Nylon',
  foam: 'Foam Materials',
  wood: 'Wood',
  other: 'Other Engineering Materials',
};

export interface MaterialPropertyRecord {
  value: number;
  unit: string;
  source: string;
  verificationStatus: VerificationStatus;
  provenance: ResultProvenance;
  notes?: string;
}

export interface EngineeringMaterial {
  id: string;
  name: string;
  grade: string;
  category: MaterialCategory;
  isCustom: boolean;
  processNote: string;
  properties: {
    densityKgM3: MaterialPropertyRecord;
    youngsModulusGPa: MaterialPropertyRecord;
    tensileStrengthMPa: MaterialPropertyRecord;
    yieldStrengthMPa?: MaterialPropertyRecord;
    compressiveStrengthMPa: MaterialPropertyRecord;
    thermalConductivityWmK: MaterialPropertyRecord;
    specificHeatJkgK: MaterialPropertyRecord;
    thermalExpansionUmMK: MaterialPropertyRecord;
  };
}
