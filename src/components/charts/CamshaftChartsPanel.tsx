import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw } from 'lucide-react';
import { computeOemRegrindReport } from '@/modules/camshaft/camMath';
import { SafeRangeSlider } from '@/components/ui/CadPrimitives';
import { MetrologyTooltipButton } from '@/components/camshaft/CamshaftMeasurementTools';
import { DEFAULT_CUSTOM_SPLINE_POINTS } from '@/modules/camshaft/presets';
import type {
  CamMotionLawId,
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamUnitSystem,
  CustomSplineControlPoint,
} from '@/modules/camshaft/types';

type ChartTabId =
  | 'valve_lift'
  | 'cam_lift'
  | 'kinematics'
  | 'timing_wheel'
  | 'mechanic_blueprint'
  | 'custom_spline';

function PolarTimingWheelSvg({
  params,
  analysis,
  activeCrankDeg,
}: {
  params: CamshaftDesignParams;
  analysis: CamshaftAnalysisResult;
  activeCrankDeg: number;
}) {
  const tc = analysis.timingCard;
  const cx = 140;
  const cy = 140;

  // Polar angle in SVG: 0 degCA (TDC) at top (-PI/2), clockwise progression (crankshaft degrees)
  const ptAtDeg = (degCA: number, r: number): [number, number] => {
    const a = ((degCA - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };

  const sectorPath = (startDeg: number, endDeg: number, rIn: number, rOut: number) => {
    let s = startDeg;
    let e = endDeg;
    while (e <= s) e += 360;
    const sweep = e - s;
    const largeArc = sweep > 180 ? 1 : 0;
    const [sxo, syo] = ptAtDeg(s, rOut);
    const [exo, eyo] = ptAtDeg(e, rOut);
    const [exi, eyi] = ptAtDeg(e, rIn);
    const [sxi, syi] = ptAtDeg(s, rIn);
    return `M ${sxo.toFixed(1)} ${syo.toFixed(1)} A ${rOut} ${rOut} 0 ${largeArc} 1 ${exo.toFixed(1)} ${eyo.toFixed(1)} L ${exi.toFixed(1)} ${eyi.toFixed(1)} A ${rIn} ${rIn} 0 ${largeArc} 0 ${sxi.toFixed(1)} ${syi.toFixed(1)} Z`;
  };

  // Exhaust opens BBDC -> 180 - EVO, closes ATDC -> +EVC
  const exOpenWheelDeg = 180 - tc.evoAtCheckDegCA;
  const exCloseWheelDeg = tc.evcAtCheckDegCA;
  // Intake opens BTDC -> 360 - IVO, closes ABDC -> 180 + IVC
  const inOpenWheelDeg = -tc.ivoAtCheckDegCA;
  const inCloseWheelDeg = 180 + tc.ivcAtCheckDegCA;

  return (
    <div className="flex flex-col md:flex-row items-center gap-4">
      <svg
        viewBox="0 0 280 280"
        className="w-60 h-60 shrink-0 bg-[#0A0A0A] border border-[#292929] rounded-[2px]"
        role="img"
        aria-label="4-Stroke Polar Cam Timing Diagram"
      >
        {/* Outer Degree Ring & Quadrants */}
        <circle cx={cx} cy={cy} r={116} fill="none" stroke="#292929" strokeWidth={1.5} />
        <circle cx={cx} cy={cy} r={76} fill="none" stroke="#1E1E1E" strokeWidth={1} />
        <line x1={cx} y1={14} x2={cx} y2={266} stroke="#262626" strokeDasharray="3 3" />
        <line x1={14} y1={cy} x2={266} y2={cy} stroke="#262626" strokeDasharray="3 3" />

        {/* Exhaust Arc (Orange Outer Band r=86..106) */}
        <path
          d={sectorPath(exOpenWheelDeg, exCloseWheelDeg, 86, 106)}
          fill="rgba(251, 146, 60, 0.25)"
          stroke="#FB923C"
          strokeWidth={1.5}
        />

        {/* Intake Arc (Cyan Inner Band r=64..84) */}
        <path
          d={sectorPath(inOpenWheelDeg, inCloseWheelDeg, 64, 84)}
          fill="rgba(0, 217, 255, 0.24)"
          stroke="#00D9FF"
          strokeWidth={1.5}
        />

        {/* Overlap Highlight around TDC */}
        {tc.overlapAtCheckDegCA > 0 && (
          <path
            d={sectorPath(-tc.ivoAtCheckDegCA, tc.evcAtCheckDegCA, 64, 106)}
            fill="rgba(242, 184, 75, 0.22)"
            stroke="#F2B84B"
            strokeWidth={1.2}
            strokeDasharray="2 2"
          />
        )}

        {/* Centerline Rays (ICL & ECL) */}
        {(() => {
          const [ix, iy] = ptAtDeg(tc.iclDegCA, 114);
          const [ex, ey] = ptAtDeg(-tc.eclDegCA, 114);
          return (
            <>
              <line x1={cx} y1={cy} x2={ix} y2={iy} stroke="#00D9FF" strokeWidth={1.5} />
              <line x1={cx} y1={cy} x2={ex} y2={ey} stroke="#FB923C" strokeWidth={1.5} />
              <text x={ix} y={iy} fill="#00D9FF" fontSize="9" textAnchor="middle" dy="-3">
                ICL {tc.iclDegCA.toFixed(0)}
              </text>
              <text x={ex} y={ey} fill="#FB923C" fontSize="9" textAnchor="middle" dy="-3">
                ECL {tc.eclDegCA.toFixed(0)}
              </text>
            </>
          );
        })()}

        <text x={cx} y={13} fill="#F5F5F5" fontSize="10" textAnchor="middle" fontWeight="bold">
          TDC (0 / 360 CA)
        </text>
        <text x={cx} y={274} fill="#8A8A8A" fontSize="10" textAnchor="middle">
          BDC (180 CA)
        </text>
        <text x={cx} y={cy - 4} fill="#F2B84B" fontSize="10" textAnchor="middle" fontWeight="bold">
          LSA {tc.lsaDegCam} Cam
        </text>
        <text x={cx} y={cy + 10} fill="#94A3B8" fontSize="9" textAnchor="middle">
          LCA {tc.lobeCenterAngleDegCA} CA
        </text>

        {/* Live Rotating Crank Indicator Needle */}
        {(() => {
          const [nx, ny] = ptAtDeg(activeCrankDeg, 114);
          return (
            <g>
              <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#28C78A" strokeWidth={1.8} />
              <circle cx={nx} cy={ny} r={3.5} fill="#28C78A" />
            </g>
          );
        })()}
      </svg>

      <div className="flex-1 w-full grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-num">
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">IVO (@ {params.checkingLiftMm}mm)</span>
          <span className="text-[#00D9FF] font-semibold">
            {tc.ivoAtCheckDegCA.toFixed(1)} deg BTDC
          </span>
          <span className="block text-[10px] text-[#8A8A8A]">CA deg</span>
        </div>
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">IVC (@ {params.checkingLiftMm}mm)</span>
          <span className="text-[#00D9FF] font-semibold">
            {tc.ivcAtCheckDegCA.toFixed(1)} deg ABDC
          </span>
          <span className="block text-[10px] text-[#8A8A8A]">DCR {tc.dynamicCompressionRatio.toFixed(2)}:1</span>
        </div>
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">EVO (@ {params.checkingLiftMm}mm)</span>
          <span className="text-[#FB923C] font-semibold">
            {tc.evoAtCheckDegCA.toFixed(1)} deg BBDC
          </span>
          <span className="block text-[10px] text-[#8A8A8A]">CA deg</span>
        </div>
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">EVC / Overlap</span>
          <span className="text-[#F2B84B] font-semibold">
            {tc.evcAtCheckDegCA.toFixed(1)} ATDC | {tc.overlapAtCheckDegCA.toFixed(1)} OVL
          </span>
          <span className="block text-[10px] text-[#8A8A8A]">
            {tc.camAdvanceDegCA >= 0 ? `+${tc.camAdvanceDegCA.toFixed(1)} Adv` : `${tc.camAdvanceDegCA.toFixed(1)} Ret`} CA
          </span>
        </div>
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">Seat Dur (Crank)</span>
          <span className="text-[#F5F5F5]">
            {tc.intakeSeatDurationDegCA.toFixed(0)} / {tc.exhaustSeatDurationDegCA.toFixed(0)} CA
          </span>
        </div>
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">Seat Dur (Camshaft)</span>
          <span className="text-[#28C78A]">
            {tc.intakeSeatDurationDegCam.toFixed(0)} / {tc.exhaustSeatDurationDegCam.toFixed(0)} Cam
          </span>
        </div>
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">LSA / Lobe Center</span>
          <span className="text-[#F2B84B]">
            {tc.lsaDegCam.toFixed(1)} Cam / {tc.lobeCenterAngleDegCA.toFixed(1)} CA
          </span>
        </div>
        <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
          <span className="block text-[10px] text-[#8A8A8A] font-sans">ICL / ECL</span>
          <span className="text-[#F5F5F5]">
            {tc.iclDegCA.toFixed(1)} / {tc.eclDegCA.toFixed(1)} CA
          </span>
        </div>
      </div>
    </div>
  );
}

function LobeCrossSectionPreviewSvg({
  analysis,
  baseCircleDiaMm,
}: {
  analysis: CamshaftAnalysisResult;
  baseCircleDiaMm: number;
}) {
  const maxR = Math.max(
    ...analysis.intakeProfile.map((p) => Math.hypot(p.camXMm, p.camYMm)),
    baseCircleDiaMm * 0.55
  );
  const scale = 68 / Math.max(10, maxR);
  const cx = 84;
  const cy = 84;
  const polyPts = analysis.intakeProfile
    .filter((_, idx) => idx % 2 === 0)
    .map((p) => `${(cx + p.camYMm * scale).toFixed(1)},${(cy - p.camXMm * scale).toFixed(1)}`)
    .join(' ');
  const rBasePx = baseCircleDiaMm * 0.5 * scale;

  return (
    <svg
      viewBox="0 0 168 168"
      className="w-40 h-40 shrink-0 bg-[#0A0A0A] border border-[#292929] rounded-[2px]"
      role="img"
      aria-label="2D Cam Lobe Cross Section Profile"
    >
      <circle cx={cx} cy={cy} r={rBasePx} fill="none" stroke="#475569" strokeDasharray="3 3" />
      <polygon points={polyPts} fill="rgba(0, 217, 255, 0.2)" stroke="#00D9FF" strokeWidth={1.6} />
      <line x1={cx} y1={10} x2={cx} y2={158} stroke="#262626" />
      <line x1={10} y1={cy} x2={158} y2={cy} stroke="#262626" />
      <text x={cx} y={160} fill="#8A8A8A" fontSize="9" textAnchor="middle">
        2D Conjugate Lobe Contour
      </text>
    </svg>
  );
}

const CHART_TAB_STORAGE_KEY = 'craftlab.camshaftChartTab.v1';
const VALID_CHART_TABS: ChartTabId[] = [
  'valve_lift',
  'cam_lift',
  'kinematics',
  'timing_wheel',
  'mechanic_blueprint',
  'custom_spline',
];

export function CamshaftChartsPanel({
  params,
  analysis,
  baselineAnalysis,
  assembly,
  unitSystem,
  activeCrankDeg,
  selectedShaftId,
  onSelectShaftId,
  onChangeMotionLaw,
  onChangeSplinePoints,
}: {
  params: CamshaftDesignParams;
  analysis: CamshaftAnalysisResult;
  baselineAnalysis: CamshaftAnalysisResult;
  assembly: CamshaftAssemblySpec;
  unitSystem: CamUnitSystem;
  activeCrankDeg: number;
  selectedShaftId: string;
  onSelectShaftId: (shaftId: string) => void;
  onChangeMotionLaw: (law: CamMotionLawId) => void;
  onChangeSplinePoints: (pts: CustomSplineControlPoint[]) => void;
}) {
  const [tab, setTab] = useState<ChartTabId>(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return 'valve_lift';
      const saved = window.localStorage.getItem(CHART_TAB_STORAGE_KEY) as ChartTabId | null;
      return saved && VALID_CHART_TABS.includes(saved) ? saved : 'valve_lift';
    } catch {
      return 'valve_lift';
    }
  });

  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(CHART_TAB_STORAGE_KEY, tab);
    } catch {
      // ignore
    }
  }, [tab]);

  const regrindReport = useMemo(
    () => computeOemRegrindReport(analysis, baselineAnalysis),
    [analysis, baselineAnalysis]
  );

  const isImp = unitSystem === 'imperial';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const lenUnit = unitSystem === 'imperial' ? 'in' : 'mm';
  const velScale = unitSystem === 'imperial' ? 3.28084 : 1;
  const velUnit = unitSystem === 'imperial' ? 'ft/s' : 'm/s';

  const valveLiftData = useMemo(
    () =>
      analysis.cycleSeries720
        .filter((_, idx) => idx % 2 === 0)
        .map((p) => ({
          ca: p.crankAngleDeg,
          inLift: Number((p.intakeValveLiftMm * lenScale).toFixed(4)),
          exLift: Number((p.exhaustValveLiftMm * lenScale).toFixed(4)),
        })),
    [analysis.cycleSeries720, lenScale]
  );

  const camLiftData = useMemo(
    () =>
      analysis.intakeProfile
        .filter((_, idx) => idx % 3 === 0)
        .map((p, idx) => {
          const ex = analysis.exhaustProfile[idx * 3];
          return {
            camDeg: Number(p.camAngleDeg.toFixed(1)),
            inCam: Number((p.camLiftMm * lenScale).toFixed(4)),
            exCam: Number(((ex?.camLiftMm ?? 0) * lenScale).toFixed(4)),
            phi: Number(p.pressureAngleDeg.toFixed(1)),
          };
        }),
    [analysis.intakeProfile, analysis.exhaustProfile, lenScale]
  );

  const kinematicsData = useMemo(
    () =>
      analysis.intakeProfile
        .filter((p, idx) => idx % 2 === 0 && Math.abs(p.camAngleDeg) <= 130)
        .map((p) => ({
          camDeg: Number(p.camAngleDeg.toFixed(1)),
          velMs: Number((p.valveVelMs * velScale).toFixed(3)),
          accelG: Number(p.valveAccelG.toFixed(1)),
          jerkMs3: Number((p.valveJerkMs3 * velScale).toFixed(0)),
        })),
    [analysis.intakeProfile, velScale]
  );
  const jerkUnit = isImp ? 'ft/s^3' : 'm/s^3';

  const cursorCa = Math.round((activeCrankDeg % 720) / 4) * 4;

  return (
    <div className="bg-[#0D0D0D] border-t border-[#292929] px-3 py-2.5 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
        <div
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto"
          role="tablist"
          aria-label="Camshaft Engineering Charts"
        >
          {(
            [
              { id: 'valve_lift', label: 'Valve Lift vs Crank (720 CA)' },
              { id: 'cam_lift', label: 'Cam Lift & Pressure Angle' },
              { id: 'kinematics', label: 'Velocity / Accel / Jerk' },
              { id: 'timing_wheel', label: 'Intake & Exhaust Timing Wheel' },
              { id: 'mechanic_blueprint', label: 'Per-Shaft & Mechanic Blueprint' },
              { id: 'custom_spline', label: 'Custom Spline Editor' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`w-full sm:w-auto min-h-[34px] sm:min-h-[28px] px-2.5 py-1 text-[11px] font-medium rounded-[2px] border inline-flex items-center justify-center text-center leading-tight transition-colors ${
                tab === t.id
                  ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
          <span className="text-[10px] font-mono-num text-[#8A8A8A]">
            Synchronized 4-Stroke Traces ({unitSystem.toUpperCase()})
          </span>
          <MetrologyTooltipButton
            title="Grafik Kinematika, Timing Wheel & Blueprint Papas Cam"
            summary="Menampilkan kurva bukaan klep (720 CA), sudut tekan follower (Pressure Angle), turunan gerak (Velocity/Accel/Jerk), diagram polar buka-tutup, serta Blueprint Papas vs Tambah Daging Las."
            diagramId="regrind_vs_weldup"
            recommendedTool="Dial Gauge 0.01 mm + file DXF (mal 1:1) atau CSV (tabel per derajat)."
            howToUse="Gunakan tab Per-Shaft & Mechanic Blueprint untuk melihat apakah cam bisa dipapas (Base Circle Drop) atau butuh las (Weld-Up), lalu baca tabel Dial Indicator per 10 derajat."
            implementationSteps={[
              'Cek tab Per-Shaft & Mechanic Blueprint: hijau = bisa papas langsung (turunkan D_base sesuai Base Circle Drop).',
              'Cek grafik Velocity / Accel / Jerk: pastikan tidak ada lonjakan tajam agar per klep tidak floating.',
              'Ekspor file DXF untuk membuat mal copy-cam 1:1 atau CSV untuk input tabel ke bengkel bubut/CNC.',
            ]}
            fallbackSingleTool="Jika bengkel rumahan manual: cetak tabel Dial Blueprint dari layar atau CSV lalu cek lift di puncak dan 4 titik sisi flank saat menggerinda."
            sourceCitation="Norton Cam Design Ch. 8 & SAE J604 Timing Convention"
          />
        </div>
      </div>

      {tab === 'valve_lift' && (
        <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2.5">
          <div className="flex items-center justify-between text-[11px] text-[#D4D4D4] mb-1">
            <span>
              Valve Lift ({lenUnit}) vs Crank Angle (0..720 degCA) | Overlap Highlight @ TDC 360 CA
            </span>
            <span className="font-mono-num text-[#00D9FF]">
              Peak In {(analysis.timingCard.intakePeakValveLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit} | Ex {(analysis.timingCard.exhaustPeakValveLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}
            </span>
          </div>
          <div className="w-full h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={valveLiftData} margin={{ top: 6, right: 16, left: 0, bottom: 14 }}>
                <CartesianGrid stroke="#222222" strokeDasharray="2 2" />
                <XAxis
                  dataKey="ca"
                  tick={{ fill: '#8A8A8A', fontSize: 10 }}
                  stroke="#292929"
                  label={{ value: 'Crankshaft Angle (degCA)', position: 'insideBottom', offset: -8, fill: '#8A8A8A', fontSize: 10 }}
                />
                <YAxis tick={{ fill: '#8A8A8A', fontSize: 10 }} stroke="#292929" width={46} />
                <Tooltip contentStyle={{ backgroundColor: '#111111', borderColor: '#292929', fontSize: '11px', color: '#F5F5F5' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine x={360} stroke="#F2B84B" strokeDasharray="3 3" />
                <ReferenceLine x={cursorCa} stroke="#28C78A" strokeWidth={1.5} />
                <Area type="monotone" dataKey="exLift" name={`Exhaust Lift (${lenUnit})`} stroke="#FB923C" fill="#FB923C" fillOpacity={0.18} strokeWidth={2} />
                <Area type="monotone" dataKey="inLift" name={`Intake Lift (${lenUnit})`} stroke="#00D9FF" fill="#00D9FF" fillOpacity={0.22} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === 'cam_lift' && (
        <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2.5 flex flex-col lg:flex-row gap-3 items-center">
          <div className="flex-1 w-full h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={camLiftData} margin={{ top: 6, right: 16, left: 0, bottom: 14 }}>
                <CartesianGrid stroke="#222222" strokeDasharray="2 2" />
                <XAxis
                  dataKey="camDeg"
                  tick={{ fill: '#8A8A8A', fontSize: 10 }}
                  stroke="#292929"
                  label={{ value: 'Lobe-Local Camshaft Angle (degCam)', position: 'insideBottom', offset: -8, fill: '#8A8A8A', fontSize: 10 }}
                />
                <YAxis yAxisId="left" tick={{ fill: '#00D9FF', fontSize: 10 }} stroke="#292929" width={44} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: '#F2B84B', fontSize: 10 }} stroke="#292929" width={42} />
                <Tooltip contentStyle={{ backgroundColor: '#111111', borderColor: '#292929', fontSize: '11px', color: '#F5F5F5' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line yAxisId="left" type="monotone" dataKey="inCam" name={`Intake Cam Lift (${lenUnit})`} stroke="#00D9FF" strokeWidth={2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="exCam" name={`Exhaust Cam Lift (${lenUnit})`} stroke="#FB923C" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="phi" name="Pressure Angle (deg)" stroke="#F2B84B" strokeWidth={1.6} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <LobeCrossSectionPreviewSvg
            analysis={analysis}
            baseCircleDiaMm={params.baseCircleDiameterMm}
          />
        </div>
      )}

      {tab === 'kinematics' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-2.5">
          <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2">
            <div className="text-[11px] font-medium text-[#00D9FF] mb-1">
              Velocity vs Cam Angle ({velUnit})
            </div>
            <div className="w-full h-[185px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kinematicsData} margin={{ top: 4, right: 8, left: 0, bottom: 10 }}>
                  <CartesianGrid stroke="#222222" strokeDasharray="2 2" />
                  <XAxis dataKey="camDeg" tick={{ fill: '#8A8A8A', fontSize: 10 }} stroke="#292929" />
                  <YAxis tick={{ fill: '#8A8A8A', fontSize: 10 }} stroke="#292929" width={40} />
                  <Tooltip contentStyle={{ backgroundColor: '#111111', borderColor: '#292929', fontSize: '11px' }} />
                  <ReferenceLine y={0} stroke="#333333" />
                  <Line type="monotone" dataKey="velMs" name={`Valve Vel (${velUnit})`} stroke="#00D9FF" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2">
            <div className="text-[11px] font-medium text-[#28C78A] mb-1">
              Acceleration vs Cam Angle (g)
            </div>
            <div className="w-full h-[185px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kinematicsData} margin={{ top: 4, right: 8, left: 0, bottom: 10 }}>
                  <CartesianGrid stroke="#222222" strokeDasharray="2 2" />
                  <XAxis dataKey="camDeg" tick={{ fill: '#8A8A8A', fontSize: 10 }} stroke="#292929" />
                  <YAxis tick={{ fill: '#8A8A8A', fontSize: 10 }} stroke="#292929" width={42} />
                  <Tooltip contentStyle={{ backgroundColor: '#111111', borderColor: '#292929', fontSize: '11px' }} />
                  <ReferenceLine y={0} stroke="#333333" />
                  <Line type="monotone" dataKey="accelG" name="Valve Accel (g)" stroke="#28C78A" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2">
            <div className="text-[11px] font-medium text-[#FF9B45] mb-1">
              Jerk vs Cam Angle ({jerkUnit})
            </div>
            <div className="w-full h-[185px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kinematicsData} margin={{ top: 4, right: 8, left: 0, bottom: 10 }}>
                  <CartesianGrid stroke="#222222" strokeDasharray="2 2" />
                  <XAxis dataKey="camDeg" tick={{ fill: '#8A8A8A', fontSize: 10 }} stroke="#292929" />
                  <YAxis tick={{ fill: '#8A8A8A', fontSize: 10 }} stroke="#292929" width={46} />
                  <Tooltip contentStyle={{ backgroundColor: '#111111', borderColor: '#292929', fontSize: '11px' }} />
                  <ReferenceLine y={0} stroke="#333333" />
                  <Line type="monotone" dataKey="jerkMs3" name={`Valve Jerk (${jerkUnit})`} stroke="#FF9B45" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {tab === 'timing_wheel' && (
        <PolarTimingWheelSvg
          params={params}
          analysis={analysis}
          activeCrankDeg={activeCrankDeg}
        />
      )}

      {tab === 'mechanic_blueprint' && (
        <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#F5F5F5]">
                Mechanic Workshop Lobe Curvature &amp; OEM Regrind (Papas) Blueprint
              </div>
              <div className="text-[11px] text-[#8A8A8A] text-justify leading-relaxed">
                Overlay compares Modified Lobe vs OEM Blank curvature radius rho_cam and dial-indicator lift table.
              </div>
            </div>
            <div
              className={`px-2 py-1 text-[11px] font-mono-num rounded-[2px] border text-center sm:text-left w-full sm:w-auto ${
                regrindReport.canRegrindWithoutWeld
                  ? 'border-[#28C78A]/60 bg-[#28C78A]/10 text-[#28C78A]'
                  : 'border-[#F2B84B]/60 bg-[#F2B84B]/10 text-[#F2B84B]'
              }`}
            >
              {regrindReport.canRegrindWithoutWeld
                ? `REGRINDABLE FROM OEM BLANK (Max Grind -${regrindReport.maxGrindRemovalMm.toFixed(2)} mm)`
                : `EXCEEDS OEM BLANK (+${regrindReport.maxWeldUpNeededMm.toFixed(2)} mm) | Drop Base Circle -${regrindReport.recommendedBaseCircleDropMm.toFixed(2)} mm or Weld`}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-3 items-start">
            {/* Zoomed 2D Lobe Curvature & OEM Regrind Overlay SVG + Compact Legend */}
            <div className="w-60 mx-auto space-y-1">
              <svg
                viewBox="0 0 240 240"
                className="w-60 h-60 bg-[#0A0A0A] border border-[#292929] rounded-[2px]"
                role="img"
                aria-label="Zoomed Lobe Curvature and OEM Regrind Comparison"
              >
                {(() => {
                  const cx = 120;
                  const cy = 120;
                  const maxR = Math.max(
                    ...analysis.intakeProfile.map((p) => Math.hypot(p.camXMm, p.camYMm)),
                    ...baselineAnalysis.intakeProfile.map((p) => Math.hypot(p.camXMm, p.camYMm)),
                    params.baseCircleDiameterMm * 0.55
                  );
                  const sc = 92 / Math.max(10, maxR);
                  const oemPts = baselineAnalysis.intakeProfile
                    .filter((_, idx) => idx % 2 === 0)
                    .map((p) => `${(cx + p.camYMm * sc).toFixed(1)},${(cy - p.camXMm * sc).toFixed(1)}`)
                    .join(' ');
                  const rBasePx = params.baseCircleDiameterMm * 0.5 * sc;
                  const trimCA = (params.lobeAngularTrimDegCam ?? 0) * 2;
                  const activeLocalCamDeg = ((((activeCrankDeg - (360 + analysis.timingCard.iclDegCA + trimCA)) * 0.5 + 180) % 360) + 360) % 360;
                  const liveS = analysis.intakeProfile[Math.min(analysis.intakeProfile.length - 1, Math.round(activeLocalCamDeg))];
                  const lx = liveS ? cx + liveS.camYMm * sc : cx;
                  const ly = liveS ? cy - liveS.camXMm * sc : cy;

                  return (
                    <>
                      <circle cx={cx} cy={cy} r={rBasePx} fill="none" stroke="#334155" strokeDasharray="3 3" />
                      <line x1={cx} y1={12} x2={cx} y2={228} stroke="#1F2937" />
                      <line x1={12} y1={cy} x2={228} y2={cy} stroke="#1F2937" />
                      <polygon points={oemPts} fill="none" stroke="#94A3B8" strokeDasharray="4 3" strokeWidth={1.3} />
                      {analysis.intakeProfile.slice(0, -1).map((p, idx) => {
                        const n = analysis.intakeProfile[idx + 1];
                        if (!n || idx % 2 !== 0) return null;
                        const n2 = analysis.intakeProfile[Math.min(analysis.intakeProfile.length - 1, idx + 2)];
                        const col =
                          p.camCurvatureRadiusMm <= 0
                            ? '#EF4444'
                            : Math.abs(p.pressureAngleDeg) > 28
                              ? '#F2B84B'
                              : '#00D9FF';
                        return (
                          <line
                            key={idx}
                            x1={cx + p.camYMm * sc}
                            y1={cy - p.camXMm * sc}
                            x2={cx + n2.camYMm * sc}
                            y2={cy - n2.camXMm * sc}
                            stroke={col}
                            strokeWidth={2}
                          />
                        );
                      })}
                      <line x1={cx} y1={cy} x2={lx} y2={ly} stroke="#28C78A" strokeWidth={1.2} />
                      <circle cx={lx} cy={ly} r={4} fill="#28C78A" stroke="#080808" strokeWidth={1} />
                    </>
                  );
                })()}
              </svg>
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[9px] font-mono-num text-[#94A3B8]">
                <span>Dashed: OEM</span>
                <span className="text-[#00D9FF]">Cyan: Safe</span>
                <span className="text-[#F2B84B]">Amber: Phi&gt;28</span>
                <span className="text-[#EF4444]">Red: Undercut</span>
              </div>
            </div>

            <div className="space-y-2.5 min-w-0">
              {/* Per-Shaft Selector Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                {assembly.shafts.map((sh) => {
                  const isSel = selectedShaftId === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => onSelectShaftId(isSel ? 'all' : sh.id)}
                      className={`text-left p-2 rounded-[2px] border font-mono-num text-[10px] space-y-0.5 transition-colors ${
                        isSel
                          ? 'border-[#00D9FF] bg-[#00D9FF]/12 text-[#F5F5F5]'
                          : 'border-[#292929] bg-[#111111] text-[#D4D4D4] hover:border-[#00D9FF]/60'
                      }`}
                    >
                      <div className="font-semibold text-[#00D9FF] truncate">
                        {sh.label} {isSel ? '(Isolated 3D)' : ''}
                      </div>
                      <div>Len: {sh.lengthMm.toFixed(1)} mm | Lobes: {sh.lobes.length}</div>
                      <div>
                        Wall: {analysis.dynamics.shaftWallThicknessMm.toFixed(1)} mm | Twist: {analysis.dynamics.shaftTwistDeg.toFixed(3)} deg
                      </div>
                      <div className="text-[#8A8A8A] truncate">
                        Torque: {analysis.dynamics.peakCamTorqueNm.toFixed(1)} Nm | J: {analysis.dynamics.shaftPolarMomentMm4.toLocaleString()} mm^4
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Workshop Dial-Indicator Lift & Radius Table */}
              <div className="border border-[#292929] bg-[#0B0B0B] rounded-[2px] max-h-[155px] overflow-y-auto">
                <table className="w-full text-left border-collapse font-mono-num text-[10px]">
                  <thead className="sticky top-0 bg-[#141414] text-[#8A8A8A] border-b border-[#292929]">
                    <tr>
                      <th className="px-2 py-1">Cam deg</th>
                      <th className="px-2 py-1">Crank deg</th>
                      <th className="px-2 py-1">Cam Lift</th>
                      <th className="px-2 py-1">Profile R</th>
                      <th className="px-2 py-1">Curv R</th>
                      <th className="px-2 py-1">Phi</th>
                      <th className="px-2 py-1">Delta OEM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {regrindReport.samples
                      .filter((s) => Math.abs(s.camAngleDeg) <= 80 && Math.round(s.camAngleDeg) % 10 === 0)
                      .map((s) => (
                        <tr key={s.camAngleDeg} className="border-b border-[#1A1A1A] text-[#D4D4D4]">
                          <td className="px-2 py-0.5 text-[#00D9FF]">{s.camAngleDeg.toFixed(0)}</td>
                          <td className="px-2 py-0.5 text-[#FF9B45]">{s.crankAngleDeg.toFixed(0)}</td>
                          <td className="px-2 py-0.5">{(s.camLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}</td>
                          <td className="px-2 py-0.5">{(s.customRadiusMm * lenScale).toFixed(isImp ? 3 : 2)}</td>
                          <td className={`px-2 py-0.5 ${s.curvatureRadiusMm <= 0 ? 'text-[#EF4444] font-bold' : 'text-[#28C78A]'}`}>
                            {(s.curvatureRadiusMm * lenScale).toFixed(2)}
                          </td>
                          <td className="px-2 py-0.5">{s.pressureAngleDeg.toFixed(1)}</td>
                          <td
                            className={`px-2 py-0.5 ${
                              s.status === 'danger'
                                ? 'text-[#EF4444]'
                                : s.status === 'weld_needed'
                                  ? 'text-[#F2B84B]'
                                  : 'text-[#28C78A]'
                            }`}
                          >
                            {s.deltaRadiusMm >= 0
                              ? `+${(s.deltaRadiusMm * lenScale).toFixed(isImp ? 3 : 2)}`
                              : (s.deltaRadiusMm * lenScale).toFixed(isImp ? 3 : 2)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'custom_spline' && (
        <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-3 flex flex-col lg:flex-row gap-4 items-center">
          <div className="flex-1 w-full space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#F5F5F5]">
                  Monotone Cubic Hermite Custom Cam Profile Editor
                </div>
                <div className="text-[11px] text-[#8A8A8A] text-justify leading-relaxed">
                  Edit normalized rise checkpoints u in (0..1) from seat opening (0,0) to peak nose (1,1).
                </div>
              </div>
              <div
                className={`grid ${params.motionLaw !== 'custom_spline' ? 'grid-cols-2' : 'grid-cols-1'} sm:flex items-center gap-1.5 w-full sm:w-auto`}
              >
                {params.motionLaw !== 'custom_spline' && (
                  <button
                    type="button"
                    onClick={() => onChangeMotionLaw('custom_spline')}
                    className="w-full sm:w-auto min-h-[32px] sm:min-h-[28px] px-2.5 text-[11px] font-semibold rounded-[2px] border border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF] inline-flex items-center justify-center text-center"
                  >
                    Activate Custom Spline Law
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onChangeSplinePoints([...DEFAULT_CUSTOM_SPLINE_POINTS])}
                  className="w-full sm:w-auto min-h-[32px] sm:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 text-[11px] rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset Points</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {params.customSplinePoints.map((pt, idx) => (
                <div key={idx} className="bg-[#141414] border border-[#292929] p-2 rounded-[2px] space-y-1 text-[11px]">
                  <div className="flex items-center justify-between font-mono-num">
                    <span className="text-[#00D9FF]">Knot {idx + 1}: u = {pt.u.toFixed(2)}</span>
                    <span className="text-[#28C78A]">y = {(pt.liftFrac * 100).toFixed(0)}%</span>
                  </div>
                  <SafeRangeSlider
                    ariaLabel={`Spline knot ${idx + 1} lift fraction`}
                    min={0.02}
                    max={0.98}
                    step={0.01}
                    value={pt.liftFrac}
                    onChange={(val) => {
                      const next = params.customSplinePoints.map((old, oi) =>
                        oi === idx ? { ...old, liftFrac: val } : old
                      );
                      onChangeSplinePoints(next);
                      if (params.motionLaw !== 'custom_spline') onChangeMotionLaw('custom_spline');
                    }}
                    className="w-full h-1.5 bg-[#292929] accent-[#00D9FF] rounded-[1px]"
                  />
                </div>
              ))}
            </div>
          </div>

          <LobeCrossSectionPreviewSvg
            analysis={analysis}
            baseCircleDiaMm={params.baseCircleDiameterMm}
          />
        </div>
      )}
    </div>
  );
}
