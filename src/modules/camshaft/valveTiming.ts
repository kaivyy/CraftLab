import { validateCamshaftDesignParams } from './camInputSchema';
import { sampleCamProfileAtDegCam } from './camProfileSampling';
import type {
  CamProfileSample,
  CamshaftDesignParams,
  FourStrokeName,
  ValveCenterlineResult,
  ValveEventDetail,
  ValveMechanicalState,
  ValveOverlapResult,
  ValveTimingAnalysis,
  ValveTimingDetectionMode,
  ValveTimingOptions,
  ValveTimingPhaseComparison,
  ValveTimingPointInspection,
  ValveTimingSnapshot,
  ValveTimingValidationIssue,
  ValveTimingValidationStatus,
} from './types';

export const VALVE_TIMING_STANDARD_THRESHOLDS_MM = {
  seat_zero: 0.01,
  euro_service: 0.1,
  sae_j604_seat: 0.1524,
  jis_oem: 1.0,
  sae_050: 1.27,
} as const;

const VALVE_TIMING_CONVENTION = {
  crankCycleDeg: 720,
  camCycleDeg: 360,
  tdcOverlapDegCA: 0,
  bdcIntakeDegCA: 180,
  tdcCombustionDegCA: 360,
  bdcPowerDegCA: 540,
} as const;

const CLOSED_RAMP_FLOOR_MM = 0.005;
const SWEEP_STEPS = 1440;
const SWEEP_STEP_DEG_CA = 720 / SWEEP_STEPS; // 0.5 degCA
const SYMMETRY_TOLERANCE_DEG_CA = 0.25;
const MAX_CACHE_ENTRIES = 64;

const analysisCache = new Map<string, ValveTimingAnalysis>();

export function normalizeCrankAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return Number.NaN;
  const mod = ((deg % 720) + 720) % 720;
  return mod === 0 ? 0 : mod;
}

export function normalizeCamAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return Number.NaN;
  const mod = ((deg % 360) + 360) % 360;
  return mod === 0 ? 0 : mod;
}

export function wrapSignedCrankDeg(deg: number): number {
  if (!Number.isFinite(deg)) return Number.NaN;
  const norm = normalizeCrankAngleDeg(deg);
  if (norm === 0) return 0;
  return norm > 360 ? norm - 720 : norm;
}

export function crankToCamAngleDeg(crankAngleDeg: number, camPhaseDegCam?: number): number {
  const phase = camPhaseDegCam ?? 0;
  return normalizeCamAngleDeg(crankAngleDeg * 0.5 + phase);
}

export function camToCrankAngleDeg(camAngleDeg: number, camPhaseDegCam?: number): number {
  const phase = camPhaseDegCam ?? 0;
  return normalizeCrankAngleDeg((camAngleDeg - phase) * 2);
}

export function getFourStrokeAtCrankAngle(crankAngleDeg: number): FourStrokeName {
  const ca = normalizeCrankAngleDeg(crankAngleDeg);
  if (!Number.isFinite(ca) || ca < 180) return 'Intake';
  if (ca < 360) return 'Compression';
  if (ca < 540) return 'Power';
  return 'Exhaust';
}

function interpolateLobeLiftsAtLocalCamDeg(
  profile: CamProfileSample[],
  signedLobeDegCam: number
): { camLiftMm: number; valveLiftMm: number } {
  if (!Array.isArray(profile) || profile.length === 0 || !Number.isFinite(signedLobeDegCam)) {
    return { camLiftMm: 0, valveLiftMm: 0 };
  }
  const sample = sampleCamProfileAtDegCam(profile, signedLobeDegCam);
  return { camLiftMm: sample.camLiftMm, valveLiftMm: sample.valveLiftMm };
}

function classifyValveState(
  valveLiftMm: number,
  profile: CamProfileSample[],
  localCamDeg: number,
  activeThresholdMm: number
): ValveMechanicalState {
  const closedFloor = Math.min(CLOSED_RAMP_FLOOR_MM, Math.max(1e-6, activeThresholdMm * 0.5));
  if (valveLiftMm <= closedFloor) return 'Closed';
  if (valveLiftMm >= activeThresholdMm) return 'Open';

  const ahead = interpolateLobeLiftsAtLocalCamDeg(profile, localCamDeg + 0.05).valveLiftMm;
  const behind = interpolateLobeLiftsAtLocalCamDeg(profile, localCamDeg - 0.05).valveLiftMm;
  const diff = ahead - behind;
  if (Math.abs(diff) <= 1e-9) {
    const wrappedLocal = (((localCamDeg + 180) % 360) + 360) % 360 - 180;
    return wrappedLocal <= 0 ? 'Opening Ramp' : 'Closing Ramp';
  }
  return diff > 0 ? 'Opening Ramp' : 'Closing Ramp';
}

export function evaluateValveLiftAtCrankAngle(
  crankAngleDeg: number,
  intakeProfile: CamProfileSample[],
  exhaustProfile: CamProfileSample[],
  iclDegCA: number,
  eclDegCA: number,
  phaseTrimDegCam = 0,
  activeThresholdMm: number = VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero
): ValveTimingPointInspection {
  const crankNorm = normalizeCrankAngleDeg(crankAngleDeg);
  const safeTrimDegCam = Number.isFinite(phaseTrimDegCam) ? phaseTrimDegCam : 0;
  const camNorm = crankToCamAngleDeg(crankNorm, -safeTrimDegCam);
  const stroke = getFourStrokeAtCrankAngle(crankNorm);
  const safeThreshold =
    Number.isFinite(activeThresholdMm) && activeThresholdMm > 0
      ? activeThresholdMm
      : VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero;

  if (
    !Number.isFinite(crankNorm) ||
    !Number.isFinite(iclDegCA) ||
    !Number.isFinite(eclDegCA) ||
    intakeProfile.length === 0 ||
    exhaustProfile.length === 0
  ) {
    return {
      crankAngleDeg: crankNorm,
      camAngleDeg: camNorm,
      stroke,
      intakeValveLiftMm: 0,
      exhaustValveLiftMm: 0,
      intakeCamLiftMm: 0,
      exhaustCamLiftMm: 0,
      intakeState: 'Closed',
      exhaustState: 'Closed',
      isOverlapNow: false,
      activeThresholdMm: safeThreshold,
    };
  }

  const trimCA = (Number.isFinite(phaseTrimDegCam) ? phaseTrimDegCam : 0) * 2;
  const inCenterCA = iclDegCA + trimCA;
  const exCenterCA = 720 - eclDegCA + trimCA;

  const inLocalCamDeg = (crankNorm - inCenterCA) * 0.5;
  const exLocalCamDeg = (crankNorm - exCenterCA) * 0.5;

  const inLifts = interpolateLobeLiftsAtLocalCamDeg(intakeProfile, inLocalCamDeg);
  const exLifts = interpolateLobeLiftsAtLocalCamDeg(exhaustProfile, exLocalCamDeg);

  const intakeState = classifyValveState(
    inLifts.valveLiftMm,
    intakeProfile,
    inLocalCamDeg,
    safeThreshold
  );
  const exhaustState = classifyValveState(
    exLifts.valveLiftMm,
    exhaustProfile,
    exLocalCamDeg,
    safeThreshold
  );
  const isOverlapNow =
    inLifts.valveLiftMm >= safeThreshold && exLifts.valveLiftMm >= safeThreshold;

  return {
    crankAngleDeg: crankNorm,
    camAngleDeg: camNorm,
    stroke,
    intakeValveLiftMm: inLifts.valveLiftMm,
    exhaustValveLiftMm: exLifts.valveLiftMm,
    intakeCamLiftMm: inLifts.camLiftMm,
    exhaustCamLiftMm: exLifts.camLiftMm,
    intakeState,
    exhaustState,
    isOverlapNow,
    activeThresholdMm: safeThreshold,
  };
}

