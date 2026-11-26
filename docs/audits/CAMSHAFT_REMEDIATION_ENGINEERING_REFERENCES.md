# CraftLab Camshaft Studio -- Engineering Research & Mathematical Reference Compendium

**Date:** 2026-11-26  
**Scope:** Authoritative equations, coordinate conventions, assumptions, applicability bounds, and limitations governing the F-01 through F-12 remediation in `src/modules/camshaft/` and `src/three/geometry/`.

---

## 1. Eccentric Translating Roller Follower Kinematics

- **Principle / Equations:**
  - World frame: cam axis at origin `(0, 0)`, follower translation along `+Y_w` offset laterally by eccentricity `Z_w = e` (`|e| < 0.92 (R_b + R_r)`), clockwise cam spin `-theta` (`camAngle = -theta` on Three.js `+X` shaft axis so `(camX -> +Y_world, camY -> +Z_world)`).
  - Prime circle radius `R_p = R_b + R_r`; initial roller center vertical offset `Y_0 = sqrt(R_p^2 - e^2)`; radial trace position `Y_w(theta) = Y_0 + s(theta)`, `Z_w = e`.
  - Cam-fixed pitch curve coordinates:
    - `x_p(theta) = Y_w cos(theta) - Z_w sin(theta)`
    - `y_p(theta) = Y_w sin(theta) + Z_w cos(theta)`
  - Exact pitch derivatives via `A(theta) = v_theta - e`, `B(theta) = Y_0 + s(theta)`:
    - `x_p' = A cos(theta) - B sin(theta)`, `y_p' = A sin(theta) + B cos(theta)`
    - Pressure angle: `tan(phi) = A / B = (v_theta - e) / (Y_0 + s)`
    - Pitch curvature radius: `rho_p = (A^2 + B^2)^(3/2) / (A^2 + B^2 + A B' - B A')`, where `A' = a_theta`, `B' = v_theta`, simplifying identically to `rho_p = [(Y_0 + s)^2 + (v_theta - e)^2]^(3/2) / [(Y_0 + s)^2 + 2(v_theta - e)^2 - (Y_0 + s) a_theta + e (v_theta - e)]` (note the sign consistency with `vp = v_theta - e`).
    - Cam surface coordinates (inward unit normal offset by `R_r`): `x_c = x_p - R_r y_p' / ||P'||`, `y_c = y_p + R_r x_p' / ||P'||`.
    - Undercut criterion on convex pitch segments (`rho_p > 0`): `rho_c = rho_p - R_r > 0` (must hold strictly to prevent cusps or cutter interference).
- **Source:** Robert L. Norton, *Cam Design and Manufacturing Handbook* (2nd ed., 2009), Industrial Press, Chapter 8 (Eq. 8.21-8.42); official resource: https://www.designofmachinery.com/
- **Assumptions & Applicability:** Rigid circular roller maintaining continuous convex/concave conjugate line contact; negligible follower stem deflection. Valid for `roller_follower`.
- **Design Guideline Limits:** Translating roller pressure angle typically limited to `<= 30 deg` (up to `35 deg` absolute max) to prevent guide side-thrust binding.

---

## 2. Oscillating Roller / Finger Follower Kinematics

- **Principle / Equations:**
  - Oscillating arm length `l_r` (`fingerPivotLengthMm` scaled lever distance from pivot to roller center), pivot side sign `sigma in {+1, -1}` (`+1` trailing `finger_follower`, `-1` pivoted `rocker_arm`).
  - Arc displacement approximation along tangent lift coordinate `s(theta)`: `delta(theta) = s(theta) / l_r`, `delta' = v_theta / l_r`, `delta'' = a_theta / l_r`.
  - World-frame roller center trajectory `W(theta) = (Y_w(theta), Z_w(theta))`:
    - `Y_w = Y_0 + l_r sin(delta)`, `Z_w = Z_0 + sigma l_r (1 - cos(delta))`
    - `Y_w' = v_theta cos(delta)`, `Z_w' = sigma v_theta sin(delta)`
    - `Y_w'' = a_theta cos(delta) - (v_theta^2 / l_r) sin(delta)`, `Z_w'' = sigma (a_theta sin(delta) + (v_theta^2 / l_r) cos(delta))`
  - Differentiating `Z_w(theta)` retains all `d(ecc_eff)/d(theta) = Z_w'(theta)` velocity and `Z_w''(theta)` acceleration contributions in cam-fixed pitch tangent `(x_p', y_p')` and second derivative:
    - `A = Y_w' - Z_w`, `B = Z_w' + Y_w`, `A' = Y_w'' - Z_w'`, `B' = Z_w'' + Y_w'`
    - `rho_p = (A^2 + B^2)^(3/2) / (A^2 + B^2 + A B' - B A')`
  - Exact pressure angle `alpha` between instantaneous contact normal `N_w = (B, -A)` and follower roller velocity tangent `t_arm = (cos(delta), sigma sin(delta))`:
    - `sin(alpha) ~ N_w . n_arm_normal`, yielding `tan(alpha) = (A cos(delta) + sigma B sin(delta)) / (B cos(delta) - sigma A sin(delta))`.
