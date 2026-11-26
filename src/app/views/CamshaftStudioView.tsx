import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, HelpCircle, Printer, Sliders } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import {
  CAM_FUEL_CHEMISTRY,
  CAM_MATERIALS,
  CAM_OIL_VISCOSITY_PA_S_AT_100C,
  computeCamshaftAnalysis,
} from '@/modules/camshaft/camMath';
import {
  applyPistonPresetToCamParams,
  buildCamshaftAssemblySpec,
  CAM_TARGET_ENGINE_PROFILES,
  computeEngineDisplacementCc,
  getCylinderCountForConfig,
} from '@/modules/camshaft/camEngineLayout';
import { resolveEffectiveRockerRatio } from '@/modules/camshaft/camValvetrainKinematics';
import { evaluateCamshaftHealth } from '@/modules/camshaft/camValidation';
import { downloadCamshaftExport } from '@/modules/camshaft/camExport';
import {
  downloadWorkshopJobSheet,
  openPrintableWorkshopJobSheet,
} from '@/modules/camshaft/workshopJobSheet';
import { CAMSHAFT_PRESETS } from '@/modules/camshaft/presets';
import {
  applyCamStageTuning,
  CAM_TUNING_STAGES,
  type CamTuningStageId,
} from '@/modules/camshaft/stageTuning';
import type {
  CamEngineConfigId,
  CamFollowerType,
  CamFuelTypeId,
  CamMaterialId,
  CamMotionLawId,
  CamOilGradeId,
  CamUnitSystem,
  CamValvetrainArch,
  ValveTimingDetectionMode,
} from '@/modules/camshaft/types';
import { CamshaftViewport } from '@/three/viewport/CamshaftViewport';
import { CamshaftChartsPanel } from '@/components/charts/CamshaftChartsPanel';
import {
  CamshaftMetrologyGuideModal,
  CustomWorkshopMeasurementPanel,
  MetrologyTooltipButton,
} from '@/components/camshaft/CamshaftMeasurementTools';
import {
  AlertBanner,
  CadDropdown,
  FitStatusBadge,
  MetricCell,
  NumberInputRow,
  Panel,
  ProvenanceTag,
  ResetButton,
  StudioInspectorSidebar,
} from '@/components/ui/CadPrimitives';
import { MathFormula } from '@/components/ui/MathFormula';

const CAMSHAFT_UI_STORAGE_KEY = 'craftlab.camshaftUi.v1';

interface SavedCamshaftUi {
  unitSystem?: CamUnitSystem;
  manualCrankDeg?: number;
  sourceTab?: 'preset' | 'custom_measure';
  mobileSheetExpanded?: boolean;
}

function loadSavedCamshaftUi(): SavedCamshaftUi {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(CAMSHAFT_UI_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedCamshaftUi) : {};
  } catch {
    return {};
  }
}

