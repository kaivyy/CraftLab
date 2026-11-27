import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { evaluateFormula } from '@/core/engineering/formula-engine';
import { bisectionRoot, simpsonIntegrate } from '@/core/engineering/numerical-methods';
import { DEFAULT_MATERIALS } from '@/core/materials/database';
import { createDefaultF22AircraftState } from '@/core/project/project-manager/defaults';
import { analyzeElectricalSystem } from '@/modules/aircraft/electrical';
import { computePreliminarySparAnalysis } from '@/modules/aircraft/structures';
import {
  buildCamshaftAssemblySpec,
  describeCamEngineConfig,
} from '@/modules/camshaft/camEngineLayout';
import { computeCamshaftAnalysis } from '@/modules/camshaft/camMath';
import { computeTdcBisection } from '@/modules/camshaft/camMetrology';
import { evaluateCamshaftHealth } from '@/modules/camshaft/camValidation';
import { CAMSHAFT_PRESETS, DEFAULT_CAMSHAFT_PARAMS } from '@/modules/camshaft/presets';
import {
  computeElectricMotorOperatingPoint,
  ELECTRIC_MOTOR_PRESETS,
  evaluateElectricMotorHealth,
} from '@/modules/electric-motor/electricMotor';
import { generateCalculixRotorDeck } from '@/modules/jet-engine/cadAndFeaExport';
import {
  computeJetEngineCycleAndGeometry,
  DEFAULT_JET_ENGINE_PARAMS,
} from '@/modules/jet-engine/parametricEngine';
import {
  computePistonEngineOperatingPoint,
  computePistonKinematics,
  PISTON_ENGINE_PRESETS,
  verifyPiston3DAssemblyClearances,
} from '@/modules/piston-engine/pistonEngine';
import { useAppStore } from '@/stores/useAppStore';
import {
  compute2JzKinMatrix,
  computeTwoCylKinMatrix,
  type Inline62JzRig,
} from '@/three/geometry/engineKinematicsRig';

