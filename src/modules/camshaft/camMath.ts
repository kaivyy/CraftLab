import type {
  CamCyclePoint720,
  CamDangerItem,
  CamDangerReport,
  CamDynamicsSummary,
  CamFollowerType,
  CamFuelTypeId,
  CamMaterialId,
  CamMotionLawId,
  CamOilGradeId,
  CamProfileSample,
  CamRegrindReport,
  CamRegrindSample,
  CamshaftAnalysisResult,
  CamshaftDesignParams,
  CamshaftInputValidationResult,
  CamTimingCard,
  CustomSplineControlPoint,
  ValveTimingOptions,
} from './types';
import { validateCamshaftDesignParams } from './camInputSchema';
import { sampleCamProfileAtDegCam } from './camProfileSampling';
import { resolveEffectiveRockerRatio } from './camValvetrainKinematics';
import {
  computeSliderCrankDepthMm,
  computeValveTimingAnalysis,
  evaluateValveLiftAtCrankAngle,
} from './valveTiming';

export { sampleCamProfileAtDegCam };

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const GRAVITY = 9.80665;

function sanitizeFinite(val: number | undefined, fallback: number, min?: number, max?: number): number {
  const v = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  let out = v;
  if (min !== undefined && out < min) out = min;
  if (max !== undefined && out > max) out = max;
  return out;
}

/** Sanitize crank stroke and connecting-rod geometry with generous industrial/marine bounds. */
function sanitizeCrankGeometryMm(
  strokeMmInput: number | undefined,
  conRodLengthMmInput: number | undefined
): { strokeMm: number; conRodLengthMm: number } {
  const strokeMm = sanitizeFinite(strokeMmInput, 60, 20, 250);
  const crankRadiusMm = strokeMm * 0.5;
  const conRodLengthMm = Math.max(
    crankRadiusMm * 1.35,
    sanitizeFinite(conRodLengthMmInput, 110, 40, 450)
  );
  return { strokeMm, conRodLengthMm };
}

export interface SpringGeometryAnalysisResult {
  springGeometryStatus: 'Evaluated' | 'Not Evaluated';
  springOpenHeightMm: number | null;
  springCoilBindClearanceMm: number | null;
  springPreloadCompressionMm: number | null;
}

/**
 * Evaluate physical helical valve spring open height, coil bind clearance, and preload
 * strictly from installed height, solid height, free length, and peak net valve lift.
 */
export function computeSpringGeometryAnalysis(
  params: Pick<
    CamshaftDesignParams,
    'springInstalledHeightMm' | 'springSolidHeightMm' | 'springFreeLengthMm'
  >,
  maxValveLiftMm: number
): SpringGeometryAnalysisResult {
  const inst = params.springInstalledHeightMm;
  const solid = params.springSolidHeightMm;
  const freeLen = params.springFreeLengthMm;
  if (
    typeof inst === 'number' &&
    Number.isFinite(inst) &&
    inst > 0 &&
    typeof solid === 'number' &&
    Number.isFinite(solid) &&
    solid > 0
  ) {
    const lift = Number.isFinite(maxValveLiftMm) ? Math.max(0, maxValveLiftMm) : 0;
    const springOpenHeightMm = Number((inst - lift).toFixed(3));
    const springCoilBindClearanceMm = Number((springOpenHeightMm - solid).toFixed(3));
    const springPreloadCompressionMm =
      typeof freeLen === 'number' && Number.isFinite(freeLen) && freeLen > 0
        ? Number((freeLen - inst).toFixed(3))
        : null;
    return {
      springGeometryStatus: 'Evaluated',
      springOpenHeightMm,
      springCoilBindClearanceMm,
      springPreloadCompressionMm,
    };
  }
  return {
    springGeometryStatus: 'Not Evaluated',
    springOpenHeightMm: null,
    springCoilBindClearanceMm: null,
    springPreloadCompressionMm: null,
  };
}

function computeAutomotiveNoseC2(
  params: Pick<
    CamshaftDesignParams,
    'followerType' | 'noseRadiusTargetMm' | 'baseCircleDiameterMm' | 'rollerRadiusMm'
  >,
  camLiftMm: number,
  betaRad: number
): number {
  if (!Number.isFinite(camLiftMm) || camLiftMm <= 1e-4) return -1.6;
  const rBase = Math.max(8, sanitizeFinite(params.baseCircleDiameterMm, 30, 12, 80) * 0.5);
  const rRoller =
    params.followerType === 'finger_follower'
      ? Math.max(5, sanitizeFinite(params.rollerRadiusMm, 7.5, 4, 18) * 0.92)
      : Math.max(4, sanitizeFinite(params.rollerRadiusMm, 8, 4, 18));
  const isFlat =
    params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet';
  const noseTarget = sanitizeFinite(params.noseRadiusTargetMm, 3.2, 0.5, 25);
  let aThTarget: number;
  if (isFlat) {
    aThTarget = noseTarget - (rBase + camLiftMm);
  } else {
    const yNose = rBase + rRoller + camLiftMm;
    const rhoPitchTarget = noseTarget + rRoller;
    aThTarget = yNose - (yNose * yNose) / Math.max(0.5, rhoPitchTarget);
  }
  const c2Raw = (aThTarget * betaRad * betaRad) / (2 * camLiftMm);
  return Math.max(-4.8, Math.min(-0.35, c2Raw));
}

export interface CamMaterialSpec {
  id: CamMaterialId;
  label: string;
  elasticModulusGPa: number;
  poissonRatio: number;
  allowableHertzMPa: number;
  hrcRange: string;
  notes: string;
}

export const CAM_MATERIALS: Record<CamMaterialId, CamMaterialSpec> = {
  chilled_cast_iron: {
    id: 'chilled_cast_iron',
    label: 'Chilled Cast Iron (SAE G3500)',
    elasticModulusGPa: 165,
    poissonRatio: 0.26,
    allowableHertzMPa: 860,
    hrcRange: '50-55 HRC',
    notes: 'OEM flat-tappet grey iron; requires ZDDP >= 1100 ppm during break-in.',
  },
  ductile_iron: {
    id: 'ductile_iron',
    label: 'Austempered Ductile Iron (ADI)',
    elasticModulusGPa: 172,
    poissonRatio: 0.275,
    allowableHertzMPa: 1050,
    hrcRange: '52-56 HRC',
    notes: 'Street/strip hydraulic & solid roller billet upgrade.',
  },
  sae_4140_nitrided: {
    id: 'sae_4140_nitrided',
    label: 'SAE 4140 / 4340 Plasma Nitrided',
    elasticModulusGPa: 205,
    poissonRatio: 0.29,
    allowableHertzMPa: 1380,
    hrcRange: '58-62 HRC (case)',
    notes: 'High-RPM DOHC finger-follower and endurance race billet steel.',
  },
  billet_8620_carburized: {
    id: 'billet_8620_carburized',
    label: 'SAE 8620 Carburized Roller Billet',
    elasticModulusGPa: 207,
    poissonRatio: 0.29,
    allowableHertzMPa: 1650,
    hrcRange: '60-64 HRC (case)',
    notes: 'Drag/Top-Fuel solid roller billet steel for extreme spring loads.',
  },
};

export const CAM_OIL_VISCOSITY_PA_S_AT_100C: Record<
  CamOilGradeId,
  { label: string; dynViscPaS: number; pressureViscCoeffInvGPa: number }
> = {
  '0w20': { label: '0W-20 Low-Viscosity Street', dynViscPaS: 0.0072, pressureViscCoeffInvGPa: 14.5 },
  '5w30': { label: '5W-30 OEM Synthetic', dynViscPaS: 0.0094, pressureViscCoeffInvGPa: 16.0 },
  '10w40': { label: '10W-40 High-Zinc Street/Track', dynViscPaS: 0.0124, pressureViscCoeffInvGPa: 17.5 },
  '15w50_racing': { label: '15W-50 Drag / Racing Ester', dynViscPaS: 0.0168, pressureViscCoeffInvGPa: 19.2 },
};

export const CAM_FUEL_CHEMISTRY: Record<
  CamFuelTypeId,
  {
    label: string;
    stoichAfr: number;
    octaneRonMon: number;
    maxSafeDcr: number;
    flameSpeedFactor: number;
    latentHeatKjKg: number;
  }
> = {
  pump_98: {
    label: 'Pump 98 RON / 93 AKI Unleaded',
    stoichAfr: 14.7,
    octaneRonMon: 93,
    maxSafeDcr: 8.6,
    flameSpeedFactor: 1.0,
    latentHeatKjKg: 350,
  },
  e85: {
    label: 'E85 Race Ethanol (85% EtOH)',
    stoichAfr: 9.8,
    octaneRonMon: 105,
    maxSafeDcr: 10.2,
    flameSpeedFactor: 1.12,
    latentHeatKjKg: 785,
  },
  methanol_drag: {
    label: 'Methanol CH3OH (Drag Alcohol)',
    stoichAfr: 6.45,
    octaneRonMon: 109,
    maxSafeDcr: 12.2,
    flameSpeedFactor: 1.18,
    latentHeatKjKg: 1104,
  },
  nitromethane: {
    label: 'Nitromethane CH3NO2 Blend',
    stoichAfr: 1.7,
    octaneRonMon: 112,
    maxSafeDcr: 11.0,
    flameSpeedFactor: 1.28,
    latentHeatKjKg: 560,
  },
  diesel_cetane51: {
    label: 'Diesel Cetane 51+ (Pertamina Dex / CI)',
    stoichAfr: 14.5,
    octaneRonMon: 51,
    maxSafeDcr: 18.5,
    flameSpeedFactor: 0.72,
    latentHeatKjKg: 270,
  },
};

export interface NormalizedMotionValue {
  y: number;
  yp: number;
  ypp: number;
  yppp: number;
}

/**
 * Evaluate monotone cubic Hermite spline (Fritsch-Carlson) with clamped dwell tangents
 * at u=0 and u=1 (y(0)=0, y(1)=1, y'(0)=y'(1)=0).
 */
