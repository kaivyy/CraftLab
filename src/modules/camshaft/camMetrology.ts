import type { CamshaftDesignParams, CustomSplineControlPoint } from './types';

export type MeasurementToolKitId =
  | 'caliper_vernier_005'
  | 'caliper_digital_001'
  | 'micrometer_iso3611'
  | 'dial_degree_wheel';

export type WorkshopMeasurementMode = 'caliper_only' | 'dial_degree_wheel' | 'multipoint_dial';

export interface MetrologyInstrumentSpec {
  id: string;
  name: string;
  tierLabel: string;
  standardRef: string;
  resolutionMm: number;
  mpeMm: number;
  accuracySummary: string;
  canMeasure: string[];
  limitations: string[];
  howToUse: string[];
  sourceCitation: string;
}

export interface HomeWorkshopScenario {
  id: string;
  title: string;
  toolsAvailable: string;
  capableOutputs: string[];
  notPossibleDirect: string[];
  workflowSteps: string[];
  workaroundTip: string;
  accuracyNote: string;
  sourceCitation: string;
}

export interface MetrologyReferenceItem {
  id: string;
  code: string;
  title: string;
  scope: string;
}

export interface GUMUncertaintyResult {
  toolId: MeasurementToolKitId;
  toolName: string;
  standardRef: string;
  uSpecMm: number;
  uResolutionMm: number;
  uParallaxMm: number;
  uCombinedSingleMm: number;
  uCombinedLiftMm: number;
  expandedU95LiftMm: number;
  angularUncertaintyDegCA: string;
  suitableForOemWearLimit: boolean;
  verdict: string;
}

export type CamReferenceDiagramId =
  | 'caliper_lobe_measure'
  | 'dial_degree_wheel'
  | 'tdc_piston_stop'
  | 'rocker_ratio_geometry'
  | 'regrind_vs_weldup'
  | 'ptv_clay_coilbind'
  | 'automotive_poly_nose'
  | 'asymmetric_flank_ratio'
  | 'eccentric_oscillating_follower'
  | 'spring_heights_coilbind'
  | 'quasistatic_float_kinematics'
  | 'piston_cam_live_link';

export interface WorkshopImplementationPhase {
  id: string;
  phaseNumber: number;
  title: string;
  subtitle: string;
  diagramId: CamReferenceDiagramId;
  toolsRequired: string;
  steps: string[];
  safetyGate: string;
  sourceCitation: string;
}

