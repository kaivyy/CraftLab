import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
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
  Flame,
  Grid3X3,
  Layers,
  Maximize2,
  Minimize,
  Pause,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  useAppStore,
  type CameraPreset,
  type VisualizationMode,
} from '@/stores/useAppStore';
import {
  computePistonEngineOperatingPoint,
  computePistonTargetSpool,
  PISTON_ENGINE_PRESETS,
  PISTON_REAL_CAD_ASSETS,
} from '@/modules/piston-engine/pistonEngine';
import type { EngineCoverMode } from '@/modules/jet-engine/parametricEngine';
import { PISTON_ENGINE_PARTS, PistonEngineModel } from '../geometry/PistonEngineModel';
import {
  RealEngineLoadingFallback,
  RealInternetEngineMesh,
} from '../geometry/RealInternetEngineMesh';
import { animationRuntime } from '../animationRuntime';
import { CadDropdown, SafeRangeSlider } from '@/components/ui/CadPrimitives';
import { attachWebGLContextRecovery, usePageVisibility } from '@/hooks/usePageVisibility';

const CAMERA_PRESET_POSITIONS: Record<CameraPreset, [number, number, number]> = {
  isometric: [-1.9, 1.15, 2.05],
  reset: [-1.9, 1.15, 2.05],
  front: [-2.6, 0.15, 0.001],
  rear: [2.6, 0.15, 0.001],
  top: [0.001, 2.85, 0.001],
  bottom: [0.001, -2.85, 0.001],
  left: [0.001, 0.18, -2.6],
  right: [0.001, 0.18, 2.6],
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

class PistonWebGLErrorBoundary extends Component<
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
            <p className="text-xs text-[#8A8A8A] mt-1.5">
              Three.js WebGL context could not initialize in this environment. Reciprocating ICE
              kinematics and thermodynamics solvers remain active.
            </p>
            <p className="text-[11px] font-mono-num text-[#8A8A8A] mt-2">{this.state.message}</p>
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

export function PistonEngineViewport() {
  const {
    viewport,
    pistonEngineParams,
    applyPistonPreset,
    setViewport,
    triggerCameraPreset,
    setAssemblyProgress,
    toggleEngine,
  } = useAppStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [rigSummary, setRigSummary] = useState('');
  const [showCombustionFx, setShowCombustionFx] = useState(true);

  const realCadAsset = PISTON_REAL_CAD_ASSETS[pistonEngineParams.presetId];
  const showingRealCad = viewport.pistonViewMode === 'real_cad' && Boolean(realCadAsset);
  const explodePct = Math.round(viewport.assemblyProgress * 100);
  const targetSpool = useMemo(
    () => computePistonTargetSpool(pistonEngineParams, viewport.engineThrottlePct),
    [pistonEngineParams, viewport.engineThrottlePct]
  );
  const liveSummary = useMemo(
    () => computePistonEngineOperatingPoint(pistonEngineParams, viewport.engineThrottlePct, targetSpool),
    [pistonEngineParams, viewport.engineThrottlePct, targetSpool]
  );

  const selectedMeta = viewport.selectedPartId
    ? PISTON_ENGINE_PARTS[viewport.selectedPartId]?.label ?? viewport.selectedPartId
    : null;

  const isPageVisible = usePageVisibility();

  const coverModes: Array<{ id: EngineCoverMode; label: string }> = [
    { id: 'full_cover', label: 'Full Assembly' },
    { id: 'ghost_cover', label: 'Ghost Block' },
    { id: 'half_cutaway', label: 'Half Cutaway' },
    { id: 'no_cover', label: 'Internal Only' },
  ];

  const resetView = () => {
    setAssemblyProgress(0);
    setViewport({
      visualizationMode: 'solid',
      engineRunning: false,
      engineThrottlePct: 50,
      engineCoverMode: 'full_cover',
      selectedPartId: null,
    });
    triggerCameraPreset('isometric');
  };

  return (
    <div
      ref={containerRef}
      className={`${
        cssFullscreen
          ? 'fixed inset-0 z-50 h-dvh w-screen'
          : 'relative w-full h-full min-h-[380px]'
      } bg-[#F4F6F9] flex flex-col overflow-hidden`}
    >
      {/* Top Piston Preset Strip */}
      <div className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1.5 space-y-1.5 z-30">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div
            className="flex flex-wrap items-center gap-1 min-w-0"
            role="group"
            aria-label="Piston Engine Architecture Selector"
          >
            {PISTON_ENGINE_PRESETS.map((p) => {
              const active = pistonEngineParams.presetId === p.id;
              const hasRealCad = Boolean(PISTON_REAL_CAD_ASSETS[p.id]);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    applyPistonPreset(p.params);
                    setViewport({
                      selectedPartId: null,
                      pistonViewMode: hasRealCad ? 'real_cad' : 'cutaway_kinematics',
                      engineCoverMode: hasRealCad ? 'full_cover' : 'no_cover',
                    });
                  }}
                  aria-pressed={active}
                  title={`${p.label}${hasRealCad ? ' (Includes Real Internet 3D CAD GLB)' : ''}`}
                  className={`min-h-[30px] px-2 py-0.5 text-[11px] rounded-[2px] border inline-flex items-center gap-1 ${
                    active
                      ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                      : 'bg-[#141414] text-[#D4D4D4] border-[#292929] hover:border-[#00D9FF]/60'
                  }`}
                >
                  <span>{p.shortLabel}</span>
                  {hasRealCad && (
                    <span
                      className={`text-[9px] px-1 rounded-[1px] font-mono-num ${
                        active ? 'bg-[#080808]/20 text-[#080808]' : 'bg-[#28C78A]/15 text-[#28C78A]'
                      }`}
                    >
                      3D
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 3D Representation Toggle */}
          <div className="inline-flex rounded-[2px] border border-[#292929] overflow-hidden shrink-0">
            <button
              type="button"
              disabled={!realCadAsset}
              onClick={() => setViewport({ pistonViewMode: 'real_cad', selectedPartId: null })}
              className={`min-h-[30px] px-2.5 text-[11px] font-medium transition-colors ${
                showingRealCad
                  ? 'bg-[#28C78A] text-[#080808] font-semibold'
                  : realCadAsset
                    ? 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5]'
                    : 'bg-[#0D0D0D] text-[#555555] cursor-not-allowed'
              }`}
              title={
                realCadAsset
                  ? `Extracted real CAD GLB (${realCadAsset.source})`
                  : 'Preset ini menggunakan mode Live Cutaway Kinematics (ubah blok/stroke secara live)'
              }
            >
              Real 3D CAD (GLB)
            </button>
            <button
              type="button"
              onClick={() =>
                setViewport({ pistonViewMode: 'cutaway_kinematics', selectedPartId: null })
              }
              className={`min-h-[30px] px-2.5 text-[11px] font-medium transition-colors ${
                !showingRealCad
                  ? 'bg-[#FF9B45] text-[#080808] font-semibold'
                  : 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5]'
              }`}
            >
              Live Kinematics 60fps
            </button>
          </div>
        </div>

        {/* Second Toolbar Row: Camera, Mode, Cover, Grid, Fullscreen */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {CAMERA_VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => triggerCameraPreset(v.id)}
                className={`min-h-[28px] px-1.5 text-[11px] rounded-[2px] border ${
                  viewport.cameraPreset === v.id
                    ? 'bg-[#171717] border-[#00D9FF]/60 text-[#00D9FF]'
                    : 'bg-[#111111] border-[#292929] text-[#D4D4D4]'
                }`}
              >
                {v.label}
              </button>
            ))}
            <CadDropdown
              ariaLabel="Piston Visualization Mode"
              prefix="Mode"
              value={viewport.visualizationMode}
              options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
              onChange={(val) => setViewport({ visualizationMode: val })}
              className="w-[125px]"
            />
            <CadDropdown
              ariaLabel="Piston Cover Cutaway Mode"
              value={viewport.engineCoverMode}
              options={coverModes.map((cm) => ({ value: cm.id, label: cm.label }))}
              onChange={(val) => setViewport({ engineCoverMode: val })}
              className="w-[130px]"
            />
            {!showingRealCad && (
              <CadDropdown
                ariaLabel="Pilih Komponen Mesin"
                prefix="Komponen"
                value={viewport.selectedPartId ?? ''}
                options={[
                  { value: '', label: 'Semua Komponen (Full)', shortLabel: 'Semua' },
                  ...Object.values(PISTON_ENGINE_PARTS).map((pt) => ({
                    value: pt.id,
                    label: pt.label,
                    shortLabel: pt.label.split(',')[0].split('&')[0].trim(),
                  })),
                ]}
                onChange={(val) => setViewport({ selectedPartId: val || null })}
                className="w-[175px]"
              />
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowCombustionFx(!showCombustionFx)}
              aria-pressed={showCombustionFx}
              aria-label="Toggle Combustion & Airflow FX"
              title="Toggle 3D Combustion Flame, Spark Ignition, Intake Air & Exhaust Plume FX"
              className={`min-h-[28px] inline-flex items-center gap-1 px-2 text-[11px] rounded-[2px] border ${
                showCombustionFx
                  ? 'border-[#FF9B45]/70 bg-[#FF9B45]/15 text-[#FF9B45] font-medium'
                  : 'border-[#292929] bg-[#111111] text-[#8A8A8A]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>FX</span>
            </button>
            <button
              type="button"
              onClick={() => setViewport({ showGrid: !viewport.showGrid })}
              aria-pressed={viewport.showGrid}
              className={`min-h-[28px] inline-flex items-center gap-1 px-2 text-[11px] rounded-[2px] border cursor-pointer ${
                viewport.showGrid
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#111111] text-[#8A8A8A]'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Grid</span>
            </button>
            {!showingRealCad && (
              <button
                type="button"
                onClick={() => setViewport({ showLabels: !viewport.showLabels })}
                aria-pressed={viewport.showLabels}
                className={`min-h-[28px] inline-flex items-center gap-1 px-2 text-[11px] rounded-[2px] border cursor-pointer ${
                  viewport.showLabels
                    ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                    : 'border-[#292929] bg-[#111111] text-[#8A8A8A]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Labels</span>
              </button>
            )}
            <button
              type="button"
              onClick={resetView}
              className="min-h-[28px] px-2 text-[11px] rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]"
            >
              Reset 3D
            </button>
            <button
              type="button"
              onClick={() => setCssFullscreen(!cssFullscreen)}
              className="min-h-[28px] inline-flex items-center gap-1 px-2 text-[11px] rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF]"
            >
              {cssFullscreen ? (
                <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{cssFullscreen ? 'Exit' : 'Full'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3D Canvas */}
      <div data-testid="piston-canvas-stage" className="relative flex-1 min-h-[260px] sm:min-h-[300px] overflow-hidden">
        <PistonWebGLErrorBoundary>
          <Canvas
            frameloop={isPageVisible ? 'always' : 'demand'}
            shadows
            dpr={[1, 1.5]}
            gl={{ antialias: true, localClippingEnabled: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => attachWebGLContextRecovery(gl)}
          >
            <color attach="background" args={['#F4F6F9']} />
            {viewport.cameraProjection === 'perspective' ? (
              <PerspectiveCamera makeDefault position={[-1.9, 1.15, 2.05]} fov={38} near={0.05} far={50} />
            ) : (
              <OrthographicCamera makeDefault position={[-1.9, 1.15, 2.05]} zoom={230} near={-20} far={50} />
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
                  targetSpool={targetSpool}
                  maxRpm={pistonEngineParams.redlineRpm}
                  engineCoverMode={viewport.engineCoverMode}
                  explodeProgress={viewport.assemblyProgress}
                  onRigSummaryChange={setRigSummary}
                  showCombustionFx={showCombustionFx}
                  isDiesel={pistonEngineParams.cycleType === 'diesel_4s'}
                  boostBar={liveSummary.activeBoostBar}
                  ignitionAdvanceDeg={liveSummary.ignitionAdvanceDegBTDC}
                  exhaustGasTempC={liveSummary.exhaustGasTempC}
                />
              </Suspense>
            ) : (
              <PistonEngineModel
                pistonParams={pistonEngineParams}
                visualizationMode={viewport.visualizationMode}
                selectedPartId={viewport.selectedPartId}
                onSelectPart={(id) => setViewport({ selectedPartId: id })}
                showLabels={viewport.showLabels}
                engineRunning={viewport.engineRunning}
                engineThrottlePct={viewport.engineThrottlePct}
                engineCoverMode={viewport.engineCoverMode}
                showCombustionFx={showCombustionFx}
                ignitionAdvanceDeg={liveSummary.ignitionAdvanceDegBTDC}
                exhaustGasTempC={liveSummary.exhaustGasTempC}
              />
            )}

            <CameraRig
              preset={viewport.cameraPreset}
              nonce={viewport.cameraRequestNonce}
              projection={viewport.cameraProjection}
            />
          </Canvas>
        </PistonWebGLErrorBoundary>
      </div>

      {/* Docked CAD Attribution & Selected Part Rail (Unobstructed 3D Canvas) */}
      <div
        data-testid="piston-hud-dock"
        className="shrink-0 bg-[#0E1013] border-t border-[#292929] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10px] font-mono-num text-[#D4D4D4] z-20"
      >
        <div className="min-w-0 flex-1">
          {showingRealCad && realCadAsset ? (
            <span>
              <strong className="text-[#28C78A]">CAD GLB:</strong> {realCadAsset.label} ({realCadAsset.license})
              {rigSummary ? ` | ${rigSummary}` : ''}
            </span>
          ) : (
            <span>
              <strong className="text-[#FF9B45]">KINEMATICS:</strong> Parametric {pistonEngineParams.cylinderCount}-Cyl{' '}
              {pistonEngineParams.layout.toUpperCase()} Slider-Crank
            </span>
          )}
        </div>

        {selectedMeta && (
          <div className="bg-[#111111] border border-[#00D9FF]/70 px-2 py-0.5 rounded-[2px] text-[10px] sm:text-[11px] flex items-center gap-2 shrink-0 max-w-full">
            <Layers className="w-3.5 h-3.5 text-[#00D9FF] shrink-0" aria-hidden="true" />
            <span className="font-mono-num text-[#F5F5F5] truncate">{selectedMeta}</span>
            <button
              type="button"
              onClick={() => setViewport({ selectedPartId: null })}
              className="text-[10px] text-[#9CA3AF] hover:text-[#F5F5F5] underline cursor-pointer shrink-0"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Bottom Engine Test-Bench Control Dock */}
      <div className="shrink-0 bg-[#111111] border-t border-[#292929] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs z-20">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleEngine}
            aria-pressed={viewport.engineRunning}
            className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] border font-medium ${
              viewport.engineRunning
                ? 'bg-[#FF9B45] text-[#080808] border-[#FF9B45] font-semibold'
                : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#FF9B45]'
            }`}
          >
            {viewport.engineRunning ? (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Flame className="w-3.5 h-3.5 text-[#FF9B45]" aria-hidden="true" />
            )}
            <span>{viewport.engineRunning ? 'Stop Engine' : 'Start Engine'}</span>
          </button>

          <div className="flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1 min-h-[34px]">
            <label htmlFor="ice-throttle-slider" className="text-[11px] text-[#8A8A8A]">
              Throttle
            </label>
            <SafeRangeSlider
              id="ice-throttle-slider"
              min={0}
              max={100}
              step={5}
              value={viewport.engineThrottlePct}
              onChange={(val) => setViewport({ engineThrottlePct: val })}
              className="w-24 h-1.5 bg-[#292929] accent-[#FF9B45]"
            />
            <span className="font-mono-num text-[11px] text-[#FF9B45] w-8 text-right">
              {viewport.engineThrottlePct}%
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2.5 py-1 min-h-[34px]">
          <label htmlFor="ice-explode-slider" className="text-[11px] text-[#8A8A8A]">
            Explode Assembly
          </label>
          <SafeRangeSlider
            id="ice-explode-slider"
            min={0}
            max={100}
            step={1}
            value={explodePct}
            onChange={(val) => {
              const p = val / 100;
              animationRuntime.assemblyProgress = p;
              setAssemblyProgress(p);
            }}
            className="w-28 h-1.5 bg-[#292929] accent-[#00D9FF]"
          />
          <span className="font-mono-num text-[11px] text-[#00D9FF] w-9 text-right">
            {explodePct}%
          </span>
        </div>
      </div>
    </div>
  );
}
