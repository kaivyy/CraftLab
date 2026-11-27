import { create } from 'zustand';
import type { ProjectActivityItem, ProjectCategory, ProjectRecord } from '@/types/project';
import type { AircraftDesignState, AircraftGeometryParams } from '@/types/aircraft';
import { animationRuntime } from '@/three/animationRuntime';
import {
  DEFAULT_JET_ENGINE_PARAMS,
  type EngineCoverMode,
  type EngineFocusIsolation,
  type EngineSectionId,
  type JetEngineDesignParams,
} from '@/modules/jet-engine/parametricEngine';
import {
  DEFAULT_TURBOFAN_PARAMS,
  TURBOFAN_PRESETS,
  type TurbofanDesignParams,
} from '@/modules/jet-engine/turbofanEngine';
import {
  DEFAULT_PISTON_ENGINE_PARAMS,
  PISTON_ENGINE_PRESETS,
  type PistonEngineParams,
} from '@/modules/piston-engine/pistonEngine';
import {
  DEFAULT_ELECTRIC_MOTOR_PARAMS,
  ELECTRIC_MOTOR_PRESETS,
  type ElectricMotorParams,
} from '@/modules/electric-motor/electricMotor';
import {
  applyPistonPresetToCamParams,
  buildPistonParamsFromCamParams,
  syncCamParamsFromLivePistonParams,
} from '@/modules/camshaft/camEngineLayout';
import { CAMSHAFT_PRESETS, DEFAULT_CAMSHAFT_PARAMS } from '@/modules/camshaft/presets';
import {
  hydrateCamshaftParamsFromStorage,
  isValidSingleCamshaftParam,
  validateCamshaftDesignParams,
} from '@/modules/camshaft/camInputSchema';
import type { CamshaftDesignParams } from '@/modules/camshaft/types';

export type CamshaftResetSection =
  | 'all'
  | 'target_engine'
  | 'timing'
  | 'geometry'
  | 'dynamics';
import { MICROJET_PRESETS } from '@/data/microJetKnowledgeBase';
import type { EngineeringMaterial } from '@/types/material';
import type { LibraryComponent } from '@/types/component';
import type { CalculationHistoryEntry } from '@/types/engineering';
import type { SimulationResult } from '@/types/simulation';
import { DEFAULT_MATERIALS } from '@/core/materials/database';
import { DEFAULT_LIBRARY_COMPONENTS } from '@/core/components/library';
import {
  craftlabRepository,
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
  type UserPreferences,
} from '@/core/project/project-persistence';
import {
  createBlankProject,
  createDefaultF22AircraftState,
  createExampleF22Project,
  createExampleProjectFromTemplate,
  EXAMPLE_PROJECT_TEMPLATES,
} from '@/core/project/project-manager/defaults';
import { applyParametricUpdate } from '@/modules/aircraft/geometry/parametricAircraft';

const SESSION_ENGINE_KEY = 'craftlab.jetEngineParams.v1';
const SESSION_TURBOFAN_KEY = 'craftlab.turbofanParams.v1';
const SESSION_PISTON_KEY = 'craftlab.pistonEngineParams.v1';
const SESSION_CAMSHAFT_KEY = 'craftlab.camshaftParams.v1';
const SESSION_MOTOR_KEY = 'craftlab.electricMotorParams.v1';
const SESSION_UI_KEY = 'craftlab.sessionUi.v1';

interface SavedSessionUi {
  activeRoute?: AppRoute;
  activeProjectId?: string | null;
  modelSource?: ModelSourceId;
}

function loadSavedJetEngineParams(): JetEngineDesignParams {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_JET_ENGINE_PARAMS };
    const raw = window.localStorage.getItem(SESSION_ENGINE_KEY);
    if (!raw) return { ...DEFAULT_JET_ENGINE_PARAMS };
    const parsed = JSON.parse(raw) as Partial<JetEngineDesignParams>;
    return { ...DEFAULT_JET_ENGINE_PARAMS, ...parsed };
  } catch {
    return { ...DEFAULT_JET_ENGINE_PARAMS };
  }
}

function saveJetEngineParams(params: JetEngineDesignParams): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SESSION_ENGINE_KEY, JSON.stringify(params));
    }
  } catch {
    // ignore storage quota errors
  }
}

function loadSavedTurbofanParams(): TurbofanDesignParams {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_TURBOFAN_PARAMS };
    const raw = window.localStorage.getItem(SESSION_TURBOFAN_KEY);
    if (!raw) return { ...DEFAULT_TURBOFAN_PARAMS };
    const parsed = JSON.parse(raw) as Partial<TurbofanDesignParams>;
    return { ...DEFAULT_TURBOFAN_PARAMS, ...parsed };
  } catch {
    return { ...DEFAULT_TURBOFAN_PARAMS };
  }
}

function saveTurbofanParams(params: TurbofanDesignParams): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SESSION_TURBOFAN_KEY, JSON.stringify(params));
    }
  } catch {
    // ignore storage quota errors
  }
}

function loadSavedPistonParams(): PistonEngineParams {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_PISTON_ENGINE_PARAMS };
    const raw = window.localStorage.getItem(SESSION_PISTON_KEY);
    if (!raw) return { ...DEFAULT_PISTON_ENGINE_PARAMS };
    return { ...DEFAULT_PISTON_ENGINE_PARAMS, ...(JSON.parse(raw) as Partial<PistonEngineParams>) };
  } catch {
    return { ...DEFAULT_PISTON_ENGINE_PARAMS };
  }
}

function savePistonParams(params: PistonEngineParams): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SESSION_PISTON_KEY, JSON.stringify(params));
    }
  } catch {
    // ignore
  }
}

function loadSavedMotorParams(): ElectricMotorParams {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_ELECTRIC_MOTOR_PARAMS };
    const raw = window.localStorage.getItem(SESSION_MOTOR_KEY);
    if (!raw) return { ...DEFAULT_ELECTRIC_MOTOR_PARAMS };
    return { ...DEFAULT_ELECTRIC_MOTOR_PARAMS, ...(JSON.parse(raw) as Partial<ElectricMotorParams>) };
  } catch {
    return { ...DEFAULT_ELECTRIC_MOTOR_PARAMS };
  }
}

function saveMotorParams(params: ElectricMotorParams): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SESSION_MOTOR_KEY, JSON.stringify(params));
    }
  } catch {
    // ignore
  }
}

let initialCamshaftRecoveryWarnings: string[] = [];

function loadSavedCamshaftParams(): CamshaftDesignParams {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_CAMSHAFT_PARAMS };
    const raw = window.localStorage.getItem(SESSION_CAMSHAFT_KEY);
    if (!raw) return { ...DEFAULT_CAMSHAFT_PARAMS };
    const parsedJson = JSON.parse(raw) as unknown;
    const { params, recovered, recoveryWarnings } = hydrateCamshaftParamsFromStorage(
      parsedJson,
      DEFAULT_CAMSHAFT_PARAMS
    );
    if (recovered) {
      initialCamshaftRecoveryWarnings = recoveryWarnings;
      saveCamshaftParams(params);
    }
    return params;
  } catch (err) {
    initialCamshaftRecoveryWarnings = [
      `Recovered corrupted camshaft storage JSON (${err instanceof Error ? err.message : 'parse error'}).`,
    ];
    return { ...DEFAULT_CAMSHAFT_PARAMS };
  }
}

function saveCamshaftParams(params: CamshaftDesignParams): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SESSION_CAMSHAFT_KEY, JSON.stringify(params));
    }
  } catch {
    // ignore
  }
}

function loadSavedSessionUi(): SavedSessionUi {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(SESSION_UI_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedSessionUi;
  } catch {
    return {};
  }
}

function saveSessionUi(patch: SavedSessionUi): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prev = loadSavedSessionUi();
    window.localStorage.setItem(SESSION_UI_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // ignore
  }
}

