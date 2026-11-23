export type AssemblyStage = 1 | 2 | 3 | 4;

export type AssemblyGroup =
  | 'airframe'
  | 'control_surface'
  | 'propulsion'
  | 'gear'
  | 'cockpit'
  | 'internal';

export interface AssemblyPartMeta {
  id: string;
  label: string;
  group: AssemblyGroup;
  stage: AssemblyStage;
  /** Exploded offset in model meters (X aft, Y up, Z starboard) at full disassembly */
  explodeOffsetM: [number, number, number];
  /** Part whose offset is inherited (control surface rides with its wing) */
  parent?: string;
  description: string;
}

export const STAGE_WINDOWS: Record<AssemblyStage, [number, number]> = {
  1: [0.0, 0.28],
  2: [0.22, 0.56],
  3: [0.48, 0.8],
  4: [0.7, 1.0],
};

export const STAGE_LABELS: Record<AssemblyStage, string> = {
  1: 'Stage 1/4: Landing Gear',
  2: 'Stage 2/4: Canopy & Control Surfaces',
  3: 'Stage 3/4: Wings, Tails & Intakes',
  4: 'Stage 4/4: Nozzles, Turbines & Internal Bays',
};

const P = (
  id: string,
  label: string,
  group: AssemblyGroup,
  stage: AssemblyStage,
  explodeOffsetM: [number, number, number],
  description: string,
  parent?: string
): AssemblyPartMeta => ({ id, label, group, stage, explodeOffsetM, description, parent });

export const ASSEMBLY_PARTS: AssemblyPartMeta[] = [
  P('fuselage', 'Chined Fuselage', 'airframe', 3, [0, 0, 0], 'Primary structure and reference frame. Remains fixed during disassembly.'),
  P('gear_nose', 'Nose Landing Gear', 'gear', 1, [0, -0.32, 0], 'Nose strut, wheel and bay doors.'),
  P('gear_left', 'Main Landing Gear (Port)', 'gear', 1, [0, -0.32, -0.12], 'Port main strut, wheel and doors.'),
  P('gear_right', 'Main Landing Gear (Starboard)', 'gear', 1, [0, -0.32, 0.12], 'Starboard main strut, wheel and doors.'),
  P('canopy', 'Cockpit Canopy', 'cockpit', 2, [0, 0.32, 0], 'Single-piece canopy transparency.'),
  P('slat_left', 'Leading-Edge Flap (Port)', 'control_surface', 2, [-0.12, 0.02, -0.16], 'Port leading-edge flap.', 'wing_left'),
  P('slat_right', 'Leading-Edge Flap (Starboard)', 'control_surface', 2, [-0.12, 0.02, 0.16], 'Starboard leading-edge flap.', 'wing_right'),
  P('flap_left', 'Flaperon (Port)', 'control_surface', 2, [0.18, 0, -0.1], 'Port inboard trailing-edge flaperon.', 'wing_left'),
  P('flap_right', 'Flaperon (Starboard)', 'control_surface', 2, [0.18, 0, 0.1], 'Starboard inboard trailing-edge flaperon.', 'wing_right'),
  P('aileron_left', 'Aileron (Port)', 'control_surface', 2, [0.2, 0, -0.2], 'Port outboard aileron.', 'wing_left'),
  P('aileron_right', 'Aileron (Starboard)', 'control_surface', 2, [0.2, 0, 0.2], 'Starboard outboard aileron.', 'wing_right'),
  P('rudder_left', 'Rudder (Port)', 'control_surface', 2, [0.16, 0.12, -0.06], 'Port rudder on canted vertical tail.', 'vstab_left'),
  P('rudder_right', 'Rudder (Starboard)', 'control_surface', 2, [0.16, 0.12, 0.06], 'Starboard rudder on canted vertical tail.', 'vstab_right'),
  P('wing_left', 'Main Wing (Port)', 'airframe', 3, [0, 0, -0.45], 'Port diamond-planform wing panel.'),
  P('wing_right', 'Main Wing (Starboard)', 'airframe', 3, [0, 0, 0.45], 'Starboard diamond-planform wing panel.'),
  P('hstab_left', 'Horizontal Stabilator (Port)', 'airframe', 3, [0.25, 0, -0.3], 'Port all-moving horizontal tail.'),
  P('hstab_right', 'Horizontal Stabilator (Starboard)', 'airframe', 3, [0.25, 0, 0.3], 'Starboard all-moving horizontal tail.'),
  P('vstab_left', 'Vertical Tail (Port)', 'airframe', 3, [0.1, 0.3, -0.22], 'Port canted vertical stabilizer.'),
  P('vstab_right', 'Vertical Tail (Starboard)', 'airframe', 3, [0.1, 0.3, 0.22], 'Starboard canted vertical stabilizer.'),
  P('intake_left', 'Caret Intake (Port)', 'propulsion', 3, [-0.2, 0, -0.3], 'Port caret inlet and duct.'),
  P('intake_right', 'Caret Intake (Starboard)', 'propulsion', 3, [-0.2, 0, 0.3], 'Starboard caret inlet and duct.'),
  P('cockpit', 'Cockpit Tub & Displays', 'cockpit', 3, [0, 0.18, 0], 'Cockpit tub, seat area and display surfaces.'),
  P('nozzle_left', '2D Vectoring Nozzle (Port)', 'propulsion', 4, [0.45, 0, -0.05], 'Port pitch-vectoring exhaust nozzle.'),
  P('nozzle_right', '2D Vectoring Nozzle (Starboard)', 'propulsion', 4, [0.45, 0, 0.05], 'Starboard pitch-vectoring exhaust nozzle.'),
  P('turbine_rear_left', 'Turbine Face (Port)', 'propulsion', 4, [0.28, -0.08, -0.15], 'Port engine turbine stage visual.'),
  P('turbine_rear_right', 'Turbine Face (Starboard)', 'propulsion', 4, [0.28, -0.08, 0.15], 'Starboard engine turbine stage visual.'),
  P('turbine_front_left', 'Compressor Fan (Port)', 'propulsion', 4, [-0.3, -0.1, -0.24], 'Port engine compressor face visual.'),
  P('turbine_front_right', 'Compressor Fan (Starboard)', 'propulsion', 4, [-0.3, -0.1, 0.24], 'Starboard engine compressor face visual.'),
  P('fuel_tank_main', 'Main Fuel Tank (RC Placeholder)', 'internal', 4, [0, 0.45, 0], 'Parametric RC fuel container from the Fuel System workspace.'),
  P('fuel_tank_aux', 'Header Tank (RC Placeholder)', 'internal', 4, [-0.1, 0.56, 0], 'Parametric RC header tank from the Fuel System workspace.'),
  P('avionics_bay', 'Avionics Bay (RC Placeholder)', 'internal', 4, [-0.15, 0.4, 0], 'Flight controller, receivers and avionics batteries.'),
];

