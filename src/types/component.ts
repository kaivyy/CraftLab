import type { ResultProvenance } from './engineering';

export type ComponentCategory =
  | 'propulsion'
  | 'avionics'
  | 'actuators'
  | 'power'
  | 'structure'
  | 'fuel_storage'
  | 'landing_gear'
  | 'mechanical';

export const COMPONENT_CATEGORY_LABELS: Record<ComponentCategory, string> = {
  propulsion: 'Propulsion',
  avionics: 'Avionics',
  actuators: 'Actuators & Servos',
  power: 'Power & Batteries',
  structure: 'Structural Hardware',
  fuel_storage: 'Fuel Containers',
  landing_gear: 'Landing Gear',
  mechanical: 'Mechanical Assemblies',
};

export interface LibraryComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  manufacturer: string;
  model: string;
  materialId: string;
  shape: 'box' | 'cylinder' | 'capsule';
  dimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
  massGrams: number;
  positionMm: { x: number; y: number; z: number };
  rotationDeg: { x: number; y: number; z: number };
  provenance: ResultProvenance;
  source: string;
  notes: string;
  isCustom: boolean;
}
