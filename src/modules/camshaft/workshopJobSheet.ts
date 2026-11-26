import { triggerBrowserDownload } from '@/modules/jet-engine/cadAndFeaExport';
import { generateValveTimingReportMarkdown } from './valveTimingReport';
import { resolveEffectiveRockerRatio } from './camValvetrainKinematics';
import { computeEngineDisplacementCc } from './camEngineLayout';
import { sampleCamProfileAtDegCam } from './camMath';
import { computeGUMUncertainty, type MeasurementToolKitId } from './camMetrology';
import type {
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamUnitSystem,
} from './types';

const MM_PER_IN = 25.4;

function fmtLen(mm: number, unit: CamUnitSystem, digitsMm = 2): string {
  if (!Number.isFinite(mm)) return 'n/a';
  return unit === 'imperial'
    ? `${(mm / MM_PER_IN).toFixed(4)} in`
    : `${mm.toFixed(digitsMm)} mm`;
}

function fmtCheckLabel(mm: number, unit: CamUnitSystem): string {
  return unit === 'imperial' ? `${(mm / MM_PER_IN).toFixed(3)} in` : `${mm.toFixed(2)} mm`;
}

/**
 * Build the mechanic-facing Markdown job sheet. The valve timing card is NOT re-derived here:
 * it is composed from generateValveTimingReportMarkdown so every timing number comes from
 * the same authoritative analysis.valveTiming source used by the charts and the 3D model.
 */
