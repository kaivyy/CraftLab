import React from 'react';
import { COORDINATE_CONVENTION } from '@/core/engineering/coordinate-system';
import { useLanguage } from '@/core/i18n';
import { ENGINEERING_MODULES } from '@/modules/registry';
import { Panel } from '@/components/ui/CadPrimitives';

export function DocumentationView() {
  const { t } = useLanguage();

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1200px] w-full mx-auto">
      <div className="border-b border-[#292929] pb-3">
        <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
          {t('CRAFTLAB Engineering Documentation', 'Dokumentasi Rekayasa CRAFTLAB')}
        </h1>
        <p className="text-xs text-[#A1A1AA] mt-0.5">
          {t(
            'Platform architecture, coordinate conventions, scientific verification policy, and module extension guidelines.',
            'Arsitektur platform, konvensi koordinat, kebijakan verifikasi ilmiah, dan panduan ekstensi modul.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Panel title={t('Coordinate & Symmetry Convention', 'Konvensi Koordinat & Simetri')}>
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-[#A1A1AA]">{t('Longitudinal Axis (X)', 'Sumbu Longitudinal (X)')}</dt>
              <dd className="font-mono-num text-[#F5F5F5]">{COORDINATE_CONVENTION.xAxis}</dd>
            </div>
            <div>
              <dt className="text-[#A1A1AA]">{t('Vertical Axis (Y)', 'Sumbu Vertikal (Y)')}</dt>
              <dd className="font-mono-num text-[#F5F5F5]">{COORDINATE_CONVENTION.yAxis}</dd>
            </div>
            <div>
              <dt className="text-[#A1A1AA]">{t('Lateral Axis (Z)', 'Sumbu Lateral (Z)')}</dt>
              <dd className="font-mono-num text-[#F5F5F5]">{COORDINATE_CONVENTION.zAxis}</dd>
            </div>
            <div>
              <dt className="text-[#A1A1AA]">{t('Symmetry Reference Plane', 'Bidang Referensi Simetri')}</dt>
              <dd className="font-mono-num text-[#00D9FF]">{COORDINATE_CONVENTION.symmetryPlane}</dd>
            </div>
          </dl>
        </Panel>

        <Panel title={t('Result Provenance & Engineering Integrity', 'Asal-Usul Hasil & Integritas Rekayasa')}>
          <p className="text-xs text-[#D4D4D4] leading-relaxed mb-2">
            {t(
              'Every engineering calculation in CRAFTLAB distinguishes its provenance and never presents estimates as experimentally verified results:',
              'Setiap perhitungan rekayasa di CRAFTLAB membedakan sumber keilmiahannya dan tidak pernah menyajikan estimasi sebagai hasil uji eksperimental terverifikasi:'
            )}
          </p>
          <ul className="list-disc list-inside space-y-1 text-xs text-[#D4D4D4]">
            <li>
              <strong>{t('Theoretical Calculation:', 'Perhitungan Teoritis:')}</strong>{' '}
              {t(
                'Closed-form physics or beam equations under explicit assumptions.',
                'Persamaan fisika analitik atau balok tertutup di bawah asumsi eksplisit.'
              )}
            </li>
            <li>
              <strong>{t('Empirical Estimate:', 'Estimasi Empiris:')}</strong>{' '}
              {t(
                'Correlations or representative material/airframe estimates.',
                'Korelasi atau estimasi material/rangka representatif.'
              )}
            </li>
            <li>
              <strong>{t('Manufacturer Specification:', 'Spesifikasi Pabrikan:')}</strong>{' '}
              {t(
                'Published OEM datasheet ratings and envelopes.',
                'Data peringkat dan batas operasi resmi dari datasheet OEM.'
              )}
            </li>
            <li>
              <strong>{t('Numerical Simulation:', 'Simulasi Numerik:')}</strong>{' '}
              {t(
                'Off-thread Web Worker sweeps or vertex audits.',
                'Sapuan parameter Web Worker terpisah atau audit simpul 3D.'
              )}
            </li>
            <li>
              <strong>{t('Verified Engineering Result:', 'Hasil Rekayasa Terverifikasi:')}</strong>{' '}
              {t(
                'Exact constants, unit conversions, and verified analytical identities.',
                'Konstanta eksak, konversi satuan, dan identitas analitik terverifikasi.'
              )}
            </li>
          </ul>
        </Panel>
      </div>

      <Panel title={t('Safety & Scope Boundaries', 'Batasan Keselamatan & Cakupan')}>
        <ul className="list-disc list-inside space-y-1.5 text-xs text-[#D4D4D4] leading-relaxed">
          <li>
            <strong>{t('Propulsion:', 'Propulsi:')}</strong>{' '}
            {t(
              'Commercial micro-turbojet entries are treated strictly as certified integrated manufacturer subsystems. CRAFTLAB does not generate combustion chamber, injector, ignition, rotor fabrication, or pressurized fuel plumbing instructions.',
              'Entri micro-turbojet komersial diperlakukan sebagai subsistem pabrikan terintegrasi bersertifikat. CRAFTLAB tidak membuat instruksi fabrikasi ruang bakar, injektor, pengapian, rotor, atau saluran bahan bakar bertekanan.'
            )}
          </li>
          <li>
            <strong>{t('Structural Analysis:', 'Analisis Struktur:')}</strong>{' '}
            {t(
              'Built-in wing spar calculations use analytical Euler-Bernoulli cantilever beam approximations and are explicitly separated from finite element analysis (FEA).',
              'Perhitungan spar sayap bawaan memakai aproksimasi balok kantilever Euler-Bernoulli analitik dan dipisahkan secara eksplisit dari analisis elemen hingga (FEA).'
            )}
          </li>
          <li>
            <strong>{t('Weight & Balance:', 'Berat & Keseimbangan:')}</strong>{' '}
            {t(
              'Simplified CG calculation does not independently certify aerodynamic stability. Verify neutral point and physical balance before flight.',
              'Perhitungan CG sederhana tidak secara mandiri menjamin stabilitas aerodinamika. Verifikasi titik netral dan keseimbangan fisik sebelum terbang.'
            )}
          </li>
          <li>
            <strong>{t('Chemistry & Electrical:', 'Kimia & Kelistrikan:')}</strong>{' '}
            {t(
              'Chemistry formulas cover scientific material properties only (no hazardous synthesis or fuel formulation). Electrical design covers low-voltage avionics architecture (no high-current turbine ignition wiring instructions).',
              'Rumus kimia hanya mencakup sifat material ilmiah (tanpa sintesis berbahaya atau formulasi bahan bakar). Desain kelistrikan mencakup arsitektur avionik tegangan rendah.'
            )}
          </li>
        </ul>
      </Panel>

      <Panel title={t('Modular Core Architecture', 'Arsitektur Inti Modular')}>
        <p className="text-xs text-[#D4D4D4] leading-relaxed mb-3">
          {t(
            'CRAFTLAB separates the reusable Engineering Core (Formula Engine, SI Dimensional Analysis, Numerical Methods, Material Database, Component Library, IndexedDB Repository) from project-specific domain modules. Registered modules:',
            'CRAFTLAB memisahkan Engineering Core yang dapat digunakan ulang (Formula Engine, Analisis Dimensi SI, Metode Numerik, Basis Data Material, Pustaka Komponen, Repositori IndexedDB) dari modul domain spesifik proyek. Modul terdaftar:'
          )}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {ENGINEERING_MODULES.map((m) => (
            <div key={m.id} className="bg-[#171717] border border-[#292929] p-2.5 rounded-[2px]">
              <div className="font-semibold text-[#F5F5F5]">{m.name}</div>
              <div className="font-mono-num text-caption text-[#00D9FF] mt-0.5">
                moduleId: {m.id} | status: {m.status}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
