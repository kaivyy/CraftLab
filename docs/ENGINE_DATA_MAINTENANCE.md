# CraftLab Engine, Piston & Camshaft Data Maintenance Guide

Panduan resmi untuk menambah, memperbarui, dan memverifikasi database mesin motor/mobil Indonesia, target piston, profil camshaft, panduan metrologi, dan diagram referensi teknis di CraftLab.

---

## 1. Peta File Database & Arsitektur Data

Semua data mesin dan camshaft terorganisir secara modular agar satu kali penambahan data langsung muncul serentak di menu **`Preset OEM / Drag`**, **`Link Target Piston Engine`**, fitur pencarian (`#cam-engine-search`), dan kalkulasi 3D/fisika:

| File | Peran Utama | Catatan Penting |
| :--- | :--- | :--- |
| `src/modules/camshaft/indonesiaEngineCatalog.ts` | Sumber data tunggal (single source of truth) untuk motor & mobil di Indonesia | Mengisi `INDONESIA_TARGET_ENGINE_PROFILES` dan `INDONESIA_CAMSHAFT_PRESETS` secara otomatis |
| `src/modules/camshaft/presets.ts` | Menggabungkan 16 preset racing/OEM kurasi utama + seluruh preset `INDONESIA_CAMSHAFT_PRESETS` | Jangan membuat ID preset duplikat dengan `CURATED_CAMSHAFT_PRESETS` |
| `src/modules/camshaft/camEngineLayout.ts` | Menggabungkan `INDONESIA_TARGET_ENGINE_PROFILES` + `PISTON_ENGINE_PRESETS` non-radial menjadi `CAM_TARGET_ENGINE_PROFILES` | Menangani mapping layout 3D (`single_1` .. `v12`, `boxer_4`, `boxer_6`) dan switching `fuelType` Diesel/Petrol |
| `src/modules/piston-engine/pistonEngine.ts` | Preset utama Piston Engine Studio (16 arsitektur pesawat/mobil/motor) | **DILARANG menggeser jumlah 16 preset** di `PISTON_ENGINE_PRESETS` karena ada uji kontrak khusus (`aircraft-engineering.test.ts`) |
| `src/modules/camshaft/camMetrology.ts` | Data alat ukur ISO/DIN, rumus GUM `U95`, skenario bengkel 1 alat, dan 5 tahap implementasi | Setiap klaim standar wajib merujuk standar sah (ISO 13385-1, ISO 3611, ISO 463, DIN 2275, JCGM 100:2008) |
| `src/components/camshaft/CamshaftReferenceDiagrams.tsx` | 6 diagram referensi vektor CAD SVG (`caliper_lobe_measure`, `dial_degree_wheel`, `tdc_piston_stop`, `rocker_ratio_geometry`, `regrind_vs_weldup`, `ptv_clay_coilbind`) | Setiap modifikasi gambar SVG wajib diaudit visual screenshot desktop & mobile |
| `src/modules/camshaft/camMath.ts` | Model kinematika, Hertz, EHL, Float, DCR, dan kimia BBM termasuk `diesel_cetane51` | Semua perubahan batas fisik/kimia wajib teruji di `camshaft-engineering.test.ts` |

---

## 2. Aturan Anti-Halusinasi & Sumber Data Wajib

Saat menambah atau memperbarui entri mesin di `src/modules/camshaft/indonesiaEngineCatalog.ts`:

1. **Verifikasi 5 Parameter Inti dari Manual Servis / Spesifikasi Resmi Pabrikan** (PT AHM, YIMM, KMI, SIS, Piaggio, TAM, ADM, HPM, MMKSI, SGMW, Hyundai, Mazda, Subaru, Isuzu):
   - **Bore & Stroke (`boreMm`, `strokeMm`)** dalam `mm`.
   - **Kapasitas (`cc`)** terverifikasi oleh rumus: `V_d = (pi / 4) * boreMm^2 * strokeMm * cylinderCount / 1000`.
   - **Rasio Kompresi Statis (`staticCompressionRatio`)**.
   - **Konfigurasi Silinder & Valvetrain** (`single_1`, `inline_2`, `inline_4`, `boxer_4`, dll. serta `sohc` / `dohc` / `ohv`).
   - **Putaran Puncak / Redline (`designRpm`)**.
