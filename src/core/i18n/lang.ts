import type { AppLanguage } from '@/core/project/project-persistence';

export type { AppLanguage };

/**
 * Selects between English and Indonesian copy cleanly.
 */
export function pickLang<T>(lang: AppLanguage, en: T, id: T): T {
  return lang === 'id' ? id : en;
}

export function getNavLabels(lang: AppLanguage) {
  return {
    dashboard: {
      label: pickLang(lang, 'Dashboard', 'Dasbor'),
      shortLabel: pickLang(lang, 'Home', 'Beranda'),
    },
    projects: {
      label: pickLang(lang, 'Projects', 'Proyek'),
      shortLabel: pickLang(lang, 'Projects', 'Proyek'),
    },
    design: {
      label: pickLang(lang, 'Design Studio', 'Studio Desain'),
      shortLabel: pickLang(lang, 'Design', 'Desain'),
    },
    piston_studio: {
      label: pickLang(lang, 'Piston Engines', 'Mesin Piston'),
      shortLabel: 'Piston',
    },
    camshaft_studio: {
      label: pickLang(lang, 'Camshaft Designer', 'Desainer Camshaft'),
      shortLabel: 'Camshaft',
    },
    motor_studio: {
      label: pickLang(lang, 'Electric Motors', 'Motor Listrik'),
      shortLabel: pickLang(lang, 'Motors', 'Motor'),
    },
    calculator: {
      label: pickLang(lang, 'Engineering Calculator', 'Kalkulator Rekayasa'),
      shortLabel: pickLang(lang, 'Calculator', 'Kalkulator'),
    },
    scientific_library: {
      label: pickLang(lang, 'Scientific Library', 'Pustaka Ilmiah'),
      shortLabel: pickLang(lang, 'Formulas', 'Rumus'),
    },
    components: {
      label: pickLang(lang, 'Components Library', 'Pustaka Komponen'),
      shortLabel: pickLang(lang, 'Components', 'Komponen'),
    },
    simulation: {
      label: pickLang(lang, 'Simulation Center', 'Pusat Simulasi'),
      shortLabel: pickLang(lang, 'Simulation', 'Simulasi'),
    },
    materials: {
      label: pickLang(lang, 'Material Database', 'Basis Data Material'),
      shortLabel: pickLang(lang, 'Materials', 'Material'),
    },
    documentation: {
      label: pickLang(lang, 'Documentation', 'Dokumentasi'),
      shortLabel: pickLang(lang, 'Docs', 'Dokumen'),
    },
    settings: {
      label: pickLang(lang, 'Settings', 'Pengaturan'),
      shortLabel: pickLang(lang, 'Settings', 'Pengaturan'),
    },
  } as const;
}

export function getGroupLabels(lang: AppLanguage) {
  return {
    workspace: pickLang(lang, 'Workspace', 'Ruang Kerja'),
    engineering: pickLang(lang, 'Engineering Core', 'Inti Rekayasa'),
    system: pickLang(lang, 'Platform', 'Sistem'),
  } as const;
}

export function getCoverModeLabels(lang: AppLanguage) {
  return {
    no_cover: {
      full: pickLang(lang, 'Open Core (No Cover)', 'Terbuka (Tanpa Casing)'),
      short: pickLang(lang, 'Open', 'Terbuka'),
    },
    cutaway: {
      full: pickLang(lang, 'Cutaway Casing', 'Casing Cutaway'),
      short: 'Cutaway',
    },
    full_cover: {
      full: pickLang(lang, 'Full Housing', 'Casing Penuh'),
      short: pickLang(lang, 'Full', 'Penuh'),
    },
    bare_engine: {
      full: pickLang(lang, 'Bare Engine Only', 'Mesin Polos Saja'),
      short: pickLang(lang, 'Bare Engine', 'Mesin Saja'),
    },
  } as const;
}

export function getCreateProjectTooltipContent(lang: AppLanguage) {
  return {
    title: pickLang(lang, 'About Create Project', 'Tentang Buat Proyek'),
    items:
      lang === 'id'
        ? [
            'Menyimpan proyek terpisah di IndexedDB browser: parameter Aircraft, Piston ICE, Camshaft, Electric Motor, Micro-Jet, dan Turbofan tidak saling menimpa.',
            'Kategori proyek menentukan studio 3D yang terbuka otomatis (Sepeda Motor ke Camshaft, Otomotif ke Piston ICE, Elektrikal ke Motor, Pesawat/Jet ke Design Studio).',
            'Setiap perubahan parameter tersimpan otomatis ke proyek aktif dan dapat dicatat sebagai Snapshot versi di halaman Projects.',
          ]
        : [
            'Saves isolated projects in browser IndexedDB so Aircraft, Piston ICE, Camshaft, Electric Motor, Micro-Jet, and Turbofan parameters never overwrite one another.',
            'Project category selects the matching 3D studio automatically (Motorcycle to Camshaft, Automotive to Piston ICE, Electrical to Electric Motor, Aircraft/Jet to Design Studio).',
            'Every parameter edit autosaves to the active project and can be captured as a versioned Snapshot in the Projects workspace.',
          ],
    footer: pickLang(
      lang,
      'Tip: use Export JSON in Settings for offline backup between devices.',
      'Tips: gunakan Export JSON di Pengaturan untuk cadangan lokal antar perangkat.',
    ),
  };
}
