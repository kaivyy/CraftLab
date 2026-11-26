# CraftLab Camshaft & Valve Timing System -- Deep Engineering Audit Report

**Audit Mode:** STRICT AUDIT ONLY (No source, configuration, dependency, lockfile, schema, test, or existing report files were modified)  
**Target Module:** CraftLab Camshaft Studio, Valve Timing System, 3D Valvetrain Assembly, and Piston ICE Integration  
**Report Date:** 2026-11-26  
**Existing Audit Report Preserved Untouched:** `docs/audits/2026-11-25-valve-timing-codebase-audit.md`

---

## Baseline Environment & Scope Record

Recorded prior to generating audit outputs:

| Baseline Item | Observed Value |
| :--- | :--- |
| Repository Path | `/root/craftlab` |
| Git Branch | `master` |
| Commit Hash | `d2772f7618068340778ed38215cad4b0a4bf970e` (`d2772f7 fix(valvetrain): align inline pentroof V-valves, direct bucket vs finger follower CAD, and bidirectional preset/custom sync`) |
| Git Status (Baseline) | `## master` with only pre-existing untracked `?? docs/superpowers/` (`git diff --stat` empty) |
| Application Runtime Status | Vite dev server active on `http://127.0.0.1:3333/` returning `HTTP/1.1 200 OK` |
| Configured `package.json` Scripts | `dev`, `build` (`tsc -b && vite build`), `preview`, `test` (`vitest run`), `test:watch`, `test:e2e` (`playwright test`), `typecheck` (`tsc --noEmit`) |
| Linter Availability Limitation | **No `lint` script exists in `package.json` and `eslint` is not installed.** Static lint verification could not be executed. |

### Discovered Camshaft & Integration File Inventory

- **Entry Points & State Management:** `src/app/views/CamshaftStudioView.tsx` (1,686 lines), `src/three/viewport/CamshaftViewport.tsx` (743 lines), `src/stores/useAppStore.ts` (1,532 lines)
- **Camshaft Profile & Dynamics Engine:** `src/modules/camshaft/camMath.ts` (1,448 lines), `src/modules/camshaft/types.ts` (499 lines)
- **Valve Timing Calculation Engine:** `src/modules/camshaft/valveTiming.ts` (1,251 lines)
- **Valvetrain Blueprint & 3D Envelope Layout:** `src/modules/camshaft/camEngineLayout.ts` (1,781 lines)
- **3D Camshaft & Valvetrain Assembly:** `src/three/geometry/CamshaftAssemblyModel.tsx` (1,852 lines)
- **Timing UI, Polar Wheel, Charts & Primitives:** `src/components/camshaft/ValveTimingPanel.tsx` (1,440 lines), `src/components/charts/CamshaftChartsPanel.tsx` (1,577 lines), `src/components/camshaft/CamshaftMeasurementTools.tsx` (1,001 lines), `src/components/ui/CadPrimitives.tsx` (884 lines)
- **Validation, Metrology, Tuning & Exports:** `src/modules/camshaft/camValidation.ts` (373 lines), `src/modules/camshaft/camMetrology.ts` (738 lines), `src/modules/camshaft/stageTuning.ts` (381 lines), `src/modules/camshaft/camExport.ts` (679 lines), `src/modules/camshaft/workshopJobSheet.ts` (231 lines)
- **Presets & Engine Catalogs:** `src/modules/camshaft/presets.ts` (984 lines), `src/modules/camshaft/indonesiaEngineCatalog.ts` (2,505 lines)
- **Piston ICE Integration Targets:** `src/three/geometry/PistonEngineModel.tsx` (5,061 lines), `src/modules/piston-engine/pistonEngine.ts`, `src/app/views/PistonEngineStudioView.tsx`, `src/three/viewport/PistonEngineViewport.tsx`, `src/three/geometry/engineKinematicsRig.ts`
- **Test Suites:** `src/tests/valve-timing.test.ts` (19 tests), `src/tests/camshaft-engineering.test.ts` (20 tests), `e2e/craftlab.spec.ts` (9 Playwright specs)

---

## A. Executive Summary

### Overall Audit Conclusion: **CONDITIONAL / PARTIAL PASS (NOT READY FOR ENGINEERING-AUTHORITATIVE CNC OR UNGUARDED PRODUCTION USE)**

CraftLab's Camshaft Studio and Valve Timing system has evolved substantially beyond a visual demo. Following earlier Phase 1 timing remediation, the core `valveTiming.ts` engine (`0/720 degCA = TDC Overlap`, `1 degCam = 2 degCA`), curve-derived bisection event detection (`0.0046 degCA` accuracy against closed-form SHM), wrap-safe duration/overlap/centerline arithmetic, advance/retard invariance (`lobeShapePreserved`), interactive 2D timing diagram, and polar timing wheel are mathematically sound and consistently integrated into the main timing panel.

However, a rigorous, independent engineering audit identified **1 Critical (P0)** and **5 High (P1)** mathematical, physical, 3D-synchronization, and robustness defects that prevent the system from serving as an authoritative powertrain engineering or CNC cam-grinding tool without remediation:

1. **Application Crash & Unsanitized Persistence/UI Inputs (`F-01`, CRITICAL):** Unvalidated enum values (`camMaterialId`, `oilGrade`, `fuelType`) trigger uncaught `TypeError` white-screen crashes (`Cannot read properties of undefined (reading 'elasticModulusGPa')`), confirmed live in Chromium via `localStorage` injection. `NaN` inputs propagate into `camEngineLayout.ts` geometries while `valveTiming.validationStatus` still reports `Valid`, and negative values (`-50 mm` in `#cam-base-dia`) persist into state and feed raw negative radii into Three.js geometry.
2. **Conjugate Cam Profile Eccentricity Sign Conflict (`F-02`, HIGH):** In `camMath.ts:546-584`, conjugate `(camXMm, camYMm)` coordinates use pitch curve offset `+eccEff sin(theta) / -eccEff cos(theta)`, while `pressureAngleDeg` and `pitchCurvatureRadiusMm` use `vp = vEff - eccEff` (opposite sign) and omit `d(eccEff)/d(theta)`. Independent geometric normal verification exposes errors up to **`19.895 deg`** on eccentric roller followers and **`11.558 deg`** on oscillating finger followers (`19` presets each), corrupting Hertzian stress and undercut metrics.
3. **3D Lever-Mechanism Displacement Ignores Lash & Over-Lifts Up to `+5.034 mm` / `+56%` (`F-03`, HIGH):** While `direct_bucket` animates lash-adjusted `valveLiftMm`, all four lever mechanisms (`finger_follower`, `seesaw_rocker`, `forked_y_rocker`, `ohv_pushrod_rocker`) compute valve travel from gross `camLiftMm`, ignoring cold valve lash (`+0.08` to `+0.40 mm` over-lift) and causing `vtwin_drag_sohc` (`mushroom_tappet` + `sohc` + `rockerArmRatio: 1.52`) to render **`13.984 / 13.072 mm`** in 3D versus **`8.950 / 8.350 mm`** in `camMath.ts` (`+5.034 / +4.722 mm`).
4. **Dual Source of Truth in `analysis.timingCard` & CSV Export (`F-04`, HIGH):** `analysis.timingCard` (`camMath.ts:735-782`) still uses symmetric closed-form algebra that ignores `lobeAngularTrimDegCam`, `closingDurationRatio`, and zero-lift availability, contaminating CSV timing card headers (`camExport.ts:205-210`) and TDC overlap danger triggers (`camMath.ts:1292`).
5. **`sampleCamProfileAtDegCam` Indexing & Wrap-Seam Bug (`F-05`, HIGH):** `Math.floor(wrapped) % profile.length` assumes `profile.length === 360`. Sampling a 720-step profile at `0 degCam` returns `0.0000 mm` at `-90 degCam`; sampling a 360-step profile at `+179.5 degCam` interpolates angles across `-180 -> +179` to `-0.5 degCam`; acceleration, jerk, coordinates, and Hertz stress are not interpolated.
6. **Disconnected Static Coil Bind & Non-Dynamic Float Simulation (`F-06`, HIGH):** `springCoilBindClearanceMm` is a manual static input completely uncoupled from valve lift; `predictedValveFloatRpm` is a quasi-static force ratio (`0.85 * F_spring / (m * |a|)`), not a dynamic ODE; and 3D valve float animation is a synthetic sine wave.

### Readiness Verdict

The module **is ready for continued development**, provided P0/P1 mathematical, synchronization, and input-validation fixes are prioritized before adding new UI features or claiming manufacturing/dynamics precision.

---

## B. Feature Verification Matrix

Allowed statuses: `PASS` | `PARTIAL` | `FAIL` | `NOT IMPLEMENTED` | `NOT VERIFIED`

| Feature | Implemented | Mathematically Correct | Physically Valid | Tested | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Cam Profile Generation -- Flat/Mushroom Tappet (`camMath.ts:539-544`) | Yes | PARTIAL | PARTIAL | Yes | **PARTIAL** |
| Cam Profile Generation -- Roller & Oscillating Followers (`camMath.ts:546-584`) | Yes | FAIL | FAIL | Yes | **FAIL** |
| Profile Sampling & Interpolation (`sampleCamProfileAtDegCam`, `camMath.ts:651-676`) | Yes | FAIL | PARTIAL | Yes | **FAIL** |
| 4-Stroke Crank/Cam Synchronization (`valveTiming.ts:44-79, 172-249`) | Yes | PASS | PASS | Yes | **PASS** |
| Curve-Derived Event Detection & Checking Height (`valveTiming.ts:345-640`) | Yes | PASS | PASS | Yes | **PASS** |
| Duration, Overlap, LSA, ICL & ECL (`valveTiming.ts:640-926`) | Yes | PASS | PASS | Yes | **PASS** |
| Legacy Timing Card & CSV Timing Header (`camMath.ts:735-782`, `camExport.ts:205-210`) | Yes | FAIL | FAIL | Yes | **FAIL** |
| Camshaft Advance & Retard Phasing (`valveTiming.ts:1136-1230`) | Yes | PASS | PASS | Yes | **PASS** |
| 720-degCA Valve Lift Curve (`cycleSeries720`, `camMath.ts:818-868`) | Yes | PASS | PARTIAL | Yes | **PASS** |
| Mechanism: `direct_bucket` (`CamshaftAssemblyModel.tsx:819-832`) | Yes | PASS | PARTIAL | Yes | **PARTIAL** |
| Mechanisms: `finger_follower`, `seesaw_rocker`, `forked_y_rocker`, `ohv_pushrod_rocker` | Yes | FAIL | FAIL | Yes | **FAIL** |
| Valve Spring Preload, Rate & Coil Bind (`camMath.ts:587-591, 1213-1233`) | PARTIAL | PARTIAL | FAIL | Yes | **FAIL** |
| Valve Float & Spring Surge Model (`camMath.ts:925-964`, `CamshaftAssemblyModel.tsx:768-781`) | PARTIAL | PARTIAL | FAIL | Yes | **PARTIAL** |
| Linear 720 Timing Diagram (`ValveTimingPanel.tsx`) | Yes | PASS | PASS | Yes | **PASS** |
| Polar Timing Wheel (`CamshaftChartsPanel.tsx:60-280`) | Yes | PASS | PASS | Yes | **PASS** |
| Engineering Charts & 2D Blueprint (`CamshaftChartsPanel.tsx:768-1420`) | Yes | PARTIAL | PARTIAL | Yes | **PARTIAL** |
| 3D Piston Clearance & Cutaway (`camEngineLayout.ts:950-983`, `CamshaftAssemblyModel.tsx:836-886`) | Yes | PARTIAL | PARTIAL | Yes | **PARTIAL** |
| Piston ICE Integration (Opt-In Linked Mode) (`PistonEngineModel.tsx:2505-2530`, `pistonEngine.ts`) | Yes | PARTIAL | PARTIAL | Yes | **PARTIAL** |
| Presets & Engine Configurations (`51` presets / `56` targets) | Yes | PASS | PARTIAL | Yes | **PARTIAL** |
| Metrology, Blueprint & Workshop Exports (`camMetrology.ts`, `camExport.ts`, `workshopJobSheet.ts`) | Yes | PARTIAL | PARTIAL | Yes | **PARTIAL** |
| Input Validation, Schema Guards & Persistence Safety (`useAppStore.ts`, `CadPrimitives.tsx`, `camMath.ts`) | PARTIAL | FAIL | FAIL | Yes | **FAIL** |
| Static Linting (`eslint`) | No | N/A | N/A | No | **NOT IMPLEMENTED** |

