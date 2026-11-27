# CraftLab System Architecture

CraftLab is a browser-native modular engineering workbench combining real-time 3D WebGL CAD visualization, client-side physics solvers, and offline-first project persistence.

---

## 1. High-Level Architecture

```mermaid
flowchart LR
  UI["App Views & Studio Controls<br/>src/app/views + src/components"]
  Store["Zustand Global Store<br/>src/stores/useAppStore.ts"]
  IDB["IndexedDB Persistence<br/>src/core/project/project-persistence"]
  Worker["Simulation Web Worker<br/>src/workers/simulationClient.ts"]

  subgraph Solvers["Engineering & Physics Solvers (src/modules + src/core)"]
    Aero["Aircraft Aero, W&B, Structures, Electrical"]
    Cam["Camshaft Kinematics, Hertz, Dowson EHL, Metrology"]
    Piston["Multi-Bank ICE Thermodynamics & Timing"]
    Turbine["Micro-Jet Brayton & F110/F119 Turbofan Cycle"]
    Motor["Electric Motor KVL & IEEE 112 Loss Model"]
    Formula["Math Engine & US Std Atmosphere 1976"]
  end

  subgraph WebGL["3D CAD & Cutaway Engine (src/three)"]
    Viewports["R3F Canvas & Contextual Toolbars"]
    Models["Procedural Parametric & GLB/STL Models"]
    Rigs["Kinematics Rigs (2JZ, Atlas I4, 2-Cyl)"]
    FX["Volumetric Afterburner & Combustion FX"]
  end

  UI --> Store
  Store <--> IDB
  UI --> Worker
  UI --> Solvers
  Store --> Solvers
  Store --> Viewports
  Viewports --> Models
  Models --> Rigs
  Models --> FX
```

---

## 2. Directory Layout

```text
craftlab/
├── docs/                           # Organized documentation & screenshots
│   ├── README.md                   # Documentation hub
│   ├── ENGINE_DATA_MAINTENANCE.md  # OEM engine & camshaft catalog guide
│   ├── architecture/               # System & solver architecture docs
│   ├── audits/                     # Engineering & valve-timing audit reports
│   ├── assets/screenshots/         # Desktop & mobile UI/3D screenshots
│   ├── deployment/                 # Hosting guides (Vercel)
│   └── superpowers/plans/          # Historical implementation plans
├── e2e/                            # Playwright end-to-end browser verification
├── public/models/                  # GLB, STL, and rig JSON 3D assets
├── scripts/                        # CAD/GLB generation utilities
├── src/
│   ├── app/views/                  # Studio workspaces (Design, Piston, Camshaft, Motor, Tools)
│   ├── components/                 # CAD UI primitives, charts, timing wheels, navigation
│   ├── core/                       # Engineering constants, formulas, materials, persistence, i18n
│   ├── modules/                    # Domain physics solvers (aircraft, camshaft, piston, jet, motor)
│   ├── stores/                     # Serialized Zustand + IndexedDB state management
│   ├── tests/                      # Vitest unit, math, UI, and 3D contract suites
│   ├── three/                      # React Three Fiber viewports, procedural meshes, shaders
│   ├── types/                      # Strict TypeScript domain contracts
│   └── workers/                    # Asynchronous simulation worker client
├── index.html                      # Entry document
├── package.json                    # Dependencies, scripts, and Node engine constraints
├── vercel.json                     # Vercel SPA routing & asset caching configuration
└── vite.config.ts                  # Vite bundler & chunking configuration
```

---

## 3. Core Design Guarantees

1. **Serialized Persistence & Project Isolation:** IndexedDB writes pass through a serialized promise queue keyed cleanly against local session epochs, isolating per-project camshaft, piston, jet, turbofan, electric motor, and aircraft datasets.
2. **Bidirectional Piston-Camshaft Coupling:** Changes in Camshaft Studio flow atomically to linked Piston ICE thermodynamics (curtain area, IVC timing, overlap reversion, spring float margin), while live piston bore/stroke/RPM changes reflect back while linked.
3. **WebGL Resource Hygiene:** Procedural `BufferGeometry` and `Material` allocations are disposed on rebuild/unmount, GLTF `AnimationMixer` roots are uncached cleanly, and all viewports bind WebGL context-loss recovery listeners.
4. **Scientific & OEM Provenance:** Solvers map directly to textbook and standard equations including Dowson (1968) EHL, Blair SAE R-186 valve float, Heywood Otto/Diesel thermodynamics, Mattingly augmented turbofan cycle, IEEE Std 112 motor efficiency, NASA-7 gas polynomials, US Standard Atmosphere 1976, and CalculiX `mm-tonne-s-MPa` decks.
