import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { triggerBrowserDownload } from '@/modules/jet-engine/cadAndFeaExport';
import {
  evaluateValveLiftAtCrankAngle,
  wrapSignedCrankDeg,
} from './valveTiming';
import { downloadWorkshopJobSheet } from './workshopJobSheet';
import type {
  CamProfileSample,
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamUnitSystem,
} from './types';

/** Create an extruded 1:1 millimeter cam lobe BufferGeometry from exact (camXMm, camYMm) samples (full 1-degCam resolution). */
export function createMillimeterLobeGeometry(
  profile: CamProfileSample[],
  lobeWidthMm: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < profile.length; i++) {
    const pt = profile[i];
    if (i === 0) shape.moveTo(pt.camXMm, pt.camYMm);
    else shape.lineTo(pt.camXMm, pt.camYMm);
  }
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: lobeWidthMm,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geom.translate(0, 0, -lobeWidthMm * 0.5);
  geom.rotateY(Math.PI / 2);
  geom.rotateX(Math.PI / 2); // Map (camX, camY) -> (+Y_up, +Z) along X shaft axis
  geom.computeVertexNormals();
  return geom;
}

function createExportableShaftCoreGeometry(
  outerRadiusMm: number,
  innerRadiusMm: number,
  lengthMm: number
): THREE.BufferGeometry {
  if (innerRadiusMm > 0.5 && innerRadiusMm < outerRadiusMm * 0.9) {
    const s = new THREE.Shape();
    s.absarc(0, 0, outerRadiusMm, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerRadiusMm, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: lengthMm,
      bevelEnabled: false,
      curveSegments: 24,
    });
    g.translate(0, 0, -lengthMm * 0.5);
    g.rotateY(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  }
  const cyl = new THREE.CylinderGeometry(outerRadiusMm, outerRadiusMm, lengthMm, 24);
  cyl.rotateZ(Math.PI / 2);
  return cyl;
}

/** Build a 1:1 millimeter THREE.Group containing every shaft (hollow if gun-drilled), journal & twin/single cam lobes for CAD export. */
export function buildExportableCamshaftGroup(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec
): THREE.Group {
  const root = new THREE.Group();
  root.name = `CRAFTLAB_Camshaft_${params.presetId}`;

  const matShaft = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
  const matIntake = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.82, roughness: 0.22 });
  const matExhaust = new THREE.MeshStandardMaterial({ color: 0xfb923c, metalness: 0.82, roughness: 0.22 });

  const inLobeGeom = createMillimeterLobeGeometry(analysis.intakeProfile, params.lobeWidthMm);
  const exLobeGeom = createMillimeterLobeGeometry(analysis.exhaustProfile, params.lobeWidthMm);
  const bp = assembly.valvetrainBlueprint;
  const hg = bp.headGeometry;
  const isTwinDohc =
    params.valvetrainArch === 'dohc' &&
    (bp.rockerStyle === 'finger_follower' || bp.rockerStyle === 'direct_bucket');
  const outerR = params.shaftDiameterMm * 0.5;
  const innerR = Math.max(0, Math.min(params.shaftDiameterMm - 2, params.shaftCoreBoreMm ?? 0)) * 0.5;

  for (const sh of assembly.shafts) {
    const shGrp = new THREE.Group();
    shGrp.name = sh.id;
    shGrp.position.set(sh.positionOffsetMm[0], sh.positionOffsetMm[1], sh.positionOffsetMm[2]);
    shGrp.rotation.set(sh.bankAngleRad, 0, 0);

    const core = new THREE.Mesh(
      createExportableShaftCoreGeometry(outerR, innerR, sh.lengthMm),
      matShaft
    );
    core.name = `${sh.id}_core`;
    core.position.x = (sh.xStartMm + sh.xEndMm) * 0.5;
    shGrp.add(core);

    sh.journalsXMm.forEach((jx, ji) => {
      const jr = new THREE.Mesh(
        new THREE.CylinderGeometry(
          params.journalDiameterMm * 0.5,
          params.journalDiameterMm * 0.5,
          params.journalWidthMm,
          24
        ),
        matShaft
      );
      jr.name = `${sh.id}_journal_${ji + 1}`;
      jr.position.x = jx;
      jr.rotation.z = Math.PI / 2;
      shGrp.add(jr);
    });

    for (const lb of sh.lobes) {
      const hasTwin =
        isTwinDohc &&
        (lb.kind === 'intake' ? bp.intakeValvesPerCyl : bp.exhaustValvesPerCyl) === 2;
      const pairHalf = lb.kind === 'intake' ? hg.intakePairHalfXMm : hg.exhaustPairHalfXMm;
      const xOffsets = hasTwin && pairHalf > 0 ? [-pairHalf, pairHalf] : [0];
      xOffsets.forEach((dx, idx) => {
        const lobeMesh = new THREE.Mesh(
          lb.kind === 'intake' ? inLobeGeom : exLobeGeom,
          lb.kind === 'intake' ? matIntake : matExhaust
        );
        lobeMesh.name = xOffsets.length === 2 ? `${lb.id}_${idx === 0 ? 'L' : 'R'}` : lb.id;
        lobeMesh.position.x = lb.axialXMm + dx;
        lobeMesh.rotation.x = ((lb.camPhaseDeg + lb.contactAngleDeg) * Math.PI) / 180;
        shGrp.add(lobeMesh);
      });
    }

    root.add(shGrp);
  }

  root.updateMatrixWorld(true);
  return root;
}

