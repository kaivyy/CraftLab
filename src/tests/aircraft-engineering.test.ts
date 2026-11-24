import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  classify2JzPart,
  classifyGenericSpinPart,
  computeAtlasKinMatrix,
  detectEngineRigMode,
  isInline4HousingShell,
  isVTwinHousingShell,
  type Inline4AtlasRig,
  type Inline62JzRig,
} from '@/three/geometry/engineKinematicsRig';
import {
  createDefaultF22AircraftState,
  createExampleProjectFromTemplate,
  EXAMPLE_PROJECT_TEMPLATES,
} from '@/core/project/project-manager/defaults';
import { computeWeightAndBalance } from '@/modules/aircraft/weight-balance';
import { computeAircraftAerodynamics } from '@/modules/aircraft/aerodynamics';
import { comparePropulsionSystems } from '@/modules/aircraft/propulsion';
import { analyzeElectricalSystem } from '@/modules/aircraft/electrical';
import { computePreliminarySparAnalysis } from '@/modules/aircraft/structures';
import { evaluateAircraftDesignHealth } from '@/core/engineering/validation/designHealth';
import {
  computeJetEngineCycleAndGeometry,
  computeJetEngineOperatingPoint,
  DEFAULT_JET_ENGINE_PARAMS,
  evaluateJetEngineHealth,
  throttlePctToSpoolFraction,
} from '@/modules/jet-engine/parametricEngine';
import {
  computeTurbofanOperatingPoint,
  evaluateTurbofanHealth,
  TURBOFAN_PRESETS,
} from '@/modules/jet-engine/turbofanEngine';
import {
  computePistonEngineOperatingPoint,
  computePistonKinematics,
  computePistonPartDimensions,
  computePistonTargetSpool,
  evaluatePistonEngineHealth,
  PISTON_ENGINE_PRESETS,
  PISTON_REAL_CAD_ASSETS,
} from '@/modules/piston-engine/pistonEngine';
import {
  computeElectricMotorOperatingPoint,
  computeElectricMotorTargetSpool,
  ELECTRIC_MOTOR_PRESETS,
  evaluateElectricMotorHealth,
  MOTOR_REAL_CAD_ASSETS,
} from '@/modules/electric-motor/electricMotor';
import { MICROJET_PRESETS } from '@/data/microJetKnowledgeBase';
import {
  generateCadQueryScript,
  generateCalculixRotorDeck,
  generateStandaloneSpecJson,
} from '@/modules/jet-engine/cadAndFeaExport';
import { DEFAULT_MATERIALS } from '@/core/materials/database';

