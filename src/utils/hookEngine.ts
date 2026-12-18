import type {
  CalendarEvent,
  GtdContext,
  GtdStore,
  MoreSectionId,
  NextAction,
  PriorityLevel,
  SomedayItem,
  TabId,
  TicklerItem,
  TimeEstimate,
  WaitingForItem,
} from '../types/gtd';
import { WEEKLY_REVIEW_STEPS } from '../data/gtdConstants';
import {
  type ActionFilterCriteria,
  filterAndSortNextActions,
  getLocalTodayISO,
  getProjectsMissingNextAction,
} from './gtdLogic';
import { parseGoogleMapsShareOrText } from './googleLinks';

const MOMENTUM_STORAGE_PREFIX = 'clearmind_hook_momentum_v1';
const REMINDER_STORAGE_PREFIX = 'clearmind_hook_reminders_v1';

export interface HookMomentumState {
  weekKey: string;
  clarifiedThisWeek: number;
  twoMinWins: number;
  totalClarified: number;
  weeklyReviewsCompleted: number;
  lastReviewDateISO?: string;
}

export interface HookReminderSchedule {
  enabled: boolean;
  morningTime: string;
  eveningSweepTime: string;
  weeklyReviewDay: number; // 0=Sun..6=Sat
  weeklyReviewTime: string;
  dismissedPostMeetingIds: string[];
}

export const DEFAULT_REMINDER_SCHEDULE: HookReminderSchedule = {
  enabled: false,
  morningTime: '08:30',
  eveningSweepTime: '18:30',
  weeklyReviewDay: 5, // Friday afternoon calm review
  weeklyReviewTime: '15:00',
  dismissedPostMeetingIds: [],
};

