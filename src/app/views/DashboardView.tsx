import React, { useState } from 'react';
import {
  Activity,
  Box,
  Calculator,
  Compass,
  FolderKanban,
  Layers,
  Plus,
} from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { PROJECT_CATEGORY_LABELS, type ProjectCategory } from '@/types/project';
import { ENGINEERING_MODULES } from '@/modules/registry';
import { EmptyState, Modal, Panel, ProvenanceTag } from '@/components/ui/CadPrimitives';
import { ExampleProjectsGallery } from '@/components/ExampleProjectsGallery';

export function DashboardView() {
  const {
    projects,
    activeProjectId,
    selectProject,
    setRoute,
    createProject,
    calcHistory,
    simulations,
    components,
    activity,
  } = useAppStore();

  const [createOpen, setCreateOpen] = useState(false);
  const [projName, setProjName] = useState('');
  const [projCat, setProjCat] = useState<ProjectCategory>('rc_aircraft');
  const [projDesc, setProjDesc] = useState('');
  const [formError, setFormError] = useState('');

  const activeProjects = projects.filter((p) => !p.archived);
  const currentProject = projects.find((p) => p.id === activeProjectId);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) {
      setFormError('Enter a project name before creating.');
      return;
    }
    setFormError('');
    await createProject(projName, projCat, projDesc);
    setProjName('');
    setProjDesc('');
    setCreateOpen(false);
    setRoute(projCat === 'rc_aircraft' || projCat === 'jet_propulsion' ? 'design' : 'projects');
  };

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      {/* Workspace Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#292929] pb-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#F5F5F5]">
            Engineering Workspace
          </h1>
          <p className="text-xs text-[#8A8A8A] mt-0.5">
            Modular CAD, scientific calculation engine, and local IndexedDB project repository.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] hover:bg-[#33E1FF]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Engineering Project</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('design')}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#292929] text-[#F5F5F5] font-medium text-xs rounded-[2px] hover:border-[#00D9FF]/60"
          >
            <Compass className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
            <span>Open 3D Design Studio</span>
          </button>
        </div>
      </div>

      {/* Primary Asymmetric Grid: Active Project Focus (left 8 cols) + Engineering Core Status (right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-4">
          {/* Active & Recent Projects */}
          <Panel
            title="Active & Recent Projects"
            subtitle={`${activeProjects.length} active workspace${activeProjects.length === 1 ? '' : 's'} stored locally in IndexedDB`}
            action={
              <button
                type="button"
                onClick={() => setRoute('projects')}
                className="text-xs text-[#00D9FF] hover:underline"
              >
                Manage All
              </button>
            }
          >
            {activeProjects.length === 0 ? (
              <EmptyState
                title="No active projects"
                description="Create a new engineering project or restore an archived project from the Projects registry."
                action={
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="min-h-[38px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                  >
                    Create First Project
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-[#292929]">
                {activeProjects.slice(0, 5).map((proj) => {
                  const isCurrent = proj.id === activeProjectId;
                  return (
                    <div
                      key={proj.id}
                      className={`py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        isCurrent ? 'bg-[#171717]/60 -mx-3 px-3' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-[#F5F5F5] truncate">
                            {proj.name}
                          </span>
                          {proj.isExample && (
                            <span className="border border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B] text-[10px] px-1.5 py-0.5 rounded-[2px]">
                              Example Project
                            </span>
                          )}
                          <span className="border border-[#292929] bg-[#0D0D0D] text-[#8A8A8A] text-[10px] px-1.5 py-0.5 rounded-[2px]">
                            {PROJECT_CATEGORY_LABELS[proj.category]}
                          </span>
                        </div>
                        <p className="text-xs text-[#8A8A8A] mt-0.5 line-clamp-1">
                          {proj.description}
                        </p>
                        <div className="font-mono-num text-[11px] text-[#8A8A8A] mt-1 flex items-center gap-3 flex-wrap">
                          <span>Versions: {proj.versions.length}</span>
                          {proj.customParameters?.keySpec ? (
                            <span className="text-[#00D9FF]">{proj.customParameters.keySpec}</span>
                          ) : (
                            proj.aircraftData && (
                              <span>
                                Span: {proj.aircraftData.geometry.wingspanMm} mm | Length:{' '}
                                {proj.aircraftData.geometry.overallLengthMm} mm
                              </span>
                            )
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            selectProject(proj.id);
                            const src = proj.customParameters?.modelSource;
                            setRoute(
                              src === 'piston_ice'
                                ? 'piston_studio'
                                : src === 'electric_motor'
                                  ? 'motor_studio'
                                  : 'design'
                            );
                          }}
                          className="min-h-[36px] px-2.5 py-1 bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-xs text-[#F5F5F5] rounded-[2px]"
                        >
                          {isCurrent ? 'Continue in Studio' : 'Load in Studio'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* Ready-to-Open Scientific 3D Examples (Aircraft, Turbofans, Micro-Jets, Piston V1-V12 & E-Motors) */}
          <ExampleProjectsGallery />

          {/* Engineering Module Architecture Matrix */}
          <Panel
            title="Modular Engineering Core Categories"
            subtitle="Aircraft is the first domain module built on the shared Formula, Unit, Material, and Persistence Core"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ENGINEERING_MODULES.map((mod) => (
                <div
                  key={mod.id}
                  className="bg-[#171717] border border-[#292929] rounded-[2px] p-2.5 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F5F5F5]">{mod.name}</span>
                      <span
                        className={`text-[10px] font-mono-num px-1.5 py-0.5 border rounded-[2px] ${
                          mod.status === 'active'
                            ? 'border-[#28C78A]/40 text-[#28C78A] bg-[#28C78A]/10'
                            : 'border-[#8A8A8A]/40 text-[#8A8A8A] bg-[#111111]'
                        }`}
                      >
                        {mod.status === 'active' ? `v${mod.version}` : 'Interface Ready'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8A8A8A] mt-1 leading-relaxed">
                      {mod.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-1.5 border-t border-[#292929]">
                    <span className="text-[10px] text-[#8A8A8A]">
                      Core: {mod.coreInterfacesUsed.slice(0, 3).join(', ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setProjCat(mod.category);
                        setCreateOpen(true);
                      }}
                      className="text-[11px] text-[#00D9FF] hover:underline"
                    >
                      Create Project
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        {/* Right Column: Live Session Records (No fabricated data) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Active Project Quick Readout */}
          {currentProject?.aircraftData && (
            <Panel
              title="Loaded Aircraft Baseline"
              subtitle={currentProject.name}
              action={<ProvenanceTag provenance="theoretical" compact />}
            >
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#171717] border border-[#292929] p-2 rounded-[2px]">
                  <dt className="text-[11px] text-[#8A8A8A]">Wingspan</dt>
                  <dd className="font-mono-num text-sm font-semibold text-[#F5F5F5]">
                    {currentProject.aircraftData.geometry.wingspanMm} mm
                  </dd>
                </div>
                <div className="bg-[#171717] border border-[#292929] p-2 rounded-[2px]">
                  <dt className="text-[11px] text-[#8A8A8A]">Overall Length</dt>
                  <dd className="font-mono-num text-sm font-semibold text-[#F5F5F5]">
                    {currentProject.aircraftData.geometry.overallLengthMm} mm
                  </dd>
                </div>
                <div className="bg-[#171717] border border-[#292929] p-2 rounded-[2px]">
                  <dt className="text-[11px] text-[#8A8A8A]">Propulsion</dt>
                  <dd className="font-mono-num text-xs font-semibold text-[#FF9B45] truncate">
                    {currentProject.aircraftData.propulsion.quantity}x{' '}
                    {currentProject.aircraftData.propulsion.ratedThrustNewtons} N
                  </dd>
                </div>
                <div className="bg-[#171717] border border-[#292929] p-2 rounded-[2px]">
                  <dt className="text-[11px] text-[#8A8A8A]">Symmetry Lock</dt>
                  <dd className="font-mono-num text-xs font-semibold text-[#28C78A]">
                    {currentProject.aircraftData.geometry.symmetryLocked ? 'Locked (Z=0)' : 'Unlocked'}
                  </dd>
                </div>
              </dl>
            </Panel>
          )}

          {/* Recently Used Calculators */}
          <Panel
            title="Recent Calculations"
            action={
              <button
                type="button"
                onClick={() => setRoute('calculator')}
                className="text-xs text-[#00D9FF] hover:underline"
              >
                Open Calculator
              </button>
            }
          >
            {calcHistory.length === 0 ? (
              <EmptyState
                title="No calculations saved yet"
                description="Run a formula in the Engineering Calculator to record unit-checked results here."
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('calculator')}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
                  >
                    <Calculator className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
                    <span>Run Formula</span>
                  </button>
                }
              />
            ) : (
              <ul className="space-y-2">
                {calcHistory.slice(0, 4).map((entry) => (
                  <li
                    key={entry.id}
                    className="bg-[#171717] border border-[#292929] rounded-[2px] px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#F5F5F5] truncate">{entry.formulaName}</span>
                      <ProvenanceTag provenance={entry.provenance} compact />
                    </div>
                    <div className="font-mono-num text-[#00D9FF] mt-1">
                      {entry.resultValue.toPrecision(4)} {entry.resultUnit}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Recent Simulation Reports */}
          <Panel
            title="Recent Simulation Reports"
            action={
              <button
                type="button"
                onClick={() => setRoute('simulation')}
                className="text-xs text-[#00D9FF] hover:underline"
              >
                Simulation Center
              </button>
            }
          >
            {simulations.length === 0 ? (
              <EmptyState
                title="No simulations executed in this session"
                description="Execute parametric sweeps, CG scenarios, or vertex symmetry audits in the Simulation Center."
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('simulation')}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
                  >
                    <Activity className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
                    <span>Open Simulation Center</span>
                  </button>
                }
              />
            ) : (
              <ul className="space-y-2">
                {simulations.slice(0, 4).map((sim) => (
                  <li
                    key={sim.id}
                    className="bg-[#171717] border border-[#292929] rounded-[2px] px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#F5F5F5] truncate">{sim.title}</span>
                      <span className="font-mono-num text-[11px] text-[#28C78A]">{sim.durationMs} ms</span>
                    </div>
                    <div className="text-[11px] text-[#8A8A8A] mt-0.5 truncate">{sim.method}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Saved Components & Project Activity */}
          <Panel
            title="Saved Components & Activity"
            action={
              <button
                type="button"
                onClick={() => setRoute('components')}
                className="text-xs text-[#00D9FF] hover:underline"
              >
                Library ({components.length})
              </button>
            }
          >
            <div className="flex items-center gap-3 text-xs text-[#8A8A8A] mb-3 pb-2 border-b border-[#292929]">
              <span className="inline-flex items-center gap-1">
                <Box className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
                <strong className="font-mono-num text-[#F5F5F5]">{components.length}</strong> catalog items
              </span>
              <span className="inline-flex items-center gap-1">
                <FolderKanban className="w-3.5 h-3.5 text-[#FF9B45]" aria-hidden="true" />
                <strong className="font-mono-num text-[#F5F5F5]">{projects.length}</strong> stored projects
              </span>
            </div>

            {activity.length === 0 ? (
              <p className="text-xs text-[#8A8A8A]">
                No recorded project mutations yet. Creating, duplicating, renaming, or snapshotting a project logs real activity here.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {activity.slice(0, 5).map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[#F5F5F5] font-medium">{item.projectName}: </span>
                      <span className="text-[#8A8A8A]">{item.action}</span>
                    </div>
                    <span className="font-mono-num text-[10px] text-[#8A8A8A] shrink-0">
                      {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {/* Create Project Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create New Engineering Project">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label htmlFor="dash-proj-name" className="block text-xs font-medium text-[#D4D4D4] mb-1">
              Project Name
            </label>
            <input
              id="dash-proj-name"
              type="text"
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="e.g. Twin-EDF 1600mm Airframe Rev A"
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5] focus:border-[#00D9FF]"
            />
          </div>
          <div>
            <label htmlFor="dash-proj-cat" className="block text-xs font-medium text-[#D4D4D4] mb-1">
              Engineering Category
            </label>
            <select
              id="dash-proj-cat"
              value={projCat}
              onChange={(e) => setProjCat(e.target.value as ProjectCategory)}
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
            <label htmlFor="dash-proj-desc" className="block text-xs font-medium text-[#D4D4D4] mb-1">
              Engineering Objective / Notes
            </label>
            <textarea
              id="dash-proj-desc"
              rows={3}
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder="Document target requirements, design envelope, or assumptions..."
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5]"
            />
          </div>
          {formError && (
            <p role="alert" className="text-xs text-[#EF5350]">
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[38px] px-3 py-1.5 border border-[#292929] bg-[#171717] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Workspace</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
