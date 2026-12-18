import {
  GoogleAuthProvider,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  signInWithPopup,
} from 'firebase/auth';
import { auth, firebaseProjectId } from '../firebase';
import type {
  CreateGoogleCalendarEventPayload,
  GoogleCalendarApiEvent,
  GoogleCalendarSummary,
  GoogleTaskApiItem,
  GoogleTaskListSummary,
} from './googleTypes';

export type {
  CreateGoogleCalendarEventPayload,
  GoogleCalendarApiEvent,
  GoogleCalendarSummary,
  GoogleTaskApiItem,
  GoogleTaskListSummary,
} from './googleTypes';

export const GOOGLE_CALENDAR_SCOPE =
  'https://www.googleapis.com/auth/calendar.events';
export const GOOGLE_TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks';

const CONFIG_STORAGE_PREFIX = 'clearmind_google_config_v1';
const DEFAULT_TOKEN_TTL_MS = 50 * 60 * 1000;
const IN_MEMORY_TOKEN_SESSIONS = new Map<string, GoogleTokenSession>();

export interface GoogleTokenSession {
  accessToken: string;
  email: string;
  expiresAtMs: number;
}

export interface GoogleIntegrationConfig {
  calendarEnabled: boolean;
  calendarId: string;
  calendarLookaheadDays: number;
  tasksInboxEnabled: boolean;
  sourceTaskListId: string;
  archiveImportedInboxTasks: boolean;
  includeUndatedGoogleTasks: boolean;
  tasksNextActionsEnabled: boolean;
  nextActionsTaskListId?: string;
  nextActionsListTitle: string;
  importedTaskIds: string[];
  syncScopeVersion?: number;
  lastSyncISO?: string;
  lastCalendarSyncISO?: string;
  lastTasksSyncISO?: string;
}

export class GoogleIntegrationError extends Error {
  readonly code:
    | 'AUTH_EXPIRED'
    | 'API_DISABLED'
    | 'SCOPE_MISSING'
    | 'POPUP_BLOCKED'
    | 'USER_MISMATCH'
    | 'API_ERROR';
  readonly helpUrl?: string;

  constructor(
    message: string,
    code: GoogleIntegrationError['code'],
    helpUrl?: string
  ) {
    super(message);
    this.name = 'GoogleIntegrationError';
    this.code = code;
    this.helpUrl = helpUrl;
  }
}

export function createDefaultGoogleConfig(): GoogleIntegrationConfig {
  return {
    calendarEnabled: true,
    calendarId: 'primary',
    calendarLookaheadDays: 1,
    tasksInboxEnabled: true,
    sourceTaskListId: '@default',
    archiveImportedInboxTasks: false,
    includeUndatedGoogleTasks: false,
    tasksNextActionsEnabled: true,
    nextActionsTaskListId: undefined,
    nextActionsListTitle: 'ClearMind Next Actions',
    importedTaskIds: [],
    syncScopeVersion: 2,
  };
}

export function getGoogleApiConsoleUrls(projectId: string = firebaseProjectId) {
  const safeProject = encodeURIComponent(projectId);
  return {
    projectId,
    calendarApiUrl: `https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=${safeProject}`,
    tasksApiUrl: `https://console.cloud.google.com/apis/library/tasks.googleapis.com?project=${safeProject}`,
    consentScreenUrl: `https://console.cloud.google.com/apis/credentials/consent?project=${safeProject}`,
  };
}

export function loadGoogleConfig(uid?: string): GoogleIntegrationConfig {
  const defaults = createDefaultGoogleConfig();
  if (!uid || typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${CONFIG_STORAGE_PREFIX}_${uid}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GoogleIntegrationConfig>;
    const needsScopeMigration =
      typeof parsed.syncScopeVersion !== 'number' || parsed.syncScopeVersion < 2;

    const merged: GoogleIntegrationConfig = {
      ...defaults,
      ...parsed,
      calendarLookaheadDays: needsScopeMigration
        ? 1
        : typeof parsed.calendarLookaheadDays === 'number' &&
          parsed.calendarLookaheadDays >= 1
        ? parsed.calendarLookaheadDays
        : 1,
      includeUndatedGoogleTasks: needsScopeMigration
        ? false
        : Boolean(parsed.includeUndatedGoogleTasks),
      syncScopeVersion: 2,
      importedTaskIds: Array.isArray(parsed.importedTaskIds)
        ? parsed.importedTaskIds.slice(-500)
        : [],
    };

    if (needsScopeMigration) {
      saveGoogleConfig(uid, merged);
    }

    return merged;
  } catch {
    return defaults;
  }
}

