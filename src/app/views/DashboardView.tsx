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
import { resolveEffectiveRockerRatio } from '@/modules/camshaft/camValvetrainKinematics';
import type { ElectricMotorParams } from '@/modules/electric-motor/electricMotor';
import { getCreateProjectTooltipContent, useLanguage } from '@/core/i18n';
import {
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
  fallbackMotor: ElectricMotorParams,
  language: 'en' | 'id' = 'en'
): ActiveMetricTile[] {
  const tr = (en: string, id: string) => (language === 'id' ? id : en);
  if (route === 'camshaft_studio' && proj.camshaftData) {
    const cam = proj.camshaftData;
    const cc = computeEngineDisplacementCc(cam.boreMm, cam.strokeMm, cam.cylinderCount);
    return [
      { label: tr('Displacement', 'Kapasitas'), value: `${cc.toFixed(1)} cc`, toneClass: 'text-[#F5F5F5]' },
      {
        label: tr('Duration (In / Ex)', 'Durasi (In / Ex)'),
        value: `${cam.intakeDurationAtCheckDegCA} / ${cam.exhaustDurationAtCheckDegCA} CA`,
        toneClass: 'text-[#00D9FF]',
      },
      {
        label: tr('Peak Valve Lift', 'Lift Klep Puncak'),
        value: `${Math.max(0, cam.intakeCamLiftMm * resolveEffectiveRockerRatio(cam) - cam.valveLashMm).toFixed(1)} mm`,
        toneClass: 'text-[#28C78A]',
      },
      { label: tr('Snapshots', 'Snapshot'), value: `${proj.versions.length}`, toneClass: 'text-[#F5F5F5]' },
    ];
  }

  if (route === 'piston_studio' && proj.pistonEngineData) {
    const pis = proj.pistonEngineData;
    const cc = computeEngineDisplacementCc(pis.boreMm, pis.strokeMm, pis.cylinderCount);
    return [
      { label: tr('Displacement', 'Kapasitas'), value: formatDisplacementLabel(cc), toneClass: 'text-[#F5F5F5]' },
      {
        label: tr('Bore x Stroke', 'Diameter x Langkah'),
        value: `${pis.boreMm.toFixed(1)} x ${pis.strokeMm.toFixed(1)} mm`,
        toneClass: 'text-[#00D9FF]',
      },
      {
        label: tr('Architecture', 'Arsitektur'),
        value: `${pis.cylinderCount}-Cyl ${pis.layout.toUpperCase()} | CR ${pis.compressionRatio.toFixed(1)}:1`,
        toneClass: 'text-[#28C78A]',
      },
      {
        label: tr('Redline Speed', 'Batas Redline'),
        value: `${pis.redlineRpm.toLocaleString()} RPM`,
        toneClass: 'text-[#FF9B45]',
      },
    ];
  }

  if (route === 'motor_studio' && proj.electricMotorData) {
    const em = proj.electricMotorData;
    return [
      {
        label: tr('Topology & Slots', 'Topologi & Slot'),
        value: `${em.statorSlots}s${em.poleCount}p ${em.topology}`,
        toneClass: 'text-[#00D9FF]',
      },
      {
        label: tr('Bus Voltage', 'Tegangan Bus'),
        value: `${em.busVoltageV} V`,
        toneClass: 'text-[#F2B84B]',
      },
      {
        label: tr('Motor Constant', 'Konstanta Motor'),
        value: `Kv ${em.kvRpmPerVolt} RPM/V`,
        toneClass: 'text-[#28C78A]',
      },
      {
        label: tr('Snapshots', 'Snapshot'),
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
      { label: tr('Configuration', 'Konfigurasi'), value: keySpec, toneClass: 'text-[#00D9FF]' },
      { label: tr('Target Studio', 'Studio Target'), value: STUDIO_META[route].label, toneClass: 'text-[#F5F5F5]' },
      { label: tr('Snapshots', 'Snapshot'), value: `${proj.versions.length}`, toneClass: 'text-[#28C78A]' },
      {
        label: tr('Last Updated', 'Terakhir Diperbarui'),
        value: new Date(proj.updatedAt).toLocaleDateString(),
        toneClass: 'text-[#F5F5F5]',
      },
    ];
  }

  if (proj.aircraftData) {
    return [
      {
        label: tr('Wingspan', 'Rentang Sayap'),
        value: `${proj.aircraftData.geometry.wingspanMm} mm`,
        toneClass: 'text-[#F5F5F5]',
      },
      {
        label: tr('Overall Length', 'Panjang Total'),
        value: `${proj.aircraftData.geometry.overallLengthMm} mm`,
        toneClass: 'text-[#F5F5F5]',
      },
      {
        label: tr('Propulsion', 'Propulsi'),
        value: `${proj.aircraftData.propulsion.quantity}x ${proj.aircraftData.propulsion.ratedThrustNewtons} N`,
        toneClass: 'text-[#FF9B45]',
      },
      {
        label: tr('Symmetry Lock', 'Kunci Simetri'),
        value: proj.aircraftData.geometry.symmetryLocked
          ? tr('Locked (Z=0)', 'Terkunci (Z=0)')
          : tr('Unlocked', 'Terbuka'),
        toneClass: 'text-[#28C78A]',
      },
    ];
  }

  return [
    { label: tr('Category', 'Kategori'), value: PROJECT_CATEGORY_LABELS[proj.category], toneClass: 'text-[#F5F5F5]' },
    { label: tr('Module', 'Modul'), value: proj.moduleId, toneClass: 'text-[#00D9FF]' },
    { label: tr('Snapshots', 'Snapshot'), value: `${proj.versions.length}`, toneClass: 'text-[#28C78A]' },
    {
      label: tr('Last Updated', 'Terakhir Diperbarui'),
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
  const { language, t } = useLanguage();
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

  const createProjectTooltip = useMemo(
    () => getCreateProjectTooltipContent(language),
    [language]
  );

  const activeProjects = useMemo(() => projects.filter((p) => !p.archived), [projects]);
  const currentProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const activeStudioRoute: ProjectWorkspaceRoute = currentProject
    ? resolveProjectWorkspaceRoute(currentProject)
    : 'design';
  const activeMetrics = useMemo(
    () =>
      currentProject
        ? getActiveProjectMetrics(currentProject, activeStudioRoute, electricMotorParams, language)
        : [],
    [currentProject, activeStudioRoute, electricMotorParams, language]
  );

  const pistonDisplacementCc = computeEngineDisplacementCc(
    pistonEngineParams.boreMm,
    pistonEngineParams.strokeMm,
    pistonEngineParams.cylinderCount
  );

  const studioLaunchCards = [
    {
      id: 'design' as AppRoute,
      title: t('Aircraft & Jet Studio', 'Studio Pesawat & Jet'),
      icon: Compass,
      accentClass: 'text-[#00D9FF]',
      summary: `${MODEL_SOURCE_LABELS[viewport.modelSource] ?? viewport.modelSource} | ${t('Span', 'Bentang')} ${currentProject?.aircraftData?.geometry.wingspanMm ?? 1450} mm`,
      detail: t(
        'Parametric airframe loft, CG envelope, F110 dual-spool turbofan, and Brayton micro-jet CAD.',
        'Loft rangka pesawat parametrik, selubung CG, turbofan F110 dua-spool, dan CAD mikro-jet Brayton.'
      ),
      buttonLabel: t('Open Design Studio', 'Buka Studio Desain'),
    },
    {
      id: 'piston_studio' as AppRoute,
      title: t('Piston ICE Studio', 'Studio Mesin Piston'),
      icon: Flame,
      accentClass: 'text-[#FF9B45]',
      summary: `${pistonEngineParams.cylinderCount}-Cyl ${pistonEngineParams.layout.toUpperCase()} | ${formatDisplacementLabel(pistonDisplacementCc)} | ${pistonEngineParams.redlineRpm.toLocaleString()} RPM`,
      detail: t(
        'Live slider-crank kinematics, firing order, Otto/Diesel BMEP, and Real 3D CAD assemblies.',
        'Kinematika slider-crank langsung, urutan pengapian, BMEP Otto/Diesel, dan rakitan CAD 3D nyata.'
      ),
      buttonLabel: t('Open Piston Studio', 'Buka Studio Piston'),
    },
    {
      id: 'camshaft_studio' as AppRoute,
      title: t('Camshaft & Valvetrain', 'Camshaft & Mekanisme Katup'),
      icon: Gauge,
      accentClass: 'text-[#28C78A]',
      summary: `${camshaftParams.cylinderCount}-Cyl | ${camshaftParams.intakeDurationAtCheckDegCA}/${camshaftParams.exhaustDurationAtCheckDegCA} CA | ${Math.max(0, camshaftParams.intakeCamLiftMm * resolveEffectiveRockerRatio(camshaftParams) - camshaftParams.valveLashMm).toFixed(1)} mm lift`,
      detail: t(
        '2:1 crank-cam synchronization, follower kinematics, polar diagrams, and workshop export.',
        'Sinkronisasi kruk-noken 2:1, kinematika follower, diagram polar, dan ekspor bengkel.'
      ),
      buttonLabel: t('Open Camshaft Studio', 'Buka Studio Camshaft'),
    },
    {
      id: 'motor_studio' as AppRoute,
      title: t('Electric Motor Studio', 'Studio Motor Listrik'),
      icon: Zap,
      accentClass: 'text-[#F2B84B]',
      summary: `${electricMotorParams.statorSlots}s${electricMotorParams.poleCount}p | ${electricMotorParams.busVoltageV} V | Kv ${electricMotorParams.kvRpmPerVolt}`,
      detail: t(
        'Slot/pole cogging LCM, Steinmetz core losses, I²R copper thermal load, and rotor speed.',
        'KPK cogging slot/kutub, rugi inti Steinmetz, beban termal tembaga I²R, dan kecepatan rotor.'
      ),
      buttonLabel: t('Open Motor Studio', 'Buka Studio Motor'),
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
      label: t('Calculator', 'Kalkulator'),
      stat: `${calcHistory.length} ${t('saved', 'tersimpan')}`,
      icon: Calculator,
      accentClass: 'text-[#00D9FF]',
    },
    {
      route: 'simulation',
      label: t('Simulations', 'Simulasi'),
      stat: `${simulations.length} ${t('runs', 'simulasi')}`,
      icon: Activity,
      accentClass: 'text-[#28C78A]',
    },
    {
      route: 'materials',
      label: t('Materials', 'Material'),
      stat: `${materials.length} ${t('alloys', 'paduan')}`,
      icon: Database,
      accentClass: 'text-[#FF9B45]',
    },
    {
      route: 'components',
      label: t('Components', 'Komponen'),
      stat: `${components.length} ${t('items', 'item')}`,
      icon: Box,
      accentClass: 'text-[#F2B84B]',
    },
  ];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) {
      setFormError(t('Enter a project name before creating.', 'Masukkan nama proyek terlebih dahulu.'));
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
            {t('Engineering Workspace', 'Ruang Kerja Rekayasa')}
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            {t(
              'Resume your active studio workspace, jump into 3D solvers, or track local engineering sessions.',
              'Lanjutkan ruang kerja studio aktif, masuk ke solver 3D, atau pantau sesi rekayasa lokal.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              title={t(
                'Create a new isolated project stored in local IndexedDB',
                'Buat proyek baru tersimpan per-proyek di IndexedDB lokal'
              )}
              className="min-h-[40px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px] hover:bg-[#33E1FF] transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t('New Engineering Project', 'Proyek Rekayasa Baru')}</span>
            </button>
            <InfoTooltipButton
              label={t('About Create Project', 'Info Buat Proyek')}
              {...createProjectTooltip}
            />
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
            <span>{t('Browse 3D Templates', 'Jelajahi Templat 3D')}</span>
          </button>
        </div>
      </div>

      {/* Primary Asymmetric Grid: Workspace Launchpad (left 8 cols) + Live Session Records (right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-4">
          {/* Active Workspace Spotlight (Adapts to Aircraft, Piston ICE, Camshaft & E-Motor) */}
          <Panel
            title={t('Active Workspace', 'Ruang Kerja Aktif')}
            subtitle={
              currentProject
                ? `${PROJECT_CATEGORY_LABELS[currentProject.category]} | ${t('Target', 'Target')}: ${STUDIO_META[activeStudioRoute].label}`
                : t('No active project selected', 'Belum ada proyek aktif dipilih')
            }
            action={currentProject ? <ProvenanceTag provenance="theoretical" compact /> : undefined}
          >
            {!currentProject ? (
              <EmptyState
                title={t('No active workspace loaded', 'Belum ada ruang kerja aktif')}
                description={t(
                  'Create a blank project or launch one of the 3D engineering templates in Projects Registry.',
                  'Buat proyek kosong atau buka salah satu templat rekayasa 3D di Registri Proyek.'
                )}
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                    >
                      {t('Create First Project', 'Buat Proyek Pertama')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProjectsSubTab('templates');
                        setRoute('projects');
                      }}
                      className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]/60"
                    >
                      {t('Browse 3D Templates', 'Jelajahi Templat 3D')}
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
                          {t('Example Project', 'Proyek Contoh')}
                        </span>
                      )}
                      {currentProject.linkedCamToPiston && (
                        <span className="border border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A] text-2xs px-1.5 py-0.5 rounded-[2px]">
                          {t('Cam-Piston Linked', 'Cam-Piston Terhubung')}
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
                    {t('Manage in Projects', 'Kelola di Proyek')}
                  </button>
                </div>
              </div>
            )}
          </Panel>

          {/* Direct 3D Studio Launchers */}
          <Panel
            title={t('3D Engineering Studios', 'Studio Rekayasa 3D')}
            subtitle={t(
              'Jump directly into interactive 3D CAD and live physics workspaces',
              'Masuk langsung ke ruang kerja CAD 3D interaktif dan fisika langsung'
            )}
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
                            {t('Active', 'Aktif')}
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
            title={t('Recent Projects', 'Proyek Terbaru')}
            subtitle={t(
              `Showing ${Math.min(activeProjects.length, 3)} of ${activeProjects.length} active IndexedDB workspace${activeProjects.length === 1 ? '' : 's'}`,
              `Menampilkan ${Math.min(activeProjects.length, 3)} dari ${activeProjects.length} ruang kerja IndexedDB aktif`
            )}
            action={
              <button
                type="button"
                onClick={() => {
                  setProjectsSubTab('my_projects');
                  setRoute('projects');
                }}
                className="min-h-[32px] cursor-pointer text-xs text-[#00D9FF] hover:underline"
              >
                {t(`Manage All (${activeProjects.length})`, `Kelola Semua (${activeProjects.length})`)}
              </button>
            }
          >
            {activeProjects.length === 0 ? (
              <EmptyState
                title={t('No active projects', 'Belum ada proyek aktif')}
                description={t(
                  'Create a new project or restore an archived workspace in Projects Registry.',
                  'Buat proyek baru atau pulihkan ruang kerja terarsip di Registri Proyek.'
                )}
                action={
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="min-h-[40px] cursor-pointer px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
                  >
                    {t('Create First Project', 'Buat Proyek Pertama')}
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
                              {t('Example', 'Contoh')}
                            </span>
                          )}
                          <span className="border border-[#292929] bg-[#0D0D0D] text-[#A1A1AA] text-2xs px-1.5 py-0.5 rounded-[2px]">
                            {PROJECT_CATEGORY_LABELS[proj.category]}
                          </span>
                        </div>
                        <div className="font-mono-num text-caption text-[#A1A1AA] mt-1 flex items-center gap-3 flex-wrap">
                          <span>{t('Snapshots', 'Snapshot')}: {proj.versions.length}</span>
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
                          {isCurrent ? t('Continue', 'Lanjutkan') : t('Open', 'Buka')}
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
            title={t('Engineering Core', 'Inti Rekayasa')}
            subtitle={t(
              'Formula solver, sweeps, materials, and parts',
              'Solver rumus, sapuan parameter, material, dan komponen'
            )}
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
            title={t('Recent Calculations', 'Kalkulasi Terbaru')}
            action={
              <button
                type="button"
                onClick={() => setRoute('calculator')}
                className="min-h-[32px] cursor-pointer text-xs text-[#00D9FF] hover:underline"
              >
                {t('Open Calculator', 'Buka Kalkulator')}
              </button>
            }
          >
            {calcHistory.length === 0 ? (
              <EmptyState
                title={t('No calculations saved yet', 'Belum ada kalkulasi tersimpan')}
                description={t(
                  'Run a formula in the Engineering Calculator to record unit-checked results here.',
                  'Jalankan rumus di Kalkulator Teknik untuk merekam hasil terverifikasi satuan di sini.'
                )}
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('calculator')}
                    className="min-h-[38px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
                  >
                    <Calculator className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
                    <span>{t('Run Formula', 'Jalankan Rumus')}</span>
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
            title={t('Recent Simulation Reports', 'Laporan Simulasi Terbaru')}
            action={
              <button
                type="button"
                onClick={() => setRoute('simulation')}
                className="min-h-[32px] cursor-pointer text-xs text-[#00D9FF] hover:underline"
              >
                {t('Simulation Center', 'Pusat Simulasi')}
              </button>
            }
          >
            {simulations.length === 0 ? (
              <EmptyState
                title={t('No simulations executed in this session', 'Belum ada simulasi dijalankan di sesi ini')}
                description={t(
                  'Execute parametric sweeps, CG scenarios, or vertex symmetry audits in the Simulation Center.',
                  'Jalankan sapuan parametrik, skenario CG, atau audit simetri simpul di Pusat Simulasi.'
                )}
                action={
                  <button
                    type="button"
                    onClick={() => setRoute('simulation')}
                    className="min-h-[38px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
                  >
                    <Activity className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
                    <span>{t('Open Simulation Center', 'Buka Pusat Simulasi')}</span>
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
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('Create New Engineering Project', 'Buat Proyek Rekayasa Baru')}
      >
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="bg-[#0D0D0D] border border-[#00D9FF]/35 rounded-[2px] px-2.5 py-2 text-caption text-[#D4D4D4] leading-relaxed">
            {t(
              'Project category automatically selects the matching 3D studio and stores domain parameters separately in local browser IndexedDB.',
              'Kategori proyek menentukan studio 3D yang terbuka otomatis dan menyimpan parameter domain proyek secara terpisah di IndexedDB browser.'
            )}
          </div>
          <div>
            <label htmlFor="dash-proj-name" className="block text-xs font-medium text-[#D4D4D4] mb-1">
              {t('Project Name', 'Nama Proyek')}
            </label>
            <input
              id="dash-proj-name"
              type="text"
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder={t('e.g. Twin-EDF 1600mm Airframe Rev A', 'mis. Rangka Twin-EDF 1600mm Rev A')}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-3 py-2 text-xs text-[#F5F5F5] focus:border-[#00D9FF]"
            />
          </div>
          <div>
            <label htmlFor="dash-proj-cat" className="block text-xs font-medium text-[#D4D4D4] mb-1">
              {t('Engineering Category', 'Kategori Rekayasa')}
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
              {t('Engineering Objective / Notes', 'Tujuan Rekayasa / Catatan')}
            </label>
            <textarea
              id="dash-proj-desc"
              rows={3}
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder={t(
                'Document target requirements, design envelope, or assumptions...',
                'Dokumentasikan target kebutuhan, amplop desain, atau asumsi...'
              )}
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
              {t('Cancel', 'Batal')}
            </button>
            <button
              type="submit"
              className="min-h-[38px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('Create Workspace', 'Buat Ruang Kerja')}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