export function getIsoWeekKey(now: Date = new Date()): string {
  const utc = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function loadHookMomentum(
  uid?: string,
  now: Date = new Date()
): HookMomentumState {
  const currentWeek = getIsoWeekKey(now);
  const blank: HookMomentumState = {
    weekKey: currentWeek,
    clarifiedThisWeek: 0,
    twoMinWins: 0,
    totalClarified: 0,
    weeklyReviewsCompleted: 0,
  };
  if (typeof localStorage === 'undefined' || !uid) return blank;
  try {
    const raw = localStorage.getItem(`${MOMENTUM_STORAGE_PREFIX}_${uid}`);
    if (!raw) return blank;
    const parsed = JSON.parse(raw) as Partial<HookMomentumState>;
    const sameWeek = parsed.weekKey === currentWeek;
    return {
      weekKey: currentWeek,
      clarifiedThisWeek: sameWeek ? Math.max(0, Number(parsed.clarifiedThisWeek || 0)) : 0,
      twoMinWins: sameWeek ? Math.max(0, Number(parsed.twoMinWins || 0)) : 0,
      totalClarified: Math.max(0, Number(parsed.totalClarified || 0)),
      weeklyReviewsCompleted: Math.max(0, Number(parsed.weeklyReviewsCompleted || 0)),
      lastReviewDateISO: parsed.lastReviewDateISO,
    };
  } catch {
    return blank;
  }
}

function saveHookMomentum(uid: string | undefined, state: HookMomentumState): HookMomentumState {
  if (typeof localStorage !== 'undefined' && uid) {
    try {
      localStorage.setItem(`${MOMENTUM_STORAGE_PREFIX}_${uid}`, JSON.stringify(state));
    } catch {
      // Ignore storage errors cleanly
    }
  }
  return state;
}

export function recordClarifiedMomentum(
  uid: string | undefined,
  isTwoMinWin = false,
  now: Date = new Date()
): HookMomentumState {
  const current = loadHookMomentum(uid, now);
  return saveHookMomentum(uid, {
    ...current,
    clarifiedThisWeek: current.clarifiedThisWeek + 1,
    twoMinWins: current.twoMinWins + (isTwoMinWin ? 1 : 0),
    totalClarified: current.totalClarified + 1,
  });
}

export function recordWeeklyReviewMomentum(
  uid: string | undefined,
  now: Date = new Date()
): HookMomentumState {
  const current = loadHookMomentum(uid, now);
  return saveHookMomentum(uid, {
    ...current,
    weeklyReviewsCompleted: current.weeklyReviewsCompleted + 1,
    lastReviewDateISO: getLocalTodayISO(now),
  });
}

export function loadReminderSchedule(uid?: string): HookReminderSchedule {
  if (typeof localStorage === 'undefined' || !uid) {
    return { ...DEFAULT_REMINDER_SCHEDULE };
  }
  try {
    const raw = localStorage.getItem(`${REMINDER_STORAGE_PREFIX}_${uid}`);
    if (!raw) return { ...DEFAULT_REMINDER_SCHEDULE };
    const parsed = JSON.parse(raw) as Partial<HookReminderSchedule>;
    return {
      enabled: Boolean(parsed.enabled),
      morningTime: parsed.morningTime || DEFAULT_REMINDER_SCHEDULE.morningTime,
      eveningSweepTime:
        parsed.eveningSweepTime || DEFAULT_REMINDER_SCHEDULE.eveningSweepTime,
      weeklyReviewDay:
        typeof parsed.weeklyReviewDay === 'number'
          ? parsed.weeklyReviewDay
          : DEFAULT_REMINDER_SCHEDULE.weeklyReviewDay,
      weeklyReviewTime:
        parsed.weeklyReviewTime || DEFAULT_REMINDER_SCHEDULE.weeklyReviewTime,
      dismissedPostMeetingIds: Array.isArray(parsed.dismissedPostMeetingIds)
        ? parsed.dismissedPostMeetingIds.slice(-100)
        : [],
    };
  } catch {
    return { ...DEFAULT_REMINDER_SCHEDULE };
  }
}

export function saveReminderSchedule(
  uid: string | undefined,
  patch: Partial<HookReminderSchedule>
): HookReminderSchedule {
  const current = loadReminderSchedule(uid);
  const next: HookReminderSchedule = {
    ...current,
    ...patch,
    dismissedPostMeetingIds: (
      patch.dismissedPostMeetingIds ?? current.dismissedPostMeetingIds
    ).slice(-100),
  };
  if (typeof localStorage !== 'undefined' && uid) {
    try {
      localStorage.setItem(`${REMINDER_STORAGE_PREFIX}_${uid}`, JSON.stringify(next));
    } catch {
      // Ignore storage errors cleanly
    }
  }
  return next;
}

export function dismissPostMeetingTrigger(
  uid: string | undefined,
  eventId: string
): HookReminderSchedule {
  const current = loadReminderSchedule(uid);
  if (current.dismissedPostMeetingIds.includes(eventId)) return current;
  return saveReminderSchedule(uid, {
    dismissedPostMeetingIds: [...current.dismissedPostMeetingIds, eventId],
  });
}

/**
 * Endowed Progress Effect: detects GTD criteria that are already satisfied
 * so the Weekly Review never starts at an intimidating 0%.
 */
export function getEndowedWeeklyReviewChecks(store: GtdStore): string[] {
  const autoIds: string[] = [];
  if (store.inbox.length === 0) {
    autoIds.push('wr_inbox');
  }
  const activeProjects = store.projects.filter((p) => p.status === 'active');
  if (
    activeProjects.length > 0 &&
    getProjectsMissingNextAction(store.projects, store.nextActions).length === 0
  ) {
    autoIds.push('wr_projects');
  }
  if (store.calendar.length > 0) {
    autoIds.push('wr_calendar');
  }
  return autoIds;
}

/**
 * Single source of truth for Weekly Review step count and percentage across
 * Today Focus Rings, More GTD Tools cards, and the Guided Weekly Review view.
 */
export function getEffectiveWeeklyReviewProgress(store: GtdStore): {
  endowedStepIds: string[];
  completedCount: number;
  totalCount: number;
  percent: number;
} {
  const endowedStepIds = getEndowedWeeklyReviewChecks(store);
  const merged = new Set([
    ...(store.weeklyReview?.completedStepIds || []),
    ...endowedStepIds,
  ]);
  const totalCount = WEEKLY_REVIEW_STEPS.length;
  const completedCount = merged.size;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  return { endowedStepIds, completedCount, totalCount, percent };
}

/**
 * Reduces Paradox of Choice (Fogg Ability): surfaces the single best Next Action
 * matching the user's current Context, Time, Energy, and Priority.
 */
export function selectBestNextAction(
  actions: NextAction[],
  criteria: ActionFilterCriteria
): NextAction | null {
  const sorted = filterAndSortNextActions(actions, criteria);
  return sorted[0] || null;
}

function parseClockMinutes(token: string): number | null {
  const m = token.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] !== undefined ? Number(m[2]) : 0;
  const meridiem = m[3]?.toLowerCase();
  if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute > 59) {
    return null;
  }
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return hour * 60 + minute;
}