export const WORKSHOP_IMPLEMENTATION_PHASES: WorkshopImplementationPhase[] = [
  {
    id: 'phase_measure_physical',
    phaseNumber: 1,
    title: 'Ukur Camshaft Fisik & Spec Mesin (Bore / Stroke / Head)',
    subtitle: 'Ambil dimensi dasar D_base, H_in, H_ex, lebar lobe W, dan rasio pelatuk',
    diagramId: 'caliper_lobe_measure',
    toolsRequired:
      'Jangka Sorong Digital/Vernier (ISO 13385-1) atau Mikrometer Luar (ISO 3611) + Dial/Busur jika ada.',
    steps: [
      'Bersihkan seluruh noken as dan rahang alat ukur dari sisa oli serta serbuk logam, lalu cek angka nol (0.00 mm).',
      'Ukur diameter pinggang / Base Circle (D_base) tepat 90 derajat dari puncak hidung di 3 titik sejajar, ambil nilai rata-rata.',
      'Ukur tinggi total bubungan Intake (H_in) dan Exhaust (H_ex) tegak lurus dari punggung base circle ke puncak nose.',
      'Masukkan hasil ukur di tab Ukur Sendiri (Custom) atau sesuaikan Bore/Stroke/CR/Diameter Klep pada Spec Mesin Target.',
    ],
    safetyGate:
      'Jika D_base berbeda lebih dari 0.10 mm di 2 arah silang, cam pernah dipapas tidak konsentris dan wajib diratakan ulang sebelum copy.',
    sourceCitation: 'ISO 13385-1:2019, ISO 3611:2023 & Honda K1A/K2S/MC51 Service Manuals',
  },
  {
    id: 'phase_regrind_weldup',
    phaseNumber: 2,
    title: 'Analisa Papas (Base Circle Drop) vs Tambah Daging (Weld-Up)',
    subtitle: 'Tentukan apakah profil custom muat di bahan OEM atau wajib las/mentahan',
    diagramId: 'regrind_vs_weldup',
    toolsRequired:
      'Tab grafik Per-Shaft & Mechanic Blueprint di CraftLab + Jangka Sorong / Mikrometer.',
    steps: [
      'Buka tab grafik Per-Shaft & Mechanic Blueprint untuk membandingkan overlay profil OEM Baseline vs profil Custom.',
      'Cek status Papas vs Las: jika masih muat tanpa las, catat nilai Base Circle Drop (penurunan diameter pinggang dalam mm).',
      'Jika muncul peringatan Max Weld-Up Needed > 0 mm, tambah daging las TIG/hardfacing di sisi nose & flank atau gunakan noken mentahan (blank billet).',
      'Pastikan indikator Undercut dan Pressure Angle (< 30 deg) tetap hijau sebelum mulai menggerinda bahan.',
    ],
    safetyGate:
      'Jangan menurunkan base circle sampai mendekati diameter as atau journal bearing; sisakan tebal dinding pinggang yang cukup.',
    sourceCitation: 'Norton Cam Design Handbook Ch. 8 Curvature & Undercut Envelope',
  },
  {
    id: 'phase_grind_dial_table',
    phaseNumber: 3,
    title: 'Eksekusi Gerinda / Copy-Cam & Cek Tabel Dial per Derajat',
    subtitle: 'Transfer profil Digital (DXF / CSV / Tabel Dial) ke noken as fisik',
    diagramId: 'dial_degree_wheel',
    toolsRequired:
      'File DXF (master mal copy-cam 1:1) atau CSV/Tabel Dial + Gerinda/Copy-Cam/CNC + Dial Gauge 0.01 mm.',
    steps: [
      'Turunkan pinggang (base circle) dulu secara konsentris sesuai Base Circle Drop, lalu rapikan tinggi puncak ke H_target = D_base_baru + Cam Lift.',
      'Untuk bengkel CNC/master copy-cam: ekspor DXF 1:1 (cetak mal pelat baja) atau CSV koordinat per derajat cam.',
      'Pasang cam di jig V-block + busur derajat, nol-kan Dial Gauge pada base circle dengan posisi plunger tepat 0 deg segaris (nol cosine error).',
      'Bandingkan pembacaan dial tiap 10 degCam dengan tabel Blueprint CraftLab: flank terlalu gemuk dipapas tipis merata, selesai poles halus 1000-2000 grit.',
    ],
    safetyGate:
      'Permukaan flank yang kasar atau berundak memicu Hertz Contact Stress tinggi dan pitting cepat pada tappet/roller.',
    sourceCitation: 'ISO 463:2006 Plunger Dial, Shigley Hertzian Line Contact & SAE Tribology',
  },
  {
    id: 'phase_tdc_degreeing',
    phaseNumber: 4,
    title: 'Pasang di Head, Cari True TDC Piston Stop & Dial Timing (ICL)',
    subtitle: 'Selaraskan posisi gigi sentrik & ukur bukaan aktual lewat rocker ratio',
    diagramId: 'tdc_piston_stop',
    toolsRequired:
      'Piston Stop (baut/busi modifikasi) + Busur Derajat >= 180 mm + Dial Gauge (atau Fuler DIN 2275 1.00 mm) + Gigi Sentrik Geser.',
    steps: [
      'Pasang Piston Stop di lubang busi, putar kruk as searah jarum jam hingga mentok (catat Deg_1), lalu balik arah (catat Deg_2).',
      'Hitung True TDC = (Deg_1 + Deg_2) / 2 lewat kalkulator biseksi di Panduan Alat & Ukur lalu setel jarum penunjuk tepat di 0 deg.',
      'Dial posisi puncak/centerline Intake (ICL) pada lift 1.00 mm (atau 0.050 in = 1.27 mm); bila selisih dari target, geser gigi sentrik (Cam Gear Trim).',
      'Setel Valve Lash dingin sesuai target (periksa dengan Feeler Gauge DIN 2275) sambil memastikan rasio rocker L_v / L_c sesuai desain.',
    ],
    safetyGate:
      'Jangan mengandalkan garis tanda T pada magnet/spul standar pabrik untuk dial cam balap karena sering meleset 2-5 degCA.',
    sourceCitation: 'A. Graham Bell (Four-Stroke Performance Tuning) & DIN 2275 Feeler Standard',
  },
  {
    id: 'phase_ptv_coilbind_breakin',
    phaseNumber: 5,
    title: 'Verifikasi Fisik Wajib: Clay PTV, Coil Bind & Break-In Oli ZDDP',
    subtitle: 'Uji tabrakan piston-klep, jarak ulir per klep penuh & proteksi oli awal',
    diagramId: 'ptv_clay_coilbind',
    toolsRequired:
      'Plastisin/Clay model, Feeler Gauge, Jangka Sorong, Oli Mesin ber-ZDDP sesuai rekomendasi.',
    steps: [
      'Cek Clay PTV (Piston-to-Valve): tempel plastisin ~4 mm di coakan piston, rakit head + setel klep tanpa celah berlebih, putar kruk as 2 putaran penuh.',
      'Bongkar head dan iris plastisin pada area Overlap (-15 s/d +15 degCA sekitar TDC): pastikan sisa jarak Intake >= 1.5 mm dan Exhaust >= 2.0 mm.',
      'Cek Coil Bind & Seal Clearance: tekan klep sampai Peak Lift penuh, selipkan feeler gauge di antara ulir per (sisa minimal >= 1.2 mm) dan cek jarak retainer ke seal.',
      'Saat menghidupkan perdana (terutama cam flat tappet / hasil las), gunakan oli dengan kadar ZDDP >= target rekomendasi dan tahan 2000-3000 RPM selama 15-20 menit break-in.',
    ],
    safetyGate:
      'Kalkulasi DCR, Valve Float, dan Coil Bind di layar adalah model teoretis. Tes fisik Clay PTV dan Coil Bind wajib lulus sebelum mesin digeber.',
    sourceCitation: 'Blair Four-Stroke Simulation (SAE R-186), Heywood Ch. 9 & SAE ZDDP Break-In',
  },
];

export interface WorkshopMeasurementInput {
  toolId: MeasurementToolKitId;
  mode: WorkshopMeasurementMode;
  baseCircleDiameterMm: number;
  totalLobeHeightInMm: number;
  totalLobeHeightExMm: number;
  lobeWidthMm: number;
  shaftDiameterMm: number;
  journalDiameterMm: number;
  useRockerCaliperCalc: boolean;
  rockerValveArmMm: number;
  rockerCamArmMm: number;
  checkingLiftMm: number;
  ivoDegBTDC: number;
  ivcDegABDC: number;
  evoDegBBDC: number;
  evcDegATDC: number;
  rampLift15Mm: number;
  rampLift35Mm: number;
  rampLift55Mm: number;
  rampLift78Mm: number;
}

export interface WorkshopMeasurementResult {
  nextParams: CamshaftDesignParams;
  derived: {
    intakeCamLiftMm: number;
    exhaustCamLiftMm: number;
    rockerRatio: number;
    intakeValveLiftMm: number;
    exhaustValveLiftMm: number;
    intakeDurationDegCA: number;
    exhaustDurationDegCA: number;
    iclDegCA: number;
    eclDegCA: number;
    lsaDegCam: number;
    overlapDegCA: number;
    advanceDegCA: number;
    customSplinePoints: CustomSplineControlPoint[];
  };
  uncertainty: GUMUncertaintyResult;
  warnings: string[];
}

