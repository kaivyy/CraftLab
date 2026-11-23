import type { DimensionKey, UnitDefinition } from '@/types/engineering';

export class DimensionalMismatchError extends Error {
  public readonly expectedDimension: DimensionKey;
  public readonly actualDimension: DimensionKey;

  constructor(fromUnit: string, toUnit: string, actual: DimensionKey, expected: DimensionKey) {
    super(
      `Incompatible physical dimensions: cannot convert "${fromUnit}" (${actual}) to "${toUnit}" (${expected}).`
    );
    this.name = 'DimensionalMismatchError';
    this.actualDimension = actual;
    this.expectedDimension = expected;
  }
}

export const UNITS: Record<string, UnitDefinition> = {
  // Length (SI: m)
  mm: { id: 'mm', symbol: 'mm', name: 'Millimeter', dimension: 'length', toSI: 1e-3 },
  cm: { id: 'cm', symbol: 'cm', name: 'Centimeter', dimension: 'length', toSI: 1e-2 },
  m: { id: 'm', symbol: 'm', name: 'Meter', dimension: 'length', toSI: 1 },
  km: { id: 'km', symbol: 'km', name: 'Kilometer', dimension: 'length', toSI: 1e3 },

  // Area (SI: m^2)
  'mm^2': { id: 'mm^2', symbol: 'mm^2', name: 'Square Millimeter', dimension: 'area', toSI: 1e-6 },
  'cm^2': { id: 'cm^2', symbol: 'cm^2', name: 'Square Centimeter', dimension: 'area', toSI: 1e-4 },
  'dm^2': { id: 'dm^2', symbol: 'dm^2', name: 'Square Decimeter', dimension: 'area', toSI: 1e-2 },
  'm^2': { id: 'm^2', symbol: 'm^2', name: 'Square Meter', dimension: 'area', toSI: 1 },

  // Volume (SI: m^3)
  mL: { id: 'mL', symbol: 'mL', name: 'Milliliter', dimension: 'volume', toSI: 1e-6 },
  L: { id: 'L', symbol: 'L', name: 'Liter', dimension: 'volume', toSI: 1e-3 },
  'm^3': { id: 'm^3', symbol: 'm^3', name: 'Cubic Meter', dimension: 'volume', toSI: 1 },

  // Mass (SI: kg)
  mg: { id: 'mg', symbol: 'mg', name: 'Milligram', dimension: 'mass', toSI: 1e-6 },
  g: { id: 'g', symbol: 'g', name: 'Gram', dimension: 'mass', toSI: 1e-3 },
  kg: { id: 'kg', symbol: 'kg', name: 'Kilogram', dimension: 'mass', toSI: 1 },

  // Time (SI: s)
  ms: { id: 'ms', symbol: 'ms', name: 'Millisecond', dimension: 'time', toSI: 1e-3 },
  s: { id: 's', symbol: 's', name: 'Second', dimension: 'time', toSI: 1 },
  min: { id: 'min', symbol: 'min', name: 'Minute', dimension: 'time', toSI: 60 },
  h: { id: 'h', symbol: 'h', name: 'Hour', dimension: 'time', toSI: 3600 },

  // Force (SI: N)
  N: { id: 'N', symbol: 'N', name: 'Newton', dimension: 'force', toSI: 1 },
  kN: { id: 'kN', symbol: 'kN', name: 'Kilonewton', dimension: 'force', toSI: 1e3 },

  // Pressure / Stress (SI: Pa)
  Pa: { id: 'Pa', symbol: 'Pa', name: 'Pascal', dimension: 'pressure', toSI: 1 },
  kPa: { id: 'kPa', symbol: 'kPa', name: 'Kilopascal', dimension: 'pressure', toSI: 1e3 },
  MPa: { id: 'MPa', symbol: 'MPa', name: 'Megapascal', dimension: 'pressure', toSI: 1e6 },
  GPa: { id: 'GPa', symbol: 'GPa', name: 'Gigapascal', dimension: 'pressure', toSI: 1e9 },
  bar: { id: 'bar', symbol: 'bar', name: 'Bar', dimension: 'pressure', toSI: 1e5 },

  // Energy (SI: J)
  J: { id: 'J', symbol: 'J', name: 'Joule', dimension: 'energy', toSI: 1 },
  kJ: { id: 'kJ', symbol: 'kJ', name: 'Kilojoule', dimension: 'energy', toSI: 1e3 },
  Wh: { id: 'Wh', symbol: 'Wh', name: 'Watt-hour', dimension: 'energy', toSI: 3600 },
  kWh: { id: 'kWh', symbol: 'kWh', name: 'Kilowatt-hour', dimension: 'energy', toSI: 3.6e6 },

  // Power (SI: W)
  W: { id: 'W', symbol: 'W', name: 'Watt', dimension: 'power', toSI: 1 },
  kW: { id: 'kW', symbol: 'kW', name: 'Kilowatt', dimension: 'power', toSI: 1e3 },

  // Temperature (SI: K)
  K: {
    id: 'K',
    symbol: 'K',
    name: 'Kelvin',
    dimension: 'temperature',
    toSI: 1,
    convertToSI: (v) => v,
    convertFromSI: (v) => v,
  },
  C: {
    id: 'C',
    symbol: 'degC',
    name: 'Celsius',
    dimension: 'temperature',
    toSI: 1,
    convertToSI: (v) => v + 273.15,
    convertFromSI: (v) => v - 273.15,
  },
  F: {
    id: 'F',
    symbol: 'degF',
    name: 'Fahrenheit',
    dimension: 'temperature',
    toSI: 5 / 9,
    convertToSI: (v) => (v - 32) * (5 / 9) + 273.15,
    convertFromSI: (v) => (v - 273.15) * (9 / 5) + 32,
  },

  // Temperature difference (SI: K)
  dK: { id: 'dK', symbol: 'K', name: 'Kelvin Delta', dimension: 'temperature_delta', toSI: 1 },
  dC: { id: 'dC', symbol: 'degC', name: 'Celsius Delta', dimension: 'temperature_delta', toSI: 1 },
  dF: { id: 'dF', symbol: 'degF', name: 'Fahrenheit Delta', dimension: 'temperature_delta', toSI: 5 / 9 },

  // Electrical
  V: { id: 'V', symbol: 'V', name: 'Volt', dimension: 'voltage', toSI: 1 },
  A: { id: 'A', symbol: 'A', name: 'Ampere', dimension: 'current', toSI: 1 },
  mA: { id: 'mA', symbol: 'mA', name: 'Milliampere', dimension: 'current', toSI: 1e-3 },
  Ah: { id: 'Ah', symbol: 'Ah', name: 'Ampere-hour', dimension: 'charge', toSI: 3600 },
  mAh: { id: 'mAh', symbol: 'mAh', name: 'Milliampere-hour', dimension: 'charge', toSI: 3.6 },
  C_charge: { id: 'C_charge', symbol: 'C', name: 'Coulomb', dimension: 'charge', toSI: 1 },
  Ohm: { id: 'Ohm', symbol: 'Ohm', name: 'Ohm', dimension: 'resistance', toSI: 1 },
  kOhm: { id: 'kOhm', symbol: 'kOhm', name: 'Kilo-ohm', dimension: 'resistance', toSI: 1e3 },

  // Velocity (SI: m/s)
  'm/s': { id: 'm/s', symbol: 'm/s', name: 'Meters per Second', dimension: 'velocity', toSI: 1 },
  'km/h': { id: 'km/h', symbol: 'km/h', name: 'Kilometers per Hour', dimension: 'velocity', toSI: 1 / 3.6 },

  // Acceleration (SI: m/s^2)
  'm/s^2': { id: 'm/s^2', symbol: 'm/s^2', name: 'Meters per Second Squared', dimension: 'acceleration', toSI: 1 },
  g_acc: { id: 'g_acc', symbol: 'g', name: 'Standard Gravity Multiple', dimension: 'acceleration', toSI: 9.80665 },

  // Angle (SI: rad)
  rad: { id: 'rad', symbol: 'rad', name: 'Radian', dimension: 'angle', toSI: 1 },
  deg: { id: 'deg', symbol: 'deg', name: 'Degree', dimension: 'angle', toSI: Math.PI / 180 },

  // Angular Velocity (SI: rad/s)
  'rad/s': { id: 'rad/s', symbol: 'rad/s', name: 'Radians per Second', dimension: 'angular_velocity', toSI: 1 },
  RPM: { id: 'RPM', symbol: 'RPM', name: 'Revolutions per Minute', dimension: 'angular_velocity', toSI: (2 * Math.PI) / 60 },

  // Density (SI: kg/m^3)
  'kg/m^3': { id: 'kg/m^3', symbol: 'kg/m^3', name: 'Kilograms per Cubic Meter', dimension: 'density', toSI: 1 },
  'g/cm^3': { id: 'g/cm^3', symbol: 'g/cm^3', name: 'Grams per Cubic Centimeter', dimension: 'density', toSI: 1000 },

  // Viscosity (SI: Pa*s)
  'Pa*s': { id: 'Pa*s', symbol: 'Pa*s', name: 'Pascal-second', dimension: 'viscosity_dynamic', toSI: 1 },
  'mPa*s': { id: 'mPa*s', symbol: 'mPa*s', name: 'Millipascal-second', dimension: 'viscosity_dynamic', toSI: 1e-3 },

  // Flow
  'kg/s': { id: 'kg/s', symbol: 'kg/s', name: 'Kilograms per Second', dimension: 'mass_flow', toSI: 1 },
  'g/s': { id: 'g/s', symbol: 'g/s', name: 'Grams per Second', dimension: 'mass_flow', toSI: 1e-3 },
  'm^3/s': { id: 'm^3/s', symbol: 'm^3/s', name: 'Cubic Meters per Second', dimension: 'volumetric_flow', toSI: 1 },
  'L/min': { id: 'L/min', symbol: 'L/min', name: 'Liters per Minute', dimension: 'volumetric_flow', toSI: 1e-3 / 60 },

  // Torque & Momentum
  'N*m': { id: 'N*m', symbol: 'N*m', name: 'Newton-meter', dimension: 'torque', toSI: 1 },
  'kg*m/s': { id: 'kg*m/s', symbol: 'kg*m/s', name: 'Kilogram-meter per Second', dimension: 'momentum', toSI: 1 },

  // Thermal material properties
  'J/(kg*K)': { id: 'J/(kg*K)', symbol: 'J/(kg*K)', name: 'Specific Heat Capacity', dimension: 'specific_heat', toSI: 1 },
  'W/(m*K)': { id: 'W/(m*K)', symbol: 'W/(m*K)', name: 'Thermal Conductivity', dimension: 'thermal_conductivity', toSI: 1 },
  '1/K': { id: '1/K', symbol: '1/K', name: 'Thermal Expansion Coefficient', dimension: 'thermal_expansion', toSI: 1 },
  'um/(m*K)': { id: 'um/(m*K)', symbol: 'um/(m*K)', name: 'Micrometers per Meter-Kelvin', dimension: 'thermal_expansion', toSI: 1e-6 },

  // Chemistry
  'g/mol': { id: 'g/mol', symbol: 'g/mol', name: 'Grams per Mole', dimension: 'molar_mass', toSI: 1e-3 },
  'kg/mol': { id: 'kg/mol', symbol: 'kg/mol', name: 'Kilograms per Mole', dimension: 'molar_mass', toSI: 1 },
  'mol/L': { id: 'mol/L', symbol: 'mol/L', name: 'Molarity (mol/L)', dimension: 'concentration', toSI: 1e3 },
  'mol/m^3': { id: 'mol/m^3', symbol: 'mol/m^3', name: 'Moles per Cubic Meter', dimension: 'concentration', toSI: 1 },

  // Wing loading
  'N/m^2': { id: 'N/m^2', symbol: 'N/m^2', name: 'Newtons per Square Meter', dimension: 'wing_loading', toSI: 1 },
  'g/dm^2': { id: 'g/dm^2', symbol: 'g/dm^2', name: 'Grams per Square Decimeter', dimension: 'wing_loading', toSI: 0.980665 },
  'kg/m^2': { id: 'kg/m^2', symbol: 'kg/m^2', name: 'Kilograms per Square Meter', dimension: 'wing_loading', toSI: 9.80665 },

  // Dimensionless
  '1': { id: '1', symbol: '-', name: 'Dimensionless', dimension: 'dimensionless', toSI: 1 },
  '%': { id: '%', symbol: '%', name: 'Percent', dimension: 'dimensionless', toSI: 0.01 },
};