export function saveGoogleConfig(
  uid: string,
  config: GoogleIntegrationConfig
): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const trimmed: GoogleIntegrationConfig = {
      ...config,
      syncScopeVersion: config.syncScopeVersion ?? 2,
      importedTaskIds: config.importedTaskIds.slice(-500),
    };
    window.localStorage.setItem(
      `${CONFIG_STORAGE_PREFIX}_${uid}`,
      JSON.stringify(trimmed)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGoogleTokenSession(
  uid?: string
): GoogleTokenSession | null {
  if (!uid) return null;
  const cached = IN_MEMORY_TOKEN_SESSIONS.get(uid);
  if (!cached) return null;
  if (Date.now() >= cached.expiresAtMs) {
    IN_MEMORY_TOKEN_SESSIONS.delete(uid);
    return null;
  }
  return cached;
}

export function saveGoogleTokenSession(
  uid: string,
  session: Partial<GoogleTokenSession> & { accessToken: string }
): GoogleTokenSession {
  const normalized: GoogleTokenSession = {
    accessToken: session.accessToken,
    email: session.email || '',
    expiresAtMs: session.expiresAtMs || Date.now() + DEFAULT_TOKEN_TTL_MS,
  };
  if (uid) {
    IN_MEMORY_TOKEN_SESSIONS.set(uid, normalized);
  }
  return normalized;
}

export function clearGoogleTokenSession(uid?: string): void {
  if (!uid) return;
  IN_MEMORY_TOKEN_SESSIONS.delete(uid);
}

function buildScopedGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope(GOOGLE_CALENDAR_SCOPE);
  provider.addScope(GOOGLE_TASKS_SCOPE);
  provider.setCustomParameters({
    ...(loginHint ? { login_hint: loginHint } : {}),
    include_granted_scopes: 'true',
    prompt: 'consent',
  });
  return provider;
}

/**
 * Acquires a Google OAuth2 bearer token with Calendar + Tasks scopes using
 * Firebase Auth's existing authorized domain/redirect handler.
 */
export async function connectGoogleCalendarAndTasks(
  uid: string,
  email?: string
): Promise<GoogleTokenSession | null> {
  const provider = buildScopedGoogleProvider(email);
  try {
    const result = auth.currentUser
      ? await reauthenticateWithPopup(auth.currentUser, provider)
      : await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (!cred?.accessToken) {
      throw new GoogleIntegrationError(
        'Google did not return an OAuth access token. Please try connecting again.',
        'API_ERROR'
      );
    }
    return saveGoogleTokenSession(uid, {
      accessToken: cred.accessToken,
      email: result.user.email || email || '',
      expiresAtMs: Date.now() + DEFAULT_TOKEN_TTL_MS,
    });
  } catch (err: unknown) {
    if (err instanceof GoogleIntegrationError) throw err;
    const code =
      typeof err === 'object' && err && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return null;
    }

    if (code === 'auth/user-mismatch') {
      throw new GoogleIntegrationError(
        `Please select the same Google account (${email || 'currently signed in'}) to connect Calendar and Tasks.`,
        'USER_MISMATCH'
      );
    }

    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth < 768 ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    let inIframe = false;
    if (typeof window !== 'undefined') {
      try {
        inIframe = window.self !== window.top;
      } catch {
        inIframe = true;
      }
    }
    if (
      !inIframe &&
      isMobile &&
      auth.currentUser &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await reauthenticateWithRedirect(auth.currentUser, provider);
      return null;
    }

    if (code === 'auth/popup-blocked') {
      throw new GoogleIntegrationError(
        'Browser blocked the Google permission popup. Allow popups for this site and click Connect again.',
        'POPUP_BLOCKED'
      );
    }

    const rawMsg =
      err instanceof Error ? err.message : 'Failed to connect Google services.';
    const lowerMsg = rawMsg.toLowerCase();
    if (
      lowerMsg.includes('access_denied') ||
      lowerMsg.includes('verification process') ||
      lowerMsg.includes('developer-approved testers')
    ) {
      const urls = getGoogleApiConsoleUrls();
      throw new GoogleIntegrationError(
        `Google blocked Calendar/Tasks access because this project's OAuth consent screen is still in Testing mode for "${email || 'your account'}". Add your email under Test Users (or publish the app) in Google Cloud Console.`,
        'API_ERROR',
        urls.consentScreenUrl
      );
    }

    throw new GoogleIntegrationError(rawMsg, 'API_ERROR');
  }
}

