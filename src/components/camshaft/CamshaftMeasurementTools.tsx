import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  HOME_WORKSHOP_SCENARIOS,
  MEASUREMENT_INSTRUMENTS,
  METROLOGY_SCIENTIFIC_REFERENCES,
  solveCustomCamFromMeasurements,
  WORKSHOP_IMPLEMENTATION_PHASES,
  type CamReferenceDiagramId,
  type MeasurementToolKitId,
  type WorkshopMeasurementInput,
  type WorkshopMeasurementMode,
} from '@/modules/camshaft/camMetrology';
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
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

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Info alat & cara ukur: ${title}`}
        title={`Cara ukur, implementasi & referensi: ${title}`}
        className={`cursor-pointer inline-flex items-center justify-center w-5 h-5 rounded-full border transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00D9FF] focus-visible:outline-offset-1 ${
          open
            ? 'border-[#00D9FF] bg-[#00D9FF]/20 text-[#00D9FF]'
            : 'border-[#333333] bg-[#141414] text-[#94A3B8] hover:border-[#00D9FF]/70 hover:text-[#00D9FF]'
        }`}
      >
        <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Tooltip Ukur: ${title}`}
          className="animate-craftlab-modal-in fixed inset-x-3 bottom-20 sm:inset-auto sm:right-6 sm:bottom-6 sm:w-[420px] max-h-[78dvh] overflow-y-auto z-[70] bg-[#0D1014] border border-[#00D9FF]/70 rounded-[3px] p-3 shadow-2xl text-caption space-y-2 text-left"
        >
          <div className="flex items-start justify-between gap-2 border-b border-[#292929] pb-1.5">
            <span className="font-semibold text-[#00D9FF] leading-tight">{title}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup tooltip"
              className="cursor-pointer p-1 -m-1 rounded-[2px] text-[#94A3B8] hover:text-[#F5F5F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#00D9FF] shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {summary && (
            <div className="bg-[#11151B] border border-[#1E293B] rounded-[2px] p-1.5">
              <span className="text-[#94A3B8] block text-2xs uppercase">Fungsi &amp; Pengaruh:</span>
              <span className="text-[#E2E8F0] block text-justify leading-relaxed">{summary}</span>
            </div>
          )}

          {diagramId && <CamReferenceDiagram diagramId={diagramId} compact />}

          <div>
            <span className="text-[#A1A1AA] block text-2xs uppercase">Alat Rekomendasi:</span>
            <span className="text-[#F5F5F5] block text-justify leading-relaxed">{recommendedTool}</span>
          </div>

          <div>
            <span className="text-[#A1A1AA] block text-2xs uppercase">Cara Ukur / Cara Pakai:</span>
            <span className="text-[#D4D4D4] block text-justify leading-relaxed">{howToUse}</span>
          </div>

          {implementationSteps && implementationSteps.length > 0 && (
            <div className="bg-[#0B1117] border border-[#00D9FF]/35 rounded-[2px] p-1.5 space-y-1">
              <span className="text-[#00D9FF] font-semibold block text-2xs uppercase">
                Langkah Implementasi Bengkel:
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
              Jika Bengkel Rumahan / 1 Alat:
            </span>
            <span className="text-[#D1FAE5] block text-justify leading-relaxed">{fallbackSingleTool}</span>
          </div>

          <div className="text-2xs font-mono-num text-[#F2B84B] border-t border-[#292929] pt-1">
            Sumber: {sourceCitation}
          </div>
        </div>
      )}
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
  const [tab, setTab] = useState<'tools' | 'implementation' | 'sop' | 'home_workshop' | 'references'>('tools');
  const [selectedToolId, setSelectedToolId] = useState<MeasurementToolKitId>('caliper_vernier_005');
  const [tdcCwDeg, setTdcCwDeg] = useState(28);
  const [tdcCcwDeg, setTdcCcwDeg] = useState(-32);

  const gum = useMemo(() => computeGUMUncertainty(selectedToolId), [selectedToolId]);
  const bisection = useMemo(() => computeTdcBisection(tdcCwDeg, tdcCcwDeg), [tdcCwDeg, tdcCcwDeg]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Panduan Metrologi Camshaft, Langkah Implementasi & Referensi (ISO / GUM / SAE)"
      maxWidth="max-w-4xl"
    >
      <div className="space-y-3 text-xs">
        <div
          className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 border-b border-[#292929] pb-2"
          role="tablist"
          aria-label="Kategori Panduan Alat dan Ukur Camshaft"
        >
          {(
            [
              { id: 'tools', label: 'Alat & Standar ISO', icon: Ruler },
              { id: 'implementation', label: 'Langkah Implementasi & Gambar', icon: ClipboardList },
              { id: 'sop', label: 'SOP & Kalkulator TDC/GUM', icon: Calculator },
              { id: 'home_workshop', label: 'Bengkel Rumahan / 1 Alat', icon: Wrench },
              { id: 'references', label: 'Sumber Ilmiah & Manual', icon: BookOpen },
            ] as const
          ).map((t, idx) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`w-full sm:w-auto min-h-[34px] sm:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-[2px] border font-medium text-center leading-tight ${
                  idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                } ${
                  tab === t.id
                    ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                    : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {tab === 'tools' && (
          <div className="space-y-2.5">
            <AlertBanner
              tone="info"
              title="Akurasi Alat Berdasarkan Standar Internasional"
              message="Pemilihan jangka sorong vs mikrometer vs dial gauge memengaruhi batas ketidakpastian (U95, k=2) menurut JCGM 100:2008 GUM. Untuk sekadar blueprint tuning/papas awal, jangka sorong memadai; untuk audit keausan 0.03 mm pabrikan, gunakan mikrometer ISO 3611."
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {MEASUREMENT_INSTRUMENTS.map((inst) => (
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
                    <span className="text-2xs uppercase text-[#A1A1AA] block">Dapat Mengukur:</span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#D4D4D4]">
                      {inst.canMeasure.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <span className="text-2xs uppercase text-[#EF4444] block">Batasan Metrologi:</span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#FCA5A5]">
                      {inst.limitations.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="text-2xs text-[#94A3B8] border-t border-[#292929] pt-1">
                    Sumber: {inst.sourceCitation}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#292929] space-y-2">
              <div className="font-semibold text-[#00D9FF]">
                Referensi Visual Fitur Teknik Lanjutan (6 Diagram CAD)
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
              title="Alur Lengkap Implementasi Custom Camshaft di Bengkel (5 Tahap)"
              message="Ikuti 5 tahap dari pengukuran cam standar, analisa Papas (Base Circle Drop) vs Tambah Daging Las (Weld-Up), eksekusi copy-cam/CNC dengan tabel dial, dial timing True TDC di mesin, hingga uji wajib Clay PTV & Coil Bind."
            />
            <div className="space-y-3">
              {WORKSHOP_IMPLEMENTATION_PHASES.map((phase) => (
                <div
                  key={phase.id}
                  className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#292929] pb-1.5">
                    <div>
                      <div className="font-semibold text-[#00D9FF]">
                        Tahap {phase.phaseNumber}: {phase.title}
                      </div>
                      <div className="text-caption text-[#94A3B8]">{phase.subtitle}</div>
                    </div>
                    <span className="text-2xs font-mono-num px-1.5 py-0.5 border border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A] rounded-[2px]">
                      Fase #{phase.phaseNumber}
                    </span>
                  </div>

                  <CamReferenceDiagram diagramId={phase.diagramId} />

                  <div className="text-caption">
                    <span className="text-[#A1A1AA] uppercase text-2xs block">Alat Dibutuhkan:</span>
                    <span className="text-[#F5F5F5] block text-justify leading-relaxed">{phase.toolsRequired}</span>
                  </div>

                  <div>
                    <span className="text-[#A1A1AA] uppercase text-2xs block mb-0.5">
                      Langkah Kerja di Bengkel:
                    </span>
                    <ol className="list-decimal pl-4 space-y-0.5 text-[#D4D4D4] text-justify leading-relaxed">
                      {phase.steps.map((st, idx) => (
                        <li key={idx}>{st}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="bg-[#1A1209] border border-[#F2B84B]/45 rounded-[2px] p-2 text-caption text-[#FDE68A] text-justify leading-relaxed">
                    <span className="font-semibold uppercase text-2xs block text-[#F2B84B]">
                      Pagar Keselamatan (Mandatory Gate):
                    </span>
                    {phase.safetyGate}
                  </div>

                  <div className="text-2xs font-mono-num text-[#94A3B8]">
                    Sumber: {phase.sourceCitation}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#292929] space-y-2">
              <div className="font-semibold text-[#00D9FF]">
                Referensi Visual Fitur Teknik Lanjutan (6 Diagram CAD)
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
                    Kalkulator Ketidakpastian Pengukuran GUM (JCGM 100:2008 Sec. 4.3.7)
                  </h3>
                  <p className="text-caption text-[#A1A1AA]">
                    Evaluasi Tipe B distribusi segiempat <MathFormula expr="u = a / sqrt(3)" variant="inline" /> untuk pengurangan dua titik Cam Lift = <MathFormula expr="H_total - D_base" variant="inline" />.
                  </p>
                </div>
                <CadDropdown
                  ariaLabel="Pilih Alat Ukur untuk Kalkulasi GUM"
                  value={selectedToolId}
                  options={[
                    { value: 'caliper_vernier_005', label: 'Jangka Sorong Manual 0.05 mm' },
                    { value: 'caliper_digital_001', label: 'Jangka Sorong Digital 0.01 mm' },
                    { value: 'micrometer_iso3611', label: 'Mikrometer Luar ISO 3611 Class 2' },
                    { value: 'dial_degree_wheel', label: 'Dial Gauge 0.01 + Busur Derajat' },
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
                <span>{gum.verdict} | Sudut: {gum.angularUncertaintyDegCA}</span>
              </div>
            </div>

            {/* Interactive Piston-Stop TDC Bisection Calculator */}
            <div className="bg-[#0B0D10] border border-[#292929] rounded-[3px] p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#FF9B45]">
                <Compass className="w-4 h-4" aria-hidden="true" />
                <span>Kalkulator True TDC Biseksi Piston Stop (A. Graham Bell / COMP Cams)</span>
              </div>
              <p className="text-caption text-[#A1A1AA] text-justify leading-relaxed">
                Jangan andalkan tanda spul/magnet standar pabrik saat dial cam. Gunakan baut piston stop di lubang busi, putar kruk as searah jarum jam hingga mentok (Deg<sub>1</sub>), lalu putar balik berlawanan arah hingga mentok (Deg<sub>2</sub>).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end font-mono-num">
                <label className="block text-caption">
                  <span className="text-[#A1A1AA] block mb-1">Deg_1 Searah (CW)</span>
                  <input
                    type="number"
                    value={tdcCwDeg}
                    onChange={(e) => setTdcCwDeg(Number(e.target.value))}
                    className="w-full bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-[#F5F5F5]"
                  />
                </label>
                <label className="block text-caption">
                  <span className="text-[#A1A1AA] block mb-1">Deg_2 Berlawanan (CCW)</span>
                  <input
                    type="number"
                    value={tdcCcwDeg}
                    onChange={(e) => setTdcCcwDeg(Number(e.target.value))}
                    className="w-full bg-[#141414] border border-[#292929] rounded-[2px] px-2 py-1 text-[#F5F5F5]"
                  />
                </label>
                <div className="bg-[#141414] border border-[#FF9B45]/50 px-2.5 py-1.5 rounded-[2px] text-[#FF9B45]">
                  <span className="block text-2xs text-[#A1A1AA] font-sans">Koreksi True TDC</span>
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
              {MEASUREMENT_INSTRUMENTS.slice(0, 4).map((inst) => (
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
                Referensi Visual Fitur Teknik Lanjutan (6 Diagram CAD)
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
            {HOME_WORKSHOP_SCENARIOS.map((sc) => (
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
                      Yang Bisa Diukur Akurat:
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#D4D4D4]">
                      {sc.capableOutputs.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <span className="text-2xs uppercase text-[#F2B84B] font-semibold block">
                      Batasan & Solusi Alternatif:
                    </span>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#CBD5E1]">
                      {sc.notPossibleDirect.map((n, idx) => (
                        <li key={idx}>{n}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="bg-[#111418] border border-[#292929] p-2 rounded-[2px] space-y-1 text-justify leading-relaxed">
                  <span className="text-2xs uppercase text-[#A1A1AA] block">Langkah Kerja Praktis:</span>
                  {sc.workflowSteps.map((w, idx) => (
                    <div key={idx} className="text-[#D4D4D4]">
                      {w}
                    </div>
                  ))}
                  <div className="text-[#28C78A] pt-1 border-t border-[#292929]">
                    Tips Bengkel: {sc.workaroundTip}
                  </div>
                </div>

                <div className="text-2xs font-mono-num text-[#94A3B8]">
                  Akurasi: {sc.accuracyNote} | Sumber: {sc.sourceCitation}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'references' && (
          <div className="space-y-2">
            {METROLOGY_SCIENTIFIC_REFERENCES.map((r) => (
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
    () => solveCustomCamFromMeasurements(input, currentParams),
    [input, currentParams]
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
          <span>Panduan Alat &amp; Bengkel 1 Alat</span>
        </button>
        <button
          type="button"
          onClick={resetFromActive}
          className="w-full min-h-[32px] inline-flex items-center justify-center px-2 py-1 text-2xs rounded-[2px] border border-[#292929] bg-[#141414] text-[#CBD5E1] hover:border-[#00D9FF] text-center"
        >
          Salin Angka Mesin Aktif
        </button>
      </div>

      {/* Instrument Selector & Live GUM U95 Badge */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-2xs uppercase tracking-wider text-[#A1A1AA]">
            Alat Ukur yang Tersedia
          </span>
          <MetrologyTooltipButton
            title="Pemilihan Alat Ukur"
            summary="Pemilihan alat ukur memengaruhi ketidakpastian GUM (U95) saat mengurangi H_total - D_base untuk menghitung Cam Lift aktual."
            diagramId="caliper_lobe_measure"
            recommendedTool="Mikrometer ISO 3611 (dimensi aus) + Dial Gauge 0.01 mm + Busur >= 180 mm."
            howToUse="Pilih alat sesuai yang ada di bengkel agar ketidakpastian GUM (U95) dihitung akurat."
            implementationSteps={[
              'Pilih instrumen yang dipakai untuk mengukur noken as fisik.',
              'Pastikan bidang ukur bersih dari oli dan cek titik nol alat sebelum mengukur.',
            ]}
            fallbackSingleTool="Jika cuma ada 1 Jangka Sorong (Sigmat), pilih Jangka Sorong 0.05 mm atau 0.01 mm lalu pakai mode H & Base."
            sourceCitation="ISO 13385-1:2019, ISO 3611:2023, ISO 463:2006, JCGM 100:2008 GUM"
          />
        </div>
        <CadDropdown
          ariaLabel="Workshop Measurement Instrument"
          value={input.toolId}
          options={[
            { value: 'caliper_vernier_005', label: 'Jangka Sorong Manual 0.05 mm (ISO 13385-1)' },
            { value: 'caliper_digital_001', label: 'Jangka Sorong Digital 0.01 mm (ISO 13385-1)' },
            { value: 'micrometer_iso3611', label: 'Mikrometer Luar (ISO 3611 Class 2)' },
            { value: 'dial_degree_wheel', label: 'Dial Gauge + Busur Derajat (ISO 463 / Bell)' },
          ]}
          onChange={(t) => setInput((prev) => ({ ...prev, toolId: t }))}
        />
        <div className="mt-1 text-2xs font-mono-num text-[#F2B84B] bg-[#141108] border border-[#F2B84B]/30 px-2 py-1 rounded-[2px]">
          GUM {result.uncertainty.standardRef}: U95 Lift = +/-{result.uncertainty.expandedU95LiftMm.toFixed(3)} mm
        </div>
      </div>

      {/* Mode Switch */}
      <div>
        <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
          Metode Pengukuran Bengkel
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'caliper_only', label: 'Sigmat (H & Base)' },
              { id: 'dial_degree_wheel', label: 'Dial + Busur' },
              { id: 'multipoint_dial', label: 'Dial 4-Titik Spline' },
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
              title="Lingkaran Dasar (D_base)"
              summary="Diameter punggung netral cam saat klep menutup penuh. Penurunan D_base adalah kunci agar profil durasi lebih gemuk bisa dipapas dari cam standar."
              diagramId="caliper_lobe_measure"
              recommendedTool="Mikrometer luar atau rahang datar Jangka Sorong."
              howToUse="Ukur diameter punggung cam yang bulat sempurna (90 deg dari puncak bubungan)."
              implementationSteps={[
                'Putar cam hingga hidung mengarah lurus ke samping (90 deg dari rahang jangka sorong).',
                'Jepit punggung yang halus di 3 posisi sejajar; selisih > 0.10 mm menandakan cam pernah dipapas tidak rata.',
              ]}
              fallbackSingleTool="Cukup pakai rahang datar Sigmat, bersihkan oli dahulu dan ukur 3 titik lalu ambil rata-ratanya."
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
              Lebar Lobe W ({lenUnit})
            </label>
            <MetrologyTooltipButton
              title="Lebar Bubungan (W)"
              recommendedTool="Jangka Sorong atau Mikrometer."
              howToUse="Jepit kedua sisi samping bubungan cam untuk menghitung tegangan kontak Hertz."
              fallbackSingleTool="Gunakan rahang luar jangka sorong standar."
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
              Tinggi Total IN ({lenUnit})
            </label>
            <MetrologyTooltipButton
              title="Tinggi Total Lobe Intake (H_in)"
              summary="Tinggi ujung nose ke punggung base circle. Menentukan Cam Lift murni = H_in - D_base."
              diagramId="caliper_lobe_measure"
              recommendedTool="Mikrometer Luar ISO 3611 (untuk limit servis) atau Sigmat Digital."
              howToUse="Ukur jarak total dari punggung base circle lurus ke puncak hidung Intake. CraftLab otomatis menghitung Lift = H_in - D_base."
              implementationSteps={[
                'Jepit sejajar tepat antara puncak tertinggi hidung cam dan sisi punggung berlawanan.',
                'Cari nilai pembacaan maksimum saat menggeser rahang perlahan.',
              ]}
              fallbackSingleTool="Dengan 1 Jangka Sorong, pastikan bidang rahang sejajar rata pada puncak hidung dan punggung agar tidak selisih miring."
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
              Tinggi Total EX ({lenUnit})
            </label>
            <MetrologyTooltipButton
              title="Tinggi Total Lobe Exhaust (H_ex)"
              recommendedTool="Mikrometer Luar ISO 3611 atau Jangka Sorong."
              howToUse="Ukur dari punggung base circle Exhaust ke puncak hidung Exhaust (Lift Ex = H_ex - D_base)."
              fallbackSingleTool="Cukup pakai Jangka Sorong yang sama; bandingkan H_ex dan H_in untuk cek keseimbangan lift."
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
          <span className="text-2xs text-[#A1A1AA] block mb-0.5">Diameter As ({lenUnit})</span>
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
          <span className="text-2xs text-[#A1A1AA] block mb-0.5">Diameter Journal ({lenUnit})</span>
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
            <span>Hitung Rasio Rocker dari Sigmat (L_klep / L_cam)</span>
          </label>
          <MetrologyTooltipButton
            title="Rasio Pelatuk / Rocker Arm"
            summary="Mengalikan gerak lobe cam menjadi Valve Lift aktual. Rasio lebih besar meningkatkan bukaan klep tanpa memperbesar tonjolan cam."
            diagramId="rocker_ratio_geometry"
            recommendedTool="Jangka Sorong Digital 0.01 mm (atau perbandingan Dial Valve vs Dial Cam)."
            howToUse="Ukur jarak titik pusat as rocker ke ujung baut setelan klep (L_klep), lalu bagi jarak as ke pusat roller cam (L_cam)."
            implementationSteps={[
              'Pasang as pivot pelatuk sebagai titik pusat acuan ukur.',
              'Ukur jarak L_klep (pusat as ke ujung tappet baut klep) dan L_cam (pusat as ke titik pusat roller/sepatu).',
              'Cek ulang celah klep (Valve Lash) dengan Feeler Gauge saat base circle bebas.',
            ]}
            fallbackSingleTool="Cukup pakai rahang luar Sigmat mengukur langsung lengan rocker di tangan."
            sourceCitation="A. Graham Bell Four-Stroke Tuning (Rocker Geometry)"
          />
        </div>
        {input.useRockerCaliperCalc && (
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block text-2xs">
              <span className="text-[#A1A1AA] block mb-0.5">L_klep ({lenUnit})</span>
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
              Pembacaan Busur Derajat (@ Check Lift)
            </span>
            <MetrologyTooltipButton
              title="Ukur IVO / IVC / EVO / EVC"
              summary="Sudut buka-tutup klep terhadap TMA/TMB menentukan durasi efektif, LSA, ICL, overlap, dan kompresi dinamis mesin."
              diagramId="dial_degree_wheel"
              recommendedTool="Dial Gauge 0.01 mm + Busur >= 180 mm + Piston Stop."
              howToUse="Cari True TDC dulu lewat biseksi Piston Stop, lalu baca derajat kruk as saat lift mencapai 1.00 mm (motor) atau 1.27 mm (mobil)."
              implementationSteps={[
                'Cari True TDC dulu menggunakan Piston Stop (lihat diagram biseksi).',
                'Pasang plunger dial gauge tepat 0 deg segaris gerak retainer klep agar bebas cosine error.',
                'Putar kruk as searah putaran mesin, catat sudut di 1.00 mm naik (IVO/EVO) dan 1.00 mm turun (IVC/EVC).',
              ]}
              fallbackSingleTool="Tanpa Dial Gauge: pakai bilah fuler 1.00 mm (DIN 2275) + busur kertas >= 180 mm (1.57 mm per deg) + piston stop dari busi bekas."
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
              4 Titik Lift Ramp Dial Gauge -&gt; Spline
            </span>
            <MetrologyTooltipButton
              title="Rekonstruksi Profil Asli dari 4 Titik Dial"
              recommendedTool="Dial Gauge 0.01 mm + Busur Derajat."
              howToUse="Ukur cam lift pada fraksi 15%, 35%, 55%, dan 78% durasi buka hingga puncak hidung (Peak). CraftLab membangun spline C1 monoton otomatis."
              fallbackSingleTool="Jika tak punya dial, kembali ke mode Sigmat (H & Base) lalu pilih hukum gerak 4-5-6-7 Polinomial."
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
          <span>Rasio {result.derived.rockerRatio.toFixed(2)}:1</span>
        </div>
        <div className="text-[#D4D4D4]">
          Durasi: {result.derived.intakeDurationDegCA.toFixed(0)}/{result.derived.exhaustDurationDegCA.toFixed(0)} CA | LSA {result.derived.lsaDegCam.toFixed(1)} | ICL {result.derived.iclDegCA.toFixed(1)}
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
            `Profil ukur (${toDisp(result.derived.intakeCamLiftMm)}/${toDisp(result.derived.exhaustCamLiftMm)} ${lenUnit}) diterapkan ke 3D & Kalkulasi.`
          );
        }}
        className="w-full min-h-[34px] px-3 py-1.5 text-caption font-semibold rounded-[2px] bg-[#28C78A] text-[#05120C] hover:bg-[#34D399]"
      >
        Terapkan Hasil Ukur ke 3D &amp; Analisis
      </button>

      {appliedBanner && (
        <div className="text-2xs text-[#28C78A] bg-[#0B1912] border border-[#28C78A]/40 px-2 py-1 rounded-[2px]">
          {appliedBanner}
        </div>
      )}
    </div>
  );
}
