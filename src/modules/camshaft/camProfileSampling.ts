import type { CamProfileSample } from './types';

const DEG2RAD = Math.PI / 180;

function fritschCarlsonSegmentTangents(
  yPrev: number,
  y0: number,
  y1: number,
  yNext: number,
  hPrev: number,
  hCurr: number,
  hNext: number
): [number, number] {
  const dPrev = (y0 - yPrev) / Math.max(1e-6, hPrev);
  const dCurr = (y1 - y0) / Math.max(1e-6, hCurr);
  const dNext = (yNext - y1) / Math.max(1e-6, hNext);

  let m0 = dPrev * dCurr <= 0 ? 0 : 0.5 * (dPrev + dCurr);
  let m1 = dCurr * dNext <= 0 ? 0 : 0.5 * (dCurr + dNext);

  if (Math.abs(dCurr) < 1e-12) {
    return [0, 0];
  }

  const a = m0 / dCurr;
  const b = m1 / dCurr;
  const mag = Math.hypot(a, b);
  if (mag > 3) {
    const s = 3 / mag;
    m0 = s * a * dCurr;
    m1 = s * b * dCurr;
  }

  return [m0 * hCurr, m1 * hCurr];
}

/**
 * Sample a periodic cam profile at any signed lobe-local angle `signedLobeDegCam`
 * (`[-180..+180) degCam`, 0 = nominal lobe nose).
 * Supports arbitrary profile lengths (`360`, `720`, `1440`, non-uniform sorted grids),
 * handles positive/negative wrap seams cleanly without interpolating across `-180 -> +179`,
 * and uses periodic cubic Hermite interpolation (`h00, h10, h01, h11`) so interpolated
 * displacement and velocity remain strictly consistent across sample intervals.
 */
