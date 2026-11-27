import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Compass,
  HelpCircle,
  Ruler,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildInitialMeasurementInput,
  computeGUMUncertainty,
  computeTdcBisection,
  getHomeWorkshopScenarios,
  getMeasurementInstruments,
  getMetrologyScientificReferences,
  getWorkshopImplementationPhases,
  solveCustomCamFromMeasurements,
  type CamReferenceDiagramId,
  type MeasurementToolKitId,
  type WorkshopMeasurementInput,
  type WorkshopMeasurementMode,
} from '@/modules/camshaft/camMetrology';
import { useLanguage } from '@/core/i18n';
import type { CamshaftDesignParams, CamUnitSystem } from '@/modules/camshaft/types';
import { AlertBanner, CadDropdown, Modal } from '@/components/ui/CadPrimitives';
import { MathFormula, MathSymbol } from '@/components/ui/MathFormula';
import { CamReferenceDiagram } from './CamshaftReferenceDiagrams';

export function MetrologyTooltipButton({
  title,
  summary,
  recommendedTool,
  howToUse,
  implementationSteps,
  fallbackSingleTool,
  sourceCitation,
  diagramId,
}: {
  title: string;
  summary?: string;
  recommendedTool: string;
  howToUse: string;
  implementationSteps?: string[];
  fallbackSingleTool: string;
  sourceCitation: string;
  diagramId?: CamReferenceDiagramId;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!rootRef.current?.contains(target) && !dialogRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const dialogNode = open ? (
    <div
      ref={dialogRef}
      role="dialog"
      aria-label={t(`Measurement Guide: ${title}`, `Tooltip Ukur: ${title}`)}
      className="animate-craftlab-modal-in fixed inset-x-3 bottom-4 sm:inset-auto sm:right-6 sm:bottom-6 sm:w-[420px] max-h-[82dvh] overflow-y-auto z-[85] bg-[#0D1014] border border-[#00D9FF]/70 rounded-[3px] p-3 shadow-2xl text-caption space-y-2 text-left"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[#292929] pb-1.5">
        <span className="font-semibold text-[#00D9FF] leading-tight">{title}</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={t('Close tooltip', 'Tutup tooltip')}
          className="cursor-pointer p-1 -m-1 rounded-[2px] text-[#94A3B8] hover:text-[#F5F5F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00D9FF] shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {summary && (
        <div className="bg-[#11151B] border border-[#1E293B] rounded-[2px] p-1.5">
          <span className="text-[#94A3B8] block text-2xs uppercase">
            {t('Function & Effect:', 'Fungsi & Pengaruh:')}
          </span>
          <span className="text-[#E2E8F0] block text-justify leading-relaxed">{summary}</span>
        </div>
      )}

      {diagramId && <CamReferenceDiagram diagramId={diagramId} compact />}

      <div>
        <span className="text-[#A1A1AA] block text-2xs uppercase">
          {t('Recommended Tool:', 'Alat Rekomendasi:')}
        </span>
        <span className="text-[#F5F5F5] block text-justify leading-relaxed">{recommendedTool}</span>
      </div>

      <div>
        <span className="text-[#A1A1AA] block text-2xs uppercase">
          {t('How to Measure / Use:', 'Cara Ukur / Cara Pakai:')}
        </span>
        <span className="text-[#D4D4D4] block text-justify leading-relaxed">{howToUse}</span>
      </div>

      {implementationSteps && implementationSteps.length > 0 && (
        <div className="bg-[#0B1117] border border-[#00D9FF]/35 rounded-[2px] p-1.5 space-y-1">
          <span className="text-[#00D9FF] font-semibold block text-2xs uppercase">
            {t('Workshop Implementation Steps:', 'Langkah Implementasi Bengkel:')}
          </span>
          <ol className="list-decimal pl-4 space-y-0.5 text-[#D4D4D4] text-justify leading-relaxed">
            {implementationSteps.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>
      )}

      <div className="bg-[#111914] border border-[#28C78A]/40 rounded-[2px] p-1.5">
        <span className="text-[#28C78A] font-semibold block text-2xs uppercase">
          {t('If Home Garage / Single Tool Only:', 'Jika Bengkel Rumahan / 1 Alat:')}
        </span>
        <span className="text-[#D1FAE5] block text-justify leading-relaxed">{fallbackSingleTool}</span>
      </div>

      <div className="text-2xs font-mono-num text-[#F2B84B] border-t border-[#292929] pt-1">
        {t('Source:', 'Sumber:')} {sourceCitation}
      </div>
    </div>
  ) : null;

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t(`Measurement tool & guide: ${title}`, `Info alat & cara ukur: ${title}`)}
        title={t(
          `Measurement guide, implementation & reference: ${title}`,
          `Cara ukur, implementasi & referensi: ${title}`
        )}
        className={`cursor-pointer inline-flex items-center justify-center w-5 h-5 rounded-full border transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00D9FF] focus-visible:outline-offset-1 ${
          open
            ? 'border-[#00D9FF] bg-[#00D9FF]/20 text-[#00D9FF]'
            : 'border-[#333333] bg-[#141414] text-[#94A3B8] hover:border-[#00D9FF]/70 hover:text-[#00D9FF]'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {dialogNode && (typeof document !== 'undefined' ? createPortal(dialogNode, document.body) : dialogNode)}
    </div>
  );
}

export function CamshaftMetrologyGuideModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { language, t } = useLanguage();
  const [tab, setTab] = useState<'tools' | 'implementation' | 'sop' | 'home_workshop' | 'references'>('tools');
  const [selectedToolId, setSelectedToolId] = useState<MeasurementToolKitId>('caliper_vernier_005');
  const [tdcCwDeg, setTdcCwDeg] = useState(28);
  const [tdcCcwDeg, setTdcCcwDeg] = useState(-32);

  const instruments = useMemo(() => getMeasurementInstruments(language), [language]);
  const implementationPhases = useMemo(
    () => getWorkshopImplementationPhases(language),
    [language]
  );
  const workshopScenarios = useMemo(() => getHomeWorkshopScenarios(language), [language]);
  const references = useMemo(() => getMetrologyScientificReferences(language), [language]);

  const gum = useMemo(
    () => computeGUMUncertainty(selectedToolId, language),
    [selectedToolId, language]
  );
  const bisection = useMemo(
    () => computeTdcBisection(tdcCwDeg, tdcCcwDeg, language),
    [tdcCwDeg, tdcCcwDeg, language]
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(
        'Camshaft Metrology Guide, Workshop Steps & References (ISO / GUM / SAE)',
        'Panduan Metrologi Camshaft, Langkah Implementasi & Referensi (ISO / GUM / SAE)'
      )}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-3 text-xs">
        <div
          className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 border-b border-[#292929] pb-2"
          role="tablist"
          aria-label={t('Camshaft Measurement & Metrology Guide Sections', 'Kategori Panduan Alat dan Ukur Camshaft')}
        >
          {(
            [
              { id: 'tools', label: t('Tools & ISO Standards', 'Alat & Standar ISO'), icon: Ruler },
              {
                id: 'implementation',
                label: t('Workshop Steps & Diagrams', 'Langkah Implementasi & Gambar'),
                icon: ClipboardList,
              },
              { id: 'sop', label: t('SOP & TDC/GUM Calculators', 'SOP & Kalkulator TDC/GUM'), icon: Calculator },
              { id: 'home_workshop', label: t('Home Garage / 1 Tool', 'Bengkel Rumahan / 1 Alat'), icon: Wrench },
              { id: 'references', label: t('Scientific References & Manuals', 'Sumber Ilmiah & Manual'), icon: BookOpen },
            ] as const
          ).map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`w-full sm:w-auto min-h-[34px] sm:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-[2px] border font-medium text-center leading-tight ${
                  idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                } ${
                  tab === item.id
                    ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                    : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'tools' && (
          <div className="space-y-2.5">
            <AlertBanner
              tone="info"
              title={t('Tool Accuracy Under International Standards', 'Akurasi Alat Berdasarkan Standar Internasional')}
              message={t(
                'Choosing between a vernier/digital caliper, outside micrometer, or dial gauge governs expanded measurement uncertainty (U95, k=2) under JCGM 100:2008 GUM. Calipers are suitable for tuning/regrind setup; auditing OEM 0.03 mm wear limits requires an ISO 3611 micrometer.',
                'Pemilihan jangka sorong vs mikrometer vs dial gauge memengaruhi batas ketidakpastian (U95, k=2) menurut JCGM 100:2008 GUM. Untuk sekadar blueprint tuning/papas awal, jangka sorong memadai; untuk audit keausan 0.03 mm pabrikan, gunakan mikrometer ISO 3611.'
              )}
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {instruments.map((inst) => (
                <div
                  key={inst.id}
                  className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-2.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[#F5F5F5]">{inst.name}</div>
                    <span className="shrink-0 px-1.5 py-0.5 text-2xs rounded-[2px] border border-[#00D9FF]/50 bg-[#00D9FF]/10 text-[#00D9FF]">
                      {inst.tierLabel}
                    </span>
                  </div>
                  <div className="text-caption font-mono-num text-[#28C78A]">{inst.accuracySummary}</div>
                  <div className="text-2xs font-mono-num text-[#F2B84B]">{inst.standardRef}</div>
                  <div>
                    <span className="text-2xs uppercase text-[#A1A1AA] block">
                      {t('Can Measure:', 'Dapat Mengukur:')}
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#D4D4D4]">
                      {inst.canMeasure.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <span className="text-2xs uppercase text-[#EF4444] block">
                      {t('Metrology Limitations:', 'Batasan Metrologi:')}
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#FCA5A5]">
                      {inst.limitations.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="text-2xs text-[#94A3B8] border-t border-[#292929] pt-1">
                    {t('Source:', 'Sumber:')} {inst.sourceCitation}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#292929] space-y-2">
              <div className="font-semibold text-[#00D9FF]">
                {t(
                  'Advanced Valvetrain Engineering Diagrams (6 CAD Guides)',
                  'Referensi Visual Fitur Teknik Lanjutan (6 Diagram CAD)'
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <CamReferenceDiagram diagramId="automotive_poly_nose" />
                <CamReferenceDiagram diagramId="asymmetric_flank_ratio" />
                <CamReferenceDiagram diagramId="eccentric_oscillating_follower" />
                <CamReferenceDiagram diagramId="spring_heights_coilbind" />
                <CamReferenceDiagram diagramId="quasistatic_float_kinematics" />
                <CamReferenceDiagram diagramId="piston_cam_live_link" />
              </div>
            </div>
          </div>
        )}

        {tab === 'implementation' && (
          <div className="space-y-3">
            <AlertBanner
              tone="info"
              title={t(
                'Complete Custom Camshaft Workshop Flow (5 Phases)',
                'Alur Lengkap Implementasi Custom Camshaft di Bengkel (5 Tahap)'
              )}
              message={t(
                'Follow these 5 phases from measuring the stock cam, checking Regrind (Base Circle Drop) vs Hardface Weld-Up, CNC/copy-cam grinding with the per-degree dial table, degreeing True TDC on the engine, to mandatory Clay PTV & Coil Bind checks.',
                'Ikuti 5 tahap dari pengukuran cam standar, analisa Papas (Base Circle Drop) vs Tambah Daging Las (Weld-Up), eksekusi copy-cam/CNC dengan tabel dial, dial timing True TDC di mesin, hingga uji wajib Clay PTV & Coil Bind.'
              )}
            />
            <div className="space-y-3">
              {implementationPhases.map((phase) => (
                <div
                  key={phase.id}
                  className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#292929] pb-1.5">
                    <div>
                      <div className="font-semibold text-[#00D9FF]">
                        {t('Step', 'Tahap')} {phase.phaseNumber}: {phase.title}
                      </div>
                      <div className="text-caption text-[#94A3B8]">{phase.subtitle}</div>
                    </div>
                    <span className="text-2xs font-mono-num px-1.5 py-0.5 border border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A] rounded-[2px]">
                      {t('Phase', 'Fase')} #{phase.phaseNumber}
                    </span>
                  </div>

                  <CamReferenceDiagram diagramId={phase.diagramId} />

                  <div className="text-caption">
                    <span className="text-[#A1A1AA] uppercase text-2xs block">
                      {t('Tools Required:', 'Alat Dibutuhkan:')}
                    </span>
                    <span className="text-[#F5F5F5] block text-justify leading-relaxed">{phase.toolsRequired}</span>
                  </div>

                  <div>
                    <span className="text-[#A1A1AA] uppercase text-2xs block mb-0.5">
                      {t('Workshop Procedure:', 'Langkah Kerja di Bengkel:')}
                    </span>
                    <ol className="list-decimal pl-4 space-y-0.5 text-[#D4D4D4] text-justify leading-relaxed">
                      {phase.steps.map((st, idx) => (
                        <li key={idx}>{st}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="bg-[#1A1209] border border-[#F2B84B]/45 rounded-[2px] p-2 text-caption text-[#FDE68A] text-justify leading-relaxed">
                    <span className="font-semibold uppercase text-2xs block text-[#F2B84B]">
                      {t('Mandatory Safety Gate:', 'Pagar Keselamatan (Mandatory Gate):')}
                    </span>
                    {phase.safetyGate}
                  </div>

                  <div className="text-2xs font-mono-num text-[#94A3B8]">
                    {t('Source:', 'Sumber:')} {phase.sourceCitation}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#292929] space-y-2">
              <div className="font-semibold text-[#00D9FF]">
                {t(
                  'Advanced Valvetrain Engineering Diagrams (6 CAD Guides)',
                  'Referensi Visual Fitur Teknik Lanjutan (6 Diagram CAD)'
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <CamReferenceDiagram diagramId="automotive_poly_nose" />
                <CamReferenceDiagram diagramId="asymmetric_flank_ratio" />
                <CamReferenceDiagram diagramId="eccentric_oscillating_follower" />
                <CamReferenceDiagram diagramId="spring_heights_coilbind" />
                <CamReferenceDiagram diagramId="quasistatic_float_kinematics" />
                <CamReferenceDiagram diagramId="piston_cam_live_link" />
              </div>
            </div>
          </div>
        )}

        {tab === 'sop' && (
          <div className="space-y-3">
            {/* Reference Visual Guides for Caliper & Dial SOP */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <CamReferenceDiagram diagramId="caliper_lobe_measure" />
              <CamReferenceDiagram diagramId="dial_degree_wheel" />
            </div>

            {/* Interactive JCGM 100:2008 GUM Uncertainty Calculator */}
            <div className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-[#00D9FF]">
                    {t(
                      'GUM Measurement Uncertainty Calculator (JCGM 100:2008 Sec. 4.3.7)',
                      'Kalkulator Ketidakpastian Pengukuran GUM (JCGM 100:2008 Sec. 4.3.7)'
                    )}
                  </h3>
                  <p className="text-caption text-[#A1A1AA]">
                    {t(
                      'Type B rectangular evaluation',
                      'Evaluasi Tipe B distribusi segiempat'
                    )}{' '}
                    <MathFormula expr="u = a / sqrt(3)" variant="inline" />{' '}
                    {t(
                      'for two-point subtraction Cam Lift =',
                      'untuk pengurangan dua titik Cam Lift ='
                    )}{' '}
                    <MathFormula expr="H_total - D_base" variant="inline" />.
                  </p>
                </div>
                <CadDropdown
                  ariaLabel={t(
                    'Select Instrument for GUM Uncertainty',
                    'Pilih Alat Ukur untuk Kalkulasi GUM'
                  )}
                  value={selectedToolId}
                  options={[
                    {
                      value: 'caliper_vernier_005',
                      label: t('Manual Vernier Caliper 0.05 mm', 'Jangka Sorong Manual 0.05 mm'),
                    },
                    {
                      value: 'caliper_digital_001',
                      label: t('Digital Caliper 0.01 mm', 'Jangka Sorong Digital 0.01 mm'),
                    },
                    {
                      value: 'micrometer_iso3611',
                      label: t('Outside Micrometer ISO 3611 Class 2', 'Mikrometer Luar ISO 3611 Class 2'),
                    },
                    {
                      value: 'dial_degree_wheel',
                      label: t('Dial Gauge 0.01 + Degree Wheel', 'Dial Gauge 0.01 + Busur Derajat'),
                    },
                  ]}
                  onChange={(v) => setSelectedToolId(v)}
                  className="w-full sm:w-64"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-num text-caption">
                <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
                  <span className="block text-2xs text-[#A1A1AA] font-sans"><MathSymbol symbol="u_spec" /> (MPE/√3)</span>
                  <span className="text-[#F5F5F5]">{gum.uSpecMm.toFixed(4)} mm</span>
                </div>
                <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
                  <span className="block text-2xs text-[#A1A1AA] font-sans"><MathSymbol symbol="u_res" /> + Parallax</span>
                  <span className="text-[#F5F5F5]">
                    {Math.hypot(gum.uResolutionMm, gum.uParallaxMm).toFixed(4)} mm
                  </span>
                </div>
                <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
                  <span className="block text-2xs text-[#A1A1AA] font-sans"><MathSymbol symbol="u_c" />(Lift = H − B)</span>
                  <span className="text-[#00D9FF]">{gum.uCombinedLiftMm.toFixed(4)} mm</span>
                </div>
                <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
                  <span className="block text-2xs text-[#A1A1AA] font-sans">Expanded U95 (k=2)</span>
                  <span className={gum.suitableForOemWearLimit ? 'text-[#28C78A]' : 'text-[#F2B84B]'}>
                    ±{gum.expandedU95LiftMm.toFixed(3)} mm
                  </span>
                </div>
              </div>
              <div className="text-caption flex items-center gap-2 text-[#D4D4D4]">
                {gum.suitableForOemWearLimit ? (
                  <CheckCircle2 className="w-4 h-4 text-[#28C78A] shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#F2B84B] shrink-0" aria-hidden="true" />
                )}
                <span>
                  {gum.verdict} | {t('Angle:', 'Sudut:')} {gum.angularUncertaintyDegCA}
                </span>
              </div>
            </div>

            {/* Interactive Piston-Stop TDC Bisection Calculator */}
            <div className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#FF9B45]">
                <Compass className="w-4 h-4" aria-hidden="true" />
                <span>
                  {t(
                    'Piston-Stop Bisection True TDC Calculator (A. Graham Bell / COMP Cams)',
                    'Kalkulator True TDC Biseksi Piston Stop (A. Graham Bell / COMP Cams)'
                  )}
                </span>
              </div>
              <p className="text-caption text-[#A1A1AA] text-justify leading-relaxed">
                {t(
                  'Never rely solely on factory flywheel/stator T-marks when degreeing cams. Thread a piston stop bolt into the spark plug hole, bar the crank clockwise to stop (Deg_1), then counter-clockwise to stop (Deg_2).',
                  'Jangan andalkan tanda spul/magnet standar pabrik saat dial cam. Gunakan baut piston stop di lubang busi, putar kruk as searah jarum jam hingga mentok (Deg_1), lalu putar balik berlawanan arah hingga mentok (Deg_2).'
                )}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end font-mono-num">
                <label className="block text-caption">
                  <span className="text-[#A1A1AA] block mb-1">
                    {t('Deg_1 Clockwise (CW)', 'Deg_1 Searah (CW)')}
                  </span>
                  <input
                    type="number"
                    value={tdcCwDeg}
                    onChange={(e) => setTdcCwDeg(Number(e.target.value))}
                    className="w-full bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-[#F5F5F5]"
                  />
                </label>
                <label className="block text-caption">
                  <span className="text-[#A1A1AA] block mb-1">
                    {t('Deg_2 Counter-CW (CCW)', 'Deg_2 Berlawanan (CCW)')}
                  </span>
                  <input
                    type="number"
                    value={tdcCcwDeg}
                    onChange={(e) => setTdcCcwDeg(Number(e.target.value))}
                    className="w-full bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-[#F5F5F5]"
                  />
                </label>
                <div className="bg-[#141414] border border-[#FF9B45]/50 px-2.5 py-1.5 rounded-[2px] text-[#FF9B45]">
                  <span className="block text-2xs text-[#A1A1AA] font-sans">
                    {t('True TDC Correction', 'Koreksi True TDC')}
                  </span>
                  <span className="font-semibold">{bisection.tdcMidpointDeg} degCA</span>
                </div>
              </div>
              <div className="text-caption font-mono-num text-[#CBD5E1]">{bisection.formulaText}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                <CamReferenceDiagram diagramId="tdc_piston_stop" />
                <CamReferenceDiagram diagramId="rocker_ratio_geometry" />
              </div>
            </div>

            {/* Step-by-step Physical Camshaft Measurement SOP */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {instruments.slice(0, 4).map((inst) => (
                <div key={`sop_${inst.id}`} className="bg-[#0B0D10] border border-[#292929] p-2.5 rounded-[3px] space-y-1">
                  <div className="font-semibold text-[#F5F5F5]">{inst.name}</div>
                  <ol className="list-decimal pl-4 space-y-0.5 text-[#D4D4D4]">
                    {inst.howToUse.map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#292929] space-y-2">
              <div className="font-semibold text-[#00D9FF]">
                {t(
                  'Advanced Valvetrain Engineering Diagrams (6 CAD Guides)',
                  'Referensi Visual Fitur Teknik Lanjutan (6 Diagram CAD)'
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <CamReferenceDiagram diagramId="automotive_poly_nose" />
                <CamReferenceDiagram diagramId="asymmetric_flank_ratio" />
                <CamReferenceDiagram diagramId="eccentric_oscillating_follower" />
                <CamReferenceDiagram diagramId="spring_heights_coilbind" />
                <CamReferenceDiagram diagramId="quasistatic_float_kinematics" />
                <CamReferenceDiagram diagramId="piston_cam_live_link" />
              </div>
            </div>
          </div>
        )}

        {tab === 'home_workshop' && (
          <div className="space-y-2.5">
            {workshopScenarios.map((sc) => (
              <div
                key={sc.id}
                className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-[#00D9FF]">{sc.title}</h3>
                  <span className="text-2xs font-mono-num px-1.5 py-0.5 border border-[#292929] bg-[#141414] text-[#F2B84B] rounded-[2px]">
                    {sc.toolsAvailable}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div>
                    <span className="text-2xs uppercase text-[#28C78A] font-semibold block">
                      {t('Accurately Measurable:', 'Yang Bisa Diukur Akurat:')}
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#D4D4D4]">
                      {sc.capableOutputs.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <span className="text-2xs uppercase text-[#F2B84B] font-semibold block">
                      {t('Limitations & Workarounds:', 'Batasan & Solusi Alternatif:')}
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#CBD5E1]">
                      {sc.notPossibleDirect.map((n, idx) => (
                        <li key={idx}>{n}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="bg-[#111418] border border-[#292929] p-2 rounded-[2px] space-y-1 text-justify leading-relaxed">
                  <span className="text-2xs uppercase text-[#A1A1AA] block">
                    {t('Practical Workflow:', 'Langkah Kerja Praktis:')}
                  </span>
                  {sc.workflowSteps.map((w, idx) => (
                    <div key={idx} className="text-[#D4D4D4]">
                      {w}
                    </div>
                  ))}
                  <div className="text-[#28C78A] pt-1 border-t border-[#292929]">
                    {t('Workshop Tip:', 'Tips Bengkel:')} {sc.workaroundTip}
                  </div>
                </div>

                <div className="text-2xs font-mono-num text-[#94A3B8]">
                  {t('Accuracy:', 'Akurasi:')} {sc.accuracyNote} | {t('Source:', 'Sumber:')} {sc.sourceCitation}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'references' && (
          <div className="space-y-2">
            {references.map((r) => (
              <div
                key={r.id}
                className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-2.5 space-y-0.5"
              >
                <div className="font-mono-num text-caption font-semibold text-[#00D9FF]">
                  {r.code}
                </div>
                <div className="font-medium text-[#F5F5F5]">{r.title}</div>
                <div className="text-[#9CA3AF]">{r.scope}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

const MEASURE_DRAFT_STORAGE_KEY = 'craftlab.camshaftMeasureDraft.v1';

export function CustomWorkshopMeasurementPanel({
  currentParams,
  unitSystem,
  onApplyMeasuredParams,
  onOpenMetrologyGuide,
}: {
  currentParams: CamshaftDesignParams;
  unitSystem: CamUnitSystem;
  onApplyMeasuredParams: (nextParams: CamshaftDesignParams) => void;
  onOpenMetrologyGuide: () => void;
}) {
  const { language, t } = useLanguage();
  const [input, setInput] = useState<WorkshopMeasurementInput>(() => {
    const base = buildInitialMeasurementInput(currentParams);
    try {
      if (typeof window === 'undefined' || !window.localStorage) return base;
      const raw = window.localStorage.getItem(MEASURE_DRAFT_STORAGE_KEY);
      if (!raw) return base;
      return { ...base, ...(JSON.parse(raw) as Partial<WorkshopMeasurementInput>) };
    } catch {
      return base;
    }
  });
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(MEASURE_DRAFT_STORAGE_KEY, JSON.stringify(input));
    } catch {
      // ignore
    }
  }, [input]);

  // Keep synced when user switches target engine architecture before typing
  const resetFromActive = () => {
    const fresh = buildInitialMeasurementInput(currentParams, input.toolId, input.mode);
    setInput(fresh);
    setAppliedBanner(null);
  };

  const isImp = unitSystem === 'imperial';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const lenUnit = isImp ? 'in' : 'mm';
  const toDisp = (mm: number) => Number((mm * lenScale).toFixed(isImp ? 4 : 2));
  const fromDisp = (v: number) => (isImp ? v * 25.4 : v);

  const result = useMemo(
    () => solveCustomCamFromMeasurements(input, currentParams, language),
    [input, currentParams, language]
  );

  const setNum = (key: keyof WorkshopMeasurementInput, val: number) => {
    if (!Number.isFinite(val)) return;
    setInput((prev) => ({ ...prev, [key]: val }));
    setAppliedBanner(null);
  };

  return (
    <div className="space-y-2.5 text-xs">
      <div className="grid grid-cols-2 gap-1.5 w-full">
        <button
          type="button"
          onClick={onOpenMetrologyGuide}
          className="w-full min-h-[32px] inline-flex items-center justify-center gap-1 px-2 py-1 text-2xs font-medium rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/12 text-[#00D9FF] hover:bg-[#00D9FF]/20 text-center"
        >
          <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('Tool Guide & 1-Tool Garage', 'Panduan Alat & Bengkel 1 Alat')}</span>
        </button>
        <button
          type="button"
          onClick={resetFromActive}
          className="w-full min-h-[32px] inline-flex items-center justify-center px-2 py-1 text-2xs rounded-[2px] border border-[#292929] bg-[#141414] text-[#CBD5E1] hover:border-[#00D9FF] text-center"
        >
          {t('Copy Active Engine Values', 'Salin Angka Mesin Aktif')}
        </button>
      </div>

      {/* Instrument Selector & Live GUM U95 Badge */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-2xs uppercase tracking-wider text-[#A1A1AA]">
            {t('Available Measuring Instrument', 'Alat Ukur yang Tersedia')}
          </span>
          <MetrologyTooltipButton
            title={t('Measuring Tool Selection', 'Pemilihan Alat Ukur')}
            summary={t(
              'Instrument accuracy sets GUM expanded uncertainty (U95) when subtracting H_total - D_base for actual Cam Lift.',
              'Pemilihan alat ukur memengaruhi ketidakpastian GUM (U95) saat mengurangi H_total - D_base untuk menghitung Cam Lift aktual.'
            )}
            diagramId="caliper_lobe_measure"
            recommendedTool={t(
              'ISO 3611 Micrometer (wear limits) + 0.01 mm Dial Gauge + >= 180 mm Wheel.',
              'Mikrometer ISO 3611 (dimensi aus) + Dial Gauge 0.01 mm + Busur >= 180 mm.'
            )}
            howToUse={t(
              'Choose the instrument available in your workshop so GUM (U95) uncertainty is computed accurately.',
              'Pilih alat sesuai yang ada di bengkel agar ketidakpastian GUM (U95) dihitung akurat.'
            )}
            implementationSteps={
              language === 'id'
                ? [
                    'Pilih instrumen yang dipakai untuk mengukur noken as fisik.',
                    'Pastikan bidang ukur bersih dari oli dan cek titik nol alat sebelum mengukur.',
                  ]
                : [
                    'Select the measuring tool used on your physical camshaft.',
                    'Clean all oil/debris from anvil faces and verify zero before logging dimensions.',
                  ]
            }
            fallbackSingleTool={t(
              'If you only have 1 caliper, pick 0.05 mm Vernier or 0.01 mm Digital Caliper and use H & Base mode.',
              'Jika cuma ada 1 Jangka Sorong (Sigmat), pilih Jangka Sorong 0.05 mm atau 0.01 mm lalu pakai mode H & Base.'
            )}
            sourceCitation="ISO 13385-1:2019, ISO 3611:2023, ISO 463:2006, JCGM 100:2008 GUM"
          />
        </div>
        <CadDropdown
          ariaLabel={t('Workshop Measurement Instrument', 'Alat Ukur Bengkel')}
          value={input.toolId}
          options={[
            {
              value: 'caliper_vernier_005',
              label: t('Manual Vernier Caliper 0.05 mm (ISO 13385-1)', 'Jangka Sorong Manual 0.05 mm (ISO 13385-1)'),
            },
            {
              value: 'caliper_digital_001',
              label: t('Digital Caliper 0.01 mm (ISO 13385-1)', 'Jangka Sorong Digital 0.01 mm (ISO 13385-1)'),
            },
            {
              value: 'micrometer_iso3611',
              label: t('Outside Micrometer (ISO 3611 Class 2)', 'Mikrometer Luar (ISO 3611 Class 2)'),
            },
            {
              value: 'dial_degree_wheel',
              label: t('Dial Gauge + Degree Wheel (ISO 463 / Bell)', 'Dial Gauge + Busur Derajat (ISO 463 / Bell)'),
            },
          ]}
          onChange={(tool) => setInput((prev) => ({ ...prev, toolId: tool }))}
        />
        <div className="mt-1 text-2xs font-mono-num text-[#F2B84B] bg-[#141108] border border-[#F2B84B]/30 px-2 py-1 rounded-[2px]">
          GUM {result.uncertainty.standardRef}: U95 Lift = +/-{result.uncertainty.expandedU95LiftMm.toFixed(3)} mm
        </div>
      </div>

      {/* Mode Switch */}
      <div>
        <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
          {t('Workshop Measurement Method', 'Metode Pengukuran Bengkel')}
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'caliper_only', label: t('Caliper (H & Base)', 'Sigmat (H & Base)') },
              { id: 'dial_degree_wheel', label: t('Dial + Wheel', 'Dial + Busur') },
              { id: 'multipoint_dial', label: t('Dial 4-Pt Spline', 'Dial 4-Titik Spline') },
            ] as Array<{ id: WorkshopMeasurementMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setInput((prev) => ({ ...prev, mode: m.id }))}
              className={`min-h-[30px] px-1.5 py-1 text-2xs font-medium rounded-[2px] border text-center leading-tight ${
                input.mode === m.id
                  ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Physical Measurements Grid (Always Available with Caliper) */}
      <div className="grid grid-cols-2 gap-1.5 bg-[#0A0C0F] border border-[#292929] p-2 rounded-[2px]">
        <div>
          <div className="flex items-center justify-between mb-0.5">
            <label htmlFor="meas-dbase" className="text-2xs text-[#CBD5E1]">
              Base Circle ({lenUnit})
            </label>
            <MetrologyTooltipButton
              title={t('Base Circle (D_base)', 'Lingkaran Dasar (D_base)')}
              summary={t(
                'Neutral heel diameter when valves are closed. Base circle drop permits wider duration profiles on OEM forgings.',
                'Diameter punggung netral cam saat klep menutup penuh. Penurunan D_base adalah kunci agar profil durasi lebih gemuk bisa dipapas dari cam standar.'
              )}
              diagramId="caliper_lobe_measure"
              recommendedTool={t('Outside micrometer or flat caliper jaws.', 'Mikrometer luar atau rahang datar Jangka Sorong.')}
              howToUse={t(
                'Measure the circular heel diameter 90 deg away from the lobe nose peak.',
                'Ukur diameter punggung cam yang bulat sempurna (90 deg dari puncak bubungan).'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Putar cam hingga hidung mengarah lurus ke samping (90 deg dari rahang jangka sorong).',
                      'Jepit punggung yang halus di 3 posisi sejajar; selisih > 0.10 mm menandakan cam pernah dipapas tidak rata.',
                    ]
                  : [
                      'Rotate the lobe nose sideways (90 deg perpendicular to jaws).',
                      'Measure across smooth heel points at 3 spots; > 0.10 mm runout indicates uneven prior regrinding.',
                    ]
              }
              fallbackSingleTool={t(
                'Clean off oil and average 3 readings using the flat caliper jaws.',
                'Cukup pakai rahang datar Sigmat, bersihkan oli dahulu dan ukur 3 titik lalu ambil rata-ratanya.'
              )}
              sourceCitation="ISO 13385-1:2019 & ISO 3611:2023"
            />
          </div>
          <input
            id="meas-dbase"
            type="number"
            step={isImp ? 0.002 : 0.05}
            value={toDisp(input.baseCircleDiameterMm)}
            onChange={(e) => setNum('baseCircleDiameterMm', fromDisp(Number(e.target.value)))}
            className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-0.5">
            <label htmlFor="meas-lobe-w" className="text-2xs text-[#CBD5E1]">
              {t('Lobe Width W', 'Lebar Lobe W')} ({lenUnit})
            </label>
            <MetrologyTooltipButton
              title={t('Lobe Width (W)', 'Lebar Bubungan (W)')}
              recommendedTool={t('Caliper or Outside Micrometer.', 'Jangka Sorong atau Mikrometer.')}
              howToUse={t(
                'Span the two flat sides of the cam lobe for Hertzian line-contact stress.',
                'Jepit kedua sisi samping bubungan cam untuk menghitung tegangan kontak Hertz.'
              )}
              fallbackSingleTool={t('Use standard outside caliper jaws.', 'Gunakan rahang luar jangka sorong standar.')}
              sourceCitation="Shigley Hertzian Line Contact (L = W)"
            />
          </div>
          <input
            id="meas-lobe-w"
            type="number"
            step={isImp ? 0.01 : 0.1}
            value={toDisp(input.lobeWidthMm)}
            onChange={(e) => setNum('lobeWidthMm', fromDisp(Number(e.target.value)))}
            className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-0.5">
            <label htmlFor="meas-hin" className="text-2xs text-[#38BDF8]">
              {t('Overall IN H', 'Tinggi Total IN')} ({lenUnit})
            </label>
            <MetrologyTooltipButton
              title={t('Intake Overall Lobe Height (H_in)', 'Tinggi Total Lobe Intake (H_in)')}
              summary={t(
                'Heel-to-nose height governing net Cam Lift = H_in - D_base.',
                'Tinggi ujung nose ke punggung base circle. Menentukan Cam Lift murni = H_in - D_base.'
              )}
              diagramId="caliper_lobe_measure"
              recommendedTool={t(
                'ISO 3611 Outside Micrometer (service checks) or Digital Caliper.',
                'Mikrometer Luar ISO 3611 (untuk limit servis) atau Sigmat Digital.'
              )}
              howToUse={t(
                'Measure straight from base circle heel to Intake nose peak; CraftLab computes Lift = H_in - D_base.',
                'Ukur jarak total dari punggung base circle lurus ke puncak hidung Intake. CraftLab otomatis menghitung Lift = H_in - D_base.'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Jepit sejajar tepat antara puncak tertinggi hidung cam dan sisi punggung berlawanan.',
                      'Cari nilai pembacaan maksimum saat menggeser rahang perlahan.',
                    ]
                  : [
                      'Align flat jaws perpendicularly between lobe crest and opposite base heel.',
                      'Rock slightly to find the true maximum reading.',
                    ]
              }
              fallbackSingleTool={t(
                'Keep caliper jaws parallel and flush across the peak and heel to avoid skew.',
                'Dengan 1 Jangka Sorong, pastikan bidang rahang sejajar rata pada puncak hidung dan punggung agar tidak selisih miring.'
              )}
              sourceCitation="Honda K1A / Suzuki FU150SC Cam Lobe Height Method"
            />
          </div>
          <input
            id="meas-hin"
            type="number"
            step={isImp ? 0.002 : 0.05}
            value={toDisp(input.totalLobeHeightInMm)}
            onChange={(e) => setNum('totalLobeHeightInMm', fromDisp(Number(e.target.value)))}
            className="w-full font-mono-num bg-[#141414] border border-[#38BDF8]/40 rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-0.5">
            <label htmlFor="meas-hex" className="text-2xs text-[#FB923C]">
              {t('Overall EX H', 'Tinggi Total EX')} ({lenUnit})
            </label>
            <MetrologyTooltipButton
              title={t('Exhaust Overall Lobe Height (H_ex)', 'Tinggi Total Lobe Exhaust (H_ex)')}
              recommendedTool={t('Outside Micrometer ISO 3611 or Caliper.', 'Mikrometer Luar ISO 3611 atau Jangka Sorong.')}
              howToUse={t(
                'Measure heel-to-peak across Exhaust lobe (Lift Ex = H_ex - D_base).',
                'Ukur dari punggung base circle Exhaust ke puncak hidung Exhaust (Lift Ex = H_ex - D_base).'
              )}
              fallbackSingleTool={t(
                'Use the same caliper to compare H_ex and H_in lobe balance.',
                'Cukup pakai Jangka Sorong yang sama; bandingkan H_ex dan H_in untuk cek keseimbangan lift.'
              )}
              sourceCitation="Honda K1A / Kawasaki EX250P Service Manual"
            />
          </div>
          <input
            id="meas-hex"
            type="number"
            step={isImp ? 0.002 : 0.05}
            value={toDisp(input.totalLobeHeightExMm)}
            onChange={(e) => setNum('totalLobeHeightExMm', fromDisp(Number(e.target.value)))}
            className="w-full font-mono-num bg-[#141414] border border-[#FB923C]/40 rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
          />
        </div>

        <div>
          <span className="text-2xs text-[#A1A1AA] block mb-0.5">
            {t('Shaft Dia.', 'Diameter As')} ({lenUnit})
          </span>
          <input
            id="meas-shaft-dia"
            type="number"
            step={isImp ? 0.01 : 0.2}
            value={toDisp(input.shaftDiameterMm)}
            onChange={(e) => setNum('shaftDiameterMm', fromDisp(Number(e.target.value)))}
            className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
          />
        </div>

        <div>
          <span className="text-2xs text-[#A1A1AA] block mb-0.5">
            {t('Journal Dia.', 'Diameter Journal')} ({lenUnit})
          </span>
          <input
            id="meas-journal-dia"
            type="number"
            step={isImp ? 0.01 : 0.2}
            value={toDisp(input.journalDiameterMm)}
            onChange={(e) => setNum('journalDiameterMm', fromDisp(Number(e.target.value)))}
            className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
          />
        </div>
      </div>

      {/* Optional Rocker Ratio Calculation from Caliper Arms */}
      <div className="bg-[#0A0C0F] border border-[#292929] p-2 rounded-[2px] space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-caption text-[#D4D4D4]">
            <input
              type="checkbox"
              checked={input.useRockerCaliperCalc}
              onChange={(e) =>
                setInput((prev) => ({ ...prev, useRockerCaliperCalc: e.target.checked }))
              }
              className="accent-[#00D9FF]"
            />
            <span>
              {t('Compute Rocker Ratio via Caliper (L_v / L_c)', 'Hitung Rasio Rocker dari Sigmat (L_klep / L_cam)')}
            </span>
          </label>
          <MetrologyTooltipButton
            title={t('Rocker Arm Lever Ratio', 'Rasio Pelatuk / Rocker Arm')}
            summary={t(
              'Multiplies cam lobe travel into true valve lift. Higher ratio increases valve opening without taller lobes.',
              'Mengalikan gerak lobe cam menjadi Valve Lift aktual. Rasio lebih besar meningkatkan bukaan klep tanpa memperbesar tonjolan cam.'
            )}
            diagramId="rocker_ratio_geometry"
            recommendedTool={t(
              'Digital Caliper 0.01 mm (or Valve vs Cam Dial ratio check).',
              'Jangka Sorong Digital 0.01 mm (atau perbandingan Dial Valve vs Dial Cam).'
            )}
            howToUse={t(
              'Measure rocker pivot center to valve tip screw (L_valve), then divide by pivot center to roller/pad center (L_cam).',
              'Ukur jarak titik pusat as rocker ke ujung baut setelan klep (L_klep), lalu bagi jarak as ke pusat roller cam (L_cam).'
            )}
            implementationSteps={
              language === 'id'
                ? [
                    'Pasang as pivot pelatuk sebagai titik pusat acuan ukur.',
                    'Ukur jarak L_klep (pusat as ke ujung tappet baut klep) dan L_cam (pusat as ke titik pusat roller/sepatu).',
                    'Cek ulang celah klep (Valve Lash) dengan Feeler Gauge saat base circle bebas.',
                  ]
                : [
                    'Use rocker shaft center bore as pivot datum.',
                    'Measure L_valve (pivot center to tappet pad/screw) and L_cam (pivot center to roller pin center).',
                    'Verify cold valve lash with feeler gauge on the base circle heel.',
                  ]
            }
            fallbackSingleTool={t(
              'Measure arm center distances directly using outside/centerline caliper jaws.',
              'Cukup pakai rahang luar Sigmat mengukur langsung lengan rocker di tangan.'
            )}
            sourceCitation="A. Graham Bell Four-Stroke Tuning (Rocker Geometry)"
          />
        </div>
        {input.useRockerCaliperCalc && (
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block text-2xs">
              <span className="text-[#A1A1AA] block mb-0.5">
                {t('L_valve', 'L_klep')} ({lenUnit})
              </span>
              <input
                type="number"
                step={0.1}
                value={toDisp(input.rockerValveArmMm)}
                onChange={(e) => setNum('rockerValveArmMm', fromDisp(Number(e.target.value)))}
                className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
              />
            </label>
            <label className="block text-2xs">
              <span className="text-[#A1A1AA] block mb-0.5">L_cam ({lenUnit})</span>
              <input
                type="number"
                step={0.1}
                value={toDisp(input.rockerCamArmMm)}
                onChange={(e) => setNum('rockerCamArmMm', fromDisp(Number(e.target.value)))}
                className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-caption text-[#F5F5F5]"
              />
            </label>
          </div>
        )}
      </div>

      {/* Dial + Degree Wheel Inputs */}
      {(input.mode === 'dial_degree_wheel' || input.mode === 'multipoint_dial') && (
        <div className="bg-[#0A0C0F] border border-[#00D9FF]/35 p-2 rounded-[2px] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-semibold uppercase text-[#00D9FF]">
              {t('Degree Wheel Readings (@ Check Lift)', 'Pembacaan Busur Derajat (@ Check Lift)')}
            </span>
            <MetrologyTooltipButton
              title={t('Measure IVO / IVC / EVO / EVC', 'Ukur IVO / IVC / EVO / EVC')}
              summary={t(
                'Valve open/close crank events govern effective duration, LSA, ICL, overlap, and dynamic compression ratio.',
                'Sudut buka-tutup klep terhadap TMA/TMB menentukan durasi efektif, LSA, ICL, overlap, dan kompresi dinamis mesin.'
              )}
              diagramId="dial_degree_wheel"
              recommendedTool={t('0.01 mm Dial Gauge + >= 180 mm Degree Wheel + Piston Stop.', 'Dial Gauge 0.01 mm + Busur >= 180 mm + Piston Stop.')}
              howToUse={t(
                'Establish True TDC via Piston Stop bisection first, then log crank angles at 1.00 mm (bike) or 1.27 mm (auto) checking lift.',
                'Cari True TDC dulu lewat biseksi Piston Stop, lalu baca derajat kruk as saat lift mencapai 1.00 mm (motor) atau 1.27 mm (mobil).'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Cari True TDC dulu menggunakan Piston Stop (lihat diagram biseksi).',
                      'Pasang plunger dial gauge tepat 0 deg segaris gerak retainer klep agar bebas cosine error.',
                      'Putar kruk as searah putaran mesin, catat sudut di 1.00 mm naik (IVO/EVO) dan 1.00 mm turun (IVC/EVC).',
                    ]
                  : [
                      'Find True TDC with a Piston Stop bisection (see diagram).',
                      'Align dial plunger coaxially within 0-5 deg of valve motion to prevent cosine error.',
                      'Bar crank in running direction; record opening (IVO/EVO) and closing (IVC/EVC) angles at check lift.',
                    ]
              }
              fallbackSingleTool={t(
                'Without Dial Gauge: pinch a 1.00 mm feeler strip (DIN 2275) + >= 180 mm printed wheel + spark-plug piston stop.',
                'Tanpa Dial Gauge: pakai bilah fuler 1.00 mm (DIN 2275) + busur kertas >= 180 mm (1.57 mm per deg) + piston stop dari busi bekas.'
              )}
              sourceCitation="Bell Degreeing Protocol & ISO 463 / DIN 2275"
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <label className="block text-2xs">
              <span className="text-[#A1A1AA] block">Check ({lenUnit})</span>
              <input
                type="number"
                step={0.05}
                value={toDisp(input.checkingLiftMm)}
                onChange={(e) => setNum('checkingLiftMm', fromDisp(Number(e.target.value)))}
                className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-1.5 py-1 text-caption text-[#F5F5F5]"
              />
            </label>
            <label className="block text-2xs">
              <span className="text-[#38BDF8] block">IVO (BTDC)</span>
              <input
                type="number"
                step={0.5}
                value={input.ivoDegBTDC}
                onChange={(e) => setNum('ivoDegBTDC', Number(e.target.value))}
                className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-1.5 py-1 text-caption text-[#F5F5F5]"
              />
            </label>
            <label className="block text-2xs">
              <span className="text-[#38BDF8] block">IVC (ABDC)</span>
              <input
                type="number"
                step={0.5}
                value={input.ivcDegABDC}
                onChange={(e) => setNum('ivcDegABDC', Number(e.target.value))}
                className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-1.5 py-1 text-caption text-[#F5F5F5]"
              />
            </label>
            <label className="block text-2xs">
              <span className="text-[#FB923C] block">EVO (BBDC)</span>
              <input
                type="number"
                step={0.5}
                value={input.evoDegBBDC}
                onChange={(e) => setNum('evoDegBBDC', Number(e.target.value))}
                className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-1.5 py-1 text-caption text-[#F5F5F5]"
              />
            </label>
            <label className="block text-2xs">
              <span className="text-[#FB923C] block">EVC (ATDC)</span>
              <input
                type="number"
                step={0.5}
                value={input.evcDegATDC}
                onChange={(e) => setNum('evcDegATDC', Number(e.target.value))}
                className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-1.5 py-1 text-caption text-[#F5F5F5]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Multi-point Dial Spline Reconstruction Inputs */}
      {input.mode === 'multipoint_dial' && (
        <div className="bg-[#0A0C0F] border border-[#28C78A]/35 p-2 rounded-[2px] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-semibold uppercase text-[#28C78A]">
              {t('4-Point Dial Lift Ramp -> Spline', '4 Titik Lift Ramp Dial Gauge -> Spline')}
            </span>
            <MetrologyTooltipButton
              title={t('4-Point Dial Profile Reconstruction', 'Rekonstruksi Profil Asli dari 4 Titik Dial')}
              recommendedTool={t('Dial Gauge 0.01 mm + Degree Wheel.', 'Dial Gauge 0.01 mm + Busur Derajat.')}
              howToUse={t(
                'Record cam lift at 15%, 35%, 55%, and 78% of half-duration up to nose Peak. CraftLab synthesizes a C1 monotone spline automatically.',
                'Ukur cam lift pada fraksi 15%, 35%, 55%, dan 78% durasi buka hingga puncak hidung (Peak). CraftLab membangun spline C1 monoton otomatis.'
              )}
              fallbackSingleTool={t(
                'Without a dial gauge, switch to Caliper (H & Base) mode and use 4-5-6-7 Polynomial motion.',
                'Jika tak punya dial, kembali ke mode Sigmat (H & Base) lalu pilih hukum gerak 4-5-6-7 Polinomial.'
              )}
              sourceCitation="Fritsch-Carlson Monotone Hermite Spline & Norton Ch. 3"
            />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {[
              { label: 'u=15%', key: 'rampLift15Mm' as const, val: input.rampLift15Mm },
              { label: 'u=35%', key: 'rampLift35Mm' as const, val: input.rampLift35Mm },
              { label: 'u=55%', key: 'rampLift55Mm' as const, val: input.rampLift55Mm },
              { label: 'u=78%', key: 'rampLift78Mm' as const, val: input.rampLift78Mm },
            ].map((pt) => (
              <label key={pt.key} className="block text-2xs">
                <span className="text-[#A1A1AA] block">{pt.label}</span>
                <input
                  type="number"
                  step={0.05}
                  value={toDisp(pt.val)}
                  onChange={(e) => setNum(pt.key, fromDisp(Number(e.target.value)))}
                  className="w-full font-mono-num bg-[#141414] border border-[#292929] rounded-[2px] px-1 py-1 text-caption text-[#F5F5F5]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Derived Results Preview */}
      <div className="bg-[#0D1317] border border-[#00D9FF]/40 p-2 rounded-[2px] font-mono-num text-2xs space-y-1">
        <div className="flex justify-between text-[#00D9FF] font-semibold">
          <span>
            Cam Lift In/Ex: {toDisp(result.derived.intakeCamLiftMm)} / {toDisp(result.derived.exhaustCamLiftMm)} {lenUnit}
          </span>
          <span>{t('Ratio', 'Rasio')} {result.derived.rockerRatio.toFixed(2)}:1</span>
        </div>
        <div className="text-[#D4D4D4]">
          {t('Duration:', 'Durasi:')} {result.derived.intakeDurationDegCA.toFixed(0)}/{result.derived.exhaustDurationDegCA.toFixed(0)} CA | LSA {result.derived.lsaDegCam.toFixed(1)} | ICL {result.derived.iclDegCA.toFixed(1)}
        </div>
        {result.warnings.length > 0 && (
          <div className="text-2xs font-sans text-[#F2B84B] border-t border-[#292929] pt-1">
            {result.warnings[0]}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          onApplyMeasuredParams(result.nextParams);
          setAppliedBanner(
            t(
              `Measured profile (${toDisp(result.derived.intakeCamLiftMm)}/${toDisp(result.derived.exhaustCamLiftMm)} ${lenUnit}) applied to 3D & Analysis.`,
              `Profil ukur (${toDisp(result.derived.intakeCamLiftMm)}/${toDisp(result.derived.exhaustCamLiftMm)} ${lenUnit}) diterapkan ke 3D & Kalkulasi.`
            )
          );
        }}
        className="w-full min-h-[34px] px-3 py-1.5 text-caption font-semibold rounded-[2px] bg-[#28C78A] text-[#05120C] hover:bg-[#34D399]"
      >
        {t('Apply Measured Profile to 3D & Analysis', 'Terapkan Hasil Ukur ke 3D & Analisis')}
      </button>

      {appliedBanner && (
        <div className="text-2xs text-[#28C78A] bg-[#0B1912] border border-[#28C78A]/40 px-2 py-1 rounded-[2px]">
          {appliedBanner}
        </div>
      )}
    </div>
  );
}
