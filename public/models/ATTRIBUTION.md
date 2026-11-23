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

## 3. KJ-66 Micro-Turbojet Reference STL Overlays (`repos/kj66_*.stl`)
- `kj66_fuel_chamber.stl`: Sourced from https://github.com/Akash-9070/Turbo3D (MIT License).
- `kj66_turbojet_cutaway.stl`, `kj66_turbojet_full.stl`: Sourced from https://github.com/Aditya200247/Micro-Turbojet (educational visual reference).

## 4. Internet-Extracted Reciprocating Piston & Electric Motor CAD Models (`engines/*.glb`)
- **`engines/2cyl-inline.glb`:** Khronos Group glTF Sample Models (`2CylinderEngine.glb`), original industrial CAD by Dassault Systemes, Creative Commons Attribution 4.0 (CC-BY-4.0), https://github.com/KhronosGroupArchives/glTF-Sample-Models
- **`engines/inline4-atlas.glb`:** SampleSize1 `Engine-Atlas` (`engine.glb`), 223-node 2.0L DOHC Inline-4 mechanical CAD assembly, MIT License, Copyright (c) 2026 SampleSize_1, https://github.com/SampleSize1/Engine-Atlas (decoded from EXT_meshopt_compression to standard glTF 2.0 binary for universal WebGL loading).
- **`engines/inline6-2jz.glb`:** Vivek Babunaidu `expert-engine` (`Inline_6_engine.glb`), 246-node / 69-mesh DOHC Inline-6 assembly used as Toyota 2JZ-GTE class 3D CAD, MIT License, https://github.com/vivekbabunaidu-lang/expert-engine
- **`engines/v8-crossplane.glb`:** Vivek Babunaidu `expert-engine` (`v8_engine.glb`), 68-mesh DOHC V8 assembly simplified and pruned cleanly via `@gltf-transform/cli` from 56 MB to ~9.6 MB web GLB, MIT License, https://github.com/vivekbabunaidu-lang/expert-engine
- **`engines/boxer-flat.glb`:** JimmyAung711 `Boxer-engine-CAD-using-Onshape` (`boxer engine.stl`), Flat Boxer piston engine assembly exported from Onshape CAD, converted to binary glTF 2.0 and welded for web WebGL playback, https://github.com/JimmyAung711/Boxer-engine-CAD-using-Onshape
- **`engines/bldc-motor.glb`:** FatimaSarwarA `BLDC-Motor` (`STL Files/Rotor 2.0.STL` & `Stator Base final.STL`), packed into dual-mesh binary glTF 2.0 assembly with PBR rotor & copper stator materials, https://github.com/FatimaSarwarA/BLDC-Motor
