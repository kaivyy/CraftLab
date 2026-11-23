import type { AircraftDesignState } from '@/types/aircraft';
import type { ProjectCategory, ProjectRecord } from '@/types/project';
import { getModuleForCategory } from '@/modules/registry';
import { MICROJET_PRESETS } from '@/data/microJetKnowledgeBase';
import { TURBOFAN_PRESETS } from '@/modules/jet-engine/turbofanEngine';
import {
  PISTON_ENGINE_PRESETS,
  PISTON_REAL_CAD_ASSETS,
} from '@/modules/piston-engine/pistonEngine';
import {
  ELECTRIC_MOTOR_PRESETS,
  MOTOR_REAL_CAD_ASSETS,
} from '@/modules/electric-motor/electricMotor';

export function createDefaultF22AircraftState(): AircraftDesignState {
  return {
    geometry: {
      wingspanMm: 1450,
      overallLengthMm: 1960,
      fuselageWidthMm: 270,
      fuselageHeightMm: 165,
      wingRootChordMm: 580,
      wingTipChordMm: 165,
      wingSweepDeg: 42,
      wingDihedralDeg: -1.5,
      wingThicknessRatio: 0.08,
      wingXPositionMm: 770,
      hStabSpanMm: 780,
      hStabRootChordMm: 270,
      hStabTipChordMm: 95,
      hStabSweepDeg: 40,
      vStabHeightMm: 255,
      vStabRootChordMm: 310,
      vStabTipChordMm: 105,
      vStabCantDeg: 28,
      noseLengthMm: 420,
      canopyLengthMm: 460,
      canopyHeightMm: 86,
      intakeWidthMm: 62,
      intakeHeightMm: 76,
      intakeLengthMm: 430,
      engineSpacingMm: 122,
      nozzleLengthMm: 135,
      editMode: 'independent',
      symmetryLocked: true,
      rightWingSpanOffsetMm: 0,
      rightWingDihedralOffsetDeg: 0,
    },
    cgReferenceRegionMm: {
      forwardLimitXMm: 965,
      aftLimitXMm: 1035,
      sourceNote: 'Scientifically balanced F-22A scale CG envelope (49.2% to 52.8% overall length; MAC aerodynamic reference). Validate physically before flight.',
    },
    massItems: [
      {
        id: 'mass_fuselage',
        name: 'Composite Fuselage Shell & Formers',
        category: 'airframe',
        massGrams: 1850,
        xMm: 980,
        yMm: 0,
        zMm: 0,
        referenceSource: 'Conceptual composite airframe mass estimate',
        measurementStatus: 'preliminary',
        provenance: 'empirical',
        linkedPartId: 'fuselage',
      },
      {
        id: 'mass_wing_l',
        name: 'Main Wing Assembly (Port)',
        category: 'airframe',
        massGrams: 540,
        xMm: 1080,
        yMm: -4,
        zMm: -390,
        referenceSource: 'Conceptual composite wing estimate',
        measurementStatus: 'preliminary',
        provenance: 'empirical',
        linkedPartId: 'wing_left',
      },
      {
        id: 'mass_wing_r',
        name: 'Main Wing Assembly (Starboard)',
        category: 'airframe',
        massGrams: 540,
        xMm: 1080,
        yMm: -4,
        zMm: 390,
        referenceSource: 'Conceptual composite wing estimate',
        measurementStatus: 'preliminary',
        provenance: 'empirical',
        linkedPartId: 'wing_right',
      },
      {
        id: 'mass_empennage',
        name: 'Twin Vertical & Horizontal Tailplanes',
        category: 'airframe',
        massGrams: 410,
        xMm: 1620,
        yMm: 35,
        zMm: 0,
        referenceSource: 'Conceptual tail structure estimate',
        measurementStatus: 'preliminary',
        provenance: 'empirical',
        linkedPartId: 'vstab_left',
      },
      {
        id: 'mass_eng_l',
        name: 'Commercial 45 N Micro Turbojet (Port)',
        category: 'propulsion',
        massGrams: 540,
        xMm: 1460,
        yMm: -4,
        zMm: -61,
        referenceSource: 'Representative 45 N manufacturer spec',
        measurementStatus: 'preliminary',
        provenance: 'manufacturer_spec',
        linkedPartId: 'engine_left',
      },
      {
        id: 'mass_eng_r',
        name: 'Commercial 45 N Micro Turbojet (Starboard)',
        category: 'propulsion',
        massGrams: 540,
        xMm: 1460,
        yMm: -4,
        zMm: 61,
        referenceSource: 'Representative 45 N manufacturer spec',
        measurementStatus: 'preliminary',
        provenance: 'manufacturer_spec',
        linkedPartId: 'engine_right',
      },
      {
        id: 'mass_avionics',
        name: 'Flight Controller, Dual RX & Telemetry',
        category: 'avionics',
        massGrams: 220,
        xMm: 580,
        yMm: 8,
        zMm: 0,
        referenceSource: 'Avionics datasheet sum',
        measurementStatus: 'preliminary',
        provenance: 'manufacturer_spec',
        linkedPartId: 'avionics_bay',
      },
      {
        id: 'mass_batteries',
        name: 'Dual 2S 3000 mAh Avionics + 3S ECU Packs',
        category: 'battery',
        massGrams: 540,
        xMm: 300,
        yMm: -15,
        zMm: 0,
        referenceSource: 'Battery datasheet sum (forward nose balance)',
        measurementStatus: 'preliminary',
        provenance: 'manufacturer_spec',
        linkedPartId: 'nose_cone',
      },
      {
        id: 'mass_servos',
        name: 'Control Surface HV Servos (8x)',
        category: 'servos',
        massGrams: 496,
        xMm: 1210,
        yMm: 0,
        zMm: 0,
        referenceSource: '8 x 62 g manufacturer spec',
        measurementStatus: 'preliminary',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'mass_gear',
        name: 'Electric Retractable Tricycle Gear Set',
        category: 'landing_gear',
        massGrams: 640,
        xMm: 890,
        yMm: -85,
        zMm: 0,
        referenceSource: 'Commercial RC jet retract set estimate',
        measurementStatus: 'preliminary',
        provenance: 'manufacturer_spec',
        linkedPartId: 'landing_gear_nose',
      },
    ],
    propulsion: {
      id: 'prop_mjt_45',
      type: 'micro_turbojet',
      manufacturer: 'Reference Commercial OEM',
      model: 'Twin 45 N Micro Turbojet Class',
      quantity: 2,
      unitMassGrams: 540,
      ratedThrustNewtons: 45,
      maxRpm: 165000,
      fuelConsumptionMlPerMin: 155,
      envelopeDiameterMm: 76,
      envelopeLengthMm: 185,
      intakeClearanceMm: 60,
      exhaustClearanceMm: 110,
      mountingSpanMm: 92,
      electricalRequirementNote: 'Dedicated manufacturer ECU pack (3S LiFe 9.9 V, follow OEM datasheet)',
      operatingLimitsNote: 'Use certified factory-assembled unit within OEM EGT and RPM envelope.',
      datasheetReference: 'Representative 45 N class commercial micro-turbojet datasheet',
      provenance: 'manufacturer_spec',
    },
    comparisonPropulsion: {
      id: 'prop_edf_90',
      type: 'edf',
      manufacturer: 'Reference Commercial EDF OEM',
      model: 'Twin 90 mm 12-Blade 6S EDF',
      quantity: 2,
      unitMassGrams: 375,
      ratedThrustNewtons: 38.2,
      nominalVoltageV: 22.2,
      maxCurrentA: 115,
      envelopeDiameterMm: 93,
      envelopeLengthMm: 105,
      intakeClearanceMm: 45,
      exhaustClearanceMm: 80,
      mountingSpanMm: 108,
      electricalRequirementNote: 'Requires 2x 130 A ESC and high-discharge 6S LiPo packs',
      operatingLimitsNote: 'Maintain ESC thermal airflow and manufacturer peak current limits.',
      datasheetReference: 'Representative 90 mm 6S EDF static bench spec',
      provenance: 'manufacturer_spec',
    },
    fuelTanks: [
      {
        id: 'tank_main',
        name: 'Main Centerline Tank',
        nominalCapacityMl: 1500,
        dryMassGrams: 140,
        fluidDensityKgM3: 804,
        fillFraction: 1.0,
        xMm: 970,
        yMm: -4,
        zMm: 0,
        lengthMm: 235,
        widthMm: 105,
        heightMm: 82,
        manufacturerRef: 'Commercial 1500 mL composite tank placeholder (Jet-A1 density ref 804 kg/m^3)',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'tank_aux',
        name: 'Forward Header / Aux Tank',
        nominalCapacityMl: 300,
        dryMassGrams: 55,
        fluidDensityKgM3: 804,
        fillFraction: 1.0,
        xMm: 775,
        yMm: -10,
        zMm: 0,
        lengthMm: 95,
        widthMm: 68,
        heightMm: 60,
        manufacturerRef: 'Commercial 300 mL header container placeholder',
        provenance: 'manufacturer_spec',
      },
    ],
    electricalComponents: [
      {
        id: 'el_bat_1',
        name: 'Avionics Pack A (2S LiPo)',
        kind: 'battery',
        manufacturer: 'Reference Battery OEM',
        model: '2S-3000-LiPo',
        minVoltageV: 6.6,
        maxVoltageV: 8.4,
        nominalVoltageV: 7.4,
        continuousCurrentA: 0,
        peakCurrentA: 30,
        capacityMah: 3000,
        massGrams: 155,
        datasheetUrl: 'https://example.invalid/datasheet/2s-3000',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'el_bat_2',
        name: 'Avionics Pack B (Redundant 2S LiPo)',
        kind: 'battery',
        manufacturer: 'Reference Battery OEM',
        model: '2S-3000-LiPo',
        minVoltageV: 6.6,
        maxVoltageV: 8.4,
        nominalVoltageV: 7.4,
        continuousCurrentA: 0,
        peakCurrentA: 30,
        capacityMah: 3000,
        massGrams: 155,
        datasheetUrl: 'https://example.invalid/datasheet/2s-3000',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'el_pdb',
        name: 'Dual-Battery Power Distribution Hub',
        kind: 'power_distribution',
        manufacturer: 'Reference Avionics OEM',
        model: 'PDB-Dual-25A',
        minVoltageV: 6.0,
        maxVoltageV: 8.4,
        nominalVoltageV: 7.4,
        continuousCurrentA: 0.15,
        peakCurrentA: 25,
        massGrams: 74,
        datasheetUrl: 'https://example.invalid/datasheet/pdb-dual',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'el_fc',
        name: 'Flight Controller & 3-Axis Gyro',
        kind: 'flight_controller',
        manufacturer: 'Reference Avionics OEM',
        model: 'FC-R12',
        minVoltageV: 5.0,
        maxVoltageV: 8.4,
        nominalVoltageV: 7.4,
        continuousCurrentA: 0.25,
        peakCurrentA: 0.4,
        massGrams: 48,
        datasheetUrl: 'https://example.invalid/datasheet/fc-r12',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'el_rx',
        name: 'Dual-Band 2.4 GHz / 900 MHz Receiver',
        kind: 'receiver',
        manufacturer: 'Reference Radio OEM',
        model: 'RX-Dual16',
        minVoltageV: 4.5,
        maxVoltageV: 8.4,
        nominalVoltageV: 7.4,
        continuousCurrentA: 0.18,
        peakCurrentA: 0.3,
        massGrams: 26,
        datasheetUrl: 'https://example.invalid/datasheet/rx-dual16',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'el_servos',
        name: 'Primary Flight Control Servo Bank (8x HV)',
        kind: 'servo',
        manufacturer: 'Reference Actuator OEM',
        model: 'HV-MG20 x8',
        minVoltageV: 6.0,
        maxVoltageV: 8.4,
        nominalVoltageV: 7.4,
        continuousCurrentA: 3.6,
        peakCurrentA: 14.4,
        massGrams: 496,
        datasheetUrl: 'https://example.invalid/datasheet/hv-mg20',
        provenance: 'manufacturer_spec',
      },
      {
        id: 'el_telemetry',
        name: 'Airspeed & Altitude Telemetry Sensor',
        kind: 'telemetry',
        manufacturer: 'Reference Sensor OEM',
        model: 'Pitot-Baro-CAN',
        minVoltageV: 4.8,
        maxVoltageV: 8.4,
        nominalVoltageV: 5.0,
        continuousCurrentA: 0.12,
        peakCurrentA: 0.2,
        massGrams: 22,
        datasheetUrl: 'https://example.invalid/datasheet/pitot-can',
        provenance: 'manufacturer_spec',
      },
    ],
    electricalConnections: [
      { id: 'conn_1', fromId: 'el_bat_1', toId: 'el_pdb', busLabel: 'Main Battery A Feed', busVoltageV: 7.4 },
      { id: 'conn_2', fromId: 'el_bat_2', toId: 'el_pdb', busLabel: 'Redundant Battery B Feed', busVoltageV: 7.4 },
      { id: 'conn_3', fromId: 'el_pdb', toId: 'el_fc', busLabel: 'HV Avionics Bus', busVoltageV: 7.4 },
      { id: 'conn_4', fromId: 'el_pdb', toId: 'el_rx', busLabel: 'Receiver Bus', busVoltageV: 7.4 },
      { id: 'conn_5', fromId: 'el_pdb', toId: 'el_servos', busLabel: 'HV Servo Bus', busVoltageV: 7.4 },
      { id: 'conn_6', fromId: 'el_fc', toId: 'el_telemetry', busLabel: '5V Sensor Rail', busVoltageV: 5.0 },
    ],
    structuralLoadCase: {
      id: 'lc_6g_pullup',
      name: '6G Symmetric Pull-Up Maneuver (Preliminary)',
      loadFactorG: 6,
      materialId: 'cfrp_t300_quasi',
      sparWidthMm: 22,
      sparHeightMm: 22,
      sparWallThicknessMm: 2.5,
      spanFractionLoadCenter: 0.45,
    },
    aeroTestConditions: {
      airspeedMs: 45,
      altitudeM: 150,
      angleOfAttackDeg: 3.5,
      clEstimate: 0.42,
      cd0Estimate: 0.032,
      oswaldEfficiency: 0.78,
    },
  };
}

