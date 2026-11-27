import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CAMSHAFT_PRESETS } from '@/modules/camshaft/presets';
import {
  buildCamshaftAssemblySpec,
  buildPistonParamsFromCamParams,
  CAMSHAFT_MM_TO_SCENE,
  computeCamshaftPiston3DEnvelope,
} from '@/modules/camshaft/camEngineLayout';
import { computeCamshaftAnalysis } from '@/modules/camshaft/camMath';
import {
  computeBoxerFeadLayout,
  computePistonKinematics,
  computePistonPartDimensions,
  computeRadialMasterLinkEnvelope,
  computeRadialMasterLinkKinematics,
  DEFAULT_PISTON_ENGINE_PARAMS,
  PISTON_ENGINE_PRESETS,
  PISTON_MM_TO_SCENE,
  verifyPiston3DAssemblyClearances,
  verifyPiston3DHeadGeometry,
} from '@/modules/piston-engine/pistonEngine';

describe('Piston 3D CAD Geometry, Clearances & Camshaft Designer Sync', () => {
  it('uses sculpted bezier profiles with zero boxGeometry primitives in Piston and Camshaft 3D models', () => {
    const pistonSrc = readFileSync(
      resolve(process.cwd(), 'src/three/geometry/PistonEngineModel.tsx'),
      'utf-8'
    );
    const camSrc = readFileSync(
      resolve(process.cwd(), 'src/three/geometry/CamshaftAssemblyModel.tsx'),
      'utf-8'
    );

    expect(pistonSrc).not.toContain('boxGeometry');
    expect(pistonSrc).not.toContain('BoxGeometry');
    expect(camSrc).not.toContain('boxGeometry');
    expect(camSrc).not.toContain('BoxGeometry');

    expect(pistonSrc).toContain('bezierCurveTo');
    expect(pistonSrc).toContain('createDohcCoverGeometry');
    expect(pistonSrc).toContain('createEngineBlockGeometry');
    expect(pistonSrc).toContain('createIntakePlenumGeometry');
  });

  it('gives 2JZ-GTE balanced 120-deg mirror-pair crank throws and exact TDC phase alignment across all presets', () => {
    const jzPreset = PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_6_2jz');
    expect(jzPreset).toBeDefined();
    if (!jzPreset) return;

    const jzKin = computePistonKinematics(jzPreset.params);
    const throwDegs = jzKin.cylinders.map((c) => Math.round((c.crankThrowRad * 180) / Math.PI));
    expect(throwDegs).toEqual([0, 240, 120, 120, 240, 0]);

    for (const preset of PISTON_ENGINE_PRESETS) {
      const report = verifyPiston3DAssemblyClearances(preset.params);
      expect(report.allCylindersFireAtTdc, `${preset.id} TDC alignment`).toBe(true);
      expect(report.maxTdcPhaseErrorDeg, `${preset.id} TDC error`).toBeLessThan(0.05);
    }
  });

  it('clears pistons, OHV/DOHC/SOHC camshafts, covers, and V-valley heads across all 16 piston engine presets', () => {
    expect(PISTON_ENGINE_PRESETS.length).toBe(16);

    for (const preset of PISTON_ENGINE_PRESETS) {
      const report = verifyPiston3DAssemblyClearances(preset.params);
      expect(report.allClear, `${preset.id} assembly clearance`).toBe(true);
      expect(report.pistonBottomInsideLinerAtBdc, `${preset.id} BDC liner margin`).toBe(true);
      expect(report.bdcLinerMarginMm, `${preset.id} bdcLinerMarginMm`).toBeGreaterThanOrEqual(0);
      expect(report.ohvCamClearOfLinersMm, `${preset.id} ohvCamClearOfLinersMm`).toBeGreaterThanOrEqual(2);
      expect(
        report.dohcCamInsideCoverMarginMm,
        `${preset.id} dohcCamInsideCoverMarginMm`
      ).toBeGreaterThanOrEqual(1.2);
      expect(
        report.dohcCamRoofMarginMm,
        `${preset.id} dohcCamRoofMarginMm`
      ).toBeGreaterThanOrEqual(2);
      expect(
        report.crankInsideCrankcaseMarginMm,
        `${preset.id} crankInsideCrankcaseMarginMm`
      ).toBeGreaterThanOrEqual(2);
      expect(
        report.ohvCamInsideBlockValleyMarginMm,
        `${preset.id} ohvCamInsideBlockValleyMarginMm`
      ).toBeGreaterThanOrEqual(5);
      if (preset.params.layout === 'v_angle') {
        expect(report.vHeadInnerClearanceMm, `${preset.id} vHeadInnerClearanceMm`).toBeGreaterThan(10);
      }
    }
  });

  it('maintains valid 3D clearances and exact TDC timing when syncing all 51 Camshaft Designer presets', () => {
    expect(CAMSHAFT_PRESETS.length).toBe(51);

    for (const camPreset of CAMSHAFT_PRESETS) {
      const synced = buildPistonParamsFromCamParams(
        camPreset.params,
        DEFAULT_PISTON_ENGINE_PARAMS
      );
      const report = verifyPiston3DAssemblyClearances(synced);
      expect(report.allClear, `cam preset ${camPreset.id} assembly clearance`).toBe(true);
      expect(report.allCylindersFireAtTdc, `cam preset ${camPreset.id} TDC`).toBe(true);
      expect(report.maxTdcPhaseErrorDeg, `cam preset ${camPreset.id} TDC err`).toBeLessThan(0.05);
      expect(report.bdcLinerMarginMm, `cam preset ${camPreset.id} BDC margin`).toBeGreaterThanOrEqual(0);
      expect(report.ohvCamClearOfLinersMm, `cam preset ${camPreset.id} OHV clear`).toBeGreaterThanOrEqual(2);
      expect(
        report.ohvCamInsideBlockValleyMarginMm,
        `cam preset ${camPreset.id} OHV valley margin`
      ).toBeGreaterThanOrEqual(5);
      expect(
        report.dohcCamInsideCoverMarginMm,
        `cam preset ${camPreset.id} DOHC cover margin`
      ).toBeGreaterThanOrEqual(1.2);
      expect(
        report.dohcCamRoofMarginMm,
        `cam preset ${camPreset.id} DOHC roof margin`
      ).toBeGreaterThanOrEqual(2);
      expect(
        report.crankInsideCrankcaseMarginMm,
        `cam preset ${camPreset.id} crankcase margin`
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps Camshaft Designer V8 6.2L OHV valves centered in bores and strictly clear of camshaft', () => {
    const preset = CAMSHAFT_PRESETS.find((p) => p.id === 'drag_pro_v8_ohv');
    expect(preset).toBeDefined();
    if (!preset) return;

    const analysis = computeCamshaftAnalysis(preset.params);
    const asm = buildCamshaftAssemblySpec(preset.params);
    const env = computeCamshaftPiston3DEnvelope(preset.params, analysis, asm);
    const hg = asm.valvetrainBlueprint.headGeometry;
    const s = CAMSHAFT_MM_TO_SCENE;
    const camY = asm.shafts[0].positionOffsetMm[1];
    const pivotY = env.ohvHeadLiftHMm + preset.params.rollerRadiusMm * 1.1;
    const dCam = Math.max(0.032 / s, hg.intakeCamLeverMm);
    const dVal = Math.max(0.035 / s, hg.intakeValveLeverMm);
    const stem = hg.valveStemLengthMm;
    const drop = hg.valveTipDropBelowPivotMm;
    const tiltDeg = asm.valvetrainBlueprint.intakeValveTiltDeg;
    const rBore = preset.params.boreMm * 0.5;
    const rCamOut =
      preset.params.baseCircleDiameterMm * 0.5 +
      Math.max(preset.params.intakeCamLiftMm, preset.params.exhaustCamLiftMm);
    const boreTopMm = env.boreTopY / s;

    for (const bankIdx of [0, 1] as const) {
      const side = bankIdx === 0 ? -1 : 1;
      const br = ((bankIdx === 0 ? -45 : 45) * Math.PI) / 180;
      const camPerp = Math.abs(camY * Math.sin(br));
      expect(camPerp).toBeGreaterThan(rBore + rCamOut);

      const valveTipZ = side * camPerp;
      const yTipLoc = pivotY - drop;
      const tRad = (side * tiltDeg * Math.PI) / 180;
      const yHeadLoc = yTipLoc - stem * Math.cos(tRad);
      const zHeadLoc = valveTipZ - stem * Math.sin(tRad);
      const worldY = camY + yHeadLoc * Math.cos(br) - zHeadLoc * Math.sin(br);
      const worldZ = yHeadLoc * Math.sin(br) + zHeadLoc * Math.cos(br);

      const boreRadialY = worldY * Math.cos(br) + worldZ * Math.sin(br);
      const boreOffZ = -worldY * Math.sin(br) + worldZ * Math.cos(br);
      const tipBoreOffZ =
        -(camY + yTipLoc * Math.cos(br) - valveTipZ * Math.sin(br)) * Math.sin(br) +
        (yTipLoc * Math.sin(br) + valveTipZ * Math.cos(br)) * Math.cos(br);

      expect(Math.abs(tipBoreOffZ)).toBeLessThan(0.5);
      expect(Math.abs(boreOffZ)).toBeLessThan(25);
      expect(boreRadialY).toBeGreaterThan(boreTopMm - 1.5);
      expect(Math.hypot(worldY - camY, worldZ)).toBeGreaterThan(rCamOut + 25);
      // Pushrod levercup sits well inside bore centerline toward V-valley
      expect(Math.abs(camPerp - (dCam + dVal))).toBeGreaterThan(15);
    }
  });

  it('keeps Piston V8 OHV rockers inside covers and V-valley throttle bodies behind timing/belt planes', () => {
    const ls3 = PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_ohv_6200');
    const coyote = PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_5000');
    expect(ls3).toBeDefined();
    expect(coyote).toBeDefined();
    if (!ls3 || !coyote) return;

    const s = PISTON_MM_TO_SCENE;
    const ls3Dims = computePistonPartDimensions(ls3.params);
    const ls3Head = verifyPiston3DHeadGeometry(ls3.params);
    const ls3ValveHalf = (Math.min(11, ls3Dims.valveIncludedAngleDeg * 0.5) * Math.PI) / 180;
    const ls3ValveLen = ls3Dims.valveLengthMm * s;
    const ls3ZTip = Math.max(ls3Head.zSeatInScene, ls3Head.zSeatExScene) + ls3ValveLen * Math.sin(ls3ValveHalf);
    const ls3Roller = ls3Dims.rollerFollowerDiaMm * 0.5 * s;
    const ls3Retainer = ls3Head.rBoreScene * 0.125 * 1.02;
    const ls3OhvCoverHalfW = Math.max(
      ls3Head.rBoreScene * 0.92,
      ls3ZTip + ls3Retainer + ls3Roller * 1.35 + ls3Head.rBoreScene * 0.14
    );
    expect(ls3ZTip + ls3Retainer).toBeLessThan(ls3OhvCoverHalfW);

    const ls3Ax = ls3Dims.layout;
    const ls3RBore = ls3Head.rBoreScene;
    const ls3RCrank = (ls3.params.strokeMm * 0.5) * s;
    const ls3DeckDist = ls3Dims.deckHeightMm * s;
    const ls3CylOuterR = ls3Head.cylOuterRScene;
    const ls3RCamBase = ls3Dims.camBaseCircleDiaMm * 0.5 * s;
    const ls3RCamOuter =
      ls3RCamBase + Math.max(ls3Dims.camLobeLiftMm, ls3Dims.exhaustCamLobeLiftMm ?? ls3Dims.camLobeLiftMm) * s;
    const ls3RCrankSpr = ls3Ax.crankSprocketDiaMm * 0.5 * s;
    const ls3RCamSpr = ls3Ax.camSprocketDiaMm * 0.5 * s;
    const ls3HalfV = ((ls3.params.bankAngleDeg || 90) * 0.5 * Math.PI) / 180;
    const ls3YOhvCam = Math.max(
      ls3RCrank * 1.62,
      (ls3RCrankSpr + ls3RCamSpr) * 1.18,
      (ls3CylOuterR + ls3RCamOuter + 0.008) / Math.sin(ls3HalfV)
    );
    const ls3CylInnerDeckY = ls3DeckDist * Math.cos(ls3HalfV) + ls3CylOuterR * Math.sin(ls3HalfV);
    const ls3ValleyDeckY = Math.min(
      ls3CylInnerDeckY - 0.022,
      Math.max(ls3YOhvCam + ls3RCamOuter + 0.048, ls3CylInnerDeckY * 0.9)
    );
    const ls3HeadCastingH = Math.max(0.05, ls3Dims.headHeightMm * s * 0.44);
    const ls3HeadDist = ls3DeckDist + ls3HeadCastingH * 0.5 + 0.002;
    const ls3HeadHalfW = Math.max(ls3RBore * 0.98, ls3OhvCoverHalfW * 1.08);
    const ls3VPortY = (ls3HeadDist + 0.008) * Math.cos(ls3HalfV) + ls3HeadHalfW * 0.88 * Math.sin(ls3HalfV);
    const ls3VPlenumY = ls3VPortY + ls3RBore * 0.16;
    const ls3VPlenumRY = ls3RBore * 0.34;
    expect(ls3ValleyDeckY + 0.018).toBeLessThan(ls3VPlenumY - ls3VPlenumRY);

    const ls3XBelt = ls3Ax.xAccessoryBeltPlaneMm * s;
    const ls3XTimingRear = ls3Ax.xTimingRearPlaneMm * s;
    const ls3CamSprW = ls3Ax.camSprocketWidthMm * s;
    const ls3CrankPulleyW = ls3Ax.crankPulleyWidthMm * s;
    const ls3OhvFrontCoverFrontX = Math.min(
      ls3XBelt - ls3CrankPulleyW * 0.56,
      ls3XTimingRear + ls3CamSprW * 0.58 + 0.018
    );
    expect(ls3OhvFrontCoverFrontX).toBeLessThan(ls3XBelt - ls3CrankPulleyW * 0.5);
    expect(ls3OhvFrontCoverFrontX).toBeGreaterThan(ls3XTimingRear + ls3CamSprW * 0.5);

    for (const vPreset of [ls3, coyote]) {
      const kin = computePistonKinematics(vPreset.params);
      const dims = computePistonPartDimensions(vPreset.params);
      const rBore = (vPreset.params.boreMm * 0.5) * s;
      const b0Xs = kin.cylinders.filter((c) => c.bankIndex === 0).map((c) => c.axialXMm * s);
      const xBlockRear = dims.layout.xBlockRearMm * s;
      const xBlockFront = dims.layout.xBlockFrontMm * s;
      const blockLen = xBlockFront - xBlockRear;
      const blockMidX = (xBlockRear + xBlockFront) * 0.5;
      const vPlenumLen = Math.min(blockLen * 0.78, Math.max(rBore * 1.8, Math.max(...b0Xs) - Math.min(...b0Xs) + rBore * 1.05));
      const rThrottle = (dims.layout.throttleBoreDiaMm * 0.5) * s;
      const vTbX = Math.min(blockMidX + vPlenumLen * 0.5 + rThrottle * 0.55, xBlockFront - rThrottle * 0.15);
      expect(vTbX + rThrottle * 0.6).toBeLessThan(dims.layout.xAccessoryBeltPlaneMm * s);
      expect(vTbX).toBeLessThan(dims.layout.xTimingRearPlaneMm * s);
    }
  });

  it('keeps 2JZ-GTE side plenum throttle body strictly behind timing and front accessory belt planes', () => {
    const jz = PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_6_2jz');
    expect(jz).toBeDefined();
    if (!jz) return;

    const s = PISTON_MM_TO_SCENE;
    const kin = computePistonKinematics(jz.params);
    const dims = computePistonPartDimensions(jz.params);
    const rBore = (jz.params.boreMm * 0.5) * s;
    const b0Xs = kin.cylinders.filter((c) => c.bankIndex === 0).map((c) => c.axialXMm * s);
    const xBlockRear = dims.layout.xBlockRearMm * s;
    const xBlockFront = dims.layout.xBlockFrontMm * s;
    const pLen2jz = Math.min(
      (xBlockFront - xBlockRear) * 0.78,
      Math.max(rBore * 1.8, Math.max(...b0Xs) - Math.min(...b0Xs) + rBore * 1.05)
    );
    const midX = (Math.min(...b0Xs) + Math.max(...b0Xs)) * 0.5;
    const rThrottle = (dims.layout.throttleBoreDiaMm * 0.5) * s;
    const tb2jzX = Math.min(midX + pLen2jz * 0.5 + rThrottle * 0.45, xBlockFront - rThrottle * 0.22);
    const xTimingRear = dims.layout.xTimingRearPlaneMm * s;
    const xBelt = dims.layout.xAccessoryBeltPlaneMm * s;

    expect(tb2jzX).toBeLessThan(xBlockFront);
    expect(tb2jzX).toBeLessThan(xTimingRear);
    expect(xTimingRear).toBeLessThan(xBelt);
    expect(jz.params.boostBar).toBeGreaterThan(0.5);
  });

  it('forwards spring geometry and float/coil-bind status through camCoupling into Piston Engine dimensions', () => {
    const jzCam = CAMSHAFT_PRESETS.find((p) => p.id === 'inline_6_2jz_gte') ?? CAMSHAFT_PRESETS[0];
    const tunedCam = {
      ...jzCam.params,
      springInstalledHeightMm: 44,
      springSolidHeightMm: 35,
      springWireDiameterMm: 4.1,
      springMeanCoilDiaMm: 22.5,
      springActiveCoils: 6.5,
      intakeCamLiftMm: 11.2,
    };
    const syncedPiston = buildPistonParamsFromCamParams(tunedCam, DEFAULT_PISTON_ENGINE_PARAMS);
    const dims = computePistonPartDimensions(syncedPiston);

    expect(syncedPiston.camCoupling?.springInstalledHeightMm).toBeCloseTo(44, 1);
    expect(syncedPiston.camCoupling?.springSolidHeightMm).toBeCloseTo(35, 1);
    expect(syncedPiston.camCoupling?.springWireDiameterMm).toBeGreaterThan(3);
    expect(syncedPiston.camCoupling?.springActiveCoils).toBeCloseTo(6.5, 2);
    expect(syncedPiston.camCoupling?.predictedValveFloatRpm).toBeGreaterThan(3000);
    expect(syncedPiston.camCoupling?.hasCoilBindDanger).toBe(true);
    expect(dims.springInstalledHeightMm).toBeCloseTo(44, 1);
    expect(dims.springActiveCoils).toBeCloseTo(6.5, 2);
  });

  it('keeps Boxer FEAD low-deck pulleys compact above crankcase with clear belt wrap and pulley gaps', () => {
    const boxerPreset = PISTON_ENGINE_PRESETS.find((p) => p.id === 'boxer_6_4000');
    expect(boxerPreset).toBeDefined();
    if (!boxerPreset) return;

    const s = PISTON_MM_TO_SCENE;
    const boxerCfgs = [
      boxerPreset.params,
      { ...boxerPreset.params, cylinderCount: 4, boreMm: 92.0, strokeMm: 75.0 },
      { ...boxerPreset.params, cylinderCount: 12, boreMm: 115.0, strokeMm: 86.0 },
    ];

    for (const cfg of boxerCfgs) {
      const dims = computePistonPartDimensions(cfg);
      expect(dims.layout.feadArchitecture).toBe('boxer_high_deck');
      const fead = computeBoxerFeadLayout(dims, cfg.boreMm);
      expect(fead.nodes.length).toBe(5);
      expect(fead.maxTopYMm / (cfg.boreMm * 0.5)).toBeLessThan(3.4);
      expect(fead.minPulleyGapMm).toBeGreaterThanOrEqual(8);
      expect(fead.maxBeltCosT).toBeLessThan(0.9);
      expect(verifyPiston3DAssemblyClearances(cfg).allClear).toBe(true);
    }

    const gt3Dims = computePistonPartDimensions(boxerPreset.params);
    const gt3Fead = computeBoxerFeadLayout(gt3Dims, boxerPreset.params.boreMm);
    expect(gt3Fead.maxTopYMm * s).toBeLessThan(0.45);
  });

  it('enforces exact radial master-rod and articulated link-rod kinematics without twist or skirt overlap', () => {
    const radialPreset = PISTON_ENGINE_PRESETS.find((p) => p.id === 'radial_7_air');
    expect(radialPreset).toBeDefined();
    if (!radialPreset) return;

    const pistonSrc = readFileSync(
      resolve(process.cwd(), 'src/three/geometry/PistonEngineModel.tsx'),
      'utf-8'
    );
    expect(pistonSrc).toContain('createRadialMasterRodGeometry');
    expect(pistonSrc).toContain('createRadialLinkRodGeometry');
    expect(pistonSrc).not.toContain('tmpQuat.setFromUnitVectors(upVec, tmpDir)');

    const configs = [
      { ...radialPreset.params, cylinderCount: 3, boreMm: 120, strokeMm: 120, conRodLengthMm: 250 },
      { ...radialPreset.params, cylinderCount: 5, boreMm: 130, strokeMm: 125, conRodLengthMm: 260 },
      radialPreset.params,
      { ...radialPreset.params, cylinderCount: 9, conRodLengthMm: 275 },
    ];

    for (const cfg of configs) {
      const env = computeRadialMasterLinkEnvelope(cfg);
      expect(env.maxRodLengthErrMm).toBeLessThan(1e-6);
      expect(env.maxWristDistMm).toBeLessThanOrEqual(
        cfg.strokeMm * 0.5 + cfg.conRodLengthMm + 1e-6
      );
      expect(env.minAdjPistonSkirtGapMm).toBeGreaterThan(4);
      expect(env.knucklePitchMm).toBeGreaterThan(30);
      const report = verifyPiston3DAssemblyClearances(cfg);
      expect(report.allClear, `Radial ${cfg.cylinderCount}-cyl clearance`).toBe(true);

      const sampleAt90 = computeRadialMasterLinkKinematics(cfg, Math.PI * 0.5);
      expect(sampleAt90.cylinders[0].isMasterRod).toBe(true);
      expect(sampleAt90.cylinders.slice(1).every((c) => !c.isMasterRod)).toBe(true);
    }
  });
});
