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
  CamTimingCard,
  CustomSplineControlPoint,
  ValveTimingOptions,
} from './types';
import {
  computeSliderCrankDepthMm,
  computeValveTimingAnalysis,
  evaluateValveLiftAtCrankAngle,
} from './valveTiming';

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
  customSplinePoints: CustomSplineControlPoint[] = []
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

  return evaluateCustomSplineNormalized(u, customSplinePoints);
}

/**
 * Invert duration at checking lift (e.g. 0.050 in = 1.27 mm) to full seat-to-seat duration
 * using 40-step bisection so checking duration matches specification within 0.05 degCA.
 */
export function solveSeatDurationFromCheckDuration(
  law: CamMotionLawId,
  durationAtCheckDegCA: number,
  peakValveLiftMm: number,
  checkingLiftMm: number,
  customSplinePoints: CustomSplineControlPoint[] = [],
  valveLashMm = 0
): { seatDurationDegCA: number; seatDurationDegCam: number; halfEventDegCam: number } {
  const safeDur = sanitizeFinite(durationAtCheckDegCA, 220, 60, 395);
  const safePeak = sanitizeFinite(peakValveLiftMm, 0, 0);
  if (safePeak <= 1e-6) {
    return { seatDurationDegCA: 0, seatDurationDegCam: 0, halfEventDegCam: 0 };
  }
  const effectiveCheck = sanitizeFinite(checkingLiftMm, 1.27, 0) + sanitizeFinite(valveLashMm, 0, 0);
  const targetFrac = Math.max(0.005, Math.min(0.85, effectiveCheck / Math.max(0.25, safePeak)));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 42; i++) {
    const mid = 0.5 * (lo + hi);
    const val = evaluateNormalizedMotion(law, mid, customSplinePoints).y;
    if (val < targetFrac) lo = mid;
    else hi = mid;
  }
  const uCheck = 0.5 * (lo + hi);
  const spanFrac = Math.max(0.15, 1 - uCheck);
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
  closingDurationRatio = 1.0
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
  const m = evaluateNormalizedMotion(law, u, customSplinePoints);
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
  const rawRatio = sanitizeFinite(params.rockerArmRatio, 1.0, 0.8, 2.5);
  const ratio =
    params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet'
      ? 1.0
      : params.followerType === 'roller_follower' && params.valvetrainArch !== 'ohv'
        ? 1.0
        : rawRatio;
  const grossPeakValveLiftMm = camLiftMm * ratio;
  const checkDurationCA = sanitizeFinite(
    kind === 'intake' ? params.intakeDurationAtCheckDegCA : params.exhaustDurationAtCheckDegCA,
    220,
    60,
    395
  );

  const { halfEventDegCam } = solveSeatDurationFromCheckDuration(
    params.motionLaw,
    checkDurationCA,
    grossPeakValveLiftMm,
    sanitizeFinite(params.checkingLiftMm, 1.27, 0.1, 5),
    params.customSplinePoints,
    valveLashMm
  );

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
            closingDurationRatio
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
    let pressureAngleDeg = 0;
    let pitchCurvatureRadiusMm = rBase;
    let camCurvatureRadiusMm = rBase;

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
      // Roller / oscillating finger-follower / pivot rocker-arm conjugate pitch & cam curve (Norton Eq. 8.21-8.42)
      const rPrime = rBase + rRoller;
      let eccEff = ecc;
      let vEff = vTh;
      let aEff = aTh;
      if (isOscillating) {
        const sinPsi = Math.min(0.82, Math.max(0, s / oscArmLenMm));
        const cosPsi = Math.sqrt(Math.max(0.25, 1 - sinPsi * sinPsi));
        const arcShiftMm = oscArmLenMm * (1 - cosPsi);
        eccEff = ecc + oscDirSign * arcShiftMm;
        vEff = vTh / cosPsi;
        aEff = (aTh + (s * vEff * vEff) / (oscArmLenMm * oscArmLenMm)) / cosPsi;
      }

      const baseVertical = Math.sqrt(Math.max(1, rPrime * rPrime - eccEff * eccEff));
      const lc = baseVertical + s;
      const vp = vEff - eccEff;
      pressureAngleDeg = Math.atan2(vp, lc) * RAD2DEG;

      const sinT = Math.sin(thRad);
      const cosT = Math.cos(thRad);
      const xp = lc * cosT + eccEff * sinT;
      const yp = lc * sinT - eccEff * cosT;
      const dxp = vEff * cosT - lc * sinT + eccEff * cosT;
      const dyp = vEff * sinT + lc * cosT + eccEff * sinT;
      const normLen = Math.max(1e-6, Math.hypot(dxp, dyp));
      camXMm = xp - (rRoller * dyp) / normLen;
      camYMm = yp + (rRoller * dxp) / normLen;

      // Exact eccentric pitch curvature radius (Norton Eq. 8.27 with eccentricity eccEff)
      const num = Math.pow(lc * lc + vp * vp, 1.5);
      const den = lc * lc + 2 * vp * vp - lc * aEff + eccEff * vp;
      pitchCurvatureRadiusMm = Math.abs(den) < 1e-4 ? 9999 : num / den;
      // Convex flank (rho_pitch > 0) undercuts if rho_pitch <= R_r; concave flank (rho_pitch < 0) curves outward cleanly for roller
      camCurvatureRadiusMm =
        pitchCurvatureRadiusMm >= 0
          ? pitchCurvatureRadiusMm - rRoller
          : Math.abs(pitchCurvatureRadiusMm) + rRoller;
    }

    // Valvetrain spring & inertial forces referenced to cam interface
    const springForceN =
      s > 0.001 ? seatForceN + springRateNPerMm * valveLiftMm : seatForceN;
    const inertiaForceN = massKg * valveAccelMs2;
    const secPhi = 1 / Math.max(0.55, Math.cos(pressureAngleDeg * DEG2RAD));
    const contactForceN = Math.max(0, (springForceN + inertiaForceN) * ratio * secPhi);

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
      contactForceN > 0 && s > 0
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