export function sampleCamProfileAtDegCam(
  profile: CamProfileSample[],
  signedLobeDegCam: number
): CamProfileSample {
  const n = profile.length;
  if (n === 0) {
    throw new Error('Cam profile array is empty');
  }
  if (!Number.isFinite(signedLobeDegCam)) {
    throw new RangeError('signedLobeDegCam must be a finite camshaft angle');
  }

  const wrapped360 = (((signedLobeDegCam + 180) % 360) + 360) % 360;
  const rawCanonical = wrapped360 - 180;
  const camAngleDeg = Math.abs(rawCanonical) < 1e-12 ? 0 : rawCanonical;
  const crankAngleDeg = Math.abs(camAngleDeg * 2) < 1e-12 ? 0 : camAngleDeg * 2;

  if (n === 1) {
    return {
      ...profile[0],
      camAngleDeg,
      crankAngleDeg,
    };
  }

  const expectedStepDeg = 360 / n;
  const isUniformGrid =
    Math.abs(profile[0].camAngleDeg - -180) < 1e-4 &&
    Math.abs(profile[1].camAngleDeg - (-180 + expectedStepDeg)) < 1e-4 &&
    Math.abs(profile[n - 1].camAngleDeg - (180 - expectedStepDeg)) < 1e-4;

  let i0: number;
  let i1: number;
  let iPrev: number;
  let iNext: number;
  let t = 0;
  let dThetaDeg = expectedStepDeg;
  let dThetaPrevDeg = expectedStepDeg;
  let dThetaNextDeg = expectedStepDeg;

  if (isUniformGrid) {
    const pos = (wrapped360 / 360) * n;
    const baseIdx = Math.floor(pos);
    i0 = ((baseIdx % n) + n) % n;
    i1 = (i0 + 1) % n;
    iPrev = (i0 - 1 + n) % n;
    iNext = (i1 + 1) % n;
    t = pos - baseIdx;
  } else {
    if (camAngleDeg < profile[0].camAngleDeg || camAngleDeg >= profile[n - 1].camAngleDeg) {
      i0 = n - 1;
      i1 = 0;
      const seamSpan = profile[0].camAngleDeg + 360 - profile[n - 1].camAngleDeg;
      dThetaDeg = Math.max(1e-6, seamSpan);
      const offset =
        camAngleDeg >= profile[n - 1].camAngleDeg
          ? camAngleDeg - profile[n - 1].camAngleDeg
          : camAngleDeg + 360 - profile[n - 1].camAngleDeg;
      t = Math.max(0, Math.min(1, offset / dThetaDeg));
    } else {
      let lo = 0;
      let hi = n - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (profile[mid].camAngleDeg <= camAngleDeg) lo = mid;
        else hi = mid;
      }
      i0 = lo;
      i1 = hi;
      dThetaDeg = Math.max(1e-6, profile[i1].camAngleDeg - profile[i0].camAngleDeg);
      t = Math.max(0, Math.min(1, (camAngleDeg - profile[i0].camAngleDeg) / dThetaDeg));
    }
    iPrev = (i0 - 1 + n) % n;
    iNext = (i1 + 1) % n;
    dThetaPrevDeg =
      i0 === 0
        ? Math.max(1e-6, profile[0].camAngleDeg + 360 - profile[n - 1].camAngleDeg)
        : Math.max(1e-6, profile[i0].camAngleDeg - profile[iPrev].camAngleDeg);
    dThetaNextDeg =
      i1 === n - 1
        ? Math.max(1e-6, profile[0].camAngleDeg + 360 - profile[n - 1].camAngleDeg)
        : Math.max(1e-6, profile[iNext].camAngleDeg - profile[i1].camAngleDeg);
  }

  const sPrev = profile[iPrev];
  const s0 = profile[i0];
  const s1 = profile[i1];
  const sNext = profile[iNext];

  if (t < 1e-9 || i0 === i1) {
    return {
      ...s0,
      camAngleDeg,
      crankAngleDeg,
    };
  }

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

  const dThetaRad = dThetaDeg * DEG2RAD;
  const dPrevRad = dThetaPrevDeg * DEG2RAD;
  const dNextRad = dThetaNextDeg * DEG2RAD;

  // 1. Cam lobe lift & strictly consistent derivative velocity via cubic Hermite
  let camLiftMm = 0;
  let camVelMmPerRad = 0;
  const v0Finite = Number.isFinite(s0.camVelMmPerRad);
  const v1Finite = Number.isFinite(s1.camVelMmPerRad);
  const p0Cam = s0.camLiftMm;
  const p1Cam = s1.camLiftMm;
  if (
    !(
      p0Cam <= 1e-12 &&
      p1Cam <= 1e-12 &&
      Math.abs(s0.camVelMmPerRad) < 1e-9 &&
      Math.abs(s1.camVelMmPerRad) < 1e-9
    )
  ) {
    const v0 = v0Finite
      ? s0.camVelMmPerRad
      : (s1.camLiftMm - sPrev.camLiftMm) / Math.max(1e-7, dThetaRad + dPrevRad);
    const v1 = v1Finite
      ? s1.camVelMmPerRad
      : (sNext.camLiftMm - s0.camLiftMm) / Math.max(1e-7, dThetaRad + dNextRad);
    const m0 = v0 * dThetaRad;
    const m1 = v1 * dThetaRad;
    const liftInterp = h00 * p0Cam + h10 * m0 + h01 * p1Cam + h11 * m1;
    if (liftInterp <= 0 && p0Cam <= 1e-12 && p1Cam <= 1e-12) {
      camLiftMm = 0;
      camVelMmPerRad = 0;
    } else {
      camLiftMm = Math.max(0, liftInterp);
      camVelMmPerRad = (dh00 * p0Cam + dh10 * m0 + dh01 * p1Cam + dh11 * m1) / dThetaRad;
    }
  }
  const camVelMmPerDeg = camVelMmPerRad * DEG2RAD;

  // 2. Net valve lift via Fritsch-Carlson monotone Hermite (prevents overshoot across lash corners)
  let valveLiftMm = 0;
  if (s0.valveLiftMm > 1e-12 || s1.valveLiftMm > 1e-12) {
    const [mv0, mv1] = fritschCarlsonSegmentTangents(
      sPrev.valveLiftMm,
      s0.valveLiftMm,
      s1.valveLiftMm,
      sNext.valveLiftMm,
      dPrevRad,
      dThetaRad,
      dNextRad
    );
    valveLiftMm = Math.max(0, h00 * s0.valveLiftMm + h10 * mv0 + h01 * s1.valveLiftMm + h11 * mv1);
  }

  // 3. Conjugate Cartesian profile coordinates via smooth periodic Catmull-Rom Hermite
  const spanPrevCurr = Math.max(1e-6, dThetaPrevDeg + dThetaDeg);
  const spanCurrNext = Math.max(1e-6, dThetaDeg + dThetaNextDeg);
  const tx0 = ((s1.camXMm - sPrev.camXMm) / spanPrevCurr) * dThetaDeg;
  const tx1 = ((sNext.camXMm - s0.camXMm) / spanCurrNext) * dThetaDeg;
  const ty0 = ((s1.camYMm - sPrev.camYMm) / spanPrevCurr) * dThetaDeg;
  const ty1 = ((sNext.camYMm - s0.camYMm) / spanCurrNext) * dThetaDeg;
  const camXMm = h00 * s0.camXMm + h10 * tx0 + h01 * s1.camXMm + h11 * tx1;
  const camYMm = h00 * s0.camYMm + h10 * ty0 + h01 * s1.camYMm + h11 * ty1;

  // 4. Signed curvature kappa = 1 / rho interpolation prevents infinity pole artifacts
  const kPitch0 = Math.abs(s0.pitchCurvatureRadiusMm) > 1e-5 ? 1 / s0.pitchCurvatureRadiusMm : 0;
  const kPitch1 = Math.abs(s1.pitchCurvatureRadiusMm) > 1e-5 ? 1 / s1.pitchCurvatureRadiusMm : 0;
  const kPitch = kPitch0 + (kPitch1 - kPitch0) * t;
  const pitchCurvatureRadiusMm =
    Math.abs(kPitch) < 1e-4 ? (kPitch >= 0 ? 9999 : -9999) : 1 / kPitch;

  const kCam0 = Math.abs(s0.camCurvatureRadiusMm) > 1e-5 ? 1 / s0.camCurvatureRadiusMm : 0;
  const kCam1 = Math.abs(s1.camCurvatureRadiusMm) > 1e-5 ? 1 / s1.camCurvatureRadiusMm : 0;
  const kCam = kCam0 + (kCam1 - kCam0) * t;
  const camCurvatureRadiusMm =
    Math.abs(kCam) < 1e-4 ? (kCam >= 0 ? 9999 : -9999) : 1 / kCam;

  const lerp = (a: number, b: number) => a + (b - a) * t;

  return {
    camAngleDeg,
    crankAngleDeg,
    camLiftMm,
    valveLiftMm,
    camVelMmPerRad,
    camVelMmPerDeg,
    valveVelMs: lerp(s0.valveVelMs, s1.valveVelMs),
    camAccelMmPerRad2: lerp(s0.camAccelMmPerRad2, s1.camAccelMmPerRad2),
    valveAccelMs2: lerp(s0.valveAccelMs2, s1.valveAccelMs2),
    valveAccelG: lerp(s0.valveAccelG, s1.valveAccelG),
    camJerkMmPerRad3: lerp(s0.camJerkMmPerRad3, s1.camJerkMmPerRad3),
    valveJerkMs3: lerp(s0.valveJerkMs3, s1.valveJerkMs3),
    numVelMmPerRad: lerp(s0.numVelMmPerRad, s1.numVelMmPerRad),
    numAccelMmPerRad2: lerp(s0.numAccelMmPerRad2, s1.numAccelMmPerRad2),
    pressureAngleDeg: lerp(s0.pressureAngleDeg, s1.pressureAngleDeg),
    pitchCurvatureRadiusMm,
    camCurvatureRadiusMm,
    camXMm,
    camYMm,
    springForceN: lerp(s0.springForceN, s1.springForceN),
    inertiaForceN: lerp(s0.inertiaForceN, s1.inertiaForceN),
    contactForceN: lerp(s0.contactForceN, s1.contactForceN),
    hertzStressMPa: lerp(s0.hertzStressMPa, s1.hertzStressMPa),
  };
}
