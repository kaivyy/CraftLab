import React, { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import {
  MATERIAL_CATEGORY_LABELS,
  type EngineeringMaterial,
  type MaterialCategory,
} from '@/types/material';
import { useLanguage } from '@/core/i18n';
import { useAppStore } from '@/stores/useAppStore';
import {
  AlertBanner,
  Modal,
  Panel,
  ProvenanceTag,
} from '@/components/ui/CadPrimitives';
import { formatUnitLabel } from '@/components/ui/MathFormula';

export function MaterialDatabaseView() {
  const { materials, addCustomMaterial, deleteCustomMaterial } = useAppStore();
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<MaterialCategory | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string>(materials[0]?.id ?? 'al_6061_t6');
  const [modalOpen, setModalOpen] = useState(false);

  // Custom material form fields
  const [name, setName] = useState('');
  const [grade, setGrade] = useState('');
  const [category, setCategory] = useState<MaterialCategory>('other');
  const [density, setDensity] = useState(1400);
  const [modulus, setModulus] = useState(12);
  const [tensile, setTensile] = useState(120);
  const [compressive, setCompressive] = useState(110);
  const [kCond, setKCond] = useState(0.4);
  const [cp, setCp] = useState(1200);
  const [cte, setCte] = useState(30);
  const [sourceRef, setSourceRef] = useState('User datasheet / test coupon');

  const filtered = materials.filter((m) => {
    if (catFilter !== 'all' && m.category !== catFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.grade.toLowerCase().includes(q) ||
      MATERIAL_CATEGORY_LABELS[m.category].toLowerCase().includes(q)
    );
  });

  const selected = materials.find((m) => m.id === selectedId) ?? filtered[0] ?? materials[0];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const mkProp = (value: number, unit: string) => ({
      value,
      unit,
      source: sourceRef.trim() || 'User-defined value',
      verificationStatus: 'user_defined' as const,
      provenance: 'empirical' as const,
    });
    const newMat: EngineeringMaterial = {
      id: `mat_custom_${Date.now()}`,
      name: name.trim(),
      grade: grade.trim() || 'Custom Grade',
      category,
      isCustom: true,
      processNote: 'User-entered custom material. Verify coupon properties for production builds.',
      properties: {
        densityKgM3: mkProp(density, 'kg/m^3'),
        youngsModulusGPa: mkProp(modulus, 'GPa'),
        tensileStrengthMPa: mkProp(tensile, 'MPa'),
        compressiveStrengthMPa: mkProp(compressive, 'MPa'),
        thermalConductivityWmK: mkProp(kCond, 'W/(m*K)'),
        specificHeatJkgK: mkProp(cp, 'J/(kg*K)'),
        thermalExpansionUmMK: mkProp(cte, 'um/(m*K)'),
      },
    };
    await addCustomMaterial(newMat);
    setSelectedId(newMat.id);
    setName('');
    setGrade('');
    setModalOpen(false);
  };

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#292929] pb-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
            {t('Engineering Material Database', 'Basis Data Material Rekayasa')}
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            {t(
              'Searchable mechanical and thermal material properties with per-property source attribution and verification status.',
              'Sifat mekanis dan termal material yang dapat dicari dengan atribusi sumber dan status verifikasi per properti.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t('Add Custom Material', 'Tambah Material Kustom')}</span>
        </button>
      </div>

      <AlertBanner
        tone="warning"
        title={t('Material Variability Notice', 'Pemberitahuan Variabilitas Material')}
        message={t(
          'Generic material properties do not represent every alloy temper, composite layup schedule, or 3D-printed part orientation. Validate safety-critical structures with supplier certificates or coupon testing.',
          'Sifat material umum tidak mewakili setiap temper paduan, jadwal layup komposit, atau orientasi cetak 3D. Validasi struktur kritis keselamatan dengan sertifikat pemasok atau uji kupon.'
        )}
      />

      <div className="flex flex-col sm:flex-row gap-2.5 bg-[#111111] border border-[#292929] p-2.5 rounded-[3px]">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <label htmlFor="mat-search" className="sr-only">
            {t('Search materials', 'Cari material')}
          </label>
          <input
            id="mat-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(
              'Search material name, alloy grade, or category...',
              'Cari nama material, grade paduan, atau kategori...'
            )}
            className="w-full min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] pl-8 pr-3 text-xs text-[#F5F5F5]"
          />
        </div>
        <select
          aria-label={t('Filter material category', 'Filter kategori material')}
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as MaterialCategory | 'all')}
          className="min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 text-xs text-[#F5F5F5]"
        >
          <option value="all">{t('All Categories', 'Semua Kategori')} ({materials.length})</option>
          {(Object.keys(MATERIAL_CATEGORY_LABELS) as MaterialCategory[]).map((k) => (
            <option key={k} value={k}>
              {MATERIAL_CATEGORY_LABELS[k]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left List */}
        <div className="lg:col-span-5">
          <Panel
            title={t('Materials', 'Daftar Material')}
            subtitle={t(`${filtered.length} entries`, `${filtered.length} entri`)}
            noPadding
          >
            <div className="divide-y divide-[#292929] max-h-[540px] overflow-y-auto">
              {filtered.map((m) => {
                const active = selected?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      active ? 'bg-[#171717] border-l-2 border-[#00D9FF]' : 'hover:bg-[#141414]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F5F5F5] truncate">{m.name}</div>
                      <div className="text-caption text-[#A1A1AA] truncate">
                        {MATERIAL_CATEGORY_LABELS[m.category]} | {m.grade}
                      </div>
                    </div>
                    <div className="font-mono-num text-caption text-right shrink-0">
                      <div className="text-[#00D9FF]">{m.properties.densityKgM3.value} kg/m³</div>
                      <div className="text-[#A1A1AA]">E: {m.properties.youngsModulusGPa.value} GPa</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>

        {/* Right Property Inspector */}
        <div className="lg:col-span-7">
          {selected && (
            <Panel
              title={selected.name}
              subtitle={`${MATERIAL_CATEGORY_LABELS[selected.category]} | ${t('Grade', 'Grade')}: ${selected.grade}`}
              action={
                selected.isCustom ? (
                  <button
                    type="button"
                    onClick={() => void deleteCustomMaterial(selected.id)}
                    className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 border border-[#EF5350]/50 text-[#EF5350] text-xs rounded-[2px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('Delete Custom', 'Hapus Kustom')}</span>
                  </button>
                ) : undefined
              }
            >
              <p className="text-xs text-[#D4D4D4] mb-3 leading-relaxed bg-[#171717] border border-[#292929] p-2.5 rounded-[2px]">
                {selected.processNote}
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#292929] text-[#A1A1AA]">
                      <th className="py-2 pr-2">{t('Property', 'Properti')}</th>
                      <th className="py-2 px-2">{t('Value', 'Nilai')}</th>
                      <th className="py-2 px-2">{t('Source', 'Sumber')}</th>
                      <th className="py-2 pl-2">{t('Provenance', 'Asal Data')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#292929]">
                    {(
                      [
                        [t('Density', 'Densitas'), selected.properties.densityKgM3],
                        [t("Young's Modulus (E)", 'Modulus Young (E)'), selected.properties.youngsModulusGPa],
                        [t('Tensile Strength', 'Kekuatan Tarik'), selected.properties.tensileStrengthMPa],
                        [t('Compressive Strength', 'Kekuatan Tekan'), selected.properties.compressiveStrengthMPa],
                        [t('Thermal Conductivity (k)', 'Konduktivitas Termal (k)'), selected.properties.thermalConductivityWmK],
                        [t('Specific Heat Capacity (c_p)', 'Kapasitas Panas Spesifik (c_p)'), selected.properties.specificHeatJkgK],
                        [t('Thermal Expansion (CTE)', 'Ekspansi Termal (CTE)'), selected.properties.thermalExpansionUmMK],
                      ] as const
                    ).map(([label, rec]) => (
                      <tr key={label}>
                        <td className="py-2 pr-2 text-[#F5F5F5] font-medium">{label}</td>
                        <td className="py-2 px-2 font-mono-num text-[#00D9FF]">
                          {rec.value} {formatUnitLabel(rec.unit)}
                        </td>
                        <td className="py-2 px-2 text-[#A1A1AA]">{rec.source}</td>
                        <td className="py-2 pl-2">
                          <ProvenanceTag provenance={rec.provenance} compact />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('Create Custom Material', 'Buat Material Kustom')}
      >
        <form onSubmit={handleAdd} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="m-name" className="block text-[#D4D4D4] mb-1">
                {t('Material Name', 'Nama Material')}
              </label>
              <input id="m-name" type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Carbon-Reinforced PA12" className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-[#F5F5F5]" />
            </div>
            <div>
              <label htmlFor="m-grade" className="block text-[#D4D4D4] mb-1">
                {t('Grade / Spec', 'Grade / Spek')}
              </label>
              <input id="m-grade" type="text" value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="e.g. PA12-CF15" className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-[#F5F5F5]" />
            </div>
          </div>
          <div>
            <label htmlFor="m-cat" className="block text-[#D4D4D4] mb-1">
              {t('Category', 'Kategori')}
            </label>
            <select id="m-cat" value={category} onChange={(e) => setCategory(e.target.value as MaterialCategory)} className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-[#F5F5F5]">
              {(Object.keys(MATERIAL_CATEGORY_LABELS) as MaterialCategory[]).map((k) => (
                <option key={k} value={k}>{MATERIAL_CATEGORY_LABELS[k]}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div><label htmlFor="m-rho" className="block text-[#A1A1AA] mb-1">{t('Density (kg/m³)', 'Densitas (kg/m³)')}</label><input id="m-rho" type="number" step="any" value={density} onChange={(e) => setDensity(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] px-2 py-1 font-mono-num text-[#F5F5F5]" /></div>
            <div><label htmlFor="m-e" className="block text-[#A1A1AA] mb-1">Young E (GPa)</label><input id="m-e" type="number" step="any" value={modulus} onChange={(e) => setModulus(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] px-2 py-1 font-mono-num text-[#F5F5F5]" /></div>
            <div><label htmlFor="m-uts" className="block text-[#A1A1AA] mb-1">{t('Tensile (MPa)', 'Tarik (MPa)')}</label><input id="m-uts" type="number" step="any" value={tensile} onChange={(e) => setTensile(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] px-2 py-1 font-mono-num text-[#F5F5F5]" /></div>
            <div><label htmlFor="m-comp" className="block text-[#A1A1AA] mb-1">{t('Compressive (MPa)', 'Tekan (MPa)')}</label><input id="m-comp" type="number" step="any" value={compressive} onChange={(e) => setCompressive(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] px-2 py-1 font-mono-num text-[#F5F5F5]" /></div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div><label htmlFor="m-k" className="block text-[#A1A1AA] mb-1">k (W/(m·K))</label><input id="m-k" type="number" step="any" value={kCond} onChange={(e) => setKCond(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] px-2 py-1 font-mono-num text-[#F5F5F5]" /></div>
            <div><label htmlFor="m-cp" className="block text-[#A1A1AA] mb-1">cₚ (J/(kg·K))</label><input id="m-cp" type="number" step="any" value={cp} onChange={(e) => setCp(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] px-2 py-1 font-mono-num text-[#F5F5F5]" /></div>
            <div><label htmlFor="m-cte" className="block text-[#A1A1AA] mb-1">CTE (μm/(m·K))</label><input id="m-cte" type="number" step="any" value={cte} onChange={(e) => setCte(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] px-2 py-1 font-mono-num text-[#F5F5F5]" /></div>
          </div>
          <div>
            <label htmlFor="m-src" className="block text-[#D4D4D4] mb-1">
              {t('Reference / Datasheet Source', 'Sumber Referensi / Datasheet')}
            </label>
            <input id="m-src" type="text" value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-[#F5F5F5]" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="min-h-[38px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-[#D4D4D4] rounded-[2px]">
              {t('Cancel', 'Batal')}
            </button>
            <button type="submit" className="min-h-[38px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold rounded-[2px]">
              {t('Save Material', 'Simpan Material')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