/**
 * Exact slider-crank piston crown depth below TDC (mm) at crankAngleFromTdcRad.
 * Returns NaN when stroke <= 0 or connecting rod length violates L > r (crank radius).
 */
export function computeSliderCrankDepthMm(
  crankAngleFromTdcRad: number,
  strokeMm: number,
  conRodLengthMm: number,
  _minRodRatio = 1.05
): number {
  if (
    !Number.isFinite(crankAngleFromTdcRad) ||
    !Number.isFinite(strokeMm) ||
    !Number.isFinite(conRodLengthMm) ||
    strokeMm <= 0 ||
    conRodLengthMm <= strokeMm * 0.5
  ) {
    return Number.NaN;
  }
  const r = strokeMm * 0.5;
  const rSin = r * Math.sin(crankAngleFromTdcRad);
  const underRoot = conRodLengthMm * conRodLengthMm - rSin * rSin;
  if (underRoot < 0) return Number.NaN;
  return r * (1 - Math.cos(crankAngleFromTdcRad)) + (conRodLengthMm - Math.sqrt(underRoot));
}

export function computeDynamicCompressionRatioFromIvc(
  staticCompressionRatio: number,
  strokeMm: number,
  conRodLengthMm: number,
  ivcCycleCrankDeg: number | null
): number {
  if (
    !Number.isFinite(staticCompressionRatio) ||
    !Number.isFinite(strokeMm) ||
    strokeMm <= 0 ||
    !Number.isFinite(conRodLengthMm) ||
    conRodLengthMm <= 0
  ) {
    return Number.NaN;
  }
  if (staticCompressionRatio <= 1) {
    return Math.max(1, staticCompressionRatio);
  }
  if (ivcCycleCrankDeg === null || !Number.isFinite(ivcCycleCrankDeg)) {
    return staticCompressionRatio;
  }

  const ivcNorm = normalizeCrankAngleDeg(ivcCycleCrankDeg);
  if (ivcNorm >= 360) {
    return 1;
  }
  const thetaBeforeCompTdcRad = ((360 - ivcNorm) * Math.PI) / 180;
  const sFromTdc = computeSliderCrankDepthMm(thetaBeforeCompTdcRad, strokeMm, conRodLengthMm);
  const sweptFrac = Math.max(0, Math.min(1, sFromTdc / strokeMm));
  return 1 + (staticCompressionRatio - 1) * sweptFrac;
}

function isProfileArrayValid(profile: CamProfileSample[]): boolean {
  if (!Array.isArray(profile) || profile.length < 2) return false;
  for (let i = 0; i < profile.length; i++) {
    const s = profile[i];
    if (
      !s ||
      !Number.isFinite(s.camAngleDeg) ||
      !Number.isFinite(s.valveLiftMm) ||
      !Number.isFinite(s.camLiftMm) ||
      s.valveLiftMm < -1e-9 ||
      s.camLiftMm < -1e-9
    ) {
      return false;
    }
  }
  return true;
}

function findProfilePeakOnCycle(
  profile: CamProfileSample[],
  nominalCenterCA: number
): { peakLiftMm: number; peakCrankAngleDeg: number | null } {
  let maxLift = 0;
  for (let i = 0; i < profile.length; i++) {
    if (profile[i].valveLiftMm > maxLift) {
      maxLift = profile[i].valveLiftMm;
    }
  }
  if (maxLift <= 1e-6) {
    return { peakLiftMm: 0, peakCrankAngleDeg: null };
  }

  // Average plateau angles on the unit circle to support flat-dwell noses cleanly
  let sumSin = 0;
  let sumCos = 0;
  for (let i = 0; i < profile.length; i++) {
    if (profile[i].valveLiftMm >= maxLift - 1e-9) {
      const rad = (profile[i].camAngleDeg * Math.PI) / 180;
      sumSin += Math.sin(rad);
      sumCos += Math.cos(rad);
    }
  }
  const localPeakCamDeg = (Math.atan2(sumSin, sumCos) * 180) / Math.PI;
  const peakCrankAngleDeg = normalizeCrankAngleDeg(nominalCenterCA + localPeakCamDeg * 2);
  return { peakLiftMm: maxLift, peakCrankAngleDeg };
}

function refineCrossingCrankDeg(
  evalAtCrank: (ca: number) => number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  thr: number,
  direction: 'upward' | 'downward'
): number {
  let lo = x0;
  let hi = x1;
  let fLo = y0;
  let fHi = y1;

  for (let step = 0; step < 20; step++) {
    const mid = 0.5 * (lo + hi);
    const fMid = evalAtCrank(mid);
    if (direction === 'upward') {
      if (fMid < thr) {
        lo = mid;
        fLo = fMid;
      } else {
        hi = mid;
        fHi = fMid;
      }
    } else {
      if (fMid >= thr) {
        lo = mid;
        fLo = fMid;
      } else {
        hi = mid;
        fHi = fMid;
      }
    }
  }

  const denom = fHi - fLo;
  const frac = Math.abs(denom) > 1e-15 ? Math.max(0, Math.min(1, (thr - fLo) / denom)) : 0.5;
  return normalizeCrankAngleDeg(lo + frac * (hi - lo));
}

interface SingleLobeCrossingScan {
  available: boolean;
  openCrankDeg: number | null;
  closeCrankDeg: number | null;
  openCrossingCount: number;
  closeCrossingCount: number;
  peakLiftMm: number;
  peakCrankAngleDeg: number | null;
  status: 'Valid' | 'Warning' | 'Not Evaluated';
  issueMessage?: string;
  issueCode?: string;
}

const MIN_MULTI_PEAK_PROMINENCE_MM = 0.05;

/**
 * Classifies distinct local maxima above `thresholdMm` across a periodic 360 degCam profile.
 * Adjacent local maxima separated by a saddle shallower than 0.05 mm are merged so cubic
 * spline rounding noise never registers as a multi-peak cam lobe.
 */
