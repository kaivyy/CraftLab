import React, { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Box,
  Camera,
  ChevronDown,
  Eye,
  Flame,
  Grid3X3,
  Layers,
  Maximize2,
  Minimize,
  MoreHorizontal,
  Pause,
  RotateCcw,
  Sliders,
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
import { ViewportIconMenu, ViewportIconToggle } from '@/components/ui/ViewportOverlayControls';
import { attachWebGLContextRecovery, usePageVisibility } from '@/hooks/usePageVisibility';
import { useLanguage } from '@/core/i18n';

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
            <p className="text-xs text-[#A1A1AA] mt-1.5">
              Three.js WebGL context could not initialize in this environment. Reciprocating ICE
              kinematics and thermodynamics solvers remain active.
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

export function PistonEngineViewport({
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
    pistonEngineParams,
    linkedCamToPiston,
    setLinkedCamToPiston,
    syncCamshaftFromPistonEngine,
    setRoute,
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
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsTriggerRef = useRef<HTMLButtonElement>(null);
  const actionsPopoverRef = useRef<HTMLDivElement>(null);
  const [actionsMenuPos, setActionsMenuPos] = useState<{ top: number; right: number } | null>(null);

  const updateActionsMenuPos = useCallback(() => {
    if (typeof window === 'undefined' || !actionsTriggerRef.current) return;
    const rect = actionsTriggerRef.current.getBoundingClientRect();
    setActionsMenuPos({
      top: Math.round(rect.bottom + 4),
      right: Math.max(8, Math.round(window.innerWidth - rect.right)),
    });
  }, []);

  useLayoutEffect(() => {
    if (!actionsMenuOpen) {
      setActionsMenuPos(null);
      return;
    }
    updateActionsMenuPos();
  }, [actionsMenuOpen, updateActionsMenuPos]);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (actionsTriggerRef.current?.contains(target) || actionsPopoverRef.current?.contains(target)) {
        return;
      }
      setActionsMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsMenuOpen(false);
    };
    const onViewportChange = () => updateActionsMenuPos();
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [actionsMenuOpen, updateActionsMenuPos]);

  useEffect(() => {
    if (!cssFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCssFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cssFullscreen]);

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
  const webglCleanupRef = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      webglCleanupRef.current?.();
      webglCleanupRef.current = null;
    },
    []
  );

  const coverModes: Array<{ id: EngineCoverMode; label: string; shortLabel: string }> = [
    { id: 'full_cover', label: t('Full Assembly', 'Rakitan Penuh'), shortLabel: t('Full', 'Penuh') },
    { id: 'ghost_cover', label: t('Ghost Block', 'Blok Transparan'), shortLabel: 'Ghost' },
    { id: 'half_cutaway', label: t('Half Cutaway', 'Cutaway Setengah'), shortLabel: 'Cutaway' },
    { id: 'no_cover', label: t('Internal Only', 'Internal Saja'), shortLabel: 'Internal' },
  ];

  const resetView = () => {
    setAssemblyProgress(0);
    setViewport({
      visualizationMode: 'solid',
      engineRunning: false,
      engineThrottlePct: 50,
      engineCoverMode: showingRealCad ? 'full_cover' : 'no_cover',
      selectedPartId: null,
    });
    triggerCameraPreset('isometric');
  };

  return (
    <div
      ref={containerRef}
      className={`${
        cssFullscreen
          ? 'fixed inset-0 z-50 h-dvh w-screen overflow-hidden'
          : 'relative w-full'
      } bg-[#F4F6F9] flex flex-col`}
    >
      {/* Slim Single-Row Studio Action Bar (Engine Preset | View Mode | Settings | Camshaft Link) */}
      <div
        ref={actionBarRef}
        className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1 flex items-center justify-between gap-1.5 z-30"
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="min-w-0 flex-1 sm:flex-initial">
            <CadDropdown
              ariaLabel={t('Piston Engine Architecture Selector', 'Pemilih Arsitektur Mesin Piston')}
              prefix={t('Engine', 'Mesin')}
              hidePrefixBelowSm
              searchable
              searchPlaceholder={t(
                'Search engine (2JZ, I4, V8, V12, Boxer...)',
                'Cari mesin (2JZ, I4, V8, V12, Boxer...)'
              )}
              categories={[
                { id: 'all', label: t('All', 'Semua') },
                { id: 'inline', label: t('Single / Inline', 'Tunggal / Segaris') },
                { id: 'v_angle', label: t('V-Engine', 'Mesin V') },
                { id: 'specialty', label: t('Boxer / Radial', 'Boxer / Radial') },
              ]}
              value={pistonEngineParams.presetId}
              options={PISTON_ENGINE_PRESETS.map((p) => {
                const hasRealCad = Boolean(PISTON_REAL_CAD_ASSETS[p.id]);
                const category =
                  p.params.layout === 'single' || p.params.layout === 'inline'
                    ? 'inline'
                    : p.params.layout === 'v_angle'
                      ? 'v_angle'
                      : 'specialty';
                return {
                  value: p.id,
                  label: p.label,
                  shortLabel: p.shortLabel,
                  badge: hasRealCad ? '3D' : 'Kin',
                  category,
                  keywords: [
                    p.shortLabel,
                    p.reference,
                    p.params.layout,
                    hasRealCad ? 'glb 3d cad' : 'kinematics',
                  ],
                };
              })}
              onChange={(val) => {
                const found = PISTON_ENGINE_PRESETS.find((p) => p.id === val);
                if (!found) return;
                const hasRealCad = Boolean(PISTON_REAL_CAD_ASSETS[found.id]);
                const keepRealCad = viewport.pistonViewMode === 'real_cad' && hasRealCad;
                applyPistonPreset(found.params);
                setViewport({
                  selectedPartId: null,
                  pistonViewMode: keepRealCad ? 'real_cad' : 'cutaway_kinematics',
                  engineCoverMode: keepRealCad ? 'full_cover' : 'no_cover',
                });
              }}
              className="w-full sm:w-[215px] xl:w-[240px] [&>button]:min-h-[30px] md:[&>button]:min-h-[28px] [&>button]:px-2"
            />
          </div>

          <div
            className="inline-flex rounded-[2px] border border-[#292929] overflow-hidden shrink-0"
            role="group"
            aria-label={t('Piston 3D View Mode', 'Mode Tampilan 3D Piston')}
          >
            <button
              type="button"
              aria-label={t('Live Kinematics', 'Kinematika Langsung')}
              aria-pressed={!showingRealCad}
              onClick={() =>
                setViewport({ pistonViewMode: 'cutaway_kinematics', selectedPartId: null })
              }
              className={`min-h-[30px] md:min-h-[28px] px-1.5 sm:px-2 text-2xs sm:text-caption font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center cursor-pointer ${
                !showingRealCad
                  ? 'bg-[#FF9B45] text-[#080808] font-semibold'
                  : 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5]'
              }`}
            >
              <span className="sm:hidden">{t('Kin', 'Kin')}</span>
              <span className="hidden sm:inline">{t('Live Kinematics', 'Kinematika Langsung')}</span>
            </button>
            <button
              type="button"
              disabled={!realCadAsset}
              aria-label={t('Real 3D CAD', 'CAD 3D Nyata')}
              aria-pressed={showingRealCad}
              onClick={() =>
                setViewport({
                  pistonViewMode: 'real_cad',
                  engineCoverMode: 'full_cover',
                  selectedPartId: null,
                })
              }
              className={`min-h-[30px] md:min-h-[28px] px-1.5 sm:px-2 text-2xs sm:text-caption font-medium transition-colors whitespace-nowrap inline-flex items-center justify-center ${
                showingRealCad
                  ? 'bg-[#28C78A] text-[#080808] font-semibold cursor-pointer'
                  : realCadAsset
                    ? 'bg-[#111111] text-[#D4D4D4] hover:text-[#F5F5F5] cursor-pointer'
                    : 'bg-[#0D0D0D] text-[#555555] cursor-not-allowed'
              }`}
              title={
                realCadAsset
                  ? t(
                      `Extracted real CAD GLB (${realCadAsset.source})`,
                      `Model CAD GLB nyata terekstrak (${realCadAsset.source})`
                    )
                  : t(
                      'This preset uses Live Cutaway Kinematics mode (adjust bore/stroke dynamically)',
                      'Preset ini menggunakan mode Live Cutaway Kinematics (ubah bore/stroke secara langsung)'
                    )
              }
            >
              <span className="sm:hidden">3D CAD</span>
              <span className="hidden sm:inline">{t('Real 3D CAD', 'CAD 3D Nyata')}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleMobileSettings && (
            <button
              type="button"
              data-testid="piston-mobile-settings-trigger"
              onClick={() => {
                if (!mobileSettingsOpen && typeof window !== 'undefined' && window.scrollY > 0) {
                  window.scrollTo({ top: 0 });
                }
                onToggleMobileSettings();
              }}
              aria-expanded={mobileSettingsOpen}
              aria-controls="piston-mobile-settings-panel"
              aria-label={t('Piston Settings', 'Setting Mesin')}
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

          {/* Desktop Camshaft Link Controls */}
          <div className="hidden md:flex items-center gap-1 shrink-0">
            {linkedCamToPiston && (
              <>
                <span className="hidden xl:inline-flex items-center px-1.5 py-0.5 text-2xs font-mono-num rounded-[2px] border border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A] whitespace-nowrap">
                  {t('Linked to Camshaft Studio', 'Terhubung ke Studio Camshaft')}
                </span>
                <button
                  type="button"
                  onClick={() => setLinkedCamToPiston(false)}
                  className="min-h-[28px] cursor-pointer px-2 py-0.5 text-caption font-sans rounded-[2px] border border-[#292929] bg-[#141414] text-[#CBD5E1] hover:border-[#F2B84B]/60 hover:text-[#F2B84B] whitespace-nowrap transition-colors"
                >
                  {t('Unlink Cam', 'Putus Tautan')}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (!linkedCamToPiston) {
                  syncCamshaftFromPistonEngine();
                }
                setRoute('camshaft_studio');
              }}
              title={
                linkedCamToPiston
                  ? t('Back to Camshaft Studio', 'Kembali ke Studio Camshaft')
                  : t('Open Camshaft Designer Studio', 'Buka Studio Desainer Camshaft')
              }
              className="min-h-[28px] cursor-pointer inline-flex items-center justify-center px-2.5 py-0.5 text-caption font-medium rounded-[2px] border border-[#00D9FF]/60 bg-[#00D9FF]/12 text-[#00D9FF] hover:bg-[#00D9FF]/22 whitespace-nowrap transition-colors"
            >
              {linkedCamToPiston
                ? t('Back to Camshaft Studio', 'Kembali ke Camshaft')
                : 'Camshaft Designer'}
            </button>
          </div>

          {/* Mobile Camshaft Studio / Link Menu */}
          <div className="relative md:hidden shrink-0">
            <button
              ref={actionsTriggerRef}
              type="button"
              data-testid="piston-actions-menu-trigger"
              aria-haspopup="menu"
              aria-expanded={actionsMenuOpen}
              aria-label={t('Piston Studio Actions', 'Menu Aksi Studio Piston')}
              onClick={() => setActionsMenuOpen((v) => !v)}
              className={`min-h-[30px] inline-flex items-center gap-0.5 px-1.5 text-2xs font-medium rounded-[2px] border transition-colors whitespace-nowrap ${
                actionsMenuOpen || linkedCamToPiston
                  ? 'border-[#00D9FF]/60 bg-[#171717] text-[#00D9FF]'
                  : 'border-[#292929] bg-[#141414] text-[#E5E7EB] hover:border-[#00D9FF]/60'
              }`}
            >
              <MoreHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <ChevronDown
                className={`w-3 h-3 shrink-0 transition-transform ${
                  actionsMenuOpen ? 'rotate-180 text-[#00D9FF]' : 'text-[#A1A1AA]'
                }`}
                aria-hidden="true"
              />
            </button>
            {actionsMenuOpen &&
              actionsMenuPos &&
              (typeof document !== 'undefined'
                ? createPortal(
                    <div
                      ref={actionsPopoverRef}
                      role="menu"
                      aria-label={t('Piston Studio Actions', 'Menu Aksi Studio Piston')}
                      style={{
                        position: 'fixed',
                        top: actionsMenuPos.top,
                        right: actionsMenuPos.right,
                      }}
                      className="w-56 bg-[#111111] border border-[#00D9FF]/50 rounded-[3px] shadow-2xl py-1 z-[90]"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          if (!linkedCamToPiston) {
                            syncCamshaftFromPistonEngine();
                          }
                          setRoute('camshaft_studio');
                        }}
                        className="w-full min-h-[38px] px-3 py-1.5 flex items-center gap-2 text-left text-xs font-medium text-[#00D9FF] hover:bg-[#171717] transition-colors"
                      >
                        <span>
                          {linkedCamToPiston
                            ? t('Back to Camshaft Studio', 'Kembali ke Studio Camshaft')
                            : 'Camshaft Designer'}
                        </span>
                      </button>
                      {linkedCamToPiston && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActionsMenuOpen(false);
                            setLinkedCamToPiston(false);
                          }}
                          className="w-full min-h-[38px] px-3 py-1.5 flex items-center gap-2 text-left text-xs text-[#F2B84B] hover:bg-[#171717] transition-colors"
                        >
                          <span>{t('Unlink Cam', 'Putus Tautan')}</span>
                        </button>
                      )}
                    </div>,
                    document.body
                  )
                : null)}
          </div>
        </div>
      </div>

      {/* 3D Canvas with Google-Maps-Style Bare Floating Controls */}
      <div
        data-testid="piston-canvas-stage"
        className={
          cssFullscreen
            ? 'relative flex-1 min-h-0 overflow-hidden'
            : 'relative w-full h-[350px] sm:h-[390px] lg:h-[clamp(330px,53dvh,570px)] overflow-hidden'
        }
      >
        {/* Top-Right Bare Overlay Controls: Camera, Mode, Cover Cutaway, Parts, Fullscreen */}
        <div className="absolute top-2 right-2 z-20 flex flex-col items-center gap-0.5">
          <ViewportIconMenu
            ariaLabel={t('Piston Camera Angle', 'Sudut Kamera Piston')}
            headerLabel={t('Camera Angle', 'Sudut Kamera')}
            icon={<Camera className="w-4 h-4" aria-hidden="true" />}
            value={viewport.cameraPreset === 'reset' ? 'isometric' : viewport.cameraPreset}
            options={CAMERA_VIEWS.map((v) => ({ value: v.id, label: v.label }))}
            onChange={(val) => triggerCameraPreset(val)}
            popupWidth={168}
          />
          <ViewportIconMenu
            ariaLabel={t('Piston Visualization Mode', 'Mode Visualisasi Piston')}
            headerLabel={t('Display Mode', 'Mode Tampilan')}
            icon={<Layers className="w-4 h-4" aria-hidden="true" />}
            active={viewport.visualizationMode !== 'solid'}
            value={viewport.visualizationMode}
            options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
            onChange={(val) => setViewport({ visualizationMode: val })}
            popupWidth={180}
          />
          <ViewportIconMenu
            ariaLabel={t('Piston Cover Cutaway Mode', 'Mode Cutaway Penutup Piston')}
            headerLabel={t('Housing View', 'Mode Penutup')}
            icon={<Eye className="w-4 h-4" aria-hidden="true" />}
            active={viewport.engineCoverMode !== (showingRealCad ? 'full_cover' : 'no_cover')}
            value={viewport.engineCoverMode}
            options={coverModes.map((cm) => ({ value: cm.id, label: cm.label }))}
            onChange={(val) => setViewport({ engineCoverMode: val })}
            popupWidth={196}
          />
          {!showingRealCad && (
            <ViewportIconMenu
              ariaLabel={t('Select Engine Part', 'Pilih Komponen Mesin')}
              headerLabel={t('Engine Parts', 'Komponen Mesin')}
              searchable
              searchPlaceholder={t('Search parts...', 'Cari komponen...')}
              icon={<Box className="w-4 h-4" aria-hidden="true" />}
              active={Boolean(viewport.selectedPartId)}
              value={viewport.selectedPartId ?? ''}
              options={[
                {
                  value: '',
                  label: t('All Parts (Full)', 'Semua Komponen (Penuh)'),
                },
                ...Object.values(PISTON_ENGINE_PARTS).map((pt) => ({
                  value: pt.id,
                  label: pt.label,
                })),
              ]}
              onChange={(val) => setViewport({ selectedPartId: val || null })}
              popupWidth={236}
            />
          )}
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

        {/* Bottom-Right Bare Inspection Toggles: FX, Grid, Labels, Reset */}
        <div className="absolute bottom-2 right-2 z-20 flex items-center gap-0.5">
          <ViewportIconToggle
            ariaLabel={t(
              'Toggle Combustion & Airflow FX',
              'Aktif/Nonaktifkan Efek Pembakaran & Aliran Udara'
            )}
            title={t(
              'Toggle 3D Combustion Flame, Spark Ignition, Intake Air & Exhaust Plume FX',
              'Aktif/Nonaktifkan Api Pembakaran 3D, Busi, Aliran Masuk & Asap Knalpot'
            )}
            active={showCombustionFx}
            activeTone="amber"
            onClick={() => setShowCombustionFx(!showCombustionFx)}
            icon={<Sparkles className="w-4 h-4" aria-hidden="true" />}
          />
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
            ariaLabel="Reset 3D"
            title={t('Reset 3D camera, cover & throttle', 'Reset kamera 3D, penutup & gas')}
            onClick={resetView}
            icon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
          />
        </div>

        <PistonWebGLErrorBoundary>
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
              <strong className="text-[#FF9B45]">KINEMATICS:</strong> Parametric {pistonEngineParams.cylinderCount}-Cyl{' '}
              {pistonEngineParams.layout.toUpperCase()} Slider-Crank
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

      {/* Bottom Engine Test-Bench Control Dock */}
      <div className="shrink-0 bg-[#111111] border-t border-[#292929] px-2.5 sm:px-3 py-2 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 text-xs z-20">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={toggleEngine}
            aria-pressed={viewport.engineRunning}
            className={`shrink-0 min-h-[36px] sm:min-h-[34px] cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] border font-medium whitespace-nowrap ${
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
            <span>{viewport.engineRunning ? t('Stop Engine', 'Hentikan Mesin') : t('Start Engine', 'Nyalakan Mesin')}</span>
          </button>

          <div className="flex-1 sm:flex-initial min-w-0 flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1 min-h-[36px] sm:min-h-[34px]">
            <label htmlFor="ice-throttle-slider" className="text-caption text-[#A1A1AA] shrink-0">
              {t('Throttle', 'Gas')}
            </label>
            <SafeRangeSlider
              id="ice-throttle-slider"
              min={0}
              max={100}
              step={5}
              value={viewport.engineThrottlePct}
              onChange={(val) => setViewport({ engineThrottlePct: val })}
              className="flex-1 sm:flex-none sm:w-24 min-w-[60px] h-1.5 bg-[#292929] accent-[#FF9B45]"
            />
            <span className="font-mono-num text-caption text-[#FF9B45] w-8 text-right shrink-0">
              {viewport.engineThrottlePct}%
            </span>
          </div>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-2 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2.5 py-1 min-h-[36px] sm:min-h-[34px]">
          <label htmlFor="ice-explode-slider" className="text-caption text-[#A1A1AA] shrink-0">
            {t('Explode Assembly', 'Bongkar Rakitan')}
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