/** Smoothly sample a cam profile at any signed lobe-local angle (degCam) with periodic fractional interpolation. */
export function sampleCamProfileAtDegCam(
  profile: CamProfileSample[],
  signedLobeDegCam: number
): CamProfileSample {
  if (profile.length === 0) {
    throw new Error('Cam profile array is empty');
  }
  const wrapped = ((((signedLobeDegCam + 180) % 360) + 360) % 360);
  const i0 = Math.floor(wrapped) % profile.length;
  const i1 = (i0 + 1) % profile.length;
  const t = wrapped - Math.floor(wrapped);
  const s0 = profile[i0];
  const s1 = profile[i1];
  if (t < 1e-6 || i0 === i1) return s0;
  return {
    ...s0,
    camAngleDeg: s0.camAngleDeg + (s1.camAngleDeg - s0.camAngleDeg) * t,
    crankAngleDeg: s0.crankAngleDeg + (s1.crankAngleDeg - s0.crankAngleDeg) * t,
    camLiftMm: s0.camLiftMm + (s1.camLiftMm - s0.camLiftMm) * t,
    valveLiftMm: s0.valveLiftMm + (s1.valveLiftMm - s0.valveLiftMm) * t,
    camVelMmPerRad: s0.camVelMmPerRad + (s1.camVelMmPerRad - s0.camVelMmPerRad) * t,
    camVelMmPerDeg: s0.camVelMmPerDeg + (s1.camVelMmPerDeg - s0.camVelMmPerDeg) * t,
    valveVelMs: s0.valveVelMs + (s1.valveVelMs - s0.valveVelMs) * t,
    contactForceN: s0.contactForceN + (s1.contactForceN - s0.contactForceN) * t,
  };
}

