import { resolveEffectiveRockerRatio } from './camValvetrainKinematics';
import {
  evaluateValveLiftAtCrankAngle,
  wrapSignedCrankDeg,
} from './valveTiming';
import type {
  CamshaftAnalysisResult,
  CamshaftDesignParams,
  CamUnitSystem,
} from './types';

const MM_TO_INCH = 1 / 25.4;
const FOUR_STROKE_CHECKPOINT_ANGLES_CA = [0, 90, 180, 270, 360, 450, 540, 630] as const;

function toReportInches(mm: number): number {
  return Number.isFinite(mm) ? Number((mm * MM_TO_INCH).toFixed(6)) : 0;
}

function formatReportLength(mm: number, unitSystem: CamUnitSystem, decimalsMm = 3): string {
  if (!Number.isFinite(mm)) return 'Unavailable';
  const mmText = `${mm.toFixed(decimalsMm)} mm`;
  if (unitSystem === 'imperial') {
    const inText = `${(mm * MM_TO_INCH).toFixed(4)} in`;
    return `${inText} (${mmText})`;
  }
  return mmText;
}

function formatCycleAngleDeltaText(origDegCA: number | null, adjDegCA: number | null): string {
  if (
    origDegCA === null ||
    adjDegCA === null ||
    !Number.isFinite(origDegCA) ||
    !Number.isFinite(adjDegCA)
  ) {
    return 'N/A';
  }
  const diff = wrapSignedCrankDeg(adjDegCA - origDegCA);
  if (Math.abs(diff) < 0.05) return '0.0 degCA';
  return `${diff > 0 ? '+' : ''}${diff.toFixed(1)} degCA`;
}

function formatScalarDeltaText(
  orig: number | null,
  adj: number | null,
  decimals: number,
  suffix: string
): string {
  if (orig === null || adj === null || !Number.isFinite(orig) || !Number.isFinite(adj)) {
    return 'N/A';
  }
  const diff = adj - orig;
  if (Math.abs(diff) < Math.pow(10, -decimals) * 0.5) {
    return `${(0).toFixed(decimals)} ${suffix}`.trim();
  }
  return `${diff > 0 ? '+' : ''}${diff.toFixed(decimals)} ${suffix}`.trim();
}

function buildFourStrokeSampleStates(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult
) {
  const baseIcl = params.intakeCenterlineDegCA;
  const baseEcl = params.lobeSeparationAngleDegCam * 2 - baseIcl;
  const phaseTrim = params.lobeAngularTrimDegCam ?? 0;
  const thresholdMm = analysis.valveTiming.thresholdMm;

  return FOUR_STROKE_CHECKPOINT_ANGLES_CA.map((ca) =>
    evaluateValveLiftAtCrankAngle(
      ca,
      analysis.intakeProfile,
      analysis.exhaustProfile,
      baseIcl,
      baseEcl,
      phaseTrim,
      thresholdMm
    )
  );
}

