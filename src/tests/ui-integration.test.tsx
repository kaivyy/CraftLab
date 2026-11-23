import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '@/App';

describe('CRAFTLAB UI Integration', () => {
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
});
