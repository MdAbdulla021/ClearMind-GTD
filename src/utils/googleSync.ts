import type {
  CalendarEvent,
  CalendarItemKind,
  EnergyLevel,
  GtdContext,
  InboxItem,
  NextAction,
  PriorityLevel,
  Project,
  TimeEstimate,
} from '../types/gtd';
import {
  ALL_CONTEXTS,
  addDaysToISO,
  createId,
  getLocalTodayISO,
} from './gtdLogic';
import type {
  CreateGoogleCalendarEventPayload,
  GoogleCalendarApiEvent,
  GoogleTaskApiItem,
} from './googleTypes';

const TIME_PART_REGEX = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i;
const CLEARMIND_FOOTER_PREFIX = '[ClearMind GTD]';

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function parseSingleTimeToken(
  token: string
): { hour: number; minute: number } | null {
  const match = token.trim().match(TIME_PART_REGEX);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = match[2] !== undefined ? Number(match[2]) : 0;
  const meridiem = match[3]?.toLowerCase();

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

  return { hour, minute };
}

function formatOffsetForLocalDate(
  dateISO: string,
  hour: number,
  minute: number,
  explicitOffset?: string
): string {
  if (explicitOffset) return explicitOffset;
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d, hour, minute, 0);
  // getTimezoneOffset() returns minutes behind UTC (e.g. -330 for +05:30)
  const offsetMins = -dt.getTimezoneOffset();
  const sign = offsetMins >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMins);
  return `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/**
 * Parses a human time label like "14:00", "09:30 - 10:30", or "2:15 pm – 3:00 pm"
 * into RFC3339 start/end timestamps suitable for Google Calendar Events API.
 * Returns null if the label is empty or cannot be parsed as a time of day.
 */
export function parseTimeLabelToRange(
  dateISO: string,
  timeLabel?: string,
  options?: { timeZone?: string; offsetOverride?: string }
): {
  startDateTime: string;
  endDateTime: string;
  timeZone: string;
} | null {
  if (!timeLabel || !timeLabel.trim()) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return null;

  const timeZone =
    options?.timeZone ||
    (typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : 'UTC') ||
    'UTC';

  const parts = timeLabel.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  if (parts.length === 0 || parts.length > 2) return null;

  const start = parseSingleTimeToken(parts[0]);
  if (!start) return null;

  let endDateISO = dateISO;
  let end = parts[1] ? parseSingleTimeToken(parts[1]) : null;
  if (parts[1] && !end) return null;

  if (!end) {
    const startTotal = start.hour * 60 + start.minute;
    const endTotal = startTotal + 60;
    if (endTotal >= 24 * 60) {
      endDateISO = addDaysToISO(dateISO, 1);
    }
    const wrapped = endTotal % (24 * 60);
    end = { hour: Math.floor(wrapped / 60), minute: wrapped % 60 };
  } else {
    const startTotal = start.hour * 60 + start.minute;
    const endTotal = end.hour * 60 + end.minute;
    if (endTotal <= startTotal) {
      endDateISO = addDaysToISO(dateISO, 1);
    }
  }

  const startOffset = formatOffsetForLocalDate(
    dateISO,
    start.hour,
    start.minute,
    options?.offsetOverride
  );
  const endOffset = formatOffsetForLocalDate(
    endDateISO,
    end.hour,
    end.minute,
    options?.offsetOverride
  );

  return {
    startDateTime: `${dateISO}T${pad2(start.hour)}:${pad2(start.minute)}:00${startOffset}`,
    endDateTime: `${endDateISO}T${pad2(end.hour)}:${pad2(end.minute)}:00${endOffset}`,
    timeZone,
  };
}

/**
 * Converts a ClearMind Hard Landscape or Tickler item into a Google Calendar
 * Events API creation payload.
 */
export function buildGoogleCalendarPayload(
  event: {
    title: string;
    dateISO: string;
    timeLabel?: string;
    kind: CalendarItemKind | 'tickler';
    location?: string;
    notes?: string;
  },
  options?: { timeZone?: string; offsetOverride?: string }
): CreateGoogleCalendarEventPayload {
  const kindTag =
    event.kind === 'tickler'
      ? '[ClearMind Tickler Reminder]'
      : event.kind === 'day-action'
      ? '[ClearMind Hard Landscape · Day Action]'
      : event.kind === 'day-info'
      ? '[ClearMind Hard Landscape · Day Info]'
      : '';

  const descriptionParts = [event.notes?.trim(), kindTag].filter(Boolean);
  const description =
    descriptionParts.length > 0 ? descriptionParts.join('\n\n') : undefined;

  if (event.kind !== 'tickler') {
    const parsedRange = parseTimeLabelToRange(
      event.dateISO,
      event.timeLabel,
      options
    );
    if (parsedRange) {
      return {
        summary: event.title.trim(),
        ...(description ? { description } : {}),
        ...(event.location?.trim() ? { location: event.location.trim() } : {}),
        start: {
          dateTime: parsedRange.startDateTime,
          timeZone: parsedRange.timeZone,
        },
        end: {
          dateTime: parsedRange.endDateTime,
          timeZone: parsedRange.timeZone,
        },
      };
    }
  }

  return {
    summary: event.title.trim(),
    ...(description ? { description } : {}),
    ...(event.location?.trim() ? { location: event.location.trim() } : {}),
    start: { date: event.dateISO },
    end: { date: addDaysToISO(event.dateISO, 1) },
  };
}

function formatClockHHMM(isoDateTime: string): string {
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) {
    const rawMatch = isoDateTime.match(/T(\d{2}:\d{2})/);
    return rawMatch ? rawMatch[1] : '';
  }
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

/**
 * Converts a Google Calendar API event into ClearMind's Hard Landscape model.
 * Returns null for cancelled events or events lacking a valid start date.
 */
export function formatGoogleEventToCalendarEvent(
  raw: GoogleCalendarApiEvent,
  calendarId: string
): Omit<CalendarEvent, 'id'> | null {
  if (raw.status === 'cancelled') return null;

  let dateISO = raw.start?.date;
  let timeLabel: string | undefined;
  let kind: CalendarItemKind = 'day-info';

  if (raw.start?.dateTime) {
    const startDt = new Date(raw.start.dateTime);
    dateISO = Number.isNaN(startDt.getTime())
      ? raw.start.dateTime.slice(0, 10)
      : getLocalTodayISO(startDt);
    const startClock = formatClockHHMM(raw.start.dateTime);
    const endClock = raw.end?.dateTime ? formatClockHHMM(raw.end.dateTime) : '';
    timeLabel =
      startClock && endClock && endClock !== startClock
        ? `${startClock} – ${endClock}`
        : startClock || undefined;
    kind = 'appointment';
  } else if (raw.description?.includes('Day Action')) {
    kind = 'day-action';
  }

  if (!dateISO || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) {
    return null;
  }

  const cleanedNotes = raw.description
    ?.replace(/\[ClearMind [^\]]+\]/g, '')
    .trim();

  return {
    title: (raw.summary || '(Untitled event)').trim(),
    dateISO,
    timeLabel,
    kind,
    location: raw.location?.trim() || undefined,
    notes: cleanedNotes || undefined,
    source: 'google-calendar',
    googleEventId: raw.id,
    googleCalendarId: calendarId,
    htmlLink: raw.htmlLink,
    hangoutLink: raw.hangoutLink,
  };
}

/**
 * Reconciles Google Calendar events within [windowStartISO, windowEndISO] against
 * local Hard Landscape events while preserving unlinked local items and items outside
 * the synced date window.
 */
export function mergeGoogleCalendarEvents(
  localCalendar: CalendarEvent[],
  remoteEvents: GoogleCalendarApiEvent[],
  calendarId: string,
  windowStartISO: string,
  windowEndISO: string
): {
  calendar: CalendarEvent[];
  importedCount: number;
  updatedCount: number;
  removedCount: number;
} {
  const remoteMap = new Map<string, Omit<CalendarEvent, 'id'>>();
  for (const raw of remoteEvents) {
    const formatted = formatGoogleEventToCalendarEvent(raw, calendarId);
    if (formatted && formatted.googleEventId) {
      remoteMap.set(formatted.googleEventId, formatted);
    }
  }

  const existingByGoogleId = new Map<string, CalendarEvent>();
  for (const ev of localCalendar) {
    if (ev.googleEventId && (!ev.googleCalendarId || ev.googleCalendarId === calendarId)) {
      existingByGoogleId.set(ev.googleEventId, ev);
    }
  }

  const nextCalendar: CalendarEvent[] = [];
  let updatedCount = 0;
  let removedCount = 0;

  for (const ev of localCalendar) {
    const inSyncedCalendar =
      ev.googleEventId && (!ev.googleCalendarId || ev.googleCalendarId === calendarId);
    const inWindow = ev.dateISO >= windowStartISO && ev.dateISO <= windowEndISO;

    if (!inSyncedCalendar) {
      nextCalendar.push(ev);
      continue;
    }

    const remoteMatch = remoteMap.get(ev.googleEventId!);
    if (remoteMatch) {
      nextCalendar.push({
        ...ev,
        title: remoteMatch.title,
        dateISO: remoteMatch.dateISO,
        timeLabel: remoteMatch.timeLabel,
        kind: ev.source === 'local' ? ev.kind : remoteMatch.kind,
        location: remoteMatch.location,
        notes: remoteMatch.notes ?? ev.notes,
        googleCalendarId: calendarId,
        htmlLink: remoteMatch.htmlLink,
        hangoutLink: remoteMatch.hangoutLink,
      });
      updatedCount += 1;
      remoteMap.delete(ev.googleEventId!);
    } else if (!inWindow) {
      // Outside fetched window: keep safely intact
      nextCalendar.push(ev);
    } else {
      removedCount += 1;
    }
  }

  let importedCount = 0;
  for (const remoteItem of remoteMap.values()) {
    const existing = existingByGoogleId.get(remoteItem.googleEventId!);
    if (!existing) {
      nextCalendar.push({
        id: createId('cal'),
        ...remoteItem,
      });
      importedCount += 1;
    }
  }

  return {
    calendar: nextCalendar,
    importedCount,
    updatedCount,
    removedCount,
  };
}

/**
 * Imports open tasks from a chosen Google Tasks capture list (e.g. "My Tasks") into
 * ClearMind Inbox without duplicating tasks already in Inbox, Next Actions, or
 * previously imported history.
 */
export function reconcileInboxWithGoogleTasks(
  localInbox: InboxItem[],
  localNextActions: NextAction[],
  remoteTasks: GoogleTaskApiItem[],
  sourceTaskListId: string,
  previouslyImportedTaskIds: string[]
): {
  nextInbox: InboxItem[];
  newItems: InboxItem[];
  newlyImportedTaskIds: string[];
} {
  const seenIds = new Set<string>(previouslyImportedTaskIds);
  for (const item of localInbox) {
    if (item.googleTaskId) seenIds.add(item.googleTaskId);
  }
  for (const action of localNextActions) {
    if (action.googleTaskId) seenIds.add(action.googleTaskId);
  }

  const newItems: InboxItem[] = [];
  const newlyImportedTaskIds: string[] = [];

  for (const task of remoteTasks) {
    if (task.deleted || task.hidden) continue;
    if (task.status === 'completed') continue;
    const title = task.title?.trim();
    if (!title) continue;
    if (seenIds.has(task.id)) continue;

    seenIds.add(task.id);
    newlyImportedTaskIds.push(task.id);

    const dueLabel = task.due ? `Due ${task.due.slice(0, 10)}` : '';
    const notesParts = [task.notes?.trim(), dueLabel].filter(Boolean);

    newItems.push({
      id: createId('inb'),
      text: title,
      notes: notesParts.length > 0 ? notesParts.join(' · ') : undefined,
      createdAtISO: task.updated || new Date().toISOString(),
      source: 'google-tasks',
      googleTaskId: task.id,
      googleTaskListId: sourceTaskListId,
    });
  }

  return {
    nextInbox: newItems.length > 0 ? [...newItems, ...localInbox] : localInbox,
    newItems,
    newlyImportedTaskIds,
  };
}

/**
 * Formats a ClearMind Next Action into a Google Task payload with GTD context,
 * time, energy, priority, and project details in the task notes.
 */
export function formatNextActionForGoogleTask(
  action: NextAction,
  projectTitle?: string
): {
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
} {
  const metaParts = [
    action.context,
    action.timeMinutes >= 60 ? '1h+' : `${action.timeMinutes}m`,
    `${action.energy} energy`,
    `${action.priority} priority`,
  ];
  if (projectTitle?.trim()) {
    metaParts.push(`Project: ${projectTitle.trim()}`);
  }
  if (action.phoneNumber?.trim()) {
    metaParts.push(`Phone: ${action.phoneNumber.trim()}`);
  }
  if (action.errandLocation?.trim()) {
    metaParts.push(`Location: ${action.errandLocation.trim()}`);
  }
  if (action.agendaPerson?.trim()) {
    metaParts.push(`Agenda: ${action.agendaPerson.trim()}`);
  }

  const footer = `${CLEARMIND_FOOTER_PREFIX} ${metaParts.join(' | ')}`;
  const userNotes = action.notes?.trim();

  return {
    title: action.title.trim(),
    notes: userNotes ? `${userNotes}\n\n${footer}` : footer,
    status: action.completed ? 'completed' : 'needsAction',
  };
}

function inferContextFromText(text: string): GtdContext {
  const lower = text.toLowerCase();
  for (const ctx of ALL_CONTEXTS) {
    if (lower.includes(ctx.toLowerCase())) {
      return ctx;
    }
  }
  return '@Anywhere';
}

function inferTimeFromText(text: string): TimeEstimate {
  if (/\b5m\b|\b5 min/i.test(text)) return 5;
  if (/\b30m\b|\b30 min/i.test(text)) return 30;
  if (/\b1h\+|\b60m\b|\b60 min/i.test(text)) return 60;
  return 15;
}

function inferEnergyFromText(text: string): EnergyLevel {
  if (/\blow energy\b/i.test(text)) return 'low';
  if (/\bhigh energy\b/i.test(text)) return 'high';
  return 'medium';
}

function inferPriorityFromText(text: string): PriorityLevel {
  if (/\bhigh priority\b/i.test(text)) return 'high';
  if (/\blow priority\b/i.test(text)) return 'low';
  return 'medium';
}

export interface NextActionsSyncPlan {
  toCreateRemote: Array<{
    localActionId: string;
    payload: { title: string; notes?: string; status: 'needsAction' | 'completed' };
  }>;
  toPatchRemote: Array<{
    localActionId: string;
    googleTaskId: string;
    status: 'needsAction' | 'completed';
  }>;
  localStatusUpdates: Array<{
    localActionId: string;
    completed: boolean;
    completedAtISO?: string;
    googleUpdatedAtISO?: string;
  }>;
  toAddLocal: NextAction[];
}

/**
 * Computes a deterministic two-way sync plan between ClearMind's Next Actions and
 * the dedicated "ClearMind Next Actions" Google Task list.
 */
export function planNextActionsSync(
  localActions: NextAction[],
  remoteTasks: GoogleTaskApiItem[],
  targetListId: string,
  projects: Project[]
): NextActionsSyncPlan {
  const projectMap = new Map<string, string>();
  for (const p of projects) {
    projectMap.set(p.id, p.title);
  }

  const remoteById = new Map<string, GoogleTaskApiItem>();
  for (const task of remoteTasks) {
    if (!task.deleted) {
      remoteById.set(task.id, task);
    }
  }

  const toCreateRemote: NextActionsSyncPlan['toCreateRemote'] = [];
  const toPatchRemote: NextActionsSyncPlan['toPatchRemote'] = [];
  const localStatusUpdates: NextActionsSyncPlan['localStatusUpdates'] = [];
  const linkedRemoteIds = new Set<string>();

  for (const action of localActions) {
    if (action.googleTaskId) {
      linkedRemoteIds.add(action.googleTaskId);
      const remote = remoteById.get(action.googleTaskId);
      if (!remote) continue;

      const remoteCompleted = remote.status === 'completed';
      if (remoteCompleted !== action.completed) {
        const remoteUpdated = remote.updated || '';
        const lastKnownRemote = action.googleUpdatedAtISO || '';
        const localStamp = action.completedAtISO || action.createdAtISO;

        // If remote changed since our last sync (or remote completed while local open & local wasn't newly toggled), accept remote
        if (
          (remoteUpdated && remoteUpdated > lastKnownRemote && remoteUpdated >= localStamp) ||
          (remoteCompleted && !action.completed && !lastKnownRemote)
        ) {
          localStatusUpdates.push({
            localActionId: action.id,
            completed: remoteCompleted,
            completedAtISO: remoteCompleted
              ? remote.completed || remote.updated || new Date().toISOString()
              : undefined,
            googleUpdatedAtISO: remote.updated,
          });
        } else {
          toPatchRemote.push({
            localActionId: action.id,
            googleTaskId: action.googleTaskId,
            status: action.completed ? 'completed' : 'needsAction',
          });
        }
      }
      continue;
    }

    // Push open local actions that don't have a Google Task yet
    if (!action.completed) {
      const projectTitle = action.projectId
        ? projectMap.get(action.projectId)
        : undefined;
      toCreateRemote.push({
        localActionId: action.id,
        payload: formatNextActionForGoogleTask(action, projectTitle),
      });
    }
  }

  const toAddLocal: NextAction[] = [];
  for (const task of remoteTasks) {
    if (task.deleted || task.hidden) continue;
    if (task.status === 'completed') continue;
    if (linkedRemoteIds.has(task.id)) continue;

    const title = task.title?.trim();
    if (!title) continue;

    const combinedText = `${title}\n${task.notes || ''}`;
    const strippedNotes = task.notes
      ?.replace(/\[ClearMind GTD\][^\n]*/g, '')
      .trim();

    toAddLocal.push({
      id: createId('na'),
      title,
      context: inferContextFromText(combinedText),
      timeMinutes: inferTimeFromText(combinedText),
      energy: inferEnergyFromText(combinedText),
      priority: inferPriorityFromText(combinedText),
      notes: strippedNotes || undefined,
      completed: false,
      createdAtISO: task.updated || new Date().toISOString(),
      googleTaskId: task.id,
      googleTaskListId: targetListId,
      googleUpdatedAtISO: task.updated,
    });
  }

  return {
    toCreateRemote,
    toPatchRemote,
    localStatusUpdates,
    toAddLocal,
  };
}
