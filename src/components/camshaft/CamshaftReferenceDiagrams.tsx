import React from 'react';
import type { CamReferenceDiagramId } from '@/modules/camshaft/camMetrology';

export const CAM_DIAGRAM_META: Record<
  CamReferenceDiagramId,
  { title: string; caption: string; source: string }
> = {
  caliper_lobe_measure: {
    title: 'Cara Ukur Base Circle (D_base) & Tinggi Total Lobe (H_total)',
    caption:
      'Rahang datar jangka sorong/mikrometer menjepit 90 deg dari puncak untuk D_base, lalu tegak lurus puncak ke punggung untuk H_total (Cam Lift = H_total - D_base).',
    source: 'ISO 13385-1:2019 & ISO 3611:2023',
  },
  dial_degree_wheel: {
    title: 'Dial Indicator (Zero Cosine Error) & Busur Derajat',
    caption:
      'Plunger dial wajib 0 deg segaris sumbu gerak tappet/klep agar tidak terjadi cosine error; nol-kan di Base Circle dan baca derajat di Checking Lift 1.00 mm.',
    source: 'ISO 463:2006 & Bell Degreeing Protocol',
  },
  tdc_piston_stop: {
    title: 'Mencari True TDC dengan Piston Stop (Metode Biseksi)',
    caption:
      'Putar kruk as CW mentok piston stop (Deg_1) dan CCW mentok (Deg_2); titik mati atas sejati berada tepat di tengah (Deg_1 + Deg_2) / 2.',
    source: 'A. Graham Bell & COMP Cams Degreeing Standard',
  },
  rocker_ratio_geometry: {
    title: 'Geometri Rasio Pelatuk (L_v / L_c) & Celah Klep (Valve Lash)',
    caption:
      'Rasio efektif = jarak pusat pivot ke klep (L_v) dibagi jarak pivot ke roller/pad cam (L_c). Cek celah Valve Lash memakai Feeler Gauge di Base Circle.',
    source: 'DIN 2275 & Norton Valvetrain Lever Kinematics',
  },
  regrind_vs_weldup: {
    title: 'Perbandingan Papas (Regrind / Drop Base) vs Tambah Daging (Weld-Up)',
    caption:
      'Jika profil custom muat di dalam kontur OEM, cukup turunkan pinggang (Base Circle Drop). Jika tonjolan/flank keluar kontur OEM, wajib las hardfacing atau pakai bahan mentahan.',
    source: 'Norton Cam Design Ch. 8 Regrind Envelope',
  },
  ptv_clay_coilbind: {
    title: 'Cek Wajib Fisik: Clay PTV Clearance & Spring Coil Bind',
    caption:
      'Uji plastisin di sekitar Overlap TDC (In >= 1.5 mm, Ex >= 2.0 mm) dan cek jarak ulir per klep saat bukaan maksimal (>= 1.2 mm sebelum mentok).',
    source: 'Blair SAE R-186 & Engine Builder Assembly Verification',
  },
};

/**
 * Compute SVG path for a symmetric cam lobe pointing UP (-PI/2) with exact tangent points:
 * - Left/right base circle tangent at (cx - baseR, cy) and (cx + baseR, cy)
 * - Bottom base heel tangent at (cx, cy + baseR)
 * - Top nose tip at (cx, cy - baseR - liftPx)
 */
function buildAccurateCamLobePath(
  cx: number,
  cy: number,
  baseR: number,
  liftPx: number,
  halfDurRad: number,
  steps = 96
): string {
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const wrapped = theta > Math.PI ? theta - Math.PI * 2 : theta;
    const absA = Math.abs(wrapped);
    let lift = 0;
    if (absA < halfDurRad) {
      const u = absA / halfDurRad;
      // Smooth C1/C2 raised-cosine bell curve matching single-lobe mechanical geometry
      lift = liftPx * 0.5 * (1 + Math.cos(Math.PI * u));
    }
    const r = baseR + lift;
    const svgAngle = theta - Math.PI * 2 * 0.25; // theta=0 points straight UP
    const x = cx + r * Math.cos(svgAngle);
    const y = cy + r * Math.sin(svgAngle);
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `${pts.join(' ')} Z`;
}

