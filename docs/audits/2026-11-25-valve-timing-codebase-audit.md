# CraftLab Camshaft Studio - Phase A Valve Timing Codebase & Scientific Audit

**Date:** 2026-11-25  
**Scope:** Phase 1 Valve Timing System inside CraftLab Camshaft Studio (`src/modules/camshaft/`, `src/components/charts/CamshaftChartsPanel.tsx`, `src/three/geometry/CamshaftAssemblyModel.tsx`, `src/three/viewport/CamshaftViewport.tsx`, `src/app/views/CamshaftStudioView.tsx`).  
**Out of Scope (Deferred to Phase 2-4):** Moving piston crown, Piston-to-Valve (PTV) clearance solver, PTV collision detection, multi-cylinder bank-wide valve animation, Cam A/B overlay, dynamic spring surge ODE, and Piston ICE Studio integration.

---

## 1. Executive Summary

CraftLab already contains a capable parametric Camshaft Studio featuring 6 normalized motion laws (`cycloidal`, `shm`, `modified_sine`, `polynomial_345`, `polynomial_4567`, `custom_spline`), conjugate cam profile synthesis (`Norton Ch. 8`), Hertzian line-contact stress, Dowson-Higginson EHL film thickness, Blair valve-float prediction, multi-cylinder 3D assembly generation (`single_1` through `v12`, `boxer_4`, `boxer_6`), ISO/GUM workshop metrology, and 51 OEM/Drag presets backed by 56 target engine profiles.

However, a root-level audit of the valve timing pipeline uncovered six critical mathematical and architectural defects that prevent Camshaft Studio from serving as an authoritative valve timing reference:

1. **Contradictory `0-720 degCA` Cycle Reference Origins:** `camMath.ts:693` and `PolarTimingWheelSvg` treat `0 degCA` as `TDC Overlap`, whereas `cycleSeries720` (`camMath.ts:746-748`), `getFourStrokePhaseAtCrankDeg` (`camMath.ts:1289-1292`), `camEngineLayout.ts:498-500`, `CamshaftViewport.tsx:566`, and `CamshaftChartsPanel.tsx:443, 596` place `TDC Combustion` at `0 degCA` and `TDC Overlap` at `360 degCA`.
2. **Algebraic Formula Shortcuts Instead of Curve-Derived Valve Events:** `CamTimingCard` (`camMath.ts:694-702`) computes `IVO`, `IVC`, `EVO`, `EVC`, and `Overlap` algebraically from scalar input durations without inspecting the synthesized `valveLiftMm` profile curves, ignoring `lobeAngularTrimDegCam` and silently clamping invalid checking-lift fractions to `0.85` in `solveSeatDurationFromCheckDuration` (`camMath.ts:363`). Hardcoded `BTDC`/`ATDC` UI labels also misrepresent ATDC intake opening on real OEM engines (such as Toyota `1NZ-FE` `IVO = 7 deg ATDC`, Miller-cycle engines, and low-overlap turbo diesels).
3. **Omission of Separate OEM Exhaust Valve Lash (`exhaustValveLashMm`):** `CamshaftDesignParams` only defines scalar `valveLashMm`. Across `indonesiaEngineCatalog.ts`, 16 OEM engines explicitly document distinct cold intake/exhaust lash pairs (`X/Y mm`) in `sourceReference` (up to `0.17 mm` higher exhaust lash on Suzuki `K15B` `0.18/0.35 mm`, Honda `BeAT` `0.08/0.24 mm`, and `Vario 125/160` `0.10/0.24 mm`), causing `8-14 degCA` error in exhaust seat duration and net exhaust peak lift.
4. **Dynamic Compression Ratio (DCR) Invariance Under Cam Advance/Retard:** `camMath.ts:705-714` computes `ivcSeatABDC` without `lobeAngularTrimDegCam` and without reading actual curve-derived seat `IVC`, leaving DCR frozen when advancing or retarding the camshaft.
5. **Direct-Follower 3D Valve Lift Mismatch:** `CamshaftAssemblyModel.tsx:823-824` drives direct-bucket/flat-tappet valves with `inCamY * params.rockerArmRatio` instead of lash-adjusted `valveLiftMm`, causing 3D valves to lift during the clearance ramp and over-lift at peak by `valveLashMm`.
6. **4-degCA Chart Downsampling & Cursor Quantization:** `CamshaftChartsPanel.tsx:324, 363` downsamples `cycleSeries720` to `4 degCA` intervals on a categorical axis and snaps the live crank cursor with `Math.round((activeCrankDeg % 720) / 4) * 4`, introducing up to `2 degCA` visual quantization and lacking click-to-scrub or any-angle inspection.

