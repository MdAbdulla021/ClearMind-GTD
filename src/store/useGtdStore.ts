import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  doc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { createEmptyGtdStore, createSeedGtdStore } from '../data/seedData';
import { buildFirestoreErrorInfo, db, OperationType } from '../firebase';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type {
  CalendarEvent,
  CalendarItemKind,
  DriveLinkRef,
  EnergyLevel,
  GtdContext,
  GtdStore,
  HorizonArea,
  HorizonGoal,
  InboxItem,
  NaturalPlan,
  NextAction,
  PriorityLevel,
  SomedayCategory,
  TicklerItem,
  TimeEstimate,
  VoiceNoteMeta,
} from '../types/gtd';
import {
  clampStoreForFirestore,
  computeSyncStatusBadge,
  extractGtdStoreFromDoc,
} from '../utils/firestoreSync';
import {
  mergeGoogleCalendarEvents,
  reconcileInboxWithGoogleTasks,
  type NextActionsSyncPlan,
  type ScheduleSyncScopeOptions,
} from '../utils/googleSync';
import type {
  GoogleCalendarApiEvent,
  GoogleTaskApiItem,
} from '../utils/googleTypes';
import {
  createId,
  getLocalTodayISO,
  parseAndValidateImport,
  surfaceDueTicklerItems,
} from '../utils/gtdLogic';
import { buildDefaultVoiceNoteTitle } from '../utils/voiceLogic';
import { deleteVoiceBlob } from '../utils/voiceStorage';

const STORAGE_KEY_PREFIX = 'clearmind_gtd_store_v1';
const CLOUD_WRITE_DEBOUNCE_MS = 1000;

function getStoreStorageKey(uid: string): string {
  return `${STORAGE_KEY_PREFIX}_${uid}`;
}

export interface CloudOwner {
  uid: string;
  email: string;
  isGuest?: boolean;
}

function loadStoreForOwner(uid?: string): GtdStore {
  if (!uid) {
    return createEmptyGtdStore();
  }
  const todayISO = getLocalTodayISO();
  try {
    const raw = localStorage.getItem(getStoreStorageKey(uid));
    if (raw) {
      const parsed = parseAndValidateImport(raw);
      if (parsed.ok) {
        const { store } = surfaceDueTicklerItems(parsed.data, todayISO);
        return store;
      }
    }
  } catch {
    // Fallback to seed data if storage is unreadable
  }
  const seed = createSeedGtdStore(todayISO);
  const { store } = surfaceDueTicklerItems(seed, todayISO);
  return store;
}