export function generateCamshaftSTLBuffer(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec
): ArrayBuffer {
  const group = buildExportableCamshaftGroup(params, analysis, assembly);
  const exporter = new STLExporter();
  const res = exporter.parse(group, { binary: true });
  if (res instanceof DataView) {
    const out = new Uint8Array(res.byteLength);
    out.set(new Uint8Array(res.buffer, res.byteOffset, res.byteLength));
    return out.buffer;
  }
  return new TextEncoder().encode(res).buffer;
}

export function generateCamshaftOBJString(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec
): string {
  const group = buildExportableCamshaftGroup(params, analysis, assembly);
  const exporter = new OBJExporter();
  return exporter.parse(group);
}

export async function generateCamshaftGLBBuffer(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec
): Promise<ArrayBuffer> {
  const group = buildExportableCamshaftGroup(params, analysis, assembly);
  const exporter = new GLTFExporter();
  const result = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          resolve(new TextEncoder().encode(JSON.stringify(res)).buffer);
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
  return result;
}

/** Generate full CNC / Cam-Doctor workshop CSV cam card + 360 degCam profile table. */
export function generateCamshaftCSV(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  unitSystem: CamUnitSystem
): string {
  const lenUnit = unitSystem === 'imperial' ? 'in' : 'mm';
  const lenScale = unitSystem === 'imperial' ? 1 / 25.4 : 1;
  const tc = analysis.timingCard;
  const lines: string[] = [
    `# CRAFTLAB Camshaft Engineering Report (${unitSystem.toUpperCase()})`,
    `# Engine,${params.engineConfig},${params.valvetrainArch.toUpperCase()},Follower,${params.followerType},MotionLaw,${params.motionLaw}`,
    `# LSA (degCam),${tc.lsaDegCam.toFixed(1)},ICL (degCA),${tc.iclDegCA.toFixed(1)},ECL (degCA),${tc.eclDegCA.toFixed(1)},Overlap@${params.checkingLiftMm}mm (degCA),${tc.overlapAtCheckDegCA.toFixed(1)}`,
    `# IVO BTDC (degCA),${tc.ivoAtCheckDegCA.toFixed(1)},IVC ABDC (degCA),${tc.ivcAtCheckDegCA.toFixed(1)},EVO BBDC (degCA),${tc.evoAtCheckDegCA.toFixed(1)},EVC ATDC (degCA),${tc.evcAtCheckDegCA.toFixed(1)}`,
    `cam_angle_degCam,crank_offset_degCA,intake_cam_lift_${lenUnit},intake_valve_lift_${lenUnit},intake_vel_${lenUnit}_per_deg,intake_accel_g,intake_pressure_angle_deg,intake_cam_X_${lenUnit},intake_cam_Y_${lenUnit},intake_hertz_MPa,exhaust_cam_lift_${lenUnit},exhaust_valve_lift_${lenUnit}`,
  ];
  for (let i = 0; i < analysis.intakeProfile.length; i++) {
    const sIn = analysis.intakeProfile[i];
    const sEx = analysis.exhaustProfile[i];
    lines.push(
      [
        sIn.camAngleDeg.toFixed(2),
        sIn.crankAngleDeg.toFixed(2),
        (sIn.camLiftMm * lenScale).toFixed(5),
        (sIn.valveLiftMm * lenScale).toFixed(5),
        (sIn.camVelMmPerDeg * lenScale).toFixed(5),
        sIn.valveAccelG.toFixed(2),
        sIn.pressureAngleDeg.toFixed(2),
        (sIn.camXMm * lenScale).toFixed(5),
        (sIn.camYMm * lenScale).toFixed(5),
        sIn.hertzStressMPa.toFixed(1),
        (sEx.camLiftMm * lenScale).toFixed(5),
        (sEx.valveLiftMm * lenScale).toFixed(5),
      ].join(',')
    );
  }
  return lines.join('\n');
}

