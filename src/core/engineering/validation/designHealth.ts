import type { AircraftDesignState, AircraftGeometryParams } from '@/types/aircraft';
import type { FormulaVariable } from '@/types/engineering';
import { pickLang, type AppLanguage } from '@/core/i18n/lang';
import type { WeightBalanceResult } from '@/modules/aircraft/weight-balance';
import type { AircraftAeroSummary } from '@/modules/aircraft/aerodynamics';
import type { PropulsionAnalysisSummary } from '@/modules/aircraft/propulsion';
import type { ElectricalSystemSummary } from '@/modules/aircraft/electrical';
import type { StructuralBeamEstimate } from '@/modules/aircraft/structures';

export type FitStatus = 'optimal' | 'low' | 'over' | 'critical';

export interface CoupledParameterSuggestion {
  id: string;
  sourceKey: string;
  sourceLabel: string;
  targetKey: string;
  targetLabel: string;
  currentValue: number;
  suggestedValue: number;
  unit: string;
  actionText: string;
  rationale: string;
  journalReference: string;
}

export interface ParameterHealthCheck {
  key: string;
  label: string;
  status: FitStatus;
  badgeText: string;
  reason: string;
  recommendedRange: string;
  reference: string;
  suggestions?: CoupledParameterSuggestion[];
}

export interface SystemDesignHealth {
  overallStatus: 'optimal' | 'warning' | 'critical';
  headline: string;
  optimalCount: number;
  warningCount: number;
  criticalCount: number;
  fields: Record<string, ParameterHealthCheck>;
  systemChecks: ParameterHealthCheck[];
  coupledRecommendations: CoupledParameterSuggestion[];
}

