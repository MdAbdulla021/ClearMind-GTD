import { useState } from 'react';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import type { SomedayCategory, SomedayItem } from '../../types/gtd';
import { useActionFeedback } from '../../hooks/useActionFeedback';
import { VoiceNotePlayer } from '../VoiceControls';

interface SomedayPanelProps {
  items: SomedayItem[];
  onAdd: (title: string, category: SomedayCategory, notes?: string) => void;
  onPromoteToProject: (id: string) => void;
  onDelete: (id: string) => void;
}

const CATEGORIES: SomedayCategory[] = [
  'Trips',
  'Books',
  'Skills',
  'Ideas',
  'Home',
  'Career',
];

export function SomedayPanel({
  items,
  onAdd,
  onPromoteToProject,
  onDelete,
}: SomedayPanelProps) {
  const [filterCat, setFilterCat] = useState<SomedayCategory | 'ALL'>('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<SomedayCategory>('Ideas');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const { isDeleting, triggerDelete } = useActionFeedback();

  const filtered =
    filterCat === 'ALL' ? items : items.filter((i) => i.category === filterCat);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Enter an idea or future possibility.');
      return;
    }
    onAdd(title, category, notes);
    setTitle('');
    setNotes('');
    setError('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#F5F5F5]">
            Someday / Maybe{' '}
            <span className="font-mono text-base tabular-nums text-[#A78BFA]">
              ({items.length})
            </span>
          </h2>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Parking lot for ideas you might want to do later, without cluttering active Projects.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A78BFA] text-[#000000] text-xs font-semibold hover:bg-[#A78BFA]/90 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Add Idea</span>
        </button>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter someday ideas by category">
        <button
          type="button"
          onClick={() => setFilterCat('ALL')}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
            filterCat === 'ALL'
              ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
              : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
          }`}
        >
          All ({items.length})
        </button>
        {CATEGORIES.map((cat) => {
          const count = items.filter((i) => i.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                filterCat === cat
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                  : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
              }`}
            >
              {cat} <span className="font-mono tabular-nums opacity-80">{count}</span>
            </button>
          );
        })}
      </div>

      {showAdd && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="sm-title" className="block text-xs text-[#A3A3A3] mb-1">
                Idea / Possibility
              </label>
              <input
                id="sm-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Learn watercolor sketching"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div>
              <label htmlFor="sm-cat" className="block text-xs text-[#A3A3A3] mb-1">
                Category
              </label>
              <select
                id="sm-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as SomedayCategory)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="sm-notes" className="block text-xs text-[#A3A3A3] mb-1">
                Notes (optional)
              </label>
              <input
                id="sm-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Context or inspiration..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
          </div>
          {error && (
            <p className="text-xs text-[#FB7185]" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#A78BFA] text-[#000000] text-xs font-semibold"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#A3A3A3]">
          No Someday/Maybe items in this category yet.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
          {filtered.map((item) => {
            const deleting = isDeleting(item.id);
            return (
              <div
                key={item.id}
                className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ring-1 ring-inset transition-all duration-250 ease-out ${
                  deleting
                    ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                    : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#F5F5F5]">
                    {item.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#A3A3A3] mt-1">
                    <span className="text-[#A78BFA]">{item.category}</span>
                    {item.notes && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.notes}</span>
                      </>
                    )}
                  </div>
                  {item.voiceNote && (
                    <div className="mt-2 max-w-md" data-action-hover="voice">
                      <VoiceNotePlayer voiceNote={item.voiceNote} compact />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPromoteToProject(item.id)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#A78BFA]" aria-hidden="true" />
                    <span>Promote to Project</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerDelete(item.id, () => onDelete(item.id))}
                    data-action-hover="trash"
                    aria-label={`Delete someday item ${item.title}`}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                      deleting
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