export function classifyLobePeaks(
  profile: CamProfileSample[],
  thresholdMm: number
): { peakCount: number; peakAnglesCamDeg: number[]; minValleyDepthMm: number } {
  if (!Array.isArray(profile) || profile.length < 3 || !Number.isFinite(thresholdMm)) {
    return { peakCount: 0, peakAnglesCamDeg: [], minValleyDepthMm: 0 };
  }

  // Strip periodic duplicate endpoint (e.g. -180 and +180) so wrap-around index arithmetic is continuous
  const hasSeamDuplicate =
    profile.length > 3 &&
    Math.abs(profile[profile.length - 1].camAngleDeg - profile[0].camAngleDeg - 360) < 0.05;
  const ring = hasSeamDuplicate ? profile.slice(0, -1) : profile;
  const n = ring.length;
  const lifts = ring.map((s) => (Number.isFinite(s.valveLiftMm) ? Math.max(0, s.valveLiftMm) : 0));

  let minLift = Infinity;
  let maxLift = -Infinity;
  for (let i = 0; i < n; i++) {
    if (lifts[i] < minLift) minLift = lifts[i];
    if (lifts[i] > maxLift) maxLift = lifts[i];
  }
  if (maxLift <= thresholdMm) {
    return { peakCount: 0, peakAnglesCamDeg: [], minValleyDepthMm: 0 };
  }
  if (maxLift - minLift <= 1e-9) {
    return { peakCount: 1, peakAnglesCamDeg: [ring[0].camAngleDeg], minValleyDepthMm: 0 };
  }

  // Start scan at a strict change boundary so a plateau straddling index 0 stays intact
  let startIdx = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(lifts[i] - lifts[(i - 1 + n) % n]) > 1e-9) {
      startIdx = i;
      break;
    }
  }

  interface CandidatePeak {
    ringIdx: number;
    camAngleDeg: number;
    peakLiftMm: number;
  }

  const candidates: CandidatePeak[] = [];
  let offset = 0;
  while (offset < n) {
    const idx = (startIdx + offset) % n;
    const h = lifts[idx];
    let runLen = 1;
    while (offset + runLen < n && Math.abs(lifts[(startIdx + offset + runLen) % n] - h) <= 1e-9) {
      runLen++;
    }
    const prevVal = lifts[(startIdx + offset - 1 + n) % n];
    const nextVal = lifts[(startIdx + offset + runLen) % n];
    if (h > thresholdMm && prevVal < h - 1e-9 && nextVal < h - 1e-9) {
      const midIdx = (startIdx + offset + Math.floor((runLen - 1) / 2)) % n;
      candidates.push({
        ringIdx: midIdx,
        camAngleDeg: ring[midIdx].camAngleDeg,
        peakLiftMm: h,
      });
    }
    offset += runLen;
  }

  if (candidates.length === 0) {
    return { peakCount: 0, peakAnglesCamDeg: [], minValleyDepthMm: 0 };
  }
  if (candidates.length === 1) {
    return {
      peakCount: 1,
      peakAnglesCamDeg: [candidates[0].camAngleDeg],
      minValleyDepthMm: 0,
    };
  }

  const saddleDropBetween = (a: CandidatePeak, b: CandidatePeak): number => {
    let valleyMin = Infinity;
    let cur = a.ringIdx;
    while (true) {
      if (lifts[cur] < valleyMin) valleyMin = lifts[cur];
      if (cur === b.ringIdx) break;
      cur = (cur + 1) % n;
    }
    return Math.min(a.peakLiftMm, b.peakLiftMm) - valleyMin;
  };

  // Merge neighboring maxima separated by an insignificant dip (< MIN_MULTI_PEAK_PROMINENCE_MM)
  const filtered = [...candidates];
  while (filtered.length > 1) {
    let minDrop = Infinity;
    let minPairIdx = -1;
    for (let k = 0; k < filtered.length; k++) {
      const nextK = (k + 1) % filtered.length;
      const drop = saddleDropBetween(filtered[k], filtered[nextK]);
      if (drop < minDrop) {
        minDrop = drop;
        minPairIdx = k;
      }
    }
    if (minDrop >= MIN_MULTI_PEAK_PROMINENCE_MM || minPairIdx < 0) {
      break;
    }
    const aIdx = minPairIdx;
    const bIdx = (minPairIdx + 1) % filtered.length;
    const dropIdx = filtered[aIdx].peakLiftMm < filtered[bIdx].peakLiftMm ? aIdx : bIdx;
    filtered.splice(dropIdx, 1);
  }

  if (filtered.length <= 1) {
    return {
      peakCount: filtered.length,
      peakAnglesCamDeg: filtered.map((p) => p.camAngleDeg),
      minValleyDepthMm: 0,
    };
  }

  let minValleyDepthMm = Infinity;
  for (let k = 0; k < filtered.length; k++) {
    const drop = saddleDropBetween(filtered[k], filtered[(k + 1) % filtered.length]);
    if (drop < minValleyDepthMm) minValleyDepthMm = drop;
  }

  return {
    peakCount: filtered.length,
    peakAnglesCamDeg: filtered.map((p) => p.camAngleDeg),
    minValleyDepthMm: Number.isFinite(minValleyDepthMm) ? minValleyDepthMm : 0,
  };
}

