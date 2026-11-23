import React, { useState } from 'react';
import { Copy, Download, Plus, Search, Trash2, Upload } from 'lucide-react';
import {
  COMPONENT_CATEGORY_LABELS,
  type ComponentCategory,
  type LibraryComponent,
} from '@/types/component';
import { useAppStore } from '@/stores/useAppStore';
import { Modal, Panel, ProvenanceTag } from '@/components/ui/CadPrimitives';

export function ComponentsLibraryView() {
  const { components, materials, addComponent, deleteComponent, updateActiveAircraft } =
    useAppStore();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ComponentCategory | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState('');

  const [name, setName] = useState('');
  const [compCat, setCompCat] = useState<ComponentCategory>('mechanical');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [materialId, setMaterialId] = useState(materials[0]?.id ?? 'al_6061_t6');
  const [lengthMm, setLengthMm] = useState(80);
  const [widthMm, setWidthMm] = useState(40);
  const [heightMm, setHeightMm] = useState(30);
  const [massGrams, setMassGrams] = useState(95);

  const filtered = components.filter((c) => {
    if (category !== 'all' && c.category !== category) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.manufacturer.toLowerCase().includes(q) ||
      c.model.toLowerCase().includes(q)
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const comp: LibraryComponent = {
      id: `comp_custom_${Date.now()}`,
      name: name.trim(),
      category: compCat,
      manufacturer: manufacturer.trim() || 'User Defined',
      model: model.trim() || 'Custom',
      materialId,
      shape: 'box',
      dimensionsMm: { length: lengthMm, width: widthMm, height: heightMm },
      massGrams,
      positionMm: { x: 800, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      provenance: 'empirical',
      source: 'User component library definition',
      notes: 'Custom reusable component.',
      isCustom: true,
    };
    await addComponent(comp);
    setName('');
    setManufacturer('');
    setModel('');
    setModalOpen(false);
    setFeedback(`Added "${comp.name}" to library.`);
  };

  const handleDuplicate = async (src: LibraryComponent) => {
    const copy: LibraryComponent = {
      ...structuredClone(src),
      id: `comp_copy_${Date.now()}`,
      name: `${src.name} (Copy)`,
      isCustom: true,
    };
    await addComponent(copy);
    setFeedback(`Duplicated "${src.name}".`);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(components, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'craftlab-components-library.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LibraryComponent[];
      if (!Array.isArray(parsed)) throw new Error('Expected JSON array of components.');
      let imported = 0;
      for (const item of parsed) {
        if (item.name && typeof item.massGrams === 'number') {
          await addComponent({
            ...item,
            id: `comp_imp_${Date.now()}_${imported}`,
            isCustom: true,
          });
          imported++;
        }
      }
      setFeedback(`Imported ${imported} component(s) into local library.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to parse component JSON.');
    }
    e.target.value = '';
  };

  const handleAddToActiveProject = (comp: LibraryComponent) => {
    updateActiveAircraft((curr) => ({
      ...curr,
      massItems: [
        ...curr.massItems,
        {
          id: `mass_lib_${Date.now()}`,
          name: comp.name,
          category:
            comp.category === 'propulsion'
              ? 'propulsion'
              : comp.category === 'power'
                ? 'battery'
                : comp.category === 'avionics'
                  ? 'avionics'
                  : comp.category === 'actuators'
                    ? 'servos'
                    : comp.category === 'landing_gear'
                      ? 'landing_gear'
                      : 'payload',
          massGrams: comp.massGrams,
          xMm: comp.positionMm.x,
          yMm: comp.positionMm.y,
          zMm: comp.positionMm.z,
          referenceSource: comp.source,
          measurementStatus: 'preliminary',
          provenance: comp.provenance,
        },
      ],
    }));
    setFeedback(`Assigned "${comp.name}" (${comp.massGrams} g) to active aircraft mass table.`);
  };

  return (
    <div className="p-3 sm:p-4 lg:p-5 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#292929] pb-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#F5F5F5]">
            Reusable Components Library
          </h1>
          <p className="text-xs text-[#8A8A8A] mt-0.5">
            Define, duplicate, assign materials, import/export, and reuse 3D-bounded engineering components across projects.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <label className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#171717] border border-[#292929] text-xs text-[#F5F5F5] rounded-[2px] hover:border-[#00D9FF]">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import JSON</span>
            <input type="file" accept="application/json" onChange={handleImportJson} className="sr-only" />
          </label>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold text-xs rounded-[2px]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Component</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div role="status" className="text-xs text-[#28C78A] bg-[#28C78A]/10 border border-[#28C78A]/40 px-3 py-2 rounded-[2px]">
          {feedback}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5 bg-[#111111] border border-[#292929] p-2.5 rounded-[3px]">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8A8A8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <label htmlFor="comp-search" className="sr-only">
            Search components
          </label>
          <input
            id="comp-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search components by name, manufacturer, or model..."
            className="w-full min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] pl-8 pr-3 text-xs text-[#F5F5F5]"
          />
        </div>
        <select
          aria-label="Filter component category"
          value={category}
          onChange={(e) => setCategory(e.target.value as ComponentCategory | 'all')}
          className="min-h-[36px] bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 text-xs text-[#F5F5F5]"
        >
          <option value="all">All Categories ({components.length})</option>
          {(Object.keys(COMPONENT_CATEGORY_LABELS) as ComponentCategory[]).map((k) => (
            <option key={k} value={k}>
              {COMPONENT_CATEGORY_LABELS[k]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((c) => {
          const mat = materials.find((m) => m.id === c.materialId);
          return (
            <Panel
              key={c.id}
              title={c.name}
              subtitle={`${c.manufacturer} ${c.model} | ${COMPONENT_CATEGORY_LABELS[c.category]}`}
              action={<ProvenanceTag provenance={c.provenance} compact />}
            >
              <dl className="grid grid-cols-2 gap-2 font-mono-num text-[11px] mb-2.5">
                <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
                  <dt className="text-[#8A8A8A] font-sans text-[10px]">Mass</dt>
                  <dd className="text-[#F5F5F5]">{c.massGrams} g</dd>
                </div>
                <div className="bg-[#171717] border border-[#292929] p-1.5 rounded-[2px]">
                  <dt className="text-[#8A8A8A] font-sans text-[10px]">Bounding Box</dt>
                  <dd className="text-[#F5F5F5]">
                    {c.dimensionsMm.length}x{c.dimensionsMm.width}x{c.dimensionsMm.height} mm
                  </dd>
                </div>
              </dl>
              <div className="text-[11px] text-[#8A8A8A] mb-2">
                Material: <span className="text-[#D4D4D4]">{mat?.name ?? c.materialId}</span>
              </div>
              <p className="text-[11px] text-[#8A8A8A] leading-relaxed">{c.notes}</p>
              <div className="mt-3 pt-2 border-t border-[#292929] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleAddToActiveProject(c)}
                  className="min-h-[34px] px-2.5 py-1 bg-[#171717] border border-[#00D9FF]/50 text-[#00D9FF] text-xs rounded-[2px] hover:bg-[#1E1E1E]"
                >
                  Add to Active Aircraft
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(c)}
                    aria-label={`Duplicate ${c.name}`}
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center bg-[#171717] border border-[#292929] rounded-[2px] text-[#D4D4D4] hover:border-[#00D9FF]"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  {c.isCustom && (
                    <button
                      type="button"
                      onClick={() => void deleteComponent(c.id)}
                      aria-label={`Delete ${c.name}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center bg-[#171717] border border-[#292929] rounded-[2px] text-[#EF5350]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </Panel>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Reusable Component">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label htmlFor="c-name" className="block text-[#D4D4D4] mb-1">
              Component Name
            </label>
            <input
              id="c-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Titanium Engine Mount Bracket"
              className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-[#F5F5F5]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="c-cat" className="block text-[#D4D4D4] mb-1">
                Category
              </label>
              <select
                id="c-cat"
                value={compCat}
                onChange={(e) => setCompCat(e.target.value as ComponentCategory)}
                className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 text-[#F5F5F5]"
              >
                {(Object.keys(COMPONENT_CATEGORY_LABELS) as ComponentCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {COMPONENT_CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="c-mat" className="block text-[#D4D4D4] mb-1">
                Assigned Material
              </label>
              <select
                id="c-mat"
                value={materialId}
                onChange={(e) => setMaterialId(e.target.value)}
                className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 text-[#F5F5F5]"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="c-mfg" className="block text-[#D4D4D4] mb-1">
                Manufacturer
              </label>
              <input
                id="c-mfg"
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-[#F5F5F5]"
              />
            </div>
            <div>
              <label htmlFor="c-model" className="block text-[#D4D4D4] mb-1">
                Model
              </label>
              <input
                id="c-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2.5 py-1.5 text-[#F5F5F5]"
              />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            <div>
              <label htmlFor="c-l" className="block text-[#D4D4D4] mb-1">L (mm)</label>
              <input id="c-l" type="number" value={lengthMm} onChange={(e) => setLengthMm(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-[#F5F5F5]" />
            </div>
            <div>
              <label htmlFor="c-w" className="block text-[#D4D4D4] mb-1">W (mm)</label>
              <input id="c-w" type="number" value={widthMm} onChange={(e) => setWidthMm(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-[#F5F5F5]" />
            </div>
            <div>
              <label htmlFor="c-h" className="block text-[#D4D4D4] mb-1">H (mm)</label>
              <input id="c-h" type="number" value={heightMm} onChange={(e) => setHeightMm(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-[#F5F5F5]" />
            </div>
            <div>
              <label htmlFor="c-m" className="block text-[#D4D4D4] mb-1">Mass (g)</label>
              <input id="c-m" type="number" value={massGrams} onChange={(e) => setMassGrams(Number(e.target.value))} className="w-full bg-[#080808] border border-[#292929] rounded-[2px] px-2 py-1.5 font-mono-num text-[#F5F5F5]" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="min-h-[38px] px-3 py-1.5 bg-[#171717] border border-[#292929] text-[#D4D4D4] rounded-[2px]">Cancel</button>
            <button type="submit" className="min-h-[38px] px-3 py-1.5 bg-[#00D9FF] text-[#080808] font-semibold rounded-[2px]">Save Component</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