export function createExampleF22Project(): ProjectRecord {
  const now = new Date().toISOString();
  const aircraftData = createDefaultF22AircraftState();
  return {
    id: 'example_f22_twin_rc_jet',
    name: 'Example: F-22 Raptor-Inspired Twin-Engine RC Jet',
    description:
      'Reference example project demonstrating parametric 3D geometry, symmetry validation, aerodynamics, weight & balance, propulsion integration, fuel mass scenarios, electrical architecture, and preliminary spar sizing.',
    category: 'rc_aircraft',
    moduleId: 'aircraft',
    isExample: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
    tags: ['example', 'f-22', 'twin-engine', 'rc-jet', '1450mm'],
    aircraftData,
    versions: [
      {
        id: 'ver_initial',
        label: 'v1.0 Baseline Example',
        createdAt: now,
        notes: 'Initial reference example configuration (1450 mm wingspan, twin 45 N class envelope).',
        aircraftData,
      },
    ],
  };
}

export function createBlankProject(
  name: string,
  category: ProjectCategory,
  description: string
): ProjectRecord {
  const now = new Date().toISOString();
  const mod = getModuleForCategory(category);
  const id = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const isAircraft = category === 'rc_aircraft' || category === 'jet_propulsion';
  const aircraftData = isAircraft ? createDefaultF22AircraftState() : undefined;

  return {
    id,
    name: name.trim() || 'Untitled Engineering Project',
    description: description.trim() || 'User-created engineering workspace.',
    category,
    moduleId: mod.id,
    isExample: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    tags: [category],
    aircraftData,
    customParameters: isAircraft ? undefined : { designReferenceTempC: 20, safetyFactorTarget: 2.0 },
    versions: [
      {
        id: `ver_${Date.now()}`,
        label: 'v0.1 Initial Creation',
        createdAt: now,
        notes: 'Initial project snapshot.',
        aircraftData,
      },
    ],
  };
}

