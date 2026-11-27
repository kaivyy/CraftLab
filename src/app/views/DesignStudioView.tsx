import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { useAppStore, type DesignSubTab } from '@/stores/useAppStore';
import type { AircraftGeometryParams, ParametricEditMode } from '@/types/aircraft';
import { createDefaultF22AircraftState } from '@/core/project/project-manager/defaults';
import { buildParametricAircraftParts } from '@/modules/aircraft/geometry/parametricAircraft';
import { validateAircraftSymmetry } from '@/modules/aircraft/geometry/symmetryValidator';
import {
  ASSEMBLY_PART_MAP,
  STAGE_LABELS,
} from '@/modules/aircraft/geometry/assemblyConfig';
import { getSimpleEngineParts } from '@/three/geometry/SimpleMicroJetModel';
import { animationRuntime } from '@/three/animationRuntime';
import {
  computeJetEngineCycleAndGeometry,
  computeJetEngineOperatingPoint,
  DEFAULT_JET_ENGINE_PARAMS,
  getEngineSectionLabels,
  evaluateJetEngineHealth,
  throttlePctToSpoolFraction,
  type JetEngineDesignParams,
} from '@/modules/jet-engine/parametricEngine';
import {
  computeTurbofanOperatingPoint,
  DEFAULT_TURBOFAN_PARAMS,
  evaluateTurbofanHealth,
  TURBOFAN_PRESETS,
  type TurbofanDesignParams,
} from '@/modules/jet-engine/turbofanEngine';
import { useLanguage } from '@/core/i18n';
import { computeWeightAndBalance } from '@/modules/aircraft/weight-balance';
import { computeAircraftAerodynamics } from '@/modules/aircraft/aerodynamics';
import { comparePropulsionSystems } from '@/modules/aircraft/propulsion';
import { analyzeElectricalSystem } from '@/modules/aircraft/electrical';
import { computePreliminarySparAnalysis } from '@/modules/aircraft/structures';
import { validateAircraftGeometryConstraints } from '@/core/engineering/validation';
import { evaluateAircraftDesignHealth } from '@/core/engineering/validation/designHealth';
import type { CoupledParameterSuggestion } from '@/core/engineering/validation/designHealth';

const DesignViewport = lazy(() =>
  import('@/three/viewport/DesignViewport').then((m) => ({
    default: m.DesignViewport,
  }))
);
import {
  AlertBanner,
  CadDropdown,
  EmptyState,
  FitStatusBadge,
  MetricCell,
  NumberInputRow,
  Panel,
  ProvenanceTag,
  ResetButton,
  StudioInspectorSidebar,
} from '@/components/ui/CadPrimitives';
import { MobileStudioSettingsDrawer } from '@/components/ui/MobileStudioSettingsDrawer';
import {
  ElectricalSubPanel,
  FuelSystemSubPanel,
  PropulsionSubPanel,
  StructuresSubPanel,
  WeightBalanceSubPanel,
} from './design/AircraftSubPanels';
import {
  HIGHSPEED_BEARINGS,
  ISO_STANDARDS_SUMMARY,
  MICROJET_PRESETS,
  PUBLISHED_REFERENCE_ENGINES,
  TEST_CELL_SAFETY_CHECKLIST,
  TURBOMACHINERY_ALLOYS,
} from '@/data/microJetKnowledgeBase';
import {
  generateCadQueryScript,
  generateCalculixRotorDeck,
  generateStandaloneSpecJson,
  triggerBrowserDownload,
} from '@/modules/jet-engine/cadAndFeaExport';
import { convertUnit, formatEngineeringNumber } from '@/core/engineering/unit-system';

const SUB_TABS: Array<{ id: DesignSubTab; label: string }> = [
  { id: 'geometry', label: '3D Geometry & Symmetry' },
  { id: 'weight_balance', label: 'Weight & Balance' },
  { id: 'propulsion', label: 'Propulsion' },
  { id: 'fuel', label: 'Fuel System' },
  { id: 'electrical', label: 'Electrical' },
  { id: 'structures', label: 'Structures' },
];

const SCIENTIFIC_DEFAULTS = createDefaultF22AircraftState();

