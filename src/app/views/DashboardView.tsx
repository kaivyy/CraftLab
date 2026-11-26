import React, { useMemo, useState } from 'react';
import {
  Activity,
  Box,
  Calculator,
  Compass,
  Database,
  Flame,
  Gauge,
  Layers,
  Plus,
  Zap,
} from 'lucide-react';
import { useAppStore, type AppRoute } from '@/stores/useAppStore';
import {
  PROJECT_CATEGORY_LABELS,
  resolveProjectWorkspaceRoute,
  type ProjectCategory,
  type ProjectRecord,
  type ProjectWorkspaceRoute,
} from '@/types/project';
import { computeEngineDisplacementCc } from '@/modules/camshaft/camEngineLayout';
import type { ElectricMotorParams } from '@/modules/electric-motor/electricMotor';
import {
  CREATE_PROJECT_TOOLTIP_CONTENT,
  EmptyState,
  InfoTooltipButton,
  Modal,
  Panel,
  ProvenanceTag,
} from '@/components/ui/CadPrimitives';

interface StudioMeta {
  label: string;
  continueLabel: string;
}

const STUDIO_META: Record<ProjectWorkspaceRoute, StudioMeta> = {
  design: { label: 'Aircraft & Jet Studio', continueLabel: 'Continue in Design Studio' },
  piston_studio: { label: 'Piston ICE Studio', continueLabel: 'Continue in Piston Studio' },
  camshaft_studio: { label: 'Camshaft Studio', continueLabel: 'Continue in Camshaft Studio' },
  motor_studio: { label: 'Electric Motor Studio', continueLabel: 'Continue in Motor Studio' },
};

const MODEL_SOURCE_LABELS: Record<string, string> = {
  real_f22: 'F-22A Scale CAD',
  parametric_cad: 'Parametric Loft',
  f110_turbofan: 'Turbofan Dual-Spool',
  simple_microjet: 'Micro-Jet Brayton',
  piston_ice: 'Piston ICE',
  electric_motor: 'Electric Motor',
};

interface ActiveMetricTile {
  label: string;
  value: string;
  toneClass: string;
}

function formatDisplacementLabel(cc: number): string {
  return cc >= 995 ? `${(cc / 1000).toFixed(2)} L` : `${cc.toFixed(0)} cc`;
}