function scanSingleLobeCrossings(
  lobeLabel: 'Intake' | 'Exhaust',
  profile: CamProfileSample[],
  nominalCenterCA: number,
  thresholdMm: number
): SingleLobeCrossingScan {
  const { peakLiftMm, peakCrankAngleDeg } = findProfilePeakOnCycle(profile, nominalCenterCA);
  const peakSummary = classifyLobePeaks(profile, thresholdMm);
  if (peakLiftMm <= 1e-6) {
    return {
      available: false,
      openCrankDeg: null,
      closeCrankDeg: null,
      openCrossingCount: 0,
      closeCrossingCount: 0,
      peakLiftMm: 0,
      peakCrankAngleDeg: null,
      status: 'Not Evaluated',
      issueCode: `${lobeLabel.toUpperCase()}_ZERO_VALVE_LIFT`,
      issueMessage: `${lobeLabel} lobe has zero net valve lift above lash; timing events are not evaluated.`,
    };
  }

  if (thresholdMm >= peakLiftMm - 1e-9) {
    return {
      available: false,
      openCrankDeg: null,
      closeCrankDeg: null,
      openCrossingCount: 0,
      closeCrossingCount: 0,
      peakLiftMm,
      peakCrankAngleDeg,
      status: 'Warning',
      issueCode: `${lobeLabel.toUpperCase()}_THRESHOLD_EXCEEDS_PEAK`,
      issueMessage: `${lobeLabel} detection threshold (${thresholdMm.toFixed(3)} mm) meets or exceeds peak valve lift (${peakLiftMm.toFixed(3)} mm).`,
    };
  }

  const evalAtCrank = (ca: number): number => {
    const localCamDeg = (ca - nominalCenterCA) * 0.5;
    return interpolateLobeLiftsAtLocalCamDeg(profile, localCamDeg).valveLiftMm;
  };

  const lifts = new Float64Array(SWEEP_STEPS);
  for (let i = 0; i < SWEEP_STEPS; i++) {
    lifts[i] = evalAtCrank(i * SWEEP_STEP_DEG_CA);
  }

  const upwardCrossings: number[] = [];
  const downwardCrossings: number[] = [];

  for (let i = 0; i < SWEEP_STEPS; i++) {
    const x0 = i * SWEEP_STEP_DEG_CA;
    const x1 = (i + 1) * SWEEP_STEP_DEG_CA;
    const y0 = lifts[i];
    const y1 = lifts[(i + 1) % SWEEP_STEPS];

    if (y0 < thresholdMm && y1 >= thresholdMm) {
      upwardCrossings.push(
        refineCrossingCrankDeg(evalAtCrank, x0, x1, y0, y1, thresholdMm, 'upward')
      );
    } else if (y0 >= thresholdMm && y1 < thresholdMm) {
      downwardCrossings.push(
        refineCrossingCrankDeg(evalAtCrank, x0, x1, y0, y1, thresholdMm, 'downward')
      );
    }
  }

  if (upwardCrossings.length === 0 || downwardCrossings.length === 0) {
    return {
      available: false,
      openCrankDeg: null,
      closeCrankDeg: null,
      openCrossingCount: upwardCrossings.length,
      closeCrossingCount: downwardCrossings.length,
      peakLiftMm,
      peakCrankAngleDeg,
      status: 'Warning',
      issueCode: `${lobeLabel.toUpperCase()}_MISSING_CROSSING`,
      issueMessage: `${lobeLabel} valve lift curve stays above or below ${thresholdMm.toFixed(3)} mm without complete opening/closing crossings.`,
    };
  }

  const refCenter = peakCrankAngleDeg ?? normalizeCrankAngleDeg(nominalCenterCA);
  const sortedUp = [...upwardCrossings].sort(
    (a, b) => wrapSignedCrankDeg(a - refCenter) - wrapSignedCrankDeg(b - refCenter)
  );
  const sortedDown = [...downwardCrossings].sort(
    (a, b) => wrapSignedCrankDeg(a - refCenter) - wrapSignedCrankDeg(b - refCenter)
  );

  const openCrankDeg = sortedUp[0];
  const closeCrankDeg = sortedDown[sortedDown.length - 1];
  const isMultiPeak = peakSummary.peakCount > 1;
  const isMultiCrossing = upwardCrossings.length > 1 || downwardCrossings.length > 1;

  return {
    available: true,
    openCrankDeg,
    closeCrankDeg,
    openCrossingCount: upwardCrossings.length,
    closeCrossingCount: downwardCrossings.length,
    peakLiftMm,
    peakCrankAngleDeg,
    status: isMultiPeak || isMultiCrossing ? 'Warning' : 'Valid',
    issueCode: isMultiPeak
      ? `${lobeLabel.toUpperCase()}_MULTI_PEAK_PROFILE`
      : isMultiCrossing
        ? `${lobeLabel.toUpperCase()}_MULTIPLE_CROSSINGS`
        : undefined,
    issueMessage: isMultiPeak
      ? `${lobeLabel} profile exhibits ${peakSummary.peakCount} distinct lift peaks above ${thresholdMm.toFixed(3)} mm (min valley depth ${peakSummary.minValleyDepthMm.toFixed(2)} mm); outer threshold crossings are reported.`
      : isMultiCrossing
        ? `${lobeLabel} profile crossed ${thresholdMm.toFixed(3)} mm ${upwardCrossings.length} times rising and ${downwardCrossings.length} times falling; outer envelope is reported.`
        : undefined,
  };
}

function buildValveEventDetail(
  id: 'IVO' | 'IVC' | 'EVO' | 'EVC',
  available: boolean,
  crankAngleDeg: number | null,
  crossingCount: number,
  thresholdMm: number,
  detectionMode: ValveTimingDetectionMode,
  unavailableMethod: string
): ValveEventDetail {
  const referencePoint: ValveEventDetail['referencePoint'] =
    id === 'IVO' || id === 'EVC'
      ? 'TDC_OVERLAP'
      : id === 'IVC'
        ? 'BDC_INTAKE'
        : 'BDC_POWER';

  if (!available || crankAngleDeg === null || !Number.isFinite(crankAngleDeg)) {
    return {
      id,
      available: false,
      crankAngleDeg: null,
      camAngleDeg: null,
      referencePoint,
      relativeDegCA: null,
      relativeLabel: 'Unavailable',
      thresholdMm,
      detectionMode,
      crossingCount,
      method: unavailableMethod,
    };
  }

  const normCrank = normalizeCrankAngleDeg(crankAngleDeg);
  const camAngleDeg = crankToCamAngleDeg(normCrank, 0);

  let rawRel: number;
  let posSuffix: string;
  let negSuffix: string;
  let zeroSuffix: string;

  if (id === 'IVO') {
    rawRel = wrapSignedCrankDeg(0 - normCrank);
    posSuffix = 'BTDC';
    negSuffix = 'ATDC';
    zeroSuffix = '@ TDC';
  } else if (id === 'IVC') {
    rawRel = wrapSignedCrankDeg(normCrank - 180);
    posSuffix = 'ABDC';
    negSuffix = 'BBDC';
    zeroSuffix = '@ BDC';
  } else if (id === 'EVO') {
    rawRel = wrapSignedCrankDeg(540 - normCrank);
    posSuffix = 'BBDC';
    negSuffix = 'ABDC';
    zeroSuffix = '@ BDC';
  } else {
    rawRel = wrapSignedCrankDeg(normCrank - 0);
    posSuffix = 'ATDC';
    negSuffix = 'BTDC';
    zeroSuffix = '@ TDC';
  }

  const relativeDegCA = Math.abs(rawRel) < 1e-6 ? 0 : rawRel;
  const relativeLabel =
    relativeDegCA === 0
      ? `0.0 degCA ${zeroSuffix}`
      : relativeDegCA > 0
        ? `${relativeDegCA.toFixed(1)} degCA ${posSuffix}`
        : `${Math.abs(relativeDegCA).toFixed(1)} degCA ${negSuffix}`;

  return {
    id,
    available: true,
    crankAngleDeg: normCrank,
    camAngleDeg,
    referencePoint,
    relativeDegCA,
    relativeLabel,
    thresholdMm,
    detectionMode,
    crossingCount,
    method: 'Sub-degree root-bracketed interpolation with bisection refinement (0.5 degCA scan)',
  };
}