function evaluateCustomSplineNormalized(
  uRaw: number,
  points: CustomSplineControlPoint[]
): NormalizedMotionValue {
  const u = Math.max(0, Math.min(1, uRaw));
  const sorted = [
    { u: 0, liftFrac: 0 },
    ...points
      .filter((p) => Number.isFinite(p.u) && Number.isFinite(p.liftFrac) && p.u > 0.01 && p.u < 0.99)
      .map((p) => ({
        u: Math.max(0.02, Math.min(0.98, p.u)),
        liftFrac: Math.max(0, Math.min(1, p.liftFrac)),
      }))
      .sort((a, b) => a.u - b.u),
    { u: 1, liftFrac: 1 },
  ];

  // Ensure strictly increasing u nodes
  const clean: CustomSplineControlPoint[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].u > clean[clean.length - 1].u + 1e-4) {
      clean.push(sorted[i]);
    }
  }
  const n = clean.length;
  const h: number[] = [];
  const delta: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const hi = clean[i + 1].u - clean[i].u;
    h.push(hi);
    delta.push((clean[i + 1].liftFrac - clean[i].liftFrac) / Math.max(1e-6, hi));
  }

  const m = new Array<number>(n).fill(0);
  m[0] = 0;
  m[n - 1] = 0;
  for (let i = 1; i < n - 1; i++) {
    if (delta[i - 1] * delta[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = 0.5 * (delta[i - 1] + delta[i]);
    }
  }
  // Fritsch-Carlson overshoot prevention
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(delta[i]) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / delta[i];
      const b = m[i + 1] / delta[i];
      const mag = Math.hypot(a, b);
      if (mag > 3) {
        const scale = 3 / mag;
        m[i] = scale * a * delta[i];
        m[i + 1] = scale * b * delta[i];
      }
    }
  }

  let seg = n - 2;
  for (let i = 0; i < n - 1; i++) {
    if (u <= clean[i + 1].u) {
      seg = i;
      break;
    }
  }
  const hi = h[seg];
  const t = Math.max(0, Math.min(1, (u - clean[seg].u) / Math.max(1e-6, hi)));
  const t2 = t * t;
  const t3 = t2 * t;

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const dh00 = 6 * t2 - 6 * t;
  const dh10 = 3 * t2 - 4 * t + 1;
  const dh01 = -6 * t2 + 6 * t;
  const dh11 = 3 * t2 - 2 * t;

  const d2h00 = 12 * t - 6;
  const d2h10 = 6 * t - 4;
  const d2h01 = -12 * t + 6;
  const d2h11 = 6 * t - 2;

  const d3h00 = 12;
  const d3h10 = 6;
  const d3h01 = -12;
  const d3h11 = 6;

  const y0 = clean[seg].liftFrac;
  const y1 = clean[seg + 1].liftFrac;
  const m0 = m[seg] * hi;
  const m1 = m[seg + 1] * hi;

  return {
    y: h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1,
    yp: (dh00 * y0 + dh10 * m0 + dh01 * y1 + dh11 * m1) / hi,
    ypp: (d2h00 * y0 + d2h10 * m0 + d2h01 * y1 + d2h11 * m1) / (hi * hi),
    yppp: (d3h00 * y0 + d3h10 * m0 + d3h01 * y1 + d3h11 * m1) / (hi * hi * hi),
  };
}

/**
 * Evaluate exact normalized rise curve s(u)/h and derivatives w.r.t u in [0, 1].
 * References: Norton (Cam Design and Manufacturing Handbook), Rothbart (Cam Design Handbook).
 */
export function evaluateNormalizedMotion(
  law: CamMotionLawId,
  uRaw: number,
  customSplinePoints: CustomSplineControlPoint[] = [],
  noseC2 = -1.6
): NormalizedMotionValue {
  const u = Math.max(0, Math.min(1, uRaw));
  const pi = Math.PI;

  if (law === 'cycloidal') {
    const twoPiU = 2 * pi * u;
    return {
      y: u - Math.sin(twoPiU) / (2 * pi),
      yp: 1 - Math.cos(twoPiU),
      ypp: 2 * pi * Math.sin(twoPiU),
      yppp: 4 * pi * pi * Math.cos(twoPiU),
    };
  }

  if (law === 'shm') {
    const piU = pi * u;
    return {
      y: 0.5 * (1 - Math.cos(piU)),
      yp: 0.5 * pi * Math.sin(piU),
      ypp: 0.5 * pi * pi * Math.cos(piU),
      yppp: -0.5 * pi * pi * pi * Math.sin(piU),
    };
  }

  if (law === 'modified_sine') {
    // Exact Norton SCCA Modified Sine with C0/C1/C2 continuity across u = 1/8 and u = 7/8
    const K = pi + 4;
    if (u <= 0.125 || u >= 0.875) {
      const cOffset = u <= 0.125 ? 0 : 4 / K;
      const arg = 4 * pi * u;
      return {
        y: cOffset + (pi / K) * u - Math.sin(arg) / (4 * K),
        yp: (pi / K) * (1 - Math.cos(arg)),
        ypp: ((4 * pi * pi) / K) * Math.sin(arg),
        yppp: ((16 * pi * pi * pi) / K) * Math.cos(arg),
      };
    }
    const arg = (4 * pi * u) / 3 + pi / 3;
    return {
      y: 2 / K + (pi / K) * u - (9 / (4 * K)) * Math.sin(arg),
      yp: pi / K - ((3 * pi) / K) * Math.cos(arg),
      ypp: ((4 * pi * pi) / K) * Math.sin(arg),
      yppp: ((16 * pi * pi * pi) / (3 * K)) * Math.cos(arg),
    };
  }

  if (law === 'polynomial_345') {
    const u2 = u * u;
    const u3 = u2 * u;
    const u4 = u3 * u;
    const u5 = u4 * u;
    return {
      y: 10 * u3 - 15 * u4 + 6 * u5,
      yp: 30 * u2 - 60 * u3 + 30 * u4,
      ypp: 60 * u - 180 * u2 + 120 * u3,
      yppp: 60 - 360 * u + 360 * u2,
    };
  }

  if (law === 'polynomial_4567') {
    const u2 = u * u;
    const u3 = u2 * u;
    const u4 = u3 * u;
    const u5 = u4 * u;
    const u6 = u5 * u;
    const u7 = u6 * u;
    return {
      y: 35 * u4 - 84 * u5 + 70 * u6 - 20 * u7,
      yp: 140 * u3 - 420 * u4 + 420 * u5 - 140 * u6,
      ypp: 420 * u2 - 1680 * u3 + 2100 * u4 - 840 * u5,
      yppp: 840 * u - 5040 * u2 + 8400 * u3 - 4200 * u4,
    };
  }

  if (law === 'automotive_poly') {
    // 2-4-5-6-7 Rise-Return polynomial tuned via nose acceleration c2 in [-4.8, -0.35]:
    // Guarantees y(0)=0, y'(0)=y''(0)=y'''(0)=0, y(1)=1, y'(1)=0, y''(1)=2*c2 < 0, y'''(1)=0.
    const c2 = Math.max(-4.8, Math.min(-0.35, Number.isFinite(noseC2) ? noseC2 : -1.6));
    const c4 = -35 - 10 * c2;
    const c5 = 84 + 20 * c2;
    const c6 = -70 - 15 * c2;
    const c7 = 20 + 4 * c2;
    const v = 1 - u;
    const v2 = v * v;
    const v3 = v2 * v;
    const v4 = v3 * v;
    const v5 = v4 * v;
    const v6 = v5 * v;
    const v7 = v6 * v;
    return {
      y: 1 + c2 * v2 + c4 * v4 + c5 * v5 + c6 * v6 + c7 * v7,
      yp: -(2 * c2 * v + 4 * c4 * v3 + 5 * c5 * v4 + 6 * c6 * v5 + 7 * c7 * v6),
      ypp: 2 * c2 + 12 * c4 * v2 + 20 * c5 * v3 + 30 * c6 * v4 + 42 * c7 * v5,
      yppp: -(24 * c4 * v + 60 * c5 * v2 + 120 * c6 * v3 + 210 * c7 * v4),
    };
  }

  return evaluateCustomSplineNormalized(u, customSplinePoints);
}

