import React from 'react';
import { pickLang, useLanguage, type AppLanguage } from '@/core/i18n';
import type { CamReferenceDiagramId } from '@/modules/camshaft/camMetrology';

export interface CamDiagramMetaEntry {
  title: string;
  caption: string;
  source: string;
}

export function getCamDiagramMeta(
  lang: AppLanguage = 'en'
): Record<CamReferenceDiagramId, CamDiagramMetaEntry> {
  const p = (en: string, id: string) => pickLang(lang, en, id);
  return {
    caliper_lobe_measure: {
      title: p(
        'How to Measure Base Circle (D_base) & Total Lobe Height (H_total)',
        'Cara Ukur Base Circle (D_base) & Tinggi Total Lobe (H_total)'
      ),
      caption: p(
        'Caliper/micrometer flat jaws clamp 90 deg from the nose for D_base, then vertically from nose to heel for H_total (Cam Lift = H_total - D_base).',
        'Rahang datar jangka sorong/mikrometer menjepit 90 deg dari puncak untuk D_base, lalu tegak lurus puncak ke punggung untuk H_total (Cam Lift = H_total - D_base).'
      ),
      source: 'ISO 13385-1:2019 & ISO 3611:2023',
    },
    dial_degree_wheel: {
      title: p(
        'Dial Indicator (Zero Cosine Error) & Crank Degree Wheel',
        'Dial Indicator (Zero Cosine Error) & Busur Derajat'
      ),
      caption: p(
        'Dial plunger must align 0 deg coaxial to tappet/valve motion to avoid cosine error; zero on the Base Circle and read crank angles at Checking Lift 1.00 mm.',
        'Plunger dial wajib 0 deg segaris sumbu gerak tappet/klep agar tidak terjadi cosine error; nol-kan di Base Circle dan baca derajat di Checking Lift 1.00 mm.'
      ),
      source: 'ISO 463:2006 & Bell Degreeing Protocol',
    },
    tdc_piston_stop: {
      title: p(
        'Finding True TDC with a Piston Stop (Bisection Method)',
        'Mencari True TDC dengan Piston Stop (Metode Biseksi)'
      ),
      caption: p(
        'Rotate crank CW to hit the piston stop (Deg_1) and CCW to hit it (Deg_2); true top dead center sits halfway at (Deg_1 + Deg_2) / 2.',
        'Putar kruk as CW mentok piston stop (Deg_1) dan CCW mentok (Deg_2); titik mati atas sejati berada tepat di tengah (Deg_1 + Deg_2) / 2.'
      ),
      source: 'A. Graham Bell & COMP Cams Degreeing Standard',
    },
    rocker_ratio_geometry: {
      title: p(
        'Rocker Arm Ratio Geometry (L_v / L_c) & Valve Lash Measurement',
        'Geometri Rasio Pelatuk (L_v / L_c) & Celah Klep (Valve Lash)'
      ),
      caption: p(
        'Effective ratio = pivot-to-valve distance (L_v) divided by pivot-to-cam contact (L_c). Check Valve Lash with a Feeler Gauge on the Base Circle.',
        'Rasio efektif = jarak pusat pivot ke klep (L_v) dibagi jarak pivot ke roller/pad cam (L_c). Cek celah Valve Lash memakai Feeler Gauge di Base Circle.'
      ),
      source: 'DIN 2275 & Norton Valvetrain Lever Kinematics',
    },
    regrind_vs_weldup: {
      title: p(
        'Regrind (Base Circle Drop) vs Hardface Weld-Up Comparison',
        'Perbandingan Papas (Regrind / Drop Base) vs Tambah Daging (Weld-Up)'
      ),
      caption: p(
        'If the custom lobe fits inside the OEM envelope, grinding down the base circle suffices. If flank/nose extends outside OEM stock, hardfacing weld-up or a billet blank is required.',
        'Jika profil custom muat di dalam kontur OEM, cukup turunkan pinggang (Base Circle Drop). Jika tonjolan/flank keluar kontur OEM, wajib las hardfacing atau pakai bahan mentahan.'
      ),
      source: 'Norton Cam Design Ch. 8 Regrind Envelope',
    },
    ptv_clay_coilbind: {
      title: p(
        'Mandatory Physical Checks: PTV Clay Clearance & Spring Coil Bind',
        'Cek Wajib Fisik: Clay PTV Clearance & Spring Coil Bind'
      ),
      caption: p(
        'Clay check piston-to-valve around Overlap TDC (In >= 1.5 mm, Ex >= 2.0 mm) and verify remaining spring coil clearance at max lift (>= 1.2 mm before solid bind).',
        'Uji plastisin di sekitar Overlap TDC (In >= 1.5 mm, Ex >= 2.0 mm) dan cek jarak ulir per klep saat bukaan maksimal (>= 1.2 mm sebelum mentok).'
      ),
      source: 'Blair SAE R-186 & Engine Builder Assembly Verification',
    },
    automotive_poly_nose: {
      title: p(
        'Automotive 2-4-5-6-7 Rise-Return Profile & Nose Radius (R_nose)',
        'Profil 2-4-5-6-7 Automotive Rise-Return & Radius Nose (R_nose)'
      ),
      caption: p(
        'Automotive 2-4-5-6-7 retains smooth negative nose deceleration (a_nose = 2*c2 < 0) instead of zero flat dwell, achieving target R_nose without cusps or undercut.',
        'Kurva Automotive 2-4-5-6-7 mempertahankan perlambatan negatif halus di apex (a_nose = 2*c2 < 0) alih-alih nol datar, sehingga target radius ujung nose tercapai tanpa cusp atau undercut.'
      ),
      source: 'Gordon P. Blair SAE R-186 & Harold A. Rothbart Cam Design Handbook',
    },
    asymmetric_flank_ratio: {
      title: p(
        'Asymmetric Cam Profile: Closing / Opening Flank Ratio',
        'Profil Asimetris: Rasio Flank Tutup / Buka'
      ),
      caption: p(
        'Ratio > 1.00x opens the valve rapidly for intake charge velocity while easing the closing flank so the valve lands gently without seat bounce.',
        'Rasio > 1.00x mempercepat bukaan awal untuk aliran udara tinggi sambil melandaikan ramp tutup agar klep mendarat lembut di seating tanpa bounce.'
      ),
      source: 'Blair SAE R-186 & Fritsch-Carlson Monotone Hermite Interpolation (1980)',
    },
    eccentric_oscillating_follower: {
      title: p(
        'Eccentric Roller Follower & Oscillating Finger / Rocker Arm',
        'Follower Roller Eksentrik & Lengan Berosilasi (Finger / Rocker)'
      ),
      caption: p(
        'Offset e shifts pressure angle tan(phi) = (v_th - e)/(Y_0 + s); safe pressure angle limit is <= 30 deg for translating tappets and <= 35 deg for pivoted arms.',
        'Offset e menggeser sudut tekan tan(phi) = (v_th - e)/(Y_0 + s); batas sudut tekan aman <= 30 deg untuk tappet geser lurus dan <= 35 deg untuk lengan berporos pivot.'
      ),
      source: 'Robert L. Norton Cam Design Handbook (2009) Eq. 8.21-8.42 & Rothbart (2004)',
    },
    spring_heights_coilbind: {
      title: p(
        'Valve Spring Height Geometry: Free, Installed, Open & Solid Height',
        'Geometri Tinggi Pegas Katup: Free, Installed, Open & Solid Height'
      ),
      caption: p(
        'H_open = H_installed - Peak Valve Lift, and coil clearance Bind Clr = H_open - H_solid must remain >= 1.5 mm (critical < 1.0 mm) to prevent coil bind.',
        'H_open = H_installed - Peak Valve Lift, dan sisa jarak antar ulir Bind Clr = H_open - H_solid wajib >= 1.5 mm (kritis bila < 1.0 mm) agar per tidak mentok.'
      ),
      source: 'Budynas & Nisbett Shigley Ch. 10 & Engine Builder Spring Assembly Standard',
    },
    quasistatic_float_kinematics: {
      title: p(
        'Quasi-Static Float Force Balance & Full Derivatives (-130..+130 Cam)',
        'Keseimbangan Gaya Quasi-Static Float & Turunan Penuh (-130..+130 Cam)'
      ),
      caption: p(
        'Quasi-static model finds RPM limit from 0.85 * F_spring vs negative inertia m_eq * |a_neg| plus full Velocity/Accel/Jerk plots; dynamic bounce requires Spintron/ODE testing.',
        'Model quasi-static menghitung batas RPM dari 0.85 * F_spring vs gaya inersia negatif m_eq * |a_neg| beserta kurva Velocity/Accel/Jerk penuh; fenomena pantulan dinamis wajib uji Spintron/ODE.'
      ),
      source: 'Blair SAE R-186 Ch. 8, Shigley Spring Surge Eq. 10-37 & SAE Valvetrain Dynamics',
    },
    piston_cam_live_link: {
      title: p(
        'Camshaft <-> Piston ICE Live Sync & Multi-Peak Detection',
        'Sinkronisasi Camshaft <-> Piston ICE & Deteksi Profil Multi-Puncak'
      ),
      caption: p(
        'Duration/lift/LSA/ICL changes live-update 3D valve lift and volumetric efficiency (VE), while peak detection flags twin-peak lobes (MULTI_PEAK_PROFILE) above checking height.',
        'Perubahan durasi/lift/LSA/ICL otomatis memperbarui bukaan klep 3D dan modulasi efisiensi volumetrik (VE), sementara detektor puncak menandai profil dua-puncak (MULTI_PEAK_PROFILE) di atas batas cek.'
      ),
      source: 'SAE J604 Valve Timing Convention & Heywood ICE Fundamentals Ch. 2',
    },
  };
}

