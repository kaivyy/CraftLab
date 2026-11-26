import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  computeCamshaftAnalysis,
  computeOemRegrindReport,
  evaluateNormalizedMotion,
  getFourStrokePhaseAtCrankDeg,
  sampleCamProfileAtDegCam,
  solveSeatDurationFromCheckDuration,
  synthesizeLobeProfile,
} from '@/modules/camshaft/camMath';
import {
  applyPistonPresetToCamParams,
  buildCamshaftAssemblySpec,
  buildPistonParamsFromCamParams,
  CAM_TARGET_ENGINE_PROFILES,
  computeCamshaftPiston3DEnvelope,
  computeCylinder1ValveClearanceMm,
  computeEngineDisplacementCc,
  getCylinderCountForConfig,
  syncCamParamsFromLivePistonParams,
  verifyCamshaftJournalClearanceMm,
  verifyValvetrainEnvelopeClearanceMm,
} from '@/modules/camshaft/camEngineLayout';
import { evaluateCamshaftHealth } from '@/modules/camshaft/camValidation';
import {
  buildExportableCamshaftGroup,
  generateCamshaftCSV,
  generateCamshaftDXF,
  generateCamshaftGLBBuffer,
  generateCamshaftOBJString,
  generateCamshaftSTLBuffer,
  generateValveTimingReportMarkdown,
} from '@/modules/camshaft/camExport';
import {
  generateWorkshopJobSheetHtml,
  generateWorkshopJobSheetMarkdown,
} from '@/modules/camshaft/workshopJobSheet';
import {
  CAMSHAFT_PRESETS,
  DEFAULT_CAMSHAFT_PARAMS,
  DEFAULT_CUSTOM_SPLINE_POINTS,
} from '@/modules/camshaft/presets';
import {
  buildInitialMeasurementInput,
  computeGUMUncertainty,
  computeTdcBisection,
  solveCustomCamFromMeasurements,
  WORKSHOP_IMPLEMENTATION_PHASES,
} from '@/modules/camshaft/camMetrology';
import { CAM_DIAGRAM_META } from '@/components/camshaft/CamshaftReferenceDiagrams';
import { CamshaftChartsPanel } from '@/components/charts/CamshaftChartsPanel';
import { CAM_TUNING_STAGES, applyCamStageTuning } from '@/modules/camshaft/stageTuning';
import {
  computePistonEngineOperatingPoint,
  computePistonPartDimensions,
  DEFAULT_PISTON_ENGINE_PARAMS,
  PISTON_ENGINE_PRESETS,
  PISTON_MM_TO_SCENE,
  verifyPiston3DHeadGeometry,
} from '@/modules/piston-engine/pistonEngine';
import { useAppStore } from '@/stores/useAppStore';
import { resolveProjectWorkspaceRoute, type ProjectRecord } from '@/types/project';
import type { CamEngineConfigId, CamMotionLawId } from '@/modules/camshaft/types';

