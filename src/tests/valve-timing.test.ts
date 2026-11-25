import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
import {
  computeCamshaftAnalysis,
  evaluateNormalizedMotion,
  sampleCamProfileAtDegCam,
  synthesizeLobeProfile,
} from '@/modules/camshaft/camMath';
import { buildCamshaftAssemblySpec } from '@/modules/camshaft/camEngineLayout';
import {
  generateValveTimingReportJson,
  generateValveTimingReportMarkdown,
} from '@/modules/camshaft/camExport';
import { CAMSHAFT_PRESETS, DEFAULT_CAMSHAFT_PARAMS } from '@/modules/camshaft/presets';
import { INDONESIA_CAMSHAFT_PRESETS } from '@/modules/camshaft/indonesiaEngineCatalog';
import {
  ValveTimingPanel,
  splitWrappedCrankInterval,
} from '@/components/camshaft/ValveTimingPanel';
import { PolarTimingWheelSvg } from '@/components/charts/CamshaftChartsPanel';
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

describe('Phase 1 Integration & Real-OEM Valve Timing Benchmarks', () => {
  afterEach(() => {
    cleanup();
  });

  it('evaluates all 57+ CAMSHAFT_PRESETS cleanly with consistent 0..720 overlap and cycleSeries720 lift parity', () => {
    expect(CAMSHAFT_PRESETS.length).toBeGreaterThanOrEqual(51);

    const testAngles = [0, 60, 110, 180, 240, 360, 480, 540, 620, 700, 720];

    for (const preset of CAMSHAFT_PRESETS) {
      const analysis = computeCamshaftAnalysis(preset.params);
      const vt = analysis.valveTiming;
      const snap = vt.snapshot;

      expect(vt.validationStatus, `${preset.id} status`).not.toBe('Invalid Input');
      expect(vt.validationStatus, `${preset.id} valid`).toBe('Valid');

      for (const ev of [snap.events.ivo, snap.events.ivc, snap.events.evo, snap.events.evc]) {
        expect(ev.available, `${preset.id} ${ev.id} available`).toBe(true);
        expect(Number.isFinite(ev.crankAngleDeg), `${preset.id} ${ev.id} crank`).toBe(true);
        expect(Number.isFinite(ev.camAngleDeg), `${preset.id} ${ev.id} cam`).toBe(true);
        expect(Number.isFinite(ev.relativeDegCA), `${preset.id} ${ev.id} rel`).toBe(true);
      }

      expect(snap.intakeDurationDegCA, `${preset.id} in dur`).not.toBeNull();
      expect(snap.intakeDurationDegCam, `${preset.id} in dur cam`).not.toBeNull();
      expect(snap.exhaustDurationDegCA, `${preset.id} ex dur`).not.toBeNull();
      expect(snap.exhaustDurationDegCam, `${preset.id} ex dur cam`).not.toBeNull();
      expect(snap.intakeDurationDegCA!).toBeCloseTo(snap.intakeDurationDegCam! * 2, 6);
      expect(snap.exhaustDurationDegCA!).toBeCloseTo(snap.exhaustDurationDegCam! * 2, 6);
      expect(Number.isFinite(vt.phaseComparison.adjustedDcr), `${preset.id} dcr`).toBe(true);

      const baseIcl = preset.params.intakeCenterlineDegCA;
      const baseEcl = preset.params.lobeSeparationAngleDegCam * 2 - baseIcl;
      const trimCam = preset.params.lobeAngularTrimDegCam ?? 0;

      // Verify overlap result against direct 0..720 degCA curve evaluation (0.5 degCA sweep)
      let overlapSamples = 0;
      for (let ca = 0; ca < 720; ca += 0.5) {
        const pt = evaluateValveLiftAtCrankAngle(
          ca,
          analysis.intakeProfile,
          analysis.exhaustProfile,
          baseIcl,
          baseEcl,
          trimCam,
          vt.thresholdMm
        );
        if (pt.isOverlapNow) overlapSamples += 1;
      }

      if (snap.overlap.hasOverlap) {
        expect(overlapSamples, `${preset.id} overlap samples`).toBeGreaterThan(0);
        expect(
          Math.abs(overlapSamples * 0.5 - snap.overlap.overlapDegCA),
          `${preset.id} overlap span`
        ).toBeLessThanOrEqual(1.0);
        const startCA = snap.overlap.startCrankAngleDeg!;
        const endCA = snap.overlap.endCrankAngleDeg!;
        const primarySpan = normalizeCrankAngleDeg(endCA - startCA);
        const midCA = normalizeCrankAngleDeg(startCA + primarySpan * 0.5);
        expect(
          evaluateValveLiftAtCrankAngle(
            midCA,
            analysis.intakeProfile,
            analysis.exhaustProfile,
            baseIcl,
            baseEcl,
            trimCam,
            vt.thresholdMm
          ).isOverlapNow,
          `${preset.id} overlap midpoint active`
        ).toBe(true);
      } else {
        expect(overlapSamples, `${preset.id} zero overlap samples`).toBe(0);
        expect(snap.overlap.overlapDegCA).toBe(0);
      }

      // Verify cycleSeries720 matches evaluateValveLiftAtCrankAngle within < 0.01 mm at multiple angles
      expect(analysis.cycleSeries720).toHaveLength(361);
      for (const degCA of testAngles) {
        const seriesPt = analysis.cycleSeries720[Math.round(degCA / 2)];
        const evalPt = evaluateValveLiftAtCrankAngle(
          degCA,
          analysis.intakeProfile,
          analysis.exhaustProfile,
          baseIcl,
          baseEcl,
          trimCam,
          vt.thresholdMm
        );
        expect(
          Math.abs(seriesPt.intakeValveLiftMm - evalPt.intakeValveLiftMm),
          `${preset.id} in @ ${degCA}`
        ).toBeLessThan(0.01);
        expect(
          Math.abs(seriesPt.exhaustValveLiftMm - evalPt.exhaustValveLiftMm),
          `${preset.id} ex @ ${degCA}`
        ).toBeLessThan(0.01);
      }
    }
  });

  it('verifies real OEM edge benchmarks (1NZ-FE ATDC IVO, Skyactiv Miller DCR, 2GD/4N15 Diesels, BeAT/K15B lash, ZX-25R, V8 0.050 in)', () => {
    const byId = (id: string) => {
      const p = CAMSHAFT_PRESETS.find((item) => item.id === id);
      expect(p, `preset ${id} exists`).toBeDefined();
      return p!;
    };

    // 1. Toyota 1NZ-FE (VVT-i retarded): ATDC IVO at checking height (1.00 mm) vs earlier/BTDC at seat (0.01 mm)
    const nzBase = byId('toyota_1nzfe_yaris_vios').params;
    const nzRetarded: CamshaftDesignParams = {
      ...nzBase,
      intakeCenterlineDegCA: 119.5,
      lobeSeparationAngleDegCam: 114.75,
    };
    const nzCheck = computeCamshaftAnalysis(nzRetarded, { detectionMode: 'checking_height' });
    const nzSeat = computeCamshaftAnalysis(nzRetarded, { detectionMode: 'seat' });
    expect(nzCheck.valveTiming.snapshot.events.ivo.crankAngleDeg!).toBeGreaterThan(0);
    expect(nzCheck.valveTiming.snapshot.events.ivo.crankAngleDeg!).toBeLessThan(30);
    expect(nzCheck.valveTiming.snapshot.events.ivo.relativeDegCA!).toBeLessThan(0);
    expect(nzCheck.valveTiming.snapshot.events.ivo.relativeLabel).toMatch(/ATDC$/);
    expect(
      wrapSignedCrankDeg(
        nzCheck.valveTiming.snapshot.events.ivo.crankAngleDeg! -
          nzSeat.valveTiming.snapshot.events.ivo.crankAngleDeg!
      )
    ).toBeGreaterThan(10);

    // 2. Mazda Skyactiv-G PE-VPS: late-IVC Miller cycle produces noticeably lower DCR than static 13.0:1
    const mazda = byId('mazda_pevps_skyactiv_g').params;
    expect(mazda.staticCompressionRatio).toBe(13.0);
    const mazdaAnalysis = computeCamshaftAnalysis(mazda, { detectionMode: 'checking_height' });
    expect(mazdaAnalysis.valveTiming.snapshot.events.ivc.crankAngleDeg!).toBeGreaterThan(235);
    expect(mazdaAnalysis.valveTiming.phaseComparison.adjustedDcr).toBeLessThan(11.0);
    expect(mazdaAnalysis.valveTiming.phaseComparison.adjustedDcr).toBeGreaterThan(4.0);
    expect(mazdaAnalysis.timingCard.dynamicCompressionRatio).toBeCloseTo(
      mazdaAnalysis.valveTiming.phaseComparison.adjustedDcr,
      6
    );

    // 3. Toyota 2GD-FTV & Mitsubishi 4N15 Diesels: 0 deg included angle, ATDC IVO, BTDC EVC, zero overlap
    for (const dieselId of ['toyota_2gdftv_innova_fortuner', 'mitsubishi_4n15_pajero_triton']) {
      const dp = byId(dieselId).params;
      expect(dp.valveIncludedAngleDeg).toBe(0);
      expect(dp.fuelType).toBe('diesel_cetane51');
      const dRes = computeCamshaftAnalysis(dp, { detectionMode: 'checking_height' });
      const dSnap = dRes.valveTiming.snapshot;
      expect(dSnap.events.ivo.crankAngleDeg!).toBeGreaterThan(0);
      expect(dSnap.events.ivo.crankAngleDeg!).toBeLessThan(20);
      expect(dSnap.events.ivo.relativeLabel).toMatch(/ATDC$/);
      expect(dSnap.events.evc.crankAngleDeg!).toBeGreaterThan(700);
      expect(dSnap.events.evc.crankAngleDeg!).toBeLessThan(720);
      expect(dSnap.events.evc.relativeLabel).toMatch(/BTDC$/);
      expect(dSnap.overlap.hasOverlap).toBe(false);
      expect(dSnap.overlap.overlapDegCA).toBe(0);
      expect(dSnap.overlap.separationGapDegCA).toBeGreaterThan(0);
    }

    // 4. Honda BeAT (0.08/0.24 lash) & Suzuki K15B (0.18/0.35 lash): exhaust peak lift reflects exhaustValveLashMm
    const beat = byId('honda_beat_110_esp').params;
    expect(beat.valveLashMm).toBe(0.08);
    expect(beat.exhaustValveLashMm).toBe(0.24);
    const beatRes = computeCamshaftAnalysis(beat);
    expect(beatRes.valveTiming.snapshot.intakePeakLiftMm).toBeCloseTo(
      beat.intakeCamLiftMm * beat.rockerArmRatio - 0.08,
      2
    );
    expect(beatRes.valveTiming.snapshot.exhaustPeakLiftMm).toBeCloseTo(
      beat.exhaustCamLiftMm * beat.rockerArmRatio - 0.24,
      2
    );
    expect(beatRes.valveTiming.snapshot.exhaustPeakLiftMm).toBeLessThan(
      beat.exhaustCamLiftMm * beat.rockerArmRatio - beat.valveLashMm - 0.1
    );

    const k15b = byId('suzuki_k15b_ertiga_jimny').params;
    expect(k15b.valveLashMm).toBe(0.18);
    expect(k15b.exhaustValveLashMm).toBe(0.35);
    const k15bRes = computeCamshaftAnalysis(k15b);
    expect(k15bRes.valveTiming.snapshot.intakePeakLiftMm).toBeCloseTo(k15b.intakeCamLiftMm - 0.18, 2);
    expect(k15bRes.valveTiming.snapshot.exhaustPeakLiftMm).toBeCloseTo(k15b.exhaustCamLiftMm - 0.35, 2);

    // 5. Kawasaki Ninja ZX-25R (16,500 RPM finger follower, asymmetric lash 0.18/0.25 mm)
    const zx25r = byId('kawasaki_ninja_zx25r_i4').params;
    const zxRes = computeCamshaftAnalysis(zx25r);
    expect(zxRes.valveTiming.validationStatus).toBe('Valid');
    expect(zxRes.valveTiming.snapshot.intakePeakLiftMm).toBeCloseTo(
      zx25r.intakeCamLiftMm * zx25r.rockerArmRatio - 0.18,
      2
    );
    expect(zxRes.valveTiming.snapshot.exhaustPeakLiftMm).toBeCloseTo(
      zx25r.exhaustCamLiftMm * zx25r.rockerArmRatio - 0.25,
      2
    );

    // 6. Pro V8 OHV at 0.050 in (1.27 mm) checking lift matches target durations closely
    const v8Ohv = byId('drag_pro_v8_ohv').params;
    expect(v8Ohv.checkingLiftMm).toBe(1.27);
    const v8Res = computeCamshaftAnalysis(v8Ohv, { detectionMode: 'checking_height' });
    expect(v8Res.valveTiming.thresholdMm).toBe(1.27);
    expect(v8Res.valveTiming.snapshot.intakeDurationDegCA!).toBeCloseTo(
      v8Ohv.intakeDurationAtCheckDegCA,
      0
    );
    expect(v8Res.valveTiming.snapshot.exhaustDurationDegCA!).toBeCloseTo(
      v8Ohv.exhaustDurationAtCheckDegCA,
      0
    );
  });

  it('monotonically narrows durations and shifts IVO/IVC/EVO/EVC inward from seat (0.01) -> 0.50 -> 1.27 mm', () => {
    const preset = CAMSHAFT_PRESETS.find((p) => p.id === 'street_strip_v8_dohc')!;
    const seatRes = computeCamshaftAnalysis(preset.params, { detectionMode: 'seat' });
    const midRes = computeCamshaftAnalysis(preset.params, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 0.5,
    });
    const highRes = computeCamshaftAnalysis(preset.params, {
      detectionMode: 'checking_height', // 1.27 mm on street_strip_v8_dohc
    });

    const sSeat = seatRes.valveTiming.snapshot;
    const sMid = midRes.valveTiming.snapshot;
    const sHigh = highRes.valveTiming.snapshot;

    expect(seatRes.valveTiming.thresholdMm).toBe(0.01);
    expect(midRes.valveTiming.thresholdMm).toBe(0.5);
    expect(highRes.valveTiming.thresholdMm).toBe(1.27);

    expect(sSeat.intakeDurationDegCA!).toBeGreaterThan(sMid.intakeDurationDegCA!);
    expect(sMid.intakeDurationDegCA!).toBeGreaterThan(sHigh.intakeDurationDegCA!);
    expect(sSeat.exhaustDurationDegCA!).toBeGreaterThan(sMid.exhaustDurationDegCA!);
    expect(sMid.exhaustDurationDegCA!).toBeGreaterThan(sHigh.exhaustDurationDegCA!);

    // Higher lift thresholds open later (forward) and close earlier (backward)
    expect(
      wrapSignedCrankDeg(sMid.events.ivo.crankAngleDeg! - sSeat.events.ivo.crankAngleDeg!)
    ).toBeGreaterThan(0);
    expect(
      wrapSignedCrankDeg(sHigh.events.ivo.crankAngleDeg! - sMid.events.ivo.crankAngleDeg!)
    ).toBeGreaterThan(0);
    expect(
      wrapSignedCrankDeg(sMid.events.ivc.crankAngleDeg! - sSeat.events.ivc.crankAngleDeg!)
    ).toBeLessThan(0);
    expect(
      wrapSignedCrankDeg(sHigh.events.ivc.crankAngleDeg! - sMid.events.ivc.crankAngleDeg!)
    ).toBeLessThan(0);

    expect(
      wrapSignedCrankDeg(sMid.events.evo.crankAngleDeg! - sSeat.events.evo.crankAngleDeg!)
    ).toBeGreaterThan(0);
    expect(
      wrapSignedCrankDeg(sHigh.events.evo.crankAngleDeg! - sMid.events.evo.crankAngleDeg!)
    ).toBeGreaterThan(0);
    expect(
      wrapSignedCrankDeg(sMid.events.evc.crankAngleDeg! - sSeat.events.evc.crankAngleDeg!)
    ).toBeLessThan(0);
    expect(
      wrapSignedCrankDeg(sHigh.events.evc.crankAngleDeg! - sMid.events.evc.crankAngleDeg!)
    ).toBeLessThan(0);
  });

  it('keeps physical lobe profiles & baseline byte-identical while shifting events +-8 degCA and coupling DCR at trim +-4 degCam', () => {
    const baseParams: CamshaftDesignParams = {
      ...CAMSHAFT_PRESETS.find((p) => p.id === 'street_strip_v8_dohc')!.params,
      lobeAngularTrimDegCam: 0,
    };
    const baseRes = computeCamshaftAnalysis(baseParams);
    const inCopy = structuredClone(baseRes.intakeProfile);
    const exCopy = structuredClone(baseRes.exhaustProfile);

    const advRes = computeCamshaftAnalysis({ ...baseParams, lobeAngularTrimDegCam: -4 });
    const retRes = computeCamshaftAnalysis({ ...baseParams, lobeAngularTrimDegCam: 4 });

    expect(advRes.intakeProfile).toEqual(inCopy);
    expect(advRes.exhaustProfile).toEqual(exCopy);
    expect(retRes.intakeProfile).toEqual(inCopy);
    expect(retRes.exhaustProfile).toEqual(exCopy);

    expect(advRes.valveTiming.phaseComparison.baseline).toEqual(baseRes.valveTiming.snapshot);
    expect(retRes.valveTiming.phaseComparison.baseline).toEqual(baseRes.valveTiming.snapshot);

    for (const key of ['ivo', 'ivc', 'evo', 'evc'] as const) {
      const baseAngle = baseRes.valveTiming.snapshot.events[key].crankAngleDeg!;
      const advAngle = advRes.valveTiming.phaseComparison.adjusted.events[key].crankAngleDeg!;
      const retAngle = retRes.valveTiming.phaseComparison.adjusted.events[key].crankAngleDeg!;
      expect(wrapSignedCrankDeg(advAngle - baseAngle)).toBeCloseTo(-8.0, 4);
      expect(wrapSignedCrankDeg(retAngle - baseAngle)).toBeCloseTo(8.0, 4);
    }

    expect(advRes.valveTiming.phaseComparison.adjustedDcr).toBeGreaterThan(
      baseRes.valveTiming.phaseComparison.adjustedDcr
    );
    expect(retRes.valveTiming.phaseComparison.adjustedDcr).toBeLessThan(
      baseRes.valveTiming.phaseComparison.adjustedDcr
    );
    expect(advRes.timingCard.dynamicCompressionRatio).toBeCloseTo(
      advRes.valveTiming.phaseComparison.adjustedDcr,
      6
    );
    expect(retRes.timingCard.dynamicCompressionRatio).toBeCloseTo(
      retRes.valveTiming.phaseComparison.adjustedDcr,
      6
    );
  });

  it('aligns 3D lobe camPhaseDeg and sampleCamProfileAtDegCam lift with evaluateValveLiftAtCrankAngle across 0..720 degCA', () => {
    const candidates: CamshaftDesignParams[] = [
      { ...CAMSHAFT_PRESETS.find((p) => p.id === 'drag_pro_v8_ohv')!.params, lobeAngularTrimDegCam: -3 },
      { ...CAMSHAFT_PRESETS.find((p) => p.id === 'honda_beat_110_esp')!.params, lobeAngularTrimDegCam: 4 },
      { ...CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_zx25r_i4')!.params, lobeAngularTrimDegCam: 0 },
    ];

    for (const params of candidates) {
      const analysis = computeCamshaftAnalysis(params);
      const asm = buildCamshaftAssemblySpec(params);
      const allLobes = asm.shafts.flatMap((s) => s.lobes);
      const inLobe = allLobes.find((l) => l.cylinderIndex === 0 && l.kind === 'intake')!;
      const exLobe = allLobes.find((l) => l.cylinderIndex === 0 && l.kind === 'exhaust')!;

      const inPeak3DCA = normalizeCrankAngleDeg(2 * inLobe.camPhaseDeg);
      const exPeak3DCA = normalizeCrankAngleDeg(2 * exLobe.camPhaseDeg);
      expect(
        Math.abs(wrapSignedCrankDeg(inPeak3DCA - analysis.valveTiming.snapshot.intakePeakCrankAngleDeg!)),
        `${params.presetId} in peak 3D phase`
      ).toBeLessThanOrEqual(0.5);
      expect(
        Math.abs(wrapSignedCrankDeg(exPeak3DCA - analysis.valveTiming.snapshot.exhaustPeakCrankAngleDeg!)),
        `${params.presetId} ex peak 3D phase`
      ).toBeLessThanOrEqual(0.5);

      const ecl = params.lobeSeparationAngleDegCam * 2 - params.intakeCenterlineDegCA;
      const checkAngles = Array.from({ length: 181 }, (_, i) => i * 4);
      checkAngles.push(13.5, 107.25, 360, 611.75);

      for (const degCA of checkAngles) {
        const in3d = sampleCamProfileAtDegCam(
          analysis.intakeProfile,
          degCA * 0.5 - inLobe.camPhaseDeg
        );
        const ex3d = sampleCamProfileAtDegCam(
          analysis.exhaustProfile,
          degCA * 0.5 - exLobe.camPhaseDeg
        );
        const evalPt = evaluateValveLiftAtCrankAngle(
          degCA,
          analysis.intakeProfile,
          analysis.exhaustProfile,
          params.intakeCenterlineDegCA,
          ecl,
          params.lobeAngularTrimDegCam,
          analysis.valveTiming.thresholdMm
        );
        expect(Math.abs(in3d.valveLiftMm - evalPt.intakeValveLiftMm)).toBeLessThan(0.01);
        expect(Math.abs(ex3d.valveLiftMm - evalPt.exhaustValveLiftMm)).toBeLessThan(0.01);
      }
    }
  });

  it('exports metric and imperial JSON and Markdown valve timing reports matching analysis.valveTiming with zero em-dash or emoji', () => {
    const params: CamshaftDesignParams = {
      ...CAMSHAFT_PRESETS.find((p) => p.id === 'honda_beat_110_esp')!.params,
      lobeAngularTrimDegCam: -3,
    };
    const analysis = computeCamshaftAnalysis(params, { detectionMode: 'checking_height' });
    const vt = analysis.valveTiming;
    const snap = vt.snapshot;
    const cmp = vt.phaseComparison;

    const emDashRe = /\u2014/;
    const emojiRe = /\p{Extended_Pictographic}/u;

    for (const unitSystem of ['metric', 'imperial'] as const) {
      const jsonStr = generateValveTimingReportJson(params, analysis, unitSystem);
      const mdStr = generateValveTimingReportMarkdown(params, analysis, unitSystem);

      expect(emDashRe.test(jsonStr)).toBe(false);
      expect(emojiRe.test(jsonStr)).toBe(false);
      expect(emDashRe.test(mdStr)).toBe(false);
      expect(emojiRe.test(mdStr)).toBe(false);

      const parsed = JSON.parse(jsonStr);
      expect(parsed.schema).toBe('craftlab.valve_timing_report.v1');
      expect(parsed.unitSystem).toBe(unitSystem);
      expect(parsed.thresholdMm).toBe(vt.thresholdMm);
      expect(parsed.intakeLashMm).toBe(params.valveLashMm);
      expect(parsed.exhaustLashMm).toBe(params.exhaustValveLashMm);
      expect(parsed.snapshot).toEqual(snap);
      expect(parsed.phaseComparison).toEqual(cmp);

      if (unitSystem === 'imperial') {
        expect(parsed.thresholdIn).toBeCloseTo(vt.thresholdMm / 25.4, 4);
        expect(parsed.intakePeakLiftIn).toBeCloseTo(snap.intakePeakLiftMm / 25.4, 4);
        expect(parsed.exhaustPeakLiftIn).toBeCloseTo(snap.exhaustPeakLiftMm / 25.4, 4);
        expect(mdStr).toContain('in (');
      } else {
        expect(parsed.thresholdIn).toBeUndefined();
        expect(mdStr).toContain(`${snap.intakePeakLiftMm.toFixed(3)} mm`);
      }

      // Markdown exact numeric parity for IVO, IVC, EVO, EVC, durations, overlap, LSA, ICL, ECL, DCR
      for (const ev of [snap.events.ivo, snap.events.ivc, snap.events.evo, snap.events.evc]) {
        expect(mdStr).toContain(ev.relativeLabel);
        expect(mdStr).toContain(ev.crankAngleDeg!.toFixed(2));
      }
      expect(mdStr).toContain(`${snap.intakeDurationDegCA!.toFixed(2)} degCA`);
      expect(mdStr).toContain(`${snap.exhaustDurationDegCA!.toFixed(2)} degCA`);
      expect(mdStr).toContain(`${snap.overlap.overlapDegCA.toFixed(2)} degCA`);
      expect(mdStr).toContain(`LSA**: ${snap.centerlines.lsaDegCam!.toFixed(2)} degCam`);
      expect(mdStr).toContain(`ICL**: ${snap.centerlines.iclDegCA!.toFixed(2)} degCA`);
      expect(mdStr).toContain(`ECL**: ${snap.centerlines.eclDegCA!.toFixed(2)} degCA`);
      expect(mdStr).toContain(`${cmp.adjustedDcr.toFixed(2)}:1`);
    }
  });

  it('renders identical events/overlap across ValveTimingPanel and PolarTimingWheelSvg and supports Home/End slider keys', () => {
    const params = CAMSHAFT_PRESETS.find((p) => p.id === 'street_strip_v8_dohc')!.params;
    const analysis = computeCamshaftAnalysis(params, { detectionMode: 'checking_height' });
    const snap = analysis.valveTiming.snapshot;
    const onChangeCrank = vi.fn();

    render(
      React.createElement(
        'div',
        null,
        React.createElement(ValveTimingPanel, {
          params,
          analysis,
          valveTiming: analysis.valveTiming,
          unitSystem: 'metric',
          activeCrankDeg: 360,
          customThresholdMm: 1.27,
          onChangeTimingMode: vi.fn(),
          onChangeCustomThresholdMm: vi.fn(),
          onChangeCrankDeg: onChangeCrank,
          onChangePhaseTrimDegCam: vi.fn(),
        }),
        React.createElement(PolarTimingWheelSvg, {
          params,
          valveTiming: analysis.valveTiming,
          unitSystem: 'metric',
          activeCrankDeg: 360,
          onChangeCrankDeg: onChangeCrank,
        })
      )
    );

    // Both panels render identical relative labels & LSA/DCR values from analysis.valveTiming
    expect(screen.getAllByText(snap.events.ivo.relativeLabel).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(snap.events.ivc.relativeLabel).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(snap.events.evo.relativeLabel).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(snap.events.evc.relativeLabel).length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByText(new RegExp(`LSA ${snap.centerlines.lsaDegCam!.toFixed(1)} Cam`)).length
    ).toBeGreaterThanOrEqual(2);

    // Home -> 0 and End -> 720 matching aria-valuemin=0 / aria-valuemax=720
    const slider = screen.getByRole('slider', {
      name: '720 degCA Linear Valve Timing Diagram Cursor',
    });
    expect(slider).toHaveAttribute('aria-valuemin', '0');
    expect(slider).toHaveAttribute('aria-valuemax', '720');
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(onChangeCrank).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(slider, { key: 'End' });
    expect(onChangeCrank).toHaveBeenLastCalledWith(720);

    // Also confirm double-overlap PolarTimingWheelSvg arc matches LinearTimingDiagram720Svg primary segment
    const inProf = makeSyntheticLobeProfile({ seatDurationDegCA: 600, camLiftMm: 10, motionLaw: 'shm' });
    const exProf = makeSyntheticLobeProfile({ seatDurationDegCA: 600, camLiftMm: 10, motionLaw: 'shm' });
    const dualOvlParams: CamshaftDesignParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      lobeSeparationAngleDegCam: 180,
      intakeCenterlineDegCA: 100,
      lobeAngularTrimDegCam: 0,
    };
    const dualVt = computeValveTimingAnalysis(dualOvlParams, inProf, exProf, {
      detectionMode: 'custom_threshold',
      customThresholdMm: 0.5,
    });
    expect(dualVt.snapshot.overlap.hasOverlap).toBe(true);
    const linearSegs = splitWrappedCrankInterval(
      dualVt.snapshot.overlap.startCrankAngleDeg,
      dualVt.snapshot.overlap.endCrankAngleDeg,
      dualVt.snapshot.overlap.overlapDegCA
    );
    expect(linearSegs.length).toBeGreaterThanOrEqual(1);
    const primarySweep = normalizeCrankAngleDeg(
      dualVt.snapshot.overlap.endCrankAngleDeg! - dualVt.snapshot.overlap.startCrankAngleDeg!
    );
    expect(dualVt.snapshot.overlap.overlapDegCA).toBeGreaterThan(primarySweep);
    const { container } = render(
      React.createElement(PolarTimingWheelSvg, {
        params: dualOvlParams,
        valveTiming: dualVt,
        unitSystem: 'metric',
        activeCrankDeg: 0,
      })
    );
    const overlapPath = container.querySelector('path[stroke="#F2B84B"]');
    expect(overlapPath).not.toBeNull();
    const endRad = (((dualVt.snapshot.overlap.endCrankAngleDeg! - 90) * Math.PI) / 180);
    const expectedExo = (160 + 118 * Math.cos(endRad)).toFixed(1);
    const expectedEyo = (160 + 118 * Math.sin(endRad)).toFixed(1);
    expect(overlapPath!.getAttribute('d')).toContain(`${expectedExo} ${expectedEyo}`);
  });
});