export function useGtdStore(cloudOwner: CloudOwner | null) {
  const [store, setStoreRaw] = useState<GtdStore>(() =>
    loadStoreForOwner(cloudOwner?.uid)
  );
  const [hasPendingWrites, setHasPendingWrites] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const online = useOnlineStatus();
  const storeRef = useRef(store);
  storeRef.current = store;

  const activeOwnerUidRef = useRef<string | null>(cloudOwner?.uid ?? null);
  const localMutationSeqRef = useRef(0);
  const lastSyncedSeqRef = useRef(0);
  const skipNextWriteRef = useRef(false);
  const docExistsInCloudRef = useRef(false);
  const cloudInitializedRef = useRef(false);
  const initialCreateSentRef = useRef(false);
  const writeTimerRef = useRef<number | null>(null);

  // Persist local cache scoped strictly to the currently authenticated user UID
  useEffect(() => {
    const uid = cloudOwner?.uid;
    if (!uid || activeOwnerUidRef.current !== uid) return;
    try {
      localStorage.setItem(getStoreStorageKey(uid), JSON.stringify(store));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [store, cloudOwner?.uid]);

  const flushCloudWrite = useCallback(
    async (
      targetStore: GtdStore,
      owner: CloudOwner,
      forceCreate = false
    ) => {
      if (owner.isGuest) return;
      const docPath = `users/${owner.uid}/gtd/state`;
      const docRef = doc(db, 'users', owner.uid, 'gtd', 'state');
      const clamped = clampStoreForFirestore(targetStore);
      const seqAtStart = localMutationSeqRef.current;
      lastSyncedSeqRef.current = seqAtStart;

      setIsSaving(true);
      setSyncError(null);

      try {
        const updatePayload = {
          version: clamped.version,
          inbox: clamped.inbox,
          nextActions: clamped.nextActions,
          projects: clamped.projects,
          calendar: clamped.calendar,
          waitingFor: clamped.waitingFor,
          someday: clamped.someday,
          tickler: clamped.tickler,
          reference: clamped.reference,
          checklists: clamped.checklists,
          horizons: clamped.horizons,
          weeklyReview: clamped.weeklyReview,
          updatedAt: serverTimestamp(),
        };

        const createPayload = {
          ownerId: owner.uid,
          ownerEmail: owner.email,
          ...clamped,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (forceCreate || !docExistsInCloudRef.current) {
          try {
            await setDoc(docRef, createPayload);
            docExistsInCloudRef.current = true;
          } catch (setErr) {
            const setCode =
              typeof setErr === 'object' && setErr && 'code' in setErr
                ? String((setErr as { code?: unknown }).code)
                : '';
            if (setCode === 'permission-denied') {
              const existingSnap = await getDocFromServer(docRef).catch(() => null);
              if (existingSnap?.exists()) {
                docExistsInCloudRef.current = true;
                await updateDoc(docRef, updatePayload);
              } else {
                throw setErr;
              }
            } else {
              throw setErr;
            }
          }
        } else {
          try {
            await updateDoc(docRef, updatePayload);
          } catch (updateErr) {
            const updateCode =
              typeof updateErr === 'object' && updateErr && 'code' in updateErr
                ? String((updateErr as { code?: unknown }).code)
                : '';
            if (updateCode === 'not-found') {
              docExistsInCloudRef.current = false;
              await setDoc(docRef, createPayload);
              docExistsInCloudRef.current = true;
            } else {
              throw updateErr;
            }
          }
        }
        setIsSaving(false);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        const op =
          forceCreate || !docExistsInCloudRef.current
            ? OperationType.CREATE
            : OperationType.UPDATE;
        const errInfo = buildFirestoreErrorInfo(error, op, docPath);
        setIsSaving(false);
        setSyncError(msg);
        console.error('Firestore Error: ', JSON.stringify(errInfo));
      }
    },
    []
  );

  // Real-time Firestore onSnapshot listener gated strictly on authenticated owner
  useEffect(() => {
    if (writeTimerRef.current !== null) {
      window.clearTimeout(writeTimerRef.current);
      writeTimerRef.current = null;
    }
    localMutationSeqRef.current = 0;
    lastSyncedSeqRef.current = 0;
    skipNextWriteRef.current = false;
    docExistsInCloudRef.current = false;
    cloudInitializedRef.current = false;
    initialCreateSentRef.current = false;

    if (!cloudOwner) {
      activeOwnerUidRef.current = null;
      setStoreRaw(createEmptyGtdStore());
      setHasPendingWrites(false);
      setIsSaving(false);
      setSyncError(null);
      return;
    }

    activeOwnerUidRef.current = cloudOwner.uid;
    const initialOwnerStore = loadStoreForOwner(cloudOwner.uid);
    storeRef.current = initialOwnerStore;
    setStoreRaw(initialOwnerStore);

    if (cloudOwner.isGuest) {
      setHasPendingWrites(false);
      setIsSaving(false);
      setSyncError(null);
      return;
    }

    const docPath = `users/${cloudOwner.uid}/gtd/state`;
    const docRef = doc(db, 'users', cloudOwner.uid, 'gtd', 'state');

    const unsubscribe = onSnapshot(
      docRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        setHasPendingWrites(snapshot.metadata.hasPendingWrites);
        setSyncError(null);

        if (snapshot.exists()) {
          docExistsInCloudRef.current = true;
          cloudInitializedRef.current = true;
          const extracted = extractGtdStoreFromDoc(
            snapshot.data() as Record<string, unknown>
          );
          if (
            extracted &&
            localMutationSeqRef.current === lastSyncedSeqRef.current
          ) {
            const todayISO = getLocalTodayISO();
            const { store: surfaced } = surfaceDueTicklerItems(
              extracted,
              todayISO
            );
            skipNextWriteRef.current = true;
            setStoreRaw(surfaced);
          }
        } else {
          docExistsInCloudRef.current = false;
          cloudInitializedRef.current = true;
          if (!initialCreateSentRef.current && !snapshot.metadata.fromCache) {
            initialCreateSentRef.current = true;
            void flushCloudWrite(storeRef.current, cloudOwner, true);
          }
        }
      },
      (error) => {
        const msg = error instanceof Error ? error.message : String(error);
        const errInfo = buildFirestoreErrorInfo(error, OperationType.GET, docPath);
        setSyncError(msg);
        // Keep workspace functional locally instead of crashing the app
        cloudInitializedRef.current = true;
        console.error('Firestore Error: ', JSON.stringify(errInfo));
      }
    );

    return () => {
      unsubscribe();
      if (writeTimerRef.current !== null) {
        window.clearTimeout(writeTimerRef.current);
        writeTimerRef.current = null;
      }
    };
  }, [cloudOwner, flushCloudWrite]);

  // Debounced cloud sync whenever local mutations happen
  useEffect(() => {
    if (!cloudOwner || cloudOwner.isGuest) return;
    if (skipNextWriteRef.current) {
      skipNextWriteRef.current = false;
      return;
    }
    if (localMutationSeqRef.current === lastSyncedSeqRef.current) {
      return;
    }
    if (!cloudInitializedRef.current) {
      return;
    }

    if (writeTimerRef.current !== null) {
      window.clearTimeout(writeTimerRef.current);
    }

    writeTimerRef.current = window.setTimeout(() => {
      writeTimerRef.current = null;
      void flushCloudWrite(storeRef.current, cloudOwner, !docExistsInCloudRef.current);
    }, CLOUD_WRITE_DEBOUNCE_MS);

    return () => {
      if (writeTimerRef.current !== null) {
        window.clearTimeout(writeTimerRef.current);
        writeTimerRef.current = null;
      }
    };
  }, [store, cloudOwner, flushCloudWrite]);

  // Flush pending local changes immediately if user backgrounds/closes tab
  useEffect(() => {
    if (!cloudOwner || cloudOwner.isGuest) return;
    const flushIfNeeded = () => {
      if (
        writeTimerRef.current !== null &&
        localMutationSeqRef.current > lastSyncedSeqRef.current
      ) {
        window.clearTimeout(writeTimerRef.current);
        writeTimerRef.current = null;
        void flushCloudWrite(
          storeRef.current,
          cloudOwner,
          !docExistsInCloudRef.current
        );
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushIfNeeded();
      }
    };
    window.addEventListener('beforeunload', flushIfNeeded);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushIfNeeded);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [cloudOwner, flushCloudWrite]);

  // Helper to mark every user mutation distinctly from remote snapshot hydration
  const setStore = useCallback(
    (updater: GtdStore | ((prev: GtdStore) => GtdStore)) => {
      setStoreRaw((prev) => {
        const next =
          typeof updater === 'function'
            ? (updater as (p: GtdStore) => GtdStore)(prev)
            : updater;
        if (next !== prev) {
          localMutationSeqRef.current += 1;
        }
        return next;
      });
    },
    []
  );

  // Periodically check if midnight passed and new Tickler items should surface
  useEffect(() => {
    const interval = window.setInterval(() => {
      const todayISO = getLocalTodayISO();
      setStore((prev) => {
        const res = surfaceDueTicklerItems(prev, todayISO);
        return res.surfacedCount > 0 ? res.store : prev;
      });
    }, 60000);
    return () => window.clearInterval(interval);
  }, [setStore]);

  const syncStatus = useMemo(
    () =>
      computeSyncStatusBadge({
        cloudEnabled: Boolean(cloudOwner && !cloudOwner.isGuest),
        online,
        hasPendingWrites,
        isSaving,
        syncError,
      }),
    [cloudOwner, online, hasPendingWrites, isSaving, syncError]
  );

  // CAPTURE
  const addToInbox = useCallback(
    (
      text: string,
      notes?: string,
      voiceNote?: VoiceNoteMeta,
      meta?: {
        source?: InboxItem['source'];
        sharedUrl?: string;
        detectedLocation?: string;
      }
    ) => {
      const trimmed =
        text.trim() ||
        (voiceNote
          ? buildDefaultVoiceNoteTitle(voiceNote.durationSec, voiceNote.transcript)
          : '');
      if (!trimmed) return;
      setStore((prev) => ({
        ...prev,
        inbox: [
          {
            id: createId('inb'),
            text: trimmed,
            notes: notes?.trim() || undefined,
            voiceNote,
            source: meta?.source,
            sharedUrl: meta?.sharedUrl?.trim() || undefined,
            detectedLocation: meta?.detectedLocation?.trim() || undefined,
            createdAtISO: new Date().toISOString(),
          },
          ...prev.inbox,
        ],
      }));
    },
    [setStore]
  );

  const addManyToInbox = useCallback(
    (items: string[]) => {
      const cleaned = items.map((s) => s.trim()).filter(Boolean);
      if (cleaned.length === 0) return;
      const now = new Date().toISOString();
      setStore((prev) => ({
        ...prev,
        inbox: [
          ...cleaned.map((text) => ({
            id: createId('inb'),
            text,
            createdAtISO: now,
          })),
          ...prev.inbox,
        ],
      }));
    },
    [setStore]
  );

  const deleteInboxItem = useCallback(
    (id: string) => {
      const target = storeRef.current.inbox.find((item) => item.id === id);
      if (target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== id),
      }));
    },
    [setStore]
  );

  // PROCESS WIZARD OUTCOMES
  const processInboxToTrash = useCallback(
    (inboxId: string) => {
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      if (target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== inboxId),
      }));
    },
    [setStore]
  );

  const processInboxToSomeday = useCallback(
    (
      inboxId: string,
      title: string,
      category: SomedayCategory,
      notes?: string,
      keepVoiceNote = true
    ) => {
      const todayISO = getLocalTodayISO();
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      const voiceNote = keepVoiceNote ? target?.voiceNote : undefined;
      if (!keepVoiceNote && target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== inboxId),
        someday: [
          {
            id: createId('sm'),
            title: title.trim(),
            category,
            notes: notes?.trim() || undefined,
            voiceNote,
            createdAtISO: todayISO,
          },
          ...prev.someday,
        ],
      }));
    },
    [setStore]
  );

  const processInboxToTickler = useCallback(
    (
      inboxId: string,
      title: string,
      targetDateISO: string,
      notes?: string,
      keepVoiceNote = true
    ): TicklerItem => {
      const todayISO = getLocalTodayISO();
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      const voiceNote = keepVoiceNote ? target?.voiceNote : undefined;
      if (!keepVoiceNote && target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      const created: TicklerItem = {
        id: createId('tick'),
        title: title.trim(),
        targetDateISO,
        notes: notes?.trim() || undefined,
        voiceNote,
      };
      setStore((prev) => {
        const nextStore: GtdStore = {
          ...prev,
          inbox: prev.inbox.filter((item) => item.id !== inboxId),
          tickler: [created, ...prev.tickler],
        };
        return surfaceDueTicklerItems(nextStore, todayISO).store;
      });
      return created;
    },
    [setStore]
  );

  const processInboxToReference = useCallback(
    (
      inboxId: string,
      title: string,
      tag: string,
      content: string,
      keepVoiceNote = true
    ) => {
      const todayISO = getLocalTodayISO();
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      const voiceNotes =
        keepVoiceNote && target?.voiceNote ? [target.voiceNote] : undefined;
      if (!keepVoiceNote && target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== inboxId),
        reference: [
          {
            id: createId('ref'),
            title: title.trim(),
            tag: tag.trim() || 'General',
            content: content.trim(),
            voiceNotes,
            updatedAtISO: todayISO,
          },
          ...prev.reference,
        ],
      }));
    },
    [setStore]
  );

  const processInboxDoNowTwoMin = useCallback(
    (
      inboxId: string,
      completedActionTitle: string,
      projectId?: string,
      keepVoiceNote = false
    ) => {
      const now = new Date().toISOString();
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      const voiceNote = keepVoiceNote ? target?.voiceNote : undefined;
      if (!keepVoiceNote && target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== inboxId),
        nextActions: [
          {
            id: createId('na'),
            title: completedActionTitle.trim(),
            context: '@Anywhere',
            timeMinutes: 5,
            energy: 'low',
            priority: 'medium',
            projectId,
            voiceNote,
            completed: true,
            completedAtISO: now,
            createdAtISO: now,
          },
          ...prev.nextActions,
        ],
      }));
    },
    [setStore]
  );

  const processInboxToWaitingFor = useCallback(
    (
      inboxId: string,
      title: string,
      person: string,
      notes?: string,
      projectId?: string,
      keepVoiceNote = true
    ) => {
      const todayISO = getLocalTodayISO();
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      const voiceNote = keepVoiceNote ? target?.voiceNote : undefined;
      if (!keepVoiceNote && target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== inboxId),
        waitingFor: [
          {
            id: createId('wf'),
            title: title.trim(),
            person: person.trim(),
            delegatedAtISO: todayISO,
            notes: notes?.trim() || undefined,
            voiceNote,
            projectId,
            completed: false,
          },
          ...prev.waitingFor,
        ],
      }));
    },
    [setStore]
  );

  const processInboxToCalendar = useCallback(
    (inboxId: string, event: Omit<CalendarEvent, 'id'>): CalendarEvent => {
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      if (target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      const created: CalendarEvent = {
        id: createId('cal'),
        ...event,
      };
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== inboxId),
        calendar: [created, ...prev.calendar],
      }));
      return created;
    },
    [setStore]
  );

  const processInboxToNextAction = useCallback(
    (
      inboxId: string,
      action: {
        title: string;
        context: GtdContext;
        timeMinutes: TimeEstimate;
        energy: EnergyLevel;
        priority: PriorityLevel;
        projectId?: string;
        phoneNumber?: string;
        errandLocation?: string;
        agendaPerson?: string;
        notes?: string;
      },
      keepVoiceNote = false
    ): NextAction => {
      const now = new Date().toISOString();
      const target = storeRef.current.inbox.find((item) => item.id === inboxId);
      const voiceNote = keepVoiceNote ? target?.voiceNote : undefined;
      if (!keepVoiceNote && target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      const created: NextAction = {
        id: createId('na'),
        ...action,
        voiceNote,
        completed: false,
        createdAtISO: now,
      };
      setStore((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== inboxId),
        nextActions: [created, ...prev.nextActions],
      }));
      return created;
    },
    [setStore]
  );

  // NEXT ACTIONS
  const addNextAction = useCallback(
    (action: {
      title: string;
      context: GtdContext;
      timeMinutes: TimeEstimate;
      energy: EnergyLevel;
      priority: PriorityLevel;
      projectId?: string;
      phoneNumber?: string;
      errandLocation?: string;
      agendaPerson?: string;
      notes?: string;
    }): NextAction => {
      const now = new Date().toISOString();
      const created: NextAction = {
        id: createId('na'),
        ...action,
        completed: false,
        createdAtISO: now,
      };
      setStore((prev) => ({
        ...prev,
        nextActions: [created, ...prev.nextActions],
      }));
      return created;
    },
    [setStore]
  );

  const toggleNextActionComplete = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      setStore((prev) => ({
        ...prev,
        nextActions: prev.nextActions.map((a) =>
          a.id === id
            ? {
                ...a,
                completed: !a.completed,
                completedAtISO: !a.completed ? now : undefined,
              }
            : a
        ),
      }));
    },
    [setStore]
  );

  const deleteNextAction = useCallback(
    (id: string) => {
      const target = storeRef.current.nextActions.find((a) => a.id === id);
      if (target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        nextActions: prev.nextActions.filter((a) => a.id !== id),
      }));
    },
    [setStore]
  );

  // PROJECTS
  const createProject = useCallback(
    (title: string, outcome: string, areaId?: string): string => {
      const id = createId('proj');
      const todayISO = getLocalTodayISO();
      setStore((prev) => ({
        ...prev,
        projects: [
          {
            id,
            title: title.trim(),
            outcome: outcome.trim(),
            supportNotes: '',
            status: 'active',
            areaId,
            naturalPlan: {
              purpose: '',
              vision: '',
              brainstorm: '',
              organize: '',
              nextActionsDraft: '',
            },
            createdAtISO: todayISO,
          },
          ...prev.projects,
        ],
      }));
      return id;
    },
    [setStore]
  );

  const updateProject = useCallback(
    (
      id: string,
      patch: {
        title?: string;
        outcome?: string;
        supportNotes?: string;
        driveLinks?: DriveLinkRef[];
        status?: 'active' | 'completed';
        areaId?: string;
        naturalPlan?: Partial<NaturalPlan>;
      }
    ) => {
      setStore((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === id
            ? {
                ...p,
                ...patch,
                naturalPlan: patch.naturalPlan
                  ? { ...p.naturalPlan, ...patch.naturalPlan }
                  : p.naturalPlan,
              }
            : p
        ),
      }));
    },
    [setStore]
  );

  const deleteProject = useCallback(
    (id: string) => {
      const target = storeRef.current.projects.find((p) => p.id === id);
      target?.voiceNotes?.forEach((vn) => void deleteVoiceBlob(vn.id));
      setStore((prev) => ({
        ...prev,
        projects: prev.projects.filter((p) => p.id !== id),
        nextActions: prev.nextActions.map((a) =>
          a.projectId === id ? { ...a, projectId: undefined } : a
        ),
      }));
    },
    [setStore]
  );

  const addProjectVoiceNote = useCallback(
    (projectId: string, voiceNote: VoiceNoteMeta) => {
      setStore((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? { ...p, voiceNotes: [voiceNote, ...(p.voiceNotes || [])] }
            : p
        ),
      }));
    },
    [setStore]
  );

  const deleteProjectVoiceNote = useCallback(
    (projectId: string, voiceNoteId: string) => {
      void deleteVoiceBlob(voiceNoteId);
      setStore((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                voiceNotes: (p.voiceNotes || []).filter(
                  (vn) => vn.id !== voiceNoteId
                ),
              }
            : p
        ),
      }));
    },
    [setStore]
  );

  // CALENDAR (HARD LANDSCAPE)
  const addCalendarEvent = useCallback(
    (ev: {
      title: string;
      dateISO: string;
      timeLabel?: string;
      kind: CalendarItemKind;
      location?: string;
      notes?: string;
    }): CalendarEvent => {
      const created: CalendarEvent = {
        id: createId('cal'),
        ...ev,
        source: 'local',
      };
      setStore((prev) => ({
        ...prev,
        calendar: [created, ...prev.calendar],
      }));
      return created;
    },
    [setStore]
  );

  const deleteCalendarEvent = useCallback(
    (id: string) => {
      setStore((prev) => ({
        ...prev,
        calendar: prev.calendar.filter((c) => c.id !== id),
      }));
    },
    [setStore]
  );

  // WAITING FOR
  const addWaitingFor = useCallback(
    (title: string, person: string, notes?: string, projectId?: string) => {
      const todayISO = getLocalTodayISO();
      setStore((prev) => ({
        ...prev,
        waitingFor: [
          {
            id: createId('wf'),
            title: title.trim(),
            person: person.trim(),
            delegatedAtISO: todayISO,
            notes: notes?.trim() || undefined,
            projectId,
            completed: false,
          },
          ...prev.waitingFor,
        ],
      }));
    },
    [setStore]
  );

  const toggleWaitingForComplete = useCallback(
    (id: string) => {
      setStore((prev) => ({
        ...prev,
        waitingFor: prev.waitingFor.map((w) =>
          w.id === id ? { ...w, completed: !w.completed } : w
        ),
      }));
    },
    [setStore]
  );

  const recordWaitingFollowUp = useCallback(
    (id: string) => {
      const todayISO = getLocalTodayISO();
      setStore((prev) => ({
        ...prev,
        waitingFor: prev.waitingFor.map((w) =>
          w.id === id ? { ...w, lastFollowedUpISO: todayISO } : w
        ),
      }));
    },
    [setStore]
  );

  const deleteWaitingFor = useCallback(
    (id: string) => {
      const target = storeRef.current.waitingFor.find((w) => w.id === id);
      if (target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        waitingFor: prev.waitingFor.filter((w) => w.id !== id),
      }));
    },
    [setStore]
  );

  // SOMEDAY / MAYBE
  const addSomedayItem = useCallback(
    (title: string, category: SomedayCategory, notes?: string) => {
      const todayISO = getLocalTodayISO();
      setStore((prev) => ({
        ...prev,
        someday: [
          {
            id: createId('sm'),
            title: title.trim(),
            category,
            notes: notes?.trim() || undefined,
            createdAtISO: todayISO,
          },
          ...prev.someday,
        ],
      }));
    },
    [setStore]
  );

  const promoteSomedayToProject = useCallback(
    (somedayId: string): string | null => {
      let createdId: string | null = null;
      const todayISO = getLocalTodayISO();
      setStore((prev) => {
        const target = prev.someday.find((s) => s.id === somedayId);
        if (!target) return prev;
        const newProjId = createId('proj');
        createdId = newProjId;
        return {
          ...prev,
          someday: prev.someday.filter((s) => s.id !== somedayId),
          projects: [
            {
              id: newProjId,
              title: target.title,
              outcome: `Complete "${target.title}"`,
              supportNotes: target.notes || '',
              status: 'active',
              naturalPlan: {
                purpose: '',
                vision: '',
                brainstorm: '',
                organize: '',
                nextActionsDraft: '',
              },
              createdAtISO: todayISO,
            },
            ...prev.projects,
          ],
        };
      });
      return createdId;
    },
    [setStore]
  );

  const deleteSomedayItem = useCallback(
    (id: string) => {
      const target = storeRef.current.someday.find((s) => s.id === id);
      if (target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        someday: prev.someday.filter((s) => s.id !== id),
      }));
    },
    [setStore]
  );

  // TICKLER (43-FOLDER)
  const addTicklerItem = useCallback(
    (title: string, targetDateISO: string, notes?: string): TicklerItem => {
      const todayISO = getLocalTodayISO();
      const created: TicklerItem = {
        id: createId('tick'),
        title: title.trim(),
        targetDateISO,
        notes: notes?.trim() || undefined,
      };
      setStore((prev) => {
        const nextStore: GtdStore = {
          ...prev,
          tickler: [created, ...prev.tickler],
        };
        return surfaceDueTicklerItems(nextStore, todayISO).store;
      });
      return created;
    },
    [setStore]
  );

  const deleteTicklerItem = useCallback(
    (id: string) => {
      const target = storeRef.current.tickler.find((t) => t.id === id);
      if (target?.voiceNote?.id) {
        void deleteVoiceBlob(target.voiceNote.id);
      }
      setStore((prev) => ({
        ...prev,
        tickler: prev.tickler.filter((t) => t.id !== id),
      }));
    },
    [setStore]
  );

  // REFERENCE
  const addReferenceNote = useCallback(
    (
      title: string,
      tag: string,
      content: string,
      voiceNotes?: VoiceNoteMeta[],
      driveLinks?: DriveLinkRef[]
    ) => {
      const todayISO = getLocalTodayISO();
      setStore((prev) => ({
        ...prev,
        reference: [
          {
            id: createId('ref'),
            title: title.trim(),
            tag: tag.trim() || 'General',
            content: content.trim(),
            voiceNotes: voiceNotes && voiceNotes.length > 0 ? voiceNotes : undefined,
            driveLinks: driveLinks && driveLinks.length > 0 ? driveLinks : undefined,
            updatedAtISO: todayISO,
          },
          ...prev.reference,
        ],
      }));
    },
    [setStore]
  );

  const updateReferenceNote = useCallback(
    (
      id: string,
      patch: {
        title?: string;
        tag?: string;
        content?: string;
        driveLinks?: DriveLinkRef[];
      }
    ) => {
      const todayISO = getLocalTodayISO();
      setStore((prev) => ({
        ...prev,
        reference: prev.reference.map((r) =>
          r.id === id ? { ...r, ...patch, updatedAtISO: todayISO } : r
        ),
      }));
    },
    [setStore]
  );

  const addReferenceVoiceNote = useCallback(
    (noteId: string, voiceNote: VoiceNoteMeta) => {
      const todayISO = getLocalTodayISO();
      setStore((prev) => ({
        ...prev,
        reference: prev.reference.map((r) =>
          r.id === noteId
            ? {
                ...r,
                voiceNotes: [voiceNote, ...(r.voiceNotes || [])],
                updatedAtISO: todayISO,
              }
            : r
        ),
      }));
    },
    [setStore]
  );

  const deleteReferenceVoiceNote = useCallback(
    (noteId: string, voiceNoteId: string) => {
      const todayISO = getLocalTodayISO();
      void deleteVoiceBlob(voiceNoteId);
      setStore((prev) => ({
        ...prev,
        reference: prev.reference.map((r) =>
          r.id === noteId
            ? {
                ...r,
                voiceNotes: (r.voiceNotes || []).filter(
                  (vn) => vn.id !== voiceNoteId
                ),
                updatedAtISO: todayISO,
              }
            : r
        ),
      }));
    },
    [setStore]
  );

  const deleteReferenceNote = useCallback(
    (id: string) => {
      const target = storeRef.current.reference.find((r) => r.id === id);
      target?.voiceNotes?.forEach((vn) => void deleteVoiceBlob(vn.id));
      setStore((prev) => ({
        ...prev,
        reference: prev.reference.filter((r) => r.id !== id),
      }));
    },
    [setStore]
  );

  // CHECKLISTS
  const addChecklist = useCallback(
    (title: string, category: string, lines: string[]) => {
      const items = lines
        .map((l) => l.trim())
        .filter(Boolean)
        .map((text) => ({ id: createId('ci'), text, checked: false }));
      setStore((prev) => ({
        ...prev,
        checklists: [
          {
            id: createId('chk'),
            title: title.trim(),
            category: category.trim() || 'General',
            items,
          },
          ...prev.checklists,
        ],
      }));
    },
    [setStore]
  );

  const toggleChecklistItem = useCallback(
    (checklistId: string, itemId: string) => {
      setStore((prev) => ({
        ...prev,
        checklists: prev.checklists.map((chk) =>
          chk.id === checklistId
            ? {
                ...chk,
                items: chk.items.map((it) =>
                  it.id === itemId ? { ...it, checked: !it.checked } : it
                ),
              }
            : chk
        ),
      }));
    },
    [setStore]
  );

  const resetChecklist = useCallback(
    (checklistId: string) => {
      setStore((prev) => ({
        ...prev,
        checklists: prev.checklists.map((chk) =>
          chk.id === checklistId
            ? {
                ...chk,
                items: chk.items.map((it) => ({ ...it, checked: false })),
              }
            : chk
        ),
      }));
    },
    [setStore]
  );

  const deleteChecklist = useCallback(
    (checklistId: string) => {
      setStore((prev) => ({
        ...prev,
        checklists: prev.checklists.filter((chk) => chk.id !== checklistId),
      }));
    },
    [setStore]
  );

  // HORIZONS
  const addHorizonArea = useCallback(
    (name: string, standard: string) => {
      const newArea: HorizonArea = {
        id: createId('area'),
        name: name.trim(),
        standard: standard.trim(),
      };
      setStore((prev) => ({
        ...prev,
        horizons: {
          ...prev.horizons,
          areas20k: [...prev.horizons.areas20k, newArea],
        },
      }));
    },
    [setStore]
  );

  const deleteHorizonArea = useCallback(
    (id: string) => {
      setStore((prev) => ({
        ...prev,
        horizons: {
          ...prev.horizons,
          areas20k: prev.horizons.areas20k.filter((a) => a.id !== id),
        },
      }));
    },
    [setStore]
  );

  const addHorizonGoal = useCallback(
    (title: string, timeframe: string, areaId?: string) => {
      const newGoal: HorizonGoal = {
        id: createId('goal'),
        title: title.trim(),
        timeframe: timeframe.trim() || '1–2 Years',
        areaId,
      };
      setStore((prev) => ({
        ...prev,
        horizons: {
          ...prev.horizons,
          goals30k: [...prev.horizons.goals30k, newGoal],
        },
      }));
    },
    [setStore]
  );

  const deleteHorizonGoal = useCallback(
    (id: string) => {
      setStore((prev) => ({
        ...prev,
        horizons: {
          ...prev.horizons,
          goals30k: prev.horizons.goals30k.filter((g) => g.id !== id),
        },
      }));
    },
    [setStore]
  );

  const updateHorizonsText = useCallback(
    (patch: { vision40k?: string; purpose50k?: string }) => {
      setStore((prev) => ({
        ...prev,
        horizons: {
          ...prev.horizons,
          ...patch,
        },
      }));
    },
    [setStore]
  );

  // WEEKLY REVIEW
  const toggleWeeklyReviewStep = useCallback(
    (stepId: string) => {
      setStore((prev) => {
        const exists = prev.weeklyReview.completedStepIds.includes(stepId);
        const completedStepIds = exists
          ? prev.weeklyReview.completedStepIds.filter((s) => s !== stepId)
          : [...prev.weeklyReview.completedStepIds, stepId];
        return {
          ...prev,
          weeklyReview: {
            ...prev.weeklyReview,
            completedStepIds,
          },
        };
      });
    },
    [setStore]
  );

  const updateWeeklyReviewNote = useCallback(
    (reflectionNote: string) => {
      setStore((prev) => ({
        ...prev,
        weeklyReview: {
          ...prev.weeklyReview,
          reflectionNote,
        },
      }));
    },
    [setStore]
  );

  const finishWeeklyReview = useCallback(() => {
    const todayISO = getLocalTodayISO();
    setStore((prev) => ({
      ...prev,
      weeklyReview: {
        ...prev.weeklyReview,
        lastCompletedISO: todayISO,
        completedStepIds: [],
      },
    }));
  }, [setStore]);

  // BACKUP & RESET
  const importStoreData = useCallback(
    (data: GtdStore) => {
      const todayISO = getLocalTodayISO();
      const { store: surfaced } = surfaceDueTicklerItems(data, todayISO);
      setStore(surfaced);
    },
    [setStore]
  );

  const resetToFreshEmpty = useCallback(() => {
    setStore(createEmptyGtdStore());
  }, [setStore]);

  const resetToSampleData = useCallback(() => {
    const todayISO = getLocalTodayISO();
    const seed = createSeedGtdStore(todayISO);
    const { store: surfaced } = surfaceDueTicklerItems(seed, todayISO);
    setStore(surfaced);
  }, [setStore]);

  // GOOGLE CALENDAR & TASKS SYNC HELPERS
  const linkCalendarEventGoogle = useCallback(
    (
      localId: string,
      googleEventId: string,
      googleCalendarId: string,
      links?: { htmlLink?: string; hangoutLink?: string }
    ) => {
      setStore((prev) => ({
        ...prev,
        calendar: prev.calendar.map((ev) =>
          ev.id === localId
            ? {
                ...ev,
                googleEventId,
                googleCalendarId,
                ...(links?.htmlLink ? { htmlLink: links.htmlLink } : {}),
                ...(links?.hangoutLink ? { hangoutLink: links.hangoutLink } : {}),
              }
            : ev
        ),
      }));
    },
    [setStore]
  );

  const applyGoogleCalendarSync = useCallback(
    (
      remoteEvents: GoogleCalendarApiEvent[],
      calendarId: string,
      windowStartISO: string,
      windowEndISO: string
    ) => {
      const res = mergeGoogleCalendarEvents(
        storeRef.current.calendar,
        remoteEvents,
        calendarId,
        windowStartISO,
        windowEndISO
      );
      setStore((prev) => ({
        ...prev,
        calendar: mergeGoogleCalendarEvents(
          prev.calendar,
          remoteEvents,
          calendarId,
          windowStartISO,
          windowEndISO
        ).calendar,
      }));
      return res;
    },
    [setStore]
  );

  const linkTicklerGoogleEvent = useCallback(
    (localId: string, googleEventId: string, googleCalendarId: string) => {
      setStore((prev) => ({
        ...prev,
        tickler: prev.tickler.map((t) =>
          t.id === localId ? { ...t, googleEventId, googleCalendarId } : t
        ),
      }));
    },
    [setStore]
  );

  const importGoogleTasksToInbox = useCallback(
    (
      remoteTasks: GoogleTaskApiItem[],
      sourceTaskListId: string,
      previouslyImportedIds: string[],
      options?: ScheduleSyncScopeOptions
    ): {
      newItems: InboxItem[];
      newlyImportedTaskIds: string[];
      removedInboxIds: string[];
      nextPreviouslyImportedTaskIds: string[];
    } => {
      const snapshot = reconcileInboxWithGoogleTasks(
        storeRef.current.inbox,
        storeRef.current.nextActions,
        remoteTasks,
        sourceTaskListId,
        previouslyImportedIds,
        options
      );
      if (snapshot.newItems.length > 0 || snapshot.removedInboxIds.length > 0) {
        const removeSet = new Set(snapshot.removedInboxIds);
        setStore((prev) => {
          const retained =
            removeSet.size > 0
              ? prev.inbox.filter((item) => !removeSet.has(item.id))
              : prev.inbox;
          const existingIds = new Set(
            retained.map((i) => i.googleTaskId).filter(Boolean)
          );
          const dedupedNew = snapshot.newItems.filter(
            (item) => !item.googleTaskId || !existingIds.has(item.googleTaskId)
          );
          if (dedupedNew.length === 0 && removeSet.size === 0) return prev;
          return {
            ...prev,
            inbox: dedupedNew.length > 0 ? [...dedupedNew, ...retained] : retained,
          };
        });
      }
      return {
        newItems: snapshot.newItems,
        newlyImportedTaskIds: snapshot.newlyImportedTaskIds,
        removedInboxIds: snapshot.removedInboxIds,
        nextPreviouslyImportedTaskIds: snapshot.nextPreviouslyImportedTaskIds,
      };
    },
    [setStore]
  );

  const linkNextActionGoogleTask = useCallback(
    (
      localId: string,
      googleTaskId: string,
      googleTaskListId: string,
      googleUpdatedAtISO?: string
    ) => {
      setStore((prev) => ({
        ...prev,
        nextActions: prev.nextActions.map((a) =>
          a.id === localId
            ? {
                ...a,
                googleTaskId,
                googleTaskListId,
                ...(googleUpdatedAtISO ? { googleUpdatedAtISO } : {}),
              }
            : a
        ),
      }));
    },
    [setStore]
  );

  const applyNextActionsGoogleSync = useCallback(
    (
      plan: NextActionsSyncPlan,
      targetListId: string,
      createdRemoteMap: Map<string, { id: string; updated?: string }>,
      patchedRemoteMap: Map<string, { updated?: string }>
    ) => {
      const statusMap = new Map(
        plan.localStatusUpdates.map((u) => [u.localActionId, u])
      );
      const removeActionSet = new Set(plan.toRemoveLocalActionIds || []);
      setStore((prev) => {
        const updatedActions = prev.nextActions
          .filter((action) => !removeActionSet.has(action.id))
          .map((action) => {
            const remoteCreated = createdRemoteMap.get(action.id);
            if (remoteCreated) {
              return {
                ...action,
                googleTaskId: remoteCreated.id,
                googleTaskListId: targetListId,
                googleUpdatedAtISO: remoteCreated.updated,
              };
            }
            const remotePatched = patchedRemoteMap.get(action.id);
            if (remotePatched?.updated) {
              return {
                ...action,
                googleUpdatedAtISO: remotePatched.updated,
              };
            }
            const statusUpdate = statusMap.get(action.id);
            if (statusUpdate) {
              return {
                ...action,
                completed: statusUpdate.completed,
                completedAtISO: statusUpdate.completedAtISO,
                googleUpdatedAtISO:
                  statusUpdate.googleUpdatedAtISO ?? action.googleUpdatedAtISO,
              };
            }
            return action;
          });

        const existingGoogleIds = new Set(
          updatedActions.map((a) => a.googleTaskId).filter(Boolean)
        );
        const addedRemote = plan.toAddLocal.filter(
          (a) => !a.googleTaskId || !existingGoogleIds.has(a.googleTaskId)
        );

        return {
          ...prev,
          nextActions:
            addedRemote.length > 0
              ? [...addedRemote, ...updatedActions]
              : updatedActions,
        };
      });
    },
    [setStore]
  );

  const retrySync = useCallback(() => {
    if (!cloudOwner) return;
    void flushCloudWrite(
      storeRef.current,
      cloudOwner,
      !docExistsInCloudRef.current
    );
  }, [cloudOwner, flushCloudWrite]);

  return {
    store,
    syncStatus,
    syncError,
    retrySync,
    addToInbox,
    addManyToInbox,
    deleteInboxItem,
    processInboxToTrash,
    processInboxToSomeday,
    processInboxToTickler,
    processInboxToReference,
    processInboxDoNowTwoMin,
    processInboxToWaitingFor,
    processInboxToCalendar,
    processInboxToNextAction,
    addNextAction,
    toggleNextActionComplete,
    deleteNextAction,
    createProject,
    updateProject,
    deleteProject,
    addProjectVoiceNote,
    deleteProjectVoiceNote,
    addCalendarEvent,
    deleteCalendarEvent,
    addWaitingFor,
    toggleWaitingForComplete,
    recordWaitingFollowUp,
    deleteWaitingFor,
    addSomedayItem,
    promoteSomedayToProject,
    deleteSomedayItem,
    addTicklerItem,
    deleteTicklerItem,
    addReferenceNote,
    updateReferenceNote,
    addReferenceVoiceNote,
    deleteReferenceVoiceNote,
    deleteReferenceNote,
    addChecklist,
    toggleChecklistItem,
    resetChecklist,
    deleteChecklist,
    addHorizonArea,
    deleteHorizonArea,
    addHorizonGoal,
    deleteHorizonGoal,
    updateHorizonsText,
    toggleWeeklyReviewStep,
    updateWeeklyReviewNote,
    finishWeeklyReview,
    importStoreData,
    resetToFreshEmpty,
    resetToSampleData,
    linkCalendarEventGoogle,
    applyGoogleCalendarSync,
    linkTicklerGoogleEvent,
    importGoogleTasksToInbox,
    linkNextActionGoogleTask,
    applyNextActionsGoogleSync,
  };
}
