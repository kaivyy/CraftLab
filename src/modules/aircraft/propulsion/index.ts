import type { AircraftDesignState, PropulsionUnitSpec } from '@/types/aircraft';
import type { ResultProvenance } from '@/types/engineering';
import { SCIENTIFIC_CONSTANTS } from '@/core/engineering/constants';

export interface PropulsionAnalysisSummary {
  totalInstalledMassGrams: number;
  totalRatedThrustN: number;
  thrustToWeightRatio: number;
  thrustPerUnitMassNPerKg: number;
  estimatedFullPowerBurnMlPerMin?: number;
  estimatedFullPowerDurationMin?: number;
  estimatedElectricalPowerW?: number;
  envelopeFitsRearFuselage: boolean;
  clearanceNotes: string[];
  provenance: ResultProvenance;
  safetyBoundaryNotice: string;
}

export function analyzePropulsionSpec(
  spec: PropulsionUnitSpec,
  aircraftTotalMassKg: number,
  fuselageWidthMm: number,
  fuselageHeightMm: number,
  engineSpacingMm: number,
  totalFuelCapacityMl: number
): PropulsionAnalysisSummary {
  const qty = Math.max(1, spec.quantity);
  const totalInstalledMassGrams = spec.unitMassGrams * qty;
  const totalRatedThrustN = spec.ratedThrustNewtons * qty;
  const weightN = Math.max(0.01, aircraftTotalMassKg) * SCIENTIFIC_CONSTANTS.STANDARD_GRAVITY.value;
  const thrustToWeightRatio = totalRatedThrustN / weightN;
  const thrustPerUnitMassNPerKg =
    spec.unitMassGrams > 0 ? spec.ratedThrustNewtons / (spec.unitMassGrams / 1000) : 0;

  const clearanceNotes: string[] = [];
  const requiredWidthMm =
    qty === 2 ? engineSpacingMm + spec.envelopeDiameterMm : spec.envelopeDiameterMm;
  const envelopeFitsRearFuselage =
    requiredWidthMm <= fuselageWidthMm * 1.05 && spec.envelopeDiameterMm <= fuselageHeightMm * 0.92;

  if (!envelopeFitsRearFuselage) {
    clearanceNotes.push(
      `Published engine envelope (${requiredWidthMm.toFixed(0)} mm lateral span, ${spec.envelopeDiameterMm} mm diameter) exceeds current rear fuselage allowance (${fuselageWidthMm} x ${fuselageHeightMm} mm).`
    );
  } else {
    clearanceNotes.push(
      `Published envelope clears nominal rear fuselage cross-section; maintain manufacturer intake (${spec.intakeClearanceMm} mm) and exhaust (${spec.exhaustClearanceMm} mm) clearances.`
    );
  }

  let estimatedFullPowerBurnMlPerMin: number | undefined;
  let estimatedFullPowerDurationMin: number | undefined;
  let estimatedElectricalPowerW: number | undefined;

  if (spec.type === 'micro_turbojet' && spec.fuelConsumptionMlPerMin && spec.fuelConsumptionMlPerMin > 0) {
    estimatedFullPowerBurnMlPerMin = spec.fuelConsumptionMlPerMin * qty;
    estimatedFullPowerDurationMin =
      totalFuelCapacityMl > 0 ? totalFuelCapacityMl / estimatedFullPowerBurnMlPerMin : 0;
  }

  if (spec.type === 'edf' && spec.nominalVoltageV && spec.maxCurrentA) {
    estimatedElectricalPowerW = spec.nominalVoltageV * spec.maxCurrentA * qty;
  }

  return {
    totalInstalledMassGrams,
    totalRatedThrustN,
    thrustToWeightRatio,
    thrustPerUnitMassNPerKg,
    estimatedFullPowerBurnMlPerMin,
    estimatedFullPowerDurationMin,
    estimatedElectricalPowerW,
    envelopeFitsRearFuselage,
    clearanceNotes,
    provenance: spec.provenance,
    safetyBoundaryNotice:
      'Commercial micro-turbojet entries represent certified integrated manufacturer subsystems only. CRAFTLAB does not generate combustion chamber, injector, ignition, rotor fabrication, or pressurized fuel plumbing instructions.',
  };
}

export function comparePropulsionSystems(
  state: AircraftDesignState,
  totalMassKg: number
): { primary: PropulsionAnalysisSummary; comparison: PropulsionAnalysisSummary } {
  const totalFuelMl = state.fuelTanks.reduce((s, t) => s + t.nominalCapacityMl, 0);
  const g = state.geometry;
  return {
    primary: analyzePropulsionSpec(
      state.propulsion,
      totalMassKg,
      g.fuselageWidthMm,
      g.fuselageHeightMm,
      g.engineSpacingMm,
      totalFuelMl
    ),
    comparison: analyzePropulsionSpec(
      state.comparisonPropulsion,
      totalMassKg,
      g.fuselageWidthMm,
      g.fuselageHeightMm,
      g.engineSpacingMm,
      totalFuelMl
    ),
  };
}