/** Build full camshaft thermodynamic timing card (explicit degCam vs degCA), 720-degCA traces, and workshop dynamics. */
export function computeCamshaftAnalysis(
  params: CamshaftDesignParams,
  timingOptions?: ValveTimingOptions
): CamshaftAnalysisResult {
  const intakeProfile = synthesizeLobeProfile(params, 'intake', 360);
  const exhaustProfile = synthesizeLobeProfile(params, 'exhaust', 360);
  const valveTiming = computeValveTimingAnalysis(
    params,
    intakeProfile,
    exhaustProfile,
    timingOptions
  );

  const lsaDegCam = sanitizeFinite(params.lobeSeparationAngleDegCam, 110, 85, 130);
  const lobeCenterAngleDegCA = lsaDegCam * 2;
  const iclDegCA = sanitizeFinite(params.intakeCenterlineDegCA, 108, 80, 140);
  const eclDegCA = lobeCenterAngleDegCA - iclDegCA;
  // Straight-up centerline equals LSA numerically in degCA because LCA_CA / 2 = LSA_degCam
  const straightUpCenterlineDegCA = lsaDegCam;
  const camAdvanceDegCA = straightUpCenterlineDegCA - iclDegCA;

  const rawRatio = sanitizeFinite(params.rockerArmRatio, 1.0, 0.8, 2.5);
  const ratio =
    params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet'
      ? 1.0
      : params.followerType === 'roller_follower' && params.valvetrainArch !== 'ohv'
        ? 1.0
        : rawRatio;
  const safeInCamLift = sanitizeFinite(params.intakeCamLiftMm, 0, 0, 30);
  const safeExCamLift = sanitizeFinite(params.exhaustCamLiftMm, 0, 0, 30);
  const safeInLash = sanitizeFinite(params.valveLashMm, 0, 0, 2.5);
  const safeExLash = sanitizeFinite(params.exhaustValveLashMm ?? params.valveLashMm, 0, 0, 2.5);
  const grossInValveLift = safeInCamLift * ratio;
  const grossExValveLift = safeExCamLift * ratio;
  const intakePeakValveLiftMm = safeInCamLift <= 1e-6 ? 0 : Math.max(0, grossInValveLift - safeInLash);
  const exhaustPeakValveLiftMm = safeExCamLift <= 1e-6 ? 0 : Math.max(0, grossExValveLift - safeExLash);

  const inSeat = solveSeatDurationFromCheckDuration(
    params.motionLaw,
    params.intakeDurationAtCheckDegCA,
    grossInValveLift,
    params.checkingLiftMm,
    params.customSplinePoints,
    safeInLash
  );
  const exSeat = solveSeatDurationFromCheckDuration(
    params.motionLaw,
    params.exhaustDurationAtCheckDegCA,
    grossExValveLift,
    params.checkingLiftMm,
    params.customSplinePoints,
    safeExLash
  );

  // Standard 4-stroke timing card events in degCA
  // TDC Overlap = 0 degCA; BDC after Intake = 180 degCA; TDC Compression = 360 degCA; BDC Power = 540 degCA; TDC Overlap = 720 degCA
  const ivoAtCheckDegCA = params.intakeDurationAtCheckDegCA * 0.5 - iclDegCA; // deg BTDC
  const ivcAtCheckDegCA = params.intakeDurationAtCheckDegCA * 0.5 + iclDegCA - 180; // deg ABDC
  const evoAtCheckDegCA = params.exhaustDurationAtCheckDegCA * 0.5 + eclDegCA - 180; // deg BBDC
  const evcAtCheckDegCA = params.exhaustDurationAtCheckDegCA * 0.5 - eclDegCA; // deg ATDC
  const overlapAtCheckDegCA = ivoAtCheckDegCA + evcAtCheckDegCA;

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
    lsaDegCam,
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
    lobeCenterAngleDegCam: lsaDegCam,
  } as CamTimingCard;

  // Unified 4-stroke cycle convention (0/720 = TDC Overlap, 180 = BDC Intake, 360 = TDC Combustion, 540 = BDC Power):
  //   Intake centerline  = iclDegCA + trimCA
  //   Exhaust centerline = 720 - eclDegCA + trimCA
  const trimCA = (params.lobeAngularTrimDegCam ?? 0) * 2;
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
    const inLocalCamDeg = (ca - (iclDegCA + trimCA)) * 0.5;
    const exLocalCamDeg = (ca - (720 - eclDegCA + trimCA)) * 0.5;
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

  for (const s of intakeProfile) {
    maxInVel = Math.max(maxInVel, Math.abs(s.camVelMmPerDeg));
    maxInValveVelMs = Math.max(maxInValveVelMs, Math.abs(s.valveVelMs));
    maxInAccelG = Math.max(maxInAccelG, s.valveAccelG);
    maxInNegAccelG = Math.max(maxInNegAccelG, -s.valveAccelG);
    maxInJerk = Math.max(maxInJerk, Math.abs(s.valveJerkMs3));
    maxPressureAngleDeg = Math.max(maxPressureAngleDeg, Math.abs(s.pressureAngleDeg));
    if (s.camLiftMm > 0.05) {
      minCamCurv = Math.min(minCamCurv, s.camCurvatureRadiusMm);
      minPitchCurv = Math.min(minPitchCurv, s.pitchCurvatureRadiusMm);
      curtainIntegralMmDeg += s.valveLiftMm * 2; // degCA weight
      openAngleSpan += 2;
      if (s.camCurvatureRadiusMm <= 0) undercutDetected = true;
    }
    const rBase = params.baseCircleDiameterMm * 0.5;
    minFlatR = Math.min(minFlatR, rBase + s.camLiftMm + s.camAccelMmPerRad2);
    peakHertz = Math.max(peakHertz, s.hertzStressMPa);
    if (s.camLiftMm > 0.1) {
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
    peakHertz = Math.max(peakHertz, s.hertzStressMPa);
    if (s.camLiftMm > 0.05) {
      minCamCurv = Math.min(minCamCurv, s.camCurvatureRadiusMm);
      minPitchCurv = Math.min(minPitchCurv, s.pitchCurvatureRadiusMm);
      if (s.camCurvatureRadiusMm <= 0) undercutDetected = true;
    }
  }

  if (!Number.isFinite(minCamCurv)) minCamCurv = params.baseCircleDiameterMm * 0.5;
  if (!Number.isFinite(minPitchCurv)) minPitchCurv = params.baseCircleDiameterMm * 0.5;
  if (!Number.isFinite(minSpringMargin)) minSpringMargin = params.springSeatForceN;

  // Solve point-by-point dynamic Valve Float RPM across BOTH intake and exhaust nose deceleration regions (Blair SAE R-186)
  const safeSeatForceN = Math.max(10, sanitizeFinite(params.springSeatForceN, 250, 10, 4000));
  const safeSpringRate = Math.max(1, sanitizeFinite(params.springRateNPerMm, 35, 1, 400));
  const peakSpringForceN = safeSeatForceN + safeSpringRate * Math.max(intakePeakValveLiftMm, exhaustPeakValveLiftMm);
  const massKg = Math.max(0.02, sanitizeFinite(params.effectiveValvetrainMassG, 80, 10, 500) / 1000);
  const dynamicRetentionFactor = 0.85; // spring surge wave & valvetrain compliance margin
  let minOmegaCamFloat = Infinity;
  for (const prof of [intakeProfile, exhaustProfile]) {
    for (const s of prof) {
      if (s.camLiftMm > 0.1 && s.camAccelMmPerRad2 < -1e-4) {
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

  // Helical Steel Valve Spring First Longitudinal Surge Frequency (Shigley Eq. 10-37: f_n = 0.5 * sqrt(k / m_active))
  const springActiveMassKg = Math.max(
    0.0075,
    Math.min(
      0.095,
      (0.0155 * params.intakeValveDiaMm * params.intakeValveDiaMm + 0.022 * safeSeatForceN) / 1000
    )
  );
  const springSurgeNaturalHz = Math.round(
    0.5 * Math.sqrt((safeSpringRate * 1000) / springActiveMassKg)
  );
  const camFundHz = Math.max(5, (params.designRpm * 0.5) / 60);
  const springSurgeHarmonicOrder = Number((springSurgeNaturalHz / camFundHz).toFixed(1));

  // Dowson-Higginson isothermal EHL central oil film thickness estimate (um) at cam nose
  const oil = CAM_OIL_VISCOSITY_PA_S_AT_100C[params.oilGrade];
  const rBase = params.baseCircleDiameterMm * 0.5;
  const uEntrainMs = Math.max(0.5, ((2 * Math.PI * params.designRpm * 0.5) / 60) * ((rBase + params.intakeCamLiftMm) / 1000) * 0.5);
  const mat = CAM_MATERIALS[params.camMaterialId];
  const loadPerUnitM = Math.max(1000, (peakSpringForceN * 1000) / Math.max(5, params.lobeWidthMm));
  // Dowson-Higginson reduced plane-strain modulus E' = E / (1 - nu^2) for identical steel/iron contacting solids
  const eStarPa = (mat.elasticModulusGPa * 1e9) / (1 - mat.poissonRatio * mat.poissonRatio);
  const rEqM = Math.max(0.001, Math.abs(minCamCurvatureRadiusOrFallback(minCamCurv)) / 1000);
  const alphaInvPa = oil.pressureViscCoeffInvGPa * 1e-9;
  const gStar = alphaInvPa * eStarPa;
  const uStar = (oil.dynViscPaS * uEntrainMs) / (eStarPa * rEqM);
  const wStar = loadPerUnitM / (eStarPa * rEqM);
  const hM =
    1.6 *
    rEqM *
    Math.pow(Math.max(1e-12, uStar), 0.7) *
    Math.pow(Math.max(1, gStar), 0.54) *
    Math.pow(Math.max(1e-9, wStar), -0.13);
  const ehlFilmThicknessUm = Number(Math.max(0.05, Math.min(5.0, hM * 1e6)).toFixed(3));

  const isFlat =
    params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet';
  const zddpRequiredPpm = isFlat ? 1200 : 800;

  // Gas-dynamic Taylor Inlet Mach Index Z & Blair Specific Time-Area
  const boreM = params.boreMm / 1000;
  const strokeM = params.strokeMm / 1000;
  const meanPistonSpeedMs = (2 * strokeM * params.designRpm) / 60;
  const valvesInPerCyl = params.intakeValvesPerCyl ?? (params.valvetrainArch === 'dohc' ? 2 : 1);
  const intakeMeanLiftMm = openAngleSpan > 0 ? curtainIntegralMmDeg / openAngleSpan : intakePeakValveLiftMm * 0.52;
  const intakeMeanCurtainAreaMm2 =
    valvesInPerCyl * Math.PI * params.intakeValveDiaMm * intakeMeanLiftMm;
  const pistonAreaMm2 = Math.PI * Math.pow(params.boreMm * 0.5, 2);
  const cSoundMs = 352; // ~310 K intake charge speed of sound
  const taylorMachIndex = Number(
    ((meanPistonSpeedMs * pistonAreaMm2) / (Math.max(40, intakeMeanCurtainAreaMm2) * cSoundMs * 0.78)).toFixed(3)
  );
  const cylDispCc = (Math.PI * boreM * boreM * strokeM * 0.25) * 1e6;
  const specificTimeAreaDegMm = Number(((curtainIntegralMmDeg * valvesInPerCyl * Math.PI * params.intakeValveDiaMm) / Math.max(50, cylDispCc)).toFixed(1));

  // Empirical street/drag torque peak & powerband estimator from Duration, LSA & Curtain Flow
  const durFactor = params.intakeDurationAtCheckDegCA;
  const estimatedPowerbandMinRpm = Math.max(
    1200,
    Math.round(((durFactor - 180) * 42 + (116 - lsaDegCam) * 110) / 100) * 100
  );
  const estimatedPowerbandMaxRpm = Math.max(
    estimatedPowerbandMinRpm + 2200,
    Math.round((estimatedPowerbandMinRpm + 2400 + (durFactor - 200) * 28) / 100) * 100
  );

  // Max cam velocity dictates flat tappet minimum face radius to avoid edge-riding: R_face > max(|v_th|) + 2.0 mm
  const maxAbsVth = Math.max(...intakeProfile.map((s) => Math.abs(s.camVelMmPerRad)));
  const requiredTappetFaceDiaMm = Number((2 * maxAbsVth + 4.0).toFixed(1));

  // Camshaft Torsional Stiffness & Hollow Gun-Drilled Bore Analysis (Shigley Ch. 3 / Norton Eq. 11.12)
  const outerD = Math.max(12, params.shaftDiameterMm);
  const coreBore = Math.max(0, Math.min(outerD - 2.0, params.shaftCoreBoreMm ?? 0));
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
    peakCamTorqueNm = Math.max(peakCamTorqueNm, Math.abs(s.contactForceN * s.camVelMmPerRad * 0.001));
  }
  for (const s of exhaustProfile) {
    peakCamTorqueNm = Math.max(peakCamTorqueNm, Math.abs(s.contactForceN * s.camVelMmPerRad * 0.001));
  }
  peakCamTorqueNm = Number(peakCamTorqueNm.toFixed(2));
  const perBankCyls =
    params.engineConfig === 'single_1' || params.engineConfig.startsWith('inline')
      ? params.cylinderCount
      : Math.max(1, Math.ceil(params.cylinderCount / 2));
  const activeSpanMm = Math.max(
    75,
    perBankCyls * Math.max(params.boreMm * 1.15, params.lobeSpacingMm * 3.0)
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
    springSurgeNaturalHz,
    springSurgeHarmonicOrder,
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

  const dangers = buildCamDangerReport(params, timingCard, dynamics, mat.allowableHertzMPa, isFlat);

  return {
    timingCard,
    intakeProfile,
    exhaustProfile,
    cycleSeries720,
    dynamics,
    dangers,
    valveTiming,
  };
}

function buildCamDangerReport(
  params: CamshaftDesignParams,
  tc: CamTimingCard,
  d: CamDynamicsSummary,
  allowableHertzMPa: number,
  isFlat: boolean
): CamDangerReport {
  const flags: CamDangerItem[] = [];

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

  if (!isFlat && d.maxPressureAngleDeg > 33) {
    flags.push({
      id: 'pressure_angle',
      severity: 'danger',
      title: 'Excessive Side-Thrust Pressure Angle',
      measuredText: `phi = ${d.maxPressureAngleDeg.toFixed(1)} deg`,
      limitText: '<= 30.0 deg',
      formulaRef: 'Norton Follower Guide Side-Load Limit',
      remedy: 'Enlarge Base Circle Diameter or decrease ramp velocity.',
    });
  } else if (!isFlat && d.maxPressureAngleDeg > 28) {
    flags.push({
      id: 'pressure_angle',
      severity: 'warning',
      title: 'High Flank Pressure Angle',
      measuredText: `phi = ${d.maxPressureAngleDeg.toFixed(1)} deg`,
      limitText: '<= 30.0 deg',
      formulaRef: 'Norton Flank Geometry Guideline',
      remedy: 'Slightly expand base circle for reduced guide friction.',
    });
  }

  if (params.springCoilBindClearanceMm < 1.0) {
    flags.push({
      id: 'coil_bind',
      severity: 'danger',
      title: 'Valve Spring Coil Bind Hazard',
      measuredText: `${params.springCoilBindClearanceMm.toFixed(2)} mm clearance`,
      limitText: '>= 1.50 mm',
      formulaRef: 'Spring Solid Height & Surge Margin Standard',
      remedy: 'Switch to higher-travel spring retainer/pocket or reduce valve lift.',
    });
  } else if (params.springCoilBindClearanceMm < 1.5) {
    flags.push({
      id: 'coil_bind',
      severity: 'warning',
      title: 'Marginal Coil Bind Clearance',
      measuredText: `${params.springCoilBindClearanceMm.toFixed(2)} mm`,
      limitText: '>= 1.50 mm',
      formulaRef: 'Coil Surge Impact Margin',
      remedy: 'Verify retainer-to-seal clearance at full valve lift.',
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

  if (tc.overlapAtCheckDegCA > 65 || tc.intakePeakValveLiftMm > params.boreMm * 0.24) {
    flags.push({
      id: 'ptv_overlap_risk',
      severity: 'warning',
      title: 'Piston-to-Valve Overlap Clearance Check',
      measuredText: `OVL ${tc.overlapAtCheckDegCA.toFixed(1)} CA | Lift ${tc.intakePeakValveLiftMm.toFixed(1)} mm`,
      limitText: 'Clay check >= 1.5 mm In / 2.0 mm Ex',
      formulaRef: 'Heywood TDC Overlap Valve Pocket Guideline',
      remedy: 'Cut deeper piston valve reliefs (coak piston) & clay-check before firing.',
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
    hasCoilBind: params.springCoilBindClearanceMm < 1.0,
    hasPressureAngleDanger: !isFlat && d.maxPressureAngleDeg > 33,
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
    -24,
    24
  );
  const activeThresholdMm = analysis.valveTiming?.thresholdMm;
  const inspection = evaluateValveLiftAtCrankAngle(
    crankDeg,
    analysis.intakeProfile,
    analysis.exhaustProfile,
    analysis.timingCard.iclDegCA,
    analysis.timingCard.eclDegCA,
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
  const localInCamDeg = (ca - (analysis.timingCard.iclDegCA + trimCA)) * 0.5;
  const sample =
    analysis.intakeProfile.length > 0
      ? sampleCamProfileAtDegCam(analysis.intakeProfile, localInCamDeg)
      : null;
  const activeContactForceN = Math.round(sample?.contactForceN ?? 0);
  const isValveFloatingNow =
    analysis.dangers.hasValveFloat &&
    inspection.intakeValveLiftMm > analysis.timingCard.intakePeakValveLiftMm * 0.45;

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
