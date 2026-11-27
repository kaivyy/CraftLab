import type { SystemDesignHealth } from '@/core/engineering/validation/designHealth';
import {
  TURBOMACHINERY_ALLOYS,
  HIGHSPEED_BEARINGS,
  ISO_STANDARDS_SUMMARY,
} from '@/data/microJetKnowledgeBase';
import type {
  JetEngineCycleSummary,
  JetEngineDesignParams,
} from '@/modules/jet-engine/parametricEngine';

export function generateCadQueryScript(
  params: JetEngineDesignParams,
  cycle: JetEngineCycleSummary
): string {
  const l = cycle.layout;
  return `#!/usr/bin/env python3
"""
CRAFTLAB Parametric Micro-Jet CadQuery STEP/STL Generator
Adapted conceptually from Aditya200247/Micro-Turbojet (build_turbojet.py) and
Rensselaer CORE/core/assembly.py (1:1 millimeter axial & radial stack).
NOTICE: Generates conceptual CAD envelopes (inlet, casing, compressor wheel,
diffuser, shaft, bearings, tunnel, support struts, annular combustor envelope,
NGV, turbine wheel, nozzle).
Does NOT include validated pressurized combustor hole/weld details; perform full
CFD, FEA (CalculiX), and ISO 21940-11 G2.5 balancing before machining.

Live Parameters:
  Engine L x OD  : ${params.engineLengthMm} x ${params.outerDiameterMm} mm (ISO 2768-1 f: +/-${cycle.isoCasingToleranceMm.toFixed(2)} mm)
  Compressor     : ${params.compressorStages} stage(s), OD ${params.compressorDiameterMm} mm, ${params.compressorBladeCount} blades, hub/tip ${params.hubTipRatio.toFixed(2)}
  Turbine        : ${params.turbineStages} stage(s), OD ${params.turbineDiameterMm} mm, ${params.turbineBladeCount} blades, ${params.turbineNgvCount} NGVs
  Shaft / Fit    : OD ${params.shaftDiameterMm} mm, span ${params.bearingSpanMm} mm (${cycle.isoShaftFitCode})
  Radial Clear   : Tunnel gap ${cycle.tunnelRadialClearanceMm.toFixed(2)} mm, Outer annulus ${cycle.outerAnnulusGapMm.toFixed(2)} mm
  Target Balance : <= ${cycle.isoBalanceMaxUnbalanceGmm.toFixed(4)} g-mm total (ISO 21940-11 G2.5)
"""
import math
import cadquery as cq

L_ENG = ${params.engineLengthMm.toFixed(2)}
D_OUTER = ${params.outerDiameterMm.toFixed(2)}
D_CASING_ID = ${l.casingIdMm.toFixed(2)}
D_COMP = ${params.compressorDiameterMm.toFixed(2)}
HUB_TIP = ${params.hubTipRatio.toFixed(3)}
N_COMP_STAGES = ${params.compressorStages}
N_COMP_BLADES = ${params.compressorBladeCount}
N_DIFFUSER = ${params.diffuserVaneCount}
N_NGV = ${params.turbineNgvCount}
N_TURB_STAGES = ${params.turbineStages}
N_TURB_BLADES = ${params.turbineBladeCount}
D_TURB = ${params.turbineDiameterMm.toFixed(2)}
D_NOZZLE = ${params.nozzleExitDiameterMm.toFixed(2)}
T_WALL = ${params.coverThicknessMm.toFixed(2)}
X_INTAKE_END = ${l.xIntakeEndMm.toFixed(2)}
D_SHAFT = ${params.shaftDiameterMm.toFixed(2)}
D_BRG_OD = ${l.bearingOuterDiaMm.toFixed(2)}
BRG_WIDTH = ${l.bearingWidthMm.toFixed(2)}
D_TUNNEL = ${l.bearingTunnelOdMm.toFixed(2)}
D_INNER_LINER = ${l.innerLinerIdMm.toFixed(2)}
D_OUTER_LINER = ${l.outerLinerOdMm.toFixed(2)}
X_FRONT_BRG = ${l.xFrontBearingMm.toFixed(2)}
X_REAR_BRG = ${l.xRearBearingMm.toFixed(2)}
X_TUNNEL_START = ${l.xTunnelStartMm.toFixed(2)}
L_TUNNEL = ${(l.xTunnelEndMm - l.xTunnelStartMm).toFixed(2)}
X_SHAFT_START = ${l.xShaftStartMm.toFixed(2)}
L_SHAFT = ${l.shaftLengthMm.toFixed(2)}
X_COMB_START = ${l.xCombStartMm.toFixed(2)}
L_COMB = ${l.combustorLengthMm.toFixed(2)}
X_NOZZLE_START = ${l.xNozzleStartMm.toFixed(2)}
L_NOZZLE = ${l.nozzleLengthMm.toFixed(2)}
X_COMP_STAGES = [${l.compStageXMm.map((x) => x.toFixed(2)).join(', ')}]
X_TURB_STAGES = [${l.turbStageXMm.map((x) => x.toFixed(2)).join(', ')}]
CHORD = ${params.bladeChordMm.toFixed(2)}
THICK = ${params.bladeThicknessMm.toFixed(2)}
PITCH_DEG = ${params.bladePitchDeg.toFixed(1)}
TIP_CLEAR = ${params.tipClearanceMm.toFixed(2)}

R_O = D_OUTER / 2.0
R_I = D_CASING_ID / 2.0
R_SH = D_SHAFT / 2.0
R_BRG = D_BRG_OD / 2.0
R_TUNNEL = D_TUNNEL / 2.0
R_INNER_LINER = D_INNER_LINER / 2.0
R_OUTER_LINER = D_OUTER_LINER / 2.0
R_C_TIP = max(R_SH + 4.0, (D_COMP / 2.0) - TIP_CLEAR)
R_C_HUB = max(R_SH + 2.0, (D_COMP / 2.0) * HUB_TIP)
R_T_TIP = max(R_SH + 4.0, (D_TURB / 2.0) - TIP_CLEAR)
R_T_HUB = max(R_SH + 2.0, (D_TURB / 2.0) * 0.56)

def build_ring(x0, length, r_in, r_out):
    return (
        cq.Workplane("YZ")
        .circle(r_out)
        .circle(max(0.5, r_in))
        .extrude(length)
        .translate((x0, 0, 0))
    )

def build_rotor_stage(x_center, r_hub, r_tip, n_blades, chord, thick, pitch_deg):
    hub = build_ring(x_center - chord * 0.45, chord * 0.9, R_SH, r_hub)
    blade_h = max(2.0, r_tip - r_hub)
    single_blade = (
        cq.Workplane("XY")
        .rect(chord, thick)
        .extrude(blade_h)
        .translate((0, 0, r_hub - 0.3))
        .rotate((0, 0, 0), (0, 0, 1), pitch_deg)
        .translate((x_center, 0, 0))
    )
    assy = hub
    for i in range(n_blades):
        assy = assy.union(single_blade.rotate((0, 0, 0), (1, 0, 0), i * 360.0 / n_blades))
    return assy

def build_assembly():
    assy = cq.Assembly(name="CRAFTLAB_MicroJet_Conceptual")
    assy.add(build_ring(0.0, X_INTAKE_END, R_C_TIP + TIP_CLEAR, R_O), name="intake_shroud", color=cq.Color("slategray"))
    assy.add(build_ring(X_INTAKE_END, X_NOZZLE_START - X_INTAKE_END, R_I, R_O), name="outer_casing", color=cq.Color("gray"))
    assy.add(
        cq.Workplane("YZ").circle(R_SH).extrude(L_SHAFT).translate((X_SHAFT_START, 0, 0)),
        name="main_shaft",
        color=cq.Color("silver"),
    )
    assy.add(
        build_ring(X_TUNNEL_START, L_TUNNEL, R_BRG, R_TUNNEL),
        name="bearing_tunnel",
        color=cq.Color("darkslategray"),
    )
    assy.add(build_ring(X_FRONT_BRG - BRG_WIDTH / 2.0, BRG_WIDTH, R_SH, R_BRG), name="front_bearing_carrier", color=cq.Color("steelblue"))
    assy.add(build_ring(X_REAR_BRG - BRG_WIDTH / 2.0, BRG_WIDTH, R_SH, R_BRG), name="rear_bearing_carrier", color=cq.Color("steelblue"))
    strut_len = max(4.0, R_I - R_TUNNEL + 1.0)
    rear_strut_x = min(X_REAR_BRG, max(X_FRONT_BRG + 12.0, X_COMB_START - 6.0))
    for label, bx in (("front_support_struts", X_FRONT_BRG), ("rear_support_struts", rear_strut_x)):
        strut = (
            cq.Workplane("XY")
            .rect(8.0, 4.0)
            .extrude(strut_len)
            .translate((bx, 0, R_TUNNEL - 0.5))
        )
        spider = strut
        for i in range(1, 5):
            spider = spider.union(strut.rotate((0, 0, 0), (1, 0, 0), i * 72.0))
        assy.add(spider, name=label, color=cq.Color("slategray"))
    for idx, xc in enumerate(X_COMP_STAGES):
        assy.add(build_rotor_stage(xc, R_C_HUB, R_C_TIP, N_COMP_BLADES, CHORD, THICK, PITCH_DEG), name=f"comp_stage_{idx+1}")
    assy.add(build_ring(X_COMB_START, L_COMB, R_INNER_LINER, R_OUTER_LINER), name="combustor_envelope", color=cq.Color("orange"))
    for idx, xt in enumerate(X_TURB_STAGES):
        assy.add(build_rotor_stage(xt, R_T_HUB, R_T_TIP, N_TURB_BLADES, CHORD * 0.85, THICK, -PITCH_DEG), name=f"turb_stage_{idx+1}")
    nozzle_outer = (
        cq.Workplane("YZ")
        .circle(R_O)
        .workplane(offset=L_NOZZLE)
        .circle(D_NOZZLE / 2.0)
        .loft(combine=True)
    )
    nozzle_inner = (
        cq.Workplane("YZ")
        .circle(max(2.0, R_O - T_WALL))
        .workplane(offset=L_NOZZLE)
        .circle(max(1.5, (D_NOZZLE / 2.0) - T_WALL))
        .loft(combine=True)
    )
    exhaust_nozzle_shell = nozzle_outer.cut(nozzle_inner).translate((X_NOZZLE_START, 0, 0))
    assy.add(exhaust_nozzle_shell, name="exhaust_nozzle_shell", color=cq.Color("darkgray"))
    return assy

if __name__ == "__main__":
    model = build_assembly()
    model.save("craftlab_microjet.step")
    print("Exported craftlab_microjet.step successfully.")
`;
}

