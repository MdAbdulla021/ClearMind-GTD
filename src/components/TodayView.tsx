import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Inbox,
  MapPin,
  Phone,
  Plus,
  Trash2,
  Video,
  Zap,
} from 'lucide-react';
import type { GoogleSyncRunState } from '../hooks/useGoogleIntegrations';
import type {
  CalendarEvent,
  CalendarItemKind,
  EnergyLevel,
  GtdContext,
  InboxItem,
  NextAction,
  Project,
  TimeEstimate,
} from '../types/gtd';
import {
  FOUR_CRITERIA_CONTEXTS,
  filterAndSortNextActions,
  formatShortDate,
  getCalendarEventsForDate,
  getLocalTodayISO,
} from '../utils/gtdLogic';
import { useActionFeedback } from '../hooks/useActionFeedback';
import { appendDictatedText } from '../utils/voiceLogic';
import { GoogleSyncActionChip, GoogleSyncAlert } from './GoogleSyncBanner';
import { VoiceMicButton } from './VoiceControls';

interface TodayViewProps {
  calendar: CalendarEvent[];
  nextActions: NextAction[];
  projects: Project[];
  inbox: InboxItem[];
  onToggleActionComplete: (id: string) => void;
  onAddCalendarEvent: (
    ev: {
      title: string;
      dateISO: string;
      timeLabel?: string;
      kind: CalendarItemKind;
      location?: string;
    },
    alsoAddToGoogle?: boolean
  ) => void;
  onDeleteCalendarEvent: (id: string) => void;
  onGoToInbox: () => void;
  onStartProcess: () => void;
  googleConnected: boolean;
  googleConnecting: boolean;
  googleCalendarEnabled: boolean;
  googleSyncState: GoogleSyncRunState;
  googleSyncError: string | null;
  googleErrorHelpUrl: string | null;
  onConnectGoogle: () => void;
  onSyncGoogleCalendar: () => void;
}

const TIME_OPTIONS: Array<{ value: TimeEstimate | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Any time' },
  { value: 5, label: '5m' },
  { value: 15, label: '15m' },
  { value: 30, label: '30m' },
  { value: 60, label: '1h+' },
];

