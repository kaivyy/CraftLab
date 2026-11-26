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
    expect(screen.getByText(/Camshaft Designer & Valvetrain Engineering/)).toBeInTheDocument();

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
    await user.click(screen.getByRole('button', { name: 'Soft Dark (Anti-Silinder)' }));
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
});
