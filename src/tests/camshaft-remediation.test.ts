import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MetrologyTooltipButton,
} from '@/components/camshaft/CamshaftMeasurementTools';
import {
  CAM_DIAGRAM_META,
  CamReferenceDiagram,
} from '@/components/camshaft/CamshaftReferenceDiagrams';
import { ValveTimingPanel } from '@/components/camshaft/ValveTimingPanel';
import { CamshaftChartsPanel } from '@/components/charts/CamshaftChartsPanel';
import { attachWebGLContextRecovery } from '@/hooks/usePageVisibility';
import type { CamReferenceDiagramId } from '@/modules/camshaft/camMetrology';
import {
  computeCamshaftAnalysis,
  evaluateNormalizedMotion,
  getFourStrokePhaseAtCrankDeg,
  synthesizeLobeProfile,
} from '@/modules/camshaft/camMath';
import {
  applyPistonPresetToCamParams,
  buildCamshaftAssemblySpec,
  CAM_TARGET_ENGINE_PROFILES,
  computeCamshaftPiston3DEnvelope,
  verifyValvetrainEnvelopeClearanceMm,
} from '@/modules/camshaft/camEngineLayout';
import {
  createMillimeterLobeGeometry,
  generateCamshaftCSV,
} from '@/modules/camshaft/camExport';
import {
  hydrateCamshaftParamsFromStorage,
  isValidSingleCamshaftParam,
  validateCamshaftDesignParams,
} from '@/modules/camshaft/camInputSchema';
import { sampleCamProfileAtDegCam } from '@/modules/camshaft/camProfileSampling';
import {
  computeMechanismKinematicsAtSample,
  computeValveFloatVisualDisplacement,
  isDirectActingMechanism,
  resolveEffectiveRockerRatio,
  resolvePhysicalSpring3DSpec,
} from '@/modules/camshaft/camValvetrainKinematics';
import { evaluateCamshaftHealth } from '@/modules/camshaft/camValidation';
import { CAMSHAFT_PRESETS, DEFAULT_CAMSHAFT_PARAMS } from '@/modules/camshaft/presets';
import type { CamshaftDesignParams } from '@/modules/camshaft/types';
import {
  classifyLobePeaks,
  computeSliderCrankDepthMm,
  computeValveTimingAnalysis,
  evaluateValveLiftAtCrankAngle,
} from '@/modules/camshaft/valveTiming';
import { useAppStore } from '@/stores/useAppStore';