---

## C. Mathematical Audit

### 1. Angular Conventions & 4-Stroke Cycle Synchronization (`valveTiming.ts:44-79, 172-249`)
- **Formulas Inspected:** `normalizeCrankAngleDeg`, `crankToCamAngleDeg`, `getFourStrokeAtCrankAngle`, `evaluateValveLiftAtCrankAngle`.
- **Conventions:** `0 / 720 degCA = TDC Overlap`, `180 degCA = BDC Intake`, `360 degCA = TDC Combustion (Fire)`, `540 degCA = BDC Power`; speed ratio `1 degCam = 2 degCA` (`camDeg = crankDeg / 2`).
- **Independent Verification:** Tested across `0, 90, 180, 270, 360, 450, 540, 630, 720, -720, -360, -90, 810, 1440 degCA` on the default V8 preset:
  - `0 degCA`: `Intake` stroke, `intakeValveLiftMm = 6.183 mm`, `exhaustValveLiftMm = 5.128 mm`, `isOverlapNow = true`.
  - `360 degCA`: `Power` stroke, `intakeValveLiftMm = 0.000 mm`, `exhaustValveLiftMm = 0.000 mm`, `isOverlapNow = false`.
  - `-360 degCA` maps to `360 degCA` (`Power`); `-90 degCA` maps to `630 degCA` (`Exhaust`); `810 degCA` maps to `90 degCA` (`Intake`); `-720` and `1440 degCA` match `0 degCA` identically.
- **Discrepancy Found (`F-09d`):** At `valveTiming.ts:182`, `evaluateValveLiftAtCrankAngle` computes `const camNorm = crankToCamAngleDeg(crankNorm, 0)` instead of applying `phaseTrimDegCam`, so at `100 degCA` with `-4 degCam` advance it reports `camAngleDeg = 50.0` instead of `46.0` (while valve lifts are evaluated with the phase trim applied).

### 2. Cam Motion Laws & Profile Derivatives (`camMath.ts:175-363, 404-538`)
- **Formulas Inspected:** Six normalized rise laws on `u in [0, 1]` (`cycloidal`, `shm`, `modified_sine`, `polynomial_345`, `polynomial_4567`, `custom_spline`) mirrored across `alpha = 0` via `evalLobeAtLocalDeg` (`404-433`), with optional `closingDurationRatio` in `[0.85, 1.20]`.
- **Seat-Duration Bisection Inversion (`369-401`):** 40-step bisection solves full seat duration (`degCA`) from checking duration at `checkingLiftMm` plus `valveLashMm`. Independent verification across all 51 presets showed worst-case checking duration error of **`0.0410 degCA`** (`toyota_1trfe_innova_bensin`).
- **Mathematical Characteristics & Discrepancies (`F-07`):**
  - *Dwell-Rise-Dwell Mirroring:* Mirroring DRD laws (`cycloidal`, `modified_sine`, `polynomial_345`, `polynomial_4567`) at `u = 1` sets `y''(1) = 0`, producing **`noseAccel = 0.00 mm/rad^2`** at apex rather than negative peak deceleration typical of automotive rise-return (polynomial 2-n) cams. Furthermore, `cycloidal`, `modified_sine`, and `polynomial_345` have `y'''(1) !== 0`, creating C3 jerk sign reversals across apex (`+114.4 -> -114.4`, `+220.5 -> -220.5`, `+170.6 -> -170.6 mm/rad^3`). Only `polynomial_4567` achieves C3 continuity (`y'''(0) = y'''(1) = 0`).
  - *Asymmetric `shm` (`closingDurationRatio = 1.15`):* Because `aTh ~ 1 / betaRad^2` and `y''(1) = -pi^2/2 !== 0`, acceleration jumps across the nose (`-29.38` to `-22.20 mm/rad^2`).
  - *`custom_spline` (Fritsch-Carlson cubic Hermite, `175-278`):* C1 only. Interior knots exhibit second-derivative jumps (measured `knotYppJump = 6.40`), non-zero boundary accelerations (`y''(0) = 9.11`, `y''(1) = -4.36`), and **40.67%** central-difference numerical vs analytical acceleration deviation (`shm`: `33.26%` due to seat jump; `polynomial_4567`: `0.50%`).
  - *Zero Lash Clearance Ramp (`519-525`):* Using `activeValveMotion = valveLiftMm > 0 ? 1 : 0` without a constant-velocity quieting ramp creates an instantaneous step in valve velocity and acceleration at lash take-up and seating.

### 3. Conjugate Cam Profile Coordinates, Pressure Angle & Curvature (`camMath.ts:539-584`)
- **Flat / Mushroom Tappet (`539-544`):**
  `camX = (R_b + s) cos(theta) - v sin(theta)`, `camY = (R_b + s) sin(theta) + v cos(theta)`, `rho = R_b + s + a`, `phi = 0`. Mathematically exact for a translating flat follower.
- **Roller & Oscillating Followers (`546-584`) -- ECCENTRICITY SIGN DEFECT (`F-02`):**
  Lines `567-568` define pitch curve coordinates as:
  `xp = lc * cos(theta) + eccEff * sin(theta)`, `yp = lc * sin(theta) - eccEff * cos(theta)`.
  Differentiating w.r.t. `theta` yields radial velocity component `v_p = vEff + eccEff` (plus `+ eccEff'(theta)` terms for oscillating arms). However, line `562` sets `vp = vEff - eccEff` (opposite eccentricity sign!) for `pressureAngleDeg = atan2(vp, lc)` and `pitchCurvatureRadiusMm`.
  - Independent check comparing reported `pressureAngleDeg` and `camCurvatureRadiusMm` against exact finite-difference normals of the generated `(camXMm, camYMm)` polyline:
    - Roller (`ecc = 0 mm`): `maxPhiErr = 0.009 deg`, `maxRhoErr = 0.281 mm` (agrees).
    - Roller (`ecc = +5 mm` and `-5 mm`): **`maxPhiErr = 19.895 deg`** (`reportedPhi = 0.227 deg` vs actual geometric normal `20.122 deg`; `reportedCamRho = 333.831 mm` vs actual `275.459 mm`).
    - Oscillating `finger_follower` (`street_strip_v8_dohc`, `ecc = 0 mm` with non-zero `eccEff` from `arcShiftMm`): **`maxPhiErr = 11.558 deg`** (`reportedPhi = -16.511 deg` vs actual `-4.952 deg` at `camDeg = 18`; `reportedCamRho = 11.487 mm` vs actual `13.208 mm`).

### 4. Profile Sampling (`sampleCamProfileAtDegCam`, `camMath.ts:651-676`)
- **Defect (`F-05`):**
  - Line `659` (`Math.floor(wrapped) % profile.length`) assumes `1 deg/sample` (`steps = 360`). When sampling a `720`-step profile at `0 degCam` (`wrapped = 180`, peak lift `10.600 mm`), `i0 = 180` corresponds to `-90 degCam`, returning `camLiftMm = 0.0000 mm`.
  - When sampling a `360`-step profile at `+179.5 degCam` (`wrapped = 359.5`), `s0 = profile[359]` (`+179 degCam`) and `s1 = profile[0]` (`-180 degCam`), producing `camAngleDeg = -0.5, crankAngleDeg = -1.0` instead of `+179.5`.
  - Only `camAngleDeg`, `crankAngleDeg`, `camLiftMm`, `valveLiftMm`, `camVelMmPerRad`, `camVelMmPerDeg`, `valveVelMs`, and `contactForceN` are interpolated; acceleration, jerk, `(camXMm, camYMm)`, `springForceN`, `inertiaForceN`, and `hertzStressMPa` remain stepped at `s0`.

### 5. Valve Timing Event Detection, Duration, Overlap & Advance/Retard (`valveTiming.ts:345-1230`)
- **Curve-Derived Checking & Seat Events:** `0.5 degCA` sweep + 20-iteration bisection + linear interpolation. Against closed-form analytical SHM, error is **`0.0046 degCA`** (`exactIvoCA = 17.8366` vs `detectedIvoCA = 17.8321`).
- **Duration, Overlap & Centerlines (`640-926`):**
  - Verified wrap-safe duration `(close - open + 720) % 720`, boundary-crossing positive overlap (`720/0` seam), exact zero overlap (`220 degCA` dur / `110 degCam` LSA -> `overlap = 0.0, gap = 0.0`), and separated non-overlapping events (`200 degCA` dur / `115 degCam` LSA -> `overlap = 0.0, gap = 30.0 degCA`).
  - Dual-window overlap logic handles rare multi-window circular overlaps across 0/720.
  - Advance/retard at `-4 degCam` trim shifts IVO/IVC/EVO/EVC by exact `-8.000 degCA`, preserves `dDurIn = 0.0000`, `dOvl = 0.0000`, `dLSA = 0.0000`, keeps `intakeProfile` byte-identical, and updates DCR (`8.843 -> 9.457` at `-4 degCam`, `8.169` at `+4 degCam`).
  - *Limitation (`F-11e`):* A synthetic symmetric twin-peak (M-shaped) lobe passes with `validationStatus = 'Valid'` and `Equal-Lift Midpoint (Symmetric)` without warning the user about multi-peak lift crossings.
