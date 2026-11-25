import React, { useState } from 'react';
import {
  Archive,
  Copy,
  Edit3,
  GitBranch,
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
import { computeEngineDisplacementCc } from '@/modules/camshaft/camEngineLayout';
import { EmptyState, Modal, Panel } from '@/components/ui/CadPrimitives';
import { ExampleProjectsGallery } from '@/components/ExampleProjectsGallery';

export function ProjectsView() {
  const {
    projects,
    activeProjectId,
    selectProject,
    setRoute,
    createProject,
    loadExampleProject,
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
      setCreateErr('Project name is required.');
      return;
    }
    setCreateErr('');
    await createProject(newName, newCat, newDesc);
    setNewName('');
    setNewDesc('');
    setCreateOpen(false);
  };

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#292929] pb-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">Projects Registry</h1>
          <p className="text-xs text-[#8A8A8A] mt-0.5">
            Create, version, duplicate, archive, and organize engineering projects stored in IndexedDB.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadExampleProject()}
            className="min-h-[38px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#F2B84B]"
          >
            Load F-22 Example
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Create Project</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between bg-[#111111] border border-[#292929] p-2.5 rounded-[3px]">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-[#8A8A8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="project-search" className="sr-only">
            Search projects
          </label>
          <input
            id="project-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project name, tag, or description..."
            className="w-full min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] pl-8 pr-3 py-1.5 text-xs text-[#F5F5F5]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="project-cat-filter" className="sr-only">
            Filter by category
          </label>
          <select
            id="project-cat-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ProjectCategory | 'all')}
            className="min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 text-xs text-[#F5F5F5]"
          >
            <option value="all">All Categories</option>
            {(Object.keys(PROJECT_CATEGORY_LABELS) as ProjectCategory[]).map((k) => (
              <option key={k} value={k}>
                {PROJECT_CATEGORY_LABELS[k]}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-[#D4D4D4] px-2 min-h-[36px]">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="accent-[#00D9FF]"
            />
            <span>Include Archived</span>
          </label>
        </div>
      </div>

      {/* Project List */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No matching projects found"
          description="Adjust your search query or category filter, or create a new engineering project."
          action={
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('all');
                setShowArchived(true);
              }}
              className="min-h-[38px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px]"
            >
              Reset Filters
            </button>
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
                subtitle={`${PROJECT_CATEGORY_LABELS[proj.category]} | Module: ${proj.moduleId}`}
                action={
                  <div className="flex items-center gap-1.5">
                    {proj.isExample && (
                      <span className="border border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B] text-[10px] px-1.5 py-0.5 rounded-[2px]">
                        Example
                      </span>
                    )}
                    {proj.archived && (
                      <span className="border border-[#8A8A8A]/40 bg-[#171717] text-[#8A8A8A] text-[10px] px-1.5 py-0.5 rounded-[2px]">
                        Archived
                      </span>
                    )}
                  </div>
                }
              >
                <p className="text-xs text-[#D4D4D4] leading-relaxed">{proj.description}</p>

                {proj.customParameters?.keySpec ? (
                  <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono-num text-[11px]">
                    <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                      <span className="block text-[#8A8A8A] text-[10px]">Configuration</span>
                      <span className="text-[#00D9FF] truncate block">{proj.customParameters.keySpec}</span>
                    </div>
                    <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                      <span className="block text-[#8A8A8A] text-[10px]">Snapshots</span>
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
                      ? `${cam.intakeDurationAtCheckDegCA}/${cam.exhaustDurationAtCheckDegCA} CA | ${(cam.intakeCamLiftMm * cam.rockerArmRatio).toFixed(1)} mm`
                      : pis
                        ? `CR ${pis.compressionRatio.toFixed(1)}:1 | ${pis.valvesPerCyl}V ${pis.layout}`
                        : 'Workshop Build';
                    return (
                      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono-num text-[11px]">
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#8A8A8A] text-[10px]">Displacement</span>
                          <span className="text-[#F5F5F5]">
                            {dispCc.toFixed(1)} cc ({boreMm.toFixed(1)}x{strokeMm.toFixed(1)})
                          </span>
                        </div>
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#8A8A8A] text-[10px]">
                            {cam ? 'Cam Spec' : 'Engine Spec'}
                          </span>
                          <span className="text-[#28C78A] truncate block">{specLabel}</span>
                        </div>
                        <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                          <span className="block text-[#8A8A8A] text-[10px]">Snapshots</span>
                          <span className="text-[#00D9FF]">{proj.versions.length}</span>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  proj.aircraftData && (
                    <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono-num text-[11px]">
                      <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                        <span className="block text-[#8A8A8A] text-[10px]">Wingspan</span>
                        <span className="text-[#F5F5F5]">{proj.aircraftData.geometry.wingspanMm} mm</span>
                      </div>
                      <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                        <span className="block text-[#8A8A8A] text-[10px]">Length</span>
                        <span className="text-[#F5F5F5]">{proj.aircraftData.geometry.overallLengthMm} mm</span>
                      </div>
                      <div className="bg-[#171717] border border-[#292929] px-2 py-1.5 rounded-[2px]">
                        <span className="block text-[#8A8A8A] text-[10px]">Snapshots</span>
                        <span className="text-[#00D9FF]">{proj.versions.length}</span>
                      </div>
                    </div>
                  )
                )}

                {proj.versions.length > 0 && (
                  <div className="mt-2.5 text-[11px] text-[#8A8A8A] border-t border-[#292929] pt-2">
                    Latest snapshot:{' '}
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
                    className="cursor-pointer min-h-[38px] px-3 py-1 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                  >
                    Open Workspace
                  </button>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setVersionTarget(proj);
                        setVersionLabel(`v${proj.versions.length + 1}.0`);
                        setVersionNotes('');
                      }}
                      title="Save Version Snapshot"
                      className="min-h-[36px] inline-flex items-center gap-1 px-2 py-1 bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-xs text-[#D4D4D4] rounded-[2px]"
                    >
                      <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Snapshot</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameTarget(proj);
                        setRenameValue(proj.name);
                      }}
                      aria-label={`Rename ${proj.name}`}
                      title="Rename Project"
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-[#D4D4D4] rounded-[2px]"
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void duplicateProject(proj.id)}
                      aria-label={`Duplicate ${proj.name}`}
                      title="Duplicate Project"
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-[#D4D4D4] rounded-[2px]"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleArchiveProject(proj.id)}
                      aria-label={proj.archived ? `Restore ${proj.name}` : `Archive ${proj.name}`}
                      title={proj.archived ? 'Restore Project' : 'Archive Project'}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#F2B84B] text-[#D4D4D4] rounded-[2px]"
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
                      aria-label={`Delete ${proj.name}`}
                      title="Delete Project"
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center bg-[#171717] border border-[#292929] hover:border-[#EF5350] text-[#EF5350] rounded-[2px]"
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

      {/* Scientific 3D Example Projects Gallery */}
      <ExampleProjectsGallery />

      {/* Create Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Project">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label htmlFor="p-new-name" className="block text-xs text-[#D4D4D4] mb-1">
              Project Name
            </label>
            <input
              id="p-new-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Enter engineering project title"
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          <div>
            <label htmlFor="p-new-cat" className="block text-xs text-[#D4D4D4] mb-1">
              Category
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
              Description
            </label>
            <textarea
              id="p-new-desc"
              rows={3}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Project scope, target mass, or design notes"
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          {createErr && <p className="text-xs text-[#EF5350]">{createErr}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[38px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              Create
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename Modal */}
      <Modal open={!!renameTarget} onClose={() => setRenameTarget(null)} title="Rename Project">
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
              New Project Name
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
              className="min-h-[38px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              Save Name
            </button>
          </div>
        </form>
      </Modal>

      {/* Save Version Modal */}
      <Modal
        open={!!versionTarget}
        onClose={() => setVersionTarget(null)}
        title="Save Engineering Version Snapshot"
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
              Version Tag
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
              Revision Notes
            </label>
            <textarea
              id="ver-notes"
              rows={3}
              value={versionNotes}
              onChange={(e) => setVersionNotes(e.target.value)}
              placeholder="Summarize geometry, CG, or propulsion changes..."
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVersionTarget(null)}
              className="min-h-[38px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              Save Snapshot
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