function solveNormalizedUForFraction(
  law: CamMotionLawId,
  targetFrac: number,
  customSplinePoints: CustomSplineControlPoint[],
  noseC2 = -1.6
): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 42; i++) {
    const mid = 0.5 * (lo + hi);
    const val = evaluateNormalizedMotion(law, mid, customSplinePoints, noseC2).y;
    if (val < targetFrac) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Invert duration at checking lift (e.g. 0.050 in = 1.27 mm) to full seat-to-seat duration
 * using 42-step bisection so checking duration matches specification within 0.05 degCA.
 */
export function solveSeatDurationFromCheckDuration(
  law: CamMotionLawId,
  durationAtCheckDegCA: number,
  peakValveLiftMm: number,
  checkingLiftMm: number,
  customSplinePoints: CustomSplineControlPoint[] = [],
  valveLashMm = 0,
  noseC2Open = -1.6,
  noseC2Close = noseC2Open,
  closingDurationRatio = 1.0
): { seatDurationDegCA: number; seatDurationDegCam: number; halfEventDegCam: number } {
  const safeDur = sanitizeFinite(durationAtCheckDegCA, 220, 60, 395);
  const safePeak = sanitizeFinite(peakValveLiftMm, 0, 0);
  if (safePeak <= 1e-6) {
    return { seatDurationDegCA: 0, seatDurationDegCam: 0, halfEventDegCam: 0 };
  }
  const r = sanitizeFinite(closingDurationRatio, 1.0, 0.85, 1.2);
  const effectiveCheck = sanitizeFinite(checkingLiftMm, 1.27, 0) + sanitizeFinite(valveLashMm, 0, 0);
  const targetFrac = Math.max(0.005, Math.min(0.85, effectiveCheck / Math.max(0.25, safePeak)));
  const uCheckOpen = solveNormalizedUForFraction(law, targetFrac, customSplinePoints, noseC2Open);
  const uCheckClose =
    Math.abs(noseC2Close - noseC2Open) < 1e-7
      ? uCheckOpen
      : solveNormalizedUForFraction(law, targetFrac, customSplinePoints, noseC2Close);
  const spanFrac = Math.max(
    0.15,
    (1 - uCheckOpen + r * (1 - uCheckClose)) / (1 + r)
  );
  const seatDurationDegCA = Math.min(395, Math.max(safeDur, safeDur / spanFrac));
  const seatDurationDegCam = seatDurationDegCA * 0.5;
  return {
    seatDurationDegCA,
    seatDurationDegCam,
    halfEventDegCam: seatDurationDegCam * 0.5,
  };
}

/** Evaluate lobe displacement & angular derivatives at lobe-local angle alphaDeg [-180..+180 degCam], supporting optional asymmetric closingDurationRatio. */
function evalLobeAtLocalDeg(
  alphaDeg: number,
  halfEventDegCam: number,
  camLiftMm: number,
  law: CamMotionLawId,
  customSplinePoints: CustomSplineControlPoint[],
  closingDurationRatio = 1.0,
  noseC2Open = -1.6,
  noseC2Close = -1.6
): { s: number; vTh: number; aTh: number; jTh: number } {
  const r = sanitizeFinite(closingDurationRatio, 1.0, 0.85, 1.2);
  const seatDurCam = 2 * halfEventDegCam;
  const openHalfDegCam = seatDurCam / (1 + r);
  const closeHalfDegCam = (seatDurCam * r) / (1 + r);
  if (alphaDeg <= -openHalfDegCam || alphaDeg >= closeHalfDegCam) {
    return { s: 0, vTh: 0, aTh: 0, jTh: 0 };
  }
  const isRising = alphaDeg <= 0;
  const activeHalfDegCam = isRising ? openHalfDegCam : closeHalfDegCam;
  const betaRad = Math.max(0.05, activeHalfDegCam * DEG2RAD);
  const u = isRising
    ? (alphaDeg + openHalfDegCam) / openHalfDegCam
    : (closeHalfDegCam - alphaDeg) / closeHalfDegCam;
  const sign = isRising ? 1 : -1;
  const activeC2 = isRising ? noseC2Open : noseC2Close;
  const m = evaluateNormalizedMotion(law, u, customSplinePoints, activeC2);
  return {
    s: camLiftMm * m.y,
    vTh: sign * (camLiftMm / betaRad) * m.yp,
    aTh: (camLiftMm / (betaRad * betaRad)) * m.ypp,
    jTh: sign * (camLiftMm / (betaRad * betaRad * betaRad)) * m.yppp,
  };
}

/** Synthesize full 360-degCam lobe profile including follower conjugate coordinates, pressure angle, curvature & Hertz stress. */
export function synthesizeLobeProfile(
  params: CamshaftDesignParams,
  kind: 'intake' | 'exhaust',
  steps = 360
): CamProfileSample[] {
  const rawCamLift = kind === 'intake' ? params.intakeCamLiftMm : params.exhaustCamLiftMm;
  const camLiftMm = sanitizeFinite(rawCamLift, 0, 0, 30);
  const valveLashMm =
    kind === 'exhaust'
      ? sanitizeFinite(params.exhaustValveLashMm ?? params.valveLashMm, 0, 0, 2.5)
      : sanitizeFinite(params.valveLashMm, 0, 0, 2.5);
  const closingDurationRatio = sanitizeFinite(params.closingDurationRatio, 1.0, 0.85, 1.2);
  const ratio = resolveEffectiveRockerRatio(params);
  const grossPeakValveLiftMm = camLiftMm * ratio;
  const checkDurationCA = sanitizeFinite(
    kind === 'intake' ? params.intakeDurationAtCheckDegCA : params.exhaustDurationAtCheckDegCA,
    220,
    60,
    395
  );
  const checkingLiftSafe = sanitizeFinite(params.checkingLiftMm, 1.27, 0.1, 5);

  let noseC2Open = -1.6;
  let noseC2Close = -1.6;
  let halfEventDegCam = solveSeatDurationFromCheckDuration(
    params.motionLaw,
    checkDurationCA,
    grossPeakValveLiftMm,
    checkingLiftSafe,
    params.customSplinePoints,
    valveLashMm,
    noseC2Open,
    noseC2Close,
    closingDurationRatio
  ).halfEventDegCam;

  if (params.motionLaw === 'automotive_poly' && halfEventDegCam > 1e-4) {
    for (let iter = 0; iter < 3; iter++) {
      const openHalfCam = (2 * halfEventDegCam) / (1 + closingDurationRatio);
      const closeHalfCam = (2 * halfEventDegCam * closingDurationRatio) / (1 + closingDurationRatio);
      const betaOpenRad = Math.max(0.05, openHalfCam * DEG2RAD);
      const betaCloseRad = Math.max(0.05, closeHalfCam * DEG2RAD);
      noseC2Open = computeAutomotiveNoseC2(params, camLiftMm, betaOpenRad);
      noseC2Close = computeAutomotiveNoseC2(params, camLiftMm, betaCloseRad);
      halfEventDegCam = solveSeatDurationFromCheckDuration(
        params.motionLaw,
        checkDurationCA,
        grossPeakValveLiftMm,
        checkingLiftSafe,
        params.customSplinePoints,
        valveLashMm,
        noseC2Open,
        noseC2Close,
        closingDurationRatio
      ).halfEventDegCam;
    }
    const openHalfCam = (2 * halfEventDegCam) / (1 + closingDurationRatio);
    const closeHalfCam = (2 * halfEventDegCam * closingDurationRatio) / (1 + closingDurationRatio);
    if (openHalfCam > 1e-4) {
      noseC2Open = computeAutomotiveNoseC2(params, camLiftMm, Math.max(0.05, openHalfCam * DEG2RAD));
    }
    if (closeHalfCam > 1e-4) {
      noseC2Close = computeAutomotiveNoseC2(params, camLiftMm, Math.max(0.05, closeHalfCam * DEG2RAD));
    }
  }

  const rBase = Math.max(8, sanitizeFinite(params.baseCircleDiameterMm, 30, 12, 80) * 0.5);
  const isFlat =
    params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet';
  const isMushroom = params.followerType === 'mushroom_tappet';
  const isOscillating =
    params.followerType === 'finger_follower' || params.followerType === 'rocker_arm';
  const oscArmLenMm =
    params.followerType === 'finger_follower'
      ? Math.max(12, sanitizeFinite(params.fingerPivotLengthMm, 26, 12, 60) * 0.55)
      : Math.max(14, sanitizeFinite(params.fingerPivotLengthMm, 26, 12, 60) * 0.68);
  const oscDirSign = params.followerType === 'finger_follower' ? 1 : -1;
  const rRoller =
    params.followerType === 'finger_follower'
      ? Math.max(5, sanitizeFinite(params.rollerRadiusMm, 7.5, 4, 18) * 0.92)
      : Math.max(4, sanitizeFinite(params.rollerRadiusMm, 8, 4, 18));
  const ecc = isFlat ? 0 : sanitizeFinite(params.followerOffsetMm, 0, -15, 15);

  const crankRpm = Math.max(600, sanitizeFinite(params.designRpm, 6000, 600, 25000));
  const omegaCam = (2 * Math.PI * crankRpm * 0.5) / 60; // rad/s of camshaft
  const massKg = Math.max(0.02, sanitizeFinite(params.effectiveValvetrainMassG, 80, 10, 500) / 1000);
  const seatForceN = Math.max(10, sanitizeFinite(params.springSeatForceN, 250, 10, 4000));
  const springRateNPerMm = Math.max(1, sanitizeFinite(params.springRateNPerMm, 35, 1, 400));
  const mat = CAM_MATERIALS[params.camMaterialId] ?? CAM_MATERIALS.sae_4140_nitrided;
  // Effective Hertz modulus for identical-modulus steel/iron pair: 1/E* = 2*(1 - nu^2)/E (Shigley Eq. 3-73, Johnson Eq. 4.24)
  const eEquivMPa = 1 / ((2 * (1 - mat.poissonRatio * mat.poissonRatio)) / (mat.elasticModulusGPa * 1000));
  const lobeW = Math.max(6, sanitizeFinite(params.lobeWidthMm, 12, 4, 30));

  const rawSamples: CamProfileSample[] = [];
  const dStepDeg = 360 / steps;
  const dStepRad = dStepDeg * DEG2RAD;

  for (let i = 0; i < steps; i++) {
    const camAngleDeg = -180 + i * dStepDeg;
    const thRad = camAngleDeg * DEG2RAD;
    const { s, vTh, aTh, jTh } =
      camLiftMm <= 1e-6 || halfEventDegCam <= 1e-4
        ? { s: 0, vTh: 0, aTh: 0, jTh: 0 }
        : evalLobeAtLocalDeg(
            camAngleDeg,
            halfEventDegCam,
            camLiftMm,
            params.motionLaw,
            params.customSplinePoints,
            closingDurationRatio,
            noseC2Open,
            noseC2Close
          );

    const camVelMmPerDeg = vTh * DEG2RAD;
    const valveLiftMm = Math.max(0, s * ratio - valveLashMm);
    const activeValveMotion = valveLiftMm > 0 ? 1 : 0;
    const valveVelMs = (activeValveMotion * (vTh * ratio * omegaCam)) / 1000;
    const valveAccelMs2 = (activeValveMotion * (aTh * ratio * omegaCam * omegaCam)) / 1000;
    const valveAccelG = valveAccelMs2 / GRAVITY;
    const valveJerkMs3 =
      (activeValveMotion * (jTh * ratio * omegaCam * omegaCam * omegaCam)) / 1000;

    let camXMm = rBase * Math.cos(thRad);
    let camYMm = rBase * Math.sin(thRad);
    let pressureAngleDeg: number;
    let pitchCurvatureRadiusMm: number;
    let camCurvatureRadiusMm: number;

    if (camLiftMm <= 1e-6) {
      pressureAngleDeg = 0;
      pitchCurvatureRadiusMm = isFlat ? rBase : rBase + rRoller;
      camCurvatureRadiusMm = rBase;
    } else if (isFlat) {
      // Exact envelope conjugate curve for translating flat/mushroom tappet (Norton Eq. 8.33)
      const rSum = rBase + s;
      camXMm = rSum * Math.cos(thRad) - vTh * Math.sin(thRad);
      camYMm = rSum * Math.sin(thRad) + vTh * Math.cos(thRad);
      pressureAngleDeg = 0;
      pitchCurvatureRadiusMm = rSum + aTh;
      camCurvatureRadiusMm = rSum + aTh;
    } else {
      // Exact coordinate-consistent translating eccentric roller & oscillating follower kinematics (Norton Ch. 8)
      // World frame: follower contact at (yWorld, zWorld) with clockwise shaft spin rotation.x = -degCam
      const rPrime = rBase + rRoller;
      const safeEcc = Math.max(-rPrime * 0.92, Math.min(rPrime * 0.92, ecc));
      const y0 = Math.sqrt(Math.max(1, rPrime * rPrime - safeEcc * safeEcc));
      const sinT = Math.sin(thRad);
      const cosT = Math.cos(thRad);

      let yWorld = y0 + s;
      let zWorld = safeEcc;
      let dyWorld = vTh;
      let dzWorld = 0;
      let d2yWorld = aTh;
      let d2zWorld = 0;
      let cosDelta = 1;
      let sinDelta = 0;

      if (isOscillating) {
        const delta = s / oscArmLenMm;
        const dDelta = vTh / oscArmLenMm;
        sinDelta = Math.sin(delta);
        cosDelta = Math.cos(delta);

        yWorld = y0 + oscArmLenMm * sinDelta;
        zWorld = safeEcc + oscDirSign * oscArmLenMm * (1 - cosDelta);
        dyWorld = vTh * cosDelta;
        dzWorld = oscDirSign * vTh * sinDelta;
        d2yWorld = aTh * cosDelta - vTh * dDelta * sinDelta;
        d2zWorld = oscDirSign * (aTh * sinDelta + vTh * dDelta * cosDelta);
      }

      // World-to-cam rotation (+thRad): xp = yWorld * cos(th) - zWorld * sin(th), yp = yWorld * sin(th) + zWorld * cos(th)
      const xp = yWorld * cosT - zWorld * sinT;
      const yp = yWorld * sinT + zWorld * cosT;

      const aTerm = dyWorld - zWorld;
      const bTerm = dzWorld + yWorld;
      const daTerm = d2yWorld - dzWorld;
      const dbTerm = d2zWorld + dyWorld;

      const dxp = aTerm * cosT - bTerm * sinT;
      const dyp = aTerm * sinT + bTerm * cosT;
      const normSq = aTerm * aTerm + bTerm * bTerm;
      const normLen = Math.max(1e-6, Math.sqrt(normSq));

      camXMm = xp - (rRoller * dyp) / normLen;
      camYMm = yp + (rRoller * dxp) / normLen;

      // Exact pressure angle between cam outward normal (bTerm, -aTerm)/||P'|| and instantaneous follower tangent (cosDelta, oscDirSign * sinDelta)
      const paNum = aTerm * cosDelta + oscDirSign * bTerm * sinDelta;
      const paDen = bTerm * cosDelta - oscDirSign * aTerm * sinDelta;
      pressureAngleDeg = Math.atan2(paNum, paDen) * RAD2DEG;

      // Exact parametric pitch curvature radius: ||P'||^3 / (xp' yp'' - yp' xp'')
      const den = normSq + aTerm * dbTerm - bTerm * daTerm;
      pitchCurvatureRadiusMm = Math.abs(den) < 1e-4 ? 9999 : Math.pow(normSq, 1.5) / den;
      // Convex pitch segment (rho_pitch > 0) undercuts if rho_pitch <= R_r; concave segment (rho_pitch < 0) curves outward cleanly
      camCurvatureRadiusMm =
        pitchCurvatureRadiusMm >= 0
          ? pitchCurvatureRadiusMm - rRoller
          : Math.abs(pitchCurvatureRadiusMm) + rRoller;
    }

    // Valvetrain spring & inertial forces referenced to cam interface (zero while taking up cold valve lash)
    const valveSeated = valveLiftMm <= 0;
    const springForceN = valveSeated ? 0 : seatForceN + springRateNPerMm * valveLiftMm;
    const inertiaForceN = valveSeated ? 0 : massKg * valveAccelMs2;
    const secPhi = 1 / Math.max(0.55, Math.cos(pressureAngleDeg * DEG2RAD));
    const contactForceN = valveSeated
      ? 0
      : Math.max(0, (springForceN + inertiaForceN) * ratio * secPhi);

    // Line-contact Hertzian stress: sigma_H = sqrt( (F * E') / (pi * L * R_eq) )
    let rEqMm = Math.max(0.4, Math.abs(camCurvatureRadiusMm));
    if (isMushroom && camCurvatureRadiusMm > 0) {
      // Crowned mushroom lifter (R_crown = 120 mm spherical face) reduces edge-stress concentration
      const rCrownMm = 120;
      rEqMm = Math.max(0.4, (camCurvatureRadiusMm * rCrownMm) / (camCurvatureRadiusMm + rCrownMm));
    } else if (!isFlat && camCurvatureRadiusMm > 0) {
      rEqMm =
        pitchCurvatureRadiusMm >= 0
          ? Math.max(0.35, (camCurvatureRadiusMm * rRoller) / (camCurvatureRadiusMm + rRoller))
          : Math.max(0.5, (camCurvatureRadiusMm * rRoller) / Math.max(0.5, camCurvatureRadiusMm - rRoller));
    }
    const hertzStressMPa =
      contactForceN > 0 && valveLiftMm > 0
        ? Math.sqrt((contactForceN * eEquivMPa) / (Math.PI * lobeW * rEqMm))
        : 0;

    rawSamples.push({
      camAngleDeg,
      crankAngleDeg: camAngleDeg * 2,
      camLiftMm: s,
      valveLiftMm,
      camVelMmPerRad: vTh,
      camVelMmPerDeg,
      valveVelMs,
      camAccelMmPerRad2: aTh,
      valveAccelMs2,
      valveAccelG,
      camJerkMmPerRad3: jTh,
      valveJerkMs3,
      numVelMmPerRad: vTh,
      numAccelMmPerRad2: aTh,
      pressureAngleDeg,
      pitchCurvatureRadiusMm,
      camCurvatureRadiusMm,
      camXMm,
      camYMm,
      springForceN,
      inertiaForceN,
      contactForceN,
      hertzStressMPa,
    });
  }

  // Numerical central-difference cross-verification of velocity & acceleration
  for (let i = 0; i < steps; i++) {
    const prev = rawSamples[(i - 1 + steps) % steps];
    const next = rawSamples[(i + 1) % steps];
    const numVel = (next.camLiftMm - prev.camLiftMm) / (2 * dStepRad);
    const numAccel = (next.camLiftMm - 2 * rawSamples[i].camLiftMm + prev.camLiftMm) / (dStepRad * dStepRad);
    rawSamples[i].numVelMmPerRad = numVel;
    rawSamples[i].numAccelMmPerRad2 = numAccel;
  }

  return rawSamples;
}

/** Build full camshaft thermodynamic timing card (explicit degCam vs degCA), 720-degCA traces, and workshop dynamics. */
export function computeCamshaftAnalysis(
  params: CamshaftDesignParams,
  timingOptions?: ValveTimingOptions
): CamshaftAnalysisResult {
  const inputValidation = validateCamshaftDesignParams(params);
  const intakeProfile = synthesizeLobeProfile(params, 'intake', 360);
  const exhaustProfile = synthesizeLobeProfile(params, 'exhaust', 360);
  const valveTiming = computeValveTimingAnalysis(
    params,
    intakeProfile,
    exhaustProfile,
    timingOptions
  );

  const lsaDegCam = sanitizeFinite(params.lobeSeparationAngleDegCam, 110, 85, 130);
  const baseLobeCenterAngleDegCA = lsaDegCam * 2;
  const baseIclDegCA = sanitizeFinite(params.intakeCenterlineDegCA, 108, 80, 140);
  const baseEclDegCA = baseLobeCenterAngleDegCA - baseIclDegCA;

  const ratio = resolveEffectiveRockerRatio(params);
  const safeInCamLift = sanitizeFinite(params.intakeCamLiftMm, 0, 0, 30);
  const safeExCamLift = sanitizeFinite(params.exhaustCamLiftMm, 0, 0, 30);
  const safeInLash = sanitizeFinite(params.valveLashMm, 0, 0, 2.5);
  const safeExLash = sanitizeFinite(params.exhaustValveLashMm ?? params.valveLashMm, 0, 0, 2.5);
  const grossInValveLift = safeInCamLift * ratio;
  const grossExValveLift = safeExCamLift * ratio;
  const checkingLiftSafe = sanitizeFinite(params.checkingLiftMm, 1.27, 0.1, 5);
  const closingDurationRatio = sanitizeFinite(params.closingDurationRatio, 1.0, 0.85, 1.2);
  const solveSeatWithLaw = (
    durCA: number,
    grossLiftMm: number,
    camLiftMm: number,
    lashMm: number
  ) => {
    let c2Open = -1.6;
    let c2Close = -1.6;
    let seat = solveSeatDurationFromCheckDuration(
      params.motionLaw,
      durCA,
      grossLiftMm,
      checkingLiftSafe,
      params.customSplinePoints,
      lashMm,
      c2Open,
      c2Close,
      closingDurationRatio
    );
    if (params.motionLaw === 'automotive_poly' && seat.halfEventDegCam > 1e-4) {
      for (let iter = 0; iter < 3; iter++) {
        const openHalfCam = (2 * seat.halfEventDegCam) / (1 + closingDurationRatio);
        const closeHalfCam = (2 * seat.halfEventDegCam * closingDurationRatio) / (1 + closingDurationRatio);
        c2Open = computeAutomotiveNoseC2(
          params,
          camLiftMm,
          Math.max(0.05, openHalfCam * DEG2RAD)
        );
        c2Close = computeAutomotiveNoseC2(
          params,
          camLiftMm,
          Math.max(0.05, closeHalfCam * DEG2RAD)
        );
        seat = solveSeatDurationFromCheckDuration(
          params.motionLaw,
          durCA,
          grossLiftMm,
          checkingLiftSafe,
          params.customSplinePoints,
          lashMm,
          c2Open,
          c2Close,
          closingDurationRatio
        );
      }
    }
    const openHalfCam = (2 * seat.halfEventDegCam) / (1 + closingDurationRatio);
    const closeHalfCam = (2 * seat.halfEventDegCam * closingDurationRatio) / (1 + closingDurationRatio);
    const betaOpenRad = Math.max(0.05, openHalfCam * DEG2RAD);
    const betaCloseRad = Math.max(0.05, closeHalfCam * DEG2RAD);
    const noseAccelDiff =
      params.motionLaw === 'automotive_poly' && camLiftMm > 1e-4
        ? Math.abs(
            (camLiftMm / (betaOpenRad * betaOpenRad)) * (2 * c2Open) -
              (camLiftMm / (betaCloseRad * betaCloseRad)) * (2 * c2Close)
          )
        : 0;
    let valveSeatDurCA = seat.seatDurationDegCA;
    if (grossLiftMm > lashMm + 0.01 && seat.seatDurationDegCA > 0) {
      const seatTargetFrac = Math.min(
        0.84,
        (lashMm + 0.01) / Math.max(0.25, grossLiftMm)
      );
      const uSeatOpen = solveNormalizedUForFraction(
        params.motionLaw,
        seatTargetFrac,
        params.customSplinePoints,
        c2Open
      );
      const uSeatClose =
        Math.abs(c2Close - c2Open) < 1e-7
          ? uSeatOpen
          : solveNormalizedUForFraction(
              params.motionLaw,
              seatTargetFrac,
              params.customSplinePoints,
              c2Close
            );
      const valveOpenSpanFrac =
        (1 - uSeatOpen + closingDurationRatio * (1 - uSeatClose)) / (1 + closingDurationRatio);
      valveSeatDurCA = seat.seatDurationDegCA * Math.max(0.05, valveOpenSpanFrac);
    }
    return {
      seatDurationDegCA: valveSeatDurCA,
      seatDurationDegCam: valveSeatDurCA * 0.5,
      halfEventDegCam: valveSeatDurCA * 0.25,
      noseAccelDiff,
    };
  };
  const inSeat = solveSeatWithLaw(
    params.intakeDurationAtCheckDegCA,
    grossInValveLift,
    safeInCamLift,
    safeInLash
  );
  const exSeat = solveSeatWithLaw(
    params.exhaustDurationAtCheckDegCA,
    grossExValveLift,
    safeExCamLift,
    safeExLash
  );

  // Authoritative 4-stroke timing card derived strictly from valveTiming.snapshot
  // (0/720 = TDC Overlap, 180 = BDC Intake, 360 = TDC Combustion, 540 = BDC Power)
  const vtSnap = valveTiming.snapshot;
  const vtEvents = vtSnap.events;
  const trimCA = sanitizeFinite(params.lobeAngularTrimDegCam, 0, -45, 45) * 2;
  const iclDegCA =
    vtSnap.centerlines.available && vtSnap.centerlines.iclDegCA !== null
      ? vtSnap.centerlines.iclDegCA
      : baseIclDegCA + trimCA;
  const eclDegCA =
    vtSnap.centerlines.available && vtSnap.centerlines.eclDegCA !== null
      ? vtSnap.centerlines.eclDegCA
      : baseEclDegCA - trimCA;
  const resolvedLsaDegCam =
    vtSnap.centerlines.available && vtSnap.centerlines.lsaDegCam !== null
      ? vtSnap.centerlines.lsaDegCam
      : lsaDegCam;
  const lobeCenterAngleDegCA = resolvedLsaDegCam * 2;
  // Straight-up centerline equals LSA numerically in degCA because LCA_CA / 2 = LSA_degCam
  const camAdvanceDegCA = resolvedLsaDegCam - iclDegCA;

  const ivoAtCheckDegCA =
    vtEvents.ivo.available && vtEvents.ivo.relativeDegCA !== null
      ? vtEvents.ivo.relativeDegCA
      : params.intakeDurationAtCheckDegCA * 0.5 - iclDegCA; // deg BTDC
  const ivcAtCheckDegCA =
    vtEvents.ivc.available && vtEvents.ivc.relativeDegCA !== null
      ? vtEvents.ivc.relativeDegCA
      : params.intakeDurationAtCheckDegCA * 0.5 + iclDegCA - 180; // deg ABDC
  const evoAtCheckDegCA =
    vtEvents.evo.available && vtEvents.evo.relativeDegCA !== null
      ? vtEvents.evo.relativeDegCA
      : params.exhaustDurationAtCheckDegCA * 0.5 + eclDegCA - 180; // deg BBDC
  const evcAtCheckDegCA =
    vtEvents.evc.available && vtEvents.evc.relativeDegCA !== null
      ? vtEvents.evc.relativeDegCA
      : params.exhaustDurationAtCheckDegCA * 0.5 - eclDegCA; // deg ATDC
  const overlapAtCheckDegCA = vtSnap.overlap.available
    ? vtSnap.overlap.overlapDegCA
    : ivoAtCheckDegCA + evcAtCheckDegCA;

  const intakePeakValveLiftMm =
    vtSnap.intakePeakLiftMm > 0
      ? vtSnap.intakePeakLiftMm
      : safeInCamLift <= 1e-6
        ? 0
        : Math.max(0, grossInValveLift - safeInLash);
  const exhaustPeakValveLiftMm =
    vtSnap.exhaustPeakLiftMm > 0
      ? vtSnap.exhaustPeakLiftMm
      : safeExCamLift <= 1e-6
        ? 0
        : Math.max(0, grossExValveLift - safeExLash);

  const ivoSeatBTDC = inSeat.seatDurationDegCA * 0.5 - iclDegCA;
  const evcSeatATDC = exSeat.seatDurationDegCA * 0.5 - eclDegCA;
  const overlapSeatDegCA = ivoSeatBTDC + evcSeatATDC;

  // Dynamic Compression Ratio driven by curve-derived seat IVC (Heywood/Wallace fallback only if non-finite)
  const crankGeom = sanitizeCrankGeometryMm(params.strokeMm, params.conRodLengthMm);
  const ivcSeatABDC = inSeat.seatDurationDegCA * 0.5 + iclDegCA - 180;
  const ivcAfterTdcRad = (180 + Math.max(25, Math.min(125, ivcSeatABDC))) * DEG2RAD;
  const sFromTdc = computeSliderCrankDepthMm(
    ivcAfterTdcRad,
    crankGeom.strokeMm,
    crankGeom.conRodLengthMm,
    1.35
  );
  const sweptFracRemaining = Math.max(0.25, Math.min(1, sFromTdc / crankGeom.strokeMm));
  const fallbackDynamicCompressionRatio =
    1 + (Math.max(5, params.staticCompressionRatio) - 1) * sweptFracRemaining;
  const dynamicCompressionRatio = Number.isFinite(valveTiming.phaseComparison.adjustedDcr)
    ? valveTiming.phaseComparison.adjustedDcr
    : fallbackDynamicCompressionRatio;

  const timingCard: CamTimingCard = {
    lsaDegCam: resolvedLsaDegCam,
    lobeCenterAngleDegCA,
    iclDegCA,
    eclDegCA,
    camAdvanceDegCA,
    ivoAtCheckDegCA,
    ivcAtCheckDegCA,
    evoAtCheckDegCA,
    evcAtCheckDegCA,
    overlapAtCheckDegCA,
    intakeSeatDurationDegCA: inSeat.seatDurationDegCA,
    exhaustSeatDurationDegCA: exSeat.seatDurationDegCA,
    intakeSeatDurationDegCam: inSeat.seatDurationDegCam,
    exhaustSeatDurationDegCam: exSeat.seatDurationDegCam,
    overlapSeatDegCA,
    dynamicCompressionRatio,
    intakePeakValveLiftMm,
    exhaustPeakValveLiftMm,
    lobeCenterAngleDegCam: resolvedLsaDegCam,
  } as CamTimingCard;

  // Unified 4-stroke cycle convention (0/720 = TDC Overlap, 180 = BDC Intake, 360 = TDC Combustion, 540 = BDC Power):
  //   Intake centerline  = baseIclDegCA + trimCA
  //   Exhaust centerline = 720 - baseEclDegCA + trimCA
  const defaultValveInclDeg =
    params.fuelType === 'diesel_cetane51'
      ? 0
      : params.valvetrainArch === 'ohv'
        ? 15
        : params.valvetrainArch === 'dohc'
          ? 28
          : (params.intakeValvesPerCyl ?? 1) === 2
            ? 38
            : 52;
  const resolvedValveInclDeg = sanitizeFinite(
    params.valveIncludedAngleDeg,
    defaultValveInclDeg,
    0,
    62
  );
  const halfInclRad =
    resolvedValveInclDeg * (params.valvetrainArch === 'ohv' ? 1 : 0.5) * DEG2RAD;
  const cosValvePtv = Math.cos(halfInclRad);
  const nominalDeckClearanceMm = 1.0; // MLS head gasket + piston-to-deck squish clearance
  // Physical valve-seat recess inside combustion chamber (Heywood Ch. 2: flat diesel = 0.0 mm flush firedeck, wedge OHV = 0.6 mm, pentroof/hemi = 1.2 mm)
  const seatRecessMm =
    params.fuelType === 'diesel_cetane51' || resolvedValveInclDeg <= 0.5
      ? 0.0
      : params.valvetrainArch === 'ohv'
        ? 0.6
        : 1.2;

  let minIntakePtvRaw = Infinity;
  let minExhaustPtvRaw = Infinity;
  let minIntakePtvCrankDeg = 0;
  let minExhaustPtvCrankDeg = 0;
  const cycleSeries720: CamCyclePoint720[] = [];
  for (let ca = 0; ca <= 720; ca += 2) {
    const inLocalCamDeg = (ca - (baseIclDegCA + trimCA)) * 0.5;
    const exLocalCamDeg = (ca - (720 - baseEclDegCA + trimCA)) * 0.5;
    const inS = sampleCamProfileAtDegCam(intakeProfile, inLocalCamDeg);
    const exS = sampleCamProfileAtDegCam(exhaustProfile, exLocalCamDeg);
    const pistonDepthFromTdcMm = computeSliderCrankDepthMm(
      ca * DEG2RAD,
      crankGeom.strokeMm,
      crankGeom.conRodLengthMm,
      1.35
    );
    const intakePtvClearanceMm =
      pistonDepthFromTdcMm + nominalDeckClearanceMm + seatRecessMm - inS.valveLiftMm * cosValvePtv;
    const exhaustPtvClearanceMm =
      pistonDepthFromTdcMm + nominalDeckClearanceMm + seatRecessMm - exS.valveLiftMm * cosValvePtv;
    if (intakePtvClearanceMm < minIntakePtvRaw) {
      minIntakePtvRaw = intakePtvClearanceMm;
      minIntakePtvCrankDeg = ca;
    }
    if (exhaustPtvClearanceMm < minExhaustPtvRaw) {
      minExhaustPtvRaw = exhaustPtvClearanceMm;
      minExhaustPtvCrankDeg = ca;
    }
    cycleSeries720.push({
      crankAngleDeg: ca,
      camAngleDeg: ca * 0.5,
      intakeValveLiftMm: inS.valveLiftMm,
      exhaustValveLiftMm: exS.valveLiftMm,
      intakeCamLiftMm: inS.camLiftMm,
      exhaustCamLiftMm: exS.camLiftMm,
      intakeVelMmPerDeg: inS.camVelMmPerDeg,
      exhaustVelMmPerDeg: exS.camVelMmPerDeg,
      intakeAccelMs2: inS.valveAccelMs2,
      exhaustAccelMs2: exS.valveAccelMs2,
      intakeJerkMs3: inS.valveJerkMs3,
      exhaustJerkMs3: exS.valveJerkMs3,
      pistonDepthFromTdcMm: Number(pistonDepthFromTdcMm.toFixed(4)),
      intakePtvClearanceMm: Number(intakePtvClearanceMm.toFixed(4)),
      exhaustPtvClearanceMm: Number(exhaustPtvClearanceMm.toFixed(4)),
    });
  }

  // Dynamics & Tribology Summary
  let maxInVel = 0;
  let maxInValveVelMs = 0;
  let maxInAccelG = 0;
  let maxInNegAccelG = 0;
  let maxInJerk = 0;
  let maxExVel = 0;
  let maxExAccelG = 0;
  let maxPressureAngleDeg = 0;
  let minCamCurv = Infinity;
  let minPitchCurv = Infinity;
  let minFlatR = Infinity;
  let peakHertz = 0;
  let minSpringMargin = Infinity;
  let maxVelErrPct = 0;
  let undercutDetected = false;
  let curtainIntegralMmDeg = 0;
  let openAngleSpan = 0;

  const safeBaseDiaMm = sanitizeFinite(params.baseCircleDiameterMm, 30, 12, 80);
  const safeInValveDiaMm = sanitizeFinite(params.intakeValveDiaMm, 30, 5, 100);
  const safeBoreMm = sanitizeFinite(params.boreMm, 80, 20, 300);
  const safeStrokeMm = crankGeom.strokeMm;
  const safeDesignRpm = sanitizeFinite(params.designRpm, 6000, 600, 25000);
  const safeLobeWidthMm = Math.max(5, sanitizeFinite(params.lobeWidthMm, 12, 4, 40));
  const safeLobeSpacingMm = Math.max(6, sanitizeFinite(params.lobeSpacingMm, 18, 6, 80));

  let maxAbsVth = 0;
  let noseCamLiftMm = -1;
  let noseAccelMmPerRad2 = 0;
  let noseInertiaForceN = 0;

  for (const s of intakeProfile) {
    maxInVel = Math.max(maxInVel, Math.abs(s.camVelMmPerDeg));
    maxInValveVelMs = Math.max(maxInValveVelMs, Math.abs(s.valveVelMs));
    maxInAccelG = Math.max(maxInAccelG, s.valveAccelG);
    maxInNegAccelG = Math.max(maxInNegAccelG, -s.valveAccelG);
    maxInJerk = Math.max(maxInJerk, Math.abs(s.valveJerkMs3));
    maxPressureAngleDeg = Math.max(maxPressureAngleDeg, Math.abs(s.pressureAngleDeg));
    maxAbsVth = Math.max(maxAbsVth, Math.abs(s.camVelMmPerRad));
    if (s.camLiftMm > noseCamLiftMm) {
      noseCamLiftMm = s.camLiftMm;
      noseAccelMmPerRad2 = s.camAccelMmPerRad2;
      noseInertiaForceN = s.inertiaForceN;
    }
    if (s.camLiftMm > 0.05) {
      minCamCurv = Math.min(minCamCurv, s.camCurvatureRadiusMm);
      if (s.pitchCurvatureRadiusMm > 0) {
        minPitchCurv = Math.min(minPitchCurv, s.pitchCurvatureRadiusMm);
      }
      if (s.camCurvatureRadiusMm <= 0) undercutDetected = true;
    }
    if (s.valveLiftMm > 0.01) {
      curtainIntegralMmDeg += s.valveLiftMm * 2; // degCA weight
      openAngleSpan += 2;
    }
    const rBase = safeBaseDiaMm * 0.5;
    minFlatR = Math.min(minFlatR, rBase + s.camLiftMm + s.camAccelMmPerRad2);
    peakHertz = Math.max(peakHertz, s.hertzStressMPa);
    if (s.valveLiftMm > 0.05) {
      minSpringMargin = Math.min(minSpringMargin, s.springForceN + s.inertiaForceN);
    }
    if (Math.abs(s.camVelMmPerRad) > 1.0) {
      const err =
        (Math.abs(s.camVelMmPerRad - s.numVelMmPerRad) / Math.abs(s.camVelMmPerRad)) * 100;
      maxVelErrPct = Math.max(maxVelErrPct, err);
    }
  }

  for (const s of exhaustProfile) {
    maxExVel = Math.max(maxExVel, Math.abs(s.camVelMmPerDeg));
    maxExAccelG = Math.max(maxExAccelG, Math.abs(s.valveAccelG));
    maxPressureAngleDeg = Math.max(maxPressureAngleDeg, Math.abs(s.pressureAngleDeg));
    maxAbsVth = Math.max(maxAbsVth, Math.abs(s.camVelMmPerRad));
    const rBase = safeBaseDiaMm * 0.5;
    minFlatR = Math.min(minFlatR, rBase + s.camLiftMm + s.camAccelMmPerRad2);
    peakHertz = Math.max(peakHertz, s.hertzStressMPa);
    if (s.valveLiftMm > 0.05) {
      minSpringMargin = Math.min(minSpringMargin, s.springForceN + s.inertiaForceN);
    }
    if (s.camLiftMm > 0.05) {
      minCamCurv = Math.min(minCamCurv, s.camCurvatureRadiusMm);
      if (s.pitchCurvatureRadiusMm > 0) {
        minPitchCurv = Math.min(minPitchCurv, s.pitchCurvatureRadiusMm);
      }
      if (s.camCurvatureRadiusMm <= 0) undercutDetected = true;
    }
  }

  // Solve point-by-point quasi-static Valve Float RPM across BOTH intake and exhaust nose deceleration regions (Blair SAE R-186)
  const safeSeatForceN = Math.max(10, sanitizeFinite(params.springSeatForceN, 250, 10, 4000));
  const safeSpringRate = Math.max(1, sanitizeFinite(params.springRateNPerMm, 35, 1, 400));
  if (!Number.isFinite(minCamCurv)) minCamCurv = safeBaseDiaMm * 0.5;
  if (!Number.isFinite(minPitchCurv)) minPitchCurv = safeBaseDiaMm * 0.5;
  if (!Number.isFinite(minSpringMargin)) minSpringMargin = safeSeatForceN;

  const peakSpringForceN = safeSeatForceN + safeSpringRate * Math.max(intakePeakValveLiftMm, exhaustPeakValveLiftMm);
  const massKg = Math.max(0.02, sanitizeFinite(params.effectiveValvetrainMassG, 80, 10, 500) / 1000);
  const dynamicRetentionFactor = 0.85; // spring surge wave & valvetrain compliance margin
  let minOmegaCamFloat = Infinity;
  for (const prof of [intakeProfile, exhaustProfile]) {
    for (const s of prof) {
      if (s.valveLiftMm > 0.05 && s.camAccelMmPerRad2 < -1e-4) {
        const negARadRatio = -(s.camAccelMmPerRad2 * ratio) / 1000;
        const localSpringForceN = safeSeatForceN + safeSpringRate * s.valveLiftMm;
        const omegaCandidate = Math.sqrt(
          Math.max(100, (dynamicRetentionFactor * localSpringForceN) / (massKg * negARadRatio))
        );
        if (omegaCandidate < minOmegaCamFloat) {
          minOmegaCamFloat = omegaCandidate;
        }
      }
    }
  }
  if (!Number.isFinite(minOmegaCamFloat)) {
    minOmegaCamFloat = Math.sqrt(Math.max(100, peakSpringForceN / (massKg * 1e-4)));
  }
  const predictedValveFloatRpm = Math.min(25000, Math.round((minOmegaCamFloat * 60 * 2) / (2 * Math.PI)));
  const quasiStaticFloatRpm = predictedValveFloatRpm;
  const floatModelType = 'quasi_static_force_balance' as const;
  const floatModelAssumptions = [
    'Rigid valvetrain linkage and cam-follower path (no structural compliance or pushrod flex)',
    'Quasi-static spring-vs-inertia force balance across nose deceleration with 0.85 retention factor',
    'Does not integrate transient unilateral contact-loss, squeeze-film damping, or post-separation bounce ODEs',
  ];

  // Physical helical spring installed/open/solid clearance (evaluated only when physical heights exist)
  const springGeomAnalysis = computeSpringGeometryAnalysis(
    params,
    Math.max(intakePeakValveLiftMm, exhaustPeakValveLiftMm)
  );

  // Helical Steel Valve Spring First Longitudinal Surge Frequency (Shigley Eq. 10-37: f_n = 0.5 * sqrt(k / m_active))
  const hasWireGeometry =
    typeof params.springWireDiameterMm === 'number' &&
    Number.isFinite(params.springWireDiameterMm) &&
    params.springWireDiameterMm > 0 &&
    typeof params.springMeanCoilDiaMm === 'number' &&
    Number.isFinite(params.springMeanCoilDiaMm) &&
    params.springMeanCoilDiaMm > 0 &&
    typeof params.springActiveCoils === 'number' &&
    Number.isFinite(params.springActiveCoils) &&
    params.springActiveCoils > 0;
  const springSurgeMassSource: 'wire_geometry' | 'empirical_estimate' = hasWireGeometry
    ? 'wire_geometry'
    : 'empirical_estimate';
  const springActiveMassKg = hasWireGeometry
    ? Math.max(
        0.002,
        ((Math.PI * Math.PI) / 4) *
          params.springWireDiameterMm! *
          params.springWireDiameterMm! *
          params.springMeanCoilDiaMm! *
          params.springActiveCoils! *
          7850 *
          1e-9
      )
    : Math.max(
        0.0075,
        Math.min(
          0.095,
          (0.0155 * safeInValveDiaMm * safeInValveDiaMm + 0.022 * safeSeatForceN) / 1000
        )
      );
  const springSurgeNaturalHz = Math.round(
    0.5 * Math.sqrt((safeSpringRate * 1000) / springActiveMassKg)
  );
  const camFundHz = Math.max(5, (safeDesignRpm * 0.5) / 60);
  const springSurgeHarmonicOrder = Number((springSurgeNaturalHz / camFundHz).toFixed(1));

  // Dowson (1968) / Taylor (1993) minimum isothermal EHL oil film thickness (um) at cam nose
  const isFlat =
    params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet';
  const oil = CAM_OIL_VISCOSITY_PA_S_AT_100C[params.oilGrade] ?? CAM_OIL_VISCOSITY_PA_S_AT_100C['10w40'];
  const rBase = safeBaseDiaMm * 0.5;
  const omegaCam = (2 * Math.PI * safeDesignRpm * 0.5) / 60;
  const rhoNoseMm = Math.max(0.5, Math.abs(minCamCurvatureRadiusOrFallback(minCamCurv)));
  const uEntrainMs = isFlat
    ? Math.max(
        0.25,
        (0.5 * omegaCam * Math.max(2, rBase + safeInCamLift + 2 * noseAccelMmPerRad2)) / 1000
      )
    : Math.max(0.5, (omegaCam * rhoNoseMm) / 1000);
  const mat = CAM_MATERIALS[params.camMaterialId] ?? CAM_MATERIALS.sae_4140_nitrided;
  const noseContactN = Math.max(100, (peakSpringForceN + noseInertiaForceN) * ratio);
  const loadPerUnitM = noseContactN / (safeLobeWidthMm / 1000);
  // Dowson-Higginson reduced plane-strain modulus E' = E / (1 - nu^2) for identical steel/iron contacting solids
  const eStarPa = (mat.elasticModulusGPa * 1e9) / (1 - mat.poissonRatio * mat.poissonRatio);
  const rRollerEhlMm =
    params.followerType === 'finger_follower'
      ? Math.max(5, sanitizeFinite(params.rollerRadiusMm, 7.5, 4, 18) * 0.92)
      : Math.max(4, sanitizeFinite(params.rollerRadiusMm, 8, 4, 18));
  const rEqMmForEhl = isFlat
    ? rhoNoseMm
    : (rhoNoseMm * rRollerEhlMm) / (rhoNoseMm + rRollerEhlMm);
  const rEqM = Math.max(0.0005, rEqMmForEhl / 1000);
  const alphaInvPa = oil.pressureViscCoeffInvGPa * 1e-9;
  const gStar = alphaInvPa * eStarPa;
  const uStar = (oil.dynViscPaS * uEntrainMs) / (eStarPa * rEqM);
  const wStar = loadPerUnitM / (eStarPa * rEqM);
  const hM =
    2.65 *
    rEqM *
    Math.pow(Math.max(1e-12, uStar), 0.7) *
    Math.pow(Math.max(1, gStar), 0.54) *
    Math.pow(Math.max(1e-9, wStar), -0.13);
  const ehlFilmThicknessUm = Number(Math.max(0.05, Math.min(5.0, hM * 1e6)).toFixed(3));
  const zddpRequiredPpm = isFlat ? 1200 : 800;

  // Gas-dynamic Taylor Inlet Mach Index Z & Blair Specific Time-Area
  const boreM = safeBoreMm / 1000;
  const strokeM = safeStrokeMm / 1000;
  const meanPistonSpeedMs = (2 * strokeM * safeDesignRpm) / 60;
  const valvesInPerCyl = params.intakeValvesPerCyl ?? (params.valvetrainArch === 'dohc' ? 2 : 1);
  const intakeMeanLiftMm = openAngleSpan > 0 ? curtainIntegralMmDeg / openAngleSpan : intakePeakValveLiftMm * 0.52;
  const intakeMeanCurtainAreaMm2 =
    valvesInPerCyl * Math.PI * safeInValveDiaMm * intakeMeanLiftMm;
  const pistonAreaMm2 = Math.PI * Math.pow(safeBoreMm * 0.5, 2);
  const cSoundMs = 352; // ~310 K intake charge speed of sound
  const taylorMachIndex = Number(
    ((meanPistonSpeedMs * pistonAreaMm2) / (Math.max(40, intakeMeanCurtainAreaMm2) * cSoundMs * 0.78)).toFixed(3)
  );
  const cylDispCc = (Math.PI * boreM * boreM * strokeM * 0.25) * 1e6;
  const specificTimeAreaDegMm = Number(((curtainIntegralMmDeg * valvesInPerCyl * Math.PI * safeInValveDiaMm) / Math.max(50, cylDispCc)).toFixed(1));

  // Empirical street/drag torque peak & powerband estimator from Duration, LSA & Curtain Flow
  const durFactor = sanitizeFinite(params.intakeDurationAtCheckDegCA, 220, 60, 395);
  const estimatedPowerbandMinRpm = Math.max(
    1200,
    Math.round(((durFactor - 180) * 42 + (116 - lsaDegCam) * 110) / 100) * 100
  );
  const estimatedPowerbandMaxRpm = Math.max(
    estimatedPowerbandMinRpm + 2200,
    Math.round((estimatedPowerbandMinRpm + 2400 + (durFactor - 200) * 28) / 100) * 100
  );

  // Max cam velocity dictates flat tappet minimum face radius to avoid edge-riding: R_face > max(|v_th|) + 2.0 mm
  const requiredTappetFaceDiaMm = Number((2 * maxAbsVth + 4.0).toFixed(1));

  // Camshaft Torsional Stiffness & Hollow Gun-Drilled Bore Analysis (Shigley Ch. 3 / Norton Eq. 11.12)
  const outerD = Math.max(12, sanitizeFinite(params.shaftDiameterMm, 22, 10, 80));
  const coreBore = Math.max(0, Math.min(outerD - 2.0, sanitizeFinite(params.shaftCoreBoreMm, 0, 0, 75)));
  const shaftWallThicknessMm = Number(((outerD - coreBore) * 0.5).toFixed(2));
  const shaftPolarMomentMm4 = Number(
    ((Math.PI / 32) * (Math.pow(outerD, 4) - Math.pow(coreBore, 4))).toFixed(0)
  );
  const shearModulusMPa =
    params.camMaterialId === 'sae_4140_nitrided' ||
    params.camMaterialId === 'billet_8620_carburized'
      ? 79300
      : 64000;
  let peakCamTorqueNm = 0;
  for (const s of intakeProfile) {
    peakCamTorqueNm = Math.max(
      peakCamTorqueNm,
      Math.abs(s.contactForceN * Math.cos(s.pressureAngleDeg * DEG2RAD) * s.camVelMmPerRad * 0.001)
    );
  }
  for (const s of exhaustProfile) {
    peakCamTorqueNm = Math.max(
      peakCamTorqueNm,
      Math.abs(s.contactForceN * Math.cos(s.pressureAngleDeg * DEG2RAD) * s.camVelMmPerRad * 0.001)
    );
  }
  peakCamTorqueNm = Number(peakCamTorqueNm.toFixed(2));
  const safeCylCount = sanitizeFinite(params.cylinderCount, 4, 1, 24);
  const perBankCyls =
    params.engineConfig === 'single_1' || String(params.engineConfig).startsWith('inline')
      ? safeCylCount
      : Math.max(1, Math.ceil(safeCylCount / 2));
  const activeSpanMm = Math.max(
    75,
    perBankCyls * Math.max(safeBoreMm * 1.15, safeLobeSpacingMm * 3.0)
  );
  const twistRad =
    (peakCamTorqueNm * 1000 * activeSpanMm) /
    Math.max(1e6, shearModulusMPa * Math.max(500, shaftPolarMomentMm4));
  const shaftTwistDeg = Number((twistRad * RAD2DEG).toFixed(3));
  const hollowWeightSavingsPct = Number((((coreBore * coreBore) / (outerD * outerD)) * 100).toFixed(1));

  const minIntakePtvMm = Number(
    (Number.isFinite(minIntakePtvRaw) ? minIntakePtvRaw : nominalDeckClearanceMm).toFixed(2)
  );
  const minExhaustPtvMm = Number(
    (Number.isFinite(minExhaustPtvRaw) ? minExhaustPtvRaw : nominalDeckClearanceMm).toFixed(2)
  );
  const requiredIntakePocketMm = Number(Math.max(0, 1.5 - minIntakePtvMm).toFixed(2));
  const requiredExhaustPocketMm = Number(Math.max(0, 2.0 - minExhaustPtvMm).toFixed(2));

  const dynamics: CamDynamicsSummary = {
    maxIntakeVelMmPerDeg: Number(maxInVel.toFixed(4)),
    maxIntakeValveVelMs: Number(maxInValveVelMs.toFixed(2)),
    maxIntakeValveAccelG: Number(maxInAccelG.toFixed(1)),
    maxIntakeNegAccelG: Number(maxInNegAccelG.toFixed(1)),
    maxIntakeJerkMs3: Number(maxInJerk.toFixed(0)),
    maxExhaustVelMmPerDeg: Number(maxExVel.toFixed(4)),
    maxExhaustValveAccelG: Number(maxExAccelG.toFixed(1)),
    maxPressureAngleDeg: Number(maxPressureAngleDeg.toFixed(2)),
    minCamCurvatureRadiusMm: Number(minCamCurv.toFixed(2)),
    minPitchCurvatureRadiusMm: Number(minPitchCurv.toFixed(2)),
    minFlatTappetRadiusMm: Number(minFlatR.toFixed(2)),
    requiredTappetFaceDiaMm,
    peakHertzStressMPa: Number(peakHertz.toFixed(0)),
    allowableHertzStressMPa: mat.allowableHertzMPa,
    contactStressRatio: Number((peakHertz / mat.allowableHertzMPa).toFixed(2)),
    predictedValveFloatRpm,
    quasiStaticFloatRpm,
    floatModelType,
    floatModelAssumptions,
    springSurgeNaturalHz,
    springSurgeHarmonicOrder,
    springSurgeMassSource,
    springGeometryStatus: springGeomAnalysis.springGeometryStatus,
    springOpenHeightMm: springGeomAnalysis.springOpenHeightMm,
    springCoilBindClearanceMm: springGeomAnalysis.springCoilBindClearanceMm,
    springPreloadCompressionMm: springGeomAnalysis.springPreloadCompressionMm,
    minSpringForceMarginN: Number(minSpringMargin.toFixed(1)),
    ehlFilmThicknessUm,
    zddpRequiredPpm,
    taylorMachIndex,
    intakeMeanCurtainAreaMm2: Number(intakeMeanCurtainAreaMm2.toFixed(1)),
    specificTimeAreaDegMm,
    estimatedPowerbandMinRpm,
    estimatedPowerbandMaxRpm,
    hasAccelerationDiscontinuity:
      params.motionLaw === 'shm' ||
      (params.motionLaw === 'automotive_poly' &&
        Math.max(inSeat.noseAccelDiff, exSeat.noseAccelDiff) > 0.25) ||
      (params.motionLaw === 'custom_spline' &&
        Math.max(
          Math.abs(evaluateNormalizedMotion('custom_spline', 0, params.customSplinePoints).ypp),
          Math.abs(evaluateNormalizedMotion('custom_spline', 1, params.customSplinePoints).ypp)
        ) > 0.5),
    maxDiffVelErrorPct: Number(maxVelErrPct.toFixed(3)),
    undercutDetected,
    peakCamTorqueNm,
    shaftPolarMomentMm4,
    shaftTwistDeg,
    shaftWallThicknessMm,
    hollowWeightSavingsPct,
    minIntakePtvMm,
    minExhaustPtvMm,
    minIntakePtvCrankDeg,
    minExhaustPtvCrankDeg,
    requiredIntakePocketMm,
    requiredExhaustPocketMm,
  };

  const dangers = buildCamDangerReport(
    params,
    timingCard,
    dynamics,
    mat.allowableHertzMPa,
    isFlat,
    inputValidation,
    vtSnap.overlap.available ? vtSnap.overlap.overlapDegCA : null
  );

  return {
    timingCard,
    intakeProfile,
    exhaustProfile,
    cycleSeries720,
    dynamics,
    dangers,
    valveTiming,
    inputValidation,
  };
}

function buildCamDangerReport(
  params: CamshaftDesignParams,
  tc: CamTimingCard,
  d: CamDynamicsSummary,
  allowableHertzMPa: number,
  isFlat: boolean,
  inputValidation?: CamshaftInputValidationResult,
  canonicalOverlapDegCA?: number | null
): CamDangerReport {
  const flags: CamDangerItem[] = [];
  const isOscillating =
    params.followerType === 'finger_follower' || params.followerType === 'rocker_arm';
  const phiWarnDeg = isOscillating ? 34 : 28;
  const phiOptLimitDeg = isOscillating ? 35.0 : 30.0;
  const phiDangerDeg = isOscillating ? 38.0 : 33.0;

  if (inputValidation && !inputValidation.valid) {
    flags.push({
      id: 'invalid_input',
      severity: 'danger',
      title: 'Invalid Engineering Input Parameters',
      measuredText: `${inputValidation.issues.length} issue(s)`,
      limitText: 'Finite physical parameters & valid enums required',
      formulaRef: 'CraftLab Input Validation & Physical Bound Checker',
      remedy: inputValidation.issues.map((i) => i.message).slice(0, 3).join(' | '),
    });
  }

  if (d.undercutDetected) {
    flags.push({
      id: 'undercut',
      severity: 'danger',
      title: 'Concave Undercut / Cusp Failure',
      measuredText: `rho_min = ${d.minCamCurvatureRadiusMm.toFixed(2)} mm`,
      limitText: isFlat ? '>= 3.0 mm' : `rho_pitch > ${params.rollerRadiusMm} mm`,
      formulaRef: 'Norton Eq. 8.27/8.35 Conjugate Curvature Envelope',
      remedy: 'Increase Base Circle Diameter, lengthen duration, or reduce nose lift/acceleration.',
    });
  }

  if (d.predictedValveFloatRpm < params.designRpm) {
    flags.push({
      id: 'valve_float',
      severity: 'danger',
      title: 'High-RPM Valve Float / Lofting',
      measuredText: `Float @ ${d.predictedValveFloatRpm} RPM (< ${params.designRpm} RPM)`,
      limitText: `>= ${Math.round(params.designRpm * 1.1)} RPM`,
      formulaRef: 'Blair Ch. 8 Nose Deceleration vs Spring Control',
      remedy: 'Increase Spring Seat Force / Rate, lighten valvetrain mass, or soften nose deceleration.',
    });
  } else if (d.predictedValveFloatRpm < params.designRpm * 1.08) {
    flags.push({
      id: 'valve_float',
      severity: 'warning',
      title: 'Tight Valve Float Safety Margin',
      measuredText: `Float @ ${d.predictedValveFloatRpm} RPM`,
      limitText: `>= ${Math.round(params.designRpm * 1.1)} RPM`,
      formulaRef: 'Blair Ch. 8 Spring Control Margin',
      remedy: 'Raise spring seat pressure by ~15% for missed-shift over-rev protection.',
    });
  }

  if (d.peakHertzStressMPa > allowableHertzMPa * 1.12) {
    flags.push({
      id: 'hertz_scuffing',
      severity: 'danger',
      title: 'Hertzian Contact Pitting & Scuffing',
      measuredText: `${d.peakHertzStressMPa} MPa`,
      limitText: `<= ${allowableHertzMPa} MPa`,
      formulaRef: 'Shigley Hertzian Line Contact Formula',
      remedy: 'Widen cam lobe, upgrade cam alloy (4140/8620), or enlarge nose radius / base circle.',
    });
  } else if (d.peakHertzStressMPa > allowableHertzMPa) {
    flags.push({
      id: 'hertz_scuffing',
      severity: 'warning',
      title: 'Elevated Contact Surface Stress',
      measuredText: `${d.peakHertzStressMPa} MPa`,
      limitText: `<= ${allowableHertzMPa} MPa`,
      formulaRef: 'Shigley Line Contact Fatigue Limit',
      remedy: 'Monitor nose wear or increase lobe width by 1-2 mm.',
    });
  }

  if (!isFlat && d.maxPressureAngleDeg > phiDangerDeg) {
    flags.push({
      id: 'pressure_angle',
      severity: 'danger',
      title: isOscillating ? 'Excessive Oscillating Follower Pressure Angle' : 'Excessive Side-Thrust Pressure Angle',
      measuredText: `phi = ${d.maxPressureAngleDeg.toFixed(1)} deg`,
      limitText: `<= ${phiOptLimitDeg.toFixed(1)} deg`,
      formulaRef: isOscillating
        ? 'Norton / Rothbart Oscillating Pivot Reaction Limit'
        : 'Norton Follower Guide Side-Load Limit',
      remedy: 'Enlarge Base Circle Diameter, adjust pivot arm geometry, or decrease ramp velocity.',
    });
  } else if (!isFlat && d.maxPressureAngleDeg > phiWarnDeg) {
    flags.push({
      id: 'pressure_angle',
      severity: 'warning',
      title: 'High Flank Pressure Angle',
      measuredText: `phi = ${d.maxPressureAngleDeg.toFixed(1)} deg`,
      limitText: `<= ${phiOptLimitDeg.toFixed(1)} deg`,
      formulaRef: 'Norton Flank Geometry Guideline',
      remedy: 'Slightly expand base circle for reduced guide/pivot load.',
    });
  }

  const evaluatedBindClearance =
    d.springGeometryStatus === 'Evaluated' ? d.springCoilBindClearanceMm : null;
  if (evaluatedBindClearance !== null && evaluatedBindClearance < 1.0) {
    flags.push({
      id: 'coil_bind',
      severity: 'danger',
      title:
        evaluatedBindClearance <= 0
          ? 'Solid Valve Spring Coil Bind'
          : 'Valve Spring Coil Bind Hazard',
      measuredText: `${evaluatedBindClearance.toFixed(2)} mm clearance`,
      limitText: '>= 1.50 mm',
      formulaRef: 'Spring Solid Height & Surge Margin Standard',
      remedy:
        'Increase installed spring height, switch to higher-travel spring/retainer, or reduce valve lift.',
    });
  } else if (evaluatedBindClearance !== null && evaluatedBindClearance < 1.5) {
    flags.push({
      id: 'coil_bind',
      severity: 'warning',
      title: 'Marginal Coil Bind Clearance',
      measuredText: `${evaluatedBindClearance.toFixed(2)} mm`,
      limitText: '>= 1.50 mm',
      formulaRef: 'Coil Surge Impact Margin',
      remedy: 'Verify retainer-to-seal and coil-to-coil clearance at full valve lift.',
    });
  }

  if (d.shaftTwistDeg > 0.65) {
    flags.push({
      id: 'torsional_twist',
      severity: 'danger',
      title: 'Excessive Camshaft Torsional Wind-Up',
      measuredText: `${d.shaftTwistDeg.toFixed(3)} deg`,
      limitText: '<= 0.350 deg',
      formulaRef: 'Shigley Eq. 3-37 Hollow Shaft Torsion',
      remedy: 'Increase Shaft Outer Diameter or reduce Hollow Core Bore diameter.',
    });
  } else if (d.shaftTwistDeg > 0.35) {
    flags.push({
      id: 'torsional_twist',
      severity: 'warning',
      title: 'Noticeable Shaft Torsional Deflection',
      measuredText: `${d.shaftTwistDeg.toFixed(3)} deg`,
      limitText: '<= 0.350 deg',
      formulaRef: 'Torsional Timing Phase Lag Across Rear Cylinders',
      remedy: 'Increase shaft OD by 1-2 mm for tighter rear-cylinder phase accuracy.',
    });
  }

  const coreBore = Math.max(0, params.shaftCoreBoreMm ?? 0);
  if (coreBore > 0.5 && d.shaftWallThicknessMm < 2.2) {
    flags.push({
      id: 'shaft_wall_thin',
      severity: 'danger',
      title: 'Thin Camshaft Core Wall Fracture Risk',
      measuredText: `${d.shaftWallThicknessMm.toFixed(2)} mm wall`,
      limitText: '>= 3.20 mm',
      formulaRef: 'Hollow Core Bending & Shear Stress Margin',
      remedy: 'Reduce Hollow Core Bore or increase Shaft Core Diameter.',
    });
  } else if (coreBore > 0.5 && d.shaftWallThicknessMm < 3.2) {
    flags.push({
      id: 'shaft_wall_thin',
      severity: 'warning',
      title: 'Reduced Hollow Shaft Wall Thickness',
      measuredText: `${d.shaftWallThicknessMm.toFixed(2)} mm wall`,
      limitText: '>= 3.20 mm',
      formulaRef: 'Cam Core Mechanical Margin',
      remedy: 'Confirm cross-drilled oil hole chamfer stress concentration factor.',
    });
  }

  if (d.ehlFilmThicknessUm < 0.08 || (isFlat && params.zddpPpm < 1000)) {
    flags.push({
      id: 'ehl_starvation',
      severity: 'warning',
      title: 'Boundary Lubrication / ZDDP Starvation',
      measuredText: `${d.ehlFilmThicknessUm} um | ZDDP ${params.zddpPpm} ppm`,
      limitText: `>= 0.12 um | ZDDP >= ${d.zddpRequiredPpm} ppm`,
      formulaRef: 'Dowson-Higginson Isothermal EHL + ZDDP Film',
      remedy: 'Use higher-viscosity racing oil (10W-40/15W-50) or Zn/P anti-wear package.',
    });
  }

  const activeOverlapDegCA = canonicalOverlapDegCA ?? tc.overlapAtCheckDegCA;
  const ptvHazard = d.minIntakePtvMm < 1.5 || d.minExhaustPtvMm < 2.0;
  if (ptvHazard || activeOverlapDegCA > 65 || tc.intakePeakValveLiftMm > params.boreMm * 0.24) {
    const pocketSuffix =
      d.requiredIntakePocketMm > 0 || d.requiredExhaustPocketMm > 0
        ? ` | Pocket >= In ${d.requiredIntakePocketMm.toFixed(1)} / Ex ${d.requiredExhaustPocketMm.toFixed(1)} mm`
        : '';
    flags.push({
      id: 'ptv_overlap_risk',
      severity: 'warning',
      title: 'Piston-to-Valve Overlap Clearance Check',
      measuredText: `PTV In ${d.minIntakePtvMm.toFixed(2)} / Ex ${d.minExhaustPtvMm.toFixed(2)} mm | OVL ${activeOverlapDegCA.toFixed(1)} CA${pocketSuffix}`,
      limitText: 'Clay check >= 1.5 mm In / 2.0 mm Ex',
      formulaRef: 'Heywood TDC Overlap Valve Pocket Guideline',
      remedy:
        d.minIntakePtvMm <= 0 || d.minExhaustPtvMm <= 0
          ? `Negative flat-top PTV clearance requires flycut piston valve reliefs (In ${d.requiredIntakePocketMm.toFixed(1)} mm / Ex ${d.requiredExhaustPocketMm.toFixed(1)} mm) & clay check before cranking.`
          : 'Cut piston valve reliefs (coak piston) & clay-check before firing.',
    });
  }

  const dangerCount = flags.filter((f) => f.severity === 'danger').length;
  const warningCount = flags.filter((f) => f.severity === 'warning').length;
  const severity = dangerCount > 0 ? 'danger' : warningCount > 0 ? 'warning' : 'safe';

  return {
    severity,
    dangerCount,
    warningCount,
    hasValveFloat: d.predictedValveFloatRpm < params.designRpm,
    hasUndercut: d.undercutDetected,
    hasHertzDanger: d.peakHertzStressMPa > allowableHertzMPa * 1.12,
    hasCoilBind: evaluatedBindClearance !== null && evaluatedBindClearance < 1.0,
    hasPressureAngleDanger: !isFlat && d.maxPressureAngleDeg > phiDangerDeg,
    flags,
  };
}

/**
 * Compare custom modified profile against baseline OEM blank (papas/regrind vs weld-up analysis).
 */
export function computeOemRegrindReport(
  customAnalysis: CamshaftAnalysisResult,
  baselineAnalysis: CamshaftAnalysisResult
): CamRegrindReport {
  const samples: CamRegrindSample[] = [];
  let maxGrindRemovalMm = 0;
  let maxWeldUpNeededMm = 0;

  for (let i = 0; i < customAnalysis.intakeProfile.length; i += 2) {
    const s = customAnalysis.intakeProfile[i];
    const b = baselineAnalysis.intakeProfile[i] ?? s;
    const customRadiusMm = Number(Math.hypot(s.camXMm, s.camYMm).toFixed(3));
    const oemRadiusMm = Number(Math.hypot(b.camXMm, b.camYMm).toFixed(3));
    const deltaRadiusMm = Number((customRadiusMm - oemRadiusMm).toFixed(3));
    if (deltaRadiusMm < 0) {
      maxGrindRemovalMm = Math.max(maxGrindRemovalMm, Math.abs(deltaRadiusMm));
    } else if (deltaRadiusMm > 0) {
      maxWeldUpNeededMm = Math.max(maxWeldUpNeededMm, deltaRadiusMm);
    }
    const status: CamRegrindSample['status'] =
      s.camCurvatureRadiusMm <= 0 || Math.abs(s.pressureAngleDeg) > 33
        ? 'danger'
        : deltaRadiusMm > 0.025
          ? 'weld_needed'
          : 'grind';
    samples.push({
      camAngleDeg: s.camAngleDeg,
      crankAngleDeg: s.crankAngleDeg,
      customRadiusMm,
      oemRadiusMm,
      deltaRadiusMm,
      camLiftMm: Number(s.camLiftMm.toFixed(3)),
      curvatureRadiusMm: Number(s.camCurvatureRadiusMm.toFixed(2)),
      pressureAngleDeg: Number(s.pressureAngleDeg.toFixed(1)),
      status,
    });
  }

  const canRegrindWithoutWeld = maxWeldUpNeededMm <= 0.025;
  const recommendedBaseCircleDropMm = canRegrindWithoutWeld
    ? 0
    : Number((maxWeldUpNeededMm * 2 + 0.1).toFixed(2));

  return {
    canRegrindWithoutWeld,
    maxGrindRemovalMm: Number(maxGrindRemovalMm.toFixed(3)),
    maxWeldUpNeededMm: Number(maxWeldUpNeededMm.toFixed(3)),
    recommendedBaseCircleDropMm,
    samples,
  };
}

/**
 * Evaluate exact 4-stroke piston phase & live intake/exhaust lift at a given crankshaft degree (0..720 degCA).
 * Delegates directly to evaluateValveLiftAtCrankAngle under unified convention (0/720 = TDC Overlap).
 */
export function getFourStrokePhaseAtCrankDeg(
  crankDeg: number,
  analysis: CamshaftAnalysisResult,
  lobeAngularTrimDegCam?: number
): {
  crankDegNormalized: number;
  camDegNormalized: number;
  phaseName: 'POWER' | 'EXHAUST' | 'INTAKE' | 'COMPRESSION';
  isOverlap: boolean;
  intakeValveLiftMm: number;
  exhaustValveLiftMm: number;
  intakeCamLiftMm: number;
  exhaustCamLiftMm: number;
  activeContactForceN: number;
  isValveFloatingNow: boolean;
} {
  const safeTrimCam = sanitizeFinite(
    lobeAngularTrimDegCam ?? analysis.valveTiming?.phaseComparison.phaseShiftDegCam,
    0,
    -45,
    45
  );
  const phaseShiftCA = analysis.valveTiming?.phaseComparison.phaseShiftDegCA ?? 0;
  const baseIclDegCA =
    analysis.valveTiming?.phaseComparison.baseline.centerlines.iclDegCA ??
    analysis.timingCard.iclDegCA - phaseShiftCA;
  const baseEclDegCA =
    analysis.valveTiming?.phaseComparison.baseline.centerlines.eclDegCA ??
    analysis.timingCard.eclDegCA + phaseShiftCA;
  const activeThresholdMm = analysis.valveTiming?.thresholdMm;
  const inspection = evaluateValveLiftAtCrankAngle(
    crankDeg,
    analysis.intakeProfile,
    analysis.exhaustProfile,
    baseIclDegCA,
    baseEclDegCA,
    safeTrimCam,
    activeThresholdMm
  );

  const ca = Number.isFinite(inspection.crankAngleDeg) ? inspection.crankAngleDeg : 0;
  const camDeg = Number.isFinite(inspection.camAngleDeg) ? inspection.camAngleDeg : 0;
  const phaseName = inspection.stroke.toUpperCase() as
    | 'INTAKE'
    | 'COMPRESSION'
    | 'POWER'
    | 'EXHAUST';

  const trimCA = safeTrimCam * 2;
  const localInCamDeg = (ca - (baseIclDegCA + trimCA)) * 0.5;
  const localExCamDeg = (ca - (720 - baseEclDegCA + trimCA)) * 0.5;
  const inSample =
    analysis.intakeProfile.length > 0
      ? sampleCamProfileAtDegCam(analysis.intakeProfile, localInCamDeg)
      : null;
  const exSample =
    analysis.exhaustProfile.length > 0
      ? sampleCamProfileAtDegCam(analysis.exhaustProfile, localExCamDeg)
      : null;
  const activeContactForceN = Math.round(
    Math.max(inSample?.contactForceN ?? 0, exSample?.contactForceN ?? 0)
  );
  const isValveFloatingNow =
    analysis.dangers.hasValveFloat &&
    (inspection.intakeValveLiftMm > analysis.timingCard.intakePeakValveLiftMm * 0.45 ||
      inspection.exhaustValveLiftMm > analysis.timingCard.exhaustPeakValveLiftMm * 0.45);

  return {
    crankDegNormalized: Number(ca.toFixed(1)),
    camDegNormalized: Number(camDeg.toFixed(1)),
    phaseName,
    isOverlap: inspection.isOverlapNow,
    intakeValveLiftMm: inspection.intakeValveLiftMm,
    exhaustValveLiftMm: inspection.exhaustValveLiftMm,
    intakeCamLiftMm: inspection.intakeCamLiftMm,
    exhaustCamLiftMm: inspection.exhaustCamLiftMm,
    activeContactForceN,
    isValveFloatingNow,
  };
}

function minCamCurvatureRadiusOrFallback(v: number): number {
  return Number.isFinite(v) && Math.abs(v) > 0.25 ? v : 1.0;
}