- **Conflicting Legacy `analysis.timingCard` (`camMath.ts:735-782`, `F-04`):** Uses static closed-form equations (`ivo = dur * 0.5 - icl`, etc.) ignoring `lobeAngularTrimDegCam`, `closingDurationRatio`, and zero-lift. Under `-4 degCam` advance, `valveTiming` updates `IVO = 38.0 BTDC, ICL = 94.0 CA`, whereas `timingCard` stays `IVO = 30.0, ICL = 102.0`. Under `closingDurationRatio = 1.15`, `valveTiming` detects asymmetric `IVO = 20.81 BTDC, IVC = 63.23 ABDC`, whereas `timingCard` stays `30.0 / 54.0`. Under zero lift (`intakeCamLiftMm = 0`), `timingCard` fabricates `IVO = 30.0, overlap = 56.0`.

### 6. Spring Force, Float, Surge, Contact Stress, EHL, Torsion & Metrology
- **Spring Force (`camMath.ts:588`):** `F = F_seat + k * valveLiftMm` (`k` in `N/mm`, `F_seat` in `N`) is algebraically exact for preload + linear rate above `s > 0.001 mm`, but `springCoilBindClearanceMm` is decoupled from valve lift (`F-06`).
- **Quasi-Static Float (`camMath.ts:925-949`):** `omega = sqrt(0.85 * localSpringForceN / (massKg * |a_neg|))` checks nose separation assuming rigid inertia and a fixed `0.85` compliance factor -- it is a quasi-static algebraic limit, NOT a dynamic ODE.
- **Spring Surge Proxy (`camMath.ts:951-963`):** Shigley `f_n = 0.5 * sqrt(k / m_active)` uses an empirical curve-fit proxy `(0.0155 * intakeValveDiaMm^2 + 0.022 * safeSeatForceN) / 1000` for active wire mass because wire diameter and coil geometry are absent.
- **Hertz Contact & Dowson-Higginson EHL (`camMath.ts:593-610, 965-985`):** Line-contact Hertzian stress and isothermal EHL equations are standard approximations within flat-tappet / crown assumptions (`R_crown = 120 mm` for mushroom tappet), but inherit `F-02` errors on eccentric rollers and oscillating followers and crash on invalid material/oil enum keys (`F-01`).
- **Slider-Crank Piston Position & PTV (`camMath.ts:746-757`, `CamshaftAssemblyModel.tsx:846-871`):** Exact kinematic slider-crank depth `x(theta)` and projected clearance `depth + deck + recess - lift * cos(valveTilt)`.

---

## D. Physical Fidelity Matrix

Classification strictly follows Section 15 definitions:
- **A:** Physically and mathematically validated within stated assumptions.
- **B:** Mathematically valid simplified engineering model.
- **C:** Kinematic visualization.
- **D:** Approximate numerical model.
- **E:** UI-only or visual placeholder.
- **F:** Incorrect or unverified.

| Feature / Submodel | Fidelity Class | Evidence & Boundary Assumptions |
| :--- | :---: | :--- |
| 4-stroke crank/cam angular kinematics (`valveTiming.ts`) | **A** | Exact modulo-720 crank/cam mapping, `0/720` TDC Overlap vs `360` TDC Fire. |
| Curve-derived valve event detection & checking height (`valveTiming.ts`) | **A** | Bisection + linear interpolation on generated curves; `0.0046 degCA` error vs SHM. |
| Wrap-safe duration, overlap, LSA, centerlines & advance/retard (`valveTiming.ts`) | **A** | Handles boundary wraps, negative/zero overlap gaps, asymmetric lobes (except twin-peak warning gap). |
| Slider-crank piston depth & geometric DCR (`camMath.ts`, `valveTiming.ts`) | **A** | Kinematic volume trapping without gas-dynamic charging/blowby effects. |
| Linear spring force equation `F = F_seat + k * lift` (`camMath.ts:588`) | **A** | Static rate + preload only (excludes solid height/coil bind and surge waves). |
| Flat-tappet conjugate profile (`camMath.ts:539-544`) & Hertz line stress | **B** | Assumes rigid body contact, zero quieting ramp, and symmetric DRD nose (`a_nose = 0`). |
| Quasi-static valve float threshold & Dowson-Higginson EHL (`camMath.ts:925-985`) | **B** | Fixed `0.85` retention factor and isothermal rigid-roller EHL; no transient dynamics or thermal film breakdown. |
| Hollow shaft torsion, Taylor Mach Z, Blair STA & GUM Type B (`camMath.ts`, `camMetrology.ts`) | **B** | Standard closed-form simplified sizing and ISO uncertainty propagation. |
| 3D `direct_bucket` valve translation & helical `scale.y` spring compression (`CamshaftAssemblyModel.tsx`) | **C** | Pure transform kinematics; zero contact mechanics or coil solid-height constraint. |
| 3D PTV piston-crown colorway cutaway (`CamshaftAssemblyModel.tsx:836-886`) | **C** | Mathematical PTV uses exact stroke while visual bore stroke compresses on 9/51 presets (`travelScale < 1`). |
| Empirical helical spring surge frequency (`camMath.ts:951-961`) | **D** | Estimates active coil mass from valve diameter and seat force without wire/coil count geometry. |
| `custom_spline` cubic Hermite kinematics (`camMath.ts:175-278`) | **D** | C1-only spline produces `40.67%` acceleration discrepancy and knot second-derivative jumps. |
| Piston ICE thermodynamic coupling (`pistonEngine.ts:1664-1714`) | **D** | Empirical VE/reversion/choke curves driven by discrete `camCoupling` snapshot. |
| 3D valve float bounce (`CamshaftAssemblyModel.tsx:768-781`) | **E** | Synthetic `0.015 * |sin(20t)| + 0.004` visual oscillation whenever `hasValveFloat` is true. |
| Static coil-bind clearance field (`types.ts:104`, `camMath.ts:1213-1233`) | **E** | Independent manual threshold uncoupled from actual valve lift or spring geometry. |
| Unused `noseRadiusTargetMm` (`types.ts:75`) | **E** | Defined on all 51 presets; ignored in synthesis, validation, and 3D geometry. |
| Stylized `pistonProx` chart trace (`CamshaftChartsPanel.tsx:776`) | **E** | Heuristic `max(0, 18 - depth)` plotted alongside lift, not true cylinder-head interference. |
| Unlinked Piston Engine Studio valve motion (`PistonEngineModel.tsx:111-125`) | **E** | Hardcoded synthetic `sin^2` windows (`[345, 585]` / `[135, 375]`) and generic Bezier lobe. |
| Roller & oscillating follower pressure angle & curvature (`camMath.ts:551-578`) | **F** | Wrong eccentricity sign on `vp` (`F-02`); errors up to `19.9 deg` / `11.6 deg`. |
| 3D lever-mechanism valve displacement (`CamshaftAssemblyModel.tsx:785-817`) | **F** | Ignores lash across all 4 lever mechanisms; `vtwin_drag_sohc` `+5.034 mm / +56%` mismatch (`F-03`). |
| Legacy `analysis.timingCard` & CSV timing header (`camMath.ts:735-782`, `camExport.ts:205-210`) | **F** | Stale under cam advance/retard, asymmetry, and zero-lift (`F-04`). |
| Non-360 / seam-wrap `sampleCamProfileAtDegCam` (`camMath.ts:651-676`) | **F** | Incorrect angle indexing for `steps !== 360` and seam interpolation error (`F-05`). |
| Linked Piston ICE 3D exhaust scaling & `+X` cam spin (`PistonEngineModel.tsx:2451, 2529-2530`) | **F** | Exhaust lift scaled by intake peak; cams rotate opposite to `CamshaftAssemblyModel` (`F-08`). |

### Preset & Engine Configuration Provenance Audit (Section 14)

- **Verified Counts:** **`51` Camshaft Presets** (`16` curated in `presets.ts` + `35` non-duplicate seeds from `41` entries in `indonesiaEngineCatalog.ts`, with `6` overlapping IDs verified at zero parameter drift: `honda_beat_110_esp`, `honda_vario_125_esp`, `honda_vario_160_esp_plus`, `suzuki_satria_f150_fi`, `kawasaki_ninja_250_ex250p`, `honda_cbr250rr_mc51`); **`56` Target Engine Profiles** (`41` Indonesian catalog engines + `15` non-radial Piston Studio presets in `camEngineLayout.ts`).
- **Measured Distributions across 51 Presets:**
  - Motion laws: `polynomial_4567: 32`, `modified_sine: 14`, `cycloidal: 4`, `polynomial_345: 1`, `shm: 0`, `custom_spline: 0`.
  - Follower types: `finger_follower: 19`, `rocker_arm: 19`, `flat_tappet: 11`, `roller_follower: 1`, `mushroom_tappet: 1`.
  - Lash & symmetry: `16` distinct exhaust lash pairs, `40` non-zero lash presets, `0` asymmetric presets (`closingDurationRatio !== 1`).
  - Journal clearance sweep across all 51 presets: `minJournalGapAll = 3.00 mm`, `totalJournalClashes = 0`.
- **Provenance Classification:**
  - *Documented Real-World FSM Quantities:* Bore, stroke, displacement, static CR, intake/exhaust valve diameters, 16 OEM cold valve lash pairs, and specific published figures (e.g., `yamaha_xmax_250` `6.98 mm` lift, `yamaha_nmax_155_vva` lobe height `32.8 mm`, `1NZ-FE` `IVO -7..33 / IVC 52..12 / Dur 225 / EVO 42 / EVC 2 / Dur 224`, `L15B7` `6.8/6.6 mm`, `K20C1` `7.37/7.23 mm`) cite Indonesian/global OEM service manuals.
  - *Representative Engineering Examples / Estimates:* For the majority of presets, checking-height durations (`1.0 / 1.27 mm`), `lsaDegCam`, `iclDegCA`, `motionLaw`, `springSeatForceN`, `springRateNPerMm`, `effectiveValvetrainMassG`, `springCoilBindClearanceMm`, `conRodLengthMm`, and `noseRadiusTargetMm` are representative engineering estimates rather than measured OEM cam-doctor lobe tables. All 10 global racing/automotive benchmarks (`presets.ts:22-602`) are engineering reference examples.
- **Invalid / Mismatched Preset Combinations:**
  - `v4_superbike_dohc` (`presets.ts:436-438`, `engineConfig: 'v4'`) references `targetEnginePresetId: 'inline_4_2000'` (`inline_4` layout).
  - `vtwin_drag_sohc` (`presets.ts:488-544`) pairs `valvetrainArch: 'sohc'`, `followerType: 'mushroom_tappet'`, and `rockerArmRatio: 1.52`, causing `camMath.ts:450` to force `ratio = 1.0` while `camEngineLayout.ts:217` generates a `1.52:1` 3D seesaw rocker (`+5.034 mm` 3D error).

---

## E. Data Flow and Architecture

### Dependency Flow Map