function getActiveProjectMetrics(
  proj: ProjectRecord,
  route: ProjectWorkspaceRoute,
  fallbackMotor: ElectricMotorParams
): ActiveMetricTile[] {
  if (route === 'camshaft_studio' && proj.camshaftData) {
    const cam = proj.camshaftData;
    const cc = computeEngineDisplacementCc(cam.boreMm, cam.strokeMm, cam.cylinderCount);
    return [
      { label: 'Displacement', value: `${cc.toFixed(1)} cc`, toneClass: 'text-[#F5F5F5]' },
      {
        label: 'Duration (In / Ex)',
        value: `${cam.intakeDurationAtCheckDegCA} / ${cam.exhaustDurationAtCheckDegCA} CA`,
        toneClass: 'text-[#00D9FF]',
      },
      {
        label: 'Peak Valve Lift',
        value: `${(cam.intakeCamLiftMm * cam.rockerArmRatio).toFixed(1)} mm`,
        toneClass: 'text-[#28C78A]',
      },
      { label: 'Snapshots', value: `${proj.versions.length}`, toneClass: 'text-[#F5F5F5]' },
    ];
  }

  if (route === 'piston_studio' && proj.pistonEngineData) {
    const pis = proj.pistonEngineData;
    const cc = computeEngineDisplacementCc(pis.boreMm, pis.strokeMm, pis.cylinderCount);
    return [
      { label: 'Displacement', value: formatDisplacementLabel(cc), toneClass: 'text-[#F5F5F5]' },
      {
        label: 'Bore x Stroke',
        value: `${pis.boreMm.toFixed(1)} x ${pis.strokeMm.toFixed(1)} mm`,
        toneClass: 'text-[#00D9FF]',
      },
      {
        label: 'Architecture',
        value: `${pis.cylinderCount}-Cyl ${pis.layout.toUpperCase()} | CR ${pis.compressionRatio.toFixed(1)}:1`,
        toneClass: 'text-[#28C78A]',
      },
      {
        label: 'Redline Speed',
        value: `${pis.redlineRpm.toLocaleString()} RPM`,
        toneClass: 'text-[#FF9B45]',
      },
    ];
  }

  if (route === 'motor_studio' && proj.electricMotorData) {
    const em = proj.electricMotorData;
    return [
      {
        label: 'Topology & Slots',
        value: `${em.statorSlots}s${em.poleCount}p ${em.topology}`,
        toneClass: 'text-[#00D9FF]',
      },
      {
        label: 'Bus Voltage',
        value: `${em.busVoltageV} V`,
        toneClass: 'text-[#F2B84B]',
      },
      {
        label: 'Motor Constant',
        value: `Kv ${em.kvRpmPerVolt} RPM/V`,
        toneClass: 'text-[#28C78A]',
      },
      {
        label: 'Snapshots',
        value: `${proj.versions.length}`,
        toneClass: 'text-[#F5F5F5]',
      },
    ];
  }

  if (route === 'piston_studio' || route === 'motor_studio' || proj.customParameters?.keySpec) {
    const keySpec = proj.customParameters?.keySpec
      ? String(proj.customParameters.keySpec)
      : `${fallbackMotor.statorSlots}s${fallbackMotor.poleCount}p | ${fallbackMotor.busVoltageV} V | Kv ${fallbackMotor.kvRpmPerVolt}`;
    return [
      { label: 'Configuration', value: keySpec, toneClass: 'text-[#00D9FF]' },
      { label: 'Target Studio', value: STUDIO_META[route].label, toneClass: 'text-[#F5F5F5]' },
      { label: 'Snapshots', value: `${proj.versions.length}`, toneClass: 'text-[#28C78A]' },
      {
        label: 'Last Updated',
        value: new Date(proj.updatedAt).toLocaleDateString(),
        toneClass: 'text-[#F5F5F5]',
      },
    ];
  }

  if (proj.aircraftData) {
    return [
      {
        label: 'Wingspan',
        value: `${proj.aircraftData.geometry.wingspanMm} mm`,
        toneClass: 'text-[#F5F5F5]',
      },
      {
        label: 'Overall Length',
        value: `${proj.aircraftData.geometry.overallLengthMm} mm`,
        toneClass: 'text-[#F5F5F5]',
      },
      {
        label: 'Propulsion',
        value: `${proj.aircraftData.propulsion.quantity}x ${proj.aircraftData.propulsion.ratedThrustNewtons} N`,
        toneClass: 'text-[#FF9B45]',
      },
      {
        label: 'Symmetry Lock',
        value: proj.aircraftData.geometry.symmetryLocked ? 'Locked (Z=0)' : 'Unlocked',
        toneClass: 'text-[#28C78A]',
      },
    ];
  }

  return [
    { label: 'Category', value: PROJECT_CATEGORY_LABELS[proj.category], toneClass: 'text-[#F5F5F5]' },
    { label: 'Module', value: proj.moduleId, toneClass: 'text-[#00D9FF]' },
    { label: 'Snapshots', value: `${proj.versions.length}`, toneClass: 'text-[#28C78A]' },
    {
      label: 'Last Updated',
      value: new Date(proj.updatedAt).toLocaleDateString(),
      toneClass: 'text-[#F5F5F5]',
    },
  ];
}

