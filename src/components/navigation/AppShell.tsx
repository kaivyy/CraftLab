import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Box,
  Calculator,
  Cog,
  Compass,
  Cpu,
  Database,
  FileText,
  FolderKanban,
  Home,
  Menu,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Search,
  Settings,
  Sun,
  SunMedium,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore, type AppRoute } from '@/stores/useAppStore';
import { CadDropdown } from '@/components/ui/CadPrimitives';
import { FlagIconGB, FlagIconID } from '@/components/ui/FlagIcons';
import { getGroupLabels, getNavLabels, useLanguage } from '@/core/i18n';

interface NavItem {
  id: AppRoute;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  group: 'workspace' | 'engineering' | 'system';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: Home, group: 'workspace' },
  { id: 'projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban, group: 'workspace' },
  { id: 'design', label: 'Design Studio', shortLabel: 'Design', icon: Compass, group: 'workspace' },
  { id: 'piston_studio', label: 'Piston Engines', shortLabel: 'Piston', icon: Cog, group: 'workspace' },
  { id: 'camshaft_studio', label: 'Camshaft Designer', shortLabel: 'Camshaft', icon: Wrench, group: 'workspace' },
  { id: 'motor_studio', label: 'Electric Motors', shortLabel: 'Motors', icon: Zap, group: 'workspace' },
  { id: 'calculator', label: 'Engineering Calculator', shortLabel: 'Calculator', icon: Calculator, group: 'engineering' },
  { id: 'scientific_library', label: 'Scientific Library', shortLabel: 'Formulas', icon: BookOpen, group: 'engineering' },
  { id: 'components', label: 'Components Library', shortLabel: 'Components', icon: Box, group: 'engineering' },
  { id: 'simulation', label: 'Simulation Center', shortLabel: 'Simulation', icon: Activity, group: 'engineering' },
  { id: 'materials', label: 'Material Database', shortLabel: 'Materials', icon: Database, group: 'engineering' },
  { id: 'documentation', label: 'Documentation', shortLabel: 'Docs', icon: FileText, group: 'system' },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings, group: 'system' },
];

const STUDIO_ROUTES: AppRoute[] = ['design', 'piston_studio', 'camshaft_studio', 'motor_studio'];

const MOBILE_TOOLS_ROUTES: AppRoute[] = [
  'calculator',
  'scientific_library',
  'components',
  'simulation',
  'materials',
  'documentation',
];

const GROUP_LABELS: Record<NavItem['group'], string> = {
  workspace: 'Workspace',
  engineering: 'Engineering Core',
  system: 'Platform',
};

const TEXT_SCALE_PERCENT: Record<'compact' | 'comfortable' | 'large', string> = {
  compact: '100%',
  comfortable: '107%',
  large: '114%',
};