export function DesignStudioView() {
  const { language, t } = useLanguage();
  const {
    projects,
    activeProjectId,
    materials,
    designSubTab,
    setDesignSubTab,
    updateGeometryParam,
    updateActiveAircraft,
    resetAircraftSection,
    loadExampleProject,
    setRoute,
    viewport,
    setViewport,
    preferences,
    updatePreferences,
    jetEngineParams,
    updateJetEngineParam,
    applyJetEnginePreset,
    resetJetEngineParams,
    turbofanParams,
    updateTurbofanParam,
    applyTurbofanPreset,
    resetTurbofanParams,
  } = useAppStore();

  const fmtLenMm = (mm: number) => {
    const val = convertUnit(mm, 'mm', preferences.lengthDisplayUnit);
    return `${formatEngineeringNumber(val, {
      rule: preferences.roundingRule,
      precision: preferences.precisionDigits,
    })} ${preferences.lengthDisplayUnit}`;
  };

  const fmtMassG = (g: number) => {
    const val = convertUnit(g, 'g', preferences.massDisplayUnit);
    return `${formatEngineeringNumber(val, {
      rule: preferences.roundingRule,
      precision: preferences.precisionDigits,
    })} ${preferences.massDisplayUnit}`;
  };

  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const actionBarRef = useRef<HTMLDivElement>(null);
  const [kbTab, setKbTab] = useState<'alloys' | 'bearings' | 'engines' | 'iso'>('alloys');
  const [liveSpool, setLiveSpool] = useState(0);
  const liveSpoolRef = useRef(0);
  liveSpoolRef.current = liveSpool;
  const isEngineView =
    viewport.modelSource === 'f110_turbofan' || viewport.modelSource === 'simple_microjet';
  const isAnyPropulsionView = isEngineView;

  const engineCycle = useMemo(
    () => computeJetEngineCycleAndGeometry(jetEngineParams),
    [jetEngineParams]
  );

  const engineHealth = useMemo(
    () => evaluateJetEngineHealth(jetEngineParams, language),
    [jetEngineParams, language]
  );

  const turbofanDesignWet = useMemo(
    () => computeTurbofanOperatingPoint(turbofanParams, 100),
    [turbofanParams]
  );

  const turbofanDesignMil = useMemo(
    () => computeTurbofanOperatingPoint(turbofanParams, 80),
    [turbofanParams]
  );

  const turbofanHealth = useMemo(
    () => evaluateTurbofanHealth(turbofanParams, language),
    [turbofanParams, language]
  );

  const activeTurbofanPreset = useMemo(
    () => TURBOFAN_PRESETS.find((p) => p.id === turbofanParams.presetId) ?? TURBOFAN_PRESETS[0],
    [turbofanParams.presetId]
  );

  useEffect(() => {
    if (!isAnyPropulsionView) return;
    if (!viewport.engineRunning && animationRuntime.spool <= 0.004 && liveSpoolRef.current <= 0.004) {
      return;
    }
    const timer = window.setInterval(() => {
      const rt = animationRuntime.spool;
      if (rt > 0.004) {
        liveSpoolRef.current = rt;
        setLiveSpool(rt);
      } else if (viewport.engineRunning) {
        const target =
          viewport.modelSource === 'f110_turbofan'
            ? 0.26 + 0.74 * (viewport.engineThrottlePct / 100)
            : throttlePctToSpoolFraction(viewport.engineThrottlePct, engineCycle.idleSpoolFraction);
        setLiveSpool((prev) => {
          const next = prev + (target - prev) * 0.25;
          const settled = Math.abs(target - next) < 0.004 ? target : next;
          liveSpoolRef.current = settled;
          return settled;
        });
      } else {
        setLiveSpool((prev) => {
          const next = prev * 0.78;
          const settled = next < 0.004 ? 0 : next;
          liveSpoolRef.current = settled;
          return settled;
        });
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [
    viewport.engineRunning,
    viewport.engineThrottlePct,
    viewport.modelSource,
    isAnyPropulsionView,
    engineCycle.idleSpoolFraction,
  ]);
  const activePresetId = useMemo(() => {
    const match = MICROJET_PRESETS.find((preset) =>
      (Object.keys(preset.params) as Array<keyof JetEngineDesignParams>).every(
        (k) => preset.params[k] === jetEngineParams[k]
      )
    );
    return match ? match.id : 'custom';
  }, [jetEngineParams]);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const aircraft = activeProject?.aircraftData;

  const wb = useMemo(
    () => (aircraft ? computeWeightAndBalance(aircraft) : null),
    [aircraft]
  );

  const aero = useMemo(
    () => (aircraft && wb ? computeAircraftAerodynamics(aircraft, wb.totalMassKg) : null),
    [aircraft, wb]
  );

  const designHealth = useMemo(() => {
    if (!aircraft || !wb || !aero) return null;
    const prop = comparePropulsionSystems(aircraft, wb.totalMassKg).primary;
    const elec = analyzeElectricalSystem(
      aircraft.electricalComponents,
      aircraft.electricalConnections
    );
    const mat =
      materials.find((m) => m.id === aircraft.structuralLoadCase.materialId) ?? materials[0];
    const struct = computePreliminarySparAnalysis(aircraft, wb.totalMassKg, mat);
    return evaluateAircraftDesignHealth(aircraft, wb, aero, prop, elec, struct, language);
  }, [aircraft, wb, aero, materials, language]);

  const symmetryReport = useMemo(() => {
    if (!aircraft) return null;
    const parts = buildParametricAircraftParts(aircraft.geometry, aircraft.fuelTanks);
    const report = validateAircraftSymmetry(parts, 0.5);
    parts.forEach((p) => p.geometry.dispose());
    return report;
  }, [aircraft?.geometry, aircraft?.fuelTanks]);

  const constraintIssues = useMemo(
    () => (aircraft ? validateAircraftGeometryConstraints(aircraft.geometry) : []),
    [aircraft]
  );

  const isF110 = viewport.modelSource === 'f110_turbofan';
  const microTargetSpool = throttlePctToSpoolFraction(
    viewport.engineThrottlePct,
    engineCycle.idleSpoolFraction
  );
  const f110TargetSpool = 0.26 + 0.74 * (viewport.engineThrottlePct / 100);
  const isLiveOperating = !isF110 && (viewport.engineRunning || liveSpool > 0.004);
  const activeSpool = isLiveOperating
    ? Math.max(0.01, liveSpool > 0.004 ? liveSpool : microTargetSpool)
    : 1.0;
  const activeCycle = useMemo(
    () => (isLiveOperating ? computeJetEngineOperatingPoint(jetEngineParams, activeSpool) : engineCycle),
    [isLiveOperating, jetEngineParams, activeSpool, engineCycle]
  );

  // Dynamic educational cycle metrics synchronized with live spool & off-design physics
  const f110Spool =
    viewport.engineRunning || liveSpool > 0.004
      ? Math.max(liveSpool, viewport.engineRunning ? f110TargetSpool : 0)
      : 0;
  const isF110LiveOperating = isF110 && (viewport.engineRunning || liveSpool > 0.004);
  const activeTurbofanCycle = useMemo(
    () =>
      isF110LiveOperating
        ? computeTurbofanOperatingPoint(turbofanParams, viewport.engineThrottlePct, f110Spool)
        : turbofanDesignWet,
    [isF110LiveOperating, turbofanParams, viewport.engineThrottlePct, f110Spool, turbofanDesignWet]
  );

  const localizedSimpleParts = useMemo(
    () => getSimpleEngineParts(language),
    [language]
  );
  const localizedSectionLabels = useMemo(
    () => getEngineSectionLabels(language),
    [language]
  );

  if (!activeProject || !aircraft || !wb || !aero || !symmetryReport || !designHealth) {
    return (
      <div className="p-4 sm:p-6 max-w-2xl mx-auto">
        <EmptyState
          title={t('No Aircraft 3D Project Active', 'Tidak Ada Proyek Pesawat 3D Aktif')}
          description={t(
            'The active project does not use the RC Aircraft 3D module, or no project is selected. Load the F-22 Twin-Engine RC Jet example or create an RC Aircraft project.',
            'Proyek aktif tidak menggunakan modul Pesawat RC 3D, atau belum ada proyek dipilih. Muat contoh F-22 Twin-Engine RC Jet atau buat proyek Pesawat RC.'
          )}
          action={
            <div className="flex flex-wrap gap-2 justify-center">
              <button
                type="button"
                onClick={() => void loadExampleProject()}
                className="min-h-[40px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
              >
                {t('Load F-22 Example Project', 'Muat Proyek Contoh F-22')}
              </button>
              <button
                type="button"
                onClick={() => setRoute('projects')}
                className="min-h-[40px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px]"
              >
                {t('Go to Projects', 'Buka Proyek')}
              </button>
            </div>
          }
        />
      </div>
    );
  }

  const g = aircraft.geometry;
  const defG = SCIENTIFIC_DEFAULTS.geometry;
  const defAero = SCIENTIFIC_DEFAULTS.aeroTestConditions;

  const selectedPartMeta = viewport.selectedPartId
    ? ASSEMBLY_PART_MAP[viewport.selectedPartId] ?? null
    : null;
  const selectedSimpleEngineMeta = viewport.selectedPartId
    ? localizedSimpleParts[viewport.selectedPartId] ?? null
    : null;
  const liveRpmActual = isF110
    ? isF110LiveOperating
      ? activeTurbofanCycle.n1Rpm
      : 0
    : isLiveOperating
      ? Math.round(jetEngineParams.designRpm * activeSpool)
      : 0;
  const estRpm = liveRpmActual;
  const estOpr = isF110
    ? activeTurbofanCycle.effectiveOpr.toFixed(1)
    : isLiveOperating
      ? activeCycle.overallPressureRatio.toFixed(2)
      : '1.00';
  const estEgtC = isF110
    ? activeTurbofanCycle.egtCelsius
    : isLiveOperating
      ? activeCycle.egtCelsius
      : 15;
  const activeEngineSectionInfo = localizedSectionLabels[viewport.engineSectionFocus];

  const applyEngineSuggestion = (s: CoupledParameterSuggestion) => {
    updateJetEngineParam(s.targetKey as keyof JetEngineDesignParams, s.suggestedValue);
  };

  const applyAllEngineSuggestions = (list: CoupledParameterSuggestion[]) => {
    const appliedTargets = new Set<string>();
    for (const s of list) {
      if (appliedTargets.has(s.targetKey)) continue;
      appliedTargets.add(s.targetKey);
      updateJetEngineParam(s.targetKey as keyof JetEngineDesignParams, s.suggestedValue);
    }
  };

  const applyAircraftSuggestion = (s: CoupledParameterSuggestion) => {
    updateGeometryParam(s.targetKey as keyof AircraftGeometryParams, s.suggestedValue);
  };

  const applyAllAircraftSuggestions = (list: CoupledParameterSuggestion[]) => {
    const appliedTargets = new Set<string>();
    for (const s of list) {
      if (appliedTargets.has(s.targetKey)) continue;
      appliedTargets.add(s.targetKey);
      updateGeometryParam(s.targetKey as keyof AircraftGeometryParams, s.suggestedValue);
    }
  };

  const engineInspectorContent = (
    <div className="space-y-3">
      {/* Journal-Backed Jet Engine Design Health Banner */}
      <div
        className={`rounded-[2px] border p-2.5 space-y-2 ${
          engineHealth.overallStatus === 'critical'
            ? 'border-[#EF5350]/70 bg-[#EF5350]/10'
            : engineHealth.overallStatus === 'warning'
              ? 'border-[#F2B84B]/60 bg-[#F2B84B]/10'
              : 'border-[#28C78A]/50 bg-[#28C78A]/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-caption font-semibold uppercase tracking-wider text-[#F5F5F5]">
              {t('Jet Engine Journal Health', 'Kesehatan Jurnal Mesin Jet')}
            </div>
            <div className="text-xs text-[#D4D4D4] mt-0.5">{engineHealth.headline}</div>
          </div>
          <ResetButton
            label={t('Reset All', 'Reset Semua')}
            title={t(
              'Reset all jet engine parameters to KJ-66 / Zweifel scientific baseline',
              'Reset semua parameter mesin jet ke standar ilmiah KJ-66 / Zweifel'
            )}
            onClick={() => resetJetEngineParams('all')}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-caption">
          <div className="bg-[#0D0D0D] border border-[#28C78A]/40 px-2 py-1 rounded-[2px] text-[#28C78A]">
            {engineHealth.optimalCount} Optimal
          </div>
          <div className="bg-[#0D0D0D] border border-[#F2B84B]/40 px-2 py-1 rounded-[2px] text-[#F2B84B]">
            {engineHealth.warningCount} {t('Over/Under', 'Peringatan')}
          </div>
          <div className="bg-[#0D0D0D] border border-[#EF5350]/40 px-2 py-1 rounded-[2px] text-[#EF5350]">
            {engineHealth.criticalCount} {t('Critical', 'Kritis')}
          </div>
        </div>
        {(engineHealth.criticalCount > 0 || engineHealth.warningCount > 0) && (
          <ul className="space-y-1 pt-1 border-t border-[#292929]/70 text-caption">
            {engineHealth.systemChecks
              .filter((c) => c.status !== 'optimal')
              .map((chk) => (
                <li key={chk.key} className="flex items-start justify-between gap-1.5">
                  <span className="text-[#F5F5F5]">
                    {chk.label}: {chk.reason}
                  </span>
                  <FitStatusBadge status={chk.status} text={chk.badgeText} />
                </li>
              ))}
          </ul>
        )}
        {engineHealth.coupledRecommendations.length > 0 && (
          <div className="pt-1.5 border-t border-[#292929]/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-semibold text-[#00D9FF]">
                {t(
                  'Coupled Parameter Recommendations (Journal)',
                  'Saran Penyesuaian Parameter Terkait (Jurnal Ilmiah)'
                )}
              </span>
              <button
                type="button"
                onClick={() => applyAllEngineSuggestions(engineHealth.coupledRecommendations)}
                className="px-2 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25 shrink-0"
              >
                {t('Apply All Suggestions', 'Terapkan Semua Saran')}
              </button>
            </div>
            <ul className="space-y-1">
              {engineHealth.coupledRecommendations.map((rec) => (
                <li
                  key={rec.id}
                  className="bg-[#0A1116] border border-[#00D9FF]/30 rounded-[2px] p-1.5 space-y-0.5 text-caption"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-medium text-[#F5F5F5]">{rec.actionText}</span>
                    <button
                      type="button"
                      onClick={() => applyEngineSuggestion(rec)}
                      className="shrink-0 px-1.5 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25"
                    >
                      {t('Apply', 'Terapkan')}
                    </button>
                  </div>
                  <div className="text-2xs text-[#D4D4D4]">{rec.rationale}</div>
                  <div className="text-2xs text-[#A1A1AA]">
                    {t('Journal:', 'Jurnal:')} {rec.journalReference}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Selected Part / Active Section Summary */}
      <Panel
        title={isF110 ? 'F110-GE-129 Turbofan (MIT 3D)' : 'Parametric Micro-Jet Core'}
        subtitle={activeEngineSectionInfo.label}
        action={<ProvenanceTag provenance="theoretical" compact />}
      >
        <div className="space-y-2 text-xs">
          <p className="text-caption text-[#D4D4D4] leading-relaxed">
            {activeEngineSectionInfo.description}
          </p>
          {!isF110 && (
            <div>
              <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
                Standalone Scientific Preset
              </span>
              <CadDropdown
                ariaLabel="Standalone Scientific Preset"
                prefix="Preset"
                value={activePresetId}
                options={[
                  ...MICROJET_PRESETS.map((p) => ({
                    value: p.id,
                    label: p.label,
                    shortLabel: p.shortLabel,
                  })),
                  ...(activePresetId === 'custom'
                    ? [{ value: 'custom', label: 'Custom Modified', shortLabel: 'Custom' }]
                    : []),
                ]}
                onChange={(val) => {
                  const found = MICROJET_PRESETS.find((p) => p.id === val);
                  if (found) {
                    applyJetEnginePreset(found.params);
                  }
                }}
              />
            </div>
          )}
          <div className="grid grid-cols-3 gap-1.5 font-mono-num">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Live RPM</span>
              <span className="text-[#00D9FF]">{estRpm.toLocaleString()}</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Live OPR</span>
              <span className="text-[#F5F5F5]">{estOpr}:1</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Live EGT</span>
              <span className="text-[#FF9B45]">{estEgtC} C</span>
            </div>
          </div>
          {viewport.selectedPartId && (
            <div className="bg-[#171717] border border-[#00D9FF]/60 rounded-[2px] p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#00D9FF] truncate">
                  {selectedSimpleEngineMeta?.label ?? viewport.selectedPartId}
                </span>
                <button
                  type="button"
                  onClick={() => setViewport({ selectedPartId: null })}
                  className="text-caption text-[#A1A1AA] hover:text-[#F5F5F5] underline"
                >
                  Clear
                </button>
              </div>
              {selectedSimpleEngineMeta && (
                <p className="text-caption text-[#D4D4D4] mt-1">
                  {selectedSimpleEngineMeta.description}
                </p>
              )}
            </div>
          )}
        </div>
      </Panel>

      {/* Panel 1: Engine Dimensions & Nozzle */}
      <Panel
        title="Engine Dimensions & Nozzle"
        subtitle="KJ-66 / Gas Turbine L/D & Hub-Tip Bounds"
        action={
          <ResetButton
            title="Reset engine dimensions"
            onClick={() => resetJetEngineParams('dimensions')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="eng-length"
            label="Overall Engine Length"
            value={jetEngineParams.engineLengthMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.engineLengthMm}
            health={engineHealth.fields.engineLengthMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={140}
            max={520}
            step={5}
            onChange={(v) => updateJetEngineParam('engineLengthMm', v)}
          />
          <NumberInputRow
            id="eng-outer-dia"
            label="Outer Casing Diameter"
            value={jetEngineParams.outerDiameterMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.outerDiameterMm}
            health={engineHealth.fields.outerDiameterMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={65}
            max={260}
            step={2}
            onChange={(v) => updateJetEngineParam('outerDiameterMm', v)}
          />
          <NumberInputRow
            id="eng-comp-dia"
            label="Compressor Tip Diameter"
            value={jetEngineParams.compressorDiameterMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.compressorDiameterMm}
            health={engineHealth.fields.compressorDiameterMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={40}
            max={220}
            step={2}
            onChange={(v) => updateJetEngineParam('compressorDiameterMm', v)}
          />
          <NumberInputRow
            id="eng-hub-tip"
            label="Inlet Hub-to-Tip Ratio"
            value={jetEngineParams.hubTipRatio}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.hubTipRatio}
            health={engineHealth.fields.hubTipRatio}
            onApplySuggestion={applyEngineSuggestion}
            unit="-"
            min={0.25}
            max={0.75}
            step={0.02}
            onChange={(v) => updateJetEngineParam('hubTipRatio', v)}
          />
          <NumberInputRow
            id="eng-nozzle-dia"
            label="Exhaust Nozzle Exit Dia."
            value={jetEngineParams.nozzleExitDiameterMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.nozzleExitDiameterMm}
            health={engineHealth.fields.nozzleExitDiameterMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={28}
            max={180}
            step={2}
            onChange={(v) => updateJetEngineParam('nozzleExitDiameterMm', v)}
          />
          <NumberInputRow
            id="eng-cover-thick"
            label="Cover Wall Thickness"
            value={jetEngineParams.coverThicknessMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.coverThicknessMm}
            health={engineHealth.fields.coverThicknessMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={0.8}
            max={8.0}
            step={0.2}
            onChange={(v) => updateJetEngineParam('coverThicknessMm', v)}
          />
          <NumberInputRow
            id="eng-intake-len"
            label="Intake Bellmouth Length"
            value={jetEngineParams.intakeLengthMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.intakeLengthMm}
            health={engineHealth.fields.intakeLengthMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={20}
            max={120}
            step={5}
            onChange={(v) => updateJetEngineParam('intakeLengthMm', v)}
          />
        </div>
      </Panel>

      {/* Panel 1B: Main Shaft & Bearing Assembly (Section E) */}
      <Panel
        title={t('Main Shaft & Bearing Assembly (Section E)', 'Main Shaft & Bearing Assembly (Bagian E)')}
        subtitle="Rao Rotor Dynamics & Harris Hybrid Ceramic DN"
        action={
          <ResetButton
            title={t('Reset shaft and bearing geometry', 'Reset geometri poros dan bantalan')}
            onClick={() => resetJetEngineParams('shaft_cover')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="eng-shaft-dia"
            label="Main Shaft Diameter"
            value={jetEngineParams.shaftDiameterMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.shaftDiameterMm}
            health={engineHealth.fields.shaftDiameterMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={6}
            max={28}
            step={1}
            onChange={(v) => updateJetEngineParam('shaftDiameterMm', v)}
          />
          <NumberInputRow
            id="eng-bearing-span"
            label="Bearing Support Span"
            value={jetEngineParams.bearingSpanMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.bearingSpanMm}
            health={engineHealth.fields.bearingSpanMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={60}
            max={340}
            step={5}
            onChange={(v) => updateJetEngineParam('bearingSpanMm', v)}
          />
          <NumberInputRow
            id="eng-tip-clearance"
            label="Radial Blade Tip Clearance (ISO)"
            value={jetEngineParams.tipClearanceMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.tipClearanceMm}
            health={engineHealth.fields.tipClearanceMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={0.1}
            max={2.0}
            step={0.05}
            onChange={(v) => updateJetEngineParam('tipClearanceMm', v)}
          />
          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#292929] font-mono-num text-caption">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Whirl Margin</span>
              <span className={engineCycle.shaftCriticalRpmRatio >= 1.25 ? 'text-[#28C78A]' : 'text-[#EF5350]'}>
                {engineCycle.shaftCriticalRpmRatio.toFixed(2)}x
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Bearing DN</span>
              <span className="text-[#00D9FF]">{(activeCycle.bearingDnIndex / 1e6).toFixed(2)}M</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Cover Stress</span>
              <span className="text-[#F5F5F5]">{activeCycle.casingHoopStressMPa.toFixed(1)} MPa</span>
            </div>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] p-2 rounded-[2px] space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-2xs uppercase tracking-wider text-[#A1A1AA]">
              <span>ISO Manufacturing & Rotor Tolerance</span>
              <span className="text-[#28C78A] font-mono-num">
                ISO 2768-1 f (+/-{engineCycle.isoCasingToleranceMm.toFixed(2)} mm)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono-num text-caption">
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Hot Tip Margin</span>
                <span
                  className={
                    engineCycle.hotTipClearanceMarginMm >= 0.1
                      ? 'text-[#28C78A]'
                      : engineCycle.hotTipClearanceMarginMm >= 0.03
                        ? 'text-[#F2B84B]'
                        : 'text-[#EF5350]'
                  }
                >
                  {engineCycle.hotTipClearanceMarginMm.toFixed(2)} mm
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">
                  ISO 21940-11 G2.5 ({fmtMassG(engineCycle.rotorMassG)})
                </span>
                <span className="text-[#00D9FF] truncate block">
                  {engineCycle.isoBalanceMaxUnbalanceGmm.toFixed(3)} g-mm ({engineCycle.isoBalanceEccentricityUm.toFixed(2)} um)
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Tip Loss (AGARD)</span>
                <span className="text-[#F5F5F5]">-{engineCycle.tipClearanceLossPct.toFixed(1)}% eff</span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">M32 Bearing Mode</span>
                <span className="text-[#F5F5F5] truncate block">
                  {Math.round(engineCycle.rotorLumpedCriticalRpm).toLocaleString()} RPM
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Bearing OD / Tunnel</span>
                <span className="text-[#00D9FF] truncate block">
                  {engineCycle.bearingOuterDiaMm} / {engineCycle.bearingTunnelOdMm} mm
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Tunnel Gap (CORE)</span>
                <span className={engineCycle.tunnelRadialClearanceMm >= 3.0 ? 'text-[#28C78A]' : 'text-[#EF5350]'}>
                  {engineCycle.tunnelRadialClearanceMm.toFixed(1)} mm
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Outer Annulus (CORE)</span>
                <span className={engineCycle.outerAnnulusGapMm >= 4.0 ? 'text-[#28C78A]' : 'text-[#EF5350]'}>
                  {engineCycle.outerAnnulusGapMm.toFixed(1)} mm
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Brg Axial Margin</span>
                <span className={engineCycle.axialBearingMarginMm >= 1.5 ? 'text-[#28C78A]' : engineCycle.axialBearingMarginMm >= 0 ? 'text-[#F2B84B]' : 'text-[#EF5350]'}>
                  {engineCycle.axialBearingMarginMm.toFixed(1)} mm
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] col-span-2 min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">
                  1:1 Axial Stack ({preferences.lengthDisplayUnit})
                </span>
                <span className="text-[#D4D4D4] truncate block">
                  L {fmtLenMm(engineCycle.layout.engineLengthMm)} | Brg {fmtLenMm(engineCycle.layout.xFrontBearingMm)} / {fmtLenMm(engineCycle.layout.xRearBearingMm)} | Comb {fmtLenMm(engineCycle.layout.combustorLengthMm)}
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] col-span-2 min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">
                  SKF Bearing + Windage Loss (Mech Eff {activeCycle.mechanicalEfficiencyPct.toFixed(2)}%)
                </span>
                <span className="text-[#FF9B45] truncate block">
                  {(activeCycle.bearingFrictionPowerW + activeCycle.discWindagePowerW).toFixed(0)} W ({activeCycle.bearingFrictionPowerW.toFixed(0)} W brg + {activeCycle.discWindagePowerW.toFixed(0)} W wind)
                </span>
              </div>
              <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] col-span-2 min-w-0">
                <span className="block text-2xs text-[#A1A1AA] font-sans truncate">
                  Shaft &amp; Housing Fit ({engineCycle.isoHousingFitCode})
                </span>
                <span className="text-[#D4D4D4] truncate block" title={engineCycle.isoShaftFitCode}>
                  {engineCycle.isoShaftFitCode}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Panel>

      {/* Panel 2: Compressor & Diffuser Blading */}
      <Panel
        title="Compressor & Diffuser Blading"
        subtitle="Lieblein NACA Diffusion & de Haller >= 0.72"
        action={
          <ResetButton
            title="Reset compressor blading"
            onClick={() => resetJetEngineParams('compressor')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="eng-comp-stages"
            label={t('Compressor Rotor Stages (Rotor Group)', 'Tingkat Rotor Kompresor (Bagian Baling)')}
            value={jetEngineParams.compressorStages}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.compressorStages}
            health={engineHealth.fields.compressorStages}
            onApplySuggestion={applyEngineSuggestion}
            unit="stg"
            min={1}
            max={6}
            step={1}
            onChange={(v) => updateJetEngineParam('compressorStages', Math.round(v))}
          />
          <NumberInputRow
            id="eng-comp-blades"
            label={t('Compressor Rotor Blade Count', 'Jumlah Sudu Rotor Kompresor')}
            value={jetEngineParams.compressorBladeCount}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.compressorBladeCount}
            health={engineHealth.fields.compressorBladeCount}
            onApplySuggestion={applyEngineSuggestion}
            unit="blades"
            min={6}
            max={48}
            step={1}
            onChange={(v) => updateJetEngineParam('compressorBladeCount', Math.round(v))}
          />
          <NumberInputRow
            id="eng-diffuser-vanes"
            label={t('Diffuser Stator Vane Count', 'Jumlah Sudu Stator Diffuser')}
            value={jetEngineParams.diffuserVaneCount}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.diffuserVaneCount}
            health={engineHealth.fields.diffuserVaneCount}
            onApplySuggestion={applyEngineSuggestion}
            unit="vanes"
            min={7}
            max={40}
            step={1}
            onChange={(v) => updateJetEngineParam('diffuserVaneCount', Math.round(v))}
          />
          <NumberInputRow
            id="eng-blade-chord"
            label={t('Blade Chord Width', 'Lebar Chord Sudu (Blade)')}
            value={jetEngineParams.bladeChordMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.bladeChordMm}
            health={engineHealth.fields.bladeChordMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={6}
            max={34}
            step={1}
            onChange={(v) => updateJetEngineParam('bladeChordMm', v)}
          />
          <NumberInputRow
            id="eng-blade-thick"
            label={t('Blade Airfoil Thickness', 'Ketebalan Airfoil Sudu')}
            value={jetEngineParams.bladeThicknessMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.bladeThicknessMm}
            health={engineHealth.fields.bladeThicknessMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={0.8}
            max={5.0}
            step={0.2}
            onChange={(v) => updateJetEngineParam('bladeThicknessMm', v)}
          />
          <NumberInputRow
            id="eng-blade-pitch"
            label={t('Blade Pitch / Stagger Angle', 'Sudut Pitch / Stagger Sudu')}
            value={jetEngineParams.bladePitchDeg}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.bladePitchDeg}
            health={engineHealth.fields.bladePitchDeg}
            onApplySuggestion={applyEngineSuggestion}
            unit="deg"
            min={18}
            max={65}
            step={1}
            onChange={(v) => updateJetEngineParam('bladePitchDeg', v)}
          />
        </div>
      </Panel>

      {/* Panel 3: Turbine & NGV Blading */}
      <Panel
        title={t('Turbine & NGV Blading', 'Sudu Turbin & NGV')}
        subtitle="Zweifel (1945) 0.8-1.08 & Campbell GCD <= 2"
        action={
          <ResetButton
            title={t('Reset turbine blading', 'Reset sudu turbin')}
            onClick={() => resetJetEngineParams('turbine')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="eng-turb-dia"
            label={t('Turbine Rotor Tip Diameter', 'Diameter Ujung Rotor Turbin')}
            value={jetEngineParams.turbineDiameterMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.turbineDiameterMm}
            health={engineHealth.fields.turbineDiameterMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={38}
            max={210}
            step={2}
            onChange={(v) => updateJetEngineParam('turbineDiameterMm', v)}
          />
          <NumberInputRow
            id="eng-turb-stages"
            label={t('Turbine Rotor Stages (Turbine Group)', 'Tingkat Rotor Turbin (Bagian Turbin)')}
            value={jetEngineParams.turbineStages}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.turbineStages}
            health={engineHealth.fields.turbineStages}
            onApplySuggestion={applyEngineSuggestion}
            unit="stg"
            min={1}
            max={4}
            step={1}
            onChange={(v) => updateJetEngineParam('turbineStages', Math.round(v))}
          />
          <NumberInputRow
            id="eng-turb-blades"
            label="Turbine Rotor Blade Count"
            value={jetEngineParams.turbineBladeCount}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.turbineBladeCount}
            health={engineHealth.fields.turbineBladeCount}
            onApplySuggestion={applyEngineSuggestion}
            unit="blades"
            min={10}
            max={54}
            step={1}
            onChange={(v) => updateJetEngineParam('turbineBladeCount', Math.round(v))}
          />
          <NumberInputRow
            id="eng-ngv-vanes"
            label="Turbine NGV Vane Count"
            value={jetEngineParams.turbineNgvCount}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.turbineNgvCount}
            health={engineHealth.fields.turbineNgvCount}
            onApplySuggestion={applyEngineSuggestion}
            unit="vanes"
            min={9}
            max={42}
            step={1}
            onChange={(v) => updateJetEngineParam('turbineNgvCount', Math.round(v))}
          />
        </div>
      </Panel>

      {/* Panel 4: Operating Point & Cycle */}
      <Panel
        title="Operating Point & Brayton Cycle"
        subtitle="Saravanamuttoo / Mattingly Thermal Limits"
        action={
          <ResetButton
            title="Reset operating RPM and T04"
            onClick={() => resetJetEngineParams('cycle')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="eng-rpm"
            label="Design Max Speed"
            value={jetEngineParams.designRpm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.designRpm}
            health={engineHealth.fields.designRpm}
            onApplySuggestion={applyEngineSuggestion}
            unit="RPM"
            min={30000}
            max={175000}
            step={1000}
            onChange={(v) => updateJetEngineParam('designRpm', v)}
          />
          <NumberInputRow
            id="eng-t04"
            label="Turbine Inlet Temp (T04)"
            value={jetEngineParams.turbineInletTempK}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.turbineInletTempK}
            health={engineHealth.fields.turbineInletTempK}
            onApplySuggestion={applyEngineSuggestion}
            unit="K"
            min={850}
            max={1450}
            step={10}
            onChange={(v) => updateJetEngineParam('turbineInletTempK', v)}
          />
          <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] flex items-center justify-between text-caption font-mono-num">
            <span className="text-[#A1A1AA] font-sans">Self-Sustaining Idle RPM</span>
            <span className="text-[#00D9FF]">
              {engineCycle.selfSustainingIdleRpm.toLocaleString()} RPM ({Math.round(engineCycle.idleSpoolFraction * 100)}%)
            </span>
          </div>
        </div>
      </Panel>

      {/* Panel 5: DIY Fuel Line & Accessory System */}
      <Panel
        title="DIY Fuel Line & Accessory System"
        subtitle="Lefebvre & Ballal Combustion Manifold Continuity"
        action={
          <ResetButton
            title="Reset DIY fuel line and accessories"
            onClick={() => resetJetEngineParams('fuel')}
          />
        }
      >
        <div className="space-y-2.5">
          <div>
            <span className="block text-caption text-[#A1A1AA] mb-1">
              {t('External Routing Mode (3D Model)', 'Mode Jalur Eksternal (Model 3D)')}
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'fuel_only', label: t('Fuel Only (DIY Default)', 'Fuel Saja (Default DIY)') },
                  { id: 'fuel_and_ecu', label: t('Fuel + Electric ECU', 'Fuel + ECU Listrik') },
                  { id: 'bare_core', label: t('No External Lines (Core)', 'Tanpa Jalur (Core)') },
                ] as const
              ).map((mode) => {
                const active = jetEngineParams.accessoryMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateJetEngineParam('accessoryMode', mode.id)}
                    className={`min-h-[32px] px-1.5 py-1 text-2xs leading-tight font-medium rounded-[2px] border transition-colors ${
                      active
                        ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                        : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          </div>

          <NumberInputRow
            id="eng-fuel-injectors"
            label="Fuel Ring Injector Ports"
            value={jetEngineParams.fuelInjectorCount}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.fuelInjectorCount}
            health={engineHealth.fields.fuelInjectorCount}
            onApplySuggestion={applyEngineSuggestion}
            unit="ports"
            min={3}
            max={16}
            step={1}
            onChange={(v) => updateJetEngineParam('fuelInjectorCount', Math.round(v))}
          />
          <NumberInputRow
            id="eng-fuel-dia"
            label="Fuel Supply Line Diameter"
            value={jetEngineParams.fuelLineDiameterMm}
            defaultValue={DEFAULT_JET_ENGINE_PARAMS.fuelLineDiameterMm}
            health={engineHealth.fields.fuelLineDiameterMm}
            onApplySuggestion={applyEngineSuggestion}
            unit="mm"
            min={2}
            max={10}
            step={0.5}
            onChange={(v) => updateJetEngineParam('fuelLineDiameterMm', v)}
          />

          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#292929] font-mono-num text-caption">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Est. Fuel Flow</span>
              <span className="text-[#FF9B45]">{activeCycle.fuelFlowMlMin} mL/min</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Injector Pitch</span>
              <span className="text-[#F5F5F5]">{engineCycle.injectorPitchMm.toFixed(1)} mm</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Total Rotor Blades</span>
              <span className="text-[#00D9FF]">{engineCycle.totalRotatingBlades} blades</span>
            </div>
          </div>
        </div>
      </Panel>

      {/* Panel 6: GitHub Repo Benchmark & 3D CAD Reference */}
      <Panel
        title="Benchmark Repo GitHub (KJ-66 / RSS CORE)"
        subtitle="Xiang 2017, GTBA, RSS CORE limits, Aditya200247 CadQuery"
      >
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono-num text-caption">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Inducer M1s,rel</span>
              <span
                className={
                  activeCycle.inducerRelMach <= 0.9
                    ? 'text-[#28C78A]'
                    : activeCycle.inducerRelMach <= 1.0
                      ? 'text-[#F2B84B]'
                      : 'text-[#EF5350]'
                }
              >
                {activeCycle.inducerRelMach.toFixed(3)}
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">U2 Impeller</span>
              <span
                className={
                  activeCycle.impellerTipSpeedMs <= 520
                    ? 'text-[#28C78A]'
                    : activeCycle.impellerTipSpeedMs <= 560
                      ? 'text-[#F2B84B]'
                      : 'text-[#EF5350]'
                }
              >
                {activeCycle.impellerTipSpeedMs.toFixed(0)} m/s
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">U tip Turbine</span>
              <span
                className={
                  activeCycle.turbineTipSpeedMs <= 450
                    ? 'text-[#28C78A]'
                    : activeCycle.turbineTipSpeedMs <= 500
                      ? 'text-[#F2B84B]'
                      : 'text-[#EF5350]'
                }
              >
                {activeCycle.turbineTipSpeedMs.toFixed(0)} m/s
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Turbine AN²</span>
              <span
                className={
                  activeCycle.turbineAn2 <= 5e7
                    ? 'text-[#28C78A]'
                    : activeCycle.turbineAn2 <= 6e7
                      ? 'text-[#F2B84B]'
                      : 'text-[#EF5350]'
                }
              >
                {(activeCycle.turbineAn2 / 1e7).toFixed(2)}e7
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0 col-span-2 sm:col-span-2">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Burst Margin (Robinson)</span>
              <span
                className={
                  activeCycle.impellerBurstMargin >= 1.5
                    ? 'text-[#28C78A]'
                    : activeCycle.impellerBurstMargin >= 1.2
                      ? 'text-[#F2B84B]'
                      : 'text-[#EF5350]'
                }
              >
                {activeCycle.impellerBurstMargin.toFixed(2)}x (min 1.50x)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono-num text-caption">
            <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">V_exit Nozzle</span>
              <span className="text-[#00D9FF] truncate block">{activeCycle.exhaustVelocityMs.toFixed(0)} m/s</span>
            </div>
            <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">TSFC</span>
              <span className="text-[#F5F5F5] truncate block">{activeCycle.tsfcGKnS.toFixed(1)} g/kNs</span>
            </div>
            <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">NPR</span>
              <span className="text-[#FF9B45] truncate block">
                {activeCycle.nozzlePressureRatio.toFixed(2)} ({activeCycle.nozzleChoked ? 'Choked' : 'Subsonic'})
              </span>
            </div>
            <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">FAR (cp(T))</span>
              <span className="text-[#28C78A] truncate block">{activeCycle.fuelAirRatio.toFixed(4)}</span>
            </div>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-2 space-y-1 text-caption">
            <div className="grid grid-cols-3 gap-1 text-2xs uppercase tracking-wider text-[#A1A1AA] pb-1 border-b border-[#292929]">
              <span>Metric</span>
              <span className="truncate">CRAFTLAB (live)</span>
              <span className="truncate">KJ-66 publikasi</span>
            </div>
            {[
              {
                label: 'Thrust',
                live: engineCycle.estimatedThrustN,
                ref: engineCycle.kj66Benchmark.thrustN,
                fmt: (v: number) => `${v.toFixed(1)} N`,
              },
              {
                label: 'RPM',
                live: jetEngineParams.designRpm,
                ref: engineCycle.kj66Benchmark.rpm,
                fmt: (v: number) => `${(v / 1000).toFixed(0)}k`,
              },
              {
                label: 'mdot',
                live: engineCycle.airMassFlowKgS,
                ref: engineCycle.kj66Benchmark.mdotKgS,
                fmt: (v: number) => `${v.toFixed(2)} kg/s`,
              },
              {
                label: 'OPR',
                live: engineCycle.overallPressureRatio,
                ref: engineCycle.kj66Benchmark.pr,
                fmt: (v: number) => `${v.toFixed(2)}:1`,
              },
              {
                label: 'EGT (T05)',
                live: engineCycle.egtCelsius + 273.15,
                ref: engineCycle.kj66Benchmark.egtK,
                fmt: (v: number) => `${v.toFixed(0)} K`,
              },
            ].map((row) => {
              const diffPct = ((row.live - row.ref) / Math.max(1e-6, row.ref)) * 100;
              return (
                <div key={row.label} className="grid grid-cols-3 gap-1 font-mono-num text-caption py-0.5">
                  <span className="text-[#A1A1AA] font-sans truncate">{row.label}</span>
                  <span className="text-[#00D9FF] truncate">
                    {row.fmt(row.live)} ({diffPct >= 0 ? '+' : ''}
                    {diffPct.toFixed(0)}%)
                  </span>
                  <span className="text-[#D4D4D4] truncate">{row.fmt(row.ref)}</span>
                </div>
              );
            })}
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-2 text-2xs text-[#B8B8B8] space-y-1">
            <div className="text-[#F2B84B] font-semibold uppercase tracking-wider">
              {t('Cloned 3D CAD Assets (CAD Ref Dropdown)', 'Aset 3D Hasil Clone (Ref CAD Dropdown)')}
            </div>
            <div className="truncate">
              {t(
                'Active STLs: kj66_turbojet_cutaway.stl & kj66_turbojet_full.stl (Aditya200247/Micro-Turbojet: no explicit license, used for visual/educational reference)',
                'STL Aktif: kj66_turbojet_cutaway.stl & kj66_turbojet_full.stl (Aditya200247/Micro-Turbojet: tanpa lisensi eksplisit, dipakai sebagai referensi visual/edukasi)'
              )}
            </div>
            <div className="truncate">
              {t(
                'Combustor STL: kj66_fuel_chamber.stl (Akash-9070/Turbo3D, MIT)',
                'STL Combustor: kj66_fuel_chamber.stl (Akash-9070/Turbo3D, MIT)'
              )}
            </div>
            <div className="truncate">
              {t(
                'Archived STEP (/root/repos/3dengine): Aditya200247 turbojet.step, Turbo3D impeller.step, mpmithunkumar Stage-1/2 rotor+stator+turbine .stp, Varuntejas1 assembly.step',
                'STEP Arsip (/root/repos/3dengine): Aditya200247 turbojet.step, Turbo3D impeller.step, mpmithunkumar Stage-1/2 rotor+stator+turbine .stp, Varuntejas1 assembly.step'
              )}
            </div>
          </div>
        </div>
      </Panel>

      {/* Panel 7: Combustor 1D Screening, Diffuser & 7-Station Brayton Table */}
      <Panel
        title="Combustor 1D Screening & 7-Station Brayton"
        subtitle="CORE/combustor.py (Lefebvre), Diffuser Free-Vortex & Stations 0-8"
      >
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono-num text-caption">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Residence tau_res</span>
              <span
                className={
                  activeCycle.combustorResidenceTimeMs >= 1.8
                    ? 'text-[#28C78A]'
                    : activeCycle.combustorResidenceTimeMs >= 1.2
                      ? 'text-[#F2B84B]'
                      : 'text-[#EF5350]'
                }
              >
                {activeCycle.combustorResidenceTimeMs.toFixed(2)} ms
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">dP34 / P03 (K=20)</span>
              <span className="text-[#FF9B45]">{activeCycle.combustorPressureDropPct.toFixed(1)}%</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Combustor L/D</span>
              <span
                className={
                  activeCycle.combustorLdRatio >= 0.7 && activeCycle.combustorLdRatio <= 2.0
                    ? 'text-[#28C78A]'
                    : 'text-[#F2B84B]'
                }
              >
                {activeCycle.combustorLdRatio.toFixed(2)}
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px] min-w-0">
              <span className="block text-2xs text-[#A1A1AA] font-sans truncate">Diffuser alpha3</span>
              <span className="text-[#00D9FF]">{activeCycle.diffuserVaneAngleDeg.toFixed(1)} deg</span>
            </div>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-2 space-y-1 text-2xs">
            <div className="grid grid-cols-4 gap-1 uppercase tracking-wider text-[#A1A1AA] pb-1 border-b border-[#292929]">
              <span>Stn</span>
              <span className="truncate">Lokasi</span>
              <span>T (K)</span>
              <span>P (kPa) / V</span>
            </div>
            {activeCycle.stations.map((st) => (
              <div key={st.code} className="grid grid-cols-4 gap-1 font-mono-num py-0.5 text-caption">
                <span className="text-[#00D9FF]">St {st.code}</span>
                <span className="text-[#D4D4D4] font-sans truncate">{st.name}</span>
                <span className="text-[#F5F5F5]">{st.tempK.toFixed(0)}</span>
                <span className="text-[#B8B8B8] truncate">
                  {st.pressureKPa.toFixed(0)} / {st.velocityMs.toFixed(0)}m/s
                </span>
              </div>
            ))}
          </div>

          <AlertBanner
            tone="warning"
            title={t('Combustor & Flight Safety Limits', 'Batas Keamanan Ruang Bakar & Terbang')}
            message={t(
              'This 1D Lefebvre & CORE screening is for sizing/energy balance study only, not a pressure-vessel fabrication blueprint. Physical testing must use proven plans (e.g., KJ-66 GTBA) in a shielded test cell; for actual RC flight use a certified turbine or EDF.',
              'Screening 1D Lefebvre & CORE ini hanya untuk pembelajaran ukuran/neraca energi, bukan blueprint fabrikasi wadah bertekanan. Uji fisik wajib memakai plan terbukti (mis. KJ-66 GTBA) di test cell berpelindung; untuk RC terbang nyata gunakan turbin bersertifikat atau EDF.'
            )}
          />
        </div>
      </Panel>

      {/* Panel 8: Standalone CAD / FEA / Spec Exporter */}
      <Panel
        title="Standalone CAD / FEA / Spec Exporter"
        subtitle={t(
          'Export live parameters to CadQuery STEP, CalculiX FEA & JSON Dossier',
          'Ekspor parameter live ke CadQuery STEP, CalculiX FEA & JSON Dossier'
        )}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() =>
              triggerBrowserDownload(
                'craftlab_microjet_cadquery.py',
                generateCadQueryScript(jetEngineParams, engineCycle),
                'text/x-python'
              )
            }
            className="min-h-[34px] px-2 py-1.5 text-caption font-medium rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/10 text-[#00D9FF] hover:bg-[#00D9FF]/20 truncate"
          >
            CadQuery STEP (.py)
          </button>
          <button
            type="button"
            onClick={() =>
              triggerBrowserDownload(
                'craftlab_rotor_calculix.inp',
                generateCalculixRotorDeck(jetEngineParams, engineCycle),
                'text/plain'
              )
            }
            className="min-h-[34px] px-2 py-1.5 text-caption font-medium rounded-[2px] border border-[#FF9B45]/60 bg-[#FF9B45]/10 text-[#FF9B45] hover:bg-[#FF9B45]/20 truncate"
          >
            CalculiX FEA (.inp)
          </button>
          <button
            type="button"
            onClick={() =>
              triggerBrowserDownload(
                'craftlab_microjet_spec.json',
                generateStandaloneSpecJson(jetEngineParams, engineCycle, engineHealth),
                'application/json'
              )
            }
            className="min-h-[34px] px-2 py-1.5 text-caption font-medium rounded-[2px] border border-[#28C78A]/60 bg-[#28C78A]/10 text-[#28C78A] hover:bg-[#28C78A]/20 truncate"
          >
            Spec &amp; ISO (.json)
          </button>
        </div>
      </Panel>

      {/* Panel 9: Standalone Micro-Jet Offline Knowledge Base */}
      <Panel
        title={t('Standalone Micro-Jet Knowledge Base', 'Basis Pengetahuan Micro-Jet Mandiri')}
        subtitle={t(
          'Superalloy Materials, Ceramic Bearings, Engine References & ISO/Safety',
          'Material Superalloy, Bantalan Keramik, Referensi Mesin & ISO/Keselamatan'
        )}
      >
        <div className="space-y-2.5">
          <div className="grid grid-cols-4 gap-1" role="tablist" aria-label="Knowledge Base Tabs">
            {(
              [
                { id: 'alloys', label: 'Alloys' },
                { id: 'bearings', label: 'Bearings' },
                { id: 'engines', label: 'Engines' },
                { id: 'iso', label: 'ISO & Safety' },
              ] as const
            ).map((t) => {
              const active = kbTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setKbTab(t.id)}
                  className={`min-h-[30px] px-1.5 py-1 text-2xs font-medium rounded-[2px] border truncate transition-colors ${
                    active
                      ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                      : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {kbTab === 'alloys' && (
            <div className="space-y-1.5 text-2xs">
              {TURBOMACHINERY_ALLOYS.map((a) => (
                <div key={a.name} className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F5F5F5] truncate">{a.name}</span>
                    <span className="font-mono-num text-[#00D9FF] shrink-0">
                      {a.densityKgM3} kg/m3 | Max {a.maxServiceC} C
                    </span>
                  </div>
                  <div className="text-[#B8B8B8] truncate">
                    UTS {a.utsMPa} MPa | Yield {a.yieldMPa} MPa | CTE {a.cteUmMK} um/mK - {a.role}
                  </div>
                </div>
              ))}
            </div>
          )}

          {kbTab === 'bearings' && (
            <div className="space-y-1.5 text-2xs">
              {HIGHSPEED_BEARINGS.map((b) => (
                <div key={b.code} className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F5F5F5] truncate">{b.code}</span>
                    <span className="font-mono-num text-[#28C78A] shrink-0">
                      DN {(b.oilMistDnLimit / 1e6).toFixed(1)}M
                    </span>
                  </div>
                  <div className="text-[#B8B8B8] truncate">
                    {b.boreMm}x{b.odMm}x{b.widthMm} mm | {b.preloadN} | {b.isoFits}
                  </div>
                </div>
              ))}
            </div>
          )}

          {kbTab === 'engines' && (
            <div className="space-y-1.5 text-2xs">
              {PUBLISHED_REFERENCE_ENGINES.map((e) => (
                <div key={e.name} className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F5F5F5] truncate">{e.name}</span>
                    <span className="font-mono-num text-[#FF9B45] shrink-0">
                      {e.thrustN} N @ {(e.maxRpm / 1000).toFixed(0)}k
                    </span>
                  </div>
                  <div className="text-[#B8B8B8] truncate">
                    {e.diameterMm}x{e.lengthMm} mm | OPR {e.opr}:1 | EGT {e.egtC} C - {e.architecture}
                  </div>
                </div>
              ))}
            </div>
          )}

          {kbTab === 'iso' && (
            <div className="space-y-2 text-2xs">
              <div className="space-y-1">
                {ISO_STANDARDS_SUMMARY.map((iso) => (
                  <div key={iso.standard} className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-1.5">
                    <div className="font-semibold text-[#00D9FF] truncate">
                      {iso.standard} ({iso.grade})
                    </div>
                    <div className="text-[#D4D4D4]">{iso.rule}</div>
                  </div>
                ))}
              </div>
              <div className="bg-[#17110A] border border-[#F2B84B]/50 rounded-[2px] p-2 space-y-1">
                <div className="font-semibold text-[#F2B84B] uppercase tracking-wider">
                  Test-Cell Physical Safety Gates
                </div>
                <ul className="list-disc pl-3.5 space-y-0.5 text-[#D4D4D4]">
                  {TEST_CELL_SAFETY_CHECKLIST.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );

  const f110InspectorContent = (
    <div className="space-y-3">
      {/* Fighter Turbofan Journal Health Banner */}
      <div
        className={`rounded-[2px] border p-2.5 space-y-2 ${
          turbofanHealth.overallStatus === 'critical'
            ? 'border-[#EF5350]/70 bg-[#EF5350]/10'
            : turbofanHealth.overallStatus === 'warning'
              ? 'border-[#F2B84B]/60 bg-[#F2B84B]/10'
              : 'border-[#28C78A]/50 bg-[#28C78A]/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-caption font-semibold uppercase tracking-wider text-[#F5F5F5]">
              Fighter Turbofan Cycle Health
            </div>
            <div className="text-xs text-[#D4D4D4] mt-0.5">{turbofanHealth.headline}</div>
          </div>
          <ResetButton
            label="Reset All"
            title="Reset fighter turbofan parameters to GE F110-GE-129 baseline"
            onClick={resetTurbofanParams}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-caption">
          <div className="bg-[#0D0D0D] border border-[#28C78A]/40 px-2 py-1 rounded-[2px] text-[#28C78A]">
            {turbofanHealth.optimalCount} Optimal
          </div>
          <div className="bg-[#0D0D0D] border border-[#F2B84B]/40 px-2 py-1 rounded-[2px] text-[#F2B84B]">
            {turbofanHealth.warningCount} Over/Under
          </div>
          <div className="bg-[#0D0D0D] border border-[#EF5350]/40 px-2 py-1 rounded-[2px] text-[#EF5350]">
            {turbofanHealth.criticalCount} Critical
          </div>
        </div>
        {(turbofanHealth.criticalCount > 0 || turbofanHealth.warningCount > 0) && (
          <ul className="space-y-1 pt-1 border-t border-[#292929]/70 text-caption">
            {turbofanHealth.systemChecks
              .filter((c) => c.status !== 'optimal')
              .map((chk) => (
                <li key={chk.key} className="flex items-start justify-between gap-1.5">
                  <span className="text-[#F5F5F5]">
                    {chk.label}: {chk.reason}
                  </span>
                  <FitStatusBadge status={chk.status} text={chk.badgeText} />
                </li>
              ))}
          </ul>
        )}
      </div>

      {/* Engine Reference Selector & Live Dual-Spool Telemetry */}
      <Panel
        title="F110-GE-129 Turbofan (MIT 3D)"
        subtitle={activeEngineSectionInfo.label}
        action={<ProvenanceTag provenance="theoretical" compact />}
      >
        <div className="space-y-2.5 text-xs">
          <div>
            <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
              Fighter Propulsion Reference (F110 / F-22 F119)
            </span>
            <CadDropdown
              ariaLabel="Fighter Turbofan Reference"
              prefix="Engine"
              value={turbofanParams.presetId}
              options={TURBOFAN_PRESETS.map((p) => ({
                value: p.id,
                label: p.label,
                shortLabel: p.shortLabel,
              }))}
              onChange={(val) => {
                const found = TURBOFAN_PRESETS.find((p) => p.id === val);
                if (found) applyTurbofanPreset(found.params);
              }}
            />
          </div>

          <AlertBanner
            tone="info"
            title={t('3D Model Transparency vs F-22 Raptor', 'Kejujuran Model 3D vs F-22 Raptor')}
            message={t(
              'This 126-part 3D model is a GE F110-GE-129 cutaway (F-16/F-15EX). The real F-22 Raptor uses 2x P&W F119-PW-100 (Mach 1.6+ supercruise, BPR 0.30, 156 kN/engine). Select the preset above to compare both cycles.',
              'Model 3D 126-part ini adalah cutaway GE F110-GE-129 (F-16/F-15EX). Pesawat F-22 Raptor nyata menggunakan 2x P&W F119-PW-100 (supercruise Mach 1.6+, BPR 0.30, 156 kN/mesin). Pilih preset di atas untuk membandingkan siklus keduanya.'
            )}
          />

          <div className="grid grid-cols-3 gap-1.5 font-mono-num">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">N1 (LP Fan)</span>
              <span className="text-[#00D9FF]">
                {activeTurbofanCycle.n1Rpm.toLocaleString()} ({activeTurbofanCycle.n1Pct.toFixed(0)}%)
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">N2 (HP Core)</span>
              <span className="text-[#28C78A]">
                {activeTurbofanCycle.n2Rpm.toLocaleString()} ({activeTurbofanCycle.n2Pct.toFixed(0)}%)
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Regime</span>
              <span className={activeTurbofanCycle.afterburnerActive ? 'text-[#FF9B45]' : 'text-[#F5F5F5]'}>
                {activeTurbofanCycle.regime}
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Live OPR</span>
              <span className="text-[#F5F5F5]">{estOpr}:1</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Live EGT</span>
              <span className="text-[#FF9B45]">{estEgtC} C</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Net Thrust</span>
              <span className="text-[#00D9FF]">{activeTurbofanCycle.netThrustKn.toFixed(1)} kN</span>
            </div>
          </div>
        </div>
      </Panel>

      {/* Fighter Turbofan Cycle & Geometry Inputs */}
      <Panel
        title="Dual-Spool Geometry & Cycle"
        subtitle="Mattingly / Saravanamuttoo Mixed-Flow Model"
        action={<ResetButton title="Reset turbofan parameters" onClick={resetTurbofanParams} />}
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="tf-fan-dia"
            label="Fan Inlet Diameter"
            value={turbofanParams.fanDiameterMm}
            defaultValue={activeTurbofanPreset.params.fanDiameterMm}
            unit="mm"
            min={800}
            max={1600}
            step={10}
            onChange={(v) => updateTurbofanParam('fanDiameterMm', v)}
          />
          <NumberInputRow
            id="tf-bpr"
            label="Bypass Ratio (BPR)"
            value={turbofanParams.bypassRatio}
            defaultValue={activeTurbofanPreset.params.bypassRatio}
            health={turbofanHealth.fields.bypassRatio}
            unit="-"
            min={0.15}
            max={1.8}
            step={0.05}
            onChange={(v) => updateTurbofanParam('bypassRatio', v)}
          />
          <NumberInputRow
            id="tf-fpr"
            label="Fan Pressure Ratio (FPR)"
            value={turbofanParams.fanPressureRatio}
            defaultValue={activeTurbofanPreset.params.fanPressureRatio}
            unit=":1"
            min={2.0}
            max={5.5}
            step={0.1}
            onChange={(v) => updateTurbofanParam('fanPressureRatio', v)}
          />
          <NumberInputRow
            id="tf-opr"
            label="Overall Pressure Ratio (OPR)"
            value={turbofanParams.overallPressureRatio}
            defaultValue={activeTurbofanPreset.params.overallPressureRatio}
            health={turbofanHealth.fields.overallPressureRatio}
            unit=":1"
            min={15}
            max={45}
            step={0.5}
            onChange={(v) => updateTurbofanParam('overallPressureRatio', v)}
          />
          <NumberInputRow
            id="tf-mdot"
            label="Total Air Mass Flow (SLS)"
            value={turbofanParams.airMassFlowKgS}
            defaultValue={activeTurbofanPreset.params.airMassFlowKgS}
            unit="kg/s"
            min={60}
            max={200}
            step={2}
            onChange={(v) => updateTurbofanParam('airMassFlowKgS', v)}
          />
          <NumberInputRow
            id="tf-n1"
            label="Design N1 Speed (LP Fan)"
            value={turbofanParams.designN1Rpm}
            defaultValue={activeTurbofanPreset.params.designN1Rpm}
            unit="RPM"
            min={6000}
            max={15000}
            step={100}
            onChange={(v) => updateTurbofanParam('designN1Rpm', v)}
          />
          <NumberInputRow
            id="tf-n2"
            label="Design N2 Speed (HP Core)"
            value={turbofanParams.designN2Rpm}
            defaultValue={activeTurbofanPreset.params.designN2Rpm}
            unit="RPM"
            min={10000}
            max={20000}
            step={100}
            onChange={(v) => updateTurbofanParam('designN2Rpm', v)}
          />
          <NumberInputRow
            id="tf-t04"
            label="Turbine Inlet Temp (T04)"
            value={turbofanParams.turbineInletTempK}
            defaultValue={activeTurbofanPreset.params.turbineInletTempK}
            health={turbofanHealth.fields.turbineInletTempK}
            unit="K"
            min={1300}
            max={2050}
            step={25}
            onChange={(v) => updateTurbofanParam('turbineInletTempK', v)}
          />
          <NumberInputRow
            id="tf-t07"
            label="Afterburner Temp (T07 Wet)"
            value={turbofanParams.afterburnerTempK}
            defaultValue={activeTurbofanPreset.params.afterburnerTempK}
            unit="K"
            min={1700}
            max={2250}
            step={25}
            onChange={(v) => updateTurbofanParam('afterburnerTempK', v)}
          />
          <NumberInputRow
            id="tf-alt"
            label="Flight Altitude (ISA)"
            value={turbofanParams.altitudeM}
            defaultValue={0}
            unit="m"
            min={0}
            max={18000}
            step={500}
            onChange={(v) => updateTurbofanParam('altitudeM', v)}
          />
          <NumberInputRow
            id="tf-mach"
            label="Flight Mach Number (M0)"
            value={turbofanParams.flightMach}
            defaultValue={0}
            unit="M"
            min={0}
            max={2.2}
            step={0.1}
            onChange={(v) => updateTurbofanParam('flightMach', v)}
          />
        </div>
      </Panel>

      {/* Published SLS Benchmark Comparison & 8-Station Dual-Spool Table */}
      <Panel
        title="Published Spec Benchmark & Stations"
        subtitle={activeTurbofanPreset.benchmark.source}
      >
        <div className="space-y-2.5">
          <div className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-2 space-y-1 text-caption">
            <div className="grid grid-cols-3 gap-1 text-2xs uppercase tracking-wider text-[#A1A1AA] pb-1 border-b border-[#292929]">
              <span>Metric</span>
              <span>CRAFTLAB</span>
              <span>Published</span>
            </div>
            {[
              {
                label: 'Mil Dry Thrust',
                live: `${turbofanDesignMil.netThrustKn.toFixed(1)} kN`,
                ref: `${activeTurbofanPreset.benchmark.dryThrustKn.toFixed(1)} kN`,
              },
              {
                label: 'AB Wet Thrust',
                live: `${turbofanDesignWet.netThrustKn.toFixed(1)} kN`,
                ref: `${activeTurbofanPreset.benchmark.wetThrustKn.toFixed(1)} kN`,
              },
              {
                label: 'Dry TSFC',
                live: `${turbofanDesignMil.tsfcGKnS.toFixed(1)}`,
                ref: `${activeTurbofanPreset.benchmark.dryTsfcGKnS.toFixed(1)} g/kNs`,
              },
              {
                label: 'Wet TSFC',
                live: `${turbofanDesignWet.tsfcGKnS.toFixed(1)}`,
                ref: `${activeTurbofanPreset.benchmark.wetTsfcGKnS.toFixed(1)} g/kNs`,
              },
              {
                label: 'T/W Ratio',
                live: `${turbofanDesignWet.thrustToWeightRatio.toFixed(2)}:1`,
                ref: `${activeTurbofanPreset.benchmark.twRatio.toFixed(2)}:1`,
              },
            ].map((row) => (
              <div key={row.label} className="grid grid-cols-3 gap-1 font-mono-num text-caption py-0.5">
                <span className="text-[#A1A1AA] font-sans truncate">{row.label}</span>
                <span className="text-[#00D9FF] truncate">{row.live}</span>
                <span className="text-[#D4D4D4] truncate">{row.ref}</span>
              </div>
            ))}
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] rounded-[2px] p-2 space-y-1 text-2xs">
            <div className="grid grid-cols-4 gap-1 uppercase tracking-wider text-[#A1A1AA] pb-1 border-b border-[#292929]">
              <span>Stn</span>
              <span className="truncate">Lokasi</span>
              <span>T (K)</span>
              <span>P (kPa) / V</span>
            </div>
            {activeTurbofanCycle.stations.map((st) => (
              <div key={st.code} className="grid grid-cols-4 gap-1 font-mono-num py-0.5 text-caption">
                <span className="text-[#00D9FF]">St {st.code}</span>
                <span className="text-[#D4D4D4] font-sans truncate">{st.name}</span>
                <span className="text-[#F5F5F5]">{st.tempK.toFixed(0)}</span>
                <span className="text-[#B8B8B8] truncate">
                  {st.pressureKPa.toFixed(0)} / {st.velocityMs.toFixed(0)}m/s
                </span>
              </div>
            ))}
          </div>
        </div>
      </Panel>
    </div>
  );

  const inspectorContent = isF110
    ? f110InspectorContent
    : isEngineView
      ? engineInspectorContent
      : (
    <div className="space-y-3">
      {/* Live System Design Health Summary Banner */}
      <div
        className={`rounded-[2px] border p-2.5 space-y-2 ${
          designHealth.overallStatus === 'critical'
            ? 'border-[#EF5350]/70 bg-[#EF5350]/10'
            : designHealth.overallStatus === 'warning'
              ? 'border-[#F2B84B]/60 bg-[#F2B84B]/10'
              : 'border-[#28C78A]/50 bg-[#28C78A]/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-caption font-semibold uppercase tracking-wider text-[#F5F5F5]">
              System Design Health
            </div>
            <div className="text-xs text-[#D4D4D4] mt-0.5">{designHealth.headline}</div>
          </div>
          <ResetButton
            label="Reset All"
            title="Reset all aircraft parameters to scientific baseline"
            onClick={() => resetAircraftSection('all')}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-caption">
          <div className="bg-[#0D0D0D] border border-[#28C78A]/40 px-2 py-1 rounded-[2px] text-[#28C78A]">
            {designHealth.optimalCount} Optimal
          </div>
          <div className="bg-[#0D0D0D] border border-[#F2B84B]/40 px-2 py-1 rounded-[2px] text-[#F2B84B]">
            {designHealth.warningCount} Over/Under
          </div>
          <div className="bg-[#0D0D0D] border border-[#EF5350]/40 px-2 py-1 rounded-[2px] text-[#EF5350]">
            {designHealth.criticalCount} Critical
          </div>
        </div>
        {(designHealth.criticalCount > 0 || designHealth.warningCount > 0) && (
          <ul className="space-y-1 pt-1 border-t border-[#292929]/70 text-caption">
            {designHealth.systemChecks
              .filter((c) => c.status !== 'optimal')
              .map((chk) => (
                <li key={chk.key} className="flex items-start justify-between gap-1.5">
                  <span className="text-[#F5F5F5]">{chk.label}: {chk.reason}</span>
                  <FitStatusBadge status={chk.status} text={chk.badgeText} />
                </li>
              ))}
          </ul>
        )}
        {designHealth.coupledRecommendations.length > 0 && (
          <div className="pt-1.5 border-t border-[#292929]/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-semibold text-[#00D9FF]">
                {t('Coupled Parameter Recommendations (Journal)', 'Saran Penyesuaian Parameter Terkait (Jurnal Ilmiah)')}
              </span>
              <button
                type="button"
                onClick={() => applyAllAircraftSuggestions(designHealth.coupledRecommendations)}
                className="px-2 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25 shrink-0"
              >
                {t('Apply All Suggestions', 'Terapkan Semua Saran')}
              </button>
            </div>
            <ul className="space-y-1">
              {designHealth.coupledRecommendations.map((rec) => (
                <li
                  key={rec.id}
                  className="bg-[#0A1116] border border-[#00D9FF]/30 rounded-[2px] p-1.5 space-y-0.5 text-caption"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-medium text-[#F5F5F5]">{rec.actionText}</span>
                    <button
                      type="button"
                      onClick={() => applyAircraftSuggestion(rec)}
                      className="shrink-0 px-1.5 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25"
                    >
                      {t('Apply', 'Terapkan')}
                    </button>
                  </div>
                  <div className="text-2xs text-[#D4D4D4]">{rec.rationale}</div>
                  <div className="text-2xs text-[#A1A1AA]">{t('Journal', 'Jurnal')}: {rec.journalReference}</div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Selected 3D Sub-Assembly Inspector Card */}
      {viewport.selectedPartId && (
        <div className="bg-[#171717] border border-[#00D9FF]/60 rounded-[2px] p-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#00D9FF] truncate">
              {selectedPartMeta?.label ?? selectedSimpleEngineMeta?.label ?? viewport.selectedPartId}
            </span>
            <button
              type="button"
              onClick={() => setViewport({ selectedPartId: null })}
              className="text-caption text-[#A1A1AA] hover:text-[#F5F5F5] underline shrink-0"
            >
              Clear
            </button>
          </div>
          {selectedPartMeta && (
            <>
              <div className="font-mono-num text-caption text-[#F2B84B]">
                {STAGE_LABELS[selectedPartMeta.stage]}
              </div>
              <p className="text-caption text-[#D4D4D4] leading-relaxed">
                {selectedPartMeta.description}
              </p>
            </>
          )}
          {selectedSimpleEngineMeta && (
            <p className="text-caption text-[#D4D4D4] leading-relaxed">
              {selectedSimpleEngineMeta.description}
            </p>
          )}
          <div className="pt-1 flex gap-1.5">
            <button
              type="button"
              onClick={() =>
                setViewport({
                  visualizationMode:
                    viewport.visualizationMode === 'isolate' ? 'solid' : 'isolate',
                })
              }
              className="min-h-[30px] px-2 py-1 text-caption rounded-[2px] border border-[#00D9FF]/50 bg-[#111111] text-[#00D9FF]"
            >
              {viewport.visualizationMode === 'isolate' ? 'Exit Isolation' : 'Isolate Part'}
            </button>
          </div>
        </div>
      )}

      {/* Jet Engine Educational Telemetry Panel when viewing F110 or Micro-Jet */}
      {isEngineView && (
        <Panel
          title={
            isF110
              ? 'F110-GE-129 Turbofan Study (MIT 3D)'
              : 'Compact Single-Spool Jet Study'
          }
          subtitle={
            isF110
              ? '126 real sub-parts: dual-spool LP/HP, combustor, fuel & electrical harness'
              : 'Simplified single-spool educational architecture + ECU & fuel envelopes'
          }
          action={<ProvenanceTag provenance="theoretical" compact />}
        >
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-1.5 font-mono-num">
              <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
                <span className="block text-2xs text-[#A1A1AA] font-sans">Est. Spool RPM</span>
                <span className="text-[#00D9FF]">{estRpm.toLocaleString()}</span>
              </div>
              <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
                <span className="block text-2xs text-[#A1A1AA] font-sans">Est. OPR</span>
                <span className="text-[#F5F5F5]">{estOpr}:1</span>
              </div>
              <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
                <span className="block text-2xs text-[#A1A1AA] font-sans">Est. EGT</span>
                <span className={estEgtC > 720 && !isF110 ? 'text-[#F2B84B]' : 'text-[#FF9B45]'}>
                  {estEgtC} C
                </span>
              </div>
            </div>
            <AlertBanner
              tone="info"
              title="Educational & Safety Boundary"
              message={
                isF110
                  ? 'Full-scale F110-GE-129 augmented turbofan cutaway for learning gas-path, dual-spool kinematics, fuel manifolds, and ignition/sensor harnesses. Toggle Cutaway or System Focus below the 3D viewport.'
                  : 'Conceptual single-spool micro-turbine layout with external ECU/battery/sensor and fuel tank/pump envelopes. For physical RC propulsion, integrate certified commercial micro-turbines or EDF systems.'
              }
            />
          </div>
        </Panel>
      )}

      {/* Parametric Mode & Symmetry Controls */}
      <Panel
        title="Edit Mode & Symmetry"
        action={
          <ResetButton
            title="Reset symmetry and edit mode"
            onClick={() => resetAircraftSection('symmetry')}
          />
        }
      >
        <div className="space-y-2.5">
          <div>
            <label htmlFor="param-edit-mode" className="block text-caption text-[#A1A1AA] mb-1">
              Parametric Update Mode
            </label>
            <CadDropdown
              id="param-edit-mode"
              ariaLabel="Parametric Update Mode"
              value={g.editMode}
              options={[
                { value: 'independent' as ParametricEditMode, label: 'Independent Dimension Editing' },
                { value: 'proportional' as ParametricEditMode, label: 'Proportional Scaling' },
                { value: 'constrained' as ParametricEditMode, label: 'Constraint-Based Geometry' },
              ]}
              onChange={(val) => updateGeometryParam('editMode', val)}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#292929]">
            <div className="text-xs">
              <span className="font-medium text-[#F5F5F5] block">Bilateral Symmetry (Z=0)</span>
              <span className="text-2xs text-[#A1A1AA]">
                {g.symmetryLocked ? 'Mirroring active' : 'Independent L/R edit'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => updateGeometryParam('symmetryLocked', !g.symmetryLocked)}
              aria-pressed={g.symmetryLocked}
              className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border text-xs font-medium ${
                g.symmetryLocked
                  ? 'border-[#28C78A]/60 bg-[#28C78A]/10 text-[#28C78A]'
                  : 'border-[#F2B84B]/60 bg-[#F2B84B]/10 text-[#F2B84B]'
              }`}
            >
              {g.symmetryLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Locked</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Unlocked</span>
                </>
              )}
            </button>
          </div>

          {!g.symmetryLocked && (
            <div className="pt-2 border-t border-[#292929] space-y-2">
              <NumberInputRow
                id="asym-span-offset"
                label="Right Wing Span Offset"
                value={g.rightWingSpanOffsetMm}
                defaultValue={0}
                unit="mm"
                min={-150}
                max={150}
                step={2}
                onChange={(v) => updateGeometryParam('rightWingSpanOffsetMm', v)}
              />
              <NumberInputRow
                id="asym-dihedral-offset"
                label="Right Wing Dihedral Offset"
                value={g.rightWingDihedralOffsetDeg}
                defaultValue={0}
                unit="deg"
                min={-10}
                max={10}
                step={0.5}
                onChange={(v) => updateGeometryParam('rightWingDihedralOffsetDeg', v)}
              />
            </div>
          )}
        </div>
      </Panel>

      {/* Primary Airframe Dimensions */}
      <Panel
        title="Main Wing & Fuselage"
        subtitle="Scientific baseline: F-22A scale / Raymer Ch. 4"
        action={
          <ResetButton
            title="Reset wing and fuselage dimensions"
            onClick={() => resetAircraftSection('wing_fuselage')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="geo-span"
            label="Wingspan"
            value={g.wingspanMm}
            defaultValue={defG.wingspanMm}
            health={designHealth.fields.wingspanMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={800}
            max={2400}
            step={10}
            onChange={(v) => updateGeometryParam('wingspanMm', v)}
          />
          <NumberInputRow
            id="geo-length"
            label="Overall Length"
            value={g.overallLengthMm}
            defaultValue={defG.overallLengthMm}
            health={designHealth.fields.overallLengthMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={1000}
            max={3000}
            step={10}
            onChange={(v) => updateGeometryParam('overallLengthMm', v)}
          />
          <NumberInputRow
            id="geo-fw"
            label="Fuselage Width"
            value={g.fuselageWidthMm}
            defaultValue={defG.fuselageWidthMm}
            health={designHealth.fields.fuselageWidthMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={120}
            max={450}
            step={5}
            onChange={(v) => updateGeometryParam('fuselageWidthMm', v)}
          />
          <NumberInputRow
            id="geo-fh"
            label="Fuselage Height"
            value={g.fuselageHeightMm}
            defaultValue={defG.fuselageHeightMm}
            health={designHealth.fields.fuselageHeightMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={80}
            max={300}
            step={5}
            onChange={(v) => updateGeometryParam('fuselageHeightMm', v)}
          />
          <NumberInputRow
            id="geo-cr"
            label="Wing Root Chord"
            value={g.wingRootChordMm}
            defaultValue={defG.wingRootChordMm}
            health={designHealth.fields.wingRootChordMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={200}
            max={900}
            step={5}
            onChange={(v) => updateGeometryParam('wingRootChordMm', v)}
          />
          <NumberInputRow
            id="geo-ct"
            label="Wing Tip Chord"
            value={g.wingTipChordMm}
            defaultValue={defG.wingTipChordMm}
            health={designHealth.fields.wingTipChordMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={60}
            max={400}
            step={5}
            onChange={(v) => updateGeometryParam('wingTipChordMm', v)}
          />
          <NumberInputRow
            id="geo-sweep"
            label="Wing Sweep Angle"
            value={g.wingSweepDeg}
            defaultValue={defG.wingSweepDeg}
            health={designHealth.fields.wingSweepDeg}
            onApplySuggestion={applyAircraftSuggestion}
            unit="deg"
            min={0}
            max={60}
            step={1}
            onChange={(v) => updateGeometryParam('wingSweepDeg', v)}
          />
          <NumberInputRow
            id="geo-dihedral"
            label="Wing Dihedral"
            value={g.wingDihedralDeg}
            defaultValue={defG.wingDihedralDeg}
            health={designHealth.fields.wingDihedralDeg}
            onApplySuggestion={applyAircraftSuggestion}
            unit="deg"
            min={-8}
            max={12}
            step={0.5}
            onChange={(v) => updateGeometryParam('wingDihedralDeg', v)}
          />
        </div>
      </Panel>

      {/* Empennage, Nose, Intakes & Twin Engines */}
      <Panel
        title="Tail, Nose, Canopy & Intakes"
        action={
          <ResetButton
            title="Reset tail, nose, canopy and intake dimensions"
            onClick={() => resetAircraftSection('tail_intake')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="geo-hspan"
            label="Horizontal Stab Span"
            value={g.hStabSpanMm}
            defaultValue={defG.hStabSpanMm}
            health={designHealth.fields.hStabSpanMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={350}
            max={1300}
            step={10}
            onChange={(v) => updateGeometryParam('hStabSpanMm', v)}
          />
          <NumberInputRow
            id="geo-vh"
            label="Vertical Stab Height"
            value={g.vStabHeightMm}
            defaultValue={defG.vStabHeightMm}
            health={designHealth.fields.vStabHeightMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={100}
            max={450}
            step={5}
            onChange={(v) => updateGeometryParam('vStabHeightMm', v)}
          />
          <NumberInputRow
            id="geo-vcant"
            label="Vertical Tail Cant"
            value={g.vStabCantDeg}
            defaultValue={defG.vStabCantDeg}
            health={designHealth.fields.vStabCantDeg}
            onApplySuggestion={applyAircraftSuggestion}
            unit="deg"
            min={0}
            max={40}
            step={1}
            onChange={(v) => updateGeometryParam('vStabCantDeg', v)}
          />
          <NumberInputRow
            id="geo-nose"
            label="Nose Cone Length"
            value={g.noseLengthMm}
            defaultValue={defG.noseLengthMm}
            health={designHealth.fields.noseLengthMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={150}
            max={800}
            step={10}
            onChange={(v) => updateGeometryParam('noseLengthMm', v)}
          />
          <NumberInputRow
            id="geo-canopy"
            label="Canopy Length"
            value={g.canopyLengthMm}
            defaultValue={defG.canopyLengthMm}
            health={designHealth.fields.canopyLengthMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={180}
            max={800}
            step={10}
            onChange={(v) => updateGeometryParam('canopyLengthMm', v)}
          />
          <NumberInputRow
            id="geo-intake-w"
            label="Intake Width"
            value={g.intakeWidthMm}
            defaultValue={defG.intakeWidthMm}
            health={designHealth.fields.intakeWidthMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={30}
            max={140}
            step={2}
            onChange={(v) => updateGeometryParam('intakeWidthMm', v)}
          />
          <NumberInputRow
            id="geo-eng-spacing"
            label="Twin Engine Spacing"
            value={g.engineSpacingMm}
            defaultValue={defG.engineSpacingMm}
            health={designHealth.fields.engineSpacingMm}
            onApplySuggestion={applyAircraftSuggestion}
            unit="mm"
            min={60}
            max={260}
            step={4}
            onChange={(v) => updateGeometryParam('engineSpacingMm', v)}
          />
        </div>
      </Panel>

      {/* Aerodynamic Test Conditions */}
      <Panel
        title="Conceptual Aero Conditions"
        subtitle="ISA 1976 & incompressible M < 0.3 envelope"
        action={
          <ResetButton
            title="Reset aerodynamic flight conditions"
            onClick={() => resetAircraftSection('aero')}
          />
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="aero-v"
            label="Cruise Airspeed"
            value={aircraft.aeroTestConditions.airspeedMs}
            defaultValue={defAero.airspeedMs}
            health={designHealth.fields.airspeedMs}
            unit="m/s"
            min={15}
            max={95}
            step={1}
            onChange={(v) =>
              updateActiveAircraft((c) => ({
                ...c,
                aeroTestConditions: { ...c.aeroTestConditions, airspeedMs: v },
              }))
            }
          />
          <NumberInputRow
            id="aero-alt"
            label="ISA Altitude"
            value={aircraft.aeroTestConditions.altitudeM}
            defaultValue={defAero.altitudeM}
            health={designHealth.fields.altitudeM}
            unit="m"
            min={0}
            max={3500}
            step={50}
            onChange={(v) =>
              updateActiveAircraft((c) => ({
                ...c,
                aeroTestConditions: { ...c.aeroTestConditions, altitudeM: v },
              }))
            }
          />
          <NumberInputRow
            id="aero-cl"
            label="Assumed C_L"
            value={aircraft.aeroTestConditions.clEstimate}
            defaultValue={defAero.clEstimate}
            health={designHealth.fields.clEstimate}
            unit="-"
            min={0.05}
            max={1.2}
            step={0.02}
            onChange={(v) =>
              updateActiveAircraft((c) => ({
                ...c,
                aeroTestConditions: { ...c.aeroTestConditions, clEstimate: v },
              }))
            }
          />
        </div>
      </Panel>

      {/* Symmetry Validation Report */}
      <Panel
        title="Symmetry Validation Report"
        subtitle={`Vertex check across ${symmetryReport.centerlineAxis} (tol ${symmetryReport.toleranceMm} mm)`}
        action={
          symmetryReport.overallPassed ? (
            <span className="inline-flex items-center gap-1 text-caption font-mono-num text-[#28C78A]">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              PASS
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-caption font-mono-num text-[#EF5350]">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              DEVIATION
            </span>
          )
        }
      >
        <div className="space-y-1.5 text-caption font-mono-num">
          {symmetryReport.pairs.map((pair) => (
            <div
              key={pair.pairName}
              className="flex items-center justify-between gap-2 py-1 border-b border-[#292929]/60 last:border-b-0"
            >
              <span className="font-sans text-[#D4D4D4] truncate">{pair.pairName}</span>
              <span className={pair.passed ? 'text-[#28C78A]' : 'text-[#EF5350]'}>
                max {pair.maxDeviationMm.toFixed(2)} mm
              </span>
            </div>
          ))}
        </div>
      </Panel>

      {constraintIssues.length > 0 && (
        <div className="space-y-1.5">
          {constraintIssues.map((issue, idx) => (
            <AlertBanner key={idx} tone={issue.severity} message={issue.message} />
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 lg:h-full lg:overflow-hidden">
      {/* Sub-workspace Navigation Bar */}
      <div className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-3 py-1.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1" role="tablist" aria-label="Aircraft Engineering Subsystems">
          {SUB_TABS.map((tab) => {
            const active = designSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setDesignSubTab(tab.id)}
                className={`min-h-[34px] whitespace-nowrap px-2.5 py-1 text-xs font-medium rounded-[2px] border transition-colors ${
                  active
                    ? 'bg-[#171717] border-[#00D9FF]/60 text-[#00D9FF]'
                    : 'bg-transparent border-transparent text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#141414]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="hidden xl:flex items-center gap-2 shrink-0 text-caption font-mono-num text-[#A1A1AA]">
          <FitStatusBadge
            status={
              designHealth.overallStatus === 'critical'
                ? 'critical'
                : designHealth.overallStatus === 'warning'
                  ? 'over'
                  : 'optimal'
            }
            text={
              designHealth.overallStatus === 'critical'
                ? `${designHealth.criticalCount} CRITICAL`
                : designHealth.overallStatus === 'warning'
                  ? `${designHealth.warningCount} WARN`
                  : 'DESIGN OPTIMAL'
            }
          />
          <span>Area: {aero.wingAreaDm2.toFixed(1)} dm²</span>
          <span>|</span>
          <span>AR: {aero.aspectRatio.toFixed(2)}</span>
          <span>|</span>
          <span>Mass: {wb.totalMassKg.toFixed(2)} kg</span>
        </div>
      </div>

      {designSubTab === 'geometry' ? (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden relative">
          {/* Center: 3D Viewport + Bottom Measurements Dock */}
          <div className="flex-1 flex flex-col min-w-0 min-h-[420px] lg:min-h-0 lg:h-full lg:overflow-y-auto lg:overscroll-contain">
            <div className="w-full shrink-0">
              <Suspense
                fallback={
                  <div className="h-[340px] sm:h-[420px] bg-[#0D0D0D] border-b border-[#292929] flex items-center justify-center text-xs text-[#A1A1AA]">
                    Loading 3D Design Studio CAD...
                  </div>
                }
              >
                <DesignViewport
                  aircraft={aircraft}
                  cgMm={wb.cgMm}
                  mobileSettingsOpen={mobileSheetExpanded}
                  onToggleMobileSettings={() => setMobileSheetExpanded((v) => !v)}
                  actionBarRef={actionBarRef}
                />
              </Suspense>
            </div>

            {/* Bottom Engineering Telemetry & Calculation Results Dock */}
            <div className="shrink-0 bg-[#0D0D0D] border-t border-[#292929] p-2.5">
              {isF110 ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-caption font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        Live Turbomachinery Aerodynamics &amp; Journal Limits
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border ${
                          !isF110LiveOperating
                            ? 'border-[#292929] bg-[#141414] text-[#A1A1AA]'
                            : activeTurbofanCycle.afterburnerActive
                              ? 'border-[#FF9B45]/70 bg-[#FF9B45]/15 text-[#FF9B45]'
                              : 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]'
                        }`}
                      >
                        {isF110LiveOperating
                          ? `${activeTurbofanCycle.regime}: N1 ${activeTurbofanCycle.n1Pct.toFixed(0)}% / N2 ${activeTurbofanCycle.n2Pct.toFixed(0)}% (Thr ${viewport.engineThrottlePct}%)`
                          : `DESIGN WET MAX: N1 ${turbofanParams.designN1Rpm.toLocaleString()} / N2 ${turbofanParams.designN2Rpm.toLocaleString()} RPM`}
                      </span>
                    </div>
                    <ProvenanceTag provenance="theoretical" compact />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
                    <MetricCell
                      label="Fan Tip Speed / Mach"
                      value={`${activeTurbofanCycle.fanTipSpeedMs.toFixed(0)} m/s`}
                      unit={`M ${activeTurbofanCycle.fanTipMach.toFixed(2)}`}
                      status={activeTurbofanCycle.fanTipMach <= 1.65 ? 'ok' : 'warning'}
                    />
                    <MetricCell
                      label="HPC de Haller"
                      value={activeTurbofanCycle.deHallerHpc.toFixed(3)}
                      subtext={`${turbofanParams.hpcStages} HPC stg`}
                      status={activeTurbofanCycle.deHallerHpc >= 0.72 ? 'ok' : 'warning'}
                    />
                    <MetricCell
                      label="HPT Zweifel"
                      value={activeTurbofanCycle.zweifelHpt.toFixed(3)}
                      subtext={`T04 ${activeTurbofanCycle.turbineInletTempK.toFixed(0)} K`}
                      status={activeTurbofanCycle.zweifelHpt <= 1.1 ? 'ok' : 'warning'}
                    />
                    <MetricCell
                      label="BPR / FPR"
                      value={`${turbofanParams.bypassRatio.toFixed(2)}`}
                      unit={`FPR ${activeTurbofanCycle.effectiveFpr.toFixed(2)}`}
                      status="ok"
                    />
                    <MetricCell
                      label="OPR / Mass Flow"
                      value={`${activeTurbofanCycle.effectiveOpr.toFixed(1)}:1`}
                      unit={`${activeTurbofanCycle.airMassFlowKgS.toFixed(1)} kg/s`}
                    />
                    <MetricCell
                      label="Net Thrust"
                      value={activeTurbofanCycle.netThrustKn.toFixed(1)}
                      unit="kN"
                      subtext={`${Math.round(activeTurbofanCycle.netThrustLbf).toLocaleString()} lbf`}
                    />
                  </div>
                  <div className="mt-2 pt-1.5 border-t border-[#292929] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-2xs font-mono-num text-[#B8B8B8]">
                    <span>
                      <strong className="text-[#00D9FF] font-sans">Input:</strong>{' '}
                      N1 {activeTurbofanCycle.n1Rpm.toLocaleString()} | N2 {activeTurbofanCycle.n2Rpm.toLocaleString()} RPM | Air {activeTurbofanCycle.airMassFlowKgS.toFixed(1)} kg/s | Fuel {activeTurbofanCycle.totalFuelKgS.toFixed(2)} kg/s | Alt {turbofanParams.altitudeM} m M {turbofanParams.flightMach.toFixed(1)}
                    </span>
                    <span>
                      <strong className="text-[#28C78A] font-sans">Output:</strong>{' '}
                      V_exit {activeTurbofanCycle.exhaustVelocityMs.toFixed(0)} m/s | EGT {activeTurbofanCycle.egtCelsius} C | TSFC {activeTurbofanCycle.tsfcGKnS.toFixed(1)} g/kNs | T/W {activeTurbofanCycle.thrustToWeightRatio.toFixed(2)}:1
                    </span>
                  </div>
                </>
              ) : isEngineView ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-caption font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        Live Turbomachinery Aerodynamics &amp; Journal Limits
                      </span>
                      {!isF110 && (
                        <span
                          className={`px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border ${
                            !isLiveOperating
                              ? 'border-[#292929] bg-[#141414] text-[#A1A1AA]'
                              : !viewport.engineRunning
                                ? 'border-[#F2B84B]/60 bg-[#F2B84B]/15 text-[#F2B84B]'
                                : activeSpool < engineCycle.idleSpoolFraction * 0.92
                                  ? 'border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF]'
                                  : 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]'
                          }`}
                        >
                          {!isLiveOperating
                            ? `DESIGN POINT: ${jetEngineParams.designRpm.toLocaleString()} RPM | Idle ${engineCycle.selfSustainingIdleRpm.toLocaleString()} RPM`
                            : !viewport.engineRunning
                              ? `COOLDOWN: ${liveRpmActual.toLocaleString()} RPM`
                              : activeSpool < engineCycle.idleSpoolFraction * 0.92
                                ? `STARTER CRANK / LIGHT-OFF: ${liveRpmActual.toLocaleString()} RPM`
                                : `LIVE RUN: ${liveRpmActual.toLocaleString()} RPM (Thr ${viewport.engineThrottlePct}% | Idle ${engineCycle.selfSustainingIdleRpm.toLocaleString()})`}
                        </span>
                      )}
                    </div>
                    <ProvenanceTag provenance="theoretical" compact />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
                    <MetricCell
                      label="Tip Speed / Mach"
                      value={`${activeCycle.tipSpeedMs.toFixed(0)} m/s`}
                      unit={`M ${activeCycle.tipMachNumber.toFixed(2)}`}
                      subtext={isLiveOperating ? `Design ${engineCycle.tipSpeedMs.toFixed(0)} m/s` : undefined}
                      status={
                        activeCycle.tipMachNumber <= 1.35
                          ? 'ok'
                          : 'warning'
                      }
                    />
                    <MetricCell
                      label="de Haller (W2/W1)"
                      value={activeCycle.deHallerRatio.toFixed(3)}
                      subtext={`Solidity ${activeCycle.compressorSolidity.toFixed(2)}`}
                      status={
                        activeCycle.deHallerRatio < 0.65
                          ? 'error'
                          : activeCycle.deHallerRatio >= 0.72 && activeCycle.deHallerRatio <= 0.88
                            ? 'ok'
                            : 'warning'
                      }
                    />
                    <MetricCell
                      label="Zweifel Loading"
                      value={activeCycle.zweifelCoefficient.toFixed(3)}
                      subtext={`Solidity ${activeCycle.turbineSolidity.toFixed(2)}`}
                      status={
                        activeCycle.zweifelCoefficient > 1.35 || activeCycle.zweifelCoefficient < 0.55
                          ? 'error'
                          : activeCycle.zweifelCoefficient >= 0.78 && activeCycle.zweifelCoefficient <= 1.08
                            ? 'ok'
                            : 'warning'
                      }
                    />
                    <MetricCell
                      label="NGV / Rotor GCD"
                      value={String(activeCycle.ngvTurbineGcd)}
                      subtext={`${jetEngineParams.turbineNgvCount} / ${jetEngineParams.turbineBladeCount}`}
                      status={activeCycle.ngvTurbineGcd <= 2 ? 'ok' : 'warning'}
                    />
                    <MetricCell
                      label="OPR / Mass Flow"
                      value={`${activeCycle.overallPressureRatio.toFixed(2)}:1`}
                      unit={`${activeCycle.airMassFlowKgS.toFixed(2)} kg/s`}
                      subtext={isLiveOperating ? `Max ${engineCycle.overallPressureRatio.toFixed(2)}:1` : undefined}
                    />
                    <MetricCell
                      label="Est. Core Thrust"
                      value={activeCycle.estimatedThrustN.toFixed(1)}
                      unit="N"
                      subtext={
                        isLiveOperating
                          ? `Max ${engineCycle.estimatedThrustN.toFixed(1)} N`
                          : `L/D ${activeCycle.lengthToDiameterRatio.toFixed(2)}`
                      }
                    />
                  </div>
                  {!isF110 && (
                    <div className="mt-2 pt-1.5 border-t border-[#292929] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-2xs font-mono-num text-[#B8B8B8]">
                      <span>
                        <strong className="text-[#00D9FF] font-sans">Input:</strong>{' '}
                        {isLiveOperating ? liveRpmActual.toLocaleString() : jetEngineParams.designRpm.toLocaleString()} RPM | Air {activeCycle.airMassFlowKgS.toFixed(2)} kg/s | Fuel {activeCycle.fuelFlowMlMin} mL/min | T04 {(activeCycle.stations[4]?.tempK ?? jetEngineParams.turbineInletTempK).toFixed(0)} K
                      </span>
                      <span>
                        <strong className="text-[#28C78A] font-sans">Output:</strong>{' '}
                        V_exit {activeCycle.exhaustVelocityMs.toFixed(0)} m/s | EGT {activeCycle.egtCelsius} C | TSFC {activeCycle.tsfcGKnS.toFixed(1)} g/kNs | SKF+Wind {(activeCycle.bearingFrictionPowerW + activeCycle.discWindagePowerW).toFixed(0)} W
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-caption font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Live Parametric Measurements &amp; Conceptual Aerodynamics
                    </span>
                    <ProvenanceTag provenance="theoretical" compact />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
                    <MetricCell label="Wing Area" value={aero.wingAreaDm2.toFixed(1)} unit="dm^2" />
                    <MetricCell
                      label="Aspect Ratio"
                      value={aero.aspectRatio.toFixed(2)}
                      status={
                        designHealth.systemChecks.find((c) => c.key === 'sys_aspect_ratio')?.status ===
                        'optimal'
                          ? 'ok'
                          : 'warning'
                      }
                      subtext={`Taper ${aero.taperRatio.toFixed(2)}`}
                    />
                    <MetricCell label="MAC" value={aero.macMm.toFixed(1)} unit="mm" />
                    <MetricCell
                      label="Wing Loading"
                      value={aero.wingLoadingGDm2.toFixed(1)}
                      unit="g/dm^2"
                      status={
                        designHealth.systemChecks.find((c) => c.key === 'sys_wing_loading')?.status ===
                        'critical'
                          ? 'error'
                          : designHealth.systemChecks.find((c) => c.key === 'sys_wing_loading')?.status ===
                              'optimal'
                            ? 'ok'
                            : 'warning'
                      }
                    />
                    <MetricCell
                      label="Est. Lift / Drag"
                      value={`${aero.estimatedLiftN.toFixed(0)} / ${aero.estimatedDragN.toFixed(1)}`}
                      unit="N"
                      subtext={`L/D ${aero.liftToDragRatio.toFixed(1)}`}
                    />
                    <MetricCell
                      label="Symmetry Max Dev"
                      value={symmetryReport.maxOverallDeviationMm.toFixed(2)}
                      unit="mm"
                      status={symmetryReport.overallPassed ? 'ok' : 'error'}
                      subtext={`CG X: ${wb.cgMm.x.toFixed(0)} mm`}
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Desktop Right Properties Inspector (mounted only on desktop to avoid duplicate form IDs) */}
          {isDesktop ? (
            <StudioInspectorSidebar
              ariaLabel="Parametric Properties Inspector"
              title="Parametric Inspector"
              titleAs="h1"
              collapsed={Boolean(preferences.inspectorCollapsed)}
              widthMode={preferences.inspectorWidth ?? 'standard'}
              onToggleCollapsed={() =>
                updatePreferences({ inspectorCollapsed: !preferences.inspectorCollapsed })
              }
            >
              {inspectorContent}
            </StudioInspectorSidebar>
          ) : null}
          {!isDesktop && (
            <MobileStudioSettingsDrawer
              id="design-mobile-settings-panel"
              open={mobileSheetExpanded}
              title="Parametric Geometry & Symmetry Inspector"
              anchorRef={actionBarRef}
              onClose={() => setMobileSheetExpanded(false)}
            >
              {inspectorContent}
            </MobileStudioSettingsDrawer>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 lg:overflow-y-auto lg:overscroll-contain">
          <div className="p-3 sm:p-4 lg:p-5 max-w-[1500px] w-full mx-auto">
            <h1 className="sr-only">{SUB_TABS.find((t) => t.id === designSubTab)?.label}</h1>
            {designSubTab === 'weight_balance' && <WeightBalanceSubPanel aircraft={aircraft} />}
            {designSubTab === 'propulsion' && <PropulsionSubPanel aircraft={aircraft} />}
            {designSubTab === 'fuel' && <FuelSystemSubPanel aircraft={aircraft} />}
            {designSubTab === 'electrical' && <ElectricalSubPanel aircraft={aircraft} />}
            {designSubTab === 'structures' && <StructuresSubPanel aircraft={aircraft} />}
          </div>
        </div>
      )}
    </div>
  );
}
