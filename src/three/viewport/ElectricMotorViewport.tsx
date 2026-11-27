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
  Camera,
  Eye,
  Grid3X3,
  Layers,
  Maximize2,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Sliders,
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
import { ViewportIconMenu, ViewportIconToggle } from '@/components/ui/ViewportOverlayControls';
import { attachWebGLContextRecovery, usePageVisibility } from '@/hooks/usePageVisibility';
import { useLanguage } from '@/core/i18n';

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

export function ElectricMotorViewport({
  mobileSettingsOpen = false,
  onToggleMobileSettings,
  actionBarRef,
}: {
  mobileSettingsOpen?: boolean;
  onToggleMobileSettings?: () => void;
  actionBarRef?: React.RefObject<HTMLDivElement | null>;
} = {}) {
  const { t } = useLanguage();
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
    { id: 'no_cover', label: t('Stator / Rotor Bare', 'Stator / Rotor Polos'), shortLabel: t('Bare', 'Polos') },
    { id: 'half_cutaway', label: t('Half Cutaway', 'Cutaway Setengah'), shortLabel: 'Cutaway' },
    { id: 'ghost_cover', label: t('Ghost Housing', 'Casing Transparan'), shortLabel: 'Ghost' },
    { id: 'full_cover', label: t('Full Housing', 'Casing Penuh'), shortLabel: t('Full', 'Penuh') },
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
  useEffect(() => {
    if (!cssFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCssFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cssFullscreen]);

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
      {/* Slim Single-Row Motor Studio Action Bar */}
      <div
        ref={actionBarRef}
        className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1 flex items-center justify-between gap-1.5 z-30"
      >
        <div className="min-w-0 flex-1 sm:flex-initial">
          <CadDropdown
            ariaLabel={t('Electric Motor Preset Selector', 'Pemilih Preset Motor Listrik')}
            prefix="Motor"
            hidePrefixBelowSm
            searchable
            searchPlaceholder={t(
              'Search motor (PMSM, BLDC, Hub, Axial)...',
              'Cari motor (PMSM, BLDC, Hub, Aksial)...'
            )}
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
            className="w-full sm:w-[240px] xl:w-[270px] [&>button]:min-h-[30px] md:[&>button]:min-h-[28px] [&>button]:px-2"
          />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div
            className="inline-flex rounded-[2px] border border-[#292929] overflow-hidden shrink-0"
            role="group"
            aria-label={t('Electric Motor 3D View Mode', 'Mode Tampilan 3D Motor Listrik')}
          >
            <button
              type="button"
              disabled={!realCadAsset}
              aria-label={t('Real 3D CAD', 'CAD 3D Nyata')}
              aria-pressed={showingRealCad}
              onClick={() => setViewport({ motorViewMode: 'real_cad', selectedPartId: null })}
              className={`min-h-[30px] md:min-h-[28px] px-1.5 sm:px-2.5 text-2xs sm:text-caption font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center ${
                showingRealCad
                  ? 'bg-[#28C78A] text-[#080808] font-semibold cursor-pointer'
                  : realCadAsset
                    ? 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5] cursor-pointer'
                    : 'bg-[#0D0D0D] text-[#555555] cursor-not-allowed'
              }`}
            >
              <span className="sm:hidden">3D CAD</span>
              <span className="hidden sm:inline">{t('Real 3D CAD', 'CAD 3D Nyata')}</span>
            </button>
            <button
              type="button"
              aria-label={t('Live EM Flux', 'Fluks EM Langsung')}
              aria-pressed={!showingRealCad}
              onClick={() => setViewport({ motorViewMode: 'electromagnetic', selectedPartId: null })}
              className={`min-h-[30px] md:min-h-[28px] px-1.5 sm:px-2.5 text-2xs sm:text-caption font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center cursor-pointer ${
                !showingRealCad
                  ? 'bg-[#00D9FF] text-[#080808] font-semibold'
                  : 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5]'
              }`}
            >
              <span className="sm:hidden">{t('EM Flux', 'Fluks EM')}</span>
              <span className="hidden sm:inline">{t('Live EM Flux', 'Fluks EM Langsung')}</span>
            </button>
          </div>

          {onToggleMobileSettings && (
            <button
              type="button"
              data-testid="motor-mobile-settings-trigger"
              onClick={() => {
                if (!mobileSettingsOpen && typeof window !== 'undefined' && window.scrollY > 0) {
                  window.scrollTo({ top: 0 });
                }
                onToggleMobileSettings();
              }}
              aria-expanded={mobileSettingsOpen}
              aria-controls="motor-mobile-settings-panel"
              aria-label={t('Motor Settings', 'Setting Motor')}
              className={`lg:hidden cursor-pointer min-h-[30px] md:min-h-[28px] inline-flex items-center justify-center gap-1 px-2 text-2xs sm:text-caption font-semibold rounded-[2px] border transition-colors whitespace-nowrap ${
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
      </div>

      <div
        data-testid="motor-canvas-stage"
        className={
          cssFullscreen
            ? 'relative flex-1 min-h-0 overflow-hidden'
            : 'relative w-full h-[350px] sm:h-[380px] lg:h-[clamp(320px,52dvh,550px)] overflow-hidden'
        }
      >
        {/* Top-Right Bare Overlay Controls: Camera, Mode, Housing, Fullscreen */}
        <div className="absolute top-2 right-2 z-20 flex flex-col items-center gap-0.5">
          <ViewportIconMenu
            ariaLabel={t('Motor Camera Angle', 'Sudut Kamera Motor')}
            headerLabel={t('Camera Angle', 'Sudut Kamera')}
            icon={<Camera className="w-4 h-4" aria-hidden="true" />}
            value={viewport.cameraPreset === 'reset' ? 'isometric' : viewport.cameraPreset}
            options={CAMERA_VIEWS.map((v) => ({ value: v.id, label: v.label }))}
            onChange={(val) => triggerCameraPreset(val)}
            popupWidth={168}
          />
          <ViewportIconMenu
            ariaLabel={t('Motor Visualization Mode', 'Mode Visualisasi Motor')}
            headerLabel={t('Display Mode', 'Mode Tampilan')}
            icon={<Layers className="w-4 h-4" aria-hidden="true" />}
            active={viewport.visualizationMode !== 'solid'}
            value={viewport.visualizationMode}
            options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
            onChange={(val) => setViewport({ visualizationMode: val })}
            popupWidth={180}
          />
          <ViewportIconMenu
            ariaLabel={t('Motor Housing Mode', 'Mode Casing Motor')}
            headerLabel={t('Housing View', 'Mode Casing')}
            icon={<Eye className="w-4 h-4" aria-hidden="true" />}
            active={viewport.engineCoverMode !== 'no_cover'}
            value={viewport.engineCoverMode}
            options={coverModes.map((cm) => ({ value: cm.id, label: cm.label }))}
            onChange={(val) => setViewport({ engineCoverMode: val })}
            popupWidth={190}
          />
          <ViewportIconToggle
            ariaLabel={cssFullscreen ? t('Exit', 'Keluar') : t('Full', 'Penuh')}
            title={cssFullscreen ? t('Exit fullscreen viewport', 'Keluar layar penuh') : t('Enter Fullscreen', 'Layar Penuh')}
            active={cssFullscreen}
            onClick={() => setCssFullscreen(!cssFullscreen)}
            icon={
              cssFullscreen ? (
                <Minimize className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
              )
            }
          />
        </div>

        {/* Bottom-Right Bare Inspection Toggles: Grid, Labels, Reset */}
        <div className="absolute bottom-2 right-2 z-20 flex items-center gap-0.5">
          <ViewportIconToggle
            ariaLabel={t('Toggle Engineering Grid', 'Tampilkan/Sembunyikan Grid')}
            active={viewport.showGrid}
            onClick={() => setViewport({ showGrid: !viewport.showGrid })}
            icon={<Grid3X3 className="w-4 h-4" aria-hidden="true" />}
          />
          {!showingRealCad && (
            <ViewportIconToggle
              ariaLabel={t('Labels', 'Label')}
              active={viewport.showLabels}
              onClick={() => setViewport({ showLabels: !viewport.showLabels })}
              icon={<Tag className="w-4 h-4" aria-hidden="true" />}
            />
          )}
          <ViewportIconToggle
            ariaLabel={t('Reset 3D View & Controls', 'Reset Tampilan & Kontrol 3D')}
            onClick={resetView}
            icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
          />
        </div>

        <MotorWebGLErrorBoundary>
          <Canvas
            frameloop={
              isPageVisible && (viewport.engineRunning || viewport.assemblyPlaying)
                ? 'always'
                : 'demand'
            }
            shadows
            dpr={[1, 1.5]}
            gl={{ antialias: true, localClippingEnabled: true, powerPreference: 'high-performance' }}
            onCreated={({ gl, invalidate }) => {
              webglCleanupRef.current?.();
              webglCleanupRef.current = attachWebGLContextRecovery(gl, () => invalidate());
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
              {t('Clear', 'Hapus')}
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
            <span>{viewport.engineRunning ? t('Stop Motor', 'Hentikan Motor') : t('Start Motor', 'Nyalakan Motor')}</span>
          </button>

          <div className="flex-1 sm:flex-initial min-w-0 flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1 min-h-[36px] sm:min-h-[34px]">
            <label htmlFor="em-throttle-slider" className="text-caption text-[#A1A1AA] shrink-0">
              {t('Duty', 'Beban')}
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
            {t('Explode Assembly', 'Bongkar Rakitan')}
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