2. **Jangan Asal Mengisi Tipe Follower & Bahan Bakar**:
   - **Mesin Diesel CI** (contoh `2GD-FTV`, `4N15`, `4JA1`) WAJIB menggunakan `fuelType: 'diesel_cetane51'` agar checker Dynamic CR (DCR) mengevaluasi rasio kompresi diesel `15.5:1 - 18.5:1` secara tepat, bukan batas ketukan bensin (`pump_98`).
   - **Mesin Bensin Kompresi Statis Tinggi Siklus Atkinson/Miller** (contoh Mazda `PE-VPS` CR `13.0:1`, Toyota `2NR-VE`/`3NR-VE` CR `11.5:1`, Subaru `FA24D` CR `12.5:1`) menggunakan profil penutupan intake lebih lambat (late-IVC) sehingga Dynamic CR efektif tetap aman di bawah ambang batas knocking `pump_98`.
   - **Mesin Flat-Tappet (Bucket Langsung)** seperti Satria F150, Ninja 250 I2, 1NZ-FE, 4A91, K15B wajib memakai `zddpPpm >= 1200` agar lolos pemeriksaan batas pelumasan batas tribologi SAE.
3. **Pastikan Batas Aman Geometri Lobe & As**:
   - `baseCircleDiameterMm` harus berada di rentang `[shaftDiameterMm + 4.5, boreMm * 0.65]`.
   - `lobeSpacingMm` harus berada di rentang `[lobeWidthMm + 4.0, boreMm * 0.55]`. Untuk mesin multi-silinder bore kecil (seperti `ZX-25R` `bore 50.0 mm`), gunakan `lobeWidthMm: 8.0` dan `lobeSpacingMm: 14.0`.
   - `springSeatForceN`, `springRateNPerMm`, dan `effectiveValvetrainMassG` harus menghasilkan `predictedValveFloatRpm >= designRpm * 1.1` agar bebas peringatan critical valve float.

---

- **Sinkronisasi Atomik Lintas Parameter (`applyPistonPresetToCamParams`)**: Saat pengguna memilih target di `Link Target Piston Engine` (dan `presetId` bukan `custom_measured`), `applyPistonPresetToCamParams` menyelaraskan seluruh parameter (`engineConfig`, `valvetrainArch`, `boreMm`, `strokeMm`, `staticCompressionRatio`, `LSA/ICL/Duration/Lash`, `followerType`, `rockerArmRatio`, `camLift`, `springSeatForceN`, dan `fuelType` Diesel/Petrol) secara atomik tanpa menyisakan angka bekas mesin sebelumnya.
- **Pencarian Langsung di Dalam Dropdown (`CadDropdown`)**: Kotak pencarian (`searchable`) dan pill filter kategori (`Semua`, `Motor 1-Sil`, `Motor 2-4 Sil`, `Mobil ID`, `Racing/V6-V12`) tertanam langsung di dalam listbox dropdown `Camshaft Workshop Preset` & `Target CraftLab Piston Engine` (`src/components/ui/CadPrimitives.tsx`).

