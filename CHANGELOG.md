# Changelog

All notable changes to **CraftLab** (`v0.1` / `0.1.0`) are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses Semantic Versioning.

---

## [0.1.0] - 2026-11-27 (`v0.1`)

### Added

- **Interactive 3D Engineering Studios (WebGL / React Three Fiber):**
  - **Design Studio:** Parametric F-22A scale airframe loft, Weight & Balance CG envelope, ISA 1976 aerodynamics, Euler-Bernoulli preliminary spar analysis, F110-GE-129 dual-spool turbofan cutaway (sections A-G), and parametric KJ-66 class micro-jet Brayton core with volumetric afterburner shader FX.
  - **Piston ICE Studio:** Multi-bank kinematics and thermodynamics across Single, Inline 2-6, V-Twin, V4, V6, V8, V10, V12 (60 deg / 65 deg split-pin), Boxer-4/6, and Radial 7-cylinder engines with Heywood Otto/Diesel efficiency, Chen-Flynn FMEP, FEAD belt/chain packaging, and extracted GLB/rig animations (including 2JZ-GTE and Atlas I4).
  - **Camshaft & Valvetrain Studio:** Conjugate cam lobe synthesis (`cycloidal`, `shm`, `modified_sine`, `polynomial_345`, `polynomial_4567`, `automotive_poly`, `custom_spline`), flat/mushroom/roller/finger/rocker followers, 720-degCA valvetrain lift/velocity/jerk/Hertz charts, polar timing wheel, workshop metrology & ISO GUM U95 uncertainty solver, STL/OBJ/GLB/CSV/DXF CAD export, and 51+ OEM/Indonesia/Motorsport presets.
  - **Electric Motor Studio:** BLDC outrunner, IPM PMSM, and dual-rotor axial-flux electromagnetic, KVL, Steinmetz core loss, IEEE Std 112 Method B stray-load efficiency, and Class-H winding thermal simulation.
- **Core Platform & Persistence:**
  - Engineering Calculator, Scientific Library, Material Database (`Al 6061-T6`, `Ti-6Al-4V`, composites, hardened cam alloys), Components Library, Simulation Center (Web Worker sweeps), IndexedDB workspace persistence, and bilingual EN/ID UI with Eye-Comfort themes (`Soft Dark`, `Dark CAD`, `Light Mode`).
  - Regression test suite ([engineering-audit-regression.test.ts](src/tests/engineering-audit-regression.test.ts)) and Playwright E2E coverage across desktop, tablet, and mobile viewports.
- **Vercel Deployment & Documentation Architecture:**
  - Production-ready [`vercel.json`](vercel.json) (SPA fallback rewrites, immutable asset caching, `.glb`/`.stl` binary CAD MIME headers, security headers) and [`.vercelignore`](.vercelignore).
  - Structured [`docs/`](docs/README.md) hierarchy covering system architecture, Vercel deployment, engine data maintenance, engineering audits, and desktop/mobile screenshots.

### Changed

- Upgraded core platform stack to **React 19.3**, **Vite 8.4**, **React Three Fiber 9.8**, **Drei 10.7**, **Three.js 0.187**, **Tailwind CSS 4.3**, **TypeScript 6.0**, **Zustand 5.1**, **Zod 4.6**, **Recharts 3.11**, **Vitest 5.1**, and **ESLint 10.15**.
- Synchronized all package and module manifests to version `0.1.0` (`v0.1` release baseline).
- Compacted mobile studio headers with floating contextual 3D viewport toolbars and responsive settings drawers across Camshaft, Design, Piston ICE, and Electric Motor studios.
- Optimized 3D `.glb` assets with Draco mesh compression, `dedup`, and WebP PBR textures (`74.66 MB` -> `22.03 MB`, preserving hierarchy/animations), removed eager F-22 GLB preloading, enabled idle on-demand Three.js `frameloop="demand"` across all four 3D viewports, and code-split Three.js WebGL viewports via `React.lazy` for faster Vercel edge delivery.

### Fixed

- Serialized IndexedDB writes, deduplicated `initialize()`, isolated project duplication/deletion hydration, fixed bidirectional Piston-Camshaft coupling, and added GPU geometry/material/mixer disposal across WebGL viewports.
- Remediated Dowson (1968) EHL oil film scaling, flat-tappet undercut checks, lash-ramp zero Hertz contact stress, 0/360 TDC bisection wrap-around, multi-bank V12/V10/Boxer firing phase ordering, quality-governed Diesel cutoff-ratio thermodynamics, Electric Motor KVL bounds, NASA-7 turbofan `cpAir`/augmentor pressure loss, US Standard Atmosphere 1976 stratospheric density, CalculiX `mm-tonne-s-MPa` deck units, and `no-useless-assignment` / strict React 19 TypeScript checks.

[0.1.0]: https://github.com/kaivyy/CraftLab/releases/tag/v0.1
