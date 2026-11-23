import type { AircraftDesignState, FuelTankPlacement, MassComponentItem } from '@/types/aircraft';
import type { ResultProvenance } from '@/types/engineering';

export interface FuelScenarioCG {
  label: string;
  fillFraction: number;
  fuelMassGrams: number;
  totalMassGrams: number;
  cgXMm: number;
  cgYMm: number;
  cgZMm: number;
  withinUserReference: boolean;
}

export interface WeightBalanceResult {
  dryMassGrams: number;
  currentFuelMassGrams: number;
  totalMassGrams: number;
  totalMassKg: number;
  cgMm: { x: number; y: number; z: number };
  cgPercentLength: number;
  withinUserReference: boolean;
  lateralOffsetMm: number;
  categoryBreakdown: Array<{ category: string; massGrams: number; sharePct: number }>;
  componentContributions: Array<{
    id: string;
    name: string;
    massGrams: number;
    momentXKgMm: number;
    cgSensitivityMmPer100g: number;
  }>;
  fuelScenarios: FuelScenarioCG[];
  provenance: ResultProvenance;
  safetyNotice: string;
}

export function computeTankFluidMassGrams(tank: FuelTankPlacement, fillFraction = tank.fillFraction): number {
  // 1 mL = 1e-6 m^3; mass (kg) = density (kg/m^3) * volume (m^3); * 1000 -> grams = density * mL / 1000
  const clampedFill = Math.max(0, Math.min(1, fillFraction));
  return (tank.nominalCapacityMl * clampedFill * tank.fluidDensityKgM3) / 1000;
}

function computeCGFromList(items: Array<{ massGrams: number; xMm: number; yMm: number; zMm: number }>) {
  let totalMass = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (const item of items) {
    if (item.massGrams <= 0) continue;
    totalMass += item.massGrams;
    mx += item.massGrams * item.xMm;
    my += item.massGrams * item.yMm;
    mz += item.massGrams * item.zMm;
  }
  if (totalMass <= 0) {
    return { totalMassGrams: 0, x: 0, y: 0, z: 0 };
  }
  return {
    totalMassGrams: totalMass,
    x: mx / totalMass,
    y: my / totalMass,
    z: mz / totalMass,
  };
}

export function computeWeightAndBalance(state: AircraftDesignState): WeightBalanceResult {
  // Separate non-fuel components (or dry tank structures) from dynamic fluid masses
  const nonFluidItems: MassComponentItem[] = state.massItems.filter((item) => item.category !== 'fuel');
  const dryTankItems = state.fuelTanks.map((tank) => ({
    id: `${tank.id}_dry`,
    name: `${tank.name} (Dry Container)`,
    category: 'fuel' as const,
    massGrams: tank.dryMassGrams,
    xMm: tank.xMm,
    yMm: tank.yMm,
    zMm: tank.zMm,
  }));

  const currentFluidItems = state.fuelTanks.map((tank) => ({
    id: `${tank.id}_fluid`,
    name: `${tank.name} (Fluid @ ${Math.round(tank.fillFraction * 100)}%)`,
    category: 'fuel' as const,
    massGrams: computeTankFluidMassGrams(tank),
    xMm: tank.xMm,
    yMm: tank.yMm,
    zMm: tank.zMm,
  }));

  const dryPool = [...nonFluidItems, ...dryTankItems];
  const currentPool = [...dryPool, ...currentFluidItems];

  const dryCg = computeCGFromList(dryPool);
  const currentCg = computeCGFromList(currentPool);
  const currentFuelMassGrams = currentFluidItems.reduce((s, f) => s + f.massGrams, 0);

  const { forwardLimitXMm, aftLimitXMm } = state.cgReferenceRegionMm;
  const withinUserReference =
    currentCg.totalMassGrams > 0 &&
    currentCg.x >= forwardLimitXMm &&
    currentCg.x <= aftLimitXMm;

  // Category breakdown
  const catTotals = new Map<string, number>();
  for (const item of currentPool) {
    catTotals.set(item.category, (catTotals.get(item.category) ?? 0) + item.massGrams);
  }
  const categoryBreakdown = Array.from(catTotals.entries())
    .map(([category, massGrams]) => ({
      category,
      massGrams,
      sharePct: currentCg.totalMassGrams > 0 ? (massGrams / currentCg.totalMassGrams) * 100 : 0,
    }))
    .sort((a, b) => b.massGrams - a.massGrams);

  // CG sensitivity: shift in CG X (mm) if +100 g is added at each component's X position
  const componentContributions = currentPool.map((item) => {
    const newTotal = currentCg.totalMassGrams + 100;
    const shiftedX =
      newTotal > 0 ? (currentCg.totalMassGrams * currentCg.x + 100 * item.xMm) / newTotal : 0;
    return {
      id: item.id,
      name: item.name,
      massGrams: item.massGrams,
      momentXKgMm: (item.massGrams / 1000) * item.xMm,
      cgSensitivityMmPer100g: shiftedX - currentCg.x,
    };
  });

  // Fuel mass scenario sweep (100%, 75%, 50%, 25%, 0% dry)
  const fillSteps = [
    { label: 'Full (100%)', frac: 1.0 },
    { label: '75% Remaining', frac: 0.75 },
    { label: 'Half (50%)', frac: 0.5 },
    { label: 'Reserve (25%)', frac: 0.25 },
    { label: 'Dry (0%)', frac: 0.0 },
  ];

  const fuelScenarios: FuelScenarioCG[] = fillSteps.map((step) => {
    const fluidAtStep = state.fuelTanks.map((tank) => ({
      massGrams: computeTankFluidMassGrams(tank, step.frac),
      xMm: tank.xMm,
      yMm: tank.yMm,
      zMm: tank.zMm,
    }));
    const fuelMassGrams = fluidAtStep.reduce((s, f) => s + f.massGrams, 0);
    const res = computeCGFromList([...dryPool, ...fluidAtStep]);
    return {
      label: step.label,
      fillFraction: step.frac,
      fuelMassGrams,
      totalMassGrams: res.totalMassGrams,
      cgXMm: res.x,
      cgYMm: res.y,
      cgZMm: res.z,
      withinUserReference: res.x >= forwardLimitXMm && res.x <= aftLimitXMm,
    };
  });

  return {
    dryMassGrams: dryCg.totalMassGrams,
    currentFuelMassGrams,
    totalMassGrams: currentCg.totalMassGrams,
    totalMassKg: currentCg.totalMassGrams / 1000,
    cgMm: { x: currentCg.x, y: currentCg.y, z: currentCg.z },
    cgPercentLength:
      state.geometry.overallLengthMm > 0
        ? (currentCg.x / state.geometry.overallLengthMm) * 100
        : 0,
    withinUserReference,
    lateralOffsetMm: currentCg.z,
    categoryBreakdown,
    componentContributions,
    fuelScenarios,
    provenance: 'theoretical',
    safetyNotice:
      'CG position alone does not certify longitudinal or lateral flight stability. Validate neutral point and static margin against aircraft-specific aerodynamic data and physical balance checks.',
  };
}