function CraftlabBrandIcon() {
  return (
    <svg
      data-testid="craftlab-brand-favicon"
      viewBox="0 0 32 32"
      className="w-7 h-7 shrink-0"
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="4"
        fill="#111111"
        stroke="#00D9FF"
        strokeWidth="2"
      />
      <path d="M16 6L26 11L16 16L6 11Z" fill="none" stroke="#00D9FF" strokeWidth="2" />
      <path d="M6 16L16 21L26 16" fill="none" stroke="#F5F5F5" strokeWidth="2" />
      <path d="M6 21L16 26L26 21" fill="none" stroke="#8A8A8A" strokeWidth="2" />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { language, setLanguage, t } = useLanguage();
  const {
    activeRoute,
    setRoute,
    mobileToolsOpen,
    setMobileToolsOpen,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    preferences,
    updatePreferences,
    projects,
    activeProjectId,
    selectProject,
  } = useAppStore();

  const [navQuery, setNavQuery] = useState('');
  const [mobileNavQuery, setMobileNavQuery] = useState('');
  const mainScrollRef = useRef<HTMLElement>(null);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);
  const mobileToolsRef = useRef<HTMLDivElement>(null);

  const collapsed = preferences.sidebarCollapsed;
  const activeProject = projects.find((p) => p.id === activeProjectId);
  const isStudioRoute = STUDIO_ROUTES.includes(activeRoute);
  const isToolsRoute = MOBILE_TOOLS_ROUTES.includes(activeRoute);

  const navLabels = useMemo(() => getNavLabels(language), [language]);
  const groupLabels = useMemo(() => getGroupLabels(language), [language]);
  const localizedNavItems = useMemo(
    () =>
      NAV_ITEMS.map((item) => ({
        ...item,
        label: navLabels[item.id].label,
        shortLabel: navLabels[item.id].shortLabel,
      })),
    [navLabels]
  );

  useEffect(() => {
    mobileDrawerRef.current?.toggleAttribute('inert', !mobileSidebarOpen);
    mobileToolsRef.current?.toggleAttribute('inert', !mobileToolsOpen);
  }, [mobileSidebarOpen, mobileToolsOpen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const scale = preferences.uiTextScale ?? 'compact';
    const theme = preferences.uiTheme ?? 'soft_dark';
    const root = document.documentElement;
    root.lang = language;
    root.style.fontSize = TEXT_SCALE_PERCENT[scale] ?? '100%';
    root.dataset.textScale = scale;
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'light' ? 'light' : 'dark';
    return () => {
      root.style.fontSize = '';
      delete root.dataset.textScale;
      delete root.dataset.theme;
      root.style.colorScheme = '';
    };
  }, [language, preferences.uiTextScale, preferences.uiTheme]);

  useEffect(() => {
    if (typeof mainScrollRef.current?.scrollTo === 'function') {
      mainScrollRef.current.scrollTo({ top: 0 });
    }
  }, [activeRoute]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!mobileSidebarOpen && !mobileToolsOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileSidebarOpen, mobileToolsOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileSidebarOpen) setMobileSidebarOpen(false);
        if (mobileToolsOpen) setMobileToolsOpen(false);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
          setMobileSidebarOpen(!mobileSidebarOpen);
        } else {
          updatePreferences({ sidebarCollapsed: !collapsed });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    collapsed,
    mobileSidebarOpen,
    mobileToolsOpen,
    setMobileSidebarOpen,
    setMobileToolsOpen,
    updatePreferences,
  ]);

  const handleSidebarToggle = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileSidebarOpen(!mobileSidebarOpen);
    } else {
      updatePreferences({ sidebarCollapsed: !collapsed });
    }
  };

  const filteredDesktopItems = useMemo(() => {
    const q = navQuery.trim().toLowerCase();
    if (!q || collapsed) return localizedNavItems;
    return localizedNavItems.filter(
      (i) => i.label.toLowerCase().includes(q) || i.shortLabel.toLowerCase().includes(q)
    );
  }, [navQuery, collapsed, localizedNavItems]);

  const filteredMobileItems = useMemo(() => {
    const q = mobileNavQuery.trim().toLowerCase();
    if (!q) return localizedNavItems;
    return localizedNavItems.filter(
      (i) => i.label.toLowerCase().includes(q) || i.shortLabel.toLowerCase().includes(q)
    );
  }, [mobileNavQuery, localizedNavItems]);

  const projectOptions = useMemo(
    () =>
      projects.length === 0
        ? [{ value: '', label: t('No project loaded', 'Belum ada proyek') }]
        : projects.map((p) => ({
            value: p.id,
            label: `${p.name}${p.archived ? t(' [Archived]', ' [Diarsipkan]') : ''}`,
          })),
    [projects, t]
  );

  return (
    <div className="min-h-dvh md:h-dvh md:overflow-hidden flex flex-col bg-[#080808] text-[#F5F5F5]">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[#00D9FF] focus:text-[#080808] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold"
      >
        {t('Skip to main workspace', 'Loncat ke ruang kerja utama')}
      </a>

      {/* Top Engineering Header */}
      <header className="h-11 sm:h-12 shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 sm:px-3 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2 min-w-0">
          {/* Unified Sidebar Toggle (Mobile: Slide-over Drawer | Desktop: Expand/Collapse Rail) */}
          <button
            type="button"
            onClick={handleSidebarToggle}
            aria-label={t('Toggle navigation sidebar', 'Buka/tutup sidebar navigasi')}
            aria-expanded={mobileSidebarOpen || !collapsed}
            title={t('Toggle Sidebar (Ctrl+B)', 'Buka/Tutup Sidebar (Ctrl+B)')}
            className="min-h-[32px] min-w-[32px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-[2px] border border-[#292929] bg-[#141414] text-[#E5E7EB] hover:text-[#00D9FF] hover:border-[#00D9FF]/60 shrink-0 transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-95"
          >
            <Menu className="w-4 h-4 md:hidden" aria-hidden="true" />
            {collapsed ? (
              <PanelLeft className="hidden md:block w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="hidden md:block w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setRoute('dashboard')}
            className="flex items-center gap-2 text-left rounded-[2px] py-1 min-w-0 cursor-pointer"
            aria-label={t('CRAFTLAB Home', 'Beranda CRAFTLAB')}
          >
            <CraftlabBrandIcon />
            <div className="leading-none">
              <span className="block text-xs font-bold tracking-[0.14em] text-[#F5F5F5]">
                CRAFTLAB
              </span>
              <span className="hidden sm:block text-2xs text-[#A1A1AA] mt-0.5">
                {t('Design. Calculate. Engineer.', 'Rancang. Hitung. Rekayasa.')}
              </span>
            </div>
          </button>

          <span className="hidden md:inline-block h-5 w-px bg-[#292929]" aria-hidden="true" />

          {/* Active Project Quick Switcher */}
          <div className="hidden sm:flex items-center gap-1.5 min-w-0">
            <label htmlFor="header-project-select" className="text-xs text-[#A1A1AA] shrink-0">
              {t('Project:', 'Proyek:')}
            </label>
            <CadDropdown
              id="header-project-select"
              ariaLabel={t('Active Project Switcher', 'Pengalih Proyek Aktif')}
              value={activeProjectId ?? ''}
              options={projectOptions}
              onChange={(val) => {
                if (val) selectProject(val);
              }}
              className="w-[210px] md:w-[270px] lg:w-[290px]"
            />
            {activeProject?.isExample && (
              <span className="hidden xl:inline-flex items-center border border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B] px-1.5 py-0.5 text-2xs font-medium rounded-[2px]">
                {t('Example Data', 'Data Contoh')}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-1.5 text-caption font-mono-num text-[#A1A1AA] border border-[#292929] bg-[#111111] px-2 py-1 rounded-[2px]">
            <Cpu className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
            <span>{t('SI Core Active', 'Inti SI Aktif')}</span>
            <span className="text-[#606060]">|</span>
            <span>X:Long Y:Vert Z:Lat</span>
          </div>
          <button
            type="button"
            onClick={() => {
              const nextTheme =
                preferences.uiTheme === 'dark'
                  ? 'soft_dark'
                  : preferences.uiTheme === 'soft_dark'
                    ? 'light'
                    : 'dark';
              updatePreferences({ uiTheme: nextTheme });
            }}
            aria-label={t('Switch color theme', 'Ganti tema warna')}
            title={t(
              `Theme: ${
                preferences.uiTheme === 'soft_dark'
                  ? 'Soft Dark (Low Glare)'
                  : preferences.uiTheme === 'light'
                    ? 'Light Mode'
                    : 'Dark CAD'
              } (click to cycle)`,
              `Tema: ${
                preferences.uiTheme === 'soft_dark'
                  ? 'Gelap Lembut (Anti-Silau)'
                  : preferences.uiTheme === 'light'
                    ? 'Mode Terang'
                    : 'Dark CAD'
              } (klik untuk ganti)`
            )}
            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-[2px] border-0 bg-transparent text-[#D4D4D4] hover:bg-[#171717] hover:text-[#00D9FF] cursor-pointer transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.97]"
          >
            {preferences.uiTheme === 'light' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : preferences.uiTheme === 'soft_dark' ? (
              <SunMedium className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setRoute('settings')}
            aria-label={t('Workspace Preferences', 'Preferensi Ruang Kerja')}
            title={t(
              'Workspace Preferences (Text Scale, Layout & Units)',
              'Preferensi Ruang Kerja (Skala Teks, Tata Letak & Satuan)'
            )}
            className={`hidden lg:inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-[2px] border transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] ${
              activeRoute === 'settings'
                ? 'border-[#00D9FF] bg-[#171717] text-[#00D9FF]'
                : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]/60 hover:text-[#F5F5F5]'
            }`}
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="language-switcher"
            onClick={() => setLanguage(language === 'en' ? 'id' : 'en')}
            aria-label={
              language === 'en'
                ? 'Switch language to Indonesian (currently English)'
                : 'Ganti bahasa ke Inggris (saat ini Bahasa Indonesia)'
            }
            title={
              language === 'en'
                ? 'Language: English (click to switch to Indonesian)'
                : 'Bahasa: Indonesia (klik untuk ubah ke Inggris)'
            }
            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center gap-1.5 px-1.5 rounded-[2px] border-0 bg-transparent text-[#E5E7EB] hover:bg-[#171717] hover:text-[#00D9FF] cursor-pointer transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.97]"
          >
            {language === 'en' ? <FlagIconGB /> : <FlagIconID />}
            <span className="text-[11px] font-semibold tracking-wider uppercase">
              {language === 'en' ? 'EN' : 'ID'}
            </span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 md:overflow-hidden">
        {/* Desktop Collapsible Sidebar (hidden below md) */}
        <aside
          aria-label={t('Primary Engineering Navigation', 'Navigasi Rekayasa Utama')}
          className={`hidden md:flex md:h-full md:min-h-0 md:overflow-hidden flex-col shrink-0 bg-[#0D0D0D] border-r border-[#292929] ${
            !isStudioRoute ? 'transition-[width] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ' : ''
          }${collapsed ? 'w-14' : 'w-56 lg:w-60'}`}
        >
          {!collapsed && (
            <div className="shrink-0 px-2 pt-2.5 pb-1 animate-craftlab-sidebar-in">
              <div className="relative flex items-center">
                <Search
                  className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={navQuery}
                  onChange={(e) => setNavQuery(e.target.value)}
                  aria-label={t('Filter navigation modules', 'Filter modul navigasi')}
                  placeholder={t('Filter modules...', 'Cari modul...')}
                  className="w-full min-h-[32px] bg-[#141414] border border-[#292929] rounded-[2px] pl-7 pr-6 py-1 text-xs text-[#F5F5F5] placeholder:text-[#737373] focus:border-[#00D9FF] outline-none"
                />
                {navQuery && (
                  <button
                    type="button"
                    onClick={() => setNavQuery('')}
                    aria-label={t('Clear sidebar filter', 'Hapus filter sidebar')}
                    className="absolute right-1.5 text-[#A1A1AA] hover:text-[#F5F5F5]"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          <nav
            key={collapsed ? 'rail' : 'expanded'}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-2 px-1.5 space-y-3 animate-craftlab-sidebar-in"
          >
            {filteredDesktopItems.length === 0 ? (
              <div className="px-2 py-3 text-xs text-[#A1A1AA]">
                {t('No matching modules.', 'Tidak ada modul yang cocok.')}
              </div>
            ) : (
              (['workspace', 'engineering', 'system'] as const).map((groupKey) => {
                const items = filteredDesktopItems.filter((i) => i.group === groupKey);
                if (items.length === 0) return null;
                return (
                  <div key={groupKey}>
                    {!collapsed ? (
                      <div className="px-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                        {groupLabels[groupKey]}
                      </div>
                    ) : (
                      groupKey !== 'workspace' && (
                        <div className="mx-2 my-1.5 border-t border-[#292929]" aria-hidden="true" />
                      )
                    )}
                    <ul className="space-y-0.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeRoute === item.id;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => setRoute(item.id)}
                              aria-current={isActive ? 'page' : undefined}
                              title={collapsed ? item.label : undefined}
                              className={`w-full min-h-[38px] flex items-center ${
                                collapsed ? 'justify-center px-1' : 'gap-2.5 px-2.5'
                              } py-1.5 rounded-[2px] text-body-sm font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] ${
                                isActive
                                  ? 'bg-[#171717] text-[#00D9FF] border border-[#00D9FF]/45 border-l-2 border-l-[#00D9FF] font-semibold'
                                  : 'text-[#E5E7EB] border border-transparent hover:bg-[#141414] hover:text-[#FFFFFF]'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                              {!collapsed && <span className="truncate">{item.label}</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })
            )}
          </nav>
        </aside>

        {/* Main Workspace Content (padded at bottom on mobile so fixed bottom nav never covers content) */}
        <main
          ref={mainScrollRef}
          id="main-workspace"
          className="flex-1 min-w-0 min-h-0 flex flex-col pb-[72px] md:pb-0 overflow-x-hidden md:overflow-y-auto md:overscroll-contain"
        >
          {/* Mobile 3D Studio Switcher Strip (compact segmented thumb swap among 3D Studios) */}
          {isStudioRoute && (
            <div
              role="navigation"
              aria-label={t('Mobile 3D Studio Switcher', 'Pengalih Studio 3D Mobile')}
              className="md:hidden shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1"
            >
              <div className="bg-[#080808] border border-[#292929] rounded-[3px] p-0.5 grid grid-cols-4 gap-0.5">
                {(
                  [
                    {
                      id: 'design',
                      label: t('Aircraft', 'Pesawat'),
                      ariaLabel: t('Aircraft & Jet', 'Pesawat & Jet'),
                      icon: Compass,
                    },
                    {
                      id: 'piston_studio',
                      label: 'Piston ICE',
                      ariaLabel: 'Piston ICE',
                      icon: Cog,
                    },
                    {
                      id: 'camshaft_studio',
                      label: 'Camshaft',
                      ariaLabel: 'Camshaft',
                      icon: Wrench,
                    },
                    {
                      id: 'motor_studio',
                      label: t('Motor', 'Motor'),
                      ariaLabel: t('Motors', 'Motor'),
                      icon: Zap,
                    },
                  ] as const
                ).map((st) => {
                  const Icon = st.icon;
                  const active = activeRoute === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setRoute(st.id)}
                      aria-label={st.ariaLabel}
                      title={st.ariaLabel}
                      aria-current={active ? 'page' : undefined}
                      className={`h-[30px] min-w-0 flex items-center justify-center gap-1 px-1 rounded-[2px] border text-2xs font-medium transition-colors ${
                        active
                          ? 'bg-[#171717] border-[#00D9FF]/60 text-[#00D9FF] font-semibold'
                          : 'bg-transparent border-transparent text-[#A1A1AA] hover:text-[#F5F5F5]'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{st.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div key={activeRoute} className="flex-1 flex flex-col min-h-0 animate-craftlab-fade-in">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Slide-Over Navigation Sidebar (ChatGPT / Gemini / Claude style full module parity) */}
      <div
        ref={mobileDrawerRef}
        aria-hidden={!mobileSidebarOpen}
        className={`craftlab-drawer-overlay fixed inset-0 z-[60] md:hidden flex ${
          mobileSidebarOpen ? 'is-open pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div
          className={`fixed inset-0 bg-black/75 transition-opacity duration-200 ease-out ${
            mobileSidebarOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
        <aside
          role={mobileSidebarOpen ? 'dialog' : undefined}
          aria-modal={mobileSidebarOpen || undefined}
          aria-label={
            mobileSidebarOpen
              ? t('Mobile Navigation Sidebar', 'Sidebar Navigasi Mobile')
              : undefined
          }
          className={`relative z-10 w-[290px] max-w-[85vw] h-full bg-[#0D0D0D] border-r border-[#292929] flex flex-col shadow-2xl transition-transform duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="h-12 px-3 border-b border-[#292929] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <CraftlabBrandIcon />
              <div className="leading-none">
                <span className="block text-xs font-bold tracking-[0.14em] text-[#F5F5F5]">
                  CRAFTLAB
                </span>
                <span className="block text-2xs text-[#A1A1AA] mt-0.5">
                  {t('All Engineering Studios & Tools', 'Semua Studio & Alat Rekayasa')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label={t('Close navigation sidebar', 'Tutup sidebar navigasi')}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-[2px] text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#171717] transition-[color,background-color,transform] duration-150 ease-out active:scale-95"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <div className="p-2.5 border-b border-[#292929] space-y-2 shrink-0 bg-[#101010]">
            <div>
              <span className="block text-2xs uppercase tracking-wider text-[#A1A1AA] mb-1">
                {t('Active Project', 'Proyek Aktif')}
              </span>
              <CadDropdown
                ariaLabel={t('Mobile Drawer Project Switcher', 'Pengalih Proyek Drawer Mobile')}
                value={activeProjectId ?? ''}
                options={projectOptions}
                onChange={(val) => {
                  if (val) selectProject(val);
                }}
              />
            </div>
            <div className="relative flex items-center">
              <Search
                className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={mobileNavQuery}
                onChange={(e) => setMobileNavQuery(e.target.value)}
                aria-label={t('Filter mobile navigation modules', 'Filter modul navigasi mobile')}
                placeholder={t('Filter modules / studios...', 'Cari modul / studio...')}
                className="w-full min-h-[36px] bg-[#141414] border border-[#292929] rounded-[2px] pl-7 pr-7 py-1 text-xs text-[#F5F5F5] placeholder:text-[#737373] focus:border-[#00D9FF] outline-none"
              />
              {mobileNavQuery && (
                <button
                  type="button"
                  onClick={() => setMobileNavQuery('')}
                  aria-label={t('Clear mobile sidebar filter', 'Hapus filter sidebar mobile')}
                  className="absolute right-2 text-[#A1A1AA] hover:text-[#F5F5F5]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-3 pb-6">
            {filteredMobileItems.length === 0 ? (
              <div className="px-2 py-3 text-xs text-[#A1A1AA]">
                {t('No matching modules.', 'Tidak ada modul yang cocok.')}
              </div>
            ) : (
              (['workspace', 'engineering', 'system'] as const).map((groupKey) => {
                const items = filteredMobileItems.filter((i) => i.group === groupKey);
                if (items.length === 0) return null;
                return (
                  <div key={groupKey}>
                    <div className="px-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      {groupLabels[groupKey]}
                    </div>
                    <ul className="space-y-1">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const isActive = activeRoute === item.id;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => setRoute(item.id)}
                              aria-current={isActive ? 'page' : undefined}
                              className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-[2px] text-body-sm font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] text-left ${
                                isActive
                                  ? 'bg-[#171717] text-[#00D9FF] border border-[#00D9FF]/45 border-l-2 border-l-[#00D9FF] font-semibold'
                                  : 'text-[#E5E7EB] border border-transparent hover:bg-[#141414] hover:text-[#FFFFFF]'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span className="truncate">{item.label}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })
            )}
          </nav>
        </aside>
      </div>

      {/* Mobile Tools Drawer Sheet */}
      <div
        ref={mobileToolsRef}
        aria-hidden={!mobileToolsOpen}
        role={mobileToolsOpen ? 'dialog' : undefined}
        aria-modal={mobileToolsOpen || undefined}
        aria-label={mobileToolsOpen ? t('Engineering Tools Menu', 'Menu Alat Rekayasa') : undefined}
        className={`craftlab-drawer-overlay fixed inset-0 z-40 md:hidden flex items-end ${
          mobileToolsOpen ? 'is-open pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div
          className={`fixed inset-0 bg-black/70 transition-opacity duration-200 ease-out ${
            mobileToolsOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setMobileToolsOpen(false)}
          aria-hidden="true"
        />
        <div
          className={`relative z-10 w-full bg-[#111111] border-t border-[#292929] pb-[76px] pt-3 px-4 rounded-t-[6px] transition-transform duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
            mobileToolsOpen ? 'translate-y-0' : 'translate-y-full'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F5F5]">
              {t('Engineering Tools', 'Alat Rekayasa')}
            </h2>
            <button
              type="button"
              onClick={() => setMobileToolsOpen(false)}
              aria-label={t('Close Engineering Tools Menu', 'Tutup Menu Alat Rekayasa')}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#F5F5F5] transition-[color,transform] duration-150 active:scale-95"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {localizedNavItems
              .filter((i) => MOBILE_TOOLS_ROUTES.includes(i.id))
              .map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRoute(item.id)}
                    className={`min-h-[48px] flex items-center gap-2.5 px-3 py-2 rounded-[2px] border text-xs font-medium text-left transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] ${
                      active
                        ? 'bg-[#171717] border-[#00D9FF] text-[#00D9FF]'
                        : 'bg-[#171717] border-[#292929] text-[#F5F5F5]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.shortLabel}</span>
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (5 Primary Destinations: Home, Projects, Design, Tools, Settings) */}
      <nav
        aria-label={t('Mobile Primary Navigation', 'Navigasi Utama Mobile')}
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#0D0D0D] border-t border-[#292929] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 px-1 gap-1 items-center">
          {(
            [
              {
                id: 'dashboard',
                label: t('Home', 'Beranda'),
                icon: Home,
                active: activeRoute === 'dashboard' && !mobileToolsOpen && !mobileSidebarOpen,
                onClick: () => setRoute('dashboard'),
              },
              {
                id: 'projects',
                label: t('Projects', 'Proyek'),
                icon: FolderKanban,
                active: activeRoute === 'projects' && !mobileToolsOpen && !mobileSidebarOpen,
                onClick: () => setRoute('projects'),
              },
              {
                id: 'design',
                label: t('Design', 'Desain'),
                icon: Compass,
                active: isStudioRoute && !mobileToolsOpen && !mobileSidebarOpen,
                onClick: () => setRoute('design'),
              },
              {
                id: 'tools',
                label: t('Tools', 'Alat'),
                icon: Wrench,
                active: mobileToolsOpen || (isToolsRoute && !mobileSidebarOpen),
                onClick: () => setMobileToolsOpen(!mobileToolsOpen),
              },
              {
                id: 'settings',
                label: t('Settings', 'Pengaturan'),
                icon: Settings,
                active: activeRoute === 'settings' && !mobileToolsOpen && !mobileSidebarOpen,
                onClick: () => setRoute('settings'),
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-[2px] text-caption font-medium transition-colors ${
                  item.active
                    ? 'text-[#00D9FF] bg-[#171717] border-t-2 border-[#00D9FF]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
