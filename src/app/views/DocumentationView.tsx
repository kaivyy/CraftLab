import React from 'react';
import { COORDINATE_CONVENTION } from '@/core/engineering/coordinate-system';
import { ENGINEERING_MODULES } from '@/modules/registry';
import { Panel } from '@/components/ui/CadPrimitives';

export function DocumentationView() {
  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1200px] w-full mx-auto">
      <div className="border-b border-[#292929] pb-3">
        <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
          CRAFTLAB Engineering Documentation
        </h1>
        <p className="text-xs text-[#A1A1AA] mt-0.5">
          Platform architecture, coordinate conventions, scientific verification policy, and module extension guidelines.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Panel title="Coordinate & Symmetry Convention">
          <dl className="space-y-2 text-xs">
            <div>
              <dt className="text-[#A1A1AA]">Longitudinal Axis (X)</dt>
              <dd className="font-mono-num text-[#F5F5F5]">{COORDINATE_CONVENTION.xAxis}</dd>
            </div>
            <div>
              <dt className="text-[#A1A1AA]">Vertical Axis (Y)</dt>
              <dd className="font-mono-num text-[#F5F5F5]">{COORDINATE_CONVENTION.yAxis}</dd>
            </div>
            <div>
              <dt className="text-[#A1A1AA]">Lateral Axis (Z)</dt>
              <dd className="font-mono-num text-[#F5F5F5]">{COORDINATE_CONVENTION.zAxis}</dd>
            </div>
            <div>
              <dt className="text-[#A1A1AA]">Symmetry Reference Plane</dt>
              <dd className="font-mono-num text-[#00D9FF]">{COORDINATE_CONVENTION.symmetryPlane}</dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Result Provenance & Engineering Integrity">
          <p className="text-xs text-[#D4D4D4] leading-relaxed mb-2">
            Every engineering calculation in CRAFTLAB distinguishes its provenance and never presents estimates as experimentally verified results:
          </p>
          <ul className="list-disc list-inside space-y-1 text-xs text-[#D4D4D4]">
            <li><strong>Theoretical Calculation:</strong> Closed-form physics or beam equations under explicit assumptions.</li>
            <li><strong>Empirical Estimate:</strong> Correlations or representative material/airframe estimates.</li>
            <li><strong>Manufacturer Specification:</strong> Published OEM datasheet ratings and envelopes.</li>
            <li><strong>Numerical Simulation:</strong> Off-thread Web Worker sweeps or vertex audits.</li>
            <li><strong>Verified Engineering Result:</strong> Exact constants, unit conversions, and verified analytical identities.</li>
          </ul>
        </Panel>
      </div>

      <Panel title="Safety & Scope Boundaries">
        <ul className="list-disc list-inside space-y-1.5 text-xs text-[#D4D4D4] leading-relaxed">
          <li>
            <strong>Propulsion:</strong> Commercial micro-turbojet entries are treated strictly as certified integrated manufacturer subsystems. CRAFTLAB does not generate combustion chamber, injector, ignition, rotor fabrication, or pressurized fuel plumbing instructions.
          </li>
          <li>
            <strong>Structural Analysis:</strong> Built-in wing spar calculations use analytical Euler-Bernoulli cantilever beam approximations and are explicitly separated from finite element analysis (FEA).
          </li>
          <li>
            <strong>Weight & Balance:</strong> Simplified CG calculation does not independently certify aerodynamic stability. Verify neutral point and physical balance before flight.
          </li>
          <li>
            <strong>Chemistry & Electrical:</strong> Chemistry formulas cover scientific material properties only (no hazardous synthesis or fuel formulation). Electrical design covers low-voltage avionics architecture (no high-current turbine ignition wiring instructions).
          </li>
        </ul>
      </Panel>

      <Panel title="Modular Core Architecture">
        <p className="text-xs text-[#D4D4D4] leading-relaxed mb-3">
          CRAFTLAB separates the reusable Engineering Core (Formula Engine, SI Dimensional Analysis, Numerical Methods, Material Database, Component Library, IndexedDB Repository) from project-specific domain modules. Registered modules:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {ENGINEERING_MODULES.map((m) => (
            <div key={m.id} className="bg-[#171717] border border-[#292929] p-2.5 rounded-[2px]">
              <div className="font-semibold text-[#F5F5F5]">{m.name}</div>
              <div className="font-mono-num text-caption text-[#00D9FF] mt-0.5">
                moduleId: {m.id} | status: {m.status}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