function computeOverlapResult(
  ivo: ValveEventDetail,
  ivc: ValveEventDetail,
  evo: ValveEventDetail,
  evc: ValveEventDetail,
  intakeDurationDegCA: number | null,
  exhaustDurationDegCA: number | null,
  thresholdMm: number,
  detectionMode: ValveTimingDetectionMode
): ValveOverlapResult {
  if (
    !ivo.available ||
    !ivc.available ||
    !evo.available ||
    !evc.available ||
    ivo.crankAngleDeg === null ||
    ivc.crankAngleDeg === null ||
    evo.crankAngleDeg === null ||
    evc.crankAngleDeg === null ||
    intakeDurationDegCA === null ||
    exhaustDurationDegCA === null
  ) {
    return {
      available: false,
      hasOverlap: false,
      overlapDegCA: 0,
      startCrankAngleDeg: null,
      endCrankAngleDeg: null,
      separationGapDegCA: 0,
      thresholdMm,
      detectionMode,
      explanation: 'Valve overlap is unavailable because intake or exhaust threshold crossings were not reached.',
    };
  }

  const ivoCA = ivo.crankAngleDeg;
  const ivcCA = ivc.crankAngleDeg;
  const evoCA = evo.crankAngleDeg;
  const evcCA = evc.crankAngleDeg;

  const distEvoToIvo = normalizeCrankAngleDeg(ivoCA - evoCA);
  const distIvoToEvo = normalizeCrankAngleDeg(evoCA - ivoCA);

  const ivoInsideExhaust = distEvoToIvo < exhaustDurationDegCA - 1e-6;
  const evoInsideIntake = distIvoToEvo < intakeDurationDegCA - 1e-6;

  if (ivoInsideExhaust || evoInsideIntake) {
    const sameStart = distEvoToIvo <= 1e-6 || distEvoToIvo >= 720 - 1e-6;

    if (ivoInsideExhaust && evoInsideIntake && !sameStart) {
      const ovlFromIvo = Math.min(exhaustDurationDegCA - distEvoToIvo, intakeDurationDegCA);
      const endFromIvo = normalizeCrankAngleDeg(ivoCA + ovlFromIvo);
      const ovlFromEvo = Math.min(intakeDurationDegCA - distIvoToEvo, exhaustDurationDegCA);
      const endFromEvo = normalizeCrankAngleDeg(evoCA + ovlFromEvo);

      const midDistIvo = Math.abs(wrapSignedCrankDeg(ivoCA + ovlFromIvo * 0.5));
      const midDistEvo = Math.abs(wrapSignedCrankDeg(evoCA + ovlFromEvo * 0.5));
      const primary =
        midDistIvo <= midDistEvo
          ? { startCA: ivoCA, endCA: endFromIvo }
          : { startCA: evoCA, endCA: endFromEvo };
      const totalOvl = ovlFromIvo + ovlFromEvo;

      return {
        available: true,
        hasOverlap: true,
        overlapDegCA: totalOvl,
        startCrankAngleDeg: primary.startCA,
        endCrankAngleDeg: primary.endCA,
        separationGapDegCA: 0,
        thresholdMm,
        detectionMode,
        explanation: `Intake and exhaust valves are simultaneously open above ${thresholdMm.toFixed(2)} mm for ${totalOvl.toFixed(1)} degCA total (primary TDC window ${primary.startCA.toFixed(1)} to ${primary.endCA.toFixed(1)} degCA).`,
      };
    }

    const startCA = ivoInsideExhaust ? ivoCA : evoCA;
    const ovl = ivoInsideExhaust
      ? Math.min(exhaustDurationDegCA - distEvoToIvo, intakeDurationDegCA)
      : Math.min(intakeDurationDegCA - distIvoToEvo, exhaustDurationDegCA);
    const endCA = normalizeCrankAngleDeg(startCA + ovl);

    return {
      available: true,
      hasOverlap: true,
      overlapDegCA: ovl,
      startCrankAngleDeg: startCA,
      endCrankAngleDeg: endCA,
      separationGapDegCA: 0,
      thresholdMm,
      detectionMode,
      explanation: `Intake and exhaust valves are simultaneously open above ${thresholdMm.toFixed(2)} mm for ${ovl.toFixed(1)} degCA (${startCA.toFixed(1)} to ${endCA.toFixed(1)} degCA).`,
    };
  }

  const rawGapEvcToIvo = normalizeCrankAngleDeg(ivoCA - evcCA);
  const rawGapIvcToEvo = normalizeCrankAngleDeg(evoCA - ivcCA);
  const gapEvcToIvo = rawGapEvcToIvo >= 720 - 1e-6 ? 0 : rawGapEvcToIvo;
  const gapIvcToEvo = rawGapIvcToEvo >= 720 - 1e-6 ? 0 : rawGapIvcToEvo;
  const separationGap = Math.min(gapEvcToIvo, gapIvcToEvo);

  if (separationGap <= 1e-6) {
    const tangentAtTdcOverlap = gapEvcToIvo <= 1e-6;
    return {
      available: true,
      hasOverlap: false,
      overlapDegCA: 0,
      startCrankAngleDeg: null,
      endCrankAngleDeg: null,
      separationGapDegCA: 0,
      thresholdMm,
      detectionMode,
      explanation: tangentAtTdcOverlap
        ? `Zero valve overlap at ${thresholdMm.toFixed(2)} mm threshold: exhaust closes at ${evcCA.toFixed(1)} degCA (${evc.relativeLabel}) as intake opens at ${ivoCA.toFixed(1)} degCA (${ivo.relativeLabel}).`
        : `Zero valve overlap at ${thresholdMm.toFixed(2)} mm threshold: intake closes at ${ivcCA.toFixed(1)} degCA (${ivc.relativeLabel}) as exhaust opens at ${evoCA.toFixed(1)} degCA (${evo.relativeLabel}).`,
    };
  }

  const closerAtEvcToIvo = gapEvcToIvo <= gapIvcToEvo;
  return {
    available: true,
    hasOverlap: false,
    overlapDegCA: 0,
    startCrankAngleDeg: null,
    endCrankAngleDeg: null,
    separationGapDegCA: separationGap,
    thresholdMm,
    detectionMode,
    explanation: closerAtEvcToIvo
      ? `No valve overlap at ${thresholdMm.toFixed(2)} mm threshold: exhaust closes at ${evcCA.toFixed(1)} degCA (${evc.relativeLabel}), leaving a ${separationGap.toFixed(1)} degCA closed-valve separation before intake opens at ${ivoCA.toFixed(1)} degCA (${ivo.relativeLabel}).`
      : `No valve overlap at ${thresholdMm.toFixed(2)} mm threshold: intake closes at ${ivcCA.toFixed(1)} degCA (${ivc.relativeLabel}), leaving a ${separationGap.toFixed(1)} degCA closed-valve separation before exhaust opens at ${evoCA.toFixed(1)} degCA (${evo.relativeLabel}).`,
  };
}

