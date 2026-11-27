import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { computeOemRegrindReport, sampleCamProfileAtDegCam } from '@/modules/camshaft/camMath';
import {
  computeValveTimingAnalysis,
  crankToCamAngleDeg,
  evaluateValveLiftAtCrankAngle,
  getFourStrokeAtCrankAngle,
  normalizeCrankAngleDeg,
} from '@/modules/camshaft/valveTiming';
import { SafeRangeSlider } from '@/components/ui/CadPrimitives';
import { MetrologyTooltipButton } from '@/components/camshaft/CamshaftMeasurementTools';
import { ValveTimingPanel } from '@/components/camshaft/ValveTimingPanel';
import { useLanguage } from '@/core/i18n';
import { DEFAULT_CUSTOM_SPLINE_POINTS } from '@/modules/camshaft/presets';
import type {
  CamMotionLawId,
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamUnitSystem,
  CustomSplineControlPoint,
  FourStrokeName,
  ValveMechanicalState,
  ValveTimingAnalysis,
  ValveTimingDetectionMode,
} from '@/modules/camshaft/types';

export type ChartTabId =
  | 'valve_lift'
  | 'valve_timing'
  | 'cam_lift'
  | 'kinematics'
  | 'timing_wheel'
  | 'mechanic_blueprint'
  | 'custom_spline';

export interface CamshaftChartsPanelProps {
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
  timingMode?: ValveTimingDetectionMode;
  customThresholdMm?: number;
  onChangeTimingMode?: (mode: ValveTimingDetectionMode) => void;
  onChangeCustomThresholdMm?: (mm: number) => void;
  onChangeCrankDeg?: (degCA: number) => void;
  onChangePhaseTrimDegCam?: (trimDegCam: number) => void;
  onExportTimingReport?: (fmt: 'timing_md' | 'timing_json') => void;
}

function getStrokeQuadrantMeta(stroke: FourStrokeName): {
  revolution: 1 | 2;
  startDeg: number;
  sweepDeg: number;
  color: string;
  label: string;
} {
  switch (stroke) {
    case 'Intake':
      return { revolution: 1, startDeg: 0, sweepDeg: 180, color: '#00D9FF', label: 'Rev 1: Intake (0-180 CA)' };
    case 'Compression':
      return { revolution: 1, startDeg: 180, sweepDeg: 180, color: '#94A3B8', label: 'Rev 1: Compression (180-360 CA)' };
    case 'Power':
      return { revolution: 2, startDeg: 0, sweepDeg: 180, color: '#FB923C', label: 'Rev 2: Power (360-540 CA)' };
    case 'Exhaust':
      return { revolution: 2, startDeg: 180, sweepDeg: 180, color: '#F2B84B', label: 'Rev 2: Exhaust (540-720 CA)' };
  }
}

function getLiftStatePillClass(state: ValveMechanicalState): string {
  if (state === 'Open') return 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]';
  if (state === 'Opening Ramp') return 'border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF]';
  if (state === 'Closing Ramp') return 'border-[#F2B84B]/60 bg-[#F2B84B]/15 text-[#F2B84B]';
  return 'border-[#333333] bg-[#141414] text-[#D4D4D4]';
}

