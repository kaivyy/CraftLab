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

## 4. Internet-Extracted Reciprocating Piston & Electric Motor 3D Models (`engines/*.glb`)
Sourced from the AllenAI Objaverse Creative Commons repository (`allenai/objaverse`) and open-source GitHub CAD archives, optimized for standard glTF 2.0 WebGL loading:

- **`engines/v12-supercar.glb`:** *Engine Lamborghini V12 6.5L/19L SDC* by `Lambo_SC04` (Sketchfab/Objaverse UID `16d4a2d9ee954bdd8ccf71fcf647b52b`, CC-BY-4.0), 23 meshes, 7 PBR textures.
- **`engines/v8-animated.glb`:** *Animated Engine V8* by `meeww` (UID `b0dbf778b81e4afba4edf11336e2a099`, CC-BY-4.0), animated multi-part V8 with clearcoat/transmission materials & 40 PBR textures.
- **`engines/v6-fsi.glb`:** *V6 FSI Engine Block* by `javierggonzalez` (UID `8e89ab3d4f9d42378be2b3b859825be9`, CC-BY-4.0), textured V6 DOHC assembly.
- **`engines/inline6-2jz.glb`:** *2JZ-GE Engine* by `rpautomotive` (UID `0289ac9eb3fb4e7eba1535fba6043024`, CC-BY-NC-SA-4.0), 348 nodes / detailed DOHC straight-6 with pistons, rods, cams & manifolds.
- **`engines/inline6-turbo.glb`:** *Inline-6 Engine with Valve Cover & Manifolds* by `DiccChops` (UID `f4ea44761acc43a1b4839c2941e7dd4b`, CC-BY-4.0), 32 nodes, textured straight-6 assembly.
- **`engines/inline4-atlas.glb`:** *Engine-Atlas 2.0L DOHC Inline-4* by `SampleSize1` (https://github.com/SampleSize1/Engine-Atlas, MIT License, Copyright (c) 2026 SampleSize_1), 223 named mechanical parts.
- **`engines/2cyl-inline.glb`:** *2-Cylinder Engine* (Dassault Systemes / Khronos Group glTF Sample Models, CC-BY-4.0, https://github.com/KhronosGroupArchives/glTF-Sample-Models), 29 meshes / 82 nodes.
- **`engines/vtwin-moto.glb`:** *V-Twin Engine with Cooling Fins & Exhaust* by `Kevin.Popescu` (UID `3f84202966224bf3ac83b047b11b76a9`, CC-BY-4.0), 134 nodes, 66 meshes.
- **`engines/single-1cyl.glb`:** *Single-Cylinder Finned Internal Combustion Engine* by `anjikosanagi` (UID `b9c46eb3c51d43b2a561c9dec106e61e`, CC-BY-4.0).
- **`engines/boxer-flat6.glb`:** *F6 Boxer Engine* by `scudmorello` (UID `5700259eeb494b8f8a0b8f63486c59cc`, CC-BY-4.0), 23 nodes, 15 PBR materials.
- **`engines/radial-7cyl.glb`:** *7-Cylinder Radial Aircraft Engine* by `sparklehorse77` (UID `e10a5c8915f1414099b317bfee74d8d2`, CC-BY-4.0), 274 nodes.
- **`engines/ev-tesla-motor.glb`:** *Tesla EV Traction Motor* by `jtressle` (UID `0af27b089f6a484190767e0194ed6fd7`, CC-BY-4.0).
- **`engines/bldc-outrunner.glb`:** *DJI Phantom 4 BLDC Motor* by `Flikd_Design` (UID `bd5e4fb4da604041962d4f4963027fde`, CC-BY-4.0), animated outrunner rotor & copper stator windings.
- **`engines/bldc-hub.glb`:** *BLDC Motor Concept* by `LUNATIK2114` (UID `691b1131608843a6814f6b5d6957935f`, CC-BY-4.0), 33 nodes.
- **`engines/ac-motor.glb`:** *AC Induction Motor & Rotor* by `ciobanumihaiioan` (UID `2a46881bb0384c6397b307b4158b7a37`, CC-BY-4.0), animated industrial motor & rotor assembly.
