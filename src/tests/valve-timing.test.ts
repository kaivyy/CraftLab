import { describe, expect, it } from 'vitest';
import {
  VALVE_TIMING_STANDARD_THRESHOLDS_MM,
  camToCrankAngleDeg,
  computeDynamicCompressionRatioFromIvc,
  computeValveTimingAnalysis,
  crankToCamAngleDeg,
  evaluateValveLiftAtCrankAngle,
  getFourStrokeAtCrankAngle,
  normalizeCamAngleDeg,
  normalizeCrankAngleDeg,
  wrapSignedCrankDeg,
} from '@/modules/camshaft/valveTiming';
import { evaluateNormalizedMotion, synthesizeLobeProfile } from '@/modules/camshaft/camMath';
import { CAMSHAFT_PRESETS, DEFAULT_CAMSHAFT_PARAMS } from '@/modules/camshaft/presets';
import { INDONESIA_CAMSHAFT_PRESETS } from '@/modules/camshaft/indonesiaEngineCatalog';
import type { CamMotionLawId, CamProfileSample, CamshaftDesignParams } from '@/modules/camshaft/types';

function makeSyntheticLobeProfile(options: {
  seatDurationDegCA: number;
  camLiftMm: number;
  rockerRatio?: number;
  lashMm?: number;
  closingDurationRatio?: number;
  motionLaw?: CamMotionLawId;
  steps?: number;
}): CamProfileSample[] {
  const {
    seatDurationDegCA,
    camLiftMm,
    rockerRatio = 1.0,
    lashMm = 0,
    closingDurationRatio = 1.0,
    motionLaw = 'shm',
    steps = 360,
  } = options;

  const seatDurCam = seatDurationDegCA * 0.5;
  const betaOpen = seatDurCam / (1 + closingDurationRatio);
  const betaClose = (seatDurCam * closingDurationRatio) / (1 + closingDurationRatio);
  const stepDeg = 360 / steps;
  const samples: CamProfileSample[] = [];

  for (let i = 0; i < steps; i++) {
    const camAngleDeg = -180 + i * stepDeg;
    let s = 0;
    let vDeg = 0;
    if (camLiftMm > 0 && seatDurCam > 0) {
      if (camAngleDeg < 0 && camAngleDeg > -betaOpen) {
        const u = (camAngleDeg + betaOpen) / betaOpen;
        const m = evaluateNormalizedMotion(motionLaw, u);
        s = camLiftMm * m.y;
        vDeg = (camLiftMm / betaOpen) * m.yp;
      } else if (camAngleDeg >= 0 && camAngleDeg < betaClose) {
        const u = (betaClose - camAngleDeg) / betaClose;
        const m = evaluateNormalizedMotion(motionLaw, u);
        s = camLiftMm * m.y;
        vDeg = -(camLiftMm / betaClose) * m.yp;
      }
    }
    const valveLiftMm = Math.max(0, s * rockerRatio - lashMm);
    samples.push({
      camAngleDeg,
      crankAngleDeg: camAngleDeg * 2,
      camLiftMm: s,
      valveLiftMm,
      camVelMmPerRad: vDeg * (180 / Math.PI),
      camVelMmPerDeg: vDeg,
      valveVelMs: 0,
      camAccelMmPerRad2: 0,
      valveAccelMs2: 0,
      valveAccelG: 0,
      camJerkMmPerRad3: 0,
      valveJerkMs3: 0,
      numVelMmPerRad: 0,
      numAccelMmPerRad2: 0,
      pressureAngleDeg: 0,
      pitchCurvatureRadiusMm: 18,
      camCurvatureRadiusMm: 18,
      camXMm: 18 * Math.cos((camAngleDeg * Math.PI) / 180),
      camYMm: 18 * Math.sin((camAngleDeg * Math.PI) / 180),
      springForceN: 250,
      inertiaForceN: 0,
      contactForceN: 250,
      hertzStressMPa: 400,
    });
  }

  return samples;
}

