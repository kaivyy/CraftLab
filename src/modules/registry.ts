import type { ProjectCategory } from '@/types/project';

export interface EngineeringModuleManifest {
  id: string;
  name: string;
  category: ProjectCategory;
  status: 'active' | 'extensible_stub';
  version: string;
  description: string;
  capabilities: string[];
  coreInterfacesUsed: string[];
}

export const ENGINEERING_MODULES: EngineeringModuleManifest[] = [
  {
    id: 'aircraft',
    name: 'RC Jet Aircraft Design Module',
    category: 'rc_aircraft',
    status: 'active',
    version: '1.0.0',
    description:
      'Parametric F-22 Raptor-inspired twin-engine RC jet design workspace with live 3D geometry, symmetry validation, aerodynamics, weight & balance, propulsion integration, fuel mass scenarios, electrical architecture, and preliminary structural estimation.',
    capabilities: [
      'Parametric Three.js procedural geometry',
      'Centerline vertex symmetry validation',
      'Conceptual aerodynamics & ISA atmosphere',
      'Weight & Balance + CG shift scenarios',
      'Commercial micro-turbojet & EDF spec comparison',
      'Electrical bus compatibility & load analysis',
      'Preliminary Euler-Bernoulli spar bending checks',
    ],
    coreInterfacesUsed: [
      'FormulaEngine',
      'UnitSystem',
      'CoordinateSystem',
      'ProjectRepository',
      'MaterialDatabase',
      'SimulationWorker',
    ],
  },
  {
    id: 'jet_propulsion',
    name: 'Propulsion & Ducted Systems Module',
    category: 'jet_propulsion',
    status: 'active',
    version: '1.0.0',
    description:
      'Manufacturer specification comparison, installation envelope clearance verification, and thrust-to-weight analysis for certified micro turbojet and EDF systems.',
    capabilities: [
      'Manufacturer spec integration',
      'Installation envelope clearance checks',
      'Thrust-to-weight & endurance estimates',
    ],
    coreInterfacesUsed: ['FormulaEngine', 'UnitSystem', 'ComponentLibrary'],
  },
  {
    id: 'automotive',
    name: 'Automotive Engine & Drivetrain Module',
    category: 'automotive_engine',
    status: 'active',
    version: '1.0.0',
    description:
      'Parametric ICE piston/crankshaft CAD, Chen-Flynn friction, and FEAD/timing architecture solver across 1-Cyl through V12, Boxer, and Radial engines.',
    capabilities: [
      'Uses shared Formula Engine (Torque, Power, Thermodynamics)',
      'Uses shared Material Database & Component Library',
      'Multi-bank FEAD & Timing CAD geometry',
    ],
    coreInterfacesUsed: ['FormulaEngine', 'UnitSystem', 'MaterialDatabase', 'ProjectRepository'],
  },
  {
    id: 'camshaft_valvetrain',
    name: 'Camshaft Designer & Valvetrain Engineering Module',
    category: 'automotive_engine',
    status: 'active',
    version: '1.0.0',
    description:
      'Conjugate cam lobe profile synthesis (Cycloidal, SHM, Modified Sine, 3-4-5, 4-5-6-7 Polynomial, Monotone Hermite Spline), timing cards, Hertzian stress, EHL film, spring float RPM, and STL/OBJ/GLB/DXF/CSV export.',
    capabilities: [
      'Flat tappet, roller, mushroom, finger follower & rocker arm conjugate synthesis',
      'Analytical & numerical central-difference kinematics + undercut checks',
      'Synchronized 3D multi-cam assembly & 720-degCA valvetrain charts',
    ],
    coreInterfacesUsed: ['FormulaEngine', 'UnitSystem', 'DesignHealth', 'ThreeJSCAD'],
  },
  {
    id: 'motorcycle',
    name: 'Motorcycle Engine & Chassis Module',
    category: 'motorcycle_engine',
    status: 'extensible_stub',
    version: '0.2.0',
    description:
      'Extensible module manifest for motorcycle powertrain, transmission ratios, suspension geometry, and chassis weight distribution.',
    capabilities: [
      'Uses shared Formula Engine & Unit System',
      'Uses shared Material Database & Project Versioning',
    ],
    coreInterfacesUsed: ['FormulaEngine', 'UnitSystem', 'MaterialDatabase', 'ProjectRepository'],
  },
  {
    id: 'electrical',
    name: 'Electrical Systems Module',
    category: 'electrical_system',
    status: 'active',
    version: '1.0.0',
    description:
      'DC bus architecture, voltage compatibility verification, continuous/peak current budgets, and battery energy estimation.',
    capabilities: [
      'Logical circuit connections',
      'Voltage range compatibility checks',
      'Runtime & mass contribution calculations',
    ],
    coreInterfacesUsed: ['FormulaEngine', 'UnitSystem', 'ComponentLibrary'],
  },
  {
    id: 'materials',
    name: 'Material Engineering Module',
    category: 'material_engineering',
    status: 'active',
    version: '1.0.0',
    description:
      'Property comparison, thermal expansion, stress/strain analysis, and custom material specification management with provenance tracking.',
    capabilities: [
      'Multi-category engineering material database',
      'Custom material creation',
      'Preliminary safety factor comparison',
    ],
    coreInterfacesUsed: ['FormulaEngine', 'UnitSystem', 'MaterialDatabase'],
  },
  {
    id: 'custom_diy',
    name: 'Custom DIY Engineering Workspace',
    category: 'custom_diy',
    status: 'active',
    version: '1.0.0',
    description:
      'General-purpose engineering project container connected to the Scientific Formula Engine, Component Library, Material Database, and Simulation Center.',
    capabilities: [
      'Custom parameter sets',
      'Reusable component assemblies',
      'Custom safe formula sheets',
    ],
    coreInterfacesUsed: ['FormulaEngine', 'UnitSystem', 'ProjectRepository', 'ComponentLibrary'],
  },
];

export function getModuleForCategory(category: ProjectCategory): EngineeringModuleManifest {
  return (
    ENGINEERING_MODULES.find((m) => m.category === category) ??
    ENGINEERING_MODULES[ENGINEERING_MODULES.length - 1]
  );
}
