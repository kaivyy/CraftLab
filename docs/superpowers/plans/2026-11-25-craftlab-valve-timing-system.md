# CraftLab Valve Timing System Implementation Plan (Phase 1 - Root-Level Scientific & Real-Engine Audited)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Audit, design, and implement a mathematically authoritative, single-source-of-truth **Valve Timing System** inside CraftLab's existing **Camshaft Studio** grounded in real OEM Factory Service Manual (FSM) engine data and published engineering standards (SAE J604, JIS B 8014 / JASO, Heywood Ch. 6 & 9, Blair Ch. 2 & 8, Norton Ch. 3 & 8). Covers the full `0-720 degCA` four-stroke cycle (`0-180 Intake`, `180-360 Compression`, `360-540 Power`, `540-720 Exhaust`), curve-derived interpolated event detection (`Seat`, `SAE J604 0.1524 mm`, `Checking Height 1.00 / 1.27 mm`, `Custom Threshold`), separate Intake vs Exhaust running valve lash (`exhaustValveLashMm`), Duration, Overlap, LSA/ICL/ECL (symmetric & asymmetric lobes), Camshaft Advance/Retard analysis (`Original vs Adjusted` + live Dynamic CR response), synchronized `0-720 degCA` Valve Lift Curve + Any-Angle Inspector, `720 degCA` Linear Valve Timing Diagram, unified Polar Timing Wheel, Four-Stroke Cycle visualization, synced 3D Valve Event Simulation, explicit validation states (`Valid / Warning / Not Evaluated / Invalid Input`), and exportable Valve Timing Report.

**Architecture:** One authoritative calculation kernel (`src/modules/camshaft/valveTiming.ts`) integrated into `computeCamshaftAnalysis(params, timingOptions?)` (`src/modules/camshaft/camMath.ts`). Every UI consumer (Timing Overview, Valve Lift Chart, Linear Timing Diagram, Polar Timing Wheel, Four-Stroke Cycle HUD, Mechanic Blueprint live marker, 3D `CamshaftAssemblyModel`, Dynamic CR, and Valve Timing Report export) reads strictly from `analysis.valveTiming` and `evaluateValveLiftAtCrankAngle(...)`.

**Tech Stack:** TypeScript 5.6, React 18.3, Zustand (`useAppStore`), Three.js / R3F (`CamshaftAssemblyModel`, `CamshaftViewport`), Recharts (`CamshaftChartsPanel`), Vitest 2.1 (`src/tests/`), Playwright 1.48 E2E.

**Strict Scope Control (Phase 1 Only):**
- **IN SCOPE:** Valve Timing System inside Camshaft Studio (Sections 1-23 of Valve Timing Spec) + root-level scientific corrections inside the camshaft calculation kernel & OEM catalog lash accuracy.
- **STRICTLY EXCLUDED FROM PHASE 1 (deferred to Phase 2-4 plan `2026-11-25-craftlab-connected-engine-workshop.md`):** Moving piston, Piston-to-Valve (PTV) clearance solver, PTV collision detection, multi-cylinder full-bank simulation, Cam A/B comparison overlay, valve float ODE, dynamic valve spring simulation, full Piston ICE integration, new top-level Studio categories, or unrelated engine redesigns.

---

## Root-Level Scientific & Real-Engine Audit Findings (Baked Into Tasks)

1. **Real OEM FSM Separate Intake vs Exhaust Valve Lash (`exhaustValveLashMm`):**
   - In real engines, exhaust valves run at `650-750 C` vs `300-400 C` intake, requiring larger cold lash. Verified in `indonesiaEngineCatalog.ts` `sourceReference` strings: Honda BeAT (`0.08 / 0.24 mm`), Vario 160 (`0.10 / 0.24 mm`), CB150R K56 (`0.16 / 0.25 mm`), NMAX VVA (`0.12 / 0.23 mm`), XMAX 250 (`0.12 / 0.23 mm`), ZX-25R (`0.18 / 0.25 mm`), Suzuki K15B (`0.18 / 0.35 mm`), Honda L15B7 (`0.21 / 0.29 mm`), Mitsubishi 4N15 (`0.10 / 0.15 mm`), vs `0.00 / 0.00 mm` on HLA engines (`2NR-VE`, `2GD-FTV`, `PE-VPS`, Coyote V8).
   - Previously, `CamshaftDesignParams` only had scalar `valveLashMm`, under-subtracting exhaust lash by up to `0.17 mm` (`8-14 degCA` exhaust seat duration error!).
   - **Fix:** Add optional `exhaustValveLashMm?: number` (defaulting cleanly to `params.valveLashMm`), populate real FSM exhaust lash values in `indonesiaEngineCatalog.ts`, and use `exhaustLashMm` in `synthesizeLobeProfile(params, 'exhaust')` and `computeCamshaftAnalysis`.
