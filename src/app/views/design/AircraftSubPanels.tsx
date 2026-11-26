import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  AircraftDesignState,
  ElectricalComponentKind,
  MassComponentItem,
  PropulsionSystemType,
} from '@/types/aircraft';
import { useAppStore } from '@/stores/useAppStore';
import { computeWeightAndBalance, computeTankFluidMassGrams } from '@/modules/aircraft/weight-balance';
import { comparePropulsionSystems } from '@/modules/aircraft/propulsion';
import { analyzeElectricalSystem } from '@/modules/aircraft/electrical';
import {
  buildExternalFEAAdapterStub,
  compareSparMaterials,
  computePreliminarySparAnalysis,
} from '@/modules/aircraft/structures';
import {
  AlertBanner,
  FitStatusBadge,
  MetricCell,
  NumberInputRow,
  Panel,
  ProvenanceTag,
  ResetButton,
} from '@/components/ui/CadPrimitives';
import { EngineeringChart } from '@/components/charts/EngineeringChart';

export function WeightBalanceSubPanel({ aircraft }: { aircraft: AircraftDesignState }) {
  const { updateActiveAircraft, resetAircraftSection } = useAppStore();
  const wb = computeWeightAndBalance(aircraft);
  const [newName, setNewName] = useState('');
  const [newMass, setNewMass] = useState(120);
  const [newX, setNewX] = useState(900);

  const addMassItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const item: MassComponentItem = {
      id: `mass_${Date.now()}`,
      name: newName.trim(),
      category: 'payload',
      massGrams: newMass,
      xMm: newX,
      yMm: 0,
      zMm: 0,
      referenceSource: 'User-entered component mass',
      measurementStatus: 'user_defined',
      provenance: 'empirical',
    };
    updateActiveAircraft((curr) => ({ ...curr, massItems: [...curr.massItems, item] }));
    setNewName('');
  };

  return (
    <div className="space-y-4">
      <AlertBanner
        tone="warning"
        title="Stability Verification Boundary"
        message={wb.safetyNotice}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <MetricCell
          label="Total Takeoff Mass"
          value={wb.totalMassKg.toFixed(3)}
          unit="kg"
          subtext={`${wb.totalMassGrams.toFixed(0)} g (Dry ${wb.dryMassGrams.toFixed(0)} g)`}
          provenance="theoretical"
        />
        <MetricCell
          label="Center of Gravity X"
          value={wb.cgMm.x.toFixed(1)}
          unit="mm"
          status={wb.withinUserReference ? 'ok' : 'warning'}
          subtext={`${wb.cgPercentLength.toFixed(1)}% of length`}
          provenance="theoretical"
        />
        <MetricCell
          label="CG Y (Vertical)"
          value={wb.cgMm.y.toFixed(1)}
          unit="mm"
          subtext="Datum centerline Y = 0"
          provenance="theoretical"
        />
        <MetricCell
          label="CG Z (Lateral)"
          value={wb.cgMm.z.toFixed(2)}
          unit="mm"
          status={Math.abs(wb.lateralOffsetMm) < 3 ? 'ok' : 'warning'}
          subtext="Centerline Z = 0"
          provenance="theoretical"
        />
      </div>

      {/* User-defined CG reference window */}
      <Panel
        title="User-Defined CG Reference Region"
        subtitle={aircraft.cgReferenceRegionMm.sourceNote}
        action={
          <div className="flex items-center gap-1.5">
            <FitStatusBadge
              status={wb.withinUserReference ? 'optimal' : 'critical'}
              text={wb.withinUserReference ? 'IN CG WINDOW' : 'OUT OF CG'}
            />
            <ResetButton
              title="Reset weight & balance to scientific baseline"
              onClick={() => resetAircraftSection('weight_balance')}
            />
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <NumberInputRow
            id="cg-ref-fwd"
            label="Forward Reference Limit X"
            value={aircraft.cgReferenceRegionMm.forwardLimitXMm}
            unit="mm"
            min={200}
            max={aircraft.geometry.overallLengthMm}
            onChange={(val) =>
              updateActiveAircraft((c) => ({
                ...c,
                cgReferenceRegionMm: { ...c.cgReferenceRegionMm, forwardLimitXMm: val },
              }))
            }
          />
          <NumberInputRow
            id="cg-ref-aft"
            label="Aft Reference Limit X"
            value={aircraft.cgReferenceRegionMm.aftLimitXMm}
            unit="mm"
            min={200}
            max={aircraft.geometry.overallLengthMm}
            onChange={(val) =>
              updateActiveAircraft((c) => ({
                ...c,
                cgReferenceRegionMm: { ...c.cgReferenceRegionMm, aftLimitXMm: val },
              }))
            }
          />
        </div>
      </Panel>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <EngineeringChart
          title="How much mass (g) does each subsystem contribute?"
          type="bar"
          xLabel="Subsystem"
          yLabel="Mass (g)"
          data={wb.categoryBreakdown.map((c) => ({
            x: c.category,
            label: c.category,
            y: Math.round(c.massGrams),
          }))}
        />
        <EngineeringChart
          title="How does CG X (mm) shift as fuel burns from 100% to 0%?"
          type="line"
          xLabel="Fuel Remaining (%)"
          yLabel="CG X (mm)"
          data={wb.fuelScenarios.map((s) => ({
            x: Math.round(s.fillFraction * 100),
            y: Number(s.cgXMm.toFixed(2)),
          }))}
        />
      </div>

      {/* Component Mass Table */}
      <Panel title="Component Mass & CG Sensitivity Table" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#292929] bg-[#141414] text-[#A1A1AA]">
                <th className="py-2 px-3 font-medium">Component</th>
                <th className="py-2 px-2 font-medium">Mass (g)</th>
                <th className="py-2 px-2 font-medium">X (mm)</th>
                <th className="py-2 px-2 font-medium">Z (mm)</th>
                <th className="py-2 px-2 font-medium">Status</th>
                <th className="py-2 px-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#292929]">
              {aircraft.massItems.map((item) => (
                <tr key={item.id} className="hover:bg-[#171717]">
                  <td className="py-1.5 px-3">
                    <div className="font-medium text-[#F5F5F5]">{item.name}</div>
                    <div className="text-2xs text-[#A1A1AA]">{item.referenceSource}</div>
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      aria-label={`${item.name} mass grams`}
                      type="number"
                      value={item.massGrams}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isFinite(v) || v < 0) return;
                        updateActiveAircraft((c) => ({
                          ...c,
                          massItems: c.massItems.map((m) =>
                            m.id === item.id ? { ...m, massGrams: v } : m
                          ),
                        }));
                      }}
                      className="w-20 bg-[#080808] border border-[#292929] rounded-[2px] px-1.5 py-1 font-mono-num text-right text-[#F5F5F5]"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      aria-label={`${item.name} X position mm`}
                      type="number"
                      value={item.xMm}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (!Number.isFinite(v)) return;
                        updateActiveAircraft((c) => ({
                          ...c,
                          massItems: c.massItems.map((m) =>
                            m.id === item.id ? { ...m, xMm: v } : m
                          ),
                        }));
                      }}
                      className="w-20 bg-[#080808] border border-[#292929] rounded-[2px] px-1.5 py-1 font-mono-num text-right text-[#F5F5F5]"
                    />
                  </td>
                  <td className="py-1.5 px-2 font-mono-num text-[#D4D4D4]">{item.zMm}</td>
                  <td className="py-1.5 px-2">
                    <ProvenanceTag provenance={item.provenance} compact />
                  </td>
                  <td className="py-1.5 px-2">
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() =>
                        updateActiveAircraft((c) => ({
                          ...c,
                          massItems: c.massItems.filter((m) => m.id !== item.id),
                        }))
                      }
                      className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center text-[#EF5350] hover:bg-[#1E1E1E] rounded-[2px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form onSubmit={addMassItem} className="p-3 border-t border-[#292929] flex flex-wrap items-end gap-2 bg-[#0D0D0D]">
          <div className="flex-1 min-w-[160px]">
            <label htmlFor="wb-new-name" className="block text-caption text-[#A1A1AA] mb-1">
              Add Component Name
            </label>
            <input
              id="wb-new-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Nose Ballast / Telemetry Pack"
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
            />
          </div>
          <div className="w-24">
            <label htmlFor="wb-new-mass" className="block text-caption text-[#A1A1AA] mb-1">
              Mass (g)
            </label>
            <input
              id="wb-new-mass"
              type="number"
              value={newMass}
              onChange={(e) => setNewMass(Number(e.target.value))}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-xs text-[#F5F5F5]"
            />
          </div>
          <div className="w-24">
            <label htmlFor="wb-new-x" className="block text-caption text-[#A1A1AA] mb-1">
              X Pos (mm)
            </label>
            <input
              id="wb-new-x"
              type="number"
              value={newX}
              onChange={(e) => setNewX(Number(e.target.value))}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-xs text-[#F5F5F5]"
            />
          </div>
          <button
            type="submit"
            className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </form>
      </Panel>
    </div>
  );
}

export function PropulsionSubPanel({ aircraft }: { aircraft: AircraftDesignState }) {
  const { updateActiveAircraft, resetAircraftSection, setViewport, setDesignSubTab } = useAppStore();
  const wb = computeWeightAndBalance(aircraft);
  const { primary, comparison } = comparePropulsionSystems(aircraft, wb.totalMassKg);
  const p = aircraft.propulsion;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#111111] border border-[#292929] rounded-[3px] px-3 py-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-[#F5F5F5]">3D Jet Engine Explorers:</span>
          <button
            type="button"
            onClick={() => {
              setViewport({ modelSource: 'f110_turbofan', engineCutaway: true });
              setDesignSubTab('geometry');
            }}
            className="min-h-[34px] px-2.5 py-1 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
          >
            Open F110-GE-129 Full 3D Engine
          </button>
          <button
            type="button"
            onClick={() => {
              setViewport({ modelSource: 'simple_microjet', engineCutaway: true });
              setDesignSubTab('geometry');
            }}
            className="min-h-[34px] px-2.5 py-1 bg-[#171717] border border-[#FF9B45]/60 text-[#FF9B45] font-medium text-xs rounded-[2px]"
          >
            Open Simple Single-Spool Micro-Jet 3D
          </button>
        </div>
        <ResetButton
          title="Reset propulsion specification to baseline"
          onClick={() => resetAircraftSection('propulsion')}
        />
      </div>

      <AlertBanner
        tone="info"
        title="Certified Commercial Subsystem Policy"
        message={primary.safetyBoundaryNotice}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <MetricCell
          label="Total Rated Thrust"
          value={primary.totalRatedThrustN.toFixed(1)}
          unit="N"
          subtext={`${p.quantity}x ${p.ratedThrustNewtons} N`}
          provenance={p.provenance}
        />
        <MetricCell
          label="Thrust-to-Weight"
          value={primary.thrustToWeightRatio.toFixed(2)}
          unit=": 1"
          status={primary.thrustToWeightRatio >= 0.8 ? 'ok' : 'warning'}
          subtext={`At ${wb.totalMassKg.toFixed(2)} kg takeoff`}
          provenance="theoretical"
        />
        <MetricCell
          label="Installed Propulsion Mass"
          value={(primary.totalInstalledMassGrams / 1000).toFixed(2)}
          unit="kg"
          subtext={`${primary.thrustPerUnitMassNPerKg.toFixed(1)} N/kg`}
          provenance={p.provenance}
        />
        <MetricCell
          label="Envelope Clearance"
          value={primary.envelopeFitsRearFuselage ? 'CLEAR' : 'CHECK'}
          status={primary.envelopeFitsRearFuselage ? 'ok' : 'error'}
          subtext={`${p.envelopeDiameterMm} mm dia x ${p.envelopeLengthMm} mm`}
          provenance="theoretical"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Primary Installed Propulsion Specification" action={<ProvenanceTag provenance={p.provenance} compact />}>
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="prop-type" className="block text-caption text-[#A1A1AA] mb-1">
                  Subsystem Category
                </label>
                <select
                  id="prop-type"
                  value={p.type}
                  onChange={(e) =>
                    updateActiveAircraft((c) => ({
                      ...c,
                      propulsion: { ...c.propulsion, type: e.target.value as PropulsionSystemType },
                    }))
                  }
                  className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 text-[#F5F5F5]"
                >
                  <option value="micro_turbojet">Commercial Micro Turbojet</option>
                  <option value="edf">Electric Ducted Fan (EDF)</option>
                </select>
              </div>
              <div>
                <label htmlFor="prop-qty" className="block text-caption text-[#A1A1AA] mb-1">
                  Engine Count
                </label>
                <select
                  id="prop-qty"
                  value={p.quantity}
                  onChange={(e) =>
                    updateActiveAircraft((c) => ({
                      ...c,
                      propulsion: { ...c.propulsion, quantity: Number(e.target.value) },
                    }))
                  }
                  className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 text-[#F5F5F5]"
                >
                  <option value={1}>1 (Single)</option>
                  <option value={2}>2 (Twin F-22 Config)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="prop-mfg" className="block text-caption text-[#A1A1AA] mb-1">
                  Manufacturer
                </label>
                <input
                  id="prop-mfg"
                  type="text"
                  value={p.manufacturer}
                  onChange={(e) =>
                    updateActiveAircraft((c) => ({
                      ...c,
                      propulsion: { ...c.propulsion, manufacturer: e.target.value },
                    }))
                  }
                  className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 text-[#F5F5F5]"
                />
              </div>
              <div>
                <label htmlFor="prop-model" className="block text-caption text-[#A1A1AA] mb-1">
                  Engine Model
                </label>
                <input
                  id="prop-model"
                  type="text"
                  value={p.model}
                  onChange={(e) =>
                    updateActiveAircraft((c) => ({
                      ...c,
                      propulsion: { ...c.propulsion, model: e.target.value },
                    }))
                  }
                  className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 text-[#F5F5F5]"
                />
              </div>
            </div>

            <NumberInputRow
              id="prop-thrust"
              label="Published Rated Thrust (per unit)"
              value={p.ratedThrustNewtons}
              unit="N"
              min={5}
              max={250}
              step={1}
              onChange={(v) =>
                updateActiveAircraft((c) => ({
                  ...c,
                  propulsion: { ...c.propulsion, ratedThrustNewtons: v },
                }))
              }
            />
            <NumberInputRow
              id="prop-mass"
              label="Published Unit Mass"
              value={p.unitMassGrams}
              unit="g"
              min={80}
              max={3000}
              step={5}
              onChange={(v) =>
                updateActiveAircraft((c) => ({
                  ...c,
                  propulsion: { ...c.propulsion, unitMassGrams: v },
                }))
              }
            />
            <NumberInputRow
              id="prop-dia"
              label="Published Envelope Diameter"
              value={p.envelopeDiameterMm}
              unit="mm"
              min={40}
              max={150}
              step={1}
              onChange={(v) =>
                updateActiveAircraft((c) => ({
                  ...c,
                  propulsion: { ...c.propulsion, envelopeDiameterMm: v },
                }))
              }
            />
            {p.type === 'micro_turbojet' && (
              <NumberInputRow
                id="prop-burn"
                label="Published Max Fuel Burn (per unit)"
                value={p.fuelConsumptionMlPerMin ?? 150}
                unit="mL/m"
                min={30}
                max={700}
                step={5}
                onChange={(v) =>
                  updateActiveAircraft((c) => ({
                    ...c,
                    propulsion: { ...c.propulsion, fuelConsumptionMlPerMin: v },
                  }))
                }
              />
            )}

            <div className="bg-[#171717] border border-[#292929] p-2.5 rounded-[2px] space-y-1 text-caption text-[#D4D4D4]">
              <div>
                <span className="text-[#A1A1AA]">Clearance Note: </span>
                {primary.clearanceNotes[0]}
              </div>
              <div>
                <span className="text-[#A1A1AA]">Electrical: </span>
                {p.electricalRequirementNote}
              </div>
              <div>
                <span className="text-[#A1A1AA]">Operating Limits: </span>
                {p.operatingLimitsNote}
              </div>
            </div>
          </div>
        </Panel>

        {/* Micro Turbojet vs EDF Comparison */}
        <Panel title="Manufacturer-Spec Comparison: Micro Turbojet vs. EDF">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#292929] text-[#A1A1AA]">
                  <th className="py-2 pr-2 font-medium">Metric</th>
                  <th className="py-2 px-2 font-medium text-[#00D9FF]">Primary ({p.type === 'micro_turbojet' ? 'Turbojet' : 'EDF'})</th>
                  <th className="py-2 pl-2 font-medium text-[#FF9B45]">Alternative ({aircraft.comparisonPropulsion.type === 'edf' ? 'EDF' : 'Turbojet'})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292929] font-mono-num">
                <tr>
                  <td className="py-2 pr-2 font-sans text-[#D4D4D4]">Model</td>
                  <td className="py-2 px-2 text-[#F5F5F5]">{p.model}</td>
                  <td className="py-2 pl-2 text-[#F5F5F5]">{aircraft.comparisonPropulsion.model}</td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans text-[#D4D4D4]">Total Thrust</td>
                  <td className="py-2 px-2 text-[#F5F5F5]">{primary.totalRatedThrustN.toFixed(1)} N</td>
                  <td className="py-2 pl-2 text-[#F5F5F5]">{comparison.totalRatedThrustN.toFixed(1)} N</td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans text-[#D4D4D4]">Thrust / Weight</td>
                  <td className="py-2 px-2 text-[#00D9FF]">{primary.thrustToWeightRatio.toFixed(2)}:1</td>
                  <td className="py-2 pl-2 text-[#FF9B45]">{comparison.thrustToWeightRatio.toFixed(2)}:1</td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans text-[#D4D4D4]">Propulsion Mass</td>
                  <td className="py-2 px-2">{primary.totalInstalledMassGrams} g</td>
                  <td className="py-2 pl-2">{comparison.totalInstalledMassGrams} g</td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans text-[#D4D4D4]">Full-Power Endurance / Power</td>
                  <td className="py-2 px-2">
                    {primary.estimatedFullPowerDurationMin
                      ? `${primary.estimatedFullPowerDurationMin.toFixed(1)} min @ WOT`
                      : `${primary.estimatedElectricalPowerW?.toFixed(0) ?? 0} W`}
                  </td>
                  <td className="py-2 pl-2">
                    {comparison.estimatedElectricalPowerW
                      ? `${comparison.estimatedElectricalPowerW.toFixed(0)} W`
                      : `${comparison.estimatedFullPowerDurationMin?.toFixed(1) ?? 0} min`}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans text-[#D4D4D4]">Envelope Fit</td>
                  <td className="py-2 px-2">{primary.envelopeFitsRearFuselage ? 'Fits' : 'Check Width'}</td>
                  <td className="py-2 pl-2">{comparison.envelopeFitsRearFuselage ? 'Fits' : 'Check Width'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function FuelSystemSubPanel({ aircraft }: { aircraft: AircraftDesignState }) {
  const { updateActiveAircraft, resetAircraftSection } = useAppStore();
  const wb = computeWeightAndBalance(aircraft);
  const totalCapMl = aircraft.fuelTanks.reduce((s, t) => s + t.nominalCapacityMl, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <FitStatusBadge
          status={wb.fuelScenarios.every((s) => s.withinUserReference) ? 'optimal' : 'over'}
          text={wb.fuelScenarios.every((s) => s.withinUserReference) ? 'ALL FUEL STATES OPTIMAL' : 'CHECK CG SHIFT'}
        />
        <ResetButton
          title="Reset fuel tanks and fill levels to baseline"
          onClick={() => resetAircraftSection('fuel')}
        />
      </div>
      <AlertBanner
        tone="info"
        title="Mass-Distribution & Envelope Visualization Scope"
        message="Fuel system workspace models tank placement, nominal volume, fluid mass scenarios, and longitudinal CG shifts under uniform depletion assumptions. Does not generate tank construction instructions, injector designs, pressure specs, or operational plumbing diagrams."
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <MetricCell label="Total Nominal Capacity" value={String(totalCapMl)} unit="mL" provenance="manufacturer_spec" />
        <MetricCell label="Current Fuel Mass" value={wb.currentFuelMassGrams.toFixed(0)} unit="g" provenance="theoretical" />
        <MetricCell
          label="Full to Dry CG Shift"
          value={(
            Math.max(...wb.fuelScenarios.map((s) => s.cgXMm)) -
            Math.min(...wb.fuelScenarios.map((s) => s.cgXMm))
          ).toFixed(2)}
          unit="mm"
          provenance="theoretical"
        />
        <MetricCell
          label="All Scenarios In Window"
          value={wb.fuelScenarios.every((s) => s.withinUserReference) ? 'YES' : 'REVIEW'}
          status={wb.fuelScenarios.every((s) => s.withinUserReference) ? 'ok' : 'warning'}
          provenance="theoretical"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {aircraft.fuelTanks.map((tank) => {
          const fluidMass = computeTankFluidMassGrams(tank);
          return (
            <Panel
              key={tank.id}
              title={tank.name}
              subtitle={tank.manufacturerRef}
              action={<ProvenanceTag provenance={tank.provenance} compact />}
            >
              <div className="space-y-2.5">
                <NumberInputRow
                  id={`tank-fill-${tank.id}`}
                  label="Simulated Fill Level"
                  value={Math.round(tank.fillFraction * 100)}
                  unit="%"
                  min={0}
                  max={100}
                  step={5}
                  onChange={(pct) =>
                    updateActiveAircraft((c) => ({
                      ...c,
                      fuelTanks: c.fuelTanks.map((t) =>
                        t.id === tank.id ? { ...t, fillFraction: pct / 100 } : t
                      ),
                    }))
                  }
                />
                <NumberInputRow
                  id={`tank-x-${tank.id}`}
                  label="Longitudinal Position X"
                  value={tank.xMm}
                  unit="mm"
                  min={400}
                  max={1500}
                  step={5}
                  onChange={(val) =>
                    updateActiveAircraft((c) => ({
                      ...c,
                      fuelTanks: c.fuelTanks.map((t) =>
                        t.id === tank.id ? { ...t, xMm: val } : t
                      ),
                    }))
                  }
                />
                <NumberInputRow
                  id={`tank-cap-${tank.id}`}
                  label="Nominal Volume"
                  value={tank.nominalCapacityMl}
                  unit="mL"
                  min={100}
                  max={3500}
                  step={50}
                  onChange={(val) =>
                    updateActiveAircraft((c) => ({
                      ...c,
                      fuelTanks: c.fuelTanks.map((t) =>
                        t.id === tank.id ? { ...t, nominalCapacityMl: val } : t
                      ),
                    }))
                  }
                />
                <div className="text-xs font-mono-num text-[#A1A1AA] pt-1 border-t border-[#292929] flex justify-between">
                  <span>Dry: {tank.dryMassGrams} g</span>
                  <span className="text-[#00D9FF]">Fluid Mass: {fluidMass.toFixed(0)} g</span>
                  <span>Density: {tank.fluidDensityKgM3} kg/m^3</span>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>

      <Panel title="Fuel Depletion CG Scenario Table" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse font-mono-num">
            <thead>
              <tr className="border-b border-[#292929] bg-[#141414] text-[#A1A1AA] font-sans">
                <th className="py-2 px-3">Scenario</th>
                <th className="py-2 px-2">Fuel Mass</th>
                <th className="py-2 px-2">Total Mass</th>
                <th className="py-2 px-2">CG X</th>
                <th className="py-2 px-2">User CG Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#292929]">
              {wb.fuelScenarios.map((sc) => (
                <tr key={sc.label}>
                  <td className="py-2 px-3 font-sans text-[#F5F5F5]">{sc.label}</td>
                  <td className="py-2 px-2">{sc.fuelMassGrams.toFixed(0)} g</td>
                  <td className="py-2 px-2">{(sc.totalMassGrams / 1000).toFixed(3)} kg</td>
                  <td className="py-2 px-2 text-[#00D9FF]">{sc.cgXMm.toFixed(1)} mm</td>
                  <td className="py-2 px-2">
                    <span className={sc.withinUserReference ? 'text-[#28C78A]' : 'text-[#F2B84B]'}>
                      {sc.withinUserReference ? 'Inside Window' : 'Outside Window'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

export function ElectricalSubPanel({ aircraft }: { aircraft: AircraftDesignState }) {
  const { updateActiveAircraft, resetAircraftSection } = useAppStore();
  const elec = analyzeElectricalSystem(
    aircraft.electricalComponents,
    aircraft.electricalConnections
  );

  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<ElectricalComponentKind>('sensor');
  const [newNomV, setNewNomV] = useState(7.4);
  const [newCurrent, setNewCurrent] = useState(0.5);

  const addElecComponent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const id = `el_${Date.now()}`;
    updateActiveAircraft((c) => ({
      ...c,
      electricalComponents: [
        ...c.electricalComponents,
        {
          id,
          name: newName.trim(),
          kind: newKind,
          manufacturer: 'User Defined',
          model: 'Custom Spec',
          minVoltageV: Math.max(3.3, newNomV - 1.4),
          maxVoltageV: newNomV + 1.0,
          nominalVoltageV: newNomV,
          continuousCurrentA: newCurrent,
          peakCurrentA: newCurrent * 1.5,
          massGrams: 35,
          datasheetUrl: '',
          provenance: 'empirical',
        },
      ],
    }));
    setNewName('');
  };

  return (
    <div className="space-y-4">
      <AlertBanner tone="info" title="Electrical Design Scope" message={elec.safetyBoundaryNotice} />

      {elec.warnings.map((w, idx) => (
        <AlertBanner
          key={idx}
          tone={w.severity}
          title={w.severity === 'error' ? 'Voltage / Rating Compatibility Fault' : 'Rating Warning'}
          message={w.message}
        />
      ))}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <MetricCell
          label="Continuous Load"
          value={elec.totalContinuousCurrentA.toFixed(2)}
          unit="A"
          subtext={`${elec.totalContinuousPowerW.toFixed(1)} W`}
          provenance="theoretical"
        />
        <MetricCell
          label="Peak Load Current"
          value={elec.totalPeakCurrentA.toFixed(1)}
          unit="A"
          subtext={`${elec.totalPeakPowerW.toFixed(0)} W`}
          provenance="theoretical"
        />
        <MetricCell
          label="Battery Energy"
          value={elec.totalBatteryEnergyWh.toFixed(1)}
          unit="Wh"
          subtext={`${elec.totalBatteryCapacityMah} mAh total`}
          provenance="manufacturer_spec"
        />
        <MetricCell
          label="Est. Runtime (80%)"
          value={elec.estimatedOperatingMinutes80Pct.toFixed(1)}
          unit="min"
          subtext={`Elec mass: ${elec.totalElectricalMassGrams} g`}
          provenance="empirical"
        />
      </div>

      {/* Visual Logical Bus Connection Diagram */}
      <Panel
        title="Logical Bus Architecture Diagram"
        subtitle="Interactive bus voltage compatibility inspection"
        action={
          <div className="flex items-center gap-1.5">
            <FitStatusBadge
              status={
                elec.warnings.some((w) => w.severity === 'error')
                  ? 'critical'
                  : elec.warnings.length > 0
                    ? 'over'
                    : 'optimal'
              }
              text={elec.warnings.length === 0 ? 'BUS COMPATIBLE' : `${elec.warnings.length} FAULT(S)`}
            />
            <ResetButton
              title="Reset electrical system to baseline"
              onClick={() => resetAircraftSection('electrical')}
            />
          </div>
        }
      >
        <div className="space-y-2">
          {aircraft.electricalConnections.map((conn) => {
            const from = aircraft.electricalComponents.find((c) => c.id === conn.fromId);
            const to = aircraft.electricalComponents.find((c) => c.id === conn.toId);
            const ok =
              to && conn.busVoltageV >= to.minVoltageV && conn.busVoltageV <= to.maxVoltageV;
            return (
              <div
                key={conn.id}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 border rounded-[2px] text-xs ${
                  ok ? 'bg-[#171717] border-[#292929]' : 'bg-[#EF5350]/10 border-[#EF5350]'
                }`}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-[#F5F5F5]">{from?.name ?? conn.fromId}</span>
                  <span className="font-mono-num text-caption px-1.5 py-0.5 bg-[#0D0D0D] border border-[#00D9FF]/40 text-[#00D9FF] rounded-[2px]">
                    {conn.busLabel}
                  </span>
                  <span className="font-semibold text-[#F5F5F5]">{to?.name ?? conn.toId}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor={`bus-v-${conn.id}`} className="text-caption text-[#A1A1AA]">
                    Bus V:
                  </label>
                  <input
                    id={`bus-v-${conn.id}`}
                    type="number"
                    step={0.2}
                    value={conn.busVoltageV}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isFinite(v)) return;
                      updateActiveAircraft((c) => ({
                        ...c,
                        electricalConnections: c.electricalConnections.map((item) =>
                          item.id === conn.id ? { ...item, busVoltageV: v } : item
                        ),
                      }));
                    }}
                    className="w-16 bg-[#080808] border border-[#292929] rounded-[2px] px-1.5 py-1 font-mono-num text-right text-[#F5F5F5]"
                  />
                  <span className={`font-mono-num text-caption ${ok ? 'text-[#28C78A]' : 'text-[#EF5350]'}`}>
                    {ok ? 'COMPATIBLE' : 'OVER/UNDER V'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Component Specification Table */}
      <Panel title="Electrical Components" noPadding>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#292929] bg-[#141414] text-[#A1A1AA]">
                <th className="py-2 px-3">Component</th>
                <th className="py-2 px-2">Range (V)</th>
                <th className="py-2 px-2">Cont (A)</th>
                <th className="py-2 px-2">Peak (A)</th>
                <th className="py-2 px-2">Mass (g)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#292929] font-mono-num">
              {aircraft.electricalComponents.map((comp) => (
                <tr key={comp.id}>
                  <td className="py-1.5 px-3 font-sans">
                    <div className="text-[#F5F5F5] font-medium">{comp.name}</div>
                    <div className="text-2xs text-[#A1A1AA]">
                      {comp.manufacturer} {comp.model}
                    </div>
                  </td>
                  <td className="py-1.5 px-2">
                    {comp.minVoltageV} to {comp.maxVoltageV}
                  </td>
                  <td className="py-1.5 px-2">{comp.continuousCurrentA}</td>
                  <td className="py-1.5 px-2">{comp.peakCurrentA}</td>
                  <td className="py-1.5 px-2">{comp.massGrams}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form onSubmit={addElecComponent} className="p-3 border-t border-[#292929] bg-[#0D0D0D] flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[150px]">
            <label htmlFor="el-add-name" className="block text-caption text-[#A1A1AA] mb-1">
              Add Component
            </label>
            <input
              id="el-add-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. GPS Telemetry Module"
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
            />
          </div>
          <div className="w-32">
            <label htmlFor="el-add-kind" className="block text-caption text-[#A1A1AA] mb-1">
              Type
            </label>
            <select
              id="el-add-kind"
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as ElectricalComponentKind)}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 text-xs text-[#F5F5F5]"
            >
              <option value="sensor">Sensor</option>
              <option value="telemetry">Telemetry</option>
              <option value="servo">Servo</option>
              <option value="esc">ESC</option>
              <option value="voltage_regulator">BEC / Regulator</option>
              <option value="auxiliary">Auxiliary</option>
            </select>
          </div>
          <div className="w-20">
            <label htmlFor="el-add-v" className="block text-caption text-[#A1A1AA] mb-1">
              Nom V
            </label>
            <input
              id="el-add-v"
              type="number"
              step={0.1}
              value={newNomV}
              onChange={(e) => setNewNomV(Number(e.target.value))}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-xs text-[#F5F5F5]"
            />
          </div>
          <div className="w-20">
            <label htmlFor="el-add-a" className="block text-caption text-[#A1A1AA] mb-1">
              Cont A
            </label>
            <input
              id="el-add-a"
              type="number"
              step={0.1}
              value={newCurrent}
              onChange={(e) => setNewCurrent(Number(e.target.value))}
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-xs text-[#F5F5F5]"
            />
          </div>
          <button
            type="submit"
            className="min-h-[34px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
          >
            Add
          </button>
        </form>
      </Panel>
    </div>
  );
}

export function StructuresSubPanel({ aircraft }: { aircraft: AircraftDesignState }) {
  const { materials, updateActiveAircraft, resetAircraftSection } = useAppStore();
  const wb = computeWeightAndBalance(aircraft);
  const lc = aircraft.structuralLoadCase;
  const activeMat = materials.find((m) => m.id === lc.materialId) ?? materials[0];
  const est = computePreliminarySparAnalysis(aircraft, wb.totalMassKg, activeMat, lc);
  const compRows = compareSparMaterials(
    aircraft,
    wb.totalMassKg,
    materials.filter((m) =>
      ['cfrp_t300_quasi', 'al_7075_t6', 'al_6061_t6', 'ti_6al_4v', 'gfrp_eglass', 'wood_birch_ply'].includes(m.id)
    )
  );
  const feaStub = buildExternalFEAAdapterStub(aircraft);

  return (
    <div className="space-y-4">
      <AlertBanner
        tone="warning"
        title="Analytical Beam Approximation (Not FEA)"
        message={est.methodologyNotice}
      />

      {est.warnings.map((w, i) => (
        <AlertBanner key={i} tone="warning" message={w} />
      ))}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <MetricCell
          label="Root Bending Moment"
          value={est.rootBendingMomentNm.toFixed(1)}
          unit="N*m"
          subtext={`Half-wing ${est.halfWingLoadN.toFixed(1)} N @ ${lc.loadFactorG}G`}
          provenance="theoretical"
        />
        <MetricCell
          label="Max Bending Stress"
          value={est.maxBendingStressMPa.toFixed(1)}
          unit="MPa"
          subtext={`Strain ${(est.maxAxialStrain * 1e6).toFixed(0)} microstrain`}
          provenance="theoretical"
        />
        <MetricCell
          label="Est. Tip Deflection"
          value={est.tipDeflectionMm.toFixed(2)}
          unit="mm"
          subtext={`${est.deflectionRatioPct.toFixed(2)}% semi-span`}
          provenance="theoretical"
        />
        <MetricCell
          label="Preliminary Safety Factor"
          value={est.safetyFactor.toFixed(2)}
          status={est.status}
          subtext={activeMat.grade}
          provenance="theoretical"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel
          title="Wing Spar Load & Section Parameters"
          action={
            <div className="flex items-center gap-1.5">
              <FitStatusBadge
                status={
                  est.status === 'error'
                    ? 'critical'
                    : est.status === 'warning'
                      ? 'low'
                      : 'optimal'
                }
                text={est.status === 'ok' ? 'FOS OPTIMAL' : est.status === 'warning' ? 'MARGINAL' : 'CRITICAL LOW'}
              />
              <ResetButton
                title="Reset wing spar parameters to baseline"
                onClick={() => resetAircraftSection('structures')}
              />
            </div>
          }
        >
          <div className="space-y-2.5">
            <div>
              <label htmlFor="struct-mat" className="block text-xs text-[#D4D4D4] mb-1">
                Spar Material
              </label>
              <select
                id="struct-mat"
                value={lc.materialId}
                onChange={(e) =>
                  updateActiveAircraft((c) => ({
                    ...c,
                    structuralLoadCase: { ...c.structuralLoadCase, materialId: e.target.value },
                  }))
                }
                className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-xs text-[#F5F5F5]"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (E={m.properties.youngsModulusGPa.value} GPa)
                  </option>
                ))}
              </select>
            </div>
            <NumberInputRow
              id="struct-g"
              label="Maneuver Load Factor"
              value={lc.loadFactorG}
              unit="G"
              min={1}
              max={12}
              step={0.5}
              onChange={(v) =>
                updateActiveAircraft((c) => ({
                  ...c,
                  structuralLoadCase: { ...c.structuralLoadCase, loadFactorG: v },
                }))
              }
            />
            <NumberInputRow
              id="struct-h"
              label="Spar Outer Height"
              value={lc.sparHeightMm}
              unit="mm"
              min={8}
              max={60}
              step={1}
              onChange={(v) =>
                updateActiveAircraft((c) => ({
                  ...c,
                  structuralLoadCase: { ...c.structuralLoadCase, sparHeightMm: v },
                }))
              }
            />
            <NumberInputRow
              id="struct-w"
              label="Spar Outer Width"
              value={lc.sparWidthMm}
              unit="mm"
              min={8}
              max={60}
              step={1}
              onChange={(v) =>
                updateActiveAircraft((c) => ({
                  ...c,
                  structuralLoadCase: { ...c.structuralLoadCase, sparWidthMm: v },
                }))
              }
            />
            <NumberInputRow
              id="struct-t"
              label="Spar Wall Thickness"
              value={lc.sparWallThicknessMm}
              unit="mm"
              min={0.5}
              max={10}
              step={0.5}
              onChange={(v) =>
                updateActiveAircraft((c) => ({
                  ...c,
                  structuralLoadCase: { ...c.structuralLoadCase, sparWallThicknessMm: v },
                }))
              }
            />
          </div>
        </Panel>

        <Panel title="Material Comparison (Same Section & Load Case)" noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse font-mono-num">
              <thead>
                <tr className="border-b border-[#292929] bg-[#141414] text-[#A1A1AA] font-sans">
                  <th className="py-2 px-3">Material</th>
                  <th className="py-2 px-2">Spar Mass</th>
                  <th className="py-2 px-2">Deflection</th>
                  <th className="py-2 px-2">Prelim FoS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292929]">
                {compRows.map((r) => (
                  <tr
                    key={r.materialId}
                    className={r.materialId === lc.materialId ? 'bg-[#171717]' : ''}
                  >
                    <td className="py-2 px-3 font-sans text-[#F5F5F5]">{r.materialName}</td>
                    <td className="py-2 px-2">{r.sparMassGrams.toFixed(0)} g</td>
                    <td className="py-2 px-2">{r.tipDeflectionMm.toFixed(1)} mm</td>
                    <td
                      className={`py-2 px-2 ${
                        r.safetyFactor < 1.5
                          ? 'text-[#EF5350]'
                          : r.safetyFactor < 2.2
                            ? 'text-[#F2B84B]'
                            : 'text-[#28C78A]'
                      }`}
                    >
                      {r.safetyFactor.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-3 border-t border-[#292929] bg-[#0D0D0D] text-caption text-[#A1A1AA]">
            <strong className="text-[#F5F5F5]">External FEA Adapter ({feaStub.solverName}):</strong>{' '}
            Status <span className="font-mono-num text-[#F2B84B]">NOT CONNECTED</span>. Export schema{' '}
            <span className="font-mono-num">{feaStub.exportSchemaVersion}</span> ready for future
            CalculiX/OpenFOAM solver integration.
          </div>
        </Panel>
      </div>
    </div>
  );
}