export function PolarTimingWheelSvg({
  valveTiming,
  unitSystem = 'metric',
  activeCrankDeg,
  onChangeCrankDeg,
}: {
  params?: CamshaftDesignParams;
  valveTiming: ValveTimingAnalysis;
  unitSystem?: CamUnitSystem;
  activeCrankDeg: number;
  onChangeCrankDeg?: (degCA: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cx = 160;
  const cy = 160;

  const snap = valveTiming.snapshot;
  const cmp = valveTiming.phaseComparison;
  const { ivo, ivc, evo, evc } = snap.events;

  const rawCrank = normalizeCrankAngleDeg(activeCrankDeg);
  const crankNorm = Number.isFinite(rawCrank) ? rawCrank : 0;
  const camNorm = crankToCamAngleDeg(crankNorm, -(cmp.phaseShiftDegCam ?? 0));
  const activeStroke = getFourStrokeAtCrankAngle(crankNorm);
  const strokeMeta = getStrokeQuadrantMeta(activeStroke);
  const activeRevOffset = crankNorm >= 360 ? 360 : 0;

  const isImp = unitSystem === 'imperial';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const lenUnit = isImp ? 'in' : 'mm';

  // 0 deg at 12 o'clock (-PI/2), advancing clockwise
  const ptAtDeg = (deg: number, r: number): [number, number] => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };

  const sectorPathSweep = (startDeg: number, sweepDeg: number, rIn: number, rOut: number) => {
    if (!Number.isFinite(startDeg) || !Number.isFinite(sweepDeg) || sweepDeg <= 0) {
      return '';
    }
    if (sweepDeg >= 359.6) {
      // Closed full-360 annulus avoids the 0.4 degCA wedge notch for ultra-long duration events
      return `M ${(cx + rOut).toFixed(1)} ${cy.toFixed(1)} A ${rOut} ${rOut} 0 1 0 ${(cx - rOut).toFixed(1)} ${cy.toFixed(1)} A ${rOut} ${rOut} 0 1 0 ${(cx + rOut).toFixed(1)} ${cy.toFixed(1)} Z M ${(cx + rIn).toFixed(1)} ${cy.toFixed(1)} A ${rIn} ${rIn} 0 1 1 ${(cx - rIn).toFixed(1)} ${cy.toFixed(1)} A ${rIn} ${rIn} 0 1 1 ${(cx + rIn).toFixed(1)} ${cy.toFixed(1)} Z`;
    }
    const clampedSweep = Math.min(359.6, Math.max(0.4, sweepDeg));
    const s = ((startDeg % 360) + 360) % 360;
    const e = s + clampedSweep;
    const largeArc = clampedSweep > 180 ? 1 : 0;
    const [sxo, syo] = ptAtDeg(s, rOut);
    const [exo, eyo] = ptAtDeg(e, rOut);
    const [exi, eyi] = ptAtDeg(e, rIn);
    const [sxi, syi] = ptAtDeg(s, rIn);
    return `M ${sxo.toFixed(1)} ${syo.toFixed(1)} A ${rOut} ${rOut} 0 ${largeArc} 1 ${exo.toFixed(1)} ${eyo.toFixed(1)} L ${exi.toFixed(1)} ${eyi.toFixed(1)} A ${rIn} ${rIn} 0 ${largeArc} 0 ${sxi.toFixed(1)} ${syi.toFixed(1)} Z`;
  };

  const handleWheelClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || !onChangeCrankDeg) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = 320 / Math.max(1, rect.width);
    const scaleY = 320 / Math.max(1, rect.height);
    const x = (e.clientX - rect.left) * scaleX - cx;
    const y = (e.clientY - rect.top) * scaleY - cy;
    const degFromTop = (((Math.atan2(y, x) * 180) / Math.PI) + 90 + 360) % 360;
    onChangeCrankDeg(normalizeCrankAngleDeg(activeRevOffset + Math.round(degFromTop)));
  };

  const [camTipX, camTipY] = ptAtDeg(camNorm, 64);
  const [camLeftX, camLeftY] = ptAtDeg(camNorm - 7, 52);
  const [camRightX, camRightY] = ptAtDeg(camNorm + 7, 52);
  const [crankTipX, crankTipY] = ptAtDeg(crankNorm, 122);

  const hasIntakeArc =
    ivo.available &&
    ivc.available &&
    ivo.crankAngleDeg !== null &&
    ivc.crankAngleDeg !== null &&
    snap.intakeDurationDegCA !== null &&
    snap.intakeDurationDegCA > 0;

  const hasExhaustArc =
    evo.available &&
    evc.available &&
    evo.crankAngleDeg !== null &&
    evc.crankAngleDeg !== null &&
    snap.exhaustDurationDegCA !== null &&
    snap.exhaustDurationDegCA > 0;

  const hasOverlapArc =
    snap.overlap.hasOverlap &&
    snap.overlap.overlapDegCA > 0 &&
    snap.overlap.startCrankAngleDeg !== null &&
    snap.overlap.endCrankAngleDeg !== null;

  return (
    <div className="flex flex-col lg:flex-row items-center lg:items-start gap-4">
      <div className="w-full max-w-[308px] shrink-0 space-y-2 mx-auto lg:mx-0">
        {/* Dual-Revolution 0-720 Cycle Selector & Active Stroke Strip */}
        <div className="flex items-center justify-between gap-1.5 text-2xs font-mono-num">
          <div className="grid grid-cols-2 gap-1 flex-1" role="group" aria-label="4-Stroke Cycle Revolution">
            <button
              type="button"
              aria-pressed={strokeMeta.revolution === 1}
              onClick={() => onChangeCrankDeg?.(normalizeCrankAngleDeg(crankNorm % 360))}
              className={`min-h-[36px] sm:min-h-[26px] px-2 rounded-[2px] border ${
                strokeMeta.revolution === 1
                  ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF] font-semibold'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60'
              }`}
            >
              Rev 1 (0-360 CA)
            </button>
            <button
              type="button"
              aria-pressed={strokeMeta.revolution === 2}
              onClick={() => onChangeCrankDeg?.(normalizeCrankAngleDeg(360 + (crankNorm % 360)))}
              className={`min-h-[36px] sm:min-h-[26px] px-2 rounded-[2px] border ${
                strokeMeta.revolution === 2
                  ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C] font-semibold'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#FB923C]/60'
              }`}
            >
              Rev 2 (360-720 CA)
            </button>
          </div>
        </div>

        <svg
          ref={svgRef}
          data-preserve-dark="true"
          viewBox="0 0 320 320"
          role="img"
          aria-label="4-Stroke Polar Cam Timing Diagram"
          onClick={handleWheelClick}
          className="w-full h-auto aspect-square bg-[#0A0A0A] border border-[#292929] rounded-[2px] cursor-crosshair select-none"
        >
          {/* Outer Dual-Revolution Cycle Context Ring (r=126..134) */}
          <circle cx={cx} cy={cy} r={134} fill="none" stroke="#242424" strokeWidth={1} />
          <circle cx={cx} cy={cy} r={126} fill="none" stroke="#292929" strokeWidth={1.2} />
          <path
            d={sectorPathSweep(strokeMeta.startDeg, strokeMeta.sweepDeg, 126, 134)}
            fill={strokeMeta.color}
            fillOpacity={0.28}
            fillRule="evenodd"
            stroke={strokeMeta.color}
            strokeWidth={1.2}
          />

          {/* Inner Camshaft Ratio Ring & Crosshair Axes */}
          <circle cx={cx} cy={cy} r={70} fill="none" stroke="#222222" strokeWidth={1} />
          <line x1={cx} y1={24} x2={cx} y2={296} stroke="#262626" strokeDasharray="3 3" />
          <line x1={24} y1={cy} x2={296} y2={cy} stroke="#262626" strokeDasharray="3 3" />

          {/* Exhaust Event Arc (r=98..118, strictly from valveTiming.snapshot) */}
          {hasExhaustArc && (
            <path
              d={sectorPathSweep(evo.crankAngleDeg!, snap.exhaustDurationDegCA!, 98, 118)}
              fill="rgba(251, 146, 60, 0.25)"
              fillRule="evenodd"
              stroke="#FB923C"
              strokeWidth={1.6}
            />
          )}

          {/* Intake Event Arc (r=74..94, strictly from valveTiming.snapshot) */}
          {hasIntakeArc && (
            <path
              d={sectorPathSweep(ivo.crankAngleDeg!, snap.intakeDurationDegCA!, 74, 94)}
              fill="rgba(0, 217, 255, 0.24)"
              fillRule="evenodd"
              stroke="#00D9FF"
              strokeWidth={1.6}
            />
          )}

          {/* Overlap Highlight Band (rendered ONLY when overlap.hasOverlap === true) */}
          {hasOverlapArc && (
            <path
              d={sectorPathSweep(
                snap.overlap.startCrankAngleDeg!,
                normalizeCrankAngleDeg(
                  snap.overlap.endCrankAngleDeg! - snap.overlap.startCrankAngleDeg!
                ) || snap.overlap.overlapDegCA,
                74,
                118
              )}
              fill="rgba(242, 184, 75, 0.24)"
              fillRule="evenodd"
              stroke="#F2B84B"
              strokeWidth={1.3}
              strokeDasharray="3 2"
            />
          )}

          {/* Event boundary dots for IVO/IVC/EVO/EVC */}
          {[
            { ev: ivo, r: 84, col: '#00D9FF', tag: 'IVO' },
            { ev: ivc, r: 84, col: '#00D9FF', tag: 'IVC' },
            { ev: evo, r: 108, col: '#FB923C', tag: 'EVO' },
            { ev: evc, r: 108, col: '#FB923C', tag: 'EVC' },
          ].map(({ ev, r, col, tag }) => {
            if (!ev.available || ev.crankAngleDeg === null) return null;
            const [px, py] = ptAtDeg(ev.crankAngleDeg, r);
            const [tx, ty] = ptAtDeg(ev.crankAngleDeg, r === 84 ? 61 : 121);
            return (
              <g key={tag}>
                <circle cx={px} cy={py} r={2.8} fill={col} stroke="#080808" strokeWidth={0.8} />
                <text
                  x={tx}
                  y={ty}
                  fill={col}
                  fontSize="8"
                  fontWeight="600"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily="monospace"
                >
                  {tag}
                </text>
              </g>
            );
          })}

          {/* Centerline Rays (ICL & ECL strictly from valveTiming.snapshot.centerlines) */}
          {snap.centerlines.available &&
            snap.centerlines.iclCycleCrankDeg !== null &&
            snap.centerlines.eclCycleCrankDeg !== null && (
              <>
                {(() => {
                  const [ix, iy] = ptAtDeg(snap.centerlines.iclCycleCrankDeg, 120);
                  const [ex, ey] = ptAtDeg(snap.centerlines.eclCycleCrankDeg, 120);
                  const [ilx, ily] = ptAtDeg(snap.centerlines.iclCycleCrankDeg, 145);
                  const [elx, ely] = ptAtDeg(snap.centerlines.eclCycleCrankDeg, 145);
                  return (
                    <>
                      <line
                        x1={cx}
                        y1={cy}
                        x2={ix}
                        y2={iy}
                        stroke="#00D9FF"
                        strokeWidth={1.3}
                        strokeDasharray="4 2"
                      />
                      <line
                        x1={cx}
                        y1={cy}
                        x2={ex}
                        y2={ey}
                        stroke="#FB923C"
                        strokeWidth={1.3}
                        strokeDasharray="4 2"
                      />
                      <text
                        x={ilx}
                        y={ily}
                        fill="#00D9FF"
                        fontSize="8.5"
                        fontWeight="600"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontFamily="monospace"
                      >
                        ICL {snap.centerlines.iclDegCA?.toFixed(0)}
                      </text>
                      <text
                        x={elx}
                        y={ely}
                        fill="#FB923C"
                        fontSize="8.5"
                        fontWeight="600"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontFamily="monospace"
                      >
                        ECL {snap.centerlines.eclDegCA?.toFixed(0)}
                      </text>
                    </>
                  );
                })()}
              </>
            )}

          {/* Cardinal 0-720 degCA TDC/BDC Labels */}
          <text x={cx} y={14} fill="#F5F5F5" fontSize="9.5" textAnchor="middle" fontWeight="700" fontFamily="monospace">
            TDC (0 / 360 / 720 CA)
          </text>
          <text x={cx} y={311} fill="#D4D4D4" fontSize="9.5" textAnchor="middle" fontWeight="600" fontFamily="monospace">
            BDC (180 / 540 CA)
          </text>
          <text x={306} y={cy} fill="#94A3B8" fontSize="8.5" textAnchor="middle" transform={`rotate(90 306 ${cy})`} fontFamily="monospace">
            90 / 450 CA
          </text>
          <text x={14} y={cy} fill="#94A3B8" fontSize="8.5" textAnchor="middle" transform={`rotate(-90 14 ${cy})`} fontFamily="monospace">
            270 / 630 CA
          </text>

          {/* Crankshaft Needle (1x crank rotation, green) */}
          <g>
            <line x1={cx} y1={cy} x2={crankTipX} y2={crankTipY} stroke="#28C78A" strokeWidth={2} />
            <circle cx={crankTipX} cy={crankTipY} r={4} fill="#28C78A" stroke="#080808" strokeWidth={1} />
          </g>

          {/* Camshaft Needle (0.5x cam rotation via crankToCamAngleDeg, amber) */}
          <g>
            <line x1={cx} y1={cy} x2={camTipX} y2={camTipY} stroke="#F2B84B" strokeWidth={2} />
            <polygon
              points={`${camTipX.toFixed(1)},${camTipY.toFixed(1)} ${camLeftX.toFixed(1)},${camLeftY.toFixed(1)} ${camRightX.toFixed(1)},${camRightY.toFixed(1)}`}
              fill="#F2B84B"
              stroke="#080808"
              strokeWidth={0.8}
            />
          </g>

          {/* Center Hub Readout */}
          <circle cx={cx} cy={cy} r={34} fill="#0D0D0D" stroke="#292929" strokeWidth={1.2} />
          <text x={cx} y={cy - 11} fill="#F2B84B" fontSize="9.5" textAnchor="middle" fontWeight="700" fontFamily="monospace">
            {snap.centerlines.available && snap.centerlines.lsaDegCam !== null
              ? `LSA ${snap.centerlines.lsaDegCam.toFixed(1)} Cam`
              : 'LSA N/A'}
          </text>
          <text x={cx} y={cy + 2} fill="#28C78A" fontSize="9" textAnchor="middle" fontWeight="600" fontFamily="monospace">
            CRK {crankNorm.toFixed(0)} CA
          </text>
          <text x={cx} y={cy + 14} fill="#F2B84B" fontSize="8.5" textAnchor="middle" fontFamily="monospace">
            CAM {camNorm.toFixed(1)} Cam
          </text>
        </svg>

        {/* Needle & Stroke Legend + Quick Snap Controls */}
        <div className="bg-[#111111] border border-[#292929] rounded-[2px] px-2 py-1.5 space-y-1.5 text-2xs font-mono-num">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[#D4D4D4]">
            <span className="text-[#28C78A]">Green: Crank Needle ({crankNorm.toFixed(0)} CA)</span>
            <span className="text-[#F2B84B]">Amber: Cam Needle ({camNorm.toFixed(1)} Cam)</span>
          </div>
          <div className="text-[#F5F5F5]">{strokeMeta.label}</div>
          {onChangeCrankDeg && (
            <div className="space-y-1">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onChangeCrankDeg(normalizeCrankAngleDeg(crankNorm - 10))}
                  className="min-h-[36px] sm:min-h-[24px] px-1 rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
                >
                  -10 degCA
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCrankDeg(normalizeCrankAngleDeg(crankNorm + 10))}
                  className="min-h-[36px] sm:min-h-[24px] px-1 rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
                >
                  +10 degCA
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: '0 TDC', deg: 0 },
                  { label: '180 BDC', deg: 180 },
                  { label: '360 Fire', deg: 360 },
                  { label: '540 BDC', deg: 540 },
                ].map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => onChangeCrankDeg(s.deg)}
                    className="min-h-[36px] sm:min-h-[24px] px-1 rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Authoritative Valve Timing Readout Grid (strictly from valveTiming) */}
      <div className="flex-1 w-full min-w-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-caption font-mono-num">
        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">
            IVO (@ {valveTiming.thresholdMm.toFixed(2)} mm)
          </span>
          <span className="block text-[#00D9FF] font-semibold">
            {ivo.available ? ivo.relativeLabel : 'Unavailable'}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            {ivo.available && ivo.crankAngleDeg !== null && ivo.camAngleDeg !== null
              ? `${ivo.crankAngleDeg.toFixed(1)} CA | ${ivo.camAngleDeg.toFixed(1)} Cam`
              : ivo.method}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">
            IVC (@ {valveTiming.thresholdMm.toFixed(2)} mm)
          </span>
          <span className="block text-[#00D9FF] font-semibold">
            {ivc.available ? ivc.relativeLabel : 'Unavailable'}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            DCR {Number.isFinite(cmp.adjustedDcr) ? `${cmp.adjustedDcr.toFixed(2)}:1` : 'N/A'}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">
            EVO (@ {valveTiming.thresholdMm.toFixed(2)} mm)
          </span>
          <span className="block text-[#FB923C] font-semibold">
            {evo.available ? evo.relativeLabel : 'Unavailable'}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            {evo.available && evo.crankAngleDeg !== null && evo.camAngleDeg !== null
              ? `${evo.crankAngleDeg.toFixed(1)} CA | ${evo.camAngleDeg.toFixed(1)} Cam`
              : evo.method}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">
            EVC (@ {valveTiming.thresholdMm.toFixed(2)} mm)
          </span>
          <span className="block text-[#FB923C] font-semibold">
            {evc.available ? evc.relativeLabel : 'Unavailable'}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            {evc.available && evc.crankAngleDeg !== null && evc.camAngleDeg !== null
              ? `${evc.crankAngleDeg.toFixed(1)} CA | ${evc.camAngleDeg.toFixed(1)} Cam`
              : evc.method}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">Valve Overlap</span>
          <span className="block text-[#F2B84B] font-semibold">
            {!snap.overlap.available
              ? 'Unavailable'
              : snap.overlap.hasOverlap
                ? `${snap.overlap.overlapDegCA.toFixed(1)} degCA`
                : `0.0 CA (Gap ${snap.overlap.separationGapDegCA.toFixed(1)} CA)`}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            {snap.overlap.hasOverlap &&
            snap.overlap.startCrankAngleDeg !== null &&
            snap.overlap.endCrankAngleDeg !== null
              ? `${snap.overlap.startCrankAngleDeg.toFixed(1)} to ${snap.overlap.endCrankAngleDeg.toFixed(1)} CA`
              : 'No simultaneous opening'}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">Duration (Crank / Cam)</span>
          <span className="block text-[#F5F5F5]">
            In:{' '}
            {snap.intakeDurationDegCA !== null && snap.intakeDurationDegCam !== null
              ? `${snap.intakeDurationDegCA.toFixed(1)} CA / ${snap.intakeDurationDegCam.toFixed(1)} Cam`
              : 'Unavailable'}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            Ex:{' '}
            {snap.exhaustDurationDegCA !== null && snap.exhaustDurationDegCam !== null
              ? `${snap.exhaustDurationDegCA.toFixed(1)} CA / ${snap.exhaustDurationDegCam.toFixed(1)} Cam`
              : 'Unavailable'}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">LSA / ICL / ECL</span>
          <span className="block text-[#F2B84B]">
            {snap.centerlines.available && snap.centerlines.lsaDegCam !== null
              ? `LSA ${snap.centerlines.lsaDegCam.toFixed(1)} Cam (${(snap.centerlines.lsaDegCam * 2).toFixed(1)} CA)`
              : 'Unavailable'}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            {snap.centerlines.available
              ? `ICL ${snap.centerlines.iclDegCA?.toFixed(1)} | ECL ${snap.centerlines.eclDegCA?.toFixed(1)} CA`
              : snap.centerlines.method}
          </span>
        </div>

        <div className="bg-[#141414] border border-[#292929] p-2.5 rounded-[2px] space-y-0.5">
          <span className="block text-2xs text-[#94A3B8] font-sans">Peak Lift &amp; Phasing</span>
          <span className="block text-[#28C78A]">
            In {(snap.intakePeakLiftMm * lenScale).toFixed(isImp ? 3 : 2)} / Ex{' '}
            {(snap.exhaustPeakLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}
          </span>
          <span className="block text-2xs text-[#D4D4D4]">
            {cmp.direction} ({valveTiming.validationStatus})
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
      data-preserve-dark="true"
      viewBox="0 0 168 168"
      className="w-40 h-40 shrink-0 bg-[#0A0A0A] border border-[#292929] rounded-[2px]"
      role="img"
      aria-label="2D Cam Lobe Cross Section Profile"
    >
      <circle cx={cx} cy={cy} r={rBasePx} fill="none" stroke="#475569" strokeDasharray="3 3" />
      <polygon points={polyPts} fill="rgba(0, 217, 255, 0.2)" stroke="#00D9FF" strokeWidth={1.6} />
      <line x1={cx} y1={10} x2={cx} y2={158} stroke="#262626" />
      <line x1={10} y1={cy} x2={158} y2={cy} stroke="#262626" />
      <text x={cx} y={160} fill="#94A3B8" fontSize="9" textAnchor="middle">
        2D Conjugate Lobe Contour
      </text>
    </svg>
  );
}

