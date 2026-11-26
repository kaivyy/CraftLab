import type { AircraftDesignState } from './aircraft';
import type { PistonEngineParams } from '@/modules/piston-engine/pistonEngine';
import type { CamshaftDesignParams } from '@/modules/camshaft/types';
import type { ElectricMotorParams } from '@/modules/electric-motor/electricMotor';
import type { JetEngineDesignParams } from '@/modules/jet-engine/parametricEngine';
import type { TurbofanDesignParams } from '@/modules/jet-engine/turbofanEngine';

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
  pistonEngineData?: PistonEngineParams;
  camshaftData?: CamshaftDesignParams;
  electricMotorData?: ElectricMotorParams;
  jetEngineData?: JetEngineDesignParams;
  turbofanData?: TurbofanDesignParams;
  linkedCamToPiston?: boolean;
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
  pistonEngineData?: PistonEngineParams;
  camshaftData?: CamshaftDesignParams;
  electricMotorData?: ElectricMotorParams;
  jetEngineData?: JetEngineDesignParams;
  turbofanData?: TurbofanDesignParams;
  linkedCamToPiston?: boolean;
  customParameters?: Record<string, number | string>;
  versions: ProjectVersionSnapshot[];
}

export type ProjectWorkspaceRoute =
  | 'design'
  | 'piston_studio'
  | 'camshaft_studio'
  | 'motor_studio';

export function resolveProjectWorkspaceRoute(proj: ProjectRecord): ProjectWorkspaceRoute {
  const src = proj.customParameters?.modelSource;
  if (
    src === 'camshaft' ||
    proj.moduleId === 'camshaft_valvetrain' ||
    proj.moduleId === 'camshaft_studio'
  ) {
    return 'camshaft_studio';
  }
  if (src === 'piston_ice') return 'piston_studio';
  if (src === 'electric_motor') return 'motor_studio';
  if (proj.category === 'motorcycle_engine') return 'camshaft_studio';
  if (proj.category === 'automotive_engine') {
    if (proj.camshaftData && !proj.pistonEngineData) return 'camshaft_studio';
    return 'piston_studio';
  }
  if (proj.camshaftData && !proj.aircraftData) return 'camshaft_studio';
  if (proj.pistonEngineData && !proj.aircraftData) return 'piston_studio';
  return 'design';
}
