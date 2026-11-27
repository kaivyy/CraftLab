import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  VALVE_TIMING_STANDARD_THRESHOLDS_MM,
  evaluateValveLiftAtCrankAngle,
  getFourStrokeAtCrankAngle,
  normalizeCrankAngleDeg,
  wrapSignedCrankDeg,
} from '@/modules/camshaft/valveTiming';
import { MetrologyTooltipButton } from '@/components/camshaft/CamshaftMeasurementTools';
import { SafeRangeSlider } from '@/components/ui/CadPrimitives';
import { useLanguage } from '@/core/i18n';
import type {
  CamshaftAnalysisResult,
  CamshaftDesignParams,
  CamUnitSystem,
  FourStrokeName,
  ValveEventDetail,
  ValveMechanicalState,
  ValveTimingAnalysis,
  ValveTimingDetectionMode,
} from '@/modules/camshaft/types';

export interface ValveTimingPanelProps {
  params: CamshaftDesignParams;
  analysis: CamshaftAnalysisResult;
  valveTiming?: ValveTimingAnalysis;
  unitSystem: CamUnitSystem;
  activeCrankDeg: number;
  customThresholdMm: number;
  onChangeTimingMode: (mode: ValveTimingDetectionMode) => void;
  onChangeCustomThresholdMm: (mm: number) => void;
  onChangeCrankDeg?: (degCA: number) => void;
  onChangePhaseTrimDegCam: (trimDegCam: number) => void;
  onExportTimingReport?: (fmt: 'timing_md' | 'timing_json') => void;
}

const THRESHOLD_PRESETS = [
  {
    id: 'sae_j604',
    label: 'SAE J604 (0.15 mm)',
    valueMm: VALVE_TIMING_STANDARD_THRESHOLDS_MM.sae_j604_seat,
  },
  {
    id: 'euro',
    label: 'Euro (0.10 mm)',
    valueMm: VALVE_TIMING_STANDARD_THRESHOLDS_MM.euro_service,
  },
  {
    id: 'jis',
    label: 'JIS (1.00 mm)',
    valueMm: VALVE_TIMING_STANDARD_THRESHOLDS_MM.jis_oem,
  },
  {
    id: 'sae_050',
    label: 'SAE 0.050" (1.27 mm)',
    valueMm: VALVE_TIMING_STANDARD_THRESHOLDS_MM.sae_050,
  },
] as const;

const PHASE_TRIM_PRESETS = [
  { label: 'Adv 4 Cam', trimDegCam: -4 },
  { label: 'Adv 2 Cam', trimDegCam: -2 },
  { label: 'Straight-Up 0', trimDegCam: 0 },
  { label: 'Ret 2 Cam', trimDegCam: 2 },
  { label: 'Ret 4 Cam', trimDegCam: 4 },
] as const;

const STROKE_BANDS: Array<{
  name: FourStrokeName;
  startDeg: number;
  endDeg: number;
  fill: string;
  activeFill: string;
  textColor: string;
}> = [
  {
    name: 'Intake',
    startDeg: 0,
    endDeg: 180,
    fill: 'rgba(0, 217, 255, 0.08)',
    activeFill: 'rgba(0, 217, 255, 0.20)',
    textColor: '#67E8F9',
  },
  {
    name: 'Compression',
    startDeg: 180,
    endDeg: 360,
    fill: 'rgba(148, 163, 184, 0.06)',
    activeFill: 'rgba(148, 163, 184, 0.18)',
    textColor: '#D4D4D4',
  },
  {
    name: 'Power',
    startDeg: 360,
    endDeg: 540,
    fill: 'rgba(251, 146, 60, 0.08)',
    activeFill: 'rgba(251, 146, 60, 0.20)',
    textColor: '#FDBA74',
  },
  {
    name: 'Exhaust',
    startDeg: 540,
    endDeg: 720,
    fill: 'rgba(242, 184, 75, 0.08)',
    activeFill: 'rgba(242, 184, 75, 0.20)',
    textColor: '#FDE68A',
  },
];

/** Split a periodic [start, end) crank interval into non-wrapping [0, 720] segments. */
export function splitWrappedCrankInterval(
  startDeg: number | null,
  endDeg: number | null,
  spanDeg?: number | null
): Array<[number, number]> {
  if (
    startDeg === null ||
    endDeg === null ||
    !Number.isFinite(startDeg) ||
    !Number.isFinite(endDeg)
  ) {
    return [];
  }
  const s = normalizeCrankAngleDeg(startDeg);
  const e = normalizeCrankAngleDeg(endDeg);
  if (spanDeg !== undefined && spanDeg !== null && Number.isFinite(spanDeg)) {
    if (spanDeg <= 1e-6) return [];
    if (spanDeg >= 720 - 1e-6) return [[0, 720]];
    if (Math.abs(s - e) < 1e-6) {
      return spanDeg > 360 ? [[0, 720]] : [];
    }
  }
  if (e > s) {
    return [[s, e]];
  }
  const segments: Array<[number, number]> = [[s, 720]];
  if (e > 1e-6) {
    segments.push([0, e]);
  }
  return segments;
}

function formatThresholdDisplay(thresholdMm: number, unitSystem: CamUnitSystem): string {
  if (!Number.isFinite(thresholdMm) || thresholdMm <= 0) return 'Unavailable';
  const mmText = `${thresholdMm < 0.2 ? thresholdMm.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0') : thresholdMm.toFixed(2)} mm`;
  if (unitSystem === 'imperial') {
    const inchText = `${(thresholdMm / 25.4).toFixed(4)} in`;
    return `${inchText} (${mmText})`;
  }
  return mmText;
}

function formatCycleAngleDelta(origDegCA: number | null, adjDegCA: number | null): string {
  if (
    origDegCA === null ||
    adjDegCA === null ||
    !Number.isFinite(origDegCA) ||
    !Number.isFinite(adjDegCA)
  ) {
    return 'N/A';
  }
  const diff = wrapSignedCrankDeg(adjDegCA - origDegCA);
  if (Math.abs(diff) < 0.05) return '0.0 CA';
  return `${diff > 0 ? '+' : ''}${diff.toFixed(1)} CA`;
}

function formatScalarDelta(orig: number | null, adj: number | null, decimals: number, suffix: string): string {
  if (orig === null || adj === null || !Number.isFinite(orig) || !Number.isFinite(adj)) {
    return 'N/A';
  }
  const diff = adj - orig;
  if (Math.abs(diff) < Math.pow(10, -decimals) * 0.5) {
    return `${(0).toFixed(decimals)} ${suffix}`.trim();
  }
  return `${diff > 0 ? '+' : ''}${diff.toFixed(decimals)} ${suffix}`.trim();
}