const CHART_TAB_STORAGE_KEY = 'craftlab.camshaftChartTab.v1';
const VALID_CHART_TABS: ChartTabId[] = [
  'valve_lift',
  'valve_timing',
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
  timingMode,
  customThresholdMm,
  onChangeTimingMode,
  onChangeCustomThresholdMm,
  onChangeCrankDeg,
  onChangePhaseTrimDegCam,
  onExportTimingReport,
}: CamshaftChartsPanelProps) {
  const { language, t } = useLanguage();
  const uiTheme = useAppStore((s) => s.preferences.uiTheme ?? 'soft_dark');
  const uiTextScale = useAppStore((s) => s.preferences.uiTextScale ?? 'compact');
  const axisFont = uiTextScale === 'large' ? 12 : uiTextScale === 'comfortable' ? 11 : 10;
  const refFont = uiTextScale === 'large' ? 11 : uiTextScale === 'comfortable' ? 10 : 9;
  const cp =
    uiTheme === 'light'
      ? {
          grid: '#CBD5E1',
          tick: '#334155',
          stroke: '#94A3B8',
          zeroLine: '#94A3B8',
          tooltipBg: '#FFFFFF',
          tooltipBorder: '#CBD5E1',
          tooltipColor: '#111827',
          cyan: '#0369A1',
          oemCyan: '#0284C7',
          orange: '#C2410C',
          oemOrange: '#EA580C',
          amber: '#B45309',
          green: '#047857',
          violet: '#6D28D9',
          refLine: '#64748B',
        }
      : uiTheme === 'soft_dark'
        ? {
            grid: '#323846',
            tick: '#B2BAC7',
            stroke: '#4A5368',
            zeroLine: '#4A5368',
            tooltipBg: '#20242C',
            tooltipBorder: '#3A4152',
            tooltipColor: '#E2E6EC',
            cyan: '#64D2EC',
            oemCyan: '#7DD3FC',
            orange: '#FFA95E',
            oemOrange: '#FDBA74',
            amber: '#F2C464',
            green: '#4FD39E',
            violet: '#C4B5FD',
            refLine: '#64748B',
          }
        : {
            grid: '#222222',
            tick: '#94A3B8',
            stroke: '#292929',
            zeroLine: '#333333',
            tooltipBg: '#111111',
            tooltipBorder: '#292929',
            tooltipColor: '#F5F5F5',
            cyan: '#00D9FF',
            oemCyan: '#67E8F9',
            orange: '#FB923C',
            oemOrange: '#FDBA74',
            amber: '#F2B84B',
            green: '#28C78A',
            violet: '#A78BFA',
            refLine: '#475569',
          };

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
      // ignore storage quota errors
    }
  }, [tab]);

  const [localTimingMode, setLocalTimingMode] = useState<ValveTimingDetectionMode>(
    () => analysis.valveTiming.detectionMode ?? 'checking_height'
  );
  const [localCustomThresholdMm, setLocalCustomThresholdMm] = useState<number>(() =>
    params.checkingLiftMm > 0 ? params.checkingLiftMm : 0.1524
  );
  const [localCrankOverride, setLocalCrankOverride] = useState<number | null>(null);
  const [showOemOverlay, setShowOemOverlay] = useState(false);
  const [kinematicsLobe, setKinematicsLobe] = useState<'intake' | 'exhaust'>('intake');
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const syncNarrow = () => setIsNarrowViewport(mq.matches);
    syncNarrow();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncNarrow);
      return () => mq.removeEventListener('change', syncNarrow);
    }
    mq.addListener(syncNarrow);
    return () => mq.removeListener(syncNarrow);
  }, []);

  useEffect(() => {
    setLocalCrankOverride(null);
  }, [activeCrankDeg]);

  const activeTimingMode = timingMode ?? localTimingMode;
  const activeCustomThresholdMm = customThresholdMm ?? localCustomThresholdMm;

  const handleChangeTimingMode = (mode: ValveTimingDetectionMode) => {
    if (onChangeTimingMode) onChangeTimingMode(mode);
    else setLocalTimingMode(mode);
  };

  const handleChangeCustomThresholdMm = (mm: number) => {
    if (onChangeCustomThresholdMm) onChangeCustomThresholdMm(mm);
    else setLocalCustomThresholdMm(mm);
  };

  const handleChangeCrankDeg = (degCA: number) => {
    if (!Number.isFinite(degCA)) return;
    const norm = Math.abs(degCA - 720) < 1e-6 ? 720 : normalizeCrankAngleDeg(degCA);
    if (!Number.isFinite(norm)) return;
    if (onChangeCrankDeg) onChangeCrankDeg(norm);
    else setLocalCrankOverride(norm);
  };

  const handleChangePhaseTrimDegCam = (trimDegCam: number) => {
    if (onChangePhaseTrimDegCam) {
      onChangePhaseTrimDegCam(trimDegCam);
    } else {
      useAppStore.getState().updateCamshaftParam('lobeAngularTrimDegCam', trimDegCam);
    }
  };

  const effectiveCrankDeg = onChangeCrankDeg
    ? activeCrankDeg
    : localCrankOverride ?? activeCrankDeg;
  const rawNormCrank =
    Number.isFinite(effectiveCrankDeg) && Math.abs(effectiveCrankDeg - 720) < 1e-6
      ? 720
      : normalizeCrankAngleDeg(effectiveCrankDeg);
  const normalizedCrankDeg = Number.isFinite(rawNormCrank) ? rawNormCrank : 0;

  const effectiveValveTiming = useMemo(() => {
    const parentTiming = analysis.valveTiming;
    const matchesMode = activeTimingMode === parentTiming.detectionMode;
    const matchesCustomThr =
      activeTimingMode !== 'custom_threshold' ||
      Math.abs(activeCustomThresholdMm - parentTiming.thresholdMm) < 1e-6;
    if (matchesMode && matchesCustomThr) {
      return parentTiming;
    }
    return computeValveTimingAnalysis(params, analysis.intakeProfile, analysis.exhaustProfile, {
      detectionMode: activeTimingMode,
      customThresholdMm: activeCustomThresholdMm,
    });
  }, [
    activeTimingMode,
    activeCustomThresholdMm,
    analysis.valveTiming,
    analysis.intakeProfile,
    analysis.exhaustProfile,
    params,
  ]);

  const regrindReport = useMemo(
    () => computeOemRegrindReport(analysis, baselineAnalysis),
    [analysis, baselineAnalysis]
  );

  const isImp = unitSystem === 'imperial';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const lenUnit = unitSystem === 'imperial' ? 'in' : 'mm';
  const velScale = isImp ? 3.28084 : 1;
  const velUnit = unitSystem === 'imperial' ? 'ft/s' : 'm/s';

  // Full 361-point 2 degCA cycle resolution (0..720 degCA)
  const valveLiftData = useMemo(
    () =>
      analysis.cycleSeries720.map((p, idx) => {
        const basePt = baselineAnalysis.cycleSeries720[idx];
        return {
          ca: p.crankAngleDeg,
          inLift: Number((p.intakeValveLiftMm * lenScale).toFixed(4)),
          exLift: Number((p.exhaustValveLiftMm * lenScale).toFixed(4)),
          pistonProx: Number((Math.max(0, 18 - p.pistonDepthFromTdcMm) * lenScale).toFixed(3)),
          baselineInLift: basePt
            ? Number((basePt.intakeValveLiftMm * lenScale).toFixed(4))
            : undefined,
          baselineExLift: basePt
            ? Number((basePt.exhaustValveLiftMm * lenScale).toFixed(4))
            : undefined,
        };
      }),
    [analysis.cycleSeries720, baselineAnalysis.cycleSeries720, lenScale]
  );

  const liveInspection = useMemo(() => {
    const baseIcl = params.intakeCenterlineDegCA;
    const baseEcl = params.lobeSeparationAngleDegCam * 2 - baseIcl;
    return evaluateValveLiftAtCrankAngle(
      normalizedCrankDeg,
      analysis.intakeProfile,
      analysis.exhaustProfile,
      baseIcl,
      baseEcl,
      params.lobeAngularTrimDegCam ?? 0,
      effectiveValveTiming.thresholdMm
    );
  }, [
    normalizedCrankDeg,
    analysis.intakeProfile,
    analysis.exhaustProfile,
    params.intakeCenterlineDegCA,
    params.lobeSeparationAngleDegCam,
    params.lobeAngularTrimDegCam,
    effectiveValveTiming.thresholdMm,
  ]);

  const camLiftData = useMemo(
    () =>
      analysis.intakeProfile.map((p, idx) => {
        const ex = analysis.exhaustProfile[idx];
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
    () => {
      const profile =
        kinematicsLobe === 'exhaust' ? analysis.exhaustProfile : analysis.intakeProfile;
      return profile
        .filter((p) => Math.abs(p.camAngleDeg) <= 130)
        .map((p) => ({
          camDeg: Number(p.camAngleDeg.toFixed(1)),
          velMs: Number((p.valveVelMs * velScale).toFixed(3)),
          accelG: Number(p.valveAccelG.toFixed(1)),
          jerkMs3: Number((p.valveJerkMs3 * velScale).toFixed(0)),
        }));
    },
    [analysis.intakeProfile, analysis.exhaustProfile, kinematicsLobe, velScale]
  );
  const jerkUnit = isImp ? 'ft/s³' : 'm/s³';

  const snap = effectiveValveTiming.snapshot;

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
              { id: 'valve_timing', label: 'Valve Timing & 720 Diagram' },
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
              className={`w-full sm:w-auto min-h-[38px] sm:min-h-[28px] px-2.5 py-1 text-caption font-medium rounded-[2px] border inline-flex items-center justify-center text-center leading-tight transition-colors ${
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
          <span className="text-2xs font-mono-num text-[#94A3B8]">
            Synchronized 4-Stroke Traces ({unitSystem.toUpperCase()})
          </span>
          <MetrologyTooltipButton
            title={t(
              'Kinematics Curves, Timing Wheel & Cam Grind Blueprint',
              'Grafik Kinematika, Timing Wheel & Blueprint Papas Cam'
            )}
            summary={t(
              'Displays valve lift curves (720 CA), follower pressure angle, motion derivatives (Velocity/Accel/Jerk), polar open-close timing diagram, and Regrind vs Weld-Up Blueprint.',
              'Menampilkan kurva bukaan klep (720 CA), sudut tekan follower (Pressure Angle), turunan gerak (Velocity/Accel/Jerk), diagram polar buka-tutup, serta Blueprint Papas vs Tambah Daging Las.'
            )}
            diagramId="regrind_vs_weldup"
            recommendedTool={t(
              '0.01 mm Dial Gauge + DXF file (1:1 template) or CSV (per-degree table).',
              'Dial Gauge 0.01 mm + file DXF (mal 1:1) atau CSV (tabel per derajat).'
            )}
            howToUse={t(
              'Use the Per-Shaft & Mechanic Blueprint tab to check whether the cam can be reground (Base Circle Drop) or needs weld-up, then follow the per-10-degree Dial Indicator table.',
              'Gunakan tab Per-Shaft & Mechanic Blueprint untuk melihat apakah cam bisa dipapas (Base Circle Drop) atau butuh las (Weld-Up), lalu baca tabel Dial Indicator per 10 derajat.'
            )}
            implementationSteps={
              language === 'id'
                ? [
                    'Cek tab Per-Shaft & Mechanic Blueprint: hijau = bisa papas langsung (turunkan D_base sesuai Base Circle Drop).',
                    'Cek grafik Velocity / Accel / Jerk: pastikan tidak ada lonjakan tajam agar per klep tidak floating.',
                    'Ekspor file DXF untuk membuat mal copy-cam 1:1 atau CSV untuk input tabel ke bengkel bubut/CNC.',
                  ]
                : [
                    'Check Per-Shaft & Mechanic Blueprint tab: green = ready for direct regrind (reduce D_base by Base Circle Drop).',
                    'Inspect Velocity / Accel / Jerk plots: avoid sharp spikes so valve springs do not float.',
                    'Export DXF for a 1:1 copy-cam template or CSV for lathe/CNC shop table input.',
                  ]
            }
            fallbackSingleTool={t(
              'For manual home workshops: print the Dial Blueprint table from screen or CSV, then verify peak lift and 4 flank check points while grinding.',
              'Jika bengkel rumahan manual: cetak tabel Dial Blueprint dari layar atau CSV lalu cek lift di puncak dan 4 titik sisi flank saat menggerinda.'
            )}
            sourceCitation="Norton Cam Design Ch. 8 & SAE J604 Timing Convention"
          />
        </div>
      </div>

      {tab === 'valve_lift' && (
        <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-caption text-[#D4D4D4]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>
                Valve Lift at Valve ({lenUnit}) vs Crankshaft Angle (0-720 degCA, Overlap @ TDC 0/720 CA) | Click curve to inspect angle
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-[2px] border font-mono-num text-2xs ${
                  Math.min(analysis.dynamics.minIntakePtvMm, analysis.dynamics.minExhaustPtvMm) < 1.5
                    ? 'border-[#EF4444]/80 bg-[#7F1D1D]/60 text-[#FECACA]'
                    : Math.min(analysis.dynamics.minIntakePtvMm, analysis.dynamics.minExhaustPtvMm) < 2.0
                      ? 'border-[#F59E0B]/80 bg-[#78350F]/50 text-[#FDE68A]'
                      : 'border-[#28C78A]/60 bg-[#28C78A]/10 text-[#28C78A]'
                }`}
              >
                Min PTV In {(analysis.dynamics.minIntakePtvMm * lenScale).toFixed(isImp ? 3 : 2)} / Ex{' '}
                {(analysis.dynamics.minExhaustPtvMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}
              </span>
              {(analysis.dynamics.requiredIntakePocketMm > 0 ||
                analysis.dynamics.requiredExhaustPocketMm > 0) && (
                <span className="px-1.5 py-0.5 rounded-[2px] border border-[#F59E0B]/80 bg-[#78350F]/60 text-[#FDE68A] font-mono-num text-2xs">
                  Rec. Pocket{' '}
                  {(
                    Math.max(
                      analysis.dynamics.requiredIntakePocketMm,
                      analysis.dynamics.requiredExhaustPocketMm
                    ) * lenScale
                  ).toFixed(isImp ? 3 : 2)}{' '}
                  {lenUnit}
                </span>
              )}
              <button
                type="button"
                aria-pressed={showOemOverlay}
                onClick={() => setShowOemOverlay((prev) => !prev)}
                className={`min-h-[36px] sm:min-h-[24px] px-2 py-0.5 rounded-[2px] border text-2xs font-medium transition-colors ${
                  showOemOverlay
                    ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                    : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                }`}
              >
                Compare OEM
              </button>
            </div>
            <span className="font-mono-num text-[#00D9FF]">
              Peak Valve Lift: In {(snap.intakePeakLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit} @{' '}
              {snap.intakePeakCrankAngleDeg !== null ? `${snap.intakePeakCrankAngleDeg.toFixed(1)} CA` : 'N/A'} | Ex{' '}
              {(snap.exhaustPeakLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit} @{' '}
              {snap.exhaustPeakCrankAngleDeg !== null ? `${snap.exhaustPeakCrankAngleDeg.toFixed(1)} CA` : 'N/A'}
            </span>
          </div>

          <div data-testid="valve-lift-chart-container" className="w-full h-[235px] sm:h-[250px] cursor-crosshair">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={valveLiftData}
                margin={{ top: 24, right: 16, left: 0, bottom: 6 }}
                onClick={(state) => {
                  const rawLabel = (state as { activeLabel?: string | number } | null)?.activeLabel;
                  if (rawLabel !== undefined) {
                    const clickedCa = Number(rawLabel);
                    if (Number.isFinite(clickedCa)) {
                      handleChangeCrankDeg(clickedCa);
                    }
                  }
                }}
              >
                <CartesianGrid stroke={cp.grid} strokeDasharray="2 2" />
                <XAxis
                  dataKey="ca"
                  type="number"
                  domain={[0, 720]}
                  ticks={
                    isNarrowViewport
                      ? [0, 180, 360, 540, 720]
                      : [0, 90, 180, 270, 360, 450, 540, 630, 720]
                  }
                  tick={{ fill: cp.tick, fontSize: axisFont }}
                  tickMargin={6}
                  padding={{ left: 4, right: 8 }}
                  stroke={cp.stroke}
                />
                <YAxis
                  tick={{ fill: cp.tick, fontSize: axisFont }}
                  stroke={cp.stroke}
                  width={40}
                  tickMargin={4}
                  domain={[0, 'auto']}
                />
                <Tooltip
                  wrapperStyle={{ zIndex: 30, pointerEvents: 'none' }}
                  contentStyle={{
                    backgroundColor: cp.tooltipBg,
                    borderColor: cp.tooltipBorder,
                    fontSize: `${axisFont + 1}px`,
                    color: cp.tooltipColor,
                  }}
                  labelFormatter={(val) => `${val} degCA`}
                />
                <ReferenceLine
                  x={180}
                  stroke={cp.refLine}
                  strokeDasharray="3 3"
                  label={{ value: '180 BDC', position: 'top', offset: 6, fill: cp.tick, fontSize: refFont }}
                />
                <ReferenceLine
                  x={360}
                  stroke={cp.amber}
                  strokeDasharray="3 3"
                  label={{ value: '360 Fire', position: 'top', offset: 6, fill: cp.amber, fontSize: refFont }}
                />
                <ReferenceLine
                  x={540}
                  stroke={cp.refLine}
                  strokeDasharray="3 3"
                  label={{ value: '540 BDC', position: 'top', offset: 6, fill: cp.tick, fontSize: refFont }}
                />
                {effectiveValveTiming.thresholdMm > 0 && (
                  <ReferenceLine
                    y={Number((effectiveValveTiming.thresholdMm * lenScale).toFixed(4))}
                    stroke={cp.refLine}
                    strokeDasharray="2 4"
                  />
                )}
                <ReferenceLine x={normalizedCrankDeg} stroke={cp.green} strokeWidth={1.8} />
                <Area
                  type="monotone"
                  dataKey="exLift"
                  name={`Exhaust Valve Lift (${lenUnit})`}
                  stroke={cp.orange}
                  fill={cp.orange}
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="inLift"
                  name={`Intake Valve Lift (${lenUnit})`}
                  stroke={cp.cyan}
                  fill={cp.cyan}
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
                {showOemOverlay && (
                  <>
                    <Line
                      type="monotone"
                      dataKey="baselineExLift"
                      name={`OEM Ex (${lenUnit})`}
                      stroke={cp.oemOrange}
                      strokeWidth={1.6}
                      strokeDasharray="5 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="baselineInLift"
                      name={`OEM In (${lenUnit})`}
                      stroke={cp.oemCyan}
                      strokeWidth={1.6}
                      strokeDasharray="5 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                  </>
                )}
                <Line
                  type="monotone"
                  dataKey="pistonProx"
                  name={`Piston Crown Proximity @ TDC Overlap (${lenUnit})`}
                  stroke={cp.violet}
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div
            data-testid="valve-lift-legend"
            className="pt-1 border-t border-[#1E1E1E] space-y-1.5"
          >
            <div className="text-2xs font-mono-num text-[#94A3B8] text-center">
              Crankshaft Angle (degCA: 0/720 TDC Overlap, 360 = TDC Fire)
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-2xs sm:text-caption font-mono-num">
              <span className="inline-flex items-center gap-1.5 text-[#00D9FF]">
                <span className="inline-block w-3 h-0.5 bg-[#00D9FF]" aria-hidden="true" />
                <span>Intake Valve Lift ({lenUnit})</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#FB923C]">
                <span className="inline-block w-3 h-0.5 bg-[#FB923C]" aria-hidden="true" />
                <span>Exhaust Valve Lift ({lenUnit})</span>
              </span>
              <span className="inline-flex items-center gap-1.5" style={{ color: cp.violet }}>
                <span
                  className="inline-block w-3 border-t-2 border-dashed"
                  style={{ borderColor: cp.violet }}
                  aria-hidden="true"
                />
                <span>Piston Proximity @ TDC ({lenUnit})</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#28C78A]">
                <span className="inline-block w-0.5 h-3 bg-[#28C78A]" aria-hidden="true" />
                <span>Active Crank ({normalizedCrankDeg.toFixed(0)} CA)</span>
              </span>
              {showOemOverlay && (
                <>
                  <span className="inline-flex items-center gap-1.5" style={{ color: cp.oemCyan }}>
                    <span
                      className="inline-block w-3 border-t-2 border-dashed"
                      style={{ borderColor: cp.oemCyan }}
                      aria-hidden="true"
                    />
                    <span>OEM In ({lenUnit})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5" style={{ color: cp.oemOrange }}>
                    <span
                      className="inline-block w-3 border-t-2 border-dashed"
                      style={{ borderColor: cp.oemOrange }}
                      aria-hidden="true"
                    />
                    <span>OEM Ex ({lenUnit})</span>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Selected-Angle Live Inspection Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-caption font-mono-num">
            <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
              <span className="block text-2xs text-[#94A3B8] font-sans">Crank Angle</span>
              <span className="text-[#28C78A] font-semibold">
                {liveInspection.crankAngleDeg.toFixed(1)} degCA
              </span>
            </div>
            <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
              <span className="block text-2xs text-[#94A3B8] font-sans">Cam Angle</span>
              <span className="text-[#F2B84B] font-semibold">
                {liveInspection.camAngleDeg.toFixed(1)} degCam
              </span>
            </div>
            <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px]">
              <span className="block text-2xs text-[#94A3B8] font-sans">Current Stroke</span>
              <span className="text-[#F5F5F5] font-semibold">{liveInspection.stroke}</span>
              {liveInspection.isOverlapNow && (
                <span className="ml-1.5 px-1 py-0.5 text-micro rounded-[2px] border border-[#F2B84B]/60 bg-[#F2B84B]/15 text-[#F2B84B]">
                  Overlap
                </span>
              )}
            </div>
            <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px] space-y-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-2xs text-[#94A3B8] font-sans">Intake Valve</span>
                <span className={`px-1 py-0.5 text-micro rounded-[2px] border ${getLiftStatePillClass(liveInspection.intakeState)}`}>
                  {liveInspection.intakeState}
                </span>
              </div>
              <div className="text-[#00D9FF] font-semibold">
                {(liveInspection.intakeValveLiftMm * lenScale).toFixed(isImp ? 4 : 2)} {lenUnit}
              </div>
              <div className="text-2xs text-[#94A3B8]">
                Cam {(liveInspection.intakeCamLiftMm * lenScale).toFixed(isImp ? 4 : 2)} {lenUnit}
              </div>
            </div>
            <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px] space-y-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-2xs text-[#94A3B8] font-sans">Exhaust Valve</span>
                <span className={`px-1 py-0.5 text-micro rounded-[2px] border ${getLiftStatePillClass(liveInspection.exhaustState)}`}>
                  {liveInspection.exhaustState}
                </span>
              </div>
              <div className="text-[#FB923C] font-semibold">
                {(liveInspection.exhaustValveLiftMm * lenScale).toFixed(isImp ? 4 : 2)} {lenUnit}
              </div>
              <div className="text-2xs text-[#94A3B8]">
                Cam {(liveInspection.exhaustCamLiftMm * lenScale).toFixed(isImp ? 4 : 2)} {lenUnit}
              </div>
            </div>
            <div className="bg-[#141414] border border-[#292929] p-2 rounded-[2px] space-y-0.5">
              <span className="block text-2xs text-[#94A3B8] font-sans">
                Events @ {effectiveValveTiming.thresholdMm.toFixed(2)} mm
              </span>
              <div className="text-2xs text-[#00D9FF]">
                In Dur:{' '}
                {snap.intakeDurationDegCA !== null ? `${snap.intakeDurationDegCA.toFixed(1)} CA` : 'N/A'} |{' '}
                {snap.events.ivo.available ? snap.events.ivo.relativeLabel : 'N/A'} /{' '}
                {snap.events.ivc.available ? snap.events.ivc.relativeLabel : 'N/A'}
              </div>
              <div className="text-2xs text-[#FB923C]">
                Ex Dur:{' '}
                {snap.exhaustDurationDegCA !== null ? `${snap.exhaustDurationDegCA.toFixed(1)} CA` : 'N/A'} |{' '}
                {snap.events.evo.available ? snap.events.evo.relativeLabel : 'N/A'} /{' '}
                {snap.events.evc.available ? snap.events.evc.relativeLabel : 'N/A'}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'valve_timing' && (
        <ValveTimingPanel
          params={params}
          analysis={analysis}
          valveTiming={effectiveValveTiming}
          unitSystem={unitSystem}
          activeCrankDeg={normalizedCrankDeg}
          customThresholdMm={activeCustomThresholdMm}
          onChangeTimingMode={handleChangeTimingMode}
          onChangeCustomThresholdMm={handleChangeCustomThresholdMm}
          onChangeCrankDeg={handleChangeCrankDeg}
          onChangePhaseTrimDegCam={handleChangePhaseTrimDegCam}
          onExportTimingReport={onExportTimingReport}
        />
      )}

      {tab === 'cam_lift' && (
        <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2.5 flex flex-col lg:flex-row gap-3 items-center">
          <div className="flex-1 w-full space-y-1.5">
            <div className="w-full h-[210px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={camLiftData} margin={{ top: 10, right: 8, left: 0, bottom: 6 }}>
                  <CartesianGrid stroke={cp.grid} strokeDasharray="2 2" />
                  <XAxis
                    dataKey="camDeg"
                    tick={{ fill: cp.tick, fontSize: axisFont }}
                    tickMargin={6}
                    stroke={cp.stroke}
                  />
                  <YAxis yAxisId="left" tick={{ fill: cp.cyan, fontSize: axisFont }} stroke={cp.stroke} width={40} tickMargin={4} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fill: cp.amber, fontSize: axisFont }} stroke={cp.stroke} width={38} tickMargin={4} />
                  <Tooltip
                    wrapperStyle={{ zIndex: 30, pointerEvents: 'none' }}
                    contentStyle={{ backgroundColor: cp.tooltipBg, borderColor: cp.tooltipBorder, fontSize: `${axisFont + 1}px`, color: cp.tooltipColor }}
                    labelFormatter={(val) => `${val} degCam`}
                  />
                  <Line yAxisId="left" type="monotone" dataKey="inCam" name={`Intake Cam Lift (${lenUnit})`} stroke={cp.cyan} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line yAxisId="left" type="monotone" dataKey="exCam" name={`Exhaust Cam Lift (${lenUnit})`} stroke={cp.orange} strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line yAxisId="right" type="monotone" dataKey="phi" name="Pressure Angle (deg)" stroke={cp.amber} strokeWidth={1.6} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="pt-1 border-t border-[#1E1E1E] space-y-1">
              <div className="text-2xs font-mono-num text-[#94A3B8] text-center">
                Lobe-Local Camshaft Angle (degCam)
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-2xs sm:text-caption font-mono-num">
                <span className="inline-flex items-center gap-1.5 text-[#00D9FF]">
                  <span className="inline-block w-3 h-0.5 bg-[#00D9FF]" aria-hidden="true" />
                  <span>Intake Cam Lift ({lenUnit})</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#FB923C]">
                  <span className="inline-block w-3 h-0.5 bg-[#FB923C]" aria-hidden="true" />
                  <span>Exhaust Cam Lift ({lenUnit})</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#F2B84B]">
                  <span className="inline-block w-3 h-0.5 bg-[#F2B84B]" aria-hidden="true" />
                  <span>Pressure Angle (deg)</span>
                </span>
              </div>
            </div>
          </div>
          <LobeCrossSectionPreviewSvg
            analysis={analysis}
            baseCircleDiaMm={params.baseCircleDiameterMm}
          />
        </div>
      )}

      {tab === 'kinematics' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
            <div className="flex items-center gap-1.5">
              <span className="text-[#94A3B8]">
                Lobe Derivatives (Full-Resolution -130..+130 degCam)
              </span>
              <MetrologyTooltipButton
                title={t(
                  'Full Derivative Plots (Velocity / Accel / Jerk) & Lobe Toggle',
                  'Grafik Turunan Penuh (Velocity / Accel / Jerk) & Toggle Lobe'
                )}
                summary={t(
                  'Shows velocity (mm/deg or m/s), nose acceleration/deceleration (g), and jerk at 1 degCam resolution to audit valve float or inertia spikes before machining.',
                  'Menampilkan kurva kecepatan (mm/deg atau m/s), akselerasi/deselerasi hidung (g), dan jerk pada resolusi penuh 1 degCam untuk mengaudit potensi valve float atau lonjakan inersia sebelum bubut.'
                )}
                diagramId="quasistatic_float_kinematics"
                recommendedTool={t(
                  'Accelerometer / Spintron (physical test) or per-degree CSV table from CraftLab.',
                  'Sensor akselerometer / Spintron (uji nyata) atau tabel per derajat CSV dari CraftLab.'
                )}
                howToUse={t(
                  'Switch between Intake Lobe and Exhaust Lobe to verify neither lobe shows excessive negative peak nose deceleration (-g) relative to spring seat load.',
                  'Ganti tombol Intake Lobe dan Exhaust Lobe untuk memeriksa apakah salah satu lobe memiliki lonjakan akselerasi negatif puncak (-g) terlalu dalam dibanding kekuatan per klep.'
                )}
                implementationSteps={
                  language === 'id'
                    ? [
                        'Beralih ke Intake Lobe lalu periksa lembah akselerasi negatif di 0 degCam (semakin dalam, semakin tinggi gaya duduk & kekakuan per yang dibutuhkan).',
                        'Periksa Exhaust Lobe karena sering kali memakai durasi dan profil berbeda dari sisi hisap.',
                        'Pastikan kurva Jerk tidak berosilasi tajam; bila bergerigi, pertimbangkan beralih ke Automotive Rise-Return (2-4-5-6-7) atau 4-5-6-7 Poly.',
                      ]
                    : [
                        'Switch to Intake Lobe and inspect the negative deceleration trough at 0 degCam (deeper troughs demand higher seat force and spring rate).',
                        'Inspect Exhaust Lobe separately since exhaust duration and ramp laws often differ from intake.',
                        'Ensure Jerk oscillates smoothly without ringing; switch to Automotive Rise-Return (2-4-5-6-7) or 4-5-6-7 Poly if jagged.',
                      ]
                }
                fallbackSingleTool={t(
                  'If using a custom/spline workshop profile: avoid abrupt lift steps between measured points so nose deceleration stays smooth.',
                  'Jika bengkel memakai profil custom/spline: hindari kenaikan lift mendadak antar titik ukur agar angka deselerasi di hidung tetap mulus.'
                )}
                sourceCitation="Blair SAE R-186 Ch. 8 & Fritsch-Carlson Monotone Cubic Hermite (1980)"
              />
            </div>
            <div className="inline-flex items-center gap-1" role="group" aria-label="Kinematics Lobe Selector">
              <button
                type="button"
                aria-pressed={kinematicsLobe === 'intake'}
                onClick={() => setKinematicsLobe('intake')}
                className={`min-h-[36px] sm:min-h-[26px] px-2.5 py-0.5 rounded-[2px] border text-2xs font-medium transition-colors ${
                  kinematicsLobe === 'intake'
                    ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                    : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/50'
                }`}
              >
                Intake Lobe
              </button>
              <button
                type="button"
                aria-pressed={kinematicsLobe === 'exhaust'}
                onClick={() => setKinematicsLobe('exhaust')}
                className={`min-h-[36px] sm:min-h-[26px] px-2.5 py-0.5 rounded-[2px] border text-2xs font-medium transition-colors ${
                  kinematicsLobe === 'exhaust'
                    ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                    : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#FB923C]/50'
                }`}
              >
                Exhaust Lobe
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-2.5">
          <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2">
            <div className="text-caption font-medium text-[#00D9FF] mb-1">
              Velocity vs Cam Angle ({velUnit})
            </div>
            <div className="w-full h-[185px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kinematicsData} margin={{ top: 4, right: 8, left: 0, bottom: 10 }}>
                  <CartesianGrid stroke={cp.grid} strokeDasharray="2 2" />
                  <XAxis dataKey="camDeg" tick={{ fill: cp.tick, fontSize: axisFont }} stroke={cp.stroke} />
                  <YAxis tick={{ fill: cp.tick, fontSize: axisFont }} stroke={cp.stroke} width={40} />
                  <Tooltip contentStyle={{ backgroundColor: cp.tooltipBg, borderColor: cp.tooltipBorder, color: cp.tooltipColor, fontSize: `${axisFont + 1}px` }} />
                  <ReferenceLine y={0} stroke={cp.zeroLine} />
                  <Line type="monotone" dataKey="velMs" name={`Valve Vel (${velUnit})`} stroke={cp.cyan} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2">
            <div className="text-caption font-medium text-[#28C78A] mb-1">
              Acceleration vs Cam Angle (g)
            </div>
            <div className="w-full h-[185px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kinematicsData} margin={{ top: 4, right: 8, left: 0, bottom: 10 }}>
                  <CartesianGrid stroke={cp.grid} strokeDasharray="2 2" />
                  <XAxis dataKey="camDeg" tick={{ fill: cp.tick, fontSize: axisFont }} stroke={cp.stroke} />
                  <YAxis tick={{ fill: cp.tick, fontSize: axisFont }} stroke={cp.stroke} width={42} />
                  <Tooltip contentStyle={{ backgroundColor: cp.tooltipBg, borderColor: cp.tooltipBorder, color: cp.tooltipColor, fontSize: `${axisFont + 1}px` }} />
                  <ReferenceLine y={0} stroke={cp.zeroLine} />
                  <Line type="monotone" dataKey="accelG" name="Valve Accel (g)" stroke={cp.green} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-2">
            <div className="text-caption font-medium text-[#FF9B45] mb-1">
              Jerk vs Cam Angle ({jerkUnit})
            </div>
            <div className="w-full h-[185px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kinematicsData} margin={{ top: 4, right: 8, left: 0, bottom: 10 }}>
                  <CartesianGrid stroke={cp.grid} strokeDasharray="2 2" />
                  <XAxis dataKey="camDeg" tick={{ fill: cp.tick, fontSize: axisFont }} stroke={cp.stroke} />
                  <YAxis tick={{ fill: cp.tick, fontSize: axisFont }} stroke={cp.stroke} width={46} />
                  <Tooltip contentStyle={{ backgroundColor: cp.tooltipBg, borderColor: cp.tooltipBorder, color: cp.tooltipColor, fontSize: `${axisFont + 1}px` }} />
                  <ReferenceLine y={0} stroke={cp.zeroLine} />
                  <Line type="monotone" dataKey="jerkMs3" name={`Valve Jerk (${jerkUnit})`} stroke={cp.orange} strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          </div>
        </div>
      )}

      {tab === 'timing_wheel' && (
        <PolarTimingWheelSvg
          params={params}
          valveTiming={effectiveValveTiming}
          unitSystem={unitSystem}
          activeCrankDeg={normalizedCrankDeg}
          onChangeCrankDeg={handleChangeCrankDeg}
        />
      )}

      {tab === 'mechanic_blueprint' && (
        <div className="border border-[#292929] bg-[#080808] rounded-[2px] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#F5F5F5]">
                Mechanic Workshop Lobe Curvature &amp; OEM Regrind (Papas) Blueprint
              </div>
              <div className="text-caption text-[#94A3B8] text-justify leading-relaxed">
                Overlay compares Modified Lobe vs OEM Blank curvature radius ρ<sub>cam</sub> and dial-indicator lift table.
              </div>
            </div>
            <div
              className={`px-2 py-1 text-caption font-mono-num rounded-[2px] border text-center sm:text-left w-full sm:w-auto ${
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
                data-preserve-dark="true"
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
                    .map((p) => `${(cx + p.camYMm * sc).toFixed(1)},${(cy - p.camXMm * sc).toFixed(1)}`)
                    .join(' ');
                  const rBasePx = params.baseCircleDiameterMm * 0.5 * sc;
                  const trimCA = (params.lobeAngularTrimDegCam ?? 0) * 2;
                  const inLocalCamDeg = (normalizedCrankDeg - (params.intakeCenterlineDegCA + trimCA)) * 0.5;
                  const liveS =
                    analysis.intakeProfile.length > 0
                      ? sampleCamProfileAtDegCam(analysis.intakeProfile, inLocalCamDeg)
                      : null;
                  const lx = liveS ? cx + liveS.camYMm * sc : cx;
                  const ly = liveS ? cy - liveS.camXMm * sc : cy;

                  return (
                    <>
                      <circle cx={cx} cy={cy} r={rBasePx} fill="none" stroke="#334155" strokeDasharray="3 3" />
                      <line x1={cx} y1={12} x2={cx} y2={228} stroke="#1F2937" />
                      <line x1={12} y1={cy} x2={228} y2={cy} stroke="#1F2937" />
                      <polygon points={oemPts} fill="none" stroke="#94A3B8" strokeDasharray="4 3" strokeWidth={1.3} />
                      {analysis.intakeProfile.map((p, idx) => {
                        const next = analysis.intakeProfile[(idx + 1) % analysis.intakeProfile.length];
                        if (!next) return null;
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
                            x2={cx + next.camYMm * sc}
                            y2={cy - next.camXMm * sc}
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
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-micro font-mono-num text-[#94A3B8]">
                <span>Dashed: OEM</span>
                <span className="text-[#00D9FF]">Cyan: Safe</span>
                <span className="text-[#F2B84B]">Amber: Phi&gt;28</span>
                <span className="text-[#EF5350]">Red: Undercut</span>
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
                      className={`text-left p-2 rounded-[2px] border font-mono-num text-2xs space-y-0.5 transition-colors ${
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
                      <div className="text-[#94A3B8] truncate">
                        Torque: {analysis.dynamics.peakCamTorqueNm.toFixed(1)} Nm | J: {analysis.dynamics.shaftPolarMomentMm4.toLocaleString()} mm⁴
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Workshop Dial-Indicator Lift & Radius Table */}
              <div className="border border-[#292929] bg-[#0B0B0B] rounded-[2px] max-h-[155px] overflow-y-auto">
                <table className="w-full text-left border-collapse font-mono-num text-2xs">
                  <thead className="sticky top-0 bg-[#141414] text-[#94A3B8] border-b border-[#292929]">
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
                          <td className={`px-2 py-0.5 ${s.curvatureRadiusMm <= 0 ? 'text-[#FCA5A5] font-bold' : 'text-[#28C78A]'}`}>
                            {(s.curvatureRadiusMm * lenScale).toFixed(2)}
                          </td>
                          <td className="px-2 py-0.5">{s.pressureAngleDeg.toFixed(1)}</td>
                          <td
                            className={`px-2 py-0.5 ${
                              s.status === 'danger'
                                ? 'text-[#FCA5A5]'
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
                <div className="text-caption text-[#94A3B8] text-justify leading-relaxed">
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
                    className="w-full sm:w-auto min-h-[36px] sm:min-h-[28px] px-2.5 text-caption font-semibold rounded-[2px] border border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF] inline-flex items-center justify-center text-center"
                  >
                    Activate Custom Spline Law
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onChangeSplinePoints([...DEFAULT_CUSTOM_SPLINE_POINTS])}
                  className="w-full sm:w-auto min-h-[36px] sm:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 text-caption rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset Points</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {params.customSplinePoints.map((pt, idx) => (
                <div key={idx} className="bg-[#141414] border border-[#292929] p-2 rounded-[2px] space-y-1 text-caption">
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