export type ExampleProjectGroup =
  | 'aircraft'
  | 'jet_turbofan'
  | 'microjet'
  | 'piston_ice'
  | 'electric_motor';

export interface ExampleProjectTemplate {
  id: string;
  projectId: string;
  name: string;
  shortLabel: string;
  group: ExampleProjectGroup;
  category: ProjectCategory;
  modelSource:
    | 'real_f22'
    | 'parametric_cad'
    | 'f110_turbofan'
    | 'simple_microjet'
    | 'piston_ice'
    | 'electric_motor';
  targetRoute: 'design' | 'piston_studio' | 'motor_studio';
  hasRealCadGlb?: boolean;
  presetId?: string;
  keySpec: string;
  reference: string;
  description: string;
  tags: string[];
}

export const EXAMPLE_PROJECT_TEMPLATES: ExampleProjectTemplate[] = [
  {
    id: 'example_f22_raptor',
    projectId: 'example_f22_twin_rc_jet',
    name: 'F-22 Raptor Twin-Engine RC Jet',
    shortLabel: 'F-22 Raptor',
    group: 'aircraft',
    category: 'rc_aircraft',
    modelSource: 'real_f22',
    targetRoute: 'design',
    hasRealCadGlb: true,
    keySpec: '1450 mm Span | 1960 mm Length | Twin 45 N',
    reference: 'Lockheed Martin F-22A Scale / Raymer Aero Reference',
    description:
      'High-detail F-22 airframe with live aerodynamics, weight & balance, propulsion integration, fuel tanks, and spar sizing.',
    tags: ['example', 'f-22', 'aircraft', 'twin-engine'],
  },
  {
    id: 'example_parametric_cad',
    projectId: 'example_parametric_f22_cad',
    name: 'Parametric Fighter Airframe (CAD Loft)',
    shortLabel: 'Parametric CAD',
    group: 'aircraft',
    category: 'rc_aircraft',
    modelSource: 'parametric_cad',
    targetRoute: 'design',
    hasRealCadGlb: false,
    keySpec: 'Parametric Loft | 1450 mm Span | Real-Time Morph',
    reference: 'CRAFTLAB Parametric Aircraft Geometry Solver',
    description:
      'Pure parametric CAD fighter airframe responding instantaneously to every span, sweep, cant, and intake slider.',
    tags: ['example', 'parametric', 'cad', 'aircraft'],
  },
  ...TURBOFAN_PRESETS.map((p): ExampleProjectTemplate => ({
    id: `example_tf_${p.id}`,
    projectId: `example_tf_${p.id}`,
    name: p.label,
    shortLabel: p.shortLabel,
    group: 'jet_turbofan',
    category: 'jet_propulsion',
    modelSource: 'f110_turbofan',
    targetRoute: 'design',
    hasRealCadGlb: true,
    presetId: p.id,
    keySpec: `${p.benchmark.dryThrustKn.toFixed(1)} kN Dry / ${p.benchmark.wetThrustKn.toFixed(1)} kN AB | OPR ${p.params.overallPressureRatio}`,
    reference: p.benchmark.source,
    description: p.description,
    tags: ['example', 'turbofan', p.id, 'dual-spool'],
  })),
  ...MICROJET_PRESETS.map((p): ExampleProjectTemplate => ({
    id: `example_mj_${p.id}`,
    projectId: `example_mj_${p.id}`,
    name: p.label,
    shortLabel: p.shortLabel,
    group: 'microjet',
    category: 'jet_propulsion',
    modelSource: 'simple_microjet',
    targetRoute: 'design',
    hasRealCadGlb: false,
    presetId: p.id,
    keySpec: `${p.params.outerDiameterMm} mm OD x ${p.params.engineLengthMm} mm | ${(p.params.designRpm / 1000).toFixed(0)}k RPM`,
    reference: p.source,
    description: p.description,
    tags: ['example', 'microjet', p.id, 'brayton'],
  })),
  ...PISTON_ENGINE_PRESETS.map((p): ExampleProjectTemplate => {
    const dispCc =
      Math.PI *
      Math.pow(p.params.boreMm / 20, 2) *
      (p.params.strokeMm / 10) *
      p.params.cylinderCount;
    const dispLabel =
      dispCc >= 995 ? `${(dispCc / 1000).toFixed(1)}L` : `${Math.round(dispCc)} cc`;
    return {
      id: `example_ice_${p.id}`,
      projectId: `example_ice_${p.id}`,
      name: p.label,
      shortLabel: p.shortLabel,
      group: 'piston_ice',
      category: p.params.cylinderCount <= 2 ? 'motorcycle_engine' : 'automotive_engine',
      modelSource: 'piston_ice',
      targetRoute: 'piston_studio',
      hasRealCadGlb: Boolean(PISTON_REAL_CAD_ASSETS[p.id]),
      presetId: p.id,
      keySpec: `${dispLabel} | ${p.publishedPowerHp} hp | ${p.publishedTorqueNm} Nm`,
      reference: p.reference,
      description: `Dedicated Piston Studio (${p.params.cylinderCount}-cyl, ${p.params.boreMm}x${p.params.strokeMm} mm) with Chen-Flynn friction & Otto/Diesel thermodynamics.`,
      tags: ['example', 'piston', p.params.layout, p.id],
    };
  }),
  ...ELECTRIC_MOTOR_PRESETS.map((p): ExampleProjectTemplate => ({
    id: `example_em_${p.id}`,
    projectId: `example_em_${p.id}`,
    name: p.label,
    shortLabel: p.shortLabel,
    group: 'electric_motor',
    category: 'electrical_system',
    modelSource: 'electric_motor',
    targetRoute: 'motor_studio',
    hasRealCadGlb: Boolean(MOTOR_REAL_CAD_ASSETS[p.id]),
    presetId: p.id,
    keySpec: `${p.params.statorSlots}s${p.params.poleCount}p | ${p.params.busVoltageV} V | Kv ${p.params.kvRpmPerVolt}`,
    reference: p.reference,
    description: `Dedicated E-Motor Studio (${p.params.topology}) with Steinmetz iron loss, I^2R copper heating, cogging LCM, and rotor tip speed checks.`,
    tags: ['example', 'electric-motor', p.params.topology, p.id],
  })),
];

export function createExampleProjectFromTemplate(templateId: string): ProjectRecord {
  const tpl = EXAMPLE_PROJECT_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl || tpl.id === 'example_f22_raptor') {
    return createExampleF22Project();
  }
  const now = new Date().toISOString();
  const mod = getModuleForCategory(tpl.category);
  const aircraftData = createDefaultF22AircraftState();
  return {
    id: tpl.projectId,
    name: `Example: ${tpl.name}`,
    description: `${tpl.description} Reference: ${tpl.reference}.`,
    category: tpl.category,
    moduleId: mod.id,
    isExample: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
    tags: tpl.tags,
    aircraftData,
    customParameters: {
      modelSource: tpl.modelSource,
      presetId: tpl.presetId ?? '',
      templateId: tpl.id,
      keySpec: tpl.keySpec,
    },
    versions: [
      {
        id: `ver_init_${tpl.id}`,
        label: 'v1.0 Scientific Example',
        createdAt: now,
        notes: `${tpl.keySpec} (${tpl.reference})`,
        aircraftData,
      },
    ],
  };
}
