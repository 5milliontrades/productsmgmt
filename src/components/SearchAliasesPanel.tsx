import React, { useEffect, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { deleteSearchAlias, fetchSearchAliases, saveSearchAlias } from '../lib/erpRepo.ts';
import { DEFAULT_HINGLISH_ALIASES } from '../shared/hinglishSearch.ts';
import type { SearchAlias } from '../shared/types.ts';

interface Props {
  actorUid: string;
}

export const SearchAliasesPanel: React.FC<Props> = ({ actorUid }) => {
  const [aliases, setAliases] = useState<SearchAlias[]>([]);
  const [term, setTerm] = useState('');
  const [expandsTo, setExpandsTo] = useState('');
  const [category, setCategory] = useState('custom');
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    setAliases(await fetchSearchAliases());
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = term.trim().toLowerCase();
    const targets = expandsTo
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!clean || targets.length === 0) return;
    const id = `alias-${clean.replace(/[^a-z0-9]/g, '-')}`;
    await saveSearchAlias({
      id,
      term: clean,
      expandsTo: targets,
      category,
      createdBy: actorUid,
    });
    setTerm('');
    setExpandsTo('');
    setMsg(`Saved Hinglish alias "${clean}".`);
    await load();
  };

  const handleDelete = async (id: string) => {
    await deleteSearchAlias(id);
    setAliases((prev) => prev.filter((a) => a.id !== id));
  };

  const builtInCount = Object.keys(DEFAULT_HINGLISH_ALIASES).length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
          <Search className="w-5 h-5 text-[#B08D57]" /> Hinglish & Nepali Search Aliases
        </h2>
        <p className="text-xs text-[#6F6C66]">
          {builtInCount} built-in aliases (e.g. safed → white, mandir → white marble, sasta → budget) plus your custom showroom terms stored in Firestore.
        </p>
      </div>

      {msg && (
        <div className="px-4 py-2 bg-white border border-[#E5E2DC] rounded-md text-xs flex justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg(null)} className="text-[#6F6C66]">Dismiss</button>
        </div>
      )}

      <form onSubmit={handleAdd} className="bg-white border border-[#E5E2DC] rounded-md p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <label className="text-xs">
          <span className="text-[#52525B]">Search Term (Hinglish/Nepali)</span>
          <input
            required
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="e.g. dhunga, seto"
            className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md"
          />
        </label>
        <label className="text-xs md:col-span-2">
          <span className="text-[#52525B]">Expands To (comma separated English keywords)</span>
          <input
            required
            value={expandsTo}
            onChange={(e) => setExpandsTo(e.target.value)}
            placeholder="e.g. white, marble, calacatta"
            className="w-full mt-1 px-3 py-2 border border-[#D6D2C9] rounded-md"
          />
        </label>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md"
        >
          <Plus className="w-3.5 h-3.5" /> Add Alias
        </button>
        <input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category (color, use, material)"
          className="hidden"
        />
      </form>

      <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
        <h3 className="font-display text-lg font-semibold mb-3">Custom Firestore Aliases ({aliases.length})</h3>
        {aliases.length === 0 ? (
          <p className="text-xs text-[#6F6C66]">No custom aliases added yet. Built-in Hinglish/Nepali synonyms are active.</p>
        ) : (
          <div className="divide-y divide-[#EFECE6]">
            {aliases.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-mono font-semibold text-[#18181B]">{a.term}</span>
                  <span className="mx-2 text-[#A19D94]">→</span>
                  <span className="text-[#52525B]">{a.expandsTo.join(', ')}</span>
                </div>
                <button type="button" onClick={() => handleDelete(a.id)} className="text-[#6F6C66] hover:text-red-700">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-[#E5E2DC] rounded-md p-5">
        <h3 className="font-display text-lg font-semibold mb-3">Built-in Alias Dictionary (Sample)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          {Object.entries(DEFAULT_HINGLISH_ALIASES).slice(0, 24).map(([k, v]) => (
            <div key={k} className="p-2 bg-[#FAF9F6] border border-[#E5E2DC] rounded">
              <span className="font-mono font-medium">{k}</span>
              <span className="text-[#A19D94] mx-1.5">→</span>
              <span className="text-[#52525B]">{v.join(', ')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