export const MEASUREMENT_INSTRUMENTS: MetrologyInstrumentSpec[] = [
  {
    id: 'caliper_vernier_005',
    name: 'Jangka Sorong Manual (Vernier 0.05 mm)',
    tierLabel: 'Alat Minimum Bengkel Rumahan',
    standardRef: 'ISO 13385-1:2019 (MPE E +/-0.05 mm, Parallax +/-0.02 mm)',
    resolutionMm: 0.05,
    mpeMm: 0.05,
    accuracySummary: 'MPE +/-0.05 mm; Resolusi 0.05 mm; U95 (k=2) untuk H - Base ~ +/-0.097 mm',
    canMeasure: [
      'Diameter pinggang / base circle (D_base) memakai rahang luar sejajar',
      'Tinggi total puncak bubungan (H_in, H_ex) sehingga Cam Lift = H - D_base',
      'Lebar lobe (W), diameter as poros, bearing/journal, dan panjang lengan rocker L_v / L_c',
    ],
    limitations: [
      'Ketidakpastian U95 (~0.097 mm) lebih besar daripada batas keausan limit servis OEM Honda/Suzuki (~0.03 mm)',
      'Tidak bisa membaca kurva kecepatan/jerk ramp per 1 derajat cam secara langsung',
    ],
    howToUse: [
      'Bersihkan oli dan geram pada rahang ukur lalu pastikan skala nonius terbaca tepat 0.00 mm saat rapat.',
      'Ukur D_base tepat di bagian punggung lingkaran dasar (90 deg dari puncak nose), ulangi 3 kali.',
      'Ukur tinggi total H dari punggung base circle ke puncak hidung cam, pastikan rahang tidak miring.',
    ],
    sourceCitation: 'ISO 13385-1:2019 & JCGM 100:2008 GUM Sec. 4.3.7 Type B Rectangular Distribution',
  },
  {
    id: 'caliper_digital_001',
    name: 'Jangka Sorong Digital (0.01 mm)',
    tierLabel: 'Alat Praktis Bengkel Umum',
    standardRef: 'ISO 13385-1:2019 (MPE E +/-0.02 mm, Step 0.01 mm)',
    resolutionMm: 0.01,
    mpeMm: 0.02,
    accuracySummary: 'MPE +/-0.02 mm; Step 0.01 mm; U95 (k=2) untuk H - Base ~ +/-0.034 mm',
    canMeasure: [
      'Base circle (D_base) dan tinggi total bubungan (H_in, H_ex) dengan pembacaan cepat 0.01 mm',
      'Diameter journal, bore lubang poros berlubang (rahang dalam), dan diameter payung klep',
      'Tinggi klep saat terbuka kasar bila dikombinasikan dengan ekor ukur kedalaman (scale shift S)',
    ],
    limitations: [
      'U95 dua titik pengurangan (+/-0.034 mm) masih mendekati toleransi keausan kritis pabrikan (+/-0.03 mm)',
      'Rahang dalam / batang kedalaman memiliki tambahan Scale Shift Error (S) menurut ISO 13385-1',
    ],
    howToUse: [
      'Kalibrasi nol dengan menekan tombol ZERO saat rahang luar dirapatkan perlahan (hindari menekan berlebih).',
      'Ukur diameter base circle 2 arah silang untuk memeriksa apakah cam sudah pernah dipapas tidak konsentris.',
      'Gunakan permukaan rahang datar penuh (bukan ujung pisau tajam) saat menjepit punggung base circle.',
    ],
    sourceCitation: 'ISO 13385-1:2019 Partial Surface Contact Error (E) & Scale Shift Error (S)',
  },
  {
    id: 'micrometer_iso3611',
    name: 'Mikrometer Luar (0-25 / 25-50 mm, ISO 3611)',
    tierLabel: 'Standar Resmi Manual Servis Pabrikan',
    standardRef: 'ISO 3611:2023 Class 2 (E_MPE +/-0.002 mm, V_MPE 0.001 mm)',
    resolutionMm: 0.01,
    mpeMm: 0.002,
    accuracySummary: 'E_MPE +/-0.002 mm (0.001 mm thimble / digital); U95 (k=2) ~ +/-0.009 mm',
    canMeasure: [
      'Pemeriksaan service limit tinggi lobe standar Honda BeAT (32.37 mm) & Satria F150 secara sah',
      'Diameter jurnal bearing cam hingga akurasi +/-0.002 mm dan kebundaran base circle',
      'Diameter batang klep (valve stem O.D. standar ~4.97 mm vs limit 4.90 mm)',
    ],
    limitations: [
      'Hanya mengukur dimensi statis luar; tetap memerlukan dial gauge + busur derajat untuk fase timing',
    ],
    howToUse: [
      'Bersihkan anvil dan spindle dengan kertas bebas serat lalu cek zero pada standar kalibrasi 25 mm.',
      'Putar ratchet stop sebanyak 3 klik konstan pada setiap pengukuran D_base dan H agar gaya jepit seragam.',
      'Catat suhu ruangan bengkel (~20-28 degC) agar ekspansi termal baja (~11.5 ppm/K) tetap terkendali.',
    ],
    sourceCitation: 'ISO 3611:2023 Class 1/2 Specification & Honda K1A / Suzuki FU150SC Service Manuals',
  },
  {
    id: 'dial_degree_wheel',
    name: 'Dial Gauge 0.01 mm + Busur Derajat + Piston Stop',
    tierLabel: 'Standar Bengkel Tuning & Drag Race',
    standardRef: 'ISO 463:2006 (Plunger Dial) + Bell / Blair Cam Degreeing Protocol',
    resolutionMm: 0.01,
    mpeMm: 0.01,
    accuracySummary: 'MPE lokal +/-0.010 mm; Resolusi sudut +/-0.5 degCA dengan busur >= 180 mm',
    canMeasure: [
      'True TDC crankshaft presisi tinggi lewat metode biseksi Piston Stop ((Deg_1 + Deg_2) / 2)',
      'Durasi aktual (@ 1.00 mm / 1.27 mm checking lift), IVO, IVC, EVO, EVC, Overlap, ICL, dan LSA nyata',
      'Pembacaan kurva pengangkatan per 10 derajat cam untuk dimasukkan ke Custom Spline Editor',
    ],
    limitations: [
      'Harus memperhatikan cosine error bila batang plunger dial tidak sejajar 0 deg terhadap sumbu geraknya',
    ],
    howToUse: [
      'Pasang busur derajat (>= 180 mm) kokoh di kruk as + jarum penunjuk kaku dari kawat baja tebal.',
      'Pasang Piston Stop di lubang busi, putar searah jarum jam hingga mentok (Deg_1), lalu balik arah (Deg_2), posisikan jarum 0 di titik tengahnya.',
      'Tempel plunger dial tepat segaris sumbu gerak tappet/klep, nol-kan pada base circle, lalu baca derajat saat jarum mencapai checking lift.',
    ],
    sourceCitation: 'ISO 463:2006 & A. Graham Bell (Four-Stroke Performance Tuning) & G. P. Blair (SAE R-186)',
  },
  {
    id: 'feeler_din2275',
    name: 'Feeler Gauge + Busi Bekas Piston Stop (Pendukung)',
    tierLabel: 'Alat Pembantu Tanpa Dial Gauge',
    standardRef: 'DIN 2275 (Tolerance T1/T2 +/-0.004..0.008 mm) + Busur Kertas DIY >= 180 mm',
    resolutionMm: 0.05,
    mpeMm: 0.008,
    accuracySummary: 'Ketebalan bilah +/-0.008 mm; cocok menentukan pin-point celah klep & checking lift 1.00 mm',
    canMeasure: [
      'Celah klep dingin standar (Honda BeAT 0.14 mm, Vario 160 0.10/0.24 mm, Ninja 250 0.15-0.31 mm)',
      'Titik IVO/IVC/EVO/EVC di rumah tanpa dial gauge menggunakan bilah 1.00 mm sebagai pemicu sentuh klep',
    ],
    limitations: [
      'Tidak sehalus dial gauge untuk memetakan banyak titik kurva lift 4 titik bertingkat',
    ],
    howToUse: [
      'Longgarkan setelan klep sementara ke 1.00 mm pas saat mengukur cam yang sudah terpasang (atau pakai bilah 1.00 mm terjepit ringan di bawah retainer/rocker pada zero lash).',
      'Putar kruk as pelan dalam arah putaran mesin normal hingga bilah 1.00 mm tepat mulai terjepit (IVO/EVO) dan lepas kembali (IVC/EVC).',
    ],
    sourceCitation: 'DIN 2275 Feeler Strip Tolerance Standard & Workshop Pinch-Gauge Degreeing Practice',
  },
];