function getEventEndMinutes(timeLabel?: string): number | null {
  if (!timeLabel) return null;
  const parts = timeLabel.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length >= 2) {
    return parseClockMinutes(parts[1]);
  }
  const start = parseClockMinutes(parts[0]);
  return start !== null ? start + 60 : null;
}

/**
 * Any.do post-meeting external trigger: finds the most recent Google Calendar
 * or Hard Landscape appointment from today that ended within the last 3 hours.
 */
export function findRecentlyEndedCalendarMeeting(
  calendar: CalendarEvent[],
  now: Date = new Date(),
  dismissedIds: string[] = []
): CalendarEvent | null {
  const todayISO = getLocalTodayISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const dismissed = new Set(dismissedIds);

  let best: { event: CalendarEvent; minutesAgo: number } | null = null;
  for (const ev of calendar) {
    if (ev.dateISO !== todayISO) continue;
    if (ev.kind !== 'appointment') continue;
    if (dismissed.has(ev.id)) continue;
    const endMinutes = getEventEndMinutes(ev.timeLabel);
    if (endMinutes === null) continue;
    const diff = nowMinutes - endMinutes;
    if (diff >= 0 && diff <= 180) {
      if (!best || diff < best.minutesAgo) {
        best = { event: ev, minutesAgo: diff };
      }
    }
  }
  return best?.event ?? null;
}

export type DailyDiscoveryItem =
  | {
      kind: 'tickler';
      title: string;
      subtitle: string;
      badge: string;
      targetTab: TabId;
      targetMoreSection?: MoreSectionId;
      item: TicklerItem;
    }
  | {
      kind: 'waiting';
      title: string;
      subtitle: string;
      badge: string;
      targetTab: TabId;
      targetMoreSection?: MoreSectionId;
      item: WaitingForItem;
    }
  | {
      kind: 'someday';
      title: string;
      subtitle: string;
      badge: string;
      targetTab: TabId;
      targetMoreSection?: MoreSectionId;
      item: SomedayItem;
    };