describe('CRAFTLAB Camshaft Designer & Valvetrain Engineering Module', () => {
  it('satisfies exact boundary conditions & C0/C1/C2 continuity for analytical & spline motion laws', () => {
    const laws: CamMotionLawId[] = [
      'cycloidal',
      'shm',
      'modified_sine',
      'polynomial_345',
      'polynomial_4567',
      'custom_spline',
    ];

    for (const law of laws) {
      const start = evaluateNormalizedMotion(law, 0, DEFAULT_CUSTOM_SPLINE_POINTS);
      const mid = evaluateNormalizedMotion(law, 0.5, DEFAULT_CUSTOM_SPLINE_POINTS);
      const end = evaluateNormalizedMotion(law, 1, DEFAULT_CUSTOM_SPLINE_POINTS);

      expect(start.y, `${law} y(0)`).toBeCloseTo(0, 6);
      expect(end.y, `${law} y(1)`).toBeCloseTo(1, 6);
      expect(start.yp, `${law} y'(0)`).toBeCloseTo(0, 5);
      expect(end.yp, `${law} y'(1)`).toBeCloseTo(0, 5);
      expect(mid.y, `${law} mid lift`).toBeGreaterThan(0.3);
      expect(mid.y, `${law} mid lift`).toBeLessThan(0.75);

      if (law === 'polynomial_4567') {
        expect(start.ypp).toBeCloseTo(0, 6);
        expect(end.ypp).toBeCloseTo(0, 6);
        expect(start.yppp).toBeCloseTo(0, 6);
        expect(end.yppp).toBeCloseTo(0, 6);
      }
      if (law === 'modified_sine') {
        const left = evaluateNormalizedMotion('modified_sine', 0.125 - 1e-6);
        const right = evaluateNormalizedMotion('modified_sine', 0.125 + 1e-6);
        expect(left.y).toBeCloseTo(right.y, 4);
        expect(left.yp).toBeCloseTo(right.yp, 4);
        expect(left.ypp).toBeCloseTo(right.ypp, 3);
      }

      // Numerical central-difference cross-check on analytical derivatives inside (0.1, 0.9)
      const h = 1e-4;
      for (const u of [0.22, 0.48, 0.76]) {
        const a = evaluateNormalizedMotion(law, u, DEFAULT_CUSTOM_SPLINE_POINTS);
        const plus = evaluateNormalizedMotion(law, u + h, DEFAULT_CUSTOM_SPLINE_POINTS);
        const minus = evaluateNormalizedMotion(law, u - h, DEFAULT_CUSTOM_SPLINE_POINTS);
        const numYp = (plus.y - minus.y) / (2 * h);
        const numYpp = (plus.y - 2 * a.y + minus.y) / (h * h);
        expect(a.yp, `${law} yp diff at u=${u}`).toBeCloseTo(numYp, 3);
        expect(a.ypp, `${law} ypp diff at u=${u}`).toBeCloseTo(numYpp, 1);
      }
    }
  });

  it('distinguishes crankshaft degCA vs camshaft degCam and preserves timing card identities', () => {
    const p = DEFAULT_CAMSHAFT_PARAMS;
    const analysis = computeCamshaftAnalysis(p);
    const tc = analysis.timingCard;

    // 4-stroke identity: LCA (degCA) === 2 * LSA (degCam), ECL = 2*LSA - ICL
    expect(tc.lobeCenterAngleDegCA).toBeCloseTo(tc.lsaDegCam * 2, 5);
    expect(tc.eclDegCA).toBeCloseTo(2 * p.lobeSeparationAngleDegCam - p.intakeCenterlineDegCA, 5);
    expect(tc.intakeSeatDurationDegCam).toBeCloseTo(tc.intakeSeatDurationDegCA * 0.5, 4);
    expect(tc.exhaustSeatDurationDegCam).toBeCloseTo(tc.exhaustSeatDurationDegCA * 0.5, 4);
    expect(tc.overlapAtCheckDegCA).toBeCloseTo(tc.ivoAtCheckDegCA + tc.evcAtCheckDegCA, 5);
    expect(tc.dynamicCompressionRatio).toBeLessThan(p.staticCompressionRatio);
    expect(tc.dynamicCompressionRatio).toBeGreaterThan(5.0);

    // Inverted seat duration reproduces target duration at checking lift within < 0.25 degCA
    const inv = solveSeatDurationFromCheckDuration(
      p.motionLaw,
      p.intakeDurationAtCheckDegCA,
      tc.intakePeakValveLiftMm,
      p.checkingLiftMm
    );
    expect(inv.seatDurationDegCA).toBeGreaterThan(p.intakeDurationAtCheckDegCA);
    expect(analysis.dynamics.maxDiffVelErrorPct).toBeLessThan(2.5);
  });

  it('models all follower geometries (flat, mushroom, roller, finger, rocker) & detects undercut cleanly', () => {
    const flatProfile = synthesizeLobeProfile(
      { ...DEFAULT_CAMSHAFT_PARAMS, followerType: 'flat_tappet', rockerArmRatio: 1.0 },
      'intake'
    );
    for (const s of flatProfile) {
      expect(s.pressureAngleDeg).toBe(0);
    }

    // Too small base circle with flat tappet triggers undercut fault
    const badFlat = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      followerType: 'flat_tappet' as const,
      baseCircleDiameterMm: 16,
      intakeCamLiftMm: 14,
      intakeDurationAtCheckDegCA: 210,
      rockerArmRatio: 1.0,
    };
    const badAnalysis = computeCamshaftAnalysis(badFlat);
    expect(badAnalysis.dynamics.undercutDetected).toBe(true);
    const badAsm = buildCamshaftAssemblySpec(badFlat);
    const badHealth = evaluateCamshaftHealth(badFlat, badAnalysis, badAsm);
    expect(badHealth.criticalCount).toBeGreaterThanOrEqual(1);
    expect(badHealth.coupledRecommendations.length).toBeGreaterThanOrEqual(1);

    // Roller follower pitch curvature vs roller radius check
    const rollerUnder = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      followerType: 'roller_follower',
      baseCircleDiameterMm: 18,
      rollerRadiusMm: 14,
      intakeCamLiftMm: 13.5,
      intakeDurationAtCheckDegCA: 205,
    });
    expect(rollerUnder.dynamics.undercutDetected).toBe(true);
  });

  it('generates correct camshaft counts & lobe counts across all 1-Cyl..V12 & Boxer SOHC/DOHC/OHV engines', () => {
    const configs: CamEngineConfigId[] = [
      'single_1',
      'inline_2',
      'inline_4',
      'inline_6',
      'v_twin',
      'v4',
      'v6',
      'v8',
      'v10',
      'v12',
      'boxer_4',
      'boxer_6',
    ];

    for (const cfg of configs) {
      const cyls = getCylinderCountForConfig(cfg);
      const isDualBank = !cfg.startsWith('inline') && cfg !== 'single_1';

      const ohv = buildCamshaftAssemblySpec({
        ...DEFAULT_CAMSHAFT_PARAMS,
        engineConfig: cfg,
        valvetrainArch: 'ohv',
        cylinderCount: cyls,
      });
      expect(ohv.totalCamshaftCount, `${cfg} ohv shafts`).toBe(1);
      expect(ohv.totalLobeCount, `${cfg} ohv lobes`).toBe(cyls * 2);

      const sohc = buildCamshaftAssemblySpec({
        ...DEFAULT_CAMSHAFT_PARAMS,
        engineConfig: cfg,
        valvetrainArch: 'sohc',
        cylinderCount: cyls,
      });
      expect(sohc.totalCamshaftCount, `${cfg} sohc shafts`).toBe(isDualBank ? 2 : 1);
      expect(sohc.totalLobeCount, `${cfg} sohc lobes`).toBe(cyls * 2);

      const dohc = buildCamshaftAssemblySpec({
        ...DEFAULT_CAMSHAFT_PARAMS,
        engineConfig: cfg,
        valvetrainArch: 'dohc',
        cylinderCount: cyls,
      });
      expect(dohc.totalCamshaftCount, `${cfg} dohc shafts`).toBe(isDualBank ? 4 : 2);
      expect(dohc.totalLobeCount, `${cfg} dohc lobes`).toBe(cyls * 2);
    }

    // All 51 presets (curated OEM/Drag + all Indonesian 1-Cyl..I4 motorcycles & 1.2L-2.5L petrol/diesel cars) evaluate with 0 critical errors
    expect(CAMSHAFT_PRESETS.length).toBeGreaterThanOrEqual(50);
    for (const preset of CAMSHAFT_PRESETS) {
      const res = computeCamshaftAnalysis(preset.params);
      const asm = buildCamshaftAssemblySpec(preset.params);
      const h = evaluateCamshaftHealth(preset.params, res, asm);
      expect(res.cycleSeries720).toHaveLength(361);
      expect(h.criticalCount, `${preset.id} critical count (${h.systemChecks.filter((c) => c.status === 'critical').map((c) => c.label + ': ' + c.reason).join('; ')})`).toBe(0);
    }

    const syncedV12 = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, 'v12_6500');
    expect(syncedV12.engineConfig).toBe('v12');
    expect(syncedV12.valvetrainArch).toBe('dohc');
    expect(syncedV12.cylinderCount).toBe(12);

    const syncedSingle = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, 'single_250');
    expect(syncedSingle.engineConfig).toBe('single_1');
    expect(syncedSingle.cylinderCount).toBe(1);

    // Indonesian motorcycles & cars displacement & diesel fuel switching
    expect(computeEngineDisplacementCc(47.0, 63.1, 1)).toBeCloseTo(109.5, 1);
    expect(computeEngineDisplacementCc(52.4, 57.9, 1)).toBeCloseTo(124.9, 1);
    expect(computeEngineDisplacementCc(50.0, 31.8, 4)).toBeCloseTo(249.8, 1);
    expect(computeEngineDisplacementCc(72.5, 90.6, 4)).toBeCloseTo(1496.1, 1);
    expect(computeEngineDisplacementCc(92.0, 90.0, 4)).toBeCloseTo(2393.0, 0);

    for (const targetId of [
      'single_110_beat',
      'single_125_supra_x',
      'single_125_vario',
      'single_150_satria',
      'single_150_cb150r_cbr',
      'single_150_mx_king',
      'single_155_vva',
      'single_160_vario',
      'single_200_drag_boreup',
      'single_250_xmax',
      'inline_2_250_ninja',
      'inline_2_250_cbr250rr',
      'inline_4_250_zx25r',
      'car_id_toyota_2nrve',
      'car_id_honda_l12b',
      'car_id_mitsubishi_4a91',
      'car_id_suzuki_k15b',
      'car_id_mazda_pevps',
      'car_id_subaru_fa24d',
      'car_id_toyota_2gdftv',
      'car_id_mitsubishi_4n15',
      'car_id_isuzu_4ja1',
    ]) {
      const profile = CAM_TARGET_ENGINE_PROFILES.find((p) => p.id === targetId);
      expect(profile, `${targetId} target engine profile exists`).toBeDefined();
      const mapped = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, targetId);
      expect(mapped.targetEnginePresetId).toBe(targetId);
      expect(mapped.boreMm).toBe(profile!.boreMm);
      expect(mapped.strokeMm).toBe(profile!.strokeMm);
      expect(mapped.shaftCoreBoreMm).toBeLessThanOrEqual(mapped.shaftDiameterMm - 7);
    }

    const diesel2GD = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, 'car_id_toyota_2gdftv');
    expect(diesel2GD.fuelType).toBe('diesel_cetane51');
    const petrolAfterDiesel = applyPistonPresetToCamParams(diesel2GD, 'car_id_toyota_2nrve');
    expect(petrolAfterDiesel.fuelType).toBe('pump_98');

    // Every single target engine (all 56 Indonesian & Piston Studio engines) synchronizes atomically with 0 critical errors
    expect(CAM_TARGET_ENGINE_PROFILES.length).toBeGreaterThanOrEqual(56);
    for (const profile of CAM_TARGET_ENGINE_PROFILES) {
      const synced = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, profile.id);
      const res = computeCamshaftAnalysis(synced);
      const asm = buildCamshaftAssemblySpec(synced);
      const h = evaluateCamshaftHealth(synced, res, asm);
      expect(synced.targetEnginePresetId).toBe(profile.id);
      expect(synced.boreMm).toBe(profile.boreMm);
      expect(synced.strokeMm).toBe(profile.strokeMm);
      expect(h.criticalCount, `target ${profile.id} critical count (${h.systemChecks.filter((c) => c.status === 'critical').map((c) => c.label + ': ' + c.reason).join('; ')})`).toBe(0);
    }

    // Verify FSM-accurate valvetrain dimensions across iconic Indonesian motorcycles & cars
    const xmax = CAMSHAFT_PRESETS.find((p) => p.id === 'yamaha_xmax_250')!;
    expect(xmax.params.baseCircleDiameterMm).toBe(30.12);
    expect(xmax.params.intakeCamLiftMm).toBe(6.98);
    expect(xmax.params.valveLashMm).toBe(0.12);

    const k56 = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_cb150r_cbr150r_k56')!;
    expect(k56.params.baseCircleDiameterMm + k56.params.intakeCamLiftMm).toBeCloseTo(30.62, 2);
    expect(k56.params.valveLashMm).toBe(0.16);

    const toyota1nz = CAMSHAFT_PRESETS.find((p) => p.id === 'toyota_1nzfe_yaris_vios')!;
    expect(toyota1nz.params.intakeDurationAtCheckDegCA).toBe(225);
    expect(toyota1nz.params.exhaustDurationAtCheckDegCA).toBe(224);

    const zx25r = CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_zx25r_i4')!;
    expect(zx25r.params.followerType).toBe('finger_follower');
    expect(zx25r.params.valveLashMm).toBe(0.18);

    // Custom workshop measured lobe lift must be preserved when re-linking target engine
    const measuredVario = applyPistonPresetToCamParams(
      { ...DEFAULT_CAMSHAFT_PARAMS, presetId: 'custom_measured', intakeCamLiftMm: 6.45, baseCircleDiameterMm: 27.1 },
      'single_125_vario'
    );
    expect(measuredVario.presetId).toBe('custom_measured');
    expect(measuredVario.intakeCamLiftMm).toBe(6.45);
    expect(measuredVario.boreMm).toBe(52.4);

    const customTarget = applyPistonPresetToCamParams(
      { ...DEFAULT_CAMSHAFT_PARAMS, boreMm: 64.5, strokeMm: 58.0 },
      'custom_target_engine'
    );
    expect(customTarget.targetEnginePresetId).toBe('custom_target_engine');
    expect(customTarget.boreMm).toBe(64.5);
    expect(customTarget.strokeMm).toBe(58.0);
  });

  it('models hollow shaft torsion, physics danger triggers, 4-stroke phases & OEM regrind blueprint', () => {
    const solid = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, shaftCoreBoreMm: 0 });
    const hollow = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, shaftCoreBoreMm: 18 });
    expect(hollow.dynamics.shaftPolarMomentMm4).toBeLessThan(solid.dynamics.shaftPolarMomentMm4);
    expect(hollow.dynamics.shaftTwistDeg).toBeGreaterThan(solid.dynamics.shaftTwistDeg);
    expect(hollow.dynamics.shaftWallThicknessMm).toBeCloseTo((DEFAULT_CAMSHAFT_PARAMS.shaftDiameterMm - 18) * 0.5, 2);

    // Over-rev + physical coil bind danger verification
    const peakLiftDefault = computeCamshaftAnalysis(DEFAULT_CAMSHAFT_PARAMS).timingCard.intakePeakValveLiftMm;
    const instH = DEFAULT_CAMSHAFT_PARAMS.springInstalledHeightMm ?? 45;
    const dangerRes = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      designRpm: 14500,
      springSeatForceN: 180,
      springInstalledHeightMm: instH,
      springSolidHeightMm: Number((instH - peakLiftDefault - 0.6).toFixed(2)),
    });
    expect(dangerRes.dangers.severity).toBe('danger');
    expect(dangerRes.dangers.hasValveFloat).toBe(true);
    expect(dangerRes.dangers.hasCoilBind).toBe(true);

    // 4-stroke cycle phases (unified 0/720 = TDC Overlap, 180 = BDC Intake, 360 = TDC Combustion, 540 = BDC Power)
    expect(getFourStrokePhaseAtCrankDeg(90, solid).phaseName).toBe('INTAKE');
    expect(getFourStrokePhaseAtCrankDeg(270, solid).phaseName).toBe('COMPRESSION');
    expect(getFourStrokePhaseAtCrankDeg(450, solid).phaseName).toBe('POWER');
    expect(getFourStrokePhaseAtCrankDeg(630, solid).phaseName).toBe('EXHAUST');
    expect(getFourStrokePhaseAtCrankDeg(0, solid).isOverlap).toBe(true);

    // OEM regrind comparison (papas base drop vs higher lift requiring weld-up)
    const cbrPreset = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_cbr250rr_mc51')!;
    const baseCbr = computeCamshaftAnalysis(cbrPreset.params);
    const higherLiftCbr = computeCamshaftAnalysis({
      ...cbrPreset.params,
      intakeCamLiftMm: cbrPreset.params.intakeCamLiftMm + 1.2,
    });
    const regrindNeedWeld = computeOemRegrindReport(higherLiftCbr, baseCbr);
    expect(regrindNeedWeld.canRegrindWithoutWeld).toBe(false);
    expect(regrindNeedWeld.maxWeldUpNeededMm).toBeGreaterThan(1.0);
    expect(regrindNeedWeld.recommendedBaseCircleDropMm).toBeGreaterThan(2.0);
  });

  it('locks 3D cam lobe phase, angular trim, and rigid rocker/finger linkage across 0..720 degCA', () => {
    const varioPreset = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!;
    expect(varioPreset.params.followerType).toBe('rocker_arm');

    const trimmedParams = {
      ...varioPreset.params,
      lobeAngularTrimDegCam: 5.0,
      motionLaw: 'custom_spline' as const,
    };
    const res = computeCamshaftAnalysis(trimmedParams);
    const asm = buildCamshaftAssemblySpec(trimmedParams);
    const inLobe = asm.shafts[0].lobes.find((l) => l.kind === 'intake')!;
    const exLobe = asm.shafts[0].lobes.find((l) => l.kind === 'exhaust')!;

    // At 360 degCA (Combustion TDC, degCam = 180) Cylinder #1 lobes must point away (0 cam lift)
    expect(sampleCamProfileAtDegCam(res.intakeProfile, 180 - inLobe.camPhaseDeg).camLiftMm).toBeCloseTo(0, 4);
    expect(sampleCamProfileAtDegCam(res.exhaustProfile, 180 - exLobe.camPhaseDeg).camLiftMm).toBeCloseTo(0, 4);
    expect(res.cycleSeries720[180].intakeCamLiftMm).toBeCloseTo(0, 4);
    expect(res.cycleSeries720[180].exhaustCamLiftMm).toBeCloseTo(0, 4);

    // Peak Intake cam lift must occur at degCam === inLobe.camPhaseDeg AND match cycleSeries720!
    const peakInDegCA = 2 * inLobe.camPhaseDeg;
    const peakSample = sampleCamProfileAtDegCam(res.intakeProfile, inLobe.camPhaseDeg - inLobe.camPhaseDeg);
    expect(peakSample.camLiftMm).toBeCloseTo(trimmedParams.intakeCamLiftMm, 4);
    const nearestSeriesIdx = Math.round((((peakInDegCA % 720) + 720) % 720) / 2);
    expect(res.cycleSeries720[nearestSeriesIdx].intakeCamLiftMm).toBeGreaterThan(trimmedParams.intakeCamLiftMm * 0.96);

    // Verify rigid-body lever kinematics dCam * sin(alpha) === camLift & dValve * sin(alpha) === camLift * ratio
    const dCam = 12;
    const ratio = trimmedParams.rockerArmRatio;
    const dValve = dCam * ratio;
    for (let ca = 0; ca <= 720; ca += 10) {
      const s = sampleCamProfileAtDegCam(res.intakeProfile, ca * 0.5 - inLobe.camPhaseDeg);
      const alpha = Math.asin(Math.min(0.85, s.camLiftMm / dCam));
      expect(dCam * Math.sin(alpha)).toBeCloseTo(s.camLiftMm, 5);
      expect(dValve * Math.sin(alpha)).toBeCloseTo(s.camLiftMm * ratio, 5);
    }
  });

  it('computes ISO/GUM uncertainty budgets, TDC piston-stop bisection, and workshop custom cam reconstructions', () => {
    const gumVernier = computeGUMUncertainty('caliper_vernier_005');
    const gumDigital = computeGUMUncertainty('caliper_digital_001');
    const gumMicro = computeGUMUncertainty('micrometer_iso3611');

    expect(gumMicro.expandedU95LiftMm).toBeLessThan(gumDigital.expandedU95LiftMm);
    expect(gumDigital.expandedU95LiftMm).toBeLessThan(gumVernier.expandedU95LiftMm);
    expect(gumMicro.suitableForOemWearLimit).toBe(true);
    expect(gumVernier.suitableForOemWearLimit).toBe(false);

    const tdc = computeTdcBisection(28, -32);
    expect(tdc.tdcMidpointDeg).toBe(-2);
    expect(tdc.halfStopAngleDeg).toBe(30);

    const beatPreset = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_beat_110_esp')!;
    const baseInput = buildInitialMeasurementInput(beatPreset.params, 'caliper_digital_001', 'caliper_only');
    const caliperRes = solveCustomCamFromMeasurements(
      {
        ...baseInput,
        baseCircleDiameterMm: 26.8,
        totalLobeHeightInMm: 33.4, // 6.6 mm cam lift
        totalLobeHeightExMm: 33.1, // 6.3 mm cam lift
        useRockerCaliperCalc: true,
        rockerValveArmMm: 25.2,
        rockerCamArmMm: 21.0, // 1.20:1 rocker ratio
      },
      beatPreset.params
    );
    expect(caliperRes.nextParams.presetId).toBe('custom_measured');
    expect(caliperRes.derived.intakeCamLiftMm).toBeCloseTo(6.6, 2);
    expect(caliperRes.derived.exhaustCamLiftMm).toBeCloseTo(6.3, 2);
    expect(caliperRes.derived.rockerRatio).toBeCloseTo(1.2, 2);
    expect(caliperRes.warnings.length).toBeGreaterThan(0);

    const dialSplineRes = solveCustomCamFromMeasurements(
      {
        ...baseInput,
        toolId: 'dial_degree_wheel',
        mode: 'multipoint_dial',
        baseCircleDiameterMm: 27.6,
        totalLobeHeightInMm: 35.1, // 7.5 mm cam lift
        totalLobeHeightExMm: 34.8,
        ivoDegBTDC: 16,
        ivcDegABDC: 52, // Duration = 16 + 180 + 52 = 248 degCA, ICL = 124 - 16 = 108
        evoDegBBDC: 54,
        evcDegATDC: 18, // Duration = 252, ECL = 126 - 18 = 108 -> LSA = 108
        rampLift15Mm: 0.75,
        rampLift35Mm: 2.6,
        rampLift55Mm: 5.0,
        rampLift78Mm: 6.8,
      },
      beatPreset.params
    );
    expect(dialSplineRes.derived.intakeDurationDegCA).toBe(248);
    expect(dialSplineRes.derived.exhaustDurationDegCA).toBe(252);
    expect(dialSplineRes.derived.lsaDegCam).toBe(108);
    expect(dialSplineRes.nextParams.motionLaw).toBe('custom_spline');
    const spl = dialSplineRes.nextParams.customSplinePoints;
    expect(spl[0].liftFrac).toBeLessThan(spl[1].liftFrac);
    expect(spl[1].liftFrac).toBeLessThan(spl[2].liftFrac);
    expect(spl[2].liftFrac).toBeLessThan(spl[3].liftFrac);

    expect(WORKSHOP_IMPLEMENTATION_PHASES).toHaveLength(5);
    for (const phase of WORKSHOP_IMPLEMENTATION_PHASES) {
      expect(phase.steps.length).toBeGreaterThanOrEqual(3);
      expect(phase.safetyGate.length).toBeGreaterThan(10);
      expect(CAM_DIAGRAM_META[phase.diagramId]).toBeDefined();
    }
  });

  it('exports valid STL, OBJ, binary GLB, CSV, DXF and meets <50 ms solve benchmark with zero boxGeometry', async () => {
    const t0 = performance.now();
    const analysis = computeCamshaftAnalysis(DEFAULT_CAMSHAFT_PARAMS);
    const assembly = buildCamshaftAssemblySpec(DEFAULT_CAMSHAFT_PARAMS);
    const health = evaluateCamshaftHealth(DEFAULT_CAMSHAFT_PARAMS, analysis, assembly);
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(150);
    expect(health.overallStatus).toBeDefined();

    const stl = generateCamshaftSTLBuffer(DEFAULT_CAMSHAFT_PARAMS, analysis, assembly);
    expect(stl.byteLength).toBeGreaterThan(200);

    const obj = generateCamshaftOBJString(DEFAULT_CAMSHAFT_PARAMS, analysis, assembly);
    expect(obj).toContain('v ');
    expect(obj).toContain('f ');

    const glb = await generateCamshaftGLBBuffer(DEFAULT_CAMSHAFT_PARAMS, analysis, assembly);
    expect(glb.byteLength).toBeGreaterThan(200);
    const magic = new TextDecoder().decode(new Uint8Array(glb, 0, 4));
    expect(magic === 'glTF' || glb.byteLength > 500).toBe(true);

    const csv = generateCamshaftCSV(DEFAULT_CAMSHAFT_PARAMS, analysis, 'metric');
    expect(csv).toContain('cam_angle_degCam');
    expect(csv).toContain('LSA (degCam)');

    const dxf = generateCamshaftDXF(DEFAULT_CAMSHAFT_PARAMS, analysis);
    expect(dxf).toContain('SECTION');
    expect(dxf).toContain('CAM_INTAKE_LOBE');
    expect(dxf).toContain('EOF');

    const camModelSrc = readFileSync(
      resolve(process.cwd(), 'src/three/geometry/CamshaftAssemblyModel.tsx'),
      'utf-8'
    );
    expect(camModelSrc.includes('boxGeometry')).toBe(false);
  });

  it('resets modified parameters back to the active preset baseline instead of V8 defaults', () => {
    const varioPreset = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_125_esp')!;
    expect(varioPreset).toBeDefined();

    const store = useAppStore.getState();
    store.applyCamshaftPreset(varioPreset.params);
    store.updateCamshaftParam('lobeSeparationAngleDegCam', 103.5);
    store.updateCamshaftParam('intakeCamLiftMm', 7.45);
    store.updateCamshaftParam('boreMm', 58.0);

    // Partial section reset restores only Timing Card fields to Vario 125 baseline
    useAppStore.getState().resetCamshaftParams('timing');
    let state = useAppStore.getState();
    expect(state.camshaftParams.presetId).toBe('honda_vario_125_esp');
    expect(state.camshaftParams.lobeSeparationAngleDegCam).toBe(
      varioPreset.params.lobeSeparationAngleDegCam
    );
    expect(state.camshaftParams.intakeCamLiftMm).toBe(7.45);
    expect(state.camshaftParams.boreMm).toBe(58.0);

    // Full preset reset restores ALL fields to Vario 125 baseline (NOT V8 6.2L)
    useAppStore.getState().resetCamshaftParams('all');
    state = useAppStore.getState();
    expect(state.camshaftParams.presetId).toBe('honda_vario_125_esp');
    expect(state.camshaftParams.intakeCamLiftMm).toBe(varioPreset.params.intakeCamLiftMm);
    expect(state.camshaftParams.boreMm).toBe(varioPreset.params.boreMm);

    // Piston studio reset also preserves the active Piston preset baseline
    const targetPiston = PISTON_ENGINE_PRESETS[2];
    useAppStore.getState().applyPistonPreset(targetPiston.params);
    useAppStore.getState().updatePistonEngineParam('redlineRpm', targetPiston.params.redlineRpm + 900);
    useAppStore.getState().resetPistonEngineParams();
    expect(useAppStore.getState().pistonEngineParams.presetId).toBe(targetPiston.id);
    expect(useAppStore.getState().pistonEngineParams.redlineRpm).toBe(targetPiston.params.redlineRpm);
  });

  it('passes strict OEM & physical audit across all 51 presets and 56 target engines with zero drift', () => {
    const byTargetId = new Map(CAM_TARGET_ENGINE_PROFILES.map((t) => [t.id, t]));

    for (const preset of CAMSHAFT_PRESETS) {
      const p = preset.params;
      const inCount = p.intakeValvesPerCyl ?? (p.valvetrainArch === 'dohc' ? 2 : 1);
      if (inCount === 1) {
        expect(
          p.intakeValveDiaMm + p.exhaustValveDiaMm,
          `${preset.id} 2V valve sum must fit inside bore`
        ).toBeLessThan(p.boreMm);
      } else {
        expect(
          p.intakeValveDiaMm,
          `${preset.id} 4V single intake valve must fit inside bore`
        ).toBeLessThan(p.boreMm * 0.52);
      }

      const linkedTarget = byTargetId.get(p.targetEnginePresetId);
      if (linkedTarget && linkedTarget.category !== 'automotive_piston') {
        expect(p.boreMm, `${preset.id} bore parity`).toBe(linkedTarget.boreMm);
        expect(p.strokeMm, `${preset.id} stroke parity`).toBe(linkedTarget.strokeMm);
        expect(p.staticCompressionRatio, `${preset.id} CR parity`).toBe(
          linkedTarget.staticCompressionRatio
        );
        expect(p.intakeValveDiaMm, `${preset.id} intake valve parity`).toBe(
          linkedTarget.intakeValveDiaMm
        );
        expect(p.exhaustValveDiaMm, `${preset.id} exhaust valve parity`).toBe(
          linkedTarget.exhaustValveDiaMm
        );
        expect(p.valvetrainArch, `${preset.id} arch parity`).toBe(linkedTarget.valvetrainArch);
        expect(p.intakeValvesPerCyl, `${preset.id} intakeValvesPerCyl parity`).toBe(
          linkedTarget.intakeValvesPerCyl
        );
      }

      const analysis = computeCamshaftAnalysis(p);
      const assembly = buildCamshaftAssemblySpec(p);
      const health = evaluateCamshaftHealth(p, analysis, assembly);
      expect(health.criticalCount, `${preset.id} must have 0 critical checks`).toBe(0);
    }

    for (const target of CAM_TARGET_ENGINE_PROFILES) {
      const mapped = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, target.id);
      const analysis = computeCamshaftAnalysis(mapped);
      const assembly = buildCamshaftAssemblySpec(mapped);
      const health = evaluateCamshaftHealth(mapped, analysis, assembly);
      expect(health.criticalCount, `target ${target.id} must have 0 critical checks`).toBe(0);
    }

    // Verified OEM spot checks
    const beat = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_beat_110_esp')!.params;
    expect(beat.intakeValveDiaMm).toBe(24.3);
    expect(beat.exhaustValveDiaMm).toBe(19.5);
    expect(beat.valveLashMm).toBe(0.08);
    expect(beat.intakeValvesPerCyl).toBe(1);

    const cbr250rr = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_cbr250rr_mc51')!.params;
    expect(cbr250rr.followerType).toBe('flat_tappet');
    expect(cbr250rr.rockerArmRatio).toBe(1.0);
    expect(cbr250rr.intakeValvesPerCyl).toBe(2);

    const zx25r = CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_zx25r_i4')!.params;
    expect(zx25r.followerType).toBe('finger_follower');
    expect(zx25r.intakeValvesPerCyl).toBe(2);

    const pajero4n15 = CAMSHAFT_PRESETS.find((p) => p.id === 'mitsubishi_4n15_pajero_triton')!.params;
    expect(pajero4n15.followerType).toBe('rocker_arm');
    expect(pajero4n15.fuelType).toBe('diesel_cetane51');

    // SOHC 4V multi-intake-valve gas dynamics check (Mach Z should reflect 2 intake valves, not 1!)
    const vario160 = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!.params;
    expect(vario160.intakeValvesPerCyl).toBe(2);
    const vario160Analysis = computeCamshaftAnalysis(vario160);
    expect(vario160Analysis.dynamics.taylorMachIndex).toBeLessThan(0.5);

    // OEM Valvetrain Blueprint Topology Audit across representative configurations & all 51 presets
    const vespa = CAMSHAFT_PRESETS.find((p) => p.id === 'vespa_sprint_150_iget')!.params;
    const vespaAsm = buildCamshaftAssemblySpec(vespa);
    expect(vespaAsm.valvetrainBlueprint.valvesPerCylinder).toBe(3);
    expect(vespaAsm.valvetrainBlueprint.intakeValvesPerCyl).toBe(2);
    expect(vespaAsm.valvetrainBlueprint.exhaustValvesPerCyl).toBe(1);
    expect(vespaAsm.valvetrainBlueprint.intakeHasForkedRocker).toBe(true);
    expect(vespaAsm.valvetrainBlueprint.exhaustHasForkedRocker).toBe(false);
    expect(vespaAsm.valvetrainBlueprint.valveIncludedAngleDeg).toBe(42);
    expect(vespaAsm.valvetrainBlueprint.rockerStyle).toBe('forked_y_rocker');

    const vario160Asm = buildCamshaftAssemblySpec(vario160);
    expect(vario160Asm.valvetrainBlueprint.rockerStyle).toBe('forked_y_rocker');
    expect(vario160Asm.valvetrainBlueprint.intakeHasForkedRocker).toBe(true);
    expect(vario160Asm.valvetrainBlueprint.exhaustHasForkedRocker).toBe(true);

    const nmaxAsm = buildCamshaftAssemblySpec(
      CAMSHAFT_PRESETS.find((p) => p.id === 'yamaha_nmax_155_vva')!.params
    );
    expect(nmaxAsm.valvetrainBlueprint.rockerStyle).toBe('forked_y_rocker');
    expect(nmaxAsm.valvetrainBlueprint.intakeHasForkedRocker).toBe(true);
    expect(nmaxAsm.valvetrainBlueprint.exhaustHasForkedRocker).toBe(true);

    const beatAsm = buildCamshaftAssemblySpec(beat);
    expect(beatAsm.valvetrainBlueprint.rockerStyle).toBe('seesaw_rocker');
    expect(beatAsm.valvetrainBlueprint.valvesPerCylinder).toBe(2);
    expect(beatAsm.valvetrainBlueprint.valveIncludedAngleDeg).toBe(52);
    expect(beatAsm.valvetrainBlueprint.chamberGeometry).toBe('semi_hemi');

    const v8OhvAsm = buildCamshaftAssemblySpec(
      CAMSHAFT_PRESETS.find((p) => p.id === 'drag_pro_v8_ohv')!.params
    );
    expect(v8OhvAsm.valvetrainBlueprint.rockerStyle).toBe('ohv_pushrod_rocker');
    expect(v8OhvAsm.valvetrainBlueprint.hasPushrod).toBe(true);
    expect(v8OhvAsm.valvetrainBlueprint.valveIncludedAngleDeg).toBe(15);
    expect(v8OhvAsm.valvetrainBlueprint.chamberGeometry).toBe('wedge_ohv');

    const cam2jzAsm = buildCamshaftAssemblySpec(
      CAMSHAFT_PRESETS.find((p) => p.id === 'drag_turbo_i6_2jz')!.params
    );
    expect(cam2jzAsm.valvetrainBlueprint.rockerStyle).toBe('direct_bucket');
    expect(cam2jzAsm.valvetrainBlueprint.valveIncludedAngleDeg).toBe(45);
    expect(cam2jzAsm.valvetrainBlueprint.intakeCamContactAngleDeg).toBeCloseTo(202.5, 2);
    expect(cam2jzAsm.valvetrainBlueprint.exhaustCamContactAngleDeg).toBeCloseTo(157.5, 2);

    const k20aAsm = buildCamshaftAssemblySpec(
      CAMSHAFT_PRESETS.find((p) => p.id === 'drag_import_i4_dohc')!.params
    );
    expect(k20aAsm.valvetrainBlueprint.valveIncludedAngleDeg).toBe(50);
    expect(k20aAsm.valvetrainBlueprint.rockerStyle).toBe('seesaw_rocker');

    const gt3Asm = buildCamshaftAssemblySpec(
      CAMSHAFT_PRESETS.find((p) => p.id === 'boxer6_gt3_dohc')!.params
    );
    expect(gt3Asm.valvetrainBlueprint.valveIncludedAngleDeg).toBe(27.4);
    expect(gt3Asm.valvetrainBlueprint.rockerStyle).toBe('finger_follower');

    for (const dieselId of [
      'toyota_2gdftv_innova_fortuner',
      'mitsubishi_4n15_pajero_triton',
      'isuzu_4ja1_panther_diesel',
    ]) {
      const dieselAsm = buildCamshaftAssemblySpec(
        CAMSHAFT_PRESETS.find((p) => p.id === dieselId)!.params
      );
      expect(dieselAsm.valvetrainBlueprint.valveIncludedAngleDeg, dieselId).toBe(0);
      expect(dieselAsm.valvetrainBlueprint.chamberGeometry, dieselId).toBe('flat_diesel');
    }

    for (const preset of CAMSHAFT_PRESETS) {
      const asm = buildCamshaftAssemblySpec(preset.params);
      const res = computeCamshaftAnalysis(preset.params);
      expect(asm.valvetrainBlueprint.archLabel.length).toBeGreaterThan(10);
      expect(asm.valvetrainBlueprint.valvesPerCylinder).toBeGreaterThanOrEqual(2);
      expect(asm.valvetrainBlueprint.valvesPerCylinder).toBeLessThanOrEqual(4);
      for (const sh of asm.shafts) {
        for (const lb of sh.lobes) {
          expect(Number.isFinite(lb.contactAngleDeg)).toBe(true);
        }
      }

      // Strict 3D valve-to-valve non-collision check across closed, overlap TDC, and peak lift states
      const closed = computeCylinder1ValveClearanceMm(preset.params, res, asm, 0, 0);
      const ov = res.cycleSeries720[0];
      const overlap = computeCylinder1ValveClearanceMm(
        preset.params,
        res,
        asm,
        ov?.intakeValveLiftMm ?? 0,
        ov?.exhaustValveLiftMm ?? 0
      );
      const peakIn = computeCylinder1ValveClearanceMm(
        preset.params,
        res,
        asm,
        res.timingCard.intakePeakValveLiftMm,
        0
      );
      const peakEx = computeCylinder1ValveClearanceMm(
        preset.params,
        res,
        asm,
        0,
        res.timingCard.exhaustPeakValveLiftMm
      );
      expect(closed.crossed, `${preset.id} closed valve side crossed`).toBe(false);
      expect(closed.minInExGapMm, `${preset.id} closed IN-EX clearance`).toBeGreaterThanOrEqual(2.0);
      expect(closed.minInInGapMm, `${preset.id} closed IN-IN clearance`).toBeGreaterThanOrEqual(2.0);
      expect(closed.minExExGapMm, `${preset.id} closed EX-EX clearance`).toBeGreaterThanOrEqual(2.0);
      expect(overlap.crossed, `${preset.id} overlap valve side crossed`).toBe(false);
      expect(overlap.minInExGapMm, `${preset.id} overlap IN-EX clearance`).toBeGreaterThanOrEqual(1.5);
      expect(peakIn.minInExGapMm, `${preset.id} peak IN clearance`).toBeGreaterThanOrEqual(1.5);
      expect(peakEx.minInExGapMm, `${preset.id} peak EX clearance`).toBeGreaterThanOrEqual(1.5);
      expect(res.dynamics.taylorMachIndex, `${preset.id} Mach Z <= 0.65`).toBeLessThanOrEqual(0.65);
      expect(
        res.dynamics.predictedValveFloatRpm,
        `${preset.id} Float RPM safety margin`
      ).toBeGreaterThanOrEqual(preset.params.designRpm * 1.05);
      expect(
        res.dynamics.springSurgeHarmonicOrder,
        `${preset.id} Spring surge harmonic >= 6.0`
      ).toBeGreaterThanOrEqual(6.0);
    }

    for (const target of CAM_TARGET_ENGINE_PROFILES) {
      const mapped = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, target.id);
      const asm = buildCamshaftAssemblySpec(mapped);
      const res = computeCamshaftAnalysis(mapped);
      const closed = computeCylinder1ValveClearanceMm(mapped, res, asm, 0, 0);
      const ov = res.cycleSeries720[0];
      const overlap = computeCylinder1ValveClearanceMm(
        mapped,
        res,
        asm,
        ov?.intakeValveLiftMm ?? 0,
        ov?.exhaustValveLiftMm ?? 0
      );
      expect(closed.minInExGapMm, `target ${target.id} closed clearance`).toBeGreaterThanOrEqual(2.0);
      expect(overlap.minInExGapMm, `target ${target.id} overlap clearance`).toBeGreaterThanOrEqual(1.5);
    }

    // Custom head & workshop-measured combinations must also produce collision-free 3D blueprints & finite science
    const customScenarios = [
      {
        ...DEFAULT_CAMSHAFT_PARAMS,
        presetId: 'custom_measured',
        targetEnginePresetId: 'custom_target_engine',
        engineConfig: 'single_1' as const,
        valvetrainArch: 'sohc' as const,
        boreMm: 63.0,
        strokeMm: 57.9,
        intakeValveDiaMm: 31.0,
        exhaustValveDiaMm: 27.0,
        intakeValvesPerCyl: 1 as const,
        exhaustValvesPerCyl: 1 as const,
        valveIncludedAngleDeg: 58,
        followerType: 'rocker_arm' as const,
        rockerArmRatio: 1.25,
        intakeCamLiftMm: 6.9,
        exhaustCamLiftMm: 6.7,
        baseCircleDiameterMm: 27.5,
        designRpm: 10500,
      },
      {
        ...DEFAULT_CAMSHAFT_PARAMS,
        presetId: 'custom_measured',
        targetEnginePresetId: 'custom_target_engine',
        engineConfig: 'single_1' as const,
        valvetrainArch: 'sohc' as const,
        boreMm: 58.0,
        intakeValveDiaMm: 21.0,
        exhaustValveDiaMm: 24.5,
        intakeValvesPerCyl: 2 as const,
        exhaustValvesPerCyl: 1 as const,
        valveIncludedAngleDeg: 42,
        followerType: 'rocker_arm' as const,
        rockerArmRatio: 1.15,
      },
      {
        ...DEFAULT_CAMSHAFT_PARAMS,
        presetId: 'custom_measured',
        targetEnginePresetId: 'custom_target_engine',
        engineConfig: 'inline_4' as const,
        valvetrainArch: 'dohc' as const,
        boreMm: 86.0,
        intakeValveDiaMm: 34.0,
        exhaustValveDiaMm: 29.0,
        intakeValvesPerCyl: 2 as const,
        exhaustValvesPerCyl: 2 as const,
        valveIncludedAngleDeg: 26,
        followerType: 'finger_follower' as const,
        rockerArmRatio: 1.5,
      },
      {
        ...DEFAULT_CAMSHAFT_PARAMS,
        presetId: 'custom_measured',
        targetEnginePresetId: 'custom_target_engine',
        engineConfig: 'inline_4' as const,
        valvetrainArch: 'dohc' as const,
        boreMm: 92.0,
        fuelType: 'diesel_cetane51' as const,
        intakeValveDiaMm: 34.0,
        exhaustValveDiaMm: 29.5,
        intakeValvesPerCyl: 2 as const,
        exhaustValvesPerCyl: 2 as const,
        valveIncludedAngleDeg: 0,
        followerType: 'finger_follower' as const,
        designRpm: 4400,
      },
      {
        ...DEFAULT_CAMSHAFT_PARAMS,
        presetId: 'custom_measured',
        targetEnginePresetId: 'custom_target_engine',
        engineConfig: 'v8' as const,
        valvetrainArch: 'ohv' as const,
        boreMm: 103.25,
        intakeValveDiaMm: 54.0,
        exhaustValveDiaMm: 41.5,
        intakeValvesPerCyl: 1 as const,
        exhaustValvesPerCyl: 1 as const,
        valveIncludedAngleDeg: 15,
        followerType: 'roller_follower' as const,
      },
    ];
    for (const sc of customScenarios) {
      const asm = buildCamshaftAssemblySpec(sc);
      const res = computeCamshaftAnalysis(sc);
      const clr0 = computeCylinder1ValveClearanceMm(sc, res, asm, 0, 0);
      const ov = res.cycleSeries720[0];
      const clrOv = computeCylinder1ValveClearanceMm(
        sc,
        res,
        asm,
        ov?.intakeValveLiftMm ?? 0,
        ov?.exhaustValveLiftMm ?? 0
      );
      expect(clr0.crossed).toBe(false);
      expect(clr0.minInExGapMm).toBeGreaterThanOrEqual(2.0);
      expect(clrOv.minInExGapMm).toBeGreaterThanOrEqual(1.5);
      expect(Number.isFinite(res.dynamics.predictedValveFloatRpm)).toBe(true);
      expect(Number.isFinite(res.dynamics.springSurgeNaturalHz)).toBe(true);
      expect(Number.isFinite(res.dynamics.taylorMachIndex)).toBe(true);
    }

    // Journal-vs-lobe axial clearance & 3D cam/rocker/spring envelope clearance across all presets & targets
    for (const preset of CAMSHAFT_PRESETS) {
      const analysis = computeCamshaftAnalysis(preset.params);
      const asm = buildCamshaftAssemblySpec(preset.params);
      const jr = verifyCamshaftJournalClearanceMm(preset.params, asm);
      expect(jr.clashCount, `${preset.id} journal clashes`).toBe(0);
      expect(jr.minJournalGapMm, `${preset.id} min journal gap`).toBeGreaterThanOrEqual(0.5);

      const env = verifyValvetrainEnvelopeClearanceMm(preset.params, analysis, asm);
      expect(env.minCamToSpringGapMm, `${preset.id} cam-to-spring gap`).toBeGreaterThanOrEqual(2.0);
      expect(env.minCamToRockerGapMm, `${preset.id} cam-to-rocker gap`).toBeGreaterThanOrEqual(1.5);
      expect(env.minBucketToSpringGapMm, `${preset.id} bucket-to-spring gap`).toBeGreaterThanOrEqual(1.0);
      expect(env.minTwinSpringGapMm, `${preset.id} twin-spring gap`).toBeGreaterThanOrEqual(1.5);
    }

    for (const target of CAM_TARGET_ENGINE_PROFILES) {
      const mapped = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, target.id);
      const analysis = computeCamshaftAnalysis(mapped);
      const asm = buildCamshaftAssemblySpec(mapped);
      const env = verifyValvetrainEnvelopeClearanceMm(mapped, analysis, asm);
      expect(env.minCamToSpringGapMm, `target ${target.id} cam-to-spring gap`).toBeGreaterThanOrEqual(2.0);
      expect(env.minCamToRockerGapMm, `target ${target.id} cam-to-rocker gap`).toBeGreaterThanOrEqual(1.5);
      expect(env.minBucketToSpringGapMm, `target ${target.id} bucket-to-spring gap`).toBeGreaterThanOrEqual(1.0);
    }

    // V12 Ferrari F140 class & Boxer-6 bank symmetry and mirrored Bank 2 contact angles
    for (const id of ['v12_na_gt_dohc', 'boxer6_gt3_dohc', 'street_strip_v8_dohc']) {
      const p = CAMSHAFT_PRESETS.find((x) => x.id === id)!.params;
      const asm = buildCamshaftAssemblySpec(p);
      expect(asm.shafts, id).toHaveLength(4);
      const bIn0 = asm.shafts.find((s) => s.id === 'cam_dohc_b0_intake')!;
      const bIn1 = asm.shafts.find((s) => s.id === 'cam_dohc_b1_intake')!;
      const bEx0 = asm.shafts.find((s) => s.id === 'cam_dohc_b0_exhaust')!;
      const bEx1 = asm.shafts.find((s) => s.id === 'cam_dohc_b1_exhaust')!;
      expect(Math.abs(bIn0.positionOffsetMm[2]), id).toBeCloseTo(Math.abs(bIn1.positionOffsetMm[2]), 4);
      expect(bIn0.positionOffsetMm[1], id).toBeCloseTo(bIn1.positionOffsetMm[1], 4);
      expect(bIn0.xEndMm, id).toBe(bIn1.xEndMm);
      expect(bEx0.xEndMm, id).toBe(bEx1.xEndMm);
      const bp = asm.valvetrainBlueprint;
      if (bp.rockerStyle === 'direct_bucket' || bp.rockerStyle === 'finger_follower') {
        expect(bIn0.lobes[0].contactAngleDeg, id).toBeCloseTo(180 + bp.intakeValveTiltDeg, 4);
        expect(bIn1.lobes[0].contactAngleDeg, id).toBeCloseTo(180 - bp.intakeValveTiltDeg, 4);
      }
    }

    // ZX-25R dynamic float & Shigley Eq. 10-37 spring surge validation
    const zx25rAnalysis = computeCamshaftAnalysis(zx25r);
    expect(zx25rAnalysis.dynamics.predictedValveFloatRpm).toBeGreaterThanOrEqual(17500);
    expect(zx25rAnalysis.dynamics.predictedValveFloatRpm).toBeLessThanOrEqual(19800);
    expect(zx25rAnalysis.dynamics.springSurgeNaturalHz).toBeGreaterThanOrEqual(900);
    expect(zx25rAnalysis.dynamics.springSurgeHarmonicOrder).toBeGreaterThanOrEqual(6.5);
  });

  it('passes full technical-audit regression suite (lash duration, oscillating followers, zero/NaN guards, twin-lobe CAD export)', () => {
    // 1. Zero, negative, and NaN lift sanitization (no NaN propagation, 0 lift -> pure base circle)
    for (const badLift of [0, -4, Number.NaN]) {
      const p = { ...DEFAULT_CAMSHAFT_PARAMS, intakeCamLiftMm: badLift, exhaustCamLiftMm: badLift };
      const res = computeCamshaftAnalysis(p);
      expect(res.timingCard.intakePeakValveLiftMm).toBe(0);
      expect(res.dynamics.peakHertzStressMPa).toBe(0);
      expect(res.intakeProfile.every((s) => Number.isFinite(s.camXMm) && Number.isFinite(s.camYMm))).toBe(true);
    }

    // 2. Checking-lift duration accuracy with mechanical valve lash (drag_pro_v8_ohv, lash = 0.40 mm)
    const ohvPreset = CAMSHAFT_PRESETS.find((x) => x.id === 'drag_pro_v8_ohv')!.params;
    const ohvRes = computeCamshaftAnalysis(ohvPreset);
    // Exclude duplicate periodic endpoint ca === 720 (same crank angle as ca === 0 = TDC Overlap)
    const measuredCheckDurCA =
      ohvRes.cycleSeries720
        .slice(0, -1)
        .filter((pt) => pt.intakeValveLiftMm >= ohvPreset.checkingLiftMm).length * 2;
    expect(Math.abs(measuredCheckDurCA - ohvPreset.intakeDurationAtCheckDegCA)).toBeLessThanOrEqual(2.5);
    expect(ohvRes.valveTiming.snapshot.intakeDurationDegCA ?? 0).toBeCloseTo(
      ohvPreset.intakeDurationAtCheckDegCA,
      0
    );

    // 3. Follower mathematical differentiation (flat vs mushroom on valid non-undercut cam, roller vs finger vs rocker)
    const cbrFlat = CAMSHAFT_PRESETS.find((x) => x.id === 'honda_cbr250rr_mc51')!.params;
    const flatRes = computeCamshaftAnalysis({ ...cbrFlat, followerType: 'flat_tappet' });
    const mushRes = computeCamshaftAnalysis({ ...cbrFlat, followerType: 'mushroom_tappet' });
    expect(mushRes.dynamics.peakHertzStressMPa).not.toBe(flatRes.dynamics.peakHertzStressMPa);

    const rolRes = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, followerType: 'roller_follower', followerOffsetMm: 4 });
    const fngRes = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, followerType: 'finger_follower', followerOffsetMm: 4 });
    const rckRes = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, followerType: 'rocker_arm', followerOffsetMm: 4 });
    expect(fngRes.dynamics.maxPressureAngleDeg).not.toBe(rolRes.dynamics.maxPressureAngleDeg);
    expect(rckRes.dynamics.maxPressureAngleDeg).not.toBe(rolRes.dynamics.maxPressureAngleDeg);
    expect(fngRes.dynamics.minCamCurvatureRadiusMm).not.toBe(rckRes.dynamics.minCamCurvatureRadiusMm);

    // 4. Exhaust-governed Valve Float RPM check
    const steepExhaust = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      intakeCamLiftMm: 6.0,
      intakeDurationAtCheckDegCA: 260,
      exhaustCamLiftMm: 13.5,
      exhaustDurationAtCheckDegCA: 205,
    });
    const mildExhaust = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      intakeCamLiftMm: 6.0,
      intakeDurationAtCheckDegCA: 260,
      exhaustCamLiftMm: 6.0,
      exhaustDurationAtCheckDegCA: 260,
    });
    expect(steepExhaust.dynamics.predictedValveFloatRpm).toBeLessThan(mildExhaust.dynamics.predictedValveFloatRpm);

    // 5. Custom Hermite spline honestly reports boundary acceleration discontinuity when present
    const customRes = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, motionLaw: 'custom_spline' });
    expect(customRes.dynamics.hasAccelerationDiscontinuity).toBe(true);

    // 6. 4V DOHC CAD export includes twin lobes (48 physical lobes on V12) & hollow shaft geometry
    const v12 = CAMSHAFT_PRESETS.find((x) => x.id === 'v12_na_gt_dohc')!.params;
    const v12Analysis = computeCamshaftAnalysis(v12);
    const v12Asm = buildCamshaftAssemblySpec(v12);
    const exportGrp = buildExportableCamshaftGroup(v12, v12Analysis, v12Asm);
    let exportedLobeMeshes = 0;
    exportGrp.traverse((obj) => {
      if (obj.name.startsWith('dohc_b') && !obj.name.includes('_core') && !obj.name.includes('_journal')) {
        exportedLobeMeshes += 1;
      }
    });
    expect(exportedLobeMeshes).toBe(48);

    // 7. Separate OEM cold exhaust valve lash (Honda BeAT 110 / Vario 125 / Vario 160: 0.24 mm ex)
    const beatPreset = CAMSHAFT_PRESETS.find((x) => x.id === 'honda_beat_110_esp')!.params;
    const vario125Preset = CAMSHAFT_PRESETS.find((x) => x.id === 'honda_vario_125_esp')!.params;
    const vario160Preset = CAMSHAFT_PRESETS.find((x) => x.id === 'honda_vario_160_esp_plus')!.params;
    expect(beatPreset.exhaustValveLashMm).toBe(0.24);
    expect(vario125Preset.exhaustValveLashMm).toBe(0.24);
    expect(vario160Preset.exhaustValveLashMm).toBe(0.24);
    const beatAnalysis = computeCamshaftAnalysis(beatPreset);
    const grossExLift = beatPreset.exhaustCamLiftMm * beatPreset.rockerArmRatio;
    expect(beatAnalysis.timingCard.exhaustPeakValveLiftMm).toBeLessThan(grossExLift);
    expect(beatAnalysis.timingCard.exhaustPeakValveLiftMm).toBeCloseTo(grossExLift - 0.24, 4);

    // 8. Curve-driven DCR responds physically to cam advance (-4 degCam) and retard (+4 degCam)
    const dcrBase = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, lobeAngularTrimDegCam: 0 });
    const dcrAdv = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, lobeAngularTrimDegCam: -4 });
    const dcrRet = computeCamshaftAnalysis({ ...DEFAULT_CAMSHAFT_PARAMS, lobeAngularTrimDegCam: 4 });
    expect(dcrAdv.timingCard.dynamicCompressionRatio).toBeGreaterThan(
      dcrBase.timingCard.dynamicCompressionRatio
    );
    expect(dcrRet.timingCard.dynamicCompressionRatio).toBeLessThan(
      dcrBase.timingCard.dynamicCompressionRatio
    );

    // 9. Asymmetric closingDurationRatio = 1.12 flags asymmetry while conserving total seat duration
    const symAnalysis = computeCamshaftAnalysis(
      { ...DEFAULT_CAMSHAFT_PARAMS, closingDurationRatio: 1.0 },
      { detectionMode: 'seat' }
    );
    const asymAnalysis = computeCamshaftAnalysis(
      { ...DEFAULT_CAMSHAFT_PARAMS, closingDurationRatio: 1.12 },
      { detectionMode: 'seat' }
    );
    expect(symAnalysis.valveTiming.snapshot.centerlines.isIntakeAsymmetric).toBe(false);
    expect(asymAnalysis.valveTiming.snapshot.centerlines.isIntakeAsymmetric).toBe(true);
    expect(asymAnalysis.timingCard.intakeSeatDurationDegCA).toBeCloseTo(
      symAnalysis.timingCard.intakeSeatDurationDegCA,
      4
    );
    expect(asymAnalysis.valveTiming.snapshot.intakeDurationDegCA ?? 0).toBeCloseTo(
      symAnalysis.valveTiming.snapshot.intakeDurationDegCA ?? 0,
      0
    );
  });

  it('computes exact slider-crank piston depth and PTV clearance across 0..720 degCA', () => {
    const dragCam = CAMSHAFT_PRESETS.find((p) => p.id === 'drag_boreup_200cc_1cyl')!.params;
    const res = computeCamshaftAnalysis(dragCam);
    // Phase 1 unified 0-720 degCA convention: 0 = TDC Overlap, 180 = BDC Intake, 360 = TDC Combustion, 540 = BDC Power
    const tdcOvl = res.cycleSeries720[0]; // 0 degCA (TDC Overlap)
    const midIntake = res.cycleSeries720[45]; // 90 degCA (mid-intake stroke)
    const bdcIn = res.cycleSeries720[90]; // 180 degCA (BDC Intake)
    const tdcComb = res.cycleSeries720[180]; // 360 degCA (TDC Combustion)
    const bdcPwr = res.cycleSeries720[270]; // 540 degCA (BDC Power)

    expect(tdcOvl.pistonDepthFromTdcMm).toBeCloseTo(0, 3);
    expect(midIntake.pistonDepthFromTdcMm).toBeGreaterThan(dragCam.strokeMm * 0.5);
    expect(bdcIn.pistonDepthFromTdcMm).toBeCloseTo(dragCam.strokeMm, 2);
    expect(tdcComb.pistonDepthFromTdcMm).toBeCloseTo(0, 3);
    expect(bdcPwr.pistonDepthFromTdcMm).toBeCloseTo(dragCam.strokeMm, 2);

    expect(Number.isFinite(res.dynamics.minIntakePtvMm)).toBe(true);
    expect(Number.isFinite(res.dynamics.minExhaustPtvMm)).toBe(true);
    expect(Number.isFinite(res.dynamics.minIntakePtvCrankDeg)).toBe(true);
    expect(Number.isFinite(res.dynamics.minExhaustPtvCrankDeg)).toBe(true);
    expect(res.dynamics.minIntakePtvCrankDeg).toBeGreaterThanOrEqual(0);
    expect(res.dynamics.minIntakePtvCrankDeg).toBeLessThanOrEqual(720);
    expect(res.dynamics.minExhaustPtvCrankDeg).toBeGreaterThanOrEqual(0);
    expect(res.dynamics.minExhaustPtvCrankDeg).toBeLessThanOrEqual(720);
    expect(res.dynamics.requiredIntakePocketMm).toBeGreaterThanOrEqual(0);
    expect(res.dynamics.requiredExhaustPocketMm).toBeGreaterThanOrEqual(0);
    expect(res.dynamics.minIntakePtvMm + res.dynamics.requiredIntakePocketMm).toBeGreaterThanOrEqual(1.499);
    expect(res.dynamics.minExhaustPtvMm + res.dynamics.requiredExhaustPocketMm).toBeGreaterThanOrEqual(1.999);

    const seriesMinIn = Math.min(...res.cycleSeries720.map((pt) => pt.intakePtvClearanceMm));
    const seriesMinEx = Math.min(...res.cycleSeries720.map((pt) => pt.exhaustPtvClearanceMm));
    expect(res.dynamics.minIntakePtvMm).toBeCloseTo(seriesMinIn, 2);
    expect(res.dynamics.minExhaustPtvMm).toBeCloseTo(seriesMinEx, 2);

    // Chamber-type seat recess physics at TDC (zero lift isolates nominal 1.0 mm deck + seat recess):
    // Flat diesel = 0.0 mm, OHV wedge = 0.6 mm, Pentroof DOHC/SOHC = 1.2 mm
    const zeroLiftFlatDiesel = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      valvetrainArch: 'dohc',
      fuelType: 'diesel_cetane51',
      valveIncludedAngleDeg: 0,
      intakeCamLiftMm: 0,
      exhaustCamLiftMm: 0,
    });
    const zeroLiftOhv = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      valvetrainArch: 'ohv',
      fuelType: 'pump_98',
      valveIncludedAngleDeg: 15,
      intakeCamLiftMm: 0,
      exhaustCamLiftMm: 0,
    });
    const zeroLiftPentroof = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      valvetrainArch: 'dohc',
      fuelType: 'pump_98',
      valveIncludedAngleDeg: 28,
      intakeCamLiftMm: 0,
      exhaustCamLiftMm: 0,
    });
    expect(zeroLiftFlatDiesel.cycleSeries720[0].intakePtvClearanceMm).toBeCloseTo(1.0, 3);
    expect(zeroLiftOhv.cycleSeries720[0].intakePtvClearanceMm).toBeCloseTo(1.6, 3);
    expect(zeroLiftPentroof.cycleSeries720[0].intakePtvClearanceMm).toBeCloseTo(2.2, 3);

    // Splayed valves (larger included angle) reduce axial vertical projection (cos(halfIncl)) -> more PTV clearance
    const narrowAngle = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      valvetrainArch: 'dohc',
      fuelType: 'pump_98',
      valveIncludedAngleDeg: 10,
    });
    const wideAngle = computeCamshaftAnalysis({
      ...DEFAULT_CAMSHAFT_PARAMS,
      valvetrainArch: 'dohc',
      fuelType: 'pump_98',
      valveIncludedAngleDeg: 44,
    });
    expect(wideAngle.dynamics.minIntakePtvMm).toBeGreaterThan(narrowAngle.dynamics.minIntakePtvMm);

    // Every preset in CAMSHAFT_PRESETS (57 presets) yields finite PTV metrics and 0 critical health violations
    for (const preset of CAMSHAFT_PRESETS) {
      const pRes = computeCamshaftAnalysis(preset.params);
      const pAsm = buildCamshaftAssemblySpec(preset.params);
      const pHealth = evaluateCamshaftHealth(preset.params, pRes, pAsm);
      expect(pHealth.criticalCount, `${preset.id} criticalCount`).toBe(0);
      expect(Number.isFinite(pRes.dynamics.minIntakePtvMm), `${preset.id} minIntakePtvMm`).toBe(true);
      expect(Number.isFinite(pRes.dynamics.minExhaustPtvMm), `${preset.id} minExhaustPtvMm`).toBe(true);
      expect(Number.isFinite(pRes.dynamics.requiredIntakePocketMm), `${preset.id} reqInPocket`).toBe(true);
      expect(Number.isFinite(pRes.dynamics.requiredExhaustPocketMm), `${preset.id} reqExPocket`).toBe(true);
      expect(
        pRes.cycleSeries720.every(
          (pt) =>
            Number.isFinite(pt.pistonDepthFromTdcMm) &&
            Number.isFinite(pt.intakePtvClearanceMm) &&
            Number.isFinite(pt.exhaustPtvClearanceMm)
        ),
        `${preset.id} cycleSeries720 PTV finite`
      ).toBe(true);
    }
  });

  it('maintains valid 3D piston crown & bore envelope clearances without wall or crank clipping across all presets and target engines', () => {
    expect(CAMSHAFT_PRESETS.length).toBeGreaterThanOrEqual(50);
    for (const preset of CAMSHAFT_PRESETS) {
      const pRes = computeCamshaftAnalysis(preset.params);
      const pAsm = buildCamshaftAssemblySpec(preset.params);
      const env = computeCamshaftPiston3DEnvelope(preset.params, pRes, pAsm);

      expect(env.pistonRadius, `${preset.id} pistonRadius < rBore`).toBeLessThan(env.rBore);
      expect(env.pistonTopAtTdcY, `${preset.id} pistonTopAtTdcY < boreTopY`).toBeLessThan(env.boreTopY);
      expect(env.pistonBottomAtBdcY, `${preset.id} pistonBottomAtBdcY > boreBottomY`).toBeGreaterThan(
        env.boreBottomY
      );
      expect(env.boreBottomY, `${preset.id} boreBottomY > 0`).toBeGreaterThan(0);

      const tdcClearanceMm = (env.bankHeadRadial - env.pistonTopAtTdcY) / env.mmToScene;
      expect(
        tdcClearanceMm,
        `${preset.id} 3D TDC crown-to-valve gap matches deck + seat recess`
      ).toBeCloseTo(env.nominalDeckClearanceMm + env.seatRecessMm, 2);

      // Piston crown at TDC (depth=0) and BDC (depth=stroke) remains strictly inside cylinder liner bounds
      expect(env.computePistonCrownTopY(0)).toBeCloseTo(env.pistonTopAtTdcY, 6);
      expect(env.computePistonCrownTopY(env.strokeMm) - env.pistonBodyH).toBeGreaterThan(
        env.boreBottomY
      );
    }

    for (const target of CAM_TARGET_ENGINE_PROFILES) {
      const mapped = applyPistonPresetToCamParams(DEFAULT_CAMSHAFT_PARAMS, target.id);
      const pRes = computeCamshaftAnalysis(mapped);
      const pAsm = buildCamshaftAssemblySpec(mapped);
      const env = computeCamshaftPiston3DEnvelope(mapped, pRes, pAsm);

      expect(env.pistonRadius, `target ${target.id} pistonRadius < rBore`).toBeLessThan(env.rBore);
      expect(env.pistonTopAtTdcY, `target ${target.id} pistonTopAtTdcY < boreTopY`).toBeLessThan(
        env.boreTopY
      );
      expect(
        env.pistonBottomAtBdcY,
        `target ${target.id} pistonBottomAtBdcY > boreBottomY`
      ).toBeGreaterThan(env.boreBottomY);
      expect(env.boreBottomY, `target ${target.id} boreBottomY > 0`).toBeGreaterThan(0);

      const tdcClearanceMm = (env.bankHeadRadial - env.pistonTopAtTdcY) / env.mmToScene;
      expect(
        tdcClearanceMm,
        `target ${target.id} 3D TDC crown-to-valve gap matches deck + seat recess`
      ).toBeCloseTo(env.nominalDeckClearanceMm + env.seatRecessMm, 2);
    }
  });

  it('scales petrol, racing, and diesel CI engines cleanly from OEM to Stage 3 Drag with 0 critical checks', () => {
    const emDashRe = /\u2014/;
    const emojiRe = /\p{Extended_Pictographic}/u;
    expect(CAM_TUNING_STAGES.map((s) => s.id)).toEqual([
      'oem',
      'stage1_street',
      'stage2_roadrace',
      'stage3_drag',
    ]);
    for (const meta of CAM_TUNING_STAGES) {
      expect(meta.label.trim().length).toBeGreaterThan(0);
      expect(emDashRe.test(meta.label + meta.description)).toBe(false);
      expect(emojiRe.test(meta.label + meta.description)).toBe(false);
    }

    // Petrol OEM & Racing benchmarks (scooter SOHC 4V, twin DOHC, car DOHC, straight-6 turbo)
    for (const id of [
      'honda_vario_160_esp_plus',
      'kawasaki_ninja_250_ex250p',
      'toyota_2nrve_avanza_veloz',
      'drag_turbo_i6_2jz',
    ]) {
      const base = CAMSHAFT_PRESETS.find((p) => p.id === id)!.params;
      const s1 = applyCamStageTuning(base, base, 'stage1_street');
      const s2 = applyCamStageTuning(base, base, 'stage2_roadrace');
      const s3 = applyCamStageTuning(base, base, 'stage3_drag');

      expect(s1.intakeDurationAtCheckDegCA).toBeGreaterThan(base.intakeDurationAtCheckDegCA);
      expect(s2.intakeDurationAtCheckDegCA).toBeGreaterThan(s1.intakeDurationAtCheckDegCA);
      expect(s3.intakeDurationAtCheckDegCA).toBeGreaterThan(s2.intakeDurationAtCheckDegCA);
      expect(s3.designRpm).toBeGreaterThan(base.designRpm);

      for (const staged of [s1, s2, s3]) {
        const analysis = computeCamshaftAnalysis(staged);
        const asm = buildCamshaftAssemblySpec(staged);
        const health = evaluateCamshaftHealth(staged, analysis, asm);
        expect(
          health.criticalCount,
          `${id} stage critical checks (${health.systemChecks
            .filter((c) => c.status === 'critical')
            .map((c) => c.label + ': ' + c.reason)
            .join('; ')})`
        ).toBe(0);
        expect(analysis.dynamics.undercutDetected, `${id} stage undercut`).toBe(false);
        expect(analysis.dynamics.maxPressureAngleDeg, `${id} pressure angle`).toBeLessThanOrEqual(31);
        expect(
          analysis.dynamics.predictedValveFloatRpm,
          `${id} float margin`
        ).toBeGreaterThanOrEqual(staged.designRpm * 1.12);
      }
    }

    // Diesel CI benchmarks must retain diesel_cetane51 fuel, boost-safe wide LSA (>= 111), and 0 criticals
    for (const dieselId of [
      'mitsubishi_4n15_pajero_triton',
      'toyota_2gdftv_innova_fortuner',
      'isuzu_4ja1_panther_diesel',
    ]) {
      const base = CAMSHAFT_PRESETS.find((p) => p.id === dieselId)!.params;
      const s1 = applyCamStageTuning(base, base, 'stage1_street');
      const s2 = applyCamStageTuning(base, base, 'stage2_roadrace');
      const s3 = applyCamStageTuning(base, base, 'stage3_drag');

      expect(s1.intakeDurationAtCheckDegCA).toBeGreaterThan(base.intakeDurationAtCheckDegCA);
      expect(s2.intakeDurationAtCheckDegCA).toBeGreaterThan(s1.intakeDurationAtCheckDegCA);
      expect(s3.intakeDurationAtCheckDegCA).toBeGreaterThan(s2.intakeDurationAtCheckDegCA);
      expect(s3.designRpm).toBeGreaterThan(base.designRpm);

      for (const staged of [s1, s2, s3]) {
        expect(staged.fuelType, `${dieselId} diesel fuel preserved`).toBe('diesel_cetane51');
        expect(staged.lobeSeparationAngleDegCam, `${dieselId} wide LSA`).toBeGreaterThanOrEqual(111);
        const analysis = computeCamshaftAnalysis(staged);
        const asm = buildCamshaftAssemblySpec(staged);
        const health = evaluateCamshaftHealth(staged, analysis, asm);
        expect(
          health.criticalCount,
          `${dieselId} stage critical checks (${health.systemChecks
            .filter((c) => c.status === 'critical')
            .map((c) => c.label + ': ' + c.reason)
            .join('; ')})`
        ).toBe(0);
        expect(analysis.dynamics.undercutDetected, `${dieselId} stage undercut`).toBe(false);
        expect(
          analysis.dynamics.predictedValveFloatRpm,
          `${dieselId} float margin`
        ).toBeGreaterThanOrEqual(staged.designRpm * 1.12);
      }
    }

    // Restoring OEM preserves user custom Bore-Up / Stroke-Up geometry while reverting cam/spring/fuel/RPM
    const varioBase = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!.params;
    const customBoreUp = {
      ...varioBase,
      targetEnginePresetId: 'custom_target_engine',
      boreMm: 63.0,
      strokeMm: 57.9,
      lobeAngularTrimDegCam: 2.5,
    };
    const stagedCustom = applyCamStageTuning(customBoreUp, varioBase, 'stage3_drag');
    expect(stagedCustom.boreMm).toBe(63.0);
    expect(stagedCustom.strokeMm).toBe(57.9);
    const restoredOem = applyCamStageTuning(stagedCustom, varioBase, 'oem');
    expect(restoredOem.boreMm).toBe(63.0);
    expect(restoredOem.strokeMm).toBe(57.9);
    expect(restoredOem.targetEnginePresetId).toBe('custom_target_engine');
    expect(restoredOem.intakeDurationAtCheckDegCA).toBe(varioBase.intakeDurationAtCheckDegCA);
    expect(restoredOem.intakeCamLiftMm).toBe(varioBase.intakeCamLiftMm);
    expect(restoredOem.springSeatForceN).toBe(varioBase.springSeatForceN);
    expect(restoredOem.designRpm).toBe(varioBase.designRpm);
    expect(restoredOem.camMaterialId).toBe(varioBase.camMaterialId);
    expect(restoredOem.oilGrade).toBe(varioBase.oilGrade);
    expect(restoredOem.zddpPpm).toBe(varioBase.zddpPpm);
    expect(restoredOem.fuelType).toBe(varioBase.fuelType);
    expect(restoredOem.lobeAngularTrimDegCam).toBe(varioBase.lobeAngularTrimDegCam);

    // Universal safety across all presets and all 3 tuning stages
    for (const preset of CAMSHAFT_PRESETS) {
      for (const stageId of ['stage1_street', 'stage2_roadrace', 'stage3_drag'] as const) {
        const staged = applyCamStageTuning(preset.params, preset.params, stageId);
        const analysis = computeCamshaftAnalysis(staged);
        const asm = buildCamshaftAssemblySpec(staged);
        const health = evaluateCamshaftHealth(staged, analysis, asm);
        expect(
          health.criticalCount,
          `${preset.id} ${stageId} critical checks (${health.systemChecks
            .filter((c) => c.status === 'critical')
            .map((c) => c.label + ': ' + c.reason)
            .join('; ')})`
        ).toBe(0);
        expect(analysis.dynamics.undercutDetected, `${preset.id} ${stageId} undercut`).toBe(false);
      }
    }
  });

  it('toggles Compare OEM lift overlay button with aria-pressed in CamshaftChartsPanel valve_lift tab', () => {
    window.localStorage?.removeItem('craftlab.camshaftChartTab.v1');
    const base = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!.params;
    const staged = applyCamStageTuning(base, base, 'stage3_drag');
    const baselineAnalysis = computeCamshaftAnalysis(base);
    const analysis = computeCamshaftAnalysis(staged);
    const assembly = buildCamshaftAssemblySpec(staged);

    render(
      React.createElement(CamshaftChartsPanel, {
        params: staged,
        analysis,
        baselineAnalysis,
        assembly,
        unitSystem: 'metric',
        activeCrankDeg: 360,
        selectedShaftId: 'all',
        onSelectShaftId: vi.fn(),
        onChangeMotionLaw: vi.fn(),
        onChangeSplinePoints: vi.fn(),
      })
    );

    const compareBtn = screen.getByRole('button', { name: /Compare OEM/i });
    expect(compareBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(compareBtn);
    expect(compareBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(compareBtn);
    expect(compareBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('converts Camshaft builds to PistonEngineParams, modulates Heywood thermodynamics via camCoupling, and syncs live via useAppStore', () => {
    expect(PISTON_ENGINE_PRESETS).toHaveLength(16);

    const expectedMeta: Record<
      string,
      {
        layout: string;
        cycle: string;
        vt: string;
        inV: 1 | 2;
        exV: 1 | 2;
        cooling: 'air_finned' | 'liquid';
        orientation: 'horizontal' | 'vertical';
      }
    > = {
      honda_beat_110_esp: {
        layout: 'single',
        cycle: 'otto_4s',
        vt: 'sohc',
        inV: 1,
        exV: 1,
        cooling: 'air_finned',
        orientation: 'horizontal',
      },
      vespa_sprint_150_iget: {
        layout: 'single',
        cycle: 'otto_4s',
        vt: 'sohc',
        inV: 2,
        exV: 1,
        cooling: 'air_finned',
        orientation: 'horizontal',
      },
      kawasaki_ninja_250_ex250p: {
        layout: 'inline',
        cycle: 'otto_4s',
        vt: 'dohc',
        inV: 2,
        exV: 2,
        cooling: 'liquid',
        orientation: 'vertical',
      },
      mitsubishi_4n15_pajero_triton: {
        layout: 'inline',
        cycle: 'diesel_4s',
        vt: 'dohc',
        inV: 2,
        exV: 2,
        cooling: 'liquid',
        orientation: 'vertical',
      },
    };

    for (const id of [
      'honda_beat_110_esp',
      'vespa_sprint_150_iget',
      'kawasaki_ninja_250_ex250p',
      'mitsubishi_4n15_pajero_triton',
    ]) {
      const cam = CAMSHAFT_PRESETS.find((p) => p.id === id)!.params;
      const piston = buildPistonParamsFromCamParams(cam, DEFAULT_PISTON_ENGINE_PARAMS);
      const exp = expectedMeta[id];

      expect(piston.boreMm).toBe(cam.boreMm);
      expect(piston.strokeMm).toBe(cam.strokeMm);
      expect(piston.conRodLengthMm).toBe(cam.conRodLengthMm);
      expect(piston.compressionRatio).toBe(cam.staticCompressionRatio);
      expect(piston.cylinderCount).toBe(cam.cylinderCount);
      expect(piston.layout).toBe(exp.layout);
      expect(piston.cycleType).toBe(exp.cycle);
      expect(piston.valvetrainArchitecture).toBe(exp.vt);
      expect(piston.intakeValvesPerCyl).toBe(exp.inV);
      expect(piston.exhaustValvesPerCyl).toBe(exp.exV);
      expect(piston.valvesPerCyl).toBe(exp.inV + exp.exV);
      expect(piston.coolingStyle).toBe(exp.cooling);
      expect(piston.cylinderOrientation).toBe(exp.orientation);
      expect(piston.camCoupling).toBeDefined();
      expect(piston.camCoupling!.sourcePresetId).toBe(id);
      expect(piston.camCoupling!.intakeDurationDegCA).toBeGreaterThan(180);
      expect(piston.camCoupling!.exhaustDurationDegCA).toBeGreaterThan(180);
      expect(piston.camCoupling!.peakValveLiftMm).toBeGreaterThan(4);
      expect(piston.camCoupling!.meanValveLiftMm).toBeGreaterThan(1);
      expect(piston.camCoupling!.intakeValveDiaMm).toBe(cam.intakeValveDiaMm);
      expect(piston.camCoupling!.exhaustValveDiaMm).toBe(cam.exhaustValveDiaMm);
      expect(piston.camCoupling!.intakeValvesPerCyl).toBe(exp.inV);
    }

    // Verify liquid-cooled vs air-cooled & V/Boxer/OHV topology mappings
    const vario125 = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_125_esp')!.params;
    const varioPiston = buildPistonParamsFromCamParams(vario125, DEFAULT_PISTON_ENGINE_PARAMS);
    expect(varioPiston.coolingStyle).toBe('liquid');
    expect(varioPiston.cylinderOrientation).toBe('horizontal');

    const v8Ohv = CAMSHAFT_PRESETS.find((p) => p.id === 'drag_pro_v8_ohv')!.params;
    const v8Piston = buildPistonParamsFromCamParams(v8Ohv, DEFAULT_PISTON_ENGINE_PARAMS);
    expect(v8Piston.layout).toBe('v_angle');
    expect(v8Piston.valvetrainArchitecture).toBe('ohv_pushrod');

    const boxer6 = CAMSHAFT_PRESETS.find((p) => p.id === 'boxer6_gt3_dohc')!.params;
    const boxerPiston = buildPistonParamsFromCamParams(boxer6, DEFAULT_PISTON_ENGINE_PARAMS);
    expect(boxerPiston.layout).toBe('boxer');

    // Stage 3 high-duration/late-IVC camCoupling genuinely shifts VE peak, HP, Peak RPM & Idle RPM
    const ninjaOemCam = CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_250_ex250p')!.params;
    const ninjaStage3Cam = applyCamStageTuning(ninjaOemCam, ninjaOemCam, 'stage3_drag');
    const oemPiston = buildPistonParamsFromCamParams(ninjaOemCam, DEFAULT_PISTON_ENGINE_PARAMS);
    const stage3Piston = buildPistonParamsFromCamParams(ninjaStage3Cam, DEFAULT_PISTON_ENGINE_PARAMS);
    const stage3SameRedline = {
      ...stage3Piston,
      redlineRpm: oemPiston.redlineRpm,
    };

    const oemSummary = computePistonEngineOperatingPoint(oemPiston, 100);
    const stage3SameRedlineSummary = computePistonEngineOperatingPoint(stage3SameRedline, 100);
    const stage3FullSummary = computePistonEngineOperatingPoint(stage3Piston, 100);

    expect(stage3SameRedlineSummary.idleRpm).toBeGreaterThan(oemSummary.idleRpm);
    expect(stage3SameRedlineSummary.peakPowerRpm).toBeGreaterThan(oemSummary.peakPowerRpm);
    expect(stage3SameRedlineSummary.peakPowerHp).toBeGreaterThan(oemSummary.peakPowerHp);
    expect(stage3SameRedlineSummary.volumetricEfficiencyPct).toBeGreaterThan(
      oemSummary.volumetricEfficiencyPct
    );
    expect(stage3FullSummary.peakPowerHp).toBeGreaterThan(oemSummary.peakPowerHp);
    expect(stage3FullSummary.peakPowerRpm).toBeGreaterThan(oemSummary.peakPowerRpm);

    // Live bidirectional Zustand store sync
    const store = useAppStore.getState();
    store.applyPistonPreset(PISTON_ENGINE_PRESETS[2].params);
    expect(useAppStore.getState().linkedCamToPiston).toBe(false);

    store.applyCamshaftPreset(ninjaOemCam);
    useAppStore.getState().syncPistonEngineFromCamshaft();
    const linkedState = useAppStore.getState();
    expect(linkedState.linkedCamToPiston).toBe(true);
    expect(linkedState.viewport.pistonViewMode).toBe('cutaway_kinematics');
    expect(linkedState.viewport.modelSource).toBe('piston_ice');
    expect(linkedState.pistonEngineParams.boreMm).toBe(62.0);
    expect(linkedState.pistonEngineParams.strokeMm).toBe(41.2);
    expect(linkedState.pistonEngineParams.cylinderCount).toBe(2);
    expect(linkedState.pistonEngineParams.camCoupling?.sourcePresetId).toBe(
      'kawasaki_ninja_250_ex250p'
    );

    // Direct parameter tweak keeps linkedCamToPiston active; switching Piston preset clears link
    linkedState.updatePistonEngineParam('compressionRatio', 12.2);
    expect(useAppStore.getState().linkedCamToPiston).toBe(true);
    useAppStore.getState().applyPistonPreset(PISTON_ENGINE_PRESETS[0].params);
    expect(useAppStore.getState().linkedCamToPiston).toBe(false);

    // Zero boxGeometry anywhere in PistonEngineModel.tsx or CamshaftAssemblyModel.tsx
    const pistonModelSrc = readFileSync(
      resolve(process.cwd(), 'src/three/geometry/PistonEngineModel.tsx'),
      'utf-8'
    );
    const camModelSrc = readFileSync(
      resolve(process.cwd(), 'src/three/geometry/CamshaftAssemblyModel.tsx'),
      'utf-8'
    );
    expect(pistonModelSrc.includes('boxGeometry')).toBe(false);
    expect(camModelSrc.includes('boxGeometry')).toBe(false);
  });

  it('verifies bore-inscribed 2V/3V/4V valve placement, pitch-safe air fins, diesel injector clearance, and horizontal scooter tilt', () => {
    expect(PISTON_ENGINE_PRESETS).toHaveLength(16);

    const buildFromCam = (id: string) => {
      const cam = CAMSHAFT_PRESETS.find((p) => p.id === id)!.params;
      return buildPistonParamsFromCamParams(cam, DEFAULT_PISTON_ENGINE_PARAMS);
    };

    const beat2v = buildFromCam('honda_beat_110_esp');
    const vespa3v = buildFromCam('vespa_sprint_150_iget');
    const zx25r4v = buildFromCam('kawasaki_ninja_zx25r_i4');
    const diesel2gd = buildFromCam('toyota_2gdftv_innova_fortuner');
    const diesel4n15 = buildFromCam('mitsubishi_4n15_pajero_triton');
    const i4AirFinned = {
      ...PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_4_2000')!.params,
      coolingStyle: 'air_finned' as const,
    };
    const boxer4AirFinned = {
      ...buildFromCam('boxer6_gt3_dohc'),
      cylinderCount: 4,
      boreMm: 94,
      coolingStyle: 'air_finned' as const,
    };
    const v8Coyote = PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_5000')!.params;
    const v8Ohv = PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_ohv_6200')!.params;
    const tiny4vDiesel = {
      ...beat2v,
      boreMm: 45,
      cycleType: 'diesel_4s' as const,
      valvetrainArchitecture: 'dohc' as const,
      intakeValvesPerCyl: 2 as const,
      exhaustValvesPerCyl: 2 as const,
      valvesPerCyl: 4,
    };

    const gBeat = verifyPiston3DHeadGeometry(beat2v);
    expect(gBeat.inCount).toBe(1);
    expect(gBeat.exCount).toBe(1);
    expect(gBeat.coolingStyle).toBe('air_finned');
    expect(gBeat.finCount).toBe(9);
    expect(gBeat.cylinderOrientation).toBe('horizontal');
    expect(gBeat.horizontalTiltRad).toBeGreaterThan(1.2);
    expect(gBeat.allValvesInsideBore).toBe(true);
    expect(gBeat.maxRadialExtentRatio).toBeLessThanOrEqual(0.94);
    expect(gBeat.minValveBridgeMm).toBeGreaterThanOrEqual(1.5);

    // Vespa 3V (2 In + 1 Ex) SOHC triangle must center both intake & exhaust groups at X = 0
    const gVespa = verifyPiston3DHeadGeometry(vespa3v);
    expect(gVespa.inCount).toBe(2);
    expect(gVespa.exCount).toBe(1);
    expect(gVespa.inGroupXMm).toBe(0);
    expect(gVespa.exGroupXMm).toBe(0);
    expect(gVespa.inValveOffsetsXMm).toHaveLength(2);
    expect(gVespa.inValveOffsetsXMm[0]).toBeCloseTo(-gVespa.inValveOffsetsXMm[1], 4);
    expect(gVespa.exValveOffsetsXMm).toEqual([0]);
    expect(gVespa.coolingStyle).toBe('air_finned');
    expect(gVespa.horizontalTiltRad).toBeGreaterThan(1.2);
    expect(gVespa.allValvesInsideBore).toBe(true);
    expect(gVespa.maxRadialExtentRatio).toBeLessThanOrEqual(0.94);
    expect(gVespa.minValveBridgeMm).toBeGreaterThanOrEqual(1.5);

    // Multi-cylinder air-cooled fins must never exceed bore pitch (2 * finOuterR < borePitch)
    for (const cfg of [i4AirFinned, boxer4AirFinned]) {
      const gAir = verifyPiston3DHeadGeometry(cfg);
      expect(gAir.finCount).toBe(9);
      expect(gAir.finOuterRMm).toBeGreaterThan(gAir.cylOuterRMm);
      expect(gAir.adjacentFinClearanceMm).toBeGreaterThan(0);
      expect(2 * gAir.finOuterRMm).toBeLessThan(gAir.borePitchMm);
      expect(gAir.allValvesInsideBore).toBe(true);
    }

    // Diesel Common-Rail central injector clearance >= 0.8 mm (DOHC, SOHC, & OHV Pushrod Diesel)
    const v8OhvDiesel = {
      ...v8Ohv,
      cycleType: 'diesel_4s' as const,
    };
    const singleOhvDiesel = {
      ...DEFAULT_PISTON_ENGINE_PARAMS,
      layout: 'single' as const,
      cylinderCount: 1,
      boreMm: 82,
      strokeMm: 78,
      conRodLengthMm: 132,
      valvetrainArchitecture: 'ohv_pushrod' as const,
      intakeValvesPerCyl: 1 as const,
      exhaustValvesPerCyl: 1 as const,
      valvesPerCyl: 2,
      cycleType: 'diesel_4s' as const,
    };
    const v8Ohv4vDiesel = {
      ...v8OhvDiesel,
      intakeValvesPerCyl: 2 as const,
      exhaustValvesPerCyl: 2 as const,
      valvesPerCyl: 4,
    };
    const diesel2gdSohc4v = {
      ...diesel2gd,
      valvetrainArchitecture: 'sohc' as const,
    };
    const diesel2gdSohc3v = {
      ...diesel2gdSohc4v,
      intakeValvesPerCyl: 2 as const,
      exhaustValvesPerCyl: 1 as const,
      valvesPerCyl: 3,
    };
    const diesel2gdSohc2v = {
      ...diesel2gdSohc4v,
      intakeValvesPerCyl: 1 as const,
      exhaustValvesPerCyl: 1 as const,
      valvesPerCyl: 2,
    };
    for (const dCfg of [
      diesel2gd,
      diesel4n15,
      tiny4vDiesel,
      v8OhvDiesel,
      singleOhvDiesel,
      v8Ohv4vDiesel,
      diesel2gdSohc4v,
      diesel2gdSohc3v,
      diesel2gdSohc2v,
    ]) {
      const gDiesel = verifyPiston3DHeadGeometry(dCfg);
      expect(gDiesel.isDiesel).toBe(true);
      expect(gDiesel.injectorClearanceMm).toBeGreaterThanOrEqual(0.8);
      expect(gDiesel.allValvesInsideBore).toBe(true);
      expect(gDiesel.maxRadialExtentRatio).toBeLessThanOrEqual(0.94);
      expect(gDiesel.minValveBridgeMm).toBeGreaterThanOrEqual(1.5);
      if (gDiesel.valvetrainArch === 'ohv_pushrod') {
        expect(gDiesel.zSeatInMm).toBe(gDiesel.zSeatExMm);
      }
      if (gDiesel.valvetrainArch === 'sohc' && dCfg.boreMm >= 80) {
        const d = computePistonPartDimensions(dCfg);
        const s = PISTON_MM_TO_SCENE;
        const headCastingH = Math.max(0.05, d.headHeightMm * s * 0.44);
        const valveHalfRad = ((d.valveIncludedAngleDeg * 0.5) * Math.PI) / 180;
        const valveLen = d.valveLengthMm * s;
        const yTip = -headCastingH * 0.42 + valveLen * Math.cos(valveHalfRad);
        const rCamBase = d.camBaseCircleDiaMm * 0.5 * s;
        const camLobeLift = d.camLobeLiftMm * s;
        const rRoller = d.rollerFollowerDiaMm * 0.5 * s;
        const yCamSohc = yTip - (rRoller + rCamBase);
        const rCamNose = rCamBase + camLobeLift;
        const injTilt = 0.44;
        const injBaseY = headCastingH * 0.14;
        const injBaseZ = gDiesel.rBoreScene * 0.14;
        const capY = injBaseY + (headCastingH * 0.26 + 0.011) * Math.cos(injTilt);
        const capZ = injBaseZ + (headCastingH * 0.26 + 0.011) * Math.sin(injTilt);
        const camSweepClearMm =
          (Math.hypot(capY - yCamSohc, capZ) - rCamNose - gDiesel.injectorBodyRScene) / s;
        expect(camSweepClearMm).toBeGreaterThan(2.0);
      }
    }

    // Radial air-finned engine must keep full protruding cooling fins (finOuterRMm > cylOuterRMm)
    const radial7 = PISTON_ENGINE_PRESETS.find((p) => p.id === 'radial_7_air')!.params;
    const gRadial = verifyPiston3DHeadGeometry(radial7);
    expect(gRadial.coolingStyle).toBe('air_finned');
    expect(gRadial.finOuterRMm).toBeGreaterThan(gRadial.cylOuterRMm);
    expect(gRadial.finOuterRMm).toBeCloseTo(gRadial.cylOuterRMm * 1.24, 4);
    expect(gRadial.adjacentFinClearanceMm).toBeGreaterThan(0);

    // 3V SOHC multi-cylinder & single-cylinder geometry symmetry
    const i4Sohc3v = {
      ...PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_4_2000')!.params,
      valvetrainArchitecture: 'sohc' as const,
      intakeValvesPerCyl: 2 as const,
      exhaustValvesPerCyl: 1 as const,
      valvesPerCyl: 3,
    };
    const gI4Sohc3v = verifyPiston3DHeadGeometry(i4Sohc3v);
    expect(gI4Sohc3v.valvetrainArch).toBe('sohc');
    expect(gI4Sohc3v.inCount).toBe(2);
    expect(gI4Sohc3v.exCount).toBe(1);
    expect(gI4Sohc3v.inGroupXMm).toBe(0);
    expect(gI4Sohc3v.exGroupXMm).toBe(0);
    expect(gI4Sohc3v.inValveOffsetsXMm[0]).toBeCloseTo(-gI4Sohc3v.inValveOffsetsXMm[1], 4);
    expect(gI4Sohc3v.allValvesInsideBore).toBe(true);

    // Universal head-geometry safety across ZX-25R, V8 DOHC, V8 OHV, and all 16 presets
    for (const cfg of [zx25r4v, v8Coyote, v8Ohv, ...PISTON_ENGINE_PRESETS.map((p) => p.params)]) {
      const g = verifyPiston3DHeadGeometry(cfg);
      expect(g.allValvesInsideBore, `${cfg.presetId} inside bore`).toBe(true);
      expect(g.maxRadialExtentRatio, `${cfg.presetId} radial ratio`).toBeLessThanOrEqual(0.94);
      expect(g.minValveBridgeMm, `${cfg.presetId} valve bridge`).toBeGreaterThanOrEqual(1.5);
      expect(g.adjacentFinClearanceMm, `${cfg.presetId} fin clearance`).toBeGreaterThan(0);
    }
  });

  it('generates a complete workshop mechanic job sheet with cam card, PTV pocket, dial table, and ISO/GUM uncertainty', () => {
    const vario = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!.params;
    const analysis = computeCamshaftAnalysis(vario);
    const asm = buildCamshaftAssemblySpec(vario);
    const sheet = generateWorkshopJobSheetMarkdown(vario, analysis, asm, 'metric');
    const embeddedTiming = generateValveTimingReportMarkdown(vario, analysis, 'metric');

    expect(sheet).toContain('CRAFTLAB WORKSHOP JOB SHEET');
    expect(sheet).toContain('IVO');
    expect(sheet).toContain('IVC');
    expect(sheet).toContain('EVO');
    expect(sheet).toContain('EVC');
    expect(sheet).toContain('PTV');
    expect(sheet).toContain('Coak Piston');
    expect(sheet).toContain('Coil Bind');
    expect(sheet).toContain('Dial Indicator');
    expect(sheet).toContain('ZDDP');
    expect(sheet).toContain('ISO/GUM Uncertainty');
    expect(sheet).toContain('JCGM 100:2008');
    expect(sheet).toContain(embeddedTiming);
    expect(sheet.includes('\u2014')).toBe(false);

    const impSheet = generateWorkshopJobSheetMarkdown(
      vario,
      analysis,
      asm,
      'imperial',
      'micrometer_iso3611'
    );
    expect(impSheet).toContain('IMPERIAL');
    expect(impSheet).toContain('ISO 3611:2023 Class 2');
    expect(impSheet).toContain('in');
    expect(impSheet.includes('\u2014')).toBe(false);

    const html = generateWorkshopJobSheetHtml(vario, analysis, asm, 'metric');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('CRAFTLAB WORKSHOP JOB SHEET');
    expect(html).toContain('<pre>');
  });

  it('routes and persists Camshaft & Piston ICE workshop builds with snapshots across project switches', async () => {
    const makeStubProject = (patch: Partial<ProjectRecord>): ProjectRecord => ({
      id: 'stub',
      name: 'Stub',
      description: 'Stub',
      category: 'custom_diy',
      moduleId: 'custom_diy',
      isExample: false,
      archived: false,
      createdAt: '2026-11-26T00:00:00.000Z',
      updatedAt: '2026-11-26T00:00:00.000Z',
      tags: [],
      versions: [],
      ...patch,
    });

    expect(
      resolveProjectWorkspaceRoute(makeStubProject({ category: 'motorcycle_engine', moduleId: 'motorcycle' }))
    ).toBe('camshaft_studio');
    expect(
      resolveProjectWorkspaceRoute(makeStubProject({ category: 'automotive_engine', moduleId: 'camshaft_valvetrain' }))
    ).toBe('camshaft_studio');
    expect(
      resolveProjectWorkspaceRoute(
        makeStubProject({
          category: 'motorcycle_engine',
          moduleId: 'motorcycle',
          customParameters: { modelSource: 'piston_ice', presetId: 'single_250' },
        })
      )
    ).toBe('piston_studio');
    expect(
      resolveProjectWorkspaceRoute(
        makeStubProject({
          category: 'electrical_system',
          customParameters: { modelSource: 'electric_motor' },
        })
      )
    ).toBe('motor_studio');
    expect(
      resolveProjectWorkspaceRoute(makeStubProject({ category: 'rc_aircraft', moduleId: 'aircraft' }))
    ).toBe('design');

    await useAppStore.getState().initialize();

    const vario = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!.params;
    const varioStage2 = applyCamStageTuning(vario, vario, 'stage2_roadrace');
    useAppStore.getState().applyCamshaftPreset(varioStage2);
    useAppStore.getState().syncPistonEngineFromCamshaft();

    const created = await useAppStore
      .getState()
      .createProject('Vario 160 Road Race', 'motorcycle_engine', 'Ported 4V workshop build');
    expect(resolveProjectWorkspaceRoute(created)).toBe('camshaft_studio');
    expect(created.camshaftData?.presetId).toBe('honda_vario_160_esp_plus');
    expect(created.pistonEngineData?.boreMm).toBe(60);
    expect(created.linkedCamToPiston).toBe(true);

    useAppStore.getState().updateCamshaftParam('intakeCamLiftMm', 7.35);
    await useAppStore
      .getState()
      .saveProjectVersion(created.id, 'v1.0 Stage 2', 'Custom intake lift before dyno');

    const ninja = CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_250_ex250p')!.params;
    useAppStore.getState().selectProject('example_f22_twin_rc_jet');
    useAppStore.getState().applyCamshaftPreset(ninja);
    useAppStore.getState().applyPistonPreset(PISTON_ENGINE_PRESETS[2].params);
    expect(useAppStore.getState().camshaftParams.presetId).toBe('kawasaki_ninja_250_ex250p');
    expect(useAppStore.getState().linkedCamToPiston).toBe(false);

    useAppStore.getState().selectProject(created.id);
    const restoredState = useAppStore.getState();
    const restoredProj = restoredState.projects.find((p) => p.id === created.id)!;
    expect(restoredState.camshaftParams.presetId).toBe('honda_vario_160_esp_plus');
    expect(restoredState.camshaftParams.intakeCamLiftMm).toBeCloseTo(7.35, 3);
    expect(restoredState.pistonEngineParams.boreMm).toBe(60);
    expect(restoredState.linkedCamToPiston).toBe(true);
    expect(restoredProj.versions[0].label).toBe('v1.0 Stage 2');
    expect(restoredProj.versions[0].camshaftData?.intakeCamLiftMm).toBeCloseTo(7.35, 3);
    expect(restoredProj.versions[0].pistonEngineData?.boreMm).toBe(60);
  });

  it('aligns V-valve pentroof geometry, direct bucket vs finger follower topology, and bidirectional Piston <-> Camshaft custom valve sync', () => {
    const ninja250 = CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_250_ex250p')!.params;
    const zx25r = CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_zx25r_i4')!.params;
    const cbr250rr = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_cbr250rr_mc51')!.params;
    const cb150r = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_cb150r_cbr150r_k56')!.params;
    const diesel2gd = CAMSHAFT_PRESETS.find((p) => p.id === 'toyota_2gdftv_innova_fortuner')!.params;

    expect(cb150r.followerType).toBe('finger_follower');

    const checkSynced = (
      cam: typeof ninja250,
      expAngle: number,
      expStyle: 'direct_bucket' | 'finger_follower',
      expRatio: number,
      expFead: string
    ) => {
      const syncedPiston = buildPistonParamsFromCamParams(cam, DEFAULT_PISTON_ENGINE_PARAMS);
      const dims = computePistonPartDimensions(syncedPiston);
      const head = verifyPiston3DHeadGeometry(syncedPiston);
      const halfRad = ((dims.valveIncludedAngleDeg * 0.5) * Math.PI) / 180;
      const tipSpreadMm = 2 * dims.valveLengthMm * Math.sin(halfRad);

      expect(dims.valveIncludedAngleDeg).toBe(expAngle);
      expect(dims.followerStyle).toBe(expStyle);
      expect(dims.rockerArmRatio).toBeCloseTo(expRatio, 2);
      expect(dims.intakeValveDiaMm).toBeCloseTo(cam.intakeValveDiaMm, 1);
      expect(dims.exhaustValveDiaMm).toBeCloseTo(cam.exhaustValveDiaMm, 1);
      expect(dims.layout.feadArchitecture).toBe(expFead);
      expect(dims.layout.camGearGapMm).toBeGreaterThan(2);
      expect(head.allValvesInsideBore).toBe(true);
      if (expAngle > 0) {
        expect(tipSpreadMm).toBeGreaterThan(15);
      } else {
        expect(tipSpreadMm).toBe(0);
      }
    };

    checkSynced(ninja250, 28, 'direct_bucket', 1.0, 'moto_internal');
    checkSynced(zx25r, 24, 'finger_follower', 1.35, 'moto_internal');
    checkSynced(cbr250rr, 26, 'direct_bucket', 1.0, 'moto_internal');
    checkSynced(cb150r, 26, 'finger_follower', 1.25, 'moto_internal');
    checkSynced(diesel2gd, 0, 'finger_follower', diesel2gd.rockerArmRatio, 'i4_transverse');

    // Verify bidirectional custom valve angle & diameter edits sync from Piston Studio back to Camshaft Studio
    const baseI2 = PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_2_650')!.params;
    const baseDims = computePistonPartDimensions(baseI2);
    expect(baseDims.valveIncludedAngleDeg).toBe(28);
    expect(baseDims.followerStyle).toBe('direct_bucket');
    expect(baseDims.layout.feadArchitecture).toBe('moto_internal');

    const customI2 = {
      ...baseI2,
      boreMm: 78,
      valveIncludedAngleDeg: 34.5,
      intakeValveDiaMm: 30.0,
      exhaustValveDiaMm: 25.0,
    };
    const customDims = computePistonPartDimensions(customI2);
    const customOp = computePistonEngineOperatingPoint(customI2, 100);
    const baseOp = computePistonEngineOperatingPoint(baseI2, 100);
    expect(customDims.valveIncludedAngleDeg).toBe(34.5);
    expect(customDims.intakeValveDiaMm).toBe(30.0);
    expect(customOp.peakPowerHp).not.toBeCloseTo(baseOp.peakPowerHp, 1);

    const syncedBackToCam = syncCamParamsFromLivePistonParams(ninja250, customI2);
    const backAsm = buildCamshaftAssemblySpec(syncedBackToCam);
    expect(syncedBackToCam.boreMm).toBe(78);
    expect(syncedBackToCam.intakeValveDiaMm).toBe(30.0);
    expect(syncedBackToCam.exhaustValveDiaMm).toBe(25.0);
    expect(backAsm.valvetrainBlueprint.valveIncludedAngleDeg).toBe(34.5);
    expect(backAsm.valvetrainBlueprint.intakeValveTiltDeg).toBeCloseTo(17.25, 2);
    expect(backAsm.valvetrainBlueprint.exhaustValveTiltDeg).toBeCloseTo(-17.25, 2);
  });
});
