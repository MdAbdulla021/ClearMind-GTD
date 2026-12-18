import { useCallback, useEffect, useRef, useState } from 'react';
import type { CloudOwner, useGtdStore } from '../store/useGtdStore';
import type {
  CalendarEvent,
  CalendarItemKind,
  InboxItem,
  NextAction,
  TicklerItem,
} from '../types/gtd';
import { addDaysToISO, getLocalTodayISO } from '../utils/gtdLogic';
import {
  GoogleIntegrationError,
  clearGoogleTokenSession,
  connectGoogleCalendarAndTasks,
  createDefaultGoogleConfig,
  createGoogleCalendarEvent,
  createGoogleTask,
  createGoogleTaskList,
  deleteGoogleCalendarEvent,
  deleteGoogleTask,
  listGoogleCalendarEvents,
  listGoogleCalendars,
  listGoogleTaskLists,
  listGoogleTasks,
  loadGoogleConfig,
  loadGoogleTokenSession,
  patchGoogleTask,
  saveGoogleConfig,
  type GoogleIntegrationConfig,
  type GoogleTokenSession,
} from '../utils/googleApi';
import {
  buildGoogleCalendarPayload,
  formatNextActionForGoogleTask,
  planNextActionsSync,
} from '../utils/googleSync';
import type {
  GoogleCalendarSummary,
  GoogleTaskListSummary,
} from '../utils/googleTypes';

type GtdStoreApi = ReturnType<typeof useGtdStore>;

export type GoogleSyncRunState = 'idle' | 'syncing' | 'synced' | 'error';

const AUTO_SYNC_COOLDOWN_MS = 3 * 60 * 1000;

function formatLocalWindowBounds(startDateISO: string, endDateISO: string) {
  const [sy, sm, sd] = startDateISO.split('-').map(Number);
  const [ey, em, ed] = endDateISO.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
  const end = new Date(ey, em - 1, ed, 23, 59, 59, 999);
  return {
    timeMinISO: start.toISOString(),
    timeMaxISO: end.toISOString(),
  };
}

