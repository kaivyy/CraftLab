import { describe, expect, it } from 'vitest';
import {
  areUnitsCompatible,
  convertUnit,
  DimensionalMismatchError,
  formatEngineeringNumber,
  fromSI,
  toSI,
} from '@/core/engineering/unit-system';

describe('Unit and Dimensional Analysis Engine', () => {
  it('converts length, mass, force, pressure, energy, power, velocity, and angular units accurately', () => {
    expect(convertUnit(1450, 'mm', 'm')).toBeCloseTo(1.45, 9);
    expect(convertUnit(2.5, 'kg', 'g')).toBeCloseTo(2500, 9);
    expect(convertUnit(1.2, 'kN', 'N')).toBeCloseTo(1200, 9);
    expect(convertUnit(1, 'bar', 'kPa')).toBeCloseTo(100, 9);
    expect(convertUnit(1, 'Wh', 'J')).toBeCloseTo(3600, 9);
    expect(convertUnit(2.5, 'kW', 'W')).toBeCloseTo(2500, 9);
    expect(convertUnit(108, 'km/h', 'm/s')).toBeCloseTo(30, 9);
    expect(convertUnit(180, 'deg', 'rad')).toBeCloseTo(Math.PI, 9);
    expect(convertUnit(600, 'RPM', 'rad/s')).toBeCloseTo(20 * Math.PI, 6);
  });

  it('handles non-linear temperature conversions between C, K, and F', () => {
    expect(toSI(0, 'C', 'temperature')).toBeCloseTo(273.15, 6);
    expect(fromSI(288.15, 'C', 'temperature')).toBeCloseTo(15, 6);
    expect(convertUnit(100, 'C', 'F')).toBeCloseTo(212, 6);
    expect(convertUnit(32, 'F', 'C')).toBeCloseTo(0, 6);
  });

  it('throws DimensionalMismatchError when mixing incompatible dimensions', () => {
    expect(areUnitsCompatible('mm', 'km')).toBe(true);
    expect(areUnitsCompatible('mm', 'kg')).toBe(false);
    expect(() => convertUnit(10, 'mm', 'kg')).toThrow(DimensionalMismatchError);
    expect(() => toSI(5, 'V', 'current')).toThrow(DimensionalMismatchError);
  });

  it('formats numbers according to significant figures and fixed decimal rules', () => {
    expect(formatEngineeringNumber(12.3456, { rule: 'significant_figures', precision: 4 })).toBe('12.35');
    expect(formatEngineeringNumber(12.3456, { rule: 'fixed_decimals', precision: 2 })).toBe('12.35');
  });
});