function summarizeProjectSpec(proj: ProjectRecord): string {
  if (proj.customParameters?.keySpec) {
    return String(proj.customParameters.keySpec);
  }
  if (proj.camshaftData) {
    const cam = proj.camshaftData;
    const cc = computeEngineDisplacementCc(cam.boreMm, cam.strokeMm, cam.cylinderCount);
    return `${cc.toFixed(1)} cc | ${cam.intakeDurationAtCheckDegCA}/${cam.exhaustDurationAtCheckDegCA} CA`;
  }
  if (proj.pistonEngineData) {
    const pis = proj.pistonEngineData;
    const cc = computeEngineDisplacementCc(pis.boreMm, pis.strokeMm, pis.cylinderCount);
    return `${formatDisplacementLabel(cc)} | ${pis.cylinderCount}-Cyl ${pis.layout.toUpperCase()}`;
  }
  if (proj.electricMotorData) {
    const em = proj.electricMotorData;
    return `${em.statorSlots}s${em.poleCount}p ${em.topology} | ${em.busVoltageV} V | Kv ${em.kvRpmPerVolt}`;
  }
  if (proj.aircraftData) {
    return `Span: ${proj.aircraftData.geometry.wingspanMm} mm | Length: ${proj.aircraftData.geometry.overallLengthMm} mm`;
  }
  return `Module: ${proj.moduleId}`;
}