2. **SAE J604 / JIS / Euro Checking-Height Standards & Signed BTDC/ATDC/BBDC/ABDC Event Labels:**
   - Real OEM engines such as Toyota `1NZ-FE` (`IVO = -7 deg BTDC = 7 deg ATDC`), Miller/Atkinson engines (`Mazda PE-VPS`, `Toyota 2NR-VE`), and Turbo Diesels (`2GD-FTV`, `4N15`, `4JA1`) frequently open Intake **ATDC** (`> 0 degCA`) or close Exhaust **BTDC** (`< 720 degCA`) at `1.00 mm` (JIS) or `1.27 mm` (`0.050 in` SAE) checking height!
   - **Fix:** Never hardcode `BTDC` on IVO or `ATDC` on EVC. Compute signed angular offsets relative to each event's physical stroke dead-center (`TDC Overlap 0/720` for IVO/EVC, `BDC Intake 180` for IVC, `BDC Power 540` for EVO) and label `BTDC` vs `ATDC` / `BBDC` vs `ABDC` / `@ TDC` / `@ BDC` accurately. Support industry checking presets: `Seat Zero-Lift (0.01 mm)`, `SAE J604 Seat (0.1524 mm / 0.006 in)`, `JIS / Indo OEM (1.00 mm)`, `SAE 0.050 in (1.27 mm)`, and arbitrary `Custom Threshold`.
3. **Eliminate Silent Clamping Fabrication in `solveSeatDurationFromCheckDuration` & Event Detection:**
   - `camMath.ts:363` clamped `targetFrac` to `0.85`, fabricating bogus seat durations if `checkingLiftMm >= peakValveLiftMm`.
   - **Fix:** Keep profile synthesis safe while ensuring `detectEventsFromProfileCurve` in `valveTiming.ts` tests the **actual synthesized `valveLiftMm` curve** directly. If `thresholdMm >= peakValveLiftMm` or lobe lift is `0`, return `available: false`, `crankAngleDeg: null`, and `validationStatus: 'Warning'` or `'Not Evaluated'` - NEVER fabricating an event.
4. **Dynamic Compression Ratio (DCR) Must Track Actual Curve-Derived `IVC` & Cam Advance/Retard:**
   - `camMath.ts:705` computed `ivcSeatABDC` algebraically without `lobeAngularTrimDegCam` and without reading the actual curve, so advancing/retarding the cam left DCR frozen!
   - **Fix:** Feed the curve-derived adjusted seat `IVC` angle from `valveTiming` directly into Heywood's trapped slider-crank volume equation $\text{DCR} = 1 + (\text{CR}_{\text{static}} - 1) \cdot s(\theta_{\text{IVC,seat}}) / S$, so advancing the cam physically raises DCR and retarding lowers DCR.
5. **True Asymmetric Lobe Support & Documented Centerline Methodology (Norton Ch. 8 / Blair Ch. 8):**
   - Add optional `closingDurationRatio?: number` (default `1.0`, range `0.85..1.20` for gentler valve-seating closing ramps) in `CamshaftDesignParams` & `evalLobeAtLocalDeg` without altering any existing symmetric preset (`1.0`).
   - In `valveTiming.ts`, measure BOTH **Equal-Lift Midpoint** $\theta_{\text{mid}}$ and **Peak-Lift Angle** $\theta_{\text{peak}}$ on the actual curve: report `Equal-Lift Midpoint (Symmetric)` when $|\theta_{\text{mid}} - \theta_{\text{peak}}| \le 0.25^\circ\text{ CA}$, and `Peak-Lift Profile Centerline (Asymmetric)` + exact `asymmetryDegCA` when asymmetric.
   - Compute `LSA` strictly via modular forward crank separation $\Delta\theta_{\text{CA}} = (\theta_{\text{in,cycle}} - \theta_{\text{ex,cycle}} + 720) \bmod 720 \implies \text{LSA}_{\text{degCam}} = \Delta\theta_{\text{CA}} / 2$ (never averaging raw wrapped angles!).
