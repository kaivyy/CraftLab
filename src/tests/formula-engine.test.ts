import { describe, expect, it } from 'vitest';
import {
  evaluateFormula,
  evaluateSafeExpression,
  FORMULA_CATALOG,
} from '@/core/engineering/formula-engine';

describe('Scientific Formula Engine', () => {
  it('passes all built-in scientific verification test cases across all domains', () => {
    expect(FORMULA_CATALOG.length).toBeGreaterThanOrEqual(20);
    for (const formula of FORMULA_CATALOG) {
      expect(formula.testCases.length).toBeGreaterThan(0);
      for (const tc of formula.testCases) {
        const resultSI = formula.evaluateSI(tc.inputsSI);
        expect(Math.abs(resultSI - tc.expectedSI)).toBeLessThanOrEqual(tc.tolerance);
      }
    }
  });

  it('evaluates unit-aware formulas and converts inputs/outputs cleanly', () => {
    const res = evaluateFormula(
      'aero_mac',
      {
        c_r: { value: 600, unit: 'mm' },
        c_t: { value: 0, unit: 'mm' },
      },
      'mm'
    );
    expect(res.displayValue).toBeCloseTo(400, 6);
    expect(res.valueSI).toBeCloseTo(0.4, 6);
  });

  it('evaluates safe scalar expressions and blocks arbitrary code execution attempts', () => {
    expect(evaluateSafeExpression('0.5 * 1.225 * 40^2', {})).toBeCloseTo(980, 6);
    expect(evaluateSafeExpression('a * b + 10', { a: 3, b: 4 })).toBeCloseTo(22, 6);
    expect(() => evaluateSafeExpression('import("fs")', {})).toThrow();
    expect(() => evaluateSafeExpression('window.alert(1)', {})).toThrow();
    expect(() => evaluateSafeExpression('constructor.constructor("return 1")()', {})).toThrow();
  });
});