export const HOME_WORKSHOP_SCENARIOS: HomeWorkshopScenario[] = [
  {
    id: 'single_tool_caliper_only',
    title: 'Kondisi 1: Hanya Punya 1 Alat (Jangka Sorong / Sigmat Saja)',
    toolsAvailable: '1x Jangka Sorong (Manual 0.05 mm atau Digital 0.01 mm)',
    capableOutputs: [
      'Base circle (D_base), tinggi cam lift (H - D_base), lebar lobe (W), diameter as & journal',
      'Estimasi rasio rocker arm (ukur panjang lengan klep L_v dibagi panjang lengan cam L_c dari as rocker)',
      'Perkiraan awal apakah profil modifikasi aman dari undercut dan masuk batas lift klep',
    ],
    notPossibleDirect: [
      'Durasi derajat, LSA, ICL, dan kurva ramp tidak bisa dibaca oleh sigmat saja',
      'Pemeriksaan limit keausan pabrikan 0.03 mm secara hukum metrologi butuh Mikrometer ISO 3611',
    ],
    workflowSteps: [
      '1. Gunakan jangka sorong mengukur D_base (punggung ke sisi berlawanan), H_in (base circle ke puncak intake), H_ex, lebar W, dan diameter as.',
      '2. Pilih mode "Jangka Sorong (H & Base)" di panel Ukur Sendiri, masukkan nilai terukur dalam mm.',
      '3. Jika memakai pelatuk/rocker, centang kalkulasi rasio rocker lalu ukur jarak as-ke-ulir klep (L_v) dan as-ke-roller (L_c).',
      '4. Jika ingin tahu estimasi durasi kasar tanpa beli dial gauge, cetak busur kertas diameter >= 180 mm (keliling 565.5 mm = 1.57 mm per 1 deg) atau beli fuler 15 ribuan.',
    ],
    workaroundTip:
      'Trik bengkel rumahan: ekor ukur kedalaman (depth rod) sigmat digital dapat ditempelkan tegak lurus pada kubah kepala silinder di atas retainer klep sambil memutar magnet untuk membaca kenaikan lift kasar per 20-30 derajat.',
    accuracyNote:
      'Menurut JCGM 100:2008 GUM, sigmat 0.05 mm memiliki U95 = +/-0.097 mm pada Lift = H - D_base (sigmat digital 0.01 mm +/-0.034 mm). Cukup untuk blueprint tuning/papas awal, namun tetap lakukan clay check PTV.',
    sourceCitation: 'ISO 13385-1:2019 & JCGM 100:2008 Sec. 4.3.7',
  },
  {
    id: 'caliper_feeler_spark_stop',
    title: 'Kondisi 2: Bengkel Rumahan Hemat (Sigmat + Fuler + Busi Piston Stop + Busur Print)',
    toolsAvailable: 'Jangka Sorong + Feeler Gauge (DIN 2275) + Busi Bekas Las Baut + Busur Kertas/Akrilik >= 180 mm',
    capableOutputs: [
      'Semua dimensi fisik noken as (Base Circle, Lift In/Ex, Width, Shaft)',
      'True TDC kruk as akurat lewat metode biseksi Piston Stop ((Deg_1 + Deg_2) / 2)',
      'Durasi nyata, IVO, IVC, EVO, EVC, Overlap, ICL, dan LSA pada checking lift 1.00 mm (metode jepit fuler)',
    ],
    notPossibleDirect: [
      'Kurva percepatan & jerk detail tiap 5 derajat belum terpetakan langsung tanpa dial gauge',
    ],
    workflowSteps: [
      '1. Buat Piston Stop murah dari busi bekas yang keramik isolatornya dibuang lalu dilas/di-tap baut M8 ujung tumpul membulat.',
      '2. Temukan True TDC memakai rumus biseksi di kalkulator modal ini: True TDC Offset = (Deg_1 + Deg_2) / 2.',
      '3. Atur celah klep ke 0.00 mm sementara lalu jepit bilah fuler 1.00 mm di atas klep (atau setel longgar 1.00 mm tepat saat menyentuh rocker). Catat IVO, IVC, EVO, EVC di busur derajat.',
      '4. Masukkan hasil IVO..EVC ke mode "Dial + Busur Derajat" di CraftLab untuk menghasilkan timing card & 3D terkalibrasi nyata.',
    ],
    workaroundTip:
      'Selalu putar kruk as SEARAH putaran kerja mesin agar ketegangan rantai keteng (cam chain) selalu di sisi tarik dan bebas backlash.',
    accuracyNote:
      'Fuler DIN 2275 memiliki toleransi ketebalan +/-0.008 mm, memberi resolusi timing +/-1 hingga 2 degCA dengan biaya alat di bawah Rp 100 ribu.',
    sourceCitation: 'DIN 2275 & A. Graham Bell (Four-Stroke Performance Tuning, Ch. 3 Cam Degreeing)',
  },
  {
    id: 'dial_degree_wheel_tuning',
    title: 'Kondisi 3: Bengkel Tuning / Balap (Dial Gauge + Busur Derajat + Sigmat/Mikro)',
    toolsAvailable: 'Dial Gauge 0.01 mm (ISO 463) + Magnetic Stand + Busur >= 180 mm + Piston Stop + Caliper/Micrometer',
    capableOutputs: [
      'Lift puncak nyata di klep dan lobe, plus timing lengkap @ 1.00 mm atau 1.27 mm (0.050 in)',
      '4 titik kontrol kurva angkatan (15 deg, 35 deg, 55 deg, 78 deg dari opening) untuk direkonstruksi menjadi profil Custom Spline identik',
    ],
    notPossibleDirect: [
      'Pengukuran kekasaran permukaan (Ra um) & HRC kekerasan material cam tetap memerlukan lab metalurgi',
    ],
    workflowSteps: [
      '1. Pasang dial gauge sejajar sudut gerak klep/tappet (< 5 deg deviasi guna menghindari cosine error > 0.4%).',
      '2. Catat angka buka/tutup pada checking lift (1.00 mm motor / 1.27 mm mobil) dan puncak lift.',
      '3. Untuk mode "Multi-Titik Dial -> Spline", baca lift pada posisi 15%, 35%, 55%, dan 78% rentang setengah event opening cam agar CraftLab mensintesis kurva percepatan, jerk, dan potensi float/hertznya.',
    ],
    workaroundTip:
      'Jika membaca langsung dari retainer klep (bukan langsung di punggung cam), bagi hasil lift klep dengan rockerArmRatio sebelum dibandingkan dengan lobe cam.',
    accuracyNote:
      'Memenuhi protokol G. P. Blair & COMP Cams untuk verifikasi durasi, LSA, dan pencegahan floating drag race.',
    sourceCitation: 'ISO 463:2006 & G. P. Blair (SAE R-186, Ch. 8) & COMP Cams Cam Degreeing Manual',
  },
  {
    id: 'machine_shop_copycam',
    title: 'Kondisi 4: Bengkel Bubut / Copy-Cam Presisi (Mikrometer ISO 3611 + V-Block + Dial)',
    toolsAvailable: 'Mikrometer Luar ISO 3611 Class 2 + Meja Rata & V-Block + Dial Indicator + Rotary Indexer',
    capableOutputs: [
      'Audit keausan komponen OEM hingga +/-0.009 mm U95 (sah secara standar servis pabrikan)',
      'Verifikasi radial runout & profil copy-cam setiap 10 degCam dan kelayakan papas vs tambah daging (weld-up)',
    ],
    notPossibleDirect: [
      'Uji ketahanan keausan spintron jangka panjang dan EHL oli aktual tetap memerlukan uji dyno/spintron',
    ],
    workflowSteps: [
      '1. Letakkan kedua ujung journal cam di atas V-Block kembar yang rata dan cek kebengkokan runout dengan dial indicator (limit bengkel umumnya < 0.03 mm).',
      '2. Ukur D_base, H_in, dan H_ex dengan mikrometer ber-ratchet 3 klik.',
      '3. Bandingkan hasil di tab "Per-Shaft & Mechanic Blueprint" CraftLab untuk mengetahui pengurangan material papas maksimum dan apakah base circle perlu diturunkan.',
    ],
    workaroundTip:
      'Bila noken as custom melebihi daging OEM (+delta > 0.025 mm), fitur Regrind Blueprint otomatis menghitung rekomendasi penurunan diameter base circle agar bisa tetap dipapas tanpa las tambah daging.',
    accuracyNote:
      'Dengan Mikrometer ISO 3611 Class 2 (E_MPE +/-0.002 mm), U95 dua titik adalah +/-0.009 mm, jauh lebih ketat dari batas servis pabrikan 0.03 mm.',
    sourceCitation: 'ISO 3611:2023 Class 2 & R. L. Norton (Cam Design and Manufacturing Handbook)',
  },
];