6. **Zero-Duplication & Multi-Cylinder 3D Invariance:**
   - Reuse existing `params.lobeAngularTrimDegCam` (`camAdvanceDegCam = -lobeAngularTrimDegCam`), `params.checkingLiftMm`, `manualCrankDeg`, and `EXPORT_FORMATS`.
   - Unify all 7 cycle-origin touchpoints (`valveTiming.ts`, `camMath.ts`, `camEngineLayout.ts`, `CamshaftAssemblyModel.tsx`, `CamshaftViewport.tsx`, `CamshaftChartsPanel.tsx`, `camshaft-engineering.test.ts`) to `0/720 = TDC Overlap` (`0-180 Intake`, `180-360 Compression`, `360-540 Power`, `540-720 Exhaust`), preserving all 12 multi-cylinder firing orders (`I1..V12`, `Boxer-4/6`) and fixing the direct-follower 3D lift bug in `CamshaftAssemblyModel.tsx:823`.

---

## File Map (Create & Modify)

- **Create:** `docs/audits/2026-11-25-valve-timing-codebase-audit.md` - Phase A Audit Report (answering all 8 Section 3 audit questions + OEM lash & mathematical root findings).
- **Create:** `src/modules/camshaft/valveTiming.ts` - Single authoritative Valve Timing calculation kernel.
- **Create:** `src/components/camshaft/ValveTimingPanel.tsx` - Valve Timing workspace UI (Validation Strip, Standard Convention/Threshold bar, Timing Overview, 720 degCA Linear Timing Diagram SVG, Advance/Retard Original vs Adjusted analyzer).
- **Create:** `src/tests/valve-timing.test.ts` - Deterministic unit & integration test suite covering all Section 19 requirements + real OEM benchmarks.
- **Modify:** `src/modules/camshaft/types.ts` - Add optional `exhaustValveLashMm?: number` & `closingDurationRatio?: number` to `CamshaftDesignParams`, add strict Valve Timing contracts, and attach `valveTiming: ValveTimingAnalysis` to `CamshaftAnalysisResult`.
- **Modify:** `src/modules/camshaft/indonesiaEngineCatalog.ts` - Populate real FSM `exhaustValveLashMm` on engines with distinct cold exhaust lash in their Factory Service Manuals.
- **Modify:** `src/modules/camshaft/camMath.ts` - Support `exhaustValveLashMm` & optional asymmetric `closingDurationRatio` in `synthesizeLobeProfile`, align `cycleSeries720` & `getFourStrokePhaseAtCrankDeg` to `0-720 degCA` (`0=TDC Overlap`), drive `dynamicCompressionRatio` from curve-derived seat `IVC` (including advance/retard), and attach `analysis.valveTiming`.
- **Modify:** `src/modules/camshaft/camEngineLayout.ts` - Align Cylinder #1 `inShiftDegCam` / `exShiftDegCam` (lines 498-500) to `0/720=TDC Overlap`.
- **Modify:** `src/modules/camshaft/camExport.ts` - Add `generateValveTimingReportMarkdown`, `generateValveTimingReportJson`, and `'timing_md' | 'timing_json'` export formats.
- **Modify:** `src/components/charts/CamshaftChartsPanel.tsx` - Add `valve_timing` tab, unify `PolarTimingWheelSvg` onto `analysis.valveTiming` (dual-rev 720 CA + Crank & Cam needles), upgrade `valve_lift` with full 2-degCA numeric X-axis + click-to-scrub + Selected-Angle Inspection Strip, and fix `mechanic_blueprint` live dot.
- **Modify:** `src/three/geometry/CamshaftAssemblyModel.tsx` - Fix direct-follower valve lift (line 823) to use authoritative `valveLiftMm` so 3D matches numerical lift to `< 0.001 mm`.
- **Modify:** `src/three/viewport/CamshaftViewport.tsx` - Update snap buttons (`Overlap 0`, `Peak In`, `BDC 180`, `Fire TDC 360`), enhance live HUD with valve states, and add `Timing Report (.md/.json)` to `EXPORT_FORMATS`.
- **Modify:** `src/app/views/CamshaftStudioView.tsx` - Expose optional Exhaust Lash input (paired cleanly beside Intake Lash), wire `timingOptions` into memoized `computeCamshaftAnalysis`, and connect shared state across Viewport & Charts.
- **Modify:** `src/tests/camshaft-engineering.test.ts` - Align legacy `360=Overlap` assertions to unified `0=Overlap` / `360=Combustion` convention and verify all 51+ presets keep `criticalCount === 0`.

