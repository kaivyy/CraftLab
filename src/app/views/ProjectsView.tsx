import React, { useState } from 'react';
import {
  Archive,
  Copy,
  Edit3,
  FolderKanban,
  GitBranch,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import {
  PROJECT_CATEGORY_LABELS,
  resolveProjectWorkspaceRoute,
  type ProjectCategory,
  type ProjectRecord,
} from '@/types/project';
import { EXAMPLE_PROJECT_TEMPLATES } from '@/core/project/project-manager/defaults';
import { computeEngineDisplacementCc } from '@/modules/camshaft/camEngineLayout';
import { resolveEffectiveRockerRatio } from '@/modules/camshaft/camValvetrainKinematics';
import { getCreateProjectTooltipContent, useLanguage } from '@/core/i18n';
import {
  EmptyState,
  InfoTooltipButton,
  Modal,
  Panel,
} from '@/components/ui/CadPrimitives';
import { ExampleProjectsGallery } from '@/components/ExampleProjectsGallery';

export function ProjectsView() {
  const { language, t } = useLanguage();
  const {
    projects,
    activeProjectId,
    projectsSubTab,
    setProjectsSubTab,
    selectProject,
    setRoute,
    createProject,
    renameProject,
    duplicateProject,
    toggleArchiveProject,
    deleteProject,
    saveProjectVersion,
  } = useAppStore();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ProjectCategory | 'all'>('all');
  const [showArchived, setShowArchived] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<ProjectCategory>('rc_aircraft');
  const [newDesc, setNewDesc] = useState('');
  const [createErr, setCreateErr] = useState('');

  const [renameTarget, setRenameTarget] = useState<ProjectRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [versionTarget, setVersionTarget] = useState<ProjectRecord | null>(null);
  const [versionLabel, setVersionLabel] = useState('');
  const [versionNotes, setVersionNotes] = useState('');

  const archivedCount = projects.filter((p) => p.archived).length;

  const filtered = projects.filter((p) => {
    if (!showArchived && p.archived) return false;
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setCreateErr(t('Project name is required.', 'Nama proyek wajib diisi.'));
      return;
    }
    setCreateErr('');
    await createProject(newName, newCat, newDesc);
    setNewName('');
    setNewDesc('');
    setCreateOpen(false);
    setProjectsSubTab('my_projects');
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setProjectsSubTab(projectsSubTab === 'my_projects' ? 'templates' : 'my_projects');
    } else if (e.key === 'Home') {
      e.preventDefault();
      setProjectsSubTab('my_projects');
    } else if (e.key === 'End') {
      e.preventDefault();
      setProjectsSubTab('templates');
    }
  };

  const createTooltipContent = getCreateProjectTooltipContent(language);

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#292929] pb-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
            {t('Projects Registry', 'Registri Proyek')}
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            {t(
              'Manage IndexedDB projects, snapshots, archives, and launch standalone 3D scientific templates.',
              'Kelola proyek IndexedDB, snapshot, arsip, serta buka templat ilmiah 3D mandiri.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              title={t(
                'Create a new isolated project in local IndexedDB with version snapshot support',
                'Buat proyek baru di IndexedDB lokal dan kelola snapshot versinya'
              )}
              className="min-h-[40px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] hover:bg-[#33E1FF] transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t('Create Project', 'Buat Proyek')}</span>
            </button>
            <InfoTooltipButton
              label={t('About Create Project', 'Info Buat Proyek')}
              {...createTooltipContent}
            />
          </div>
        </div>
      </div>

      {/* Section Switcher: Saved IndexedDB Projects vs 3D Templates Catalog */}
      <div
        role="tablist"
        aria-label={t('Projects Registry Sections', 'Bagian Registri Proyek')}
        className="flex flex-wrap items-center gap-2 border-b border-[#292929] pb-2"
      >
        <button
          id="projects-tab-my"
          type="button"
          role="tab"
          aria-selected={projectsSubTab === 'my_projects'}
          aria-controls="projects-panel-my"
          onClick={() => setProjectsSubTab('my_projects')}
          onKeyDown={handleTabKeyDown}
          className={`min-h-[44px] sm:min-h-[40px] cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-[2px] border transition-colors ${
            projectsSubTab === 'my_projects'
              ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
              : 'bg-[#171717] text-[#D4D4D4] border-[#292929] hover:border-[#00D9FF]/50'
          }`}
        >
          <FolderKanban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('My Projects', 'Proyek Saya')}</span>
          <span
            className={`font-mono-num text-2xs px-1.5 py-0.5 rounded-[2px] ${
              projectsSubTab === 'my_projects'
                ? 'bg-[#080808]/15 text-[#080808]'
                : 'bg-[#0D0D0D] text-[#A1A1AA]'
            }`}
          >
            {projects.length}
          </span>
        </button>

        <button
          id="projects-tab-templates"
          type="button"
          role="tab"
          aria-selected={projectsSubTab === 'templates'}
          aria-controls="projects-panel-templates"
          onClick={() => setProjectsSubTab('templates')}
          onKeyDown={handleTabKeyDown}
          className={`min-h-[44px] sm:min-h-[40px] cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-[2px] border transition-colors ${
            projectsSubTab === 'templates'
              ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
              : 'bg-[#171717] text-[#D4D4D4] border-[#292929] hover:border-[#00D9FF]/50'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('3D Templates & Examples', 'Templat & Contoh 3D')}</span>
          <span
            className={`font-mono-num text-2xs px-1.5 py-0.5 rounded-[2px] ${
              projectsSubTab === 'templates'
                ? 'bg-[#080808]/15 text-[#080808]'
                : 'bg-[#0D0D0D] text-[#A1A1AA]'
            }`}
          >
            {EXAMPLE_PROJECT_TEMPLATES.length}
          </span>
        </button>
      </div>

      {projectsSubTab === 'my_projects' ? (
        <div
          id="projects-panel-my"
          role="tabpanel"
          aria-labelledby="projects-tab-my"
          className="space-y-4 animate-craftlab-fade-in"
        >
          {/* Filter Bar */}
          <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between bg-[#111111] border border-[#292929] p-2.5 rounded-[3px]">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[#A1A1AA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="project-search" className="sr-only">
                {t('Search projects', 'Cari proyek')}
              </label>
              <input
                id="project-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(
                  'Search by project name, tag, or description...',
                  'Cari berdasarkan nama proyek, tag, atau deskripsi...'
                )}
                className="w-full min-h-[38px] bg-[#080808] border border-[#292929] rounded-[2px] pl-8 pr-3 py-1.5 text-xs text-[#F5F5F5]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="project-cat-filter" className="sr-only">
                {t('Filter by category', 'Filter berdasarkan kategori')}
              </label>
              <select
                id="project-cat-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as ProjectCategory | 'all')}
                className="min-h-[38px] cursor-pointer bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 text-xs text-[#F5F5F5]"
              >
                <option value="all">{t('All Categories', 'Semua Kategori')}</option>
                {(Object.keys(PROJECT_CATEGORY_LABELS) as ProjectCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {PROJECT_CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-2 text-xs text-[#D4D4D4] px-2 min-h-[38px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => setShowArchived(e.target.checked)}
                  className="accent-[#00D9FF]"
                />
                <span>{t('Include Archived', 'Sertakan Arsip')}</span>
              </label>

              <span className="font-mono-num text-caption text-[#A1A1AA] px-2 border-l border-[#292929]">
                {t(`Showing ${filtered.length} of ${projects.length}`, `Menampilkan ${filtered.length} dari ${projects.length}`)}
                {archivedCount > 0 && !showArchived
                  ? ` (${archivedCount} ${t('archived', 'diarsipkan')})`
                  : ''}
              </span>
            </div>
          </div>

          {/* Project List */}
          {filtered.length === 0 ? (
            <EmptyState
              title={t('No matching projects found', 'Tidak ada proyek yang cocok')}
              description={t(
                'Adjust your search query or category filter, create a new engineering project, or start from a verified 3D template.',
                'Sesuaikan pencarian atau filter kategori, buat proyek rekayasa baru, atau mulai dari templat 3D terverifikasi.'
              )}
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setCategoryFilter('all');
                      setShowArchived(true);
                    }}
                    className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]/60"
                  >
                    {t('Reset Filters', 'Reset Filter')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectsSubTab('templates')}
                    className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] hover:bg-[#33E1FF]"
                  >
                    {t('Browse 3D Templates', 'Jelajahi Templat 3D')}
                  </button>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {filtered.map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <Panel
                    key={proj.id}
                    className={isActive ? 'border-[#00D9FF]/60' : ''}
                    title={proj.name}
                    subtitle={`${PROJECT_CATEGORY_LABELS[proj.category]} | ${t('Module', 'Modul')}: ${proj.moduleId}`}
                    action={
                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {isActive && (
                          <span className="border border-[#00D9FF]/50 bg-[#00D9FF]/10 text-[#00D9FF] text-2xs px-1.5 py-0.5 rounded-[2px]">
                            {t('Active', 'Aktif')}
                          </span>
                        )}
                        {proj.isExample && (
                          <span className="border border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B] text-2xs px-1.5 py-0.5 rounded-[2px]">
                            {t('Example', 'Contoh')}
                          </span>
                        )}
                        {proj.linkedCamToPiston && (
                          <span className="border border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A] text-2xs px-1.5 py-0.5 rounded-[2px]">
                            {t('Linked', 'Terhubung')}
                          </span>
                        )}
                        {proj.archived && (
                          <span className="border border-[#8A8A8A]/40 bg-[#171717] text-[#A1A1AA] text-2xs px-1.5 py-0.5 rounded-[2px]">
                            {t('Archived', 'Diarsipkan')}
                          </span>
                        )}
                      </div>
                    }
                  >
                    <p className="text-xs text-[#D4D4D4] leading-relaxed">{proj.description}</p>

                    {proj.customParameters?.keySpec ? (
                      <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono-num text-caption">
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#A1A1AA] text-2xs">{t('Configuration', 'Konfigurasi')}</span>
                          <span className="text-[#00D9FF] truncate block">
                            {proj.customParameters.keySpec}
                          </span>
                        </div>
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#A1A1AA] text-2xs">{t('Snapshots', 'Snapshot')}</span>
                          <span className="text-[#00D9FF]">{proj.versions.length}</span>
                        </div>
                      </div>
                    ) : proj.camshaftData || proj.pistonEngineData ? (
                      (() => {
                        const cam = proj.camshaftData;
                        const pis = proj.pistonEngineData;
                        const boreMm = cam?.boreMm ?? pis?.boreMm ?? 0;
                        const strokeMm = cam?.strokeMm ?? pis?.strokeMm ?? 0;
                        const cylCount = cam?.cylinderCount ?? pis?.cylinderCount ?? 1;
                        const dispCc = computeEngineDisplacementCc(boreMm, strokeMm, cylCount);
                        const specLabel = cam
                          ? `${cam.intakeDurationAtCheckDegCA}/${cam.exhaustDurationAtCheckDegCA} CA | ${Math.max(0, cam.intakeCamLiftMm * resolveEffectiveRockerRatio(cam) - cam.valveLashMm).toFixed(1)} mm`
                          : pis
                            ? `CR ${pis.compressionRatio.toFixed(1)}:1 | ${pis.valvesPerCyl}V ${pis.layout}`
                            : 'Workshop Build';
                        return (
                          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono-num text-caption">
                            <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                              <span className="block text-[#A1A1AA] text-2xs">{t('Displacement', 'Kapasitas')}</span>
                              <span className="text-[#F5F5F5]">
                                {dispCc.toFixed(1)} cc ({boreMm.toFixed(1)}x{strokeMm.toFixed(1)})
                              </span>
                            </div>
                            <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                              <span className="block text-[#A1A1AA] text-2xs">
                                {cam ? t('Cam Spec', 'Spek Cam') : t('Engine Spec', 'Spek Mesin')}
                              </span>
                              <span className="text-[#28C78A] truncate block">{specLabel}</span>
                            </div>
                            <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                              <span className="block text-[#A1A1AA] text-2xs">{t('Snapshots', 'Snapshot')}</span>
                              <span className="text-[#00D9FF]">{proj.versions.length}</span>
                            </div>
                          </div>
                        );
                      })()
                    ) : proj.electricMotorData ? (
                      (() => {
                        const em = proj.electricMotorData;
                        return (
                          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono-num text-caption">
                            <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                              <span className="block text-[#A1A1AA] text-2xs">{t('Motor Topology', 'Topologi Motor')}</span>
                              <span className="text-[#F5F5F5] truncate block">
                                {em.statorSlots}s{em.poleCount}p {em.topology}
                              </span>
                            </div>
                            <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                              <span className="block text-[#A1A1AA] text-2xs">Bus / Kv</span>
                              <span className="text-[#28C78A] truncate block">
                                {em.busVoltageV} V | Kv {em.kvRpmPerVolt}
                              </span>
                            </div>
                            <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                              <span className="block text-[#A1A1AA] text-2xs">{t('Snapshots', 'Snapshot')}</span>
                              <span className="text-[#00D9FF]">{proj.versions.length}</span>
                            </div>
                          </div>
                        );
                      })()
                    ) : proj.aircraftData ? (
                      <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono-num text-caption">
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#A1A1AA] text-2xs">{t('Wingspan', 'Rentang Sayap')}</span>
                          <span className="text-[#F5F5F5]">
                            {proj.aircraftData.geometry.wingspanMm} mm
                          </span>
                        </div>
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#A1A1AA] text-2xs">{t('Length', 'Panjang')}</span>
                          <span className="text-[#F5F5F5]">
                            {proj.aircraftData.geometry.overallLengthMm} mm
                          </span>
                        </div>
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#A1A1AA] text-2xs">{t('Snapshots', 'Snapshot')}</span>
                          <span className="text-[#00D9FF]">{proj.versions.length}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono-num text-caption">
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#A1A1AA] text-2xs">{t('Updated', 'Diperbarui')}</span>
                          <span className="text-[#F5F5F5]">
                            {new Date(proj.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#A1A1AA] text-2xs">{t('Snapshots', 'Snapshot')}</span>
                          <span className="text-[#00D9FF]">{proj.versions.length}</span>
                        </div>
                      </div>
                    )}

                    {proj.versions.length > 0 && (
                      <div className="mt-2.5 text-caption text-[#A1A1AA] border-t border-[#292929] pt-2">
                        {t('Latest snapshot:', 'Snapshot terbaru:')}{' '}
                        <span className="text-[#F5F5F5] font-medium">{proj.versions[0].label}</span> (
                        {new Date(proj.versions[0].createdAt).toLocaleDateString()})
                      </div>
                    )}

                    <div className="mt-3 pt-2.5 border-t border-[#292929] flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          selectProject(proj.id);
                          setRoute(resolveProjectWorkspaceRoute(proj));
                        }}
                        className="cursor-pointer min-h-[40px] sm:min-h-[38px] px-3 py-1 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] hover:bg-[#33E1FF] transition-colors"
                      >
                        {t('Open Workspace', 'Buka Ruang Kerja')}
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setVersionTarget(proj);
                            setVersionLabel(`v${proj.versions.length + 1}.0`);
                            setVersionNotes('');
                          }}
                          title={t('Save Version Snapshot', 'Simpan Snapshot Versi')}
                          className="min-h-[40px] sm:min-h-[36px] cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-xs text-[#D4D4D4] rounded-[2px]"
                        >
                          <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('Snapshot', 'Snapshot')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTarget(proj);
                            setRenameValue(proj.name);
                          }}
                          aria-label={`${t('Rename', 'Ubah nama')} ${proj.name}`}
                          title={t('Rename Project', 'Ubah Nama Proyek')}
                          className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] cursor-pointer inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-[#D4D4D4] rounded-[2px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void duplicateProject(proj.id)}
                          aria-label={`${t('Duplicate', 'Duplikat')} ${proj.name}`}
                          title={t('Duplicate Project', 'Duplikat Proyek')}
                          className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] cursor-pointer inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-[#D4D4D4] rounded-[2px]"
                        >
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleArchiveProject(proj.id)}
                          aria-label={proj.archived ? `${t('Restore', 'Pulihkan')} ${proj.name}` : `${t('Archive', 'Arsipkan')} ${proj.name}`}
                          title={proj.archived ? t('Restore Project', 'Pulihkan Proyek') : t('Archive Project', 'Arsipkan Proyek')}
                          className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] cursor-pointer inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#F2B84B] text-[#D4D4D4] rounded-[2px]"
                        >
                          {proj.archived ? (
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteProject(proj.id)}
                          aria-label={`${t('Delete', 'Hapus')} ${proj.name}`}
                          title={t('Delete Project', 'Hapus Proyek')}
                          className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] cursor-pointer inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#EF5350] text-[#EF5350] rounded-[2px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </Panel>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div
          id="projects-panel-templates"
          role="tabpanel"
          aria-labelledby="projects-tab-templates"
          className="animate-craftlab-fade-in"
        >
          <ExampleProjectsGallery />
        </div>
      )}

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('Create Project', 'Buat Proyek')}
      >
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="bg-[#0D0D0D] border border-[#00D9FF]/35 rounded-[2px] px-2.5 py-2 text-caption text-[#D4D4D4] leading-relaxed">
            {t(
              'Each project stores its own domain parameters in local IndexedDB and supports versioned Snapshot history.',
              'Setiap proyek menyimpan parameter studionya sendiri di IndexedDB lokal serta mendukung pencatatan Snapshot versi.'
            )}
          </div>
          <div>
            <label htmlFor="p-new-name" className="block text-xs text-[#D4D4D4] mb-1">
              {t('Project Name', 'Nama Proyek')}
            </label>
            <input
              id="p-new-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('Enter engineering project title', 'Masukkan judul proyek rekayasa')}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          <div>
            <label htmlFor="p-new-cat" className="block text-xs text-[#D4D4D4] mb-1">
              {t('Category', 'Kategori')}
            </label>
            <select
              id="p-new-cat"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as ProjectCategory)}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            >
              {(Object.keys(PROJECT_CATEGORY_LABELS) as ProjectCategory[]).map((k) => (
                <option key={k} value={k}>
                  {PROJECT_CATEGORY_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="p-new-desc" className="block text-xs text-[#D4D4D4] mb-1">
              {t('Description', 'Deskripsi')}
            </label>
            <textarea
              id="p-new-desc"
              rows={3}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder={t(
                'Project scope, target mass, or design notes',
                'Lingkup proyek, target massa, atau catatan desain'
              )}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          {createErr && <p className="text-xs text-[#EF5350]">{createErr}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[38px] cursor-pointer px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              {t('Cancel', 'Batal')}
            </button>
            <button
              type="submit"
              className="min-h-[38px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              {t('Create', 'Buat')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename Modal */}
      <Modal
        open={!!renameTarget}
        onClose={() => setRenameTarget(null)}
        title={t('Rename Project', 'Ubah Nama Proyek')}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (renameTarget && renameValue.trim()) {
              await renameProject(renameTarget.id, renameValue);
              setRenameTarget(null);
            }
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="rename-input" className="block text-xs text-[#D4D4D4] mb-1">
              {t('New Project Name', 'Nama Proyek Baru')}
            </label>
            <input
              id="rename-input"
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="min-h-[38px] cursor-pointer px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              {t('Cancel', 'Batal')}
            </button>
            <button
              type="submit"
              className="min-h-[38px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              {t('Save Name', 'Simpan Nama')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Save Version Modal */}
      <Modal
        open={!!versionTarget}
        onClose={() => setVersionTarget(null)}
        title={t('Save Engineering Version Snapshot', 'Simpan Snapshot Versi Rekayasa')}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (versionTarget) {
              await saveProjectVersion(versionTarget.id, versionLabel, versionNotes);
              setVersionTarget(null);
            }
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="ver-label" className="block text-xs text-[#D4D4D4] mb-1">
              {t('Version Tag', 'Tag Versi')}
            </label>
            <input
              id="ver-label"
              type="text"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          <div>
            <label htmlFor="ver-notes" className="block text-xs text-[#D4D4D4] mb-1">
              {t('Revision Notes', 'Catatan Revisi')}
            </label>
            <textarea
              id="ver-notes"
              rows={3}
              value={versionNotes}
              onChange={(e) => setVersionNotes(e.target.value)}
              placeholder={t(
                'Summarize geometry, CG, or propulsion changes...',
                'Ringkas perubahan geometri, CG, atau propulsi...'
              )}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVersionTarget(null)}
              className="min-h-[38px] cursor-pointer px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              {t('Cancel', 'Batal')}
            </button>
            <button
              type="submit"
              className="min-h-[38px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              {t('Save Snapshot', 'Simpan Snapshot')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
