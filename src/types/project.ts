import type { AircraftDesignState } from './aircraft';

export type ProjectCategory =
  | 'rc_aircraft'
  | 'jet_propulsion'
  | 'automotive_engine'
  | 'motorcycle_engine'
  | 'automotive_drivetrain'
  | 'mechanical_assembly'
  | 'electrical_system'
  | 'material_engineering'
  | 'custom_diy';

export const PROJECT_CATEGORY_LABELS: Record<ProjectCategory, string> = {
  rc_aircraft: 'RC Aircraft',
  jet_propulsion: 'Jet Propulsion Systems',
  automotive_engine: 'Automotive Engines',
  motorcycle_engine: 'Motorcycle Engines',
  automotive_drivetrain: 'Automotive Drivetrain',
  mechanical_assembly: 'Mechanical Assemblies',
  electrical_system: 'Electrical Systems',
  material_engineering: 'Material Engineering',
  custom_diy: 'Custom DIY Engineering',
};

export interface ProjectVersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  notes: string;
  aircraftData?: AircraftDesignState;
}

export interface ProjectActivityItem {
  id: string;
  projectId: string;
  projectName: string;
  action: string;
  timestamp: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  category: ProjectCategory;
  moduleId: string;
  isExample: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  aircraftData?: AircraftDesignState;
  customParameters?: Record<string, number | string>;
  versions: ProjectVersionSnapshot[];
}
