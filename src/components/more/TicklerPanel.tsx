import { useMemo, useState } from 'react';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import type { TicklerItem } from '../../types/gtd';
import { addDaysToISO, formatShortDate, getLocalTodayISO } from '../../utils/gtdLogic';
import { useActionFeedback } from '../../hooks/useActionFeedback';
import { VoiceNotePlayer } from '../VoiceControls';

interface TicklerPanelProps {
  items: TicklerItem[];
  onAdd: (
    title: string,
    targetDateISO: string,
    notes?: string,
    alsoAddCalendar?: boolean
  ) => void;
  onDelete: (id: string) => void;
  googleCalendarConnected?: boolean;
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function TicklerPanel({
  items,
  onAdd,
  onDelete,
  googleCalendarConnected = false,
}: TicklerPanelProps) {
  const todayISO = getLocalTodayISO();
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState(() => addDaysToISO(todayISO, 7));
  const [notes, setNotes] = useState('');
  const [alsoCalendar, setAlsoCalendar] = useState(false);
  const [error, setError] = useState('');
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string | null>(
    null
  );
  const { isDeleting, triggerDelete } = useActionFeedback();

  const pendingItems = useMemo(
    () =>
      items
        .filter((t) => !t.surfacedOnISO)
        .sort((a, b) => a.targetDateISO.localeCompare(b.targetDateISO)),
    [items]
  );

  const surfacedItems = useMemo(
    () => items.filter((t) => Boolean(t.surfacedOnISO)),
    [items]
  );

  const dailyCounts = useMemo(() => {
    const counts = new Map<number, number>();
    pendingItems.forEach((item) => {
      const day = Number(item.targetDateISO.split('-')[2]);
      if (!Number.isNaN(day)) {
        counts.set(day, (counts.get(day) || 0) + 1);
      }
    });
    return counts;
  }, [pendingItems]);

  const monthlyCounts = useMemo(() => {
    const counts = new Map<number, number>();
    pendingItems.forEach((item) => {
      const monthIdx = Number(item.targetDateISO.split('-')[1]) - 1;
      if (!Number.isNaN(monthIdx)) {
        counts.set(monthIdx, (counts.get(monthIdx) || 0) + 1);
      }
    });
    return counts;
  }, [pendingItems]);

  const visiblePending = useMemo(() => {
    if (!selectedFolderFilter) return pendingItems;
    if (selectedFolderFilter.startsWith('day:')) {
      const dayNum = Number(selectedFolderFilter.slice(4));
      return pendingItems.filter(
        (t) => Number(t.targetDateISO.split('-')[2]) === dayNum
      );
    }
    if (selectedFolderFilter.startsWith('month:')) {
      const mIdx = Number(selectedFolderFilter.slice(6));
      return pendingItems.filter(
        (t) => Number(t.targetDateISO.split('-')[1]) - 1 === mIdx
      );
    }
    return pendingItems;
  }, [pendingItems, selectedFolderFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !targetDate) {
      setError('Enter a reminder title and choose a future date.');
      return;
    }
    onAdd(
      title,
      targetDate,
      notes,
      googleCalendarConnected && alsoCalendar
    );
    setTitle('');
    setNotes('');
    setAlsoCalendar(false);
    setError('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#F5F5F5]">
          Perpetual 43-Folder Tickler File
        </h2>
        <p className="text-xs text-[#A3A3A3] mt-0.5">
          31 daily folders + 12 monthly folders. Items automatically surface in your Inbox on their target date.
        </p>
      </div>

      {/* Add to Tickler */}
      <form
        onSubmit={handleSubmit}
        className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="tick-title" className="block text-xs text-[#A3A3A3] mb-1">
              Mail reminder to future self
            </label>
            <input
              id="tick-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., Renew passport before summer travel"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
            />
          </div>
          <div>
            <label htmlFor="tick-date" className="block text-xs text-[#A3A3A3] mb-1">
              Surface Date
            </label>
            <input
              id="tick-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note..."
            aria-label="Optional tickler note"
            className="flex-1 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FBBF24] text-[#000000] text-xs font-semibold hover:bg-[#FBBF24]/90 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
            <span>File in Tickler</span>
          </button>
        </div>
        {googleCalendarConnected && (
          <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
            <input
              type="checkbox"
              checked={alsoCalendar}
              onChange={(e) => setAlsoCalendar(e.target.checked)}
              className="rounded border-[#262626] bg-[#0D0D0D] accent-[#FBBF24]"
            />
            <span>Also add all-day reminder on Google Calendar</span>
          </label>
        )}
        {error && (
          <p className="text-xs text-[#FB7185]" role="alert">
            {error}
          </p>
        )}
      </form>

      {/* 12 Monthly + 31 Daily Folders */}
      <div className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#A3A3A3]">
            12 Monthly Folders
          </span>
          {selectedFolderFilter && (
            <button
              type="button"
              onClick={() => setSelectedFolderFilter(null)}
              className="px-2.5 py-1 rounded-lg border border-transparent text-xs text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#38BDF8] transition-colors"
            >
              Show all folders
            </button>
          )}
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
          {MONTHS.map((label, idx) => {
            const count = monthlyCounts.get(idx) || 0;
            const key = `month:${idx}`;
            const active = selectedFolderFilter === key;
            return (
              <button
                key={label}
                type="button"
                onClick={() =>
                  setSelectedFolderFilter(active ? null : key)
                }
                className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors flex flex-col items-center justify-center ${
                  active
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                    : count > 0
                    ? 'bg-[#181818] border-[#FBBF24]/50 text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                    : 'bg-[#000000] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                }`}
              >
                <span>{label}</span>
                {count > 0 && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-[#38BDF8]' : 'text-[#FBBF24]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-[#262626] space-y-2">
          <span className="block text-xs font-medium text-[#A3A3A3]">
            31 Daily Folders
          </span>
          <div className="grid grid-cols-7 sm:grid-cols-11 gap-1.5">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
              const count = dailyCounts.get(day) || 0;
              const key = `day:${day}`;
              const active = selectedFolderFilter === key;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedFolderFilter(active ? null : key)}
                  className={`min-h-[38px] px-1.5 py-1 rounded-lg border font-mono text-xs tabular-nums transition-colors flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                      : count > 0
                      ? 'bg-[#181818] border-[#FBBF24]/50 text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                      : 'bg-[#000000] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                  }`}
                >
                  <span>{String(day).padStart(2, '0')}</span>
                  {count > 0 && (
                    <span
                      className={`text-[10px] ${
                        active ? 'text-[#38BDF8]' : 'text-[#FBBF24]'
                      }`}
                    >
                      ({count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scheduled Items */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-[#A3A3A3]">
          Upcoming Tickler Items ({visiblePending.length})
        </p>
        {visiblePending.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#A3A3A3]">
            No upcoming items in this folder selection.
          </div>
        ) : (
          <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
            {visiblePending.map((item) => {
              const deleting = isDeleting(item.id);
              return (
                <div
                  key={item.id}
                  className={`px-4 py-3.5 flex items-center justify-between gap-3 ring-1 ring-inset transition-all duration-250 ease-out ${
                    deleting
                      ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                      : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-xs tabular-nums text-[#FBBF24] shrink-0">
                        {formatShortDate(item.targetDateISO)}
                      </span>
                      <span className="text-sm font-medium text-[#F5F5F5]">
                        {item.title}
                      </span>
                      {item.googleEventId && (
                        <span className="text-[11px] font-medium text-[#38BDF8] shrink-0">
                          Google Calendar
                        </span>
                      )}
                    </div>
                    {item.notes && (
                      <p className="text-xs text-[#A3A3A3] mt-1">{item.notes}</p>
                    )}
                    {item.voiceNote && (
                      <div className="mt-2 max-w-md" data-action-hover="voice">
                        <VoiceNotePlayer voiceNote={item.voiceNote} compact />
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerDelete(item.id, () => onDelete(item.id))}
                    data-action-hover="trash"
                    aria-label={`Delete tickler item ${item.title}`}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                      deleting
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {surfacedItems.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#A3A3A3]">
            Recently Surfaced into Inbox ({surfacedItems.length})
          </p>
          <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
            {surfacedItems.map((item) => {
              const deleting = isDeleting(item.id);
              return (
                <div
                  key={item.id}
                  className={`px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#A3A3A3] ring-1 ring-inset transition-all duration-250 ease-out ${
                    deleting
                      ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                      : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <CalendarClock className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                    <span className="truncate text-[#F5F5F5]">{item.title}</span>
                    <span className="tabular-nums">
                      (Surfaced {formatShortDate(item.surfacedOnISO || '')})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => triggerDelete(item.id, () => onDelete(item.id))}
                    data-action-hover="trash"
                    aria-label={`Clear surfaced tickler record ${item.title}`}
                    className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center transition-colors ${
                      deleting
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
