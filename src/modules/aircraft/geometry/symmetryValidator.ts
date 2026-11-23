import type { AircraftPartId, SymmetryCheckItem, SymmetryValidationReport } from '@/types/aircraft';
import { COORDINATE_CONVENTION } from '@/core/engineering/coordinate-system';
import type { GeneratedAircraftPart } from './parametricAircraft';

const MIRROR_PAIRS: Array<{ name: string; left: AircraftPartId; right: AircraftPartId }> = [
  { name: 'Main Wings', left: 'wing_left', right: 'wing_right' },
  { name: 'Horizontal Stabilizers', left: 'hstab_left', right: 'hstab_right' },
  { name: 'Vertical Stabilizers', left: 'vstab_left', right: 'vstab_right' },
  { name: 'Air Intakes', left: 'intake_left', right: 'intake_right' },
  { name: 'Engine Bay Envelopes', left: 'engine_left', right: 'engine_right' },
  { name: 'Exhaust Shrouds', left: 'exhaust_left', right: 'exhaust_right' },
  { name: 'Main Landing Gear', left: 'landing_gear_left', right: 'landing_gear_right' },
];

/**
 * Inspects actual Three.js BufferGeometry vertex arrays for each bilateral mirror pair
 * across the Z = 0 symmetry plane. For every vertex (x, y, z) on the left part, finds
 * the nearest vertex to its mirror image (x, y, -z) on the right part and computes
 * maximum and RMS geometric deviation in millimeters.
 */
export function validateAircraftSymmetry(
  parts: GeneratedAircraftPart[],
  toleranceMm = 0.5
): SymmetryValidationReport {
  const partMap = new Map<AircraftPartId, GeneratedAircraftPart>(parts.map((p) => [p.id, p]));
  const pairResults: SymmetryCheckItem[] = [];
  let maxOverallDeviationMm = 0;

  for (const pair of MIRROR_PAIRS) {
    const leftPart = partMap.get(pair.left);
    const rightPart = partMap.get(pair.right);
    if (!leftPart || !rightPart) continue;

    const leftPos = leftPart.geometry.getAttribute('position');
    const rightPos = rightPart.geometry.getAttribute('position');
    const vertexCountMatch = leftPos.count === rightPos.count;

    let maxDev = 0;
    let sumSq = 0;
    const sampleCount = leftPos.count;

    // Extract right vertices once for fast nearest-mirror lookup
    const rCount = rightPos.count;
    const rx = new Float32Array(rCount);
    const ry = new Float32Array(rCount);
    const rz = new Float32Array(rCount);
    for (let j = 0; j < rCount; j++) {
      rx[j] = rightPos.getX(j);
      ry[j] = rightPos.getY(j);
      rz[j] = rightPos.getZ(j);
    }

    for (let i = 0; i < sampleCount; i++) {
      const targetX = leftPos.getX(i);
      const targetY = leftPos.getY(i);
      const targetZ = -leftPos.getZ(i); // mirrored across Z=0

      let bestDistSq = Infinity;
      for (let j = 0; j < rCount; j++) {
        const dx = rx[j] - targetX;
        const dy = ry[j] - targetY;
        const dz = rz[j] - targetZ;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          if (bestDistSq < 1e-10) break;
        }
      }
      const dist = Math.sqrt(bestDistSq);
      if (dist > maxDev) maxDev = dist;
      sumSq += bestDistSq;
    }

    const rmsDev = sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0;
    const passed = vertexCountMatch && maxDev <= toleranceMm;
    if (maxDev > maxOverallDeviationMm) maxOverallDeviationMm = maxDev;

    pairResults.push({
      pairName: pair.name,
      leftPartId: pair.left,
      rightPartId: pair.right,
      vertexCountMatch,
      maxDeviationMm: Number(maxDev.toFixed(4)),
      rmsDeviationMm: Number(rmsDev.toFixed(4)),
      toleranceMm,
      passed,
    });
  }

  return {
    checkedAt: new Date().toISOString(),
    coordinateConvention: `${COORDINATE_CONVENTION.xAxis}; ${COORDINATE_CONVENTION.yAxis}; ${COORDINATE_CONVENTION.zAxis}`,
    centerlineAxis: COORDINATE_CONVENTION.symmetryPlane,
    toleranceMm,
    overallPassed: pairResults.every((p) => p.passed),
    maxOverallDeviationMm: Number(maxOverallDeviationMm.toFixed(4)),
    pairs: pairResults,
  };
}
