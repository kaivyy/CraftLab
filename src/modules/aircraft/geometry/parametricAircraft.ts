import * as THREE from 'three';
import type { AircraftGeometryParams, AircraftPartId, FuelTankPlacement } from '@/types/aircraft';
import type { BoundingBoxMm } from '@/core/engineering/coordinate-system';

export interface GeneratedAircraftPart {
  id: AircraftPartId;
  label: string;
  group: 'airframe' | 'lifting' | 'empennage' | 'propulsion' | 'internal' | 'gear';
  geometry: THREE.BufferGeometry;
  color: string;
  explodeOffsetMm: [number, number, number];
  boundingBoxMm: BoundingBoxMm;
  vertexCount: number;
}

/**
 * Generates NACA 00xx symmetric airfoil upper/lower Y coordinates for normalized chord x in [0, 1].
 */
function nacaSymmetricHalfThickness(xNorm: number, thicknessRatio: number): number {
  const x = Math.max(0, Math.min(1, xNorm));
  return (
    5 *
    thicknessRatio *
    (0.2969 * Math.sqrt(x) -
      0.126 * x -
      0.3516 * x * x +
      0.2843 * x * x * x -
      0.1036 * x * x * x * x)
  );
}

/**
 * Builds a true lofted 3D lifting surface (wing, horizontal stabilizer, or canted vertical tail)
 * in global CRAFTLAB coordinates (mm):
 *   X = Longitudinal (+X aft)
 *   Y = Vertical (+Y up)
 *   Z = Lateral (Z=0 centerline, +Z right/starboard, -Z left/port)
 */
