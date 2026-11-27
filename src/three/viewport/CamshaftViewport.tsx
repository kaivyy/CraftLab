import React, { Component, useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import {
  Environment,
  Grid,
  Lightformer,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  Crosshair,
  Download,
  Layers,
  Maximize2,
  Minimize,
  Pause,
  Play,
  Ruler,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import {
  useAppStore,
  type CameraPreset,
  type VisualizationMode,
} from '@/stores/useAppStore';
import { downloadCamshaftExport } from '@/modules/camshaft/camExport';
import { getFourStrokePhaseAtCrankDeg } from '@/modules/camshaft/camMath';
import {
  evaluateValveLiftAtCrankAngle,
  normalizeCrankAngleDeg,
} from '@/modules/camshaft/valveTiming';
import type {
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamUnitSystem,
  ValveMechanicalState,
} from '@/modules/camshaft/types';
import { CadDropdown, SafeRangeSlider } from '@/components/ui/CadPrimitives';
import { ViewportIconMenu, ViewportIconToggle } from '@/components/ui/ViewportOverlayControls';
import { attachWebGLContextRecovery, usePageVisibility } from '@/hooks/usePageVisibility';
import { CamshaftAssemblyModel } from '../geometry/CamshaftAssemblyModel';
import { useLanguage } from '@/core/i18n';

const CAMERA_PRESET_POSITIONS: Record<CameraPreset, [number, number, number]> = {
  isometric: [-1.75, 1.05, 1.85],
  reset: [-1.75, 1.05, 1.85],
  front: [-2.35, 0.15, 0.001],
  rear: [2.35, 0.15, 0.001],
  top: [0.001, 2.55, 0.001],
  bottom: [0.001, -2.55, 0.001],
  left: [0.001, 0.15, -2.35],
  right: [0.001, 0.15, 2.35],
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
      maxDistance={9}
    />
  );
}

class CamWebGLErrorBoundary extends Component<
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
              Camshaft kinematics, lobe geometry solver, and engineering charts remain active.
            </p>
            <p className="text-caption font-mono-num text-[#A1A1AA] mt-2">{this.state.message}</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const VIZ_MODES: Array<{ id: VisualizationMode; label: string; shortLabel: string }> = [
  { id: 'solid', label: 'Solid', shortLabel: 'Solid' },
  { id: 'section', label: 'Section Cut', shortLabel: 'Cut' },
  { id: 'wireframe', label: 'Wireframe', shortLabel: 'Wire' },
  { id: 'transparent', label: 'Transparent', shortLabel: 'Trans' },
  { id: 'xray', label: 'X-Ray', shortLabel: 'X-Ray' },
];

const CAMERA_VIEWS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'isometric', label: 'Iso' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

const EXPORT_FORMATS = [
  { value: 'stl' as const, label: 'STL (.stl 3D Mesh)', shortLabel: 'STL' },
  { value: 'obj' as const, label: 'OBJ (.obj 3D Mesh)', shortLabel: 'OBJ' },
  { value: 'glb' as const, label: 'GLB (.glb Binary CAD)', shortLabel: 'GLB' },
  { value: 'dxf' as const, label: 'DXF (.dxf 2D Profile)', shortLabel: 'DXF' },
  { value: 'csv' as const, label: 'CSV (.csv Telemetry)', shortLabel: 'CSV' },
  { value: 'timing_md' as const, label: 'Valve Timing Report (.md)', shortLabel: 'Timing MD' },
  { value: 'timing_json' as const, label: 'Valve Timing Data (.json)', shortLabel: 'Timing JSON' },
  { value: 'job_sheet_md' as const, label: 'Workshop Job Sheet (.md)', shortLabel: 'Job Sheet' },
];

type CamExportFormat = (typeof EXPORT_FORMATS)[number]['value'];

function getHudValveStateClass(state: ValveMechanicalState): string {
  if (state === 'Open') return 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]';
  if (state === 'Opening Ramp') return 'border-[#00D9FF]/60 bg-[#00D9FF]/15 text-[#00D9FF]';
  if (state === 'Closing Ramp') return 'border-[#F2B84B]/60 bg-[#F2B84B]/15 text-[#F2B84B]';
  return 'border-[#333333] bg-[#141414] text-[#9CA3AF]';
}

function formatHudValveStateShort(state: ValveMechanicalState): string {
  if (state === 'Opening Ramp') return 'Opening';
  if (state === 'Closing Ramp') return 'Closing';
  return state;
}

const MOTION_LAW_SHORT_LABELS: Record<string, string> = {
  polynomial_4567: 'Poly 4-5-6-7',
  polynomial_345: 'Poly 3-4-5',
  modified_sine: 'Mod Sine',
  cycloidal: 'Cycloidal',
  shm: 'SHM',
  custom_spline: 'Custom Spline',
};

