import {
  DEFAULT_JET_ENGINE_PARAMS,
  type JetEngineDesignParams,
} from '@/modules/jet-engine/parametricEngine';

export interface MicroJetPreset {
  id: string;
  label: string;
  shortLabel: string;
  source: string;
  description: string;
  params: JetEngineDesignParams;
}

export const MICROJET_PRESETS: MicroJetPreset[] = [
  {
    id: 'craftlab_hybrid',
    label: 'CRAFTLAB 3-Stage Hybrid (Default)',
    shortLabel: '3-Stage Hybrid',
    source: 'KJ-66 / Lieblein / Zweifel / ISO 21940-11',
    description: 'Baseline optimal 3-stage axial-hybrid compressor + 2-stage turbine (110 mm OD, 117k RPM).',
    params: { ...DEFAULT_JET_ENGINE_PARAMS },
  },
  {
    id: 'kj66_classic',
    label: 'KJ-66 Classic 1-Stage (GTBA)',
    shortLabel: 'KJ-66 Classic',
    source: 'Kurt Schreckling & Jesus Artes / GTBA / Xiang 2017',
    description: 'Classic single-stage centrifugal compressor + 1-stage axial turbine (66 mm wheel, 117k RPM).',
    params: {
      ...DEFAULT_JET_ENGINE_PARAMS,
      engineLengthMm: 234,
      compressorStages: 1,
      compressorBladeCount: 16,
      diffuserVaneCount: 15,
      turbineNgvCount: 15,
      turbineBladeCount: 23,
      turbineStages: 1,
      turbineDiameterMm: 66,
      fuelInjectorCount: 12,
      shaftDiameterMm: 8,
      bearingSpanMm: 88,
    },
  },
  {
    id: 'compact_80mm',
    label: 'Compact 80 mm High-RPM Study',
    shortLabel: 'Compact 80mm',
    source: 'Scaled P60 / Wren-44 Class Mean-Line Envelope',
    description: 'Compact 80 mm outer casing micro-turbojet study running at 142,000 RPM.',
    params: {
      ...DEFAULT_JET_ENGINE_PARAMS,
      outerDiameterMm: 80,
      engineLengthMm: 180,
      compressorDiameterMm: 48,
      hubTipRatio: 0.42,
      compressorStages: 2,
      compressorBladeCount: 20,
      diffuserVaneCount: 13,
      turbineNgvCount: 17,
      turbineBladeCount: 23,
      turbineStages: 1,
      turbineDiameterMm: 46,
      nozzleExitDiameterMm: 42,
      designRpm: 142000,
      turbineInletTempK: 1100,
      coverThicknessMm: 1.6,
      intakeLengthMm: 35,
      shaftDiameterMm: 8,
      bearingSpanMm: 80,
      bladeChordMm: 11,
      tipClearanceMm: 0.30,
    },
  },
  {
    id: 'heavy_130mm',
    label: 'Heavy 130 mm Low-RPM Study',
    shortLabel: 'Heavy 130mm',
    source: 'Scaled 160-200 N Class Micro-Turbojet Envelope',
    description: 'Larger 130 mm casing micro-turbojet operating at lower 98,000 RPM for higher mass flow.',
    params: {
      ...DEFAULT_JET_ENGINE_PARAMS,
      outerDiameterMm: 130,
      engineLengthMm: 285,
      compressorDiameterMm: 78,
      hubTipRatio: 0.41,
      compressorStages: 3,
      compressorBladeCount: 26,
      diffuserVaneCount: 15,
      turbineNgvCount: 23,
      turbineBladeCount: 29,
      turbineStages: 2,
      turbineDiameterMm: 74,
      nozzleExitDiameterMm: 66,
      designRpm: 98000,
      turbineInletTempK: 1140,
      shaftDiameterMm: 14,
      bearingSpanMm: 125,
      bladeChordMm: 16,
      tipClearanceMm: 0.40,
    },
  },
];

export interface PublishedReferenceEngine {
  name: string;
  origin: string;
  diameterMm: number;
  lengthMm: number;
  maxRpm: number;
  thrustN: number;
  mdotKgS: number;
  opr: number;
  egtC: number;
  architecture: string;
  notes: string;
}