function computeCenterlineResult(
  ivo: ValveEventDetail,
  ivc: ValveEventDetail,
  evo: ValveEventDetail,
  evc: ValveEventDetail,
  intakeDurationDegCA: number | null,
  exhaustDurationDegCA: number | null,
  intakePeakCrankAngleDeg: number | null,
  exhaustPeakCrankAngleDeg: number | null
): ValveCenterlineResult {
  if (
    !ivo.available ||
    !ivc.available ||
    !evo.available ||
    !evc.available ||
    ivo.crankAngleDeg === null ||
    evo.crankAngleDeg === null ||
    intakeDurationDegCA === null ||
    exhaustDurationDegCA === null ||
    intakePeakCrankAngleDeg === null ||
    exhaustPeakCrankAngleDeg === null
  ) {
    return {
      available: false,
      iclDegCA: null,
      eclDegCA: null,
      iclCycleCrankDeg: null,
      eclCycleCrankDeg: null,
      lsaDegCam: null,
      method: 'Unavailable at active threshold',
      isIntakeAsymmetric: false,
      isExhaustAsymmetric: false,
      intakeAsymmetryDegCA: 0,
      exhaustAsymmetryDegCA: 0,
    };
  }

  const inMidpointCA = normalizeCrankAngleDeg(ivo.crankAngleDeg + intakeDurationDegCA * 0.5);
  const exMidpointCA = normalizeCrankAngleDeg(evo.crankAngleDeg + exhaustDurationDegCA * 0.5);

  const rawInAsym = wrapSignedCrankDeg(inMidpointCA - intakePeakCrankAngleDeg);
  const rawExAsym = wrapSignedCrankDeg(exMidpointCA - exhaustPeakCrankAngleDeg);
  const intakeAsymmetryDegCA = Math.abs(rawInAsym) < 1e-4 ? 0 : rawInAsym;
  const exhaustAsymmetryDegCA = Math.abs(rawExAsym) < 1e-4 ? 0 : rawExAsym;

  const isIntakeAsymmetric = Math.abs(intakeAsymmetryDegCA) > SYMMETRY_TOLERANCE_DEG_CA;
  const isExhaustAsymmetric = Math.abs(exhaustAsymmetryDegCA) > SYMMETRY_TOLERANCE_DEG_CA;

  const iclCycleCrankDeg = isIntakeAsymmetric ? intakePeakCrankAngleDeg : inMidpointCA;
  const eclCycleCrankDeg = isExhaustAsymmetric ? exhaustPeakCrankAngleDeg : exMidpointCA;

  const iclDegCA = wrapSignedCrankDeg(iclCycleCrankDeg - 0);
  const eclDegCA = wrapSignedCrankDeg(720 - eclCycleCrankDeg);
  const lsaDegCam = ((iclCycleCrankDeg - eclCycleCrankDeg + 720) % 720) / 2;

  const method =
    isIntakeAsymmetric || isExhaustAsymmetric
      ? 'Peak-Lift Profile Centerline (Asymmetric)'
      : 'Equal-Lift Midpoint (Symmetric)';

  return {
    available: true,
    iclDegCA,
    eclDegCA,
    iclCycleCrankDeg,
    eclCycleCrankDeg,
    lsaDegCam,
    method,
    isIntakeAsymmetric,
    isExhaustAsymmetric,
    intakeAsymmetryDegCA,
    exhaustAsymmetryDegCA,
  };
}

function getScanUnavailableReason(scan: SingleLobeCrossingScan): string {
  if (scan.status === 'Not Evaluated') {
    return 'Zero valve lift (not evaluated)';
  }
  if (scan.issueCode?.endsWith('_MISSING_CROSSING')) {
    return 'Valve lift curve lacks complete opening/closing crossings at threshold';
  }
  return 'Threshold exceeds peak valve lift';
}

function evaluateSnapshotAtTrim(
  intakeProfile: CamProfileSample[],
  exhaustProfile: CamProfileSample[],
  baseIclDegCA: number,
  baseEclDegCA: number,
  trimDegCam: number,
  thresholdMm: number,
  detectionMode: ValveTimingDetectionMode
): {
  snapshot: ValveTimingSnapshot;
  inScan: SingleLobeCrossingScan;
  exScan: SingleLobeCrossingScan;
} {
  const trimCA = trimDegCam * 2;
  const inNominalCenterCA = baseIclDegCA + trimCA;
  const exNominalCenterCA = 720 - baseEclDegCA + trimCA;

  const inScan = scanSingleLobeCrossings('Intake', intakeProfile, inNominalCenterCA, thresholdMm);
  const exScan = scanSingleLobeCrossings('Exhaust', exhaustProfile, exNominalCenterCA, thresholdMm);

  const inUnavailableReason = getScanUnavailableReason(inScan);
  const exUnavailableReason = getScanUnavailableReason(exScan);

  const ivo = buildValveEventDetail(
    'IVO',
    inScan.available,
    inScan.openCrankDeg,
    inScan.openCrossingCount,
    thresholdMm,
    detectionMode,
    inUnavailableReason
  );
  const ivc = buildValveEventDetail(
    'IVC',
    inScan.available,
    inScan.closeCrankDeg,
    inScan.closeCrossingCount,
    thresholdMm,
    detectionMode,
    inUnavailableReason
  );
  const evo = buildValveEventDetail(
    'EVO',
    exScan.available,
    exScan.openCrankDeg,
    exScan.openCrossingCount,
    thresholdMm,
    detectionMode,
    exUnavailableReason
  );
  const evc = buildValveEventDetail(
    'EVC',
    exScan.available,
    exScan.closeCrankDeg,
    exScan.closeCrossingCount,
    thresholdMm,
    detectionMode,
    exUnavailableReason
  );

  const intakeDurationDegCA =
    ivo.available && ivc.available && ivo.crankAngleDeg !== null && ivc.crankAngleDeg !== null
      ? normalizeCrankAngleDeg(ivc.crankAngleDeg - ivo.crankAngleDeg)
      : null;
  const intakeDurationDegCam =
    intakeDurationDegCA !== null ? intakeDurationDegCA * 0.5 : null;

  const exhaustDurationDegCA =
    evo.available && evc.available && evo.crankAngleDeg !== null && evc.crankAngleDeg !== null
      ? normalizeCrankAngleDeg(evc.crankAngleDeg - evo.crankAngleDeg)
      : null;
  const exhaustDurationDegCam =
    exhaustDurationDegCA !== null ? exhaustDurationDegCA * 0.5 : null;

  const overlap = computeOverlapResult(
    ivo,
    ivc,
    evo,
    evc,
    intakeDurationDegCA,
    exhaustDurationDegCA,
    thresholdMm,
    detectionMode
  );

  const centerlines = computeCenterlineResult(
    ivo,
    ivc,
    evo,
    evc,
    intakeDurationDegCA,
    exhaustDurationDegCA,
    inScan.peakCrankAngleDeg,
    exScan.peakCrankAngleDeg
  );

  return {
    snapshot: {
      events: { ivo, ivc, evo, evc },
      intakeDurationDegCA,
      intakeDurationDegCam,
      exhaustDurationDegCA,
      exhaustDurationDegCam,
      overlap,
      centerlines,
      intakePeakLiftMm: inScan.peakLiftMm,
      intakePeakCrankAngleDeg: inScan.peakCrankAngleDeg,
      exhaustPeakLiftMm: exScan.peakLiftMm,
      exhaustPeakCrankAngleDeg: exScan.peakCrankAngleDeg,
    },
    inScan,
    exScan,
  };
}