async function googleFetchJson<T>(
  url: string,
  accessToken: string,
  service: 'calendar' | 'tasks',
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const apiErr = (data as { error?: { message?: string; status?: string } })
      ?.error;
    const rawMsg = apiErr?.message || `Google ${service} API returned HTTP ${res.status}.`;
    const lower = rawMsg.toLowerCase();
    const urls = getGoogleApiConsoleUrls();

    if (res.status === 401) {
      throw new GoogleIntegrationError(
        'Google Calendar & Tasks session expired. Click Reconnect Google to refresh permissions.',
        'AUTH_EXPIRED'
      );
    }

    if (
      res.status === 403 &&
      (lower.includes('insufficient') || lower.includes('scope'))
    ) {
      const label =
        service === 'calendar' ? 'Google Calendar' : 'Google Tasks';
      throw new GoogleIntegrationError(
        `Missing ${label} permission. Click Reconnect Google and check all permission boxes.`,
        'SCOPE_MISSING'
      );
    }

    if (
      res.status === 403 &&
      (lower.includes('has not been used in project') ||
        lower.includes('is disabled') ||
        lower.includes('accessnotconfigured'))
    ) {
      const apiLabel =
        service === 'calendar' ? 'Google Calendar API' : 'Google Tasks API';
      const helpUrl =
        service === 'calendar' ? urls.calendarApiUrl : urls.tasksApiUrl;
      throw new GoogleIntegrationError(
        `${apiLabel} is not enabled on Google Cloud project "${urls.projectId}" yet. Enable it in Google Cloud Console and retry.`,
        'API_DISABLED',
        helpUrl
      );
    }

    throw new GoogleIntegrationError(rawMsg, 'API_ERROR');
  }

  return data as T;
}

// ==========================================
// GOOGLE CALENDAR REST v3 CLIENT
// ==========================================

export async function listGoogleCalendars(
  accessToken: string
): Promise<GoogleCalendarSummary[]> {
  const data = await googleFetchJson<{ items?: GoogleCalendarSummary[] }>(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader',
    accessToken,
    'calendar'
  );
  return data.items || [];
}

export async function listGoogleCalendarEvents(
  accessToken: string,
  calendarId: string,
  timeMinISO: string,
  timeMaxISO: string
): Promise<GoogleCalendarApiEvent[]> {
  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: timeMinISO,
    timeMax: timeMaxISO,
    maxResults: '250',
  });
  const data = await googleFetchJson<{ items?: GoogleCalendarApiEvent[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events?${params.toString()}`,
    accessToken,
    'calendar'
  );
  return data.items || [];
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  payload: CreateGoogleCalendarEventPayload
): Promise<GoogleCalendarApiEvent> {
  return googleFetchJson<GoogleCalendarApiEvent>(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events`,
    accessToken,
    'calendar',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  try {
    await googleFetchJson<void>(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
        calendarId
      )}/events/${encodeURIComponent(eventId)}`,
      accessToken,
      'calendar',
      { method: 'DELETE' }
    );
  } catch (err) {
    // Treat already-deleted (404/410) events as clean deletes
    if (
      err instanceof GoogleIntegrationError &&
      err.code === 'API_ERROR' &&
      (err.message.includes('404') ||
        err.message.includes('410') ||
        err.message.toLowerCase().includes('not found') ||
        err.message.toLowerCase().includes('deleted'))
    ) {
      return;
    }
    throw err;
  }
}

// ==========================================
// GOOGLE TASKS REST v1 CLIENT
// ==========================================

export async function listGoogleTaskLists(
  accessToken: string
): Promise<GoogleTaskListSummary[]> {
  const data = await googleFetchJson<{ items?: GoogleTaskListSummary[] }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=100',
    accessToken,
    'tasks'
  );
  return data.items || [];
}

export async function createGoogleTaskList(
  accessToken: string,
  title: string
): Promise<GoogleTaskListSummary> {
  return googleFetchJson<GoogleTaskListSummary>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
    accessToken,
    'tasks',
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    }
  );
}

export async function listGoogleTasks(
  accessToken: string,
  taskListId: string,
  options: { showCompleted: boolean; showHidden: boolean }
): Promise<GoogleTaskApiItem[]> {
  const all: GoogleTaskApiItem[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 5; page += 1) {
    const params = new URLSearchParams({
      showCompleted: options.showCompleted ? 'true' : 'false',
      showHidden: options.showHidden ? 'true' : 'false',
      maxResults: '100',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const data = await googleFetchJson<{
      items?: GoogleTaskApiItem[];
      nextPageToken?: string;
    }>(
      `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
        taskListId
      )}/tasks?${params.toString()}`,
      accessToken,
      'tasks'
    );
    if (data.items) {
      all.push(...data.items);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return all.filter((item) => !item.deleted);
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  payload: {
    title: string;
    notes?: string;
    status?: 'needsAction' | 'completed';
  }
): Promise<GoogleTaskApiItem> {
  return googleFetchJson<GoogleTaskApiItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks`,
    accessToken,
    'tasks',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function patchGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  patch: {
    title?: string;
    notes?: string;
    status?: 'needsAction' | 'completed';
    completed?: string | null;
  }
): Promise<GoogleTaskApiItem> {
  return googleFetchJson<GoogleTaskApiItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    'tasks',
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  try {
    await googleFetchJson<void>(
      `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
        taskListId
      )}/tasks/${encodeURIComponent(taskId)}`,
      accessToken,
      'tasks',
      { method: 'DELETE' }
    );
  } catch (err) {
    if (
      err instanceof GoogleIntegrationError &&
      err.code === 'API_ERROR' &&
      (err.message.includes('404') ||
        err.message.includes('410') ||
        err.message.toLowerCase().includes('not found'))
    ) {
      return;
    }
    throw err;
  }
}
