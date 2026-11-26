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
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  Flame,
  Grid3X3,
  Layers,
  Maximize,
  Maximize2,
  Minimize,
  Pause,
  Play,
  Repeat,
  Ruler,
  Scissors,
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
  ENGINE_SECTION_LABELS,
  type EngineCoverMode,
  type EngineSectionId,
} from '@/modules/jet-engine/parametricEngine';
import { AircraftSceneModel } from '../geometry/AircraftSceneModel';
import { RealF22Model } from '../geometry/RealF22Model';
import { F110TurbofanModel } from '../geometry/F110TurbofanModel';
import { SIMPLE_ENGINE_PARTS, SimpleMicroJetModel } from '../geometry/SimpleMicroJetModel';
import { JetEngineEffects } from '../effects/JetEngineEffects';
import { WindFlowEffects } from '../effects/WindFlowEffects';
import { animationRuntime } from '../animationRuntime';
import { CadDropdown, SafeRangeSlider } from '@/components/ui/CadPrimitives';
import { attachWebGLContextRecovery, usePageVisibility } from '@/hooks/usePageVisibility';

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
  const { camera } = useThree();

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
  }, [preset, nonce, projection, camera]);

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
    <Html center zIndexRange={[10, 0]}>
      <div className="bg-[#111111]/95 border border-[#00D9FF] px-3 py-1.5 rounded-[2px] text-xs font-mono-num text-[#F5F5F5] whitespace-nowrap max-w-[85vw] truncate">
        Loading F-22 Raptor 3D Geometry...
      </div>
    </Html>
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
}: {
  aircraft: AircraftDesignState;
  cgMm: { x: number; y: number; z: number };
}) {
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
  const [mobileViewToolsOpen, setMobileViewToolsOpen] = useState(false);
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
  const selectedMeta = viewport.selectedPartId
    ? ASSEMBLY_PART_MAP[viewport.selectedPartId] ??
      SIMPLE_ENGINE_PARTS[viewport.selectedPartId]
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
    { id: 'no_cover', label: 'Tanpa Cover (Bare)' },
    { id: 'half_cutaway', label: 'Half Cutaway (180 deg)' },
    { id: 'ghost_cover', label: 'Ghost Cover' },
    { id: 'full_cover', label: 'Full Cover' },
  ];

  const engineComponentOptions = [
    { value: '', label: 'Semua / Klik di 3D', shortLabel: 'Pilih Part 3D' },
    ...Object.values(SIMPLE_ENGINE_PARTS).map((part) => ({
      value: part.id,
      label: part.label,
      shortLabel: part.label.replace(/^Bagian [A-G]: /, ''),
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
      {/* Top CAD Viewport Toolbar */}
      <div className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1.5 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 z-30">
        {/* Left: Model Source Switcher (Uniform 4-col grid on mobile) + Camera Presets */}
        <div className="flex flex-wrap items-center justify-between md:justify-start gap-1.5 min-w-0">
          <div
            className="grid grid-cols-4 sm:inline-flex flex-1 sm:flex-none rounded-[2px] border border-[#292929] overflow-hidden shrink-0"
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
                className={`min-h-[36px] md:min-h-[30px] px-1.5 sm:px-2.5 text-caption font-medium text-center truncate transition-colors ${
                  viewport.modelSource === choice.id
                    ? 'bg-[#00D9FF] text-[#080808] font-semibold'
                    : 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5]'
                }`}
              >
                {choice.label}
              </button>
            ))}
          </div>

          {/* Desktop Camera Presets */}
          <div
            className="hidden md:flex items-center gap-1 flex-wrap"
            role="group"
            aria-label="Camera Presets"
          >
            <button
              type="button"
              onClick={() =>
                setViewport({
                  cameraProjection:
                    viewport.cameraProjection === 'perspective' ? 'orthographic' : 'perspective',
                })
              }
              className="min-h-[30px] px-2 text-caption font-mono-num rounded-[2px] border border-[#00D9FF]/50 bg-[#171717] text-[#00D9FF] hover:bg-[#1E1E1E]"
              title="Toggle Perspective / Orthographic Projection"
            >
              {viewport.cameraProjection === 'perspective' ? 'PERSP' : 'ORTHO'}
            </button>
            {CAMERA_VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => triggerCameraPreset(v.id)}
                className={`min-h-[30px] px-1.5 text-caption rounded-[2px] border transition-colors ${
                  viewport.cameraPreset === v.id
                    ? 'bg-[#171717] border-[#00D9FF]/60 text-[#00D9FF]'
                    : 'bg-[#111111] border-[#292929] text-[#D4D4D4] hover:border-[#3A3A3A]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          {/* Mobile View Tools + Fullscreen Compact Actions */}
          <div className="flex md:hidden items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMobileViewToolsOpen(!mobileViewToolsOpen)}
              aria-expanded={mobileViewToolsOpen}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 text-caption rounded-[2px] border border-[#292929] bg-[#171717] text-[#F5F5F5]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
              <span>View</span>
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-pressed={fullscreenActive}
              aria-label={fullscreenActive ? 'Exit Fullscreen' : 'Fullscreen'}
              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-[2px] border transition-colors ${
                fullscreenActive
                  ? 'border-[#00D9FF] bg-[#00D9FF] text-[#080808] font-semibold'
                  : 'border-[#292929] bg-[#171717] text-[#F5F5F5]'
              }`}
            >
              {fullscreenActive ? (
                <Minimize className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Maximize className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Right: Desktop Custom Mode Dropdown + Overlays + Fullscreen */}
        <div className="hidden md:flex items-center gap-1 shrink-0">
          <div className="flex items-center gap-1">
            <CadDropdown
              ariaLabel="Visualization Mode"
              prefix="Mode"
              value={viewport.visualizationMode}
              options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
              onChange={(val) => setViewport({ visualizationMode: val })}
              className="w-[126px]"
              menuAlign="right"
            />

            <button
              type="button"
              onClick={() => setViewport({ showGrid: !viewport.showGrid })}
              aria-pressed={viewport.showGrid}
              aria-label="Toggle engineering grid"
              title="Toggle Engineering Grid"
              className={`min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-[2px] border ${
                viewport.showGrid
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setViewport({ showAxes: !viewport.showAxes })}
              aria-pressed={viewport.showAxes}
              aria-label="Toggle XYZ coordinate axes"
              title="Toggle XYZ Coordinate Axes"
              className={`min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-[2px] border ${
                viewport.showAxes
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setViewport({ showCenterline: !viewport.showCenterline })}
              aria-pressed={viewport.showCenterline}
              aria-label="Toggle Z=0 centerline"
              title="Toggle Centerline (Z=0)"
              className={`min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-[2px] border ${
                viewport.showCenterline
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setViewport({ showBoundingBoxes: !viewport.showBoundingBoxes })}
              aria-pressed={viewport.showBoundingBoxes}
              aria-label="Toggle component bounding boxes"
              title="Toggle Bounding Boxes"
              className={`min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-[2px] border ${
                viewport.showBoundingBoxes
                  ? 'border-[#FF9B45]/70 bg-[#171717] text-[#FF9B45]'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
              }`}
            >
              <Box className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setViewport({ showLabels: !viewport.showLabels })}
              aria-pressed={viewport.showLabels}
              aria-label="Toggle 3D component labels"
              title="Toggle Component Labels"
              className={`min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-[2px] border ${
                viewport.showLabels
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
              }`}
            >
              <Tag className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setViewport({ showCGMarker: !viewport.showCGMarker })}
              aria-pressed={viewport.showCGMarker}
              aria-label="Toggle center of gravity marker"
              title="Toggle CG Marker"
              className={`min-h-[30px] px-1.5 text-caption font-mono-num rounded-[2px] border ${
                viewport.showCGMarker
                  ? 'border-[#FF9B45]/70 bg-[#171717] text-[#FF9B45]'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
              }`}
            >
              CG
            </button>
          </div>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-pressed={fullscreenActive}
            aria-label={fullscreenActive ? 'Exit Fullscreen' : 'Fullscreen'}
            title={fullscreenActive ? 'Exit Fullscreen (Esc)' : 'Enter Fullscreen'}
            className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 text-caption font-medium rounded-[2px] border transition-colors ${
              fullscreenActive
                ? 'border-[#00D9FF] bg-[#00D9FF] text-[#080808] font-semibold'
                : 'border-[#292929] bg-[#171717] text-[#F5F5F5] hover:border-[#00D9FF]'
            }`}
          >
            {fullscreenActive ? (
              <>
                <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Collapsible View Tools Bar (Uniform Grid + Custom Dropdown) */}
      {mobileViewToolsOpen && (
        <div className="md:hidden shrink-0 bg-[#111111] border-b border-[#292929] p-2 space-y-2 z-30">
          <div className="grid grid-cols-4 gap-1.5">
            {CAMERA_VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => triggerCameraPreset(v.id)}
                className={`min-h-[36px] px-2 text-xs rounded-[2px] border text-center ${
                  viewport.cameraPreset === v.id
                    ? 'bg-[#171717] border-[#00D9FF] text-[#00D9FF]'
                    : 'bg-[#0D0D0D] border-[#292929] text-[#D4D4D4]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5 items-center">
            <CadDropdown
              ariaLabel="Mobile Visualization Mode"
              prefix="Mode"
              value={viewport.visualizationMode}
              options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
              onChange={(val) => setViewport({ visualizationMode: val })}
            />
            <button
              type="button"
              onClick={() => setViewport({ showGrid: !viewport.showGrid })}
              className={`min-h-[36px] px-2 text-xs rounded-[2px] border ${
                viewport.showGrid
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4]'
              }`}
            >
              Grid: {viewport.showGrid ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={() => setViewport({ showCGMarker: !viewport.showCGMarker })}
              className={`min-h-[36px] px-2 text-xs rounded-[2px] border ${
                viewport.showCGMarker
                  ? 'border-[#FF9B45]/70 bg-[#171717] text-[#FF9B45]'
                  : 'border-[#292929] bg-[#141414] text-[#D4D4D4]'
              }`}
            >
              CG: {viewport.showCGMarker ? 'On' : 'Off'}
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Bare-Engine Cover Dropdown, Quick Part Picker & Section Focus Strip */}
      {isEngineView && (
        <div className="shrink-0 bg-[#111111] border-b border-[#292929] px-2 py-1.5 space-y-1.5 z-20">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-1.5">
            <div className="contents sm:flex sm:items-center sm:gap-1.5">
              <CadDropdown
                ariaLabel="Engine Cover Mode"
                value={viewport.engineCoverMode}
                buttonText={coverModes.find((c) => c.id === viewport.engineCoverMode)?.label}
                ariaPressed={viewport.engineCoverMode !== 'full_cover'}
                activeHighlight={viewport.engineCoverMode !== 'full_cover'}
                options={coverModes.map((cm) => ({ value: cm.id, label: cm.label }))}
                onChange={(val) => setViewport({ engineCoverMode: val })}
                className="w-full sm:w-[175px]"
              />
              {viewport.modelSource === 'simple_microjet' && (
                <>
                  <CadDropdown
                    ariaLabel="Pilih Komponen 3D"
                    prefix="Komponen"
                    value={viewport.selectedPartId ?? ''}
                    options={engineComponentOptions}
                    onChange={(val) => setViewport({ selectedPartId: val || null })}
                    className="w-full sm:w-[215px]"
                  />
                  <CadDropdown
                    ariaLabel="Referensi CAD Repo"
                    prefix="Ref CAD"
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
                    className="col-span-2 sm:col-span-1 w-full sm:w-[195px]"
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
              className="col-span-2 sm:col-span-1 min-h-[36px] md:min-h-[30px] px-2.5 text-caption rounded-[2px] border border-[#292929] bg-[#171717] text-[#FF9B45] hover:border-[#FF9B45]"
              title="Toggle whether unfocused sections are completely hidden or shown faint"
            >
              Mode Fokus:{' '}
              {viewport.engineFocusIsolation === 'isolate_only'
                ? 'Hanya Bagian Ini'
                : 'Ghost Konteks'}
            </button>
          </div>

          <div
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
            role="group"
            aria-label="Fokus Bagian Mesin"
          >
            <span className="text-2xs font-semibold uppercase tracking-wider text-[#A1A1AA] mr-1 shrink-0">
              Fokus:
            </span>
            {sectionOrder.map((secId) => {
              const info = ENGINE_SECTION_LABELS[secId];
              const active = viewport.engineSectionFocus === secId;
              return (
                <button
                  key={secId}
                  type="button"
                  onClick={() => setViewport({ engineSectionFocus: secId })}
                  aria-pressed={active}
                  title={info.label}
                  className={`min-h-[32px] md:min-h-[28px] whitespace-nowrap px-2.5 text-caption rounded-[2px] border shrink-0 transition-colors ${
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

      {/* Three.js White Light-Studio Canvas */}
      <div
        data-testid="design-canvas-stage"
        className={
          cssFullscreen
            ? 'relative flex-1 min-h-0 overflow-hidden'
            : 'relative w-full h-[280px] sm:h-[340px] lg:h-[clamp(260px,44dvh,440px)] overflow-hidden'
        }
      >
        <WebGLErrorBoundary>
          <Canvas
            frameloop={isPageVisible ? 'always' : 'demand'}
            dpr={[1, 1.5]}
            gl={{ antialias: true, localClippingEnabled: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              webglCleanupRef.current?.();
              webglCleanupRef.current = attachWebGLContextRecovery(gl);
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
                <span>Measurement annotations active</span>
              </div>
              <span className="px-1.5 py-0.5 rounded-[2px] border border-[#00D9FF]/40 bg-[#111111] text-[#00D9FF]">
                Span: {g.wingspanMm} mm
              </span>
              <span className="px-1.5 py-0.5 rounded-[2px] border border-[#F2B84B]/50 bg-[#111111] text-[#F2B84B]">
                Length: {g.overallLengthMm} mm
              </span>
            </>
          )}

          {viewport.visualizationMode === 'isolate' && !viewport.selectedPartId && (
            <div className="bg-[#111111] border border-[#F2B84B]/60 px-1.5 py-0.5 rounded-[2px] text-[#F2B84B] flex items-center gap-1">
              <Eye className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Click any 3D part to isolate</span>
            </div>
          )}

          {viewport.engineRunning && (
            <div className="bg-[#111111] border border-[#FF9B45] px-1.5 py-0.5 rounded-[2px] text-[#FF9B45] flex items-center gap-1">
              <Flame className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>
                {isEngineView ? 'Engine Run' : 'Twin Jet'}: {viewport.engineThrottlePct}%
              </span>
            </div>
          )}

          {viewport.windEnabled && (
            <div className="bg-[#111111] border border-[#00D9FF] px-1.5 py-0.5 rounded-[2px] text-[#00D9FF] flex items-center gap-1">
              <Wind className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Airflow: {aircraft.aeroTestConditions.airspeedMs} m/s</span>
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
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Responsive Interactive Assembly, Jet Engine & Wind Simulation Control Dock */}
      <div className="shrink-0 bg-[#111111] border-t border-[#292929] text-xs z-20">
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-[#292929]/70 bg-[#141414]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-caption font-semibold uppercase tracking-wider text-[#F5F5F5] truncate">
              3D Assembly &amp; Flight FX Controls
            </span>
            <span className="hidden sm:inline-block font-mono-num text-caption text-[#00D9FF] truncate">
              {stageLabel} ({assemblyPct}%)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setControlsDockOpen(!controlsDockOpen)}
            aria-expanded={controlsDockOpen}
            aria-label={controlsDockOpen ? 'Collapse 3D animation controls' : 'Expand 3D animation controls'}
            className="min-h-[30px] inline-flex items-center gap-1 px-2 text-caption text-[#D4D4D4] hover:text-[#F5F5F5] rounded-[2px] border border-[#292929] bg-[#171717]"
          >
            <span>{controlsDockOpen ? 'Hide' : 'Show'}</span>
            {controlsDockOpen ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {controlsDockOpen && (
          <div className="p-2.5 grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-center">
            {/* Assembly / Disassembly Controls */}
            <div className="xl:col-span-7 flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="grid grid-cols-5 sm:flex sm:flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={startDisassembly}
                  className={`min-h-[38px] md:min-h-[32px] px-1.5 sm:px-2.5 py-1 text-caption sm:text-xs font-medium rounded-[2px] border text-center truncate transition-colors ${
                    viewport.assemblyPlaying && viewport.assemblyDirection === 'disassemble'
                      ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                      : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]'
                  }`}
                >
                  Disassemble
                </button>
                <button
                  type="button"
                  onClick={startAssembly}
                  className={`min-h-[38px] md:min-h-[32px] px-1.5 sm:px-2.5 py-1 text-caption sm:text-xs font-medium rounded-[2px] border text-center truncate transition-colors ${
                    viewport.assemblyPlaying && viewport.assemblyDirection === 'assemble'
                      ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                      : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]'
                  }`}
                >
                  Assemble
                </button>
                <button
                  type="button"
                  onClick={viewport.assemblyPlaying ? stopAssembly : toggleAssemblyPlay}
                  aria-label={viewport.assemblyPlaying ? 'Stop animation' : 'Start animation'}
                  className={`min-h-[38px] md:min-h-[32px] inline-flex items-center justify-center gap-1 px-1.5 sm:px-2.5 py-1 text-caption sm:text-xs font-medium rounded-[2px] border ${
                    viewport.assemblyPlaying
                      ? 'border-[#EF5350]/70 bg-[#EF5350]/15 text-[#EF5350]'
                      : 'border-[#28C78A]/60 bg-[#28C78A]/10 text-[#28C78A]'
                  }`}
                >
                  {viewport.assemblyPlaying ? (
                    <>
                      <Square className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Start</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setViewport({ assemblyLoop: !viewport.assemblyLoop })}
                  aria-pressed={viewport.assemblyLoop}
                  title="Toggle Auto-Loop Assembly Cycle"
                  className={`min-h-[38px] md:min-h-[32px] inline-flex items-center justify-center gap-1 px-1.5 sm:px-2 text-caption sm:text-xs rounded-[2px] border ${
                    viewport.assemblyLoop
                      ? 'border-[#00D9FF] bg-[#171717] text-[#00D9FF]'
                      : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Loop</span>
                </button>
                <CadDropdown
                  ariaLabel="Assembly Animation Speed"
                  value={viewport.assemblySpeed}
                  options={[
                    { value: 0.5, label: 'Speed: 0.5x', shortLabel: '0.5x' },
                    { value: 1, label: 'Speed: 1x', shortLabel: '1x' },
                    { value: 2, label: 'Speed: 2x', shortLabel: '2x' },
                  ]}
                  onChange={(val) => setViewport({ assemblySpeed: Number(val) })}
                  className="w-full sm:w-[66px]"
                  menuAlign="right"
                />
              </div>

              <div className="flex-1 flex items-center gap-2 min-w-[140px]">
                <label htmlFor="assembly-progress-slider" className="sr-only">
                  Assembly Disassembly Progress
                </label>
                <SafeRangeSlider
                  id="assembly-progress-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={assemblyPct}
                  onChange={(val) => setAssemblyProgress(val / 100)}
                  className="flex-1 h-1.5 bg-[#292929] accent-[#00D9FF]"
                />
                <span className="font-mono-num text-caption text-[#00D9FF] w-9 text-right shrink-0">
                  {assemblyPct}%
                </span>
              </div>
            </div>

            {/* Jet Engine, Wind Tunnel & Gear Controls (Aligned Uniform Mobile Grid) */}
            <div className="xl:col-span-5 grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-start xl:justify-end gap-1.5">
              <button
                type="button"
                onClick={toggleEngine}
                aria-pressed={viewport.engineRunning}
                className={`min-h-[38px] md:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[2px] border transition-colors ${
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
                  {viewport.engineRunning ? 'Stop Jet Engine' : 'Start Jet Engine'}
                </span>
              </button>

              {isEngineView && (
                <button
                  type="button"
                  aria-label="Trigger Electric Start Spark"
                  onClick={() => {
                    animationRuntime.startSparkTimer = 4.5;
                    animationRuntime.wasRunning = true;
                    if (!viewport.engineRunning) toggleEngine();
                  }}
                  title="Trigger electrical ignition spark and combustor fuel spray sequence"
                  className="min-h-[38px] md:min-h-[32px] inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium rounded-[2px] border border-[#00D9FF]/50 bg-[#0D0D0D] text-[#00D9FF] hover:bg-[#00D9FF]/15"
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Spark Start</span>
                </button>
              )}

              <div className="col-span-2 sm:col-span-1 flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1 min-h-[38px] md:min-h-[32px]">
                <label htmlFor="jet-throttle-slider" className="text-caption text-[#A1A1AA]">
                  Thr
                </label>
                <SafeRangeSlider
                  id="jet-throttle-slider"
                  min={0}
                  max={100}
                  step={5}
                  value={viewport.engineThrottlePct}
                  onChange={(val) => setViewport({ engineThrottlePct: val })}
                  className="flex-1 sm:w-20 h-1.5 bg-[#292929] accent-[#FF9B45]"
                />
                <span className="font-mono-num text-caption text-[#FF9B45] w-8 text-right">
                  {viewport.engineThrottlePct}%
                </span>
              </div>

              <button
                type="button"
                onClick={toggleWind}
                aria-pressed={viewport.windEnabled}
                className={`min-h-[38px] md:min-h-[32px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-[2px] border transition-colors ${
                  viewport.windEnabled
                    ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                    : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]'
                }`}
              >
                <Wind className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {viewport.windEnabled ? 'Stop Wind Flow' : 'Start Wind Flow'}
                </span>
              </button>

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
                    className={`min-h-[38px] md:min-h-[32px] px-2.5 py-1 text-xs rounded-[2px] border text-center truncate ${
                      viewport.engineCoverMode !== 'full_cover'
                        ? 'border-[#00D9FF] bg-[#00D9FF]/15 text-[#00D9FF] font-semibold'
                        : 'border-[#292929] bg-[#171717] text-[#D4D4D4]'
                    }`}
                  >
                    Cutaway: {viewport.engineCoverMode === 'full_cover' ? 'Off' : 'On'}
                  </button>
                  {isEngineView && (
                    <CadDropdown
                      ariaLabel="Engine Subsystem Focus"
                      value={viewport.engineSystemFocus}
                      options={[
                        { value: 'all', label: 'System: All Parts', shortLabel: 'All Parts' },
                        { value: 'rotating', label: 'Focus: Rotating Spools', shortLabel: 'Spools' },
                        { value: 'fuel', label: 'Focus: Fuel System', shortLabel: 'Fuel' },
                        { value: 'electrical', label: 'Focus: Electrical & ECU', shortLabel: 'Electrical' },
                        { value: 'casings', label: 'Focus: Outer Casings', shortLabel: 'Casings' },
                      ]}
                      onChange={(val) => setViewport({ engineSystemFocus: val as EngineSystemFocus })}
                      className="w-full sm:w-[148px]"
                      menuAlign="right"
                    />
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setViewport({ gearDeployed: !viewport.gearDeployed })}
                  aria-pressed={viewport.gearDeployed}
                  className="min-h-[38px] md:min-h-[32px] px-2.5 py-1 text-xs rounded-[2px] border border-[#292929] bg-[#171717] text-[#D4D4D4] hover:border-[#00D9FF] text-center"
                >
                  Gear: {viewport.gearDeployed ? 'Down' : 'Up'}
                </button>
              )}

              <button
                type="button"
                onClick={resetViewportAndFx}
                className="min-h-[38px] md:min-h-[32px] px-2.5 py-1 text-xs rounded-[2px] border border-[#292929] bg-[#171717] text-[#A1A1AA] hover:text-[#F5F5F5] hover:border-[#00D9FF] text-center"
                title="Reset 3D view, assembly progress, and FX"
              >
                Reset 3D
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