- **Source:** Robert L. Norton, *Cam Design and Manufacturing Handbook* (2nd ed., 2009), Industrial Press; Harold A. Rothbart, *Cam Design Handbook* (2004), McGraw-Hill.
- **Assumptions & Applicability:** Rigid arm rotating through finite arc `delta` without clearance loss; arm sweep parameterized around nominal contact `(Y_0, Z_0)`. Higher tolerable pressure angle than translating followers (`<= 35 deg` nominal, `38-40 deg` upper bound) because pivots react side loads through bearings rather than linear guides.

---

## 3. Flat & Mushroom Tappet Conjugate Profile and Hertzian Line Contact

- **Principle / Equations:**
  - Translating flat-faced tappet normal stays fixed (`pressureAngleDeg = 0` assuming centered contact patch):
    - `x_c = (R_b + s) cos(theta) - v_theta sin(theta)`, `y_c = (R_b + s) sin(theta) + v_theta cos(theta)`
    - `rho_c = R_b + s + a_theta` (undercut / cusp occurs if `rho_c <= 0`; minimum tappet face diameter requires `D_face >= 2 max(|v_theta|) + edge margin`).
  - Isotropic steel/iron line-contact Hertzian compressive stress:
    - `1 / E_eq = 2 (1 - nu^2) / E`, `sigma_H = sqrt((F_c * E_eq) / (pi * L_lobe * R_eq))`.
- **Source:** Robert L. Norton, *Cam Design and Manufacturing Handbook* (2009), Eq. 8.33-8.35; Budynas & Nisbett, *Shigley's Mechanical Engineering Design* (McGraw-Hill, Ch. 3).
- **Limitations:** Assumes centered line contact across full `lobeWidthMm` (`edge-loading`, misalignment, EHL pressure spikes, and cam deflection are not resolved via FEA). Crowned mushroom tappets apply an equivalent spherical-to-cylinder approximation (`R_crown = 120 mm`).

---

## 4. Periodic Cubic Hermite Cam Profile Interpolation

- **Principle / Equations:**
  - On normalized interval `t in [0, 1]` over angular sample span `Delta_theta_rad`:
    - `h00(t) = 2t^3 - 3t^2 + 1`
    - `h10(t) = t^3 - 2t^2 + t`
    - `h01(t) = -2t^3 + 3t^2`
    - `h11(t) = t^3 - t^2`
    - `p(t) = h00(t) p0 + h10(t) (v0 * Delta_theta_rad) + h01(t) p1 + h11(t) (v1 * Delta_theta_rad)`
    - Analytical first derivative `dp/dtheta = (dh00 p0 + dh10 m0 + dh01 p1 + dh11 m1) / Delta_theta_rad` strictly matches the interpolated curve slope.
  - Monotone limiter (Fritsch-Carlson) applied to `valveLiftMm` segments near lash take-up prevents overshoot across piecewise corners.
- **Source:** F. N. Fritsch & R. E. Carlson (1980), *"Monotone Piecewise Cubic Interpolation"*, SIAM Journal on Numerical Analysis, 17(2), pp. 238-246.
- **Assumptions:** Uniform or monotonically increasing periodic sample grid over `[-180, +180) degCam` supporting arbitrary resolution (`N >= 2`).

---

## 5. Automotive Valve Timing Conventions, Lash, Motion Ratio & Rise-Return Polynomial Cams

- **Four-Stroke Timing & Phasing:**
  - `720 degCA = 1 complete 4-stroke cycle = 360 degCam` (`1 degCam = 2 degCA`; `camSpeed = 0.5 * crankSpeed`).
  - Unified origin: `0 / 720 degCA = TDC Overlap`, `180 degCA = BDC Intake`, `360 degCA = TDC Combustion (Fire)`, `540 degCA = BDC Power`.
  - Phase relationship: `camAngle = crankAngle / 2 + installedAdvanceDegCam` where advancing (`lobeAngularTrimDegCam < 0`, `installedAdvanceDegCam > 0`) shifts all valve events earlier relative to crankshaft degrees without deforming physical lobe geometry.
- **Standard Checking Heights:**
  - `0.01 mm` (seat floor), `0.10 mm` (Euro service), `0.1524 mm` (`0.006 in` reference baseline aligned with SAE J604 initial lift threshold discussions), `1.00 mm` (JIS/OEM Asian convention), `1.27 mm` (`0.050 in` SAE automotive performance standard).
