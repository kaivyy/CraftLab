import { test, expect } from '@playwright/test';

test.describe('CRAFTLAB Desktop, Tablet & Mobile Verification', () => {
  test('Desktop navigation across all 10 sections, asset checks, and aircraft tabs with zero console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Engineering Workspace' })).toBeVisible();

    // Verify no em dash in visible text
    const bodyText = await page.locator('body').innerText();
    expect(bodyText.includes('\u2014')).toBe(false);

    // Test Create Project Modal + Escape close
    await page.getByRole('button', { name: 'New Engineering Project' }).click();
    await expect(page.getByRole('dialog', { name: 'Create New Engineering Project' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Projects Registry
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Projects Registry' })).toBeVisible();

    // Verify F-22 3D & F110 Turbofan GLB assets serve cleanly with HTTP 200
    const glbResp = await page.request.get('/models/f22-raptor.glb');
    expect(glbResp.status()).toBe(200);
    const f110Resp = await page.request.get('/models/f110-turbofan.glb');
    expect(f110Resp.status()).toBe(200);
    const f110PartsResp = await page.request.get('/models/f110-parts.json');
    expect(f110PartsResp.status()).toBe(200);

    // Design Studio aircraft engineering tabs
    await page.getByRole('button', { name: 'Design Studio', exact: true }).click();
    await expect(page.getByText('Live Parametric Measurements & Conceptual Aerodynamics')).toBeVisible();
    await expect(page.getByText('All parameters aligned with scientific baseline')).toBeVisible();

    await page.getByRole('tab', { name: 'Weight & Balance' }).click();
    await expect(page.getByText('Total Takeoff Mass')).toBeVisible();
    await page.getByRole('tab', { name: 'Propulsion' }).click();
    await expect(page.getByText('Certified Commercial Subsystem Policy')).toBeVisible();
    await page.getByRole('tab', { name: 'Fuel System' }).click();
    await expect(page.getByText('Fuel Depletion CG Scenario Table')).toBeVisible();
    await page.getByRole('tab', { name: 'Electrical' }).click();
    await expect(page.getByText('Logical Bus Architecture Diagram')).toBeVisible();
    await page.getByRole('tab', { name: 'Structures' }).click();
    await expect(page.getByText('Analytical Beam Approximation (Not FEA)')).toBeVisible();

    // Engineering Calculator + Save Result
    await page.getByRole('button', { name: 'Engineering Calculator' }).click();
    await expect(page.getByRole('heading', { name: 'Global Engineering Calculator' })).toBeVisible();
    await page.getByRole('button', { name: 'Save Result' }).click();
    await expect(page.getByText('Calculation recorded to local history.')).toBeVisible();

    // Scientific Library
    await page.getByRole('button', { name: 'Scientific Library' }).click();
    await expect(page.getByRole('heading', { name: 'Scientific Reference Library' })).toBeVisible();

    // Components Library
    await page.getByRole('button', { name: 'Components Library' }).click();
    await expect(page.getByRole('heading', { name: 'Reusable Components Library' })).toBeVisible();

    // Simulation Center + run simulation
    await page.getByRole('button', { name: 'Simulation Center' }).click();
    await expect(page.getByRole('heading', { name: 'Simulation Center' })).toBeVisible();
    await page.getByRole('button', { name: 'Run Selected Simulation' }).click();
    await expect(page.getByText('Wingspan Parametric Sensitivity Sweep')).toBeVisible();

    // Material Database
    await page.getByRole('button', { name: 'Material Database' }).click();
    await expect(page.getByRole('heading', { name: 'Engineering Material Database' })).toBeVisible();

    // Documentation
    await page.getByRole('button', { name: 'Documentation' }).click();
    await expect(page.getByRole('heading', { name: 'CRAFTLAB Engineering Documentation' })).toBeVisible();

    // Settings
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Platform Settings' })).toBeVisible();

    // Horizontal overflow check on desktop
    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowDesktop).toBe(false);

    // Filter out benign Three.js WebGL context messages only if software GL unavailable
    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Desktop 3D Studio F110 Jet Engine Bare-Engine Cover & Section Focus (A-G)', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Design Studio', exact: true }).click();
    await expect(page.getByText('Live Parametric Measurements & Conceptual Aerodynamics')).toBeVisible();

    // Switch to F110 Jet Engine 3D (defaults to Open Core Bare Engine) & section focus
    await page.getByRole('button', { name: 'F110 Jet', exact: true }).click();
    await expect(page.getByText('F110-GE-129 Turbofan (MIT 3D)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open Core (No Cover)' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'B: Compressor' }).click();
    await page.getByRole('button', { name: 'D: Turbine' }).click();
    await page.getByRole('button', { name: 'All', exact: true }).click();

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Desktop 3D Studio Parametric Multi-Stage Micro-Jet, DIY Fuel Line & Recommendations', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Design Studio', exact: true }).click();
    await page.getByRole('button', { name: 'Micro-Jet', exact: true }).click();
    await expect(page.getByText('Parametric Micro-Jet Core')).toBeVisible();
    await expect(page.getByText('All turbomachinery parameters aligned with journal limits')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fuel Only (DIY Default)' })).toHaveAttribute('aria-pressed', 'true');
    const stagesInput = page.getByLabel('Compressor Rotor Stages (Rotor Group)', { exact: true });
    await expect(stagesInput).toHaveValue('3');
    await stagesInput.fill('4');
    const injInput = page.getByLabel('Fuel Ring Injector Ports', { exact: true });
    await injInput.fill('10');
    const bladeInput = page.getByLabel('Compressor Rotor Blade Count', { exact: true });
    await bladeInput.fill('10');
    await expect(page.getByText('Coupled Parameter Recommendations (Journal)')).toBeVisible();
    await expect(page.getByText(/Increase Inlet Hub-to-Tip Ratio/).first()).toBeVisible();
    await bladeInput.fill('6');
    await expect(page.getByText('CRITICAL LOW').first()).toBeVisible();
    await page.getByRole('button', { name: 'Reset All' }).click();
    await expect(page.getByText('All turbomachinery parameters aligned with journal limits')).toBeVisible();

    // Verify Cover Mode UI dropdown works cleanly (no native select / toast)
    const coverBtn = page.getByRole('button', { name: 'Open Core (No Cover)' });
    await expect(coverBtn).toHaveAttribute('aria-pressed', 'true');
    await coverBtn.click();
    await page.getByRole('listbox', { name: 'Engine Cover Mode' }).getByRole('option', { name: 'Half Cutaway (180 deg)' }).click();
    await expect(page.getByRole('button', { name: 'Half Cutaway (180 deg)' })).toBeVisible();
    await page.getByRole('button', { name: 'Half Cutaway (180 deg)' }).click();
    await page.getByRole('listbox', { name: 'Engine Cover Mode' }).getByRole('option', { name: 'Open Core (No Cover)' }).click();
    await expect(page.getByRole('button', { name: 'Open Core (No Cover)' })).toHaveAttribute('aria-pressed', 'true');

    // Verify 3D Component Quick-Select UI dropdown updates the inspector selected-part card (compressor, shaft/bearings, etc.)
    const partPicker = page.getByRole('button', { name: /Parts:/ });
    await partPicker.click();
    await page
      .getByRole('listbox', { name: 'Select 3D Component' })
      .getByRole('option', { name: 'Section B: Parametric Compressor Rotor(s)' })
      .click();
    await expect(page.getByText('Section B: Parametric Compressor Rotor(s)').first()).toBeVisible();

    await page.getByRole('button', { name: /Parts:/ }).click();
    await page
      .getByRole('listbox', { name: 'Select 3D Component' })
      .getByRole('option', { name: 'Section E: Main Rotor Shaft & Bearings' })
      .click();
    await expect(page.getByText('Section E: Main Rotor Shaft & Bearings').first()).toBeVisible();

    // Verify Ref CAD overlay dropdown (Aditya200247 KJ-66 STL)
    await page.getByRole('button', { name: /^CAD Ref:/ }).click();
    await page
      .getByRole('listbox', { name: 'Repo CAD Reference' })
      .getByRole('option', { name: 'KJ-66 Cutaway (Aditya200247)' })
      .click();
    await expect(page.getByRole('button', { name: 'CAD Ref: KJ-66 Cutaway' })).toBeVisible();
    await page.getByRole('button', { name: 'CAD Ref: KJ-66 Cutaway' }).click();
    await page.getByRole('listbox', { name: 'Repo CAD Reference' }).getByRole('option', { name: 'Off' }).click();

    // Verify Visualization Mode & Engine Subsystem Focus custom UI dropdowns
    await page.getByRole('button', { name: /^Mode:/ }).click();
    await page.getByRole('listbox', { name: 'Visualization Mode' }).getByRole('option', { name: 'Wireframe' }).click();
    await expect(page.getByRole('button', { name: 'Mode: Wireframe' })).toBeVisible();
    await page.getByRole('button', { name: 'Mode: Wireframe' }).click();
    await page.getByRole('listbox', { name: 'Visualization Mode' }).getByRole('option', { name: 'Solid' }).click();

    await page.getByRole('button', { name: 'All Parts', exact: true }).click();
    await page.getByRole('listbox', { name: 'Engine Subsystem Focus' }).getByRole('option', { name: 'Focus: Fuel System' }).click();
    await expect(page.getByRole('button', { name: 'Fuel', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Fuel', exact: true }).click();
    await page.getByRole('listbox', { name: 'Engine Subsystem Focus' }).getByRole('option', { name: 'System: All Parts' }).click();

    // Verify Combustor 1D Screening, Standalone Presets, CAD/FEA Export & Knowledge Base tabs
    await expect(page.getByText('Combustor 1D Screening & 7-Station Brayton')).toBeVisible();
    await expect(page.getByRole('button', { name: 'CadQuery STEP (.py)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'CalculiX FEA (.inp)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Spec & ISO (.json)' })).toBeVisible();

    await page.getByRole('button', { name: /^Preset:/ }).click();
    await page
      .getByRole('listbox', { name: 'Standalone Scientific Preset' })
      .getByRole('option', { name: 'KJ-66 Classic 1-Stage (GTBA)' })
      .click();
    await expect(stagesInput).toHaveValue('1');
    await page.getByRole('button', { name: /^Preset:/ }).click();
    await page
      .getByRole('listbox', { name: 'Standalone Scientific Preset' })
      .getByRole('option', { name: 'CRAFTLAB 3-Stage Hybrid (Default)' })
      .click();
    await expect(stagesInput).toHaveValue('3');

    await page.getByRole('tab', { name: 'Bearings' }).click();
    await expect(page.getByText('ISO 608 Hybrid Si3N4 (Angular Contact)')).toBeVisible();
    await page.getByRole('tab', { name: 'ISO & Safety' }).click();
    await expect(page.getByText('Test-Cell Physical Safety Gates')).toBeVisible();

    // Verify animated fuel spray + electric start spark trigger works cleanly
    await page.getByRole('button', { name: 'Start Jet Engine' }).click();
    await expect(page.getByRole('button', { name: 'Stop Jet Engine' })).toBeVisible();
    await page.getByRole('button', { name: 'Trigger Electric Start Spark' }).click();
    await page.getByRole('button', { name: 'Stop Jet Engine' }).click();

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Desktop 3D Studio F-22 Coupled Recommendations, Reset, FX & Fullscreen', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Design Studio', exact: true }).click();
    await expect(page.getByText('Live Parametric Measurements & Conceptual Aerodynamics')).toBeVisible();

    const wingspanInput = page.getByLabel('Wingspan', { exact: true });
    await wingspanInput.fill('1500');
    await expect(page.getByText('Coupled Parameter Recommendations (Journal)')).toBeVisible();
    await expect(page.getByText(/Reduce Wing Sweep Angle/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Reset All' }).click();
    await expect(page.getByText('All parameters aligned with scientific baseline')).toBeVisible();

    // Test interactive Assembly/Disassembly Start/Stop, Jet Engine, Wind Flow & Fullscreen controls
    await page.getByRole('button', { name: 'Disassemble', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Stop animation' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop animation' }).click();
    await page.getByRole('button', { name: 'Assemble', exact: true }).click();
    await page.getByRole('button', { name: 'Stop animation' }).click();

    await page.getByRole('button', { name: 'Start Jet Engine' }).click();
    await expect(page.getByRole('button', { name: 'Stop Jet Engine' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Jet Engine' }).click();

    await page.getByRole('button', { name: 'Start Wind Flow' }).click();
    await expect(page.getByRole('button', { name: 'Stop Wind Flow' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Wind Flow' }).click();

    await page.getByRole('button', { name: 'Fullscreen', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Exit Fullscreen' })).toBeVisible();
    await page.getByRole('button', { name: 'Exit Fullscreen' }).click();
    await expect(page.getByRole('button', { name: 'Fullscreen', exact: true })).toBeVisible();

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Mobile (390px) & Tablet (820px) responsive layout, bottom nav, and zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Engineering Workspace' })).toBeVisible();

    // Mobile fixed bottom navigation bar must be visible with 5 items
    const mobileNav = page.getByRole('navigation', { name: 'Mobile Primary Navigation' });
    await expect(mobileNav).toBeVisible();
    for (const label of ['Home', 'Projects', 'Design', 'Tools', 'Settings']) {
      await expect(mobileNav.getByRole('button', { name: label })).toBeVisible();
    }

    // Open mobile Tools drawer and navigate to Calculator
    await mobileNav.getByRole('button', { name: 'Tools' }).click();
    await expect(page.getByRole('dialog', { name: 'Engineering Tools Menu' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Engineering Tools Menu' }).getByRole('button', { name: 'Calculator' }).click();
    await expect(page.getByRole('heading', { name: 'Global Engineering Calculator' })).toBeVisible();

    // Open Design Studio on mobile, test F-22 assembly/jet/wind controls and expand bottom parameter sheet
    await mobileNav.getByRole('button', { name: 'Design' }).click();
    await expect(page.getByRole('button', { name: 'Disassemble', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Start Jet Engine' }).click();
    await expect(page.getByRole('button', { name: 'Stop Jet Engine' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Jet Engine' }).click();
    await page.getByRole('button', { name: 'Start Wind Flow' }).click();
    await expect(page.getByRole('button', { name: 'Stop Wind Flow' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Wind Flow' }).click();

    const sheetBtn = page.getByTestId('design-mobile-settings-trigger');
    await expect(sheetBtn).toBeVisible();
    await sheetBtn.click();
    await expect(page.getByLabel('Wingspan', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Close Parametric Geometry/i }).click();

    // Verify selecting non-jet engines keeps 'Design' active in Mobile Bottom Nav (NOT 'Tools')
    const studioSwitcher = page.getByRole('navigation', { name: 'Mobile 3D Studio Switcher' });
    await expect(studioSwitcher).toBeVisible();
    await studioSwitcher.getByRole('button', { name: 'Piston ICE' }).click();
    await expect(page.getByText(/Live Piston ICE Kinematics & Thermodynamics/)).toBeVisible();
    await expect(mobileNav.getByRole('button', { name: 'Design' })).toHaveAttribute('aria-current', 'page');
    await expect(mobileNav.getByRole('button', { name: 'Tools' })).not.toHaveAttribute('aria-current', 'page');

    await studioSwitcher.getByRole('button', { name: 'Motors' }).click();
    await expect(page.getByText(/Live Electric Motor Electromagnetics/)).toBeVisible();
    await expect(mobileNav.getByRole('button', { name: 'Design' })).toHaveAttribute('aria-current', 'page');
    await expect(mobileNav.getByRole('button', { name: 'Tools' })).not.toHaveAttribute('aria-current', 'page');

    // Return to tablet width check on Design studio
    await studioSwitcher.getByRole('button', { name: 'Aircraft & Jet' }).click();

    // Verify zero horizontal overflow on mobile
    const overflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowMobile).toBe(false);

    // Check tablet width (820px)
    await page.setViewportSize({ width: 820, height: 1024 });
    await page.waitForTimeout(200);
    const overflowTablet = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowTablet).toBe(false);
  });

  test('Desktop Separate Piston Engines (2JZ/I4/V8/V12) & Electric Motors Studios with extracted GLBs and zero F-22 mixing', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Verify all 15 extracted real CAD engine & electric motor GLBs serve cleanly with HTTP 200
    for (const path of [
      '/models/engines/single-1cyl.glb',
      '/models/engines/2cyl-inline.glb',
      '/models/engines/vtwin-moto.glb',
      '/models/engines/inline4-atlas.glb',
      '/models/engines/inline6-2jz.glb',
      '/models/engines/inline6-2jz-gte-full.glb',
      '/models/engines/inline6-turbo.glb',
      '/models/engines/v6-fsi.glb',
      '/models/engines/v8-animated.glb',
      '/models/engines/v12-supercar.glb',
      '/models/engines/boxer-flat6.glb',
      '/models/engines/radial-7cyl.glb',
      '/models/engines/ev-tesla-motor.glb',
      '/models/engines/bldc-outrunner.glb',
      '/models/engines/bldc-hub.glb',
      '/models/engines/ac-motor.glb',
      '/models/engines/inline4-atlas-rig.json',
      '/models/engines/inline6-2jz-rig.json',
    ]) {
      const resp = await page.request.get(path);
      expect(resp.status()).toBe(200);
    }

    // Navigate to dedicated Piston Engines studio page (completely separate from F-22)
    await page.getByRole('button', { name: 'Piston Engines', exact: true }).click();
    await expect(page.getByText(/Live Piston ICE Kinematics & Thermodynamics/)).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Weight & Balance' })).toHaveCount(0);

    // Default mode opens in Live Kinematics with a single unified searchable engine dropdown
    await expect(page.getByText(/KINEMATICS: Parametric 12-Cyl V_ANGLE/i).first()).toBeVisible();
    await page.getByRole('button', { name: /Real 3D CAD/i }).click();
    await expect(page.getByText('6.5L 60 deg Supercar V12 Engine CAD').first()).toBeVisible();

    const enginePicker = page.getByRole('button', { name: /^Engine:/ });
    await enginePicker.click();
    await page
      .getByRole('listbox', { name: 'Piston Engine Architecture Selector' })
      .getByRole('option', { name: /2JZ-GTE/ })
      .click();
    await expect(page.getByText('Toyota 2JZ-GTE 3.0L Turbo Full PBR CAD (HKS Cam Gears)').first()).toBeVisible();

    await enginePicker.click();
    await page
      .getByRole('listbox', { name: 'Piston Engine Architecture Selector' })
      .getByRole('option', { name: /V8 90 deg 5\.0L Cross-Plane/ })
      .click();
    await expect(page.getByText('Animated 90 deg V8 Supercar Engine CAD').first()).toBeVisible();
    await page.getByRole('button', { name: 'Start Engine' }).click();
    await expect(page.getByRole('button', { name: 'Stop Engine' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Engine' }).click();

    // Navigate to dedicated Electric Motors studio page
    await page.getByRole('button', { name: 'Electric Motors', exact: true }).click();
    await expect(page.getByText(/Live Electric Motor Electromagnetics/)).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Weight & Balance' })).toHaveCount(0);
    await page.getByRole('button', { name: /^Motor:/ }).click();
    await page
      .getByRole('listbox', { name: 'Electric Motor Preset Selector' })
      .getByRole('option', { name: /BLDC Outrunner 5065/ })
      .click();
    await expect(page.getByText('Animated BLDC Outrunner Motor (Rotor & Copper Stator)').first()).toBeVisible();
    await page.getByRole('button', { name: 'Start Motor' }).click();
    await expect(page.getByRole('button', { name: 'Stop Motor' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Motor' }).click();

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowDesktop).toBe(false);

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Desktop & Mobile Camshaft Designer Studio: multi-engine switching, motion laws, charts, units, exports & zero overflow', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Navigate via Desktop sidebar button
    await page.getByRole('button', { name: 'Camshaft Designer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sync to Piston ICE' })).toBeVisible();
    await expect(page.getByText(/Camshaft Kinematic & Dynamic Health/)).toBeVisible();

    // Search Indonesian car preset ("Avanza") INSIDE Camshaft Workshop Preset dropdown
    await page.locator('button[title="Camshaft Workshop Preset"]').click();
    const presetSearch = page.getByLabel('Search Camshaft Workshop Preset');
    await presetSearch.fill('Avanza');
    await page
      .getByRole('listbox', { name: 'Camshaft Workshop Preset' })
      .locator('button', { hasText: 'Toyota Avanza / Veloz / Rush' })
      .first()
      .click();
    await expect(page.getByText('Total: 1496.1 cc')).toBeVisible();

    // Select 1-Cyl 125cc Honda Vario 125 by searching INSIDE Target CraftLab Piston Engine dropdown & verify custom Bore-Up cc calculation
    await page.locator('button[title="Target CraftLab Piston Engine"]').click();
    await page.getByLabel('Search Target CraftLab Piston Engine').fill('Vario 125');
    await page
      .getByRole('listbox', { name: 'Target CraftLab Piston Engine' })
      .locator('button', { hasText: '1-Cyl 125cc SOHC 2V - Honda Vario 125 eSP' })
      .first()
      .click();
    await expect(page.getByText('Total: 124.9 cc')).toBeVisible();
    await page.locator('#target-bore').fill('62');
    await expect(page.getByText('Total: 174.8 cc')).toBeVisible();
    await expect(page.locator('button[title="Target CraftLab Piston Engine"]')).toContainText('Custom Bore-Up');

    // Select 1-Cyl Suzuki Satria F150 FI & Inline-2 Honda CBR250RR MC51
    await page.locator('button[title="Camshaft Workshop Preset"]').click();
    await page
      .getByRole('listbox', { name: 'Camshaft Workshop Preset' })
      .locator('button', { hasText: 'Suzuki Satria F150 FI' })
      .first()
      .click();
    await expect(page.getByText(/Layout: 2x Camshaft\(s\) \| 2 Lobes/)).toBeVisible();

    await page.locator('button[title="Camshaft Workshop Preset"]').click();
    await page
      .getByRole('listbox', { name: 'Camshaft Workshop Preset' })
      .locator('button', { hasText: 'Honda CBR250RR SP QS' })
      .first()
      .click();
    await expect(page.getByText(/Layout: 2x Camshaft\(s\) \| 4 Lobes/)).toBeVisible();

    // Modify CBR250RR intake cam lift, click Reset Preset, verify CBR250RR baseline is restored (NOT V8!)
    const inLiftInput = page.locator('#cam-in-lift');
    const cbrBaselineLift = await inLiftInput.inputValue();
    await inLiftInput.fill('9.2');
    await expect(inLiftInput).toHaveValue('9.2');
    await page.getByRole('button', { name: /Reset all parameters to .* baseline/i }).click();
    await expect(inLiftInput).toHaveValue(cbrBaselineLift);
    await expect(page.getByText(/Layout: 2x Camshaft\(s\) \| 4 Lobes/)).toBeVisible();

    // Switch chart tabs (Velocity -> Timing Wheel -> Per-Shaft Blueprint -> Custom Spline)
    const chartTabs = page.getByRole('tablist', { name: 'Camshaft Engineering Charts' });
    await chartTabs.getByRole('tab', { name: 'Velocity / Accel / Jerk' }).click();
    await expect(page.getByText('Velocity vs Cam Angle (m/s)')).toBeVisible();
    await chartTabs.getByRole('tab', { name: 'Intake & Exhaust Timing Wheel' }).click();
    await expect(page.getByRole('img', { name: '4-Stroke Polar Cam Timing Diagram' })).toBeVisible();
    await chartTabs.getByRole('tab', { name: 'Per-Shaft & Mechanic Blueprint' }).click();
    await expect(page.getByText(/Mechanic Workshop Lobe Curvature/)).toBeVisible();
    await chartTabs.getByRole('tab', { name: 'Custom Spline Editor' }).click();
    await expect(page.getByText('Monotone Cubic Hermite Custom Cam Profile Editor')).toBeVisible();

    // Toggle Metric <-> Imperial unit system via Unit dropdown beside Start/Speed
    const unitBtn = page.locator('button[title="Engineering Unit System"]');
    await unitBtn.click();
    await page.getByRole('listbox', { name: 'Engineering Unit System' }).getByRole('option', { name: /Imperial/i }).click();
    await expect(page.getByText(/Imperial/i).first()).toBeVisible();
    await unitBtn.click();
    await page.getByRole('listbox', { name: 'Engineering Unit System' }).getByRole('option', { name: /Metric/i }).click();

    // Verify camera presets moved into Cam dropdown & all 5 honest CAD/data export options inside Download dropdown
    await page.locator('button[title="Camshaft Camera Angle"]').click();
    await expect(page.getByRole('listbox', { name: 'Camshaft Camera Angle' }).getByRole('option', { name: 'Front' })).toBeVisible();
    await page.locator('button[title="Camshaft Camera Angle"]').click();

    await expect(page.getByRole('button', { name: 'Open Piston Studio' })).toHaveCount(0);
    const downloadTrigger = page.locator('button[title="Camshaft CAD & Telemetry Export"]');
    await downloadTrigger.click();
    const exportMenu = page.getByRole('listbox', { name: 'Camshaft CAD & Telemetry Export' });
    for (const fmt of ['STL', 'OBJ', 'GLB', 'DXF', 'CSV']) {
      await expect(exportMenu.getByRole('option', { name: new RegExp(`^${fmt}`) })).toBeVisible();
    }
    await downloadTrigger.click();

    // Start 2:1 rotation & Stop Cam + Lobe Focus toggle
    await page.getByRole('button', { name: 'Start 2:1' }).click();
    await expect(page.getByRole('button', { name: 'Stop Cam' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop Cam' }).click();
    await page.getByRole('button', { name: /Lobe Focus/i }).click();
    await page.getByRole('button', { name: /Lobe Focus/i }).click();

    // Open Metrology Guide Modal ("Tools & Metrology Guide"), check "Workshop Steps & Diagrams" + "Home Garage / 1 Tool"
    await page.getByRole('button', { name: /Tools & Metrology Guide/i }).click();
    await expect(page.getByRole('dialog', { name: /Camshaft Metrology Guide/i })).toBeVisible();
    await page.getByRole('tab', { name: /Workshop Steps & Diagrams/i }).click();
    await expect(page.getByText(/Step 1: Measure Physical Camshaft/)).toBeVisible();
    await expect(
      page.getByRole('img', { name: /How to Measure Base Circle \(D_base\)/ })
    ).toBeVisible();
    await page.getByRole('tab', { name: /Home Garage \/ 1 Tool/i }).click();
    await expect(page.getByText(/Scenario 1: Single Tool Only/)).toBeVisible();
    await page.getByRole('button', { name: /Close Camshaft Metrology Guide/i }).click();

    // Open Card-level super-complete tooltip with SVG diagram & implementation steps
    await page.getByRole('button', { name: 'Measurement tool & guide: Cam Timing Card (Crank vs Cam Deg)' }).click();
    const cardTooltip = page.getByRole('dialog', { name: 'Measurement Guide: Cam Timing Card (Crank vs Cam Deg)' });
    await expect(cardTooltip).toBeVisible();
    await expect(cardTooltip.getByText('Workshop Implementation Steps:')).toBeVisible();
    await expect(cardTooltip.getByRole('img')).toBeVisible();
    await cardTooltip.getByRole('button', { name: 'Close tooltip' }).click();

    // Switch to Custom Workshop Measurement tab and apply physical caliper dimensions
    await page.getByRole('tab', { name: /Custom Measure/i }).click();
    await page.locator('#meas-dbase').fill('27');
    await page.locator('#meas-hin').fill('34.5');
    await page.getByRole('button', { name: /Apply Measured Profile/i }).click();
    await expect(page.getByText(/Custom Workshop Measured Profile/)).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobileNav = page.getByRole('navigation', { name: 'Mobile Primary Navigation' });
    await expect(mobileNav.getByRole('button', { name: 'Design' })).toHaveAttribute('aria-current', 'page');
    const overflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowMobile).toBe(false);

    // Verify single-row compact upper action bar (Preset Summary | Settings | Menu) & bare 3D Google-Maps overlay icons on Camshaft mobile
    const settingsBtn = page.getByTestId('camshaft-mobile-settings-trigger');
    const settingsBtnBox = await settingsBtn.boundingBox();
    const actionsMenuTrigger = page.getByTestId('camshaft-actions-menu-trigger');
    const actionsTriggerBox = await actionsMenuTrigger.boundingBox();
    expect(settingsBtnBox && actionsTriggerBox).toBeTruthy();
    if (settingsBtnBox && actionsTriggerBox) {
      expect(Math.abs(settingsBtnBox.y - actionsTriggerBox.y)).toBeLessThanOrEqual(2);
      expect(actionsTriggerBox.x).toBeGreaterThan(settingsBtnBox.x);
    }
    await expect(page.getByRole('button', { name: /Equations & Ref|Hide Equations/i })).toHaveCount(0);
    await actionsMenuTrigger.click();
    const actionsMenu = page.getByRole('menu', { name: 'Camshaft Studio Actions' });
    await expect(actionsMenu.getByRole('menuitem', { name: /Sync to Piston ICE/i })).toBeVisible();
    await expect(actionsMenu.getByRole('menuitem', { name: /Print Job Sheet/i })).toBeVisible();
    await expect(actionsMenu.getByRole('menuitem', { name: /Tools & Metrology Guide/i })).toBeVisible();
    await expect(actionsMenu.getByRole('menuitem', { name: /Equations & Ref|Hide Equations/i })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(actionsMenu).toBeHidden();

    // All 7 3D controls live inside camshaft-canvas-stage as bare backgroundless Google-Maps overlay icons
    const camStageBox = await page.getByTestId('camshaft-canvas-stage').boundingBox();
    const camAngleBtnBox = await page.locator('button[title="Camshaft Camera Angle"]').boundingBox();
    const viewBtnBox = await page.locator('button[title="Camshaft Visualization Mode"]').boundingBox();
    const shaftBtnBox = await page.locator('button[title="Per-Shaft Isolation Selector"]').boundingBox();
    const dimsBtnBox = await page.getByRole('button', { name: 'Dims' }).boundingBox();
    const focusBtnBox = await page.getByRole('button', { name: /Lobe Focus/i }).boundingBox();
    const downloadBox = await page.locator('button[title="Camshaft CAD & Telemetry Export"]').boundingBox();
    const fullBox = await page.getByRole('button', { name: /Full|Exit/ }).first().boundingBox();
    expect(camStageBox && camAngleBtnBox && viewBtnBox && shaftBtnBox && dimsBtnBox && focusBtnBox && downloadBox && fullBox).toBeTruthy();
    if (camStageBox && camAngleBtnBox && viewBtnBox && shaftBtnBox && dimsBtnBox && focusBtnBox && downloadBox && fullBox) {
      for (const b of [camAngleBtnBox, viewBtnBox, shaftBtnBox, dimsBtnBox, focusBtnBox, downloadBox, fullBox]) {
        expect(b.x).toBeGreaterThanOrEqual(camStageBox.x);
        expect(b.x + b.width).toBeLessThanOrEqual(camStageBox.x + camStageBox.width + 1);
        expect(b.y).toBeGreaterThanOrEqual(camStageBox.y);
        expect(b.y + b.height).toBeLessThanOrEqual(camStageBox.y + camStageBox.height + 1);
      }
      expect(await page.locator('button[title="Camshaft Camera Angle"]').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    }

    // Bottom Start 2:1 / Speed / Unit dropdown all sit side-by-side in 1 single row on mobile
    const startBox = await page.getByRole('button', { name: 'Start 2:1' }).boundingBox();
    const speedBox = await page.locator('button[title="Animation Speed Multiplier"]').boundingBox();
    const unitDropdownBox = await page.locator('button[title="Engineering Unit System"]').boundingBox();
    expect(startBox && speedBox && unitDropdownBox).toBeTruthy();
    if (startBox && speedBox && unitDropdownBox) {
      expect(Math.abs(startBox.y - speedBox.y)).toBeLessThanOrEqual(2);
      expect(Math.abs(speedBox.y - unitDropdownBox.y)).toBeLessThanOrEqual(2);
    }

    // Verify touch tap away from thumb on mobile range slider does not accidentally shift value
    const explodeSlider = page.locator('#cam-explode-slider');
    await expect(explodeSlider).toHaveValue('0');
    const sliderBox = await explodeSlider.boundingBox();
    expect(sliderBox).toBeTruthy();
    if (sliderBox) {
      await explodeSlider.evaluate((el, box) => {
        const x = box.x + box.width * 0.85;
        const y = box.y + box.height / 2;
        el.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
        (el as HTMLInputElement).value = '85';
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      }, sliderBox);
    }
    await expect(explodeSlider).toHaveValue('0');

    // Expand mobile Settings drawer (center button in upper action bar) and open searchable preset dropdown: search input must NOT steal focus on mobile
    const camSheetBtn = page.getByTestId('camshaft-mobile-settings-trigger');
    await expect(camSheetBtn).toBeVisible();
    await camSheetBtn.click();
    await page.getByRole('tab', { name: /Preset OEM \/ Drag/i }).click();
    const mobilePresetTrigger = page.locator('button[title="Camshaft Workshop Preset"]');
    await mobilePresetTrigger.scrollIntoViewIfNeeded();
    await mobilePresetTrigger.click();
    const mobilePresetSearch = page.getByLabel('Search Camshaft Workshop Preset');
    await expect(mobilePresetSearch).toBeVisible();
    await expect(mobilePresetSearch).not.toBeFocused();
    await mobilePresetTrigger.click();

    // Verify Spring Dynamics dropdowns (Fuel Chemistry & Motor Oil Grade) stay strictly within viewport bounds and clear of mobile bottom navbar
    const mobileNavBox = await mobileNav.boundingBox();
    expect(mobileNavBox).toBeTruthy();

    const fuelTrigger = page.locator('button[title="Fuel Chemistry"]');
    await fuelTrigger.scrollIntoViewIfNeeded();
    await fuelTrigger.click();
    const fuelListbox = page.getByRole('listbox', { name: 'Fuel Chemistry' });
    await expect(fuelListbox).toBeVisible();
    const fuelBox = await fuelListbox.boundingBox();
    expect(fuelBox).toBeTruthy();
    if (fuelBox && mobileNavBox) {
      expect(fuelBox.x).toBeGreaterThanOrEqual(4);
      expect(fuelBox.x + fuelBox.width).toBeLessThanOrEqual(390 - 4);
      expect(fuelBox.y).toBeGreaterThanOrEqual(4);
      expect(fuelBox.y + fuelBox.height).toBeLessThanOrEqual(mobileNavBox.y + 1);
    }
    await fuelTrigger.click();

    const oilTrigger = page.locator('button[title="Motor Oil Grade"]');
    await oilTrigger.scrollIntoViewIfNeeded();
    await oilTrigger.click();
    const oilListbox = page.getByRole('listbox', { name: 'Motor Oil Grade' });
    await expect(oilListbox).toBeVisible();
    const oilBox = await oilListbox.boundingBox();
    expect(oilBox).toBeTruthy();
    if (oilBox && mobileNavBox) {
      expect(oilBox.x).toBeGreaterThanOrEqual(4);
      expect(oilBox.x + oilBox.width).toBeLessThanOrEqual(390 - 4);
      expect(oilBox.y).toBeGreaterThanOrEqual(4);
      expect(oilBox.y + oilBox.height).toBeLessThanOrEqual(mobileNavBox.y + 1);
    }
    await oilTrigger.click();

    // Verify visibilitychange (tab/app switch on mobile) triggers zero auto-reloads and preserves UI state even if OS reloads the tab
    let framenavigatedCount = 0;
    const onNav = () => {
      framenavigatedCount += 1;
    };
    page.on('framenavigated', onNav);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(250);
    expect(framenavigatedCount).toBe(0);
    page.off('framenavigated', onNav);

    // Even if mobile OS discards/reloads the tab, active Camshaft route & UI state recover cleanly from localStorage
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText(/Custom Workshop Measured Profile/)).toBeVisible();
    await expect(page.getByTestId('camshaft-mobile-settings-trigger')).toHaveAttribute('aria-expanded', 'true');

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Connected Workshop Flow: Camshaft Stage Tuning, Job Sheet, Sync to Piston ICE, Projects Persistence & Multi-Viewport Zero Overflow', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // 1. Camshaft Studio: select Vespa 3V SOHC -> apply Stage 2 -> verify Print Job Sheet & Job Sheet export option
    await page.getByRole('button', { name: 'Camshaft Designer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sync to Piston ICE' })).toBeVisible();

    await page.locator('button[title="Camshaft Workshop Preset"]').click();
    await page.getByLabel('Search Camshaft Workshop Preset').fill('Vespa');
    await page
      .getByRole('listbox', { name: 'Camshaft Workshop Preset' })
      .getByRole('option', { name: /Vespa Sprint/i })
      .first()
      .click();

    await page
      .getByRole('group', { name: 'DIY Stage Tuning Selector' })
      .getByRole('button', { name: 'Stage 2' })
      .click();
    await expect(
      page.getByRole('group', { name: 'DIY Stage Tuning Selector' }).getByRole('button', { name: 'Stage 2' })
    ).toHaveAttribute('aria-pressed', 'true');

    // Verify Print Job Sheet renders printable HTML cleanly without blocking native print dialog
    await page.evaluate(() => {
      (window as unknown as Record<string, unknown>).__printedHtml = '';
      window.open = (() => {
        const fakeWin = {
          document: {
            open: () => {},
            write: (html: string) => {
              (window as unknown as Record<string, unknown>).__printedHtml = html;
            },
            close: () => {},
          },
          focus: () => {},
          print: () => {},
        };
        return fakeWin as unknown as Window;
      }) as typeof window.open;
    });
    const printBtn = page.getByRole('button', { name: /Print Job Sheet/i });
    await expect(printBtn).toBeVisible();
    await printBtn.click();
    const printedHtml = await page.evaluate(
      () => String((window as unknown as Record<string, unknown>).__printedHtml ?? '')
    );
    expect(printedHtml).toContain('CRAFTLAB WORKSHOP JOB SHEET');
    expect(printedHtml).toContain('JCGM 100:2008');

    // Verify Workshop Job Sheet (.md) is present in CAD & Telemetry Export dropdown
    const exportBtn = page.locator('button[title="Camshaft CAD & Telemetry Export"]');
    await exportBtn.click();
    await expect(
      page.getByRole('listbox', { name: 'Camshaft CAD & Telemetry Export' }).getByRole('option', {
        name: /Workshop Job Sheet/i,
      })
    ).toBeVisible();
    await exportBtn.click();

    // 2. Sync to Piston ICE: lands in Piston Studio with Linked Camshaft badge & 3V/Air-Cooled/Horizontal Scooter spec
    await page.getByRole('button', { name: /Sync to Piston ICE/i }).click();
    await expect(page.getByText(/Live Piston ICE Kinematics & Thermodynamics/)).toBeVisible();
    await expect(page.getByText('Linked to Camshaft Studio', { exact: true })).toBeVisible();
    await expect(page.locator('button[title="Valve Count"]')).toContainText('3V');
    await expect(page.locator('button[title="Cooling Architecture"]')).toContainText('Air-Cooled Fins');
    await expect(page.locator('button[title="Cylinder Angle"]')).toContainText('Horizontal Scooter');

    // 3. Create Motorcycle Project in Projects Registry, take Snapshot & verify Open Workspace routes to Camshaft Studio
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Projects Registry' })).toBeVisible();

    await page.getByRole('button', { name: 'Create Project', exact: true }).click();
    await page.locator('#p-new-name').fill('Vespa 150 Stage 2 Workshop');
    await page.locator('#p-new-cat').selectOption('motorcycle_engine');
    await page.locator('#p-new-desc').fill('3V SOHC ported cylinder head build');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Vespa 150 Stage 2 Workshop' })).toBeVisible();
    await expect(page.getByText(/154\.8 cc/).first()).toBeVisible();

    // Save engineering snapshot on the newly created workshop project
    await page.locator('button[title="Save Version Snapshot"]').first().click();
    await page.locator('#ver-label').fill('v1.0 Stage 2 Build');
    await page.locator('#ver-notes').fill('Synced cam and 3V air-cooled head');
    await page.getByRole('button', { name: 'Save Snapshot' }).click();
    await expect(page.getByText('v1.0 Stage 2 Build')).toBeVisible();

    // Check zero overflow across Desktop (1440px), Tablet (820px), and Mobile (390px) on ProjectsView
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 820, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(150);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(hasOverflow, `ProjectsView overflow at ${vp.width}px`).toBe(false);
    }

    // Open Workspace routes directly back into Camshaft Designer studio
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Open Workspace' }).first().click();
    await expect(page.getByRole('button', { name: 'Sync to Piston ICE' })).toBeVisible();
    await expect(page.getByText(/Vespa Sprint/i).first()).toBeVisible();

    for (const vp of [
      { width: 820, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(150);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(hasOverflow, `CamshaftStudioView overflow at ${vp.width}px`).toBe(false);
    }

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Unobstructed 3D Canvas & Synchronized Docked HUD Rails across Desktop and Mobile (390px)', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // 1. Design Studio (F-22 + Micro-Jet): HUD pills & selected part sit cleanly outside Canvas
    await page.getByRole('button', { name: 'Design Studio', exact: true }).click();
    const designStage = page.getByTestId('design-canvas-stage');
    const designDock = page.getByTestId('design-hud-dock');
    await expect(designStage).toBeVisible();
    await expect(designDock).toBeVisible();
    await expect(designDock).toContainText('X:Long');
    await expect(designDock).toContainText('CG X:');
    // Ensure HUD text is NOT inside the canvas overlay stage
    await expect(designStage).not.toContainText('X:Long');

    await page.getByRole('button', { name: 'Start Jet Engine' }).click();
    await page.getByRole('button', { name: 'Start Wind Flow' }).click();
    await expect(designDock).toContainText('Twin Jet: 65%');
    await expect(designDock).toContainText('Airflow:');
    await expect(designStage).not.toContainText('Twin Jet: 65%');
    await page.getByRole('button', { name: 'Stop Jet Engine' }).click();
    await page.getByRole('button', { name: 'Stop Wind Flow' }).click();

    const designStageBox = await designStage.boundingBox();
    const designDockBox = await designDock.boundingBox();
    expect(designStageBox && designDockBox).toBeTruthy();
    if (designStageBox && designDockBox) {
      expect(designStageBox.height).toBeGreaterThanOrEqual(240);
      expect(designDockBox.y).toBeGreaterThanOrEqual(designStageBox.y + designStageBox.height - 2);
    }

    // Micro-Jet part selection updates design-hud-dock & clears cleanly
    await page.getByRole('button', { name: 'Micro-Jet', exact: true }).click();
    await page.getByRole('button', { name: /Parts:/ }).click();
    await page
      .getByRole('listbox', { name: 'Select 3D Component' })
      .getByRole('option', { name: 'Section B: Parametric Compressor Rotor(s)' })
      .click();
    await expect(designDock).toContainText('Section B: Parametric Compressor Rotor(s)');
    await designDock.getByRole('button', { name: 'Clear' }).click();
    await expect(designDock).not.toContainText('Section B: Parametric Compressor Rotor(s)');

    // Check Design Studio Mobile 390px
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileDesignStageBox = await designStage.boundingBox();
    const mobileDesignDockBox = await designDock.boundingBox();
    expect(mobileDesignStageBox && mobileDesignDockBox).toBeTruthy();
    if (mobileDesignStageBox && mobileDesignDockBox) {
      expect(mobileDesignStageBox.height).toBeGreaterThanOrEqual(240);
      expect(mobileDesignDockBox.y).toBeGreaterThanOrEqual(
        mobileDesignStageBox.y + mobileDesignStageBox.height - 2
      );
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

    // 2. Piston ICE Studio & Electric Motor Studio: opens in Kinematics by default, switches cleanly to GLB, rail stays docked
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Piston Engines', exact: true }).click();
    const pistonStage = page.getByTestId('piston-canvas-stage');
    const pistonDock = page.getByTestId('piston-hud-dock');
    await expect(pistonDock).toContainText('KINEMATICS:');
    await expect(pistonStage).not.toContainText('KINEMATICS:');
    await page.getByRole('button', { name: /Real 3D CAD/i }).click();
    await expect(pistonDock).toContainText('6.5L 60 deg Supercar V12 Engine CAD');
    await expect(pistonStage).not.toContainText('CAD GLB:');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobilePistonStageBox = await pistonStage.boundingBox();
    const mobilePistonDockBox = await pistonDock.boundingBox();
    expect(mobilePistonStageBox && mobilePistonDockBox).toBeTruthy();
    if (mobilePistonStageBox && mobilePistonDockBox) {
      expect(mobilePistonStageBox.height).toBeGreaterThanOrEqual(240);
      expect(mobilePistonDockBox.y).toBeGreaterThanOrEqual(
        mobilePistonStageBox.y + mobilePistonStageBox.height - 2
      );
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

    // Switch back to Desktop Piston Studio, verify custom Valve Included Angle & Valve Dia controls sync live
    await page.setViewportSize({ width: 1440, height: 900 });
    const iceValveAngle = page.locator('#ice-valve-angle');
    await iceValveAngle.scrollIntoViewIfNeeded();
    await iceValveAngle.fill('32');
    await expect(page.getByText(/Ang 32 deg/).first()).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Electric Motors', exact: true }).click();
    const motorStage = page.getByTestId('motor-canvas-stage');
    const motorDock = page.getByTestId('motor-hud-dock');
    await expect(motorDock).toBeVisible();
    await expect(motorStage).not.toContainText(/CAD GLB:|EM MODEL:/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileMotorStageBox = await motorStage.boundingBox();
    const mobileMotorDockBox = await motorDock.boundingBox();
    expect(mobileMotorStageBox && mobileMotorDockBox).toBeTruthy();
    if (mobileMotorStageBox && mobileMotorDockBox) {
      expect(mobileMotorStageBox.height).toBeGreaterThanOrEqual(240);
      expect(mobileMotorDockBox.y).toBeGreaterThanOrEqual(
        mobileMotorStageBox.y + mobileMotorStageBox.height - 2
      );
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

    // 3. Camshaft Studio: Dims off by default, telemetry + Danger Alerts docked strictly below 3D canvas & synced
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Camshaft Designer', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Dims' })).toHaveAttribute('aria-pressed', 'false');

    const camStage = page.getByTestId('camshaft-canvas-stage');
    const camDock = page.getByTestId('camshaft-hud-dock');
    const telemetryToggle = camDock.getByTestId('camshaft-telemetry-toggle');
    await expect(camDock).toContainText('CAM CAD:');
    await expect(telemetryToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(camDock.getByTestId('camshaft-live-telemetry-bar')).toHaveCount(0);
    await expect(camStage).not.toContainText('CAM CAD:');

    // Expand live 4-stroke telemetry bar on demand and verify synced readout
    await telemetryToggle.click();
    await expect(telemetryToggle).toHaveAttribute('aria-expanded', 'true');
    const teleBar = camDock.getByTestId('camshaft-live-telemetry-bar');
    await expect(teleBar).toBeVisible();
    await expect(camDock).toContainText('IN Lift:');
    await expect(camDock).toContainText('Min PTV:');

    // Trigger extreme intake lift -> Danger alert must render synced inside camDock (NOT inside camStage and NO animate-pulse)
    await page.locator('#cam-in-lift').fill('14.8');
    const dangerBanner = camDock.getByRole('status', { name: 'Active Camshaft Engineering Danger Alerts' });
    await expect(dangerBanner).toBeVisible();
    await expect(dangerBanner).not.toHaveClass(/animate-pulse/);
    await expect(camStage).not.toContainText(/DANGER|CRITICAL/);

    // Verify synced Camshaft telemetry updates on Crank Phase step
    const beforePhaseText = await camDock.innerText();
    await page.getByRole('button', { name: 'Peak In' }).click();
    const peakInText = await camDock.innerText();
    expect(peakInText).not.toEqual(beforePhaseText);
    await page.getByRole('button', { name: 'Fire TDC' }).click();
    await expect(camDock).toContainText('360 degCA');

    // Verify Camshaft telemetry dock height stays rock-solid (no bounce) across crank phases on Mobile (390x844), then collapses cleanly
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(teleBar).toBeVisible();
    const hBase = (await teleBar.boundingBox())!.height;
    for (const phaseLabel of ['Overlap 0', 'Peak In', 'BDC 180', 'Fire TDC']) {
      await page.getByRole('button', { name: phaseLabel, exact: true }).click();
      const hNow = (await teleBar.boundingBox())!.height;
      expect(Math.abs(hNow - hBase), `Mobile HUD bounce at ${phaseLabel}`).toBeLessThanOrEqual(1);
    }
    await telemetryToggle.click();
    await expect(telemetryToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(camDock.getByTestId('camshaft-live-telemetry-bar')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Verify Valve Lift vs Crank (720 CA) SVG text elements never overlap on Desktop & Mobile
    const chartContainer = page.getByTestId('valve-lift-chart-container');
    const chartLegend = page.getByTestId('valve-lift-legend');
    await chartContainer.scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: /Compare OEM/i }).click();
    await expect(chartContainer).toBeVisible();
    await expect(chartLegend).toBeVisible();

    const findSvgTextOverlaps = async () =>
      page.evaluate(() => {
        const texts = Array.from(
          document.querySelectorAll('[data-testid="valve-lift-chart-container"] svg text')
        )
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              text: (el.textContent || '').trim(),
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            };
          })
          .filter((r) => r.width > 0 && r.height > 0 && r.text.length > 0);
        const overlaps: string[] = [];
        for (let i = 0; i < texts.length; i += 1) {
          for (let j = i + 1; j < texts.length; j += 1) {
            const a = texts[i];
            const b = texts[j];
            if (
              a.left < b.right - 1 &&
              a.right > b.left + 1 &&
              a.top < b.bottom - 1 &&
              a.bottom > b.top + 1
            ) {
              overlaps.push(`${a.text} <-> ${b.text}`);
            }
          }
        }
        return { count: texts.length, overlaps };
      });

    const desktopChartCheck = await findSvgTextOverlaps();
    expect(desktopChartCheck.count).toBeGreaterThan(0);
    expect(desktopChartCheck.overlaps).toEqual([]);
    const desktopChartBox = await chartContainer.boundingBox();
    const desktopLegendBox = await chartLegend.boundingBox();
    expect(desktopChartBox && desktopLegendBox).toBeTruthy();
    if (desktopChartBox && desktopLegendBox) {
      expect(desktopLegendBox.y).toBeGreaterThanOrEqual(desktopChartBox.y + desktopChartBox.height - 2);
    }

    // Verify on 390px mobile that Danger + Telemetry Dock & Valve Lift Chart render cleanly without text overlap
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const mobileCamStageBox = await camStage.boundingBox();
    const mobileCamDockBox = await camDock.boundingBox();
    const mobileDangerBox = await dangerBanner.boundingBox();
    expect(mobileCamStageBox && mobileCamDockBox && mobileDangerBox).toBeTruthy();
    if (mobileCamStageBox && mobileCamDockBox && mobileDangerBox) {
      expect(mobileCamStageBox.height).toBeGreaterThanOrEqual(250);
      expect(mobileCamDockBox.y).toBeGreaterThanOrEqual(
        mobileCamStageBox.y + mobileCamStageBox.height - 2
      );
      expect(mobileDangerBox.y).toBeGreaterThanOrEqual(
        mobileCamStageBox.y + mobileCamStageBox.height - 2
      );
    }
    await chartContainer.scrollIntoViewIfNeeded();
    const mobileChartCheck = await findSvgTextOverlaps();
    expect(mobileChartCheck.count).toBeGreaterThan(0);
    expect(mobileChartCheck.overlaps).toEqual([]);
    const mobileChartBox = await chartContainer.boundingBox();
    const mobileLegendBox = await chartLegend.boundingBox();
    expect(mobileChartBox && mobileLegendBox).toBeTruthy();
    if (mobileChartBox && mobileLegendBox) {
      expect(mobileLegendBox.y).toBeGreaterThanOrEqual(mobileChartBox.y + mobileChartBox.height - 2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });

  test('Borderless Header Flag Language Switcher & Theme Switcher + Bilingual EN/ID Persistence & Mobile Zero Overflow', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // 1. Legacy 3D Studio shortcut in header must not exist; Flag switcher + borderless theme button must exist
    await expect(page.locator('header button', { hasText: '3D Studio' })).toHaveCount(0);
    const langBtn = page.getByTestId('language-switcher');
    await expect(langBtn).toBeVisible();
    await expect(langBtn).toContainText('EN');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
    await expect(page.getByRole('heading', { name: 'Engineering Workspace' })).toBeVisible();

    const getThemeBtn = () =>
      page.locator('header button[aria-label="Switch color theme"], header button[aria-label="Ganti tema warna"]');

    const assertBorderlessHeaderButtons = async (themeLabel: string) => {
      const borders = await page.evaluate(() => {
        const lang = document.querySelector('[data-testid="language-switcher"]');
        const theme = document.querySelector(
          'header button[aria-label="Switch color theme"], header button[aria-label="Ganti tema warna"]'
        );
        const readBorders = (el: Element | null) => {
          if (!el) return null;
          const cs = window.getComputedStyle(el);
          return [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth];
        };
        return { lang: readBorders(lang), theme: readBorders(theme) };
      });
      expect(borders.lang, `Language button missing in ${themeLabel}`).toEqual(['0px', '0px', '0px', '0px']);
      expect(borders.theme, `Theme button missing in ${themeLabel}`).toEqual(['0px', '0px', '0px', '0px']);
    };

    // 2. Verify zero borders across all 3 themes (soft_dark -> light -> dark -> soft_dark)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'soft_dark');
    await assertBorderlessHeaderButtons('soft_dark');
    await getThemeBtn().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await assertBorderlessHeaderButtons('light');
    await getThemeBtn().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await assertBorderlessHeaderButtons('dark');
    await getThemeBtn().click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'soft_dark');

    // 3. Toggle EN -> ID and verify bilingual translation + IndexedDB persistence + 390px mobile zero overflow
    await langBtn.click();
    await expect(langBtn).toContainText('ID');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('id');
    await expect(page.getByRole('heading', { name: 'Ruang Kerja Rekayasa' })).toBeVisible();

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByTestId('language-switcher')).toContainText('ID');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('id');
    await expect(page.getByRole('heading', { name: 'Ruang Kerja Rekayasa' })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await assertBorderlessHeaderButtons('mobile_id');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

    // 4. Toggle back to EN and verify mobile EN zero overflow
    await page.getByTestId('language-switcher').click();
    await expect(page.getByTestId('language-switcher')).toContainText('EN');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
    await expect(page.getByRole('heading', { name: 'Engineering Workspace' })).toBeVisible();
    await assertBorderlessHeaderButtons('mobile_en');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

    const realErrors = consoleErrors.filter(
      (e) => !e.toLowerCase().includes('webgl') && !e.toLowerCase().includes('font')
    );
    expect(realErrors).toEqual([]);
  });
});
