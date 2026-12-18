import type { GtdStore } from '../types/gtd';

export type SyncStatusKind =
  | 'local-only'
  | 'synced'
  | 'syncing'
  | 'offline-queued'
  | 'offline'
  | 'error';

export interface SyncStatusBadge {
  kind: SyncStatusKind;
  label: string;
}

/**
 * Validates that a signed-in Google account has a non-empty, verified email.
 * When `allowedEmail` is provided (optional allowlist), it also enforces an exact match;
 * otherwise any verified Google user is allowed to use their own isolated workspace.
 */
export function isAllowedOwnerUser(
  email: string | null | undefined,
  emailVerified: boolean | undefined,
  allowedEmail?: string
): boolean {
  if (!email || !email.trim() || emailVerified === false) return false;
  const restricted = allowedEmail?.trim().toLowerCase();
  if (restricted) {
    return email.trim().toLowerCase() === restricted;
  }
  return true;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = stripUndefinedDeep(val);
      }
    }
    return out as T;
  }
  return value;
}

export function clampStoreForFirestore(store: GtdStore): GtdStore {
  return stripUndefinedDeep({
    ...store,
    version: Math.max(1, Math.min(100, Math.trunc(store.version || 1))),
    inbox: store.inbox.slice(0, 2000),
    nextActions: store.nextActions.slice(0, 3000),
    projects: store.projects.slice(0, 1000),
    calendar: store.calendar.slice(0, 2000),
    waitingFor: store.waitingFor.slice(0, 1000),
    someday: store.someday.slice(0, 2000),
    tickler: store.tickler.slice(0, 2000),
    reference: store.reference.slice(0, 2000),
    checklists: store.checklists.slice(0, 500),
    horizons: {
      areas20k: (store.horizons?.areas20k || []).slice(0, 100),
      goals30k: (store.horizons?.goals30k || []).slice(0, 200),
      vision40k: String(store.horizons?.vision40k || '').slice(0, 20000),
      purpose50k: String(store.horizons?.purpose50k || '').slice(0, 20000),
    },
    weeklyReview: {
      ...(store.weeklyReview?.lastCompletedISO
        ? {
            lastCompletedISO: String(store.weeklyReview.lastCompletedISO).slice(
              0,
              32
            ),
          }
        : {}),
      completedStepIds: (store.weeklyReview?.completedStepIds || []).slice(
        0,
        50
      ),
      reflectionNote: String(store.weeklyReview?.reflectionNote || '').slice(
        0,
        20000
      ),
    },
  });
}

export function extractGtdStoreFromDoc(
  data: Record<string, unknown> | undefined
): GtdStore | null {
  if (!data || typeof data !== 'object') return null;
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
    if (!Array.isArray(data[key])) {
      return null;
    }
  }
  if (!data.horizons || typeof data.horizons !== 'object') return null;
  if (!data.weeklyReview || typeof data.weeklyReview !== 'object') return null;

  return {
    version: typeof data.version === 'number' ? data.version : 1,
    inbox: data.inbox as GtdStore['inbox'],
    nextActions: data.nextActions as GtdStore['nextActions'],
    projects: data.projects as GtdStore['projects'],
    calendar: data.calendar as GtdStore['calendar'],
    waitingFor: data.waitingFor as GtdStore['waitingFor'],
    someday: data.someday as GtdStore['someday'],
    tickler: data.tickler as GtdStore['tickler'],
    reference: data.reference as GtdStore['reference'],
    checklists: data.checklists as GtdStore['checklists'],
    horizons: data.horizons as GtdStore['horizons'],
    weeklyReview: data.weeklyReview as GtdStore['weeklyReview'],
  };
}

export function computeSyncStatusBadge(params: {
  cloudEnabled: boolean;
  online: boolean;
  hasPendingWrites: boolean;
  isSaving: boolean;
  syncError: string | null;
}): SyncStatusBadge {
  if (!params.cloudEnabled) {
    return { kind: 'local-only', label: 'Local' };
  }
  if (params.syncError) {
    return { kind: 'error', label: 'Sync error' };
  }
  if (!params.online) {
    return params.hasPendingWrites || params.isSaving
      ? { kind: 'offline-queued', label: 'Offline - queued' }
      : { kind: 'offline', label: 'Offline - cached' };
  }
  if (params.hasPendingWrites || params.isSaving) {
    return { kind: 'syncing', label: 'Syncing...' };
  }
  return { kind: 'synced', label: 'Synced' };
}
