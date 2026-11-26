import React, { Component, Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  Environment,
  Grid,
  Lightformer,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Grid3X3,
  Layers,
  Maximize2,
  Minimize,
  Pause,
  Play,
  Tag,
} from 'lucide-react';
import {
  useAppStore,
  type CameraPreset,
  type VisualizationMode,
} from '@/stores/useAppStore';
import {
  computeElectricMotorTargetSpool,
  ELECTRIC_MOTOR_PRESETS,
  MOTOR_REAL_CAD_ASSETS,
} from '@/modules/electric-motor/electricMotor';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import { ELECTRIC_MOTOR_PARTS, ElectricMotorModel } from '../geometry/ElectricMotorModel';
import {
  RealEngineLoadingFallback,
  RealInternetEngineMesh,
} from '../geometry/RealInternetEngineMesh';
import { animationRuntime } from '../animationRuntime';
import { CadDropdown, SafeRangeSlider } from '@/components/ui/CadPrimitives';
import { attachWebGLContextRecovery, usePageVisibility } from '@/hooks/usePageVisibility';

const CAMERA_PRESET_POSITIONS: Record<CameraPreset, [number, number, number]> = {
  isometric: [-1.75, 1.05, 1.85],
  reset: [-1.75, 1.05, 1.85],
  front: [-2.4, 0.12, 0.001],
  rear: [2.4, 0.12, 0.001],
  top: [0.001, 2.6, 0.001],
  bottom: [0.001, -2.6, 0.001],
  left: [0.001, 0.12, -2.4],
  right: [0.001, 0.12, 2.4],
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
      minDistance={0.4}
      maxDistance={8}
    />
  );
}

class MotorWebGLErrorBoundary extends Component<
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
              Electromagnetic and thermal calculations remain active in IEEE 112 solver.
            </p>
            <p className="text-caption font-mono-num text-[#A1A1AA] mt-2">{this.state.message}</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const VIZ_MODES: Array<{ id: VisualizationMode; label: string }> = [
  { id: 'solid', label: 'Solid' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'transparent', label: 'Transparent' },
  { id: 'xray', label: 'X-Ray' },
  { id: 'isolate', label: 'Isolate' },
];

const CAMERA_VIEWS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'isometric', label: 'Iso' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