export const CAM_DIAGRAM_META: Record<
  CamReferenceDiagramId,
  CamDiagramMetaEntry
> = getCamDiagramMeta('en');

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
  const { language, t } = useLanguage();
  const meta = getCamDiagramMeta(language)[diagramId];

  return (
    <div className="bg-[#080B0F] border border-[#292929] rounded-[3px] p-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-2xs font-semibold text-[#00D9FF] leading-tight">
          {meta.title}
        </span>
        <span className="text-micro font-mono-num text-[#A1A1AA] shrink-0">CAD REF</span>
      </div>

      {diagramId === 'caliper_lobe_measure' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: D_base measurement across 90 deg from nose */}
          <text x={115} y={16} fill="#38BDF8" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('1. Measure Base Circle (D_base)', '1. Ukur Base Circle (D_base)')}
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
            {t('D_base (90 deg from nose, 3 pts)', 'D_base (90 deg dr puncak, 3x titik)')}
          </text>

          {/* RIGHT: H_total measurement from heel to nose */}
          <text x={345} y={16} fill="#FB923C" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Measure Total Height (H_in / H_ex)', '2. Ukur Tinggi Total (H_in / H_ex)')}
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
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={222} y1={10} x2={222} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Degree Wheel */}
          <text x={110} y={16} fill="#00D9FF" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('Degree Wheel (>= 180 mm) on Crank', 'Busur Derajat (>= 180 mm) di Kruk As')}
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
            {t('0 TDC | IVO/IVC (Blue) | EVO/EVC (Orange)', '0 TDC | IVO/IVC (Biru) | EVO/EVC (Oranye)')}
          </text>
          <text x={110} y={60} fill="#F2B84B" fontSize="8.5" textAnchor="middle">
            0 TDC
          </text>
          <text x={110} y={156} fill="#94A3B8" fontSize="8" textAnchor="middle">
            180 BDC
          </text>

          {/* RIGHT: Dial Indicator Alignment */}
          <text x={340} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('Dial Gauge 0 deg Alignment (No Cosine Error)', 'Posisi Dial Gauge 0 deg (Nol Cosine Error)')}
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
            {t('OK (0 deg)', 'BENAR (0 deg)')}
          </text>

          {/* Tilted Dial Gauge (Wrong) */}
          <line x1={356} y1={60} x2={330} y2={102} stroke="#EF4444" strokeWidth={1.6} strokeDasharray="3 2" />
          <circle cx={364} cy={48} r={12} fill="#1F0B0B" stroke="#EF4444" strokeWidth={1.4} strokeDasharray="2 2" />
          <text x={380} y={50} fill="#EF4444" fontSize="8.5" fontWeight="600">
            {t('WRONG (Tilted)', 'SALAH (Miring)')}
          </text>
          <text x={380} y={62} fill="#FCA5A5" fontSize="8">
            Cosine Error!
          </text>
          <text x={340} y={178} fill="#CBD5E1" fontSize="8.5" textAnchor="middle">
            {t('Zero dial on Base Circle, read angle @ 1.00 mm', 'Nol-kan dial di Base Circle, baca sudut @ 1.00 mm')}
          </text>
        </svg>
      )}

      {diagramId === 'tdc_piston_stop' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={222} y1={10} x2={222} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Cylinder & Piston Stop Bolt */}
          <text x={110} y={16} fill="#FF9B45" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('1. Piston Stop in Spark Plug Hole', '1. Piston Stop di Lubang Busi')}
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
            {t('Stop contact (CW = Deg_1, CCW = Deg_2)', 'Mentok stop (CW = Deg_1, CCW = Deg_2)')}
          </text>

          {/* RIGHT: Bisection Wheel */}
          <text x={340} y={15} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. True TDC Bisection = (Deg_1 + Deg_2)/2', '2. Biseksi True TDC = (Deg_1 + Deg_2)/2')}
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
            {t('Example: (+28 + (-32)) / 2 = -2 deg -> Shift zero!', 'Contoh: (+28 + (-32)) / 2 = -2 deg -> Geser nol busur!')}
          </text>
        </svg>
      )}

      {diagramId === 'rocker_ratio_geometry' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <text x={230} y={16} fill="#00D9FF" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('Rocker Ratio (Ratio = L_v / L_c) & Valve Lash Check with Feeler Gauge', 'Rasio Pelatuk (Ratio = L_v / L_c) & Ukur Valve Lash dengan Feeler Gauge')}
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
            {t('Pivot Pin', 'As Pivot')}
          </text>

          {/* Adjuster screw + Valve Lash + Feeler Gauge */}
          <rect x={346} y={66} width={8} height={28} fill="#64748B" stroke="#CBD5E1" />
          <rect x={312} y={96} width={48} height={4} fill="#28C78A" />
          <text x={364} y={100} fill="#28C78A" fontSize="8.5" fontWeight="600">
            {t('Feeler (Lash)', 'Fuler (Lash)')}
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
            {t('L_valve', 'L_klep')}
          </text>

          <text x={230} y={178} fill="#CBD5E1" fontSize="9" fontWeight="600" textAnchor="middle">
            {t(
              'Ratio = L_valve / L_cam | Valve Lift = (Cam Lift x Ratio) - Lash',
              'Ratio = L_klep / L_cam | Valve Lift = (Cam Lift x Ratio) - Lash'
            )}
          </text>
        </svg>
      )}

      {diagramId === 'regrind_vs_weldup' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Papas / Regrind (fits inside OEM dashed contour) */}
          <text x={115} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('1. Direct Regrind (No Weld-Up)', '1. Bisa Papas Langsung (Tanpa Las)')}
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
            {t('Ground down base circle (Base Drop)', 'Pinggang dipapas turun (Base Drop)')}
          </text>
          <text x={115} y={178} fill="#94A3B8" fontSize="8" textAnchor="middle">
            {t('Dashed: OEM Stock | Green: New Profile', 'Garis putus: Bahan OEM | Hijau: Profil Baru')}
          </text>

          {/* RIGHT: Weld-Up Required (extends outside OEM contour) */}
          <text x={345} y={16} fill="#EF4444" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Weld-Up / Billet Blank Required', '2. Wajib Tambah Daging Las / Mentahan')}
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
            {t('Red: Insufficient material (Weld-Up)', 'Merah: Area kurang daging (Wajib Weld-Up)')}
          </text>
          <text x={345} y={178} fill="#94A3B8" fontSize="8" textAnchor="middle">
            {t('Or machine from a Billet Blank', 'Atau pakai Noken As Mentahan (Billet Blank)')}
          </text>
        </svg>
      )}

      {diagramId === 'ptv_clay_coilbind' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: PTV Clay Check */}
          <text x={115} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('1. PTV Clay Check at Overlap (+/-15 CA)', '1. Cek Clay PTV di Overlap (+/-15 CA)')}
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
            {t('Slice clay: In >= 1.5 mm | Ex >= 2.0 mm', 'Iris plastisin: In >= 1.5 mm | Ex >= 2.0 mm')}
          </text>
          <text x={115} y={179} fill="#94A3B8" fontSize="8" textAnchor="middle">
            {t('Rotate crank 2 full turns during check', 'Putar 2x putaran kruk as penuh saat cek')}
          </text>

          {/* RIGHT: Coil Bind at Peak Lift */}
          <text x={345} y={16} fill="#F2B84B" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Check Coil Bind at Peak Lift', '2. Cek Coil Bind Saat Peak Lift')}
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
            {t('Gap', 'Celah')}
          </text>
          <text x={345} y={166} fill="#F2B84B" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('Remaining coil clearance >= 1.2 mm', 'Sisa jarak antar ulir >= 1.2 mm')}
          </text>
          <text x={345} y={179} fill="#94A3B8" fontSize="8" textAnchor="middle">
            {t('Verify retainer clears valve stem seal', 'Pastikan retainer bebas dari seal klep')}
          </text>
        </svg>
      )}

      {diagramId === 'automotive_poly_nose' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: 4-5-6-7 Dwell vs 2-4-5-6-7 Automotive acceleration */}
          <text x={115} y={16} fill="#00D9FF" fontSize="9.5" fontWeight="600" textAnchor="middle">
            1. 4-5-6-7 Dwell vs 2-4-5-6-7 Auto
          </text>
          <line x1={26} y1={144} x2={204} y2={144} stroke="#334155" strokeWidth={1.2} />
          <line x1={115} y1={34} x2={115} y2={150} stroke="#1E293B" strokeDasharray="3 2" />
          {/* 4-5-6-7 Dwell-Rise-Dwell with flat top plateau (y''=0) */}
          <path
            d="M 30 144 C 52 144, 62 46, 96 44 L 134 44 C 168 46, 178 144, 200 144"
            fill="none"
            stroke="#94A3B8"
            strokeWidth={1.6}
            strokeDasharray="4 3"
          />
          {/* Automotive 2-4-5-6-7 Rise-Return smooth parabolic apex */}
          <path
            d="M 30 144 C 58 144, 78 44, 115 44 C 152 44, 172 144, 200 144"
            fill="rgba(0, 217, 255, 0.14)"
            stroke="#00D9FF"
            strokeWidth={2}
          />
          <circle cx={115} cy={44} r={3.5} fill="#00D9FF" />
          <text x={115} y={32} fill="#00D9FF" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Apex: a = 2*c2 &lt; 0
          </text>
          <text x={115} y={163} fill="#CBD5E1" fontSize="8.5" textAnchor="middle">
            {t('Dashed: 4-5-6-7 Flat (a_nose = 0)', 'Putus: 4-5-6-7 Datar (a_nose = 0)')}
          </text>
          <text x={115} y={177} fill="#00D9FF" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('Cyan: Smooth Automotive 2-4-5-6-7', 'Cyan: Automotive 2-4-5-6-7 Halus')}
          </text>

          {/* RIGHT: Nose radius target vs Sharp cusp risk */}
          <text x={345} y={16} fill="#F2B84B" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Target Nose Radius (R_nose)', '2. Radius Nose Target (R_nose)')}
          </text>
          {/* Pinched sharp cusp curve warning */}
          <path
            d="M 278 146 Q 332 108, 345 46 Q 358 108, 412 146"
            fill="none"
            stroke="#F87171"
            strokeWidth={1.5}
            strokeDasharray="3 3"
          />
          {/* Target smooth nose arch */}
          <path
            d="M 274 146 C 282 76, 308 50, 345 50 C 382 50, 408 76, 416 146"
            fill="rgba(242, 184, 75, 0.12)"
            stroke="#28C78A"
            strokeWidth={2}
          />
          {/* Inscribed osculating nose circle R_nose */}
          <circle cx={345} cy={80} r={30} fill="none" stroke="#F2B84B" strokeWidth={1.6} />
          <circle cx={345} cy={80} r={2.5} fill="#F2B84B" />
          <line x1={345} y1={80} x2={367} y2={59} stroke="#F2B84B" strokeWidth={1.6} />
          <text x={371} y={63} fill="#F2B84B" fontSize="9" fontWeight="600">
            R_nose
          </text>
          <text x={345} y={163} fill="#F87171" fontSize="8" textAnchor="middle">
            {t('Red dashed: sharp nose (High Hertz stress)', 'Putus merah: hidung lancip (Hertz tinggi)')}
          </text>
          <text x={345} y={177} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('Tune c2 so apex stays undercut-free', 'Sesuaikan c2 agar ujung bebas undercut')}
          </text>
        </svg>
      )}

      {diagramId === 'asymmetric_flank_ratio' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={230} y1={10} x2={230} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Symmetric vs Asymmetric Lobe Overlay */}
          <text x={115} y={16} fill="#38BDF8" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('1. Symmetric vs Asymmetric Contour', '1. Kontur Simetris vs Asimetris')}
          </text>
          <circle cx={115} cy={112} r={30} fill="none" stroke="#475569" strokeDasharray="2 2" />
          {/* Symmetric reference contour */}
          <path
            d={buildAccurateCamLobePath(115, 112, 30, 28, 1.05)}
            fill="none"
            stroke="#94A3B8"
            strokeWidth={1.4}
            strokeDasharray="4 3"
          />
          {/* Asymmetric lobe: steeper left open, fuller right close */}
          <path
            d="M 85 112 C 85 92, 97 56, 115 54 C 142 54, 152 88, 145 112 A 30 30 0 1 1 85 112 Z"
            fill="rgba(56, 189, 248, 0.16)"
            stroke="#00D9FF"
            strokeWidth={1.8}
          />
          <circle cx={115} cy={112} r={9} fill="#0F172A" stroke="#64748B" strokeWidth={1.2} />
          <text x={72} y={76} fill="#00D9FF" fontSize="8.5" fontWeight="600" textAnchor="end">
            {t('Fast', 'Buka')}
          </text>
          <text x={72} y={87} fill="#00D9FF" fontSize="8" textAnchor="end">
            {t('Open', 'Cepat')}
          </text>
          <text x={156} y={76} fill="#FB923C" fontSize="8.5" fontWeight="600">
            {t('Soft', 'Tutup')}
          </text>
          <text x={156} y={87} fill="#FB923C" fontSize="8">
            {t('Close', 'Landai')}
          </text>
          <text x={115} y={163} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            {t('Dashed: 1.00x Ratio | Cyan: Asymmetric', 'Putus: Rasio 1.00x | Cyan: Asimetris')}
          </text>
          <text x={115} y={177} fill="#FB923C" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('Ratio > 1.00x prevents valve bounce', 'Rasio > 1.00x cegah pantulan klep')}
          </text>

          {/* RIGHT: Asymmetric Valve Lift vs Cam Angle */}
          <text x={345} y={16} fill="#FB923C" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Opening vs Closing Curve (degCam)', '2. Kurva Buka vs Tutup (degCam)')}
          </text>
          <line x1={248} y1={142} x2={440} y2={142} stroke="#475569" strokeWidth={1.2} />
          <line x1={328} y1={34} x2={328} y2={146} stroke="#334155" strokeDasharray="3 2" />
          {/* Steep opening flank */}
          <path
            d="M 268 142 C 292 142, 300 44, 328 44"
            fill="none"
            stroke="#00D9FF"
            strokeWidth={2.2}
          />
          {/* Extended closing flank */}
          <path
            d="M 328 44 C 368 44, 392 142, 430 142"
            fill="none"
            stroke="#FB923C"
            strokeWidth={2.2}
          />
          <circle cx={328} cy={44} r={3} fill="#F5F5F5" />
          <line x1={268} y1={152} x2={326} y2={152} stroke="#00D9FF" strokeWidth={1.5} />
          <line x1={330} y1={152} x2={430} y2={152} stroke="#FB923C" strokeWidth={1.5} />
          <text x={297} y={164} fill="#00D9FF" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Th_open
          </text>
          <text x={380} y={164} fill="#FB923C" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Th_close = Ratio x Th_open
          </text>
          <text x={386} y={96} fill="#28C78A" fontSize="8.5" fontWeight="600">
            Anti-Bounce
          </text>
          <text x={345} y={178} fill="#94A3B8" fontSize="8" textAnchor="middle">
            {t('Lower seating velocity while closing', 'Turunkan kecepatan duduk saat menutup')}
          </text>
        </svg>
      )}

      {diagramId === 'eccentric_oscillating_follower' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={226} y1={10} x2={226} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Eccentric Translating Roller Follower */}
          <text x={113} y={16} fill="#00D9FF" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('1. Eccentric Roller (Offset e)', '1. Roller Eksentrik (Offset e)')}
          </text>
          <line x1={96} y1={28} x2={96} y2={156} stroke="#334155" strokeDasharray="3 2" />
          {/* Prime circle Rp */}
          <circle cx={96} cy={122} r={40} fill="none" stroke="#475569" strokeDasharray="3 2" />
          {/* Cam Lobe */}
          <path
            d={buildAccurateCamLobePath(96, 122, 24, 15, 1.0)}
            fill="rgba(0, 217, 255, 0.16)"
            stroke="#00D9FF"
            strokeWidth={1.6}
          />
          <circle cx={96} cy={122} r={7} fill="#0F172A" stroke="#64748B" />
          {/* Offset Roller centered at x = 96 + 22 = 118, y = 78 */}
          <line x1={118} y1={34} x2={118} y2={78} stroke="#CBD5E1" strokeWidth={4} />
          <circle cx={118} cy={78} r={12} fill="#1E293B" stroke="#F2B84B" strokeWidth={1.8} />
          <circle cx={118} cy={78} r={2.5} fill="#F2B84B" />
          {/* Eccentricity e bracket */}
          <line x1={96} y1={52} x2={118} y2={52} stroke="#28C78A" strokeWidth={1.8} />
          <text x={107} y={46} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            e
          </text>
          {/* Contact normal & pressure angle */}
          <line x1={118} y1={78} x2={140} y2={44} stroke="#FB923C" strokeWidth={1.6} strokeDasharray="3 2" />
          <text x={144} y={50} fill="#FB923C" fontSize="8.5" fontWeight="600">
            phi
          </text>
          <text x={113} y={165} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            tan(phi) = (v_th - e) / (Y_0 + s)
          </text>
          <text x={113} y={178} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('Translating safe limit: <= 30 deg', 'Batas aman Translating: <= 30 deg')}
          </text>

          {/* RIGHT: Oscillating Finger / Rocker Follower */}
          <text x={343} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Oscillating Arm (Finger / Rocker)', '2. Lengan Berosilasi (Finger / Rocker)')}
          </text>
          {/* Pivot circle */}
          <circle cx={412} cy={72} r={10} fill="#0F172A" stroke="#F2B84B" strokeWidth={2} />
          <text x={412} y={56} fill="#F2B84B" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Pivot
          </text>
          {/* Cam Lobe under roller */}
          <path
            d={buildAccurateCamLobePath(306, 126, 22, 16, 1.0)}
            fill="rgba(56, 189, 248, 0.16)"
            stroke="#38BDF8"
            strokeWidth={1.6}
          />
          <circle cx={306} cy={126} r={7} fill="#0F172A" stroke="#64748B" />
          {/* Oscillating arc path */}
          <path d="M 300 100 A 110 110 0 0 1 312 64" fill="none" stroke="#64748B" strokeDasharray="3 2" strokeWidth={1.4} />
          {/* Arm beam */}
          <path
            d="M 300 76 L 414 66 L 414 80 L 302 92 Z"
            fill="#1E293B"
            stroke="#CBD5E1"
            strokeWidth={1.5}
          />
          <circle cx={306} cy={84} r={10} fill="#0F172A" stroke="#00D9FF" strokeWidth={1.8} />
          <line x1={306} y1={84} x2={334} y2={48} stroke="#FB923C" strokeWidth={1.6} strokeDasharray="3 2" />
          <text x={338} y={52} fill="#FB923C" fontSize="8.5" fontWeight="600">
            N_w
          </text>
          <text x={343} y={165} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            {t('Angle between contact normal N_w & swing tangent t_arm', 'Sudut antara normal N_w & arah ayun t_arm')}
          </text>
          <text x={343} y={178} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('Oscillating safe limit: <= 35 deg', 'Batas aman Oscillating: <= 35 deg')}
          </text>
        </svg>
      )}

      {diagramId === 'spring_heights_coilbind' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <text x={230} y={16} fill="#F2B84B" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('Valve Spring Height States: Free -> Installed -> Open -> Solid Bind', 'Keadaan Tinggi Pegas Katup: Free -> Installed -> Open -> Solid Bind')}
          </text>
          {/* Common lower seat pocket line y=150 */}
          <rect x={22} y={150} width={416} height={6} fill="#334155" stroke="#94A3B8" strokeWidth={1} />
          {/* Dashed Free & Installed horizontal guide lines */}
          <line x1={32} y1={38} x2={208} y2={38} stroke="#475569" strokeDasharray="3 2" />
          <line x1={142} y1={62} x2={322} y2={62} stroke="#38BDF8" strokeDasharray="3 2" />

          {/* 1. Free Length (x=64, y=38..150) */}
          <text x={64} y={32} fill="#CBD5E1" fontSize="8.5" fontWeight="600" textAnchor="middle">
            1. Free (H_free)
          </text>
          <path
            d="M 46 40 L 82 54 L 46 68 L 82 82 L 46 96 L 82 110 L 46 124 L 82 138 L 46 149"
            fill="none"
            stroke="#94A3B8"
            strokeWidth={2.1}
          />
          <text x={64} y={172} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            {t('Free length', 'Panjang bebas')}
          </text>

          {/* 2. Installed Height (x=174, y=62..150) */}
          <text x={174} y={53} fill="#38BDF8" fontSize="8.5" fontWeight="600" textAnchor="middle">
            2. Installed
          </text>
          <rect x={148} y={56} width={52} height={6} fill="#475569" stroke="#CBD5E1" strokeWidth={1} />
          <path
            d="M 156 64 L 192 75 L 156 86 L 192 97 L 156 108 L 192 119 L 156 130 L 192 140 L 156 149"
            fill="none"
            stroke="#38BDF8"
            strokeWidth={2.2}
          />
          <text x={122} y={52} fill="#F2B84B" fontSize="7.8" textAnchor="middle">
            Preload
          </text>
          <text x={174} y={172} fill="#38BDF8" fontSize="8" textAnchor="middle">
            {t('H_inst (Closed)', 'H_inst (Tutup)')}
          </text>

          {/* 3. Open Height (x=286, y=96..150) */}
          <text x={286} y={82} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            3. Open (Max Lift)
          </text>
          <rect x={260} y={88} width={52} height={6} fill="#475569" stroke="#CBD5E1" strokeWidth={1} />
          <path
            d="M 268 96 L 304 103 L 268 110 L 304 117 L 268 124 L 304 131 L 268 138 L 304 144 L 268 149"
            fill="none"
            stroke="#28C78A"
            strokeWidth={2.2}
          />
          <line x1={318} y1={62} x2={318} y2={92} stroke="#F2B84B" strokeWidth={1.5} />
          <text x={323} y={79} fill="#F2B84B" fontSize="7.8">
            Lift
          </text>
          <text x={286} y={172} fill="#28C78A" fontSize="8" fontWeight="600" textAnchor="middle">
            Bind Clr &gt;= 1.5 mm
          </text>

          {/* 4. Solid Height (x=396, y=116..150) */}
          <text x={396} y={106} fill="#F87171" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('4. Solid (Bound)', '4. Solid (Mentok)')}
          </text>
          <rect x={370} y={110} width={52} height={6} fill="#7F1D1D" stroke="#FCA5A5" strokeWidth={1} />
          <path
            d="M 378 118 L 414 122 L 378 126 L 414 130 L 378 134 L 414 138 L 378 142 L 414 146 L 378 149"
            fill="none"
            stroke="#F87171"
            strokeWidth={2.6}
          />
          <text x={396} y={172} fill="#FCA5A5" fontSize="8" fontWeight="600" textAnchor="middle">
            {t('Critical < 1.0 mm!', 'Kritis < 1.0 mm!')}
          </text>
          <text x={230} y={185} fill="#94A3B8" fontSize="8" textAnchor="middle">
            H_open = H_installed - Peak Lift | Bind Clr = H_open - H_solid
          </text>
        </svg>
      )}

      {diagramId === 'quasistatic_float_kinematics' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={224} y1={10} x2={224} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Force balance quasi-static float model */}
          <text x={112} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('1. Quasi-Static Float Force Limit', '1. Batas Gaya Quasi-Static Float')}
          </text>
          <rect x={76} y={76} width={72} height={14} rx={2} fill="#1E293B" stroke="#CBD5E1" strokeWidth={1.4} />
          <text x={112} y={86} fill="#F5F5F5" fontSize="8" fontWeight="600" textAnchor="middle">
            {t('Valve + Retainer', 'Klep + Retainer')}
          </text>
          {/* Downward Spring Force 0.85 * F_spring */}
          <line x1={82} y1={34} x2={82} y2={70} stroke="#28C78A" strokeWidth={2.4} />
          <polygon points="82,74 77,64 87,64" fill="#28C78A" />
          <text x={89} y={50} fill="#28C78A" fontSize="8.5" fontWeight="600">
            0.85 * F_spring
          </text>
          <text x={89} y={62} fill="#94A3B8" fontSize="7.5">
            (F_seat + k x Lift)
          </text>
          {/* Upward Inertia Force m_eq * |a_neg| */}
          <line x1={142} y1={134} x2={142} y2={98} stroke="#FB923C" strokeWidth={2.4} />
          <polygon points="142,93 137,103 147,103" fill="#FB923C" />
          <text x={112} y={146} fill="#FB923C" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('F_inertia = m_eq x |a_neg|', 'F_inersia = m_eq x |a_neg|')}
          </text>
          <text x={112} y={163} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            {t('Float when F_inertia >= 0.85 * F_spring', 'Float saat F_inersia >= 0.85 * F_spring')}
          </text>
          <text x={112} y={177} fill="#F2B84B" fontSize="8" fontWeight="600" textAnchor="middle">
            {t('Dynamic bounce needs Spintron / ODE check', 'Bounce dinamis perlu uji Spintron / ODE')}
          </text>

          {/* RIGHT: Full-Resolution -130..+130 degCam Intake vs Exhaust Accel */}
          <text x={342} y={16} fill="#00D9FF" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Full Derivatives (-130..+130 Cam)', '2. Turunan Penuh (-130..+130 Cam)')}
          </text>
          <line x1={242} y1={96} x2={442} y2={96} stroke="#334155" strokeWidth={1.2} />
          <line x1={342} y1={32} x2={342} y2={150} stroke="#1E293B" strokeDasharray="3 2" />
          {/* Acceleration waveform: positive open/close flanks, negative nose dip */}
          <path
            d="M 248 96 C 264 96, 272 42, 290 42 C 308 42, 314 140, 342 140 C 370 140, 376 42, 394 42 C 412 42, 420 96, 436 96"
            fill="none"
            stroke="#00D9FF"
            strokeWidth={2}
          />
          <path
            d="M 252 96 C 268 96, 276 52, 294 52 C 312 52, 318 128, 342 128 C 366 128, 372 52, 390 52 C 408 52, 416 96, 432 96"
            fill="none"
            stroke="#FB923C"
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />
          <circle cx={342} cy={140} r={3} fill="#F2B84B" />
          <text x={342} y={154} fill="#F2B84B" fontSize="8.5" fontWeight="600" textAnchor="middle">
            {t('-a_max (Peak Spring Load)', '-a_max (Puncak Beban Pegas)')}
          </text>
          <text x={342} y={177} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            {t('Full 1 deg resolution | Toggle Intake / Exhaust', 'Resolusi 1 deg penuh | Toggle Intake / Exhaust')}
          </text>
        </svg>
      )}

      {diagramId === 'piston_cam_live_link' && (
        <svg
          viewBox="0 0 460 190"
          data-preserve-dark="true"
          className="w-full h-auto block bg-[#06090D] border border-[#1E293B] rounded-[2px]"
          role="img"
          aria-label={meta.title}
        >
          <line x1={224} y1={10} x2={224} y2={180} stroke="#1E293B" strokeDasharray="3 3" />

          {/* LEFT: Live Link Cam Studio -> Piston ICE */}
          <text x={112} y={16} fill="#28C78A" fontSize="9.5" fontWeight="600" textAnchor="middle">
            1. Live Sync Cam -&gt; Piston ICE
          </text>
          <rect x={22} y={36} width={76} height={38} rx={2} fill="#0F172A" stroke="#00D9FF" strokeWidth={1.5} />
          <text x={60} y={53} fill="#00D9FF" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Cam Studio
          </text>
          <text x={60} y={66} fill="#94A3B8" fontSize="7.5" textAnchor="middle">
            Lift / Dur / Trim
          </text>
          <line x1={100} y1={55} x2={122} y2={55} stroke="#28C78A" strokeWidth={2} />
          <polygon points="126,55 118,51 118,59" fill="#28C78A" />
          <rect x={128} y={36} width={80} height={38} rx={2} fill="#0F172A" stroke="#28C78A" strokeWidth={1.5} />
          <text x={168} y={53} fill="#28C78A" fontSize="8.5" fontWeight="600" textAnchor="middle">
            Piston ICE
          </text>
          <text x={168} y={66} fill="#94A3B8" fontSize="7.5" textAnchor="middle">
            {t('VE & 3D Valves 1:1', 'VE & Klep 3D 1:1')}
          </text>
          {/* Slider-crank cylinder icon */}
          <rect x={82} y={88} width={60} height={48} fill="#0B1118" stroke="#64748B" strokeWidth={1.4} />
          <rect x={88} y={98} width={48} height={18} fill="#1E293B" stroke="#CBD5E1" strokeWidth={1.3} />
          <line x1={112} y1={116} x2={112} y2={148} stroke="#94A3B8" strokeWidth={3.5} />
          <circle cx={112} cy={148} r={6} fill="none" stroke="#F2B84B" strokeWidth={1.5} />
          <text x={112} y={164} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            {t('1:1 stroke (L > r) & synced crank rotation', 'Langkah 1:1 (L > r) & putaran sinkron')}
          </text>
          <text x={112} y={177} fill="#28C78A" fontSize="8" fontWeight="600" textAnchor="middle">
            {t('Click Unlink Cam for standalone mode', 'Klik Unlink Cam untuk mode mandiri')}
          </text>

          {/* RIGHT: Multi-peak saddle warning & closed timing annulus */}
          <text x={342} y={16} fill="#F2B84B" fontSize="9.5" fontWeight="600" textAnchor="middle">
            {t('2. Multi-Peak Detection (Check 720 CA)', '2. Deteksi Multi-Puncak (Cek 720 CA)')}
          </text>
          <line x1={242} y1={134} x2={442} y2={134} stroke="#475569" strokeWidth={1.2} />
          {/* Checking lift threshold line */}
          <line x1={246} y1={112} x2={438} y2={112} stroke="#00D9FF" strokeDasharray="4 2" strokeWidth={1.3} />
          <text x={436} y={108} fill="#00D9FF" fontSize="7.5" textAnchor="end">
            {t('Check Threshold', 'Batas Cek')}
          </text>
          {/* Twin-peak lobe profile */}
          <path
            d="M 254 134 C 272 134, 282 46, 308 46 C 326 46, 330 92, 344 92 C 358 92, 362 52, 380 52 C 406 52, 416 134, 434 134"
            fill="rgba(242, 184, 75, 0.16)"
            stroke="#F2B84B"
            strokeWidth={2}
          />
          <circle cx={308} cy={46} r={3} fill="#F2B84B" />
          <circle cx={380} cy={52} r={3} fill="#F2B84B" />
          <text x={344} y={84} fill="#FCA5A5" fontSize="8" fontWeight="600" textAnchor="middle">
            {t('Valley', 'Lembah')}
          </text>
          <text x={342} y={154} fill="#F2B84B" fontSize="8.5" fontWeight="600" textAnchor="middle">
            MULTI_PEAK_PROFILE Warning
          </text>
          <text x={342} y={177} fill="#CBD5E1" fontSize="8" textAnchor="middle">
            {t('Flags profile with > 1 peak above threshold', 'Tandai profil > 1 puncak di atas threshold')}
          </text>
        </svg>
      )}

      {!compact && (
        <div className="text-2xs text-[#CBD5E1] leading-snug">
          {meta.caption}{' '}
          <span className="font-mono-num text-[#F2B84B]">[Ref: {meta.source}]</span>
        </div>
      )}
    </div>
  );
}
