import type { AircraftDesignState } from '@/types/aircraft';
import type { EngineeringMaterial } from '@/types/material';
import type { ExternalSolverAdapterSpec, SimulationCategory, SimulationResult } from '@/types/simulation';
import { executeSimulationSync } from './simulation.worker';

export const EXTERNAL_SOLVER_ADAPTERS: ExternalSolverAdapterSpec[] = [
  {
    id: 'openfoam_cfd',
    name: 'OpenFOAM CFD Adapter',
    domain: 'Computational Fluid Dynamics',
    status: 'not_connected',
    supportedFormats: ['STL', 'OBJ', 'OpenFOAM case dict'],
    description:
      'Integration interface for external OpenFOAM aerodynamic meshing and steady/transient RANS airflow solvers. Not executed locally in browser.',
    endpointConfigHint: 'Configure local or cloud OpenFOAM solver gateway URL in future backend adapter.',
  },
  {
    id: 'calculix_fea',
    name: 'CalculiX FEA Adapter',
    domain: 'Finite Element Structural Analysis',
    status: 'not_connected',
    supportedFormats: ['INP', 'STEP', 'FRD'],
    description:
      'Integration interface for external 3D solid/shell finite element stress, modal, and buckling solvers. Distinct from analytical beam approximations.',
    endpointConfigHint: 'Connect CalculiX/ccx job runner service via repository adapter.',
  },
  {
    id: 'python_scipy',
    name: 'External Python Scientific Service',
    domain: 'Multi-Disciplinary Numerical Optimization',
    status: 'not_connected',
    supportedFormats: ['JSON', 'NumPy/SciPy payload'],
    description:
      'Adapter specification for offloading coupled aero-structural optimization or custom validated Python solvers.',
    endpointConfigHint: 'REST/WebSocket scientific microservice contract.',
  },
];

let workerInstance: Worker | null = null;

function getSimulationWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  try {
    if (!workerInstance) {
      workerInstance = new Worker(new URL('./simulation.worker.ts', import.meta.url), {
        type: 'module',
      });
    }
    return workerInstance;
  } catch {
    return null;
  }
}

export function runSimulationAsync(
  category: SimulationCategory,
  aircraft: AircraftDesignState,
  material: EngineeringMaterial
): Promise<SimulationResult> {
  const worker = getSimulationWorker();
  if (!worker) {
    return Promise.resolve(executeSimulationSync(category, aircraft, material));
  }

  return new Promise((resolve, reject) => {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanup = () => {
      window.clearTimeout(timeout);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };

    const timeout = window.setTimeout(() => {
      cleanup();
      worker.terminate();
      if (workerInstance === worker) workerInstance = null;
      resolve(executeSimulationSync(category, aircraft, material));
    }, 8000);

    const onError = (event: ErrorEvent) => {
      cleanup();
      worker.terminate();
      if (workerInstance === worker) workerInstance = null;
      reject(new Error(event.message || 'Simulation worker encountered an execution error.'));
    };

    const onMessage = (event: MessageEvent<{ requestId: string; ok: boolean; result?: SimulationResult; error?: string }>) => {
      if (event.data.requestId !== requestId) return;
      cleanup();
      if (event.data.ok && event.data.result) {
        resolve(event.data.result);
      } else {
        reject(new Error(event.data.error ?? 'Simulation worker failed.'));
      }
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ requestId, category, aircraft, material });
  });
}