function daysBetweenISO(olderISO: string, newerISO: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(olderISO) || !/^\d{4}-\d{2}-\d{2}$/.test(newerISO)) {
    return 0;
  }
  const a = new Date(`${olderISO}T00:00:00Z`).getTime();
  const b = new Date(`${newerISO}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

/**
 * Reward of the Hunt: variably surfaces ONE meaningful discovery from
 * Tickler, stale Waiting For, or Someday/Maybe without nagging.
 */
export function pickDailyDiscoveryItem(
  store: GtdStore,
  todayISO: string,
  rotationOffset = 0
): DailyDiscoveryItem | null {
  const candidates: DailyDiscoveryItem[] = [];

  for (const tick of store.tickler) {
    const daysAway = daysBetweenISO(todayISO, tick.targetDateISO);
    if (!tick.surfacedOnISO && daysAway >= 0 && daysAway <= 2) {
      candidates.push({
        kind: 'tickler',
        title: tick.title,
        subtitle:
          daysAway === 0
            ? 'Arriving from your 43-Folder Tickler today.'
            : `Scheduled in your Tickler for ${tick.targetDateISO}.`,
        badge: '43-Folder Tickler',
        targetTab: 'more',
        targetMoreSection: 'tickler',
        item: tick,
      });
    }
  }

  for (const wf of store.waitingFor) {
    if (wf.completed) continue;
    const refDate = wf.lastFollowedUpISO || wf.delegatedAtISO;
    const ageDays = daysBetweenISO(refDate, todayISO);
    if (ageDays >= 4) {
      candidates.push({
        kind: 'waiting',
        title: `${wf.title} (${wf.person})`,
        subtitle: `Waiting ${ageDays} days since last update — ready for a quick nudge?`,
        badge: 'Waiting Follow-up',
        targetTab: 'more',
        targetMoreSection: 'waiting',
        item: wf,
      });
    }
  }

  for (const sm of store.someday) {
    const ageDays = daysBetweenISO(sm.createdAtISO, todayISO);
    candidates.push({
      kind: 'someday',
      title: sm.title,
      subtitle:
        ageDays >= 7
          ? `Parked in ${sm.category} ${ageDays} days ago — ready to promote or keep incubating?`
          : `Saved in Someday / Maybe (${sm.category}).`,
      badge: `Someday · ${sm.category}`,
      targetTab: 'more',
      targetMoreSection: 'someday',
      item: sm,
    });
  }

  if (candidates.length === 0) return null;
  const daySeed = Number(todayISO.replace(/-/g, '')) || 0;
  const idx = Math.abs(daySeed + rotationOffset) % candidates.length;
  return candidates[idx];
}

const INBOX_ZERO_REFLECTIONS = [
  {
    title: 'Mind Like Water',
    subtitle: 'Your Inbox is empty — every open loop now lives in a trusted bucket.',
    tip: 'Notice the calm space left over when nothing is tugging at your attention.',
  },
  {
    title: 'Zero Open Loops',
    subtitle: 'Every captured thought has been clarified and organized.',
    tip: 'Pick one crisp Next Action from Today or step away guilt-free.',
  },
  {
    title: 'Clean Slate Achieved',
    subtitle: 'Inbox Zero means your choices are now conscious, not reactive.',
    tip: 'A quick 20-second Tickler or Review block keeps tomorrow just as light.',
  },
  {
    title: 'Clear Headroom',
    subtitle: 'Inbox is clear and your external brain holds the details.',
    tip: 'Protect this momentum with a calm Weekly Review on your calendar.',
  },
];

export function getInboxZeroReflection(seed = 0): {
  title: string;
  subtitle: string;
  tip: string;
} {
  const idx = Math.abs(seed) % INBOX_ZERO_REFLECTIONS.length;
  return INBOX_ZERO_REFLECTIONS[idx];
}

export interface CommandSearchResult {
  id: string;
  type:
    | 'inbox'
    | 'next-action'
    | 'project'
    | 'waiting'
    | 'someday'
    | 'reference'
    | 'calendar'
    | 'place';
  title: string;
  subtitle: string;
  targetTab: TabId;
  targetMoreSection?: MoreSectionId;
  projectId?: string;
  mapsQuery?: string;
  phoneNumber?: string;
}

export function searchWorkspace(
  store: GtdStore,
  query: string,
  frequentPlaces: string[] = []
): CommandSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const results: CommandSearchResult[] = [];

  for (const item of store.inbox) {
    if (
      item.text.toLowerCase().includes(q) ||
      item.notes?.toLowerCase().includes(q) ||
      item.detectedLocation?.toLowerCase().includes(q)
    ) {
      results.push({
        id: `cmd_inb_${item.id}`,
        type: 'inbox',
        title: item.text,
        subtitle: `Inbox · ${item.notes || 'Waiting to clarify'}`,
        targetTab: 'inbox',
        mapsQuery: item.detectedLocation,
      });
    }
  }

  for (const act of store.nextActions) {
    if (act.completed) continue;
    if (
      act.title.toLowerCase().includes(q) ||
      act.context.toLowerCase().includes(q) ||
      act.errandLocation?.toLowerCase().includes(q) ||
      act.agendaPerson?.toLowerCase().includes(q) ||
      act.notes?.toLowerCase().includes(q)
    ) {
      results.push({
        id: `cmd_na_${act.id}`,
        type: 'next-action',
        title: act.title,
        subtitle: `${act.context} · ${act.timeMinutes >= 60 ? '1h+' : `${act.timeMinutes}m`}${
          act.errandLocation ? ` · ${act.errandLocation}` : ''
        }`,
        targetTab: 'next',
        mapsQuery: act.errandLocation,
        phoneNumber: act.phoneNumber,
      });
    }
  }

  for (const proj of store.projects) {
    if (
      proj.title.toLowerCase().includes(q) ||
      proj.outcome.toLowerCase().includes(q) ||
      proj.supportNotes.toLowerCase().includes(q)
    ) {
      results.push({
        id: `cmd_proj_${proj.id}`,
        type: 'project',
        title: proj.title,
        subtitle: `Project (${proj.status}) · ${proj.outcome}`,
        targetTab: 'projects',
        projectId: proj.id,
      });
    }
  }

  for (const wf of store.waitingFor) {
    if (wf.completed) continue;
    if (
      wf.title.toLowerCase().includes(q) ||
      wf.person.toLowerCase().includes(q)
    ) {
      results.push({
        id: `cmd_wf_${wf.id}`,
        type: 'waiting',
        title: wf.title,
        subtitle: `Waiting For · ${wf.person}`,
        targetTab: 'more',
        targetMoreSection: 'waiting',
      });
    }
  }

  for (const ref of store.reference) {
    if (
      ref.title.toLowerCase().includes(q) ||
      ref.tag.toLowerCase().includes(q) ||
      ref.content.toLowerCase().includes(q)
    ) {
      results.push({
        id: `cmd_ref_${ref.id}`,
        type: 'reference',
        title: ref.title,
        subtitle: `Reference (${ref.tag})`,
        targetTab: 'more',
        targetMoreSection: 'reference',
      });
    }
  }

  for (const ev of store.calendar) {
    if (
      ev.title.toLowerCase().includes(q) ||
      ev.location?.toLowerCase().includes(q)
    ) {
      results.push({
        id: `cmd_cal_${ev.id}`,
        type: 'calendar',
        title: ev.title,
        subtitle: `Calendar · ${ev.dateISO}${ev.timeLabel ? ` ${ev.timeLabel}` : ''}`,
        targetTab: 'today',
        mapsQuery: ev.location,
      });
    }
  }

  for (const sm of store.someday) {
    if (
      sm.title.toLowerCase().includes(q) ||
      sm.category.toLowerCase().includes(q)
    ) {
      results.push({
        id: `cmd_sm_${sm.id}`,
        type: 'someday',
        title: sm.title,
        subtitle: `Someday / Maybe · ${sm.category}`,
        targetTab: 'more',
        targetMoreSection: 'someday',
      });
    }
  }

  for (const place of frequentPlaces) {
    if (place.toLowerCase().includes(q) || '@errands'.includes(q)) {
      results.push({
        id: `cmd_place_${place}`,
        type: 'place',
        title: place,
        subtitle: 'Frequent @Errands Place · Open in Google Maps',
        targetTab: 'next',
        mapsQuery: place,
      });
    }
  }

  return results.slice(0, 14);
}

export function parseWebShareParams(search: string): {
  text: string;
  notes?: string;
  sharedUrl?: string;
  detectedLocation?: string;
} | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const title = params.get('title')?.trim() || '';
  const text = params.get('text')?.trim() || '';
  const url = params.get('url')?.trim() || '';
  const isShareFlag = params.get('share') === '1';

  if (!isShareFlag && !title && !text && !url) return null;
  if (!title && !text && !url) return null;

  const mapsFromUrl = url ? parseGoogleMapsShareOrText(url) : { isMapsLink: false };
  const maps = mapsFromUrl.isMapsLink
    ? mapsFromUrl
    : parseGoogleMapsShareOrText(text);
  const mainText = title || (maps.placeName ? `Visit ${maps.placeName}` : text) || url;
  const noteParts = [
    title && text && title !== text ? text : '',
    url && url !== mainText ? url : '',
  ].filter(Boolean);

  return {
    text: mainText,
    notes: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
    sharedUrl: maps.url || url,
    detectedLocation: maps.placeName,
  };
}

export interface AiClarifySuggestion {
  actionable: boolean;
  recommendedBucket:
    | 'two-min'
    | 'next-action'
    | 'calendar'
    | 'delegate'
    | 'someday'
    | 'reference'
    | 'tickler';
  isMultiStepProject: boolean;
  suggestedProjectTitle: string;
  suggestedProjectOutcome: string;
  projectSteps: string[];
  suggestedTitle: string;
  suggestedContext: GtdContext;
  timeMinutes: TimeEstimate;
  energy: 'low' | 'medium' | 'high';
  priority: PriorityLevel;
  suggestedPerson: string;
  suggestedLocation: string;
  suggestedTag: string;
  rationale: string;
}

export function heuristicClarifySuggestion(
  text: string,
  notes?: string,
  frequentPlaces: string[] = []
): AiClarifySuggestion {
  const combined = `${text} ${notes || ''}`.trim();
  const lower = combined.toLowerCase();
  const maps = parseGoogleMapsShareOrText(combined);

  const matchedPlace =
    maps.placeName ||
    frequentPlaces.find((p) => lower.includes(p.toLowerCase())) ||
    '';

  let suggestedContext: GtdContext = '@Anywhere';
  if (/\b(call|phone|ring|dial)\b/i.test(lower)) {
    suggestedContext = '@Calls';
  } else if (
    matchedPlace ||
    /\b(buy|pick up|drop off|errand|store|grocery|pharmacy|hardware)\b/i.test(lower)
  ) {
    suggestedContext = '@Errands';
  } else if (/\b(ask|sync with|1:1|agenda|meet with)\b/i.test(lower)) {
    suggestedContext = '@Agendas';
  } else if (/\b(read|review|article|pdf|book|docs\.google)\b/i.test(lower)) {
    suggestedContext = '@Read/Review';
  } else if (/\b(email|draft|write|deploy|code|spreadsheet|doc|submit|pay)\b/i.test(lower)) {
    suggestedContext = '@At Computer';
  }

  const isWaiting = /\b(waiting on|follow up with|ask .+ to|delegate)\b/i.test(lower);
  const isSomeday = /\b(someday|maybe|bucket list|learn to|visit someday)\b/i.test(lower);
  const isReference = /^https?:\/\//i.test(text.trim()) && !matchedPlace;

  let recommendedBucket: AiClarifySuggestion['recommendedBucket'] = 'next-action';
  if (isWaiting) recommendedBucket = 'delegate';
  else if (isSomeday) recommendedBucket = 'someday';
  else if (isReference) recommendedBucket = 'reference';
  else if (/\b(quick|2 min|reply to|confirm)\b/i.test(lower)) recommendedBucket = 'two-min';

  const trimmed = text.trim();
  const suggestedTitle =
    recommendedBucket === 'next-action' &&
    !/^(call|email|buy|pick up|draft|write|review|schedule|visit|check|send|ask)\b/i.test(
      trimmed
    )
      ? suggestedContext === '@Calls'
        ? `Call ${trimmed}`
        : suggestedContext === '@Errands'
        ? `Pick up / handle ${trimmed}`
        : `Review & act on ${trimmed}`
      : trimmed;

  return {
    actionable: !isSomeday && !isReference,
    recommendedBucket,
    isMultiStepProject: false,
    suggestedProjectTitle: '',
    suggestedProjectOutcome: '',
    projectSteps: [],
    suggestedTitle,
    suggestedContext,
    timeMinutes: recommendedBucket === 'two-min' ? 5 : 15,
    energy: 'medium',
    priority: 'medium',
    suggestedPerson: '',
    suggestedLocation: matchedPlace,
    suggestedTag: isReference ? 'Links' : 'General',
    rationale: 'Local GTD clarity heuristic ready — edit any field before saving.',
  };
}
