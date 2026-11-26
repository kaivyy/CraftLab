import React, { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { AppShell } from '@/components/navigation/AppShell';
import { AlertBanner } from '@/components/ui/CadPrimitives';
import { DashboardView } from '@/app/views/DashboardView';
import { ProjectsView } from '@/app/views/ProjectsView';
import { DesignStudioView } from '@/app/views/DesignStudioView';
import { PistonEngineStudioView } from '@/app/views/PistonEngineStudioView';
import { CamshaftStudioView } from '@/app/views/CamshaftStudioView';
import { ElectricMotorStudioView } from '@/app/views/ElectricMotorStudioView';
import { CalculatorView } from '@/app/views/CalculatorView';
import { ScientificLibraryView } from '@/app/views/ScientificLibraryView';
import { ComponentsLibraryView } from '@/app/views/ComponentsLibraryView';
import { SimulationCenterView } from '@/app/views/SimulationCenterView';
import { MaterialDatabaseView } from '@/app/views/MaterialDatabaseView';
import { DocumentationView } from '@/app/views/DocumentationView';
import { SettingsView } from '@/app/views/SettingsView';

export function App() {
  const { initialized, loading, error, activeRoute, initialize } = useAppStore();

  useEffect(() => {
    if (!initialized) {
      void initialize();
    }
  }, [initialized, initialize]);

  return (
    <AppShell>
      {loading && !initialized ? (
        <div
          role="status"
          className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-xs text-[#A1A1AA]"
        >
          <Loader2 className="w-5 h-5 text-[#00D9FF] animate-spin" aria-hidden="true" />
          <span>Loading CRAFTLAB Engineering Core and IndexedDB workspace...</span>
        </div>
      ) : error ? (
        <div className="p-4 max-w-xl mx-auto">
          <AlertBanner tone="error" title="Workspace Initialization Error" message={error} />
        </div>
      ) : (
        <>
          {activeRoute === 'dashboard' && <DashboardView />}
          {activeRoute === 'projects' && <ProjectsView />}
          {activeRoute === 'design' && <DesignStudioView />}
          {activeRoute === 'piston_studio' && <PistonEngineStudioView />}
          {activeRoute === 'camshaft_studio' && <CamshaftStudioView />}
          {activeRoute === 'motor_studio' && <ElectricMotorStudioView />}
          {activeRoute === 'calculator' && <CalculatorView />}
          {activeRoute === 'scientific_library' && <ScientificLibraryView />}
          {activeRoute === 'components' && <ComponentsLibraryView />}
          {activeRoute === 'simulation' && <SimulationCenterView />}
          {activeRoute === 'materials' && <MaterialDatabaseView />}
          {activeRoute === 'documentation' && <DocumentationView />}
          {activeRoute === 'settings' && <SettingsView />}
        </>
      )}
    </AppShell>
  );
}

export default App;
