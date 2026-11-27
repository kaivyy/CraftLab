import type { ElectricalComponentSpec, ElectricalConnection } from '@/types/aircraft';
import type { ResultProvenance } from '@/types/engineering';

export interface ElectricalWarning {
  severity: 'warning' | 'error';
  componentId?: string;
  connectionId?: string;
  message: string;
}

export interface ElectricalSystemSummary {
  totalContinuousCurrentA: number;
  totalPeakCurrentA: number;
  totalContinuousPowerW: number;
  totalPeakPowerW: number;
  totalBatteryEnergyWh: number;
  totalBatteryCapacityMah: number;
  estimatedOperatingMinutes80Pct: number;
  totalElectricalMassGrams: number;
  warnings: ElectricalWarning[];
  provenance: ResultProvenance;
  safetyBoundaryNotice: string;
}

export function analyzeElectricalSystem(
  components: ElectricalComponentSpec[],
  connections: ElectricalConnection[]
): ElectricalSystemSummary {
  const compMap = new Map(components.map((c) => [c.id, c]));
  const warnings: ElectricalWarning[] = [];

  let totalContinuousCurrentA = 0;
  let totalPeakCurrentA = 0;
  let totalContinuousPowerW = 0;
  let totalPeakPowerW = 0;
  let totalBatteryEnergyWh = 0;
  let totalBatteryCapacityMah = 0;
  let totalBatteryPeakRatingA = 0;
  let totalElectricalMassGrams = 0;

  for (const c of components) {
    totalElectricalMassGrams += c.massGrams;

    if (c.kind === 'battery') {
      const mah = c.capacityMah ?? 0;
      totalBatteryCapacityMah += mah;
      totalBatteryEnergyWh += (c.nominalVoltageV * mah) / 1000;
      totalBatteryPeakRatingA += Math.max(0, c.peakCurrentA);
    } else if (c.kind !== 'power_distribution' && c.kind !== 'voltage_regulator') {
      totalContinuousCurrentA += c.continuousCurrentA;
      totalPeakCurrentA += c.peakCurrentA;
      totalContinuousPowerW += c.nominalVoltageV * c.continuousCurrentA;
      totalPeakPowerW += c.nominalVoltageV * c.peakCurrentA;
    }

    if (c.nominalVoltageV < c.minVoltageV || c.nominalVoltageV > c.maxVoltageV) {
      warnings.push({
        severity: 'error',
        componentId: c.id,
        message: `${c.name}: nominal voltage (${c.nominalVoltageV} V) is outside rated range (${c.minVoltageV} to ${c.maxVoltageV} V).`,
      });
    }

    if (c.peakCurrentA < c.continuousCurrentA) {
      warnings.push({
        severity: 'warning',
        componentId: c.id,
        message: `${c.name}: peak current (${c.peakCurrentA} A) is lower than continuous current (${c.continuousCurrentA} A).`,
      });
    }
  }

  const checkedSources = new Set<string>();
  for (const conn of connections) {
    const src = compMap.get(conn.fromId);
    const dst = compMap.get(conn.toId);
    if (!src || !dst) continue;

    if (conn.busVoltageV < dst.minVoltageV || conn.busVoltageV > dst.maxVoltageV) {
      warnings.push({
        severity: 'error',
        connectionId: conn.id,
        componentId: dst.id,
        message: `Voltage mismatch on "${conn.busLabel}": bus supplies ${conn.busVoltageV} V, but ${dst.name} is rated for ${dst.minVoltageV} to ${dst.maxVoltageV} V.`,
      });
    }

    if (
      (src.kind === 'voltage_regulator' || src.kind === 'power_distribution') &&
      !checkedSources.has(src.id)
    ) {
      checkedSources.add(src.id);
      const downstreamPeak = connections
        .filter((c) => c.fromId === src.id)
        .reduce((sum, c) => sum + (compMap.get(c.toId)?.peakCurrentA ?? 0), 0);
      if (downstreamPeak > src.peakCurrentA && src.peakCurrentA > 0) {
        warnings.push({
          severity: 'warning',
          componentId: src.id,
          message: `${src.name}: combined downstream peak load (${downstreamPeak.toFixed(1)} A) exceeds component peak rating (${src.peakCurrentA.toFixed(1)} A).`,
        });
      }
    }
  }

  if (totalBatteryPeakRatingA > 0 && totalPeakCurrentA > totalBatteryPeakRatingA) {
    warnings.push({
      severity: 'warning',
      message: `Combined peak load (${totalPeakCurrentA.toFixed(1)} A) exceeds total battery max peak discharge rating (${totalBatteryPeakRatingA.toFixed(1)} A).`,
    });
  }

  const usableWh = totalBatteryEnergyWh * 0.8;
  const estimatedOperatingMinutes80Pct =
    totalContinuousPowerW > 0 ? (usableWh / totalContinuousPowerW) * 60 : 0;

  return {
    totalContinuousCurrentA,
    totalPeakCurrentA,
    totalContinuousPowerW,
    totalPeakPowerW,
    totalBatteryEnergyWh,
    totalBatteryCapacityMah,
    estimatedOperatingMinutes80Pct,
    totalElectricalMassGrams,
    warnings,
    provenance: 'theoretical',
    safetyBoundaryNotice:
      'Logical avionics and low-voltage RC architecture analysis only. Does not generate high-current turbine ignition or fuel-system wiring installation instructions; follow certified engine ECU documentation.',
  };
}