export const PUBLISHED_REFERENCE_ENGINES: PublishedReferenceEngine[] = [
  {
    name: 'KJ-66 (GTBA / Xiang 2017)',
    origin: 'Schreckling & Artes / Proc. IMechE Part G',
    diameterMm: 110,
    lengthMm: 234,
    maxRpm: 117000,
    thrustN: 75,
    mdotKgS: 0.23,
    opr: 1.96,
    egtC: 570,
    architecture: '1-stage KKK centrifugal + 12-vap reverse-flow + 1-stage axial',
    notes: 'Most widely documented DIY hobby turbojet reference baseline.',
  },
  {
    name: 'RSS CORE PD-1 / JM85',
    origin: 'Rensselaer Spaceflight Society (CORE)',
    diameterMm: 112,
    lengthMm: 245,
    maxRpm: 115000,
    thrustN: 85,
    mdotKgS: 0.24,
    opr: 2.15,
    egtC: 640,
    architecture: 'Garrett impeller + 15-vane diffuser + reverse-flow + axial turbine',
    notes: 'Open-source Python cycle + FEA rotordynamics & Lefebvre combustor checks.',
  },
  {
    name: 'Aditya200247 CadQuery KJ-66',
    origin: 'GitHub Aditya200247/Micro-Turbojet',
    diameterMm: 110,
    lengthMm: 234,
    maxRpm: 115000,
    thrustN: 95,
    mdotKgS: 0.23,
    opr: 2.8,
    egtC: 650,
    architecture: '8+8 splitter impeller, 15 diffuser vanes, 13 NGV, 12 turbine blades',
    notes: 'Parametric STEP/STL CAD study (visual/fit reference only, unvalidated).',
  },
  {
    name: 'mpmithunkumar 2-Stage Hybrid',
    origin: 'GitHub mpmithunkumar/Miniature_Jet_Engine',
    diameterMm: 108,
    lengthMm: 250,
    maxRpm: 110000,
    thrustN: 90,
    mdotKgS: 0.24,
    opr: 2.4,
    egtC: 660,
    architecture: '2-stage axial-compressor + annular combustor + 1-stage turbine',
    notes: 'Multi-stage STEP/Inventor CAD reference in /root/repos/3dengine.',
  },
  {
    name: 'Commercial 85-100 N Class (P100-RX / K-85G Envelope)',
    origin: 'Published OEM Specification Envelope',
    diameterMm: 95,
    lengthMm: 245,
    maxRpm: 135000,
    thrustN: 100,
    mdotKgS: 0.24,
    opr: 3.1,
    egtC: 690,
    architecture: 'CNC 5-axis billet impeller + Inconel 713C investment-cast turbine + ECU',
    notes: 'Certified OEM unit benchmark for real RC flight propulsion.',
  },
];

export interface TurbomachineryAlloy {
  name: string;
  densityKgM3: number;
  utsMPa: number;
  yieldMPa: number;
  modulusGPa: number;
  cteUmMK: number;
  maxServiceC: number;
  role: string;
}

export const TURBOMACHINERY_ALLOYS: TurbomachineryAlloy[] = [
  {
    name: 'Al 7075-T6',
    densityKgM3: 2810,
    utsMPa: 572,
    yieldMPa: 503,
    modulusGPa: 71.7,
    cteUmMK: 23.6,
    maxServiceC: 150,
    role: 'Compressor impeller & cold-section housing',
  },
  {
    name: 'Al 2618-T61',
    densityKgM3: 2760,
    utsMPa: 440,
    yieldMPa: 370,
    modulusGPa: 74.0,
    cteUmMK: 22.0,
    maxServiceC: 230,
    role: 'High-PR compressor wheel (elevated temperature resistance)',
  },
  {
    name: 'Ti-6Al-4V (Grade 5)',
    densityKgM3: 4430,
    utsMPa: 950,
    yieldMPa: 880,
    modulusGPa: 113.8,
    cteUmMK: 8.6,
    maxServiceC: 400,
    role: 'High tip-speed impeller (> 520 m/s) & high-load diffuser',
  },
  {
    name: 'Inconel 713C (Cast)',
    densityKgM3: 7913,
    utsMPa: 850,
    yieldMPa: 740,
    modulusGPa: 205.0,
    cteUmMK: 13.5,
    maxServiceC: 980,
    role: 'Uncooled axial turbine wheel & NGV casting',
  },
  {
    name: 'Inconel 718 (Aged)',
    densityKgM3: 8190,
    utsMPa: 1240,
    yieldMPa: 1035,
    modulusGPa: 200.0,
    cteUmMK: 13.0,
    maxServiceC: 700,
    role: 'High-strength turbine disc & hot fasteners',
  },
  {
    name: 'Inconel 625',
    densityKgM3: 8440,
    utsMPa: 880,
    yieldMPa: 460,
    modulusGPa: 207.0,
    cteUmMK: 12.8,
    maxServiceC: 900,
    role: 'Combustor liner & vaporizer tubes',
  },
  {
    name: 'AISI 4140 Prehard',
    densityKgM3: 7850,
    utsMPa: 850,
    yieldMPa: 655,
    modulusGPa: 205.0,
    cteUmMK: 12.2,
    maxServiceC: 350,
    role: 'Main rotor shaft (precision ground h5/JS5)',
  },
  {
    name: 'AISI 316L Stainless',
    densityKgM3: 8000,
    utsMPa: 580,
    yieldMPa: 290,
    modulusGPa: 193.0,
    cteUmMK: 16.0,
    maxServiceC: 800,
    role: 'Outer casing, exhaust nozzle & tailcone',
  },
];

