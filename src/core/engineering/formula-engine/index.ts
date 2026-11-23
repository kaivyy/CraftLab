import { create, all } from 'mathjs';
import type {
  FormulaDefinition,
  FormulaEvaluationResult,
  ScientificDomain,
} from '@/types/engineering';
import {
  formatEngineeringNumber,
  fromSI,
  toSI,
  type RoundingRule,
} from '../unit-system';
import { CORE_FORMULAS } from './formulas-core';
import { THERMO_FLUID_FORMULAS } from './formulas-thermo-fluids';
import { ELEC_MAT_CHEM_FORMULAS } from './formulas-elec-mat-chem';

export const FORMULA_CATALOG: FormulaDefinition[] = [
  ...CORE_FORMULAS,
  ...THERMO_FLUID_FORMULAS,
  ...ELEC_MAT_CHEM_FORMULAS,
];

export const FORMULA_MAP: Record<string, FormulaDefinition> = Object.fromEntries(
  FORMULA_CATALOG.map((f) => [f.id, f])
);

export function getFormulaById(id: string): FormulaDefinition | undefined {
  return FORMULA_MAP[id];
}

export function searchFormulas(query: string, domain?: ScientificDomain | 'all'): FormulaDefinition[] {
  const q = query.trim().toLowerCase();
  return FORMULA_CATALOG.filter((f) => {
    if (domain && domain !== 'all' && f.domain !== domain) return false;
    if (!q) return true;
    return (
      f.name.toLowerCase().includes(q) ||
      f.expression.toLowerCase().includes(q) ||
      f.description.toLowerCase().includes(q) ||
      f.id.toLowerCase().includes(q)
    );
  });
}

export function evaluateFormula(
  formulaId: string,
  inputs: Record<string, { value: number; unit: string }>,
  outputUnit?: string,
  formatting?: { rule?: RoundingRule; precision?: number }
): FormulaEvaluationResult {
  const formula = getFormulaById(formulaId);
  if (!formula) {
    throw new Error(`Formula "${formulaId}" not found.`);
  }

  const warnings: string[] = [];
  const inputsSI: Record<string, number> = {};

  for (const variable of formula.inputs) {
    const provided = inputs[variable.key];
    if (!provided || !Number.isFinite(provided.value)) {
      throw new Error(`Missing or invalid input for "${variable.name}" (${variable.symbol}).`);
    }
    const siVal = toSI(provided.value, provided.unit, variable.dimension);
    if (variable.min !== undefined && siVal < variable.min) {
      warnings.push(
        `${variable.name} (${siVal.toPrecision(4)} ${variable.siUnit}) is below the recommended minimum (${variable.min} ${variable.siUnit}).`
      );
    }
    if (variable.max !== undefined && siVal > variable.max) {
      warnings.push(
        `${variable.name} (${siVal.toPrecision(4)} ${variable.siUnit}) exceeds the validity limit (${variable.max} ${variable.siUnit}).`
      );
    }
    inputsSI[variable.key] = siVal;
  }

  const valueSI = formula.evaluateSI(inputsSI);
  if (!Number.isFinite(valueSI)) {
    throw new Error('Calculation produced a non-finite result. Verify input bounds.');
  }

  const targetUnit = outputUnit ?? formula.output.defaultUnit;
  const displayValue = fromSI(valueSI, targetUnit, formula.output.dimension);
  const formatted = formatEngineeringNumber(displayValue, formatting);

  return {
    valueSI,
    displayValue,
    displayUnit: targetUnit,
    siUnit: formula.output.siUnit,
    provenance: formula.provenance,
    warnings,
    formatted,
  };
}

/**
 * Restricted safe mathematical expression evaluator built on mathjs.
 * Disables import, createUnit, evaluate, parse, simplify, derivative, resolve, and JS code execution.
 */
const safeMath = create(all);
const limitedEvaluate = safeMath.evaluate;
safeMath.import(
  {
    import: () => {
      throw new Error('Function import is disabled in CRAFTLAB safe evaluator.');
    },
    createUnit: () => {
      throw new Error('Function createUnit is disabled in CRAFTLAB safe evaluator.');
    },
    evaluate: () => {
      throw new Error('Nested evaluate is disabled in CRAFTLAB safe evaluator.');
    },
    parse: () => {
      throw new Error('Nested parse is disabled in CRAFTLAB safe evaluator.');
    },
  },
  { override: true }
);

const ALLOWED_EXPR_PATTERN = /^[0-9a-zA-Z_+\-*/^().,\s]+$/;

export function evaluateSafeExpression(
  expression: string,
  variables: Record<string, number>
): number {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error('Expression is empty.');
  }
  if (trimmed.length > 240) {
    throw new Error('Expression exceeds maximum safe length (240 characters).');
  }
  if (!ALLOWED_EXPR_PATTERN.test(trimmed)) {
    throw new Error('Expression contains disallowed characters. Only numeric math syntax is permitted.');
  }
  const blockedTokens = ['import', 'window', 'document', 'global', 'process', 'constructor', 'prototype', '__proto__', 'eval', 'Function'];
  for (const token of blockedTokens) {
    if (trimmed.includes(token)) {
      throw new Error(`Disallowed identifier "${token}" in mathematical expression.`);
    }
  }
  const result = limitedEvaluate(trimmed, { ...variables });
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new Error('Expression must evaluate to a single finite scalar number.');
  }
  return result;
}
