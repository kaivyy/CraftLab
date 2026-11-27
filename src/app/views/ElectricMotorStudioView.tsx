import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '@/core/i18n';
import { useAppStore } from '@/stores/useAppStore';
import {
  computeElectricMotorOperatingPoint,
  computeElectricMotorTargetSpool,
  ELECTRIC_MOTOR_PRESETS,
  evaluateElectricMotorHealth,
  MOTOR_REAL_CAD_ASSETS,
  type ElectricMotorTopology,
} from '@/modules/electric-motor/electricMotor';
import { animationRuntime } from '@/three/animationRuntime';

const ElectricMotorViewport = lazy(() =>
  import('@/three/viewport/ElectricMotorViewport').then((m) => ({
    default: m.ElectricMotorViewport,
  }))
);
import {
  CadDropdown,
  MetricCell,
  NumberInputRow,
  Panel,
  ProvenanceTag,
  ResetButton,
  StudioInspectorSidebar,
} from '@/components/ui/CadPrimitives';
import { MobileStudioSettingsDrawer } from '@/components/ui/MobileStudioSettingsDrawer';

export function ElectricMotorStudioView() {
  const {
    viewport,
    setViewport,
    preferences,
    updatePreferences,
    electricMotorParams,
    updateElectricMotorParam,
    applyElectricMotorPreset,
    resetElectricMotorParams,
  } = useAppStore();
  const { t } = useLanguage();

  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const actionBarRef = useRef<HTMLDivElement>(null);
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
  }, [electricMotorParams.presetId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const target = viewport.engineRunning
        ? computeElectricMotorTargetSpool(electricMotorParams, viewport.engineThrottlePct)
        : 0;
      const rt = animationRuntime.spool;
      if (rt > 0.004 || target <= 0.004) {
        setLiveSpool((prev) => (Math.abs(prev - rt) < 0.002 ? prev : rt));
      } else if (viewport.engineRunning && target > 0.004) {
        animationRuntime.spool = target * 0.35;
        setLiveSpool(animationRuntime.spool);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [viewport.engineRunning, viewport.engineThrottlePct, electricMotorParams]);

  const activePreset = useMemo(
    () =>
      ELECTRIC_MOTOR_PRESETS.find((p) => p.id === electricMotorParams.presetId) ??
      ELECTRIC_MOTOR_PRESETS[0],
    [electricMotorParams.presetId]
  );

  const realCadAsset = MOTOR_REAL_CAD_ASSETS[electricMotorParams.presetId];
  const designFull = useMemo(
    () => computeElectricMotorOperatingPoint(electricMotorParams, 100),
    [electricMotorParams]
  );
  const health = useMemo(
    () => evaluateElectricMotorHealth(electricMotorParams),
    [electricMotorParams]
  );

  const isLiveOperating = viewport.engineRunning || liveSpool > 0.004;
  const activeCycle = useMemo(
    () =>
      isLiveOperating
        ? computeElectricMotorOperatingPoint(
            electricMotorParams,
            viewport.engineThrottlePct,
            liveSpool
          )
        : designFull,
    [isLiveOperating, electricMotorParams, viewport.engineThrottlePct, liveSpool, designFull]
  );

  const inspectorContent = (
    <div className="space-y-3">
      {realCadAsset && (
        <div className="rounded-[2px] border border-[#28C78A]/40 bg-[#28C78A]/10 p-2.5 text-caption space-y-1">
          <div className="font-semibold text-[#28C78A]">
            {t('Real Internet 3D CAD Model Loaded', 'Model CAD 3D Nyata Dimuat')}
          </div>
          <div className="text-[#F5F5F5]">{realCadAsset.label}</div>
          <div className="text-[#B8B8B8]">
            {t('Source:', 'Sumber:')} {realCadAsset.source} ({realCadAsset.license}) | {realCadAsset.partCountLabel}
          </div>
          {viewport.selectedPartId && (
            <div className="pt-1 border-t border-[#28C78A]/30 font-mono-num text-[#00D9FF]">
              {t('Selected CAD Part:', 'Komponen CAD Dipilih:')} {viewport.selectedPartId}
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
              {t('Electric Motor IEEE 112 Health', 'Kesehatan Motor Listrik IEEE 112')}
            </div>
            <div className="text-xs text-[#D4D4D4] mt-0.5">{health.headline}</div>
          </div>
          <ResetButton
            label={t('Reset All', 'Reset Semua')}
            title={t('Reset electric motor parameters to baseline', 'Reset parameter motor listrik ke standar awal')}
            onClick={resetElectricMotorParams}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5 font-mono-num text-caption">
          <div className="bg-[#0D0D0D] border border-[#28C78A]/40 px-2 py-1 rounded-[2px] text-[#28C78A]">
            {health.optimalCount} {t('Optimal', 'Optimal')}
          </div>
          <div className="bg-[#0D0D0D] border border-[#F2B84B]/40 px-2 py-1 rounded-[2px] text-[#F2B84B]">
            {health.warningCount} {t('Over/Under', 'Peringatan')}
          </div>
          <div className="bg-[#0D0D0D] border border-[#EF5350]/40 px-2 py-1 rounded-[2px] text-[#EF5350]">
            {health.criticalCount} {t('Critical', 'Kritis')}
          </div>
        </div>
      </div>

      <Panel
        title={t('Electric Motor Topology Specification', 'Spesifikasi Topologi Motor Listrik')}
        subtitle={activePreset.reference}
        action={<ProvenanceTag provenance="theoretical" compact />}
      >
        <div className="space-y-2.5 text-xs">
          <div>
            <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
              {t('Motor Topology Preset (EV IPM / BLDC Outrunner / Hub / Axial-Flux)', 'Preset Topologi Motor (EV IPM / BLDC Outrunner / Hub / Axial-Flux)')}
            </span>
            <CadDropdown
              ariaLabel="Electric Motor Preset"
              prefix="Preset"
              value={electricMotorParams.presetId}
              options={ELECTRIC_MOTOR_PRESETS.map((p) => ({
                value: p.id,
                label: p.label,
                shortLabel: p.shortLabel,
              }))}
              onChange={(val) => {
                const found = ELECTRIC_MOTOR_PRESETS.find((p) => p.id === val);
                if (!found) return;
                const hasRealCad = Boolean(MOTOR_REAL_CAD_ASSETS[found.id]);
                applyElectricMotorPreset(found.params);
                setViewport({
                  selectedPartId: null,
                  motorViewMode: hasRealCad ? 'real_cad' : 'electromagnetic',
                  engineCoverMode: hasRealCad ? 'full_cover' : 'no_cover',
                });
              }}
            />
          </div>

          <div>
            <span className="block text-2xs text-[#A1A1AA] mb-1">
              {t('Rotor / Stator Topology', 'Topologi Rotor / Stator')}
            </span>
            <CadDropdown
              ariaLabel="Motor Topology"
              value={electricMotorParams.topology}
              options={[
                { value: 'pmsm_ipm', label: 'Internal PM (IPM PMSM)' },
                { value: 'bldc_outrunner', label: 'BLDC Outrunner Bell' },
                { value: 'axial_flux', label: 'Axial-Flux Dual Rotor' },
              ]}
              onChange={(val) => updateElectricMotorParam('topology', val as ElectricMotorTopology)}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono-num">
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">{t('Shaft Power', 'Daya Poros')}</span>
              <span className="text-[#00D9FF]">{activeCycle.shaftPowerKw.toFixed(1)} kW</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">{t('Torque', 'Torsi')}</span>
              <span className="text-[#28C78A]">{activeCycle.shaftTorqueNm.toFixed(1)} Nm</span>
            </div>
            <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
              <span className="block text-2xs text-[#A1A1AA] font-sans">{t('Efficiency', 'Efisiensi')}</span>
              <span className="text-[#FF9B45]">{activeCycle.efficiencyPct.toFixed(1)}%</span>
            </div>
          </div>
        </div>
      </Panel>

      <Panel
        title={t('Electromagnetic & Winding Parameters', 'Parameter Elektromagnetik & Lilitan')}
        subtitle="Hanselman Kt = 30 / (π · Kv) & Steinmetz Loss"
        action={<ResetButton title={t('Reset motor parameters', 'Reset parameter motor')} onClick={resetElectricMotorParams} />}
      >
        <div className="space-y-2.5">
          <NumberInputRow
            id="em-dia"
            label="Stator Outer Diameter"
            value={electricMotorParams.statorOuterDiaMm}
            defaultValue={activePreset.params.statorOuterDiaMm}
            unit="mm"
            min={28}
            max={380}
            step={5}
            onChange={(v) => updateElectricMotorParam('statorOuterDiaMm', v)}
          />
          <NumberInputRow
            id="em-stack"
            label="Active Stack Length"
            value={electricMotorParams.stackLengthMm}
            defaultValue={activePreset.params.stackLengthMm}
            unit="mm"
            min={15}
            max={300}
            step={5}
            onChange={(v) => updateElectricMotorParam('stackLengthMm', v)}
          />
          <NumberInputRow
            id="em-slots"
            label="Stator Slots"
            value={electricMotorParams.statorSlots}
            defaultValue={activePreset.params.statorSlots}
            unit="slots"
            min={6}
            max={72}
            step={3}
            onChange={(v) => updateElectricMotorParam('statorSlots', Math.round(v))}
          />
          <NumberInputRow
            id="em-poles"
            label="Magnet Pole Count"
            value={electricMotorParams.poleCount}
            defaultValue={activePreset.params.poleCount}
            health={health.fields.poleCount}
            unit="poles"
            min={2}
            max={56}
            step={2}
            onChange={(v) => updateElectricMotorParam('poleCount', Math.round(v))}
          />
          <NumberInputRow
            id="em-volt"
            label="DC Bus Voltage"
            value={electricMotorParams.busVoltageV}
            defaultValue={activePreset.params.busVoltageV}
            unit="V"
            min={12}
            max={900}
            step={12}
            onChange={(v) => updateElectricMotorParam('busVoltageV', v)}
          />
          <NumberInputRow
            id="em-kv"
            label="Motor Velocity Constant (Kv)"
            value={electricMotorParams.kvRpmPerVolt}
            defaultValue={activePreset.params.kvRpmPerVolt}
            unit="RPM/V"
            min={5}
            max={1200}
            step={5}
            onChange={(v) => updateElectricMotorParam('kvRpmPerVolt', v)}
          />
          <NumberInputRow
            id="em-curr"
            label="Max Phase Current"
            value={electricMotorParams.maxCurrentA}
            defaultValue={activePreset.params.maxCurrentA}
            unit="A"
            min={10}
            max={800}
            step={10}
            onChange={(v) => updateElectricMotorParam('maxCurrentA', v)}
          />
        </div>
      </Panel>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 lg:h-full lg:overflow-hidden">
      <h1 className="sr-only">
        {t('Electric Motor CAD & Electromagnetics Studio', 'Studio CAD Motor Listrik & Elektromagnetik')} ({activePreset.label})
      </h1>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 lg:overflow-y-auto lg:overscroll-contain">
          <div className="w-full shrink-0">
            <Suspense
              fallback={
                <div className="h-[340px] sm:h-[420px] bg-[#0D0D0D] border-b border-[#292929] flex items-center justify-center text-xs text-[#A1A1AA]">
                  {t('Loading 3D Electric Motor CAD...', 'Memuat CAD 3D Motor Listrik...')}
                </div>
              }
            >
              <ElectricMotorViewport
                mobileSettingsOpen={mobileSheetExpanded}
                onToggleMobileSettings={() => setMobileSheetExpanded((v) => !v)}
                actionBarRef={actionBarRef}
              />
            </Suspense>
          </div>

          <div className="shrink-0 bg-[#0D0D0D] border-t border-[#292929] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-caption font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  {t('Live Electric Motor Electromagnetics & IEEE 112 Limits', 'Elektromagnetik Motor Listrik & Batas IEEE 112 Langsung')}
                </span>
                <span
                  className={`px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border ${
                    isLiveOperating
                      ? 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]'
                      : 'border-[#292929] bg-[#141414] text-[#A1A1AA]'
                  }`}
                >
                  {isLiveOperating
                    ? `${t('LIVE RUN', 'OPERASI LANGSUNG')}: ${activeCycle.liveRpm.toLocaleString()} RPM (${t('Duty', 'Duty')} ${viewport.engineThrottlePct}%)`
                    : `${t('RATED POINT', 'TITIK RATING')}: ${designFull.liveRpm.toLocaleString()} RPM | ${electricMotorParams.busVoltageV} V`}
                </span>
              </div>
              <ProvenanceTag provenance="theoretical" compact />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
              <MetricCell
                label={t('Shaft Power', 'Daya Poros')}
                value={`${activeCycle.shaftPowerKw.toFixed(1)} kW`}
                unit={`${activeCycle.shaftPowerHp.toFixed(0)} hp`}
                subtext={`${activeCycle.powerDensityKwKg.toFixed(2)} kW/kg`}
              />
              <MetricCell
                label={t('Shaft Torque / Kt', 'Torsi Poros / Kt')}
                value={`${activeCycle.shaftTorqueNm.toFixed(1)} Nm`}
                subtext={`Kt ${activeCycle.ktNmPerA.toFixed(3)} Nm/A`}
              />
              <MetricCell
                label={t('Efficiency (IEEE 112)', 'Efisiensi (IEEE 112)')}
                value={`${activeCycle.efficiencyPct.toFixed(1)}%`}
                subtext={`Pin ${activeCycle.inputPowerKw.toFixed(1)} kW`}
                status={activeCycle.efficiencyPct >= 82 ? 'ok' : 'warning'}
              />
              <MetricCell
                label={t('Phase Current / Freq', 'Arus Fasa / Frek')}
                value={`${activeCycle.phaseCurrentA.toFixed(0)} A`}
                unit={`${activeCycle.electricalFreqHz.toFixed(0)} Hz`}
              />
              <MetricCell
                label={t('Winding Temp (Class H)', 'Suhu Lilitan (Class H)')}
                value={`${activeCycle.windingTempC.toFixed(0)} °C`}
                subtext={`Cu ${activeCycle.copperLossW.toFixed(0)} W | Fe ${activeCycle.coreLossW.toFixed(0)} W`}
                status={activeCycle.windingTempC <= 155 ? 'ok' : 'warning'}
              />
              <MetricCell
                label={t('Tip Speed / Cogging', 'Kecepatan Ujung / Cogging')}
                value={`${activeCycle.rotorTipSpeedMs.toFixed(1)} m/s`}
                subtext={`LCM(${electricMotorParams.statorSlots},${electricMotorParams.poleCount})=${activeCycle.coggingLcm}`}
                status={activeCycle.rotorTipSpeedMs <= 165 ? 'ok' : 'warning'}
              />
            </div>

            <div className="mt-2 pt-1.5 border-t border-[#292929] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-2xs font-mono-num text-[#B8B8B8]">
              <span>
                <strong className="text-[#00D9FF] font-sans">Input:</strong>{' '}
                {electricMotorParams.busVoltageV} V DC | {activeCycle.phaseCurrentA.toFixed(0)} A | {activeCycle.inputPowerKw.toFixed(1)} kW elec | {electricMotorParams.statorSlots}s{electricMotorParams.poleCount}p
              </span>
              <span>
                <strong className="text-[#28C78A] font-sans">Output:</strong>{' '}
                {activeCycle.liveRpm.toLocaleString()} RPM | {activeCycle.shaftTorqueNm.toFixed(1)} Nm | {activeCycle.shaftPowerKw.toFixed(1)} kW mech | {activeCycle.efficiencyPct.toFixed(1)}% eff
              </span>
            </div>
          </div>
        </div>

        {isDesktop ? (
          <StudioInspectorSidebar
            ariaLabel={t('Electric Motor Properties Inspector', 'Inspektur Properti Motor Listrik')}
            title={t('Electric Motor Inspector', 'Inspektur Motor Listrik')}
            collapsed={Boolean(preferences.inspectorCollapsed)}
            widthMode={preferences.inspectorWidth ?? 'standard'}
            onToggleCollapsed={() =>
              updatePreferences({ inspectorCollapsed: !preferences.inspectorCollapsed })
            }
          >
            {inspectorContent}
          </StudioInspectorSidebar>
        ) : null}
      </div>
      {!isDesktop && (
        <MobileStudioSettingsDrawer
          id="motor-mobile-settings-panel"
          open={mobileSheetExpanded}
          title={t('Electric Motor Parameters & Spec', 'Parameter & Spesifikasi Motor Listrik')}
          anchorRef={actionBarRef}
          onClose={() => setMobileSheetExpanded(false)}
        >
          {inspectorContent}
        </MobileStudioSettingsDrawer>
      )}
    </div>
  );
}
