import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Inbox,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { WEEKLY_REVIEW_STEPS } from '../data/gtdConstants';
import type { GoogleSyncRunState } from '../hooks/useGoogleIntegrations';
import { useActionFeedback } from '../hooks/useActionFeedback';
import type {
  CalendarEvent,
  CalendarItemKind,
  EnergyLevel,
  GtdContext,
  GtdStore,
  InboxItem,
  MoreSectionId,
  NextAction,
  Project,
  SomedayItem,
  TabId,
  TicklerItem,
  TimeEstimate,
  WaitingForItem,
  WeeklyReviewState,
} from '../types/gtd';
import {
  buildGmailComposeUrl,
  buildGoogleMapsDirectionsUrl,
  buildTelHref,
} from '../utils/googleLinks';
import {
  FOUR_CRITERIA_CONTEXTS,
  addDaysToISO,
  filterAndSortNextActions,
  formatShortDate,
  getCalendarEventsForDate,
  getLocalTodayISO,
} from '../utils/gtdLogic';
import {
  findRecentlyEndedCalendarMeeting,
  getEndowedWeeklyReviewChecks,
  getInboxZeroReflection,
  pickDailyDiscoveryItem,
  selectBestNextAction,
  type HookMomentumState,
} from '../utils/hookEngine';
import { appendDictatedText } from '../utils/voiceLogic';
import { GoogleSyncActionChip, GoogleSyncAlert } from './GoogleSyncBanner';
import { VoiceMicButton } from './VoiceControls';