export interface HighSpeedBearingSpec {
  code: string;
  boreMm: number;
  odMm: number;
  widthMm: number;
  oilMistDnLimit: number;
  greaseDnLimit: number;
  preloadN: string;
  isoFits: string;
}

export const HIGHSPEED_BEARINGS: HighSpeedBearingSpec[] = [
  {
    code: 'ISO 608 Hybrid Si3N4 (Angular Contact)',
    boreMm: 8,
    odMm: 22,
    widthMm: 7,
    oilMistDnLimit: 1.6e6,
    greaseDnLimit: 0.55e6,
    preloadN: '25 - 45 N (spring rear)',
    isoFits: 'Shaft h5 (0/-6 um) | Housing 22 mm H6 (+13/0 um)',
  },
  {
    code: 'ISO 688 Hybrid Si3N4 (Thin Section)',
    boreMm: 8,
    odMm: 16,
    widthMm: 5,
    oilMistDnLimit: 1.4e6,
    greaseDnLimit: 0.50e6,
    preloadN: '20 - 35 N (spring rear)',
    isoFits: 'Shaft h5 (0/-6 um) | Housing 16 mm H6 (+11/0 um)',
  },
  {
    code: 'ISO 7000 Hybrid Si3N4 (10 mm Bore)',
    boreMm: 10,
    odMm: 26,
    widthMm: 8,
    oilMistDnLimit: 1.6e6,
    greaseDnLimit: 0.55e6,
    preloadN: '35 - 60 N (duplex front)',
    isoFits: 'Shaft h5 (0/-6 um) | Housing 26 mm H6 (+13/0 um)',
  },
  {
    code: 'ISO 7001 Hybrid Si3N4 (12 mm Bore)',
    boreMm: 12,
    odMm: 28,
    widthMm: 8,
    oilMistDnLimit: 1.6e6,
    greaseDnLimit: 0.55e6,
    preloadN: '40 - 70 N (duplex front)',
    isoFits: 'Shaft h5 (0/-8 um) | Housing 28 mm H6 (+13/0 um)',
  },
];

export const ISO_STANDARDS_SUMMARY = [
  {
    standard: 'ISO 21940-11:2016 (ISO 1940-1)',
    grade: 'Grade G2.5 (Gas Turbines / Micro-Rotors)',
    rule: 'U_per = (1000 * G * m_kg) / omega [g-mm]; split 50/50 for 2-plane balancing.',
  },
  {
    standard: 'ISO 286-2:2010',
    grade: 'Shaft h5 / JS5 & Bearing Housing H6',
    rule: 'e.g. 12 mm shaft: h5 (0/-8 um), JS5 (+/-4.0 um); 28 mm housing OD: H6 (+13/0 um).',
  },
  {
    standard: 'ISO 2768-1:1989 Class f (Fine)',
    grade: 'General CNC Linear Tolerances',
    rule: '0.5-6 mm: +/-0.05; 6-30 mm: +/-0.10; 30-120 mm: +/-0.15; 120-400 mm: +/-0.20 mm.',
  },
  {
    standard: 'API 617 / RSS CORE Limits',
    grade: 'Mechanical & Thermal Envelopes',
    rule: 'M1s,rel <= 0.90; U2 <= 520 m/s; U_turb <= 450 m/s; AN^2 <= 6.0e7; Burst >= 1.50x.',
  },
];

export const TEST_CELL_SAFETY_CHECKLIST = [
  '2-plane dynamic rotor balancing verified to ISO 21940-11 G2.5 or G1.0 before spin-up.',
  'Cold spin / compressed-air motoring check for zero shroud rub across full bearing preload.',
  'Blast/fragment containment shield around turbine/compressor plane + remote operator station.',
  'Solenoid emergency fuel shutoff valve + manual ball valve + calibrated K-type EGT & optical RPM.',
  'CO2 or dry-chemical extinguisher staged; never test indoors or without experienced supervision.',
];