function buildInvalidSnapshot(
  thresholdMm: number,
  detectionMode: ValveTimingDetectionMode
): ValveTimingSnapshot {
  const safeThr = Number.isFinite(thresholdMm) && thresholdMm > 0 ? thresholdMm : 0;
  const unavailableReason = 'Invalid timing input';
  return {
    events: {
      ivo: buildValveEventDetail('IVO', false, null, 0, safeThr, detectionMode, unavailableReason),
      ivc: buildValveEventDetail('IVC', false, null, 0, safeThr, detectionMode, unavailableReason),
      evo: buildValveEventDetail('EVO', false, null, 0, safeThr, detectionMode, unavailableReason),
      evc: buildValveEventDetail('EVC', false, null, 0, safeThr, detectionMode, unavailableReason),
    },
    intakeDurationDegCA: null,
    intakeDurationDegCam: null,
    exhaustDurationDegCA: null,
    exhaustDurationDegCam: null,
    overlap: {
      available: false,
      hasOverlap: false,
      overlapDegCA: 0,
      startCrankAngleDeg: null,
      endCrankAngleDeg: null,
      separationGapDegCA: 0,
      thresholdMm: safeThr,
      detectionMode,
      explanation: 'Valve overlap could not be evaluated due to invalid timing parameters or profile arrays.',
    },
    centerlines: {
      available: false,
      iclDegCA: null,
      eclDegCA: null,
      iclCycleCrankDeg: null,
      eclCycleCrankDeg: null,
      lsaDegCam: null,
      method: 'Invalid timing input',
      isIntakeAsymmetric: false,
      isExhaustAsymmetric: false,
      intakeAsymmetryDegCA: 0,
      exhaustAsymmetryDegCA: 0,
    },
    intakePeakLiftMm: 0,
    intakePeakCrankAngleDeg: null,
    exhaustPeakLiftMm: 0,
    exhaustPeakCrankAngleDeg: null,
  };
}

function hashProfileForCache(profile: CamProfileSample[]): string {
  let sumValve = 0;
  let sumCam = 0;
  let weighted = 0;
  for (let i = 0; i < profile.length; i++) {
    const s = profile[i];
    sumValve += s.valveLiftMm;
    sumCam += s.camLiftMm;
    weighted += (i + 1) * (s.valveLiftMm * 1000 + s.camAngleDeg);
  }
  return `${profile.length}:${sumValve.toFixed(6)}:${sumCam.toFixed(6)}:${weighted.toFixed(4)}`;
}