export function getUnit(unitId: string): UnitDefinition {
  const unit = UNITS[unitId];
  if (!unit) {
    throw new Error(`Unknown unit identifier: "${unitId}".`);
  }
  return unit;
}

export function getUnitsForDimension(dimension: DimensionKey): UnitDefinition[] {
  return Object.values(UNITS).filter((u) => u.dimension === dimension);
}

export function areUnitsCompatible(unitA: string, unitB: string): boolean {
  const a = getUnit(unitA);
  const b = getUnit(unitB);
  return a.dimension === b.dimension;
}

export function toSI(value: number, unitId: string, expectedDimension?: DimensionKey): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid numeric value: ${value}`);
  }
  const unit = getUnit(unitId);
  if (expectedDimension && unit.dimension !== expectedDimension) {
    throw new DimensionalMismatchError(unitId, expectedDimension, unit.dimension, expectedDimension);
  }
  if (unit.convertToSI) {
    return unit.convertToSI(value);
  }
  return value * unit.toSI;
}

export function fromSI(siValue: number, targetUnitId: string, sourceDimension?: DimensionKey): number {
  if (!Number.isFinite(siValue)) {
    throw new Error(`Invalid SI value: ${siValue}`);
  }
  const unit = getUnit(targetUnitId);
  if (sourceDimension && unit.dimension !== sourceDimension) {
    throw new DimensionalMismatchError(sourceDimension, targetUnitId, sourceDimension, unit.dimension);
  }
  if (unit.convertFromSI) {
    return unit.convertFromSI(siValue);
  }
  return siValue / unit.toSI;
}

export function convertUnit(value: number, fromUnitId: string, toUnitId: string): number {
  const from = getUnit(fromUnitId);
  const to = getUnit(toUnitId);
  if (from.dimension !== to.dimension) {
    throw new DimensionalMismatchError(fromUnitId, toUnitId, from.dimension, to.dimension);
  }
  const si = toSI(value, fromUnitId);
  return fromSI(si, toUnitId);
}

export type RoundingRule = 'significant_figures' | 'fixed_decimals';

export function formatEngineeringNumber(
  value: number,
  options: { rule?: RoundingRule; precision?: number } = {}
): string {
  if (!Number.isFinite(value)) return 'NaN';
  if (Object.is(value, -0) || Math.abs(value) < 1e-15) return '0';
  const rule = options.rule ?? 'significant_figures';
  const precision = Math.max(1, Math.min(10, options.precision ?? 4));

  if (Math.abs(value) >= 1e6 || (Math.abs(value) > 0 && Math.abs(value) < 1e-3)) {
    return value.toExponential(Math.max(1, precision - 1));
  }

  if (rule === 'fixed_decimals') {
    return value.toFixed(precision);
  }

  return Number(value.toPrecision(precision)).toString();
}
