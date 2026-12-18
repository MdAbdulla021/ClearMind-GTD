import type {
  CalendarEvent,
  EnergyLevel,
  GtdContext,
  GtdStore,
  InboxItem,
  NextAction,
  PriorityLevel,
  Project,
  TicklerItem,
  TimeEstimate,
} from '../types/gtd';

export const ALL_CONTEXTS: GtdContext[] = [
  '@Calls',
  '@At Computer',
  '@Errands',
  '@At Office',
  '@At Home',
  '@Agendas',
  '@Read/Review',
  '@Anywhere',
];

export const FOUR_CRITERIA_CONTEXTS: GtdContext[] = [
  '@Calls',
  '@At Computer',
  '@Errands',
  '@At Home',
  '@At Office',
  '@Agendas',
  '@Read/Review',
  '@Anywhere',
];

export const ENERGY_RANK: Record<EnergyLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

export const PRIORITY_RANK: Record<PriorityLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

export function getLocalTodayISO(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToISO(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return getLocalTodayISO(dt);
}

export function formatShortDate(dateISO: string): string {
  if (!dateISO || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return dateISO;
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Surfaces any Tickler File items whose targetDateISO <= todayISO and have not yet
 * been surfaced into Inbox. Keeps already-surfaced items untouched and prepends newly
 * surfaced items to Inbox with `fromTickler: true`.
 */
export function surfaceDueTicklerItems(
  store: GtdStore,
  todayISO: string
): { store: GtdStore; surfacedCount: number } {
  let surfacedCount = 0;
  const newInboxItems: InboxItem[] = [];

  const updatedTickler: TicklerItem[] = store.tickler.map((item) => {
    if (!item.surfacedOnISO && item.targetDateISO <= todayISO) {
      surfacedCount += 1;
      newInboxItems.push({
        id: createId('inb'),
        text: item.title,
        notes: item.notes,
        voiceNote: item.voiceNote,
        createdAtISO: `${todayISO}T08:00:00`,
        fromTickler: true,
        ticklerDateISO: item.targetDateISO,
      });
      return { ...item, surfacedOnISO: todayISO };
    }
    return item;
  });

  if (surfacedCount === 0) {
    return { store, surfacedCount: 0 };
  }

  return {
    surfacedCount,
    store: {
      ...store,
      inbox: [...newInboxItems, ...store.inbox],
      tickler: updatedTickler,
    },
  };
}

export interface ActionFilterCriteria {
  context: GtdContext | 'ALL';
  maxTime: TimeEstimate | 'ALL';
  energy: EnergyLevel | 'ALL';
}

/**
 * Implements David Allen's Four-Criteria Model for Choosing Actions in the Moment:
 * 1) Context (exact match or @Anywhere when filtering specific location, or exact context filter)
 * 2) Time Available (tasks whose estimate <= available time)
 * 3) Energy Available (tasks requiring <= available energy)
 * 4) Priority (sorted high -> medium -> low, then oldest first)
 */
export function filterAndSortNextActions(
  actions: NextAction[],
  criteria: ActionFilterCriteria
): NextAction[] {
  return actions
    .filter((action) => !action.completed)
    .filter((action) => {
      if (criteria.context === 'ALL') return true;
      if (criteria.context === '@Anywhere') {
        return action.context === '@Anywhere';
      }
      return action.context === criteria.context || action.context === '@Anywhere';
    })
    .filter((action) => {
      if (criteria.maxTime === 'ALL') return true;
      return action.timeMinutes <= criteria.maxTime;
    })
    .filter((action) => {
      if (criteria.energy === 'ALL') return true;
      return ENERGY_RANK[action.energy] <= ENERGY_RANK[criteria.energy];
    })
    .sort((a, b) => {
      const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (pDiff !== 0) return pDiff;
      const tDiff = a.timeMinutes - b.timeMinutes;
      if (tDiff !== 0) return tDiff;
      return a.createdAtISO.localeCompare(b.createdAtISO);
    });
}

export function projectHasNextAction(
  projectId: string,
  nextActions: NextAction[]
): boolean {
  return nextActions.some(
    (action) => action.projectId === projectId && !action.completed
  );
}

export function getProjectsMissingNextAction(
  projects: Project[],
  nextActions: NextAction[]
): Project[] {
  return projects.filter(
    (project) =>
      project.status === 'active' && !projectHasNextAction(project.id, nextActions)
  );
}

const VAGUE_NOUNS = new Set([
  'tires',
  'car',
  'meeting',
  'mom',
  'dad',
  'taxes',
  'dentist',
  'doctor',
  'bank',
  'email',
  'emails',
  'budget',
  'report',
  'vacation',
  'trip',
  'laptop',
  'kitchen',
  'garage',
  'resume',
  'insurance',
]);

const ACTION_VERB_STARTERS = [
  'call',
  'email',
  'text',
  'message',
  'draft',
  'write',
  'send',
  'schedule',
  'book',
  'buy',
  'pick up',
  'order',
  'research',
  'review',
  'read',
  'ask',
  'talk',
  'discuss',
  'pay',
  'submit',
  'clean',
  'organize',
  'fix',
  'replace',
  'check',
  'confirm',
  'update',
  'create',
  'brainstorm',
  'outline',
  'print',
  'scan',
  'measure',
  'compare',
];

/**
 * Provides a helpful GTD coaching hint when a user enters a vague "stuff" label
 * instead of a concrete next physical action.
 */
export function getActionClarityHint(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  const words = lower.split(/\s+/).filter(Boolean);

  if (words.length === 1 || VAGUE_NOUNS.has(lower)) {
    return `"${trimmed}" sounds like a topic rather than a physical action. Try starting with a verb like "Call...", "Draft...", or "Research...".`;
  }

  const startsWithVerb = ACTION_VERB_STARTERS.some(
    (verb) => lower === verb || lower.startsWith(`${verb} `)
  );

  if (!startsWithVerb && words.length <= 2) {
    return `Make sure this describes the very next physical, visible action (e.g., "Call tire shop for winter quotes").`;
  }

  return null;
}

export function getCalendarEventsForDate(
  calendar: CalendarEvent[],
  dateISO: string
): CalendarEvent[] {
  return calendar
    .filter((ev) => ev.dateISO === dateISO)
    .sort((a, b) => {
      if (a.timeLabel && b.timeLabel) return a.timeLabel.localeCompare(b.timeLabel);
      if (a.timeLabel) return -1;
      if (b.timeLabel) return 1;
      return a.title.localeCompare(b.title);
    });
}

export function exportGtdData(store: GtdStore): string {
  return JSON.stringify(store, null, 2);
}

export function parseAndValidateImport(rawJson: string): {
  ok: true;
  data: GtdStore;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as Partial<GtdStore>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Backup file must contain a JSON object.' };
    }
    const requiredArrays: Array<keyof GtdStore> = [
      'inbox',
      'nextActions',
      'projects',
      'calendar',
      'waitingFor',
      'someday',
      'tickler',
      'reference',
      'checklists',
    ];
    for (const key of requiredArrays) {
      if (!Array.isArray(parsed[key])) {
        return { ok: false, error: `Invalid backup format: missing "${key}" list.` };
      }
    }
    if (!parsed.horizons || typeof parsed.horizons !== 'object') {
      return { ok: false, error: 'Invalid backup format: missing horizons data.' };
    }
    if (!parsed.weeklyReview || typeof parsed.weeklyReview !== 'object') {
      return { ok: false, error: 'Invalid backup format: missing weekly review data.' };
    }

    return { ok: true, data: parsed as GtdStore };
  } catch {
    return { ok: false, error: 'Could not parse JSON file. Please check the file contents.' };
  }
}