- **Source:** SAE International Standard **SAE J604** (https://www.sae.org/); Gordon P. Blair, *Design and Simulation of Four-Stroke Engines*, **SAE R-186** (1999).
- **Lash & Motion Ratio (`valveLiftMm`):**
  - Constant-ratio idealized lever model: `rockerOutputDisp = camLift * effectiveRatio`; net valve displacement `valveLift = max(0, rockerOutputDisp - valveLash)`. Where oscillating lever arc kinematics apply, contact/valve travel must be reconciled against net valve lift and explicitly documented as a rigid kinematic lever approximation.
- **Automotive 2-4-5-6-7 Rise-Return Polynomial (`automotive_poly`):**
  - Unlike pure machinery Dwell-Rise-Dwell curves (where apex `y''(1) = 0`), single-dwell automotive rise-return cams use even-power nose terms `y(x) = 1 + c2 x^2 + c4 x^4 + c5 x^5 + c6 x^6 + c7 x^7` (`x = 1 - u`) with `c2 < 0` yielding smooth negative nose deceleration `y''_nose = 2 c2 < 0` and C3 zero-jerk boundary continuity at both seat and apex (`y'''(0) = y'''(1) = 0`), while allowing analytical selection of `c2` to satisfy a target cam nose radius `noseRadiusTargetMm`.
  - **Source:** Gordon P. Blair, *Design and Simulation of Four-Stroke Engines* (SAE R-186, 1999); Harold A. Rothbart, *Cam Design Handbook* (2004).

---

## 6. Valve Spring Coil Bind Geometry, Linear Force & Quasi-Static vs Dynamic Valvetrain Model

- **Static Spring Geometry & Linear Rate:**
  - `openHeight = installedHeight - peakValveLift`
  - `springCompression = installedHeight - currentHeight` (or total deflection from free length `freeLength - currentHeight`)
  - `coilBindClearance = openHeight - solidHeight` (`solidHeight ~ d * (N_t + 1)` for squared-and-ground ends)
  - Recommended minimum open-to-solid coil bind clearance guideline: `>= 1.5 mm` (`~0.060 in` per aftermarket/OEM practice). Incomplete spring height inputs return `Not Evaluated`.
  - Linear helical force: `F(x) = F_seat + k * valveLift` (`k` in `N/mm`, valid only for linear constant-pitch springs above valve unseating).
- **Helical Spring Longitudinal Surge Natural Frequency:**
  - For fixed-fixed parallel ends (retainer & cylinder head pocket): `f_n = (1 / 2) * sqrt(k / m_active)` where exact helical steel wire active mass is `m_active = (pi^2 / 4) * rho * d^2 * D * N_a` (`rho ~ 7850 kg/m^3`). Recommended minimum surge separation ratio: `f_n >= (15 to 20) * (camRPM / 60)`. When wire geometry (`d`, `D`, `N_a`) is omitted, the empirical proxy is explicitly flagged as `'empirical_mass_proxy'`.
- **Source:** Budynas & Nisbett, *Shigley's Mechanical Engineering Design* (McGraw-Hill), Ch. 10 (Spring Surge Wave Equation Eq. 10-37 & Solid Height).
- **Quasi-Static Float Estimate vs Unilateral Contact Valvetrain ODE:**
  - Full dynamic valvetrain bounce/toss simulation requires time-domain ODE integration with unilateral Signorini contact complementarity:
    `m * y'' + c * y' + k * (y + y_0) = F_contact(t)` with `F_contact >= 0`, gap `g = y_cam - y <= 0` (`y >= y_cam` wait/separation `F_contact = 0`), requiring stiff implicit solvers (e.g., HHT-alpha) when impact occurs.
  - CraftLab currently evaluates **`quasiStaticFloatRpm`** via rigid point-by-point force balance `omega_float = sqrt(0.85 * F_spring / (m_eq * |a_neg_valve|))` (with `0.85` compliance/surge margin factor). It does NOT integrate a dynamic bounce ODE, and synthetic 3D float oscillation is strictly avoided/omitted in favor of true kinematic valve lift.
- **Source:** SAE International valvetrain dynamics literature (https://www.sae.org/; lumped-parameter MDOF unilateral contact formulations).

---

## 7. Slider-Crank Kinematics & EHL Central Oil Film Thickness

- **Slider-Crank Piston Crown Depth (`computeSliderCrankDepthMm`):**
  - `x(theta) = r (1 - cos(theta)) + L - sqrt(L^2 - r^2 sin^2(theta))`, requiring `L > r > 0` (`conRodLengthMm > 0.5 * strokeMm`), satisfying exact boundary values `x(0) = 0` (TDC) and `x(pi) = 2r = strokeMm` (BDC).
  - Geometric Dynamic Compression Ratio (Heywood): `DCR = 1 + (CR - 1) * (x(theta_IVC) / strokeMm)` evaluated at curve-derived seat `IVC` (`0.01 mm`).
- **Source:** John B. Heywood, *Internal Combustion Engine Fundamentals* (McGraw-Hill, 1988 / 2018), Ch. 2.
- **Isothermal EHL Film Thickness:**
  - `h_c ~ 1.6 * R_eq * (U^*)^0.7 * (G^*)^0.54 * (W^*)^-0.13`
- **Source:** D. Dowson & G. R. Higginson (1966), *Elasto-Hydrodynamic Lubrication*, Pergamon Press (simplified isothermal smooth line-contact estimate; excludes thermal shear thinning and asperity boundary friction below lambda < 1).