/** Generate authoritative structured JSON Valve Timing Report aligned strictly with analysis.valveTiming. */
export function generateValveTimingReportJson(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  unitSystem: CamUnitSystem
): string {
  const vt = analysis.valveTiming;
  const intakeLashMm = params.valveLashMm;
  const exhaustLashMm = params.exhaustValveLashMm ?? params.valveLashMm;
  const isImp = unitSystem === 'imperial';
  const sampleStates = buildFourStrokeSampleStates(params, analysis);

  const payload = {
    schema: 'craftlab.valve_timing_report.v1' as const,
    presetId: params.presetId,
    targetEnginePresetId: params.targetEnginePresetId,
    engineConfig: params.engineConfig,
    valvetrainArch: params.valvetrainArch,
    unitSystem,
    convention: vt.convention,
    detectionMode: vt.detectionMode,
    thresholdMm: vt.thresholdMm,
    intakeLashMm,
    exhaustLashMm,
    rockerArmRatio: params.rockerArmRatio,
    effectiveRockerArmRatio: resolveEffectiveRockerRatio(params),
    ...(isImp
      ? {
          thresholdIn: toReportInches(vt.thresholdMm),
          intakeLashIn: toReportInches(intakeLashMm),
          exhaustLashIn: toReportInches(exhaustLashMm),
          intakePeakLiftIn: toReportInches(vt.snapshot.intakePeakLiftMm),
          exhaustPeakLiftIn: toReportInches(vt.snapshot.exhaustPeakLiftMm),
        }
      : {}),
    validationStatus: vt.validationStatus,
    issues: vt.issues,
    snapshot: vt.snapshot,
    phaseComparison: vt.phaseComparison,
    fourStrokeSampleStates: isImp
      ? sampleStates.map((pt) => ({
          ...pt,
          intakeValveLiftIn: toReportInches(pt.intakeValveLiftMm),
          exhaustValveLiftIn: toReportInches(pt.exhaustValveLiftMm),
          intakeCamLiftIn: toReportInches(pt.intakeCamLiftMm),
          exhaustCamLiftIn: toReportInches(pt.exhaustCamLiftMm),
        }))
      : sampleStates,
  };

  return JSON.stringify(payload, null, 2);
}

