import { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { Checklist } from '../../types/gtd';
import { useActionFeedback } from '../../hooks/useActionFeedback';

interface ChecklistsPanelProps {
  checklists: Checklist[];
  onAddChecklist: (title: string, category: string, lines: string[]) => void;
  onToggleItem: (checklistId: string, itemId: string) => void;
  onResetChecklist: (checklistId: string) => void;
  onDeleteChecklist: (checklistId: string) => void;
}

export function ChecklistsPanel({
  checklists,
  onAddChecklist,
  onToggleItem,
  onResetChecklist,
  onDeleteChecklist,
}: ChecklistsPanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Travel');
  const [linesText, setLinesText] = useState('');
  const [error, setError] = useState('');
  const { isDeleting, triggerDelete } = useActionFeedback();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = linesText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!title.trim() || lines.length === 0) {
      setError('Enter a checklist title and at least one item.');
      return;
    }
    onAddChecklist(title, category, lines);
    setTitle('');
    setLinesText('');
    setError('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#F5F5F5]">
            Reusable Checklists{' '}
            <span className="font-mono text-base tabular-nums text-[#34D399]">
              ({checklists.length})
            </span>
          </h2>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Repeatable templates for travel packing, Areas of Focus audits, and recurring routines.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#34D399] text-[#000000] text-xs font-semibold hover:bg-[#34D399]/90 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>New Checklist</span>
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="chk-title" className="block text-xs text-[#A3A3A3] mb-1">
                Checklist Title
              </label>
              <input
                id="chk-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Podcast Recording Setup"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div>
              <label htmlFor="chk-cat" className="block text-xs text-[#A3A3A3] mb-1">
                Category
              </label>
              <input
                id="chk-cat"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Travel, Operations..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="chk-items" className="block text-xs text-[#A3A3A3] mb-1">
                Items (one per line)
              </label>
              <textarea
                id="chk-items"
                rows={4}
                value={linesText}
                onChange={(e) => {
                  setLinesText(e.target.value);
                  if (error) setError('');
                }}
                placeholder={'Test microphone gain\nEnable Do Not Disturb\nStart local backup recorder'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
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
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#34D399] text-[#000000] text-xs font-semibold"
            >
              Create Checklist
            </button>
          </div>
        </form>
      )}

      {checklists.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#A3A3A3]">
          No reusable checklists yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {checklists.map((chk) => {
            const doneCount = chk.items.filter((i) => i.checked).length;
            const deleting = isDeleting(chk.id);
            return (
              <div
                key={chk.id}
                className={`p-4 rounded-2xl bg-[#0D0D0D] border transition-all duration-250 ease-out space-y-3 ${
                  deleting
                    ? 'border-[#DC2626] bg-[#DC2626]/15 opacity-0 scale-[0.95] pointer-events-none'
                    : 'border-[#262626] hover:border-[#38BDF8] has-[[data-action-hover]:hover]:border-[#262626]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#262626]">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F5F5F5]">
                      {chk.title}
                    </h3>
                    <p className="text-xs text-[#A3A3A3] mt-0.5 tabular-nums">
                      <span>{chk.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span>
                        {doneCount}/{chk.items.length} checked
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onResetChecklist(chk.id)}
                      aria-label={`Reset checklist ${chk.title}`}
                      title="Uncheck all items to reuse"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDelete(chk.id, () => onDeleteChecklist(chk.id))
                      }
                      data-action-hover="trash"
                      aria-label={`Delete checklist ${chk.title}`}
                      className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border transition-colors ${
                        deleting
                          ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                          : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <ul className="space-y-1">
                  {chk.items.map((item) => (
                    <li key={item.id}>
                      <label className="flex items-center gap-2.5 text-sm cursor-pointer px-2 py-1 rounded-lg border border-transparent hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => onToggleItem(chk.id, item.id)}
                          className="rounded border-[#262626] bg-[#000000] accent-[#34D399]"
                        />
                        <span
                          className={
                            item.checked
                              ? 'text-[#A3A3A3] line-through'
                              : 'text-[#F5F5F5]'
                          }
                        >
                          {item.text}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