export const ASSEMBLY_PART_MAP: Record<string, AssemblyPartMeta> = Object.fromEntries(
  ASSEMBLY_PARTS.map((p) => [p.id, p])
);

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function stageProgress(stage: AssemblyStage, progress01: number): number {
  const [a, b] = STAGE_WINDOWS[stage];
  const t = Math.min(1, Math.max(0, (progress01 - a) / (b - a)));
  return easeInOutCubic(t);
}

export function computeStagedExplodeOffset(
  partId: string,
  progress01: number
): [number, number, number] {
  const meta = ASSEMBLY_PART_MAP[partId];
  if (!meta) return [0, 0, 0];
  const k = stageProgress(meta.stage, progress01);
  const own: [number, number, number] = [
    meta.explodeOffsetM[0] * k || 0,
    meta.explodeOffsetM[1] * k || 0,
    meta.explodeOffsetM[2] * k || 0,
  ];
  if (meta.parent) {
    const p = computeStagedExplodeOffset(meta.parent, progress01);
    return [own[0] + p[0] || 0, own[1] + p[1] || 0, own[2] + p[2] || 0];
  }
  return own;
}

export function getAssemblyStageLabel(progress01: number): string {
  if (progress01 <= 0.001) return 'Assembled';
  if (progress01 >= 0.999) return 'Fully Disassembled';
  const stages: AssemblyStage[] = [4, 3, 2, 1];
  for (const s of stages) {
    if (progress01 >= STAGE_WINDOWS[s][0]) return STAGE_LABELS[s];
  }
  return STAGE_LABELS[1];
}