const FOLLOWER_SHORT_LABELS: Record<string, string> = {
  roller_follower: 'Roller Follower',
  flat_tappet: 'Flat Tappet',
  finger_follower: 'Finger Follower',
  direct_bucket: 'Direct Bucket',
  mushroom_tappet: 'Mushroom Tappet',
};

function formatMotionLawLabel(law: string): string {
  return MOTION_LAW_SHORT_LABELS[law] ?? law.replace(/_/g, ' ');
}

function formatFollowerLabel(follower: string): string {
  return FOLLOWER_SHORT_LABELS[follower] ?? follower.replace(/_/g, ' ');
}

export function CamshaftViewport({
  params,
  analysis,
  assembly,
  unitSystem,
  manualCrankDeg,
  selectedShaftId,
  onSelectShaftId,
  onChangeManualCrankDeg,
  onChangeUnitSystem,
}: {
  params: CamshaftDesignParams;
  analysis: CamshaftAnalysisResult;
  assembly: CamshaftAssemblySpec;
  unitSystem: CamUnitSystem;
  manualCrankDeg: number;
  selectedShaftId: string;
  onSelectShaftId: (shaftId: string) => void;
  onChangeManualCrankDeg: (degCA: number) => void;
  onChangeUnitSystem: (unit: CamUnitSystem) => void;
}) {
  const { t } = useLanguage();
  const { viewport, setViewport, triggerCameraPreset, setAssemblyProgress, toggleEngine } =
    useAppStore();
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [showDimensions, setShowDimensions] = useState(false);
  const [lobeFocusMode, setLobeFocusMode] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(0.5);
  const [lastExportFmt, setLastExportFmt] = useState<CamExportFormat>('stl');
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportIsError, setExportIsError] = useState(false);
  const exportTimerRef = useRef<number | null>(null);
  const exportSeqRef = useRef(0);
  const [geoDetailsOpen, setGeoDetailsOpen] = useState(false);
  const [showTelemetry, setShowTelemetry] = useState(false);
  const isPageVisible = usePageVisibility();
  const webglCleanupRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
        exportTimerRef.current = null;
      }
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

  const explodePct = Math.round(viewport.assemblyProgress * 100);
  const phaseTrimDegCam = params.lobeAngularTrimDegCam ?? 0;
  const strokePhase = getFourStrokePhaseAtCrankDeg(
    manualCrankDeg,
    analysis,
    phaseTrimDegCam
  );
  const liveTimingPoint = evaluateValveLiftAtCrankAngle(
    manualCrankDeg,
    analysis.intakeProfile,
    analysis.exhaustProfile,
    params.intakeCenterlineDegCA,
    params.lobeSeparationAngleDegCam * 2 - params.intakeCenterlineDegCA,
    phaseTrimDegCam,
    analysis.valveTiming.thresholdMm
  );
  const hudCrankDeg = Number.isFinite(liveTimingPoint.crankAngleDeg)
    ? liveTimingPoint.crankAngleDeg
    : 0;
  const hudCamDeg = Number.isFinite(liveTimingPoint.camAngleDeg)
    ? liveTimingPoint.camAngleDeg
    : 0;
  const bp = assembly.valvetrainBlueprint;
  const isTwinDohc =
    params.valvetrainArch === 'dohc' &&
    (bp.rockerStyle === 'finger_follower' || bp.rockerStyle === 'direct_bucket');
  const physicalLobeCount = assembly.shafts.reduce(
    (sum, sh) =>
      sum +
      sh.lobes.reduce(
        (acc, lb) =>
          acc +
          (isTwinDohc &&
          (lb.kind === 'intake' ? bp.intakeValvesPerCyl : bp.exhaustValvesPerCyl) === 2
            ? 2
            : 1),
        0
      ),
    0
  );
  const needsContinuousFrames = isPageVisible && viewport.engineRunning;
  const isImp = unitSystem === 'imperial';
  const lenScale = isImp ? 1 / 25.4 : 1;
  const lenUnit = unitSystem === 'imperial' ? 'in' : 'mm';
  const rawPeakInDegCA = normalizeCrankAngleDeg(
    analysis.valveTiming.snapshot.intakePeakCrankAngleDeg ?? analysis.timingCard.iclDegCA
  );
  const peakInDegCA = Number.isFinite(rawPeakInDegCA)
    ? normalizeCrankAngleDeg(Math.round(rawPeakInDegCA))
    : 0;

  const handleExport = async (fmt: CamExportFormat) => {
    const seq = ++exportSeqRef.current;
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
      exportTimerRef.current = null;
    }
    const fmtLabel =
      fmt === 'timing_md'
        ? 'TIMING MD'
        : fmt === 'timing_json'
          ? 'TIMING JSON'
          : fmt.toUpperCase();
    setExportIsError(false);
    setExportStatus(`Exporting ${fmtLabel}...`);
    try {
      await downloadCamshaftExport(fmt, params, analysis, assembly, unitSystem);
      if (seq !== exportSeqRef.current) return;
      setExportIsError(false);
      setExportStatus(`Downloaded ${fmtLabel}`);
      exportTimerRef.current = window.setTimeout(() => {
        if (seq === exportSeqRef.current) setExportStatus(null);
      }, 2200);
    } catch (err) {
      if (seq !== exportSeqRef.current) return;
      setExportIsError(true);
      setExportStatus(`Export failed: ${err instanceof Error ? err.message : 'unknown'}`);
      exportTimerRef.current = window.setTimeout(() => {
        if (seq === exportSeqRef.current) {
          setExportStatus(null);
          setExportIsError(false);
        }
      }, 3500);
    }
  };

  return (
    <div
      className={
        cssFullscreen
          ? 'fixed inset-0 z-50 h-dvh w-screen overflow-hidden bg-[#0D0D0D] flex flex-col'
          : 'relative w-full bg-[#0D0D0D] flex flex-col'
      }
    >
      {/* Three.js Canvas with Google-Maps-Style Bare Floating Controls */}
      <div
        data-testid="camshaft-canvas-stage"
        className={
          cssFullscreen
            ? 'relative flex-1 min-h-0 bg-[#F4F6F9] overflow-hidden'
            : 'relative w-full h-[360px] sm:h-[390px] lg:h-[clamp(350px,53dvh,570px)] bg-[#F4F6F9] overflow-hidden'
        }
      >
        {/* Top-Right Bare Overlay Controls: Camera, View Mode, Shaft Isolation, Export, Fullscreen */}
        <div className="absolute top-2 right-2 z-20 flex flex-col items-center gap-0.5">
          <ViewportIconMenu
            ariaLabel={t('Camshaft Camera Angle', 'Sudut Kamera Camshaft')}
            headerLabel={t('Camera Angle', 'Sudut Kamera')}
            icon={<Camera className="w-4 h-4" aria-hidden="true" />}
            value={viewport.cameraPreset === 'reset' ? 'isometric' : viewport.cameraPreset}
            options={CAMERA_VIEWS.map((v) => ({ value: v.id, label: v.label }))}
            onChange={(val) => triggerCameraPreset(val)}
            popupWidth={168}
          />
          <ViewportIconMenu
            ariaLabel={t('Camshaft Visualization Mode', 'Mode Visualisasi Camshaft')}
            headerLabel={t('Display Mode', 'Mode Tampilan')}
            icon={<Layers className="w-4 h-4" aria-hidden="true" />}
            active={viewport.visualizationMode !== 'solid'}
            value={viewport.visualizationMode}
            options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
            onChange={(val) => setViewport({ visualizationMode: val })}
            popupWidth={184}
          />
          <ViewportIconMenu
            ariaLabel={t('Per-Shaft Isolation Selector', 'Pemilih Isolasi Poros')}
            headerLabel={t('Camshaft Isolation', 'Isolasi Poros')}
            icon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />}
            active={selectedShaftId !== 'all'}
            value={selectedShaftId}
            options={[
              {
                value: 'all',
                label: t(
                  `All Shafts (${assembly.totalCamshaftCount})`,
                  `Semua Poros (${assembly.totalCamshaftCount})`
                ),
              },
              ...assembly.shafts.map((sh) => ({
                value: sh.id,
                label: `${sh.label} (${sh.lobes.length} lobes)`,
              })),
            ]}
            onChange={(val) => onSelectShaftId(val)}
            popupWidth={210}
          />
          <ViewportIconMenu
            ariaLabel={t('Camshaft CAD & Telemetry Export', 'Ekspor CAD & Telemetri Camshaft')}
            headerLabel={t('Download / Export', 'Unduh / Ekspor')}
            icon={<Download className="w-4 h-4" aria-hidden="true" />}
            value={lastExportFmt}
            options={EXPORT_FORMATS.map((f) => ({
              value: f.value,
              label: f.label,
              badge: f.shortLabel,
            }))}
            onChange={(fmt) => {
              setLastExportFmt(fmt);
              void handleExport(fmt);
            }}
            popupWidth={228}
          />
          <ViewportIconToggle
            ariaLabel={cssFullscreen ? t('Exit', 'Keluar') : t('Full', 'Penuh')}
            title={
              cssFullscreen
                ? t('Exit fullscreen viewport', 'Keluar layar penuh')
                : t('Expand 3D viewport fullscreen', 'Perbesar viewport 3D layar penuh')
            }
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

        {/* Bottom-Right Bare Inspection Toggles: Dims & Lobe Focus */}
        <div className="absolute bottom-2 right-2 z-20 flex items-center gap-0.5">
          <ViewportIconToggle
            ariaLabel={t('Dims', 'Ukuran')}
            title={t('Toggle 3D dimension callouts', 'Tampilkan/sembunyikan ukuran 3D')}
            active={showDimensions}
            activeTone="emerald"
            onClick={() => setShowDimensions(!showDimensions)}
            icon={<Ruler className="w-4 h-4" aria-hidden="true" />}
          />
          <ViewportIconToggle
            ariaLabel="Lobe Focus"
            title={t(
              'Zoom closely onto Cylinder #1 cam lobe curvature & follower contact',
              'Perbesar kurva nok Silinder #1 dan kontak follower'
            )}
            active={lobeFocusMode}
            activeTone="cyan"
            onClick={() => setLobeFocusMode(!lobeFocusMode)}
            icon={<Crosshair className="w-4 h-4" aria-hidden="true" />}
          />
        </div>

        <CamWebGLErrorBoundary>
          <Canvas
            frameloop={needsContinuousFrames ? 'always' : 'demand'}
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
            <ambientLight intensity={0.55} />
            <directionalLight position={[4, 6, 4]} intensity={1.7} />
            <directionalLight position={[-4, 4, -3]} intensity={0.85} color="#BAE6FD" />
            <hemisphereLight args={['#FFFFFF', '#CBD5E1', 0.58]} />
            <Environment resolution={256} frames={1}>
              <Lightformer form="rect" intensity={2.2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[8, 8, 1]} color="#FFFFFF" />
              <Lightformer form="rect" intensity={1.4} position={[5, 2, 3]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 3, 1]} color="#FFF7ED" />
              <Lightformer form="rect" intensity={1.2} position={[-5, 2, -2]} rotation={[0, Math.PI / 2, 0]} scale={[6, 3, 1]} color="#E0F2FE" />
            </Environment>
            <Grid
              args={[8, 8]}
              cellSize={0.25}
              cellThickness={0.5}
              cellColor="#CBD5E1"
              sectionSize={1}
              sectionThickness={0.9}
              sectionColor="#94A3B8"
              fadeDistance={10}
              position={[0, -0.62, 0]}
            />
            <CamshaftAssemblyModel
              params={params}
              analysis={analysis}
              assembly={assembly}
              visualizationMode={viewport.visualizationMode}
              explodeProgress={viewport.assemblyProgress}
              running={viewport.engineRunning}
              speedMultiplier={speedMultiplier}
              manualCrankDeg={manualCrankDeg}
              showDimensions={showDimensions}
              unitSystem={unitSystem}
              selectedShaftId={selectedShaftId}
              lobeFocusMode={lobeFocusMode}
              onLiveCrankDegChange={onChangeManualCrankDeg}
            />
            <CameraRig
              preset={viewport.cameraPreset}
              nonce={viewport.cameraRequestNonce}
              projection={viewport.cameraProjection}
            />
          </Canvas>
        </CamWebGLErrorBoundary>
      </div>

      {/* Docked CAD Attribution, Active Danger Alert Rail & Live 4-Stroke Telemetry (Unobstructed 3D Canvas) */}
      <div
        data-testid="camshaft-hud-dock"
        className="shrink-0 bg-[#0B0D10] border-t border-[#292929] z-20"
      >
        {/* Sub-bar 1: Compact Geometry Strip & Expandable Secondary Specs / Live Telemetry */}
        <div>
          <div className="px-2.5 py-1 bg-[#101215] border-b border-[#242424] flex items-center justify-between gap-2 text-2xs font-mono-num text-[#D4D4D4]">
            <span className="min-w-0 truncate">
              <strong className="text-[#00D9FF]">CAM CAD:</strong>{' '}
              {assembly.totalCamshaftCount}x{' '}
              <span className="hidden sm:inline">{t('Shaft', 'Poros')} </span>· {physicalLobeCount}{' '}
              {t('Lobes', 'Nok')} · {(params.intakeCamLiftMm * lenScale).toFixed(isImp ? 2 : 1)} {lenUnit}
              <span className="hidden md:inline text-[#9CA3AF]">
                {' '}· {formatMotionLawLabel(params.motionLaw)} · Base{' '}
                {(params.baseCircleDiameterMm * lenScale).toFixed(isImp ? 2 : 1)} · Incl{' '}
                {bp.valveIncludedAngleDeg.toFixed(1)} deg
              </span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {exportStatus && (
                <span
                  className={`px-1.5 py-0.5 rounded-[2px] border font-semibold ${
                    exportIsError
                      ? 'border-[#EF4444]/70 bg-[#EF4444]/10 text-[#FCA5A5]'
                      : 'border-[#28C78A]/70 bg-[#28C78A]/10 text-[#28C78A]'
                  }`}
                >
                  {exportStatus}
                </span>
              )}
              <button
                type="button"
                data-testid="camshaft-telemetry-toggle"
                aria-expanded={showTelemetry}
                aria-label={
                  showTelemetry
                    ? t('Hide live telemetry', 'Sembunyikan telemetri langsung')
                    : t('Show live telemetry', 'Tampilkan telemetri langsung')
                }
                onClick={() => setShowTelemetry((v) => !v)}
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[2px] border text-2xs transition-colors ${
                  showTelemetry
                    ? 'border-[#00D9FF]/60 bg-[#00D9FF]/12 text-[#00D9FF]'
                    : 'border-[#292929] bg-[#141414] text-[#A1A1AA] hover:text-[#00D9FF] hover:border-[#00D9FF]/50'
                }`}
              >
                <span>{t('Telemetry', 'Telemetri')}</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${
                    showTelemetry ? 'rotate-180 text-[#00D9FF]' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                data-testid="camshaft-geo-details-toggle"
                aria-expanded={geoDetailsOpen}
                aria-label={t('Toggle geometry specifications', 'Tampilkan detail spesifikasi geometri')}
                onClick={() => setGeoDetailsOpen((v) => !v)}
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[2px] border text-2xs transition-colors ${
                  geoDetailsOpen
                    ? 'border-[#00D9FF]/60 bg-[#00D9FF]/12 text-[#00D9FF]'
                    : 'border-[#292929] bg-[#141414] text-[#A1A1AA] hover:text-[#00D9FF] hover:border-[#00D9FF]/50'
                }`}
              >
                <span>{t('Specs', 'Detail')}</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${
                    geoDetailsOpen ? 'rotate-180 text-[#00D9FF]' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {geoDetailsOpen && (
            <div
              data-testid="camshaft-geo-details-panel"
              className="px-2.5 py-1.5 bg-[#0D0D0D] border-b border-[#242424] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-3 gap-y-1 text-2xs font-mono-num"
            >
              <div>
                <span className="text-[#A1A1AA]">{t('Law', 'Hukum')}: </span>
                <span className="text-[#E5E7EB]">{formatMotionLawLabel(params.motionLaw)}</span>
              </div>
              <div>
                <span className="text-[#A1A1AA]">Follower: </span>
                <span className="text-[#E5E7EB]">{formatFollowerLabel(params.followerType)}</span>
              </div>
              <div>
                <span className="text-[#A1A1AA]">{t('Length', 'Panjang')}: </span>
                <span className="text-[#E5E7EB]">
                  {(assembly.maxShaftLengthMm * lenScale).toFixed(isImp ? 2 : 1)} {lenUnit}
                </span>
              </div>
              <div>
                <span className="text-[#A1A1AA]">{t('Base', 'Dasar')}: </span>
                <span className="text-[#E5E7EB]">
                  {(params.baseCircleDiameterMm * lenScale).toFixed(isImp ? 2 : 1)} {lenUnit}
                </span>
              </div>
              <div>
                <span className="text-[#A1A1AA]">{t('Lift', 'Angkat')}: </span>
                <span className="text-[#E5E7EB]">
                  {(params.intakeCamLiftMm * lenScale).toFixed(isImp ? 2 : 1)} {lenUnit}
                </span>
              </div>
              <div>
                <span className="text-[#A1A1AA]">{t('Incl', 'Sudut')}: </span>
                <span className="text-[#E5E7EB]">{bp.valveIncludedAngleDeg.toFixed(1)} deg</span>
              </div>
            </div>
          )}
        </div>

        {/* Sub-bar 2: Physics-Driven Active Danger / Warning Alert Rail */}
        {analysis.dangers.severity !== 'safe' && (
          <div
            role="status"
            aria-label="Active Camshaft Engineering Danger Alerts"
            className={`border-b px-2.5 py-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs font-mono-num ${
              analysis.dangers.severity === 'danger'
                ? 'border-[#EF4444]/80 bg-[#2A0808] text-[#FEE2E2]'
                : 'border-[#F2B84B]/80 bg-[#2B1B05] text-[#FEF3C7]'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider shrink-0">
              {analysis.dangers.severity === 'danger' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-[#EF4444] shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-[#F2B84B] shrink-0" aria-hidden="true" />
              )}
              <span>
                {analysis.dangers.severity === 'danger'
                  ? t(
                      `DANGER (${analysis.dangers.dangerCount} CRITICAL)`,
                      `BAHAYA (${analysis.dangers.dangerCount} KRITIS)`
                    )
                  : t(
                      `WARNING (${analysis.dangers.warningCount} ADVISORY)`,
                      `PERINGATAN (${analysis.dangers.warningCount} SARAN)`
                    )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {analysis.dangers.flags.slice(0, 4).map((fl) => (
                <span
                  key={fl.id}
                  className={`px-1 py-0.5 rounded-[2px] border text-micro ${
                    fl.severity === 'danger'
                      ? 'border-[#EF4444]/80 bg-[#7F1D1D]/80 text-[#FECACA]'
                      : 'border-[#F2B84B]/70 bg-[#78350F]/60 text-[#FDE68A]'
                  }`}
                >
                  {fl.id.replace(/_/g, ' ').toUpperCase()}
                </span>
              ))}
              {analysis.dangers.hasUndercut && (
                <span className="px-1 py-0.5 rounded-[2px] border border-[#EF4444]/80 bg-[#7F1D1D]/80 text-[#FECACA] text-micro">
                  UNDERCUT FLANK ({(analysis.dynamics.minCamCurvatureRadiusMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit})
                </span>
              )}
            </div>
          </div>
        )}

        {/* Sub-bar 3: Zero-CLS Fixed-Track Live 4-Stroke Telemetry Bar (Hide/Show toggleable) */}
        {showTelemetry && (
          <div
            data-testid="camshaft-live-telemetry-bar"
            className="px-2.5 py-1.5 text-2xs font-mono-num text-[#E5E7EB] space-y-1.5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pb-1 border-b border-[#222222] min-w-0">
              <div className="flex items-center gap-1.5 shrink-0 min-w-0">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#141414] border border-[#262626] whitespace-nowrap shrink-0 tabular-nums">
                  <span className="inline-block w-[58px] text-right text-[#FF9B45] font-semibold">
                    {hudCrankDeg.toFixed(0)} degCA
                  </span>
                  <span className="text-[#52525B]">/</span>
                  <span className="inline-block w-[66px] text-[#00D9FF] font-semibold">
                    {hudCamDeg.toFixed(0)} degCam
                  </span>
                </span>
                <span className="inline-flex items-center justify-center w-[88px] shrink-0 py-0.5 rounded-[2px] bg-[#164E63] text-[#67E8F9] border border-[#06B6D4]/50 text-micro font-semibold whitespace-nowrap">
                  {liveTimingPoint.stroke.toUpperCase()}
                </span>
                <span
                  className={`inline-flex items-center justify-center w-[64px] shrink-0 py-0.5 rounded-[2px] border text-micro whitespace-nowrap ${
                    strokePhase.isValveFloatingNow
                      ? 'bg-[#7F1D1D] text-[#FECACA] border-[#EF4444] font-bold'
                      : liveTimingPoint.isOverlapNow
                        ? 'bg-[#422006] text-[#FCD34D] border-[#F59E0B]/50 font-semibold'
                        : 'bg-[#141414] text-[#6B7280] border-[#262626]'
                  }`}
                >
                  {strokePhase.isValveFloatingNow
                    ? 'FLOAT!'
                    : liveTimingPoint.isOverlapNow
                      ? 'OVERLAP'
                      : 'TIMED'}
                </span>
              </div>
              <span
                className="text-micro sm:text-2xs text-[#38BDF8] truncate min-w-0 sm:text-right leading-tight"
                title={assembly.valvetrainBlueprint.archLabel}
              >
                {assembly.valvetrainBlueprint.archLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
              {/* Intake Valve Telemetry Cell */}
              <div className="min-w-0 bg-[#141414] border border-[#242424] rounded-[2px] px-2 py-1 flex flex-col justify-between gap-0.5">
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-micro text-[#9CA3AF] truncate">
                    {t('IN Lift:', 'Angkat IN:')}
                  </span>
                  <span
                    title={liveTimingPoint.intakeState}
                    className={`inline-flex items-center justify-center w-[68px] shrink-0 py-0.5 rounded-[2px] border text-micro leading-none whitespace-nowrap ${getHudValveStateClass(liveTimingPoint.intakeState)}`}
                  >
                    IN {formatHudValveStateShort(liveTimingPoint.intakeState)}
                  </span>
                </div>
                <strong className="text-caption sm:text-xs text-[#38BDF8] tabular-nums whitespace-nowrap">
                  {(liveTimingPoint.intakeValveLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}
                </strong>
              </div>

              {/* Exhaust Valve Telemetry Cell */}
              <div className="min-w-0 bg-[#141414] border border-[#242424] rounded-[2px] px-2 py-1 flex flex-col justify-between gap-0.5">
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-micro text-[#9CA3AF] truncate">
                    {t('EX Lift:', 'Angkat EX:')}
                  </span>
                  <span
                    title={liveTimingPoint.exhaustState}
                    className={`inline-flex items-center justify-center w-[68px] shrink-0 py-0.5 rounded-[2px] border text-micro leading-none whitespace-nowrap ${getHudValveStateClass(liveTimingPoint.exhaustState)}`}
                  >
                    EX {formatHudValveStateShort(liveTimingPoint.exhaustState)}
                  </span>
                </div>
                <strong className="text-caption sm:text-xs text-[#FB923C] tabular-nums whitespace-nowrap">
                  {(liveTimingPoint.exhaustValveLiftMm * lenScale).toFixed(isImp ? 3 : 2)} {lenUnit}
                </strong>
              </div>

              {/* Valvetrain Contact Force Cell */}
              <div className="min-w-0 bg-[#141414] border border-[#242424] rounded-[2px] px-2 py-1 flex flex-col justify-between gap-0.5">
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-micro text-[#9CA3AF] truncate">
                    {t('Load:', 'Beban:')}
                  </span>
                  <span className="text-micro text-[#6B7280] whitespace-nowrap shrink-0">
                    {t('Contact', 'Kontak')}
                  </span>
                </div>
                <strong className="text-caption sm:text-xs text-[#28C78A] tabular-nums whitespace-nowrap">
                  {strokePhase.activeContactForceN} N
                </strong>
              </div>

              {/* Min Piston-to-Valve Clearance & Required Pocket Cell */}
              <div className="min-w-0 bg-[#141414] border border-[#242424] rounded-[2px] px-2 py-1 flex flex-col justify-between gap-0.5">
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-micro text-[#9CA3AF] shrink-0">Min PTV:</span>
                  {(analysis.dynamics.requiredIntakePocketMm > 0 ||
                    analysis.dynamics.requiredExhaustPocketMm > 0) && (
                    <span
                      className={`px-1 py-0.5 rounded-[2px] border text-micro font-semibold leading-none whitespace-nowrap truncate ${
                        Math.min(
                          analysis.dynamics.minIntakePtvMm,
                          analysis.dynamics.minExhaustPtvMm
                        ) < 1.5
                          ? 'border-[#EF4444]/80 bg-[#7F1D1D]/85 text-[#FECACA]'
                          : 'border-[#F59E0B]/80 bg-[#78350F]/80 text-[#FDE68A]'
                      }`}
                    >
                      Pocket: +
                      {(
                        Math.max(
                          analysis.dynamics.requiredIntakePocketMm,
                          analysis.dynamics.requiredExhaustPocketMm
                        ) * lenScale
                      ).toFixed(isImp ? 2 : 1)}{' '}
                      {lenUnit}
                    </span>
                  )}
                </div>
                <div className="text-micro sm:text-caption text-[#D4D4D4] tabular-nums whitespace-nowrap truncate">
                  In{' '}
                  <strong
                    className={
                      analysis.dynamics.minIntakePtvMm < 1.5
                        ? 'text-[#EF4444]'
                        : analysis.dynamics.minIntakePtvMm < 2.0
                          ? 'text-[#F59E0B]'
                          : 'text-[#28C78A]'
                    }
                  >
                    {(analysis.dynamics.minIntakePtvMm * lenScale).toFixed(isImp ? 3 : 2)}
                  </strong>
                  {' / Ex '}
                  <strong
                    className={
                      analysis.dynamics.minExhaustPtvMm < 1.5
                        ? 'text-[#EF4444]'
                        : analysis.dynamics.minExhaustPtvMm < 2.0
                          ? 'text-[#F59E0B]'
                          : 'text-[#28C78A]'
                    }
                  >
                    {(analysis.dynamics.minExhaustPtvMm * lenScale).toFixed(isImp ? 3 : 2)}
                  </strong>{' '}
                  {lenUnit}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Synchronization, Crank Angle Scrubber, Speed, Unit & Explode Control Dock */}
      <div className="shrink-0 bg-[#111111] border-t border-[#292929] px-2.5 py-2 space-y-2 md:space-y-0 md:flex md:flex-wrap md:items-center md:justify-between md:gap-1.5 text-xs z-20">
        <div className="grid grid-cols-3 md:flex items-center gap-1.5 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={toggleEngine}
            aria-pressed={viewport.engineRunning}
            className={`min-h-[36px] md:min-h-[28px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-[2px] border font-semibold w-full md:w-auto ${
              viewport.engineRunning
                ? 'bg-[#FF9B45] text-[#080808] border-[#FF9B45]'
                : 'bg-[#28C78A] text-[#05120C] border-[#28C78A] hover:bg-[#34D399]'
            }`}
          >
            {viewport.engineRunning ? (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{viewport.engineRunning ? t('Stop Cam', 'Hentikan Cam') : t('Start 2:1', 'Putar 2:1')}</span>
          </button>

          <CadDropdown
            ariaLabel={t('Animation Speed Multiplier', 'Pengali Kecepatan Animasi')}
            prefix={t('Speed', 'Cepat')}
            menuAlign="left"
            value={speedMultiplier}
            options={[
              { value: 0.1, label: t('0.1x Inspection', '0.1x Inspeksi'), shortLabel: '0.1x' },
              { value: 0.25, label: t('0.25x Slow', '0.25x Lambat'), shortLabel: '0.25x' },
              { value: 0.5, label: '0.5x Normal', shortLabel: '0.5x' },
              { value: 1.0, label: t('1.0x Fast', '1.0x Cepat'), shortLabel: '1.0x' },
              { value: 2.0, label: t('2.0x High', '2.0x Tinggi'), shortLabel: '2.0x' },
            ]}
            onChange={(val) => setSpeedMultiplier(val)}
            className="relative z-30 w-full md:w-[104px] [&>button]:min-h-[36px] md:[&>button]:min-h-[28px] [&>button]:px-2"
          />

          <CadDropdown
            ariaLabel={t('Engineering Unit System', 'Sistem Satuan Rekayasa')}
            prefix={t('Unit', 'Satuan')}
            menuAlign="right"
            value={unitSystem}
            options={[
              { value: 'metric', label: t('Metric (mm / MPa)', 'Metrik (mm / MPa)'), shortLabel: t('Metric', 'Metrik') },
              { value: 'imperial', label: 'Imperial (in / ksi)', shortLabel: 'Imperial' },
            ]}
            onChange={(val) => onChangeUnitSystem(val)}
            className="relative z-30 w-full md:w-[118px] [&>button]:min-h-[36px] md:[&>button]:min-h-[28px]"
          />
        </div>

        <div className="flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1.5 w-full md:w-auto md:flex-1 md:min-w-[260px]">
          <label htmlFor="cam-crank-deg" className="text-caption text-[#A1A1AA] shrink-0">
            {t('Phase', 'Fase')}
          </label>
          <button
            type="button"
            aria-label={t('Step crank -2 degCA', 'Putar kruk -2 degCA')}
            onClick={() =>
              onChangeManualCrankDeg(((Math.round(manualCrankDeg) - 2) % 720 + 720) % 720)
            }
            className="min-h-[36px] md:min-h-[28px] px-1.5 text-2xs font-mono-num rounded-[2px] border border-[#292929] bg-[#141414] text-[#CBD5E1] hover:border-[#FF9B45] hover:text-[#FF9B45] shrink-0"
          >
            -2
          </button>
          <SafeRangeSlider
            id="cam-crank-deg"
            min={0}
            max={720}
            step={2}
            value={manualCrankDeg}
            onChange={(val) => onChangeManualCrankDeg(val)}
            className="flex-1 min-w-[48px] h-1.5 bg-[#292929] accent-[#FF9B45] rounded-[1px]"
          />
          <button
            type="button"
            aria-label={t('Step crank +2 degCA', 'Putar kruk +2 degCA')}
            onClick={() =>
              onChangeManualCrankDeg(((Math.round(manualCrankDeg) + 2) % 720 + 720) % 720)
            }
            className="min-h-[36px] md:min-h-[28px] px-1.5 text-2xs font-mono-num rounded-[2px] border border-[#292929] bg-[#141414] text-[#CBD5E1] hover:border-[#FF9B45] hover:text-[#FF9B45] shrink-0"
          >
            +2
          </button>
          <span className="font-mono-num text-caption text-[#FF9B45] shrink-0 whitespace-nowrap text-right">
            {manualCrankDeg}CA / {(manualCrankDeg * 0.5).toFixed(0)}Cam
          </span>
        </div>

        <div className="grid grid-cols-4 md:flex items-center gap-1 w-full md:w-auto shrink-0">
          {[
            { label: 'Overlap 0', deg: 0 },
            { label: 'Peak In', deg: Math.round(peakInDegCA) },
            { label: 'BDC 180', deg: 180 },
            { label: 'Fire TDC', deg: 360 },
          ].map((snap) => (
            <button
              key={snap.label}
              type="button"
              onClick={() => onChangeManualCrankDeg(snap.deg)}
              className="w-full md:w-auto min-h-[36px] md:min-h-[28px] px-1.5 sm:px-2 text-2xs font-mono-num rounded-[2px] border border-[#292929] bg-[#141414] text-[#CBD5E1] hover:border-[#FF9B45] hover:text-[#FF9B45] inline-flex items-center justify-center text-center whitespace-nowrap"
            >
              {snap.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2.5 py-1.5 w-full md:w-auto shrink-0">
          <label htmlFor="cam-explode-slider" className="text-caption text-[#A1A1AA] shrink-0">
            {t('Explode', 'Bongkar')}
          </label>
          <SafeRangeSlider
            id="cam-explode-slider"
            min={0}
            max={100}
            step={1}
            value={explodePct}
            onChange={(val) => setAssemblyProgress(val / 100)}
            className="flex-1 md:w-20 h-1.5 bg-[#292929] accent-[#00D9FF] rounded-[1px]"
          />
          <span className="font-mono-num text-caption text-[#00D9FF] w-9 shrink-0 text-right">
            {explodePct}%
          </span>
        </div>
      </div>
    </div>
  );
}