```text
useAppStore.camshaftParams (persisted in localStorage['craftlab.camshaftParams.v1'], unvalidated)
  + CamshaftStudioView local UI state (manualCrankDeg, unitSystem, sourceTab)
  |
  +---> computeCamshaftAnalysis(params, timingOptions)  [camMath.ts]
  |       |--> synthesizeLobeProfile('intake' / 'exhaust', 360)
  |       |      |-- motion laws + bisection + conjugate curve + static spring/Hertz
  |       |--> computeValveTimingAnalysis(...)            [valveTiming.ts]  <== AUTHORITATIVE TIMING
  |       |      |-- 720-cycle curve sweep, checking/seat events, DCR, overlap, LSA, ICL/ECL
  |       |--> buildCamTimingCard(...)                    [camMath.ts:735-782] <== STALE LEGACY FORMULA
  |       |--> cycleSeries720 (0..720 @ 2 degCA) + dynamics + dangers (mixes timingCard & dynamics)
  |
  +---> Consumers:
  |       |-- ValveTimingPanel + LinearTimingDiagram720Svg      <-- reads analysis.valveTiming
  |       |-- PolarTimingWheelSvg (CamshaftChartsPanel)         <-- reads analysis.valveTiming
  |       |-- CamshaftChartsPanel (Lift / Vel-Accel / Blueprint)<-- reads profiles & cycleSeries720
  |       |-- CamshaftViewport + CamshaftAssemblyModel          <-- sampleCamProfileAtDegCam + camEngineLayout
  |       |-- camExport <-> workshopJobSheet (CIRCULAR)         <-- MD/JSON use valveTiming; CSV header uses timingCard
  |
  +---> Piston ICE Integration (Opt-In via syncCamToPiston -> linkedCamToPiston: true)
          |-- PistonEngineModel.tsx: linked => live computeCamshaftAnalysis + evaluateValveLiftAtCrankAngle;
          |                          unlinked => synthetic sin^2 fallback + Bezier lobe
          |-- pistonEngine.ts: reads static snapshot pistonEngineParams.camCoupling (NOT auto-updated on edits)
```

### Identified Architectural & Source-of-Truth Conflicts

1. **Dual Timing Source (`F-04`):** `ValveTimingPanel`, `PolarTimingWheelSvg`, `CamshaftViewport` HUD, and MD/JSON timing reports consume `analysis.valveTiming`; meanwhile `camExport.ts:205-210` CSV headers and `buildCamDangerReport` overlap checks (`camMath.ts:1292`) consume legacy `analysis.timingCard`.
2. **Dual Rocker-Ratio Interpretation (`F-03`, `F-09c`):** `camMath.ts:449-454` overrides `ratio = 1.0` for `flat_tappet`, `mushroom_tappet`, and OHC `roller_follower`, whereas `camEngineLayout.ts:217, 241`, `camExport.ts:386, 450`, `workshopJobSheet.ts:73`, and `CamshaftStudioView.tsx:1584` display/build using raw `params.rockerArmRatio`.
3. **Piston ICE `camCoupling` Split-Brain (`F-08c`):** Enabling "Sync to Piston ICE" makes `PistonEngineModel.tsx` recompute live 3D `camAnalysis` from `camshaftParams`, while `pistonEngineParams.camCoupling` (driving VE, reversion, choke, torque, and power in `pistonEngine.ts`) stays frozen at its click-time snapshot whenever `camshaftParams` changes afterward (`useAppStore.ts:1218-1242`).
4. **Multiple Crank-Angle Clocks (`F-10`):** `CamshaftStudioView` stores `manualCrankDeg` React state and writes `craftlab.camshaftUi.v1` to `localStorage` via `useEffect`, while `CamshaftAssemblyModel` runs `liveCrankDegRef` inside `useFrame` and emits back at up to `12.5 Hz` (`>= 0.08 s`). `PistonEngineModel` maintains its own `crankDegRef`.
5. **Circular Module Dependency (`F-09a`):** `src/modules/camshaft/camExport.ts:10` imports `downloadWorkshopJobSheet` from `./workshopJobSheet`, while `src/modules/camshaft/workshopJobSheet.ts:2` imports `generateValveTimingReportMarkdown` from `./camExport`.
6. **Missing Runtime Schema Validation (`F-01`):** `zod` (`^3.23.8`) is installed in `package.json`, yet `loadSavedCamshaftParams` (`useAppStore.ts:164-173`) spreads raw `JSON.parse` output with no schema validation.

---

## F. 3D Consistency

### Mechanism-by-Mechanism Displacement Audit (`CamshaftAssemblyModel.tsx:766-834`, `camEngineLayout.ts:210-390`)

Independent verification evaluated peak valve lift across presets covering all five mechanisms (note: `seesaw_rocker` and `forked_y_rocker` use the same `isLeverStyle` animation branch with per-preset arm lengths):

| Mechanism / Preset | Math Peak Valve Lift In / Ex (mm) | 3D Rendered Peak Drop In / Ex (mm) | Discrepancy In / Ex (mm) | Root Cause |
| :--- | :---: | :---: | :---: | :--- |
| `direct_bucket` (e.g. Ninja 250 / CBR250RR) | `7.220 / 6.820` | `7.220 / 6.820` (along tilted axis) | `0.000` axial (tilted stem vertical projection unscaled by `cos(tilt)`) | Reads lash-adjusted `valveLiftMm` (`819-826`), ignores `cos(tilt)` on `1314`. |
| `seesaw_rocker` (`honda_beat_110_esp`, 1.40:1) | `5.905 / 5.325` | `5.985 / 5.565` | `+0.080 / +0.240` | Lever branch uses `camLiftMm` (`766`), omitting `0.08 / 0.24 mm` lash. |
| `seesaw_rocker` (`vtwin_drag_sohc`, `mushroom_tappet` + `1.52`) | `8.950 / 8.350` | `13.984 / 13.072` | **`+5.034 / +4.722 (+56%)`** | Math overrides `ratio=1.0`; `camEngineLayout:217` builds `1.52:1` seesaw rocker & omits `0.25 mm` lash. |
| `forked_y_rocker` (`honda_vario_160_esp_plus`, 1.24:1) | `7.068 / 6.592` | `7.168 / 6.832` | `+0.100 / +0.240` | Lever branch omits `0.10 / 0.24 mm` lash. |
| `ohv_pushrod_rocker` (`drag_pro_v8_ohv`, 1.65:1) | `17.620 / 17.110` | `18.020 / 17.510` | `+0.400 / +0.400` | Lever branch omits `0.40 mm` lash; pushrod translates strictly linearly in Y (`1049-1078`) while rocker arm swings on an arc. |
| `finger_follower` (ratio < `1.12` or large lift) | `cam * r - lash` | `(cam/dCam) * dVal` (`dVal = dCam*max(1.12, r)`) | Over-lift by lash + `1.12` clamp + `sinAlpha <= 0.85` saturation | `camEngineLayout:373` clamps `>=1.12`; `CamshaftAssemblyModel:785` clamps `inSinAlpha <= 0.85`. |

### Additional 3D Consistency Findings

- **3D Piston Travel Compression (`camEngineLayout.ts:959-983`, `F-09e`):** On **9 of 51 presets**, the visual cylinder cutaway scales piston stroke below `1:1` to keep the bore clear of the crank gear envelope (`v4_superbike_dohc` `travelScale = 0.361`, `boxer6_gt3_dohc` `0.665`, `street_strip_v8_dohc` `0.712`, `v12_na_gt_dohc` `0.731`, `v10_5200_track_dohc` `0.775`, `drag_pro_v8_ohv` `0.869`, `honda_crf250l_rally` `0.885`, `honda_cb150r_cbr150r_k56` `0.904`, plus one additional preset). Meanwhile, numerical PTV warning colors (`CamshaftAssemblyModel.tsx:861-885`) compute clearance against full unscaled `depthMm`, creating visual-vs-telemetry inconsistency on those 9 presets.
- **Linked Piston ICE 3D Mismatches (`PistonEngineModel.tsx:2451-2530`, `F-08`):**
  1. Exhaust valve displacement uses `const liftEx = fEx * maxLift` (`2530`), where `maxLift` is shared with intake instead of exhaust peak lift (`exhaustPeakValveLiftMm`), inflating rendered exhaust lift whenever `exhaustPeak < intakePeak` (e.g., Ninja 250 renders `7.22 mm` visual scaling on exhaust instead of `6.82 mm`).
  2. Camshaft rotation uses `camIn.rotation.x = +theta * 0.5` (`2451`), opposite to `CamshaftAssemblyModel.tsx:932` (`-degCam * DEG_TO_RAD`), causing linked asymmetric `createMillimeterLobeGeometry` lobes to rotate backward relative to opening/closing flanks.
- **Frame Time & Multi-Cylinder Scope:** `CamshaftAssemblyModel.tsx:914` uses frame-rate-independent `dt = Math.min(0.05, delta)` rather than a fixed FPS assumption, and `usePageVisibility` pauses rendering when backgrounded. However, `CamshaftAssemblyModel.tsx:1683-1689` instantiates moving follower/valve cutaways only for Bank 0 Cyl #1 (and Bank 1 Cyl #2 on dual-bank V/Boxer engines), leaving remaining cylinders' lobes visually unadorned.

---

## G. Test Results & Verification Summary

### 1. Project Automated Verification Suites (Executed After Final Inspection, Clean Git Tree)

| Check | Exact Command | Result | Key Observed Output / Notes |
| :--- | :--- | :---: | :--- |
| TypeScript Check | `cd /root/craftlab && npm run typecheck` | **PASS** | `tsc --noEmit` exited `0` (0 errors). |
| Unit & Integration Tests | `cd /root/craftlab && npm test` | **PASS** | `vitest run`: `7 test files passed (7)`, **`70 tests passed (70)`** in `11.63s` (`camshaft-engineering.test.ts`: 20, `valve-timing.test.ts`: 19, `aircraft-engineering.test.ts`: 15, `three-geometry.test.ts`: 8, `unit-system.test.ts`: 4, `formula-engine.test.ts`: 3, `ui-integration.test.tsx`: 1). Stderr warning: `Multiple instances of Three.js being imported`. |
| Production Build | `cd /root/craftlab && npm run build` | **PASS** | `tsc -b && vite build`: `3707 modules transformed`, built in `17.21s`. Large chunk warnings (`>500 kB`): `index` `1,384.96 kB` (`358.16 kB` gzip), `three` `1,149.77 kB` (`324.78 kB` gzip), `simulation.worker` `790.73 kB`, `math` `633.32 kB`, `charts` `428.83 kB`, CSS `43.31 kB`. |
| End-to-End Browser Suite | `cd /root/craftlab && npx playwright test` | **PASS** | **`9 passed (2.9m)`** against `vite preview` (`127.0.0.1:4173`, Chromium SwiftShader): covers Desktop nav, F110, Micro-Jet, F-22, Mobile `390px` & Tablet `820px`, Piston & Electric Studios, Camshaft Designer Desktop & Mobile, Sync to Piston ICE flow, and Unobstructed 3D Canvas & HUD Rails. |
| Static Linter | N/A | **NOT EXECUTED** | Limitation: `package.json` defines no `lint` script and `eslint` is not installed. |