export const METROLOGY_SCIENTIFIC_REFERENCES: MetrologyReferenceItem[] = [
  {
    id: 'iso_13385',
    code: 'ISO 13385-1:2019',
    title: 'Geometrical product specifications (GPS) - Dimensional measuring equipment - Part 1: Design and metrological characteristics of callipers',
    scope: 'Menetapkan Maximum Permissible Error (MPE): Partial Surface Contact Error (E) pada rahang luar dan Scale Shift Error (S) pada rahang dalam/kedalaman.',
  },
  {
    id: 'iso_3611',
    code: 'ISO 3611:2023',
    title: 'Geometrical product specifications (GPS) - Dimensional measuring equipment: Micrometers for external measurements',
    scope: 'Sistem Kelas 0-3 (Class 1 E_MPE +/-1.0 um, Class 2 E_MPE +/-2.0 um, V_MPE +/-1.0 um) untuk pengukuran komponen presisi manual servis.',
  },
  {
    id: 'iso_463',
    code: 'ISO 463:2006',
    title: 'Geometrical product specifications (GPS) - Dimensional measuring equipment - Design and metrological characteristics of mechanical dial gauges',
    scope: 'Batasan error rentang penuh, error rentang lokal, histeresis dua arah, dan repeatability plunger dial gauge.',
  },
  {
    id: 'gum_jcgm',
    code: 'JCGM 100:2008 (GUM)',
    title: 'Evaluation of measurement data - Guide to the expression of uncertainty in measurement (BIPM)',
    scope: 'Evaluasi ketidakpastian Tipe B distribusi segiempat (u = a / sqrt(3)), propagasi akar jumlah kuadrat (RSS), dan U95 (k = 2).',
  },
  {
    id: 'din_2275',
    code: 'DIN 2275',
    title: 'Feeler gauges - Leaf thickness tolerances and materials',
    scope: 'Toleransi ketebalan bilah fuler (+/-0.004 hingga +/-0.008 mm) untuk kalibrasi celah klep dan metode checking lift alternatif.',
  },
  {
    id: 'bell_tuning',
    code: 'A. Graham Bell',
    title: 'Four-Stroke Performance Tuning (Haynes / Foulis)',
    scope: 'Protokol Piston-Stop TDC bisection ((Deg_1 + Deg_2) / 2), centerline timing method, backlash loading, dan rocker geometry.',
  },
  {
    id: 'blair_fourstroke',
    code: 'Gordon P. Blair (SAE R-186)',
    title: 'Design and Simulation of Four-Stroke Engines (SAE International, 1999)',
    scope: 'Bab 8 Valvetrain dynamics, prediction of valve separation (float RPM), harmonic spring surge, dan Specific Time-Area (STA).',
  },
  {
    id: 'norton_cam',
    code: 'Robert L. Norton',
    title: 'Cam Design and Manufacturing Handbook (Industrial Press)',
    scope: 'Hukum gerak polinomial 3-4-5 / 4-5-6-7 / Modified Sine SCCA, sintesis kurva konjugat Eq. 8.21-8.35, dan batas sudut tekanan/undercut.',
  },
  {
    id: 'oem_manuals',
    code: 'OEM Factory Manuals',
    title: 'Honda K1A (BeAT), K2S (Vario 160), MC51 (CBR250RR), Suzuki FU150SC (Satria F150), Kawasaki EX250P (Ninja 250)',
    scope: 'Spesifikasi pabrik bore x stroke, rasio kompresi, diameter klep, celah klep dingin, serta standar/limit tinggi lobe.',
  },
  {
    id: 'rothbart_cam',
    code: 'Harold A. Rothbart',
    title: 'Cam Design Handbook (McGraw-Hill, 2004)',
    scope: 'Kinematika follower berosilasi, batas sudut tekan lengan pivot (<= 35 deg nominal), desain kurva rise-return, dan radius kelengkungan ujung nose.',
  },
  {
    id: 'fritsch_carlson',
    code: 'Fritsch & Carlson (1980)',
    title: 'Monotone Piecewise Cubic Interpolation (SIAM J. Numer. Anal. 17(2):238-246)',
    scope: 'Pembatas kemiringan kubik Hermite monotonik periodik untuk mencegah overshoot di sekitar take-up celah klep (lash) dan menjaga kontinuitas turunan pertama.',
  },
  {
    id: 'shigley_springs',
    code: 'Budynas & Nisbett (Shigley Ch. 3 & 10)',
    title: "Shigley's Mechanical Engineering Design (McGraw-Hill)",
    scope: 'Gelombang surge helikal pegas katup (Eq. 10-37), perhitungan tinggi solid coil bind, massa aktif kawat baja, serta tegangan kontak garis Hertz.',
  },
  {
    id: 'heywood_ice',
    code: 'John B. Heywood',
    title: 'Internal Combustion Engine Fundamentals (McGraw-Hill, 1988/2018, Ch. 2 & 6)',
    scope: 'Persamaan kedalaman slider-crank piston-konrod (L > r), rasio kompresi dinamis (DCR) dari penutupan klep hisap (IVC), serta modulasi efisiensi volumetrik (VE).',
  },
  {
    id: 'sae_j604',
    code: 'SAE J604',
    title: 'SAE International Engine Valve Timing Measurement Standard',
    scope: 'Standar pembacaan bukaan/penutupan katup pada tinggi cek 0.1524 mm (0.006 in) & 1.27 mm (0.050 in) serta konvensi siklus 4-langkah 720 degCA.',
  },
];