describe('Aircraft Engineering Modules', () => {
  it('calculates Weight & Balance, total mass, CG coordinates, and fuel-burn CG scenarios', () => {
    const state = createDefaultF22AircraftState();
    const wb = computeWeightAndBalance(state);
    expect(wb.totalMassKg).toBeGreaterThan(6);
    expect(wb.cgMm.x).toBeGreaterThan(800);
    expect(Math.abs(wb.lateralOffsetMm)).toBeLessThan(1);
    expect(wb.fuelScenarios).toHaveLength(5);
    expect(wb.fuelScenarios[0].totalMassGrams).toBeGreaterThan(wb.fuelScenarios[4].totalMassGrams);
  });

  it('recomputes aerodynamics automatically when wingspan changes', () => {
    const state = createDefaultF22AircraftState();
    const wb = computeWeightAndBalance(state);
    const aero1 = computeAircraftAerodynamics(state, wb.totalMassKg);
    const wider = {
      ...state,
      geometry: { ...state.geometry, wingspanMm: 1850 },
    };
    const aero2 = computeAircraftAerodynamics(wider, wb.totalMassKg);
    expect(aero2.wingAreaM2).toBeGreaterThan(aero1.wingAreaM2);
    expect(aero2.aspectRatio).toBeGreaterThan(aero1.aspectRatio);
    expect(aero2.wingLoadingGDm2).toBeLessThan(aero1.wingLoadingGDm2);
  });

  it('compares twin micro-turbojet vs EDF propulsion specs', () => {
    const state = createDefaultF22AircraftState();
    const wb = computeWeightAndBalance(state);
    const { primary, comparison } = comparePropulsionSystems(state, wb.totalMassKg);
    expect(primary.totalRatedThrustN).toBeCloseTo(90, 4);
    expect(primary.thrustToWeightRatio).toBeGreaterThan(1.0);
    expect(comparison.estimatedElectricalPowerW).toBeGreaterThan(4000);
  });

  it('detects voltage incompatibility faults on electrical buses', () => {
    const state = createDefaultF22AircraftState();
    const clean = analyzeElectricalSystem(state.electricalComponents, state.electricalConnections);
    expect(clean.warnings).toHaveLength(0);

    const faultedConns = state.electricalConnections.map((c, idx) =>
      idx === 2 ? { ...c, busVoltageV: 12.6 } : c
    );
    const faulted = analyzeElectricalSystem(state.electricalComponents, faultedConns);
    expect(faulted.warnings.some((w) => w.severity === 'error')).toBe(true);
  });

  it('computes preliminary Euler-Bernoulli spar bending stress and safety factor', () => {
    const state = createDefaultF22AircraftState();
    const wb = computeWeightAndBalance(state);
    const cfrp = DEFAULT_MATERIALS.find((m) => m.id === 'cfrp_t300_quasi')!;
    const est = computePreliminarySparAnalysis(state, wb.totalMassKg, cfrp);
    expect(est.rootBendingMomentNm).toBeGreaterThan(10);
    expect(est.maxBendingStressMPa).toBeGreaterThan(1);
    expect(est.safetyFactor).toBeGreaterThan(1);
    expect(est.methodologyNotice).toContain('NOT finite element analysis');
  });

  it('validates scientific baseline defaults as 100% optimal and flags out-of-range edits', () => {
    const state = createDefaultF22AircraftState();
    const wb = computeWeightAndBalance(state);
    const aero = computeAircraftAerodynamics(state, wb.totalMassKg);
    const prop = comparePropulsionSystems(state, wb.totalMassKg).primary;
    const elec = analyzeElectricalSystem(state.electricalComponents, state.electricalConnections);
    const cfrp = DEFAULT_MATERIALS.find((m) => m.id === state.structuralLoadCase.materialId)!;
    const struct = computePreliminarySparAnalysis(state, wb.totalMassKg, cfrp);

    const baselineHealth = evaluateAircraftDesignHealth(state, wb, aero, prop, elec, struct);
    expect(baselineHealth.criticalCount).toBe(0);
    expect(baselineHealth.warningCount).toBe(0);
    expect(baselineHealth.overallStatus).toBe('optimal');

    // Break fuselage width below twin propulsion clearance -> must flag critical
    const broken = {
      ...state,
      geometry: { ...state.geometry, fuselageWidthMm: 140 },
    };
    const brokenProp = comparePropulsionSystems(broken, wb.totalMassKg).primary;
    const brokenHealth = evaluateAircraftDesignHealth(broken, wb, aero, brokenProp, elec, struct);
    expect(brokenHealth.criticalCount).toBeGreaterThan(0);
    expect(brokenHealth.overallStatus).toBe('critical');
    expect(brokenHealth.fields.fuselageWidthMm.status).toBe('critical');
  });

  it('validates multi-stage KJ-66 / Zweifel / de Haller jet engine baseline as 100% optimal and flags turbomachinery limit violations', () => {
    expect(DEFAULT_JET_ENGINE_PARAMS.compressorStages).toBe(3);
    expect(DEFAULT_JET_ENGINE_PARAMS.compressorBladeCount).toBe(24);
    expect(DEFAULT_JET_ENGINE_PARAMS.turbineStages).toBe(2);
    expect(DEFAULT_JET_ENGINE_PARAMS.accessoryMode).toBe('fuel_only');
    expect(DEFAULT_JET_ENGINE_PARAMS.fuelInjectorCount).toBe(8);
    expect(DEFAULT_JET_ENGINE_PARAMS.coverThicknessMm).toBe(2);
    expect(DEFAULT_JET_ENGINE_PARAMS.shaftDiameterMm).toBe(12);
    expect(DEFAULT_JET_ENGINE_PARAMS.bearingSpanMm).toBe(115);
    expect(DEFAULT_JET_ENGINE_PARAMS.turbineDiameterMm).toBe(62);
    expect(DEFAULT_JET_ENGINE_PARAMS.bladeChordMm).toBe(14);
    expect(DEFAULT_JET_ENGINE_PARAMS.bladeThicknessMm).toBe(1.8);
    expect(DEFAULT_JET_ENGINE_PARAMS.bladePitchDeg).toBe(38);
    expect(DEFAULT_JET_ENGINE_PARAMS.tipClearanceMm).toBe(0.35);

    const cycle = computeJetEngineCycleAndGeometry(DEFAULT_JET_ENGINE_PARAMS);
    expect(cycle.deHallerRatio).toBeGreaterThanOrEqual(0.72);
    expect(cycle.zweifelCoefficient).toBeGreaterThanOrEqual(0.8);
    expect(cycle.zweifelCoefficient).toBeLessThanOrEqual(1.08);
    expect(cycle.ngvTurbineGcd).toBeLessThanOrEqual(2);
    expect(cycle.totalRotatingBlades).toBe(3 * 24 + 2 * 27);
    expect(cycle.shaftCriticalRpmRatio).toBeGreaterThanOrEqual(1.25);
    expect(cycle.hotTipClearanceMarginMm).toBeGreaterThan(0.1);
    expect(cycle.rotorMassG).toBeGreaterThan(150);
    expect(cycle.rotorMassG).toBeLessThan(1200);
    // ISO 21940-11 Grade G2.5: U_per = (1000 * 2.5 * m_kg) / omega < 1.0 g-mm (fixes 1000x unit bug)
    const omega = (2 * Math.PI * DEFAULT_JET_ENGINE_PARAMS.designRpm) / 60;
    const expectedGmm = (2.5 * cycle.rotorMassG) / omega;
    expect(cycle.isoBalanceMaxUnbalanceGmm).toBeLessThan(1.0);
    expect(Math.abs(cycle.isoBalanceMaxUnbalanceGmm - expectedGmm)).toBeLessThan(0.002);
    expect(cycle.isoShaftFitCode).toContain('ISO 286-2 h5 (0/-8 um)');
    expect(cycle.isoCasingToleranceMm).toBe(0.15);
    expect(cycle.fuelAirRatio).toBeGreaterThan(0.01);
    expect(cycle.fuelAirRatio).toBeLessThan(0.04);
    expect(cycle.exhaustVelocityMs).toBeGreaterThan(300);
    expect(cycle.tsfcGKnS).toBeGreaterThan(15);
    expect(cycle.rotorLumpedCriticalRpm).toBeGreaterThan(10000);
    expect(cycle.combustorResidenceTimeMs).toBeGreaterThanOrEqual(1.8);
    expect(cycle.combustorLdRatio).toBeGreaterThanOrEqual(0.7);
    expect(cycle.combustorLdRatio).toBeLessThanOrEqual(2.0);
    expect(cycle.combustorPressureDropPct).toBeGreaterThanOrEqual(2.5);
    expect(cycle.diffuserVaneAngleDeg).toBeGreaterThan(30);
    expect(cycle.bearingOuterDiaMm).toBe(28);
    expect(cycle.bearingTunnelOdMm).toBe(36);
    expect(cycle.tunnelRadialClearanceMm).toBeGreaterThanOrEqual(3.0);
    expect(cycle.outerAnnulusGapMm).toBeGreaterThanOrEqual(4.0);
    expect(cycle.axialBearingMarginMm).toBeGreaterThanOrEqual(1.5);
    expect(cycle.bearingFrictionPowerW).toBeGreaterThan(50);
    expect(cycle.mechanicalEfficiencyPct).toBeGreaterThan(95);
    expect(cycle.stations).toHaveLength(7);

    // 1:1 axial & radial geometric ordering (Aditya200247 + CORE assembly.py)
    const l = cycle.layout;
    expect(l.xIntakeStartMm).toBe(0);
    expect(l.xIntakeEndMm).toBeGreaterThan(0);
    expect(l.compStageXMm).toHaveLength(DEFAULT_JET_ENGINE_PARAMS.compressorStages);
    for (let i = 1; i < l.compStageXMm.length; i++) {
      expect(l.compStageXMm[i]).toBeGreaterThan(l.compStageXMm[i - 1]);
    }
    expect(l.xCompEndMm).toBeLessThan(l.xDiffuserMm);
    expect(l.xDiffuserMm).toBeLessThan(l.xCombStartMm);
    expect(l.xCombStartMm).toBeLessThan(l.xCombEndMm);
    expect(l.xCombEndMm).toBeLessThan(l.xNgvMm);
    expect(l.xNgvMm).toBeLessThan(l.turbStageXMm[0]);
    expect(l.xTurbEndMm).toBeLessThan(l.xNozzleStartMm);
    expect(l.xNozzleEndMm).toBe(DEFAULT_JET_ENGINE_PARAMS.engineLengthMm);
    expect(l.xCompEndMm).toBeLessThan(l.xFrontBearingMm);
    expect(l.xFrontBearingMm).toBeLessThan(l.xRearBearingMm);
    expect(l.xRearBearingMm).toBeLessThan(l.xTurbStartMm);
    expect(DEFAULT_JET_ENGINE_PARAMS.shaftDiameterMm).toBeLessThan(l.bearingOuterDiaMm);
    expect(l.bearingOuterDiaMm).toBeLessThan(l.bearingTunnelOdMm);
    expect(l.bearingTunnelOdMm).toBeLessThan(l.innerLinerIdMm);
    expect(l.innerLinerIdMm).toBeLessThan(l.outerLinerOdMm);
    expect(l.outerLinerOdMm).toBeLessThan(l.casingIdMm);
    expect(l.casingIdMm).toBeLessThan(DEFAULT_JET_ENGINE_PARAMS.outerDiameterMm);

    // Verify all standalone presets & CAD/FEA exporters produce valid output
    expect(MICROJET_PRESETS).toHaveLength(4);
    for (const preset of MICROJET_PRESETS) {
      const c = computeJetEngineCycleAndGeometry(preset.params);
      expect(Number.isFinite(c.estimatedThrustN)).toBe(true);
      expect(c.estimatedThrustN).toBeGreaterThan(20);
      expect(c.tunnelRadialClearanceMm).toBeGreaterThanOrEqual(3.0);
      expect(c.outerAnnulusGapMm).toBeGreaterThanOrEqual(4.0);
      expect(c.axialBearingMarginMm).toBeGreaterThan(0);
    }
    const cqScript = generateCadQueryScript(DEFAULT_JET_ENGINE_PARAMS, cycle);
    expect(cqScript).toContain('import cadquery as cq');
    expect(cqScript).toContain('craftlab_microjet.step');
    expect(cqScript).toContain('bearing_tunnel');
    expect(cqScript).toContain('support_struts');
    expect(cqScript).toContain('X_FRONT_BRG');
    expect(cqScript).toContain('X_REAR_BRG');
    expect(cqScript).toContain('D_INNER_LINER');
    expect(cqScript).toContain('D_OUTER_LINER');

    const axialOverlapHealth = evaluateJetEngineHealth({
      ...DEFAULT_JET_ENGINE_PARAMS,
      shaftDiameterMm: 18,
      bearingSpanMm: 135,
    });
    expect(axialOverlapHealth.systemChecks.find((c) => c.key === 'eng_bearing_axial_fit')?.status).toBe('critical');
    expect(
      axialOverlapHealth.coupledRecommendations.some((r) => r.id === 'eng_bearing_axial_overlap')
    ).toBe(true);
    const ccxDeck = generateCalculixRotorDeck(DEFAULT_JET_ENGINE_PARAMS, cycle);
    expect(ccxDeck).toContain('*DLOAD');
    expect(ccxDeck).toContain('CENTRIF');
    const specJson = JSON.parse(
      generateStandaloneSpecJson(DEFAULT_JET_ENGINE_PARAMS, cycle, evaluateJetEngineHealth(DEFAULT_JET_ENGINE_PARAMS))
    );
    expect(specJson.schema).toBe('craftlab-microjet-standalone-v2');
    expect(specJson.referenceDatabase.alloys.length).toBeGreaterThanOrEqual(8);

    // Sync checks: choked Station 8 pressure > ambient 101.325 kPa, tipMachNumber tracks RPM, and shaft whirl recommendation restores >= 1.25x
    const chokedCycle = computeJetEngineCycleAndGeometry({
      ...DEFAULT_JET_ENGINE_PARAMS,
      designRpm: 130000,
    });
    expect(chokedCycle.nozzleChoked).toBe(true);
    expect(chokedCycle.stations[6].pressureKPa).toBeGreaterThan(101.325);

    const lowRpmCycle = computeJetEngineCycleAndGeometry({
      ...DEFAULT_JET_ENGINE_PARAMS,
      designRpm: 80000,
    });
    expect(lowRpmCycle.tipMachNumber).toBeLessThan(cycle.tipMachNumber * 0.72);

    // Off-design live operating-point solver (Saravanamuttoo Ch. 8 / CORE)
    const opStandstill = computeJetEngineOperatingPoint(DEFAULT_JET_ENGINE_PARAMS, 0);
    expect(opStandstill.estimatedThrustN).toBe(0);
    expect(opStandstill.overallPressureRatio).toBe(1.0);
    expect(opStandstill.airMassFlowKgS).toBe(0);
    expect(opStandstill.fuelFlowMlMin).toBe(0);
    expect(opStandstill.tipSpeedMs).toBe(0);

    const op35 = computeJetEngineOperatingPoint(DEFAULT_JET_ENGINE_PARAMS, 0.35);
    const op65 = computeJetEngineOperatingPoint(DEFAULT_JET_ENGINE_PARAMS, 0.65);
    const op100 = computeJetEngineOperatingPoint(DEFAULT_JET_ENGINE_PARAMS, 1.0);
    expect(op100.estimatedThrustN).toBeCloseTo(cycle.estimatedThrustN, 5);
    expect(op100.overallPressureRatio).toBeCloseTo(cycle.overallPressureRatio, 5);
    expect(op100.deHallerRatio).toBeCloseTo(cycle.deHallerRatio, 5);
    expect(op100.zweifelCoefficient).toBeCloseTo(cycle.zweifelCoefficient, 5);
    expect(op35.estimatedThrustN).toBeLessThan(op65.estimatedThrustN);
    expect(op65.estimatedThrustN).toBeLessThan(op100.estimatedThrustN);
    expect(op35.overallPressureRatio).toBeLessThan(op65.overallPressureRatio);
    expect(op65.overallPressureRatio).toBeLessThan(op100.overallPressureRatio);
    expect(op35.bearingFrictionPowerW).toBeLessThan(op65.bearingFrictionPowerW);
    expect(op65.bearingFrictionPowerW).toBeLessThan(op100.bearingFrictionPowerW);
    expect((op65.overallPressureRatio - 1) / (op100.overallPressureRatio - 1)).toBeLessThan(0.65);

    // Physics-derived self-sustaining idle RPM & ECU throttle mapping
    expect(cycle.selfSustainingIdleRpm).toBeGreaterThanOrEqual(30000);
    expect(cycle.selfSustainingIdleRpm).toBeLessThanOrEqual(45000);
    expect(cycle.idleSpoolFraction).toBeGreaterThanOrEqual(0.26);
    expect(cycle.idleSpoolFraction).toBeLessThanOrEqual(0.38);
    const spoolAt15Pct = throttlePctToSpoolFraction(15, cycle.idleSpoolFraction);
    const rpmAt15Pct = DEFAULT_JET_ENGINE_PARAMS.designRpm * spoolAt15Pct;
    expect(rpmAt15Pct).toBeGreaterThan(42000);
    expect(rpmAt15Pct).toBeLessThan(60000);

    const thickShaftIdle = computeJetEngineCycleAndGeometry({
      ...DEFAULT_JET_ENGINE_PARAMS,
      shaftDiameterMm: 20,
    }).selfSustainingIdleRpm;
    expect(thickShaftIdle).toBeGreaterThan(cycle.selfSustainingIdleRpm);

    const singleStageIdle = computeJetEngineCycleAndGeometry({
      ...DEFAULT_JET_ENGINE_PARAMS,
      compressorStages: 1,
    }).selfSustainingIdleRpm;
    expect(singleStageIdle).toBeGreaterThan(cycle.selfSustainingIdleRpm);

    const stiffFail = evaluateJetEngineHealth({
      ...DEFAULT_JET_ENGINE_PARAMS,
      shaftDiameterMm: 10,
      bearingSpanMm: 125,
    });
    const diaRec = stiffFail.coupledRecommendations.find((r) => r.id === 'eng_shaft_whirl_dia');
    expect(diaRec).toBeDefined();
    if (diaRec) {
      const fixed = computeJetEngineCycleAndGeometry({
        ...DEFAULT_JET_ENGINE_PARAMS,
        shaftDiameterMm: diaRec.suggestedValue,
        bearingSpanMm: 125,
      });
      expect(fixed.shaftCriticalRpmRatio).toBeGreaterThanOrEqual(1.25);
    }

    // Dynamic ISO 286-2 & ISO 2768-1 lookup verification across diameter ranges
    expect(computeJetEngineCycleAndGeometry({ ...DEFAULT_JET_ENGINE_PARAMS, shaftDiameterMm: 6 }).isoShaftFitCode).toContain('0/-5 um');
    expect(computeJetEngineCycleAndGeometry({ ...DEFAULT_JET_ENGINE_PARAMS, shaftDiameterMm: 10 }).isoShaftFitCode).toContain('0/-6 um');
    expect(computeJetEngineCycleAndGeometry({ ...DEFAULT_JET_ENGINE_PARAMS, shaftDiameterMm: 20 }).isoShaftFitCode).toContain('0/-9 um');
    expect(computeJetEngineCycleAndGeometry({ ...DEFAULT_JET_ENGINE_PARAMS, outerDiameterMm: 150 }).isoCasingToleranceMm).toBe(0.2);

    expect(cycle.inducerRelMach).toBeLessThan(0.9);
    expect(cycle.impellerTipSpeedMs).toBeLessThanOrEqual(520);
    expect(cycle.turbineTipSpeedMs).toBeLessThanOrEqual(450);
    expect(cycle.turbineAn2).toBeLessThan(6e7);
    expect(cycle.impellerBurstMargin).toBeGreaterThanOrEqual(1.5);
    expect(cycle.kj66Benchmark.rpm).toBe(117000);
    expect(cycle.compressorExitTempK).toBeGreaterThan(288.15);
    expect(cycle.egtCelsius).toBeGreaterThan(400);

    const overSpeedHealth = evaluateJetEngineHealth({
      ...DEFAULT_JET_ENGINE_PARAMS,
      designRpm: 165000,
    });
    const impellerCheck = overSpeedHealth.systemChecks.find(
      (c) => c.key === 'eng_impeller_tip_speed'
    );
    expect(impellerCheck?.status).not.toBe('optimal');

    const baselineHealth = evaluateJetEngineHealth(DEFAULT_JET_ENGINE_PARAMS);
    expect(baselineHealth.criticalCount).toBe(0);
    expect(baselineHealth.warningCount).toBe(0);
    expect(baselineHealth.overallStatus).toBe('optimal');
    expect(baselineHealth.coupledRecommendations).toHaveLength(0);

    // Thin shaft + long bearing span -> critical whirl violation & coupled shaft recommendation
    const whirlEngine = evaluateJetEngineHealth({
      ...DEFAULT_JET_ENGINE_PARAMS,
      shaftDiameterMm: 6,
      bearingSpanMm: 240,
    });
    expect(whirlEngine.overallStatus).toBe('critical');
    expect(whirlEngine.systemChecks.find((c) => c.key === 'eng_shaft_whirl')?.status).toBe('critical');
    expect(
      whirlEngine.coupledRecommendations.some((s) => s.targetKey === 'shaftDiameterMm')
    ).toBe(true);

    // Too few turbine blades -> Zweifel overload critical; too few compressor blades -> de Haller stall critical; gcd(23, 12)=1 vs explicit resonance test
    const badEngine = evaluateJetEngineHealth({
      ...DEFAULT_JET_ENGINE_PARAMS,
      compressorBladeCount: 6,
      turbineNgvCount: 18,
      turbineBladeCount: 12,
      hubTipRatio: 0.22,
      designRpm: 170000,
    });
    expect(badEngine.overallStatus).toBe('critical');
    expect(badEngine.criticalCount).toBeGreaterThanOrEqual(3);
    expect(badEngine.fields.hubTipRatio.status).toBe('critical');
    expect(badEngine.systemChecks.find((c) => c.key === 'eng_de_haller')?.status).toBe('critical');
    expect(badEngine.systemChecks.find((c) => c.key === 'eng_zweifel')?.status).toBe('critical');
    expect(badEngine.systemChecks.find((c) => c.key === 'eng_resonance')?.status).toBe('critical');
  });

  it('computes journal-backed coupled recommendations when blades, stages, fuel injectors, or wingspan are changed', () => {
    // 1. Micro-jet compressor blades reduced to 10 -> coupled suggestions with Lieblein / Saravanamuttoo refs
    const engine10 = evaluateJetEngineHealth({
      ...DEFAULT_JET_ENGINE_PARAMS,
      compressorBladeCount: 10,
    });
    expect(engine10.coupledRecommendations.length).toBeGreaterThanOrEqual(2);
    const hubSug = engine10.coupledRecommendations.find((s) => s.targetKey === 'hubTipRatio');
    const stageSug = engine10.coupledRecommendations.find((s) => s.targetKey === 'compressorStages');
    expect(hubSug?.suggestedValue).toBeGreaterThanOrEqual(0.48);
    expect(hubSug?.journalReference).toContain('Lieblein');
    expect(stageSug?.suggestedValue).toBe(1);
    expect(stageSug?.journalReference).toContain('Saravanamuttoo');

    // Fuel injector customization out of range -> Lefebvre & Ballal recommendation
    const fuelOut = evaluateJetEngineHealth({
      ...DEFAULT_JET_ENGINE_PARAMS,
      fuelInjectorCount: 4,
    });
    expect(
      fuelOut.coupledRecommendations.some((s) => s.journalReference.includes('Lefebvre'))
    ).toBe(true);

    // 2. Aircraft wingspan set to 1500 mm -> coupled Raymer / Polhamus suggestions for sweep, length, and tail
    const state = createDefaultF22AircraftState();
    const widerState = {
      ...state,
      geometry: { ...state.geometry, wingspanMm: 1500 },
    };
    const wb = computeWeightAndBalance(widerState);
    const aero = computeAircraftAerodynamics(widerState, wb.totalMassKg);
    const prop = comparePropulsionSystems(widerState, wb.totalMassKg).primary;
    const elec = analyzeElectricalSystem(widerState.electricalComponents, widerState.electricalConnections);
    const cfrp = DEFAULT_MATERIALS.find((m) => m.id === widerState.structuralLoadCase.materialId)!;
    const struct = computePreliminarySparAnalysis(widerState, wb.totalMassKg, cfrp);

    const widerHealth = evaluateAircraftDesignHealth(widerState, wb, aero, prop, elec, struct);
    expect(widerHealth.coupledRecommendations.length).toBeGreaterThanOrEqual(4);
    expect(widerHealth.coupledRecommendations.find((s) => s.targetKey === 'wingSweepDeg')?.suggestedValue).toBe(43);
    expect(widerHealth.coupledRecommendations.find((s) => s.targetKey === 'overallLengthMm')?.suggestedValue).toBe(2030);
    expect(widerHealth.coupledRecommendations.find((s) => s.targetKey === 'hStabSpanMm')?.suggestedValue).toBe(810);
    expect(widerHealth.coupledRecommendations.find((s) => s.targetKey === 'vStabHeightMm')?.suggestedValue).toBe(265);
    expect(widerHealth.coupledRecommendations.find((s) => s.targetKey === 'wingSweepDeg')?.journalReference).toContain('Raymer');
  });

  it('models dual-spool GE F110-GE-129 and F-22 P&W F119-PW-100 turbofans accurately against published SLS & supercruise specs', () => {
    const f110 = TURBOFAN_PRESETS.find((p) => p.id === 'f110_ge_129')!.params;
    const f119 = TURBOFAN_PRESETS.find((p) => p.id === 'f119_pw_100')!.params;

    const f110Idle = computeTurbofanOperatingPoint(f110, 0);
    const f110Dry50 = computeTurbofanOperatingPoint(f110, 50);
    const f110Mil = computeTurbofanOperatingPoint(f110, 80);
    const f110Wet = computeTurbofanOperatingPoint(f110, 100);
    expect(f110Idle.n2Pct).toBeGreaterThan(f110Idle.n1Pct);
    expect(f110Idle.netThrustKn).toBeLessThan(f110Dry50.netThrustKn);
    expect(f110Dry50.netThrustKn).toBeLessThan(f110Mil.netThrustKn);
    expect(f110Mil.netThrustKn).toBeLessThan(f110Wet.netThrustKn);
    expect(f110Mil.netThrustKn).toBeGreaterThanOrEqual(68);
    expect(f110Mil.netThrustKn).toBeLessThanOrEqual(86);
    expect(f110Wet.netThrustKn).toBeGreaterThanOrEqual(118);
    expect(f110Wet.netThrustKn).toBeLessThanOrEqual(145);
    expect(f110Wet.afterburnerActive).toBe(true);
    expect(evaluateTurbofanHealth(f110).overallStatus).toBe('optimal');

    const f119Mil = computeTurbofanOperatingPoint(f119, 80);
    const f119Wet = computeTurbofanOperatingPoint(f119, 100);
    expect(f119Mil.netThrustKn).toBeGreaterThanOrEqual(102);
    expect(f119Mil.netThrustKn).toBeLessThanOrEqual(130);
    expect(f119Wet.netThrustKn).toBeGreaterThanOrEqual(140);
    expect(f119Wet.netThrustKn).toBeLessThanOrEqual(172);
    expect(evaluateTurbofanHealth(f119).overallStatus).toBe('optimal');

    // F-22 supercruise at 12,000 m, Mach 1.6 in 80% Military Dry
    const f119Supercruise = computeTurbofanOperatingPoint({ ...f119, altitudeM: 12000, flightMach: 1.6 }, 80);
    expect(f119Supercruise.afterburnerActive).toBe(false);
    expect(f119Supercruise.netThrustKn).toBeGreaterThan(25);
  });

  it('models isolated Piston ICE (1-Cyl, I2, I4, 2JZ I6, V2-V12 DOHC/SOHC/OHV, Boxer, Radial) & Electric Motors accurately', () => {
    expect(PISTON_ENGINE_PRESETS).toHaveLength(16);
    for (const preset of PISTON_ENGINE_PRESETS) {
      const kin = computePistonKinematics(preset.params);
      expect(kin.cylinders).toHaveLength(preset.params.cylinderCount);
      const full = computePistonEngineOperatingPoint(preset.params, 100);
      expect(full.displacementCc).toBeGreaterThan(200);
      expect(full.brakePowerHp).toBeGreaterThan(30);
      expect(full.brakeTorqueNm).toBeGreaterThan(20);
      expect(full.meanPistonSpeedMs).toBeLessThanOrEqual(25.5);
      expect(evaluatePistonEngineHealth(preset.params).criticalCount).toBe(0);
    }

    const jz = PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_6_2jz')!.params;
    const jzFull = computePistonEngineOperatingPoint(jz, 100);
    expect(jzFull.displacementCc).toBeGreaterThan(2950);
    expect(jzFull.displacementCc).toBeLessThan(3050);
    expect(PISTON_REAL_CAD_ASSETS.v12_6500?.glbUrl).toBe('/models/engines/v12-supercar.glb');
    expect(PISTON_REAL_CAD_ASSETS.inline_6_2jz?.glbUrl).toBe('/models/engines/inline6-2jz-gte-full.glb');
    expect(PISTON_REAL_CAD_ASSETS.inline_6_3000?.glbUrl).toBe('/models/engines/inline6-2jz.glb');
    expect(PISTON_REAL_CAD_ASSETS.inline_4_2000?.glbUrl).toBe('/models/engines/inline4-atlas.glb');
    expect(PISTON_REAL_CAD_ASSETS.v8_5000?.glbUrl).toBe('/models/engines/v8-animated.glb');
    expect(PISTON_REAL_CAD_ASSETS.radial_7_air?.glbUrl).toBe('/models/engines/radial-7cyl.glb');
    expect(MOTOR_REAL_CAD_ASSETS.ev_pmsm_200kw?.glbUrl).toBe('/models/engines/ev-tesla-motor.glb');
    expect(MOTOR_REAL_CAD_ASSETS.rc_outrunner_5065?.glbUrl).toBe('/models/engines/bldc-outrunner.glb');

    const v8 = PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_5000')!.params;
    const v8Idle = computePistonEngineOperatingPoint(v8, 0);
    const v8Full = computePistonEngineOperatingPoint(v8, 100);
    expect(v8Full.liveRpm).toBe(7500);
    expect(v8Full.brakePowerHp).toBeGreaterThan(v8Idle.brakePowerHp);
    expect(v8Full.displacementL).toBeGreaterThan(4.8);
    expect(v8Full.displacementL).toBeLessThan(5.1);

    const v12 = PISTON_ENGINE_PRESETS.find((p) => p.id === 'v12_6500')!.params;
    const v12Full = computePistonEngineOperatingPoint(v12, 100);
    expect(v12Full.brakePowerHp).toBeGreaterThan(600);

    expect(ELECTRIC_MOTOR_PRESETS).toHaveLength(4);
    for (const preset of ELECTRIC_MOTOR_PRESETS) {
      const out = computeElectricMotorOperatingPoint(preset.params, 100);
      expect(out.ktNmPerA).toBeCloseTo(30 / (Math.PI * preset.params.kvRpmPerVolt), 5);
      expect(out.efficiencyPct).toBeGreaterThan(80);
      expect(out.efficiencyPct).toBeLessThan(99);
      expect(out.shaftPowerKw).toBeGreaterThan(0.5);
      expect(evaluateElectricMotorHealth(preset.params).overallStatus).toBe('optimal');
    }
  });

  it('provides 1-click Scientific Example Templates routing Piston ICE and Electric Motors to separate studios', () => {
    expect(EXAMPLE_PROJECT_TEMPLATES.length).toBeGreaterThanOrEqual(24);

    const sources = new Set(EXAMPLE_PROJECT_TEMPLATES.map((t) => t.modelSource));
    expect(sources.has('real_f22')).toBe(true);
    expect(sources.has('parametric_cad')).toBe(true);
    expect(sources.has('f110_turbofan')).toBe(true);
    expect(sources.has('simple_microjet')).toBe(true);
    expect(sources.has('piston_ice')).toBe(true);
    expect(sources.has('electric_motor')).toBe(true);

    const twoJz = EXAMPLE_PROJECT_TEMPLATES.find((t) => t.id === 'example_ice_inline_6_2jz');
    expect(twoJz?.targetRoute).toBe('piston_studio');
    expect(twoJz?.hasRealCadGlb).toBe(true);

    const emBldc = EXAMPLE_PROJECT_TEMPLATES.find((t) => t.id === 'example_em_rc_outrunner_5065');
    expect(emBldc?.targetRoute).toBe('motor_studio');
    expect(emBldc?.hasRealCadGlb).toBe(true);

    const requiredIds = [
      'example_f22_raptor',
      'example_tf_f110_ge_129',
      'example_tf_f119_pw_100',
      'example_ice_single_250',
      'example_ice_inline_2_650',
      'example_ice_inline_4_2000',
      'example_ice_inline_6_2jz',
      'example_ice_inline_6_3000',
      'example_ice_v2_1000',
      'example_ice_v6_3500',
      'example_ice_v6_sohc_3500',
      'example_ice_v8_5000',
      'example_ice_v8_sohc_5000',
      'example_ice_v8_sohc_4600',
      'example_ice_v8_ohv_6200',
      'example_ice_v10_5200',
      'example_ice_v12_6500',
      'example_ice_boxer_6_4000',
      'example_ice_radial_7_air',
      'example_em_ev_pmsm_200kw',
      'example_em_rc_outrunner_5065',
      'example_em_axial_flux_150kw',
    ];
    for (const id of requiredIds) {
      const rec = createExampleProjectFromTemplate(id);
      expect(rec.isExample).toBe(true);
      expect(rec.aircraftData).toBeDefined();
    }
  });

  it('validates extracted V-belt, pulley meter-scale rig JSONs and GLB rig detection across all 15 engines', () => {
    const i4Raw = readFileSync(
      resolve(process.cwd(), 'public/models/engines/inline4-atlas-rig.json')
    )
      .subarray(0, 200000)
      .toString('utf-8');
    const i4Rig = JSON.parse(i4Raw) as Inline4AtlasRig;
    expect(Object.keys(i4Rig.palette).length).toBeGreaterThanOrEqual(35);
    expect(Object.keys(i4Rig.parts).length).toBeGreaterThanOrEqual(223);
    expect(i4Rig.parts.piston_1?.kin).toEqual({ t: 'piston', cyl: 0 });
    expect(i4Rig.parts.pk_ring_1_1?.kin).toEqual({ t: 'piston', cyl: 0 });
    expect(isInline4HousingShell('block')).toBe(true);
    expect(isInline4HousingShell('head')).toBe(true);
    expect(isInline4HousingShell('intake_manifold')).toBe(false);
    expect(isInline4HousingShell('exhaust_manifold')).toBe(false);

    for (const [partName, spec] of Object.entries(i4Rig.parts)) {
      if (spec.kin?.t === 'spin') {
        expect(Math.abs(spec.kin.axis[0]), `${partName} axis[0] in meters`).toBeLessThan(1);
        expect(Math.abs(spec.kin.axis[1]), `${partName} axis[1] in meters`).toBeLessThan(1);
      }
    }

    const identityMat = new THREE.Matrix4();
    const outMat = new THREE.Matrix4().makeTranslation(9, 9, 9);
    computeAtlasKinMatrix(i4Rig.kin, { t: 'belt' }, 137, outMat);
    expect(outMat.equals(identityMat)).toBe(true);
    outMat.makeTranslation(9, 9, 9);
    computeAtlasKinMatrix(i4Rig.kin, { t: 'chain' }, 211, outMat);
    expect(outMat.equals(identityMat)).toBe(true);

    const jzRaw = readFileSync(
      resolve(process.cwd(), 'public/models/engines/inline6-2jz-rig.json')
    )
      .subarray(0, 200000)
      .toString('utf-8');
    const jzRig = JSON.parse(jzRaw) as Inline62JzRig;
    expect(jzRig.cr).toBeCloseTo(0.038, 4);
    expect(jzRig.zCyls).toHaveLength(6);
    expect(jzRig.phi0Deg).toHaveLength(6);
    expect(classify2JzPart('Courroie', 0, 0.18, 0.1, jzRig).role).toEqual({ t: 'belt' });

    expect(detectEngineRigMode('/models/engines/inline4-atlas.glb')).toBe('inline4_atlas');
    expect(detectEngineRigMode('/models/engines/inline6-2jz-gte-full.glb')).toBe('inline6_2jz_full');
    expect(detectEngineRigMode('/models/engines/inline6-2jz.glb')).toBe('inline6_2jz');
    expect(
      classifyGenericSpinPart('inline6_2jz_full', 'cam_gear_in', '', new THREE.Vector3()).spinSpec?.ratio
    ).toBe(0.5);
    expect(
      classifyGenericSpinPart('inline6_2jz_full', 'cam_gear_ex', '', new THREE.Vector3()).spinSpec?.ratio
    ).toBe(0.5);
    expect(
      classifyGenericSpinPart('inline6_2jz_full', 'crank_pulley', '', new THREE.Vector3()).spinSpec?.ratio
    ).toBe(1.0);
    expect(
      classifyGenericSpinPart('inline6_2jz_full', 'alt_pulley', '', new THREE.Vector3()).spinSpec?.ratio
    ).toBeCloseTo(2.38, 2);
    expect(
      classifyGenericSpinPart('inline6_2jz_full', 'ps_pulley', '', new THREE.Vector3()).spinSpec?.ratio
    ).toBeCloseTo(1.5, 2);
    expect(detectEngineRigMode('/models/engines/2cyl-inline.glb')).toBe('two_cyl_khronos');
    expect(detectEngineRigMode('/models/engines/v8-animated.glb')).toBe('native_anim');
    expect(detectEngineRigMode('/models/engines/inline6-turbo.glb')).toBe('inline6_turbo');
    expect(detectEngineRigMode('/models/engines/boxer-flat6.glb')).toBe('boxer_flat6');
    expect(detectEngineRigMode('/models/engines/vtwin-moto.glb')).toBe('vtwin_moto');
    expect(detectEngineRigMode('/models/engines/radial-7cyl.glb')).toBe('radial_7cyl');
    expect(detectEngineRigMode('/models/engines/v12-supercar.glb')).toBe('v12_supercar');
    expect(detectEngineRigMode('/models/engines/bldc-hub.glb')).toBe('bldc_hub');
    expect(detectEngineRigMode('/models/engines/v6-fsi.glb')).toBe('closed_cad_dyno');
    expect(detectEngineRigMode('/models/engines/single-1cyl.glb')).toBe('closed_cad_dyno');
    expect(detectEngineRigMode('/models/engines/ev-tesla-motor.glb')).toBe('closed_cad_dyno');
  });

  it('derives authentic Heywood/Bosch part dimensions, collision-free V-belt clearance, and coupled ICE health recs', () => {
    const k20 = PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_4_2000')!;
    const k20Dims = computePistonPartDimensions(k20.params);
    expect(k20Dims.deckHeightMm).toBeCloseTo(213.96, 1);
    expect(k20Dims.crankMainJournalDiaMm).toBeCloseTo(55.04, 1);
    expect(k20Dims.crankPinDiaMm).toBeCloseTo(48.16, 1);
    expect(k20Dims.intakeValveDiaMm).toBeCloseTo(34.83, 1);
    expect(k20Dims.exhaustValveDiaMm).toBeCloseTo(29.67, 1);
    expect(k20Dims.flywheelDiaMm).toBeCloseTo(270.9, 1);
    expect(k20Dims.headHeightMm).toBeCloseTo(101.48, 1);

    const coyote = PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_5000')!;
    const coyoteDims = computePistonPartDimensions(coyote.params);
    expect(coyoteDims.deckHeightMm).toBeCloseTo(231.24, 1);
    expect(coyoteDims.intakeValveDiaMm).toBeCloseTo(37.34, 1);
    expect(coyoteDims.exhaustValveDiaMm).toBeCloseTo(31.81, 1);

    const jz = PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_6_2jz')!;
    const jzDims = computePistonPartDimensions(jz.params);
    expect(jzDims.deckHeightMm).toBeCloseTo(216.96, 1);
    expect(jzDims.crankMainJournalDiaMm).toBeCloseTo(60.2, 1);
    expect(jzDims.blockLengthMm).toBeGreaterThan(k20Dims.blockLengthMm);

    // Every piston preset mathematically guarantees proper cam gear geometry, 2:1 timing ratio, real belt/chain dims & collision-free clearance
    for (const preset of PISTON_ENGINE_PRESETS) {
      const dims = computePistonPartDimensions(preset.params);
      expect(
        dims.layout.beltClearanceFromPistonMm,
        `${preset.id} belt clearance`
      ).toBeGreaterThanOrEqual(38);
      expect(dims.layout.xAccessoryBeltPlaneMm).toBeGreaterThan(
        dims.layout.xTimingPlaneMm + 40
      );
      if (dims.layout.valvetrainArchitecture === 'dohc') {
        expect(dims.layout.camSprocketsPerBank, `${preset.id} dohc sprockets/bank`).toBe(2);
        expect(dims.layout.camGearGapMm, `${preset.id} camGearGapMm`).toBeGreaterThanOrEqual(14);
      } else if (dims.layout.valvetrainArchitecture === 'sohc') {
        expect(dims.layout.camSprocketsPerBank, `${preset.id} sohc sprockets/bank`).toBe(1);
        expect(dims.layout.camGearGapMm, `${preset.id} sohc gap`).toBe(0);
      } else {
        expect(dims.layout.camSprocketsPerBank, `${preset.id} ohv sprockets/bank`).toBe(0);
      }
      const gearRatio = dims.layout.camSprocketDiaMm / dims.layout.crankSprocketDiaMm;
      expect(gearRatio, `${preset.id} cam/crank 2:1 ratio`).toBeGreaterThanOrEqual(1.92);
      expect(gearRatio, `${preset.id} cam/crank 2:1 ratio`).toBeLessThanOrEqual(2.08);
      expect(dims.layout.camSprocketWidthMm).toBeGreaterThanOrEqual(15);
      expect(dims.layout.camSprocketWidthMm).toBeLessThanOrEqual(34);
      expect(dims.layout.crankSprocketWidthMm).toBe(dims.layout.camSprocketWidthMm);
      expect(dims.layout.timingBeltWidthMm).toBeGreaterThanOrEqual(12);
      if (dims.layout.timingBankCount >= 2) {
        const rearFrontGapMm =
          dims.layout.xTimingFrontPlaneMm -
          dims.layout.xTimingRearPlaneMm -
          dims.layout.camSprocketWidthMm;
        expect(rearFrontGapMm, `${preset.id} rear->front timing gap`).toBeGreaterThanOrEqual(9);
        if (dims.layout.timingBankCount === 3) {
          const priRearGapMm =
            dims.layout.xTimingRearPlaneMm -
            dims.layout.xTimingPrimaryPlaneMm -
            dims.layout.camSprocketWidthMm;
          expect(priRearGapMm, `${preset.id} primary->rear timing gap`).toBeGreaterThanOrEqual(9);
        }
      } else if (preset.params.layout === 'radial') {
        expect(dims.layout.timingBankCount).toBe(0);
        expect(dims.layout.timingElementCount).toBe(0);
      } else {
        expect(dims.layout.timingBankCount).toBe(1);
        expect(dims.layout.xTimingFrontPlaneMm).toBe(dims.layout.xTimingRearPlaneMm);
      }
      const feadTimingClearMm =
        dims.layout.xAccessoryBeltPlaneMm -
        dims.layout.crankPulleyWidthMm * 0.5 -
        (dims.layout.xTimingFrontPlaneMm + dims.layout.camSprocketWidthMm * 0.5);
      expect(feadTimingClearMm, `${preset.id} FEAD vs front timing gap`).toBeGreaterThanOrEqual(20);
      expect(dims.layout.timingBeltThicknessMm).toBeCloseTo(
        dims.layout.timingMedium === 'belt' ? 5.2 : 4.4,
        1
      );
      expect(dims.layout.serpentineBeltWidthMm).toBeGreaterThanOrEqual(17);
      expect(dims.layout.serpentineBeltWidthMm).toBeLessThanOrEqual(28);
      expect(dims.layout.serpentineBeltThicknessMm).toBeCloseTo(4.6, 1);
      expect(dims.layout.crankPulleyWidthMm).toBeGreaterThan(dims.layout.serpentineBeltWidthMm + 6);
      expect(
        dims.layout.oilFilterClearanceFromCrankMm,
        `${preset.id} oilFilterClearanceFromCrankMm`
      ).toBeGreaterThanOrEqual(15);
      // Zero-gap valvetrain kinematic ratio: camLobeLiftMm * rockerArmRatio === maxValveLiftMm
      expect(dims.camLobeLiftMm * dims.rockerArmRatio).toBeCloseTo(dims.maxValveLiftMm, 1);
      expect(dims.valveLengthMm).toBeGreaterThan(75);
      expect(dims.camBaseCircleDiaMm).toBeGreaterThanOrEqual(26);
      expect(dims.rollerFollowerDiaMm).toBeGreaterThanOrEqual(14);
      expect(dims.layout.isoMainBearingClearanceUm).toBeGreaterThan(25);
    }

    // Different engine sizes & classes produce distinctly scaled dimensions across all subsystems
    const single = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'single_250')!.params
    );
    const boxer = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'boxer_6_4000')!.params
    );
    const radial = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'radial_7_air')!.params
    );
    expect(single.deckHeightMm).toBeLessThan(k20Dims.deckHeightMm);
    expect(k20Dims.blockLengthMm).toBeLessThan(jzDims.blockLengthMm);
    expect(k20Dims.layout.camSprocketDiaMm).toBeLessThan(boxer.layout.camSprocketDiaMm);
    expect(boxer.layout.camSprocketDiaMm).toBeLessThan(radial.layout.camSprocketDiaMm);
    expect(single.valveLengthMm).toBeLessThan(k20Dims.valveLengthMm);
    expect(k20Dims.valveLengthMm).toBeLessThan(boxer.valveLengthMm);
    expect(boxer.valveLengthMm).toBeLessThan(radial.valveLengthMm);
    expect(single.layout.serpentineBeltWidthMm).toBeLessThan(radial.layout.serpentineBeltWidthMm);

    // Distinct per-engine OEM FEAD accessory layouts & belt counts
    expect(single.layout.feadArchitecture).toBe('moto_internal');
    expect(single.layout.feadBeltCount).toBe(0);
    expect(k20Dims.layout.feadArchitecture).toBe('i4_transverse');
    expect(k20Dims.layout.feadBeltCount).toBe(1);
    expect(k20Dims.layout.feadPulleyCount).toBe(6);
    expect(jzDims.layout.feadArchitecture).toBe('i6_longitudinal');
    expect(jzDims.layout.feadBeltCount).toBe(1);
    expect(coyoteDims.layout.feadArchitecture).toBe('v8_dual_belt');
    expect(coyoteDims.layout.feadBeltCount).toBe(2);
    expect(coyoteDims.layout.feadPulleyCount).toBe(7);
    expect(coyoteDims.layout.xAcBeltPlaneMm).toBeGreaterThan(
      coyoteDims.layout.xAccessoryBeltPlaneMm + 15
    );
    const v12Dims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v12_6500')!.params
    );
    expect(v12Dims.layout.feadArchitecture).toBe('supercar_dry_sump');
    expect(boxer.layout.feadArchitecture).toBe('boxer_high_deck');
    expect(radial.layout.feadArchitecture).toBe('radial_aero');

    // Distinct per-engine OEM timing drive architectures & DOHC / SOHC / OHV valvetrain modes
    const v2Dims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v2_1000')!.params
    );
    const v6TtDims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v6_3500')!.params
    );
    const v6NaDohcDims = computePistonPartDimensions({
      ...PISTON_ENGINE_PRESETS.find((p) => p.id === 'v6_3500')!.params,
      boostBar: 0,
    });
    const v6SohcDims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v6_sohc_3500')!.params
    );
    const v8SohcM113Dims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_sohc_5000')!.params
    );
    const v8SohcModDims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_sohc_4600')!.params
    );
    const v8OhvDims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v8_ohv_6200')!.params
    );
    const v10Dims = computePistonPartDimensions(
      PISTON_ENGINE_PRESETS.find((p) => p.id === 'v10_5200')!.params
    );
    expect(k20Dims.layout.timingArchitecture).toBe('inline_1chain');
    expect(k20Dims.layout.timingElementCount).toBe(1);
    expect(jzDims.layout.timingArchitecture).toBe('inline_1belt');
    expect(jzDims.layout.timingElementCount).toBe(1);
    expect(v6NaDohcDims.layout.timingArchitecture).toBe('v_single_belt');
    expect(v6NaDohcDims.layout.timingElementCount).toBe(1);
    expect(v6TtDims.layout.valvetrainArchitecture).toBe('dohc');
    expect(v6TtDims.layout.timingArchitecture).toBe('ims_3chain');
    expect(v6TtDims.layout.timingElementCount).toBe(3);
    expect(v6TtDims.layout.camshaftCountTotal).toBe(4);
    expect(v6SohcDims.layout.valvetrainArchitecture).toBe('sohc');
    expect(v6SohcDims.layout.timingArchitecture).toBe('sohc_v_single_belt');
    expect(v6SohcDims.layout.timingMedium).toBe('belt');
    expect(v6SohcDims.layout.timingElementCount).toBe(1);
    expect(v6SohcDims.layout.camshaftCountTotal).toBe(2);
    expect(coyoteDims.layout.timingArchitecture).toBe('v_coyote_4chain');
    expect(coyoteDims.layout.timingElementCount).toBe(4);
    expect(v8SohcM113Dims.layout.valvetrainArchitecture).toBe('sohc');
    expect(v8SohcM113Dims.layout.timingArchitecture).toBe('sohc_v_endless_chain');
    expect(v8SohcM113Dims.layout.timingElementCount).toBe(1);
    expect(v8SohcM113Dims.layout.camshaftCountTotal).toBe(2);
    expect(v8SohcModDims.layout.valvetrainArchitecture).toBe('sohc');
    expect(v8SohcModDims.layout.timingArchitecture).toBe('sohc_v_dual_chain');
    expect(v8SohcModDims.layout.timingElementCount).toBe(2);
    expect(v8SohcModDims.layout.timingBankCount).toBe(2);
    expect(v8OhvDims.layout.valvetrainArchitecture).toBe('ohv_pushrod');
    expect(v8OhvDims.layout.timingArchitecture).toBe('ohv_valley_1chain');
    expect(v8OhvDims.layout.timingElementCount).toBe(1);
    expect(v8OhvDims.layout.camshaftCountTotal).toBe(1);
    expect(v8OhvDims.layout.overallWidthMm).toBeLessThan(coyoteDims.layout.overallWidthMm + 25);
    expect(v10Dims.layout.timingArchitecture).toBe('v_rear_4chain');
    expect(v10Dims.layout.timingLocation).toBe('rear');
    expect(v10Dims.layout.xTimingFrontPlaneMm).toBeLessThan(v10Dims.layout.xBlockRearMm);
    expect(v10Dims.layout.xFlywheelMm).toBeLessThan(v10Dims.layout.xTimingRearPlaneMm);
    expect(v10Dims.layout.timingElementCount).toBe(4);
    expect(v12Dims.layout.timingArchitecture).toBe('ims_3chain');
    expect(v12Dims.layout.timingElementCount).toBe(3);
    expect(v12Dims.layout.camshaftCountTotal).toBe(4);
    expect(boxer.layout.timingArchitecture).toBe('ims_3chain');
    expect(boxer.layout.timingElementCount).toBe(3);
    expect(v2Dims.layout.timingArchitecture).toBe('ducati_layshaft_2belt');
    expect(v2Dims.layout.timingElementCount).toBe(2);

    // Live Kinematics 3D model contains zero boxy cube/box primitives
    const pistonModelSrc = readFileSync(
      resolve(process.cwd(), 'src/three/geometry/PistonEngineModel.tsx')
    )
      .subarray(0, 200000)
      .toString('utf-8');
    expect(pistonModelSrc.includes('<boxGeometry')).toBe(false);

    // Coupled parameter suggestions trigger cleanly when limits are exceeded
    const extremeHealth = evaluatePistonEngineHealth({
      ...k20.params,
      boostBar: 1.4,
      compressionRatio: 12.5,
      redlineRpm: 11000,
    });
    expect(extremeHealth.coupledRecommendations.length).toBeGreaterThanOrEqual(2);

    const wotSummary = computePistonEngineOperatingPoint(k20.params, 100);
    expect(wotSummary.ignitionAdvanceDegBTDC).toBeGreaterThan(15);
    expect(wotSummary.ignitionAdvanceDegBTDC).toBeLessThanOrEqual(36);
    expect(wotSummary.exhaustGasTempC).toBeGreaterThan(600);
    expect(wotSummary.exhaustGasTempC).toBeLessThan(1050);
    expect(wotSummary.partDimensions.deckHeightMm).toBeCloseTo(k20Dims.deckHeightMm, 2);
  });

  it('fixes V2 1.0L rig housing cutaway classification and eliminates crooked cap rotations', () => {
    expect(isVTwinHousingShell('retopo_0013:pCube45')).toBe(true);
    expect(isVTwinHousingShell('retopo_0013:polySurface5')).toBe(true);
    expect(isVTwinHousingShell('retopo_0013:pCylinder61')).toBe(true);
    expect(isVTwinHousingShell('retopo_0013:pCylinder41')).toBe(true);
    expect(isVTwinHousingShell('retopo_0013:pCylinder68')).toBe(false);
    expect(isVTwinHousingShell('retopo_0013:pCylinder82')).toBe(false);

    const headCap = classifyGenericSpinPart(
      'vtwin_moto',
      'defaultMaterial',
      'retopo_0013:pCylinder41',
      new THREE.Vector3(0.525, 0.525, 0.022)
    );
    expect(headCap.spinSpec).toBeUndefined();
    expect(headCap.isHousingShell).toBe(true);
    expect(headCap.isOuter).toBe(false);

    const muffler = classifyGenericSpinPart(
      'vtwin_moto',
      'defaultMaterial',
      'retopo_0013:pCylinder82',
      new THREE.Vector3(0.912, 0.589, -0.114)
    );
    expect(muffler.spinSpec).toBeUndefined();
    expect(muffler.isHousingShell).toBe(false);
    expect(muffler.isOuter).toBe(true);
  });

  it('solves realistic nonlinear butterfly-orifice throttle -> RPM & calibrated OEM performance across all 12 ICE and 4 EM presets', () => {
    for (const preset of PISTON_ENGINE_PRESETS) {
      const s0 = computePistonTargetSpool(preset.params, 0);
      const s25 = computePistonTargetSpool(preset.params, 25);
      const s50 = computePistonTargetSpool(preset.params, 50);
      const s75 = computePistonTargetSpool(preset.params, 75);
      const s100 = computePistonTargetSpool(preset.params, 100);

      expect(s0).toBeLessThan(s25);
      expect(s25).toBeLessThan(s50);
      expect(s50).toBeLessThan(s75);
      expect(s75).toBeLessThan(s100);
      expect(s100).toBe(1.0);
      // Butterfly orifice conductance produces steeper early response than straight linear ramp
      expect(s25).toBeGreaterThan(s0 + 0.35 * (1 - s0));

      const op0 = computePistonEngineOperatingPoint(preset.params, 0);
      const op100 = computePistonEngineOperatingPoint(preset.params, 100);
      expect(op0.liveRpm).toBe(op0.idleRpm);
      expect(op0.manifoldPressureBar).toBeLessThan(0.55);
      expect(op100.liveRpm).toBe(preset.params.redlineRpm);
      expect(op100.peakCylPressureBar).toBeGreaterThan(45);
      expect(op100.peakCylPressureBar).toBeLessThan(165);
      expect(op100.bsfcGKh).toBeGreaterThan(210);
      expect(op100.bsfcGKh).toBeLessThan(330);

      const hpErr = Math.abs(op100.peakPowerHp - preset.publishedPowerHp) / preset.publishedPowerHp;
      const tqErr = Math.abs(op100.peakTorqueNm - preset.publishedTorqueNm) / preset.publishedTorqueNm;
      expect(hpErr, `${preset.id} peakPowerHp=${op100.peakPowerHp.toFixed(0)}`).toBeLessThan(0.16);
      expect(tqErr, `${preset.id} peakTorqueNm=${op100.peakTorqueNm.toFixed(0)}`).toBeLessThan(0.12);

      const health = evaluatePistonEngineHealth(preset.params);
      expect(health.criticalCount, `${preset.id} criticalCount`).toBe(0);
    }

    for (const motor of ELECTRIC_MOTOR_PRESETS) {
      const m0 = computeElectricMotorTargetSpool(motor.params, 0);
      const m50 = computeElectricMotorTargetSpool(motor.params, 50);
      const m100 = computeElectricMotorTargetSpool(motor.params, 100);
      expect(m0).toBe(0);
      expect(m50).toBeGreaterThan(0.4);
      expect(m100).toBeGreaterThan(m50);

      const em0 = computeElectricMotorOperatingPoint(motor.params, 0);
      const em50 = computeElectricMotorOperatingPoint(motor.params, 50);
      const em100 = computeElectricMotorOperatingPoint(motor.params, 100);
      expect(em0.liveRpm).toBe(0);
      expect(em50.liveRpm).toBeLessThan(em100.liveRpm);
      expect(em100.efficiencyPct).toBeGreaterThan(80);
      expect(em100.efficiencyPct).toBeLessThan(98);

      const health = evaluateElectricMotorHealth(motor.params);
      expect(health.criticalCount).toBe(0);
    }
  });
});