export function CamshaftStudioView() {
  const {
    preferences,
    updatePreferences,
    camshaftParams,
    camshaftRecoveryWarnings,
    clearCamshaftRecoveryWarnings,
    updateCamshaftParam,
    applyCamshaftPreset,
    resetCamshaftParams,
    syncPistonEngineFromCamshaft,
    setRoute,
  } = useAppStore();

  const inspectorScrollRef = useRef<HTMLDivElement>(null);

  const [savedInitialUi] = useState<SavedCamshaftUi>(() => loadSavedCamshaftUi());
  const [unitSystem, setUnitSystem] = useState<CamUnitSystem>(() =>
    savedInitialUi.unitSystem === 'imperial' ? 'imperial' : 'metric'
  );
  const [manualCrankDeg, setManualCrankDeg] = useState<number>(() =>
    typeof savedInitialUi.manualCrankDeg === 'number' && Number.isFinite(savedInitialUi.manualCrankDeg)
      ? Math.min(720, Math.max(0, savedInitialUi.manualCrankDeg))
      : 360
  );
  const [selectedShaftId, setSelectedShaftId] = useState<string>('all');
  const [timingMode, setTimingMode] = useState<ValveTimingDetectionMode>('checking_height');
  const [customThresholdMm, setCustomThresholdMm] = useState<number>(0.5);
  const [sourceTab, setSourceTab] = useState<'preset' | 'custom_measure'>(() =>
    savedInitialUi.sourceTab === 'custom_measure' ? 'custom_measure' : 'preset'
  );
  const [showMetrologyGuide, setShowMetrologyGuide] = useState(false);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState<boolean>(() =>
    Boolean(savedInitialUi.mobileSheetExpanded)
  );
  const [showEquations, setShowEquations] = useState(false);
  const [stageSnapshot, setStageSnapshot] = useState<{
    stageId: CamTuningStageId;
    presetId: string;
    intakeDurationAtCheckDegCA: number;
    exhaustDurationAtCheckDegCA: number;
    intakeCamLiftMm: number;
    exhaustCamLiftMm: number;
    designRpm: number;
    lobeSeparationAngleDegCam: number;
    springSeatForceN: number;
    springRateNPerMm: number;
    effectiveValvetrainMassG: number;
    camMaterialId: CamMaterialId;
    oilGrade: CamOilGradeId;
    zddpPpm: number;
    lobeAngularTrimDegCam: number;
    fuelType: CamFuelTypeId;
  } | null>(null);
  const engineRunning = useAppStore((s) => s.viewport.engineRunning);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const persistedCrankRef = useRef<number>(manualCrankDeg);

  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(
        CAMSHAFT_UI_STORAGE_KEY,
        JSON.stringify({
          unitSystem,
          manualCrankDeg: persistedCrankRef.current,
          sourceTab,
          mobileSheetExpanded,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [unitSystem, sourceTab, mobileSheetExpanded]);

  useEffect(() => {
    if (engineRunning) return;
    persistedCrankRef.current = manualCrankDeg;
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(
        CAMSHAFT_UI_STORAGE_KEY,
        JSON.stringify({ unitSystem, manualCrankDeg, sourceTab, mobileSheetExpanded })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [manualCrankDeg, engineRunning, unitSystem, sourceTab, mobileSheetExpanded]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const activePreset = useMemo(
    () =>
      CAMSHAFT_PRESETS.find((p) => p.id === camshaftParams.presetId) ?? CAMSHAFT_PRESETS[0],
    [camshaftParams.presetId]
  );

  const activeStage: CamTuningStageId | null = useMemo(() => {
    const base = activePreset.params;
    const matchesOem =
      camshaftParams.intakeDurationAtCheckDegCA === base.intakeDurationAtCheckDegCA &&
      camshaftParams.exhaustDurationAtCheckDegCA === base.exhaustDurationAtCheckDegCA &&
      camshaftParams.intakeCamLiftMm === base.intakeCamLiftMm &&
      camshaftParams.exhaustCamLiftMm === base.exhaustCamLiftMm &&
      camshaftParams.lobeSeparationAngleDegCam === base.lobeSeparationAngleDegCam &&
      camshaftParams.intakeCenterlineDegCA === base.intakeCenterlineDegCA &&
      camshaftParams.designRpm === base.designRpm &&
      camshaftParams.springSeatForceN === base.springSeatForceN &&
      camshaftParams.springRateNPerMm === base.springRateNPerMm &&
      camshaftParams.fuelType === base.fuelType &&
      camshaftParams.lobeAngularTrimDegCam === base.lobeAngularTrimDegCam;
    if (matchesOem) return 'oem';
    if (
      stageSnapshot &&
      stageSnapshot.presetId === camshaftParams.presetId &&
      stageSnapshot.intakeDurationAtCheckDegCA === camshaftParams.intakeDurationAtCheckDegCA &&
      stageSnapshot.exhaustDurationAtCheckDegCA === camshaftParams.exhaustDurationAtCheckDegCA &&
      stageSnapshot.intakeCamLiftMm === camshaftParams.intakeCamLiftMm &&
      stageSnapshot.exhaustCamLiftMm === camshaftParams.exhaustCamLiftMm &&
      stageSnapshot.designRpm === camshaftParams.designRpm &&
      stageSnapshot.lobeSeparationAngleDegCam === camshaftParams.lobeSeparationAngleDegCam &&
      stageSnapshot.springSeatForceN === camshaftParams.springSeatForceN &&
      stageSnapshot.springRateNPerMm === camshaftParams.springRateNPerMm &&
      stageSnapshot.effectiveValvetrainMassG === camshaftParams.effectiveValvetrainMassG &&
      stageSnapshot.camMaterialId === camshaftParams.camMaterialId &&
      stageSnapshot.oilGrade === camshaftParams.oilGrade &&
      stageSnapshot.zddpPpm === camshaftParams.zddpPpm &&
      stageSnapshot.lobeAngularTrimDegCam === camshaftParams.lobeAngularTrimDegCam &&
      stageSnapshot.fuelType === camshaftParams.fuelType
    ) {
      return stageSnapshot.stageId;
    }
    return null;
  }, [camshaftParams, activePreset, stageSnapshot]);

  const timingOptions = useMemo(
    () => ({ detectionMode: timingMode, customThresholdMm }),
    [timingMode, customThresholdMm]
  );
  const analysis = useMemo(
    () => computeCamshaftAnalysis(camshaftParams, timingOptions),
    [camshaftParams, timingOptions]
  );
  const baselineAnalysis = useMemo(
    () => computeCamshaftAnalysis(activePreset.params, timingOptions),
    [activePreset, timingOptions]
  );
  const assembly = useMemo(() => buildCamshaftAssemblySpec(camshaftParams), [camshaftParams]);
  const health = useMemo(
    () => evaluateCamshaftHealth(camshaftParams, analysis, assembly),
    [camshaftParams, analysis, assembly]
  );

  useEffect(() => {
    setSelectedShaftId('all');
  }, [camshaftParams.presetId, camshaftParams.engineConfig, camshaftParams.valvetrainArch]);

  const isImp = unitSystem === 'imperial';
  const lenUnit = isImp ? 'in' : 'mm';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const velScale = isImp ? 3.28084 : 1;
  const velUnit = isImp ? 'ft/s' : 'm/s';
  const forceScale = isImp ? 0.224809 : 1;
  const forceUnit = isImp ? 'lbf' : 'N';
  const massScale = isImp ? 0.035274 : 1;
  const massUnit = isImp ? 'oz' : 'g';
  const stressScale = isImp ? 0.145038 : 1;
  const stressUnit = isImp ? 'ksi' : 'MPa';

  const toDispLen = (mm: number) => Number((mm * lenScale).toFixed(isImp ? 4 : 2));
  const fromDispLen = (v: number) => (isImp ? v * 25.4 : v);
  const vtSnap = analysis.valveTiming.snapshot;
  const vtDcr = analysis.valveTiming.phaseComparison.adjustedDcr;
  const dyn = analysis.dynamics;
  const effectiveRatio = resolveEffectiveRockerRatio(camshaftParams);
  const displacementCc = useMemo(
    () =>
      computeEngineDisplacementCc(
        camshaftParams.boreMm,
        camshaftParams.strokeMm,
        camshaftParams.cylinderCount
      ),
    [camshaftParams.boreMm, camshaftParams.strokeMm, camshaftParams.cylinderCount]
  );
  const activeTargetProfile = useMemo(
    () => CAM_TARGET_ENGINE_PROFILES.find((p) => p.id === camshaftParams.targetEnginePresetId),
    [camshaftParams.targetEnginePresetId]
  );

  const updateTargetSpecField = (
    key:
      | 'boreMm'
      | 'strokeMm'
      | 'conRodLengthMm'
      | 'staticCompressionRatio'
      | 'intakeValveDiaMm'
      | 'exhaustValveDiaMm'
      | 'valveIncludedAngleDeg',
    rawValue: number,
    minVal: number,
    maxVal: number
  ) => {
    if (!Number.isFinite(rawValue)) return;
    const clamped = Math.min(maxVal, Math.max(minVal, rawValue));
    applyCamshaftPreset({
      ...camshaftParams,
      [key]: clamped,
      targetEnginePresetId: 'custom_target_engine',
    });
  };

  const isFlatFollower =
    camshaftParams.followerType === 'flat_tappet' ||
    camshaftParams.followerType === 'mushroom_tappet';

  const inspectorContent = (
    <div className="space-y-3">
      {camshaftRecoveryWarnings.length > 0 && (
        <div className="space-y-1">
          <AlertBanner
            tone="warning"
            title="Persisted / Input Data Recovered"
            message={camshaftRecoveryWarnings.slice(0, 3).join(' ')}
          />
          <button
            type="button"
            onClick={clearCamshaftRecoveryWarnings}
            className="min-h-[36px] sm:min-h-[24px] px-2 py-0.5 text-2xs rounded-[2px] border border-[#F2B84B]/50 bg-[#141414] text-[#F2B84B] hover:bg-[#1E1E1E]"
          >
            Dismiss Notice
          </button>
        </div>
      )}
      {analysis.inputValidation && !analysis.inputValidation.valid && (
        <AlertBanner
          tone="error"
          title="Invalid Engineering Input"
          message={analysis.inputValidation.issues.map((i) => i.message).slice(0, 3).join(' ')}
        />
      )}
      {/* Engineering Validation Status & Provenance Boundary */}
      <div
        className={`rounded-[2px] border p-2.5 space-y-2 ${
          health.overallStatus === 'critical'
            ? 'border-[#EF5350]/70 bg-[#EF5350]/10'
            : health.overallStatus === 'warning'
              ? 'border-[#F2B84B]/60 bg-[#F2B84B]/10'
              : 'border-[#28C78A]/50 bg-[#28C78A]/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-caption font-semibold uppercase tracking-wider text-[#F5F5F5]">
              Camshaft Kinematic &amp; Dynamic Health
            </div>
            <div className="text-xs text-[#D4D4D4] mt-0.5">{health.headline}</div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <MetrologyTooltipButton
              title="Camshaft Kinematic & Dynamic Health + Physics Danger"
              summary="Pemeriksaan otomatis risiko patah/jebol akibat Undercut (flank terlalu tajam), Valve Float (per klep terlalu lemah), Coil Bind (ulir per mentok), Hertz Stress (aus/pitting), dan Dynamic CR (ngelitik)."
              diagramId="ptv_clay_coilbind"
              recommendedTool="Kalkulator CraftLab + tes fisik Plastisin/Clay PTV & Feeler Gauge ulir per."
              howToUse="Pastikan status 0 Critical sebelum masuk proses gerinda/papas cam. Bila ada peringatan kuning/merah, pakai saran Terapkan pada Coupled Valvetrain Fixes."
              implementationSteps={[
                'Atasi dulu status CRITICAL (Undercut -> naikkan Base Circle; Valve Float -> perkuat Spring Seat Force atau kurangi massa retainer).',
                'Saat dipasang di mesin fisik, wajib uji Clay PTV Clearance pada area Overlap (+/-15 degCA TDC).',
                'Tekan klep hingga Peak Lift dan pastikan celah antar ulir per klep masih >= 1.2 mm (bebas Coil Bind).',
              ]}
              fallbackSingleTool="Tanpa spintron: wajib pakai plastisin anak-anak di mahkota piston + feeler gauge ulir per klep secara manual."
              sourceCitation="Blair SAE R-186 (Float), Norton Eq. 8.27 (Undercut), Shigley (Hertz)"
            />
            <ResetButton
              label="Reset Preset"
              title={`Reset semua parameter ke baseline ${activePreset.shortLabel}`}
              onClick={() => resetCamshaftParams('all')}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-caption text-center">
          <div className="bg-[#0D0D0D] border border-[#28C78A]/40 px-2 py-1 rounded-[2px] text-[#28C78A]">
            {health.optimalCount} Optimal
          </div>
          <div className="bg-[#0D0D0D] border border-[#F2B84B]/40 px-2 py-1 rounded-[2px] text-[#F2B84B]">
            {health.warningCount} Advisory
          </div>
          <div className="bg-[#0D0D0D] border border-[#EF5350]/40 px-2 py-1 rounded-[2px] text-[#EF5350]">
            {health.criticalCount} Critical
          </div>
        </div>

        <div className="text-2xs text-[#A1A1AA] border-t border-[#292929]/70 pt-1.5 text-justify leading-relaxed">
          Notice: Kinematic derivatives, Hertzian contact stress, EHL oil film, and float RPM are
          theoretical analytical models. Validate PTV clay clearance, coil bind, and spintron durability
          before engine dyno or drag pass operation.
        </div>

        {analysis.dangers.flags.length > 0 && (
          <div
            className={`pt-1.5 border-t space-y-1.5 ${
              analysis.dangers.severity === 'danger' ? 'border-[#EF4444]/60' : 'border-[#F2B84B]/50'
            }`}
          >
            <div className="text-caption font-semibold uppercase tracking-wider text-[#EF4444]">
              Physics Danger Telemetry ({analysis.dangers.dangerCount} Danger / {analysis.dangers.warningCount} Warn)
            </div>
            <ul className="space-y-1.5">
              {analysis.dangers.flags.map((fl) => (
                <li
                  key={fl.id}
                  className={`p-1.5 rounded-[2px] border text-2xs space-y-0.5 ${
                    fl.severity === 'danger'
                      ? 'border-[#EF4444]/70 bg-[#450A0A]/50 text-[#FECACA]'
                      : 'border-[#F2B84B]/60 bg-[#422006]/40 text-[#FDE68A]'
                  }`}
                >
                  <div className="font-semibold flex items-center justify-between gap-1">
                    <span>{fl.title}</span>
                    <span className="font-mono-num">{fl.measuredText}</span>
                  </div>
                  <div className="text-[#CBD5E1] text-justify leading-relaxed">
                    Limit: {fl.limitText} | Ref: {fl.formulaRef}
                  </div>
                  <div className="text-[#93C5FD] text-justify leading-relaxed">Fix: {fl.remedy}</div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(health.criticalCount > 0 || health.warningCount > 0) && (
          <ul className="space-y-1 pt-1 border-t border-[#292929]/70 text-caption">
            {health.systemChecks
              .filter((c) => c.status !== 'optimal')
              .map((chk) => (
                <li key={chk.key} className="flex items-start justify-between gap-1.5">
                  <span className="text-[#F5F5F5] text-justify leading-relaxed">
                    {chk.label}: {chk.reason}
                  </span>
                  <FitStatusBadge status={chk.status} text={chk.badgeText} />
                </li>
              ))}
          </ul>
        )}

        {health.coupledRecommendations.length > 0 && (
          <div className="pt-1.5 border-t border-[#292929]/70 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-semibold text-[#00D9FF]">
                Coupled Valvetrain Fixes
              </span>
              <button
                type="button"
                onClick={() => {
                  for (const rec of health.coupledRecommendations) {
                    updateCamshaftParam(
                      rec.targetKey as keyof typeof camshaftParams,
                      rec.suggestedValue as never
                    );
                  }
                }}
                className="px-2 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25 shrink-0"
              >
                Terapkan Semua
              </button>
            </div>
            <ul className="space-y-1">
              {health.coupledRecommendations.map((rec) => (
                <li
                  key={rec.id}
                  className="bg-[#0A1116] border border-[#00D9FF]/30 rounded-[2px] p-1.5 space-y-0.5 text-caption"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-medium text-[#F5F5F5] text-justify leading-relaxed">{rec.actionText}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateCamshaftParam(
                          rec.targetKey as keyof typeof camshaftParams,
                          rec.suggestedValue as never
                        )
                      }
                      className="shrink-0 px-1.5 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25"
                    >
                      Terapkan
                    </button>
                  </div>
                  <div className="text-2xs text-[#A1A1AA]">{rec.journalReference}</div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 1. Target Engine, Preset / Custom Workshop Measurement & Multi-Cam Architecture */}
      <div id="cam-sec-preset" aria-hidden="true" />
      <Panel
        collapsible
        title="Engine Configuration, Presets & Ukur Sendiri"
        subtitle={
          camshaftParams.presetId === 'custom_measured'
            ? 'Profil Custom Hasil Pengukuran Bengkel (ISO 13385-1 / ISO 3611 / ISO 463)'
            : activePreset.reference
        }
        action={
          <div className="flex items-center gap-1.5">
            <ProvenanceTag provenance="theoretical" compact />
            <MetrologyTooltipButton
              title="Engine Configuration, Presets & Ukur Sendiri"
              summary="Pilih jalur desain: modifikasi Preset OEM/Drag bawaan atau input ukuran noken as fisik hasil ukur bengkel di tab Ukur Sendiri (Custom)."
              diagramId="caliper_lobe_measure"
              recommendedTool="Jangka Sorong Digital 0.01 mm / Mikrometer ISO 3611 + data spec mesin (Bore x Stroke)."
              howToUse="Tentukan mesin target di Link Target Piston Engine, sesuaikan jumlah silinder & SOHC/DOHC/OHV, lalu pilih Preset atau Ukur Sendiri."
              implementationSteps={[
                'Pilih mesin acuan (110cc BeAT, 125cc/160cc Vario, Satria F150, Ninja/CBR250, sampai V12).',
                'Jika memakai noken as fisik bengkel, pindah ke tab Ukur Sendiri (Custom) lalu masukkan D_base, H_in, H_ex.',
                'Klik Terapkan Hasil Ukur untuk melihat model 3D, analisa Papas vs Las, dan potensi bahaya.',
              ]}
              fallbackSingleTool="Cukup pakai 1 jangka sorong untuk mengukur D_base, H_in, H_ex, diameter as, dan lebar lobe lalu pilih preset mesin terdekat."
              sourceCitation="ISO 13385-1:2019 & Honda/Suzuki/Kawasaki OEM Manuals"
            />
          </div>
        }
      >
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-1" role="tablist" aria-label="Sumber Profil Camshaft">
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'preset'}
              onClick={() => setSourceTab('preset')}
              className={`min-h-[36px] sm:min-h-[30px] px-2 py-1 text-caption font-medium rounded-[2px] border ${
                sourceTab === 'preset'
                  ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4]'
              }`}
            >
              Preset OEM / Drag ({CAMSHAFT_PRESETS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'custom_measure'}
              onClick={() => setSourceTab('custom_measure')}
              className={`min-h-[36px] sm:min-h-[30px] px-2 py-1 text-caption font-medium rounded-[2px] border ${
                sourceTab === 'custom_measure'
                  ? 'border-[#28C78A] bg-[#28C78A]/15 text-[#28C78A]'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4]'
              }`}
            >
              Ukur Sendiri (Custom)
            </button>
          </div>

          {sourceTab === 'preset' ? (
            <div>
              <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
                Drag Race / OEM Camshaft Preset
              </span>
              <CadDropdown
                ariaLabel="Camshaft Workshop Preset"
                menuAlign="right"
                prefix="Preset"
                searchable
                searchPlaceholder="Cari motor/mobil/kode mesin (Vario, NMAX, Avanza, 2GD)..."
                categories={[
                  { id: 'all', label: 'Semua' },
                  { id: 'motorcycle_single', label: 'Motor 1-Sil' },
                  { id: 'motorcycle_multi', label: 'Motor 2-4 Sil' },
                  { id: 'car_indonesia', label: 'Mobil ID' },
                  { id: 'racing_global', label: 'Racing/V6-V12' },
                ]}
                value={camshaftParams.presetId === 'custom_measured' ? activePreset.id : camshaftParams.presetId}
                options={CAMSHAFT_PRESETS.map((p) => {
                  const cc = computeEngineDisplacementCc(
                    p.params.boreMm,
                    p.params.strokeMm,
                    p.params.cylinderCount
                  ).toFixed(0);
                  return {
                    value: p.id,
                    label: p.label,
                    shortLabel: p.shortLabel,
                    badge: `${cc} cc`,
                    category: p.category ?? 'racing_global',
                    keywords: [p.applicationClass, p.reference, `${cc}cc`, ...(p.searchKeywords ?? [])],
                  };
                })}
                onChange={(val) => {
                  const found = CAMSHAFT_PRESETS.find((p) => p.id === val);
                  if (found) applyCamshaftPreset(found.params);
                }}
              />
            </div>
          ) : (
            <CustomWorkshopMeasurementPanel
              currentParams={camshaftParams}
              unitSystem={unitSystem}
              onApplyMeasuredParams={(next) => applyCamshaftPreset(next)}
              onOpenMetrologyGuide={() => setShowMetrologyGuide(true)}
            />
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-2xs uppercase tracking-wider text-[#A1A1AA]">
                DIY Stage Tuning
              </span>
              <span className="text-2xs font-mono-num text-[#94A3B8]">
                {activeStage
                  ? CAM_TUNING_STAGES.find((s) => s.id === activeStage)?.shortLabel
                  : 'Custom Tuned'}
              </span>
            </div>
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
              role="group"
              aria-label="DIY Stage Tuning Selector"
            >
              {CAM_TUNING_STAGES.map((stage) => {
                const isActive = activeStage === stage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    aria-pressed={isActive}
                    title={stage.description}
                    onClick={() => {
                      const next = applyCamStageTuning(
                        camshaftParams,
                        activePreset.params,
                        stage.id
                      );
                      applyCamshaftPreset(next);
                      setStageSnapshot({
                        stageId: stage.id,
                        presetId: next.presetId,
                        intakeDurationAtCheckDegCA: next.intakeDurationAtCheckDegCA,
                        exhaustDurationAtCheckDegCA: next.exhaustDurationAtCheckDegCA,
                        intakeCamLiftMm: next.intakeCamLiftMm,
                        exhaustCamLiftMm: next.exhaustCamLiftMm,
                        designRpm: next.designRpm,
                        lobeSeparationAngleDegCam: next.lobeSeparationAngleDegCam,
                        springSeatForceN: next.springSeatForceN,
                        springRateNPerMm: next.springRateNPerMm,
                        effectiveValvetrainMassG: next.effectiveValvetrainMassG,
                        camMaterialId: next.camMaterialId,
                        oilGrade: next.oilGrade,
                        zddpPpm: next.zddpPpm,
                        lobeAngularTrimDegCam: next.lobeAngularTrimDegCam,
                        fuelType: next.fuelType,
                      });
                    }}
                    className={`min-h-[36px] px-1.5 py-1 text-caption font-medium rounded-[2px] border text-center leading-tight transition-colors ${
                      isActive
                        ? stage.id === 'oem'
                          ? 'border-[#28C78A] bg-[#28C78A]/15 text-[#28C78A]'
                          : 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                        : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                    }`}
                  >
                    {stage.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-2xs uppercase tracking-wider text-[#A1A1AA] truncate">
                Link Target Piston Engine
              </span>
              <span className="text-2xs font-mono-num font-semibold text-[#00D9FF] whitespace-nowrap shrink-0">
                Total: {displacementCc.toFixed(1)} cc
              </span>
            </div>
            <CadDropdown
              ariaLabel="Target CraftLab Piston Engine"
              menuAlign="right"
              searchable
              searchPlaceholder="Cari target mesin (Vario 125, NMAX, 2NR-VE, 2GD, V8)..."
              categories={[
                { id: 'all', label: 'Semua' },
                { id: 'motorcycle_single', label: 'Motor 1-Sil' },
                { id: 'motorcycle_multi', label: 'Motor 2-4 Sil' },
                { id: 'car_indonesia', label: 'Mobil ID' },
                { id: 'racing_global', label: 'Racing/V6-V12' },
              ]}
              value={camshaftParams.targetEnginePresetId}
              options={[
                ...CAM_TARGET_ENGINE_PROFILES.map((p) => {
                  const cc = computeEngineDisplacementCc(
                    p.boreMm,
                    p.strokeMm,
                    p.cylinderCount
                  ).toFixed(0);
                  return {
                    value: p.id,
                    label: p.label,
                    shortLabel: p.shortLabel,
                    badge: `${cc} cc`,
                    category: p.category === 'automotive_piston' ? 'racing_global' : p.category,
                    keywords: [p.sourceReference, `${cc}cc`, ...(p.searchKeywords ?? [])],
                  };
                }),
                {
                  value: 'custom_target_engine',
                  label: 'Custom Bore / Stroke / Bore-Up (Manual)',
                  shortLabel: 'Custom Bore-Up',
                  badge: `${displacementCc.toFixed(0)} cc`,
                  category: 'all',
                  keywords: ['custom', 'bore up', 'stroke up', 'manual'],
                },
              ]}
              onChange={(pid) => {
                applyCamshaftPreset(applyPistonPresetToCamParams(camshaftParams, pid));
              }}
            />
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] p-2 rounded-[2px] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-2xs font-semibold uppercase tracking-wider text-[#B8B8B8]">
                Spec Mesin Target (Edit Bore-Up / Stroke-Up)
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-2xs font-mono-num text-[#28C78A]">
                  {displacementCc.toFixed(1)} cc ({camshaftParams.cylinderCount} Cyl)
                </span>
                <MetrologyTooltipButton
                  title="Spec Mesin Target & Bore-Up / Stroke-Up"
                  summary="Mengatur volume ruang bakar, kecepatan udara masuk (Mach Index Z), kebutuhan area klep (Blair STA), dan Dynamic CR agar durasi cam selaras dengan ukuran piston dan klep."
                  diagramId="caliper_lobe_measure"
                  recommendedTool="Dial Bore Gauge / Jangka Sorong Digital + Buret volume bensin/oli (untuk ukur Static CR)."
                  howToUse="Ubah angka Bore, Stroke, ConRod, Static CR, atau Diameter Klep In/Ex saat membangun mesin bore-up atau klep lebar."
                  implementationSteps={[
                    'Ukur diameter seher/piston aktual (Bore) dan jarak langkah kruk as (Stroke) bila sudah stroke-up.',
                    'Masukkan diameter payung klep Intake & Exhaust terbaru agar angka Mach Z & Blair STA akurat.',
                    'Pantau Dynamic CR: jika di atas batas BBM Pump 98, naikkan durasi cam (geser IVC) atau turun Static CR.',
                  ]}
                  fallbackSingleTool="Tanpa dial bore gauge, ukur langsung diameter mahkota piston dan payung klep dengan jangka sorong digital/manual."
                  sourceCitation="Heywood Ch. 9 (DCR), Taylor Inlet Mach Index Z & Blair STA"
                />
                <ResetButton
                  label="Reset"
                  title="Reset Spec Mesin Target ke preset baseline"
                  onClick={() => resetCamshaftParams('target_engine')}
                />
              </div>
            </div>
            {activeTargetProfile && (
              <div className="text-2xs text-[#A1A1AA] truncate">
                Ref: {activeTargetProfile.sourceReference}
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-0.5">
                <span className="block text-2xs text-[#A1A1AA]">
                  Bore ({lenUnit})
                </span>
                <input
                  id="target-bore"
                  type="number"
                  step={isImp ? 0.005 : 0.1}
                  min={toDispLen(35)}
                  max={toDispLen(130)}
                  value={toDispLen(camshaftParams.boreMm)}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'boreMm',
                      fromDispLen(Number(e.target.value)),
                      35,
                      130
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-caption font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-2xs text-[#A1A1AA]">
                  Stroke ({lenUnit})
                </span>
                <input
                  id="target-stroke"
                  type="number"
                  step={isImp ? 0.005 : 0.1}
                  min={toDispLen(35)}
                  max={toDispLen(125)}
                  value={toDispLen(camshaftParams.strokeMm)}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'strokeMm',
                      fromDispLen(Number(e.target.value)),
                      35,
                      125
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-caption font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-2xs text-[#A1A1AA]">
                  ConRod ({lenUnit})
                </span>
                <input
                  id="target-conrod"
                  type="number"
                  step={isImp ? 0.01 : 0.5}
                  min={toDispLen(70)}
                  max={toDispLen(200)}
                  value={toDispLen(camshaftParams.conRodLengthMm)}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'conRodLengthMm',
                      fromDispLen(Number(e.target.value)),
                      70,
                      200
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-caption font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-2xs text-[#A1A1AA]">
                  Static CR (:1)
                </span>
                <input
                  id="target-cr"
                  type="number"
                  step={0.1}
                  min={7.0}
                  max={20.0}
                  value={Number(camshaftParams.staticCompressionRatio.toFixed(1))}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'staticCompressionRatio',
                      Number(e.target.value),
                      7.0,
                      20.0
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-caption font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-2xs text-[#A1A1AA]">
                  In Valve Dia ({lenUnit})
                </span>
                <input
                  id="target-in-valve"
                  type="number"
                  step={isImp ? 0.01 : 0.5}
                  min={toDispLen(14)}
                  max={toDispLen(65)}
                  value={toDispLen(camshaftParams.intakeValveDiaMm)}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'intakeValveDiaMm',
                      fromDispLen(Number(e.target.value)),
                      14,
                      65
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-caption font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-2xs text-[#A1A1AA]">
                  Ex Valve Dia ({lenUnit})
                </span>
                <input
                  id="target-ex-valve"
                  type="number"
                  step={isImp ? 0.01 : 0.5}
                  min={toDispLen(12)}
                  max={toDispLen(55)}
                  value={toDispLen(camshaftParams.exhaustValveDiaMm)}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'exhaustValveDiaMm',
                      fromDispLen(Number(e.target.value)),
                      12,
                      55
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-caption font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <div>
                <span className="block text-2xs text-[#A1A1AA] mb-0.5">
                  Valves / Cyl
                </span>
                <CadDropdown
                  ariaLabel="Valves Per Cylinder"
                  value={
                    (camshaftParams.intakeValvesPerCyl ??
                      (camshaftParams.valvetrainArch === 'dohc' ? 2 : 1)) === 2 &&
                    (camshaftParams.exhaustValvesPerCyl ??
                      camshaftParams.intakeValvesPerCyl ??
                      (camshaftParams.valvetrainArch === 'dohc' ? 2 : 1)) === 1
                      ? '3v'
                      : (camshaftParams.intakeValvesPerCyl ??
                            (camshaftParams.valvetrainArch === 'dohc' ? 2 : 1)) === 2
                        ? '4v'
                        : '2v'
                  }
                  options={[
                    { value: '2v', label: '2V (1 In / 1 Ex)' },
                    { value: '3v', label: '3V (2 In / 1 Ex)' },
                    { value: '4v', label: '4V (2 In / 2 Ex)' },
                  ]}
                  onChange={(cfg) => {
                    const nextIn: 1 | 2 = cfg === '2v' ? 1 : 2;
                    const nextEx: 1 | 2 = cfg === '4v' ? 2 : 1;
                    applyCamshaftPreset({
                      ...camshaftParams,
                      intakeValvesPerCyl: nextIn,
                      exhaustValvesPerCyl: nextEx,
                      targetEnginePresetId: 'custom_target_engine',
                    });
                  }}
                />
              </div>
              <label className="block space-y-0.5">
                <span className="block text-2xs text-[#A1A1AA]">
                  Valve Included (deg)
                </span>
                <input
                  id="target-valve-angle"
                  type="number"
                  step={0.5}
                  min={0}
                  max={62}
                  value={Number(assembly.valvetrainBlueprint.valveIncludedAngleDeg.toFixed(1))}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'valveIncludedAngleDeg',
                      Number(e.target.value),
                      0,
                      62
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-caption font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Cylinder Architecture</span>
              <CadDropdown
                ariaLabel="Camshaft Engine Architecture"
                value={camshaftParams.engineConfig}
                options={[
                  { value: 'single_1' as CamEngineConfigId, label: '1-Cyl Motorcycle' },
                  { value: 'inline_2' as CamEngineConfigId, label: 'Inline-2' },
                  { value: 'inline_4' as CamEngineConfigId, label: 'Inline-4' },
                  { value: 'inline_6' as CamEngineConfigId, label: 'Inline-6' },
                  { value: 'v_twin' as CamEngineConfigId, label: 'V-Twin' },
                  { value: 'v4' as CamEngineConfigId, label: 'V4' },
                  { value: 'v6' as CamEngineConfigId, label: 'V6' },
                  { value: 'v8' as CamEngineConfigId, label: 'V8' },
                  { value: 'v10' as CamEngineConfigId, label: 'V10' },
                  { value: 'v12' as CamEngineConfigId, label: 'V12' },
                  { value: 'boxer_4' as CamEngineConfigId, label: 'Boxer Flat-4' },
                  { value: 'boxer_6' as CamEngineConfigId, label: 'Boxer Flat-6' },
                ]}
                onChange={(cfg) => {
                  const nextCylCount = getCylinderCountForConfig(cfg);
                  const isInlineOrSingle =
                    cfg === 'single_1' ||
                    cfg === 'inline_2' ||
                    cfg === 'inline_4' ||
                    cfg === 'inline_6';
                  if (isInlineOrSingle && camshaftParams.valvetrainArch === 'ohv') {
                    const isDiesel = camshaftParams.fuelType === 'diesel_cetane51';
                    const isSingle = cfg === 'single_1';
                    const nextVt: CamValvetrainArch = isSingle ? 'sohc' : 'dohc';
                    const nextIn: 1 | 2 = nextVt === 'dohc' ? 2 : 1;
                    const nextEx: 1 | 2 = nextVt === 'dohc' ? 2 : 1;
                    const nextAngle = isDiesel ? 0 : nextVt === 'dohc' ? 28 : 52;
                    applyCamshaftPreset({
                      ...camshaftParams,
                      engineConfig: cfg,
                      cylinderCount: nextCylCount,
                      bankAngleDeg: 0,
                      valvetrainArch: nextVt,
                      intakeValvesPerCyl: nextIn,
                      exhaustValvesPerCyl: nextEx,
                      valveIncludedAngleDeg: nextAngle,
                      followerType: nextVt === 'dohc' ? 'finger_follower' : 'rocker_arm',
                      rockerArmRatio: nextVt === 'dohc' ? 1.35 : 1.15,
                      targetEnginePresetId: 'custom_target_engine',
                    });
                  } else {
                    updateCamshaftParam('engineConfig', cfg);
                    updateCamshaftParam('cylinderCount', nextCylCount);
                  }
                }}
              />
            </div>

            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Valvetrain</span>
              <CadDropdown
                ariaLabel="Valvetrain Architecture"
                value={camshaftParams.valvetrainArch}
                options={[
                  { value: 'dohc' as CamValvetrainArch, label: 'DOHC (2-4 Cams)' },
                  { value: 'sohc' as CamValvetrainArch, label: 'SOHC (1-2 Cams)' },
                  { value: 'ohv' as CamValvetrainArch, label: 'OHV (1 Valley Cam)' },
                ]}
                onChange={(vt) => {
                  const isDiesel = camshaftParams.fuelType === 'diesel_cetane51';
                  const curIn =
                    camshaftParams.intakeValvesPerCyl ??
                    (camshaftParams.valvetrainArch === 'dohc' ? 2 : 1);
                  const curEx = camshaftParams.exhaustValvesPerCyl ?? curIn;
                  const nextIn: 1 | 2 = vt === 'ohv' ? 1 : vt === 'dohc' ? 2 : curIn;
                  const nextEx: 1 | 2 = vt === 'ohv' ? 1 : vt === 'dohc' ? 2 : curEx;
                  const nextAngle = isDiesel
                    ? 0
                    : vt === 'ohv'
                      ? 15
                      : vt === 'dohc'
                        ? 28
                        : nextIn === 2
                          ? 38
                          : 52;
                  applyCamshaftPreset({
                    ...camshaftParams,
                    valvetrainArch: vt,
                    intakeValvesPerCyl: nextIn,
                    exhaustValvesPerCyl: nextEx,
                    valveIncludedAngleDeg: nextAngle,
                    targetEnginePresetId: 'custom_target_engine',
                  });
                }}
              />
            </div>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] p-2 rounded-[2px] text-2xs font-mono-num space-y-0.5">
            <div className="text-[#00D9FF]">
              Layout: {assembly.totalCamshaftCount}x Camshaft(s) | {assembly.totalLobeCount} Lobes
            </div>
            <div className="text-[#38BDF8] truncate">
              Blueprint: {assembly.valvetrainBlueprint.archLabel}
            </div>
            <div className="text-[#B8B8B8]">Firing: {assembly.firingOrder}</div>
          </div>
        </div>
      </Panel>

      {/* 2. Camshaft Timing Card (Explicit Crankshaft degCA vs Camshaft degCam) */}
      <div id="cam-sec-timing" aria-hidden="true" />
      <Panel
        collapsible
        title="Cam Timing Card (Crank vs Cam Deg)"
        subtitle="4-Stroke Ratio 2:1 (720 CA = 360 Cam)"
        action={
          <div className="flex items-center gap-1.5">
            <MetrologyTooltipButton
              title="Cam Timing Card (Crank vs Cam Deg)"
              summary="Menentukan di RPM berapa tenaga keluar (powerband), besarnya Overlap saat TMA, sudut LSA (degCam), ICL (degCA), Durasi, Rasio Pelatuk, dan Celah Klep."
              diagramId="dial_degree_wheel"
              recommendedTool="Dial Gauge 0.01 mm + Busur Derajat >= 180 mm + Piston Stop + Feeler Gauge DIN 2275."
              howToUse="1 degCam noken as = 2 degCA kruk as. Durasi besar + LSA sempit menggeser powerband ke RPM atas (drag); LSA lebar memperhalus idle."
              implementationSteps={[
                'Tentukan True TDC di mesin dengan Piston Stop (bukan garis T magnet standar).',
                'Nol-kan dial di Base Circle dan ukur sudut bukaan/tutup di Checking Lift (1.00 mm atau 1.27 mm / 0.050 in).',
                'Setel celah klep (Valve Lash) dengan Feeler Gauge saat mesin dingin, dan geser gigi sentrik bila ICL meleset.',
              ]}
              fallbackSingleTool="Jika cuma punya Feeler Gauge + busur kertas DIY: set bilah 1.00 mm sebagai pemicu sentuh klep di zero-lash untuk cek IVO/IVC/EVO/EVC."
              sourceCitation="A. Graham Bell (Four-Stroke Tuning), ISO 463 & DIN 2275"
            />
            <ResetButton
              label="Reset"
              title="Reset Cam Timing Card ke preset baseline"
              onClick={() => resetCamshaftParams('timing')}
            />
          </div>
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="cam-lsa"
            label="Lobe Separation Angle (degCam)"
            value={camshaftParams.lobeSeparationAngleDegCam}
            defaultValue={activePreset.params.lobeSeparationAngleDegCam}
            unit="Cam"
            min={98}
            max={120}
            step={0.5}
            onChange={(v) => updateCamshaftParam('lobeSeparationAngleDegCam', v)}
          />
          <NumberInputRow
            id="cam-icl"
            label="Intake Centerline (degCA ATDC)"
            value={camshaftParams.intakeCenterlineDegCA}
            defaultValue={activePreset.params.intakeCenterlineDegCA}
            unit="CA"
            min={94}
            max={122}
            step={0.5}
            onChange={(v) => updateCamshaftParam('intakeCenterlineDegCA', v)}
          />
          <NumberInputRow
            id="cam-dur-in"
            label={`Intake Dur @ ${toDispLen(camshaftParams.checkingLiftMm)} ${lenUnit}`}
            value={camshaftParams.intakeDurationAtCheckDegCA}
            defaultValue={activePreset.params.intakeDurationAtCheckDegCA}
            unit="CA"
            min={170}
            max={315}
            step={2}
            onChange={(v) => updateCamshaftParam('intakeDurationAtCheckDegCA', v)}
          />
          <NumberInputRow
            id="cam-dur-ex"
            label={`Exhaust Dur @ ${toDispLen(camshaftParams.checkingLiftMm)} ${lenUnit}`}
            value={camshaftParams.exhaustDurationAtCheckDegCA}
            defaultValue={activePreset.params.exhaustDurationAtCheckDegCA}
            unit="CA"
            min={170}
            max={320}
            step={2}
            onChange={(v) => updateCamshaftParam('exhaustDurationAtCheckDegCA', v)}
          />
          <NumberInputRow
            id="cam-check-lift"
            label={`Checking Lift (0.050 in = 1.27 mm)`}
            value={toDispLen(camshaftParams.checkingLiftMm)}
            defaultValue={toDispLen(activePreset.params.checkingLiftMm)}
            unit={lenUnit}
            min={toDispLen(0.5)}
            max={toDispLen(2.5)}
            step={isImp ? 0.005 : 0.05}
            onChange={(v) => updateCamshaftParam('checkingLiftMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-rocker-ratio"
            label="Rocker / Finger Ratio"
            value={camshaftParams.rockerArmRatio}
            defaultValue={activePreset.params.rockerArmRatio}
            unit=":1"
            min={1.0}
            max={2.1}
            step={0.02}
            onChange={(v) => updateCamshaftParam('rockerArmRatio', v)}
          />
          <NumberInputRow
            id="cam-lash"
            label="Intake Valve Lash"
            value={toDispLen(camshaftParams.valveLashMm)}
            defaultValue={toDispLen(activePreset.params.valveLashMm)}
            unit={lenUnit}
            min={0}
            max={toDispLen(0.8)}
            step={isImp ? 0.002 : 0.02}
            onChange={(v) => updateCamshaftParam('valveLashMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-ex-lash"
            label="Exhaust Valve Lash"
            value={toDispLen(camshaftParams.exhaustValveLashMm ?? camshaftParams.valveLashMm)}
            defaultValue={toDispLen(
              activePreset.params.exhaustValveLashMm ?? activePreset.params.valveLashMm
            )}
            unit={lenUnit}
            min={0}
            max={toDispLen(0.8)}
            step={isImp ? 0.002 : 0.02}
            onChange={(v) => updateCamshaftParam('exhaustValveLashMm', fromDispLen(v))}
          />
        </div>
      </Panel>

      {/* 3. Motion Law, Follower System & Shaft/Lobe Geometry */}
      <div id="cam-sec-lobe" aria-hidden="true" />
      <Panel
        collapsible
        title="Profile Motion Law, Follower & Geometry"
        subtitle="Conjugate Lobe Synthesis & Curvature Control"
        action={
          <div className="flex items-center gap-1.5">
            <MetrologyTooltipButton
              title="Profile Motion Law, Follower & Geometry"
              summary="Mengubah bentuk lengkungan fisik noken as 3D (hukum tanjakan ramp), mekanisme pelatuk/follower, ukuran D_base, lift cam, lebar lobe, lubang as hollow, dan trim gigi sentrik."
              diagramId="regrind_vs_weldup"
              recommendedTool="Tab Per-Shaft & Mechanic Blueprint + file DXF/CSV + Jangka Sorong / Mikrometer + Mesin Copy-Cam."
              howToUse="Pilih Follower sesuai head mesin (Rocker Arm, Finger Follower, atau Bucket Flat Tappet) agar sintesa profil bebas undercut, lalu cek tebal dinding as hollow."
              implementationSteps={[
                'Turunkan Base Circle Diameter hanya sebatas angka aman agar tidak muncul peringatan CRITICAL Undercut.',
                'Buka tab Per-Shaft & Mechanic Blueprint untuk cek apakah butuh Papas saja (Base Circle Drop) atau Wajib Las (Weld-Up).',
                'Gunakan Cam Gear Phasing Trim (-12..+12 degCam) untuk simulasi geser gigi sentrik tanpa memapas ulang cam.',
              ]}
              fallbackSingleTool="Di bengkel manual: turunkan base circle lebih dulu secara bulat merata, baru rapikan puncak hidung H_total = D_base_baru + Cam Lift."
              sourceCitation="Norton Cam Design Handbook Eq. 8.21-8.35 & Shigley Eq. 3-37"
            />
            <ResetButton
              label="Reset"
              title="Reset Profile & Geometry ke preset baseline"
              onClick={() => resetCamshaftParams('geometry')}
            />
          </div>
        }
      >
        <div className="space-y-2.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-2xs text-[#A1A1AA]">Cam Motion Law</span>
              <MetrologyTooltipButton
                title="Hukum Gerak Lobe (Cam Motion Law & Automotive 2-4-5-6-7 Poly)"
                summary="Menentukan kurva akselerasi dan kehalusan ujung hidung noken as. Automotive Rise-Return (2-4-5-6-7 Poly) menjaga perlambatan negatif halus di puncak tanpa plateau datar (a_nose = 0) seperti 4-5-6-7 murni."
                diagramId="automotive_poly_nose"
                recommendedTool="Grafik Velocity / Accel / Jerk di CraftLab + tab Mechanic Blueprint + Mesin Copy-Cam CNC / Gerinda Cam."
                howToUse="Pilih Automotive Rise-Return (2-4-5-6-7) untuk mesin bensin/diesel otomotif harian hingga balap karena radius nose R_nose bisa diatur langsung; pakai Custom Spline bila ingin input hasil dial 4 titik sendiri."
                implementationSteps={[
                  'Bandingkan bentuk akselerasi puncak di tab Velocity / Accel / Jerk antara 4-5-6-7 Poly dan Automotive Rise-Return.',
                  'Jika memakai Custom Monotone Hermite Spline, edit titik di tab Custom Spline Editor agar tetap halus tanpa lonjakan jerk.',
                  'Verifikasi indikator Undercut dan Pressure Angle setelah memilih motion law.',
                ]}
                fallbackSingleTool="Saat memapas manual dengan master copy-cam: hindari bagian ujung hidung yang terlalu datar (tumpul) atau lancip; ikuti kehalusan kurva Automotive 2-4-5-6-7."
                sourceCitation="Blair SAE R-186, Norton Cam Design & Fritsch-Carlson (1980)"
              />
            </div>
            <CadDropdown
              ariaLabel="Cam Motion Law"
              value={camshaftParams.motionLaw}
              options={[
                { value: 'automotive_poly' as CamMotionLawId, label: 'Automotive Rise-Return (2-4-5-6-7 Poly)' },
                { value: 'polynomial_4567' as CamMotionLawId, label: '4-5-6-7 Polynomial (Zero Bdy Jerk)' },
                { value: 'modified_sine' as CamMotionLawId, label: 'Modified Sine (Norton SCCA)' },
                { value: 'cycloidal' as CamMotionLawId, label: 'Cycloidal Motion' },
                { value: 'polynomial_345' as CamMotionLawId, label: '3-4-5 Polynomial' },
                { value: 'shm' as CamMotionLawId, label: 'Simple Harmonic (SHM)' },
                { value: 'custom_spline' as CamMotionLawId, label: 'Custom Monotone Hermite Spline' },
              ]}
              onChange={(law) => updateCamshaftParam('motionLaw', law)}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-2xs text-[#A1A1AA]">Follower Architecture</span>
              <MetrologyTooltipButton
                title="Arsitektur Follower (Direct Bucket, Roller, Finger & Rocker Arm)"
                summary="Memilih mekanisme penggerak klep di kepala silinder. Flat/Mushroom Tappet penggerak langsung otomatis mengunci rasio efektif di 1.00:1, sedangkan Finger Follower dan Rocker Arm memperbolehkan sudut tekan hingga <= 35 deg (vs <= 30 deg pada tappet geser)."
                diagramId="eccentric_oscillating_follower"
                recommendedTool="Jangka Sorong / Penggaris Vernier untuk mengukur radius roller, diameter wajah bucket, serta panjang lengan rocker."
                howToUse="Sesuaikan dengan konstruksi kepala silinder mesin Anda agar perhitungan sudut tekan, radius kelengkungan minimum, dan gaya pegas dihitung dengan benar."
                implementationSteps={[
                  'Mesin DOHC direct bucket (contoh CBR/Satria/2JZ shim-bucket): pilih Flat atau Mushroom Tappet agar Eff Ratio tepat 1.00:1.',
                  'Mesin DOHC RRA modern atau V4/sportbike berpelatuk jari: pilih DOHC Roller Finger Follower.',
                  'Mesin SOHC skuter/bebek atau OHV pushrod: pilih Pivot Rocker Arm lalu ukur rasio L_v / L_c.',
                ]}
                fallbackSingleTool="Cek fisik bentuk kontak di head: apakah noken as langsung menekan koin/bucket rata atau mendorong pelatuk ber bearing roller."
                sourceCitation="Norton Cam Design Handbook (2009) Eq. 8.21-8.42 & Rothbart (2004)"
              />
            </div>
            <CadDropdown
              ariaLabel="Cam Follower Architecture"
              value={camshaftParams.followerType}
              options={[
                { value: 'roller_follower' as CamFollowerType, label: 'Roller Follower (Translating)' },
                { value: 'finger_follower' as CamFollowerType, label: 'DOHC Roller Finger Follower' },
                { value: 'rocker_arm' as CamFollowerType, label: 'Pivot Rocker Arm (SOHC/OHV)' },
                { value: 'flat_tappet' as CamFollowerType, label: 'Flat Tappet (Direct Bucket)' },
                { value: 'mushroom_tappet' as CamFollowerType, label: 'Mushroom Tappet (Wide Face)' },
              ]}
              onChange={(ft) => updateCamshaftParam('followerType', ft)}
            />
          </div>

          <NumberInputRow
            id="cam-base-dia"
            label="Base Circle Diameter"
            value={toDispLen(camshaftParams.baseCircleDiameterMm)}
            defaultValue={toDispLen(activePreset.params.baseCircleDiameterMm)}
            health={health.fields.baseCircleDiameterMm}
            unit={lenUnit}
            min={toDispLen(22)}
            max={toDispLen(52)}
            step={isImp ? 0.02 : 0.5}
            onChange={(v) => updateCamshaftParam('baseCircleDiameterMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-in-lift"
            label="Intake Cam Lobe Lift"
            value={toDispLen(camshaftParams.intakeCamLiftMm)}
            defaultValue={toDispLen(activePreset.params.intakeCamLiftMm)}
            unit={lenUnit}
            min={toDispLen(4)}
            max={toDispLen(15)}
            step={isImp ? 0.01 : 0.2}
            onChange={(v) => updateCamshaftParam('intakeCamLiftMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-ex-lift"
            label="Exhaust Cam Lobe Lift"
            value={toDispLen(camshaftParams.exhaustCamLiftMm)}
            defaultValue={toDispLen(activePreset.params.exhaustCamLiftMm)}
            unit={lenUnit}
            min={toDispLen(4)}
            max={toDispLen(15)}
            step={isImp ? 0.01 : 0.2}
            onChange={(v) => updateCamshaftParam('exhaustCamLiftMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-lobe-width"
            label="Cam Lobe Width"
            value={toDispLen(camshaftParams.lobeWidthMm)}
            defaultValue={toDispLen(activePreset.params.lobeWidthMm)}
            unit={lenUnit}
            min={toDispLen(6)}
            max={toDispLen(22)}
            step={isImp ? 0.02 : 0.5}
            onChange={(v) => updateCamshaftParam('lobeWidthMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-lobe-spacing"
            label="Axial Lobe Pitch"
            value={toDispLen(camshaftParams.lobeSpacingMm)}
            defaultValue={toDispLen(activePreset.params.lobeSpacingMm)}
            health={health.fields.lobeSpacingMm}
            unit={lenUnit}
            min={toDispLen(12)}
            max={toDispLen(40)}
            step={isImp ? 0.02 : 0.5}
            onChange={(v) => updateCamshaftParam('lobeSpacingMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-shaft-dia"
            label="Shaft Core Diameter"
            value={toDispLen(camshaftParams.shaftDiameterMm)}
            defaultValue={toDispLen(activePreset.params.shaftDiameterMm)}
            unit={lenUnit}
            min={toDispLen(14)}
            max={toDispLen(40)}
            step={isImp ? 0.02 : 0.5}
            onChange={(v) => updateCamshaftParam('shaftDiameterMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-core-bore"
            label="Hollow Gun-Drilled Bore"
            value={toDispLen(camshaftParams.shaftCoreBoreMm ?? 0)}
            defaultValue={toDispLen(activePreset.params.shaftCoreBoreMm ?? 0)}
            health={health.fields.shaftCoreBoreMm}
            unit={lenUnit}
            min={0}
            max={toDispLen(Math.max(0, camshaftParams.shaftDiameterMm - 3.5))}
            step={isImp ? 0.02 : 0.5}
            onChange={(v) => updateCamshaftParam('shaftCoreBoreMm', fromDispLen(v))}
          />
          <div className="bg-[#0D0D0D] border border-[#292929] px-2 py-1.5 rounded-[2px] text-2xs font-mono-num text-[#CBD5E1] flex flex-wrap justify-between gap-1">
            <span>Wall {dyn.shaftWallThicknessMm.toFixed(1)} mm</span>
            <span>Twist {dyn.shaftTwistDeg.toFixed(3)} deg</span>
            <span>Mass -{dyn.hollowWeightSavingsPct.toFixed(1)}%</span>
          </div>
          <NumberInputRow
            id="cam-trim-deg"
            label="Cam Gear Phasing Trim (degCam)"
            value={camshaftParams.lobeAngularTrimDegCam}
            defaultValue={0}
            unit="Cam"
            min={-12}
            max={12}
            step={0.5}
            onChange={(v) => updateCamshaftParam('lobeAngularTrimDegCam', v)}
          />
          {isFlatFollower ? (
            <NumberInputRow
              id="cam-tappet-face"
              label="Tappet Face Diameter"
              value={toDispLen(camshaftParams.tappetFaceDiameterMm)}
              defaultValue={toDispLen(activePreset.params.tappetFaceDiameterMm)}
              health={health.fields.tappetFaceDiameterMm}
              unit={lenUnit}
              min={toDispLen(16)}
              max={toDispLen(38)}
              step={isImp ? 0.02 : 0.5}
              onChange={(v) => updateCamshaftParam('tappetFaceDiameterMm', fromDispLen(v))}
            />
          ) : (
            <NumberInputRow
              id="cam-roller-rad"
              label="Follower Roller Radius"
              value={toDispLen(camshaftParams.rollerRadiusMm)}
              defaultValue={toDispLen(activePreset.params.rollerRadiusMm)}
              unit={lenUnit}
              min={toDispLen(5)}
              max={toDispLen(14)}
              step={isImp ? 0.02 : 0.5}
              onChange={(v) => updateCamshaftParam('rollerRadiusMm', fromDispLen(v))}
            />
          )}
          <NumberInputRow
            id="cam-nose-radius"
            label="Nose Curvature Target"
            labelExtra={
              <MetrologyTooltipButton
                title="Target Radius Kelengkungan Hidung (Nose Curvature)"
                summary="Menentukan kelengkungan minimum ujung hidung bubungan (mm). Pada hukum gerak Automotive Rise-Return, nilai ini mengendalikan koefisien c2 sehingga ujung hidung tetap mulus tanpa tegangan kontak berlebihan atau sudut runcing."
                diagramId="automotive_poly_nose"
                recommendedTool="Mal Radius Gauge (Radius Leaf Gauge) atau perbandingan kontur DXF 1:1 di bengkel."
                howToUse="Pertahankan target R_nose >= 2.0 mm pada roller/finger atau >= 3.0 mm pada tappet rata; menurunkan nilainya membuat durasi penuh lebih gemuk namun menaikkan Hertz Stress dan risiko cusp undercut."
                implementationSteps={[
                  'Aktifkan Automotive Rise-Return (2-4-5-6-7 Poly) agar slider Nose Curvature Target langsung membentuk radius apex.',
                  'Periksa indikator Min R dan status SHARP NOSE / CONCAVE UNDERCUT di tab Health sebelum menggerinda.',
                  'Cocokkan profil ujung hidung terhadap Radius Gauge atau cetak mal DXF skala 1:1.',
                ]}
                fallbackSingleTool="Jika belum punya Radius Gauge: ukur lebar hidung memakai jangka sorong dan bandingkan terhadap mal cetak DXF 1:1."
                sourceCitation="Blair SAE R-186 & Norton Cam Design Eq. 8.27-8.35"
              />
            }
            value={toDispLen(camshaftParams.noseRadiusTargetMm)}
            defaultValue={toDispLen(activePreset.params.noseRadiusTargetMm)}
            unit={lenUnit}
            min={toDispLen(1.2)}
            max={toDispLen(10.0)}
            step={isImp ? 0.01 : 0.1}
            onChange={(v) => updateCamshaftParam('noseRadiusTargetMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-closing-ratio"
            label="Closing / Opening Flank Ratio"
            labelExtra={
              <MetrologyTooltipButton
                title="Rasio Sisi Tutup / Buka Asimetris (Closing Ratio)"
                summary="Mengatur perbandingan durasi lereng penutupan terhadap pembukaan (0.75x - 1.35x). Angka > 1.00x membuat katup membuka cepat demi tarikan napas dan menutup lebih landai agar mengurangi pantulan dudukan klep."
                diagramId="asymmetric_flank_ratio"
                recommendedTool="Dial Gauge 0.01 mm + Busur Derajat untuk membaca perbedaan simetri di sisi naik vs sisi turun."
                howToUse="Gunakan 1.00x untuk profil simetris standar, atau naikkan ke 1.04x - 1.15x pada mesin RPM tinggi agar pendaratan klep di sitting lebih lembut tanpa mengorbankan luas bukaan awal."
                implementationSteps={[
                  'Uji perubahan rasio lalu lihat perubahan bentuk kontur lobe pada tab Cam Lift & Pressure Angle dan Mechanic Blueprint.',
                  'Pastikan puncak akselerasi di sisi opening (Velocity / Accel) tidak menimbulkan valve float atau lonjakan tekanan kontak Hertz.',
                  'Saat dial fisik di mesin, cek sudut buka dan tutup terhadap nilai asymetris pada Timing Card.',
                ]}
                fallbackSingleTool="Jika pakai gerinda copy-cam konvensional: ikuti garis mal DXF/CSV karena papas manual berisiko membuat simetri kiri-kanan tidak konsisten."
                sourceCitation="Blair SAE R-186 & Rothbart Cam Design Handbook (Asymmetric Profiles)"
              />
            }
            value={camshaftParams.closingDurationRatio ?? 1.0}
            defaultValue={activePreset.params.closingDurationRatio ?? 1.0}
            unit="x"
            min={0.75}
            max={1.35}
            step={0.02}
            onChange={(v) => updateCamshaftParam('closingDurationRatio', v)}
          />
          {!isFlatFollower && (
            <NumberInputRow
              id="cam-follower-offset"
              label="Follower Offset (Eccentricity)"
              labelExtra={
                <MetrologyTooltipButton
                  title="Eksentrisitas / Offset Follower (e)"
                  summary="Menggeser sumbu tappet/roller secara menyamping relatif terhadap pusat poros cam. Offset positif pada arah putaran yang tepat membantu menurunkan sudut tekan (phi) sisi buka dan meratakan keausan."
                  diagramId="eccentric_oscillating_follower"
                  recommendedTool="Jangka Sorong / Depth Micrometer untuk mengukur jarak geser titik sumbu tappet dari as noken as."
                  howToUse="Isi 0 mm bila sumbu follower segaris langsung di atas sumbu noken as; isi nilai sesuai gambar kepala silinder bila posisi bor tappet atau pivot rocker memang bergeser menyamping."
                  implementationSteps={[
                    'Ukur jarak menyamping antara garis tengah batang klep/bore lifter terhadap garis tengah bearing camshaft.',
                    'Pastikan tanda +/- offset memperkecil Max Pressure Angle pada sisi pembukaan bukaan tinggi.',
                    'Jaga |e| tidak melebihi batas Prime Circle agar tidak timbul lonjakan kelengkungan pitch.',
                  ]}
                  fallbackSingleTool="Gunakan mistar siku atau jangka sorong kedalaman dari bidang datar dudukan cam cap ke sumbu batang tappet."
                  sourceCitation="Norton Cam Design Handbook (2009) Eq. 8.21-8.42"
                />
              }
              value={toDispLen(camshaftParams.followerOffsetMm)}
              defaultValue={toDispLen(activePreset.params.followerOffsetMm)}
              unit={lenUnit}
              min={-toDispLen(
                Math.max(
                  2,
                  (camshaftParams.baseCircleDiameterMm * 0.5 + camshaftParams.rollerRadiusMm) * 0.75
                )
              )}
              max={toDispLen(
                Math.max(
                  2,
                  (camshaftParams.baseCircleDiameterMm * 0.5 + camshaftParams.rollerRadiusMm) * 0.75
                )
              )}
              step={isImp ? 0.02 : 0.5}
              onChange={(v) => updateCamshaftParam('followerOffsetMm', fromDispLen(v))}
            />
          )}
        </div>
      </Panel>

      {/* 4. Drag-Race Valve Springs, Metallurgy, Oil ZDDP & Fuel Chemistry */}
      <div id="cam-sec-spring" aria-hidden="true" />
      <Panel
        collapsible
        title="Spring Dynamics, Metallurgy & Fuel Chemistry"
        subtitle="Blair Float / Hertz Stress / Dowson-Higginson EHL"
        action={
          <div className="flex items-center gap-1.5">
            <MetrologyTooltipButton
              title="Spring Dynamics, Metallurgy & Fuel Chemistry"
              summary="Menghitung batas RPM aman sebelum klep mengambang (Valve Float), sisa jarak ulir per klep (Coil Bind), keausan permukaan Hertz, ketebalan film oli EHL, dan anti-knocking BBM."
              diagramId="ptv_clay_coilbind"
              recommendedTool="Valve Spring Tester (pengukur gaya N) + Timbangan digital 0.1 g (berat klep/retainer) + Feeler Gauge."
              howToUse="Masukkan target Shift/Redline RPM, gaya duduk per klep, kekakuan per (Rate), dan bahan cam. Jaga agar predicted Valve Float RPM minimal 10% di atas target RPM."
              implementationSteps={[
                'Timbang klep + retainer + kuku + ~1/3 massa per untuk mengisi Effective Valvetrain Mass (atau ringankan dengan retainer titanium).',
                'Saat uji fisik di head, tekan klep penuh ke Peak Lift dan pastikan celah ulir per klep >= 1.2 mm (tidak Coil Bind).',
                'Gunakan oli dengan kadar ZDDP sesuai anjuran (>= 1200 ppm untuk cam flat tappet / las baru) saat break-in awal.',
              ]}
              fallbackSingleTool="Jika belum punya alat tes tekanan per, jangan dorong RPM melewati preset per OEM atau kurangi akselerasi puncak cam (4-5-6-7 Poly)."
              sourceCitation="Blair SAE R-186 (Ch. 8), Dowson-Higginson EHL & SAE ZDDP Tribology"
            />
            <ResetButton
              label="Reset"
              title="Reset Spring, Metallurgy & Fuel ke preset baseline"
              onClick={() => resetCamshaftParams('dynamics')}
            />
          </div>
        }
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="cam-rpm"
            label="Target Shift / Redline RPM"
            value={camshaftParams.designRpm}
            defaultValue={activePreset.params.designRpm}
            unit="RPM"
            min={3500}
            max={17500}
            step={100}
            onChange={(v) => updateCamshaftParam('designRpm', v)}
          />
          <NumberInputRow
            id="cam-seat-force"
            label="Valve Spring Seat Force"
            value={Number((camshaftParams.springSeatForceN * forceScale).toFixed(1))}
            defaultValue={Number((activePreset.params.springSeatForceN * forceScale).toFixed(1))}
            unit={forceUnit}
            min={Number((150 * forceScale).toFixed(0))}
            max={Number((1800 * forceScale).toFixed(0))}
            step={isImp ? 5 : 20}
            onChange={(v) => updateCamshaftParam('springSeatForceN', v / forceScale)}
          />
          <NumberInputRow
            id="cam-spring-rate"
            label="Valve Spring Rate"
            value={Number((camshaftParams.springRateNPerMm * (forceScale / lenScale)).toFixed(1))}
            defaultValue={Number((activePreset.params.springRateNPerMm * (forceScale / lenScale)).toFixed(1))}
            unit={isImp ? 'lb/in' : 'N/mm'}
            min={15}
            max={isImp ? 950 : 160}
            step={1}
            onChange={(v) => updateCamshaftParam('springRateNPerMm', v / (forceScale / lenScale))}
          />
          <NumberInputRow
            id="cam-eq-mass"
            label="Effective Valvetrain Mass"
            value={Number((camshaftParams.effectiveValvetrainMassG * massScale).toFixed(2))}
            defaultValue={Number((activePreset.params.effectiveValvetrainMassG * massScale).toFixed(2))}
            unit={massUnit}
            min={Number((18 * massScale).toFixed(1))}
            max={Number((260 * massScale).toFixed(1))}
            step={isImp ? 0.1 : 2}
            onChange={(v) => updateCamshaftParam('effectiveValvetrainMassG', v / massScale)}
          />
          <NumberInputRow
            id="cam-installed-height"
            label="Spring Installed Height"
            labelExtra={
              <MetrologyTooltipButton
                title="Geometri Tinggi Pegas Katup (Free, Installed, Open & Solid Height)"
                summary="Menghitung tinggi terbuka aktual (Open H = Installed Height - Peak Valve Lift) dan sisa jarak aman antar ulir sebelum mentok (Bind Clr = Open H - Solid Height). Sisa jarak wajib >= 1.5 mm (peringatan) dan kritis bila < 1.0 mm."
                diagramId="spring_heights_coilbind"
                recommendedTool="Valve Spring Micrometer (alat ukur tinggi terpasang per) + Jangka Sorong / Ragum uji Solid Height + Feeler Gauge."
                howToUse="Ukur panjang bebas per (Free Length), tekan per di ragum sampai semua ulir rapat tanpa celah untuk mendapat Solid Height, lalu ukur jarak dudukan bawah ke retainer saat klep terpasang di head (Installed Height)."
                implementationSteps={[
                  'Pastikan Spring Free Length >= Installed Height agar ada preload duduk katup.',
                  'Pasang per + retainer di head tanpa pelatuk lalu ukur Installed Height.',
                  'Cek kolom Open H dan Bind Clr: bila Bind Clr < 1.5 mm, ganti retainer yang lebih tinggi, papas dudukan per, atau ganti tipe per progresif/racing.',
                ]}
                fallbackSingleTool="Gunakan Jangka Sorong kedalaman dari bibir duduk bawah ke bawah retainer di head, serta Feeler Gauge 1.2 - 1.5 mm di antara ulir saat klep ditekan penuh."
                sourceCitation="Budynas & Nisbett Shigley Ch. 10 & Engine Builder Spring Standard"
              />
            }
            value={toDispLen(camshaftParams.springInstalledHeightMm ?? 42)}
            defaultValue={toDispLen(activePreset.params.springInstalledHeightMm ?? 42)}
            unit={lenUnit}
            min={toDispLen(22)}
            max={toDispLen(80)}
            step={isImp ? 0.01 : 0.25}
            onChange={(v) => updateCamshaftParam('springInstalledHeightMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-solid-height"
            label="Spring Solid (Bind) Height"
            value={toDispLen(camshaftParams.springSolidHeightMm ?? 28)}
            defaultValue={toDispLen(activePreset.params.springSolidHeightMm ?? 28)}
            unit={lenUnit}
            min={toDispLen(14)}
            max={toDispLen(
              Math.max(15, (camshaftParams.springInstalledHeightMm ?? 42) - 1.0)
            )}
            step={isImp ? 0.01 : 0.25}
            onChange={(v) => updateCamshaftParam('springSolidHeightMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-free-length"
            label="Spring Free Length"
            value={toDispLen(camshaftParams.springFreeLengthMm ?? 49)}
            defaultValue={toDispLen(activePreset.params.springFreeLengthMm ?? 49)}
            unit={lenUnit}
            min={toDispLen(camshaftParams.springInstalledHeightMm ?? 24)}
            max={toDispLen(110)}
            step={isImp ? 0.01 : 0.25}
            onChange={(v) => updateCamshaftParam('springFreeLengthMm', fromDispLen(v))}
          />
          <div className="bg-[#0D0D0D] border border-[#292929] px-2 py-1.5 rounded-[2px] text-2xs font-mono-num text-[#CBD5E1] flex flex-wrap justify-between gap-1">
            <span>
              Open H{' '}
              {dyn.springOpenHeightMm !== null
                ? `${toDispLen(dyn.springOpenHeightMm).toFixed(isImp ? 3 : 2)} ${lenUnit}`
                : 'N/E'}
            </span>
            <span
              className={
                dyn.springCoilBindClearanceMm !== null && dyn.springCoilBindClearanceMm < 1.0
                  ? 'text-[#FCA5A5]'
                  : dyn.springCoilBindClearanceMm !== null && dyn.springCoilBindClearanceMm < 1.5
                    ? 'text-[#F2B84B]'
                    : 'text-[#28C78A]'
              }
            >
              Bind Clr{' '}
              {dyn.springCoilBindClearanceMm !== null
                ? `${toDispLen(dyn.springCoilBindClearanceMm).toFixed(isImp ? 3 : 2)} ${lenUnit}`
                : 'Not Evaluated'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Cam Alloy</span>
              <CadDropdown
                ariaLabel="Camshaft Material"
                value={camshaftParams.camMaterialId}
                options={Object.values(CAM_MATERIALS).map((m) => ({
                  value: m.id,
                  label: m.label,
                  shortLabel: m.id === 'billet_8620_carburized' ? '8620 Billet' : m.id === 'sae_4140_nitrided' ? '4140 Nitrided' : m.id === 'ductile_iron' ? 'ADI Ductile' : 'Cast Iron',
                }))}
                onChange={(m: CamMaterialId) => updateCamshaftParam('camMaterialId', m)}
              />
            </div>
            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Fuel Chemistry</span>
              <CadDropdown
                ariaLabel="Fuel Chemistry"
                menuAlign="right"
                value={camshaftParams.fuelType}
                options={Object.values(CAM_FUEL_CHEMISTRY).map((f) => ({
                  value: Object.keys(CAM_FUEL_CHEMISTRY).find((k) => CAM_FUEL_CHEMISTRY[k as CamFuelTypeId] === f) as CamFuelTypeId,
                  label: f.label,
                  shortLabel: f.label.split(' ')[0],
                }))}
                onChange={(ft: CamFuelTypeId) => updateCamshaftParam('fuelType', ft)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Motor Oil Grade</span>
              <CadDropdown
                ariaLabel="Motor Oil Grade"
                value={camshaftParams.oilGrade}
                options={Object.entries(CAM_OIL_VISCOSITY_PA_S_AT_100C).map(([id, o]) => ({
                  value: id as CamOilGradeId,
                  label: o.label,
                  shortLabel: id.toUpperCase(),
                }))}
                onChange={(og) => updateCamshaftParam('oilGrade', og)}
              />
            </div>
            <NumberInputRow
              id="cam-zddp"
              label="ZDDP"
              value={camshaftParams.zddpPpm}
              defaultValue={activePreset.params.zddpPpm}
              health={health.fields.zddpPpm}
              unit="ppm"
              min={400}
              max={2600}
              step={50}
              onChange={(v) => updateCamshaftParam('zddpPpm', v)}
            />
          </div>
        </div>
      </Panel>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 lg:h-full lg:overflow-hidden">
      <h1 className="sr-only">
        Camshaft Designer &amp; Valvetrain Engineering (
        {camshaftParams.presetId === 'custom_measured'
          ? 'Custom Ukur Bengkel'
          : activePreset.label}
        )
      </h1>

      {/* Compact Action Strip (Sync to Piston, Print Job Sheet, Metrology Guide & Equations) */}
      <div className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2.5 py-1.5 flex items-center justify-end">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-1.5 w-full">
          <button
            type="button"
            onClick={() => {
              syncPistonEngineFromCamshaft();
              setRoute('piston_studio');
            }}
            className="cursor-pointer w-full sm:w-auto min-h-[36px] sm:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 text-2xs sm:text-caption font-semibold rounded-[2px] border border-[#28C78A]/70 bg-[#28C78A]/15 text-[#28C78A] hover:bg-[#28C78A]/25 text-center leading-tight"
          >
            <span>Sync to Piston ICE</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const opened = openPrintableWorkshopJobSheet(
                camshaftParams,
                analysis,
                assembly,
                unitSystem
              );
              if (!opened) {
                downloadWorkshopJobSheet(camshaftParams, analysis, assembly, unitSystem);
              }
            }}
            className="cursor-pointer w-full sm:w-auto min-h-[36px] sm:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 text-2xs sm:text-caption font-medium rounded-[2px] border border-[#F2B84B]/60 bg-[#F2B84B]/10 text-[#F2B84B] hover:bg-[#F2B84B]/20 text-center leading-tight"
          >
            <Printer className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span>Print Job Sheet</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMetrologyGuide(true)}
            className="cursor-pointer w-full sm:w-auto min-h-[36px] sm:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 sm:px-2.5 text-2xs sm:text-caption font-medium rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/10 text-[#00D9FF] hover:bg-[#00D9FF]/20 text-center leading-tight"
          >
            <HelpCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span>Panduan Alat &amp; Ukur</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEquations(!showEquations)}
            className="cursor-pointer w-full sm:w-auto min-h-[36px] sm:min-h-[28px] inline-flex items-center justify-center px-2 sm:px-2.5 text-2xs sm:text-caption rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] text-center leading-tight"
          >
            {showEquations ? 'Hide Equations' : 'Equations & Ref'}
          </button>
        </div>
      </div>

      {showEquations && (
        <div className="shrink-0 max-h-[35vh] overflow-y-auto bg-[#0A1014] border-b border-[#00D9FF]/30 px-3 py-2 text-caption space-y-1.5">
          <AlertBanner
            tone="info"
            title="Theoretical Equations, Assumptions & Experimental Separation"
            message="Analytical motion laws (Cycloidal, SHM, Modified Sine SCCA, 3-4-5 & 4-5-6-7 Polynomials, Monotone Hermite Spline), conjugate cam surfaces (Norton Eq. 8.21-8.35), Hertzian line contact stress, Dowson-Higginson isothermal EHL film, Heywood trapped DCR, Taylor Inlet Mach Index Z, and Blair Specific Time-Area (STA) provide theoretical sizing. Experimental bench verification (spintron, dyno, piston-to-valve clay check) is mandatory prior to machining."
          />
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 font-mono-num text-caption text-[#D4D4D4] text-left leading-relaxed">
            <div className="bg-[#111111] border border-[#292929] p-2 rounded-[2px] space-y-1.5">
              <div>Timing Conversions: 1° cam = 2° CA | 0/720 TDC OVL, 180 BDC In, 360 TDC Fire, 540 BDC Pwr</div>
              <MathFormula expr="ECL = 2 * LSA - ICL" variant="inline" className="text-[#00D9FF]" />
            </div>
            <div className="bg-[#111111] border border-[#292929] p-2 rounded-[2px] space-y-1.5 overflow-x-auto">
              <div>Curvature &amp; Undercut</div>
              <MathFormula expr="rho_cam = R_b + s + a_th > 0" variant="inline" className="text-[#00D9FF]" />
              <MathFormula
                expr="rho_pitch = [(R_0 + s)^2 + v^2]^1.5 / [(R_0 + s)^2 + 2 * v^2 - (R_0 + s) * a] > R_r"
                variant="display"
                className="text-[#00D9FF]"
              />
            </div>
            <div className="bg-[#111111] border border-[#292929] p-2 rounded-[2px] space-y-1.5 overflow-x-auto">
              <div>Dynamics &amp; Torsion</div>
              <MathFormula expr="sigma_H = sqrt((F * E') / (pi * L * R_eq))" variant="display" className="text-[#00D9FF]" />
              <MathFormula expr="omega = sqrt(F_s / (m_eq * |a_neg|))" variant="display" className="text-[#00D9FF]" />
              <MathFormula expr="theta_twist = (T * L) / ((G * pi / 32) * (D^4 - d^4))" variant="display" className="text-[#00D9FF]" />
            </div>
            <div className="bg-[#111111] border border-[#292929] p-1.5 rounded-[2px]">
              OEM Motorcycle Manuals: Honda K0J/K1A BeAT (47x63.1, 24.3/19.5 mm, 0.08 lash), K60 Vario 125 (52.4x57.9, 25.5/21.0 mm, CR 11.0:1), K2S Vario 160 (60x55.5, 4V 20.5/16.5 mm), MC51 CBR250RR (62x41.4, Direct Bucket 14731-MY9-751), Suzuki FU150SC (62x48.8, 24/21 mm), Kawasaki EX250P (62x41.2, 249.0cc).
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 lg:overflow-y-auto lg:overscroll-contain">
          <div className="w-full shrink-0">
            <CamshaftViewport
              params={camshaftParams}
              analysis={analysis}
              assembly={assembly}
              unitSystem={unitSystem}
              manualCrankDeg={manualCrankDeg}
              selectedShaftId={selectedShaftId}
              onSelectShaftId={setSelectedShaftId}
              onChangeManualCrankDeg={setManualCrankDeg}
              onChangeUnitSystem={setUnitSystem}
            />
          </div>

          {/* Live Workshop & Racing KPI Strip */}
          <div className="shrink-0 bg-[#0D0D0D] border-t border-[#292929] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="text-caption font-semibold uppercase tracking-wider text-[#A1A1AA]">
                Theoretical Valvetrain Kinematics, Tribology &amp; Drag Powerband Metrics
              </span>
              <div className="flex items-center gap-1.5">
                <ProvenanceTag provenance="theoretical" compact />
                <ProvenanceTag provenance="empirical" compact />
                <MetrologyTooltipButton
                  title="Valvetrain Kinematics, Tribology & Drag Powerband KPI"
                  summary="Ringkasan real-time hasil analisis noken as: Peak Valve Lift bersih, Kecepatan/Deselerasi hidung (g), batas RPM Valve Float & Surge, Hertz Contact/Radius Minimum, Dynamic CR/Film Oli EHL, dan Powerband RPM / Mach Index Z."
                  diagramId="dial_degree_wheel"
                  recommendedTool="Jangka Sorong / Mikrometer + Dial Gauge + Busur Derajat + Plastisin PTV."
                  howToUse="Gunakan kartu ini untuk menilai apakah desain sudah seimbang: jaga Mach Z <= 0.62 (supaya klep tidak mencekik napas), Valve Float RPM di atas Redline, dan Dynamic CR aman sesuai oktan BBM."
                  implementationSteps={[
                    'Cek Peak Valve Lift In/Ex: pastikan muat terhadap celah Coil Bind per klep & aman dari tabrakan piston (PTV).',
                    'Cek Mach Z: jika > 0.62 berarti diameter klep terlalu kecil untuk RPM target (naikkan lift atau perbesar klep).',
                    'Cek Film EHL & Hertz: pastikan tebal lapisan oli cukup agar permukaan lobe awet dan tidak cepat tergerus.',
                  ]}
                  fallbackSingleTool="Patokan bengkel rumahan: pastikan Valve Float hijau, Hertz hijau, dan selalu lakukan cek clay PTV + celah per manual di head."
                  sourceCitation="Taylor Mach Z, Blair STA, Dowson-Higginson EHL & Heywood Ch. 9"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
              <MetricCell
                label="Peak Valve Lift (In/Ex)"
                value={`${(vtSnap.intakePeakLiftMm * lenScale).toFixed(isImp ? 3 : 1)}/${(vtSnap.exhaustPeakLiftMm * lenScale).toFixed(isImp ? 3 : 1)}`}
                unit={lenUnit}
                subtext={`Eff ${effectiveRatio.toFixed(2)}:1${
                  Math.abs(effectiveRatio - camshaftParams.rockerArmRatio) > 1e-3 ? ' (Direct)' : ''
                } | ${
                  !vtSnap.overlap.available
                    ? 'Overlap N/A'
                    : vtSnap.overlap.hasOverlap
                      ? `Overlap ${vtSnap.overlap.overlapDegCA.toFixed(1)} CA`
                      : 'Overlap 0.0 CA'
                }`}
              />
              <MetricCell
                label="Peak Vel / Nose Decel"
                value={`${(dyn.maxIntakeValveVelMs * velScale).toFixed(1)} ${velUnit}`}
                subtext={`+${dyn.maxIntakeValveAccelG.toFixed(0)}g / -${dyn.maxIntakeNegAccelG.toFixed(0)}g`}
              />
              <MetricCell
                label="Quasi-Static Float / Surge"
                labelExtra={
                  <MetrologyTooltipButton
                    title="Quasi-Static Valve Float & Harmonic Spring Surge"
                    summary="Menghitung batas RPM pemisahan katup berbasis keseimbangan gaya pegas 0.85 * F_spring terhadap gaya inersia negatif m_eq * |a_neg|, ditambah frekuensi gelombang kejut helikal per (Shigley Eq. 10-37)."
                    diagramId="quasistatic_float_kinematics"
                    recommendedTool="Spring Tester + Jangka Sorong diameter kawat per + Timbangan digital 0.1 g (klep/retainer/kuku)."
                    howToUse="Pastikan angka Quasi-Static Float minimal 10% di atas target Redline RPM dan rasio Surge Harmonic >= 6.0x; angka ini merupakan estimasi batas gaya statis, bukan simulasi ODE pantulan klep penuh."
                    implementationSteps={[
                      'Ringankan komponen bergerak (klep/retainer/pengunci) atau naikkan Spring Seat Force untuk mendongkrak batas Float RPM.',
                      'Jika mesin balap memakai profil agresif dan berputar tinggi, konfirmasi langsung ketiadaan bounce via uji Spintron atau pegas ganda berdamper.',
                      'Periksa kurva akselerasi dan jerk penuh di tab grafik Velocity / Accel / Jerk.',
                    ]}
                    fallbackSingleTool="Patokan bengkel manual: pertahankan batas float teoritis >= 1.15x target RPM dan hindari spring coil bind."
                    sourceCitation="Blair SAE R-186 Ch. 8, Shigley Eq. 10-37 & SAE Valvetrain Dynamics"
                  />
                }
                value={`${dyn.quasiStaticFloatRpm.toLocaleString()} RPM`}
                status={dyn.quasiStaticFloatRpm >= camshaftParams.designRpm * 1.1 ? 'ok' : dyn.quasiStaticFloatRpm >= camshaftParams.designRpm ? 'warning' : 'error'}
                subtext={`Force-balance bound | Surge ${dyn.springSurgeNaturalHz} Hz (${dyn.springSurgeHarmonicOrder}x)`}
              />
              <MetricCell
                label="Hertz Contact / Curv"
                value={`${(dyn.peakHertzStressMPa * stressScale).toFixed(0)} ${stressUnit}`}
                status={dyn.contactStressRatio <= 1 && !dyn.undercutDetected ? 'ok' : 'error'}
                subtext={`Min R ${(dyn.minCamCurvatureRadiusMm * lenScale).toFixed(2)} ${lenUnit} | phi ${dyn.maxPressureAngleDeg.toFixed(1)} deg`}
              />
              <MetricCell
                label="Dynamic CR / EHL Oil"
                value={Number.isFinite(vtDcr) ? `${vtDcr.toFixed(2)}:1` : 'N/A'}
                subtext={`Film ${dyn.ehlFilmThicknessUm} um | ZDDP ${camshaftParams.zddpPpm}`}
              />
              <MetricCell
                label="Drag Powerband / Mach Z"
                value={`${(dyn.estimatedPowerbandMinRpm / 1000).toFixed(1)}-${(dyn.estimatedPowerbandMaxRpm / 1000).toFixed(1)}k`}
                unit="RPM"
                subtext={`Mach Z ${dyn.taylorMachIndex} | STA ${dyn.specificTimeAreaDegMm}`}
                status={dyn.taylorMachIndex <= 0.62 ? 'ok' : 'warning'}
              />
            </div>
          </div>

          <CamshaftChartsPanel
            params={camshaftParams}
            analysis={analysis}
            baselineAnalysis={baselineAnalysis}
            assembly={assembly}
            unitSystem={unitSystem}
            activeCrankDeg={manualCrankDeg}
            selectedShaftId={selectedShaftId}
            onSelectShaftId={setSelectedShaftId}
            onChangeMotionLaw={(law) => updateCamshaftParam('motionLaw', law)}
            onChangeSplinePoints={(pts) => updateCamshaftParam('customSplinePoints', pts)}
            timingMode={timingMode}
            customThresholdMm={customThresholdMm}
            onChangeTimingMode={setTimingMode}
            onChangeCustomThresholdMm={setCustomThresholdMm}
            onChangeCrankDeg={setManualCrankDeg}
            onChangePhaseTrimDegCam={(trim) => updateCamshaftParam('lobeAngularTrimDegCam', trim)}
            onExportTimingReport={(fmt) =>
              void downloadCamshaftExport(fmt, camshaftParams, analysis, assembly, unitSystem)
            }
          />
        </div>

        {isDesktop ? (
          <StudioInspectorSidebar
            ariaLabel="Camshaft Engineering Parameters Inspector"
            title="Camshaft Parameter Inspector"
            collapsed={Boolean(preferences.inspectorCollapsed)}
            widthMode={preferences.inspectorWidth ?? 'standard'}
            onToggleCollapsed={() =>
              updatePreferences({ inspectorCollapsed: !preferences.inspectorCollapsed })
            }
            scrollRef={inspectorScrollRef}
            topContent={
              <div
                className="grid grid-cols-4 gap-1"
                role="navigation"
                aria-label="Camshaft Inspector Quick Sections"
              >
                {[
                  { id: 'cam-sec-preset', label: 'Preset' },
                  { id: 'cam-sec-timing', label: 'Timing' },
                  { id: 'cam-sec-lobe', label: 'Lobe' },
                  { id: 'cam-sec-spring', label: 'Spring' },
                ].map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => {
                      const container = inspectorScrollRef.current;
                      const target = container?.querySelector<HTMLElement>(`#${sec.id}`);
                      if (!container || !target) return;
                      if (typeof container.scrollTo === 'function') {
                        container.scrollTo({ top: Math.max(0, target.offsetTop - 8), behavior: 'smooth' });
                      } else {
                        target.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
                      }
                    }}
                    className="min-h-[28px] px-1.5 py-0.5 text-caption font-medium rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
                  >
                    {sec.label}
                  </button>
                ))}
              </div>
            }
          >
            {inspectorContent}
          </StudioInspectorSidebar>
        ) : (
          <div className="border-t border-[#292929] bg-[#111111]">
            <button
              type="button"
              onClick={() => setMobileSheetExpanded(!mobileSheetExpanded)}
              aria-expanded={mobileSheetExpanded}
              className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-[#F5F5F5] bg-[#141414] transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
                <span>Camshaft Timing, Lobe &amp; Spring Parameters</span>
              </span>
              <ChevronUp
                className={`w-4 h-4 text-[#00D9FF] transition-transform duration-200 ease-out ${
                  mobileSheetExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {mobileSheetExpanded && <div className="p-3 pb-8 animate-craftlab-expand">{inspectorContent}</div>}
          </div>
        )}
      </div>
      <CamshaftMetrologyGuideModal
        open={showMetrologyGuide}
        onClose={() => setShowMetrologyGuide(false)}
      />
    </div>
  );
}