/**
 * Evaluate Type B measurement uncertainty per JCGM 100:2008 (GUM Section 4.3.7)
 * for Cam Lift L = H_total - D_base measured by the selected workshop tool.
 */
export function computeGUMUncertainty(toolId: MeasurementToolKitId): GUMUncertaintyResult {
  let toolName = 'Jangka Sorong Digital 0.01 mm';
  let standardRef = 'ISO 13385-1:2019';
  let mpe = 0.02;
  let res = 0.01;
  let parallaxBound = 0;
  let angularUncertaintyDegCA = 'Tanpa busur (pakai estimasi atau busur kertas DIY)';

  if (toolId === 'caliper_vernier_005') {
    toolName = 'Jangka Sorong Manual 0.05 mm';
    standardRef = 'ISO 13385-1:2019 (Vernier)';
    mpe = 0.05;
    res = 0.05;
    parallaxBound = 0.02;
  } else if (toolId === 'caliper_digital_001') {
    toolName = 'Jangka Sorong Digital 0.01 mm';
    standardRef = 'ISO 13385-1:2019 (Digital)';
    mpe = 0.02;
    res = 0.01;
    parallaxBound = 0;
  } else if (toolId === 'micrometer_iso3611') {
    toolName = 'Mikrometer Luar ISO 3611 Class 2';
    standardRef = 'ISO 3611:2023 Class 2';
    mpe = 0.002;
    res = 0.005; // thimble interpolation ~0.005 mm
    parallaxBound = 0.002;
  } else if (toolId === 'dial_degree_wheel') {
    toolName = 'Dial Gauge 0.01 mm + Busur Derajat';
    standardRef = 'ISO 463:2006 + Bell Degreeing';
    mpe = 0.01;
    res = 0.01;
    parallaxBound = 0.005;
    angularUncertaintyDegCA = '+/-0.5 degCA (busur >= 180 mm, jarum kaku)';
  }

  // JCGM 100:2008 rectangular distribution Type B: u = a / sqrt(3)
  const uSpecMm = mpe / Math.sqrt(3);
  const uResolutionMm = (res * 0.5) / Math.sqrt(3);
  const uParallaxMm = parallaxBound / Math.sqrt(3);
  const uCombinedSingleMm = Math.sqrt(
    uSpecMm * uSpecMm + uResolutionMm * uResolutionMm + uParallaxMm * uParallaxMm
  );
  // Cam Lift L = H - D_base subtracts two independent readings -> sqrt(2) * u_single
  const uCombinedLiftMm = Math.SQRT2 * uCombinedSingleMm;
  const expandedU95LiftMm = 2 * uCombinedLiftMm;
  const suitableForOemWearLimit = expandedU95LiftMm <= 0.025;

  const verdict = suitableForOemWearLimit
    ? `U95 = +/-${expandedU95LiftMm.toFixed(3)} mm (layak cek limit aus servis OEM <= 0.03 mm)`
    : `U95 = +/-${expandedU95LiftMm.toFixed(3)} mm (layak profil bengkel & desain 3D; cek limit aus kritis pabrikan 0.03 mm tetap disarankan pakai Mikrometer)`;

  return {
    toolId,
    toolName,
    standardRef,
    uSpecMm: Number(uSpecMm.toFixed(4)),
    uResolutionMm: Number(uResolutionMm.toFixed(4)),
    uParallaxMm: Number(uParallaxMm.toFixed(4)),
    uCombinedSingleMm: Number(uCombinedSingleMm.toFixed(4)),
    uCombinedLiftMm: Number(uCombinedLiftMm.toFixed(4)),
    expandedU95LiftMm: Number(expandedU95LiftMm.toFixed(3)),
    angularUncertaintyDegCA,
    suitableForOemWearLimit,
    verdict,
  };
}