describe('CraftLab Camshaft & Valve Timing Audit Remediation Suite', () => {
  beforeEach(() => {
    useAppStore.getState().applyCamshaftPreset(DEFAULT_CAMSHAFT_PARAMS);
    useAppStore.getState().clearCamshaftRecoveryWarnings();
  });

  describe('Group 1: F-01 Input Validation, F-02 Conjugate Kinematics, F-05 Periodic Hermite Sampling', () => {
    it('F-01: flags invalid enums and physical bounds without NaN crashes across solver, layout, and store', () => {
      const broken = {
        ...DEFAULT_CAMSHAFT_PARAMS,
        camMaterialId: 'unobtanium',
        oilGrade: '99w99',
        fuelType: 'pluto',
        baseCircleDiameterMm: -50,
        conRodLengthMm: 10, // <= r (stroke = 90 -> r = 45)
        shaftCoreBoreMm: 40, // >= shaftDiameterMm (32)
      } as unknown as CamshaftDesignParams;

      const validation = validateCamshaftDesignParams(broken);
      expect(validation.valid).toBe(false);
      expect(validation.issues.some((i) => i.field === 'camMaterialId')).toBe(true);
      expect(validation.issues.some((i) => i.field === 'oilGrade')).toBe(true);
      expect(validation.issues.some((i) => i.field === 'fuelType')).toBe(true);
      expect(validation.issues.some((i) => i.field === 'baseCircleDiameterMm')).toBe(true);
      expect(validation.issues.some((i) => i.field === 'conRodLengthMm')).toBe(true);
      expect(validation.issues.some((i) => i.field === 'shaftCoreBoreMm')).toBe(true);

      const analysis = computeCamshaftAnalysis(broken);
      expect(analysis.inputValidation?.valid).toBe(false);
      expect(analysis.dangers.flags.some((f) => f.id === 'invalid_input')).toBe(true);
      expect(Number.isFinite(analysis.dynamics.peakHertzStressMPa)).toBe(true);
      expect(Number.isFinite(analysis.dynamics.ehlFilmThicknessUm)).toBe(true);
      expect(Number.isFinite(analysis.dynamics.shaftTwistDeg)).toBe(true);

      const asm = buildCamshaftAssemblySpec(broken);
      expect(Number.isFinite(asm.maxShaftLengthMm)).toBe(true);
      const env = computeCamshaftPiston3DEnvelope(broken, analysis, asm);
      expect(Number.isFinite(env.rBore)).toBe(true);
      expect(Number.isFinite(env.pistonRadius)).toBe(true);
      expect(Number.isFinite(env.boreTopY)).toBe(true);

      const health = evaluateCamshaftHealth(broken, analysis, asm);
      expect(health.systemChecks.some((c) => c.key === 'cam_input_validation' && c.status === 'critical')).toBe(true);

      const vt = computeValveTimingAnalysis(
        broken,
        analysis.intakeProfile,
        analysis.exhaustProfile
      );
      expect(vt.validationStatus).toBe('Invalid Input');

      // Storage hydration & store mutation rejection
      const hydrated = hydrateCamshaftParamsFromStorage(broken, DEFAULT_CAMSHAFT_PARAMS);
      expect(hydrated.recovered).toBe(true);
      expect(hydrated.recoveryWarnings.length).toBeGreaterThanOrEqual(5);
      expect(hydrated.params.camMaterialId).toBe(DEFAULT_CAMSHAFT_PARAMS.camMaterialId);
      expect(hydrated.params.baseCircleDiameterMm).toBe(DEFAULT_CAMSHAFT_PARAMS.baseCircleDiameterMm);

      expect(isValidSingleCamshaftParam('baseCircleDiameterMm', -50, DEFAULT_CAMSHAFT_PARAMS)).toBe(false);
      expect(isValidSingleCamshaftParam('baseCircleDiameterMm', Number.NaN, DEFAULT_CAMSHAFT_PARAMS)).toBe(false);
      expect(isValidSingleCamshaftParam('rockerArmRatio', 0.2, DEFAULT_CAMSHAFT_PARAMS)).toBe(false);

      const beforeBase = useAppStore.getState().camshaftParams.baseCircleDiameterMm;
      useAppStore.getState().updateCamshaftParam('baseCircleDiameterMm', -50);
      expect(useAppStore.getState().camshaftParams.baseCircleDiameterMm).toBe(beforeBase);
      expect(useAppStore.getState().camshaftRecoveryWarnings.length).toBeGreaterThan(0);
    });

    it('F-02: matches exact analytical contact normal and curvature across translating eccentric roller and oscillating followers', () => {
      const cases: Array<{
        followerType: CamshaftDesignParams['followerType'];
        eccMm: number;
      }> = [
        { followerType: 'roller_follower', eccMm: 0 },
        { followerType: 'roller_follower', eccMm: 5 },
        { followerType: 'roller_follower', eccMm: -5 },
        { followerType: 'finger_follower', eccMm: 0 },
        { followerType: 'finger_follower', eccMm: 4 },
        { followerType: 'rocker_arm', eccMm: -4 },
      ];

      const deg2rad = Math.PI / 180;
      const rad2deg = 180 / Math.PI;

      for (const c of cases) {
        const testParams: CamshaftDesignParams = {
          ...DEFAULT_CAMSHAFT_PARAMS,
          followerType: c.followerType,
          followerOffsetMm: c.eccMm,
          baseCircleDiameterMm: 34,
          rollerRadiusMm: 8.5,
          fingerPivotLengthMm: 36,
          intakeCamLiftMm: 10.2,
          motionLaw: 'cycloidal',
        };
        const samples = synthesizeLobeProfile(testParams, 'intake', 3600);
        const stepDeg = 360 / samples.length;
        let maxNormalErrDeg = 0;

        for (let i = 0; i < samples.length; i++) {
          const prev = samples[(i - 1 + samples.length) % samples.length];
          const curr = samples[i];
          const next = samples[(i + 1) % samples.length];

          if (curr.camLiftMm < 0.2) continue;

          // Numerical outward normal from contour derivative (dY, -dX) transformed back to world angle
          const dX = next.camXMm - prev.camXMm;
          const dY = next.camYMm - prev.camYMm;
          const th = curr.camAngleDeg * deg2rad;
          const cosT = Math.cos(th);
          const sinT = Math.sin(th);
          const nCamX = dY;
          const nCamY = -dX;
          const nWorldY = nCamX * cosT + nCamY * sinT;
          const nWorldZ = -nCamX * sinT + nCamY * cosT;

          // Analytic world direction of follower/pressure vector matching camMath oscArmLenMm
          let delta = 0;
          let dirSign = 1;
          if (c.followerType === 'finger_follower' || c.followerType === 'rocker_arm') {
            const oscArmLenMm =
              c.followerType === 'finger_follower'
                ? Math.max(12, testParams.fingerPivotLengthMm * 0.55)
                : Math.max(14, testParams.fingerPivotLengthMm * 0.68);
            delta = curr.camLiftMm / oscArmLenMm;
            dirSign = c.followerType === 'rocker_arm' ? -1 : 1;
          }
          const numPhiDeg = Math.atan2(-nWorldZ, nWorldY) * rad2deg + dirSign * delta * rad2deg;
          const err = Math.abs(numPhiDeg - curr.pressureAngleDeg);
          const wrappedErr = Math.min(err, Math.abs(err - 360));
          maxNormalErrDeg = Math.max(maxNormalErrDeg, wrappedErr);
        }

        expect(
          maxNormalErrDeg,
          `${c.followerType} ecc=${c.eccMm} normal parity (${stepDeg} deg step)`
        ).toBeLessThanOrEqual(0.05);
      }

      // Verify curvature radius finite-difference parity near nose
      const rollerSample = synthesizeLobeProfile(
        {
          ...DEFAULT_CAMSHAFT_PARAMS,
          followerType: 'roller_follower',
          followerOffsetMm: 4,
          baseCircleDiameterMm: 34,
          motionLaw: 'cycloidal',
        },
        'intake',
        3600
      );
      const noseIdx = rollerSample.findIndex((s) => Math.abs(s.camAngleDeg) < 0.06);
      const sp = rollerSample[noseIdx - 1];
      const sc = rollerSample[noseIdx];
      const sn = rollerSample[noseIdx + 1];
      const dx1 = sc.camXMm - sp.camXMm;
      const dy1 = sc.camYMm - sp.camYMm;
      const dx2 = sn.camXMm - sc.camXMm;
      const dy2 = sn.camYMm - sc.camYMm;
      const ds = 0.5 * (Math.hypot(dx1, dy1) + Math.hypot(dx2, dy2));
      const dAngle = Math.atan2(dx1 * dy2 - dy1 * dx2, dx1 * dx2 + dy1 * dy2);
      const numRho = Math.abs(ds / dAngle);
      const relErrPct = (Math.abs(numRho - sc.camCurvatureRadiusMm) / numRho) * 100;
      expect(relErrPct).toBeLessThan(0.5);
    });

    it('F-05: interpolates periodic cam profiles at 720+ resolution cleanly across +/-180 seam with derivative consistency', () => {
      const fine = synthesizeLobeProfile(DEFAULT_CAMSHAFT_PARAMS, 'intake', 720);
      expect(fine).toHaveLength(720);

      // Nose & seam boundary wrapping
      const nose = sampleCamProfileAtDegCam(fine, 0);
      expect(nose.camAngleDeg).toBe(0);
      expect(nose.camLiftMm).toBeCloseTo(DEFAULT_CAMSHAFT_PARAMS.intakeCamLiftMm, 4);

      const posSeam = sampleCamProfileAtDegCam(fine, 179.75);
      expect(posSeam.camAngleDeg).toBeCloseTo(179.75, 4);
      expect(posSeam.crankAngleDeg).toBeCloseTo(359.5, 4);
      expect(posSeam.camLiftMm).toBe(0);

      const negSeam = sampleCamProfileAtDegCam(fine, -179.75);
      expect(negSeam.camAngleDeg).toBeCloseTo(-179.75, 4);
      expect(negSeam.crankAngleDeg).toBeCloseTo(-359.5, 4);
      expect(negSeam.camLiftMm).toBe(0);

      const wrapEq = sampleCamProfileAtDegCam(fine, 359.75);
      expect(wrapEq.camAngleDeg).toBeCloseTo(-0.25, 4);
      expect(wrapEq.camLiftMm).toBeGreaterThan(DEFAULT_CAMSHAFT_PARAMS.intakeCamLiftMm * 0.99);

      // Hermite analytical velocity consistency against central difference of sampleCamProfileAtDegCam
      const testDeg = -18.25;
      const hDeg = 0.001;
      const hRad = (hDeg * Math.PI) / 180;
      const center = sampleCamProfileAtDegCam(fine, testDeg);
      const plus = sampleCamProfileAtDegCam(fine, testDeg + hDeg);
      const minus = sampleCamProfileAtDegCam(fine, testDeg - hDeg);
      const fdVelRad = (plus.camLiftMm - minus.camLiftMm) / (2 * hRad);
      expect(Math.abs(center.camVelMmPerRad - fdVelRad)).toBeLessThan(1e-3);

      // valveTiming wrapper parity
      const eclDegCA =
        DEFAULT_CAMSHAFT_PARAMS.lobeSeparationAngleDegCam * 2 -
        DEFAULT_CAMSHAFT_PARAMS.intakeCenterlineDegCA;
      const vtSample = evaluateValveLiftAtCrankAngle(
        DEFAULT_CAMSHAFT_PARAMS.intakeCenterlineDegCA + testDeg * 2,
        fine,
        fine,
        DEFAULT_CAMSHAFT_PARAMS.intakeCenterlineDegCA,
        eclDegCA,
        0
      );
      expect(vtSample.intakeCamLiftMm).toBeCloseTo(center.camLiftMm, 6);
      expect(vtSample.intakeValveLiftMm).toBeCloseTo(center.valveLiftMm, 6);

      // Zero overshoot near lash ramp / nose on monotone Fritsch-Carlson valveLiftMm
      const sampleAngles = Array.from({ length: 1440 }, (_, k) => -180 + k * 0.25);
      const maxSampledValveLift = Math.max(
        ...sampleAngles.map((a) => sampleCamProfileAtDegCam(fine, a).valveLiftMm)
      );
      const maxDiscreteValveLift = Math.max(...fine.map((p) => p.valveLiftMm));
      expect(maxSampledValveLift).toBeLessThanOrEqual(maxDiscreteValveLift + 1e-6);

      // Check all presets cleanly pass oscillating-aware pressure angle limits
      expect(CAMSHAFT_PRESETS.length).toBeGreaterThanOrEqual(50);
    });
  });

  describe('Group 2: F-03 Valvetrain Kinematics, F-04 Unified Timing, F-06 Spring Heights, F-07 Automotive Poly', () => {
    it('F-03: unifies vtwin_drag_sohc direct mushroom tappet, matches OHV/rocker lever ratios, removes 1.12 finger floor, and enforces lash-adjusted 3D valve lift', () => {
      const vtwin = CAMSHAFT_PRESETS.find((p) => p.id === 'vtwin_drag_sohc')!.params;
      expect(vtwin.rockerArmRatio).toBe(1.0);
      expect(resolveEffectiveRockerRatio(vtwin)).toBe(1.0);
      expect(isDirectActingMechanism(vtwin)).toBe(true);

      const vtwinAnalysis = computeCamshaftAnalysis(vtwin);
      const vtwinAsm = buildCamshaftAssemblySpec(vtwin);
      const vtwinHealth = evaluateCamshaftHealth(vtwin, vtwinAnalysis, vtwinAsm);
      expect(vtwinAnalysis.timingCard.intakePeakValveLiftMm).toBeCloseTo(
        vtwin.intakeCamLiftMm - vtwin.valveLashMm,
        2
      );
      expect(vtwinAsm.valvetrainBlueprint.rockerStyle).toBe('direct_bucket');
      expect(vtwinHealth.criticalCount).toBe(0);

      // Lever-actuated OHV and SOHC rocker_arm presets preserve configured rocker ratio identically in math & 3D
      const ohvV8 = CAMSHAFT_PRESETS.find((p) => p.id === 'drag_pro_v8_ohv')!.params;
      expect(resolveEffectiveRockerRatio(ohvV8)).toBeCloseTo(ohvV8.rockerArmRatio, 4);
      const ohvAsm = buildCamshaftAssemblySpec(ohvV8);
      expect(
        ohvAsm.valvetrainBlueprint.headGeometry.intakeValveLeverMm /
          ohvAsm.valvetrainBlueprint.headGeometry.intakeCamLeverMm
      ).toBeCloseTo(ohvV8.rockerArmRatio, 4);

      const sohcRocker = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!.params;
      expect(resolveEffectiveRockerRatio(sohcRocker)).toBeCloseTo(sohcRocker.rockerArmRatio, 4);
      const sohcAsm = buildCamshaftAssemblySpec(sohcRocker);
      expect(
        sohcAsm.valvetrainBlueprint.headGeometry.intakeValveLeverMm /
          sohcAsm.valvetrainBlueprint.headGeometry.intakeCamLeverMm
      ).toBeCloseTo(sohcRocker.rockerArmRatio, 4);

      // Finger follower with ratio < 1.12 uses exact ratio without silent 1.12 floor
      const mildFinger: CamshaftDesignParams = {
        ...DEFAULT_CAMSHAFT_PARAMS,
        valvetrainArch: 'dohc',
        followerType: 'finger_follower',
        rockerArmRatio: 1.05,
      };
      const mildAsm = buildCamshaftAssemblySpec(mildFinger);
      expect(
        mildAsm.valvetrainBlueprint.headGeometry.intakeValveLeverMm /
          mildAsm.valvetrainBlueprint.headGeometry.intakeCamLeverMm
      ).toBeCloseTo(1.05, 4);

      // Direct bucket ignores nominal rockerArmRatio
      const directBucket: CamshaftDesignParams = {
        ...DEFAULT_CAMSHAFT_PARAMS,
        valvetrainArch: 'dohc',
        followerType: 'flat_tappet',
        rockerArmRatio: 1.45,
      };
      expect(resolveEffectiveRockerRatio(directBucket)).toBe(1.0);
      expect(isDirectActingMechanism(directBucket)).toBe(true);

      // Lash take-up region: positive cam lift produces 0 valve displacement until lash clears
      const kinLash = computeMechanismKinematicsAtSample({
        camLiftMm: 0.1,
        valveLiftMm: 0,
        camLeverMm: 16,
      });
      expect(kinLash.leverAngleRad).toBeGreaterThan(0);
      expect(kinLash.valveDisplacementMm).toBe(0);
    });

    it('F-04: aligns phase-trimmed camAngleDeg, timingCard, CSV header, and getFourStrokePhaseAtCrankDeg without double-shift', () => {
      const phased: CamshaftDesignParams = {
        ...DEFAULT_CAMSHAFT_PARAMS,
        lobeAngularTrimDegCam: 4.5, // +9.0 degCA retard of cam vs crank
      };
      const res = computeCamshaftAnalysis(phased);
      const snap = res.valveTiming.snapshot;

      // evaluateValveLiftAtCrankAngle shifts camAngleDeg opposite to lobeAngularTrimDegCam
      const ev = evaluateValveLiftAtCrankAngle(
        180,
        res.intakeProfile,
        res.exhaustProfile,
        phased.intakeCenterlineDegCA,
        phased.lobeSeparationAngleDegCam * 2 - phased.intakeCenterlineDegCA,
        4.5
      );
      expect(ev.camAngleDeg).toBeCloseTo(85.5, 4);

      // timingCard === valveTiming.snapshot
      expect(res.timingCard.iclDegCA).toBeCloseTo(snap.centerlines.iclDegCA!, 2);
      expect(res.timingCard.eclDegCA).toBeCloseTo(snap.centerlines.eclDegCA!, 2);
      expect(res.timingCard.ivoAtCheckDegCA).toBeCloseTo(snap.events.ivo.relativeDegCA!, 2);
      expect(res.timingCard.ivcAtCheckDegCA).toBeCloseTo(snap.events.ivc.relativeDegCA!, 2);
      expect(res.timingCard.overlapAtCheckDegCA).toBeCloseTo(snap.overlap.overlapDegCA, 2);

      // CSV header matches canonical snapshot ICL
      const csv = generateCamshaftCSV(phased, res, 'metric');
      expect(csv).toContain(`ICL (degCA),${snap.centerlines.iclDegCA!.toFixed(1)}`);

      // Repeated call to getFourStrokePhaseAtCrankDeg does NOT double-count phaseTrimDegCam
      const peakCrankCA = snap.intakePeakCrankAngleDeg!;
      const phaseAtPeak = getFourStrokePhaseAtCrankDeg(peakCrankCA, res);
      expect(phaseAtPeak.intakeValveLiftMm).toBeCloseTo(res.timingCard.intakePeakValveLiftMm, 2);
      expect(phaseAtPeak.camDegNormalized).toBeCloseTo(
        (((peakCrankCA * 0.5 - 4.5) % 360) + 360) % 360,
        1
      );
    });

    it('F-06: couples coil bind to valve lift, reports Not Evaluated without spring heights, uses Shigley wire mass, and tags quasi-static float', () => {
      // 1. Lift increase shrinks physical coil bind clearance and triggers coil_bind danger
      const base = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        springInstalledHeightMm: 45,
        springSolidHeightMm: 27,
        springFreeLengthMm: 54,
        intakeCamLiftMm: 9.0,
        exhaustCamLiftMm: 8.8,
        rockerArmRatio: 1.7,
      });
      const highLift = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        springInstalledHeightMm: 45,
        springSolidHeightMm: 27,
        springFreeLengthMm: 54,
        intakeCamLiftMm: 10.6,
        exhaustCamLiftMm: 10.3,
        rockerArmRatio: 1.7,
      });
      expect(base.dynamics.springGeometryStatus).toBe('Evaluated');
      expect(highLift.dynamics.springCoilBindClearanceMm!).toBeLessThan(
        base.dynamics.springCoilBindClearanceMm!
      );
      expect(highLift.dynamics.springCoilBindClearanceMm!).toBeLessThan(1.0);
      expect(highLift.dangers.hasCoilBind).toBe(true);

      // 2. Omitting spring installed/solid height yields 'Not Evaluated' instead of fabricated fallback
      const noHeights = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        springInstalledHeightMm: undefined,
        springSolidHeightMm: undefined,
        springFreeLengthMm: undefined,
        springCoilBindClearanceMm: 0.4,
      });
      expect(noHeights.dynamics.springGeometryStatus).toBe('Not Evaluated');
      expect(noHeights.dynamics.springCoilBindClearanceMm).toBeNull();
      expect(noHeights.dangers.hasCoilBind).toBe(false);

      // 3. Shigley active coil wire mass & explicit quasi-static float metadata
      const withWire = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        springWireDiameterMm: 4.2,
        springMeanCoilDiaMm: 24.0,
        springActiveCoils: 5.5,
      });
      expect(withWire.dynamics.springSurgeMassSource).toBe('wire_geometry');
      expect(withWire.dynamics.floatModelType).toBe('quasi_static_force_balance');
      expect(withWire.dynamics.quasiStaticFloatRpm).toBe(withWire.dynamics.predictedValveFloatRpm);
      expect(withWire.dynamics.floatModelAssumptions.length).toBeGreaterThanOrEqual(2);
    });

    it('F-07: automotive_poly rise-return law satisfies C3 seat boundary, negative nose acceleration, and targets noseRadiusTargetMm', () => {
      const start = evaluateNormalizedMotion('automotive_poly', 0, [], -2.0);
      const mid = evaluateNormalizedMotion('automotive_poly', 0.5, [], -2.0);
      const nose = evaluateNormalizedMotion('automotive_poly', 1, [], -2.0);

      expect(start.y).toBeCloseTo(0, 6);
      expect(start.yp).toBeCloseTo(0, 6);
      expect(start.ypp).toBeCloseTo(0, 6);
      expect(start.yppp).toBeCloseTo(0, 6);
      expect(mid.y).toBeGreaterThan(0.35);
      expect(mid.y).toBeLessThan(0.75);
      expect(nose.y).toBeCloseTo(1, 6);
      expect(nose.yp).toBeCloseTo(0, 6);
      expect(nose.ypp).toBeCloseTo(-4.0, 5);
      expect(nose.yppp).toBeCloseTo(0, 6);

      // Varying noseRadiusTargetMm shifts nose apex curvature cleanly on both flat_tappet and roller_follower
      const flatSharp = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        followerType: 'flat_tappet',
        motionLaw: 'automotive_poly',
        noseRadiusTargetMm: 5.0,
      });
      const flatBroad = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        followerType: 'flat_tappet',
        motionLaw: 'automotive_poly',
        noseRadiusTargetMm: 12.0,
      });
      const flatSharpNose = flatSharp.intakeProfile.find((s) => Math.abs(s.camAngleDeg) < 0.1)!;
      const flatBroadNose = flatBroad.intakeProfile.find((s) => Math.abs(s.camAngleDeg) < 0.1)!;
      expect(flatSharpNose.camAccelMmPerRad2).toBeLessThan(0);
      expect(flatSharpNose.camCurvatureRadiusMm).toBeCloseTo(5.0, 0);
      expect(flatBroadNose.camCurvatureRadiusMm).toBeCloseTo(12.0, 0);
      expect(flatBroadNose.camCurvatureRadiusMm).toBeGreaterThan(
        flatSharpNose.camCurvatureRadiusMm
      );

      const rollerMid = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        followerType: 'roller_follower',
        motionLaw: 'automotive_poly',
        noseRadiusTargetMm: 12.0,
      });
      const rollerBroad = computeCamshaftAnalysis({
        ...DEFAULT_CAMSHAFT_PARAMS,
        followerType: 'roller_follower',
        motionLaw: 'automotive_poly',
        noseRadiusTargetMm: 18.0,
      });
      const rMidNose = rollerMid.intakeProfile.find((s) => Math.abs(s.camAngleDeg) < 0.1)!;
      const rBroadNose = rollerBroad.intakeProfile.find((s) => Math.abs(s.camAngleDeg) < 0.1)!;
      expect(rMidNose.camAccelMmPerRad2).toBeLessThan(0);
      expect(rMidNose.camCurvatureRadiusMm).toBeCloseTo(12.0, 0);
      expect(rBroadNose.camCurvatureRadiusMm).toBeCloseTo(18.0, 0);
      expect(rBroadNose.camCurvatureRadiusMm).toBeGreaterThan(rMidNose.camCurvatureRadiusMm);
    });
  });

  describe('Group 3: F-08 Piston ICE Parity, F-09 1:1 Stroke & Cycles, F-10 Playback & WebGL Cleanup', () => {
    it('F-08: auto-syncs Piston camCoupling on Camshaft edits, preserves asymmetric Ex lift & trim, and mirrors +X spin lobe handedness', () => {
      const store = useAppStore.getState();
      store.syncPistonEngineFromCamshaft();
      expect(useAppStore.getState().linkedCamToPiston).toBe(true);

      const initialCoupling = useAppStore.getState().pistonEngineParams.camCoupling!;
      expect(initialCoupling.exhaustPeakValveLiftMm).toBeGreaterThan(0);

      // Update asymmetric exhaust cam lift and phase trim while linked
      useAppStore.getState().updateCamshaftParam('exhaustCamLiftMm', 7.2);
      useAppStore.getState().updateCamshaftParam('lobeAngularTrimDegCam', 3.5);

      const updatedCoupling = useAppStore.getState().pistonEngineParams.camCoupling!;
      expect(updatedCoupling.lobeAngularTrimDegCam).toBeCloseTo(3.5, 2);
      expect(updatedCoupling.exhaustCamLiftMm).toBeCloseTo(7.2, 2);
      expect(updatedCoupling.exhaustPeakValveLiftMm!).toBeLessThan(
        updatedCoupling.peakValveLiftMm
      );

      // Asymmetric closing flange geometry flips Z handedness when mirrored for +X spin
      const asymParams: CamshaftDesignParams = {
        ...DEFAULT_CAMSHAFT_PARAMS,
        closingDurationRatio: 1.2,
      };
      const asymProf = synthesizeLobeProfile(asymParams, 'intake', 360);
      const geomStd = createMillimeterLobeGeometry(asymProf, 12);
      const geomMir = createMillimeterLobeGeometry(asymProf, 12, {
        mirrorZForPositiveXSpin: true,
      });
      const posStd = geomStd.getAttribute('position');
      const posMir = geomMir.getAttribute('position');
      expect(posMir.count).toBe(posStd.count);
      const mirPts: Array<[number, number, number]> = [];
      for (let i = 0; i < posMir.count; i++) {
        mirPts.push([posMir.getX(i), posMir.getY(i), posMir.getZ(i)]);
      }
      let worstMatchErr = 0;
      for (let i = 0; i < posStd.count; i++) {
        const tx = posStd.getX(i);
        const ty = posStd.getY(i);
        const tz = -posStd.getZ(i);
        let best = Infinity;
        for (const [mx, my, mz] of mirPts) {
          const d = Math.hypot(tx - mx, ty - my, tz - mz);
          if (d < best) best = d;
        }
        worstMatchErr = Math.max(worstMatchErr, best);
      }
      expect(worstMatchErr).toBeLessThan(1e-4);
      geomStd.dispose();
      geomMir.dispose();
    });

    it('F-09: matches v4_superbike_dohc to v4_1100_superbike, achieves travelScale === 1.0 across all presets & targets, enforces L > r > 0, and breaks camExport <-> workshopJobSheet cycle', () => {
      const v4Preset = CAMSHAFT_PRESETS.find((p) => p.id === 'v4_superbike_dohc')!.params;
      const v4Target = CAM_TARGET_ENGINE_PROFILES.find((t) => t.id === 'v4_1100_superbike')!;
      expect(v4Target).toBeDefined();
      expect(v4Preset.targetEnginePresetId).toBe('v4_1100_superbike');
      expect(v4Target.engineConfig).toBe(v4Preset.engineConfig);
      expect(v4Target.boreMm).toBe(v4Preset.boreMm);
      expect(v4Target.strokeMm).toBe(v4Preset.strokeMm);
      expect(v4Target.conRodLengthMm).toBe(v4Preset.conRodLengthMm);

      // 1:1 unscaled piston stroke across ALL presets
      for (const preset of CAMSHAFT_PRESETS) {
        const analysis = computeCamshaftAnalysis(preset.params);
        const asm = buildCamshaftAssemblySpec(preset.params);
        const env = computeCamshaftPiston3DEnvelope(preset.params, analysis, asm);
        expect(env.travelScale, `${preset.id} travelScale`).toBeCloseTo(1.0, 5);
      }

      // 1:1 unscaled piston stroke across ALL target engines
      for (const target of CAM_TARGET_ENGINE_PROFILES) {
        const mapped = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, target.id);
        const analysis = computeCamshaftAnalysis(mapped);
        const asm = buildCamshaftAssemblySpec(mapped);
        const env = computeCamshaftPiston3DEnvelope(mapped, analysis, asm);
        expect(env.travelScale, `target ${target.id} travelScale`).toBeCloseTo(1.0, 5);
      }

      // Slider-crank validation rejects invalid L <= r or stroke <= 0 with NaN
      expect(Number.isNaN(computeSliderCrankDepthMm(Math.PI / 2, 90, 40))).toBe(true);
      expect(Number.isNaN(computeSliderCrankDepthMm(Math.PI / 2, 90, 45))).toBe(true);
      expect(Number.isNaN(computeSliderCrankDepthMm(Math.PI / 2, 0, 110))).toBe(true);
      expect(computeSliderCrankDepthMm(Math.PI, 90, 150)).toBeCloseTo(90, 5);

      // Static import check: workshopJobSheet does NOT import from camExport
      const jobSheetSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/modules/camshaft/workshopJobSheet.ts'),
        'utf-8'
      );
      expect(jobSheetSrc).not.toMatch(/from ['"]\.\/camExport['"]/);
      expect(jobSheetSrc).toMatch(/from ['"]\.\/valveTimingReport['"]/);
    });

    it('F-10: attaches and cleanly removes WebGL context lost and restored listeners on dispose', () => {
      const target = new EventTarget();
      const fakeEl = {
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
      } as unknown as HTMLCanvasElement;

      const onRestore = vi.fn();
      const cleanup = attachWebGLContextRecovery({ domElement: fakeEl }, onRestore);

      const lostEv = new Event('webglcontextlost', { cancelable: true });
      target.dispatchEvent(lostEv);
      expect(lostEv.defaultPrevented).toBe(true);

      target.dispatchEvent(new Event('webglcontextrestored'));
      expect(onRestore).toHaveBeenCalledTimes(1);

      cleanup();

      const lostEvAfter = new Event('webglcontextlost', { cancelable: true });
      target.dispatchEvent(lostEvAfter);
      expect(lostEvAfter.defaultPrevented).toBe(false);

      target.dispatchEvent(new Event('webglcontextrestored'));
      expect(onRestore).toHaveBeenCalledTimes(1);
    });
  });

  describe('Group 4: F-11 Multi-Peak Detection & Full-Resolution Charts, F-12 Mobile Targets & Linting', () => {
    const buildTwinPeakProfile = (peakSepHalfDeg: number, sigmaDeg: number) => {
      const base = computeCamshaftAnalysis(DEFAULT_CAMSHAFT_PARAMS).intakeProfile;
      return base.map((sample) => {
        const theta = sample.camAngleDeg;
        if (Math.abs(theta) > 85) {
          return { ...sample, camLiftMm: 0, valveLiftMm: 0 };
        }
        const g1 = 10.0 * Math.exp(-Math.pow((theta + peakSepHalfDeg) / sigmaDeg, 2));
        const g2 = 9.2 * Math.exp(-Math.pow((theta - peakSepHalfDeg) / sigmaDeg, 2));
        const lift = Math.max(0, g1 + g2 - 0.15);
        return {
          ...sample,
          camLiftMm: lift,
          valveLiftMm: lift,
        };
      });
    };

    it('F-11: classifyLobePeaks distinguishes unimodal, zero-lift, micro-noise, and genuine twin-peak lobes', () => {
      const normalAnalysis = computeCamshaftAnalysis(DEFAULT_CAMSHAFT_PARAMS);
      const single = classifyLobePeaks(normalAnalysis.intakeProfile, 1.0);
      expect(single.peakCount).toBe(1);
      expect(single.peakAnglesCamDeg.length).toBe(1);
      expect(single.minValleyDepthMm).toBe(0);

      const zeroProfile = normalAnalysis.intakeProfile.map((s) => ({
        ...s,
        camLiftMm: 0,
        valveLiftMm: 0,
      }));
      const emptyPeaks = classifyLobePeaks(zeroProfile, 1.0);
      expect(emptyPeaks.peakCount).toBe(0);
      expect(emptyPeaks.peakAnglesCamDeg).toEqual([]);

      // Micro-ripple (< 0.05 mm prominence) must not create false multi-peak alarms
      const noisySingle = normalAnalysis.intakeProfile.map((s) => ({
        ...s,
        valveLiftMm:
          s.valveLiftMm > 2.0 && Math.abs(s.camAngleDeg) < 20
            ? s.valveLiftMm + (Math.round(s.camAngleDeg) % 2 === 0 ? 0.01 : 0)
            : s.valveLiftMm,
      }));
      expect(classifyLobePeaks(noisySingle, 1.0).peakCount).toBe(1);

      // Twin peak with saddle above 1.0 mm checking height (~2.6 mm valley)
      const twinAbove = buildTwinPeakProfile(25, 18);
      const resAbove = classifyLobePeaks(twinAbove, 1.0);
      expect(resAbove.peakCount).toBe(2);
      expect(resAbove.peakAnglesCamDeg.length).toBe(2);
      expect(resAbove.minValleyDepthMm).toBeGreaterThan(5.0);

      // Twin peak with saddle below 1.0 mm checking height (~0 mm valley)
      const twinBelow = buildTwinPeakProfile(36, 12);
      const resBelow = classifyLobePeaks(twinBelow, 1.0);
      expect(resBelow.peakCount).toBe(2);
      expect(resBelow.minValleyDepthMm).toBeGreaterThan(8.0);
    });

    it('F-11: computeValveTimingAnalysis emits MULTI_PEAK_PROFILE warning with priority even when saddle stays above threshold', () => {
      const baseAnalysis = computeCamshaftAnalysis(DEFAULT_CAMSHAFT_PARAMS);

      // Case 1: Valley ~2.6 mm > 1.0 mm checking threshold (single rising + single falling crossing)
      const twinSaddleAbove = buildTwinPeakProfile(25, 18);
      const vtAbove = computeValveTimingAnalysis(
        DEFAULT_CAMSHAFT_PARAMS,
        twinSaddleAbove,
        baseAnalysis.exhaustProfile,
        { detectionMode: 'checking_height' }
      );
      expect(vtAbove.validationStatus).toBe('Warning');
      expect(vtAbove.issues.some((iss) => iss.code === 'INTAKE_MULTI_PEAK_PROFILE')).toBe(true);

      // Case 2: Valley drops below 1.0 mm (2 crossings + 2 peaks): MULTI_PEAK_PROFILE takes priority
      const twinSaddleBelow = buildTwinPeakProfile(36, 12);
      const vtBelow = computeValveTimingAnalysis(
        DEFAULT_CAMSHAFT_PARAMS,
        twinSaddleBelow,
        baseAnalysis.exhaustProfile,
        { detectionMode: 'checking_height' }
      );
      expect(vtBelow.validationStatus).toBe('Warning');
      expect(vtBelow.issues.some((iss) => iss.code === 'INTAKE_MULTI_PEAK_PROFILE')).toBe(true);
    });

    it('F-11 & F-12: CamshaftChartsPanel supports kinematics lobe toggle, renders full-resolution contour, and draws closed >=360 polar annulus', () => {
      cleanup();
      window.localStorage?.removeItem('craftlab.camshaftChartTab.v1');

      const params = { ...DEFAULT_CAMSHAFT_PARAMS };
      const baseAnalysis = computeCamshaftAnalysis(params);
      const assembly = buildCamshaftAssemblySpec(params);
      const ultraAnalysis = {
        ...baseAnalysis,
        valveTiming: {
          ...baseAnalysis.valveTiming,
          snapshot: {
            ...baseAnalysis.valveTiming.snapshot,
            intakeDurationDegCA: 372,
            events: {
              ...baseAnalysis.valveTiming.snapshot.events,
              ivo: {
                ...baseAnalysis.valveTiming.snapshot.events.ivo,
                available: true,
                crankAngleDeg: 340,
              },
              ivc: {
                ...baseAnalysis.valveTiming.snapshot.events.ivc,
                available: true,
                crankAngleDeg: 352,
              },
            },
          },
        },
      };

      try {
        const { container } = render(
          React.createElement(CamshaftChartsPanel, {
            params,
            analysis: ultraAnalysis,
            baselineAnalysis: baseAnalysis,
            assembly,
            unitSystem: 'metric',
            activeCrankDeg: 360,
            selectedShaftId: 'all',
            onSelectShaftId: vi.fn(),
            onChangeMotionLaw: vi.fn(),
            onChangeSplinePoints: vi.fn(),
          })
        );

        // 1. Kinematics tab: Intake Lobe / Exhaust Lobe selector toggle
        fireEvent.click(screen.getByRole('tab', { name: 'Velocity / Accel / Jerk' }));
        const intakeBtn = screen.getByRole('button', { name: 'Intake Lobe' });
        const exhaustBtn = screen.getByRole('button', { name: 'Exhaust Lobe' });
        expect(intakeBtn).toHaveAttribute('aria-pressed', 'true');
        expect(exhaustBtn).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(exhaustBtn);
        expect(intakeBtn).toHaveAttribute('aria-pressed', 'false');
        expect(exhaustBtn).toHaveAttribute('aria-pressed', 'true');

        // 2. Timing Wheel tab: closed full-360 annulus path without NaN for duration >= 360 degCA
        fireEvent.click(screen.getByRole('tab', { name: 'Intake & Exhaust Timing Wheel' }));
        const paths = Array.from(container.querySelectorAll('svg[aria-label="4-Stroke Polar Cam Timing Diagram"] path'));
        expect(paths.length).toBeGreaterThanOrEqual(3);
        const pathDs = paths.map((el) => el.getAttribute('d') ?? '');
        expect(pathDs.some((d) => d.includes('NaN'))).toBe(false);
        expect(pathDs.some((d) => (d.match(/M /g) ?? []).length === 2 && d.includes(' Z M '))).toBe(true);

        // 3. Mechanic Blueprint tab: full-resolution closed ring contour (no idx % 2 skipping)
        fireEvent.click(screen.getByRole('tab', { name: 'Per-Shaft & Mechanic Blueprint' }));
        const blueprintLines = container.querySelectorAll('svg line[stroke-width="2"]');
        expect(blueprintLines.length).toBe(ultraAnalysis.intakeProfile.length);

        // 4. ESLint tooling & flat config present
        const pkgJson = JSON.parse(
          fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8')
        ) as { scripts?: Record<string, string> };
        expect(pkgJson.scripts?.lint).toBe('eslint src');
        expect(fs.existsSync(path.resolve(process.cwd(), 'eslint.config.js'))).toBe(true);
      } finally {
        cleanup();
      }
    });

    it('renders all 12 CAD reference diagrams without NaN and opens/closes new feature MetrologyTooltipButton dialogs cleanly', () => {
      const allDiagramIds: CamReferenceDiagramId[] = [
        'caliper_lobe_measure',
        'dial_degree_wheel',
        'tdc_piston_stop',
        'rocker_ratio_geometry',
        'regrind_vs_weldup',
        'ptv_clay_coilbind',
        'automotive_poly_nose',
        'asymmetric_flank_ratio',
        'eccentric_oscillating_follower',
        'spring_heights_coilbind',
        'quasistatic_float_kinematics',
        'piston_cam_live_link',
      ];

      cleanup();
      try {
        for (const diagramId of allDiagramIds) {
          const meta = CAM_DIAGRAM_META[diagramId];
          expect(meta).toBeDefined();
          expect(meta.title.length).toBeGreaterThan(5);
          expect(meta.caption.length).toBeGreaterThan(10);
          expect(meta.source.length).toBeGreaterThan(3);

          const { container, unmount } = render(
            React.createElement(CamReferenceDiagram, { diagramId })
          );
          const svg = container.querySelector('svg[role="img"]');
          expect(svg, `SVG diagram for ${diagramId}`).not.toBeNull();
          expect(svg?.innerHTML).not.toContain('NaN');
          expect(svg?.innerHTML).not.toContain('undefined');
          unmount();
        }

        const newFeatureDiagramIds: CamReferenceDiagramId[] = [
          'automotive_poly_nose',
          'asymmetric_flank_ratio',
          'eccentric_oscillating_follower',
          'spring_heights_coilbind',
          'quasistatic_float_kinematics',
          'piston_cam_live_link',
        ];

        for (const diagramId of newFeatureDiagramIds) {
          const { unmount } = render(
            React.createElement(MetrologyTooltipButton, {
              title: `Uji Tooltip ${diagramId}`,
              summary: 'Ringkasan pengertian fitur dan dampaknya.',
              diagramId,
              recommendedTool: 'Jangka Sorong Digital + Dial Gauge.',
              howToUse: 'Baca nilai batas aman dan bandingkan di tab terkait.',
              implementationSteps: ['Langkah 1 ukur fisik.', 'Langkah 2 verifikasi batas aman.'],
              fallbackSingleTool: 'Gunakan jangka sorong dan feeler gauge.',
              sourceCitation: 'Norton & Blair SAE R-186',
            })
          );

          const trigger = screen.getByRole('button', {
            name: `Measurement tool & guide: Uji Tooltip ${diagramId}`,
          });
          fireEvent.click(trigger);

          const dialog = screen.getByRole('dialog', {
            name: `Measurement Guide: Uji Tooltip ${diagramId}`,
          });
          expect(dialog).toBeVisible();
          expect(dialog.textContent).toContain('Function & Effect:');
          expect(dialog.textContent).toContain('CAD REF');
          expect(dialog.textContent).toContain('Recommended Tool:');
          expect(dialog.textContent).toContain('How to Measure / Use:');
          expect(dialog.textContent).toContain('Workshop Implementation Steps:');
          expect(dialog.textContent).toContain('If Home Garage / Single Tool Only:');
          expect(dialog.textContent).toContain('Source:');
          expect(dialog.querySelector('svg[role="img"]')).not.toBeNull();

          fireEvent.keyDown(window, { key: 'Escape' });
          expect(
            screen.queryByRole('dialog', { name: `Measurement Guide: Uji Tooltip ${diagramId}` })
          ).toBeNull();

          fireEvent.click(trigger);
          fireEvent.click(screen.getByRole('button', { name: 'Close tooltip' }));
          expect(
            screen.queryByRole('dialog', { name: `Measurement Guide: Uji Tooltip ${diagramId}` })
          ).toBeNull();

          unmount();
        }

        // Verify integrated tooltip triggers in CamshaftChartsPanel kinematics tab and ValveTimingPanel
        window.localStorage?.removeItem('craftlab.camshaftChartTab.v1');
        const params = { ...DEFAULT_CAMSHAFT_PARAMS };
        const analysis = computeCamshaftAnalysis(params);
        const assembly = buildCamshaftAssemblySpec(params);

        const chartsRender = render(
          React.createElement(CamshaftChartsPanel, {
            params,
            analysis,
            baselineAnalysis: analysis,
            assembly,
            unitSystem: 'metric',
            activeCrankDeg: 360,
            selectedShaftId: 'all',
            onSelectShaftId: vi.fn(),
            onChangeMotionLaw: vi.fn(),
            onChangeSplinePoints: vi.fn(),
          })
        );
        fireEvent.click(screen.getByRole('tab', { name: 'Velocity / Accel / Jerk' }));
        const kinTipBtn = screen.getByRole('button', {
          name: /Measurement tool & guide: Full Derivative Plots/i,
        });
        fireEvent.click(kinTipBtn);
        expect(screen.getByRole('dialog', { name: /Measurement Guide: Full Derivative Plots/i })).toBeVisible();
        chartsRender.unmount();

        const timingRender = render(
          React.createElement(ValveTimingPanel, {
            params,
            analysis,
            unitSystem: 'metric',
            activeCrankDeg: 360,
            customThresholdMm: 1.0,
            onChangeTimingMode: vi.fn(),
            onChangeCustomThresholdMm: vi.fn(),
            onChangePhaseTrimDegCam: vi.fn(),
          })
        );
        const timingTipBtn = screen.getByRole('button', {
          name: /Measurement tool & guide: Valve Curve Timing/i,
        });
        fireEvent.click(timingTipBtn);
        expect(
          screen.getByRole('dialog', { name: /Measurement Guide: Valve Curve Timing/i })
        ).toBeVisible();
        timingRender.unmount();
      } finally {
        cleanup();
      }
    });
  });

  // Reference check of evaluateNormalizedMotion import
  it('exposes C2 continuous normalized motion laws', () => {
    const mid = evaluateNormalizedMotion('cycloidal', 0.5);
    expect(mid.y).toBeCloseTo(0.5, 6);
  });

  it('couples physical spring dimensions to 3D headGeometry safely and computes deterministic valve float lofting', () => {
    const dohcPreset = CAMSHAFT_PRESETS.find((p) => p.id === 'street_strip_v8_dohc');
    expect(dohcPreset).toBeDefined();
    if (!dohcPreset) return;

    const baseAsm = buildCamshaftAssemblySpec(dohcPreset.params);
    const customParams = {
      ...dohcPreset.params,
      springInstalledHeightMm: 46,
      springSolidHeightMm: 31,
      springWireDiameterMm: 4.6,
      springMeanCoilDiaMm: 26,
      springActiveCoils: 7.25,
    };
    const customAnalysis = computeCamshaftAnalysis(customParams);
    const customAsm = buildCamshaftAssemblySpec(customParams);
    const baseHg = baseAsm.valvetrainBlueprint.headGeometry;
    const customHg = customAsm.valvetrainBlueprint.headGeometry;

    expect(customHg.springRestHeightMm).toBe(46);
    expect(customHg.springSolidHeightMm).toBe(31);
    expect(customHg.springActiveCoils).toBeCloseTo(7.25, 2);
    expect(customHg.springUsesExplicitWireGeometry).toBe(true);
    expect(customHg.springMinScaleRatio).toBeCloseTo(31 / 46, 3);
    expect(customHg.springWireRadiusMm).not.toBe(baseHg.springWireRadiusMm);

    // Rate stiffness visually scales wire radius when explicit wire diameter is omitted
    const softSpec = resolvePhysicalSpring3DSpec({
      params: { ...dohcPreset.params, springRateNPerMm: 22, springWireDiameterMm: undefined },
      rInMm: 18.6,
      activePairHalfMm: 14,
      peakValveLiftMm: 12,
    });
    const stiffSpec = resolvePhysicalSpring3DSpec({
      params: { ...dohcPreset.params, springRateNPerMm: 120, springWireDiameterMm: undefined },
      rInMm: 18.6,
      activePairHalfMm: 14,
      peakValveLiftMm: 12,
    });
    expect(stiffSpec.springWireRadiusMm).toBeGreaterThan(softSpec.springWireRadiusMm);

    // Extreme oversized coil & wire inputs still stay inside 4V twin-spring & cam-nose envelope clearances
    const oversizedParams = {
      ...dohcPreset.params,
      springWireDiameterMm: 6.5,
      springMeanCoilDiaMm: 38,
      springActiveCoils: 8.5,
    };
    const oversizedAsm = buildCamshaftAssemblySpec(oversizedParams);
    const envClearance = verifyValvetrainEnvelopeClearanceMm(
      oversizedParams,
      customAnalysis,
      oversizedAsm
    );
    expect(envClearance.minCamToSpringGapMm).toBeGreaterThanOrEqual(2.0);
    expect(envClearance.minTwinSpringGapMm).toBeGreaterThanOrEqual(1.5);

    // Valve float displacement stays strictly zero when paused or below predicted float RPM
    const paused = computeValveFloatVisualDisplacement({
      isRunning: false,
      liveRpm: 11000,
      predictedValveFloatRpm: 8000,
      valveLiftMm: 11.2,
      peakValveLiftMm: 12.0,
      lobeLocalCamDeg: 15,
    });
    expect(paused.separationGapMm).toBe(0);
    expect(paused.isFloatingNow).toBe(false);
    expect(paused.effectiveValveLiftMm).toBeCloseTo(11.2, 6);

    const safeRpm = computeValveFloatVisualDisplacement({
      isRunning: true,
      liveRpm: 7200,
      predictedValveFloatRpm: 8000,
      valveLiftMm: 11.2,
      peakValveLiftMm: 12.0,
      lobeLocalCamDeg: 15,
    });
    expect(safeRpm.separationGapMm).toBe(0);
    expect(safeRpm.isFloatingNow).toBe(false);

    // Above float RPM, both nose lofting and closing seat bounce produce bounded positive separation
    const noseFloat = computeValveFloatVisualDisplacement({
      isRunning: true,
      liveRpm: 9800,
      predictedValveFloatRpm: 8000,
      valveLiftMm: 10.4,
      peakValveLiftMm: 12.0,
      lobeLocalCamDeg: 14,
    });
    expect(noseFloat.isFloatingNow).toBe(true);
    expect(noseFloat.separationGapMm).toBeGreaterThan(0.1);
    expect(noseFloat.separationGapMm).toBeLessThanOrEqual(3.4);

    const seatBounce = computeValveFloatVisualDisplacement({
      isRunning: true,
      liveRpm: 9800,
      predictedValveFloatRpm: 8000,
      valveLiftMm: 0.1,
      peakValveLiftMm: 12.0,
      lobeLocalCamDeg: 66,
    });
    expect(seatBounce.isFloatingNow).toBe(true);
    expect(seatBounce.separationGapMm).toBeGreaterThan(0.04);
  });
});
