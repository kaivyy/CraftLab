import React, { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import type { RoundingRule } from '@/core/engineering/unit-system';
import { AlertBanner, CadDropdown, Panel, ResetButton, SafeRangeSlider } from '@/components/ui/CadPrimitives';

export function SettingsView() {
  const { preferences, updatePreferences, resetPreferences, projects, jetEngineParams, resetAllLocalData, setViewport } = useAppStore();
  const [statusMsg, setStatusMsg] = useState('');

  const handleExportWorkspace = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'CRAFTLAB',
      preferences,
      jetEngineParams,
      projects,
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
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1000px] w-full mx-auto">
      <div className="border-b border-[#292929] pb-3">
        <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">Platform Settings</h1>
        <p className="text-xs text-[#8A8A8A] mt-0.5">
          Interface preferences persisted in LocalStorage; projects and custom libraries persisted in IndexedDB.
        </p>
      </div>

      {statusMsg && <AlertBanner tone="success" message={statusMsg} />}

      <Panel
        title="Unit Display & Numerical Precision"
        subtitle="All internal engineering computation remains strictly SI"
        action={
          <ResetButton
            label="Reset Defaults"
            title="Reset display and viewport preferences to defaults"
            onClick={() => {
              resetPreferences();
              setStatusMsg('Display units and viewport preferences reset to default.');
            }}
          />
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label htmlFor="pref-len" className="block text-[#D4D4D4] mb-1">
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
            <label htmlFor="pref-mass" className="block text-[#D4D4D4] mb-1">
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
            <label htmlFor="pref-round" className="block text-[#D4D4D4] mb-1">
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
            <label htmlFor="pref-prec" className="block text-[#D4D4D4] mb-1">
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