### 2. Independent Numerical & Edge-Case Verification Scripts
Three standalone `esbuild` verification scripts (executed in `/tmp` against project TypeScript modules and deleted immediately afterward without altering source files) tested:
- **Angle Sweep (`0..720`, negatives `-720, -360, -90`, `>720` `810, 1440`):** Confirmed exact 4-stroke wrap and `0 vs 360` distinction in `valveTiming.ts`; uncovered phase omission in `camAngleDeg` (`F-09d`).
- **Timing Cases:** Exact analytical SHM checking-height match (`0.0046 degCA`), symmetric/asymmetric (`1.15`) curves, zero-overlap (`0.0 CA`), separated `30.0 CA` gap, 720-boundary crossing, zero-lift availability (`available: false`), advance/retard (`-4 / +4 degCam`), and all 51 presets (`0.0410 degCA` max duration inversion error); exposed `timingCard` divergence (`F-04`) and twin-peak silent `Valid` (`F-11e`).
- **Conjugate Profile, Sampling & 5-Mechanism 3D Match:** Exposed `19.895 deg` / `11.558 deg` pressure-angle error (`F-02`), non-360 / `+179.5` sampling errors (`F-05`), `40.67%` `custom_spline` accel discrepancy (`F-07`), and `vtwin_drag_sohc` `+5.034 mm` 3D error (`F-03`).
- **Input Fuzzing & Benchmark:** Confirmed uncaught `TypeError` on invalid enums, `NaN` layout contamination (`F-01`), and solver throughput of `78.35 ms` across `100` full `computeCamshaftAnalysis` evaluations (**`0.78 ms/call`**).

### 3. Live Chromium Browser Audit (`1440x900` Desktop & `390x844` Mobile against `http://127.0.0.1:3333/`)
- **Performance & Memory:** Initial load `2,112 ms`; Camshaft Studio nav + WebGL canvas `1,607 ms`; rapid 10-step crank slider scrub `790 ms`; desktop JS heap `93.6 MB used / 145.3 MB total`; `0` console errors and `0` page errors during normal usage.
- **Interactive Controls Confirmed Live:** `0 vs 360 degCA` HUD updates cleanly (`at0_hasOverlapOrIntake: true`, `at360_differsFrom0: true`), `Adv 4 Cam` updates DOM timing values live (`advBtnChangedDom: true`), `PolarTimingWheelSvg` renders on tab click (`polarSvgCountAfterTab: 1`), `-1` custom threshold displays explicit warning (`negCustomThresholdWarningVisible: true`), and switching to Ninja 250 during active 2:1 playback completes without errors.
- **Live Defects Reproduced:**
  - `localStorage['craftlab.camshaftUi.v1']` written synchronously during 2:1 playback (`2` writes measured in `2,000 ms` under software SwiftShader throttling; code rate cap `0.08 s` yields up to `~12.5 writes/sec` on 60 FPS hardware).
  - Typing `-50` into `#cam-base-dia` persists `baseCircleDiameterMm: -50` to `localStorage['craftlab.camshaftParams.v1']`.
  - Injecting `camMaterialId: "unobtanium"` into `localStorage['craftlab.camshaftParams.v1']` crashes Camshaft Studio to a blank page (`corruptEnumHasCanvas: false`, `3x TypeError: Cannot read properties of undefined (reading 'elasticModulusGPa')`).
- **Mobile `390x844`:** `scrollWidth === innerWidth === 390` (`docOverflowX: 0`), 3D canvas bounds `{ x: 0, y: 295, w: 390, h: 260 }`, `0` console/page errors; `13 / 31` visible buttons measure `< 32 px` (e.g., reset buttons `min-h-[24px] min-w-[24px]` at `CadPrimitives.tsx:805`).
- **Hardware Limitation:** Automated browser runs used Chromium SwiftShader software WebGL; real mobile GPU frame pacing and thermal VRAM eviction behavior are not verified.

---

## H. Critical Findings

### F-01: Uncaught Crash on Invalid Enum Inputs, Unvalidated Persistence, `NaN` Propagation & Unclamped Negative UI Inputs
- **Severity:** `CRITICAL`
- **Affected Files & Lines:** `src/modules/camshaft/camMath.ts:966, 969`; `src/modules/camshaft/camValidation.ts:96-97`; `src/modules/camshaft/camEngineLayout.ts:230-555, 865-955`; `src/stores/useAppStore.ts:164-173`; `src/components/ui/CadPrimitives.tsx:818-821`; `src/three/geometry/CamshaftAssemblyModel.tsx:476, 484`
- **Actual Behavior:** Invalid `camMaterialId`, `oilGrade`, or `fuelType` keys throw uncaught `TypeError` crashing the React tree to a blank screen. `NaN` dimensions (`boreMm`, `lobeWidthMm`, `baseCircleDiameterMm`, `rollerRadiusMm`) yield `NaN` layout geometry (`maxShaftLengthMm`, `closedValveBridgeMm`, `envBoreTopY`) while `valveTiming.validationStatus` remains `Valid`. Typing `-50` into `#cam-base-dia` stores `-50` directly; `camMath.ts` silently clamps it to plausible numbers (`peakHertz = 2078 MPa`, `floatRpm = 9926 RPM`) while `CamshaftAssemblyModel.tsx:476` passes negative `rBase = -0.105` to Three.js geometry.
- **Expected Behavior:** Persistence deserialization, calculation inputs, and UI numeric fields reject/quarantine invalid enums, `NaN`/`Infinity`, and non-physical dimensions (`<= 0` diameters/widths) with explicit validation errors rather than crashing or fabricating metrics.
- **Technical Explanation:** `loadSavedCamshaftParams` spreads unvalidated `JSON.parse` output; `camMath.ts:966, 969` and `camValidation.ts:96-97` perform unchecked dictionary indexing (`CAM_MATERIALS[id]`, `CAM_OIL_VISCOSITY_PA_S_AT_100C[id]`, `CAM_FUEL_CHEMISTRY[id]`) without fallback; `NumberInputRow` passes `parseFloat` without checking `[min, max]` or sign.
- **Reproduction Steps:** (1) Set `camMaterialId: "unobtanium"` in `localStorage['craftlab.camshaftParams.v1']` and navigate to Camshaft Studio -> blank screen with 3 `TypeError`s. (2) Type `-50` into `#cam-base-dia` and check `localStorage` -> `baseCircleDiameterMm: -50`.
- **Engineering Consequences:** Permanent app crash until user clears browser storage; silent corrupted geometry in 3D exports and workshop sheets; misleading numbers from clamped negative inputs.
- **Recommended Correction:** Validate loaded `localStorage` state with `zod` (falling back to safe defaults), guard all dictionary lookups with explicit error/fallback checks, fail validation explicitly (`Available: false` / danger banner) on `NaN`, `Infinity`, or `<= 0` critical dimensions, and enforce clamping/validation in `NumberInputRow`.
- **Suggested Regression Test:** Unit test passing `NaN`, `Infinity`, `-50`, `0`, and `'unobtanium'` into `computeCamshaftAnalysis`, `buildCamshaftAssemblySpec`, and `evaluateCamshaftHealth`, asserting zero thrown exceptions and explicit validation errors; Playwright test verifying `-50` in `#cam-base-dia` cannot corrupt stored geometry.

### F-02: Conjugate Cam Profile Eccentricity Sign Conflict Between Coordinates and Pressure Angle / Curvature
- **Severity:** `HIGH`
- **Affected Files & Lines:** `src/modules/camshaft/camMath.ts:551-578`
- **Actual Behavior:** On roller and oscillating followers with non-zero `eccEff` (`followerOffsetMm !== 0`, `finger_follower`, or `rocker_arm`), `pressureAngleDeg` and `pitchCurvatureRadiusMm` diverge from the geometric normal of the generated `(camXMm, camYMm)` contour by up to **`19.895 deg`** (roller `ecc = +-5 mm`) and **`11.558 deg`** (`finger_follower` with `ecc = 0`).
- **Expected Behavior:** `pressureAngleDeg`, `pitchCurvatureRadiusMm`, and `camCurvatureRadiusMm` must match the exact mathematical tangent/normal of `(camXMm, camYMm)` (`< 0.1 deg` numerical difference).
- **Technical Explanation:** Pitch curve `(xp, yp) = (lc cos(theta) + eccEff sin(theta), lc sin(theta) - eccEff cos(theta))` has radial derivative `(vEff + eccEff)` (plus `d(eccEff)/d(theta)` when oscillating), whereas line `562` evaluates `vp = vEff - eccEff` (wrong eccentricity sign) and omits `d(eccEff)/d(theta)`.
- **Reproduction Steps:** Run `synthesizeLobeProfile` with `roller_follower` + `followerOffsetMm = 5` or `street_strip_v8_dohc` (`finger_follower`), then compute `atan2` normal angle from finite differences of `(camXMm, camYMm)`. Compare at `camDeg = 18 deg`: reported `-16.511 deg` vs actual geometric `-4.952 deg`.
- **Engineering Consequences:** Hertz contact stress, undercut detection (`rho_pitch <= R_roller`), blueprint safe/warning coloring, and CSV pressure-angle reports are wrong across all 19 finger-follower presets, all 19 rocker-arm presets, and any eccentric roller design.
- **Recommended Correction:** Re-derive exact velocity `(dxp/dtheta, dyp/dtheta)` and curvature directly from the parameterized pitch vector `P(theta)` (including `d(eccEff)/dtheta` for oscillating arms) so `vp`, `pressureAngleDeg`, `pitchCurvatureRadiusMm`, and `(camXMm, camYMm)` share one consistent derivation.
- **Suggested Regression Test:** Assert `< 0.05 deg` maximum difference between reported `pressureAngleDeg` and finite-difference geometric normal of `(camXMm, camYMm)` across `ecc = {-5, 0, +5}` and both oscillating follower types.