---

## 2. Section 3 Audit Findings (Items 3.1 to 3.8)

### 3.1 Existing Camshaft & Valvetrain Module Inventory

| Layer | File | Current Responsibility |
| :--- | :--- | :--- |
| Type Contracts | `src/modules/camshaft/types.ts` | Defines `CamshaftDesignParams`, `CamProfileSample`, `CamCyclePoint720`, `CamTimingCard`, `CamDynamicsSummary`, `CamDangerReport`, `CamshaftAnalysisResult`, and 3D `CamshaftAssemblySpec`. |
| Mathematical Solver | `src/modules/camshaft/camMath.ts` | Evaluates normalized motion laws (`u in [0, 1]`), bisects seat duration from checking duration, synthesizes 360-point lobe profiles, builds `cycleSeries720` (361 points at `2 degCA`), computes `CamTimingCard`, dynamics, Hertz/EHL/float metrics, OEM regrind deltas, and 4-stroke HUD phase lookup. |
| Engine Catalog & Presets | `src/modules/camshaft/indonesiaEngineCatalog.ts`, `src/modules/camshaft/presets.ts` | `indonesiaEngineCatalog.ts` defines 41 FSM-referenced motorcycle/car seeds (`INDONESIA_ENGINE_SEEDS`) mapped to `INDONESIA_TARGET_ENGINE_PROFILES` and `INDONESIA_CAMSHAFT_PRESETS`. `presets.ts` combines 16 curated presets with non-duplicate catalog presets into 51 `CAMSHAFT_PRESETS`. |
| 3D Layout & Head Topology | `src/modules/camshaft/camEngineLayout.ts` | Resolves 2V/3V/4V SOHC/DOHC/OHV valvetrain geometry, firing orders across 12 engine configurations (`56` `CAM_TARGET_ENGINE_PROFILES`), lobe phase angles, and valve-to-valve/journal clearances. |
| Health, Metrology & Export | `src/modules/camshaft/camValidation.ts`, `camMetrology.ts`, `camExport.ts` | Evaluates design health (`0` critical across all presets), ISO 13385-1/3611/463 GUM uncertainty & degreeing tools, and `STL`/`OBJ`/`GLB`/`CSV`/`DXF` exports. |
| State, Charts & 3D UI | `src/stores/useAppStore.ts`, `CamshaftStudioView.tsx`, `CamshaftChartsPanel.tsx`, `CamshaftViewport.tsx`, `CamshaftAssemblyModel.tsx` | Persists `camshaftParams`, renders parameter inspector, 6 Recharts/SVG tabs, R3F 3D camshaft assembly, crank phase scrubber (`0-720 degCA`), and live telemetry HUD. |

### 3.2 Crankshaft vs Camshaft Angle Conventions & `0-720 degCA` Cycle Origin

