import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Play, Server } from 'lucide-react';
import {
  SIMULATION_CATEGORY_LABELS,
  type SimulationCategory,
  type SimulationResult,
} from '@/types/simulation';
import { useLanguage } from '@/core/i18n';
import { useAppStore } from '@/stores/useAppStore';
import {
  EXTERNAL_SOLVER_ADAPTERS,
  runSimulationAsync,
} from '@/workers/simulationClient';
import {
  AlertBanner,
  EmptyState,
  MetricCell,
  Panel,
  ProvenanceTag,
} from '@/components/ui/CadPrimitives';
import { EngineeringChart } from '@/components/charts/EngineeringChart';

const ALL_SIM_CATEGORIES: SimulationCategory[] = [
  'geometry_validation',
  'parametric_sensitivity',
  'mass_distribution',
  'cg_scenarios',
  'electrical_load',
  'thermal_analysis',
  'preliminary_aero',
  'component_interference',
  'structural_estimation',
];

export function SimulationCenterView() {
  const { projects, activeProjectId, materials, simulations, addSimulationResult, loadExampleProject } =
    useAppStore();
  const { t } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<SimulationCategory>('parametric_sensitivity');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<SimulationResult | null>(simulations[0] ?? null);
  const runSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    runSeqRef.current += 1;
    setActiveResult(null);
    setErrorMsg(null);
    setRunning(false);
  }, [activeProjectId]);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const aircraft = activeProject?.aircraftData;

  const handleRun = async (cat: SimulationCategory = selectedCategory) => {
    if (!aircraft) return;
    const seq = ++runSeqRef.current;
    setSelectedCategory(cat);
    setRunning(true);
    setErrorMsg(null);
    try {
      const mat =
        materials.find((m) => m.id === aircraft.structuralLoadCase.materialId) ?? materials[0];
      const res = await runSimulationAsync(cat, aircraft, mat);
      if (!mountedRef.current || seq !== runSeqRef.current) return;
      addSimulationResult(res);
      setActiveResult(res);
    } catch (err) {
      if (!mountedRef.current || seq !== runSeqRef.current) return;
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Simulation execution failed.', 'Eksekusi simulasi gagal.')
      );
    } finally {
      if (mountedRef.current && seq === runSeqRef.current) {
        setRunning(false);
      }
    }
  };

  if (!aircraft) {
    return (
      <div className="p-4 sm:p-6 max-w-2xl mx-auto">
        <EmptyState
          title={t('No Aircraft Model Loaded for Simulation', 'Belum Ada Model Pesawat Dimuat untuk Simulasi')}
          description={t(
            'Select an RC Aircraft project or load the F-22 example project to execute Web Worker simulations.',
            'Pilih proyek Pesawat RC atau muat proyek contoh F-22 untuk menjalankan simulasi Web Worker.'
          )}
          action={
            <button
              type="button"
              onClick={() => void loadExampleProject()}
              className="min-h-[40px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              {t('Load F-22 Example Project', 'Muat Proyek Contoh F-22')}
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#292929] pb-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
            {t('Simulation Center', 'Pusat Simulasi')}
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            {t(
              'Off-thread Web Worker numerical sweeps with explicit inputs, methods, assumptions, and limitations.',
              'Sapuan numerik Web Worker terpisah dengan input, metode, asumsi, dan batasan yang eksplisit.'
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={() => void handleRun(selectedCategory)}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] disabled:opacity-60"
        >
          {running ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="w-4 h-4" aria-hidden="true" />
          )}
          <span>
            {running
              ? t('Running in Worker...', 'Berjalan di Worker...')
              : t('Run Selected Simulation', 'Jalankan Simulasi Terpilih')}
          </span>
        </button>
      </div>

      {errorMsg && (
        <AlertBanner
          tone="error"
          title={t('Simulation Failed', 'Simulasi Gagal')}
          message={errorMsg}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Simulation Category Selector */}
        <div className="lg:col-span-4 space-y-3">
          <Panel
            title={t('Available Simulation Modules', 'Modul Simulasi Tersedia')}
            subtitle={t('Executed locally via Web Worker', 'Dijalankan lokal via Web Worker')}
          >
            <ul className="space-y-1">
              {ALL_SIM_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <li key={cat}>
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => void handleRun(cat)}
                      className={`w-full min-h-[38px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] border text-xs text-left transition-colors disabled:opacity-60 ${
                        active
                          ? 'bg-[#171717] border-[#00D9FF] text-[#00D9FF] font-medium'
                          : 'bg-[#0D0D0D] border-[#292929] text-[#D4D4D4] hover:border-[#3A3A3A]'
                      }`}
                    >
                      <span>{SIMULATION_CATEGORY_LABELS[cat]}</span>
                      <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          {/* External Solver Integration Adapters */}
          <Panel
            title={t('External Solver Adapters', 'Adaptor Solver Eksternal')}
            subtitle={t(
              'Designed integration interfaces (not executed in browser)',
              'Antarmuka integrasi dirancang (tidak dieksekusi di browser)'
            )}
          >
            <div className="space-y-2">
              {EXTERNAL_SOLVER_ADAPTERS.map((adapter) => (
                <div
                  key={adapter.id}
                  className="bg-[#171717] border border-[#292929] rounded-[2px] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F5F5F5] inline-flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      {adapter.name}
                    </span>
                    <span className="font-mono-num text-2xs px-1.5 py-0.5 border border-[#8A8A8A]/40 text-[#A1A1AA] rounded-[2px]">
                      {t('Not Connected', 'Tidak Terhubung')}
                    </span>
                  </div>
                  <p className="text-caption text-[#A1A1AA]">{adapter.description}</p>
                  <div className="font-mono-num text-2xs text-[#A1A1AA]">
                    {t('Formats', 'Format')}: {adapter.supportedFormats.join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        {/* Active Simulation Output Report */}
        <div className="lg:col-span-8 space-y-4">
          {!activeResult ? (
            <EmptyState
              title={t('Select a simulation to execute', 'Pilih simulasi untuk dijalankan')}
              description={t(
                'Choose any simulation module on the left to run a live off-thread Web Worker sweep against the active aircraft engineering state.',
                'Pilih modul simulasi di sebelah kiri untuk menjalankan sapuan Web Worker terhadap data rekayasa pesawat aktif.'
              )}
              action={
                <button
                  type="button"
                  onClick={() => void handleRun('parametric_sensitivity')}
                  className="min-h-[38px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                >
                  {t('Run Parametric Sensitivity Sweep', 'Jalankan Sapuan Sensitivitas Parametrik')}
                </button>
              }
            />
          ) : (
            <Panel
              title={activeResult.title}
              subtitle={`${t('Status', 'Status')}: ${activeResult.status.toUpperCase()} | ${t('Duration', 'Durasi')}: ${activeResult.durationMs} ms | ${t('Executed', 'Dieksekusi')}: ${new Date(activeResult.executedAt).toLocaleTimeString()}`}
              action={<ProvenanceTag provenance={activeResult.provenance} />}
            >
              <div className="space-y-4">
                {/* Key Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {activeResult.metrics.map((m) => (
                    <MetricCell
                      key={m.label}
                      label={m.label}
                      value={m.value}
                      unit={m.unit}
                      status={m.status}
                    />
                  ))}
                </div>

                {/* Visualization Chart */}
                {activeResult.series && (
                  <EngineeringChart
                    title={activeResult.series.chartQuestion}
                    type={
                      activeResult.category === 'mass_distribution' ||
                      activeResult.category === 'geometry_validation'
                        ? 'bar'
                        : 'line'
                    }
                    data={activeResult.series.points}
                    xLabel={activeResult.series.xLabel}
                    yLabel={activeResult.series.yLabel}
                    y2Label={activeResult.series.y2Label}
                    height={250}
                  />
                )}

                {/* Inputs & Method */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-[#171717] border border-[#292929] rounded-[2px] p-2.5">
                    <div className="font-semibold text-[#F5F5F5] mb-1.5">
                      {t('Inputs Summary', 'Ringkasan Input')}
                    </div>
                    <dl className="space-y-1">
                      {Object.entries(activeResult.inputsSummary).map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2">
                          <dt className="text-[#A1A1AA]">{k}</dt>
                          <dd className="font-mono-num text-[#F5F5F5]">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div className="bg-[#171717] border border-[#292929] rounded-[2px] p-2.5">
                    <div className="font-semibold text-[#F5F5F5] mb-1.5">
                      {t('Numerical Method', 'Metode Numerik')}
                    </div>
                    <p className="text-[#D4D4D4] leading-relaxed">{activeResult.method}</p>
                  </div>
                </div>

                {/* Assumptions & Limitations */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-[#171717] border border-[#292929] rounded-[2px] p-2.5">
                    <div className="font-semibold text-[#F5F5F5] mb-1">
                      {t('Assumptions', 'Asumsi')}
                    </div>
                    <ul className="list-disc list-inside space-y-1 text-[#D4D4D4]">
                      {activeResult.assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="bg-[#171717] border border-[#F2B84B]/40 rounded-[2px] p-2.5">
                    <div className="font-semibold text-[#F2B84B] mb-1">
                      {t('Limitations & Scope', 'Batasan & Cakupan')}
                    </div>
                    <ul className="list-disc list-inside space-y-1 text-[#D4D4D4]">
                      {activeResult.limitations.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
