import React, { Component, Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import {
  Grid,
  Html,
  Line,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Flame,
  Layers,
  Maximize2,
  Minimize,
  Pause,
  Play,
  Repeat,
  Ruler,
  Scissors,
  Sliders,
  SlidersHorizontal,
  Square,
  Tag,
  Wind,
  Zap,
} from 'lucide-react';
import type { AircraftDesignState } from '@/types/aircraft';
import {
  useAppStore,
  type CameraPreset,
  type EngineSystemFocus,
  type ModelSourceId,
  type RepoCadOverlay,
  type VisualizationMode,
} from '@/stores/useAppStore';
import {
  ASSEMBLY_PART_MAP,
  getAssemblyStageLabel,
} from '@/modules/aircraft/geometry/assemblyConfig';
import {
  getEngineSectionLabels,
  type EngineCoverMode,
  type EngineSectionId,
} from '@/modules/jet-engine/parametricEngine';
import { AircraftSceneModel } from '../geometry/AircraftSceneModel';
import { RealF22Model } from '../geometry/RealF22Model';
import { F110TurbofanModel } from '../geometry/F110TurbofanModel';
import { getSimpleEngineParts, SimpleMicroJetModel } from '../geometry/SimpleMicroJetModel';
import { JetEngineEffects } from '../effects/JetEngineEffects';
import { WindFlowEffects } from '../effects/WindFlowEffects';
import { animationRuntime } from '../animationRuntime';
import { CadDropdown, SafeRangeSlider } from '@/components/ui/CadPrimitives';
import {
  ViewportIconMenu,
  ViewportIconPopover,
  ViewportIconToggle,
} from '@/components/ui/ViewportOverlayControls';
import { attachWebGLContextRecovery, usePageVisibility } from '@/hooks/usePageVisibility';
import { getCoverModeLabels, useLanguage } from '@/core/i18n';

const MM_TO_M = 0.001;
const NATIVE_LENGTH_M = 1.96;
const NATIVE_SPAN_M = 1.342;

const CAMERA_PRESET_POSITIONS: Record<CameraPreset, [number, number, number]> = {
  isometric: [-1.85, 1.05, 1.95],
  reset: [-1.85, 1.05, 1.95],
  front: [-2.75, 0.14, 0.001],
  rear: [2.75, 0.14, 0.001],
  top: [0.001, 3.1, 0.001],
  bottom: [0.001, -3.1, 0.001],
  left: [0.001, 0.12, -2.75],
  right: [0.001, 0.12, 2.75],
};

function CameraRig({
  preset,
  nonce,
  projection,
}: {
  preset: CameraPreset;
  nonce: number;
  projection: 'perspective' | 'orthographic';
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, invalidate } = useThree();

  useEffect(() => {
    const pos = CAMERA_PRESET_POSITIONS[preset] ?? CAMERA_PRESET_POSITIONS.isometric;
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(0, 0, 0);
    if ('zoom' in camera && projection === 'orthographic') {
      camera.zoom = 230;
    }
    camera.updateProjectionMatrix();
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
    invalidate();
  }, [preset, nonce, projection, camera, invalidate]);

  useEffect(() => {
    invalidate();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={0.45}
      maxDistance={9}
    />
  );
}

class WebGLErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-[#F4F6F9] p-6 text-center">
          <div className="max-w-md border border-[#292929] bg-[#111111] p-4 rounded-[3px]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#F2B84B]">
              3D WebGL Context Unavailable
            </h3>
            <p className="text-xs text-[#A1A1AA] mt-1.5">
              Three.js could not initialize a WebGL context in this browser environment.
              Parametric geometry generation and vertex symmetry validation remain active in the
              engineering core.
            </p>
            <p className="text-caption font-mono-num text-[#A1A1AA] mt-2">{this.state.message}</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ModelLoadingFallback() {
  return (
    <mesh rotation={[Math.PI / 4, Math.PI / 4, 0]}>
      <octahedronGeometry args={[0.16, 0]} />
      <meshBasicMaterial color="#00D9FF" wireframe transparent opacity={0.65} />
    </mesh>
  );
}

const VIZ_MODES: Array<{ id: VisualizationMode; label: string }> = [
  { id: 'solid', label: 'Solid' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'transparent', label: 'Transparent' },
  { id: 'xray', label: 'X-Ray' },
  { id: 'exploded', label: 'Exploded' },
  { id: 'isolate', label: 'Isolate' },
  { id: 'section', label: 'Section' },
  { id: 'measure', label: 'Measure' },
];

const CAMERA_VIEWS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'isometric', label: 'Iso' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bot' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'reset', label: 'Reset' },
];

export function DesignViewport({
  aircraft,
  cgMm,
  mobileSettingsOpen = false,
  onToggleMobileSettings,
  actionBarRef,
}: {
  aircraft: AircraftDesignState;
  cgMm: { x: number; y: number; z: number };
  mobileSettingsOpen?: boolean;
  onToggleMobileSettings?: () => void;
  actionBarRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const { language, t } = useLanguage();
  const {
    viewport,
    jetEngineParams,
    turbofanParams,
    setViewport,
    triggerCameraPreset,
    startDisassembly,
    startAssembly,
    stopAssembly,
    toggleAssemblyPlay,
    setAssemblyProgress,
    toggleEngine,
    toggleWind,
  } = useAppStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [controlsDockOpen, setControlsDockOpen] = useState(true);
  const isPageVisible = usePageVisibility();
  const webglCleanupRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      webglCleanupRef.current?.();
      webglCleanupRef.current = null;
    },
    []
  );

  useEffect(() => {
    const onFsChange = () => {
      const nativeActive = document.fullscreenElement === containerRef.current;
      setIsFullscreen(nativeActive);
      if (!nativeActive) setCssFullscreen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && cssFullscreen) {
        setCssFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cssFullscreen]);

  const fullscreenActive = isFullscreen || cssFullscreen;

  const toggleFullscreen = async () => {
    if (fullscreenActive) {
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // ignore
        }
      }
      setCssFullscreen(false);
      setIsFullscreen(false);
      return;
    }

    const el = containerRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
        setIsFullscreen(true);
        return;
      } catch {
        // Fallback cleanly to viewport-fill CSS fullscreen
      }
    }
    setCssFullscreen(true);
  };

  const g = aircraft.geometry;
  const lengthM = g.overallLengthMm * MM_TO_M;
  const spanM = g.wingspanMm * MM_TO_M;
  const spanHalfM = spanM * 0.5;
  const centerXOffsetM = -lengthM * 0.5;

  const scaleX = lengthM / NATIVE_LENGTH_M;
  const scaleZ = spanM / NATIVE_SPAN_M;
  const scaleY = scaleX * (g.fuselageHeightMm / 165);

  const cgWorld: [number, number, number] = [
    cgMm.x * MM_TO_M + centerXOffsetM,
    cgMm.y * MM_TO_M,
    cgMm.z * MM_TO_M,
  ];
  const cgRefFwdX = aircraft.cgReferenceRegionMm.forwardLimitXMm * MM_TO_M + centerXOffsetM;
  const cgRefAftX = aircraft.cgReferenceRegionMm.aftLimitXMm * MM_TO_M + centerXOffsetM;
  const assemblyPct = Math.round(viewport.assemblyProgress * 100);
  const stageLabel = getAssemblyStageLabel(viewport.assemblyProgress);
  const isEngineView =
    viewport.modelSource === 'f110_turbofan' || viewport.modelSource === 'simple_microjet';
  const isStandalonePropulsionView = isEngineView;
  const localizedSimpleParts = getSimpleEngineParts(language);
  const localizedSectionLabels = getEngineSectionLabels(language);
  const coverLabelMap = getCoverModeLabels(language);
  const selectedMeta = viewport.selectedPartId
    ? ASSEMBLY_PART_MAP[viewport.selectedPartId] ??
      localizedSimpleParts[viewport.selectedPartId]
    : null;

  const modelChoices: Array<{ id: ModelSourceId; label: string }> = [
    { id: 'real_f22', label: 'F-22 3D' },
    { id: 'f110_turbofan', label: 'F110 Jet' },
    { id: 'simple_microjet', label: 'Micro-Jet' },
    { id: 'parametric_cad', label: 'CAD Mesh' },
  ];

  const resetViewportAndFx = () => {
    setAssemblyProgress(0);
    setViewport({
      visualizationMode: 'solid',
      engineRunning: false,
      engineThrottlePct: 65,
      windEnabled: false,
      gearDeployed: true,
      engineCutaway: true,
      engineCoverMode: 'no_cover',
      engineSectionFocus: 'all',
      engineFocusIsolation: 'isolate_only',
      engineSystemFocus: 'all',
      selectedPartId: null,
      assemblyLoop: false,
      assemblySpeed: 1,
    });
    triggerCameraPreset('reset');
  };

  const coverModes: Array<{ id: EngineCoverMode; label: string }> = [
    {
      id: 'no_cover',
      label: t('Open Core (No Cover)', 'Tanpa Cover (Terbuka)'),
    },
    { id: 'half_cutaway', label: t('Half Cutaway (180 deg)', 'Potongan Setengah (180 deg)') },
    { id: 'ghost_cover', label: t('Ghost Cover', 'Casing Transparan') },
    { id: 'full_cover', label: coverLabelMap.full_cover.full },
  ];

  const engineComponentOptions = [
    {
      value: '',
      label: t('All / Click in 3D', 'Semua / Klik di 3D'),
      shortLabel: t('Select 3D Part', 'Pilih Part 3D'),
    },
    ...Object.values(localizedSimpleParts).map((part) => ({
      value: part.id,
      label: part.label,
      shortLabel: part.label.replace(/^(Section|Bagian) [A-G]: /, ''),
    })),
  ];

  const sectionOrder: EngineSectionId[] = [
    'all',
    'sec_a_inlet_fan',
    'sec_b_compressor',
    'sec_c_combustor',
    'sec_d_turbine',
    'sec_e_shaft_bearings',
    'sec_f_nozzle',
    'sec_g_accessories',
  ];

  return (
    <div
      ref={containerRef}
      className={`${
        cssFullscreen
          ? 'fixed inset-0 z-50 h-dvh w-screen overflow-hidden'
          : 'relative w-full'
      } bg-[#F4F6F9] flex flex-col`}
    >
      {/* Slim Upper Model Switcher + Mobile Settings Trigger Bar */}
      <div
        ref={actionBarRef}
        className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1 flex items-center justify-between gap-1.5 z-30"
      >
        <div
          className="grid grid-cols-4 sm:inline-flex flex-1 sm:flex-none rounded-[2px] border border-[#292929] overflow-hidden min-w-0"
          role="group"
          aria-label="3D Model Selector"
        >
          {modelChoices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              onClick={() => {
                setAssemblyProgress(0);
                setViewport({
                  modelSource: choice.id,
                  selectedPartId: null,
                  engineSystemFocus: 'all',
                });
              }}
              aria-pressed={viewport.modelSource === choice.id}
              className={`min-h-[30px] md:min-h-[28px] px-1.5 sm:px-2.5 text-2xs sm:text-caption font-medium text-center truncate transition-colors cursor-pointer ${
                viewport.modelSource === choice.id
                  ? 'bg-[#00D9FF] text-[#080808] font-semibold'
                  : 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5]'
              }`}
            >
              {choice.label}
            </button>
          ))}
        </div>

        {onToggleMobileSettings && (
          <button
            type="button"
            data-testid="design-mobile-settings-trigger"
            onClick={() => {
              if (!mobileSettingsOpen && typeof window !== 'undefined' && window.scrollY > 0) {
                window.scrollTo({ top: 0 });
              }
              onToggleMobileSettings();
            }}
            aria-expanded={mobileSettingsOpen}
            aria-controls="design-mobile-settings-panel"
            aria-label={t('Aircraft Settings', 'Setting Pesawat')}
            className={`lg:hidden cursor-pointer min-h-[30px] md:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 text-2xs sm:text-caption font-semibold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 ${
              mobileSettingsOpen
                ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF]'
                : 'border-[#292929] bg-[#141414] text-[#E5E7EB] hover:border-[#00D9FF]/60 hover:text-[#00D9FF]'
            }`}
          >
            <Sliders className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{t('Settings', 'Setting')}</span>
          </button>
        )}
      </div>

      {/* Dedicated Bare-Engine Cover Dropdown, Quick Part Picker & Section Focus Strip (Desktop full, Mobile focus strip only) */}
      {isEngineView && (
        <div className="shrink-0 bg-[#111111] border-b border-[#292929] px-2 py-1 space-y-1 z-20">
          <div className="hidden md:flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <CadDropdown
                ariaLabel={t('Engine Cover Mode', 'Mode Penutup Mesin')}
                value={viewport.engineCoverMode}
                buttonText={coverModes.find((c) => c.id === viewport.engineCoverMode)?.label}
                ariaPressed={viewport.engineCoverMode !== 'full_cover'}
                activeHighlight={viewport.engineCoverMode !== 'full_cover'}
                options={coverModes.map((cm) => ({ value: cm.id, label: cm.label }))}
                onChange={(val) => setViewport({ engineCoverMode: val })}
                className="w-[175px]"
              />
              {viewport.modelSource === 'simple_microjet' && (
                <>
                  <CadDropdown
                    ariaLabel={t('Select 3D Component', 'Pilih Komponen 3D')}
                    prefix={t('Parts', 'Komponen')}
                    value={viewport.selectedPartId ?? ''}
                    options={engineComponentOptions}
                    onChange={(val) => setViewport({ selectedPartId: val || null })}
                    className="w-[215px]"
                  />
                  <CadDropdown
                    ariaLabel={t('Repo CAD Reference', 'Referensi CAD Repo')}
                    prefix={t('CAD Ref', 'Ref CAD')}
                    value={viewport.repoCadOverlay}
                    options={[
                      { value: 'none' as RepoCadOverlay, label: 'Off', shortLabel: 'Off' },
                      {
                        value: 'kj66_cutaway' as RepoCadOverlay,
                        label: 'KJ-66 Cutaway (Aditya200247)',
                        shortLabel: 'KJ-66 Cutaway',
                      },
                      {
                        value: 'kj66_full' as RepoCadOverlay,
                        label: 'KJ-66 Full (Aditya200247)',
                        shortLabel: 'KJ-66 Full',
                      },
                      {
                        value: 'fuel_chamber' as RepoCadOverlay,
                        label: 'Fuel Chamber (Turbo3D)',
                        shortLabel: 'Fuel Chamber',
                      },
                    ]}
                    onChange={(val) => setViewport({ repoCadOverlay: val })}
                    className="w-[195px]"
                  />
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                setViewport({
                  engineFocusIsolation:
                    viewport.engineFocusIsolation === 'isolate_only'
                      ? 'ghost_context'
                      : 'isolate_only',
                })
              }
              aria-pressed={viewport.engineFocusIsolation === 'isolate_only'}
              className="min-h-[28px] px-2.5 text-caption rounded-[2px] border border-[#292929] bg-[#171717] text-[#FF9B45] hover:border-[#FF9B45]"
              title={t(
                'Toggle whether unfocused sections are completely hidden or shown faint',
                'Pilih apakah bagian yang tidak difokuskan disembunyikan penuh atau samar'
              )}
            >
              {t('Focus Mode:', 'Mode Fokus:')}{' '}
              {viewport.engineFocusIsolation === 'isolate_only'
                ? t('Selected Only', 'Hanya Bagian Ini')
                : t('Ghost Context', 'Ghost Konteks')}
            </button>
          </div>

          <div
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
            role="group"
            aria-label={t('Engine Section Focus', 'Fokus Bagian Mesin')}
          >
            <span className="text-2xs font-semibold uppercase tracking-wider text-[#A1A1AA] mr-1 shrink-0">
              {t('Focus:', 'Fokus:')}
            </span>
            {sectionOrder.map((secId) => {
              const info = localizedSectionLabels[secId];
              const active = viewport.engineSectionFocus === secId;
              return (
                <button
                  key={secId}
                  type="button"
                  onClick={() => setViewport({ engineSectionFocus: secId })}
                  aria-pressed={active}
                  title={info.label}
                  className={`min-h-[28px] whitespace-nowrap px-2 text-caption rounded-[2px] border shrink-0 transition-colors ${
                    active
                      ? 'bg-[#171717] border-[#00D9FF] text-[#00D9FF] font-semibold'
                      : 'bg-[#0D0D0D] border-[#292929] text-[#D4D4D4] hover:border-[#3A3A3A]'
                  }`}
                >
                  {info.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Section Cut Slider when Section Mode active */}
      {viewport.visualizationMode === 'section' && (
        <div className="shrink-0 bg-[#111111] border-b border-[#292929] px-3 py-1.5 flex items-center gap-3 text-xs z-10">
          <Scissors className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
          <label htmlFor="section-plane-slider" className="text-[#D4D4D4] shrink-0">
            X Section Cut:
          </label>
          <SafeRangeSlider
            id="section-plane-slider"
            min={5}
            max={98}
            value={viewport.sectionClipPercent}
            onChange={(val) => setViewport({ sectionClipPercent: val })}
            className="flex-1 h-1.5 bg-[#292929] accent-[#00D9FF]"
          />
          <span className="font-mono-num text-[#00D9FF] w-20 text-right">
            {Math.round((viewport.sectionClipPercent / 100) * aircraft.geometry.overallLengthMm)} mm
          </span>
        </div>
      )}

      {/* Three.js White Light-Studio Canvas with Google-Maps-Style Bare Floating Controls */}
      <div
        data-testid="design-canvas-stage"
        className={
          cssFullscreen
            ? 'relative flex-1 min-h-0 overflow-hidden'
            : 'relative w-full h-[350px] sm:h-[380px] lg:h-[clamp(300px,49dvh,500px)] overflow-hidden'
        }
      >
        {/* Top-Left Mobile-Only Engine Shortcuts when F110 / Micro-Jet active */}
        {isEngineView && (
          <div className="md:hidden absolute top-2 left-2 z-20 flex flex-col items-center gap-0.5">
            <ViewportIconMenu
              ariaLabel={t('Engine Cover Mode', 'Mode Penutup Mesin')}
              headerLabel={t('Engine Cover', 'Penutup Mesin')}
              placement="right"
              icon={<Eye className="w-4 h-4" aria-hidden="true" />}
              active={viewport.engineCoverMode !== 'full_cover'}
              value={viewport.engineCoverMode}
              options={coverModes.map((cm) => ({ value: cm.id, label: cm.label }))}
              onChange={(val) => setViewport({ engineCoverMode: val })}
              popupWidth={196}
            />
            {viewport.modelSource === 'simple_microjet' && (
              <>
                <ViewportIconMenu
                  ariaLabel={t('Select 3D Component', 'Pilih Komponen 3D')}
                  headerLabel={t('Components', 'Komponen')}
                  placement="right"
                  icon={<Box className="w-4 h-4" aria-hidden="true" />}
                  active={Boolean(viewport.selectedPartId)}
                  value={viewport.selectedPartId ?? ''}
                  options={engineComponentOptions.map((o) => ({ value: o.value, label: o.label }))}
                  onChange={(val) => setViewport({ selectedPartId: val || null })}
                  popupWidth={230}
                />
                <ViewportIconMenu
                  ariaLabel={t('Repo CAD Reference', 'Referensi CAD Repo')}
                  headerLabel="CAD Reference"
                  placement="right"
                  icon={<Tag className="w-4 h-4" aria-hidden="true" />}
                  active={viewport.repoCadOverlay !== 'none'}
                  value={viewport.repoCadOverlay}
                  options={[
                    { value: 'none' as RepoCadOverlay, label: 'Off' },
                    { value: 'kj66_cutaway' as RepoCadOverlay, label: 'KJ-66 Cutaway' },
                    { value: 'kj66_full' as RepoCadOverlay, label: 'KJ-66 Full' },
                    { value: 'fuel_chamber' as RepoCadOverlay, label: 'Fuel Chamber' },
                  ]}
                  onChange={(val) => setViewport({ repoCadOverlay: val })}
                  popupWidth={196}
                />
              </>
            )}
          </div>
        )}

        {/* Top-Right Bare Overlay Controls: Camera, Mode, Overlays/Helpers, Fullscreen */}
        <div className="absolute top-2 right-2 z-20 flex flex-col items-center gap-0.5">
          <ViewportIconMenu
            ariaLabel="Camera Presets"
            headerLabel="Camera & Projection"
            icon={<Camera className="w-4 h-4" aria-hidden="true" />}
            value={viewport.cameraPreset}
            options={CAMERA_VIEWS.map((v) => ({ value: v.id, label: v.label }))}
            onChange={(val) => triggerCameraPreset(val)}
            extraContent={
              <button
                type="button"
                onClick={() =>
                  setViewport({
                    cameraProjection:
                      viewport.cameraProjection === 'perspective' ? 'orthographic' : 'perspective',
                  })
                }
                className="px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border border-[#00D9FF]/50 bg-[#171717] text-[#00D9FF]"
              >
                {viewport.cameraProjection === 'perspective' ? 'PERSP' : 'ORTHO'}
              </button>
            }
            popupWidth={184}
          />
          <ViewportIconMenu
            ariaLabel="Visualization Mode"
            buttonAriaLabel={`Mode: ${
              VIZ_MODES.find((m) => m.id === viewport.visualizationMode)?.label ?? 'Solid'
            }`}
            headerLabel="Display Mode"
            icon={<Layers className="w-4 h-4" aria-hidden="true" />}
            active={viewport.visualizationMode !== 'solid'}
            value={viewport.visualizationMode}
            options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
            onChange={(val) => setViewport({ visualizationMode: val })}
            popupWidth={180}
          />
          <ViewportIconPopover
            ariaLabel="3D Display Overlays"
            headerLabel="3D Display Overlays"
            icon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
            active={
              viewport.showAxes ||
              viewport.showCenterline ||
              viewport.showBoundingBoxes ||
              viewport.showLabels ||
              viewport.showCGMarker
            }
            popupWidth={210}
          >
            <div className="grid grid-cols-2 gap-1 text-caption">
              {[
                {
                  label: 'Grid',
                  active: viewport.showGrid,
                  onClick: () => setViewport({ showGrid: !viewport.showGrid }),
                },
                {
                  label: 'XYZ Axes',
                  active: viewport.showAxes,
                  onClick: () => setViewport({ showAxes: !viewport.showAxes }),
                },
                {
                  label: 'Centerline',
                  active: viewport.showCenterline,
                  onClick: () => setViewport({ showCenterline: !viewport.showCenterline }),
                },
                {
                  label: 'Bounds',
                  active: viewport.showBoundingBoxes,
                  onClick: () => setViewport({ showBoundingBoxes: !viewport.showBoundingBoxes }),
                },
                {
                  label: 'Labels',
                  active: viewport.showLabels,
                  onClick: () => setViewport({ showLabels: !viewport.showLabels }),
                },
                {
                  label: 'CG Marker',
                  active: viewport.showCGMarker,
                  onClick: () => setViewport({ showCGMarker: !viewport.showCGMarker }),
                },
              ].map((ov) => (
                <button
                  key={ov.label}
                  type="button"
                  onClick={ov.onClick}
                  aria-pressed={ov.active}
                  className={`min-h-[28px] px-2 py-1 rounded-[2px] border text-left transition-colors ${
                    ov.active
                      ? 'border-[#00D9FF]/60 bg-[#00D9FF]/12 text-[#00D9FF] font-semibold'
                      : 'border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#3A3A3A]'
                  }`}
                >
                  {ov.label}
                </button>
              ))}
            </div>
          </ViewportIconPopover>
          <ViewportIconToggle
            ariaLabel={fullscreenActive ? 'Exit Fullscreen' : 'Fullscreen'}
            title={fullscreenActive ? 'Exit Fullscreen (Esc)' : 'Enter Fullscreen'}
            active={fullscreenActive}
            onClick={() => void toggleFullscreen()}
            icon={
              fullscreenActive ? (
                <Minimize className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
              )
            }
          />
        </div>

        <WebGLErrorBoundary>
          <Canvas
            frameloop={
              isPageVisible &&
              (viewport.engineRunning || viewport.assemblyPlaying || viewport.windEnabled)
                ? 'always'
                : 'demand'
            }
            dpr={[1, 1.5]}
            gl={{ antialias: true, localClippingEnabled: true, powerPreference: 'high-performance' }}
            onCreated={({ gl, invalidate }) => {
              webglCleanupRef.current?.();
              webglCleanupRef.current = attachWebGLContextRecovery(gl, () => invalidate());
            }}
            onPointerMissed={() => setViewport({ selectedPartId: null })}
          >
            {/* Clean White Studio CAD Background so dark stealth F-22 geometry is crystal clear */}
            <color attach="background" args={['#F5F7FA']} />
            {viewport.cameraProjection === 'perspective' ? (
              <PerspectiveCamera
                makeDefault
                position={[-1.85, 1.05, 1.95]}
                fov={38}
                near={0.05}
                far={50}
              />
            ) : (
              <OrthographicCamera
                makeDefault
                position={[-1.85, 1.05, 1.95]}
                zoom={230}
                near={-10}
                far={50}
              />
            )}

            {/* Studio 3-point + Hemisphere Aerospace Lighting */}
            <hemisphereLight args={['#FFFFFF', '#CBD5E1', 0.95]} />
            <directionalLight position={[-4, 7, 5]} intensity={1.35} color="#FFFFFF" />
            <directionalLight position={[5, 4, -4]} intensity={0.8} color="#E2E8F0" />
            <directionalLight position={[0, -5, 2]} intensity={0.45} color="#F8FAFC" />

            {viewport.showGrid && (
              <Grid
                position={[0, -0.24, 0]}
                args={[6, 6]}
                cellSize={0.1}
                cellThickness={0.55}
                cellColor="#CBD5E1"
                sectionSize={0.5}
                sectionThickness={1.1}
                sectionColor="#94A3B8"
                fadeDistance={9}
                infiniteGrid
              />
            )}

            {viewport.showAxes && <axesHelper args={[0.75]} />}

            {viewport.modelSource === 'real_f22' ? (
              <Suspense fallback={<ModelLoadingFallback />}>
                <RealF22Model
                  aircraft={aircraft}
                  visualizationMode={viewport.visualizationMode}
                  selectedPartId={viewport.selectedPartId}
                  onSelectPart={(id) => setViewport({ selectedPartId: id })}
                  showBoundingBoxes={viewport.showBoundingBoxes}
                  showLabels={viewport.showLabels}
                  sectionClipPercent={viewport.sectionClipPercent}
                  assemblyPlaying={viewport.assemblyPlaying}
                  assemblyDirection={viewport.assemblyDirection}
                  assemblyLoop={viewport.assemblyLoop}
                  assemblySpeed={viewport.assemblySpeed}
                  gearDeployed={viewport.gearDeployed}
                  engineRunning={viewport.engineRunning}
                />
              </Suspense>
            ) : viewport.modelSource === 'f110_turbofan' ? (
              <Suspense fallback={<ModelLoadingFallback />}>
                <F110TurbofanModel
                  jetParams={jetEngineParams}
                  turbofanParams={turbofanParams}
                  visualizationMode={viewport.visualizationMode}
                  selectedPartId={viewport.selectedPartId}
                  onSelectPart={(id) => setViewport({ selectedPartId: id })}
                  showLabels={viewport.showLabels}
                  sectionClipPercent={viewport.sectionClipPercent}
                  assemblyPlaying={viewport.assemblyPlaying}
                  assemblyDirection={viewport.assemblyDirection}
                  assemblyLoop={viewport.assemblyLoop}
                  assemblySpeed={viewport.assemblySpeed}
                  engineRunning={viewport.engineRunning}
                  engineThrottlePct={viewport.engineThrottlePct}
                  windEnabled={viewport.windEnabled}
                  engineCoverMode={viewport.engineCoverMode}
                  engineSystemFocus={viewport.engineSystemFocus}
                  engineSectionFocus={viewport.engineSectionFocus}
                  engineFocusIsolation={viewport.engineFocusIsolation}
                />
              </Suspense>
            ) : viewport.modelSource === 'simple_microjet' ? (
              <SimpleMicroJetModel
                jetParams={jetEngineParams}
                visualizationMode={viewport.visualizationMode}
                selectedPartId={viewport.selectedPartId}
                onSelectPart={(id) => setViewport({ selectedPartId: id })}
                showLabels={viewport.showLabels}
                assemblyPlaying={viewport.assemblyPlaying}
                assemblyDirection={viewport.assemblyDirection}
                assemblyLoop={viewport.assemblyLoop}
                assemblySpeed={viewport.assemblySpeed}
                engineRunning={viewport.engineRunning}
                engineThrottlePct={viewport.engineThrottlePct}
                windEnabled={viewport.windEnabled}
                engineCoverMode={viewport.engineCoverMode}
                engineSystemFocus={viewport.engineSystemFocus}
                engineSectionFocus={viewport.engineSectionFocus}
                engineFocusIsolation={viewport.engineFocusIsolation}
                repoCadOverlay={viewport.repoCadOverlay}
              />
            ) : (
              <AircraftSceneModel
                aircraft={aircraft}
                visualizationMode={viewport.visualizationMode}
                selectedPartId={viewport.selectedPartId}
                onSelectPart={(id) => setViewport({ selectedPartId: id })}
                showBoundingBoxes={viewport.showBoundingBoxes}
                showLabels={viewport.showLabels}
                sectionClipPercent={viewport.sectionClipPercent}
              />
            )}

            {/* Aircraft Twin Jet Afterburner Plumes & Wind Tunnel Streamlines */}
            {!isStandalonePropulsionView && (
              <>
                <JetEngineEffects
                  engineRunning={viewport.engineRunning}
                  throttlePct={viewport.engineThrottlePct}
                  scaleXYZ={[scaleX, scaleY, scaleZ]}
                />
                <WindFlowEffects
                  enabled={viewport.windEnabled}
                  airspeedMs={aircraft.aeroTestConditions.airspeedMs}
                  wingspanM={spanM}
                  lengthM={lengthM}
                  engineRunning={viewport.engineRunning}
                />
              </>
            )}

            {/* Aircraft Symmetry Centerline (Z = 0) */}
            {!isStandalonePropulsionView && viewport.showCenterline && (
              <Line
                points={[
                  [centerXOffsetM - 0.25, 0, 0],
                  [centerXOffsetM + lengthM + 0.25, 0, 0],
                ]}
                color="#0284C7"
                lineWidth={1.3}
                dashed
                dashSize={0.06}
                gapSize={0.03}
              />
            )}

            {/* Center of Gravity 3D Marker & User Reference Region */}
            {!isEngineView && viewport.showCGMarker && (
              <group>
                <mesh position={cgWorld}>
                  <sphereGeometry args={[0.025, 16, 16]} />
                  <meshBasicMaterial color="#EA580C" />
                </mesh>
                <Line
                  points={[
                    [cgWorld[0], cgWorld[1] - 0.14, cgWorld[2]],
                    [cgWorld[0], cgWorld[1] + 0.14, cgWorld[2]],
                  ]}
                  color="#EA580C"
                  lineWidth={1.6}
                />
                <Line
                  points={[
                    [cgWorld[0], cgWorld[1], cgWorld[2] - 0.14],
                    [cgWorld[0], cgWorld[1], cgWorld[2] + 0.14],
                  ]}
                  color="#EA580C"
                  lineWidth={1.6}
                />
                <mesh position={[(cgRefFwdX + cgRefAftX) / 2, 0, 0]}>
                  <boxGeometry args={[Math.max(0.01, cgRefAftX - cgRefFwdX), 0.16, 0.22]} />
                  <meshBasicMaterial color="#059669" wireframe transparent opacity={0.55} />
                </mesh>
                {(viewport.showLabels || viewport.visualizationMode === 'measure') && (
                  <Html position={[cgWorld[0], cgWorld[1] + 0.18, cgWorld[2]]} center distanceFactor={2.6} zIndexRange={[10, 0]}>
                    <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#FF9B45] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#FF9B45] rounded-[2px]">
                      CG X:{cgMm.x.toFixed(0)} Z:{cgMm.z.toFixed(1)} mm
                    </div>
                  </Html>
                )}
              </group>
            )}

            {/* Measurement Mode Dimension Lines & Annotations */}
            {viewport.visualizationMode === 'measure' && (
              <group>
                <Line
                  points={[
                    [centerXOffsetM + (g.wingXPositionMm + g.wingRootChordMm * 0.5) * MM_TO_M, 0.24, -spanHalfM],
                    [centerXOffsetM + (g.wingXPositionMm + g.wingRootChordMm * 0.5) * MM_TO_M, 0.24, spanHalfM],
                  ]}
                  color="#0284C7"
                  lineWidth={1.6}
                />
                <Html
                  position={[
                    centerXOffsetM + (g.wingXPositionMm + g.wingRootChordMm * 0.5) * MM_TO_M,
                    0.34,
                    0,
                  ]}
                  center
                  distanceFactor={2.6}
                  zIndexRange={[10, 0]}
                >
                  <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#00D9FF] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#00D9FF] rounded-[2px]">
                    Span: {g.wingspanMm} mm
                  </div>
                </Html>

                <Line
                  points={[
                    [centerXOffsetM, -0.22, spanHalfM + 0.18],
                    [centerXOffsetM + lengthM, -0.22, spanHalfM + 0.18],
                  ]}
                  color="#B45309"
                  lineWidth={1.6}
                />
                <Html position={[0, -0.22, spanHalfM + 0.3]} center distanceFactor={2.6} zIndexRange={[10, 0]}>
                  <div className="pointer-events-none select-none whitespace-nowrap bg-[#111111]/95 border border-[#F2B84B] px-1.5 py-0.5 text-micro sm:text-2xs font-mono-num text-[#F2B84B] rounded-[2px]">
                    Length: {g.overallLengthMm} mm
                  </div>
                </Html>
              </group>
            )}

            <CameraRig
              preset={viewport.cameraPreset}
              nonce={viewport.cameraRequestNonce}
              projection={viewport.cameraProjection}
            />
          </Canvas>
        </WebGLErrorBoundary>
      </div>

      {/* Docked Mode Status, Axis Legend, CG Coordinate & Selected Part Rail (Unobstructed 3D Canvas) */}
      <div
        data-testid="design-hud-dock"
        className="shrink-0 bg-[#0E1013] border-t border-[#292929] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-2xs font-mono-num text-[#D4D4D4] z-20"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <div className="bg-[#141414] border border-[#292929] px-1.5 py-0.5 rounded-[2px] flex items-center gap-1.5 shrink-0">
            <span className="text-[#EF5350]">X:Long</span>
            <span className="text-[#28C78A]">Y:Vert</span>
            <span className="text-[#00D9FF]">Z:Lat(CL=0)</span>
          </div>

          {!isEngineView && viewport.showCGMarker && (
            <div className="bg-[#FF9B45]/10 border border-[#FF9B45]/50 px-1.5 py-0.5 rounded-[2px] text-[#FF9B45] shrink-0">
              CG X:{cgMm.x.toFixed(0)} Z:{cgMm.z.toFixed(1)} mm
            </div>
          )}

          {viewport.visualizationMode === 'measure' && (
            <>
              <div className="bg-[#111111] border border-[#00D9FF]/60 px-1.5 py-0.5 rounded-[2px] text-[#00D9FF] flex items-center gap-1">
                <Ruler className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{t('Measurement annotations active', 'Anotasi pengukuran aktif')}</span>
              </div>
              <span className="px-1.5 py-0.5 rounded-[2px] border border-[#00D9FF]/40 bg-[#111111] text-[#00D9FF]">
                {t('Span', 'Bentang')}: {g.wingspanMm} mm
              </span>
              <span className="px-1.5 py-0.5 rounded-[2px] border border-[#F2B84B]/50 bg-[#111111] text-[#F2B84B]">
                {t('Length', 'Panjang')}: {g.overallLengthMm} mm
              </span>
            </>
          )}

          {viewport.visualizationMode === 'isolate' && !viewport.selectedPartId && (
            <div className="bg-[#111111] border border-[#F2B84B]/60 px-1.5 py-0.5 rounded-[2px] text-[#F2B84B] flex items-center gap-1">
              <Eye className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{t('Click any 3D part to isolate', 'Klik bagian 3D mana saja untuk isolasi')}</span>
            </div>
          )}

          {viewport.engineRunning && (
            <div className="bg-[#111111] border border-[#FF9B45] px-1.5 py-0.5 rounded-[2px] text-[#FF9B45] flex items-center gap-1">
              <Flame className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>
                {isEngineView
                  ? t('Engine Run', 'Mesin Aktif')
                  : t('Twin Jet', 'Jet Kembar')}
                : {viewport.engineThrottlePct}%
              </span>
            </div>
          )}

          {viewport.windEnabled && (
            <div className="bg-[#111111] border border-[#00D9FF] px-1.5 py-0.5 rounded-[2px] text-[#00D9FF] flex items-center gap-1">
              <Wind className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{t('Airflow', 'Aliran Udara')}: {aircraft.aeroTestConditions.airspeedMs} m/s</span>
            </div>
          )}
        </div>

        {viewport.selectedPartId && (
          <div className="bg-[#111111] border border-[#00D9FF]/70 px-2 py-0.5 rounded-[2px] text-2xs sm:text-caption flex items-center gap-2 shrink-0 max-w-full">
            <Layers className="w-3.5 h-3.5 text-[#00D9FF] shrink-0" aria-hidden="true" />
            <span className="font-mono-num text-[#F5F5F5] truncate">
              {selectedMeta?.label ?? viewport.selectedPartId}
            </span>
            <button
              type="button"
              onClick={() => setViewport({ selectedPartId: null })}
              className="text-2xs text-[#9CA3AF] hover:text-[#F5F5F5] underline cursor-pointer shrink-0"
            >
              {t('Clear', 'Hapus')}
            </button>
          </div>
        )}
      </div>

      {/* Responsive Interactive Assembly, Jet Engine & Wind Simulation Control Dock */}
      <div className="shrink-0 bg-[#111111] border-t border-[#292929] text-xs z-20">
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-[#292929]/70 bg-[#141414]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-caption font-semibold uppercase tracking-wider text-[#F5F5F5] truncate">
              {t('3D Assembly & Flight FX Controls', 'Kontrol Rakitan 3D & Efek Terbang')}
            </span>
            <span className="hidden sm:inline-block font-mono-num text-caption text-[#00D9FF] truncate">
              {stageLabel} ({assemblyPct}%)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setControlsDockOpen(!controlsDockOpen)}
            aria-expanded={controlsDockOpen}
            aria-label={
              controlsDockOpen
                ? t('Collapse 3D animation controls', 'Lipat kontrol animasi 3D')
                : t('Expand 3D animation controls', 'Buka kontrol animasi 3D')
            }
            className="min-h-[30px] inline-flex items-center gap-1 px-2 text-caption text-[#D4D4D4] hover:text-[#F5F5F5] rounded-[2px] border border-[#292929] bg-[#171717]"
          >
            <span>{controlsDockOpen ? t('Hide', 'Sembunyikan') : t('Show', 'Tampilkan')}</span>
            {controlsDockOpen ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {controlsDockOpen && (
          <div className="p-2.5 flex flex-col gap-2">
            {/* Row 1: Assembly / Disassembly Timeline & Progress Slider */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <div className="grid grid-cols-5 sm:inline-flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={startDisassembly}
                  className={`min-h-[38px] md:min-h-[30px] px-1.5 sm:px-2.5 py-1 text-caption sm:text-xs font-medium rounded-[2px] border text-center truncate transition-colors ${
                    viewport.assemblyPlaying && viewport.assemblyDirection === 'disassemble'
                      ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                      : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]'
                  }`}
                >
                  {t('Disassemble', 'Bongkar')}
                </button>
                <button
                  type="button"
                  onClick={startAssembly}
                  className={`min-h-[38px] md:min-h-[30px] px-1.5 sm:px-2.5 py-1 text-caption sm:text-xs font-medium rounded-[2px] border text-center truncate transition-colors ${
                    viewport.assemblyPlaying && viewport.assemblyDirection === 'assemble'
                      ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                      : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]'
                  }`}
                >
                  {t('Assemble', 'Rakit')}
                </button>
                <button
                  type="button"
                  onClick={viewport.assemblyPlaying ? stopAssembly : toggleAssemblyPlay}
                  aria-label={
                    viewport.assemblyPlaying
                      ? t('Stop animation', 'Hentikan animasi')
                      : t('Start animation', 'Mulai animasi')
                  }
                  className={`min-h-[38px] md:min-h-[30px] inline-flex items-center justify-center gap-1 px-1.5 sm:px-2.5 py-1 text-caption sm:text-xs font-medium rounded-[2px] border ${
                    viewport.assemblyPlaying
                      ? 'border-[#EF5350]/70 bg-[#EF5350]/15 text-[#EF5350]'
                      : 'border-[#28C78A]/60 bg-[#28C78A]/10 text-[#28C78A]'
                  }`}
                >
                  {viewport.assemblyPlaying ? (
                    <>
                      <Square className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{t('Stop', 'Berhenti')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{t('Start', 'Mulai')}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setViewport({ assemblyLoop: !viewport.assemblyLoop })}
                  aria-pressed={viewport.assemblyLoop}
                  title={t('Toggle Auto-Loop Assembly Cycle', 'Putar Ulang Siklus Perakitan Otomatis')}
                  className={`min-h-[38px] md:min-h-[30px] inline-flex items-center justify-center gap-1 px-1.5 sm:px-2 text-caption sm:text-xs rounded-[2px] border ${
                    viewport.assemblyLoop
                      ? 'border-[#00D9FF] bg-[#171717] text-[#00D9FF]'
                      : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t('Loop', 'Ulang')}</span>
                </button>
                <CadDropdown
                  ariaLabel={t('Assembly Animation Speed', 'Kecepatan Animasi Rakitan')}
                  value={viewport.assemblySpeed}
                  options={[
                    { value: 0.5, label: t('Speed: 0.5x', 'Kecepatan: 0.5x'), shortLabel: '0.5x' },
                    { value: 1, label: t('Speed: 1x', 'Kecepatan: 1x'), shortLabel: '1x' },
                    { value: 2, label: t('Speed: 2x', 'Kecepatan: 2x'), shortLabel: '2x' },
                  ]}
                  onChange={(val) => setViewport({ assemblySpeed: Number(val) })}
                  className="w-full sm:w-[64px]"
                  menuAlign="right"
                />
              </div>

              <div className="flex-1 min-w-0 flex items-center gap-2 bg-[#0D0D0D] sm:bg-transparent border border-[#292929] sm:border-0 rounded-[2px] px-2 sm:px-0 min-h-[34px] sm:min-h-0">
                <label htmlFor="assembly-progress-slider" className="sr-only">
                  {t('Assembly Disassembly Progress', 'Progres Pembongkaran Rakitan')}
                </label>
                <SafeRangeSlider
                  id="assembly-progress-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={assemblyPct}
                  onChange={(val) => setAssemblyProgress(val / 100)}
                  className="flex-1 min-w-0 h-1.5 bg-[#292929] accent-[#00D9FF]"
                />
                <span className="font-mono-num text-caption text-[#00D9FF] w-9 text-right shrink-0">
                  {assemblyPct}%
                </span>
              </div>
            </div>

            {/* Row 2: Propulsion / Airflow Controls (Left) + Viewport / Focus / Reset (Right) */}
            <div className="pt-2 border-t border-[#292929]/70 flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto min-w-0">
                <button
                  type="button"
                  onClick={toggleEngine}
                  aria-pressed={viewport.engineRunning}
                  className={`min-h-[38px] md:min-h-[30px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[2px] border transition-colors ${
                    viewport.engineRunning
                      ? 'bg-[#FF9B45] text-[#080808] border-[#FF9B45] font-semibold'
                      : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#FF9B45]'
                  }`}
                >
                  {viewport.engineRunning ? (
                    <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Flame className="w-3.5 h-3.5 text-[#FF9B45] shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">
                    {viewport.engineRunning
                      ? t('Stop Jet Engine', 'Matikan Mesin Jet')
                      : t('Start Jet Engine', 'Nyalakan Mesin Jet')}
                  </span>
                </button>

                {isEngineView && (
                  <button
                    type="button"
                    aria-label={t('Trigger Electric Start Spark', 'Picu Percikan Starter Listrik')}
                    onClick={() => {
                      animationRuntime.startSparkTimer = 4.5;
                      animationRuntime.wasRunning = true;
                      if (!viewport.engineRunning) toggleEngine();
                    }}
                    title={t(
                      'Trigger electrical ignition spark and combustor fuel spray sequence',
                      'Picu urutan percikan busi elektrik dan semprotan bahan bakar pembakar'
                    )}
                    className="min-h-[38px] md:min-h-[30px] inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[2px] border border-[#00D9FF]/50 bg-[#0D0D0D] text-[#00D9FF] hover:bg-[#00D9FF]/15"
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('Spark Start', 'Percik Starter')}</span>
                  </button>
                )}

                <div className="col-span-2 sm:col-span-1 flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1 min-h-[38px] md:min-h-[30px] min-w-0">
                  <label htmlFor="jet-throttle-slider" className="text-caption text-[#A1A1AA] shrink-0">
                    Thr
                  </label>
                  <SafeRangeSlider
                    id="jet-throttle-slider"
                    min={0}
                    max={100}
                    step={5}
                    value={viewport.engineThrottlePct}
                    onChange={(val) => setViewport({ engineThrottlePct: val })}
                    className="flex-1 min-w-0 sm:w-20 h-1.5 bg-[#292929] accent-[#FF9B45]"
                  />
                  <span className="font-mono-num text-caption text-[#FF9B45] w-8 text-right shrink-0">
                    {viewport.engineThrottlePct}%
                  </span>
                </div>

                <button
                  type="button"
                  onClick={toggleWind}
                  aria-pressed={viewport.windEnabled}
                  className={`col-span-2 sm:col-span-1 min-h-[38px] md:min-h-[30px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[2px] border transition-colors ${
                    viewport.windEnabled
                      ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                      : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]'
                  }`}
                >
                  <Wind className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {viewport.windEnabled
                      ? t('Stop Wind Flow', 'Hentikan Aliran Angin')
                      : t('Start Wind Flow', 'Mulai Aliran Angin')}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-1.5 w-full sm:w-auto sm:ml-auto shrink-0">
                {isStandalonePropulsionView ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setViewport({
                          engineCoverMode:
                            viewport.engineCoverMode === 'no_cover' ? 'full_cover' : 'no_cover',
                        })
                      }
                      aria-pressed={viewport.engineCoverMode !== 'full_cover'}
                      className={`${isEngineView ? 'md:hidden ' : ''}min-h-[38px] md:min-h-[30px] px-2.5 py-1 text-xs rounded-[2px] border text-center truncate ${
                        viewport.engineCoverMode !== 'full_cover'
                          ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF] font-semibold'
                          : 'border-[#292929] bg-[#171717] text-[#D4D4D4]'
                      }`}
                    >
                      Cutaway: {viewport.engineCoverMode === 'full_cover' ? t('Off', 'Mati') : t('On', 'Nyala')}
                    </button>
                    {isEngineView && (
                      <CadDropdown
                        ariaLabel={t('Engine Subsystem Focus', 'Fokus Subsistem Mesin')}
                        value={viewport.engineSystemFocus}
                        options={[
                          {
                            value: 'all',
                            label: t('System: All Parts', 'Sistem: Semua Bagian'),
                            shortLabel: t('All Parts', 'Semua'),
                          },
                          {
                            value: 'rotating',
                            label: t('Focus: Rotating Spools', 'Fokus: Spool Berputar'),
                            shortLabel: t('Spools', 'Rotor'),
                          },
                          {
                            value: 'fuel',
                            label: t('Focus: Fuel System', 'Fokus: Sistem Bahan Bakar'),
                            shortLabel: t('Fuel', 'BBM'),
                          },
                          {
                            value: 'electrical',
                            label: t('Focus: Electrical & ECU', 'Fokus: Kelistrikan & ECU'),
                            shortLabel: t('Electrical', 'Listrik'),
                          },
                          {
                            value: 'casings',
                            label: t('Focus: Outer Casings', 'Fokus: Casing Luar'),
                            shortLabel: t('Casings', 'Casing'),
                          },
                        ]}
                        onChange={(val) => setViewport({ engineSystemFocus: val as EngineSystemFocus })}
                        className="w-full sm:w-[116px]"
                        menuAlign="right"
                      />
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setViewport({ gearDeployed: !viewport.gearDeployed })}
                    aria-pressed={viewport.gearDeployed}
                    className="min-h-[38px] md:min-h-[30px] px-2.5 py-1 text-xs rounded-[2px] border border-[#292929] bg-[#171717] text-[#D4D4D4] hover:border-[#00D9FF] text-center"
                  >
                    {t('Gear', 'Roda')}: {viewport.gearDeployed ? t('Down', 'Turun') : t('Up', 'Naik')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={resetViewportAndFx}
                  className={`${
                    isStandalonePropulsionView && isEngineView ? 'col-span-2 sm:col-span-1 ' : ''
                  }min-h-[38px] md:min-h-[30px] px-2.5 py-1 text-xs rounded-[2px] border border-[#292929] bg-[#171717] text-[#A1A1AA] hover:text-[#F5F5F5] hover:border-[#00D9FF] text-center whitespace-nowrap`}
                  title={t('Reset 3D view, assembly progress, and FX', 'Reset tampilan 3D, progres rakitan, dan FX')}
                >
                  Reset 3D
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