---

### Task 1: Phase A Audit Report, OEM FSM Exhaust Lash Data & Strict TypeScript Contracts

**Files:**
- Create: `docs/audits/2026-11-25-valve-timing-codebase-audit.md`
- Modify: `src/modules/camshaft/types.ts`
- Modify: `src/modules/camshaft/indonesiaEngineCatalog.ts`

- [ ] **Step 1: Write `docs/audits/2026-11-25-valve-timing-codebase-audit.md`**

Document verified findings for all 8 Section 3 audit items plus root-level mathematical & FSM findings (cycle reference mismatch, algebraic vs curve-derived events, exhaust lash omission, DCR advance/retard invariance bug, direct-follower 3D lift bug, 4-deg chart cursor quantization).

- [ ] **Step 2: Extend `src/modules/camshaft/types.ts` & populate FSM `exhaustValveLashMm` in `indonesiaEngineCatalog.ts`**

1. Add optional backward-compatible `exhaustValveLashMm?: number` and `closingDurationRatio?: number` to `CamshaftDesignParams`.
2. Add complete Valve Timing types (`ValveTimingDetectionMode`, `ValveTimingValidationStatus`, `FourStrokeName`, `ValveMechanicalState`, `ValveTimingOptions`, `ValveEventDetail`, `ValveCenterlineResult`, `ValveOverlapResult`, `ValveTimingSnapshot`, `ValveTimingPhaseComparison`, `ValveTimingPointInspection`, `ValveTimingAnalysis`) using unambiguous `crankAngleDeg` / `camAngleDeg` / `durationDegCA` / `liftMm` / `lsaDegCam` / `iclDegCA` / `eclDegCA` names.
3. Populate FSM-verified `exhaustValveLashMm` in `indonesiaEngineCatalog.ts` for engines whose `sourceReference` documents separate cold intake/exhaust lash (Honda BeAT `0.24`, Supra X 125 `0.17`, Vario 125 `0.24`, CB150R K56 `0.25`, MX King `0.22`, NMAX VVA `0.23`, Vario 160 `0.24`, KLX 230 `0.20`, XMAX 250 `0.23`, ZX-25R `0.25`, Honda L12B `0.28`, Suzuki K15B `0.35`, Honda L15B7 `0.29`, Mitsubishi 4N15 `0.15`).

- [ ] **Step 3: Run typecheck**

Run: `cd /root/craftlab && npm run typecheck`

---

### Task 2: Authoritative Valve Timing Kernel (`src/modules/camshaft/valveTiming.ts`) - TDD

**Files:**
- Create: `src/modules/camshaft/valveTiming.ts`
- Create: `src/tests/valve-timing.test.ts`

- [ ] **Step 1: Write failing deterministic unit tests in `src/tests/valve-timing.test.ts`**

Include deterministic numerical fixtures & real-engine edge cases:
1. **Angle Conversion & Wrapping**: negative (`-30 -> 690`), multi-cycle (`750 -> 30`, `720 -> 0`), cam/crank round-trip (`1 degCam = 2 degCA`), phase offsets.
2. **Curve-Derived Interpolated Event Detection**:
   - Sub-degree linear interpolation accuracy (`< 0.05 degCA` against analytical crossing, never nearest-sample rounding).
   - `0/720` wrap crossings (`IVO` in `[540..720)` BTDC AND **ATDC `IVO` in `(0..90]`** like Toyota 1NZ-FE `-7 deg BTDC = 7 deg ATDC`; `EVC` ATDC AND **BTDC `EVC`** on low-overlap Diesel/commuter cams!).
   - Missing crossing (`thresholdMm > peakLiftMm` or zero lift -> `available: false`, `crankAngleDeg: null`, status `'Warning'` / `'Not Evaluated'`, zero fabricated numbers).
   - Multi-crossing noisy profile detection -> flags warning with exact `crossingCount`.
   - Invalid input (`NaN`, `Infinity`, negative threshold, empty profile -> `'Invalid Input'`).
