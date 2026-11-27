import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  SCIENTIFIC_DOMAIN_LABELS,
  type ScientificDomain,
} from '@/types/engineering';
import { FORMULA_CATALOG, searchFormulas } from '@/core/engineering/formula-engine';
import { CONSTANT_LIST } from '@/core/engineering/constants';
import { useLanguage } from '@/core/i18n';
import { useAppStore } from '@/stores/useAppStore';
import { Panel, ProvenanceTag } from '@/components/ui/CadPrimitives';
import { formatUnitLabel, MathFormula, MathSymbol, RichMathText, SciValue } from '@/components/ui/MathFormula';

export function ScientificLibraryView() {
  const { setRoute } = useAppStore();
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState<ScientificDomain | 'all'>('all');

  const formulas = useMemo(() => searchFormulas(query, domain), [query, domain]);

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="border-b border-[#292929] pb-3">
        <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
          {t('Scientific Reference Library', 'Pustaka Referensi Ilmiah')}
        </h1>
        <p className="text-xs text-[#A1A1AA] mt-0.5">
          {t(
            'Authoritative equations, NIST/NASA physical constants, validity bounds, and test-verified formula metadata across 13 engineering domains.',
            'Persamaan otoritatif, konstanta fisika NIST/NASA, batas validitas, dan metadata rumus terverifikasi uji di 13 domain teknik.'
          )}
        </p>
      </div>

      {/* Authoritative Constants Table */}
      <Panel
        title={t('Authoritative Physical Constants (SI)', 'Konstanta Fisika Otoritatif (SI)')}
        subtitle="NIST CODATA 2018 & U.S. Standard Atmosphere 1976 (NASA-TM-X-74335)"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#292929] bg-[#141414] text-[#A1A1AA]">
                <th className="py-2 px-3">{t('Symbol', 'Simbol')}</th>
                <th className="py-2 px-2">{t('Constant', 'Konstanta')}</th>
                <th className="py-2 px-2">{t('SI Value', 'Nilai SI')}</th>
                <th className="py-2 px-2">{t('Unit', 'Satuan')}</th>
                <th className="py-2 px-2">{t('Reference Source', 'Sumber Referensi')}</th>
                <th className="py-2 px-3">{t('Status', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#292929]">
              {CONSTANT_LIST.map((c) => (
                <tr key={c.id} className="hover:bg-[#171717]">
                  <td className="py-1.5 px-3 font-mono-num text-[#00D9FF] font-semibold"><MathSymbol symbol={c.symbol} /></td>
                  <td className="py-1.5 px-2 text-[#F5F5F5]">{c.name}</td>
                  <td className="py-1.5 px-2 font-mono-num text-[#F5F5F5]"><SciValue value={c.value} /></td>
                  <td className="py-1.5 px-2 font-mono-num text-[#A1A1AA]">{formatUnitLabel(c.unit)}</td>
                  <td className="py-1.5 px-2 text-[#D4D4D4]">{c.source}</td>
                  <td className="py-1.5 px-3">
                    <ProvenanceTag provenance={c.provenance} compact />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Formula Reference Filter & Grid */}
      <div className="flex flex-col sm:flex-row gap-2.5 bg-[#111111] border border-[#292929] p-2.5 rounded-[3px]">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <label htmlFor="sci-search" className="sr-only">
            {t('Search scientific formulas', 'Cari rumus ilmiah')}
          </label>
          <input
            id="sci-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              'Filter formulas by name, expression, or keyword...',
              'Filter rumus berdasarkan nama, ekspresi, atau kata kunci...'
            )}
            className="w-full min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] pl-8 pr-3 text-xs text-[#F5F5F5]"
          />
        </div>
        <label htmlFor="sci-domain" className="sr-only">
          {t('Filter scientific domain', 'Filter domain ilmiah')}
        </label>
        <select
          id="sci-domain"
          value={domain}
          onChange={(e) => setDomain(e.target.value as ScientificDomain | 'all')}
          className="min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 text-xs text-[#F5F5F5]"
        >
          <option value="all">{t('All Domains', 'Semua Domain')} ({FORMULA_CATALOG.length})</option>
          {(Object.keys(SCIENTIFIC_DOMAIN_LABELS) as ScientificDomain[]).map((d) => (
            <option key={d} value={d}>
              {SCIENTIFIC_DOMAIN_LABELS[d]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {formulas.map((f) => (
          <Panel
            key={f.id}
            title={f.name}
            subtitle={`${SCIENTIFIC_DOMAIN_LABELS[f.domain]} | ID: ${f.id}`}
            action={<ProvenanceTag provenance={f.provenance} compact />}
          >
            <div className="font-mono-num text-sm text-[#00D9FF] bg-[#080808] border border-[#292929] px-2.5 py-2 rounded-[2px] mb-2 overflow-x-auto">
              <MathFormula expr={f.expression} variant="display" />
            </div>
            <p className="text-xs text-[#D4D4D4]"><RichMathText text={f.description} /></p>
            <div className="mt-2 pt-2 border-t border-[#292929] text-caption space-y-1 text-[#A1A1AA]">
              <div>
                <strong className="text-[#D4D4D4]">{t('Validity:', 'Validitas:')}</strong> <RichMathText text={f.validityConditions.join('; ')} />
              </div>
              <div>
                <strong className="text-[#D4D4D4]">{t('Assumptions:', 'Asumsi:')}</strong> <RichMathText text={f.assumptions.join('; ')} />
              </div>
              <div>
                <strong className="text-[#D4D4D4]">{t('Reference:', 'Referensi:')}</strong> {f.reference}
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between">
              <span className="font-mono-num text-caption text-[#28C78A]">
                {f.testCases.length} {t(`unit test case${f.testCases.length === 1 ? '' : 's'}`, 'kasus uji unit')}
              </span>
              <button
                type="button"
                onClick={() => setRoute('calculator')}
                className="text-xs text-[#00D9FF] hover:underline"
              >
                {t('Evaluate in Calculator', 'Hitung di Kalkulator')}
              </button>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