export function DashboardView() {
  const {
    projects,
    activeProjectId,
    selectProject,
    setRoute,
    setProjectsSubTab,
    createProject,
    calcHistory,
    simulations,
    materials,
    components,
    activity,
    viewport,
    pistonEngineParams,
    camshaftParams,
    electricMotorParams,
  } = useAppStore();

  const [createOpen, setCreateOpen] = useState(false);
  const [projName, setProjName] = useState('');
  const [projCat, setProjCat] = useState<ProjectCategory>('rc_aircraft');
  const [projDesc, setProjDesc] = useState('');
  const [formError, setFormError] = useState('');

  const activeProjects = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const currentProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const activeStudioRoute: ProjectWorkspaceRoute = currentProject
    ? resolveProjectWorkspaceRoute(currentProject)
    : 'design';
  const activeMetrics = useMemo(
    () =>
      currentProject
        ? getActiveProjectMetrics(currentProject, activeStudioRoute, electricMotorParams)
        : [],
    [currentProject, activeStudioRoute, electricMotorParams]
  );

  const pistonDisplacementCc = computeEngineDisplacementCc(
    pistonEngineParams.boreMm,
    pistonEngineParams.strokeMm,
    pistonEngineParams.cylinderCount
  );

  const studioLaunchCards = [
    {
      id: 'design' as AppRoute,
      title: 'Aircraft & Jet Studio',
      icon: Compass,
      accentClass: 'text-[#00D9FF]',
      summary: `${MODEL_SOURCE_LABELS[viewport.modelSource] ?? viewport.modelSource} | Span ${currentProject?.aircraftData?.geometry.wingspanMm ?? 1450} mm`,
      detail: 'Parametric airframe loft, CG envelope, F110 dual-spool turbofan, and Brayton micro-jet CAD.',
      buttonLabel: 'Open Design Studio',
    },
    {
      id: 'piston_studio' as AppRoute,
      title: 'Piston ICE Studio',
      icon: Flame,
      accentClass: 'text-[#FF9B45]',
      summary: `${pistonEngineParams.cylinderCount}-Cyl ${pistonEngineParams.layout.toUpperCase()} | ${formatDisplacementLabel(pistonDisplacementCc)} | ${pistonEngineParams.redlineRpm.toLocaleString()} RPM`,
      detail: 'Live slider-crank kinematics, firing order, Otto/Diesel BMEP, and Real 3D CAD assemblies.',
      buttonLabel: 'Open Piston Studio',
    },
    {
      id: 'camshaft_studio' as AppRoute,
      title: 'Camshaft & Valvetrain',
      icon: Gauge,
      accentClass: 'text-[#28C78A]',
      summary: `${camshaftParams.cylinderCount}-Cyl | ${camshaftParams.intakeDurationAtCheckDegCA}/${camshaftParams.exhaustDurationAtCheckDegCA} CA | ${(camshaftParams.intakeCamLiftMm * camshaftParams.rockerArmRatio).toFixed(1)} mm lift`,
      detail: '2:1 crank-cam synchronization, follower kinematics, polar diagrams, and workshop export.',
      buttonLabel: 'Open Camshaft Studio',
    },
    {
      id: 'motor_studio' as AppRoute,
      title: 'Electric Motor Studio',
      icon: Zap,
      accentClass: 'text-[#F2B84B]',
      summary: `${electricMotorParams.statorSlots}s${electricMotorParams.poleCount}p | ${electricMotorParams.busVoltageV} V | Kv ${electricMotorParams.kvRpmPerVolt}`,
      detail: 'Slot/pole cogging LCM, Steinmetz core losses, I2R copper thermal load, and rotor speed.',
      buttonLabel: 'Open Motor Studio',
    },
  ];

  const coreTools: Array<{
    route: AppRoute;
    label: string;
    stat: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }> = [
    {
      route: 'calculator',
      label: 'Calculator',
      stat: `${calcHistory.length} saved`,
      icon: Calculator,
      accentClass: 'text-[#00D9FF]',
    },
    {
      route: 'simulation',
      label: 'Simulations',
      stat: `${simulations.length} runs`,
      icon: Activity,
      accentClass: 'text-[#28C78A]',
    },
    {
      route: 'materials',
      label: 'Materials',
      stat: `${materials.length} alloys`,
      icon: Database,
      accentClass: 'text-[#FF9B45]',
    },
    {
      route: 'components',
      label: 'Components',
      stat: `${components.length} items`,
      icon: Box,
      accentClass: 'text-[#F2B84B]',
    },
  ];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) {
      setFormError('Enter a project name before creating.');
      return;
    }
    setFormError('');
    const created = await createProject(projName, projCat, projDesc);
    setProjName('');
    setProjDesc('');
    setCreateOpen(false);
    setRoute(resolveProjectWorkspaceRoute(created));
  };

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      {/* Workspace Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#292929] pb-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#F5F5F5]">
            Engineering Workspace
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Resume your active studio workspace, jump into 3D solvers, or track local engineering sessions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              title="Buat proyek baru tersimpan per-proyek di IndexedDB lokal"
              className="min-h-[40px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] hover:bg-[#33E1FF] transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New Engineering Project</span>
            </button>
            <InfoTooltipButton label="Info Create Project" {...CREATE_PROJECT_TOOLTIP_CONTENT} />
          </div>
          <button
            type="button"
            onClick={() => {
              setProjectsSubTab('templates');
              setRoute('projects');
            }}
            className="min-h-[40px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#292929] text-[#F5F5F5] font-medium text-xs rounded-[2px] hover:border-[#00D9FF]/60 transition-colors"
          >
            <Layers className="w-4 h-4 text-[#00D9FF]" aria-hidden="true" />
            <span>Browse 3D Templates</span>
          </button>
        </div>
      </div>

      {/* Primary Asymmetric Grid: Workspace Launchpad (left 8 cols) + Live Session Records (right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-4">
          {/* Active Workspace Spotlight (Adapts to Aircraft, Piston ICE, Camshaft & E-Motor) */}
          <Panel
            title="Active Workspace"
            subtitle={
              currentProject
                ? `${PROJECT_CATEGORY_LABELS[currentProject.category]} | Target: ${STUDIO_META[activeStudioRoute].label}`
                : 'No active project selected'
            }
            action={currentProject ? <ProvenanceTag provenance="theoretical" compact /> : undefined}
          >
            {!currentProject ? (
              <EmptyState
                title="No active workspace loaded"
                description="Create a blank project or launch one of the 3D engineering templates in Projects Registry."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                    >
                      Create First Project
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProjectsSubTab('templates');
                        setRoute('projects');
                      }}
                      className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]/60"
                    >
                      Browse 3D Templates
                    </button>
                  </div>
                }
              />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[#F5F5F5] break-words">
                        {currentProject.name}
                      </span>
                      {currentProject.isExample && (
                        <span className="border border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B] text-2xs px-1.5 py-0.5 rounded-[2px]">
                          Example Project
                        </span>
                      )}
                      {currentProject.linkedCamToPiston && (
                        <span className="border border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A] text-2xs px-1.5 py-0.5 rounded-[2px]">
                          Cam-Piston Linked
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-1 line-clamp-2 leading-relaxed">
                      {currentProject.description}
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {activeMetrics.map((m) => (
                    <div
                      key={m.label}
                      className="bg-[#171717] border border-[#292929] px-2.5 py-2 rounded-[2px] min-w-0"
                    >
                      <dt className="text-caption text-[#A1A1AA] truncate">{m.label}</dt>
                      <dd className={`font-mono-num text-xs font-semibold mt-0.5 truncate ${m.toneClass}`}>
                        {m.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRoute(activeStudioRoute)}
                    className="min-h-[40px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] hover:bg-[#33E1FF] transition-colors"
                  >
                    <Compass className="w-4 h-4" aria-hidden="true" />
                    <span>{STUDIO_META[activeStudioRoute].continueLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProjectsSubTab('my_projects');
                      setRoute('projects');
                    }}
                    className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#171717] border border-[#292929] hover:border-[#00D9FF]/60 text-xs text-[#F5F5F5] rounded-[2px] transition-colors"
                  >
                    Manage in Projects
                  </button>
                </div>
              </div>
            )}
          </Panel>

          {/* Direct 3D Studio Launchers */}
          <Panel
            title="3D Engineering Studios"
            subtitle="Jump directly into interactive 3D CAD and live physics workspaces"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {studioLaunchCards.map((studio) => {
                const Icon = studio.icon;
                const isActiveStudio = currentProject && activeStudioRoute === studio.id;
                return (
                  <div
                    key={studio.id}
                    className={`bg-[#171717] border rounded-[2px] p-3 flex flex-col justify-between gap-2.5 transition-colors ${
                      isActiveStudio ? 'border-[#00D9FF]/60' : 'border-[#292929] hover:border-[#3A3A3A]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5F5F5]">
                          <Icon className={`w-4 h-4 shrink-0 ${studio.accentClass}`} aria-hidden="true" />
                          <span>{studio.title}</span>
                        </span>
                        {isActiveStudio && (
                          <span className="text-2xs px-1.5 py-0.5 border border-[#00D9FF]/40 bg-[#00D9FF]/10 text-[#00D9FF] rounded-[2px] shrink-0">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="font-mono-num text-caption text-[#00D9FF] truncate">
                        {studio.summary}
                      </div>
                      <p className="text-caption text-[#A1A1AA] leading-relaxed">{studio.detail}</p>
                    </div>
                    <div className="pt-1.5 border-t border-[#292929]">
                      <button
                        type="button"
                        onClick={() => setRoute(studio.id)}
                        className="w-full min-h-[40px] cursor-pointer px-2.5 py-1.5 bg-[#0D0D0D] border border-[#292929] hover:border-[#00D9FF] text-xs font-medium text-[#F5F5F5] rounded-[2px] transition-colors"
                      >
                        {studio.buttonLabel}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* Compact Recent Projects (max 3 items; full CRUD & templates live in Projects Registry) */}
          <Panel
            title="Recent Projects"
            subtitle={`Showing ${Math.min(activeProjects.length, 3)} of ${activeProjects.length} active IndexedDB workspace${activeProjects.length === 1 ? '' : 's'}`}
            action={
              <button
                type="button"
                onClick={() => {
                  setProjectsSubTab('my_projects');
                  setRoute('projects');
                }}
                className="min-h-[32px] cursor-pointer text-xs text-[#00D9FF] hover:underline"
              >
                Manage All ({activeProjects.length})
              </button>
            }
          >
            {activeProjects.length === 0 ? (
              <EmptyState
                title="No active projects"
                description="Create a new project or restore an archived workspace in Projects Registry."
                action={
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                  >
                    Create First Project
                  </button>
                }
              />
            ) : (
              <div className="divide-y divide-[#292929]">
                {activeProjects.slice(0, 3).map((proj) => {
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
                            <span className="border border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B] text-2xs px-1.5 py-0.5 rounded-[2px]">
                              Example
                            </span>
                          )}
                          <span className="border border-[#292929] bg-[#0D0D0D] text-[#A1A1AA] text-2xs px-1.5 py-0.5 rounded-[2px]">
                            {PROJECT_CATEGORY_LABELS[proj.category]}
                          </span>
                        </div>
                        <div className="font-mono-num text-caption text-[#A1A1AA] mt-1 flex items-center gap-3 flex-wrap">
                          <span>Snapshots: {proj.versions.length}</span>
                          <span className="text-[#00D9FF]">{summarizeProjectSpec(proj)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            selectProject(proj.id);
                            setRoute(resolveProjectWorkspaceRoute(proj));
                          }}
                          className="min-h-[38px] cursor-pointer px-3 py-1 bg-[#171717] border border-[#292929] hover:border-[#00D9FF] text-xs text-[#F5F5F5] rounded-[2px] transition-colors"
                        >
                          {isCurrent ? 'Continue' : 'Open'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        {/* Right Column: Engineering Core Shortcuts + Live Session Records */}
        <div className="lg:col-span-4 space-y-4">
          <Panel
            title="Engineering Core"
            subtitle="Formula solver, sweeps, materials, and parts"
          >
            <div className="grid grid-cols-2 gap-2">
              {coreTools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.route}
                    type="button"
                    onClick={() => setRoute(tool.route)}
                    className="min-h-[44px] cursor-pointer bg-[#171717] border border-[#292929] hover:border-[#00D9FF]/60 rounded-[2px] p-2.5 text-left transition-colors"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5F5F5]">
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${tool.accentClass}`} aria-hidden="true" />
                      <span className="truncate">{tool.label}</span>
                    </div>
                    <div className="font-mono-num text-caption text-[#A1A1AA] mt-0.5 truncate">
                      {tool.stat}
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>

          {/* Recently Used Calculators */}
          <Panel
            title="Recent Calculations"
            action={
              <button
                type="button"
                onClick={() => setRoute('calculator')}
                className="min-h-[32px] cursor-pointer text-xs text-[#00D9FF] hover:underline"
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
                    className="min-h-[38px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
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
                className="min-h-[32px] cursor-pointer text-xs text-[#00D9FF] hover:underline"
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
                    className="min-h-[38px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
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
                      <span className="font-mono-num text-caption text-[#28C78A]">{sim.durationMs} ms</span>
                    </div>
                    <div className="text-caption text-[#A1A1AA] mt-0.5 truncate">{sim.method}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Workspace Activity Log */}
          <Panel
            title="Workspace Activity"
            subtitle={`${projects.length} project${projects.length === 1 ? '' : 's'} stored in IndexedDB`}
            action={
              <button
                type="button"
                onClick={() => {
                  setProjectsSubTab('my_projects');
                  setRoute('projects');
                }}
                className="min-h-[32px] cursor-pointer text-xs text-[#00D9FF] hover:underline"
              >
                Registry
              </button>
            }
          >
            {activity.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">
                No recorded project mutations yet. Creating, duplicating, renaming, or snapshotting a project logs real activity here.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {activity.slice(0, 5).map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[#F5F5F5] font-medium">{item.projectName}: </span>
                      <span className="text-[#A1A1AA]">{item.action}</span>
                    </div>
                    <span className="font-mono-num text-2xs text-[#A1A1AA] shrink-0">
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
          <div className="bg-[#0D0D0D] border border-[#00D9FF]/35 rounded-[2px] px-2.5 py-2 text-caption text-[#D4D4D4] leading-relaxed">
            Kategori proyek menentukan studio 3D yang terbuka otomatis dan menyimpan parameter domain proyek secara terpisah di IndexedDB browser.
          </div>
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
              className="min-h-[38px] cursor-pointer px-3 py-1.5 border border-[#292929] bg-[#171717] text-xs text-[#D4D4D4] rounded-[2px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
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