const ENERGY_OPTIONS: Array<{ value: EnergyLevel | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Any energy' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export function TodayView({
  calendar,
  nextActions,
  projects,
  inbox,
  onToggleActionComplete,
  onAddCalendarEvent,
  onDeleteCalendarEvent,
  onGoToInbox,
  onStartProcess,
  googleConnected,
  googleConnecting,
  googleCalendarEnabled,
  googleSyncState,
  googleSyncError,
  googleErrorHelpUrl,
  onConnectGoogle,
  onSyncGoogleCalendar,
}: TodayViewProps) {
  const todayISO = getLocalTodayISO();
  const [selectedContext, setSelectedContext] = useState<GtdContext | 'ALL'>('ALL');
  const [maxTime, setMaxTime] = useState<TimeEstimate | 'ALL'>('ALL');
  const [energy, setEnergy] = useState<EnergyLevel | 'ALL'>('ALL');
  const [showAddCal, setShowAddCal] = useState(false);
  const { isCompleting, isDeleting, triggerComplete, triggerDelete } =
    useActionFeedback();

  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState(todayISO);
  const [calTime, setCalTime] = useState('');
  const [calKind, setCalKind] = useState<CalendarItemKind>('appointment');
  const [calLocation, setCalLocation] = useState('');
  const [alsoPushGoogle, setAlsoPushGoogle] = useState(true);
  const [calError, setCalError] = useState('');

  const todayEvents = useMemo(
    () => getCalendarEventsForDate(calendar, todayISO),
    [calendar, todayISO]
  );

  const upcomingEvents = useMemo(
    () =>
      calendar
        .filter((ev) => ev.dateISO > todayISO)
        .sort((a, b) => a.dateISO.localeCompare(b.dateISO))
        .slice(0, 4),
    [calendar, todayISO]
  );

  const recommendedActions = useMemo(
    () =>
      filterAndSortNextActions(nextActions, {
        context: selectedContext,
        maxTime,
        energy,
      }),
    [nextActions, selectedContext, maxTime, energy]
  );

  const surfacedTicklerItems = useMemo(
    () => inbox.filter((item) => item.fromTickler),
    [inbox]
  );

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const todayDisplay = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const handleAddCalendar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calTitle.trim()) {
      setCalError('Enter an appointment or day-specific event title.');
      return;
    }
    onAddCalendarEvent(
      {
        title: calTitle.trim(),
        dateISO: calDate || todayISO,
        timeLabel: calTime.trim() || undefined,
        kind: calKind,
        location: calLocation.trim() || undefined,
      },
      googleConnected && googleCalendarEnabled && alsoPushGoogle
    );
    setCalTitle('');
    setCalTime('');
    setCalLocation('');
    setCalError('');
    setShowAddCal(false);
  };

  const resetFilters = () => {
    setSelectedContext('ALL');
    setMaxTime('ALL');
    setEnergy('ALL');
  };

  const hasActiveFilters =
    selectedContext !== 'ALL' || maxTime !== 'ALL' || energy !== 'ALL';

  return (
    <div className="space-y-8">
      <header className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#A3A3A3]">{todayDisplay}</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F5] mt-1">
            Today
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {inbox.length > 0 && (
            <button
              type="button"
              onClick={onStartProcess}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap"
            >
              Process Inbox ({inbox.length})
            </button>
          )}
        </div>
      </header>

      {surfacedTicklerItems.length > 0 && (
        <section
          aria-label="Surfaced Tickler reminders"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-[#0D0D0D] border border-[#262626]"
        >
          <div className="flex items-start sm:items-center gap-3">
            <Inbox className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <div className="text-sm text-[#F5F5F5]">
              <span className="font-medium">
                {surfacedTicklerItems.length} Tickler{' '}
                {surfacedTicklerItems.length === 1 ? 'reminder' : 'reminders'} surfaced to Inbox today:
              </span>{' '}
              <span className="text-[#A3A3A3]">
                {surfacedTicklerItems.map((t) => t.text).join(', ')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToInbox}
            className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#181818] border border-[#262626] text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Review in Inbox
          </button>
        </section>
      )}

      {/* HARD LANDSCAPE CALENDAR */}
      <section aria-labelledby="hard-landscape-heading" className="space-y-4">
        <div className="flex flex-wrap items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="hard-landscape-heading"
              className="text-base font-semibold text-[#F5F5F5] flex items-center gap-2 whitespace-nowrap"
            >
              <Calendar className="w-4 h-4 text-[#FB7185] shrink-0" aria-hidden="true" />
              <span>Hard Landscape</span>
            </h2>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              Time-specific appointments, day-specific actions, and day-specific info.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <GoogleSyncActionChip
              connected={googleConnected}
              connecting={googleConnecting}
              enabled={googleCalendarEnabled}
              syncState={googleSyncState}
              connectLabel="Connect Google Calendar"
              syncLabel="Sync Calendar"
              onConnect={onConnectGoogle}
              onSync={onSyncGoogleCalendar}
            />
            <button
              type="button"
              onClick={() => setShowAddCal((v) => !v)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
              <span>Add Event</span>
            </button>
          </div>
        </div>

        <GoogleSyncAlert
          syncError={googleSyncError}
          errorHelpUrl={googleErrorHelpUrl}
          connected={googleConnected}
          connecting={googleConnecting}
          onConnect={onConnectGoogle}
          onRetry={onSyncGoogleCalendar}
        />

        {showAddCal && (
          <form
            onSubmit={handleAddCalendar}
            className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="cal-title" className="block text-xs text-[#A3A3A3] mb-1">
                  Time or day-specific commitment
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="cal-title"
                    type="text"
                    value={calTitle}
                    onChange={(e) => {
                      setCalTitle(e.target.value);
                      if (calError) setCalError('');
                    }}
                    placeholder="e.g., 14:00 Client architecture review"
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#FB7185]"
                  />
                  <VoiceMicButton
                    size="md"
                    label="Dictate calendar event"
                    onTranscript={(spoken) => {
                      setCalTitle((prev) => appendDictatedText(prev, spoken));
                      if (calError) setCalError('');
                    }}
                    onError={(msg) => setCalError(msg)}
                  />
                </div>
                {calError && (
                  <p className="text-xs text-[#FB7185] mt-1" role="alert">
                    {calError}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="cal-date" className="block text-xs text-[#A3A3A3] mb-1">
                  Date
                </label>
                <input
                  id="cal-date"
                  type="date"
                  value={calDate}
                  onChange={(e) => setCalDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#FB7185]"
                />
              </div>
              <div>
                <label htmlFor="cal-time" className="block text-xs text-[#A3A3A3] mb-1">
                  Time (optional)
                </label>
                <input
                  id="cal-time"
                  type="text"
                  value={calTime}
                  onChange={(e) => setCalTime(e.target.value)}
                  placeholder="e.g., 14:00 – 15:00"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#FB7185]"
                />
              </div>
              <div>
                <label htmlFor="cal-kind" className="block text-xs text-[#A3A3A3] mb-1">
                  Category
                </label>
                <select
                  id="cal-kind"
                  value={calKind}
                  onChange={(e) => setCalKind(e.target.value as CalendarItemKind)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#FB7185]"
                >
                  <option value="appointment">Time-specific appointment</option>
                  <option value="day-action">Day-specific action</option>
                  <option value="day-info">Day-specific info</option>
                </select>
              </div>
              <div>
                <label htmlFor="cal-loc" className="block text-xs text-[#A3A3A3] mb-1">
                  Location (optional)
                </label>
                <input
                  id="cal-loc"
                  type="text"
                  value={calLocation}
                  onChange={(e) => setCalLocation(e.target.value)}
                  placeholder="Room or address"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#FB7185]"
                />
              </div>
            </div>
            {googleConnected && googleCalendarEnabled && (
              <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={alsoPushGoogle}
                  onChange={(e) => setAlsoPushGoogle(e.target.checked)}
                  className="rounded border-[#262626] bg-[#0D0D0D] accent-[#FB7185]"
                />
                <span>Also add to Google Calendar</span>
              </label>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddCal(false)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#FB7185] text-[#000000] text-xs font-semibold hover:bg-[#FB7185]/90"
              >
                Save to Calendar
              </button>
            </div>
          </form>
        )}

        <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626]">
          {todayEvents.length === 0 ? (
            <div className="px-4 py-6 text-sm text-[#A3A3A3]">
              Open terrain today — no time-specific appointments on your calendar.
            </div>
          ) : (
            todayEvents.map((ev) => {
              const deleting = isDeleting(ev.id);
              return (
                <div
                  key={ev.id}
                  className={`px-4 py-3.5 flex items-center justify-between gap-4 ring-1 ring-inset transition-all duration-250 ease-out ${
                    deleting
                      ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                      : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <span className="font-mono text-xs tabular-nums text-[#FB7185] shrink-0">
                        {ev.timeLabel ? ev.timeLabel : ev.kind === 'day-action' ? 'Day Action' : 'Day Info'}
                      </span>
                      <span className="text-sm font-medium text-[#F5F5F5]">
                        {ev.title}
                      </span>
                      {ev.googleEventId && (
                        <span className="text-[11px] font-medium text-[#38BDF8] shrink-0">
                          Google Calendar
                        </span>
                      )}
                    </div>
                    {(ev.location || ev.hangoutLink || ev.htmlLink) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A3A3A3] mt-1">
                        {ev.location && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" aria-hidden="true" />
                            <span>{ev.location}</span>
                          </span>
                        )}
                        {ev.hangoutLink && (
                          <a
                            href={ev.hangoutLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-action-hover="link"
                            className="inline-flex items-center gap-1 text-[#34D399] hover:underline"
                          >
                            <Video className="w-3 h-3" aria-hidden="true" />
                            <span>Join Meet</span>
                          </a>
                        )}
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-action-hover="link"
                            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>Open</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerDelete(ev.id, () => onDeleteCalendarEvent(ev.id))}
                    data-action-hover="trash"
                    aria-label={`Remove calendar event ${ev.title}`}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
                      deleting
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}

          {upcomingEvents.length > 0 && (
            <div className="px-4 py-2.5 bg-[#000000]/40 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A3A3A3]">
              <span className="font-medium text-[#F5F5F5]/80">Coming up:</span>
              {upcomingEvents.map((ev) => (
                <span key={ev.id} className="tabular-nums">
                  {formatShortDate(ev.dateISO)}
                  {ev.timeLabel ? ` ${ev.timeLabel}` : ''} — {ev.title}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* FOUR-CRITERIA PICKER: WHAT SHOULD I DO NOW? */}
      <section aria-labelledby="four-criteria-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="four-criteria-heading"
              className="text-base font-semibold text-[#F5F5F5]"
            >
              What Should I Do Now?
            </h2>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              Filter by Context, Time Available, and Energy — ranked by Priority.
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-1 rounded-lg border border-transparent text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#38BDF8] transition-colors"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Filter Controls */}
        <div className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3.5">
          {/* 1. Context */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#A3A3A3]">
              1. Context
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by context">
              <button
                type="button"
                onClick={() => setSelectedContext('ALL')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedContext === 'ALL'
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                    : 'bg-[#181818] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                }`}
              >
                All Contexts
              </button>
              {FOUR_CRITERIA_CONTEXTS.map((ctx) => (
                <button
                  key={ctx}
                  type="button"
                  onClick={() => setSelectedContext(ctx)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedContext === ctx
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                      : 'bg-[#181818] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                  }`}
                >
                  {ctx}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Time & 3. Energy */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#A3A3A3]">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>2. Time Available</span>
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by time available">
                {TIME_OPTIONS.map((opt) => (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setMaxTime(opt.value)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium tabular-nums transition-colors whitespace-nowrap ${
                      maxTime === opt.value
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                        : 'bg-[#181818] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[#A3A3A3]">
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                <span>3. Energy</span>
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by energy level">
                {ENERGY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setEnergy(opt.value)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                      energy === opt.value
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                        : 'bg-[#181818] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 4. Priority-Ranked Matching Actions */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A3A3A3] px-1">
            <span>
              4. Sorted by priority ·{' '}
              <span className="font-mono tabular-nums text-[#F5F5F5]">
                {recommendedActions.length}
              </span>{' '}
              {recommendedActions.length === 1 ? 'action' : 'actions'} available
            </span>
          </div>

          {recommendedActions.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-center space-y-2">
              <p className="text-sm font-medium text-[#F5F5F5]">
                No next actions match your current context, time, and energy.
              </p>
              <p className="text-xs text-[#A3A3A3]">
                Broaden one of your filters or capture new items into Inbox.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
                >
                  Show All Next Actions
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
              {recommendedActions.map((action) => {
                const project = action.projectId
                  ? projectMap.get(action.projectId)
                  : undefined;
                const completing = isCompleting(action.id);

                return (
                  <div
                    key={action.id}
                    className={`px-4 py-3.5 flex items-start gap-3 ring-1 ring-inset transition-all duration-300 ease-out ${
                      completing
                        ? 'bg-[#22C55E]/15 ring-[#22C55E]/70 opacity-0 translate-x-4 scale-[0.98] pointer-events-none'
                        : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      data-action-hover="tick"
                      onClick={() =>
                        triggerComplete(action.id, () =>
                          onToggleActionComplete(action.id)
                        )
                      }
                      aria-label={`Complete action: ${action.title}`}
                      className={`min-h-[44px] min-w-[44px] -ml-2 -mt-1 flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
                        completing
                          ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                          : 'border-transparent text-[#A3A3A3] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                      }`}
                    >
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    </button>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p
                        className={`text-sm font-medium leading-snug transition-colors ${
                          completing
                            ? 'text-[#34D399] line-through'
                            : 'text-[#F5F5F5]'
                        }`}
                      >
                        {action.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[#A3A3A3]">
                        <span className="text-[#E5E5E5]">{action.context}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {action.timeMinutes >= 60 ? '1h+' : `${action.timeMinutes}m`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{action.energy} energy</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            action.priority === 'high'
                              ? 'text-[#FBBF24] font-medium'
                              : ''
                          }
                        >
                          {action.priority.charAt(0).toUpperCase() +
                            action.priority.slice(1)}{' '}
                          priority
                        </span>
                        {action.phoneNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F5F5F5]/80">
                              <Phone className="w-3 h-3" aria-hidden="true" />
                              {action.phoneNumber}
                            </span>
                          </>
                        )}
                        {project && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#A78BFA] truncate max-w-[220px]">
                              {project.title}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
