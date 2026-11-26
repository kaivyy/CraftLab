import React, { useMemo, useState } from 'react';
import { Compass } from 'lucide-react';
import {
  EXAMPLE_PROJECT_TEMPLATES,
  type ExampleProjectGroup,
} from '@/core/project/project-manager/defaults';
import { useAppStore } from '@/stores/useAppStore';
import { Panel } from '@/components/ui/CadPrimitives';

const GROUP_FILTERS: Array<{ id: ExampleProjectGroup | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'jet_turbofan', label: 'Fighter Turbofan' },
  { id: 'microjet', label: 'Micro-Jet' },
  { id: 'piston_ice', label: 'Piston V1-V12' },
  { id: 'electric_motor', label: 'Electric Motor' },
];

const GROUP_BADGE_STYLE: Record<ExampleProjectGroup, string> = {
  aircraft: 'border-[#00D9FF]/40 bg-[#00D9FF]/10 text-[#00D9FF]',
  jet_turbofan: 'border-[#FF9B45]/40 bg-[#FF9B45]/10 text-[#FF9B45]',
  microjet: 'border-[#F2B84B]/40 bg-[#F2B84B]/10 text-[#F2B84B]',
  piston_ice: 'border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A]',
  electric_motor: 'border-[#A78BFA]/40 bg-[#A78BFA]/10 text-[#A78BFA]',
};

const GROUP_SHORT_NAME: Record<ExampleProjectGroup, string> = {
  aircraft: 'Aircraft',
  jet_turbofan: 'Turbofan',
  microjet: 'Micro-Jet',
  piston_ice: 'Piston ICE',
  electric_motor: 'E-Motor',
};

export function ExampleProjectsGallery({
  title = 'Ready-to-Open Scientific 3D Examples',
  subtitle = 'One-click interactive CAD & physics models: F-22 Raptor, GE F110 / P&W F119, Micro-Jets, Piston V1-V12 / Inline / Boxer / Radial & Electric Motors',
}: {
  title?: string;
  subtitle?: string;
}) {
  const { activeProjectId, openExampleTemplate } = useAppStore();
  const [groupFilter, setGroupFilter] = useState<ExampleProjectGroup | 'all'>('all');

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: EXAMPLE_PROJECT_TEMPLATES.length };
    for (const tpl of EXAMPLE_PROJECT_TEMPLATES) {
      map[tpl.group] = (map[tpl.group] ?? 0) + 1;
    }
    return map;
  }, []);

  const visibleTemplates = useMemo(() => {
    if (groupFilter === 'all') return EXAMPLE_PROJECT_TEMPLATES;
    return EXAMPLE_PROJECT_TEMPLATES.filter((t) => t.group === groupFilter);
  }, [groupFilter]);

  return (
    <Panel title={title} subtitle={subtitle}>
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {GROUP_FILTERS.map((f) => {
          const active = groupFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setGroupFilter(f.id)}
              className={`min-h-[36px] px-2.5 py-1 text-caption font-medium rounded-[2px] border cursor-pointer transition-colors ${
                active
                  ? 'bg-[#00D9FF] text-[#080808] border-[#00D9FF] font-semibold'
                  : 'bg-[#171717] text-[#D4D4D4] border-[#292929] hover:border-[#00D9FF]/50'
              }`}
            >
              {f.label} ({counts[f.id] ?? 0})
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {visibleTemplates.map((tpl) => {
          const isActive = activeProjectId === tpl.projectId;
          return (
            <div
              key={tpl.id}
              className={`bg-[#171717] border rounded-[2px] p-2.5 flex flex-col justify-between gap-2 transition-colors ${
                isActive ? 'border-[#00D9FF]/80' : 'border-[#292929] hover:border-[#404040]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F5F5F5] leading-snug">
                    {tpl.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {tpl.hasRealCadGlb && (
                      <span className="text-micro font-mono-num px-1 py-0.5 border border-[#28C78A]/40 bg-[#28C78A]/10 text-[#28C78A] rounded-[2px]">
                        CAD GLB
                      </span>
                    )}
                    <span
                      className={`text-2xs px-1.5 py-0.5 border rounded-[2px] ${
                        GROUP_BADGE_STYLE[tpl.group]
                      }`}
                    >
                      {GROUP_SHORT_NAME[tpl.group]}
                    </span>
                  </div>
                </div>
                <div className="font-mono-num text-caption text-[#00D9FF] truncate">
                  {tpl.keySpec}
                </div>
                <p className="text-caption text-[#A1A1AA] line-clamp-2 leading-relaxed">
                  {tpl.description}
                </p>
              </div>

              <div className="pt-2 border-t border-[#292929] flex items-center justify-between gap-2">
                <span className="text-2xs text-[#A1A1AA] truncate" title={tpl.reference}>
                  Ref: {tpl.reference}
                </span>
                <button
                  type="button"
                  onClick={() => void openExampleTemplate(tpl.id)}
                  className="shrink-0 min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 bg-[#0D0D0D] border border-[#00D9FF]/60 text-[#00D9FF] hover:bg-[#00D9FF] hover:text-[#080808] text-caption font-semibold rounded-[2px] cursor-pointer transition-colors"
                >
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {tpl.targetRoute === 'piston_studio'
                      ? 'Piston Studio'
                      : tpl.targetRoute === 'motor_studio'
                        ? 'Motor Studio'
                        : 'Open 3D'}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
