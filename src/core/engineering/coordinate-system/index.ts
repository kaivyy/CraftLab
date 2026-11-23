/**
 * CRAFTLAB Global Coordinate Convention:
 *   X = Longitudinal (nose at X = 0, positive aft toward tail)
 *   Y = Vertical (datum centerline Y = 0, positive upward)
 *   Z = Lateral (symmetry centerline Z = 0, positive starboard/right, negative port/left)
 */

export interface Vec3Mm {
  x: number;
  y: number;
  z: number;
}

export interface BoundingBoxMm {
  min: Vec3Mm;
  max: Vec3Mm;
}

export const COORDINATE_CONVENTION = {
  xAxis: 'Longitudinal (Nose = 0 mm, +X Aft)',
  yAxis: 'Vertical (Datum = 0 mm, +Y Up)',
  zAxis: 'Lateral (Centerline = 0 mm, +Z Starboard, -Z Port)',
  symmetryPlane: 'Z = 0',
} as const;

export function mirrorPointAcrossCenterline(point: Vec3Mm): Vec3Mm {
  return { x: point.x, y: point.y, z: -point.z };
}

export function distance3D(a: Vec3Mm, b: Vec3Mm): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function boxesIntersect(a: BoundingBoxMm, b: BoundingBoxMm, clearanceMm = 0): boolean {
  return (
    a.min.x - clearanceMm < b.max.x &&
    a.max.x + clearanceMm > b.min.x &&
    a.min.y - clearanceMm < b.max.y &&
    a.max.y + clearanceMm > b.min.y &&
    a.min.z - clearanceMm < b.max.z &&
    a.max.z + clearanceMm > b.min.z
  );
}

export function boxOverlapVolumeMm3(a: BoundingBoxMm, b: BoundingBoxMm): number {
  const ox = Math.max(0, Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x));
  const oy = Math.max(0, Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y));
  const oz = Math.max(0, Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z));
  return ox * oy * oz;
}
