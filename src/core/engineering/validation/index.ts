import { z } from 'zod';
import type { AircraftGeometryParams } from '@/types/aircraft';

export const aircraftGeometrySchema = z.object({
  wingspanMm: z.number().min(300).max(5000),
  overallLengthMm: z.number().min(350).max(6000),
  fuselageWidthMm: z.number().min(40).max(900),
  fuselageHeightMm: z.number().min(40).max(700),
  wingRootChordMm: z.number().min(60).max(2000),
  wingTipChordMm: z.number().min(20).max(1200),
  wingSweepDeg: z.number().min(-15).max(70),
  wingDihedralDeg: z.number().min(-15).max(20),
  wingThicknessRatio: z.number().min(0.04).max(0.22),
  wingXPositionMm: z.number().min(100).max(4000),
  hStabSpanMm: z.number().min(120).max(2500),
  hStabRootChordMm: z.number().min(40).max(900),
  hStabTipChordMm: z.number().min(20).max(600),
  hStabSweepDeg: z.number().min(-10).max(65),
  vStabHeightMm: z.number().min(60).max(900),
  vStabRootChordMm: z.number().min(50).max(900),
  vStabTipChordMm: z.number().min(20).max(600),
  vStabCantDeg: z.number().min(0).max(45),
  noseLengthMm: z.number().min(80).max(2000),
  canopyLengthMm: z.number().min(80).max(1600),
  canopyHeightMm: z.number().min(20).max(400),
  intakeWidthMm: z.number().min(15).max(300),
  intakeHeightMm: z.number().min(15).max(300),
  intakeLengthMm: z.number().min(60).max(1500),
  engineSpacingMm: z.number().min(40).max(600),
  nozzleLengthMm: z.number().min(30).max(500),
  editMode: z.enum(['independent', 'proportional', 'constrained']),
  symmetryLocked: z.boolean(),
  rightWingSpanOffsetMm: z.number().min(-300).max(300),
  rightWingDihedralOffsetDeg: z.number().min(-15).max(15),
});

export interface GeometryConstraintIssue {
  field: keyof AircraftGeometryParams;
  severity: 'warning' | 'error';
  message: string;
}

export function validateAircraftGeometryConstraints(
  g: AircraftGeometryParams
): GeometryConstraintIssue[] {
  const issues: GeometryConstraintIssue[] = [];

  if (g.wingTipChordMm > g.wingRootChordMm) {
    issues.push({
      field: 'wingTipChordMm',
      severity: 'warning',
      message: 'Wing tip chord exceeds root chord (taper ratio > 1.0).',
    });
  }

  if (g.wingXPositionMm + g.wingRootChordMm > g.overallLengthMm - g.nozzleLengthMm) {
    issues.push({
      field: 'wingXPositionMm',
      severity: 'error',
      message: 'Wing root trailing edge extends into the exhaust nozzle zone.',
    });
  }

  if (g.noseLengthMm + g.canopyLengthMm > g.overallLengthMm * 0.78) {
    issues.push({
      field: 'canopyLengthMm',
      severity: 'warning',
      message: 'Combined nose and canopy length exceeds 78% of overall fuselage length.',
    });
  }

  if (g.wingspanMm <= g.fuselageWidthMm * 2.2) {
    issues.push({
      field: 'wingspanMm',
      severity: 'error',
      message: 'Wingspan is too narrow relative to fuselage width.',
    });
  }

  if (g.engineSpacingMm >= g.fuselageWidthMm * 1.15) {
    issues.push({
      field: 'engineSpacingMm',
      severity: 'warning',
      message: 'Twin engine spacing approaches or exceeds rear fuselage width.',
    });
  }

  if (!g.symmetryLocked && (Math.abs(g.rightWingSpanOffsetMm) > 0.1 || Math.abs(g.rightWingDihedralOffsetDeg) > 0.05)) {
    issues.push({
      field: 'symmetryLocked',
      severity: 'warning',
      message: 'Bilateral symmetry is unlocked and left/right wing geometry differs.',
    });
  }

  return issues;
}
