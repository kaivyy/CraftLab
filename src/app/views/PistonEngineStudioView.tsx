import React, { useEffect, useMemo, useState } from 'react';
import { ChevronUp, Sliders } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import {
  computePistonEngineOperatingPoint,
  computePistonTargetSpool,
  evaluatePistonEngineHealth,
  PISTON_ENGINE_PRESETS,
  PISTON_REAL_CAD_ASSETS,
  resolveValvetrainArchitecture,
  type PistonCycleType,
  type PistonLayout,
  type ValvetrainArchitectureId,
} from '@/modules/piston-engine/pistonEngine';
import { CAMSHAFT_PRESETS } from '@/modules/camshaft/presets';
import { animationRuntime } from '@/three/animationRuntime';
import { PistonEngineViewport } from '@/three/viewport/PistonEngineViewport';
import { MetrologyTooltipButton } from '@/components/camshaft/CamshaftMeasurementTools';
import {
  CadDropdown,
  FitStatusBadge,
  MetricCell,
  NumberInputRow,
  Panel,
  ProvenanceTag,
  ResetButton,
  StudioInspectorSidebar,
} from '@/components/ui/CadPrimitives';

export function PistonEngineStudioView() {
  const {
    viewport,
    preferences,
    updatePreferences,
    pistonEngineParams,
    linkedCamToPiston,
    updatePistonEngineParam,
    applyPistonPreset,
    resetPistonEngineParams,
    setViewport,
    syncCamshaftFromPistonEngine,
    setLinkedCamToPiston,
    setRoute,
  } = useAppStore();

  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const [liveSpool, setLiveSpool] = useState(0);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!viewport.engineRunning) {
      animationRuntime.spool = 0;
      setLiveSpool(0);
    }
    return () => {
      animationRuntime.spool = 0;
    };
  }, [pistonEngineParams.presetId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const target = viewport.engineRunning
        ? computePistonTargetSpool(pistonEngineParams, viewport.engineThrottlePct)
        : 0;
      const rt = animationRuntime.spool;
      if (rt > 0.004 || (!viewport.engineRunning && rt <= 0.004)) {
        setLiveSpool((prev) => (Math.abs(prev - rt) < 0.002 ? prev : rt));
      } else if (viewport.engineRunning && target > 0.004) {
        animationRuntime.spool = target * 0.35;
        setLiveSpool(animationRuntime.spool);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [viewport.engineRunning, viewport.engineThrottlePct, pistonEngineParams]);

  const activePreset = useMemo(
    () =>
      PISTON_ENGINE_PRESETS.find((p) => p.id === pistonEngineParams.presetId) ??
      PISTON_ENGINE_PRESETS[3],
    [pistonEngineParams.presetId]
  );

  const linkedCamPreset = useMemo(
    () =>
      linkedCamToPiston && pistonEngineParams.camCoupling
        ? CAMSHAFT_PRESETS.find((p) => p.id === pistonEngineParams.camCoupling?.sourcePresetId) ??
          null
        : null,
    [linkedCamToPiston, pistonEngineParams.camCoupling]
  );

  const realCadAsset = PISTON_REAL_CAD_ASSETS[pistonEngineParams.presetId];
  const designFull = useMemo(
    () => computePistonEngineOperatingPoint(pistonEngineParams, 100),
    [pistonEngineParams]
  );
  const health = useMemo(
    () => evaluatePistonEngineHealth(pistonEngineParams),
    [pistonEngineParams]
  );

  const isLiveOperating = viewport.engineRunning || liveSpool > 0.004;
  const activeCycle = useMemo(
    () =>
      isLiveOperating
        ? computePistonEngineOperatingPoint(
            pistonEngineParams,
            viewport.engineThrottlePct,
            Math.max(
              0.02,
              liveSpool > 0.004
                ? liveSpool
                : computePistonTargetSpool(pistonEngineParams, viewport.engineThrottlePct)
            )
          )
        : designFull,
    [isLiveOperating, pistonEngineParams, viewport.engineThrottlePct, liveSpool, designFull]
  );

  const inspectorContent = (
    <div className="space-y-3">
      {realCadAsset && (
        <div className="rounded-[2px] border border-[#28C78A]/40 bg-[#28C78A]/10 p-2.5 text-caption space-y-1">
          <div className="font-semibold text-[#28C78A]">Real Internet 3D CAD Model Loaded</div>
          <div className="text-[#F5F5F5]">{realCadAsset.label}</div>
          <div className="text-[#B8B8B8]">
            Source: {realCadAsset.source} ({realCadAsset.license}) | {realCadAsset.partCountLabel}
          </div>
          {viewport.selectedPartId && (
            <div className="pt-1 border-t border-[#28C78A]/30 font-mono-num text-[#00D9FF]">
              Selected CAD Part: {viewport.selectedPartId}
            </div>
          )}
        </div>
      )}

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
              Reciprocating ICE Journal Health
            </div>
            <div className="text-xs text-[#D4D4D4] mt-0.5">{health.headline}</div>
          </div>
          <ResetButton
            label="Reset All"
            title="Reset piston engine parameters to default baseline"
            onClick={resetPistonEngineParams}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-caption">
          <div className="bg-[#0D0D0D] border border-[#28C78A]/40 px-2 py-1 rounded-[2px] text-[#28C78A]">
            {health.optimalCount} Optimal
          </div>
          <div className="bg-[#0D0D0D] border border-[#F2B84B]/40 px-2 py-1 rounded-[2px] text-[#F2B84B]">
            {health.warningCount} Over/Under
          </div>
          <div className="bg-[#0D0D0D] border border-[#EF5350]/40 px-2 py-1 rounded-[2px] text-[#EF5350]">
            {health.criticalCount} Critical
          </div>
        </div>
        {(health.criticalCount > 0 || health.warningCount > 0) && (
          <ul className="space-y-1 pt-1 border-t border-[#292929]/70 text-caption">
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
          <div className="pt-1.5 border-t border-[#292929]/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-semibold text-[#00D9FF]">
                Saran Penyesuaian Parameter Terkait (Jurnal Ilmiah)
              </span>
              <button
                type="button"
                onClick={() => {
                  for (const rec of health.coupledRecommendations) {
                    updatePistonEngineParam(
                      rec.targetKey as keyof typeof pistonEngineParams,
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
                    <span className="font-medium text-[#F5F5F5]">{rec.actionText}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updatePistonEngineParam(
                          rec.targetKey as keyof typeof pistonEngineParams,
                          rec.suggestedValue as never
                        )
                      }
                      className="shrink-0 px-1.5 py-0.5 text-2xs font-semibold rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF] hover:bg-[#00D9FF]/25"
                    >
                      Terapkan
                    </button>
                  </div>
                  <div className="text-2xs text-[#D4D4D4]">{rec.rationale}</div>
                  <div className="text-2xs text-[#A1A1AA]">Jurnal: {rec.journalReference}</div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <Panel
        collapsible
        title="Piston ICE Engine Specification"
        subtitle={linkedCamPreset ? linkedCamPreset.reference : activePreset.reference}
        action={<ProvenanceTag provenance="theoretical" compact />}
      >
        <div className="space-y-2.5 text-xs">
          <div>
            <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
              Engine Architecture Preset (1-Cyl to V12 / 2JZ-GTE / Boxer / Radial)
            </span>
            <CadDropdown
              ariaLabel="Piston Engine Preset"
              prefix="Preset"
              searchable
              searchPlaceholder="Cari preset mesin..."
              value={pistonEngineParams.presetId}
              options={PISTON_ENGINE_PRESETS.map((p) => ({
                value: p.id,
                label: p.label,
                shortLabel: p.shortLabel,
              }))}
              onChange={(val) => {
                const found = PISTON_ENGINE_PRESETS.find((p) => p.id === val);
                if (found) {
                  const hasRealCad = Boolean(PISTON_REAL_CAD_ASSETS[found.id]);
                  const keepRealCad = viewport.pistonViewMode === 'real_cad' && hasRealCad;
                  applyPistonPreset(found.params);
                  setViewport({
                    selectedPartId: null,
                    pistonViewMode: keepRealCad ? 'real_cad' : 'cutaway_kinematics',
                    engineCoverMode: keepRealCad ? 'full_cover' : 'no_cover',
                  });
                }
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Cylinder Layout</span>
              <CadDropdown
                ariaLabel="Cylinder Layout"
                value={pistonEngineParams.layout}
                options={[
                  { value: 'single', label: 'Single (1-Cyl)' },
                  { value: 'inline', label: 'Inline (I2-I8)' },
                  { value: 'v_angle', label: 'V-Engine (V2-V12)' },
                  { value: 'boxer', label: 'Boxer (Flat-2..12)' },
                  { value: 'radial', label: 'Radial (3..9-Cyl)' },
                ]}
                onChange={(val) => {
                  updatePistonEngineParam('layout', val as PistonLayout);
                  if (val !== 'single' && pistonEngineParams.cylinderOrientation === 'horizontal') {
                    updatePistonEngineParam('cylinderOrientation', 'vertical');
                  }
                }}
              />
            </div>
            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Thermodynamic Cycle</span>
              <CadDropdown
                ariaLabel="Thermodynamic Cycle"
                value={pistonEngineParams.cycleType}
                options={[
                  { value: 'otto_4s', label: '4-Stroke Otto (Gas)' },
                  { value: 'otto_2s', label: '2-Stroke Otto' },
                  { value: 'diesel_4s', label: '4-Stroke Diesel' },
                ]}
                onChange={(val) => {
                  const nextCycle = val as PistonCycleType;
                  updatePistonEngineParam('cycleType', nextCycle);
                  if (nextCycle === 'diesel_4s' || pistonEngineParams.cycleType === 'diesel_4s') {
                    updatePistonEngineParam('valveIncludedAngleDeg', undefined);
                  }
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono-num">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">Displacement</span>
              <span className="text-[#00D9FF]">{activeCycle.displacementL.toFixed(2)} L</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">
                {isLiveOperating ? 'Live Power' : 'Peak Power'}
              </span>
              <span className="text-[#28C78A]">
                {(isLiveOperating ? activeCycle.brakePowerHp : designFull.peakPowerHp).toFixed(0)} hp
              </span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">
                {isLiveOperating ? 'Live Torque' : 'Peak Torque'}
              </span>
              <span className="text-[#FF9B45]">
                {(isLiveOperating ? activeCycle.brakeTorqueNm : designFull.peakTorqueNm).toFixed(0)} Nm
              </span>
            </div>
          </div>

          <div className="bg-[#0D0D0D] border border-[#292929] p-2 rounded-[2px] text-2xs space-y-0.5">
            <div className="text-[#00D9FF] font-mono-num">Firing Order: {activeCycle.firingOrder}</div>
            <div className="text-[#B8B8B8]">{activeCycle.balanceSummary}</div>
          </div>
        </div>
      </Panel>

      <Panel
        collapsible
        title="Bore, Stroke & Valvetrain Kinematics"
        subtitle="Heywood Ch. 2 & 5 Slider-Crank Sizing"
        action={<ResetButton title="Reset piston dimensions" onClick={resetPistonEngineParams} />}
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="ice-cyl-count"
            label="Cylinder Count"
            value={pistonEngineParams.cylinderCount}
            defaultValue={activePreset.params.cylinderCount}
            unit="cyl"
            min={1}
            max={12}
            step={1}
            onChange={(v) => updatePistonEngineParam('cylinderCount', Math.round(v))}
          />
          {pistonEngineParams.layout === 'v_angle' && (
            <NumberInputRow
              id="ice-bank-angle"
              label="V-Bank Angle"
              value={pistonEngineParams.bankAngleDeg}
              defaultValue={activePreset.params.bankAngleDeg}
              unit="deg"
              min={15}
              max={135}
              step={15}
              onChange={(v) => updatePistonEngineParam('bankAngleDeg', v)}
            />
          )}
          <NumberInputRow
            id="ice-bore"
            label="Cylinder Bore"
            value={pistonEngineParams.boreMm}
            defaultValue={activePreset.params.boreMm}
            unit="mm"
            min={45}
            max={145}
            step={1}
            onChange={(v) => updatePistonEngineParam('boreMm', v)}
          />
          <NumberInputRow
            id="ice-stroke"
            label="Piston Stroke"
            value={pistonEngineParams.strokeMm}
            defaultValue={activePreset.params.strokeMm}
            unit="mm"
            min={40}
            max={140}
            step={1}
            onChange={(v) => updatePistonEngineParam('strokeMm', v)}
          />
          <NumberInputRow
            id="ice-conrod"
            label="Connecting Rod Length"
            value={pistonEngineParams.conRodLengthMm}
            defaultValue={activePreset.params.conRodLengthMm}
            unit="mm"
            min={70}
            max={260}
            step={2}
            onChange={(v) => updatePistonEngineParam('conRodLengthMm', v)}
          />
          <NumberInputRow
            id="ice-cr"
            label="Compression Ratio"
            value={pistonEngineParams.compressionRatio}
            defaultValue={activePreset.params.compressionRatio}
            health={health.fields.compressionRatio}
            unit=":1"
            min={6.0}
            max={22.0}
            step={0.5}
            onChange={(v) => updatePistonEngineParam('compressionRatio', v)}
          />
          <NumberInputRow
            id="ice-redline"
            label="Redline Speed"
            value={pistonEngineParams.redlineRpm}
            defaultValue={activePreset.params.redlineRpm}
            unit="RPM"
            min={2000}
            max={16000}
            step={250}
            onChange={(v) => updatePistonEngineParam('redlineRpm', v)}
          />
          <NumberInputRow
            id="ice-boost"
            label="Turbo / Supercharger Boost"
            value={pistonEngineParams.boostBar}
            defaultValue={activePreset.params.boostBar}
            unit="bar"
            min={0}
            max={2.5}
            step={0.1}
            onChange={(v) => updatePistonEngineParam('boostBar', v)}
          />
          <div>
            <span className="block text-2xs text-[#A1A1AA] mb-1">Valvetrain Configuration</span>
            <CadDropdown
              ariaLabel="Valves Per Cylinder"
              className="[&>button]:cursor-pointer"
              value={resolveValvetrainArchitecture(pistonEngineParams)}
              options={[
                { value: 'dohc' as ValvetrainArchitectureId, label: 'DOHC (Dual Overhead Cam)' },
                { value: 'sohc' as ValvetrainArchitectureId, label: 'SOHC (Single Overhead Cam)' },
                { value: 'ohv_pushrod' as ValvetrainArchitectureId, label: 'OHV Pushrod (Cam-in-Block)' },
              ]}
              onChange={(val) => {
                const nextIn: 1 | 2 = val === 'dohc' ? 2 : 1;
                const nextEx: 1 | 2 = val === 'dohc' ? 2 : 1;
                updatePistonEngineParam('valvetrainArchitecture', val);
                updatePistonEngineParam('valvesPerCyl', nextIn + nextEx);
                updatePistonEngineParam('intakeValvesPerCyl', nextIn);
                updatePistonEngineParam('exhaustValvesPerCyl', nextEx);
                updatePistonEngineParam('valveIncludedAngleDeg', undefined);
                updatePistonEngineParam('followerStyle', undefined);
              }}
            />
          </div>

          {(() => {
            const activeVt = resolveValvetrainArchitecture(pistonEngineParams);
            const curIn =
              pistonEngineParams.intakeValvesPerCyl ?? (pistonEngineParams.valvesPerCyl >= 3 ? 2 : 1);
            const curEx =
              pistonEngineParams.exhaustValvesPerCyl ?? (pistonEngineParams.valvesPerCyl >= 4 ? 2 : 1);
            const valveMode: '2v' | '3v' | '4v' =
              curIn === 2 && curEx === 1 ? '3v' : curIn === 2 && curEx === 2 ? '4v' : '2v';
            return (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5 min-w-0">
                  <div className="min-w-0">
                    <span className="block text-2xs text-[#A1A1AA] mb-1">Valve Count</span>
                    <CadDropdown
                      ariaLabel="Valve Count"
                      className="[&>button]:cursor-pointer"
                      value={valveMode}
                      options={[
                        { value: '2v' as const, label: '2V (1 In / 1 Ex)' },
                        { value: '3v' as const, label: '3V (2 In / 1 Ex)' },
                        { value: '4v' as const, label: '4V (2 In / 2 Ex)' },
                      ]}
                      onChange={(mode) => {
                        const nextIn: 1 | 2 = mode === '2v' ? 1 : 2;
                        const nextEx: 1 | 2 = mode === '4v' ? 2 : 1;
                        const nextVt: ValvetrainArchitectureId =
                          mode === '2v'
                            ? activeVt === 'ohv_pushrod'
                              ? 'ohv_pushrod'
                              : 'sohc'
                            : mode === '3v'
                              ? 'sohc'
                              : 'dohc';
                        updatePistonEngineParam('intakeValvesPerCyl', nextIn);
                        updatePistonEngineParam('exhaustValvesPerCyl', nextEx);
                        updatePistonEngineParam('valvesPerCyl', nextIn + nextEx);
                        updatePistonEngineParam('valvetrainArchitecture', nextVt);
                        updatePistonEngineParam('valveIncludedAngleDeg', undefined);
                        updatePistonEngineParam('followerStyle', undefined);
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-2xs text-[#A1A1AA] mb-1">Cooling Architecture</span>
                    <CadDropdown
                      ariaLabel="Cooling Architecture"
                      className="[&>button]:cursor-pointer"
                      value={pistonEngineParams.coolingStyle ?? 'liquid'}
                      options={[
                        { value: 'liquid' as const, label: 'Liquid Jacket' },
                        { value: 'air_finned' as const, label: 'Air-Cooled Fins' },
                      ]}
                      onChange={(style) => updatePistonEngineParam('coolingStyle', style)}
                    />
                  </div>
                </div>

                <NumberInputRow
                  id="ice-valve-angle"
                  label="Valve Included Angle"
                  value={activeCycle.partDimensions.valveIncludedAngleDeg}
                  defaultValue={activePreset.params.valveIncludedAngleDeg ?? (pistonEngineParams.cycleType === 'diesel_4s' ? 0 : activeVt === 'ohv_pushrod' ? 24 : activeVt === 'sohc' ? 38 : 28)}
                  unit="deg"
                  min={0}
                  max={62}
                  step={0.5}
                  onChange={(v) =>
                    updatePistonEngineParam(
                      'valveIncludedAngleDeg',
                      Number(Math.max(0, Math.min(62, v)).toFixed(1))
                    )
                  }
                />

                <div className="grid grid-cols-2 gap-1.5">
                  <NumberInputRow
                    id="ice-in-valve-dia"
                    label="Intake Valve Dia"
                    value={activeCycle.partDimensions.intakeValveDiaMm}
                    defaultValue={Number((pistonEngineParams.boreMm * (activeVt === 'dohc' && curIn === 2 ? 0.405 : 0.46)).toFixed(1))}
                    unit="mm"
                    min={12}
                    max={68}
                    step={0.5}
                    onChange={(v) =>
                      updatePistonEngineParam(
                        'intakeValveDiaMm',
                        Number(Math.max(12, Math.min(68, v)).toFixed(1))
                      )
                    }
                  />
                  <NumberInputRow
                    id="ice-ex-valve-dia"
                    label="Exhaust Valve Dia"
                    value={activeCycle.partDimensions.exhaustValveDiaMm}
                    defaultValue={Number((pistonEngineParams.boreMm * (activeVt === 'dohc' && curEx === 2 ? 0.345 : 0.39)).toFixed(1))}
                    unit="mm"
                    min={10}
                    max={60}
                    step={0.5}
                    onChange={(v) =>
                      updatePistonEngineParam(
                        'exhaustValveDiaMm',
                        Number(Math.max(10, Math.min(60, v)).toFixed(1))
                      )
                    }
                  />
                </div>
              </div>
            );
          })()}

          {pistonEngineParams.layout === 'single' && (
            <div>
              <span className="block text-2xs text-[#A1A1AA] mb-1">Cylinder Angle</span>
              <CadDropdown
                ariaLabel="Cylinder Angle"
                className="[&>button]:cursor-pointer"
                value={pistonEngineParams.cylinderOrientation ?? 'vertical'}
                options={[
                  { value: 'vertical' as const, label: 'Vertical Upright' },
                  { value: 'horizontal' as const, label: 'Horizontal Scooter (78 deg)' },
                ]}
                onChange={(orient) => updatePistonEngineParam('cylinderOrientation', orient)}
              />
            </div>
          )}
        </div>
      </Panel>

      <Panel
        collapsible
        title="Blueprint Part Dimensions & Axial Layout (mm)"
        subtitle="Heywood, Bosch & ISO 286 Scaled CAD Envelope"
        action={<ProvenanceTag provenance="theoretical" compact />}
      >
        <div className="grid grid-cols-2 gap-1.5 font-mono-num text-caption">
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Overall Envelope (L x W x H)</span>
            <span className="text-[#00D9FF]">
              {activeCycle.partDimensions.layout.overallLengthMm.toFixed(0)} x {activeCycle.partDimensions.layout.overallWidthMm.toFixed(0)} x {activeCycle.partDimensions.layout.overallHeightMm.toFixed(0)} mm
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              Block {activeCycle.partDimensions.blockLengthMm.toFixed(0)} x {activeCycle.partDimensions.blockWidthMm.toFixed(0)} mm
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Deck Height / Bore Pitch</span>
            <span className="text-[#00D9FF]">
              {activeCycle.partDimensions.deckHeightMm.toFixed(1)} mm
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              Pitch {activeCycle.partDimensions.borePitchMm.toFixed(1)} | Liner {activeCycle.partDimensions.linerWallThicknessMm.toFixed(1)}
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Cam Gears (2:1)</span>
            <span className="text-[#28C78A]">
              {activeCycle.partDimensions.layout.camSprocketDiaMm} / {activeCycle.partDimensions.layout.crankSprocketDiaMm} mm (x{activeCycle.partDimensions.layout.camSprocketWidthMm}w)
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              {activeCycle.partDimensions.layout.valvetrainArchitecture === 'dohc'
                ? `Ctr ${activeCycle.partDimensions.layout.camCenterSpacingMm.toFixed(1)} | Gap +${activeCycle.partDimensions.layout.camGearGapMm.toFixed(1)} mm`
                : activeCycle.partDimensions.layout.valvetrainArchitecture === 'sohc'
                  ? `1x 40T Center/Head (${activeCycle.partDimensions.layout.camshaftCountTotal} Cams SOHC)`
                  : activeCycle.partDimensions.layout.camshaftCountTotal === 1
                    ? '1x 40T Valley Cam + Pushrods'
                    : 'Nose Cam Ring + 14 Pushrods'}
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Timing &amp; FEAD Drive</span>
            <span
              className="text-[#28C78A]"
              title={activeCycle.partDimensions.layout.timingLabel}
            >
              {activeCycle.partDimensions.layout.timingElementCount}-
              {activeCycle.partDimensions.layout.timingMedium === 'belt'
                ? 'Belt'
                : activeCycle.partDimensions.layout.timingMedium === 'chain'
                  ? 'Chn'
                  : 'OHV'}{' '}
              {activeCycle.partDimensions.layout.timingBeltWidthMm}x
              {activeCycle.partDimensions.layout.timingBeltThicknessMm.toFixed(1)} |{' '}
              {activeCycle.partDimensions.layout.feadBeltCount}B/
              {activeCycle.partDimensions.layout.feadPulleyCount}P
            </span>
            <span
              className="block text-2xs text-[#B8B8B8] truncate"
              title={`${activeCycle.partDimensions.layout.timingLabel} | ${activeCycle.partDimensions.layout.feadLabel}`}
            >
              {activeCycle.partDimensions.layout.timingLabel}
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Head / Valve Cover</span>
            <span className="text-[#F5F5F5]">
              {activeCycle.partDimensions.headHeightMm.toFixed(1)} mm
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              Cover {activeCycle.partDimensions.valveCoverHeightMm.toFixed(1)} |{' '}
              {activeCycle.partDimensions.layout.timingLocation === 'rear' ? 'RearX' : 'X'}{' '}
              {activeCycle.partDimensions.layout.timingBankCount === 3
                ? `${activeCycle.partDimensions.layout.xTimingPrimaryPlaneMm.toFixed(0)}/${activeCycle.partDimensions.layout.xTimingRearPlaneMm.toFixed(0)}/${activeCycle.partDimensions.layout.xTimingFrontPlaneMm.toFixed(0)}`
                : activeCycle.partDimensions.layout.timingBankCount === 2
                  ? `${activeCycle.partDimensions.layout.xTimingRearPlaneMm.toFixed(0)}+${activeCycle.partDimensions.layout.xTimingFrontPlaneMm.toFixed(0)}`
                  : activeCycle.partDimensions.layout.xTimingPlaneMm.toFixed(0)}
              /{activeCycle.partDimensions.layout.xAccessoryBeltPlaneMm.toFixed(0)}
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Crank Main / Pin / Damper</span>
            <span className="text-[#F5F5F5]">
              {activeCycle.partDimensions.crankMainJournalDiaMm.toFixed(1)} / {activeCycle.partDimensions.crankPinDiaMm.toFixed(1)} mm
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              FW {activeCycle.partDimensions.flywheelDiaMm.toFixed(0)} | Damper {activeCycle.partDimensions.layout.crankPulleyDiaMm}x{activeCycle.partDimensions.layout.crankPulleyWidthMm} mm
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Valves In / Ex &amp; Stem</span>
            <span className="text-[#F5F5F5]">
              {activeCycle.partDimensions.intakeValveDiaMm.toFixed(1)} / {activeCycle.partDimensions.exhaustValveDiaMm.toFixed(1)} mm
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              Len {activeCycle.partDimensions.valveLengthMm.toFixed(1)} | Ang {activeCycle.partDimensions.valveIncludedAngleDeg} deg
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Rocker / Cam Lobe (Zero-Gap)</span>
            <span className="text-[#28C78A]">
              {activeCycle.partDimensions.rockerArmRatio.toFixed(2)}:1 | Lift {activeCycle.partDimensions.maxValveLiftMm.toFixed(1)} mm
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              Lobe {activeCycle.partDimensions.camLobeLiftMm.toFixed(1)} | Base {activeCycle.partDimensions.camBaseCircleDiaMm.toFixed(1)} | Rlr {activeCycle.partDimensions.rollerFollowerDiaMm.toFixed(0)}
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">ISO Fits & Clearances</span>
            <span className="text-[#F5F5F5]">
              {activeCycle.partDimensions.layout.isoMainJournalFitCode}
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              Brg {activeCycle.partDimensions.layout.isoMainBearingClearanceUm} um | Wall {activeCycle.partDimensions.layout.isoPistonWallClearanceUm} um
            </span>
          </div>
          <div className="bg-[#141414] border border-[#292929] p-1.5 rounded-[2px]">
            <span className="block text-2xs text-[#A1A1AA] font-sans">Spark / Peak P / EGT</span>
            <span className="text-[#FF9B45]">
              {activeCycle.ignitionAdvanceDegBTDC.toFixed(1)} deg BTDC
            </span>
            <span className="block text-2xs text-[#B8B8B8]">
              {activeCycle.peakCylPressureBar.toFixed(0)} bar | {activeCycle.exhaustGasTempC} C
            </span>
          </div>
        </div>
      </Panel>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 lg:h-full lg:overflow-hidden">
      <div className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xs sm:text-sm font-semibold text-[#F5F5F5] truncate">
              Piston Engine CAD &amp; Thermodynamics Studio (
              {linkedCamPreset ? linkedCamPreset.shortLabel : activePreset.label})
            </h1>
            <span
              className={`px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border shrink-0 ${
                linkedCamToPiston
                  ? 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]'
                  : 'border-[#334155] bg-[#141414] text-[#94A3B8]'
              }`}
            >
              {linkedCamToPiston ? 'Linked to Camshaft Studio' : 'Standalone Parametric Mode'}
            </span>
            <MetrologyTooltipButton
              title="Sinkronisasi Langsung Camshaft Studio <-> Piston ICE"
              summary="Saat mode Linked aktif, perubahan profil cam (durasi, lift, LSA, ICL, trim gigi sentrik) otomatis menyinkronkan animasi bukaan katup 3D Piston ICE dan perhitungan efisiensi volumetrik (VE)."
              diagramId="piston_cam_live_link"
              recommendedTool="Tab Sync to Piston ICE + Dial Gauge + Busur Derajat untuk verifikasi fase aktual di mesin."
              howToUse="Edit profil di Camshaft Studio untuk melihat efeknya langsung ke torsi/daya Piston ICE, atau klik Unlink Cam jika ingin mengatur parameter Piston ICE secara mandiri (Standalone Parametric Mode)."
              implementationSteps={[
                'Mulai dari Camshaft Studio lalu tekan Sync to Piston ICE agar rasio klep, sudut V-valve, dan timing card terbawa otomatis.',
                'Pastikan indikator biru-hijau Linked to Camshaft Studio aktif bila sedang menguji pengaruh durasi atau overlap cam terhadap tenaga.',
                'Tekan Unlink Cam bila ingin membandingkan mesin dasar tanpa perubahan dari modul Camshaft.',
              ]}
              fallbackSingleTool="Tanpa dyno fisik: gunakan perbandingan VE & powerband di grafik sebagai tren relatif sebelum uji coba jetting/AFR di mesin."
              sourceCitation="Heywood ICE Fundamentals Ch. 2 & 6, SAE J604 Valve Timing"
            />
          </div>
          <p className="text-caption text-[#A1A1AA] truncate">
            Dedicated Internal Combustion Workspace: 1-Cyl, Inline-2/4/6 (2JZ-GTE), V2-V12, Boxer &amp; Radial
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 text-caption font-mono-num">
          <span className="hidden sm:inline border border-[#292929] bg-[#141414] px-2 py-0.5 rounded-[2px] text-[#00D9FF]">
            {activeCycle.displacementCc.toFixed(0)} cc
          </span>
          {linkedCamToPiston && pistonEngineParams.camCoupling ? (
            <span className="hidden sm:inline border border-[#292929] bg-[#141414] px-2 py-0.5 rounded-[2px] text-[#28C78A]">
              Cam {pistonEngineParams.camCoupling.intakeDurationDegCA.toFixed(0)}/
              {pistonEngineParams.camCoupling.exhaustDurationDegCA.toFixed(0)} deg | OVL{' '}
              {pistonEngineParams.camCoupling.overlapDegCA.toFixed(1)}
            </span>
          ) : (
            <span className="hidden sm:inline border border-[#292929] bg-[#141414] px-2 py-0.5 rounded-[2px] text-[#28C78A]">
              Published: {activePreset.publishedPowerHp} hp / {activePreset.publishedTorqueNm} Nm
            </span>
          )}
          {linkedCamToPiston && (
            <button
              type="button"
              onClick={() => setLinkedCamToPiston(false)}
              className="min-h-[34px] sm:min-h-[26px] px-2 py-0.5 text-caption font-sans rounded-[2px] border border-[#292929] bg-[#141414] text-[#CBD5E1] hover:border-[#F2B84B]/60 hover:text-[#F2B84B]"
            >
              Unlink Cam
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!linkedCamToPiston) {
                syncCamshaftFromPistonEngine();
              }
              setRoute('camshaft_studio');
            }}
            className="min-h-[34px] sm:min-h-[26px] px-2 py-0.5 text-caption font-sans rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/12 text-[#00D9FF] hover:bg-[#00D9FF]/22"
          >
            {linkedCamToPiston ? 'Back to Camshaft Studio' : 'Camshaft Designer'}
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 lg:overflow-y-auto lg:overscroll-contain">
          <div className="w-full shrink-0">
            <PistonEngineViewport />
          </div>

          <div className="shrink-0 bg-[#0D0D0D] border-t border-[#292929] px-3.5 py-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-caption font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Live Piston ICE Kinematics &amp; Thermodynamics
                </span>
                <span
                  className={`px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border ${
                    isLiveOperating
                      ? 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]'
                      : 'border-[#292929] bg-[#141414] text-[#A1A1AA]'
                  }`}
                >
                  {isLiveOperating
                    ? `LIVE RUN: ${activeCycle.liveRpm.toLocaleString()} RPM (Thr ${viewport.engineThrottlePct}% | Idle ${activeCycle.idleRpm})`
                    : `PEAK DESIGN: ${pistonEngineParams.redlineRpm.toLocaleString()} RPM | ${activeCycle.displacementCc.toFixed(0)} cc`}
                </span>
              </div>
              <ProvenanceTag provenance="theoretical" compact />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
              <MetricCell
                label="Mean Piston Speed"
                value={`${activeCycle.meanPistonSpeedMs.toFixed(1)} m/s`}
                subtext={`TDC ${Math.round(activeCycle.peakPistonAccelG)} g`}
                status={activeCycle.meanPistonSpeedMs <= 25.5 ? 'ok' : 'warning'}
              />
              <MetricCell
                label="BMEP / IMEP"
                value={`${activeCycle.bmepBar.toFixed(1)} bar`}
                subtext={`IMEP ${activeCycle.imepBar.toFixed(1)} | VE ${activeCycle.volumetricEfficiencyPct.toFixed(0)}%`}
                status={activeCycle.bmepBar <= 28 ? 'ok' : 'warning'}
              />
              <MetricCell
                label={isLiveOperating ? 'Brake Power' : 'Peak Power'}
                value={`${(isLiveOperating ? activeCycle.brakePowerHp : designFull.peakPowerHp).toFixed(0)} hp`}
                subtext={
                  isLiveOperating
                    ? `${activeCycle.brakePowerKw.toFixed(1)} kW | ${activeCycle.specificPowerHpL.toFixed(0)} hp/L`
                    : `${designFull.peakPowerRpm.toLocaleString()} RPM | ${(designFull.peakPowerHp / Math.max(0.05, activeCycle.displacementL)).toFixed(0)} hp/L`
                }
              />
              <MetricCell
                label={isLiveOperating ? 'Brake Torque' : 'Peak Torque'}
                value={`${(isLiveOperating ? activeCycle.brakeTorqueNm : designFull.peakTorqueNm).toFixed(0)} Nm`}
                subtext={
                  isLiveOperating
                    ? `Mech Eff ${activeCycle.mechanicalEfficiencyPct.toFixed(0)}%`
                    : `@ ${designFull.peakTorqueRpm.toLocaleString()} RPM | Eff ${activeCycle.mechanicalEfficiencyPct.toFixed(0)}%`
                }
              />
              <MetricCell
                label="BSFC / Fuel"
                value={`${activeCycle.bsfcGKh.toFixed(0)} g/kWh`}
                subtext={`${activeCycle.fuelFlowLhr.toFixed(1)} L/hr`}
              />
              <MetricCell
                label="Thermal Eff / CR"
                value={`${activeCycle.thermalEfficiencyPct.toFixed(1)}%`}
                unit={`${pistonEngineParams.compressionRatio.toFixed(1)}:1`}
                subtext={`Rod/Str ${activeCycle.rodStrokeRatio.toFixed(2)}`}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[#292929]">
              <div className="bg-[#111111] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-caption font-mono-num text-[#D4D4D4] text-left">
                <strong className="text-[#00D9FF] font-sans">Input:</strong>{' '}
                {activeCycle.liveRpm.toLocaleString()} RPM | Thr {activeCycle.throttleAngleDeg.toFixed(0)} deg | MAP {activeCycle.manifoldPressureBar.toFixed(2)} bar | Air {(activeCycle.airMassFlowKgS * 1000).toFixed(0)} g/s
              </div>
              <div className="bg-[#111111] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-caption font-mono-num text-[#D4D4D4] text-left">
                <strong className="text-[#28C78A] font-sans">Output:</strong>{' '}
                {activeCycle.brakePowerHp.toFixed(0)} hp ({activeCycle.brakePowerKw.toFixed(1)} kW) | {activeCycle.brakeTorqueNm.toFixed(0)} Nm | Boost {activeCycle.activeBoostBar.toFixed(2)} bar | FMEP {activeCycle.fmepBar.toFixed(2)} bar
              </div>
            </div>
          </div>
        </div>

        {isDesktop ? (
          <StudioInspectorSidebar
            ariaLabel="Piston Engine Properties Inspector"
            title="Piston Engine Inspector"
            collapsed={Boolean(preferences.inspectorCollapsed)}
            widthMode={preferences.inspectorWidth ?? 'standard'}
            onToggleCollapsed={() =>
              updatePreferences({ inspectorCollapsed: !preferences.inspectorCollapsed })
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
                <span>Piston Engine Parameters &amp; Spec</span>
              </span>
              <ChevronUp
                className={`w-4 h-4 text-[#00D9FF] transition-transform duration-200 ease-out ${
                  mobileSheetExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {mobileSheetExpanded && <div className="p-3 animate-craftlab-expand">{inspectorContent}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