3. **Duration**: wrapped `(close - open + 720) % 720`, `durationDegCA === 2 * durationDegCam`, Seat (`0.01 mm`) vs SAE J604 (`0.1524 mm`) vs JIS (`1.00 mm`) vs SAE (`1.27 mm`).
4. **Overlap**: positive overlap across `0/720` TDC, exact zero overlap, and negative/separated events (`overlapDegCA = 0`, `hasOverlap = false`, `separationGapDegCA > 0`, clear engineering explanation).
5. **Centerlines & LSA**: symmetric lobes (`Equal-Lift Midpoint (Symmetric)`), asymmetric lobes (`closingDurationRatio = 1.12` -> `Peak-Lift Profile Centerline (Asymmetric)` with nonzero `asymmetryDegCA`), and wrapped modular LSA `((iclCycle - eclCycle + 720) % 720) / 2`.
6. **Advance & Retard**: `lobeAngularTrimDegCam` shifts IVO/IVC/EVO/EVC/ICL/ECL by exact `2 * trim degCA` while preserving Intake Duration, Exhaust Duration, Overlap, LSA, and raw lobe lift profile arrays.
7. **Valve Lift & Four-Stroke Evaluation at Any Crankshaft Angle**: `0-180 Intake`, `180-360 Compression`, `360-540 Power`, `540-720 Exhaust`, continuous fractional-angle interpolation, `camLiftMm` vs `valveLiftMm` (including rocker ratio & separate intake/exhaust lash), and `Closed / Opening Ramp / Open / Closing Ramp` state classification.

- [ ] **Step 2: Run Vitest to confirm Red**

Run: `cd /root/craftlab && npx vitest run src/tests/valve-timing.test.ts`

- [ ] **Step 3: Implement `src/modules/camshaft/valveTiming.ts` (Green)**

Implement pure, cached/memoizable calculation kernel with zero UI dependencies.

- [ ] **Step 4: Run Vitest to confirm Green**

Run: `cd /root/craftlab && npx vitest run src/tests/valve-timing.test.ts`

---

### Task 3: Integrate Kernel into `camMath.ts`, Unify 0-720 degCA Cycle & Fix DCR / 3D Follower Math

**Files:**
- Modify: `src/modules/camshaft/camMath.ts`
- Modify: `src/modules/camshaft/camEngineLayout.ts`
- Modify: `src/three/geometry/CamshaftAssemblyModel.tsx`
- Modify: `src/tests/camshaft-engineering.test.ts`

- [ ] **Step 1: Upgrade `camMath.ts` with `exhaustValveLashMm`, `closingDurationRatio`, unified `0-720 degCA`, curve-driven DCR & `analysis.valveTiming`**

1. In `synthesizeLobeProfile`: use `exhaustValveLashMm ?? valveLashMm` when `kind === 'exhaust'`, and support optional `closingDurationRatio` (default `1.0`) in `evalLobeAtLocalDeg` while keeping total event duration conserved (`betaOpen = seatDurCam / (1 + r)`, `betaClose = seatDurCam * r / (1 + r)`).
2. Align `cycleSeries720` (`0/720 = TDC Overlap`, `360 = TDC Combustion`):
   - `inLocalCamDeg = (ca - (iclDegCA + trimCA)) * 0.5`
   - `exLocalCamDeg = (ca - (720 - eclDegCA + trimCA)) * 0.5`
3. Compute `valveTiming = computeValveTimingAnalysis(params, intakeProfile, exhaustProfile, timingOptions)` and compute `seatTiming = computeValveTimingAnalysis(params, intakeProfile, exhaustProfile, { detectionMode: 'seat' })`.
4. Drive `dynamicCompressionRatio` from `seatTiming.snapshot.events.ivc.crankAngleDeg` (falling back cleanly only if unavailable) so **cam advance physically raises DCR and cam retard lowers DCR**!
5. Delegate `getFourStrokePhaseAtCrankDeg` to `evaluateValveLiftAtCrankAngle`.