export function generateCalculixRotorDeck(
  params: JetEngineDesignParams,
  cycle: JetEngineCycleSummary
): string {
  const omega = (2 * Math.PI * params.designRpm) / 60;
  const omegaSq = omega * omega;
  return `** CRAFTLAB CalculiX (ccx) Centrifugal & Modal Rotor Deck
** Consistent Unit System: mm-tonne-s-MPa (matching 1:1 millimeter CadQuery STEP/Gmsh mesh)
**   Length = mm | Force = N | Mass = tonne (1e3 kg) | Stress = MPa | Density = tonne/mm^3
** Workflow:
**   1. Export STEP via CadQuery script and mesh in Gmsh (C3D10 tetrahedral) -> rotor_mesh.inp
**   2. Place *INCLUDE, INPUT=rotor_mesh.inp below and create NALL / ECOMP / ETURB / ESHAFT / BRG_F / BRG_R sets
**   3. Run: ccx craftlab_rotor_analysis
**
** Design Point:
**   Design Speed   : ${params.designRpm} RPM (omega = ${omega.toFixed(1)} rad/s, omega^2 = ${omegaSq.toExponential(4)} rad^2/s^2)
**   Turbine Temp   : ${params.turbineInletTempK} K (${(params.turbineInletTempK - 273.15).toFixed(0)} C)
**   Target Balance : ISO 21940-11 G2.5 <= ${cycle.isoBalanceMaxUnbalanceGmm.toFixed(4)} g-mm (m = ${cycle.rotorMassG.toFixed(1)} g)
**
*HEADING
CRAFTLAB Micro-Jet Rotor Centrifugal Stress & Critical Speed Deck (mm-tonne-s-MPa)
*INCLUDE, INPUT=rotor_mesh.inp
*ELSET, ELSET=EALL
ECOMP, ETURB, ESHAFT
**
*MATERIAL, NAME=AL_7075_T6
*ELASTIC
71700.0, 0.33
*DENSITY
2.810E-9
*EXPANSION
23.6E-6
**
*MATERIAL, NAME=INCONEL_713C
*ELASTIC
175000.0, 0.29
*DENSITY
7.913E-9
*EXPANSION
13.5E-6
**
*MATERIAL, NAME=STEEL_4140
*ELASTIC
205000.0, 0.29
*DENSITY
7.850E-9
*EXPANSION
12.2E-6
**
*SOLID SECTION, ELSET=ECOMP, MATERIAL=AL_7075_T6
*SOLID SECTION, ELSET=ETURB, MATERIAL=INCONEL_713C
*SOLID SECTION, ELSET=ESHAFT, MATERIAL=STEEL_4140
**
** Pinned rigid journal bearing supports (DOF 1-3 front locating thrust+radial; DOF 2-3 rear floating radial)
** Optional compliant bearing springs (~5e4 N/mm) can replace BRG_F/BRG_R with *SPRING, ELSET=... cards
*BOUNDARY
BRG_F, 1, 3, 0.0
BRG_R, 2, 3, 0.0
**
*STEP, NLGEOM
*STATIC
*DLOAD
EALL, CENTRIF, ${omegaSq.toFixed(2)}, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0
*NODE FILE
U
*EL FILE
S, E
*END STEP
**
*STEP, PERTURBATION
*FREQUENCY
6
*NODE FILE
U
*END STEP
`;
}

export function generateStandaloneSpecJson(
  params: JetEngineDesignParams,
  cycle: JetEngineCycleSummary,
  health: SystemDesignHealth
): string {
  const payload = {
    schema: 'craftlab-microjet-standalone-v2',
    generatedAt: new Date().toISOString(),
    engineeringDisclaimer:
      '1D/mean-line Brayton + empirical screening model for education and conceptual sizing. Perform 3D CFD, CalculiX/ANSYS FEA, ISO 21940-11 2-plane balancing, and shielded test-cell qualification before hardware operation.',
    parameters: params,
    cycleAndGeometry: cycle,
    designHealth: {
      overallStatus: health.overallStatus,
      headline: health.headline,
      optimalCount: health.optimalCount,
      warningCount: health.warningCount,
      criticalCount: health.criticalCount,
      systemChecks: health.systemChecks,
      coupledRecommendations: health.coupledRecommendations,
    },
    referenceDatabase: {
      alloys: TURBOMACHINERY_ALLOYS,
      bearings: HIGHSPEED_BEARINGS,
      isoStandards: ISO_STANDARDS_SUMMARY,
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function triggerBrowserDownload(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
