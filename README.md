<div align="center">

<img src="docs/assets/craftlab-logo.svg" width="72" height="72" alt="CraftLab Logo" />

# CRAFTLAB

**Modular 3D CAD & Engineering Physics Simulation Platform (`v0.1`)**

[![Version](https://img.shields.io/badge/version-v0.1.0-00D9FF?style=for-the-badge&logo=semanticrelease&logoColor=080808)](https://github.com/kaivyy/CraftLab/releases/tag/v0.1)
[![React](https://img.shields.io/badge/React-19.3-61DAFB?style=for-the-badge&logo=react&logoColor=080808)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-0.187-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge)](LICENSE)

[Documentation Hub](docs/README.md) · [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) · [Vercel Guide](docs/deployment/VERCEL.md) · [Changelog](CHANGELOG.md)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fkaivyy%2FCraftLab)

</div>

---

CraftLab is a browser-native engineering CAD workbench combining **interactive 3D WebGL assemblies** with **real-time analytical physics solvers** across Aerospace Propulsion, Multi-Bank Piston ICE, Camshaft & Valvetrain Kinematics, Electric Motors, and General Engineering Calculations. Designed for desktop CAD workstations and mobile workshops alike, with offline-first IndexedDB persistence and bilingual **EN / ID** support.

<div align="center">
  <img src="docs/assets/screenshots/02-design-studio-f110-cutaway.png" alt="CraftLab Design Studio - F110-GE-129 Turbofan 3D Cutaway" width="100%" />
  <br />
  <sub><b>Design Studio:</b> 126-part GE F110-GE-129 dual-spool turbofan cutaway (sections A-G), NASA-7 thermodynamic telemetry, and parametric F-22 airframe / KJ-66 micro-jet solver.</sub>
</div>

---

## Visual Tour

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/01-workspace-dashboard.png" alt="Engineering Workspace Dashboard" />
      <br />
      <sub><b>Engineering Workspace</b> - Active project summary, quick studio launchers, materials & formula shortcuts.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/03-piston-engine-studio.png" alt="Piston Engine Studio 3D Cutaway" />
      <br />
      <sub><b>Piston ICE Studio</b> - Multi-bank slider-crank kinematics (Single to V12, Boxer, Radial), firing order, & Heywood thermo metrics.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/04-camshaft-studio-desktop.png" alt="Camshaft Designer Desktop" />
      <br />
      <sub><b>Camshaft & Valvetrain Studio (Desktop)</b> - Conjugate cam profiles, Dowson EHL oil film, Hertz stress, PTV check, & 720-degCA polar wheel.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/screenshots/05-electric-motor-studio.png" alt="Electric Motor Studio" />
      <br />
      <sub><b>Electric Motor Studio</b> - IPM PMSM, BLDC outrunner, & axial-flux topology with KVL limits, Steinmetz core loss, & IEEE 112 efficiency.</sub>
    </td>
  </tr>
</table>

<details>
<summary><b>Mobile Workshop Experience (390px Responsive CAD Layout)</b></summary>
<br />
<div align="center">
  <img src="docs/assets/screenshots/06-mobile-camshaft-studio.png" alt="Mobile Camshaft Studio Responsive Layout" width="340" />
  <br />
  <sub>Floating inside-3D viewport icon controls, compact studio switcher, unified Settings drawer, and one-hand bottom navigation.</sub>
</div>
</details>

---

## Key Engineering Modules

| Module | Physical Models & Equations | Key Features |
| :--- | :--- | :--- |
| **Aircraft & Propulsion** | US Standard Atmosphere 1976 (`0-32 km`), NASA-7 dry air `cp(T)`, Mattingly dual-spool turbofan + Rayleigh augmentor pressure drop, Euler-Bernoulli cantilever spar | Parametric F-22A loft, symmetry audit, Weight & Balance CG scenarios, electrical bus validation, F110/F119 cycle + KJ-66 micro-jet + CalculiX FEA & CadQuery STEP export |
| **Piston ICE Studio** | Heywood Otto/Diesel cutoff-ratio thermodynamics, Chen-Flynn FMEP, Taylor Mach choke, FEAD belt/chain clearance geometry | 16 benchmark engines (`2JZ-GTE`, `Coyote V8`, `Ferrari F140 V12`, `Boxer-6`, `Radial 7-Cyl`), real GLB/rig animations, live Otto/Diesel/Boost sweep |
| **Camshaft & Valvetrain** | Conjugate synthesis (`Cycloidal`, `SHM`, `Mod Sine`, `3-4-5`, `4-5-6-7`, `Auto Poly`, `Hermite Spline`), Blair SAE R-186 valve float, Dowson (1968) EHL, Hertz line/cyl contact, Shigley helical spring surge, ISO GUM `U95` | 51+ OEM/Indonesia/Motorsport presets, bidirectional Piston-Camshaft sync, workshop metrology (Piston-Stop TDC bisection & dial gauge solver), STL/OBJ/GLB/CSV/DXF export & Job Sheet print |
| **Electric Motors** | Hanselman `Kt = 30/(pi*Kv)`, Kirchhoff Voltage Law ceiling `(V - E)/(2*R)`, Steinmetz hysteresis/eddy core loss, IEEE Std 112 stray-load loss | IPM PMSM, BLDC Outrunner, Hub Drive, Axial-Flux topologies with `LCM(Slots, Poles)` cogging index & Class-H thermal check |
| **Engineering Core** | `mathjs` unit-aware SI converter, central-difference differentiation, Simpson integration, bracketed bisection solver | Scientific Calculator, Scientific Library, 12-alloy & composite Material Database, Components Library, Simulation Center (Web Worker sweeps), IndexedDB project versioning |

---

## Architecture Overview

```mermaid
flowchart LR
  UI["App Views & Studio Controls<br/>(React 19 + Tailwind CSS 4.3)"]
  Store["Zustand 5.1 Serialized Store"]
  IDB["IndexedDB Persistence<br/>(idb 8.0 + write queue)"]
  Worker["Async Simulation Worker"]
  Solvers["Physics & Metrology Solvers<br/>(Aero, Turbofan, ICE, Camshaft, EM)"]
  R3F["React Three Fiber 9.8 + Three.js 0.187<br/>(Parametric & GLB/STL Viewports)"]

  UI --> Store
  Store <--> IDB
  UI --> Worker
  UI --> Solvers
  Store --> Solvers
  Store --> R3F
```

See [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md) for the complete module map and engineering invariants.

---

## Modern Stack (`v0.1.0`)

| Layer | Technology | Version |
| :--- | :--- | :--- |
| UI Framework | React + React DOM | `19.3.1` |
| Bundler & Compiler | Vite (Rolldown) + TypeScript | `8.4.0` / `6.0.2` |
| 3D / WebGL | Three.js + React Three Fiber + Drei | `0.187.0` / `9.8.2` / `10.7.9` |
| Styling & Icons | Tailwind CSS v4 + Lucide React | `4.3.5` / `1.82.0` |
| State & Storage | Zustand + `idb` (IndexedDB) | `5.1.0` / `8.0.4` |
| Data Viz & Validation | Recharts + Zod + Math.js | `3.11.2` / `4.6.7` / `15.3.0` |
| Testing & Quality | Vitest + Testing Library + Playwright + ESLint | `5.1.2` / `16.3.3` / `1.65.1` / `10.15.0` |

---

## Getting Started

### Prerequisites

- **Node.js** `>= 22.12.0`
- **npm** `>= 10`

### Local Development

```bash
git clone https://github.com/kaivyy/CraftLab.git
cd CraftLab
npm ci
npm run dev
```

Open `http://127.0.0.1:3333` in your browser.

### Quality, Build & Test Commands

```bash
npm run typecheck   # TypeScript static analysis (tsc --noEmit)
npm run lint        # ESLint 10 code quality checks
npm test            # Vitest 5 unit, physics, math, 3D & UI suites (11 files, 117 tests)
npm run build       # Strict project build (tsc -b && vite build -> dist/)
npm run test:e2e    # Playwright Chromium E2E across Desktop, Tablet & Mobile
```

---

## Deploy to Vercel

CraftLab ships with out-of-the-box Vercel support via [`vercel.json`](vercel.json) and [`.vercelignore`](.vercelignore):

- **Automatic Vite preset** with `npm run build` outputting static `dist/`.
- **SPA fallback rewrites** keeping `/assets/*` and `/models/*` binary CAD paths clean.
- **Content-Type & caching headers** tuned for `.glb` (`model/gltf-binary`), `.stl` (`model/stl`), and immutable hashed JS/CSS chunks.
- **Node.js `>=22.12.0`** enforced in [`package.json`](package.json).

**Quick Deploy via CLI:**

```bash
npm i -g vercel
vercel --prod
```

Full checklist and troubleshooting: [Deploying CraftLab to Vercel](docs/deployment/VERCEL.md).

---

## Repository & Docs Structure

```text
CraftLab/
├── docs/
│   ├── README.md                        # Documentation index
│   ├── ENGINE_DATA_MAINTENANCE.md       # OEM engine & camshaft database maintenance rules
│   ├── architecture/
│   │   └── SYSTEM_ARCHITECTURE.md       # Solvers, store serialization, and WebGL pipeline
│   ├── audits/                          # Engineering & valve-timing deep audit records
│   ├── assets/
│   │   ├── craftlab-logo.svg            # Brand mark
│   │   └── screenshots/                 # Live desktop & mobile captures
│   ├── deployment/
│   │   └── VERCEL.md                    # Vercel deployment & header tuning guide
│   └── superpowers/plans/               # Historical technical plans
├── e2e/                                 # Playwright desktop/mobile E2E specifications
├── public/models/                       # GLB/STL 3D CAD assets & attribution
├── scripts/                             # Asset build scripts
├── src/                                 # Application source, solvers, viewports, and Vitest suites
├── CHANGELOG.md                         # Release notes (v0.1.0)
├── LICENSE                              # MIT License
├── package.json                         # v0.1.0 dependencies & scripts
├── vercel.json                          # Vercel SPA + CAD asset configuration
└── vite.config.ts                       # Vite 8 configuration
```

---

## License

Released under the [MIT License](LICENSE). 3D CAD asset credits are listed in [`public/models/ATTRIBUTION.md`](public/models/ATTRIBUTION.md).