export function useGoogleIntegrations(params: {
  cloudOwner: CloudOwner | null;
  workspaceActive: boolean;
  gtd: GtdStoreApi;
  redirectTokenNonce?: number;
}) {
  const { cloudOwner, workspaceActive, gtd, redirectTokenNonce = 0 } = params;
  const uid = cloudOwner?.uid;

  const [config, setConfig] = useState<GoogleIntegrationConfig>(() =>
    loadGoogleConfig(uid)
  );
  const [tokenSession, setTokenSession] = useState<GoogleTokenSession | null>(
    () => loadGoogleTokenSession(uid)
  );
  const [calendars, setCalendars] = useState<GoogleCalendarSummary[]>([]);
  const [taskLists, setTaskLists] = useState<GoogleTaskListSummary[]>([]);
  const [syncState, setSyncState] = useState<GoogleSyncRunState>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [errorHelpUrl, setErrorHelpUrl] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const gtdRef = useRef(gtd);
  gtdRef.current = gtd;
  const configRef = useRef(config);
  configRef.current = config;
  const tokenRef = useRef(tokenSession);
  tokenRef.current = tokenSession;
  const syncInFlightRef = useRef(false);
  const lastAutoSyncAttemptRef = useRef(0);

  // Reload per-user config and session token whenever active account or redirect token changes
  useEffect(() => {
    if (!uid) {
      setConfig(createDefaultGoogleConfig());
      setTokenSession(null);
      setCalendars([]);
      setTaskLists([]);
      setSyncState('idle');
      setSyncError(null);
      setErrorHelpUrl(null);
      setLastSummary(null);
      return;
    }
    setConfig(loadGoogleConfig(uid));
    setTokenSession(loadGoogleTokenSession(uid));
    setSyncError(null);
    setErrorHelpUrl(null);
  }, [uid, redirectTokenNonce]);

  const updateConfig = useCallback(
    (patch: Partial<GoogleIntegrationConfig>) => {
      setConfig((prev) => {
        const next: GoogleIntegrationConfig = {
          ...prev,
          ...patch,
          importedTaskIds: (
            patch.importedTaskIds ?? prev.importedTaskIds
          ).slice(-500),
        };
        if (uid) saveGoogleConfig(uid, next);
        configRef.current = next;
        return next;
      });
    },
    [uid]
  );

  const handleIntegrationError = useCallback(
    (err: unknown) => {
      if (err instanceof GoogleIntegrationError) {
        if (err.code === 'AUTH_EXPIRED' || err.code === 'SCOPE_MISSING') {
          if (uid) clearGoogleTokenSession(uid);
          tokenRef.current = null;
          setTokenSession(null);
        }
        setSyncState('error');
        setSyncError(err.message);
        setErrorHelpUrl(err.helpUrl || null);
        return;
      }
      setSyncState('error');
      setSyncError(
        err instanceof Error ? err.message : 'Google sync failed.'
      );
      setErrorHelpUrl(null);
    },
    [uid]
  );

  const getValidToken = useCallback((): string | null => {
    const sess = tokenRef.current;
    if (!sess) return null;
    if (Date.now() >= sess.expiresAtMs) {
      if (uid) clearGoogleTokenSession(uid);
      tokenRef.current = null;
      setTokenSession(null);
      return null;
    }
    return sess.accessToken;
  }, [uid]);

  const ensureNextActionsTaskList = useCallback(
    async (
      accessToken: string,
      currentConfig: GoogleIntegrationConfig,
      knownLists?: GoogleTaskListSummary[]
    ): Promise<{ listId: string; lists: GoogleTaskListSummary[] }> => {
      const lists = knownLists ?? (await listGoogleTaskLists(accessToken));
      setTaskLists(lists);

      if (
        currentConfig.nextActionsTaskListId &&
        lists.some((l) => l.id === currentConfig.nextActionsTaskListId)
      ) {
        return { listId: currentConfig.nextActionsTaskListId, lists };
      }

      const desiredTitle = (
        currentConfig.nextActionsListTitle || 'ClearMind Next Actions'
      ).trim();
      const matched = lists.find(
        (l) => l.title.trim().toLowerCase() === desiredTitle.toLowerCase()
      );
      if (matched) {
        updateConfig({ nextActionsTaskListId: matched.id });
        return { listId: matched.id, lists };
      }

      const created = await createGoogleTaskList(accessToken, desiredTitle);
      const nextLists = [...lists, created];
      setTaskLists(nextLists);
      updateConfig({ nextActionsTaskListId: created.id });
      return { listId: created.id, lists: nextLists };
    },
    [updateConfig]
  );

  const runSync = useCallback(
    async (
      explicitToken?: string,
      scope: 'all' | 'calendar' | 'tasks' = 'all'
    ): Promise<boolean> => {
      if (syncInFlightRef.current) return false;
      const accessToken = explicitToken || getValidToken();
      if (!accessToken || !uid) return false;

      syncInFlightRef.current = true;
      setSyncState('syncing');
      setSyncError(null);
      setErrorHelpUrl(null);

      try {
        const cfg = configRef.current;
        const summaryParts: string[] = [];
        let fetchedLists: GoogleTaskListSummary[] | undefined;
        let nextConfigPatch: Partial<GoogleIntegrationConfig> = {};

        const todayISO = getLocalTodayISO();
        const lookaheadDays = Math.max(1, cfg.calendarLookaheadDays || 1);
        const windowStartISO = todayISO;
        const windowEndISO = addDaysToISO(todayISO, lookaheadDays);
        const tasksScope = {
          windowStartISO,
          windowEndISO,
          includeUndated: Boolean(cfg.includeUndatedGoogleTasks),
        };

        // 1) Fetch Google Calendar & Task list metadata cleanly
        if (scope === 'all' || scope === 'calendar') {
          if (cfg.calendarEnabled) {
            try {
              const cals = await listGoogleCalendars(accessToken);
              setCalendars(cals);
            } catch (err) {
              if (
                err instanceof GoogleIntegrationError &&
                (err.code === 'AUTH_EXPIRED' || err.code === 'API_DISABLED')
              ) {
                throw err;
              }
              // listGoogleCalendars requires calendar.readonly / calendarList.readonly;
              // primary calendar event sync still works with minimal calendar.events scope.
            }

            const { timeMinISO, timeMaxISO } = formatLocalWindowBounds(
              windowStartISO,
              windowEndISO
            );
            const calId = cfg.calendarId || 'primary';
            const remoteEvents = await listGoogleCalendarEvents(
              accessToken,
              calId,
              timeMinISO,
              timeMaxISO
            );
            const mergeRes = gtdRef.current.applyGoogleCalendarSync(
              remoteEvents,
              calId,
              windowStartISO,
              windowEndISO
            );
            nextConfigPatch.lastCalendarSyncISO = new Date().toISOString();
            const calTotal =
              mergeRes.importedCount + mergeRes.updatedCount + mergeRes.removedCount;
            summaryParts.push(
              calTotal > 0
                ? `Calendar synced (${mergeRes.importedCount} added, ${mergeRes.updatedCount} updated)`
                : 'Calendar up to date'
            );
          }
        }

        // 2) Google Tasks: Inbox capture + Two-way Next Actions
        if (scope === 'all' || scope === 'tasks') {
          let activeNextActionsListId = cfg.nextActionsTaskListId;

          if (cfg.tasksNextActionsEnabled) {
            const ensured = await ensureNextActionsTaskList(
              accessToken,
              cfg,
              fetchedLists
            );
            activeNextActionsListId = ensured.listId;
            fetchedLists = ensured.lists;
          } else if (cfg.tasksInboxEnabled) {
            fetchedLists = await listGoogleTaskLists(accessToken);
            setTaskLists(fetchedLists);
          }

          // 2a) Capture from Google Tasks -> ClearMind Inbox
          if (
            cfg.tasksInboxEnabled &&
            cfg.sourceTaskListId &&
            cfg.sourceTaskListId !== activeNextActionsListId
          ) {
            const inboxSourceTasks = await listGoogleTasks(
              accessToken,
              cfg.sourceTaskListId,
              { showCompleted: false, showHidden: false }
            );
            const importRes = gtdRef.current.importGoogleTasksToInbox(
              inboxSourceTasks,
              cfg.sourceTaskListId,
              cfg.importedTaskIds,
              tasksScope
            );

            if (
              importRes.newlyImportedTaskIds.length > 0 ||
              importRes.removedInboxIds.length > 0
            ) {
              nextConfigPatch.importedTaskIds =
                importRes.nextPreviouslyImportedTaskIds.slice(-500);
            }

            if (
              importRes.newlyImportedTaskIds.length > 0 &&
              cfg.archiveImportedInboxTasks
            ) {
              await Promise.allSettled(
                importRes.newlyImportedTaskIds.map((taskId) =>
                  patchGoogleTask(accessToken, cfg.sourceTaskListId, taskId, {
                    status: 'completed',
                  })
                )
              );
            }

            summaryParts.push(
              importRes.newItems.length > 0
                ? `${importRes.newItems.length} task${
                    importRes.newItems.length === 1 ? '' : 's'
                  } captured to Inbox`
                : 'Inbox capture clear'
            );
          }

          // 2b) Two-way ClearMind Next Actions <-> Google Tasks
          if (cfg.tasksNextActionsEnabled && activeNextActionsListId) {
            const remoteActionTasks = await listGoogleTasks(
              accessToken,
              activeNextActionsListId,
              { showCompleted: true, showHidden: true }
            );
            const plan = planNextActionsSync(
              gtdRef.current.store.nextActions,
              remoteActionTasks,
              activeNextActionsListId,
              gtdRef.current.store.projects,
              tasksScope
            );

            const createdRemoteMap = new Map<
              string,
              { id: string; updated?: string }
            >();
            for (const item of plan.toCreateRemote) {
              const created = await createGoogleTask(
                accessToken,
                activeNextActionsListId,
                item.payload
              );
              createdRemoteMap.set(item.localActionId, {
                id: created.id,
                updated: created.updated,
              });
            }

            const patchedRemoteMap = new Map<string, { updated?: string }>();
            for (const item of plan.toPatchRemote) {
              const patched = await patchGoogleTask(
                accessToken,
                activeNextActionsListId,
                item.googleTaskId,
                {
                  status: item.status,
                  completed:
                    item.status === 'completed'
                      ? new Date().toISOString()
                      : null,
                }
              );
              patchedRemoteMap.set(item.localActionId, {
                updated: patched.updated,
              });
            }

            gtdRef.current.applyNextActionsGoogleSync(
              plan,
              activeNextActionsListId,
              createdRemoteMap,
              patchedRemoteMap
            );

            const actionChanges =
              createdRemoteMap.size +
              patchedRemoteMap.size +
              plan.localStatusUpdates.length +
              plan.toAddLocal.length +
              plan.toRemoveLocalActionIds.length;
            summaryParts.push(
              actionChanges > 0
                ? `${actionChanges} Next Action change${
                    actionChanges === 1 ? '' : 's'
                  } synced`
                : 'Next Actions up to date'
            );
          }

          nextConfigPatch.lastTasksSyncISO = new Date().toISOString();
        }

        const nowISO = new Date().toISOString();
        nextConfigPatch.lastSyncISO = nowISO;
        updateConfig(nextConfigPatch);
        lastAutoSyncAttemptRef.current = Date.now();
        setSyncState('synced');
        setLastSummary(summaryParts.join(' · ') || 'Synced');
        return true;
      } catch (err) {
        handleIntegrationError(err);
        return false;
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [
      ensureNextActionsTaskList,
      getValidToken,
      handleIntegrationError,
      uid,
      updateConfig,
    ]
  );

  const connect = useCallback(async () => {
    if (!cloudOwner) return;
    setConnecting(true);
    setSyncError(null);
    setErrorHelpUrl(null);
    try {
      const session = await connectGoogleCalendarAndTasks(
        cloudOwner.uid,
        cloudOwner.email
      );
      if (!session) return;
      tokenRef.current = session;
      setTokenSession(session);
      await runSync(session.accessToken, 'all');
    } catch (err) {
      handleIntegrationError(err);
    } finally {
      setConnecting(false);
    }
  }, [cloudOwner, handleIntegrationError, runSync]);

  const disconnect = useCallback(() => {
    if (uid) clearGoogleTokenSession(uid);
    tokenRef.current = null;
    setTokenSession(null);
    setSyncState('idle');
    setSyncError(null);
    setErrorHelpUrl(null);
    setLastSummary(null);
  }, [uid]);

  // Auto-sync when session becomes active or window regains focus (throttled)
  useEffect(() => {
    if (!workspaceActive || !uid || !tokenSession) return;
    if (Date.now() - lastAutoSyncAttemptRef.current > AUTO_SYNC_COOLDOWN_MS) {
      void runSync(tokenSession.accessToken, 'all');
    }

    const handleFocus = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastAutoSyncAttemptRef.current > AUTO_SYNC_COOLDOWN_MS
      ) {
        void runSync(undefined, 'all');
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [workspaceActive, uid, tokenSession, runSync]);

  // ==========================================
  // LIVE MUTATION SYNC HELPERS
  // ==========================================

  const pushCalendarEvent = useCallback(
    async (
      localId: string,
      ev: {
        title: string;
        dateISO: string;
        timeLabel?: string;
        kind: CalendarItemKind;
        location?: string;
        notes?: string;
      }
    ) => {
      const token = getValidToken();
      const cfg = configRef.current;
      if (!token || !cfg.calendarEnabled) return;
      try {
        const calId = cfg.calendarId || 'primary';
        const payload = buildGoogleCalendarPayload(ev);
        const created = await createGoogleCalendarEvent(token, calId, payload);
        gtdRef.current.linkCalendarEventGoogle(localId, created.id, calId, {
          htmlLink: created.htmlLink,
          hangoutLink: created.hangoutLink,
        });
      } catch (err) {
        handleIntegrationError(err);
      }
    },
    [getValidToken, handleIntegrationError]
  );

  const removeRemoteCalendarEvent = useCallback(
    async (ev: CalendarEvent) => {
      if (!ev.googleEventId) return;
      const token = getValidToken();
      if (!token || !configRef.current.calendarEnabled) return;
      try {
        await deleteGoogleCalendarEvent(
          token,
          ev.googleCalendarId || configRef.current.calendarId || 'primary',
          ev.googleEventId
        );
      } catch (err) {
        handleIntegrationError(err);
      }
    },
    [getValidToken, handleIntegrationError]
  );

  const pushTicklerReminderToCalendar = useCallback(
    async (
      localId: string,
      title: string,
      targetDateISO: string,
      notes?: string
    ) => {
      const token = getValidToken();
      const cfg = configRef.current;
      if (!token || !cfg.calendarEnabled) return;
      try {
        const calId = cfg.calendarId || 'primary';
        const payload = buildGoogleCalendarPayload({
          title,
          dateISO: targetDateISO,
          kind: 'tickler',
          notes,
        });
        const created = await createGoogleCalendarEvent(token, calId, payload);
        gtdRef.current.linkTicklerGoogleEvent(localId, created.id, calId);
      } catch (err) {
        handleIntegrationError(err);
      }
    },
    [getValidToken, handleIntegrationError]
  );

  const removeRemoteTicklerReminder = useCallback(
    async (item: TicklerItem) => {
      if (!item.googleEventId) return;
      const token = getValidToken();
      if (!token || !configRef.current.calendarEnabled) return;
      try {
        await deleteGoogleCalendarEvent(
          token,
          item.googleCalendarId || configRef.current.calendarId || 'primary',
          item.googleEventId
        );
      } catch (err) {
        handleIntegrationError(err);
      }
    },
    [getValidToken, handleIntegrationError]
  );

  const pushNewNextAction = useCallback(
    async (action: NextAction) => {
      const token = getValidToken();
      const cfg = configRef.current;
      if (!token || !cfg.tasksNextActionsEnabled) return;
      try {
        const { listId } = await ensureNextActionsTaskList(token, cfg);
        const projectTitle = action.projectId
          ? gtdRef.current.store.projects.find((p) => p.id === action.projectId)
              ?.title
          : undefined;
        const payload = formatNextActionForGoogleTask(action, projectTitle);
        const created = await createGoogleTask(token, listId, payload);
        gtdRef.current.linkNextActionGoogleTask(
          action.id,
          created.id,
          listId,
          created.updated
        );
      } catch (err) {
        handleIntegrationError(err);
      }
    },
    [ensureNextActionsTaskList, getValidToken, handleIntegrationError]
  );

  const syncNextActionCompletion = useCallback(
    async (action: NextAction, nextCompleted: boolean) => {
      if (!action.googleTaskId || !action.googleTaskListId) return;
      const token = getValidToken();
      if (!token || !configRef.current.tasksNextActionsEnabled) return;
      try {
        const updated = await patchGoogleTask(
          token,
          action.googleTaskListId,
          action.googleTaskId,
          {
            status: nextCompleted ? 'completed' : 'needsAction',
            completed: nextCompleted ? new Date().toISOString() : null,
          }
        );
        gtdRef.current.linkNextActionGoogleTask(
          action.id,
          action.googleTaskId,
          action.googleTaskListId,
          updated.updated
        );
      } catch (err) {
        handleIntegrationError(err);
      }
    },
    [getValidToken, handleIntegrationError]
  );

  const removeRemoteNextAction = useCallback(
    async (action: NextAction) => {
      if (!action.googleTaskId || !action.googleTaskListId) return;
      const token = getValidToken();
      if (!token || !configRef.current.tasksNextActionsEnabled) return;
      try {
        await deleteGoogleTask(
          token,
          action.googleTaskListId,
          action.googleTaskId
        );
      } catch (err) {
        handleIntegrationError(err);
      }
    },
    [getValidToken, handleIntegrationError]
  );

  const completeSourceInboxTaskIfConfigured = useCallback(
    async (item: InboxItem | undefined) => {
      if (!item?.googleTaskId || !item.googleTaskListId) return;
      if (!configRef.current.archiveImportedInboxTasks) return;
      const token = getValidToken();
      if (!token) return;
      try {
        await patchGoogleTask(token, item.googleTaskListId, item.googleTaskId, {
          status: 'completed',
        });
      } catch {
        // Non-fatal: inbox item was already processed locally
      }
    },
    [getValidToken]
  );

  const blockWeeklyReviewOnCalendar = useCallback(
    async (
      durationMin = 30,
      dayOffsetDays = 7
    ): Promise<{
      ok: boolean;
      targetDateISO: string;
      syncedToGoogle: boolean;
      htmlLink?: string;
    }> => {
      const targetDateISO = addDaysToISO(getLocalTodayISO(), dayOffsetDays);
      const startTotalMin = 16 * 60;
      const endTotalMin = startTotalMin + Math.max(15, durationMin);
      const endH = String(Math.floor(endTotalMin / 60)).padStart(2, '0');
      const endM = String(endTotalMin % 60).padStart(2, '0');
      const timeLabel = `16:00-${endH}:${endM}`;
      const notes =
        'ClearMind GTD Weekly Review — Get Clear, Get Current, Get Creative.';

      const localEvent = gtdRef.current.addCalendarEvent({
        title: 'ClearMind GTD Weekly Review',
        dateISO: targetDateISO,
        timeLabel,
        kind: 'appointment',
        notes,
      });

      const token = getValidToken();
      const cfg = configRef.current;
      if (!token || !cfg.calendarEnabled) {
        return { ok: true, targetDateISO, syncedToGoogle: false };
      }

      try {
        const calId = cfg.calendarId || 'primary';
        const payload = buildGoogleCalendarPayload({
          title: 'ClearMind GTD Weekly Review',
          dateISO: targetDateISO,
          timeLabel,
          kind: 'appointment',
          notes,
        });
        const created = await createGoogleCalendarEvent(token, calId, payload);
        gtdRef.current.linkCalendarEventGoogle(localEvent.id, created.id, calId, {
          htmlLink: created.htmlLink,
          hangoutLink: created.hangoutLink,
        });
        return {
          ok: true,
          targetDateISO,
          syncedToGoogle: true,
          htmlLink: created.htmlLink,
        };
      } catch (err) {
        handleIntegrationError(err);
        return { ok: true, targetDateISO, syncedToGoogle: false };
      }
    },
    [getValidToken, handleIntegrationError]
  );

  return {
    config,
    updateConfig,
    connected: Boolean(tokenSession && Date.now() < tokenSession.expiresAtMs),
    connectedEmail: tokenSession?.email || cloudOwner?.email || '',
    connecting,
    calendars,
    taskLists,
    syncState,
    syncError,
    errorHelpUrl,
    lastSummary,
    connect,
    disconnect,
    syncNow: (scope: 'all' | 'calendar' | 'tasks' = 'all') =>
      runSync(undefined, scope),
    pushCalendarEvent,
    removeRemoteCalendarEvent,
    pushTicklerReminderToCalendar,
    removeRemoteTicklerReminder,
    pushNewNextAction,
    syncNextActionCompletion,
    removeRemoteNextAction,
    completeSourceInboxTaskIfConfigured,
    blockWeeklyReviewOnCalendar,
  };
}