### F-03: 3D Lever-Mechanism Valve Displacement Ignores Lash and Over-Lifts Up to `+5.034 mm` (`+56%`)
- **Severity:** `HIGH`
- **Affected Files & Lines:** `src/three/geometry/CamshaftAssemblyModel.tsx:766, 785-817, 1049-1078, 1314`; `src/modules/camshaft/camEngineLayout.ts:216-225, 241, 360-385`; `src/modules/camshaft/camMath.ts:449-454`; `src/modules/camshaft/presets.ts:527-529`
- **Actual Behavior:** All four lever mechanisms (`finger_follower`, `seesaw_rocker`, `forked_y_rocker`, `ohv_pushrod_rocker`) drive 3D valve translation `inLeverValY` directly from gross `inCamRawY` without subtracting valve lash, over-lifting by `valveLashMm`. Worse, `vtwin_drag_sohc` renders **`13.984 / 13.072 mm`** in 3D while math computes **`8.950 / 8.350 mm`** (`+5.034 / +4.722 mm`). Additionally, `finger_follower` clamps `dVal = dCam * Math.max(1.12, params.rockerArmRatio)`, tilted valves translate uncompensated along their tilted stem axis, and OHV pushrods translate linearly in Y without tracking the rocker arm's arc.
- **Expected Behavior:** Rendered vertical valve displacement at the cylinder axis matches `sample.valveLiftMm` identically across all 5 mechanisms, respecting valve lash and true effective rocker ratio.
- **Technical Explanation:** `direct_bucket` reads `inSample.valveLiftMm` (`819-820`), whereas `animateBankRefs` (`785-788`) computes `inLeverValY = inDValveLever * min(0.85, inCamY / inDCamLever)` from `inSample.camLiftMm`. Meanwhile `camEngineLayout.ts:217` triggers `seesaw_rocker` whenever `sohc && rockerArmRatio > 1.05`, conflicting with `camMath.ts:450` forcing `ratio = 1.0` on `mushroom_tappet`.
- **Reproduction Steps:** Select `vtwin_drag_sohc` (`Beat 110`, `Vario 160`, or `drag_pro_v8_ohv`), rotate to intake peak (`104 degCA`), and compare `analysis.timingCard.intakePeakValveLiftMm` (`8.950 mm`) with `inLeverValY / MM_TO_SCENE` (`13.984 mm`).
- **Engineering Consequences:** Misleads users visually into seeing `+56%` more valve travel and extra PTV clearance intrusion than calculated.
- **Recommended Correction:** Drive 3D lever valve drop strictly from `inSample.valveLiftMm` (compensating for `cos(valveTilt)`), back-solve rocker rotation angle `asin((valveLift / dValveLever))` when active (keeping lash contact clearance gap visible at base circle), and unify `camMath` / `camEngineLayout` rules on SOHC `mushroom_tappet` + `rockerArmRatio > 1.0`.
- **Suggested Regression Test:** Assert rendered peak 3D valve lift equals `analysis.timingCard.intakePeakValveLiftMm` within `0.02 mm` across presets representing all 5 mechanisms including `vtwin_drag_sohc`.

### F-04: Dual Source of Truth -- `analysis.timingCard` and CSV Export Ignore Phase Trim, Asymmetry & Zero-Lift
- **Severity:** `HIGH`
- **Affected Files & Lines:** `src/modules/camshaft/camMath.ts:735-782, 1292`; `src/modules/camshaft/camExport.ts:205-210`
- **Actual Behavior:** `analysis.timingCard` still computes `ivoAtCheckDegCA`, `ivcAtCheckDegCA`, `evoAtCheckDegCA`, `evcAtCheckDegCA`, `overlapAtCheckDegCA`, `iclDegCA`, and `eclDegCA` via symmetric algebraic shortcuts (`dur * 0.5 - icl`, etc.). Setting `lobeAngularTrimDegCam = -4` leaves `timingCard` and CSV timing headers frozen at baseline; setting `closingDurationRatio = 1.15` leaves `IVO`/`IVC` symmetric; setting `intakeCamLiftMm = 0` still reports `IVO = 30.0`, `overlap = 56.0` (which triggers `buildCamDangerReport` at `camMath.ts:1292`).
- **Expected Behavior:** `analysis.timingCard` and CSV headers derive exclusively from `analysis.valveTiming` (`checking_height` snapshot), or `timingCard` legacy event fields are removed/populated directly from `valveTiming`.
- **Technical Explanation:** When `valveTiming.ts` was added as the authoritative timing engine, `buildCamTimingCard` (`735-782`) retained pre-refactor arithmetic and remained wired to `camExport.ts:205` and `camMath.ts:1292`.
- **Reproduction Steps:** Compute `computeCamshaftAnalysis` with `lobeAngularTrimDegCam: -4` or `intakeCamLiftMm: 0`; compare `analysis.valveTiming.snapshot` vs `analysis.timingCard` and CSV line 3-4 headers.
- **Engineering Consequences:** Exported CNC/Cam-Doctor CSV card headers contradict the Studio UI, JSON report, Markdown report, and 2D/polar diagrams whenever cam timing is degreed or asymmetric.
- **Recommended Correction:** Populate `analysis.timingCard` event metrics and `buildCamDangerReport` overlap checks directly from `analysis.valveTiming` (using `null` / `N/A` when `available === false`).
- **Suggested Regression Test:** Verify `generateCamshaftCSV` header `IVO/IVC/EVO/EVC/ICL/ECL/Overlap` strings match `analysis.valveTiming.snapshot` under `-4 degCam` trim, `closingDurationRatio = 1.15`, and `intakeCamLiftMm = 0`.

### F-05: `sampleCamProfileAtDegCam` Indexing Defect for Non-360 Profiles & Seam Wrap Corruption
- **Severity:** `HIGH`
- **Affected Files & Lines:** `src/modules/camshaft/camMath.ts:651-676`
- **Actual Behavior:** (1) Sampling any profile with `profile.length !== 360` (e.g., `steps = 720`) maps `0 degCam` (`wrapped = 180`) to index `180` (`-90 degCam`), returning `camLiftMm = 0.0000 mm` instead of peak lift. (2) Sampling `+179.5 degCam` interpolates `camAngleDeg` between `profile[359]` (`+179`) and `profile[0]` (`-180`), returning `camAngleDeg = -0.5, crankAngleDeg = -1.0`. (3) Acceleration, jerk, `(camXMm, camYMm)`, `springForceN`, `inertiaForceN`, and `hertzStressMPa` are not interpolated (stepped at `s0`).
- **Expected Behavior:** Sampling works seamlessly for any `profile.length >= 2`, wraps periodic `camAngleDeg`/`crankAngleDeg` cleanly at `+-180 / +-360`, and linearly interpolates all numeric fields.
- **Technical Explanation:** `wrapped` is computed in degrees `[0..360)`, then indexed directly (`Math.floor(wrapped) % profile.length`) instead of scaling `idxFloat = (wrapped / 360) * profile.length`. No circular unwrapping (`s1.camAngleDeg = s0.camAngleDeg + step`) is applied across index `length - 1 -> 0`.
- **Reproduction Steps:** Call `sampleCamProfileAtDegCam(synthesizeLobeProfile(params, 'intake', 720), 0)` -> returns `{ camAngleDeg: -90, camLiftMm: 0 }`; call `sampleCamProfileAtDegCam(prof360, 179.5)` -> returns `{ camAngleDeg: -0.5 }`.
- **Engineering Consequences:** Breaks any caller requesting higher angular resolution (`720` or `1440` steps for CAD/CNC), and returns wrong angle metadata in the `+179..+180 degCam` seam zone.
- **Recommended Correction:** Scale index by `profile.length / 360`, return `{ ...s0, camAngleDeg: signedLobeDegCam, crankAngleDeg: ... }` directly from normalized input angle, and interpolate all scalar profile fields (wrapping `(camXMm, camYMm)` cleanly).
- **Suggested Regression Test:** Test `sampleCamProfileAtDegCam` at `steps = 360` and `steps = 720` for angles `0, +179.5, -179.5, -180, +180`.

### F-06: Static Coil Bind Input Disconnected From Lift; Quasi-Static Float & Synthetic 3D Float Animation
- **Severity:** `HIGH`
- **Affected Files & Lines:** `src/modules/camshaft/camMath.ts:587-591, 926-963, 1213-1233`; `src/app/views/CamshaftStudioView.tsx:1371-1381`; `src/three/geometry/CamshaftAssemblyModel.tsx:768-781`
- **Actual Behavior:** Increasing `intakeCamLiftMm` from `5.0 mm` to `15.0 mm` (`8.1 -> 25.1 mm` valve lift) leaves `hasCoilBind: false` unchanged because `springCoilBindClearanceMm` is an independent manual input. `predictedValveFloatRpm` solves a quasi-static inequality (`0.85 * F_spring / (m * |a|)`) without mass-spring ODE dynamics, spring surge frequency uses a diameter-based mass proxy, and 3D valve float renders a synthetic `0.015 * |sin(20t)|` oscillation.
- **Expected Behavior:** Coil bind clearance derives dynamically from (`installedHeight - solidHeight - peakValveLiftMm`), and UI/docs explicitly distinguish quasi-static float estimates from dynamic time-domain simulation.
- **Technical Explanation:** `CamshaftDesignParams` lacks `springInstalledHeightMm`, `springSolidHeightMm`, `springFreeLengthMm`, `springWireDiaMm`, and `springActiveCoils`, so `buildCamDangerReport` (`1213`) only compares the static slider value against `1.0` / `1.5 mm`.
- **Reproduction Steps:** Raise `#cam-in-lift` from `10.6 mm` to `20.0 mm` in UI; observe coil bind status remains safe while `valveLiftMm` doubles.
- **Engineering Consequences:** Users may exceed physical spring travel without triggering a coil-bind danger alert, or misinterpret the 3D sine bounce and quasi-static float threshold as a full valvetrain dynamic bounce ODE.
- **Recommended Correction:** Add physical spring height parameters (`installedHeightMm`, `solidHeightMm`) and compute `actualCoilBindClearanceMm = installedHeightMm - peakValveLiftMm - solidHeightMm` (keeping or migrating legacy manual override clearly labeled); document `predictedValveFloatRpm` as quasi-static.
- **Suggested Regression Test:** Assert increasing valve lift reduces computed coil-bind clearance 1:1 and triggers `coil_bind` danger when clearance `< 1.0 mm`.

### F-07: Dwell-Rise-Dwell Zero Nose Acceleration, `custom_spline` C2 Jumps, Zero Lash Ramp & Unused `noseRadiusTargetMm`
- **Severity:** `MEDIUM`
- **Affected Files & Lines:** `src/modules/camshaft/camMath.ts:175-363, 404-433, 519-525`; `src/modules/camshaft/types.ts:75`
- **Actual Behavior:** Mirroring DRD curves (`cycloidal`, `modified_sine`, `polynomial_345`, `polynomial_4567`) at `u = 1` sets `noseAccel = 0.00 mm/rad^2` at apex and produces C3 nose jerk jumps on three laws; asymmetric `shm` jumps acceleration across apex; `custom_spline` is C1 only (`knotYppJump = 6.40`, `40.67%` central-diff acceleration error); mechanical lash > 0 has no quieting ramp (`activeValveMotion` step); `noseRadiusTargetMm` (populated on all 51 presets) is completely unused.
- **Expected Behavior:** Automotive cam laws include rise-return acceleration profiles with continuous negative nose deceleration, optional clearance ramps for solid-lifter lash, C2-smooth splines (or documented C1 limit), and either enforce/report `noseRadiusTargetMm` vs actual apex `camCurvatureRadiusMm` or drop the field.
- **Technical Explanation:** Generic text-book DRD equations (`s(0)=0, s'(0)=s'(1)=s''(0)=s''(1)=0`) designed for indexing machinery are used as single-dwell cam half-lobes, and Fritsch-Carlson Hermite splines guarantee monotonicity/C1 only.
- **Reproduction Steps:** Inspect `intakeProfile` around index `180` (`0 degCam`) for `polynomial_4567`, `cycloidal`, `shm` (`closingDurationRatio = 1.15`), and `custom_spline`.
- **Engineering Consequences:** Peak negative acceleration occurs on flanks rather than cam nose for 4/6 laws, distorting nose float kinematics vs real automotive cams, and `noseRadiusTargetMm` gives false confidence that nose radius targets are respected.
- **Recommended Correction:** Add a true rise-return automotive polynomial law option, optional seating/opening clearance ramp (`mm/deg`), natural cubic/B-spline C2 option, and wire `noseRadiusTargetMm` into cam validation warnings.
- **Suggested Regression Test:** Verify `noseRadiusTargetMm` validation flags sharp noses and new rise-return law exhibits continuous negative nose acceleration across `0 degCam`.