- **Ratio Identity:** `camMath.ts:581, 653, 753` and `CamshaftAssemblyModel.tsx:855` consistently apply `1 degCam = 2 degCA` (`360 degCam = 720 degCA`).
- **Cycle Origin Conflict:** Seven files split between two incompatible `0 degCA` definitions:
  - `camMath.ts:693` comment and `PolarTimingWheelSvg` (`CamshaftChartsPanel.tsx:69-75`) assume `0 degCA = TDC Overlap`, `180 degCA = BDC Intake`, `360 degCA = TDC Compression`, `540 degCA = BDC Power`.
  - `camMath.ts:746-748` (`cycleSeries720`), `camMath.ts:1289-1292` (`getFourStrokePhaseAtCrankDeg`), `camEngineLayout.ts:498-500` (`inShiftDegCam`, `exShiftDegCam`), `CamshaftChartsPanel.tsx:443, 596`, `CamshaftViewport.tsx:204-208, 565-568`, and `camshaft-engineering.test.ts:342-346, 375-380` use `0 degCA = TDC Combustion` and `360 degCA = TDC Overlap`.
- **Required Standardization:** Unify every calculation, chart, polar wheel, 3D lobe phase, viewport snap button, and test onto the single authoritative convention:
  - `0 / 720 degCA = TDC Overlap` (`0-180 degCA Intake`, `180-360 degCA Compression`, `360-540 degCA Power`, `540-720 degCA Exhaust`).

### 3.3 Valve Event Detection (`IVO`, `IVC`, `EVO`, `EVC`) & Threshold Modes

- **Current Limitation:** `camMath.ts:694-702` computes events via symmetric algebraic identities (`ivo = dur/2 - icl`, `ivc = dur/2 + icl - 180`, `evo = dur/2 + ecl - 180`, `evc = dur/2 - ecl`) rather than detecting threshold crossings on `intakeProfile` and `exhaustProfile`.
- **Silent Clamping Fabrication:** `solveSeatDurationFromCheckDuration` (`camMath.ts:363`) clamps `targetFrac = Math.max(0.005, Math.min(0.85, effectiveCheck / Math.max(0.25, safePeak)))`. When `checkingLiftMm >= peakValveLiftMm` or lobe lift approaches zero, the solver still returns a synthetic duration instead of reporting the event as unavailable.
- **Hardcoded Sign Labels:** `CamshaftChartsPanel.tsx:164, 178, 185` and `camExport.ts:205` hardcode `BTDC` on `IVO` and `ATDC` on `EVC`. On engines where intake opens after TDC (`IVO < 0 deg BTDC`, e.g., Toyota `1NZ-FE` `-7 deg BTDC = 7 deg ATDC`, Atkinson/Miller cams, and turbo diesels), displaying `-7.0 deg BTDC` or forcing unsigned labels is ambiguous.
- **Required Fix:** Implement curve-derived linear-interpolated threshold crossing detection in `src/modules/camshaft/valveTiming.ts` supporting `seat` (`0.01 mm`), `checking_height` (`params.checkingLiftMm`, e.g., `1.00 mm` JIS or `1.27 mm` SAE `0.050 in`), and `custom_threshold` (including SAE J604 `0.1524 mm` and Euro `0.10 mm`), with explicit signed `BTDC`/`ATDC`/`BBDC`/`ABDC`/`@ TDC`/`@ BDC` formatting and `available: false` (`null` angles) whenever threshold >= peak lift.

### 3.4 Duration, Valve Overlap, Centerlines (`ICL`, `ECL`) & `LSA`

- **Lobe Symmetry Assumption:** `evalLobeAtLocalDeg` (`camMath.ts:384-407`) evaluates identical opening and closing half-durations (`halfEventDegCam`), and `camMath.ts:655` defines `eclDegCA = 2 * lsaDegCam - iclDegCA`. Asymmetric closing ramps (used in production and endurance valvetrains to reduce seating velocity and bounce) cannot be represented or measured.
- **Overlap Edge Cases:** `camMath.ts:698, 702` computes `overlap = ivo + evc` without clamping negative sums when exhaust closes before intake opens (common at `1.00 mm` or `1.27 mm` checking lift on commuter, Miller, and diesel cams). Meanwhile `getFourStrokePhaseAtCrankDeg` (`camMath.ts:1294`) hardcodes `> 0.15 mm` for live overlap badge detection regardless of active threshold.
- **Required Fix:**
  - Add optional `closingDurationRatio?: number` (default `1.0`) to `CamshaftDesignParams`.
  - Compute wrapped duration `(closeDegCA - openDegCA + 720) % 720` (`durationDegCam = durationDegCA / 2`).
  - Compute exact overlap interval on the `0-720 degCA` cycle; when valves do not overlap at the active threshold, report `hasOverlap: false`, `overlapDegCA: 0`, positive `separationGapDegCA`, and a clear explanation.
  - Measure both Equal-Lift Midpoint and Peak-Lift Angle on each lobe curve, flagging asymmetry when `|midpoint - peak| > 0.25 degCA`, and compute `lsaDegCam = ((iclCycleCrankDeg - eclCycleCrankDeg + 720) % 720) / 2`.

