import React, { Component, useEffect, useRef, useState } from 'react';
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
  Download,
  Maximize2,
  Minimize,
  Pause,
  Play,
  Ruler,
} from 'lucide-react';
import {
  useAppStore,
  type CameraPreset,
  type VisualizationMode,
} from '@/stores/useAppStore';
import { downloadCamshaftExport } from '@/modules/camshaft/camExport';
import type {
  CamshaftAnalysisResult,
  CamshaftAssemblySpec,
  CamshaftDesignParams,
  CamUnitSystem,
} from '@/modules/camshaft/types';
import { CadDropdown } from '@/components/ui/CadPrimitives';
import { CamshaftAssemblyModel } from '../geometry/CamshaftAssemblyModel';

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
            <p className="text-xs text-[#8A8A8A] mt-1.5">
              Camshaft kinematics, lobe geometry solver, and engineering charts remain active.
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
  { id: 'section', label: 'Section Cut' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'transparent', label: 'Transparent' },
  { id: 'xray', label: 'X-Ray' },
];

const CAMERA_VIEWS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'isometric', label: 'Iso' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

export function CamshaftViewport({
  params,
  analysis,
  assembly,
  unitSystem,
  manualCrankDeg,
  onChangeManualCrankDeg,
}: {
  params: CamshaftDesignParams;
  analysis: CamshaftAnalysisResult;
  assembly: CamshaftAssemblySpec;
  unitSystem: CamUnitSystem;
  manualCrankDeg: number;
  onChangeManualCrankDeg: (degCA: number) => void;
}) {
  const { viewport, setViewport, triggerCameraPreset, setAssemblyProgress, toggleEngine } =
    useAppStore();
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [speedMultiplier, setSpeedMultiplier] = useState(0.5);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const explodePct = Math.round(viewport.assemblyProgress * 100);

  const handleExport = async (fmt: 'stl' | 'obj' | 'glb' | 'csv' | 'dxf') => {
    setExportStatus(`Exporting ${fmt.toUpperCase()}...`);
    try {
      await downloadCamshaftExport(fmt, params, analysis, assembly, unitSystem);
      setExportStatus(`Downloaded ${fmt.toUpperCase()}`);
      setTimeout(() => setExportStatus(null), 2200);
    } catch (err) {
      setExportStatus(`Export failed: ${err instanceof Error ? err.message : 'unknown'}`);
    }
  };

  return (
    <div
      className={`${
        cssFullscreen
          ? 'fixed inset-0 z-50 h-dvh w-screen'
          : 'relative w-full h-full min-h-[340px]'
      } bg-[#F4F6F9] flex flex-col overflow-hidden`}
    >
      {/* Top Camera, Section, Dimensions & CAD Export Bar */}
      <div className="shrink-0 bg-[#0D0D0D] border-b border-[#292929] px-2 py-1.5 flex flex-wrap items-center justify-between gap-1.5 z-20">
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
            ariaLabel="Camshaft Visualization Mode"
            prefix="View"
            value={viewport.visualizationMode}
            options={VIZ_MODES.map((m) => ({ value: m.id, label: m.label }))}
            onChange={(val) => setViewport({ visualizationMode: val })}
            className="w-[128px]"
          />
          <button
            type="button"
            onClick={() => setShowDimensions(!showDimensions)}
            aria-pressed={showDimensions}
            className={`min-h-[28px] inline-flex items-center gap-1 px-2 text-[11px] rounded-[2px] border ${
              showDimensions
                ? 'border-[#28C78A]/60 bg-[#28C78A]/15 text-[#28C78A]'
                : 'border-[#292929] bg-[#111111] text-[#8A8A8A]'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dims</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(['stl', 'obj', 'glb', 'dxf', 'csv'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => void handleExport(fmt)}
              className="min-h-[28px] inline-flex items-center gap-1 px-2 text-[11px] font-mono-num rounded-[2px] border border-[#292929] bg-[#141414] text-[#D4D4D4] hover:border-[#00D9FF] hover:text-[#00D9FF]"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              <span>{fmt.toUpperCase()}</span>
            </button>
          ))}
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

      {/* Three.js Canvas */}
      <div className="relative flex-1 min-h-[260px]">
        <CamWebGLErrorBoundary>
          <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, localClippingEnabled: true }}>
            <color attach="background" args={['#F4F6F9']} />
            {viewport.cameraProjection === 'perspective' ? (
              <PerspectiveCamera makeDefault position={[-1.75, 1.05, 1.85]} fov={38} near={0.05} far={50} />
            ) : (
              <OrthographicCamera makeDefault position={[-1.75, 1.05, 1.85]} zoom={230} near={-20} far={50} />
            )}
            <ambientLight intensity={0.48} />
            <directionalLight position={[4, 6, 4]} intensity={1.75} castShadow />
            <directionalLight position={[-4, 4, -3]} intensity={0.85} color="#BAE6FD" />
            <hemisphereLight args={['#FFFFFF', '#CBD5E1', 0.55]} />
            <Environment resolution={256} frames={1}>
              <Lightformer form="rect" intensity={2.2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[8, 8, 1]} color="#FFFFFF" />
              <Lightformer form="rect" intensity={1.4} position={[5, 2, 3]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 3, 1]} color="#FFF7ED" />
              <Lightformer form="rect" intensity={1.2} position={[-5, 2, -2]} rotation={[0, Math.PI / 2, 0]} scale={[6, 3, 1]} color="#E0F2FE" />
            </Environment>
            <ContactShadows frames={1} resolution={256} position={[0, -0.58, 0]} opacity={0.35} scale={4.2} blur={2} />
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
              onLiveCrankDegChange={onChangeManualCrankDeg}
            />
            <CameraRig
              preset={viewport.cameraPreset}
              nonce={viewport.cameraRequestNonce}
              projection={viewport.cameraProjection}
            />
          </Canvas>
        </CamWebGLErrorBoundary>

        <div className="pointer-events-none absolute top-2 left-2 bg-[#111111]/92 border border-[#292929] px-2 py-1 rounded-[2px] text-[10px] font-mono-num text-[#D4D4D4] z-10">
          <strong className="text-[#00D9FF]">CAM CAD:</strong> {assembly.totalCamshaftCount}x Shaft | {assembly.totalLobeCount} Conjugate Lobes | {params.motionLaw.toUpperCase()} + {params.followerType.toUpperCase()}
        </div>

        {exportStatus && (
          <div className="absolute top-2 right-2 bg-[#111111]/95 border border-[#28C78A]/70 px-2.5 py-1 rounded-[2px] text-[11px] font-mono-num text-[#28C78A] z-10">
            {exportStatus}
          </div>
        )}
      </div>

      {/* Bottom Synchronization, Crank Angle Scrubber, Speed & Explode Control Dock */}
      <div className="shrink-0 bg-[#111111] border-t border-[#292929] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs z-20">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleEngine}
            aria-pressed={viewport.engineRunning}
            className={`min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border font-medium ${
              viewport.engineRunning
                ? 'bg-[#FF9B45] text-[#080808] border-[#FF9B45] font-semibold'
                : 'bg-[#171717] text-[#F5F5F5] border-[#292929] hover:border-[#00D9FF]'
            }`}
          >
            {viewport.engineRunning ? (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 text-[#00D9FF]" aria-hidden="true" />
            )}
            <span>{viewport.engineRunning ? 'Pause Cam' : 'Animate 2:1'}</span>
          </button>

          <CadDropdown
            ariaLabel="Animation Speed Multiplier"
            prefix="Speed"
            value={speedMultiplier}
            options={[
              { value: 0.1, label: '0.1x Inspection' },
              { value: 0.25, label: '0.25x Slow' },
              { value: 0.5, label: '0.5x Normal' },
              { value: 1.0, label: '1.0x Fast' },
              { value: 2.0, label: '2.0x High' },
            ]}
            onChange={(val) => setSpeedMultiplier(val)}
            className="w-[125px]"
          />

          <div className="flex items-center gap-1.5 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1">
            <label htmlFor="cam-crank-deg" className="text-[11px] text-[#8A8A8A]">
              Phase
            </label>
            <input
              id="cam-crank-deg"
              type="range"
              min={0}
              max={720}
              step={2}
              value={manualCrankDeg}
              onChange={(e) => onChangeManualCrankDeg(Number(e.target.value))}
              className="w-24 h-1.5 bg-[#292929] accent-[#FF9B45]"
            />
            <span className="font-mono-num text-[11px] text-[#FF9B45] w-28 text-right">
              {manualCrankDeg}CA / {(manualCrankDeg * 0.5).toFixed(0)}Cam
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#0D0D0D] border border-[#292929] rounded-[2px] px-2 py-1">
          <label htmlFor="cam-explode-slider" className="text-[11px] text-[#8A8A8A]">
            Explode
          </label>
          <input
            id="cam-explode-slider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={explodePct}
            onChange={(e) => setAssemblyProgress(Number(e.target.value) / 100)}
            className="w-24 h-1.5 bg-[#292929] accent-[#00D9FF]"
          />
          <span className="font-mono-num text-[11px] text-[#00D9FF] w-8 text-right">
            {explodePct}%
          </span>
        </div>
      </div>
    </div>
  );
}
