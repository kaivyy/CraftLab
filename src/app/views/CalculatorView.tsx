import React, { useEffect, useMemo, useState } from 'react';
import { Download, Play, Save, Search } from 'lucide-react';
import {
  SCIENTIFIC_DOMAIN_LABELS,
  type ScientificDomain,
} from '@/types/engineering';
import {
  evaluateFormula,
  evaluateSafeExpression,
  FORMULA_CATALOG,
  searchFormulas,
} from '@/core/engineering/formula-engine';
import { convertUnit, formatEngineeringNumber, getUnitsForDimension, toSI } from '@/core/engineering/unit-system';
import { evaluateFormulaInputHealth } from '@/core/engineering/validation/designHealth';
import { useLanguage } from '@/core/i18n';
import { useAppStore } from '@/stores/useAppStore';
import {
  AlertBanner,
  EmptyState,
  FitStatusBadge,
  Panel,
  ProvenanceTag,
  ResetButton,
} from '@/components/ui/CadPrimitives';
import { formatUnitLabel, MathFormula, MathSymbol, RichMathText } from '@/components/ui/MathFormula';

export function CalculatorView() {
  const { calcHistory, recordCalculation, preferences, activeProjectId } = useAppStore();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState<ScientificDomain | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string>(FORMULA_CATALOG[0].id);

  // Per-formula variable values & selected units
  const [inputs, setInputs] = useState<Record<string, { value: number; unit: string }>>({});
  const [outputUnit, setOutputUnit] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string>('');

  // Safe Custom Calculation Sheet state (no eval/Function)
  const [customExpr, setCustomExpr] = useState('0.5 * rho * v^2 * S * CL');
  const [customVars, setCustomVars] = useState<Array<{ name: string; value: number }>>([
    { name: 'rho', value: 1.225 },
    { name: 'v', value: 45 },
    { name: 'S', value: 0.52 },
    { name: 'CL', value: 0.42 },
  ]);

  const filtered = useMemo(() => searchFormulas(query, domain), [query, domain]);
  const formula = useMemo(
    () => FORMULA_CATALOG.find((f) => f.id === selectedId) ?? FORMULA_CATALOG[0],
    [selectedId]
  );

  const buildFormulaInitialInputs = (
    targetFormula: typeof formula,
    lenUnit: string,
    massUnit: string
  ) => {
    const initial: Record<string, { value: number; unit: string }> = {};
    for (const v of targetFormula.inputs) {
      let unit = v.defaultUnit;
      let val = v.defaultValue ?? 1;
      if (v.dimension === 'length' && lenUnit !== v.defaultUnit) {
        unit = lenUnit;
        val = Number(convertUnit(val, v.defaultUnit, unit).toPrecision(6));
      } else if (v.dimension === 'mass' && massUnit !== v.defaultUnit) {
        unit = massUnit;
        val = Number(convertUnit(val, v.defaultUnit, unit).toPrecision(6));
      }
      initial[v.key] = { value: val, unit };
    }
    return initial;
  };

  useEffect(() => {
    setInputs(
      buildFormulaInitialInputs(formula, preferences.lengthDisplayUnit, preferences.massDisplayUnit)
    );
    let outUnit = formula.output.defaultUnit;
    if (formula.output.dimension === 'length') outUnit = preferences.lengthDisplayUnit;
    else if (formula.output.dimension === 'mass') outUnit = preferences.massDisplayUnit;
    setOutputUnit(outUnit);
    setSavedNotice('');
  }, [formula, preferences.lengthDisplayUnit, preferences.massDisplayUnit]);

  const evalOutput = useMemo(() => {
    if (formula.inputs.some((v) => inputs[v.key] === undefined)) return null;
    const validOutUnits = getUnitsForDimension(formula.output.dimension);
    const effectiveOutUnit = validOutUnits.some((u) => u.id === outputUnit)
      ? outputUnit
      : formula.output.defaultUnit;
    try {
      const res = evaluateFormula(formula.id, inputs, effectiveOutUnit, {
        rule: preferences.roundingRule,
        precision: preferences.precisionDigits,
      });
      return { ok: true as const, res };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : t('Invalid calculation inputs.', 'Input perhitungan tidak valid.'),
      };
    }
  }, [formula, inputs, outputUnit, preferences, t]);

  const customEval = useMemo(() => {
    try {
      const scope = Object.fromEntries(customVars.map((v) => [v.name.trim(), v.value]));
      const val = evaluateSafeExpression(customExpr, scope);
      return { ok: true as const, value: val };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : t('Invalid expression.', 'Ekspresi tidak valid.'),
      };
    }
  }, [customExpr, customVars, t]);

  const handleSave = async () => {
    if (!evalOutput?.ok) return;
    await recordCalculation({
      id: `calc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      formulaId: formula.id,
      formulaName: formula.name,
      inputs,
      resultValue: evalOutput.res.displayValue,
      resultUnit: evalOutput.res.displayUnit,
      provenance: evalOutput.res.provenance,
      projectId: activeProjectId ?? undefined,
    });
    setSavedNotice(t('Calculation recorded to local history.', 'Kalkulasi tersimpan di riwayat lokal.'));
  };

  const handleExportReport = () => {
    if (!evalOutput?.ok) return;
    const lines = [
      `# CRAFTLAB Engineering Calculation Report`,
      `Date: ${new Date().toISOString()}`,
      `Formula: ${formula.name} (${formula.id})`,
      `Equation: ${formula.expression}`,
      `Provenance: ${formula.provenance}`,
      `Reference: ${formula.reference}`,
      ``,
      `## Inputs`,
      ...formula.inputs.map(
        (v) => `- ${v.name} (${v.symbol}): ${inputs[v.key]?.value} ${inputs[v.key]?.unit}`
      ),
      ``,
      `## Result`,
      `- ${formula.output.name} (${formula.output.symbol}): ${evalOutput.res.formatted} ${evalOutput.res.displayUnit} (SI: ${evalOutput.res.valueSI} ${evalOutput.res.siUnit})`,
      ``,
      `## Assumptions`,
      ...formula.assumptions.map((a) => `- ${a}`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `craftlab-${formula.id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const resetFormulaInputs = () => {
    setInputs(
      buildFormulaInitialInputs(formula, preferences.lengthDisplayUnit, preferences.massDisplayUnit)
    );
    let outUnit = formula.output.defaultUnit;
    if (formula.output.dimension === 'length') outUnit = preferences.lengthDisplayUnit;
    else if (formula.output.dimension === 'mass') outUnit = preferences.massDisplayUnit;
    setOutputUnit(outUnit);
    setSavedNotice(t('Inputs reset to scientific baseline values.', 'Input direset ke nilai standar ilmiah.'));
  };

  const resetCustomSheet = () => {
    setCustomExpr('0.5 * rho * v^2 * S * CL');
    setCustomVars([
      { name: 'rho', value: 1.225 },
      { name: 'v', value: 45 },
      { name: 'S', value: 0.52 },
      { name: 'CL', value: 0.42 },
    ]);
  };

  const outputUnits = getUnitsForDimension(formula.output.dimension);

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="border-b border-[#292929] pb-3">
        <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
          {t('Global Engineering Calculator', 'Kalkulator Teknik Global')}
        </h1>
        <p className="text-xs text-[#A1A1AA] mt-0.5">
          {t(
            'Unit-aware scientific formula engine with SI dimensional analysis, explicit equations, assumptions, and restricted safe expression sheet.',
            'Mesin rumus ilmiah sadar-satuan dengan analisis dimensi SI, persamaan eksplisit, asumsi, dan lembar ekspresi matematika aman.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Formula Selector */}
        <div className="lg:col-span-4 space-y-3">
          <Panel
            title={t('Formula Catalog', 'Katalog Rumus')}
            subtitle={t(`${filtered.length} matching formulas`, `${filtered.length} rumus cocok`)}
          >
            <div className="space-y-2 mb-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <label htmlFor="calc-search" className="sr-only">
                  {t('Search engineering formulas', 'Cari rumus teknik')}
                </label>
                <input
                  id="calc-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('Search formula, symbol, or domain...', 'Cari rumus, simbol, atau domain...')}
                  className="w-full min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] pl-8 pr-2.5 py-1.5 text-xs text-[#F5F5F5]"
                />
              </div>
              <label htmlFor="calc-domain" className="sr-only">
                {t('Filter by scientific domain', 'Filter berdasarkan domain ilmiah')}
              </label>
              <select
                id="calc-domain"
                value={domain}
                onChange={(e) => setDomain(e.target.value as ScientificDomain | 'all')}
                className="w-full min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 text-xs text-[#F5F5F5]"
              >
                <option value="all">{t('All Scientific Domains', 'Semua Domain Ilmiah')} ({FORMULA_CATALOG.length})</option>
                {(Object.keys(SCIENTIFIC_DOMAIN_LABELS) as ScientificDomain[]).map((d) => (
                  <option key={d} value={d}>
                    {SCIENTIFIC_DOMAIN_LABELS[d]}
                  </option>
                ))}
              </select>
            </div>

            <ul className="space-y-1 max-h-[420px] overflow-y-auto pr-1">
              {filtered.map((f) => {
                const active = f.id === formula.id;
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(f.id)}
                      className={`w-full text-left px-2.5 py-2 rounded-[2px] border text-xs transition-colors ${
                        active
                          ? 'bg-[#171717] border-[#00D9FF] text-[#F5F5F5]'
                          : 'bg-[#0D0D0D] border-[#292929] text-[#D4D4D4] hover:border-[#3A3A3A]'
                      }`}
                    >
                      <div className="font-medium truncate">{f.name}</div>
                      <div className="font-mono-num text-caption text-[#00D9FF] mt-0.5 truncate">
                        <MathFormula expr={f.expression} variant="inline" />
                      </div>
                    </button>
                  </li>
                );
              })}
              {filtered.length === 0 && (
                <li className="text-xs text-[#A1A1AA] py-4 text-center">
                  {t('No formulas match your filter.', 'Tidak ada rumus yang cocok dengan filter.')}
                </li>
              )}
            </ul>
          </Panel>
        </div>

        {/* Center/Right: Active Formula Workbench */}
        <div className="lg:col-span-8 space-y-4">
          <Panel
            title={formula.name}
            subtitle={`${SCIENTIFIC_DOMAIN_LABELS[formula.domain]} | ${t('Reference:', 'Referensi:')} ${formula.reference}`}
            action={
              <div className="flex items-center gap-1.5">
                <ProvenanceTag provenance={formula.provenance} />
                <ResetButton
                  label="Reset"
                  title={t('Reset formula inputs to default values', 'Reset input rumus ke nilai default')}
                  onClick={resetFormulaInputs}
                />
              </div>
            }
          >
            {/* Equation Banner */}
            <div className="bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2.5 mb-3">
              <div className="text-caption text-[#A1A1AA] mb-1">
                {t('Governing Equation', 'Persamaan Utama')}
              </div>
              <div className="font-mono-num text-base sm:text-lg text-[#00D9FF] font-semibold overflow-x-auto py-1">
                <MathFormula expr={formula.expression} variant="display" />
              </div>
              <p className="text-xs text-[#D4D4D4] mt-1.5">
                <RichMathText text={formula.description} />
              </p>
            </div>

            {/* Variable Inputs with Unit Selectors & Live Validity Fit Badges */}
            <div className="space-y-2.5">
              {formula.inputs.map((v) => {
                const availUnits = getUnitsForDimension(v.dimension);
                const cur = inputs[v.key] ?? { value: v.defaultValue ?? 0, unit: v.defaultUnit };
                let siVal: number;
                try {
                  siVal = toSI(cur.value, cur.unit, v.dimension);
                } catch {
                  siVal = NaN;
                }
                const varHealth = evaluateFormulaInputHealth(v, siVal);
                return (
                  <div
                    key={v.key}
                    className={`grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#171717] border rounded-[2px] p-2.5 ${
                      varHealth.status === 'critical'
                        ? 'border-[#EF5350]/70'
                        : varHealth.status === 'over' || varHealth.status === 'low'
                          ? 'border-[#F2B84B]/60'
                          : 'border-[#292929]'
                    }`}
                  >
                    <div className="sm:col-span-6 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <label htmlFor={`var-${v.key}`} className="text-xs font-medium text-[#F5F5F5]">
                          <span className="font-mono-num text-[#00D9FF] mr-1.5"><MathSymbol symbol={v.symbol} /></span>
                          {v.name}
                        </label>
                        <FitStatusBadge status={varHealth.status} text={varHealth.badgeText} />
                      </div>
                      <span className="text-caption text-[#A1A1AA] block truncate">
                        {varHealth.status === 'optimal' ? v.description : varHealth.reason}
                      </span>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        id={`var-${v.key}`}
                        type="number"
                        step="any"
                        value={cur.value}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          setInputs((prev) => {
                            const existing = prev[v.key] ?? {
                              value: v.defaultValue ?? 0,
                              unit: v.defaultUnit,
                            };
                            return {
                              ...prev,
                              [v.key]: { ...existing, value: Number.isFinite(parsed) ? parsed : 0 },
                            };
                          });
                        }}
                        className="w-full min-h-[34px] bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1 font-mono-num text-xs text-right text-[#F5F5F5]"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <select
                        aria-label={`${t('Unit for', 'Satuan untuk')} ${v.name}`}
                        value={cur.unit}
                        onChange={(e) => {
                          const nextUnit = e.target.value;
                          setInputs((prev) => {
                            const existing = prev[v.key] ?? {
                              value: v.defaultValue ?? 0,
                              unit: v.defaultUnit,
                            };
                            return {
                              ...prev,
                              [v.key]: { ...existing, unit: nextUnit },
                            };
                          });
                        }}
                        className="w-full min-h-[34px] bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1 font-mono-num text-xs text-[#F5F5F5]"
                      >
                        {availUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {formatUnitLabel(u.symbol)} ({u.name})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Result Readout */}
            <div className="mt-4 bg-[#0D0D0D] border border-[#00D9FF]/50 rounded-[2px] p-3">
              {evalOutput?.ok ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-caption text-[#A1A1AA]">
                      {formula.output.name} (<MathSymbol symbol={formula.output.symbol} />)
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="font-mono-num text-2xl font-semibold text-[#00D9FF]">
                        {evalOutput.res.formatted}
                      </span>
                      <select
                        aria-label={t('Output display unit', 'Satuan tampilan output')}
                        value={outputUnit}
                        onChange={(e) => setOutputUnit(e.target.value)}
                        className="bg-[#171717] border border-[#292929] rounded-[2px] px-2 py-1 font-mono-num text-xs text-[#F5F5F5]"
                      >
                        {outputUnits.map((u) => (
                          <option key={u.id} value={u.id}>
                            {formatUnitLabel(u.symbol)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="font-mono-num text-caption text-[#A1A1AA] mt-1">
                      {t('Internal SI value:', 'Nilai SI internal:')}{' '}
                      {formatEngineeringNumber(evalOutput.res.valueSI, {
                        rule: preferences.roundingRule,
                        precision: preferences.precisionDigits,
                      })}{' '}
                      {formatUnitLabel(evalOutput.res.siUnit)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSave()}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('Save Result', 'Simpan Hasil')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportReport}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('Export Report', 'Ekspor Laporan')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <AlertBanner
                  tone="error"
                  title={t('Calculation Error', 'Kesalahan Perhitungan')}
                  message={evalOutput?.error ?? t('Check input values.', 'Periksa nilai input.')}
                />
              )}

              {evalOutput?.ok && evalOutput.res.warnings.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  {evalOutput.res.warnings.map((w, i) => (
                    <AlertBanner key={i} tone="warning" message={w} />
                  ))}
                </div>
              )}

              {savedNotice && (
                <div className="mt-2 text-xs text-[#28C78A]" role="status">
                  {savedNotice}
                </div>
              )}
            </div>

            {/* Validity & Assumptions */}
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[#171717] border border-[#292929] rounded-[2px] p-2.5">
                <div className="font-semibold text-[#F5F5F5] mb-1">
                  {t('Validity Conditions', 'Syarat Validitas')}
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[#D4D4D4]">
                  {formula.validityConditions.map((c, i) => (
                    <li key={i}><RichMathText text={c} /></li>
                  ))}
                </ul>
              </div>
              <div className="bg-[#171717] border border-[#292929] rounded-[2px] p-2.5">
                <div className="font-semibold text-[#F5F5F5] mb-1">
                  {t('Model Assumptions', 'Asumsi Model')}
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[#D4D4D4]">
                  {formula.assumptions.map((a, i) => (
                    <li key={i}><RichMathText text={a} /></li>
                  ))}
                </ul>
              </div>
            </div>
          </Panel>

          {/* Safe Custom Calculation Sheet */}
          <Panel
            title={t(
              'Custom Calculation Sheet (Restricted Math Parser)',
              'Lembar Kalkulasi Kustom (Parser Matematika Aman)'
            )}
            subtitle={t(
              'Evaluates pure scalar math expressions via sandboxed math.js without JavaScript code execution',
              'Mengevaluasi ekspresi matematika skalar murni via math.js terisolasi tanpa eksekusi kode JavaScript'
            )}
            action={
              <ResetButton
                label={t('Reset Sheet', 'Reset Lembar')}
                title={t('Reset custom calculation sheet to default example', 'Reset lembar kalkulasi ke contoh bawaan')}
                onClick={resetCustomSheet}
              />
            }
          >
            <div className="space-y-3">
              <div>
                <label htmlFor="custom-expr" className="block text-xs text-[#D4D4D4] mb-1">
                  {t('Mathematical Expression', 'Ekspresi Matematika')}
                </label>
                <input
                  id="custom-expr"
                  type="text"
                  value={customExpr}
                  onChange={(e) => setCustomExpr(e.target.value)}
                  placeholder="e.g. 2^2, sqrt(u_1^2 + u_2^2), 0.5 * rho * v^2 * S * CL"
                  className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 font-mono-num text-xs text-[#00D9FF]"
                />
                <div
                  data-testid="custom-expr-preview"
                  aria-label={t('Formatted expression preview', 'Pratinjau rumus terformat')}
                  className="mt-1.5 bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 font-mono-num text-base text-[#00D9FF] overflow-x-auto min-h-[40px]"
                >
                  <MathFormula expr={customExpr} variant="display" />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {customVars.map((cv, idx) => (
                  <div key={idx} className="bg-[#171717] border border-[#292929] p-2 rounded-[2px]">
                    <label htmlFor={`cvar-${idx}`} className="block font-mono-num text-caption text-[#A1A1AA] mb-1">
                      <MathSymbol symbol={cv.name} />
                    </label>
                    <input
                      id={`cvar-${idx}`}
                      type="number"
                      step="any"
                      value={cv.value}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setCustomVars((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, value: Number.isFinite(val) ? val : 0 } : item
                          )
                        );
                      }}
                      className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1 font-mono-num text-xs text-[#F5F5F5]"
                    />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#A1A1AA]">
                  <Play className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
                  {t('Evaluated Scalar Output:', 'Output Skalar Terhitung:')}
                </span>
                {customEval.ok ? (
                  <span className="font-mono-num text-sm font-semibold text-[#28C78A]">
                    {formatEngineeringNumber(customEval.value, {
                      rule: preferences.roundingRule,
                      precision: preferences.precisionDigits,
                    })}
                  </span>
                ) : (
                  <span className="text-[#EF5350]">{customEval.error}</span>
                )}
              </div>
            </div>
          </Panel>

          {/* Calculation History */}
          <Panel
            title={t('Saved Calculation History', 'Riwayat Kalkulasi Tersimpan')}
            subtitle={t(`${calcHistory.length} recorded entries`, `${calcHistory.length} entri tercatat`)}
          >
            {calcHistory.length === 0 ? (
              <EmptyState
                title={t('No saved calculations yet', 'Belum ada kalkulasi tersimpan')}
                description={t(
                  "Click 'Save Result' above to store unit-verified calculations in IndexedDB.",
                  "Klik 'Simpan Hasil' di atas untuk menyimpan kalkulasi terverifikasi satuan ke IndexedDB."
                )}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#292929] text-[#A1A1AA]">
                      <th className="py-1.5 pr-2">{t('Formula', 'Rumus')}</th>
                      <th className="py-1.5 px-2">{t('Result', 'Hasil')}</th>
                      <th className="py-1.5 px-2">{t('Provenance', 'Asal Data')}</th>
                      <th className="py-1.5 pl-2">{t('Time', 'Waktu')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#292929]">
                    {calcHistory.slice(0, 10).map((item) => (
                      <tr key={item.id}>
                        <td className="py-1.5 pr-2 text-[#F5F5F5]">{item.formulaName}</td>
                        <td className="py-1.5 px-2 font-mono-num text-[#00D9FF]">
                          {formatEngineeringNumber(item.resultValue, {
                            rule: preferences.roundingRule,
                            precision: preferences.precisionDigits,
                          })}{' '}
                          {formatUnitLabel(item.resultUnit)}
                        </td>
                        <td className="py-1.5 px-2">
                          <ProvenanceTag provenance={item.provenance} compact />
                        </td>
                        <td className="py-1.5 pl-2 font-mono-num text-caption text-[#A1A1AA]">
                          {new Date(item.timestamp).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
