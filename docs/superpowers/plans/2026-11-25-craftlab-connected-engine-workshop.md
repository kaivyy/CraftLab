# CRAFTLAB Connected Engine, Valve Simulation & Workshop DIY Master Implementation Plan (Phase 2-4)

> **Prerequisite:** Execute **Phase 1: CraftLab Valve Timing System** ([2026-11-25-craftlab-valve-timing-system.md](file:///root/craftlab/docs/superpowers/plans/2026-11-25-craftlab-valve-timing-system.md)) FIRST to establish the authoritative `0-720 degCA` Valve Timing kernel, curve-derived event detector, Linear Timing Diagram, unified Polar Timing Wheel, and Camshaft Studio foundation (strictly respecting Section 20 Scope Control). This document covers **Phase 2-4** built directly on top of Phase 1.
>
> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect CraftLab's Camshaft Studio, Valve/PTV Simulation, DIY Stage Tuning (OEM / Road Race / Drag for motorcycles & cars), Modular 3D Piston ICE Engine, and Projects Registry into one unified, workshop-ready engineering platform.

**Architecture:** Preserve the existing 4 CraftLab 3D Studios (`design`, `piston_studio`, `camshaft_studio`, `motor_studio`) and make `src/modules/camshaft/` the Single Source Valvetrain Calculation Provider consumed by both Camshaft Studio and Piston ICE Studio. Add real-time slider-crank Piston-to-Valve (PTV) simulation & stage tuning inside Camshaft Studio, modular 2V/3V/4V + air-cooled/liquid/diesel 3D geometry inside `PistonEngineModel.tsx`, bidirectional `useAppStore` sync, and full IndexedDB project snapshot persistence in `ProjectsView.tsx`.

**Tech Stack:** React 18.3, TypeScript 5.6, Vite 6.4, Tailwind CSS 4.0, Three.js 0.169, React Three Fiber 8.17, Drei 9.114, Recharts 2.13, Zustand 5.0, IndexedDB (`idb`), Vitest 2.1, Playwright 1.48.

## Global Constraints

- Zero em-dash (`U+2014`) anywhere in `src/`, `index.html`, or `docs/`.
- Zero `<boxGeometry>` (and no `boxGeometry` substring) in `src/three/geometry/PistonEngineModel.tsx` and `src/three/geometry/CamshaftAssemblyModel.tsx`.
- Never alter `PISTON_ENGINE_PRESETS` length (`16`) or `assembly.totalLobeCount === cylCount * 2`.
- Zero horizontal overflow on mobile `390px` and tablet `820px`.
- Every mathematical model must distinguish analytical/kinematic calculations from experimental validation (clay PTV, spintron, dyno).
- All unit tests (`npm test`), typecheck (`npm run typecheck`), production build (`npm run build`), and Playwright E2E (`npx playwright test`) must pass before final completion.

---

## File Structure Map

| File | Action | Responsibility |
|---|---|---|
| `src/modules/camshaft/types.ts` | Modify | Add PTV clearance fields to `CamCyclePoint720` & `CamDynamicsSummary`, plus `CamStageId` type. |
| `src/modules/camshaft/camMath.ts` | Modify | Compute slider-crank `pistonDepthFromTdcMm`, `intakePtvClearanceMm`, `exhaustPtvClearanceMm`, `minPtvClearanceMm`, and `requiredValvePocketMm`. |
| `src/modules/camshaft/stageTuning.ts` | Create | Pure DIY Stage Tuning solver (`oem`, `stage1_street`, `stage2_roadrace`, `stage3_drag`) for any motorcycle/car engine with safety bounds. |
| `src/modules/camshaft/camEngineLayout.ts` | Modify | Add `buildPistonParamsFromCamParams(camParams)` for bidirectional `Camshaft -> Piston ICE` conversion (supporting all 56 engines + custom). |
| `src/modules/camshaft/workshopJobSheet.ts` | Create | Printable workshop blueprint generator (Spec, Cam Card, Dial Table, PTV/Coak Piston, Spring/Coil Bind, ZDDP Break-In, ISO/GUM uncertainty). |
| `src/modules/piston-engine/pistonEngine.ts` | Modify | Add optional backwards-compatible `intakeValvesPerCyl`, `exhaustValvesPerCyl`, `coolingStyle`, and `cylinderOrientation` fields to `PistonEngineParams`. |
| `src/stores/useAppStore.ts` | Modify | Add `syncPistonEngineFromCamshaft()`, `linkedCamToPiston` flag, and store `camshaftParams` + `pistonEngineParams` inside `ProjectRecord` & snapshots. |
| `src/types/project.ts` | Modify | Extend `ProjectRecord` & `ProjectVersionSnapshot` with optional `pistonEngineData?: PistonEngineParams` and `camshaftData?: CamshaftDesignParams` (matching existing `aircraftData`). |
| `src/three/geometry/CamshaftAssemblyModel.tsx` | Modify | Render synchronized moving piston crown + wrist pin inside Bore #1 (and Bank 2 Bore #2) with live PTV color feedback. |
| `src/three/viewport/CamshaftViewport.tsx` | Modify | Add `-2 CA` / `+2 CA` step-jog controls beside Phase slider + live PTV clearance readout badge. |
| `src/components/charts/CamshaftChartsPanel.tsx` | Modify | Add PTV clearance & piston proximity trace on 720-CA chart + A/B Cam Overlay (`OEM vs Custom/Stage`) toggle. |
| `src/app/views/CamshaftStudioView.tsx` | Modify | Add Stage Tuning selector (`OEM / Stage 1 / Stage 2 / Stage 3 Drag`), `Sync to Piston ICE`, and `Print Job Sheet` buttons. |
| `src/three/geometry/PistonEngineModel.tsx` | Modify | Consume real `sampleCamProfileAtDegCam` & `createMillimeterLobeGeometry` when linked, split `inValveOffsetsX`/`exValveOffsetsX` for 2V/3V/4V, add procedural air-cooled fin barrel & diesel injector head details. |
| `src/app/views/PistonEngineStudioView.tsx` | Modify | Show `Linked Camshaft` badge when driven by Camshaft Studio and expose cooling/valve-count custom controls. |
| `src/app/views/ProjectsView.tsx` | Modify | Save/load/snapshot full `camshaftParams` + `pistonEngineParams` builds and route Camshaft projects directly to `camshaft_studio`. |
| `src/tests/camshaft-engineering.test.ts` | Modify | Add TDD unit tests for PTV solver, Stage Tuning, bidirectional sync, and Workshop Job Sheet. |

---

### Task 1: Slider-Crank Piston Crown & Real-Time PTV Clearance Solver

**Files:**
- Modify: `src/modules/camshaft/types.ts:125-175, 234-275`
- Modify: `src/modules/camshaft/camMath.ts:675-765, 890-935`
- Test: `src/tests/camshaft-engineering.test.ts`

**Interfaces:**
- Consumes: `CamshaftDesignParams` (`strokeMm`, `conRodLengthMm`, `valveIncludedAngleDeg`, `intakeValveDiaMm`, `exhaustValveDiaMm`)
- Produces:
  - `CamCyclePoint720.pistonDepthFromTdcMm: number`
  - `CamCyclePoint720.intakePtvClearanceMm: number`
  - `CamCyclePoint720.exhaustPtvClearanceMm: number`
  - `CamDynamicsSummary.minIntakePtvMm: number`
  - `CamDynamicsSummary.minExhaustPtvMm: number`
  - `CamDynamicsSummary.requiredIntakePocketMm: number`
  - `CamDynamicsSummary.requiredExhaustPocketMm: number`

- [ ] **Step 1: Write the failing test in `src/tests/camshaft-engineering.test.ts`**

```ts
it('computes exact slider-crank piston depth and PTV clearance across 0..720 degCA', () => {
  const dragCam = CAMSHAFT_PRESETS.find((p) => p.id === 'drag_boreup_200cc_1cyl')!.params;
  const res = computeCamshaftAnalysis(dragCam);
  // Phase 1 unified 0-720 degCA convention: 0 = TDC Overlap, 180 = BDC Intake, 360 = TDC Combustion
  const tdcOvl = res.cycleSeries720[0]; // 0 degCA (TDC Overlap)
  const bdcIn = res.cycleSeries720[90]; // 180 degCA (BDC Intake)
  const tdcComb = res.cycleSeries720[180]; // 360 degCA (TDC Combustion)

  expect(tdcOvl.pistonDepthFromTdcMm).toBeCloseTo(0, 3);
  expect(bdcIn.pistonDepthFromTdcMm).toBeCloseTo(dragCam.strokeMm, 2);
  expect(tdcComb.pistonDepthFromTdcMm).toBeCloseTo(0, 3);
  expect(Number.isFinite(res.dynamics.minIntakePtvMm)).toBe(true);
  expect(Number.isFinite(res.dynamics.minExhaustPtvMm)).toBe(true);
  expect(res.dynamics.requiredIntakePocketMm).toBeGreaterThanOrEqual(0);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /root/craftlab && npx vitest run src/tests/camshaft-engineering.test.ts`
Expected: FAIL because `pistonDepthFromTdcMm` and `minIntakePtvMm` are undefined.

- [ ] **Step 3: Add PTV fields to `src/modules/camshaft/types.ts` and implement slider-crank PTV solver in `src/modules/camshaft/camMath.ts`**

In `src/modules/camshaft/camMath.ts`, inside the `cycleSeries720` loop (`ca = 0..720` step `2`):

```ts
const rCrankPtv = Math.max(10, sanitizeFinite(params.strokeMm, 60, 20, 150) * 0.5);
const lRodPtv = Math.max(rCrankPtv * 1.35, sanitizeFinite(params.conRodLengthMm, 110, 40, 260));
const halfInclRad =
  (sanitizeFinite(params.valveIncludedAngleDeg, params.valvetrainArch === 'ohv' ? 15 : 28, 0, 62) *
    (params.valvetrainArch === 'ohv' ? 1 : 0.5)) *
  DEG2RAD;
const cosValvePtv = Math.cos(halfInclRad);
const nominalDeckClearanceMm = 1.0; // MLS head gasket + piston-to-deck squish clearance
// Physical valve-seat recess inside combustion chamber (Heywood Ch. 2: flat diesel = 0.0 mm flush firedeck, wedge OHV = 0.6 mm, pentroof/hemi = 1.2 mm)
const seatRecessMm =
  params.fuelType === 'diesel_cetane51' || (params.valveIncludedAngleDeg ?? 28) <= 0.5
    ? 0.0
    : params.valvetrainArch === 'ohv'
      ? 0.6
      : 1.2;

// Inside ca loop:
const caRad = ca * DEG2RAD;
const pistonDepthFromTdcMm =
  rCrankPtv * (1 - Math.cos(caRad)) +
  (lRodPtv - Math.sqrt(Math.max(1, lRodPtv * lRodPtv - Math.pow(rCrankPtv * Math.sin(caRad), 2))));
const intakePtvClearanceMm =
  pistonDepthFromTdcMm + nominalDeckClearanceMm + seatRecessMm - inS.valveLiftMm * cosValvePtv;
const exhaustPtvClearanceMm =
  pistonDepthFromTdcMm + nominalDeckClearanceMm + seatRecessMm - exS.valveLiftMm * cosValvePtv;
```

Track `minIntakePtvMm` and `minExhaustPtvMm` across all 361 points; compute:
```ts
const requiredIntakePocketMm = Number(Math.max(0, 1.5 - minIntakePtvMm).toFixed(2));
const requiredExhaustPocketMm = Number(Math.max(0, 2.0 - minExhaustPtvMm).toFixed(2));
```

- [ ] **Step 4: Run test and verify it passes**

Run: `cd /root/craftlab && npx vitest run src/tests/camshaft-engineering.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /root/craftlab && git add src/modules/camshaft/types.ts src/modules/camshaft/camMath.ts src/tests/camshaft-engineering.test.ts
git commit -m "feat(camshaft): add slider-crank piston depth and PTV clearance solver"
```

---

### Task 2: 3D Moving Piston Crown in Camshaft Bore, Step-Jog Controls & PTV Chart Overlay

**Files:**
- Modify: `src/three/geometry/CamshaftAssemblyModel.tsx:40-60, 775-820, 1360-1410, 1630-1690`
- Modify: `src/three/viewport/CamshaftViewport.tsx:450-565`
- Modify: `src/components/charts/CamshaftChartsPanel.tsx:320-340, 419-455`

**Interfaces:**
- Consumes: `CamCyclePoint720.pistonDepthFromTdcMm`, `CamDynamicsSummary.minIntakePtvMm`, `minExhaustPtvMm`, `requiredIntakePocketMm`, `requiredExhaustPocketMm`
- Produces: Synchronized 3D piston crown in Cylinder #1 (and Bank 2 Cyl #2), `-2 CA` / `+2 CA` step buttons in `CamshaftViewport.tsx`, and PTV alert badge + piston proximity line in `CamshaftChartsPanel.tsx`.

- [ ] **Step 1: Add moving piston crown ref & animation in `CamshaftAssemblyModel.tsx`**

Inside `CamshaftAssemblyModel.tsx`, add `pistonCrown0Ref` and `pistonCrown1Ref` (`useRef<THREE.Group | null>(null)`). In `useFrame`, compute exact `pistonDepthMm` at `degCA` using the same slider-crank formula and update `pistonCrown0Ref.current.position.y = boreDeckR - pistonDepthMm * MM_TO_SCENE` (with Bank 2 phase offset for `pistonCrown1Ref`). Render the piston crown (`cylinderGeometry` crown + 2 compression ring grooves, zero `boxGeometry`) inside `boreEntries.map(...)`, tinting its top crown face `#F59E0B` / `#EF4444` when live `PTV < 1.5 mm`.

- [ ] **Step 2: Add `-2 CA` / `+2 CA` jog buttons & live PTV readout to `CamshaftViewport.tsx`**

Beside the `Phase` scrubber in `CamshaftViewport.tsx`, add two compact buttons (`-2` and `+2` degCA, `min-h-[28px]`) calling `onChangeManualCrankDeg(((manualCrankDeg + delta) % 720 + 720) % 720)` and display `Min PTV: In X.X / Ex X.X mm` (plus `Coak: X.X mm` when `requiredIntakePocketMm > 0 || requiredExhaustPocketMm > 0`) inside the bottom-left telemetry HUD.

- [ ] **Step 3: Overlay PTV status & piston crown depth on `CamshaftChartsPanel.tsx`**

In `valveLiftData`, include `pistonProx: Number((Math.max(0, 18 - p.pistonDepthFromTdcMm) * lenScale).toFixed(3))` so the user sees the piston crown rise cleanly into the Overlap TDC window (`330..390 degCA`) on the `Valve Lift vs Crank (720 CA)` chart, alongside a header badge showing `Min PTV In / Ex` and recommended `Valve Pocket`.

- [ ] **Step 4: Run typecheck, build, and unit tests**

Run: `cd /root/craftlab && npm run typecheck && npm run build && npm test && ! grep -rn 'boxGeometry' src/three/geometry/CamshaftAssemblyModel.tsx`
Expected: PASS (`0` errors, zero `boxGeometry`).

- [ ] **Step 5: Commit**

```bash
cd /root/craftlab && git add src/three/geometry/CamshaftAssemblyModel.tsx src/three/viewport/CamshaftViewport.tsx src/components/charts/CamshaftChartsPanel.tsx
git commit -m "feat(camshaft): animate 3D piston crown PTV clearance and add crank step-jog controls"
```

---

### Task 3: Universal DIY Stage Tuning Builder (`OEM / Stage 1 Harian / Stage 2 Road Race / Stage 3 Drag`) & Cam A/B Comparison

**Files:**
- Create: `src/modules/camshaft/stageTuning.ts`
- Modify: `src/app/views/CamshaftStudioView.tsx:405-460, 1435-1455`
- Modify: `src/components/charts/CamshaftChartsPanel.tsx:320-345, 419-455`
- Test: `src/tests/camshaft-engineering.test.ts`

**Interfaces:**
- Produces:
  - `export type CamTuningStageId = 'oem' | 'stage1_street' | 'stage2_roadrace' | 'stage3_drag';`
  - `export function applyCamStageTuning(current: CamshaftDesignParams, baseline: CamshaftDesignParams, stage: CamTuningStageId): CamshaftDesignParams;`

- [ ] **Step 1: Write the failing test in `src/tests/camshaft-engineering.test.ts`**

```ts
it('scales any motorcycle or car engine cleanly from OEM to Stage 3 Drag with 0 critical checks', () => {
  for (const id of ['honda_vario_160_esp_plus', 'kawasaki_ninja_250_ex250p', 'toyota_2nrve_avanza_veloz', 'drag_turbo_i6_2jz']) {
    const base = CAMSHAFT_PRESETS.find((p) => p.id === id)!.params;
    const s1 = applyCamStageTuning(base, base, 'stage1_street');
    const s2 = applyCamStageTuning(base, base, 'stage2_roadrace');
    const s3 = applyCamStageTuning(base, base, 'stage3_drag');

    expect(s3.intakeDurationAtCheckDegCA).toBeGreaterThan(s2.intakeDurationAtCheckDegCA);
    expect(s2.intakeDurationAtCheckDegCA).toBeGreaterThan(s1.intakeDurationAtCheckDegCA);
    expect(s3.designRpm).toBeGreaterThan(base.designRpm);

    for (const staged of [s1, s2, s3]) {
      const analysis = computeCamshaftAnalysis(staged);
      const asm = buildCamshaftAssemblySpec(staged);
      const health = evaluateCamshaftHealth(staged, analysis, asm);
      expect(health.criticalCount, `${id} stage critical checks`).toBe(0);
      expect(analysis.dynamics.undercutDetected, `${id} stage undercut`).toBe(false);
    }
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /root/craftlab && npx vitest run src/tests/camshaft-engineering.test.ts`
Expected: FAIL with module `stageTuning` not found.

- [ ] **Step 3: Implement `src/modules/camshaft/stageTuning.ts` (Physics-Aware Petrol vs Diesel & Spring/Curvature Scaling)**

Implement pure deterministic stage recipes respecting real combustion & valvetrain physics:
- **Diesel CI (`fuelType === 'diesel_cetane51'`)**: Moderate duration (`+8 / +16 / +24 degCA`), wider boost-safe LSA (`111-114 degCam`) to prevent flat-head TDC piston-valve contact and boost blow-through, plus upgraded seat force.
- **NA / Street / Race Petrol (`single_1` scooters to `V12`)**: Progressive duration, lift (bounded by `baseCircleDiameterMm` Norton undercut limit), tighter LSA (`108 / 106 / 104 degCam` for scavenging), matched `springSeatForceN` & `springRateNPerMm` scaled to keep Blair valve-float margin `>= 1.10 * designRpm`, and automatic fuel octane upgrade (`e85` / `methanol_drag`) when Dynamic CR exceeds `pump_98` knock ceiling.

Implement `applyCamStageTuning` scaling relative to `baseline` (preserving engine architecture, bore/stroke/valves, diesel safety):
- `oem`: restores timing, lift, spring, RPM, alloy, and fuel to `baseline`.
- `stage1_street`: `+10 CA` duration, `-1.5 degCam` LSA, `+8%` cam lift, `+12%` RPM, `+20%` spring seat/rate, `sae_4140_nitrided`.
- `stage2_roadrace`: `+22 CA` duration, `-3.0 degCam` LSA, `+15%` cam lift, `+22%` RPM, `+40%` spring seat/rate, `-10%` effective mass (titanium retainer), `sae_4140_nitrided`, `e85` (for gasoline).
- `stage3_drag`: `+36 CA` duration, `-4.5 degCam` LSA, `+22%` cam lift (clamped to prevent undercut on `baseCircleDiameterMm`), `+32%` RPM (capped at `17500`), `+65%` spring seat/rate, `-18%` mass, `billet_8620_carburized`, `e85` / `methanol_drag` (diesel keeps `diesel_cetane51` and modest `+16 CA` / `+14%` RPM).
- Auto-verify `undercutDetected` and `predictedValveFloatRpm >= designRpm * 1.12` in a 3-iteration closed loop so every staged result guarantees `0 Critical`!

- [ ] **Step 4: Wire Stage selector buttons in `CamshaftStudioView.tsx` & OEM Baseline A/B Overlay toggle in `CamshaftChartsPanel.tsx`**

Add a compact 4-button strip (`OEM | Stage 1 | Stage 2 | Stage 3 Drag`) inside Panel 1 of `CamshaftStudioView.tsx`, and add a `"Compare OEM"` checkbox/pill in `CamshaftChartsPanel.tsx` (`valve_lift` tab) that overlays `baselineAnalysis.cycleSeries720` dashed lines against the active modified curve.

- [ ] **Step 5: Run tests & commit**

Run: `cd /root/craftlab && npx vitest run src/tests/camshaft-engineering.test.ts && npm run typecheck`
Expected: PASS.
```bash
cd /root/craftlab && git add src/modules/camshaft/stageTuning.ts src/app/views/CamshaftStudioView.tsx src/components/charts/CamshaftChartsPanel.tsx src/tests/camshaft-engineering.test.ts
git commit -m "feat(camshaft): add universal OEM-to-Drag stage tuning builder and A/B OEM lift overlay"
```

---

### Task 4: Bidirectional `Camshaft <-> Piston ICE` Sync & Real Cam-Driven Valvetrain in Piston ICE

**Files:**
- Modify: `src/modules/camshaft/camEngineLayout.ts:1050-1160`
- Modify: `src/stores/useAppStore.ts:315-380, 1160-1180`
- Modify: `src/three/geometry/PistonEngineModel.tsx:100-130, 1740-1765, 2190-2230`
- Modify: `src/app/views/CamshaftStudioView.tsx:375-415`
- Modify: `src/app/views/PistonEngineStudioView.tsx:580-605`
- Test: `src/tests/camshaft-engineering.test.ts`

**Interfaces:**
- Produces:
  - `export function buildPistonParamsFromCamParams(camParams: CamshaftDesignParams, currentPiston: PistonEngineParams): PistonEngineParams;`
  - `useAppStore.syncPistonEngineFromCamshaft(): void`
  - `useAppStore.linkedCamToPiston: boolean`

- [ ] **Step 1: Write the failing test in `src/tests/camshaft-engineering.test.ts`**

```ts
it('converts any Camshaft build (including Indonesian motorcycles & cars) into valid PistonEngineParams', () => {
  for (const id of ['honda_beat_110_esp', 'vespa_sprint_150_iget', 'kawasaki_ninja_250_ex250p', 'mitsubishi_4n15_pajero_triton']) {
    const cam = CAMSHAFT_PRESETS.find((p) => p.id === id)!.params;
    const piston = buildPistonParamsFromCamParams(cam, DEFAULT_PISTON_ENGINE_PARAMS);
    expect(piston.boreMm).toBe(cam.boreMm);
    expect(piston.strokeMm).toBe(cam.strokeMm);
    expect(piston.cylinderCount).toBe(cam.cylinderCount);
    expect(piston.cycleType).toBe(cam.fuelType === 'diesel_cetane51' ? 'diesel_4s' : 'otto_4s');
    expect(piston.valvesPerCyl).toBe((cam.intakeValvesPerCyl ?? 1) + (cam.exhaustValvesPerCyl ?? 1));
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /root/craftlab && npx vitest run src/tests/camshaft-engineering.test.ts`
Expected: FAIL (`buildPistonParamsFromCamParams` not exported).

- [ ] **Step 3: Implement `buildPistonParamsFromCamParams`, `syncPistonEngineFromCamshaft`, and real cam sampling in `PistonEngineModel.tsx`**

1. In `camEngineLayout.ts`, map `CamEngineConfigId` -> `PistonLayout` (`single_1` -> `single`, `inline_*` -> `inline`, `v_*` -> `v_angle`, `boxer_*` -> `boxer`), map `fuelType === 'diesel_cetane51'` -> `diesel_4s`, map `valvetrainArch` (`ohv` -> `ohv_pushrod`), copy `boreMm`, `strokeMm`, `conRodLengthMm`, `staticCompressionRatio`, `designRpm`, `intakeValvesPerCyl`, `exhaustValvesPerCyl`, and infer `coolingStyle` (`air_finned` for air-cooled motorcycles like BeAT/KLX/CRF/Tiger/Vespa/Supra/Mio, `liquid` otherwise).
2. In `useAppStore.ts`, add `syncPistonEngineFromCamshaft()` calling `buildPistonParamsFromCamParams` (including optional `camCoupling` thermodynamic descriptors: `intakeDurationDegCA`, `overlapDegCA`, `ivcAbdcDegCA`, `meanValveLiftMm`, `intakeValveDiaMm`, `intakeValvesPerCyl`), saving to `localStorage`, and setting `linkedCamToPiston: true` + switching `pistonViewMode: 'cutaway_kinematics'`. In `pistonEngine.ts` (`evaluatePistonStateAtRpm`), when `camCoupling` is present, modulate Heywood Ch. 6.2 Volumetric Efficiency `etaVol`, `vePeak` RPM shift (late-IVC wave ramming vs low-RPM blowback), Taylor Inlet Mach Index choke, and Blair overlap race-idle RPM (`computeIdleRpm`) so upgrading a camshaft genuinely changes HP, Torque, VE%, Peak RPM, and Idle in Piston ICE!
3. In `PistonEngineModel.tsx`, read `camshaftAnalysis` (computed via `useMemo(() => linkedCamToPiston ? computeCamshaftAnalysis(camshaftParams) : null)`). When linked, replace `computeValveLiftFactor` (`sin^2`) inside `useFrame` with Phase 1's authoritative `evaluateValveLiftAtCrankAngle(pos + 360, ...)` (mapping `PistonEngineModel`'s `0 degCA = Fire TDC` cleanly onto Phase 1's `0 degCA = Overlap TDC` with zero duplicate math!), and build `camLobeGeom` using `createMillimeterLobeGeometry(camAnalysis.intakeProfile, lobeWidthMm)` scaled by `MM_TO_SCENE`!

- [ ] **Step 4: Run tests, typecheck, and build**

Run: `cd /root/craftlab && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /root/craftlab && git add src/modules/camshaft/camEngineLayout.ts src/stores/useAppStore.ts src/three/geometry/PistonEngineModel.tsx src/app/views/CamshaftStudioView.tsx src/app/views/PistonEngineStudioView.tsx src/tests/camshaft-engineering.test.ts
git commit -m "feat(integration): connect Camshaft to Piston ICE bidirectionally with real cam-driven 3D valves"
```

---

### Task 5: Modular 3D Piston ICE Engine Design (`2V / 3V / 4V`, Air-Cooled Finned Barrel, Diesel Head, Horizontal Scooter)

**Files:**
- Modify: `src/modules/piston-engine/pistonEngine.ts:35-55`
- Modify: `src/three/geometry/PistonEngineModel.tsx:1010-1080, 2950-3060`
- Modify: `src/app/views/PistonEngineStudioView.tsx:340-430`

**Interfaces:**
- Produces:
  - `PistonEngineParams.intakeValvesPerCyl?: 1 | 2`
  - `PistonEngineParams.exhaustValvesPerCyl?: 1 | 2`
  - `PistonEngineParams.coolingStyle?: 'liquid' | 'air_finned'`
  - `PistonEngineParams.cylinderOrientation?: 'vertical' | 'horizontal'`

- [ ] **Step 1: Extend `PistonEngineParams` with optional backwards-compatible modular fields**

Keep all 16 `PISTON_ENGINE_PRESETS` intact; default `intakeValvesPerCyl = valvesPerCyl >= 3 ? 2 : 1`, `exhaustValvesPerCyl = valvesPerCyl >= 4 ? 2 : 1`, `coolingStyle = 'liquid'`, `cylinderOrientation = 'vertical'`.

- [ ] **Step 2: Split `vXOffsets` into `inValveOffsetsX` and `exValveOffsetsX` in `PistonEngineModel.tsx`**

Replace symmetric `vXOffsets` on intake (`line 2966`) and exhaust (`line 3011`) with `inValveOffsetsX` (`1` or `2` valves) and `exValveOffsetsX` (`1` or `2` valves) so **3V (2 Intake / 1 Exhaust)** engines like Vespa i-Get render 2 intake valves + 1 exhaust valve cleanly.

- [ ] **Step 3: Add procedural Air-Cooled Finned Barrel & Diesel Injector details (zero `boxGeometry`)**

- When `pistonParams.coolingStyle === 'air_finned'`, render a stack of 9 thin cylindrical cooling fins (`cylinderGeometry`) around each cylinder barrel.
- When `pistonParams.cycleType === 'diesel_4s'`, render a common-rail fuel injector body + glow plug in place of the gasoline pencil ignition coil.
- When `pistonParams.cylinderOrientation === 'horizontal'` (single-cyl scooter/underbone), rotate the engine assembly group smoothly by `75 deg` around `Z` or `X` so scooter engines visually sit horizontally like real Honda BeAT / Vario / Supra blocks.

- [ ] **Step 4: Run typecheck, build, unit tests, and `boxGeometry` constraint check**

Run: `cd /root/craftlab && npm run typecheck && npm run build && npm test && ! grep -rn 'boxGeometry' src/three/geometry/PistonEngineModel.tsx src/three/geometry/CamshaftAssemblyModel.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd /root/craftlab && git add src/modules/piston-engine/pistonEngine.ts src/three/geometry/PistonEngineModel.tsx src/app/views/PistonEngineStudioView.tsx
git commit -m "feat(piston-ice): add modular 2V/3V/4V heads, air-cooled fins, diesel injector, and scooter orientation"
```

---

### Task 6: Workshop Multi-Project Persistence (`ProjectsView`) & Printable Mechanic Job Sheet

**Files:**
- Modify: `src/types/project.ts:26-56`
- Modify: `src/stores/useAppStore.ts:750-820`
- Modify: `src/app/views/ProjectsView.tsx:235-295`
- Create: `src/modules/camshaft/workshopJobSheet.ts`
- Modify: `src/app/views/CamshaftStudioView.tsx:1270-1315`
- Test: `src/tests/camshaft-engineering.test.ts`

**Interfaces:**
- Produces:
  - `ProjectRecord.camshaftData?: CamshaftDesignParams`
  - `ProjectRecord.pistonEngineData?: PistonEngineParams`
  - `export function generateWorkshopJobSheetMarkdown(params: CamshaftDesignParams, analysis: CamshaftAnalysisResult, assembly: CamshaftAssemblySpec, unitSystem: CamUnitSystem): string;`

- [ ] **Step 1: Write the failing test in `src/tests/camshaft-engineering.test.ts`**

```ts
it('generates a complete workshop mechanic job sheet with cam card, PTV pocket, and dial table', () => {
  const vario = CAMSHAFT_PRESETS.find((p) => p.id === 'honda_vario_160_esp_plus')!.params;
  const analysis = computeCamshaftAnalysis(vario);
  const asm = buildCamshaftAssemblySpec(vario);
  const sheet = generateWorkshopJobSheetMarkdown(vario, analysis, asm, 'metric');
  expect(sheet).toContain('CRAFTLAB WORKSHOP JOB SHEET');
  expect(sheet).toContain('IVO');
  expect(sheet).toContain('PTV');
  expect(sheet).toContain('ZDDP');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /root/craftlab && npx vitest run src/tests/camshaft-engineering.test.ts`
Expected: FAIL (`generateWorkshopJobSheetMarkdown` not found).

- [ ] **Step 3: Implement `workshopJobSheet.ts` and extend `ProjectRecord` + `ProjectsView.tsx`**

1. Create `src/modules/camshaft/workshopJobSheet.ts` exporting `generateWorkshopJobSheetMarkdown` and `downloadWorkshopJobSheet` - composing Phase 1's `generateValveTimingReportMarkdown` (zero duplication of timing card formatting!) and appending Bore/Stroke/CR, Valve Spec, PTV & Coak Piston recommendation, Spring Seat/Rate/Coil Bind, Dial Indicator Table every 10 degCam, and ZDDP break-in checklist.
2. Extend `ProjectRecord` & `ProjectVersionSnapshot` in `src/types/project.ts` with `camshaftData?: CamshaftDesignParams` and `pistonEngineData?: PistonEngineParams`.
3. Update `saveProjectVersion`, `selectProject`, and `createProject` in `src/stores/useAppStore.ts` to persist and restore `camshaftParams` & `pistonEngineParams` per project in IndexedDB.
4. Update `ProjectsView.tsx` `Open Workspace` routing so projects with `moduleId === 'camshaft_studio'` or `category === 'motorcycle_engine'` open directly into `camshaft_studio` with their saved build restored!

- [ ] **Step 4: Run full verification (Vitest + Typecheck + Build + Playwright E2E + Constraints)**

Run:
```bash
cd /root/craftlab && npm run typecheck && npm run build && npm test && ! grep -rn $'\u2014' src/ index.html docs/ENGINE_DATA_MAINTENANCE.md && ! grep -rn 'boxGeometry' src/three/geometry/PistonEngineModel.tsx src/three/geometry/CamshaftAssemblyModel.tsx && npx playwright test
```
Expected: ALL PASS (0 errors, 0 horizontal overflow on 390px/820px/1280px).

- [ ] **Step 5: Commit & update Graphify**

```bash
cd /root/craftlab && git add src/types/project.ts src/stores/useAppStore.ts src/app/views/ProjectsView.tsx src/modules/camshaft/workshopJobSheet.ts src/app/views/CamshaftStudioView.tsx src/tests/camshaft-engineering.test.ts
git commit -m "feat(workshop): persist Camshaft & Piston builds in Projects Registry and add printable job sheet"
cd /root && timeout 25 graphify update /root/craftlab
```

---

## Self-Review Checklist
1. **Spec coverage**: Every user requirement (Valve Simulation + PTV + Coak Piston, DIY any motorcycle/car engine + Stage Tuning OEM..Drag, Modular 3D Piston ICE 2V/3V/4V + air/liquid/diesel/scooter, 2-way Camshaft <-> Piston ICE sync, and Workshop Projects + Job Sheet) maps 1-to-1 to Tasks 1–6.
2. **Placeholder scan**: Zero `TBD`/`TODO` placeholders; every task specifies exact files, TypeScript interfaces, test code, commands, and expected outputs.
3. **Type consistency**: `CamCyclePoint720`, `CamDynamicsSummary`, `CamTuningStageId`, `buildPistonParamsFromCamParams`, `PistonEngineParams` extensions, and `ProjectRecord` fields match across all 6 tasks.
