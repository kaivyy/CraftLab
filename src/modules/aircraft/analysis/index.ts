import { boxesIntersect, boxOverlapVolumeMm3 } from '@/core/engineering/coordinate-system';
import type { GeneratedAircraftPart } from '../geometry/parametricAircraft';

export interface InterferenceFinding {
  partA: string;
  partB: string;
  overlapVolumeCm3: number;
  severity: 'warning' | 'error';
  note: string;
}

const INTERNAL_CHECK_PAIRS: Array<[string, string, string]> = [
  ['fuel_tank_main', 'avionics_bay', 'Main fuel tank overlaps avionics compartment envelope.'],
  ['fuel_tank_main', 'engine_left', 'Main fuel tank intersects left engine installation envelope.'],
  ['fuel_tank_main', 'engine_right', 'Main fuel tank intersects right engine installation envelope.'],
  ['fuel_tank_aux', 'avionics_bay', 'Auxiliary tank overlaps avionics compartment envelope.'],
  ['fuel_tank_aux', 'fuel_tank_main', 'Main and auxiliary fuel tank envelopes overlap.'],
  ['engine_left', 'engine_right', 'Left and right engine envelopes intersect along centerline.'],
  ['avionics_bay', 'landing_gear_nose', 'Avionics bay intersects nose landing gear bay placeholder.'],
];

export function checkInternalInterference(parts: GeneratedAircraftPart[]): InterferenceFinding[] {
  const map = new Map(parts.map((p) => [p.id, p]));
  const findings: InterferenceFinding[] = [];

  for (const [idA, idB, note] of INTERNAL_CHECK_PAIRS) {
    const a = map.get(idA as GeneratedAircraftPart['id']);
    const b = map.get(idB as GeneratedAircraftPart['id']);
    if (!a || !b) continue;
    if (boxesIntersect(a.boundingBoxMm, b.boundingBoxMm, 0)) {
      const volMm3 = boxOverlapVolumeMm3(a.boundingBoxMm, b.boundingBoxMm);
      if (volMm3 > 1) {
        findings.push({
          partA: a.label,
          partB: b.label,
          overlapVolumeCm3: volMm3 / 1000,
          severity: volMm3 > 5000 ? 'error' : 'warning',
          note,
        });
      }
    }
  }

  return findings;
}