- [ ] **Step 2: Align 3D Lobe Phases (`camEngineLayout.ts`) & Fix Direct-Follower Lift (`CamshaftAssemblyModel.tsx`)**

1. Update `camEngineLayout.ts:498-500` to `inShiftDegCam = params.intakeCenterlineDegCA * 0.5 + params.lobeAngularTrimDegCam` and `exShiftDegCam = 360 - eclDegCA * 0.5 + params.lobeAngularTrimDegCam`.
2. Fix `CamshaftAssemblyModel.tsx:823-824` direct-follower valve displacement to use `(inSample?.valveLiftMm ?? 0) * MM_TO_SCENE + floatInLoft` and `(exSample?.valveLiftMm ?? 0) * MM_TO_SCENE + floatExLoft` (zero `boxGeometry`).

- [ ] **Step 3: Update legacy `360=Overlap` assertions in `src/tests/camshaft-engineering.test.ts` & verify all 51+ presets**

Update cycle-origin test indices (`0=Overlap TDC`, `180=BDC Intake`, `360=Combustion TDC`, `540=BDC Power`) and verify all 51+ `CAMSHAFT_PRESETS` and 56+ `CAM_TARGET_ENGINE_PROFILES` pass with `criticalCount === 0`!

- [ ] **Step 4: Run full Vitest suite & typecheck**

Run: `cd /root/craftlab && npm run typecheck && npm test`

---

### Task 4: Valve Timing Workspace, 720 degCA Linear Diagram, Unified Polar Timing Wheel & Synchronized Lift Inspector

**Files:**
- Create: `src/components/camshaft/ValveTimingPanel.tsx`
- Modify: `src/components/charts/CamshaftChartsPanel.tsx`

- [ ] **Step 1: Create `src/components/camshaft/ValveTimingPanel.tsx`**

CraftLab-styled, mobile-first (`390px` zero overflow, zero emojis, zero em-dashes) panel reading strictly from `analysis.valveTiming`:
1. **Validation Status Strip** (`Valid` / `Warning` / `Not Evaluated` / `Invalid Input` + diagnostic notes).
2. **Timing Reference & Threshold Selector**:
   - Mode buttons: `Seat (0.01 mm)` | `Checking Height` (bound to `params.checkingLiftMm`) | `Custom Threshold` (with quick industry presets: `SAE J604 0.15 mm`, `Euro 0.10 mm`, `JIS 1.00 mm`, `SAE 1.27 mm`).
3. **Timing Overview Cards**:
   - IVO, IVC, EVO, EVC (Crank `degCA`, Cam `degCam`, signed `BTDC/ATDC/BBDC/ABDC` label, threshold, method, or `Unavailable`).
   - Intake & Exhaust Duration (`degCA` & `degCam`), Overlap (`degCA`, start-end interval, or `0 degCA` separation explanation), LSA (`degCam`), ICL (`degCA`), ECL (`degCA`), Symmetry/Asymmetry badge.
4. **720 degCA Linear Valve Timing Diagram (SVG)**:
   - `0-720 degCA` axis, `0/720` boundary, TDC (`0, 360, 720`) & BDC (`180, 540`) markers, 4-stroke bands (`Intake`, `Compression`, `Power`, `Exhaust`), separate Intake & Exhaust tracks with wrapped segments, Overlap highlight when `hasOverlap`, and clickable/scrubbable vertical crank cursor (`activeCrankDeg`).
5. **Camshaft Advance & Retard Analyzer**:
   - Controls wired directly to `params.lobeAngularTrimDegCam` (`1 degCam = 2 degCA`), **Original vs Adjusted** event & DCR comparison table, and lobe-invariance confirmation badge.

- [ ] **Step 2: Unify `PolarTimingWheelSvg` & Upgrade `Valve Lift` Tab in `src/components/charts/CamshaftChartsPanel.tsx`**

