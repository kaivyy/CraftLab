import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  ChevronDown,
  HelpCircle,
  MoreHorizontal,
  Printer,
  Sliders,
} from 'lucide-react';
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
  describeCamEngineConfig,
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
const CamshaftViewport = lazy(() =>
  import('@/three/viewport/CamshaftViewport').then((m) => ({
    default: m.CamshaftViewport,
  }))
);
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
import { MobileStudioSettingsDrawer } from '@/components/ui/MobileStudioSettingsDrawer';
import { useLanguage } from '@/core/i18n';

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
    updateCamshaftParamsBatch,
    applyCamshaftPreset,
    resetCamshaftParams,
    syncPistonEngineFromCamshaft,
    setRoute,
  } = useAppStore();
  const { language, t } = useLanguage();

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
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionBarRef = useRef<HTMLDivElement>(null);
  const actionsTriggerRef = useRef<HTMLButtonElement>(null);
  const actionsPopoverRef = useRef<HTMLDivElement>(null);
  const mobileSettingsScrollRef = useRef<HTMLDivElement>(null);
  const [actionsMenuPos, setActionsMenuPos] = useState<{ top: number; right: number } | null>(null);

  const updateActionsMenuPos = useCallback(() => {
    if (typeof window === 'undefined' || !actionsTriggerRef.current) return;
    const rect = actionsTriggerRef.current.getBoundingClientRect();
    setActionsMenuPos({
      top: Math.round(rect.bottom + 4),
      right: Math.max(8, Math.round(window.innerWidth - rect.right)),
    });
  }, []);

  useLayoutEffect(() => {
    if (!actionsMenuOpen) {
      setActionsMenuPos(null);
      return;
    }
    updateActionsMenuPos();
  }, [actionsMenuOpen, updateActionsMenuPos]);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (actionsTriggerRef.current?.contains(target) || actionsPopoverRef.current?.contains(target)) {
        return;
      }
      setActionsMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    };
    const onViewportChange = () => updateActionsMenuPos();
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [actionsMenuOpen, updateActionsMenuPos]);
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
  const baselineAssembly = useMemo(
    () => buildCamshaftAssemblySpec(activePreset.params),
    [activePreset]
  );
  const hgSpring = assembly.valvetrainBlueprint.headGeometry;
  const baselineHgSpring = baselineAssembly.valvetrainBlueprint.headGeometry;
  const health = useMemo(
    () => evaluateCamshaftHealth(camshaftParams, analysis, assembly, language),
    [camshaftParams, analysis, assembly, language]
  );

  useEffect(() => {
    setSelectedShaftId('all');
  }, [camshaftParams.presetId, camshaftParams.engineConfig, camshaftParams.valvetrainArch]);

  const handlePrintJobSheet = () => {
    const opened = openPrintableWorkshopJobSheet(
      camshaftParams,
      analysis,
      assembly,
      unitSystem
    );
    if (!opened) {
      downloadWorkshopJobSheet(camshaftParams, analysis, assembly, unitSystem);
    }
  };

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
              summary={t(
                'Automated risk check for failure due to Undercut (sharp flank curvature), Valve Float (weak spring), Coil Bind (spring stack-up), Hertz Stress (pitting wear), and Dynamic CR (detonation).',
                'Pemeriksaan otomatis risiko patah/jebol akibat Undercut (flank terlalu tajam), Valve Float (per klep terlalu lemah), Coil Bind (ulir per mentok), Hertz Stress (aus/pitting), dan Dynamic CR (ngelitik).'
              )}
              diagramId="ptv_clay_coilbind"
              recommendedTool={t(
                'CraftLab Calculator + physical PTV Modeling Clay test & spring coil Feeler Gauge.',
                'Kalkulator CraftLab + tes fisik Plastisin/Clay PTV & Feeler Gauge ulir per.'
              )}
              howToUse={t(
                'Ensure 0 Critical before cam grinding/profiling. If yellow/red warnings appear, apply recommendations under Coupled Valvetrain Fixes.',
                'Pastikan status 0 Critical sebelum masuk proses gerinda/papas cam. Bila ada peringatan kuning/merah, pakai saran Terapkan pada Coupled Valvetrain Fixes.'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Atasi dulu status CRITICAL (Undercut -> naikkan Base Circle; Valve Float -> perkuat Spring Seat Force atau kurangi massa retainer).',
                      'Saat dipasang di mesin fisik, wajib uji Clay PTV Clearance pada area Overlap (+/-15 degCA TDC).',
                      'Tekan klep hingga Peak Lift dan pastikan celah antar ulir per klep masih >= 1.2 mm (bebas Coil Bind).',
                    ]
                  : [
                      'Resolve CRITICAL items first (Undercut -> increase Base Circle; Valve Float -> increase Spring Seat Force or lighten retainer mass).',
                      'On the physical engine, perform a PTV Modeling Clay check across Overlap (+/-15 degCA TDC).',
                      'Compress the valve to Peak Lift and verify coil-to-coil spring clearance >= 1.2 mm (no Coil Bind).',
                    ]
              }
              fallbackSingleTool={t(
                'Without a spintron: physically clay-check piston-to-valve clearance and check spring coil gap by feeler gauge on the head.',
                'Tanpa spintron: wajib pakai plastisin anak-anak di mahkota piston + feeler gauge ulir per klep secara manual.'
              )}
              sourceCitation="Blair SAE R-186 (Float), Norton Eq. 8.27 (Undercut), Shigley (Hertz)"
            />
            <ResetButton
              label={t('Reset Preset', 'Reset Preset')}
              title={t(
                `Reset all parameters to ${activePreset.shortLabel} baseline`,
                `Reset semua parameter ke baseline ${activePreset.shortLabel}`
              )}
              onClick={() => resetCamshaftParams('all')}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-caption text-center">
          <div className="bg-[#0D0D0D] border border-[#28C78A]/40 px-2 py-1 rounded-[2px] text-[#28C78A]">
            {health.optimalCount} {t('Optimal', 'Optimal')}
          </div>
          <div className="bg-[#0D0D0D] border border-[#F2B84B]/40 px-2 py-1 rounded-[2px] text-[#F2B84B]">
            {health.warningCount} {t('Advisory', 'Peringatan')}
          </div>
          <div className="bg-[#0D0D0D] border border-[#EF5350]/40 px-2 py-1 rounded-[2px] text-[#EF5350]">
            {health.criticalCount} {t('Critical', 'Kritis')}
          </div>
        </div>

        <div className="text-2xs text-[#A1A1AA] border-t border-[#292929]/70 pt-1.5 text-justify leading-relaxed">
          {t(
            'Notice: Kinematic derivatives, Hertzian contact stress, EHL oil film, and float RPM are theoretical analytical models. Validate PTV clay clearance, coil bind, and spintron durability before engine dyno or drag pass operation.',
            'Catatan: Turunan kinematika, tegangan kontak Hertz, film oli EHL, dan RPM float adalah model analitik teoritis. Validasi celah clay PTV, coil bind, dan durabilitas spintron sebelum dyno atau balapan.'
          )}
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
                    {t('Limit', 'Batas')}: {fl.limitText} | Ref: {fl.formulaRef}
                  </div>
                  <div className="text-[#93C5FD] text-justify leading-relaxed">{t('Fix', 'Solusi')}: {fl.remedy}</div>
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
                {t('Coupled Valvetrain Fixes', 'Saran Perbaikan Valvetrain Terkait')}
              </span>
              <button
                type="button"
                onClick={() => {
                  const patch: Record<string, unknown> = {};
                  for (const rec of health.coupledRecommendations) {
                    patch[rec.targetKey] = rec.suggestedValue;
                  }
                  updateCamshaftParamsBatch(patch as Partial<typeof camshaftParams>);
                }}
                className="px-2 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25 shrink-0"
              >
                {t('Apply All', 'Terapkan Semua')}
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
                      {t('Apply', 'Terapkan')}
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
        title={t('Engine Configuration, Presets & Custom Measure', 'Konfigurasi Mesin, Preset & Ukur Sendiri')}
        subtitle={
          camshaftParams.presetId === 'custom_measured'
            ? t(
                'Custom Workshop Measured Profile (ISO 13385-1 / ISO 3611 / ISO 463)',
                'Profil Custom Hasil Pengukuran Bengkel (ISO 13385-1 / ISO 3611 / ISO 463)'
              )
            : activePreset.reference
        }
        action={
          <div className="flex items-center gap-1.5">
            <ProvenanceTag provenance="theoretical" compact />
            <MetrologyTooltipButton
              title={t('Engine Configuration, Presets & Custom Measure', 'Konfigurasi Mesin, Preset & Ukur Sendiri')}
              summary={t(
                'Choose your design path: tune a built-in OEM/Drag Preset or enter physical camshaft shop measurements in the Custom Measure tab.',
                'Pilih jalur desain: modifikasi Preset OEM/Drag bawaan atau input ukuran noken as fisik hasil ukur bengkel di tab Ukur Sendiri (Custom).'
              )}
              diagramId="caliper_lobe_measure"
              recommendedTool={t(
                '0.01 mm Digital Caliper / Micrometer ISO 3611 + engine spec (Bore x Stroke).',
                'Jangka Sorong Digital 0.01 mm / Mikrometer ISO 3611 + data spec mesin (Bore x Stroke).'
              )}
              howToUse={t(
                'Select your target engine under Link Target Piston Engine, set cylinders & SOHC/DOHC/OHV, then choose Preset or Custom Measure.',
                'Tentukan mesin target di Link Target Piston Engine, sesuaikan jumlah silinder & SOHC/DOHC/OHV, lalu pilih Preset atau Ukur Sendiri.'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Pilih mesin acuan (110cc BeAT, 125cc/160cc Vario, Satria F150, Ninja/CBR250, sampai V12).',
                      'Jika memakai noken as fisik bengkel, pindah ke tab Ukur Sendiri (Custom) lalu masukkan D_base, H_in, H_ex.',
                      'Klik Terapkan Hasil Ukur untuk melihat model 3D, analisa Papas vs Las, dan potensi bahaya.',
                    ]
                  : [
                      'Choose a reference engine (110cc BeAT, 125/160cc Vario, Satria F150, Ninja/CBR250, up to V12).',
                      'If measuring a physical camshaft, switch to Custom Measure (Workshop) tab and enter D_base, H_in, H_ex.',
                      'Click Apply Measured Profile to view the 3D cam, Regrind vs Weld-Up check, and safety alerts.',
                    ]
              }
              fallbackSingleTool={t(
                'Using only 1 caliper: measure D_base, H_in, H_ex, shaft journal diameter, and lobe width, then pick the closest engine preset.',
                'Cukup pakai 1 jangka sorong untuk mengukur D_base, H_in, H_ex, diameter as, dan lebar lobe lalu pilih preset mesin terdekat.'
              )}
              sourceCitation="ISO 13385-1:2019 & Honda/Suzuki/Kawasaki OEM Manuals"
            />
          </div>
        }
      >
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-1" role="tablist" aria-label={t('Camshaft Profile Source', 'Sumber Profil Camshaft')}>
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
              {t('Custom Measure (Workshop)', 'Ukur Sendiri (Custom)')}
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
                searchPlaceholder={t(
                  'Search bikes/cars/engine codes (Vario, NMAX, Avanza, 2GD)...',
                  'Cari motor/mobil/kode mesin (Vario, NMAX, Avanza, 2GD)...'
                )}
                categories={[
                  { id: 'all', label: t('All', 'Semua') },
                  { id: 'motorcycle_single', label: t('1-Cyl Moto', 'Motor 1-Sil') },
                  { id: 'motorcycle_multi', label: t('2-4 Cyl Moto', 'Motor 2-4 Sil') },
                  { id: 'car_indonesia', label: t('ID Cars', 'Mobil ID') },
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
              searchPlaceholder={t(
                'Search target engine (Vario 125, NMAX, 2NR-VE, 2GD, V8)...',
                'Cari target mesin (Vario 125, NMAX, 2NR-VE, 2GD, V8)...'
              )}
              categories={[
                { id: 'all', label: t('All', 'Semua') },
                { id: 'motorcycle_single', label: t('1-Cyl Moto', 'Motor 1-Sil') },
                { id: 'motorcycle_multi', label: t('2-4 Cyl Moto', 'Motor 2-4 Sil') },
                { id: 'car_indonesia', label: t('ID Cars', 'Mobil ID') },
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
                {t('Target Engine Spec (Edit Bore-Up / Stroke-Up)', 'Spec Mesin Target (Edit Bore-Up / Stroke-Up)')}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-2xs font-mono-num text-[#28C78A]">
                  {displacementCc.toFixed(1)} cc ({camshaftParams.cylinderCount} Cyl)
                </span>
                <MetrologyTooltipButton
                  title={t('Target Engine Spec & Bore-Up / Stroke-Up', 'Spec Mesin Target & Bore-Up / Stroke-Up')}
                  summary={t(
                    'Sets cylinder volume, intake port airflow velocity (Mach Index Z), valve flow area (Blair STA), and Dynamic CR so cam duration matches piston & valve sizing.',
                    'Mengatur volume ruang bakar, kecepatan udara masuk (Mach Index Z), kebutuhan area klep (Blair STA), dan Dynamic CR agar durasi cam selaras dengan ukuran piston dan klep.'
                  )}
                  diagramId="caliper_lobe_measure"
                  recommendedTool={t(
                    'Dial Bore Gauge / Digital Caliper + fluid burette (for Static CR measurement).',
                    'Dial Bore Gauge / Jangka Sorong Digital + Buret volume bensin/oli (untuk ukur Static CR).'
                  )}
                  howToUse={t(
                    'Edit Bore, Stroke, ConRod, Static CR, or Intake/Exhaust Valve diameters when tuning a bore-up or oversized-valve cylinder head.',
                    'Ubah angka Bore, Stroke, ConRod, Static CR, atau Diameter Klep In/Ex saat membangun mesin bore-up atau klep lebar.'
                  )}
                  implementationSteps={
                    language === 'id'
                      ? [
                          'Ukur diameter seher/piston aktual (Bore) dan jarak langkah kruk as (Stroke) bila sudah stroke-up.',
                          'Masukkan diameter payung klep Intake & Exhaust terbaru agar angka Mach Z & Blair STA akurat.',
                          'Pantau Dynamic CR: jika di atas batas BBM Pump 98, naikkan durasi cam (geser IVC) atau turun Static CR.',
                        ]
                      : [
                          'Measure actual cylinder/piston Bore and crankpin Stroke if stroked.',
                          'Enter updated Intake & Exhaust valve head diameters for accurate Mach Z & Blair STA checks.',
                          'Monitor Dynamic CR: if above 98 RON pump gas limits, add duration (retard IVC) or lower Static CR.',
                        ]
                  }
                  fallbackSingleTool={t(
                    'Without a bore gauge, measure piston crown and valve head diameters directly with a digital caliper.',
                    'Tanpa dial bore gauge, ukur langsung diameter mahkota piston dan payung klep dengan jangka sorong digital/manual.'
                  )}
                  sourceCitation="Heywood Ch. 9 (DCR), Taylor Inlet Mach Index Z & Blair STA"
                />
                <ResetButton
                  label="Reset"
                  title={t('Reset Target Engine Spec to baseline preset', 'Reset Spec Mesin Target ke preset baseline')}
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
                    const desc = describeCamEngineConfig(cfg);
                    updateCamshaftParamsBatch({
                      engineConfig: cfg,
                      cylinderCount: nextCylCount,
                      bankAngleDeg: desc.bankAngleDeg,
                    });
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
              summary={t(
                'Defines powerband RPM range, Overlap at TDC, LSA (degCam), ICL (degCA), Duration, Rocker Ratio, and Valve Lash.',
                'Menentukan di RPM berapa tenaga keluar (powerband), besarnya Overlap saat TMA, sudut LSA (degCam), ICL (degCA), Durasi, Rasio Pelatuk, dan Celah Klep.'
              )}
              diagramId="dial_degree_wheel"
              recommendedTool={t(
                '0.01 mm Dial Gauge + >= 180 mm Degree Wheel + Piston Stop + DIN 2275 Feeler Gauge.',
                'Dial Gauge 0.01 mm + Busur Derajat >= 180 mm + Piston Stop + Feeler Gauge DIN 2275.'
              )}
              howToUse={t(
                '1 degCam on camshaft = 2 degCA on crankshaft. Longer duration + tighter LSA shifts powerband higher (race/drag); wider LSA smooths idle.',
                '1 degCam noken as = 2 degCA kruk as. Durasi besar + LSA sempit menggeser powerband ke RPM atas (drag); LSA lebar memperhalus idle.'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Tentukan True TDC di mesin dengan Piston Stop (bukan garis T magnet standar).',
                      'Nol-kan dial di Base Circle dan ukur sudut bukaan/tutup di Checking Lift (1.00 mm atau 1.27 mm / 0.050 in).',
                      'Setel celah klep (Valve Lash) dengan Feeler Gauge saat mesin dingin, dan geser gigi sentrik bila ICL meleset.',
                    ]
                  : [
                      'Establish True TDC on the engine using a Piston Stop (not stock flywheel TDC marks).',
                      'Zero the dial indicator on the Base Circle and read crank angles at Checking Lift (1.00 mm or 1.27 mm / 0.050 in).',
                      'Set cold Valve Lash with a Feeler Gauge and index the cam gear if measured ICL differs.',
                    ]
              }
              fallbackSingleTool={t(
                'With only a Feeler Gauge + printed degree wheel: use the 1.00 mm blade as valve-touch checking lift at zero-lash to check IVO/IVC/EVO/EVC.',
                'Jika cuma punya Feeler Gauge + busur kertas DIY: set bilah 1.00 mm sebagai pemicu sentuh klep di zero-lash untuk cek IVO/IVC/EVO/EVC.'
              )}
              sourceCitation="A. Graham Bell (Four-Stroke Tuning), ISO 463 & DIN 2275"
            />
            <ResetButton
              label="Reset"
              title={t('Reset Cam Timing Card to baseline preset', 'Reset Cam Timing Card ke preset baseline')}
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
              title={t('Profile Motion Law, Follower & Geometry', 'Profile Motion Law, Follower & Geometri')}
              summary={t(
                'Controls 3D cam lobe ramp kinematics, follower mechanism, base circle D_base, cam lift, lobe width, hollow gun-drilled bore, and cam gear phasing trim.',
                'Mengubah bentuk lengkungan fisik noken as 3D (hukum tanjakan ramp), mekanisme pelatuk/follower, ukuran D_base, lift cam, lebar lobe, lubang as hollow, dan trim gigi sentrik.'
              )}
              diagramId="regrind_vs_weldup"
              recommendedTool={t(
                'Per-Shaft & Mechanic Blueprint tab + DXF/CSV + Caliper / Micrometer + Copy-Cam Grinder.',
                'Tab Per-Shaft & Mechanic Blueprint + file DXF/CSV + Jangka Sorong / Mikrometer + Mesin Copy-Cam.'
              )}
              howToUse={t(
                'Select the follower matching your cylinder head (Rocker Arm, Finger Follower, or Bucket Flat Tappet) for undercut-free synthesis, then verify hollow wall thickness.',
                'Pilih Follower sesuai head mesin (Rocker Arm, Finger Follower, atau Bucket Flat Tappet) agar sintesa profil bebas undercut, lalu cek tebal dinding as hollow.'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Turunkan Base Circle Diameter hanya sebatas angka aman agar tidak muncul peringatan CRITICAL Undercut.',
                      'Buka tab Per-Shaft & Mechanic Blueprint untuk cek apakah butuh Papas saja (Base Circle Drop) atau Wajib Las (Weld-Up).',
                      'Gunakan Cam Gear Phasing Trim (-12..+12 degCam) untuk simulasi geser gigi sentrik tanpa memapas ulang cam.',
                    ]
                  : [
                      'Reduce Base Circle Diameter only within safe limits so CRITICAL Undercut warnings do not trigger.',
                      'Check Per-Shaft & Mechanic Blueprint tab to confirm Regrind (Base Circle Drop) vs Hardface Weld-Up.',
                      'Use Cam Gear Phasing Trim (-12..+12 degCam) to simulate adjustable cam sprocket timing without regrinding.',
                    ]
              }
              fallbackSingleTool={t(
                'Manual shop rule: grind base circle evenly concentric first, then finish nose apex H_total = new D_base + Cam Lift.',
                'Di bengkel manual: turunkan base circle lebih dulu secara bulat merata, baru rapikan puncak hidung H_total = D_base_baru + Cam Lift.'
              )}
              sourceCitation="Norton Cam Design Handbook Eq. 8.21-8.35 & Shigley Eq. 3-37"
            />
            <ResetButton
              label="Reset"
              title={t('Reset Profile & Geometry to baseline preset', 'Reset Profil & Geometri ke preset baseline')}
              onClick={() => resetCamshaftParams('geometry')}
            />
          </div>
        }
      >
        <div className="space-y-2.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-2xs text-[#A1A1AA]">{t('Cam Motion Law', 'Hukum Gerak Cam')}</span>
              <MetrologyTooltipButton
                title={t(
                  'Lobe Motion Law (Cam Motion Law & Automotive 2-4-5-6-7 Poly)',
                  'Hukum Gerak Lobe (Cam Motion Law & Automotive 2-4-5-6-7 Poly)'
                )}
                summary={t(
                  'Defines acceleration curve and nose apex smoothness. Automotive Rise-Return (2-4-5-6-7 Poly) preserves smooth negative apex deceleration without a flat plateau (a_nose = 0) like pure 4-5-6-7.',
                  'Menentukan kurva akselerasi dan kehalusan ujung hidung noken as. Automotive Rise-Return (2-4-5-6-7 Poly) menjaga perlambatan negatif halus di puncak tanpa plateau datar (a_nose = 0) seperti 4-5-6-7 murni.'
                )}
                diagramId="automotive_poly_nose"
                recommendedTool={t(
                  'Velocity / Accel / Jerk plots in CraftLab + Mechanic Blueprint tab + CNC / Copy-Cam Grinder.',
                  'Grafik Velocity / Accel / Jerk di CraftLab + tab Mechanic Blueprint + Mesin Copy-Cam CNC / Gerinda Cam.'
                )}
                howToUse={t(
                  'Choose Automotive Rise-Return (2-4-5-6-7) for street-to-race automotive builds because target nose radius R_nose is directly controllable; use Custom Spline to enter dial-measured lift points.',
                  'Pilih Automotive Rise-Return (2-4-5-6-7) untuk mesin bensin/diesel otomotif harian hingga balap karena radius nose R_nose bisa diatur langsung; pakai Custom Spline bila ingin input hasil dial 4 titik sendiri.'
                )}
                implementationSteps={
                  language === 'id'
                    ? [
                        'Bandingkan bentuk akselerasi puncak di tab Velocity / Accel / Jerk antara 4-5-6-7 Poly dan Automotive Rise-Return.',
                        'Jika memakai Custom Monotone Hermite Spline, edit titik di tab Custom Spline Editor agar tetap halus tanpa lonjakan jerk.',
                        'Verifikasi indikator Undercut dan Pressure Angle setelah memilih motion law.',
                      ]
                    : [
                        'Compare apex acceleration between 4-5-6-7 Poly and Automotive Rise-Return in Velocity / Accel / Jerk tab.',
                        'When using Custom Monotone Hermite Spline, tune control points in Custom Spline Editor so jerk stays smooth.',
                        'Verify Undercut and Pressure Angle indicators after changing the motion law.',
                      ]
                }
                fallbackSingleTool={t(
                  'When copy-grinding manually: avoid overly flat or razor-sharp nose tips; follow the smooth Automotive 2-4-5-6-7 contour.',
                  'Saat memapas manual dengan master copy-cam: hindari bagian ujung hidung yang terlalu datar (tumpul) atau lancip; ikuti kehalusan kurva Automotive 2-4-5-6-7.'
                )}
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
              <span className="text-2xs text-[#A1A1AA]">{t('Follower Architecture', 'Arsitektur Follower')}</span>
              <MetrologyTooltipButton
                title={t(
                  'Follower Architecture (Direct Bucket, Roller, Finger & Rocker Arm)',
                  'Arsitektur Follower (Direct Bucket, Roller, Finger & Rocker Arm)'
                )}
                summary={t(
                  'Selects the cylinder head valve actuation linkage. Direct Flat/Mushroom Tappets lock effective ratio at 1.00:1, while Finger Followers and Rocker Arms permit pressure angles up to <= 35 deg (vs <= 30 deg for translating tappets).',
                  'Memilih mekanisme penggerak klep di kepala silinder. Flat/Mushroom Tappet penggerak langsung otomatis mengunci rasio efektif di 1.00:1, sedangkan Finger Follower dan Rocker Arm memperbolehkan sudut tekan hingga <= 35 deg (vs <= 30 deg pada tappet geser).'
                )}
                diagramId="eccentric_oscillating_follower"
                recommendedTool={t(
                  'Caliper / Vernier scale to measure roller radius, bucket face diameter, and rocker lever lengths.',
                  'Jangka Sorong / Penggaris Vernier untuk mengukur radius roller, diameter wajah bucket, serta panjang lengan rocker.'
                )}
                howToUse={t(
                  'Match your cylinder head valvetrain type so pressure angle, minimum curvature radius, and spring loads compute accurately.',
                  'Sesuaikan dengan konstruksi kepala silinder mesin Anda agar perhitungan sudut tekan, radius kelengkungan minimum, dan gaya pegas dihitung dengan benar.'
                )}
                implementationSteps={
                  language === 'id'
                    ? [
                        'Mesin DOHC direct bucket (contoh CBR/Satria/2JZ shim-bucket): pilih Flat atau Mushroom Tappet agar Eff Ratio tepat 1.00:1.',
                        'Mesin DOHC RRA modern atau V4/sportbike berpelatuk jari: pilih DOHC Roller Finger Follower.',
                        'Mesin SOHC skuter/bebek atau OHV pushrod: pilih Pivot Rocker Arm lalu ukur rasio L_v / L_c.',
                      ]
                    : [
                        'DOHC direct bucket heads (e.g., 2JZ / Satria shim-over-bucket): select Flat or Mushroom Tappet so Eff Ratio locks at 1.00:1.',
                        'Modern RRA DOHC / V4 finger heads: choose DOHC Roller Finger Follower.',
                        'SOHC scooter/underbone or OHV pushrod heads: choose Pivot Rocker Arm and measure L_v / L_c.',
                      ]
                }
                fallbackSingleTool={t(
                  'Inspect head contact type physically: direct cam-on-bucket pad vs roller-tipped follower arm.',
                  'Cek fisik bentuk kontak di head: apakah noken as langsung menekan koin/bucket rata atau mendorong pelatuk ber bearing roller.'
                )}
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
                title={t('Nose Curvature Target Radius (R_nose)', 'Target Radius Kelengkungan Hidung (Nose Curvature)')}
                summary={t(
                  'Sets the minimum curvature radius at the lobe apex (mm). Under Automotive Rise-Return, this governs c2 so the nose stays smooth without excessive Hertzian stress or undercut.',
                  'Menentukan kelengkungan minimum ujung hidung bubungan (mm). Pada hukum gerak Automotive Rise-Return, nilai ini mengendalikan koefisien c2 sehingga ujung hidung tetap mulus tanpa tegangan kontak berlebihan atau sudut runcing.'
                )}
                diagramId="automotive_poly_nose"
                recommendedTool={t(
                  'Radius Leaf Gauge set or 1:1 DXF contour template.',
                  'Mal Radius Gauge (Radius Leaf Gauge) atau perbandingan kontur DXF 1:1 di bengkel.'
                )}
                howToUse={t(
                  'Keep R_nose >= 2.0 mm on roller/finger followers or >= 3.0 mm on flat tappets; lower values fatten duration area-under-curve at higher Hertz stress.',
                  'Pertahankan target R_nose >= 2.0 mm pada roller/finger atau >= 3.0 mm pada tappet rata; menurunkan nilainya membuat durasi penuh lebih gemuk namun menaikkan Hertz Stress dan risiko cusp undercut.'
                )}
                implementationSteps={
                  language === 'id'
                    ? [
                        'Aktifkan Automotive Rise-Return (2-4-5-6-7 Poly) agar slider Nose Curvature Target langsung membentuk radius apex.',
                        'Periksa indikator Min R dan status SHARP NOSE / CONCAVE UNDERCUT di tab Health sebelum menggerinda.',
                        'Cocokkan profil ujung hidung terhadap Radius Gauge atau cetak mal DXF skala 1:1.',
                      ]
                    : [
                        'Enable Automotive Rise-Return (2-4-5-6-7 Poly) so Nose Curvature Target shapes apex curvature directly.',
                        'Check Min R and SHARP NOSE / CONCAVE UNDERCUT warnings in the Health banner before grinding.',
                        'Match nose contour against Radius Gauges or a 1:1 printed DXF template.',
                      ]
                }
                fallbackSingleTool={t(
                  'Without a radius gauge: measure nose width by caliper and compare to a printed 1:1 DXF template.',
                  'Jika belum punya Radius Gauge: ukur lebar hidung memakai jangka sorong dan bandingkan terhadap mal cetak DXF 1:1.'
                )}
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
                title={t('Asymmetric Closing / Opening Flank Ratio', 'Rasio Sisi Tutup / Buka Asimetris (Closing Ratio)')}
                summary={t(
                  'Controls closing-to-opening ramp duration ratio (0.75x - 1.35x). Values > 1.00x open quickly for airflow and close gently to minimize valve seat bounce.',
                  'Mengatur perbandingan durasi lereng penutupan terhadap pembukaan (0.75x - 1.35x). Angka > 1.00x membuat katup membuka cepat demi tarikan napas dan menutup lebih landai agar mengurangi pantulan dudukan klep.'
                )}
                diagramId="asymmetric_flank_ratio"
                recommendedTool={t(
                  '0.01 mm Dial Gauge + Degree Wheel to check opening vs closing flank asymmetry.',
                  'Dial Gauge 0.01 mm + Busur Derajat untuk membaca perbedaan simetri di sisi naik vs sisi turun.'
                )}
                howToUse={t(
                  'Use 1.00x for symmetric profiles, or 1.04x - 1.15x on high-RPM engines to soften valve seating without losing early flow area.',
                  'Gunakan 1.00x untuk profil simetris standar, atau naikkan ke 1.04x - 1.15x pada mesin RPM tinggi agar pendaratan klep di sitting lebih lembut tanpa mengorbankan luas bukaan awal.'
                )}
                implementationSteps={
                  language === 'id'
                    ? [
                        'Uji perubahan rasio lalu lihat perubahan bentuk kontur lobe pada tab Cam Lift & Pressure Angle dan Mechanic Blueprint.',
                        'Pastikan puncak akselerasi di sisi opening (Velocity / Accel) tidak menimbulkan valve float atau lonjakan tekanan kontak Hertz.',
                        'Saat dial fisik di mesin, cek sudut buka dan tutup terhadap nilai asymetris pada Timing Card.',
                      ]
                    : [
                        'Adjust the ratio and inspect the lobe contour in Cam Lift & Pressure Angle and Mechanic Blueprint tabs.',
                        'Ensure opening-flank peak acceleration in Velocity / Accel does not trigger valve float or high Hertz contact stress.',
                        'During physical degreeing, verify asymmetric opening and closing angles against the Timing Card.',
                      ]
                }
                fallbackSingleTool={t(
                  'On a conventional copy-cam grinder: follow the DXF/CSV master rather than hand-blending asymmetric ramps.',
                  'Jika pakai gerinda copy-cam konvensional: ikuti garis mal DXF/CSV karena papas manual berisiko membuat simetri kiri-kanan tidak konsisten.'
                )}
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
                  title={t('Follower Eccentricity / Offset (e)', 'Eksentrisitas / Offset Follower (e)')}
                  summary={t(
                    'Shifts the tappet/roller centerline laterally relative to cam bore center. Correct offset polarity lowers opening-side pressure angle (phi) and distributes pad wear.',
                    'Menggeser sumbu tappet/roller secara menyamping relatif terhadap pusat poros cam. Offset positif pada arah putaran yang tepat membantu menurunkan sudut tekan (phi) sisi buka dan meratakan keausan.'
                  )}
                  diagramId="eccentric_oscillating_follower"
                  recommendedTool={t(
                    'Caliper / Depth Micrometer to measure tappet axis offset from cam centerline.',
                    'Jangka Sorong / Depth Micrometer untuk mengukur jarak geser titik sumbu tappet dari as noken as.'
                  )}
                  howToUse={t(
                    'Enter 0 mm for inline follower bores; enter head blueprint offset when lifter bore or rocker pivot sits laterally off-center.',
                    'Isi 0 mm bila sumbu follower segaris langsung di atas sumbu noken as; isi nilai sesuai gambar kepala silinder bila posisi bor tappet atau pivot rocker memang bergeser menyamping.'
                  )}
                  implementationSteps={
                    language === 'id'
                      ? [
                          'Ukur jarak menyamping antara garis tengah batang klep/bore lifter terhadap garis tengah bearing camshaft.',
                          'Pastikan tanda +/- offset memperkecil Max Pressure Angle pada sisi pembukaan bukaan tinggi.',
                          'Jaga |e| tidak melebihi batas Prime Circle agar tidak timbul lonjakan kelengkungan pitch.',
                        ]
                      : [
                          'Measure lateral offset between lifter/valve centerline and cam journal centerline.',
                          'Confirm offset polarity reduces Max Pressure Angle during high-velocity opening.',
                          'Keep |e| well within Prime Circle bounds to avoid pitch-curve curvature spikes.',
                        ]
                  }
                  fallbackSingleTool={t(
                    'Use a square ruler or depth caliper from the machined cam cap datum to the tappet bore centerline.',
                    'Gunakan mistar siku atau jangka sorong kedalaman dari bidang datar dudukan cam cap ke sumbu batang tappet.'
                  )}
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
              summary={t(
                'Calculates safe RPM before valve float, remaining spring coil bind clearance, Hertzian contact wear stress, EHL oil film thickness, and fuel knock limits.',
                'Menghitung batas RPM aman sebelum klep mengambang (Valve Float), sisa jarak ulir per klep (Coil Bind), keausan permukaan Hertz, ketebalan film oli EHL, dan anti-knocking BBM.'
              )}
              diagramId="ptv_clay_coilbind"
              recommendedTool={t(
                'Valve Spring Force Tester (N) + 0.1 g digital scale (valve/retainer mass) + Feeler Gauge.',
                'Valve Spring Tester (pengukur gaya N) + Timbangan digital 0.1 g (berat klep/retainer) + Feeler Gauge.'
              )}
              howToUse={t(
                'Enter target Shift/Redline RPM, valve spring seat force, spring rate, and cam material. Keep predicted Valve Float RPM at least 10% above target RPM.',
                'Masukkan target Shift/Redline RPM, gaya duduk per klep, kekakuan per (Rate), dan bahan cam. Jaga agar predicted Valve Float RPM minimal 10% di atas target RPM.'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Timbang klep + retainer + kuku + ~1/3 massa per untuk mengisi Effective Valvetrain Mass (atau ringankan dengan retainer titanium).',
                      'Saat uji fisik di head, tekan klep penuh ke Peak Lift dan pastikan celah ulir per klep >= 1.2 mm (tidak Coil Bind).',
                      'Gunakan oli dengan kadar ZDDP sesuai anjuran (>= 1200 ppm untuk cam flat tappet / las baru) saat break-in awal.',
                    ]
                  : [
                      'Weigh valve + retainer + keepers + ~1/3 spring mass for Effective Valvetrain Mass (or lighten with titanium retainers).',
                      'On the cylinder head, compress the valve to Peak Lift and verify coil-to-coil gap >= 1.2 mm (no Coil Bind).',
                      'Run oil with adequate ZDDP anti-wear additive (>= 1200 ppm for flat-tappet / newly welded cams) during initial break-in.',
                    ]
              }
              fallbackSingleTool={t(
                'Without a spring force tester, stay within OEM spring RPM limits or soften peak acceleration (4-5-6-7 Poly).',
                'Jika belum punya alat tes tekanan per, jangan dorong RPM melewati preset per OEM atau kurangi akselerasi puncak cam (4-5-6-7 Poly).'
              )}
              sourceCitation="Blair SAE R-186 (Ch. 8), Dowson-Higginson EHL & SAE ZDDP Tribology"
            />
            <ResetButton
              label="Reset"
              title={t('Reset Spring, Metallurgy & Fuel to baseline preset', 'Reset Spring, Metallurgy & Fuel ke preset baseline')}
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
            min={isImp ? Math.ceil(150 * forceScale) : 150}
            max={isImp ? Math.floor(1800 * forceScale) : 1800}
            step={isImp ? 5 : 20}
            onChange={(v) => updateCamshaftParam('springSeatForceN', v / forceScale)}
          />
          <NumberInputRow
            id="cam-spring-rate"
            label="Valve Spring Rate"
            value={Number((camshaftParams.springRateNPerMm * (forceScale / lenScale)).toFixed(1))}
            defaultValue={Number((activePreset.params.springRateNPerMm * (forceScale / lenScale)).toFixed(1))}
            unit={isImp ? 'lb/in' : 'N/mm'}
            min={isImp ? Math.ceil(15 * (forceScale / lenScale)) : 15}
            max={isImp ? Math.floor(160 * (forceScale / lenScale)) : 160}
            step={1}
            onChange={(v) => updateCamshaftParam('springRateNPerMm', v / (forceScale / lenScale))}
          />
          <NumberInputRow
            id="cam-eq-mass"
            label="Effective Valvetrain Mass"
            value={Number((camshaftParams.effectiveValvetrainMassG * massScale).toFixed(2))}
            defaultValue={Number((activePreset.params.effectiveValvetrainMassG * massScale).toFixed(2))}
            unit={massUnit}
            min={isImp ? Math.ceil(18 * massScale * 10) / 10 : 18}
            max={isImp ? Math.floor(260 * massScale * 10) / 10 : 260}
            step={isImp ? 0.1 : 2}
            onChange={(v) => updateCamshaftParam('effectiveValvetrainMassG', v / massScale)}
          />
          <NumberInputRow
            id="cam-installed-height"
            label="Spring Installed Height"
            labelExtra={
              <MetrologyTooltipButton
                title={t(
                  'Valve Spring Height Geometry (Free, Installed, Open & Solid Height)',
                  'Geometri Tinggi Pegas Katup (Free, Installed, Open & Solid Height)'
                )}
                summary={t(
                  'Computes open spring height (Open H = Installed Height - Peak Valve Lift) and coil clearance before bind (Bind Clr = Open H - Solid Height). Clearance must be >= 1.5 mm (warning < 1.5 mm, critical < 1.0 mm).',
                  'Menghitung tinggi terbuka aktual (Open H = Installed Height - Peak Valve Lift) dan sisa jarak aman antar ulir sebelum mentok (Bind Clr = Open H - Solid Height). Sisa jarak wajib >= 1.5 mm (peringatan) dan kritis bila < 1.0 mm.'
                )}
                diagramId="spring_heights_coilbind"
                recommendedTool={t(
                  'Valve Spring Height Micrometer + Caliper / Vise Solid Height check + Feeler Gauge.',
                  'Valve Spring Micrometer (alat ukur tinggi terpasang per) + Jangka Sorong / Ragum uji Solid Height + Feeler Gauge.'
                )}
                howToUse={t(
                  'Measure free spring length, compress coils solid in a vise to measure Solid Height, and measure seat-to-retainer distance installed on the head (Installed Height).',
                  'Ukur panjang bebas per (Free Length), tekan per di ragum sampai semua ulir rapat tanpa celah untuk mendapat Solid Height, lalu ukur jarak dudukan bawah ke retainer saat klep terpasang di head (Installed Height).'
                )}
                implementationSteps={
                  language === 'id'
                    ? [
                        'Pastikan Spring Free Length >= Installed Height agar ada preload duduk katup.',
                        'Pasang per + retainer di head tanpa pelatuk lalu ukur Installed Height.',
                        'Cek kolom Open H dan Bind Clr: bila Bind Clr < 1.5 mm, ganti retainer yang lebih tinggi, papas dudukan per, atau ganti tipe per progresif/racing.',
                      ]
                    : [
                        'Ensure Spring Free Length >= Installed Height for proper valve seating preload.',
                        'Install spring + retainer in the head without rocker/cam to measure Installed Height.',
                        'Verify Open H and Bind Clr: if Bind Clr < 1.5 mm, fit +offset retainers, machine spring pockets, or change spring specs.',
                      ]
                }
                fallbackSingleTool={t(
                  'Use depth caliper from bottom spring pocket seat to retainer underside, plus a 1.2 - 1.5 mm feeler gauge between coils at full lift.',
                  'Gunakan Jangka Sorong kedalaman dari bibir duduk bawah ke bawah retainer di head, serta Feeler Gauge 1.2 - 1.5 mm di antara ulir saat klep ditekan penuh.'
                )}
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

          <NumberInputRow
            id="cam-spring-wire-dia"
            label={t('Spring Wire Diameter', 'Diameter Kawat Per')}
            labelExtra={
              <MetrologyTooltipButton
                title={t(
                  'Valve Spring Wire, Mean Coil Diameter & Active Coils',
                  'Diameter Kawat, Diameter Koil Tengah & Jumlah Ulir Aktif Per Klep'
                )}
                summary={t(
                  'Controls the 3D helical spring wire thickness, coil outer diameter, active coil count, and Shigley longitudinal surge natural frequency (Eq. 10-37).',
                  'Mengatur ketebalan kawat ulir per 3D, diameter koil koaksial, jumlah lilitan aktif, serta frekuensi alami gelombang kejut pegas Shigley (Persamaan 10-37).'
                )}
                diagramId="spring_heights_coilbind"
                recommendedTool={t(
                  'Digital Micrometer (wire gauge) + Inside/Outside Caliper + Active Coil visual count.',
                  'Mikrometer Digital (ketebalan kawat) + Jangka Sorong (diameter koil) + hitung langsung jumlah lilitan aktif.'
                )}
                howToUse={t(
                  'Measure bare coil wire thickness, mean coil diameter (OD - d), and count working coils excluding closed flat top/bottom end turns.',
                  'Ukur diameter batang kawat per, rata-rata diameter koil (OD - d), lalu hitung ulir yang bebas bergerak di luar ulir ujung duduk datar.'
                )}
                implementationSteps={
                  language === 'id'
                    ? [
                        'Ukur tebal kawat (Wire Dia) dan diameter luar koil lalu kurangi 1x tebal kawat untuk Mean Coil Dia.',
                        'Hitung lilitan aktif (total lilitan dikurangi sekitar 1.5 - 2 ulir ujung mati) dan masukkan ke Active Coil Turns.',
                        'Pantau Natural Freq dan Order harmonik: pertahankan order >= 6x frekuensi cam agar bebas resonansi coil surge.',
                      ]
                    : [
                        'Measure coil wire thickness and outside diameter (subtract one wire thickness for Mean Coil Dia).',
                        'Count working coils (total coils minus ~1.5 - 2 dead end turns) into Active Coil Turns.',
                        'Keep surge harmonic order >= 6x cam fundamental frequency to prevent resonant coil surge.',
                      ]
                }
                fallbackSingleTool={t(
                  'Vernier caliper jaw on a center coil for wire thickness and OD.',
                  'Jangka sorong di bagian ulir tengah untuk mengukur tebal kawat dan diameter luar koil.'
                )}
                sourceCitation="Budynas & Nisbett Shigley Eq. 10-18 & Eq. 10-37"
              />
            }
            value={toDispLen(
              camshaftParams.springWireDiameterMm ??
                Number((hgSpring.springWireRadiusMm * 2).toFixed(2))
            )}
            defaultValue={toDispLen(
              activePreset.params.springWireDiameterMm ??
                Number((baselineHgSpring.springWireRadiusMm * 2).toFixed(2))
            )}
            unit={lenUnit}
            min={toDispLen(1.0)}
            max={toDispLen(7.0)}
            step={isImp ? 0.004 : 0.1}
            onChange={(v) => updateCamshaftParam('springWireDiameterMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-spring-coil-dia"
            label={t('Spring Mean Coil Dia', 'Diameter Koil Tengah')}
            value={toDispLen(
              camshaftParams.springMeanCoilDiaMm ??
                Number((hgSpring.springCoilRadiusMm * 2).toFixed(1))
            )}
            defaultValue={toDispLen(
              activePreset.params.springMeanCoilDiaMm ??
                Number((baselineHgSpring.springCoilRadiusMm * 2).toFixed(1))
            )}
            unit={lenUnit}
            min={toDispLen(6.0)}
            max={toDispLen(45.0)}
            step={isImp ? 0.02 : 0.5}
            onChange={(v) => updateCamshaftParam('springMeanCoilDiaMm', fromDispLen(v))}
          />
          <NumberInputRow
            id="cam-spring-active-coils"
            label={t('Active Coil Turns', 'Jumlah Ulir Aktif')}
            value={Number(
              (camshaftParams.springActiveCoils ?? hgSpring.springActiveCoils).toFixed(2)
            )}
            defaultValue={Number(
              (activePreset.params.springActiveCoils ?? baselineHgSpring.springActiveCoils).toFixed(2)
            )}
            unit={t('turns', 'ulir')}
            min={2.5}
            max={12}
            step={0.25}
            onChange={(v) => updateCamshaftParam('springActiveCoils', v)}
          />
          <div className="bg-[#0D0D0D] border border-[#292929] px-2 py-1.5 rounded-[2px] text-2xs font-mono-num text-[#CBD5E1] flex flex-wrap justify-between gap-1">
            <span>
              {t('Surge', 'Lonjakan')}: {dyn.springSurgeNaturalHz} Hz ({dyn.springSurgeHarmonicOrder}x)
            </span>
            <span
              className={
                dyn.springSurgeMassSource === 'wire_geometry'
                  ? 'text-[#28C78A]'
                  : 'text-[#A1A1AA]'
              }
            >
              {dyn.springSurgeMassSource === 'wire_geometry'
                ? t('Exact Wire Mass', 'Massa Kawat Aktual')
                : t('Estimated Mass', 'Massa Estimasi')}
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

  const renderQuickJumpGrid = (
    scrollRef: React.RefObject<HTMLDivElement | null>,
    navAriaLabel: string
  ) => (
    <div className="grid grid-cols-4 gap-1" role="navigation" aria-label={navAriaLabel}>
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
            const container = scrollRef.current;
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
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 lg:h-full lg:overflow-hidden">
      <h1 className="sr-only">
        {t('Camshaft Designer & Valvetrain Engineering', 'Desainer Camshaft & Rekayasa Valvetrain')} (
        {camshaftParams.presetId === 'custom_measured'
          ? t('Custom Workshop Measured', 'Custom Ukur Bengkel')
          : activePreset.label}
        )
      </h1>

      {/* Compact Contextual Upper Action Bar */}
      <div
        ref={actionBarRef}
        className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 md:px-3 py-1 flex items-center justify-between gap-2 relative z-30"
      >
        {/* Active Engine Preset Summary (Desktop & Mobile) */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 text-caption">
          <span className="text-[#A1A1AA] truncate">
            {camshaftParams.presetId === 'custom_measured'
              ? t('Custom Workshop Measured', 'Custom Ukur Bengkel')
              : activePreset.label}
          </span>
          <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded-[2px] border border-[#292929] bg-[#141414] text-2xs font-mono-num text-[#CBD5E1] shrink-0">
            {getCylinderCountForConfig(camshaftParams.engineConfig)}C · {camshaftParams.valvetrainArch.toUpperCase()} · {assembly.totalCamshaftCount}x Cam
          </span>
        </div>

        {/* Action Cluster: Mobile/Tablet Settings + Mobile Menu (with Sync to Piston ICE) / Desktop Actions */}
        <div className="flex items-center justify-end gap-1.5 shrink-0">
          {/* Center/Quick Settings Toggle on Mobile & Tablet (< lg) - zero-refresh live inspector */}
          <button
            type="button"
            data-testid="camshaft-mobile-settings-trigger"
            onClick={() => {
              if (!mobileSheetExpanded && typeof window !== 'undefined' && window.scrollY > 0) {
                window.scrollTo({ top: 0 });
              }
              setMobileSheetExpanded((v) => !v);
            }}
            aria-expanded={mobileSheetExpanded}
            aria-controls="camshaft-mobile-settings-panel"
            className={`lg:hidden cursor-pointer min-h-[30px] md:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 text-2xs sm:text-caption font-semibold rounded-[2px] border transition-colors whitespace-nowrap ${
              mobileSheetExpanded
                ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                : 'border-[#292929] bg-[#141414] text-[#E5E7EB] hover:border-[#00D9FF]/60 hover:text-[#00D9FF]'
            }`}
          >
            <Sliders className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span>{t('Settings', 'Setting')}</span>
          </button>

          {/* Desktop Primary + Secondary Actions */}
          <div className="hidden md:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                syncPistonEngineFromCamshaft();
                setRoute('piston_studio');
              }}
              className="cursor-pointer min-h-[28px] inline-flex items-center justify-center gap-1.5 px-2.5 text-caption font-semibold rounded-[2px] border border-[#28C78A]/70 bg-[#28C78A]/15 text-[#28C78A] hover:bg-[#28C78A]/25 whitespace-nowrap transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('Sync to Piston ICE', 'Sinkron ke Piston ICE')}</span>
            </button>
            <span className="h-4 w-px bg-[#292929]" aria-hidden="true" />
            <button
              type="button"
              onClick={handlePrintJobSheet}
              className="cursor-pointer min-h-[28px] inline-flex items-center justify-center gap-1 px-2.5 text-caption font-medium rounded-[2px] border border-[#F2B84B]/60 bg-[#F2B84B]/10 text-[#F2B84B] hover:bg-[#F2B84B]/20 whitespace-nowrap transition-colors"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('Print Job Sheet', 'Cetak Job Sheet')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMetrologyGuide(true)}
              className="cursor-pointer min-h-[28px] inline-flex items-center justify-center gap-1 px-2.5 text-caption font-medium rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/10 text-[#00D9FF] hover:bg-[#00D9FF]/20 whitespace-nowrap transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('Tools & Metrology Guide', 'Panduan Alat & Ukur')}</span>
            </button>
          </div>

          {/* Mobile Compact Actions Menu (contains Sync to Piston ICE + Print Job Sheet + Tools Guide) */}
          <div className="relative md:hidden shrink-0">
            <button
              ref={actionsTriggerRef}
              type="button"
              data-testid="camshaft-actions-menu-trigger"
              aria-haspopup="menu"
              aria-expanded={actionsMenuOpen}
              aria-label={t('Camshaft Studio Actions', 'Menu Aksi Studio Camshaft')}
              onClick={() => setActionsMenuOpen((v) => !v)}
              className={`min-h-[30px] inline-flex items-center gap-1 px-2 text-2xs font-medium rounded-[2px] border transition-colors whitespace-nowrap ${
                actionsMenuOpen
                  ? 'border-[#00D9FF] bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#141414] text-[#E5E7EB] hover:border-[#00D9FF]/60 hover:text-[#00D9FF]'
              }`}
            >
              <MoreHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('Menu', 'Menu')}</span>
              <ChevronDown
                className={`w-3 h-3 shrink-0 transition-transform ${
                  actionsMenuOpen ? 'rotate-180 text-[#00D9FF]' : 'text-[#A1A1AA]'
                }`}
                aria-hidden="true"
              />
            </button>
            {actionsMenuOpen &&
              actionsMenuPos &&
              (typeof document !== 'undefined'
                ? createPortal(
                    <div
                      ref={actionsPopoverRef}
                      role="menu"
                      aria-label={t('Camshaft Studio Actions', 'Menu Aksi Studio Camshaft')}
                      style={{
                        position: 'fixed',
                        top: actionsMenuPos.top,
                        right: actionsMenuPos.right,
                      }}
                      className="w-56 bg-[#111111] border border-[#00D9FF]/50 rounded-[3px] shadow-2xl py-1 z-[90]"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          syncPistonEngineFromCamshaft();
                          setRoute('piston_studio');
                        }}
                        className="w-full min-h-[38px] px-3 py-1.5 flex items-center gap-2 text-left text-xs font-semibold text-[#28C78A] hover:bg-[#171717] transition-colors"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('Sync to Piston ICE', 'Sinkron ke Piston ICE')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          handlePrintJobSheet();
                        }}
                        className="w-full min-h-[38px] px-3 py-1.5 flex items-center gap-2 text-left text-xs text-[#F2B84B] hover:bg-[#171717] transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('Print Job Sheet', 'Cetak Job Sheet')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          setShowMetrologyGuide(true);
                        }}
                        className="w-full min-h-[38px] px-3 py-1.5 flex items-center gap-2 text-left text-xs text-[#00D9FF] hover:bg-[#171717] transition-colors"
                      >
                        <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('Tools & Metrology Guide', 'Panduan Alat & Ukur')}</span>
                      </button>
                    </div>,
                    document.body
                  )
                : null)}
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 lg:overflow-y-auto lg:overscroll-contain">
          <div className="w-full shrink-0">
            <Suspense
              fallback={
                <div className="h-[340px] sm:h-[420px] bg-[#0D0D0D] border-b border-[#292929] flex items-center justify-center text-xs text-[#A1A1AA]">
                  Loading 3D Camshaft CAD...
                </div>
              }
            >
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
            </Suspense>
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
                  summary={t(
                    'Real-time summary of net peak valve lift, nose velocity/deceleration (g), Valve Float & Surge RPM bounds, Hertz Contact / Min Radius, Dynamic CR / EHL oil film thickness, and Powerband RPM / Mach Index Z.',
                    'Ringkasan real-time hasil analisis noken as: Peak Valve Lift bersih, Kecepatan/Deselerasi hidung (g), batas RPM Valve Float & Surge, Hertz Contact/Radius Minimum, Dynamic CR/Film Oli EHL, dan Powerband RPM / Mach Index Z.'
                  )}
                  diagramId="dial_degree_wheel"
                  recommendedTool={t(
                    'Caliper / Micrometer + Dial Gauge + Degree Wheel + PTV Modeling Clay.',
                    'Jangka Sorong / Mikrometer + Dial Gauge + Busur Derajat + Plastisin PTV.'
                  )}
                  howToUse={t(
                    'Use these KPIs to verify balance: keep Mach Z <= 0.62 (avoids intake port choking), Float RPM well above Redline, and Dynamic CR safe for fuel octane.',
                    'Gunakan kartu ini untuk menilai apakah desain sudah seimbang: jaga Mach Z <= 0.62 (supaya klep tidak mencekik napas), Valve Float RPM di atas Redline, dan Dynamic CR aman sesuai oktan BBM.'
                  )}
                  implementationSteps={
                    language === 'id'
                      ? [
                          'Cek Peak Valve Lift In/Ex: pastikan muat terhadap celah Coil Bind per klep & aman dari tabrakan piston (PTV).',
                          'Cek Mach Z: jika > 0.62 berarti diameter klep terlalu kecil untuk RPM target (naikkan lift atau perbesar klep).',
                          'Cek Film EHL & Hertz: pastikan tebal lapisan oli cukup agar permukaan lobe awet dan tidak cepat tergerus.',
                        ]
                      : [
                          'Check Peak Valve Lift In/Ex: confirm margin for spring coil bind and piston-to-valve (PTV) clearance.',
                          'Inspect Mach Z: > 0.62 indicates intake valve area chokes airflow at target RPM (increase lift or valve size).',
                          'Check EHL Film & Hertz stress: maintain sufficient oil film thickness so lobe wear stays controlled.',
                        ]
                  }
                  fallbackSingleTool={t(
                    'Home shop rule: keep Valve Float & Hertz green, and always physically clay-check PTV and spring coil clearance on the head.',
                    'Patokan bengkel rumahan: pastikan Valve Float hijau, Hertz hijau, dan selalu lakukan cek clay PTV + celah per manual di head.'
                  )}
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
                    summary={t(
                      'Computes valve separation RPM from 0.85 * F_spring force balance against negative inertia m_eq * |a_neg|, plus helical spring surge frequency (Shigley Eq. 10-37).',
                      'Menghitung batas RPM pemisahan katup berbasis keseimbangan gaya pegas 0.85 * F_spring terhadap gaya inersia negatif m_eq * |a_neg|, ditambah frekuensi gelombang kejut helikal per (Shigley Eq. 10-37).'
                    )}
                    diagramId="quasistatic_float_kinematics"
                    recommendedTool={t(
                      'Spring Force Tester + wire diameter caliper + 0.1 g scale (valve/retainer/locks).',
                      'Spring Tester + Jangka Sorong diameter kawat per + Timbangan digital 0.1 g (klep/retainer/kuku).'
                    )}
                    howToUse={t(
                      'Keep Quasi-Static Float >= 10% above Redline RPM and Surge Harmonic order >= 6.0x; this is a static force bound rather than a full dynamic ODE valve-bounce solve.',
                      'Pastikan angka Quasi-Static Float minimal 10% di atas target Redline RPM dan rasio Surge Harmonic >= 6.0x; angka ini merupakan estimasi batas gaya statis, bukan simulasi ODE pantulan klep penuh.'
                    )}
                    implementationSteps={
                      language === 'id'
                        ? [
                            'Ringankan komponen bergerak (klep/retainer/pengunci) atau naikkan Spring Seat Force untuk mendongkrak batas Float RPM.',
                            'Jika mesin balap memakai profil agresif dan berputar tinggi, konfirmasi langsung ketiadaan bounce via uji Spintron atau pegas ganda berdamper.',
                            'Periksa kurva akselerasi dan jerk penuh di tab grafik Velocity / Accel / Jerk.',
                          ]
                        : [
                            'Lighten reciprocating mass (valves/retainers/locks) or increase Spring Seat Force to raise Float RPM.',
                            'For high-RPM aggressive race profiles, confirm zero bounce physically via Spintron or damped dual springs.',
                            'Inspect full-resolution acceleration and jerk plots under Velocity / Accel / Jerk.',
                          ]
                    }
                    fallbackSingleTool={t(
                      'Manual build rule: keep theoretical float bound >= 1.15x target RPM and avoid spring coil bind.',
                      'Patokan bengkel manual: pertahankan batas float teoritis >= 1.15x target RPM dan hindari spring coil bind.'
                    )}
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
            topContent={renderQuickJumpGrid(
              inspectorScrollRef,
              'Camshaft Inspector Quick Sections'
            )}
          >
            {inspectorContent}
          </StudioInspectorSidebar>
        ) : null}
      </div>
      {!isDesktop && (
        <MobileStudioSettingsDrawer
          id="camshaft-mobile-settings-panel"
          open={mobileSheetExpanded}
          title={t('Camshaft Settings', 'Setting Camshaft')}
          anchorRef={actionBarRef}
          scrollRef={mobileSettingsScrollRef}
          disableEscapeClose={actionsMenuOpen || showMetrologyGuide}
          onClose={() => setMobileSheetExpanded(false)}
          topContent={renderQuickJumpGrid(
            mobileSettingsScrollRef,
            'Mobile Camshaft Settings Quick Sections'
          )}
        >
          {inspectorContent}
        </MobileStudioSettingsDrawer>
      )}
      <CamshaftMetrologyGuideModal
        open={showMetrologyGuide}
        onClose={() => setShowMetrologyGuide(false)}
      />
    </div>
  );
}
