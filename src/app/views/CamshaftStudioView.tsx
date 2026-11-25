import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, HelpCircle, Sliders } from 'lucide-react';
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
import { evaluateCamshaftHealth } from '@/modules/camshaft/camValidation';
import { CAMSHAFT_PRESETS } from '@/modules/camshaft/presets';
import type {
  CamEngineConfigId,
  CamFollowerType,
  CamFuelTypeId,
  CamMaterialId,
  CamMotionLawId,
  CamOilGradeId,
  CamUnitSystem,
  CamValvetrainArch,
} from '@/modules/camshaft/types';
import { CamshaftViewport } from '@/three/viewport/CamshaftViewport';
import { CamshaftChartsPanel } from '@/components/charts/CamshaftChartsPanel';
import {
  CamshaftMetrologyGuideModal,
  CustomWorkshopMeasurementPanel,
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
} from '@/components/ui/CadPrimitives';

export function CamshaftStudioView() {
  const {
    camshaftParams,
    updateCamshaftParam,
    applyCamshaftPreset,
    resetCamshaftParams,
    setRoute,
  } = useAppStore();

  const [unitSystem, setUnitSystem] = useState<CamUnitSystem>('metric');
  const [manualCrankDeg, setManualCrankDeg] = useState(360);
  const [selectedShaftId, setSelectedShaftId] = useState<string>('all');
  const [sourceTab, setSourceTab] = useState<'preset' | 'custom_measure'>('preset');
  const [showMetrologyGuide, setShowMetrologyGuide] = useState(false);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const [showEquations, setShowEquations] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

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

  const analysis = useMemo(() => computeCamshaftAnalysis(camshaftParams), [camshaftParams]);
  const baselineAnalysis = useMemo(() => computeCamshaftAnalysis(activePreset.params), [activePreset]);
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
  const tc = analysis.timingCard;
  const dyn = analysis.dynamics;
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
      | 'exhaustValveDiaMm',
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
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#F5F5F5]">
              Camshaft Kinematic &amp; Dynamic Health
            </div>
            <div className="text-xs text-[#D4D4D4] mt-0.5">{health.headline}</div>
          </div>
          <ResetButton
            label="Reset"
            title="Reset camshaft parameters to preset baseline"
            onClick={resetCamshaftParams}
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-[11px]">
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

        <div className="text-[10px] text-[#8A8A8A] border-t border-[#292929]/70 pt-1.5">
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
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#EF4444]">
              Physics Danger Telemetry ({analysis.dangers.dangerCount} Danger / {analysis.dangers.warningCount} Warn)
            </div>
            <ul className="space-y-1.5">
              {analysis.dangers.flags.map((fl) => (
                <li
                  key={fl.id}
                  className={`p-1.5 rounded-[2px] border text-[10px] space-y-0.5 ${
                    fl.severity === 'danger'
                      ? 'border-[#EF4444]/70 bg-[#450A0A]/50 text-[#FECACA]'
                      : 'border-[#F2B84B]/60 bg-[#422006]/40 text-[#FDE68A]'
                  }`}
                >
                  <div className="font-semibold flex items-center justify-between gap-1">
                    <span>{fl.title}</span>
                    <span className="font-mono-num">{fl.measuredText}</span>
                  </div>
                  <div className="text-[#CBD5E1]">
                    Limit: {fl.limitText} | Ref: {fl.formulaRef}
                  </div>
                  <div className="text-[#93C5FD]">Fix: {fl.remedy}</div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(health.criticalCount > 0 || health.warningCount > 0) && (
          <ul className="space-y-1 pt-1 border-t border-[#292929]/70 text-[11px]">
            {health.systemChecks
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

        {health.coupledRecommendations.length > 0 && (
          <div className="pt-1.5 border-t border-[#292929]/70 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#00D9FF]">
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
                className="px-2 py-0.5 text-[10px] font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25 shrink-0"
              >
                Terapkan Semua
              </button>
            </div>
            <ul className="space-y-1">
              {health.coupledRecommendations.map((rec) => (
                <li
                  key={rec.id}
                  className="bg-[#0A1116] border border-[#00D9FF]/30 rounded-[2px] p-1.5 space-y-0.5 text-[11px]"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-medium text-[#F5F5F5]">{rec.actionText}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateCamshaftParam(
                          rec.targetKey as keyof typeof camshaftParams,
                          rec.suggestedValue as never
                        )
                      }
                      className="shrink-0 px-1.5 py-0.5 text-[10px] font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25"
                    >
                      Terapkan
                    </button>
                  </div>
                  <div className="text-[10px] text-[#8A8A8A]">{rec.journalReference}</div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 1. Target Engine, Preset / Custom Workshop Measurement & Multi-Cam Architecture */}
      <Panel
        title="Engine Configuration, Presets & Ukur Sendiri"
        subtitle={
          camshaftParams.presetId === 'custom_measured'
            ? 'Profil Custom Hasil Pengukuran Bengkel (ISO 13385-1 / ISO 3611 / ISO 463)'
            : activePreset.reference
        }
        action={<ProvenanceTag provenance="theoretical" compact />}
      >
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-1" role="tablist" aria-label="Sumber Profil Camshaft">
            <button
              type="button"
              role="tab"
              aria-selected={sourceTab === 'preset'}
              onClick={() => setSourceTab('preset')}
              className={`min-h-[30px] px-2 py-1 text-[11px] font-medium rounded-[2px] border ${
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
              className={`min-h-[30px] px-2 py-1 text-[11px] font-medium rounded-[2px] border ${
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
              <span className="block text-[10px] uppercase tracking-wider text-[#8A8A8A] mb-1">
                Drag Race / OEM Camshaft Preset
              </span>
              <CadDropdown
                ariaLabel="Camshaft Workshop Preset"
                prefix="Preset"
                value={camshaftParams.presetId === 'custom_measured' ? activePreset.id : camshaftParams.presetId}
                options={CAMSHAFT_PRESETS.map((p) => ({
                  value: p.id,
                  label: p.label,
                  shortLabel: p.shortLabel,
                }))}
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
              <span className="text-[10px] uppercase tracking-wider text-[#8A8A8A] truncate">
                Link Target Piston Engine
              </span>
              <span className="text-[10px] font-mono-num font-semibold text-[#00D9FF] whitespace-nowrap shrink-0">
                Total: {displacementCc.toFixed(1)} cc
              </span>
            </div>
            <CadDropdown
              ariaLabel="Target CraftLab Piston Engine"
              menuAlign="right"
              className="[&_[role='listbox']]:max-w-[300px]"
              value={camshaftParams.targetEnginePresetId}
              options={[
                ...CAM_TARGET_ENGINE_PROFILES.map((p) => ({
                  value: p.id,
                  label: p.label,
                  shortLabel: p.shortLabel,
                  badge: `${computeEngineDisplacementCc(p.boreMm, p.strokeMm, p.cylinderCount).toFixed(0)} cc`,
                })),
                {
                  value: 'custom_target_engine',
                  label: 'Custom Bore / Stroke / Bore-Up (Manual)',
                  shortLabel: 'Custom Bore-Up',
                  badge: `${displacementCc.toFixed(0)} cc`,
                },
              ]}
              onChange={(pid) => {
                applyCamshaftPreset(applyPistonPresetToCamParams(camshaftParams, pid));
              }}
            />
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] p-2 rounded-[2px] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B8B8B8]">
                Spec Mesin Target (Edit Bore-Up / Stroke-Up)
              </span>
              <span className="text-[10px] font-mono-num text-[#28C78A]">
                {displacementCc.toFixed(1)} cc ({camshaftParams.cylinderCount} Cyl)
              </span>
            </div>
            {activeTargetProfile && (
              <div className="text-[10px] text-[#8A8A8A] truncate">
                Ref: {activeTargetProfile.sourceReference}
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-0.5">
                <span className="block text-[10px] text-[#8A8A8A]">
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
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-[11px] font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-[10px] text-[#8A8A8A]">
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
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-[11px] font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-[10px] text-[#8A8A8A]">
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
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-[11px] font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-[10px] text-[#8A8A8A]">
                  Static CR (:1)
                </span>
                <input
                  id="target-cr"
                  type="number"
                  step={0.1}
                  min={7.0}
                  max={16.5}
                  value={Number(camshaftParams.staticCompressionRatio.toFixed(1))}
                  onChange={(e) =>
                    updateTargetSpecField(
                      'staticCompressionRatio',
                      Number(e.target.value),
                      7.0,
                      16.5
                    )
                  }
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-[11px] font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-[10px] text-[#8A8A8A]">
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
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-[11px] font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="block text-[10px] text-[#8A8A8A]">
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
                  className="w-full bg-[#141414] border border-[#292929] px-1.5 py-1 text-[11px] font-mono-num text-[#F5F5F5] rounded-[2px] focus:border-[#00D9FF] outline-none"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <span className="block text-[10px] text-[#8A8A8A] mb-1">Cylinder Architecture</span>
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
                  updateCamshaftParam('engineConfig', cfg);
                  updateCamshaftParam('cylinderCount', getCylinderCountForConfig(cfg));
                }}
              />
            </div>

            <div>
              <span className="block text-[10px] text-[#8A8A8A] mb-1">Valvetrain</span>
              <CadDropdown
                ariaLabel="Valvetrain Architecture"
                value={camshaftParams.valvetrainArch}
                options={[
                  { value: 'dohc' as CamValvetrainArch, label: 'DOHC (2-4 Cams)' },
                  { value: 'sohc' as CamValvetrainArch, label: 'SOHC (1-2 Cams)' },
                  { value: 'ohv' as CamValvetrainArch, label: 'OHV (1 Valley Cam)' },
                ]}
                onChange={(vt) => updateCamshaftParam('valvetrainArch', vt)}
              />
            </div>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] p-2 rounded-[2px] text-[10px] font-mono-num space-y-0.5">
            <div className="text-[#00D9FF]">
              Layout: {assembly.totalCamshaftCount}x Camshaft(s) | {assembly.totalLobeCount} Lobes
            </div>
            <div className="text-[#B8B8B8]">Firing: {assembly.firingOrder}</div>
          </div>
        </div>
      </Panel>

      {/* 2. Camshaft Timing Card (Explicit Crankshaft degCA vs Camshaft degCam) */}
      <Panel
        title="Cam Timing Card (Crank vs Cam Deg)"
        subtitle="4-Stroke Ratio 2:1 (720 CA = 360 Cam)"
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
            label="Running Valve Lash"
            value={toDispLen(camshaftParams.valveLashMm)}
            defaultValue={toDispLen(activePreset.params.valveLashMm)}
            unit={lenUnit}
            min={0}
            max={toDispLen(0.8)}
            step={isImp ? 0.002 : 0.02}
            onChange={(v) => updateCamshaftParam('valveLashMm', fromDispLen(v))}
          />
        </div>
      </Panel>

      {/* 3. Motion Law, Follower System & Shaft/Lobe Geometry */}
      <Panel
        title="Profile Motion Law, Follower & Geometry"
        subtitle="Conjugate Lobe Synthesis & Curvature Control"
      >
        <div className="space-y-2.5">
          <div>
            <span className="block text-[10px] text-[#8A8A8A] mb-1">Cam Motion Law</span>
            <CadDropdown
              ariaLabel="Cam Motion Law"
              value={camshaftParams.motionLaw}
              options={[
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
            <span className="block text-[10px] text-[#8A8A8A] mb-1">Follower Architecture</span>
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
          <div className="bg-[#0D0D0D] border border-[#292929] px-2 py-1.5 rounded-[2px] text-[10px] font-mono-num text-[#CBD5E1] flex flex-wrap justify-between gap-1">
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
        </div>
      </Panel>

      {/* 4. Drag-Race Valve Springs, Metallurgy, Oil ZDDP & Fuel Chemistry */}
      <Panel
        title="Spring Dynamics, Metallurgy & Fuel Chemistry"
        subtitle="Blair Float / Hertz Stress / Dowson-Higginson EHL"
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="cam-rpm"
            label="Target Shift / Redline RPM"
            value={camshaftParams.designRpm}
            defaultValue={activePreset.params.designRpm}
            unit="RPM"
            min={3500}
            max={15000}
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
            min={Number((25 * massScale).toFixed(1))}
            max={Number((260 * massScale).toFixed(1))}
            step={isImp ? 0.1 : 2}
            onChange={(v) => updateCamshaftParam('effectiveValvetrainMassG', v / massScale)}
          />
          <NumberInputRow
            id="cam-coil-bind"
            label="Spring Coil Bind Clearance"
            value={toDispLen(camshaftParams.springCoilBindClearanceMm)}
            defaultValue={toDispLen(activePreset.params.springCoilBindClearanceMm)}
            unit={lenUnit}
            min={toDispLen(0.4)}
            max={toDispLen(4.5)}
            step={isImp ? 0.01 : 0.1}
            onChange={(v) => updateCamshaftParam('springCoilBindClearanceMm', fromDispLen(v))}
          />

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <span className="block text-[10px] text-[#8A8A8A] mb-1">Cam Alloy</span>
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
              <span className="block text-[10px] text-[#8A8A8A] mb-1">Fuel Chemistry</span>
              <CadDropdown
                ariaLabel="Fuel Chemistry"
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
              <span className="block text-[10px] text-[#8A8A8A] mb-1">Motor Oil Grade</span>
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
    <div className="flex-1 flex flex-col min-h-0">
      {/* Header Bar with Metric / Imperial Unit Toggle & Cross-Link to Piston Studio */}
      <div className="bg-[#0D0D0D] border-b border-[#292929] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xs sm:text-sm font-semibold text-[#F5F5F5] truncate">
            Camshaft Designer &amp; Valvetrain Engineering (
            {camshaftParams.presetId === 'custom_measured'
              ? 'Custom Ukur Bengkel'
              : activePreset.label}
            )
          </h1>
          <p className="text-[11px] text-[#8A8A8A] truncate">
            Conjugate Profile Synthesis, Drag/Race Cam Cards, Hertz Contact &amp; Spring Float Solver
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <div
            role="group"
            aria-label="Engineering Unit System Toggle"
            className="inline-flex rounded-[2px] border border-[#292929] overflow-hidden"
          >
            <button
              type="button"
              onClick={() => setUnitSystem('metric')}
              aria-pressed={!isImp}
              className={`min-h-[28px] px-2.5 text-[11px] font-mono-num ${
                !isImp
                  ? 'bg-[#00D9FF] text-[#080808] font-semibold'
                  : 'bg-[#141414] text-[#D4D4D4]'
              }`}
            >
              Metric (mm / MPa)
            </button>
            <button
              type="button"
              onClick={() => setUnitSystem('imperial')}
              aria-pressed={isImp}
              className={`min-h-[28px] px-2.5 text-[11px] font-mono-num ${
                isImp
                  ? 'bg-[#FF9B45] text-[#080808] font-semibold'
                  : 'bg-[#141414] text-[#D4D4D4]'
              }`}
            >
              Imperial (in / ksi)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowMetrologyGuide(true)}
            className="min-h-[28px] inline-flex items-center gap-1 px-2.5 text-[11px] font-medium rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/10 text-[#00D9FF] hover:bg-[#00D9FF]/20"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Panduan Alat &amp; Ukur</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEquations(!showEquations)}
            className="min-h-[28px] px-2.5 text-[11px] rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]"
          >
            {showEquations ? 'Hide Equations' : 'Equations & Ref'}
          </button>

          <button
            type="button"
            onClick={() => setRoute('piston_studio')}
            className="min-h-[28px] px-2.5 text-[11px] rounded-[2px] border border-[#28C78A]/60 bg-[#28C78A]/10 text-[#28C78A] hover:bg-[#28C78A]/20"
          >
            Open Piston Studio
          </button>
        </div>
      </div>

      {showEquations && (
        <div className="bg-[#0A1014] border-b border-[#00D9FF]/30 px-3 py-2 text-[11px] space-y-1.5">
          <AlertBanner
            tone="info"
            title="Theoretical Equations, Assumptions & Experimental Separation"
            message="Analytical motion laws (Cycloidal, SHM, Modified Sine SCCA, 3-4-5 & 4-5-6-7 Polynomials, Monotone Hermite Spline), conjugate cam surfaces (Norton Eq. 8.21-8.35), Hertzian line contact stress, Dowson-Higginson isothermal EHL film, Heywood trapped DCR, Taylor Inlet Mach Index Z, and Blair Specific Time-Area (STA) provide theoretical sizing. Experimental bench verification (spintron, dyno, piston-to-valve clay check) is mandatory prior to machining."
          />
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 font-mono-num text-[10px] text-[#D4D4D4]">
            <div className="bg-[#111111] border border-[#292929] p-1.5 rounded-[2px]">
              Timing Conversions: 1 degCam = 2 degCA | ECL = 2*LSA - ICL | IVO = DurIn/2 - ICL | IVC = DurIn/2 + ICL - 180
            </div>
            <div className="bg-[#111111] border border-[#292929] p-1.5 rounded-[2px]">
              Curvature &amp; Undercut: Flat rho_cam = R_b + s + a_th &gt; 0 | Roller rho_pitch = [(R_0+s)^2+v^2]^1.5 / [(R_0+s)^2+2v^2-(R_0+s)a] &gt; R_r
            </div>
            <div className="bg-[#111111] border border-[#292929] p-1.5 rounded-[2px]">
              Dynamics &amp; Torsion: sigma_H = sqrt((F*E&apos;)/(pi*L*R_eq)) | Float omega = sqrt(F_s/(m_eq*|a_neg|)) | theta_twist = T*L/(G*pi/32*(D^4-d^4))
            </div>
            <div className="bg-[#111111] border border-[#292929] p-1.5 rounded-[2px]">
              OEM Motorcycle Manuals: Honda K1A BeAT (47x63.1, 109.5cc), K60 Vario 125 (52.4x57.9, 124.8cc, CR 11.0:1), K2S Vario 160 (60x55.5, 156.9cc), MC51 CBR250RR (62x41.4, Finger Follower), Suzuki FU150SC (62x48.8, 147.3cc), Kawasaki EX250P (62x41.2, 249.0cc).
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto">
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
            />
          </div>

          {/* Live Workshop & Racing KPI Strip */}
          <div className="shrink-0 bg-[#0D0D0D] border-t border-[#292929] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8A8A8A]">
                Theoretical Valvetrain Kinematics, Tribology &amp; Drag Powerband Metrics
              </span>
              <div className="flex items-center gap-1.5">
                <ProvenanceTag provenance="theoretical" compact />
                <ProvenanceTag provenance="empirical" compact />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
              <MetricCell
                label="Peak Valve Lift (In/Ex)"
                value={`${(tc.intakePeakValveLiftMm * lenScale).toFixed(isImp ? 3 : 1)}/${(tc.exhaustPeakValveLiftMm * lenScale).toFixed(isImp ? 3 : 1)}`}
                unit={lenUnit}
                subtext={`Ratio ${camshaftParams.rockerArmRatio.toFixed(2)}:1 | Overlap ${tc.overlapAtCheckDegCA.toFixed(1)} CA`}
              />
              <MetricCell
                label="Peak Vel / Nose Decel"
                value={`${(dyn.maxIntakeValveVelMs * velScale).toFixed(1)} ${velUnit}`}
                subtext={`+${dyn.maxIntakeValveAccelG.toFixed(0)}g / -${dyn.maxIntakeNegAccelG.toFixed(0)}g`}
              />
              <MetricCell
                label="Valve Float / Surge"
                value={`${dyn.predictedValveFloatRpm.toLocaleString()} RPM`}
                status={dyn.predictedValveFloatRpm >= camshaftParams.designRpm * 1.1 ? 'ok' : dyn.predictedValveFloatRpm >= camshaftParams.designRpm ? 'warning' : 'error'}
                subtext={`Nat ${dyn.springSurgeNaturalHz} Hz (${dyn.springSurgeHarmonicOrder}x)`}
              />
              <MetricCell
                label="Hertz Contact / Curv"
                value={`${(dyn.peakHertzStressMPa * stressScale).toFixed(0)} ${stressUnit}`}
                status={dyn.contactStressRatio <= 1 && !dyn.undercutDetected ? 'ok' : 'error'}
                subtext={`Min R ${(dyn.minCamCurvatureRadiusMm * lenScale).toFixed(2)} ${lenUnit} | phi ${dyn.maxPressureAngleDeg.toFixed(1)} deg`}
              />
              <MetricCell
                label="Dynamic CR / EHL Oil"
                value={`${tc.dynamicCompressionRatio.toFixed(2)}:1`}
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
          />
        </div>

        {isDesktop ? (
          <aside
            aria-label="Camshaft Engineering Parameters Inspector"
            className="w-[350px] shrink-0 bg-[#0D0D0D] border-l border-[#292929] p-3 overflow-y-auto max-h-[calc(100dvh-100px)]"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#F5F5F5] mb-2.5 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
              <span>Camshaft Parameter Inspector</span>
            </div>
            {inspectorContent}
          </aside>
        ) : (
          <div className="border-t border-[#292929] bg-[#111111]">
            <button
              type="button"
              onClick={() => setMobileSheetExpanded(!mobileSheetExpanded)}
              aria-expanded={mobileSheetExpanded}
              className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-[#F5F5F5] bg-[#141414]"
            >
              <span className="inline-flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
                <span>Camshaft Timing, Lobe &amp; Spring Parameters</span>
              </span>
              {mobileSheetExpanded ? (
                <ChevronDown className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
              ) : (
                <ChevronUp className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
              )}
            </button>
            {mobileSheetExpanded && <div className="p-3">{inspectorContent}</div>}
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
