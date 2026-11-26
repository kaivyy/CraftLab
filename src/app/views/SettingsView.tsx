import React, { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import type { RoundingRule } from '@/core/engineering/unit-system';
import {
  AlertBanner,
  CadDropdown,
  Panel,
  ResetButton,
  SafeRangeSlider,
} from '@/components/ui/CadPrimitives';

export function SettingsView() {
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
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Exported local workspace JSON backup.');
  };

  const handleReset = async () => {
    await resetAllLocalData();
    setStatusMsg('Reset local IndexedDB database and restored baseline F-22 example project.');
  };

  return (
    <div className="p-3 sm:p-4 lg:p-6 space-y-4 max-w-[1040px] w-full mx-auto">
      <div className="border-b border-[#292929] pb-3">
        <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">Platform Settings</h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5 text-left">
          Interface readability, layout, and unit preferences persist in LocalStorage; projects and custom libraries persist in IndexedDB.
        </p>
      </div>

      {statusMsg && <AlertBanner tone="success" message={statusMsg} />}

      <Panel
        title="Workspace Layout & Readability (Desktop & Mobile)"
        subtitle="Tune typography scale, collapsible navigation rail, and studio inspector width"
        action={
          <ResetButton
            label="Reset Defaults"
            title="Reset display and viewport preferences to defaults"
            onClick={() => {
              resetPreferences();
              setStatusMsg('Workspace layout, readability, and unit preferences reset to default.');
            }}
          />
        }
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <span className="block text-[#E5E7EB] font-medium">
              Visual Theme (Eye Comfort &amp; Anti-Silinder)
            </span>
            <div
              role="group"
              aria-label="Visual Theme (Eye Comfort & Anti-Silinder)"
              className="grid grid-cols-1 sm:grid-cols-3 gap-1.5"
            >
              {(
                [
                  { id: 'soft_dark', label: 'Soft Dark (Anti-Silinder)' },
                  { id: 'dark', label: 'Dark CAD' },
                  { id: 'light', label: 'Light Mode' },
                ] as const
              ).map((opt) => {
                const active = (preferences.uiTheme ?? 'soft_dark') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      updatePreferences({ uiTheme: opt.id });
                      setStatusMsg(`Visual theme set to ${opt.label}.`);
                    }}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-[2px] border text-xs font-medium transition-colors text-center ${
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
              Soft Dark memakai latar abu gelap lembut (#1A1D23) untuk mengurangi pendaran cahaya (halasi) pada mata silinder; Light Mode menyediakan mode terang kontras bersih di ruangan bercahaya.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="block text-[#E5E7EB] font-medium">Interface Text Scale</span>
              <div
                role="group"
                aria-label="Interface Text Scale"
                className="grid grid-cols-3 gap-1.5"
              >
                {(
                  [
                    { id: 'compact', label: 'Compact 100%' },
                    { id: 'comfortable', label: 'Comfortable 107%' },
                    { id: 'large', label: 'Large 114%' },
                  ] as const
                ).map((opt) => {
                  const active = (preferences.uiTextScale ?? 'compact') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        updatePreferences({ uiTextScale: opt.id });
                        setStatusMsg(`Interface text scale set to ${opt.label}.`);
                      }}
                      className={`min-h-[38px] px-2 py-1.5 rounded-[2px] border text-xs font-medium transition-colors text-center ${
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
                Membesarkan semua label CAD kecil (9-11 px) hingga 12-14+ px sekaligus melonggarkan spasi baris untuk mata minus tanpa memengaruhi perhitungan SI.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[#E5E7EB] font-medium">Desktop Inspector Panel Width</span>
              <div
                role="group"
                aria-label="Desktop Inspector Panel Width"
                className="grid grid-cols-2 gap-1.5"
              >
                {(
                  [
                    { id: 'standard', label: 'Standard (360-380 px)' },
                    { id: 'wide', label: 'Wide (420-440 px)' },
                  ] as const
                ).map((opt) => {
                  const active = (preferences.inspectorWidth ?? 'standard') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        updatePreferences({ inspectorWidth: opt.id });
                        setStatusMsg(`Desktop inspector width set to ${opt.label}.`);
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-[2px] border text-xs font-medium transition-colors text-center ${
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
                Lebar ekstra memudahkan membaca nama parameter panjang dan grafik 3D berdampingan.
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
              <span className="text-[#F5F5F5]">Collapse navigation sidebar by default (Ctrl+B)</span>
            </label>
            <label className="flex items-center gap-2.5 min-h-[38px]">
              <input
                type="checkbox"
                checked={Boolean(preferences.inspectorCollapsed)}
                onChange={(e) => updatePreferences({ inspectorCollapsed: e.target.checked })}
                className="accent-[#00D9FF]"
              />
              <span className="text-[#F5F5F5]">Hide desktop 3D studio right inspector by default</span>
            </label>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-3 py-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-caption text-[#A1A1AA]">
            <span className="font-semibold text-[#E5E7EB]">Keyboard Shortcuts:</span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="font-mono-num px-1.5 py-0.5 border border-[#3A3A3A] bg-[#171717] text-[#F5F5F5] rounded-[2px]">
                Ctrl+B / Cmd+B
              </kbd>
              <span>Toggle Sidebar Drawer / Rail</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="font-mono-num px-1.5 py-0.5 border border-[#3A3A3A] bg-[#171717] text-[#F5F5F5] rounded-[2px]">
                Esc
              </kbd>
              <span>Close Drawers, Modals &amp; Tooltips</span>
            </span>
          </div>
        </div>
      </Panel>

      <Panel
        title="Unit Display & Numerical Precision"
        subtitle="All internal engineering computation remains strictly SI"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label htmlFor="pref-len" className="block text-[#E5E7EB] mb-1">
              Preferred Length Display Unit
            </label>
            <CadDropdown
              id="pref-len"
              ariaLabel="Preferred Length Display Unit"
              value={preferences.lengthDisplayUnit}
              options={[
                { value: 'mm' as const, label: 'Millimeters (mm)' },
                { value: 'cm' as const, label: 'Centimeters (cm)' },
                { value: 'm' as const, label: 'Meters (m)' },
              ]}
              onChange={(val) => updatePreferences({ lengthDisplayUnit: val })}
            />
          </div>

          <div>
            <label htmlFor="pref-mass" className="block text-[#E5E7EB] mb-1">
              Preferred Mass Display Unit
            </label>
            <CadDropdown
              id="pref-mass"
              ariaLabel="Preferred Mass Display Unit"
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
              Numerical Rounding Rule
            </label>
            <CadDropdown
              id="pref-round"
              ariaLabel="Numerical Rounding Rule"
              value={preferences.roundingRule}
              options={[
                { value: 'significant_figures' as RoundingRule, label: 'Significant Figures' },
                { value: 'fixed_decimals' as RoundingRule, label: 'Fixed Decimal Places' },
              ]}
              onChange={(val) => updatePreferences({ roundingRule: val })}
            />
          </div>

          <div>
            <label htmlFor="pref-prec" className="block text-[#E5E7EB] mb-1">
              Precision Digits ({preferences.precisionDigits})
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

      <Panel title="3D Viewport Defaults">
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
            <span className="text-[#F5F5F5]">Display engineering reference grid by default</span>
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
            <span className="text-[#F5F5F5]">Display XYZ coordinate axes helper</span>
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
            <span className="text-[#F5F5F5]">Display aircraft symmetry centerline (Z = 0)</span>
          </label>
        </div>
      </Panel>

      <Panel title="Local Persistence & Backup (IndexedDB)">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportWorkspace}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-xs text-[#F5F5F5] rounded-[2px]"
          >
            <Download className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
            <span>Export Workspace Backup (JSON)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#EF5350]/50 hover:bg-[#EF5350]/10 text-xs text-[#EF5350] rounded-[2px]"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Reset Local Database to Baseline Example</span>
          </button>
        </div>
      </Panel>
    </div>
  );
}
