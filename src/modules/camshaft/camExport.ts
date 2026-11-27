import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { triggerBrowserDownload } from '@/modules/jet-engine/cadAndFeaExport';
import {
  generateValveTimingReportJson,
  generateValveTimingReportMarkdown,
} from './valveTimingReport';
import { downloadWorkshopJobSheet } from './workshopJobSheet';

export { generateValveTimingReportJson, generateValveTimingReportMarkdown };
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
  lobeWidthMm: number,
  options?: { mirrorZForPositiveXSpin?: boolean }
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const zSign = options?.mirrorZForPositiveXSpin ? -1 : 1;
  for (let i = 0; i < profile.length; i++) {
    const pt = profile[i];
    const sy = zSign * pt.camYMm;
    if (i === 0) shape.moveTo(pt.camXMm, sy);
    else shape.lineTo(pt.camXMm, sy);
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
  const vt = analysis.valveTiming;
  const snap = vt.snapshot;
  const lsaStr = (snap.centerlines.lsaDegCam ?? tc.lsaDegCam).toFixed(1);
  const iclStr = (snap.centerlines.iclDegCA ?? tc.iclDegCA).toFixed(1);
  const eclStr = (snap.centerlines.eclDegCA ?? tc.eclDegCA).toFixed(1);
  const ovlStr = (snap.overlap.available ? snap.overlap.overlapDegCA : tc.overlapAtCheckDegCA).toFixed(1);
  const ivoStr = (snap.events.ivo.relativeDegCA ?? tc.ivoAtCheckDegCA).toFixed(1);
  const ivcStr = (snap.events.ivc.relativeDegCA ?? tc.ivcAtCheckDegCA).toFixed(1);
  const evoStr = (snap.events.evo.relativeDegCA ?? tc.evoAtCheckDegCA).toFixed(1);
  const evcStr = (snap.events.evc.relativeDegCA ?? tc.evcAtCheckDegCA).toFixed(1);
  const threshStr = (vt.thresholdMm * lenScale).toFixed(unitSystem === 'imperial' ? 4 : 2);
  const lines: string[] = [
    `# CRAFTLAB Camshaft Engineering Report (${unitSystem.toUpperCase()})`,
    `# Engine,${params.engineConfig},${params.valvetrainArch.toUpperCase()},Follower,${params.followerType},MotionLaw,${params.motionLaw}`,
    `# LSA (degCam),${lsaStr},ICL (degCA),${iclStr},ECL (degCA),${eclStr},Overlap@${threshStr}${lenUnit} (degCA),${ovlStr}`,
    `# IVO BTDC (degCA),${ivoStr},IVC ABDC (degCA),${ivcStr},EVO BBDC (degCA),${evoStr},EVC ATDC (degCA),${evcStr}`,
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