1. Add `valve_timing` tab (`Valve Timing & 720 Diagram`) to `CamshaftChartsPanel`.
2. Refactor `PolarTimingWheelSvg` to consume `analysis.valveTiming` exclusively (identical events to Linear Timing Diagram, dual-revolution `0-720 degCA` indicator, TDC/BDC labels, Overlap arc only when `hasOverlap`, **Crankshaft Needle** + **Camshaft Needle**).
3. Upgrade `valve_lift` tab: full 361-point `2 degCA` numeric X-axis `[0, 720]` (eliminating 4-deg cursor quantization), stroke boundary lines, click-to-scrub angle selection, and **Selected-Angle Live Inspection Strip** (Crank, Cam, Stroke, Intake Lift + State, Exhaust Lift + State, Peak Lifts & Peak Angles).
4. Fix `mechanic_blueprint` live dot (line 596) to use unified `0=Overlap` convention.

---

### Task 5: Viewport HUD, Exportable Valve Timing Report & Studio State Wiring

**Files:**
- Modify: `src/modules/camshaft/camExport.ts`
- Modify: `src/three/viewport/CamshaftViewport.tsx`
- Modify: `src/app/views/CamshaftStudioView.tsx`

- [ ] **Step 1: Add Valve Timing Report exports (`timing_md` & `timing_json`) to `src/modules/camshaft/camExport.ts`**

Export complete engineering timing card (Engine/Preset provenance, Angle Convention, Detection Mode & Threshold, Intake/Exhaust Lash, Validation Status, IVO/IVC/EVO/EVC, Durations, Overlap, LSA/ICL/ECL + Symmetry, Advance/Retard Original vs Adjusted + DCR delta, Peak Lift & Angles).

- [ ] **Step 2: Update `CamshaftViewport.tsx` & `CamshaftStudioView.tsx`**

1. Update `CamshaftViewport.tsx` snap buttons (`Overlap 0`, `Peak In`, `BDC 180`, `Fire TDC 360`), live 4-stroke HUD valve states, and `EXPORT_FORMATS` (`Timing Report .md / .json`).
2. Add optional `Exhaust Valve Lash` row beside `Intake Valve Lash` in `CamshaftStudioView.tsx`, and wire memoized `timingOptions` + callbacks cleanly across `CamshaftViewport` and `CamshaftChartsPanel`.

---

### Task 6: Integration Tests, Full Verification (Desktop + Mobile 390px) & Final Report

**Files:**
- Modify: `src/tests/valve-timing.test.ts`

- [ ] **Step 1: Add integration & real-OEM benchmark tests to `src/tests/valve-timing.test.ts`**

Verify:
- All 51+ OEM/Drag presets (including Toyota 1NZ-FE ATDC IVO, Mazda Skyactiv Miller late-IVC, Toyota 2GD-FTV / Mitsubishi 4N15 Diesels, Honda BeAT / Suzuki K15B distinct In/Ex lash, ZX-25R 17k RPM, V8 OHV `0.050 in`) produce accurate, NaN-free `valveTiming` results.
- Linear Timing Diagram & Polar Timing Wheel share identical event objects.
- Advancing cam increases Dynamic CR; retarding cam decreases Dynamic CR; physical lobe profile array is unchanged.
- 3D valve lift (`sampleCamProfileAtDegCam` / `CamshaftAssemblyModel` formula) matches `evaluateValveLiftAtCrankAngle` within `< 0.01 mm` across `0..720 degCA`.
- Exported JSON & Markdown Valve Timing Reports match `analysis.valveTiming`.

- [ ] **Step 2: Run complete verification gate**

```bash
cd /root/craftlab && npm run typecheck && npm run build && npm test && ! grep -rn $'\u2014' src/ index.html docs/ENGINE_DATA_MAINTENANCE.md && ! grep -rn 'boxGeometry' src/three/geometry/CamshaftAssemblyModel.tsx && npx playwright test
```

- [ ] **Step 3: Verify Desktop (`1280x800`) & Mobile (`390x844`) Live UI**

Confirm zero horizontal overflow, responsive charts/diagrams, interactive angle scrub, synced 3D valve motion, and working report download.

- [ ] **Step 4: Commit, Update Graphify & Deliver Section 22-23 Final Report**

Commit cleanly, run `graphify update /root/craftlab`, mark all 21 Acceptance Criteria (`PASS` / `FAIL` / `NOT VERIFIED`), and present the 15-section Final Report.