/**
 * Compute True TDC bisection midpoint from Clockwise & Counter-Clockwise Piston-Stop degree readings.
 */
export function computeTdcBisection(
  degCw: number,
  degCcw: number
): { tdcMidpointDeg: number; halfStopAngleDeg: number; formulaText: string } {
  const tdcMidpointDeg = Number(((degCw + degCcw) * 0.5).toFixed(2));
  const halfStopAngleDeg = Number((Math.abs(degCw - degCcw) * 0.5).toFixed(2));
  const formulaText = `True TDC Offset = (${degCw} + ${degCcw}) / 2 = ${tdcMidpointDeg} deg | Simetri kiri-kanan = +/-${halfStopAngleDeg} degCA`;
  return { tdcMidpointDeg, halfStopAngleDeg, formulaText };
}

/**
 * Convert physical workshop measurements (caliper/micrometer/dial) into full CraftLab CamshaftDesignParams.
 */
export function solveCustomCamFromMeasurements(
  input: WorkshopMeasurementInput,
  baseParams: CamshaftDesignParams
): WorkshopMeasurementResult {
  const uncertainty = computeGUMUncertainty(input.toolId);
  const warnings: string[] = [];

  const safeBaseDia = Math.max(16, Math.min(54, input.baseCircleDiameterMm));
  const intakeCamLiftMm = Number(
    Math.max(2.0, Math.min(18.0, input.totalLobeHeightInMm - safeBaseDia)).toFixed(3)
  );
  const exhaustCamLiftMm = Number(
    Math.max(2.0, Math.min(18.0, input.totalLobeHeightExMm - safeBaseDia)).toFixed(3)
  );

  if (input.totalLobeHeightInMm <= safeBaseDia + 1.5) {
    warnings.push(
      'Tinggi total H_in terlalu dekat dengan Base Circle; pastikan H_in diukur dari punggung lingkaran dasar ke puncak hidung lobe.'
    );
  }

  let rockerRatio = baseParams.rockerArmRatio;
  if (input.useRockerCaliperCalc && input.rockerCamArmMm > 4 && input.rockerValveArmMm > 4) {
    rockerRatio = Number(
      Math.max(0.85, Math.min(2.2, input.rockerValveArmMm / input.rockerCamArmMm)).toFixed(3)
    );
  }

  let intakeDurationDegCA = baseParams.intakeDurationAtCheckDegCA;
  let exhaustDurationDegCA = baseParams.exhaustDurationAtCheckDegCA;
  let iclDegCA = baseParams.intakeCenterlineDegCA;
  let eclDegCA = baseParams.lobeSeparationAngleDegCam * 2 - baseParams.intakeCenterlineDegCA;
  let lsaDegCam = baseParams.lobeSeparationAngleDegCam;

  if (input.mode === 'dial_degree_wheel' || input.mode === 'multipoint_dial') {
    intakeDurationDegCA = Number(
      Math.max(170, Math.min(340, input.ivoDegBTDC + 180 + input.ivcDegABDC)).toFixed(1)
    );
    exhaustDurationDegCA = Number(
      Math.max(170, Math.min(340, input.evoDegBBDC + 180 + input.evcDegATDC)).toFixed(1)
    );
    iclDegCA = Number(
      Math.max(92, Math.min(126, intakeDurationDegCA * 0.5 - input.ivoDegBTDC)).toFixed(1)
    );
    eclDegCA = Number(
      Math.max(92, Math.min(126, exhaustDurationDegCA * 0.5 - input.evcDegATDC)).toFixed(1)
    );
    lsaDegCam = Number(Math.max(96, Math.min(122, (iclDegCA + eclDegCA) * 0.5)).toFixed(1));
  } else {
    warnings.push(
      'Mode Jangka Sorong Saja: dimensi Base Circle, Lift (H - D_base), Width & Shaft terukur langsung, namun Durasi/LSA tetap memakai nilai estimasi. Gunakan busur kertas >= 180 mm + fuler untuk membaca IVO/IVC/EVO/EVC.'
    );
  }

  if (!uncertainty.suitableForOemWearLimit) {
    warnings.push(
      `Ketidakpastian ${uncertainty.toolName} adalah +/-${uncertainty.expandedU95LiftMm.toFixed(3)} mm (U95); untuk klaim batas aus pabrikan <= 0.03 mm gunakan Mikrometer ISO 3611.`
    );
  }

  // Build monotone custom spline checkpoints if multi-point dial lifts are provided
  let customSplinePoints: CustomSplineControlPoint[] = [...baseParams.customSplinePoints];
  let motionLaw = baseParams.motionLaw;

  if (input.mode === 'multipoint_dial') {
    const rawFracs = [
      input.rampLift15Mm / Math.max(1, intakeCamLiftMm),
      input.rampLift35Mm / Math.max(1, intakeCamLiftMm),
      input.rampLift55Mm / Math.max(1, intakeCamLiftMm),
      input.rampLift78Mm / Math.max(1, intakeCamLiftMm),
    ];
    const anchors = [0.15, 0.35, 0.55, 0.78];
    const monotonic: CustomSplineControlPoint[] = [];
    let prev = 0.01;
    for (let i = 0; i < 4; i++) {
      const upperLimit = 0.99 - (3 - i) * 0.03;
      const val = Number(Math.max(prev + 0.02, Math.min(upperLimit, rawFracs[i])).toFixed(3));
      prev = val;
      monotonic.push({ u: anchors[i], liftFrac: val });
    }
    customSplinePoints = monotonic;
    motionLaw = 'custom_spline';
  }

  const overlapDegCA = Number((intakeDurationDegCA * 0.5 - iclDegCA + (exhaustDurationDegCA * 0.5 - eclDegCA)).toFixed(1));
  const advanceDegCA = Number((lsaDegCam - iclDegCA).toFixed(1));

  const nextParams: CamshaftDesignParams = {
    ...baseParams,
    presetId: 'custom_measured',
    baseCircleDiameterMm: safeBaseDia,
    intakeCamLiftMm,
    exhaustCamLiftMm,
    lobeWidthMm: Math.max(6, Math.min(24, input.lobeWidthMm)),
    shaftDiameterMm: Math.max(12, Math.min(safeBaseDia - 3, input.shaftDiameterMm)),
    journalDiameterMm: Math.max(16, Math.min(60, input.journalDiameterMm)),
    rockerArmRatio: rockerRatio,
    checkingLiftMm:
      input.mode === 'caliper_only'
        ? baseParams.checkingLiftMm
        : Math.max(0.25, Math.min(2.5, input.checkingLiftMm)),
    lobeSeparationAngleDegCam: lsaDegCam,
    intakeCenterlineDegCA: iclDegCA,
    intakeDurationAtCheckDegCA: intakeDurationDegCA,
    exhaustDurationAtCheckDegCA: exhaustDurationDegCA,
    motionLaw,
    customSplinePoints,
  };

  return {
    nextParams,
    derived: {
      intakeCamLiftMm,
      exhaustCamLiftMm,
      rockerRatio,
      intakeValveLiftMm: Number((intakeCamLiftMm * rockerRatio).toFixed(2)),
      exhaustValveLiftMm: Number((exhaustCamLiftMm * rockerRatio).toFixed(2)),
      intakeDurationDegCA,
      exhaustDurationDegCA,
      iclDegCA,
      eclDegCA,
      lsaDegCam,
      overlapDegCA,
      advanceDegCA,
      customSplinePoints,
    },
    uncertainty,
    warnings,
  };
}