describe('CraftLab Engineering Audit Regression Suite', () => {
  it('validates numerical root-finding endpoints, large sign comparisons, Simpson guards, Carnot bounds, and stratosphere ISA density', () => {
    const leftRoot = bisectionRoot((x) => x, 0, 10);
    expect(leftRoot.converged).toBe(true);
    expect(leftRoot.root).toBe(0);

    const rightRoot = bisectionRoot((x) => x - 10, 0, 10);
    expect(rightRoot.converged).toBe(true);
    expect(rightRoot.root).toBe(10);

    const largeMag = bisectionRoot((x) => (x - 5) * 1e200, 0, 10, 1e-6, 120);
    expect(largeMag.converged).toBe(true);
    expect(largeMag.root).toBeCloseTo(5, 4);

    // Odd and negative interval counts are normalized cleanly to an even >= 2 grid
    expect(simpsonIntegrate((x) => x * x, 0, 3, 3)).toBeCloseTo(9, 6);
    expect(simpsonIntegrate((x) => 2 * x, 0, 2, -5)).toBeCloseTo(4, 6);

    expect(() =>
      evaluateFormula('thermo_carnot_efficiency', {
        TC: { value: 0, unit: 'K' },
        TH: { value: 600, unit: 'K' },
      })
    ).toThrow();
    expect(() =>
      evaluateFormula('thermo_carnot_efficiency', {
        TC: { value: 600, unit: 'K' },
        TH: { value: 500, unit: 'K' },
      })
    ).toThrow();

    const rho15k = evaluateFormula('aero_isa_density', { h: { value: 15000, unit: 'm' } }).valueSI;
    const rho25k = evaluateFormula('aero_isa_density', { h: { value: 25000, unit: 'm' } }).valueSI;
    expect(rho15k).toBeGreaterThan(0.19);
    expect(rho15k).toBeLessThan(0.2);
    expect(rho25k).toBeGreaterThan(0.038);
    expect(rho25k).toBeLessThan(0.042);
  });

  it('validates aircraft electrical sum exclusion/dedup, Ti-6Al-4V yield basis, and CalculiX mm-tonne-s-MPa deck', () => {
    const electrical = analyzeElectricalSystem(
      [
        {
          id: 'bat1',
          name: '6S LiPo',
          kind: 'battery',
          manufacturer: 'Test',
          model: '6S',
          minVoltageV: 20,
          maxVoltageV: 25.2,
          nominalVoltageV: 22.2,
          continuousCurrentA: 0,
          peakCurrentA: 15,
          capacityMah: 5000,
          massGrams: 600,
          datasheetUrl: 'https://example.com',
          provenance: 'manufacturer_spec',
        },
        {
          id: 'pdb1',
          name: 'Power Hub PDB',
          kind: 'power_distribution',
          manufacturer: 'Test',
          model: 'PDB',
          minVoltageV: 6,
          maxVoltageV: 26,
          nominalVoltageV: 22.2,
          continuousCurrentA: 90,
          peakCurrentA: 12,
          massGrams: 40,
          datasheetUrl: 'https://example.com',
          provenance: 'manufacturer_spec',
        },
        {
          id: 'reg1',
          name: 'Dual BEC Regulator',
          kind: 'voltage_regulator',
          manufacturer: 'Test',
          model: 'BEC',
          minVoltageV: 6,
          maxVoltageV: 26,
          nominalVoltageV: 11.1,
          continuousCurrentA: 45,
          peakCurrentA: 20,
          massGrams: 25,
          datasheetUrl: 'https://example.com',
          provenance: 'manufacturer_spec',
        },
        {
          id: 'srv1',
          name: 'Aileron Servo',
          kind: 'servo',
          manufacturer: 'Test',
          model: 'S1',
          minVoltageV: 6,
          maxVoltageV: 25,
          nominalVoltageV: 11.1,
          continuousCurrentA: 2,
          peakCurrentA: 10,
          massGrams: 35,
          datasheetUrl: 'https://example.com',
          provenance: 'manufacturer_spec',
        },
        {
          id: 'srv2',
          name: 'Elevator Servo',
          kind: 'servo',
          manufacturer: 'Test',
          model: 'S2',
          minVoltageV: 6,
          maxVoltageV: 25,
          nominalVoltageV: 11.1,
          continuousCurrentA: 3,
          peakCurrentA: 10,
          massGrams: 35,
          datasheetUrl: 'https://example.com',
          provenance: 'manufacturer_spec',
        },
      ],
      [
        { id: 'c1', fromId: 'pdb1', toId: 'srv1', busLabel: 'Bus 1', busVoltageV: 11.1 },
        { id: 'c2', fromId: 'pdb1', toId: 'srv2', busLabel: 'Bus 1', busVoltageV: 11.1 },
      ]
    );

    expect(electrical.totalContinuousCurrentA).toBe(5);
    expect(electrical.totalPeakCurrentA).toBe(20);
    const pdbOverloadWarnings = electrical.warnings.filter(
      (w) => w.componentId === 'pdb1' && w.message.includes('downstream peak load')
    );
    expect(pdbOverloadWarnings).toHaveLength(1);
    expect(
      electrical.warnings.some((w) => w.message.includes('total battery max peak discharge rating'))
    ).toBe(true);

    const ti = DEFAULT_MATERIALS.find((m) => m.id === 'ti_6al_4v')!;
    const ac = createDefaultF22AircraftState();
    const spar = computePreliminarySparAnalysis(ac, 9.0, ti, ac.structuralLoadCase);
    expect(spar.safetyFactor).toBeCloseTo(880 / spar.maxBendingStressMPa, 4);

    const summary = computeJetEngineCycleAndGeometry(DEFAULT_JET_ENGINE_PARAMS);
    const deck = generateCalculixRotorDeck(DEFAULT_JET_ENGINE_PARAMS, summary);
    expect(deck).toContain('71700.0');
    expect(deck).toContain('2.810E-9');
    expect(deck).toContain('*ELSET, ELSET=EALL');
  });

  it('enforces Kirchhoff Voltage Law, consistent 2*I^2*R_phase loss, and 3-phase slot symmetry in electric motors', () => {
    for (const preset of ELECTRIC_MOTOR_PRESETS) {
      for (const thr of [25, 65, 100]) {
        const op = computeElectricMotorOperatingPoint(preset.params, thr);
        expect(op.inputPowerKw * 1000).toBeLessThanOrEqual(
          preset.params.busVoltageV * op.phaseCurrentA + 1e-3
        );
        if (op.phaseCurrentA > 0) {
          const rEffOhm =
            (preset.params.phaseResistanceMohm / 1000) * (1.2 + 0.0003 * op.electricalFreqHz);
          expect(op.copperLossW).toBeCloseTo(op.phaseCurrentA * op.phaseCurrentA * (2 * rEffOhm), 4);
        }
      }
    }

    const highResParams = { ...ELECTRIC_MOTOR_PRESETS[1].params, phaseResistanceMohm: 500 };
    const highResOp = computeElectricMotorOperatingPoint(highResParams, 100);
    expect(highResOp.inputPowerKw * 1000).toBeLessThanOrEqual(
      highResParams.busVoltageV * highResOp.phaseCurrentA + 1e-3
    );

    const badSlotsHealth = evaluateElectricMotorHealth({
      ...ELECTRIC_MOTOR_PRESETS[0].params,
      statorSlots: 14,
    });
    expect(badSlotsHealth.fields.statorSlots.status).toBe('critical');
  });

  it('enforces multi-bank Piston ICE firing intervals, Diesel cycle physics, and 3D rig kinematics', () => {
    const base = PISTON_ENGINE_PRESETS[0].params;
    const configs: Array<{
      label: string;
      patch: Partial<typeof base>;
      expectedDiffs: number[];
      distinctCount: number;
    }> = [
      {
        label: 'inline_5',
        patch: { presetId: 'test_i5', layout: 'inline', cylinderCount: 5, bankAngleDeg: 0 },
        expectedDiffs: [144, 144, 144, 144, 144],
        distinctCount: 5,
      },
      {
        label: 'v6_60',
        patch: { presetId: 'test_v6', layout: 'v_angle', cylinderCount: 6, bankAngleDeg: 60 },
        expectedDiffs: [120, 120, 120, 120, 120, 120],
        distinctCount: 6,
      },
      {
        label: 'v8_90',
        patch: { presetId: 'test_v8', layout: 'v_angle', cylinderCount: 8, bankAngleDeg: 90 },
        expectedDiffs: [90, 90, 90, 90, 90, 90, 90, 90],
        distinctCount: 8,
      },
      {
        label: 'v10_90',
        patch: { presetId: 'test_v10', layout: 'v_angle', cylinderCount: 10, bankAngleDeg: 90 },
        expectedDiffs: [72, 72, 72, 72, 72, 72, 72, 72, 72, 72],
        distinctCount: 10,
      },
      {
        label: 'v12_60',
        patch: { presetId: 'test_v12_60', layout: 'v_angle', cylinderCount: 12, bankAngleDeg: 60 },
        expectedDiffs: Array(12).fill(60),
        distinctCount: 12,
      },
      {
        label: 'v12_65',
        patch: { presetId: 'test_v12_65', layout: 'v_angle', cylinderCount: 12, bankAngleDeg: 65 },
        expectedDiffs: [55, 65, 55, 65, 55, 65, 55, 65, 55, 65, 55, 65],
        distinctCount: 12,
      },
      {
        label: 'boxer_4',
        patch: { presetId: 'test_b4', layout: 'boxer', cylinderCount: 4, bankAngleDeg: 180 },
        expectedDiffs: [180, 180, 180, 180],
        distinctCount: 4,
      },
      {
        label: 'boxer_6',
        patch: { presetId: 'test_b6', layout: 'boxer', cylinderCount: 6, bankAngleDeg: 180 },
        expectedDiffs: [120, 120, 120, 120, 120, 120],
        distinctCount: 6,
      },
    ];

    for (const cfg of configs) {
      const p = { ...base, ...cfg.patch };
      const kin = computePistonKinematics(p);
      const sorted = [...kin.cylinders].sort((a, b) => a.firingPhaseDeg - b.firingPhaseDeg);
      const distinct = new Set(sorted.map((c) => Math.round(c.firingPhaseDeg)));
      expect(distinct.size, cfg.label).toBe(cfg.distinctCount);

      const diffs = sorted.map((c, idx) => {
        const next =
          sorted[(idx + 1) % sorted.length].firingPhaseDeg + (idx === sorted.length - 1 ? 720 : 0);
        return Math.round(next - c.firingPhaseDeg);
      });
      expect(diffs, `${cfg.label} intervals`).toEqual(cfg.expectedDiffs);

      // No 4 consecutive firings from the same bank on multi-cylinder V/Boxer engines
      if (p.layout === 'v_angle' || p.layout === 'boxer') {
        for (let i = 0; i < sorted.length; i++) {
          const banks = [0, 1, 2, 3].map((k) => sorted[(i + k) % sorted.length].bankIndex);
          expect(new Set(banks).size, `${cfg.label} bank alternation`).toBeGreaterThan(1);
        }
      }

      const clearance = verifyPiston3DAssemblyClearances(p);
      expect(clearance.maxTdcPhaseErrorDeg, `${cfg.label} TDC`).toBeLessThan(0.01);
    }

    for (const [cfgId, expectedSize] of [
      ['v4', 4],
      ['v6', 6],
      ['v8', 8],
      ['v10', 10],
      ['v12', 12],
      ['boxer_4', 4],
      ['boxer_6', 6],
    ] as const) {
      const desc = describeCamEngineConfig(cfgId);
      expect(new Set(desc.firingPhasesDeg.map((d) => Math.round(d))).size).toBe(expectedSize);
    }

    // Quality-governed Diesel (unthrottled MAP >= 1.0 bar at idle; cutoff-ratio beta reduces ideal eff at higher load)
    const dieselParams = {
      ...PISTON_ENGINE_PRESETS.find((p) => p.id === 'inline_4_2000')!.params,
      cycleType: 'diesel_4s' as const,
      compressionRatio: 17.5,
      redlineRpm: 4600,
    };
    const dieselIdle = computePistonEngineOperatingPoint(dieselParams, 0);
    const dieselPart = computePistonEngineOperatingPoint(dieselParams, 20, 2200);
    const dieselFull = computePistonEngineOperatingPoint(dieselParams, 100, 2200);
    expect(dieselIdle.manifoldPressureBar).toBeGreaterThanOrEqual(1.0);
    expect(dieselPart.thermalEfficiencyPct).toBeGreaterThan(dieselFull.thermalEfficiencyPct);

    // two_cyl_khronos crankpin-to-conrod big-end tracking across 0..360 deg
    const mCrank = new THREE.Matrix4();
    const mRodL = new THREE.Matrix4();
    const mRodR = new THREE.Matrix4();
    const pinL0 = new THREE.Vector3(0, -25.3, 0);
    const pinR0 = new THREE.Vector3(0, 25.3, 0);
    for (let deg = 0; deg <= 360; deg += 30) {
      computeTwoCylKinMatrix('crank', deg, mCrank);
      computeTwoCylKinMatrix('rod_l', deg, mRodL);
      computeTwoCylKinMatrix('rod_r', deg, mRodR);
      const crankPinL = pinL0.clone().applyMatrix4(mCrank);
      const rodBigL = pinL0.clone().applyMatrix4(mRodL);
      const crankPinR = pinR0.clone().applyMatrix4(mCrank);
      const rodBigR = pinR0.clone().applyMatrix4(mRodR);
      expect(crankPinL.distanceTo(rodBigL)).toBeLessThan(0.01);
      expect(crankPinR.distanceTo(rodBigR)).toBeLessThan(0.01);
    }

    // inline6_2jz valve lift alignment uses -phi0Deg[0] (+48.32 deg TDC offset)
    const jzRig = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/models/engines/inline6-2jz-rig.json'), 'utf-8')
    ) as Inline62JzRig;
    const mValveIn = new THREE.Matrix4();
    const mPiston1 = new THREE.Matrix4();
    compute2JzKinMatrix(jzRig, { t: 'piston', cyl: 0 }, 48.32, mPiston1);
    const mPistonNext = new THREE.Matrix4();
    compute2JzKinMatrix(jzRig, { t: 'piston', cyl: 0 }, 78.32, mPistonNext);
    // Piston at theta=48.32 is at firing TDC (higher displacement than at theta=78.32)
    expect(mPiston1.elements[13]).toBeGreaterThan(mPistonNext.elements[13]);
    // Intake valve on cyl 0 is closed at firing TDC (48.32) and opens around +518.32 deg
    compute2JzKinMatrix(jzRig, { t: 'valve', cyl: 0, side: 'in' }, 48.32, mValveIn);
    expect(Math.abs(mValveIn.elements[13])).toBeLessThan(1e-4);
    compute2JzKinMatrix(jzRig, { t: 'valve', cyl: 0, side: 'in' }, 518.32, mValveIn);
    expect(mValveIn.elements[13]).toBeLessThan(-0.006);
  });

  it('validates Camshaft Dowson EHL tribology, convex curvature, zero lash-ramp Hertz, PTV risk, metrology wrap-around, and OEM catalog accuracy', () => {
    const baseAnalysis = computeCamshaftAnalysis(DEFAULT_CAMSHAFT_PARAMS);
    expect(baseAnalysis.dynamics.ehlFilmThicknessUm).toBeGreaterThan(0.05);
    expect(baseAnalysis.dynamics.minPitchCurvatureRadiusMm).toBeGreaterThan(0);
    expect(baseAnalysis.dynamics.peakCamTorqueNm).toBeGreaterThan(0);

    // Lash ramp points (valveLiftMm === 0 while camLiftMm > 0) must carry zero contact force / Hertz stress
    const highLashParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      valveLashMm: 0.45,
      exhaustValveLashMm: 0.45,
    };
    const highLashAnalysis = computeCamshaftAnalysis(highLashParams);
    const rampSamples = highLashAnalysis.intakeProfile.filter(
      (s) => s.camLiftMm > 0.01 && s.valveLiftMm === 0
    );
    expect(rampSamples.length).toBeGreaterThan(0);
    for (const s of rampSamples) {
      expect(s.contactForceN).toBe(0);
      expect(s.hertzStressMPa).toBe(0);
    }

    // Extreme late/long overlap lift produces negative flat-top PTV and triggers PTV health warning
    const ptvParams = {
      ...DEFAULT_CAMSHAFT_PARAMS,
      intakeCamLiftMm: 11.5,
      exhaustCamLiftMm: 11.0,
      intakeDurationAtCheckDegCA: 292,
      exhaustDurationAtCheckDegCA: 292,
      lobeSeparationAngleDegCam: 98,
      intakeCenterlineDegCA: 96,
    };
    const ptvRes = computeCamshaftAnalysis(ptvParams);
    const ptvAsm = buildCamshaftAssemblySpec(ptvParams);
    const ptvHealth = evaluateCamshaftHealth(ptvParams, ptvRes, ptvAsm);
    expect(
      ptvRes.dynamics.minIntakePtvMm < 1.5 || ptvRes.dynamics.minExhaustPtvMm < 2.0
    ).toBe(true);
    expect(
      ptvHealth.systemChecks.some((c) => c.key === 'cam_ptv_clearance' && c.status !== 'optimal')
    ).toBe(true);

    // OEM specs verification (Honda J35 4V, Isuzu 4JA1 flat tappet, V10 hydraulic lash, Mitsubishi 4N15 rocker arm)
    const j35Cam = CAMSHAFT_PRESETS.find((p) => p.params.targetEnginePresetId === 'v6_sohc_3500')!;
    expect(j35Cam.params.intakeValveDiaMm).toBe(36.0);
    expect(j35Cam.params.exhaustValveDiaMm).toBe(30.0);

    const v10Track = CAMSHAFT_PRESETS.find((p) => p.id === 'v10_5200_track_dohc')!;
    expect(v10Track.params.valveLashMm).toBe(0);

    const m4n15 = CAMSHAFT_PRESETS.find((p) => p.id === 'mitsubishi_4n15_pajero_triton')!;
    expect(m4n15.params.followerType).toBe('rocker_arm');

    const isuzu4ja1 = CAMSHAFT_PRESETS.find((p) => p.id === 'isuzu_4ja1_panther_diesel')!;
    expect(isuzu4ja1.params.followerType).toBe('flat_tappet');
    const isuzuRes = computeCamshaftAnalysis(isuzu4ja1.params);
    const isuzuAsm = buildCamshaftAssemblySpec(isuzu4ja1.params);
    const isuzuHealth = evaluateCamshaftHealth(isuzu4ja1.params, isuzuRes, isuzuAsm);
    expect(isuzuHealth.criticalCount).toBe(0);

    // TDC bisection degree-wheel wrap-around
    expect(computeTdcBisection(340, 24).tdcMidpointDeg).toBe(2);
    expect(computeTdcBisection(28, -32).tdcMidpointDeg).toBe(-2);
  });

  it('guarantees useAppStore initialize dedup, duplicate/delete hydration isolation, reverse piston sync, and batch atomic updates', async () => {
    await Promise.all([useAppStore.getState().initialize(), useAppStore.getState().initialize()]);

    useAppStore
      .getState()
      .applyCamshaftPreset(CAMSHAFT_PRESETS.find((p) => p.id === 'kawasaki_ninja_250_ex250p')!.params);
    useAppStore.getState().syncPistonEngineFromCamshaft();
    expect(useAppStore.getState().linkedCamToPiston).toBe(true);

    // Reverse Piston -> Camshaft sync while linkedCamToPiston === true
    useAppStore.getState().updatePistonEngineParam('redlineRpm', 13500);
    expect(useAppStore.getState().camshaftParams.designRpm).toBe(13500);

    // Atomic batch update updates multiple fields consistently without intermediate rejections
    useAppStore.getState().updateCamshaftParamsBatch({
      intakeCamLiftMm: 6.1,
      exhaustCamLiftMm: 5.9,
      designRpm: 12000,
    });
    expect(useAppStore.getState().camshaftParams.intakeCamLiftMm).toBeCloseTo(6.1, 3);
    expect(useAppStore.getState().camshaftParams.exhaustCamLiftMm).toBeCloseTo(5.9, 3);
    expect(useAppStore.getState().camshaftParams.designRpm).toBe(12000);

    const projA = await useAppStore
      .getState()
      .createProject('Regression Project A', 'motorcycle_engine', 'Test A');
    useAppStore.getState().updateCamshaftParam('baseCircleDiameterMm', 31.5);
    await useAppStore.getState().duplicateProject(projA.id);
    const projCopy = useAppStore
      .getState()
      .projects.find((p) => p.id === useAppStore.getState().activeProjectId)!;
    expect(projCopy.id).not.toBe(projA.id);
    expect(projCopy.camshaftData?.baseCircleDiameterMm).toBeCloseTo(31.5, 3);

    // Modifying copy must not leak into original project A
    useAppStore.getState().updateCamshaftParam('baseCircleDiameterMm', 34.0);
    expect(
      useAppStore.getState().projects.find((p) => p.id === projA.id)?.camshaftData
        ?.baseCircleDiameterMm
    ).toBeCloseTo(31.5, 3);

    // Deleting active copy hydrates newly active project cleanly
    await useAppStore.getState().deleteProject(projCopy.id);
    const postDeleteActive = useAppStore.getState().activeProjectId;
    expect(postDeleteActive).not.toBe(projCopy.id);
    const activeProj = useAppStore.getState().projects.find((p) => p.id === postDeleteActive);
    if (activeProj?.camshaftData) {
      expect(useAppStore.getState().camshaftParams.baseCircleDiameterMm).toBeCloseTo(
        activeProj.camshaftData.baseCircleDiameterMm,
        3
      );
    }

    await useAppStore.getState().deleteProject(projA.id);
  });
});
