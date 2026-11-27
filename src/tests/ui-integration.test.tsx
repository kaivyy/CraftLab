import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '@/App';
import { Panel } from '@/components/ui/CadPrimitives';
import { useAppStore } from '@/stores/useAppStore';

describe('CRAFTLAB UI Integration', () => {
  beforeEach(() => {
    useAppStore.getState().setRoute('dashboard');
    useAppStore.getState().setMobileSidebarOpen(false);
    useAppStore.getState().setMobileToolsOpen(false);
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    document.documentElement.style.fontSize = '';
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.textScale;
    useAppStore.getState().setRoute('dashboard');
    useAppStore.getState().setMobileSidebarOpen(false);
    useAppStore.getState().resetPreferences();
  });

  it('initializes workspace with baseline example project and navigates across engineering sections', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Engineering Workspace')).toBeInTheDocument();
    });
    expect(document.documentElement.dataset.theme).toBe('soft_dark');
    expect(screen.getAllByTestId('craftlab-brand-favicon')[0]).toHaveAttribute('viewBox', '0 0 32 32');

    // Navigate to Engineering Calculator
    await user.click(screen.getByRole('button', { name: 'Engineering Calculator' }));
    expect(screen.getByText('Global Engineering Calculator')).toBeInTheDocument();

    // Navigate to Material Database
    await user.click(screen.getByRole('button', { name: 'Material Database' }));
    expect(screen.getByText('Engineering Material Database')).toBeInTheDocument();
    expect(screen.getAllByText('Aluminum 6061-T6').length).toBeGreaterThanOrEqual(1);

    // Navigate to Projects Registry
    await user.click(screen.getAllByRole('button', { name: 'Projects' })[0]);
    expect(screen.getByText('Projects Registry')).toBeInTheDocument();
  });

  it('opens ChatGPT/Claude-style mobile slide-over sidebar with full module parity, supports Ctrl+B on desktop, and updates readability settings', async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Engineering Workspace')).toBeInTheDocument();
    });
    expect(document.documentElement.dataset.theme).toBe('soft_dark');
    expect(screen.getAllByTestId('craftlab-brand-favicon')[0]).toHaveAttribute('viewBox', '0 0 32 32');

    // Mobile drawer toggle exposes all studios & engineering modules
    await user.click(screen.getByRole('button', { name: 'Toggle navigation sidebar' }));
    const drawer = screen.getByRole('dialog', { name: 'Mobile Navigation Sidebar' });
    expect(drawer).toBeInTheDocument();
    for (const label of [
      'Design Studio',
      'Piston Engines',
      'Camshaft Designer',
      'Electric Motors',
      'Engineering Calculator',
      'Material Database',
      'Settings',
    ]) {
      expect(within(drawer).getByRole('button', { name: label })).toBeInTheDocument();
    }

    // Filter inside mobile drawer and navigate to Camshaft Designer
    const mobileFilter = within(drawer).getByLabelText('Filter mobile navigation modules');
    await user.type(mobileFilter, 'Camshaft');
    await user.click(within(drawer).getByRole('button', { name: 'Camshaft Designer' }));
    expect(screen.queryByRole('dialog', { name: 'Mobile Navigation Sidebar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sync to Piston ICE' })).toBeInTheDocument();

    // Ctrl+B toggles desktop sidebar collapse cleanly when width >= 768
    Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
    expect(useAppStore.getState().preferences.sidebarCollapsed).toBe(false);
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(useAppStore.getState().preferences.sidebarCollapsed).toBe(true);
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(useAppStore.getState().preferences.sidebarCollapsed).toBe(false);

    // Settings view updates text scale, eye-comfort theme, and inspector width
    await user.click(screen.getByRole('button', { name: 'Workspace Preferences' }));
    expect(screen.getByRole('heading', { name: 'Platform Settings' })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('soft_dark');
    await user.click(screen.getByRole('button', { name: 'Dark CAD' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(screen.getByRole('button', { name: 'Soft Dark (Low Glare)' }));
    expect(document.documentElement.dataset.theme).toBe('soft_dark');
    await user.click(screen.getByRole('button', { name: 'Light Mode' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    await user.click(screen.getByRole('button', { name: 'Switch color theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(screen.getByRole('button', { name: 'Comfortable 107%' }));
    expect(document.documentElement.style.fontSize).toBe('107%');
    expect(document.documentElement.dataset.textScale).toBe('comfortable');
    await user.click(screen.getByRole('button', { name: 'Large 114%' }));
    expect(document.documentElement.style.fontSize).toBe('114%');
    expect(document.documentElement.dataset.textScale).toBe('large');
    await user.click(screen.getByRole('button', { name: 'Wide (420-440 px)' }));
    expect(useAppStore.getState().preferences.inspectorWidth).toBe('wide');
  });

  it('toggles collapsible Panel header cleanly with aria-expanded', async () => {
    const user = userEvent.setup();
    render(
      <Panel title="Sample Collapsible Section" collapsible>
        <div>Panel Inner Content</div>
      </Panel>
    );

    const toggleBtn = screen.getByRole('button', { name: 'Collapse Sample Collapsible Section' });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Panel Inner Content')).toBeInTheDocument();

    await user.click(toggleBtn);
    expect(screen.getByRole('button', { name: 'Expand Sample Collapsible Section' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(screen.queryByText('Panel Inner Content')).toBeNull();
  });

  it('separates Home Launchpad from Projects My Projects and 3D Templates tabs', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Engineering Workspace')).toBeInTheDocument();
    });
    expect(document.documentElement.dataset.theme).toBe('soft_dark');
    expect(screen.getAllByTestId('craftlab-brand-favicon')[0]).toHaveAttribute('viewBox', '0 0 32 32');

    // Home acts as launchpad & session summary without duplicating 3D Examples gallery or old matrix
    expect(screen.getByText('Active Workspace')).toBeInTheDocument();
    expect(screen.getByText('3D Engineering Studios')).toBeInTheDocument();
    expect(screen.getByText('Recent Projects')).toBeInTheDocument();
    for (const studioBtn of [
      'Open Design Studio',
      'Open Piston Studio',
      'Open Camshaft Studio',
      'Open Motor Studio',
    ]) {
      expect(screen.getByRole('button', { name: studioBtn })).toBeInTheDocument();
    }
    expect(screen.queryByText('Ready-to-Open Scientific 3D Examples')).toBeNull();
    expect(screen.queryByText('Modular Engineering Core Categories')).toBeNull();

    // Browse 3D Templates jumps directly to Projects Registry -> 3D Templates & Examples tab
    await user.click(screen.getByRole('button', { name: 'Browse 3D Templates' }));
    expect(screen.getByRole('heading', { name: 'Projects Registry' })).toBeInTheDocument();
    const templatesTab = screen.getByRole('tab', { name: /3D Templates & Examples/i });
    const myProjectsTab = screen.getByRole('tab', { name: /My Projects/i });
    expect(templatesTab).toHaveAttribute('aria-selected', 'true');
    expect(myProjectsTab).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('Ready-to-Open Scientific 3D Examples')).toBeInTheDocument();

    // Switching back to My Projects shows repository filter bar and hides template gallery
    await user.click(myProjectsTab);
    expect(myProjectsTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Search projects')).toBeInTheDocument();
    expect(screen.queryByText('Ready-to-Open Scientific 3D Examples')).toBeNull();
  });

  it('persists electric motor and jet propulsion studio parameters per IndexedDB project', async () => {
    await useAppStore.getState().initialize();

    const motorProjA = await useAppStore
      .getState()
      .createProject('Hub Build 72V', 'electrical_system', 'High voltage hub');
    useAppStore.getState().updateElectricMotorParam('busVoltageV', 72);
    expect(
      useAppStore.getState().projects.find((p) => p.id === motorProjA.id)?.electricMotorData?.busVoltageV
    ).toBe(72);

    const motorProjB = await useAppStore
      .getState()
      .createProject('Low Voltage Blower', 'electrical_system', '24V auxiliary');
    useAppStore.getState().updateElectricMotorParam('busVoltageV', 24);
    expect(useAppStore.getState().electricMotorParams.busVoltageV).toBe(24);
    expect(
      useAppStore.getState().projects.find((p) => p.id === motorProjB.id)?.electricMotorData?.busVoltageV
    ).toBe(24);

    useAppStore.getState().selectProject(motorProjA.id);
    expect(useAppStore.getState().electricMotorParams.busVoltageV).toBe(72);

    const jetProj = await useAppStore
      .getState()
      .createProject('Custom Micro-Jet 142k', 'jet_propulsion', 'Bench Brayton run');
    useAppStore.getState().updateJetEngineParam('designRpm', 142000);
    await useAppStore.getState().saveProjectVersion(jetProj.id, 'v1.1 Bench Tuned', 'Updated RPM');
    const storedJet = useAppStore.getState().projects.find((p) => p.id === jetProj.id);
    expect(storedJet?.jetEngineData?.designRpm).toBe(142000);
    expect(storedJet?.versions[0].jetEngineData?.designRpm).toBe(142000);
  });

  it('opens accessible Create Project tooltip on Home and Projects and closes on Escape', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Engineering Workspace')).toBeInTheDocument();
    });

    const homeTipBtn = screen.getByRole('button', { name: 'About Create Project' });
    await user.click(homeTipBtn);
    const homeTooltip = screen.getByRole('tooltip');
    expect(homeTooltip).toHaveTextContent('About Create Project');
    expect(homeTooltip).toHaveTextContent('IndexedDB');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    await user.click(screen.getAllByRole('button', { name: 'Projects' })[0]);
    expect(screen.getByRole('heading', { name: 'Projects Registry' })).toBeInTheDocument();
    const projectsTipBtn = screen.getByRole('button', { name: 'About Create Project' });
    await user.click(projectsTipBtn);
    expect(screen.getByRole('tooltip')).toHaveTextContent('About Create Project');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('replaces header 3D Studio shortcut with borderless EN/ID flag switcher that switches UI language cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Engineering Workspace')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: '3D Studio' })).toBeNull();
    const langBtn = screen.getByTestId('language-switcher');
    expect(langBtn).toBeInTheDocument();
    expect(langBtn).toHaveClass('border-0', 'bg-transparent');
    expect(langBtn).toHaveTextContent('EN');
    expect(document.documentElement.lang).toBe('en');

    const themeBtn = screen.getByRole('button', { name: 'Switch color theme' });
    expect(themeBtn).toHaveClass('border-0', 'bg-transparent');

    await user.click(langBtn);
    expect(document.documentElement.lang).toBe('id');
    expect(langBtn).toHaveTextContent('ID');
    expect(screen.getByText('Ruang Kerja Rekayasa')).toBeInTheDocument();

    await user.click(langBtn);
    expect(document.documentElement.lang).toBe('en');
    expect(langBtn).toHaveTextContent('EN');
    expect(screen.getByText('Engineering Workspace')).toBeInTheDocument();
  });
});