let idCounter = 0;
function makeUniqueId(prefix: string): string {
  return `${prefix}_${Date.now()}_${++idCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

let initializePromise: Promise<void> | null = null;
let storageEpoch = 0;
const projectWriteQueue = new Map<string, Promise<void>>();

function enqueueProjectWrite(
  projectId: string,
  op: (epoch: number) => Promise<void>
): Promise<void> {
  const captureEpoch = storageEpoch;
  const prev = projectWriteQueue.get(projectId) ?? Promise.resolve();
  const next = prev
    .catch(() => undefined)
    .then(() => {
      if (captureEpoch !== storageEpoch) return undefined;
      return op(captureEpoch);
    });
  projectWriteQueue.set(projectId, next);
  void next.finally(() => {
    if (projectWriteQueue.get(projectId) === next) {
      projectWriteQueue.delete(projectId);
    }
  });
  return next;
}

function buildProjectHydrationPatch(
  proj: ProjectRecord | null | undefined
): Partial<AppStoreState> {
  const patch: Partial<AppStoreState> = {};
  if (!proj) return patch;
  if (proj.camshaftData) {
    const { params: restoredCam, recovered, recoveryWarnings } = hydrateCamshaftParamsFromStorage(
      proj.camshaftData,
      DEFAULT_CAMSHAFT_PARAMS
    );
    saveCamshaftParams(restoredCam);
    patch.camshaftParams = restoredCam;
    patch.camshaftRecoveryWarnings = recovered ? recoveryWarnings : [];
  }
  if (proj.pistonEngineData) {
    const restoredPiston = structuredClone(proj.pistonEngineData);
    savePistonParams(restoredPiston);
    patch.pistonEngineParams = restoredPiston;
    patch.linkedCamToPiston = Boolean(proj.linkedCamToPiston);
  }
  if (proj.electricMotorData) {
    const restoredMotor = structuredClone(proj.electricMotorData);
    saveMotorParams(restoredMotor);
    patch.electricMotorParams = restoredMotor;
  }
  if (proj.jetEngineData) {
    const restoredJet = structuredClone(proj.jetEngineData);
    saveJetEngineParams(restoredJet);
    patch.jetEngineParams = restoredJet;
  }
  if (proj.turbofanData) {
    const restoredTurbofan = structuredClone(proj.turbofanData);
    saveTurbofanParams(restoredTurbofan);
    patch.turbofanParams = restoredTurbofan;
  }
  return patch;
}

function isWorkshopBuildProject(proj: ProjectRecord): boolean {
  return (
    proj.camshaftData !== undefined ||
    proj.pistonEngineData !== undefined ||
    proj.category === 'motorcycle_engine' ||
    proj.category === 'automotive_engine' ||
    proj.moduleId === 'camshaft_studio' ||
    proj.moduleId === 'camshaft_valvetrain' ||
    proj.customParameters?.modelSource === 'piston_ice'
  );
}

function persistActiveWorkshopBuildIfApplicable(
  state: AppStoreState,
  nextCam: CamshaftDesignParams,
  nextPiston: PistonEngineParams,
  nextLinked: boolean
): ProjectRecord[] | undefined {
  const target = state.projects.find((p) => p.id === state.activeProjectId);
  if (
    !target ||
    target.isExample ||
    !(
      target.camshaftData !== undefined ||
      target.pistonEngineData !== undefined ||
      target.category === 'motorcycle_engine' ||
      target.category === 'automotive_engine' ||
      target.moduleId === 'camshaft_studio' ||
      target.moduleId === 'camshaft_valvetrain'
    )
  ) {
    return undefined;
  }
  const updated: ProjectRecord = {
    ...target,
    camshaftData: structuredClone(nextCam),
    pistonEngineData: structuredClone(nextPiston),
    linkedCamToPiston: nextLinked,
    updatedAt: new Date().toISOString(),
  };
  void enqueueProjectWrite(updated.id, async (epoch) => {
    if (epoch !== storageEpoch) return;
    await craftlabRepository.saveProject(updated);
  });
  return state.projects.map((p) => (p.id === updated.id ? updated : p));
}

function persistActiveDomainDataIfApplicable(
  state: AppStoreState,
  patch: {
    electricMotorData?: ElectricMotorParams;
    jetEngineData?: JetEngineDesignParams;
    turbofanData?: TurbofanDesignParams;
  }
): ProjectRecord[] | undefined {
  const target = state.projects.find((p) => p.id === state.activeProjectId);
  if (!target || target.isExample) return undefined;

  const updates: Partial<ProjectRecord> = {};
  if (
    patch.electricMotorData !== undefined &&
    (target.electricMotorData !== undefined ||
      target.category === 'electrical_system' ||
      target.category === 'custom_diy' ||
      target.customParameters?.modelSource === 'electric_motor')
  ) {
    updates.electricMotorData = structuredClone(patch.electricMotorData);
  }
  if (
    patch.jetEngineData !== undefined &&
    (target.jetEngineData !== undefined ||
      target.category === 'jet_propulsion' ||
      target.category === 'rc_aircraft' ||
      target.category === 'custom_diy')
  ) {
    updates.jetEngineData = structuredClone(patch.jetEngineData);
  }
  if (
    patch.turbofanData !== undefined &&
    (target.turbofanData !== undefined ||
      target.category === 'jet_propulsion' ||
      target.category === 'rc_aircraft' ||
      target.category === 'custom_diy')
  ) {
    updates.turbofanData = structuredClone(patch.turbofanData);
  }

  if (Object.keys(updates).length === 0) return undefined;
  const updated: ProjectRecord = {
    ...target,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  void enqueueProjectWrite(updated.id, async (epoch) => {
    if (epoch !== storageEpoch) return;
    await craftlabRepository.saveProject(updated);
  });
  return state.projects.map((p) => (p.id === updated.id ? updated : p));
}

export type AppRoute =
  | 'dashboard'
  | 'projects'
  | 'design'
  | 'piston_studio'
  | 'camshaft_studio'
  | 'motor_studio'
  | 'calculator'
  | 'scientific_library'
  | 'components'
  | 'simulation'
  | 'materials'
  | 'documentation'
  | 'settings';

export type CameraPreset =
  | 'isometric'
  | 'front'
  | 'rear'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'reset';

export type VisualizationMode =
  | 'solid'
  | 'wireframe'
  | 'transparent'
  | 'xray'
  | 'exploded'
  | 'isolate'
  | 'section'
  | 'measure';

export type DesignSubTab =
  | 'geometry'
  | 'weight_balance'
  | 'propulsion'
  | 'fuel'
  | 'electrical'
  | 'structures';

export type ProjectsSubTab = 'my_projects' | 'templates';

export type ModelSourceId =
  | 'real_f22'
  | 'parametric_cad'
  | 'f110_turbofan'
  | 'simple_microjet'
  | 'piston_ice'
  | 'electric_motor';
export type EngineSystemFocus = 'all' | 'rotating' | 'fuel' | 'electrical' | 'casings';
export type RepoCadOverlay = 'none' | 'kj66_cutaway' | 'kj66_full' | 'fuel_chamber';
export type AircraftResetSection =
  | 'all'
  | 'wing_fuselage'
  | 'tail_intake'
  | 'aero'
  | 'symmetry'
  | 'weight_balance'
  | 'propulsion'
  | 'fuel'
  | 'electrical'
  | 'structures';

interface ViewportState {
  cameraProjection: 'perspective' | 'orthographic';
  cameraPreset: CameraPreset;
  cameraRequestNonce: number;
  visualizationMode: VisualizationMode;
  showGrid: boolean;
  showAxes: boolean;
  showCenterline: boolean;
  showBoundingBoxes: boolean;
  showLabels: boolean;
  showCGMarker: boolean;
  sectionClipPercent: number;
  selectedPartId: string | null;
  modelSource: ModelSourceId;
  assemblyProgress: number;
  assemblyPlaying: boolean;
  assemblyDirection: 'disassemble' | 'assemble';
  assemblyLoop: boolean;
  assemblySpeed: number;
  engineRunning: boolean;
  engineThrottlePct: number;
  windEnabled: boolean;
  gearDeployed: boolean;
  engineCutaway: boolean;
  engineSystemFocus: EngineSystemFocus;
  engineCoverMode: EngineCoverMode;
  engineSectionFocus: EngineSectionId;
  engineFocusIsolation: EngineFocusIsolation;
  repoCadOverlay: RepoCadOverlay;
  pistonViewMode: 'real_cad' | 'cutaway_kinematics';
  motorViewMode: 'real_cad' | 'electromagnetic';
}

interface AppStoreState {
  initialized: boolean;
  loading: boolean;
  error: string | null;
  activeRoute: AppRoute;
  mobileToolsOpen: boolean;
  mobileSidebarOpen: boolean;
  designSubTab: DesignSubTab;
  projectsSubTab: ProjectsSubTab;

  preferences: UserPreferences;
  projects: ProjectRecord[];
  activeProjectId: string | null;
  activity: ProjectActivityItem[];
  materials: EngineeringMaterial[];
  components: LibraryComponent[];
  calcHistory: CalculationHistoryEntry[];
  simulations: SimulationResult[];
  viewport: ViewportState;
  jetEngineParams: JetEngineDesignParams;
  turbofanParams: TurbofanDesignParams;
  pistonEngineParams: PistonEngineParams;
  camshaftParams: CamshaftDesignParams;
  camshaftRecoveryWarnings: string[];
  clearCamshaftRecoveryWarnings: () => void;
  linkedCamToPiston: boolean;
  electricMotorParams: ElectricMotorParams;

  initialize: () => Promise<void>;
  setRoute: (route: AppRoute) => void;
  setMobileToolsOpen: (open: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setDesignSubTab: (tab: DesignSubTab) => void;
  setProjectsSubTab: (tab: ProjectsSubTab) => void;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  resetPreferences: () => void;

  // Project actions
  selectProject: (id: string) => void;
  createProject: (name: string, category: ProjectCategory, description: string) => Promise<ProjectRecord>;
  loadExampleProject: () => Promise<ProjectRecord>;
  openExampleTemplate: (templateId: string) => Promise<ProjectRecord | null>;
  renameProject: (id: string, newName: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<void>;
  toggleArchiveProject: (id: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  saveProjectVersion: (id: string, label: string, notes: string) => Promise<void>;

  // Aircraft engineering state actions
  updateActiveAircraft: (updater: (current: AircraftDesignState) => AircraftDesignState) => void;
  updateGeometryParam: (key: keyof AircraftGeometryParams, value: number | boolean | string) => void;
  resetAircraftSection: (section: AircraftResetSection) => void;

  // Parametric Jet Engine designer actions
  updateJetEngineParam: <K extends keyof JetEngineDesignParams>(
    key: K,
    value: JetEngineDesignParams[K]
  ) => void;
  applyJetEnginePreset: (params: JetEngineDesignParams) => void;
  resetJetEngineParams: (group?: 'all' | 'dimensions' | 'compressor' | 'turbine' | 'cycle' | 'fuel' | 'shaft_cover') => void;

  // Dual-spool Fighter Turbofan (F110-GE-129 / F119-PW-100) actions
  updateTurbofanParam: <K extends keyof TurbofanDesignParams>(
    key: K,
    value: TurbofanDesignParams[K]
  ) => void;
  applyTurbofanPreset: (params: TurbofanDesignParams) => void;
  resetTurbofanParams: () => void;

  // Piston ICE (Single / Inline / V2-V12 / Boxer / Radial) actions
  updatePistonEngineParam: <K extends keyof PistonEngineParams>(
    key: K,
    value: PistonEngineParams[K]
  ) => void;
  applyPistonPreset: (params: PistonEngineParams) => void;
  resetPistonEngineParams: () => void;

  // Camshaft Designer & Valvetrain Engineering actions
  updateCamshaftParam: <K extends keyof CamshaftDesignParams>(
    key: K,
    value: CamshaftDesignParams[K]
  ) => void;
  updateCamshaftParamsBatch: (patch: Partial<CamshaftDesignParams>) => void;
  applyCamshaftPreset: (params: CamshaftDesignParams) => void;
  resetCamshaftParams: (section?: CamshaftResetSection) => void;
  syncCamshaftFromPistonEngine: () => void;
  syncPistonEngineFromCamshaft: () => void;
  setLinkedCamToPiston: (linked: boolean) => void;

  // Electric Motor (BLDC / PMSM / Axial-Flux) actions
  updateElectricMotorParam: <K extends keyof ElectricMotorParams>(
    key: K,
    value: ElectricMotorParams[K]
  ) => void;
  applyElectricMotorPreset: (params: ElectricMotorParams) => void;
  resetElectricMotorParams: () => void;

  // Viewport actions
  setViewport: (patch: Partial<ViewportState>) => void;
  triggerCameraPreset: (preset: CameraPreset) => void;
  startDisassembly: () => void;
  startAssembly: () => void;
  stopAssembly: () => void;
  toggleAssemblyPlay: () => void;
  setAssemblyProgress: (p: number) => void;
  toggleEngine: () => void;
  toggleWind: () => void;

  // Materials & Components & History & Simulations
  addCustomMaterial: (mat: EngineeringMaterial) => Promise<void>;
  deleteCustomMaterial: (id: string) => Promise<void>;
  addComponent: (comp: LibraryComponent) => Promise<void>;
  updateComponent: (comp: LibraryComponent) => Promise<void>;
  deleteComponent: (id: string) => Promise<void>;
  recordCalculation: (entry: CalculationHistoryEntry) => Promise<void>;
  addSimulationResult: (res: SimulationResult) => void;
  resetAllLocalData: () => Promise<void>;
}

const initialSessionUi = loadSavedSessionUi();

export const useAppStore = create<AppStoreState>((set, get) => ({
  initialized: false,
  loading: true,
  error: null,
  activeRoute: initialSessionUi.activeRoute ?? 'dashboard',
  mobileToolsOpen: false,
  mobileSidebarOpen: false,
  designSubTab: 'geometry',
  projectsSubTab: 'my_projects',

  preferences: loadPreferences(),
  projects: [],
  activeProjectId: null,
  activity: [],
  materials: DEFAULT_MATERIALS,
  components: DEFAULT_LIBRARY_COMPONENTS,
  calcHistory: [],
  simulations: [],
  viewport: {
    cameraProjection: 'perspective',
    cameraPreset: 'isometric',
    cameraRequestNonce: 0,
    visualizationMode: 'solid',
    showGrid: true,
    showAxes: true,
    showCenterline: true,
    showBoundingBoxes: false,
    showLabels: false,
    showCGMarker: true,
    sectionClipPercent: 50,
    selectedPartId: null,
    modelSource: initialSessionUi.modelSource ?? 'real_f22',
    assemblyProgress: 0,
    assemblyPlaying: false,
    assemblyDirection: 'disassemble',
    assemblyLoop: false,
    assemblySpeed: 1,
    engineRunning: false,
    engineThrottlePct: 65,
    windEnabled: false,
    gearDeployed: true,
    engineCutaway: true,
    engineSystemFocus: 'all',
    engineCoverMode: 'no_cover',
    engineSectionFocus: 'all',
    engineFocusIsolation: 'isolate_only',
    repoCadOverlay: 'none',
    pistonViewMode: 'cutaway_kinematics',
    motorViewMode: 'real_cad',
  },
  jetEngineParams: loadSavedJetEngineParams(),
  turbofanParams: loadSavedTurbofanParams(),
  pistonEngineParams: loadSavedPistonParams(),
  camshaftParams: loadSavedCamshaftParams(),
  camshaftRecoveryWarnings: initialCamshaftRecoveryWarnings,
  clearCamshaftRecoveryWarnings: () => set({ camshaftRecoveryWarnings: [] }),
  linkedCamToPiston: false,
  electricMotorParams: loadSavedMotorParams(),

  initialize: async () => {
    if (get().initialized) return;
    if (initializePromise) return initializePromise;
    initializePromise = (async () => {
      set({ loading: true, error: null });
      try {
        const prefs = loadPreferences();
        const [storedProjects, storedActivity, customMats, customComps, calcHistory] =
          await Promise.all([
            craftlabRepository.listProjects(),
            craftlabRepository.listActivity(),
            craftlabRepository.listCustomMaterials(),
            craftlabRepository.listCustomComponents(),
            craftlabRepository.listCalcHistory(),
          ]);

        let projects = storedProjects;
        // Provide a clearly labeled Example Project on first run if database is empty
        if (projects.length === 0) {
          const example = createExampleF22Project();
          await craftlabRepository.saveProject(example);
          projects = [example];
        }

        const savedUi = loadSavedSessionUi();
        const restoredProject = savedUi.activeProjectId
          ? projects.find((p) => p.id === savedUi.activeProjectId)
          : undefined;
        const activeProject =
          restoredProject ?? projects.find((p) => !p.archived) ?? projects[0] ?? null;

        const domainHydration = buildProjectHydrationPatch(activeProject);

        set({
          initialized: true,
          loading: false,
          preferences: prefs,
          projects,
          activeProjectId: activeProject?.id ?? null,
          activity: storedActivity,
          materials: [...DEFAULT_MATERIALS, ...customMats],
          components: [...DEFAULT_LIBRARY_COMPONENTS, ...customComps],
          calcHistory,
          ...domainHydration,
          viewport: {
            ...get().viewport,
            showGrid: prefs.showGridByDefault,
            showAxes: prefs.showAxesByDefault,
            showCenterline: prefs.showCenterlineByDefault,
          },
        });
      } catch (err) {
        set({
          initialized: true,
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to initialize local IndexedDB workspace.',
        });
      }
    })().finally(() => {
      initializePromise = null;
    });
    return initializePromise;
  },

  setRoute: (route) => {
    const routeChanged = route !== get().activeRoute;
    saveSessionUi({ activeRoute: route });
    if (routeChanged) {
      animationRuntime.assemblyProgress = 0;
      animationRuntime.spool = 0;
      animationRuntime.startSparkTimer = 0;
      animationRuntime.wasRunning = false;
    }
    set((s) => ({
      activeRoute: route,
      projectsSubTab: route === 'projects' ? s.projectsSubTab : 'my_projects',
      mobileToolsOpen: false,
      mobileSidebarOpen: false,
      ...(routeChanged
        ? {
            viewport: {
              ...s.viewport,
              engineRunning: false,
              assemblyPlaying: false,
              assemblyProgress: 0,
              selectedPartId: null,
              ...(s.viewport.visualizationMode === 'measure' ||
              s.viewport.visualizationMode === 'exploded'
                ? { visualizationMode: 'solid' as const }
                : {}),
            },
          }
        : {}),
    }));
  },
  setMobileToolsOpen: (open) => set({ mobileToolsOpen: open, mobileSidebarOpen: false }),
  setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open, mobileToolsOpen: false }),
  setDesignSubTab: (tab) => set({ designSubTab: tab }),
  setProjectsSubTab: (tab) => set({ projectsSubTab: tab }),

  updatePreferences: (patch) => {
    const next = { ...get().preferences, ...patch };
    savePreferences(next);
    set({ preferences: next });
  },

  resetPreferences: () => {
    const next = { ...DEFAULT_PREFERENCES };
    savePreferences(next);
    set((s) => ({
      preferences: next,
      viewport: {
        ...s.viewport,
        showGrid: next.showGridByDefault,
        showAxes: next.showAxesByDefault,
        showCenterline: next.showCenterlineByDefault,
      },
    }));
  },

  selectProject: (id) => {
    const state = get();
    const proj = state.projects.find((p) => p.id === id);
    const rawSource = proj?.customParameters?.modelSource;
    const validSources: ModelSourceId[] = [
      'real_f22',
      'parametric_cad',
      'f110_turbofan',
      'simple_microjet',
      'piston_ice',
      'electric_motor',
    ];
    let targetSource: ModelSourceId | undefined;
    if (typeof rawSource === 'string' && validSources.includes(rawSource as ModelSourceId)) {
      targetSource = rawSource as ModelSourceId;
    } else if (proj?.id === 'example_f22_twin_rc_jet') {
      targetSource = 'real_f22';
    }

    const presetId =
      typeof proj?.customParameters?.presetId === 'string' ? proj.customParameters.presetId : '';
    const nextPatch: Partial<AppStoreState> = {
      activeProjectId: id,
      ...buildProjectHydrationPatch(proj),
    };

    if (targetSource) {
      const isAircraft = targetSource === 'real_f22' || targetSource === 'parametric_cad';
      nextPatch.viewport = {
        ...state.viewport,
        modelSource: targetSource,
        engineCoverMode: isAircraft ? 'full_cover' : 'no_cover',
        engineCutaway: !isAircraft,
        cameraPreset: 'isometric',
        cameraRequestNonce: state.viewport.cameraRequestNonce + 1,
      };
      if (targetSource === 'simple_microjet' && !proj?.jetEngineData && presetId) {
        const found = MICROJET_PRESETS.find((p) => p.id === presetId);
        if (found) {
          saveJetEngineParams(found.params);
          nextPatch.jetEngineParams = { ...found.params };
        }
      } else if (targetSource === 'f110_turbofan' && !proj?.turbofanData && presetId) {
        const found = TURBOFAN_PRESETS.find((p) => p.id === presetId);
        if (found) {
          saveTurbofanParams(found.params);
          nextPatch.turbofanParams = { ...found.params };
        }
      } else if (targetSource === 'piston_ice') {
        if (!proj?.pistonEngineData && presetId) {
          const found = PISTON_ENGINE_PRESETS.find((p) => p.id === presetId);
          if (found) {
            savePistonParams(found.params);
            nextPatch.pistonEngineParams = { ...found.params };
            nextPatch.linkedCamToPiston = false;
          }
        }
        nextPatch.viewport.pistonViewMode = 'cutaway_kinematics';
      } else if (targetSource === 'electric_motor') {
        if (!proj?.electricMotorData && presetId) {
          const found = ELECTRIC_MOTOR_PRESETS.find((p) => p.id === presetId);
          if (found) {
            saveMotorParams(found.params);
            nextPatch.electricMotorParams = { ...found.params };
          }
        }
        nextPatch.viewport.motorViewMode = 'real_cad';
      }
      saveSessionUi({ activeProjectId: id, modelSource: targetSource });
    } else {
      if (proj?.pistonEngineData && proj.linkedCamToPiston) {
        nextPatch.viewport = {
          ...state.viewport,
          pistonViewMode: 'cutaway_kinematics',
        };
      }
      saveSessionUi({ activeProjectId: id });
    }

    set(nextPatch);
  },

  createProject: async (name, category, description) => {
    const state = get();
    const baseProj = createBlankProject(name, category, description);
    const isWorkshopCat =
      category === 'motorcycle_engine' ||
      category === 'automotive_engine' ||
      category === 'custom_diy';
    const isMotorCat = category === 'electrical_system' || category === 'custom_diy';
    const isAeroJetCat =
      category === 'jet_propulsion' ||
      category === 'rc_aircraft' ||
      category === 'custom_diy';
    const camSnap = isWorkshopCat ? structuredClone(state.camshaftParams) : undefined;
    const pistonSnap = isWorkshopCat ? structuredClone(state.pistonEngineParams) : undefined;
    const motorSnap = isMotorCat ? structuredClone(state.electricMotorParams) : undefined;
    const jetSnap = isAeroJetCat ? structuredClone(state.jetEngineParams) : undefined;
    const turbofanSnap = isAeroJetCat ? structuredClone(state.turbofanParams) : undefined;
    const linked = isWorkshopCat ? state.linkedCamToPiston : undefined;
    const customParameters =
      category === 'motorcycle_engine'
        ? { ...baseProj.customParameters, modelSource: 'camshaft' }
        : category === 'electrical_system'
          ? { ...baseProj.customParameters, modelSource: 'electric_motor' }
          : baseProj.customParameters;
    const proj: ProjectRecord = {
      ...baseProj,
      customParameters,
      camshaftData: camSnap,
      pistonEngineData: pistonSnap,
      electricMotorData: motorSnap,
      jetEngineData: jetSnap,
      turbofanData: turbofanSnap,
      linkedCamToPiston: linked,
      versions: baseProj.versions.map((v, idx) =>
        idx === 0
          ? {
              ...v,
              camshaftData: camSnap ? structuredClone(camSnap) : undefined,
              pistonEngineData: pistonSnap ? structuredClone(pistonSnap) : undefined,
              electricMotorData: motorSnap ? structuredClone(motorSnap) : undefined,
              jetEngineData: jetSnap ? structuredClone(jetSnap) : undefined,
              turbofanData: turbofanSnap ? structuredClone(turbofanSnap) : undefined,
              linkedCamToPiston: linked,
            }
          : v
      ),
    };
    await craftlabRepository.saveProject(proj);
    const act: ProjectActivityItem = {
      id: makeUniqueId('act'),
      projectId: proj.id,
      projectName: proj.name,
      action: `Created project (${category})`,
      timestamp: proj.createdAt,
    };
    await craftlabRepository.appendActivity(act);
    saveSessionUi({ activeProjectId: proj.id });
    set((s) => ({
      projects: [proj, ...s.projects],
      activeProjectId: proj.id,
      activity: [act, ...s.activity].slice(0, 30),
    }));
    return proj;
  },

  loadExampleProject: async () => {
    const existing = get().projects.find((p) => p.id === 'example_f22_twin_rc_jet');
    if (existing) {
      saveSessionUi({ activeProjectId: existing.id, modelSource: 'real_f22' });
      set((s) => ({
        activeProjectId: existing.id,
        viewport: {
          ...s.viewport,
          modelSource: 'real_f22',
          engineCoverMode: 'full_cover',
          engineCutaway: false,
          cameraPreset: 'isometric',
          cameraRequestNonce: s.viewport.cameraRequestNonce + 1,
        },
      }));
      return existing;
    }
    const example = createExampleF22Project();
    await craftlabRepository.saveProject(example);
    const act: ProjectActivityItem = {
      id: makeUniqueId('act'),
      projectId: example.id,
      projectName: example.name,
      action: 'Loaded reference F-22 example project',
      timestamp: example.createdAt,
    };
    await craftlabRepository.appendActivity(act);
    saveSessionUi({ activeProjectId: example.id, modelSource: 'real_f22' });
    set((s) => ({
      projects: s.projects.some((p) => p.id === example.id) ? s.projects : [example, ...s.projects],
      activeProjectId: example.id,
      activity: [act, ...s.activity].slice(0, 30),
      viewport: {
        ...s.viewport,
        modelSource: 'real_f22',
        engineCoverMode: 'full_cover',
        engineCutaway: false,
        cameraPreset: 'isometric',
        cameraRequestNonce: s.viewport.cameraRequestNonce + 1,
      },
    }));
    return example;
  },

  openExampleTemplate: async (templateId) => {
    const tpl = EXAMPLE_PROJECT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return null;

    let proj = get().projects.find((p) => p.id === tpl.projectId);
    if (!proj) {
      proj = createExampleProjectFromTemplate(tpl.id);
      await craftlabRepository.saveProject(proj);
      const act: ProjectActivityItem = {
        id: makeUniqueId('act'),
        projectId: proj.id,
        projectName: proj.name,
        action: `Opened scientific 3D example (${tpl.shortLabel})`,
        timestamp: proj.createdAt,
      };
      await craftlabRepository.appendActivity(act);
      set((s) => ({
        projects: s.projects.some((p) => p.id === proj!.id) ? s.projects : [proj!, ...s.projects],
        activity: [act, ...s.activity].slice(0, 30),
      }));
    }

    get().selectProject(proj.id);
    const targetRoute: AppRoute =
      tpl.modelSource === 'piston_ice'
        ? 'piston_studio'
        : tpl.modelSource === 'electric_motor'
          ? 'motor_studio'
          : 'design';
    saveSessionUi({
      activeProjectId: proj.id,
      activeRoute: targetRoute,
      modelSource: tpl.modelSource,
    });
    set({ activeRoute: targetRoute, mobileToolsOpen: false, mobileSidebarOpen: false });
    return proj;
  },

  renameProject: async (id, newName) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const target = get().projects.find((p) => p.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    await enqueueProjectWrite(id, async () => {
      const live = get().projects.find((p) => p.id === id) ?? target;
      await craftlabRepository.saveProject({ ...live, name: trimmed, updatedAt: now });
    });
    const act: ProjectActivityItem = {
      id: makeUniqueId('act'),
      projectId: id,
      projectName: trimmed,
      action: `Renamed project from "${target.name}"`,
      timestamp: now,
    };
    await craftlabRepository.appendActivity(act);
    set((s) => ({
      projects: s.projects.map((p) => (p.id === id ? { ...p, name: trimmed, updatedAt: now } : p)),
      activity: [act, ...s.activity].slice(0, 30),
    }));
  },

  duplicateProject: async (id) => {
    const src = get().projects.find((p) => p.id === id);
    if (!src) return;
    const now = new Date().toISOString();
    const copy: ProjectRecord = {
      ...structuredClone(src),
      id: makeUniqueId('proj'),
      name: `${src.name} (Copy)`,
      isExample: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    await enqueueProjectWrite(copy.id, async () => {
      await craftlabRepository.saveProject(copy);
    });
    const act: ProjectActivityItem = {
      id: makeUniqueId('act'),
      projectId: copy.id,
      projectName: copy.name,
      action: `Duplicated from "${src.name}"`,
      timestamp: now,
    };
    await craftlabRepository.appendActivity(act);
    saveSessionUi({ activeProjectId: copy.id });
    set((s) => ({
      projects: [copy, ...s.projects],
      activeProjectId: copy.id,
      ...buildProjectHydrationPatch(copy),
      activity: [act, ...s.activity].slice(0, 30),
    }));
  },

  toggleArchiveProject: async (id) => {
    const target = get().projects.find((p) => p.id === id);
    if (!target) return;
    const nextArchived = !target.archived;
    const now = new Date().toISOString();
    await enqueueProjectWrite(id, async () => {
      const live = get().projects.find((p) => p.id === id) ?? target;
      await craftlabRepository.saveProject({ ...live, archived: nextArchived, updatedAt: now });
    });
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === id ? { ...p, archived: nextArchived, updatedAt: now } : p
      ),
    }));
  },

  deleteProject: async (id) => {
    await enqueueProjectWrite(id, async () => {
      await craftlabRepository.deleteProject(id);
    });
    set((s) => {
      const remaining = s.projects.filter((p) => p.id !== id);
      const switchingActive = s.activeProjectId === id;
      const nextActive = switchingActive
        ? remaining.find((p) => !p.archived)?.id ?? remaining[0]?.id ?? null
        : s.activeProjectId;
      const nextProj = switchingActive && nextActive ? remaining.find((p) => p.id === nextActive) : undefined;
      if (switchingActive) {
        saveSessionUi({ activeProjectId: nextActive });
      }
      return {
        projects: remaining,
        activeProjectId: nextActive,
        ...(switchingActive ? buildProjectHydrationPatch(nextProj) : {}),
      };
    });
  },

  saveProjectVersion: async (id, label, notes) => {
    const state = get();
    const target = state.projects.find((p) => p.id === id);
    if (!target) return;
    const now = new Date().toISOString();
    const captureLiveWorkshop = target.id === state.activeProjectId && isWorkshopBuildProject(target);
    const isActiveEditable = target.id === state.activeProjectId && !target.isExample;
    const captureMotor =
      isActiveEditable &&
      (target.electricMotorData !== undefined ||
        target.category === 'electrical_system' ||
        target.category === 'custom_diy' ||
        target.customParameters?.modelSource === 'electric_motor');
    const captureAeroJet =
      isActiveEditable &&
      (target.jetEngineData !== undefined ||
        target.turbofanData !== undefined ||
        target.category === 'jet_propulsion' ||
        target.category === 'rc_aircraft' ||
        target.category === 'custom_diy');
    const camSnap = captureLiveWorkshop
      ? structuredClone(state.camshaftParams)
      : target.camshaftData
        ? structuredClone(target.camshaftData)
        : undefined;
    const pistonSnap = captureLiveWorkshop
      ? structuredClone(state.pistonEngineParams)
      : target.pistonEngineData
        ? structuredClone(target.pistonEngineData)
        : undefined;
    const motorSnap = captureMotor
      ? structuredClone(state.electricMotorParams)
      : target.electricMotorData
        ? structuredClone(target.electricMotorData)
        : undefined;
    const jetSnap = captureAeroJet
      ? structuredClone(state.jetEngineParams)
      : target.jetEngineData
        ? structuredClone(target.jetEngineData)
        : undefined;
    const turbofanSnap = captureAeroJet
      ? structuredClone(state.turbofanParams)
      : target.turbofanData
        ? structuredClone(target.turbofanData)
        : undefined;
    const linkedSnap = captureLiveWorkshop ? state.linkedCamToPiston : target.linkedCamToPiston;
    const snap = {
      id: makeUniqueId('ver'),
      label: label.trim() || `Snapshot ${target.versions.length + 1}`,
      createdAt: now,
      notes: notes.trim() || 'Manual engineering snapshot.',
      aircraftData: target.aircraftData ? structuredClone(target.aircraftData) : undefined,
      camshaftData: camSnap ? structuredClone(camSnap) : undefined,
      pistonEngineData: pistonSnap ? structuredClone(pistonSnap) : undefined,
      electricMotorData: motorSnap ? structuredClone(motorSnap) : undefined,
      jetEngineData: jetSnap ? structuredClone(jetSnap) : undefined,
      turbofanData: turbofanSnap ? structuredClone(turbofanSnap) : undefined,
      linkedCamToPiston: linkedSnap,
    };
    await enqueueProjectWrite(id, async () => {
      const live = get().projects.find((p) => p.id === id) ?? target;
      const merged: ProjectRecord = {
        ...live,
        camshaftData: camSnap ?? live.camshaftData,
        pistonEngineData: pistonSnap ?? live.pistonEngineData,
        electricMotorData: motorSnap ?? live.electricMotorData,
        jetEngineData: jetSnap ?? live.jetEngineData,
        turbofanData: turbofanSnap ?? live.turbofanData,
        linkedCamToPiston: linkedSnap ?? live.linkedCamToPiston,
        updatedAt: now,
        versions: [snap, ...live.versions],
      };
      await craftlabRepository.saveProject(merged);
    });
    const act: ProjectActivityItem = {
      id: makeUniqueId('act'),
      projectId: id,
      projectName: target.name,
      action: `Saved version "${snap.label}"`,
      timestamp: now,
    };
    await craftlabRepository.appendActivity(act);
    set((s) => ({
      projects: s.projects.map((p) =>
        p.id === id
          ? {
              ...p,
              camshaftData: camSnap ?? p.camshaftData,
              pistonEngineData: pistonSnap ?? p.pistonEngineData,
              electricMotorData: motorSnap ?? p.electricMotorData,
              jetEngineData: jetSnap ?? p.jetEngineData,
              turbofanData: turbofanSnap ?? p.turbofanData,
              linkedCamToPiston: linkedSnap ?? p.linkedCamToPiston,
              updatedAt: now,
              versions: [snap, ...p.versions],
            }
          : p
      ),
      activity: [act, ...s.activity].slice(0, 30),
    }));
  },

  updateActiveAircraft: (updater) => {
    const { activeProjectId, projects } = get();
    const target = projects.find((p) => p.id === activeProjectId);
    if (!target || !target.aircraftData) return;
    const nextAircraft = updater(target.aircraftData);
    const updated: ProjectRecord = {
      ...target,
      aircraftData: nextAircraft,
      updatedAt: new Date().toISOString(),
    };
    set((s) => ({
      projects: s.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    void enqueueProjectWrite(updated.id, async (epoch) => {
      if (epoch !== storageEpoch) return;
      await craftlabRepository.saveProject(updated);
    });
  },

  updateGeometryParam: (key, value) => {
    get().updateActiveAircraft((curr) => ({
      ...curr,
      geometry: applyParametricUpdate(curr.geometry, key, value),
    }));
  },

  resetAircraftSection: (section) => {
    const base = createDefaultF22AircraftState();
    get().updateActiveAircraft((curr) => {
      if (section === 'all') return base;
      if (section === 'wing_fuselage') {
        return {
          ...curr,
          geometry: {
            ...curr.geometry,
            wingspanMm: base.geometry.wingspanMm,
            overallLengthMm: base.geometry.overallLengthMm,
            fuselageWidthMm: base.geometry.fuselageWidthMm,
            fuselageHeightMm: base.geometry.fuselageHeightMm,
            wingRootChordMm: base.geometry.wingRootChordMm,
            wingTipChordMm: base.geometry.wingTipChordMm,
            wingSweepDeg: base.geometry.wingSweepDeg,
            wingDihedralDeg: base.geometry.wingDihedralDeg,
            wingThicknessRatio: base.geometry.wingThicknessRatio,
            wingXPositionMm: base.geometry.wingXPositionMm,
          },
        };
      }
      if (section === 'tail_intake') {
        return {
          ...curr,
          geometry: {
            ...curr.geometry,
            hStabSpanMm: base.geometry.hStabSpanMm,
            hStabRootChordMm: base.geometry.hStabRootChordMm,
            hStabTipChordMm: base.geometry.hStabTipChordMm,
            hStabSweepDeg: base.geometry.hStabSweepDeg,
            vStabHeightMm: base.geometry.vStabHeightMm,
            vStabRootChordMm: base.geometry.vStabRootChordMm,
            vStabTipChordMm: base.geometry.vStabTipChordMm,
            vStabCantDeg: base.geometry.vStabCantDeg,
            noseLengthMm: base.geometry.noseLengthMm,
            canopyLengthMm: base.geometry.canopyLengthMm,
            canopyHeightMm: base.geometry.canopyHeightMm,
            intakeWidthMm: base.geometry.intakeWidthMm,
            intakeHeightMm: base.geometry.intakeHeightMm,
            intakeLengthMm: base.geometry.intakeLengthMm,
            engineSpacingMm: base.geometry.engineSpacingMm,
            nozzleLengthMm: base.geometry.nozzleLengthMm,
          },
        };
      }
      if (section === 'symmetry') {
        return {
          ...curr,
          geometry: {
            ...curr.geometry,
            editMode: base.geometry.editMode,
            symmetryLocked: base.geometry.symmetryLocked,
            rightWingSpanOffsetMm: 0,
            rightWingDihedralOffsetDeg: 0,
          },
        };
      }
      if (section === 'aero') {
        return { ...curr, aeroTestConditions: base.aeroTestConditions };
      }
      if (section === 'weight_balance') {
        return {
          ...curr,
          massItems: base.massItems,
          cgReferenceRegionMm: base.cgReferenceRegionMm,
        };
      }
      if (section === 'propulsion') {
        return {
          ...curr,
          propulsion: base.propulsion,
          comparisonPropulsion: base.comparisonPropulsion,
        };
      }
      if (section === 'fuel') {
        return { ...curr, fuelTanks: base.fuelTanks };
      }
      if (section === 'electrical') {
        return {
          ...curr,
          electricalComponents: base.electricalComponents,
          electricalConnections: base.electricalConnections,
        };
      }
      return { ...curr, structuralLoadCase: base.structuralLoadCase };
    });
  },

  setViewport: (patch) =>
    set((s) => {
      const next = { ...s.viewport, ...patch };
      if (patch.engineCoverMode !== undefined) {
        next.engineCutaway = patch.engineCoverMode !== 'full_cover';
      } else if (patch.engineCutaway !== undefined) {
        next.engineCoverMode = patch.engineCutaway ? 'no_cover' : 'full_cover';
      }
      if (patch.modelSource !== undefined) {
        saveSessionUi({ modelSource: patch.modelSource });
      }
      return { viewport: next };
    }),

  updateJetEngineParam: (key, value) =>
    set((s) => {
      const next = { ...s.jetEngineParams, [key]: value };
      saveJetEngineParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { jetEngineData: next });
      return { jetEngineParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  applyJetEnginePreset: (presetParams) =>
    set((s) => {
      const next = { ...presetParams };
      saveJetEngineParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { jetEngineData: next });
      return { jetEngineParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  resetJetEngineParams: (group = 'all') =>
    set((s) => {
      const d = DEFAULT_JET_ENGINE_PARAMS;
      const cur = s.jetEngineParams;
      let next: JetEngineDesignParams;
      if (group === 'all') {
        next = { ...d };
      } else if (group === 'dimensions') {
        next = {
          ...cur,
          outerDiameterMm: d.outerDiameterMm,
          engineLengthMm: d.engineLengthMm,
          compressorDiameterMm: d.compressorDiameterMm,
          hubTipRatio: d.hubTipRatio,
          nozzleExitDiameterMm: d.nozzleExitDiameterMm,
          coverThicknessMm: d.coverThicknessMm,
          intakeLengthMm: d.intakeLengthMm,
          tipClearanceMm: d.tipClearanceMm,
        };
      } else if (group === 'compressor') {
        next = {
          ...cur,
          compressorBladeCount: d.compressorBladeCount,
          compressorStages: d.compressorStages,
          diffuserVaneCount: d.diffuserVaneCount,
          bladeChordMm: d.bladeChordMm,
          bladeThicknessMm: d.bladeThicknessMm,
          bladePitchDeg: d.bladePitchDeg,
        };
      } else if (group === 'turbine') {
        next = {
          ...cur,
          turbineNgvCount: d.turbineNgvCount,
          turbineBladeCount: d.turbineBladeCount,
          turbineStages: d.turbineStages,
          turbineDiameterMm: d.turbineDiameterMm,
        };
      } else if (group === 'shaft_cover') {
        next = {
          ...cur,
          shaftDiameterMm: d.shaftDiameterMm,
          bearingSpanMm: d.bearingSpanMm,
          coverThicknessMm: d.coverThicknessMm,
          tipClearanceMm: d.tipClearanceMm,
        };
      } else if (group === 'fuel') {
        next = {
          ...cur,
          accessoryMode: d.accessoryMode,
          fuelInjectorCount: d.fuelInjectorCount,
          fuelLineDiameterMm: d.fuelLineDiameterMm,
        };
      } else {
        next = {
          ...cur,
          designRpm: d.designRpm,
          turbineInletTempK: d.turbineInletTempK,
        };
      }
      saveJetEngineParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { jetEngineData: next });
      return { jetEngineParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  updateTurbofanParam: (key, value) =>
    set((s) => {
      const next = { ...s.turbofanParams, [key]: value };
      saveTurbofanParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { turbofanData: next });
      return { turbofanParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  applyTurbofanPreset: (params) =>
    set((s) => {
      const next = { ...params };
      saveTurbofanParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { turbofanData: next });
      return { turbofanParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  resetTurbofanParams: () =>
    set((s) => {
      const matched = TURBOFAN_PRESETS.find((p) => p.id === s.turbofanParams.presetId)?.params;
      const next = { ...(matched ?? DEFAULT_TURBOFAN_PARAMS) };
      saveTurbofanParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { turbofanData: next });
      return { turbofanParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  updatePistonEngineParam: (key, value) =>
    set((s) => {
      const next = { ...s.pistonEngineParams, [key]: value };
      let syncedCam = s.camshaftParams;
      let finalNext = next;
      if (s.linkedCamToPiston) {
        syncedCam = syncCamParamsFromLivePistonParams(s.camshaftParams, next);
        saveCamshaftParams(syncedCam);
        finalNext = {
          ...next,
          camCoupling: buildPistonParamsFromCamParams(syncedCam, next).camCoupling,
        };
      }
      savePistonParams(finalNext);
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        syncedCam,
        finalNext,
        s.linkedCamToPiston
      );
      return {
        pistonEngineParams: finalNext,
        ...(s.linkedCamToPiston ? { camshaftParams: syncedCam } : {}),
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  applyPistonPreset: (params) =>
    set((s) => {
      const next = { ...params };
      savePistonParams(next);
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        s.camshaftParams,
        next,
        false
      );
      return {
        pistonEngineParams: next,
        linkedCamToPiston: false,
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  resetPistonEngineParams: () =>
    set((s) => {
      const matched = PISTON_ENGINE_PRESETS.find((p) => p.id === s.pistonEngineParams.presetId)?.params;
      const next = { ...(matched ?? DEFAULT_PISTON_ENGINE_PARAMS) };
      savePistonParams(next);
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        s.camshaftParams,
        next,
        false
      );
      return {
        pistonEngineParams: next,
        linkedCamToPiston: false,
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  updateCamshaftParam: (key, value) =>
    set((s) => {
      if (!isValidSingleCamshaftParam(key, value, s.camshaftParams)) {
        return {
          camshaftRecoveryWarnings: [
            `Rejected invalid value for ${String(key)}: ${String(value)}.`,
          ],
        };
      }
      const next = { ...s.camshaftParams, [key]: value };
      saveCamshaftParams(next);
      const nextPiston = s.linkedCamToPiston
        ? buildPistonParamsFromCamParams(next, s.pistonEngineParams)
        : s.pistonEngineParams;
      if (s.linkedCamToPiston) {
        savePistonParams(nextPiston);
      }
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        next,
        nextPiston,
        s.linkedCamToPiston
      );
      return {
        camshaftParams: next,
        ...(s.linkedCamToPiston ? { pistonEngineParams: nextPiston } : {}),
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  updateCamshaftParamsBatch: (patch) =>
    set((s) => {
      const candidate: CamshaftDesignParams = {
        ...s.camshaftParams,
        ...patch,
      };
      const check = validateCamshaftDesignParams(candidate);
      if (!check.valid) {
        return {
          camshaftRecoveryWarnings: check.issues.map((i) => i.message).slice(0, 4),
        };
      }
      saveCamshaftParams(candidate);
      const nextPiston = s.linkedCamToPiston
        ? buildPistonParamsFromCamParams(candidate, s.pistonEngineParams)
        : s.pistonEngineParams;
      if (s.linkedCamToPiston) {
        savePistonParams(nextPiston);
      }
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        candidate,
        nextPiston,
        s.linkedCamToPiston
      );
      return {
        camshaftParams: candidate,
        camshaftRecoveryWarnings: [],
        ...(s.linkedCamToPiston ? { pistonEngineParams: nextPiston } : {}),
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  applyCamshaftPreset: (params) =>
    set((s) => {
      const { params: safeParams, recovered, recoveryWarnings } = hydrateCamshaftParamsFromStorage(
        params,
        DEFAULT_CAMSHAFT_PARAMS
      );
      saveCamshaftParams(safeParams);
      const nextPiston = s.linkedCamToPiston
        ? buildPistonParamsFromCamParams(safeParams, s.pistonEngineParams)
        : s.pistonEngineParams;
      if (s.linkedCamToPiston) {
        savePistonParams(nextPiston);
      }
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        safeParams,
        nextPiston,
        s.linkedCamToPiston
      );
      return {
        camshaftParams: safeParams,
        ...(s.linkedCamToPiston ? { pistonEngineParams: nextPiston } : {}),
        ...(recovered ? { camshaftRecoveryWarnings: recoveryWarnings } : {}),
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  resetCamshaftParams: (section = 'all') =>
    set((s) => {
      const cur = s.camshaftParams;
      const baseline =
        CAMSHAFT_PRESETS.find((p) => p.id === cur.presetId)?.params ??
        CAMSHAFT_PRESETS.find((p) => p.params.targetEnginePresetId === cur.targetEnginePresetId)?.params ??
        DEFAULT_CAMSHAFT_PARAMS;

      let next: CamshaftDesignParams;
      if (section === 'target_engine') {
        next = {
          ...cur,
          targetEnginePresetId: baseline.targetEnginePresetId,
          boreMm: baseline.boreMm,
          strokeMm: baseline.strokeMm,
          conRodLengthMm: baseline.conRodLengthMm,
          staticCompressionRatio: baseline.staticCompressionRatio,
          intakeValveDiaMm: baseline.intakeValveDiaMm,
          exhaustValveDiaMm: baseline.exhaustValveDiaMm,
          intakeValvesPerCyl: baseline.intakeValvesPerCyl,
          exhaustValvesPerCyl: baseline.exhaustValvesPerCyl,
          valveIncludedAngleDeg: baseline.valveIncludedAngleDeg,
          engineConfig: baseline.engineConfig,
          cylinderCount: baseline.cylinderCount,
          valvetrainArch: baseline.valvetrainArch,
        };
      } else if (section === 'timing') {
        next = {
          ...cur,
          lobeSeparationAngleDegCam: baseline.lobeSeparationAngleDegCam,
          intakeCenterlineDegCA: baseline.intakeCenterlineDegCA,
          intakeDurationAtCheckDegCA: baseline.intakeDurationAtCheckDegCA,
          exhaustDurationAtCheckDegCA: baseline.exhaustDurationAtCheckDegCA,
          checkingLiftMm: baseline.checkingLiftMm,
          rockerArmRatio: baseline.rockerArmRatio,
          valveLashMm: baseline.valveLashMm,
          exhaustValveLashMm: baseline.exhaustValveLashMm,
        };
      } else if (section === 'geometry') {
        next = {
          ...cur,
          motionLaw: baseline.motionLaw,
          followerType: baseline.followerType,
          baseCircleDiameterMm: baseline.baseCircleDiameterMm,
          intakeCamLiftMm: baseline.intakeCamLiftMm,
          exhaustCamLiftMm: baseline.exhaustCamLiftMm,
          lobeWidthMm: baseline.lobeWidthMm,
          lobeSpacingMm: baseline.lobeSpacingMm,
          shaftDiameterMm: baseline.shaftDiameterMm,
          shaftCoreBoreMm: baseline.shaftCoreBoreMm,
          lobeAngularTrimDegCam: baseline.lobeAngularTrimDegCam,
          tappetFaceDiameterMm: baseline.tappetFaceDiameterMm,
          rollerRadiusMm: baseline.rollerRadiusMm,
          noseRadiusTargetMm: baseline.noseRadiusTargetMm,
          closingDurationRatio: baseline.closingDurationRatio,
          followerOffsetMm: baseline.followerOffsetMm,
          customSplinePoints: baseline.customSplinePoints.map((pt) => ({ ...pt })),
        };
      } else if (section === 'dynamics') {
        next = {
          ...cur,
          designRpm: baseline.designRpm,
          springSeatForceN: baseline.springSeatForceN,
          springRateNPerMm: baseline.springRateNPerMm,
          effectiveValvetrainMassG: baseline.effectiveValvetrainMassG,
          springCoilBindClearanceMm: baseline.springCoilBindClearanceMm,
          springInstalledHeightMm: baseline.springInstalledHeightMm,
          springSolidHeightMm: baseline.springSolidHeightMm,
          springFreeLengthMm: baseline.springFreeLengthMm,
          springWireDiameterMm: baseline.springWireDiameterMm,
          springMeanCoilDiaMm: baseline.springMeanCoilDiaMm,
          springActiveCoils: baseline.springActiveCoils,
          camMaterialId: baseline.camMaterialId,
          fuelType: baseline.fuelType,
          oilGrade: baseline.oilGrade,
          zddpPpm: baseline.zddpPpm,
        };
      } else {
        next = {
          ...baseline,
          customSplinePoints: baseline.customSplinePoints.map((pt) => ({ ...pt })),
        };
      }

      saveCamshaftParams(next);
      const nextPiston = s.linkedCamToPiston
        ? buildPistonParamsFromCamParams(next, s.pistonEngineParams)
        : s.pistonEngineParams;
      if (s.linkedCamToPiston) {
        savePistonParams(nextPiston);
      }
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        next,
        nextPiston,
        s.linkedCamToPiston
      );
      return {
        camshaftParams: next,
        ...(s.linkedCamToPiston ? { pistonEngineParams: nextPiston } : {}),
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  syncCamshaftFromPistonEngine: () =>
    set((s) => {
      const synced = syncCamParamsFromLivePistonParams(
        s.camshaftParams,
        s.pistonEngineParams
      );
      saveCamshaftParams(synced);
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        synced,
        s.pistonEngineParams,
        s.linkedCamToPiston
      );
      return { camshaftParams: synced, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  syncPistonEngineFromCamshaft: () =>
    set((s) => {
      const nextPiston = buildPistonParamsFromCamParams(
        s.camshaftParams,
        s.pistonEngineParams
      );
      savePistonParams(nextPiston);
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        s.camshaftParams,
        nextPiston,
        true
      );
      return {
        pistonEngineParams: nextPiston,
        linkedCamToPiston: true,
        ...(projectsPatch ? { projects: projectsPatch } : {}),
        viewport: {
          ...s.viewport,
          modelSource: 'piston_ice',
          selectedPartId: null,
          pistonViewMode: 'cutaway_kinematics',
        },
      };
    }),

  setLinkedCamToPiston: (linked) =>
    set((s) => {
      const nextPiston = linked
        ? buildPistonParamsFromCamParams(s.camshaftParams, s.pistonEngineParams)
        : s.pistonEngineParams;
      if (linked) {
        savePistonParams(nextPiston);
      }
      const projectsPatch = persistActiveWorkshopBuildIfApplicable(
        s,
        s.camshaftParams,
        nextPiston,
        linked
      );
      return {
        linkedCamToPiston: linked,
        ...(linked ? { pistonEngineParams: nextPiston } : {}),
        ...(projectsPatch ? { projects: projectsPatch } : {}),
      };
    }),

  updateElectricMotorParam: (key, value) =>
    set((s) => {
      const next = { ...s.electricMotorParams, [key]: value };
      saveMotorParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { electricMotorData: next });
      return { electricMotorParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  applyElectricMotorPreset: (params) =>
    set((s) => {
      const next = { ...params };
      saveMotorParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { electricMotorData: next });
      return { electricMotorParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  resetElectricMotorParams: () =>
    set((s) => {
      const matched = ELECTRIC_MOTOR_PRESETS.find((p) => p.id === s.electricMotorParams.presetId)?.params;
      const next = { ...(matched ?? DEFAULT_ELECTRIC_MOTOR_PARAMS) };
      saveMotorParams(next);
      const projectsPatch = persistActiveDomainDataIfApplicable(s, { electricMotorData: next });
      return { electricMotorParams: next, ...(projectsPatch ? { projects: projectsPatch } : {}) };
    }),

  triggerCameraPreset: (preset) =>
    set((s) => ({
      viewport: {
        ...s.viewport,
        cameraPreset: preset,
        cameraRequestNonce: s.viewport.cameraRequestNonce + 1,
      },
    })),

  startDisassembly: () => {
    if (animationRuntime.assemblyProgress > 0.65) animationRuntime.assemblyProgress = 0;
    set((s) => ({
      viewport: {
        ...s.viewport,
        assemblyDirection: 'disassemble',
        assemblyPlaying: true,
        assemblyProgress: animationRuntime.assemblyProgress,
      },
    }));
  },

  startAssembly: () => {
    if (animationRuntime.assemblyProgress < 0.35) animationRuntime.assemblyProgress = 1;
    set((s) => ({
      viewport: {
        ...s.viewport,
        assemblyDirection: 'assemble',
        assemblyPlaying: true,
        assemblyProgress: animationRuntime.assemblyProgress,
      },
    }));
  },

  stopAssembly: () =>
    set((s) => ({
      viewport: {
        ...s.viewport,
        assemblyPlaying: false,
        assemblyProgress: animationRuntime.assemblyProgress,
      },
    })),

  toggleAssemblyPlay: () => {
    const v = get().viewport;
    if (v.assemblyPlaying) {
      get().stopAssembly();
    } else if (v.assemblyDirection === 'assemble') {
      get().startAssembly();
    } else {
      get().startDisassembly();
    }
  },

  setAssemblyProgress: (p) => {
    const clamped = Math.min(1, Math.max(0, p));
    animationRuntime.assemblyProgress = clamped;
    set((s) => ({
      viewport: { ...s.viewport, assemblyProgress: clamped, assemblyPlaying: false },
    }));
  },

  toggleEngine: () =>
    set((s) => ({ viewport: { ...s.viewport, engineRunning: !s.viewport.engineRunning } })),

  toggleWind: () =>
    set((s) => ({ viewport: { ...s.viewport, windEnabled: !s.viewport.windEnabled } })),

  addCustomMaterial: async (mat) => {
    await craftlabRepository.saveCustomMaterial(mat);
    set((s) => ({ materials: [...s.materials, mat] }));
  },

  deleteCustomMaterial: async (id) => {
    await craftlabRepository.deleteCustomMaterial(id);
    set((s) => ({ materials: s.materials.filter((m) => m.id !== id) }));
  },

  addComponent: async (comp) => {
    await craftlabRepository.saveCustomComponent(comp);
    set((s) => ({ components: [comp, ...s.components] }));
  },

  updateComponent: async (comp) => {
    if (comp.isCustom) {
      await craftlabRepository.saveCustomComponent(comp);
    }
    set((s) => ({
      components: s.components.map((c) => (c.id === comp.id ? comp : c)),
    }));
  },

  deleteComponent: async (id) => {
    await craftlabRepository.deleteCustomComponent(id);
    set((s) => ({ components: s.components.filter((c) => c.id !== id) }));
  },

  recordCalculation: async (entry) => {
    await craftlabRepository.appendCalcHistory(entry);
    set((s) => ({ calcHistory: [entry, ...s.calcHistory].slice(0, 50) }));
  },

  addSimulationResult: (res) =>
    set((s) => ({ simulations: [res, ...s.simulations].slice(0, 20) })),

  resetAllLocalData: async () => {
    storageEpoch += 1;
    await Promise.allSettled(Array.from(projectWriteQueue.values()));
    projectWriteQueue.clear();
    await craftlabRepository.clearAllData();
    animationRuntime.assemblyProgress = 0;
    animationRuntime.spool = 0;
    animationRuntime.startSparkTimer = 0;
    animationRuntime.wasRunning = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(SESSION_ENGINE_KEY);
        window.localStorage.removeItem(SESSION_TURBOFAN_KEY);
        window.localStorage.removeItem(SESSION_PISTON_KEY);
        window.localStorage.removeItem(SESSION_CAMSHAFT_KEY);
        window.localStorage.removeItem(SESSION_MOTOR_KEY);
        window.localStorage.removeItem(SESSION_UI_KEY);
        window.localStorage.removeItem('craftlab.camshaftUi.v1');
        window.localStorage.removeItem('craftlab.camshaftChartTab.v1');
        window.localStorage.removeItem('craftlab.camshaftMeasureDraft.v1');
      }
    } catch {
      // ignore
    }
    const example = createExampleF22Project();
    await craftlabRepository.saveProject(example);
    saveSessionUi({ activeProjectId: example.id, activeRoute: 'dashboard', modelSource: 'real_f22' });
    set((s) => ({
      projects: [example],
      activeProjectId: example.id,
      activity: [],
      materials: DEFAULT_MATERIALS,
      components: DEFAULT_LIBRARY_COMPONENTS,
      calcHistory: [],
      simulations: [],
      jetEngineParams: { ...DEFAULT_JET_ENGINE_PARAMS },
      turbofanParams: { ...DEFAULT_TURBOFAN_PARAMS },
      pistonEngineParams: { ...DEFAULT_PISTON_ENGINE_PARAMS },
      camshaftParams: { ...DEFAULT_CAMSHAFT_PARAMS },
      camshaftRecoveryWarnings: [],
      linkedCamToPiston: false,
      electricMotorParams: { ...DEFAULT_ELECTRIC_MOTOR_PARAMS },
      viewport: {
        ...s.viewport,
        engineRunning: false,
        assemblyPlaying: false,
        assemblyProgress: 0,
        selectedPartId: null,
        visualizationMode: 'solid',
      },
    }));
  },
}));