### F-08: Piston ICE Integration -- Unlinked Synthetic `sin^2` Fallback, Exhaust 3D Rescaling, `camCoupling` Split-Brain & Opposite Cam Rotation
- **Severity:** `MEDIUM`
- **Affected Files & Lines:** `src/three/geometry/PistonEngineModel.tsx:111-125, 1934-1954, 2451-2455, 2505-2530`; `src/stores/useAppStore.ts:1218-1243`; `src/modules/piston-engine/pistonEngine.ts:1664-1714`
- **Actual Behavior:** (1) Unlinked Piston Studio (`linkedCamToPiston === false`) uses synthetic `sin^2` windows (`[345, 585]` / `[135, 375]`) and generic Bezier lobes. (2) Linked Piston Studio (`2529-2530`) scales BOTH `fIn` and `fEx` by the same `maxLift` (intake lift), inflating 3D exhaust valve motion whenever exhaust lift differs from intake lift (e.g., Ninja 250 `6.82 mm` scaled to `7.22 mm`). (3) Editing `camshaftParams` after linking updates 3D `camAnalysis` live, while `pistonEngineParams.camCoupling` (driving VE, torque, power in `pistonEngine.ts`) remains stale until clicking "Sync to Piston ICE" again. (4) `PistonEngineModel.tsx:2451` rotates cams `+theta * 0.5` around X vs `-degCam` in `CamshaftAssemblyModel.tsx:932`.
- **Expected Behavior:** Linked exhaust lift scales by exhaust peak lift (matching true valve ratio), edits to `camshaftParams` keep `camCoupling` synchronized automatically when `linkedCamToPiston` is active (or indicate dirty sync state), and cam rotation sign matches lobe opening-flank convention.
- **Technical Explanation:** `PistonEngineModel` normalizes `fIn` by `intakePeakValveLiftMm` and `fEx` by `exhaustPeakValveLiftMm` (`2517-2524`), then multiplies both by the single `maxLift` constant (`2529-2530`). `updateCamshaftParam` (`useAppStore.ts:1218`) only writes `camshaftParams` without refreshing `pistonEngineParams.camCoupling`.
- **Reproduction Steps:** Sync Ninja 250 or any uneven-lift cam to Piston ICE; modify `intakeDurationAtCheckDegCA` in Camshaft Studio -> return to Piston ICE Studio -> 3D cam lobes update while torque/power curves retain prior values until manual re-sync.
- **Engineering Consequences:** Misaligned exhaust lift ratio and asymmetric cam sweep in linked 3D engine assembly; silent desync between 3D valve timing and dyno torque/VE curves after post-sync edits.
- **Recommended Correction:** Multiply `fEx` by `maxLift * (exhaustPeak / intakePeak)` (using true cylinder scale), auto-refresh `camCoupling` inside `updateCamshaftParam` / `applyCamshaftPreset` when `linkedCamToPiston === true`, and align cam rotation sign with `CamshaftAssemblyModel`.
- **Suggested Regression Test:** Test modifying `camshaftParams` while `linkedCamToPiston === true` updates `pistonEngineParams.camCoupling`, and verify exhaust 3D lift ratio equals `exhaustPeak / intakePeak`.

### F-09: Architecture & Data-Consistency Issues (Circular Import, Preset Target Mismatch, Raw Ratio Labels, Ignored Phase on `camAngleDeg`, Compressed 3D Stroke)
- **Severity:** `MEDIUM`
- **Affected Files & Lines:** `src/modules/camshaft/camExport.ts:10, 386, 450`; `src/modules/camshaft/workshopJobSheet.ts:2, 73`; `src/modules/camshaft/presets.ts:436-438`; `src/app/views/CamshaftStudioView.tsx:947-972, 1584`; `src/modules/camshaft/valveTiming.ts:182`; `src/modules/camshaft/camEngineLayout.ts:959-983`
- **Actual Behavior:**
  - *(a)* Circular runtime import between `camExport.ts:10` and `workshopJobSheet.ts:2`.
  - *(b)* `v4_superbike_dohc` (`engineConfig: 'v4'`) links `targetEnginePresetId: 'inline_4_2000'` (`inline_4`).
  - *(c)* `camExport.ts:386, 450`, `workshopJobSheet.ts:73`, and `CamshaftStudioView.tsx:1584` display raw `params.rockerArmRatio` even when `camMath.ts:449-454` forces effective `ratio = 1.0` (`flat_tappet`, `mushroom_tappet`, OHC `roller_follower`), and switching `Valvetrain` to `ohv` (`947-972`) leaves `followerType` unchanged while `#cam-rocker-ratio` remains editable with zero effect on lift.
  - *(d)* `evaluateValveLiftAtCrankAngle` (`valveTiming.ts:182`) passes `0` instead of `phaseTrimDegCam` to `crankToCamAngleDeg`, reporting unshifted `camAngleDeg`.
  - *(e)* 3D piston bore cutaway (`camEngineLayout.ts:959-983`) compresses stroke (`travelScale < 1`) on 9 of 51 presets (`v4_superbike_dohc`: `0.361x`) while numerical PTV retains unscaled stroke.
- **Expected Behavior:** Acyclic module graph, matching V4 target preset, effective rocker ratio clearly reported/enforced, `camAngleDeg` reflecting phase trim (or explicitly labeled crank-referenced cam axis), and visual disclosure when stroke is scaled for clearance.
- **Technical Explanation:** Legacy helper consolidation left cross-imports (`camExport <-> workshopJobSheet`) and UI displays reading raw `params.rockerArmRatio` instead of resolved effective ratio.
- **Reproduction Steps:** Evaluate `evaluateValveLiftAtCrankAngle(100, inP, exP, 102, 106, -4)` -> `camAngleDeg: 50` (not `46`); load `v4_superbike_dohc` -> `targetEnginePresetId: 'inline_4_2000'`, `travelScale: 0.361`.
- **Engineering Consequences:** Confusing workshop sheets (printing `1.50:1` next to `1:1` direct-bucket lift), potential bundler TDZ risk from circular imports, and visual piston-stroke under-travel on 9 high-stroke/tight-deck presets.
- **Recommended Correction:** Extract shared timing markdown helpers into `valveTiming.ts` or a leaf formatter to break the import cycle; assign a V4 target preset to `v4_superbike_dohc`; expose resolved effective ratio helper; update `valveTiming.ts:182`; badge when `travelScale < 0.99`.
- **Suggested Regression Test:** Add acyclic-import test, `vtwin_drag_sohc` / `flat_tappet` effective-ratio test, and `phaseTrimDegCam` check on `evaluateValveLiftAtCrankAngle`.

### F-10: Playback React Re-Render / `localStorage` Churn & Uncleaned WebGL Listener
- **Severity:** `MEDIUM`
- **Affected Files & Lines:** `src/three/geometry/CamshaftAssemblyModel.tsx:888-922`; `src/app/views/CamshaftStudioView.tsx:129-139`; `src/hooks/usePageVisibility.ts:29-37`
- **Actual Behavior:** During active 2:1 playback, `CamshaftAssemblyModel.tsx:919-922` emits `onLiveCrankDegChange` up to every `80 ms` (`~12.5 Hz`), updating React state `manualCrankDeg` in `CamshaftStudioView`, which triggers full studio + Recharts re-renders AND synchronous `localStorage.setItem('craftlab.camshaftUi.v1', ...)` writes (`CamshaftStudioView.tsx:129-139`; observed `2` writes in `2,000 ms` under software SwiftShader throttling). Additionally, `CamshaftAssemblyModel.tsx:888-911` declares a `useEffect` without a dependency array (runs after every commit), and `attachWebGLContextRecovery` (`usePageVisibility.ts:29-37`) registers `webglcontextlost` without cleanup or a `webglcontextrestored` handler.
- **Expected Behavior:** Continuous animation updates imperative Three.js refs / lightweight subscribers without writing `localStorage` on every tick; `useEffect` specifies explicit dependencies; WebGL context handlers return/use cleanup and handle context restoration.
- **Technical Explanation:** Binding `manualCrankDeg` directly into the `localStorage` persistence `useEffect` couples 3D animation ticks to disk serialization and full view reconciliation.
- **Reproduction Steps:** Instrument `Storage.prototype.setItem`, click `Start 2:1`, and inspect `craftlab.camshaftUi.v1` write frequency.
- **Engineering Consequences:** Unnecessary GC pressure, chart jitter, and battery/storage overhead on mobile browsers during continuous playback.
- **Recommended Correction:** Debounce `CAMSHAFT_UI_STORAGE_KEY` writes (e.g., 500 ms or on pause/unmount), move crank HUD subscription into a focused sub-component or throttled store slice, add explicit dependencies to `CamshaftAssemblyModel.tsx:888-911`, and return a cleanup function + `webglcontextrestored` callback from `attachWebGLContextRecovery`.
- **Suggested Regression Test:** Playwright check verifying `localStorage.setItem` count during 2 seconds of 2:1 playback stays `<= 1` debounced write.