export function ElectricMotorViewport() {
  const {
    viewport,
    electricMotorParams,
    applyElectricMotorPreset,
    setViewport,
    triggerCameraPreset,
    setAssemblyProgress,
    toggleEngine,
  } = useAppStore();

  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [rigSummary, setRigSummary] = useState('');
  const realCadAsset = MOTOR_REAL_CAD_ASSETS[electricMotorParams.presetId];
  const showingRealCad = viewport.motorViewMode === 'real_cad' && Boolean(realCadAsset);
  const explodePct = Math.round(viewport.assemblyProgress * 100);

  const selectedMeta = viewport.selectedPartId
    ? ELECTRIC_MOTOR_PARTS[viewport.selectedPartId]?.label ?? viewport.selectedPartId
    : null;

  const coverModes: Array<{ id: EngineCoverMode; label: string; shortLabel: string }> = [
    { id: 'no_cover', label: 'Stator / Rotor Bare', shortLabel: 'Bare' },
    { id: 'half_cutaway', label: 'Half Cutaway', shortLabel: 'Cutaway' },
    { id: 'ghost_cover', label: 'Ghost Housing', shortLabel: 'Ghost' },
    { id: 'full_cover', label: 'Full Housing', shortLabel: 'Full' },
  ];

  const isPageVisible = usePageVisibility();
  const webglCleanupRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      webglCleanupRef.current?.();
      webglCleanupRef.current = null;
    },
    []
  );

  const resetView = () => {
    setAssemblyProgress(0);
    setViewport({
      visualizationMode: 'solid',
      engineRunning: false,
      engineThrottlePct: 60,
      engineCoverMode: 'no_cover',
      selectedPartId: null,
    });
    triggerCameraPreset('isometric');
  };

  return (
    <div
      className={`${
        cssFullscreen
          ? 'fixed inset-0 z-50 h-dvh w-screen overflow-hidden'
          : 'relative w-full'
      } bg-[#F4F6F9] flex flex-col`}
    >
      <div className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1.5 space-y-1.5 z-30">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 w-full">
          <CadDropdown
            ariaLabel="Electric Motor Preset Selector"
            prefix="Motor"
            searchable
            searchPlaceholder="Cari motor (PMSM, BLDC, Hub, Axial)..."
            value={electricMotorParams.presetId}
            options={ELECTRIC_MOTOR_PRESETS.map((p) => ({
              value: p.id,
              label: p.label,
              shortLabel: p.shortLabel,
              badge: MOTOR_REAL_CAD_ASSETS[p.id] ? '3D' : 'EM',
              keywords: [p.shortLabel, p.reference, p.params.topology],
            }))}
            onChange={(val) => {
              const found = ELECTRIC_MOTOR_PRESETS.find((p) => p.id === val);
              if (!found) return;
              const hasRealCad = Boolean(MOTOR_REAL_CAD_ASSETS[found.id]);
              applyElectricMotorPreset(found.params);
              setViewport({
                selectedPartId: null,
                motorViewMode: hasRealCad ? 'real_cad' : 'electromagnetic',
                engineCoverMode: hasRealCad ? 'full_cover' : 'no_cover',
              });
            }}
            className="w-full sm:w-[240px] xl:w-[270px] [&>button]:min-h-[36px] sm:[&>button]:min-h-[28px] [&>button]:px-2"
          />

          <div
            className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex rounded-[2px] border border-[#292929] overflow-hidden shrink-0"
            role="group"
            aria-label="Electric Motor 3D View Mode"
          >
            <button
              type="button"
              disabled={!realCadAsset}
              aria-pressed={showingRealCad}
              onClick={() => setViewport({ motorViewMode: 'real_cad', selectedPartId: null })}
              className={`min-h-[36px] sm:min-h-[28px] px-2.5 text-caption font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center ${
                showingRealCad
                  ? 'bg-[#28C78A] text-[#080808] font-semibold cursor-pointer'
                  : realCadAsset
                    ? 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5] cursor-pointer'
                    : 'bg-[#0D0D0D] text-[#555555] cursor-not-allowed'
              }`}
            >
              Real 3D CAD
            </button>
            <button
              type="button"
              aria-pressed={!showingRealCad}
              onClick={() => setViewport({ motorViewMode: 'electromagnetic', selectedPartId: null })}
              className={`min-h-[36px] sm:min-h-[28px] px-2.5 text-caption font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center cursor-pointer ${
                !showingRealCad
                  ? 'bg-[#00D9FF] text-[#080808] font-semibold'
                  : 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5]'
              }`}
            >
              Live EM Flux
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 w-full">
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center gap-1 w-full sm:w-auto">
            {(() => {
              const compactDropdownCls =
                'min-w-0 w-full [&>button]:min-h-[36px] sm:[&>button]:min-h-[28px] [&>button]:px-1 sm:[&>button]:px-1.5 [&>button]:gap-0.5 sm:[&>button]:gap-1.5 [&>button]:text-2xs sm:[&>button]:text-caption [&_svg]:w-3 [&_svg]:h-3 sm:[&_svg]:w-3.5 sm:[&_svg]:h-3.5';
              return (
                <>
                  <CadDropdown
                    ariaLabel="Motor Camera Angle"
                    prefix="Cam"
                    value={viewport.cameraPreset === 'reset' ? 'isometric' : viewport.cameraPreset}
                    options={CAMERA_VIEWS.map((v) => ({ value: v.id, label: v.label, shortLabel: v.label }))}
                    onChange={(val) => triggerCameraPreset(val)}
                    className={`${compactDropdownCls} sm:w-[90px]`}
                  />
                  <CadDropdown
                    ariaLabel="Motor Visualization Mode"
                    prefix="Mode"
                    value={viewport.visualizationMode}
                    options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
                    onChange={(val) => setViewport({ visualizationMode: val })}
                    className={`${compactDropdownCls} sm:w-[104px]`}
                  />
                  <CadDropdown
                    ariaLabel="Motor Housing Mode"
                    prefix="View"
                    value={viewport.engineCoverMode}
                    options={coverModes.map((cm) => ({
                      value: cm.id,
                      label: cm.label,
                      shortLabel: cm.shortLabel,
                    }))}
                    onChange={(val) => setViewport({ engineCoverMode: val })}
                    className={`${compactDropdownCls} sm:w-[116px]`}
                  />
                </>
              );
            })()}
          </div>

          <div
            className={`grid ${
              showingRealCad ? 'grid-cols-3' : 'grid-cols-4'
            } sm:flex sm:items-center gap-1 w-full sm:w-auto sm:ml-auto shrink-0`}
          >
            <button
              type="button"
              onClick={() => setViewport({ showGrid: !viewport.showGrid })}
              aria-pressed={viewport.showGrid}
              className={`w-full sm:w-auto justify-center min-h-[36px] sm:min-h-[28px] inline-flex items-center gap-1 px-1.5 sm:px-2 text-2xs sm:text-caption rounded-[2px] border cursor-pointer whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 active:scale-95 ${
                viewport.showGrid
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Grid</span>
            </button>
            {!showingRealCad && (
              <button
                type="button"
                onClick={() => setViewport({ showLabels: !viewport.showLabels })}
                aria-pressed={viewport.showLabels}
                className={`w-full sm:w-auto justify-center min-h-[36px] sm:min-h-[28px] inline-flex items-center gap-1 px-1.5 sm:px-2 text-2xs sm:text-caption rounded-[2px] border cursor-pointer whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 active:scale-95 ${
                  viewport.showLabels
                    ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                    : 'border-[#292929] bg-[#111111] text-[#A1A1AA]'
                }`}
              >
                <Tag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Labels</span>
              </button>
            )}
            <button
              type="button"
              onClick={resetView}
              title="Reset 3D View & Controls"
              className="w-full sm:w-auto justify-center min-h-[36px] sm:min-h-[28px] inline-flex items-center px-1.5 sm:px-2 text-2xs sm:text-caption rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] cursor-pointer whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 active:scale-95"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setCssFullscreen(!cssFullscreen)}
              className="w-full sm:w-auto justify-center min-h-[36px] sm:min-h-[28px] inline-flex items-center gap-1 px-1.5 sm:px-2 text-2xs sm:text-caption rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] cursor-pointer whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 active:scale-95"
            >
              {cssFullscreen ? (
                <Minimize className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{cssFullscreen ? 'Exit' : 'Full'}</span>
            </button>
          </div>
        </div>
      </div>

      <div
        data-testid="motor-canvas-stage"
        className={
          cssFullscreen
            ? 'relative flex-1 min-h-0 overflow-hidden'
            : 'relative w-full h-[290px] sm:h-[360px] lg:h-[clamp(290px,49dvh,520px)] overflow-hidden'
        }
      >
        <MotorWebGLErrorBoundary>
          <Canvas
            frameloop={isPageVisible ? 'always' : 'demand'}
            shadows
            dpr={[1, 1.5]}
            gl={{ antialias: true, localClippingEnabled: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              webglCleanupRef.current?.();
              webglCleanupRef.current = attachWebGLContextRecovery(gl);
            }}
          >
            <color attach="background" args={['#F4F6F9']} />
            {viewport.cameraProjection === 'perspective' ? (
              <PerspectiveCamera makeDefault position={[-1.75, 1.05, 1.85]} fov={38} near={0.05} far={50} />
            ) : (
              <OrthographicCamera makeDefault position={[-1.75, 1.05, 1.85]} zoom={230} near={-20} far={50} />
            )}

            <ambientLight intensity={0.45} />
            <directionalLight position={[4, 6, 4]} intensity={1.8} castShadow />
            <directionalLight position={[-4, 4, -3]} intensity={0.85} color="#BAE6FD" />
            <hemisphereLight args={['#FFFFFF', '#CBD5E1', 0.55]} />
            <Environment resolution={256} frames={1}>
              <Lightformer form="rect" intensity={2.2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[8, 8, 1]} color="#FFFFFF" />
              <Lightformer form="rect" intensity={1.4} position={[5, 2, 3]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 3, 1]} color="#FFF7ED" />
              <Lightformer form="rect" intensity={1.2} position={[-5, 2, -2]} rotation={[0, Math.PI / 2, 0]} scale={[6, 3, 1]} color="#E0F2FE" />
            </Environment>
            <ContactShadows frames={1} resolution={256} position={[0, -0.635, 0]} opacity={0.38} scale={4.2} blur={2} />

            {viewport.showGrid && (
              <Grid
                args={[8, 8]}
                cellSize={0.25}
                cellThickness={0.5}
                cellColor="#CBD5E1"
                sectionSize={1}
                sectionThickness={0.9}
                sectionColor="#94A3B8"
                fadeDistance={10}
                position={[0, -0.68, 0]}
              />
            )}

            {showingRealCad && realCadAsset ? (
              <Suspense
                fallback={
                  <RealEngineLoadingFallback label={`Loading ${realCadAsset.label}...`} />
                }
              >
                <RealInternetEngineMesh
                  key={realCadAsset.glbUrl}
                  glbUrl={realCadAsset.glbUrl}
                  visualizationMode={viewport.visualizationMode}
                  selectedPartId={viewport.selectedPartId}
                  onSelectPart={(id) => setViewport({ selectedPartId: id })}
                  engineRunning={viewport.engineRunning}
                  engineThrottlePct={viewport.engineThrottlePct}
                  targetSpool={computeElectricMotorTargetSpool(
                    electricMotorParams,
                    viewport.engineThrottlePct
                  )}
                  maxRpm={Math.max(
                    1200,
                    electricMotorParams.kvRpmPerVolt * electricMotorParams.busVoltageV
                  )}
                  engineCoverMode={viewport.engineCoverMode}
                  explodeProgress={viewport.assemblyProgress}
                  onRigSummaryChange={setRigSummary}
                />
              </Suspense>
            ) : (
              <ElectricMotorModel
                motorParams={electricMotorParams}
                visualizationMode={viewport.visualizationMode}
                selectedPartId={viewport.selectedPartId}
                onSelectPart={(id) => setViewport({ selectedPartId: id })}
                showLabels={viewport.showLabels}
                engineRunning={viewport.engineRunning}
                engineThrottlePct={viewport.engineThrottlePct}
                engineCoverMode={viewport.engineCoverMode}
              />
            )}

            <CameraRig
              preset={viewport.cameraPreset}
              nonce={viewport.cameraRequestNonce}
              projection={viewport.cameraProjection}
            />
          </Canvas>
        </MotorWebGLErrorBoundary>
      </div>

      {/* Docked CAD Attribution & Selected Part Rail (Unobstructed 3D Canvas) */}
      <div
        data-testid="motor-hud-dock"
        className="shrink-0 bg-[#0E1013] border-t border-[#292929] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-2xs font-mono-num text-[#D4D4D4] z-20"
      >
        <div className="min-w-0 flex-1">
          {showingRealCad && realCadAsset ? (
            <span>
              <strong className="text-[#28C78A]">CAD GLB:</strong> {realCadAsset.label} ({realCadAsset.license})
              {rigSummary ? ` | ${rigSummary}` : ''}
            </span>
          ) : (
            <span>
              <strong className="text-[#00D9FF]">EM MODEL:</strong> {electricMotorParams.topology.toUpperCase()} ({electricMotorParams.statorSlots}s{electricMotorParams.poleCount}p)
            </span>
          )}
        </div>

        {selectedMeta && (
          <div className="bg-[#111111] border border-[#00D9FF]/70 px-2 py-0.5 rounded-[2px] text-2xs sm:text-caption flex items-center gap-2 shrink-0 max-w-full">
            <Layers className="w-3.5 h-3.5 text-[#00D9FF] shrink-0" aria-hidden="true" />
            <span className="font-mono-num text-[#F5F5F5] truncate">{selectedMeta}</span>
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

      <div className="shrink-0 bg-[#111111] border-t border-[#292929] px-2.5 sm:px-3 py-2 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 text-xs z-20">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={toggleEngine}
            aria-pressed={viewport.engineRunning}
            className={`shrink-0 min-h-[36px] sm:min-h-[34px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] border font-medium whitespace-nowrap ${
              viewport.engineRunning
                ? 'bg-[#28C78A] text-[#080808] border-[#28C78A] font-semibold'
                : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#28C78A]'
            }`}
          >
            {viewport.engineRunning ? (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 text-[#28C78A]" aria-hidden="true" />
            )}
            <span>{viewport.engineRunning ? 'Stop Motor' : 'Start Motor'}</span>
          </button>

          <div className="flex-1 sm:flex-initial min-w-0 flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1 min-h-[36px] sm:min-h-[34px]">
            <label htmlFor="em-throttle-slider" className="text-caption text-[#A1A1AA] shrink-0">
              Duty
            </label>
            <SafeRangeSlider
              id="em-throttle-slider"
              min={0}
              max={100}
              step={5}
              value={viewport.engineThrottlePct}
              onChange={(val) => setViewport({ engineThrottlePct: val })}
              className="flex-1 sm:flex-none sm:w-24 min-w-[60px] h-1.5 bg-[#292929] accent-[#28C78A]"
            />
            <span className="font-mono-num text-caption text-[#28C78A] w-8 text-right shrink-0">
              {viewport.engineThrottlePct}%
            </span>
          </div>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-2 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2.5 py-1 min-h-[36px] sm:min-h-[34px]">
          <label htmlFor="em-explode-slider" className="text-caption text-[#A1A1AA] shrink-0">
            Explode Assembly
          </label>
          <SafeRangeSlider
            id="em-explode-slider"
            min={0}
            max={100}
            step={1}
            value={explodePct}
            onChange={(val) => {
              const p = val / 100;
              animationRuntime.assemblyProgress = p;
              setAssemblyProgress(p);
            }}
            className="flex-1 sm:flex-none sm:w-28 min-w-[80px] h-1.5 bg-[#292929] accent-[#00D9FF]"
          />
          <span className="font-mono-num text-caption text-[#00D9FF] w-9 text-right shrink-0">
            {explodePct}%
          </span>
        </div>
      </div>
    </div>
  );
}