/** Generate clean R12 ASCII DXF containing closed POLYLINE entities for Intake/Exhaust lobe contours (mm). */
export function generateCamshaftDXF(
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult
): string {
  const out: string[] = [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ];

  const writeClosedPolyline = (layer: string, pts: Array<[number, number]>) => {
    out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', '1');
    for (const [x, y] of pts) {
      out.push('0', 'VERTEX', '8', layer, '10', x.toFixed(4), '20', y.toFixed(4), '30', '0.0000');
    }
    out.push('0', 'SEQEND');
  };

  writeClosedPolyline(
    'CAM_INTAKE_LOBE',
    analysis.intakeProfile.map((p) => [p.camXMm, p.camYMm])
  );
  writeClosedPolyline(
    'CAM_EXHAUST_LOBE',
    analysis.exhaustProfile.map((p) => [p.camXMm, p.camYMm])
  );

  // Base circle & shaft bore reference polygons (72 segments)
  const basePts: Array<[number, number]> = [];
  const shaftPts: Array<[number, number]> = [];
  const rB = params.baseCircleDiameterMm * 0.5;
  const rS = params.shaftDiameterMm * 0.5;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    basePts.push([rB * Math.cos(a), rB * Math.sin(a)]);
    shaftPts.push([rS * Math.cos(a), rS * Math.sin(a)]);
  }
  writeClosedPolyline('BASE_CIRCLE', basePts);
  writeClosedPolyline('SHAFT_CORE', shaftPts);

  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}

function triggerBinaryDownload(filename: string, buffer: ArrayBuffer, mimeType: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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

/** Generate clean Markdown Valve Timing Report strictly from analysis.valveTiming (zero em-dashes, zero emojis). */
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
    `- **Rocker Arm Ratio**: ${params.rockerArmRatio.toFixed(2)}:1`,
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

export async function downloadCamshaftExport(
  format: 'stl' | 'obj' | 'glb' | 'csv' | 'dxf' | 'timing_md' | 'timing_json' | 'job_sheet_md',
  params: CamshaftDesignParams,
  analysis: CamshaftAnalysisResult,
  assembly: CamshaftAssemblySpec,
  unitSystem: CamUnitSystem
): Promise<void> {
  const base = `craftlab_cam_${params.presetId}`;
  if (format === 'stl') {
    const buf = generateCamshaftSTLBuffer(params, analysis, assembly);
    triggerBinaryDownload(`${base}.stl`, buf, 'model/stl');
  } else if (format === 'obj') {
    const txt = generateCamshaftOBJString(params, analysis, assembly);
    triggerBrowserDownload(`${base}.obj`, txt, 'text/plain;charset=utf-8');
  } else if (format === 'glb') {
    const buf = await generateCamshaftGLBBuffer(params, analysis, assembly);
    triggerBinaryDownload(`${base}.glb`, buf, 'model/gltf-binary');
  } else if (format === 'csv') {
    const txt = generateCamshaftCSV(params, analysis, unitSystem);
    triggerBrowserDownload(`${base}.csv`, txt, 'text/csv;charset=utf-8');
  } else if (format === 'timing_md') {
    const txt = generateValveTimingReportMarkdown(params, analysis, unitSystem);
    triggerBrowserDownload(`${base}_valve_timing.md`, txt, 'text/markdown;charset=utf-8');
  } else if (format === 'timing_json') {
    const txt = generateValveTimingReportJson(params, analysis, unitSystem);
    triggerBrowserDownload(`${base}_valve_timing.json`, txt, 'application/json;charset=utf-8');
  } else if (format === 'job_sheet_md') {
    downloadWorkshopJobSheet(params, analysis, assembly, unitSystem);
  } else {
    const txt = generateCamshaftDXF(params, analysis);
    triggerBrowserDownload(`${base}.dxf`, txt, 'application/dxf');
  }
}