### 3.5 Camshaft Advance / Retard Phasing & Dynamic Compression Ratio (DCR)

- **Existing Control & Sign Convention:** `params.lobeAngularTrimDegCam` (`types.ts:78`, slider `-12..+12 degCam` in `CamshaftStudioView.tsx:1070-1080`) shifts `cycleSeries720` (`camMath.ts:744-748`) and 3D lobe placement (`camEngineLayout.ts:499-500`) by `+2 * lobeAngularTrimDegCam` in crank degrees. Consequently, negative `lobeAngularTrimDegCam` advances events (earlier `IVO`/`IVC`/`EVO`/`EVC`), and `installedAdvanceDegCam = -lobeAngularTrimDegCam` (`installedAdvanceDegCA = -2 * lobeAngularTrimDegCam`).
- **DCR Invariance Bug:** `computeCamshaftAnalysis` (`camMath.ts:654-715`) never applies `lobeAngularTrimDegCam` to `CamTimingCard` or `ivcSeatABDC`. Changing `lobeAngularTrimDegCam` moves the 3D lobes and 720-CA lift trace while `timingCard` events and `dynamicCompressionRatio` remain completely static.
- **Required Fix:** Drive `dynamicCompressionRatio` from the curve-derived adjusted seat `IVC` angle via Heywood's slider-crank trapped volume relation, and expose a structured `ValveTimingPhaseComparison` (`baseline` at `trim = 0` vs `adjusted` at active `lobeAngularTrimDegCam`, including `baselineDcr`, `adjustedDcr`, and `lobeShapePreserved: true`).

### 3.6 Valve Lash Modeling & OEM Factory Service Manual (FSM) Exhaust Lash Audit

- **Physical Root Cause:** Exhaust valves run at `650-750 C` vs `300-400 C` on intake valves, requiring larger cold clearance on mechanical screw-adjust, shim-bucket, and solid finger-follower valvetrains. Using intake lash for the exhaust lobe over-predicts net exhaust lift by `0.03-0.17 mm` and inflates exhaust seat duration by `8-14 degCA`.
- **Catalog Audit (`src/modules/camshaft/indonesiaEngineCatalog.ts`):** All 41 entries in `INDONESIA_ENGINE_SEEDS` were audited against their `sourceReference` specifications. Exactly **16 engines** document separate cold intake/exhaust lash values (`X/Y mm`):