export function attachSuggestionsToFields(
  fields: Record<string, ParameterHealthCheck>,
  recommendations: CoupledParameterSuggestion[]
): CoupledParameterSuggestion[] {
  const seen = new Set<string>();
  const deduped: CoupledParameterSuggestion[] = [];
  for (const s of recommendations) {
    const key = `${s.sourceKey}->${s.targetKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(s);
    const field = fields[s.sourceKey];
    if (field) {
      field.suggestions = [...(field.suggestions ?? []), s];
    }
  }
  return deduped;
}

function rangeCheck(opts: {
  key: string;
  label: string;
  value: number;
  unit: string;
  optMin: number;
  optMax: number;
  critMin?: number;
  critMax?: number;
  lowMsg: string;
  overMsg: string;
  critLowMsg?: string;
  critHighMsg?: string;
  reference: string;
}): ParameterHealthCheck {
  const rec = `${opts.optMin} to ${opts.optMax} ${opts.unit}`.trim();
  if (opts.critMin !== undefined && opts.value < opts.critMin) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'critical',
      badgeText: 'CRITICAL LOW',
      reason: opts.critLowMsg ?? opts.lowMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  if (opts.critMax !== undefined && opts.value > opts.critMax) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'critical',
      badgeText: 'CRITICAL OVER',
      reason: opts.critHighMsg ?? opts.overMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  if (opts.value < opts.optMin) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'low',
      badgeText: 'UNDER',
      reason: opts.lowMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  if (opts.value > opts.optMax) {
    return {
      key: opts.key,
      label: opts.label,
      status: 'over',
      badgeText: 'OVER',
      reason: opts.overMsg,
      recommendedRange: rec,
      reference: opts.reference,
    };
  }
  return {
    key: opts.key,
    label: opts.label,
    status: 'optimal',
    badgeText: 'OPTIMAL',
    reason: `Within recommended envelope (${rec}).`,
    recommendedRange: rec,
    reference: opts.reference,
  };
}

/**
 * Evaluates every editable aircraft parameter and coupled subsystem metric against
 * aerospace literature (Raymer Aircraft Design, Anderson Introduction to Flight,
 * F-22A scale geometry ratios, NASA ISA 1976, Shigley Mechanical Design).
 */
export function evaluateAircraftDesignHealth(
  aircraft: AircraftDesignState,
  wb: WeightBalanceResult,
  aero: AircraftAeroSummary,
  propulsion: PropulsionAnalysisSummary,
  electrical: ElectricalSystemSummary,
  structures: StructuralBeamEstimate,
  lang: AppLanguage = 'en'
): SystemDesignHealth {
  const g: AircraftGeometryParams = aircraft.geometry;
  const c = aircraft.aeroTestConditions;
  const fields: Record<string, ParameterHealthCheck> = {};

  // F-22A real span/length ratio = 13.56 / 18.92 = 0.7167 (RC sweet spot 0.65 to 0.80)
  const expectedSpanLow = Math.round(g.overallLengthMm * 0.65);
  const expectedSpanHigh = Math.round(g.overallLengthMm * 0.82);

  fields.wingspanMm = rangeCheck({
    key: 'wingspanMm',
    label: 'Wingspan',
    value: g.wingspanMm,
    unit: 'mm',
    optMin: Math.max(1000, expectedSpanLow),
    optMax: Math.min(2100, expectedSpanHigh),
    critMin: Math.round(g.fuselageWidthMm * 2.4),
    critMax: 2600,
    lowMsg: 'Span is short relative to length: raises wing loading and stall speed.',
    overMsg: 'Span exceeds F-22 scale proportion: increases wing root bending moment.',
    critLowMsg: 'Wingspan collides with fuselage width envelope; insufficient lifting span.',
    critHighMsg: 'Wingspan far exceeds twin 45 N RC jet airframe structural envelope.',
    reference: 'Lockheed F-22A Scale (b/L = 0.717) / Raymer Ch. 4',
  });

  fields.overallLengthMm = rangeCheck({
    key: 'overallLengthMm',
    label: 'Overall Length',
    value: g.overallLengthMm,
    unit: 'mm',
    optMin: 1450,
    optMax: 2350,
    critMin: g.noseLengthMm + g.wingRootChordMm + g.nozzleLengthMm + 120,
    critMax: 3000,
    lowMsg: 'Short fuselage reduces tail moment arm and pitch damping.',
    overMsg: 'Excessive length increases wetted drag and structural mass.',
    critLowMsg: 'Fuselage too short to fit nose cone, wing root, and exhaust nozzles.',
    reference: 'Raymer Ch. 6 Tail Volume Ratio & F-22A Proportions',
  });

  fields.fuselageWidthMm = rangeCheck({
    key: 'fuselageWidthMm',
    label: 'Fuselage Width',
    value: g.fuselageWidthMm,
    unit: 'mm',
    optMin: Math.max(200, Math.round(g.engineSpacingMm + aircraft.propulsion.envelopeDiameterMm + 18)),
    optMax: Math.round(g.overallLengthMm * 0.175),
    critMin: Math.round(g.engineSpacingMm + aircraft.propulsion.envelopeDiameterMm * 0.85),
    critMax: Math.round(g.wingspanMm * 0.36),
    lowMsg: 'Narrow fuselage leaves tight thermal clearance around twin engines.',
    overMsg: 'Wide fuselage raises frontal area and parasitic drag.',
    critLowMsg: 'Fuselage width breaks twin propulsion envelope clearance.',
    reference: 'Twin-Engine Installation Clearance / Raymer Ch. 10',
  });

  fields.fuselageHeightMm = rangeCheck({
    key: 'fuselageHeightMm',
    label: 'Fuselage Height',
    value: g.fuselageHeightMm,
    unit: 'mm',
    optMin: Math.max(120, Math.round(aircraft.propulsion.envelopeDiameterMm * 1.45)),
    optMax: Math.round(g.fuselageWidthMm * 0.78),
    critMin: Math.round(aircraft.propulsion.envelopeDiameterMm * 1.12),
    critMax: Math.round(g.fuselageWidthMm * 1.1),
    lowMsg: 'Low fuselage depth restricts internal fuel tank and gear bay clearance.',
    overMsg: 'Tall fuselage degrades stealth chine proportions and increases drag.',
    critLowMsg: 'Fuselage height is too shallow for engine diameter envelope.',
    reference: 'F-22A Cross-Section Ratio / OEM Engine Clearance',
  });

  fields.wingRootChordMm = rangeCheck({
    key: 'wingRootChordMm',
    label: 'Wing Root Chord',
    value: g.wingRootChordMm,
    unit: 'mm',
    optMin: Math.round(g.overallLengthMm * 0.24),
    optMax: Math.round(g.overallLengthMm * 0.34),
    critMin: Math.round(g.wingTipChordMm * 1.15),
    critMax: g.overallLengthMm - g.wingXPositionMm - g.nozzleLengthMm - 30,
    lowMsg: 'Small root chord reduces spar depth and increases wing loading.',
    overMsg: 'Excessive root chord shifts aerodynamic center aft and crowds tailplane.',
    critHighMsg: 'Wing root trailing edge intersects the exhaust nozzle bay.',
    reference: 'Raymer Ch. 4 Diamond-Wing Planform Sizing',
  });

  fields.wingTipChordMm = rangeCheck({
    key: 'wingTipChordMm',
    label: 'Wing Tip Chord',
    value: g.wingTipChordMm,
    unit: 'mm',
    optMin: Math.round(g.wingRootChordMm * 0.22),
    optMax: Math.round(g.wingRootChordMm * 0.42),
    critMin: 60,
    critMax: g.wingRootChordMm,
    lowMsg: 'Very small tip chord lowers tip Reynolds number and promotes tip stall.',
    overMsg: 'High taper ratio (> 0.42) departs from F-22 planform and increases root bending.',
    critLowMsg: 'Tip chord too narrow for structural aileron linkage and low-Re flow.',
    critHighMsg: 'Tip chord exceeds root chord (inverse taper > 1.0).',
    reference: 'Anderson Introduction to Flight / Raymer Taper Ratio (0.2-0.4)',
  });

  fields.wingSweepDeg = rangeCheck({
    key: 'wingSweepDeg',
    label: 'Wing Sweep Angle',
    value: g.wingSweepDeg,
    unit: 'deg',
    optMin: 34,
    optMax: 46,
    critMin: 0,
    critMax: 58,
    lowMsg: 'Low sweep reduces high-speed drag divergence margin and departs from F-22 planform.',
    overMsg: 'High sweep (> 46 deg) increases low-speed pitch-up and landing angle of attack.',
    critHighMsg: 'Extreme sweep degrades low-speed lateral control on RC approaches.',
    reference: 'F-22A Leading-Edge Sweep (42 deg) / Raymer Ch. 4',
  });

  fields.wingDihedralDeg = rangeCheck({
    key: 'wingDihedralDeg',
    label: 'Wing Dihedral',
    value: g.wingDihedralDeg,
    unit: 'deg',
    optMin: -3,
    optMax: 3,
    critMin: -8,
    critMax: 10,
    lowMsg: 'Excessive anhedral reduces roll stability.',
    overMsg: 'Excessive dihedral causes Dutch-roll coupling with swept wings.',
    reference: 'Raymer Ch. 4 Swept-Wing Dihedral Guidelines (-2 to +2 deg)',
  });

  fields.hStabSpanMm = rangeCheck({
    key: 'hStabSpanMm',
    label: 'Horizontal Stab Span',
    value: g.hStabSpanMm,
    unit: 'mm',
    optMin: Math.round(g.wingspanMm * 0.46),
    optMax: Math.round(g.wingspanMm * 0.62),
    critMin: Math.round(g.fuselageWidthMm * 1.4),
    critMax: Math.round(g.wingspanMm * 0.85),
    lowMsg: 'Small horizontal tailplane lowers pitch control authority at landing speeds.',
    overMsg: 'Oversized tailplane adds trim drag and rear mass.',
    critLowMsg: 'Horizontal tail barely clears rear fuselage width.',
    reference: 'Raymer Ch. 6 Horizontal Tail Volume Coefficient',
  });

  fields.vStabHeightMm = rangeCheck({
    key: 'vStabHeightMm',
    label: 'Vertical Stab Height',
    value: g.vStabHeightMm,
    unit: 'mm',
    optMin: Math.round(g.wingspanMm * 0.14),
    optMax: Math.round(g.wingspanMm * 0.22),
    critMin: 110,
    critMax: 420,
    lowMsg: 'Short vertical fins reduce directional yaw stability (Cn_beta).',
    overMsg: 'Tall fins increase spiral instability and aft weight.',
    reference: 'Raymer Ch. 6 Twin Vertical Tail Sizing',
  });

  fields.vStabCantDeg = rangeCheck({
    key: 'vStabCantDeg',
    label: 'Vertical Tail Cant',
    value: g.vStabCantDeg,
    unit: 'deg',
    optMin: 22,
    optMax: 32,
    critMin: 0,
    critMax: 42,
    lowMsg: 'Lower cant reduces F-22 signature stealth geometry.',
    overMsg: 'Excessive cant reduces effective vertical yaw area (cos cant).',
    reference: 'F-22A Canted Twin Tail Geometry (28 deg)',
  });

  fields.noseLengthMm = rangeCheck({
    key: 'noseLengthMm',
    label: 'Nose Cone Length',
    value: g.noseLengthMm,
    unit: 'mm',
    optMin: Math.round(g.overallLengthMm * 0.18),
    optMax: Math.round(g.overallLengthMm * 0.27),
    critMin: 160,
    critMax: Math.round(g.overallLengthMm * 0.42),
    lowMsg: 'Blunt nose raises pressure drag and reduces forward battery balance space.',
    overMsg: 'Long forebody shifts neutral point forward and can reduce directional stability.',
    reference: 'F-22A Forebody Fineness Ratio / Raymer Ch. 7',
  });

  fields.canopyLengthMm = rangeCheck({
    key: 'canopyLengthMm',
    label: 'Canopy Length',
    value: g.canopyLengthMm,
    unit: 'mm',
    optMin: Math.round(g.overallLengthMm * 0.19),
    optMax: Math.round(g.overallLengthMm * 0.28),
    critMin: 180,
    critMax: Math.round(g.overallLengthMm * 0.45),
    lowMsg: 'Short canopy limits cockpit/avionics access hatch.',
    overMsg: 'Long canopy encroaches on main wing spar carry-through.',
    reference: 'F-22A Canopy Proportion (approx. 23% length)',
  });

  fields.intakeWidthMm = rangeCheck({
    key: 'intakeWidthMm',
    label: 'Intake Width',
    value: g.intakeWidthMm,
    unit: 'mm',
    optMin: 50,
    optMax: 85,
    critMin: 35,
    critMax: 125,
    lowMsg: 'Small intake area risks inlet starvation and thrust loss at full power.',
    overMsg: 'Oversized intake increases spillage drag.',
    critLowMsg: 'Intake area is below twin-engine mass flow requirement.',
    reference: 'RC Jet Inlet Area Sizing (~90-115% Fan/Turbine Capture)',
  });

  fields.engineSpacingMm = rangeCheck({
    key: 'engineSpacingMm',
    label: 'Twin Engine Spacing',
    value: g.engineSpacingMm,
    unit: 'mm',
    optMin: Math.round(aircraft.propulsion.envelopeDiameterMm * 1.25),
    optMax: Math.round(g.fuselageWidthMm * 0.62),
    critMin: Math.round(aircraft.propulsion.envelopeDiameterMm * 1.05),
    critMax: Math.round(g.fuselageWidthMm * 0.88),
    lowMsg: 'Tight engine spacing limits thermal insulation between nacelles.',
    overMsg: 'Wide engine spacing increases asymmetric yaw moment during single-engine failure.',
    critLowMsg: 'Engine envelopes collide along the Z=0 centerline.',
    critHighMsg: 'Engines protrude outside the rear fuselage shell.',
    reference: 'Twin-Engine Nacelle Clearance & OEI Yaw Margin',
  });

  fields.airspeedMs = rangeCheck({
    key: 'airspeedMs',
    label: 'Cruise Airspeed',
    value: c.airspeedMs,
    unit: 'm/s',
    optMin: Math.max(26, Math.round(aero.estimatedStallSpeedMs * 1.5)),
    optMax: 75,
    critMin: Math.round(aero.estimatedStallSpeedMs * 1.1),
    critMax: 102,
    lowMsg: 'Cruise speed is close to estimated stall speed: low maneuver margin.',
    overMsg: 'High speed increases dynamic pressure loads on control surfaces.',
    critLowMsg: 'Airspeed is at or below conceptual stall speed.',
    critHighMsg: 'Approaches Mach 0.3 incompressible aerodynamic model limit.',
    reference: 'NASA Glenn Incompressible Limit (M < 0.3) & Stall Margin (1.5x Vs)',
  });

  fields.altitudeM = rangeCheck({
    key: 'altitudeM',
    label: 'ISA Altitude',
    value: c.altitudeM,
    unit: 'm',
    optMin: 0,
    optMax: 1500,
    critMin: 0,
    critMax: 11000,
    lowMsg: 'Altitude below sea level.',
    overMsg: 'High field elevation reduces air density, lowering thrust and raising takeoff speed.',
    reference: 'U.S. Standard Atmosphere 1976 (Troposphere 0-11,000 m)',
  });

  fields.clEstimate = rangeCheck({
    key: 'clEstimate',
    label: 'Assumed C_L',
    value: c.clEstimate,
    unit: '',
    optMin: 0.2,
    optMax: 0.65,
    critMin: 0.02,
    critMax: 1.05,
    lowMsg: 'Very low cruise lift coefficient requires high speed to sustain level flight.',
    overMsg: 'High cruise C_L raises induced drag and narrows stall margin.',
    critHighMsg: 'Exceeds representative thin swept-wing C_Lmax (approx. 1.05).',
    reference: 'Anderson Introduction to Flight / Swept Wing Polar',
  });

  // Coupled System-Level Engineering Checks
  const cgTravelMm =
    Math.max(...wb.fuelScenarios.map((s) => s.cgXMm)) -
    Math.min(...wb.fuelScenarios.map((s) => s.cgXMm));

  const systemChecks: ParameterHealthCheck[] = [
    rangeCheck({
      key: 'sys_wing_loading',
      label: 'Wing Loading',
      value: Number(aero.wingLoadingGDm2.toFixed(1)),
      unit: 'g/dm^2',
      optMin: 95,
      optMax: 165,
      critMin: 40,
      critMax: 230,
      lowMsg: 'Very light wing loading: susceptible to gust turbulence.',
      overMsg: 'Heavy wing loading (> 165 g/dm^2): demands higher landing approach speed.',
      critHighMsg: 'Extreme wing loading breaks practical RC jet landing envelope.',
      reference: 'RC Turbine Jet Wing Loading Guidelines (110-165 g/dm^2)',
    }),
    rangeCheck({
      key: 'sys_aspect_ratio',
      label: 'Wing Aspect Ratio',
      value: Number(aero.aspectRatio.toFixed(2)),
      unit: '',
      optMin: 2.3,
      optMax: 4.0,
      critMin: 1.4,
      critMax: 7.0,
      lowMsg: 'Low aspect ratio raises induced drag during banked turns.',
      overMsg: 'High aspect ratio departs from fighter jet geometry and increases spar bending.',
      reference: 'F-22A AR (2.36) to RC Sport Jet AR (3.8)',
    }),
    {
      key: 'sys_cg_window',
      label: 'Center of Gravity X',
      status: wb.withinUserReference
        ? Math.abs(wb.lateralOffsetMm) <= 3
          ? 'optimal'
          : 'over'
        : 'critical',
      badgeText: wb.withinUserReference
        ? Math.abs(wb.lateralOffsetMm) <= 3
          ? 'OPTIMAL'
          : 'LATERAL TRIM'
        : 'CRITICAL OUT OF CG',
      reason: !wb.withinUserReference
        ? `CG X (${wb.cgMm.x.toFixed(1)} mm) is outside reference window (${aircraft.cgReferenceRegionMm.forwardLimitXMm} to ${aircraft.cgReferenceRegionMm.aftLimitXMm} mm).`
        : Math.abs(wb.lateralOffsetMm) > 3
          ? `Lateral CG offset (${wb.lateralOffsetMm.toFixed(1)} mm) exceeds 3 mm centerline balance target.`
          : `CG X (${wb.cgMm.x.toFixed(1)} mm) sits cleanly inside user reference window with ${cgTravelMm.toFixed(1)} mm full-to-dry shift.`,
      recommendedRange: `${aircraft.cgReferenceRegionMm.forwardLimitXMm} to ${aircraft.cgReferenceRegionMm.aftLimitXMm} mm`,
      reference: 'User CG Reference Envelope & Centerline Balance',
    },
    rangeCheck({
      key: 'sys_twr',
      label: 'Thrust-to-Weight Ratio',
      value: Number(propulsion.thrustToWeightRatio.toFixed(2)),
      unit: ':1',
      optMin: 0.75,
      optMax: 1.5,
      critMin: 0.5,
      critMax: 2.5,
      lowMsg: 'Low thrust-to-weight (< 0.75:1): long takeoff roll and weak climb.',
      overMsg: 'Very high T/W (> 1.5:1): verify airframe V_ne structural flutter speed.',
      critLowMsg: 'Insufficient thrust-to-weight (< 0.50:1) for safe RC jet takeoff.',
      reference: 'Raymer Ch. 5 Fighter / RC Jet Thrust-to-Weight',
    }),
    {
      key: 'sys_prop_fit',
      label: 'Propulsion Envelope Fit',
      status: propulsion.envelopeFitsRearFuselage ? 'optimal' : 'critical',
      badgeText: propulsion.envelopeFitsRearFuselage ? 'OPTIMAL' : 'CRITICAL CLASH',
      reason: propulsion.clearanceNotes[0],
      recommendedRange: 'Inside rear fuselage cross-section',
      reference: 'OEM Installation Envelope Clearance',
    },
    {
      key: 'sys_elec',
      label: 'Electrical Bus Safety',
      status: electrical.warnings.some((w) => w.severity === 'error')
        ? 'critical'
        : electrical.warnings.length > 0
          ? 'over'
          : 'optimal',
      badgeText: electrical.warnings.some((w) => w.severity === 'error')
        ? 'CRITICAL FAULT'
        : electrical.warnings.length > 0
          ? 'WARNING'
          : 'OPTIMAL',
      reason:
        electrical.warnings.length > 0
          ? electrical.warnings[0].message
          : `All buses within rated voltage; est. ${electrical.estimatedOperatingMinutes80Pct.toFixed(0)} min runtime (80% reserve).`,
      recommendedRange: '0 compatibility faults',
      reference: 'Component OEM Voltage & Current Limits',
    },
    {
      key: 'sys_spar_fos',
      label: 'Wing Spar Preliminary FoS',
      status:
        structures.safetyFactor < 1.5
          ? 'critical'
          : structures.safetyFactor < 2.0 || structures.deflectionRatioPct > 5
            ? 'low'
            : 'optimal',
      badgeText:
        structures.safetyFactor < 1.5
          ? 'CRITICAL LOW'
          : structures.safetyFactor < 2.0 || structures.deflectionRatioPct > 5
            ? 'MARGINAL'
            : 'OPTIMAL',
      reason:
        structures.safetyFactor < 1.5
          ? `Preliminary FoS ${structures.safetyFactor.toFixed(2)} is below 1.5 structural minimum at ${aircraft.structuralLoadCase.loadFactorG}G.`
          : `Preliminary FoS ${structures.safetyFactor.toFixed(2)}, tip deflection ${structures.deflectionRatioPct.toFixed(1)}% semi-span.`,
      recommendedRange: 'FoS >= 2.0, deflection <= 5%',
      reference: "Shigley's Mechanical Engineering Design / Euler-Bernoulli Spar Check",
    },
  ];

  const rawRecommendations: CoupledParameterSuggestion[] = [];

  const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const roundTo = (v: number, step: number) => Math.round(v / step) * step;

  // Coupled Aerospace Scaling & Tail Volume Recommendations
  if (Math.abs(g.wingspanMm - 1450) >= 20) {
    const sweepRec = clampNum(
      Math.round(42 - 18 * Math.log(g.wingspanMm / 1450)),
      34,
      46
    );
    if (Math.abs(g.wingSweepDeg - sweepRec) >= 1) {
      rawRecommendations.push({
        id: 'air_span_sweep',
        sourceKey: 'wingspanMm',
        sourceLabel: 'Wingspan',
        targetKey: 'wingSweepDeg',
        targetLabel: 'Wing Sweep Angle',
        currentValue: g.wingSweepDeg,
        suggestedValue: sweepRec,
        unit: 'deg',
        actionText: pickLang(
          lang,
          `${sweepRec < g.wingSweepDeg ? 'Reduce' : 'Increase'} Wing Sweep Angle from ${g.wingSweepDeg} to ${sweepRec} deg`,
          `${sweepRec < g.wingSweepDeg ? 'Kurangi' : 'Tingkatkan'} Wing Sweep Angle dari ${g.wingSweepDeg} ke ${sweepRec} deg`
        ),
        rationale: pickLang(
          lang,
          `With wingspan ${g.wingspanMm} mm (AR ${aero.aspectRatio.toFixed(2)}), a ${sweepRec} deg sweep preserves swept-wing pitch-up margin and leading-edge vortex stability.`,
          `Dengan wingspan ${g.wingspanMm} mm (AR ${aero.aspectRatio.toFixed(2)}), sudut sapuan ${sweepRec} deg menjaga batas pitch-up swept wing dan stabilitas lintasan aliran vortex tepi depan.`
        ),
        journalReference:
          'Polhamus (1966) NASA TN D-3767 & Raymer Ch. 4 Fig. 4.19 AR-Sweep Pitch-Up Boundary',
      });
    }

    const lengthRec = clampNum(roundTo(g.wingspanMm / 0.7398, 10), 1450, 2800);
    if (Math.abs(g.overallLengthMm - lengthRec) >= 20) {
      rawRecommendations.push({
        id: 'air_span_length',
        sourceKey: 'wingspanMm',
        sourceLabel: 'Wingspan',
        targetKey: 'overallLengthMm',
        targetLabel: 'Overall Length',
        currentValue: g.overallLengthMm,
        suggestedValue: lengthRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `${lengthRec > g.overallLengthMm ? 'Extend' : 'Adjust'} Overall Length from ${g.overallLengthMm} to ${lengthRec} mm`,
          `${lengthRec > g.overallLengthMm ? 'Panjangkan' : 'Sesuaikan'} Overall Length dari ${g.overallLengthMm} ke ${lengthRec} mm`
        ),
        rationale: pickLang(
          lang,
          `Maintains F-22A planform fineness ratio (b/L = 0.74) and longitudinal tail moment arm for ${g.wingspanMm} mm wingspan.`,
          `Menjaga rasio proporsional F-22A (b/L = 0.74) serta lengan momen ekor longitudinal terhadap perubahan bentang sayap ${g.wingspanMm} mm.`
        ),
        journalReference: 'Raymer (2018) Ch. 6 Tail Moment Arm & RC F-22 Planform Ratio',
      });
    }

    const hStabRec = clampNum(roundTo(780 * (g.wingspanMm / 1450), 10), 500, 1250);
    if (Math.abs(g.hStabSpanMm - hStabRec) >= 15) {
      rawRecommendations.push({
        id: 'air_span_hstab',
        sourceKey: 'wingspanMm',
        sourceLabel: 'Wingspan',
        targetKey: 'hStabSpanMm',
        targetLabel: 'Horizontal Stab Span',
        currentValue: g.hStabSpanMm,
        suggestedValue: hStabRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `${hStabRec > g.hStabSpanMm ? 'Widen' : 'Adjust'} Horizontal Stab Span from ${g.hStabSpanMm} to ${hStabRec} mm`,
          `${hStabRec > g.hStabSpanMm ? 'Lebarkan' : 'Sesuaikan'} Horizontal Stab Span dari ${g.hStabSpanMm} ke ${hStabRec} mm`
        ),
        rationale: pickLang(
          lang,
          'Preserves horizontal tail volume coefficient V_H = 0.42 for pitch authority and landing trim.',
          'Mempertahankan koefisien volume ekor horizontal V_H = 0.42 untuk otoritas pitch dan trim saat pendekatan mendarat.'
        ),
        journalReference: 'Raymer Eq. 6.26 (V_H = 0.42) & Roskam Airplane Design Part II Ch. 8',
      });
    }

    const vStabRec = clampNum(roundTo(255 * Math.pow(g.wingspanMm / 1450, 1.15), 5), 140, 420);
    if (Math.abs(g.vStabHeightMm - vStabRec) >= 5) {
      rawRecommendations.push({
        id: 'air_span_vstab',
        sourceKey: 'wingspanMm',
        sourceLabel: 'Wingspan',
        targetKey: 'vStabHeightMm',
        targetLabel: 'Vertical Stab Height',
        currentValue: g.vStabHeightMm,
        suggestedValue: vStabRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `${vStabRec > g.vStabHeightMm ? 'Increase' : 'Adjust'} Vertical Stab Height from ${g.vStabHeightMm} to ${vStabRec} mm`,
          `${vStabRec > g.vStabHeightMm ? 'Naikkan' : 'Sesuaikan'} Vertical Stab Height dari ${g.vStabHeightMm} ke ${vStabRec} mm`
        ),
        rationale: pickLang(
          lang,
          `A ${g.wingspanMm} mm wingspan raises yaw inertia; fin height ${vStabRec} mm maintains vertical tail volume V_V = 0.078 and directional stability Cn_beta.`,
          `Bentang sayap ${g.wingspanMm} mm meningkatkan momen inersia yaw; tinggi fin ${vStabRec} mm menjaga koefisien volume ekor vertikal V_V = 0.078 dan stabilitas direksional Cn_beta.`
        ),
        journalReference: 'Raymer Eq. 6.27 (V_V = 0.078) & Twin-Tail Directional Stability Cn_beta',
      });
    }

    const rootChordRec = clampNum(roundTo(580 * (g.wingspanMm / 1450), 5), 300, 880);
    if (Math.abs(g.wingRootChordMm - rootChordRec) >= 10) {
      rawRecommendations.push({
        id: 'air_span_rootchord',
        sourceKey: 'wingspanMm',
        sourceLabel: 'Wingspan',
        targetKey: 'wingRootChordMm',
        targetLabel: 'Wing Root Chord',
        currentValue: g.wingRootChordMm,
        suggestedValue: rootChordRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `${rootChordRec > g.wingRootChordMm ? 'Increase' : 'Adjust'} Wing Root Chord from ${g.wingRootChordMm} to ${rootChordRec} mm`,
          `${rootChordRec > g.wingRootChordMm ? 'Naikkan' : 'Sesuaikan'} Wing Root Chord dari ${g.wingRootChordMm} ke ${rootChordRec} mm`
        ),
        rationale: pickLang(
          lang,
          `Increases wing root spar depth (8% chord thickness) so root bending stress remains safe under ${g.wingspanMm} mm span loading.`,
          `Menambah kedalaman spar pangkal sayap (ketebalan 8% chord) agar tegangan lentur akar tetap aman terhadap tambahan momen lentur bentang ${g.wingspanMm} mm.`
        ),
        journalReference: 'Anderson (2015) Intro to Flight Ch. 5 & Shigley Wing-Root Spar Bending',
      });
    }
  }

  if (Math.abs(g.overallLengthMm - 1960) >= 20) {
    const noseRec = clampNum(roundTo(0.214 * g.overallLengthMm, 10), 220, 750);
    if (Math.abs(g.noseLengthMm - noseRec) >= 15) {
      rawRecommendations.push({
        id: 'air_len_nose',
        sourceKey: 'overallLengthMm',
        sourceLabel: 'Overall Length',
        targetKey: 'noseLengthMm',
        targetLabel: 'Nose Cone Length',
        currentValue: g.noseLengthMm,
        suggestedValue: noseRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `Adjust Nose Cone Length from ${g.noseLengthMm} to ${noseRec} mm`,
          `Sesuaikan Nose Cone Length dari ${g.noseLengthMm} ke ${noseRec} mm`
        ),
        rationale: pickLang(
          lang,
          'Maintains F-22A forebody fineness ratio (~21.4% overall length) and forward battery CG trim bay.',
          'Menjaga rasio kehalusan hidung F-22A (~21.4% panjang total) dan ruang keseimbangan baterai CG depan.'
        ),
        journalReference: 'Raymer Ch. 7 Forebody Fineness Ratio (21.4% Overall Length)',
      });
    }
    const canopyRec = clampNum(roundTo(0.235 * g.overallLengthMm, 10), 220, 750);
    if (Math.abs(g.canopyLengthMm - canopyRec) >= 15) {
      rawRecommendations.push({
        id: 'air_len_canopy',
        sourceKey: 'overallLengthMm',
        sourceLabel: 'Overall Length',
        targetKey: 'canopyLengthMm',
        targetLabel: 'Canopy Length',
        currentValue: g.canopyLengthMm,
        suggestedValue: canopyRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `Adjust Canopy Length from ${g.canopyLengthMm} to ${canopyRec} mm`,
          `Sesuaikan Canopy Length dari ${g.canopyLengthMm} ke ${canopyRec} mm`
        ),
        rationale: pickLang(
          lang,
          'Preserves cockpit proportion at ~23.5% fuselage length without interfering with main wing carry-through spar.',
          'Mempertahankan proporsi kokpit ~23.5% panjang bodi agar tidak menabrak carry-through spar sayap utama.'
        ),
        journalReference: 'Raymer Ch. 7 Forebody Fineness Ratio & F-22A Canopy Layout',
      });
    }
  }

  if (Math.abs(g.wingRootChordMm - 580) >= 15) {
    const tipChordRec = clampNum(roundTo(0.284 * g.wingRootChordMm, 5), 80, 350);
    if (Math.abs(g.wingTipChordMm - tipChordRec) >= 10) {
      rawRecommendations.push({
        id: 'air_root_tip',
        sourceKey: 'wingRootChordMm',
        sourceLabel: 'Wing Root Chord',
        targetKey: 'wingTipChordMm',
        targetLabel: 'Wing Tip Chord',
        currentValue: g.wingTipChordMm,
        suggestedValue: tipChordRec,
        unit: 'mm',
        actionText: pickLang(
          lang,
          `Adjust Wing Tip Chord from ${g.wingTipChordMm} to ${tipChordRec} mm`,
          `Sesuaikan Wing Tip Chord dari ${g.wingTipChordMm} ke ${tipChordRec} mm`
        ),
        rationale: pickLang(
          lang,
          'Maintains taper ratio lambda = 0.284 for near-elliptic lift distribution and tip-stall margin.',
          'Menjaga taper ratio lambda = 0.284 agar distribusi angkat mendekati eliptis dan mencegah tip stall.'
        ),
        journalReference: 'Anderson Ch. 5 Planform Taper Ratio (lambda = 0.25 to 0.35)',
      });
    }
  }

  if (g.wingSweepDeg > 44 && g.wingDihedralDeg > -2.0) {
    const dihedralRec = g.wingSweepDeg >= 48 ? -2.5 : -2.0;
    rawRecommendations.push({
      id: 'air_sweep_dihedral',
      sourceKey: 'wingSweepDeg',
      sourceLabel: 'Wing Sweep Angle',
      targetKey: 'wingDihedralDeg',
      targetLabel: 'Wing Dihedral',
      currentValue: g.wingDihedralDeg,
      suggestedValue: dihedralRec,
      unit: 'deg',
      actionText: pickLang(
        lang,
        `Lower Wing Dihedral from ${g.wingDihedralDeg} to ${dihedralRec} deg`,
        `Turunkan Wing Dihedral dari ${g.wingDihedralDeg} ke ${dihedralRec} deg`
      ),
      rationale: pickLang(
        lang,
        `High wing sweep (${g.wingSweepDeg} deg) already creates positive effective dihedral; mild anhedral ${dihedralRec} deg suppresses Dutch-roll oscillation.`,
        `Sudut sapuan tinggi (${g.wingSweepDeg} deg) sudah menghasilkan efek dihedral efektif positif; sedikit anhedral ${dihedralRec} deg mencegah osilasi Dutch-roll.`
      ),
      journalReference: 'Raymer Ch. 4 Swept-Wing Effective Dihedral & Dutch-Roll Guideline',
    });
  }

  const coupledRecommendations = attachSuggestionsToFields(fields, rawRecommendations);

  const allChecks = [...Object.values(fields), ...systemChecks];
  const criticalCount = allChecks.filter((ch) => ch.status === 'critical').length;
  const warningCount = allChecks.filter((ch) => ch.status === 'low' || ch.status === 'over').length;
  const optimalCount = allChecks.filter((ch) => ch.status === 'optimal').length;

  const overallStatus =
    criticalCount > 0 ? 'critical' : warningCount > 0 ? 'warning' : 'optimal';
  const headline =
    criticalCount > 0
      ? `${criticalCount} critical conflict(s) break design limits`
      : warningCount > 0
        ? `${warningCount} parameter(s) over/under recommended envelope`
        : 'All parameters aligned with scientific baseline';

  return {
    overallStatus,
    headline,
    optimalCount,
    warningCount,
    criticalCount,
    fields,
    systemChecks,
    coupledRecommendations,
  };
}

/**
 * Evaluates a single Calculator formula variable against its scientific validity bounds.
 */
export function evaluateFormulaInputHealth(
  variable: FormulaVariable,
  siValue: number
): ParameterHealthCheck {
  if (!Number.isFinite(siValue)) {
    return {
      key: variable.key,
      label: variable.name,
      status: 'critical',
      badgeText: 'INVALID',
      reason: 'Input must be a finite real number.',
      recommendedRange: `${variable.min ?? '-inf'} to ${variable.max ?? '+inf'} ${variable.siUnit}`,
      reference: 'Formula Domain Bounds',
    };
  }
  if (variable.min !== undefined && siValue < variable.min) {
    return {
      key: variable.key,
      label: variable.name,
      status: 'critical',
      badgeText: 'UNDER LIMIT',
      reason: `Below validity minimum (${variable.min} ${variable.siUnit}); result may be physically invalid.`,
      recommendedRange: `>= ${variable.min} ${variable.siUnit}`,
      reference: 'Formula Validity Condition',
    };
  }
  if (variable.max !== undefined && siValue > variable.max) {
    return {
      key: variable.key,
      label: variable.name,
      status: 'over',
      badgeText: 'OVER LIMIT',
      reason: `Exceeds formula validity ceiling (${variable.max} ${variable.siUnit}).`,
      recommendedRange: `<= ${variable.max} ${variable.siUnit}`,
      reference: 'Formula Validity Condition',
    };
  }
  return {
    key: variable.key,
    label: variable.name,
    status: 'optimal',
    badgeText: 'VALID',
    reason: 'Inside formula validity range.',
    recommendedRange:
      variable.min !== undefined || variable.max !== undefined
        ? `${variable.min ?? 'any'} to ${variable.max ?? 'any'} ${variable.siUnit}`
        : 'All real values',
    reference: 'Formula Validity Condition',
  };
}
