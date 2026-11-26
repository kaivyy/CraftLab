import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FORMULA_CATALOG } from '@/core/engineering/formula-engine';
import { CONSTANT_LIST } from '@/core/engineering/constants';
import {
  formatUnitLabel,
  MathFormula,
  MathSymbol,
  RichMathText,
  SciValue,
} from '@/components/ui/MathFormula';

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const text = (markup: string) => markup.replace(/<[^>]+>/g, '');

describe('formatUnitLabel', () => {
  it('formats display units without touching ids', () => {
    expect(formatUnitLabel('m/s^2')).toBe('m/s²');
    expect(formatUnitLabel('kg/m^3')).toBe('kg/m³');
    expect(formatUnitLabel('W/(m^2*K^4)')).toBe('W/(m²·K⁴)');
    expect(formatUnitLabel('degC')).toBe('°C');
    expect(formatUnitLabel('Ohm')).toBe('Ω');
    expect(formatUnitLabel('um/(m*K)')).toBe('μm/(m·K)');
    expect(formatUnitLabel('deg')).toBe('°');
  });
});

describe('MathFormula', () => {
  it('renders powers as superscripts', () => {
    const m = html(<MathFormula expr="2^2" />);
    expect(m).toContain('<sup');
    expect(text(m)).toBe('22');
  });

  it('renders roots, subscripts and Greek letters', () => {
    const m = html(<MathFormula expr="u_c = sqrt(u_1^2 + u_2^2)" />);
    expect(m).toContain('√');
    expect(m).toContain('<sub');
    expect(m).toContain('<sup');
    expect(text(m)).not.toMatch(/\^|sqrt\(/);
    expect(text(html(<MathFormula expr="q = 0.5 * rho * V^2" />))).toContain('ρ');
  });

  it('renders every catalog formula with no raw caret or sqrt', () => {
    for (const f of FORMULA_CATALOG) {
      for (const variant of ['display', 'inline'] as const) {
        const t = text(html(<MathFormula expr={f.expression} variant={variant} />));
        expect(t, f.id).not.toMatch(/\^|sqrt\(|\*/);
      }
    }
  });

  it('handles camshaft equations', () => {
    const exprs = [
      'rho_pitch = [(R_0 + s)^2 + v^2]^1.5 / [(R_0 + s)^2 + 2 * v^2 - (R_0 + s) * a] > R_r',
      "sigma_H = sqrt((F * E') / (pi * L * R_eq))",
      'omega = sqrt(F_s / (m_eq * |a_neg|))',
      'theta_twist = (T * L) / ((G * pi / 32) * (D^4 - d^4))',
    ];
    for (const e of exprs) {
      expect(text(html(<MathFormula expr={e} />)), e).not.toMatch(/\^|sqrt\(/);
    }
  });

  it('never throws on partial input', () => {
    for (const e of ['', '2^', 'sqrt(', '(x + ', ')', '^^', '|a', '1 +/- ']) {
      expect(() => html(<MathFormula expr={e} />)).not.toThrow();
    }
  });
});

describe('symbols and prose', () => {
  it('renders symbols and scientific values', () => {
    expect(html(<MathSymbol symbol="Delta_T" />)).toContain('Δ');
    expect(html(<MathSymbol symbol="m_dot" />)).toContain('·');
    const sci = html(<SciValue value={5.670374419e-8} />);
    expect(sci).toContain('× 10');
    expect(sci).toContain('−8');
  });

  it('formats prose and constants', () => {
    const t = html(<RichMathText text="Standard gravity g_0 = 9.80665 m/s^2, T_H >= T_C" />);
    expect(t).toContain('<sub');
    expect(t).toContain('<sup');
    expect(text(t)).not.toMatch(/\^/);
    for (const c of CONSTANT_LIST) {
      expect(text(html(<MathSymbol symbol={c.symbol} />))).not.toContain('_');
    }
  });
});
