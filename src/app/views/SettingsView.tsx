import React, { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import type { RoundingRule } from '@/core/engineering/unit-system';
import { FlagIconGB, FlagIconID } from '@/components/ui/FlagIcons';
import { useLanguage, type AppLanguage } from '@/core/i18n';
import {
  AlertBanner,
  CadDropdown,
  Panel,
  ResetButton,
  SafeRangeSlider,
} from '@/components/ui/CadPrimitives';

export function SettingsView() {
  const { language, setLanguage, t } = useLanguage();
  const {
    preferences,
    updatePreferences,
    resetPreferences,
    projects,
    jetEngineParams,
    turbofanParams,
    pistonEngineParams,
    camshaftParams,
    electricMotorParams,
    activity,
    calcHistory,
    resetAllLocalData,
    setViewport,
  } = useAppStore();
  const [statusMsg, setStatusMsg] = useState('');

  const handleExportWorkspace = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'CRAFTLAB',
      preferences,
      jetEngineParams,
      turbofanParams,
      pistonEngineParams,
      camshaftParams,
      electricMotorParams,
      projects,
      activity,
      calcHistory,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `craftlab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg(
      t(
        'Exported local workspace JSON backup.',
        'Cadangan JSON ruang kerja lokal berhasil diekspor.'
      )
    );
  };

  const handleReset = async () => {
    await resetAllLocalData();
    setStatusMsg(
      t(
        'Reset local IndexedDB database and restored baseline F-22 example project.',
        'Basis data IndexedDB lokal berhasil direset dan proyek contoh F-22 dipulihkan.'
      )
    );
  };

  const langOptions: Array<{ id: AppLanguage; label: string; flag: React.ReactNode }> = [
    { id: 'en', label: 'English', flag: <FlagIconGB /> },
    { id: 'id', label: 'Bahasa Indonesia', flag: <FlagIconID /> },
  ];

  const themeOptions = [
    { id: 'soft_dark' as const, label: t('Soft Dark (Low Glare)', 'Gelap Lembut (Anti-Silau)') },
    { id: 'dark' as const, label: 'Dark CAD' },
    { id: 'light' as const, label: t('Light Mode', 'Mode Terang') },
  ];

  const scaleOptions = [
    { id: 'compact' as const, label: t('Compact 100%', 'Ringkas 100%') },
    { id: 'comfortable' as const, label: t('Comfortable 107%', 'Nyaman 107%') },
    { id: 'large' as const, label: t('Large 114%', 'Besar 114%') },
  ];

  const inspectorOptions = [
    { id: 'standard' as const, label: t('Standard (360-380 px)', 'Standar (360-380 px)') },
    { id: 'wide' as const, label: t('Wide (420-440 px)', 'Lebar (420-440 px)') },
  ];

  return (
    <div className="p-3 sm:p-4 lg:p-6 space-y-4 max-w-[1040px] w-full mx-auto">
      <div className="border-b border-[#292929] pb-3">
        <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
          {t('Platform Settings', 'Pengaturan Platform')}
        </h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5 text-left">
          {t(
            'Interface language, readability, layout, and unit preferences persist in LocalStorage; projects and custom libraries persist in IndexedDB.',
            'Preferensi bahasa antarmuka, keterbacaan, tata letak, dan satuan disimpan di LocalStorage; proyek dan pustaka kustom disimpan di IndexedDB.'
          )}
        </p>
      </div>

      {statusMsg && <AlertBanner tone="success" message={statusMsg} />}

      <Panel
        title={t(
          'Workspace Layout & Readability (Desktop & Mobile)',
          'Tata Letak & Keterbacaan Ruang Kerja (Desktop & Mobile)'
        )}
        subtitle={t(
          'Choose language, theme, typography scale, collapsible navigation rail, and studio inspector width',
          'Pilih bahasa, tema, skala tipografi, rel navigasi lipat, dan lebar panel inspektor studio'
        )}
        action={
          <ResetButton
            label={t('Reset Defaults', 'Reset Bawaan')}
            title={t(
              'Reset display and viewport preferences to defaults',
              'Reset preferensi tampilan dan viewport ke bawaan'
            )}
            onClick={() => {
              resetPreferences();
              setStatusMsg(
                t(
                  'Workspace language, layout, readability, and unit preferences reset to default.',
                  'Bahasa, tata letak, keterbacaan, dan satuan ruang kerja dikembalikan ke bawaan.'
                )
              );
            }}
          />
        }
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <span className="block text-[#E5E7EB] font-medium">
              {t('Interface Language', 'Bahasa Antarmuka')}
            </span>
            <div
              role="group"
              aria-label={t('Interface Language', 'Bahasa Antarmuka')}
              className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
            >
              {langOptions.map((opt) => {
                const active = language === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setLanguage(opt.id);
                      setStatusMsg(
                        opt.id === 'id'
                          ? 'Bahasa antarmuka diubah ke Bahasa Indonesia.'
                          : 'Interface language set to English.'
                      );
                    }}
                    className={`min-h-[38px] inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-[2px] border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                        : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                    }`}
                  >
                    {opt.flag}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[#E5E7EB] font-medium">
              {t('Visual Theme (Eye Comfort & Low Glare)', 'Tema Visual (Nyaman di Mata & Anti-Silau)')}
            </span>
            <div
              role="group"
              aria-label={t('Visual Theme (Eye Comfort & Low Glare)', 'Tema Visual (Nyaman di Mata & Anti-Silau)')}
              className="grid grid-cols-1 sm:grid-cols-3 gap-1.5"
            >
              {themeOptions.map((opt) => {
                const active = (preferences.uiTheme ?? 'soft_dark') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      updatePreferences({ uiTheme: opt.id });
                      setStatusMsg(
                        t(
                          `Visual theme set to ${opt.label}.`,
                          `Tema visual diubah ke ${opt.label}.`
                        )
                      );
                    }}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-[2px] border text-xs font-medium transition-colors text-center cursor-pointer ${
                      active
                        ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                        : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-caption text-[#A1A1AA] text-left">
              {t(
                'Soft Dark uses a gentle charcoal slate background (#1A1D23) to reduce halation glare for astigmatic eyes; Light Mode provides crisp daylight contrast.',
                'Soft Dark memakai latar abu gelap lembut (#1A1D23) untuk mengurangi pendaran cahaya (halasi) pada mata silinder; Mode Terang menyediakan kontras bersih di ruangan bercahaya.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="block text-[#E5E7EB] font-medium">
                {t('Interface Text Scale', 'Skala Teks Antarmuka')}
              </span>
              <div
                role="group"
                aria-label={t('Interface Text Scale', 'Skala Teks Antarmuka')}
                className="grid grid-cols-3 gap-1.5"
              >
                {scaleOptions.map((opt) => {
                  const active = (preferences.uiTextScale ?? 'compact') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        updatePreferences({ uiTextScale: opt.id });
                        setStatusMsg(
                          t(
                            `Interface text scale set to ${opt.label}.`,
                            `Skala teks antarmuka diubah ke ${opt.label}.`
                          )
                        );
                      }}
                      className={`min-h-[38px] px-2 py-1.5 rounded-[2px] border text-xs font-medium transition-colors text-center cursor-pointer ${
                        active
                          ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                          : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-caption text-[#A1A1AA] text-left">
                {t(
                  'Enlarges small CAD labels (9-11 px) up to 12-14+ px and opens up line spacing for easier reading without altering any SI engineering math.',
                  'Membesarkan label CAD kecil (9-11 px) hingga 12-14+ px sekaligus melonggarkan spasi baris untuk kenyamanan membaca tanpa memengaruhi perhitungan SI.'
                )}
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[#E5E7EB] font-medium">
                {t('Desktop Inspector Panel Width', 'Lebar Panel Inspektor Desktop')}
              </span>
              <div
                role="group"
                aria-label={t('Desktop Inspector Panel Width', 'Lebar Panel Inspektor Desktop')}
                className="grid grid-cols-2 gap-1.5"
              >
                {inspectorOptions.map((opt) => {
                  const active = (preferences.inspectorWidth ?? 'standard') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        updatePreferences({ inspectorWidth: opt.id });
                        setStatusMsg(
                          t(
                            `Desktop inspector width set to ${opt.label}.`,
                            `Lebar inspektor desktop diubah ke ${opt.label}.`
                          )
                        );
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-[2px] border text-xs font-medium transition-colors text-center cursor-pointer ${
                        active
                          ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                          : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-caption text-[#A1A1AA] text-left">
                {t(
                  'Extra width keeps long parameter names and side-by-side 3D charts readable without wrapping.',
                  'Lebar ekstra memudahkan membaca nama parameter panjang dan grafik 3D berdampingan.'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#292929]">
            <label className="flex items-center gap-2.5 min-h-[38px]">
              <input
                type="checkbox"
                checked={preferences.sidebarCollapsed}
                onChange={(e) => updatePreferences({ sidebarCollapsed: e.target.checked })}
                className="accent-[#00D9FF]"
              />
              <span className="text-[#F5F5F5]">
                {t(
                  'Collapse navigation sidebar by default (Ctrl+B)',
                  'Lipat sidebar navigasi secara bawaan (Ctrl+B)'
                )}
              </span>
            </label>
            <label className="flex items-center gap-2.5 min-h-[38px]">
              <input
                type="checkbox"
                checked={Boolean(preferences.inspectorCollapsed)}
                onChange={(e) => updatePreferences({ inspectorCollapsed: e.target.checked })}
                className="accent-[#00D9FF]"
              />
              <span className="text-[#F5F5F5]">
                {t(
                  'Hide desktop 3D studio right inspector by default',
                  'Sembunyikan inspektor kanan studio 3D desktop secara bawaan'
                )}
              </span>
            </label>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-3 py-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-caption text-[#A1A1AA]">
            <span className="font-semibold text-[#E5E7EB]">
              {t('Keyboard Shortcuts:', 'Pintasan Keyboard:')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="font-mono-num px-1.5 py-0.5 border border-[#3A3A3A] bg-[#171717] text-[#F5F5F5] rounded-[2px]">
                Ctrl+B / Cmd+B
              </kbd>
              <span>{t('Toggle Sidebar Drawer / Rail', 'Buka/Tutup Sidebar / Laci')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="font-mono-num px-1.5 py-0.5 border border-[#3A3A3A] bg-[#171717] text-[#F5F5F5] rounded-[2px]">
                Esc
              </kbd>
              <span>{t('Close Drawers, Modals & Tooltips', 'Tutup Laci, Modal & Tooltip')}</span>
            </span>
          </div>
        </div>
      </Panel>

      <Panel
        title={t('Unit Display & Numerical Precision', 'Tampilan Satuan & Presisi Numerik')}
        subtitle={t(
          'All internal engineering computation remains strictly SI',
          'Seluruh perhitungan rekayasa internal tetap menggunakan standar SI'
        )}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label htmlFor="pref-len" className="block text-[#E5E7EB] mb-1">
              {t('Preferred Length Display Unit', 'Satuan Tampilan Panjang Pilihan')}
            </label>
            <CadDropdown
              id="pref-len"
              ariaLabel={t('Preferred Length Display Unit', 'Satuan Tampilan Panjang Pilihan')}
              value={preferences.lengthDisplayUnit}
              options={[
                { value: 'mm' as const, label: t('Millimeters (mm)', 'Milimeter (mm)') },
                { value: 'cm' as const, label: t('Centimeters (cm)', 'Sentimeter (cm)') },
                { value: 'm' as const, label: 'Meters (m)' },
              ]}
              onChange={(val) => updatePreferences({ lengthDisplayUnit: val })}
            />
          </div>

          <div>
            <label htmlFor="pref-mass" className="block text-[#E5E7EB] mb-1">
              {t('Preferred Mass Display Unit', 'Satuan Tampilan Massa Pilihan')}
            </label>
            <CadDropdown
              id="pref-mass"
              ariaLabel={t('Preferred Mass Display Unit', 'Satuan Tampilan Massa Pilihan')}
              value={preferences.massDisplayUnit}
              options={[
                { value: 'g' as const, label: 'Grams (g)' },
                { value: 'kg' as const, label: 'Kilograms (kg)' },
              ]}
              onChange={(val) => updatePreferences({ massDisplayUnit: val })}
            />
          </div>

          <div>
            <label htmlFor="pref-round" className="block text-[#E5E7EB] mb-1">
              {t('Numerical Rounding Rule', 'Aturan Pembulatan Numerik')}
            </label>
            <CadDropdown
              id="pref-round"
              ariaLabel={t('Numerical Rounding Rule', 'Aturan Pembulatan Numerik')}
              value={preferences.roundingRule}
              options={[
                {
                  value: 'significant_figures' as RoundingRule,
                  label: t('Significant Figures', 'Angka Penting'),
                },
                {
                  value: 'fixed_decimals' as RoundingRule,
                  label: t('Fixed Decimal Places', 'Desimal Tetap'),
                },
              ]}
              onChange={(val) => updatePreferences({ roundingRule: val })}
            />
          </div>

          <div>
            <label htmlFor="pref-prec" className="block text-[#E5E7EB] mb-1">
              {t('Precision Digits', 'Digit Presisi')} ({preferences.precisionDigits})
            </label>
            <SafeRangeSlider
              id="pref-prec"
              min={2}
              max={8}
              value={preferences.precisionDigits}
              onChange={(val) => updatePreferences({ precisionDigits: val })}
              className="w-full h-1.5 bg-[#292929] accent-[#00D9FF] rounded-[1px]"
            />
          </div>
        </div>
      </Panel>

      <Panel title={t('3D Viewport Defaults', 'Pengaturan Bawaan Viewport 3D')}>
        <div className="space-y-2 text-xs">
          <label className="flex items-center gap-2.5 min-h-[36px]">
            <input
              type="checkbox"
              checked={preferences.showGridByDefault}
              onChange={(e) => {
                updatePreferences({ showGridByDefault: e.target.checked });
                setViewport({ showGrid: e.target.checked });
              }}
              className="accent-[#00D9FF]"
            />
            <span className="text-[#F5F5F5]">
              {t(
                'Display engineering reference grid by default',
                'Tampilkan grid referensi rekayasa secara bawaan'
              )}
            </span>
          </label>
          <label className="flex items-center gap-2.5 min-h-[36px]">
            <input
              type="checkbox"
              checked={preferences.showAxesByDefault}
              onChange={(e) => {
                updatePreferences({ showAxesByDefault: e.target.checked });
                setViewport({ showAxes: e.target.checked });
              }}
              className="accent-[#00D9FF]"
            />
            <span className="text-[#F5F5F5]">
              {t('Display XYZ coordinate axes helper', 'Tampilkan sumbu koordinat XYZ')}
            </span>
          </label>
          <label className="flex items-center gap-2.5 min-h-[36px]">
            <input
              type="checkbox"
              checked={preferences.showCenterlineByDefault}
              onChange={(e) => {
                updatePreferences({ showCenterlineByDefault: e.target.checked });
                setViewport({ showCenterline: e.target.checked });
              }}
              className="accent-[#00D9FF]"
            />
            <span className="text-[#F5F5F5]">
              {t(
                'Display aircraft symmetry centerline (Z = 0)',
                'Tampilkan garis tengah simetri pesawat (Z = 0)'
              )}
            </span>
          </label>
        </div>
      </Panel>

      <Panel title={t('Local Persistence & Backup (IndexedDB)', 'Penyimpanan Lokal & Cadangan (IndexedDB)')}>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportWorkspace}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-xs text-[#F5F5F5] rounded-[2px] cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
            <span>{t('Export Workspace Backup (JSON)', 'Ekspor Cadangan Ruang Kerja (JSON)')}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#EF5350]/50 hover:bg-[#EF5350]/10 text-xs text-[#EF5350] rounded-[2px] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>
              {t('Reset Local Database to Baseline Example', 'Reset Basis Data Lokal ke Contoh Bawaan')}
            </span>
          </button>
        </div>
      </Panel>
    </div>
  );
}