function getStateBadgeClasses(state: ValveMechanicalState): string {
  if (state === 'Open') return 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]';
  if (state === 'Opening Ramp') return 'border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF]';
  if (state === 'Closing Ramp') return 'border-[#F2B84B]/60 bg-[#F2B84B]/15 text-[#F2B84B]';
  return 'border-[#333333] bg-[#141414] text-[#D4D4D4]';
}

export function LinearTimingDiagram720Svg({
  valveTiming,
  params,
  analysis,
  unitSystem,
  activeCrankDeg,
  onChangeCrankDeg,
}: {
  valveTiming: ValveTimingAnalysis;
  params: CamshaftDesignParams;
  analysis: CamshaftAnalysisResult;
  unitSystem: CamUnitSystem;
  activeCrankDeg: number;
  onChangeCrankDeg?: (degCA: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const rawNorm = normalizeCrankAngleDeg(activeCrankDeg);
  const cursorDeg =
    Number.isFinite(activeCrankDeg) && Math.abs(activeCrankDeg - 720) < 1e-6
      ? 720
      : Number.isFinite(rawNorm)
        ? rawNorm
        : 0;
  const activeStroke = getFourStrokeAtCrankAngle(cursorDeg);

  const isImp = unitSystem === 'imperial';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const lenUnit = isImp ? 'in' : 'mm';

  const svgWidth = 780;
  const svgHeight = 204;
  const padL = 62;
  const padR = 22;
  const plotW = svgWidth - padL - padR;
  const xAtDeg = (deg: number) =>
    padL + (Math.min(720, Math.max(0, deg)) / 720) * plotW;

  const clampLabelX = (x: number) =>
    Math.min(padL + plotW - 26, Math.max(padL + 26, x));

  const scrubFromClientX = (clientX: number) => {
    if (!svgRef.current || !onChangeCrankDeg) return;
    const rect = svgRef.current.getBoundingClientRect();
    const pxLeft = rect.left + (padL / svgWidth) * rect.width;
    const pxWidth = Math.max(1, (plotW / svgWidth) * rect.width);
    const ratio = Math.min(1, Math.max(0, (clientX - pxLeft) / pxWidth));
    const deg = Math.round(ratio * 720);
    onChangeCrankDeg(Math.min(720, Math.max(0, deg)));
  };

  const snap = valveTiming.snapshot;
  const { ivo, ivc, evo, evc } = snap.events;

  const exhaustSegments = useMemo(
    () =>
      evo.available && evc.available
        ? splitWrappedCrankInterval(
            evo.crankAngleDeg,
            evc.crankAngleDeg,
            snap.exhaustDurationDegCA
          )
        : [],
    [evo.available, evo.crankAngleDeg, evc.available, evc.crankAngleDeg, snap.exhaustDurationDegCA]
  );

  const intakeSegments = useMemo(
    () =>
      ivo.available && ivc.available
        ? splitWrappedCrankInterval(
            ivo.crankAngleDeg,
            ivc.crankAngleDeg,
            snap.intakeDurationDegCA
          )
        : [],
    [ivo.available, ivo.crankAngleDeg, ivc.available, ivc.crankAngleDeg, snap.intakeDurationDegCA]
  );

  const overlapSegments = useMemo(
    () =>
      snap.overlap.hasOverlap &&
      snap.overlap.overlapDegCA > 0 &&
      snap.overlap.startCrankAngleDeg !== null &&
      snap.overlap.endCrankAngleDeg !== null
        ? splitWrappedCrankInterval(
            snap.overlap.startCrankAngleDeg,
            snap.overlap.endCrankAngleDeg,
            snap.overlap.overlapDegCA
          )
        : [],
    [
      snap.overlap.hasOverlap,
      snap.overlap.overlapDegCA,
      snap.overlap.startCrankAngleDeg,
      snap.overlap.endCrankAngleDeg,
    ]
  );

  const eclCycleCA = snap.centerlines.available ? snap.centerlines.eclCycleCrankDeg : null;
  const iclCycleCA = snap.centerlines.available ? snap.centerlines.iclCycleCrankDeg : null;

  const liveInspection = useMemo(() => {
    const baseIcl = params.intakeCenterlineDegCA;
    const baseEcl = params.lobeSeparationAngleDegCam * 2 - baseIcl;
    return evaluateValveLiftAtCrankAngle(
      cursorDeg,
      analysis.intakeProfile,
      analysis.exhaustProfile,
      baseIcl,
      baseEcl,
      params.lobeAngularTrimDegCam ?? 0,
      valveTiming.thresholdMm
    );
  }, [
    cursorDeg,
    analysis.intakeProfile,
    analysis.exhaustProfile,
    params.intakeCenterlineDegCA,
    params.lobeSeparationAngleDegCam,
    params.lobeAngularTrimDegCam,
    valveTiming.thresholdMm,
  ]);

  return (
    <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2.5 space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-caption">
        <div className="font-semibold text-[#F5F5F5]">
          720 degCA Linear Valve Timing Diagram (0/720 = TDC Overlap, 360 = TDC Fire)
        </div>
        <div className="font-mono-num text-[#D4D4D4]">
          Click or drag cursor to scrub cycle angle
        </div>
      </div>

      <svg
        ref={svgRef}
        data-preserve-dark="true"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="slider"
        tabIndex={0}
        aria-label="720 degCA Linear Valve Timing Diagram Cursor"
        aria-valuemin={0}
        aria-valuemax={720}
        aria-valuenow={Math.round(cursorDeg)}
        className="w-full h-auto block select-none touch-pan-y cursor-crosshair bg-[#0A0A0A] border border-[#222222] rounded-[2px]"
        onPointerDown={(e) => {
          if (!onChangeCrankDeg) return;
          if (e.pointerType !== 'touch') {
            draggingRef.current = true;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore synthetic event environments without active pointerId
            }
          }
          scrubFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) {
            scrubFromClientX(e.clientX);
          }
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        onLostPointerCapture={() => {
          draggingRef.current = false;
        }}
        onKeyDown={(e) => {
          if (!onChangeCrankDeg) return;
          const step = e.shiftKey ? 10 : 2;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onChangeCrankDeg(normalizeCrankAngleDeg(cursorDeg + step));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onChangeCrankDeg(normalizeCrankAngleDeg(cursorDeg - step));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onChangeCrankDeg(0);
          } else if (e.key === 'End') {
            e.preventDefault();
            onChangeCrankDeg(720);
          }
        }}
      >
        {/* Four-stroke phase bands */}
        {STROKE_BANDS.map((band) => {
          const x0 = xAtDeg(band.startDeg);
          const w = xAtDeg(band.endDeg) - x0;
          const isCurrent = band.name === activeStroke;
          return (
            <g key={band.name}>
              <rect
                x={x0}
                y={18}
                width={w}
                height={24}
                fill={isCurrent ? band.activeFill : band.fill}
                stroke={isCurrent ? band.textColor : '#262626'}
                strokeWidth={isCurrent ? 1 : 0.7}
              />
              <text
                x={x0 + w * 0.5}
                y={33}
                fill={isCurrent ? '#F5F5F5' : band.textColor}
                fontSize="10"
                fontWeight={isCurrent ? '700' : '500'}
                textAnchor="middle"
              >
                {band.name} ({band.startDeg}-{band.endDeg})
              </text>
            </g>
          );
        })}

        {/* Minor 90 degCA gridlines */}
        {[90, 270, 450, 630].map((deg) => (
          <line
            key={deg}
            x1={xAtDeg(deg)}
            y1={42}
            x2={xAtDeg(deg)}
            y2={170}
            stroke="#1A1A1A"
            strokeDasharray="2 3"
          />
        ))}

        {/* Major TDC / BDC boundary lines */}
        {[
          { deg: 0, label: '0 TDC OVL', color: '#F2B84B' },
          { deg: 180, label: '180 BDC In', color: '#64748B' },
          { deg: 360, label: '360 TDC Fire', color: '#F2B84B' },
          { deg: 540, label: '540 BDC Pwr', color: '#64748B' },
          { deg: 720, label: '720 TDC OVL', color: '#F2B84B' },
        ].map((mark) => {
          const x = xAtDeg(mark.deg);
          const anchor = mark.deg === 0 ? 'start' : mark.deg === 720 ? 'end' : 'middle';
          return (
            <g key={mark.deg}>
              <line
                x1={x}
                y1={42}
                x2={x}
                y2={172}
                stroke={mark.color}
                strokeOpacity={0.55}
                strokeDasharray="3 3"
              />
              <text
                x={x}
                y={186}
                fill="#D4D4D4"
                fontSize="9.5"
                textAnchor={anchor}
                fontFamily="monospace"
              >
                {mark.label}
              </text>
            </g>
          );
        })}

        {/* Overlap highlight band (rendered strictly when hasOverlap === true) */}
        {overlapSegments.map(([s, e], idx) => {
          const x0 = xAtDeg(s);
          const w = Math.max(2, xAtDeg(e) - x0);
          return (
            <g key={`ovl-${idx}`}>
              <rect
                x={x0}
                y={52}
                width={w}
                height={108}
                fill="rgba(242, 184, 75, 0.16)"
                stroke="#F2B84B"
                strokeWidth={1}
                strokeDasharray="3 2"
              />
            </g>
          );
        })}

        {overlapSegments.length > 0 && (
          <text
            x={clampLabelX(
              xAtDeg(overlapSegments[0][0]) +
                (xAtDeg(overlapSegments[0][1]) - xAtDeg(overlapSegments[0][0])) * 0.5
            )}
            y={109}
            fill="#FDE68A"
            fontSize="9.5"
            fontWeight="600"
            textAnchor="middle"
            fontFamily="monospace"
          >
            OVL {snap.overlap.overlapDegCA.toFixed(1)} CA
          </text>
        )}

        {/* Exhaust track */}
        <text x={8} y={79} fill="#FB923C" fontSize="10" fontWeight="700">
          EXHAUST
        </text>
        <rect
          x={padL}
          y={60}
          width={plotW}
          height={30}
          fill="#121212"
          stroke="#262626"
          rx={2}
        />
        {exhaustSegments.length > 0 ? (
          exhaustSegments.map(([s, e], idx) => {
            const x0 = xAtDeg(s);
            const w = Math.max(2, xAtDeg(e) - x0);
            return (
              <rect
                key={`ex-${idx}`}
                x={x0}
                y={64}
                width={w}
                height={22}
                fill="rgba(251, 146, 60, 0.32)"
                stroke="#FB923C"
                strokeWidth={1.5}
                rx={1.5}
              />
            );
          })
        ) : (
          <text x={padL + plotW * 0.5} y={79} fill="#F2B84B" fontSize="10" textAnchor="middle">
            Exhaust timing unavailable at active threshold
          </text>
        )}

        {evo.available && evo.crankAngleDeg !== null && (
          <g>
            <line
              x1={xAtDeg(evo.crankAngleDeg)}
              y1={56}
              x2={xAtDeg(evo.crankAngleDeg)}
              y2={94}
              stroke="#FB923C"
              strokeWidth={1.6}
            />
            <text
              x={clampLabelX(xAtDeg(evo.crankAngleDeg))}
              y={54}
              fill="#FDBA74"
              fontSize="9"
              textAnchor="middle"
              fontFamily="monospace"
            >
              EVO {evo.crankAngleDeg.toFixed(0)}
            </text>
          </g>
        )}

        {evc.available && evc.crankAngleDeg !== null && (
          <g>
            <line
              x1={xAtDeg(evc.crankAngleDeg)}
              y1={56}
              x2={xAtDeg(evc.crankAngleDeg)}
              y2={94}
              stroke="#FB923C"
              strokeWidth={1.6}
            />
            <text
              x={clampLabelX(xAtDeg(evc.crankAngleDeg))}
              y={54}
              fill="#FDBA74"
              fontSize="9"
              textAnchor="middle"
              fontFamily="monospace"
            >
              EVC {evc.crankAngleDeg.toFixed(0)}
            </text>
          </g>
        )}

        {eclCycleCA !== null && (
          <g>
            <circle cx={xAtDeg(eclCycleCA)} cy={75} r={3.5} fill="#FB923C" stroke="#080808" />
            <text
              x={clampLabelX(xAtDeg(eclCycleCA))}
              y={78}
              fill="#F5F5F5"
              fontSize="8.5"
              fontWeight="700"
              textAnchor="middle"
              dy="-8"
              fontFamily="monospace"
            >
              ECL
            </text>
          </g>
        )}

        {/* Intake track */}
        <text x={8} y={136} fill="#00D9FF" fontSize="10" fontWeight="700">
          INTAKE
        </text>
        <rect
          x={padL}
          y={117}
          width={plotW}
          height={30}
          fill="#121212"
          stroke="#262626"
          rx={2}
        />
        {intakeSegments.length > 0 ? (
          intakeSegments.map(([s, e], idx) => {
            const x0 = xAtDeg(s);
            const w = Math.max(2, xAtDeg(e) - x0);
            return (
              <rect
                key={`in-${idx}`}
                x={x0}
                y={121}
                width={w}
                height={22}
                fill="rgba(0, 217, 255, 0.30)"
                stroke="#00D9FF"
                strokeWidth={1.5}
                rx={1.5}
              />
            );
          })
        ) : (
          <text x={padL + plotW * 0.5} y={136} fill="#F2B84B" fontSize="10" textAnchor="middle">
            Intake timing unavailable at active threshold
          </text>
        )}

        {ivo.available && ivo.crankAngleDeg !== null && (
          <g>
            <line
              x1={xAtDeg(ivo.crankAngleDeg)}
              y1={113}
              x2={xAtDeg(ivo.crankAngleDeg)}
              y2={151}
              stroke="#00D9FF"
              strokeWidth={1.6}
            />
            <text
              x={clampLabelX(xAtDeg(ivo.crankAngleDeg))}
              y={162}
              fill="#67E8F9"
              fontSize="9"
              textAnchor="middle"
              fontFamily="monospace"
            >
              IVO {ivo.crankAngleDeg.toFixed(0)}
            </text>
          </g>
        )}

        {ivc.available && ivc.crankAngleDeg !== null && (
          <g>
            <line
              x1={xAtDeg(ivc.crankAngleDeg)}
              y1={113}
              x2={xAtDeg(ivc.crankAngleDeg)}
              y2={151}
              stroke="#00D9FF"
              strokeWidth={1.6}
            />
            <text
              x={clampLabelX(xAtDeg(ivc.crankAngleDeg))}
              y={162}
              fill="#67E8F9"
              fontSize="9"
              textAnchor="middle"
              fontFamily="monospace"
            >
              IVC {ivc.crankAngleDeg.toFixed(0)}
            </text>
          </g>
        )}

        {iclCycleCA !== null && (
          <g>
            <circle cx={xAtDeg(iclCycleCA)} cy={132} r={3.5} fill="#00D9FF" stroke="#080808" />
            <text
              x={clampLabelX(xAtDeg(iclCycleCA))}
              y={135}
              fill="#F5F5F5"
              fontSize="8.5"
              fontWeight="700"
              textAnchor="middle"
              dy="-8"
              fontFamily="monospace"
            >
              ICL
            </text>
          </g>
        )}

        {/* Active vertical crank cursor */}
        {(() => {
          const cx = xAtDeg(cursorDeg);
          return (
            <g>
              <line x1={cx} y1={14} x2={cx} y2={172} stroke="#28C78A" strokeWidth={2} />
              <polygon points={`${cx - 5},12 ${cx + 5},12 ${cx},18`} fill="#28C78A" />
              <rect
                x={Math.min(padL + plotW - 44, Math.max(padL, cx - 22))}
                y={1}
                width={44}
                height={12}
                rx={2}
                fill="#0D0D0D"
                stroke="#28C78A"
                strokeWidth={0.8}
              />
              <text
                x={Math.min(padL + plotW - 22, Math.max(padL + 22, cx))}
                y={10}
                fill="#28C78A"
                fontSize="8.5"
                fontWeight="700"
                textAnchor="middle"
                fontFamily="monospace"
              >
                {cursorDeg.toFixed(0)} CA
              </text>
            </g>
          );
        })()}
      </svg>

      {/* Live cursor telemetry + quick stroke snap bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-caption font-mono-num">
        <div className="bg-[#141414] border border-[#292929] px-2 py-1.5 rounded-[2px]">
          <span className="block text-2xs text-[#94A3B8] font-sans">Crank / Cam</span>
          <span className="text-[#28C78A] font-semibold">
            {liveInspection.crankAngleDeg.toFixed(1)} CA / {liveInspection.camAngleDeg.toFixed(1)} Cam
          </span>
        </div>
        <div className="bg-[#141414] border border-[#292929] px-2 py-1.5 rounded-[2px]">
          <span className="block text-2xs text-[#94A3B8] font-sans">Stroke</span>
          <span className="text-[#F5F5F5] font-semibold">
            {liveInspection.stroke}
            {liveInspection.isOverlapNow ? ' (Overlap)' : ''}
          </span>
        </div>
        <div className="bg-[#141414] border border-[#292929] px-2 py-1.5 rounded-[2px]">
          <span className="block text-2xs text-[#94A3B8] font-sans">Intake Valve</span>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[#00D9FF] font-semibold">
              {(liveInspection.intakeValveLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}
            </span>
            <span className={`px-1 py-0.5 text-micro rounded-[2px] border ${getStateBadgeClasses(liveInspection.intakeState)}`}>
              {liveInspection.intakeState}
            </span>
          </div>
        </div>
        <div className="bg-[#141414] border border-[#292929] px-2 py-1.5 rounded-[2px]">
          <span className="block text-2xs text-[#94A3B8] font-sans">Exhaust Valve</span>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[#FB923C] font-semibold">
              {(liveInspection.exhaustValveLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}
            </span>
            <span className={`px-1 py-0.5 text-micro rounded-[2px] border ${getStateBadgeClasses(liveInspection.exhaustState)}`}>
              {liveInspection.exhaustState}
            </span>
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 grid grid-cols-4 sm:grid-cols-2 gap-1">
          {[
            { label: '0 TDC', deg: 0 },
            { label: '180 BDC', deg: 180 },
            { label: '360 Fire', deg: 360 },
            { label: '540 BDC', deg: 540 },
          ].map((snapBtn) => (
            <button
              key={snapBtn.label}
              type="button"
              onClick={() => onChangeCrankDeg?.(snapBtn.deg)}
              className="min-h-[36px] sm:min-h-[24px] px-1 text-2xs rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
            >
              {snapBtn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function EventOverviewCard({
  title,
  accentColor,
  event,
}: {
  title: string;
  accentColor: string;
  event: ValveEventDetail;
}) {
  return (
    <div className="bg-[#141414] border border-[#292929] rounded-[2px] p-2.5 space-y-1 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-caption font-semibold text-[#D4D4D4]">{title}</span>
        <span className="text-2xs font-mono-num text-[#94A3B8]">
          @ {event.thresholdMm < 0.2 ? event.thresholdMm.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0') : event.thresholdMm.toFixed(2)} mm
        </span>
      </div>
      {event.available && event.crankAngleDeg !== null && event.camAngleDeg !== null ? (
        <>
          <div className="text-sm font-mono-num font-semibold" style={{ color: accentColor }}>
            {event.relativeLabel}
          </div>
          <div className="text-caption font-mono-num text-[#F5F5F5]">
            {event.crankAngleDeg.toFixed(1)} degCA | {event.camAngleDeg.toFixed(1)} degCam
          </div>
          <div className="text-2xs text-[#94A3B8] truncate" title={event.method}>
            {event.method}
            {event.crossingCount > 1 ? ` (${event.crossingCount} crossings)` : ''}
          </div>
        </>
      ) : (
        <>
          <div className="text-sm font-mono-num font-semibold text-[#F2B84B]">Unavailable</div>
          <div className="text-caption text-[#D4D4D4] leading-snug">{event.method}</div>
        </>
      )}
    </div>
  );
}

export function ValveTimingPanel({
  params,
  analysis,
  valveTiming: valveTimingProp,
  unitSystem,
  activeCrankDeg,
  customThresholdMm,
  onChangeTimingMode,
  onChangeCustomThresholdMm,
  onChangeCrankDeg,
  onChangePhaseTrimDegCam,
  onExportTimingReport,
}: ValveTimingPanelProps) {
  const { language, t } = useLanguage();
  const valveTiming = valveTimingProp ?? analysis.valveTiming;
  const [customInputText, setCustomInputText] = useState<string>(() =>
    String(Number(customThresholdMm.toFixed(4)))
  );
  const [customInputInvalid, setCustomInputInvalid] = useState(false);

  useEffect(() => {
    setCustomInputText(String(Number(customThresholdMm.toFixed(4))));
    setCustomInputInvalid(false);
  }, [customThresholdMm]);

  const isImp = unitSystem === 'imperial';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const lenUnit = isImp ? 'in' : 'mm';
  const intakeLashMm = params.valveLashMm;
  const exhaustLashMm = params.exhaustValveLashMm ?? params.valveLashMm;

  const snap = valveTiming.snapshot;
  const cmp = valveTiming.phaseComparison;
  const isAsymmetric =
    snap.centerlines.isIntakeAsymmetric || snap.centerlines.isExhaustAsymmetric;

  const statusMeta = (() => {
    switch (valveTiming.validationStatus) {
      case 'Valid':
        return {
          container: 'border-[#28C78A]/45 bg-[#28C78A]/10 text-[#F5F5F5]',
          badge: 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]',
          icon: <CheckCircle2 className="w-4 h-4 text-[#28C78A] shrink-0" aria-hidden="true" />,
        };
      case 'Warning':
        return {
          container: 'border-[#F2B84B]/50 bg-[#F2B84B]/10 text-[#F5F5F5]',
          badge: 'border-[#F2B84B]/60 bg-[#F2B84B]/15 text-[#F2B84B]',
          icon: <AlertTriangle className="w-4 h-4 text-[#F2B84B] shrink-0" aria-hidden="true" />,
        };
      case 'Not Evaluated':
        return {
          container: 'border-[#00D9FF]/45 bg-[#00D9FF]/10 text-[#F5F5F5]',
          badge: 'border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF]',
          icon: <Info className="w-4 h-4 text-[#00D9FF] shrink-0" aria-hidden="true" />,
        };
      case 'Invalid Input':
        return {
          container: 'border-[#EF5350]/60 bg-[#EF5350]/12 text-[#F5F5F5]',
          badge: 'border-[#EF5350]/60 bg-[#EF5350]/20 text-[#FCA5A5]',
          icon: <XCircle className="w-4 h-4 text-[#EF5350] shrink-0" aria-hidden="true" />,
        };
    }
  })();

  return (
    <div className="space-y-3 min-w-0">
      {/* 1. Validation Status Strip */}
      <div
        role={valveTiming.validationStatus === 'Invalid Input' ? 'alert' : 'status'}
        className={`border rounded-[2px] px-3 py-2 space-y-1.5 ${statusMeta.container}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {statusMeta.icon}
            <span className={`px-1.5 py-0.5 text-2xs font-mono-num font-semibold rounded-[2px] border ${statusMeta.badge}`}>
              {valveTiming.validationStatus}
            </span>
            <span className="text-xs font-medium text-[#F5F5F5]">
              {t('Curve-Derived Timing @', 'Timing Terhitung Kurva @')}{' '}
              {formatThresholdDisplay(valveTiming.thresholdMm, unitSystem)}
            </span>
            <MetrologyTooltipButton
              title={t(
                'Valve Curve Timing & Multi-Peak Detection',
                'Pembacaan Timing Kurva Katup & Peringatan Multi-Puncak'
              )}
              summary={t(
                'Computes IVO/IVC/EVO/EVC, net duration (degCA), overlap, ICL/ECL, and flags multi-peak lobes (MULTI_PEAK_PROFILE) above the checking lift.',
                'Menghitung IVO/IVC/EVO/EVC, durasi bersih (degCA), overlap, ICL/ECL, serta menandai bila kurva cam memiliki lebih dari satu puncak (MULTI_PEAK_PROFILE) di atas ketinggian cek.'
              )}
              diagramId="piston_cam_live_link"
              recommendedTool={t(
                '0.01 mm Dial Gauge + >= 180 mm Degree Wheel + Piston Stop (or export Timing .md / .json).',
                'Dial Gauge 0.01 mm + Busur Derajat >= 180 mm + Piston Stop (atau ekspor Timing .md / .json).'
              )}
              howToUse={t(
                'Pick your checking lift standard (SAE J604, Euro 0.10, JIS 1.00, SAE 0.050 in), adjust Cam Trim phase if needed, and watch for double-peak or threshold warnings.',
                'Pilih standar cek (SAE J604, Euro 0.10, JIS 1.00, SAE 0.050 in), ubah geseran fase Cam Trim bila perlu, dan perhatikan badge Warning bila muncul profil dua-puncak atau melewati batas cek.'
              )}
              implementationSteps={
                language === 'id'
                  ? [
                      'Pilih standar cek yang sesuai manual pabrikan motor/mobil Anda (umumnya 1.00 mm untuk motor Jepang atau 1.27 mm / 0.050 in untuk mesin balap/mobil).',
                      'Pastikan status menunjukkan Valid; bila muncul INTAKE_MULTI_PEAK_PROFILE atau EXHAUST_MULTI_PEAK_PROFILE, haluskan kembali kurva spline atau ubah bentuk nose.',
                      'Ekspor laporan Timing .md atau .json untuk arsip dial kartu spesifikasi di bengkel.',
                    ]
                  : [
                      'Select the checking threshold specified in your OEM service manual (typically 1.00 mm for Japanese motorcycles or 1.27 mm / 0.050 in for automotive/racing).',
                      'Verify Valid status; if INTAKE_MULTI_PEAK_PROFILE or EXHAUST_MULTI_PEAK_PROFILE triggers, smooth your spline points or nose radius.',
                      'Export Timing .md or .json specification sheets for workshop degreeing logs.',
                    ]
              }
              fallbackSingleTool={t(
                'Clamp a 1.00 mm feeler strip at zero lash under the rocker/tappet instead of a dial indicator to read opening/closing angles.',
                'Gunakan bilah feeler gauge setebal 1.00 mm di celah pelatuk pada nol-lash sebagai pengganti dial indicator untuk menentukan sudut awal buka/tutup.'
              )}
              sourceCitation="SAE J604 Valve Timing Convention & Blair SAE R-186"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-2xs font-mono-num text-[#D4D4D4]">
              In Lash {(intakeLashMm * lenScale).toFixed(isImp ? 4 : 2)} {lenUnit} | Ex Lash{' '}
              {(exhaustLashMm * lenScale).toFixed(isImp ? 4 : 2)} {lenUnit}
            </span>
            {onExportTimingReport && (
              <>
                <button
                  type="button"
                  onClick={() => onExportTimingReport('timing_md')}
                  aria-label="Export Valve Timing Markdown Report"
                  className="min-h-[36px] sm:min-h-[26px] inline-flex items-center gap-1 px-2 text-2xs font-medium rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>Timing .md</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExportTimingReport('timing_json')}
                  aria-label="Export Valve Timing JSON Report"
                  className="min-h-[36px] sm:min-h-[26px] inline-flex items-center gap-1 px-2 text-2xs font-medium rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>Timing .json</span>
                </button>
              </>
            )}
          </div>
        </div>

        {valveTiming.issues.length > 0 && (
          <ul className="space-y-0.5 text-caption text-[#F5F5F5] pl-6 list-disc">
            {valveTiming.issues.map((issue) => (
              <li key={issue.code}>
                <span className="font-mono-num text-2xs text-[#FDE68A] mr-1.5">[{issue.code}]</span>
                <span>{issue.message}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 2. Timing Reference & Threshold Selector */}
      <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2.5 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="text-xs font-semibold text-[#F5F5F5]">
            Timing Reference &amp; Lift Detection Threshold
          </span>
          <span className="text-2xs font-mono-num text-[#94A3B8]">
            Cycle Convention: 0/720 TDC Overlap | 180 BDC Intake | 360 TDC Fire | 540 BDC Power
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5" role="group" aria-label="Valve Timing Detection Mode">
          <button
            type="button"
            aria-pressed={valveTiming.detectionMode === 'seat'}
            onClick={() => onChangeTimingMode('seat')}
            className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1.5 text-caption font-medium rounded-[2px] border text-left sm:text-center transition-colors ${
              valveTiming.detectionMode === 'seat'
                ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
            }`}
          >
            Seat (0.01 mm)
          </button>

          <button
            type="button"
            aria-pressed={valveTiming.detectionMode === 'checking_height'}
            onClick={() => onChangeTimingMode('checking_height')}
            className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1.5 text-caption font-medium rounded-[2px] border text-left sm:text-center transition-colors ${
              valveTiming.detectionMode === 'checking_height'
                ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
            }`}
          >
            Checking Height ({params.checkingLiftMm.toFixed(2)} mm)
          </button>

          <button
            type="button"
            aria-pressed={valveTiming.detectionMode === 'custom_threshold'}
            onClick={() => onChangeTimingMode('custom_threshold')}
            className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1.5 text-caption font-medium rounded-[2px] border text-left sm:text-center transition-colors ${
              valveTiming.detectionMode === 'custom_threshold'
                ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
            }`}
          >
            Custom Threshold
          </button>
        </div>

        {/* Custom threshold input + quick industry presets */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2 pt-1 border-t border-[#1D1D1D]">
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="vt-custom-threshold-mm" className="text-caption text-[#D4D4D4]">
              Threshold (mm)
            </label>
            <input
              id="vt-custom-threshold-mm"
              type="number"
              min={0.005}
              max={10}
              step={0.01}
              value={
                valveTiming.detectionMode === 'custom_threshold'
                  ? customInputText
                  : valveTiming.thresholdMm.toFixed(valveTiming.thresholdMm < 0.2 ? 4 : 2)
              }
              onFocus={() => {
                if (valveTiming.detectionMode !== 'custom_threshold') {
                  setCustomInputText(
                    valveTiming.thresholdMm.toFixed(valveTiming.thresholdMm < 0.2 ? 4 : 2)
                  );
                  onChangeTimingMode('custom_threshold');
                }
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setCustomInputText(raw);
                if (valveTiming.detectionMode !== 'custom_threshold') {
                  onChangeTimingMode('custom_threshold');
                }
                const parsed = parseFloat(raw);
                if (Number.isFinite(parsed) && parsed > 0) {
                  setCustomInputInvalid(false);
                  onChangeCustomThresholdMm(parsed);
                } else {
                  setCustomInputInvalid(true);
                }
              }}
              className={`w-24 bg-[#141414] border rounded-[2px] px-2 py-1 text-right font-mono-num text-xs text-[#F5F5F5] focus:border-[#00D9FF] ${
                customInputInvalid ? 'border-[#EF5350]' : 'border-[#292929]'
              }`}
            />
            {customInputInvalid && (
              <span className="text-2xs text-[#FCA5A5]">Enter &gt; 0 mm</span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 flex-1">
            {THRESHOLD_PRESETS.map((preset) => {
              const active =
                valveTiming.detectionMode === 'custom_threshold' &&
                Math.abs(valveTiming.thresholdMm - preset.valueMm) < 1e-4;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onChangeCustomThresholdMm(preset.valueMm);
                    onChangeTimingMode('custom_threshold');
                  }}
                  className={`min-h-[40px] sm:min-h-[26px] px-2 py-1 text-2xs font-mono-num rounded-[2px] border transition-colors ${
                    active
                      ? 'border-[#F2B84B] bg-[#F2B84B]/15 text-[#F2B84B] font-semibold'
                      : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Timing Overview Cards */}
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
          <EventOverviewCard
            title="IVO (Intake Valve Open)"
            accentColor="#00D9FF"
            event={snap.events.ivo}
          />
          <EventOverviewCard
            title="IVC (Intake Valve Close)"
            accentColor="#00D9FF"
            event={snap.events.ivc}
          />
          <EventOverviewCard
            title="EVO (Exhaust Valve Open)"
            accentColor="#FB923C"
            event={snap.events.evo}
          />
          <EventOverviewCard
            title="EVC (Exhaust Valve Close)"
            accentColor="#FB923C"
            event={snap.events.evc}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
          <div className="bg-[#141414] border border-[#292929] rounded-[2px] p-2.5 space-y-1">
            <span className="block text-caption font-semibold text-[#D4D4D4]">
              Intake &amp; Exhaust Duration
            </span>
            <div className="font-mono-num text-xs text-[#00D9FF]">
              In:{' '}
              {snap.intakeDurationDegCA !== null && snap.intakeDurationDegCam !== null
                ? `${snap.intakeDurationDegCA.toFixed(1)} CA (${snap.intakeDurationDegCam.toFixed(1)} Cam)`
                : 'Unavailable'}
            </div>
            <div className="font-mono-num text-xs text-[#FB923C]">
              Ex:{' '}
              {snap.exhaustDurationDegCA !== null && snap.exhaustDurationDegCam !== null
                ? `${snap.exhaustDurationDegCA.toFixed(1)} CA (${snap.exhaustDurationDegCam.toFixed(1)} Cam)`
                : 'Unavailable'}
            </div>
          </div>

          <div className="bg-[#141414] border border-[#292929] rounded-[2px] p-2.5 space-y-1">
            <span className="block text-caption font-semibold text-[#D4D4D4]">
              Valve Overlap
            </span>
            {!snap.overlap.available ? (
              <div className="text-xs font-mono-num text-[#F2B84B]">Unavailable</div>
            ) : snap.overlap.hasOverlap ? (
              <div className="text-sm font-mono-num font-semibold text-[#F2B84B]">
                {snap.overlap.overlapDegCA.toFixed(1)} degCA ({snap.overlap.startCrankAngleDeg?.toFixed(1)} to{' '}
                {snap.overlap.endCrankAngleDeg?.toFixed(1)} CA)
              </div>
            ) : (
              <div className="text-sm font-mono-num font-semibold text-[#D4D4D4]">
                0.0 degCA (No Overlap)
              </div>
            )}
            <p className="text-2xs text-[#94A3B8] leading-snug">{snap.overlap.explanation}</p>
          </div>

          <div className="bg-[#141414] border border-[#292929] rounded-[2px] p-2.5 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-caption font-semibold text-[#D4D4D4]">
                LSA, ICL &amp; ECL
              </span>
              <span
                className={`px-1.5 py-0.5 text-micro font-mono-num rounded-[2px] border ${
                  isAsymmetric
                    ? 'border-[#F2B84B]/60 bg-[#F2B84B]/15 text-[#F2B84B]'
                    : 'border-[#28C78A]/50 bg-[#28C78A]/15 text-[#28C78A]'
                }`}
              >
                {isAsymmetric ? 'Asymmetric' : 'Symmetric'}
              </span>
            </div>
            {snap.centerlines.available &&
            snap.centerlines.lsaDegCam !== null &&
            snap.centerlines.iclDegCA !== null &&
            snap.centerlines.eclDegCA !== null ? (
              <>
                <div className="font-mono-num text-xs text-[#F2B84B]">
                  LSA {snap.centerlines.lsaDegCam.toFixed(1)} Cam (LCA {(snap.centerlines.lsaDegCam * 2).toFixed(1)} CA)
                </div>
                <div className="font-mono-num text-xs text-[#F5F5F5]">
                  ICL {snap.centerlines.iclDegCA.toFixed(1)} CA | ECL {snap.centerlines.eclDegCA.toFixed(1)} CA
                </div>
                <div className="text-2xs text-[#94A3B8] truncate" title={snap.centerlines.method}>
                  {snap.centerlines.method}
                </div>
              </>
            ) : (
              <div className="text-xs font-mono-num text-[#F2B84B]">
                Unavailable ({snap.centerlines.method})
              </div>
            )}
          </div>

          <div className="bg-[#141414] border border-[#292929] rounded-[2px] p-2.5 space-y-1">
            <span className="block text-caption font-semibold text-[#D4D4D4]">
              Peak Valve Lift &amp; Angles
            </span>
            <div className="font-mono-num text-xs text-[#00D9FF]">
              In: {(snap.intakePeakLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit} @{' '}
              {snap.intakePeakCrankAngleDeg !== null
                ? `${snap.intakePeakCrankAngleDeg.toFixed(1)} CA`
                : 'N/A'}
            </div>
            <div className="font-mono-num text-xs text-[#FB923C]">
              Ex: {(snap.exhaustPeakLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit} @{' '}
              {snap.exhaustPeakCrankAngleDeg !== null
                ? `${snap.exhaustPeakCrankAngleDeg.toFixed(1)} CA`
                : 'N/A'}
            </div>
            <div className="text-2xs font-mono-num text-[#94A3B8]">
              Dynamic CR: {Number.isFinite(cmp.adjustedDcr) ? `${cmp.adjustedDcr.toFixed(2)}:1` : 'N/A'}
            </div>
          </div>
        </div>
      </div>

      {/* 4. 720 degCA Linear Valve Timing Diagram */}
      <LinearTimingDiagram720Svg
        valveTiming={valveTiming}
        params={params}
        analysis={analysis}
        unitSystem={unitSystem}
        activeCrankDeg={activeCrankDeg}
        onChangeCrankDeg={onChangeCrankDeg}
      />

      {/* 5. Camshaft Advance & Retard Analyzer */}
      <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2.5 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#F5F5F5]">
                Camshaft Advance &amp; Retard Analyzer (1 degCam = 2 degCA)
              </span>
              <span
                className={`px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border ${
                  cmp.direction === 'Straight-Up'
                    ? 'border-[#292929] bg-[#141414] text-[#D4D4D4]'
                    : cmp.direction === 'Advanced'
                      ? 'border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF]'
                      : 'border-[#FB923C]/60 bg-[#FB923C]/15 text-[#FB923C]'
                }`}
              >
                {cmp.direction}{' '}
                {cmp.direction !== 'Straight-Up' &&
                  `${Math.abs(cmp.installedAdvanceDegCam).toFixed(1)} Cam (${Math.abs(cmp.installedAdvanceDegCA).toFixed(1)} CA)`}
              </span>
            </div>
            <p className="text-caption text-[#94A3B8]">
              Negative trim advances cam timing (earlier IVC, higher DCR); positive trim retards timing.
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1 px-2 py-1 text-2xs font-mono-num rounded-[2px] border self-start sm:self-auto ${
              cmp.lobeShapePreserved
                ? 'border-[#28C78A]/50 bg-[#28C78A]/12 text-[#28C78A]'
                : 'border-[#F2B84B]/50 bg-[#F2B84B]/12 text-[#F2B84B]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {cmp.lobeShapePreserved
                ? 'Lobe Shape Invariant (Dur, OVL, LSA Unchanged)'
                : 'Lobe Profile Unverified'}
            </span>
          </span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 bg-[#111111] border border-[#242424] rounded-[2px] p-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <label htmlFor="vt-phase-trim-input" className="text-caption text-[#D4D4D4] shrink-0">
              Phase Trim (degCam)
            </label>
            <SafeRangeSlider
              ariaLabel="Camshaft Phase Trim in cam degrees"
              min={-12}
              max={12}
              step={0.5}
              value={params.lobeAngularTrimDegCam}
              onChange={(val) => onChangePhaseTrimDegCam(val)}
              className="flex-1 min-w-[80px] h-1.5 bg-[#292929] accent-[#00D9FF] rounded-[1px]"
            />
            <input
              id="vt-phase-trim-input"
              type="number"
              min={-12}
              max={12}
              step={0.5}
              value={params.lobeAngularTrimDegCam}
              onChange={(e) => {
                const parsed = parseFloat(e.target.value);
                if (Number.isFinite(parsed)) {
                  onChangePhaseTrimDegCam(Math.min(12, Math.max(-12, parsed)));
                }
              }}
              className="w-20 bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1 text-right font-mono-num text-xs text-[#F5F5F5] focus:border-[#00D9FF]"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 shrink-0">
            {PHASE_TRIM_PRESETS.map((p) => {
              const isSel = Math.abs(params.lobeAngularTrimDegCam - p.trimDegCam) < 1e-4;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onChangePhaseTrimDegCam(p.trimDegCam)}
                  className={`min-h-[40px] sm:min-h-[26px] inline-flex items-center justify-center gap-1 px-2 py-1 text-2xs font-mono-num rounded-[2px] border ${
                    isSel
                      ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF] font-semibold'
                      : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
                  }`}
                >
                  {p.trimDegCam === 0 && <RotateCcw className="w-3 h-3" aria-hidden="true" />}
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Original vs Adjusted Comparison Table */}
        <div className="border border-[#292929] bg-[#0B0B0B] rounded-[2px] overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono-num text-caption">
            <thead className="bg-[#141414] text-[#94A3B8] border-b border-[#292929] text-2xs">
              <tr>
                <th className="px-2.5 py-1.5 font-semibold">Metric</th>
                <th className="px-2.5 py-1.5 font-semibold">Original (0 Trim)</th>
                <th className="px-2.5 py-1.5 font-semibold">Adjusted</th>
                <th className="px-2.5 py-1.5 font-semibold">Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1A1A] text-[#D4D4D4]">
              <tr>
                <td className="px-2.5 py-1 text-[#00D9FF]">IVO</td>
                <td className="px-2.5 py-1">{cmp.baseline.events.ivo.relativeLabel}</td>
                <td className="px-2.5 py-1 text-[#F5F5F5]">{cmp.adjusted.events.ivo.relativeLabel}</td>
                <td className="px-2.5 py-1">
                  {formatCycleAngleDelta(
                    cmp.baseline.events.ivo.crankAngleDeg,
                    cmp.adjusted.events.ivo.crankAngleDeg
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1 text-[#00D9FF]">IVC</td>
                <td className="px-2.5 py-1">{cmp.baseline.events.ivc.relativeLabel}</td>
                <td className="px-2.5 py-1 text-[#F5F5F5]">{cmp.adjusted.events.ivc.relativeLabel}</td>
                <td className="px-2.5 py-1">
                  {formatCycleAngleDelta(
                    cmp.baseline.events.ivc.crankAngleDeg,
                    cmp.adjusted.events.ivc.crankAngleDeg
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1 text-[#FB923C]">EVO</td>
                <td className="px-2.5 py-1">{cmp.baseline.events.evo.relativeLabel}</td>
                <td className="px-2.5 py-1 text-[#F5F5F5]">{cmp.adjusted.events.evo.relativeLabel}</td>
                <td className="px-2.5 py-1">
                  {formatCycleAngleDelta(
                    cmp.baseline.events.evo.crankAngleDeg,
                    cmp.adjusted.events.evo.crankAngleDeg
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1 text-[#FB923C]">EVC</td>
                <td className="px-2.5 py-1">{cmp.baseline.events.evc.relativeLabel}</td>
                <td className="px-2.5 py-1 text-[#F5F5F5]">{cmp.adjusted.events.evc.relativeLabel}</td>
                <td className="px-2.5 py-1">
                  {formatCycleAngleDelta(
                    cmp.baseline.events.evc.crankAngleDeg,
                    cmp.adjusted.events.evc.crankAngleDeg
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1">ICL / ECL</td>
                <td className="px-2.5 py-1">
                  {cmp.baseline.centerlines.available
                    ? `${cmp.baseline.centerlines.iclDegCA?.toFixed(1)} / ${cmp.baseline.centerlines.eclDegCA?.toFixed(1)} CA`
                    : 'Unavailable'}
                </td>
                <td className="px-2.5 py-1 text-[#F5F5F5]">
                  {cmp.adjusted.centerlines.available
                    ? `${cmp.adjusted.centerlines.iclDegCA?.toFixed(1)} / ${cmp.adjusted.centerlines.eclDegCA?.toFixed(1)} CA`
                    : 'Unavailable'}
                </td>
                <td className="px-2.5 py-1">
                  {formatCycleAngleDelta(
                    cmp.baseline.centerlines.iclCycleCrankDeg,
                    cmp.adjusted.centerlines.iclCycleCrankDeg
                  )}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1">Duration (In / Ex)</td>
                <td className="px-2.5 py-1">
                  {cmp.baseline.intakeDurationDegCA !== null && cmp.baseline.exhaustDurationDegCA !== null
                    ? `${cmp.baseline.intakeDurationDegCA.toFixed(1)} / ${cmp.baseline.exhaustDurationDegCA.toFixed(1)} CA`
                    : 'Unavailable'}
                </td>
                <td className="px-2.5 py-1 text-[#F5F5F5]">
                  {cmp.adjusted.intakeDurationDegCA !== null && cmp.adjusted.exhaustDurationDegCA !== null
                    ? `${cmp.adjusted.intakeDurationDegCA.toFixed(1)} / ${cmp.adjusted.exhaustDurationDegCA.toFixed(1)} CA`
                    : 'Unavailable'}
                </td>
                <td className="px-2.5 py-1 text-[#28C78A]">
                  {formatScalarDelta(cmp.baseline.intakeDurationDegCA, cmp.adjusted.intakeDurationDegCA, 1, 'CA')}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1 text-[#F2B84B]">Overlap / LSA</td>
                <td className="px-2.5 py-1">
                  {cmp.baseline.overlap.available
                    ? `${cmp.baseline.overlap.overlapDegCA.toFixed(1)} CA`
                    : 'N/A'}{' '}
                  /{' '}
                  {cmp.baseline.centerlines.lsaDegCam !== null
                    ? `${cmp.baseline.centerlines.lsaDegCam.toFixed(1)} Cam`
                    : 'N/A'}
                </td>
                <td className="px-2.5 py-1 text-[#F5F5F5]">
                  {cmp.adjusted.overlap.available
                    ? `${cmp.adjusted.overlap.overlapDegCA.toFixed(1)} CA`
                    : 'N/A'}{' '}
                  /{' '}
                  {cmp.adjusted.centerlines.lsaDegCam !== null
                    ? `${cmp.adjusted.centerlines.lsaDegCam.toFixed(1)} Cam`
                    : 'N/A'}
                </td>
                <td className="px-2.5 py-1 text-[#28C78A]">
                  {formatScalarDelta(cmp.baseline.overlap.overlapDegCA, cmp.adjusted.overlap.overlapDegCA, 1, 'CA')}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1 text-[#28C78A]">Dynamic CR (DCR)</td>
                <td className="px-2.5 py-1">
                  {Number.isFinite(cmp.baselineDcr) ? `${cmp.baselineDcr.toFixed(2)}:1` : 'N/A'}
                </td>
                <td className="px-2.5 py-1 text-[#F5F5F5] font-semibold">
                  {Number.isFinite(cmp.adjustedDcr) ? `${cmp.adjustedDcr.toFixed(2)}:1` : 'N/A'}
                </td>
                <td
                  className={`px-2.5 py-1 font-semibold ${
                    cmp.adjustedDcr > cmp.baselineDcr + 0.005
                      ? 'text-[#00D9FF]'
                      : cmp.adjustedDcr < cmp.baselineDcr - 0.005
                        ? 'text-[#FB923C]'
                        : 'text-[#D4D4D4]'
                  }`}
                >
                  {formatScalarDelta(cmp.baselineDcr, cmp.adjustedDcr, 2, ':1')}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