function createLoftedAirfoilSurface(opts: {
  rootX: number;
  rootY: number;
  rootZ: number;
  rootChord: number;
  tipX: number;
  tipY: number;
  tipZ: number;
  tipChord: number;
  thicknessRatio: number;
  spanStations?: number;
  chordStations?: number;
  /** If true, airfoil thickness is oriented laterally (along Z/normal) for vertical stabilizer */
  isVertical?: boolean;
  cantAngleRad?: number;
  sideSign?: 1 | -1;
}): THREE.BufferGeometry {
  const spanStations = opts.spanStations ?? 6;
  const chordStations = opts.chordStations ?? 10;
  const ringPoints = chordStations * 2; // upper TE->LE->lower TE closed loop

  // Build normalized profile coordinates (u along chord [0..1], v thickness [-t/2..t/2])
  const profileU: number[] = [];
  const profileV: number[] = [];
  for (let i = 0; i < chordStations; i++) {
    const beta = (i / (chordStations - 1)) * Math.PI;
    const x = 0.5 * (1 - Math.cos(beta)); // 0 at LE -> 1 at TE
    profileU.push(x);
    profileV.push(nacaSymmetricHalfThickness(x, opts.thicknessRatio));
  }
  for (let i = chordStations - 1; i >= 0; i--) {
    const beta = (i / (chordStations - 1)) * Math.PI;
    const x = 0.5 * (1 - Math.cos(beta));
    profileU.push(x);
    profileV.push(-nacaSymmetricHalfThickness(x, opts.thicknessRatio));
  }

  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= spanStations; s++) {
    const frac = s / spanStations;
    const baseX = opts.rootX + (opts.tipX - opts.rootX) * frac;
    const baseY = opts.rootY + (opts.tipY - opts.rootY) * frac;
    const baseZ = opts.rootZ + (opts.tipZ - opts.rootZ) * frac;
    const chord = opts.rootChord + (opts.tipChord - opts.rootChord) * frac;

    for (let p = 0; p < ringPoints; p++) {
      const localX = baseX + profileU[p] * chord;
      const thick = profileV[p] * chord;

      if (opts.isVertical) {
        const cant = opts.cantAngleRad ?? 0;
        const side = opts.sideSign ?? 1;
        // Normal to canted fin plane: rotate lateral thickness vector by cant around X
        const ny = -Math.sin(cant) * side;
        const nz = Math.cos(cant);
        positions.push(localX, baseY + thick * ny, baseZ + thick * nz);
      } else {
        positions.push(localX, baseY + thick, baseZ);
      }
    }
  }

  // Stitch side quads between consecutive span stations (flip winding when lofting in +Z so outward normals face outward)
  const flipWinding = !opts.isVertical && opts.tipZ > opts.rootZ;
  for (let s = 0; s < spanStations; s++) {
    const rowA = s * ringPoints;
    const rowB = (s + 1) * ringPoints;
    for (let p = 0; p < ringPoints; p++) {
      const pNext = (p + 1) % ringPoints;
      const a = rowA + p;
      const b = rowA + pNext;
      const c = rowB + pNext;
      const d = rowB + p;
      if (flipWinding) {
        indices.push(a, d, c, a, c, b);
      } else {
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  // Root & tip endcaps (fan from centroid)
  const rootCenterIdx = positions.length / 3;
  positions.push(opts.rootX + opts.rootChord * 0.45, opts.rootY, opts.rootZ);
  for (let p = 0; p < ringPoints; p++) {
    const pNext = (p + 1) % ringPoints;
    if (flipWinding) {
      indices.push(rootCenterIdx, p, pNext);
    } else {
      indices.push(rootCenterIdx, pNext, p);
    }
  }

  const tipStart = spanStations * ringPoints;
  const tipCenterIdx = positions.length / 3;
  positions.push(opts.tipX + opts.tipChord * 0.45, opts.tipY, opts.tipZ);
  for (let p = 0; p < ringPoints; p++) {
    const pNext = (p + 1) % ringPoints;
    if (flipWinding) {
      indices.push(tipCenterIdx, tipStart + pNext, tipStart + p);
    } else {
      indices.push(tipCenterIdx, tipStart + p, tipStart + pNext);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a chined stealth fuselage loft along the X axis using 8-point octagonal chine cross-sections.
 */
function createChinedFuselageLoft(
  stations: Array<{ x: number; halfW: number; topY: number; bottomY: number; chineY: number }>
): THREE.BufferGeometry {
  const ringCount = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  for (const st of stations) {
    const w = Math.max(0.5, st.halfW);
    const wTop = w * 0.55;
    const wBot = w * 0.65;
    // Symmetric clockwise ring around X axis (paired mirror points for exact Z=0 symmetry)
    const pts: Array<[number, number]> = [
      [st.topY, 0], // 0: top spine
      [st.topY * 0.85 + st.chineY * 0.15, wTop], // 1: upper starboard shoulder
      [st.chineY, w], // 2: starboard stealth chine
      [st.bottomY * 0.88 + st.chineY * 0.12, wBot], // 3: lower starboard corner
      [st.bottomY, 0], // 4: bottom keel
      [st.bottomY * 0.88 + st.chineY * 0.12, -wBot], // 5: lower port corner
      [st.chineY, -w], // 6: port stealth chine
      [st.topY * 0.85 + st.chineY * 0.15, -wTop], // 7: upper port shoulder
    ];
    for (const [y, z] of pts) {
      positions.push(st.x, y, z);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const a0 = s * ringCount;
    const b0 = (s + 1) * ringCount;
    for (let p = 0; p < ringCount; p++) {
      const pn = (p + 1) % ringCount;
      indices.push(a0 + p, b0 + p, b0 + pn, a0 + p, b0 + pn, a0 + pn);
    }
  }

  // Front cap
  const frontCenter = positions.length / 3;
  const f = stations[0];
  positions.push(f.x, (f.topY + f.bottomY) * 0.5, 0);
  for (let p = 0; p < ringCount; p++) {
    const pn = (p + 1) % ringCount;
    indices.push(frontCenter, p, pn);
  }

  // Rear cap
  const lastStart = (stations.length - 1) * ringCount;
  const backCenter = positions.length / 3;
  const b = stations[stations.length - 1];
  positions.push(b.x, (b.topY + b.bottomY) * 0.5, 0);
  for (let p = 0; p < ringCount; p++) {
    const pn = (p + 1) % ringCount;
    indices.push(backCenter, lastStart + pn, lastStart + p);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createPositionedBox(
  cx: number,
  cy: number,
  cz: number,
  lx: number,
  hy: number,
  wz: number
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(Math.max(1, lx), Math.max(1, hy), Math.max(1, wz));
  geo.translate(cx, cy, cz);
  return geo;
}

function createPositionedCylinderX(
  cx: number,
  cy: number,
  cz: number,
  length: number,
  radiusFront: number,
  radiusRear: number
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(
    Math.max(1, radiusFront),
    Math.max(1, radiusRear),
    Math.max(1, length),
    18
  );
  geo.rotateZ(Math.PI / 2);
  geo.translate(cx, cy, cz);
  return geo;
}

function computeBoundingBoxMm(geometry: THREE.BufferGeometry): BoundingBoxMm {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox ?? new THREE.Box3();
  return {
    min: { x: bb.min.x, y: bb.min.y, z: bb.min.z },
    max: { x: bb.max.x, y: bb.max.y, z: bb.max.z },
  };
}

/**
 * Applies parametric editing rules:
 * - 'proportional': scales dependent airframe dimensions proportionally when wingspan or overall length changes.
 * - 'constrained': enforces geometric clearances (e.g., wing root remains ahead of exhaust nozzle).
 * - 'independent': updates only the edited parameter without touching others.
 */
export function applyParametricUpdate(
  current: AircraftGeometryParams,
  key: keyof AircraftGeometryParams,
  value: number | boolean | string
): AircraftGeometryParams {
  const next = { ...current, [key]: value } as AircraftGeometryParams;

  if (current.editMode === 'proportional' && typeof value === 'number') {
    if (key === 'wingspanMm' && current.wingspanMm > 0) {
      const ratio = value / current.wingspanMm;
      next.overallLengthMm = Math.round(current.overallLengthMm * ratio);
      next.fuselageWidthMm = Math.round(current.fuselageWidthMm * ratio);
      next.fuselageHeightMm = Math.round(current.fuselageHeightMm * ratio);
      next.wingRootChordMm = Math.round(current.wingRootChordMm * ratio);
      next.wingTipChordMm = Math.round(current.wingTipChordMm * ratio);
      next.wingXPositionMm = Math.round(current.wingXPositionMm * ratio);
      next.hStabSpanMm = Math.round(current.hStabSpanMm * ratio);
      next.hStabRootChordMm = Math.round(current.hStabRootChordMm * ratio);
      next.hStabTipChordMm = Math.round(current.hStabTipChordMm * ratio);
      next.vStabHeightMm = Math.round(current.vStabHeightMm * ratio);
      next.vStabRootChordMm = Math.round(current.vStabRootChordMm * ratio);
      next.vStabTipChordMm = Math.round(current.vStabTipChordMm * ratio);
      next.noseLengthMm = Math.round(current.noseLengthMm * ratio);
      next.canopyLengthMm = Math.round(current.canopyLengthMm * ratio);
      next.canopyHeightMm = Math.round(current.canopyHeightMm * ratio);
      next.intakeWidthMm = Math.round(current.intakeWidthMm * ratio);
      next.intakeHeightMm = Math.round(current.intakeHeightMm * ratio);
      next.intakeLengthMm = Math.round(current.intakeLengthMm * ratio);
      next.engineSpacingMm = Math.round(current.engineSpacingMm * ratio);
      next.nozzleLengthMm = Math.round(current.nozzleLengthMm * ratio);
    } else if (key === 'overallLengthMm' && current.overallLengthMm > 0) {
      const ratio = value / current.overallLengthMm;
      next.noseLengthMm = Math.round(current.noseLengthMm * ratio);
      next.canopyLengthMm = Math.round(current.canopyLengthMm * ratio);
      next.wingXPositionMm = Math.round(current.wingXPositionMm * ratio);
      next.intakeLengthMm = Math.round(current.intakeLengthMm * ratio);
    }
  }

  if (next.editMode === 'constrained') {
    const maxWingX = next.overallLengthMm - next.nozzleLengthMm - next.wingRootChordMm - 60;
    if (next.wingXPositionMm > maxWingX) {
      next.wingXPositionMm = Math.max(next.noseLengthMm + 40, Math.round(maxWingX));
    }
    if (next.wingTipChordMm > next.wingRootChordMm * 0.95) {
      next.wingTipChordMm = Math.round(next.wingRootChordMm * 0.85);
    }
    if (next.engineSpacingMm > next.fuselageWidthMm * 0.9) {
      next.engineSpacingMm = Math.round(next.fuselageWidthMm * 0.72);
    }
  }

  if (next.symmetryLocked) {
    next.rightWingSpanOffsetMm = 0;
    next.rightWingDihedralOffsetDeg = 0;
  }

  return next;
}

/**
 * Generates the complete set of procedural Three.js BufferGeometries for the parametric F-22 Raptor-inspired RC jet.
 */
export function buildParametricAircraftParts(
  g: AircraftGeometryParams,
  fuelTanks: FuelTankPlacement[] = []
): GeneratedAircraftPart[] {
  const parts: GeneratedAircraftPart[] = [];
  const halfFuseW = g.fuselageWidthMm / 2;
  const halfFuseH = g.fuselageHeightMm / 2;
  const L = g.overallLengthMm;

  const pushPart = (
    id: AircraftPartId,
    label: string,
    group: GeneratedAircraftPart['group'],
    geometry: THREE.BufferGeometry,
    color: string,
    explodeOffsetMm: [number, number, number]
  ) => {
    const posAttr = geometry.getAttribute('position');
    parts.push({
      id,
      label,
      group,
      geometry,
      color,
      explodeOffsetMm,
      boundingBoxMm: computeBoundingBoxMm(geometry),
      vertexCount: posAttr ? posAttr.count : 0,
    });
  };

  // 1. Nose Cone (Radome: 0 to noseLengthMm)
  const noseGeo = createChinedFuselageLoft([
    { x: 0, halfW: 2.5, topY: 2.5, bottomY: -2.5, chineY: 0 },
    { x: g.noseLengthMm * 0.35, halfW: halfFuseW * 0.36, topY: halfFuseH * 0.38, bottomY: -halfFuseH * 0.34, chineY: -2 },
    { x: g.noseLengthMm * 0.72, halfW: halfFuseW * 0.68, topY: halfFuseH * 0.72, bottomY: -halfFuseH * 0.66, chineY: -4 },
    { x: g.noseLengthMm, halfW: halfFuseW * 0.88, topY: halfFuseH * 0.9, bottomY: -halfFuseH * 0.82, chineY: -5 },
  ]);
  pushPart('nose_cone', 'Nose Cone (Radome)', 'airframe', noseGeo, '#3E4652', [-140, 0, 0]);

  // 2. Main Chined Stealth Fuselage (noseLengthMm to L - nozzleLengthMm)
  const bodyEnd = Math.max(g.noseLengthMm + 120, L - g.nozzleLengthMm);
  const bodyMid1 = g.noseLengthMm + (bodyEnd - g.noseLengthMm) * 0.25;
  const bodyMid2 = g.noseLengthMm + (bodyEnd - g.noseLengthMm) * 0.72;
  const fuseGeo = createChinedFuselageLoft([
    { x: g.noseLengthMm, halfW: halfFuseW * 0.88, topY: halfFuseH * 0.9, bottomY: -halfFuseH * 0.82, chineY: -5 },
    { x: bodyMid1, halfW: halfFuseW * 1.0, topY: halfFuseH * 1.0, bottomY: -halfFuseH * 0.9, chineY: -4 },
    { x: bodyMid2, halfW: halfFuseW * 1.05, topY: halfFuseH * 0.92, bottomY: -halfFuseH * 0.86, chineY: -2 },
    { x: bodyEnd, halfW: halfFuseW * 0.86, topY: halfFuseH * 0.66, bottomY: -halfFuseH * 0.62, chineY: 0 },
  ]);
  pushPart('fuselage', 'Chined Stealth Fuselage', 'airframe', fuseGeo, '#4B5563', [0, 0, 0]);

  // 3. Cockpit Canopy (teardrop chined bubble)
  const canopyStart = g.noseLengthMm * 0.82;
  const canopyEnd = canopyStart + g.canopyLengthMm;
  const canopyBaseY = halfFuseH * 0.78;
  const canopyGeo = createChinedFuselageLoft([
    { x: canopyStart, halfW: halfFuseW * 0.22, topY: canopyBaseY + 4, bottomY: canopyBaseY - 4, chineY: canopyBaseY },
    { x: canopyStart + g.canopyLengthMm * 0.32, halfW: halfFuseW * 0.5, topY: canopyBaseY + g.canopyHeightMm, bottomY: canopyBaseY - 6, chineY: canopyBaseY + g.canopyHeightMm * 0.35 },
    { x: canopyStart + g.canopyLengthMm * 0.7, halfW: halfFuseW * 0.44, topY: canopyBaseY + g.canopyHeightMm * 0.82, bottomY: canopyBaseY - 6, chineY: canopyBaseY + g.canopyHeightMm * 0.25 },
    { x: canopyEnd, halfW: halfFuseW * 0.18, topY: canopyBaseY + 6, bottomY: canopyBaseY - 4, chineY: canopyBaseY },
  ]);
  pushPart('canopy', 'Cockpit Canopy', 'airframe', canopyGeo, '#1E3A5F', [0, 120, 0]);

  // 4. Main Wings (Left = -Z, Right = +Z) with NACA airfoil loft
  const semiSpanBase = Math.max(60, g.wingspanMm / 2 - halfFuseW * 0.78);
  const sweepRad = (g.wingSweepDeg * Math.PI) / 180;
  const dihedralLeftRad = (g.wingDihedralDeg * Math.PI) / 180;
  const rightSemiSpan = Math.max(
    40,
    semiSpanBase + (g.symmetryLocked ? 0 : g.rightWingSpanOffsetMm)
  );
  const dihedralRightRad =
    ((g.wingDihedralDeg + (g.symmetryLocked ? 0 : g.rightWingDihedralOffsetDeg)) * Math.PI) / 180;

  const wingRootZ = halfFuseW * 0.78;
  const wingRootY = -halfFuseH * 0.05;

  const leftWingGeo = createLoftedAirfoilSurface({
    rootX: g.wingXPositionMm,
    rootY: wingRootY,
    rootZ: -wingRootZ,
    rootChord: g.wingRootChordMm,
    tipX: g.wingXPositionMm + semiSpanBase * Math.tan(sweepRad),
    tipY: wingRootY + semiSpanBase * Math.tan(dihedralLeftRad),
    tipZ: -(wingRootZ + semiSpanBase),
    tipChord: g.wingTipChordMm,
    thicknessRatio: g.wingThicknessRatio,
  });
  pushPart('wing_left', 'Main Wing (Port / Left)', 'lifting', leftWingGeo, '#5A6577', [0, 0, -130]);

  const rightWingGeo = createLoftedAirfoilSurface({
    rootX: g.wingXPositionMm,
    rootY: wingRootY,
    rootZ: wingRootZ,
    rootChord: g.wingRootChordMm,
    tipX: g.wingXPositionMm + rightSemiSpan * Math.tan(sweepRad),
    tipY: wingRootY + rightSemiSpan * Math.tan(dihedralRightRad),
    tipZ: wingRootZ + rightSemiSpan,
    tipChord: g.wingTipChordMm,
    thicknessRatio: g.wingThicknessRatio,
  });
  pushPart('wing_right', 'Main Wing (Starboard / Right)', 'lifting', rightWingGeo, '#5A6577', [0, 0, 130]);

  // 5. Horizontal Stabilizers (All-moving tailplanes)
  const hStabX = Math.max(g.wingXPositionMm + g.wingRootChordMm * 0.7, L - g.nozzleLengthMm - g.hStabRootChordMm - 25);
  const hStabRootZ = halfFuseW * 0.72;
  const hStabSemiSpan = Math.max(40, g.hStabSpanMm / 2 - hStabRootZ);
  const hStabSweepRad = (g.hStabSweepDeg * Math.PI) / 180;

  const hStabLeftGeo = createLoftedAirfoilSurface({
    rootX: hStabX,
    rootY: -4,
    rootZ: -hStabRootZ,
    rootChord: g.hStabRootChordMm,
    tipX: hStabX + hStabSemiSpan * Math.tan(hStabSweepRad),
    tipY: -4,
    tipZ: -(hStabRootZ + hStabSemiSpan),
    tipChord: g.hStabTipChordMm,
    thicknessRatio: 0.06,
  });
  pushPart('hstab_left', 'Horizontal Stabilizer (Left)', 'empennage', hStabLeftGeo, '#4B5563', [90, 0, -100]);

  const hStabRightGeo = createLoftedAirfoilSurface({
    rootX: hStabX,
    rootY: -4,
    rootZ: hStabRootZ,
    rootChord: g.hStabRootChordMm,
    tipX: hStabX + hStabSemiSpan * Math.tan(hStabSweepRad),
    tipY: -4,
    tipZ: hStabRootZ + hStabSemiSpan,
    tipChord: g.hStabTipChordMm,
    thicknessRatio: 0.06,
  });
  pushPart('hstab_right', 'Horizontal Stabilizer (Right)', 'empennage', hStabRightGeo, '#4B5563', [90, 0, 100]);

  // 6. Twin Canted Vertical Stabilizers (Signature F-22 canted fins)
  const vStabX = hStabX - g.vStabRootChordMm * 0.35;
  const vStabRootZ = halfFuseW * 0.56;
  const vStabRootY = halfFuseH * 0.58;
  const cantRad = (g.vStabCantDeg * Math.PI) / 180;
  const vTipY = vStabRootY + g.vStabHeightMm * Math.cos(cantRad);
  const vTipZOffset = g.vStabHeightMm * Math.sin(cantRad);
  const vTipX = vStabX + g.vStabHeightMm * 0.52;

  const vStabLeftGeo = createLoftedAirfoilSurface({
    rootX: vStabX,
    rootY: vStabRootY,
    rootZ: -vStabRootZ,
    rootChord: g.vStabRootChordMm,
    tipX: vTipX,
    tipY: vTipY,
    tipZ: -(vStabRootZ + vTipZOffset),
    tipChord: g.vStabTipChordMm,
    thicknessRatio: 0.06,
    isVertical: true,
    cantAngleRad: cantRad,
    sideSign: -1,
  });
  pushPart('vstab_left', 'Vertical Stabilizer (Left)', 'empennage', vStabLeftGeo, '#535E6E', [60, 110, -70]);

  const vStabRightGeo = createLoftedAirfoilSurface({
    rootX: vStabX,
    rootY: vStabRootY,
    rootZ: vStabRootZ,
    rootChord: g.vStabRootChordMm,
    tipX: vTipX,
    tipY: vTipY,
    tipZ: vStabRootZ + vTipZOffset,
    tipChord: g.vStabTipChordMm,
    thicknessRatio: 0.06,
    isVertical: true,
    cantAngleRad: cantRad,
    sideSign: 1,
  });
  pushPart('vstab_right', 'Vertical Stabilizer (Right)', 'empennage', vStabRightGeo, '#535E6E', [60, 110, 70]);

  // 7. Caret Side Air Intakes
  const intakeX = g.wingXPositionMm - g.intakeLengthMm * 0.35;
  const intakeZ = halfFuseW * 0.88;
  const intakeLeftGeo = createPositionedBox(
    intakeX + g.intakeLengthMm / 2,
    -6,
    -intakeZ,
    g.intakeLengthMm,
    g.intakeHeightMm,
    g.intakeWidthMm
  );
  pushPart('intake_left', 'Air Intake Duct (Left)', 'propulsion', intakeLeftGeo, '#2D3540', [-40, -30, -85]);

  const intakeRightGeo = createPositionedBox(
    intakeX + g.intakeLengthMm / 2,
    -6,
    intakeZ,
    g.intakeLengthMm,
    g.intakeHeightMm,
    g.intakeWidthMm
  );
  pushPart('intake_right', 'Air Intake Duct (Right)', 'propulsion', intakeRightGeo, '#2D3540', [-40, -30, 85]);

  // 8. Twin Engine Bay Placeholders (Manufacturer-Spec Subsystem Envelopes)
  const engLen = Math.min(240, Math.max(110, (L - g.wingXPositionMm) * 0.32));
  const engRad = Math.max(22, Math.min(48, g.fuselageHeightMm * 0.25));
  const engX = bodyEnd - engLen * 0.58;
  const engZ = g.engineSpacingMm / 2;

  const engLeftGeo = createPositionedCylinderX(engX, -4, -engZ, engLen, engRad, engRad * 0.92);
  pushPart('engine_left', 'Engine Bay Envelope (Left)', 'propulsion', engLeftGeo, '#FF9B45', [120, -45, -60]);

  const engRightGeo = createPositionedCylinderX(engX, -4, engZ, engLen, engRad, engRad * 0.92);
  pushPart('engine_right', 'Engine Bay Envelope (Right)', 'propulsion', engRightGeo, '#FF9B45', [120, -45, 60]);

  // 9. Twin Rectangular 2D Exhaust Nozzle Shrouds
  const nozX = bodyEnd + g.nozzleLengthMm / 2;
  const nozW = Math.max(36, engRad * 1.9);
  const nozH = Math.max(28, engRad * 1.4);

  const exhaustLeftGeo = createPositionedBox(nozX, -4, -engZ, g.nozzleLengthMm, nozH, nozW);
  pushPart('exhaust_left', 'Exhaust Shroud (Left)', 'propulsion', exhaustLeftGeo, '#232830', [170, 0, -40]);

  const exhaustRightGeo = createPositionedBox(nozX, -4, engZ, g.nozzleLengthMm, nozH, nozW);
  pushPart('exhaust_right', 'Exhaust Shroud (Right)', 'propulsion', exhaustRightGeo, '#232830', [170, 0, 40]);

  // 10. Internal Equipment & Fuel Tanks
  const mainTank = fuelTanks[0];
  const mainTankGeo = createPositionedBox(
    mainTank ? mainTank.xMm : g.wingXPositionMm + g.wingRootChordMm * 0.22,
    mainTank ? mainTank.yMm : -2,
    mainTank ? mainTank.zMm : 0,
    mainTank ? mainTank.lengthMm : Math.min(260, g.wingRootChordMm * 0.45),
    mainTank ? mainTank.heightMm : g.fuselageHeightMm * 0.42,
    mainTank ? mainTank.widthMm : g.fuselageWidthMm * 0.42
  );
  pushPart('fuel_tank_main', 'Main Fuel Tank Placeholder', 'internal', mainTankGeo, '#00D9FF', [0, 95, 0]);

  const auxTank = fuelTanks[1];
  if (auxTank) {
    const auxTankGeo = createPositionedBox(
      auxTank.xMm,
      auxTank.yMm,
      auxTank.zMm,
      auxTank.lengthMm,
      auxTank.heightMm,
      auxTank.widthMm
    );
    pushPart('fuel_tank_aux', 'Auxiliary Tank Placeholder', 'internal', auxTankGeo, '#28C78A', [0, 140, 0]);
  }

  const avionicsGeo = createPositionedBox(
    g.noseLengthMm + g.canopyLengthMm * 0.4,
    -halfFuseH * 0.15,
    0,
    Math.min(180, g.canopyLengthMm * 0.48),
    g.fuselageHeightMm * 0.34,
    g.fuselageWidthMm * 0.44
  );
  pushPart('avionics_bay', 'Internal Avionics Compartment', 'internal', avionicsGeo, '#28C78A', [-50, -90, 0]);

  // 11. Tricycle Landing Gear Placeholders
  const gearY = -halfFuseH - 42;
  const noseGearGeo = createPositionedBox(g.noseLengthMm * 0.9, gearY, 0, 26, 76, 18);
  pushPart('landing_gear_nose', 'Nose Landing Gear Placeholder', 'gear', noseGearGeo, '#788496', [-40, -110, 0]);

  const mainGearX = g.wingXPositionMm + g.wingRootChordMm * 0.48;
  const mainGearZ = halfFuseW * 0.85;
  const mainGearLeftGeo = createPositionedBox(mainGearX, gearY, -mainGearZ, 30, 76, 22);
  pushPart('landing_gear_left', 'Main Landing Gear (Left)', 'gear', mainGearLeftGeo, '#788496', [0, -110, -70]);

  const mainGearRightGeo = createPositionedBox(mainGearX, gearY, mainGearZ, 30, 76, 22);
  pushPart('landing_gear_right', 'Main Landing Gear (Right)', 'gear', mainGearRightGeo, '#788496', [0, -110, 70]);

  return parts;
}