### Contoh Kalibrasi Manual Servis Resmi (FSM Reference Benchmarks)
- **Honda BeAT eSP (K0J / K1A)**: Valve Dia In `24.3 mm` / Ex `19.5 mm`, Cold Lash `0.08 mm` / `0.24 mm`, `47.0 x 63.1 mm`
- **Honda Vario 125 eSP (K60/K2V)**: Valve Dia In `25.5 mm` / Ex `21.0 mm`, Cold Lash `0.10 mm` / `0.24 mm`
- **Honda Vario 160 / PCX 160 (K2S)**: SOHC 4V (`intakeValvesPerCyl: 2`), Valve Dia In `20.5 mm` / Ex `16.5 mm`, Cold Lash `0.10 / 0.24 mm`
- **Yamaha XMAX 250 (B74)**: SOHC 4V (`intakeValvesPerCyl: 2`, `28.0/22.5 mm`), Lobe Height A `37.10 mm` / Base B `30.12 mm` (`6.98 mm` lift), Lash In `0.12 mm`
- **Honda CB150R / CBR150R (K56)**: Lobe Height In `30.62 mm` / Ex `30.12 mm`, Lash In `0.16 mm` / Ex `0.25 mm`
- **Honda CBR250RR SP QS (MC51 / K64)**: Direct-Acting Bucket Lifter (`14731-MY9-751`, `flat_tappet`, ratio `1.0:1`), `62.0 x 41.4 mm`, CR `12.5:1`
- **Kawasaki Ninja ZX-25R**: I4 DOHC 16V Finger Follower (`finger_follower`), `50.0 x 31.8 mm`, `16,500-17,000 RPM`
- **Yamaha NMAX 155 VVA**: SOHC 4V (`intakeValvesPerCyl: 2`, `20.5/17.5 mm`), High-cam Lobe Height `~32.8 mm`, Lash In `0.12 mm` / Ex `0.23 mm`
- **Toyota 1NZ-FE**: Direct Bucket (`flat_tappet`), `IVO -7..33 BTDC / IVC 52..12 ABDC` (`225 CA`), `EVO 42 BBDC / EVC 2 ATDC` (`224 CA`), Lash `0.20 mm`
- **Mitsubishi 4N15 Diesel**: Screw-Adjust Rocker Arm (`rocker_arm`, Lash `0.10/0.15 mm`), `fuelType: 'diesel_cetane51'`, CR `15.5:1`
- **Toyota 2GD-FTV / Isuzu 4JA1**: `fuelType: 'diesel_cetane51'`, CR `15.6:1 - 18.4:1`

### Matriks Provenansi Data (Data Pabrikan vs Baseline Bengkel)
| Kelompok Parameter | Sumber Resmi | Status untuk Mekanik |
| :--- | :--- | :--- |
| Bore, Stroke, Kapasitas CC, Rasio Kompresi Statis | Manual Servis Pabrikan (PT AHM, YIMM, KMI, SIS, TAM, HPM, MMKSI, dll.) | Data asli siap pakai (`intakeValvesPerCyl` 1 untuk 2V, 2 untuk 3V/4V) |
| Arsitektur Valvetrain, Mekanisme Follower, Diameter Klep, Celah Klep (Lash), Redline & BBM | Manual Servis / Katalog Suku Cadang Resmi (`flat_tappet`, `finger_follower`, `rocker_arm`) | Diverifikasi per katalog part pabrikan |
| Base Circle Cam OEM, Durasi `@ 1.00 mm`, LSA, Tekanan Per Klep, Panjang ConRod | Tidak semua dipublikasikan pabrik pada manual umum; diisi baseline teknik bengkel/dinamometer terkalibrasi | Mekanik WAJIB mengukur cam fisik aktual di tab **Ukur Sendiri (Custom)** memakai jangka sorong/mikrometer/dial gauge sebelum papas atau las |

## 3. Cara Menambah Motor / Mobil Indonesia Baru (Step-by-Step)

Cukup tambahkan objek baru ke array `INDONESIA_ENGINE_SEEDS` di `src/modules/camshaft/indonesiaEngineCatalog.ts`. Contoh template siap pakai:

```ts
{
  id: 'single_160_stylo_example', // Unik, lowercase + underscore (jangan duplikat)
  presetId: 'honda_stylo_160_esp_plus', // Unik
  targetLabel: '1-Cyl 160cc SOHC 4V - Nama Motor/Mobil (Bore x Stroke mm, CR xx:1)',
  presetLabel: 'Nama Lengkap Preset (Kode Mesin)',
  shortLabel: 'Nama Pendek <= 18 chr',
  category: 'motorcycle_single', // 'motorcycle_single' | 'motorcycle_multi' | 'car_indonesia'
  pistonStudioPresetId: 'single_250', // 'single_250' | 'inline_2_650' | 'inline_4_2000' | 'boxer_6_4000'
  applicationClass: 'Deskripsi kelas mesin',
  sourceReference: 'Nama Dokumen Pabrikan / Manual Resmi (cc, bore x stroke, CR)',
  searchKeywords: ['merek', 'model', 'kode_mesin', 'cc'],
  engineConfig: 'single_1',
  valvetrainArch: 'sohc',
  cylinderCount: 1,
  bankAngleDeg: 0,
  boreMm: 60.0,
  strokeMm: 55.5,
  conRodLengthMm: 100.0,
  staticCompressionRatio: 12.0,
  intakeValveDiaMm: 20.0,
  exhaustValveDiaMm: 17.5,
  designRpm: 9200,
  shaftDiameterMm: 18.5,
  shaftCoreBoreMm: 6.5,
  journalDiameterMm: 30.0,
  journalWidthMm: 12.0,
  baseCircleDiameterMm: 27.6,
  intakeCamLiftMm: 6.4,
  exhaustCamLiftMm: 6.1,
  noseRadiusTargetMm: 3.3,
  lobeWidthMm: 10.0,
  lobeSpacingMm: 17.0,
  lsaDegCam: 107,
  iclDegCA: 106,
  intakeDurDegCA: 224,
  exhaustDurDegCA: 222,
  valveLashMm: 0.1,
  rockerArmRatio: 1.12,
  motionLaw: 'polynomial_4567',
  followerType: 'rocker_arm',
  rollerRadiusMm: 8.5,
  tappetFaceDiameterMm: 20.0,
  fingerPivotLengthMm: 23.0,
  effectiveValvetrainMassG: 38,
  springSeatForceN: 210,
  springRateNPerMm: 30,
  springCoilBindClearanceMm: 2.0,
  camMaterialId: 'sae_4140_nitrided',
  oilGrade: '10w40',
  zddpPpm: 950,
  fuelType: 'pump_98',
}
```

### Catatan Khusus Menambah Gambar Diagram atau Tooltip Baru
- Untuk menambah diagram vektor teknis baru, tambahkan ID ke tipe `CamReferenceDiagramId` di `src/modules/camshaft/camMetrology.ts` lalu lengkapi metadata & SVG-nya di `src/components/camshaft/CamshaftReferenceDiagrams.tsx`.
- Gunakan komponen `MetrologyTooltipButton` di `src/components/camshaft/CamshaftMeasurementTools.tsx` (isi prop `title`, `summary`, `recommendedTool`, `howToUse`, `implementationSteps`, `fallbackSingleTool`, `sourceCitation`, dan `diagramId`).

---

## 4. Aturan Kualitas Kode & UI CraftLab

Sebelum melakukan commit, pastikan seluruh aturan proyek berikut terpenuhi:
1. **Dilarang memakai karakter em-dash** di `src/`, `index.html`, dan `docs/` (gunakan tanda hubung `-`, titik dua `:`, atau koma).
2. **Dilarang memakai emoji** pada antarmuka UI maupun komentar kode (gunakan ikon `lucide-react`).
3. **Dilarang memakai `<boxGeometry>`** pada model 3D `PistonEngineModel.tsx` dan `CamshaftAssemblyModel.tsx`.
4. **Seluruh preset camshaft wajib memiliki `criticalCount === 0`** saat diuji oleh `evaluateCamshaftHealth` di `src/tests/camshaft-engineering.test.ts`.
5. **Layout mobile `390px` wajib memiliki nol horizontal overflow** (`document.documentElement.scrollWidth <= window.innerWidth`).

---

## 5. Checklist Perintah Verifikasi Sebelum Rilis

Jalankan rangkaian perintah berikut secara berurutan di root proyek (`/root/craftlab`):

```bash
cd /root/craftlab && \
  npm run typecheck && \
  npm run build && \
  npm test && \
  ! grep -rn $'\xe2\x80\x94' src/ index.html docs/ENGINE_DATA_MAINTENANCE.md && \
  ! grep -rn 'boxGeometry' src/three/geometry/PistonEngineModel.tsx src/three/geometry/CamshaftAssemblyModel.tsx && \
  npx playwright test
```

Setelah kode berubah, perbarui juga indeks knowledge graph lokal:

```bash
cd /root && timeout 25 graphify update /root/craftlab
```
