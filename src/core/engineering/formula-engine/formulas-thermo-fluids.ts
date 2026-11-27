import type { FormulaDefinition } from '@/types/engineering';
import { SCIENTIFIC_CONSTANTS } from '../constants';

export const THERMO_FLUID_FORMULAS: FormulaDefinition[] = [
  // FLUID MECHANICS
  {
    id: 'fluid_dynamic_pressure',
    name: 'Dynamic Pressure',
    domain: 'fluid_mechanics',
    expression: 'q = 0.5 * rho * V^2',
    description: 'Incompressible aerodynamic dynamic pressure of a moving fluid.',
    inputs: [
      { key: 'rho', symbol: 'rho', name: 'Fluid Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3', defaultValue: 1.225, min: 0.001, description: 'Fluid mass density' },
      { key: 'V', symbol: 'V', name: 'Flow Velocity', dimension: 'velocity', siUnit: 'm/s', defaultUnit: 'm/s', defaultValue: 45, min: 0, description: 'Freestream speed' },
    ],
    output: { symbol: 'q', name: 'Dynamic Pressure', dimension: 'pressure', siUnit: 'Pa', defaultUnit: 'Pa' },
    constantsUsed: [],
    validityConditions: ['Mach < 0.3 (incompressible flow approximation)'],
    assumptions: ['Steady, incompressible, inviscid streamline relation'],
    reference: 'NASA Glenn Research Center / Anderson Fundamentals of Aerodynamics',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ rho, V }) => 0.5 * rho * V * V,
    testCases: [
      { name: 'ISA sea level 40 m/s', inputsSI: { rho: 1.225, V: 40 }, expectedSI: 980, tolerance: 1e-6 },
    ],
  },
  {
    id: 'fluid_reynolds_number',
    name: 'Reynolds Number',
    domain: 'fluid_mechanics',
    expression: 'Re = (rho * V * L) / mu',
    description: 'Ratio of inertial forces to viscous forces along a characteristic length L (such as MAC).',
    inputs: [
      { key: 'rho', symbol: 'rho', name: 'Fluid Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3', defaultValue: 1.225, min: 0.0001, description: 'Fluid density' },
      { key: 'V', symbol: 'V', name: 'Velocity', dimension: 'velocity', siUnit: 'm/s', defaultUnit: 'm/s', defaultValue: 45, min: 0, description: 'Freestream velocity' },
      { key: 'L', symbol: 'L', name: 'Characteristic Length', dimension: 'length', siUnit: 'm', defaultUnit: 'mm', defaultValue: 350, min: 0.0001, description: 'Chord or pipe diameter' },
      { key: 'mu', symbol: 'mu', name: 'Dynamic Viscosity', dimension: 'viscosity_dynamic', siUnit: 'Pa*s', defaultUnit: 'Pa*s', defaultValue: 1.81e-5, min: 1e-9, description: 'Fluid dynamic viscosity' },
    ],
    output: { symbol: 'Re', name: 'Reynolds Number', dimension: 'dimensionless', siUnit: '1', defaultUnit: '1' },
    constantsUsed: [],
    validityConditions: ['mu > 0', 'Newtonian fluid'],
    assumptions: ['Uniform freestream properties over characteristic length'],
    reference: 'NASA Glenn Research Center / White Fluid Mechanics',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ rho, V, L, mu }) => (rho * V * L) / mu,
    testCases: [
      { name: 'RC wing Re', inputsSI: { rho: 1.225, V: 30, L: 0.3, mu: 1.81e-5 }, expectedSI: 609116.0221, tolerance: 1e-2 },
    ],
  },
  {
    id: 'fluid_mass_flow',
    name: 'Continuity Mass Flow Rate',
    domain: 'fluid_mechanics',
    expression: 'm_dot = rho * A * V',
    description: 'One-dimensional steady mass flow rate across a cross-sectional area A.',
    inputs: [
      { key: 'rho', symbol: 'rho', name: 'Fluid Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3', defaultValue: 1.225, min: 0.0001, description: 'Density at cross-section' },
      { key: 'A', symbol: 'A', name: 'Cross-Sectional Area', dimension: 'area', siUnit: 'm^2', defaultUnit: 'cm^2', defaultValue: 64, min: 0, description: 'Flow area normal to velocity' },
      { key: 'V', symbol: 'V', name: 'Mean Flow Velocity', dimension: 'velocity', siUnit: 'm/s', defaultUnit: 'm/s', defaultValue: 45, min: 0, description: 'Average normal velocity' },
    ],
    output: { symbol: 'm_dot', name: 'Mass Flow Rate', dimension: 'mass_flow', siUnit: 'kg/s', defaultUnit: 'kg/s' },
    constantsUsed: [],
    validityConditions: ['Uniform 1D flow profile across A'],
    assumptions: ['Steady flow, uniform density and velocity across section'],
    reference: 'NASA Glenn Research Center',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ rho, A, V }) => rho * A * V,
    testCases: [
      { name: 'Standard duct flow', inputsSI: { rho: 1.225, A: 0.01, V: 50 }, expectedSI: 0.6125, tolerance: 1e-9 },
    ],
  },
  {
    id: 'fluid_sutherland_viscosity',
    name: "Sutherland's Law for Air Dynamic Viscosity",
    domain: 'fluid_mechanics',
    expression: 'mu = mu_ref * (T / T_ref)^(3/2) * (T_ref + S) / (T + S)',
    description: 'Empirical temperature dependence of dynamic viscosity for dry air.',
    inputs: [
      { key: 'T', symbol: 'T', name: 'Air Temperature', dimension: 'temperature', siUnit: 'K', defaultUnit: 'C', defaultValue: 15, min: 100, max: 1900, description: 'Static air temperature' },
    ],
    output: { symbol: 'mu', name: 'Dynamic Viscosity', dimension: 'viscosity_dynamic', siUnit: 'Pa*s', defaultUnit: 'Pa*s' },
    constantsUsed: ['SUTHERLAND_MU_REF', 'SUTHERLAND_T_REF', 'SUTHERLAND_S'],
    validityConditions: ['100 K <= T <= 1900 K', 'Dry air at moderate pressures'],
    assumptions: ['Two-parameter Sutherland empirical correlation'],
    reference: 'NASA Glenn Research Center / White Viscous Fluid Flow',
    provenance: 'empirical',
    verificationStatus: 'verified',
    evaluateSI: ({ T }) => {
      const muRef = SCIENTIFIC_CONSTANTS.SUTHERLAND_MU_REF.value;
      const tRef = SCIENTIFIC_CONSTANTS.SUTHERLAND_T_REF.value;
      const s = SCIENTIFIC_CONSTANTS.SUTHERLAND_S.value;
      return muRef * Math.pow(T / tRef, 1.5) * ((tRef + s) / (T + s));
    },
    testCases: [
      { name: 'ISA Sea Level 288.15 K', inputsSI: { T: 288.15 }, expectedSI: 1.7894e-5, tolerance: 2e-7 },
    ],
  },
  {
    id: 'fluid_bernoulli_static',
    name: 'Bernoulli Static Pressure (Incompressible)',
    domain: 'fluid_mechanics',
    expression: 'P_2 = P_1 + 0.5 * rho * (V_1^2 - V_2^2)',
    description: 'Computes static pressure P_2 along a horizontal streamline from P_1, V_1, and V_2.',
    inputs: [
      { key: 'P1', symbol: 'P_1', name: 'Upstream Static Pressure', dimension: 'pressure', siUnit: 'Pa', defaultUnit: 'Pa', defaultValue: 101325, min: 0, description: 'Static pressure at station 1' },
      { key: 'rho', symbol: 'rho', name: 'Fluid Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3', defaultValue: 1.225, min: 0.001, description: 'Constant fluid density' },
      { key: 'V1', symbol: 'V_1', name: 'Upstream Velocity', dimension: 'velocity', siUnit: 'm/s', defaultUnit: 'm/s', defaultValue: 35, min: 0, description: 'Velocity at station 1' },
      { key: 'V2', symbol: 'V_2', name: 'Downstream Velocity', dimension: 'velocity', siUnit: 'm/s', defaultUnit: 'm/s', defaultValue: 50, min: 0, description: 'Velocity at station 2' },
    ],
    output: { symbol: 'P_2', name: 'Downstream Static Pressure', dimension: 'pressure', siUnit: 'Pa', defaultUnit: 'Pa' },
    constantsUsed: [],
    validityConditions: ['Incompressible (Mach < 0.3)', 'Zero elevation change', 'No shaft work or viscous head loss'],
    assumptions: ['Steady, inviscid, incompressible flow along a single streamline'],
    reference: 'NASA Glenn Research Center',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ P1, rho, V1, V2 }) => P1 + 0.5 * rho * (V1 * V1 - V2 * V2),
    testCases: [
      { name: 'Equal speed', inputsSI: { P1: 101325, rho: 1.225, V1: 30, V2: 30 }, expectedSI: 101325, tolerance: 1e-6 },
    ],
  },

  // AERODYNAMICS
  {
    id: 'aero_lift',
    name: 'Aerodynamic Lift Force',
    domain: 'aerodynamics',
    expression: 'L = 0.5 * rho * V^2 * S * C_L',
    description: 'Conceptual aerodynamic lift force generated by a lifting surface of reference area S.',
    inputs: [
      { key: 'rho', symbol: 'rho', name: 'Air Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3', defaultValue: 1.225, min: 0.01, description: 'Ambient air density' },
      { key: 'V', symbol: 'V', name: 'True Airspeed', dimension: 'velocity', siUnit: 'm/s', defaultUnit: 'm/s', defaultValue: 45, min: 0, description: 'Freestream airspeed' },
      { key: 'S', symbol: 'S', name: 'Wing Reference Area', dimension: 'area', siUnit: 'm^2', defaultUnit: 'm^2', defaultValue: 0.52, min: 0.001, description: 'Planform wing area' },
      { key: 'CL', symbol: 'C_L', name: 'Lift Coefficient', dimension: 'dimensionless', siUnit: '1', defaultUnit: '1', defaultValue: 0.45, description: 'Dimensionless wing lift coefficient' },
    ],
    output: { symbol: 'L', name: 'Lift Force', dimension: 'force', siUnit: 'N', defaultUnit: 'N' },
    constantsUsed: [],
    validityConditions: ['Pre-stall attached flow', 'Subsonic incompressible Mach < 0.3'],
    assumptions: ['Steady level flow, user-supplied or empirical C_L'],
    reference: 'NASA Glenn Research Center / Anderson Introduction to Flight',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ rho, V, S, CL }) => 0.5 * rho * V * V * S * CL,
    testCases: [
      { name: 'Standard lift check', inputsSI: { rho: 1.225, V: 40, S: 0.5, CL: 0.5 }, expectedSI: 245, tolerance: 1e-6 },
    ],
  },
  {
    id: 'aero_drag',
    name: 'Aerodynamic Drag Force',
    domain: 'aerodynamics',
    expression: 'D = 0.5 * rho * V^2 * S * C_D',
    description: 'Conceptual total aerodynamic drag force for reference wing area S and drag coefficient C_D.',
    inputs: [
      { key: 'rho', symbol: 'rho', name: 'Air Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3', defaultValue: 1.225, min: 0.01, description: 'Ambient air density' },
      { key: 'V', symbol: 'V', name: 'True Airspeed', dimension: 'velocity', siUnit: 'm/s', defaultUnit: 'm/s', defaultValue: 45, min: 0, description: 'Freestream airspeed' },
      { key: 'S', symbol: 'S', name: 'Wing Reference Area', dimension: 'area', siUnit: 'm^2', defaultUnit: 'm^2', defaultValue: 0.52, min: 0.001, description: 'Planform wing area' },
      { key: 'CD', symbol: 'C_D', name: 'Drag Coefficient', dimension: 'dimensionless', siUnit: '1', defaultUnit: '1', defaultValue: 0.065, min: 0, description: 'Total drag coefficient' },
    ],
    output: { symbol: 'D', name: 'Drag Force', dimension: 'force', siUnit: 'N', defaultUnit: 'N' },
    constantsUsed: [],
    validityConditions: ['Subsonic incompressible regime unless C_D includes compressibility correction'],
    assumptions: ['Steady uniform freestream'],
    reference: 'NASA Glenn Research Center',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ rho, V, S, CD }) => 0.5 * rho * V * V * S * CD,
    testCases: [
      { name: 'Standard drag check', inputsSI: { rho: 1.225, V: 40, S: 0.5, CD: 0.05 }, expectedSI: 24.5, tolerance: 1e-6 },
    ],
  },
  {
    id: 'aero_aspect_ratio',
    name: 'Wing Aspect Ratio',
    domain: 'aerodynamics',
    expression: 'AR = b^2 / S',
    description: 'Geometric wing aspect ratio relating wingspan squared to planform wing area.',
    inputs: [
      { key: 'b', symbol: 'b', name: 'Wingspan', dimension: 'length', siUnit: 'm', defaultUnit: 'mm', defaultValue: 1450, min: 0.01, description: 'Tip-to-tip wingspan' },
      { key: 'S', symbol: 'S', name: 'Wing Area', dimension: 'area', siUnit: 'm^2', defaultUnit: 'm^2', defaultValue: 0.52, min: 0.0001, description: 'Total wing planform area' },
    ],
    output: { symbol: 'AR', name: 'Aspect Ratio', dimension: 'dimensionless', siUnit: '1', defaultUnit: '1' },
    constantsUsed: [],
    validityConditions: ['b > 0', 'S > 0'],
    assumptions: ['Standard planform reference area definition'],
    reference: 'NASA Glenn Research Center / Raymer Aircraft Design',
    provenance: 'verified_engineering',
    verificationStatus: 'verified',
    evaluateSI: ({ b, S }) => (b * b) / S,
    testCases: [
      { name: 'Span 1.5 m, Area 0.5 m^2', inputsSI: { b: 1.5, S: 0.5 }, expectedSI: 4.5, tolerance: 1e-9 },
    ],
  },
  {
    id: 'aero_mac',
    name: 'Mean Aerodynamic Chord (Trapezoidal Wing)',
    domain: 'aerodynamics',
    expression: 'MAC = (2 / 3) * c_r * (1 + lambda + lambda^2) / (1 + lambda)',
    description: 'Analytical mean aerodynamic chord for a straight-tapered trapezoidal wing where lambda = c_t / c_r.',
    inputs: [
      { key: 'c_r', symbol: 'c_r', name: 'Root Chord', dimension: 'length', siUnit: 'm', defaultUnit: 'mm', defaultValue: 490, min: 0.001, description: 'Wing root chord' },
      { key: 'c_t', symbol: 'c_t', name: 'Tip Chord', dimension: 'length', siUnit: 'm', defaultUnit: 'mm', defaultValue: 135, min: 0, description: 'Wing tip chord' },
    ],
    output: { symbol: 'MAC', name: 'Mean Aerodynamic Chord', dimension: 'length', siUnit: 'm', defaultUnit: 'mm' },
    constantsUsed: [],
    validityConditions: ['c_r > 0', 'c_t >= 0', 'Single-panel linear taper'],
    assumptions: ['Straight leading and trailing edges across the semi-span'],
    reference: 'Raymer Aircraft Design: A Conceptual Approach',
    provenance: 'verified_engineering',
    verificationStatus: 'verified',
    evaluateSI: ({ c_r, c_t }) => {
      const lam = c_t / c_r;
      return (2 / 3) * c_r * ((1 + lam + lam * lam) / (1 + lam));
    },
    testCases: [
      { name: 'Rectangular wing (lambda=1)', inputsSI: { c_r: 0.4, c_t: 0.4 }, expectedSI: 0.4, tolerance: 1e-9 },
      { name: 'Delta wing (lambda=0)', inputsSI: { c_r: 0.6, c_t: 0 }, expectedSI: 0.4, tolerance: 1e-9 },
    ],
  },
  {
    id: 'aero_wing_loading',
    name: 'Wing Loading',
    domain: 'aerodynamics',
    expression: 'W/S = (m * g_0) / S',
    description: 'Aircraft weight per unit wing reference area.',
    inputs: [
      { key: 'm', symbol: 'm', name: 'Aircraft Mass', dimension: 'mass', siUnit: 'kg', defaultUnit: 'kg', defaultValue: 7.4, min: 0.001, description: 'Total flying mass' },
      { key: 'S', symbol: 'S', name: 'Wing Area', dimension: 'area', siUnit: 'm^2', defaultUnit: 'm^2', defaultValue: 0.52, min: 0.001, description: 'Wing reference area' },
    ],
    output: { symbol: 'W/S', name: 'Wing Loading', dimension: 'wing_loading', siUnit: 'N/m^2', defaultUnit: 'g/dm^2' },
    constantsUsed: ['STANDARD_GRAVITY'],
    validityConditions: ['S > 0', 'm > 0'],
    assumptions: ['Standard gravity g_0 = 9.80665 m/s^2'],
    reference: 'Anderson Introduction to Flight',
    provenance: 'verified_engineering',
    verificationStatus: 'verified',
    evaluateSI: ({ m, S }) => (m * SCIENTIFIC_CONSTANTS.STANDARD_GRAVITY.value) / S,
    testCases: [
      { name: '5 kg over 0.5 m^2', inputsSI: { m: 5, S: 0.5 }, expectedSI: 98.0665, tolerance: 1e-6 },
    ],
  },
  {
    id: 'aero_isa_density',
    name: 'ISA Standard Atmosphere Air Density',
    domain: 'aerodynamics',
    expression: 'rho(h) = P(h) / (R_air * T(h))',
    description: 'U.S. Standard Atmosphere 1976 dry-air density across the troposphere and lower/upper stratosphere (0 to 32,000 m).',
    inputs: [
      { key: 'h', symbol: 'h', name: 'Altitude', dimension: 'length', siUnit: 'm', defaultUnit: 'm', defaultValue: 0, min: 0, max: 32000, description: 'Altitude above mean sea level' },
    ],
    output: { symbol: 'rho', name: 'Air Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3' },
    constantsUsed: ['ISA_SEA_LEVEL_TEMP', 'ISA_SEA_LEVEL_PRESSURE', 'ISA_LAPSE_RATE', 'SPECIFIC_GAS_DRY_AIR', 'STANDARD_GRAVITY'],
    validityConditions: ['0 m <= h <= 32,000 m (Troposphere & Stratosphere)'],
    assumptions: ['Dry ideal gas, U.S. Standard Atmosphere 1976 temperature profile'],
    reference: 'U.S. Standard Atmosphere 1976 (NASA-TM-X-74335)',
    provenance: 'verified_engineering',
    verificationStatus: 'verified',
    evaluateSI: ({ h }) => {
      const T0 = SCIENTIFIC_CONSTANTS.ISA_SEA_LEVEL_TEMP.value;
      const P0 = SCIENTIFIC_CONSTANTS.ISA_SEA_LEVEL_PRESSURE.value;
      const L0 = SCIENTIFIC_CONSTANTS.ISA_LAPSE_RATE.value;
      const R = SCIENTIFIC_CONSTANTS.SPECIFIC_GAS_DRY_AIR.value;
      const g = SCIENTIFIC_CONSTANTS.STANDARD_GRAVITY.value;
      const hClamped = Math.max(0, Math.min(32000, h));
      const T11 = T0 - L0 * 11000;
      const P11 = P0 * Math.pow(T11 / T0, g / (R * L0));
      if (hClamped <= 11000) {
        const T = T0 - L0 * hClamped;
        const P = P0 * Math.pow(T / T0, g / (R * L0));
        return P / (R * T);
      }
      if (hClamped <= 20000) {
        const P = P11 * Math.exp((-g * (hClamped - 11000)) / (R * T11));
        return P / (R * T11);
      }
      const P20 = P11 * Math.exp((-g * (20000 - 11000)) / (R * T11));
      const L2 = 0.001; // K/m upper stratosphere warming rate
      const T = T11 + L2 * (hClamped - 20000);
      const P = P20 * Math.pow(T / T11, -g / (R * L2));
      return P / (R * T);
    },
    testCases: [
      { name: 'Sea level', inputsSI: { h: 0 }, expectedSI: 1.225, tolerance: 1e-3 },
      { name: '1000 m altitude', inputsSI: { h: 1000 }, expectedSI: 1.1116, tolerance: 2e-3 },
    ],
  },

  // THERMODYNAMICS & HEAT TRANSFER
  {
    id: 'thermo_sensible_heat',
    name: 'Sensible Thermal Energy',
    domain: 'thermodynamics',
    expression: 'Q = m * c_p * Delta_T',
    description: 'Thermal energy required to raise the temperature of mass m by Delta_T without phase change.',
    inputs: [
      { key: 'm', symbol: 'm', name: 'Mass', dimension: 'mass', siUnit: 'kg', defaultUnit: 'kg', defaultValue: 0.5, min: 0, description: 'Material mass' },
      { key: 'cp', symbol: 'c_p', name: 'Specific Heat Capacity', dimension: 'specific_heat', siUnit: 'J/(kg*K)', defaultUnit: 'J/(kg*K)', defaultValue: 896, min: 1, description: 'Constant-pressure specific heat' },
      { key: 'dT', symbol: 'Delta_T', name: 'Temperature Change', dimension: 'temperature_delta', siUnit: 'dK', defaultUnit: 'dC', defaultValue: 40, description: 'Temperature difference' },
    ],
    output: { symbol: 'Q', name: 'Thermal Energy', dimension: 'energy', siUnit: 'J', defaultUnit: 'kJ' },
    constantsUsed: [],
    validityConditions: ['No phase change in temperature range', 'Constant c_p approximation'],
    assumptions: ['Uniform material temperature distribution'],
    reference: 'Cengel & Boles Thermodynamics',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ m, cp, dT }) => m * cp * dT,
    testCases: [
      { name: '1 kg water +10 K', inputsSI: { m: 1, cp: 4184, dT: 10 }, expectedSI: 41840, tolerance: 1e-6 },
    ],
  },
  {
    id: 'thermo_ideal_gas_density',
    name: 'Ideal Gas Density',
    domain: 'thermodynamics',
    expression: 'rho = P / (R_specific * T)',
    description: 'Gas density computed from absolute static pressure, specific gas constant, and absolute temperature.',
    inputs: [
      { key: 'P', symbol: 'P', name: 'Absolute Pressure', dimension: 'pressure', siUnit: 'Pa', defaultUnit: 'kPa', defaultValue: 101.325, min: 1, description: 'Static absolute pressure' },
      { key: 'R', symbol: 'R_specific', name: 'Specific Gas Constant', dimension: 'specific_heat', siUnit: 'J/(kg*K)', defaultUnit: 'J/(kg*K)', defaultValue: 287.053, min: 1, description: 'Specific gas constant (287.053 for dry air)' },
      { key: 'T', symbol: 'T', name: 'Absolute Temperature', dimension: 'temperature', siUnit: 'K', defaultUnit: 'C', defaultValue: 20, min: 1, description: 'Gas temperature' },
    ],
    output: { symbol: 'rho', name: 'Gas Density', dimension: 'density', siUnit: 'kg/m^3', defaultUnit: 'kg/m^3' },
    constantsUsed: [],
    validityConditions: ['Low to moderate pressures far from condensation (Z approx 1)'],
    assumptions: ['Thermally perfect ideal gas'],
    reference: 'NIST / Cengel & Boles Thermodynamics',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ P, R, T }) => P / (R * T),
    testCases: [
      { name: 'Dry air at 288.15 K, 101325 Pa', inputsSI: { P: 101325, R: 287.052874, T: 288.15 }, expectedSI: 1.225, tolerance: 1e-3 },
    ],
  },
  {
    id: 'thermo_carnot_efficiency',
    name: 'Carnot Theoretical Maximum Efficiency',
    domain: 'thermodynamics',
    expression: 'eta_Carnot = 1 - (T_C / T_H)',
    description: 'Absolute thermodynamic upper bound for a reversible heat engine operating between T_H and T_C.',
    inputs: [
      { key: 'TC', symbol: 'T_C', name: 'Cold Reservoir Temperature', dimension: 'temperature', siUnit: 'K', defaultUnit: 'C', defaultValue: 20, min: 1, description: 'Ambient sink temperature' },
      { key: 'TH', symbol: 'T_H', name: 'Hot Reservoir Temperature', dimension: 'temperature', siUnit: 'K', defaultUnit: 'C', defaultValue: 650, min: 2, description: 'Heat source temperature' },
    ],
    output: { symbol: 'eta_Carnot', name: 'Carnot Efficiency', dimension: 'dimensionless', siUnit: '1', defaultUnit: '%' },
    constantsUsed: [],
    validityConditions: ['T_H > T_C > 0 K'],
    assumptions: ['Reversible ideal cycle; real systems achieve substantially lower efficiency'],
    reference: 'Cengel & Boles Thermodynamics',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ TC, TH }) => {
      if (TC <= 0) throw new Error('Cold reservoir temperature T_C must exceed 0 K.');
      if (TH <= TC) throw new Error('Hot reservoir temperature T_H must exceed cold reservoir temperature T_C.');
      return 1 - TC / TH;
    },
    testCases: [
      { name: '300 K to 600 K', inputsSI: { TC: 300, TH: 600 }, expectedSI: 0.5, tolerance: 1e-9 },
    ],
  },
  {
    id: 'heat_fourier_conduction',
    name: '1D Steady-State Thermal Conduction (Fourier)',
    domain: 'heat_transfer',
    expression: 'Q_dot = (k * A * Delta_T) / t',
    description: 'Heat transfer rate conducted across a flat wall or thermal shield of thickness t and conductivity k.',
    inputs: [
      { key: 'k', symbol: 'k', name: 'Thermal Conductivity', dimension: 'thermal_conductivity', siUnit: 'W/(m*K)', defaultUnit: 'W/(m*K)', defaultValue: 167, min: 0.001, description: 'Material thermal conductivity' },
      { key: 'A', symbol: 'A', name: 'Conducting Area', dimension: 'area', siUnit: 'm^2', defaultUnit: 'cm^2', defaultValue: 100, min: 1e-6, description: 'Area normal to heat flow' },
      { key: 'dT', symbol: 'Delta_T', name: 'Temperature Gradient Delta', dimension: 'temperature_delta', siUnit: 'dK', defaultUnit: 'dC', defaultValue: 60, min: 0, description: 'Surface-to-surface temperature drop' },
      { key: 't', symbol: 't', name: 'Wall Thickness', dimension: 'length', siUnit: 'm', defaultUnit: 'mm', defaultValue: 2, min: 1e-6, description: 'Thickness along heat path' },
    ],
    output: { symbol: 'Q_dot', name: 'Heat Transfer Rate', dimension: 'power', siUnit: 'W', defaultUnit: 'W' },
    constantsUsed: [],
    validityConditions: ['Steady-state 1D conduction', 'Constant isotropic k'],
    assumptions: ['No internal heat generation; uniform face temperatures'],
    reference: 'Incropera & DeWitt Fundamentals of Heat and Mass Transfer',
    provenance: 'theoretical',
    verificationStatus: 'verified',
    evaluateSI: ({ k, A, dT, t }) => (k * A * dT) / t,
    testCases: [
      { name: '1D wall conduction', inputsSI: { k: 100, A: 0.01, dT: 50, t: 0.01 }, expectedSI: 5000, tolerance: 1e-6 },
    ],
  },
];