/** Generate human-readable Markdown Valve Timing Report synchronized strictly with analysis.valveTiming. */
export function generateValveTimingReportMarkdown(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  unitSystem: CamUnitSystem
): string {
  const vt = analysis.valveTiming;
  const snap = vt.snapshot;
  const cmp = vt.phaseComparison;
  const intakeLashMm = params.valveLashMm;
  const exhaustLashMm = params.exhaustValveLashMm ?? params.valveLashMm;
  const sampleStates = buildFourStrokeSampleStates(params, analysis);

  const lines: string[] = [
    '# CRAFTLAB Valve Timing Report',
    '',
    '## 1. Engine & Preset Metadata',
    `- **Preset ID**: \`${params.presetId}\``,
    `- **Target Engine Preset**: \`${params.targetEnginePresetId}\``,
    `- **Engine Configuration**: \`${params.engineConfig}\``,
    `- **Valvetrain Architecture**: \`${params.valvetrainArch.toUpperCase()}\``,
    `- **Unit System**: \`${unitSystem}\``,
    '',
    '## 2. Angular Convention',
    '- `0/720 degCA = TDC Overlap`',
    '- `0-180 degCA`: Intake Stroke (`180 degCA = BDC Intake`)',
    '- `180-360 degCA`: Compression Stroke (`360 degCA = TDC Combustion / Fire`)',
    '- `360-540 degCA`: Power Stroke (`540 degCA = BDC Power`)',
    '- `540-720 degCA`: Exhaust Stroke',
    '- `1 degCam = 2 degCA` (`360 degCam = 720 degCA`)',
    '',
    '## 3. Detection Threshold, Lash & Rocker Ratio',
    `- **Detection Mode**: \`${vt.detectionMode}\``,
    `- **Active Lift Threshold**: ${formatReportLength(vt.thresholdMm, unitSystem, 4)}`,
    `- **Intake Valve Lash**: ${formatReportLength(intakeLashMm, unitSystem, 4)}`,
    `- **Exhaust Valve Lash**: ${formatReportLength(exhaustLashMm, unitSystem, 4)}`,
    `- **Rocker Arm Ratio**: ${resolveEffectiveRockerRatio(params).toFixed(2)}:1 effective (configured ${params.rockerArmRatio.toFixed(2)}:1)`,
    '',
    '## 4. Validation Status & Issues',
    `- **Validation Status**: ${vt.validationStatus}`,
  ];

  if (vt.issues.length === 0) {
    lines.push('- **Issues**: None');
  } else {
    lines.push('- **Issues**:');
    for (const issue of vt.issues) {
      lines.push(`  - [${issue.code}] (${issue.status}): ${issue.message}`);
    }
  }

  lines.push(
    '',
    '## 5. Primary Valve Events',
    '| Event | Status | Crank (degCA) | Cam (degCam) | Reference | Relative Label | Crossings | Method |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |'
  );

  for (const ev of [snap.events.ivo, snap.events.ivc, snap.events.evo, snap.events.evc]) {
    if (ev.available && ev.crankAngleDeg !== null && ev.camAngleDeg !== null) {
      lines.push(
        `| ${ev.id} | Available | ${ev.crankAngleDeg.toFixed(2)} | ${ev.camAngleDeg.toFixed(2)} | ${ev.referencePoint} | ${ev.relativeLabel} | ${ev.crossingCount} | ${ev.method} |`
      );
    } else {
      lines.push(
        `| ${ev.id} | Unavailable | Unavailable | Unavailable | ${ev.referencePoint} | Unavailable | ${ev.crossingCount} | ${ev.method} |`
      );
    }
  }

  lines.push(
    '',
    '## 6. Duration & Valve Overlap',
    `- **Intake Duration**: ${
      snap.intakeDurationDegCA !== null && snap.intakeDurationDegCam !== null
        ? `${snap.intakeDurationDegCA.toFixed(2)} degCA (${snap.intakeDurationDegCam.toFixed(2)} degCam)`
        : 'Unavailable'
    }`,
    `- **Exhaust Duration**: ${
      snap.exhaustDurationDegCA !== null && snap.exhaustDurationDegCam !== null
        ? `${snap.exhaustDurationDegCA.toFixed(2)} degCA (${snap.exhaustDurationDegCam.toFixed(2)} degCam)`
        : 'Unavailable'
    }`
  );

  if (!snap.overlap.available) {
    lines.push(`- **Valve Overlap**: Unavailable (${snap.overlap.explanation})`);
  } else if (snap.overlap.hasOverlap) {
    const startTxt =
      snap.overlap.startCrankAngleDeg !== null
        ? snap.overlap.startCrankAngleDeg.toFixed(2)
        : 'N/A';
    const endTxt =
      snap.overlap.endCrankAngleDeg !== null
        ? snap.overlap.endCrankAngleDeg.toFixed(2)
        : 'N/A';
    lines.push(
      `- **Valve Overlap**: ${snap.overlap.overlapDegCA.toFixed(2)} degCA (${startTxt} to ${endTxt} degCA) - ${snap.overlap.explanation}`
    );
  } else {
    lines.push(
      `- **Valve Overlap**: 0.00 degCA (No Overlap; Separation Gap ${snap.overlap.separationGapDegCA.toFixed(2)} degCA) - ${snap.overlap.explanation}`
    );
  }

  lines.push('', '## 7. Centerlines (LSA / ICL / ECL) & Lobe Symmetry');
  if (
    snap.centerlines.available &&
    snap.centerlines.lsaDegCam !== null &&
    snap.centerlines.iclDegCA !== null &&
    snap.centerlines.eclDegCA !== null
  ) {
    lines.push(
      `- **LSA**: ${snap.centerlines.lsaDegCam.toFixed(2)} degCam (LCA ${(snap.centerlines.lsaDegCam * 2).toFixed(2)} degCA)`,
      `- **ICL**: ${snap.centerlines.iclDegCA.toFixed(2)} degCA ATDC (${snap.centerlines.iclCycleCrankDeg?.toFixed(2) ?? 'N/A'} degCA cycle)`,
      `- **ECL**: ${snap.centerlines.eclDegCA.toFixed(2)} degCA BTDC (${snap.centerlines.eclCycleCrankDeg?.toFixed(2) ?? 'N/A'} degCA cycle)`,
      `- **Centerline Method**: ${snap.centerlines.method}`,
      `- **Intake Lobe Symmetry**: ${
        snap.centerlines.isIntakeAsymmetric
          ? `Asymmetric (offset ${snap.centerlines.intakeAsymmetryDegCA.toFixed(2)} degCA)`
          : `Symmetric (offset ${snap.centerlines.intakeAsymmetryDegCA.toFixed(2)} degCA)`
      }`,
      `- **Exhaust Lobe Symmetry**: ${
        snap.centerlines.isExhaustAsymmetric
          ? `Asymmetric (offset ${snap.centerlines.exhaustAsymmetryDegCA.toFixed(2)} degCA)`
          : `Symmetric (offset ${snap.centerlines.exhaustAsymmetryDegCA.toFixed(2)} degCA)`
      }`
    );
  } else {
    lines.push(`- **Centerlines**: Unavailable (${snap.centerlines.method})`);
  }

  lines.push(
    '',
    '## 8. Peak Valve Lifts & Peak Crank Angles',
    `- **Intake Peak Valve Lift**: ${formatReportLength(snap.intakePeakLiftMm, unitSystem, 3)} @ ${
      snap.intakePeakCrankAngleDeg !== null
        ? `${snap.intakePeakCrankAngleDeg.toFixed(2)} degCA`
        : 'Unavailable'
    }`,
    `- **Exhaust Peak Valve Lift**: ${formatReportLength(snap.exhaustPeakLiftMm, unitSystem, 3)} @ ${
      snap.exhaustPeakCrankAngleDeg !== null
        ? `${snap.exhaustPeakCrankAngleDeg.toFixed(2)} degCA`
        : 'Unavailable'
    }`,
    '',
    '## 9. Camshaft Advance / Retard Comparison & Dynamic CR',
    `- **Phasing Direction**: ${cmp.direction}`,
    `- **Cam Phase Trim**: ${cmp.phaseShiftDegCam.toFixed(2)} degCam (${cmp.phaseShiftDegCA.toFixed(2)} degCA)`,
    `- **Installed Advance**: ${cmp.installedAdvanceDegCam.toFixed(2)} degCam (${cmp.installedAdvanceDegCA.toFixed(2)} degCA)`,
    `- **Lobe Shape Preserved**: ${cmp.lobeShapePreserved ? 'Yes (Duration, Overlap, and LSA remain invariant)' : 'No'}`,
    '',
    '| Metric | Original (0 Trim) | Adjusted | Delta |',
    '| --- | --- | --- | --- |',
    `| IVO | ${cmp.baseline.events.ivo.relativeLabel} | ${cmp.adjusted.events.ivo.relativeLabel} | ${formatCycleAngleDeltaText(cmp.baseline.events.ivo.crankAngleDeg, cmp.adjusted.events.ivo.crankAngleDeg)} |`,
    `| IVC | ${cmp.baseline.events.ivc.relativeLabel} | ${cmp.adjusted.events.ivc.relativeLabel} | ${formatCycleAngleDeltaText(cmp.baseline.events.ivc.crankAngleDeg, cmp.adjusted.events.ivc.crankAngleDeg)} |`,
    `| EVO | ${cmp.baseline.events.evo.relativeLabel} | ${cmp.adjusted.events.evo.relativeLabel} | ${formatCycleAngleDeltaText(cmp.baseline.events.evo.crankAngleDeg, cmp.adjusted.events.evo.crankAngleDeg)} |`,
    `| EVC | ${cmp.baseline.events.evc.relativeLabel} | ${cmp.adjusted.events.evc.relativeLabel} | ${formatCycleAngleDeltaText(cmp.baseline.events.evc.crankAngleDeg, cmp.adjusted.events.evc.crankAngleDeg)} |`,
    `| ICL / ECL | ${
      cmp.baseline.centerlines.available
        ? `${cmp.baseline.centerlines.iclDegCA?.toFixed(1)} / ${cmp.baseline.centerlines.eclDegCA?.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${
      cmp.adjusted.centerlines.available
        ? `${cmp.adjusted.centerlines.iclDegCA?.toFixed(1)} / ${cmp.adjusted.centerlines.eclDegCA?.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${formatCycleAngleDeltaText(cmp.baseline.centerlines.iclCycleCrankDeg, cmp.adjusted.centerlines.iclCycleCrankDeg)} |`,
    `| Intake Duration | ${
      cmp.baseline.intakeDurationDegCA !== null
        ? `${cmp.baseline.intakeDurationDegCA.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${
      cmp.adjusted.intakeDurationDegCA !== null
        ? `${cmp.adjusted.intakeDurationDegCA.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${formatScalarDeltaText(cmp.baseline.intakeDurationDegCA, cmp.adjusted.intakeDurationDegCA, 1, 'degCA')} |`,
    `| Exhaust Duration | ${
      cmp.baseline.exhaustDurationDegCA !== null
        ? `${cmp.baseline.exhaustDurationDegCA.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${
      cmp.adjusted.exhaustDurationDegCA !== null
        ? `${cmp.adjusted.exhaustDurationDegCA.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${formatScalarDeltaText(cmp.baseline.exhaustDurationDegCA, cmp.adjusted.exhaustDurationDegCA, 1, 'degCA')} |`,
    `| Overlap | ${
      cmp.baseline.overlap.available
        ? `${cmp.baseline.overlap.overlapDegCA.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${
      cmp.adjusted.overlap.available
        ? `${cmp.adjusted.overlap.overlapDegCA.toFixed(1)} degCA`
        : 'Unavailable'
    } | ${formatScalarDeltaText(
      cmp.baseline.overlap.available ? cmp.baseline.overlap.overlapDegCA : null,
      cmp.adjusted.overlap.available ? cmp.adjusted.overlap.overlapDegCA : null,
      1,
      'degCA'
    )} |`,
    `| LSA | ${
      cmp.baseline.centerlines.lsaDegCam !== null
        ? `${cmp.baseline.centerlines.lsaDegCam.toFixed(1)} degCam`
        : 'Unavailable'
    } | ${
      cmp.adjusted.centerlines.lsaDegCam !== null
        ? `${cmp.adjusted.centerlines.lsaDegCam.toFixed(1)} degCam`
        : 'Unavailable'
    } | ${formatScalarDeltaText(cmp.baseline.centerlines.lsaDegCam, cmp.adjusted.centerlines.lsaDegCam, 1, 'degCam')} |`,
    `| Dynamic CR (DCR) | ${
      Number.isFinite(cmp.baselineDcr) ? `${cmp.baselineDcr.toFixed(2)}:1` : 'Unavailable'
    } | ${
      Number.isFinite(cmp.adjustedDcr) ? `${cmp.adjustedDcr.toFixed(2)}:1` : 'Unavailable'
    } | ${formatScalarDeltaText(
      Number.isFinite(cmp.baselineDcr) ? cmp.baselineDcr : null,
      Number.isFinite(cmp.adjustedDcr) ? cmp.adjustedDcr : null,
      2,
      ':1'
    )} |`,
    '',
    '## 10. Four-Stroke Cycle Key Checkpoints',
    '| Crank (degCA) | Cam (degCam) | Stroke | Intake Lift | Intake State | Exhaust Lift | Exhaust State | Overlap |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |'
  );

  for (const pt of sampleStates) {
    lines.push(
      `| ${pt.crankAngleDeg.toFixed(1)} | ${pt.camAngleDeg.toFixed(1)} | ${pt.stroke} | ${formatReportLength(pt.intakeValveLiftMm, unitSystem, 2)} | ${pt.intakeState} | ${formatReportLength(pt.exhaustValveLiftMm, unitSystem, 2)} | ${pt.exhaustState} | ${pt.isOverlapNow ? 'Yes' : 'No'} |`
    );
  }

  return lines.join('\n');
}