### F-11: Chart Downsampling, Intake-Only Kinematics, Unclosed Blueprint SVG, Polar `>359.6 CA` Clip & Silent Multi-Peak Lobes
- **Severity:** `LOW`
- **Affected Files & Lines:** `src/components/charts/CamshaftChartsPanel.tsx:134, 776, 813, 829, 1390-1411`; `src/modules/camshaft/valveTiming.ts:330-341, 765-781`
- **Actual Behavior:** (1) `camLiftData` downsamples every 3rd point (`3 degCam`), hiding exact apex/ramp transitions; (2) `kinematicsData` downsamples every 2nd point, clips `|camAngleDeg| <= 130`, and plots intake only (no exhaust toggle); (3) `valveLiftData` computes stylized `pistonProx = max(0, 18 - p.pistonDepthFromTdcMm)` on the valve-lift Y axis; (4) Blueprint SVG (`1390-1411`) omits the closing line from index `359` back to `0`; (5) `PolarTimingWheelSvg` clamps arc sweeps at `359.6 degCA`; (6) symmetric twin-peak (M-shaped) lobes pass `computeValveTimingAnalysis` as `Valid` without multi-peak warnings.
- **Expected Behavior:** Full-resolution (or toggleable) curves with exhaust kinematics availability, closed lobe contours, accurate `>= 360 degCA` polar ring handling, and an explicit multi-peak warning when profiles have `> 1` local maximum above threshold.
- **Technical Explanation:** UI chart mapping applied stride filters (`.filter((_, idx) => idx % 3 === 0)`) and pairwise `.slice(0, -1)` SVG lines; event detector intentionally uses widest outer crossings without counting interior valleys.
- **Reproduction Steps:** Inspect `CamshaftChartsPanel.tsx` lines `813, 829, 1390` and test a synthetic `[0, 8, 2, 8, 0]` profile on `computeValveTimingAnalysis`.
- **Engineering Consequences:** Minor visual aliasing on steep ramps/lash transitions, tiny open notch on 2D blueprint at `+-180 degCam`, clipped arcs above `360 degCA` duration, and unflagged multi-peak custom splines.
- **Recommended Correction:** Remove stride downsampling (360 pts is fast in SVG/Recharts), close the blueprint SVG path, support full/multi-turn polar rings when duration `>= 360 degCA`, add an intake/exhaust selector on Velocity/Accel/Jerk, and emit a timing issue when multiple peaks are detected.
- **Suggested Regression Test:** Unit test confirming synthetic twin-peak profile emits a multi-peak warning in `valveTiming.issues`.

### F-12: Single-Cylinder/Dual-Bank Animation Scope, Mobile Sub-32px Tap Targets, Large Bundle Chunks & Missing Lint Gate
- **Severity:** `LOW / INFORMATIONAL`
- **Affected Files & Lines:** `src/three/geometry/CamshaftAssemblyModel.tsx:1683-1689`; `src/components/ui/CadPrimitives.tsx:805`; `package.json:7-15`; production Vite build chunks
- **Actual Behavior:** (1) Moving follower/valve/spring/piston cutaways render for Cylinder #1 (and Cylinder #2 on V/Boxer dual-bank), while multi-cylinder inline shafts display bare lobes on cylinders 2..N. (2) Live `390x844` mobile probe counted `13 / 31` visible buttons `< 32 px` (e.g., reset icons at `min-h-[24px] min-w-[24px]`). (3) Production build emits chunks exceeding `500 kB` (`index`: `1,384.96 kB`, `three`: `1,149.77 kB`, `simulation.worker`: `790.73 kB`, `math`: `633.32 kB`). (4) `package.json` lacks a `lint` script / ESLint config.
- **Expected Behavior:** Intentional cutaway documentation (or optional full-bank valvetrain toggle), WCAG/mobile-friendly `>= 36-44 px` tap targets on primary interactive controls, lazy-loaded studio views, and automated ESLint enforcement.
- **Technical Explanation:** Cutaway scope is intentionally limited to Station 1/2 (`CamshaftAssemblyModel.tsx:1683` comment) for performance and clarity; `CadPrimitives.tsx:805` sets `min-h-[24px] min-w-[24px]` on reset buttons.
- **Reproduction Steps:** Select `v12_na_gt_dohc` and inspect cylinders #2..#12; measure `getBoundingClientRect()` on mobile `390x844`; run `npm run build`.
- **Engineering Consequences:** Suboptimal mobile ergonomics on small reset controls, slower initial JS parse (`1.38 MB` entry chunk), and lack of static lint rules (e.g., `react-hooks/exhaustive-deps` would have caught `CamshaftAssemblyModel.tsx:888-911`).
- **Recommended Correction:** Document single-station cutaway clearly (or add "Animate All Cylinders" toggle), enlarge touch hit targets on coarse pointers, split heavy studio routes/Three.js with `React.lazy`, and configure ESLint with `react-hooks` rules.
- **Suggested Regression Test:** Automated mobile Playwright assertion checking tap target bounding boxes and bundle size budget check.

---

## I. Missing Features (Separated From Actual Bugs)

The following engineering capabilities are **NOT IMPLEMENTED** (distinct from implementation defects):

1. **Physical Helical Spring Geometry Solver:** No parameters or solver for `installedHeightMm`, `freeLengthMm`, `solidHeightMm`, `wireDiameterMm`, `meanCoilDiameterMm`, or `activeCoils` to compute true lift-dependent coil bind and exact spring surge natural frequency.
2. **Time-Domain / Modal Valvetrain Dynamic ODE:** No multi-DOF mass-spring-damper integration to simulate true dynamic valve bounce, toss, cam separation trajectories, follower jump, or rocker/pushrod compliance deflection.
3. **Mechanical Clearance / Quieting Ramps:** No dedicated opening/closing constant-velocity lash take-up ramps before main cam flank acceleration.
4. **Full Parameter UI Exposure:** Existing model fields `closingDurationRatio`, `followerOffsetMm`, `fingerPivotLengthMm`, `journalDiameterMm`, and `journalWidthMm` have no user input controls in `CamshaftStudioView.tsx`.
5. **Full-Bank Multi-Cylinder Valvetrain Rendering in Camshaft Studio:** Valvetrain/spring/piston animation is rendered only for Cylinder #1 (and Cylinder #2 on V/Boxer dual-bank), not all cylinders along inline/V shafts.
6. **Automatic Default Camshaft-to-Piston Coupling:** Piston ICE Studio still uses a synthetic `sin^2` fallback unless the user explicitly triggers "Sync to Piston ICE".
7. **Runtime Schema Validation on Persisted Data:** `zod` is present in `package.json`, but no Zod schema guards `localStorage` loading or imported config payloads.
8. **ESLint Static Analysis Script:** No ESLint configuration or `npm run lint` command exists in the repository.

---

## J. Prioritized Remediation Roadmap

### P0 -- Critical Engineering Correctness or Application-Breaking Issues
1. **Harden Inputs & Persistence (`F-01`):**
   - Add `zod` schema validation in `loadSavedCamshaftParams` (`useAppStore.ts`) with safe defaults.
   - Add defensive fallback/validation errors for `camMaterialId`, `oilGrade`, and `fuelType` in `camMath.ts:966, 969` and `camValidation.ts:96-97`.
   - Enforce finite, positive bounds on geometry inputs in `camMath.ts`, `camEngineLayout.ts`, `CamshaftAssemblyModel.tsx`, and `NumberInputRow` (`CadPrimitives.tsx`), returning explicit validation failures instead of propagating `NaN` or negative dimensions.
2. **Fix Conjugate Cam Profile Eccentricity Sign & Oscillating Derivative (`F-02`):**
   - Unify `vp` sign (`vEff + eccEff` + `d(eccEff)/dtheta`) with `P(theta)` in `camMath.ts:551-578`, and verify against finite-difference surface normals across roller offsets and oscillating followers (`< 0.05 deg` tolerance).

### P1 -- Major Mathematical, Synchronization, or Data-Consistency Issues
3. **Fix 3D Lever-Mechanism Valve Lift & Lash Parity (`F-03`):**
   - Drive all 5 mechanisms' 3D valve displacement from lash-adjusted `sample.valveLiftMm` (compensating for `cos(valveTilt)` on tilted stems), reconcile `vtwin_drag_sohc` effective ratio (`camMath.ts:450` vs `camEngineLayout.ts:217`), remove `Math.max(1.12, ...)` silent override on `finger_follower`, and add pushrod arc kinematics on OHV.
4. **Eliminate Legacy `timingCard` Split-Brain (`F-04`):**
   - Source `analysis.timingCard` events, `camExport.ts` CSV card headers, and `buildCamDangerReport` overlap flags strictly from `analysis.valveTiming` (`checking_height` snapshot).
5. **Fix `sampleCamProfileAtDegCam` (`F-05`):**
   - Index by `(wrapped / 360) * profile.length`, wrap angles smoothly across the `+179 -> -180` seam without interpolating `-0.5`, and interpolate acceleration, jerk, coordinates, and contact/spring forces.
6. **Synchronize Piston ICE Integration (`F-08`):**
   - Scale linked exhaust 3D lift by true `exhaustPeakValveLiftMm / intakePeakValveLiftMm`, auto-update `pistonEngineParams.camCoupling` when `camshaftParams` changes under `linkedCamToPiston === true`, and unify cam rotation sign (`-degCam`) with `CamshaftAssemblyModel`.
7. **Resolve Architecture & Preset Mismatches (`F-09`):**
   - Break the `camExport.ts <-> workshopJobSheet.ts` circular import; assign a V4 target engine preset to `v4_superbike_dohc`; report resolved effective rocker ratio consistently across UI/exports; apply `phaseTrimDegCam` to `camAngleDeg` in `evaluateValveLiftAtCrankAngle` (`valveTiming.ts:182`); lock/auto-adapt `followerType` cleanly when switching to `ohv`.

### P2 -- Incomplete Engineering Functionality and Physical Modeling Gaps
8. **Physical Helical Spring & Coil-Bind Model (`F-06`):**
   - Add `installedHeightMm`, `solidHeightMm`, `wireDiameterMm`, `meanCoilDiameterMm`, and `activeCoils` so coil-bind clearance responds dynamically to peak valve lift and surge natural frequency uses wire geometry; label `predictedValveFloatRpm` explicitly as quasi-static.
9. **Automotive Cam Law & Clearance Ramp Upgrade (`F-07`):**
   - Add rise-return automotive polynomial law option, constant-velocity seating/opening ramps when `valveLashMm > 0`, C2-continuous spline interpolation, and active validation for `noseRadiusTargetMm`.
10. **Expose Hidden Profile Inputs, Blueprint Closure & Twin-Peak Checks (`F-11`, `F-09e`):**
    - Expose UI inputs for `closingDurationRatio` and `followerOffsetMm`; close the `359 -> 0` line on 2D blueprint SVG; add multi-peak lobe warning in `valveTiming.ts`; disclose compressed 3D bore stroke (`travelScale < 1`) when active.

### P3 -- Performance, UX, Mobile Ergonomics & Maintainability
11. **Eliminate Playback `localStorage` Churn & Fix Hooks (`F-10`):**
    - Debounce/decouple `CAMSHAFT_UI_STORAGE_KEY` writes from 2:1 animation ticks, add proper dependencies to `CamshaftAssemblyModel.tsx:888-911`, and return cleanup + `webglcontextrestored` handling in `attachWebGLContextRecovery`.
12. **Mobile Ergonomics, Chunk Splitting & ESLint Gate (`F-12`):**
    - Increase mobile tap targets (`>= 36-44 px` on primary/reset buttons), code-split heavy studio modules/Three/Recharts bundles, deduplicate Three.js imports across chunks, and add ESLint + `npm run lint` (`react-hooks/exhaustive-deps`).

---

## Final Audit Compliance Verification

At completion of this report:
- Only `/root/craftlab/docs/audits/CAMSHAFT_VALVE_TIMING_DEEP_AUDIT.md` was created.
- Zero tracked source files, configuration files, package files, schemas, test suites, or existing audit reports (`docs/audits/2026-11-25-valve-timing-codebase-audit.md`) were modified.