describe('Authoritative Valve Timing Kernel (valveTiming.ts)', () => {
  it('exports exact industry standard valve lift thresholds in millimeters', () => {
    expect(VALVE_TIMING_STANDARD_THRESHOLDS_MM).toEqual({
      seat_zero: 0.01,
      euro_service: 0.1,
      sae_j604_seat: 0.1524,
      jis_oem: 1.0,
      sae_050: 1.27,
    });
  });

  it('normalizes crank and cam angles, wraps signed crank offsets, and round-trips cam/crank conversions', () => {
    expect(normalizeCrankAngleDeg(0)).toBe(0);
    expect(normalizeCrankAngleDeg(720)).toBe(0);
    expect(normalizeCrankAngleDeg(-720)).toBe(0);
    expect(Object.is(normalizeCrankAngleDeg(-720), -0)).toBe(false);
    expect(normalizeCrankAngleDeg(-30)).toBeCloseTo(690, 8);
    expect(normalizeCrankAngleDeg(750)).toBeCloseTo(30, 8);
    expect(normalizeCrankAngleDeg(1470.5)).toBeCloseTo(30.5, 8);
    expect(Number.isNaN(normalizeCrankAngleDeg(Number.NaN))).toBe(true);
    expect(Number.isNaN(normalizeCrankAngleDeg(Number.POSITIVE_INFINITY))).toBe(true);
    expect(Number.isNaN(normalizeCrankAngleDeg(Number.NEGATIVE_INFINITY))).toBe(true);

    expect(normalizeCamAngleDeg(0)).toBe(0);
    expect(normalizeCamAngleDeg(360)).toBe(0);
    expect(normalizeCamAngleDeg(-15)).toBeCloseTo(345, 8);
    expect(normalizeCamAngleDeg(375.25)).toBeCloseTo(15.25, 8);
    expect(Number.isNaN(normalizeCamAngleDeg(Number.NaN))).toBe(true);

    expect(wrapSignedCrankDeg(0)).toBe(0);
    expect(wrapSignedCrankDeg(360)).toBe(360);
    expect(wrapSignedCrankDeg(-360)).toBe(360);
    expect(wrapSignedCrankDeg(360.5)).toBeCloseTo(-359.5, 8);
    expect(wrapSignedCrankDeg(710)).toBeCloseTo(-10, 8);
    expect(wrapSignedCrankDeg(-710)).toBeCloseTo(10, 8);
    expect(Number.isNaN(wrapSignedCrankDeg(Number.POSITIVE_INFINITY))).toBe(true);

    for (const phase of [-12.5, 0, 54, 185.25]) {
      for (const crank of [0, 17.4, 180, 359.9, 512.8, 705.6]) {
        const cam = crankToCamAngleDeg(crank, phase);
        expect(cam).toBeGreaterThanOrEqual(0);
        expect(cam).toBeLessThan(360);
        const backToCrank = camToCrankAngleDeg(cam, phase);
        expect(backToCrank).toBeCloseTo(crank, 8);
      }
    }
    expect(crankToCamAngleDeg(220)).toBeCloseTo(110, 8);
    expect(camToCrankAngleDeg(110)).toBeCloseTo(220, 8);
  });

  it('achieves < 0.05 degCA sub-degree interpolation accuracy against analytical SHM crossings', () => {
    const h = 10.0;
    const seatDurCA = 260;
    const halfDurCam = seatDurCA * 0.25; // 65 degCam
    const icl = 107.3;
    const lsa = 109.5;
    const ecl = 2 * lsa - icl; // 111.7 degCA BTDC
    const thr = 1.27;

    // Exact SHM root: 0.5 * h * (1 - cos(pi * u)) = thr => u = arccos(1 - 2*thr/h) / pi
    const uExact = Math.acos(1 - (2 * thr) / h) / Math.PI;
    const halfSpanAtThrCA = (1 - uExact) * halfDurCam * 2;
    const expectedIvo = normalizeCrankAngleDeg(icl - halfSpanAtThrCA);
    const expectedIvc = normalizeCrankAngleDeg(icl + halfSpanAtThrCA);
    const expectedEvo = normalizeCrankAngleDeg(720 - ecl - halfSpanAtThrCA);
    const expectedEvc = normalizeCrankAngleDeg(720 - ecl + halfSpanAtThrCA);

    const intakeProfile = makeSyntheticLobeProfile({
      seatDurationDegCA: seatDurCA,
      camLiftMm: h,
      motionLaw: 'shm',
      steps: 360,
    });
    const exhaustProfile = makeSyntheticLobeProfile({
      seatDurationDegCA: seatDurCA,
      camLiftMm: h,
      motionLaw: 'shm',
      steps: 360,
    });

    const params: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: lsa,
      intakeCenterlineDegCA: icl,
      checkingLiftMm: thr,
      lobeAngularTrimDegCam: 0,
    };

    const vt = computeValveTimingAnalysis(params, intakeProfile, exhaustProfile, {
      detectionMode: 'checking_height',
    });

    expect(vt.validationStatus).toBe('Valid');
    expect(vt.issues).toHaveLength(0);
    expect(vt.snapshot.events.ivo.available).toBe(true);
    expect(Math.abs(wrapSignedCrankDeg((vt.snapshot.events.ivo.crankAngleDeg ?? 0) - expectedIvo))).toBeLessThan(0.05);
    expect(Math.abs(wrapSignedCrankDeg((vt.snapshot.events.ivc.crankAngleDeg ?? 0) - expectedIvc))).toBeLessThan(0.05);
    expect(Math.abs(wrapSignedCrankDeg((vt.snapshot.events.evo.crankAngleDeg ?? 0) - expectedEvo))).toBeLessThan(0.05);
    expect(Math.abs(wrapSignedCrankDeg((vt.snapshot.events.evc.crankAngleDeg ?? 0) - expectedEvc))).toBeLessThan(0.05);

    // Ensure sub-degree fractional precision rather than integer/nearest-sample rounding
    const ivoFrac = Math.abs((vt.snapshot.events.ivo.crankAngleDeg ?? 0) % 1);
    expect(ivoFrac).toBeGreaterThan(0.05);
    expect(ivoFrac).toBeLessThan(0.95);
  });

  it('detects 0/720 wrap crossings including BTDC/ATDC IVO (Toyota 1NZ-FE) and ATDC/BTDC EVC (Toyota 2GD-FTV Diesel)', () => {
    // 1. High-overlap V8 Drag cam: IVO BTDC in [540..720), EVC ATDC in (0..180)
    const dragPreset = CAMSHAFT_PRESETS.find((p) => p.id === 'drag_pro_v8_ohv')!;
    const dragIn = synthesizeLobeProfile(dragPreset.params, 'intake', 360);
    const dragEx = synthesizeLobeProfile(dragPreset.params, 'exhaust', 360);
    const dragVt = computeValveTimingAnalysis(dragPreset.params, dragIn, dragEx);

    expect(dragVt.validationStatus).toBe('Valid');
    expect(dragVt.snapshot.events.ivo.crankAngleDeg!).toBeGreaterThan(680);
    expect(dragVt.snapshot.events.ivo.crankAngleDeg!).toBeLessThan(720);
    expect(dragVt.snapshot.events.ivo.relativeDegCA!).toBeGreaterThan(0);
    expect(dragVt.snapshot.events.ivo.relativeLabel).toMatch(/BTDC$/);
    expect(dragVt.snapshot.events.evc.crankAngleDeg!).toBeGreaterThan(0);
    expect(dragVt.snapshot.events.evc.crankAngleDeg!).toBeLessThan(60);
    expect(dragVt.snapshot.events.evc.relativeDegCA!).toBeGreaterThan(0);
    expect(dragVt.snapshot.events.evc.relativeLabel).toMatch(/ATDC$/);
    expect(dragVt.snapshot.events.ivc.relativeLabel).toMatch(/ABDC$/);
    expect(dragVt.snapshot.events.evo.relativeLabel).toMatch(/BBDC$/);

    // 2. Toyota 1NZ-FE VVT-i full retard: IVO = -7 deg BTDC = 7 deg ATDC (in (0..90]), IVC = 52 deg ABDC
    const yarisPreset = INDONESIA_CAMSHAFT_PRESETS.find((p) => p.id === 'toyota_1nzfe_yaris_vios')!;
    const yarisRetardedParams: CamshaftDesignParams = {
      ...yarisPreset.params,
      // Keep exhaust at ECL = 110 BTDC (EVO 42 BBDC, EVC 2 ATDC) and retard intake centerline to 119.5 ATDC
      intakeCenterlineDegCA: 119.5,
      lobeSeparationAngleDegCam: (119.5 + 110) * 0.5,
      checkingLiftMm: 1.0,
    };
    const yarisIn = synthesizeLobeProfile(yarisRetardedParams, 'intake', 360);
    const yarisEx = synthesizeLobeProfile(yarisRetardedParams, 'exhaust', 360);
    const yarisVt = computeValveTimingAnalysis(yarisRetardedParams, yarisIn, yarisEx, {
      detectionMode: 'checking_height',
    });

    expect(yarisVt.snapshot.events.ivo.crankAngleDeg!).toBeCloseTo(7.0, 0);
    expect(yarisVt.snapshot.events.ivo.relativeDegCA!).toBeCloseTo(-7.0, 0);
    expect(yarisVt.snapshot.events.ivo.relativeLabel).toContain('ATDC');
    expect(yarisVt.snapshot.events.ivc.relativeDegCA!).toBeCloseTo(52.0, 0);
    expect(yarisVt.snapshot.events.ivc.relativeLabel).toContain('ABDC');

    // 3. Toyota 2GD-FTV 2.4L Diesel @ 1.00 mm: ATDC IVO (~2 deg ATDC) AND BTDC EVC (~8 deg BTDC in [540..720))
    const dieselPreset = INDONESIA_CAMSHAFT_PRESETS.find((p) => p.id === 'toyota_2gdftv_innova_fortuner')!;
    const dieselIn = synthesizeLobeProfile(dieselPreset.params, 'intake', 360);
    const dieselEx = synthesizeLobeProfile(dieselPreset.params, 'exhaust', 360);
    const dieselVt = computeValveTimingAnalysis(dieselPreset.params, dieselIn, dieselEx, {
      detectionMode: 'checking_height',
    });

    expect(dieselVt.snapshot.events.ivo.crankAngleDeg!).toBeGreaterThan(0);
    expect(dieselVt.snapshot.events.ivo.crankAngleDeg!).toBeLessThan(15);
    expect(dieselVt.snapshot.events.ivo.relativeDegCA!).toBeLessThan(0);
    expect(dieselVt.snapshot.events.ivo.relativeLabel).toMatch(/ATDC$/);

    expect(dieselVt.snapshot.events.evc.crankAngleDeg!).toBeGreaterThan(700);
    expect(dieselVt.snapshot.events.evc.crankAngleDeg!).toBeLessThan(720);
    expect(dieselVt.snapshot.events.evc.relativeDegCA!).toBeLessThan(0);
    expect(dieselVt.snapshot.events.evc.relativeLabel).toMatch(/BTDC$/);
  });

  it('handles missing crossings, zero lift, multi-crossing noisy profiles, and invalid inputs without fabricating numbers', () => {
    const baseIn = synthesizeLobeProfile(DEFAULT_CAMSHAFT_PARAMS, 'intake', 360);
    const baseEx = synthesizeLobeProfile(DEFAULT_CAMSHAFT_PARAMS, 'exhaust', 360);

    // Threshold > peak lift => Warning, null event angles, zero crossings
    const overThr = computeValveTimingAnalysis(DEFAULT_CAMSHAFT_PARAMS, baseIn, baseEx, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 25.0,
    });
    expect(overThr.validationStatus).toBe('Warning');
    expect(overThr.snapshot.events.ivo.available).toBe(false);
    expect(overThr.snapshot.events.ivo.crankAngleDeg).toBeNull();
    expect(overThr.snapshot.events.ivo.camAngleDeg).toBeNull();
    expect(overThr.snapshot.events.ivo.relativeDegCA).toBeNull();
    expect(overThr.snapshot.events.ivo.crossingCount).toBe(0);
    expect(overThr.snapshot.intakeDurationDegCA).toBeNull();
    expect(overThr.snapshot.exhaustDurationDegCA).toBeNull();
    expect(overThr.snapshot.overlap.available).toBe(false);
    expect(overThr.snapshot.centerlines.available).toBe(false);
    expect(overThr.snapshot.centerlines.lsaDegCam).toBeNull();

    // Zero lift => Not Evaluated
    const zeroLiftProfile = makeSyntheticLobeProfile({ seatDurationDegCA: 240, camLiftMm: 0 });
    const zeroVt = computeValveTimingAnalysis(DEFAULT_CAMSHAFT_PARAMS, zeroLiftProfile, zeroLiftProfile);
    expect(zeroVt.validationStatus).toBe('Not Evaluated');
    expect(zeroVt.snapshot.events.ivo.available).toBe(false);
    expect(zeroVt.snapshot.events.ivc.crankAngleDeg).toBeNull();
    expect(zeroVt.snapshot.intakePeakLiftMm).toBe(0);
    expect(zeroVt.snapshot.intakePeakCrankAngleDeg).toBeNull();

    // Multi-crossing double-humped noisy profile => Warning with exact crossingCount = 2
    const noisyIn = baseIn.map((sample) => {
      if (Math.abs(sample.camAngleDeg) <= 4) {
        return { ...sample, camLiftMm: 0.2, valveLiftMm: 0.2 };
      }
      return sample;
    });
    const noisyVt = computeValveTimingAnalysis(DEFAULT_CAMSHAFT_PARAMS, noisyIn, baseEx, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 2.0,
    });
    expect(noisyVt.validationStatus).toBe('Warning');
    expect(noisyVt.snapshot.events.ivo.crossingCount).toBe(2);
    expect(noisyVt.snapshot.events.ivc.crossingCount).toBe(2);
    expect(noisyVt.issues.some((iss) => iss.status === 'Warning')).toBe(true);

    // Invalid inputs: NaN, Infinity, negative threshold, empty profile
    const nanParams = { ...DEFAULT_CAMSHAFT_PARAMS, intakeCenterlineDegCA: Number.NaN };
    const nanVt = computeValveTimingAnalysis(nanParams, baseIn, baseEx);
    expect(nanVt.validationStatus).toBe('Invalid Input');
    expect(nanVt.snapshot.events.ivo.available).toBe(false);
    expect(nanVt.snapshot.events.ivo.crankAngleDeg).toBeNull();

    const infParams = { ...DEFAULT_CAMSHAFT_PARAMS, lobeSeparationAngleDegCam: Number.POSITIVE_INFINITY };
    expect(computeValveTimingAnalysis(infParams, baseIn, baseEx).validationStatus).toBe('Invalid Input');

    const negThrVt = computeValveTimingAnalysis(DEFAULT_CAMSHAFT_PARAMS, baseIn, baseEx, {
      detectionMode: 'custom_threshold',
      customThresholdMm: -0.25,
    });
    expect(negThrVt.validationStatus).toBe('Invalid Input');
    expect(negThrVt.snapshot.events.evo.crankAngleDeg).toBeNull();

    const emptyVt = computeValveTimingAnalysis(DEFAULT_CAMSHAFT_PARAMS, [], baseEx);
    expect(emptyVt.validationStatus).toBe('Invalid Input');
    expect(emptyVt.snapshot.events.ivc.available).toBe(false);

    // Invalid engine geometry for DCR (NaN / <= 0) must reject with Invalid Input rather than silent NaN DCR with Valid
    const zeroCrVt = computeValveTimingAnalysis(
      { ...DEFAULT_CAMSHAFT_PARAMS, staticCompressionRatio: 0 },
      baseIn,
      baseEx
    );
    expect(zeroCrVt.validationStatus).toBe('Invalid Input');
    expect(zeroCrVt.issues.some((iss) => iss.code === 'INVALID_COMPRESSION_RATIO')).toBe(true);

    const nanStrokeVt = computeValveTimingAnalysis(
      { ...DEFAULT_CAMSHAFT_PARAMS, strokeMm: Number.NaN },
      baseIn,
      baseEx
    );
    expect(nanStrokeVt.validationStatus).toBe('Invalid Input');
    expect(nanStrokeVt.issues.some((iss) => iss.code === 'INVALID_STROKE')).toBe(true);

    const negRodVt = computeValveTimingAnalysis(
      { ...DEFAULT_CAMSHAFT_PARAMS, conRodLengthMm: -15 },
      baseIn,
      baseEx
    );
    expect(negRodVt.validationStatus).toBe('Invalid Input');
    expect(negRodVt.issues.some((iss) => iss.code === 'INVALID_CON_ROD_LENGTH')).toBe(true);

    // Missing crossings when lift stays continuously above threshold across 0..720 degCA
    const alwaysOpenProfile = baseIn.map((sample) => ({
      ...sample,
      camLiftMm: 2.0,
      valveLiftMm: 2.0,
    }));
    const missingCrossVt = computeValveTimingAnalysis(
      DEFAULT_CAMSHAFT_PARAMS,
      alwaysOpenProfile,
      baseEx,
      { detectionMode: 'custom_threshold', customThresholdMm: 1.0 }
    );
    expect(missingCrossVt.validationStatus).toBe('Warning');
    expect(missingCrossVt.issues.some((iss) => iss.code === 'INTAKE_MISSING_CROSSING')).toBe(true);
    expect(missingCrossVt.snapshot.events.ivo.available).toBe(false);
    expect(missingCrossVt.snapshot.events.ivo.method).not.toContain('exceeds peak');
    expect(missingCrossVt.snapshot.events.ivo.method.toLowerCase()).toContain('crossing');
  });

  it('computes wrapped crank/cam durations across Seat, Euro, SAE J604, JIS 1.00 mm, and SAE 1.27 mm thresholds', () => {
    const preset = CAMSHAFT_PRESETS.find((p) => p.id === 'street_strip_v8_dohc')!;
    const inProf = synthesizeLobeProfile(preset.params, 'intake', 360);
    const exProf = synthesizeLobeProfile(preset.params, 'exhaust', 360);

    const thresholds = [
      VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero,
      VALVE_TIMING_STANDARD_THRESHOLDS_MM.euro_service,
      VALVE_TIMING_STANDARD_THRESHOLDS_MM.sae_j604_seat,
      VALVE_TIMING_STANDARD_THRESHOLDS_MM.jis_oem,
      VALVE_TIMING_STANDARD_THRESHOLDS_MM.sae_050,
    ];

    const measuredInDurations: number[] = [];
    for (const thr of thresholds) {
      const vt = computeValveTimingAnalysis(preset.params, inProf, exProf, {
        detectionMode: thr === VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero ? 'seat' : 'custom_threshold',
        customThresholdMm: thr,
      });
      expect(vt.validationStatus).toBe('Valid');
      const inDurCA = vt.snapshot.intakeDurationDegCA!;
      const inDurCam = vt.snapshot.intakeDurationDegCam!;
      const exDurCA = vt.snapshot.exhaustDurationDegCA!;
      const exDurCam = vt.snapshot.exhaustDurationDegCam!;

      expect(inDurCA).toBeCloseTo(inDurCam * 2, 8);
      expect(exDurCA).toBeCloseTo(exDurCam * 2, 8);

      const wrappedIn = (vt.snapshot.events.ivc.crankAngleDeg! - vt.snapshot.events.ivo.crankAngleDeg! + 720) % 720;
      expect(inDurCA).toBeCloseTo(wrappedIn, 8);
      measuredInDurations.push(inDurCA);
    }

    for (let i = 1; i < measuredInDurations.length; i++) {
      expect(measuredInDurations[i]).toBeLessThan(measuredInDurations[i - 1]);
    }
    // At SAE 0.050 in (1.27 mm), duration matches specified intakeDurationAtCheckDegCA (242 degCA)
    expect(measuredInDurations[measuredInDurations.length - 1]).toBeCloseTo(
      preset.params.intakeDurationAtCheckDegCA,
      0
    );
  });

  it('computes positive overlap across 0/720, exact zero overlap, and separated zero-overlap gap with explanation', () => {
    // 1. Positive overlap across 0/720 TDC
    const posIn = makeSyntheticLobeProfile({ seatDurationDegCA: 250, camLiftMm: 10, motionLaw: 'shm' });
    const posEx = makeSyntheticLobeProfile({ seatDurationDegCA: 250, camLiftMm: 10, motionLaw: 'shm' });
    const posParams: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 108,
      intakeCenterlineDegCA: 106, // ECL = 110 BTDC
      lobeAngularTrimDegCam: 0,
    };
    const posVt = computeValveTimingAnalysis(posParams, posIn, posEx, { detectionMode: 'seat' });
    expect(posVt.snapshot.overlap.available).toBe(true);
    expect(posVt.snapshot.overlap.hasOverlap).toBe(true);
    expect(posVt.snapshot.overlap.overlapDegCA).toBeGreaterThan(25);
    expect(posVt.snapshot.overlap.separationGapDegCA).toBe(0);
    expect(posVt.snapshot.overlap.startCrankAngleDeg).toBeCloseTo(posVt.snapshot.events.ivo.crankAngleDeg!, 6);
    expect(posVt.snapshot.overlap.endCrankAngleDeg).toBeCloseTo(posVt.snapshot.events.evc.crankAngleDeg!, 6);

    // 2. Exact zero overlap: construct lobes whose threshold duration is exact 220 degCA with ICL=110, ECL=110 (LSA=110)
    // At thr = 5.0 mm on SHM lobe with peak h = 10.0 mm, u = 0.5 => open duration at 5.0 mm is exact 0.5 * seatDuration!
    // Setting seatDurationDegCA = 440 gives exact 220 degCA duration at 5.0 mm => IVO = 0.0, EVC = 0.0!
    const zeroOvlProf = makeSyntheticLobeProfile({ seatDurationDegCA: 440, camLiftMm: 10, motionLaw: 'shm' });
    const zeroOvlParams: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 110,
      intakeCenterlineDegCA: 110,
      lobeAngularTrimDegCam: 0,
    };
    const zeroOvlVt = computeValveTimingAnalysis(zeroOvlParams, zeroOvlProf, zeroOvlProf, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 5.0,
    });
    expect(zeroOvlVt.snapshot.events.ivo.crankAngleDeg!).toBeCloseTo(0, 4);
    expect(zeroOvlVt.snapshot.events.evc.crankAngleDeg!).toBeCloseTo(0, 4);
    expect(zeroOvlVt.snapshot.events.ivo.relativeLabel).toBe('0.0 degCA @ TDC');
    expect(zeroOvlVt.snapshot.events.evc.relativeLabel).toBe('0.0 degCA @ TDC');
    expect(zeroOvlVt.snapshot.overlap.available).toBe(true);
    expect(zeroOvlVt.snapshot.overlap.hasOverlap).toBe(false);
    expect(zeroOvlVt.snapshot.overlap.overlapDegCA).toBe(0);
    expect(zeroOvlVt.snapshot.overlap.separationGapDegCA).toBe(0);
    expect(zeroOvlVt.snapshot.overlap.startCrankAngleDeg).toBeNull();
    expect(zeroOvlVt.snapshot.overlap.endCrankAngleDeg).toBeNull();

    // 3. Separated events (no overlap): duration at 5.0 mm = 200 degCA (seatDur = 400), ICL=112, ECL=112 => EVC = 708 (12 BTDC), IVO = 12 ATDC => gap = 24 degCA
    const sepProf = makeSyntheticLobeProfile({ seatDurationDegCA: 400, camLiftMm: 10, motionLaw: 'shm' });
    const sepParams: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 112,
      intakeCenterlineDegCA: 112,
      lobeAngularTrimDegCam: 0,
    };
    const sepVt = computeValveTimingAnalysis(sepParams, sepProf, sepProf, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 5.0,
    });
    expect(sepVt.snapshot.overlap.available).toBe(true);
    expect(sepVt.snapshot.overlap.hasOverlap).toBe(false);
    expect(sepVt.snapshot.overlap.overlapDegCA).toBe(0);
    expect(sepVt.snapshot.overlap.separationGapDegCA).toBeCloseTo(24.0, 2);
    expect(sepVt.snapshot.overlap.explanation.length).toBeGreaterThan(20);
  });

  it('detects symmetric circular overlap when EVO lies inside [IVO, IVC) and matches point inspection', () => {
    // At thr = 5.0 mm on SHM lobe with peak h = 10.0 mm, duration is 0.5 * seatDurationDegCA.
    // Intake: ICL = 100 degCA, duration = 240 degCA -> IVO = 700 degCA, IVC = 220 degCA.
    // Exhaust: LSA = 260, ECL = 2*260 - 100 = 420 -> center = 720 - 420 = 300 degCA, duration = 220 degCA -> EVO = 190 degCA, EVC = 410 degCA.
    // EVO (190) lies inside [IVO=700, IVC=220), while IVO (700) is NOT inside [EVO=190, EVC=410) => overlap is [190, 220) = 30 degCA!
    const inProf = makeSyntheticLobeProfile({ seatDurationDegCA: 480, camLiftMm: 10, motionLaw: 'shm' });
    const exProf = makeSyntheticLobeProfile({ seatDurationDegCA: 440, camLiftMm: 10, motionLaw: 'shm' });
    const params: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 260,
      intakeCenterlineDegCA: 100,
      lobeAngularTrimDegCam: 0,
    };
    const thr = 5.0;
    const vt = computeValveTimingAnalysis(params, inProf, exProf, {
      detectionMode: 'custom_threshold',
      customThresholdMm: thr,
    });

    expect(vt.validationStatus).toBe('Valid');
    expect(vt.snapshot.events.ivo.crankAngleDeg!).toBeCloseTo(700, 1);
    expect(vt.snapshot.events.ivc.crankAngleDeg!).toBeCloseTo(220, 1);
    expect(vt.snapshot.events.evo.crankAngleDeg!).toBeCloseTo(190, 1);
    expect(vt.snapshot.events.evc.crankAngleDeg!).toBeCloseTo(410, 1);
    expect(vt.snapshot.overlap.available).toBe(true);
    expect(vt.snapshot.overlap.hasOverlap).toBe(true);
    expect(vt.snapshot.overlap.overlapDegCA).toBeCloseTo(30.0, 1);
    expect(vt.snapshot.overlap.startCrankAngleDeg!).toBeCloseTo(190, 1);
    expect(vt.snapshot.overlap.endCrankAngleDeg!).toBeCloseTo(220, 1);
    expect(vt.snapshot.overlap.separationGapDegCA).toBe(0);

    const ecl = 2 * params.lobeSeparationAngleDegCam - params.intakeCenterlineDegCA;
    const insideOverlap = evaluateValveLiftAtCrankAngle(205, inProf, exProf, params.intakeCenterlineDegCA, ecl, 0, thr);
    const beforeEvo = evaluateValveLiftAtCrankAngle(180, inProf, exProf, params.intakeCenterlineDegCA, ecl, 0, thr);
    const afterIvc = evaluateValveLiftAtCrankAngle(230, inProf, exProf, params.intakeCenterlineDegCA, ecl, 0, thr);
    expect(insideOverlap.isOverlapNow).toBe(true);
    expect(beforeEvo.isOverlapNow).toBe(false);
    expect(afterIvc.isOverlapNow).toBe(false);

    // Exhaust fully contained inside Intake: IVO=650..IVC=270 (dur 340), EVO=660..EVC=700 (dur 40)
    const wideIn = makeSyntheticLobeProfile({ seatDurationDegCA: 680, camLiftMm: 10, motionLaw: 'shm' });
    const narrowEx = makeSyntheticLobeProfile({ seatDurationDegCA: 80, camLiftMm: 10, motionLaw: 'shm' });
    const containedParams: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 70,
      intakeCenterlineDegCA: 100, // ECL = 40 -> exCenter = 680
      lobeAngularTrimDegCam: 0,
    };
    const containedVt = computeValveTimingAnalysis(containedParams, wideIn, narrowEx, {
      detectionMode: 'custom_threshold',
      customThresholdMm: thr,
    });
    expect(containedVt.snapshot.overlap.hasOverlap).toBe(true);
    expect(containedVt.snapshot.overlap.overlapDegCA).toBeCloseTo(40.0, 1);
    expect(containedVt.snapshot.overlap.startCrankAngleDeg!).toBeCloseTo(660, 1);
    expect(containedVt.snapshot.overlap.endCrankAngleDeg!).toBeCloseTo(700, 1);
    expect(
      evaluateValveLiftAtCrankAngle(680, wideIn, narrowEx, 100, 40, 0, thr).isOverlapNow
    ).toBe(true);
    expect(
      evaluateValveLiftAtCrankAngle(655, wideIn, narrowEx, 100, 40, 0, thr).isOverlapNow
    ).toBe(false);

    // Sub-0.005 mm custom threshold agrees between state classification and isOverlapNow
    const subFloorThr = 0.002;
    const microSweep = Array.from({ length: 720 }, (_, ca) =>
      evaluateValveLiftAtCrankAngle(ca, wideIn, narrowEx, 100, 40, 0, subFloorThr)
    );
    const subFloorOpenPoint = microSweep.find(
      (pt) => pt.intakeValveLiftMm >= subFloorThr && pt.intakeValveLiftMm < 0.005
    );
    expect(subFloorOpenPoint).toBeDefined();
    expect(subFloorOpenPoint!.intakeState).toBe('Open');
  });

  it('distinguishes symmetric vs asymmetric centerlines (closingDurationRatio = 1.12) and computes modular LSA', () => {
    const params: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 111,
      intakeCenterlineDegCA: 108, // ECL = 114 BTDC => 606 degCA
      checkingLiftMm: 1.27,
      lobeAngularTrimDegCam: 0,
    };

    // Symmetric lobes
    const symIn = makeSyntheticLobeProfile({
      seatDurationDegCA: 260,
      camLiftMm: 10,
      closingDurationRatio: 1.0,
      motionLaw: 'cycloidal',
    });
    const symEx = makeSyntheticLobeProfile({
      seatDurationDegCA: 268,
      camLiftMm: 9.6,
      closingDurationRatio: 1.0,
      motionLaw: 'cycloidal',
    });
    const symVt = computeValveTimingAnalysis(params, symIn, symEx, { detectionMode: 'checking_height' });
    expect(symVt.snapshot.centerlines.available).toBe(true);
    expect(symVt.snapshot.centerlines.isIntakeAsymmetric).toBe(false);
    expect(symVt.snapshot.centerlines.isExhaustAsymmetric).toBe(false);
    expect(symVt.snapshot.centerlines.method).toBe('Equal-Lift Midpoint (Symmetric)');
    expect(symVt.snapshot.centerlines.iclDegCA!).toBeCloseTo(108, 2);
    expect(symVt.snapshot.centerlines.eclDegCA!).toBeCloseTo(114, 2);
    expect(symVt.snapshot.centerlines.lsaDegCam!).toBeCloseTo(111, 2);

    // Asymmetric lobes (closingDurationRatio = 1.12)
    const asymIn = makeSyntheticLobeProfile({
      seatDurationDegCA: 260,
      camLiftMm: 10,
      closingDurationRatio: 1.12,
      motionLaw: 'cycloidal',
    });
    const asymEx = makeSyntheticLobeProfile({
      seatDurationDegCA: 268,
      camLiftMm: 9.6,
      closingDurationRatio: 1.12,
      motionLaw: 'cycloidal',
    });
    const asymVt = computeValveTimingAnalysis(params, asymIn, asymEx, { detectionMode: 'checking_height' });
    expect(asymVt.snapshot.centerlines.available).toBe(true);
    expect(asymVt.snapshot.centerlines.isIntakeAsymmetric).toBe(true);
    expect(asymVt.snapshot.centerlines.isExhaustAsymmetric).toBe(true);
    expect(asymVt.snapshot.centerlines.method).toBe('Peak-Lift Profile Centerline (Asymmetric)');
    expect(Math.abs(asymVt.snapshot.centerlines.intakeAsymmetryDegCA)).toBeGreaterThan(2.0);
    expect(Math.abs(asymVt.snapshot.centerlines.exhaustAsymmetryDegCA)).toBeGreaterThan(2.0);
    // Peak-lift centerline remains at 108 ATDC and 606 cycle degCA (114 BTDC), preserving modular LSA = 111 degCam
    expect(asymVt.snapshot.centerlines.iclCycleCrankDeg!).toBeCloseTo(108, 2);
    expect(asymVt.snapshot.centerlines.eclCycleCrankDeg!).toBeCloseTo(606, 2);
    expect(asymVt.snapshot.centerlines.lsaDegCam!).toBeCloseTo(111, 2);
  });

  it('shifts events by exact 2 * trim degCA under Advance/Retard while preserving durations, overlap, LSA, lobe arrays, and coupling DCR', () => {
    // Direct Heywood DCR verification
    const dcrAtBdc = computeDynamicCompressionRatioFromIvc(11.5, 86, 140, 180);
    const dcrAt50Abdc = computeDynamicCompressionRatioFromIvc(11.5, 86, 140, 230);
    const dcrAt40Abdc = computeDynamicCompressionRatioFromIvc(11.5, 86, 140, 220);
    const dcrAt60Abdc = computeDynamicCompressionRatioFromIvc(11.5, 86, 140, 240);
    expect(dcrAtBdc).toBeCloseTo(11.5, 6);
    expect(dcrAt50Abdc).toBeLessThan(11.5);
    expect(dcrAt40Abdc).toBeGreaterThan(dcrAt50Abdc);
    expect(dcrAt60Abdc).toBeLessThan(dcrAt50Abdc);

    const baseParams: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeAngularTrimDegCam: 0,
    };
    const inProf = synthesizeLobeProfile(baseParams, 'intake', 360);
    const exProf = synthesizeLobeProfile(baseParams, 'exhaust', 360);
    const inSnapshotCopy = structuredClone(inProf);
    const exSnapshotCopy = structuredClone(exProf);

    // Advance by 3.5 degCam => trim = -3.5 degCam => -7.0 degCA shift on all cycle angles
    const advParams: CamshaftDesignParams = {
      ...baseParams,
      lobeAngularTrimDegCam: -3.5,
    };
    const advVt = computeValveTimingAnalysis(advParams, inProf, exProf, {
      detectionMode: 'checking_height',
    });

    expect(advVt.phaseComparison.direction).toBe('Advanced');
    expect(advVt.phaseComparison.phaseShiftDegCam).toBeCloseTo(-3.5, 6);
    expect(advVt.phaseComparison.phaseShiftDegCA).toBeCloseTo(-7.0, 6);
    expect(advVt.phaseComparison.installedAdvanceDegCam).toBeCloseTo(3.5, 6);
    expect(advVt.phaseComparison.installedAdvanceDegCA).toBeCloseTo(7.0, 6);
    expect(advVt.phaseComparison.lobeShapePreserved).toBe(true);

    const baseSnap = advVt.phaseComparison.baseline;
    const adjSnap = advVt.phaseComparison.adjusted;

    expect(wrapSignedCrankDeg(adjSnap.events.ivo.crankAngleDeg! - baseSnap.events.ivo.crankAngleDeg!)).toBeCloseTo(-7.0, 4);
    expect(wrapSignedCrankDeg(adjSnap.events.ivc.crankAngleDeg! - baseSnap.events.ivc.crankAngleDeg!)).toBeCloseTo(-7.0, 4);
    expect(wrapSignedCrankDeg(adjSnap.events.evo.crankAngleDeg! - baseSnap.events.evo.crankAngleDeg!)).toBeCloseTo(-7.0, 4);
    expect(wrapSignedCrankDeg(adjSnap.events.evc.crankAngleDeg! - baseSnap.events.evc.crankAngleDeg!)).toBeCloseTo(-7.0, 4);
    expect(wrapSignedCrankDeg(adjSnap.centerlines.iclCycleCrankDeg! - baseSnap.centerlines.iclCycleCrankDeg!)).toBeCloseTo(-7.0, 4);
    expect(wrapSignedCrankDeg(adjSnap.centerlines.eclCycleCrankDeg! - baseSnap.centerlines.eclCycleCrankDeg!)).toBeCloseTo(-7.0, 4);

    // Invariants under cam phasing
    expect(adjSnap.intakeDurationDegCA!).toBeCloseTo(baseSnap.intakeDurationDegCA!, 5);
    expect(adjSnap.exhaustDurationDegCA!).toBeCloseTo(baseSnap.exhaustDurationDegCA!, 5);
    expect(adjSnap.overlap.overlapDegCA).toBeCloseTo(baseSnap.overlap.overlapDegCA, 5);
    expect(adjSnap.centerlines.lsaDegCam!).toBeCloseTo(baseSnap.centerlines.lsaDegCam!, 5);
    expect(inProf).toEqual(inSnapshotCopy);
    expect(exProf).toEqual(exSnapshotCopy);

    // Advancing cam moves seat IVC closer to BDC => raises Dynamic CR
    expect(advVt.phaseComparison.adjustedDcr).toBeGreaterThan(advVt.phaseComparison.baselineDcr);

    // Retard by +4.0 degCam => +8.0 degCA shift => lowers Dynamic CR
    const retVt = computeValveTimingAnalysis(
      { ...baseParams, lobeAngularTrimDegCam: 4.0 },
      inProf,
      exProf,
      { detectionMode: 'checking_height' }
    );
    expect(retVt.phaseComparison.direction).toBe('Retarded');
    expect(retVt.phaseComparison.adjustedDcr).toBeLessThan(retVt.phaseComparison.baselineDcr);
  });

  it('evaluates four-stroke phase, fractional-angle lifts, rocker & separate lash effects, and ramp states at any crank angle', () => {
    expect(getFourStrokeAtCrankAngle(0)).toBe('Intake');
    expect(getFourStrokeAtCrankAngle(95.4)).toBe('Intake');
    expect(getFourStrokeAtCrankAngle(179.99)).toBe('Intake');
    expect(getFourStrokeAtCrankAngle(180)).toBe('Compression');
    expect(getFourStrokeAtCrankAngle(359.99)).toBe('Compression');
    expect(getFourStrokeAtCrankAngle(360)).toBe('Power');
    expect(getFourStrokeAtCrankAngle(539.99)).toBe('Power');
    expect(getFourStrokeAtCrankAngle(540)).toBe('Exhaust');
    expect(getFourStrokeAtCrankAngle(719.99)).toBe('Exhaust');
    expect(getFourStrokeAtCrankAngle(720)).toBe('Intake');
    expect(getFourStrokeAtCrankAngle(-10)).toBe('Exhaust');

    // Honda BeAT style separate intake/exhaust lash (0.08 mm intake vs 0.24 mm exhaust) with 1.5 rocker ratio
    const inProf = makeSyntheticLobeProfile({
      seatDurationDegCA: 240,
      camLiftMm: 5.5,
      rockerRatio: 1.5,
      lashMm: 0.08,
      motionLaw: 'cycloidal',
    });
    const exProf = makeSyntheticLobeProfile({
      seatDurationDegCA: 240,
      camLiftMm: 5.5,
      rockerRatio: 1.5,
      lashMm: 0.24,
      motionLaw: 'cycloidal',
    });

    const icl = 105;
    const ecl = 105; // Exhaust peak at 615 degCA
    const checkThr = 1.0;

    // At intake peak (105 degCA): valveLift = 5.5 * 1.5 - 0.08 = 8.17 mm, Open; Exhaust Closed
    const atInPeak = evaluateValveLiftAtCrankAngle(105, inProf, exProf, icl, ecl, 0, checkThr);
    expect(atInPeak.stroke).toBe('Intake');
    expect(atInPeak.intakeCamLiftMm).toBeCloseTo(5.5, 4);
    expect(atInPeak.intakeValveLiftMm).toBeCloseTo(8.17, 4);
    expect(atInPeak.intakeState).toBe('Open');
    expect(atInPeak.exhaustState).toBe('Closed');
    expect(atInPeak.isOverlapNow).toBe(false);

    // At exhaust peak (615 degCA): valveLift = 5.5 * 1.5 - 0.24 = 8.01 mm (< intake peak due to larger exhaust lash!)
    const atExPeak = evaluateValveLiftAtCrankAngle(615, inProf, exProf, icl, ecl, 0, checkThr);
    expect(atExPeak.stroke).toBe('Exhaust');
    expect(atExPeak.exhaustCamLiftMm).toBeCloseTo(5.5, 4);
    expect(atExPeak.exhaustValveLiftMm).toBeCloseTo(8.01, 4);
    expect(atExPeak.exhaustState).toBe('Open');
    expect(atExPeak.intakeState).toBe('Closed');

    // Continuous fractional-angle interpolation between adjacent samples (strictly between integer-cam samples)
    const p0 = evaluateValveLiftAtCrankAngle(70, inProf, exProf, icl, ecl, 0, checkThr);
    const pMid = evaluateValveLiftAtCrankAngle(70.7, inProf, exProf, icl, ecl, 0, checkThr);
    const p1 = evaluateValveLiftAtCrankAngle(72, inProf, exProf, icl, ecl, 0, checkThr);
    expect(pMid.intakeValveLiftMm).toBeGreaterThan(p0.intakeValveLiftMm);
    expect(pMid.intakeValveLiftMm).toBeLessThan(p1.intakeValveLiftMm);

    // Verify all 4 mechanical states along intake event: Closed -> Opening Ramp -> Open -> Closing Ramp -> Closed
    const seenStates: string[] = [];
    for (let ca = 690; ca <= 990; ca += 2) {
      const state = evaluateValveLiftAtCrankAngle(ca, inProf, exProf, icl, ecl, 0, checkThr).intakeState;
      if (seenStates[seenStates.length - 1] !== state) {
        seenStates.push(state);
      }
    }
    expect(seenStates).toEqual(['Closed', 'Opening Ramp', 'Open', 'Closing Ramp', 'Closed']);

    // At TDC Overlap (0 degCA) on 240-degCA gross cycloidal lobe (gross lift ~0.103 mm):
    // 0.08 mm intake lash stays open (~0.023 mm > 0.01 mm), while 0.24 mm exhaust lash closes early (0 mm)
    const atTdcAsymLash = evaluateValveLiftAtCrankAngle(
      0,
      inProf,
      exProf,
      icl,
      ecl,
      0,
      VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero
    );
    expect(atTdcAsymLash.intakeValveLiftMm).toBeGreaterThan(0.01);
    expect(atTdcAsymLash.exhaustValveLiftMm).toBe(0);
    expect(atTdcAsymLash.isOverlapNow).toBe(false);

    // With 280-degCA gross lobe (accounting for clearance ramps), both valves exceed 0.01 mm at TDC Overlap
    const wideInProf = makeSyntheticLobeProfile({
      seatDurationDegCA: 280,
      camLiftMm: 5.5,
      rockerRatio: 1.5,
      lashMm: 0.08,
      motionLaw: 'cycloidal',
    });
    const wideExProf = makeSyntheticLobeProfile({
      seatDurationDegCA: 280,
      camLiftMm: 5.5,
      rockerRatio: 1.5,
      lashMm: 0.24,
      motionLaw: 'cycloidal',
    });
    const atTdcOverlap = evaluateValveLiftAtCrankAngle(
      0,
      wideInProf,
      wideExProf,
      icl,
      ecl,
      0,
      VALVE_TIMING_STANDARD_THRESHOLDS_MM.seat_zero
    );
    expect(atTdcOverlap.intakeValveLiftMm).toBeGreaterThan(0.01);
    expect(atTdcOverlap.exhaustValveLiftMm).toBeGreaterThan(0.01);
    expect(atTdcOverlap.isOverlapNow).toBe(true);
  });

  it('formats BBDC IVC, ABDC EVO, and @ BDC dead-center labels and memoizes pure analysis calls', () => {
    // At thr = 5.0 mm on SHM lobe with h = 10.0 mm, duration at thr is 0.5 * seatDurationDegCA = 160 degCA (half = 80 degCA)
    // Place intake center at 100 degCA => IVO = 20 ATDC, IVC = 180 degCA (@ BDC)
    // Place exhaust center at 620 degCA (ECL = 100 BTDC) => EVO = 540 degCA (@ BDC), EVC = 700 degCA (20 BTDC)
    const prof = makeSyntheticLobeProfile({ seatDurationDegCA: 320, camLiftMm: 10, motionLaw: 'shm' });
    const atBdcParams: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 100,
      intakeCenterlineDegCA: 100,
      lobeAngularTrimDegCam: 0,
    };
    const bdcVt = computeValveTimingAnalysis(atBdcParams, prof, prof, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 5.0,
    });
    expect(bdcVt.snapshot.events.ivc.relativeLabel).toBe('0.0 degCA @ BDC');
    expect(bdcVt.snapshot.events.evo.relativeLabel).toBe('0.0 degCA @ BDC');

    // Advance by 5 degCam (-10 degCA) => IVC = 170 degCA (10.0 degCA BBDC); Retard by 5 degCam (+10 degCA) => EVO = 550 degCA (10.0 degCA ABDC)
    const earlyIvcVt = computeValveTimingAnalysis(
      { ...atBdcParams, lobeAngularTrimDegCam: -5 },
      prof,
      prof,
      { detectionMode: 'custom_threshold', customThresholdMm: 5.0 }
    );
    expect(earlyIvcVt.snapshot.events.ivc.relativeLabel).toBe('10.0 degCA BBDC');

    const lateEvoVt = computeValveTimingAnalysis(
      { ...atBdcParams, lobeAngularTrimDegCam: 5 },
      prof,
      prof,
      { detectionMode: 'custom_threshold', customThresholdMm: 5.0 }
    );
    expect(lateEvoVt.snapshot.events.evo.relativeLabel).toBe('10.0 degCA ABDC');

    // Memoization check: identical inputs return cached analysis object; modified input computes fresh result
    const repeatVt = computeValveTimingAnalysis(atBdcParams, prof, prof, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 5.0,
    });
    expect(repeatVt).toBe(bdcVt);
  });
});