| Seed ID | Preset ID | Engine / Model | Cold Intake Lash (`valveLashMm`) | Cold Exhaust Lash (`exhaustValveLashMm`) | FSM Source Reference |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `single_110_beat` | `honda_beat_110_esp` | Honda BeAT / Scoopy eSP 110 (K0J/K1A) | `0.08 mm` | `0.24 mm` | PT AHM Honda K0J/K1A Service Manual (`0.08/0.24 mm`) |
| `single_125_supra_x` | `honda_supra_x_125_fi` | Honda Supra X 125 FI (KYZ/K41) | `0.10 mm` | `0.17 mm` | PT AHM Honda Supra X 125 FI Spec (`0.10/0.17 mm`) |
| `single_125_vario` | `honda_vario_125_esp` | Honda Vario 125 eSP (K60/K2V) | `0.10 mm` | `0.24 mm` | PT AHM Honda K60/K2V Manual (`0.10/0.24 mm`) |
| `single_150_cb150r_cbr` | `honda_cb150r_cbr150r_k56` | Honda CB150R / CBR150R (K56) | `0.16 mm` | `0.25 mm` | PT AHM K56 Shop Manual (`0.16/0.25 mm`) |
| `single_150_mx_king` | `yamaha_mx_king_150` | Yamaha MX King 150 / Vixion (2PV) | `0.12 mm` | `0.22 mm` | PT YIMM MX King 150 Spec (`0.12/0.22 mm`) |
| `single_155_vva` | `yamaha_nmax_155_vva` | Yamaha NMAX / Aerox / R15 155 VVA | `0.12 mm` | `0.23 mm` | PT YIMM NMAX/R15 VVA FSM (`0.12/0.23 mm`) |
| `single_160_vario` | `honda_vario_160_esp_plus` | Honda Vario 160 / PCX 160 eSP+ (K2S) | `0.10 mm` | `0.24 mm` | PT AHM K2S Service Manual (`0.10/0.24 mm`) |
| `single_230_klx230` | `kawasaki_klx_230_sohc` | Kawasaki KLX 230 SOHC | `0.17 mm` | `0.20 mm` | PT KMI KLX 230 Spec (`0.17/0.20 mm`) |
| `single_250_xmax` | `yamaha_xmax_250` | Yamaha XMAX 250 (B74) | `0.12 mm` | `0.23 mm` | PT YIMM XMAX 250 FSM (`0.12/0.23 mm`) |
| `inline_4_250_zx25r` | `kawasaki_ninja_zx25r_i4` | Kawasaki Ninja ZX-25R DOHC 16V | `0.18 mm` | `0.25 mm` | PT KMI ZX-25R FSM (`0.18/0.25 mm`) |
| `car_id_honda_l12b` | `honda_l12b_brio_ivtec` | Honda Brio 1.2L i-VTEC (L12B) | `0.17 mm` | `0.28 mm` | PT HPM Honda L12B Spec (`0.17/0.28 mm`) |
| `car_id_suzuki_k15b` | `suzuki_k15b_ertiga_jimny` | Suzuki Ertiga / XL7 / Jimny 1.5L (K15B) | `0.18 mm` | `0.35 mm` | PT SIS Suzuki K15B FSM (`0.18/0.35 mm`) |
| `car_id_honda_l15b7` | `honda_l15b7_civic_turbo` | Honda Civic / CR-V 1.5T (L15B7) | `0.21 mm` | `0.29 mm` | PT HPM Honda L15B7 FSM (`0.21/0.29 mm`) |
| `car_id_honda_k20c1` | `honda_k20c1_civic_typer` | Honda Civic Type R 2.0T (K20C1) | `0.23 mm` | `0.27 mm` | Honda K20C1 Official FSM (`0.23/0.27 mm`) |
| `car_id_subaru_fa24d` | `subaru_fa24d_brz_gr86` | Subaru BRZ / Toyota GR86 2.4L (FA24D) | `0.20 mm` | `0.30 mm` | Subaru FA24D / GR86 FSM (`0.20/0.30 mm`) |
| `car_id_mitsubishi_4n15` | `mitsubishi_4n15_pajero_triton` | Mitsubishi Pajero Sport / Triton 2.4D (4N15) | `0.10 mm` | `0.15 mm` | Mitsubishi 4N15 FSM (`0.10/0.15 mm`) |

