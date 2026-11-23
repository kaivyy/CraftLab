# 3D Model Attributions

## 1. F-22A Raptor Airframe (`f22-raptor.glb`)
Converted from the open-source FlightGear F-22A Raptor model (`Models/F-22.ac`) published in:
https://github.com/FGMEMBERS/F-22

- **License:** GNU General Public License v2.0 (GPL-2.0)
- **Conversion Script:** `scripts/build_f22_glb.py`
- **Modifications:** Remapped to CRAFTLAB coordinate convention (X longitudinal, Y vertical, Z lateral), uniformly scaled to 1.96 m overall length, regrouped into 28 named assembly parts with local pivots, assigned stealth PBR materials.

## 2. F110-GE-129 Augmented Turbofan Engine (`f110-turbofan.glb` & `f110-parts.json`)
Sourced from Keenan Casalegno's parametric F110-GE-129 turbofan project:
https://github.com/krabduke/f110-turbofan

- **Copyright:** Copyright (c) 2026 Keenan Casalegno
- **License:** MIT License
- **Contents:** 126 named multi-part sub-assemblies spanning 9 modules (Inlet & Fan, HP Compressor, Combustor, Turbines, Augmentor, Nozzle, Casings & Frames, Shafts & Bearings, and Accessories including fuel lines, oil system, gearbox, ignition exciters, and electrical harnesses).