export function generateWorkshopJobSheetMarkdown(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec,
  unitSystem: CamUnitSystem,
  toolId: MeasurementToolKitId = 'dial_degree_wheel'
): string {
  const dyn = analysis.dynamics;
  const tc = analysis.timingCard;
  const bp = assembly.valvetrainBlueprint;
  const displacementCc = computeEngineDisplacementCc(
    params.boreMm,
    params.strokeMm,
    params.cylinderCount
  );
  const exhaustLash = params.exhaustValveLashMm ?? params.valveLashMm;
  const peakSpringForceN =
    params.springSeatForceN +
    params.springRateNPerMm * Math.max(tc.intakePeakValveLiftMm, tc.exhaustPeakValveLiftMm);
  const floatMarginRpm = dyn.predictedValveFloatRpm - params.designRpm;
  const isFlat = params.followerType === 'flat_tappet' || params.followerType === 'mushroom_tappet';

  const lines: string[] = [];
  lines.push('# CRAFTLAB WORKSHOP JOB SHEET');
  lines.push('');
  lines.push(`Preset: ${params.presetId} | Target engine: ${params.targetEnginePresetId}`);
  lines.push(`Units: ${unitSystem.toUpperCase()} | Fuel: ${params.fuelType} | Oil: ${params.oilGrade}`);
  lines.push('');
  lines.push('## 1. Engine and Head Blueprint');
  lines.push('');
  lines.push('| Item | Value |');
  lines.push('| :--- | :--- |');
  lines.push(`| Layout / valvetrain | ${params.engineConfig} / ${params.valvetrainArch.toUpperCase()} (${bp.archLabel}) |`);
  lines.push(`| Cylinders | ${params.cylinderCount} |`);
  lines.push(`| Bore x Stroke | ${fmtLen(params.boreMm, unitSystem)} x ${fmtLen(params.strokeMm, unitSystem)} |`);
  lines.push(`| Con-rod length | ${fmtLen(params.conRodLengthMm, unitSystem)} |`);
  lines.push(`| Displacement | ${displacementCc.toFixed(1)} cc |`);
  lines.push(`| Static compression ratio | ${params.staticCompressionRatio.toFixed(2)}:1 |`);
  lines.push(`| Dynamic compression ratio | ${tc.dynamicCompressionRatio.toFixed(2)}:1 |`);
  lines.push(`| Valves per cylinder (In / Ex) | ${bp.intakeValvesPerCyl} / ${bp.exhaustValvesPerCyl} |`);
  lines.push(`| Valve diameter (In / Ex) | ${fmtLen(params.intakeValveDiaMm, unitSystem)} / ${fmtLen(params.exhaustValveDiaMm, unitSystem)} |`);
  lines.push(`| Valve included angle | ${bp.valveIncludedAngleDeg.toFixed(1)} deg (${bp.chamberGeometry}) |`);
  const effRockerRatio = resolveEffectiveRockerRatio(params);
  const ratioNote =
    Math.abs(effRockerRatio - params.rockerArmRatio) > 1e-3
      ? `${effRockerRatio.toFixed(2)}:1 effective (${params.rockerArmRatio.toFixed(2)}:1 nominal bypassed)`
      : `${effRockerRatio.toFixed(2)}:1`;
  lines.push(`| Follower / rocker ratio | ${params.followerType} / ${ratioNote} |`);
  lines.push(`| Cold lash (In / Ex) | ${fmtLen(params.valveLashMm, unitSystem, 3)} / ${fmtLen(exhaustLash, unitSystem, 3)} |`);
  lines.push(`| Base circle / cam lift (In / Ex) | ${fmtLen(params.baseCircleDiameterMm, unitSystem)} / ${fmtLen(params.intakeCamLiftMm, unitSystem)} / ${fmtLen(params.exhaustCamLiftMm, unitSystem)} |`);
  lines.push(`| Design RPM | ${params.designRpm} |`);
  lines.push('');
  lines.push('## 2. Valve Timing Card');
  lines.push('');
  lines.push(generateValveTimingReportMarkdown(params, analysis, unitSystem));
  lines.push('');
  lines.push('## 3. PTV Clearance and Valve Pocket (Coak Piston)');
  lines.push('');
  lines.push('| Item | Value |');
  lines.push('| :--- | :--- |');
  lines.push(`| Min intake PTV | ${fmtLen(dyn.minIntakePtvMm, unitSystem)} at ${dyn.minIntakePtvCrankDeg.toFixed(0)} degCA |`);
  lines.push(`| Min exhaust PTV | ${fmtLen(dyn.minExhaustPtvMm, unitSystem)} at ${dyn.minExhaustPtvCrankDeg.toFixed(0)} degCA |`);
  lines.push(`| Recommended intake pocket depth | ${fmtLen(dyn.requiredIntakePocketMm, unitSystem)} |`);
  lines.push(`| Recommended exhaust pocket depth | ${fmtLen(dyn.requiredExhaustPocketMm, unitSystem)} |`);
  lines.push('');
  lines.push(
    dyn.requiredIntakePocketMm > 0 || dyn.requiredExhaustPocketMm > 0
      ? 'Result: PTV below target (1.5 mm intake, 2.0 mm exhaust). Cut valve pockets or verify with a clay check before assembly.'
      : 'Result: PTV meets target (1.5 mm intake, 2.0 mm exhaust). Still confirm with a clay check on the real engine.'
  );
  lines.push('');
  lines.push('## 4. Spring, Coil Bind and Float Margin');
  lines.push('');
  lines.push('| Item | Value |');
  lines.push('| :--- | :--- |');
  lines.push(`| Spring seat force | ${params.springSeatForceN.toFixed(0)} N |`);
  lines.push(`| Spring rate | ${params.springRateNPerMm.toFixed(1)} N/mm |`);
  lines.push(`| Peak spring force at full lift | ${peakSpringForceN.toFixed(0)} N |`);
  lines.push(
    `| Coil bind clearance | ${
      dyn.springGeometryStatus === 'Evaluated' && dyn.springCoilBindClearanceMm !== null
        ? fmtLen(dyn.springCoilBindClearanceMm, unitSystem)
        : 'Not Evaluated (missing spring heights)'
    } |`
  );
  lines.push(
    `| Quasi-static valve float RPM | ${dyn.quasiStaticFloatRpm} (margin ${floatMarginRpm >= 0 ? '+' : ''}${floatMarginRpm} RPM vs design; force-balance upper bound) |`
  );
  lines.push(`| Spring surge frequency | ${dyn.springSurgeNaturalHz} Hz (order ${dyn.springSurgeHarmonicOrder}, ${dyn.springSurgeMassSource}) |`);
  lines.push('');
  lines.push('## 5. Dial Indicator Table (every 10 degCam)');
  lines.push('');
  lines.push(`Intake lobe lift measured at the cam, then valve lift after rocker ratio and lash. Read with the dial gauge on the ${isFlat ? 'bucket tappet' : 'valve retainer or rocker'}.`);
  lines.push('');
  lines.push('| Lobe angle (degCam) | Crank offset (degCA) | Intake cam lift | Intake valve lift | Exhaust valve lift |');
  lines.push('| ---: | ---: | ---: | ---: | ---: |');
  for (let deg = -90; deg <= 90; deg += 10) {
    const sIn = sampleCamProfileAtDegCam(analysis.intakeProfile, deg);
    const sEx = sampleCamProfileAtDegCam(analysis.exhaustProfile, deg);
    lines.push(
      `| ${deg} | ${deg * 2} | ${fmtLen(sIn.camLiftMm, unitSystem, 3)} | ${fmtLen(sIn.valveLiftMm, unitSystem, 3)} | ${fmtLen(sEx.valveLiftMm, unitSystem, 3)} |`
    );
  }
  lines.push('');
  lines.push(
    `Checking height used for duration: ${fmtCheckLabel(params.checkingLiftMm, unitSystem)}.`
  );
  lines.push('');
  lines.push('## 6. ZDDP Break-In Checklist');
  lines.push('');
  lines.push(`- Required oil ZDDP: ${dyn.zddpRequiredPpm} ppm or more (current: ${params.zddpPpm} ppm).`);
  lines.push(`- Cam material: ${params.camMaterialId}. Contact stress peak ${dyn.peakHertzStressMPa} MPa vs limit ${dyn.allowableHertzStressMPa} MPa.`);
  lines.push('- Apply assembly lube to every lobe and follower face before first start.');
  lines.push('- Prime the oil system, then run 2000 to 2500 RPM for 20 minutes without idling.');
  lines.push('- Change oil and filter after break-in and check lash again when cold.');
  lines.push('');

  const kitIds = Array.from(
    new Set<MeasurementToolKitId>([
      toolId,
      'caliper_digital_001',
      'micrometer_iso3611',
      'dial_degree_wheel',
    ])
  );
  const activeGum = computeGUMUncertainty(toolId);
  lines.push('## 7. Metrology & ISO/GUM Uncertainty (JCGM 100:2008)');
  lines.push('');
  lines.push(
    `Type B rectangular expanded uncertainty for cam lift L = H_total - D_base (k = 2, 95% confidence; active kit: ${activeGum.toolName}, U95 = +/-${fmtLen(activeGum.expandedU95LiftMm, unitSystem, 3)}).`
  );
  lines.push('');
  lines.push('| Instrument | Standard Ref | u_single | u_lift (sqrt(2)*u) | Expanded U95 (k=2) | Angular Uncertainty |');
  lines.push('| :--- | :--- | ---: | ---: | ---: | :--- |');
  for (const kId of kitIds) {
    const g = computeGUMUncertainty(kId);
    const activeTag = kId === toolId ? ' (Active)' : '';
    lines.push(
      `| ${g.toolName}${activeTag} | ${g.standardRef} | +/-${fmtLen(g.uCombinedSingleMm, unitSystem, 3)} | +/-${fmtLen(g.uCombinedLiftMm, unitSystem, 3)} | +/-${fmtLen(g.expandedU95LiftMm, unitSystem, 3)} | ${g.angularUncertaintyDegCA} |`
    );
  }
  lines.push('');
  lines.push(`GUM Assessment: ${activeGum.verdict}`);
  lines.push('');
  lines.push(
    'Boundary Note: All timing, PTV clearance, Hertz stress, and valve float values are analytical/kinematic calculations. Physical validation (clay PTV check on piston crown, spring coil bind feeler check at peak lift, spintron/dyno verification) is required prior to machining or engine operation.'
  );
  return lines.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Print-ready HTML (plain monospace, white background) wrapping the Markdown job sheet. */
export function generateWorkshopJobSheetHtml(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec,
  unitSystem: CamUnitSystem,
  toolId: MeasurementToolKitId = 'dial_degree_wheel'
): string {
  const md = generateWorkshopJobSheetMarkdown(params, analysis, assembly, unitSystem, toolId);
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<title>CRAFTLAB Workshop Job Sheet</title>',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<style>',
    'body{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;color:#111;background:#fff;margin:16px;}',
    'pre{white-space:pre-wrap;word-break:break-word;margin:0;}',
    '@media print{body{margin:8mm;}}',
    '</style></head><body>',
    `<pre>${escapeHtml(md)}</pre>`,
    '</body></html>',
  ].join('\n');
}

export function downloadWorkshopJobSheet(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec,
  unitSystem: CamUnitSystem,
  toolId: MeasurementToolKitId = 'dial_degree_wheel'
): void {
  const md = generateWorkshopJobSheetMarkdown(params, analysis, assembly, unitSystem, toolId);
  triggerBrowserDownload(
    `craftlab_job_sheet_${params.presetId}.md`,
    md,
    'text/markdown;charset=utf-8'
  );
}

/** Open the job sheet in a new window and trigger the browser print dialog. Returns false if blocked. */
export function openPrintableWorkshopJobSheet(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec,
  unitSystem: CamUnitSystem,
  toolId: MeasurementToolKitId = 'dial_degree_wheel'
): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(generateWorkshopJobSheetHtml(params, analysis, assembly, unitSystem, toolId));
  win.document.close();
  win.focus();
  win.print();
  return true;
}