- **HLA & Single-Figure Entries:** Engines equipped with hydraulic lash adjusters (`toyota_3nrve`, `wuling_ljo`, `toyota_2nrve`, `hyundai_g4fl`, `toyota_1trfe`, `mazda_pevps`, `toyota_2gdftv`, plus global presets `street_strip_v8_dohc`, `v12_na_gt_dohc`, `v10_5200_track_dohc`, `boxer6_gt3_dohc`) have `valveLashMm: 0.0` (`0.00/0.00 mm`). Remaining mechanical entries without a distinct exhaust lash figure cleanly fall back to `exhaustValveLashMm ?? valveLashMm`.
- **Cross-File Note (`src/modules/camshaft/presets.ts`):** `CURATED_CAMSHAFT_PRESETS` (`presets.ts:604-776`) duplicates `honda_beat_110_esp`, `honda_vario_125_esp`, and `honda_vario_160_esp_plus` and filters those IDs out of `INDONESIA_CAMSHAFT_PRESETS` at `presets.ts:975`. When `camMath.ts` / `presets.ts` are wired in Task 3-6, those three curated overrides should either inherit `exhaustValveLashMm: 0.24` or source their params from `INDONESIA_CAMSHAFT_PRESETS` so preset dropdown selection matches target-engine selection (`applyPistonPresetToCamParams`).

### 3.7 Charts, Diagrams & 3D Valvetrain Synchronization

- **3D Direct-Follower Bug (`CamshaftAssemblyModel.tsx:823-824`):**
  - Current code: `const directInLift = inCamY * params.rockerArmRatio; const directExLift = exCamY * params.rockerArmRatio;` where `inCamY = (inSample?.camLiftMm ?? 0) * MM_TO_SCENE + floatInLoft`.
  - Defect: Ignores `valveLashMm` / `exhaustValveLashMm` and multiplies by `params.rockerArmRatio` instead of effective direct-tappet ratio `1.0`. Replacing with `(inSample?.valveLiftMm ?? 0) * MM_TO_SCENE + floatInLoft` and `(exSample?.valveLiftMm ?? 0) * MM_TO_SCENE + floatExLoft` locks 3D valve translation to numerical `valveLiftMm` within `< 0.001 mm`.
- **2D Valve Lift Chart (`CamshaftChartsPanel.tsx:321-331, 363, 432-448`):**
  - Downsamples 361 points (`2 degCA`) to 181 points (`4 degCA`) and quantizes `cursorCa` to multiples of `4 degCA` on a categorical X-axis.
  - Upgrading to a numeric `[0, 720]` X-axis over all 361 `2 degCA` samples with click/drag scrubbing and a live any-angle inspection strip eliminates quantization and synchronizes directly with `manualCrankDeg`.
- **Missing Linear `0-720 degCA` Timing Diagram & Polar Wheel Divergence:**
  - Camshaft Studio currently has no linear `0-720 degCA` timing bar diagram.
  - `PolarTimingWheelSvg` (`CamshaftChartsPanel.tsx:37-218`) computes arcs from `analysis.timingCard` (`ivoAtCheckDegCA`, etc.), lacks a camshaft-angle needle (`degCam`), and does not consume a shared event snapshot. Both views must read identical `ValveEventDetail` objects from `analysis.valveTiming`.

### 3.8 Validation States, Export Formats & Reuse Architecture

- **Explicit Validation Contract:** Introduce `ValveTimingValidationStatus = 'Valid' | 'Warning' | 'Not Evaluated' | 'Invalid Input'` with structured `ValveTimingValidationIssue[]` codes so zero-lift lobes (`Not Evaluated`), thresholds exceeding peak valve lift (`Warning` with `available: false` events), multi-crossing custom splines (`Warning` with exact `crossingCount`), and non-finite inputs (`Invalid Input`) are surfaced transparently without fabricated numbers.
- **Valve Timing Report Exports:** Extend `camExport.ts` and `CamshaftViewport.tsx` `EXPORT_FORMATS` with `timing_md` (`.md` engineering timing card) and `timing_json` (`.json` machine-readable `ValveTimingAnalysis` payload) alongside existing `STL`/`OBJ`/`GLB`/`DXF`/`CSV` exports.
- **Single-Source-of-Truth Architecture:** Implement pure, UI-independent `src/modules/camshaft/valveTiming.ts` invoked inside `computeCamshaftAnalysis(params, timingOptions?)` to populate `analysis.valveTiming`, ensuring zero duplicated timing math across charts, SVG diagrams, 3D viewport HUD, Dynamic CR, and exported reports.