/** Pre-populate workshop measurement form fields from active CamshaftDesignParams. */
export function buildInitialMeasurementInput(
  params: CamshaftDesignParams,
  toolId: MeasurementToolKitId = 'caliper_digital_001',
  mode: WorkshopMeasurementMode = 'caliper_only'
): WorkshopMeasurementInput {
  const halfInDur = params.intakeDurationAtCheckDegCA * 0.5;
  const eclDegCA = params.lobeSeparationAngleDegCam * 2 - params.intakeCenterlineDegCA;
  const halfExDur = params.exhaustDurationAtCheckDegCA * 0.5;
  const pts = params.customSplinePoints;
  return {
    toolId,
    mode,
    baseCircleDiameterMm: Number(params.baseCircleDiameterMm.toFixed(2)),
    totalLobeHeightInMm: Number((params.baseCircleDiameterMm + params.intakeCamLiftMm).toFixed(2)),
    totalLobeHeightExMm: Number((params.baseCircleDiameterMm + params.exhaustCamLiftMm).toFixed(2)),
    lobeWidthMm: Number(params.lobeWidthMm.toFixed(1)),
    shaftDiameterMm: Number(params.shaftDiameterMm.toFixed(1)),
    journalDiameterMm: Number(params.journalDiameterMm.toFixed(1)),
    useRockerCaliperCalc:
      params.followerType === 'rocker_arm' || params.followerType === 'finger_follower',
    rockerValveArmMm: Number((22 * params.rockerArmRatio).toFixed(1)),
    rockerCamArmMm: 22.0,
    checkingLiftMm: params.checkingLiftMm,
    ivoDegBTDC: Number((halfInDur - params.intakeCenterlineDegCA).toFixed(1)),
    ivcDegABDC: Number((halfInDur + params.intakeCenterlineDegCA - 180).toFixed(1)),
    evoDegBBDC: Number((halfExDur + eclDegCA - 180).toFixed(1)),
    evcDegATDC: Number((halfExDur - eclDegCA).toFixed(1)),
    rampLift15Mm: Number(((pts[0]?.liftFrac ?? 0.08) * params.intakeCamLiftMm).toFixed(2)),
    rampLift35Mm: Number(((pts[1]?.liftFrac ?? 0.34) * params.intakeCamLiftMm).toFixed(2)),
    rampLift55Mm: Number(((pts[2]?.liftFrac ?? 0.66) * params.intakeCamLiftMm).toFixed(2)),
    rampLift78Mm: Number(((pts[3]?.liftFrac ?? 0.91) * params.intakeCamLiftMm).toFixed(2)),
  };
}
