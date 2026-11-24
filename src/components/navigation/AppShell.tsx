import React, { useEffect } from 'react';
import {
  Activity,
  BookOpen,
  Box,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Cog,
  Compass,
  Cpu,
  Database,
  FileText,
  FolderKanban,
  Home,
  Layers,
  Settings,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore, type AppRoute } from '@/stores/useAppStore';
import { CadDropdown } from '@/components/ui/CadPrimitives';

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

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeRoute,
    setRoute,
    mobileToolsOpen,
    setMobileToolsOpen,
    preferences,
    updatePreferences,
    projects,
    activeProjectId,
    selectProject,
  } = useAppStore();

  const collapsed = preferences.sidebarCollapsed;
  const activeProject = projects.find((p) => p.id === activeProjectId);
  const isStudioRoute = STUDIO_ROUTES.includes(activeRoute);
  const isToolsRoute = MOBILE_TOOLS_ROUTES.includes(activeRoute);

  useEffect(() => {
    if (!mobileToolsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileToolsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileToolsOpen, setMobileToolsOpen]);

  return (
    <div className="min-h-dvh flex flex-col bg-[#080808] text-[#F5F5F5]">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[#00D9FF] focus:text-[#080808] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold"
      >
        Skip to main workspace
      </a>

      {/* Top Engineering Header */}
      <header className="h-12 shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-3 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setRoute('dashboard')}
            className="flex items-center gap-2 text-left rounded-[2px] py-1"
            aria-label="CRAFTLAB Home"
          >
            <div className="w-7 h-7 bg-[#171717] border border-[#00D9FF]/60 rounded-[2px] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
            </div>
            <div className="leading-none">
              <span className="block text-xs font-bold tracking-[0.14em] text-[#F5F5F5]">
                CRAFTLAB
              </span>
              <span className="hidden sm:block text-[10px] text-[#8A8A8A] mt-0.5">
                Design. Calculate. Engineer.
              </span>
            </div>
          </button>

          <span className="hidden md:inline-block h-5 w-px bg-[#292929]" aria-hidden="true" />

          {/* Active Project Quick Switcher */}
          <div className="hidden sm:flex items-center gap-1.5 min-w-0">
            <label htmlFor="header-project-select" className="text-[11px] text-[#8A8A8A] shrink-0">
              Project:
            </label>
            <CadDropdown
              id="header-project-select"
              ariaLabel="Active Project Switcher"
              value={activeProjectId ?? ''}
              options={
                projects.length === 0
                  ? [{ value: '', label: 'No project loaded' }]
                  : projects.map((p) => ({
                      value: p.id,
                      label: `${p.name}${p.archived ? ' [Archived]' : ''}`,
                    }))
              }
              onChange={(val) => {
                if (val) selectProject(val);
              }}
              className="w-[220px] md:w-[290px]"
            />
            {activeProject?.isExample && (
              <span className="hidden lg:inline-flex items-center border border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B] px-1.5 py-0.5 text-[10px] font-medium rounded-[2px]">
                Example Data
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-mono-num text-[#8A8A8A] border border-[#292929] bg-[#111111] px-2 py-1 rounded-[2px]">
            <Cpu className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
            <span>SI Core Active</span>
            <span className="text-[#606060]">|</span>
            <span>X:Long Y:Vert Z:Lat</span>
          </div>
          <button
            type="button"
            onClick={() => setRoute(isStudioRoute ? activeRoute : 'design')}
            className={`min-h-[34px] px-2.5 text-xs font-medium rounded-[2px] border transition-colors ${
              isStudioRoute
                ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]/60'
            }`}
          >
            3D Studio
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Desktop Collapsible Sidebar (hidden below md) */}
        <aside
          aria-label="Primary Engineering Navigation"
          className={`hidden md:flex flex-col shrink-0 bg-[#0D0D0D] border-r border-[#292929] transition-[width] duration-150 ${
            collapsed ? 'w-14' : 'w-56'
          }`}
        >
          <nav className="flex-1 overflow-y-auto py-2 px-1.5 space-y-3">
            {(['workspace', 'engineering', 'system'] as const).map((groupKey) => {
              const items = NAV_ITEMS.filter((i) => i.group === groupKey);
              const groupLabel =
                groupKey === 'workspace'
                  ? 'Workspace'
                  : groupKey === 'engineering'
                    ? 'Engineering Core'
                    : 'Platform';
              return (
                <div key={groupKey}>
                  {!collapsed && (
                    <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8A8A8A]">
                      {groupLabel}
                    </div>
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
                            className={`w-full min-h-[36px] flex items-center gap-2.5 px-2.5 py-1.5 rounded-[2px] text-xs font-medium transition-colors ${
                              isActive
                                ? 'bg-[#171717] text-[#00D9FF] border border-[#00D9FF]/50'
                                : 'text-[#D4D4D4] border border-transparent hover:bg-[#141414] hover:text-[#F5F5F5]'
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
            })}
          </nav>

          <div className="p-2 border-t border-[#292929]">
            <button
              type="button"
              onClick={() => updatePreferences({ sidebarCollapsed: !collapsed })}
              aria-label={collapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
              className="w-full min-h-[36px] flex items-center justify-center gap-2 rounded-[2px] border border-[#292929] bg-[#111111] text-xs text-[#8A8A8A] hover:text-[#F5F5F5] hover:border-[#3A3A3A]"
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              ) : (
                <>
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Collapse</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Main Workspace Content (padded at bottom on mobile so fixed bottom nav never covers content) */}
        <main
          id="main-workspace"
          className="flex-1 min-w-0 flex flex-col pb-[72px] md:pb-0 overflow-x-hidden"
        >
          {/* Mobile 3D Studio Switcher Strip (keeps Aircraft/Jet, Piston ICE, Camshaft & Electric Motors under Design tab) */}
          {isStudioRoute && (
            <div
              role="navigation"
              aria-label="Mobile 3D Studio Switcher"
              className="md:hidden shrink-0 bg-[#101010] border-b border-[#292929] px-1.5 py-1.5 grid grid-cols-4 gap-1"
            >
              {(
                [
                  { id: 'design', label: 'Aircraft & Jet', icon: Compass },
                  { id: 'piston_studio', label: 'Piston ICE', icon: Cog },
                  { id: 'camshaft_studio', label: 'Camshaft', icon: Wrench },
                  { id: 'motor_studio', label: 'Motors', icon: Zap },
                ] as const
              ).map((st) => {
                const Icon = st.icon;
                const active = activeRoute === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setRoute(st.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`min-h-[36px] min-w-0 flex items-center justify-center gap-1 px-1.5 py-1 rounded-[2px] border text-[10px] font-medium transition-colors ${
                      active
                        ? 'bg-[#171717] border-[#00D9FF] text-[#00D9FF]'
                        : 'bg-[#141414] border-[#292929] text-[#B8B8B8]'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{st.label}</span>
                  </button>
                );
              })}
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Tools Drawer Sheet */}
      {mobileToolsOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden bg-black/70 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Engineering Tools Menu"
        >
          <div className="w-full bg-[#111111] border-t border-[#292929] pb-[76px] pt-3 px-4 rounded-t-[6px]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F5F5F5]">
                Engineering Tools
              </h2>
              <button
                type="button"
                onClick={() => setMobileToolsOpen(false)}
                aria-label="Close Engineering Tools Menu"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#8A8A8A] hover:text-[#F5F5F5]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.filter((i) => MOBILE_TOOLS_ROUTES.includes(i.id)).map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRoute(item.id)}
                    className={`min-h-[48px] flex items-center gap-2.5 px-3 py-2 rounded-[2px] border text-xs font-medium text-left ${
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
      )}

      {/* Mobile Fixed Bottom Navigation Bar (5 Primary Destinations: Home, Projects, Design, Tools, Settings) */}
      <nav
        aria-label="Mobile Primary Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#0D0D0D] border-t border-[#292929] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 px-1 gap-1 items-center">
          {(
            [
              { id: 'dashboard', label: 'Home', icon: Home, active: activeRoute === 'dashboard' && !mobileToolsOpen, onClick: () => setRoute('dashboard') },
              { id: 'projects', label: 'Projects', icon: FolderKanban, active: activeRoute === 'projects' && !mobileToolsOpen, onClick: () => setRoute('projects') },
              { id: 'design', label: 'Design', icon: Compass, active: isStudioRoute && !mobileToolsOpen, onClick: () => setRoute('design') },
              { id: 'tools', label: 'Tools', icon: Wrench, active: mobileToolsOpen || isToolsRoute, onClick: () => setMobileToolsOpen(!mobileToolsOpen) },
              { id: 'settings', label: 'Settings', icon: Settings, active: activeRoute === 'settings' && !mobileToolsOpen, onClick: () => setRoute('settings') },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-[2px] text-[11px] font-medium transition-colors ${
                  item.active
                    ? 'text-[#00D9FF] bg-[#171717] border-t-2 border-[#00D9FF]'
                    : 'text-[#8A8A8A] hover:text-[#F5F5F5]'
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