export function CamReferenceDiagram({
  diagramId,
  compact = false,
}: {
  diagramId: CamReferenceDiagramId;
  compact?: boolean;
}) {
  const meta = CAM_DIAGRAM_META[diagramId];

  return (
    <div className="bg-[#080B0F] border border-[#292929] rounded-[3px] p-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold text-[#00D9FF] leading-tight">
          {meta.title}
        </span>
        <span className="text-[9px] font-mono-num text-[#8A8A8A] shrink-0">CAD REF</span>
      </div>

      {diagramId === 'caliper_lobe_measure' && (
        <svg
          viewBox="0 0 460 190"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: D_base measurement across 90 deg from nose */}
          <text x={115} y={16} fill="#38BDF8" fontSize="9.5" fontWeight="600" textAnchor="middle">
            1. Ukur Base Circle (D_base)
          </text>
          <circle cx={115} cy={112} r={34} fill="none" stroke="#475569" strokeDasharray="2 2" />
          <path
            d={buildAccurateCamLobePath(115, 112, 34, 24, 1.05)}
            fill="rgba(56, 189, 248, 0.16)"
            stroke="#38BDF8"
            strokeWidth={1.8}
          />
          <circle cx={115} cy={112} r={10} fill="#0F172A" stroke="#64748B" strokeWidth={1.2} />
          {/* Left & Right Caliper Jaws tangent at x = 81 and x = 149 */}
          <path
            d="M 73 74 L 81 74 L 81 142 L 73 142 L 73 162 L 157 162 L 157 142 L 149 142 L 149 74 L 157 74"
            fill="none"
            stroke="#CBD5E1"
            strokeWidth={1.8}
          />
          <rect x={73} y={156} width={84} height={8} fill="#334155" stroke="#94A3B8" strokeWidth={1} />
          <line x1={81} y1={145} x2={149} y2={145} stroke="#28C78A" strokeWidth={1.5} />
          <text x={115} y={177} fill="#28C78A" fontSize="9" fontWeight="600" textAnchor="middle">
            D_base (90 deg dr puncak, 3x titik)
          </text>

          {/* RIGHT: H_total measurement from heel to nose */}
          <text x={345} y={16} fill="#FB923C" fontSize="9.5" fontWeight="600" textAnchor="middle">
            2. Ukur Tinggi Total (H_in / H_ex)
          </text>
          <path
            d={buildAccurateCamLobePath(345, 112, 34, 24, 1.05)}
            fill="rgba(251, 146, 60, 0.16)"
            stroke="#FB923C"
            strokeWidth={1.8}
          />
          <circle cx={345} cy={112} r={10} fill="#0F172A" stroke="#64748B" strokeWidth={1.2} />
          {/* Top nose tangent y = 112 - 34 - 24 = 54, bottom heel tangent y = 112 + 34 = 146 */}
          <line x1={296} y1={54} x2={376} y2={54} stroke="#CBD5E1" strokeWidth={2} />
          <line x1={296} y1={146} x2={376} y2={146} stroke="#CBD5E1" strokeWidth={2} />
          <rect x={286} y={48} width={10} height={106} fill="#334155" stroke="#94A3B8" strokeWidth={1} />
          {/* Dimension line for H_total */}
          <line x1={386} y1={54} x2={386} y2={146} stroke="#F2B84B" strokeWidth={1.6} />
          <line x1={381} y1={54} x2={391} y2={54} stroke="#F2B84B" strokeWidth={1.5} />
          <line x1={381} y1={146} x2={391} y2={146} stroke="#F2B84B" strokeWidth={1.5} />
          <text x={395} y={103} fill="#F2B84B" fontSize="9.5" fontWeight="600">
            H_total
          </text>
          <text x={345} y={177} fill="#F2B84B" fontSize="9" fontWeight="600" textAnchor="middle">
            Cam Lift = H_total - D_base
          </text>
        </svg>
      )}

      {diagramId === 'dial_degree_wheel' && (
        <svg
          viewBox="0 0 460 190"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={222} y1={10} x2={222} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Degree Wheel */}
          <text x={110} y={16} fill="#00D9FF" fontSize="9.5" fontWeight="600" textAnchor="middle">
            Busur Derajat (&gt;= 180 mm) di Kruk As
          </text>
          <circle cx={110} cy={104} r={60} fill="#0B1118" stroke="#475569" strokeWidth={1.5} />
          <circle cx={110} cy={104} r={46} fill="none" stroke="#1E293B" strokeWidth={1} />
          {/* Intake & Exhaust sector arcs */}
          <path d="M 94 46 A 60 60 0 1 1 60 138" fill="none" stroke="#00D9FF" strokeWidth={4} />
          <path d="M 158 140 A 60 60 0 1 1 124 46" fill="none" stroke="#FB923C" strokeWidth={4} opacity={0.75} />
          <circle cx={110} cy={104} r={8} fill="#334155" stroke="#94A3B8" strokeWidth={1.2} />
          {/* Rigid Wire Pointer at TDC */}
          <path d="M 110 26 L 110 43" stroke="#28C78A" strokeWidth={2.2} />
          <polygon points="110,46 106,38 114,38" fill="#28C78A" />
          <text x={110} y={178} fill="#D4D4D4" fontSize="8.5" textAnchor="middle">
            0 TDC | IVO/IVC (Biru) | EVO/EVC (Oranye)
          </text>
          <text x={110} y={60} fill="#F2B84B" fontSize="8.5" textAnchor="middle">
            0 TDC
          </text>
          <text x={110} y={156} fill="#94A3B8" fontSize="8" textAnchor="middle">
            180 BDC
          </text>

          {/* RIGHT: Dial Indicator Alignment */}
          <text x={340} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            Posisi Dial Gauge 0 deg (Nol Cosine Error)
          </text>
          {/* Valve / Tappet */}
          <path
            d={buildAccurateCamLobePath(320, 146, 20, 14, 1.05)}
            fill="rgba(0, 217, 255, 0.16)"
            stroke="#00D9FF"
            strokeWidth={1.6}
          />
          <rect x={306} y={102} width={28} height={10} fill="#334155" stroke="#94A3B8" strokeWidth={1} />
          {/* Vertical Dial Gauge (Correct) */}
          <line x1={320} y1={58} x2={320} y2={102} stroke="#28C78A" strokeWidth={2.2} />
          <circle cx={320} cy={44} r={16} fill="#0F172A" stroke="#28C78A" strokeWidth={1.8} />
          <line x1={320} y1={44} x2={328} y2={35} stroke="#28C78A" strokeWidth={1.6} />
          <text x={274} y={48} fill="#28C78A" fontSize="9" fontWeight="600" textAnchor="end">
            BENAR (0 deg)
          </text>

          {/* Tilted Dial Gauge (Wrong) */}
          <line x1={356} y1={60} x2={330} y2={102} stroke="#EF4444" strokeWidth={1.6} strokeDasharray="3 2" />
          <circle cx={364} cy={48} r={12} fill="#1F0B0B" stroke="#EF4444" strokeWidth={1.4} strokeDasharray="2 2" />
          <text x={380} y={50} fill="#EF4444" fontSize="8.5" fontWeight="600">
            SALAH (Miring)
          </text>
          <text x={380} y={62} fill="#FCA5A5" fontSize="8">
            Cosine Error!
          </text>
          <text x={340} y={178} fill="#CBD5E1" fontSize="8.5" textAnchor="middle">
            Nol-kan dial di Base Circle, baca sudut @ 1.00 mm
          </text>
        </svg>
      )}

      {diagramId === 'tdc_piston_stop' && (
        <svg
          viewBox="0 0 460 190"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={222} y1={10} x2={222} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Cylinder & Piston Stop Bolt */}
          <text x={110} y={16} fill="#FF9B45" fontSize="9.5" fontWeight="600" textAnchor="middle">
            1. Piston Stop di Lubang Busi
          </text>
          {/* Cylinder Walls */}
          <line x1={58} y1={28} x2={58} y2={166} stroke="#64748B" strokeWidth={2.5} />
          <line x1={162} y1={28} x2={162} y2={166} stroke="#64748B" strokeWidth={2.5} />
          <line x1={58} y1={28} x2={162} y2={28} stroke="#64748B" strokeWidth={2.5} />
          {/* Piston Stop Bolt */}
          <rect x={102} y={20} width={16} height={42} fill="#475569" stroke="#F2B84B" strokeWidth={1.4} />
          <rect x={97} y={16} width={26} height={6} fill="#F2B84B" />
          {/* True TDC dashed line */}
          <line x1={62} y1={42} x2={158} y2={42} stroke="#00D9FF" strokeDasharray="3 2" strokeWidth={1.2} />
          <text x={166} y={45} fill="#00D9FF" fontSize="8">
            TDC
          </text>
          {/* Piston */}
          <rect x={63} y={62} width={94} height={52} rx={2} fill="#1E293B" stroke="#CBD5E1" strokeWidth={1.6} />
          <circle cx={110} cy={92} r={7} fill="#0F172A" stroke="#94A3B8" strokeWidth={1.2} />
          <line x1={110} y1={99} x2={110} y2={164} stroke="#94A3B8" strokeWidth={5} />
          <text x={110} y={178} fill="#F2B84B" fontSize="8.5" textAnchor="middle">
            Mentok stop (CW = Deg_1, CCW = Deg_2)
          </text>

          {/* RIGHT: Bisection Wheel */}
          <text x={340} y={15} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            2. Biseksi True TDC = (Deg_1 + Deg_2)/2
          </text>
          <circle cx={340} cy={106} r={50} fill="#0B1118" stroke="#475569" strokeWidth={1.5} />
          {/* Deg_1 (-30 deg) & Deg_2 (+30 deg) stop marks */}
          <line x1={340} y1={106} x2={315} y2={62} stroke="#FF9B45" strokeWidth={2} />
          <line x1={340} y1={106} x2={365} y2={62} stroke="#FF9B45" strokeWidth={2} />
          {/* Midpoint True TDC line */}
          <line x1={340} y1={106} x2={340} y2={48} stroke="#28C78A" strokeWidth={2.4} />
          <polygon points="340,44 336,53 344,53" fill="#28C78A" />
          <text x={306} y={64} fill="#FF9B45" fontSize="8.5" textAnchor="end">
            Deg_1 (CW)
          </text>
          <text x={374} y={64} fill="#FF9B45" fontSize="8.5">
            Deg_2 (CCW)
          </text>
          <text x={340} y={37} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            True TDC (0 deg)
          </text>
          <text x={340} y={178} fill="#CBD5E1" fontSize="8.5" textAnchor="middle">
            Contoh: (+28 + (-32)) / 2 = -2 deg -&gt; Geser nol busur!
          </text>
        </svg>
      )}

      {diagramId === 'rocker_ratio_geometry' && (
        <svg
          viewBox="0 0 460 190"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <text x={230} y={16} fill="#00D9FF" fontSize="9.5" fontWeight="600" textAnchor="middle">
            Rasio Pelatuk (Ratio = L_v / L_c) &amp; Ukur Valve Lash dengan Feeler Gauge
          </text>
          {/* Cam lobe at bottom-left */}
          <path
            d={buildAccurateCamLobePath(105, 134, 22, 14, 1.05)}
            fill="rgba(56, 189, 248, 0.18)"
            stroke="#38BDF8"
            strokeWidth={1.6}
          />
          <circle cx={105} cy={134} r={7} fill="#0F172A" stroke="#64748B" />
          {/* Roller on rocker left tip */}
          <circle cx={105} cy={88} r={10} fill="#1E293B" stroke="#00D9FF" strokeWidth={1.6} />

          {/* Rocker Arm Body spanning x=98..356 around Pivot at x=220 */}
          <path
            d="M 96 80 L 210 66 Q 220 64 230 66 L 358 76 L 358 92 L 228 88 Q 220 88 212 88 L 96 96 Z"
            fill="#1E293B"
            stroke="#CBD5E1"
            strokeWidth={1.6}
          />
          {/* Pivot Shaft */}
          <circle cx={220} cy={78} r={11} fill="#0F172A" stroke="#F2B84B" strokeWidth={2} />
          <text x={220} y={56} fill="#F2B84B" fontSize="8.5" fontWeight="600" textAnchor="middle">
            As Pivot
          </text>

          {/* Adjuster screw + Valve Lash + Feeler Gauge */}
          <rect x={346} y={66} width={8} height={28} fill="#64748B" stroke="#CBD5E1" />
          <rect x={312} y={96} width={48} height={4} fill="#28C78A" />
          <text x={364} y={100} fill="#28C78A" fontSize="8.5" fontWeight="600">
            Fuler (Lash)
          </text>
          {/* Valve Stem + Spring */}
          <rect x={345} y={102} width={10} height={60} fill="#475569" stroke="#CBD5E1" strokeWidth={1.2} />
          <path
            d="M 336 112 L 364 116 L 336 122 L 364 128 L 336 134 L 364 140 L 336 146"
            fill="none"
            stroke="#94A3B8"
            strokeWidth={1.6}
          />

          {/* Dimension arrows L_c & L_v */}
          <line x1={105} y1={38} x2={218} y2={38} stroke="#38BDF8" strokeWidth={1.5} />
          <line x1={222} y1={38} x2={350} y2={38} stroke="#FB923C" strokeWidth={1.5} />
          <text x={161} y={33} fill="#38BDF8" fontSize="9" fontWeight="600" textAnchor="middle">
            L_cam
          </text>
          <text x={286} y={33} fill="#FB923C" fontSize="9" fontWeight="600" textAnchor="middle">
            L_klep
          </text>

          <text x={230} y={178} fill="#CBD5E1" fontSize="9" fontWeight="600" textAnchor="middle">
            Ratio = L_klep / L_cam | Valve Lift = (Cam Lift x Ratio) - Lash
          </text>
        </svg>
      )}

      {diagramId === 'regrind_vs_weldup' && (
        <svg
          viewBox="0 0 460 190"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Papas / Regrind (fits inside OEM dashed contour) */}
          <text x={115} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            1. Bisa Papas Langsung (Tanpa Las)
          </text>
          {/* OEM Baseline outer dashed */}
          <path
            d={buildAccurateCamLobePath(115, 108, 40, 20, 0.92)}
            fill="none"
            stroke="#94A3B8"
            strokeWidth={1.6}
            strokeDasharray="4 3"
          />
          {/* Regrind smaller base circle, high relative lift fitting inside */}
          <path
            d={buildAccurateCamLobePath(115, 108, 31, 27, 1.05)}
            fill="rgba(40, 199, 138, 0.22)"
            stroke="#28C78A"
            strokeWidth={1.8}
          />
          <circle cx={115} cy={108} r={10} fill="#0F172A" stroke="#64748B" />
          {/* Base circle drop annotation at bottom heel */}
          <line x1={155} y1={139} x2={155} y2={148} stroke="#F2B84B" strokeWidth={1.6} />
          <text x={115} y={164} fill="#F2B84B" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Pinggang dipapas turun (Base Drop)
          </text>
          <text x={115} y={178} fill="#94A3B8" fontSize="8" textAnchor="middle">
            Garis putus: Bahan OEM | Hijau: Profil Baru
          </text>

          {/* RIGHT: Weld-Up Required (extends outside OEM contour) */}
          <text x={345} y={16} fill="#EF4444" fontSize="9.5" fontWeight="600" textAnchor="middle">
            2. Wajib Tambah Daging Las / Mentahan
          </text>
          {/* Custom high-lift extends outside OEM */}
          <path
            d={buildAccurateCamLobePath(345, 108, 36, 35, 1.15)}
            fill="rgba(239, 68, 68, 0.22)"
            stroke="#EF4444"
            strokeWidth={1.8}
          />
          {/* OEM inner dashed */}
          <path
            d={buildAccurateCamLobePath(345, 108, 36, 18, 0.92)}
            fill="rgba(148, 163, 184, 0.14)"
            stroke="#94A3B8"
            strokeWidth={1.6}
            strokeDasharray="4 3"
          />
          <circle cx={345} cy={108} r={10} fill="#0F172A" stroke="#64748B" />
          <text x={345} y={164} fill="#FCA5A5" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Merah: Area kurang daging (Wajib Weld-Up)
          </text>
          <text x={345} y={178} fill="#94A3B8" fontSize="8" textAnchor="middle">
            Atau pakai Noken As Mentahan (Billet Blank)
          </text>
        </svg>
      )}

      {diagramId === 'ptv_clay_coilbind' && (
        <svg
          viewBox="0 0 460 190"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: PTV Clay Check */}
          <text x={115} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            1. Cek Clay PTV di Overlap (+/-15 CA)
          </text>
          {/* Piston crown with valve pocket */}
          <path
            d="M 48 148 L 48 118 L 72 118 L 78 124 L 106 124 L 112 118 L 118 118 L 124 124 L 152 124 L 158 118 L 182 118 L 182 148 Z"
            fill="#1E293B"
            stroke="#CBD5E1"
            strokeWidth={1.5}
          />
          {/* Green Plastisin / Clay */}
          <rect x={76} y={114} width={32} height={10} rx={2} fill="#28C78A" opacity={0.85} />
          <rect x={122} y={114} width={32} height={10} rx={2} fill="#28C78A" opacity={0.85} />
          {/* Intake & Exhaust Valves tilted toward pockets */}
          <line x1={76} y1={42} x2={92} y2={106} stroke="#38BDF8" strokeWidth={4} />
          <line x1={72} y1={108} x2={112} y2={104} stroke="#38BDF8" strokeWidth={4} />
          <line x1={154} y1={42} x2={138} y2={106} stroke="#FB923C" strokeWidth={4} />
          <line x1={118} y1={104} x2={158} y2={108} stroke="#FB923C" strokeWidth={4} />
          <text x={60} y={56} fill="#38BDF8" fontSize="8.5" fontWeight="600">
            IN
          </text>
          <text x={162} y={56} fill="#FB923C" fontSize="8.5" fontWeight="600">
            EX
          </text>
          <text x={115} y={166} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Iris plastisin: In &gt;= 1.5 mm | Ex &gt;= 2.0 mm
          </text>
          <text x={115} y={179} fill="#94A3B8" fontSize="8" textAnchor="middle">
            Putar 2x putaran kruk as penuh saat cek
          </text>

          {/* RIGHT: Coil Bind at Peak Lift */}
          <text x={345} y={16} fill="#F2B84B" fontSize="9.5" fontWeight="600" textAnchor="middle">
            2. Cek Coil Bind Saat Peak Lift
          </text>
          {/* Valve guide & lower seat */}
          <rect x={338} y={56} width={14} height={92} fill="#334155" stroke="#94A3B8" />
          <rect x={314} y={142} width={62} height={6} fill="#475569" stroke="#CBD5E1" />
          {/* Upper Retainer */}
          <rect x={312} y={52} width={66} height={8} fill="#64748B" stroke="#CBD5E1" />
          {/* Compressed Coils */}
          <path
            d="M 322 62 L 368 70 L 322 80 L 368 90 L 322 100 L 368 110 L 322 120 L 368 130 L 322 140"
            fill="none"
            stroke="#F2B84B"
            strokeWidth={2.2}
          />
          {/* Feeler gauge inserted between coils */}
          <rect x={364} y={87} width={50} height={5} fill="#28C78A" />
          <text x={416} y={92} fill="#28C78A" fontSize="8.5" fontWeight="600">
            Celah
          </text>
          <text x={345} y={166} fill="#F2B84B" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Sisa jarak antar ulir &gt;= 1.2 mm
          </text>
          <text x={345} y={179} fill="#94A3B8" fontSize="8" textAnchor="middle">
            Pastikan retainer bebas dari seal klep
          </text>
        </svg>
      )}

      {!compact && (
        <div className="text-[10px] text-[#CBD5E1] leading-snug">
          {meta.caption}{' '}
          <span className="font-mono-num text-[#F2B84B]">[Ref: {meta.source}]</span>
        </div>
      )}
    </div>
  );
}