export function computeValveTimingAnalysis(
  params: CamshaftDesignParams,
  intakeProfile: CamProfileSample[],
  exhaustProfile: CamProfileSample[],
  options?: ValveTimingOptions
): ValveTimingAnalysis {
  const detectionMode: ValveTimingDetectionMode = options?.detectionMode ?? 'checking_height';
  const rawThreshold =
    detectionMode === 'seat'
      ? VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero
      : detectionMode === 'custom_threshold'
        ? options?.customThresholdMm !== undefined
          ? options.customThresholdMm
          : params.checkingLiftMm
        : params.checkingLiftMm;

  const invalidIssues: ValveTimingValidationIssue[] = [];
  const paramValidation = validateCamshaftDesignParams(params);
  if (!paramValidation.valid) {
    for (const issue of paramValidation.issues) {
      invalidIssues.push({
        code: issue.code,
        status: 'Invalid Input',
        message: issue.message,
      });
    }
  }

  if (
    !params ||
    !Number.isFinite(params.lobeSeparationAngleDegCam) ||
    params.lobeSeparationAngleDegCam <= 0 ||
    params.lobeSeparationAngleDegCam >= 360
  ) {
    invalidIssues.push({
      code: 'INVALID_LSA',
      status: 'Invalid Input',
      message: 'Lobe Separation Angle (lobeSeparationAngleDegCam) must be a finite positive camshaft angle.',
    });
  }
  if (!params || !Number.isFinite(params.intakeCenterlineDegCA)) {
    invalidIssues.push({
      code: 'INVALID_ICL',
      status: 'Invalid Input',
      message: 'Intake Centerline (intakeCenterlineDegCA) must be a finite crankshaft angle.',
    });
  }
  if (!params || !Number.isFinite(params.checkingLiftMm) || params.checkingLiftMm <= 0) {
    invalidIssues.push({
      code: 'INVALID_CHECKING_LIFT',
      status: 'Invalid Input',
      message: 'Checking lift height (checkingLiftMm) must be a finite positive distance in millimeters.',
    });
  }
  if (!params || !Number.isFinite(params.lobeAngularTrimDegCam)) {
    invalidIssues.push({
      code: 'INVALID_PHASE_TRIM',
      status: 'Invalid Input',
      message: 'Camshaft phase trim (lobeAngularTrimDegCam) must be a finite camshaft angle.',
    });
  }
  if (
    !params ||
    !Number.isFinite(params.staticCompressionRatio) ||
    params.staticCompressionRatio <= 0
  ) {
    invalidIssues.push({
      code: 'INVALID_COMPRESSION_RATIO',
      status: 'Invalid Input',
      message: 'Static compression ratio (staticCompressionRatio) must be a finite positive value.',
    });
  }
  if (!params || !Number.isFinite(params.strokeMm) || params.strokeMm <= 0) {
    invalidIssues.push({
      code: 'INVALID_STROKE',
      status: 'Invalid Input',
      message: 'Engine stroke (strokeMm) must be a finite positive distance in millimeters.',
    });
  }
  if (!params || !Number.isFinite(params.conRodLengthMm) || params.conRodLengthMm <= 0) {
    invalidIssues.push({
      code: 'INVALID_CON_ROD_LENGTH',
      status: 'Invalid Input',
      message: 'Connecting rod length (conRodLengthMm) must be a finite positive distance in millimeters.',
    });
  }
  if (!Number.isFinite(rawThreshold) || rawThreshold <= 0) {
    invalidIssues.push({
      code: 'INVALID_THRESHOLD',
      status: 'Invalid Input',
      message: 'Active valve lift detection threshold must be a finite value greater than 0 mm.',
    });
  }
  if (!isProfileArrayValid(intakeProfile)) {
    invalidIssues.push({
      code: 'INVALID_INTAKE_PROFILE',
      status: 'Invalid Input',
      message: 'Intake cam profile array is empty or contains non-finite sample values.',
    });
  }
  if (!isProfileArrayValid(exhaustProfile)) {
    invalidIssues.push({
      code: 'INVALID_EXHAUST_PROFILE',
      status: 'Invalid Input',
      message: 'Exhaust cam profile array is empty or contains non-finite sample values.',
    });
  }

  if (invalidIssues.length > 0) {
    const emptySnapshot = buildInvalidSnapshot(rawThreshold, detectionMode);
    const fallbackDcr =
      params && Number.isFinite(params.staticCompressionRatio) && params.staticCompressionRatio > 1
        ? params.staticCompressionRatio
        : Number.NaN;
    return {
      convention: { ...VALVE_TIMING_CONVENTION },
      detectionMode,
      thresholdMm: Number.isFinite(rawThreshold) && rawThreshold > 0 ? rawThreshold : 0,
      validationStatus: 'Invalid Input',
      issues: invalidIssues,
      snapshot: emptySnapshot,
      phaseComparison: {
        phaseShiftDegCam: 0,
        phaseShiftDegCA: 0,
        installedAdvanceDegCam: 0,
        installedAdvanceDegCA: 0,
        direction: 'Straight-Up',
        baseline: emptySnapshot,
        adjusted: emptySnapshot,
        baselineDcr: fallbackDcr,
        adjustedDcr: fallbackDcr,
        lobeShapePreserved: false,
      },
    };
  }

  const cacheKey = [
    detectionMode,
    rawThreshold,
    params.lobeSeparationAngleDegCam,
    params.intakeCenterlineDegCA,
    params.checkingLiftMm,
    params.lobeAngularTrimDegCam,
    params.staticCompressionRatio,
    params.strokeMm,
    params.conRodLengthMm,
    hashProfileForCache(intakeProfile),
    hashProfileForCache(exhaustProfile),
  ].join('|');

  const cached = analysisCache.get(cacheKey);
  if (cached) {
    analysisCache.delete(cacheKey);
    analysisCache.set(cacheKey, cached);
    return cached;
  }

  const baseIclDegCA = params.intakeCenterlineDegCA;
  const baseEclDegCA = params.lobeSeparationAngleDegCam * 2 - baseIclDegCA;
  const trimCam = params.lobeAngularTrimDegCam === 0 ? 0 : params.lobeAngularTrimDegCam;

  const baselineEval = evaluateSnapshotAtTrim(
    intakeProfile,
    exhaustProfile,
    baseIclDegCA,
    baseEclDegCA,
    0,
    rawThreshold,
    detectionMode
  );
  const adjustedEval =
    Math.abs(trimCam) < 1e-12
      ? baselineEval
      : evaluateSnapshotAtTrim(
          intakeProfile,
          exhaustProfile,
          baseIclDegCA,
          baseEclDegCA,
          trimCam,
          rawThreshold,
          detectionMode
        );

  const issues: ValveTimingValidationIssue[] = [];
  if (adjustedEval.inScan.status !== 'Valid' && adjustedEval.inScan.issueCode && adjustedEval.inScan.issueMessage) {
    issues.push({
      code: adjustedEval.inScan.issueCode,
      status: adjustedEval.inScan.status,
      message: adjustedEval.inScan.issueMessage,
    });
  }
  if (adjustedEval.exScan.status !== 'Valid' && adjustedEval.exScan.issueCode && adjustedEval.exScan.issueMessage) {
    issues.push({
      code: adjustedEval.exScan.issueCode,
      status: adjustedEval.exScan.status,
      message: adjustedEval.exScan.issueMessage,
    });
  }

  let validationStatus: ValveTimingValidationStatus = 'Valid';
  if (issues.some((i) => i.status === 'Warning')) {
    validationStatus = 'Warning';
  } else if (issues.some((i) => i.status === 'Not Evaluated')) {
    validationStatus = 'Not Evaluated';
  }

  // Evaluate Dynamic Compression Ratio from seat (0.01 mm) IVC for both baseline and adjusted cam phase
  const seatThr = VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero;
  const baselineSeatIvc =
    Math.abs(rawThreshold - seatThr) < 1e-9
      ? baselineEval.snapshot.events.ivc.crankAngleDeg
      : scanSingleLobeCrossings('Intake', intakeProfile, baseIclDegCA, seatThr).closeCrankDeg;
  const adjustedSeatIvc =
    Math.abs(trimCam) < 1e-12
      ? baselineSeatIvc
      : Math.abs(rawThreshold - seatThr) < 1e-9
        ? adjustedEval.snapshot.events.ivc.crankAngleDeg
        : scanSingleLobeCrossings('Intake', intakeProfile, baseIclDegCA + trimCam * 2, seatThr)
            .closeCrankDeg;

  const baselineDcr = computeDynamicCompressionRatioFromIvc(
    params.staticCompressionRatio,
    params.strokeMm,
    params.conRodLengthMm,
    baselineSeatIvc
  );
  const adjustedDcr = computeDynamicCompressionRatioFromIvc(
    params.staticCompressionRatio,
    params.strokeMm,
    params.conRodLengthMm,
    adjustedSeatIvc
  );

  const phaseShiftDegCam = trimCam === 0 ? 0 : trimCam;
  const phaseShiftDegCA = trimCam === 0 ? 0 : trimCam * 2;
  const installedAdvanceDegCam = trimCam === 0 ? 0 : -trimCam;
  const installedAdvanceDegCA = trimCam === 0 ? 0 : -trimCam * 2;
  const direction: ValveTimingPhaseComparison['direction'] =
    Math.abs(trimCam) < 1e-6 ? 'Straight-Up' : trimCam < 0 ? 'Advanced' : 'Retarded';

  const phaseComparison: ValveTimingPhaseComparison = {
    phaseShiftDegCam,
    phaseShiftDegCA,
    installedAdvanceDegCam,
    installedAdvanceDegCA,
    direction,
    baseline: baselineEval.snapshot,
    adjusted: adjustedEval.snapshot,
    baselineDcr,
    adjustedDcr,
    lobeShapePreserved: true,
  };

  const result: ValveTimingAnalysis = {
    convention: { ...VALVE_TIMING_CONVENTION },
    detectionMode,
    thresholdMm: rawThreshold,
    validationStatus,
    issues,
    snapshot: adjustedEval.snapshot,
    phaseComparison,
  };

  if (analysisCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = analysisCache.keys().next().value;
    if (oldestKey !== undefined) {
      analysisCache.delete(oldestKey);
    }
  }
  analysisCache.set(cacheKey, result);

  return result;
}