interface TodayViewProps {
  calendar: CalendarEvent[];
  nextActions: NextAction[];
  projects: Project[];
  inbox: InboxItem[];
  waitingFor?: WaitingForItem[];
  someday?: SomedayItem[];
  tickler?: TicklerItem[];
  weeklyReview?: WeeklyReviewState;
  momentum?: HookMomentumState;
  dismissedPostMeetingIds?: string[];
  onDismissPostMeeting?: (eventId: string) => void;
  onCapturePostMeeting?: (eventTitle: string) => void;
  onDelegatePostMeeting?: (eventTitle: string) => void;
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
  onNavigateTab?: (tab: TabId, moreSection?: MoreSectionId) => void;
  onBlockWeeklyReview?: () => Promise<
    { ok: boolean; targetDateISO: string; syncedToGoogle: boolean } | void
  >;
  googleConnected: boolean;
  googleConnecting: boolean;
  googleCalendarEnabled: boolean;
  googleCalendarLookaheadDays?: number;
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
  waitingFor = [],
  someday = [],
  tickler = [],
  weeklyReview,
  momentum,
  dismissedPostMeetingIds = [],
  onDismissPostMeeting,
  onCapturePostMeeting,
  onDelegatePostMeeting,
  onToggleActionComplete,
  onAddCalendarEvent,
  onDeleteCalendarEvent,
  onGoToInbox,
  onStartProcess,
  onNavigateTab,
  onBlockWeeklyReview,
  googleConnected,
  googleConnecting,
  googleCalendarEnabled,
  googleCalendarLookaheadDays = 1,
  googleSyncState,
  googleSyncError,
  googleErrorHelpUrl,
  onConnectGoogle,
  onSyncGoogleCalendar,
}: TodayViewProps) {
  const todayISO = getLocalTodayISO();
  const tomorrowISO = addDaysToISO(todayISO, 1);
  const [selectedContext, setSelectedContext] = useState<GtdContext | 'ALL'>('ALL');
  const [maxTime, setMaxTime] = useState<TimeEstimate | 'ALL'>('ALL');
  const [energy, setEnergy] = useState<EnergyLevel | 'ALL'>('ALL');
  const [showAddCal, setShowAddCal] = useState(false);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
  const [discoveryOffset, setDiscoveryOffset] = useState(0);
  const [reviewBlockMsg, setReviewBlockMsg] = useState<string | null>(null);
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
    () => getCalendarEventsForDate(calendar, tomorrowISO),
    [calendar, tomorrowISO]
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

  const bestNextAction = useMemo(
    () =>
      selectBestNextAction(nextActions, {
        context: selectedContext,
        maxTime,
        energy,
      }),
    [nextActions, selectedContext, maxTime, energy]
  );

  const twoMinWinsCount = useMemo(
    () => nextActions.filter((a) => !a.completed && a.timeMinutes <= 5).length,
    [nextActions]
  );

  const waitingFollowUpCount = useMemo(
    () => waitingFor.filter((w) => !w.completed).length,
    [waitingFor]
  );

  const miniStoreSnapshot = useMemo(
    () =>
      ({
        version: 1,
        inbox,
        nextActions,
        projects,
        calendar,
        waitingFor,
        someday,
        tickler,
        reference: [],
        checklists: [],
        horizons: {
          purpose50k: '',
          vision40k: '',
          goals30k: [],
          areas20k: [],
        },
        weeklyReview: weeklyReview || {
          completedStepIds: [],
          reflectionNote: '',
        },
      }) satisfies GtdStore,
    [inbox, nextActions, projects, calendar, waitingFor, someday, tickler, weeklyReview]
  );

  const weeklyReviewPercent = useMemo(() => {
    const endowed = getEndowedWeeklyReviewChecks(miniStoreSnapshot);
    const merged = new Set([
      ...(weeklyReview?.completedStepIds || []),
      ...endowed,
    ]);
    return Math.round((merged.size / WEEKLY_REVIEW_STEPS.length) * 100);
  }, [miniStoreSnapshot, weeklyReview?.completedStepIds]);

  const recentMeeting = useMemo(
    () =>
      findRecentlyEndedCalendarMeeting(
        calendar,
        new Date(),
        dismissedPostMeetingIds
      ),
    [calendar, dismissedPostMeetingIds]
  );

  const dailyDiscovery = useMemo(
    () => pickDailyDiscoveryItem(miniStoreSnapshot, todayISO, discoveryOffset),
    [miniStoreSnapshot, todayISO, discoveryOffset]
  );

  const inboxZeroReflection = useMemo(
    () => getInboxZeroReflection(momentum?.clarifiedThisWeek ?? 0),
    [momentum?.clarifiedThisWeek]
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

  const handleBlockReview = async () => {
    if (!onBlockWeeklyReview) return;
    const res = await onBlockWeeklyReview();
    if (res && res.ok) {
      setReviewBlockMsg(
        res.syncedToGoogle
          ? `30m Weekly Review booked on Google Calendar (${res.targetDateISO}).`
          : `30m Weekly Review added to Hard Landscape (${res.targetDateISO}).`
      );
    }
  };

  const remainingList = useMemo(
    () =>
      bestNextAction
        ? recommendedActions.filter((a) => a.id !== bestNextAction.id)
        : recommendedActions,
    [recommendedActions, bestNextAction]
  );

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#A3A3A3]">{todayDisplay}</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F5] mt-1">
            Today
          </h1>
          {momentum && (
            <p className="text-xs text-[#A3A3A3] mt-1 tabular-nums">
              {momentum.clarifiedThisWeek} clarified this week ·{' '}
              {momentum.twoMinWins} quick 2m wins ·{' '}
              {momentum.weeklyReviewsCompleted} Weekly Reviews
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {inbox.length > 0 && (
            <button
              type="button"
              onClick={onStartProcess}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-xs font-semibold text-[#000000] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors whitespace-nowrap tabular-nums"
            >
              Clarify Inbox ({inbox.length})
            </button>
          )}
        </div>
      </header>

      {/* INSTAGRAM STORIES-STYLE FOCUS STRIP */}
      <section aria-label="Quick focus rings" className="-mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => (inbox.length > 0 ? onStartProcess() : onGoToInbox())}
            className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#0D0D0D] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                inbox.length > 0 ? 'bg-[#38BDF8]' : 'bg-[#34D399]'
              }`}
              aria-hidden="true"
            />
            <span className="text-xs font-medium text-[#F5F5F5] tabular-nums">
              Inbox ({inbox.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMaxTime((prev) => (prev === 5 ? 'ALL' : 5));
            }}
            className={`min-h-[44px] px-3.5 py-2 rounded-full border transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 ${
              maxTime === 5
                ? 'bg-[#34D399]/15 border-[#34D399] text-[#34D399]'
                : 'bg-[#0D0D0D] border-[#262626] text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
            <span className="text-xs font-medium tabular-nums">
              2-Min Quick Wins ({twoMinWinsCount})
            </span>
          </button>

          <a
            href="#hard-landscape-heading"
            className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#0D0D0D] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Calendar className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
            <span className="text-xs font-medium text-[#F5F5F5] tabular-nums">
              Due Today ({todayEvents.length})
            </span>
          </a>

          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('more', 'waiting')}
              className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#0D0D0D] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
              <span className="text-xs font-medium text-[#F5F5F5] tabular-nums">
                Waiting ({waitingFollowUpCount})
              </span>
            </button>
          )}

          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('more', 'review')}
              className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#0D0D0D] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-[#A78BFA]" aria-hidden="true" />
              <span className="text-xs font-medium text-[#F5F5F5] tabular-nums">
                Weekly Review {weeklyReviewPercent}%
              </span>
            </button>
          )}
        </div>
      </section>

      {/* HOOK EXTERNAL TRIGGER: POST-MEETING CAPTURE BANNER */}
      {recentMeeting && (
        <section
          aria-label="Post-meeting follow-up prompt"
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#38BDF8]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-semibold text-[#38BDF8]">
              Post-Meeting Capture
            </p>
            <p className="text-sm text-[#F5F5F5]">
              Your <span className="font-semibold">{recentMeeting.title}</span> just ended — capture follow-ups or Waiting For items in 1 tap?
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onCapturePostMeeting && (
              <button
                type="button"
                onClick={() => {
                  onCapturePostMeeting(`Follow up from ${recentMeeting.title}`);
                  onDismissPostMeeting?.(recentMeeting.id);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#E5E5E5] text-[#000000] text-xs font-semibold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
              >
                Capture Follow-up
              </button>
            )}
            {onDelegatePostMeeting && (
              <button
                type="button"
                onClick={() => {
                  onDelegatePostMeeting(recentMeeting.title);
                  onDismissPostMeeting?.(recentMeeting.id);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#141414] border border-[#262626] text-xs font-medium text-[#FBBF24] hover:border-[#38BDF8] transition-colors whitespace-nowrap"
              >
                Add Waiting For
              </button>
            )}
            {onDismissPostMeeting && (
              <button
                type="button"
                onClick={() => onDismissPostMeeting(recentMeeting.id)}
                aria-label="Dismiss post-meeting prompt"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A3A3A3] hover:text-[#F5F5F5]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>
      )}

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

      {/* INBOX ZERO VARIABLE REWARD + POST-REWARD INVESTMENT */}
      {inbox.length === 0 && (
        <section
          aria-label="Inbox Zero celebration"
          className="p-4 sm:p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#34D399]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Inbox Zero · {inboxZeroReflection.title}</span>
            </div>
            <p className="text-sm text-[#F5F5F5]">{inboxZeroReflection.subtitle}</p>
            <p className="text-xs text-[#A3A3A3]">{inboxZeroReflection.tip}</p>
            {reviewBlockMsg && (
              <p className="text-xs text-[#38BDF8] pt-1">{reviewBlockMsg}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onBlockWeeklyReview && (
              <button
                type="button"
                onClick={() => void handleBlockReview()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#141414] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap"
              >
                Block 30m Weekly Review
              </button>
            )}
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('more', 'tickler')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#141414] border border-[#262626] text-xs font-medium text-[#FBBF24] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap"
              >
                File a Tickler
              </button>
            )}
          </div>
        </section>
      )}

      {/* RIGHT NOW: BEST 1 NEXT ACTION SPOTLIGHT (B = MAT) */}
      {bestNextAction && (
        <section
          aria-labelledby="best-action-heading"
          className="p-4 sm:p-5 rounded-2xl bg-[#0D0D0D] border border-[#38BDF8]/35 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="best-action-heading"
              className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]"
            >
              Right Now — Best 1 Next Action
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#A3A3A3]">
              {bestNextAction.context} ·{' '}
              {bestNextAction.timeMinutes >= 60
                ? '1h+'
                : `${bestNextAction.timeMinutes}m`}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() =>
                triggerComplete(bestNextAction.id, () =>
                  onToggleActionComplete(bestNextAction.id)
                )
              }
              aria-label={`Complete best next action: ${bestNextAction.title}`}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
                isCompleting(bestNextAction.id)
                  ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                  : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
              }`}
            >
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-base font-semibold text-[#F5F5F5]">
                {bestNextAction.title}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#A3A3A3]">
                <span className="capitalize">{bestNextAction.energy} energy</span>
                <span aria-hidden="true">·</span>
                <span>
                  {bestNextAction.priority.charAt(0).toUpperCase() +
                    bestNextAction.priority.slice(1)}{' '}
                  priority
                </span>
                {bestNextAction.projectId &&
                  projectMap.get(bestNextAction.projectId) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#A78BFA]">
                        {projectMap.get(bestNextAction.projectId)?.title}
                      </span>
                    </>
                  )}
              </div>

              {/* Contextual Google / Phone 1-tap action chips */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {bestNextAction.errandLocation && (
                  <a
                    href={buildGoogleMapsDirectionsUrl(
                      bestNextAction.errandLocation
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#141414] border border-[#262626] text-xs font-medium text-[#38BDF8] hover:border-[#38BDF8] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Directions: {bestNextAction.errandLocation}</span>
                  </a>
                )}
                {buildTelHref(bestNextAction.phoneNumber) && (
                  <a
                    href={buildTelHref(bestNextAction.phoneNumber)!}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#141414] border border-[#262626] text-xs font-medium text-[#34D399] hover:border-[#38BDF8] inline-flex items-center gap-1.5 whitespace-nowrap font-mono tabular-nums"
                  >
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Call {bestNextAction.phoneNumber}</span>
                  </a>
                )}
                {bestNextAction.context === '@Agendas' && (
                  <a
                    href={buildGmailComposeUrl({
                      subject: bestNextAction.title,
                      body: bestNextAction.agendaPerson
                        ? `Hi ${bestNextAction.agendaPerson}, following up on: ${bestNextAction.title}`
                        : `Following up on: ${bestNextAction.title}`,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#141414] border border-[#262626] text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Follow up via Gmail</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* HARD LANDSCAPE CALENDAR */}
      <section aria-labelledby="hard-landscape-heading" className="space-y-4">
        <div className="flex flex-wrap items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="hard-landscape-heading"
                className="text-base font-semibold text-[#F5F5F5] flex items-center gap-2 whitespace-nowrap"
              >
                <Calendar className="w-4 h-4 text-[#FB7185] shrink-0" aria-hidden="true" />
                <span>Hard Landscape</span>
              </h2>
              {googleCalendarEnabled && (
                <span className="text-[11px] font-medium text-[#38BDF8] bg-[#38BDF8]/10 border border-[#38BDF8]/25 rounded-md px-2 py-0.5 whitespace-nowrap">
                  {googleCalendarLookaheadDays <= 1
                    ? 'Syncing Today & Tomorrow only'
                    : `Syncing Today + ${googleCalendarLookaheadDays}d`}
                </span>
              )}
            </div>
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
                        {ev.location && (
                          <a
                            href={buildGoogleMapsDirectionsUrl(ev.location)}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-action-hover="link"
                            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                          >
                            <Navigation className="w-3 h-3" aria-hidden="true" />
                            <span>Directions</span>
                          </a>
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
              <span className="font-medium text-[#F5F5F5]/80">Tomorrow:</span>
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

      {/* FOUR-CRITERIA PICKER: GOOGLE MAPS-STYLE HORIZONTAL CHIPS + MOBILE SHEET */}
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
              1-tap filter by Context, Time Available, and Energy — ranked by Priority.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileFilterSheet(true)}
              className="md:hidden min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>Filters{hasActiveFilters ? ' (Active)' : ''}</span>
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1 rounded-lg border border-transparent text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#38BDF8] transition-colors"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Desktop Inline Google-Maps Style Filter Strips */}
        <div className="hidden md:block p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter by context">
            <button
              type="button"
              onClick={() => setSelectedContext('ALL')}
              className={`min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedContext === 'ALL'
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                  : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
              }`}
            >
              All Contexts
            </button>
            {FOUR_CRITERIA_CONTEXTS.map((ctx) => (
              <button
                key={ctx}
                type="button"
                onClick={() => setSelectedContext(ctx)}
                className={`min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedContext === ctx
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                    : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
                }`}
              >
                {ctx}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="flex items-center gap-1.5" role="group" aria-label="Filter by time available">
              <Clock className="w-3.5 h-3.5 text-[#A3A3A3] shrink-0" aria-hidden="true" />
              {TIME_OPTIONS.map((opt) => (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => setMaxTime(opt.value)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-full border text-xs font-medium tabular-nums transition-colors whitespace-nowrap ${
                    maxTime === opt.value
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                      : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5" role="group" aria-label="Filter by energy level">
              <Zap className="w-3.5 h-3.5 text-[#A3A3A3] shrink-0" aria-hidden="true" />
              {ENERGY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setEnergy(opt.value)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                    energy === opt.value
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                      : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Mobile Quick 1-Tap Context Bar */}
        <div className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedContext('ALL')}
            className={`min-h-[36px] px-3 rounded-full border text-xs font-medium whitespace-nowrap shrink-0 ${
              selectedContext === 'ALL'
                ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3]'
            }`}
          >
            All
          </button>
          {FOUR_CRITERIA_CONTEXTS.map((ctx) => (
            <button
              key={ctx}
              type="button"
              onClick={() => setSelectedContext(ctx)}
              className={`min-h-[36px] px-3 rounded-full border text-xs font-medium whitespace-nowrap shrink-0 ${
                selectedContext === ctx
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                  : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3]'
              }`}
            >
              {ctx}
            </button>
          ))}
        </div>

        {/* Matching Actions List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A3A3A3] px-1">
            <span>
              Sorted by priority ·{' '}
              <span className="font-mono tabular-nums text-[#F5F5F5]">
                {recommendedActions.length}
              </span>{' '}
              {recommendedActions.length === 1 ? 'action' : 'actions'} ready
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
          ) : remainingList.length > 0 ? (
            <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
              {remainingList.map((action) => {
                const project = action.projectId
                  ? projectMap.get(action.projectId)
                  : undefined;
                const completing = isCompleting(action.id);
                const telHref = buildTelHref(action.phoneNumber);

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
                        {action.errandLocation && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={buildGoogleMapsDirectionsUrl(action.errandLocation)}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-action-hover="link"
                              className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                            >
                              <Navigation className="w-3 h-3" aria-hidden="true" />
                              <span>{action.errandLocation}</span>
                            </a>
                          </>
                        )}
                        {telHref && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={telHref}
                              data-action-hover="link"
                              className="inline-flex items-center gap-1 font-mono tabular-nums text-[#34D399] hover:underline"
                            >
                              <Phone className="w-3 h-3" aria-hidden="true" />
                              <span>Call {action.phoneNumber}</span>
                            </a>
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
          ) : null}
        </div>
      </section>

      {/* REWARD OF THE HUNT: DAILY DISCOVERY VARIABLE CARD */}
      {dailyDiscovery && (
        <section
          aria-label="Daily Discovery insight"
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A78BFA]">
              Daily Discovery · {dailyDiscovery.badge}
            </p>
            <p className="text-sm font-semibold text-[#F5F5F5] truncate">
              {dailyDiscovery.title}
            </p>
            <p className="text-xs text-[#A3A3A3]">{dailyDiscovery.subtitle}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDiscoveryOffset((n) => n + 1)}
              aria-label="Show another discovery"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#141414] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reshuffle</span>
            </button>
            {dailyDiscovery.kind === 'waiting' && (
              <a
                href={buildGmailComposeUrl({
                  subject: `Quick follow-up: ${dailyDiscovery.item.title}`,
                  body: `Hi ${dailyDiscovery.item.person}, checking in on: ${dailyDiscovery.item.title}`,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#141414] border border-[#262626] text-xs font-medium text-[#38BDF8] hover:border-[#38BDF8] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Gmail</span>
              </a>
            )}
            {onNavigateTab && (
              <button
                type="button"
                onClick={() =>
                  onNavigateTab(
                    dailyDiscovery.targetTab,
                    dailyDiscovery.targetMoreSection
                  )
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E5E5E5] text-[#000000] text-xs font-semibold hover:bg-[#38BDF8] transition-colors whitespace-nowrap"
              >
                Open
              </button>
            )}
          </div>
        </section>
      )}

      {/* MOBILE CRITERIA SLIDE-UP BOTTOM SHEET */}
      {showMobileFilterSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filter next actions"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm md:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMobileFilterSheet(false);
          }}
        >
          <div className="w-full bg-[#0D0D0D] border-t border-[#262626] rounded-t-3xl p-5 space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-center">
              <span className="w-10 h-1.5 rounded-full bg-[#262626]" />
            </div>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F5F5F5]">
                Filter What To Do Now
              </h3>
              <button
                type="button"
                onClick={() => setShowMobileFilterSheet(false)}
                aria-label="Close filter sheet"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A3A3A3]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A3A3A3]">Context</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedContext('ALL')}
                  className={`min-h-[38px] px-3 rounded-full border text-xs font-medium ${
                    selectedContext === 'ALL'
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                      : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                  }`}
                >
                  All Contexts
                </button>
                {FOUR_CRITERIA_CONTEXTS.map((ctx) => (
                  <button
                    key={ctx}
                    type="button"
                    onClick={() => setSelectedContext(ctx)}
                    className={`min-h-[38px] px-3 rounded-full border text-xs font-medium ${
                      selectedContext === ctx
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                        : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                    }`}
                  >
                    {ctx}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A3A3A3]">Time Available</p>
              <div className="flex flex-wrap gap-2">
                {TIME_OPTIONS.map((opt) => (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setMaxTime(opt.value)}
                    className={`min-h-[38px] px-3 rounded-full border text-xs font-medium tabular-nums ${
                      maxTime === opt.value
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                        : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A3A3A3]">Energy Level</p>
              <div className="flex flex-wrap gap-2">
                {ENERGY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setEnergy(opt.value)}
                    className={`min-h-[38px] px-3 rounded-full border text-xs font-medium ${
                      energy === opt.value
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                        : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[44px] px-4 rounded-xl text-xs font-medium text-[#A3A3A3]"
              >
                Reset all
              </button>
              <button
                type="button"
                onClick={() => setShowMobileFilterSheet(false)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#E5E5E5] text-[#000000] text-sm font-semibold"
              >
                Show {recommendedActions.length} Actions
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
